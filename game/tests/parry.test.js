// Parry tests (no browser): node tests/parry.test.js
// [C] 26/11: the 28 C# cases of Tools/Combat/ParryRE/Tests/ParryTests.cs (T01_Windows_Normal is one [Theory] with 5
// InlineData rows, run here as one case with 5 checks) + the 6 IntegrationTests.cs cases, against src/parry.js.
// The C# integration tests ran on A2's C# core; here they run on the real game core (combat-core.js, weapons.js
// ProjectileSystem) with three.js r160 from outputs/three.min.js and a minimal stand-in for G.game.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global;
const _warn = console.warn; console.warn = () => { };
global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
console.warn = _warn;
const run = f => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
run('util.js'); run('combat-core.js'); run('parry.js'); run('weapons.js');
const G = global.G, R = G.ParryRE, { ParryOutcome: O, Difficulty: D, ParryMode, MeleePhase, ParryConfig, ParryController } = R;

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✔', name); } catch (e) { failed++; console.error('  ✘', name, '\n   ', e.message); process.exitCode = 1; } };
const eq = (a, b, msg) => assert.strictEqual(a, b, msg);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-4, (msg || '') + ' expected ' + b + ' got ' + a);

// ---------------------------------------------------------------- Fakes.cs
class FakeFighter {
  constructor(o) {
    Object.assign(this, { Id: 'f', IsPlayer: false, IsBoss: false, PosX: 0, PosZ: 0, Yaw: 0, WeaponDamage: 10, HeldWeaponId: 101, HasShield: false, IsStaggered: false, IsAttackingActive: false }, o || {});
    this.StaggerSeconds = 0; this.StaggerHeavy = false; this.IFrames = 0; this.PushX = 0; this.PushZ = 0; this.PushMeters = 0; this.StaggerCount = 0;
  }
  Stagger(seconds, heavy) { this.StaggerSeconds = seconds; this.StaggerHeavy = heavy; this.StaggerCount++; this.IsStaggered = seconds > 0; }
  Push(dx, dz, m) { this.PushX = dx; this.PushZ = dz; this.PushMeters = m; }
  AddIFrames(s) { this.IFrames += s; }
}
class FakeWorld {
  constructor() { this.Now = 0; this.Damages = []; this.Nearby = []; this.LastSide = null; this.LastCenterX = 0; this.LastCenterZ = 0; this.LastRadius = 0; this.HitstopSeconds = 0; this.SlowScale = 0; this.SlowSeconds = 0; this.Destroyed = []; }
  ApplyDamage(target, amount, ignoreIFrames, capFrac, knock, poise, fromX, fromZ) { this.Damages.push({ Target: target, Amount: amount, IgnoreIFrames: ignoreIFrames, CapFrac: capFrac, Knock: knock, Poise: poise, FromX: fromX, FromZ: fromZ }); }
  EnemiesOfNear(side, cx, cz, r) { this.LastSide = side; this.LastCenterX = cx; this.LastCenterZ = cz; this.LastRadius = r; return this.Nearby; }
  Hitstop(s) { this.HitstopSeconds = s; }
  Slowmo(scale, s) { this.SlowScale = scale; this.SlowSeconds = s; }
  DestroyProjectile(p) { this.Destroyed.push(p); }
}
const Harness = {
  Make: (d = D.Normal) => new R.ParryResolver(ParryConfig.ForDifficulty(d), new R.ParryEvents(), new FakeWorld()),
  World: r => r.World,
  Hit: (atk, player, impact, amount = 20) => ({ Attacker: atk, Target: player, Amount: amount, ImpactTime: impact, HitId: impact, Heavy: false, Unparryable: false, IsProjectile: false, ProjectileType: null, Projectile: null })
};

