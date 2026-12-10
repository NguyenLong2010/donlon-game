// [B] model cache test (no browser): node tests/modelcache_b.test.js
// Real THREE r160 + real GLB files from models/ and maps/bosses/. Checks that a clone of the once-parsed template
//  - shares geometry / textures / AnimationClips / inverse binds, but owns bones, skeleton and materials,
//  - animates independently of the template and of other clones, and skins to the SAME vertices as a fresh legacy parse,
//  - disposes without touching shared geometry / textures, and that releaseGLBTemplate really frees them.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global;
global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
global.location = { search: process.env.TEST_QS || '' };
global.document = { hidden: false };
global.Image = class { set src(v) { this._s = v; setTimeout(() => { this.complete = true; this.width = this.height = 1; if (this.onload) this.onload(); }, 1); } get src() { return this._s; } };
global.G = {};
const run = f => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
run('glb.js'); run('modelcache_b.js');
const G = global.G, T = THREE;
const model = rel => fs.readFileSync(path.join(__dirname, '..', rel));
const ab = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

let passed = 0, failed = 0;
const test = async (n, fn) => { try { await fn(); passed++; console.log('  ok  ', n); } catch (e) { failed++; process.exitCode = 1; console.error('  FAIL', n, '\n     ', e.stack.split('\n').slice(0, 3).join('\n      ')); } };
const meshes = (o, skinnedOnly) => { const r = []; o.traverse(m => { if (m.isMesh && (!skinnedOnly || m.isSkinnedMesh)) r.push(m); }); return r; };
const bones = o => { const r = []; o.traverse(m => { if (m.isBone) r.push(m); }); return r; };

