// Part IV environment smoke test: voxel generation, safe spawns, named zones and routes.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global;
for (const f of ['util.js', 'blocks.js', 'part4environment.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
const G = global.G;
function makeWorld(WX, WY, WZ) {
  const data = new Uint8Array(WX * WY * WZ);
  return { WX, WY, WZ, data, inBounds(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < WX && y < WY && z < WZ; }, get(x, y, z) { if (y < 0) return G.B.BEDROCK; if (y >= WY || x < 0 || z < 0 || x >= WX || z >= WZ) return 0; return data[x + WX * (z + WZ * y)]; }, rawSet(x, y, z, id) { if (this.inBounds(x, y, z)) data[x + WX * (z + WZ * y)] = id; } };
}
const solid = (W, x, y, z) => G.BLOCKS[W.get(x, y, z)].solid;
const standable = (W, x, y, z) => solid(W, x, y - 1, z) && !solid(W, x, y, z) && !solid(W, x, y + 1, z);
function reach(W, from) {
  const q = [[Math.floor(from.x), Math.floor(from.y), Math.floor(from.z)]], seen = new Set(), key = (x, y, z) => (y * W.WZ + z) * W.WX + x; seen.add(key(...q[0]));
  while (q.length) { const [x, y, z] = q.pop(); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let dy = 1; dy >= -3; dy--) { const X = x + dx, Z = z + dz, Y = y + dy; if (!W.inBounds(X, Y, Z) || !standable(W, X, Y, Z)) continue; if (dy === 1 && solid(W, x, y + 2, z)) continue; const k = key(X, Y, Z); if (!seen.has(k)) { seen.add(k); q.push([X, Y, Z]); } break; } }
  return (x, y, z) => seen.has(key(Math.floor(x), Math.floor(y), Math.floor(z)));
}
let passed = 0; const test = (name, fn) => { try { fn(); passed++; console.log('  ✔', name); } catch (e) { console.error('  ✘', name, e.message); process.exitCode = 1; } };
const hnW = makeWorld(G.P4_HANOI.WX, G.P4_HANOI.WY, G.P4_HANOI.WZ); const H = G.generateHanoi(hnW);
console.log('Hanoi environment');
test('Hanoi spawn is safe', () => assert.ok(standable(hnW, H.spawn.x, H.spawn.y, H.spawn.z)));
test('Hanoi has meeting room and lobby areas', () => assert.ok(H.areas.some(a => a.name === 'Phòng họp khẩn cấp') && H.areas.some(a => a.name === 'Sảnh lớn')));
test('Hanoi forecourt reaches lobby', () => assert.ok(reach(hnW, H.spawn)(H.anchors.lobby[0], H.anchors.lobby[1], H.anchors.lobby[2])));
const tsW = makeWorld(G.P4_TRUONGSA.WX, G.P4_TRUONGSA.WY, G.P4_TRUONGSA.WZ); const T = G.generateTruongSa(tsW);
console.log('Truong Sa environment');
test('Truong Sa landing is safe', () => assert.ok(standable(tsW, T.spawn.x, T.spawn.y, T.spawn.z)));
test('Truong Sa has four named zones', () => assert.strictEqual(T.areas.filter(a => /^Khu [A-D]/.test(a.name)).length, 4));
const R = reach(tsW, T.spawn);
test('beach reaches research gate', () => assert.ok(R(T.anchors.gate[0], T.anchors.gate[1], T.anchors.gate[2])));
test('research gate reaches central hall', () => assert.ok(R(T.anchors.hall[0], T.anchors.hall[1], T.anchors.hall[2])));
// every story anchor and every building interior must be walkable from the landing (no sealed shells)
for (const k of ['lab', 'detention', 'boss']) test('anchor ' + k + ' reachable from the landing', () => assert.ok(R(T.anchors[k][0], T.anchors[k][1], T.anchors[k][2]) || R(T.anchors[k][0], T.anchors[k][1] + 1, T.anchors[k][2])));
for (const [name, p] of [['warehouse (Khu B) interior', [120, 15, 135]], ['lab (Khu C) interior', [60, 15, 90]], ['detention corridor', [50, 15, 114]]]) test(name + ' reachable', () => assert.ok(R(...p)));
const RH = reach(hnW, H.spawn);
for (const k of ['gate', 'lobby', 'meeting']) test('Hanoi anchor ' + k + ' reachable', () => assert.ok(RH(H.anchors[k][0], H.anchors[k][1], H.anchors[k][2]) || RH(H.anchors[k][0], H.anchors[k][1] + 1, H.anchors[k][2])));
for (const [name, p] of [['west annex', [40, 18, 93]], ['east annex', [90, 18, 93]]]) test('Hanoi ' + name + ' reachable', () => assert.ok(RH(...p)));
test('Hanoi gate anchor sits in the "Cổng chính" area', () => assert.strictEqual(G.hanoiAreaAt({ x: H.anchors.gate[0] + 0.5, y: H.anchors.gate[1] + 1, z: H.anchors.gate[2] + 0.5 }), 'Cổng chính'));
test('central hall boss floor has headroom', () => { for (let y = T.anchors.boss[1]; y < T.anchors.boss[1] + 8; y++) assert.ok(!solid(tsW, T.anchors.boss[0], y, T.anchors.boss[2])); });
console.log(`\n${passed} Part IV environment tests passed${process.exitCode ? ' — SOME FAILED' : ''}`);
