// [C4] mobile_c.js (AUDIT_LAG C-1): the free-memory paths run on desktop too (?nofree = old), phone-only limits stay phone-only.
//   node tests/c4_mobile_free.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const FILE = path.join(__dirname, '..', 'src', 'mobile_c.js');
global.window = global; global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
const setNav = o => Object.defineProperty(global, 'navigator', { value: o, configurable: true, writable: true });
setNav({ maxTouchPoints: 0 }); global.matchMedia = () => ({ matches: false });
const handlers = []; global.document = { addEventListener: (n, f) => handlers.push([n, f]), createElement: () => ({ getContext: () => ({}) }) };
global.G = global.G || {}; global.HTMLImageElement = function () { }; global.HTMLCanvasElement = function () { };
let passed = 0; const queue = []; const test = (n, fn) => queue.push([n, fn]);
function load(search, touch) {
  delete global.DONLON_MOBILE; delete global.DONLON_MOBILE_API; delete global.DONLON_FREE; delete G.MobileC; handlers.length = 0;
  global.location = { search }; setNav({ maxTouchPoints: touch ? 5 : 0 }); global.matchMedia = () => ({ matches: !!touch });
  if (touch) global.ontouchstart = null; else delete global.ontouchstart;
  const realFetch = global.fetch, realSI = global.setInterval; global.setInterval = () => 0;   // no 700 ms timer in the test
  const warn = console.warn;
  vm.runInThisContext(fs.readFileSync(FILE, 'utf8'), { filename: 'mobile_c.js' });
  global.setInterval = realSI; const fetchPatched = global.fetch !== realFetch; global.fetch = realFetch; console.warn = warn;
  for (const [n, f] of handlers) if (n === 'DOMContentLoaded') f();
  return { api: global.DONLON_MOBILE_API, mobile: global.DONLON_MOBILE, fetchPatched };
}
const world = (id, visible) => { const grp = new THREE.Group(); grp.visible = visible; const env = new THREE.Group(); env.visible = visible; const chunks = new Map(); const ms = []; for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() })); grp.add(m); ms.push(m); } chunks.set('0,0', ms);
  const e = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() })); env.add(e); return { id, group: grp, envmap: Object.assign(env, { userData: { ready: true } }), chunks, dirty: new Set(['1,1']), envHideVoxels: false, buildAll() { this.rebuilt = (this.rebuilt || 0) + 1; this.chunks.set('0,0', [new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())]); this.dirty.clear(); }, e }; };
const watch = o => { const c = { g: 0, m: 0, t: 0 }; const geo = o.geometry; geo.addEventListener('dispose', () => c.g++); const mt = o.material; if (mt.map) mt.map.addEventListener('dispose', () => c.t++); o.__c = c; return c; };

test('desktop: the API exists (G.MobileC), the phone limits do not (no fetch gate, no texture shrink, DONLON_MOBILE false)', () => {
  const r = load('', false); assert.strictEqual(r.mobile, false); assert.ok(r.api && global.G.MobileC === r.api, 'G.MobileC set on desktop'); assert.strictEqual(r.fetchPatched, false, 'fetch is not patched on desktop');
  const d = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'image'); assert.ok(!d.set.toString().includes('shrink'), 'Texture.image setter untouched');
  assert.strictEqual(global.DONLON_FREE, true);
});
test('?nofree on desktop: nothing is installed (old behaviour)', () => { const r = load('?nofree', false); assert.strictEqual(r.api, undefined); assert.strictEqual(global.G.MobileC, undefined); assert.strictEqual(global.DONLON_FREE, false); });
test('phone (?mobile): still gated + shrinking, API present', () => { const r = load('?mobile', false); assert.strictEqual(r.mobile, true); assert.ok(r.api); assert.strictEqual(r.fetchPatched, true, 'fetch gate on the phone'); assert.ok(Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'image').set.toString().includes('shrink')); });
test('desktop afterSwitch frees the CHUNK meshes of hidden worlds and of a world hidden by its model map; the shown voxel world keeps them', async () => {
  const r = load('', false), main = world('main', true), isl = world('island', false), re4 = world('re4', true);
  re4.envHideVoxels = true;   // shown, but drawn by the model map (ready) -> its voxel chunks are not needed
  const scene = new THREE.Scene(); for (const w of [main, isl, re4]) { scene.add(w.group); scene.add(w.envmap); }
  const game = { worlds: { main, island: isl, re4 }, scene, worldId: 'main' };
  const realST = global.setTimeout; global.setTimeout = fn => { fn(); return 0; };
  let log = ''; const l = console.log; console.log = s => { log += s; };
  try { r.api.afterSwitch(game, 'main'); } finally { global.setTimeout = realST; console.log = l; }
  assert.strictEqual(main.chunks.size, 1, 'shown voxel world keeps its chunks'); assert.strictEqual(isl.chunks.size, 0, 'hidden world: chunks freed'); assert.strictEqual(re4.chunks.size, 0, 'model-map world: chunks freed');
  assert.ok(isl._mcFreed && re4._mcFreed && !main._mcFreed); assert.strictEqual(isl.group.children.length, 0, 'meshes removed from the group');
  // beforeSwitch to the hidden world rebuilds its voxels
  r.api.beforeSwitch(game, 'island'); assert.strictEqual(isl.rebuilt, 1); assert.strictEqual(isl.chunks.size, 1); assert.ok(!isl._mcFreed);
  r.api.beforeSwitch(game, 're4'); assert.ok(!re4.rebuilt, 'a model-map world is not rebuilt');
});
test('desktop GPU free only touches hidden worlds (roots), phone frees every hidden object', () => {
  const r = load('', false); const scene = new THREE.Scene();
  const a = world('a', true), b = world('b', false); scene.add(a.group, a.envmap, b.group, b.envmap);
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() })); hidden.visible = false; scene.add(hidden);   // e.g. a boss that is not shown: NOT a world
  const cs = [a.e, b.e, hidden].map(watch);
  const res = r.api.freeHiddenGPU(scene, [b.group, b.envmap]);
  assert.deepStrictEqual(cs.map(c => c.g), [0, 1, 0], 'only the hidden world geometry is disposed'); assert.deepStrictEqual(cs.map(c => c.t), [0, 1, 0]); assert.ok(res.g >= 1);
  const res2 = r.api.freeHiddenGPU(scene);   // no roots = old phone behaviour: every hidden object
  assert.ok(cs[2].g === 1, 'phone mode frees the hidden boss too');
});
test('shared geometry used by a visible object is never freed', () => {
  const r = load('', false), scene = new THREE.Scene(), a = world('a', true), b = world('b', false); const shared = a.e.geometry; b.e.geometry = shared; scene.add(a.group, a.envmap, b.group, b.envmap);
  let n = 0; shared.addEventListener('dispose', () => n++); r.api.freeHiddenGPU(scene, [b.group, b.envmap]); assert.strictEqual(n, 0);
});
(async () => { for (const [n, fn] of queue) { try { await fn(); passed++; console.log('  ✔', n); } catch (e) { console.error('  ✘', n, '\n   ', (e.stack || e.message).split('\n').slice(0, 5).join('\n    ')); process.exitCode = 1; } } console.log(passed + '/' + queue.length + ' mobile_c free-path tests passed'); process.exit(process.exitCode || 0); })();
