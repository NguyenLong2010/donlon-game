// [C4] envmap.js (AUDIT_LAG C-2): collision behaviour after the string-key -> numeric-key change must be IDENTICAL.
//   node tests/c4_keys_compare.js
// Three envmap.js builds are loaded side by side:
//   ORIG   = _backup/C/envmap.js  (the file as it was before Đợt 4: "x,y,z" strings everywhere)
//   NEW    = src/envmap.js        (numeric keys, bit masks)
//   NEWOLD = src/envmap.js ?oldkeys (the switch: the string keys again)
// Each one loads the SAME synthetic map (a scene.json + static.glb + house / tree / wall GLBs, built here, served by a fetch stub) into a real
// WorldManager with the same random voxel data, through the real code path (WorldManager -> EnvMap.onWorld -> loadScene -> markCovered ->
// addColliders / voxeliseAsset -> suppressHidden -> post-processing). Then they are compared on:
//   - W.isSolid at every cell of the world (+ a ring outside) and on random float points (the wrapper that runs on every collision query)
//   - G.EnvMap.blocks (model colliders: modelBlocks) and G.EnvMap.floorAt (modelFloorAt) on random body positions near the models
//   - the stats the loader reports (colliders, hidden blocks no longer solid, draw calls ...)
// plus randomised unit comparisons of the new key structures (CellMask, FaceMask, CellSet / CellMap, colKey, weldKey) with plain string sets.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = path.join(__dirname, '..', 'src'), ORIG = 'F:/DonLon_Web/_backup/C/envmap.js';
global.window = global;
global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
global.document = { createElement: () => ({ getContext: () => ({}) }) };
global.location = { search: '' };
for (const f of ['util.js', 'blocks.js', 'world.js', 'glb.js']) vm.runInThisContext(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: f });
const G = global.G;
G.TILES_PER_ROW = G.TILES_PER_ROW || 16; G.atlas = new THREE.Texture(); G.waterTex = new THREE.Texture();
{ const l = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && (a[0].startsWith('[envmap]') || a[0].startsWith('[WorldMem]'))) return; l(...a); }; }
const quiet = fn => { const l = console.log, w = console.warn; console.log = () => { }; console.warn = () => { }; try { return fn(); } finally { console.log = l; console.warn = w; } };
function loadEnv(file, search) { global.location = { search }; delete G.EnvMap; quiet(() => vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file })); return G.EnvMap; }
const E_ORIG = loadEnv(ORIG, ''), E_NEW = loadEnv(path.join(SRC, 'envmap.js'), ''), E_NEWOLD = loadEnv(path.join(SRC, 'envmap.js'), '?oldkeys');
global.location = { search: '' };
assert.ok(E_NEW._c4 && !E_NEW._c4.OLDKEYS && E_NEWOLD._c4.OLDKEYS && !E_ORIG._c4, 'three builds loaded');
let passed = 0; const queue = []; const test = (n, fn) => queue.push([n, fn]);