// ---------------------------------------------------------------- ParryTests.cs
const Setup = (d = D.Normal, weapon = 101) => {
  const r = Harness.Make(d);
  const player = new FakeFighter({ Id: 'lon', IsPlayer: true, HeldWeaponId: weapon, WeaponDamage: 10, Yaw: 0 });
  const enemy = new FakeFighter({ Id: 'grunt', PosZ: 1.5 });
  return [r, player, enemy];
};
const PressAndHit = (r, player, enemy, delta, amount = 20, heavy = false) => {
  r.Controller.Press(0, player, r.Sharpness);
  const hit = Harness.Hit(enemy, player, delta, amount); hit.Heavy = heavy;
  return r.PreResolve(hit);
};

console.log('ParryTests (C# ParryTests.cs, 28 cases)');
test('T01_Windows_Normal [0.05 P, 0.10 P, 0.18 N, 0.25 N, 0.30 W]', () => {
  for (const [delta, exp] of [[0.05, O.Perfect], [0.10, O.Perfect], [0.18, O.Normal], [0.25, O.Normal], [0.30, O.Whiff]]) {
    const [r, p, e] = Setup(); eq(PressAndHit(r, p, e, delta).Outcome, exp, 'delta ' + delta);
  }
});
test('T01_PressAfterImpact_Whiff', () => {
  const [r, p, e] = Setup();
  const res = r.PreResolve(Harness.Hit(e, p, 1)); eq(res.Outcome, O.None);
  r.Controller.Press(1.05, p, r.Sharpness); r.ExpirePress(1.05 + 0.26, p);
  eq(r.Controller.LastOutcome, O.Whiff); assert.ok(r.Controller.WhiffLeft > 0.4);
});
test('T02_Hard_OnlyPerfect', () => {
  let [r, p, e] = Setup(D.Hard); eq(PressAndHit(r, p, e, 0.18).Outcome, O.Whiff);
  [r, p, e] = Setup(D.Hard); eq(PressAndHit(r, p, e, 0.05).Outcome, O.Perfect);
});
test('T03_Easy_WideNormal', () => { const [r, p, e] = Setup(D.Easy); eq(PressAndHit(r, p, e, 0.30).Outcome, O.Normal); });
test('T04_KeenWidensPerfect', () => {
  let [r, p, e] = Setup(); assert.ok(r.Sharpness.IsKeen(101)); eq(PressAndHit(r, p, e, 0.11).Outcome, O.Perfect);
  const [r2, p2, e2] = Setup(); r2.Sharpness.Spend(101, 50, p2); eq(r2.Sharpness.Get(101), 50); eq(PressAndHit(r2, p2, e2, 0.11).Outcome, O.Normal);
});
test('T05_BluntCannotParry_AndDamageMul', () => {
  const [r, p, e] = Setup(); r.Sharpness.Spend(101, 100, p); eq(r.Sharpness.Get(101), 0);
  eq(PressAndHit(r, p, e, 0.05).Outcome, O.None); assert.strictEqual(r.Controller.CanParry(p, r.Sharpness), false); eq(r.MeleeDamageMul(p), 0.6);
});
test('T06_SharpnessCosts', () => {
  const [r, p, e] = Setup(); PressAndHit(r, p, e, 0.18); eq(r.Sharpness.Get(101), 88);
  const [r2, p2, e2] = Setup(); PressAndHit(r2, p2, e2, 0.18, 20, true); eq(r2.Sharpness.Get(101), 76);
  const [r3, p3, e3] = Setup(); PressAndHit(r3, p3, e3, 0.05); eq(r3.Sharpness.Get(101), 98);
  r3.Sharpness.OnMeleeHit(101, p3); eq(r3.Sharpness.Get(101), 97.5);
  r3.Sharpness.Spend(101, 1000, p3); eq(r3.Sharpness.Get(101), 0);
});
test('T07_SharpenRules', () => {
  const [r, p] = Setup(); r.Sharpness.Spend(101, 100, p);
  assert.strictEqual(r.Sharpness.TryBeginSharpen(101, 1.9, true, p), false); assert.strictEqual(r.Sharpness.TryBeginSharpen(101, 2, true, p), true);
  r.Sharpness.TickSharpen(1, true, false, p); eq(r.Sharpness.Get(101), 40);
  const [r2, p2] = Setup(); r2.Sharpness.Spend(101, 50, p2); r2.Sharpness.TryBeginSharpen(101, 2, true, p2); r2.Sharpness.TickSharpen(0.1, true, true, p2); eq(r2.Sharpness.Sharpening, false);
  const [r3, p3] = Setup(); r3.Sharpness.Spend(101, 50, p3); r3.Sharpness.TryBeginSharpen(101, 2, true, p3); r3.Sharpness.TickSharpen(0.1, false, false, p3); eq(r3.Sharpness.Sharpening, false);
  const [r4, p4] = Setup(); r4.Sharpness.Spend(101, 10, p4); r4.Sharpness.TryBeginSharpen(101, 2, true, p4); r4.Sharpness.TickSharpen(1, true, false, p4); eq(r4.Sharpness.Get(101), 100); eq(r4.Sharpness.Sharpening, false);
});
test('T08_SharpnessFollowsWeaponId', () => {
  const [r, p, e] = Setup(); PressAndHit(r, p, e, 0.18);
  p.HeldWeaponId = 113; eq(r.Sharpness.Get(113), 100); p.HeldWeaponId = 101; eq(r.Sharpness.Get(101), 88);
});
test('T09_WhiffLocksAttackAndParry', () => {
  const [r, p] = Setup(); r.Controller.Press(0, p, r.Sharpness); r.ExpirePress(0.30, p);
  assert.ok(r.Controller.WhiffLeft >= 0.44 && r.Controller.WhiffLeft <= 0.46); eq(r.Controller.CanAttack, false);
  eq(r.Controller.Press(0.30, p, r.Sharpness), false); eq(r.Controller.MoveScale, 0.5);
});
test('T10_PressCooldown', () => {
  const [r, p] = Setup(); eq(r.Controller.Press(0, p, r.Sharpness), true);
  r.Controller.Tick(0.20); eq(r.Controller.Press(0.20, p, r.Sharpness), false);
  r.Controller.Tick(0.16); eq(r.Controller.Press(0.36, p, r.Sharpness), true);
});
test('T11_OnlyFirstHitInWindow', () => {
  const [r, p, e] = Setup(); const e2 = new FakeFighter({ Id: 'g2', PosZ: 1.2 });
  r.Controller.Press(0, p, r.Sharpness);
  const a = Harness.Hit(e, p, 0.05); a.HitId = 'a'; const b = Harness.Hit(e2, p, 0.08); b.HitId = 'b';
  eq(r.PreResolve(a).Outcome, O.Perfect); const second = r.PreResolve(b); eq(second.Outcome, O.None); eq(second.SwallowHit, false);
});
test('T12_UnparryableTelegraphNotCue', () => {
  const [r, p, e] = Setup(); let cue = 0, tele = 0;
  r.Events.on('OnParryCue', () => cue++); r.Events.on('OnUnparryableTelegraph', () => tele++);
  r.NoteTelegraph('bomb1', e, 0.40, true, true); r.NoteTelegraph('bomb1', e, 0.20, true, true);
  eq(cue, 0); eq(tele, 1);
  r.Controller.Press(0, p, r.Sharpness); const hit = Harness.Hit(e, p, 0.05); hit.Unparryable = true; eq(r.PreResolve(hit).Outcome, O.Whiff);
});
test('T13_Projectiles', () => {
  const [r, p, e] = Setup(); r.Controller.Press(0, p, r.Sharpness);
  const arrow = Harness.Hit(e, p, 0.05); arrow.IsProjectile = true; arrow.ProjectileType = 'arrow'; arrow.Projectile = 'proj-a';
  const res = r.PreResolve(arrow); eq(res.Outcome, O.Perfect); eq(res.ProjectileDestroyed, true); assert.ok(Harness.World(r).Destroyed.includes('proj-a'));
  const [r2, p2, e2] = Setup(); r2.Controller.Press(0, p2, r2.Sharpness);
  const late = Harness.Hit(e2, p2, 0.18); late.IsProjectile = true; late.ProjectileType = 'arrow'; eq(r2.PreResolve(late).Outcome, O.Whiff);
  const [r3, p3, e3] = Setup(); r3.Controller.Press(0, p3, r3.Sharpness);
  const bomb = Harness.Hit(e3, p3, 0.05); bomb.IsProjectile = true; bomb.ProjectileType = 'bomb'; eq(r3.PreResolve(bomb).Outcome, O.Whiff);
});
test('T14_FinisherAndAoe', () => {
  const [r, p, e] = Setup(); const other = new FakeFighter({ Id: 'o', PosX: 1, PosZ: 1.5 });
  Harness.World(r).Nearby.push(e); Harness.World(r).Nearby.push(other);
  let opened = 0; r.Events.on('OnFinisherAvailable', () => opened++);
  const res = PressAndHit(r, p, e, 0.05); eq(res.FinisherOpened, true); eq(opened, 1); eq(e.StaggerSeconds, 1.5);
  Harness.World(r).Now = 0.05; eq(r.Finisher.TryUse(p), true);
  const w = Harness.World(r);
  eq(w.Damages[0].Amount, 25); eq(w.Damages[0].Knock, 8); eq(w.Damages[0].Poise, 999); eq(w.Damages[0].FromX, p.PosX); eq(w.Damages[0].FromZ, p.PosZ);
  eq(w.Damages[1].Amount, 10); eq(w.Damages[1].FromX, e.PosX); eq(w.Damages[1].FromZ, e.PosZ);
  eq(other.StaggerSeconds, 1); assert.strictEqual(w.LastSide, p); eq(w.LastCenterX, e.PosX); eq(w.LastCenterZ, e.PosZ);
});
test('T14b_AllyBesideTargetIsNotHit', () => {
  const [r, p, e] = Setup(); const ally = new FakeFighter({ Id: 'ally', IsPlayer: false, PosX: 0.5, PosZ: 1.5 });
  Harness.World(r).Nearby.push(e); PressAndHit(r, p, e, 0.05); Harness.World(r).Now = 0.05;
  eq(r.Finisher.TryUse(p), true); eq(Harness.World(r).Damages.length, 1); assert.strictEqual(Harness.World(r).Damages[0].Target, e); eq(ally.StaggerCount, 0);
});
test('T15_FinisherExpiresOrOutOfRange', () => {
  const [r, p, e] = Setup(); PressAndHit(r, p, e, 0.05); Harness.World(r).Now = 0.05 + 1.3; eq(r.Finisher.TryUse(p), false);
  const [r2, p2, e2] = Setup(); PressAndHit(r2, p2, e2, 0.05); e2.PosZ = 3; Harness.World(r2).Now = 0.2; eq(r2.Finisher.TryUse(p2), false);
});
test('T16_ShieldParry', () => {
  const [r, p, e] = Setup(); p.HasShield = true; p.HeldWeaponId = 119; let opened = 0; r.Events.on('OnFinisherAvailable', () => opened++);
  const res = PressAndHit(r, p, e, 0.14); eq(res.Outcome, O.Perfect); eq(opened, 0); eq(e.StaggerSeconds, 1.5); eq(r.Sharpness.Get(119), 100); eq(r.Sharpness.Get(101), 100);
});
test('T17_BossPostureBreak', () => {
  const [r, p, e] = Setup(); e.IsBoss = true; let breaks = 0; r.Events.on('OnPostureBreak', () => breaks++);
  for (let i = 0; i < 3; i++) { r.Controller.Tick(1); const res = PressAndHit(r, p, e, 0.05); eq(res.PostureBroken, false); eq(e.StaggerCount, 0); }
  eq(r.Posture.Get(e).Current, 10);
  r.Controller.Tick(1); const last = PressAndHit(r, p, e, 0.05);
  eq(last.PostureBroken, true); eq(breaks, 1); eq(e.StaggerSeconds, 2.5); eq(last.FinisherOpened, true); eq(r.Posture.Get(e).Current, 100);
  Harness.World(r).Now = 0.1; eq(r.Finisher.TryUse(p), true); eq(Harness.World(r).Damages[0].Amount, 10 * 2.5 * 1.5);
});
test('T18_PostureRegen', () => {
  const [r, p, e] = Setup(); e.IsBoss = true; PressAndHit(r, p, e, 0.05); eq(r.Posture.Get(e).Current, 70);
  const bosses = [e]; r.Posture.Tick(3, bosses); eq(r.Posture.Get(e).Current, 70); r.Posture.Tick(1, bosses); eq(r.Posture.Get(e).Current, 78);
});
test('T19_HeavyChip', () => {
  const [r, p, e] = Setup(); const heavy = PressAndHit(r, p, e, 0.18, 20, true); eq(heavy.Outcome, O.Normal); eq(heavy.ChipDamage, 5); eq(Harness.World(r).Damages[0].Amount, 5);
  const [r2, p2, e2] = Setup(); const light = PressAndHit(r2, p2, e2, 0.18, 20, false); eq(light.ChipDamage, 0); eq(Harness.World(r2).Damages.length, 0);
});
test('T20_IFrames', () => {
  const [r, p, e] = Setup(); PressAndHit(r, p, e, 0.05); eq(p.IFrames, 0.4);
  const [r2, p2, e2] = Setup(); PressAndHit(r2, p2, e2, 0.18); eq(p2.IFrames, 0.2);
});
test('T21_OriginalModeDoesNothing', () => {
  const [r, p, e] = Setup(); r.Mode = ParryMode.Original; r.Controller.Press(0, p, r.Sharpness);
  const res = r.PreResolve(Harness.Hit(e, p, 0.05)); eq(res.Outcome, O.None); eq(res.SwallowHit, false); eq(r.Sharpness.Get(101), 100); eq(p.IFrames, 0);
});
test('T22_PhaseGates', () => {
  const [r, p, e] = Setup(); p.IsStaggered = true; eq(r.Controller.Press(0, p, r.Sharpness), false);
  p.IsStaggered = false; r.Controller.Phase = MeleePhase.Active; eq(r.Controller.Press(0, p, r.Sharpness), false);
  r.Controller.Phase = MeleePhase.Windup; eq(r.Controller.Press(0, p, r.Sharpness), true); eq(r.Controller.CancelledWindup, true);
  eq(r.PreResolve(Harness.Hit(e, p, 0.05)).Outcome, O.Perfect);
});
test('T23_CueOnce_AndHardSilent', () => {
  const [r, , e] = Setup(); let cue = 0;
  /* [09/12] the cue is refreshed every frame (it used to fire once and go stale before a long dash landed) and leads by 0.65 s */
  r.Events.on('OnParryCue', (_, sec, proj) => { cue++; assert.ok(sec <= 0.65); eq(proj, false); });
  r.NoteTelegraph('swing', e, 0.70, false, false); r.NoteTelegraph('swing', e, 0.50, false, false); r.NoteTelegraph('swing', e, 0.20, false, false);
  eq(cue, 2);
  const [h, , e2] = Setup(D.Hard); let cueH = 0; h.Events.on('OnParryCue', () => cueH++); h.NoteTelegraph('swing', e2, 0.20, false, false); eq(cueH, 0);
});
test('T24_PerfectFeedback', () => {
  const [r, p, e] = Setup(); let shake = 0, sound = null;
  r.Events.on('OnShake', s => shake = s); r.Events.on('OnSound', s => sound = s);
  PressAndHit(r, p, e, 0.05); const w = Harness.World(r);
  eq(w.HitstopSeconds, 0.12); eq(w.SlowScale, 0.3); eq(w.SlowSeconds, 0.25); eq(shake, 0.15); eq(sound, 'parry_perfect');
});
test('T25_ForDifficultyTable', () => {
  const easy = ParryConfig.ForDifficulty(D.Easy); eq(easy.NormalWindow, 0.35); eq(easy.PerfectWindow, 0.14); eq(easy.NormalCost, 8); eq(easy.PerfectCost, 0); eq(easy.ShowParryCue, true);
  const mid = ParryConfig.ForDifficulty(D.Normal); eq(mid.NormalWindow, 0.25); eq(mid.PerfectWindow, 0.10); eq(mid.NormalCost, 12); eq(mid.PerfectCost, 2);
  const hard = ParryConfig.ForDifficulty(D.Hard); eq(hard.NormalWindow, 0); eq(hard.PerfectWindow, 0.08); eq(hard.NormalCost, 15); eq(hard.PerfectCost, 3); eq(hard.ShowParryCue, false);
});
test('T26_FistsBowBombCannotParry', () => {
  const [r, p] = Setup(D.Normal, 0); eq(r.Controller.Press(0, p, r.Sharpness), false);
  p.HeldWeaponId = 116; eq(ParryController.IsMeleeWeapon(116), false); eq(r.Controller.CanParry(p, r.Sharpness), false);
});

