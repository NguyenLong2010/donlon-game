// [D 10/12] src/perf_d.js: character culling in the main render pass only, restored right after; integrated-GPU preset; kick prewarm.
// Node test with real three.js objects (skinned meshes with skeletons) and a fake renderer.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), THREE = require('../../three.min.js');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n  ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n  ')); } }

function load(search, gpu, extra) {
  const G = {}, timers = [];
  const x = { G, THREE, console, URLSearchParams, location: { search: search || '' }, performance, setInterval: (f) => { timers.push(f); return 1; }, setTimeout, requestIdleCallback: f => f() };
  x.window = x; Object.assign(x, extra || {}); vm.createContext(x);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/perf_d.js'), 'utf8'), x);
  const PF = G.PerfD;
  // a character: model root > [bone root > hips] + skinned body + a hat on the hips
  const character = (x0, z0, h) => {
    const root = new THREE.Group(); root.position.set(x0, 0, z0);
    const b0 = new THREE.Bone(), hips = new THREE.Bone(); hips.position.y = h / 2; b0.add(hips); root.add(b0);
    const geo = new THREE.BoxGeometry(0.6, h, 0.4); geo.translate(0, h / 2, 0);
    const n = geo.attributes.position.count; geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n * 4).fill(0).map((v, i) => i % 4 === 0 ? 1 : 0), 4));
    const body = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial()); body.frustumCulled = false; root.add(body); body.bind(new THREE.Skeleton([b0, hips]));
    const hat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), new THREE.MeshBasicMaterial()); hat.frustumCulled = false; hips.add(hat);
    const head = new THREE.Bone(); head.position.y = h / 2; hips.add(head); body.skeleton.bones.push(head);   // top of the body
    root.updateMatrixWorld(true);   // (a frame has been drawn since it was added)
    return { root, body, hat };
  };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 600);
  camera.position.set(0, 1.6, 0); camera.lookAt(0, 1.6, -10);   // looks down -Z
  const seen = [];
  // like WebGLRenderer: the world matrices are brought up to date inside render() (the cull pass before it reads last frame's)
  const renderer = { render(s, c) { s.updateMatrixWorld(); if (s.isScene) s.onBeforeRender(this, s, c); const vis = []; s.traverse(o => { if (o.isMesh) { let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; if (v) vis.push(o); } }); seen.push({ s, c, vis }); },
    getContext: () => ({ getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }), getParameter: () => gpu || 'NVIDIA GeForce RTX 2060 SUPER' }) };
  const game = { renderer, scene, camera, settings: { gfx: 'high' }, mode: 'play', applied: 0, applyGfx() { this.applied++; } };
  G.game = game;
  return { G, PF, scene, camera, renderer, game, character, seen, tick: () => timers.forEach(f => f()) };
}
const ids = arr => arr.map(o => o.name).sort();

