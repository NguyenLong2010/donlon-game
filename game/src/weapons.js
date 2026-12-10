// weapons.js — WeaponSystem (player combat controller), ProjectileSystem (pooled, swept collision),
// weapon data, held meshes, shields, training dummy, Song Hỏa ability. Damage goes through G.Combat.damage.
//   Melee:  LMB = light combo (3 hits, input buffer + combo window) · RMB = heavy (guard break) ·
//           LMB while sprinting = running attack · LMB in the air = plunge
//   Bow:    hold LMB to draw (charge 0→1: speed, damage, arc), release to shoot · Crossbow: shoot, auto reload
//   Bomb:   LMB throw · Shield: hold C (directional guard, parry in the first 0.18 s, stamina cost, guard break)
//   R: Song Hỏa (ability) · Tab: lock / unlock target
'use strict';
(function () {
  const C = G.Combat;
  // ------------------------------------------------------------------ stats
  // cls = moveset (combat-core MOVESETS), dmg = base damage per hit, speed = attack-speed multiplier,
  // reach in blocks, knock multiplier, crit chance; ranged: draw/reload times, projectile speed
  G.WEAPONS = {
    101: { kind: 'melee', cls: 'sword', dmg: 3.5, speed: 1.0, reach: 2.5, knock: 0.9, mesh: 'sword', color: '#c49a5e', name: 'Kiếm gỗ' },
    102: { kind: 'melee', cls: 'sword', dmg: 4.5, speed: 1.0, reach: 2.6, knock: 1, mesh: 'sword', color: '#a9adb3', name: 'Kiếm đá' },
    110: { kind: 'melee', cls: 'sword', dmg: 5.5, speed: 1.0, reach: 2.7, knock: 1, mesh: 'sword', color: '#dfe3e8', name: 'Kiếm sắt' },
    111: { kind: 'melee', cls: 'sword', dmg: 4.5, speed: 1.25, reach: 2.6, knock: 0.9, crit: 0.15, mesh: 'sword', color: '#f2c94c', name: 'Kiếm vàng' },
    112: { kind: 'melee', cls: 'sword', dmg: 6.5, speed: 1.05, reach: 2.9, knock: 1.1, crit: 0.08, mesh: 'sword', color: '#5ff0e6', glow: true, name: 'Kiếm kim cương' },
    126: { kind: 'melee', cls: 'sword', dmg: 5.0, speed: 1.0, reach: 2.7, knock: 1, burn: 2.5, mesh: 'sword', color: '#ff7a2a', glow: true, name: 'Kiếm lửa' },
    113: { kind: 'melee', cls: 'axe', dmg: 9, speed: 0.95, reach: 2.6, knock: 1.2, mesh: 'axe', color: '#c0c4ca', name: 'Rìu chiến' },
    114: { kind: 'melee', cls: 'spear', dmg: 5.5, speed: 1.05, reach: 3.8, knock: 0.8, mesh: 'spear', color: '#d8dce2', name: 'Giáo dài' },
    115: { kind: 'melee', cls: 'hammer', dmg: 8, speed: 0.95, reach: 2.4, knock: 1.2, mesh: 'hammer', color: '#7c8088', name: 'Búa chiến' },
    116: { kind: 'ranged', cls: 'bow', dmg: 7, draw: 0.85, speed: 46, ammo: 118, proj: 'arrow', mesh: 'bow', name: 'Cung' },
    117: { kind: 'ranged', cls: 'crossbow', dmg: 10, reload: 1.25, speed: 52, ammo: 118, proj: 'bolt', pierceArmor: 0.5, mesh: 'crossbow', name: 'Nỏ' },
    120: { kind: 'throw', cls: 'bomb', dmg: 10, cd: 0.9, speed: 15, proj: 'bomb', aoe: 3.2, consume: true, mesh: 'bomb', name: 'Bom' }
  };
  const FISTS = { kind: 'melee', cls: 'fists', dmg: 2, speed: 1.1, reach: 2.0, knock: 0.7, name: 'Tay không' };
  G.FISTS = FISTS;
  G.isWeapon = id => !!G.WEAPONS[id];
  G.isShield = id => id === G.I.SHIELD || id === G.I.DIAMOND_SHIELD;

  // ------------------------------------------------------------------ held meshes (model units, character scale 0.5)
  const matCache = {};
  const M = (c, glow) => matCache[c + glow] || (matCache[c + glow] = new THREE.MeshLambertMaterial({ color: c, emissive: glow ? c : '#000000', emissiveIntensity: glow ? 0.35 : 0 }));
  G.makeWeaponMesh = function (id) {
    const w = G.WEAPONS[id]; if (!w) return null;
    const g = new THREE.Group(), add = (geo, m, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); g.add(o); return o; };
    const wood = M('#5b3b22'), steel = M('#c4c8ce');
    if (w.mesh === 'sword') {
      const blade = M(w.color, w.glow);
      add(new THREE.BoxGeometry(0.1, 1.3, 0.04), blade, 0, 0.8, 0); add(new THREE.ConeGeometry(0.07, 0.2, 4), blade, 0, 1.55, 0);
      add(new THREE.BoxGeometry(0.36, 0.06, 0.09), id === 112 ? M('#2a8f8a') : wood, 0, 0.14, 0); add(new THREE.BoxGeometry(0.06, 0.3, 0.06), wood, 0, -0.02, 0);
    } else if (w.mesh === 'axe') {
      add(new THREE.BoxGeometry(0.07, 1.5, 0.07), wood, 0, 0.6, 0);
      add(new THREE.BoxGeometry(0.42, 0.42, 0.06), steel, 0.2, 1.2, 0); add(new THREE.BoxGeometry(0.2, 0.3, 0.05), steel, -0.1, 1.2, 0);
    } else if (w.mesh === 'spear') {
      add(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 6), wood, 0, 0.9, 0); add(new THREE.ConeGeometry(0.08, 0.36, 4), steel, 0, 2.35, 0);
    } else if (w.mesh === 'hammer') {
      add(new THREE.BoxGeometry(0.07, 1.4, 0.07), wood, 0, 0.55, 0); add(new THREE.BoxGeometry(0.55, 0.32, 0.32), M('#6f737b'), 0, 1.25, 0);
    } else if (w.mesh === 'bow') {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.04, 6, 20, Math.PI * 0.9), wood); arc.rotation.z = Math.PI / 2 + Math.PI * 0.05; arc.position.set(-0.25, 0.3, 0); g.add(arc);
      add(new THREE.BoxGeometry(0.01, 1.42, 0.01), M('#eeeeee'), -0.28, 0.3, 0);
      g.userData.bow = true;
    } else if (w.mesh === 'crossbow') {
      add(new THREE.BoxGeometry(0.1, 0.9, 0.1), wood, 0, 0.35, 0);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 6, 16, Math.PI * 0.9), steel); arc.rotation.set(Math.PI / 2, 0, Math.PI * 0.05); arc.position.set(0, 0.75, 0.05); g.add(arc);
      g.userData.bow = true;
    } else if (w.mesh === 'bomb') {
      add(new THREE.SphereGeometry(0.2, 12, 10), M('#2c2c32'), 0, 0.1, 0); add(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 4), M('#b08a4a'), 0.05, 0.32, 0, 0, 0, -0.3);
    }
    g.rotation.x = Math.PI / 2 - 0.35;
    return g;
  };
  G.makeShieldMesh = function (diamond) {
    const g = new THREE.Group();
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 0.07), M(diamond ? '#3ec9c3' : '#8a6a44', diamond));
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.02, 0.04), M(diamond ? '#d8fbfa' : '#a7abb2'));
    rim.position.z = -0.03; face.position.z = 0.02; g.add(rim); g.add(face);
    const boss = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.06), M('#c4c8ce')); boss.position.z = 0.07; g.add(boss);
    return g;
  };

  // ------------------------------------------------------------------ projectiles (pooled meshes, swept hits)
  const PTYPE = { arrow: 'projectile', bolt: 'projectile', rock: 'physical', orb: 'magic', fireball: 'fire', bomb: 'explosion', note: 'magic', laser: 'fire', plasma: 'projectile', scrap: 'physical' };
  class ProjectileSystem {
    constructor(game) { this.game = game; this.list = []; this.pool = {}; this.stuck = []; this._p0 = new THREE.Vector3(); }
    meshFor(type) {
      const pool = this.pool[type] || (this.pool[type] = []);
      const reuse = pool.pop(); if (reuse) { reuse.visible = true; return reuse; }
      const g = new THREE.Group();
      if (type === 'arrow' || type === 'bolt') {
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, type === 'bolt' ? 0.55 : 0.75), M('#8a6038'));
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 4), M('#d0d4da')); tip.rotation.x = Math.PI / 2; tip.position.z = type === 'bolt' ? 0.33 : 0.42;
        const fl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.14), M('#f0f0f0')); fl.position.z = -0.3;
        g.add(shaft, tip, fl);
      } else if (type === 'orb') {
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshBasicMaterial({ color: '#f07dff' })));
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), new THREE.MeshBasicMaterial({ color: '#b02bff', transparent: true, opacity: 0.35, depthWrite: false })));
      } else if (type === 'fireball') {
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffd04a' })));
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), new THREE.MeshBasicMaterial({ color: '#ff5a14', transparent: true, opacity: 0.45, depthWrite: false })));
        /* [Đợt 1] no real PointLight: it raised the scene light count and recompiled every lit shader (3.5 s freeze on R). Additive halo instead. */
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), new THREE.MeshBasicMaterial({ color: '#ff7a1a', transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending })));
      } else if (type === 'bomb') {
        g.add(new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), M('#2c2c32')));
      } else if (type === 'note') { // Part 3 — Alan Đi Bộ: voxel eighth note (cyan), glow shell
        const c = new THREE.MeshBasicMaterial({ color: '#3fe6ff' });
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.12), c); head.position.set(-0.08, -0.18, 0);
        const stem = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.08), c); stem.position.set(0.04, 0.05, 0);
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.08), c); flag.position.set(0.12, 0.25, 0); flag.rotation.z = -0.5;
        g.add(head, stem, flag, new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: '#1b9fd6', transparent: true, opacity: 0.25, depthWrite: false })));
      } else if (type === 'laser') { // Part 3 — Iron Man repulsor / chest laser: long glowing bolt
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.6), new THREE.MeshBasicMaterial({ color: '#fff3c0' })));
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 1.8), new THREE.MeshBasicMaterial({ color: '#ff5a2a', transparent: true, opacity: 0.45, depthWrite: false })));
      } else if (type === 'plasma') { // Part 3 — tech guard rifle bolt
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.7), new THREE.MeshBasicMaterial({ color: '#c8fbff' })));
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.8), new THREE.MeshBasicMaterial({ color: '#28c8ff', transparent: true, opacity: 0.4, depthWrite: false })));
      } else if (type === 'scrap') { // Part 3 — thrown chunk of scrap metal
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.5), M('#6c5a4a'))); const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.18), M('#8d8f94')); b.rotation.z = 0.6; g.add(b);
      } else {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), M('#7c7f83')));
      }
      g.userData.type = type; this.game.scene.add(g);
      return g;
    }
    release(mesh) { mesh.visible = false; (this.pool[mesh.userData.type] || (this.pool[mesh.userData.type] = [])).push(mesh); }
    // o: {type, pos, vel, team, dmg, owner, homing:{target, turn}, gravity, life, aoe, burn, byPlayer, radius, pierceArmor, poise, knock}
    spawn(o) {
      const p = Object.assign({ gravity: 0, life: 4, radius: o.type === 'orb' || o.type === 'fireball' ? 0.35 : 0.12 }, o);
      p.pos = o.pos.clone(); p.vel = o.vel.clone(); p.id = C.newId(); p.prev = p.pos.clone();
      p.mesh = this.meshFor(o.type); p.mesh.position.copy(p.pos);
      if (this.list.length > 90) this.kill(this.list.length ? 0 : -1); // hard cap
      this.list.push(p); return p;
    }
    kill(i) { const p = this.list[i]; if (!p) return; this.release(p.mesh); this.list.splice(i, 1); }
    clear() { for (const p of this.list) this.release(p.mesh); this.list = []; for (const s of this.stuck) this.release(s.mesh); this.stuck = []; }
    hitInfo(p, extra) {
      return Object.assign({ id: p.id, amount: p.dmg, type: PTYPE[p.type] || 'physical', source: p.owner, from: p.prev.clone(), knock: p.knock != null ? p.knock : (p.type === 'bolt' ? 4 : p.type === 'arrow' ? 2.5 : 3), poise: p.poise != null ? p.poise : p.dmg * 1.5, byPlayer: p.byPlayer, burn: p.burn, kind: p.type, proj: p }, extra || {}); /* [C] proj: parry.js deflects / destroys this projectile */
    }
    explode(p) {
      const g = this.game, col = { fireball: '#ff8a2a', orb: '#e070ff', note: '#3fe6ff', laser: '#ffb04a', plasma: '#5ad8ff', scrap: '#8a7a6a' }[p.type] || '#c8c8c8';
      g.particles.burst(p.pos.x, p.pos.y, p.pos.z, col, p.aoe ? 22 : 8, { glow: p.type !== 'bomb', speed: p.aoe ? 6 : 3, up: 2 });
      if (!p.aoe) return;
      g.audio.play('explode');
      for (const c of C.allTargets()) {
        if (!c.alive || c.team === p.team) continue;
        const d = Math.hypot(c.pos.x - p.pos.x, c.pos.y + c.height * 0.5 - p.pos.y, c.pos.z - p.pos.z);
        if (d >= p.aoe + c.radius || !C.los(p.pos, c)) continue;
        C.damage(c, this.hitInfo(p, { id: null, amount: p.dmg * (1 - d / (p.aoe + 2)), type: p.type === 'bomb' ? 'explosion' : PTYPE[p.type], from: p.pos.clone(), knock: p.type === 'bomb' ? 7 : 4, poise: p.dmg * 2 }));
      }
      if (p.type === 'bomb') g.cameraShake(0.15, 0.25);
    }
    update(dt) {
      const g = this.game, W = g.world, targets = C.allTargets();
      for (let i = this.list.length - 1; i >= 0; i--) {
        const p = this.list[i];
        p.life -= dt;
        if (p.homing && p.homing.target && p.homing.target.alive) {
          const t = p.homing.target, sp = p.vel.length();
          this._p0.set(t.pos.x, t.pos.y + t.height * 0.55, t.pos.z).sub(p.pos).normalize().multiplyScalar(sp);
          p.vel.lerp(this._p0, Math.min(1, dt * (p.homing.turn || 3)));
        }
        p.vel.y -= p.gravity * dt;
        if (G.Parry && G.Parry.b && p.team !== 'hero') G.Parry.b.noteProjectile(p); /* [C] parry.js cue: projectile < 0.6 s from the player */
        p.prev.copy(p.pos);
        const n = Math.max(1, Math.ceil(p.vel.length() * dt / 0.25));
        let done = false;
        for (let s = 0; s < n && !done; s++) {
          const sx = p.pos.x, sy = p.pos.y, sz = p.pos.z;
          p.pos.addScaledVector(p.vel, dt / n);
          if (W.isSolid(p.pos.x, p.pos.y, p.pos.z)) {
            if (p.type === 'bomb' && p.bounces == null) { p.bounces = 1; p.pos.set(sx, sy, sz); p.vel.multiplyScalar(-0.3); p.vel.y = Math.abs(p.vel.y) + 2; continue; }
            done = true;
            if (p.type === 'arrow' || p.type === 'bolt') { g.audio.play('arrowHit'); this.stick(p); p.mesh = null; }
            else this.explode(p);
            break;
          }
          this._p0.set(sx, sy, sz);
          for (const c of targets) {
            if (!c.alive || c.team === p.team || c === p.owner || c.passive) continue;
            if (p.type !== 'bomb' && c.team === 'neutral' && p.team !== 'hero') continue;
            if (!C.segCylinder(this._p0, p.pos, c, p.radius)) continue;
            if (p.aoe) this.explode(p);
            else {
              const extra = p.pierceArmor ? { amount: p.dmg } : null;
              const r = C.damage(c, this.hitInfo(p, extra));
              if (r && !r.evaded && (p.type === 'arrow' || p.type === 'bolt')) g.audio.play('arrowHit');
              this.explode(p);
            }
            done = true; break;
          }
        }
        if (!done && p.life <= 0) { done = true; if (p.aoe || p.type === 'fireball' || p.type === 'orb') this.explode(p); }
        if (done) { if (p.mesh) this.release(p.mesh); this.list.splice(i, 1); continue; }
        p.mesh.position.copy(p.pos);
        if (p.type === 'arrow' || p.type === 'bolt' || p.type === 'laser' || p.type === 'plasma') { this._p0.copy(p.pos).add(p.vel); p.mesh.lookAt(this._p0); }
        if (p.type === 'note') { p.mesh.rotation.y += dt * 6; if (Math.random() < 0.35) g.particles.burst(p.pos.x, p.pos.y, p.pos.z, '#3fe6ff', 1, { glow: true, speed: 0.3, up: 0.3, gravity: 0, life: 0.35 }); }
        if (p.type === 'scrap') { p.mesh.rotation.x += dt * 7; p.mesh.rotation.z += dt * 5; }
        if (p.type === 'fireball' && Math.random() < 0.6) g.particles.burst(p.pos.x, p.pos.y, p.pos.z, Math.random() < 0.5 ? '#ff7a1a' : '#ffd04a', 1, { glow: true, speed: 0.6, up: 0.4, gravity: 0, life: 0.35, size: 1.2 });
        if (p.type === 'orb' && Math.random() < 0.4) g.particles.burst(p.pos.x, p.pos.y, p.pos.z, '#e28bff', 1, { glow: true, speed: 0.4, up: 0.2, gravity: 0, life: 0.3 });
      }
      for (let i = this.stuck.length - 1; i >= 0; i--) { const s = this.stuck[i]; s.t -= dt; if (s.t <= 0) { this.release(s.mesh); this.stuck.splice(i, 1); } }
    }
    // arrows stay stuck in walls for a moment (pooled, capped)
    stick(p) { p.mesh.position.copy(p.pos); this.stuck.push({ mesh: p.mesh, t: 2.5 }); if (this.stuck.length > 16) { const s = this.stuck.shift(); this.release(s.mesh); } }
  }
  G.ProjectileSystem = ProjectileSystem;

  // ------------------------------------------------------------------ training dummy
  class TargetDummy {
    constructor(game, pos, name) {
      this.game = game; this.name = name || 'Hình nộm'; this.team = 'neutral'; this.alive = true; this.hp = 9999; this.max = 9999; this.id = 'dummy' + C.newId();
      this.pos = new THREE.Vector3(pos.x, pos.y, pos.z); this.radius = 0.5; this.height = 1.8; this.hits = 0; this.burnedBy = new Set(); this.stats = C.stats();
      const g = this.root = new THREE.Group(), straw = M('#d8b858'), wood = M('#6b4a2a'), red = M('#c03030');
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.9, 0.15), wood); post.position.y = 0.95; g.add(post);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.4), straw); body.position.y = 1.2; g.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), straw); head.position.y = 1.85; g.add(head);
      const target = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.05), red); target.position.set(0, 1.25, 0.23); g.add(target);
      g.position.copy(this.pos); game.scene.add(g);
    }
    facingYaw() { return 0; } setHp() { } applyKnock() { }
    takeRaw(hit) { this.hits++; this.burnedBy.add(hit.kind || hit.type); if (hit.type === 'fire') this.burnedBy.add('fireball'); this.wobble = 0.4; this.game.audio.play('hit'); C.vfx.text(this, String(Math.round(hit.amount || 0)), '#ffffff'); }
    takeDamage(a, info) { this.takeRaw({ amount: a, kind: info && info.kind, type: info && info.kind === 'fireball' ? 'fire' : 'physical' }); return true; }
    update(dt) { if (this.wobble > 0) { this.wobble -= dt; this.root.rotation.z = Math.sin(this.wobble * 30) * this.wobble * 0.6; } }
    dispose() { this.game.scene.remove(this.root); this.alive = false; }
  }
  G.TargetDummy = TargetDummy;

  // ------------------------------------------------------------------ Song Hỏa (Lôn's ability, story-defined)
  C.registerAbility({
    id: 'songHoa', name: 'Song Hỏa', desc: 'Hai quả cầu lửa tự tìm hai kẻ địch gần nhất: sát thương lửa, nổ nhỏ, gây bỏng.', kind: 'attack', icon: '🔥',
    cooldown: 6, castTime: 0.22, anim: 'cast', sfx: 'songhoa', range: 36,
    canUse: o => !!(G.game.state && G.game.state.songHoaUnlocked),
    execute(o, ctx) {
      const g = G.game, P = g.player, camDir = ctx.camDir || new THREE.Vector3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
      const foes = C.allTargets().filter(c => c.alive && c.team !== 'hero' && !c.passive && c.pos.distanceTo(P.pos) < 36).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos));
      for (let k = 0; k < 2; k++) {
        const t = foes[k] || foes[0] || null, side = k ? 1 : -1, rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
        const pos = P.eye().addScaledVector(camDir, 0.6); pos.x += rx * side * 0.6; pos.z += rz * side * 0.6; pos.y -= 0.2;
        const v = camDir.clone().multiplyScalar(16); v.x += rx * side * 4; v.z += rz * side * 4; v.y += 2;
        g.projectiles.spawn({ type: 'fireball', pos, vel: v, team: 'hero', dmg: 9, aoe: 1.6, burn: 3, byPlayer: true, owner: g.weapons.playerC, life: 3.5, homing: t ? { target: t, turn: 4.5 } : null, poise: 30, knock: 5 });
      }
      g.particles.burst(P.pos.x, P.pos.y + 1.4, P.pos.z, '#ff7a1a', 14, { glow: true, speed: 3, up: 2 });
      g.events.emit('songHoaCast', { targets: foes.slice(0, 2) });
    }
  });

  // ------------------------------------------------------------------ player combat controller
  const KIND_TYPE = { quake: 'physical', shockwave: 'physical', magic: 'magic', orb: 'magic', fireball: 'fire', bomb: 'explosion', burn: 'fire', arrow: 'projectile', bolt: 'projectile' };
  class WeaponSystem {
    constructor(game) {
      this.game = game; this.extra = []; this.blocking = false; this.parryT = 0; this.guardCd = 0;
      this.action = null; this.comboIdx = 0; this.comboT = 0; this.buf = 0; this.heavyBuf = 0; this.cd = 0;
      this.bow = { draw: 0, drawing: false }; this.xbow = { loaded: true, reload: 0 }; this.throwT = 0;
      this.lockTarget = null; this.softTarget = null; this.staggerMax = 0.6;
      const self = this;
      this.playerC = {
        isPlayer: true, team: 'hero', id: 'player', radius: 0.35, height: 1.8, iframesOnHit: 0.35, kind: 'player',
        get name() { return self.nameOverride || (game.player.charKey === 'don' ? 'Dôn' : 'Lôn'); },
        get stats() { return self.playerStats(); },
        get pos() { return game.player.pos; }, get alive() { return game.player.hp > 0; },
        get hp() { return game.player.hp; }, get max() { return game.player.maxHp; },
        get invuln() { return game.player.invuln; }, set invuln(v) { game.player.invuln = v; },
        get stamina() { return game.player.stamina; }, set stamina(v) { game.player.stamina = v; },
        get center() { const p = game.player.pos; return new THREE.Vector3(p.x, p.y + 1.1, p.z); },
        get guard() { return self.guardState(); },
        get rig() { return game.player.char; },
        facingYaw() { return game.player.bodyYaw; },
        setHp(v) { game.player.hp = Math.max(0, Math.min(game.player.maxHp, v)); },
        applyKnock(nx, nz, m) { const p = game.player; p.vel.x = nx * m; p.vel.z = nz * m; p.vel.y = Math.max(p.vel.y, Math.min(4.5, 2 + m * 0.25)); p.knockT = 0.22; },
        stagger(t) { self.staggerPlayer(t); },
        spendGuard(c) { return self.spendGuard(c); },
        onDamaged(res) { self.onPlayerDamaged(res); },
        onZero() { game.events.emit('playerDowned'); },
        onParried() { self.staggerPlayer(0.7); },
        takeDamage(a, info) { return self.hit(this, a, info); }
      };
      this.abilities = new C.AbilitySet(this.playerC, ['songHoa']);
    }
    // armour from diamond gear, poise from the outfit
    playerStats() {
      const s = this.game.state, dia = (s && s.part2 && s.part2.diamondGear) || this.game.inventory.count(G.I.DIAMOND_ARMOR) > 0;
      const st = this._st || (this._st = C.stats({ poise: 22 }));
      st.armor = (dia ? 22 : 0) + (this.armorBonus || 0); st.kbRes = (dia ? 0.2 : 0) + (this.armorBonus ? 0.4 : 0); st.maxHp = this.game.player.maxHp; return st;
    }
    get songCd() { return this.abilities.remaining('songHoa'); }
    held() { const h = this.game.inventory.held(); return h && G.WEAPONS[h.id] ? h.id : null; }
    weapon() { return G.WEAPONS[this.forced || this.held()] || FISTS; }
    hasShield() { return this.game.inventory.count(G.I.SHIELD) > 0 || this.game.inventory.count(G.I.DIAMOND_SHIELD) > 0; }
    diamondShield() { return this.game.inventory.count(G.I.DIAMOND_SHIELD) > 0; }
    guardState() {
      const dia = this.diamondShield();
      const gs = this._gs || (this._gs = { arcCos: 0.4, costMul: 2.0, stability: 1, reduce: {} });
      gs.active = this.blocking; gs.parryT = this.parryT;
      gs.reduce = dia ? { default: 0.85, physical: 0.95, projectile: 1, fire: 0.65, magic: 0.55, explosion: 0.5 } : { default: 0.75, physical: 0.85, projectile: 0.95, fire: 0.5, magic: 0.45, explosion: 0.35 };
      gs.costMul = dia ? 1.6 : 2.2; return gs;
    }
    spendGuard(c) {
      const P = this.game.player;
      if (P.stamina >= c) { P.stamina -= c; P.staminaDelay = 0.9; return true; }
      P.stamina = 0; P.staminaDelay = 1.2; this.blocking = false; this.guardCd = 1.4; return false;
    }
    staggerPlayer(t) {
      const P = this.game.player; if (P.hp <= 0) return;
      P.staggerT = Math.max(P.staggerT || 0, t); this.staggerMax = P.staggerT;
      if (this.action) { this.action.cancel(); this.action = null; }
      this.bow.drawing = false; this.bow.draw = 0; this.blocking = false; this.abilities.interrupt();
    }
    onPlayerDamaged(res) {
      const g = this.game, P = g.player;
      if (res.dmg > 0 && !res.blocked) { if (P.char) {
        const from = res.hit.from || (res.hit.source && res.hit.source.pos);
        if (C.weightedMoveOn && P.char.hitFrom && from) {
          const a = C.angDiff(P.bodyYaw, Math.atan2(from.x - P.pos.x, from.z - P.pos.z));
          P.char.hitFrom(Math.abs(a) < Math.PI / 4 ? 'front' : Math.abs(a) > Math.PI * .75 ? 'back' : a > 0 ? 'left' : 'right', res.dmg >= 9 || !!res.staggered);
        } else P.char.trigger('hit');
        P.char.flash(); } g.audio.play('hurt'); g.ui.damageFlash(); }
      if (P.hp <= 0) g.events.emit('playerDowned');
    }
    // ---- legacy entry points (boss scripts, AoE helpers) → Damage System
    hit(c, dmg, info) {
      info = info || {};
      const r = C.damage(c, { id: info.id, amount: dmg, type: info.type || KIND_TYPE[info.kind] || 'physical', source: info.owner || info.source, from: info.from, knock: info.knock, poise: info.poise != null ? info.poise : dmg * 2, byPlayer: info.byPlayer, burn: info.burn, unblockable: info.unblockable, guardBreak: info.guardBreak, kind: info.kind });
      return !!(r && r.dmg > 0);
    }
    damagePlayer(amount, info) { return this.hit(this.playerC, amount, info); }
    combatants() { return C.allTargets(); }
    enemiesNear(r) { const P = this.game.player.pos; return C.allTargets().filter(c => c.alive && c.team !== 'hero' && !c.passive && Math.hypot(c.pos.x - P.x, c.pos.z - P.z) < r); }
    // soft target: closest enemy near the crosshair; Tab locks it
    updateTargets(camDir, I) {
      const P = this.game.player.pos;
      if (this.lockTarget && (!this.lockTarget.alive || this.lockTarget.passive || this.lockTarget.pos.distanceTo(P) > 22)) this.lockTarget = null;
      let best = null, bs = 1e9;
      for (const c of C.allTargets()) {
        if (!c.alive || c.team === 'hero' || c.passive || c.team === 'neutral' && !c.burnedBy) continue;
        const dx = c.pos.x - P.x, dz = c.pos.z - P.z, d = Math.hypot(dx, dz); if (d > 16) continue;
        const dot = (dx * camDir.x + dz * camDir.z) / (d * Math.hypot(camDir.x, camDir.z) || 1); if (dot < 0.55) continue;
        const s = d * (2 - dot); if (s < bs) { bs = s; best = c; }
      }
      this.softTarget = this.lockTarget || best;
      if (I.hit('Tab')) { this.lockTarget = this.lockTarget ? null : best; if (this.lockTarget) this.game.audio.play('ui'); }
    }
    aimYaw(camDir, reach) {
      const P = this.game.player, t = this.softTarget;
      if (t) { const dx = t.pos.x - P.pos.x, dz = t.pos.z - P.pos.z, d = Math.hypot(dx, dz); if (d < reach + 2.5) return Math.atan2(dx, dz); }
      return Math.atan2(camDir.x, camDir.z);
    }
    startMelee(move, w, camDir) {
      const g = this.game, P = g.player;
      if (P.stamina < move.stamina * 0.5) { g.ui.hint('Hết thể lực — lùi lại hồi sức!'); g.audio.play('wrong'); return false; }
      P.stamina = Math.max(0, P.stamina - move.stamina); P.staminaDelay = 0.6;
      if (!C.weightedMoveOn) P.bodyYaw = this.aimYaw(camDir, w.reach);
      else P.forceYaw = this.aimYaw(camDir, w.reach);
      move = C.playerMove(move, w.speed || 1);
      const owner = this.playerOwner || (this.playerOwner = this.makeOwner());
      const PR = G.Parry && G.Parry.b ? G.Parry : null; /* [C] parry.js: blunt weapon x0.6 damage, each hit costs sharpness */
      this.action = new C.MeleeAction(owner, move, { dmg: w.dmg * (PR ? PR.meleeMul() : 1), reach: w.reach, speed: w.speed || 1, knockMul: w.knock || 1, burn: w.burn, critChance: w.crit, byPlayer: true, trail: w.glow ? w.color : null, onHit: PR ? r => PR.onMeleeHit(r) : undefined }); /* [C] dmg mul + onHit */
      return true;
    }
    // adapter so MeleeAction can drive the player like any other combatant
    makeOwner() {
      const g = this.game, pc = this.playerC;
      return {
        team: 'hero', get pos() { return g.player.pos; }, get stats() { return pc.stats; },
        facingYaw() { return g.player.bodyYaw; },
        setPose(n, k, a) { if (g.player.char) g.player.char.setPose(n, k, a); },
        lungeVel(vx, vz) { g.player.vel.x = vx; g.player.vel.z = vz; g.player.knockT = 0.06; }
      };
    }
    cancelForDodge() { if (this.action && (this.action.phase === 'recovery' || this.action.move.playerFollow && this.action.phase === 'follow')) { this.action.cancel(); this.action = null; return true; } return !this.action; }
    // main per-frame player combat input. Returns true when the input was used by combat (no digging).
    control(dt, I, camDir, free, inFight) {
      const g = this.game, P = g.player, w = this.weapon(), cls = C.weaponClass(this.forced || this.held());
      const sdt = dt * C.timeScale();
      this.cd = Math.max(0, this.cd - dt); this.guardCd = Math.max(0, this.guardCd - dt); this.parryT = Math.max(0, this.parryT - dt);
      this.comboT = Math.max(0, this.comboT - dt); this.buf = Math.max(0, this.buf - dt); this.heavyBuf = Math.max(0, this.heavyBuf - dt);
      this.abilities.update(dt); P.moveMul = 1; P.forceYaw = null;
      this.updateTargets(camDir, I);
      const stag = P.staggerT > 0;
      if (stag && P.char) P.char.setPose('stagger', 1 - P.staggerT / (this.staggerMax || 0.6));
      const PR = G.Parry || null; /* [C] parry.js RE parry (null with ?oldparry) */
      if (PR) PR.control(this, dt, I, camDir, free, stag); /* [C] tap C = parry press, hold G = sharpen, timers, HUD */
      // shield: directional guard, parry window on raise, slows movement, no attacking while guarding
      const wantBlock = free && !stag && I.down('KeyC') && this.hasShield() && this.guardCd <= 0 && !P.dodgeT && !(this.action && this.action.phase !== 'recovery' && !(this.action.move.playerFollow && this.action.phase === 'follow')) && !(PR && PR.holdsGuard()); /* [C] guard waits while a parry press is open */
      if (wantBlock && !this.blocking) { this.parryT = PR ? 0 : 0.18; if (this.action) { this.action.cancel(); this.action = null; } if (P.char) P.char.trigger('block', 0.15); } /* [C] old 0.18 s raise-parry only with ?oldparry */
      this.blocking = wantBlock;
      if (this.blocking) P.moveMul = 0.5;
      if (P.char) P.char.blocking = this.blocking || !!(PR && PR.holding); /* [09/12] hold-C auto parry shows the guard stance too */
      // ability: Song Hỏa
      if (free && !stag && this.skillHook && this.skillHook(I, camDir)) { /* a story mode owns the skill keys (Part 3: Sơn) */ }
      else if (free && !stag && I.hit('KeyR')) {
        if (!g.state || !g.state.songHoaUnlocked) g.ui.hint('Chưa mở khoá Song Hỏa.');
        else if (this.abilities.remaining('songHoa') > 0) g.ui.hint('Song Hỏa đang hồi: ' + this.abilities.remaining('songHoa').toFixed(1) + 's');
        else if (this.abilities.use('songHoa', { camDir: camDir.clone() })) { P.faceCamT = 0.5; if (P.char) P.char.trigger('cast', 0.6); }
      }
      if (!free || stag) { this.bow.drawing = false; this.bow.draw = 0; if (this.action && !free) { this.action.cancel(); this.action = null; } return false; }
      let used = false;
      if (PR && PR.attackInput(this, I)) used = true; /* [C] LMB = finisher after a perfect parry; whiff lock eats attack clicks */
      // ---------------- melee (incl. fists inside fights)
      if (w.kind === 'melee' && (cls !== 'fists' || inFight)) {
        const set = C.MOVESETS[cls] || C.MOVESETS.sword;
        const engaged = inFight || this.enemiesNear(w.reach + 1.5).length > 0;
        if (I.clicked[0] && engaged && !this.blocking) { this.buf = 0.32; used = true; }
        if (I.clicked[2] && engaged && !this.blocking) { this.heavyBuf = 0.32; I.clicked[2] = false; used = true; }
        if (this.action) {
          used = true;
          const a = this.action;
          // combo chaining: a buffered click during the previous hit's recovery window starts the next hit
          const canChain = !a.done && this.buf > 0 && a.inComboWindow() && set.light.includes(a.move.sourceMove || a.move) && this.comboIdx < 2;
          if (canChain) {
            a.cancel(); this.comboIdx++; this.buf = 0;
            if (!this.startMelee(set.light[this.comboIdx], w, camDir)) this.action = null;
          }
          const act = this.action;
          if (act && !act.done) {
            if (act.move === set.air && !P.onGround && act.t >= act.move.windup * 0.9) { act.t = act.move.windup * 0.9; P.vel.y = Math.min(P.vel.y, -16); } // dive until landing
            if (C.weightedMoveOn && act.phase === 'windup') P.forceYaw = this.aimYaw(camDir, w.reach);
            act.update(sdt, C.allTargets());
            P.moveMul = act.phase === 'recovery' || act.move.playerFollow && act.phase === 'follow' ? 0.55 : 0.25;
            if (!C.weightedMoveOn || act.phase !== 'windup') P.forceYaw = act.yaw;
          }
          if (this.action && this.action.done) { this.comboT = this.action.move.finisher ? 0 : 0.3; if (this.action.move.finisher || (this.action.move.sourceMove || this.action.move) === set.heavy) this.comboIdx = 0; this.action = null; }
        } else if (this.buf > 0 || this.heavyBuf > 0) {
          let move;
          if (this.heavyBuf > 0) { move = set.heavy; this.comboIdx = 0; }
          else if (!P.onGround && !P.inWater) { move = set.air; this.comboIdx = 0; }
          else if (P.sprinting) { move = set.run; this.comboIdx = 0; }
          else { if (this.comboT <= 0) this.comboIdx = 0; else this.comboIdx = Math.min(2, this.comboIdx + 1); move = set.light[this.comboIdx]; }
          this.buf = 0; this.heavyBuf = 0;
          if (move && this.startMelee(move, w, camDir)) used = true;
        }
      }
      // ---------------- bow: hold to draw, release to shoot
      else if (cls === 'bow') {
        const hasAmmo = this.infiniteAmmo() || g.inventory.count(w.ammo) > 0;
        if (I.mouse[0] && !this.blocking && this.cd <= 0) {
          if (!hasAmmo) { if (I.clicked[0]) { g.ui.hint('Hết mũi tên! (Chế tạo: que gỗ + sỏi)'); g.audio.play('wrong'); } }
          else {
            if (!this.bow.drawing) { this.bow.drawing = true; this.bow.draw = 0; g.audio.play('bowDraw'); }
            this.bow.draw = Math.min(1, this.bow.draw + dt / w.draw);
            P.moveMul = 0.5; P.forceYaw = Math.atan2(camDir.x, camDir.z);
            if (P.char) P.char.setPose('bowDraw', this.bow.draw);
          }
          used = true;
        } else if (this.bow.drawing) {
          const k = this.bow.draw; this.bow.drawing = false; this.bow.draw = 0; used = true;
          if (k >= 0.15 && (this.infiniteAmmo() || g.inventory.remove(w.ammo, 1))) {
            const full = k >= 0.98, sp = w.speed * (0.35 + 0.65 * k);
            const o = P.eye().addScaledVector(camDir, 0.6);
            g.projectiles.spawn({ type: 'arrow', pos: o, vel: camDir.clone().multiplyScalar(sp), gravity: 9, team: 'hero', dmg: w.dmg * (0.3 + 0.7 * k) * (full ? 1.25 : 1), byPlayer: true, owner: this.playerC, life: 3.5, poise: full ? 18 : 8, knock: full ? 4 : 2 });
            g.audio.play('bowRelease'); this.cd = 0.18; P.faceCamT = 0.3;
            if (full) C.vfx.text(this.playerC, 'CĂNG DÂY!', '#ffe27a');
            if (P.char) P.char.trigger('shoot', 0.25);
          }
        }
      }
      // ---------------- crossbow: shoot when loaded, reload automatically
      else if (cls === 'crossbow') {
        if (!this.xbow.loaded) {
          if (this.infiniteAmmo() || g.inventory.count(w.ammo) > 0) {
            if (this.xbow.reload <= 0) { this.xbow.reload = w.reload; g.audio.play('reload'); }
            this.xbow.reload -= dt; P.moveMul = 0.6;
            if (P.char) P.char.setPose('reload', 1 - this.xbow.reload / w.reload);
            if (this.xbow.reload <= 0) { this.xbow.loaded = true; g.audio.play('reloadDone'); }
          }
        } else if (I.clicked[0] && !this.blocking) {
          if (this.infiniteAmmo() || g.inventory.remove(w.ammo, 1)) {
            const o = P.eye().addScaledVector(camDir, 0.6);
            g.projectiles.spawn({ type: 'bolt', pos: o, vel: camDir.clone().multiplyScalar(w.speed), gravity: 2.5, team: 'hero', dmg: w.dmg, byPlayer: true, owner: this.playerC, life: 3, pierceArmor: true, poise: 22, knock: 4.5 });
            g.audio.play('bowRelease'); this.xbow.loaded = false; this.xbow.reload = 0; P.faceCamT = 0.3;
            if (P.char) P.char.trigger('shoot', 0.3);
          } else g.ui.hint('Hết mũi tên cho nỏ!');
        }
        if (I.clicked[0]) used = true;
      }
      // ---------------- bombs: wind up, throw
      else if (cls === 'bomb') {
        if (this.throwT > 0) {
          this.throwT -= dt; if (P.char) P.char.setPose('throw', 1 - this.throwT / 0.45);
          if (this.throwT <= 0.25 && !this.thrown) {
            this.thrown = true;
            if (g.inventory.consumeHeld()) { const o = P.eye().addScaledVector(camDir, 0.6), v = camDir.clone().multiplyScalar(w.speed); v.y += 4; g.projectiles.spawn({ type: 'bomb', pos: o, vel: v, gravity: 18, team: 'hero', dmg: w.dmg, aoe: w.aoe, byPlayer: true, owner: this.playerC, life: 2.2 }); g.audio.play('swing'); }
          }
          used = true;
        } else if (I.clicked[0] && this.cd <= 0) { this.throwT = 0.45; this.thrown = false; this.cd = w.cd; P.faceCamT = 0.5; used = true; }
      }
      return used;
    }
    infiniteAmmo() { return this.game.mode === 'sandbox'; }
    // kept for older callers (trailer / tests): one immediate player swing at whatever is in front
    use(camDir, force) {
      const w = this.weapon(); if (w.kind !== 'melee' || this.action) return false;
      const set = C.MOVESETS[C.weaponClass(this.held())] || C.MOVESETS.sword;
      return this.startMelee(set.light[0], w, camDir);
    }
    songHoa(camDir) { return this.abilities.use('songHoa', { camDir }); }
    update(dt) {
      for (const e of this.extra) if (e.update) e.update(dt);
      C.status.update(this.playerC, dt);
    }
  }
  G.WeaponSystem = WeaponSystem;
})();
