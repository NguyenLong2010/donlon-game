// [D 09/12] step 4b of the combat rework (no browser): node tests/d_mixamo.test.js
// The Mixamo "Sword and Shield Pack" clips (pipeline/mixamo_to_ual.py -> UAL skeleton -> baked like every UAL clip) replace the
// hand-built step-4 clips for guard, parry, recoils, front / heavy hits, turns and the combat idle / walk / strafe.
//  - the 12 MX_* clips are in the 6 main GLBs and the UALg2 enemy library; the 54 older clips are still there
//  - loops wrap without a pop; the in-place clips do not travel (root motion removed)
//  - MainChar: hold-block = shield snaps up (MX_Block_Raise) then MX_Block_Idle_Loop; parry / recoil poses; combat locomotion; stance
//  - BossRig (real retarget, child process of d_clips4.test.js): guard / recoil / parry / hits / stance locomotion
//  - ?nomixamo = the step-4 clips, ?nonewclips = step 2 (no MX clip anywhere)
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), cp = require('child_process');
const GAME = path.join(__dirname, '..');
const MX12 = ['MX_Idle_Loop', 'MX_Walk_Fwd_Loop', 'MX_Walk_Back_Loop', 'MX_Strafe_L_Loop', 'MX_Strafe_R_Loop', 'MX_Turn_L', 'MX_Turn_R',
  'MX_Block_Idle_Loop', 'MX_Block_Raise', 'MX_Block_Impact', 'MX_Hit_Heavy', 'MX_Hit_Light'];
let passed = 0, failed = 0;
const test = (n, fn) => { try { fn(); passed++; console.log('  ok  ', n); } catch (e) { failed++; process.exitCode = 1; console.error('  FAIL', n, '\n     ', e.message); } };

const readGlb = f => {
  const b = fs.readFileSync(f), jl = b.readUInt32LE(12), J = JSON.parse(b.slice(20, 20 + jl)), bin = b.slice(28 + jl);
  const acc = i => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    const off = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || n * 4, out = [];
    for (let k = 0; k < a.count; k++) { const e = []; for (let c = 0; c < n; c++) e.push(bin.readFloatLE(off + k * st + c * 4)); out.push(e); } return out; };
  return { J, acc, clip: name => J.animations.find(a => a.name === name) };
};
const clipDur = (g, name) => { const a = g.clip(name); let m = 0; for (const s of a.samplers) m = Math.max(m, g.J.accessors[s.input].max[0]); return m; };
const seamDeg = (g, name) => { const a = g.clip(name); let worst = 0;
  for (const ch of a.channels) { if (ch.target.path !== 'rotation') continue; const o = g.acc(a.samplers[ch.sampler].output), A = o[0], B = o[o.length - 1];
    const dot = Math.abs(A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3]); worst = Math.max(worst, 2 * Math.acos(Math.min(1, dot))); }
  return worst * 180 / Math.PI; };
// horizontal travel of the moving bone (Body for the main characters, pelvis in UALg2) from the first to the last key, metres of the rig
const travel = (g, name, bone) => { const a = g.clip(name); for (const ch of a.channels) { if (ch.target.path !== 'translation' || g.J.nodes[ch.target.node].name !== bone) continue;
  const o = g.acc(a.samplers[ch.sampler].output), A = o[0], B = o[o.length - 1]; return Math.hypot(B[0] - A[0], B[2] - A[2]); } return 0; };

