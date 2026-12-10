// Parry upgrade v2 tests (no browser): node tests/parry_v2.test.js
// [C] 27/11: anti-mash window, early press = guard (Blocked), Normal-window projectile deflect, game presets, Binding damage cut.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global;
const _warn = console.warn; console.warn = () => { };
global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
console.warn = _warn;
const run = f => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
run('util.js'); run('combat-core.js'); run('parry.js');
const G = global.G, R = G.ParryRE, { ParryOutcome: O, Difficulty: D, ParryConfig } = R;

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✔', name); } catch (e) { failed++; console.error('  ✘', name, '\n   ', e.message); process.exitCode = 1; } };
const eq = (a, b, msg) => assert.strictEqual(a, b, msg);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-4, (msg || '') + ' expected ' + b + ' got ' + a);

class F {
  constructor(o) { Object.assign(this, { Id: 'f', IsPlayer: false, IsBoss: false, PosX: 0, PosZ: 0, Yaw: 0, WeaponDamage: 10, HeldWeaponId: 101, HasShield: false, IsStaggered: false, IsAttackingActive: false }, o || {}); }
  Stagger() { } Push() { } AddIFrames() { }
}
class W { constructor() { this.Now = 0; } ApplyDamage() { } EnemiesOfNear() { return []; } Hitstop() { } Slowmo() { } DestroyProjectile() { } }
const make = (patch) => { const c = ParryConfig.ForDifficulty(D.Normal); Object.assign(c, patch || {}); return new R.ParryResolver(c, new R.ParryEvents(), new W()); };
const hit = (atk, pl, t, o) => Object.assign({ Attacker: atk, Target: pl, Amount: 20, ImpactTime: t, HitId: t, Heavy: false, Unparryable: false, IsProjectile: false, ProjectileType: null, Projectile: null }, o || {});
const P = () => new F({ Id: 'lon', IsPlayer: true }), E = () => new F({ Id: 'grunt', PosZ: 1.5 });

