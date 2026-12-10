// bossfight.js — CombatManager (shared encounter runtime), FightEntity, HumanoidFighter (role AI for allies,
// soldiers and duelists), BossController (phase table + weighted abilities), the Part 2 bosses and the
// BossFight encounter in the EXISTING Skull Island hall. Practice arena + Part 1 duel reuse the same classes.
// All damage goes through G.Combat.damage; melee uses swept hitboxes (G.Combat.MeleeAction).
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const C = G.Combat;
  // Subscribe lazily: Parry's Binding is created after this script. No resolver changes.
  const rhythmBindings = new WeakSet();
  function bindEnemyReactions() {
    const b = G.Parry && G.Parry.b;
    if (!b || rhythmBindings.has(b)) return;
    rhythmBindings.add(b);
    b.events.on('OnParryResolved', (outcome, attacker) => {
      const e = attacker && attacker.c;
      if (e && e.enemyRhythm && (outcome === 1 || outcome === 2 || outcome === 4)) e.enemyDeflected(outcome);
    });
  }
  // [Đợt 2 – A2-15] telegraph rings / shockwaves / magic circles made a new Ring / Circle geometry per use (= a GPU upload each): shared geometries, scaled.
  // Shared ones are never disposed. ?nofxshare / ?oldload = old behaviour.
  const FXG = {}, fxShare = () => !(G.A2 && G.A2.off('nofxshare'));
  const fxGeo = (k, make) => fxShare() ? (FXG[k] || (FXG[k] = make())) : make();
  const fxFree = o => { if (!fxShare()) o.geometry.dispose(); };

  // enemy blade moves: slower windups so they can be read (telegraph), used by Zoro P1 and the soldiers
  const mv = o => Object.assign({ shape: 'arc', y0: 0, y1: 2.2, combo: [0, 1], stamina: 0, type: 'physical', knock: 4, poise: 14, rangeAdd: 0, mul: 1 }, o);
  C.MOVESETS.blade = {
    light: [
      mv({ name: 'Chém', pose: 'slashR', windup: 0.36, active: 0.12, recovery: 0.32, arc: [-65, 50], knock: 1.5, lunge: 2 }),
      mv({ name: 'Chém ngược', pose: 'slashL', windup: 0.28, active: 0.12, recovery: 0.34, arc: [55, -55], knock: 1.5, lunge: 2 }),
      mv({ name: 'Bổ', pose: 'overhead', windup: 0.42, active: 0.1, recovery: 0.5, arc: [-18, 18], mul: 1.5, knock: 7, poise: 26, guardBreak: 1 })
    ],
    heavy: mv({ name: 'Chém xoáy', pose: 'heavySlash', windup: 0.55, active: 0.18, recovery: 0.5, arc: [-90, 90], mul: 1.8, knock: 8, poise: 30, guardBreak: 1 }),
    counter: mv({ name: 'Phản đòn', pose: 'thrust', shape: 'thrust', windup: 0.34, active: 0.12, recovery: 0.4, width: 0.4, rangeAdd: 0.4, mul: 1.3, knock: 6, poise: 22 })
  };

  // ================================================================== COMBAT MANAGER (encounter runtime)
  class CombatManager {
    constructor(game, name) { this.game = game; this.name = name || 'fight'; this.active = false; this.entities = []; this.fx = []; this.paused = false; this.arena = null; this.hudDirty = true; this.tokens = new Map(); this.t = 0; }
    get I() { return G.ISLAND; }
    inArena(x, z) {
      const a = this.arena; if (!a) return true;
      if (a.type === 'circle') return Math.hypot(x - a.x, z - a.z) <= a.r;
      return ((x - a.x) / a.rx) ** 2 + ((z - a.z) / a.rz) ** 2 <= 1;
    }
    clampPlayer() {
      const a = this.arena, P = this.game.player; if (!a || this.inArena(P.pos.x, P.pos.z)) return;
      const dx = P.pos.x - a.x, dz = P.pos.z - a.z;
      const k = a.type === 'circle' ? (a.r * 0.98) / Math.hypot(dx, dz) : 0.98 / Math.sqrt((dx / a.rx) ** 2 + (dz / a.rz) ** 2);
      P.pos.x = a.x + dx * k; P.pos.z = a.z + dz * k;
    }
    randomArenaPoint(awayFrom, minD) {
      const a = this.arena, W = this.game.world;
      for (let k = 0; k < 40; k++) {
        const ang = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.8;
        const x = a.x + Math.cos(ang) * (a.type === 'circle' ? a.r : a.rx) * r, z = a.z + Math.sin(ang) * (a.type === 'circle' ? a.r : a.rz) * r;
        const y = W.groundY(x, z, (a.y || 20) + 4);
        if (W.isSolid(x, y + 0.5, z) || W.isSolid(x, y + 1.5, z)) continue;
        if (awayFrom && Math.hypot(x - awayFrom.x, z - awayFrom.z) < minD) continue;
        return { x, z };
      }
      return { x: a.x, z: a.z };
    }
    add(e) {
      const q = this.safePoint(e.pos, e, this.entities);
      if (q) e.pos.set(q.x, q.y, q.z);
      this.entities.push(e); e.fight = this; this.hudDirty = true; return e;
    }
    safePoint(p, e, occupied) {
      return G.navigation(this.game.world).nearest(p, { radius: Math.max(0.3, (e.radius || 0.5) * 0.82), height: e.height || 2, arena: this.arena, step: 1, drop: 3 }, 16, occupied);
    }
    heroes() { return this.entities.filter(e => e.team === 'hero').concat([this.game.weapons.playerC]); }
    heroesAndPlayer() { return this.heroes(); }
    enemies() { return this.entities.filter(e => e.team === 'enemy'); }
    targetsFor(e) { return C.allTargets().filter(t => t !== e && t.alive && t.team !== e.team && t.team !== 'neutral'); }
    // at most `max` melee attackers commit on one target at a time — the rest circle (fair crowd fights)
    requestToken(e, target, max) {
      let s = this.tokens.get(target); if (!s) { s = new Set(); this.tokens.set(target, s); }
      for (const o of s) if (!o.alive || o.target !== target) s.delete(o);
      if (s.has(e)) return true; if (s.size >= (max || 2)) return false; s.add(e); return true;
    }
    releaseToken(e) { for (const s of this.tokens.values()) s.delete(e); }
    activate() { this.active = true; this.paused = false; C.managers.add(this); this.game.ui.showCombatHud(true); this.hudDirty = true; }
    end(silent) {
      for (const e of this.entities) e.dispose();
      for (const f of this.fx) { if (f.dispose) f.dispose(); if (f.rig) f.rig.dispose(); }
      this.entities = []; this.fx = []; this.boss = null; this.barrage = null; this.tokens.clear();
      C.managers.delete(this); C.vfx.clear();
      if (this.active && !silent) { this.game.ui.showCombatHud(false); this.game.setMood(null); }
      this.active = false; this.paused = false;
    }
    update(dt) {
      if (!this.active) return;
      this.t += dt;
      const sdt = dt * C.timeScale();
      for (let i = this.entities.length - 1; i >= 0; i--) {
        if (!this.active) return; // an entity's update ended the encounter (player downed, victory...)
        const e = this.entities[i]; if (!e) continue;
        e.update(sdt); C.status.update(e, sdt);
        if (e.removeT != null && (e.removeT -= dt) <= 0) { e.dispose(); this.entities.splice(i, 1); this.hudDirty = true; }
      }
      for (let i = this.fx.length - 1; i >= 0; i--) { if (!this.active) return; const f = this.fx[i]; if (!f) continue; if (f.update && f.update(sdt, f) === false) { if (f.dispose) f.dispose(); this.fx.splice(i, 1); } }
      if (!this.active) return;
      if (!this.paused) this.clampPlayer();
      this.tick && this.tick(dt);
      if (this.hudDirty || (this._hudT = (this._hudT || 0) - dt) <= 0) { this.hudDirty = false; this._hudT = 0.25; this.renderHud(); }
    }
    syncOnly(dt) { for (const e of this.entities) e.sync(dt); for (const f of this.fx) if (f.rig) f.update(dt, f); }
    renderHud() { this.game.ui.renderCombat(this); }
    // ---- shared effects (telegraphs, shockwaves, circles)
    telegraphRing(center, r, dur, color) {
      const sh = fxShare();
      const m = new THREE.Mesh(fxGeo('tr' + r.toFixed(2), () => new THREE.RingGeometry(r - 0.35, r, 48)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(center.x, center.y + 0.06, center.z); this.game.scene.add(m);
      const fill = new THREE.Mesh(sh ? fxGeo('disc1', () => new THREE.CircleGeometry(1, 48)) : new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
      if (sh) fill.scale.setScalar(r);
      fill.rotation.x = -Math.PI / 2; fill.position.set(center.x, center.y + 0.05, center.z); this.game.scene.add(fill);
      this.fx.push({ t: dur, update: (dt, f) => { f.t -= dt; fill.material.opacity = 0.1 + 0.18 * (1 - f.t / dur); return f.t > 0; }, dispose: () => { for (const o of [m, fill]) { this.game.scene.remove(o); fxFree(o); o.material.dispose(); } } });
    }
    cracks(center, r, dur) {
      const grp = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: '#ff7a20', transparent: true, opacity: 0.9 });
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * Math.PI * 2 + Math.random() * 0.3;
        let x = 0, z = 0, ang = a;
        for (let s = 0; s < 6; s++) {
          const len = r / 6 * (0.8 + Math.random() * 0.4); ang += (Math.random() - 0.5) * 0.6;
          const seg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, len), mat);
          seg.position.set(x + Math.sin(ang) * len / 2, 0.08, z + Math.cos(ang) * len / 2); seg.rotation.y = ang; grp.add(seg);
          x += Math.sin(ang) * len; z += Math.cos(ang) * len;
        }
      }
      grp.position.set(center.x, center.y, center.z); this.game.scene.add(grp);
      const total = dur + 1.5;
      this.fx.push({ t: total, update: (dt, f) => { f.t -= dt; mat.opacity = f.t > 1.5 ? 0.6 + Math.sin(this.game.time * 20) * 0.3 : f.t / 1.5; return f.t > 0; }, dispose: () => { this.game.scene.remove(grp); grp.traverse(o => o.geometry && o.geometry.dispose()); mat.dispose(); } });
    }
    // expanding ground wave: jump over it (unblockable), one hit per target
    shockwave(center, maxR, dur, dmg, knock, owner) {
      const m = new THREE.Mesh(fxGeo('sw', () => new THREE.RingGeometry(0.6, 1, 48)), new THREE.MeshBasicMaterial({ color: '#ffd080', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(center.x, center.y + 0.15, center.z); this.game.scene.add(m);
      const id = C.newId();
      this.fx.push({ t: 0, update: (dt, f) => {
        f.t += dt; const r = maxR * Math.min(1, f.t / dur); m.scale.setScalar(Math.max(0.6, r)); m.material.opacity = 0.8 * (1 - f.t / dur);
        if (dmg > 0) for (const h of this.heroesAndPlayer()) {
          if (!h.alive || h.downed) continue;
          const d = Math.hypot(h.pos.x - center.x, h.pos.z - center.z);
          const air = h.isPlayer ? (this.game.player.pos.y - this.game.world.groundY(this.game.player.pos.x, this.game.player.pos.z, this.game.player.pos.y + 0.5) > 0.35) : !!h.jumping;
          if (Math.abs(d - r) < 0.8 && !air) C.damage(h, { id, amount: dmg, type: 'physical', source: owner, from: center, knock, poise: 26, unblockable: true, kind: 'shockwave' });
        }
        return f.t < dur;
      }, dispose: () => { this.game.scene.remove(m); fxFree(m); m.material.dispose(); } });
    }
    magicCircleFx(pos, r, dur) {
      const sh = fxShare();
      const m = new THREE.Mesh(sh ? fxGeo('mc', () => new THREE.RingGeometry(0.7, 1, 6)) : new THREE.RingGeometry(r * 0.7, r, 6), new THREE.MeshBasicMaterial({ color: '#f07dff', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      if (sh) m.scale.setScalar(r);
      m.rotation.x = -Math.PI / 2; m.position.set(pos.x, pos.y + 0.07, pos.z); this.game.scene.add(m);
      this.fx.push({ t: dur, update: (dt, f) => { f.t -= dt; m.rotation.z += dt * 3; m.material.opacity = 0.8 * Math.max(0, f.t / dur); return f.t > 0; }, dispose: () => { this.game.scene.remove(m); fxFree(m); m.material.dispose(); } });
    }
    // AoE: telegraph under a target, then a burst (magic, unblockable, dodge out or roll through)
    magicCircle(pos, r, delay, dmg, owner) {
      const g = this.game; pos.y = g.world.groundY(pos.x, pos.z, pos.y + 2);
      this.telegraphRing(pos, r, delay, '#d040ff'); this.magicCircleFx(pos, r, delay);
      const id = C.newId();
      this.fx.push({ t: delay, update: (dt, f) => {
        f.t -= dt;
        if (f.t <= 0) {
          g.audio.play('magic'); g.particles.burst(pos.x, pos.y + 0.5, pos.z, '#e070ff', 22, { glow: true, speed: 3, up: 6 });
          for (const h of this.heroesAndPlayer()) if (h.alive && !h.downed && Math.hypot(h.pos.x - pos.x, h.pos.z - pos.z) < r + h.radius) C.damage(h, { id, amount: dmg, type: 'magic', source: owner, from: pos, knock: 4, poise: 18, unblockable: true, kind: 'magic' });
          return false;
        }
        return true;
      } });
    }
  }
  G.CombatManager = CombatManager;

  // ================================================================== target selection
  function pickTarget(e, fight, prefer) {
    if (e.forcedTarget && e.forcedTarget.alive && e.forcedT > 0) return e.forcedTarget; // taunt
    const pool = e.team === 'hero' ? fight.enemies() : fight.heroes();
    let best = null, bs = 1e9;
    for (const h of pool) {
      if (!h.alive || h.downed || h.passive) continue;
      const d = Math.hypot(h.pos.x - e.pos.x, h.pos.z - e.pos.z);
      const crowd = (e.team === 'hero' ? fight.heroes() : fight.enemies()).filter(o => o !== e && o.alive && o.target === h).length;
      let s = d + crowd * 6;
      if (prefer && prefer(h)) s -= 8;
      if (e.threat === h) s -= 4;
      if (s < bs) { bs = s; best = h; }
    }
    return best;
  }
  function separate(e, fight, dt) {
    for (const o of fight.entities) {
      if (o === e || !o.alive) continue;
      if (Math.abs(e.pos.y - o.pos.y) > Math.max(e.height, o.height)) continue;
      let dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      const min = e.radius + o.radius + 0.2;
      if (d < 0.001) { dx = fight.entities.indexOf(e) > fight.entities.indexOf(o) ? 1 : -1; dz = 0; d = 0.001; }
      if (d < min) { const len = Math.hypot(dx, dz); e.step(dx / len * Math.min(0.18, (min - d) * dt * 6), dz / len * Math.min(0.18, (min - d) * dt * 6)); }
    }
  }

  // ================================================================== FIGHT ENTITY (base combatant)
  class FightEntity {
    constructor(fight, o) {
      this.fight = fight; this.game = fight.game;
      Object.assign(this, { id: o.id, name: o.name, team: o.team, kind: o.kind, role: o.role, rig: o.rig, hp: o.hp, max: o.hp, radius: o.radius || 0.45, height: o.height || 1.8, speed: o.speed || 3, alive: true });
      this.stats = C.stats(Object.assign({ maxHp: o.hp }, o.stats || {}));
      this.pos = o.posRef || V3(o.pos.x, o.pos.y, o.pos.z); this.vel = V3(0, 0, 0); this.yaw = o.yaw || 0; this.cd = {}; this.st = 'idle'; this.t = 0;
      this.needsLon = !!o.needsLon; this.target = null; this.retarget = 0; this.moveSpeed = 0; this.action = null; this.staggerT = 0; this.invuln = 0;
      this.abilities = new C.AbilitySet(this, o.abilities || []); this.lastHitByPlayer = false; this.heavy = !!o.heavy;
      if (!o.external) this.game.scene.add(this.rig.root);
      this.external = !!o.external;
      this.rig.root.position.copy(this.pos); this.rig.face(this.yaw, true);
    }
    get center() { return V3(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z); }
    facingYaw() { return this.yaw; }
    setHp(v) { this.hp = Math.max(0, Math.min(this.max, v)); }
    applyKnock(nx, nz, m) { if (this.heavy) m *= 0.2; this.vel.x += nx * m * 0.7; this.vel.z += nz * m * 0.7; }
    setPose(n, k, a) { if (this.rig.setPose) this.rig.setPose(n, k, a); }
    moveBy(dx, dz) { this.step(dx, dz); }
    stagger(t) {
      if (this.staggerImmune || !this.alive || this.passive) return;
      this.staggerT = Math.max(this.staggerT, t); this.staggerMax = this.staggerT;
      if (C.bossRhythmOn && this.bossAction) { this.bossAction.cancel(); this.bossAction = null; }
      if (this.action) { this.action.cancel(); this.action = null; }
      this.abilities.interrupt(); if (this.cancelState) this.cancelState();
      if (this.guard) this.guard.active = false; this.blocking = false; if (this.rig) this.rig.blocking = false;
      if (this.rig.trigger) this.rig.trigger('stagger', t);
      this.fight.releaseToken(this);
    }
    onParried() { this.stagger(1.0); if (this.enemyRhythm) this.parryStagger = this.staggerT > 0; }
    onDamaged(res) {
      if (res.dmg > 0.3 && !res.blocked && this.rig) {
        if ((this.enemyRhythm || C.bossRhythmOn && this.team === 'enemy' && this.kind === 'boss') && this.rig.hitFrom) {
          const from = res.hit.from || (res.hit.source && res.hit.source.pos);
          const a = from ? C.angDiff(this.yaw, Math.atan2(from.x - this.pos.x, from.z - this.pos.z)) : 0;
          const dir = Math.abs(a) <= Math.PI / 4 ? 'front' : Math.abs(a) >= Math.PI * 0.75 ? 'back' : a > 0 ? 'left' : 'right';
          this.rig.hitFrom(dir, res.dmg >= 9 || !!res.staggered);
        } else if (this.rig.trigger) this.rig.trigger('hit', 0.25);
        if (this.rig.flash) this.rig.flash();
      }
      if (res.hit.source && res.hit.source.team !== this.team) this.threat = res.hit.source;
    }
    // legacy damage entry (still used by a few scripted effects)
    takeDamage(a, info) { return this.game.weapons.hit(this, a, info); }
    onZero() { this.alive = false; this.die(); }
    die() {
      const g = this.game; this.fight.releaseToken(this); this.fight.hudDirty = true;
      g.particles.burst(this.pos.x, this.pos.y + 1, this.pos.z, this.team === 'enemy' ? '#c070ff' : '#ffffff', 16, { glow: true, speed: 4, up: 2 });
      this.rig.defeated = true; this.removeT = 2.2; // fall-over animation, then removed
    }
    dispose() { if (this.rig && !this.external) this.rig.dispose(); if (this.el) { this.el.remove(); this.el = null; } }
    moveToward(tx, tz, speed, dt, keep) {
      const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
      this.yaw = Math.atan2(dx, dz);
      if (d <= (keep || 0)) { this.moveSpeed = 0; return d; }
      const moved = G.navigation(this.game.world).follow(this, { x: tx, z: tz }, speed, dt, keep || 0, {
        radius: Math.max(0.3, this.radius * 0.82), height: this.height, arena: this.fight.arena, step: 1.2, drop: 3
      });
      this.moveSpeed = moved > 0.05 ? speed : 0;
      return d;
    }
    face(t) { if (t) this.yaw = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z); }
    step(mx, mz) {
      const moved = G.navigation(this.game.world).move(this.pos, mx, mz, {
        radius: Math.max(0.3, this.radius * 0.82), height: this.height, arena: this.fight.arena, step: 1.2, drop: 3
      });
      if (moved > 0.01) this.navigation && (this.navigation.stuck = 0);
      return moved;
    }
    physics(dt) {
      if (this.vel.lengthSq() > 0.001) { this.step(this.vel.x * dt, this.vel.z * dt); this.vel.multiplyScalar(Math.max(0, 1 - dt * 6)); }
      const g = this.game.world.groundY(this.pos.x, this.pos.z, this.pos.y + 1.2);
      if (Math.abs(g - this.pos.y) < 1.25) this.pos.y = g;
      // World edits or a bad spawn can put a fighter inside a wall. Recover to the nearest
      // valid standing cell instead of teleporting to an arbitrary arena point.
      if (!G.bodyFree(this.game.world, this.pos.x, this.pos.y, this.pos.z, Math.max(0.3, this.radius * 0.82), this.height)) {
        const q = G.navigation(this.game.world).nearest(this.pos, { radius: Math.max(0.3, this.radius * 0.82), height: this.height, arena: this.fight.arena, step: 2, drop: 4 }, 6);
        if (q) this.pos.set(q.x, q.y, q.z);
      }
      this.invuln = Math.max(0, (this.invuln || 0) - dt);
      this.staggerT = Math.max(0, this.staggerT - dt);
      if (this.forcedT > 0) this.forcedT -= dt;
      for (const k in this.cd) this.cd[k] -= dt;
      this.abilities.update(dt);
      if (this.poiseCur != null && this.poiseCur < this.stats.poise) this.poiseCur = Math.min(this.stats.poise, this.poiseCur + this.stats.poise * 0.12 * dt);
    }
    ready(k) { return !(this.cd[k] > 0); }
    sync(dt) { this.rig.face(this.yaw); this.rig.root.position.copy(this.pos); this.rig.update(dt, this.moveSpeed); }
    // stagger shared handling: returns true when staggered (the AI must skip this frame)
    handleStagger(dt) {
      if (this.staggerT <= 0) return false;
      this.moveSpeed = 0; this.setPose(this.enemyRhythm && this.parryStagger ? 'recoil_parried' : 'stagger', 1 - this.staggerT / (this.staggerMax || 0.6));
      return true;
    }
    startMove(move, opt) {
      this.action = new C.MeleeAction(this, move, Object.assign({ dmg: this.atkDmg || 3, reach: this.reach || 2.4, speed: this.atkSpeed || 1, byPlayer: false }, opt || {}));
      return this.action;
    }
    startBossAction(spec) {
      if (this.bossAction) this.bossAction.cancel();
      this.bossAction = new C.BossAction(this, spec); this.st = 'bossAction';
      return this.bossAction;
    }
    runBossAction(dt) {
      const a = this.bossAction; if (!a) return false;
      if (this.staggerT > 0 || !this.alive || this.passive) a.cancel();
      else a.update(dt);
      if (a.done && this.bossAction === a) { this.bossAction = null; if (this.st === 'bossAction') this.st = 'idle'; }
      return true;
    }
    runAction(dt) {
      if (!this.action) return false;
      this.moveSpeed = 0;
      if (this.action.phase === 'windup' && this.target) {
        if (this.enemyRhythm) {
          const a = this.action, half = a.move.windup / 2, end = Math.min(a.move.windup, a.t + dt * a.speed);
          const fast = Math.max(0, Math.min(end, half) - a.t) / a.speed;
          const slow = Math.max(0, end - Math.max(a.t, half)) / a.speed;
          this.turnToward(this.target, (fast * 90 + slow * 30) * Math.PI / 180);
          a.yaw = this.yaw;
        } else this.face(this.target);
      }
      const a = this.action;
      a.update(dt, this.fight.targetsFor(this));
      // the swing can be cancelled while it updates (parried → staggered): action may already be gone
      if (this.action === a && a.done) { this.action = null; this.onActionDone && this.onActionDone(); }
      return true;
    }
    // is someone about to hit me? (enemy in windup aimed at me, or a projectile heading my way)
    incoming() {
      for (const e of (this.team === 'hero' ? this.fight.enemies() : this.fight.entities.filter(x => x.team === 'hero'))) {
        if (!e.alive || e.target !== this) continue;
        if ((e.action && e.action.phase === 'windup') || e.st === 'windup' || e.st === 'punch' || e.st === 'dashWind') { if (e.pos.distanceTo(this.pos) < 5) return e; }
      }
      if (this.team !== 'hero') { const W = this.game.weapons; if (W.action && W.action.phase === 'windup' && this.pos.distanceTo(this.game.player.pos) < 4) return W.playerC; }
      for (const p of this.game.projectiles.list) {
        if (p.team === this.team) continue;
        const rx = this.pos.x - p.pos.x, rz = this.pos.z - p.pos.z, d = Math.hypot(rx, rz); if (d > 5.5) continue;
        const vl = Math.hypot(p.vel.x, p.vel.z) || 1; if ((rx * p.vel.x + rz * p.vel.z) / (d * vl) > 0.88) return p;
      }
      return null;
    }
    dodge(from) {
      const side = Math.random() < 0.5 ? 1 : -1, fx = from && from.pos ? from.pos.x - this.pos.x : Math.sin(this.yaw), fz = from && from.pos ? from.pos.z - this.pos.z : Math.cos(this.yaw), l = Math.hypot(fx, fz) || 1;
      this.vel.set(-fz / l * 9 * side, 0, fx / l * 9 * side); this.invuln = 0.28; this.cd.dodge = this.dodgeCd || 2.2;
      this.poseT = { name: side > 0 ? 'dodgeL' : 'dodgeR', t: 0.3, d: 0.3 };
      this.game.particles.burst(this.pos.x, this.pos.y + 0.3, this.pos.z, '#dddddd', 5, { speed: 2 });
      this.game.audio.play('dodge');
    }
    tickPose(dt) { if (this.poseT) { this.poseT.t -= dt; this.setPose(this.poseT.name, 1 - this.poseT.t / this.poseT.d); if (this.poseT.t <= 0) this.poseT = null; } }
  }

  // ================================================================== HUMANOID FIGHTER — data-driven role AI
  // roles: tank (Nhôn), archer (Dôn), support (Chôn), duelist (Part 1 / bosses), soldier (summons, practice)
  class HumanoidFighter extends FightEntity {
    constructor(fight, o) {
      super(fight, o);
      this.moveset = C.MOVESETS[o.moveset || 'sword']; this.atkDmg = o.atkDmg || 3; this.reach = o.reach || 2.5; this.atkSpeed = o.atkSpeed || 1;
      this.shield = !!o.shield; this.bow = o.bow || null; this.blockChance = o.blockChance || 0; this.parryChance = o.parryChance || 0;
      this.dodgeChance = o.dodgeChance || 0; this.dodgeCd = o.dodgeCd || 2.2; this.aggression = o.aggression || 0.5; this.tokenMax = o.tokenMax || 2;
      this.prefer = o.prefer || null; this.combo = 0; this.guardT = 0; this.iframesOnHit = o.iframesOnHit || 0;
      this.preferRange = o.preferRange || [7, 12]; this.downable = !!o.downable; this.retreatAt = o.retreatAt || 0;
      if (this.shield) this.guard = { active: false, arcCos: 0.4, reduce: { default: 0.8, physical: 0.9, projectile: 1, fire: 0.55, magic: 0.5, explosion: 0.4 }, costMul: 1.2, parryT: 0, stability: 1 };
      this.guardPts = 60; this.maxGuardPts = 60;
      this.think = Math.random() * 0.2;
      this.enemyRhythm = C.enemyRhythmOn && this.team === 'enemy' && !this.bow && (this.kind !== 'boss' || o.enemyRhythmProfile)
        ? C.ENEMY_MOVESETS[o.enemyRhythmProfile || 'soldier'] : null;
    }
    turnToward(t, maxAngle) {
      const want = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      this.yaw += G.clamp(C.angDiff(this.yaw, want), -maxAngle, maxAngle);
    }
    finishEnemyTurn() {
      const p = this.enemyRhythm;
      this.chain = 0; this.combo = 0; this.readyT = null; this.readyTarget = null; this.variant = null;
      this.cd.atk = p.rest[0] + Math.random() * (p.rest[1] - p.rest[0]);
      this.fight.releaseToken(this);
    }
    stagger(t) {
      super.stagger(t);
      if (this.enemyRhythm && this.staggerT > 0) { this.parryStagger = false; this.finishEnemyTurn(); }
    }
    enemyDeflected(outcome) {
      if (!this.enemyRhythm) return;
      this.chain = 0; this.combo = 0;
      if (this.staggerT > 0) {
        this.parryStagger = true;
        this.setPose('recoil_parried', 0);
      } else if (this.action) {
        this.action.deflect(outcome === 1 ? 'recoil_parried' : 'recoil_blocked');
        this.setPose(this.action.recoilPose, 0, this.action);
      }
    }
    startMove(move, opt) {
      if (!this.enemyRhythm) return super.startMove(move, opt);
      bindEnemyReactions();
      const user = opt || {};
      this.parryStagger = false;
      return super.startMove(C.enemyMove(this, move), Object.assign({}, user, {
        // Approved timings are real seconds, including Zoro's enraged phase.
        speed: 1,
        onWhiff: a => { a.extendRecovery(0.3); this.chain = 0; if (user.onWhiff) user.onWhiff(a); },
        onHit: r => { if (r.blocked || r.parried) this.enemyDeflected(r.parryOutcome || (r.parried ? 1 : 4)); if (user.onHit) user.onHit(r); }
      }));
    }
    spendGuard(c) { if (this.guardPts >= c) { this.guardPts -= c; return true; } this.guardPts = 0; this.guardCd = 2; return false; }
    onZero(hit) {
      if (this.downable) { this.downed = true; this.downT = 6; this.hp = 0; this.cancelState(); this.rig.kneel = true; this.game.ui.hint(this.name + ' bị hạ gục — sẽ đứng dậy sau ít giây!'); this.fight.hudDirty = true; return; }
      super.onZero(hit);
    }
    cancelState() { this.st = 'idle'; this.drawT = 0; if (this.guard) this.guard.active = false; this.rig.blocking = false; }
    raiseGuard(t) { if (!this.guard || (this.guardCd || 0) > 0) return false; this.guard.active = true; this.guard.parryT = Math.random() < this.parryChance ? 0.2 : 0; this.rig.blocking = true; this.guardT = t; return true; }
    update(dt) {
      this.physics(dt); this.t += dt; this.tickPose(dt);
      this.guardCd = Math.max(0, (this.guardCd || 0) - dt); this.guardPts = Math.min(this.maxGuardPts, this.guardPts + 10 * dt);
      if (this.guard) { this.guard.parryT = Math.max(0, this.guard.parryT - dt); if (this.guard.active && (this.guardT -= dt) <= 0) { this.guard.active = false; this.rig.blocking = false; } }
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.downed) { this.moveSpeed = 0; if ((this.downT -= dt) <= 0) { this.downed = false; this.rig.kneel = false; this.hp = this.max * 0.5; this.fight.hudDirty = true; } this.sync(dt); return; }
      if (this.handleStagger(dt)) { this.sync(dt); return; }
      if (this.runAction(dt)) { separate(this, this.fight, dt); this.sync(dt); return; }
      // decisions a few times per second (cheap), movement every frame
      this.think -= dt; this.retarget -= dt;
      if (!this.target || !this.target.alive || this.target.downed || this.target.passive || this.retarget <= 0) { this.retarget = 2.5; this.target = pickTarget(this, this.fight, this.prefer); }
      const t = this.target;
      if (!t) { this.idleMove(dt); this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius;
      if (this.think <= 0) { this.think = 0.15; this.decide(t, d); }
      this.act(t, d, dt);
      separate(this, this.fight, dt);
      this.sync(dt);
    }
    idleMove(dt) { // no target: regroup near the player
      const P = this.game.player.pos, dx = P.x - this.pos.x, dz = P.z - this.pos.z;
      if (this.team === 'hero' && Math.hypot(dx, dz) > 4) this.moveToward(P.x, P.z, this.speed, dt, 3); else this.moveSpeed = 0;
    }
    // reactions (block / dodge), abilities, retreat
    decide(t, d) {
      const inc = this.incoming();
      if (inc && !this.guard?.active) {
        if (this.shield && Math.random() < this.blockChance) { this.raiseGuard(0.7); this.face(inc.pos ? inc : t); }
        else if (this.ready('dodge') && Math.random() < this.dodgeChance) this.dodge(inc);
      }
      if (!this.enemyRhythm) for (const id of this.abilities.ids) if (this.abilities.ready(id, { t, d })) { this.abilities.use(id, { t, d }); break; }
      this.retreating = this.retreatAt > 0 && this.hp / this.max < this.retreatAt && this.nearestFoe(6);
    }
    nearestFoe(r) { let best = null, bd = r; for (const e of (this.team === 'hero' ? this.fight.enemies() : this.fight.heroes())) { if (!e.alive || e.passive) continue; const dd = e.pos.distanceTo(this.pos); if (dd < bd) { bd = dd; best = e; } } return best; }
    act(t, d, dt) {
      if (this.retreating) { // fall back behind the tank / player, regenerate once safe
        const foe = this.nearestFoe(8); const away = foe || t;
        const ax = this.pos.x - away.pos.x, az = this.pos.z - away.pos.z, l = Math.hypot(ax, az) || 1;
        this.moveToward(this.pos.x + ax / l * 4, this.pos.z + az / l * 4, this.speed * 1.1, dt, 0.2);
        if (!this.nearestFoe(6) && !(this.status && this.status.regen)) C.status.apply(this, 'regen', { t: 4, hps: 1.5 });
        return;
      }
      if (this.bow) return this.actArcher(t, d, dt);
      if (this.enemyRhythm) return this.actEnemy(t, d, dt);
      if (this.guard && this.guard.active) { this.moveSpeed = 0; this.face(t); if (d > this.reach + 1.5) this.moveToward(t.pos.x, t.pos.z, this.speed * 0.5, dt, this.reach * 0.8); return; }
      const engage = this.fight.requestToken(this, t, this.tokenMax);
      if (!engage) { // circle at a distance until a slot frees up
        this.orbit = this.orbit || (Math.random() < 0.5 ? 1 : -1);
        const ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1, R = this.reach + 2.2;
        this.moveToward(t.pos.x + ax / l * R - az / l * this.orbit * 1.6, t.pos.z + az / l * R + ax / l * this.orbit * 1.6, this.speed * 0.75, dt, 0.25);
        this.face(t); return;
      }
      if (d > this.reach * 0.85) { this.moveToward(t.pos.x, t.pos.z, this.speed, dt, this.reach * 0.7); return; }
      this.face(t); this.moveSpeed = 0;
      if (this.ready('atk')) {
        const heavy = this.moveset.heavy && Math.random() < 0.18 + this.aggression * 0.1;
        if (heavy) { this.startMove(this.moveset.heavy); this.combo = 0; this.cd.atk = 1.3 / this.atkSpeed; }
        else { this.chain = 1 + Math.floor(Math.random() * (1 + this.aggression * 2.2)); this.combo = 0; this.startMove(this.moveset.light[0]); this.cd.atk = 99; }
      }
    }
    onActionDone() {
      if (this.enemyRhythm) {
        if (this.chain > this.combo + 1 && this.target && this.target.alive && !this.target.downed && !this.target.passive) {
          const d = Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z) - this.target.radius;
          if (d < this.reach * 1.1) { this.combo++; this.startMove(this.moveset.light[this.combo]); return; }
        }
        this.finishEnemyTurn(); return;
      }
      if (this.chain && this.combo + 1 < Math.min(3, this.chain) && this.target && this.target.alive) {
        const t = this.target, d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius;
        if (d < this.reach * 1.1) { this.combo++; this.startMove(this.moveset.light[this.combo]); return; }
      }
      this.chain = 0; this.combo = 0; this.cd.atk = (0.6 + Math.random() * 0.8) / this.atkSpeed; this.fight.releaseToken(this);
    }
    actEnemy(t, d, dt) {
      this.moveSpeed = 0;
      this.turnToward(t, Math.PI / 2 * dt);
      if (!this.ready('atk') || this.staggerT > 0) {
        this.fight.releaseToken(this); this.readyT = null; this.readyTarget = null;
        this.setPose('stance', 0); return;
      }
      if (this.guard && this.guard.active) { this.readyT = null; this.fight.releaseToken(this); this.setPose('guard', 0); return; }
      if (this.variant) {
        const v = this.variant, dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z, len = Math.hypot(dx, dz) || 1;
        const sx = dx / len, sz = dz / len, sp = this.speed * 0.3;
        if (v.kind === 0) this.step(-sx * sp * dt, -sz * sp * dt);
        else if (v.kind === 1) this.step(sz * sp * v.side * dt, -sx * sp * v.side * dt);
        else if (d > this.radius + 0.4) this.step(sx * sp * dt, sz * sp * dt);
        this.moveSpeed = sp; this.setPose('stance', 0);
        if ((v.t -= dt) <= 0) this.variant = null;
        return;
      }
      const engage = this.fight.requestToken(this, t, Math.min(2, this.tokenMax));
      if (!engage) {
        this.readyT = null; this.readyTarget = null;
        const ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1;
        const yaw = this.yaw, side = this.orbit || (this.orbit = Math.random() < 0.5 ? 1 : -1), R = this.reach + 2.2;
        this.moveToward(t.pos.x + ax / l * R - az / l * side, t.pos.z + az / l * R + ax / l * side, this.speed * 0.45, dt, 0.25);
        this.yaw = yaw; return;
      }
      const dash = this.enemyRhythm === C.ENEMY_MOVESETS.zoro && this.abilities.ids.includes('zoro_dash') && this.ready('rhythmDash') && d > 4 && d < 9;
      if (d > this.reach * 0.85 && !dash) {
        this.readyT = null; this.readyTarget = null;
        const yaw = this.yaw;
        this.moveToward(t.pos.x, t.pos.z, this.speed * 0.65, dt, this.reach * 0.7); this.yaw = yaw; return;
      }
      if (this.readyT == null || this.readyTarget !== t) {
        this.readyT = 0.4 + Math.random() * 0.6; this.readyTarget = t;
        if (Math.random() < 0.25) {
          this.variant = { kind: Math.floor(Math.random() * 3), side: Math.random() < 0.5 ? -1 : 1, t: 0.4 + Math.random() * 0.3 };
          this.readyT = null; this.fight.releaseToken(this);
        }
        this.setPose('stance', 0); return;
      }
      this.setPose('stance', 0);
      this.readyT -= dt;
      if (this.readyT > 0 || Math.abs(C.angDiff(this.yaw, Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z))) > Math.PI / 3) return;
      this.readyT = null; this.readyTarget = null; this.combo = 0; this.chain = 0;
      const counter = this.counterPending; this.counterPending = false;
      if (dash) {
        this.startMove(Object.assign({}, this.moveset.counter, { name: 'Lướt chém', pose: 'lunge', lunge: 14, width: 0.5, mul: 1, knock: 7, poise: 22 }), { dmg: 6 });
        this.cd.rhythmDash = 5;
      } else if (counter && this.moveset.counter) this.startMove(this.moveset.counter);
      else {
        const heavy = this.moveset.heavy && Math.random() < 0.18 + this.aggression * 0.1;
        if (heavy) this.startMove(this.moveset.heavy);
        else { this.chain = 1 + Math.floor(Math.random() * this.enemyRhythm.maxChain); this.startMove(this.moveset.light[0]); }
      }
      this.cd.atk = 99;
    }
    // archer: keep a distance band, strafe, draw (visible charge), lead the shot, kite melee threats
    actArcher(t, d, dt) {
      const near = this.nearestFoe(4.5);
      if (near && this.st !== 'draw') { const ax = this.pos.x - near.pos.x, az = this.pos.z - near.pos.z, l = Math.hypot(ax, az) || 1; this.moveToward(this.pos.x + ax / l * 3 - az / l, this.pos.z + az / l * 3 + ax / l, this.speed * 1.1, dt, 0); return; }
      if (this.st === 'draw') {
        this.moveSpeed = 0; this.face(t); this.drawT += dt;
        const k = Math.min(1, this.drawT / this.bow.draw); this.setPose('bowDraw', k);
        if (this.drawT >= this.bow.draw) { this.shoot(t, 1); this.st = 'idle'; this.cd.shoot = this.bow.cd + Math.random() * 0.5; }
        return;
      }
      const [lo, hi] = this.preferRange;
      if (d < lo) { const ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1; this.moveToward(this.pos.x + ax / l * 2, this.pos.z + az / l * 2, this.speed, dt, 0); }
      else if (d > hi) this.moveToward(t.pos.x, t.pos.z, this.speed, dt, hi - 1);
      else { this.strafe = this.strafe || (Math.random() < 0.5 ? 1 : -1); const ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1; this.moveToward(this.pos.x - az / l * this.strafe * 1.5, this.pos.z + ax / l * this.strafe * 1.5, this.speed * 0.5, dt, 0); if (Math.random() < 0.01) this.strafe *= -1; this.face(t); }
      if (this.ready('shoot') && d < 22) { _a.set(this.pos.x, this.pos.y + 1.5, this.pos.z); if (C.los(_a, t)) { this.st = 'draw'; this.drawT = 0; this.game.audio.play('bowDraw'); } }
    }
    shoot(t, k, spread) {
      const g = this.game, o = V3(this.pos.x, this.pos.y + 1.5, this.pos.z), sp = this.bow.speed || 34;
      const tc = t.center || V3(t.pos.x, t.pos.y + 1, t.pos.z), dist = o.distanceTo(tc), tt = dist / sp;
      const tv = t.vel || (t.isPlayer ? g.player.vel : V3(0, 0, 0));
      const aim = V3(tc.x + tv.x * tt * 0.8, tc.y, tc.z + tv.z * tt * 0.8).sub(o).normalize();
      if (spread) aim.applyAxisAngle(V3(0, 1, 0), spread);
      const v = aim.multiplyScalar(sp); v.y += 0.5 * 7 * tt; // gravity compensation
      g.projectiles.spawn({ type: 'arrow', pos: o, vel: v, gravity: 7, team: this.team, dmg: this.bow.dmg * k, owner: this, life: 2.5, poise: 6, knock: 2 });
      this.rig.trigger && this.rig.trigger('shoot', 0.3); g.audio.play('bowRelease');
    }
  }
  const _a = V3(0, 0, 0);

  // ---- ally abilities (data-driven)
  C.registerAbility({ id: 'taunt', name: 'Khiêu khích', desc: 'Kéo kẻ địch gần đó về phía Nhôn trong 4 giây.', kind: 'defense', cooldown: 12, castTime: 0.3, anim: 'cast',
    canUse: (o, c) => o.fight.enemies().filter(e => e.alive && !e.passive && e.target && e.target !== o && e.pos.distanceTo(o.pos) < 9).length >= 1 && o.hp / o.max > 0.3,
    execute(o) { for (const e of o.fight.enemies()) if (e.alive && !e.passive && e.pos.distanceTo(o.pos) < 9 && e.kind !== 'boss') { e.forcedTarget = o; e.forcedT = 4; e.target = o; } else if (e.alive && e.kind === 'boss' && e.pos.distanceTo(o.pos) < 9) { e.target = o; e.retarget = 2; } o.raiseGuard && o.raiseGuard(1.2); C.vfx.text(o, 'KHIÊU KHÍCH!', '#ffb050'); o.fight.telegraphRing(o.pos.clone(), 3, 0.5, '#ffb050'); o.game.audio.play('block'); } });
  C.registerAbility({ id: 'volley', name: 'Mưa tên', desc: 'Dôn bắn 3 mũi tên toả ra.', kind: 'attack', cooldown: 9, castTime: 0.35, anim: 'shoot',
    canUse: (o, c) => !!(c.t && c.d > 3 && c.d < 18),
    execute(o, c) { if (!c.t || !c.t.alive) return; for (const s of [-0.12, 0, 0.12]) o.shoot(c.t, 0.8, s); C.vfx.text(o, 'MƯA TÊN', '#ffe27a'); } });
  C.registerAbility({ id: 'mark', name: 'Đánh dấu', desc: 'Chôn đánh dấu mục tiêu: nhận thêm 25% sát thương trong 6 giây.', kind: 'support', cooldown: 12, castTime: 0.3, anim: 'shoot',
    canUse: (o, c) => !!(c.t && c.t.alive && !(c.t.status && c.t.status.mark) && c.d < 18),
    execute(o, c) { if (!c.t || !c.t.alive) return; C.status.apply(c.t, 'mark', { t: 6 }); C.vfx.text(c.t, 'BỊ ĐÁNH DẤU', '#d48aff'); o.game.audio.play('magic'); } });
  C.registerAbility({ id: 'healShot', name: 'Mũi tên hồi phục', desc: 'Chôn hồi máu cho đồng đội yếu nhất (kể cả người chơi).', kind: 'support', cooldown: 14, castTime: 0.4, anim: 'cast',
    canUse: o => !!o.fight.heroes().find(h => h.alive && !h.downed && h.hp / h.max < 0.5),
    execute(o) { const h = o.fight.heroes().filter(x => x.alive && !x.downed).sort((a, b) => a.hp / a.max - b.hp / b.max)[0]; if (!h) return; C.status.apply(h, 'regen', { t: 4, hps: h.isPlayer ? 2 : 3 }); C.vfx.text(h, '+ HỒI MÁU', '#7dff9a'); o.game.particles.burst(h.pos.x, h.pos.y + 1.2, h.pos.z, '#7dff9a', 14, { glow: true, speed: 2, up: 2 }); o.game.audio.play('correct'); } });

  // factory for the hero team (same for boss fight, practice arena)
  function makeAlly(fight, kind, pos, o) {
    o = o || {};
    const cfg = {
      nhon: { name: 'Nhôn', role: 'tank', spec: 'nhon', weapon: G.I.DIAMOND_SWORD, shield: true, moveset: 'sword', atkDmg: 4, reach: 2.6, blockChance: 0.8, parryChance: 0.15, dodgeChance: 0.1, aggression: 0.6, abilities: ['taunt'], stats: { armor: 30, poise: 40, kbRes: 0.4 }, hp: 70, retreatAt: 0.2 },
      don: { name: 'Dôn', role: 'archer', spec: 'don', weapon: G.I.BOW, bow: { dmg: 4, draw: 0.75, cd: 0.6, speed: 34 }, dodgeChance: 0.6, abilities: ['volley'], stats: { armor: 18, poise: 18 }, hp: 60, preferRange: [7, 12], retreatAt: 0.25 },
      chon: { name: 'Chôn', role: 'support', spec: 'chon2', weapon: G.I.BOW, bow: { dmg: 3.5, draw: 0.85, cd: 0.8, speed: 32 }, dodgeChance: 0.6, abilities: ['healShot', 'mark'], stats: { armor: 18, poise: 18 }, hp: 60, preferRange: [8, 13], retreatAt: 0.3,
        prefer: h => !!(h.target && (h.target.role === 'archer' || h.target.isPlayer)) }
    }[kind];
    const c = new G.Character(cfg.spec, { name: cfg.name });
    if (o.armor !== false) c.setArmor('diamond');
    if (o.sword) c.setSword(o.sword); else c.setWeapon(cfg.weapon);
    if (cfg.shield && o.shield !== false) c.setShield('diamond');
    return new HumanoidFighter(fight, Object.assign({ id: kind, team: 'hero', rig: c, pos, yaw: o.yaw || 0, downable: true, iframesOnHit: 0.2, speed: 3.7 }, cfg, o.override || {}));
  }

  // ================================================================== BOSS CONTROLLER (phases + weighted abilities)
  // phases: [{ name, at (hp fraction to enter), speedMul, dmgMul, abilities:[{id, w, min, max}], enter(boss) }]
  const BossMixin = {
    initBoss(phases) { this.phases = phases; this.phaseIdx = 0; this.speedBase = this.speed; this.dmgMul = 1; },
    currentPhase() { return this.phases && this.phases[this.phaseIdx]; },
    updatePhase() {
      const k = this.hp / this.max;
      while (this.phaseIdx + 1 < this.phases.length && k <= this.phases[this.phaseIdx + 1].at) {
        this.phaseIdx++; const p = this.phases[this.phaseIdx];
        if (p.speedMul) this.speed = this.speedBase * p.speedMul; if (p.dmgMul) this.dmgMul = p.dmgMul;
        if (p.enter) p.enter(this);
        this.fight.hudDirty = true; C.events.emit('phase', { boss: this, phase: p });
      }
    },
    chooseAbility(d) {
      const opts = (this.currentPhase().abilities || []).filter(a => (a.min == null || d >= a.min) && (a.max == null || d <= a.max * (this.rig.scaleMul || 1)) && this.abilities.ready(a.id, { t: this.target, d }));
      let sum = 0; for (const a of opts) sum += a.w; if (!sum) return null;
      let r = Math.random() * sum; for (const a of opts) { r -= a.w; if (r <= 0) return a.id; } return opts[0].id;
    }
  };

  // ------------------------------------------------------------------ LUFFY ĐẠT (giant brawler)
  C.registerAbility({ id: 'luffy_punch', name: 'Đấm sắt', kind: 'boss', cooldown: 2.2, execute(o) { o.st = 'punch'; o.stT = 0.65; o.rig.trigger('windup', 0.65); } });
  C.registerAbility({ id: 'luffy_combo', name: 'Liên hoàn quyền', kind: 'boss', cooldown: 6, execute(o) { o.st = 'combo'; o.comboN = 3; o.comboT = 0.5; o.rig.trigger('combo', 1.5); } });
  C.registerAbility({ id: 'luffy_stomp', name: 'Dậm đất', kind: 'boss', cooldown: 7, execute(o) { o.st = 'stomp'; o.stT = 0.65; o.rig.trigger('stompUp', 0.65); o.fight.telegraphRing(o.pos.clone(), 8.5, 0.65, '#ffb040'); } });
  C.registerAbility({ id: 'luffy_charge', name: 'Lao húc', kind: 'boss', cooldown: 8, execute(o) { o.st = 'chargeWind'; o.stT = 0.6; o.rig.trigger('roar', 0.6); o.game.audio.play('roar'); o.fight.telegraphRing(o.pos.clone(), 1.6, 0.6, '#ff6040'); /* [09/12] the rush had no warning at all */ } });
  class LuffyDatBoss extends FightEntity {
    constructor(fight, pos) {
      super(fight, { id: 'luffy', name: 'Luffy Đạt', team: 'enemy', kind: 'boss', rig: G.createLuffyDat(), hp: 300, radius: 1.2, height: 3.5, speed: 2.3, pos, needsLon: true, heavy: true,
        stats: { armor: 30, poise: 160, kbRes: 0.85 }, abilities: ['luffy_punch', 'luffy_combo', 'luffy_stomp', 'luffy_charge'] });
      this.quakesDone = []; this.giant = false;
      this.initBoss([
        { name: 'Đấu sĩ thép', at: 1, abilities: [{ id: 'luffy_punch', w: 4, max: 3.6 }, { id: 'luffy_combo', w: 2, max: 3.4 }, { id: 'luffy_stomp', w: 2, max: 6.5 }, { id: 'luffy_charge', w: 1.5, min: 6, max: 16 }] },
        /* [09/12] the giant form used to be slowed TWICE: speedMul 0.9 here and another x0.9 in the chase. One slowdown only. */
        { name: 'Khổng lồ', at: 0.55, dmgMul: 1.3, speedMul: 1, abilities: [{ id: 'luffy_punch', w: 3, max: 3.6 }, { id: 'luffy_combo', w: 3, max: 3.4 }, { id: 'luffy_stomp', w: 3, max: 7 }, { id: 'luffy_charge', w: 2, min: 5, max: 18 }],
          enter(b) { b.giant = true; b.radius = 1.6; b.height = 4.7; b.rig.setScaleMul(1.36); b.rig.trigger('roar', 1.1); b.st = 'roar'; b.stT = 1.1; b.game.audio.play('roar'); b.game.ui.hint('Luffy Đạt KHỔNG LỒ HOÁ!'); b.game.cameraShake(0.15, 0.5); } }
      ]);
    }
    onZero() { this.yield(); }
    yield() { this.yielded = true; this.alive = true; this.hp = 0; this.rig.kneel = true; this.passive = true; this.fight.onBossYield(this); }
    cancelState() { if (this.st !== 'quake') { this.st = 'recover'; this.stT = 0.6; } }
    stagger(t) { if (this.st === 'quake') return; super.stagger(t); C.vfx.text(this, 'CHOÁNG!', '#ffd23a'); }
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      if (this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (C.bossRhythmOn && this.runBossAction(dt)) { this.sync(dt); return; }
      this.updatePhase();
      const hpk = this.hp / this.max;
      for (const th of [0.75, 0.45, 0.2]) if (hpk < th && !this.quakesDone.includes(th) && this.st !== 'quake' && this.staggerT <= 0) { this.quakesDone.push(th); this.startQuake(); break; }
      if (this.handleStagger(dt)) { this.sync(dt); return; }
      this.retarget -= dt;
      if (!this.target || !this.target.alive || this.target.downed || this.retarget <= 0) { this.retarget = 3; this.target = pickTarget(this, this.fight, h => h.isPlayer); }
      const t = this.target; if (!t) { this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius, S = this.rig.scaleMul, M = this.dmgMul;
      if (C.bossRhythmOn && ['punch', 'combo', 'stomp', 'chargeWind', 'quake'].includes(this.st)) { this.beginRhythm(this.st); this.sync(dt); return; }
      switch (this.st) {
        case 'roar': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) this.st = 'idle'; break;
        case 'quake': this.updateQuake(dt); break;
        case 'punch':
          this.moveSpeed = 0; this.face(t);
          if ((this.stT -= dt) <= 0) { this.rig.trigger('punch', 0.3); g.audio.play('hit'); this.strikeCone(3.6 * S, 0.35, 7 * M, 9, { poise: 30, guardBreak: 1 }); this.st = 'recover'; this.stT = 0.9; }
          break;
        case 'combo':
          this.moveSpeed = 0; this.face(t); this.comboT -= dt;
          if (this.comboT <= 0 && this.comboN > 0) { this.comboN--; this.comboT = 0.38; g.audio.play('swingHeavy'); this.strikeCone(3.2 * S, 0.3, 3.2 * M, 3, { poise: 12 }); }
          if (this.comboN <= 0 && this.comboT <= 0) { this.st = 'recover'; this.stT = 0.8; }
          break;
        case 'stomp':
          this.moveSpeed = 0;
          if ((this.stT -= dt) <= 0) { this.rig.trigger('stomp', 0.4); g.audio.play('quake'); g.cameraShake(0.12, 0.3); this.fight.shockwave(this.pos.clone(), 8.5, 0.9, 5 * M, 6, this); this.st = 'recover'; this.stT = 1.0; }
          break;
        case 'chargeWind': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.st = 'charge'; this.stT = 0.75; this.chargeTime = 0.75; this.chargeDir = V3(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z).normalize(); this.chargeId = C.newId(); } break;
        case 'charge': {
          this.step(this.chargeDir.x * 13 * dt, this.chargeDir.z * 13 * dt); this.moveSpeed = 8; this.yaw = Math.atan2(this.chargeDir.x, this.chargeDir.z);
          for (const h of this.fight.heroesAndPlayer()) if (h.alive && !h.downed && Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < this.radius + h.radius + 0.4) C.damage(h, { id: this.chargeId, amount: 6 * M, source: this, from: this.pos, knock: 9, poise: 30, guardBreak: 1, kind: 'charge' });
          if ((this.stT -= dt) <= 0) { this.st = 'recover'; this.stT = 1.1; } // long recovery = punish window
          break;
        }
        case 'recover': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) this.st = 'idle'; break;
        default: {
          const id = this.chooseAbility(d);
          if (id) this.abilities.use(id, { t, d });
          else this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 2.2 * S);
        }
      }
      separate(this, this.fight, dt);
      this.sync(dt);
    }
    strikeCone(range, cone, dmg, knock, extra) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), id = C.newId();
      let hits = 0;
      for (const h of this.fight.heroesAndPlayer()) {
        if (!h.alive || h.downed) continue;
        const dx = h.pos.x - this.pos.x, dz = h.pos.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d - h.radius > range || (dx * fx + dz * fz) / (d || 1) < cone) continue;
        const r = C.damage(h, Object.assign({ id, amount: dmg, source: this, from: this.pos.clone(), knock, kind: 'punch' }, extra || {})); if (r && !r.evaded) hits++;
      }
      return hits;
    }
    beginRhythm(kind) {
      const g = this.game, S = this.rig.scaleMul || 1, M = this.dmgMul || 1;
      const punch = (combo, left) => ({ prep: combo ? .35 : .65, strike: .45, recovery: combo ? .35 : .9, trigger: left ? 'attack' : 'punch', charge: 'windup',
        contactHit: () => { g.audio.play('hit'); return this.strikeCone((combo ? 3.2 : 3.6) * S, .35, (combo ? 3.2 : 7) * M, combo ? 3 : 9, { poise: combo ? 12 : 30, guardBreak: combo ? 0 : 1 }); } });
      if (kind === 'punch') return this.startBossAction(punch(false));
      if (kind === 'combo') {
        let n = 0;
        const next = () => { const spec = punch(true, n % 2); n++; spec.recovery = n === 3 ? .8 : .18; spec.onDone = () => { if (n < 3 && this.alive && !this.passive) next(); }; this.startBossAction(spec); };
        next(); return;
      }
      if (kind === 'chargeWind') return this.startBossAction({ prep: .6, strike: .3, active: .75, follow: .2, recovery: 1.1, trigger: 'charge', charge: 'roar',
        activeTick: (dt, a) => { this.step(Math.sin(a.yaw) * 13 * dt, Math.cos(a.yaw) * 13 * dt); this.moveSpeed = 8; let hits = 0; for (const h of this.fight.targetsFor(this)) if (h.pos.distanceTo(this.pos) < this.radius + h.radius + .4) { const r = C.damage(h, { id: a.id, amount: 6 * M, source: this, from: this.pos, knock: 9, poise: 30, guardBreak: 1, kind: 'charge' }); if (r && !r.evaded) hits++; } return hits; } });
      const quake = kind === 'quake', radius = quake ? 11 : 8.5;
      this.startBossAction({ prep: quake ? 1.7 : .65, strike: .4, recovery: quake ? 1.2 : 1, trigger: 'stomp', charge: 'stompUp', unblockable: true,
        onStart: a => this.fight.telegraphRing(this.pos.clone(), radius, a.move.windup, '#ff6040'),
        poseTick: a => { if (quake) this.rig.hover = a.phase === 'windup' ? Math.sin(a.phaseK * Math.PI) * 3 : 0; },
        onCancel: () => { this.rig.hover = 0; },
        contactHit: () => {
          g.audio.play('quake'); g.cameraShake(quake ? .35 : .12, .4);
          if (!quake) { this.fight.shockwave(this.pos.clone(), radius, .9, 5 * M, 6, this); return true; }
          this.rig.hover = 0; let hits = 0; const id = C.newId();
          for (const h of this.fight.heroesAndPlayer()) {
            const d = Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z);
            if (!h.alive || h.downed || d >= 11 || h.isPlayer && !g.player.onGround) continue;
            const r = C.damage(h, { id, amount: 12 * M * (1 - d / 16), source: this, from: this.pos.clone(), knock: 8, poise: 40, kind: 'quake', unblockable: true });
            if (r && !r.evaded) hits++;
          }
          return hits;
        } });
    }
    // ĐẠI ĐỊA CHẤN — leap, glowing cracks + big telegraph circle, slam with bounded camera shake (jump / dodge to avoid)
    startQuake() {
      const g = this.game; this.st = 'quake'; this.quakeT = 0; this.quakeOrigin = this.pos.clone();
      g.ui.questBanner('ĐẠI ĐỊA CHẤN!', 'Nhảy lên đúng lúc, lướt né (F) hoặc chạy ra khỏi vòng đỏ!', false);
      g.audio.play('roar'); this.rig.trigger('stompUp', 1.7);
      this.fight.cracks(this.pos.clone(), 11, 1.7);
      this.fight.telegraphRing(this.pos.clone(), 11, 1.7, '#ff3a20');
    }
    updateQuake(dt) {
      const g = this.game; this.moveSpeed = 0; this.quakeT += dt;
      this.rig.hover = this.quakeT < 1.5 ? Math.sin(Math.min(1, this.quakeT / 1.5) * Math.PI / 2) * 3 : Math.max(0, 3 - (this.quakeT - 1.5) * 25);
      if (this.quakeT >= 1.7 && !this.slammed) {
        this.slammed = true; this.rig.hover = 0; this.rig.trigger('stomp', 0.5);
        g.audio.play('quake'); g.cameraShake(0.35, 0.9); C.hitstop(0.08);
        const id = C.newId();
        for (const h of this.fight.heroesAndPlayer()) {
          if (!h.alive || h.downed) continue;
          const d = Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z);
          const airborne = h.isPlayer ? !g.player.onGround : false;
          if (d < 11 && !airborne) C.damage(h, { id, amount: 12 * this.dmgMul * (1 - d / 16), source: this, from: this.pos.clone(), knock: 8, poise: 40, kind: 'quake', unblockable: true });
        }
        for (let k = 0; k < 30; k++) { const a = Math.random() * 6.28, r = Math.random() * 10; g.particles.burst(this.pos.x + Math.cos(a) * r, this.pos.y + 0.3, this.pos.z + Math.sin(a) * r, Math.random() < 0.5 ? '#7c7f83' : '#5a5045', 1, { speed: 3, up: 5 }); }
      }
      if (this.quakeT > 2.6) { this.st = 'recover'; this.stT = 0.9; this.slammed = false; }
    }
  }
  Object.assign(LuffyDatBoss.prototype, BossMixin);

  // ------------------------------------------------------------------ ZORO SƠN PHASE 1 (+ summoned soldiers)
  C.registerAbility({ id: 'zoro_dash', name: 'Lướt chém', kind: 'boss', cooldown: 5, canUse: (o, c) => c.d > 4 && c.d < 9, execute(o) { o.st = 'dashWind'; o.stT = 0.4; o.rig.trigger('windup', 0.4); o.fight.telegraphRing(o.pos.clone(), 1.2, 0.4, '#cfe3ff'); } });
  class ZoroPhase1Controller extends HumanoidFighter {
    constructor(fight, pos, o) {
      o = o || {};
      const soldier = !!o.soldier;
      super(fight, Object.assign({
        id: o.id || 'zoro1', name: o.name || 'Zoro Sơn', team: 'enemy', kind: soldier ? 'soldier' : 'boss', role: 'duelist',
        rig: G.createZoroP1({ name: o.name || 'Zoro Sơn', tagColor: soldier ? '#d9dfe8' : '#cfe3ff' }), hp: o.hp || (soldier ? 38 : 260), radius: 0.5, height: 1.9, speed: soldier ? 3.3 : 3.8, pos, needsLon: !soldier && !o.practice,
        moveset: 'blade', atkDmg: soldier ? 3 : 5, reach: 2.4, shield: true, blockChance: soldier ? 0.25 : 0.65, parryChance: soldier ? 0 : 0.25, dodgeChance: soldier ? 0.25 : 0.55, dodgeCd: soldier ? 4 : 2.2,
        enemyRhythmProfile: soldier ? 'soldier' : 'zoro',
        aggression: soldier ? 0.4 : 0.8, tokenMax: 2, stats: soldier ? { armor: 15, poise: 25, kbRes: 0.1 } : { armor: 24, poise: 70, kbRes: 0.4 },
        abilities: soldier ? [] : ['zoro_dash']
      }, o));
      this.soldier = soldier; this.practice = !!o.practice; this.prefer = o.prefer || (soldier ? null : h => h.isPlayer);
      if (!soldier) this.initBoss([
        { name: 'Kiếm sĩ giáp sắt', at: 1, abilities: [] },
        { name: 'Nổi giận', at: 0.4, speedMul: 1.2, enter(b) { b.aggression = 1; b.atkSpeed = 1.2; b.dodgeCd = 1.6; C.vfx.text(b, 'NỔI GIẬN!', '#ff6a4a'); b.game.audio.play('roar'); } }
      ]);
    }
    onZero(info) {
      if (this.soldier || this.practice) { HumanoidFighter.prototype.onZero.call(this, info); return; }
      this.alive = true; this.hp = 0; this.passive = true; this.rig.kneel = true; this.fight.onZoroP1Down(this);
    }
    // after a successful block: a TELEGRAPHED counter (0.34 s windup + flash) instead of an instant one
    onGuard(res) {
      if (this.soldier || !(res.blocked || res.parried) || this.action) return;
      if (this.enemyRhythm) { if (Math.random() < 0.55) this.counterPending = true; return; }
      if (Math.random() < 0.55) { this.guard.active = false; this.rig.blocking = false; this.startMove(C.MOVESETS.blade.counter); this.game.particles.burst(this.pos.x, this.pos.y + 1.9, this.pos.z, '#ff4040', 5, { glow: true, speed: 1, gravity: 0, life: 0.35 }); }
    }
    decide(t, d) { if (!this.soldier) this.updatePhase(); super.decide(t, d); }
    act(t, d, dt) {
      if (this.st === 'dashWind') { this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.st = 'dash'; this.stT = 0.38; this.dashTime = 0.38; this.dashDir = V3(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z).normalize(); this.dashId = C.newId(); this.setPose('lunge', 0.5); this.game.audio.play('dodge'); } return; }
      if (this.st === 'dash') {
        this.step(this.dashDir.x * 14 * dt, this.dashDir.z * 14 * dt); this.moveSpeed = 8; this.setPose('lunge', 0.55);
        for (const h of this.fight.targetsFor(this)) if (Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < 1.4) C.damage(h, { id: this.dashId, amount: 6 * (this.dmgMul || 1), source: this, from: this.pos.clone(), knock: 7, poise: 22, kind: 'dash' });
        if ((this.stT -= dt) <= 0) { this.st = 'idle'; this.cd.atk = 0.8; }
        return;
      }
      super.act(t, d, dt);
    }
    // Zoro reads the player's swing: guard up (sometimes a parry) when the player winds up near him
    incoming() {
      const W = this.game.weapons;
      if (!this.soldier && W.action && W.action.phase === 'windup' && Math.hypot(this.pos.x - this.game.player.pos.x, this.pos.z - this.game.player.pos.z) < 3.6) return W.playerC;
      return super.incoming();
    }
  }
  Object.assign(ZoroPhase1Controller.prototype, BossMixin);
  class SummonedSoldierEntity extends ZoroPhase1Controller {
    constructor(fight, pos, n, prefer) { super(fight, pos, { id: 'soldier' + n, name: 'Lính triệu hồi ' + n, soldier: true, hp: 38, prefer }); this.summonIndex = n; }
  }

  // ------------------------------------------------------------------ ZORO SƠN PHASE 2 (+ clones) — mage
  C.registerAbility({ id: 'zoro_orbs', name: 'Cầu phép', kind: 'boss', cooldown: 2.6, execute(o, c) { o.castOrbs(c.t); } });
  C.registerAbility({ id: 'zoro_teleport', name: 'Dịch chuyển', kind: 'move', cooldown: 6.5, execute(o) { o.st = 'vanish'; o.stT = 0.35; o.rig.trigger('vanish', 0.35); o.game.audio.play('teleport'); o.game.particles.burst(o.pos.x, o.pos.y + 1.4, o.pos.z, '#e070ff', 14, { glow: true, speed: 3 }); } });
  C.registerAbility({ id: 'zoro_circle', name: 'Vòng phép', kind: 'aoe', cooldown: 5.5, execute(o, c) { if (C.bossRhythmOn && o.castCircle) return o.castCircle(c.t); o.rig.trigger('summon', 0.6); o.fight.magicCircle(c.t.pos.clone(), 2.4, 1.2, o.clone ? 5 : 7, o); } });
  C.registerAbility({ id: 'clone_orb', name: 'Cầu phép nhỏ', kind: 'boss', cooldown: 3.6, execute(o, c) { o.castOrbs(c.t, 1); } });
  C.registerAbility({ id: 'clone_teleport', name: 'Dịch chuyển', kind: 'move', cooldown: 9, execute(o) { C.ABILITIES.zoro_teleport.execute(o); } });
  C.registerAbility({ id: 'clone_circle', name: 'Vòng phép nhỏ', kind: 'aoe', cooldown: 8, execute(o, c) { C.ABILITIES.zoro_circle.execute(o, c); } });
  class ZoroPhase2Controller extends FightEntity {
    constructor(fight, pos, o) {
      o = o || {};
      const clone = !!o.clone;
      super(fight, { id: o.id || 'zoro2', name: o.name || 'Zoro Sơn — Thức tỉnh', team: 'enemy', kind: clone ? 'clone' : 'boss', rig: G.createZoroP2({ clone, name: o.name }), hp: o.hp || 330, radius: 0.55, height: 2.4, speed: clone ? 3.2 : 3.6, pos, needsLon: !clone && !o.practice,
        stats: clone ? { armor: 5, poise: 30 } : { armor: 13, poise: 90, kbRes: 0.5, resist: { magic: 0.5 } },
        abilities: clone ? ['clone_orb', 'clone_teleport', 'clone_circle'] : ['zoro_orbs', 'zoro_teleport', 'zoro_circle'] });
      this.clone = clone; this.prefer = o.prefer || null; this.practice = !!o.practice;
      this.cd = {};
      this.abilities.cd = { zoro_orbs: 1.5 + Math.random(), zoro_teleport: 6, zoro_circle: 4, clone_orb: 1.5 + Math.random(), clone_teleport: 6, clone_circle: 5 };
      const A = clone ? [{ id: 'clone_orb', w: 3 }, { id: 'clone_circle', w: 1.5 }] : [{ id: 'zoro_orbs', w: 3 }, { id: 'zoro_circle', w: 2 }];
      this.initBoss(clone ? [{ name: 'Phân thân', at: 1, abilities: A }] : [
        { name: 'Thức tỉnh', at: 1, abilities: A },
        { name: 'Phân thân', at: 0.72, abilities: A, enter: b => b.fight.split && b.fight.split(b) },
        { name: 'Triệu hồi', at: 0.45, abilities: A, enter: b => b.fight.summon && b.fight.summon(b, 2) },
        { name: 'Đại triệu hồi', at: 0.22, abilities: A.concat([{ id: 'zoro_circle', w: 2 }]), speedMul: 1.15, enter: b => b.fight.grandSummon && b.fight.grandSummon(b) }
      ]);
    }
    onZero() {
      if (this.clone || this.practice) { this.alive = false; this.die(); this.game.audio.play('teleport'); this.fight.hudDirty = true; return; }
      this.alive = true; this.hp = 0; this.passive = true; this.rig.kneel = true; this.fight.onZoroP2Down(this);
    }
    die() { this.fight.releaseToken(this); this.game.particles.burst(this.pos.x, this.pos.y + 1, this.pos.z, '#c070ff', 22, { glow: true, speed: 4, up: 2 }); this.rig.root.visible = false; this.removeT = 0.1; }
    cancelState() { this.st = 'idle'; }
    castCircle(t) {
      if (!t) return;
      const point = t.pos.clone();
      this.startBossAction({ prep: 1.2, strike: .5, recovery: .85, trigger: 'summon', unblockable: true, punishMiss: false,
        onStart: a => this.fight.telegraphRing(point.clone(), 2.4, a.move.windup, '#c14dff'),
        contactHit: () => { this.fight.magicCircle(point, 2.4, 0, this.clone ? 5 : 7, this); return true; } });
    }
    castOrbs(t, n) {
      const g = this.game; if (!t) return; n = n || 3;
      if (C.bossRhythmOn && !this._orbRelease) return this.startBossAction({ prep: .6, strike: .5, recovery: .7, trigger: 'cast', punishMiss: false,
        contactHit: () => { this._orbRelease = true; try { this.castOrbs(t, n); } finally { this._orbRelease = false; } return true; } });
      if (!this._orbRelease) this.rig.trigger('cast', 0.5); g.audio.play('magic');
      const tc = t.center || V3(t.pos.x, t.pos.y + 1, t.pos.z);
      for (let k = 0; k < n; k++) {
        const o = V3(this.pos.x, this.pos.y + 2.2 + this.rig.hover, this.pos.z), aim = tc.clone().sub(o).normalize();
        aim.applyAxisAngle(V3(0, 1, 0), (k - (n - 1) / 2) * 0.35);
        g.projectiles.spawn({ type: 'orb', pos: o, vel: aim.multiplyScalar(11), team: 'enemy', dmg: this.clone ? 3 : 4, owner: this, life: 3.2, homing: { target: t, turn: 1.1 }, poise: 10, knock: 3 });
      }
    }
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      this.updatePhase();
      if (C.bossRhythmOn && this.runBossAction(dt)) { this.sync(dt); return; }
      if (this.handleStagger(dt)) { this.sync(dt); return; }
      this.retarget -= dt;
      if (!this.target || !this.target.alive || this.target.downed || this.retarget <= 0) { this.retarget = 3.5; this.target = pickTarget(this, this.fight, this.prefer); }
      const t = this.target; if (!t) { this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      if (this.st === 'vanish') {
        this.moveSpeed = 0;
        if ((this.stT -= dt) <= 0) {
          const p = this.fight.randomArenaPoint(t.pos, 8); this.pos.set(p.x, g.world.groundY(p.x, p.z, this.pos.y + 3), p.z);
          this.rig.root.position.copy(this.pos); this.rig.model.scale.setScalar(0.05); this.st = 'idle'; this.invuln = 0.3;
          g.particles.burst(this.pos.x, this.pos.y + 1.4, this.pos.z, '#e070ff', 18, { glow: true, speed: 3 });
        }
        this.sync(dt); return;
      }
      // keep 6–9 blocks away and strafe; blink away when cornered
      this.orbit = this.orbit || (Math.random() < 0.5 ? 1 : -1);
      const ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1, want = this.clone ? 7 : 7.5;
      this.moveToward(t.pos.x + ax / l * want - az / l * this.orbit * 2, t.pos.z + az / l * want + ax / l * this.orbit * 2, this.speed, dt, 0.3);
      this.face(t); if (Math.random() < 0.004) this.orbit *= -1;
      const tp = this.clone ? 'clone_teleport' : 'zoro_teleport';
      if (d < 2.8 && this.abilities.ready(tp)) this.abilities.use(tp);
      else if (!this.abilities.casting) { const id = this.chooseAbility(d); if (id) this.abilities.use(id, { t, d }); }
      separate(this, this.fight, dt);
      this.sync(dt);
    }
  }
  Object.assign(ZoroPhase2Controller.prototype, BossMixin);
  class CloneEntity extends ZoroPhase2Controller {
    constructor(fight, pos, n, prefer) { super(fight, pos, { id: 'clone' + n, name: 'Phân thân ' + n, clone: true, hp: 48, prefer }); this.cloneIndex = n; }
  }

  // ================================================================== BOSS FIGHT (Part 2 hall encounter)
  class BossFight extends CombatManager {
    constructor(game) { super(game, 'boss'); }
    get arenaDef() { const h = G.ISLAND.hall; return { type: 'ellipse', x: h.x, z: h.z, rx: h.rx * 0.86, rz: h.rz * 0.86, y: h.y }; }
    spawnAllies() {
      const h = G.ISLAND.hall;
      ['nhon', 'don', 'chon'].forEach((k, i) => this.add(makeAlly(this, k, { x: h.x + 7 + i * 1.8, y: h.y, z: h.z + 8 - i * 1.2 }, { yaw: Math.PI + 0.5 })));
    }
    start(stage) {
      const g = this.game, h = G.ISLAND.hall, s = g.state.part2;
      this.end(true); this.gen = (this.gen || 0) + 1;
      this.arena = this.arenaDef; this.stage = stage; this.entities = []; this.fx = []; this.failed = false;
      this.activate();
      g.npcs.list.forEach(n => { if (['don', 'nhon', 'chon', 'lon', 'luffy', 'zoro'].includes(n.id)) n.visible = false; });
      this.spawnAllies();
      g.player.hp = Math.max(g.player.hp, Math.round(g.player.maxHp * 0.75));
      const inv = g.inventory, h0 = inv.held();
      if (!(h0 && G.WEAPONS[h0.id])) {
        const pref = [G.I.DIAMOND_SWORD, G.I.SWORD_BAT, G.I.GOLD_SWORD, G.I.IRON_SWORD, G.I.BATTLE_AXE, G.I.WAR_HAMMER, G.I.SPEAR, G.I.STONE_SWORD, G.I.WOOD_SWORD];
        for (const id of pref) { const k = inv.slots.findIndex((sl, i) => i < 9 && sl && sl.id === id); if (k >= 0) { inv.select(k); break; } }
      }
      if (stage === 'luffy') { this.boss = this.add(new LuffyDatBoss(this, { x: h.x - 2, y: h.y, z: h.z - 6 })); this.spectator('zoro'); }
      else if (stage === 'zoro1') { this.spectator('luffy'); this.boss = this.add(new ZoroPhase1Controller(this, { x: h.x - 1, y: h.y, z: h.z - 5 })); }
      else if (stage === 'zoro2') { this.spectator('luffy'); this.boss = this.add(new ZoroPhase2Controller(this, { x: h.x - 1, y: h.y, z: h.z - 5 })); g.setMood('void', 1); }
      /* [Đợt 2 – A2-5] the clones (Zoro P2 rig) and the summoned iron soldiers (Zoro P1 rig) are made in the middle of the fight: compile them in the
         background now (hidden, thrown away afterwards; the real ones reuse the programs). ?nocutwarm = old. */
      if (g.a2WarmBackground && (stage === 'zoro1' || stage === 'zoro2')) g.a2WarmBackground([() => G.createZoroP2({ clone: true, name: 'Phân thân 1' }), () => G.createZoroP1({ name: 'Lính giáp sắt', tagColor: '#d9dfe8' })]);
      const cp = this.checkpoint();
      g.player.teleport(cp, Math.atan2(h.x - cp.x, h.z - cp.z)); g.player.hp = g.player.maxHp; g.player.stamina = 100;
      s.bossPhase = stage; s.bossHealth = this.boss.max; s.cloneStates = []; s.summonedSoldierStates = [];
      g.audio.startMusic(stage === 'zoro2' ? 'fight2' : 'fight');
      g.saveNow('bossStage');
    }
    checkpoint() { const h = G.ISLAND.hall; return { x: h.x + 9.5, y: h.y, z: h.z + 9.5 }; }
    spectator(which) {
      const h = G.ISLAND.hall;
      const rig = which === 'luffy' ? G.createLuffyDat() : G.createZoroP1({ name: 'Zoro Sơn' });
      const p = which === 'luffy' ? { x: h.x - 13, z: h.z - 3 } : { x: h.x + 8, z: h.z - 11 };
      rig.root.position.set(p.x, this.game.world.groundY(p.x, p.z, h.y + 4), p.z); rig.face(Math.atan2(h.x - p.x, h.z - p.z), true);
      if (which === 'luffy') rig.kneel = true;
      this.game.scene.add(rig.root); this.fx.push({ rig, keep: true, update: dt => rig.update(dt, 0) });
    }
    split(boss) {
      const g = this.game; boss.rig.trigger('split', 1.0); g.audio.play('magic'); g.ui.questBanner('PHÂN THÂN!', 'Zoro Sơn tách làm hai bản thể', false);
      const prefs = [h => h.role === 'tank', h => h.role === 'archer' || h.role === 'support'];
      for (let n = 1; n <= 2; n++) {
        const side = n === 1 ? 1 : -1, yaw = boss.yaw + Math.PI / 2;
        let x = boss.pos.x + Math.sin(yaw) * 5 * side, z = boss.pos.z + Math.cos(yaw) * 5 * side;
        if (!this.inArena(x, z) || g.world.isSolid(x, boss.pos.y + 0.5, z)) { const p = this.randomArenaPoint(boss.pos, 4); x = p.x; z = p.z; }
        const c = this.add(new CloneEntity(this, { x, y: g.world.groundY(x, z, boss.pos.y + 3), z }, n, prefs[n - 1]));
        g.particles.burst(x, c.pos.y + 1.4, z, '#e070ff', 20, { glow: true, speed: 4 });
      }
      if (g.state.part2) g.state.part2.cloneStates = this.enemies().filter(e => e.kind === 'clone').map(e => ({ id: e.id, hp: e.hp }));
    }
    summon(boss, count) {
      const g = this.game; boss.rig.trigger('summon', 1.0); g.audio.play('magic'); g.ui.questBanner('TRIỆU HỒI!', 'Hai lính giáp sắt xuất hiện', false);
      const existing = this.enemies().filter(e => e.kind === 'soldier' && e.alive).map(e => e.summonIndex);
      const prefs = { 1: x => x.isPlayer, 2: x => x.role === 'tank' };
      for (let n = 1; n <= 2 && count > 0; n++) {
        if (existing.includes(n)) continue;
        const p = this.randomArenaPoint(g.player.pos, 6);
        const s = this.add(new SummonedSoldierEntity(this, { x: p.x, y: g.world.groundY(p.x, p.z, (this.arena.y || 20) + 3), z: p.z }, n, prefs[n]));
        count--; this.magicCircleFx(s.pos, 1.6, 0.8);
      }
      if (g.state.part2) g.state.part2.summonedSoldierStates = this.enemies().filter(e => e.kind === 'soldier').map(e => ({ id: e.id, hp: e.hp, alive: e.alive }));
    }
    grandSummon(boss) { this.game.ui.questBanner('ĐẠI TRIỆU HỒI!', 'Mưa cầu phép trong 4 giây', false); this.summon(boss, 2); this.barrage = { t: 4, k: 0, boss }; }
    tick(dt) {
      const g = this.game;
      if (this.barrage && !this.paused) {
        const B = this.barrage; B.t -= dt; B.k -= dt;
        if (B.k <= 0 && B.boss.alive && !B.boss.passive) {
          B.k = 0.4; const hs = this.heroesAndPlayer().filter(h => h.alive && !h.downed); const t = hs[Math.floor(Math.random() * hs.length)];
          if (t) { const o = V3(B.boss.pos.x, B.boss.pos.y + 2.6, B.boss.pos.z); g.projectiles.spawn({ type: 'orb', pos: o, vel: (t.center || t.pos).clone().sub(o).normalize().multiplyScalar(12), team: 'enemy', dmg: 3, owner: B.boss, life: 3, homing: { target: t, turn: 0.8 } }); }
        }
        if (B.t <= 0) this.barrage = null;
      }
      const s = g.state.part2; if (s && this.boss) s.bossHealth = Math.ceil(this.boss.hp);
    }
    onBossYield(boss) {
      const g = this.game;
      if (boss instanceof LuffyDatBoss) { g.state.part2.bossOutcome.luffy = { yielded: true, finishedBy: boss.lastHitByPlayer ? 'lon' : 'team' }; this.pauseAndRun(() => g.part2.afterLuffy()); }
    }
    onZoroP1Down(z) { this.game.state.part2.bossOutcome.zoroP1 = { down: true, finishedBy: z.lastHitByPlayer ? 'lon' : 'team' }; this.pauseAndRun(() => this.game.part2.zoroTransition(z)); }
    onZoroP2Down(z) {
      const g = this.game;
      for (const e of this.enemies()) if (e !== z && e.alive && (e.kind === 'clone' || e.kind === 'soldier')) { e.alive = false; e.die(); }
      g.state.part2.bossOutcome.zoro = { yielded: true, finishedBy: z.lastHitByPlayer ? 'lon' : 'team' };
      this.pauseAndRun(() => g.part2.afterZoro());
    }
    // the delayed story step only runs if this encounter was not restarted / ended in the meantime
    pauseAndRun(fn) { this.paused = true; this.game.projectiles.clear(); const gen = this.gen; setTimeout(() => { if (this.gen === gen) fn(); }, 700); }
    fail() {
      const g = this.game; if (!this.active || this.failed) return; this.failed = true; this.paused = true;
      g.audio.play('lose');
      g.ui.combatLost(() => { this.failed = false; this.start(this.stage); }, 'Đội bị đánh bại! Thử lại từ đầu giai đoạn ' + ({ luffy: 'Luffy Đạt', zoro1: 'Zoro Sơn (Phase 1)', zoro2: 'Zoro Sơn (Phase 2)' }[this.stage] || '') + '.');
    }
  }

  // ================================================================== PRACTICE ARENA (Sandbox / Đảo: phím K)
  class PracticeArena extends CombatManager {
    constructor(game) { super(game, 'practice'); }
    start() {
      const g = this.game, P = g.player.pos;
      this.end(true); this.gen = (this.gen || 0) + 1;
      this.arena = { type: 'circle', x: P.x, z: P.z, r: 13, y: P.y }; this.wave = 0; this.entities = []; this.fx = []; this.done = false;
      this.activate();
      ['nhon', 'don', 'chon'].forEach((k, i) => { const a = (i - 1) * 0.9 + Math.PI; this.add(makeAlly(this, k, { x: P.x + Math.sin(a) * 2.5, y: P.y, z: P.z + Math.cos(a) * 2.5 }, { yaw: 0 })); });
      g.ui.questBanner('ĐẤU TRƯỜNG LUYỆN TẬP', '3 đợt kẻ địch · K: rời đấu trường', true);
      g.audio.startMusic('fight'); this.nextWave();
    }
    spawnAt(fn) { const p = this.randomArenaPoint(this.game.player.pos, 7); const y = this.game.world.groundY(p.x, p.z, (this.arena.y || 20) + 6); return this.add(fn({ x: p.x, y, z: p.z })); }
    nextWave() {
      this.wave++;
      const P = this.game.player; P.hp = Math.max(P.hp, Math.round(P.maxHp * 0.75)); P.stamina = 100; // breather between waves
      const w = this.wave; this.game.ui.questBanner('ĐỢT ' + w + '/3', w === 1 ? '3 lính giáp sắt' : w === 2 ? 'Lính + phân thân pháp sư' : 'Kiếm sĩ Zoro (luyện tập)', false);
      if (w === 1) for (let n = 1; n <= 3; n++) this.spawnAt(p => new SummonedSoldierEntity(this, p, n));
      else if (w === 2) { for (let n = 1; n <= 2; n++) this.spawnAt(p => new SummonedSoldierEntity(this, p, n)); for (let n = 1; n <= 2; n++) this.spawnAt(p => new CloneEntity(this, p, n)); }
      else this.spawnAt(p => new ZoroPhase1Controller(this, p, { id: 'zoroPractice', name: 'Zoro Sơn (luyện tập)', practice: true, hp: 160 }));
    }
    tick(dt) {
      if (this.done || this.paused) return;
      if (this.enemies().every(e => !e.alive)) {
        if (this.wave < 3) { this.paused = true; const w = this.wave, gen = this.gen; setTimeout(() => { if (this.active && this.wave === w && this.gen === gen) { this.paused = false; this.nextWave(); } }, 1500); }
        else { this.done = true; this.game.ui.questBanner('HOÀN THÀNH LUYỆN TẬP', 'Cả 3 đợt đã bị đánh bại!', true); this.game.audio.play('win'); const gen = this.gen; setTimeout(() => this.active && this.gen === gen && this.stop(), 2500); }
      }
    }
    fail() { const g = this.game; g.ui.hint('Bạn bị hạ gục — rời đấu trường luyện tập.'); g.player.hp = g.player.maxHp; this.stop(); }
    stop() { this.end(); this.game.audio.startMusic('village'); }
  }

  G.BossFight = BossFight; G.PracticeArena = PracticeArena;
  G.FightEntity = FightEntity; G.HumanoidFighter = HumanoidFighter; G.makeAlly = makeAlly; G.BossMixin = BossMixin;
  G.LuffyDatBoss = LuffyDatBoss; G.ZoroPhase1Controller = ZoroPhase1Controller; G.ZoroPhase2Controller = ZoroPhase2Controller;
  G.CloneEntity = CloneEntity; G.SummonedSoldierEntity = SummonedSoldierEntity; G.pickTarget = pickTarget; G.separateFighters = separate;
})();
