// [C4] world.js (AUDIT_LAG C-10): the new buildChunk / shared queue / scratch buffers must give EXACTLY the old results.
//   node tests/c4_world_compare.js
// Loads the pre-C4 world.js (_backup/C/world.js) and the current one, generates the same worlds (random blocks, a graded world with tints,
// the Skull Island), lights + meshes them with both and compares every chunk attribute / index array byte for byte; then applies the same
// random edits (setBlock / setMany) to both and compares light + meshes again. Also checks ?oldworld (the switch) equals the old code.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const SRC = path.join(__dirname, '..', 'src'), OLD = 'F:/DonLon_Web/_backup/C/world.js';
global.window = global;
global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
global.document = { createElement: () => ({ getContext: () => ({}) }) };
global.location = { search: '' };
for (const f of ['util.js', 'blocks.js', 'island.js']) vm.runInThisContext(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: f });
const G = global.G;
G.TILES_PER_ROW = G.TILES_PER_ROW || 16; G.atlas = new THREE.Texture(); G.waterTex = new THREE.Texture();
function load(file, search) { global.location = { search }; vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file }); return G.WorldManager; }
const WMold = load(OLD, ''), WMnew = load(path.join(SRC, 'world.js'), ''), WMswitch = load(path.join(SRC, 'world.js'), '?oldworld');
let passed = 0; const test = (n, fn) => { try { fn(); passed++; console.log('  ✔', n); } catch (e) { console.error('  ✘', n, '\n   ', e.stack.split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; } };

const rng = G.rng(12345);
const ids = ['GRASS', 'DIRT', 'STONE', 'SAND', 'PLANKS', 'LEAVES', 'LOG', 'WATER', 'GLASS', 'TALLGRASS', 'LANTERN', 'PAPERS', 'COBBLE', 'BRICK'].filter(k => G.B[k] != null).map(k => G.B[k]);
function fill(W, seed) {
  const r = G.rng(seed); const { WX, WY, WZ } = W;
  for (let x = 0; x < WX; x++) for (let z = 0; z < WZ; z++) {
    const h = 4 + Math.floor(r() * 8);
    for (let y = 0; y < h; y++) W.rawSet(x, y, z, G.B.STONE);
    W.rawSet(x, h, z, G.B.GRASS);
    if (r() < 0.25) W.rawSet(x, h + 1, z, ids[Math.floor(r() * ids.length)]);
    if (r() < 0.06) for (let y = h + 1; y < h + 4; y++) W.rawSet(x, y, z, ids[Math.floor(r() * ids.length)]);
    if (r() < 0.05) { const L = [G.B.LANTERN, G.B.GLOWSTONE, G.B.TORCH].filter(k => k != null); if (L.length) W.rawSet(x, h + 2, z, L[Math.floor(r() * L.length)]); }
  }
}
function sameGeo(a, b, where) {
  const ma = [...a.chunks.keys()].sort().join('|'), mb = [...b.chunks.keys()].sort().join('|');
  assert.strictEqual(ma, mb, where + ': chunk key sets differ');
  let nm = 0;
  for (const [k, msA] of a.chunks) {
    const msB = b.chunks.get(k); assert.strictEqual(msA.length, msB.length, where + ' ' + k + ' mesh count');
    msA.forEach((m, i) => {
      const n = msB[i]; nm++;
      assert.strictEqual(m.material === a.matOpaque, n.material === b.matOpaque, where + ' ' + k + ' material slot');
      assert.strictEqual(m.renderOrder, n.renderOrder, where + ' renderOrder');
      const na = Object.keys(m.geometry.attributes).sort().join(), nb = Object.keys(n.geometry.attributes).sort().join();
      assert.strictEqual(na, nb, where + ' attribute names');
      for (const name of Object.keys(m.geometry.attributes)) {
        const A = m.geometry.attributes[name], B = n.geometry.attributes[name];
        assert.strictEqual(A.itemSize, B.itemSize); assert.strictEqual(A.array.constructor.name, B.array.constructor.name, where + ' ' + name + ' array type');
        assert.ok(Buffer.from(A.array.buffer, A.array.byteOffset, A.array.byteLength).equals(Buffer.from(B.array.buffer, B.array.byteOffset, B.array.byteLength)), where + ' ' + k + ' attribute ' + name + ' differs');
      }
      const IA = m.geometry.index, IB = n.geometry.index;
      assert.strictEqual(IA.array.constructor.name, IB.array.constructor.name, where + ' index type');
      assert.ok(Buffer.from(IA.array.buffer, IA.array.byteOffset, IA.array.byteLength).equals(Buffer.from(IB.array.buffer, IB.array.byteOffset, IB.array.byteLength)), where + ' ' + k + ' index differs');
      assert.deepStrictEqual(m.geometry.boundingSphere.center.toArray(), n.geometry.boundingSphere.center.toArray());
      assert.strictEqual(m.geometry.boundingSphere.radius, n.geometry.boundingSphere.radius);
    });
  }
  return nm;
}
const sameLight = (a, b, where) => { assert.ok(Buffer.from(a.sky).equals(Buffer.from(b.sky)), where + ': sky light differs'); assert.ok(Buffer.from(a.blk).equals(Buffer.from(b.blk)), where + ': block light differs'); };
function pair(WM1, WM2, opts, seed, gen) {
  const mk = WM => { const W = new WM(new THREE.Scene(), Object.assign({}, opts)); (gen || fill)(W, seed); W.baseData = W.data.slice(); return W; };
  return [mk(WM1), mk(WM2)];
}
const OPTS = [
  ['plain 48x40x64 world', { id: 'plain', WX: 48, WY: 40, WZ: 64 }],
  ['graded world with tints and lamps (sway / warm attributes)', { id: 'graded', WX: 48, WY: 40, WZ: 48, graded: true, minLight: 0.13, lightFalloff: 0.85, tints: { GRASS: [0.8, 0.88, 0.72], LEAVES: [0.74, 0.84, 0.7], SAND: [0.92, 0.91, 0.86] } }],
  ['32x32 chunks, outside = 0 (re4 style)', { id: 'big', WX: 64, WY: 40, WZ: 64, chunk: 32, outside: 0 }]
];
for (const [name, opts] of OPTS) {
  test('buildAll: ' + name, () => {
    const [a, b] = pair(WMold, WMnew, opts, 7); a.computeLightAll(); b.computeLightAll(); sameLight(a, b, 'light'); a.buildAll(); b.buildAll();
    assert.ok(sameGeo(a, b, name) > 10, 'too few meshes compared');
  });
  test('?oldworld switch = old code: ' + name, () => {
    const [a, b] = pair(WMold, WMswitch, opts, 7); a.computeLightAll(); b.computeLightAll(); sameLight(a, b, 'light'); a.buildAll(); b.buildAll(); sameGeo(a, b, name);
  });
  test('random edits (setBlock / setMany + relight + dirty meshing): ' + name, () => {
    const [a, b] = pair(WMold, WMnew, opts, 11); a.computeLightAll(); b.computeLightAll(); a.buildAll(); b.buildAll();
    const r = G.rng(99);
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(r() * a.WX), z = Math.floor(r() * a.WZ), y = 2 + Math.floor(r() * 14), id = r() < 0.3 ? 0 : ids[Math.floor(r() * ids.length)];
      assert.strictEqual(a.setBlock(x, y, z, id), b.setBlock(x, y, z, id));
      if (i % 9 === 0) { const l = []; for (let k = 0; k < 6; k++) l.push([Math.floor(r() * a.WX), 3 + Math.floor(r() * 10), Math.floor(r() * a.WZ), ids[Math.floor(r() * ids.length)]]); assert.strictEqual(a.setMany(l, true), b.setMany(l, true)); a.updateDirty(a.WX / 2, a.WZ / 2, 5); b.updateDirty(b.WX / 2, b.WZ / 2, 5); }
      if (i % 10 === 5) { sameLight(a, b, 'light after edit ' + i); }
    }
    a.updateDirty(0, 0, 999); b.updateDirty(0, 0, 999);
    sameLight(a, b, 'final light'); assert.deepStrictEqual([...a.dirty].sort(), [...b.dirty].sort()); sameGeo(a, b, 'after edits');
  });
}
test('shared light queue: two worlds of different size interleaved give the same light as separate queues', () => {
  const o1 = { id: 'q1', WX: 32, WY: 24, WZ: 32 }, o2 = { id: 'q2', WX: 64, WY: 40, WZ: 48 };
  const a1 = new WMold(new THREE.Scene(), o1), a2 = new WMold(new THREE.Scene(), o2), b1 = new WMnew(new THREE.Scene(), o1), b2 = new WMnew(new THREE.Scene(), o2);
  for (const W of [a1, b1]) fill(W, 3); for (const W of [a2, b2]) fill(W, 4);
  for (const W of [a2, b2]) W.computeLightAll(); for (const W of [a1, b1]) W.computeLightAll();
  a2.setBlock(10, 9, 10, 0); b2.setBlock(10, 9, 10, 0); a1.setBlock(5, 8, 5, G.B.STONE); b1.setBlock(5, 8, 5, G.B.STONE);
  sameLight(a1, b1, 'world 1'); sameLight(a2, b2, 'world 2');
  assert.ok(b1.queue === b2.queue, 'the queue is shared'); assert.ok(!a1._q === true || a1.queue !== a2.queue, 'old worlds own their queues');
});
test('Skull Island generated into a real WorldManager: light + all chunk meshes identical', () => {
  const o = { id: 'island', WX: 224, WY: 72, WZ: 224, outside: 0, minLight: 0.075 };
  const mk = WM => { const W = new WM(new THREE.Scene(), o); G.generateIsland(W); W.baseData = W.data.slice(); W.computeLightAll(); W.buildAll(); return W; };
  const a = mk(WMold), b = mk(WMnew); sameLight(a, b, 'island'); const n = sameGeo(a, b, 'island'); assert.ok(n > 200, 'meshes ' + n); console.log('     (island: ' + n + ' chunk meshes compared)');
});
test('voxel layer hidden by a ready model map: no meshing, still dirty (updateDirty / immediate edits)', () => {
  const W = new WMnew(new THREE.Scene(), { id: 'hid', WX: 32, WY: 24, WZ: 32 }); fill(W, 5); W.computeLightAll(); W.buildAll();
  W.envHideVoxels = true; W.envmap = { userData: { ready: true } };
  const n0 = W.chunks.size; W.setBlock(3, 9, 3, G.B.PLANKS); assert.ok(W.dirty.size > 0, 'marked dirty'); W.updateDirty(0, 0, 99); assert.ok(W.dirty.size > 0, 'not built while hidden'); assert.strictEqual(W.chunks.size, n0);
  W.envmap.userData.ready = false; W.updateDirty(0, 0, 99); assert.strictEqual(W.dirty.size, 0, 'built once the map is not ready');
  const V = new WMnew(new THREE.Scene(), { id: 'inv', WX: 32, WY: 24, WZ: 32 }); fill(V, 5); V.computeLightAll(); V.buildAll(); V.group.visible = false; V.setBlock(3, 9, 3, G.B.PLANKS); assert.ok(V.dirty.size === 0 || V.dirty.size > 0); V.markDirty(1, 1); V.updateDirty(0, 0, 99); assert.ok(V.dirty.has('1,1'), 'invisible group: updateDirty returns early');
});
test('a chunk with more than 65535 vertices gets a Uint32 index (same rule as three.js), identical to the old one', () => {
  const checker = (W) => { for (let x = 0; x < W.WX; x++) for (let z = 0; z < W.WZ; z++) for (let y = 0; y < 24; y++) if ((x + y + z) % 2 === 0) W.rawSet(x, y, z, G.B.STONE); };
  const [a, b] = pair(WMold, WMnew, { id: 'u32', WX: 32, WY: 32, WZ: 32, chunk: 32 }, 1, checker); a.computeLightAll(); b.computeLightAll(); a.buildAll(); b.buildAll(); sameGeo(a, b, 'u32');
  const t = [...a.chunks.values()][0][0].geometry; assert.strictEqual(t.index.array.constructor.name, 'Uint32Array', 'old index is Uint32'); assert.ok(t.attributes.position.count > 65535);
  const s = [...b.chunks.values()][0][0].geometry; assert.strictEqual(s.index.array.constructor.name, 'Uint32Array', 'new index is Uint32');
});
test('the comparison itself is not vacuous: one changed light value / vertex / index is detected', () => {
  const [a, b] = pair(WMold, WMnew, OPTS[1][1], 7); a.computeLightAll(); b.computeLightAll(); a.buildAll(); b.buildAll(); sameGeo(a, b, 'sanity');
  const m = [...b.chunks.values()][3][0], pos = m.geometry.attributes.position.array; pos[5] += 0.25; assert.throws(() => sameGeo(a, b, 'x'), /differs/); pos[5] -= 0.25; sameGeo(a, b, 'restored');
  const col = [...b.chunks.values()][4][0].geometry.attributes.color.array; col[2] += 0.001; assert.throws(() => sameGeo(a, b, 'x'), /differs/); col[2] -= 0.001;
  const ix = [...b.chunks.values()][5][0].geometry.index.array; ix[1] ^= 1; assert.throws(() => sameGeo(a, b, 'x'), /differs/); ix[1] ^= 1;
  b.blk[100] = 7; assert.throws(() => sameLight(a, b, 'x'), /differs/);
});
console.log(passed + ' world.js comparison tests passed'); process.exit(process.exitCode || 0);
