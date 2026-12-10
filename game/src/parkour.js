// parkour.js — ParkourSystem: checkpoints, fall detection & respawn, finish gate
'use strict';
(function () {
  class ParkourSystem {
    constructor(game) { this.game = game; this.falls = 0; this.finishHintT = 0; this.beams = []; }
    get L() { return G.LAYOUT.parkour; }
    reached(id) { return this.game.state.parkourCheckpoints.includes(id); }
    // visual beams above checkpoints
    buildBeams() {
      this.clearBeams();
      for (const cp of this.L.checkpoints) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 6, 10, 1, true), new THREE.MeshBasicMaterial({ color: this.reached(cp.id) ? 0x7dffb0 : 0x6ad7ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
        m.position.set(cp.pos.x, cp.pos.y + 3, cp.pos.z); m.userData.cp = cp.id;
        this.game.scene.add(m); this.beams.push(m);
      }
    }
    clearBeams() { for (const b of this.beams) { this.game.scene.remove(b); b.geometry.dispose(); b.material.dispose(); } this.beams = []; }
    respawnPoint() {
      const s = this.game.state;
      if (s.checkpoint && G.regionAt(s.checkpoint.x, s.checkpoint.z) === 'parkour') return s.checkpoint;
      return this.L.start;
    }
    update(dt) {
      const g = this.game, p = g.player.pos, s = g.state;
      const region = G.regionAt(p.x, p.z);
      for (const b of this.beams) { b.rotation.y += dt; b.material.opacity = 0.25 + Math.sin(g.time * 3) * 0.1; }
      if (region !== 'parkour') return;
      if (p.y < this.L.killY) {
        this.falls++;
        const r = this.respawnPoint();
        g.audio.play('fall');
        g.ui.fade(true, 0.12); setTimeout(() => g.ui.fade(false, 0.35), 160);
        g.player.teleport(r, Math.PI);
        g.ui.hint(this.falls % 3 === 0 ? 'Chôn: "Rơi nữa à? Hahaha!" — về checkpoint gần nhất.' : 'Rơi xuống vực! Quay lại checkpoint gần nhất.');
        return;
      }
      if (g.mode === 'sandbox') return;
      for (const cp of this.L.checkpoints) {
        if (!this.reached(cp.id) && G.inBox(p, cp.zone) && g.player.onGround) {
          s.parkourCheckpoints.push(cp.id); s.checkpoint = { x: cp.pos.x, y: cp.pos.y, z: cp.pos.z };
          g.audio.play('checkpoint');
          g.particles.burst(cp.pos.x, cp.pos.y + 0.5, cp.pos.z, '#7dffb0', 30, { glow: true, speed: 5, up: 3 });
          g.ui.questBanner('Checkpoint ' + cp.id + '/3', 'Điểm hồi sinh đã được lưu', true);
          for (const b of this.beams) if (b.userData.cp === cp.id) b.material.color.set(0x7dffb0);
          g.quests.notify('parkour:cp');
          g.saveNow('checkpoint');
        }
      }
      if (G.inBox(p, this.L.finishZone)) {
        const missing = this.L.checkpoints.filter(c => !this.reached(c.id)).map(c => c.id);
        if (missing.length) { this.finishHintT -= dt; if (this.finishHintT <= 0) { this.finishHintT = 2; g.ui.hint('Cổng đích chưa nhận! Còn thiếu checkpoint: ' + missing.join(', ')); } }
        else if (!s.worldFlags.parkourDone) g.events.emit('parkourFinish');
      }
    }
  }
  G.ParkourSystem = ParkourSystem;
})();