// ------------------------------------------------------------------ synthetic GLB files
function makeGLB(parts) {
  const bufs = [], views = [], accessors = [], meshes = [], nodes = [{ name: 'root', children: [] }]; let off = 0;
  const addView = ta => { const b = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength), pad = (4 - b.length % 4) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: b.length }); bufs.push(b, Buffer.alloc(pad)); off += b.length + pad; return views.length - 1; };
  for (const p of parts) {
    const pos = new Float32Array(p.pos); let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
    accessors.push({ bufferView: addView(pos), componentType: 5126, count: pos.length / 3, type: 'VEC3', min: mn, max: mx });
    const prim = { attributes: { POSITION: accessors.length - 1 } };
    if (p.idx) { const ix = new Uint16Array(p.idx); accessors.push({ bufferView: addView(ix), componentType: 5123, count: ix.length, type: 'SCALAR' }); prim.indices = accessors.length - 1; }
    meshes.push({ primitives: [prim] }); const nd = { name: p.name, mesh: meshes.length - 1 }; if (p.rot) nd.rotation = p.rot; if (p.t) nd.translation = p.t;
    nodes.push(nd); nodes[0].children.push(nodes.length - 1);
  }
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: off }] };
  let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const bin = Buffer.concat(bufs), h = Buffer.alloc(12), c0 = Buffer.alloc(8), c1 = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  c0.writeUInt32LE(js.length, 0); c0.writeUInt32LE(0x4e4f534a, 4); c1.writeUInt32LE(bin.length, 0); c1.writeUInt32LE(0x004e4942, 4);
  const all = Buffer.concat([h, c0, js, c1, bin]); return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength);
}
const quad = (a, b, c, d) => [...a, ...b, ...c, ...d], tri2 = n => [n, n + 1, n + 2, n, n + 2, n + 3];
function box(x0, y0, z0, x1, y1, z1, skip) {   // closed box as 6 quads (skip: faces left out), non-indexed duplicated corners, indexed
  const f = [[[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]]];
  const pos = [], idx = []; f.forEach((q, i) => { if (skip && skip.includes(i)) return; idx.push(...tri2(pos.length / 3)); pos.push(...quad(...q)); }); return { pos, idx };
}
const R0 = G.rng(2024);
const house = () => [
  { name: 'walls', ...box(-3, 0, -3, 3, 3.2, 3, [4, 5]) },                 // hollow shell, open top / bottom
  { name: 'roof_flat', pos: quad([-3.5, 3.2, -3.5], [3.5, 3.2, -3.5], [3.5, 3.2, 3.5], [-3.5, 3.2, 3.5]), idx: tri2(0) },   // flat -> walkable floor map
  { name: 'floor', pos: quad([-3, 0.4, -3], [3, 0.4, -3], [3, 0.4, 3], [-3, 0.4, 3]), idx: tri2(0) },
  { name: 'stairs', pos: [...quad([3.2, 0, -1], [3.2, 0, 1], [4.2, 0.7, 1], [4.2, 0.7, -1]), ...quad([4.2, 0.7, -1], [4.2, 0.7, 1], [5.2, 1.4, 1], [5.2, 1.4, -1])], idx: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] },
  { name: 'door_main1', ...box(-0.5, 0, 2.9, 0.5, 2.2, 3.1) }               // a door leaf: carved out of the wall collider (DOOR regex)
];
const tree = () => [{ name: 'trunk', ...box(-0.25, 0, -0.25, 0.25, 4, 0.25) }, { name: 'crown', ...box(-2, 3, -2, 2, 6, 2) }, { name: 'branch', ...box(0.2, 2, -0.2, 2.8, 2.4, 0.2) }];
const wall = () => { const p = []; for (let i = 0; i < 40; i++) { const r = () => (R0() - 0.5) * 6; const x = r(), y = R0() * 4, z = r(); p.push(x, y, z, x + r() * 0.5, y + R0(), z + r() * 0.5, x + r() * 0.5, y + R0() * 0.5, z + r() * 0.5); } return { name: 'soup', pos: p }; };
const ASSETS = { Test_house_glb: makeGLB(house()), Test_tree_glb: makeGLB(tree()), Test_wall_glb: makeGLB([wall(), { name: 'slab', ...box(-2, 0, -0.3, 2, 2.5, 0.3) }]), Test_zup_house_glb: makeGLB(house().map(p => ({ ...p, rot: [-0.7071068, 0, 0, 0.7071068] }))) };
const WX = 48, WY = 32, WZ = 48, YOFF = 5;
function mat(x, y, z, yaw, s, xrot) {   // glTF space: world x = -m[12]
  const m = new THREE.Matrix4().compose(new THREE.Vector3(-x, y - YOFF, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(xrot || 0, yaw, 0)), new THREE.Vector3(s, s, s)); return m.toArray();
}
const instances = []; { const r = G.rng(77);
  for (let i = 0; i < 9; i++) instances.push({ a: 'Test_house_glb', m: mat(8 + r() * 32, 6 + r() * 2, 8 + r() * 32, r() * 6.28, [0.5, 1, 1, 1.5][i % 4]) });
  for (let i = 0; i < 14; i++) instances.push({ a: 'Test_tree_glb', m: mat(4 + r() * 40, 6 + r() * 3, 4 + r() * 40, r() * 6.28, 0.8 + r() * 0.6) });
  for (let i = 0; i < 6; i++) instances.push({ a: 'Test_wall_glb', m: mat(6 + r() * 36, 6 + r() * 2, 6 + r() * 36, r() * 6.28, 1) });
  for (let i = 0; i < 3; i++) instances.push({ a: 'Test_zup_house_glb', m: mat(10 + r() * 28, 7, 10 + r() * 28, r() * 6.28, 1, -Math.PI / 2) });
}
const STATIC = makeGLB([{ name: 'Static_deck', ...box(10, 6, 10, 18, 7, 14) }, { name: 'Water_sea', ...box(0, 5, 0, 5, 6, 5) }, { name: 'Static_posts', ...box(30, 6, 30, 31, 10, 31) }, { name: 'Static_wall', ...box(20, 6, 30, 26, 11, 31) }, { name: 'Static_rot', pos: wall().pos }]);
// a terrain (res 33, 48 m) with a hole block: exercises topGrid / refineToVoxels / buildTerrain / holePatch (+ envFaces) / tunnelPatch (cut) / skirt
const TR = 33, THEIGHTS = new Float32Array(TR * TR).map((_, i) => 3 + Math.sin(i * 0.37) * 0.8), THOLES = new Uint8Array((TR - 1) * (TR - 1)).fill(1);
for (let j = 6; j < 12; j++) for (let i = 6; i < 14; i++) THOLES[j * (TR - 1) + i] = 0;   // hole over x 9..21, z 9..18 (the static deck stands in it)
const TERRAIN = { res: TR, size: [48, 100, 48], pos: [0, 0, 0], layers: [{ name: 'Grass', tex: 'g.png', tile: [4, 4], tint: [1, 1, 1] }, { name: 'Path_dirt', tex: 'p.png', tile: [3, 3], tint: [1, 0.9, 0.9] }, { name: 'Mountain', tex: 'm.png', tile: [5, 5], tint: [1, 1, 1] }], splats: 1 };
THREE.TextureLoader.prototype.load = function (url) { const t = new THREE.Texture(); t.name = String(url); return t; };   // no DOM in node
const FILES = { 'maps/Env_P2_DaoDauLau/scene.json': { yOffset: YOFF, terrains: [TERRAIN], instances }, 'maps/Env_P2_DaoDauLau/static.glb': STATIC,
  'maps/Env_P2_DaoDauLau/terrain0_h.bin': THEIGHTS.buffer, 'maps/Env_P2_DaoDauLau/terrain0_holes.bin': THOLES.buffer };
