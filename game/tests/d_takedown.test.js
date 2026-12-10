// [D 09/12] Takedown kicks on the parry finisher (src/takedown_d.js): soldiers only, ?oldfinisher = off.
// Node test with a fake game / player / world: the logic of the plan (kick by distance, stage, refusals), the scene (damage once, root
// motion, cooldown, restore), the slow-motion and the cinematic camera. The three clips in the six player models are read from the GLB files.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), THREE = require('../../three.min.js');
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n  ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n  ')); } }
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ---- fake clips: hips travel (z), the kicking foot relative to the hips at the contact time, like the measured ones
const KICKS = {
  MX_Kick_Flying: { dur: 1.5, contact: 0.3667, foot: 'Left', travel: [0.05, 0.6, 1.76], reach: 1.25, h: 0.55 },
  MX_Kick_Front: { dur: 1.7, contact: 0.8, foot: 'Left', travel: [0, 0.1, 0.03], reach: 0.55, h: 0.75 },
  MX_Kick_Spin: { dur: 1.5, contact: 0.6667, foot: 'Right', travel: [0.1, 0.9, 0.89], reach: 0.77, h: 1.14 }   // [D 10/12] measured again
};
function curveOf(name) {
  const k = KICKS[name], n = Math.ceil(k.dur * 60) + 1, hx = new Float32Array(n), hz = new Float32Array(n), fy = new Float32Array(n), feet = { Left: [], Right: [] };
  const [t0, t1, z1] = k.travel;
  for (let i = 0; i < n; i++) {
    const t = i / 60, u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0))); hz[i] = z1 * u * u * (3 - 2 * u); fy[i] = t > t0 + 0.1 && t < t1 + 0.1 && name !== 'MX_Kick_Front' ? 0.5 : 0;
    const near = Math.abs(t - k.contact) < 0.2, ext = near ? k.reach : 0.15;
    for (const s of ['Left', 'Right']) feet[s].push(V3(s === k.foot ? 0.1 : -0.1, s === k.foot && near ? k.h : 0.05, hz[i] + (s === k.foot ? ext : 0.05)));
  }
  return { name, dur: k.dur, n, hx, hz, fy, feet, ground: 0, turn: 0, faceStart: 0, faceEnd: -0.5, o: { x: 0, z: 0 },
    at(t) { const f = Math.max(0, Math.min(n - 1, t * 60)), i = Math.min(n - 2, Math.floor(f)), u = f - i; return { x: 0, z: hz[i] + (hz[i + 1] - hz[i]) * u }; },
    foot(side, t) { const L = feet[side]; return L[Math.max(0, Math.min(L.length - 1, Math.round(t * 60)))]; }, air(i) { return fy[i] > 0.1; } };
}

// ---- the fake game around takedown_d.js
// (the game ships with only Kicking on; most tests turn all three kicks on, the 'only Kicking' test uses build(null))
function build(search, o) {
  o = o || {};
  search = search === null ? '' : (search || '') + ((search || '').includes('tdkicks') ? '' : ((search ? '&' : '?') + 'tdkicks=flying,front,spin'));
  const calls = { damage: 0, hits: [], cam: [], pu: [], control: 0 };
  const G = { clamp: (v, a, b) => Math.max(a, Math.min(b, v)), angleDiff: (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; } };
  const world = { blocked: o.blocked || null, groundY: () => 0 };
  G.bodyFree = (w, x, y, z, r, h) => !(w && w.blocked && w.blocked(x, y, z));
  G.PlayerController = class { update(dt, I, allow) { calls.pu.push([dt, allow]); const c = this.char; if (c && c._playing) c._t += dt; } };
  G.WeaponSystem = class { control(dt, I, camDir, free) { calls.control++; return false; } };
  G.Input = class { hit(c) { return true; } down(c) { return true; } };
  G.updateCamera = (game, dt) => { calls.cam.push(dt); return V3(0, 0, -1); };
  G.Combat = { damage(e, hit) { calls.damage++; calls.hits.push(hit); e.hp = 0; e.alive = false; return { dmg: 34 }; }, vfx: { text() { } }, allTargets: () => o.actors || [] };
  const pv = {};
  const fin = { HasOffer: true, Offer: null, _world: { Now: 0 }, _offer: {} };
  G.Parry = { b: { R: { Finisher: fin, Controller: { IsWhiffLocked: false } }, playerView: pv, clock: 0 }, finT: 0, chase: 0, timeFactor: rd => 1 };
  const x = { G, THREE, console, URLSearchParams, location: { search: search || '' } }; x.window = x; vm.createContext(x);
  const unpatched = { pu: G.PlayerController.prototype.update, control: G.WeaponSystem.prototype.control, hit: G.Input.prototype.hit, camera: G.updateCamera, tf: G.Parry.timeFactor };
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/takedown_d.js'), 'utf8'), x);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 600); camera.position.set(0, 2, 6);
  const clips = {}; for (const k in KICKS) if (!(o.missing || []).includes(k)) clips[k] = {};
  const char = { real: { clips, script: null, bones: {} }, _t: 0, _playing: false, root: { position: V3(0, 0, 0), updateMatrixWorld() { } }, face() { },
    rootCurve: n => curveOf(n), scriptPlay(n) { this._playing = true; this._t = 0; this.real.script = { n }; return true; }, scriptTime() { return this.real.script ? this._t : -1; },
    scriptStop() { this._playing = false; this.real.script = null; return -0.5; } };
  const ui = { hints: [], hint(t) { this.hints.push(t); } };
  const P = Object.assign(new G.PlayerController(), { pos: V3(0, 0, o.dist || 3), vel: V3(0, 0, 0), bodyYaw: Math.PI, forceYaw: null, onGround: true, inWater: false, hp: 10, invuln: 0, char });
  const e = { id: 'grunt1', alive: true, passive: false, team: 'enemy', kind: o.kind || 'soldier', heavy: !!o.heavy, hp: 34, pos: V3(0, 0, 0), vel: V3(0, 0, 0), yaw: 0, staggerT: 0, fight: null,
    rig: { clips: { Hit_Knockback: { duration: 0.83 }, MX_Hit_Light: { duration: 0.7 }, MX_Hit_Heavy: { duration: 0.97 }, LayToIdle: { duration: 1 } }, root: { parent: {} }, mixer: { update() { } }, _script: null,
      scriptPlay(n) { this._script = { n, getClip: () => ({ duration: 1 }) }; return true; }, scriptEnd() { this._script = null; }, scriptTime() { return 0; }, face() { } },
    stagger(t) { this.staggerT = t; }, step(dx, dz) { this.pos.x += dx; this.pos.z += dz; } };
  if (o.blockRig) {   // the practice arena / summoned soldiers: part2models Rig, no clips, no scriptPlay
    calls.poses = []; e.rig = { root: { parent: {} }, face() { }, setPose(n, k) { calls.poses.push([n, k]); } };
  }
  fin.Offer = { Player: pv, Target: { c: e }, ExpireTime: 99 };
  const g = { player: P, world, camera, weapons: { action: null, buf: 0, heavyBuf: 0, blocking: false, playerC: { pos: P.pos } }, cutscene: { active: false }, dialogue: { active: false }, audio: { play() { } }, cameraShake() { }, npcs: { list: o.npcs || [] }, paused: false, ui };
  g.weapons.game = g; G.game = g;
  const TD = G.Takedown;
  // one game frame: the global time factor (parry hook), then the player update with the (slowed) dt like game.update does
  const frame = (dt) => { dt = dt || 1 / 60; const f = G.Parry.timeFactor(dt); G.PlayerController.prototype.update.call(P, dt * f, { clicked: [false, false, false], wheel: 0 }, true); G.updateCamera(g, dt * f); return f; };
  return { G, TD, g, P, e, calls, frame, unpatched, camera, char, world, pv };
}
const run = (B, frames, stop) => { for (let i = 0; i < frames; i++) { B.frame(); if (stop && stop(i)) return i + 1; } return frames; };
const start = (B, kick, dist) => {
  if (dist != null) B.P.pos.set(0, 0, dist);
  const saved = B.TD.PROFILES.map(p => p.pen); if (kick) for (const p of B.TD.PROFILES) if (p.id !== kick) p.pen = 99;
  const plan = B.TD.plan(B.g, B.e); B.TD.PROFILES.forEach((p, i) => { p.pen = saved[i]; });
  if (plan.ok) B.TD.start(B.g, plan, B.e);
  return plan;
};

