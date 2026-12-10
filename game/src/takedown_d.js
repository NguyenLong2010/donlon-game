// takedown_d.js — D (Claude), 09/12/2026. User: "triển khai bản thử nghiệm cho Goblin" — RE4-style takedown kicks.
// TRIAL: only normal soldiers (Goblin / lính quèn, kind 'soldier'); bosses are NOT touched. ?oldfinisher = old KẾT LIỄU only.
//
// When the parry system (parry.js, AI-E's file, NOT edited) offers its finisher on a soldier and the player clicks (same input
// as before), one of three Mixamo kicks baked into the player models plays instead of the old finisher:
//   MX_Kick_Flying (Flying Kick), MX_Kick_Front (Kicking), MX_Kick_Spin (Chapa-Giratoria, last choice).
// The kick is picked from the real distance and the real space around (path of the body free, ground level, room behind the
// target for the knock-down); if none fits, the old finisher runs as before (fallback).
// Scene: the player RUNS IN (real run clip, 6.5 m/s, up to 7 m) to the kick's start point, then the Mixamo clip plays at 1x, whole.
// Stage: the scene picks open ground (the target's own spot, else the nearest open spot within 5 m; the staggered target is carried
// there during the run-in). Time: while it plays, everything else in the game (NPCs, mobs, bosses, projectiles) runs at 0.15x through
// the global time factor (G.Parry.timeFactor hook); the scene, its camera and the target's clip run in real time.
// Camera: one cinematic shot style per kick (tracking / low-angle / orbit), framed from the real positions, never in an obstacle
// (voxels AND model props, checked with G.bodyFree) nor next to another character; no free shot = the normal camera stays.
// Targets: clip rigs (Goblin etc.) and block rigs (practice-arena / summoned soldiers, held with setPose).
// Root motion: the clip's Hips travel is taken out of the mesh (main_c.js scriptPlay) and moves the player's body here, once.
// Locks for the scene: player input / movement / attacks off, i-frames, camera blend; the target is passive (no AI, nobody
// else can hit it) and held in a stagger pose. Damage: ONE C.damage at the measured contact time of the kicking foot.
// Switches: ?oldfinisher (all off), ?nostage, ?noslow, ?tddebug (console log).
// The scene ends (or aborts on any error / cutscene / dialogue / world change / target removed / timeout) by giving back
// input, camera and AI. Cooldown 8 s between takedowns (the i-frames cannot be chained); in the cooldown the old finisher runs.
// Hooks (wrappers, no edit of E's files): PlayerController.prototype.update, WeaponSystem.prototype.control, G.updateCamera,
// Input.prototype.hit / down. Contact numbers: pipeline/finisher_preview.py (_staging_D/finisher/contacts.json).
'use strict';
(function () {
  const Q = new URLSearchParams(location.search);
  // contact = clip time the foot meets the body (max leg extension, measured in Blender); foot = kicking ankle;
  // extra = target placed this much further than foot + 0.18 m (no limbs through each other after the hit, checked in Blender);
  // airScale = root travel kept after the contact while both feet are off the ground (flying kick would fly into the target);
  // push = metres the kick shoves the target back over 0.33 s; hold = stagger clip frame (fraction) held until the contact;
  // pen = cost added when choosing (Spin is the last choice)
  // cam = the finisher's own cinematic shot (see shotWant): az = camera azimuth in degrees from the kick direction (0 = right behind the
  //   player, 90 = pure side, 180 = beyond the target) at the start / end of the scene; h = height above the floor (m) at start / end;
  //   min = distance the shot wants (m, never under what the framing of both bodies needs); push = share of the extra distance dollied
  //   in over the scene; lead = look point shifted from the pair's middle towards the target (0..1); fov = vertical field of view (deg);
  //   damp = position tracking speed (1/s); blendIn / blendOut = transition seconds from / back to the gameplay camera;
  //   shake = [amplitude, seconds] at the impact.
  // damage = the one hit at the contact; slow = speed of the rest of the world during the scene; recovery = seconds after the clip
  // before the world is back at full speed (blend-out of the slow motion).
  const DAMAGE = { amount: 999, type: 'physical', unblockable: true, capFrac: 1, hitstop: 0.07 };
  const PROFILES = [
    { id: 'flying', clip: 'MX_Kick_Flying', label: 'Flying Kick', contact: 0.3667, foot: 'Left', extra: 0.2, airScale: 0.5, push: 0.6, stagger: 'MX_Hit_Light', hold: 0.45, react: 'Hit_Knockback', pen: 0,
      // 3/4 side, rather low, tracking the leap at the target; wide enough for the whole flight and the impact point
      cam: { az: [50, 95], h: [0.9, 1.25], min: 3.8, push: 0.1, lead: 0.35, fov: 62, damp: 9, blendIn: 0.3, blendOut: 0.45, shake: [0.22, 0.3] },
      damage: DAMAGE, slow: 0.15, recovery: 0.5 },
    { id: 'front', clip: 'MX_Kick_Front', label: 'Kicking', contact: 0.8, foot: 'Left', extra: 0.1, airScale: 1, push: 0, stagger: 'MX_Hit_Heavy', hold: 0.45, react: 'Hit_Knockback', pen: 0,
      // front diagonal, low angle, tight with a slow push-in: both bodies and the moment of the impact
      cam: { az: [45, 75], h: [0.5, 0.85], min: 3.0, push: 0.2, lead: 0.15, fov: 58, damp: 8, blendIn: 0.3, blendOut: 0.45, shake: [0.28, 0.3] },
      damage: DAMAGE, slow: 0.15, recovery: 0.5 },
    // [D 10/12, user "khảo sát kĩ rồi sửa"] measured on the game model once the clip is turned / centred on the right bone (main_c.js
    // _moverOf): RIGHT foot kicks (1.14 m up, 0.77 m out at 0.65 s, top 1.26 m at 0.70 s), the left one stays planted. The clip starts
    // crouched (hips 0.50 m vs 0.76 m standing): cross-fade 0.2 s instead of 0.1 (fadeIn).
    { id: 'spin', clip: 'MX_Kick_Spin', label: 'Chapa-Giratoria', contact: 0.6667, foot: 'Right', extra: 0.15, airScale: 1, push: 0, stagger: 'MX_Hit_Heavy', hold: 0.45, react: 'Hit_Knockback', pen: 0.6, fadeIn: 0.2,
      // wide 3/4, a gentle arc (80 deg) following the turn; [D 09/12] was 25 -> 150: both ends looked along the line through the
      // fighters (one hid the other), now it stays 50 deg or more off that line
      cam: { az: [50, 130], h: [1.0, 1.5], min: 3.6, push: 0, lead: 0.1, fov: 66, damp: 7, blendIn: 0.35, blendOut: 0.5, shake: [0.25, 0.35] },
      damage: DAMAGE, slow: 0.15, recovery: 0.5 }
  ];
  // RUN_SPEED / MAX_RUN: the player runs in to the kick's start point (real run clip, speed from P.vel) before the clip starts;
  // MAX_BACK: a kick that needs more than this much stepping back is not chosen (no backing away from the target)
  // COOLDOWN: 0 since the old finisher is gone (a cooldown would leave a posture break with no finisher at all)
  const TD = G.Takedown = { on: !Q.has('oldfinisher'), PROFILES, scene: null, chase: null, pend: null, cooldown: 0, COOLDOWN: 0, RUN_SPEED: 6.5, MAX_RUN: 7, MAX_BACK: 0.6, MAX_DIST: 4.5,
    // stage: the scene picks open ground (OPEN_MIN of 12 directions free for OPEN_R m), moving the target up to STAGE_MAX m (?nostage = off);
    // slow: everything else in the game runs at SLOW x while the scene plays (eased in / out); ?noslow = off
    STAGE: !Q.has('nostage'), STAGE_MAX: 5, OPEN_R: 4, OPEN_MIN: 0.75, SLOW: Q.has('noslow') ? 1 : 0.15, slowF: 1, realDt: 0,
    log: [], tails: [], camW: 0, lastCam: null, hits: 0, verbose: Q.has('tddebug'),
    // finisher state machine (one scene at a time for the player); states: every transition is kept in TD.states (last 60)
    state: 'NORMAL_COMBAT', states: [], fovNow: null };
  TD.SHOTS = {}; for (const p of PROFILES) TD.SHOTS[p.id] = p.cam;
  // [D 09/12, user: "diễn ra quá nhanh"] impact slow-motion: the kick itself (player clip, root motion, target reaction) runs at 'rate'
  // from 'before' s of clip time ahead of the contact to 'after' s past it, eased in / out over 'ramp' s. The world outside stays at
  // TD.SLOW. Per finisher: pf.impact (same fields) overrides; ?noimpactslow = off.
  TD.IMPACT = Q.has('noimpactslow') ? null : { rate: 0.4, before: 0.2, after: 0.28, ramp: 0.1 };
  TD.kickRate = (pf, t) => {
    const m = pf.impact !== undefined ? pf.impact : TD.IMPACT; if (!m || !(t >= 0)) return 1;
    const a = pf.contact - m.before, b = pf.contact + m.after, r = Math.max(1e-3, m.ramp);
    let w = t < a - r || t > b + r ? 0 : t < a ? (t - (a - r)) / r : t > b ? 1 - (t - b) / r : 1;
    w = Math.max(0, Math.min(1, w)); w = w * w * (3 - 2 * w);
    return 1 - (1 - m.rate) * w;
  };
  // [user 09/12] kicks are tested one at a time: Kicking first ("được skill này hoạt động"), now the 2nd: Flying Kick only ("tắt cái đá
  // Kicking để thử cái thứ 2"), then the last one ("thêm đòn cuối để test"), then all three ("giờ bật 3 cái lên").
  // [user 09/12 "vậy xóa chapa đi"] Chapa-Giratoria is OUT: its clip starts turned ~161 deg from the stand pose, so the mesh whirled
  // ~200 deg in 0.2 s before the kick. Default = Kicking + Flying Kick, picked by distance and space (close = Kicking, far = Flying).
  // The Chapa clip stays baked in the models; ?tdkicks=spin (developer only) can still choose it.
  // [user 10/12 "khảo sát kĩ rồi sửa"] Chapa is BACK. The whirl came from main_c.js turning the clip on the wrong bone: this rig's clips
  // carry the root travel and the facing in Body (Root > Body > Hips) and the Hips were turned in the frame of Body's idle pose, so
  // the pose was twisted and the hips stood 1.5 m off the body (the mesh jumped there at the start). Now the clip is turned and
  // centred on Body (_moverOf / _xformClip). All three are on again; ?tdkicks= still narrows the list.
  // Variety: among the kicks that fit, every one whose cost is within TD.VARIETY of the cheapest can be picked (at random, the kick of
  // the previous scene left out when another one fits), so the three kicks all show up instead of the cheapest one every time.
  TD.ENABLED = new Set((Q.get('tdkicks') || 'flying,front,spin').split(',').map(s => s.trim()).filter(Boolean));
  TD.VARIETY = 2.0; TD.rand = Math.random; TD.lastKick = null;
  TD.isEnabled = pf => TD.ENABLED.has(pf.id);
  TD.STATES = ['NORMAL_COMBAT', 'FINISHER_REQUEST', 'APPROACH', 'FIND_CLEAR_GROUND', 'VALIDATE_POSITION', 'ALIGN_ACTORS', 'CINEMATIC_TRANSITION', 'FINISHER_ANIMATION',
    'IMPACT_AND_DAMAGE', 'FINISHER_RECOVERY', 'RESTORE_WORLD'];
  // a new finisher = one more entry (its clip must be baked into the player models, see pipeline/mixamo_to_ual.py); same fields as above
  TD.addFinisher = cfg => {
    const need = ['id', 'clip', 'contact', 'foot', 'cam']; for (const k of need) if (cfg[k] == null) throw new Error('finisher config: missing ' + k);
    const base = { extra: 0.15, airScale: 1, push: 0, stagger: 'MX_Hit_Heavy', hold: 0.45, react: 'Hit_Knockback', pen: 0.3, damage: DAMAGE, slow: 0.15, recovery: 0.5 };
    const p = Object.assign(base, cfg); p.cam = Object.assign({ az: [45, 80], h: [0.9, 1.2], min: 3.5, push: 0, lead: 0.2, fov: 62, damp: 8, blendIn: 0.3, blendOut: 0.45, shake: [0.22, 0.3] }, cfg.cam);
    const i = PROFILES.findIndex(q => q.id === p.id); if (i >= 0) PROFILES[i] = p; else PROFILES.push(p); TD.SHOTS[p.id] = p.cam;
    if (cfg.enabled !== false) TD.ENABLED.add(p.id); return p;
  };
  if (!TD.on || !G.PlayerController || !G.WeaponSystem || !G.Input || !G.updateCamera) return;
  let seq = 0;
  const note = (what, o) => { const r = Object.assign({ what }, o || {}); TD.log.push(r); if (TD.log.length > 80) TD.log.shift(); if (TD.verbose || /abort|error/.test(what)) console[/error/.test(what) ? 'error' : 'log']('[takedown]', what, o || ''); return r; };
  const setState = (st, info) => {
    if (TD.state === st) return;
    TD.states.push(Object.assign({ from: TD.state, to: st }, info || {})); if (TD.states.length > 60) TD.states.shift();
    TD.state = st; if (TD.verbose) console.log('[takedown] state', st, info || '');
  };
  TD.setState = setState;
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const rotY = (Y, x, z) => { const c = Math.cos(Y), s = Math.sin(Y); return { x: x * c + z * s, z: -x * s + z * c }; };   // = Object3D.rotation.y
  const angD = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  // run-in profile: short ramp-up (0.1 s) then constant speed; position s(t) reaches exactly 'gap' at T, speed v(t) drives the run clip
  const runProfile = gap => { const v = gap < 0.4 ? 3 : TD.RUN_SPEED, ta = 0.1; return { gap, v, ta, T: Math.max(0.12, gap / v + ta / 2) }; };
  const runAt = (R, t) => {
    const u = clamp01(t / R.T), a = Math.min(0.5, R.ta / R.T), n = 1 - a / 2, f = u < a ? u * u / (2 * a) : u - a / 2;
    return { u, s: R.gap * f / n, v: u >= 1 ? 0 : R.gap / R.T * Math.min(1, u / a) / n };
  };

  // [user 09/12: "mọi kẻ địch người, trừ boss"] every human-sized enemy: soldiers, the Part 1 duel (Nhôn / Chôn), Zoro's clones, ...
  // NOT: bosses (kind 'boss' or poise >= 80, the parry system's own boss test), heavy / big bodies, machines / drones ('minion').
  // Two kinds of body:
  //  - clip rigs (Goblin and the other GLB soldiers, BossRig): held in a stagger clip, reaction clip after the kick (scriptPlay);
  //  - pose rigs (block soldiers of the practice arena, the main characters as enemies, ...): held with setPose every frame.
  // The kick itself is the player's clip in both cases. ?soldiersonly = the trial scope (kind 'soldier' only).
  TD.SOLDIERS_ONLY = Q.has('soldiersonly');
  TD.clipRig = e => !!(e && e.rig && e.rig.scriptPlay && e.rig.clips && e.rig.clips.Hit_Knockback);
  // [user 09/12 "Làm Zoro P1"] bosses one at a time: only the ones listed here get the kick (the others keep the old finisher).
  // Zoro Sơn P1 (story fight + practice arena; not his summoned soldiers, which are plain soldiers anyway): human-sized clip rig,
  // poise 70. A boss takes the OLD boss finisher's damage (weapon x FinisherMul x BossFinisherMul, at most FinisherCapFrac of max HP)
  // through C.damage, so story floors (needsLon, minHp, onZero -> transition) still hold. ?nobosstd = no boss takedowns.
  TD.BOSSES_ON = !Q.has('nobosstd');
  TD.BOSS_OK = e => !!(TD.BOSSES_ON && e && G.ZoroPhase1Controller && e instanceof G.ZoroPhase1Controller && !e.soldier);
  TD.isBoss = e => !!(e && (e.kind === 'boss' || e.isBoss || (e.stats && e.stats.poise >= 80)));
  // [user 10/12 "giống black myth wukong"] BIG bosses: one extra heavy blow, nothing more. The boss is not moved, not turned, gets no
  // reaction clip: it is frozen where it stands (its own update() is replaced by a still one for the scene, so no game flag such as
  // passive / scripted is touched: TV MAN's clones, T-A.L.O.S.'s callbacks, the 'son' stage's "Mr. X passive = beaten" rule stay
  // untouched), the player runs in and kicks (Flying first), the boss loses TD.BIG_FRAC of its max HP (before its armour, through
  // C.damage: story floors, invulnerable transitions, phase changes all hold), then fights on. Camera Man is not in the list (the
  // player is Đạt ULTRA-MAN there); any fight where the player's own model is hidden (Sơn, ULTRA-MAN) keeps the old finisher.
  // ?nobigtd = off (the old finisher for them).
  TD.BIG_ON = !Q.has('nobigtd') && !Q.has('nobosstd');
  TD.BIG_FRAC = 0.12;
  // [user 10/12 "xóa kết liễu của cũ đi đổi hoàn toàn qua skill mới hết"] the old finisher is gone: every target that cannot take the
  // human kick (bosses other than Zoro P1, heavy / giant / non-human bodies) takes this frozen "big" kick instead.
  TD.humanOk = e => !!(TD.humanTarget(e) && !e.heavy && e.vel && e.rig.face && (TD.clipRig(e) || typeof e.rig.setPose === 'function' || typeof e.setPose === 'function'));
  TD.BIG_OK = e => !!(TD.BIG_ON && e && e.kind !== 'ally' && e.rig && e.rig.root && typeof e.update === 'function' && !TD.humanOk(e));
  TD.humanTarget = e => {
    if (TD.BOSS_OK(e)) return true;
    if (TD.SOLDIERS_ONLY) return e.kind === 'soldier';
    if (e.kind === 'boss' || e.kind === 'minion' || e.kind === 'ally' || e.isBoss || e.giant) return false;
    if (e.stats && e.stats.poise >= 80) return false;   // = parry.js View.IsBoss
    return (e.radius || 0.5) <= 0.8 && (e.height || 1.9) <= 2.6;   // human-sized (no giants / beasts / machines)
  };
  TD.eligible = e => !!(e && e.alive && !e.passive && e.team === 'enemy' && !e.isPlayer && e.pos && e.rig && e.rig.root && (TD.BIG_OK(e) ? !e.scripted : TD.humanOk(e)));

  // body travel of a clip for the takedown: the Hips track, with the travel after the contact scaled by airScale while airborne
  const bodyPath = (c, pf) => {
    const n = c.n, ex = new Float32Array(n), ez = new Float32Array(n);
    for (let i = 1; i < n; i++) { const s = i / 60 > pf.contact && c.air(i) ? pf.airScale : 1; ex[i] = ex[i - 1] + (c.hx[i] - c.hx[i - 1]) * s; ez[i] = ez[i - 1] + (c.hz[i] - c.hz[i - 1]) * s; }
    return { ex, ez, at(t) { const f = Math.max(0, Math.min(n - 1, t * 60)), i = Math.min(n - 2, Math.floor(f)), u = f - i; return { x: ex[i] + (ex[i + 1] - ex[i]) * u, z: ez[i] + (ez[i + 1] - ez[i]) * u }; } };
  };

  // ---- choice by distance and space
  // plan with the target standing at its own spot (sh = null) or at its spot shifted by sh = {x, z} (the "stage": the target is moved there)
  TD.planAt = function (g, e, sh, loose) {   // loose: no space checks (the last resort: tight spot, the kick is done anyway)
    const P = g.player, ch = P && P.char, W = g.world, no = (why, o) => Object.assign({ ok: false, why }, o || {});
    if (TD.scene) return no('busy');
    if (TD.cooldown > 0) return no('cooldown', { left: +TD.cooldown.toFixed(2) });
    if (!TD.eligible(e)) return no('not eligible');
    if (!ch || !ch.scriptPlay || !ch.real) return no('player model not loaded');
    if (ch.root && ch.root.visible === false) return no('player model hidden');   // (Sơn / Đạt ULTRA-MAN fights: another body is shown)
    if (!P.onGround || P.inWater) return no('player not on the ground');
    const big = TD.BIG_OK(e) ? { r: e.radius || 1, h: e.height || 3 } : null;
    if (big && sh) return no('stage');   // a big boss is never carried anywhere
    if (Math.abs(P.pos.y - e.pos.y) > (big ? 1.0 : 0.6)) return no('height difference');
    const T0 = e.pos, D0 = Math.hypot(T0.x - P.pos.x, T0.z - P.pos.z);
    if (D0 - (big ? big.r : 0) > TD.MAX_DIST) return no('too far', { D: D0 });   // (a big boss: from its body surface)
    const T = sh ? { x: T0.x + sh.x, z: T0.z + sh.z } : T0, D = Math.hypot(T.x - P.pos.x, T.z - P.pos.z);
    const y0 = P.pos.y;
    const standOk = (x, z, r, h) => {
      const gy = W && W.groundY ? W.groundY(x, z, y0 + 1.2) : y0;
      if (!(Math.abs(gy - y0) < 0.6)) return false;
      return !G.bodyFree || G.bodyFree(W, x, gy, z, r, h);
    };
    // openness of the stage: share of 12 directions free of obstacles for TD.OPEN_R metres around the target's spot
    let open = 0;
    for (let a = 0; a < 12; a++) { let free = true; for (let s = 0.6; s <= TD.OPEN_R && free; s += 0.6) free = standOk(T.x + Math.sin(a * Math.PI / 6) * s, T.z + Math.cos(a * Math.PI / 6) * s, 0.3, 1.7); if (free) open++; }
    open /= 12;
    if (sh) {   // moving the target: its new spot and the way there must be free, and inside the arena of its fight
      const L = Math.hypot(sh.x, sh.z); let bad = null;
      for (let s = 0.25; s <= L + 1e-6 && !bad; s += 0.25) { const u = Math.min(1, s / L); if (!standOk(T0.x + sh.x * u, T0.z + sh.z * u, 0.35, 1.9)) bad = 'stage blocked'; }
      if (!bad && e.fight && e.fight.arena && e.fight.inArena && !e.fight.inArena(T.x, T.z)) bad = 'stage outside the arena';
      if (bad) return no(bad);
    }
    const away = D > 0.05 ? Math.atan2(P.pos.x - T.x, P.pos.z - T.z) : P.bodyYaw + Math.PI;   // direction target -> player
    const tries = [];
    for (const pf of PROFILES) {
      if (!TD.isEnabled(pf)) continue;
      const r = { id: pf.id, ok: false };
      tries.push(r);
      if (!ch.real.clips[pf.clip]) { r.why = 'clip missing'; continue; }
      const c = ch.rootCurve(pf.clip), f = c && c.foot(pf.foot, pf.contact);
      if (!f) { r.why = 'no foot bone'; continue; }
      const h = c.at(pf.contact);
      let kx = f.x - h.x, kz = f.z - h.z; const kl = Math.hypot(kx, kz) || 1; kx /= kl; kz /= kl;   // kick line (hips -> foot), clip frame
      const off = 0.18 + pf.extra + (big ? Math.max(0, big.r - 0.35) : 0), tl ={ x: f.x + kx * off, z: f.z + kz * off }, need = Math.hypot(tl.x, tl.z);
      // turn the clip so the target point lies on the line player -> target, start point on that line at 'need' from it
      const Y = away + Math.PI - Math.atan2(tl.x, tl.z);
      const w = rotY(Y, tl.x, tl.z), start = { x: T.x - w.x, z: T.z - w.z };
      const gap = Math.hypot(start.x - P.pos.x, start.z - P.pos.z);
      Object.assign(r, { need: +need.toFixed(2), D: +D.toFixed(2), gap: +gap.toFixed(2) });
      if (gap > TD.MAX_RUN) { r.why = 'distance'; continue; }
      // stepping back from the target to reach the start point is not a run-in: refuse kicks that need more than MAX_BACK of it
      const back = D > 0.05 ? -((start.x - P.pos.x) * (T.x - P.pos.x) + (start.z - P.pos.z) * (T.z - P.pos.z)) / D : 0;
      if (back > TD.MAX_BACK) { r.why = 'too close for this kick'; continue; }
      const body = bodyPath(c, pf), kd = rotY(Y, kx, kz);
      // space: the step to the start point, the whole body path of the kick, room behind the target for the knock-down
      let bad = null;
      if (!loose) for (let s = 0; s <= gap && !bad; s += 0.25) { const u = gap ? s / gap : 0; if (!standOk(P.pos.x + (start.x - P.pos.x) * u, P.pos.z + (start.z - P.pos.z) * u, 0.3, 1.7)) bad = 'step blocked'; }
      if (!loose) for (let i = 0; i < c.n && !bad; i += 6) { const q = rotY(Y, body.ex[i], body.ez[i]); if (!standOk(start.x + q.x, start.z + q.z, 0.3, 1.7)) bad = 'kick path blocked'; }
      if (!big && !loose) for (const s of [0.7, 1.4, 2.1]) if (!bad && !standOk(T.x + kd.x * s, T.z + kd.z * s, 0.35, 1.0)) bad = 'no room behind target';   // (a big boss is not thrown)
      if (bad) { r.why = bad; continue; }
      // big boss: the Flying Kick first (its foot lands 1.25 m up, the Kicking one at the shin height of a giant)
      Object.assign(r, { ok: true, pf, c, body, Y, start, kd, tyaw: Math.atan2(-kd.x, -kd.z), cost: gap + pf.pen + (need > D + 0.05 ? 0.25 : 0) + (big && pf.id !== 'flying' ? 3 : 0), big, loose: !!loose });
    }
    const ok = tries.filter(r => r.ok).sort((a, b) => a.cost - b.cost);
    const brief = tries.map(r => ({ id: r.id, ok: r.ok, why: r.why, need: r.need, gap: r.gap }));
    if (!ok.length) return no('no kick fits', { tries: brief, D: +D.toFixed(2), open });
    const gyT = W && W.groundY ? W.groundY(T.x, T.z, y0 + 1.2) : y0;
    let pick = ok[0];
    if (TD.VARIETY > 0 && ok.length > 1) {
      const pool = ok.filter(r => r.cost <= ok[0].cost + TD.VARIETY), fresh = pool.filter(r => r.pf.id !== TD.lastKick), from = fresh.length ? fresh : pool;
      pick = from[Math.min(from.length - 1, Math.floor(TD.rand() * from.length))];
    }
    return Object.assign(pick, { tries: brief, open, tpos: { x: T.x, y: gyT, z: T.z }, shift: sh ? Math.hypot(sh.x, sh.z) : 0, sh: sh || null });
  };

  // the stage: the target's own spot if the scene fits there (kick fits, open ground, a free camera); else the nearest spot around it
  // (up to TD.STAGE_MAX m away) where all of that holds. Nothing fits: the best plan whose camera is free (even on tight ground), else
  // not ok -> the old finisher runs.
  //   FIND_CLEAR_GROUND: candidate spots in rings (own spot, 2.5 / 4 / STAGE_MAX m, 8 directions each), each checked by planAt (ground
  //     level, obstacles along the run-in, the whole root-motion path of the kick, room behind the target, openness); the scan stops once
  //     TD.FIND_ENOUGH open spots are found (usually the own spot: 1 query set).
  //   VALIDATE_POSITION: open spots first, then the nearest, then the cheapest kick; the first one with a free cinematic camera wins
  //     (TD.pickCamera: 18 shot variants x 11 moments of the scene). A tight spot is used only when no open one has a camera.
  // onState(name) is called at each of the two steps (the state machine of tryStart).
  TD.FIND_ENOUGH = 3;
  TD.plan = function (g, e, onState) {
    const st = onState || (() => { });
    st('FIND_CLEAR_GROUND');
    const first = TD.planAt(g, e, null); if (!first.ok && !/no kick fits|stage/.test(first.why)) return first;
    const cands = [null];
    if (TD.STAGE && !TD.BIG_OK(e)) for (const r of [2.5, 4, TD.STAGE_MAX]) for (let a = 0; a < 8; a++) cands.push({ x: Math.sin(a * Math.PI / 4 + r) * r, z: Math.cos(a * Math.PI / 4 + r) * r });
    const found = []; let tried = 0, open = 0;
    for (const sh of cands) {
      const p = sh ? TD.planAt(g, e, sh) : first; tried++;
      if (!p.ok) continue;
      found.push(p); if (p.open >= TD.OPEN_MIN && ++open >= TD.FIND_ENOUGH) break;
    }
    if (!found.length) return Object.assign({}, first, { ok: false, why: first.ok ? 'no clear ground' : first.why, stageTried: tried });
    st('VALIDATE_POSITION');
    found.sort((a, b) => ((b.open >= TD.OPEN_MIN) - (a.open >= TD.OPEN_MIN)) || (a.shift - b.shift) || (a.cost - b.cost));
    for (const p of found) {
      const S = { g, P: g.player, e: { pos: p.tpos }, realE: e, plan: p, pf: p.pf }, C = TD.pickCamera(S);
      if (C.dead) continue;
      return Object.assign(p, { stageTried: tried, stageTight: p.open < TD.OPEN_MIN, cam0: { vi: C.vi, side: C.side } });
    }
    return Object.assign({}, found[0], { ok: false, why: 'no free camera', tries: found[0].tries, stageTried: tried });
  };

  // block-rig target: the staggered pose (poses last 0.12 s, so it is set again every frame until the kick lands)
  const holdPose = e => { try { if (e.setPose) e.setPose('recoil_parried', 0.5); else if (e.rig.setPose) e.rig.setPose('recoil_parried', 0.5); } catch (err) { } };

  // ---- scene
  TD.start = function (g, plan, e) {
    const P = g.player, ch = P.char, pf = plan.pf, W8 = g.weapons;
    if (W8) { if (W8.action) { try { W8.action.cancel(); } catch (err) { } W8.action = null; } W8.buf = 0; W8.heavyBuf = 0; W8.blocking = false; }
    const S = TD.scene = { g, P, ch, e, plan, pf, world: g.world, phase: 'align', t: 0, age: 0, from: { x: P.pos.x, z: P.pos.z },
      hit: false, pushed: 0, prevPassive: !!e.passive, yawCur: P.bodyYaw };
    // run-in: straight line from where the player stands to the kick's start point
    const rg = plan.gap, rp = runProfile(rg);
    rp.dx = rg > 1e-4 ? (plan.start.x - P.pos.x) / rg : 0; rp.dz = rg > 1e-4 ? (plan.start.z - P.pos.z) / rg : 0; rp.yaw = rg > 0.3 ? Math.atan2(rp.dx, rp.dz) : plan.Y;
    S.run = rp; S.limit = rp.T + plan.c.dur + 2.5;
    // big boss: frozen where it stands, as it is (see TD.BIG_OK)
    if (plan.big) {
      S.big = plan.big; S.clipTarget = false;
      const had = Object.prototype.hasOwnProperty.call(e, 'update'); S.freeze = { had, upd: e.update };
      e.update = function (dt) { try { this.moveSpeed = 0; if (this.vel) this.vel.set(0, 0, 0); if (this.sync) this.sync(dt); } catch (err) { } };
      S.tFrom = { x: e.pos.x, y: e.pos.y, z: e.pos.z }; S.tTo = S.tFrom; S.tMove = 0; S.tDur = Math.max(0.3, rp.T);
      setState('ALIGN_ACTORS', { kick: pf.id, run: +rp.T.toFixed(2), stage: 0, big: e.id });
      TD.pickCamera(S);
      note('start', { kick: pf.id, big: e.id, D: plan.D, need: plan.need, gap: plan.gap, run: +rp.T.toFixed(2), cam: S.cam && { side: S.cam.side, vi: S.cam.vi, dead: S.cam.dead, span: S.cam.span }, tries: plan.tries });
      return S;
    }
    // target: passive (no AI, no damage from anyone), still, facing the kicker, held in a stagger pose until the contact
    e.passive = true; e.vel.set(0, 0, 0); e.staggerT = 0; e.moveSpeed = 0;
    if (e.action) { try { e.action.cancel(); } catch (err) { } e.action = null; }
    if (e.abilities && e.abilities.interrupt) e.abilities.interrupt();
    if (e.guard) e.guard.active = false; e.blocking = false; e.rig.blocking = false;
    if (e.fight && e.fight.releaseToken) e.fight.releaseToken(e);
    e.yaw = plan.tyaw; e.rig.face(plan.tyaw, true);
    S.clipTarget = TD.clipRig(e);
    const sc = S.clipTarget && e.rig.clips[pf.stagger] ? pf.stagger : null;
    if (sc) e.rig.scriptPlay(sc, 0.12, e.rig.clips[sc].duration * pf.hold);
    else if (!S.clipTarget) holdPose(e);
    // stage: the target is carried to the chosen spot while the player runs in (smooth, same time as the run-in, at least 0.3 s)
    S.tFrom = { x: e.pos.x, y: e.pos.y, z: e.pos.z }; S.tTo = plan.tpos || S.tFrom;
    S.tMove = Math.hypot(S.tTo.x - S.tFrom.x, S.tTo.z - S.tFrom.z); S.tDur = Math.max(0.3, rp.T);
    setState('ALIGN_ACTORS', { kick: pf.id, run: +rp.T.toFixed(2), stage: +S.tMove.toFixed(2) });
    TD.pickCamera(S);
    note('start', { kick: pf.id, D: plan.D, need: plan.need, gap: plan.gap, run: +rp.T.toFixed(2), stage: { moved: +S.tMove.toFixed(2), open: plan.open, tight: !!plan.stageTight, tried: plan.stageTried }, cam: S.cam && { side: S.cam.side, vi: S.cam.vi, dead: S.cam.dead, span: S.cam.span }, tries: plan.tries });
    return S;
  };

  TD.finish = function (reason) {
    const S = TD.scene; if (!S) return; TD.scene = null;
    const P = S.P, e = S.e;
    try {
      if (S.ch && S.ch.real && S.ch.real.script) { const turn = S.ch.scriptStop(0.3) || 0; P.bodyYaw = S.plan.Y + turn; P.lastIntent = null; }
    } catch (err) { console.error('[takedown] scriptStop', err); }
    P.forceYaw = null; P.invuln = Math.max(P.invuln || 0, 0.3); P.vel.x = 0; P.vel.z = 0;
    if (S.big) {   // big boss: its own update back (whatever the story did to it meanwhile stays), a short stagger if it still fights
      try { if (S.freeze.had) e.update = S.freeze.upd; else delete e.update; } catch (err) { console.error('[takedown] unfreeze', err); }
      try { if (S.hit && e.alive && e.hp > 0 && !e.passive && !e.scripted && e.stagger) e.stagger(0.6); } catch (err) { }
    } else try {
      if (!S.hit) {   // aborted before the kick landed: body and AI back, a short stagger so it does not strike at once
        if (e.rig && e.rig.scriptEnd) e.rig.scriptEnd(0.2);
        e.passive = S.prevPassive; if (e.alive && e.stagger) e.stagger(0.5);
      } else if (e.alive) {   // survived (story minHp)
        if (S.clipTarget) TD.tails.push({ e, stage: 'react' });   // clip rig: lies, stands up, then AI back
        else { e.passive = S.prevPassive; if (e.stagger) e.stagger(0.8); }   // block rig: AI back after a stagger
      }
      else e.passive = S.prevPassive;
    } catch (err) { console.error('[takedown] target restore', err); e.passive = S.prevPassive; }
    TD.lastShot = S.cam && S.cam.init && !S.cam.dead ? { pos: S.cam.pos.clone(), look: S.cam.look.clone(), fov: S.cam.fov, blendOut: S.pf.cam.blendOut } : null;   // the camera blends back from here
    TD.slowBack = S.pf.recovery || 0.5;
    setState('RESTORE_WORLD', { reason });   // -> NORMAL_COMBAT once the time factor is 1 and the camera is back (see the camera hook)
    TD.cooldown = TD.COOLDOWN;
    note(reason, { kick: S.pf.id, hit: S.hit, age: +S.age.toFixed(2) });
  };
  TD.fail = function (err) {
    console.error('[takedown] error, scene aborted', err); note('error', { msg: String(err && err.message || err) });
    try { TD.finish('abort: error'); } catch (e2) { TD.scene = null; }
    if (!TD.scene && TD.state !== 'RESTORE_WORLD') setState('NORMAL_COMBAT', { why: 'error' });   // (an error before the scene existed)
  };

  // [user 10/12 "xóa kết liễu của cũ"] the finisher offer is open and the player clicked: the request is the takedown's, always (the old
  // quick finisher, parry.js FinisherController.TryUse, never runs: see installGate). true = the click is used.
  TD.tryStart = function (g, W8, I) {
    const PR = G.Parry, b = PR && PR.b; if (!b || !b.R || !b.R.Finisher) return false;
    const R = b.R, F = R.Finisher;
    if (!F.HasOffer || PR.finT > 0 || PR.chase > 0 || (R.Controller && R.Controller.IsWhiffLocked)) return false;
    const o = F.Offer, now = F._world && F._world.Now != null ? F._world.Now : b.clock;
    if (o.Player !== b.playerView || now > o.ExpireTime) return false;
    if (TD.scene || TD.chase) return false;   // never two finishers at once (a request while the world is still being restored is fine)
    const e = o.Target && o.Target.c;
    I.clicked[0] = false; F._offer = null; TD.pend = null;   // the offer is used up (its HUD hides by itself)
    TD.request(g, e);
    return true;
  };
  // the damage of the takedown on a boss: the old boss finisher's (weapon x FinisherMul x BossFinisherMul, same cap); a "big" target
  // (every boss but Zoro P1) at least TD.BIG_FRAC of its max HP ("máu to")
  const bossHit = (plan, e) => {
    if (!TD.isBoss(e)) return;
    const b = G.Parry && G.Parry.b, F = b && b.R && b.R.Finisher, cfg = F && F._cfg || {}, pv = b && b.playerView; let wd = 0; try { wd = pv && pv.WeaponDamage || 0; } catch (err) { }
    plan.bossHit = { amount: Math.max(1, wd * (cfg.FinisherMul || 2.5) * (cfg.BossFinisherMul || 1.5)), capFrac: cfg.FinisherCapFrac || 0.8 };
    if (plan.big) plan.bossHit.amount = Math.max(plan.bossHit.amount, TD.BIG_FRAC * (e.max || e.hp || 0));
  };
  // what to do with a request, without the old finisher:
  //   a plan fits -> the scene;  'no free camera' -> the same scene with the normal game camera;  no room for any kick -> the loose plan
  //   (no space checks);  too far (up to TD.CHASE_MAX from the body) -> APPROACH: run there first, then the scene;  in the air / on
  //   another level / cooldown -> wait (TD.PEND_T s) and try again;  anything else (target gone, player model hidden) -> nothing.
  TD.CHASE_MAX = 12; TD.CHASE_T = 2.5; TD.PEND_T = 1.0;
  TD.resolve = function (g, e) {
    let plan;
    try { plan = TD.plan(g, e, s => setState(s)); } catch (err) { setState('NORMAL_COMBAT', { why: 'error' }); throw err; }
    if (plan.ok) return { plan };
    const why = plan.why, r = TD.BIG_OK(e) ? (e.radius || 0.5) : 0;
    if (why === 'too far') return (plan.D || 0) - r <= TD.CHASE_MAX ? { chase: true, why } : { why };
    if (why === 'no free camera' && plan.pf && plan.c) return { plan: Object.assign(plan, { ok: true, noCam: true }) };
    if (why === 'no kick fits' || why === 'no clear ground') { const p = TD.planAt(g, e, null, true); if (p.ok) return { plan: p }; }
    if (why === 'player not on the ground' || why === 'height difference' || why === 'cooldown') return { wait: true, why };
    return { why };
  };
  const WHY = { 'height difference': 'khác độ cao', 'player not on the ground': 'không đứng trên đất', 'too far': 'quá xa', 'no kick fits': 'không đủ chỗ',
    'player model not loaded': 'model chưa tải', 'player model hidden': 'không dùng được lúc này', 'not eligible': 'mục tiêu không hợp lệ', blocked: 'bị chắn đường', timeout: 'không tới kịp' };
  const nope = (g, why) => { setState('NORMAL_COMBAT', { why }); note('no takedown', { why }); try { if (g.ui && g.ui.hint) g.ui.hint('Không kết liễu được: ' + (WHY[why] || why), 1.4); } catch (err) { } };
  // returns 'start' | 'chase' | 'wait' | 'none'
  TD.request = function (g, e, waiting) {
    if (!waiting) setState('FINISHER_REQUEST', { target: e && e.id });
    const r = TD.resolve(g, e);
    if (r.plan) { bossHit(r.plan, e); TD.pend = null; TD.start(g, r.plan, e); return 'start'; }
    if (r.chase) { TD.pend = null; TD.startChase(g, e); return 'chase'; }
    if (r.wait) { if (!waiting) { TD.pend = { e, left: TD.PEND_T, why: r.why }; note('wait', { why: r.why }); } setState('NORMAL_COMBAT', { why: r.why }); return 'wait'; }
    TD.pend = null; nope(g, r.why); return 'none';
  };

  // ---- APPROACH [user 10/12 "nếu xa quá hãy làm 1 cảnh trước đó là dùng animation chạy lại gần trước rồi mới có skill"]: the player
  // runs to the target (the normal run clip, normal time, normal camera; invulnerable, no input), the target held still; once in reach
  // the request is resolved again (-> the scene with its own run-in, same speed). Blocked path / timeout / target lost -> nothing.
  TD.startChase = function (g, e) {
    const P = g.player, W8 = g.weapons;
    if (W8) { if (W8.action) { try { W8.action.cancel(); } catch (err) { } W8.action = null; } W8.buf = 0; W8.heavyBuf = 0; W8.blocking = false; }
    const D = Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z);
    TD.chase = { g, P, e, ch: P.char, world: g.world, t: 0, yaw: P.bodyYaw, big: TD.BIG_OK(e), r: TD.BIG_OK(e) ? (e.radius || 0.5) : 0, D0: D, ran: 0 };
    // the target is held where it stands (its own update replaced: no AI, no step; a boss such as Zoro P1 ignores the stagger timer),
    // the rig keeps animating; given back when the approach ends (before the scene starts)
    TD.chase.freeze = { had: Object.prototype.hasOwnProperty.call(e, 'update'), upd: e.update };
    e.update = function (dt) { try { this.moveSpeed = 0; if (this.vel) this.vel.set(0, 0, 0); if (this.sync) this.sync(dt); else if (this.rig && this.rig.update) this.rig.update(dt, 0); } catch (err) { } };
    setState('APPROACH', { target: e.id, D: +D.toFixed(2) }); note('chase', { D: +D.toFixed(2) });
    return TD.chase;
  };
  const chaseEnd = (C, why) => {
    if (TD.chase !== C) return; TD.chase = null;
    try { const e = C.e; if (C.freeze.had) e.update = C.freeze.upd; else delete e.update; } catch (err) { console.error('[takedown] chase unfreeze', err); }
    const P = C.P; P.forceYaw = null; P.vel.x = 0; P.vel.z = 0;
    if (why) nope(C.g, why);
  };
  const chasePre = (C, dt, I) => {
    const g = C.g, P = C.P, e = C.e;
    if ((g.cutscene && g.cutscene.active) || (g.dialogue && g.dialogue.active) || g.world !== C.world || P.char !== C.ch) { chaseEnd(C, null); note('chase abort'); return false; }
    if (!e.alive || !e.rig || !e.rig.root || !e.rig.root.parent || !(P.hp > 0)) { chaseEnd(C, null); note('chase abort'); return false; }
    C.t += dt; if (C.t > TD.CHASE_T) { chaseEnd(C, 'timeout'); return false; }
    I.clicked[0] = I.clicked[1] = I.clicked[2] = false; I.wheel = 0;
    P.staggerT = 0; P.knockT = 0; P.dodgeT = 0; P.jumpBuf = 0; P.invuln = Math.max(P.invuln || 0, 0.25);
    if (e.vel) e.vel.set(0, 0, 0); if (!C.big && e.staggerT != null) e.staggerT = Math.max(e.staggerT, 0.25);   // held still
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, D = Math.hypot(dx, dz) || 1;
    if (D - C.r <= TD.MAX_DIST - 0.4 && P.onGround) {   // in reach: the scene (its own run-in takes over at the same speed)
      const r = TD.resolve(g, e);
      if (r.plan) { chaseEnd(C, null); bossHit(r.plan, e); TD.start(g, r.plan, e); return false; }
      if (!r.chase && !r.wait) { chaseEnd(C, r.why); return false; }
    }
    const want = Math.atan2(dx, dz); C.yaw += Math.max(-12 * dt, Math.min(12 * dt, angD(want, C.yaw)));
    P.bodyYaw = P.forceYaw = C.yaw; if (C.ch && C.ch.face) C.ch.face(C.yaw, true);
    C.dx = dx / D; C.dz = dz / D; P.vel.x = C.dx * TD.RUN_SPEED; P.vel.z = C.dz * TD.RUN_SPEED;   // drives the run clip; the body is placed in post
    C.p0 = { x: P.pos.x, z: P.pos.z };
    return true;
  };
  // the step of this frame: straight at the target, else around an obstacle (a lamp post, a fence corner): the first free direction
  // turned by 0.5 / 1.0 / 1.4 / 1.57 rad, the side used last time first (no zig-zag); stuck for TD.CHASE_STUCK s -> the approach stops
  TD.CHASE_STUCK = 0.35;
  const chasePost = (C, dt) => {
    const P = C.P, W = C.world, s = TD.RUN_SPEED * dt;
    const at = (dx, dz) => { const nx = C.p0.x + dx * s, nz = C.p0.z + dz * s, gy = W && W.groundY ? W.groundY(nx, nz, P.pos.y + 1.2) : P.pos.y;
      return Math.abs(gy - P.pos.y) < 0.6 && (!G.bodyFree || G.bodyFree(W, nx, gy, nz, 0.3, 1.7)) ? { nx, nz, gy } : null; };
    let st = at(C.dx, C.dz);
    if (!st) {
      const sd = C.side || 1;
      for (const a of [0.5, 1.0, 1.4, 1.57]) { for (const sg of [sd, -sd]) { const r = rotY(a * sg, C.dx, C.dz); st = at(r.x, r.z); if (st) { C.side = sg; P.vel.x = r.x * TD.RUN_SPEED; P.vel.z = r.z * TD.RUN_SPEED; break; } } if (st) break; }
    }
    if (!st) { P.pos.x = C.p0.x; P.pos.z = C.p0.z; C.stuck = (C.stuck || 0) + dt; if (C.stuck > TD.CHASE_STUCK) chaseEnd(C, 'blocked'); return; }
    C.stuck = 0; P.pos.x = st.nx; P.pos.z = st.nz; P.pos.y = st.gy; C.ran += s; if (P.char && P.char.root) P.char.root.position.copy(P.pos);
  };

  // contact: ONE damage instance, lethal for a soldier, unblockable, no knockback from the damage system (the clip does it)
  const hitNow = (S, t) => {
    S.hit = true; S.hitT = t;
    const g = S.g, e = S.e, P = S.P, pf = S.pf;
    let res = null;
    if (e.alive && S.big) {   // big boss: never passive, nothing to switch (the story's own floors / transitions decide)
      const BH = S.plan.bossHit, D = pf.damage || DAMAGE;   // (not a boss: heavy / giant soldier, beast, machine -> lethal like a soldier)
      res = G.Combat.damage(e, { id: 'takedown' + (++seq), amount: BH ? BH.amount : D.amount, type: 'physical', source: g.weapons && g.weapons.playerC, from: new THREE.Vector3(P.pos.x, P.pos.y, P.pos.z),
        knock: 0, poise: 0, unblockable: true, ignoreIframes: true, byPlayer: true, capFrac: BH ? BH.capFrac : D.capFrac, hitstop: 0.09, kind: 'takedown' });
    } else if (e.alive) {
      e.passive = false;
      try {
        const D = pf.damage || DAMAGE, BH = S.plan.bossHit;   // (boss: the old boss finisher's amount and cap)
        res = G.Combat.damage(e, { id: 'takedown' + (++seq), amount: BH ? BH.amount : D.amount, type: D.type, source: g.weapons && g.weapons.playerC, from: new THREE.Vector3(P.pos.x, P.pos.y, P.pos.z),
          knock: 0, poise: 0, unblockable: true, ignoreIframes: true, byPlayer: true, capFrac: BH ? BH.capFrac : D.capFrac, hitstop: D.hitstop, kind: 'takedown' });
      } finally { e.passive = e.alive ? true : S.prevPassive; }
    }
    TD.hits++;
    if (S.clipTarget && e.rig.clips[pf.react]) e.rig.scriptPlay(pf.react, 0.06);
    // where the foot really is at the contact (browser check of the Blender numbers)
    let foot = null;
    const B = S.ch.real && S.ch.real.bones[pf.foot + 'Foot'];
    if (B) { S.ch.root.updateMatrixWorld(true); const v = B.getWorldPosition(new THREE.Vector3()); foot = { fromTarget: +Math.hypot(v.x - e.pos.x, v.z - e.pos.z).toFixed(2), height: +(v.y - e.pos.y).toFixed(2) }; }
    try { g.audio.play('finisher_hit'); } catch (err) { }
    // camera shake of this finisher: only when the cinematic shot is live (the shake offsets the camera after the obstacle checks, so it
    // is kept under the camera's free radius); with the normal camera the old small shake
    const sh = pf.cam.shake || [0.25, 0.3], live = S.cam && !S.cam.dead;
    if (g.cameraShake) g.cameraShake(live ? Math.min(sh[0], 0.3) : 0.2, sh[1]);
    if (G.Combat.vfx && G.Combat.vfx.text) G.Combat.vfx.text(e, 'KẾT LIỄU!', '#ffd23a', true);
    if (G.Parry && G.Parry.hud && G.Parry.hud.banner) G.Parry.hud.banner('KẾT LIỄU', '#ffd23a');
    S.contact = note('hit', { kick: pf.id, t: +t.toFixed(3), dmg: res ? +res.dmg.toFixed(1) : null, killed: !e.alive, hits: TD.hits, foot });
    setState('IMPACT_AND_DAMAGE', { t: +t.toFixed(3), killed: !e.alive });
  };

  // FINISHER_ANIMATION: the kick clip starts (x1, whole clip, root motion handed to the body in post)
  const startKick = S => {
    const P = S.P, plan = S.plan;
    if (!S.ch.scriptPlay(S.pf.clip, S.pf.fadeIn || 0.1)) { TD.finish('abort: kick clip did not start'); return; }
    TD.lastKick = S.pf.id;
    S.phase = 'kick'; S.P0 = { x: plan.start.x, z: plan.start.z }; P.vel.x = 0; P.vel.z = 0;
    setState('FINISHER_ANIMATION', { clip: S.pf.clip, camW: +TD.camW.toFixed(2) });
  };

  // ---- per frame (inside PlayerController.update)
  const pre = (S, dt, I) => {
    const g = S.g, P = S.P;
    if ((g.cutscene && g.cutscene.active) || (g.dialogue && g.dialogue.active)) { TD.finish('abort: cutscene/dialogue'); return false; }
    if (g.world !== S.world || P.char !== S.ch || !S.ch.real) { TD.finish('abort: world/character changed'); return false; }
    if (!S.e.rig || !S.e.rig.root || !S.e.rig.root.parent) { TD.finish('abort: target removed'); return false; }
    if (!S.hit && !S.e.alive) { TD.finish('abort: target lost before the impact'); return false; }   // killed by something else (burn, ally...)
    if (!(P.hp > 0)) { TD.finish('abort: player down'); return false; }
    S.age += dt; if (S.age > S.limit) { TD.finish('abort: timeout'); return false; }
    I.clicked[0] = I.clicked[1] = I.clicked[2] = false; I.wheel = 0;
    P.staggerT = 0; P.knockT = 0; P.dodgeT = 0; P.jumpBuf = 0; P.invuln = Math.max(P.invuln || 0, 0.25);
    if (S.phase === 'align') {
      // run-in: face the running direction, turning into the kick's facing over the last part of the run (max 12 rad/s)
      const R = S.run, w = clamp01((clamp01(S.t / R.T) - 0.55) / 0.45), ws = w * w * (3 - 2 * w), want = R.yaw + angD(S.plan.Y, R.yaw) * ws;
      S.yawCur += Math.max(-12 * dt, Math.min(12 * dt, angD(want, S.yawCur)));
      P.bodyYaw = P.forceYaw = S.yawCur; S.ch.face(S.yawCur, true);
      const v = runAt(R, S.t).v; P.vel.x = R.dx * v; P.vel.z = R.dz * v;   // speed only drives the run clip: the body is placed in post()
    } else {
      P.bodyYaw = S.plan.Y; P.forceYaw = S.plan.Y; S.ch.face(S.plan.Y, true);
      P.vel.x = 0; P.vel.z = 0;
    }
    return true;
  };
  const post = (S, dt) => {
    const P = S.P, e = S.e, plan = S.plan, pf = S.pf, W = S.g.world;
    if (e.vel) e.vel.set(0, 0, 0); e.moveSpeed = 0;
    if (!S.big) { if (!S.hit) e.yaw = plan.tyaw; if (!S.clipTarget && !S.hit) holdPose(e); }
    if (S.tMove > 1e-3 && !S.hit) {   // the stage: the staggered target is carried to the chosen spot
      S.tT = (S.tT || 0) + dt; const u = clamp01(S.tT / S.tDur), k = u * u * (3 - 2 * u);
      e.pos.x = S.tFrom.x + (S.tTo.x - S.tFrom.x) * k; e.pos.z = S.tFrom.z + (S.tTo.z - S.tFrom.z) * k; e.pos.y = S.tFrom.y + (S.tTo.y - S.tFrom.y) * k;
    }
    if (S.phase === 'align') {
      S.t += dt; const r = runAt(S.run, S.t);
      P.pos.x = S.from.x + S.run.dx * r.s; P.pos.z = S.from.z + S.run.dz * r.s;
      P.char.root.position.copy(P.pos);
      if (r.u >= 1) {
        P.pos.x = plan.start.x; P.pos.z = plan.start.z; P.char.root.position.copy(P.pos);
        P.bodyYaw = P.forceYaw = S.yawCur = plan.Y; S.ch.face(plan.Y, true); P.vel.x = 0; P.vel.z = 0;
        // CINEMATIC_TRANSITION: the camera blend runs during the run-in; a short run (Kicking from close) may end before the shot is
        // fully in: hold the ready stance until it is (at most pf.cam.blendIn), so the kick is never seen half from the old camera
        const live = S.cam && !S.cam.dead;
        if (live && TD.camW < 0.98) { S.phase = 'trans'; S.tw = 0; setState('CINEMATIC_TRANSITION', { camW: +TD.camW.toFixed(2) }); }
        else startKick(S);
      }
      return;
    }
    if (S.phase === 'trans') {
      P.pos.x = plan.start.x; P.pos.z = plan.start.z; P.char.root.position.copy(P.pos);
      S.tw += dt; if (TD.camW >= 0.98 || !S.cam || S.cam.dead || S.tw >= pf.cam.blendIn) startKick(S);
      return;
    }
    if (S.phase !== 'kick') return;
    const t = S.ch.scriptTime(); if (t < 0) { TD.finish('abort: kick clip lost'); return; }
    // root motion -> body (the mesh had it removed in main_c.js): exactly once
    const b = plan.body.at(t), w = rotY(plan.Y, b.x, b.z); let nx = S.P0.x + w.x, nz = S.P0.z + w.z;
    if (S.big) {   // a big boss is not knocked away: the kicker stops at its body (bounces off) instead of flying through it
      const dx = nx - e.pos.x, dz = nz - e.pos.z, d = Math.hypot(dx, dz), m = S.big.r + 0.35;
      if (d < m && d > 1e-4) { nx = e.pos.x + dx / d * m; nz = e.pos.z + dz / d * m; }
    }
    if (!G.bodyFree || G.bodyFree(W, nx, P.pos.y, nz, 0.3, 1.7)) { P.pos.x = nx; P.pos.z = nz; } else S.blocked = (S.blocked || 0) + 1;
    P.char.root.position.copy(P.pos);
    if (!S.hit && t >= pf.contact - 1e-4) hitNow(S, t);
    else if (S.hit && TD.state === 'IMPACT_AND_DAMAGE') setState('FINISHER_RECOVERY');
    if (S.hit && !S.big && pf.push > 0 && S.pushed < pf.push - 1e-4) {
      const u = clamp01((t - S.hitT) / 0.33), want = pf.push * (1 - (1 - u) * (1 - u)), d = want - S.pushed;
      if (d > 0 && e.step) e.step(plan.kd.x * d, plan.kd.z * d); S.pushed = want;
    }
    if (t >= plan.c.dur - 1e-3) TD.finish('done');
  };
  // knocked down but alive (minHp / story rule): stand up, then AI back
  const tailsTick = () => {
    for (let i = TD.tails.length - 1; i >= 0; i--) {
      const T = TD.tails[i], e = T.e, rig = e.rig;
      // [D 09/12] a story boss brought down to 0 HP (alive, passive, kneeling: Zoro P1 -> onZoroP1Down) stays as the story set it:
      // its clip ends (the kneel pose shows) but the AI is NOT switched back on, and it does not get up
      const down = !(e.hp > 0);
      const back = () => { if (e.alive && !down) { e.passive = false; if (e.stagger) e.stagger(0.3); } };
      try {
        if (!rig || !rig._script || !e.alive || !rig.root || !rig.root.parent) { if (rig && rig.scriptEnd) rig.scriptEnd(0.2); back(); TD.tails.splice(i, 1); continue; }
        if (rig.scriptTime() < rig._script.getClip().duration - 0.02) continue;
        if (T.stage === 'react' && rig.clips.LayToIdle && !down) { rig.scriptPlay('LayToIdle', 0.15); T.stage = 'up'; continue; }
        rig.scriptEnd(0.25); back(); TD.tails.splice(i, 1);
      } catch (err) { console.error('[takedown] tail', err); back(); TD.tails.splice(i, 1); }
    }
  };

  // ---- the stage belongs to the scene: while it plays, game.update's global time factor (G.Parry.timeFactor, the same hook the parry
  // slow-motion uses) is multiplied by TD.slowF (1 -> TD.SLOW eased in about 0.12 s, back eased out in about 0.5 s), so NPCs, mobs,
  // bosses, projectiles, animals all crawl. The scene itself (player, camera, the target's clip) is driven with the REAL dt
  // (TD.realDt = the argument of timeFactor) so its animation always runs at 1x. Paused game (dt = 0) stops the scene too.
  const installSlow = () => {
    const PR = G.Parry; if (!PR || typeof PR.timeFactor !== 'function' || PR.timeFactor._td) return;
    const orig = PR.timeFactor;
    PR.timeFactor = function (rd) {
      TD.realDt = rd; const f = orig.call(this, rd), S = TD.scene;
      const tgt = S ? (TD.SLOW < 1 ? (S.pf.slow != null ? S.pf.slow : TD.SLOW) : 1) : 1;   // per finisher; ?noslow (TD.SLOW = 1) wins
      // in about 0.12 s; back over the finisher's recovery time (99 % after 'recovery' seconds)
      const rate = tgt < TD.slowF ? 18 : 4.6 / Math.max(0.1, TD.slowBack || 0.5);
      if (Math.abs(TD.slowF - tgt) < 0.01) TD.slowF = tgt; else TD.slowF += (tgt - TD.slowF) * (1 - Math.exp(-rd * rate));
      return f * TD.slowF;
    };
    PR.timeFactor._td = true;
  };
  installSlow();

  const PU = G.PlayerController.prototype.update;
  G.PlayerController.prototype.update = function (dt, I, allowMove) {
    installSlow();
    const dtR = dt > 0 && TD.realDt > 0 ? Math.max(dt, TD.realDt) : dt;   // real frame time (the slow-motion only shrinks dt)
    if (TD.cooldown > 0) TD.cooldown = Math.max(0, TD.cooldown - dtR);
    let S = TD.scene;
    if (S && S.P === this) {
      let go = false;
      // scene time: real time, slowed around the contact during the kick (TD.kickRate)
      let dtK = dtR;
      try { if (S.phase === 'kick') dtK = dtR * TD.kickRate(S.pf, S.ch.scriptTime()); } catch (err) { }
      S.rate = dtR > 0 ? dtK / dtR : 1;
      try { go = pre(S, dtK, I); } catch (err) { TD.fail(err); }
      if (go) {
        PU.call(this, dtK, I, false);
        try { if (TD.scene === S) post(S, dtK); } catch (err) { TD.fail(err); }
        // the target's clip keeps the scene's time: its own update only got the slowed world dt
        try { const rg = S.e.rig; if (dtK > dt + 1e-6 && rg && rg.mixer) rg.mixer.update(dtK - dt); } catch (err) { }
      } else PU.call(this, dt, I, allowMove);
    } else if (TD.chase && TD.chase.P === this) {
      const C = TD.chase; let go = false;
      try { go = chasePre(C, dtR, I); } catch (err) { chaseEnd(C, null); TD.fail(err); }
      PU.call(this, dtR, I, go ? false : allowMove);
      if (go) try { if (TD.chase === C) chasePost(C, dtR); } catch (err) { chaseEnd(C, null); TD.fail(err); }
    } else {
      PU.call(this, dt, I, allowMove);
      const W = TD.pend;   // a request waiting for the ground (jump / ledge): tried again every frame for TD.PEND_T s
      const gm = G.game;
      if (W && !TD.scene && gm && gm.player === this) {
        W.left -= dtR;
        try {
          if (!W.e || !W.e.alive || W.left <= 0) { TD.pend = null; nope(gm, W.why); }
          else if (this.onGround && !this.inWater) TD.request(gm, W.e, true);
        } catch (err) { TD.pend = null; TD.fail(err); }
      }
    }
    installGate();
    if (TD.tails.length) tailsTick();
  };

  const WC = G.WeaponSystem.prototype.control;
  G.WeaponSystem.prototype.control = function (dt, I, camDir, free, inFight) {
    try {
      if (TD.scene || TD.chase) { I.clicked[0] = I.clicked[2] = false; WC.call(this, dt, I, camDir, false, inFight); return true; }
      if (free && I.clicked[0] && TD.tryStart(this.game, this, I)) { WC.call(this, dt, I, camDir, false, inFight); return true; }
    } catch (err) { TD.fail(err); }
    return WC.call(this, dt, I, camDir, free, inFight);
  };

  // input lock while the scene plays (Escape still pauses)
  const IH = G.Input.prototype.hit, ID = G.Input.prototype.down;
  G.Input.prototype.hit = function (c) { return (TD.scene || TD.chase) && c !== 'Escape' ? false : IH.call(this, c); };
  G.Input.prototype.down = function (c) { return (TD.scene || TD.chase) && c !== 'Escape' ? false : ID.call(this, c); };

  // [user 10/12 "xóa kết liễu của cũ"] the parry bridge's finisher (parry.js, AI-E's): an offer opens only on a target the takedown can
  // take (else the posture break is just the stagger: Camera Man / T-A.L.O.S. B / the Sơn stage, where the player's own model is hidden),
  // and the old quick finisher (TryUse, also its chase) never deals its damage. Instance wrappers, installed on each new bridge.
  TD.canOffer = e => {
    const P = G.game && G.game.player, ch = P && P.char;
    return !!(TD.eligible(e) && ch && ch.scriptPlay && !(ch.root && ch.root.visible === false));
  };
  const installGate = () => {
    const b = G.Parry && G.Parry.b, F = b && b.R && b.R.Finisher; if (!F || F._tdGate) return;
    const open = F.Open;
    F.Open = function (player, target, boss) { const e = target && target.c; if (!TD.canOffer(e)) { note('no offer', { target: e && e.id }); return; } return open.call(this, player, target, boss); };
    F.TryUse = function () { this._offer = null; return false; };
    F._tdGate = true;
  };
  TD.installGate = installGate;

  // ---- cinematic camera: one shot per finisher (its 'cam' config at the top: flying = tracking 3/4 side, front = low front diagonal
  // with a push-in, spin = wide 3/4 arc), framed every frame from the real positions of both fighters, with that finisher's own FOV.
  TD.CAM_MIN = 2.6; TD.CAM_MAX = 6.5;   // hard limits of the camera-to-subject distance: never too close, never too far to see the action
  TD.CAM_BODY = 2.7;   // minimum horizontal distance from the lens to either body
  const ease = u => u * u * (3 - 2 * u);
  // Obstacles: G.clipCamera only knows voxel blocks, NOT the model props / walls of the GLB maps (Parts 2-4), so a camera placed with it
  // can sit inside a wall (black screen). Every camera position here is validated with G.bodyFree (voxels + models): the camera point
  // itself (a 0.28 m cylinder) and the whole line from the look point to it. A shot that is not free is replaced by the next variant
  // below; if none is free the cinematic camera is not used at all (the normal game camera stays).
  //   side: 0 = the chosen side of the kick line, 1 = the other side; az = degrees added to the style's azimuth;
  //   h = metres added to the style's height; ds = distance factor (never below the framing need nor TD.CAM_MIN)
  const VARIANTS = [
    { side: 0, az: 0, h: 0, ds: 1 }, { side: 0, az: 18, h: 0, ds: 1 }, { side: 0, az: -18, h: 0, ds: 1 }, { side: 0, az: 0, h: 0, ds: 0.85 },
    { side: 1, az: 0, h: 0, ds: 1 }, { side: 1, az: 18, h: 0, ds: 1 }, { side: 1, az: -18, h: 0, ds: 1 }, { side: 1, az: 0, h: 0, ds: 0.85 },
    { side: 0, az: 0, h: 1.0, ds: 1 }, { side: 1, az: 0, h: 1.0, ds: 1 }, { side: 0, az: 30, h: 1.0, ds: 0.85 }, { side: 1, az: -30, h: 1.0, ds: 0.85 },
    { side: 0, az: -35, h: 0.5, ds: 0.9 }, { side: 1, az: -35, h: 0.5, ds: 0.9 },
    { side: 0, az: 20, h: 2.0, ds: 0.9 }, { side: 1, az: 20, h: 2.0, ds: 0.9 }, { side: 0, az: -30, h: 2.4, ds: 0.85 }, { side: 1, az: -30, h: 2.4, ds: 0.85 }
  ];
  TD.VARIANTS = VARIANTS;
  // avoid = positions of the OTHER characters (allies, NPCs, mobs; not the two fighters): the camera may not stand within 1.5 m of one
  // (a party member right in front of the lens) and the line from the camera to the scene may not pass within 0.75 m of one
  // k = margin factor on the actor distances (the choice of a shot uses 1.25, the per-frame check 1: a shot that was chosen with room
  // to spare is not dropped at the first centimetre)
  const camFree = (W, look, pos, avoid, k) => {
    k = k || 1;
    if (!W || !G.bodyFree) return true;
    if (![pos.x, pos.y, pos.z, look.x, look.y, look.z].every(Number.isFinite)) return false;
    const dx = pos.x - look.x, dy = pos.y - look.y, dz = pos.z - look.z, L = Math.hypot(dx, dy, dz), n = Math.max(1, Math.ceil(L / 0.2));
    for (let i = n; i >= 1; i--) { const t = i / n; if (!G.bodyFree(W, look.x + dx * t, look.y + dy * t - 0.3, look.z + dz * t, 0.28, 0.6)) return false; }
    // [D 09/12] leaves are not solid for bodyFree (the player walks through them) but they hide the scene: the line of sight from the
    // camera to the look point (and the cells around the lens) may not pass through any leaf block
    if (W.get && G.BLOCKS) {
      const leaf = (x, y, z) => { const id = W.get(Math.floor(x), Math.floor(y), Math.floor(z)), d = id && G.BLOCKS[id]; return !!(d && (d.leaf || id === G.B.LEAVES)); };
      for (let i = n; i >= 1; i--) { const t = i / n; if (leaf(look.x + dx * t, look.y + dy * t, look.z + dz * t)) return false; }
      for (const o of [[0.3, 0, 0], [-0.3, 0, 0], [0, 0.3, 0], [0, -0.3, 0], [0, 0, 0.3], [0, 0, -0.3]]) if (leaf(pos.x + o[0], pos.y + o[1], pos.z + o[2])) return false;
    }
    // [D 09/12] another character standing in the frame close to the lens (a party member filling the shot): blocked
    if (avoid && avoid.length && L > 0.1) {
      const fx = -dx / L, fy = -dy / L, fz = -dz / L;   // view direction (camera -> look)
      for (const a of avoid) for (const hy of [0.4, 1.2]) {
        const vx = a.x - pos.x, vy = a.y + hy - pos.y, vz = a.z - pos.z, z = vx * fx + vy * fy + vz * fz;
        if (z < 0.2 || z > 3.5 * k || z > L) continue;
        const lat = Math.hypot(vx - fx * z, vy - fy * z, vz - fz * z);
        if (lat < z * 0.75 + 0.3) return false;   // inside the picture (about 37 deg half-angle + the body's width)
      }
    }
    if (avoid && avoid.length) for (const a of avoid) {
      if (pos.y > a.y - 0.4 && pos.y < a.y + 2.8 && Math.hypot(pos.x - a.x, pos.z - a.z) < 1.8 * k) return false;
      for (let i = n; i >= 1; i--) {
        const t = i / n, x = look.x + dx * t, y = look.y + dy * t, z = look.z + dz * t;
        if (t * L > 1.2 && y > a.y - 0.2 && y < a.y + 2.2 && Math.hypot(x - a.x, z - a.z) < 0.75 * k) return false;   // (the first 1.2 m are the fight itself)
      }
    }
    return true;
  };
  TD.camFree = camFree;
  // the other characters of the scene's surroundings, from the combat system and the NPC manager
  const actorsAround = S => {
    const out = [], g = S.g, push = o => { if (o && o.pos && o !== S.e && o !== S.realE && Number.isFinite(o.pos.x)) out.push({ x: o.pos.x, y: o.pos.y, z: o.pos.z }); };
    try { for (const c of G.Combat.allTargets()) if (c && c.alive !== false && c !== (g.weapons && g.weapons.playerC) && c !== S.P) push(c); } catch (err) { }
    try { if (g.npcs && g.npcs.list) for (const n of g.npcs.list) if (n && n.visible !== false) push(n); } catch (err) { }
    return out;
  };
  // wanted camera position / look point for variant v at scene progress p (0..1) with the fighters at pp / tp; returns the distance used
  const shotWant = (S, v, p, pp, tp, outPos, outLook) => {
    const cam = S.g.camera, st = S.pf.cam, kd = S.plan.kd, C = S.cam, side = v.side ? -C.side : C.side, big = S.plan.big, cmax = big ? TD.CAM_MAX_BIG : TD.CAM_MAX;
    const mx = (pp.x + tp.x) / 2, mz = (pp.z + tp.z) / 2, lx = mx + (tp.x - mx) * st.lead, lz = mz + (tp.z - mz) * st.lead;
    outLook.set(lx, pp.y + (big ? Math.min(2.4, 0.95 + bigFrameH(big) * 0.22) : 0.95), lz);   // (a big boss: the look tilts up)
    // distance the framing needs so that both fighters fit the finisher's field of view: C.span = the extent of everything the scene
    // covers (run-in start, kick start, end of the root motion, target spot) + the body width; ~3 m tall with the reach of the kick
    // (a big boss: its framed height, up to TD.BIG_FRAME_H, see bigFrameH)
    const tv = Math.tan((st.fov || cam.fov) * Math.PI / 360), th = tv * (cam.aspect || 1.6);
    const need = Math.min(cmax, Math.max((C.span / 2 + 0.9) / th, (big ? bigFrameH(big) * 0.55 + 0.4 : 1.5) / tv) * 1.1), e = ease(p);
    const d0 = need + Math.max(0, st.min - need) * (1 - st.push * e), d = Math.min(cmax, Math.max(TD.CAM_MIN, need, d0 * v.ds));
    const az = (st.az[0] + (st.az[1] - st.az[0]) * e + v.az) * Math.PI / 180, ca = Math.cos(az), sa = Math.sin(az), hy = pp.y + st.h[0] + (st.h[1] - st.h[0]) * e + v.h;
    const put = dd => outPos.set(lx - (kd.x * ca - kd.z * side * sa) * dd, hy, lz - (kd.z * ca + kd.x * side * sa) * dd);
    put(d);
    // the look point sits between the two: when the player passes on the camera's side it can come closer than the look point is.
    // Keep every body at least TD.CAM_BODY from the lens (head and feet in the frame), moving the camera back along its line.
    let dd = d;
    for (const b of [pp, tp]) { const mb = TD.CAM_BODY + (big && b === tp ? big.r : 0), db = Math.hypot(outPos.x - b.x, outPos.z - b.z); if (db < mb) { dd = Math.min(cmax, dd + (mb - db) + 0.05); put(dd); } }
    return frameFix(S, st, pp, tp, outPos, outLook, dd);
  };
  // [D 10/12] big bosses: the part of the boss the shot must hold (a giant is framed from the feet to TD.BIG_FRAME_H, the rest may leave
  // the top of the picture: a low shot looking up, not a far shot where the kick is tiny); the camera may back off to TD.CAM_MAX_BIG
  TD.BIG_FRAME_H = 4.2; TD.CAM_MAX_BIG = 10;
  const bigFrameH = big => Math.min(TD.BIG_FRAME_H, big.h || 3);
  // Framing check with the real projection: both bodies (feet and head, 2.0 m: the flying kick lifts the body) must lie inside
  // TD.FRAME_SAFE of the frame. If not (the player far on the camera's side at the start of a long run-in, or the turn of the spin kick),
  // the look point moves towards the bodies and the camera backs off along its line (max TD.CAM_MAX), a few steps.
  TD.FRAME_SAFE = 0.85;
  const _f3 = new THREE.Vector3(), _r3 = new THREE.Vector3(), _u3 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const frameFix = (S, st, pp, tp, pos, look, dd) => {
    const cam = S.g.camera, tv = Math.tan((st.fov || cam.fov) * Math.PI / 360), th = tv * (cam.aspect || 1.6), big = S.plan.big, CAM_MAX = big ? TD.CAM_MAX_BIG : TD.CAM_MAX;
    const pts = [[pp.x, pp.y, pp.z], [pp.x, pp.y + 2.0, pp.z], [tp.x, tp.y, tp.z], [tp.x, tp.y + (big ? bigFrameH(big) : 1.9), tp.z]];
    for (let it = 0; it < 6; it++) {
      _f3.subVectors(look, pos).normalize(); _r3.crossVectors(_f3, UP).normalize(); _u3.crossVectors(_r3, _f3);
      let worst = 0, cx = 0, cy = 0, cz = 0;
      for (const q of pts) {
        const vx = q[0] - pos.x, vy = q[1] - pos.y, vz = q[2] - pos.z, z = vx * _f3.x + vy * _f3.y + vz * _f3.z;
        const sx = z > 0.1 ? Math.abs((vx * _r3.x + vy * _r3.y + vz * _r3.z) / (z * th)) : 9, sy = z > 0.1 ? Math.abs((vx * _u3.x + vy * _u3.y + vz * _u3.z) / (z * tv)) : 9;
        worst = Math.max(worst, sx, sy); cx += q[0]; cy += q[1]; cz += q[2];
      }
      if (worst <= TD.FRAME_SAFE || dd >= CAM_MAX - 1e-3) break;
      cx /= 4; cy /= 4; cz /= 4;
      const ox = pos.x - look.x, oy = pos.y - look.y, oz = pos.z - look.z, L = Math.hypot(ox, oz) || 1, grow = Math.min(CAM_MAX / L, 1 + Math.min(0.35, (worst - TD.FRAME_SAFE) * 0.6));
      look.set(look.x + (cx - look.x) * 0.5, look.y + (Math.min(cy, look.y + 0.3) - look.y) * 0.5, look.z + (cz - look.z) * 0.5);
      pos.set(look.x + ox * grow, look.y + oy, look.z + oz * grow); dd = Math.hypot(ox * grow, oz * grow);
    }
    return dd;
  };
  const _w = new THREE.Vector3(), _l = new THREE.Vector3();
  const RELAX = 0.6;   // margin factor of the relaxed pass (0.9 m around other characters, 0.45 m for the line of sight): never "ignore everybody"
  // where the player will be at scene progress p (0..1): the run-in line first, then the kick's start point + its body travel
  const SAMPLES = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
  const playerAt = (S, p, out) => {
    const plan = S.plan, R = S.run, t = p * (R.T + plan.c.dur);
    if (t < R.T) { const r = runAt(R, t); out.x = S.from.x + R.dx * r.s; out.z = S.from.z + R.dz * r.s; }
    else { const b = plan.body.at(Math.min(plan.c.dur, t - R.T)), w = rotY(plan.Y, b.x, b.z); out.x = plan.start.x + w.x; out.z = plan.start.z + w.z; }
    out.y = S.P.pos.y; return out;
  };
  // is variant i free (obstacles, and the other characters when useAvoid) at every sampled moment from progress p0 to the end?
  // [D 09/12] the two fighters may not hide each other: at the depth of the farther one, their centres are at least TD.PAIR_GAP m apart
  // across the picture (a shot from behind the target showed only the target, the kick hidden behind it)
  TD.PAIR_GAP = 0.6;
  const pairClear = (pos, a, b) => {
    const ax = a.x - pos.x, az = a.z - pos.z, bx = b.x - pos.x, bz = b.z - pos.z, da = Math.hypot(ax, az), db = Math.hypot(bx, bz);
    if (da < 0.1 || db < 0.1) return false;
    const ang = Math.acos(Math.max(-1, Math.min(1, (ax * bx + az * bz) / (da * db))));
    // (bodies that stand close together cannot be far apart in the picture: then at least 60 % of their real distance, i.e. the camera
    // about 37 deg or more off the line through them)
    return ang * Math.max(da, db) >= Math.min(TD.PAIR_GAP, 0.6 * Math.hypot(a.x - b.x, a.z - b.z)) - 1e-6;
  };
  TD.pairClear = pairClear;
  const variantFreeFrom = (S, i, p0, useAvoid, pair) => {
    const C = S.cam, W = S.g.world, T = S.plan.tpos || S.e.pos, pp = {};
    for (const p of SAMPLES) {
      if (p < p0 - 0.05) continue; playerAt(S, p, pp); shotWant(S, VARIANTS[i], p, pp, T, _w, _l);
      if (!camFree(W, _l, _w, C.avoid, useAvoid ? 1.25 : RELAX)) return false;
      if (pair && !pairClear(_w, pp, T)) return false;
    }
    return true;
  };
  // at the start of the scene: the first variant that is free along the whole scene (11 moments on the player's real path); the side
  // of the kick line the camera already is on is preferred
  TD.pickCamera = function (S) {
    const g = S.g, plan = S.plan, P = S.P, T = plan.tpos || S.e.pos, cp = g.camera.position;
    const C = S.cam = { side: 1, vi: -1, dead: false, span: 2, fov: S.pf.cam.fov, pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false, minDist: 1e9, maxDist: 0, cuts: 0, switches: 0 };
    C.side = (cp.x - (P.pos.x + T.x) / 2) * plan.kd.z - (cp.z - (P.pos.z + T.z) / 2) * plan.kd.x >= 0 ? 1 : -1;
    // the room the action takes: the run-in start, the kick's start, the end of its root motion, the target (+ where the kick shoves it)
    const end = rotY(plan.Y, plan.body.ex[plan.c.n - 1], plan.body.ez[plan.c.n - 1]);
    const pts = [[P.pos.x, P.pos.z], [plan.start.x, plan.start.z], [plan.start.x + end.x, plan.start.z + end.z], [T.x, T.z], [T.x + plan.kd.x * (S.pf.push || 0), T.z + plan.kd.z * (S.pf.push || 0)]];
    let ext = 0; for (const a of pts) for (const b of pts) ext = Math.max(ext, Math.hypot(a[0] - b[0], a[1] - b[1]));
    C.span = Math.min(6, Math.max(ext, plan.need || 0, 2)) + 1.2 + (plan.big ? plan.big.r : 0);   // (+ a big boss's body)   // (the run-in beyond 6 m is followed by the tracking, not framed whole)
    if (!S.run) {   // (plan-time dummy scene: the run-in the real scene would get)
      const rg = plan.gap, rp = S.run = runProfile(rg); S.from = { x: P.pos.x, z: P.pos.z };
      rp.dx = rg > 1e-4 ? (plan.start.x - P.pos.x) / rg : 0; rp.dz = rg > 1e-4 ? (plan.start.z - P.pos.z) / rg : 0;
    }
    C.avoid = actorsAround(S); C.useAvoid = true;
    // passes: everything; then the map's obstacles + the fighters not hiding each other (a party member near the lens is better than no
    // shot); last, the map's obstacles only (a fighter half hidden is better than no shot)
    for (const [useAvoid, pair] of [[true, true], [false, true], [true, false], [false, false]]) {
      for (let i = 0; i < VARIANTS.length && C.vi < 0; i++) if (variantFreeFrom(S, i, 0, useAvoid, pair)) C.vi = i;
      if (C.vi >= 0) { C.useAvoid = useAvoid; C.pair = pair; break; }
    }
    C.dead = C.vi < 0;   // no free camera anywhere around: no cinematic camera for this scene
    return C;
  };
  // the shot of this frame. The variant only changes when the current one is not free any more; the position is damped, and when
  // the damped position (or its line to the look point) is not free the camera is cut to the wanted one. Returns null = no shot.
  TD.shotNow = function (S, dt) {
    const C = S.cam; if (C.dead) return null;
    const W = S.g.world, total = S.run.T + S.plan.c.dur, p = clamp01(S.age / total);
    let v = VARIANTS[C.vi];
    const Tt = S.plan.tpos || S.e.pos;   // the camera frames the stage spot (where the target is carried to), the same as the choice of the shot did
    C.avoid = actorsAround(S);
    shotWant(S, v, p, S.P.pos, Tt, _w, _l);
    if (!camFree(W, _l, _w, C.avoid, C.useAvoid ? 1 : RELAX)) {
      let found = -1;
      // a variant that stays free for the REST of the scene (fewest cuts); else any that is free now (other characters first, then
      // only the map's obstacles)
      // (it must also pass the check of THIS frame, with the real positions: the prediction and the real path differ a little, and a
      // variant that fails right away would be switched again the next frame)
      const nowFree = (i, useAvoid) => { shotWant(S, VARIANTS[i], p, S.P.pos, Tt, _w, _l); return camFree(W, _l, _w, C.avoid, useAvoid ? 1 : RELAX); };
      for (const rest of [true, false]) {
        for (const useAvoid of [C.useAvoid, false]) {
          for (let i = 0; i < VARIANTS.length && found < 0; i++) if (i !== C.vi && nowFree(i, useAvoid) && (!rest || variantFreeFrom(S, i, p, useAvoid, C.pair))) found = i;
          if (found >= 0) { C.useAvoid = useAvoid; break; }
        }
        if (found >= 0) break;
      }
      if (found < 0) { C.dead = true; return null; }
      shotWant(S, VARIANTS[found], p, S.P.pos, Tt, _w, _l);
      C.vi = found; C.switches++; C.init = false;   // a new variant is a cut, not a swing through the obstacle
    }
    if (!C.init) { C.pos.copy(_w); C.look.copy(_l); C.init = true; }
    else {
      const dm = S.pf.cam.damp || 9, a = 1 - Math.exp(-dt * dm), b = 1 - Math.exp(-dt * (dm + 3)); C.pos.lerp(_w, a); C.look.lerp(_l, b);
      if (!camFree(W, C.look, C.pos, C.avoid, C.useAvoid ? 1 : RELAX)) { C.pos.copy(_w); C.look.copy(_l); C.cuts++; }
    }
    const dd = C.pos.distanceTo(C.look); C.minDist = Math.min(C.minDist, dd); C.maxDist = Math.max(C.maxDist, dd);
    return C;
  };

  // blended in 0.3 s and back to the normal camera in 0.45 s after the scene. The normal camera keeps running underneath
  // (its own smoothing starts each frame from where it left off, not from the blended position).
  // Field of view: the finisher's FOV is applied ONLY to the frame that is drawn (renderer.render hook: set, draw, put back), so no other
  // system ever reads or saves a changed camera.fov (parry.js's own slow-mo FOV punch saves and restores cam.fov around a perfect parry).
  const installFov = game => {
    // [D 10/12] mark on the renderer, not on the function: perf_d.js wraps renderer.render too, which hid a mark on the function, and
    // the two files then kept wrapping each other again (dozens of nested render calls after a minute)
    const r = game && game.renderer; if (!r || r._td || r.render._td) return;
    r._td = true;
    const R0 = r.render;
    r.render = function (scene, camera) {
      const f = TD.fovNow;
      if (f == null || camera !== game.camera || !(f > 1)) return R0.call(this, scene, camera);
      const old = camera.fov; camera.fov = f; camera.updateProjectionMatrix();
      try { return R0.call(this, scene, camera); } finally { camera.fov = old; camera.updateProjectionMatrix(); }
    };
    r.render._td = true;
  };
  const UC = G.updateCamera;
  const base = { p: new THREE.Vector3(), q: new THREE.Quaternion(), ok: false }, _m4 = new THREE.Matrix4(), _f = new THREE.Vector3(), _l2 = new THREE.Vector3();
  G.updateCamera = function (game, dt) {
    const cam = game.camera;
    installFov(game);
    if (TD.camW > 0 && base.ok) { cam.position.copy(base.p); cam.quaternion.copy(base.q); }
    if ((TD.scene || TD.camW > 0) && !game.paused && dt > 0 && TD.realDt > dt) dt = TD.realDt;   // the camera is part of the scene: real time
    const dir = UC(game, dt);
    try {
      const S = TD.scene, live = !!(S && S.cam && !S.cam.dead);
      // RESTORE_WORLD is over once the world runs at full speed again and the gameplay camera is back
      if (!S && TD.state === 'RESTORE_WORLD' && !(TD.camW > 0) && TD.slowF === 1) setState('NORMAL_COMBAT');
      // no free camera (or it died mid-scene): the normal game camera, at once, never a camera inside a wall
      const bi = S ? S.pf.cam.blendIn : 0.3, bo = TD.lastShot && TD.lastShot.blendOut || 0.45;
      TD.camW = live ? Math.min(1, TD.camW + dt / bi) : S ? 0 : Math.max(0, TD.camW - dt / bo);
      if (!(TD.camW > 0)) { base.ok = false; TD.fovNow = null; return dir; }
      base.p.copy(cam.position); base.q.copy(cam.quaternion); base.ok = true;
      const V = live ? TD.shotNow(S, dt) : TD.lastShot;
      if (!V) { TD.camW = 0; base.ok = false; TD.fovNow = null; return dir; }
      TD.fovNow = V.fov ? cam.fov + (V.fov - cam.fov) * ease(TD.camW) : null;
      // blend in "orbit space" around the look point (azimuth, distance and height each interpolated), not by lerping the positions:
      // a straight lerp from the normal camera behind the player to the side shot passes right through / next to the fighters
      const lk = V.look;
      let k = ease(TD.camW);
      const bx = base.p.x - lk.x, bz = base.p.z - lk.z, by = base.p.y - lk.y, ox = V.pos.x - lk.x, oz = V.pos.z - lk.z, oy = V.pos.y - lk.y;
      const d0 = Math.hypot(bx, bz), d1 = Math.hypot(ox, oz), a0 = Math.atan2(bx, bz), da = angD(Math.atan2(ox, oz), a0);
      const put = kk => {
        const a = a0 + da * kk, d = d0 + (d1 - d0) * kk;
        cam.position.set(lk.x + Math.sin(a) * d, lk.y + by + (oy - by) * kk, lk.z + Math.cos(a) * d);
        _f.set(0, 0, -1).applyQuaternion(base.q); _l2.copy(base.p).addScaledVector(_f, Math.max(d0, 3)).lerp(lk, kk);
        _m4.lookAt(cam.position, _l2, cam.up); cam.quaternion.setFromRotationMatrix(_m4);
      };
      put(k);
      // (map obstacles only: the normal camera always stands near the party. Near a wall the gameplay camera itself may sit closer than
      // the 0.28 m this check wants: the blend is then replaced by a straight cut to the cinematic shot)
      if (k < 1 && !camFree(game.world, lk, cam.position, null)) {   // the swing passes through / grazes an obstacle: cut
        if (S) { k = 1; TD.camW = 1; put(1); TD.fovNow = V.fov || null; } else { TD.camW = 0; base.ok = false; TD.fovNow = null; cam.position.copy(base.p); cam.quaternion.copy(base.q); return dir; }
      }
      if (![cam.position.x, cam.position.y, cam.position.z, cam.quaternion.x, cam.quaternion.w].every(Number.isFinite)) throw new Error('camera not finite');
      cam.getWorldDirection(dir);
    } catch (err) { TD.camW = 0; base.ok = false; TD.fovNow = null; cam.position.copy(base.p); cam.quaternion.copy(base.q); console.error('[takedown] camera', err); }
    return dir;
  };

  // test helper (browser / tests): open the old finisher offer on an entity as a perfect parry would
  TD.offer = function (e) { const b = G.Parry && G.Parry.b; if (!b) return false; b.R.Finisher.Open(b.playerView, b.view(e), false); return b.R.Finisher.HasOffer; };
})();
