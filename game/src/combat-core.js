// combat-core.js — unified combat core shared by the player, allies, enemies, summons and bosses.
//   DamageSystem   G.Combat.damage(target, hit)  — types, armour, resist, guard/parry/guard-break, poise → stagger,
//                  knockback (clamped), i-frames, per-attack de-duplication, needs-Lôn rule, status effects
//   HitboxSystem   swept arc / thrust / circle hitboxes against vertical-cylinder hurtboxes + line of sight;
//                  segment-vs-cylinder test for projectiles
//   MeleeAction    windup → active → recovery, combo window + input buffer, lunge, per-move pose curve
//   MOVESETS       data per weapon class (sword, axe, spear, hammer, fists, enemy blades) — combos, heavy,
//                  running attack, air plunge
//   POSES          keyframed combat poses used by human characters AND humanoid boss rigs (AnimationController)
//   Abilities      data-driven ability registry + per-owner AbilitySet (cooldown, cost, cast time, anim, sfx, vfx)
//   Status         burn / mark / regen (ticks, stacking rules)
//   CombatVFX      pooled slash arcs, sparks, damage numbers, world HP bars, hitstop, camera shake
// Combatant contract (duck-typed): id, team, pos(Vector3), radius, height, alive, hp, max, stats, invuln,
//   facingYaw(), setHp(v), applyKnock(nx,nz,mag), optional: guard, stagger(t), onDamaged(res), onZero(hit),
//   onParried(by), needsLon, passive, isPlayer, rig
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const C = G.Combat = { events: new G.Events(), managers: new Set(), freezeT: 0, seq: 1, MAX_KNOCK: 10 };
  C.TYPES = { PHYSICAL: 'physical', PROJECTILE: 'projectile', FIRE: 'fire', MAGIC: 'magic', EXPLOSION: 'explosion' };
  C.newId = () => C.seq++;
  C.stats = o => Object.assign({ maxHp: 20, armor: 0, defense: 0, atk: 1, atkSpeed: 1, moveSpeed: 1, kbRes: 0, poise: 20, resist: {} }, o || {});
  C.angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const _a = V3(0, 0, 0), _b = V3(0, 0, 0);

  // ------------------------------------------------------------------ combatant registry (all active fights)
  C.combatants = function () {
    const out = [];
    for (const m of C.managers) if (m.active) for (const e of m.entities) if (e.alive && e.team) out.push(e);
    return out;
  };
  C.enemiesOf = function (team, list) { return (list || C.allTargets()).filter(c => c.alive && c.team !== team && c.team !== 'neutral' && !c.passive); };
  // [Đợt 2 – A2-14] allTargets() was called 6+ times a frame (weapons, projectiles, lock-on, lonarmor, bossfight AI) and built a new array each time.
  // Cached per frame; the key (frame time + total entity count + extras) changes the moment anything is spawned, and every caller already skips
  // `!alive` entries, so a target that dies later in the same frame is harmless. ?nocombatcache / ?oldload = old behaviour.
  let _atList = null, _atTime = -1, _atKey = -1;
  C.allTargets = function () {
    const g = G.game;
    if (g && G.A2 && !G.A2.off('nocombatcache')) {
      let key = 0; for (const m of C.managers) if (m.active) key += 1 + m.entities.length * 3; if (g.weapons) key += 7919 * g.weapons.extra.length;
      if (_atList && _atTime === g.time && _atKey === key) return _atList;
      _atTime = g.time; _atKey = key;
    }
    const out = C.combatants(); if (g && g.weapons) { out.push(g.weapons.playerC); for (const e of g.weapons.extra) if (e.alive) out.push(e); }
    _atList = out; return out;
  };

  // ------------------------------------------------------------------ DAMAGE SYSTEM
  // hit: { id, amount, type, source, from(Vector3), knock, poise, guardBreak, unblockable, byPlayer, burn, crit,
  //        point(Vector3), ignoreIframes, capFrac, hitstop, kind }
  C.damage = function (target, hit) {
    if (!target || !target.alive || target.passive) return null;
    if (target.fight && target.fight.paused) return null;
    const src = hit.source;
    if (src && src.team && target.team === src.team) return null;
    if (hit.id) { // one attack instance damages each target once
      const m = target._hitIds || (target._hitIds = new Map());
      if (m.has(hit.id)) return null;
      m.set(hit.id, 1); if (m.size > 48) m.delete(m.keys().next().value);
    }
    const res = { target, hit, dmg: 0, blocked: false, parried: false, broke: false, evaded: false, staggered: false };
    if ((target.invuln || 0) > 0 && !hit.ignoreIframes) { res.evaded = true; C.vfx.evade(target); C.events.emit('evade', res); return res; }
    if (C.preResolve) { const pr = C.preResolve(target, hit, res); if (pr) return pr; } /* [C] parry.js (RE parry) decides here: swallowed hit = res.parried, 0 dmg */
    if (target.takeRaw) { target.takeRaw(hit); C.vfx.hit(target, hit, res); return res; } // dummies & props
    const type = hit.type || 'physical';
    let a = Math.max(0, hit.amount || 0);
    if (target.status && target.status.mark) a *= 1.25;                       // Chôn's mark
    // ---- guard (shield / weapon block) with directional arc, parry window, stamina cost, guard break
    const gd = target.guard;
    if (gd && gd.active && !hit.unblockable && hit.from) {
      const fy = target.facingYaw(), dx = hit.from.x - target.pos.x, dz = hit.from.z - target.pos.z, d = Math.hypot(dx, dz) || 1;
      if ((dx * Math.sin(fy) + dz * Math.cos(fy)) / d >= gd.arcCos) {
        if (gd.parryT > 0 && type !== 'explosion') {
          res.parried = true; C.vfx.parry(target, hit);
          if (src && src.onParried) src.onParried(target);
          target.onGuard && target.onGuard(res); C.events.emit('parry', res); return res;
        }
        const red = gd.reduce[type] != null ? gd.reduce[type] : gd.reduce.default;
        const cost = a * gd.costMul * (hit.guardBreak ? 1 + hit.guardBreak : 1);
        const ok = target.spendGuard ? target.spendGuard(cost) : true;
        if (!ok || (hit.guardBreak || 0) > (gd.stability || 1)) { res.broke = true; a *= 0.6; C.vfx.guardBreak(target); }
        else { res.blocked = true; a *= 1 - red; C.vfx.block(target, hit); }
        target.onGuard && target.onGuard(res);
      }
    }
    // ---- armour, flat defence, damage-type resistance, legacy multiplier
    const st = target.stats || {};
    const armor = st.armor || 0; a *= 1 - Math.min(0.75, armor / (armor + 40));
    const rs = st.resist && st.resist[type]; if (rs != null) a *= rs;
    if (target.armorMul) a *= target.armorMul;
    if (a > 0) a = Math.max(res.blocked ? 0 : 0.5, a - (st.defense || 0));
    a = Math.min(a, target.max * (hit.capFrac || 0.45));                     // no one-shots
    if (target.needsLon && !hit.byPlayer && target.hp - a < 1) a = Math.max(0, target.hp - 1); // story rule
    if (target.minHp != null && target.hp - a < target.minHp) a = Math.max(0, target.hp - target.minHp);
    target.setHp(target.hp - a); res.dmg = a;
    if (a > 0 && target.iframesOnHit) target.invuln = Math.max(target.invuln || 0, target.iframesOnHit);
    // ---- poise → stagger
    if (!res.blocked && !res.parried && (hit.poise || 0) > 0 && (st.poise || 0) > 0 && target.stagger) {
      target.poiseCur = (target.poiseCur == null ? st.poise : target.poiseCur) - hit.poise * (1 - (st.kbRes || 0) * 0.5);
      if (target.poiseCur <= 0) { target.poiseCur = st.poise; res.staggered = true; target.stagger(Math.min(1.1, 0.45 + hit.poise * 0.015)); }
    }
    if (res.broke && target.stagger) { res.staggered = true; target.stagger(1.0, true); }
    // ---- knockback (scaled by resistance, clamped)
    const k = (hit.knock || 0) * (1 - (st.kbRes || 0)) * (res.blocked ? 0.35 : 1);
    if (k > 0.15 && hit.from && target.applyKnock) {
      const dx = target.pos.x - hit.from.x, dz = target.pos.z - hit.from.z, d = Math.hypot(dx, dz) || 1;
      target.applyKnock(dx / d, dz / d, Math.min(C.MAX_KNOCK, k));
    }
    if (hit.burn && a > 0 && !res.blocked) C.status.apply(target, 'burn', { t: hit.burn, dps: hit.burnDps || 1.2, src, byPlayer: hit.byPlayer });
    if (target.lastHitByPlayer !== undefined || target.needsLon) target.lastHitByPlayer = !!hit.byPlayer;
    target.onDamaged && target.onDamaged(res);
    C.vfx.hit(target, hit, res);
    if (!res.blocked && a > 0) { const hs = hit.hitstop != null ? hit.hitstop : (a >= 9 || res.staggered || hit.crit ? 0.06 : a >= 5 ? 0.03 : 0); if (hs) C.hitstop(hs); }
    if (target.fight) target.fight.hudDirty = true;
    C.events.emit('damage', res);
    if (target.hp <= 0 && target.alive && target.onZero) target.onZero(hit);
    return res;
  };
  // short global freeze of combat motion on heavy impacts (capped so it never feels laggy)
  C.hitstop = t => { C.freezeT = Math.min(0.09, Math.max(C.freezeT, t)); };
  C.timeScale = () => (C.freezeT > 0 ? 0.05 : 1);

  // ------------------------------------------------------------------ HITBOX SYSTEM (hurtbox = vertical cylinder)
  const vOverlap = (t, y0, y1) => t.pos.y < y1 && t.pos.y + t.height > y0;
  C.los = function (from, t) {
    const W = G.game && G.game.world; if (!W) return true;
    _a.set(from.x, from.y, from.z); _b.set(t.pos.x, t.pos.y + Math.min(1.2, t.height * 0.55), t.pos.z);
    return W.lineClear(_a, _b);
  };
  // arc sweep between relative angles r0..r1 (radians, 0 = facing, + = owner's left), radius range
  C.hitArc = function (o, yaw, t, r0, r1, range, y0, y1) {
    const dx = t.pos.x - o.pos.x, dz = t.pos.z - o.pos.z, d = Math.hypot(dx, dz);
    if (d - t.radius > range || !vOverlap(t, o.pos.y + y0, o.pos.y + y1)) return false;
    if (d < t.radius + 0.35) return true; // overlapping bodies
    const rel = C.angDiff(yaw, Math.atan2(dx, dz)), tol = Math.asin(Math.min(1, t.radius / d));
    const lo = Math.min(r0, r1) - tol, hi = Math.max(r0, r1) + tol;
    return rel >= lo && rel <= hi;
  };
  // thrust: capsule from owner forward, length len, half-width w
  C.hitThrust = function (o, yaw, t, len, w, y0, y1) {
    if (!vOverlap(t, o.pos.y + y0, o.pos.y + y1)) return false;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), dx = t.pos.x - o.pos.x, dz = t.pos.z - o.pos.z;
    const along = G.clamp(dx * fx + dz * fz, 0, len), px = dx - fx * along, pz = dz - fz * along;
    return Math.hypot(px, pz) <= t.radius + w && dx * fx + dz * fz > -t.radius;
  };
  C.hitCircle = function (cx, cy, cz, r, t, h) {
    return Math.hypot(t.pos.x - cx, t.pos.z - cz) <= r + t.radius && t.pos.y < cy + (h || 2) && t.pos.y + t.height > cy - 0.6;
  };
  // projectile segment p0→p1 (radius pr) vs cylinder: returns true on contact
  C.segCylinder = function (p0, p1, t, pr) {
    const sx = p1.x - p0.x, sz = p1.z - p0.z, l2 = sx * sx + sz * sz;
    let u = l2 > 1e-8 ? ((t.pos.x - p0.x) * sx + (t.pos.z - p0.z) * sz) / l2 : 0; u = G.clamp(u, 0, 1);
    const cx = p0.x + sx * u, cz = p0.z + sz * u, cy = p0.y + (p1.y - p0.y) * u;
    return Math.hypot(t.pos.x - cx, t.pos.z - cz) <= t.radius + pr && cy >= t.pos.y - pr && cy <= t.pos.y + t.height + pr;
  };

  // ------------------------------------------------------------------ MOVESETS (data, degrees for arcs)
  // phase timings in seconds (scaled by attack speed), arc [from,to] deg (+ = left), range = weapon reach + add,
  // mul = damage multiplier, knock, poise, guardBreak level, lunge = forward speed during active, stamina cost
  const D = Math.PI / 180;
  const mv = o => Object.assign({ shape: 'arc', windup: 0.12, active: 0.12, recovery: 0.25, arc: [-60, 60], rangeAdd: 0, mul: 1, knock: 3, poise: 10, y0: 0, y1: 2.2, combo: [0.3, 1], stamina: 6, type: 'physical' }, o);
  C.MOVESETS = {
    sword: {
      light: [
        // light hits barely push (knock 1.2) and step forward (lunge) so the combo stays connected
        mv({ name: 'Chém ngang', pose: 'slashR', arc: [-70, 55], knock: 1.2, poise: 10, stamina: 6, lunge: 2.5 }),
        mv({ name: 'Chém ngược', pose: 'slashL', arc: [60, -60], knock: 1.2, poise: 10, stamina: 6, lunge: 2.5 }),
        mv({ name: 'Bổ dọc (kết thúc)', pose: 'overhead', windup: 0.2, active: 0.1, recovery: 0.38, arc: [-18, 18], rangeAdd: 0.4, mul: 1.7, knock: 7, poise: 26, stamina: 10, finisher: true })
      ],
      heavy: mv({ name: 'Chém mạnh', pose: 'heavySlash', windup: 0.42, active: 0.16, recovery: 0.4, arc: [-85, 85], rangeAdd: 0.3, mul: 2.1, knock: 8, poise: 34, guardBreak: 1, stamina: 18 }),
      run: mv({ name: 'Lao tới đâm', pose: 'lunge', shape: 'thrust', windup: 0.08, active: 0.2, recovery: 0.3, rangeAdd: 1.0, width: 0.45, mul: 1.35, knock: 6, poise: 18, lunge: 9, stamina: 10 }),
      air: mv({ name: 'Bổ từ trên không', pose: 'plunge', shape: 'circle', windup: 0.1, active: 0.12, recovery: 0.35, radius: 2.0, ahead: 0.8, mul: 1.6, knock: 6, poise: 24, stamina: 10 })
    },
    axe: {
      light: [
        mv({ name: 'Bổ rìu phải', pose: 'slashR', windup: 0.24, active: 0.14, recovery: 0.36, arc: [-55, 40], mul: 1, knock: 2, poise: 20, guardBreak: 1, stamina: 9, lunge: 2 }),
        mv({ name: 'Bổ rìu trái', pose: 'slashL', windup: 0.22, active: 0.14, recovery: 0.36, arc: [45, -50], mul: 1, knock: 2, poise: 20, guardBreak: 1, stamina: 9, lunge: 2 }),
        mv({ name: 'Bổ phá thế', pose: 'overhead', windup: 0.32, active: 0.1, recovery: 0.5, arc: [-15, 15], rangeAdd: 0.3, mul: 1.6, knock: 9, poise: 40, guardBreak: 2, stamina: 14, finisher: true })
      ],
      heavy: mv({ name: 'Xoáy rìu', pose: 'spin', windup: 0.45, active: 0.36, recovery: 0.45, arc: [-180, 180], mul: 1.6, knock: 9, poise: 36, guardBreak: 2, stamina: 22 }),
      run: mv({ name: 'Húc rìu', pose: 'lunge', shape: 'thrust', windup: 0.12, active: 0.2, recovery: 0.4, rangeAdd: 0.8, width: 0.55, mul: 1.3, knock: 8, poise: 26, lunge: 8, guardBreak: 1, stamina: 12 }),
      air: mv({ name: 'Bổ rìu từ trên', pose: 'plunge', shape: 'circle', windup: 0.12, active: 0.12, recovery: 0.45, radius: 2.2, ahead: 0.9, mul: 1.8, knock: 8, poise: 34, guardBreak: 1, stamina: 12 })
    },
    spear: {
      light: [
        mv({ name: 'Đâm', pose: 'thrust', shape: 'thrust', windup: 0.12, active: 0.1, recovery: 0.24, width: 0.32, mul: 1, knock: 1.2, poise: 8, stamina: 5 }),
        mv({ name: 'Đâm nhanh', pose: 'thrust', shape: 'thrust', windup: 0.1, active: 0.1, recovery: 0.22, width: 0.32, mul: 1, knock: 1.2, poise: 8, stamina: 5 }),
        mv({ name: 'Đâm xuyên', pose: 'lunge', shape: 'thrust', windup: 0.2, active: 0.14, recovery: 0.38, rangeAdd: 1.0, width: 0.4, mul: 1.6, knock: 6, poise: 20, lunge: 5, stamina: 9, finisher: true })
      ],
      heavy: mv({ name: 'Quét giáo', pose: 'heavySlash', windup: 0.38, active: 0.2, recovery: 0.42, arc: [-100, 100], rangeAdd: -0.4, mul: 1.5, knock: 7, poise: 24, stamina: 16 }),
      run: mv({ name: 'Xung phong', pose: 'lunge', shape: 'thrust', windup: 0.06, active: 0.24, recovery: 0.3, rangeAdd: 0.8, width: 0.4, mul: 1.5, knock: 7, poise: 22, lunge: 10, stamina: 10 }),
      air: mv({ name: 'Cắm giáo', pose: 'plunge', shape: 'circle', windup: 0.1, active: 0.12, recovery: 0.4, radius: 1.6, ahead: 1.2, mul: 1.7, knock: 5, poise: 22, stamina: 10 })
    },
    hammer: {
      light: [
        mv({ name: 'Nện búa', pose: 'slam', shape: 'circle', windup: 0.34, active: 0.08, recovery: 0.42, radius: 1.9, ahead: 1.3, mul: 1, knock: 7, poise: 28, guardBreak: 1, stamina: 11 }),
        mv({ name: 'Vung búa', pose: 'slashL', windup: 0.28, active: 0.16, recovery: 0.42, arc: [60, -60], mul: 1, knock: 7, poise: 24, stamina: 11 }),
        mv({ name: 'Nện địa chấn', pose: 'slam', shape: 'circle', windup: 0.42, active: 0.1, recovery: 0.6, radius: 3.0, ahead: 1.0, mul: 1.5, knock: 9, poise: 45, guardBreak: 2, stamina: 16, finisher: true, shake: 0.12 })
      ],
      heavy: mv({ name: 'Đập đất', pose: 'slam', shape: 'circle', windup: 0.6, active: 0.1, recovery: 0.6, radius: 3.4, ahead: 0, mul: 1.8, knock: 10, poise: 50, guardBreak: 2, stamina: 24, shake: 0.18 }),
      run: mv({ name: 'Húc búa', pose: 'lunge', shape: 'thrust', windup: 0.12, active: 0.2, recovery: 0.45, rangeAdd: 0.6, width: 0.6, mul: 1.2, knock: 9, poise: 30, lunge: 7, stamina: 12 }),
      air: mv({ name: 'Búa rơi', pose: 'plunge', shape: 'circle', windup: 0.12, active: 0.12, recovery: 0.55, radius: 2.8, ahead: 0.6, mul: 1.9, knock: 10, poise: 45, guardBreak: 1, stamina: 14, shake: 0.15 })
    },
    fists: {
      light: [
        mv({ name: 'Đấm', pose: 'thrust', shape: 'thrust', windup: 0.08, active: 0.08, recovery: 0.18, width: 0.35, mul: 1, knock: 1, poise: 5, stamina: 3 }),
        mv({ name: 'Đấm trái', pose: 'thrust', shape: 'thrust', windup: 0.08, active: 0.08, recovery: 0.18, width: 0.35, mul: 1, knock: 1, poise: 5, stamina: 3 }),
        mv({ name: 'Đấm móc', pose: 'overhead', windup: 0.16, active: 0.1, recovery: 0.3, arc: [-20, 20], mul: 1.6, knock: 5, poise: 14, stamina: 6, finisher: true })
      ],
      heavy: mv({ name: 'Đấm mạnh', pose: 'heavySlash', windup: 0.35, active: 0.12, recovery: 0.4, arc: [-40, 40], mul: 2, knock: 6, poise: 18, stamina: 12 }),
      run: mv({ name: 'Húc vai', pose: 'lunge', shape: 'thrust', windup: 0.06, active: 0.2, recovery: 0.3, rangeAdd: 0.6, width: 0.5, mul: 1.3, knock: 6, poise: 15, lunge: 9, stamina: 8 }),
      air: mv({ name: 'Dậm xuống', pose: 'plunge', shape: 'circle', windup: 0.1, active: 0.1, recovery: 0.3, radius: 1.6, ahead: 0.6, mul: 1.4, knock: 5, poise: 15, stamina: 8 })
    }
  };
  // weapon item -> class (+ per-weapon numbers stay in G.WEAPONS)
  C.weaponClass = function (id) {
    const w = id && G.WEAPONS && G.WEAPONS[id];
    if (!w) return 'fists';
    return w.cls || (w.mesh === 'axe' ? 'axe' : w.mesh === 'spear' ? 'spear' : w.mesh === 'hammer' ? 'hammer' : w.kind === 'melee' ? 'sword' : w.kind);
  };

  // [E] Enemy-only pacing. Copies are made per action; neither player moves nor shared data are mutated.
  C.enemyRhythmOn = !(typeof location !== 'undefined' && /[?&]oldenemyai\b/.test(location.search || ''));
  C.weightedMoveOn = !(typeof location !== 'undefined' && /[?&]oldmove\b/.test(location.search || ''));
  C.playerMove = function (move, speed) {
    if (!C.weightedMoveOn) return move;
    const names = { slashR: 'Sword_Regular_A', slashL: 'Sword_Regular_B', overhead: 'Sword_Regular_C', heavySlash: 'Sword_Attack', thrust: 'Punch_Jab', slam: 'Sword_Regular_C', spin: 'Sword_Regular_Combo' };
    const c = G.ClipContacts && G.ClipContacts[names[move.pose]];
    if (!c || !c.contact || !c.contact.length) return move;
    const follow = G.clamp(c.followEnd - c.contact[c.contact.length - 1], .06, .1) * (speed || 1);
    // Move follow into the existing recovery budget: dodge/parry/chaining unlock at the same time.
    return Object.assign({}, move, { sourceMove: move, follow, recovery: Math.max(.001, move.recovery - follow), playerFollow: true });
  };
  C.ENEMY_MOVESETS = {
    soldier: { windup: 0.8, active: 0.25, follow: 0.2, recovery: 0.75, rest: [1.2, 2], maxChain: 1 },
    zoro: { windup: 0.55, active: 0.22, follow: 0.18, recovery: 0.6, rest: [0.8, 1.4], maxChain: 2 }
  };
  const ENEMY_CLIPS = { slashR: 'Sword_Regular_A', slashL: 'Sword_Regular_B', overhead: 'Sword_Regular_C',
    heavySlash: 'Sword_Attack', thrust: 'Punch_Jab', lunge: 'Sword_Dash', slam: 'Sword_Regular_C', spin: 'Sword_Regular_Combo' };
  C.enemyMove = function (owner, move) {
    const p = owner.enemyRhythm, rig = owner.rig, A = rig && rig.act;
    let clip = ENEMY_CLIPS[move.pose];
    // Match BossRig.setPose's existing mapping, including its loaded-clip fallbacks.
    if (A) {
      const has = n => !!(n && rig.clips && rig.clips[n]);
      if (/^(slashR|heavySlash|punch|attack)$/.test(move.pose)) clip = A.attack;
      else if (/^(slashL|spin|combo)$/.test(move.pose)) clip = has(A.combo) ? A.combo : A.attack;
      else if (/^(overhead|slam)$/.test(move.pose)) clip = has(A.windup) && G.ClipContacts && G.ClipContacts[A.windup] ? A.windup : A.attack;
      else if (move.pose === 'thrust') clip = has(A.punch) ? A.punch : A.attack;
      else if (move.pose === 'lunge') clip = has(A.split) ? A.split : A.attack;
    }
    const c = G.ClipContacts && G.ClipContacts[clip];
    const out = Object.assign({}, move, { windup: p.windup, active: p.active, follow: p.follow, recovery: p.recovery, enemyRhythm: true, clip });
    // ClipPhase stretches the anticipation to windup, then activeStart..aEnd to active.
    // Keep the approved real-time pacing; locate the contact INSIDE that remapped interval.
    if (c && c.contact && c.contact.length) {
      const end = c.contact.length > 1 ? c.followEnd : Math.min(c.followEnd, 2 * c.contact[0] - c.activeStart);
      if (end > c.activeStart) out.contactK = G.clamp((c.contact[0] - c.activeStart) / (end - c.activeStart), 0.001, 0.999);
    }
    return out;
  };

  // ------------------------------------------------------------------ MELEE ACTION (one move instance)
  class MeleeAction {
    // owner: combatant with pos, facingYaw(), team, setPose(name,k), moveBy(dx,dz) ; opt: {dmg, reach, speed, knockMul, burn, byPlayer, onWhiff}
    constructor(owner, move, opt) {
      this.owner = owner; this.move = move; this.opt = opt || {}; this.id = C.newId();
      this.speed = (opt && opt.speed) || 1; this.t = 0; this.hitAny = false; this.done = false; this.queued = false;
      this.prevRel = move.arc ? move.arc[0] * D : 0; this.fired = false;
      this.total = move.windup + move.active + (move.follow || 0) + move.recovery;
      this.yaw = owner.facingYaw();
      if (C.onTelegraph) C.onTelegraph(this); /* [C] parry.js cue: swing starts (C# MeleeAction.OnAttackTelegraph) */
    }
    get phase() { const m = this.move, t = this.t; return t < m.windup ? 'windup' : t < m.windup + m.active ? 'active' : t < m.windup + m.active + (m.follow || 0) ? 'follow' : 'recovery'; }
    get phaseK() {
      const m = this.move, p = this.phase;
      const start = p === 'windup' ? 0 : p === 'active' ? m.windup : p === 'follow' ? m.windup + m.active : m.windup + m.active + (m.follow || 0);
      return G.clamp((this.t - start) / (m[p] || 1), 0, 1);
    }
    // normalised pose time: 0..1/3 windup, 1/3..2/3 active, 2/3..1 recovery
    poseK() {
      const m = this.move, t = this.t;
      // Preserve the procedural strike's old thirds. Follow uses the first half of its return;
      // D's rigs use phase/phaseK directly and scrub the measured follow-through instead.
      if (m.follow) {
        const p = this.phase, k = this.phaseK;
        return p === 'windup' ? k / 3 : p === 'active' ? (1 + k) / 3 : p === 'follow' ? 2 / 3 + k / 6 : 5 / 6 + k / 6;
      }
      if (t < m.windup) return t / m.windup / 3;
      if (t < m.windup + m.active) return 1 / 3 + (t - m.windup) / m.active / 3;
      return 2 / 3 + Math.min(1, (t - m.windup - m.active) / m.recovery) / 3;
    }
    // chaining is allowed once the strike is over (recovery), until the end of the move
    inComboWindow() { const m = this.move, r = (this.t - m.windup - m.active - (m.playerFollow ? 0 : m.follow || 0)) / (m.recovery + (m.playerFollow ? m.follow : 0)); return r >= 0 && r <= m.combo[1]; }
    extendRecovery(seconds) { this.move = Object.assign({}, this.move, { recovery: this.move.recovery + seconds * this.speed }); this.total += seconds * this.speed; }
    deflect(pose) {
      if (this.deflected || this.done) return;
      this.deflected = true; this.hitAny = true; this.recoilPose = pose || 'recoil_blocked';
      this.extendRecovery(0.5);
      this.t = this.move.windup + this.move.active + (this.move.follow || 0);
    }
    update(dt, targets) {
      if (this.done) return false;
      const m = this.move, o = this.owner;
      const prevT = this.t; this.t += dt * this.speed;
      const nextT = this.t, activeEnd = m.windup + m.active;
      // Sample a crossed active boundary while phase is still active. Never resolve damage
      // with a follow/recovery pose, even when a slow frame crosses the entire strike.
      if (m.enemyRhythm && prevT < activeEnd && this.t >= activeEnd) this.t = activeEnd - 1e-8;
      if (this.t < m.windup) this.yaw = o.facingYaw(); // can still turn during windup
      if (this.t < m.windup && C.onTelegraph) C.onTelegraph(this); /* [C] parry.js cue: windup frames, cue once when <= 0.45 s to the strike */
      if (o.setPose) o.setPose(this.recoilPose || m.pose, this.recoilPose ? this.phaseK : this.poseK(), this);
      const a0 = m.windup, a1 = m.windup + m.active;
      if (!this.deflected && this.t >= a0 && prevT < a1) {
        if (!this.fired) { this.fired = true; C.vfx.swing(o, m, this); }
        // lunge forward, but stop at body contact with any opponent in front (never walk through them)
        const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw);
        const blocked = m.lunge && targets.some(t => t !== o && t.alive && t.team !== o.team && !t.passive && (() => {
          const dx = t.pos.x - o.pos.x, dz = t.pos.z - o.pos.z, d = Math.hypot(dx, dz);
          return d < (t.radius || 0.4) + (o.radius || 0.4) + 0.35 && (dx * sx + dz * sz) > 0;
        })());
        if (m.lunge && !blocked) {
          if (o.lungeVel) o.lungeVel(Math.sin(this.yaw) * m.lunge, Math.cos(this.yaw) * m.lunge);
          else if (o.moveBy) { const step = m.enemyRhythm ? Math.max(0, Math.min(nextT, a1) - Math.max(prevT, a0)) : dt * this.speed; o.moveBy(Math.sin(this.yaw) * m.lunge * step, Math.cos(this.yaw) * m.lunge * step); }
        }
        const p = G.clamp((this.t - a0) / m.active, 0, 1);
        const reach = (this.opt.reach || 2.6) + (m.rangeAdd || 0);
        let rel = 0;
        if (m.shape === 'arc') {
          const ck = m.contactK;
          rel = (ck && m.arc[0] * m.arc[1] < 0 ? (p < ck ? m.arc[0] * (1 - p / ck) : m.arc[1] * (p - ck) / (1 - ck)) : m.arc[0] + (m.arc[1] - m.arc[0]) * p) * D;
        }
        for (const t of targets) {
          if (t === o || !t.alive || t._hitIds && t._hitIds.has(this.id)) continue;
          let hit = false;
          if (m.shape === 'arc') hit = C.hitArc(o, this.yaw, t, this.prevRel, rel, reach, m.y0, m.y1);
          else if (m.shape === 'thrust') hit = C.hitThrust(o, this.yaw, t, reach * Math.max(0.35, p), m.width || 0.35, m.y0, m.y1);
          else if (m.shape === 'circle') { if (p >= 0.01 || this.t >= a0) { const cx = o.pos.x + Math.sin(this.yaw) * (m.ahead || 0), cz = o.pos.z + Math.cos(this.yaw) * (m.ahead || 0); hit = C.hitCircle(cx, o.pos.y, cz, m.radius, t, 2.2); } }
          if (!hit) continue;
          _a.set(o.pos.x, o.pos.y + 1.2, o.pos.z);
          if (!C.los(_a, t)) continue; // never through walls
          const base = (this.opt.dmg || 4) * m.mul * (o.stats ? o.stats.atk : 1);
          const crit = !!(this.opt.critChance && Math.random() < this.opt.critChance);
          const r = C.damage(t, { id: this.id, amount: base * (crit ? 1.5 : 1), crit, type: m.type, source: o, from: o.pos, knock: m.knock * (this.opt.knockMul || 1), poise: m.poise, guardBreak: m.guardBreak, byPlayer: !!this.opt.byPlayer, burn: this.opt.burn, kind: m.name });
          if (r) { if (!m.enemyRhythm || !r.evaded) this.hitAny = true; if (this.opt.onHit) this.opt.onHit(r); }
          if (m.enemyRhythm && (this.done || this.deflected)) break;
        }
        if (m.shape === 'circle' && !this._slamFx && this.t >= a0) { this._slamFx = true; C.vfx.slam(o, m, this.yaw); }
        this.prevRel = rel;
      }
      if (m.enemyRhythm && !this.done && !this.deflected) this.t = nextT;
      if (prevT < a1 && this.t >= a1 && !this.hitAny && this.opt.onWhiff) this.opt.onWhiff(this);
      if (m.enemyRhythm && !this.done && o.setPose) o.setPose(this.recoilPose || m.pose, this.recoilPose ? this.phaseK : this.poseK(), this);
      if (this.t >= this.total) this.done = true;
      return !this.done;
    }
    // the owner is hit hard / staggered: the move is interrupted
    cancel() { this.done = true; }
  }
  C.MeleeAction = MeleeAction;

  // [E step 5] One clock for boss anticipation, clip contact(s), follow and punish window.
  // Unmeasured bespoke/procedural clips use an explicit contact fraction, never an invented UAL clip.
  C.bossRhythmOn = !(typeof location !== 'undefined' && /[?&]oldbossai\b/.test(location.search || ''));
  C.inMoveRange = (move, distance) => !move.range || distance >= move.range[0] && distance <= move.range[1];
  class BossAction {
    constructor(owner, spec) {
      this.owner = owner; this.spec = spec; this.id = C.newId(); this.t = 0; this.speed = 1; this.done = false; this.hitAny = false; this.fired = new Set();
      const rig = owner.rig, clip = spec.clip || (rig.act && rig.act[spec.trigger]);
      const measured = G.ClipContacts && G.ClipContacts[clip];
      const len = spec.strike || .45, prep = spec.prep || .6;
      const contacts = measured && measured.contact && measured.contact.length ? measured.contact.map(t => t / measured.dur * len) : [len * (spec.contact == null ? .45 : spec.contact)];
      const start = contacts[0], end = Math.max(start + .02, measured ? measured.followEnd / measured.dur * len : len * .75);
      this.clip = clip; this.measured = !!measured; this.prep = prep; this.strike = len;
      this.contacts = contacts.map(t => prep + t);
      this.move = { windup: prep + start, active: Math.max(.02, spec.active || end - start), follow: spec.follow == null ? Math.max(.12, len - end) : spec.follow, recovery: spec.recovery || .8, unblockable: !!spec.unblockable };
      this.total = this.move.windup + this.move.active + this.move.follow + this.move.recovery;
      this.yaw = owner.yaw; this.phase = 'windup'; this.phaseK = 0;
      this.drive = C.bossClipDriveOn && measured && rig && rig.once && rig.mixer && rig.clips && rig.clips[clip] ? C.bossClipKnots(measured, this, spec, rig, clip) : null;
      if (spec.charge) rig.trigger(spec.charge, prep);
      if (spec.onStart) spec.onStart(this);
      this.cue();
    }
    cue() { if (C.onTelegraph && this.phase === 'windup') C.onTelegraph(this); }
    phaseAt(t) { const m = this.move; return t < m.windup ? 'windup' : t < m.windup + m.active ? 'active' : t < m.windup + m.active + m.follow ? 'follow' : 'recovery'; }
    sample(t) {
      this.t = t; this.phase = this.phaseAt(t); const m = this.move;
      const s = this.phase === 'windup' ? 0 : this.phase === 'active' ? m.windup : this.phase === 'follow' ? m.windup + m.active : m.windup + m.active + m.follow;
      this.phaseK = G.clamp((t - s) / m[this.phase], 0, 1);
    }
    update(dt) {
      if (this.done) return false;
      const o = this.owner, s = this.spec, before = this.t, end = Math.min(this.total, before + dt), m = this.move;
      if (this.phase === 'windup' && o.target) {
        const half = m.windup * .5, to = Math.min(end, m.windup);
        const budget = (Math.max(0, Math.min(to, half) - before) * 90 + Math.max(0, to - Math.max(before, half)) * 30) * Math.PI / 180 * (s.turnMul || 1);
        const want = Math.atan2(o.target.pos.x - o.pos.x, o.target.pos.z - o.pos.z);
        o.yaw += G.clamp(C.angDiff(o.yaw, want), -budget, budget); this.yaw = o.yaw;
      } else o.yaw = this.yaw;
      o.moveSpeed = 0;
      if (!this.triggered && end >= this.prep) { this.triggered = true;
        if (s.trigger && this.drive) { const T = o.rig.timers; if (T) { T[s.trigger] = this.strike; T[s.trigger + '_max'] = this.strike; } }   // [D] the clip itself is driven below
        else if (s.trigger) o.rig.trigger(s.trigger, this.strike); }
      const driveClip = time => { if (this.drive) { C.bossClipDrive(this, time); return; } const r=o.rig; if(this.clip && r.one && r.one.getClip && r.one.getClip().name===this.clip) { r.one.paused=true; r.one.time=G.clamp((time-this.prep)/this.strike,0,.999)*r.one.getClip().duration; r.oneT=.12; } };
      for (let i = 0; i < this.contacts.length; i++) if (!this.fired.has(i) && end >= this.contacts[i]) {
        this.fired.add(i); this.sample(this.contacts[i]);
        driveClip(this.t);
        if (s.contactHit) { const hit = s.contactHit(this, i); if (hit) this.hitAny = true; }
        if (this.done || !o.alive || o.passive) return false;
      }
      const activeDt = Math.max(0, Math.min(end, m.windup + m.active) - Math.max(before, m.windup));
      if (activeDt && s.activeTick) { this.sample(Math.min(end, m.windup + m.active - 1e-8)); if (s.activeTick(activeDt, this)) this.hitAny = true; }
      if (this.done) return false;
      if (!this.recovered && end >= m.windup + m.active) {
        this.recovered = true;
        if (!this.hitAny && s.punishMiss !== false) { m.recovery += .3; this.total += .3; }
      }
      this.sample(end); this.cue(); driveClip(end);
      if (s.poseTick) s.poseTick(this);
      if (end >= this.total) { this.done = true; if (s.onDone) s.onDone(this); }
      return !this.done;
    }
    cancel() { this.done = true; if (this.spec.onCancel) this.spec.onCancel(this); }
  }
  C.BossAction = BossAction;
  // [D 09/12, user "Sửa luôn"] Boss strike clips with measured contacts (G.ClipContacts) are no longer squeezed whole into `strike`
  // seconds (Mr. X's 2.0 s stomp ran 4.4x fast, its own wind-up lasted ~0.14 s). The clip time is driven from knots instead:
  //   wind-up 0..activeStart : ends where the cut must start; 1x, starting inside prep (the charge clip plays before it), or, when the
  //                            charge clip IS the strike clip (Luffy), stretched over the whole prep with ClipPhase.windup (snap, hold)
  //   cut activeStart..contact: 1x (faster only if prep is too short), so every contact frame lands EXACTLY at E's contact time
  //   contact..contact       : combos, linear between E's contact times
  //   rest of the clip        : 1x, faster only when follow + recovery is shorter than the clip's tail
  // Gameplay (contacts, phases, windows, damage) is unchanged: only which clip frame is shown. ?oldbossclip = old playback.
  C.bossClipDriveOn = C.bossRhythmOn && !(typeof location !== 'undefined' && /[?&]oldbossclip\b/.test(location.search || ''));
  C.bossClipKnots = function (m, act, spec, rig, clip) {
    const cs = m.contact, gs = act.contacts, dur = m.dur, c0 = cs[0], g0 = gs[0], as = Math.min(m.activeStart, c0);
    const chargeClip = spec.charge && rig.act ? rig.act[spec.charge] : null, same = chargeClip === clip;
    const gCut = Math.max(g0 * 0.5, g0 - (c0 - as));                       // game time the cut starts
    const floor = chargeClip && !same ? Math.min(gCut, act.prep * 0.5) : 0; // a different charge clip keeps the first half of prep
    const gStart = same ? 0 : Math.min(gCut, Math.max(floor, gCut - as));  // game time the strike clip starts
    const K = [[gStart, 0, same ? 'ease' : null], [gCut, as]];
    for (let i = 0; i < cs.length; i++) K.push([gs[i], cs[i]]);
    const gL = gs[gs.length - 1], cL = cs[cs.length - 1], tail = dur - cL, room = Math.max(0.05, (act.total - gL) * 0.9);
    K.push([gL + tail / Math.max(1, tail / room), dur]);
    return { knots: K, clip, dur, started: false, dead: false };
  };
  C.bossClipTime = function (D, t) {
    const K = D.knots; if (t <= K[0][0]) return 0;
    for (let i = 1; i < K.length; i++) if (t <= K[i][0]) {
      const a = K[i - 1], b = K[i], u = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 1;
      const w = a[2] === 'ease' && G.ClipPhase && G.ClipPhase.windup ? G.ClipPhase.windup(u) : u;
      return a[1] + (b[1] - a[1]) * w;
    }
    return D.dur;
  };
  C.bossClipDrive = function (act, t) {
    const D = act.drive, r = act.owner.rig; if (!D || D.dead || t < D.knots[0][0]) return;
    if (!D.started) { D.started = true; r.once(D.clip, 0); }
    const a = r.one; if (!a || !a.getClip || a.getClip().name !== D.clip) { D.dead = true; return; }   // a hit / other one-shot took over
    const ct = C.bossClipTime(D, t);
    a.paused = true; a.time = Math.min(D.dur * 0.999, ct);
    if (ct < D.dur) r.oneT = 0.15; else D.dead = true;                     // clip over: let the rig fade back to its loop
  };
  // Procedural machinery already owns prepare/execute timers. Add follow without replacing its FX,
  // scripted counters, interrupt mechanics or persistent projectiles/zones.
  C.installBossStages = function (Type, moves) {
    if (!C.bossRhythmOn) return;
    const P = Type.prototype, begin = P.begin, setAI = P.setAI, prepare = P.prepare, execute = P.execute, update = P.update, startExec = P.startExec, faceYaw = P.faceYaw;
    P.faceYaw = function(want,dt,rate) { if(this._bossTurnBudget != null)rate=Math.min(rate,this._bossTurnBudget/Math.max(dt,1e-8));return faceYaw.call(this,want,dt,rate); };
    P.begin = function (id, target, distance) { this.bossPhase = 'windup'; this.bossHit = false; this.bossMove = moves[id]; this.bossWindT = 0; return begin.call(this, id, target, distance); };
    P.setAI = function (state, time, trigger) {
      if (state === 'execute') this.bossPhase = 'active';
      if (state === 'recover' && this.bossPhase === 'active' && this.bossMove) {
        this.bossRecovery = { time: time + (this.bossHit ? 0 : .3), trigger }; this.bossPhase = 'follow'; return setAI.call(this, 'follow', .2);
      }
      if (state === 'recover') this.bossPhase = 'recovery';
      if (['interrupted','stunned','overexposed','transition','defeated'].includes(state)) { this.bossPhase = null; this.bossRecovery = null; }
      return setAI.call(this, state, time, trigger);
    };
    P.prepare = function (dt, target) {
      const before = this.yaw, m = this.bossMove || moves[this.move]; this.bossWindT += dt;
      this._bossTurnBudget = (this.bossWindT < m.prep / 2 ? Math.PI / 2 : Math.PI / 6) * dt;
      prepare.call(this, dt, target);
      const rate = this.bossWindT < m.prep / 2 ? Math.PI / 2 : Math.PI / 6;
      this.yaw = before + G.clamp(C.angDiff(before, this.yaw), -rate * dt, rate * dt);
      if (this.mv && this.mv.yaw != null) this.mv.yaw = this.yaw;
      this._bossTurnBudget = null;
    };
    P.startExec = function (target) {
      // Freeze body and attack lane together at the end of windup (no last-frame snap).
      if (this.mv && this.mv.yaw != null) this.mv.yaw = this.yaw;
      return startExec.call(this,target);
    };
    P.execute = function (dt, target) { const yaw = this.yaw; execute.call(this, Math.min(dt, Math.max(0,this.aiT)), target); this.yaw = yaw; };
    P.update = function (dt) {
      // Drain due impact callbacks before the state transition even on a long frame. Existing
      // update methods handle pending work first; paused/scripted frames must not consume it.
      if (this.fight.paused || this.scripted) { this.moveSpeed=0;this.sync(dt);return; }
      if (this.ai === 'follow') {
        if (this.fight.paused || this.scripted || this.passive || !this.alive) { this.sync(dt); return; }
        this.physics(dt); this.t += dt; this.moveSpeed = 0;
        if ((this.aiT -= dt) <= 0) { const r = this.bossRecovery; this.bossRecovery = null; this.bossPhase = 'recovery'; setAI.call(this, 'recover', r ? r.time : .8, r && r.trigger); }
        this.sync(dt); return;
      }
      return update.call(this, dt);
    };
    C.events.on('damage', res => { const o = res.hit && res.hit.source; if (o instanceof Type && o.bossPhase === 'active' && !res.evaded) o.bossHit = true; });
  };

  // ------------------------------------------------------------------ POSES (AnimationController keyframes)
  // value order: [armRx, armRz, armLx, armLz, upX, upY(twist), upZ(tilt), hop]; k = normalised move time.
  // Keys at 0 / 1/3 (end windup) / 2/3 (end strike) / 1. Applied directly (no lag) so swings reach full range.
  const ST = [-0.9, 0.15, -0.4, -0.1, 0.12, 0, 0, 0];
  const P = (...k) => k;
  C.POSES = {
    stance: P([0, ST], [1, ST]),
    slashR: P([0, ST], [1 / 3, [-1.75, 1.35, -0.55, -0.35, 0.02, -0.65, 0, 0]], [0.5, [-1.5, 0.2, -0.6, -0.3, 0.2, 0.1, 0, 0]], [2 / 3, [-1.25, -1.0, -0.65, -0.2, 0.22, 0.75, 0, 0]], [1, ST]),
    slashL: P([0, ST], [1 / 3, [-1.55, -1.0, -0.6, -0.2, 0.05, 0.65, 0, 0]], [0.5, [-1.5, 0.1, -0.6, -0.3, 0.18, 0, 0, 0]], [2 / 3, [-1.35, 1.3, -0.55, -0.35, 0.2, -0.7, 0, 0]], [1, ST]),
    overhead: P([0, ST], [1 / 3, [-3.05, 0.2, -0.9, -0.25, -0.18, 0, 0, 0.04]], [0.48, [-1.4, 0.1, -0.6, -0.2, 0.3, 0, 0, 0]], [2 / 3, [0.35, 0.1, -0.4, -0.1, 0.42, 0, 0, 0]], [1, ST]),
    heavySlash: P([0, ST], [1 / 3, [-2.3, 1.65, -1.2, -0.6, -0.12, -1.0, 0, 0]], [0.5, [-1.6, 0.2, -0.9, -0.1, 0.25, 0.2, 0, 0]], [2 / 3, [-1.0, -1.25, -0.6, 0.35, 0.35, 1.05, 0, 0]], [1, ST]),
    thrust: P([0, ST], [1 / 3, [-1.15, 0.35, -0.6, -0.25, -0.12, -0.4, 0, 0]], [2 / 3, [-1.62, 0.0, -0.4, -0.2, 0.38, 0.3, 0, 0]], [1, ST]),
    lunge: P([0, ST], [1 / 3, [-1.1, 0.4, -0.5, -0.3, 0.1, -0.35, 0, 0]], [2 / 3, [-1.6, 0.0, -0.3, -0.5, 0.55, 0.3, 0, 0.08]], [1, ST]),
    slam: P([0, ST], [1 / 3, [-3.05, 0.1, -3.05, -0.1, -0.22, 0, 0, 0.1]], [0.45, [-1.2, 0.05, -1.2, -0.05, 0.35, 0, 0, 0]], [2 / 3, [-0.45, 0.05, -0.45, -0.05, 0.55, 0, 0, 0]], [1, ST]),
    spin: P([0, ST], [1 / 3, [-1.6, 1.45, -1.6, -1.45, 0.05, -0.6, 0, 0]], [2 / 3, [-1.6, 1.45, -1.6, -1.45, 0.05, 0.6, 0, 0]], [1, ST]),
    plunge: P([0, ST], [1 / 3, [-3.05, 0.2, -3.05, -0.2, -0.25, 0, 0, 0]], [2 / 3, [0.2, 0.1, 0.2, -0.1, 0.55, 0, 0, 0]], [1, ST]),
    throw: P([0, ST], [1 / 3, [-2.8, 0.6, -0.4, -0.3, -0.2, -0.4, 0, 0]], [2 / 3, [-0.6, -0.1, -0.5, -0.2, 0.35, 0.35, 0, 0]], [1, ST]),
    bowDraw: P([0, [-1.55, -0.05, -1.45, 0.35, 0.05, 0, 0, 0]], [1, [-1.6, -0.12, -1.3, 1.15, 0.0, -0.38, 0, 0]]),
    reload: P([0, ST], [0.5, [-0.55, 0.25, -0.9, 0.6, 0.28, 0, 0, 0]], [1, [-1.45, -0.05, -1.3, 0.4, 0.05, 0, 0, 0]]),
    parry: P([0, [-1.5, 0.2, -1.7, 0.95, 0.02, 0.35, 0, 0]], [1, [-1.2, 0.2, -1.2, 0.6, 0.08, 0.1, 0, 0]]),
    stagger: P([0, [-0.3, 0.9, -0.3, -0.9, -0.5, 0.2, 0.18, 0]], [0.5, [-0.6, 0.6, -0.6, -0.6, -0.3, -0.1, -0.1, 0]], [1, ST]),
    cast: P([0, ST], [0.4, [-2.2, 0.4, -2.2, -0.4, -0.12, 0, 0, 0]], [1, [-1.7, 0.25, -1.7, -0.25, 0.05, 0, 0, 0]]),
    dodgeL: P([0, ST], [0.5, [-0.4, 0.5, -0.4, -0.9, 0.2, 0.2, 0.55, 0.12]], [1, ST]),
    dodgeR: P([0, ST], [0.5, [-0.4, 0.9, -0.4, -0.5, 0.2, -0.2, -0.55, 0.12]], [1, ST]),
    dodgeB: P([0, ST], [0.5, [-0.7, 0.5, -0.7, -0.5, -0.45, 0, 0, 0.14]], [1, ST]),
    dodgeF: P([0, ST], [0.5, [-0.9, 0.3, -0.9, -0.3, 0.9, 0, 0, 0.05]], [1, ST])
  };
  // Procedural summoned soldiers also need a visible reaction when no GLB recoil clip exists.
  C.POSES.recoil_parried = C.POSES.stagger;
  C.POSES.recoil_blocked = P([0, [-1.1, 0.8, -0.7, -0.5, -0.3, -0.25, 0.1, 0]], [0.6, [-0.8, 0.3, -0.5, -0.2, -0.1, 0, 0, 0]], [1, ST]);
  C.samplePose = function (name, k, out) {
    const keys = C.POSES[name] || C.POSES.stance; out = out || [0, 0, 0, 0, 0, 0, 0, 0];
    k = G.clamp(k, 0, 1);
    let i = 0; while (i < keys.length - 2 && k > keys[i + 1][0]) i++;
    const [k0, v0] = keys[i], [k1, v1] = keys[Math.min(i + 1, keys.length - 1)];
    const u = k1 > k0 ? (k - k0) / (k1 - k0) : 0, s = u * u * (3 - 2 * u);
    for (let j = 0; j < 8; j++) out[j] = v0[j] + (v1[j] - v0[j]) * s;
    return out;
  };

  // ------------------------------------------------------------------ ANIMATION PRIORITY
  // [D 09/12 user "cơ chế ưu tiên trạng thái để animation không tranh quyền"] Several systems drive the same body each frame
  // (MeleeAction, stagger, parry, dodge, bow, throw, sharpen) and setPose used to be "last caller wins", so the order of the
  // calls in the frame decided what was shown (a parry pose hid a stagger, a swing hid a perfect parry...).
  // Now each pose has a priority. While the pose the body holds is FRESH (set again since the body's last update) a request
  // with a lower priority is refused; a stale pose (its source stopped calling) can be replaced by anything.
  // Cancel window: [pri, cancelAt, tailPri] — once the held pose's k reaches cancelAt its priority drops to tailPri, so e.g. a
  // riposte swing cuts the recovery half of a parry and the player is never left standing stiff after it.
  // Only what is SHOWN is arbitrated: damage, hitboxes, ParryResolver and timers are untouched. ?oldanimprio = old behaviour.
  // final = a one-shot reaction: once another pose cuts it, it is over and may not come back for the rest of its run
  // (browser check: without it the parry pose came back for ~28 frames after a riposte swing, because parry.js keeps
  // playing its pose to the end of its duration).
  const PR_ = (p, cancelAt, tail, final) => [p, cancelAt == null ? 2 : cancelAt, tail == null ? p : tail, !!final];
  const ACT = 40;   // swings, thrusts, throws, casts: any pose not listed
  C.POSE_PRIORITY = {
    finisher: PR_(90),
    stagger: PR_(80), stagger_long: PR_(80),
    recoil_parried: PR_(80, null, null, 1), recoil_blocked: PR_(60, 0.6, 30, 1),
    dodgeL: PR_(70, 0.75, 30, 1), dodgeR: PR_(70, 0.75, 30, 1), dodgeB: PR_(70, 0.75, 30, 1), dodgeF: PR_(70, 0.75, 30, 1),
    parry_perfect: PR_(60, 0.35, 15, 1), parry_normal: PR_(60, 0.35, 15, 1), parry_whiff: PR_(60, 0.6, 15, 1),
    parry: PR_(38, null, null, 1),      // parry prepare: a swing started after pressing C means the player changed their mind
    bowDraw: PR_(30), reload: PR_(30),
    guard: PR_(20), stance: PR_(20),
    sharpen: PR_(10),
    idle: PR_(0), walk: PR_(0), run: PR_(0)
  };
  const AP = C.animPriority = G.AnimPriority = {
    on: !(typeof location !== 'undefined' && /[?&]oldanimprio\b/.test(location.search || '')),
    stats: { allowed: 0, refused: 0, last: null },
    // effective priority of pose `name` at progress k
    eff(name, k) {
      const e = C.POSE_PRIORITY[name]; if (!e) return ACT;
      return (k != null && k >= e[1]) ? e[2] : e[0];
    },
    // may `name` take the body `h` over? Records the claim when it may.
    allow(h, name, k) {
      if (!AP.on || !h) return true;
      const cur = h._apName;
      // a cut one-shot keeps playing in its source: refuse it until it starts over (k goes back below where it was cut)
      if (h._apCut === name && cur !== name) {
        if (k != null && h._apCutK != null && k >= h._apCutK - 1e-6) { h._apCutK = k; AP.stats.refused++; AP.stats.last = name + ' (cut)'; return false; }
        h._apCut = null;
      }
      if (cur != null && cur !== name && h._apFresh && AP.eff(name, k) < AP.eff(cur, h._apK)) {
        AP.stats.refused++; AP.stats.last = name + '<' + cur; return false;
      }
      if (cur != null && cur !== name && h._apFresh) { const e = C.POSE_PRIORITY[cur]; if (e && e[3]) { h._apCut = cur; h._apCutK = h._apK; } }
      h._apName = name; h._apK = k; h._apFresh = true; AP.stats.allowed++; return true;
    },
    // once per body update: every claim made before this point becomes stale
    tick(h) { if (h) h._apFresh = false; },
    // forget the claim (death, dispose, cutscene reset)
    clear(h) { if (h) { h._apName = null; h._apK = null; h._apFresh = false; h._apCut = null; h._apCutK = null; } }
  };

  // ------------------------------------------------------------------ STATUS EFFECTS
  C.status = {
    apply(t, kind, o) {
      const s = t.status || (t.status = {});
      if (kind === 'burn') s.burn = { t: Math.max(o.t, s.burn ? s.burn.t : 0), dps: o.dps, src: o.src, byPlayer: o.byPlayer, k: 0 };
      else if (kind === 'mark') { s.mark = { t: o.t }; C.vfx.mark(t, true); }
      else if (kind === 'regen') s.regen = { t: o.t, hps: o.hps };
    },
    update(t, dt) {
      const s = t.status; if (!s || !t.alive) return;
      if (s.burn) {
        s.burn.t -= dt; s.burn.k -= dt;
        if (s.burn.k <= 0) { s.burn.k = 0.5; C.damage(t, { amount: s.burn.dps * 0.5, type: 'fire', kind: 'burn', unblockable: true, source: s.burn.src && s.burn.src.team !== t.team ? s.burn.src : null, byPlayer: s.burn.byPlayer, ignoreIframes: true, hitstop: 0 }); G.game.particles.burst(t.pos.x, t.pos.y + 1.2, t.pos.z, '#ff7a1a', 2, { glow: true, speed: 0.8, up: 1.5, gravity: 0, life: 0.4 }); }
        if (s.burn && s.burn.t <= 0) delete s.burn;
      }
      if (s.mark) { s.mark.t -= dt; if (s.mark.t <= 0) { delete s.mark; C.vfx.mark(t, false); } }
      if (s.regen) { s.regen.t -= dt; t.setHp(Math.min(t.max, t.hp + s.regen.hps * dt)); if (Math.random() < dt * 4) G.game.particles.burst(t.pos.x, t.pos.y + 1.5, t.pos.z, '#7dff9a', 1, { glow: true, speed: 0.5, up: 1.2, gravity: 0, life: 0.6 }); if (s.regen.t <= 0) delete s.regen; }
    }
  };

  // ------------------------------------------------------------------ ABILITY SYSTEM (data-driven)
  // def: { id, name, desc, kind: attack|defense|move|aoe|summon|support|boss, cooldown, cost(stamina), range,
  //        castTime, anim, sfx, icon, canUse(owner, ctx) -> bool|string, execute(owner, ctx) }
  C.ABILITIES = {};
  C.registerAbility = def => { C.ABILITIES[def.id] = Object.assign({ cooldown: 5, cost: 0, castTime: 0, kind: 'attack', range: 99 }, def); return C.ABILITIES[def.id]; };
  class AbilitySet {
    constructor(owner, ids) { this.owner = owner; this.cd = {}; this.ids = []; this.casting = null; (ids || []).forEach(i => this.add(i)); }
    add(id) { if (!this.ids.includes(id)) this.ids.push(id); }
    has(id) { return this.ids.includes(id); }
    def(id) { return C.ABILITIES[id]; }
    remaining(id) { return Math.max(0, this.cd[id] || 0); }
    ready(id, ctx) {
      const d = C.ABILITIES[id]; if (!d || !this.has(id) || this.remaining(id) > 0 || this.casting) return false;
      if (d.cost && this.owner.stamina != null && this.owner.stamina < d.cost) return false;
      return d.canUse ? d.canUse(this.owner, ctx || {}) === true : true;
    }
    // returns true when the ability started
    use(id, ctx) {
      const d = C.ABILITIES[id], o = this.owner; if (!this.ready(id, ctx)) return false;
      this.cd[id] = d.cooldown;
      if (d.cost && o.stamina != null) o.stamina -= d.cost;
      if (d.anim && o.rig && o.rig.trigger) o.rig.trigger(d.anim, d.castTime || 0.5);
      if (d.sfx) G.game.audio.play(d.sfx);
      if (d.castTime > 0) this.casting = { id, t: d.castTime, ctx: ctx || {} };
      else d.execute(o, ctx || {});
      C.events.emit('ability', { owner: o, id });
      return true;
    }
    update(dt) {
      for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= dt;
      if (this.casting) { this.casting.t -= dt; if (this.casting.t <= 0) { const c = this.casting; this.casting = null; const d = C.ABILITIES[c.id]; if (this.owner.alive) d.execute(this.owner, c.ctx); } }
    }
    interrupt() { this.casting = null; }
  }
  C.AbilitySet = AbilitySet;

  // ------------------------------------------------------------------ COMBAT VFX (pooled)
  const vfx = C.vfx = {
    pool: [], nums: [], bars: new Map(), layer: null, marks: new Map(),
    scene() { return G.game.scene; },
    // slash arc: pooled ring-sector meshes, shown during the active frames
    arcMesh(spanDeg) {
      const key = Math.round(spanDeg / 30) * 30 || 30;
      let m = this.pool.find(p => !p.visible && p.userData.key === key);
      if (!m) {
        const geo = new THREE.RingGeometry(0.55, 1, 20, 1, 0, key * D);
        m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
        m.userData.key = key; this.pool.push(m); this.scene().add(m);
      }
      return m;
    },
    swing(o, m, act) {
      const g = G.game; g.audio.play(m.mul >= 1.6 || m.guardBreak ? 'swingHeavy' : 'swing');
      if (m.shape !== 'arc') return;
      const span = Math.abs(m.arc[1] - m.arc[0]), mesh = this.arcMesh(span);
      const reach = (act.opt.reach || 2.6) + (m.rangeAdd || 0);
      mesh.visible = true; mesh.scale.set(reach, reach, 1);
      mesh.position.set(o.pos.x, o.pos.y + 1.15, o.pos.z);
      const start = Math.min(m.arc[0], m.arc[1]) * D;
      // ring lies in XY (angle θ from +X); after tilting flat, θ maps to world dir (cos θ, -sin θ).
      // facing convention dir = (sin φ, cos φ)  ⇒  θ = φ − π/2, so spin the ring by (yaw + arcStart − π/2)
      mesh.rotation.set(-Math.PI / 2, 0, act.yaw + start - Math.PI / 2);
      mesh.material.color.set(act.opt.burn ? '#ffb070' : act.opt.trail || '#e8f6ff');
      mesh.material.opacity = 0.5; mesh.userData.life = m.active / (act.speed || 1) + 0.12;
    },
    slam(o, m, yaw) {
      const g = G.game, x = o.pos.x + Math.sin(yaw) * (m.ahead || 0), z = o.pos.z + Math.cos(yaw) * (m.ahead || 0);
      g.particles.burst(x, o.pos.y + 0.2, z, '#8a7d6a', 10, { speed: 4, up: 3 });
      g.audio.play('slam');
      if (m.shake) g.cameraShake(m.shake, 0.3);
      const mesh = this.arcMesh(360); mesh.visible = true; mesh.scale.set(m.radius, m.radius, 1);
      mesh.position.set(x, o.pos.y + 0.12, z); mesh.rotation.set(-Math.PI / 2, 0, 0); mesh.material.color.set('#ffe2a0'); mesh.material.opacity = 0.6; mesh.userData.life = 0.25;
    },
    hit(t, hit, res) {
      const g = G.game, c = t.pos, y = c.y + Math.min(1.3, (t.height || 1.8) * 0.6);
      if (res.evaded) return;
      if (res.dmg > 0 && !res.blocked) {
        const col = hit.type === 'fire' ? '#ff8a2a' : hit.type === 'magic' ? '#e070ff' : hit.type === 'explosion' ? '#ffcf6a' : '#ffe680';
        g.particles.burst(c.x, y, c.z, col, Math.min(12, 4 + Math.round(res.dmg)), { glow: true, speed: 4 });
        const armored = t.stats && (t.stats.armor || 0) >= 20;
        if (hit.type === 'physical' || hit.type === 'projectile') g.audio.play(armored ? 'hitArmor' : 'hit');
        if (res.staggered) g.audio.play('stagger');
        this.number(t, res.dmg, hit, res);
        if (hit.byPlayer && res.dmg >= 8) g.cameraShake(0.08, 0.15);
      }
    },
    block(t, hit) { const g = G.game; const f = t.facingYaw(); g.particles.burst(t.pos.x + Math.sin(f) * 0.6, t.pos.y + 1.2, t.pos.z + Math.cos(f) * 0.6, '#cfe8ff', 8, { glow: true, speed: 3 }); g.audio.play('block'); this.text(t, 'ĐỠ', '#9fd3ff'); },
    parry(t) { const g = G.game; g.particles.burst(t.pos.x, t.pos.y + 1.3, t.pos.z, '#ffffff', 16, { glow: true, speed: 5 }); g.audio.play('parry'); this.text(t, 'PHẢN ĐÒN!', '#fff27a'); C.hitstop(0.08); },
    guardBreak(t) { const g = G.game; g.particles.burst(t.pos.x, t.pos.y + 1.2, t.pos.z, '#ff9a6a', 14, { glow: true, speed: 4 }); g.audio.play('guardBreak'); this.text(t, 'PHÁ THẾ!', '#ff8a5a'); },
    evade(t) { G.game.particles.burst(t.pos.x, t.pos.y + 0.8, t.pos.z, '#ffffff', 5, { speed: 2 }); this.text(t, 'NÉ', '#ffffff'); },
    mark(t, on) {
      const g = G.game;
      if (on && !this.marks.has(t)) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: '#c070ff' })); g.scene.add(m); this.marks.set(t, m); }
      if (!on && this.marks.has(t)) { const m = this.marks.get(t); g.scene.remove(m); m.geometry.dispose(); m.material.dispose(); this.marks.delete(t); }
    },
    ensureLayer() { if (!this.layer) { this.layer = document.createElement('div'); this.layer.id = 'combatLayer'; document.body.appendChild(this.layer); } return this.layer; },
    number(t, dmg, hit, res) {
      const v = Math.max(1, Math.round(dmg));
      this.text(t, String(v), hit.crit ? '#ffd23a' : res.staggered ? '#ff9a6a' : t.isPlayer ? '#ff6a6a' : hit.type === 'fire' ? '#ffa04a' : hit.type === 'magic' ? '#e9a0ff' : '#ffffff', hit.crit || res.staggered);
    },
    text(t, s, color, big) {
      const L = this.ensureLayer();
      let el = this.nums.find(n => !n.live);
      if (!el) { if (this.nums.length >= 28) return; el = { div: document.createElement('div'), live: false }; el.div.className = 'dmgNum'; L.appendChild(el.div); this.nums.push(el); }
      el.live = true; el.t = 0; el.p = V3(t.pos.x + (Math.random() - 0.5) * 0.5, t.pos.y + (t.height || 1.8) + 0.2, t.pos.z + (Math.random() - 0.5) * 0.5);
      el.div.textContent = s; el.div.style.color = color; el.div.classList.toggle('big', !!big); el.div.style.display = '';
    },
    // small world-space HP bars above combatants that were hit recently (max 10)
    bar(t) { this.bars.set(t, 3.5); },
    update(dt, cam) {
      for (const m of this.pool) if (m.visible) { m.userData.life -= dt; m.material.opacity = Math.max(0, Math.min(0.55, m.userData.life * 3)); if (m.userData.life <= 0) m.visible = false; }
      for (const [t, m] of this.marks) { if (!t.alive) { this.mark(t, false); continue; } m.position.set(t.pos.x, t.pos.y + (t.height || 1.8) + 0.65 + Math.sin(G.game.time * 4) * 0.08, t.pos.z); m.rotation.y += dt * 3; }
      if (!this.layer) return;
      const W = innerWidth, H = innerHeight, v = _a;
      for (const n of this.nums) {
        if (!n.live) continue;
        n.t += dt; n.p.y += dt * 1.1;
        v.copy(n.p).project(cam);
        if (n.t > 0.8 || v.z > 1) { n.live = false; n.div.style.display = 'none'; continue; }
        n.div.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px, ${(-v.y * 0.5 + 0.5) * H}px) translate(-50%,-50%) scale(${n.t < 0.12 ? 1.4 - n.t * 3 : 1})`;
        n.div.style.opacity = n.t > 0.55 ? (0.8 - n.t) * 4 : 1;
      }
      // world HP bars
      let shown = 0;
      for (const [t, life] of this.bars) {
        const nl = life - dt; this.bars.set(t, nl);
        if (!t.el) { t.el = document.createElement('div'); t.el.className = 'wBar ' + (t.team === 'hero' ? 'ally' : 'foe'); t.el.innerHTML = '<i></i>'; this.layer.appendChild(t.el); }
        v.set(t.pos.x, t.pos.y + (t.height || 1.8) + 0.35, t.pos.z).project(cam);
        const vis = nl > 0 && t.alive && !t.isPlayer && v.z < 1 && shown < 10 && !(t.kind === 'boss');
        t.el.style.display = vis ? '' : 'none';
        if (vis) { shown++; t.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px, ${(-v.y * 0.5 + 0.5) * H}px) translate(-50%,-50%)`; t.el.firstChild.style.width = Math.max(0, t.hp / t.max * 100) + '%'; }
        if (nl <= -1 || !t.alive) { if (t.el) { t.el.remove(); t.el = null; } this.bars.delete(t); }
      }
    },
    clear() {
      for (const m of this.pool) m.visible = false;
      for (const n of this.nums) { n.live = false; n.div.style.display = 'none'; }
      for (const [t] of this.bars) if (t.el) { t.el.remove(); t.el = null; }
      this.bars.clear();
      for (const [t] of this.marks) this.mark(t, false);
    }
  };
  C.events.on('damage', res => { if (!res.target.isPlayer && res.dmg > 0) vfx.bar(res.target); });
})();