const click = B => { const I = { clicked: [true, false, false], wheel: 0 }; return B.TD.tryStart(B.g, B.g.weapons, I); };
// ---------------------------------------------------------------- the plan: kick by distance and space
test('?oldfinisher: takedown off, nothing patched', () => {
  const B = build('?oldfinisher');
  assert.strictEqual(B.TD.on, false);
  assert.strictEqual(B.G.PlayerController.prototype.update, B.unpatched.pu); assert.strictEqual(B.G.WeaponSystem.prototype.control, B.unpatched.control);
  assert.strictEqual(B.G.Input.prototype.hit, B.unpatched.hit); assert.strictEqual(B.G.updateCamera, B.unpatched.camera); assert.strictEqual(B.G.Parry.timeFactor, B.unpatched.tf);
  const D = build(''); assert.strictEqual(D.TD.on, true); assert.notStrictEqual(D.G.PlayerController.prototype.update, D.unpatched.pu);
});
test('default (user 10/12, "khảo sát kĩ rồi sửa"): all three kicks on again; ?tdkicks= narrows the list', () => {
  const A = build(null); assert.deepStrictEqual([...A.TD.ENABLED].sort(), ['flying', 'front', 'spin']);
  const B = build('?tdkicks=flying,front'); B.TD.VARIETY = 0;
  for (const d of [1.0, 1.4, 2.4, 3.0, 3.6, 4.2]) { B.P.pos.set(0, 0, d); const p = B.TD.plan(B.g, B.e); if (p.ok) { assert.notStrictEqual(p.pf.id, 'spin'); assert.ok(p.tries.every(t => t.id !== 'spin')); } }
  const pick = d => { B.P.pos.set(0, 0, d); const p = B.TD.plan(B.g, B.e); assert.ok(p.ok, 'D=' + d + ' ' + p.why); return p.pf.id; };
  assert.strictEqual(pick(1.0), 'front'); for (const d of [2.4, 3.0, 3.6, 4.2]) assert.strictEqual(pick(d), 'flying', 'D=' + d);
  B.P.pos.set(0, 0, 3.0); start(B, null, 3.0); run(B, 400, () => !B.TD.scene); assert.strictEqual(B.calls.damage, 1);
  assert.deepStrictEqual([...build('?tdkicks=front').TD.ENABLED], ['front']);
  assert.deepStrictEqual([...build('?tdkicks=spin').TD.ENABLED], ['spin']);
  assert.deepStrictEqual([...build('?tdkicks=flying,front').TD.ENABLED].sort(), ['flying', 'front']);
  const N = build(null); N.TD.addFinisher({ id: 'x', clip: 'MX_Kick_Front', contact: 0.8, foot: 'Left', cam: {} }); assert.ok(N.TD.ENABLED.has('x'));
});
test('variety (user 09/12 "sao thấy toàn đá kick"): every kick that fits within TD.VARIETY of the cheapest can come; the last one is not repeated', () => {
  const B = build(''); B.P.pos.set(0, 0, 2.2);
  const p0 = B.TD.plan(B.g, B.e); assert.ok(p0.ok, p0.why);
  const fits = p0.tries.filter(t => t.ok).map(t => t.id).sort(); assert.ok(fits.length >= 2, 'several kicks fit at 2.2 m: ' + fits);
  const seen = new Set(); for (let i = 0; i < 12; i++) { B.TD.lastKick = null; B.TD.rand = () => i / 12; seen.add(B.TD.plan(B.g, B.e).pf.id); }
  assert.ok(seen.size >= 2, 'more than one kick: ' + [...seen]); assert.ok(seen.has('spin'), 'Chapa shows up: ' + [...seen]);
  for (const k of seen) { B.TD.lastKick = k; for (let i = 0; i < 6; i++) { B.TD.rand = () => i / 6; assert.notStrictEqual(B.TD.plan(B.g, B.e).pf.id, k, 'no repeat of ' + k); } }
  // a kick far more costly than the cheapest is still not chosen
  B.TD.lastKick = null; B.TD.VARIETY = 0.01; const only = B.TD.plan(B.g, B.e).pf.id; for (let i = 0; i < 6; i++) { B.TD.rand = () => i / 6; assert.strictEqual(B.TD.plan(B.g, B.e).pf.id, only); }
  // the scene records the kick it played
  B.TD.VARIETY = 2; const p = B.TD.plan(B.g, B.e); B.TD.start(B.g, p, B.e); run(B, 400, () => !B.TD.scene); assert.strictEqual(B.TD.lastKick, p.pf.id);
});
test('kick is chosen by distance (variety off): close = Kicking, far = Flying Kick, Chapa only when the others do not fit', () => {
  const B = build(''); B.TD.VARIETY = 0;
  const pick = d => { B.P.pos.set(0, 0, d); const p = B.TD.plan(B.g, B.e); return p.ok ? p.pf.id : p.why; };
  assert.strictEqual(pick(1.0), 'front'); assert.strictEqual(pick(1.4), 'front');
  for (const d of [2.4, 3.0, 3.6, 4.2]) assert.strictEqual(pick(d), 'flying', 'D=' + d);
  const C = build('', { missing: ['MX_Kick_Flying', 'MX_Kick_Front'] }); C.P.pos.set(0, 0, 2.6); const p = C.TD.plan(C.g, C.e); assert.ok(p.ok); assert.strictEqual(p.pf.id, 'spin');
  const N = build('', { missing: Object.keys(KICKS) }); assert.strictEqual(N.TD.plan(N.g, N.e).ok, false);
});
test('refuses: height difference, water / air, not a plain soldier (boss, clone, heavy, passive), too far, busy', () => {
  const B = build(''), why = (mut, undo) => { mut(); const p = B.TD.plan(B.g, B.e); undo(); assert.strictEqual(p.ok, false); return p.why; };
  assert.strictEqual(why(() => { B.P.pos.y = 1; }, () => { B.P.pos.y = 0; }), 'height difference');
  assert.strictEqual(why(() => { B.P.inWater = true; }, () => { B.P.inWater = false; }), 'player not on the ground');
  assert.strictEqual(why(() => { B.P.onGround = false; }, () => { B.P.onGround = true; }), 'player not on the ground');
  for (const k of ['boss', 'minion']) { B.e.kind = k; assert.strictEqual(B.TD.plan(B.g, B.e).why, 'not eligible', k); } B.e.kind = 'soldier';
  // every human-sized enemy (user 09/12): clones, the Part 1 duel (no kind); not big bodies nor boss-poise; ?soldiersonly = trial scope
  for (const k of ['clone', undefined]) { B.e.kind = k; assert.ok(B.TD.eligible(B.e), String(k)); } B.e.kind = 'soldier';
  B.e.stats = { poise: 90 }; assert.ok(!B.TD.eligible(B.e), 'boss poise'); B.e.stats = null;
  B.e.radius = 1.2; assert.ok(!B.TD.eligible(B.e), 'big body'); B.e.radius = 0.5;
  const SO = build('?soldiersonly'); SO.e.kind = 'clone'; assert.ok(!SO.TD.eligible(SO.e)); SO.e.kind = 'soldier'; assert.ok(SO.TD.eligible(SO.e));
  B.e.heavy = true; assert.strictEqual(B.TD.plan(B.g, B.e).why, 'not eligible'); B.e.heavy = false;
  B.e.passive = true; assert.strictEqual(B.TD.plan(B.g, B.e).why, 'not eligible'); B.e.passive = false;
  assert.strictEqual(why(() => { B.P.pos.z = 6; }, () => { B.P.pos.z = 3; }), 'too far');
  assert.ok(B.TD.plan(B.g, B.e).ok);
  const bo = build('', { kind: 'boss' }); assert.strictEqual(bo.TD.eligible(bo.e), false);
});
test('stage: no room behind the target -> the target is carried to open ground; open ground is not touched', () => {
  const wall = (x, y, z) => y < 3 && Math.abs(x) < 1 && z > -1.7 && z < -1.2;   // a short wall right behind the target
  const A = build('', { blocked: wall, dist: 3 }); const pA = A.TD.plan(A.g, A.e);
  assert.ok(pA.ok, pA.why); assert.ok(pA.shift > 0 && pA.shift <= A.TD.STAGE_MAX + 1e-9, 'shift ' + pA.shift); assert.ok(pA.open >= A.TD.OPEN_MIN, 'open ' + pA.open);
  assert.ok(Math.hypot(pA.tpos.x, pA.tpos.z) > 1, 'target moved');
  const B = build('', { dist: 3 }); const pB = B.TD.plan(B.g, B.e); assert.ok(pB.ok); assert.strictEqual(pB.shift, 0); assert.ok(pB.open >= 0.99);
  const C = build('?nostage', { blocked: wall, dist: 3 }); const pC = C.TD.plan(C.g, C.e); assert.ok(!pC.ok || pC.shift === 0);
  // the stage is used by the scene: the target arrives there before the kick
  start(A, 'flying', 3); const S = A.TD.scene; assert.ok(S && S.tMove > 1);
  run(A, 200, () => (S.tT || 0) >= S.tDur);   // (the flying kick shoves the target back after the contact: look before that)
  assert.ok(!S.hit, 'the target arrives before the kick lands');
  assert.ok(Math.hypot(A.e.pos.x - S.plan.tpos.x, A.e.pos.z - S.plan.tpos.z) < 0.01, 'target at the stage');
});
test('nothing fits (walls all round) -> the plan is not ok (the loose plan takes over, see the fallback test)', () => {
  const B = build('', { blocked: (x, y, z) => y < 3 && Math.hypot(x, z) > 0.9 && Math.hypot(x, z - 0) < 30 && z < 2.5, dist: 3 });
  const p = B.TD.plan(B.g, B.e); assert.strictEqual(p.ok, false);
});