const MAIN = ['Don', 'Lon', 'Nhon', 'Chon_P1', 'Chon_P2', 'Leon'];
const G6 = {}; for (const m of MAIN) G6[m] = readGlb(path.join(GAME, 'models', 'main', m + '.glb'));
for (const m of MAIN) test('models/main/' + m + '.glb: 54 older clips + the 12 MX_* clips + the 3 MX_Kick_* takedown clips', () => {
  const n = G6[m].J.animations.map(a => a.name);
  for (const c of MX12.concat(['Idle_Loop', 'Sword_Regular_A', 'Parry_Deflect', 'Combat_Walk_Fwd_Loop', 'Hit_Knockback', 'MX_Kick_Flying', 'MX_Kick_Front', 'MX_Kick_Spin'])) assert.ok(n.includes(c), m + ' lacks ' + c);
  assert.strictEqual(n.length, 69, m + ' clip count ' + n.length);   // [D 09/12] 66 + the 3 finisher kicks (takedown, tests/d_takedown.test.js)
});
const UG2 = readGlb(path.join(GAME, 'maps', 'bosses', 'UALg2.glb'));
test('maps/bosses/UALg2.glb carries the 12 MX_* clips (rotations + pelvis position only) and the step-4 clips', () => {
  const n = UG2.J.animations.map(a => a.name);
  for (const c of MX12.concat(['Parry_Deflect', 'Combat_Walk_Fwd_Loop', 'Sword_Regular_A'])) assert.ok(n.includes(c), 'UALg2 lacks ' + c);
  const a = UG2.clip('MX_Block_Idle_Loop'); assert.ok(!a.channels.some(c => c.target.path === 'scale'), 'slim: no scale channels');
});
test('clip lengths = the Mixamo pack (30 fps): block idle 1.37 s, raise 0.47 s, impact 0.70 s, turns ~0.9 s, heavy hit 0.97 s', () => {
  const want = { MX_Block_Idle_Loop: 1.367, MX_Block_Raise: 0.467, MX_Block_Impact: 0.7, MX_Turn_L: 0.933, MX_Turn_R: 0.867, MX_Hit_Heavy: 0.967, MX_Hit_Light: 0.7, MX_Walk_Fwd_Loop: 1.1 };
  for (const [c, d] of Object.entries(want)) assert.ok(Math.abs(clipDur(G6.Lon, c) - d) < 0.04, c + ' ' + clipDur(G6.Lon, c));
});
for (const m of ['Lon', 'Don', 'Leon']) test(m + ': the 6 MX loops wrap without a pop (< 1 deg on every bone)', () => {
  for (const c of MX12.filter(c => /_Loop$/.test(c))) { const g = seamDeg(G6[m], c); assert.ok(g < 1, c + ' seam ' + g.toFixed(2) + ' deg'); }
});
// (MX_Block_Raise ends lower, in the block stance: the pelvis' local axes mix that drop in, so it is left out)
test('root motion removed: loops / turns / impacts end where they started (< 3 cm, UALg2 pelvis)', () => {
  for (const c of MX12.filter(c => c !== 'MX_Block_Raise')) { const d = travel(UG2, c, 'pelvis'); assert.ok(d < 0.03, c + ' travels ' + d.toFixed(3)); }
});

// --- G.ClipPhase flags ---
const loadCP = qs => { const ctx = { window: {}, location: { search: qs || '' } }; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(GAME, 'src', 'clip_contacts.js'), 'utf8'), ctx); return ctx.G; };
test('?nomixamo / ?nonewclips / ?oldclips switch the Mixamo clips off; default on; every MX table entry names a shipped clip', () => {
  assert.ok(loadCP('').ClipPhase.mx && loadCP('').ClipPhase.v4);
  assert.ok(!loadCP('?nomixamo').ClipPhase.mx && loadCP('?nomixamo').ClipPhase.v4, '?nomixamo keeps step 4');
  assert.ok(!loadCP('?nonewclips').ClipPhase.mx && !loadCP('?oldclips').ClipPhase.mx);
  const C = loadCP('').ClipPhase; for (const v of Object.values(C.MX)) assert.ok(MX12.includes(v[0]), v[0]);
  for (const k of Object.keys(C.MX_SPEED)) assert.ok(MX12.includes(k), k);
});