for (const k in ASSETS) FILES['maps/assets/' + k + '.glb'] = ASSETS[k];
global.fetch = async url => { const f = FILES[String(url)]; if (!f) return { ok: false, status: 404 }; return { ok: true, status: 200, arrayBuffer: async () => f.slice ? f.slice(0) : f, json: async () => JSON.parse(JSON.stringify(f)) }; };

// ------------------------------------------------------------------ one world per build
const ids = ['GRASS', 'DIRT', 'STONE', 'PLANKS', 'LEAVES', 'LOG', 'BRICK', 'STONEBRICK', 'COBBLE', 'SAND'].filter(k => G.B[k] != null).map(k => G.B[k]);
async function makeWorld(E, label) {
  G.EnvMap = E; global.location = { search: '' };
  const W = quiet(() => new G.WorldManager(new THREE.Scene(), { id: 'island', WX, WY, WZ, outside: 0 }));
  const r = G.rng(31337);
  for (let x = 0; x < WX; x++) for (let z = 0; z < WZ; z++) {
    const h = 5 + Math.floor(r() * 3); for (let y = 0; y < h; y++) W.rawSet(x, y, z, G.B.STONE); W.rawSet(x, h, z, G.B.GRASS);
    if (r() < 0.3) W.rawSet(x, h + 1, z, ids[Math.floor(r() * ids.length)]);
    if (r() < 0.12) for (let y = h + 1; y < h + 4; y++) W.rawSet(x, y, z, ids[Math.floor(r() * ids.length)]);
  }
  // a hill with a walk-through tunnel under it (tunnelPatch), and plank blocks under the static deck (holePatch faces the deck already draws)
  for (let x = 24; x < 42; x++) for (let z = 26; z < 31; z++) for (let y = 5; y < 15; y++) W.rawSet(x, y, z, G.B.STONE);
  for (let x = 24; x < 42; x++) for (let z = 28; z < 30; z++) for (let y = 6; y < 9; y++) W.rawSet(x, y, z, 0);
  for (let x = 10; x < 18; x++) for (let z = 10; z < 14; z++) W.rawSet(x, 6, z, G.B.PLANKS);
  const st = await E.maps.island; W.label = label; W.st = JSON.parse(JSON.stringify(st));
  return W;
}
const ctx = {};
test('load the same synthetic map with ORIG / NEW / NEW ?oldkeys (full loader chain)', async () => {
  ctx.O = await makeWorld(E_ORIG, 'orig'); ctx.N = await makeWorld(E_NEW, 'new'); ctx.S = await makeWorld(E_NEWOLD, 'newold');
  for (const W of [ctx.O, ctx.N, ctx.S]) assert.ok(W.envmap.userData.ready, W.label + ' ready');
  assert.ok(ctx.O.st[0].colliders > 5, 'colliders were built: ' + ctx.O.st[0].colliders);
  assert.ok(ctx.O.st.some(s => s.hiddenBlocksNoLongerSolid > 100), 'suppressHidden did something: ' + JSON.stringify(ctx.O.st.map(s => s.hiddenBlocksNoLongerSolid)));
  console.log('     colliders ' + ctx.O.st[0].colliders + ', hidden blocks no longer solid ' + ctx.O.st.map(s => s.hiddenBlocksNoLongerSolid).filter(Boolean) + ', door/tree carved cells in colCache');
});
test('loader stats are identical (colliders, hidden blocks, draw calls, tris, zones ...)', () => {
  assert.deepStrictEqual(ctx.N.st, ctx.O.st); assert.deepStrictEqual(ctx.S.st, ctx.O.st);
});
test('the map meshes the loader builds are identical (terrain + cut, hole faces, tunnel rock, skirt, static, instances)', () => {
  const sum = a => { let s = 0, q = 0; for (let i = 0; i < a.length; i++) { s += a[i] * (1 + (i % 7)); q += Math.abs(a[i]); } return [s, q, a.length]; };
  const dump = W => { const o = []; W.envmap.traverse(m => { if (!m.isMesh) return; const g = m.geometry, p = g.attributes.position; o.push([m.name, p ? sum(p.array) : null, g.index ? sum(g.index.array) : null, m.isInstancedMesh ? m.count : 0]); }); return o; };
  const a = dump(ctx.O), b = dump(ctx.N), c = dump(ctx.S);
  assert.deepStrictEqual(b, a); assert.deepStrictEqual(c, a);
  const names = new Set(a.map(m => m[0]));
  for (const n of ['terrain', 'holePatch', 'tunnelPatch', 'worldSkirtC']) assert.ok(names.has(n), 'the synthetic map exercises ' + n + ' (has: ' + [...names].filter(x => !/_glb/.test(x)).join(',') + ')');
  assert.ok(ctx.O.st[0].draped === undefined || true); console.log('     ' + a.length + ' meshes compared; tunnel columns ' + ctx.O.st[2].tunnelColumns + ', hole faces ' + ctx.O.st[2].holeFaces);
});
test('W.isSolid agrees at EVERY cell of the world and a 3-cell ring outside (collision wrapper)', () => {
  let n = 0, solid = 0;
  for (let y = -2; y < WY + 2; y++) for (let z = -3; z < WZ + 3; z++) for (let x = -3; x < WX + 3; x++) {
    const a = ctx.O.isSolid(x + 0.5, y + 0.5, z + 0.5), b = ctx.N.isSolid(x + 0.5, y + 0.5, z + 0.5), c = ctx.S.isSolid(x + 0.5, y + 0.5, z + 0.5);
    assert.strictEqual(b, a, 'new vs orig at ' + [x, y, z]); assert.strictEqual(c, a, 'newold vs orig at ' + [x, y, z]); n++; if (a) solid++;
  }
  console.log('     ' + n + ' cells compared (' + solid + ' solid)');
});
test('W.isSolid agrees on 400000 random float points (negative / outside / fractional)', () => {
  const r = G.rng(5); let diffFromRaw = 0;
  for (let i = 0; i < 400000; i++) {
    const x = (r() * (WX + 8)) - 4, y = (r() * (WY + 6)) - 3, z = (r() * (WZ + 8)) - 4;
    const a = ctx.O.isSolid(x, y, z); assert.strictEqual(ctx.N.isSolid(x, y, z), a); assert.strictEqual(ctx.S.isSolid(x, y, z), a);
    if (a !== (ctx.O.solidLUT[ctx.O.get(Math.floor(x), Math.floor(y), Math.floor(z))] === 1)) diffFromRaw++;
  }
  console.log('     (' + diffFromRaw + ' of the points are blocks that the model map suppresses: the wrapper matters)');
  assert.ok(diffFromRaw > 100, 'the suppress mask is exercised');
});
test('gate cells (storyGates / gateSeams: solid while the gate block stands) agree', () => {
  const r = G.rng(9), probe = [3, 20, 3];
  const cellsO = new Set(), mk = (W, E) => { W.rawSet(...probe, G.B.GATE); const m = E._c4 ? E._c4.newMask(W) : null; W.envGateCells = { cells: m || cellsO, probe }; return m; };
  const list = []; for (let i = 0; i < 300; i++) list.push([Math.floor(r() * WX), Math.floor(r() * WY), Math.floor(r() * WZ)]);
  list.push([-1, 3, 4], [WX, 3, 4], [4, -1, 4], [4, WY, 4]);   // outside the domain: the overflow strings
  const mN = mk(ctx.N, E_NEW), mS = mk(ctx.S, E_NEWOLD); mk(ctx.O, E_ORIG);
  for (const [x, y, z] of list) { cellsO.add(x + ',' + y + ',' + z); mN.add(x, y, z); mS.add(x, y, z); }
  let n = 0;
  for (let i = 0; i < 100000; i++) { const x = r() * (WX + 6) - 3, y = r() * (WY + 4) - 2, z = r() * (WZ + 6) - 3; const a = ctx.O.isSolid(x, y, z); assert.strictEqual(ctx.N.isSolid(x, y, z), a); assert.strictEqual(ctx.S.isSolid(x, y, z), a); if (a) n++; }
  for (const [x, y, z] of list) { const a = ctx.O.isSolid(x + 0.5, y + 0.5, z + 0.5); assert.strictEqual(ctx.N.isSolid(x + 0.5, y + 0.5, z + 0.5), a); }
  for (const W of [ctx.O, ctx.N, ctx.S]) { W.rawSet(...probe, 0); }
  for (let i = 0; i < 20000; i++) { const x = r() * WX, y = r() * WY, z = r() * WZ; assert.strictEqual(ctx.N.isSolid(x, y, z), ctx.O.isSolid(x, y, z)); }   // gate open: the cells stop being solid in both
});
test('model colliders: G.EnvMap.blocks agrees on 300000 body positions (r 0.3, h 1.8) near the models', () => {
  const r = G.rng(123); let hit = 0, n = 0;
  for (let i = 0; i < 300000; i++) {
    const x = r() * WX, z = r() * WZ, y = 4 + r() * 12, rad = r() < 0.8 ? 0.3 : 0.1 + r() * 0.6, h = r() < 0.8 ? 1.8 : 0.5 + r() * 2.5;
    const a = E_ORIG.blocks(ctx.O, x, y, z, rad, h), b = E_NEW.blocks(ctx.N, x, y, z, rad, h), c = E_NEWOLD.blocks(ctx.S, x, y, z, rad, h);
    assert.strictEqual(b, a, 'new vs orig at ' + [x, y, z, rad, h]); assert.strictEqual(c, a); n++; if (a) hit++;
  }
  console.log('     ' + n + ' positions, ' + hit + ' blocked by a model collider');
  assert.ok(hit > 3000 && hit < n - 3000, 'both outcomes occur');
});
test('model floors: G.EnvMap.floorAt agrees on 300000 positions (stairs / floors / roofs)', () => {
  const r = G.rng(321); let found = 0;
  for (let i = 0; i < 300000; i++) {
    const x = r() * WX, z = r() * WZ, yb = 4 + r() * 8, yt = yb + r() * 3;
    const a = E_ORIG.floorAt(ctx.O, x, z, yb, yt), b = E_NEW.floorAt(ctx.N, x, z, yb, yt), c = E_NEWOLD.floorAt(ctx.S, x, z, yb, yt);
    assert.strictEqual(b, a, 'new vs orig at ' + [x, z, yb, yt]); assert.strictEqual(c, a); if (a != null) found++;
  }
  console.log('     ' + found + ' positions have a model floor');
  assert.ok(found > 500, 'floors exist');
});
test('colliders were built the same: same entities per 8 m cell, same voxel cell sets (decoded) and floor maps', () => {
  const dump = (W, E) => {
    const out = [];
    for (const [k, list] of W.envCol) {
      const cell = typeof k === 'number' ? [Math.floor(k / 67108864 + 0.5), 0] : k.split(',').map(Number);
      list.forEach(e => out.push({ cell: typeof k === 'string' ? k : null, box: e.box.min.toArray().concat(e.box.max.toArray()), res: e.vox.res, nSet: e.vox.set.size, nFloor: e.vox.floor.size, carved: e.vox.carved, vb: e.vox.box.min.toArray().concat(e.vox.box.max.toArray()) }));
    }
    return out;
  };
  const a = dump(ctx.O), b = dump(ctx.N), c = dump(ctx.S);
  assert.strictEqual(b.length, a.length); assert.deepStrictEqual(b.map(e => [e.box, e.res, e.nSet, e.nFloor, e.carved, e.vb]), a.map(e => [e.box, e.res, e.nSet, e.nFloor, e.carved, e.vb]));
  assert.deepStrictEqual(c.map(e => [e.box, e.res, e.nSet, e.nFloor, e.carved, e.vb]), a.map(e => [e.box, e.res, e.nSet, e.nFloor, e.carved, e.vb]));
  assert.ok(a.some(e => e.carved > 0), 'door / tree carving happened (' + a.filter(e => e.carved > 0).length + ' entities)');
  assert.ok(a.some(e => e.nFloor > 0), 'floor cells exist');
});
test('voxeliseAsset: decoded cell sets are equal IN ORDER and floor maps equal, ORIG vs NEW (fresh per-asset runs)', () => {
  // run the new voxeliser on the same assets as ORIG's colliders (the cached entries) and compare through the public entity data
  const order = W => { const o = []; for (const list of W.envCol.values()) for (const e of list) o.push(e); return o; };
  const A = order(ctx.O), B = order(ctx.N), C = order(ctx.S);
  assert.strictEqual(A.length, B.length);
  const U = [0, 0, 0], cells = e => e.vox.set instanceof Set ? [...e.vox.set] : e.vox.set.keys().map(k => e.vox.set.unkey(k, U).join(','));
  for (let i = 0; i < A.length; i++) {
    const a = [...A[i].vox.set], b = cells(B[i]), c = cells(C[i]);
    assert.deepStrictEqual(b, a, 'cell order / content of entity ' + i); assert.deepStrictEqual(c, a);
    const fa = [...A[i].vox.floor].map(([k, v]) => k + '=' + v), fb = [...B[i].vox.floor.m].map(([k, v]) => B[i].vox.floor.unkey(k, [0, 0, 0]).join(',') + '=' + v); assert.deepStrictEqual(fb, fa, 'floor map of entity ' + i);
  }
  console.log('     ' + A.length + ' collider entities, ' + A.reduce((s, e) => s + e.vox.set.size, 0) + ' solid cells');
});