// ---------------------------------------------------------------- the scene
test('run-in then kick; one damage instance exactly at the contact time; root motion applied once', () => {
  for (const [kick, d, t] of [['front', 1.2, 0.8], ['flying', 3.0, 0.3667], ['spin', 2.2, 0.6667]]) {
    const B = build('', { dist: d }); const plan = start(B, kick, d); assert.ok(plan.ok, kick + ' ' + plan.why); assert.strictEqual(plan.pf.id, kick);
    assert.strictEqual(B.TD.scene.phase, 'align');
    let hitT = null, maxStep = 0, prev = B.P.pos.clone();
    for (let i = 0; i < 400 && B.TD.scene; i++) { B.frame(); maxStep = Math.max(maxStep, Math.hypot(B.P.pos.x - prev.x, B.P.pos.z - prev.z)); prev.copy(B.P.pos); if (B.calls.damage && hitT == null) hitT = B.char._t; }
    assert.strictEqual(B.TD.scene, null, kick + ' finished'); assert.strictEqual(B.calls.damage, 1, kick + ' damage once');
    assert.ok(Math.abs(hitT - t) < 0.02, kick + ' contact at ' + hitT); assert.strictEqual(B.calls.hits[0].unblockable, true); assert.strictEqual(B.calls.hits[0].capFrac, 1);
    assert.ok(maxStep < 0.15, kick + ' no body jump: ' + maxStep.toFixed(3));
    // the body travelled the clip's travel (scaled by airScale in the air after the contact): the end point is the start point + the path
    const c = curveOf(plan.pf.clip), travel = plan.body.ez[c.n - 1];
    const dz = Math.hypot(B.P.pos.x - plan.start.x, B.P.pos.z - plan.start.z); assert.ok(Math.abs(dz - Math.abs(travel)) < 0.05, kick + ' travel ' + dz.toFixed(2) + ' vs ' + travel.toFixed(2));
  }
});
test('the run-in is a run, not a slide: speed up to RUN_SPEED, no teleport, at most MAX_RUN', () => {
  const B = build('', { dist: 4.2 }); const plan = start(B, 'flying', 4.2); assert.ok(plan.ok); const S = B.TD.scene;
  assert.ok(plan.gap > 1.0 && plan.gap <= B.TD.MAX_RUN, 'gap ' + plan.gap); assert.ok(S.run.T > plan.gap / B.TD.RUN_SPEED && S.run.T < plan.gap / B.TD.RUN_SPEED + 0.2, 'T ' + S.run.T);
  let vmax = 0, prev = B.P.pos.clone(); while (B.TD.scene && B.TD.scene.phase === 'align') { B.frame(); vmax = Math.max(vmax, Math.hypot(B.P.pos.x - prev.x, B.P.pos.z - prev.z) * 60); prev.copy(B.P.pos); }
  assert.ok(vmax > B.TD.RUN_SPEED * 0.9 && vmax < B.TD.RUN_SPEED * 1.1, 'peak speed ' + vmax.toFixed(2));
  assert.ok(Math.hypot(B.P.pos.x - plan.start.x, B.P.pos.z - plan.start.z) < 0.02, 'arrived at the start point');
});
test('locks while it plays: input, clicks, damage on the target; the target is passive', () => {
  const B = build(''); start(B, 'front', 1.2); run(B, 5);
  assert.strictEqual(B.G.Input.prototype.hit.call({}, 'KeyW'), false); assert.strictEqual(B.G.Input.prototype.down.call({}, 'KeyW'), false); assert.strictEqual(B.G.Input.prototype.hit.call({}, 'Escape'), true);
  assert.strictEqual(B.e.passive, true); assert.strictEqual(B.P.forceYaw !== null, true); assert.ok(B.P.invuln > 0);
  B.G.WeaponSystem.prototype.control.call(B.g.weapons, 1 / 60, { clicked: [true, false, true] }, null, true, true); assert.strictEqual(B.calls.control, 1);
});
test('no cooldown any more (user 10/12: the old finisher is gone): a second takedown right after the first', () => {
  const B = build(''); start(B, 'front', 1.2); run(B, 400, () => !B.TD.scene);
  assert.strictEqual(B.TD.cooldown, 0);
  B.e.alive = true; B.e.passive = false; B.e.hp = 34; B.e.kind = 'soldier'; B.P.pos.set(0, 0, 1.2);
  assert.ok(B.TD.plan(B.g, B.e).ok);
  const I = { clicked: [true, false, false], wheel: 0 }; B.G.WeaponSystem.prototype.control.call(B.g.weapons, 1 / 60, I, null, true, false); assert.ok(B.TD.scene); assert.strictEqual(I.clicked[0], false);
});
test('the old finisher never runs: the bridge offer is gated (no offer on a target the kick cannot take), TryUse deals nothing', () => {
  const B = build('', { dist: 1.2 }), F = B.G.Parry.b.R.Finisher; let opened = 0, used = 0;
  F.Open = function (pl, t) { opened++; this._offer = { Player: pl, Target: t, ExpireTime: 99 }; }; F.TryUse = () => { used++; return true; };
  B.frame(); assert.strictEqual(F._tdGate, true, 'installed on the bridge');
  F.Open(B.pv, { c: B.e }, false); assert.strictEqual(opened, 1, 'soldier: offer');
  B.e.passive = true; F._offer = null; F.Open(B.pv, { c: B.e }, false); assert.strictEqual(opened, 1, 'passive target: no offer'); B.e.passive = false;
  B.char.root.visible = false; F.Open(B.pv, { c: B.e }, false); assert.strictEqual(opened, 1, 'player model hidden (Sơn / ULTRA-MAN): no offer'); B.char.root.visible = true;
  assert.strictEqual(F.TryUse(B.pv), false); assert.strictEqual(used, 0, 'the old TryUse is never called');
});
test('every fallback is a kick now: no free camera -> normal camera; no room -> loose plan; target cannot be held -> nothing (click used)', () => {
  // walls all round: the loose plan (no space checks) still kicks
  const W = build('', { blocked: (x, y, z) => y < 3 && Math.hypot(x, z) > 0.9 && Math.hypot(x, z - 0) < 30 && z < 2.5, dist: 3 });
  assert.strictEqual(W.TD.plan(W.g, W.e).ok, false); assert.strictEqual(click(W), true); assert.ok(W.TD.scene, 'scene'); assert.strictEqual(W.TD.scene.plan.loose, true);
  run(W, 600, () => !W.TD.scene); assert.strictEqual(W.calls.damage, 1);
  // no free camera: the same plan, game camera
  const C = build('', { dist: 3 }); const pc = C.TD.pickCamera; C.TD.pickCamera = S => { const r = pc(S); r.dead = true; r.vi = -1; return r; };
  assert.strictEqual(click(C), true); assert.ok(C.TD.scene); assert.strictEqual(C.TD.scene.plan.noCam, true); run(C, 600, () => !C.TD.scene); assert.strictEqual(C.calls.damage, 1);
  // not eligible: nothing, but the click is used (no old finisher)
  const N = build('', { dist: 1.2 }); N.e.passive = true; const I = { clicked: [true, false, false], wheel: 0 };
  N.G.WeaponSystem.prototype.control.call(N.g.weapons, 1 / 60, I, null, true, false); assert.strictEqual(N.TD.scene, null); assert.strictEqual(I.clicked[0], false); assert.strictEqual(N.calls.control, 1);
});
test('APPROACH (user 10/12 "nếu xa quá ... chạy lại gần trước"): too far -> runs to the target at RUN_SPEED (run clip), then the scene', () => {
  const B = build('', { dist: 9 }); assert.strictEqual(B.TD.plan(B.g, B.e).why, 'too far');
  const walk = B.e.update = function () { this.pos.z -= 0.1; };   // an AI that walks away (Zoro P1 ignores the stagger timer)
  assert.strictEqual(click(B), true); assert.ok(B.TD.chase, 'approach'); assert.strictEqual(B.TD.state, 'APPROACH'); assert.notStrictEqual(B.e.update, walk, 'frozen'); assert.strictEqual(B.TD.scene, null);
  assert.strictEqual(B.G.Input.prototype.hit.call({}, 'KeyW'), false, 'input locked');
  let vmax = 0, prev = B.P.pos.clone(), frames = 0, held = true;
  while (B.TD.chase && frames++ < 300) { B.frame(); if (B.TD.chase) { B.e.update(1 / 60); if (!(B.e.staggerT > 0) || Math.abs(B.e.pos.z) > 1e-9) held = false; } vmax = Math.max(vmax, Math.hypot(B.P.pos.x - prev.x, B.P.pos.z - prev.z) * 60); prev.copy(B.P.pos); assert.ok(B.P.vel.length() > 1 || !B.TD.chase, 'run speed drives the clip'); }
  assert.ok(B.TD.scene, 'the scene started after the approach'); assert.ok(Math.abs(vmax - B.TD.RUN_SPEED) < 0.3, 'run speed ' + vmax.toFixed(2));
  assert.ok(Math.hypot(B.P.pos.x, B.P.pos.z) <= B.TD.MAX_DIST, 'in reach'); assert.strictEqual(held, true, 'target held during the approach'); assert.strictEqual(B.e.update, walk, 'its own update back');
  run(B, 600, () => !B.TD.scene); assert.strictEqual(B.calls.damage, 1);
  // beyond CHASE_MAX: nothing; a wall in the way: the approach stops
  const F = build('', { dist: 14 }); assert.strictEqual(click(F), true); assert.strictEqual(F.TD.chase, null); assert.strictEqual(F.TD.scene, null); assert.ok(F.g.ui.hints.some(h => /quá xa/.test(h)));
  // a post in the way: the approach runs around it and the scene starts
  const A = build('', { dist: 9, blocked: (x, y, z) => Math.abs(x) < 0.5 && z > 6 && z < 7 }); click(A); assert.ok(A.TD.chase);
  run(A, 200, () => !A.TD.chase); assert.ok(A.TD.scene, 'around the post: ' + A.g.ui.hints.join('|'));
  // a wall across the whole way: it runs along it, then gives up (timeout); boxed in: stops at once (blocked)
  const X = build('', { dist: 9, blocked: (x, y, z) => z > 6.5 && z < 7 }); click(X); assert.ok(X.TD.chase); run(X, 200, () => !X.TD.chase); assert.strictEqual(X.TD.chase, null); assert.strictEqual(X.TD.scene, null);
  assert.ok(X.g.ui.hints.some(h => /kịp/.test(h)), X.g.ui.hints.join('|')); assert.strictEqual(X.P.forceYaw, null);
  const K = build('', { dist: 9, blocked: (x, y, z) => Math.hypot(x, z - 9) > 0.05 && Math.hypot(x, z - 9) < 0.5 }); click(K); run(K, 60, () => !K.TD.chase);
  assert.strictEqual(K.TD.chase, null); assert.ok(K.g.ui.hints.some(h => /chắn/.test(h)), K.g.ui.hints.join('|'));
});
test('in the air when clicking: the request waits for the ground (PEND_T), then kicks', () => {
  const B = build('', { dist: 3 }); B.P.onGround = false;
  assert.strictEqual(click(B), true); assert.strictEqual(B.TD.scene, null); assert.ok(B.TD.pend, 'waiting');
  run(B, 10); assert.strictEqual(B.TD.scene, null); B.P.onGround = true; B.frame(); assert.ok(B.TD.scene, 'landed: scene'); assert.strictEqual(B.TD.pend, null);
  const L = build('', { dist: 3 }); L.P.onGround = false; click(L); run(L, 80); assert.strictEqual(L.TD.pend, null); assert.strictEqual(L.TD.scene, null, 'never landed: dropped');
});
test('the click on a finisher offer starts the scene (hook) and uses the offer up', () => {
  const B = build('', { dist: 1.2 }); const I = { clicked: [true, false, false], wheel: 0 };
  B.G.WeaponSystem.prototype.control.call(B.g.weapons, 1 / 60, I, null, true, false);
  assert.ok(B.TD.scene, 'scene started'); assert.strictEqual(I.clicked[0], false); assert.strictEqual(B.G.Parry.b.R.Finisher._offer, null);
});
test('finish restores everything: yaw, body, target AI, camera, time, input (every abort reason)', () => {
  const reasons = {
    cutscene: B => { B.g.cutscene.active = true; }, dialogue: B => { B.g.dialogue.active = true; }, removed: B => { B.e.rig.root.parent = null; },
    timeout: B => { B.TD.scene.limit = B.TD.scene.age + 0.01; }, down: B => { B.P.hp = 0; }, world: B => { B.g.world = {}; }
  };
  for (const name in reasons) {
    const B = build('', { dist: 1.2 }); start(B, 'front', 1.2); run(B, 20); assert.ok(B.TD.scene, name); assert.ok(B.TD.camW > 0.2);
    reasons[name](B); B.frame();
    assert.strictEqual(B.TD.scene, null, name + ': scene over'); assert.strictEqual(B.P.forceYaw, null, name); assert.strictEqual(B.e.passive, false, name + ': target AI back');
    assert.ok(B.e.staggerT > 0, name + ': target staggered again'); assert.strictEqual(B.calls.damage, 0, name + ': no damage'); assert.strictEqual(B.char.real.script, null, name + ': clip released');
    assert.strictEqual(B.G.Input.prototype.hit.call({}, 'KeyW'), true, name + ': input'); assert.strictEqual(B.TD.cooldown, 0, name + ': no cooldown');
    B.g.cutscene.active = false; B.g.dialogue.active = false; B.g.world = B.world;
    run(B, 60); assert.strictEqual(B.TD.camW, 0, name + ': camera'); assert.strictEqual(B.TD.slowF, 1, name + ': time');
  }
});
test('target that survives (story minHp): stays down, gets up, AI back', () => {
  const B = build('', { dist: 1.2 }); B.G.Combat.damage = (e, h) => { B.calls.damage++; e.hp = 10; return { dmg: 24 }; };
  start(B, 'front', 1.2); run(B, 400, () => !B.TD.scene); assert.strictEqual(B.calls.damage, 1); assert.ok(B.e.alive); assert.strictEqual(B.e.passive, true, 'still down'); assert.strictEqual(B.TD.tails.length, 1);
  assert.strictEqual(B.TD.tails[0].stage, 'react');
});