// ---------------------------------------------------------------- IntegrationTests.cs on the game's combat core
const C = G.Combat, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
C.vfx.text = () => { };   // DOM floating text (no document in node)
const noop = () => { };
function Boot() {
  const player = { isPlayer: true, team: 'hero', id: 'player', kind: 'player', pos: V3(0, 0, 0), radius: 0.35, height: 1.8, alive: true, hp: 20, max: 20, stats: C.stats({ poise: 22 }), invuln: 0, staggerT: 0,
    facingYaw() { return 0; }, setHp(v) { this.hp = Math.max(0, Math.min(this.max, v)); }, applyKnock: noop, stagger(t) { this.staggerT = t; } };
  const enemy = { id: 'grunt', team: 'enemy', kind: 'grunt', pos: V3(0, 0, 1.5), radius: 0.45, height: 1.8, alive: true, hp: 40, max: 40, stats: C.stats(), invuln: 0, staggerT: 0, target: player,
    facingYaw() { return Math.PI; }, setHp(v) { this.hp = Math.max(0, Math.min(this.max, v)); }, applyKnock: noop, stagger(t) { this.staggerT = t; } };
  G.game = { weapons: { playerC: player, extra: [] }, particles: { burst: noop }, audio: { play: noop }, cameraShake: noop, scene: { add: noop, remove: noop }, world: { lineClear: () => true, isSolid: () => false }, time: 0 };
  const b = new R.Binding({ player: () => player, weaponId: () => 101, weaponDamage: () => 3.5, hasShield: () => false, staggered: () => player.staggerT > 0, attackingActive: () => false }, D.Normal);
  b.bind(); G.Parry = { b };
  return { b, player, enemy };
}
const Unbind = b => { b.unbind(); G.Parry = null; };

