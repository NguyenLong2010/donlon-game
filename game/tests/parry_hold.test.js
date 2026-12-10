// Hold-C auto parry tests (no browser): node tests/parry_hold.test.js
// [09/12] Binding.holdC = true (G.Parry.control sets it while C is held) turns every parryable hit into a Normal parry.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global;
const _warn = console.warn; console.warn = () => { };
global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
console.warn = _warn;
const run = f => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
run('util.js'); run('combat-core.js'); run('parry.js');
const G = global.G, R = G.ParryRE, { ParryOutcome: O } = R, C = G.Combat, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
C.vfx.text = () => { };
const noop = () => { };
let passed = 0, failed = 0, id = 100;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✔', name); } catch (e) { failed++; console.error('  ✘', name, '\n   ', e.message); process.exitCode = 1; } };
const eq = (a, b, msg) => assert.strictEqual(a, b, msg);

function Boot(diff, shield) {
  const player = { isPlayer: true, team: 'hero', id: 'player', kind: 'player', pos: V3(0, 0, 0), radius: 0.35, height: 1.8, alive: true, hp: 20, max: 20, stats: C.stats({ poise: 22 }), invuln: 0, staggerT: 0,
    facingYaw() { return 0; }, setHp(v) { this.hp = Math.max(0, Math.min(this.max, v)); }, applyKnock: noop, stagger(t) { this.staggerT = t; } };
  const enemy = { id: 'grunt', team: 'enemy', kind: 'grunt', pos: V3(0, 0, 1.5), radius: 0.45, height: 1.8, alive: true, hp: 40, max: 40, stats: C.stats(), invuln: 0, staggerT: 0, target: player,
    facingYaw() { return Math.PI; }, setHp(v) { this.hp = Math.max(0, Math.min(this.max, v)); }, applyKnock: noop, stagger(t) { this.staggerT = t; } };
  G.game = { weapons: { playerC: player, extra: [] }, particles: { burst: noop }, audio: { play: noop }, cameraShake: noop, scene: { add: noop, remove: noop }, world: { lineClear: () => true, isSolid: () => false }, time: 0 };
  const b = new R.Binding({ player: () => player, weaponId: () => 101, weaponDamage: () => 3.5, hasShield: () => !!shield, staggered: () => player.staggerT > 0, attackingActive: () => false }, 0);
  b.setDifficulty(diff || 'veryeasy'); b.bind(); G.Parry = { b };
  return { b, player, enemy };
}
const hit = (enemy, o) => Object.assign({ id: ++id, amount: 8, source: enemy, from: enemy.pos, type: 'physical', poise: 1 }, o || {});
const Unbind = b => { b.unbind(); G.Parry = null; };

console.log('Hold-C auto parry');
test('H1 not holding: hit goes through (unchanged)', () => {
  const { b, player, enemy } = Boot(); const hp = player.hp;
  const r = C.damage(player, hit(enemy)); eq(r.parried, false); assert.ok(player.hp < hp); Unbind(b);
});
test('H2 holding C: every parryable hit becomes NORMAL, 0 damage, several in a row', () => {
  const { b, player, enemy } = Boot(); const hp = player.hp; b.holdC = true;
  for (let i = 0; i < 4; i++) { b.clock += 0.6; player.invuln = 0; const r = C.damage(player, hit(enemy)); eq(r.parried, true, 'hit ' + i); eq(r.parryOutcome, O.Normal); }
  eq(player.hp, hp); Unbind(b);
});
test('H3 tap at the right moment while holding still gives PERFECT', () => {
  const { b, player, enemy } = Boot(); b.holdC = true;
  b.R.Controller.Press(b.clock, b.playerView, b.R.Sharpness); b.clock += 0.05;
  const r = C.damage(player, hit(enemy)); eq(r.parryOutcome, O.Perfect); Unbind(b);
});
test('H4 holding vs red (unparryable) hit: damage goes through, NO whiff lock', () => {
  const { b, player, enemy } = Boot(); const hp = player.hp; b.holdC = true;
  const r = C.damage(player, hit(enemy, { unparryable: true, kind: 'quake' })); eq(r.parried, false); assert.ok(player.hp < hp);
  eq(b.R.Controller.IsWhiffLocked, false); Unbind(b);
});
test('H5 holding vs bomb / fireball projectile: no parry, no whiff lock', () => {
  const { b, player, enemy } = Boot(); b.holdC = true;
  const r = C.damage(player, hit(enemy, { kind: 'bomb', type: 'explosion', proj: { type: 'bomb' } })); eq(r.parried, false); eq(b.R.Controller.IsWhiffLocked, false); Unbind(b);
});
test('H6 holding vs arrow on Rất dễ: deflected (Normal deflect is on there)', () => {
  const { b, player, enemy } = Boot('veryeasy'); b.holdC = true; const pr = { type: 'arrow', life: 1 };
  const r = C.damage(player, hit(enemy, { kind: 'arrow', proj: pr })); eq(r.parried, true); eq(pr.deflected, true); Unbind(b);
});
test('H7 holding vs arrow on Thường: not deflected (Normal cannot deflect there), no whiff lock', () => {
  const { b, player, enemy } = Boot('normal'); b.holdC = true;
  const r = C.damage(player, hit(enemy, { kind: 'arrow', proj: { type: 'arrow' } })); eq(r.parried, false); eq(b.R.Controller.IsWhiffLocked, false); Unbind(b);
});
test('H8 Khó has no Normal window: holding does nothing', () => {
  const { b, player, enemy } = Boot('hard'); b.holdC = true;
  const r = C.damage(player, hit(enemy)); eq(r.parried, false); Unbind(b);
});
test('H9 holding works on every easy level (Dễ, Thường)', () => {
  for (const d of ['easy', 'normal']) { const { b, player, enemy } = Boot(d); b.holdC = true; const r = C.damage(player, hit(enemy)); eq(r.parryOutcome, O.Normal, d); Unbind(b); }
});
console.log(`\n${passed} passed, ${failed} failed`);