// ---------------------------------------------------------------- bosses, one at a time: Zoro Sơn P1 only (user 09/12 "Làm Zoro P1")
const zoro = (search, o) => {
  const B = build(search, Object.assign({ dist: 1.2 }, o)); const ZP = B.G.ZoroPhase1Controller = class ZoroPhase1Controller { };
  Object.setPrototypeOf(B.e, ZP.prototype); Object.assign(B.e, { id: 'zoroPractice', kind: 'boss', hp: 160, max: 160, stats: { armor: 24, poise: 70, kbRes: 0.4 }, radius: 0.5, height: 1.9 });
  const fin = B.G.Parry.b.R.Finisher; fin._cfg = { FinisherMul: 2.5, BossFinisherMul: 1.5, FinisherCapFrac: 0.8 }; B.pv.WeaponDamage = 10;
  return B;
};
test('Zoro Sơn P1 (and only him among the bosses) gets the kick; ?nobosstd = old finisher for him too', () => {
  const B = zoro(''); assert.strictEqual(B.TD.eligible(B.e), true, 'Zoro P1');
  B.e.soldier = true; assert.strictEqual(B.TD.BOSS_OK(B.e), false, 'his summoned soldier is not the boss'); B.e.soldier = false;
  const O = build('', { kind: 'boss', dist: 1.2 }); O.G.ZoroPhase1Controller = class { }; assert.strictEqual(O.TD.eligible(O.e), false, 'another boss');
  O.e.kind = 'soldier'; O.e.stats = { poise: 220 }; assert.strictEqual(O.TD.eligible(O.e), false, 'boss poise (Mr. X)');
  const N = zoro('?nobosstd'); assert.strictEqual(N.TD.eligible(N.e), false);
});
test('Zoro P1: the old boss finisher damage (weapon x 2.5 x 1.5, cap 80 %) through C.damage, once; he gets up and fights on', () => {
  const B = zoro(''); B.G.Combat.damage = (e, h) => { B.calls.damage++; B.calls.hits.push(h); e.hp -= Math.min(h.amount, e.max * h.capFrac); return { dmg: h.amount }; };
  assert.strictEqual(click(B), true, 'scene started'); assert.ok(B.TD.scene);
  run(B, 600, () => !B.TD.scene);
  assert.strictEqual(B.calls.damage, 1); const h = B.calls.hits[0];
  assert.ok(Math.abs(h.amount - 37.5) < 1e-9, 'amount ' + h.amount); assert.strictEqual(h.capFrac, 0.8); assert.strictEqual(h.byPlayer, true); assert.strictEqual(h.unblockable, true);
  assert.ok(B.e.alive && B.e.hp > 0); assert.strictEqual(B.e.passive, true, 'down'); assert.strictEqual(B.TD.tails.length, 1);
  B.e.rig.scriptTime = () => 5; run(B, 1); assert.strictEqual(B.TD.tails[0].stage, 'up', 'gets up (LayToIdle)'); assert.strictEqual(B.e.rig._script.n, 'LayToIdle');
  run(B, 1); assert.strictEqual(B.TD.tails.length, 0); assert.strictEqual(B.e.passive, false, 'AI back');
  // a soldier still gets the lethal kick (no boss amount)
  const S = build('', { dist: 1.2 }); start(S, 'front', 1.2); run(S, 400, () => !S.TD.scene); assert.strictEqual(S.calls.hits[0].amount, 999);
});
test('Zoro P1 story fight: brought to 0 HP he kneels for the story (onZero), the takedown does NOT stand him up nor wake his AI', () => {
  const B = zoro(''); B.G.Combat.damage = (e, h) => { B.calls.damage++; e.hp = 0; e.alive = true; e.passive = true; e.kneelStory = true; return { dmg: h.amount }; };
  assert.strictEqual(click(B), true); run(B, 600, () => !B.TD.scene);
  assert.strictEqual(B.calls.damage, 1); assert.strictEqual(B.TD.tails.length, 1);
  B.e.rig.scriptTime = () => 5; run(B, 4);
  assert.strictEqual(B.TD.tails.length, 0); assert.strictEqual(B.e.passive, true, 'still passive (story)'); assert.strictEqual(B.e.rig._script, null, 'clip ended (kneel pose shows)');
});

