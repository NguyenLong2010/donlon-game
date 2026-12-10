// [D 09/12] step 2 of the combat rework (no browser): node tests/d_clips.test.js
//  - clip_contacts.js: measured contact frames are sane, G.ClipPhase maps attack phases onto clip time, ?oldclips switches it off
//  - the shipped GLBs carry the new clips (6 main characters, UALg1/UALg2 enemy libraries)
//  - a real BossRig (Mr. X phase 1 = UAL retarget, same path as the grunts / Zoro P1) driven like MeleeAction (setPose every frame)
//    now plays the swing through; the old call restarted the clip every frame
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
    const rig = new G.GlbRig('MrX_Phase1', { name: 'Mr. X', height: 3 });
    // a fake MeleeAction: windup 0.8 / active 0.25 / recovery 0.75 (the step-1 grunt rhythm), driven at 60 fps
    rig.act.attack = 'Sword_Regular_A';                    // the grunt / Zoro P1 attack clip (Mr. X's own table says Punch_Cross)
    const move = { windup: 0.8, active: 0.25, recovery: 0.75 }, act = { move, t: 0, speed: 1 }, dt = 1 / 60, total = 1.8;
    const hand = rig.srcBones.hand_r, v = new THREE.Vector3(), track = [];
    for (let i = 0; i < 10; i++) rig.update(dt, 0);
    for (let t = 0; t <= total + 1e-9; t += dt) {
      act.t = t; const k = t < 0.8 ? t / 0.8 / 3 : t < 1.05 ? 1 / 3 + (t - 0.8) / 0.25 / 3 : 2 / 3 + Math.min(1, (t - 1.05) / 0.75) / 3;
      rig.setPose('slashR', k, process.env.NO_ACTION ? undefined : act);
      rig.update(dt, 0);
      hand.getWorldPosition(v);
      track.push({ t: +t.toFixed(3), clip: rig.one ? rig.one.getClip().name : null, time: rig.one ? +rig.one.time.toFixed(4) : null, w: rig.one ? +rig.one.getEffectiveWeight().toFixed(3) : 0, hx: v.x, hy: v.y, hz: v.z });
    }
    console.log('@@' + JSON.stringify(track));
    process.exit(0);
  })().catch(e => { console.error('RIG ERROR', e.stack); process.exit(2); });
} else {
  let passed = 0, failed = 0;
  const test = (n, fn) => { try { fn(); passed++; console.log('  ok  ', n); } catch (e) { failed++; process.exitCode = 1; console.error('  FAIL', n, '\n     ', e.message); } };
  const load = qs => { const ctx = { window: {}, location: { search: qs || '' } }; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(GAME, 'src', 'clip_contacts.js'), 'utf8'), ctx); return ctx.G; };
  const G = load('');
  const CC = G.ClipContacts, CP = G.ClipPhase;

  test('contact frames: every attack clip has activeStart <= contact <= followEnd <= dur', () => {
    let n = 0;
    for (const [k, c] of Object.entries(CC)) {
      if (!c.contact) continue; n++;
      assert.ok(c.activeStart <= c.contact[0] && c.contact[c.contact.length - 1] <= c.followEnd && c.followEnd <= c.dur, k + ' ' + JSON.stringify(c));
      assert.ok(c.contact[0] > 0.02, k + ' contact at the very first frame (bad measurement)');
    }
    assert.ok(n >= 12, 'only ' + n + ' attack clips measured');
  });
  test('contact frames: known values (Sword_Regular_A contact ~0.24 s of 0.43 s, combos have several contacts)', () => {
    assert.ok(Math.abs(CC.Sword_Regular_A.contact[0] - 0.237) < 0.03);
    assert.strictEqual(CC.Sword_Regular_A.rec, 'Sword_Regular_A_Rec'); assert.ok(CC.Sword_Regular_A_Rec.dur > 0.9);
    assert.strictEqual(CC.Sword_Regular_Combo.contact.length, 3); assert.strictEqual(CC.Sword_Heavy_Combo.contact.length, 4);
  });
  test('phaseOf(k) without an action = the old thirds of MeleeAction.poseK', () => {
    assert.deepStrictEqual([CP.phaseOf(0.15).phase, CP.phaseOf(0.5).phase, CP.phaseOf(0.9).phase], ['windup', 'active', 'recovery']);
    assert.ok(Math.abs(CP.phaseOf(0.5).pk - 0.5) < 1e-9 && Math.abs(CP.phaseOf(1 / 6).pk - 0.5) < 1e-9);
  });
  test('phaseOf(action): 4 phases from move times; action.phase / phaseK win when E provides them', () => {
    const move = { windup: 0.8, active: 0.25, follow: 0.2, recovery: 0.75 };
    const at = t => CP.phaseOf(0, { move, t, speed: 1 });
    assert.strictEqual(at(0.4).phase, 'windup'); assert.ok(Math.abs(at(0.4).pk - 0.5) < 1e-9);
    assert.strictEqual(at(0.9).phase, 'active'); assert.strictEqual(at(1.15).phase, 'follow'); assert.strictEqual(at(1.5).phase, 'recovery');
    assert.ok(Math.abs(at(1.5).recSec - 0.75) < 1e-9 && at(1.5).follow === true);
    const e = CP.phaseOf(0, { move, t: 0.1, phase: 'active', phaseK: 0.3 }); assert.strictEqual(e.phase, 'active'); assert.strictEqual(e.pk, 0.3);
  });
  const A = CC.Sword_Regular_A, all = () => true;
  test('resolve: end of windup = start of the cut, middle of active = contact frame', () => {
    const w = CP.resolve('Sword_Regular_A', 1 / 3 - 1e-9, null, all), m = CP.resolve('Sword_Regular_A', 0.5, null, all);
    assert.strictEqual(w.clip, 'Sword_Regular_A'); assert.ok(Math.abs(w.t - A.activeStart) < 1e-3, 'windup end ' + w.t);
    assert.ok(Math.abs(m.t - A.contact[0]) < 1e-3, 'active middle ' + m.t + ' vs contact ' + A.contact[0]);
  });
  test('resolve: long recovery (>= 0.45 s) finishes the strike then plays the *_Rec clip; short player recovery does not', () => {
    const move = { windup: 0.8, active: 0.25, recovery: 0.75 }, act = t => ({ move, t, speed: 1 });
    const early = CP.resolve('Sword_Regular_A', 0, act(1.06), all), late = CP.resolve('Sword_Regular_A', 0, act(1.7), all);
    assert.strictEqual(early.clip, 'Sword_Regular_A'); assert.strictEqual(late.clip, 'Sword_Regular_A_Rec');
    const short = { windup: 0.12, active: 0.12, recovery: 0.25 };
    assert.strictEqual(CP.resolve('Sword_Regular_A', 0, { move: short, t: 0.45, speed: 1 }, all).clip, 'Sword_Regular_A');
    assert.strictEqual(CP.resolve('Sword_Regular_A', 0, act(1.7), n => n !== 'Sword_Regular_A_Rec').clip, 'Sword_Regular_A', 'rig without the _Rec clip');
  });
  test('resolve: clip time never goes backwards over a whole move (strike, then _Rec)', () => {
    const move = { windup: 0.8, active: 0.25, follow: 0.2, recovery: 0.75 };
    let prev = -1, clip = 'Sword_Regular_A';
    for (let t = 0; t <= 2.0; t += 1 / 60) {
      const r = CP.resolve('Sword_Regular_A', 0, { move, t, speed: 1 }, all);
      if (r.clip !== clip) { assert.strictEqual(r.clip, 'Sword_Regular_A_Rec'); clip = r.clip; prev = -1; }
      assert.ok(r.t >= prev - 1e-9, 't=' + t.toFixed(3) + ' went back ' + prev + ' -> ' + r.t); prev = r.t;
    }
    assert.strictEqual(clip, 'Sword_Regular_A_Rec');
  });
  test('resolve: unmeasured clip -> null (caller keeps k x duration); ?oldclips -> null everywhere', () => {
    assert.strictEqual(CP.resolve('Idle_Loop', 0.5, null, all), null); assert.strictEqual(CP.resolve('Spell_Simple_Shoot', 0.5, null, all), null);
    const O = load('?oldclips'); assert.strictEqual(O.ClipPhase.on, false); assert.strictEqual(O.ClipPhase.resolve('Sword_Regular_A', 0.5, null, all), null);
  });

  // [D 09/12, E -> D] boss clips in the boss's own GLB: measured, ONE contact each (BossAction calls contactHit per contact)
  test('own boss clips: Luffy Attack = 1st of its 2 swings, Zoro P2 orb release 57 %, summon slam 94 % (not the raise at 46 %)', () => {
    const CC = G.ClipContacts, at = (n, lo, hi) => { const c = CC[n]; assert.ok(c && c.contact.length === 1, n + ' one contact'); const f = c.contact[0] / c.dur; assert.ok(f > lo && f < hi, n + ' at ' + f.toFixed(2)); return c; };
    const a = at('Attack', 0.2, 0.32); assert.deepStrictEqual(a.swings.length, 2); assert.strictEqual(a.own, 'DatC.glb');
    at('Son_OrbVolley', 0.5, 0.65); const s = at('Son_SummonGuards', 0.88, 0.99); assert.ok(s.swings[0] / s.dur < 0.55, 'the raise is not the contact');
    for (const c of [a, CC.Son_OrbVolley, s]) assert.ok(c.activeStart < c.contact[0] && c.contact[0] < c.followEnd && c.followEnd <= c.dur + 1e-6);
  });
  const names = f => { const b = fs.readFileSync(f), len = b.readUInt32LE(12); return (JSON.parse(b.slice(20, 20 + len).toString('utf8')).animations || []).map(a => a.name); };
  const NEWC = ['Sword_Idle', 'Sword_Regular_A_Rec', 'Sword_Regular_B_Rec', 'Melee_Hook_Rec', 'Shield_OneShot', 'Hit_Knockback'];
  for (const m of ['Don', 'Lon', 'Nhon', 'Chon_P1', 'Chon_P2', 'Leon']) test('models/main/' + m + '.glb has the 31 old clips + the 6 new ones', () => {
    const n = names(path.join(GAME, 'models', 'main', m + '.glb'));
    for (const c of NEWC.concat(['Idle_Loop', 'Sword_Regular_A', 'Sword_Regular_B', 'Melee_Hook', 'Roll'])) assert.ok(n.includes(c), m + ' lacks ' + c);
    assert.ok(n.length >= 37, m + ' clip count ' + n.length);   // 54 since step 4 (tests/d_clips4.test.js)
  });
  test('maps/bosses/UALg1 + UALg2 carry Sword_Idle / *_Rec / Shield_OneShot for the retargeted enemies', () => {
    const n = names(path.join(GAME, 'maps', 'bosses', 'UALg1.glb')).concat(names(path.join(GAME, 'maps', 'bosses', 'UALg2.glb')));
    for (const c of ['Sword_Idle', 'Sword_Regular_A_Rec', 'Sword_Regular_B_Rec', 'Melee_Hook_Rec', 'Shield_OneShot', 'Hit_Knockback', 'Sword_Regular_A']) assert.ok(n.includes(c), 'lacks ' + c);
  });

  const rigRun = (qs, extra) => {
    const r = cp.spawnSync(process.execPath, [__filename, '--rig'], { env: Object.assign({}, process.env, { TEST_QS: qs }, extra || {}), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 170000 });
    if (r.status !== 0) { console.error(r.stdout.slice(-1500), r.stderr.slice(-2500)); throw new Error('rig child failed ' + qs); }
    return JSON.parse(r.stdout.split('\n').find(l => l.startsWith('@@')).slice(2));
  };
  const NEW = rigRun(''), NOACT = rigRun('', { NO_ACTION: '1' }), OLD = rigRun('?oldclips');
  const handTravel = tr => { let d = 0; for (let i = 1; i < tr.length; i++) d += Math.hypot(tr[i].hx - tr[i - 1].hx, tr[i].hy - tr[i - 1].hy, tr[i].hz - tr[i - 1].hz); return d; };
  test('BossRig (real UAL retarget) driven like MeleeAction: the swing plays through, contact frame in the active window', () => {
    const atk = NEW.filter(s => s.clip === 'Sword_Regular_A');
    assert.ok(atk.length > 50, 'attack clip shown ' + atk.length + ' frames');
    for (let i = 1; i < atk.length; i++) assert.ok(atk[i].time >= atk[i - 1].time - 1e-6, 'clip time went back at t=' + atk[i].t);
    const mid = NEW.find(s => s.t >= 0.925); assert.ok(Math.abs(mid.time - CC.Sword_Regular_A.contact[0]) < 0.02, 'clip time at the middle of active ' + mid.time);
    assert.ok(NEW.some(s => s.clip === 'Sword_Regular_A_Rec'), 'recovery should reach the _Rec clip');
  });
  test('BossRig without the action (FightEntity today): still follows k, no _Rec, never restarts', () => {
    const atk = NOACT.filter(s => s.clip === 'Sword_Regular_A');
    for (let i = 1; i < atk.length; i++) assert.ok(atk[i].time >= atk[i - 1].time - 1e-6);
    assert.ok(!NOACT.some(s => s.clip === 'Sword_Regular_A_Rec'));
    assert.ok(Math.max(...atk.map(s => s.time)) > CC.Sword_Regular_A.followEnd, 'reaches the end of the cut');
  });
  test('old call (?oldclips) restarted the clip every frame: the hand barely moved (this is the bug fixed)', () => {
    const oldT = OLD.filter(s => s.clip).map(s => s.time), newTravel = handTravel(NEW), oldTravel = handTravel(OLD);
    assert.ok(Math.max(...oldT) < 0.05, 'old clip time max ' + Math.max(...oldT));
    assert.ok(newTravel > oldTravel * 2, 'hand travel new ' + newTravel.toFixed(3) + ' old ' + oldTravel.toFixed(3));
    console.log('       hand travel over the move: new ' + newTravel.toFixed(2) + ' / old ' + oldTravel.toFixed(2) + ' (UAL units)');
  });
  console.log(`\n${passed} passed, ${failed} failed`);
}
