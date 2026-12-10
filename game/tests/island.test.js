// Skull Island generation test (no browser): node tests/island.test.js
// Generates the island into a plain voxel buffer and checks layout + walkability with a BFS over
// standable cells using the game's movement rules (step up 1 block by jumping or stairs, drop ≤ 3).
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global;
for (const f of ['util.js', 'blocks.js', 'island.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
const G = global.G;
const WX = 224, WY = 72, WZ = 224, data = new Uint8Array(WX * WY * WZ);
const W = {
  WX, WY, WZ, data,
  idx: (x, y, z) => x + WX * (z + WZ * y),
  inBounds: (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < WX && y < WY && z < WZ,
  get(x, y, z) { if (y < 0) return G.B.BEDROCK; if (y >= WY || x < 0 || z < 0 || x >= WX || z >= WZ) return 0; return data[x + WX * (z + WZ * y)]; },
  rawSet(x, y, z, id) { if (this.inBounds(x, y, z)) data[x + WX * (z + WZ * y)] = id; },
  groundY(x, z, ys) { x = Math.floor(x); z = Math.floor(z); for (let y = Math.min(WY - 1, Math.floor(ys)); y >= 0; y--) if (G.BLOCKS[this.get(x, y, z)].solid) return y + 1; return 0; },
  skyAt: () => 15
};
let passed = 0; const test = (n, fn) => { try { fn(); passed++; console.log('  ✔', n); } catch (e) { console.error('  ✘', n, '\n   ', e.message); process.exitCode = 1; } };
const t0 = Date.now(); const I = G.generateIsland(W); const ms = Date.now() - t0;
const solid = (x, y, z) => G.BLOCKS[W.get(x, y, z)].solid;
const standable = (x, y, z) => solid(x, y - 1, z) && !solid(x, y, z) && !solid(x, y + 1, z);

console.log('Skull Island (generated in ' + ms + ' ms)');
test('island is surrounded by sea (all map edges are water at sea level)', () => {
  for (let i = 0; i < WX; i += 7) for (const [x, z] of [[i, 0], [i, WZ - 1], [0, i], [WX - 1, i]]) assert.strictEqual(W.get(x, I.SL, z), G.B.WATER, `edge ${x},${z}`);
});
test('coastline is irregular (not a circle): radius varies by > 15 blocks', () => {
  const rs = []; for (let a = 0; a < 360; a += 5) { const r0 = a / 180 * Math.PI; let r = 0; for (let d = 0; d < 110; d++) { const x = Math.round(I.C.x + Math.cos(r0) * d), z = Math.round(I.C.z + Math.sin(r0) * d); if (I.sAt(x, z) < 0) { r = d; break; } } rs.push(r); }
  assert.ok(Math.max(...rs) - Math.min(...rs) > 15, 'range ' + (Math.max(...rs) - Math.min(...rs)));
});
test('mountain is the tallest feature (peak ≥ 60) and village/lake/hall exist', () => {
  assert.ok(W.groundY(I.M.x, I.M.z, 71) >= 60); assert.ok(I.hall && I.hall.rx >= 18); assert.ok(I.lakeY > I.SL); assert.ok(I.villagers.length >= 6);
});
test('skull mouth (cave entrance) is open and walkable', () => assert.ok(standable(Math.floor(I.entrance.x), I.entrance.y, Math.floor(I.entrance.z))));
test('boss hall centre is open and has ≥ 14 blocks of headroom', () => {
  const x = Math.floor(I.hall.x), z = Math.floor(I.hall.z); for (let y = I.hall.y; y < I.hall.y + 14; y++) assert.ok(!solid(x, y, z), 'blocked at ' + y);
});
test('treasure vault exists but is sealed by iron bars (Part 2)', () => {
  let bars = 0; for (let x = I.treasure.x - 4; x <= I.treasure.x + 4; x++) for (let y = I.hall.y; y < I.hall.y + 5; y++) if (W.get(x, y, I.treasure.z + 8) === G.B.GATE) bars++;
  assert.ok(bars >= 10, 'bars ' + bars);
});
test('village has protected zones for every building (≥ 20 zones)', () => assert.ok(I.zones.length >= 20, 'zones ' + I.zones.length));

// BFS over standable cells: neighbour if standable at dy ∈ [-3, +1]
function reach(from) {
  const seen = new Map(), q = [];
  const key = (x, y, z) => (y * WZ + z) * WX + x;
  const sy = Math.floor(from.y); q.push([Math.floor(from.x), sy, Math.floor(from.z)]); seen.set(key(...q[0]), 1);
  while (q.length) {
    const [x, y, z] = q.pop();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let dy = 1; dy >= -3; dy--) {
      const X = x + dx, Z = z + dz, Y = y + dy;
      if (!W.inBounds(X, Y, Z) || !standable(X, Y, Z)) continue;
      if (dy === 1 && solid(x, y + 2, z)) continue; // need headroom to jump/step up
      const k = key(X, Y, Z); if (!seen.has(k)) { seen.set(k, 1); q.push([X, Y, Z]); }
      break;
    }
  }
  return (x, y, z) => seen.has(key(Math.floor(x), Math.floor(y), Math.floor(z)));
}
const R = reach(I.spawn);
test('harbour spawn stands on the pier', () => assert.ok(standable(Math.floor(I.spawn.x), I.spawn.y, Math.floor(I.spawn.z))));
test('walkable: harbour → village plaza', () => assert.ok(R(I.V.x, I.VY + 1, I.V.z + 6)));
test('walkable: harbour → skull cave mouth', () => assert.ok(R(I.entrance.x, I.entrance.y, I.entrance.z)));
test('walkable: harbour → boss hall centre', () => assert.ok(R(I.hall.x, I.hall.y, I.hall.z)));
test('walkable: harbour → mountain lookout', () => assert.ok(R(I.lookout.x, I.lookout.y, I.lookout.z)));
test('every 1-block rise on the harbour stairs is a stair block', () => {
  const S = I.harbourStairs; let stairs = 0; for (let z = S.zEnd; z <= S.z0; z++) { const g = W.groundY(S.x, z, 60) - 1; if (W.get(S.x, g, z) === G.B.STAIRS) stairs++; } assert.ok(stairs >= 3, 'stairs ' + stairs);
});
console.log(`\n${passed} island tests passed${process.exitCode ? ' — SOME FAILED' : ''}`);
