// [D 10/12] user "có thể thêm các boss vào sanbox để thử nghiệm": a boss picker for Sandbox mode (key O), to try the bosses (and the
// takedown kick on them) anywhere. The fights are the real boss classes with their real fight managers, only placed around the player
// and cut off from the story (no cutscene, no save, no chapter step):
//   Part 2: Zoro P1, Luffy, Zoro P2       - SbP2 extends G.BossFight (arena around the player instead of the Skull Island hall)
//   Part 3: Bộ ba (Salaza + Iron Man + Mr. X), Giai đoạn 2 (Mr. X P2 + Iron Man P2)
//                                         - SbP3 extends G.P3Fight (its own stage list, read once with the arena anchor moved here)
//   Part 4: T-A.L.O.S.                    - G.startTalosBattle with its own `center` option (made for this), intro skipped
//           TV MAN                        - G.P4Fight.startFight('tv') + G.TVManBoss, the same set-up as the story (part4.js ch7Fight)
// Not here: Camera Man and Mr. X's 'Sơn' stage (the player is another body there: Đạt ULTRA-MAN / Sơn).
// Nothing in the other parts' files changes; ?nosbboss = off. Console: G.SandboxBoss.start('tvman'), G.SandboxBoss.stop().
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search);
  if (Q.has('nosbboss')) return;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const SB = G.SandboxBoss = { cur: null, busy: false, KEY: 'KeyO' };

  // ---- Part 2 (bossfight.js): same fight manager, the arena is a 15 m circle in front of the player
  const mkP2 = () => class SbP2 extends G.BossFight {
    get arenaDef() { const c = this.C; return { type: 'circle', x: c.x, z: c.z, r: 15, y: c.y }; }
    checkpoint() { return { x: this.C.x + 6, y: this.C.y, z: this.C.z + 6 }; }
    spawnAllies() { const c = this.C; ['nhon', 'don', 'chon'].forEach((k, i) => this.add(G.makeAlly(this, k, { x: c.x + 5 + i * 1.8, y: c.y, z: c.z + 7 - i * 1.2 }, { yaw: Math.PI + 0.5 }))); }
    start(stage) {
      const g = this.game, P = g.player.pos, f = fwd(g);
      this.C = { x: P.x + f.x * 8, y: P.y, z: P.z + f.z * 8 }; this.C.y = g.world.groundY(this.C.x, this.C.z, P.y + 4);
      this.end(true); this.gen = (this.gen || 0) + 1; this.arena = this.arenaDef; this.stage = stage; this.entities = []; this.fx = []; this.failed = false; this.barrage = null;
      this.activate(); this.spawnAllies();
      const c = this.C, p = { x: c.x, y: c.y, z: c.z };
      this.boss = this.add(stage === 'luffy' ? new G.LuffyDatBoss(this, p) : stage === 'zoro1' ? new G.ZoroPhase1Controller(this, p) : new G.ZoroPhase2Controller(this, p));
      if (stage === 'zoro2' && g.setMood) g.setMood('void', 1);
    }
    tick(dt) { const s = this.game.state.part2, keep = s && s.bossHealth; super.tick(dt); if (s) s.bossHealth = keep; }   // (Zoro P2 barrage; the story's HP record untouched)
    onBossYield(b) { won(this, b); } onZoroP1Down(b) { won(this, b); } onZoroP2Down(b) { for (const e of this.enemies()) if (e !== b && e.alive && (e.kind === 'clone' || e.kind === 'soldier')) { e.alive = false; e.die(); } won(this, b); }
    fail() { lost(this); }
  };
  // ---- Part 3 (part3.js): the stage list is read with the arena anchor moved in front of the player (restored at once), the story
  // rules of tick (trio -> cutscene, giants -> Sơn) are left out
  const mkP3 = () => class SbP3 extends G.P3Fight {
    start(stage) {
      const g = this.game, P = g.player.pos, f = fwd(g), A = G.RE4.anchors, had = Object.prototype.hasOwnProperty.call(A, 'arena'), old = A.arena;
      this.end(true); this.gen = (this.gen || 0) + 1; this.stage = stage; this.entities = []; this.fx = []; this.failed = false; this.done = false; this.dmgDealt = 0; this.manaRegen = null; this.name = 'boss';
      const x = P.x + f.x * 9, z = P.z + f.z * 9;
      A.arena = { x, y: g.world.groundY(x, z, P.y + 4), z };
      try { const S = this.stages()[stage]; this.arena = S.arena; this.activate(); S.spawn(this); } finally { if (had) A.arena = old; else delete A.arena; }
    }
    tick(dt) {
      if (this.paused || this.done) return;
      for (const e of this.entities) if (e.lifeT != null && e.alive && (e.lifeT -= dt) <= 0) { e.alive = false; e.die(); }
      const bs = this.entities.filter(e => e.kind === 'boss');
      if (bs.length && bs.every(e => !e.alive || e.passive || !(e.hp > (e.hpFloor || 0) + 0.5))) { this.done = true; won(this, this.boss); }
    }
    rescue() { } teamLow() { return false; } win() { won(this, this.boss); } pauseAndRun() { }
    fail() { lost(this); }
  };
  // forward direction of the camera on the ground (the boss appears in front of the player)
  const fwd = g => { const v = V3(0, 0, -1); try { g.camera.getWorldDirection(v); } catch (e) { } v.y = 0; if (v.lengthSq() < 1e-6) v.set(0, 0, -1); return v.normalize(); };
  const won = (F, b) => {
    const g = SB.game; if (!g || SB.cur == null || SB.cur.F !== F || SB.cur.won) return; SB.cur.won = true;
    try { g.ui.questBanner('ĐÃ HẠ BOSS', (b && b.name) || '', true); g.audio.play('win'); } catch (e) { }
    setTimeout(() => { if (SB.cur && SB.cur.F === F) SB.stop(); }, 2500);
  };
  const lost = F => { const g = SB.game; try { g.ui.hint('Bạn bị hạ gục — kết thúc trận thử.', 2); } catch (e) { } SB.stop(); try { g.player.hp = g.player.maxHp; } catch (e) { } };

  SB.LIST = [
    { id: 'zoro1', name: 'Zoro Sơn — Phase 1', part: 'Phần 2', models: ['SonP1.glb', 'UALg1.glb', 'UALg2.glb'] },
    { id: 'luffy', name: 'Luffy Đạt', part: 'Phần 2', models: ['DatC.glb', 'UALg1.glb', 'UALg2.glb'] },
    { id: 'zoro2', name: 'Zoro Sơn — Phase 2', part: 'Phần 2', models: ['SonP1.glb', 'UALg1.glb', 'UALg2.glb'] },
    { id: 'trio', name: 'Bộ ba: Salaza · Iron Man · Mr. X', part: 'Phần 3', models: ['MrX2.glb', 'IronMan_Mark85', 'Xeno.glb', 'Witch.glb', 'DatE.glb', 'UALg1.glb', 'UALg2.glb'] },
    { id: 'giants', name: 'Mr. X P2 · Iron Man P2', part: 'Phần 3', models: ['MrX2.glb', 'IronMan_Mark85', 'Witch.glb', 'DatE.glb', 'UALg1.glb', 'UALg2.glb'] },
    { id: 'talos', name: 'T-A.L.O.S.', part: 'Phần 4', models: ['Tillagemon.glb', 'SonP2.glb', 'DatE.glb', 'USMarineB.glb'] },
    { id: 'tvman', name: 'TV MAN', part: 'Phần 4', models: ['TVMan.glb', 'SonP2.glb', 'DatE.glb', 'usrep', 'chon2'] }
  ];
  SB.can = g => !!(g && g.mode === 'sandbox');

  SB.stop = function () {
    const c = SB.cur; SB.cur = null; if (!c) return;
    try { if (c.kind === 'talos') { const T = SB.game.talos; if (T && T.active) T.end(true); } else if (c.F && c.F.active) c.F.end(true); } catch (e) { console.error('[sandbox boss] stop', e); }
    try { const g = SB.game; if (g.setMood) g.setMood(null); g.audio.startMusic('village'); } catch (e) { }
  };
  SB.start = async function (id) {
    const g = SB.game = G.game, d = SB.LIST.find(x => x.id === id);
    if (!d || !SB.can(g) || SB.busy) return false;
    SB.busy = true;
    try {
      SB.stop();
      if (g.practice && g.practice.active) g.practice.stop();
      try { g.ui.hint('Đang tải ' + d.name + '…', 2); } catch (e) { }
      if (G.ModelCacheB && G.ModelCacheB.preload) { try { await Promise.race([G.ModelCacheB.preload(d.models), new Promise(r => setTimeout(r, 20000))]); } catch (e) { console.warn('[sandbox boss] preload', e); } }
      if (!SB.can(g) || G.game !== g) return false;
      const P = g.player.pos, f = fwd(g);
      if (id === 'zoro1' || id === 'luffy' || id === 'zoro2') {
        SB.P2 = SB.P2 || mkP2(); const F = new SB.P2(g); SB.cur = { id, kind: 'p2', F }; F.start(id); g.audio.startMusic(id === 'zoro2' ? 'fight2' : 'fight');
      } else if (id === 'trio' || id === 'giants') {
        SB.P3 = SB.P3 || mkP3(); const F = new SB.P3(g); SB.cur = { id, kind: 'p3', F }; F.start(id); g.audio.startMusic('fight');
      } else if (id === 'talos') {
        SB.cur = { id, kind: 'talos', F: null };
        const T = G.startTalosBattle(g, { skipIntro: true, noCrate: true, center: { x: P.x + f.x * 10, z: P.z + f.z * 10 }, onComplete: () => won(SB.cur && SB.cur.F, g.talos && g.talos.boss) });
        SB.cur.F = g.talos || T;
      } else if (id === 'tvman') {
        const F = new G.P4Fight(g, g.part4), cx = P.x + f.x * 9, cz = P.z + f.z * 9, c = V3(cx, g.world.groundY(cx, cz, P.y + 4), cz);
        SB.cur = { id, kind: 'p4', F };
        F.startFight('tv', { center: c, r: 21, top: c.y + 9, who: 'LÔN', onWin: b => won(F, b) });
        const at = (dx, dz) => V3(c.x + dx, g.world.groundY(c.x + dx, c.z + dz, c.y + 4), c.z + dz), back = (k, s) => at(-f.x * k + s * f.z, -f.z * k - s * f.x);
        F.addSon(back(7, -3)); F.addTrio([['don', back(8, -5)], ['nhon', back(8, 5)], ['chon', back(10, 0)]]);
        F.dat = { active: false, update() { }, off() { }, shield() { } };
        F.boss = F.add(new G.TVManBoss(F, at(0, 0), { hp: 2400 }));
        F.checkpoint(); g.ui.questBanner('BOSS', 'TV MAN — Màn hình thống trị', false);
      }
      return true;
    } catch (e) { console.error('[sandbox boss] start', id, e); try { g.ui.hint('Không mở được trận ' + d.name, 2); } catch (er) { } SB.stop(); return false; }
    finally { SB.busy = false; }
  };

  // ---- the picker (a modal of the game UI: Escape closes it, the pointer is released while it is open)
  const BOX = 'sbBossBox';
  const css = `#${BOX}{display:none;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;min-width:340px;background:rgba(14,18,26,.94);border:2px solid #c9a24a;border-radius:10px;padding:14px 16px;color:#eee;font:14px sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.6)}
#${BOX}.show{display:block} #${BOX} h3{margin:0 0 8px;color:#ffd23a;font-size:17px;text-align:center} #${BOX} .sub{color:#9ab;font-size:12px;text-align:center;margin-bottom:10px}
#${BOX} button{display:block;width:100%;margin:5px 0;padding:8px 10px;background:#2a3344;color:#fff;border:1px solid #4a5a74;border-radius:6px;cursor:pointer;text-align:left;font-size:14px}
#${BOX} button:hover{background:#3a4a66} #${BOX} button small{color:#9ab;float:right} #${BOX} button.stop{background:#5a2a2a;border-color:#8a4444;text-align:center}`;
  const build = () => {
    if (document.getElementById(BOX)) return document.getElementById(BOX);
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const box = document.createElement('div'); box.id = BOX;
    box.innerHTML = '<h3>⚔ THỬ BOSS (Sandbox)</h3><div class="sub">Boss xuất hiện trước mặt · O / Esc: đóng</div>';
    for (const d of SB.LIST) { const b = document.createElement('button'); b.innerHTML = d.name + ' <small>' + d.part + '</small>'; b.onclick = () => { SB.close(); SB.start(d.id); }; box.appendChild(b); }
    const s = document.createElement('button'); s.className = 'stop'; s.textContent = 'Kết thúc trận đang thử'; s.onclick = () => { SB.close(); SB.stop(); }; box.appendChild(s);
    document.body.appendChild(box); return box;
  };
  SB.open = () => { const g = G.game; if (!SB.can(g)) return; build(); g.ui.openModal(BOX); };
  SB.close = () => { const g = G.game; if (g && g.ui && g.ui.isShown && document.getElementById(BOX) && g.ui.isShown(BOX)) g.ui.closeModal(BOX); };
  document.addEventListener('keydown', ev => {
    if (ev.code !== SB.KEY || ev.repeat) return;
    const g = G.game; if (!SB.can(g) || !g.ui) return;
    if (document.getElementById(BOX) && g.ui.isShown(BOX)) { SB.close(); return; }
    if (g.paused || g.ui.modal || (g.cutscene && g.cutscene.active) || (g.dialogue && g.dialogue.active)) return;
    const t = ev.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    SB.open();
  });
  // leaving Sandbox (menu, another mode): the test fight goes too
  setInterval(() => { const g = G.game; if (SB.cur && (!g || g.mode !== 'sandbox')) SB.stop(); }, 500);
})();
