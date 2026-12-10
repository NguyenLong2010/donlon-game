// [E] Integration tests: real combat, parry binding and fighter AI; no renderer required.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const warn = console.warn; console.warn = () => {};
const THREE = require('../../three.min.js'); console.warn = warn;
const ROOT = path.join(__dirname, '..'), noop = () => {};
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok ', name); } catch (e) { failed++; console.error(' FAIL', name, e.stack); process.exitCode = 1; } };
const near = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
function boot(qs = '') {
  const math = Object.create(Math); math.random = () => 0.5;
  const ctx = { THREE, console, URLSearchParams, Math: math, location: { search: qs }, setTimeout, clearTimeout }; ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['util.js', 'combat-core.js', 'clip_contacts.js', 'parry.js', 'bossfight.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), ctx, { filename: f });
  const G = ctx.G, C = G.Combat; G.Parry = { b: null };
  for (const k of ['swing', 'slam', 'hit', 'evade', 'parry', 'block', 'guardBreak', 'text']) C.vfx[k] = noop;
  G.navigation = () => ({ move(pos, x, z) { pos.x += x; pos.z += z; return Math.hypot(x, z); }, follow(e, p, speed, dt, keep) { const dx = p.x - e.pos.x, dz = p.z - e.pos.z, len = Math.hypot(dx, dz); const step = Math.min(speed * dt, Math.max(0, len - keep)); if (len) { e.pos.x += dx / len * step; e.pos.z += dz / len * step; } return step; } });
  G.bodyFree = () => true;
  const rig = () => ({ root: { position: new THREE.Vector3() }, face: noop, update: noop, trigger: noop, flash: noop, setPose(n, k, a) { this.last = { n, k, a }; } });
  G.createZoroP1 = rig;
  const player = { pos: new THREE.Vector3(0, 0, 1.9), radius: 0.35, height: 1.8, team: 'hero', isPlayer: true, id: 'player', alive: true, hp: 100, max: 100, stats: C.stats({ poise: 1000 }), invuln: 0, facingYaw: () => Math.PI, setHp(v) { this.hp = v; }, applyKnock: noop, stagger: noop };
  const game = G.game = { player: { pos: player.pos }, scene: { add: noop }, world: { groundY: () => 0, lineClear: () => true }, weapons: { playerC: player, extra: [] }, projectiles: { list: [] }, particles: { burst: noop }, audio: { play: noop }, ui: { hint: noop }, time: 0 };
  const fight = new G.CombatManager(game); fight.active = true; C.managers.add(fight);
  const make = (o = {}) => { const e = new G.HumanoidFighter(fight, Object.assign({ id: 'soldier', team: 'enemy', kind: 'soldier', rig: rig(), hp: 50, pos: { x: 0, y: 0, z: 0 }, moveset: 'blade' }, o)); e.target = player; fight.entities.push(e); return e; };
  const binding = () => { const b = new G.ParryRE.Binding({ player: () => player, weaponId: () => 101, weaponDamage: () => 4, hasShield: () => false, staggered: () => false, attackingActive: () => false }, 0); b.setDifficulty('veryeasy'); b.bind(); G.Parry.b = b; return b; };
  return { G, C, ctx, math, fight, player, make, binding };
}
test('four approved phases, phaseK boundaries, action forwarded to rig', () => {
  const { make } = boot(), e = make(), a = e.startMove(e.moveset.light[0]);
  for (const [t, phase, k] of [[0, 'windup', 0], [.4, 'windup', .5], [.8, 'active', 0], [.925, 'active', .5], [1.05, 'follow', 0], [1.15, 'follow', .5], [1.25, 'recovery', 0], [1.625, 'recovery', .5], [2, 'recovery', 1]]) { a.t = t; assert.equal(a.phase, phase); near(a.phaseK, k); }
  near(a.total, 2); a.t = .2; a.update(0, []); assert.strictEqual(e.rig.last.a, a);
});
test('no follow: every old poseK value and combo boundary preserved', () => {
  const { C, make } = boot(); const e = make({ team: 'hero' });
  for (const set of Object.values(C.MOVESETS)) for (const m of set.light) {
    const a = e.startMove(m); for (let t = 0; t <= a.total + .1; t += .003) { a.t = t; const old = t < m.windup ? t / m.windup / 3 : t < m.windup + m.active ? 1 / 3 + (t - m.windup) / m.active / 3 : 2 / 3 + Math.min(1, (t - m.windup - m.active) / m.recovery) / 3; near(a.poseK(), old); }
  }
});
test('follow cannot chain; cloned move extension never changes shared/player moves', () => {
  const { C, make } = boot(), e = make(), original = JSON.stringify(C.MOVESETS), a = e.startMove(e.moveset.light[0]);
  a.t = 1.1; assert.equal(a.inComboWindow(), false); a.t = 1.4; assert.equal(a.inComboWindow(), true); a.extendRecovery(.3); near(a.move.recovery, 1.05); near(a.total, 2.3); assert.equal(JSON.stringify(C.MOVESETS), original);
});
test('windup turning is 90 then 30 degrees/sec, including boundary-spanning dt', () => {
  const { make, player } = boot(), e = make(); player.pos.set(10, 0, 0); const a = e.startMove(e.moveset.light[0]);
  e.runAction(.2); near(e.yaw, 18 * Math.PI / 180); a.t = .35; e.yaw = 0; e.runAction(.1); near(e.yaw, 6 * Math.PI / 180);
  a.t = .7; e.yaw = 0; e.runAction(.2); near(e.yaw, 3 * Math.PI / 180); near(a.yaw, e.yaw);
  const yaw = e.yaw; player.pos.set(-10, 0, 0); for (let i = 0; i < 8; i++) e.runAction(.1); near(e.yaw, yaw); near(a.yaw, yaw);
});
test('actual damage happens only in active; no damage in follow or recovery', () => {
  const { C, make, player } = boot(), e = make(), hits = []; C.events.on('damage', r => hits.push({ phase: e.action.phase, t: e.action.t }));
  const a = e.startMove(e.moveset.light[0]); for (let i = 0; i < 200; i++) a.update(.01, [player]);
  assert.equal(hits.length, 1); assert.equal(hits[0].phase, 'active'); assert.ok(hits[0].t >= .8 && hits[0].t < 1.05);
  player._hitIds.clear(); const hp = player.hp; a.t = 1.1; a.update(.1, [player]); near(player.hp, hp);
});
test('large dt samples active before follow and limits lunge distance to active time', () => {
  const { C, make, player } = boot(), e = make(), a = e.startMove(e.moveset.light[0]); let phase;
  C.events.on('damage', () => { phase = a.phase; }); a.update(1.3, [player]); assert.equal(phase, 'active'); assert.equal(a.phase, 'recovery'); near(e.pos.z, .5);
});
test('miss adds .3 seconds exactly once; dodged contact also counts as a miss', () => {
  for (const evade of [false, true]) { const { make, player } = boot(), e = make(), a = e.startMove(e.moveset.light[0]); if (evade) player.invuln = 1;
    for (let i = 0; i < 220; i++) a.update(.01, evade ? [player] : []); near(a.move.recovery, 1.05); assert.equal(a.done, false); a.update(.11, []); assert.equal(a.done, true);
  }
});
test('hold-C Normal cancels strike, extends recovery .5 once, shows recoil_blocked', () => {
  const { make, player, binding } = boot(), b = binding(); b.holdC = true; const e = make(), a = e.startMove(e.moveset.light[0]);
  for (let i = 0; i < 100 && !a.deflected; i++) { b.clock += .01; a.update(.01, [player]); }
  assert.equal(a.deflected, true); near(a.move.recovery, 1.25); assert.equal(a.phase, 'recovery'); assert.equal(e.rig.last.n, 'recoil_blocked'); near(player.hp, 100); assert.equal(e.chain, 0);
});
test('early Blocked event is observed even though C.damage does not mark res.blocked', () => {
  const { make, player, binding } = boot(), b = binding(), e = make(), a = e.startMove(e.moveset.light[0]);
  b.R.Controller.Press(0, b.playerView, b.R.Sharpness); b.clock = 1; a.update(.94, [player]);
  assert.equal(a.deflected, true); near(a.move.recovery, 1.25); assert.ok(player.hp < 100); assert.equal(e.rig.last.n, 'recoil_blocked');
});
test('Perfect preserves resolver stagger duration, cancels action, plays parried pose', () => {
  const { make, player, binding } = boot(), b = binding(), e = make(), a = e.startMove(e.moveset.light[0]);
  b.R.Controller.Press(0, b.playerView, b.R.Sharpness); b.clock = .05; a.update(.94, [player]);
  assert.equal(a.done, true); assert.equal(e.action, null); near(e.staggerT, 1.5); e.handleStagger(.01); assert.equal(e.rig.last.n, 'recoil_parried'); assert.ok(e.cd.atk >= 1.2);
});
test('ordinary shield block extends recovery and legacy parry keeps old stagger time', () => {
  for (const parryT of [0, .2]) { const { make, player } = boot(), e = make(), a = e.startMove(e.moveset.light[0]); player.guard = { active: true, arcCos: .4, reduce: { physical: .9 }, costMul: 1, stability: 1, parryT };
    a.update(.94, [player]); if (parryT) { near(e.staggerT, 1); e.handleStagger(0); assert.equal(e.rig.last.n, 'recoil_parried'); } else { assert.ok(a.deflected); near(a.move.recovery, 1.25); }
  }
});
test('ready stance delays attack .4-1 seconds; soldier chains capped at 1', () => {
  const { make, player, math } = boot(); math.random = () => .5; const e = make();
  e.act(player, 1.5, .1); assert.equal(e.action, null); near(e.readyT, .7);
  for (let i = 0; i < 6; i++) e.act(player, 1.5, .1); assert.equal(e.action, null);
  e.act(player, 1.5, .11); assert.ok(e.action); assert.equal(e.chain, 1);
});
test('variant chance is 25%; retreat/strafe/advance consume time without attacking', () => {
  for (let kind = 0; kind < 3; kind++) { const { make, player, math, fight } = boot(), e = make(); let values = [.5, .249, (kind + .1) / 3, .6, .5]; math.random = () => values.length ? values.shift() : .5;
    e.act(player, 1.5, .1); assert.equal(e.variant.kind, kind); assert.equal(fight.tokens.get(player).has(e), false); const p = e.pos.clone(); e.act(player, 1.5, .1); assert.ok(e.pos.distanceTo(p) > 0); assert.equal(e.action, null);
  }
  const { make, player, math } = boot(), e = make(); let vals = [.5, .25]; math.random = () => vals.shift() ?? .5; e.act(player, 1.5, .1); assert.equal(e.variant, undefined);
});
test('rest starts AFTER recovery, releases token and prevents stance/attack during rest', () => {
  const { make, player, fight } = boot(), e = make(); fight.requestToken(e, player, 2); const a = e.startMove(e.moveset.light[0]); a.hitAny = true; e.cd.atk = 99;
  e.runAction(1.99); assert.ok(e.action); e.runAction(.02); assert.equal(e.action, null); near(e.cd.atk, 1.6); assert.equal(fight.tokens.get(player).has(e), false);
  for (let i = 0; i < 15; i++) { e.cd.atk -= .1; e.act(player, 1.5, .1); assert.equal(e.action, null); assert.equal(e.readyT, null); }
});
test('token manager allows at most two commitments, including ready stance', () => {
  const { make, player, fight } = boot(), enemies = [make(), make(), make()];
  enemies.forEach(e => e.act(player, 1.5, .1)); assert.equal(fight.tokens.get(player).size, 2); assert.equal(enemies[2].readyT, null);
});
test('Zoro profile / two-hit cap / fixed timings even enraged; summons use soldier', () => {
  const { G, C, fight, player } = boot(), z = new G.ZoroPhase1Controller(fight, { x: 0, y: 0, z: 0 }, { practice: true }); z.target = player; z.atkSpeed = 1.2;
  const a = z.startMove(z.moveset.light[0]); near(a.total, 1.55); near(a.speed, 1); near(a.move.windup, .55); assert.equal(z.enemyRhythm.maxChain, 2);
  z.chain = 2; z.onActionDone(); assert.equal(z.combo, 1); z.onActionDone(); near(z.cd.atk, 1.1); assert.equal(z.chain, 0);
  const s = new G.SummonedSoldierEntity(fight, { x: 0, y: 0, z: 0 }, 1); assert.strictEqual(s.enemyRhythm, C.ENEMY_MOVESETS.soldier);
});
test('Zoro dash uses four-phase action after stance, no instant state-machine damage', () => {
  const { G, fight, player } = boot(), z = new G.ZoroPhase1Controller(fight, { x: 0, y: 0, z: 0 }, { practice: true }); z.target = player; player.pos.z = 6;
  for (let i = 0; i < 10 && !z.action; i++) z.act(player, 5.65, .1);
  assert.ok(z.action); assert.equal(z.action.move.pose, 'lunge'); assert.equal(z.action.phase, 'windup'); near(z.cd.rhythmDash, 5); near(player.hp, 100);
});
test('Zoro guard counter waits for token, rest and stance instead of instant attack', () => {
  const { G, fight, player } = boot(), z = new G.ZoroPhase1Controller(fight, { x: 0, y: 0, z: 0 }, { practice: true }); z.target = player; z.cd.atk = 1;
  z.onGuard({ blocked: true }); assert.equal(z.counterPending, true); assert.equal(z.action, null); z.act(player, 1.5, .1); assert.equal(z.action, null);
});
test('ClipContacts and actual clip mapping align frontal sweep with measured contact', () => {
  const { G, make } = boot(), e = make(); e.rig.act = { attack: 'Sword_Regular_A', combo: 'Sword_Regular_B' }; e.rig.clips = { Sword_Regular_A: {}, Sword_Regular_B: {} };
  const a = e.startMove(e.moveset.light[0]); a.t = a.move.windup + a.move.active * a.move.contactK;
  const r = G.ClipPhase.resolve(a.move.clip, a.poseK(), a, () => true); near(r.t, G.ClipContacts.Sword_Regular_A.contact[0]);
  a.t = 1.9; assert.equal(G.ClipPhase.resolve(a.move.clip, a.poseK(), a, () => true).clip, 'Sword_Regular_A_Rec');
  delete G.ClipContacts; const b = e.startMove(e.moveset.light[0]); near(b.move.windup, .8); assert.equal(b.move.contactK, undefined);
});
test('parry cue is absent early and uses seconds remaining in long windup', () => {
  const { make, binding } = boot(), b = binding(), cues = []; b.events.on('OnParryCue', (e, seconds) => cues.push(seconds)); const e = make(), a = e.startMove(e.moveset.light[0]);
  a.update(.1, []); assert.equal(cues.length, 0); a.update(.1, []); assert.equal(cues.length, 1); near(cues[0], .6);
});
test('directional hit reaction and heavy flag; fallback trigger remains supported', () => {
  const { make } = boot(), e = make(); let actual; e.rig.hitFrom = (d, h) => { actual = [d, h]; };
  for (const [x, z, dir] of [[0, 1, 'front'], [0, -1, 'back'], [1, 0, 'left'], [-1, 0, 'right']]) { e.onDamaged({ dmg: 10, hit: { from: { x, z } } }); assert.deepEqual(actual, [dir, true]); }
  delete e.rig.hitFrom; e.rig.trigger = n => { actual = n; }; e.onDamaged({ dmg: 2, hit: {} }); assert.equal(actual, 'hit');
});
test('recoil priorities and cancel point are correct', () => {
  const { G, C } = boot(); assert.equal(G.AnimPriority.eff('recoil_parried', .9), 80); assert.equal(G.AnimPriority.eff('recoil_blocked', .59), 60); assert.equal(G.AnimPriority.eff('recoil_blocked', .6), 30); assert.ok(C.POSE_PRIORITY.recoil_parried[3]); assert.ok(C.POSE_PRIORITY.recoil_blocked[3]);
});
test('?oldenemyai restores old timings, instant facing, no stance or miss extension', () => {
  const { C, make, player } = boot('?oldenemyai'), e = make(); assert.equal(C.enemyRhythmOn, false); assert.equal(e.enemyRhythm, null);
  e.act(player, 1.5, .01); assert.ok(e.action); near(e.action.move.windup, .36); near(e.action.total, .8);
  player.pos.set(10, 0, 0); e.runAction(.01); near(e.yaw, Math.PI / 2); const a = e.action; a.update(.8, []); near(a.total, .8);
});
test('hero and unrelated boss HumanoidFighter retain original behavior', () => {
  const { make } = boot(); for (const o of [{ team: 'hero' }, { kind: 'boss' }]) { const e = make(o); assert.equal(e.enemyRhythm, null); const a = e.startMove(e.moveset.light[0]); near(a.move.windup, .36); assert.equal(a.move.follow, undefined); }
});
console.log(`\n${passed} passed, ${failed} failed`);
