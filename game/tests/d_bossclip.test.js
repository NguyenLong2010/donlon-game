// [D 09/12] Boss strike clips driven at near-natural speed (combat-core.js C.bossClipKnots / bossClipDrive).
// Gameplay timing must be identical to E's BossAction; only the shown clip frame changes. ?oldbossclip = old squeeze.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), THREE = require('../../three.min.js');
function ctx(search) {
  const x = { THREE, console, URLSearchParams, location: { search: search || '' } }; x.window = x; vm.createContext(x);
  for (const n of ['util', 'combat-core', 'clip_contacts']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', n + '.js'), 'utf8'), x);
  return x.G;
}
let passed = 0, failed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n  ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n  ')); } }
function rig(G, clip, chargeClip) {
  const clips = {}; for (const k in G.ClipContacts) clips[k] = { name: k, duration: G.ClipContacts[k].dur }; clips.Other = { name: 'Other', duration: 1 };
  const r = { act: { punch: clip, windup: chargeClip || null }, clips, mixer: {}, timers: {}, log: [], one: null, oneT: 0,
    once(name, dur) { const c = clips[name]; this.one = { time: 0, paused: false, getClip: () => c }; this.oneT = dur || c.duration; this.log.push(['once', name, dur]); return true; },
    trigger(k, d) { this.timers[k] = d; const c = this.act[k]; if (c) this.once(c, Math.max(0.3, d)); this.log.push(['trigger', k, d]); } };
  return r;
}
function run(G, clip, spec, dt, chargeClip) {
  const r = rig(G, clip, chargeClip), owner = { yaw: 0, alive: true, rig: r, pos: new THREE.Vector3() }, frames = [], hits = [];
  const a = new G.Combat.BossAction(owner, Object.assign({ trigger: 'punch', contactHit: (act, i) => { hits.push({ i, t: act.t, clipT: r.one && r.one.getClip().name === clip ? r.one.time : null }); return true; } }, spec));
  for (let i = 0; i < 5000 && !a.done; i++) { a.update(dt); if (r.one && r.one.getClip().name === clip) frames.push([a.t, r.one.time]); }
  return { a, r, frames, hits };
}
const G = ctx(''), measured = Object.keys(G.ClipContacts).filter(k => G.ClipContacts[k].contact && G.ClipContacts[k].contact.length);
const SPECS = [{ prep: .6, strike: .3 }, { prep: .85, strike: .45 }, { prep: .35, strike: .45, recovery: .18 }, { prep: 1.2, strike: .45 }];

test('driving is on by default and off with ?oldbossclip', () => { assert.ok(G.Combat.bossClipDriveOn); assert.ok(!ctx('?oldbossclip').Combat.bossClipDriveOn); assert.ok(!ctx('?oldbossai').Combat.bossClipDriveOn); });
test('every measured contact frame is shown exactly at its contact time (all clips, specs, frame rates)', () => {
  for (const clip of measured) for (const s of SPECS) for (const dt of [1 / 60, 1 / 30, .1]) {
    const { hits, a } = run(G, clip, s, dt), m = G.ClipContacts[clip];
    assert.equal(hits.length, m.contact.length, clip);
    hits.forEach((h, i) => { assert.ok(Math.abs(h.t - a.contacts[i]) < 1e-9, clip); assert.ok(Math.abs(h.clipT - m.contact[i]) < 1e-6, clip + ' contact ' + i + ' clipT ' + h.clipT + ' vs ' + m.contact[i]); });
  }
});
test('gameplay timing (contacts, phases, total) is identical to ?oldbossclip', () => {
  const O = ctx('?oldbossclip');
  for (const clip of measured) for (const s of SPECS) {
    const n = run(G, clip, s, 1 / 60).a, o = run(O, clip, s, 1 / 60).a;
    assert.deepEqual(n.contacts, o.contacts); assert.deepEqual(JSON.stringify(n.move), JSON.stringify(o.move)); assert.ok(Math.abs(n.total - o.total) < 1e-9);
  }
});
test('clip time never runs backwards and the cut into contact plays at 1x when prep allows', () => {
  for (const clip of measured) for (const s of SPECS) {
    const { frames, a } = run(G, clip, s, 1 / 120), m = G.ClipContacts[clip];
    for (let i = 1; i < frames.length; i++) assert.ok(frames[i][1] >= frames[i - 1][1] - 1e-9, clip + ' backwards');
    const as = Math.min(m.activeStart, m.contact[0]), cut = m.contact[0] - as;
    if (a.contacts[0] * 0.5 >= cut) { const D = a.drive, k = D.knots[1]; assert.ok(Math.abs((a.contacts[0] - k[0]) - cut) < 1e-9, clip + ' cut not 1x'); }
  }
});
test('Mr. X stomp-size clip is far less squeezed than before (avg playback rate)', () => {
  const clip = measured.reduce((b, k) => G.ClipContacts[k].dur > G.ClipContacts[b].dur ? k : b, measured[0]), m = G.ClipContacts[clip], s = { prep: .85, strike: .45, recovery: 1.1 };
  const { frames } = run(G, clip, s, 1 / 60, 'Other'), shown = frames[frames.length - 1][0] - frames[0][0];
  const oldRate = m.dur / s.strike, newRate = m.dur / shown;
  assert.ok(newRate < oldRate / 2, clip + ' new ' + newRate.toFixed(2) + 'x vs old ' + oldRate.toFixed(2) + 'x');
});
test('a different charge clip keeps the first half of prep; same clip as charge starts at 0', () => {
  const clip = measured[0];
  const d = run(G, clip, { prep: .8, strike: .45, charge: 'windup' }, 1 / 60, 'Other').a.drive; assert.ok(d.knots[0][0] >= .4 - 1e-9 || d.knots[0][0] === d.knots[1][0]);
  const r = rig(G, clip, clip), a = new G.Combat.BossAction({ yaw: 0, alive: true, rig: r, pos: new THREE.Vector3() }, { prep: .8, strike: .45, trigger: 'punch', charge: 'windup' }); assert.equal(a.drive.knots[0][0], 0); assert.equal(a.drive.knots[0][2], 'ease');
});
test('unmeasured clips, rigs without once/mixer, and a hit taking over all fall back safely', () => {
  const r = rig(G, 'Other'); const a = new G.Combat.BossAction({ yaw: 0, alive: true, rig: r, pos: new THREE.Vector3() }, { prep: .5, trigger: 'punch' }); assert.equal(a.drive, null);
  const p = { act: { punch: measured[0] }, timers: {}, trigger() { } }; assert.equal(new G.Combat.BossAction({ yaw: 0, alive: true, rig: p, pos: new THREE.Vector3() }, { prep: .5, trigger: 'punch' }).drive, null);
  const x = run(G, measured[0], { prep: .6, strike: .45, contactHit: () => true }, 1 / 60); assert.ok(x.a.done);
  const r2 = rig(G, measured[0]), o2 = { yaw: 0, alive: true, rig: r2, pos: new THREE.Vector3() }, a2 = new G.Combat.BossAction(o2, { prep: .6, strike: .45, trigger: 'punch', contactHit: () => true });
  for (let i = 0; i < 40; i++) a2.update(1 / 60); r2.once('Other'); for (let i = 0; i < 200 && !a2.done; i++) a2.update(1 / 60);
  assert.equal(r2.one.getClip().name, 'Other'); assert.ok(a2.drive.dead);
});
test('the rig trigger still sets its timers but no longer squeezes the clip with once(clip, strike)', () => {
  const { r } = run(G, measured[0], { prep: .6, strike: .45 }, 1 / 60);
  assert.ok(!r.log.some(l => l[0] === 'once' && l[1] === measured[0] && l[2] === .45)); assert.ok(r.timers.punch_max === .45);
});
console.log(`${passed} passed, ${failed} failed`); if (failed) process.exit(1);
