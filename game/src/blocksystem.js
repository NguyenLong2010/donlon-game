// blocksystem.js — BlockSystem: targeting, digging (hold), placing, tool use, drops
'use strict';
(function () {
  const REACH = 5.2;
  class BlockSystem {
    constructor(game) {
      this.game = game; this.target = null; this.digT = 0; this.digKey = null; this.lastDigSfx = 0; this.placeCd = 0;
      const g = new THREE.BoxGeometry(1.004, 1.004, 1.004);
      this.hl = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.8 }));
      this.hl.visible = false; game.scene.add(this.hl);
      this.crack = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
      this.crack.visible = false; game.scene.add(this.crack);
      this.ghostCells = new Map(); // idx -> {x,y,z,id,mesh}
      this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.35, depthWrite: false });
    }
    // ---- ghost slots (quest placement targets)
    setGhosts(list, id) {
      this.clearGhosts();
      const W = this.game.world;
      for (const [x, y, z] of list) {
        if (W.get(x, y, z) === id) continue;
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.ghostMat); m.position.set(x + 0.5, y + 0.5, z + 0.5);
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffd400 })); m.add(e);
        this.game.scene.add(m); this.ghostCells.set(W.idx(x, y, z), { x, y, z, id, mesh: m });
      }
    }
    clearGhosts() { for (const g of this.ghostCells.values()) { this.game.scene.remove(g.mesh); g.mesh.geometry.dispose(); } this.ghostCells.clear(); }
    refreshGhosts() { const W = this.game.world; for (const [k, g] of [...this.ghostCells]) if (W.get(g.x, g.y, g.z) === g.id) { this.game.scene.remove(g.mesh); this.ghostCells.delete(k); } }

    computeTarget(camDir) {
      const G0 = this.game, P = G0.player, W = G0.world, cam = G0.camera;
      const eye = P.eye();
      // start the ray at the point closest to the player (avoid targeting blocks between camera and player)
      const o = cam.position.clone();
      const t0 = Math.max(0, eye.clone().sub(o).dot(camDir) - 0.3);
      o.addScaledVector(camDir, t0);
      const ghosts = this.ghostCells;
      // plants in the cell the player stands in are see-through (so you can aim past them)
      const px = Math.floor(P.pos.x), pz = Math.floor(P.pos.z), py = Math.floor(P.pos.y + 0.01);
      const hit = W.raycast(o.x, o.y, o.z, camDir.x, camDir.y, camDir.z, REACH + 2, (id, x, y, z) => id !== 0 && id !== G.B.WATER && !(G.BLOCKS[id].render === 'cross' && x === px && z === pz && y === py));
      // check ghost cells along the ray (before hit)
      let ghost = null;
      if (ghosts.size) {
        const maxT = hit ? hit.dist : REACH + 2;
        for (let t = 0; t < maxT; t += 0.1) {
          const x = Math.floor(o.x + camDir.x * t), y = Math.floor(o.y + camDir.y * t), z = Math.floor(o.z + camDir.z * t);
          const g = ghosts.get(W.idx(x, y, z));
          if (g && W.inBounds(x, y, z)) { const c = new THREE.Vector3(x + 0.5, y + 0.5, z + 0.5); if (c.distanceTo(eye) <= REACH + 0.6) ghost = g; break; }
        }
      }
      if (ghost) { this.target = { ghost: true, x: ghost.x, y: ghost.y, z: ghost.z, px: ghost.x, py: ghost.y, pz: ghost.z, id: 0 }; return this.target; }
      if (hit) {
        const c = new THREE.Vector3(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
        if (c.distanceTo(eye) <= REACH + 0.5) {
          this.target = { x: hit.x, y: hit.y, z: hit.z, px: hit.x + hit.nx, py: hit.y + hit.ny, pz: hit.z + hit.nz, id: hit.id, nx: hit.nx, ny: hit.ny, nz: hit.nz };
          return this.target;
        }
      }
      this.target = null; return null;
    }
    update(dt, camDir, digHeld, placeHit, enabled) {
      this.placeCd = Math.max(0, this.placeCd - dt);
      if (!enabled) { this.hl.visible = false; this.crack.visible = false; this.digT = 0; return; }
      const t = this.computeTarget(camDir);
      if (t && !t.ghost) { this.hl.visible = true; this.hl.position.set(t.x + 0.5, t.y + 0.5, t.z + 0.5); }
      else this.hl.visible = false;
      // dig
      if (digHeld && t && !t.ghost) {
        const key = t.x + ',' + t.y + ',' + t.z;
        if (key !== this.digKey) { this.digKey = key; this.digT = 0; }
        const d = G.BLOCKS[t.id];
        const chk = this.game.story.canEdit('dig', t.x, t.y, t.z, t.id);
        if (!chk.ok) { this.denied(chk.reason); this.digT = 0; this.crack.visible = false; }
        else {
          this.game.player.faceCamT = 0.3;
          this.digT += dt;
          const need = Math.max(0.05, d.hardness * (this.game.mode === 'sandbox' ? 1 : 1.7));
          this.crack.visible = true; this.crack.position.copy(this.hl.position);
          this.crack.material.opacity = Math.min(0.55, this.digT / need * 0.55);
          if (this.game.time - this.lastDigSfx > 0.22) { this.lastDigSfx = this.game.time; this.game.audio.play('dig', d.sound); this.game.particles.burst(t.x + 0.5, t.y + 0.9, t.z + 0.5, this.blockColor(t.id), 2, { speed: 2 }); if (this.game.player.char) this.game.player.char.trigger('attack', 0.25); }
          if (this.digT >= need) { this.breakBlock(t.x, t.y, t.z, t.id); this.digT = 0; this.digKey = null; this.crack.visible = false; }
        }
      } else { this.digT = 0; this.digKey = null; this.crack.visible = false; }
      if (placeHit && t && this.placeCd <= 0) { this.placeCd = 0.18; this.use(t); }
    }
    blockColor(id) {
      const C = { 1: '#6fb04a', 2: '#86603f', 3: '#8a8d90', 4: '#7d7f82', 5: '#6c5032', 6: '#b0884f', 7: '#3a8030', 8: '#dcc98d', 10: '#f2c43a', 25: '#e0c050', 29: '#b4673f' };
      return C[id] || '#999999';
    }
    denied(reason) { if (reason) this.game.ui.hint(reason); }
    breakBlock(x, y, z, id) {
      const G0 = this.game, W = G0.world, d = G.BLOCKS[id];
      // crops on farmland handled by farm system
      if (G0.farm.onBreak(x, y, z, id)) return;
      W.setBlock(x, y, z, 0);
      // remove plants standing on top
      const above = W.get(x, y + 1, z);
      if (above && G.BLOCKS[above].render === 'cross') W.setBlock(x, y + 1, z, 0);
      G0.audio.play('break', d.sound);
      G0.particles.burst(x + 0.5, y + 0.5, z + 0.5, this.blockColor(id), 10, { speed: 3 });
      let drop = d.drop;
      if (id === G.B.TALLGRASS) drop = Math.random() < 0.35 ? G.I.SEEDS : 0;
      if (id === G.B.LEAVES && Math.random() < 0.1) drop = G.I.STICK;
      if (drop) G0.inventory.add(drop, 1);
      G0.events.emit('blockBroken', { x, y, z, id });
    }
    use(t) {
      const G0 = this.game, inv = G0.inventory, held = inv.held();
      if (held && held.id >= 100) {
        const it = G.ITEMS[held.id];
        if (it.tool === 'hoe' || it.tool === 'seeds' || it.tool === 'can') { G0.farm.useTool(it.tool, t); return; }
        if (it.tool === 'barrel') { if (G0.story.useTool) G0.story.useTool('barrel', t); else G0.ui.hint('Thùng rỗng dùng để lấy dầu mỏ.'); return; }
        if (it.tool === 'weapon' || it.tool === 'radio' || G.isShield(held.id) || held.id === G.I.DIAMOND_ARMOR) return; // weapons/gear are not placeable
        if (it.food) {
          if (G0.player.hp >= G0.player.maxHp) { G0.ui.hint('Bạn đang no rồi!'); return; }
          inv.consumeHeld(); G0.player.hp = Math.min(G0.player.maxHp, G0.player.hp + it.food); G0.audio.play('pickup'); G0.ui.hint('Ngon quá! +' + it.food / 2 + ' ♥'); return;
        }
        G0.ui.hint(it.name + ' không đặt được.'); return;
      }
      if (!held) { G0.ui.hint('Tay không — chọn một khối trong hotbar (1–9) để đặt.'); return; }
      const id = held.id, d = G.BLOCKS[id];
      if (!d || !d.placeable) { G0.ui.hint('Không thể đặt vật phẩm này.'); return; }
      const px = t.px, py = t.py, pz = t.pz, W = G0.world;
      if (!W.inBounds(px, py, pz)) return;
      const cur = W.get(px, py, pz);
      if (cur && cur !== G.B.WATER && G.BLOCKS[cur].render !== 'cross') return;
      if (cur && G.BLOCKS[cur].render === 'cross' && cur >= G.B.CROP0 && cur <= G.B.CROP3) { G0.ui.hint('Đừng đè lên cây trồng!'); return; }
      if (d.solid && G0.player.overlapsCell(px, py, pz)) return;
      if (d.solid && G0.npcOverlapsCell(px, py, pz)) { G0.ui.hint('Có người đang đứng đó!'); return; }
      if (d.render === 'cross' && !W.isSolid(px, py - 1, pz)) { G0.ui.hint('Cần đặt trên mặt đất.'); return; }
      const chk = G0.story.canEdit('place', px, py, pz, id);
      if (!chk.ok) { this.denied(chk.reason); return; }
      W.setBlock(px, py, pz, id);
      inv.consumeHeld();
      G0.audio.play('place');
      G0.player.faceCamT = 0.3; if (G0.player.char) G0.player.char.trigger('attack', 0.2);
      this.refreshGhosts();
      G0.events.emit('blockPlaced', { x: px, y: py, z: pz, id });
    }
  }
  G.BlockSystem = BlockSystem;
})();
