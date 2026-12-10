// [B] rig-level equivalence test (no browser): node tests/modelcache_b_rigs.test.js
// Builds real rigs (BossRig Mr. X 1 + 2 with the UAL retarget, own-clip BossRig, GlbRig Iron Man from p3assets, HumanRig villager)
// twice - once with the model cache and once with ?nomodelcache (old per-rig parse) - runs the same updates and compares every
// bone's world position. Also checks that the cached path really parses each file once and that dispose leaves shared data alone.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), cp = require('child_process');
const GAME = path.join(__dirname, '..');

if (process.argv[2] === '--sig') {
  global.window = global; global.THREE = require(path.join(GAME, '..', 'three.min.js'));
  global.location = { search: process.env.TEST_QS || '' };
  global.document = { readyState: 'complete', hidden: false, createElement: () => ({ getContext: () => ({}) }) };
  global.Image = class { set src(v) { setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
  global.G = {};
  global.fetch = async url => { const f = path.join(GAME, String(url).replace(/^\/game\//, '')); if (!fs.existsSync(f)) return { ok: false, status: 404 }; const b = fs.readFileSync(f); return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  const run = f => vm.runInThisContext(fs.readFileSync(path.join(GAME, 'src', f), 'utf8'), { filename: f });
  for (const f of ['util.js', 'p3assets.js', 'glb.js', 'modelcache_b.js', 'humanrig.js', 'bosses_c.js', 'bosses_h1.js']) run(f);
  const G = global.G;
  (async () => {
    const out = {};
    await G.BossC.load();
    const sig = (name, rig) => {
      rig.root.updateMatrixWorld(true);
      const bones = rig.bones || {}, keys = Object.keys(bones).sort(), v = new THREE.Vector3(), arr = [];
      for (const k of keys) { bones[k].getWorldPosition(v); arr.push(+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)); }
      let verts = 0, meshes = 0, mats = new Set(); rig.root.traverse(o => { if (o.isMesh) { meshes++; verts += o.geometry.attributes.position.count; for (const m of [].concat(o.material)) mats.add(m); } });
      out[name] = { n: keys.length, bones: arr, verts, meshes, mats: mats.size, h: +(rig.height || 0).toFixed(4), ks: +((rig.kS || rig.baseScale || 0)).toFixed(5) };
    };
    const play = (rig, act) => { for (let i = 0; i < 5; i++) rig.update(0.05, 0); if (act) { rig.trigger(act, 0.6); for (let i = 0; i < 6; i++) rig.update(0.05, 3); } for (let i = 0; i < 6; i++) rig.update(0.05, 5); };
    for (const [name, opts] of [['MrX_Phase1', { name: 'Mr. X', height: 3, brighten: 0.45 }], ['MrX_Phase2', { name: 'Mr. X', height: 3.3, brighten: 0.55 }], ['LuffyDat', { name: 'D', height: 3.8 }]]) {
      const t0 = Date.now(); const a = new G.GlbRig(name, opts), t1 = Date.now(); const b = new G.GlbRig(name, opts), t2 = Date.now();
      assert.ok(a._bossC && b._bossC, name + ' must be a BossRig');
      play(a, 'attack'); play(b, 'attack'); sig(name, a); out[name].second = (() => { const o = out[name]; sig(name + '#2', b); const p = out[name + '#2']; delete out[name + '#2']; return JSON.stringify(p.bones) === JSON.stringify(o.bones); })();
      out[name].ms = [t1 - t0, t2 - t1];
      // two rigs of one file must not share materials (flash / tint / fade are per rig)
      const ma = new Set(), mb = new Set(); a.root.traverse(o => o.isMesh && [].concat(o.material).forEach(m => ma.add(m))); b.root.traverse(o => o.isMesh && [].concat(o.material).forEach(m => mb.add(m)));
      out[name].sharedMats = [...ma].filter(m => mb.has(m)).length;
      a.flash(); a.update(0.016, 0); out[name].flashLeak = [...mb].some(m => m.emissive && m.emissive.r > 0.5);
      let disposed = 0; a.root.traverse(o => { if (o.isMesh) o.geometry.addEventListener('dispose', () => disposed++); }); a.dispose(); out[name].geoDisposed = disposed;
      b.dispose();
    }
    // GlbRig on an embedded P3 model + HumanRig-style clone of a villager file
    const iron = new G.GlbRig('IronMan_Mark85', { name: 'Iron Man', scale: 0.95 }); play(iron); sig('IronMan', iron);
    const iron2 = new G.GlbRig('IronMan_Mark85', { name: 'Iron Man', scale: 0.95 }); play(iron2);
    out.IronMan.second = (() => { const o = out.IronMan; sig('IronMan#2', iron2); const p = out['IronMan#2']; delete out['IronMan#2']; return JSON.stringify(p.bones) === JSON.stringify(o.bones); })();
    const villager = await G.loadModelFile('npc_farmer', '/game/models/npc_farmer.glb');
    const hr = new G.HumanRig('npc_farmer', { name: 'v', targetHeight: 1.8, clips: {} }); play(hr); sig('Villager', hr);
    out.stats = G.ModelCacheB.stats(); out.templates = G.glbTemplateKeys();
    console.log('@@' + JSON.stringify(out));
    process.exit(0);
  })().catch(e => { console.error('SIG ERROR', e.stack); process.exit(2); });
} else {
  const sigOf = qs => {
    const r = cp.spawnSync(process.execPath, [__filename, '--sig'], { env: Object.assign({}, process.env, { TEST_QS: qs }), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 170000 });
    if (r.status !== 0) { console.error(r.stdout.slice(-2000), r.stderr.slice(-3000)); throw new Error('child failed ' + qs); }
    const line = r.stdout.split('\n').find(l => l.startsWith('@@')); return JSON.parse(line.slice(2));
  };
  let passed = 0, failed = 0;
  const test = (n, fn) => { try { fn(); passed++; console.log('  ok  ', n); } catch (e) { failed++; process.exitCode = 1; console.error('  FAIL', n, '\n     ', e.message); } };
  const NEW = sigOf(''), OLD = sigOf('?nomodelcache');
  console.log('rig build ms (first, second): new', JSON.stringify(Object.fromEntries(Object.entries(NEW).filter(([k, v]) => v && v.ms).map(([k, v]) => [k, v.ms]))), ' old', JSON.stringify(Object.fromEntries(Object.entries(OLD).filter(([k, v]) => v && v.ms).map(([k, v]) => [k, v.ms]))));
  for (const k of ['MrX_Phase1', 'MrX_Phase2', 'LuffyDat', 'IronMan', 'Villager']) {
    test(k + ': bones / meshes / vertices / scale identical to the old path', () => {
      const a = NEW[k], b = OLD[k]; assert.ok(a && b);
      assert.strictEqual(a.n, b.n); assert.strictEqual(a.meshes, b.meshes); assert.strictEqual(a.verts, b.verts); assert.strictEqual(a.h, b.h); assert.strictEqual(a.ks, b.ks);
      let maxd = 0; for (let i = 0; i < a.bones.length; i++) maxd = Math.max(maxd, Math.abs(a.bones[i] - b.bones[i]));
      assert.ok(maxd < 2e-4, 'bone world positions differ by ' + maxd);
    });
  }
  for (const k of ['MrX_Phase1', 'MrX_Phase2', 'LuffyDat', 'IronMan']) test(k + ': two clones of one template animate the same way', () => assert.strictEqual(NEW[k].second, true));
  for (const k of ['MrX_Phase1', 'MrX_Phase2', 'LuffyDat']) {
    test(k + ': materials are per rig (flash does not leak), shared geometry survives dispose', () => {
      assert.strictEqual(NEW[k].sharedMats, 0); assert.strictEqual(NEW[k].flashLeak, false); assert.strictEqual(NEW[k].geoDisposed, 0, 'shared geometry must not be disposed by a rig');
    });
  }
  test('each file is parsed once (templates) and the cache is on', () => {
    const t = NEW.stats; assert.ok(t.templates >= 5, JSON.stringify(t)); assert.strictEqual(t.parsed, t.templates, 'parsed ' + t.parsed + ' templates ' + t.templates);
    assert.ok(t.clones > t.parsed, 'clones ' + t.clones);
    assert.strictEqual(OLD.stats.templates, 0, 'legacy path must not build templates');
  });
  console.log(failed ? '\nFAILED ' + failed + ' / ' + (passed + failed) : '\nall ' + passed + ' passed');
}
