// [D 09/12] gun soldiers (no browser): node tests/d_guns.test.js
//  - UALg2 (enemy clip library) carries MX_Gun_Turn (Mixamo "Turning", 1.2 s) and MX_Gun_Peek ("Female Peek And Aim", 2.58 s),
//    in place, no scale channels
//  - BossRig (real UAL retarget, child process) with a rifle (TechGuard robot): the archer draw (setPose 'bowDraw') leans out to the
//    aim frame with the barrel on the target, the shot lets the clip run back in, standing turns play MX_Gun_Turn with a slower body
//    turn; a rig without a gun (Mr. X) never plays them; ?nogunclips = off
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), cp = require('child_process');
const GAME = path.join(__dirname, '..');

if (process.argv[2] === '--rig') {
  global.window = global; global.THREE = require(path.join(GAME, '..', 'three.min.js'));
  global.location = { search: process.env.TEST_QS || '' };
  global.document = { readyState: 'complete', hidden: false, createElement: () => ({ getContext: () => ({}) }) };
  global.Image = class { set src(v) { setTimeout(() => { if (this.onload) this.onload(); }, 1); } };
  global.G = {};
  global.fetch = async url => { const f = path.join(GAME, String(url).replace(/^\/game\//, '')); if (!fs.existsSync(f)) return { ok: false, status: 404 }; const b = fs.readFileSync(f); return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  const _w = console.warn; console.warn = () => { };
  for (const f of ['util.js', 'clip_contacts.js', 'p3assets.js', 'glb.js', 'modelcache_b.js', 'humanrig.js', 'bosses_c.js', 'bosses_h1.js']) vm.runInThisContext(fs.readFileSync(path.join(GAME, 'src', f), 'utf8'), { filename: f });
  console.warn = _w;
  (async () => {
    await G.BossC.load();
    const out = {}, dt = 1 / 60, deg = r => Math.round(r * 180 / Math.PI);
    const robot = () => { const r = G.bossesH1.tune(new G.GlbRig('TechGuard_Robot', { name: 'TG', height: 2 })); for (let i = 0; i < 5; i++) r.update(dt, 0); return r; };
    const playing = r => r.one ? r.one.getClip().name : null;
    const barrel = r => { const g = r._gun(); if (!g) return NaN; r.frame.updateMatrixWorld(true); const ax = new THREE.Vector3(0, 1, 0).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())); return Math.atan2(ax.x, ax.z); };
    out.gun = !!(G.BossC.GUN && G.BossC.GUN.on);
    { const r = robot(); out.hasGun = !!r._gun();
      for (const face of [Math.PI, 0.7]) { r.face(face, true); if (r.one) { r.one.stop(); r.one = null; } r._gunYaw = 0; r.update(0.1, 0);
        for (let i = 0; i <= 54; i++) { r.setPose('bowDraw', i / 54); r.update(dt, 0); }
        out['draw_' + face] = { clip: playing(r), t: r.one && +r.one.time.toFixed(2), paused: r.one && r.one.paused, err: deg(Math.abs(G.angleDiff(face, barrel(r)))) };
        r.trigger('shoot', 0.3); r.update(dt, 0); out['shot_' + face] = { clip: playing(r), paused: r.one && r.one.paused };
        for (let i = 0; i < 120; i++) r.update(dt, 0); out['after_' + face] = { clip: playing(r), body: deg(r._gunYaw) }; } }
    { const r = robot(); r.face(0, true); r.update(0.2, 0); r.face(2.1); r.update(dt, 0); out.turn = playing(r); for (let i = 0; i < 5; i++) r.update(dt, 0); out.turnYaw = deg(r.yaw);
      for (let i = 0; i < 60; i++) r.update(dt, 0); out.turnEnd = deg(r.yaw); }
    { const r = robot(); r.face(0, true); r.update(0.2, 0); r.face(2.1); r.update(dt, 3); out.turnWalking = playing(r); }
    { const r = new G.GlbRig('MrX_Phase1', { name: 'Mr. X', height: 3 }); for (let i = 0; i < 5; i++) r.update(dt, 0);
      r.setPose('bowDraw', 0.5); r.update(dt, 0); out.mrxDraw = playing(r); r.face(2.5); r.update(dt, 0); out.mrxTurn = playing(r); }
    console.log('@@' + JSON.stringify(out));
    process.exit(0);
  })().catch(e => { console.error('RIG ERROR', e.stack); process.exit(2); });
} else {
  let passed = 0, failed = 0;
  const test = (n, fn) => { try { fn(); passed++; console.log('  ok  ', n); } catch (e) { failed++; process.exitCode = 1; console.error('  FAIL', n, '\n     ', e.message); } };
  const readGlb = f => {
    const b = fs.readFileSync(f), jl = b.readUInt32LE(12), J = JSON.parse(b.slice(20, 20 + jl)), bin = b.slice(28 + jl);
    const acc = i => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
      const off = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || n * 4, o = [];
      for (let k = 0; k < a.count; k++) { const e = []; for (let c = 0; c < n; c++) e.push(bin.readFloatLE(off + k * st + c * 4)); o.push(e); } return o; };
    return { J, acc, clip: name => J.animations.find(a => a.name === name) };
  };
  const U2 = readGlb(path.join(GAME, 'maps', 'bosses', 'UALg2.glb'));
  const dur = name => { const a = U2.clip(name); let m = 0; for (const s of a.samplers) m = Math.max(m, U2.J.accessors[s.input].max[0]); return m; };
  test('UALg2 has MX_Gun_Turn (1.2 s) and MX_Gun_Peek (2.58 s), the old clips kept', () => {
    for (const n of ['MX_Gun_Turn', 'MX_Gun_Peek', 'MX_Idle_Loop', 'MX_Turn_L', 'Parry_Deflect']) assert.ok(U2.clip(n), n);
    assert.ok(Math.abs(dur('MX_Gun_Turn') - 1.2) < 0.02, 'turn ' + dur('MX_Gun_Turn'));
    assert.ok(Math.abs(dur('MX_Gun_Peek') - 2.583) < 0.02, 'peek ' + dur('MX_Gun_Peek'));
  });
  test('gun clips: no scale channels, the pelvis stays in place (< 3 cm from the first to the last key)', () => {
    for (const n of ['MX_Gun_Turn', 'MX_Gun_Peek']) {
      const a = U2.clip(n); assert.ok(!a.channels.some(c => c.target.path === 'scale'), n + ' scale');
      const ch = a.channels.find(c => c.target.path === 'translation' && /pelvis/.test(U2.J.nodes[c.target.node].name)); assert.ok(ch, n + ' pelvis');
      const o = U2.acc(a.samplers[ch.sampler].output), A = o[0], B = o[o.length - 1], d = Math.hypot(A[0] - B[0], A[2] - B[2]);
      assert.ok(d < 0.03, n + ' travel ' + d.toFixed(3));
    }
  });
  const rig = qs => { const r = cp.spawnSync(process.execPath, [__filename, '--rig'], { env: Object.assign({}, process.env, { TEST_QS: qs || '' }), encoding: 'utf8', timeout: 240000 });
    const m = /@@(.*)/.exec(r.stdout || ''); if (!m) throw new Error('rig child failed: ' + (r.stderr || '').slice(0, 600)); return JSON.parse(m[1]); };
  let R = null; try { R = rig(''); } catch (e) { test('rig child', () => { throw e; }); }
  if (R) {
    test('gun rig (robot) draw: leans out to the aim frame and holds it, the barrel on the target (both facings)', () => {
      assert.ok(R.gun && R.hasGun);
      for (const f of ['draw_' + Math.PI, 'draw_0.7']) { const d = R[f]; assert.strictEqual(d.clip, 'MX_Gun_Peek', f); assert.ok(Math.abs(d.t - 1.0) < 0.02, f + ' t ' + d.t); assert.strictEqual(d.paused, true); assert.ok(d.err <= 8, f + ' barrel off by ' + d.err); }
    });
    test('the shot lets the peek run back in (no pistol clip), then the body turn is gone', () => {
      for (const f of [String(Math.PI), '0.7']) { assert.deepStrictEqual(R['shot_' + f], { clip: 'MX_Gun_Peek', paused: false }); assert.strictEqual(R['after_' + f].clip, null); assert.strictEqual(R['after_' + f].body, 0); }
    });
    test('standing turn > 34 deg -> MX_Gun_Turn, slower body turn, ends on the target; walking -> no turn clip', () => {
      assert.strictEqual(R.turn, 'MX_Gun_Turn'); assert.ok(R.turnYaw > 20 && R.turnYaw < 75, 'after 6 frames ' + R.turnYaw); assert.ok(Math.abs(R.turnEnd - 120) <= 2, 'end ' + R.turnEnd);
      assert.notStrictEqual(R.turnWalking, 'MX_Gun_Turn');
    });
    test('a rig without a gun (Mr. X) never plays the gun clips', () => { assert.notStrictEqual(R.mrxDraw, 'MX_Gun_Peek'); assert.notStrictEqual(R.mrxTurn, 'MX_Gun_Turn'); });
    let N = null; try { N = rig('?nogunclips'); } catch (e) { test('rig child ?nogunclips', () => { throw e; }); }
    if (N) test('?nogunclips: no peek, no gun turn', () => { assert.strictEqual(N.gun, false); assert.notStrictEqual(N['draw_' + Math.PI].clip, 'MX_Gun_Peek'); assert.notStrictEqual(N.turn, 'MX_Gun_Turn'); });
  }
  console.log(failed ? `${passed} passed, ${failed} failed` : `${passed} passed`);
}
