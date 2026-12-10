// farm.js — FarmSystem: plot state machine
// grass → tilled → planted → watered → (grow GROW_MS) → ripe → harvested (back to tilled)
'use strict';
(function () {
  const GROW_MS = 40000;
  // pure state helpers (unit-tested in tests/logic.test.js)
  const Farm = {
    GROW_MS,
    cell(fp, x, z) { const k = x + ',' + z; return fp.cells[k] || (fp.cells[k] = { s: 'grass' }); },
    till(c) { if (c.s !== 'grass' && c.s !== 'harvested') return false; c.s = 'tilled'; return true; },
    plant(c, now) { if (c.s !== 'tilled' && c.s !== 'harvested') return false; c.s = 'planted'; c.plantedAt = now; return true; },
    water(c, now) { if (c.s !== 'planted') return false; c.s = 'watered'; c.wateredAt = now; return true; },
    growth(c, now) { if (c.s === 'ripe') return 1; if (c.s !== 'watered') return 0; return Math.min(1, (now - c.wateredAt) / GROW_MS); },
    tick(c, now) { if (c.s === 'watered' && now - c.wateredAt >= GROW_MS) { c.s = 'ripe'; return true; } return false; },
    harvest(c) { if (c.s !== 'ripe') return false; c.s = 'tilled'; c.harvests = (c.harvests || 0) + 1; delete c.plantedAt; delete c.wateredAt; return true; },
    count(fp, plot, pred) { let n = 0; for (const [x, z] of plot) { const c = fp.cells[x + ',' + z]; if (c && pred(c)) n++; } return n; }
  };
  G.FarmLogic = Farm;

  class FarmSystem {
    constructor(game) { this.game = game; this.t = 0; }
    get fp() { return this.game.state.farmProgress; }
    get plot() { return G.LAYOUT.farm.plot; }
    onPlot(x, z) { return this.plot.some(p => p[0] === x && p[1] === z); }
    enabled() { const s = this.game.state; return this.game.mode === 'sandbox' || s.storyComplete || s.worldFlags.plotGiven; }
    // derive world blocks from state (no world edit recorded)
    syncWorld() {
      const W = this.game.world, GY = G.LAYOUT.GY, now = Date.now(), changes = [];
      for (const [x, z] of this.plot) {
        const c = Farm.cell(this.fp, x, z);
        Farm.tick(c, now);
        let ground = G.B.GRASS, crop = 0;
        if (c.s === 'tilled' || c.s === 'harvested') ground = G.B.FARMLAND;
        else if (c.s === 'planted') { ground = G.B.FARMLAND; crop = G.B.CROP0; }
        else if (c.s === 'watered') { ground = G.B.FARMLAND_WET; const gr = Farm.growth(c, now); crop = gr < 0.34 ? G.B.CROP0 : gr < 0.67 ? G.B.CROP1 : G.B.CROP2; }
        else if (c.s === 'ripe') { ground = G.B.FARMLAND_WET; crop = G.B.CROP3; }
        changes.push([x, GY, z, ground], [x, GY + 1, z, crop]);
      }
      if (W.setMany(changes, false)) { const c = this.plot[0]; W.updateDirty(c[0], c[1], 99); }
    }
    update(dt) {
      this.t -= dt; if (this.t > 0) return; this.t = 1;
      if (G.regionAt(this.game.player.pos.x, this.game.player.pos.z) !== 'farm') return;
      const before = Farm.count(this.fp, this.plot, c => c.s === 'ripe');
      this.syncWorld();
      const after = Farm.count(this.fp, this.plot, c => c.s === 'ripe');
      if (after > before) { this.game.ui.hint('Lúa đã chín! (' + after + '/' + this.plot.length + ')'); this.game.audio.play('pickup'); this.game.saveNow('farm'); }
    }
    plotCellFromTarget(t) {
      const GY = G.LAYOUT.GY;
      if (t.y === GY && this.onPlot(t.x, t.z)) return [t.x, t.z];
      if (t.y === GY + 1 && this.onPlot(t.x, t.z)) return [t.x, t.z];
      return null;
    }
    useTool(tool, t) {
      const g = this.game, now = Date.now();
      const pc = this.plotCellFromTarget(t);
      if (!pc) { g.ui.hint(tool === 'hoe' ? 'Hãy cuốc trên mảnh ruộng được giao (có hàng rào).' : 'Hãy dùng trên mảnh ruộng của bạn.'); return; }
      if (!this.enabled()) { g.ui.hint('Phúc: "Khoan! Mảnh đất này chưa giao cho anh mà."'); return; }
      const c = Farm.cell(this.fp, pc[0], pc[1]);
      let ok = false, msg = '';
      if (tool === 'hoe') { ok = Farm.till(c); msg = ok ? 'Đã cày đất.' : (c.s === 'grass' ? '' : 'Ô này đã cày rồi.'); if (ok) g.audio.play('till'); }
      else if (tool === 'seeds') {
        if (c.s === 'grass') msg = 'Phải cày đất trước khi gieo hạt!';
        else { ok = Farm.plant(c, now); msg = ok ? 'Đã gieo hạt.' : 'Ô này đã có cây.'; if (ok) { g.inventory.consumeHeld(); g.audio.play('place'); } }
      } else if (tool === 'can') {
        if (c.s === 'grass' || c.s === 'tilled' || c.s === 'harvested') msg = 'Gieo hạt trước rồi mới tưới nhé!';
        else { ok = Farm.water(c, now); msg = ok ? 'Đã tưới nước. Lúa sẽ lớn sau ~' + Math.round(GROW_MS / 1000) + ' giây.' : 'Ô này đã được tưới.'; if (ok) { g.audio.play('water'); g.particles.burst(pc[0] + 0.5, 13.4, pc[1] + 0.5, '#5aa0ff', 10, { speed: 1.5 }); } }
      }
      if (msg) g.ui.hint(msg);
      if (ok) {
        g.player.faceCamT = 0.3; if (g.player.char) g.player.char.trigger('attack', 0.25);
        this.syncWorld(); g.events.emit('farmChanged'); g.saveNow('farm');
      }
    }
    // returns true if the farm handled this break
    onBreak(x, y, z, id) {
      const g = this.game, GY = G.LAYOUT.GY;
      if (!(y === GY + 1 && this.onPlot(x, z))) return false;
      const c = Farm.cell(this.fp, x, z);
      if (id === G.B.CROP3 && Farm.harvest(c)) {
        g.inventory.add(G.I.WHEAT, 2); g.inventory.add(G.I.SEEDS, 1);
        this.fp.harvested = (this.fp.harvested || 0) + 1;
        g.audio.play('break', 'grass');
        g.particles.burst(x + 0.5, y + 0.4, z + 0.5, '#e0c050', 14, { speed: 3 });
        this.syncWorld(); g.events.emit('farmChanged'); g.saveNow('harvest');
        return true;
      }
      g.ui.hint('Lúa chưa chín, đừng nhổ!');
      return true;
    }
    counts() {
      const fp = this.fp, P = this.plot;
      return {
        tilled: Farm.count(fp, P, c => c.s !== 'grass'),
        planted: Farm.count(fp, P, c => ['planted', 'watered', 'ripe'].includes(c.s) || (c.harvests > 0)),
        watered: Farm.count(fp, P, c => ['watered', 'ripe'].includes(c.s) || (c.harvests > 0)),
        ripe: Farm.count(fp, P, c => c.s === 'ripe' || (c.harvests > 0)),
        harvested: Farm.count(fp, P, c => c.harvests > 0)
      };
    }
  }
  G.FarmSystem = FarmSystem;
})();
