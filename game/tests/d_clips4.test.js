// [D 09/12] step 4 of the combat rework (no browser): node tests/d_clips4.test.js
//  - the 17 combat clips built by pipeline/make_clips.js are baked into the 6 main GLBs and the UALg2 enemy library, old clips kept
//  - loops are seamless (first key = last key), one-shots have the planned lengths
//  - G.ClipPhase windup = "snap up, then hold" (step 4), linear again with ?nonewclips / ?oldclips
//  - MainChar (main_c.js) picks combat walk / strafe from the movement direction relative to its facing, turn-in-place clips,
//    directional / heavy hits, step-4 pose clips; ?nonewclips = step 2 behaviour; Hit_Knockback (a knock-down) is never used
//  - BossRig (real UAL retarget, child process): hitFrom / recoil_* / parry_* play the new clips
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), cp = require('child_process');
const GAME = path.join(__dirname, '..');
const NEW17 = ['Combat_Walk_Fwd_Loop', 'Combat_Walk_Back_Loop', 'Combat_Strafe_L_Loop', 'Combat_Strafe_R_Loop', 'Combat_Turn_L', 'Combat_Turn_R',
  'Hit_Heavy', 'Hit_Back', 'Hit_Left', 'Hit_Right', 'Dodge_Step_L', 'Dodge_Step_R', 'Dodge_Step_B',
  'Parry_Deflect', 'Parry_Guard_Impact', 'Recoil_Blocked', 'Recoil_Parried'];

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
    const out = {}, dt = 1 / 60;
    const fresh = () => { const r = new G.GlbRig('MrX_Phase1', { name: 'Mr. X', height: 3 }); for (let i = 0; i < 5; i++) r.update(dt, 0); return r; };
    const playing = r => r.one ? r.one.getClip().name : null;
    for (const [d, h] of [['left', false], ['right', false], ['back', false], ['front', true], ['front', false]]) { const r = fresh(); r.hitFrom(d, h); r.update(dt, 0); out['hit_' + d + (h ? '_heavy' : '')] = playing(r); }
    for (const p of ['recoil_blocked', 'recoil_parried', 'parry_perfect', 'parry_normal', 'dodgeL', 'guard']) { const r = fresh(); r.setPose(p, 0.3); r.update(dt, 0); out[p] = playing(r); }
    // 'stance' every frame (E's AI): standing -> Sword_Idle; moving sideways to the rig's left / backwards -> strafe / back clips
    const base = r => r.base ? r.base.getClip().name : null, holder = new THREE.Group();
    const stance = (vx, vz) => { const r = fresh(); holder.add(r.root); for (let i = 0; i < 20; i++) { holder.position.x += vx * dt; holder.position.z += vz * dt; holder.updateMatrixWorld(true); r.setPose('stance', 0); r.update(dt, Math.hypot(vx, vz)); } holder.remove(r.root); return base(r); };
    out.stance_stand = stance(0, 0); out.stance_left = stance(2, 0); out.stance_back = stance(0, -2);
    { const r = fresh(); for (let i = 0; i < 20; i++) r.update(dt, 0); out.no_stance = base(r); }
    console.log('@@' + JSON.stringify(out));
    process.exit(0);
  })().catch(e => { console.error('RIG ERROR', e.stack); process.exit(2); });
} else {
  let passed = 0, failed = 0;
  const test = (n, fn) => { try { fn(); passed++; console.log('  ok  ', n); } catch (e) { failed++; process.exitCode = 1; console.error('  FAIL', n, '\n     ', e.message); } };

  // --- minimal GLB reader (float accessors, no sparse) ---
  const readGlb = f => {
    const b = fs.readFileSync(f), jl = b.readUInt32LE(12), J = JSON.parse(b.slice(20, 20 + jl)), bin = b.slice(28 + jl);
    const acc = i => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
      const off = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || n * 4, out = [];
      for (let k = 0; k < a.count; k++) { const e = []; for (let c = 0; c < n; c++) e.push(bin.readFloatLE(off + k * st + c * 4)); out.push(e); } return out; };
    return { J, acc, clip: name => J.animations.find(a => a.name === name) };
  };
  const clipDur = (g, name) => { const a = g.clip(name); let m = 0; for (const s of a.samplers) m = Math.max(m, g.J.accessors[s.input].max[0]); return m; };
  const seamGap = (g, name) => { const a = g.clip(name); let worst = 0;
    for (const ch of a.channels) { if (ch.target.path !== 'rotation') continue; const o = g.acc(a.samplers[ch.sampler].output), A = o[0], B = o[o.length - 1];
      const dot = Math.abs(A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3]); worst = Math.max(worst, 2 * Math.acos(Math.min(1, dot))); }
    return worst; };

  const MAIN = ['Don', 'Lon', 'Nhon', 'Chon_P1', 'Chon_P2', 'Leon'];
  const G6 = {}; for (const m of MAIN) G6[m] = readGlb(path.join(GAME, 'models', 'main', m + '.glb'));
  for (const m of MAIN) test('models/main/' + m + '.glb: 37 old clips + the 17 step-4 clips', () => {
    const n = G6[m].J.animations.map(a => a.name);
    for (const c of NEW17.concat(['Idle_Loop', 'Sword_Regular_A', 'Sword_Idle', 'Hit_Knockback', 'Roll'])) assert.ok(n.includes(c), m + ' lacks ' + c);
    assert.ok(n.length >= 54, m + ' clip count ' + n.length);   // 66 since step 4b (12 MX_* Mixamo clips, tests/d_mixamo.test.js)
    assert.ok(!n.includes('D_Check_Sword_Regular_A'), 'the bake check clip must not ship');
  });
  test('planned clip lengths (Lon): loops 1.33 s, turns / dodges 0.5 s, Hit_Heavy 0.7 s, Recoil_Parried 1.2 s', () => {
    const want = { Combat_Walk_Fwd_Loop: 1.333, Combat_Strafe_L_Loop: 1.333, Combat_Turn_L: 0.5, Dodge_Step_B: 0.5, Hit_Heavy: 0.7, Parry_Deflect: 0.62, Parry_Guard_Impact: 0.45, Recoil_Blocked: 0.8, Recoil_Parried: 1.2 };
    for (const [c, d] of Object.entries(want)) assert.ok(Math.abs(clipDur(G6.Lon, c) - d) < 0.04, c + ' ' + clipDur(G6.Lon, c));
  });
  for (const m of ['Lon', 'Don', 'Leon']) test(m + ': the 4 combat loops are seamless (first key = last key, < 1 deg on every bone)', () => {
    for (const c of NEW17.filter(c => /_Loop$/.test(c))) { const g = seamGap(G6[m], c) * 180 / Math.PI; assert.ok(g < 1, c + ' seam ' + g.toFixed(2) + ' deg'); }
  });
  test('maps/bosses/UALg2.glb carries the 17 clips for the retargeted enemies (and still Sword_Regular_A / *_Rec)', () => {
    const n = readGlb(path.join(GAME, 'maps', 'bosses', 'UALg2.glb')).J.animations.map(a => a.name);
    for (const c of NEW17.concat(['Sword_Regular_A', 'Sword_Regular_A_Rec', 'Shield_OneShot'])) assert.ok(n.includes(c), 'UALg2 lacks ' + c);
  });

  // --- G.ClipPhase windup easing ---
  const loadCP = qs => { const ctx = { window: {}, location: { search: qs || '' } }; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(GAME, 'src', 'clip_contacts.js'), 'utf8'), ctx); return ctx.G; };
  const GC = loadCP(''), GN = loadCP('?nonewclips'), GO = loadCP('?oldclips');
  test('windup = snap up then hold: 92 % of the raise by 35 % of the windup, monotonic, ends exactly at the cut', () => {
    const w = GC.ClipPhase.windup; assert.ok(Math.abs(w(0.35) - 0.92) < 1e-9 && w(0) === 0 && Math.abs(w(1) - 1) < 1e-9);
    for (let i = 1; i <= 100; i++) assert.ok(w(i / 100) >= w((i - 1) / 100), 'not monotonic at ' + i);
    const A = GC.ClipContacts.Sword_Regular_A, move = { windup: 0.8, active: 0.25, recovery: 0.75 };
    const mid = GC.ClipPhase.resolve('Sword_Regular_A', 0, { move, t: 0.4, speed: 1 });
    assert.ok(mid.t > 0.9 * A.activeStart, 'half-way through the windup the blade is raised: ' + mid.t.toFixed(3) + ' of ' + A.activeStart);
  });
  test('?nonewclips: step 2 kept (ClipPhase on, linear windup, v4 off); ?oldclips: all off', () => {
    assert.ok(GN.ClipPhase.on && !GN.ClipPhase.v4 && GN.ClipPhase.windup(0.5) === 0.5);
    assert.ok(!GO.ClipPhase.on && !GO.ClipPhase.v4); assert.ok(GC.ClipPhase.on && GC.ClipPhase.v4);
  });

  // --- MainChar (main_c.js) logic, with a stub base class: the real _track / _choose on a fake character ---
  const THREE = require(path.join(GAME, '..', 'three.min.js'));
  const loadMain = qs => {
    const ctx = { THREE, URLSearchParams, Math, console, location: { search: qs || '' }, fetch: () => new Promise(() => { }) }; ctx.window = ctx; vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(GAME, 'src', 'util.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(GAME, 'src', 'clip_contacts.js'), 'utf8'), ctx);
    vm.runInContext('G.Character = class { constructor() {} };', ctx);
    vm.runInContext(fs.readFileSync(path.join(GAME, 'src', 'main_c.js'), 'utf8'), ctx);
    return ctx.G;
  };
  const allClips = {}; for (const a of G6.Lon.J.animations) allClips[a.name] = { name: a.name, duration: 1 };
  const fakeChar = (Gx, o) => { const P = Gx.MainChar.prototype, pos = new THREE.Vector3();
    const c = Object.assign(Object.create(P), { timers: {}, speed: 0, yaw: 0, real: { clips: allClips }, root: { getWorldPosition: v => v.copy(pos) }, state: 'fight' }, o || {});
    c._pos = pos; return c; };
  // walk the fake character with velocity (vx, vz) for 0.5 s while it faces `yaw`, return the chosen clip
  const moveClip = (Gx, yaw, vx, vz, extra) => { const c = fakeChar(Gx, Object.assign({ yaw, speed: Math.hypot(vx, vz) }, extra)), dt = 1 / 60;
    let r; for (let i = 0; i < 30; i++) { c._pos.x += vx * dt; c._pos.z += vz * dt; c._track(dt); r = c._choose(dt); } return r[0]; };
  const G4 = loadMain('?nomixamo'), G2 = loadMain('?nonewclips');   // [D 09/12] step 4b made the Mixamo clips the default; step 4 = ?nomixamo
  test('combat locomotion follows the move direction relative to the facing (forward = (sin yaw, cos yaw), left = (cos yaw, -sin yaw))', () => {
    for (const yaw of [0, 1.1, Math.PI, -2.3]) {
      const f = [Math.sin(yaw), Math.cos(yaw)], l = [Math.cos(yaw), -Math.sin(yaw)], s = 2;
      assert.strictEqual(moveClip(G4, yaw, f[0] * s, f[1] * s), 'Combat_Walk_Fwd_Loop', 'fwd yaw ' + yaw);
      assert.strictEqual(moveClip(G4, yaw, -f[0] * s, -f[1] * s), 'Combat_Walk_Back_Loop', 'back yaw ' + yaw);
      assert.strictEqual(moveClip(G4, yaw, l[0] * s, l[1] * s), 'Combat_Strafe_L_Loop', 'left yaw ' + yaw);
      assert.strictEqual(moveClip(G4, yaw, -l[0] * s, -l[1] * s), 'Combat_Strafe_R_Loop', 'right yaw ' + yaw);
    }
  });
  test('out of combat, running, or ?nonewclips: the old Walk_Loop / Jog_Fwd_Loop', () => {
    assert.strictEqual(moveClip(G4, 0, 2, 0, { state: 'idle' }), 'Walk_Loop');
    assert.strictEqual(moveClip(G4, 0, 0, 6), 'Jog_Fwd_Loop');
    assert.strictEqual(moveClip(G2, 0, 2, 0), 'Walk_Loop');
    assert.strictEqual(moveClip(G4, 0, 2, 0, { state: 'idle', combatStance: true }), 'Combat_Strafe_L_Loop', 'combatStance alone counts as fighting');
  });
  test('turn in place: standing + fighting + the facing swinging fast -> Combat_Turn_L (yaw up) / Combat_Turn_R (yaw down)', () => {
    for (const [sign, want] of [[1, 'Combat_Turn_L'], [-1, 'Combat_Turn_R']]) {
      const c = fakeChar(G4), dt = 1 / 60; let r; c._track(dt);
      for (let i = 0; i < 6; i++) { c.yaw += sign * 4 * dt; c._track(dt); r = c._choose(dt); }
      assert.strictEqual(r[0], want);
    }
    const slow = fakeChar(G4), dt = 1 / 60; let r; slow._track(dt); for (let i = 0; i < 6; i++) { slow.yaw += 1 * dt; slow._track(dt); r = slow._choose(dt); }
    assert.notStrictEqual(r[0], 'Combat_Turn_L', 'a slow turn stays in the idle');
  });
  test('hits: side / back -> Hit_Left / Right / Back, heavy -> Hit_Heavy; never Hit_Knockback (it is a knock-down)', () => {
    const hit = (Gx, dir, heavy) => { const c = fakeChar(Gx, { timers: { hit: 0.3 }, _hitDir: dir, _hitHeavy: heavy }); return c._choose(1 / 60)[0]; };
    assert.deepStrictEqual(['left', 'right', 'back', 'front'].map(d => hit(G4, d, false)), ['Hit_Left', 'Hit_Right', 'Hit_Back', 'Hit_Chest']);
    assert.strictEqual(hit(G4, 'front', true), 'Hit_Heavy');
    assert.deepStrictEqual([hit(G2, 'left', false), hit(G2, 'front', true)], ['Hit_Head', 'Hit_Chest'], '?nonewclips = step 2 without Hit_Knockback');
  });
  test('poses: parry / recoil / side + back dodges use the step-4 clips scrubbed by k; dodgeF keeps the Roll', () => {
    const pose = (Gx, name, k) => { const c = fakeChar(Gx, { pose: { name, k }, _poseT: 0.1 }); return c._choose(1 / 60); };
    const want = { parry_perfect: 'Parry_Deflect', parry_normal: 'Parry_Guard_Impact', recoil_blocked: 'Recoil_Blocked', recoil_parried: 'Recoil_Parried', dodgeL: 'Dodge_Step_L', dodgeR: 'Dodge_Step_R', dodgeB: 'Dodge_Step_B', dodgeF: 'Roll' };
    for (const [p, c] of Object.entries(want)) { const r = pose(G4, p, 0.4); assert.strictEqual(r[0], c, p); assert.strictEqual(r[1], 0.4, p + ' k'); }
    assert.strictEqual(pose(G2, 'recoil_blocked', 0.4)[0], 'Hit_Chest'); assert.strictEqual(pose(G2, 'dodgeL', 0.4)[0], 'Roll');
  });

  // --- BossRig (child process, real retarget) ---
  const rigRun = qs => {
    const r = cp.spawnSync(process.execPath, [__filename, '--rig'], { env: Object.assign({}, process.env, { TEST_QS: qs }), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 170000 });
    if (r.status !== 0) { console.error(r.stdout.slice(-1500), r.stderr.slice(-2500)); throw new Error('rig child failed ' + qs); }
    return JSON.parse(r.stdout.split('\n').find(l => l.startsWith('@@')).slice(2));
  };
  const R4 = rigRun('?nomixamo'), R2 = rigRun('?nonewclips');
  test('BossRig (Mr. X / grunts / Zoro P1 retarget): hitFrom + recoil / parry / dodge poses play the step-4 clips', () => {
    assert.deepStrictEqual(R4, { hit_left: 'Hit_Left', hit_right: 'Hit_Right', hit_back: 'Hit_Back', hit_front_heavy: 'Hit_Heavy', hit_front: R4.hit_front,
      recoil_blocked: 'Recoil_Blocked', recoil_parried: 'Recoil_Parried', parry_perfect: 'Parry_Deflect', parry_normal: 'Parry_Guard_Impact', dodgeL: 'Dodge_Step_L',
      guard: 'Sword_Block', stance_stand: 'Sword_Idle', stance_left: 'Combat_Strafe_L_Loop', stance_back: 'Combat_Walk_Back_Loop', no_stance: R4.no_stance });
    assert.ok(!Object.values(R4).includes('Hit_Knockback'));
    assert.notStrictEqual(R4.no_stance, 'Sword_Idle', 'without stance the rig keeps its own idle');
  });
  test('BossRig ?nonewclips: no step-4 clip, no Hit_Knockback', () => {
    for (const v of Object.values(R2)) assert.ok(!NEW17.includes(v) && !/^MX_/.test(v || '') && v !== 'Hit_Knockback', JSON.stringify(R2));
  });
  console.log(`\n${passed} passed, ${failed} failed`);
}