(async () => {
  const buf = ab(model('models/main/Lon.glb'));          // 2.6 MB, skinned, 31 clips
  console.log('modelcache_b — Lon.glb', (buf.byteLength / 1048576).toFixed(1), 'MB');

  await test('template is parsed once, N clones do not parse again', () => {
    const t0 = Date.now(); const t = G.glbTemplate(buf, 'main_lon'); const parseMs = Date.now() - t0;
    const t1 = Date.now(); const cl = []; for (let i = 0; i < 5; i++) cl.push(G.instantiateGLB(buf, 'main_lon')); const cloneMs = (Date.now() - t1) / 5;
    console.log('       parse ' + parseMs + ' ms, clone ' + cloneMs.toFixed(2) + ' ms each');
    const s = G.glbTemplateStats(); assert.strictEqual(s.parsed, 1); assert.strictEqual(s.clones, 5); assert.strictEqual(G.glbTemplate(buf, 'main_lon'), t);
    assert.ok(cloneMs < parseMs, 'clone must be cheaper than parse');
  });

  const tpl = G.glbTemplate(buf, 'main_lon');
  const A = G.instantiateGLB(buf, 'main_lon'), B = G.instantiateGLB(buf, 'main_lon');

  await test('geometry, clips, inverse binds and textures are shared; bones, skeleton, materials are not', () => {
    const tm = meshes(tpl.scene), am = meshes(A.scene), bm = meshes(B.scene);
    assert.ok(tm.length > 0 && tm.length === am.length && am.length === bm.length);
    for (let i = 0; i < tm.length; i++) {
      assert.strictEqual(am[i].geometry, tm[i].geometry); assert.strictEqual(bm[i].geometry, tm[i].geometry);
      assert.notStrictEqual(am[i].material, tm[i].material); assert.notStrictEqual(am[i].material, bm[i].material);
      assert.strictEqual(am[i].material.map, tm[i].material.map);     // same Texture object
      assert.strictEqual(am[i].name, tm[i].name);
    }
    assert.strictEqual(A.animations, tpl.animations); assert.ok(A.animations.length >= 20);
    const ts = meshes(tpl.scene, true)[0], as = meshes(A.scene, true)[0];
    assert.notStrictEqual(as.skeleton, ts.skeleton); assert.strictEqual(as.skeleton.boneInverses, ts.skeleton.boneInverses);
    const abones = new Set(bones(A.scene)), tbones = new Set(bones(tpl.scene));
    assert.strictEqual(as.skeleton.bones.length, ts.skeleton.bones.length);
    as.skeleton.bones.forEach((b, i) => { assert.ok(abones.has(b), 'bone of the clone skeleton must live in the clone tree'); assert.ok(!tbones.has(b)); assert.strictEqual(b.name, ts.skeleton.bones[i].name, 'bone order / names preserved'); });
  });

  await test('one Skeleton per skin (parts of one skin share it)', () => {
    const sk = new Set(meshes(tpl.scene, true).map(m => m.skeleton));
    const nSkins = tpl.json.skins.length; assert.strictEqual(sk.size, nSkins, 'skeletons ' + sk.size + ' vs skins ' + nSkins);
  });

  await test('instance animates alone; clips drive the clone, not the template or the other clone', () => {
    const mx = new T.AnimationMixer(A.scene), clip = A.animations.find(c => c.name === 'Walk_Loop') || A.animations[1];
    mx.clipAction(clip).play(); mx.update(0.37); A.scene.updateMatrixWorld(true);
    // the bone whose rotation track changes most over the clip
    let best = null, bd = 0;
    for (const tr of clip.tracks) { if (!/\.quaternion$/.test(tr.name)) continue; const v = tr.values, m = (v.length >> 3) * 4, d = Math.abs(v[0] - v[m]) + Math.abs(v[1] - v[m + 1]) + Math.abs(v[2] - v[m + 2]); if (d > bd) { bd = d; best = tr.name.replace(/\.quaternion$/, ''); } }
    assert.ok(best, 'a rotating bone exists');
    const find = o => bones(o.scene).find(b => b.name === best);
    const qa = find(A).quaternion, qb = find(B).quaternion, qt = find(tpl).quaternion;
    assert.ok(qa.angleTo(qb) > 1e-4 && qa.angleTo(qt) > 1e-4, 'the animated bone must differ from untouched ones (' + best + ')');
    assert.ok(qb.angleTo(qt) < 1e-9, 'untouched clone equals the template');
  });

  await test('clone skins to the same vertices as a fresh legacy parse (same time in the same clip)', () => {
    const L = G.parseGLB(buf, 'legacy_lon');                       // old path: nothing shared
    const C = G.instantiateGLB(buf, 'main_lon');
    const clipName = 'Sword_Regular_A', find = o => o.animations.find(c => c.name === clipName) || o.animations[3];
    const set = (o, t) => { const mx = new T.AnimationMixer(o.scene); mx.clipAction(find(o)).play(); mx.update(t); o.scene.updateMatrixWorld(true); return meshes(o.scene, true); };
    const ml = set(L, 0.4), mc = set(C, 0.4);
    assert.strictEqual(ml.length, mc.length);
    const v1 = new T.Vector3(), v2 = new T.Vector3(); let maxd = 0, n = 0;
    for (let k = 0; k < ml.length; k++) {
      ml[k].skeleton.update(); mc[k].skeleton.update();
      const cnt = ml[k].geometry.attributes.position.count, step = Math.max(1, Math.floor(cnt / 300));
      for (let i = 0; i < cnt; i += step) { ml[k].getVertexPosition(i, v1); mc[k].getVertexPosition(i, v2); maxd = Math.max(maxd, v1.distanceTo(v2)); n++; }
    }
    console.log('       compared ' + n + ' vertices, max distance ' + maxd.toExponential(2));
    assert.ok(maxd < 1e-5, 'skinned vertices differ by ' + maxd);
    // the comparison is only meaningful if the clip really moved the mesh: compare with an un-animated clone
    const R0 = G.instantiateGLB(buf, 'main_lon'); R0.scene.updateMatrixWorld(true); const mr = meshes(R0.scene, true); let moved = 0;
    for (let k = 0; k < mr.length; k++) { mr[k].skeleton.update(); const cnt = mr[k].geometry.attributes.position.count; for (let i = 0; i < cnt; i += Math.max(1, Math.floor(cnt / 300))) { mr[k].getVertexPosition(i, v1); mc[k].getVertexPosition(i, v2); moved = Math.max(moved, v1.distanceTo(v2)); } }
    assert.ok(moved > 0.01, 'animation moved vertices by ' + moved);
  });

  await test('legacy material properties are kept on the clone', () => {
    const L = G.parseGLB(buf, 'legacy_lon2'), lm = meshes(L.scene), cm = meshes(A.scene);
    for (let i = 0; i < lm.length; i++) {
      const a = lm[i].material, b = cm[i].material;
      assert.ok(a.color.equals(b.color)); assert.strictEqual(a.metalness, b.metalness); assert.strictEqual(a.roughness, b.roughness);
      assert.strictEqual(a.side, b.side); assert.strictEqual(a.transparent, b.transparent); assert.strictEqual(a.alphaTest, b.alphaTest);
      assert.ok(a.emissive.equals(b.emissive)); assert.ok(b.userData.baseEmissive && b.userData.baseEmissive.isColor, 'baseEmissive must stay a Color');
      assert.strictEqual(!!a.map, !!b.map);
    }
  });

  await test('emissiveMap stays unset by default (hit-flash colour is not multiplied by the texture); ?unifyemissive sets it', () => {
    const on = /unifyemissive/.test(process.env.TEST_QS || '');
    for (const m of meshes(tpl.scene)) { const mt = m.material; if (mt.map) { if (on) { assert.strictEqual(mt.emissiveMap, mt.map); assert.ok(mt.emissive.r === 0); } else assert.ok(!mt.emissiveMap); } }
  });

  await test('dispose of shared geometry / textures is a no-op; releaseGLBTemplate really disposes', async () => {
    const g = meshes(tpl.scene)[0].geometry; let disposed = 0; g.addEventListener('dispose', () => disposed++);
    g.dispose(); assert.strictEqual(disposed, 0, 'shared geometry dispose must do nothing');
    const texes = G.glbTemplateTextures(); assert.ok(texes.length > 0, 'template has textures');
    let tdisp = 0; for (const t of texes) t.addEventListener('dispose', () => tdisp++);
    for (const t of texes) t.dispose(); assert.strictEqual(tdisp, 0, 'cached texture dispose must do nothing'); assert.ok(texes.every(t => t.userData.cached));
    // a rig dispose pattern: geometry + material of the CLONE
    for (const m of meshes(A.scene)) { m.geometry.dispose(); m.material.dispose(); }
    assert.strictEqual(disposed, 0);
    assert.ok(G.releaseGLBTemplate('main_lon')); assert.ok(disposed >= 1, 'release must dispose the geometry'); assert.ok(tdisp >= 1, 'release must dispose the textures');
    assert.strictEqual(G.glbTemplateStats().templates, 0);
    const again = G.instantiateGLB(buf, 'main_lon'); assert.ok(meshes(again.scene).length > 0, 'a released model can be cloned again (re-parse)');
  });

  await test('noMesh clone keeps only the bone tree (UAL animation skeleton)', () => {
    const u = ab(model('maps/bosses/UALg1.glb'));
    const ual = G.instantiateGLB(u, 'bossC:UAL1', { noMesh: true });       // the real UAL file has no mesh at all: only bones + clips
    assert.strictEqual(meshes(ual.scene).length, 0); assert.ok(bones(ual.scene).length > 30);
    const mx = new T.AnimationMixer(ual.scene), c = ual.animations[0]; mx.clipAction(c).play(); mx.update(0.2);   // clips bind to the cloned bones by name
    assert.ok(ual.animations.length > 10);
    const full = G.instantiateGLB(buf, 'main_lon_nm'), skel = G.instantiateGLB(buf, 'main_lon_nm', { noMesh: true });
    assert.strictEqual(meshes(skel.scene).length, 0); assert.ok(meshes(full.scene).length > 0);
    assert.strictEqual(bones(skel.scene).length, bones(full.scene).length);
  });

  await test('shareMaterials keeps the template materials (animals)', () => {
    const t = G.glbTemplate(buf, 'share_lon'), s = G.instantiateGLB(buf, 'share_lon', { shareMaterials: true });
    assert.strictEqual(meshes(s.scene)[0].material, meshes(t.scene)[0].material);
  });

  await test('ModelCacheB: register / preload / stats / release / take', async () => {
    const MC = G.ModelCacheB; assert.ok(MC && !MC.off);
    for (const f of ['preload', 'prebuild', 'warm', 'release', 'stats', 'take']) assert.strictEqual(typeof MC[f], 'function', f);
    let loaded = 0;
    MC.register(['Test.glb', 'test_kind'], () => { loaded++; return MC.defer(() => G.glbTemplate(buf, 'test:lon')); });
    await MC.preload(['Test.glb', 'test_kind', 'unknown_key.glb']); assert.strictEqual(loaded, 1, 'loader runs once');
    assert.ok(G.hasGLBTemplate('test:lon'));
    let made = 0; MC.defineKind('lonbox', ['Test.glb'], o => { made++; const c = G.instantiateGLB(buf, 'test:lon'); return { root: c.scene, dispose() { made--; } }; });
    await MC.prebuild('lonbox', 2); assert.strictEqual(MC.stats().instances, 2);
    const r = MC.take('lonbox'); assert.ok(r && r.root); assert.strictEqual(MC.stats().instances, 1);
    const st = MC.stats(); assert.ok(st.templates >= 1 && st.textures >= 1, JSON.stringify(st));
    MC.release(['test:lon']); assert.strictEqual(MC.stats().instances, 0, 'spare rigs disposed'); assert.strictEqual(made, 1, 'only the taken one is left alive');
    assert.ok(G.hasGLBTemplate('test:lon'), 'kept key survives');
    MC.release([]); assert.ok(!G.hasGLBTemplate('test:lon'));
  });

  await test('warm() compiles + uploads through a fake renderer', async () => {
    const MC = G.ModelCacheB; G.glbTemplate(buf, 'warm:lon'); await G.glbTexturesReady();
    const calls = { compile: 0, tex: 0 };
    const renderer = { compileAsync: (o, cam, sc) => { calls.compile++; assert.ok(o && cam && sc); return Promise.resolve(); }, initTexture: t => { calls.tex++; } };
    await MC.warm(renderer, { layers: {} }, { isScene: true });
    assert.ok(calls.compile >= 1 && calls.tex >= 1, JSON.stringify(calls));
  });

  await test('texture blob URLs are revoked once decoded', async () => {
    const revoked = []; const rv = URL.revokeObjectURL; URL.revokeObjectURL = u => { revoked.push(u); };
    G.glbTemplate(ab(model('models/main/Nhon.glb')), 'rev:nhon'); await G.glbTexturesReady(); await new Promise(r => setTimeout(r, 30));
    URL.revokeObjectURL = rv; assert.ok(revoked.length >= 1, 'revokeObjectURL called ' + revoked.length + ' times');
  });

  console.log(failed ? '\nFAILED ' + failed + ' / ' + (passed + failed) : '\nall ' + passed + ' passed');
  process.exit(failed ? 1 : 0);
})();