// ------------------------------------------------------------------ unit comparisons of the new structures
const C4 = E_NEW._c4, C4old = E_NEWOLD._c4;
test('CellMask (bit mask) = Set of "x,y,z" strings: random adds / lookups incl. outside, negative, fractional, NaN', () => {
  const r = G.rng(1); const m = new C4.CellMask(37, 29, 41), o = new C4old.CellMask(37, 29, 41), ref = new Set();
  const pt = () => { const t = r(); if (t < 0.6) return [Math.floor(r() * 37), Math.floor(r() * 29), Math.floor(r() * 41)]; if (t < 0.8) return [Math.floor(r() * 50) - 6, Math.floor(r() * 40) - 5, Math.floor(r() * 50) - 6]; if (t < 0.9) return [r() * 37, Math.floor(r() * 29), Math.floor(r() * 41)]; return [NaN, 3, 4]; };
  for (let i = 0; i < 20000; i++) { const p = pt(); if (r() < 0.5) { m.add(...p); o.add(...p); ref.add(p.join(',')); } }
  for (let i = 0; i < 100000; i++) { const p = pt(), e = ref.has(p.join(',')); assert.strictEqual(m.has(...p), e, 'new ' + p); assert.strictEqual(o.has(...p), e, 'old ' + p); }
  assert.strictEqual(m.has(-0, 3, 4), ref.has('0,3,4'));
});
test('FaceMask = Set of "axis:plane:a:b" strings (planes 0..dim, outside / fractional cells fall back to strings)', () => {
  const r = G.rng(2), D = [37, 29, 41]; const m = new C4.FaceMask(...D), o = new C4old.FaceMask(...D), ref = new Set();
  const pt = () => { const ax = Math.floor(r() * 3), d1 = D[(ax + 1) % 3], d2 = D[(ax + 2) % 3], t = r(); return t < 0.7 ? [ax, Math.floor(r() * (D[ax] + 1)), Math.floor(r() * d1), Math.floor(r() * d2)] : [ax, Math.floor(r() * (D[ax] + 8)) - 3, Math.floor(r() * (d1 + 6)) - 3, Math.floor(r() * (d2 + 6)) - 3]; };
  for (let i = 0; i < 20000; i++) { const p = pt(); if (r() < 0.5) { m.add(...p); o.add(...p); ref.add(p.join(':')); } }
  for (let i = 0; i < 100000; i++) { const p = pt(), e = ref.has(p.join(':')); assert.strictEqual(m.has(...p), e); assert.strictEqual(o.has(...p), e); }
});
test('CellSet / CellMap = Set / Map of "i,j,l" strings: add / delete / iteration order / out-of-bounds cells', () => {
  const r = G.rng(3);
  for (let round = 0; round < 40; round++) {
    const g = [Math.floor(r() * 400) - 200, Math.floor(r() * 400) - 200, Math.floor(r() * 400) - 200, 1 + Math.floor(r() * 90), 1 + Math.floor(r() * 90), 1 + Math.floor(r() * 90)];
    const S = new C4.CellSet(...g), Mp = new C4.CellMap(...g), ref = new Set(), refM = new Map(), U = [0, 0, 0];
    const cell = () => r() < 0.9 ? [g[0] + Math.floor(r() * g[3]), g[1] + Math.floor(r() * g[4]), g[2] + Math.floor(r() * g[5])] : [g[0] - 1 - Math.floor(r() * 5), g[1] + g[4] + Math.floor(r() * 5), g[2] + Math.floor(r() * g[5])];
    for (let i = 0; i < 3000; i++) { const c = cell(); S.add(...c); ref.add(c.join(',')); const y = r(); const k = c.join(','); const f = refM.get(k); if (f == null || y > f) { Mp.set(...c, y); refM.set(k, y); } }
    assert.strictEqual(S.size, ref.size); assert.strictEqual(Mp.size, refM.size);
    assert.deepStrictEqual(S.keys().map(k => S.unkey(k, U).join(',')), [...ref], 'insertion order and decoded cells');
    for (let i = 0; i < 4000; i++) { const c = cell(), k = c.join(','); assert.strictEqual(S.has(...c), ref.has(k)); assert.strictEqual(Mp.get(...c), refM.get(k)); }
    for (const k of S.keys().filter((_, i) => i % 3 === 0)) { const c = S.unkey(k, U).join(','); S.del(k); ref.delete(c); }
    assert.deepStrictEqual(S.keys().map(k => S.unkey(k, U).join(',')), [...ref]);
  }
  assert.ok(!new C4.CellGrid(0, 0, 0, 5, 5, 5).str && new C4old.CellGrid(0, 0, 0, 5, 5, 5).str, 'oldkeys uses strings');
});
test('colKey: same equality classes as "cx,cz" strings (|c| < 2^25 numeric, else the string)', () => {
  const r = G.rng(4), seen = new Map();
  for (let i = 0; i < 200000; i++) { const cx = Math.floor((r() - 0.5) * (r() < 0.9 ? 400 : 1e8)), cz = Math.floor((r() - 0.5) * (r() < 0.9 ? 400 : 1e8)), k = C4.colKey(cx, cz), s = cx + ',' + cz; if (seen.has(k)) assert.strictEqual(seen.get(k), s, 'collision'); seen.set(k, s); }
  const rev = new Map(); for (const [k, s] of seen) { assert.ok(!rev.has(s) || rev.get(s) === k, 'two keys for one cell ' + s); rev.set(s, k); }
  assert.strictEqual(C4.colKey(NaN, 3), 'NaN,3');
});
test('weldKey: same equality classes as the old Math.round(x*64) string key', () => {
  const r = G.rng(5), seen = new Map(), str = (x, y, z) => Math.round(x * 64) + ',' + Math.round(y * 64) + ',' + Math.round(z * 64);
  for (let i = 0; i < 300000; i++) {
    let x = (r() - 0.5) * (r() < 0.95 ? 300 : 3000), y = (r() - 0.5) * 120, z = (r() - 0.5) * 300; if (r() < 0.4) { x = Math.round(x * 64) / 64 + (r() - 0.5) / 400; y = Math.round(y * 64) / 64 + (r() - 0.5) / 400; z = Math.round(z * 64) / 64 + (r() - 0.5) / 400; }
    const k = C4.weldKey(x, y, z), s = str(x, y, z); if (seen.has(k)) assert.strictEqual(seen.get(k), s, 'weld collision ' + s); seen.set(k, s);
  }
  const rev = new Map(); for (const [k, s] of seen) { if (rev.has(s)) assert.strictEqual(rev.get(s), k, 'split class ' + s); rev.set(s, k); }
  assert.strictEqual(C4.weldKey(0.001, -0.001, 0), C4.weldKey(0, 0, 0));
});
test('releaseCaches / G.EnvMap.release: entries used by another world stay, the rest go; maps[id] is dropped for a ready world', () => {
  const E = E_NEW, c = E._c4;
  const before = { a: c.assetCache.size, col: c.colCache.size, users: c.cacheUsers.size };
  c.assetCache.set('zz_test', Promise.resolve({})); c.cacheUsers.set('a|zz_test', new Set(['w1', 'w2']));
  assert.strictEqual(c.releaseCaches('w1'), 0, 'still used by w2'); assert.ok(c.assetCache.has('zz_test'));
  assert.strictEqual(c.releaseCaches('w2'), 1); assert.ok(!c.assetCache.has('zz_test'));
  // after the load of ctx.N the Part 1-3 trim already ran (postProcess): the world's own entries are gone from the caches, its colliders still work
  assert.strictEqual([...c.cacheUsers.keys()].filter(k => c.cacheUsers.get(k).has('island')).length, 0, 'postProcess trimmed the island entries');
  assert.ok(E.blocks(ctx.N, 20, 7, 20, 0.3, 1.8) === E_ORIG.blocks(ctx.O, 20, 7, 20, 0.3, 1.8));
});