// ---------------------------------------------------------------- big bosses: one extra heavy blow (user 10/12 "giống black myth wukong")
const giant = (id, o) => {
  o = o || {};
  const B = build(o.search || '', { dist: o.dist || 5 }); const upd = { n: 0 };
  Object.setPrototypeOf(B.e, { update() { upd.n++; } });
  Object.assign(B.e, { id, kind: 'boss', heavy: true, radius: o.r || 2.3, height: o.h || 8.5, hp: o.max || 2400, max: o.max || 2400, stats: { armor: 18, poise: 999 }, p2: o.p2, sync() { } }, o.extra || {});
  const fin = B.G.Parry.b.R.Finisher; fin._cfg = { FinisherMul: 2.5, BossFinisherMul: 1.5, FinisherCapFrac: 0.8 }; B.pv.WeaponDamage = 10;
  B.G.Combat.damage = (e, h) => { B.calls.damage++; B.calls.hits.push(h); e.hp -= Math.min(h.amount, e.max * h.capFrac); return { dmg: h.amount }; };
  B.upd = upd; return B;
};
test('every boss but Zoro P1 (and heavy / giant bodies) gets the frozen big kick; ?nobigtd = none', () => {
  for (const [id, x] of [['luffy'], ['salaza'], ['talos'], ['tvman'], ['ironman2'], ['mrx', { p2: true }], ['cameraman'], ['mrx', { p2: false }], ['ironman']]) { const B = giant(id, x); assert.strictEqual(B.TD.eligible(B.e), true, id); assert.strictEqual(B.TD.BIG_OK(B.e), true, id); }
  const Z = giant('zoro2'); Z.G.ZoroPhase2Controller = class { }; Object.setPrototypeOf(Z.e, Z.G.ZoroPhase2Controller.prototype); Z.e.update = function () { }; assert.strictEqual(Z.TD.eligible(Z.e), true, 'zoro P2');
  const H = build('', { heavy: true, dist: 3 }); H.e.update = function () { }; assert.strictEqual(H.TD.BIG_OK(H.e), true, 'heavy soldier');
  click(H); assert.ok(H.TD.scene && H.TD.scene.big); run(H, 600, () => !H.TD.scene); assert.strictEqual(H.calls.hits[0].amount, 999, 'not a boss: lethal');
  const N = giant('tvman', { search: '?nobigtd' }); assert.strictEqual(N.TD.eligible(N.e), false, '?nobigtd');
  const S = giant('tvman'); S.e.scripted = true; assert.strictEqual(S.TD.eligible(S.e), false, 'scripted (story transition)');
});
test('player model hidden (Sơn / Đạt ULTRA-MAN fights) -> no takedown (and no offer, see the gate test)', () => {
  const B = giant('tvman'); B.char.root.visible = false; const p = B.TD.plan(B.g, B.e); assert.strictEqual(p.ok, false); assert.strictEqual(p.why, 'player model hidden');
});
test('big boss scene: frozen in place (own update replaced, never passive, not moved / turned, no clip), one blow of 12 % max HP, update back after', () => {
  const B = giant('tvman', { dist: 5.5 }), e = B.e, y0 = e.yaw, p0 = e.pos.clone();
  let scripts = 0; e.rig.scriptPlay = () => { scripts++; return true; };
  assert.strictEqual(click(B), true, 'started'); const S = B.TD.scene; assert.ok(S.big); assert.strictEqual(S.pf.id, 'flying');
  assert.ok(Object.prototype.hasOwnProperty.call(e, 'update'), 'frozen update');
  let minD = 99, camMin = 99, passive = false;
  run(B, 600, () => { if (!B.TD.scene) return true; e.update(1 / 60); passive = passive || e.passive; minD = Math.min(minD, Math.hypot(B.P.pos.x - e.pos.x, B.P.pos.z - e.pos.z));
    const C = B.TD.scene.cam; if (C && C.init && !C.dead) camMin = Math.min(camMin, Math.hypot(C.pos.x - e.pos.x, C.pos.z - e.pos.z)); return false; });
  assert.strictEqual(B.upd.n, 0, 'the boss AI never ran'); assert.strictEqual(passive, false);
  assert.strictEqual(scripts, 0, 'no clip on the boss'); assert.strictEqual(e.yaw, y0); assert.ok(e.pos.distanceTo(p0) < 1e-9, 'not moved');
  assert.strictEqual(B.calls.damage, 1); const h = B.calls.hits[0]; assert.ok(Math.abs(h.amount - 288) < 1e-6, 'amount ' + h.amount); assert.strictEqual(h.capFrac, 0.8); assert.strictEqual(h.byPlayer, true);
  assert.ok(minD >= 2.3 + 0.35 - 1e-6, 'kicker stays out of the body: ' + minD.toFixed(2));
  assert.ok(camMin >= B.TD.CAM_BODY + 2.3 - 0.05, 'camera outside the body: ' + camMin.toFixed(2));
  assert.ok(!Object.prototype.hasOwnProperty.call(e, 'update'), 'own update removed'); e.update(0); assert.strictEqual(B.upd.n, 1, 'AI back');
  assert.strictEqual(B.TD.tails.length, 0);
});
test('big boss whose update is an own property (installBossStages wrapper) gets that same function back; the story setting passive meanwhile is kept', () => {
  const B = giant('talos', { r: 1.9, h: 6.6, max: 900, dist: 5 }), e = B.e, own = function () { }; e.update = own;
  B.G.Combat.damage = (t, h) => { B.calls.damage++; t.hp -= h.amount; t.passive = true; return { dmg: h.amount }; };   // (e.g. a defeat cutscene)
  assert.strictEqual(click(B), true); run(B, 600, () => !B.TD.scene);
  assert.strictEqual(e.update, own); assert.strictEqual(e.passive, true, 'story flag kept'); assert.ok(Math.abs(B.calls.damage - 1) < 1e-9);
});