console.log('IntegrationTests (C# IntegrationTests.cs, 6 cases)');
test('I1_PerfectParry_SwallowsDamage', () => {
  const { b, player, enemy } = Boot(); const hp = player.hp;
  b.R.Controller.Press(0, b.playerView, b.R.Sharpness);
  const hit = { id: 1, amount: 12, source: enemy, from: enemy.pos, type: 'physical' };
  const res = C.damage(player, hit);
  assert.ok(res); eq(res.parried, true); eq(hit.kind, 'parry_re'); eq(player.hp, hp); eq(res.dmg, 0); eq(res.parryOutcome, O.Perfect);
  Unbind(b);
});
test('I2_NoPress_DamageGoesThrough', () => {
  const { b, player, enemy } = Boot(); const hp = player.hp;
  const res = C.damage(player, { id: 2, amount: 8, source: enemy, from: enemy.pos, type: 'physical', poise: 1 });
  assert.ok(res); eq(res.parried, false); assert.ok(player.hp < hp);
  Unbind(b);
});
test('I3_TelegraphFiresCueOnce', () => {
  const { b, enemy } = Boot(); let cues = 0, last = 0;
  b.events.on('OnParryCue', (_, sec) => { cues++; last = sec; });
  const move = Object.assign({}, C.MOVESETS.sword.light[0], { windup: 0.30, active: 0.16, recovery: 0.2 });
  const action = new C.MeleeAction(enemy, move, { speed: 1 });
  eq(cues, 1); near(last, 0.30); assert.ok(action);
  action.update(0.05, []); eq(cues, 2, 'every windup frame refreshes the cue with the time still left'); near(last, 0.25);
  Unbind(b);
});
test('I4_UnparryableBomb_StillDamages', () => {
  const { b, player, enemy } = Boot(); const hp = player.hp;
  b.R.Controller.Press(0, b.playerView, b.R.Sharpness);
  const hit = { id: 4, amount: 10, source: enemy, from: enemy.pos, type: 'explosion', unparryable: true, kind: 'bomb', proj: { type: 'bomb' } };
  const res = C.damage(player, hit);
  eq(res.parried, false); assert.notStrictEqual(hit.kind, 'parry_re'); assert.ok(player.hp < hp); eq(b.R.Controller.LastOutcome, O.Whiff);
  Unbind(b);
});
test('I5_OriginalMode_DoesNotSwallow', () => {
  const { b, player, enemy } = Boot(); b.R.Mode = ParryMode.Original; const hp = player.hp;
  b.R.Controller.Press(0, b.playerView, b.R.Sharpness);
  const res = C.damage(player, { id: 5, amount: 8, source: enemy, from: enemy.pos });
  eq(res.parried, false); assert.ok(player.hp < hp);
  Unbind(b);
});
test('I6_ProjectileIncoming_Cue', () => {
  const { b, enemy } = Boot(); let cues = 0;
  b.events.on('OnParryCue', (_, __, proj) => { cues++; eq(proj, true); });
  const ps = new G.ProjectileSystem(G.game);
  const p = ps.spawn({ type: 'arrow', pos: V3(0, 1, 4), vel: V3(0, 0, -20), team: 'enemy', owner: enemy, dmg: 6, life: 2 });
  ps.update(0.05);
  eq(cues, 1); assert.ok(p);
  Unbind(b);
});