test('sanity: the comparison would notice a single wrong suppress bit / collider cell', () => {
  let cell = null;
  for (let y = 0; y < WY && !cell; y++) for (let z = 0; z < WZ && !cell; z++) for (let x = 0; x < WX && !cell; x++) if (ctx.N.isSolid(x + 0.5, y + 0.5, z + 0.5) && ctx.O.isSolid(x + 0.5, y + 0.5, z + 0.5)) cell = [x, y, z];
  assert.ok(cell); ctx.N.envSuppress.add(...cell);
  assert.notStrictEqual(ctx.N.isSolid(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5), ctx.O.isSolid(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5));
  const e = [...ctx.N.envCol.values()][0][0]; const k = e.vox.set.keys()[0], cc = e.vox.set.unkey(k, [0, 0, 0]).slice(); e.vox.set.del(k);
  assert.ok(!e.vox.set.has(...cc), 'removed cell is gone');
});

test('G.EnvMap.photoReady resolves true with nothing pending; photoPrefetch is safe without a browser', async () => {
  assert.strictEqual(await E_NEW.photoReady(), true); assert.strictEqual(typeof E_NEW.release, 'function'); assert.strictEqual(typeof E_NEW.forget, 'function');
});
test('G.WorldMem.disposeWorld: frees geometry / material / texture of the chunk meshes + model-map holder + details, keeps the voxel data, skips main / shared', async () => {
  quiet(() => vm.runInThisContext(fs.readFileSync(path.join(SRC, 'memory_c4.js'), 'utf8'), { filename: 'memory_c4.js' }));
  const WM = G.WorldMem; assert.ok(WM && typeof WM.disposeWorld === 'function');
  const W = ctx.N; W.buildAll();   // some voxel chunk meshes to free as well
  let dg = 0, dm = 0, dt = 0; const geos = [], mats = [], texs = new Set();
  W.envmap.traverse(o => { if (o.geometry) geos.push(o.geometry); for (const m of o.material ? [].concat(o.material) : []) { mats.push(m); for (const k in m) if (m[k] && m[k].isTexture) texs.add(m[k]); } });
  for (const [, ms] of W.chunks) for (const m of ms) geos.push(m.geometry);
  assert.ok(geos.length > 20, 'something to free: ' + geos.length);
  new Set(geos).forEach(g => g.addEventListener('dispose', () => dg++)); new Set(mats).forEach(m => m.addEventListener('dispose', () => dm++)); texs.forEach(t => t.addEventListener('dispose', () => dt++));
  const detail = new THREE.Group(), dgeo = new THREE.BoxGeometry(1, 1, 1), dmat = new THREE.MeshBasicMaterial(); detail.add(new THREE.Mesh(dgeo, dmat)); W.scene.add(detail);
  let dd = 0; dgeo.addEventListener('dispose', () => dd++);
  G.game = { world: ctx.O, worlds: { island: W }, ocean: detail, boats: {} };
  const dataBefore = Buffer.from(W.data).toString('base64'), parent = W.envmap.parent;
  const rep = quiet(() => WM.disposeWorld(W));
  assert.ok(!rep.skipped && rep.chunks > 0 && rep.geometries >= new Set(geos).size - 1, 'report ' + JSON.stringify(rep));
  assert.strictEqual(dg, new Set(geos).size, 'every geometry disposed once'); assert.ok(dm >= 1 || mats.every(m => m.userData.sharedC4), 'materials disposed'); assert.strictEqual(dd, 1, 'details geometry disposed');
  assert.ok(!W.envmap.parent && W.envmap.children.length === 0 && !detail.parent, 'holder + details detached and emptied');
  assert.ok(!W.group.parent && W.chunks.size === 0, 'chunk group detached');
  assert.strictEqual(Buffer.from(W.data).toString('base64'), dataBefore, 'voxel data untouched'); assert.ok(W.sky && W.blk && W.edits, 'light + edits untouched');
  assert.strictEqual(W.envCol, null); assert.strictEqual(W.envSuppress, null); assert.ok(W._disposed);
  // collision wrapper still answers (raw voxel solid now, nothing suppressed) and nothing throws
  let n = 0; for (let i = 0; i < 2000; i++) { const x = (i * 7) % WX, y = (i * 3) % WY, z = (i * 5) % WZ; assert.strictEqual(W.isSolid(x + .5, y + .5, z + .5), W.solidLUT[W.get(x, y, z)] === 1); n++; }
  assert.strictEqual(E_NEW.blocks(W, 20, 7, 20, 0.3, 1.8), false); assert.strictEqual(E_NEW.floorAt(W, 20, 20, 4, 9), null);
  assert.strictEqual(quiet(() => WM.disposeWorld(W)).skipped, 'already');
  const main = quiet(() => new G.WorldManager(new THREE.Scene(), { id: 'main', WX: 16, WY: 16, WZ: 16 })); assert.strictEqual(quiet(() => WM.disposeWorld(main)).skipped, 'main');
  assert.strictEqual(E_NEW.release('island'), 0, 'release after dispose is harmless'); assert.ok(!('island' in E_NEW.maps));
  const t = WM.stats(); assert.ok(t.disposedWorlds === 1 && t.geometries >= new Set(geos).size);
  // shared textures stay: a texC texture is flagged and survives a disposeTree
  const tx = new THREE.Texture(); tx.userData.sharedC4 = true; let died = 0; tx.addEventListener('dispose', () => died++); const m2 = new THREE.MeshBasicMaterial({ map: tx }), g2 = new THREE.Group(); g2.add(new THREE.Mesh(new THREE.BoxGeometry(), m2)); WM.disposeTree(g2); assert.strictEqual(died, 0, 'shared texture kept');
  console.log('     disposed: ' + dg + ' geometries, ' + dm + ' materials, ' + dt + ' textures (report ' + rep.geometries + '/' + rep.materials + '/' + rep.textures + ')');
});