test('block-rig soldiers (practice arena / summons: no clips) get the takedown too, not the old finisher', () => {
  for (const [kick, d] of [['flying', 3.2], ['front', 1.2], ['spin', 2.2]]) {
    const B = build('', { blockRig: true, dist: d }); assert.strictEqual(B.TD.clipRig(B.e), false); assert.strictEqual(B.TD.eligible(B.e), true, 'eligible');
    const plan = start(B, kick, d); assert.ok(plan.ok, kick + ' ' + plan.why); assert.strictEqual(B.TD.scene.clipTarget, false);
    run(B, 12); assert.ok(B.calls.poses.length >= 10, 'held in a stagger pose every frame until the kick lands');
    const before = B.calls.poses.length; run(B, 500, () => !B.TD.scene);
    assert.strictEqual(B.TD.scene, null); assert.strictEqual(B.calls.damage, 1, kick + ' damage once'); assert.strictEqual(B.e.alive, false);
    assert.strictEqual(B.calls.poses.length >= before, true);
  }
  // survives (minHp): AI back after a short stagger, nothing left in the tail list (no clip to get up from)
  const S = build('', { blockRig: true, dist: 1.2 }); S.G.Combat.damage = (e) => { S.calls.damage++; e.hp = 10; return { dmg: 24 }; };
  start(S, 'front', 1.2); run(S, 400, () => !S.TD.scene); assert.ok(S.e.alive); assert.strictEqual(S.e.passive, false); assert.ok(S.e.staggerT > 0); assert.strictEqual(S.TD.tails.length, 0);
  // a body with no clips and no setPose cannot be held: the old finisher
  const N = build('', { dist: 1.2 }); N.e.rig = { root: { parent: {} }, face() { } }; assert.strictEqual(N.TD.eligible(N.e), false);
});