// --- MainChar (main_c.js) with a stub base class ---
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
const run = (c, n, step) => { const dt = 1 / 60; let r; for (let i = 0; i < n; i++) { if (step) step(c, dt); c._track(dt); r = c._choose(dt); } return r; };
const GX = loadMain(''), G4 = loadMain('?nomixamo');
test('hold block: the shield snaps up (MX_Block_Raise scrubbed over 0.3 s), then MX_Block_Idle_Loop plays (looping, not scrubbed)', () => {
  const c = fakeChar(GX, { blocking: true });
  let r = run(c, 6); assert.strictEqual(r[0], 'MX_Block_Raise'); assert.ok(r[1] > 0.25 && r[1] < 0.45, 'k ' + r[1]);
  r = run(c, 30); assert.deepStrictEqual(Array.from(r), ['MX_Block_Idle_Loop']);
  const again = fakeChar(GX, { blocking: true }); run(again, 30); again.blocking = false; run(again, 2); again.blocking = true;
  assert.strictEqual(run(again, 2)[0], 'MX_Block_Raise', 'raising the shield again starts from the snap');
  assert.deepStrictEqual(Array.from(run(fakeChar(G4, { blocking: true }), 30)), ['Sword_Block', 0.45], '?nomixamo = step 4 guard');
});
test('poses: parry_perfect = shield snap (ends at k 0.45 and holds), parry_normal = block impact, recoils = MX hits, guard / stance loop', () => {
  const pose = (Gx, name, k) => fakeChar(Gx, { pose: { name, k }, _poseT: 0.1 })._choose(1 / 60);
  assert.deepStrictEqual(Array.from(pose(GX, 'parry_perfect', 0.225)), ['MX_Block_Raise', 0.5]);
  assert.strictEqual(pose(GX, 'parry_perfect', 0.9)[1], 0.999, 'held at the end');
  assert.deepStrictEqual(Array.from(pose(GX, 'parry_normal', 0.4)), ['MX_Block_Impact', 0.4]);
  assert.strictEqual(pose(GX, 'recoil_blocked', 0.4)[0], 'MX_Hit_Light'); assert.strictEqual(pose(GX, 'recoil_parried', 0.4)[0], 'MX_Hit_Heavy');
  assert.deepStrictEqual(Array.from(pose(GX, 'guard', 0.4)), ['MX_Block_Idle_Loop']); assert.deepStrictEqual(Array.from(pose(GX, 'stance', 0.4)), ['MX_Idle_Loop']);
  assert.strictEqual(pose(GX, 'dodgeL', 0.4)[0], 'Dodge_Step_L', 'no Mixamo dodge: step 4 kept');
  assert.strictEqual(pose(G4, 'parry_perfect', 0.4)[0], 'Parry_Deflect');
});
test('combat locomotion / stance: MX walk / strafe by direction, MX_Idle_Loop standing; out of combat the old clips', () => {
  const move = (Gx, vx, vz, extra) => run(fakeChar(Gx, Object.assign({ speed: Math.hypot(vx, vz) }, extra)), 30, c => { c._pos.x += vx / 60; c._pos.z += vz / 60; })[0];
  assert.deepStrictEqual([move(GX, 0, 2), move(GX, 0, -2), move(GX, 2, 0), move(GX, -2, 0)], ['MX_Walk_Fwd_Loop', 'MX_Walk_Back_Loop', 'MX_Strafe_L_Loop', 'MX_Strafe_R_Loop']);
  assert.strictEqual(move(GX, 0, 0), 'MX_Idle_Loop'); assert.strictEqual(move(GX, 0, 0, { state: 'idle' }), 'Idle_Loop');
  assert.strictEqual(move(GX, 2, 0, { state: 'idle' }), 'Walk_Loop'); assert.strictEqual(move(GX, 0, 6), 'Jog_Fwd_Loop');
  assert.strictEqual(move(G4, 0, 2), 'Combat_Walk_Fwd_Loop'); assert.strictEqual(move(G4, 0, 0, { state: 'idle', combatStance: true }), 'Sword_Idle');
});
test('turn in place -> MX_Turn_L / R (held 0.55 s, played x1.6); hits: heavy -> MX_Hit_Heavy, front -> MX_Hit_Light, side / back step 4', () => {
  for (const [sign, want] of [[1, 'MX_Turn_L'], [-1, 'MX_Turn_R']]) assert.strictEqual(run(fakeChar(GX), 6, c => { c.yaw += sign * 4 / 60; })[0], want);
  const hit = (dir, heavy) => fakeChar(GX, { timers: { hit: 0.3 }, _hitDir: dir, _hitHeavy: heavy })._choose(1 / 60)[0];
  assert.deepStrictEqual(['left', 'right', 'back', 'front', null].map(d => hit(d, false)), ['Hit_Left', 'Hit_Right', 'Hit_Back', 'MX_Hit_Light', 'MX_Hit_Light']);
  assert.strictEqual(hit('back', true), 'MX_Hit_Heavy');
});

// --- BossRig: the --rig child of d_clips4.test.js (real UALg2 retarget onto Mr. X) ---
const rigRun = qs => {
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'd_clips4.test.js'), '--rig'], { env: Object.assign({}, process.env, { TEST_QS: qs }), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 170000 });
  if (r.status !== 0) { console.error(r.stdout.slice(-1500), r.stderr.slice(-2500)); throw new Error('rig child failed ' + qs); }
  return JSON.parse(r.stdout.split('\n').find(l => l.startsWith('@@')).slice(2));
};
const RX = rigRun('');
test('BossRig (Mr. X retarget): guard / parry / recoil / heavy + front hits / stance locomotion play the MX clips', () => {
  assert.deepStrictEqual(RX, { hit_left: 'Hit_Left', hit_right: 'Hit_Right', hit_back: 'Hit_Back', hit_front_heavy: 'MX_Hit_Heavy', hit_front: 'MX_Hit_Light',
    recoil_blocked: 'MX_Hit_Light', recoil_parried: 'MX_Hit_Heavy', parry_perfect: 'MX_Block_Raise', parry_normal: 'MX_Block_Impact', dodgeL: 'Dodge_Step_L',
    guard: 'MX_Block_Idle_Loop', stance_stand: 'MX_Idle_Loop', stance_left: 'MX_Strafe_L_Loop', stance_back: 'MX_Walk_Back_Loop', no_stance: RX.no_stance });
  assert.ok(!/^MX_/.test(RX.no_stance || ''), 'without stance the rig keeps its own idle');
});
console.log(`\n${passed} passed, ${failed} failed`);
