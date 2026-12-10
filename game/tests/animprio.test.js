// Animation priority tests (no browser): node tests/animprio.test.js
// [D 09/12] G.AnimPriority (combat-core.js): which pose owns the body when several systems call setPose in one frame.
// The body below behaves like characters.js / humanrig.js: setPose asks AnimPriority.allow, update() calls AnimPriority.tick.
// Frame order mirrors game.js: player.update (dodge pose, then char.update) -> weapons.control (stagger, parry, melee, bow...).
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
global.window = global;
const _warn = console.warn; console.warn = () => { };
global.THREE = require(path.join(__dirname, '..', '..', 'three.min.js'));
console.warn = _warn;
const run = f => vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), { filename: f });
run('util.js'); run('combat-core.js');
const G = global.G, AP = G.AnimPriority;
let passed = 0, failed = 0;
const test = (name, fn) => { try { AP.on = true; fn(); passed++; console.log('  ✔', name); } catch (e) { failed++; console.error('  ✘', name, '\n   ', e.message); process.exitCode = 1; } };
const eq = (a, b, msg) => assert.strictEqual(a, b, msg);

function Body() {
  return {
    pose: null,
    setPose(name, k) { if (G.AnimPriority && !G.AnimPriority.allow(this, name, k)) return false; this.pose = { name, k }; return true; },
    update() { G.AnimPriority.tick(this); }
  };
}

test('stagger set first in a frame is not hidden by a parry pose set after it', () => {
  const b = Body(); b.update();
  b.setPose('stagger', 0.2);
  eq(b.setPose('parry_normal', 0.1), false);
  eq(b.pose.name, 'stagger');
});

test('a swing cannot hide the impact half of a perfect parry', () => {
  const b = Body(); b.update();
  b.setPose('parry_perfect', 0.1);
  eq(b.setPose('slashR', 0.05), false);
  eq(b.pose.name, 'parry_perfect');
});

test('riposte: once the parry passes its cancel point a swing takes over (no stiff stand after parry)', () => {
  const b = Body(); b.update();
  b.setPose('parry_perfect', 0.4);
  eq(b.setPose('slashR', 0.05), true);
  eq(b.pose.name, 'slashR');
});

test('a swing started after pressing C replaces the parry prepare pose', () => {
  const b = Body(); b.update();
  b.setPose('parry', 0.3);
  eq(b.setPose('slashL', 0.0), true);
  eq(b.pose.name, 'slashL');
});

test('a pose whose source stopped calling (stale) gives way to anything', () => {
  const b = Body(); b.update();
  b.setPose('stagger', 0.9);
  b.update();                                  // next frame: stagger not refreshed
  eq(b.setPose('sharpen', 0.5), true);
  eq(b.pose.name, 'sharpen');
});

test('dodge (next frame) cuts a normal parry; finisher beats dodge', () => {
  const b = Body(); b.update();
  b.setPose('parry_normal', 0.2);
  // next frame: player.update sets the dodge pose before char.update
  eq(b.setPose('dodgeL', 0.0), true);
  b.update();
  eq(b.pose.name, 'dodgeL');
  b.setPose('finisher', 0.1);
  eq(b.setPose('dodgeR', 0.0), false);
  eq(b.pose.name, 'finisher');
});

test('late dodge recovery can be cut by a swing', () => {
  const b = Body(); b.update();
  b.setPose('dodgeB', 0.8);
  eq(b.setPose('overhead', 0.0), true);
});

test('the same pose always updates its own progress', () => {
  const b = Body(); b.update();
  b.setPose('stagger', 0.1);
  eq(b.setPose('stagger', 0.3), true);
  eq(b.pose.k, 0.3);
});

test('locomotion / sharpen / guard never override a live stagger', () => {
  const b = Body(); b.update();
  b.setPose('stagger', 0.5);
  for (const n of ['idle', 'walk', 'run', 'sharpen', 'guard', 'bowDraw']) eq(b.setPose(n, 0.5), false, n);
  eq(b.pose.name, 'stagger');
});

test('unknown pose names count as an action (40): above bow, below parry result', () => {
  eq(AP.eff('someNewSwing', 0.5), 40);
  const b = Body(); b.update();
  b.setPose('bowDraw', 0.5);
  eq(b.setPose('someNewSwing', 0.1), true);
});

test('?oldanimprio (on = false): last caller wins as before', () => {
  AP.on = false;
  const b = Body(); b.update();
  b.setPose('stagger', 0.2);
  eq(b.setPose('sharpen', 0.5), true);
  eq(b.pose.name, 'sharpen');
});

test('a full parry → riposte sequence over frames never shows the swing during the impact', () => {
  const b = Body(); const shown = [];
  const dur = 0.47, dt = 1 / 60; let t = 0, swingStarted = false;
  for (let f = 0; f < 40; f++) {
    b.update(); t += dt;
    const k = Math.min(1, t / dur);
    if (k < 1) b.setPose('parry_perfect', k);   // parry.js control
    if (f >= 3) { swingStarted = true; b.setPose('slashR', (f - 3) / 30); }   // the player clicks during the parry
    shown.push([k, b.pose.name]);
  }
  assert(swingStarted);
  for (const [k, n] of shown) if (k < 0.35) eq(n, 'parry_perfect', 'impact k=' + k.toFixed(2));
  assert(shown.some(([k, n]) => n === 'slashR' && k < 1), 'the swing takes over before the parry pose ends');
});

test('browser bug: after the riposte swing ends, the cut parry pose does not come back', () => {
  const b = Body(); b.update();
  b.setPose('parry_perfect', 0.4); b.setPose('slashR', 0.0);          // swing cuts the parry tail
  for (let i = 1; i <= 5; i++) { b.update(); b.setPose('parry_perfect', 0.4 + i * 0.02); b.setPose('slashR', i * 0.1); }
  eq(b.pose.name, 'slashR');
  b.update();                                                           // swing over, parry.js still plays its pose
  eq(b.setPose('parry_perfect', 0.55), false);
  eq(b.setPose('parry_perfect', 0.6), false);
  eq(b.pose.name, 'slashR');
});

test('a new parry after a cut one starts normally', () => {
  const b = Body(); b.update();
  b.setPose('parry_normal', 0.5); b.setPose('dodgeL', 0.0);
  b.update(); eq(b.setPose('parry_normal', 0.6), false);
  b.update(); eq(b.setPose('parry_normal', 0.02), true);              // a fresh parry starts from 0
  eq(b.pose.name, 'parry_normal');
});

test('non-final poses (bow draw) come back after a stagger ends', () => {
  const b = Body(); b.update();
  b.setPose('bowDraw', 0.3); b.setPose('stagger', 0.1);
  b.update(); b.setPose('bowDraw', 0.35);                               // stagger stale now
  eq(b.pose.name, 'bowDraw');
});

console.log(`\nanimprio: ${passed} passed, ${failed} failed`);