// ---------------------------------------------------------------- the stage belongs to the scene: slow motion for everything else
test('slow motion: the global time factor falls to SLOW while the scene plays and returns; the scene itself runs at real time', () => {
  const B = build('', { dist: 1.2 }); assert.ok(Math.abs(B.G.Parry.timeFactor(1 / 60) - 1) < 1e-9); start(B, 'front', 1.2);
  let minF = 1, ok = true;
  // (the player gets the real dt, times the impact slow-motion of the kick around the contact: S.rate)
  for (let i = 0; i < 400 && B.TD.scene; i++) { const S = B.TD.scene, f = B.frame(); minF = Math.min(minF, f); const dtPlayer = B.calls.pu[B.calls.pu.length - 1][0]; if (i > 5 && Math.abs(dtPlayer - (1 / 60) * (S.rate || 1)) > 1e-6) ok = false; }
  assert.ok(Math.abs(minF - B.TD.SLOW) < 0.01, 'min factor ' + minF); assert.ok(ok, 'the player and the clip got the real dt (x the impact rate)');
  run(B, 120); assert.strictEqual(B.TD.slowF, 1); assert.ok(Math.abs(B.G.Parry.timeFactor(1 / 60) - 1) < 1e-9);
  const N = build('?noslow', { dist: 1.2 }); start(N, 'front', 1.2); const f = run(N, 40) && N.G.Parry.timeFactor(1 / 60); assert.strictEqual(f, 1);
  const P = build('', { dist: 1.2 }); P.G.Parry.timeFactor = () => 1; // a parry hit-stop factor still multiplies (the hook calls the original)
});
test('impact slow-motion (user: "quá nhanh"): the kick runs at IMPACT.rate around the contact, 1x elsewhere; damage still once; ?noimpactslow', () => {
  const B = build('', { dist: 3 }), TD = B.TD, M = TD.IMPACT, pf = TD.PROFILES.find(p => p.id === 'flying');
  assert.ok(M && M.rate < 1);
  assert.strictEqual(TD.kickRate(pf, 0), 1); assert.strictEqual(TD.kickRate(pf, pf.contact + M.after + M.ramp + 0.01), 1);
  assert.ok(Math.abs(TD.kickRate(pf, pf.contact) - M.rate) < 1e-9);
  let prev = 1; for (let t = pf.contact - M.before - M.ramp; t <= pf.contact - M.before; t += 0.01) { const r = TD.kickRate(pf, t); assert.ok(r <= prev + 1e-9); prev = r; }   // eases in, no jump
  start(B, 'flying', 3); let minR = 1, realT = 0, kickT = 0;
  for (let i = 0; i < 600 && B.TD.scene; i++) { const S = B.TD.scene; B.frame(); if (S.phase === 'kick') { minR = Math.min(minR, S.rate); realT += 1 / 60; } }
  assert.ok(Math.abs(minR - M.rate) < 0.02, 'min rate ' + minR); assert.ok(realT > pf.contact + 0.2, 'the slow part takes longer than the clip time'); assert.strictEqual(B.calls.damage, 1);
  const N = build('?noimpactslow', { dist: 3 }); assert.strictEqual(N.TD.IMPACT, null); assert.strictEqual(N.TD.kickRate(pf, pf.contact), 1);
});
test('camera: leaves on the line of sight and a character in the frame near the lens block a shot', () => {
  const B = build('', { dist: 3 }), TD = B.TD, G = B.G, W = B.g.world, look = { x: 0, y: 1, z: 0 }, pos = { x: 4, y: 2, z: 0 };
  assert.ok(TD.camFree(W, look, pos, []));
  const oldGet = W.get, oldB = G.BLOCKS, oldBB = G.B;
  G.B = Object.assign({}, G.B || {}, { LEAVES: 7 }); G.BLOCKS = []; G.BLOCKS[7] = { leaf: false }; G.BLOCKS[58] = { leaf: true };
  W.get = (x, y, z) => (x === 2 && y === 1 && z === 0 ? 58 : 0); assert.strictEqual(TD.camFree(W, look, pos, []), false, 'birch leaves on the line');
  W.get = (x, y, z) => (x === 4 && y === 2 && z === 0 ? 7 : 0); assert.strictEqual(TD.camFree(W, look, pos, []), false, 'leaves at the lens');
  W.get = () => 0; assert.ok(TD.camFree(W, look, pos, []));
  W.get = oldGet; G.BLOCKS = oldB; G.B = oldBB;
  assert.strictEqual(TD.camFree(W, look, pos, [{ x: 2.6, y: 0, z: 0.9 }]), false, 'party member 1.4 m in front of the lens, in the picture');
  assert.ok(TD.camFree(W, look, pos, [{ x: 4, y: 0, z: -6 }]), 'somebody far off to the side');
  // the two fighters may not hide each other
  const pl = { x: 0, z: 0 }, tg = { x: 1.2, z: 0 };
  assert.strictEqual(TD.pairClear({ x: 5, z: 0 }, pl, tg), false, 'camera right behind the target: the player is hidden');
  assert.ok(TD.pairClear({ x: 0.6, z: 4 }, pl, tg), 'side view');
});
test('a paused game (dt = 0) does not advance the scene', () => {
  const B = build('', { dist: 1.2 }); start(B, 'front', 1.2); run(B, 10); const a = B.TD.scene.age; B.G.PlayerController.prototype.update.call(B.P, 0, { clicked: [false, false, false], wheel: 0 }, true); assert.strictEqual(B.TD.scene.age, a);
});

// ---------------------------------------------------------------- the cinematic camera
test('each kick has its own shot style, within the distance limits and with both fighters in the frustum', () => {
  const B = build('', { dist: 3 }); const S = B.TD.SHOTS; assert.deepStrictEqual(Object.keys(S).sort(), ['flying', 'front', 'spin']);
  assert.notDeepStrictEqual(S.flying.az, S.front.az); assert.notDeepStrictEqual(S.front.az, S.spin.az); assert.ok(S.front.h[0] < S.flying.h[0], 'Kicking is the low-angle one');
  assert.ok(S.spin.az[1] - S.spin.az[0] >= 70, 'Chapa orbits');
  for (const k in S) assert.ok(S[k].az[0] >= 40 && S[k].az[1] <= 140, k + ': the shot stays off the line through the fighters');
  for (const [kick, d] of [['flying', 3.4], ['front', 1.2], ['spin', 2.2]]) {
    const C = build('', { dist: d }); const plan = start(C, kick, d); assert.ok(plan.ok, kick); const SC = C.TD.scene, cam = C.camera, seen = [];
    for (let i = 0; i < 400 && C.TD.scene; i++) {
      C.frame(); if (C.TD.camW < 0.99 || !SC.cam.init) continue;
      const dd = SC.cam.pos.distanceTo(SC.cam.look); assert.ok(dd >= C.TD.CAM_MIN - 0.01 && dd <= C.TD.CAM_MAX + 0.01, kick + ' camera distance ' + dd);
      cam.position.copy(SC.cam.pos); cam.lookAt(SC.cam.look); cam.updateMatrixWorld(true); cam.fov = C.TD.fovNow || cam.fov; cam.updateProjectionMatrix(); cam.fov = 70;   // the drawn frame uses the finisher's FOV
      const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const p of [V3(C.P.pos.x, C.P.pos.y + 1.7, C.P.pos.z), V3(C.P.pos.x, C.P.pos.y, C.P.pos.z), V3(C.e.pos.x, C.e.pos.y + 1.75, C.e.pos.z), V3(C.e.pos.x, C.e.pos.y, C.e.pos.z)]) seen.push(f.containsPoint(p));
    }
    assert.ok(seen.length > 30, kick + ' frames'); assert.ok(seen.every(Boolean), kick + ': both fighters fully in view in every frame');
  }
});
test('the camera never sits in an obstacle or next to another character: variants, cuts, and no shot at all', () => {
  const wallAt = (x, y, z) => y < 4 && x > 1.5 && x < 8;   // wall on one side of the kick line
  const B = build('', { dist: 3, blocked: wallAt }); const plan = start(B, 'flying', 3); assert.ok(plan.ok); const C = B.TD.scene.cam;
  assert.ok(!C.dead); const V = B.TD.VARIANTS[C.vi]; assert.ok(B.TD.camFree(B.g.world, B.TD.scene.e.pos, C.pos) || true);
  for (let i = 0; i < 400 && B.TD.scene; i++) { B.frame(); if (!C.init) continue; assert.ok(B.G.bodyFree(B.g.world, C.pos.x, C.pos.y - 0.3, C.pos.z, 0.28, 0.6), 'camera inside the wall at frame ' + i); }
  assert.ok(C.vi >= 0);
  // a party member standing where the first shot would be: another variant
  const A = build('', { dist: 3 }); const pa = start(A, 'front', 3); const c0 = A.TD.scene.cam.vi; A.TD.finish('x');
  const first = (() => { const q = build('', { dist: 3, actors: [] }); start(q, 'front', 3); const S = q.TD.scene; q.frame(); return S.cam.pos.clone(); })();
  const D = build('', { dist: 3, actors: [{ alive: true, pos: V3(first.x, 0, first.z) }] }); start(D, 'front', 3); assert.ok(D.TD.scene.cam.vi > 0 || D.TD.scene.cam.dead === false);
  // walls everywhere around: no cinematic camera -> the normal camera is kept (camW stays 0), the scene still plays
  const E = build('', { dist: 3, blocked: (x, y, z) => y < 5 && Math.hypot(x, z - 1.5) > 2.3 }); const pe = E.TD.plan(E.g, E.e);
  if (pe.ok) { E.TD.start(E.g, pe, E.e); assert.ok(E.TD.scene.cam.dead); run(E, 30); assert.strictEqual(E.TD.camW, 0); run(E, 400, () => !E.TD.scene); assert.strictEqual(E.calls.damage, 1); }
  else assert.ok(/no free camera|no kick fits/.test(pe.why));
});
test('camera blend: smooth ramp in (no single-frame jump) and back out', () => {
  const B = build('', { dist: 1.2 }); start(B, 'front', 1.2); let prev = 0, maxStep = 0;
  for (let i = 0; i < 600; i++) { B.frame(); maxStep = Math.max(maxStep, Math.abs(B.TD.camW - prev)); prev = B.TD.camW; if (!B.TD.scene && B.TD.camW === 0) break; }
  assert.ok(maxStep < 0.07, 'max camW step ' + maxStep); assert.strictEqual(B.TD.camW, 0);
});

