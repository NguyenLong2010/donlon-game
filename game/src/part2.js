// part2.js — MINECRAFT: DÔN & LÔN — PART II: ĐẢO ĐẦU LÂU
// Part2IslandAdapter (reads anchors of the EXISTING island from G.ISLAND), Part2StoryManager (acts 1–8,
// quests on the shared QuestManager, dialogues on DialogueManager, cutscenes on CutsceneManager),
// party followers, treasure (gold/oil), Washington sequence and ending. Save: state.part2 (see save.js).
'use strict';
(function () {
  const P = (x, y, z) => ({ x, y, z });
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  // ------------------------------------------------------------------ adapter over the existing island
  const Part2IslandAdapter = {
    get I() { return G.ISLAND; },
    anchors() {
      const I = this.I, h = I.hall, e = I.entrance, V = I.V;
      return {
        dock: { x: I.spawn.x, y: I.spawn.y, z: I.spawn.z, yaw: I.spawn.yaw },
        plaza: { x: V.x + 0.5, y: I.VY + 1, z: V.z + 6.5 },
        chief: { x: V.x + 0.5, y: I.VY + 1, z: V.z - 9.5 },
        caveMouth: { x: e.x, y: e.y, z: e.z }, cavePlaza: { x: e.x, y: e.y, z: e.z + 6 },
        hall: { x: h.x, y: h.y, z: h.z }, hallEntry: { x: h.x + 9.5, y: h.y, z: h.z + 9.5 },
        treasure: { x: I.treasure.x + 0.5, y: h.y, z: I.treasure.z + 0.5 }, treasureBars: { x: I.treasure.x, z: I.treasure.z + 8 },
        lookout: { x: I.lookout.x, y: I.lookout.y, z: I.lookout.z }
      };
    },
    inHall(p) { const h = this.I.hall; return ((p.x - h.x) / (h.rx * 0.8)) ** 2 + ((p.z - h.z) / (h.rz * 0.8)) ** 2 <= 1 && p.y < h.y + 10; },
    // the vault room plus its walls (gold ore sits in the walls 8–9 blocks from the centre); stops before the bars (z+8)
    inVault(p) { const t = this.I.treasure; return Math.hypot(p.x - t.x, p.z - t.z) < 10.5 && p.z < t.z + 8 && p.y < this.I.hall.y + 10; },
    nearCave(p) { const e = this.I.entrance; return Math.abs(p.x - e.x) < 9 && p.z > e.z - 3 && p.z < e.z + 13; },
    nearPlaza(p) { const V = this.I.V; return Math.hypot(p.x - V.x, p.z - V.z) < 9; },
    atLookout(p) { const L = this.I.lookout; return Math.hypot(p.x - L.x, p.z - L.z) < 4.5 && p.y > L.y - 2; },
    // a flat sandy/grass landing spot for the helicopter between the village and the harbour
    heliPad(W) {
      const I = this.I, V = I.V;
      for (let r = 0; r < 14; r++) for (let a = 0; a < 16; a++) {
        const x = Math.round(V.x - 8 + Math.cos(a / 16 * 6.28) * r), z = Math.round(V.z + 24 + Math.sin(a / 16 * 6.28) * r);
        const g = W.groundY(x, z, 40); let ok = g > I.SL + 1;
        for (let dz = -2; dz <= 2 && ok; dz++) for (let dx = -2; dx <= 2 && ok; dx++) { if (W.groundY(x + dx, z + dz, 40) !== g) ok = false; for (let y = g; y < g + 5 && ok; y++) if (W.get(x + dx, y, z + dz)) ok = false; }
        if (ok) return P(x + 0.5, g, z + 0.5);
      }
      return P(V.x + 0.5, I.VY + 1, V.z + 6.5);
    }
  };
  G.Part2IslandAdapter = Part2IslandAdapter;

  const ACTS = {
    1: { title: 'Mười năm sau', sub: 'Bộ lạc Hạnh và Phúc', world: 'main', player: 'lon', quests: ['p2_gear', 'p2_sail'] },
    2: { title: 'Khám phá Đảo Đầu Lâu', sub: 'Hòn đảo bí ẩn giữa biển', world: 'island', player: 'lon', quests: ['p2_villagers', 'p2_find_cave', 'p2_enter_cave'] },
    3: { title: 'Hai kẻ địch trong hang', sub: 'Luffy Đạt và Zoro Sơn', world: 'island', player: 'lon', quests: ['p2_meet_bosses'] },
    4: { title: 'Boss fight', sub: 'Luffy Đạt và Zoro Sơn', world: 'island', player: 'lon', quests: ['p2_fight'] },
    5: { title: 'Món quà của Zoro Sơn', sub: 'Song Hỏa', world: 'island', player: 'lon', quests: ['p2_songhoa'] },
    6: { title: 'Kho báu dưới lòng núi', sub: 'Vàng và dầu mỏ', world: 'island', player: 'don', quests: ['p2_vault', 'p2_gold', 'p2_oil', 'p2_report'] },
    7: { title: 'Washington tiếp quản đảo', sub: 'Đội khảo sát đến', world: 'island', player: 'don', quests: ['p2_radio', 'p2_meet_usa'] },
    8: { title: 'Kết thúc Phần 2', sub: 'Trên mỏm đá cao', world: 'island', player: 'lon', quests: ['p2_lookout'] }
  };
  G.PART2_ACTS = ACTS;
  G.SPEAKERS = Object.assign(G.SPEAKERS || {}, {
    luffy: { name: 'Luffy Đạt', color: '#c07a2a' }, zoro: { name: 'Zoro Sơn', color: '#7f8a96' }, zoro2: { name: 'Zoro Sơn', color: '#8e37bd' },
    v1: { name: 'Dân làng', color: '#2f6f8f' }, v2: { name: 'Dân làng', color: '#c46a3a' }, usa: { name: 'Đại diện Mỹ', color: '#1f2733' }
  });

  class Part2StoryManager {
    constructor(game, base) { this.game = game; this.base = base; this.actors = {}; this.registerQuests(); this.bridges(); }
    get s() { return this.game.state; }
    get p2() { return this.game.state.part2; }
    get flags() { return this.game.state.worldFlags; }
    act() { return this.p2.act; }
    // ---- delegate shared services to the Part 1 story manager
    zoneAt(x, y, z, w) { return this.base.zoneAt(x, y, z, w); }
    isNatural(id) { return this.base.isNatural(id); }
    placedByPlayer(...a) { return this.base.placedByPlayer(...a); }
    repairEdits(e, W, id) { return this.base.repairEdits(e, W, id); }
    villageAnimals() { return this.base.villageAnimals(); }
    talk(id) { return this.base.talk(id); }
    say(lines, after) { this.game.dialogue.start(lines, after); }
    canEdit(action, x, y, z, id) {
      const g = this.game;
      if (g.worldId === 'island' && this.flags.treasureOpen && action === 'dig' && id === G.B.GOLD_ORE && Part2IslandAdapter.inVault({ x, y, z })) return { ok: true };
      if (g.worldId === 'island' && this.p2.act >= 3 && this.p2.act <= 5 && action === 'place' && Part2IslandAdapter.inHall({ x, y, z })) return { ok: false, reason: 'Không xây trong đại sảnh lúc này.' };
      return this.base.canEdit(action, x, y, z, id);
    }
    applyWorld() {
      // treasure bars removed once the treasure is revealed (state derived from flags, applied on every load)
      const W = this.game.worlds.island; if (!W || !this.flags.treasureOpen) return;
      const b = Part2IslandAdapter.anchors().treasureBars, I = G.ISLAND, list = [];
      for (let dx = -4; dx <= 4; dx++) for (let y = I.hall.y; y <= I.hall.y + 5; y++) if (W.get(b.x + dx, y, b.z) === G.B.GATE) list.push([b.x + dx, y, b.z, 0]);
      if (list.length) W.setMany(list, false);
    }

    // ================================================================ party & NPCs
    partyIds() { return this.p2.act >= 6 && this.p2.act <= 7 ? ['lon', 'nhon', 'chon2'] : ['don', 'nhon', 'chon2']; }
    gearUp(c, id) {
      if (!this.p2.diamondGear) return;
      c.setArmor('diamond');
      if (id === 'don' || id === 'chon2') c.setWeapon(G.I.BOW);
      else { c.setWeapon(G.I.DIAMOND_SWORD); c.setShield('diamond'); }
    }
    addParty() {
      const g = this.game, P0 = g.player.pos, offs = [[-2.2, 1.5], [2.2, 1.6], [0, 2.8]];
      this.partyIds().forEach((id, i) => {
        const c = new G.Character(id, { name: G.CHAR_SPECS[id].name }); this.gearUp(c, id);
        const n = g.npcs.add(id === 'chon2' ? 'chon' : id, c, P(P0.x + offs[i][0], P0.y, P0.z + offs[i][1]), { mode: 'follow', onTalk: () => this.talk2(id) });
        n.followTarget = g.player.pos; n.followOffset = { x: offs[i][0], z: offs[i][1] };
      });
    }
    setupNPCs() {
      const g = this.game;
      g.npcs.clear(); g.animals.clear(); this.clearActors();
      if (g.worldId === 'island') {
        this.base.setupIslandNPCs();
        // villagers keep their own talk routing for Part 2 (warnings about the cave)
        for (const n of g.npcs.list) n.onTalk = () => this.talkVillager(n.id);
        if (this.p2.act >= 5) this.bossActors(this.p2.act >= 7 && this.flags.washington ? 'gone' : 'rest');
        if (this.flags.washington) this.surveyTeam();
      } else {
        this.base.farmNPCs();
        for (const id of ['hanh', 'phuc']) { const n = g.npcs.get(id); if (n) n.onTalk = () => this.talkFarm(id); }
      }
      this.addParty();
      this.applyPlayerChar();
    }
    applyPlayerChar() {
      const g = this.game, want = ACTS[this.p2.act].player === 'don' ? 'don' : 'lon';
      g.player.setCharacter(want);
      this.s.character = want;
      g.updatePlayerGear();
    }
    clearActors() { for (const k in this.actors) { const a = this.actors[k]; if (a.rig) a.rig.dispose(); } this.actors = {}; }
    actor(key, rig, pos, yaw) {
      if (this.actors[key]) this.actors[key].rig.dispose();
      const g = this.game; pos = P(pos.x, g.world.groundY(pos.x, pos.z, pos.y + 3), pos.z);
      rig.root.position.set(pos.x, pos.y, pos.z); rig.face(yaw || 0, true); g.scene.add(rig.root);
      this.actors[key] = { rig, pos: V3(pos.x, pos.y, pos.z), goal: null, speed: 2.4 };
      return this.actors[key];
    }
    // Luffy & Zoro outside the fight: resting in the hall after yielding, or gone with Washington
    bossActors(mode) {
      if (mode === 'gone') return;
      const h = G.ISLAND.hall;
      const l = this.actor('luffy', G.createLuffyDat(), P(h.x - 6, h.y, h.z - 4), 0.6); l.rig.kneel = mode === 'rest' && this.p2.act < 6;
      this.actor('zoro', G.createZoroP1({ name: 'Zoro Sơn' }), P(h.x - 2, h.y, h.z - 6), 0.2);
    }
    surveyTeam() {
      const g = this.game, A = Part2IslandAdapter.anchors(), I = G.ISLAND;
      const team = [['usa1', 'Đại diện Mỹ', A.plaza.x + 2, A.plaza.z - 1, true], ['guard1', 'Lính bảo vệ', A.cavePlaza.x - 3, A.cavePlaza.z + 3], ['guard2', 'Lính bảo vệ', A.cavePlaza.x + 3, A.cavePlaza.z + 3], ['surv1', 'Kỹ sư khảo sát', A.plaza.x - 4, A.plaza.z + 1], ['guard3', 'Lính bảo vệ', I.dock.x + 2, I.dock.z - 6]];
      for (const [id, name, x, z, rep] of team) {
        const c = rep ? G.createUSRep({ name }) : G.createVillager(name, id.startsWith('guard') ? '#3b4a35' : '#c9a23a', '#e0b896', { seed: id.length * 31 + id.charCodeAt(4) });
        g.npcs.add(id, c, P(x, 30, z), { mode: 'idle', onTalk: () => this.say([{ s: id, t: id.startsWith('guard') ? 'Khu vực đã được bảo vệ. Người dân an toàn rồi!' : id === 'usa1' ? 'Đội khảo sát đang đo đạc mỏ vàng và dầu mỏ. Cảm ơn các anh!' : 'Trữ lượng vàng ở đây thật đáng kinh ngạc!' }]) });
      }
    }
    updateActors(dt) {
      for (const k in this.actors) {
        const a = this.actors[k], g = this.game;
        let sp = 0;
        if (a.goal) {
          const dx = a.goal.x - a.pos.x, dz = a.goal.z - a.pos.z, d = Math.hypot(dx, dz);
          if (d > 0.2) { const s = Math.min(d, a.speed * dt); a.pos.x += dx / d * s; a.pos.z += dz / d * s; a.rig.face(Math.atan2(dx, dz)); sp = a.speed; } else a.goal = null;
          a.pos.y += (g.world.groundY(a.pos.x, a.pos.z, a.pos.y + 2) - a.pos.y) * Math.min(1, dt * 10);
        }
        a.rig.root.position.copy(a.pos); a.rig.update(dt, sp);
      }
    }

    // ================================================================ flow
    startNew() {
      const g = this.game, s = this.s;
      s.part2.act = 1; s.world = 'main';
      g.inventory.clear();
      this.startAct(1, true);
    }
    startAct(n, fresh) {
      const g = this.game, s = this.s, A = ACTS[n];
      s.part2.act = n; s.activeQuest = null; s.currentPart = 2;
      this.applyWorld();
      if (fresh) {
        // place the player where the act begins (only when the act starts, not on resume)
        if (n === 1) { if (g.worldId !== 'main') g.switchWorld('main'); g.player.teleport(P(26.5, 13, 160.5), 0); }
        if (n === 6) { const t = Part2IslandAdapter.anchors(); g.player.teleport(P(t.hall.x - 4, t.hall.y, t.hall.z - 8), Math.PI); }
      }
      this.setupNPCs();
      g.audio.startMusic(n === 1 ? 'village' : n >= 3 && n <= 4 ? 'tense' : n === 6 ? 'cave' : 'village');
      g.ui.chapterCard('HỒI ' + n, A.title, A.sub);
      g.saveNow('act');
      const intro = this.intros()[n];
      if (intro && !this.flags['p2intro' + n]) intro(() => { this.flags['p2intro' + n] = true; g.saveNow('cutscene'); this.nextQuest(false); });
      else this.nextQuest(!fresh);
    }
    nextQuest(resumed) {
      const A = ACTS[this.act()];
      const id = A.quests.find(q => !this.s.completedQuests.includes(q));
      if (id) this.game.quests.start(id, resumed && this.s.activeQuest === id);
      else if (this.act() < 8) this.startAct(this.act() + 1, true);
    }
    resume() {
      const g = this.game, s = this.s;
      this.applyWorld();
      if (s.part2.ended) { this.setupNPCs(); g.player.teleport(s.playerPosition || G.ISLAND.spawn, s.playerYaw || 0); g.ui.questBanner('Phần 2 đã hoàn thành', 'Khám phá tự do — Song Hỏa: phím R', true); return; }
      this.setupNPCs();
      const pos = s.playerPosition;
      if (pos) g.player.teleport(pos, s.playerYaw || 0);
      g.ui.chapterCard('HỒI ' + this.act(), ACTS[this.act()].title, 'Tiếp tục Phần 2');
      g.audio.startMusic('village');
      this.nextQuest(true);
    }
    onQuestComplete() { this.nextQuest(false); }

    // ================================================================ talk
    talk2(id) {
      const lines = {
        don: ['Mười năm rồi mà tụi mình vẫn đi phiêu lưu như hồi xưa.', 'Cung của tao bắn trúng con ruồi từ năm mươi khối.'],
        nhon: ['Câu đố mới: cái gì cứng hơn kim cương? Đáp án: tình bạn. Hừm.', 'Tao giữ tuyến đầu, mày cứ yên tâm.'],
        chon2: ['Mặt mới của tao thế nào? Đẹp trai hơn hẳn đúng không?', 'Tao bắn cung giỏi lắm rồi nhé, không còn đeo phao vịt nữa.'],
        lon: ['Song Hỏa của tao nóng lắm đấy, đừng đứng gần!', 'Đi thôi, kho báu đang chờ!']
      }[id] || ['...'];
      this.say([{ s: id, t: lines[Math.floor(Math.random() * lines.length)] }]);
    }
    talkFarm(id) {
      const q = this.s.activeQuest, g = this.game;
      if (id === 'hanh' && q === 'p2_gear') return this.say([
        { s: 'hanh', t: 'Mười năm rồi mà bốn anh vẫn ham phiêu lưu ghê! Trang bị kim cương em để sẵn trong kho rồi đây.' },
        { fn: () => this.giveGear() },
        { s: 'phuc', t: 'Thêm cung, mũi tên, giáo, rìu chiến, búa và bom nữa nhé! Nhà mình giờ giàu mà.' },
        { s: 'hanh', t: 'Thuyền đậu ở bến phía đông nam. Đi cẩn thận!' }
      ], () => g.quests.notify('p2:gear'));
      return this.say([{ s: id, t: id === 'hanh' ? 'Bến thuyền ở góc đông nam bộ lạc đó anh.' : 'Mang vàng về khao tôi nhé!' }]);
    }
    talkVillager(id) {
      const q = this.s.activeQuest;
      if (q === 'p2_villagers' && (id === 'dl2' || id === 'dl3')) {
        if (id === 'dl2') return this.say([
          { s: 'dl2', t: 'Các vị mới đến đây sao?' },
          { s: 'don', t: 'Đúng rồi. Chúng tôi muốn khám phá hòn đảo này.' },
          { s: 'dl2', t: 'Đảo nhỏ nhưng yên bình. Có điều... hỏi Cô Sò ở quảng trường về cái hang trên núi ấy.' }
        ], () => this.game.quests.notify('p2:talk:dl2'));
        return this.say([
          { s: 'dl3', t: 'Các vị nên tránh xa hang động trong ngọn núi kia!' },
          { s: 'nhon', t: 'Tại sao?' },
          { s: 'dl3', t: 'Trong đó có hai kẻ cực kỳ nguy hiểm. Chúng tôi không ai dám đến gần.' },
          { s: 'chon2', t: 'Hai người thôi mà?' },
          { s: 'dl3', t: 'Các vị không hiểu đâu...' }
        ], () => this.game.quests.notify('p2:talk:dl3'));
      }
      if (this.flags.washington) return this.say([{ s: id, t: 'Có đội bảo vệ rồi, giờ cả làng ngủ ngon. Cảm ơn bốn anh!' }]);
      if (this.p2.act >= 5) return this.say([{ s: id, t: 'Các anh đánh thắng hai kẻ trong hang thật sao?! Cả làng mang ơn!' }]);
      return this.base.talkIsland(id);
    }
    lookAtCave(done) {
      const g = this.game, A = Part2IslandAdapter.anchors(), V = G.ISLAND.V;
      g.cutscene.play([
        { cam: { pos: [V.x + 2, G.ISLAND.VY + 6, V.z + 4], look: [V.x, G.ISLAND.VY + 4, V.z - 10] } },
        { cam: { pos: [V.x + 10, G.ISLAND.VY + 12, V.z - 6], look: [A.caveMouth.x, A.caveMouth.y + 6, A.caveMouth.z] }, dur: 3.2 },
        { sound: 'roar' },
        { say: [{ s: 'narrator', t: 'Ánh mắt mọi người hướng về miệng hang hình đầu lâu trên núi... Một âm thanh trầm vang lên.' }] }
      ], () => done && done());
    }
    giveGear() {
      const g = this.game, inv = g.inventory, I = G.I;
      this.p2.diamondGear = true;
      for (const [id, n] of [[I.DIAMOND_SWORD, 1], [I.DIAMOND_SHIELD, 1], [I.DIAMOND_ARMOR, 1], [I.BOW, 1], [I.ARROW, 64], [I.SPEAR, 1], [I.BATTLE_AXE, 1], [I.WAR_HAMMER, 1], [I.CROSSBOW, 1], [I.BOMB, 8], [I.BREAD, 8], [G.B.TORCH, 16]]) if (!inv.count(id)) inv.add(id, n, true);
      inv.select(0);
      g.player.maxHp = 40; g.player.hp = 40;
      for (const n of g.npcs.list) if (['don', 'nhon', 'chon'].includes(n.id)) this.gearUp(n.char, n.char.key);
      g.updatePlayerGear();
      g.ui.questBanner('Trang bị kim cương', 'Kiếm, khiên, giáp kim cương + cung, nỏ, giáo, rìu, búa, bom', true);
      g.audio.play('quest');
    }
    useTool(tool, t) {
      const g = this.game, inv = g.inventory;
      if (tool === 'barrel') {
        if (!t || t.id !== G.B.OIL) { g.ui.hint('Hướng Thùng rỗng vào hồ dầu mỏ (khối đen bóng) rồi nhấn chuột phải.'); return; }
        if (!Part2IslandAdapter.inVault(t) && g.mode === 'part2') { g.ui.hint('Chỉ khai thác dầu trong kho báu.'); return; }
        g.world.setBlock(t.x, t.y, t.z, 0);
        inv.consumeHeld(); inv.add(G.I.OIL_BARREL, 1);
        this.p2.oilCollected = (this.p2.oilCollected || 0) + 1;
        g.audio.play('water'); g.particles.burst(t.x + 0.5, t.y + 0.6, t.z + 0.5, '#2a2030', 14, { speed: 2 });
        g.ui.hint('Dầu mỏ: ' + this.p2.oilCollected + (this.s.activeQuest === 'p2_oil' ? '/3' : ''));
        g.saveNow('oil');
        return;
      }
      if (tool === 'radio') {
        if (this.s.activeQuest !== 'p2_radio') { g.ui.hint('Bộ đàm: không có sóng... (chưa cần gọi ai)'); return; }
        this.say([
          { s: 'don', t: 'Alo, Washington! Đây là Dôn trên Đảo Đầu Lâu.' },
          { s: 'usa', t: 'Washington nghe rõ! Mỏ vàng và dầu mỏ á? Chúng tôi xuất phát ngay. Hẹn các anh ở quảng trường làng!' }
        ], () => g.quests.notify('p2:radio'));
      }
    }

    // ================================================================ quests
    registerQuests() {
      const g = this.game, Q = d => g.quests.register(d), A = Part2IslandAdapter;
      Q({ id: 'p2_gear', title: 'Chuẩn bị trang bị', desc: 'Nói chuyện với Hạnh ở bộ lạc để nhận đồ kim cương và vũ khí.', key: 'p2:gear',
        onStart: () => { const n = g.npcs.get('hanh'); if (n) g.ui.waypoint(P(n.pos.x, 15, n.pos.z)); } });
      Q({ id: 'p2_sail', title: 'Lên thuyền ra Đảo Đầu Lâu', desc: 'Đến bến thuyền ở góc đông nam bộ lạc, nhấn E cạnh thuyền.', key: 'p2:arrived',
        onStart: () => { const b = G.LAYOUT.farm.boat; g.ui.waypoint(P(b.x, 15, b.z)); }, onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'p2_villagers', title: 'Hỏi chuyện dân làng', desc: 'Nói chuyện với Trưởng làng Đá và Cô Sò ở quảng trường.', key: ['p2:talk:dl2', 'p2:talk:dl3'], unique: true, goal: 2,
        onStart: () => { const a = A.anchors(); g.ui.waypoint(P(a.plaza.x, a.plaza.y + 2, a.plaza.z)); },
        onComplete: (gg, done) => { this.lookAtCave(done); return 'async'; } });
      Q({ id: 'p2_find_cave', title: 'Tìm hang động trong núi', desc: 'Theo đường mòn phía bắc làng đến vách núi hình đầu lâu.', check: () => A.nearCave(g.player.pos),
        onStart: () => { const a = A.anchors(); g.ui.waypoint(P(a.caveMouth.x, a.caveMouth.y + 3, a.caveMouth.z)); } });
      Q({ id: 'p2_enter_cave', title: 'Tiến vào bên trong hang', desc: 'Đi theo đường hầm có đuốc xuống đại sảnh.', check: () => A.inHall(g.player.pos),
        onStart: () => { const a = A.anchors(); g.ui.waypoint(P(a.hall.x, a.hall.y + 3, a.hall.z)); }, onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'p2_meet_bosses', title: 'Đối mặt hai kẻ trong hang', desc: 'Luffy Đạt và Zoro Sơn đang chờ.', key: 'p2:met',
        onStart: () => this.meetBosses() });
      Q({ id: 'p2_fight', title: 'Đánh bại Luffy Đạt và Zoro Sơn', desc: 'Chuột trái: tấn công · C: giơ khiên · F: né · nhảy để tránh sóng xung kích. Lôn phải ra đòn quyết định!', key: 'p2:won',
        onStart: () => g.bossfight.start(this.p2.bossPhase && this.p2.bossPhase !== 'done' ? this.p2.bossPhase : 'luffy') });
      Q({ id: 'p2_songhoa', title: 'Thử Song Hỏa vào 2 hình nộm', desc: 'Nhấn R: hai quả cầu lửa tự tìm 2 mục tiêu gần nhất.', goal: 2,
        check: () => (g.weapons.extra.filter(d => d instanceof G.TargetDummy && d.burnedBy.has('fireball')).length),
        onStart: () => this.songHoaGift(), onComplete: () => { for (const d of g.weapons.extra) d.dispose(); g.weapons.extra = []; } });
      Q({ id: 'p2_vault', title: 'Đi sâu vào kho báu', desc: 'Song sắt đã mở. Vào căn phòng phía sau đại sảnh.', check: () => A.inVault(g.player.pos),
        onStart: () => { const a = A.anchors(); g.ui.waypoint(P(a.treasure.x, a.treasure.y + 3, a.treasure.z)); },
        onComplete: (gg, done) => { g.ui.waypoint(null); this.treasureReveal(done); return 'async'; } });
      Q({ id: 'p2_gold', title: 'Dôn đào 8 quặng vàng', desc: 'Giữ chuột trái vào quặng vàng trên vách kho báu.', goal: 8, check: () => this.p2.goldVault || 0 });
      Q({ id: 'p2_oil', title: 'Thu 3 thùng dầu mỏ', desc: 'Cầm Thùng rỗng, chuột phải vào hồ dầu mỏ.', goal: 3, check: () => this.p2.oilCollected || 0,
        onStart: () => { if (g.inventory.count(G.I.EMPTY_BARREL) + (this.p2.oilCollected || 0) < 3) g.inventory.add(G.I.EMPTY_BARREL, 3 - g.inventory.count(G.I.EMPTY_BARREL) - (this.p2.oilCollected || 0)); } });
      Q({ id: 'p2_report', title: 'Báo cho Lôn', desc: 'Nói chuyện với Lôn.', key: 'p2:report',
        onStart: () => { const n = g.npcs.get('lon'); if (n) n.onTalk = () => this.say([
          { s: 'don', t: 'TRỜI ƠI! NHIỀU VÀNG THẾ! Lôn ơi, cả dầu mỏ nữa!' },
          { s: 'nhon', t: 'Không thể để tài nguyên này bị bỏ mặc được.' },
          { s: 'lon', t: 'Gọi Washington!' }
        ], () => { g.quests.notify('p2:report'); n.onTalk = () => this.talk2('lon'); }); } });
      Q({ id: 'p2_radio', title: 'Dôn gọi Washington', desc: 'Chọn Bộ đàm trên hotbar, nhấn chuột phải.', key: 'p2:radio',
        onStart: () => { if (!g.inventory.count(G.I.RADIO)) g.inventory.add(G.I.RADIO, 1); } });
      Q({ id: 'p2_meet_usa', title: 'Ra quảng trường làng đón đoàn Washington', desc: 'Rời hang, trở lại làng.', check: () => A.nearPlaza(g.player.pos),
        onStart: () => { const a = A.anchors(); g.ui.waypoint(P(a.plaza.x, a.plaza.y + 2, a.plaza.z)); },
        onComplete: (gg, done) => { g.ui.waypoint(null); this.washington(done); return 'async'; } });
      Q({ id: 'p2_lookout', title: 'Lên mỏm đá ngắm toàn đảo', desc: 'Đường mòn dích dắc từ cửa hang lên điểm ngắm cảnh.', check: () => A.atLookout(g.player.pos),
        onStart: () => { const a = A.anchors(); g.ui.waypoint(P(a.lookout.x, a.lookout.y + 2, a.lookout.z)); },
        onComplete: (gg, done) => { g.ui.waypoint(null); this.ending(done); return 'async'; } });
    }
    bridges() {
      const g = this.game;
      g.events.on('blockBroken', e => {
        if (g.mode !== 'part2' || e.id !== G.B.GOLD_ORE || !Part2IslandAdapter.inVault(e)) return;
        this.p2.goldVault = (this.p2.goldVault || 0) + 1;
      });
      g.events.on('travelled', to => { if (g.mode === 'part2' && to === 'island') { g.quests.notify('p2:arrived'); } });
    }

    // ================================================================ cutscenes
    intros() {
      const g = this.game;
      return {
        1: done => {
          const w = G.LAYOUT.farm.warehouse;
          this.placeParty([[w.x - 1.5, w.z - 4.5, 0.4], [w.x + 1.5, w.z - 4.5, -0.4], [w.x - 1.5, w.z - 1.5, Math.PI - 0.4]]);
          g.player.teleport(P(w.x + 1.5, 13, w.z - 1.5), Math.PI + 0.4);
          g.cutscene.play([
            { cam: { pos: [30, 48, 120], look: [28, 13, 160] } },
            { title: '10 NĂM SAU', show: 2.4 },
            { cam: { pos: [34, 30, 140], look: [28, 13, 162] }, dur: 3.5 },
            { say: [{ s: 'narrator', t: 'Sau khi đánh bại Nhôn và Chôn, cả bốn người trở thành bạn. Họ cùng Hạnh và Phúc làm ăn, khai thác tài nguyên và trở nên cực kỳ giàu có — full đồ kim cương.' }] },
            { cam: { pos: [w.x + 4, 16.5, w.z - 7.5], look: [w.x, 14, w.z - 3] }, dur: 2 },
            { say: [
              { s: 'don', t: 'Mười năm rồi mà chúng ta vẫn giàu như ngày nào.' },
              { s: 'lon', t: 'Tao nghe nói có một vùng đất mới chưa ai khám phá.' },
              { s: 'nhon', t: 'Tên nó là Đảo Đầu Lâu.' },
              { s: 'chon2', t: 'Nghe nói trong đó có thứ rất đáng giá. À mà... thấy mặt mới của tao chưa?' },
              { s: 'don', t: 'Ừ, mười năm mà mỗi mày đổi mặt.' },
              { s: 'lon', t: 'Thế thì còn đợi gì nữa? Đi thôi!' }
            ] }
          ], done);
        },
        2: done => {
          const a = Part2IslandAdapter.anchors(), I = G.ISLAND;
          g.cutscene.play([
            { cam: { pos: [I.spawn.x - 20, 40, I.spawn.z + 30], look: [I.M.x, 30, I.M.z + 20] } },
            { cam: { pos: [I.spawn.x - 6, 30, I.spawn.z + 16], look: [a.plaza.x, 26, a.plaza.z - 20] }, dur: 4 },
            { say: [{ s: 'narrator', t: 'Trái với cái tên đáng sợ, Đảo Đầu Lâu sạch đẹp: rừng xanh, núi đá, bãi biển và một ngôi làng giữa đảo.' }, { s: 'chon2', t: 'Đẹp vậy mà gọi là Đảo Đầu Lâu à?' }, { s: 'nhon', t: 'Nhìn ngọn núi kia đi... nó có mặt hình đầu lâu.' }] }
          ], done);
        },
        6: done => {
          const a = Part2IslandAdapter.anchors();
          this.flags.treasureOpen = true; this.applyWorld();
          g.cutscene.play([
            { cam: { pos: [a.hall.x - 1, a.hall.y + 4, a.hall.z - 2], look: [a.treasureBars.x, a.hall.y + 2, a.treasureBars.z] } },
            { say: [
              { s: 'zoro', t: 'Bên trong hang động này còn có thứ mà các ngươi chưa biết.' },
              { s: 'luffy', t: 'Đó là vàng và dầu mỏ. Chúng tôi đã bảo vệ nơi này rất lâu.' },
              { s: 'narrator', t: 'Song sắt kho báu mở ra. Dôn — thợ mỏ của nhóm — dẫn đầu.' }
            ] }
          ], done);
        }
      };
    }
    placeParty(list) { const g = this.game; this.partyIds().forEach((id, i) => { const n = g.npcs.get(id === 'chon2' ? 'chon' : id); if (n && list[i]) g.npcs.place(n.id, P(list[i][0], 13, list[i][1]), list[i][2]); }); }
    meetBosses() {
      const g = this.game, a = Part2IslandAdapter.anchors(), h = a.hall;
      const L = this.actor('luffy', G.createLuffyDat(), P(h.x - 2, h.y, h.z - 9), 0);
      const Z = this.actor('zoro', G.createZoroP1({ name: 'Zoro Sơn' }), P(h.x + 2, h.y, h.z - 9), 0);
      g.cutscene.play([
        { place: ['player', [h.x + 4, h.y, h.z + 6], Math.PI + 0.3] },
        { cam: { pos: [h.x + 10, h.y + 6, h.z + 10], look: [h.x, h.y + 2, h.z - 4] } },
        { fx: () => { L.goal = { x: h.x - 2, z: h.z - 4 }; Z.goal = { x: h.x + 2, z: h.z - 4 }; } },
        { cam: { pos: [h.x + 1, h.y + 3.4, h.z + 3], look: [h.x, h.y + 2.4, h.z - 4] }, dur: 3 },
        { say: [
          { s: 'luffy', t: 'Ai cho các ngươi vào đây?' },
          { s: 'don', t: 'Chúng tôi chỉ đến khám phá.' },
          { s: 'zoro', t: 'Muốn khám phá? Vậy phải vượt qua chúng ta!' },
          { s: 'lon', t: 'Được. Để xem ai mới là người mạnh hơn.' }
        ] },
        { sound: 'roar' }
      ], () => { this.clearActors(); this.flags.p2met = true; g.quests.notify('p2:met'); });
    }
    afterLuffy() {
      const g = this.game, f = g.bossfight, h = Part2IslandAdapter.anchors().hall, b = f.boss;
      g.cutscene.play([
        { cam: { pos: [b.pos.x + 5, b.pos.y + 4, b.pos.z + 6], look: [b.pos.x, b.pos.y + 2, b.pos.z] } },
        { say: [{ s: 'luffy', t: 'Ta... không thể tiếp tục chiến đấu.' }, { s: 'lon', t: 'Lôn hạ gục Luffy Đạt!' }, { s: 'zoro', t: 'Đến lượt ta. Kiếm và khiên sắt — xem ngươi đỡ được không!' }] }
      ], () => { this.p2.bossPhase = 'zoro1'; g.bossfight.start('zoro1'); });
    }
    zoroTransition(z) {
      const g = this.game, p = z.pos.clone();
      g.cutscene.play([
        { cam: { pos: [p.x + 4, p.y + 2.6, p.z + 5], look: [p.x, p.y + 1, p.z] } },
        { say: [{ s: 'don', t: 'Hết rồi à?' }, { s: 'lon', t: 'Tao tưởng mạnh lắm cơ mà!' }] },
        { fx: () => { g.setMood('void', 1); g.audio.play('magic'); g.particles.burst(p.x, p.y + 1, p.z, '#d040ff', 40, { glow: true, speed: 5, up: 3 }); } },
        { cam: { pos: [p.x + 1.6, p.y + 1.6, p.z + 2.6], look: [p.x, p.y + 1.4, p.z] }, dur: 2.2 },
        { fx: () => { // swap the Phase 1 rig for the Phase 2 rig — never both at once
          const f = g.bossfight; z.alive = false; z.rig.root.visible = false;
          const z2 = new G.ZoroPhase2Controller(f, { x: p.x, y: p.y, z: p.z }); f.entities.splice(f.entities.indexOf(z), 1, z2); z.dispose(); f.boss = z2; z2.passive = true; this._z2 = z2;
        } },
        { say: [{ s: 'zoro2', t: 'Các ngươi nghĩ như vậy là kết thúc sao?' }] },
        { cam: { pos: [p.x + 6, p.y + 4, p.z + 7], look: [p.x, p.y + 2, p.z] }, dur: 1.2 }
      ], () => {
        this.p2.bossPhase = 'zoro2';
        // continue as a fresh Phase 2 stage (state saved; reload resumes Phase 2 without duplicates)
        g.bossfight.start('zoro2');
      });
    }
    afterZoro() {
      const g = this.game, f = g.bossfight, z = f.boss, h = Part2IslandAdapter.anchors().hall;
      this.p2.bossPhase = 'done';
      g.cutscene.play([
        { cam: { pos: [z.pos.x + 4, z.pos.y + 3, z.pos.z + 5], look: [z.pos.x, z.pos.y + 1.4, z.pos.z] } },
        { say: [
          { s: 'zoro2', t: 'Được rồi... chúng tôi xin thua!' },
          { s: 'luffy', t: 'Các ngươi thực sự mạnh hơn ta.' },
          { s: 'lon', t: 'Thế là xong nhé!' }
        ] }
      ], () => { f.end(); g.setMood(null); this.s.combatResult = 'p2_lonVictory'; g.quests.notify('p2:won'); });
    }
    songHoaGift() {
      const g = this.game, h = Part2IslandAdapter.anchors().hall;
      if (this.s.songHoaUnlocked) { this.spawnDummies(); return; }
      this.setupNPCs();
      const Z = this.actors.zoro;
      if (Z) { Z.rig.kneel = false; Z.goal = { x: g.player.pos.x - 1.5, z: g.player.pos.z - 1.5 }; }
      g.cutscene.play([
        { cam: { pos: [g.player.pos.x + 4, g.player.pos.y + 2.5, g.player.pos.z + 4], look: [g.player.pos.x, g.player.pos.y + 1.5, g.player.pos.z] } },
        { wait: 1.5 },
        { say: [
          { s: 'zoro', t: 'Ngươi là người chiến đấu rất giỏi. Ta muốn tặng ngươi một năng lực.' },
          { s: 'lon', t: 'Năng lực gì?' },
          { s: 'zoro', t: 'Song Hỏa!' }
        ] },
        { fx: () => { const P0 = g.player.pos; g.particles.burst(P0.x, P0.y + 1.2, P0.z, '#ff7a1a', 40, { glow: true, speed: 4, up: 2 }); g.audio.play('songhoa'); if (g.player.char) g.player.char.trigger('cast', 1.2); } },
        { wait: 1.2 }
      ], () => {
        this.s.songHoaUnlocked = true; g.saveNow('songhoa');
        g.ui.questBanner('MỞ KHÓA KỸ NĂNG MỚI', 'SONG HỎA — DOUBLE FIREBALL (phím R)', true);
        g.audio.play('quest');
        this.spawnDummies();
      });
    }
    spawnDummies() {
      const g = this.game, h = Part2IslandAdapter.anchors().hall;
      for (const d of g.weapons.extra) d.dispose(); g.weapons.extra = [];
      for (const [dx, dz] of [[-4, -3], [3, -5]]) { const x = h.x + dx, z = h.z + dz; g.weapons.extra.push(new G.TargetDummy(g, P(x, g.world.groundY(x, z, h.y + 3), z), 'Hình nộm')); }
    }
    treasureReveal(done) {
      const g = this.game, a = Part2IslandAdapter.anchors(), t = a.treasure;
      g.cutscene.play([
        { cam: { pos: [t.x + 5, t.y + 6, t.z + 6], look: [t.x, t.y + 1, t.z - 2] } },
        { cam: { pos: [t.x - 5, t.y + 4, t.z + 4], look: [t.x + 2, t.y, t.z - 2] }, dur: 3 },
        { say: [
          { s: 'don', t: 'TRỜI ƠI! NHIỀU VÀNG THẾ!' },
          { s: 'chon2', t: 'Chỗ này mà khai thác thì giàu to!' },
          { s: 'nhon', t: 'Không thể để tài nguyên này bị bỏ mặc được.' },
          { s: 'narrator', t: 'Dôn: đào quặng vàng trên vách và dùng Thùng rỗng lấy dầu mỏ.' }
        ] }
      ], done);
    }
    washington(done) {
      const g = this.game, W = g.world, a = Part2IslandAdapter.anchors(), pad = Part2IslandAdapter.heliPad(W), I = G.ISLAND;
      // helicopter + transport ship models
      // [C] the user's frigate (S4_FrigateWithHelicopter) already lies offshore on the Part 2 map; the MH-60L lifts off over its stern deck,
      // flies to the pad and later returns. Without the map (?nomap) the old block ship stands in for it at the same spot.
      const heli = this.makeHeli(), FR = { x: 66, y: 34, z: 300 }, vehicles = [heli];
      let hasFrigate = false; g.scene.traverse(o => { if (o.isInstancedMesh && /FrigateWithHelicopter/.test(o.name)) hasFrigate = true; });
      if (!hasFrigate) { const ship = this.makeShip(); ship.position.set(FR.x + 30, I.SL + 0.6, FR.z); ship.rotation.y = Math.PI / 2; ship.scale.setScalar(3); g.scene.add(ship); vehicles.push(ship); }
      const toPad = Math.atan2(pad.x - FR.x, pad.z - FR.z), toShip = toPad + Math.PI;  // yaw that points the nose (+z) at the pad / back at the ship
      const air = { x: FR.x, y: FR.y + 6, z: FR.z }, hover = pad.y + 14;
      heli.position.set(air.x, air.y, air.z); heli.rotation.y = toPad; g.scene.add(heli);
      this.vehicles = vehicles;
      const rep = this.actor('usa', G.createUSRep({ name: 'Đại diện Mỹ' }), P(pad.x + 2, pad.y, pad.z + 2), Math.PI);
      rep.rig.root.visible = false;
      const h = a.hall;
      // Luffy and Zoro walk out with the team (they are NOT deleted before the cutscene)
      const L = this.actor('luffy', G.createLuffyDat(), P(a.plaza.x - 6, a.plaza.y, a.plaza.z - 2), 0.4);
      const Z = this.actor('zoro', G.createZoroP1({ name: 'Zoro Sơn' }), P(a.plaza.x - 4, a.plaza.y, a.plaza.z - 3), 0.4);
      let tHeli = 0;
      g.cutscene.play([
        { place: ['player', [a.plaza.x + 1, a.plaza.y, a.plaza.z + 2], Math.PI] },
        // [C] shot 1: from the shore toward the frigate as the MH-60L lifts off; shot 2: the pad as it comes in and settles
        { cam: { pos: [pad.x + 4, pad.y + 9, pad.z + 18], look: [FR.x + 20, FR.y, FR.z] } },
        { fx: () => { g.audio.play('heli'); this.heliAnim = dt => {
          tHeli += dt; const T1 = 6.5, T2 = 2.6, sm = G.smooth || (k => k * k * (3 - 2 * k));
          if (tHeli < T1) { const k = sm(tHeli / T1); heli.position.set(G.lerp(air.x, pad.x, k), G.lerp(air.y, hover, Math.min(1, k * 1.6)), G.lerp(air.z, pad.z, k)); }
          else { const k = sm(Math.min(1, (tHeli - T1) / T2)); heli.position.set(pad.x, G.lerp(hover, pad.y, k), pad.z); }
          heli.userData.rotor.rotation.y += dt * 30; }; } },
        { wait: 3.2 },
        { cam: { pos: [pad.x + 14, pad.y + 10, pad.z + 14], look: [pad.x, pad.y + 4, pad.z] }, dur: 2.5 },
        { wait: 3.6 },
        { fx: () => { rep.rig.root.visible = true; rep.goal = { x: a.plaza.x + 2, z: a.plaza.z - 0.5 }; } },
        { cam: { pos: [a.plaza.x + 6, a.plaza.y + 4, a.plaza.z + 6], look: [a.plaza.x, a.plaza.y + 1.5, a.plaza.z] }, dur: 2.5 },
        { say: [
          { s: 'usa', t: 'Chúng tôi đã nhận được thông tin về mỏ vàng và dầu mỏ!' },
          { s: 'don', t: 'Đúng vậy. Trong hang có rất nhiều tài nguyên.' },
          { s: 'usa', t: 'Chính phủ sẽ cử đội khảo sát và lực lượng bảo vệ khu vực. Người dân nơi đây sẽ được đảm bảo an toàn.' },
          { s: 'nhon', t: 'Còn hai người kia?' },
          { s: 'usa', t: 'Chúng tôi sẽ đưa hai người về chăm sóc, chữa trị và giúp họ hòa nhập với cộng đồng.' },
          { s: 'luffy', t: 'Cảm ơn... Lần đầu tiên có người đối xử tốt với chúng tôi.' },
          { s: 'zoro', t: 'Lôn, hãy dùng Song Hỏa cho đúng việc.' }
        ] },
        { fx: () => { L.goal = { x: pad.x - 1.5, z: pad.z }; Z.goal = { x: pad.x + 1.5, z: pad.z }; rep.goal = { x: pad.x, z: pad.z + 1.5 }; } },
        { cam: { pos: [pad.x + 12, pad.y + 6, pad.z + 10], look: [pad.x, pad.y + 2, pad.z] }, dur: 2 },
        { wait: 3.5 },
        { fx: () => { for (const k of ['luffy', 'zoro', 'usa']) if (this.actors[k]) this.actors[k].rig.root.visible = false; let up = 0; heli.rotation.y = toShip; /* [C] back to the frigate, nose first */ this.heliAnim = dt => { up += dt; const d = up * up * 2; heli.position.set(pad.x + Math.sin(toShip) * d, pad.y + up * up * 3, pad.z + Math.cos(toShip) * d); heli.userData.rotor.rotation.y += dt * 30; }; g.audio.play('heli'); } },
        { say: [{ s: 'narrator', t: 'Luffy Đạt và Zoro Sơn được đưa đi chữa trị và hòa nhập. Họ không còn là kẻ thù nữa. Đội khảo sát và lính bảo vệ ở lại trên đảo.' }] },
        { wait: 2 }
      ], () => {
        this.heliAnim = null; for (const v of this.vehicles || []) g.scene.remove(v); this.vehicles = null;
        this.flags.washington = true; this.setupNPCs(); g.saveNow('washington'); done();
      });
    }
    ending(done) {
      const g = this.game, L = Part2IslandAdapter.anchors().lookout, I = G.ISLAND;
      this.placeParty([[L.x - 1.6, L.z + 0.6, Math.PI + 0.6], [L.x + 1.6, L.z + 0.4, Math.PI - 0.6], [L.x, L.z + 1.8, Math.PI]]);
      for (const n of g.npcs.list) n.mode = 'static';
      g.cutscene.play([
        { place: ['player', [L.x, L.y, L.z - 0.8], Math.PI] },
        { cam: { pos: [L.x + 3, L.y + 2.2, L.z - 5], look: [L.x, L.y + 1.4, L.z] } },
        { say: [
          { s: 'lon', t: 'Chuyến đi này đúng là không bình thường.' },
          { s: 'nhon', t: 'Nhưng chúng ta lại giàu thêm rồi.' },
          { s: 'chon2', t: 'Đặc biệt là tao đã đổi mặt!' },
          { s: 'don', t: 'Ừ, mỗi mày đổi mặt thôi!' },
          { s: 'narrator', t: 'Cả bốn cùng cười.' }
        ] },
        { anim: ['player', 'celebrate'] },
        { cam: { pos: [L.x - 10, L.y + 14, L.z + 22], look: [I.V.x, I.VY, I.V.z] }, dur: 4 },
        { cam: { pos: [I.M.x - 70, 90, I.M.z + 150], look: [I.M.x - 10, 28, I.M.z + 40] }, dur: 6 },
        { fade: 'out', dur: 1.5 }, { wait: 1.6 }
      ], () => {
        this.p2.ended = true; g.saveNow('ending'); g.ui.fade(false, 0.6);
        for (const n of g.npcs.list) if (['don', 'nhon', 'chon', 'lon'].includes(n.id)) n.mode = 'follow';
        g.ui.part2Ending(); done(); g.ui.updateQuest();
      });
    }
    // [C] cutscene helicopter = the user's MH-60L (src/vehicles_c.js); the block one below is the fallback until it loads / with ?blockheli.
    // Called as makeHeli.call(null) from Part 3/4, so it must not use `this`. Same contract: nose +z, wheels y=0, userData.rotor spins.
    makeHeli() {
      const block = G.Part2StoryManager.prototype.makeBlockHeli;
      return G.MH60 ? G.MH60.create({ fallback: block }) : block();
    }
    makeBlockHeli() {
      const g = new THREE.Group(), L = c => new THREE.MeshLambertMaterial({ color: c });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 4.2), L('#3b4a35')); body.position.y = 1.4; g.add(body);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 1.2), new THREE.MeshLambertMaterial({ color: '#9fd0ff', transparent: true, opacity: 0.7 })); glass.position.set(0, 1.6, 2.4); g.add(glass);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 4), L('#3b4a35')); tail.position.set(0, 1.8, -4); g.add(tail);
      for (const x of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 4), L('#222')); sk.position.set(x, 0.1, 0); g.add(sk); }
      const rotor = new THREE.Group(); rotor.position.y = 2.5; for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(9, 0.08, 0.35), L('#1a1a1a')); b.rotation.y = r; rotor.add(b); } g.add(rotor); g.userData.rotor = rotor;
      const star = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.6, 0.6), L('#f4f4f4')); star.position.set(1.23, 1.4, 0); g.add(star);
      return g;
    }
    makeShip() {
      const g = new THREE.Group(), L = c => new THREE.MeshLambertMaterial({ color: c });
      const hull = new THREE.Mesh(new THREE.BoxGeometry(5, 2, 14), L('#5b6470')); hull.position.y = 0.4; g.add(hull);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.4, 3.6), L('#e8e8e8')); cab.position.set(0, 2.6, -3.5); g.add(cab);
      for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2.6), L(['#b03a2e', '#2f5fb3', '#c9a23a'][k])); c.position.set(0, 2.2, 1 + k * 2.8); g.add(c); }
      return g;
    }
    update(dt) {
      this.updateActors(dt);
      if (this.heliAnim) this.heliAnim(dt);
      const P0 = this.game.player.pos;
      // fall back to the arena checkpoint / dock when the player is downed outside a fight
    }
  }
  G.Part2StoryManager = Part2StoryManager;
})();