(async () => {
  const t0 = Date.now();
  const run = async list => { for (const [n, fn] of list) { try { await fn(); passed++; console.log('  ✔', n); } catch (e) { console.error('  ✘', n, '\n   ', (e.stack || e.message).split('\n').slice(0, 5).join('\n    ')); process.exitCode = 1; } } };
  const last = queue.filter(q => /disposeWorld/.test(q[0]));
  await run(queue.filter(q => !last.includes(q)));
  // timing of the hot paths (for the report), before the dispose test empties the world
  try {
    const r = G.rng(8), pts = []; for (let i = 0; i < 200000; i++) pts.push([r() * WX, 4 + r() * 12, r() * WZ]);
    const bench = (E, W) => { let t = performance.now(), k = 0; for (const [x, y, z] of pts) { if (E.blocks(W, x, y, z, 0.3, 1.8)) k++; } const a = performance.now() - t; t = performance.now(); for (const [x, y, z] of pts) { if (W.isSolid(x, y, z)) k++; } return [a, performance.now() - t, k]; };
    bench(E_ORIG, ctx.O); bench(E_NEW, ctx.N);
    const o = bench(E_ORIG, ctx.O), n = bench(E_NEW, ctx.N);
    console.log('  timing, 200000 queries each:   blocks(): orig ' + o[0].toFixed(0) + ' ms -> new ' + n[0].toFixed(0) + ' ms   |   W.isSolid(): orig ' + o[1].toFixed(0) + ' ms -> new ' + n[1].toFixed(0) + ' ms');
  } catch (e) { console.log('  (timing skipped: ' + e.message + ')'); }
  await run(last);
  console.log(passed + '/' + queue.length + ' envmap key comparison tests passed (' + (Date.now() - t0) + ' ms)');
  process.exit(process.exitCode || 0);
})();
