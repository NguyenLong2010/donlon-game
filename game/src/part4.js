// part4.js — MINECRAFT: DÔN & LÔN — PHẦN 4: ULTRA-MAN – THE TRƯỜNG SA INCIDENT (story mode 'part4', save 'part4')
// Chapters (creator's "MASTER PROMPT – COMPLETE PART 4"):
//   0 Prologue  Bộ giáp ULTRA-MAN        Hanoi research annex · Đạt & Sơn find Iron Man's armour, Đạt suits up (cinematic)
//   1 Bí mật dưới ngôi trường             Đồng Nai campus · play Lôn · basement surveillance room · photos + letter · Mr. X P1
//   2 Sự biến mất của Lôn                 Chợ An Hòa · play Dôn (+Nhôn, Chôn) · night · the boarding-house teacher
//   3 Cuộc họp tại Hà Nội                 Hanoi hall · Sơn at the gate · meeting with the President + US · Đạt arrives
//   4 Trường Sa Incident                  flight · TV Man seen through Đạt's HUD · landing · CAMERA MAN (play Đạt, Sơn ally)
//   5 Mr. X và T-A.L.O.S.                 talos.js encounter (play Dôn → Đạt) · Mr. X reveals TV Man + Lôn
//   6 Giải cứu Lôn                        detention wing · free Lôn · helicopter brings Lôn's armour (lonarmor.js) · play Lôn
//   7 TV MAN: The Final Screen            elevator → deep chamber · TV MAN (play Lôn + Đạt, Sơn, Dôn, Nhôn, Chôn)
//   8 Epilogue                            the army takes over, mid-level gear for everyone, the journey goes on
// Everything here is fiction (fictional island, fictional officials); nothing depicts real events or persons.
'use strict';
(function () {
  const C = G.Combat, V3 = (x, y, z) => new THREE.Vector3(x, y, z), P = (x, y, z) => ({ x, y, z });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  G.SPEAKERS = G.SPEAKERS || {};
  Object.assign(G.SPEAKERS, Object.assign({
    president: { name: 'Chủ tịch nước Nguyễn Thanh Hải Lôn', color: '#b8262a' }, usofficer: { name: 'Sĩ quan Mỹ', color: '#2f4a6a' },
    teacher: { name: 'Thầy trực nội trú', color: '#33415e' }, vendor: { name: 'Cô bán hàng', color: '#8a5a2a' },
    cameraman: { name: 'Camera Man', color: '#d03030' }, tvman: { name: 'TV MAN', color: '#9a40ff' }, army: { name: 'Chỉ huy đội thử nghiệm', color: '#3a4a5a' }
  }, {}), Object.fromEntries(Object.entries({ mrx: { name: 'Mr. X', color: '#3a3f44' }, dat: { name: 'Đạt', color: '#c07a2a' }, son: { name: 'Sơn', color: '#8e37bd' } }).filter(([k]) => !G.SPEAKERS[k])));
  const CH = {
    0: { label: 'Prologue', title: 'Bộ giáp ULTRA-MAN', sub: 'Khu nghiên cứu cạnh hội trường Hà Nội' },
    1: { label: 'Chương 1', title: 'Bí mật dưới ngôi trường', sub: 'Cao đẳng Kỹ thuật – Công nghệ Đai Nồng, Đồng Nai' },
    2: { label: 'Chương 2', title: 'Sự biến mất của Lôn', sub: 'Chợ An Hòa — chiều muộn' },
    3: { label: 'Chương 3', title: 'Cuộc họp tại Hà Nội', sub: 'Hội trường Hà Nội — họp khẩn' },
    4: { label: 'Chương 4', title: 'Trường Sa Incident', sub: 'Đảo nghiên cứu bí mật — Biển Đông' },
    5: { label: 'Chương 5', title: 'Mr. X và T-A.L.O.S.', sub: 'Khu D · Trung tâm nghiên cứu' },
    6: { label: 'Chương 6', title: 'Giải cứu Lôn', sub: 'Khu C · Khu giam giữ' },
    7: { label: 'Chương 7', title: 'TV MAN: The Final Screen', sub: 'Phòng màn hình — tầng sâu nhất' },
    8: { label: 'Epilogue', title: 'Công nghệ mới', sub: 'Trường Sa — sau trận chiến' }
  };
  G.PART4_CH = CH;
  G.part4Defaults = () => ({ ch: 0, maxCh: 0, ended: false });
  const VN = () => G.VIETNAM, HN = () => G.P4_HANOI, TS = () => G.P4_TRUONGSA;

  // ================================================================== Đạt ULTRA-MAN as an AI ally (TV Man fight)
  class DatUltraAlly extends G.FightEntity {
    constructor(f, pos) {
      const rig = G.createUltraManDat({ name: 'Đạt — ULTRA-MAN', tagColor: '#8ffaff' }); if (rig.setNameVisible) rig.setNameVisible(false);
      super(f, { id: 'dat', name: 'Đạt — ULTRA-MAN', team: 'hero', kind: 'ally', role: 'tank', rig, hp: 190, radius: 1.0, height: 3.4, speed: 4.0, pos, heavy: true, stats: { armor: 55, poise: 160, kbRes: 0.8 } });
      this.cd = { axe: 0.5, pillars: 3, drones: 7, dodge: 0 }; this.downable = true;
    }
    onZero() { this.downed = true; this.downT = 6; this.hp = 0; this.rig.kneel = true; this.fight.hudDirty = true; this.game.ui.hint('Đạt bị hạ gục — sẽ đứng dậy sau ít giây!'); }
    hitAt(p, r, dmg, extra) { const id = C.newId(); for (const e of this.fight.enemies()) if (e.alive && !e.passive && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < r + e.radius) C.damage(e, Object.assign({ id, amount: dmg, source: this, from: p.clone(), knock: 4, poise: 30, kind: 'ultra' }, extra || {})); }
    update(dt) {
      const g = this.game, f = this.fight; this.physics(dt); this.t += dt;
      if (!this.alive || this.passive || f.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.downed) { this.moveSpeed = 0; if ((this.downT -= dt) <= 0) { this.downed = false; this.rig.kneel = false; this.hp = this.max * 0.5; f.hudDirty = true; } this.sync(dt); return; }
      this.retarget -= dt; if (!this.target || !this.target.alive || this.target.passive || this.retarget <= 0) { this.retarget = 2; this.target = G.pickTarget(this, f, e => e.kind === 'boss'); }
      const t = this.target; if (!t) { this.moveSpeed = 0; this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius;
      const B = f.boss; if (this.cd.dodge <= 0 && B && (B.ai === 'prepare' || B.st === 'windup') && B.pos.distanceTo(this.pos) < 8) { this.dodge(B); this.cd.dodge = 3; }
      if (this.cd.drones <= 0 && d < 22) { // DRONE AIRSTRIKE
        this.cd.drones = 16; this.rig.trigger('droneAirstrike', 2.8); g.audio.play('heli');
        f.later(0.6, () => { if (g.ultraVFX) g.ultraVFX.droneAirstrike(this.pos.clone().add(V3(0, 1.8, 0)), t.pos.clone()); });
        for (let k = 0; k < 4; k++) f.later(0.75 + k * 0.28, () => { if (t.alive) { this.hitAt(t.pos.clone(), 3, 5, { type: 'fire' }); f.fxs.sparks(t.pos.clone().add(V3(0, 2, 0)), 8, '#7ff6ff', 5, 0.5); } });
        C.vfx.text(this, 'DRONE AIRSTRIKE!', '#8ffaff');
      } else if (this.cd.pillars <= 0 && d < 12) { // IRON PILLARS
        this.cd.pillars = 8; this.rig.trigger('ironPillars', 1.05); const p = t.pos.clone(); if (g.ultraVFX) g.ultraVFX.ironPillars(p.clone(), 5);
        f.later(0.35, () => { this.hitAt(p, 3, 11, { poise: 50 }); f.fxs.ring(p, 3, '#5deeff', 0.5); g.audio.play('slam'); }); C.vfx.text(this, 'IRON PILLARS!', '#8ffaff');
      } else if (d < 3.6) { // ULTRA AXE
        this.moveSpeed = 0; this.face(t);
        if (this.cd.axe <= 0) { this.cd.axe = 1.0; this.rig.trigger('ultraAxe', 0.7); f.later(0.25, () => { const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); this.hitAt(this.pos.clone().add(V3(fx * 2.2, 0, fz * 2.2)), 2.2, 9); if (g.ultraVFX) g.ultraVFX.axeTrail(this.pos.clone().add(V3(fx * 0.5, 2.2, fz * 0.5)), this.pos.clone().add(V3(fx * 3.2, 0.8, fz * 3.2))); g.audio.play('swingHeavy'); }); }
      } else this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 2.8);
      G.separateFighters(this, f, dt); this.sync(dt);
    }
  }
  G.DatUltraAlly = DatUltraAlly;

  // ================================================================== P4Fight — Camera Man / TV Man encounters
  // Built on TalosEncounter (talos.js): reuses its frame loop, FX, HUD, cinematic actors, player-death patch, retry flow.
  const Base = G.TalosEncounter;
  class P4Fight extends Base {
    constructor(game, sm) { super(game); this.sm = sm; }
    startFight(kind, o) {
      const g = this.game; if (this.active) this.end(true);
      this.kind = kind; this.opts = Object.assign({ hp: 0 }, o); this.C = o.center.clone(); this.gy = (x, z) => g.world.groundY(x, z, o.top || this.C.y + 6);
      this.arena = { type: 'circle', x: this.C.x, z: this.C.z, r: o.r, y: this.C.y };
      this.entities = []; this.fx = []; this.timers = []; this.told = {}; this.cine = {}; this.failed = false; this.done = false; this.gen = (this.gen || 0) + 1; this.t = 0; this.found = false;
      this.fxs = new G.TalosFX(g.scene); this.hud = new G.TalosHud(this); this.jammer = null; this.rig = null;
      this.saved = { maxHp: g.player.maxHp, hp: g.player.hp }; this.hiddenNpcs = []; for (const n of (g.npcs.list || [])) if (n.visible !== false) { this.hiddenNpcs.push(n); n.visible = false; }
      this.patchPlayer(true); this.activate(); this.phase = 'fight';
      return this;
    }
    // shared ally factories
    addSon(p) { this.son = this.add(new G.TalosSonAlly(this, p)); return this.son; }
    addTrio(ps) { // Dôn (archer), Nhôn (tank), Chôn (support) — they go for the support devices first
      const out = []; for (const [k, p] of ps) { const a = this.add(G.makeAlly(this, k, p, { yaw: Math.PI })); a.prefer = e => e.kind === 'minion' || e.kind === 'relay'; out.push(a); } return out;
    }
    tick(dt) {
      if (this.paused || this.done || !this.boss) return;
      if (this.opts.tick) this.opts.tick(dt, this);
      const g = this.game; if (g.player.hp < g.player.maxHp * 0.3 && (this._lowHintT = (this._lowHintT || 0) - dt) <= 0) { this._lowHintT = 14; g.ui.hint('Máu thấp! Lùi lại, né vòng cảnh báo và chờ thời cơ.'); }
    }
    checkpoint() { this.ck = { hp: this.boss.hp, player: this.game.player.pos.clone(), yaw: this.game.player.bodyYaw }; }
    retry() {
      const g = this.game, B = this.boss, ck = this.ck; if (!B || !ck) return;
      g.projectiles.clear(); this.timers = []; this.clearTelegraphs();
      if (B.stopSkills) B.stopSkills(); B.hp = this.hpAtDeath != null ? Math.min(ck.hp, this.hpAtDeath + B.max * 0.12) : ck.hp;
      for (const e of this.entities) if (e.team === 'hero') { e.downed = false; e.passive = false; e.hp = e.max; if (e.rig) e.rig.kneel = false; }
      for (const e of this.entities.slice()) if (e.team === 'enemy' && e !== B && e.kind !== 'boss') { e.alive = false; e.removeT = 0; }
      g.player.teleport(ck.player, ck.yaw); g.player.hp = g.player.maxHp; g.player.invuln = 1.5; this.paused = false; this.hudDirty = true;
      g.ui.questBanner('THỬ LẠI', this.boss.name, false);
    }
    playerDown() {
      const g = this.game; if (this.failed || !this.active || this.done) return; this.failed = true; this.paused = true; g.projectiles.clear(); this.clearTelegraphs(); g.audio.play('lose');
      this.hpAtDeath = this.boss ? this.boss.hp : null;
      const h2 = document.querySelector('#loseBox h2'); if (h2) h2.textContent = (this.opts.who || 'BẠN') + ' BỊ HẠ GỤC';
      g.ui.combatLost(() => { this.failed = false; this.retry(); }, 'Thử lại trận ' + (this.boss ? this.boss.name : '') + ' (giữ phần lớn sát thương đã gây).');
    }
    onBossDown(b) { if (this.phase === 'won') return; this.phase = 'won'; this.paused = true; this.game.projectiles.clear(); this.clearTelegraphs(); this.timers = []; const gen = this.gen; setTimeout(() => { if (this.gen === gen && this.active && this.opts.onWin) this.opts.onWin(b, this); }, 1100); }
    onTVPhase(idx, b) { if (this.opts.onPhase) this.opts.onPhase(idx, b, this); }
    onTalosDefeated() { }
  }
  G.P4Fight = P4Fight;

  // ================================================================== STORY MANAGER
  class Part4StoryManager {
    constructor(game, base) { this.game = game; this.base = base; this.cine = {}; this.props = []; this.fx = []; this.inter = []; this.loaded = {}; this.fight = Base ? new P4Fight(game, this) : null; this.registerQuests(); }
    get s() { return this.game.state; }
    get p4() { return this.game.state.part4 || (this.game.state.part4 = G.part4Defaults()); }
    get flags() { return this.game.state.worldFlags; }
    // ---- story interface used by the engine
    canEdit(action, x, y, z, id) { if (this.fight && this.fight.active) return { ok: false, reason: 'Đang chiến đấu!' }; if (this.game.talos && this.game.talos.active) return { ok: false, reason: 'Đang chiến đấu!' }; return { ok: false, reason: 'Khu vực nhiệm vụ — không thể phá/xây ở đây.' }; }
    zoneAt(...a) { return this.base.zoneAt(...a); } isNatural(id) { return this.base.isNatural(id); } placedByPlayer(...a) { return this.base.placedByPlayer(...a); }
    repairEdits(e) { return { edits: e || {}, fixed: 0 }; } villageAnimals() { } setupNPCs() { } useTool() { } talk() { } hideParty() { }
    onQuestComplete(id) { const d = this.game.quests.defs[id]; if (d && d.next) d.next(); }
    say(lines, after) { this.game.dialogue.start(lines, after); }
    interactables() { return this.inter.filter(i => !i.cond || i.cond()); }
    // ---- cleanup between chapters / when leaving
    cleanup() {
      const g = this.game;
      if (this.fight && this.fight.active) this.fight.end();
      if (g.talos && g.talos.active) g.talos.end();
      this.clearCine(); this.clearProps(); for (const f of this.fx) f.dispose && f.dispose(); this.fx = []; this.inter = []; this.camDrive = null; this.night(false);
      if (this.dat) { this.dat.off(); this.dat = null; }
      if (g.npcs) for (const id of ['p4nhon', 'p4chon', 'p4don', 'p4lon', 'p4son', 'p4teacher', 'p4president', 'p4officer', 'p4vendor0', 'p4vendor1', 'p4vendor2']) if (g.npcs.get(id)) g.npcs.remove(id);
      if (g.ui) g.ui.waypoint(null);
      const L = document.getElementById('p4Letter'); if (L) L.remove(); const E = document.getElementById('p4End'); if (E) E.remove();
    }
    clearCine(keys) { for (const k of keys || Object.keys(this.cine)) { const a = this.cine[k]; if (a) { a.rig.dispose(); delete this.cine[k]; } } }
    clearProps() { for (const p of this.props) { if (p.parent) p.parent.remove(p); p.traverse && p.traverse(o => { if (o.geometry) o.geometry.dispose(); }); } this.props = []; }
    actor(key, rig, pos, yaw, o) {
      o = o || {}; if (this.cine[key]) this.cine[key].rig.dispose();
      const g = this.game, y = o.fixed ? pos.y : g.world.groundY(pos.x, pos.z, (pos.y || 30) + 3);
      rig.root.position.set(pos.x, y, pos.z); rig.face(yaw || 0, true); g.scene.add(rig.root); if (rig.setNameVisible) rig.setNameVisible(false);
      return (this.cine[key] = { rig, pos: V3(pos.x, y, pos.z), goal: null, speed: o.speed || 3, fixed: !!o.fixed, fly: null });
    }
    char(id) { // story character rigs
      if (id === 'dat') return G.createUltraManDat({ name: 'Đạt — ULTRA-MAN' });
      if (id === 'datL') return G.createLuffyDat();
      if (id === 'son') { const r = G.createZoroP2({ name: 'Sơn' }); r.flying = false; return r; }
      if (id === 'mrx') return new G.GlbRig('MrX_Phase1', { name: 'Mr. X', scale: 0.9, height: 3, brighten: 0.45 });
      if (id === 'soldier') return G.createUSSoldier({ name: 'Lính' });
      const spec = id === 'chon' ? 'chon2' : id, c = new G.Character(spec, { name: { don: 'Dôn', lon: 'Lôn', nhon: 'Nhôn', chon: 'Chôn' }[id] || id });
      if (id !== 'lon' || this.p4.ch >= 6) c.setArmor && c.setArmor('diamond');
      if (id === 'nhon') { c.setWeapon(G.I.DIAMOND_SWORD); c.setShield && c.setShield('diamond'); } else if (id !== 'lon') c.setWeapon(G.I.BOW); else c.setWeapon(G.I.DIAMOND_SWORD);
      return c;
    }
    person(name, coat, skin) { return G.createVillager(name, coat || '#33415e', skin || '#e0b896', { seed: name.length * 17 }); }
    flyIn(key, to, dur, onLand) { const a = this.cine[key]; if (!a) return; a.fixed = true; a.fly = { from: a.pos.clone(), to: to.clone(), t: 0, dur, onLand }; }
    updateCine(dt) {
      const g = this.game;
      for (const k in this.cine) {
        const a = this.cine[k]; let sp = 0;
        if (a.fly) { const f = a.fly; f.t += dt; const e = G.smooth(Math.min(1, f.t / f.dur)); a.pos.lerpVectors(f.from, f.to, e); if (f.arc) a.pos.y += Math.sin(e * Math.PI) * f.arc; if (f.t >= f.dur) { a.fly = null; if (!f.keepFixed) a.fixed = false; if (f.onLand) f.onLand(); } sp = 0; if (a.rig.root) a.rig.face(Math.atan2(f.to.x - f.from.x, f.to.z - f.from.z)); }
        else if (a.goal) { const dx = a.goal.x - a.pos.x, dz = a.goal.z - a.pos.z, d = Math.hypot(dx, dz); if (d > 0.2) { const s = Math.min(d, a.speed * dt); a.pos.x += dx / d * s; a.pos.z += dz / d * s; a.rig.face(Math.atan2(dx, dz)); sp = a.speed; } else { a.goal = null; if (a.onArrive) { const fn = a.onArrive; a.onArrive = null; fn(); } } }
        if (!a.fixed) a.pos.y += (g.world.groundY(a.pos.x, a.pos.z, a.pos.y + 2) - a.pos.y) * Math.min(1, dt * 10);
        a.rig.root.position.copy(a.pos); a.rig.update(dt, sp);
      }
    }
    tween(dur, fn) { this.fx.push({ t: 0, update: (dt, s) => { s.t += dt; fn(Math.min(1, s.t / dur)); return s.t < dur; } }); }
    night(on) { // evening light on the current map (restored by switchWorld)
      const g = this.game;
      if (on) { if (!this._night) this._night = { sky: g.skyColor.clone(), h: g.envHemi, s: g.envSun }; g.skyColor.set('#1b2236'); g.envHemi = 0.75; g.envSun = 0.3; g.cloudMat.opacity = 0.35; }
      else if (this._night) { g.skyColor.copy(this._night.sky); g.envHemi = this._night.h; g.envSun = this._night.s; g.cloudMat.opacity = 0.85; this._night = null; }
    }
    // ---- moving between the three maps
    // o (optional, [Đợt 2 – A2-5/8]): { prep: () => create the chapter's actors / party / props, cam: {pos, look} of the first cutscene shot }.
    // prep runs while the loading screen still covers everything, then shaders + textures are compiled/uploaded with that camera, and only then the
    // screen opens (before: actors were created after the fade-in had started, and shaders compiled in front of the player).
    async goWorld(id, pos, yaw, text, o) {
      const g = this.game; g._travelling = true; g.input.reset(); g.ui.fade(true, 0.4); await wait(450);
      G.$('loading').classList.add('show'); G.$('loadText').textContent = text || 'Đang chuyển cảnh...'; G.$('loadFill').style.width = '60%'; await g.frame();
      try {
        this.night(false);
        if (!g.worlds[id] || !this.loaded[id]) {
          if (id === 'vietnam') { await g.ensureVietnam(); g.resetVietnamWorld(g.state); }
          if (id === 'hanoi') { await g.ensureHanoi(); g.resetHanoiWorld(g.state); }
          if (id === 'truongsa') { await g.ensureTruongSa(g.state); g.resetTruongSaWorld(g.state); }
          this.loaded[id] = true;
        }
        g.switchWorld(id); g.state.world = id; g.npcs.clear(); g.player.teleport(pos, yaw); g.state.playerPosition = null;
        for (let i = 0; i < 6; i++) g.world.updateDirty(pos.x, pos.z, 6);
        if (o && o.prep) await g.a2Stage(() => o.prep(), { black: true, keepBlack: true, cam: o.cam });
        else await g.a2WarmLoad({ text: 'Biên dịch đồ hoạ…', frameFirst: true });
      } catch (e) { console.error(e); g.ui.toast('Không thể chuyển vùng: ' + e.message); }
      g._a2EnterAt = performance.now();
      G.$('loading').classList.remove('show'); g.ui.fade(false, 0.6); g._travelling = false;
    }
    at(id) { const a = this.T(id); return P(a[0] + 0.5, a[1], a[2] + 0.5); }
    T(id) { return (TS().anchors || {})[id]; }
    setPlayer(key) { const g = this.game; g.player.setCharacter(key); this.s.character = key; if (g.player.char) g.player.char.root.visible = true; g.updatePlayerGear(); }
    gear() { const g = this.game, inv = g.inventory, I = G.I; for (const [id, n] of [[I.DIAMOND_SWORD, 1], [I.DIAMOND_ARMOR, 1], [I.BOW, 1], [I.ARROW, 64], [I.BREAD, 8]]) if (!inv.count(id)) inv.add(id, n, true); inv.select(0); g.player.maxHp = 40; g.player.hp = 40; }
    wp(x, y, z) { this.game.ui.waypoint(P(x, y, z)); }
    near(x, z, r) { const p = this.game.player.pos; return Math.hypot(p.x - x, p.z - z) < r; }
    party(ids, offs) { // party followers (NPCs that follow the player)
      const g = this.game, P0 = g.player.pos;
      ids.forEach((id, i) => { const o = offs[i] || [i * 1.5 - 1.5, 2]; const n = g.npcs.add('p4' + id, this.char(id), P(P0.x + o[0], P0.y, P0.z + o[1]), { mode: 'follow', speed: 3.4, onTalk: () => this.talkParty(id) }); n.followTarget = g.player.pos; n.followOffset = { x: o[0], z: o[1] }; if (n.char.setNameVisible) n.char.setNameVisible(true); });
    }
    talkParty(id) {
      const L = { nhon: ['Câu đố hôm nay: cái gì càng ăn càng đói? ...Tao. Tao đó.', 'Lôn đâu rồi nhỉ...'], chon: ['Tao lo hậu cần: bánh mì, nước, và... thêm bánh mì.', 'Miễn đừng bắt tao trả tiền là được.'], don: ['Đi thôi, đừng để Lôn chờ.'], son: ['Tập trung.'], dat: ['Giáp này xịn thật đó mày!'], lon: ['Cảm ơn tụi bay đã tới.'] }[id] || ['...'];
      this.say([{ s: id === 'chon' ? 'chon2' : id, t: L[Math.floor(Math.random() * L.length)] }]);
    }
    letter(show) { // the revenge letter, full screen
      let el = document.getElementById('p4Letter');
      if (!show) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('div'); el.id = 'p4Letter'; document.body.appendChild(el); }
      el.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:60;pointer-events:none;background:rgba(0,0,0,.55)';
      el.innerHTML = '<div style="background:#efe6cf;color:#2a1a10;padding:34px 46px;max-width:560px;box-shadow:0 12px 40px #000;transform:rotate(-1.5deg);font:600 30px/1.4 Georgia,serif;text-align:center;border:1px solid #b9a27a">"Tao chưa quên mối thù đó đâu."<div style="font:14px Arial;color:#6a5a40;margin-top:14px">— không ký tên —</div></div>';
    }
    endScreen() {
      const el = document.createElement('div'); el.id = 'p4End';
      el.style.cssText = 'position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(#0d1420,#000);color:#fff;text-align:center;font-family:inherit';
      el.innerHTML = '<div style="letter-spacing:6px;color:#8ffaff;font-size:15px">DÔN & LÔN</div><div style="font-size:46px;font-weight:900;letter-spacing:4px;margin:8px 0">END OF PART IV</div><div style="font-size:18px;color:#ffd27a">ULTRA-MAN — THE TRƯỜNG SA INCIDENT</div><div style="margin:22px 0 6px;color:#9ab">TO BE CONTINUED...</div><div style="display:flex;gap:10px;margin-top:22px"><button id="p4EndRoam" class="mc-btn">🌊 Ở lại Trường Sa</button><button id="p4EndMenu" class="mc-btn">⌂ Về menu chính</button></div>';
      document.body.appendChild(el);
      el.querySelector('#p4EndMenu').onclick = () => { el.remove(); this.game.toMenu(); };
      el.querySelector('#p4EndRoam').onclick = () => { el.remove(); this.game.lockSoon(); };
    }

    // ---------------------------------------------------------------- quests
    registerQuests() {
      const g = this.game, Q = d => g.quests.register(d);
      Q({ id: 'p4_basement', title: 'Thăm dò khu vực tầng hầm', desc: 'Cầu thang phòng kỹ thuật cạnh sân trường dẫn xuống tầng hầm. Đi theo điểm đánh dấu.', check: () => { const S = VN().surveil, p = g.player.pos; return p.y < S.y1 && p.x > S.x0 && p.x < S.x1 && p.z > S.z0 && p.z < S.z1; }, next: () => this.ch1Room() });
      Q({ id: 'p4_letter', title: 'Xem tờ giấy trên bàn', desc: 'Lại gần chiếc bàn giữa phòng và nhấn E.', key: 'p4:letter', next: () => this.ch1Taken() });
      Q({ id: 'p4_market', title: 'Đi chợ An Hòa', desc: 'Ghé 3 sạp trong chợ: bánh mì, nước mía, bún riêu (tới gần cô bán hàng, nhấn E).', key: 'p4:stall', goal: 3, unique: false, next: () => this.ch2Evening() });
      Q({ id: 'p4_search', title: 'Tìm Lôn trong khuôn viên trường', desc: 'Quay lại trường, hỏi thầy trực khu nội trú (nhà khách hai tầng).', key: 'p4:teacher', next: () => this.ch2Call() });
      Q({ id: 'p4_gate', title: 'Gặp Sơn ở cổng chính', desc: 'Sơn đang chờ ở cổng hội trường.', check: () => this.near(64.5, 39, 4), next: () => this.ch3Gate() });
      Q({ id: 'p4_meeting', title: 'Vào phòng họp khẩn cấp', desc: 'Qua sảnh lớn, vào phòng họp phía trong.', check: () => this.near(64.5, 66, 6) && g.player.pos.z > 58, next: () => this.ch3Meeting() });
      Q({ id: 'p4_camera', title: 'Đánh bại Camera Man', desc: 'Đạt (ULTRA-MAN) cùng Sơn. Q: bốc cột sắt · G: ném cột · R: Drone Airstrike · X: Ultra Flight · chuột trái: Ultra Axe · H: mặt nạ. Quay mặt đi khi ống kính lóe sáng!', key: 'p4:camera', next: () => this.ch4After() });
      Q({ id: 'p4_hall', title: 'Tiến vào Khu D — Trung tâm nghiên cứu', desc: 'Theo con đường bê tông phía đông tới cửa phía nam của đại sảnh.', check: () => { const p = g.player.pos; return p.x > 126 && p.x < 150 && p.z > 70 && p.z < 100; }, next: () => this.ch5Talos() });
      Q({ id: 'p4_talos', title: 'Mr. X – T-A.L.O.S.', desc: 'Cầm cự, dùng thiết bị gây nhiễu (E) và đánh bại hình thái giáp của Mr. X.', key: 'p4:talos', next: () => this.startChapter(6) });
      Q({ id: 'p4_cell', title: 'Giải cứu Lôn', desc: 'Khu giam giữ ở Khu C (phía tây đảo). Mở song sắt buồng giam (E).', key: 'p4:cell', next: () => this.ch6Rescued() });
      Q({ id: 'p4_armor', title: 'Thử bộ giáp mới', desc: 'Dùng thử R (Song Hỏa Pulse) và Z (lướt). H: mũ giáp.', key: ['p4:armorTry:pulse', 'p4:armorTry:dash'], goal: 2, unique: true, next: () => this.ch6Ready() });
      Q({ id: 'p4_lift', title: 'Xuống tầng sâu nhất', desc: 'Thang máy ở góc đông nam đại sảnh Khu D (nhấn E).', key: 'p4:lift', next: () => this.ch7Door() });
      Q({ id: 'p4_tvman', title: 'TV MAN: The Final Screen', desc: 'Cả đội phối hợp: phá màn hình phụ, đánh vào lõi khi lộ ra, phá trạm phát sóng khi hắn phát sóng cuối.', key: 'p4:tvman', next: () => this.startChapter(8) });
    }

    // ---------------------------------------------------------------- flow
    begin(how) {
      const s = this.s; if (!s.part4) s.part4 = G.part4Defaults();
      this.gear(); this.flags.vnSurveillance = true; // the Part 4 basement scene replaces the free-roam discovery
      if (how === 'new' || !s.part4) return this.startChapter(0, true);
      if (s.part4.ended) return this.startChapter(8, true, true);
      return this.startChapter(s.part4.ch || 0, true);
    }
    async startChapter(n, fresh, roam) {
      const g = this.game; this.cleanup();
      this.p4.ch = n; this.p4.maxCh = Math.max(this.p4.maxCh || 0, n); g.state.activeQuest = null;
      const c = CH[n]; g.saveNow && g.saveNow('p4chapter');
      try { await this['ch' + n](roam); } catch (e) { console.error('[part4 ch' + n + ']', e); g.ui.toast('Lỗi chương ' + n + ': ' + e.message); }
      if (c && !roam) g.ui.chapterCard('PHẦN 4 · ' + c.label.toUpperCase(), c.title, c.sub);
      g.ui.updateQuest();
    }
    quest(id) { const g = this.game, i = g.state.completedQuests.indexOf(id); if (i >= 0) g.state.completedQuests.splice(i, 1); delete g.state.questProgress[id]; delete g.state.questProgress[id + '_set']; g.quests.start(id); }

    // ================================================================ PROLOGUE — the armour
    async ch0() {
      const g = this.game, F = HN().floor;
      const rack = P(89.5, F + 1, 93), dpos = P(89, F + 1, 101.5), spos = P(92.5, F + 1, 101), lab = P(89, F, 95.5);
      let suit, datL, son;
      await this.goWorld('hanoi', P(88.5, F + 1, 102.5), Math.PI, 'Khu nghiên cứu — Hà Nội...', { cam: { pos: [lab.x + 7, lab.y + 8, lab.z + 6], look: [lab.x, lab.y + 2, lab.z - 1] }, prep: () => { // [Đợt 2] actors made behind the loading screen
        this.setPlayer('don'); g.player.char.root.visible = false;
        suit = this.actor('suit', this.char('dat'), rack, 0); suit.rig.setHelmet && suit.rig.setHelmet(false, true); suit.rig.kneel = false;
        for (const m of suit.rig.mats) if (m.emissive) { m.userData.dim = m.emissiveIntensity; m.emissiveIntensity = 0.05; }
        datL = this.actor('datL', this.char('datL'), dpos, Math.PI); son = this.actor('son', this.char('son'), spos, Math.PI);
      } });
      g.cutscene.play([
        { cam: { pos: [lab.x + 7, lab.y + 8, lab.z + 6], look: [lab.x, lab.y + 2, lab.z - 1] } },
        { title: 'Prologue — Bộ giáp ULTRA-MAN', show: 3 },
        { cam: { pos: [lab.x + 5.5, lab.y + 3.4, lab.z + 1], look: [rack.x, rack.y + 2.2, rack.z] }, dur: 3 },
        { say: [
          { s: 'narrator', t: 'Sau sự kiện ở đảo Resident Evil 4, quân đội thu giữ toàn bộ công nghệ dưới khu công nghiệp. Đạt và Sơn được giữ lại để kiểm tra.' },
          { s: 'dat', t: 'Ê Sơn... cái thùng này niêm phong ghi "U.M". Iron Man giấu cái gì trong đây vậy?' },
          { fn: () => { son.rig.trigger && son.rig.trigger('cast', 1.2); } },
          { s: 'son', t: 'Dự án ULTRA-MAN. Một bộ giáp tối tân hắn chế tạo dưới khu công nghiệp. Chưa từng được đem ra trận.' },
          { s: 'dat', t: 'Nhìn cái size này... sao giống may đo cho tao vậy trời?' },
          { s: 'son', t: 'Dữ liệu tương thích: trùng gần hết với số đo của mày. ...Thôi được. Bộ này giao cho mày.' },
          { s: 'dat', t: 'THẬT HẢ?!' }
        ] },
        { fx: () => { datL.goal = P(rack.x, rack.y, rack.z + 1.6); datL.speed = 2.4; } },
        { wait: 2.6 },
        { fx: () => { // suit up: Luffy Đạt steps in, the armour wakes (cyan core, helmet closes)
          datL.rig.root.visible = false; suit.rig.trigger('armorActivation', 1.2); for (const m of suit.rig.mats) if (m.emissive && m.userData.dim != null) m.emissiveIntensity = m.userData.dim;
          if (g.ultraVFX) g.ultraVFX.armorActivation(V3(rack.x, rack.y + 1.6, rack.z)); g.audio.play('songhoa'); g.cameraShake(0.15, 0.4);
          this.later(0.9, () => { suit.rig.trigger('helmetClose', 0.42); g.audio.play('reloadDone'); }); } },
        { cam: { pos: [rack.x + 2, rack.y + 2.6, rack.z + 4], look: [rack.x, rack.y + 2.2, rack.z] }, dur: 1.2 },
        { wait: 1.2 },
        { say: [{ s: 'narrator', t: 'Hệ thống khởi động. Lõi năng lượng trên ngực sáng màu cyan, mũ bảo hiểm tự động đóng lại.' }, { s: 'dat', t: 'Ôi trời ơi... tao cảm thấy mình bay được luôn đó!' }, { s: 'son', t: 'Ê, bình tĩnh thôi! Mày mới mặc thử lần đầu đấy!' }, { s: 'dat', t: 'Yên tâm, tao kiểm soát được!' }] },
        { fx: () => { // a wobbly first flight around the yard and a near-crash into the research equipment
          suit.rig.trigger('flightStart', 1.0); suit.fixed = true; g.audio.play('heli');
          const a = V3(rack.x, rack.y, rack.z + 2), b = V3(rack.x - 6, rack.y + 5, rack.z + 9), c = V3(rack.x + 7, rack.y + 4, rack.z + 8), d = V3(rack.x + 3.5, rack.y + 1, rack.z - 2.5);
          suit.fly = { from: a, to: b, t: 0, dur: 1.2, keepFixed: true, onLand: () => { suit.fly = { from: b, to: c, t: 0, dur: 1.3, keepFixed: true, onLand: () => { suit.fly = { from: c, to: d, t: 0, dur: 0.8, keepFixed: true, onLand: () => { g.audio.play('hitArmor'); g.cameraShake(0.25, 0.4); suit.rig.trigger('hit', 0.5); suit.rig.trigger('flightLand', 0.9); suit.fixed = false; } }; } }; } }; } },
        { cam: { pos: [rack.x + 9, rack.y + 5, rack.z + 14], look: [rack.x, rack.y + 3, rack.z + 4] }, dur: 1.4 },
        { wait: 2.4 },
        { say: [{ s: 'narrator', t: 'Một giây sau, Đạt suýt đâm thẳng vào thiết bị nghiên cứu.' }, { s: 'son', t: 'KIỂM SOÁT CỦA MÀY ĐẤY À?' }, { s: 'dat', t: '...Lần đầu ai mà chả vậy. Nhưng giáp này xịn thật đó mày!' }, { s: 'narrator', t: 'Bộ giáp đã hoạt động thành công. Trong khi Đạt làm quen với các chức năng mới, bốn người Dôn, Lôn, Nhôn và Chôn được cử tới Đồng Nai.' }] },
        { fade: 'out', dur: 0.8 }, { wait: 0.9 }
      ], () => this.startChapter(1));
    }
    later(t, fn) { this.fx.push({ t: 0, update: (dt, s) => { s.t += dt; if (s.t >= t) { fn(); return false; } return true; } }); }

    // ================================================================ CH 1 — the school basement (play Lôn)
    async ch1() {
      const g = this.game, A = VN().anchors, F = VN().floor; let trio = [];
      await this.goWorld('vietnam', P(64.5, F, 112.5), Math.PI, 'Đồng Nai — Cao đẳng Kỹ thuật – Công nghệ Đai Nồng...', { cam: { pos: [70, F + 5, 104], look: [64.5, F + 1.5, 113] }, prep: () => { // [Đợt 2] player, people and actors made behind the loading screen
        this.setPlayer('lon'); G.vietnamPeople(this.game); this._wpDeep = false;
        trio = [['don', -1.5, 2.2], ['nhon', 1.5, 2.4], ['chon', 0, 3.4]].map(([k, dx, dz]) => this.actor(k, this.char(k), P(64.5 + dx, F, 112.5 + dz), Math.PI));
      } });
      g.cutscene.play([
        { cam: { pos: [70, F + 5, 104], look: [64.5, F + 1.5, 113] } },
        { cam: { pos: [67, F + 2.6, 108.5], look: [64.5, F + 1.6, 113.5] }, dur: 2.5 },
        { say: [
          { s: 'narrator', t: 'Đồng Nai. Phía Mỹ cử bốn người tới một khuôn viên trường để điều tra những dấu vết đáng ngờ về căn cứ ngầm của Salaza.' },
          { s: 'lon', t: 'Khu này yên bình ghê. Tụi bay cứ ra ngoài đường mua gì ăn đi. Tao vào trong trường xem qua một chút rồi ra.' },
          { s: 'don', t: 'Nhớ mua nước cho tao đấy! À không, tao đi mua mà... thôi kệ, mày nhớ ra là được!' },
          { s: 'nhon', t: 'Để tao chọn quán ngon nhất. Câu đố: quán nào ngon nhất? — Quán có người khác trả tiền.' },
          { s: 'chon2', t: 'Miễn đừng bắt tao trả tiền.' }
        ] },
        { fx: () => { trio.forEach((a, i) => { a.goal = P(70 + i * 1.5, F, 128); a.speed = 3; }); } },
        { wait: 1.6 }
      ], () => {
        this.clearCine(); this.quest('p4_basement'); this.wp(A.stair[0] + 0.5, A.stair[1] + 1, A.stair[2] + 0.5);
        g.ui.hint('Lối xuống tầng hầm: cầu thang phòng kỹ thuật cạnh sân. Đi theo điểm đánh dấu.', 5);
      });
    }
    ch1Room() {
      const g = this.game, S = VN().anchors.surveil, R = this.game.vietnamDetails; if (R && R.makePhotos) R.makePhotos();
      g.cutscene.play([
        { cam: { pos: [62, 5.2, 79], look: [54.2, 5.6, 84.5] } },
        { cam: { pos: [58.5, 5.4, 82.5], look: [54.2, 5.7, 84.5] }, dur: 3 },
        { say: [
          { s: 'lon', t: 'Cái gì đây... ảnh của tụi mình?!' },
          { s: 'lon', t: 'Mười năm trước... Đây là lúc tao đánh nhau với Nhôn và Chôn ở đấu trường. Còn đây là Dôn đào mỏ vàng...' },
          { s: 'narrator', t: 'Hàng chục tấm ảnh chụp lén, có cả những khoảnh khắc mà chính họ cũng không còn nhớ rõ. Dây đỏ nối từ mặt người này sang người kia.' }
        ] },
        { cam: { pos: [66.5, 5.0, 79.5], look: [S[0], S[1] + 1, S[2]] }, dur: 2 },
        { say: [{ s: 'lon', t: 'Trên bàn còn một tờ giấy...' }] }
      ], () => {
        this.quest('p4_letter'); this.wp(S[0] + 0.5, S[1] + 2, S[2] + 0.5);
        this.inter = [{ pos: P(S[0] + 0.5, S[1], S[2] + 0.5), r: 2.6, label: 'Đọc tờ giấy trên bàn', action: () => { this.inter = []; g.ui.waypoint(null); this.letter(true); g.audio.play('talk'); setTimeout(() => { this.letter(false); g.quests.notify('p4:letter'); }, 3200); } }];
      });
    }
    ch1Taken() {
      const g = this.game, p = g.player.pos.clone(), yaw = g.player.bodyYaw, behind = P(p.x - Math.sin(yaw) * 2.6, p.y, p.z - Math.cos(yaw) * 2.6);
      const mkX = () => this.actor('mrx', this.char('mrx'), P(behind.x, p.y, behind.z), Math.atan2(p.x - behind.x, p.z - behind.z), { fixed: true });
      // [Đợt 2 – A2-5] Mr. X (a GLB rig) used to be created inside a cutscene step, mid-scene; now made hidden behind the blackout and only shown by that step
      const make = () => { const x = mkX(); x.rig.root.visible = false; };
      const play = () => g.cutscene.play([
        { cam: { pos: [p.x + Math.sin(yaw) * 2.4 + 0.8, p.y + 1.8, p.z + Math.cos(yaw) * 2.4], look: [p.x, p.y + 1.5, p.z] } },
        { say: [{ s: 'lon', t: '"Tao chưa quên mối thù đó đâu."... Là ai? Tại sao lại có ảnh của tụi mình ở đây?' }, { s: 'lon', t: 'Chỗ này không phải nơi lưu trữ bình thường. Phải quay lên báo cho tụi nó ngay.' }] },
        { fx: () => { const x = this.cine.mrx || mkX(); x.rig.root.visible = true; x.rig.root.position.y = p.y; x.pos.y = p.y; g.audio.play('door'); } },
        { cam: { pos: [p.x + Math.sin(yaw) * 3 - Math.cos(yaw) * 2, p.y + 2.2, p.z + Math.cos(yaw) * 3 + Math.sin(yaw) * 2], look: [behind.x, p.y + 2.2, behind.z] }, dur: 1.2 },
        { say: [{ s: 'narrator', t: 'Ngay khi vừa quay người... một bóng người mặc áo đen, cao lớn xuất hiện phía sau.' }] },
        { fx: () => { const x = this.cine.mrx; if (x) x.rig.trigger('punch', 0.4); g.audio.play('hit'); g.cameraShake(0.35, 0.4); if (g.player.char) { g.player.char.kneel = true; g.player.char.trigger('hit'); } } },
        { fade: 'out', dur: 0.25 }, { wait: 0.8 },
        { say: [{ s: 'mrx', t: '...Cuối cùng cũng gặp lại mày.' }, { s: 'narrator', t: 'Mr. X vác Lôn đã bất tỉnh rời khỏi tầng hầm.' }] },
        { wait: 0.6 }
      ], () => { if (g.player.char) g.player.char.kneel = false; this.startChapter(2); });
      g.a2Cine(make, { pos: [p.x + Math.sin(yaw) * 2.4 + 0.8, p.y + 1.8, p.z + Math.cos(yaw) * 2.4], look: [p.x, p.y + 1.5, p.z] }, play);
    }

    // ================================================================ CH 2 — the market and the disappearance (play Dôn)
    async ch2() {
      const g = this.game, F = VN().floor; await this.goWorld('vietnam', P(80.5, F, 150.5), Math.PI, 'Chợ An Hòa — cùng lúc đó...');
      this.setPlayer('don'); G.vietnamPeople(this.game); this.party(['nhon', 'chon'], [[1.6, 1.4], [-1.6, 1.6]]);
      // the market hall's generic vendors/shoppers would steal the E key (talk has priority over objects): clear the hall
      for (const n of g.npcs.list.slice()) if (n.vn && n.pos.x > 65 && n.pos.x < 95 && n.pos.z > 148 && n.pos.z < 188) g.npcs.remove(n.id);
      // three quest vendors standing in the gaps between the real stall tables (west row x70–73, east row x86–89)
      const stalls = [[73.2, 160.5, 'Bánh mì', [{ s: 'don', t: 'Ê, nhìn kìa! Có đồ ngon!' }, { s: 'vendor', t: 'Bánh mì thịt nướng nè con, nóng giòn!' }, { s: 'nhon', t: 'Đi thôi, hôm nay tao bao!' }, { s: 'chon2', t: 'Thật không đấy? Tao ghi âm lại nhé!' }, { s: 'nhon', t: 'Khoan... tao nói là tao bao một nửa!' }]],
        [85.8, 168.5, 'Nước mía', [{ s: 'vendor', t: 'Nước mía mát lạnh đây, ly lớn ly nhỏ!' }, { s: 'don', t: 'Ba ly lớn! Lôn dặn mua nước... à không, tao dặn nó. Thôi mua bốn ly.' }, { s: 'chon2', t: 'Ly thứ tư để tao giữ hộ Lôn. Giữ trong bụng.' }]],
        [73.2, 176.5, 'Bún riêu', [{ s: 'vendor', t: 'Bún riêu nóng hổi, ăn một tô không mấy đứa?' }, { s: 'nhon', t: 'Câu đố: món gì càng ăn càng muốn ăn thêm?' }, { s: 'don', t: 'Món người khác trả tiền!' }, { s: 'chon2', t: 'Tô thứ hai tính cho Nhôn, nó bao một nửa mà.' }]]];
      const coats = ['#c0582a', '#2a8a5a', '#a03a5a'], buy = [() => g.inventory.add(G.I.BREAD, 3), () => g.ui.toast('Đã mua: 4 ly nước mía'), () => g.ui.toast('Đã ăn: 3 tô bún riêu')];
      this._stalls = {};
      stalls.forEach(([x, z, name, lines], i) => {
        const v = this.person('Cô bán ' + name.toLowerCase(), coats[i], '#e0b896'), id = 'p4vendor' + i;
        const n = g.npcs.add(id, v, P(x, F, z), { mode: 'idle', onTalk: () => {
          if (this._stalls[i]) { this.say([{ s: 'vendor', t: 'Ăn ngon thì lần sau ghé nữa nghe mấy đứa!' }]); return; }
          this._stalls[i] = true; g.ui.waypoint(null);
          this.say(lines, () => { buy[i](); g.audio.play('pickup'); g.quests.notify('p4:stall'); const nx = stalls.findIndex((s, k) => !this._stalls[k]); if (nx >= 0) this.wp(stalls[nx][0], F + 2.4, stalls[nx][1]); });
        } });
        n.char.face(x < 80 ? Math.PI / 2 : -Math.PI / 2, true); n.yaw = x < 80 ? Math.PI / 2 : -Math.PI / 2; if (v.setNameVisible) v.setNameVisible(true);
      });
      this.inter = []; this.quest('p4_market'); this.wp(stalls[0][0], F + 2.4, stalls[0][1]);
      g.ui.hint('Ghé 3 sạp: tới gần cô bán hàng và nhấn E để mua.', 5);
    }
    ch2Evening() {
      const g = this.game, F = VN().floor, p = g.player.pos.clone();
      this.night(true);
      g.cutscene.play([
        { cam: { pos: [p.x + 5, p.y + 4, p.z + 6], look: [p.x, p.y + 1.5, p.z] } },
        { say: [{ s: 'narrator', t: 'Ba người đi hết sạp này đến sạp khác, mải ăn uống và nói chuyện mà không để ý thời gian. Trời dần tối.' }, { s: 'don', t: 'Ủa... Lôn đâu?' }, { s: 'nhon', t: 'Nó vào trường từ chiều mà?' }, { s: 'chon2', t: 'Khoan... chẳng lẽ nó vẫn còn ở trong đó?' }, { s: 'don', t: 'Không giống nó chút nào. Quay lại trường, NGAY.' }] }
      ], () => {
        const A = VN().anchors.house; this.quest('p4_search'); this._taught = false;
        // any campus teacher the player talks to now points them to the boarding-house teacher (never a dead E press)
        for (const n of g.npcs.list) if (n.vn && /^(Thầy|Cô) /.test(n.name || '') && !/bán/.test(n.name || '')) n.onTalk = () => this.teacherTalk();
        const t = this.person('Thầy trực nội trú', '#33415e', '#d8a888'); const n = g.npcs.add('p4teacher', t, P(A[0] + 4.5, F, A[2] + 6.5), { mode: 'idle', onTalk: () => this.teacherTalk() }); if (t.setNameVisible) t.setNameVisible(true);
        this.wp(A[0] + 4.5, F + 2, A[2] + 6.5); g.ui.hint('Hỏi thầy trực khu nội trú ở nhà khách hai tầng (nhấn E để nói chuyện).', 5);
      });
    }
    teacherTalk() {
      const g = this.game; if (this._taught) return; this._taught = true;
      this.say([
        { s: 'don', t: 'Thầy ơi, chiều nay thầy có thấy một người tên Lôn đi qua đây không ạ?' },
        { s: 'teacher', t: 'À... hình như chiều nay thầy thấy một người mặc áo đen, cao lớn, vác một người đi ra khỏi khu vực phía sau trường. Thầy cũng không rõ người đó là ai.' },
        { s: 'nhon', t: 'Áo đen... cao lớn...' },
        { s: 'chon2', t: 'Không ổn rồi. Chắc chắn có chuyện xảy ra!' }
      ], () => g.quests.notify('p4:teacher'));
    }
    ch2Call() {
      const g = this.game, p = g.player.pos.clone();
      g.cutscene.play([
        { cam: { pos: [p.x + 4, p.y + 3, p.z + 5], look: [p.x, p.y + 1.4, p.z] } },
        { say: [{ s: 'narrator', t: 'Ba người lập tức liên hệ với phía quân đội và báo cáo sự việc. Không lâu sau, điện thoại của Dôn đổ chuông.' }, { s: 'president', t: '(qua điện thoại) Các cháu về Hà Nội ngay. Chúng ta họp khẩn tối nay.' }, { s: 'don', t: '...Là Chủ tịch nước gọi. Đi thôi tụi bay.' }] },
        { fade: 'out', dur: 0.8 }, { wait: 0.9 }
      ], () => this.startChapter(3));
    }

    // ================================================================ CH 3 — Hanoi summit (play Dôn)
    async ch3() {
      const g = this.game, F = HN().floor; await this.goWorld('hanoi', P(64.5, F + 1, 26.5), 0, 'Hà Nội — hội trường họp khẩn...');
      this.setPlayer('don'); this.party(['nhon', 'chon'], [[1.6, -1.4], [-1.6, -1.6]]);
      const son = g.npcs.add('p4son', this.char('son'), P(64.5, F + 1, 40.5), { mode: 'idle', onTalk: () => { } }); son.char.face(Math.PI, true); if (son.char.setNameVisible) son.char.setNameVisible(true);
      this.quest('p4_gate'); this.wp(64.5, F + 3, 40.5);
    }
    ch3Gate() {
      const g = this.game, F = HN().floor;
      this.say([
        { s: 'son', t: 'Cuối cùng cũng tới rồi à? Sao mặt đứa nào cũng như mất sổ hộ khẩu vậy?' },
        { s: 'don', t: 'Lôn mất tích rồi!' },
        { s: 'son', t: 'Biết rồi. Tao nghe báo cáo rồi.' },
        { s: 'nhon', t: 'Thế Đạt đâu?' },
        { s: 'son', t: 'Thằng Đạt mới kiếm được quả áo giáp tối tân của Iron Man. Giờ đang phê đú đởn trong khu nghiên cứu rồi.' },
        { s: 'chon2', t: 'Ủa, nó biết dùng chưa?' },
        { s: 'son', t: 'Chưa chắc. Nhưng nó bay được rồi. Tụi bay vô tòa lẹ đi, Chủ tịch nước Nguyễn Thanh Hải Lôn và phía Mỹ đang đợi.' }
      ], () => {
        const s = g.npcs.get('p4son'); if (s) { s.mode = 'goto'; g.npcs.goTo('p4son', 64.5, 60); }
        // the President and the US officer wait at the map screen of the meeting room
        const pr = g.npcs.add('p4president', this.person('Chủ tịch nước', '#262b36', '#d8a888'), P(62, F + 1, 78.5), { mode: 'idle', onTalk: () => { } });
        const of = g.npcs.add('p4officer', G.createUSRep ? G.createUSRep({ name: 'Sĩ quan Mỹ' }) : this.char('soldier'), P(67, F + 1, 78.5), { mode: 'idle', onTalk: () => { } });
        for (const n of [pr, of]) { n.char.face(Math.PI, true); }
        this.quest('p4_meeting'); this.wp(64.5, F + 3, 68);
      });
    }
    ch3Meeting() {
      const g = this.game, F = HN().floor, mapAt = HN().anchors.map, lobby = HN().anchors.lobby;
      for (const id of ['p4nhon', 'p4chon']) { const n = g.npcs.get(id); if (n) n.mode = 'idle'; }
      const mkDat = () => this.actor('dat', this.char('dat'), P(lobby[0] + 0.5, F + 1, lobby[2] + 2), 0);
      const make = () => { const d = mkDat(); d.rig.root.visible = false; }; // [Đợt 2 – A2-5] Đạt (armour rig) is made behind the blackout, shown by the fx step
      const play = () => g.cutscene.play([
        { cam: { pos: [64.5, F + 5, 64], look: [64.5, F + 3, 82] } },
        { cam: { pos: [58, F + 3.2, 70], look: [64.5, F + 2.6, 80] }, dur: 2.5 },
        { say: [
          { s: 'narrator', t: 'Phòng họp khẩn cấp. Chủ tịch nước Nguyễn Thanh Hải Lôn cùng đại diện quân đội Mỹ đã chờ sẵn. Màn hình lớn hiển thị bản đồ Biển Đông.' },
          { s: 'usofficer', t: 'Chúng tôi vừa phát hiện tín hiệu từ thiết bị cá nhân của Lôn. Cậu ấy đang bị đưa tới một cơ sở bí mật gần khu vực quần đảo Trường Sa.' },
          { s: 'don', t: 'Cái gì?!' },
          { s: 'nhon', t: 'Ý ông là nó bị đưa ra giữa biển thật à?' },
          { s: 'chon2', t: 'Không thể nào... mới chiều còn ở trường mà!' },
          { s: 'president', t: 'Chúng ta cần hành động ngay. Không được để Lôn tiếp tục nằm trong tay đối phương. Phải tổ chức nhiệm vụ giải cứu.' }
        ] },
        { fx: () => { // Đạt bursts in through the lobby in the ULTRA-MAN armour
          const d = this.cine.dat || mkDat(); d.rig.root.visible = true; d.goal = P(64.5, F + 1, 70); d.speed = 3.2; g.audio.play('door'); } },
        { cam: { pos: [68, F + 3, 74], look: [64.5, F + 2.4, 62] }, dur: 1.5 },
        { wait: 1.6 },
        { say: [
          { s: 'dat', t: 'Tụi bay nằm lên lưng tao đi, tao bay tới đó luôn! Còn Sơn nó tự phi tới được.' },
          { s: 'don', t: 'Đợi đã! Mày định chở cả ba đứa tao bằng cái lưng đó à?' },
          { s: 'dat', t: 'Giáp tao xịn lắm, yên tâm!' },
          { s: 'son', t: 'Tao đi cùng. Đạt và tao sẽ tới đó trước.' },
          { s: 'president', t: 'Các cậu đi trước. Việt Nam và Mỹ sẽ lập tức điều một đội quân thử nghiệm được trang bị công nghệ mới tới hỗ trợ.' },
          { s: 'narrator', t: 'Cuộc họp kết thúc. Nhiệm vụ giải cứu Lôn chính thức bắt đầu.' }
        ] },
        { fade: 'out', dur: 0.8 }, { wait: 0.9 }
      ], () => this.startChapter(4));
      g.a2Cine(make, { pos: [64.5, F + 5, 64], look: [64.5, F + 3, 82] }, play);
    }

    // ================================================================ CH 4 — Trường Sa, TV Man sighted, CAMERA MAN (play Đạt)
    async ch4() {
      const g = this.game, T = TS(), land = P(31.5, 14, 168.5); let dat, riders, son, tvRig; const sea = V3(-20, 30, 190);
      await this.goWorld('truongsa', land, -0.6, 'Biển Đông — tiếp cận đảo Trường Sa...', { cam: { pos: [-30, 34, 205], look: [10, 24, 160] }, prep: () => { // [Đợt 2 – A2-5] 6 rigs + TV Man made behind the loading screen
        this.setPlayer('don'); g.player.char.root.visible = false;
        // the flight: Đạt with the trio on his back, Sơn flying beside him; TV Man stands far away on the research hall
        dat = this.actor('dat', this.char('dat'), sea, 0.6, { fixed: true }); dat.rig.trigger('flightStart', 2); dat.rig.flightMode = true;
        riders = ['don', 'nhon', 'chon'].map((k, i) => { const a = this.actor('r' + k, this.char(k), sea, 0.6, { fixed: true }); a.ride = [(i - 1) * 0.55, 2.0 + i * 0.05, -0.9 - i * 0.2]; return a; });
        son = this.actor('son', this.char('son'), V3(sea.x + 3, sea.y + 1, sea.z), 0.6, { fixed: true });
        tvRig = G.createTVMan ? G.createTVMan({}) : null; if (tvRig) { tvRig.root.position.set(150, 28, 62); tvRig.face(-2.3, true); if (tvRig.setScreen) tvRig.setScreen('face'); g.scene.add(tvRig.root); this.tvFar = tvRig; }
      } });
      const tA = V3(10, 26, 175), tB = V3(land.x + 1, land.y + 0.2, land.z);
      const follow = () => { for (const r of riders) { const o = r.ride, yaw = dat.rig.yaw || 0.6; r.pos.set(dat.pos.x + Math.cos(yaw) * o[0] + Math.sin(yaw) * o[2], dat.pos.y + o[1], dat.pos.z - Math.sin(yaw) * o[0] + Math.cos(yaw) * o[2]); r.rig.kneel = true; } son.pos.set(dat.pos.x + 3.2, dat.pos.y + 0.8, dat.pos.z + 1); };
      this.fx.push({ update: () => { follow(); if (this.tvFar) this.tvFar.update(1 / 60, 0); return !!this.cine.dat && this.p4.ch === 4 && !this._landed; } });
      dat.fly = { from: sea, to: tA, t: 0, dur: 5.5, keepFixed: true };
      g.cutscene.play([
        { cam: { pos: [-30, 34, 205], look: [10, 24, 160] } },
        { cam: { pos: [0, 30, 192], look: [20, 26, 172] }, dur: 5 },
        { say: [{ s: 'narrator', t: 'Đạt và Sơn bay tới trước. Dôn, Nhôn và Chôn bám trên lưng bộ giáp ULTRA-MAN nhờ hệ thống hỗ trợ tải trọng.' }, { s: 'dat', t: 'Kích hoạt HUD. Phóng đại hình ảnh...' }] },
        { fx: () => { this.camDrive = null; } },
        { cam: { pos: [118, 34, 92], look: [150, 33, 62] }, dur: 0.01 },
        { cam: { pos: [126, 33, 84], look: [150, 33, 62] }, dur: 3 },
        { say: [
          { s: 'narrator', t: 'Từ xa, họ thấy một công trình nghiên cứu lớn... và một người máy khổng lồ đứng gần đó, trên đầu là một chiếc màn hình TV cực lớn.' },
          { s: 'don', t: 'Thằng này nghiện TV à?' },
          { s: 'dat', t: 'Tao vừa search trên Wiki thì thằng này tên là TV MAN... Sao tên gì lạ vậy trời?' },
          { s: 'nhon', t: 'Người máy có màn hình TV trên đầu mà tên TV Man, lạ chỗ nào?' },
          { s: 'chon2', t: 'Ít nhất còn dễ nhớ hơn mày!' },
          { s: 'son', t: 'Có nhiều thiết bị bảo vệ quanh đó. Hạ cánh ở chỗ khuất đi.' }
        ] },
        { fx: () => { if (this.tvFar) { this.tvFar.dispose(); this.tvFar = null; } dat.fly = { from: dat.pos.clone(), to: V3(tB.x, tB.y, tB.z), t: 0, dur: 2.2, onLand: () => { dat.rig.trigger('flightLand', 0.9); dat.rig.flightMode = false; g.audio.play('quake'); this._landed = true; riders.forEach((r, i) => { r.rig.kneel = false; r.fixed = false; r.pos.set(tB.x - 2 + i * 2, tB.y, tB.z + 2.5); }); son.fixed = false; son.pos.set(tB.x + 2.6, tB.y, tB.z - 0.5); } }; } },
        { cam: { pos: [land.x + 9, land.y + 5, land.z + 7], look: [land.x, land.y + 1.5, land.z] }, dur: 2.2 },
        { wait: 0.4 },
        { say: [{ s: 'narrator', t: 'Đạt hạ cánh ở một bãi cát khuất tầm nhìn. Người chơi chuyển sang điều khiển ĐẠT.' }] }
      ], () => this.ch4Camera());
    }
    ch4Camera() {
      if (!this._landed && this.cine.dat) { // [C] the flight cutscene was skipped before Đạt landed: land him (and drop the riders) on the sand now
        const d = this.cine.dat, tB = V3(32.5, 14.2, 168.5), f = d.fly; d.fly = null; d.pos.copy(tB); // [C] tB of ch4 (landing + (1, 0.2, 0))
        if (f && f.onLand && f.to.distanceTo(tB) < 0.5) f.onLand(); // [C] the scripted landing (riders, Sơn, quake)
        else { if (d.rig) d.rig.flightMode = false; this._landed = true; ['rdon', 'rnhon', 'rchon'].forEach((k, i) => { const r = this.cine[k]; if (r) { if (r.rig) r.rig.kneel = false; r.fixed = false; r.pos.set(tB.x - 2 + i * 2, tB.y, tB.z + 2.5); } }); const sn = this.cine.son; if (sn) { sn.fixed = false; sn.pos.set(tB.x + 2.6, tB.y, tB.z - 0.5); } } // [C]
      }
      const g = this.game, land = this.cine.dat ? this.cine.dat.pos.clone() : V3(31.5, 14, 168.5);
      const cmAt = V3(land.x + 9, 0, land.z - 9); cmAt.y = g.world.groundY(cmAt.x, cmAt.z, 30);
      let cm = null; // [Đợt 2 – A2-5] the Camera Man rig is made behind a blackout and compiled before the scene starts
      const make = () => { cm = G.createCameraMan ? this.actor('cm', G.createCameraMan({}), P(cmAt.x, cmAt.y + 9, cmAt.z), Math.atan2(land.x - cmAt.x, land.z - cmAt.z), { fixed: true }) : null; if (cm) { cm.rig.hover = 0; this.flyIn('cm', V3(cmAt.x, cmAt.y, cmAt.z), 1.4, () => { g.audio.play('quake'); }); } };
      const play = () => g.cutscene.play([
        { cam: { pos: [land.x + 3, land.y + 2.4, land.z + 5], look: [cmAt.x, cmAt.y + 3, cmAt.z] }, dur: 1.4 },
        { wait: 0.4 },
        { say: [
          { s: 'cameraman', t: 'CÁC NGƯƠI LÀ AI?!' },
          { fn: () => { if (cm && cm.rig.trigger) cm.rig.trigger('taunt', 1); g.audio.play('reloadDone'); } },
          { s: 'cameraman', t: 'Không có lệnh thì không ai được phép đi vào đây! Khuôn mặt đã được ghi hình... đang đối chiếu dữ liệu...' },
          { s: 'dat', t: 'Ủa, tụi tao đi lạc vào phim trường à?' },
          { s: 'son', t: 'Đừng có đùa nữa. Nó đang khóa mục tiêu rồi.' },
          { s: 'dat', t: 'Tụi bay vào trong cứu Lôn đi. Ở ngoài này để tao với Sơn lo!' },
          { s: 'don', t: 'Rõ! Nhôn, Chôn — theo tao, đường bê tông phía bắc dẫn tới cổng nghiên cứu!' }
        ] },
        { fx: () => { for (const k of ['rdon', 'rnhon', 'rchon']) { const a = this.cine[k]; if (a) { a.goal = P(56, 14, 128); a.speed = 5; } } } },
        { wait: 1.2 }
      ], () => {
        this.clearCine(['rdon', 'rnhon', 'rchon', 'son', 'cm', 'dat']);
        const F = this.fight, c = V3(cmAt.x - 4, 0, cmAt.z + 4); c.y = g.world.groundY(c.x, c.z, 30);
        F.startFight('camera', { center: c, r: 17, who: 'ĐẠT', onWin: () => g.quests.notify('p4:camera') });
        g.player.teleport(P(land.x, land.y, land.z), Math.atan2(cmAt.x - land.x, cmAt.z - land.z));
        F.dat = new G.TalosDatControl(F); F.dat.on(); this.dat = null;
        F.addSon(P(land.x + 3, land.y, land.z - 1));
        F.boss = F.add(G.CameraManBoss ? new G.CameraManBoss(F, P(cmAt.x, cmAt.y, cmAt.z), { hp: 520 }) : new G.TalosBoss(F, P(cmAt.x, cmAt.y, cmAt.z), new G.TalosRig({})));
        F.checkpoint(); this.quest('p4_camera');
        g.ui.questBanner('MINI BOSS', 'CAMERA MAN', false);
      });
      g.a2Cine(make, { pos: [land.x + 3, land.y + 2.4, land.z + 5], look: [cmAt.x, cmAt.y + 3, cmAt.z] }, play);
    }
    ch4After() {
      const g = this.game, F = this.fight, B = F.boss, bp = B ? B.pos.clone() : g.player.pos.clone(), P0 = g.player.pos.clone();
      const mk = () => { const d = this.actor('dat', this.char('dat'), P0, Math.atan2(bp.x - P0.x, bp.z - P0.z)); const s = F.son; const n = this.actor('son', this.char('son'), s ? s.pos.clone() : V3(P0.x + 2, P0.y, P0.z), 0); return [d, n]; };
      const make = () => { for (const a of mk()) a.rig.root.visible = false; }; // [Đợt 2 – A2-5] both rigs made behind a blackout, shown by the first step
      const play = () => g.cutscene.play([
        { fx: () => { if (F.dat) F.dat.off(); if (!this.cine.dat || !this.cine.son) mk(); for (const k of ['dat', 'son']) this.cine[k].rig.root.visible = true; const s = F.son; if (s) s.rig.root.visible = false; } },
        { cam: { pos: [bp.x + 5, bp.y + 3, bp.z + 5], look: [bp.x, bp.y + 1.4, bp.z] } },
        { say: [
          { s: 'narrator', t: 'Ống kính của Camera Man nứt toác. Đèn REC tắt hẳn.' },
          { s: 'dat', t: 'Hết pin rồi à? Chụp không xin phép thì ráng chịu.' },
          { s: 'son', t: 'Ba đứa kia đã vào được khu nghiên cứu. Đi theo, nhanh lên.' }
        ] },
        { fade: 'out', dur: 0.7 }, { wait: 0.8 }
      ], () => { F.end(); this.startChapter(5); });
      g.a2Cine(make, { pos: [bp.x + 5, bp.y + 3, bp.z + 5], look: [bp.x, bp.y + 1.4, bp.z] }, play);
    }

    // ================================================================ CH 5 — Mr. X & T-A.L.O.S. (talos.js)
    async ch5() {
      const g = this.game; await this.goWorld('truongsa', P(89.5, 16, 58.5), Math.PI / 2, 'Khu nghiên cứu — bên trong...', { cam: { pos: [96, 22, 62], look: [118, 17, 80] }, prep: () => { // [Đợt 2 – A2-6] flesh room + Tillagemon + Mr. X phase 1/2 built and compiled behind the loading screen
        if (G.prebuildTalosLair) G.prebuildTalosLair(g);   /* [C] flesh room from the start of the chapter */
        this.setPlayer('don'); this.party(['nhon', 'chon'], [[1.6, -1.4], [-1.6, -1.6]]);
      } });
      g.cutscene.play([
        { cam: { pos: [96, 22, 62], look: [118, 17, 80] } },
        { say: [{ s: 'narrator', t: 'Bên trong khu nghiên cứu, Dôn, Nhôn và Chôn tiến sâu qua các hành lang. Phòng giam, máy móc, những màn hình nhấp nháy... không khí càng lúc càng đáng sợ.' }, { s: 'don', t: 'Tín hiệu của Lôn mạnh nhất ở phía đông. Đại sảnh Khu D.' }] }
      ], () => { this.quest('p4_hall'); this.wp(138, 18, 100); });
    }
    ch5Talos() {
      const g = this.game; for (const id of ['p4nhon', 'p4chon']) if (g.npcs.get(id)) g.npcs.remove(id);
      this.quest('p4_talos');
      G.startTalosBattle(g, { noCrate: true, onComplete: () => g.quests.notify('p4:talos') });
    }

    // ================================================================ CH 6 — rescue Lôn, his armour (play Dôn → Lôn)
    async ch6() {
      const g = this.game; const cell = this.T('lonCell'), bars = this.T('cellBars'); let lon;
      await this.goWorld('truongsa', P(46.5, 15, 103.5), 0, 'Khu C — khu giam giữ...', { cam: { pos: [52, 20, 100], look: [48, 16, 110] }, prep: () => { // [Đợt 2] party + Lôn made behind the loading screen
        this.setPlayer('don'); this.party(['nhon', 'chon'], [[1.6, -1.4], [-1.6, -1.6]]);
        lon = this.actor('lon', this.char('lon'), P(cell[0] + 1.5, cell[1], cell[2]), -Math.PI / 2); lon.rig.kneel = true; lon.rig.setAnim && lon.rig.setAnim('sad');
      } });
      this.inter = [{ pos: P(bars[0] - 0.5, bars[1], bars[2] + 0.5), r: 2.6, label: 'Mở song sắt buồng giam', action: () => { this.inter = []; this.openBars(); g.quests.notify('p4:cell'); } }];
      g.cutscene.play([
        { cam: { pos: [52, 20, 100], look: [48, 16, 110] } },
        { say: [{ s: 'narrator', t: 'Sau lời khai của Mr. X, quân đội tổ chức rà soát. Dôn, Nhôn và Chôn xuống khu giam giữ có nhiều phòng và thiết bị theo dõi.' }, { s: 'nhon', t: 'Song sắt cuối hành lang bên phải. Có người trong đó!' }] }
      ], () => { this.quest('p4_cell'); this.wp(bars[0] - 0.5, bars[1] + 2, bars[2] + 0.5); });
    }
    openBars() {
      const g = this.game, W = g.world, b = this.T('cellBars');
      for (let z = b[2] - 1; z <= b[2] + 1; z++) for (let y = b[1]; y <= b[1] + 2; y++) W.setStoryBlock ? W.setStoryBlock(b[0], y, z, 0) : W.set(b[0], y, z, 0);
      if (W.relightBox) W.relightBox(b[0] - 2, b[2] - 3, b[0] + 2, b[2] + 3, b[0], b[2]); if (W.markDirtyAround) W.markDirtyAround(b[0], b[2], true);
      g.audio.play('door');
    }
    ch6Rescued() {
      const g = this.game, lon = this.cine.lon, p = lon ? lon.pos.clone() : g.player.pos.clone();
      g.cutscene.play([
        { cam: { pos: [p.x - 4, p.y + 2.2, p.z + 2], look: [p.x, p.y + 1, p.z] } },
        { fx: () => { if (lon) { lon.rig.kneel = false; lon.rig.setAnim && lon.rig.setAnim('idle'); lon.goal = P(p.x - 3, p.y, p.z); lon.speed = 1.6; } } },
        { say: [
          { s: 'don', t: 'Lôn! Cuối cùng cũng tìm thấy mày!' },
          { s: 'lon', t: 'Tụi bay... sao lâu thế?' },
          { s: 'nhon', t: 'Tại có đứa đi mua đồ ăn xong quên mất mày.' },
          { s: 'chon2', t: 'Thôi đừng nhắc chuyện đó nữa!' },
          { s: 'lon', t: 'Dưới trường... tao thấy ảnh của tụi mình từ mười năm trước. Với một bức thư: "Tao chưa quên mối thù đó đâu."' },
          { s: 'don', t: '...Chuyện đó để sau. Ra ngoài trước đã. Trong này còn một thằng TV Man đang chờ chúng ta.' }
        ] },
        { fade: 'out', dur: 0.8 }, { wait: 0.9 }
      ], () => this.ch6Heli());
    }
    async ch6Heli() {
      const g = this.game, land = this.T('landing'), L = P(land[0] + 0.5, land[1], land[2] + 0.5);
      let heli, crate;
      // [Đợt 2 – A2-5] the 6 rigs + helicopter + crate are made while the screen is still black (it was: made after fade(false) had started), compiled, then the scene starts
      const make = () => {
        this.clearCine(); g.npcs.clear(); g.player.teleport(P(L.x + 4, L.y, L.z - 6), Math.PI * 0.9);
        g.player.char.root.visible = false;
        heli = G.Part2StoryManager.prototype.makeHeli.call(null); heli.position.set(L.x, L.y + 26, L.z + 30); g.scene.add(heli); this.props.push(heli);
        const ppl = { lon: [L.x + 3, L.z - 4, 3], don: [L.x + 5.5, L.z - 4.5, 3.2], nhon: [L.x + 2, L.z - 6.2, 2.6], chon: [L.x + 6.5, L.z - 6.4, 3.4], son: [L.x - 1.5, L.z - 4, 2.4], dat: [L.x + 8.5, L.z - 2, 3.6] };
        for (const k in ppl) { const [x, z, y] = ppl[k]; this.actor(k, this.char(k), P(x, L.y + 2, z), Math.atan2(L.x - x, L.z - z)); }
        crate = new THREE.Group(); const m1 = new THREE.MeshStandardMaterial({ color: '#3a4a34', metalness: 0.3, roughness: 0.6 }), m2 = new THREE.MeshBasicMaterial({ color: '#ff7a2a' });
        const cb = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 1.0), m1); cb.position.y = 0.5; crate.add(cb); const st = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.02), m2); st.position.set(0, 0.7, 0.51); crate.add(st);
        crate.position.set(L.x, L.y, L.z - 1.5); crate.visible = false; g.scene.add(crate); this.props.push(crate);
      };
      const play = () => {
        g.ui.fade(false, 0.6);
        this.tween(3.2, k => { const e = G.smooth(k); heli.position.set(L.x, L.y + 26 * (1 - e), L.z + 30 * (1 - e)); heli.rotation.y = Math.PI + 0.4 * (1 - e); /* [C] nose -z: it flies in nose first, tail away from the waiting team */ if (k >= 1) crate.visible = true; });
        g.audio.play('heli');
        g.cutscene.play([
        { cam: { pos: [L.x + 10, L.y + 6, L.z - 12], look: [L.x, L.y + 3, L.z] } },
        { wait: 3.3 },
        { say: [
          { s: 'narrator', t: 'Tại khu tập kết, một chiếc trực thăng quân sự hạ cánh. Đội quân thử nghiệm mang xuống một bộ giáp được tìm thấy trong kho lưu trữ — đã kiểm tra tương thích với cơ thể Lôn.' },
          { s: 'lon', t: 'Đây là cái gì vậy?' },
          { s: 'son', t: 'Bộ giáp mới. Nó được xác định là phù hợp với cơ thể mày. Song Hỏa tao dạy mày vẫn là gốc — bộ giáp này chỉ khuếch đại nó. Mặc thử đi.' }
        ] },
        { keep: true, fx: () => { // Lôn suits up: the player becomes Lôn wearing the armour (lonarmor.js overlay) [C] keep: also when the cutscene is skipped
          crate.visible = false; const a = this.cine.lon; const at = a ? a.pos.clone() : V3(L.x + 3, L.y, L.z - 4); this.clearCine(['lon']);
          g.player.teleport(P(at.x, at.y, at.z), Math.atan2(L.x - at.x, L.z - at.z)); this.setPlayer('lon');
          if (g.enableLonSongHoaArmor) g.enableLonSongHoaArmor(true, false); else this.s.lonSongHoaArmor = true;
          g.player.char.root.visible = true; g.audio.play('songhoa'); g.cameraShake(0.18, 0.4);
          if (g.ultraVFX) { g.ultraVFX.burst(V3(at.x, at.y + 1.2, at.z), '#ff6a19', 26, 4, 1); g.ultraVFX.burst(V3(at.x, at.y + 1.2, at.z), '#26bfff', 26, 4, 1); } } },
        { cam: { pos: [L.x + 6, L.y + 2.4, L.z - 7.5], look: [L.x + 3, L.y + 1.4, L.z - 4] }, dur: 1.2 },
        { wait: 1.4 },
        { say: [
          { s: 'lon', t: 'Ủa... tao cảm giác như được buff bẩn vậy!' },
          { s: 'dat', t: 'Thế mới biết cảm giác của người có giáp xịn!' },
          { s: 'lon', t: 'Yên tâm, tao sẽ không để phí bộ giáp này đâu.' },
          { s: 'son', t: 'Nó giúp mày phòng thủ và di chuyển tốt hơn, nhưng không biến mày thành bất tử. Thử đi rồi xuống tầng sâu.' }
        ] }
      ], () => { this._armorTry = { pulse: false, dash: false }; this.quest('p4_armor'); g.ui.hint('R: Song Hỏa Pulse · Z: Lướt · X: Guard · V: Twin Strike · B: Overdrive · H: mũ giáp', 6); });
      };
      g.a2Cine(make, { pos: [L.x + 10, L.y + 6, L.z - 12], look: [L.x, L.y + 3, L.z] }, play, { black: true });
    }
    ch6Ready() {
      const g = this.game;
      this.say([{ s: 'son', t: 'Tốt. Đội quân thử nghiệm sẽ giữ bãi đáp. Sáu người chúng ta xuống tầng sâu nhất.' }, { s: 'nhon', t: 'Câu đố: TV to nhất thế giới nằm ở đâu? — Dưới đất. Đi thôi.' }], () => this.startChapter(7));
    }

    // ================================================================ CH 7 — TV MAN (play Lôn with the armour)
    async ch7() {
      const g = this.game, lift = this.T('lift'); await this.goWorld('truongsa', P(138.5, 15, 100.5), Math.PI, 'Khu D — thang máy xuống tầng sâu...');
      this.setPlayer('lon'); if (g.enableLonSongHoaArmor) g.enableLonSongHoaArmor(true, false);
      this.party(['don', 'nhon', 'chon'], [[1.6, 1.6], [-1.6, 1.6], [0, 3]]);
      const son = g.npcs.add('p4son', this.char('son'), P(140.5, 15, 102.5), { mode: 'follow', speed: 3.4, onTalk: () => this.talkParty('son') }); son.followTarget = g.player.pos; son.followOffset = { x: 3, z: 2.5 };
      this.inter = [{ pos: P(lift[0] + 0.5, lift[1], lift[2] + 0.5), r: 3.2, label: 'Xuống tầng sâu bằng thang máy', action: () => { this.inter = []; g.quests.notify('p4:lift'); } }];
      this.quest('p4_lift'); this.wp(lift[0] + 0.5, lift[1] + 3, lift[2] + 0.5);
    }
    async ch7Door() {
      const g = this.game, down = this.T('liftDown'), door = this.T('tvDoor'), arena = this.T('tvArena');
      g.ui.fade(true, 0.5); g.audio.play('door'); await wait(600);
      let tv = null;
      // [Đợt 2 – A2-5] 5 rigs + TV Man (6 MB GLB) used to be made in the same frame as cutscene.play, after the fade-in had begun: now behind the blackout, compiled first
      const make = () => {
        g.npcs.clear(); g.player.teleport(P(down[0] + 0.5, down[1], down[2] + 0.5), Math.PI); for (let i = 0; i < 6; i++) g.world.updateDirty(down[0], down[2], 6);
        const team = { don: [-3, 1], nhon: [3, 1], chon: [-1.5, 2.2], son: [1.5, 2.4], dat: [0, 3.6] }; for (const k in team) this.actor(k, this.char(k), P(down[0] + 0.5 + team[k][0], down[1], down[2] + team[k][1]), Math.PI);
        tv = G.createTVMan ? this.actor('tv', G.createTVMan({}), P(arena[0] + 0.5, arena[1], arena[2] - 6), 0, { fixed: true }) : null;
        if (tv) { tv.pos.y = arena[1]; tv.rig.root.position.y = arena[1]; if (tv.rig.setScreen) tv.rig.setScreen('off'); }
      };
      const play = () => { g.ui.fade(false, 0.6); g.cutscene.play([
        { cam: { pos: [door[0] + 0.5, door[1] + 3.5, door[2] + 7], look: [door[0] + 0.5, door[1] + 4, door[2]] } },
        { say: [{ s: 'narrator', t: 'Trước mắt họ là một cánh cửa thép khổng lồ.' }, { s: 'dat', t: 'Cửa to vậy chắc bên trong để cái TV 100 inch.' }] },
        { fx: () => this.openTVDoor() },
        { cam: { pos: [door[0] + 0.5, door[1] + 3, door[2] + 2], look: [arena[0] + 0.5, arena[1] + 5, arena[2] - 6] }, dur: 2.5 },
        { fx: () => { if (tv && tv.rig.setScreen) tv.rig.setScreen('static'); g.audio.play('magic'); } },
        { wait: 1.0 },
        { fx: () => { if (tv && tv.rig.setScreen) tv.rig.setScreen('face'); if (tv && tv.rig.trigger) tv.rig.trigger('roar', 1.5); g.audio.play('roar'); g.cameraShake(0.2, 0.6); } },
        { cam: { pos: [arena[0] + 4, arena[1] + 3, arena[2] + 4], look: [arena[0] + 0.5, arena[1] + 7, arena[2] - 6] }, dur: 1.8 },
        { say: [
          { s: 'tvman', t: 'Các ngươi cuối cùng cũng đến.' },
          { s: 'don', t: 'Ủa, sao thằng nào ở đây cũng thích đứng chờ vậy?' },
          { s: 'nhon', t: 'Cái màn hình trên đầu nó chắc xem được bóng đá nhỉ?' },
          { s: 'chon2', t: 'Tao nghĩ giờ không phải lúc hỏi chuyện đó đâu!' },
          { fn: () => { if (tv && tv.rig.setScreen) tv.rig.setScreen('alert'); g.audio.play('guardBreak'); } },
          { s: 'tvman', t: 'KHÔNG AI ĐƯỢC PHÉP RỜI KHỎI NƠI NÀY.' },
          { s: 'lon', t: 'Cả đội — chiến! Dôn, Nhôn, Chôn: phá mấy cái màn hình phụ. Đạt, Sơn: theo tao đánh vào lõi!' }
        ] }
      ], () => this.ch7Fight()); };
      await g.a2Cine(make, { pos: [door[0] + 0.5, door[1] + 3.5, door[2] + 7], look: [door[0] + 0.5, door[1] + 4, door[2]] }, play, { black: true });
    }
    openTVDoor() {
      const g = this.game, W = g.world, d = this.T('tvDoor');
      const cells = []; for (let x = d[0] - 7; x <= d[0] + 7; x++) for (let y = d[1]; y <= d[1] + 7; y++) cells.push([x, y]);
      let k = 0; g.audio.play('quake'); g.cameraShake(0.2, 2.2);
      this.fx.push({ t: 0, update: (dt, s) => { s.t += dt; const n = Math.floor(s.t / 2.2 * cells.length); while (k < Math.min(n, cells.length)) { const [x, y] = cells[k++]; if (W.setStoryBlock) W.setStoryBlock(x, y, d[2], 0); } if (k >= cells.length) { if (W.relightBox) W.relightBox(d[0] - 9, d[2] - 4, d[0] + 9, d[2] + 4, d[0], d[2]); if (W.markDirtyAround) W.markDirtyAround(d[0], d[2], true); return false; } return true; } });
    }
    ch7Fight() {
      const g = this.game, arena = this.T('tvArena'), c = V3(arena[0] + 0.5, arena[1], arena[2] + 0.5), F = this.fight;
      const tvPos = this.cine.tv ? this.cine.tv.pos.clone() : V3(c.x, c.y, c.z - 6);
      this.clearCine();
      F.startFight('tv', { center: c, r: 21, top: arena[1] + 9, who: 'LÔN', onWin: () => this.ch7Win(), onPhase: (idx, b) => this.ch7Phase(idx, b),
        tick: (dt, f) => { if (this._tvHintT == null) this._tvHintT = 0; } });
      g.player.teleport(P(c.x, c.y, c.z + 14), Math.PI); g.player.maxHp = 60; g.player.hp = 60;
      F.dat = null; F.add(new DatUltraAlly(F, P(c.x + 3, c.y, c.z + 13)));
      F.addSon(P(c.x - 3, c.y, c.z + 13));
      F.addTrio([['don', P(c.x - 5, c.y, c.z + 15)], ['nhon', P(c.x + 5, c.y, c.z + 15)], ['chon', P(c.x, c.y, c.z + 17)]]);
      F.dat = { active: false, update() { }, off() { }, shield: t => { const W = g.weapons; W.armorBonus = 45; setTimeout(() => { W.armorBonus = 0; }, t * 1000); F.fxs.ring(g.player.pos, 2.6, '#e070ff', 0.7); g.audio.play('parry'); g.ui.hint('Sơn: GIÁP ẢO cho Lôn — giảm mạnh sát thương!'); } };
      F.boss = F.add(G.TVManBoss ? new G.TVManBoss(F, P(tvPos.x, tvPos.y, tvPos.z), { hp: 2400 }) : new G.TalosBoss(F, P(tvPos.x, tvPos.y, tvPos.z), new G.TalosRig({})));
      F.checkpoint(); this.quest('p4_tvman');
      g.ui.questBanner('BOSS CUỐI', 'TV MAN — Màn hình thống trị', false);
    }
    ch7Phase(idx, b) {
      const g = this.game, F = this.fight; if (!F.active) return;
      const lines = {
        1: [{ s: 'tvman', t: 'TÍN HIỆU QUÁ TẢI. KÍCH HOẠT CHẾ ĐỘ OVERLOAD.' }, { s: 'dat', t: 'Màn hình nó đỏ rực luôn kìa!' }, { s: 'son', t: 'Hắn mạnh lên, nhưng lõi năng lượng sẽ lộ ra mỗi khi hắn dồn sức. Chờ đúng lúc!' }, { s: 'chon2', t: 'Tao với Dôn lo mấy cái màn hình bay, Nhôn đỡ đòn cho tụi tao!' }],
        2: [{ s: 'tvman', t: 'BẮT ĐẦU PHÁT SÓNG CUỐI CÙNG. KHÔNG AI THOÁT KHỎI MÀN HÌNH NÀY.' }, { s: 'don', t: 'Mấy cái cột ăng-ten đang hút năng lượng về đầu nó!' }, { s: 'lon', t: 'Phá hết trạm phát sóng trước khi đếm ngược về 0! Đi!' }]
      }[idx];
      if (!lines) return;
      b.scripted = true;
      this.say(lines, () => { b.scripted = false; F.checkpoint(); });
    }
    ch7Win() {
      const g = this.game, F = this.fight, B = F.boss, bp = B ? B.pos.clone() : g.player.pos.clone(), P0 = g.player.pos.clone();
      g.cutscene.play([
        { cam: { pos: [bp.x + 7, bp.y + 4, bp.z + 9], look: [bp.x, bp.y + 5, bp.z] } },
        { say: [{ s: 'narrator', t: 'Cả đội cùng dồn đòn vào lõi năng lượng. Một tiếng nổ lớn vang lên. Chiếc màn hình khổng lồ trên đầu TV Man tắt dần... chỉ còn một chấm sáng nhỏ.' }] },
        { wait: 2.2 },
        { say: [{ s: 'narrator', t: 'Cả căn phòng trở nên yên tĩnh.' }, { s: 'don', t: 'Cuối cùng cũng tắt TV rồi!' }, { s: 'nhon', t: 'May quá, tao tưởng hôm nay phải xem truyền hình đến sáng.' }, { s: 'chon2', t: 'Thôi đi, về nhà được chưa?' }, { s: 'lon', t: '...Cảm ơn tụi bay. Thật đó.' }] },
        { fade: 'out', dur: 0.9 }, { wait: 1.0 }
      ], () => { F.end(); g.quests.notify('p4:tvman'); });
    }

    // ================================================================ EPILOGUE
    async ch8(roam) {
      const g = this.game, land = this.T('landing'), L = P(land[0] + 0.5, land[1], land[2] + 0.5);
      await this.goWorld('truongsa', P(L.x + 2, L.y, L.z - 8), Math.PI, 'Trường Sa — sau trận chiến...', { cam: roam ? null : { pos: [L.x + 12, L.y + 7, L.z - 20], look: [L.x + 2, L.y + 1.5, L.z - 8] }, prep: () => { // [Đợt 2] helicopter, 5 heroes and 4 soldiers made behind the loading screen
        this.setPlayer('lon'); if (g.enableLonSongHoaArmor) g.enableLonSongHoaArmor(true, false);
        if (roam) { this.party(['don', 'nhon', 'chon'], [[1.6, 1.6], [-1.6, 1.6], [0, 3]]); return; }
        const heli = G.Part2StoryManager.prototype.makeHeli.call(null); heli.position.set(L.x, L.y, L.z); heli.rotation.y = Math.PI; /* [C] tail (+z) away from the team standing at z-8..-10 */ g.scene.add(heli); this.props.push(heli);
        const ppl = { don: [L.x + 3, L.z - 10], nhon: [L.x + 5, L.z - 9], chon: [L.x + 1, L.z - 10.5], dat: [L.x + 7, L.z - 7], son: [L.x - 2, L.z - 8] };
        for (const k in ppl) this.actor(k, this.char(k), P(ppl[k][0], L.y + 2, ppl[k][1]), Math.atan2(L.x + 2 - ppl[k][0], L.z - 8 - ppl[k][1]));
        for (let n = 0; n < 4; n++) this.actor('sol' + n, this.char('soldier'), P(L.x - 6 + n * 3, L.y + 2, L.z - 2), Math.PI);
        g.player.char.root.visible = true;
      } });
      if (roam) { g.ui.questBanner('Phần 4 đã hoàn thành', 'Khám phá đảo tự do', true); return; }
      g.cutscene.play([
        { cam: { pos: [L.x + 12, L.y + 7, L.z - 20], look: [L.x + 2, L.y + 1.5, L.z - 8] } },
        { title: 'Epilogue — Công nghệ mới', show: 3 },
        { say: [
          { s: 'narrator', t: 'Sau khi TV Man bị đánh bại, quân đội Việt Nam và Mỹ tiến vào kiểm soát toàn bộ khu nghiên cứu.' },
          { s: 'army', t: 'Thu giữ: thiết bị điều khiển camera, công nghệ năng lượng, hệ thống giáp cơ khí, drone, hệ điều khiển tự động... và cả bản thiết kế liên quan tới các bộ giáp của Iron Man.' },
          { s: 'narrator', t: 'Sau khi đánh giá khả năng tương thích, quân đội cấp cho cả nhóm trang bị công nghệ ở mức vừa phải — không ai được trang bị sức mạnh quá mức.' },
          { s: 'army', t: 'Đạt tiếp tục dùng ULTRA-MAN. Lôn giữ bộ giáp nhận ở Trường Sa. Dôn, Nhôn, Chôn nhận trang bị hỗ trợ chiến đấu và thiết bị công nghệ mới. Sơn nhận thêm một số thiết bị hỗ trợ.' }
        ] },
        { cam: { pos: [L.x + 6, L.y + 2.6, L.z - 14], look: [L.x + 3, L.y + 1.6, L.z - 9] }, dur: 2 },
        { say: [
          { s: 'dat', t: 'Thế là từ nay tao có giáp xịn rồi!' },
          { s: 'lon', t: 'Đừng có tưởng một mình mày có nhé!' },
          { s: 'nhon', t: 'Bao giờ được cấp thêm đồ nữa?' },
          { s: 'chon2', t: 'Tao chỉ cần một cái gì đó không bị nổ là được.' },
          { s: 'son', t: 'Nghỉ ngơi đi. Tụi bay làm tốt lắm.' },
          { s: 'lon', t: '...Nhưng bức thư đó vẫn còn. "Tao chưa quên mối thù đó đâu." Ai đã theo dõi tụi mình từ mười năm trước?' },
          { s: 'don', t: 'Rồi tụi mình sẽ tìm ra. Cùng nhau. Còn bây giờ — đi ăn mừng đi!' }
        ] },
        { cam: { pos: [L.x + 30, L.y + 22, L.z - 40], look: [L.x + 2, L.y + 1, L.z - 8] }, dur: 4 },
        { say: [{ s: 'narrator', t: 'Phía sau họ, các kỹ sư quân đội vẫn đang thu thập dữ liệu từ những thiết bị của TV Man. Một màn hình trong phòng điều khiển bất ngờ sáng lên: "UNKNOWN SIGNAL DETECTED"... rồi tối dần.' }] },
        { fade: 'out', dur: 1.2 }, { wait: 1.3 }
      ], () => { this.p4.ended = true; g.saveNow('p4end'); this.clearCine(); this.clearProps(); g.ui.fade(false, 0.5); this.party(['don', 'nhon', 'chon'], [[1.6, 1.6], [-1.6, 1.6], [0, 3]]); this.endScreen(); });
    }

    // ---------------------------------------------------------------- per frame
    update(dt) {
      const g = this.game;
      for (let i = this.fx.length - 1; i >= 0; i--) { const f = this.fx[i]; if (f.update && f.update(dt, f) === false) { f.dispose && f.dispose(); this.fx.splice(i, 1); } }
      this.updateCine(dt);
      if (this.camDrive && g.cutscene.active) this.camDrive(dt);
      // armour test (ch6): detect Song Hỏa Pulse / dash use from the armour's cooldowns
      if (g.state.activeQuest === 'p4_armor' && !this.game.cutscene.active) { // [C] resumed / skipped: make sure Lôn wears the armour and the try-out counts
        if (!this._armorTry) this._armorTry = { pulse: false, dash: false };
        if (g.player.char && g.player.char.key !== 'lon') this.setPlayer('lon');
        if (!g.state.lonSongHoaArmor && g.enableLonSongHoaArmor) g.enableLonSongHoaArmor(true, false);
      }
      if (this._armorTry && g.state.activeQuest === 'p4_armor') { const a = g.player.char && g.player.char.songHoaArmor, cd = a && a.cooldowns; if (cd) { if (cd.pulse > 0 && !this._armorTry.pulse) { this._armorTry.pulse = true; g.quests.notify('p4:armorTry:pulse'); } if (cd.dash > 0 && !this._armorTry.dash) { this._armorTry.dash = true; g.quests.notify('p4:armorTry:dash'); } } }
      // ch1: switch the basement waypoint once the player is underground
      if (g.state.activeQuest === 'p4_basement' && g.worldId === 'vietnam' && g.player.pos.y < 14 && !this._wpDeep) { this._wpDeep = true; const S = VN().anchors.surveil; this.wp(S[0] + 0.5, S[1] + 2, S[2] + 0.5); }
    }
  }
  G.Part4StoryManager = Part4StoryManager;
})();