// extra (not in C#): the game binding keeps the numbers end to end
console.log('Game binding checks (extra)');
test('X1 perfect parry on the real core: enemy staggered 1.5 s, finisher deals 3.5 x 2.5 through C.damage', () => {
  const { b, player, enemy } = Boot();
  b.R.Controller.Press(0, b.playerView, b.R.Sharpness);
  C.damage(player, { id: 11, amount: 6, source: enemy, from: enemy.pos, type: 'physical' });
  eq(enemy.staggerT, 1.5); eq(b.hitstopT, 0.12); eq(b.slowT, 0.25); eq(b.slowScale, 0.3); near(player.invuln, 0.4);
  const hp = enemy.hp; eq(b.R.Finisher.TryUse(b.playerView), true);
  near(hp - enemy.hp, 3.5 * 2.5, 'finisher damage (no armour on the stand-in)');
  Unbind(b);
});
test('X2 boss posture: 4 perfect parries break it (2.5 s stagger, refill to 100)', () => {
  const { b, player, enemy } = Boot(); enemy.kind = 'boss';
  for (let i = 0; i < 4; i++) { b.tick(1, []); b.R.Controller.Press(b.clock, b.playerView, b.R.Sharpness); player.invuln = 0; C.damage(player, { id: 100 + i, amount: 6, source: enemy, from: enemy.pos }); }
  eq(enemy.staggerT, 2.5); eq(b.R.Posture.Peek(enemy).Current, 100); eq(b.R.Finisher.HasOffer, true);
  Unbind(b);
});
test('X3 time factor: hitstop 0.12 s at x0.05, then slow-mo 0.25 s at x0.3, then 1', () => {
  const { b } = Boot(); b.world.Hitstop(0.12); b.world.Slowmo(0.3, 0.25);
  const f = []; for (let i = 0; i < 30; i++) f.push(b.timeFactor(1 / 60));
  eq(f[0], 0.05); eq(f[7], 0.05); eq(f[8], 0.3); eq(f[21], 0.3); eq(f[24], 1);
  Unbind(b);
});

console.log(`\n${passed} passed, ${failed} failed (C#: 28 ParryTests + 6 IntegrationTests)`);
