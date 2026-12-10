// trailer.js — in-engine trailer for MINECRAFT: DÔN & LÔN (Part 1 + Part 2), built entirely from the game's
// own CutsceneManager (camera moves), characters, boss rigs, particles, projectiles and boss-fight effects.
// Start it from the menu (▶ Trailer), from lafm-trailer.html, or with #trailer in the URL.
// Esc: leave · Enter: next shot. It never touches any save (mode 'trailer' is not a playing mode).
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const CSS = `
  #trailerUI{position:fixed;inset:0;pointer-events:none;z-index:40;font-family:inherit}
  #trailerUI .tr-card{position:absolute;left:0;right:0;bottom:17%;text-align:center;opacity:0;transform:translateY(12px) scale(.98);transition:opacity .55s,transform .9s;text-shadow:3px 3px 0 #000,0 0 18px rgba(0,0,0,.6)}
  #trailerUI .tr-card.show{opacity:1;transform:none}
  #trailerUI .tr-card{padding:0 16px;box-sizing:border-box}
  #trailerUI .tr-card h1{margin:0;font-size:clamp(24px,4.4vw,60px);letter-spacing:.06em;color:#fff;overflow-wrap:break-word}
  #trailerUI .tr-card p{margin:6px 0 0;font-size:clamp(14px,2vw,22px);color:#ffe08a;letter-spacing:.04em}
  #trailerUI .tr-card.big{bottom:auto;top:50%;transform:translateY(-50%) scale(.96)}
  #trailerUI .tr-card.big.show{transform:translateY(-50%)}
  #trailerUI .tr-card.big h1{font-size:clamp(28px,6vw,84px)}
  #trailerUI .tr-hint{position:absolute;right:16px;top:14px;font-size:12px;color:#ddd;opacity:.75;text-shadow:1px 1px 0 #000}
  #trailerUI .tr-end{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center;pointer-events:auto;background:radial-gradient(rgba(20,6,32,.35),rgba(5,2,10,.85) 75%);text-shadow:4px 4px 0 #000;padding:16px}
  #trailerUI .tr-end.show{display:flex;animation:trIn 1.6s}
  #trailerUI .tr-end small{font-size:clamp(14px,2.2vw,24px);color:#e9d5ff;letter-spacing:.2em}
  #trailerUI .tr-end h1{font-size:clamp(40px,9vw,120px);margin:6px 0;color:#fff;letter-spacing:.06em}
  #trailerUI .tr-end h2{font-size:clamp(20px,4vw,44px);margin:0 0 10px;color:#ffe08a}
  #trailerUI .tr-end p{max-width:680px;font-size:clamp(13px,1.8vw,18px);color:#ddd;margin:0 0 18px}
  #trailerUI .tr-end .row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
  #trailerUI .tr-end .mc-btn{width:auto;min-width:190px}
  #trailerUI .tr-start{position:absolute;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;pointer-events:auto;background:#07040c;text-align:center;padding:16px}
  #trailerUI .tr-start.show{display:flex}
  #trailerUI .tr-start h1{font-size:clamp(30px,6vw,72px);margin:0 0 6px;color:#fff;text-shadow:4px 4px 0 #000}
  #trailerUI .tr-start p{color:#ccc;margin:0 0 18px}
  @keyframes trIn{from{opacity:0}to{opacity:1}}
  body.trailer #hud,body.trailer #skipHint,body.trailer #clickToPlay,body.trailer #dialogue{display:none!important}`;

  class Trailer {
    constructor(game) {
      this.game = game; this.active = false; this.i = 0; this.segT = 0; this.events = []; this.token = 0;
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      const ui = this.ui = document.createElement('div'); ui.id = 'trailerUI';
      ui.innerHTML = `<div class="tr-card"><h1></h1><p></p></div><div class="tr-hint">Esc: thoát · Enter: cảnh tiếp</div>
        <div class="tr-end"><small>MINECRAFT</small><h1>DÔN &amp; LÔN</h1><h2>PHẦN II — ĐẢO ĐẦU LÂU</h2>
        <p>8 chương Phần 1 · 8 hồi Phần 2 · boss fight 3 giai đoạn · 13 vũ khí · kỹ năng Song Hỏa</p>
        <div class="row"><button class="mc-btn big" data-a="part2">▶ Chơi Phần 2</button><button class="mc-btn" data-a="story">▶ Chơi từ Phần 1</button><button class="mc-btn" data-a="replay">⟲ Xem lại trailer</button><button class="mc-btn" data-a="menu">⌂ Menu</button></div></div>
        <div class="tr-start"><h1>MINECRAFT: DÔN &amp; LÔN</h1><p>Trailer chính thức · khoảng 1 phút rưỡi · có âm thanh</p><button class="mc-btn big" data-a="play">▶ Xem trailer</button><button class="mc-btn" data-a="menu" style="margin-top:8px">⌂ Vào menu game</button></div>`;
      document.body.appendChild(ui);
      this.cardEl = ui.querySelector('.tr-card'); this.endEl = ui.querySelector('.tr-end'); this.startEl = ui.querySelector('.tr-start');
      ui.querySelector('.tr-hint').style.display = 'none';
      ui.addEventListener('click', e => {
        const a = e.target.closest('[data-a]'); if (!a) return;
        const g = this.game; g.audio.ensure(); g.audio.play('ui');
        if (a.dataset.a === 'play' || a.dataset.a === 'replay') this.start();
        else if (a.dataset.a === 'menu') this.stop();
        else if (a.dataset.a === 'part2') { this.stop(true); g.startPart2(false); }
        else if (a.dataset.a === 'story') { this.stop(true); if (g.saves.has('story')) g.continueStory(); else g.newStory(); }
      });
    }
    showStart() { this.startEl.classList.add('show'); }

    // ---------------------------------------------------------------- lifecycle
    async start() {
      const g = this.game, tok = ++this.token;
      this.startEl.classList.remove('show'); this.endEl.classList.remove('show');
      g.ui.hide('mainMenu'); g.ui.hide('chapterMenu');
      G.$('loading').classList.add('show'); G.$('loadText').textContent = 'Đang dựng phim trường...'; G.$('loadFill').style.width = '40%';
      await g.frame(); await g.frame();
      g.mode = 'trailer'; g.paused = false; g.input.gameplay = false; g.input.unlock();
      const s = g.state = g.saves.newState('trailer'); s.mode = 'trailer'; s.storyComplete = true; // all gates open, nothing saved
      g.story = g.story1; g.bossfight.end(true); g.projectiles.clear(); g.part2.clearActors(); g.setMood(null);
      g.switchWorld('main'); g.resetWorld(s);
      G.$('loadText').textContent = 'Dựng Đảo Đầu Lâu...'; G.$('loadFill').style.width = '75%'; await g.frame();
      await g.ensureIsland(); g.resetIslandWorld(s); g._islandReady = false;
      if (tok !== this.token) return;
      g.switchWorld('main');
      g.npcs.clear(); g.animals.clear(); g.particles.clear();
      if (g.player.char) { g.player.char.dispose(); g.player.char = null; g.player.charKey = null; }
      g.player.pos.set(2, 60, 2); g.player.hp = g.player.maxHp = 20; // parked out of every shot
      G.$('loading').classList.remove('show');
      document.body.classList.add('trailer'); this.ui.querySelector('.tr-hint').style.display = '';
      g.ui.setHud(false); g.ui.prompt(null);
      g.audio.ensure();
      this.sunset = null; this._idle = null; g.skyColor.set('#8ec9f5');
      this.active = true; this.i = -1; this.next(true);
    }
    stop(quiet) {
      const g = this.game; this.token++;
      this.active = false; this.events = [];
      if (g.cutscene.active) { g.cutscene.onEnd = null; g.cutscene.end(); }
      this.cleanupShot(); this.card(null);
      this.endEl.classList.remove('show'); this.startEl.classList.remove('show');
      this.ui.querySelector('.tr-hint').style.display = 'none';
      document.body.classList.remove('trailer'); g.ui.fade(false, 0.2);
      this.sunset = null; this._idle = null; g.skyColor.set('#8ec9f5');
      g.audio.stopMusic();
      if (g.mode === 'trailer') g.mode = 'menu';
      if (!quiet) g.toMenu();
    }
    cleanupShot() {
      const g = this.game;
      g.npcs.clear(); g.part2.clearActors(); g.projectiles.clear(); g.particles.clear();
      for (const f of g.bossfight.fx) { if (f.dispose) f.dispose(); if (f.rig) f.rig.dispose(); }
      g.bossfight.fx = []; g.setMood(null); g._moodK = 0; g._shake = null;
    }
    next(first) {
      if (!this.active) return;
      const g = this.game, tok = this.token;
      const go = async () => {
        if (tok !== this.token) return;
        this.i++;
        const shot = this.shots()[this.i];
        if (!shot) { this.finish(); return; }
        this.cleanupShot();
        if (shot.world && g.worldId !== shot.world) g.switchWorld(shot.world);
        this.segT = 0; this.events = (shot.at || []).slice().sort((a, b) => a[0] - b[0]);
        if (shot.setup) shot.setup();
        g.cutscene.play(shot.cam, () => { if (tok === this.token && this.active) this.next(); });
        document.body.classList.remove('talking');
        g.ui.fade(shot.black ? true : false, shot.black ? 0.01 : 0.35);
      };
      if (first) go(); else { g.ui.fade(true, 0.25); setTimeout(go, 260); }
    }
    finish() {
      const g = this.game;
      this.events = []; this.card(null);
      this.endEl.classList.add('show'); this.ui.querySelector('.tr-hint').style.display = 'none';
      this.cleanupShot(); g.ui.fade(false, 0.8); this.sunset = 1;
      g.audio.play('chapter');
      // keep a slow idle camera behind the end screen
      const L = G.ISLAND.lookout;
      this._idle = { t: 0, x: L.x, y: L.y, z: L.z };
    }
    update(dt) {
      const g = this.game, I = g.input;
      if (I.hit('Escape')) { this.stop(); return; }
      this.segT += dt;
      while (this.events.length && this.events[0][0] <= this.segT) { const ev = this.events.shift(); try { ev[1](); } catch (e) { console.error('[trailer]', e); } }
      if (g.cutscene.active) g.cutscene.update(dt);
      else if (this._idle && this.endEl.classList.contains('show')) {
        // slow orbit around the whole island behind the end screen
        const s = this._idle, M = G.ISLAND.M; s.t += dt; const a = 2.6 + s.t * 0.04;
        g.camera.up.set(0, 1, 0); g.camera.position.set(M.x + Math.sin(a) * 120, 78, M.z + Math.cos(a) * 120); g.camera.lookAt(M.x, 30, M.z);
      }
      if (g._shake && g._shake.t > 0) { g._shake.t -= dt; const a = g._shake.a * Math.max(0, g._shake.t / g._shake.d); g.camera.position.x += (Math.random() - 0.5) * a; g.camera.position.y += (Math.random() - 0.5) * a; g.camera.position.z += (Math.random() - 0.5) * a; }
      g.npcs.update(dt, g.camera.position); g.animals.update(dt); g.particles.update(dt);
      g.part2.updateActors(dt); g.projectiles.update(dt);
      const fx = g.bossfight.fx;
      for (let i = fx.length - 1; i >= 0; i--) { const f = fx[i]; if (f.update && f.update(dt, f) === false) { if (f.dispose) f.dispose(); fx.splice(i, 1); } }
      if (this.sunset != null) { this.sunset = Math.min(1, this.sunset + dt * 0.25); g.skyColor.lerpColors(new THREE.Color('#8ec9f5'), new THREE.Color('#f3a66c'), this.sunset); }
      g.updateEnv(dt, g.camera.position, 0);
    }

    // ---------------------------------------------------------------- helpers
    card(title, sub, o) {
      const el = this.cardEl; clearTimeout(this._cardT);
      if (!title) { el.classList.remove('show'); return; }
      o = o || {};
      el.classList.remove('show'); el.classList.toggle('big', !!o.big);
      el.querySelector('h1').textContent = title; el.querySelector('p').textContent = sub || '';
      void el.offsetWidth; el.classList.add('show');
      this._cardT = setTimeout(() => el.classList.remove('show'), (o.show || 2.8) * 1000);
    }
    gy(x, z, y) { return this.game.world.groundY(x, z, y == null ? 70 : y); }
    hero(id, spec, x, z, yaw, o) {
      o = o || {}; const g = this.game;
      const c = new G.Character(spec, { name: (G.CHAR_SPECS[spec] || {}).name || spec });
      if (o.armor) c.setArmor('diamond');
      if (o.weapon) c.setWeapon(o.weapon);
      if (o.sword) c.setSword(o.sword);
      if (o.shield) c.setShield(o.shield);
      const y = o.y != null ? o.y : this.gy(x, z, o.from);
      g.npcs.add(id, c, { x, y, z }, { yaw, mode: 'static', talkable: false, anim: o.anim || 'idle' });
      const n = g.npcs.get(id); n.char.face(yaw, true); n.baseAnim = o.anim || 'idle';
      return n;
    }
    boss(key, rig, x, z, yaw, yFrom) {
      const a = this.game.part2.actor(key, rig, { x, y: yFrom == null ? 40 : yFrom, z }, yaw);
      if (rig.setNameVisible) rig.setNameVisible(false);
      return a;
    }
    c(id) { const n = this.game.npcs.get(id); return n && n.char; }
    burst(x, y, z, col, n, o) { this.game.particles.burst(x, y, z, col, n, o || { glow: true, speed: 4 }); }
    fireball(from, to, type) {
      const g = this.game, o = from.clone(), v = to.clone().sub(from), d = v.length(); v.normalize().multiplyScalar(type === 'arrow' ? 30 : 16);
      if (type !== 'arrow') { v.y += 2; }
      g.projectiles.spawn({ type: type || 'fireball', pos: o, vel: v, gravity: type === 'arrow' ? 4 : 0, team: 'hero', dmg: 0, aoe: type === 'arrow' ? 0 : 1.6, life: Math.max(0.3, d / (type === 'arrow' ? 30 : 16) + 0.15),
        homing: type === 'arrow' ? null : { target: { pos: to, alive: true, height: 0.1 }, turn: 5 } });
    }
    cam(pos, look, dur) { return dur ? { cam: { pos, look }, dur } : { cam: { pos, look } }; }

    // ---------------------------------------------------------------- the shots
    shots() {
      const T = this, g = this.game, L = G.LAYOUT, I = G.ISLAND, h = I.hall, Wi = G.I;
      const ISL = () => G.Part2IslandAdapter.anchors();
      return [
        // 1 — opening flyover of Làng Khởi Đầu
        { world: 'main',
          setup() { T.hero('don', 'don', 31.2, 33, 0.3, { anim: 'talk' }); T.hero('lon', 'lon', 33.6, 33.2, -0.3, { sword: 'stone' }); g.audio.startMusic('village'); },
          cam: [T.cam([52, 30, 56], [32, 14, 32]), T.cam([42, 19, 44], [32, 14, 33], 6.5)],
          at: [[0.5, () => T.card('MỘT THẾ GIỚI KHỐI VUÔNG', 'Nơi mọi chuyện bắt đầu')]] },
        // 2 — Dôn & Lôn
        { world: 'main',
          setup() { T.hero('don', 'don', 31.4, 33.5, 0, { anim: 'talk' }); T.hero('lon', 'lon', 33.4, 33.5, 0, { sword: 'stone' }); },
          cam: [T.cam([32.4, 14.9, 38], [32.4, 14.4, 33.5]), T.cam([32.4, 14.75, 36.4], [32.4, 14.45, 33.5], 4.8)],
          at: [[0.4, () => T.card('DÔN & LÔN', 'Hai người bạn thân')], [1.8, () => { T.c('don').setAnim('celebrate'); }], [2.4, () => { T.c('lon').trigger('attack'); g.audio.play('swing'); }]] },
        // 3 — Nhôn & Chôn (Phần 1)
        { world: 'main',
          setup() { const c = L.tribe.clearing; T.hero('nhon', 'nhon', c.x - 1, c.z, 0, { anim: 'fight' }); T.hero('chon', 'chon', c.x + 1, c.z, 0, { anim: 'fight' }); },
          cam: [T.cam([L.tribe.clearing.x + 1.5, 15, L.tribe.clearing.z + 3.5], [L.tribe.clearing.x, 14.2, L.tribe.clearing.z]), T.cam([L.tribe.clearing.x, 14.8, L.tribe.clearing.z + 3.3], [L.tribe.clearing.x, 14.4, L.tribe.clearing.z], 4.2)],
          at: [[0.4, () => T.card('NHÔN & CHÔN', 'Bộ lạc bí ẩn giữa rừng sâu')], [2.2, () => { T.c('nhon').setAnim('cheer'); T.c('chon').setAnim('cheer'); }]] },
        // 4 — lava canyon parkour
        { world: 'main',
          setup() { const cp = L.parkour.checkpoints; T.hero('lon', 'lon', cp[2].pos.x, cp[2].pos.z, Math.PI, { anim: 'celebrate', from: cp[2].pos.y + 2 }); T.hero('don', 'don', cp[1].pos.x, cp[1].pos.z, 0.5, { anim: 'cheer', from: cp[1].pos.y + 2 }); },
          cam: [T.cam([96, 32, 84], [90, 18, 100]), T.cam([90, 30, 96], [84, 20, 112], 5)],
          at: [[0.4, () => T.card('HẺM VỰC DUNG NHAM', 'Một bước sai là rơi')]] },
        // 5 — the arena fight
        { world: 'main',
          setup() {
            const c = L.arena.center;
            T.hero('lon', 'lon', c.x - 1.3, c.z, Math.PI / 2, { sword: 'stone', anim: 'fight' });
            T.hero('nhon', 'nhon', c.x + 1.3, c.z - 0.9, -Math.PI / 2, { sword: 'stone', anim: 'fight' });
            T.hero('chon', 'chon', c.x + 1.4, c.z + 1.0, -Math.PI / 2, { sword: 'stone', anim: 'fight' });
            g.audio.startMusic('fight');
          },
          cam: [T.cam([L.arena.center.x - 2.6, 14.9, L.arena.center.z + 4], [L.arena.center.x, 14.2, L.arena.center.z]), T.cam([L.arena.center.x + 2.8, 14.8, L.arena.center.z + 4], [L.arena.center.x, 14.2, L.arena.center.z], 5)],
          at: [[0.3, () => T.card('ĐẠI CHIẾN ĐẤU TRƯỜNG', 'Lôn một mình đối đầu Nhôn và Chôn')]].concat(
            [0.8, 1.4, 2.0, 2.6, 3.2, 3.8, 4.4].map((t, k) => [t, () => {
              const atk = k % 2 ? (k % 4 === 1 ? 'nhon' : 'chon') : 'lon', def = atk === 'lon' ? (k % 4 ? 'nhon' : 'chon') : 'lon';
              T.c(atk).trigger('attack'); g.audio.play('swing');
              setTimeout(() => { const n = g.npcs.get(def); if (!n) return; n.char.trigger('hit'); n.char.flash(); g.audio.play('hit'); T.burst(n.pos.x, n.pos.y + 1.2, n.pos.z, '#ffdd55', 8); }, 160);
            }])) },
        // 6 — the secret gold mine
        { world: 'main',
          setup() { T.hero('don', 'don', 14.5, 102.6, Math.PI, { from: 6, sword: 'stone' }); },
          cam: [T.cam([12.2, 5.6, 105.2], [14.5, 4.8, 102.2]), T.cam([13.5, 5.2, 104.2], [14.5, 4.8, 102.2], 4)],
          at: [[0.3, () => T.card('MỎ VÀNG BÍ MẬT', 'Dôn đào trúng kho báu')]].concat([0.6, 1.2, 1.8, 2.4, 3.0].map(t => [t, () => { T.c('don').trigger('attack'); g.audio.play('dig'); T.burst(14.5, 4.6, 101.6, '#f2c43a', 6, { speed: 2 }); }]), [[3.2, () => g.audio.play('gold')]]) },
        // 7 — a new life at Hạnh & Phúc's farm
        { world: 'main',
          setup() { const f = L.farm; T.hero('hanh', 'hanh', 26.5, 152.5, Math.PI, { anim: 'talk' }); T.hero('phuc', 'phuc', 30.5, 152.5, Math.PI, { anim: 'cheer' }); T.hero('don', 'don', 28.5, 151.5, Math.PI, { anim: 'celebrate' }); void f; g.audio.startMusic('village'); },
          cam: [T.cam([28.5, 16.5, 143], [28.5, 14, 152]), T.cam([28.5, 15.2, 146.5], [28.5, 14.3, 152], 4.5)],
          at: [[0.4, () => T.card('MỘT CUỘC SỐNG MỚI', 'Bộ lạc Hạnh và Phúc')]] },
        // 8 — black card: ten years later
        { world: 'main', black: true,
          cam: [T.cam([28.5, 30, 140], [28.5, 14, 160]), { wait: 3 }],
          at: [[0.2, () => { g.audio.stopMusic(); g.audio.play('chapter'); T.card('10 NĂM SAU...', '', { big: true, show: 2.6 }); }]] },
        // 9 — full diamond gear
        { world: 'main',
          setup() {
            const w = L.farm.warehouse, z = w.z - 9.5; // in front of the lamppost at z 158
            T.hero('lon', 'lon', w.x - 3, z, Math.PI, { armor: 1, weapon: Wi.DIAMOND_SWORD, shield: 'diamond' });
            T.hero('nhon', 'nhon', w.x - 1, z, Math.PI, { armor: 1, weapon: Wi.DIAMOND_SWORD, shield: 'diamond' });
            T.hero('don', 'don', w.x + 1, z, Math.PI, { armor: 1, weapon: Wi.BOW });
            T.hero('chon', 'chon2', w.x + 3, z, Math.PI, { armor: 1, weapon: Wi.BOW });
            g.audio.startMusic('tense');
          },
          cam: [T.cam([L.farm.warehouse.x, 15.0, L.farm.warehouse.z - 14.6], [L.farm.warehouse.x, 14.4, L.farm.warehouse.z - 9.5]), T.cam([L.farm.warehouse.x, 14.9, L.farm.warehouse.z - 13.4], [L.farm.warehouse.x, 14.5, L.farm.warehouse.z - 9.5], 5.2)],
          at: [[0.4, () => T.card('FULL ĐỒ KIM CƯƠNG', 'Lôn & Nhôn cầm khiên · Dôn & Chôn cầm cung')], [2.2, () => { T.c('lon').trigger('attack'); g.audio.play('swing'); }], [2.8, () => { T.c('don').trigger('shoot'); T.c('chon').trigger('shoot'); }], [3.6, () => { T.c('nhon').blocking = true; }]] },
        // 10 — the island from the air
        { world: 'island',
          setup() { g.audio.startMusic('village'); },
          cam: [T.cam([40, 60, 232], [110, 30, 150]), T.cam([96, 44, 195], [130, 42, 112], 6.5)],
          at: [[0.6, () => T.card('ĐẢO ĐẦU LÂU', 'Hòn đảo chưa ai khám phá')]] },
        // 11 — the skull cliff and the cave mouth
        { world: 'island',
          setup() {
            const e = I.entrance;
            [['lon', 'lon', -1.5, Wi.DIAMOND_SWORD, 'diamond'], ['nhon', 'nhon', 1.5, Wi.DIAMOND_SWORD, 'diamond'], ['don', 'don', -0.5, Wi.BOW], ['chon', 'chon2', 0.6, Wi.BOW]].forEach(([id, sp, dx, w, sh], k) => {
              T.hero(id, sp, e.x + dx, e.z + 9 + (k > 1 ? 2 : 0), Math.PI, { armor: 1, weapon: w, shield: sh, from: e.y + 6 });
            });
          },
          cam: [T.cam([I.entrance.x + 1, I.entrance.y + 12, I.entrance.z + 22], [I.entrance.x, I.entrance.y + 6, I.entrance.z]), T.cam([I.entrance.x + 0.5, I.entrance.y + 5, I.entrance.z + 13], [I.entrance.x, I.entrance.y + 4.5, I.entrance.z], 5)],
          at: [[0.3, () => { for (const id of ['lon', 'nhon', 'don', 'chon']) { const n = g.npcs.get(id); if (n) g.npcs.goTo(id, n.pos.x, I.entrance.z + 2, 1.6); } }],
            [0.5, () => T.card('MIỆNG HANG ĐẦU LÂU', '"Các vị nên tránh xa hang động đó..."')], [3.4, () => { g.audio.play('roar'); g.cameraShake(0.08, 0.6); }]] },
        // 12 — Luffy Đạt and the ĐẠI ĐỊA CHẤN
        { world: 'island',
          setup() { T.boss('luffy', G.createLuffyDat(), h.x, h.z - 5, 0, h.y + 3); g.audio.startMusic('fight2'); },
          cam: [T.cam([h.x + 4, h.y + 3.2, h.z + 7], [h.x, h.y + 3, h.z - 5]), T.cam([h.x + 1.2, h.y + 2.2, h.z + 3], [h.x, h.y + 3.2, h.z - 5], 6)],
          at: [
            [0.5, () => { const r = g.part2.actors.luffy.rig; r.trigger('roar', 1.1); g.audio.play('roar'); T.card('LUFFY ĐẠT', 'Gã khổng lồ của hang sâu'); }],
            [2.0, () => { const a = g.part2.actors.luffy, p = a.pos.clone(); a.rig.trigger('stompUp', 1.6); g.bossfight.telegraphRing(p, 11, 1.6, '#ff3a20'); g.bossfight.cracks(p, 11, 1.6); }],
            [3.6, () => { const a = g.part2.actors.luffy, p = a.pos; a.rig.trigger('stomp', 0.5); g.audio.play('quake'); g.cameraShake(0.35, 0.9); g.bossfight.shockwave(p.clone(), 10, 0.9, 0, 0); for (let k = 0; k < 30; k++) { const an = Math.random() * 6.28, rr = Math.random() * 8; T.burst(p.x + Math.cos(an) * rr, p.y + 0.3, p.z + Math.sin(an) * rr, Math.random() < 0.5 ? '#7c7f83' : '#5a5045', 1, { speed: 3, up: 5 }); } T.card('ĐẠI ĐỊA CHẤN!', 'Nhảy lên đúng lúc — hoặc bị hất văng', { show: 2 }); }],
            [4.9, () => { const r = g.part2.actors.luffy.rig; r.setScaleMul(1.36); r.trigger('roar', 1.1); g.audio.play('roar'); }]] },
        // 13 — Zoro Sơn Phase 1 vs Lôn
        { world: 'island',
          setup() {
            T.hero('lon', 'lon', h.x - 1.25, h.z - 2, Math.PI / 2, { armor: 1, weapon: Wi.DIAMOND_SWORD, shield: 'diamond', from: h.y + 3 });
            T.boss('zoro', G.createZoroP1({ name: 'Zoro Sơn' }), h.x + 1.25, h.z - 2, -Math.PI / 2, h.y + 3);
          },
          cam: [T.cam([h.x - 0.6, h.y + 2.1, h.z + 2.6], [h.x, h.y + 1.5, h.z - 2]), T.cam([h.x + 0.8, h.y + 1.8, h.z + 2.2], [h.x, h.y + 1.5, h.z - 2], 4.6)],
          at: [[0.3, () => T.card('ZORO SƠN', 'Kiếm sĩ giáp sắt')]].concat([0.6, 1.3, 2.0, 2.7, 3.4, 4.1].map((t, k) => [t, () => {
            const z = g.part2.actors.zoro.rig, l = T.c('lon');
            if (k % 2 === 0) { z.trigger('windup', 0.25); setTimeout(() => { z.trigger('attack', 0.3); l.blocking = true; g.audio.play('block'); T.burst(h.x - 0.6, h.y + 1.3, h.z - 2, '#dfe7ff', 8); setTimeout(() => { l.blocking = false; }, 350); }, 250); }
            else { l.trigger('attack'); g.audio.play('swing'); z.blocking = true; setTimeout(() => { z.blocking = false; g.audio.play('hit'); T.burst(h.x + 0.9, h.y + 1.4, h.z - 2, '#ffdd55', 10); }, 220); }
          }])) },
        // 14 — Phase 2: the awakening, clones
        { world: 'island',
          setup() { T.boss('zoro2', G.createZoroP2({ name: 'Zoro Sơn' }), h.x, h.z - 5, 0, h.y + 3); g.setMood('void', 1); },
          cam: [T.cam([h.x, h.y + 1.3, h.z + 4.5], [h.x, h.y + 3, h.z - 5]), T.cam([h.x, h.y + 1.9, h.z + 1.2], [h.x, h.y + 2.7, h.z - 5], 5.6)],
          at: [[0.2, () => { const a = g.part2.actors.zoro2; g.audio.play('magic'); T.burst(a.pos.x, a.pos.y + 1.5, a.pos.z, '#d040ff', 40, { glow: true, speed: 5, up: 3 }); }],
            [0.6, () => T.card('THỨC TỈNH', 'Zoro Sơn — sức mạnh bóng tối')],
            [1.6, () => { const a = g.part2.actors.zoro2; a.rig.trigger('cast', 0.6); g.audio.play('magic'); for (const s of [-1, 1]) g.projectiles.spawn({ type: 'orb', pos: V3(a.pos.x + s * 0.6, a.pos.y + 2.6, a.pos.z), vel: V3(s * 3, 1, 9), team: 'enemy', dmg: 0, life: 0.9 }); }],
            [2.6, () => { const a = g.part2.actors.zoro2; a.rig.trigger('split', 1.0); g.audio.play('teleport');
              for (const s of [-1, 1]) { const x = h.x + s * 4, z = h.z - 6.5; T.boss('clone' + s, G.createZoroP2({ clone: true, name: 'Phân thân' }), x, z, -s * 0.4, h.y + 3); T.burst(x, h.y + 1.6, z, '#e070ff', 22, { glow: true, speed: 4 }); } }],
            [3.4, () => T.card('PHÂN THÂN!', 'Triệu hồi lính · vòng phép · mưa cầu phép', { show: 2 })],
            [3.8, () => { const p = V3(h.x, h.y, h.z - 1); p.y = T.gy(p.x, p.z, h.y + 3); g.bossfight.telegraphRing(p, 2.6, 1.2, '#d040ff'); g.bossfight.magicCircleFx(p, 2.6, 1.2); }],
            [5.0, () => { g.audio.play('magic'); T.burst(h.x, h.y + 0.6, h.z - 1, '#e070ff', 26, { glow: true, speed: 3, up: 6 }); }]] },
        // 15 — SONG HỎA
        { world: 'island',
          setup() {
            T.hero('lon', 'lon', h.x, h.z + 3, Math.PI, { armor: 1, weapon: Wi.DIAMOND_SWORD, shield: 'diamond', from: h.y + 3 });
            T.boss('zoro2', G.createZoroP2({ name: 'Zoro Sơn' }), h.x, h.z - 6, 0, h.y + 3);
            g.setMood('void', 1); g._moodK = 1;
          },
          cam: [T.cam([h.x + 1.8, h.y + 2.6, h.z + 7], [h.x, h.y + 2, h.z - 6]), T.cam([h.x + 1.1, h.y + 2.3, h.z + 5.6], [h.x, h.y + 2.2, h.z - 6], 5)],
          at: [[0.5, () => { const l = g.npcs.get('lon'); l.char.trigger('cast', 1.2); g.audio.play('songhoa'); T.burst(l.pos.x, l.pos.y + 1.4, l.pos.z - 0.4, '#ff7a1a', 30, { glow: true, speed: 4, up: 2 }); T.card('SONG HỎA!', 'Hai quả cầu lửa tự tìm mục tiêu'); }],
            [1.0, () => { const l = g.npcs.get('lon').pos, z = g.part2.actors.zoro2.pos; for (const s of [-1, 1]) T.fireball(V3(l.x + s * 0.7, l.y + 1.6, l.z - 0.5), V3(z.x + s * 0.3, z.y + 1.8, z.z)); }],
            [1.75, () => { const a = g.part2.actors.zoro2; a.rig.flash && a.rig.flash(); g.audio.play('explode'); T.burst(a.pos.x, a.pos.y + 1.8, a.pos.z, '#ff8a2a', 30, { glow: true, speed: 5 }); g.cameraShake(0.15, 0.4); }],
            [2.6, () => { g.setMood(null); const a = g.part2.actors.zoro2; a.rig.kneel = true; }],
            [3.2, () => T.card('LÔN RA ĐÒN QUYẾT ĐỊNH', 'Kẻ địch chịu thua — không ai bị giết', { show: 2.2 })]] },
        // 16 — teammates: archers & tank
        { world: 'island',
          setup() {
            T.hero('don', 'don', h.x + 5, h.z + 5, Math.PI + 0.5, { armor: 1, weapon: Wi.BOW, from: h.y + 3 });
            T.hero('chon', 'chon2', h.x + 7, h.z + 3.5, Math.PI + 0.7, { armor: 1, weapon: Wi.BOW, from: h.y + 3 });
            T.hero('nhon', 'nhon', h.x + 1, h.z - 1, Math.PI, { armor: 1, weapon: Wi.DIAMOND_SWORD, shield: 'diamond', from: h.y + 3 });
            T.boss('luffy', G.createLuffyDat(), h.x - 1, h.z - 7, 0.2, h.y + 3);
          },
          cam: [T.cam([h.x + 9, h.y + 2.4, h.z + 8], [h.x + 2, h.y + 2, h.z - 2]), T.cam([h.x + 8, h.y + 3.2, h.z + 6], [h.x, h.y + 2, h.z - 3], 4)],
          at: [[0.3, () => T.card('SÁT CÁNH CÙNG NHAU', 'Tank giữ tuyến đầu · xạ thủ bắn từ xa')], [0.8, () => { T.c('nhon').blocking = true; }]].concat([0.6, 1.1, 1.6, 2.1, 2.6, 3.1].map((t, k) => [t, () => {
            const id = k % 2 ? 'don' : 'chon', n = g.npcs.get(id), lp = g.part2.actors.luffy.pos; n.char.trigger('shoot', 0.45); g.audio.play('swing');
            T.fireball(V3(n.pos.x, n.pos.y + 1.5, n.pos.z), V3(lp.x, lp.y + 2.4, lp.z), 'arrow');
            if (k === 3) { g.part2.actors.luffy.rig.trigger('punch', 0.3); }
          }])) },
        // 17 — finale on the lookout
        { world: 'island',
          setup() {
            const P0 = I.lookout;
            [['lon', 'lon', -1.8, Wi.DIAMOND_SWORD, 'diamond'], ['don', 'don', -0.6, Wi.BOW], ['nhon', 'nhon', 0.6, Wi.DIAMOND_SWORD, 'diamond'], ['chon', 'chon2', 1.8, Wi.BOW]].forEach(([id, sp, dx, w, sh]) => {
              T.hero(id, sp, P0.x + dx, P0.z + 0.6, -0.55, { armor: 1, weapon: w, shield: sh, from: P0.y + 3 });
            });
            T.sunset = 0; g.audio.startMusic('village');
          },
          // hero shot from the south-west with the skull mountain behind them, then a slow crane up and away
          cam: [T.cam([I.lookout.x - 3.5, I.lookout.y + 2.2, I.lookout.z + 5.5], [I.lookout.x, I.lookout.y + 1.5, I.lookout.z + 0.6]), { wait: 2.2 },
            T.cam([I.lookout.x - 24, I.lookout.y + 14, I.lookout.z + 30], [I.lookout.x, I.lookout.y + 4, I.lookout.z], 6.5)],
          at: [[0.6, () => T.card('CHUYẾN PHIÊU LƯU MỚI', 'của bốn người bạn')], [2.6, () => { for (const id of ['lon', 'don', 'nhon', 'chon']) { const c = T.c(id); if (c) c.setAnim('celebrate'); } }],
            [4.2, () => T.card('MINECRAFT: DÔN & LÔN', 'PHẦN II — ĐẢO ĐẦU LÂU', { big: true, show: 4 })]] }
      ];
    }
  }
  G.Trailer = Trailer;
})();