test('installs on the game renderer once (poll), ?noperfd = nothing', () => {
  const A = load(''); const R0 = A.renderer.render; A.tick(); assert.notStrictEqual(A.renderer.render, R0); const R1 = A.renderer.render; A.tick(); assert.strictEqual(A.renderer.render, R1);
  const B = load('?noperfd'); const r0 = B.renderer.render; B.tick(); assert.strictEqual(B.renderer.render, r0);
});
test('main pass: characters in view are drawn, behind the camera / beyond the fog are not; restored right after the draw', () => {
  const A = load(''); A.tick();
  const front = A.character(0, -8, 1.8), behind = A.character(0, 8, 1.8), foggy = A.character(0, -90, 1.8), edge = A.character(5.2, -8, 1.8);
  front.body.name = 'front'; behind.body.name = 'behind'; foggy.body.name = 'foggy'; edge.body.name = 'edge';
  front.hat.name = 'frontHat'; behind.hat.name = 'behindHat';
  for (const c of [front, behind, foggy, edge]) A.scene.add(c.root);
  A.scene.fog = new THREE.Fog(0xffffff, 25, 58);
  A.renderer.render(A.scene, A.camera);
  const drawn = ids(A.seen[0].vis);
  assert.ok(drawn.includes('front') && drawn.includes('frontHat'), 'in view: ' + drawn);
  assert.ok(drawn.includes('edge'), 'at the edge of the picture (margin): ' + drawn);
  assert.ok(!drawn.includes('behind') && !drawn.includes('behindHat'), 'behind the camera, hat too: ' + drawn);
  assert.ok(!drawn.includes('foggy'), 'in the fog: ' + drawn);
  for (const c of [front, behind, foggy, edge]) { assert.strictEqual(c.body.visible, true); assert.strictEqual(c.hat.visible, true); }   // game state untouched
  assert.ok(A.PF.stats.groups === 4 && A.PF.stats.hidden >= 3, JSON.stringify(A.PF.stats));
  A.scene.fog = null; A.renderer.render(A.scene, A.camera); assert.ok(ids(A.seen[1].vis).includes('foggy'), 'no fog: far ones drawn');
});
test('other cameras / scenes are never culled; meshes the game hid stay hidden', () => {
  const A = load(''); A.tick(); const b = A.character(0, 8, 1.8); b.body.name = 'behind'; A.scene.add(b.root);
  const tv = new THREE.PerspectiveCamera(60, 1, 0.1, 100); tv.position.set(0, 1.6, 0); tv.lookAt(0, 1.6, 10);
  A.renderer.render(A.scene, tv); assert.ok(ids(A.seen[0].vis).includes('behind'), 'TV camera sees it');
  const f = A.character(0, -6, 1.8); f.body.name = 'front'; f.body.visible = false; A.scene.add(f.root); A.PF.lastScan = -1e9;
  A.renderer.render(A.scene, A.camera); assert.strictEqual(f.body.visible, false); assert.ok(!ids(A.seen[1].vis).includes('front'));
});
test('big set pieces (> MAX_R) and huge groups are never culled; ?nocharcull keeps the hook inert', () => {
  const A = load(''); A.tick(); const big = A.character(0, 60, 90); big.body.name = 'giantSet'; A.scene.add(big.root);
  A.renderer.render(A.scene, A.camera); assert.ok(ids(A.seen[0].vis).includes('giantSet'));
  const B = load('?nocharcull'); B.tick(); const c = B.character(0, 8, 1.8); c.body.name = 'behind'; B.scene.add(c.root); B.renderer.render(B.scene, B.camera); assert.ok(ids(B.seen[0].vis).includes('behind'));
});
test('a big boss is culled by its own size: a 10 m tall one just behind the camera edge is still drawn when it reaches into view', () => {
  const A = load(''); A.tick(); const t = A.character(0, 4, 10); t.body.name = 'talos'; A.scene.add(t.root);   // 4 m behind, 10 m tall
  A.renderer.render(A.scene, A.camera); assert.ok(ids(A.seen[0].vis).includes('talos'), 'radius covers it');
});
test('integrated / software GPU -> "med" / "low" preset once, never over the player\'s pick, never on phones, ?noautogfx', () => {
  const I = load('', 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)'); I.tick(); assert.strictEqual(I.game.settings.gfx, 'med'); assert.strictEqual(I.game.applied, 1);
  const S = load('', 'Google SwiftShader'); S.tick(); assert.strictEqual(S.game.settings.gfx, 'low');
  const N = load(''); N.tick(); assert.strictEqual(N.game.settings.gfx, 'high');
  const U = load('', 'Intel UHD'); U.game.settings.gfxUserSet = true; U.tick(); assert.strictEqual(U.game.settings.gfx, 'high');
  const L = load('', 'Intel UHD'); L.game.settings.gfx = 'low'; L.tick(); assert.strictEqual(L.game.settings.gfx, 'low', 'never raised');
  const M = load('', 'Intel UHD', { DONLON_MOBILE: true }); M.tick(); assert.strictEqual(M.game.settings.gfx, 'high', 'phones: touch_c.js decides');
  const O = load('?noautogfx', 'Intel UHD'); O.tick(); assert.strictEqual(O.game.settings.gfx, 'high');
});
test('takedown kick clips are sampled ahead once per model (idle), not during a scene, ?noprewarm', () => {
  const A = load(''); const calls = []; A.G.Takedown = { PROFILES: [{ clip: 'MX_Kick_Front' }, { clip: 'MX_Kick_Spin' }, { clip: 'Missing' }], scene: null };
  A.game.player = { char: { realKey: 'don', real: { clips: { MX_Kick_Front: {}, MX_Kick_Spin: {} } }, rootCurve(n) { calls.push(n); } } };
  A.tick(); A.tick(); assert.deepStrictEqual(calls, ['MX_Kick_Front', 'MX_Kick_Spin']);
  A.game.player.char.realKey = 'lon'; A.G.Takedown.scene = {}; A.tick(); assert.strictEqual(calls.length, 2, 'not during a scene');
  A.G.Takedown.scene = null; A.tick(); assert.strictEqual(calls.length, 4);
  const B = load('?noprewarm'); const c2 = []; B.G.Takedown = A.G.Takedown; B.game.player = { char: { realKey: 'x', real: { clips: { MX_Kick_Front: {} } }, rootCurve(n) { c2.push(n); } } }; B.tick(); assert.strictEqual(c2.length, 0);
});

