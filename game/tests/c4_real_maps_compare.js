// [C4] The REAL maps (maps/Env_*), loaded by the pre-C4 envmap.js and by the new one: collision behaviour must be identical.
//   node --expose-gc tests/c4_real_maps_compare.js [island|re4|main] [--only=orig|new]
// island = Part 2 (Env_P2_DaoDauLau), re4 = Part 3 (Env_P3_DaoBiAn), main = Part 1 (5 scenes). The voxel world is generated with the game's own
// generator, the map files / GLBs are read from disk through a fetch stub, textures are stubbed (no DOM). Compared: loader stats, every
// map mesh (vertex / index checksums), W.isSolid at EVERY cell, G.EnvMap.blocks / floorAt on random body positions. Also prints the longest
// event-loop stall while loading (ORIG: one synchronous .then; NEW: sliced) and the heap held after the load.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'src'), ORIG = 'F:/DonLon_Web/_backup/C/envmap.js';
const which = (process.argv.find(a => ['island', 're4', 'main'].includes(a)) || 'island'), only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
global.window = global; global.THREE = require(path.join(ROOT, '..', 'three.min.js'));
global.document = { createElement: () => ({ getContext: () => ({}) }) }; global.location = { search: '' };
global.Image = class { set src(v) { this._s = v; setTimeout(() => this.onload && this.onload(), 0); } get src() { return this._s; } };
THREE.TextureLoader.prototype.load = function (url) { const t = new THREE.Texture(); t.name = String(url); return t; };
const files = ['util.js', 'blocks.js', 'world.js', 'glb.js', 'island.js', 're4island.js', 'worldgen.js'];
const l0 = console.log; console.log = (...a) => { if (typeof a[0] === 'string' && a[0].startsWith('[envmap]')) return; l0(...a); };
for (const f of files) vm.runInThisContext(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: f });
const G = global.G; G.TILES_PER_ROW = 16; G.atlas = new THREE.Texture(); G.waterTex = new THREE.Texture();
// Part 1 loads its 5 scenes in parallel and the old code let whichever scene reached addColliders first decide the collider cell size of an asset
// used at two scales (a load-order race: two loads of the OLD file differ in ~17 collider entities). To compare like with like, the OLD build is
// loaded with its scenes staggered (scene k starts k x 1500 ms later = strictly in scene order); the new code takes turns in scene order itself.
let stagger = false; const sleep = ms => new Promise(r => setTimeout(r, ms));
global.fetch = async url => { const m = /Env_A(\d)_[^/]*\/scene\.json$/.exec(String(url)); if (stagger && m) await sleep((+m[1] - 1) * 1500); const f = path.join(ROOT, String(url)); try { const b = await fs.promises.readFile(f); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); return { ok: true, status: 200, arrayBuffer: async () => ab, json: async () => JSON.parse(b.toString('utf8')) }; } catch (e) { return { ok: false, status: 404 }; } };
function loadEnv(file) { global.location = { search: '' }; delete G.EnvMap; vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file }); return G.EnvMap; }
const OPT = {
  island: { id: 'island', WX: 224, WY: 72, WZ: 224, outside: 0, minLight: 0.075 },
  re4: { id: 're4', WX: 208, WY: 72, WZ: 208, outside: 0, minLight: 0.13, lightFalloff: 0.85, graded: true, grade: { sat: 0.8, tint: [0.97, 1.0, 0.975], warm: [1.1, 0.9, 0.64], lift: 0.012 }, waterColor: 0xaebfbd, tints: { GRASS: [0.8, 0.88, 0.72], TALLGRASS: [0.8, 0.88, 0.72], LEAVES: [0.74, 0.84, 0.7], SAND: [0.92, 0.91, 0.86], FARMLAND_WET: [0.9, 0.9, 0.88] } },
  main: { id: 'main' }
}[which];
const GEN = { island: G.generateIsland, re4: G.generateRE4, main: G.generateWorld }[which];
async function build(E) {
  G.EnvMap = E; global.gc && global.gc(); const h0 = process.memoryUsage().heapUsed;
  const t0 = performance.now(); const W = new G.WorldManager(new THREE.Scene(), Object.assign({}, OPT)); GEN(W); W.baseData = W.data.slice();
  // event-loop monitor starts AFTER the voxel generation (that part is the game's own code, not envmap's): longest synchronous stretch while the map loads
  let max = 0, last = performance.now(); const iv = setInterval(() => { const n = performance.now(); max = Math.max(max, n - last); last = n; }, 1);
  const st = await E.maps[which]; const ms = performance.now() - t0; clearInterval(iv);
  await new Promise(r => setTimeout(r, 50));
  global.gc && global.gc(); const h1 = process.memoryUsage().heapUsed;
  return { W, st: JSON.parse(JSON.stringify(st)), ms, maxStall: max, heapMB: (h1 - h0) / 1048576 };
}
// order-insensitive checksum (a map made of 5 scenes that load in parallel adds its terrains / skirt quads in a different order from run to run)
const sum = a => { let s = 0, q = 0, sq = 0; for (let i = 0; i < a.length; i++) { s += a[i]; q += Math.abs(a[i]); sq += a[i] * a[i]; } return [+s.toFixed(3), +q.toFixed(3), +sq.toFixed(2), a.length]; };
// meshes are added in the order their GLBs finish loading (not deterministic, it only decides draw-call order): compare as a sorted list
const dump = W => { const o = []; W.envmap.traverse(m => { if (!m.isMesh) return; const g = m.geometry, p = g.attributes.position; o.push(JSON.stringify([m.name, p ? sum(p.array) : null, g.index ? sum(g.index.array) : null, m.isInstancedMesh ? m.count : 0])); }); return o.sort(); };
(async () => {
  console.log('real map: ' + which + (only ? ' (only ' + only + ')' : ''));
  const E_ORIG = loadEnv(ORIG), E_NEW = loadEnv(path.join(SRC, 'envmap.js'));
  let O, N;
  if (only !== 'new') { stagger = which === 'main'; O = await build(E_ORIG); stagger = false; console.log('  ORIG: load ' + O.ms.toFixed(0) + ' ms, longest stall ' + O.maxStall.toFixed(0) + ' ms, heap kept ' + O.heapMB.toFixed(0) + ' MB'); }
  if (only !== 'orig') { N = await build(E_NEW); console.log('  NEW : load ' + N.ms.toFixed(0) + ' ms, longest stall ' + N.maxStall.toFixed(0) + ' ms, heap kept ' + N.heapMB.toFixed(0) + ' MB'); }
  if (!O || !N) process.exit(0);
  const sa = JSON.stringify(O.st), sb = JSON.stringify(N.st); assert.strictEqual(sb, sa, 'loader stats differ'); console.log('  ✔ loader stats identical (' + sa.length + ' chars: colliders, hidden blocks, tris, tunnel / hole / zone counts ...)');
  assert.deepStrictEqual(dump(N.W), dump(O.W)); console.log('  ✔ ' + dump(O.W).length + ' map meshes identical (vertex + index checksums, instance counts)');
  const { WX, WY, WZ } = O.W; let solid = 0, diff = 0, supp = 0;
  for (let y = -2; y < WY + 2; y++) for (let z = -2; z < WZ + 2; z++) for (let x = -2; x < WX + 2; x++) { const a = O.W.isSolid(x + 0.5, y + 0.5, z + 0.5); if (N.W.isSolid(x + 0.5, y + 0.5, z + 0.5) !== a) diff++; if (a) solid++; if (a !== (O.W.solidLUT[O.W.get(x, y, z)] === 1)) supp++; }
  assert.strictEqual(diff, 0, diff + ' cells differ'); console.log('  ✔ W.isSolid identical at all ' + ((WX + 4) * (WY + 4) * (WZ + 4)) + ' cells (' + solid + ' solid, ' + supp + ' of them differ from the raw voxel: suppressed under the models)');
  const r = G.rng(99); let hit = 0, fl = 0, n = 0;
  const near = []; O.W.envmap.traverse(o => { if (o.isInstancedMesh && o.count && o.count < 400) { const m = new THREE.Matrix4(); for (let i = 0; i < Math.min(o.count, 8); i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); near.push(new THREE.Vector3().setFromMatrixPosition(m)); } } });
  for (let i = 0; i < 300000; i++) {
    let x, y, z; if (near.length && r() < 0.85) { const p = near[Math.floor(r() * near.length)]; x = p.x + (r() - 0.5) * 12; z = p.z + (r() - 0.5) * 12; y = p.y + (r() - 0.5) * 8; } else { x = r() * WX; z = r() * WZ; y = r() * WY; }
    const rad = r() < 0.8 ? 0.3 : 0.1 + r() * 0.6, h = r() < 0.8 ? 1.8 : 0.5 + r() * 2.5;
    const a = E_ORIG.blocks(O.W, x, y, z, rad, h), b = E_NEW.blocks(N.W, x, y, z, rad, h); assert.strictEqual(b, a, 'blocks at ' + [x, y, z]); if (a) hit++;
    const yb = y - 1, yt = y + 2, fa = E_ORIG.floorAt(O.W, x, z, yb, yt), fb = E_NEW.floorAt(N.W, x, z, yb, yt); assert.strictEqual(fb, fa, 'floorAt at ' + [x, z]); if (fa != null) fl++; n++;
  }
  console.log('  ✔ blocks() identical on ' + n + ' body positions (' + hit + ' blocked), floorAt() identical (' + fl + ' with a model floor)');
  if (which === 'main') {   // the new loader is deterministic (scenes take turns): a second load of the same map gives the same colliders (the old one did not: see the race note above)
    const E2 = loadEnv(path.join(SRC, 'envmap.js')); const N2 = await build(E2); const ents = W => { const o = []; for (const list of W.envCol.values()) for (const e of list) o.push([e.box.min.toArray().map(v => v.toFixed(3)), e.box.max.toArray().map(v => v.toFixed(3)), e.vox.res.toFixed(5), e.vox.set.size, e.vox.floor.size].join('|')); return o.sort(); };
    assert.deepStrictEqual(ents(N2.W), ents(N.W)); console.log('  ✔ a second load of the new code gives exactly the same ' + ents(N.W).length + ' collider entities (cell size, cells, floors): load order no longer matters');
    for (let i = 0; i < 20000; i++) { const x = r() * WX, z = r() * WZ, y = r() * WY; assert.strictEqual(E2.blocks(N2.W, x, y, z, 0.3, 1.8), E_NEW.blocks(N.W, x, y, z, 0.3, 1.8)); }
  }
  const colE = a => { let c = 0, cells = 0; for (const list of a.envCol ? a.envCol.values() : []) { c += list.length; } return c; };
  console.log('  colliders (entity entries per 8 m cell): ' + colE(O.W) + ' = ' + colE(N.W));
  process.exit(0);
})().catch(e => { console.error('✘', e.stack || e); process.exit(1); });
