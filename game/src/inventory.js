// inventory.js — InventorySystem (36 slots, first 9 = hotbar) and CraftingSystem
'use strict';
(function () {
  const SLOTS = 36;
  class InventorySystem {
    constructor(events) { this.events = events; this.slots = new Array(SLOTS).fill(null); this.selected = 0; }
    serialize() { return { slots: this.slots.map(s => s ? [s.id, s.n] : null), selected: this.selected }; }
    load(d) {
      this.slots = new Array(SLOTS).fill(null);
      if (d && Array.isArray(d.slots)) d.slots.slice(0, SLOTS).forEach((s, i) => { if (Array.isArray(s) && (G.BLOCKS[s[0]] || G.ITEMS[s[0]]) && s[1] > 0) this.slots[i] = { id: s[0] | 0, n: Math.min(s[1] | 0, G.itemStack(s[0])) }; });
      this.selected = d && d.selected >= 0 && d.selected < 9 ? d.selected : 0;
      this.changed();
    }
    clear() { this.slots.fill(null); this.changed(); }
    count(id) { let n = 0; for (const s of this.slots) if (s && s.id === id) n += s.n; return n; }
    add(id, n, silent) {
      n = n || 1; const max = G.itemStack(id); let left = n;
      for (const s of this.slots) if (left && s && s.id === id && s.n < max) { const k = Math.min(max - s.n, left); s.n += k; left -= k; }
      for (let i = 0; i < SLOTS && left; i++) if (!this.slots[i]) { const k = Math.min(max, left); this.slots[i] = { id, n: k }; left -= k; }
      if (left < n) { this.changed(); if (!silent) this.events.emit('itemAdded', { id, n: n - left }); }
      return n - left; // added amount
    }
    remove(id, n) {
      n = n || 1; if (this.count(id) < n) return false;
      let left = n;
      // take from non-selected stacks first, from the end
      for (let i = SLOTS - 1; i >= 0 && left; i--) { const s = this.slots[i]; if (s && s.id === id) { const k = Math.min(s.n, left); s.n -= k; left -= k; if (!s.n) this.slots[i] = null; } }
      this.changed(); return true;
    }
    held() { return this.slots[this.selected]; }
    consumeHeld() { const s = this.held(); if (!s) return false; s.n--; if (!s.n) this.slots[this.selected] = null; this.changed(); return true; }
    select(i) { if (i >= 0 && i < 9 && i !== this.selected) { this.selected = i; this.changed(true); } }
    swap(a, b) { const t = this.slots[a]; this.slots[a] = this.slots[b]; this.slots[b] = t; this.changed(); }
    changed(selOnly) { this.events.emit('inventoryChanged', { selOnly: !!selOnly }); }
  }
  G.InventorySystem = InventorySystem;

  const RECIPES = [
    { id: 'planks', out: [G.B.PLANKS, 4], need: [[G.B.LOG, 1]], label: 'Ván gỗ ×4' },
    { id: 'sticks', out: [G.I.STICK, 4], need: [[G.B.PLANKS, 2]], label: 'Que gỗ ×4' },
    { id: 'torch', out: [G.B.TORCH, 4], need: [[G.I.STICK, 1], [G.B.PLANKS, 1]], label: 'Đuốc ×4' },
    { id: 'wsword', out: [G.I.WOOD_SWORD, 1], need: [[G.B.PLANKS, 2], [G.I.STICK, 1]], label: 'Kiếm gỗ' },
    { id: 'ssword', out: [G.I.STONE_SWORD, 1], need: [[G.B.COBBLE, 2], [G.I.STICK, 1]], label: 'Kiếm đá' },
    { id: 'hoe', out: [G.I.HOE, 1], need: [[G.B.PLANKS, 2], [G.I.STICK, 2]], label: 'Cuốc gỗ' },
    { id: 'fence', out: [G.B.FENCE, 3], need: [[G.I.STICK, 2], [G.B.PLANKS, 2]], label: 'Hàng rào ×3' },
    { id: 'bricks', out: [G.B.STONEBRICK, 4], need: [[G.B.COBBLE, 4]], label: 'Gạch đá ×4' },
    { id: 'glass', out: [G.B.GLASS, 2], need: [[G.B.SAND, 2]], label: 'Kính ×2' },
    { id: 'bread', out: [G.I.BREAD, 1], need: [[G.I.WHEAT, 3]], label: 'Bánh mì' },
    { id: 'goldblock', out: [G.B.GOLD_BLOCK, 1], need: [[G.I.GOLD, 9]], label: 'Khối vàng' },
    // ---- weapons (Part 2 arsenal; all craftable from blocks found in the world)
    { id: 'isword', out: [G.I.IRON_SWORD, 1], need: [[G.B.STONEBRICK, 2], [G.I.STICK, 1]], label: 'Kiếm sắt' },
    { id: 'gsword', out: [G.I.GOLD_SWORD, 1], need: [[G.I.GOLD, 2], [G.I.STICK, 1]], label: 'Kiếm vàng' },
    { id: 'dsword', out: [G.I.DIAMOND_SWORD, 1], need: [[G.B.CRYSTAL, 2], [G.I.STICK, 1]], label: 'Kiếm kim cương' },
    { id: 'firesword', out: [G.I.SWORD_BAT, 1], need: [[G.I.GOLD, 3], [G.B.TORCH, 2], [G.I.STICK, 1]], label: 'Kiếm lửa (gây bỏng)' },
    { id: 'axe', out: [G.I.BATTLE_AXE, 1], need: [[G.B.COBBLE, 3], [G.I.STICK, 2]], label: 'Rìu chiến' },
    { id: 'spear', out: [G.I.SPEAR, 1], need: [[G.B.COBBLE, 1], [G.I.STICK, 3]], label: 'Giáo dài (tầm xa)' },
    { id: 'hammer', out: [G.I.WAR_HAMMER, 1], need: [[G.B.STONEBRICK, 4], [G.I.STICK, 2]], label: 'Búa chiến (đập vùng)' },
    { id: 'bow', out: [G.I.BOW, 1], need: [[G.I.STICK, 3], [G.B.WOOL_WHITE, 2]], label: 'Cung' },
    { id: 'crossbow', out: [G.I.CROSSBOW, 1], need: [[G.B.PLANKS, 3], [G.I.STICK, 2], [G.I.GOLD, 1]], label: 'Nỏ' },
    { id: 'arrows', out: [G.I.ARROW, 8], need: [[G.I.STICK, 1], [G.B.GRAVEL, 1]], label: 'Mũi tên ×8' },
    { id: 'shield', out: [G.I.SHIELD, 1], need: [[G.B.PLANKS, 4], [G.B.COBBLE, 1]], label: 'Khiên (giữ C để đỡ)' },
    { id: 'bomb', out: [G.I.BOMB, 2], need: [[G.B.SAND, 2], [G.B.GRAVEL, 1]], label: 'Bom ×2 (ném)' }
  ];
  class CraftingSystem {
    constructor(inv, events) { this.inv = inv; this.events = events; this.recipes = RECIPES; }
    can(r) { return r.need.every(([id, n]) => this.inv.count(id) >= n); }
    craft(rid) {
      const r = this.recipes.find(x => x.id === rid); if (!r || !this.can(r)) return false;
      // ensure room: simulate
      for (const [id, n] of r.need) this.inv.remove(id, n);
      const added = this.inv.add(r.out[0], r.out[1], true);
      if (added < r.out[1]) { // rollback when inventory full
        this.inv.remove(r.out[0], added); for (const [id, n] of r.need) this.inv.add(id, n, true); return false;
      }
      this.events.emit('crafted', { id: rid, item: r.out[0], n: r.out[1] });
      return true;
    }
  }
  G.CraftingSystem = CraftingSystem;
  G.RECIPES = RECIPES;
})();