// [D 10/12 b] plant cells of the environment map: med / low distance like envmap.js's small props, after envmap.js's own cull
function mapWith(A) {
  const holder = new THREE.Group(); holder.userData.ready = true; A.scene.add(holder); A.scene.userData.cullHolders = [holder];
  const cell = (name, z, ud) => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 2); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-1, 0, z)); m.setMatrixAt(1, new THREE.Matrix4().makeTranslation(1, 0, z)); m.computeBoundingSphere(); m.name = name; Object.assign(m.userData, { cullFar: true }, ud || {}); holder.add(m); return m; };
  const flowersFar = cell('Imported_Part3_Plants_Flower_4_Group_gltf:3', -50), flowersNear = cell('Imported_Part3_Plants_Flower_4_Group_gltf:1', -12);
  const grassSmall = cell('Imported_Part3_Plants_Grass_Wispy_Short_gltf:2', -50, { small: true }), treeFar = cell('Imported_Part3_Trees_Tree_A_static_glb:4', -50, { lodFar: true });
  const houseFar = cell('Imported_Part3_Houses_Barn:1', -50), rockFar = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()); rockFar.name = 'Plants_static_merged'; rockFar.position.z = -50; holder.add(rockFar);
  A.scene.updateMatrixWorld();
  return { holder, flowersFar, flowersNear, grassSmall, treeFar, houseFar, rockFar };
}
test('plants: far flower cells hidden at med / low only, envmap.js-managed cells (small, LOD trees) and non-plants untouched; restored after', () => {
  const A = load(''); A.tick(); const M = mapWith(A);
  A.renderer.render(A.scene, A.camera); let d = ids(A.seen[0].vis);
  assert.ok(d.some(n => /Flower_4_Group_gltf:3/.test(n)), 'high: unchanged ' + d);
  A.game.settings.gfx = 'low'; A.renderer.render(A.scene, A.camera); d = ids(A.seen[1].vis);
  assert.ok(!d.some(n => /Flower_4_Group_gltf:3/.test(n)), 'low: far flowers hidden ' + d);
  assert.ok(d.some(n => /Flower_4_Group_gltf:1/.test(n)), 'near flowers drawn');
  for (const n of ['Grass_Wispy', 'Tree_A', 'Houses_Barn', 'Plants_static_merged']) assert.ok(d.some(x => x.includes(n)), n + ' left to envmap.js / not a plant cell: ' + d);
  assert.strictEqual(M.flowersFar.visible, true, 'restored after the draw');
  A.game.settings.gfx = 'med'; A.renderer.render(A.scene, A.camera); assert.ok(!ids(A.seen[2].vis).some(n => /Flower_4_Group_gltf:3/.test(n)), 'med too');
  assert.strictEqual(A.PF.plantStats.cells, 2);
});
test('plants: runs after envmap.js\'s own cull (scene.onBeforeRender) and leaves it in place; a cell envmap.js hid stays hidden', () => {
  const A = load(''); A.tick(); const M = mapWith(A); A.game.settings.gfx = 'low';
  const order = []; A.scene.onBeforeRender = function () { order.push('envmap'); M.flowersNear.visible = false; };
  const mine = A.scene.onBeforeRender;
  const pp = A.PF.plantPass; A.PF.plantPass = function () { order.push('plants'); return pp.apply(this, arguments); };
  A.renderer.render(A.scene, A.camera);
  assert.deepStrictEqual(order, ['envmap', 'plants']); assert.strictEqual(A.scene.onBeforeRender, mine, 'envmap.js hook restored');
  assert.strictEqual(M.flowersNear.visible, false, 'not made visible by the restore');
  assert.ok(!Object.prototype.hasOwnProperty.call(load('').scene, 'onBeforeRender'));
});
test('plants: struggling GPU (resolution at its floor) counts one level lower; ?noplantcull; other cameras untouched', () => {
  const A = load(''); A.tick(); mapWith(A); A.renderer.getPixelRatio = () => 0.75; A.game._q = { ema: 25 };
  A.renderer.render(A.scene, A.camera); assert.strictEqual(A.PF.plantStats.lv, 1); assert.ok(!ids(A.seen[0].vis).some(n => /Flower_4_Group_gltf:3/.test(n)));
  const tv = new THREE.PerspectiveCamera(60, 1, 0.1, 100); tv.position.set(0, 1.6, 0); tv.lookAt(0, 1.6, -10); A.game.settings.gfx = 'low';
  A.renderer.render(A.scene, tv); assert.ok(ids(A.seen[1].vis).some(n => /Flower_4_Group_gltf:3/.test(n)), 'TV camera');
  const B = load('?noplantcull'); B.tick(); mapWith(B); B.game.settings.gfx = 'low'; B.renderer.render(B.scene, B.camera); assert.ok(ids(B.seen[0].vis).some(n => /Flower_4_Group_gltf:3/.test(n)));
});
test('Settings graphics menu marks the choice as the player\'s (no automatic preset over it next time)', () => {
  const listeners = []; const el = { addEventListener: (t, f) => listeners.push(f) }; let saved = null;
  const A = load('', 'Intel UHD', { document: { getElementById: id => id === 'setGfx' ? el : null } }); A.game.saves = { saveSettings: s => { saved = Object.assign({}, s); } };
  A.tick(); A.tick(); assert.strictEqual(listeners.length, 1, 'once');
  A.game.settings.gfx = 'high'; listeners[0](); assert.strictEqual(A.game.settings.gfxUserSet, true); assert.strictEqual(saved.gfxUserSet, true);
});

