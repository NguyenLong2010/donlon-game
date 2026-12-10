// lonarmor.js — additive Hỏa Ảnh / Song Hỏa armor overlay for Lôn.
// The original G.Character('lon') is never replaced or edited; this module mounts
// lightweight armor parts on its existing bones and can be removed at any time.
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  class LonSongHoaArmor {
    constructor(character) {
      this.character = character; this.root = new THREE.Group(); this.root.name = 'Lôn — Hỏa Ảnh / Song Hỏa Armor';
      this.parts = {}; this.meshes = []; this.lights = []; this.mats = []; this.t = 0; this.helmetOpen = false; this.helmetK = 0; this.helmetTarget = 0;
      this.cooldowns = { pulse: 0, dash: 0, guard: 0, twin: 0, overdrive: 0 }; this.guardT = 0; this.active = true;
      this._build();
    }
    mat(color, emissive, intensity) {
      const m = new THREE.MeshLambertMaterial({ color, emissive: emissive || '#000000', emissiveIntensity: intensity || 0, transparent: true, depthWrite: true });
      this.mats.push(m); return m;
    }
    add(parent, geo, mat, x, y, z, rx, ry, rz) {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); parent.add(m); this.meshes.push(m); return m;
    }
    box(parent, w, h, d, mat, x, y, z, rx, ry, rz) { return this.add(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx, ry, rz); }
    ring(parent, r, tube, mat, x, y, z, rx, ry, rz) { return this.add(parent, new THREE.TorusGeometry(r, tube, 8, 24), mat, x, y, z, rx, ry, rz); }
    _build() {
      const c = this.character, U = c.upper, navy = this.mat('#102536'), navy2 = this.mat('#193b51'), graphite = this.mat('#111820'), silver = this.mat('#b8c7d0'), orange = this.mat('#ff6a19', '#ff3b0a', 1.8), orangeSoft = this.mat('#ffbd4a', '#ff6a19', 1.45), blue = this.mat('#42d9ff', '#008dff', 1.9), blueSoft = this.mat('#a4f5ff', '#29bfff', 1.5), black = this.mat('#071015');
      this.colors = { navy, navy2, graphite, silver, orange, orangeSoft, blue, blueSoft, black };
      // compact layered chest shell and dual energy core, attached to Lôn's existing upper-body bone
      this.box(U, 0.88, 0.72, 0.54, navy, 0, 0.62, 0.035);
      this.box(U, 0.7, 0.46, 0.08, silver, 0, 0.65, 0.32, 0, 0, Math.PI / 4);
      this.box(U, 0.12, 0.55, 0.05, blueSoft, -0.2, 0.65, 0.35, 0, 0, -0.1);
      this.box(U, 0.12, 0.55, 0.05, orangeSoft, 0.2, 0.65, 0.35, 0, 0, 0.1);
      this.ring(U, 0.15, 0.035, orangeSoft, -0.18, 0.66, 0.36, Math.PI / 2);
      this.ring(U, 0.15, 0.035, blueSoft, 0.18, 0.66, 0.36, Math.PI / 2);
      const coreO = this.add(U, new THREE.SphereGeometry(0.1, 12, 8), orange, -0.18, 0.66, 0.39); const coreB = this.add(U, new THREE.SphereGeometry(0.1, 12, 8), blue, 0.18, 0.66, 0.39);
      this.parts.coreOrange = coreO; this.parts.coreBlue = coreB;
      /* [Đợt 1] the two 0.38-intensity core PointLights are gone (they changed the scene light count -> full shader recompile).
         The cores pulse through emissiveIntensity instead (update()). */
      this._coreMats = [orange, blue]; this._coreBase = [orange.emissiveIntensity, blue.emissiveIntensity];
      // twin-layer energy guard: compact voxel shield in front of Lôn, enabled only while Guard is active
      const shield = this.parts.guardShield = new THREE.Group(); shield.position.set(0, 0.56, 0.53); shield.visible = false; U.add(shield);
      const shieldO = this.mat('#ff6a19', '#ff3b0a', 1.2), shieldB = this.mat('#42d9ff', '#008dff', 1.2);
      this.box(shield, 0.48, 1.08, 0.035, shieldO, -0.25, 0.05, 0);
      this.box(shield, 0.48, 1.08, 0.035, shieldB, 0.25, 0.05, 0);
      shield.children.forEach(m => { if (m.material) m.material.opacity = 0.42; });
      // shoulder caps and compact back module
      for (const s of [-1, 1]) { this.box(U, 0.27, 0.18, 0.32, navy2, s * 0.49, 0.91, 0, 0, 0, s * 0.12); this.box(U, 0.2, 0.08, 0.28, silver, s * 0.5, 1.0, 0.02, 0, 0, s * 0.12); }
      const back = this.parts.back = new THREE.Group(); back.position.set(0, 0.7, -0.35); U.add(back); this.box(back, 0.46, 0.5, 0.18, graphite, 0, 0, 0); this.box(back, 0.25, 0.28, 0.06, blue, 0, 0.02, -0.12); this.box(back, 0.07, 0.32, 0.05, orange, -0.12, 0.02, -0.14); this.box(back, 0.07, 0.32, 0.05, blue, 0.12, 0.02, -0.14);
      // forearm guards + wrist cores follow Lôn's existing arm groups
      for (const [i, s] of [[0, -1], [1, 1]]) { const A = c.arms[i]; this.box(A, 0.24, 0.5, 0.28, navy2, s * 0.04, -0.22, 0.03, 0, 0, s * 0.15); this.box(A, 0.28, 0.08, 0.3, silver, s * 0.04, -0.46, 0.05); this.ring(A, 0.095, 0.025, s < 0 ? orangeSoft : blueSoft, s * 0.04, -0.51, 0.08, Math.PI / 2); this.parts['wrist' + i] = this.add(A, new THREE.SphereGeometry(0.055, 8, 6), s < 0 ? orange : blue, s * 0.04, -0.51, 0.11); }
      // lightweight shin armor follows the existing leg pivots and leaves the joints open
      for (const [i, s] of [[0, -1], [1, 1]]) { const L = c.legs[i]; this.box(L, 0.27, 0.46, 0.3, navy2, 0, -0.82, 0.02); this.box(L, 0.3, 0.08, 0.32, silver, 0, -1.08, 0.04); this.box(L, 0.26, 0.16, 0.34, graphite, 0, -1.18, 0.07); }
      // hide only the old head accessory while the armor is worn; the original face/head meshes stay intact
      this._hiddenHeadParts = [];
      const faceIndex = c.head.children.findIndex(o => o.material === c.faceMat);
      if (faceIndex >= 0) for (let i = faceIndex + 1; i < c.head.children.length; i++) { const o = c.head.children[i]; this._hiddenHeadParts.push([o, o.visible]); o.visible = false; }
      // helmet shell is mounted on Lôn's head; visor slides up to reveal the untouched face patch
      const H = this.parts.helmet = new THREE.Group(); c.head.add(H); H.position.set(0, 0.02, 0);
      this.box(H, 0.68, 0.16, 0.52, navy, 0, 0.57, -0.01); this.box(H, 0.58, 0.08, 0.42, silver, 0, 0.66, 0.02);
      this.box(H, 0.08, 0.34, 0.44, blueSoft, -0.34, 0.35, 0.01); this.box(H, 0.08, 0.34, 0.44, orangeSoft, 0.34, 0.35, 0.01);
      const visor = this.parts.visor = new THREE.Group(); H.add(visor); this.box(visor, 0.58, 0.26, 0.08, graphite, 0, 0.31, 0.32); this.box(visor, 0.21, 0.04, 0.035, blueSoft, -0.15, 0.36, 0.37); this.box(visor, 0.21, 0.04, 0.035, orangeSoft, 0.15, 0.36, 0.37);
      this.parts.helmetLines = [this.box(H, 0.04, 0.25, 0.04, blue, -0.24, 0.47, 0.29), this.box(H, 0.04, 0.25, 0.04, orange, 0.24, 0.47, 0.29)];
      this.parts.energyStrips = [this.box(c.arms[0], 0.025, 0.36, 0.025, orangeSoft, -0.08, -0.12, 0.19), this.box(c.arms[1], 0.025, 0.36, 0.025, blueSoft, 0.08, -0.12, 0.19)];
      this.root.userData.armorOverlay = this; this.root.visible = true;
    }
    setHelmet(open, instant) { this.helmetOpen = !!open; this.helmetTarget = this.helmetOpen ? 1 : 0; if (instant) this.helmetK = this.helmetTarget; }
    trigger(kind, dur) { const d = dur == null ? ({ armorActivation: 1.25, helmetOpen: 0.42, helmetClose: 0.42, songPulse: 0.6, dash: 0.42, guard: 1.2, twinStrike: 0.78, overdrive: 1.35 }[kind] || 0.45) : dur; this.cooldowns[kind] = this.cooldowns[kind] || 0; this.timers = this.timers || {}; this.timers[kind] = d; if (kind === 'helmetOpen') this.helmetTarget = 1; if (kind === 'helmetClose') this.helmetTarget = 0; }
    useSkill(id, ctx) {
      if (!this.active || (this.cooldowns[id] || 0) > 0) return false;
      const g = G.game, P = g && g.player; if (!g || !P) return false;
      const cam = ctx && ctx.camDir ? ctx.camDir.clone() : V3(-Math.sin(P.yaw), 0, -Math.cos(P.yaw));
      const C = G.Combat, foes = C.allTargets().filter(t => t.alive && t.team !== 'hero' && !t.passive && t.pos.distanceTo(P.pos) < 8).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos));
      if (id === 'pulse') { if (!g.state.songHoaUnlocked) g.state.songHoaUnlocked = true; if (!g.weapons.songHoa(cam)) return false; this.cooldowns.pulse = 5.6; this.trigger('songPulse', 0.6); if (P.char) P.char.trigger('cast', 0.6); this._burst('#ff6a19', 8); this._burst('#26bfff', 8); return true; }
      if (id === 'dash') { this.cooldowns.dash = 4.5; P.dodgeV = { x: cam.x * 11, z: cam.z * 11 }; P.vel.x = P.dodgeV.x; P.vel.z = P.dodgeV.z; P.invuln = Math.max(P.invuln, 0.28); P.dodgeT = 0.26; this.trigger('dash', 0.42); if (P.char) P.char.trigger('dodge', 0.3); this._burst('#26bfff', 10); this._burst('#ff7a19', 6); return true; }
      if (id === 'guard') { this.cooldowns.guard = 8; this.guardT = 1.8; g.weapons.armorBonus = 55; this.trigger('guard', 1.8); g.audio.play('parry'); return true; }
      if (id === 'twin') { if (!foes.length) return false; this.cooldowns.twin = 3.2; this.trigger('twinStrike', 0.78); for (const t of foes.slice(0, 2)) C.damage(t, { id: C.newId(), amount: 10, type: 'fire', source: g.weapons.playerC, from: P.pos.clone(), knock: 5, poise: 24, byPlayer: true, kind: 'twinStrike' }); this._burst('#ff6a19', 12); this._burst('#26bfff', 12); return true; }
      if (id === 'overdrive') { if (!foes.length) return false; this.cooldowns.overdrive = 18; this.trigger('overdrive', 1.35); for (const t of C.allTargets()) if (t.alive && t.team !== 'hero' && !t.passive && t.pos.distanceTo(P.pos) < 6.2) C.damage(t, { id: C.newId(), amount: 24, type: 'fire', source: g.weapons.playerC, from: P.pos.clone(), knock: 8, poise: 40, byPlayer: true, kind: 'overdrive' }); this._burst('#ff6a19', 26); this._burst('#26bfff', 26); g.cameraShake(0.12, 0.35); return true; }
      return false;
    }
    _burst(color, n) { const g = G.game, p = g && g.player && g.player.pos; if (g && g.particles && p) g.particles.burst(p.x, p.y + 1.1, p.z, color, n, { glow: true, speed: 2.5, up: 1.5, gravity: 0, life: 0.45 }); }
    update(dt) {
      if (!this.active) return; this.t += dt; for (const k in this.cooldowns) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt); this.guardT = Math.max(0, this.guardT - dt); if (this.guardT <= 0 && G.game && G.game.weapons) G.game.weapons.armorBonus = 0;
      this.helmetK += (this.helmetTarget - this.helmetK) * Math.min(1, dt * 10); if (this.parts.visor) { this.parts.visor.position.y = lerp(0, 0.34, this.helmetK); this.parts.visor.rotation.x = lerp(0, -0.12, this.helmetK); this.parts.visor.visible = this.helmetK < 0.98; }
      const pulse = 1 + Math.sin(this.t * 6) * 0.12 + (this.guardT > 0 ? 0.22 : 0); for (const n of [this.parts.coreOrange, this.parts.coreBlue]) if (n) n.scale.setScalar(pulse); if (this._coreMats) this._coreMats.forEach((m, i) => { m.emissiveIntensity = this._coreBase[i] * (0.85 + (pulse - 1) * 2.2); });
      if (this.parts.guardShield) { this.parts.guardShield.visible = !this.preview && this.guardT > 0; this.parts.guardShield.rotation.y = Math.sin(this.t * 4) * 0.04; this.parts.guardShield.scale.setScalar(1 + (this.guardT > 0 ? Math.sin(this.t * 12) * 0.035 : 0)); }
      const T = this.timers || {}; for (const k in T) T[k] = Math.max(0, T[k] - dt); const alpha = T.armorActivation > 0 ? clamp((1 - T.armorActivation / 1.25) * 1.25, 0, 1) : 1; for (const m of this.meshes) if (m && m.material) m.material.opacity = m.parent === this.parts.guardShield ? 0.42 * alpha : alpha; /* [Đợt 1] keep the guard shield see-through (was overwritten to 1 every frame) */
      if (T.overdrive > 0) { this.parts.coreOrange.rotation.y += dt * 5; this.parts.coreBlue.rotation.y -= dt * 5; }
      if (T.songPulse > 0 || T.twinStrike > 0) { this.parts.wrist0.rotation.z += dt * 8; this.parts.wrist1.rotation.z -= dt * 8; }
    }
    dispose() { if (G.game && G.game.weapons) G.game.weapons.armorBonus = 0; for (const m of this.meshes) { if (m.parent) m.parent.remove(m); if (m.geometry) m.geometry.dispose(); } if (this.parts.guardShield && this.parts.guardShield.parent) this.parts.guardShield.parent.remove(this.parts.guardShield); for (const l of this.lights) { if (l.parent) l.parent.remove(l); } for (const [o, v] of this._hiddenHeadParts || []) o.visible = v; for (const m of this.mats) m.dispose(); this.meshes.length = 0; this.lights.length = 0; this.active = false; }
  }
  G.LonSongHoaArmor = LonSongHoaArmor;
  G.attachLonSongHoaArmor = function (character) { if (!character || character.key !== 'lon') return null; if (character.songHoaArmor) return character.songHoaArmor; character.songHoaArmor = new LonSongHoaArmor(character); return character.songHoaArmor; };
  G.detachLonSongHoaArmor = function (character) { if (character && character.songHoaArmor) { character.songHoaArmor.dispose(); character.songHoaArmor = null; } };
  G.handleLonSongHoaSkills = function (game, I, camDir) {
    const c = game && game.player && game.player.char, a = c && c.songHoaArmor; if (!a || !a.active) return false;
    const hit = (code, id, label) => {
      if (!I.hit(code)) return false;
      if (!a.useSkill(id, { camDir }) && game.ui) {
        const cd = a.cooldowns[id] || 0;
        game.ui.hint(cd > 0 ? `${label} đang hồi: ${cd.toFixed(1)}s` : `${label} cần mục tiêu trong tầm.`);
      }
      return true; // consume the key even when the skill is cooling down, so R never double-casts Song Hỏa
    };
    if (hit('KeyR', 'pulse', 'Song Hỏa Pulse')) return true;
    if (hit('KeyZ', 'dash', 'Hỏa Ảnh Dash')) return true;
    if (hit('KeyX', 'guard', 'Song Hỏa Guard')) return true;
    if (hit('KeyV', 'twin', 'Twin Strike')) return true;
    if (hit('KeyB', 'overdrive', 'Song Hỏa Overdrive')) return true;
    if (I.hit('KeyH')) { a.setHelmet(!a.helmetOpen); a.trigger(a.helmetOpen ? 'helmetOpen' : 'helmetClose', 0.42); return true; }
    return false;
  };
  const baseSetArmor = G.Character && G.Character.prototype.setArmor;
  const baseDispose = G.Character && G.Character.prototype.dispose;
  if (G.Character && baseSetArmor) {
    G.Character.prototype.setArmor = function (kind) {
      if (kind === 'songhoa') { if (this.key === 'lon') G.attachLonSongHoaArmor(this); return; }
      if (this.songHoaArmor) G.detachLonSongHoaArmor(this);
      return baseSetArmor.call(this, kind);
    };
    G.Character.prototype.dispose = function () { if (this.songHoaArmor) G.detachLonSongHoaArmor(this); return baseDispose.call(this); };
  }
})();