console.log('Parry v2');
test('V1 defaults off: C# config has no spam / early block / normal deflect', () => {
  const c = new ParryConfig(); eq(c.SpamWindow, 0); eq(c.EarlyBlock, false); eq(c.NormalDeflectProjectiles, false);
});
test('V2 anti-mash: second press 0.3 s after the first shrinks the windows (0.18 Normal -> Whiff with mul 0.45)', () => {
  const r = make({ SpamWindow: 0.5, SpamWindowMul: 0.45, PressCooldown: 0.1 }), p = P(), e = E();
  r.Controller.Press(0, p, r.Sharpness); r.Controller.Tick(0.3);
  r.Controller.Press(0.3, p, r.Sharpness); eq(r.Controller.Spammed, true);
  eq(r.PreResolve(hit(e, p, 0.3 + 0.18)).Outcome, O.Whiff);
});
test('V3 anti-mash: a press after the spam window keeps the full windows', () => {
  const r = make({ SpamWindow: 0.5, PressCooldown: 0.1 }), p = P(), e = E();
  r.Controller.Press(0, p, r.Sharpness); r.Controller.Tick(1);
  r.Controller.Press(1, p, r.Sharpness); eq(r.Controller.Spammed, false);
  eq(r.PreResolve(hit(e, p, 1.18)).Outcome, O.Normal);
});
test('V4 early press = guard: Blocked, damage x BlockDamageMul, no whiff lock', () => {
  const r = make({ EarlyBlock: true, BlockDamageMul: 0.5 }), p = P(), e = E();
  r.Controller.Press(0, p, r.Sharpness);
  const d = r.PreResolve(hit(e, p, 0.4)); eq(d.Outcome, O.Blocked); eq(d.SwallowHit, false); near(d.BlockMul, 0.5);
  eq(r.Controller.IsWhiffLocked, false); eq(r.Controller.PressConsumed, true);
});
test('V5 early press without EarlyBlock is still a whiff (C# behaviour)', () => {
  const r = make(), p = P(), e = E(); r.Controller.Press(0, p, r.Sharpness);
  eq(r.PreResolve(hit(e, p, 0.4)).Outcome, O.Whiff); eq(r.Controller.IsWhiffLocked, true);
});
test('V6 projectiles never become Blocked (early press on an arrow = whiff)', () => {
  const r = make({ EarlyBlock: true }), p = P(); r.Controller.Press(0, p, r.Sharpness);
  eq(r.PreResolve(hit(null, p, 0.4, { IsProjectile: true, ProjectileType: 'arrow', Projectile: {} })).Outcome, O.Whiff);
});
test('V7 Normal-window arrow: whiff by default, deflected with NormalDeflectProjectiles', () => {
  const a = make(), p = P(); a.Controller.Press(0, p, a.Sharpness);
  eq(a.PreResolve(hit(null, p, 0.18, { IsProjectile: true, ProjectileType: 'arrow', Projectile: {} })).Outcome, O.Whiff);
  const b = make({ NormalDeflectProjectiles: true }); b.Controller.Press(0, p, b.Sharpness);
  const d = b.PreResolve(hit(null, p, 0.18, { IsProjectile: true, ProjectileType: 'arrow', Projectile: {} })); eq(d.Outcome, O.Normal); eq(d.ProjectileDestroyed, true);
});
test('V8 game presets: veryeasy / normal / hard', () => {
  const env = { player: () => null, weaponId: () => 101, weaponDamage: () => 3, hasShield: () => false, staggered: () => false, attackingActive: () => false };
  const b = new R.Binding(env, D.Easy);
  /* [09/12] Rất dễ widened: Normal 0.55 -> 0.70, Perfect 0.30, whiff lock 0.10. ?oldparryeasy keeps the old numbers. */
  b.setDifficulty('veryeasy'); near(b.cfg.NormalWindow, 0.70); near(b.cfg.PerfectWindow, 0.30); near(b.cfg.WhiffRecovery, 0.10); eq(b.cfg.EarlyBlock, true); eq(b.cfg.SpamWindow, 0); eq(b.cfg.NormalDeflectProjectiles, true);
  b.setDifficulty('normal'); near(b.cfg.NormalWindow, 0.25); near(b.cfg.SpamWindow, 0.5); eq(b.cfg.EarlyBlock, true); eq(b.cfg.NormalDeflectProjectiles, false);
  b.setDifficulty('hard'); eq(b.cfg.EarlyBlock, false); near(b.cfg.SpamWindow, 0.6); eq(b.cfg.ShowParryCue, false);
});
test('V9 Binding: an early-press guard cuts the real hit and reports the regainable part', () => {
  const C = G.Combat, V3 = (x, y, z) => new THREE.Vector3(x, y, z), noop = () => { };
  C.vfx.text = noop;   // DOM floating text (no document in node)
  const player = { isPlayer: true, team: 'hero', id: 'player', kind: 'player', pos: V3(0, 0, 0), radius: 0.35, height: 1.8, alive: true, hp: 100, max: 100, stats: C.stats({ poise: 22 }), invuln: 0, staggerT: 0,
    facingYaw() { return 0; }, setHp(v) { this.hp = Math.max(0, Math.min(this.max, v)); }, applyKnock: noop, stagger(t) { this.staggerT = t; } };
  const foe = { id: 'grunt', team: 'enemy', kind: 'grunt', pos: V3(0, 0, 1.5), radius: 0.45, height: 1.8, alive: true, hp: 40, max: 40, stats: C.stats(), invuln: 0, staggerT: 0, target: player,
    facingYaw() { return Math.PI; }, setHp(v) { this.hp = v; }, applyKnock: noop, stagger: noop };
  G.game = { weapons: { playerC: player, extra: [] }, particles: { burst: noop }, audio: { play: noop }, cameraShake: noop, scene: { add: noop, remove: noop }, world: { lineClear: () => true, isSolid: () => false }, time: 0 };
  const env = { player: () => player, weaponId: () => 101, weaponDamage: () => 3, hasShield: () => false, staggered: () => false, attackingActive: () => false };
  const b = new R.Binding(env, D.Normal); b.setDifficulty('normal'); b.bind();
  let got = null; b.onBlocked = (saved, taken) => { got = [saved, taken]; };
  b.R.Controller.Press(0, b.playerView, b.R.Sharpness); b.clock = 0.6;
  const res = C.damage(player, { id: C.newId(), amount: 20, type: 'physical', source: foe, from: { x: 0, y: 0, z: 1.5 }, kind: 'melee' });
  b.unbind();
  assert.ok(got, 'onBlocked called'); near(got[0] + got[1], 20); near(got[1], 20 * 0.55);
  assert.ok(player.hp > 100 - 20 + 1e-6, 'took less than the full hit (hp ' + player.hp + ')');
});
console.log('\n' + passed + ' passed, ' + failed + ' failed');