test('installed once even when another file wraps renderer.render on top (takedown_d.js FOV hook): no re-wrap every poll', () => {
  const A = load(''); A.tick(); const mine = A.renderer.render;
  const outer = function (s, c) { return mine.call(this, s, c); }; A.renderer.render = outer;   // like takedown_d.js installFov
  for (let i = 0; i < 5; i++) A.tick();
  assert.strictEqual(A.renderer.render, outer, 'not wrapped again');
  let n = 0; const pp = A.PF.cullPass; A.PF.cullPass = function () { n++; return pp.apply(this, arguments); };
  A.renderer.render(A.scene, A.camera); assert.strictEqual(n, 1, 'one pass per frame');
});

// [D 10/12 c] far tree LOD (island CommonTree): twin InstancedMesh with the reduced geometry, same material + instanceMatrix
const KEY = 'Imported_Part2_Quaternius_Nature_CommonTree_1_gltf';
function forest(A, lodGeo) {
  const holder = new THREE.Group(); holder.userData.ready = true; A.scene.add(holder); A.scene.userData.cullHolders = [holder];
  const mat = new THREE.MeshBasicMaterial(); mat.name = 'Bark_NormalTree';
  const geo = new THREE.BoxGeometry(1, 6, 1, 4, 12, 4); geo.translate(0, 3, 0);
  const cell = (z) => { const m = new THREE.InstancedMesh(geo, mat, 2); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-2, 0, z)); m.setMatrixAt(1, new THREE.Matrix4().makeTranslation(2, 0, z)); m.computeBoundingSphere(); m.name = KEY; m.userData.cullFar = true; holder.add(m); return m; };
  const near = cell(-15), far = cell(-80);
  A.scene.updateMatrixWorld();
  const lodMat = new THREE.MeshBasicMaterial(); lodMat.name = 'Bark_NormalTree';
  const lodScene = new THREE.Group(); lodScene.add(new THREE.Mesh(lodGeo, lodMat));
  A.G.parseGLB = () => ({ scene: lodScene });
  return { holder, near, far, mat };
}
const fakeFetch = { fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }) };
const settle = () => new Promise(r => setTimeout(r, 0));
async function atest(name, fn) { try { await fn(); passed++; console.log('ok ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n  ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n  ')); } }
(async () => {
  await atest('trees: a far cell draws the reduced twin (same material, same instance buffer), a near one the full tree; restored after; every preset', async () => {
    const A = load('', null, fakeFetch); A.tick(); const red = new THREE.BoxGeometry(1, 6, 1); red.translate(0, 3, 0); const F = forest(A, red);
    A.renderer.render(A.scene, A.camera); await settle(); await settle(); A.PF.PLANT_RESCAN = 0;   // first frames: the file loads
    for (const lv of ['high', 'low']) {
      A.game.settings.gfx = lv; A.seen.length = 0; A.renderer.render(A.scene, A.camera);
      const vis = A.seen[0].vis, twin = vis.find(o => o.name === KEY + ':lod_d');
      assert.ok(twin, lv + ': far cell drawn as the twin');
      assert.strictEqual(twin.material, F.mat); assert.strictEqual(twin.instanceMatrix, F.far.instanceMatrix); assert.strictEqual(twin.geometry, red);
      assert.ok(!vis.includes(F.far), lv + ': the full far cell not drawn'); assert.ok(vis.includes(F.near), lv + ': near cell full');
      assert.strictEqual(F.far.visible, true); assert.strictEqual(twin.visible, false, 'restored after the draw');
    }
    assert.strictEqual(A.PF.treeStats.pairs, 2);
    const B = load('?notreelod', null, fakeFetch); B.tick(); forest(B, red); B.renderer.render(B.scene, B.camera); await settle(); B.renderer.render(B.scene, B.camera);
    assert.ok(!B.seen[1].vis.some(o => /lod_d/.test(o.name)), '?notreelod');
  });
  await atest('trees: a reduced model that does not line up with the full one is never used', async () => {
    const A = load('', null, fakeFetch); A.tick(); const bad = new THREE.BoxGeometry(1, 6, 1); bad.translate(5, 3, 0); const F = forest(A, bad);
    const warn = console.warn; console.warn = () => { };
    A.renderer.render(A.scene, A.camera); await settle(); await settle(); A.PF.PLANT_RESCAN = 0; A.seen.length = 0; A.renderer.render(A.scene, A.camera);
    console.warn = warn;
    assert.ok(A.seen[0].vis.includes(F.far), 'full far cell drawn'); assert.ok(!A.seen[0].vis.some(o => /lod_d/.test(o.name)));
  });
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exit(1);
})();