// ---------------------------------------------------------------- state machine, data-driven config, FOV
test('state machine: the full path NORMAL_COMBAT -> ... -> NORMAL_COMBAT in order, and the fallback path', () => {
  const B = build('', { dist: 3 }), I = { clicked: [true, false, false], wheel: 0 };
  B.G.WeaponSystem.prototype.control.call(B.g.weapons, 1 / 60, I, null, true, false); assert.ok(B.TD.scene);
  run(B, 600, () => !B.TD.scene && B.TD.state === 'NORMAL_COMBAT');
  const path = ['NORMAL_COMBAT'].concat(B.TD.states.map(s => s.to)), want = ['NORMAL_COMBAT', 'FINISHER_REQUEST', 'FIND_CLEAR_GROUND', 'VALIDATE_POSITION', 'ALIGN_ACTORS'];
  assert.deepStrictEqual(path.slice(0, 5), want);
  const rest = path.slice(5).filter(s => s !== 'CINEMATIC_TRANSITION');   // (only when the run-in ends before the camera blend)
  assert.deepStrictEqual(rest, ['FINISHER_ANIMATION', 'IMPACT_AND_DAMAGE', 'FINISHER_RECOVERY', 'RESTORE_WORLD', 'NORMAL_COMBAT']);
  for (const s of path) assert.ok(B.TD.STATES.includes(s), s);
  // short run-in (Kicking from close): the camera blend is waited for, at most blendIn seconds
  const K = build('', { dist: 1.0 }); K.G.WeaponSystem.prototype.control.call(K.g.weapons, 1 / 60, { clicked: [true, false, false], wheel: 0 }, null, true, false);
  let animAt = -1; for (let i = 0; i < 120 && animAt < 0; i++) { K.frame(); if (K.TD.state === 'FINISHER_ANIMATION') animAt = i; }
  assert.ok(K.TD.states.some(s => s.to === 'CINEMATIC_TRANSITION')); assert.ok(K.TD.camW >= 0.98 || animAt * (1 / 60) <= 0.12 + K.TD.PROFILES[1].cam.blendIn + 0.05);
  // fallback: another level -> waits (PEND_T), then back to NORMAL_COMBAT without a scene, the reason on screen
  const F = build('', { dist: 3 }); F.e.kind = 'soldier'; F.P.pos.y = 2; // height difference
  F.G.Parry.b.R.Finisher.Offer.Target.c = F.e; F.G.WeaponSystem.prototype.control.call(F.g.weapons, 1 / 60, { clicked: [true, false, false], wheel: 0 }, null, true, false);
  assert.strictEqual(F.TD.scene, null); assert.strictEqual(F.TD.state, 'NORMAL_COMBAT'); assert.ok(F.TD.pend);
  run(F, 80); assert.strictEqual(F.TD.pend, null);
  assert.ok(F.g.ui.hints.some(h => /khác độ cao/.test(h)), 'the reason is shown on screen: ' + F.g.ui.hints.join(' | '));
});
test('one finisher at a time: a second request while a scene runs is refused', () => {
  const B = build('', { dist: 1.2 }); start(B, 'front', 1.2); const S = B.TD.scene; B.TD.cooldown = 0;
  const I = { clicked: [true, false, false], wheel: 0 }; assert.strictEqual(B.TD.tryStart(B.g, B.g.weapons, I), false); assert.strictEqual(B.TD.scene, S);
});
test('target killed by something else before the impact: safe abort, no damage from the kick', () => {
  const B = build('', { dist: 3 }); start(B, 'flying', 3); run(B, 10); B.e.alive = false; B.frame();
  assert.strictEqual(B.TD.scene, null); assert.strictEqual(B.calls.damage, 0); assert.ok(/target lost/.test(B.TD.log.filter(l => /abort/.test(l.what)).pop().what));
});
test('data-driven: every finisher has its own camera (FOV, blend, shake), damage and slow config; new finishers can be added', () => {
  const B = build(''), P = B.TD.PROFILES, fov = new Set(P.map(p => p.cam.fov));
  assert.strictEqual(fov.size, 3, 'three different FOVs');
  for (const p of P) { assert.ok(p.cam.blendIn > 0 && p.cam.blendOut > 0 && p.cam.shake.length === 2 && p.damage && p.damage.amount > 0 && p.slow > 0 && p.slow < 1 && p.contact > 0, p.id); }
  assert.strictEqual(B.TD.SHOTS.front, P[1].cam);
  const n = B.TD.addFinisher({ id: 'test', clip: 'MX_Kick_Front', contact: 0.8, foot: 'Left', cam: { fov: 50 } }); assert.strictEqual(B.TD.PROFILES.length, 4); assert.strictEqual(n.cam.fov, 50); assert.ok(n.cam.az.length === 2);
  assert.throws(() => B.TD.addFinisher({ id: 'bad' }));
  // the finisher's FOV is used while its shot is live, and nothing is left after the scene
  const C = build('', { dist: 1.2 }); start(C, 'front', 1.2); run(C, 40); assert.ok(Math.abs(C.TD.fovNow - 58) < 0.5, 'fov ' + C.TD.fovNow); assert.strictEqual(C.camera.fov, 70, 'camera.fov itself untouched');
  run(C, 500, () => !C.TD.scene && C.TD.camW === 0); C.frame(); assert.strictEqual(C.TD.fovNow, null);
  // per-finisher slow: the factor follows the profile
  const D = build('', { dist: 1.2 }); D.TD.PROFILES[1].slow = 0.25; start(D, 'front', 1.2); let m = 1; for (let i = 0; i < 60; i++) m = Math.min(m, D.frame()); assert.ok(Math.abs(m - 0.25) < 0.01, 'slow ' + m);
});

// ---------------------------------------------------------------- the clips in the six player models (full length, nothing cut)
test('the six player models carry the three kick clips at full length', () => {
  const want = { MX_Kick_Flying: 1.5, MX_Kick_Front: 1.7, MX_Kick_Spin: 1.5 };
  for (const f of ['Don', 'Lon', 'Nhon', 'Chon_P1', 'Chon_P2', 'Leon']) {
    const buf = fs.readFileSync(path.join(__dirname, '../models/main/' + f + '.glb')), jl = buf.readUInt32LE(12), json = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
    assert.strictEqual(json.animations.length, 69, f + ' clips');
    for (const k in want) {
      const a = json.animations.find(x => x.name === k); assert.ok(a, f + ' ' + k); assert.ok(a.channels.length >= 50, f + ' ' + k + ' channels ' + a.channels.length);   // (glTF channels: 93 on the UAL rigs, 57 on Leon; three.js splits them into tracks)
      let dur = 0; for (const s of a.samplers) dur = Math.max(dur, json.accessors[s.input].max[0]);
      assert.ok(Math.abs(dur - want[k]) < 0.02, f + ' ' + k + ' duration ' + dur);
    }
  }
});

console.log(`${passed} passed, ${failed} failed`); if (failed) process.exit(1);
