// story.js — StoryManager: 8 chapters, quests, NPC rosters, talk routing, protections
'use strict';
(function () {
  const L = G.LAYOUT;
  const P = (x, y, z) => ({ x, y, z });

  const CHAPTERS = {
    1: { title: 'Hai người bạn thân', sub: 'Một ngày bình yên ở Làng Khởi Đầu', char: 'don', music: 'village', spawn: [32.5, 13, 28.5, 0], quests: ['c1_talk_lon', 'c1_talk_ba', 'c1_wood', 'c1_craft', 'c1_roof', 'c1_report', 'c1_gate'] },
    2: { title: 'Lạc vào bộ lạc bí ẩn', sub: 'Khu rừng phía đông giấu một bí mật', char: 'don', music: 'tense', spawn: [52.5, 13, 32.5, Math.PI / 2], quests: ['c2_forest', 'c2_nhon'] },
    3: { title: 'Thử thách parkour', sub: 'Hẻm vực dung nham của Chôn', char: 'don', music: 'tense', spawn: [108.5, 13, 56.5, 0], quests: ['c3_checkpoints', 'c3_finish'] },
    4: { title: 'Câu đố lớp 1', sub: 'Đền Câu Đố của Nhôn', char: 'don', music: 'village', spawn: [60.5, 13, 120.5, -Math.PI / 2], quests: ['c4_enter', 'c4_puzzle'] },
    5: { title: 'Đại chiến PvP', sub: 'Lôn vs Nhôn & Chôn', char: 'don', music: 'tense', spawn: [43.5, 13, 112.5, Math.PI], quests: ['c5_arena', 'c5_fight'] },
    6: { title: 'Mỏ vàng của Dôn', sub: 'Trong lúc cả đấu trường ăn mừng...', char: 'don', music: 'cave', spawn: [44.5, 13, 100.5, -Math.PI / 2], quests: ['c6_find', 'c6_discover', 'c6_mine', 'c6_report'] },
    7: { title: 'Hợp đồng từ chính phủ Mỹ', sub: 'Một vị khách không ai ngờ tới', char: 'don', music: 'village', spawn: [23.0, 13, 113.5, 0], quests: ['c7_contract', 'c7_travel'] },
    8: { title: 'Bộ lạc Hạnh và Phúc', sub: 'Nghề mới: nông dân', char: 'don', music: 'village', spawn: [24.5, 13, 138.5, 0], quests: ['c8_meet', 'c8_plot', 'c8_till', 'c8_plant', 'c8_water', 'c8_grow', 'c8_harvest', 'c8_deliver'] }
  };
  G.CHAPTERS = CHAPTERS;

  const VILLAGERS = {
    ba: { name: 'Bác Ba', color: '#7a5a3a', skin: '#d0a07a', pos: [18.5, 13, 23.5] },
    nam: { name: 'Ông Năm', color: '#5a5a6a', skin: '#c99872', pos: [43.5, 13, 20.5] },
    tu: { name: 'Cô Tư', color: '#b0567a', skin: '#e0b48e', pos: [35.5, 13, 46.5], wander: 3 },
    ti: { name: 'Bé Tí', color: '#3a8ac0', skin: '#e3b590', pos: [26.5, 13, 41.5], wander: 3 },
    linh1: { name: 'Lính bộ lạc', color: '#8a4a2a', skin: '#a8754f', pos: [104.5, 13, 34.5], wander: 4 },
    linh2: { name: 'Lính bộ lạc', color: '#6a3a6a', skin: '#a8754f', pos: [113.5, 13, 22.5], wander: 4 },
    nong1: { name: 'Bà Sáu', color: '#7a9a4a', skin: '#d8a882', pos: [44.5, 13, 158.5], wander: 3 },
    nong2: { name: 'Anh Bảy', color: '#9a6a3a', skin: '#c08a62', pos: [14.5, 13, 156.5], wander: 3 }
  };

  class StoryManager {
    constructor(game) { this.game = game; this.registerQuests(); }
    get s() { return this.game.state; }
    get flags() { return this.game.state.worldFlags; }
    ch() { return this.s.currentChapter; }

    // ================================================================ PROTECTION
    canEdit(action, x, y, z, id) {
      const g = this.game, d = G.BLOCKS[id];
      if (action === 'dig' && d && d.unbreakable) return { ok: false, reason: d.name + ' không thể phá.' };
      if (action === 'place' && y >= g.world.WY - 1) return { ok: false, reason: 'Đã chạm giới hạn độ cao.' };
      if (g.mode === 'sandbox') return { ok: true };
      if (g.worldId === 'island' || g.worldId === 're4') { // Skull Island / Part 3 island: protected building zones, natural blocks diggable
        const zn = this.zoneAt(x, y, z, g.worldId);
        if (zn) return { ok: false, reason: '⛔ Vùng cấm: ' + zn.name + ' — không thể ' + (action === 'dig' ? 'phá' : 'xây') + ' ở đây.' };
        if (action === 'dig' && !this.isNatural(id) && !this.placedByPlayer(x, y, z, id)) return { ok: false, reason: '⛔ ' + (d ? d.name : 'Khối này') + ' là công trình của dân đảo — chỉ phá được khối tự nhiên hoặc khối bạn tự đặt.' };
        return { ok: true };
      }
      if (g.worldId === 'vietnam') { // Đai Nồng campus: buildings, paving and everything underground are protected (secret base)
        if (action === 'dig' && y < 17) return { ok: false, reason: '⛔ Nền đất cứng của trường — không đào xuống được (khu vực ngầm được bảo vệ).' };
        if (action === 'dig' && !this.isNatural(id) && !this.placedByPlayer(x, y, z, id)) return { ok: false, reason: '⛔ ' + (d ? d.name : 'Khối này') + ' thuộc công trình của Cao đẳng Đai Nồng — chỉ phá được cây cỏ hoặc khối bạn tự đặt.' };
        return { ok: true };
      }
      const plot = g.farm.onPlot(x, z) && (y === L.GY || y === L.GY + 1);
      if (plot) {
        if (action === 'dig' && y === L.GY + 1 && id >= G.B.CROP0 && id <= G.B.CROP3) return { ok: true };
        return { ok: false, reason: 'Đây là ruộng: dùng Cuốc, Hạt giống, Bình tưới (chuột phải).' };
      }
      const inB = b => x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5];
      // quest placement targets (e.g. Bác Ba's broken roof) are always allowed
      if (action === 'place' && g.blocks.ghostCells.has(g.world.idx(x, y, z))) return { ok: true };
      // protected zones around every building / field / lamp
      const zn = this.zoneAt(x, y, z);
      if (zn) return { ok: false, reason: '⛔ Vùng cấm: ' + zn.name + ' — không thể ' + (action === 'dig' ? 'phá' : 'xây') + ' ở đây.' };
      if (action === 'dig' && !this.isNatural(id) && !this.placedByPlayer(x, y, z, id)) return { ok: false, reason: '⛔ ' + (d ? d.name : 'Khối này') + ' là công trình của dân — chỉ phá được khối tự nhiên hoặc khối bạn tự đặt.' };
      if (this.s.storyComplete) return { ok: true };
      if (action === 'place' && y > 28) return { ok: false, reason: 'Quá cao — ở Story Mode chỉ xây tới độ cao 28.' };
      const reg = G.regionAt(x, z);
      if (reg === 'parkour') return { ok: false, reason: 'Hẻm vực parkour được bảo vệ — hãy tự nhảy qua!' };
      if (inB([102, 12, 46, 114, 19, 58])) return { ok: false, reason: 'Nhà tù của bộ lạc được bảo vệ.' };
      if (inB(L.arena.hall)) return { ok: false, reason: 'Đền Câu Đố được bảo vệ bằng phép thuật của Nhôn.' };
      const ac = L.arena.center;
      if (reg === 'arena' && y >= 11 && Math.hypot(x + 0.5 - ac.x, z + 0.5 - ac.z) < 19.5) return { ok: false, reason: 'Đấu trường được bảo vệ.' };
      for (const t of [[56, 12, 30, 72, 17, 34], [106, 12, 58, 110, 17, 72], [56, 12, 118, 69, 17, 122], [22, 12, 118, 26, 17, 136], [3, 9, 105, 15, 17, 121]]) if (inB(t)) return { ok: false, reason: 'Lối đi cốt truyện được bảo vệ.' };
      if (action === 'dig' && y <= 10) {
        if (inB(L.arena.mineZone) && this.flags.mineOpen) return { ok: true };
        return { ok: false, reason: 'Lớp đá sâu quá cứng — chỉ đào được trong mỏ.' };
      }
      return { ok: true };
    }

    zoneAt(x, y, z, worldId) {
      const wid = worldId || this.game.worldId || 'main';
      const list = wid === 'island' ? (G.ISLAND.zones || []) : wid === 're4' ? (G.RE4.zones || []) : (L.zones || []);
      for (const zn of list) { const b = zn.b; if (x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5]) return zn; }
      return null;
    }
    isNatural(id) {
      const B = G.B;
      return [B.GRASS, B.DIRT, B.STONE, B.LOG, B.LEAVES, B.SAND, B.GRAVEL, B.GOLD_ORE, B.TALLGRASS, B.FLOWER_RED, B.FLOWER_YELLOW,
        B.PALM_LOG, B.PALM_LEAVES, B.BIRCH_LOG, B.BIRCH_LEAVES, B.MOSSY_COBBLE, B.MUSHROOM_RED, B.MUSHROOM_BROWN, B.DEEPSTONE, B.DRIPSTONE, B.SANDSTONE, B.CRYSTAL,
        B.SPRUCE_LOG, B.SPRUCE_LEAVES, B.FOREST_FLOOR, B.MUD, B.FERN].includes(id);
    }
    placedByPlayer(x, y, z, id) { const W = this.game.world, i = W.idx(x, y, z); return W.edits[i] === id && W.baseData && W.baseData[i] !== id; }
    // Repair: drop saved edits that damaged protected buildings (keeps quest placements like the roof)
    repairEdits(edits, W, worldId) {
      W = W || this.game.world; worldId = worldId || 'main';
      const out = {}; let fixed = 0;
      const roof = worldId === 'main' ? new Set(L.village.roofSlots.map(([x, y, z]) => W.idx(x, y, z))) : new Set();
      for (const k in edits) {
        const i = +k, x = i % W.WX, z = Math.floor(i / W.WX) % W.WZ, y = Math.floor(i / (W.WX * W.WZ));
        if (!roof.has(i) && this.zoneAt(x, y, z, worldId)) { fixed++; continue; }
        out[k] = edits[k];
      }
      return { edits: out, fixed };
    }
    // ================================================================ WORLD STATE
    applyWorld() {
      const g = this.game, open = g.mode === 'sandbox' || this.s.storyComplete;
      const ch = G.applyGates(g.world, this.flags, open);
      if (ch.length) {
        const buckets = new Map();
        for (const [x, , z] of ch) { g.world.markDirtyAround(x, z); buckets.set(Math.floor(x / 8) + ',' + Math.floor(z / 8), [x, z]); }
        for (const [x, z] of buckets.values()) g.world.relightBox(x - 14, z - 14, x + 14, z + 14, x, z);
      }
      return ch;
    }
    openGate(flag) {
      this.flags[flag] = true;
      const ch = this.applyWorld();
      const g = this.game;
      if (ch.length) {
        const c = ch[Math.floor(ch.length / 2)];
        for (const [x, y, z] of ch) g.particles.burst(x + 0.5, y + 0.5, z + 0.5, '#cccccc', 3, { speed: 2 });
        g.world.updateDirty(c[0], c[2], 30);
        g.audio.play('break', 'stone');
      }
    }

    // ================================================================ NPC ROSTERS
    addMain(id, pos, yaw, opts) {
      const char = new G.Character(id);
      const n = this.game.npcs.add(id, char, P(pos[0], pos[1], pos[2]), Object.assign({ yaw: yaw || 0, onTalk: () => this.talk(id) }, opts || {}));
      return n;
    }
    addVillager(id, opts) {
      const v = VILLAGERS[id];
      const c = G.createVillager(v.name, v.color, v.skin, { seed: id.length * 7 + id.charCodeAt(0) });
      return this.game.npcs.add(id, c, P(...v.pos), Object.assign({ mode: v.wander ? 'wander' : 'idle', wanderR: v.wander || 0, onTalk: () => this.talk(id) }, opts || {}));
    }
    spectators() {
      const c = L.arena.center; let k = 0;
      const colors = ['#a33', '#36a', '#3a6', '#a83', '#738', '#2aa', '#c63', '#555'];
      for (let a = 0; a < 14; a++) {
        const ang = Math.PI * 0.12 + a / 14 * Math.PI * 1.6 + Math.PI * 0.2;
        const r = 15.6 + (a % 2) * 1.2;
        const x = c.x + Math.cos(ang) * r, z = c.z + Math.sin(ang) * r;
        if (x > 33 && z > 88 && z < 97) continue;
        const v = G.createVillager('Khán giả', colors[a % colors.length], ['#d6a77f', '#b88660', '#e6bb95'][a % 3], { seed: a * 13 });
        const n = this.game.npcs.add('spec' + (k++), v, P(x, 16, z), { mode: 'static', talkable: false, anim: 'cheer' });
        n.yaw = Math.atan2(c.x - x, c.z - z); v.face(n.yaw, true); n.lookAtPlayer = false;
        v.nameTag.visible = false; v.setNameVisible = () => { };
      }
    }
    setupNPCs() {
      if (this.game.worldId === 're4') { this.game.npcs.clear(); this.game.animals.clear(); return; } // Part 3: environment only, no characters yet
      if (this.game.worldId === 'island') { this.setupIslandNPCs(); return; }
      const g = this.game, ch = this.ch(), q = this.s.activeQuest, done = id => this.s.completedQuests.includes(id);
      g.npcs.clear(); g.animals.clear();
      if (g.mode === 'sandbox' || this.s.storyComplete) { this.setupFreeRoam(); return; }
      if (ch === 1) {
        this.addMain('lon', [32.5, 13, 31.8], Math.PI);
        for (const id of ['ba', 'nam', 'tu', 'ti']) this.addVillager(id);
        this.villageAnimals();
        if (done('c1_report')) g.npcs.place('lon', L.village.gateZone && P(52.5, 13, 32.5), -Math.PI / 2);
      } else if (ch === 2) {
        const lon = this.addMain('lon', [51, 13, 33.5], Math.PI / 2);
        if (!this.flags.captured) { lon.mode = 'follow'; lon.followTarget = g.player.pos; }
        else g.npcs.place('lon', L.tribe.cellLon, Math.PI);
        this.addMain('nhon', this.flags.captured ? [L.tribe.nhonOutside.x, 13, L.tribe.nhonOutside.z] : [88.5, 13, 26.5], 0);
        this.addMain('chon', this.flags.captured ? [L.tribe.chonOutside.x, 13, L.tribe.chonOutside.z] : [88.5, 13, 38.5], 0);
        if (!this.flags.captured) { g.npcs.get('nhon').visible = false; g.npcs.get('chon').visible = false; }
        this.addVillager('linh1'); this.addVillager('linh2');
      } else if (ch === 3) {
        this.addMain('lon', [L.tribe.cellLon.x, 13, L.tribe.cellLon.z], Math.PI, { anim: 'cheer' });
        this.addMain('nhon', [72.5, 13, 117.5], -Math.PI / 2 + 0.6);
        this.addMain('chon', [72.5, 13, 122.0], -Math.PI / 2 - 0.4);
      } else if (ch === 4) {
        this.addMain('nhon', [L.arena.nhonHall.x, 13, L.arena.nhonHall.z], 0, { mode: 'static' });
        this.addMain('chon', [L.arena.chonHall.x, 13, L.arena.chonHall.z], 0, { mode: 'static' });
        this.addMain('lon', [L.arena.lonHall.x, 13, L.arena.lonHall.z], -Math.PI / 2);
      } else if (ch === 5) {
        const c = L.arena.center;
        this.addMain('nhon', [c.x + 3, 13, c.z - 1.5], -Math.PI / 2, { mode: 'static' });
        this.addMain('chon', [c.x + 3, 13, c.z + 1.5], -Math.PI / 2, { mode: 'static' });
        if (!done('c5_arena')) { const lon = this.addMain('lon', [44.5, 13, 111.5], Math.PI); lon.mode = 'follow'; lon.followTarget = g.player.pos; }
        else this.addMain('don', [c.x - 7, 13, c.z + 2], Math.PI / 2, { mode: 'static', talkable: false });
        this.spectators();
      } else if (ch === 6) {
        const c = L.arena.center;
        this.addMain('lon', done('c6_mine') ? [23.5, 13, 112.0] : [c.x, 13, c.z], Math.PI / 2, { anim: done('c6_mine') ? 'idle' : 'celebrate' });
        this.addMain('nhon', [c.x + 3, 13, c.z - 2], -Math.PI / 2, { anim: 'sad', mode: 'static' });
        this.addMain('chon', [c.x + 3, 13, c.z + 2], -Math.PI / 2, { anim: 'sad', mode: 'static' });
        this.spectators();
      } else if (ch === 7) {
        this.addMain('lon', [21.5, 13, 113.0], 0);
        this.addMain('usrep', this.flags.intro7 ? [24.0, 13, 116.5] : [24.5, 13, 121.5], Math.PI);
      } else if (ch === 8) {
        this.farmNPCs();
      }
    }
    villageAnimals() {
      const a = this.game.animals;
      a.spawn('cow', 24, 47, [23.5, 45.5, 29.5, 53]); a.spawn('cow', 27, 50, [23.5, 45.5, 29.5, 53]);
      a.spawn('pig', 28, 46, [23.5, 45.5, 29.5, 53]); a.spawn('pig', 25, 52, [23.5, 45.5, 29.5, 51]);
      a.spawn('chicken', 30, 24, [24, 20, 36, 30]); a.spawn('chicken', 34, 26, [24, 20, 36, 30]); a.spawn('chicken', 22, 30, [18, 24, 30, 30]);
    }
    farmNPCs() {
      const g = this.game;
      this.addMain('hanh', [L.farm.hanh.x, 13, L.farm.hanh.z], Math.PI);
      this.addMain('phuc', [L.farm.phuc.x, 13, L.farm.phuc.z], Math.PI);
      if (this.s.activeQuest === 'c8_deliver' || this.s.completedQuests.includes('c8_harvest')) g.npcs.place('hanh', L.farm.warehouse, Math.PI);
      this.addVillager('nong1'); this.addVillager('nong2');
      const a = g.animals, pen = [7.5, 173.5, 19.5, 183.5];
      a.spawn('cow', 10, 176, pen); a.spawn('cow', 15, 180, pen); a.spawn('cow', 12, 182, pen);
      a.spawn('pig', 17, 175, pen); a.spawn('pig', 9, 180, pen);
      a.spawn('chicken', 22, 160, [20, 158, 30, 164]); a.spawn('chicken', 27, 162, [20, 158, 30, 164]);
    }
    // Skull Island residents (existing villager models & talk system; flavour lines only, no quests)
    setupIslandNPCs() {
      const g = this.game, I = G.ISLAND;
      g.npcs.clear(); g.animals.clear();
      for (const v of I.villagers) {
        const c = G.createVillager(v.name, v.color, '#c99a74', { seed: v.id.charCodeAt(2) * 11 });
        g.npcs.add(v.id, c, P(v.pos[0], v.pos[1], v.pos[2]), { mode: v.wander ? 'wander' : 'idle', wanderR: v.wander || 0, onTalk: () => this.talkIsland(v.id) });
      }
      for (const pen of I.animalPens) {
        const cx = (pen[0] + pen[2]) / 2, cz = (pen[1] + pen[3]) / 2;
        g.animals.spawn('cow', cx - 2, cz, pen); g.animals.spawn('cow', cx + 2, cz + 1, pen); g.animals.spawn('pig', cx, cz - 2, pen); g.animals.spawn('pig', cx + 1, cz + 3, pen);
      }
      const V = I.V; for (const [dx, dz] of [[-3, 9], [4, 9], [-9, -3]]) g.animals.spawn('chicken', V.x + dx, V.z + dz, [V.x - 10, V.z - 4, V.x + 10, V.z + 12]);
    }
    talkIsland(id) {
      const lines = {
        dl1: ['Chào mừng đến Đảo Đầu Lâu! Tên nghe đáng sợ vậy thôi chứ đảo này yên bình lắm.', 'Thuyền ở bến luôn sẵn sàng nếu các vị muốn quay về.'],
        dl2: ['Ta là trưởng làng. Làng nhỏ nhưng ai cũng chăm chỉ: trồng lúa, nuôi bò, đánh cá.', 'Muốn ngắm toàn đảo thì đi đường mòn lên điểm ngắm cảnh trên sườn núi.'],
        dl3: ['Các vị nên tránh xa hang động trong ngọn núi kia!', 'Nghe nói trong đó có hai kẻ cực kỳ nguy hiểm... Chúng tôi không ai dám đến gần.'],
        dl4: ['Ruộng năm nay tốt lắm. Đừng giẫm lên lúa nhé!'],
        dl5: ['Anh có thấy cái vách núi giống cái đầu lâu không? Miệng của nó chính là cửa hang đó!'],
        dl6: ['Nhà kho đầy thùng và rơm. Muốn đi hồ thì theo đường mòn phía bắc làng.']
      }[id] || ['Xin chào!'];
      this.say([{ s: id, t: lines[Math.floor(Math.random() * lines.length)] }]);
    }
    setupFreeRoam() {
      const g = this.game, c = L.arena.center;
      for (const id of ['ba', 'nam', 'tu', 'ti']) this.addVillager(id);
      this.villageAnimals();
      this.addVillager('linh1'); this.addVillager('linh2');
      this.addMain('nhon', [L.arena.nhonHall.x, 13, L.arena.nhonHall.z], 0);
      this.addMain('chon', [c.x + 2, 13, c.z], -Math.PI / 2, { mode: 'wander', wanderR: 4 });
      this.farmNPCs();
      this.addMain('lon', [27.5, 13, 160.5], 0, { mode: 'wander', wanderR: 3 });
      this.addMain('usrep', [21.5, 13, 136.5], Math.PI);
      if (g.mode === 'sandbox') for (const n of g.npcs.list) n.char.setAnim('idle');
    }

    // ================================================================ FLOW
    startNewGame() {
      const g = this.game;
      g.inventory.clear();
      this.startChapter(1);
    }
    startChapter(n) {
      const g = this.game, s = this.s, C = CHAPTERS[n];
      s.currentChapter = n; s.unlockedChapter = Math.max(s.unlockedChapter, n); s.chapterPending = null; s.activeQuest = null;
      // chapter entry flags (idempotent)
      if (n >= 2) this.flags.gateForest = true;
      if (n >= 3) { this.flags.prisonOpen = true; this.flags.captured = true; }
      if (n >= 5) this.flags.puzzleDone = true;
      if (n >= 4) this.flags.parkourDone = true;
      if (n >= 6) this.flags.mineOpen = true;
      if (n >= 8) { this.flags.farmOpen = true; this.flags.contractSigned = true; }
      if (n === 3) { s.parkourCheckpoints = s.parkourCheckpoints || []; }
      this.applyWorld();
      g.player.setCharacter(C.char);
      g.player.char.setSword(null);
      g.player.hp = g.player.maxHp = 20;
      g.player.teleport(P(C.spawn[0], C.spawn[1], C.spawn[2]), C.spawn[3]);
      s.playerPosition = { x: g.player.pos.x, y: g.player.pos.y, z: g.player.pos.z };
      if (n === 5) { if (!g.inventory.count(G.I.STONE_SWORD)) g.inventory.add(G.I.STONE_SWORD, 1, true); }
      this.setupNPCs();
      g.parkour[n === 3 ? 'buildBeams' : 'clearBeams']();
      g.audio.startMusic(C.music);
      if (g.mode !== 'replay') g.saves.snapshot(s);
      g.saveNow('chapter');
      g.audio.play('chapter');
      g.ui.chapterCard(n, C.title, C.sub);
      setTimeout(() => this.beginChapter(false), 50);
    }
    beginChapter(resumed) {
      const n = this.ch(), introKey = 'intro' + n;
      const intro = this.intros[n];
      if (intro && !this.flags[introKey]) {
        intro.call(this, () => { this.flags[introKey] = true; this.game.saveNow('cutscene'); this.nextQuest(false); });
      } else this.nextQuest(resumed);
    }
    nextQuest(resumed) {
      const C = CHAPTERS[this.ch()];
      const id = C.quests.find(q => !this.s.completedQuests.includes(q));
      if (id) this.game.quests.start(id, resumed && this.s.activeQuest === id);
      else this.chapterComplete();
    }
    resume() {
      const g = this.game, s = this.s;
      this.applyWorld();
      if (s.storyComplete) { this.enterFreeRoam(true); return; }
      if (s.chapterPending) { this.startChapter(s.chapterPending); return; }
      const C = CHAPTERS[s.currentChapter];
      g.player.setCharacter(s.character || C.char);
      if (s.currentChapter === 5 && s.completedQuests.includes('c5_arena')) g.player.setCharacter('lon');
      const p = s.playerPosition || P(C.spawn[0], C.spawn[1], C.spawn[2]);
      g.player.teleport(p, s.playerYaw || 0);
      g.player.hp = s.hp || 20;
      this.setupNPCs();
      g.parkour[s.currentChapter === 3 ? 'buildBeams' : 'clearBeams']();
      g.audio.startMusic(C.music);
      g.ui.chapterCard(s.currentChapter, C.title, 'Tiếp tục hành trình');
      this.beginChapter(true);
    }
    onQuestComplete() { this.nextQuest(false); }
    chapterComplete() {
      const g = this.game, n = this.ch();
      if (n >= 8) return; // ending handled by c8_deliver
      this.s.chapterPending = n + 1;
      this.s.unlockedChapter = Math.max(this.s.unlockedChapter, n + 1);
      g.saveNow('chapterComplete');
      g.audio.play('win');
      g.ui.chapterComplete(n, CHAPTERS[n].title, CHAPTERS[n + 1].title, () => this.startChapter(n + 1));
    }
    enterFreeRoam(resumed) {
      const g = this.game, s = this.s;
      s.storyComplete = true; s.activeQuest = null;
      this.applyWorld();
      g.player.setCharacter('don');
      if (!resumed || !s.playerPosition) g.player.teleport(P(26.5, 13, 160.5), 0);
      else g.player.teleport(s.playerPosition, s.playerYaw || 0);
      this.setupNPCs(); g.parkour.clearBeams(); g.ui.updateQuest();
      g.audio.startMusic('village');
      g.saveNow('freeRoam');
      g.ui.questBanner('Khám phá tự do', 'Mọi cổng đã mở — thế giới là của bạn!', true);
    }

    // ================================================================ TALK ROUTING
    say(lines, after) { this.game.dialogue.start(lines, after); }
    talk(id) {
      const g = this.game, q = this.s.activeQuest, inv = g.inventory, done = x => this.s.completedQuests.includes(x);
      const D = (s, t, extra) => Object.assign({ s, t }, extra || {});
      const notifyAfter = key => () => g.quests.notify(key);
      if (this.s.storyComplete || g.mode === 'sandbox') return this.say(this.freeLines(id));
      switch (id) {
        case 'lon':
          if (q === 'c1_talk_lon') return this.say([
            D('lon', 'Dôn! Cậu dậy muộn thế? Tớ đợi cậu từ lúc mặt trời còn là hình vuông đấy.'),
            D('don', 'Mặt trời lúc nào chẳng vuông, Lôn.'),
            D('lon', 'Thế mới nói! Hôm nay làng mình có việc: mái nhà Bác Ba bị thủng 4 lỗ sau trận mưa khối hôm qua.'),
            D('lon', 'Cậu là thợ xây giỏi nhất làng. Đi gặp Bác Ba đi, tớ sẽ... ừm... cổ vũ tinh thần!'),
            D('don', 'Lần nào cậu cũng "cổ vũ tinh thần".'),
            D('lon', 'Chiến binh phải giữ sức chứ! Xong việc thì gặp tớ ở cổng làng phía đông nhé.')
          ], notifyAfter('talk:lon'));
          if (q === 'c1_gate') return this.say([D('lon', 'Ra cổng làng phía đông đi, tớ đợi ở đó!')]);
          if (this.ch() === 1) return this.say([D('lon', ['Tớ đang luyện kiếm... bằng cách nhìn người khác làm việc.', 'Bác Ba ở căn nhà mái phẳng phía tây bắc đó.', 'Nhớ chặt gỗ, chế ván rồi vá mái nhé!'][Math.floor(Math.random() * 3)])]);
          if (this.ch() === 2 && this.flags.captured) return this.say([D('lon', 'Song sắt này cứng thật... Tớ thử cắn rồi. Đau răng.'), D('lon', 'Nói chuyện với Nhôn đi, cái gã đeo kính trắng đứng ngoài kia ấy.')]);
          if (this.ch() === 2) return this.say([D('lon', 'Khu rừng này yên tĩnh quá... yên tĩnh kiểu đáng ngờ ấy.')]);
          if (this.ch() === 3) return this.say([D('lon', 'Cố lên Dôn! Tớ ở đây cổ vũ... và trông cái ổ rơm này.')]);
          if (this.ch() === 4) return this.say([D('lon', 'Tớ tới đây bằng đường tắt. Đừng hỏi. Giải đố đi, tớ dở toán lắm.')]);
          if (q === 'c6_report') return this.say([
            D('don', 'Lôn! Lôn! Cậu xem này!'),
            D('lon', 'Tớ vừa hạ gục hai tên phản diện, cậu tính khoe gì... Ơ... VÀNG?!'),
            D('don', 'Cả một mỏ vàng ngay dưới đấu trường! Tớ đào được ' + this.s.goldCollected + ' cục.'),
            D('lon', 'Trong lúc tớ đổ mồ hôi chiến đấu thì cậu đi... đào vàng. Tình bạn của chúng ta thật cân bằng.'),
            D('lon', 'Thôi được, tớ tha thứ. Nhưng cậu khao tớ một bữa.')
          ], notifyAfter('talk:lon'));
          if (this.ch() === 6) return this.say([D('lon', 'Tớ thắng rồi! Cậu đi đâu đấy? Ăn mừng với tớ đi chứ!')]);
          if (this.ch() === 7) return this.say([D('lon', 'Ông Mỹ kia nói gì thế? Tớ nghe chữ "nông dân" mà buồn cười quá.')]);
          return this.say([D('lon', 'Bạn thân là phải có mặt lúc cần thiết. Và lúc ăn.')]);
        case 'ba':
          if (q === 'c1_talk_ba') return this.say([
            D('ba', 'Ôi Dôn đấy à! Mái nhà bác bị thủng 4 lỗ, mưa khối rơi thẳng vào nồi canh.'),
            D('don', 'Để cháu lo, bác Ba!'),
            D('ba', 'Cháu chặt giúp bác 4 khúc gỗ ở mấy cây quanh làng, rồi mở túi đồ [I] chế ván gỗ nhé.'),
            D('ba', 'Giữ chuột trái (hoặc giữ E) vào thân cây để chặt. Có ván rồi thì nhìn vào chỗ thủng phát sáng và nhấn chuột phải (hoặc Q) để đặt.')
          ], notifyAfter('talk:ba'));
          if (q === 'c1_wood') return this.say([D('ba', 'Giữ chuột trái vào thân cây (khối gỗ khúc) để chặt nhé. Cần 4 khúc.')]);
          if (q === 'c1_craft') return this.say([D('ba', 'Nhấn I để mở túi đồ, bấm "Ván gỗ ×4" trong bảng chế tạo.')]);
          if (q === 'c1_roof') return this.say([D('ba', 'Chọn ván gỗ trên hotbar, nhắm vào 4 ô vàng trên mái và nhấn chuột phải.')]);
          if (q === 'c1_report') return this.say([
            D('ba', 'Mái nhà lành lặn như mới! Nồi canh của bác được cứu rồi!'),
            D('ba', 'Đây, bác cho cháu 2 ổ bánh mì và cây kiếm gỗ cũ của bác. Đi đâu cũng phải cẩn thận nhé.'),
            D('don', 'Cảm ơn bác Ba!')
          ], notifyAfter('talk:ba'));
          return this.say([D('ba', 'Cảm ơn cháu đã sửa mái nhà. Giờ bác chỉ lo mưa... cá thôi.')]);
        case 'nam': return this.say([D('nam', ['Ông là thợ rèn. Muốn kiếm đá à? 2 đá cuội + 1 que gỗ là có.', 'Hồi trẻ ông cũng đi phiêu lưu, rồi bị một mũi tên... lạc vào tiệm bánh mì.'][Math.floor(Math.random() * 2)])]);
        case 'tu': return this.say([D('tu', 'Ruộng lúa năm nay tốt lắm. Đừng giẫm lên nhé, cô mới tưới đấy!')]);
        case 'ti': return this.say([D('ti', 'Anh Dôn ơi, con bò kia nhìn em suốt. Em nghĩ nó muốn làm bạn.')]);
        case 'linh1': case 'linh2': return this.say([D(id, 'Hú hú! Bộ lạc chúng tôi chào... ơ, các anh không phải người ở đây!')]);
        case 'nhon':
          if (q === 'c2_nhon') return this.say([
            D('nhon', 'Tỉnh rồi à, hai kẻ lạc đường. Chào mừng tới Bộ Lạc Bí Ẩn. Ta là Nhôn — bậc thầy câu đố.'),
            D('chon', 'Còn tớ là Chôn! Bậc thầy... ừm... thử thách! Và màu tím!'),
            D('don', 'Thả bọn tớ ra! Bọn tớ chỉ đi lạc thôi mà.'),
            D('nhon', 'Muốn tự do? Phải vượt qua ba thử thách của bộ lạc.'),
            D('chon', 'Một: hẻm vực parkour dung nham! Hai: câu đố siêu khó của Nhôn! Ba: đấu kiếm với bọn ta!'),
            D('lon', 'Thử thách ba nghe hợp với tớ đấy. Hai cái đầu để Dôn lo.'),
            D('nhon', 'Cửa sau phòng giam sẽ mở dẫn ra hẻm vực. Rơi xuống thì... bọn ta sẽ kéo cậu lên checkpoint. Bọn ta tốt bụng mà.', { anim: 'think' }),
            D('chon', 'Hehe. Chúc may mắn!', { anim: 'celebrate' })
          ], notifyAfter('talk:nhon'));
          if (q === 'c4_puzzle') {
            if (this.game.puzzle.allCorrect()) return this.say([D('nhon', 'Cậu đã giải hết rồi. Đi đi, trước khi ta đổi ý.')]);
            const c = this.game.puzzle.correctCount();
            return this.say([D('nhon', c ? 'Quay lại rồi à? Tiếp tục câu ' + (c + 1) + ' nào.' : 'Năm câu đố. Trả lời đúng cả năm thì cổng phía tây sẽ mở. Sai thì... bị Chôn cười.', { anim: 'think' })], () => this.game.puzzle.show());
          }
          if (this.ch() === 3) return this.say([D('nhon', 'Chạm đủ 3 checkpoint rồi mới tới cổng đích. Không gian lận.')]);
          if (this.ch() === 4) return this.say([D('nhon', 'Bước vào đền đi.')]);
          if (this.ch() === 6) return this.say([D('nhon', 'Thua Lôn... ta cần một câu đố để quên chuyện này.')]);
          return this.say([D('nhon', 'Hừm.')]);
        case 'chon':
          if (this.ch() === 2) return this.say([D('chon', 'Phao vịt này? Đề phòng lũ thôi. Ở đây không có nước nhưng cẩn thận vẫn hơn!')]);
          if (this.ch() === 3) return this.say([D('chon', 'Bục xanh có sọc trắng sẽ bật cậu lên cao. Khoảng trống lớn thì nhớ giữ Shift chạy rồi mới nhảy!')]);
          if (q === 'c4_puzzle') return this.say([D('chon', 'Gợi ý nhé: câu trả lời hay nằm ngay trước mắt. Như cỏ chẳng hạn. Ối, lỡ miệng.')]);
          if (this.ch() === 6) return this.say([D('chon', 'Tớ không thua. Tớ chỉ... nằm nghỉ chiến thuật.')]);
          return this.say([D('chon', 'Hehehe!')]);
        case 'usrep':
          if (q === 'c7_contract') return this.say([D('usrep', 'Hợp đồng đây. Đọc kỹ từng chữ, kéo xuống cuối, tick ô xác nhận rồi ký tên nhé.')], () => this.game.ui.openContract(() => this.onContractSigned()));
          if (q === 'c7_travel') return this.say([D('usrep', 'Cổng phía nam đã mở. Bộ lạc Hạnh và Phúc đang chờ anh. Chúc mùa màng bội thu!')]);
          return this.say([D('usrep', 'Nước Mỹ cần những nông dân như anh!')]);
        case 'hanh':
          if (q === 'c8_meet' || (!done('c8_meet') && this.ch() === 8)) return this.say([
            D('hanh', 'Chào anh! Anh là người mà chính phủ Mỹ gửi tới phải không? Em là Hạnh.'),
            D('don', 'Đúng rồi. Tôi là Dôn, cựu thợ mỏ, tân nông dân.'),
            D('hanh', 'Ở đây bọn em trồng lúa, nuôi bò, và... chủ yếu là trồng lúa. Anh Phúc sẽ giao đất cho anh.')
          ], notifyAfter('talk:hanh'));
          if (q === 'c8_deliver') {
            if (inv.count(G.I.WHEAT) >= 6) return this.say([
              D('don', 'Hạnh ơi, mẻ lúa đầu tiên của tôi đây!'),
              D('hanh', 'Ôi, lúa đẹp quá! Một, hai... đủ sáu bó. Em cất vào kho nhé.', { fn: null }),
              { fn: () => { inv.remove(G.I.WHEAT, 6); this.s.farmProgress.delivered = true; this.flags.delivered = true; } },
              D('hanh', 'Anh đúng là có năng khiếu. Bộ lạc Hạnh và Phúc chính thức chào đón anh!')
            ], notifyAfter('talk:hanh'));
            if (this.s.farmProgress.harvested >= 6 && inv.count(G.I.WHEAT) < 6) {
              inv.add(G.I.WHEAT, 6 - inv.count(G.I.WHEAT));
              return this.say([D('hanh', 'Ơ, anh làm bánh mì hết rồi à? Thôi em bù cho anh mấy bó, nhưng phải tự giao lại cho em đấy nhé!')]);
            }
            return this.say([D('hanh', 'Em cần 6 bó lúa mì. Anh có ' + inv.count(G.I.WHEAT) + ' bó thôi.')]);
          }
          if (this.ch() === 8) return this.say([D('hanh', ['Lúa cần được cày, gieo, tưới — rồi kiên nhẫn chờ.', 'Lúa chín thì vàng óng, giữ chuột trái để gặt nhé.'][Math.floor(Math.random() * 2)])]);
          return this.say([D('hanh', 'Chào anh!')]);
        case 'phuc':
          if (q === 'c8_meet' || (!done('c8_meet') && this.ch() === 8)) return this.say([
            D('phuc', 'Ê! Người mới! Tôi là Phúc, chuyên gia lúa, bò, và kể chuyện cười.'),
            D('phuc', 'Sao con bò không chơi cờ? Vì nó toàn đi... nước "mooo"! Hahaha!'),
            D('don', '...'),
            D('phuc', 'Thôi được. Khi nào sẵn sàng thì nói chuyện với tôi để nhận đất nhé.')
          ], notifyAfter('talk:phuc'));
          if (q === 'c8_plot') return this.say([
            D('phuc', 'Đây là mảnh ruộng 6 ô có hàng rào ngay cạnh tôi. Từ giờ nó là của anh!'),
            { fn: () => { this.flags.plotGiven = true; if (!inv.count(G.I.HOE)) inv.add(G.I.HOE, 1); if (inv.count(G.I.SEEDS) < 6) inv.add(G.I.SEEDS, 6 - inv.count(G.I.SEEDS)); if (!inv.count(G.I.CAN)) inv.add(G.I.CAN, 1); } },
            D('phuc', 'Tặng anh Cuốc, 6 Hạt giống và Bình tưới. Cầm đúng dụng cụ rồi nhấn chuột phải vào ô đất.'),
            D('phuc', 'Thứ tự: Cày → Gieo → Tưới → Chờ → Gặt. Đừng tưới trước khi gieo nhé, tôi từng tưới... cái xẻng.')
          ], notifyAfter('talk:phuc'));
          if (q === 'c8_plant' && inv.count(G.I.SEEDS) < 6 - this.game.farm.counts().planted) { inv.add(G.I.SEEDS, 6); return this.say([D('phuc', 'Hết hạt à? Đây, thêm 6 hạt. Hạt giống thì tôi nhiều lắm.')]); }
          if (q === 'c8_grow') return this.say([D('phuc', 'Lúa đang lớn! Trong lúc chờ: tại sao ông mặt trời không đi học? Vì ông ấy đã... sáng dạ rồi! Hahaha!')]);
          if (this.ch() === 8) return this.say([D('phuc', 'Cày bằng Cuốc, gieo bằng Hạt giống, tưới bằng Bình tưới. Dễ như ăn bánh mì!')]);
          return this.say([D('phuc', 'Haha!')]);
        default:
          return this.say([D(id, 'Xin chào!')]);
      }
    }
    freeLines(id) {
      const L2 = {
        lon: ['Huyền thoại Dôn & Lôn! Nghe kêu chưa?', 'Tớ vẫn là người thắng Nhôn và Chôn nhé, ghi nhớ đấy.'],
        nhon: ['Câu đố mới: cái gì càng đào càng to? — Cái hố. Hừm.'], chon: ['Muốn đấu lại không? Đùa thôi, tớ còn đau.'],
        hanh: ['Ruộng của anh vẫn ở đây, cứ trồng thêm nhé!'], phuc: ['Tôi lại có chuyện cười mới... thôi để lần sau.'],
        usrep: ['Hợp đồng vẫn còn hiệu lực. Không có điều khoản nào về kỳ nghỉ cả.']
      };
      const arr = L2[id] || ['Chào anh hùng!'];
      return [{ s: id, t: arr[Math.floor(Math.random() * arr.length)] }];
    }
    onContractSigned() {
      const g = this.game;
      this.flags.contractSigned = true;
      if (!g.inventory.count(G.I.CONTRACT)) g.inventory.add(G.I.CONTRACT, 1);
      this.openGate('farmOpen');
      g.quests.notify('contract:signed');
    }

    // ================================================================ QUESTS
    registerQuests() {
      const Q = def => this.game.quests.register(def);
      const g = this.game;
      const zone = box => () => G.inBox(g.player.pos, box);
      // ---------- Chapter 1
      Q({ id: 'c1_talk_lon', ch: 1, title: 'Nói chuyện với Lôn', desc: 'Lôn đang đợi bạn ở quảng trường làng. Đến gần và nhấn E.', key: 'talk:lon' });
      Q({ id: 'c1_talk_ba', ch: 1, title: 'Gặp Bác Ba', desc: 'Bác Ba đứng trước căn nhà mái phẳng ở phía tây bắc làng.', key: 'talk:ba', onStart: () => g.ui.waypoint(P(18.5, 14, 23.5)) });
      Q({ id: 'c1_wood', ch: 1, title: 'Chặt 4 khúc gỗ', desc: 'Giữ chuột trái (hoặc giữ E) vào thân cây để chặt gỗ.', key: 'break:log', goal: 4, onStart: () => g.ui.waypoint(null) });
      Q({ id: 'c1_craft', ch: 1, title: 'Chế tạo ván gỗ', desc: 'Nhấn I mở túi đồ, chọn công thức "Ván gỗ ×4".', key: 'craft:planks' });
      Q({ id: 'c1_roof', ch: 1, title: 'Vá mái nhà Bác Ba', desc: 'Đặt ván gỗ vào 4 ô vàng phát sáng trên mái nhà (chuột phải / Q).', goal: 4,
        onStart: () => { g.blocks.setGhosts(L.village.roofSlots, G.B.PLANKS); g.ui.waypoint(P(17, 17, 17)); },
        check: () => L.village.roofSlots.filter(([x, y, z]) => g.world.get(x, y, z) === G.B.PLANKS).length,
        onComplete: () => { g.blocks.clearGhosts(); g.ui.waypoint(null); } });
      Q({ id: 'c1_report', ch: 1, title: 'Báo lại với Bác Ba', desc: 'Mái nhà đã lành! Quay lại nói chuyện với Bác Ba.', key: 'talk:ba', reward: [[G.I.BREAD, 2], [G.I.WOOD_SWORD, 1]] });
      Q({ id: 'c1_gate', ch: 1, title: 'Gặp Lôn ở cổng làng', desc: 'Lôn đợi ở cổng làng phía đông.', check: zone(L.village.gateZone),
        onStart: () => { g.npcs.place('lon', P(52.5, 13, 32.5), -Math.PI / 2); g.ui.waypoint(P(52.5, 15, 32.5)); },
        onComplete: (gg, done) => { g.ui.waypoint(null); this.say([
          { s: 'lon', t: 'Xong rồi à? Tớ nghe Bác Ba hát vang cả làng.' },
          { s: 'don', t: 'Mái nhà sửa xong. Giờ mình làm gì?' },
          { s: 'lon', t: 'Phiêu lưu! Bên kia đường hầm là khu rừng chưa ai dám vào. Đi thôi, bạn thân!' },
          { s: 'don', t: 'Nghe có vẻ là ý tưởng tệ... Đi nào!' }
        ], done); return 'async'; } });
      // ---------- Chapter 2
      Q({ id: 'c2_forest', ch: 2, title: 'Vào khu rừng phía đông', desc: 'Đi qua đường hầm cùng Lôn, tiến vào khu rừng.', check: zone(L.tribe.captureZone),
        onStart: () => g.ui.waypoint(P(76, 15, 32.5)), onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'c2_nhon', ch: 2, title: 'Nói chuyện với Nhôn qua song sắt', desc: 'Bạn bị bắt! Đứng sát song sắt và nói chuyện với Nhôn.', key: 'talk:nhon',
        onStart: (gg, resumed) => { if (!this.flags.captured) this.captureCutscene(); } });
      // ---------- Chapter 3
      Q({ id: 'c3_checkpoints', ch: 3, title: 'Vượt hẻm vực: chạm 3 checkpoint', desc: 'Nhảy qua các khối đá. Rơi xuống sẽ quay về checkpoint gần nhất. Shift = chạy, Space = nhảy.', goal: 3,
        check: () => this.s.parkourCheckpoints.length, onStart: () => g.ui.waypoint(null) });
      Q({ id: 'c3_finish', ch: 3, title: 'Chạm cổng đích tím', desc: 'Đi xuống bục cuối và bước qua cổng đích.', key: 'parkour:finish',
        onStart: () => g.ui.waypoint(P(70.5, 15, 120)),
        onComplete: (gg, done) => { g.ui.waypoint(null); this.openGate('parkourDone'); this.say([
          { s: 'chon', t: 'Cái gì?! Cậu qua được hẻm vực của tớ?' },
          { s: 'nhon', t: 'Đừng mừng vội. Đền Câu Đố ở ngay qua đường hầm phía tây. Ta đợi cậu ở đó.' }
        ], done); return 'async'; } });
      // ---------- Chapter 4
      Q({ id: 'c4_enter', ch: 4, title: 'Bước vào Đền Câu Đố', desc: 'Đi qua đường hầm vào ngôi đền đá.', check: zone([46, 12, 111, 56, 18, 121]), onStart: () => g.ui.waypoint(P(52, 15, 117)) });
      Q({ id: 'c4_puzzle', ch: 4, title: 'Trả lời đúng 5 câu đố', desc: 'Nói chuyện với Nhôn để bắt đầu. Sai thì được thử lại.', goal: 5,
        check: () => g.puzzle.correctCount(), onStart: () => g.ui.waypoint(null),
        onComplete: (gg, done) => { this.openGate('puzzleDone'); this.say([
          { s: 'nhon', t: 'Năm trên năm... Không thể nào. Câu hỏi của ta là khó nhất bộ lạc!' },
          { s: 'chon', t: 'Nhôn ơi, câu "1 + 1" thì không khó lắm đâu...' },
          { s: 'nhon', t: 'IM ĐI CHÔN. Cổng phía tây đã mở. Hẹn gặp ở ĐẤU TRƯỜNG!' },
          { s: 'lon', t: 'Cuối cùng cũng tới phần của tớ!' }
        ], done); return 'async'; } });
      // ---------- Chapter 5
      Q({ id: 'c5_arena', ch: 5, title: 'Đến đấu trường', desc: 'Đi theo con đường lát đất về phía bắc tới cổng đông của đấu trường.', check: zone(L.arena.entryZone),
        onStart: () => g.ui.waypoint(P(40, 15, 92.5)),
        onComplete: (gg, done) => { g.ui.waypoint(null); this.arenaIntro(done); return 'async'; } });
      Q({ id: 'c5_fight', ch: 5, title: 'Lôn đánh bại Nhôn và Chôn', desc: 'Chuột trái: chém · F: né · Shift: chạy. Lôn phải tự hạ gục cả hai!', key: 'combat:win',
        onStart: () => { g.player.setCharacter('lon'); if (!g.npcs.get('don')) this.addMain('don', [L.arena.center.x - 7, 13, L.arena.center.z + 2], Math.PI / 2, { mode: 'static', talkable: false }); g.combat.start(); },
        onComplete: (gg, done) => { this.victoryCutscene(done); return 'async'; } });
      // ---------- Chapter 6
      Q({ id: 'c6_find', ch: 6, title: 'Tìm lối vào bí mật', desc: 'Có một căn chòi đá ở góc tây nam đấu trường. Bên trong có cầu thang xuống lòng đất.', check: zone(L.arena.mineEntryZone),
        onStart: () => g.ui.waypoint(P(9.5, 15, 111)), onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'c6_discover', ch: 6, title: 'Khám phá hang động', desc: 'Đi sâu vào hang theo ánh đuốc.', check: () => G.inBox(g.player.pos, L.arena.goldZone) && this.nearOre(6),
        onComplete: (gg, done) => { this.say([
          { s: 'don', t: 'Cái gì lấp lánh thế kia...?' },
          { s: 'don', t: 'VÀNG! Cả một mạch quặng vàng!' },
          { s: 'don', t: 'Bình tĩnh nào Dôn. Thợ mỏ chuyên nghiệp thì... ĐÀO THÔI!' }
        ], done); return 'async'; } });
      Q({ id: 'c6_mine', ch: 6, title: 'Đào 10 quặng vàng', desc: 'Giữ chuột trái vào quặng vàng phát sáng.', goal: 10, check: () => this.s.goldCollected });
      Q({ id: 'c6_report', ch: 6, title: 'Báo cho Lôn', desc: 'Lôn đang đợi ở ngoài căn chòi đá.', key: 'talk:lon',
        onStart: () => { const n = g.npcs.get('lon'); if (n) { g.npcs.place('lon', P(23.5, 13, 112.0), Math.PI); n.char.setAnim('idle'); n.baseAnim = 'idle'; } g.ui.waypoint(P(23.5, 15, 112.0)); },
        onComplete: () => g.ui.waypoint(null) });
      // ---------- Chapter 7
      Q({ id: 'c7_contract', ch: 7, title: 'Đọc và ký hợp đồng', desc: 'Nói chuyện với Đại diện Mỹ để xem hợp đồng.', key: 'contract:signed' });
      Q({ id: 'c7_travel', ch: 7, title: 'Đến bộ lạc Hạnh và Phúc', desc: 'Cổng phía nam (cuối con đường đất) đã mở.', check: zone(L.farm.entryZone),
        onStart: () => g.ui.waypoint(P(24.5, 15, 134)), onComplete: () => g.ui.waypoint(null) });
      // ---------- Chapter 8
      Q({ id: 'c8_meet', ch: 8, title: 'Làm quen với Hạnh và Phúc', desc: 'Nói chuyện với cả Hạnh và Phúc.', key: ['talk:hanh', 'talk:phuc'], unique: true, goal: 2 });
      Q({ id: 'c8_plot', ch: 8, title: 'Nhận mảnh đất từ Phúc', desc: 'Nói chuyện với Phúc để nhận ruộng và dụng cụ.', key: 'talk:phuc' });
      const fc = k => () => g.farm.counts()[k];
      Q({ id: 'c8_till', ch: 8, title: 'Cày 6 ô đất', desc: 'Cầm Cuốc, nhắm vào ô đất trong hàng rào, nhấn chuột phải.', goal: 6, check: fc('tilled'), onStart: () => g.ui.waypoint(P(28.5, 14.5, 150.5)) });
      Q({ id: 'c8_plant', ch: 8, title: 'Gieo hạt', desc: 'Cầm Hạt giống, chuột phải vào đất đã cày.', goal: 6, check: fc('planted') });
      Q({ id: 'c8_water', ch: 8, title: 'Tưới nước', desc: 'Cầm Bình tưới, chuột phải vào từng cây non.', goal: 6, check: fc('watered') });
      Q({ id: 'c8_grow', ch: 8, title: 'Chờ lúa chín (~40 giây)', desc: 'Lúa lớn dần theo thời gian thật. Đi dạo, trò chuyện với Phúc hoặc ngắm bò.', goal: 6, check: fc('ripe') });
      Q({ id: 'c8_harvest', ch: 8, title: 'Thu hoạch 6 cây lúa', desc: 'Giữ chuột trái vào cây lúa vàng để gặt.', goal: 6, check: fc('harvested'), onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'c8_deliver', ch: 8, title: 'Bàn giao 6 lúa mì cho Hạnh', desc: 'Hạnh đợi ở nhà kho phía nam.', key: 'talk:hanh',
        onStart: () => { g.npcs.place('hanh', L.farm.warehouse, Math.PI); g.ui.waypoint(P(L.farm.warehouse.x, 15, L.farm.warehouse.z)); },
        onComplete: (gg, done) => { g.ui.waypoint(null); this.endingCutscene(done); return 'async'; } });

      // event bridges
      g.events.on('blockBroken', e => {
        if (e.id === G.B.LOG) g.quests.notify('break:log');
        if (e.id === G.B.GOLD_ORE && g.mode !== 'sandbox') {
          const i = g.world.idx(e.x, e.y, e.z);
          if (!this.s.goldOres.includes(i)) { this.s.goldOres.push(i); this.s.goldCollected++; }
          g.audio.play('gold'); g.particles.burst(e.x + 0.5, e.y + 0.5, e.z + 0.5, '#ffd84a', 24, { glow: true, speed: 4, up: 2 });
          g.ui.hint('Vàng: ' + this.s.goldCollected + (this.ch() === 6 && !this.s.completedQuests.includes('c6_mine') ? '/10' : ''));
          g.saveNow('gold');
        }
      });
      g.events.on('crafted', e => g.quests.notify('craft:' + e.id));
      g.events.on('parkourFinish', () => { if (this.s.activeQuest === 'c3_finish' || this.s.activeQuest === 'c3_checkpoints') g.quests.notify('parkour:finish'); });
      g.events.on('combatEnd', res => {
        if (res === 'win') { this.s.combatResult = 'lonVictory'; g.saveNow('combat'); g.quests.notify('combat:win'); }
        else {
          this.s.combatAttempts = (this.s.combatAttempts || 0) + 1;
          if (this.s.combatResult !== 'lonVictory') this.s.combatResult = 'lonDefeated';
          g.saveNow('combat'); g.audio.play('lose');
          g.ui.combatLost(() => { g.combat.start(); });
        }
      });
    }
    nearOre(r) { const p = this.game.player.pos; return L.ores.some(o => Math.abs(o[0] - p.x) < r && Math.abs(o[2] - p.z) < r && Math.abs(o[1] - p.y) < 5); }

    // ================================================================ CUTSCENES
    get intros() {
      return {
        1: done => this.game.cutscene.play([
          { cam: { pos: [60, 34, 64], look: [30, 12, 28] } },
          { fade: 'in', dur: 0.8 },
          { cam: { pos: [44, 24, 50], look: [30, 13, 28] }, dur: 4 },
          { say: [{ s: 'narrator', t: 'Ở Làng Khởi Đầu, nơi mặt trời vuông và mây cũng vuông, có hai người bạn thân...' }] },
          { cam: { pos: [35.6, 15.1, 27.2], look: [32.5, 14.3, 30.8] }, dur: 2.2 },
          { anim: ['lon', 'talk'] },
          { say: [
            { s: 'narrator', t: 'Dôn — thợ xây kiêm thợ mỏ, tò mò với mọi khối vuông trên đời.' },
            { s: 'narrator', t: 'Và Lôn — "chiến binh" tự phong, hài hước số một làng.' },
            { s: 'lon', t: 'Bọn tớ là bạn từ hồi còn là... hai khối đất.' },
            { s: 'don', t: 'Lôn, cậu nói chuyện với ai thế?' },
            { s: 'lon', t: 'Với người chơi! Hì. Thôi, có chuyện quan trọng đây — lại đây nói chuyện với tớ.' }
          ] },
          { anim: ['lon', 'idle'] }
        ], done),
        2: done => this.say([
          { s: 'lon', t: 'Cổng làng mở rồi! Đi theo đường hầm về phía đông nào. Tớ đi ngay sau cậu.' },
          { s: 'don', t: 'Sao lúc nào cậu cũng đi SAU tớ?' },
          { s: 'lon', t: 'Chiến binh bọc hậu! Chiến thuật cả đấy.' }
        ], done),
        3: done => this.say([
          { s: 'chon', t: 'Cửa sau đã mở! Chào mừng đến Hẻm Vực Dung Nham!' },
          { s: 'chon', t: 'Có 3 checkpoint xanh. Chạm đủ cả 3 rồi mới được vào cổng đích tím nhé.' },
          { s: 'lon', t: 'Dôn, tớ ở lại giữ... đống rơm này. Cố lên!' }
        ], done),
        4: done => this.say([
          { s: 'don', t: 'Đường hầm này dẫn tới một ngôi đền đá. Nhôn và Chôn chắc đang đợi.' }
        ], done),
        5: done => this.say([
          { s: 'lon', t: 'Đấu trường ở phía bắc! Dôn, cậu nhớ cổ vũ tớ to vào nhé.' },
          { s: 'don', t: 'Tớ sẽ cổ vũ "tinh thần". Học từ cậu đấy.' }
        ], done),
        6: done => this.say([
          { s: 'narrator', t: 'Trong khi cả đấu trường còn hò reo tên Lôn...' },
          { s: 'don', t: 'Hừm, căn chòi đá ở góc tây nam kia... cửa vừa bật mở. Có tiếng gió từ dưới lòng đất.' },
          { s: 'don', t: 'Thợ mỏ chuyên nghiệp không bỏ qua một cái lỗ đáng ngờ nào!' }
        ], done),
        7: done => this.usRepCutscene(done)
      };
    }
    captureCutscene() {
      const g = this.game, T = L.tribe, cl = T.clearing;
      g.npcs.get('nhon').visible = true; g.npcs.get('chon').visible = true;
      const lon = g.npcs.get('lon'); lon.mode = 'idle';
      const finish = () => {
        this.flags.captured = true;
        g.player.teleport(T.cell, Math.PI);
        g.npcs.place('lon', T.cellLon, Math.PI);
        g.npcs.place('nhon', T.nhonOutside, 0); g.npcs.place('chon', T.chonOutside, 0);
        for (const id of ['nhon', 'chon']) { const n = g.npcs.get(id); n.mode = 'idle'; n.char.setAnim('idle'); n.baseAnim = 'idle'; }
        g.saveNow('captured');
        g.ui.questBanner('Bị bắt!', 'Nói chuyện với Nhôn qua song sắt', false);
      };
      g.cutscene.play([
        { place: ['player', [cl.x, 13, cl.z], Math.PI / 2] },
        { place: ['lon', [cl.x - 1.6, 13, cl.z + 1.2], Math.PI / 2] },
        { place: ['nhon', [92.5, 13, 27.5], -Math.PI / 2] }, { place: ['chon', [92.5, 13, 37.5], -Math.PI / 2] },
        { cam: { pos: [cl.x - 3, 15.5, cl.z - 4], look: [cl.x + 2, 14, cl.z] } },
        { say: [{ s: 'lon', t: 'Dôn... cậu có nghe thấy tiếng lá xào xạc không?' }, { s: 'don', t: 'Chắc là gió thôi.' }] },
        { move: ['nhon', 85.5, 31, 4] }, { move: ['chon', 85.5, 34.5, 4] },
        { cam: { pos: [cl.x + 0.5, 15.2, cl.z - 3.5], look: [86, 14, 33] }, dur: 1.4 },
        { say: [
          { s: 'nhon', t: 'Không phải gió. Là NHÔN!', anim: 'think' },
          { s: 'chon', t: 'Và CHÔN! Bộ đôi bất bại của Bộ Lạc Bí Ẩn!', anim: 'celebrate' },
          { s: 'lon', t: 'Bất bại? Tớ chưa đánh với các cậu mà.' },
          { s: 'chon', t: 'Thì... vì chưa ai đánh nên vẫn bất bại! Logic hoàn hảo!' },
          { s: 'nhon', t: 'Hai kẻ lạ mặt xâm nhập lãnh thổ. Theo luật bộ lạc: BẮT LẠI!' },
          { s: 'don', t: 'Khoan, bọn tớ có thể giải thích—' }
        ] },
        { trigger: ['lon', 'hit'] }, { sound: 'hit' },
        { fade: 'out', dur: 0.8 }, { wait: 0.9 },
        { title: 'Một lúc sau...', dur: 1.6 },
        { place: ['player', [T.cell.x, 13, T.cell.z], Math.PI] },
        { place: ['lon', [T.cellLon.x, 13, T.cellLon.z], Math.PI] },
        { place: ['nhon', [T.nhonOutside.x, 13, T.nhonOutside.z], 0] }, { place: ['chon', [T.chonOutside.x, 13, T.chonOutside.z], 0] },
        { cam: { pos: [108.5, 16, 52.5], look: [108.5, 14, 47] } },
        { fade: 'in', dur: 0.8 }, { wait: 0.6 },
        { say: [
          { s: 'lon', t: 'Ui da... Dôn, cậu ổn chứ? Chúng ta đang ở trong... một cái lồng.' },
          { s: 'chon', t: 'Phòng giam hạng sang! Có cả rơm và đuốc miễn phí!', anim: 'celebrate' }
        ] },
        { anim: ['chon', 'idle'] }
      ], finish);
    }
    arenaIntro(done) {
      const g = this.game, c = L.arena.center;
      const lon = g.npcs.get('lon');
      g.cutscene.play([
        { place: ['player', [c.x - 7, 13, c.z + 2], Math.PI / 2] },
        { place: ['lon', [c.x - 6, 13, c.z - 1], Math.PI / 2] },
        { cam: { pos: [c.x, 26, c.z + 22], look: [c.x, 13, c.z] } },
        { cam: { pos: [c.x - 2, 19, c.z + 14], look: [c.x, 13.5, c.z] }, dur: 3 },
        { say: [
          { s: 'narrator', t: 'Khán đài chật kín. Cả bộ lạc đến xem trận đấu thế kỷ!' },
          { s: 'nhon', t: 'Thử thách cuối cùng: ĐẠI CHIẾN! Thắng thì tự do. Thua thì... ở lại làm ruộng cho bọn ta.' },
          { s: 'chon', t: 'Bọn ta là 2. Các cậu là 2. Công bằng chưa?', anim: 'celebrate' },
          { s: 'don', t: 'Lôn, tớ đánh nhau dở lắm...' },
          { s: 'lon', t: 'Để tớ! Cậu cứ đứng sau phụ tớ vài nhát. Hai tên này là của tớ.', anim: 'celebrate' },
          { s: 'narrator', t: 'Bạn điều khiển LÔN. Chuột trái: chém · F: né (tốn thể lực) · Shift: chạy.' }
        ] },
        { anim: ['chon', 'idle'] }, { anim: ['lon', 'idle'] }
      ], () => {
        // switch control: player becomes Lôn, Dôn becomes an ally NPC
        const pos = lon ? lon.pos.clone() : new THREE.Vector3(c.x - 6, 13, c.z);
        g.npcs.remove('lon');
        this.addMain('don', [g.player.pos.x, 13, g.player.pos.z], Math.PI / 2, { mode: 'static', talkable: false });
        g.player.setCharacter('lon'); g.player.teleport(pos, Math.PI / 2);
        this.s.character = 'lon';
        done();
      });
    }
    victoryCutscene(done) {
      const g = this.game, c = L.arena.center;
      g.player.char.setAnim('celebrate');
      g.cutscene.play([
        { place: ['nhon', [c.x + 3, 13, c.z - 2], -Math.PI / 2] }, { place: ['chon', [c.x + 3, 13, c.z + 2], -Math.PI / 2] },
        { place: ['player', [c.x - 1, 13, c.z], Math.PI / 2] },
        { place: ['don', [c.x - 2.5, 13, c.z + 2.5], Math.PI / 2] },
        { anim: ['nhon', 'sad'] }, { anim: ['chon', 'sad'] }, { anim: ['player', 'celebrate'] }, { anim: ['don', 'cheer'] },
        { cam: { pos: [c.x + 8, 16, c.z + 6], look: [c.x, 14, c.z] } },
        { cam: { pos: [c.x + 5, 14.8, c.z + 1], look: [c.x - 1, 14.2, c.z] }, dur: 2.5 },
        { title: 'LÔN CHIẾN THẮNG!', dur: 0.1 },
        { say: [
          { s: 'lon', t: 'HA! Chiến binh số một Làng Khởi Đầu!' },
          { s: 'chon', t: 'Tớ... tớ chỉ trượt chân thôi. Do phao vịt nó trơn.' },
          { s: 'nhon', t: 'Câu đố: ai vừa thua một cách nhục nhã? ...Đừng trả lời.' },
          { s: 'lon', t: 'Dôn! Thấy tớ chưa? Ơ... Dôn đâu rồi?' }
        ] },
        { cam: { pos: [c.x - 4, 18, c.z + 10], look: [9, 13, 112] }, dur: 2.5 },
        { say: [{ s: 'narrator', t: 'Trong lúc mọi người ăn mừng chiến thắng của Lôn, Dôn đã lặng lẽ biến mất về phía một căn chòi đá...' }] }
      ], () => { this.s.character = 'don'; done(); });
    }
    usRepCutscene(done) {
      const g = this.game;
      g.npcs.place('usrep', P(24.5, 13, 121.5), Math.PI);
      g.cutscene.play([
        { place: ['player', [23.0, 13, 113.5], 0] },
        { place: ['lon', [21.5, 13, 113.0], 0] },
        { cam: { pos: [19.5, 16.2, 110.5], look: [24, 14, 118] } },
        { move: ['usrep', 24.0, 116.5, 2.2] },
        { cam: { pos: [20.3, 15.2, 111.2], look: [23.6, 14.2, 115.5] }, dur: 3.6 },
        { face: ['usrep', Math.PI] },
        { say: [
          { s: 'usrep', t: 'Xin chào! Tôi là đại diện của chính phủ Mỹ. Chúng tôi đã nghe về mỏ vàng của anh!' },
          { s: 'don', t: 'Thế các ông muốn mua vàng à?' },
          { s: 'usrep', t: 'Không! Chúng tôi muốn thuê anh làm nông dân!' },
          { s: 'don', t: 'Ủa?' },
          { s: 'lon', t: 'Ủa?!' },
          { s: 'usrep', t: 'Anh sẽ được chuyển đến một bộ lạc mới có tên Hạnh và Phúc.' },
          { s: 'don', t: 'Tôi vừa tìm ra mỏ vàng, và phần thưởng là... đi trồng lúa?' },
          { s: 'usrep', t: 'Chính xác! Người đào vàng giỏi thì chắc chắn đào đất cũng giỏi. Logic kinh tế cơ bản.' },
          { s: 'lon', t: 'Logic này giống logic của Chôn ghê.' },
          { s: 'usrep', t: 'Hợp đồng đây. Hãy nói chuyện với tôi để đọc và ký.' }
        ] }
      ], done);
    }
    endingCutscene(done) {
      const g = this.game, w = L.farm.warehouse;
      if (!g.npcs.get('lon')) this.addMain('lon', [24.5, 13, 136.5], 0);
      const lonEnd = [w.x - 1.8, w.z - 2.5];
      g.cutscene.play([
        { place: ['player', [w.x + 1.2, 13, w.z - 2.5], -Math.PI / 2] },
        { place: ['lon', [24.5, 13, 150.5], 0] },
        { cam: { pos: [w.x + 5, 16, w.z - 9], look: [w.x - 2, 14, w.z - 6] } },
        { move: ['lon', lonEnd[0], lonEnd[1], 3.5] },
        { wait: 3.6 },
        { face: ['lon', Math.PI / 2] }, { face: ['hanh', -Math.PI / 2 - 0.5] },
        { cam: { pos: [w.x - 0.5, 15, w.z - 6.5], look: [w.x - 0.3, 14.3, w.z - 2.5] }, dur: 2 },
        { say: [
          { s: 'lon', t: 'DÔN! Tìm cậu khắp nơi! Ông Mỹ bảo cậu thành nông dân thật à?' },
          { s: 'don', t: 'Lôn! Ừ, tớ vừa giao mẻ lúa đầu tiên đấy.' },
          { s: 'lon', t: 'Từ thợ xây, thành tù nhân, thành vua parkour, thần đồng toán lớp 1, tỷ phú vàng... giờ là nông dân.' },
          { s: 'don', t: 'Còn cậu: từ "cổ vũ tinh thần" thành người hạ gục Nhôn và Chôn.' },
          { s: 'lon', t: 'Chuyến phiêu lưu này điên thật. Nhưng có cậu nên vui.' },
          { s: 'don', t: 'Bạn thân mà. Ở lại đây với tớ không? Phúc có cả kho chuyện cười.' },
          { s: 'phuc', t: 'Tôi nghe thấy rồi nhé! Tại sao hai người bạn thân không bao giờ lạc nhau? Vì họ luôn... đi cùng nhau! Hahaha!' },
          { s: 'hanh', t: 'Chào mừng cả hai anh đến với Bộ lạc Hạnh và Phúc!' }
        ] },
        { anim: ['lon', 'celebrate'] }, { anim: ['player', 'celebrate'] }, { anim: ['hanh', 'cheer'] }, { anim: ['phuc', 'celebrate'] },
        { cam: { pos: [w.x + 4, 22, w.z - 16], look: [w.x - 1, 14, w.z - 4] }, dur: 3 },
        { cam: { pos: [62, 58, 205], look: [28, 12, 158] }, dur: 5 },
        { wait: 0.5 }
      ], () => {
        this.s.storyComplete = true; this.s.activeQuest = null;
        g.saveNow('ending');
        for (const id of ['lon', 'hanh', 'phuc']) { const n = g.npcs.get(id); if (n) { n.char.setAnim('idle'); n.baseAnim = 'idle'; } }
        if (g.player.char) g.player.char.setAnim('idle');
        g.audio.play('win');
        if (done) done();
        g.ui.ending();
      });
    }
  }
  G.StoryManager = StoryManager;
})();
