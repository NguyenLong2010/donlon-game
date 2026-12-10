// [C4] navigation.js (AUDIT_LAG C-11): A* returns exactly the same paths with the numeric node keys / constant direction table.
//   node tests/c4_nav_compare.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global; global.location = { search: '' };
for (const f of ['util.js', 'blocks.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
const G = global.G;
function load(file, search) { global.location = { search }; vm.runInThisContext(fs.readFileSync(file, 'utf8'), { filename: file }); return { Nav: G.Navigator, bodyFree: G.bodyFree }; }
const OLD = load('F:/DonLon_Web/_backup/C/navigation.js', ''), NEW = load(path.join(__dirname, '..', 'src', 'navigation.js'), ''), SW = load(path.join(__dirname, '..', 'src', 'navigation.js'), '?nonavopt');
const WX = 48, WY = 24, WZ = 48; const r = G.rng(2026), data = new Uint8Array(WX * WY * WZ);
const stone = G.B.STONE; const idx = (x, y, z) => x + WX * (z + WZ * y);
for (let x = 0; x < WX; x++) for (let z = 0; z < WZ; z++) { const h = 4 + (r() < 0.12 ? Math.floor(r() * 3) : 0); for (let y = 0; y < h; y++) data[idx(x, y, z)] = stone; if (r() < 0.16) for (let y = h; y < h + 3; y++) data[idx(x, y, z)] = stone; }
const world = { WX, WY, WZ, data, solidLUT: G.BLOCKS.map ? null : null, get(x, y, z) { if (y < 0) return stone; if (y >= WY || x < 0 || z < 0 || x >= WX || z >= WZ) return 0; return data[idx(x, y, z)]; }, isSolid(x, y, z) { return !!this.get(Math.floor(x), Math.floor(y), Math.floor(z)); }, navRevision: 0 };
let n = 0, found = 0, same = 0;
for (let i = 0; i < 400; i++) {
  const sx = 2 + Math.floor(r() * (WX - 4)), sz = 2 + Math.floor(r() * (WZ - 4)), gx = 2 + Math.floor(r() * (WX - 4)), gz = 2 + Math.floor(r() * (WZ - 4));
  const o = { radius: 0.3, height: 1.8, maxNodes: i % 5 === 0 ? 300 : 1400 };
  const a = new OLD.Nav(world), b = new NEW.Nav(world), c = new SW.Nav(world);
  G.Navigator = OLD.Nav; G.bodyFree = OLD.bodyFree; const pa = a.path({ x: sx + 0.5, y: 4, z: sz + 0.5 }, { x: gx + 0.5, y: 4, z: gz + 0.5 }, o);
  G.Navigator = NEW.Nav; G.bodyFree = NEW.bodyFree; const pb = b.path({ x: sx + 0.5, y: 4, z: sz + 0.5 }, { x: gx + 0.5, y: 4, z: gz + 0.5 }, o);
  G.bodyFree = SW.bodyFree; const pc = c.path({ x: sx + 0.5, y: 4, z: sz + 0.5 }, { x: gx + 0.5, y: 4, z: gz + 0.5 }, o);
  assert.deepStrictEqual(pb, pa, 'path ' + i); assert.deepStrictEqual(pc, pa, '?nonavopt path ' + i); assert.strictEqual(b.visited, a.visited, 'same number of nodes visited ' + i);
  n++; if (pa.length) found++;
}
console.log('  ✔ ' + n + ' A* searches (' + found + ' with a path): identical paths and visited-node counts, numeric keys / ?nonavopt / old file');
process.exit(0);
