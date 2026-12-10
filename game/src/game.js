// game.js — GameApp: boot, renderer, scene, main loop, modes (menu / story / replay / sandbox / island),
// multi-world travel (Part 1 world <-> Skull Island) and save glue
'use strict';
/* [Đợt 2 – A2] "khựng 1 cái khi vào bản đồ / khi cảnh phim bắt đầu". URL switches (all off together with ?oldload):
   ?nowarmload  loading screen no longer waits for compileAsync + texture upload      ?keepbuild   always build the voxel chunk meshes
   ?nocutwarm   cutscene actors are created in view again (no blackout + compile)      ?nomapwait   do not wait for the Part 4 / market model layers
   ?nopreedit   Trường Sa map baked before the saved edits are applied (old order)     ?nodispose   do not free a world when going back to the menu
   ?nosaveskip  autosave also during fights / cutscenes, synchronously                 ?noresgate   adaptive resolution may change in the first 10 s */
(function () {
  const A2 = G.A2 = G.A2 || {};
  A2.off = function (k) { try { const q = A2._q || (A2._q = new URLSearchParams(location.search)); return q.has('oldload') || (!!k && q.has(k)); } catch (e) { return false; } };
  A2.sleep = ms => new Promise(r => setTimeout(r, ms));
  A2.yield = () => new Promise(r => setTimeout(r, 0));
  // cheap fingerprint of a block array (4 bytes per step): lets the light pass be skipped when the data is exactly what was lit last time
  A2.hash = function (a) {
    const n = a.length >> 2, w = new Uint32Array(a.buffer, a.byteOffset, n); let h1 = 0x811c9dc5 | 0, h2 = 0;
    for (let i = 0; i < n; i++) { const v = w[i]; h1 = Math.imul(h1 ^ v, 0x01000193); h2 = (h2 + Math.imul(v, (i << 1) | 1)) | 0; }
    for (let i = n << 2; i < a.length; i++) { h1 = Math.imul(h1 ^ a[i], 0x01000193); h2 = (h2 + a[i]) | 0; }
    return h1 + ':' + h2 + ':' + a.length;
  };
  // any incremental relight (setBlock / setMany) makes the stored fingerprint stale
  if (G.WorldManager && G.WorldManager.prototype.relightBox && !G.WorldManager.prototype.relightBox._a2) {
    const rb = G.WorldManager.prototype.relightBox;
    G.WorldManager.prototype.relightBox = function () { this._a2LitHash = null; return rb.apply(this, arguments); };
    G.WorldManager.prototype.relightBox._a2 = true;
  }
})();
(function () {
  class GameApp {
    constructor() {
      this.events = new G.Events();
      this.mode = 'menu'; this.state = null; this.time = 0; this.paused = false;
      this.dev = /[?&]dev=1/.test(location.search);
      this.worlds = {}; this.worldId = 'main'; this.boats = {}; this.vietnamDetails = null; this.part4Details = null;
      G.game = this; // combat core / VFX reach the running game through this handle
    }
    async boot() {
      const setLoad = (p, t) => { G.$('loadFill').style.width = p + '%'; G.$('loadText').textContent = t; };
      try {
        setLoad(5, 'Kiểm tra WebGL...');
        if (!this.webglOK()) throw { user: 'Trình duyệt không hỗ trợ WebGL (đồ hoạ 3D).', fix: 'Hãy bật "Tăng tốc phần cứng" trong cài đặt trình duyệt, cập nhật driver card đồ hoạ, hoặc dùng Chrome/Edge/Firefox bản mới.' };
        if (!window.THREE) throw { user: 'Không tải được thư viện Three.js.', fix: 'Đảm bảo file three.min.js nằm cùng thư mục với game (outputs/three.min.js).' };
        this.saves = new G.SaveManager(this.events);
        this.settings = this.saves.loadSettings();
        this.audio = new G.AudioManager(this.settings);
        setLoad(12, 'Vẽ texture khối...');
        G.buildAtlas();
        setLoad(20, 'Tải khuôn mặt nhân vật...');
        await G.loadFaces();
        await this.frame();
        setLoad(30, 'Khởi tạo đồ hoạ...');
        this.initRenderer();
        setLoad(40, 'Sinh thế giới voxel...');
        await this.frame();
        this.world = this.worlds.main = new G.WorldManager(this.scene, { id: 'main' });
        G.generateWorld(this.world);
        this.world.baseData = this.world.data.slice();
        this.baseData = this.world.baseData;
        setLoad(60, 'Tạo hệ thống game...');
        this.input = new G.Input(this.renderer.domElement);
        this.player = new G.PlayerController(this);
        this.npcs = new G.NPCManager(this);
        this.animals = new G.AnimalManager(this.scene, this);
        this.particles = new G.Particles(this.scene);
        this.inventory = new G.InventorySystem(this.events);
        this.crafting = new G.CraftingSystem(this.inventory, this.events);
        this.ui = new G.UIManager(this);
        this.dialogue = new G.DialogueManager(this);
        this.cutscene = new G.CutsceneManager(this);
        this.quests = new G.QuestManager(this);
        this.blocks = new G.BlockSystem(this);
        this.farm = new G.FarmSystem(this);
        this.parkour = new G.ParkourSystem(this);
        this.puzzle = new G.PuzzleSystem(this);
        this.combat = new G.CombatSystem(this);
        this.state = this.saves.newState('story');
        this.weapons = new G.WeaponSystem(this);
        this.projectiles = new G.ProjectileSystem(this);
        this.bossfight = new G.BossFight(this);
        this.practice = new G.PracticeArena(this);
        this.story = this.story1 = new G.StoryManager(this);
        this.part2 = new G.Part2StoryManager(this, this.story1);
        this.part3 = new G.Part3StoryManager(this, this.story1);
        this.part4 = G.Part4StoryManager ? new G.Part4StoryManager(this, this.story1) : null; // Phần 4 story (part4.js)
        this.trailer = new G.Trailer(this);
        this.wireEvents();
        setLoad(75, 'Thắp sáng thế giới...');
        await this.frame();
        G.applyGates(this.world, {}, false);
        this.a2Light(this.world);
        setLoad(88, 'Dựng chunk...');
        await this.frame();
        this.boats.main = this.makeBoat(G.LAYOUT.farm.boat);
        setLoad(94, 'Đang dựng bản đồ…'); await this.envReady(this.world);   /* [C] the menu / Part 1 shows the model map, never the blocks first */
        this.a2Build(this.world);   /* [Đợt 2] was buildAll() before the wait: the blocks hidden by the model map are never meshed (?keepbuild / ?oldload restore it) */
        this.toMenu(true);
        await this.a2WarmLoad({ text: 'Biên dịch đồ hoạ…', pct: 98, cam: { pos: [32.5, 16.5, 42], look: [32.5, 14.2, 33] } });   /* [Đợt 2] the loading screen goes away only after the shaders are compiled and the textures are on the GPU */
        setLoad(100, 'Sẵn sàng!');
        G.$('loading').classList.remove('show');
        this.last = performance.now();
        requestAnimationFrame(t => this.loop(t));
        if (this.dev) { window.LAFM = this; console.info('[dev] window.LAFM available'); }
        // lafm-trailer.html (or #trailer): open straight on the trailer's "press play" screen
        if (window.LAFM_TRAILER || location.hash === '#trailer') this.trailer.showStart();
      } catch (e) {
        console.error(e);
        G.$('loading').classList.remove('show');
        G.$('errTitle').textContent = e.user || 'Không thể khởi động game';
        G.$('errFix').textContent = e.fix || ('Chi tiết: ' + (e && e.message ? e.message : String(e)) + '. Hãy tải lại trang (F5).');
        G.$('errorBox').classList.add('show');
      }
    }
    // yield one frame; falls back to a timer so loading also progresses in background tabs
    frame() { return new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); }); }
    webglOK() { try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; } }
    initRenderer() {
      const r = this.renderer = new THREE.WebGLRenderer({ antialias: !window.DONLON_MOBILE /* [C] phone mode: no MSAA */, powerPreference: 'high-performance' });
      r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
      r.setSize(innerWidth, innerHeight);
      r.outputColorSpace = THREE.SRGBColorSpace;
      /* [Đợt 1] three.js reads every program's info log after linking, which forces the driver to finish compiling right there
         (98 % of the 2.8 s freeze was getProgramInfoLog). Off by default; ?shadercheck turns it back on to debug shaders. */
      r.debug.checkShaderErrors = new URLSearchParams(location.search).has('shadercheck');
      G.$('view').appendChild(r.domElement);
      r.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ui && this.ui.toast('Mất ngữ cảnh WebGL — hãy tải lại trang.'); });
      this.scene = new THREE.Scene();
      /* [Đợt 2 – A2-1] the light pool (lightpool_c.js) used to install itself 4 s later: every shader compiled before that (the boot warm-up included)
         had a different light count and was compiled AGAIN when the 10 point + 2 spot dummy lights appeared. Installed now, before anything compiles. */
      if (G.LightPoolC && G.LightPoolC.install && !G.A2.off('nopoolearly')) { try { G.LightPoolC.install(this.scene); } catch (e) { console.warn('[A2] light pool', e); } }
      // ULTRA-MAN uses a small, self-cleaning VFX layer. It is additive and
      // does not replace the shared combat particle system.
      this.ultraVFX = G.UltraManVFX ? new G.UltraManVFX(this.scene) : null;
      this.skyColor = new THREE.Color('#8ec9f5');
      this.scene.background = this.skyColor.clone();
      this.scene.fog = new THREE.Fog(this.skyColor.clone(), 40, 120);
      this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.08, 600);
      this.hemi = new THREE.HemisphereLight(0xffffff, 0x6b5a45, 2.1); this.scene.add(this.hemi);
      this.sun = new THREE.DirectionalLight(0xfff1dd, 2.2); this.sun.position.set(-30, 60, 20); this.scene.add(this.sun);
      // clouds (moving)
      this.clouds = new THREE.Group();
      const cm = this.cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
      const R = G.rng(5);
      // every cloud layer is ONE merged mesh (was one draw call per cloud box)
      const merge = boxes => {
        const pos = [], idx = [];
        for (const [w, h, d, x, y, z] of boxes) {
          const bg = new THREE.BoxGeometry(w, h, d); bg.translate(x, y, z);
          const p = bg.attributes.position.array, base = pos.length / 3;
          for (let i = 0; i < p.length; i++) pos.push(p[i]);
          for (const i of bg.index.array) idx.push(base + i);
          bg.dispose();
        }
        const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setIndex(idx); g2.computeBoundingSphere();
        return g2;
      };
      const white = [];
      for (let i = 0; i < 40; i++) white.push([8 + R() * 14, 1.5, 6 + R() * 10, R() * 320 - 60, 80 + R() * 8, R() * 320 - 60]);
      this.clouds.add(new THREE.Mesh(merge(white), cm));
      // extra low, thick overcast layer (only shown on the Part 3 island)
      this.overcast = new THREE.Group();
      const om = new THREE.MeshBasicMaterial({ color: 0x9aa3a8, transparent: true, opacity: 0.9, fog: false });
      const oWhite = [], oGrey = [];
      for (let i = 0; i < 70; i++) (i % 3 ? oWhite : oGrey).push([14 + R() * 24, 2 + R() * 2, 10 + R() * 18, R() * 420 - 110, 76 + R() * 10, R() * 420 - 110]);
      this.overcast.add(new THREE.Mesh(merge(oWhite), cm)); this.overcast.add(new THREE.Mesh(merge(oGrey), om));
      for (const m of [...this.clouds.children, ...this.overcast.children]) if (m.isMesh) m.frustumCulled = false;
      this.overcast.visible = false; this.clouds.add(this.overcast);
      this.scene.add(this.clouds);
      const sunDisc = this.sunDisc = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ color: 0xfff6c0, fog: false }));
      sunDisc.position.set(-120, 160, 60); sunDisc.lookAt(64, 0, 96); this.scene.add(sunDisc);
      this.envHemi = 2.1; this.envSun = 2.2;
      window.addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); });
    }
    wireEvents() {
      const E = this.events;
      E.on('inventoryChanged', e => { this.ui.renderHotbar(); this.updatePlayerGear(); if (this.ui.modal === 'inventory') this.ui.renderInventory(); if (!e.selOnly) this.saveSoon(); });
      E.on('playerDowned', () => {
        if (this.bossfight.active) { this.bossfight.fail(); return; }
        if (this.part3 && this.part3.fight.active) { this.part3.fight.fail(); return; }
        if (this.combat.active) return; // Part 1 arena handles its own defeat
        if (this.practice.active) { this.practice.fail(); return; }
        const sp = this.spawnPoint() || (this.player.lastSafe.lengthSq() ? this.player.lastSafe : G.LAYOUT.spawn);
        this.player.teleport(sp); this.player.hp = this.player.maxHp; this.ui.hint('Bạn bị hạ gục — hồi phục tại chỗ an toàn.');
      });
      E.on('itemAdded', e => { this.ui.itemToast(e.id, e.n); this.audio.play('pickup'); });
      E.on('saveError', err => this.ui.toast(err === 'quota' ? 'Bộ nhớ trình duyệt đầy — không lưu được! Hãy xoá bớt dữ liệu trang web.' : 'Lỗi khi lưu game (localStorage bị chặn?).'));
      E.on('saveRestoredFromBackup', () => this.ui && this.ui.toast('Save chính bị lỗi — đã khôi phục từ bản sao lưu.'));
      E.on('puzzleSolved', () => this.quests.poll(true));
      this.input.onLockChange = locked => {
        if (!locked && this.isPlaying() && !this.ui.modal && !this.dialogue.active && !this.cutscene.active && !this._noPauseOnUnlock && !this.paused) this.pause();
        this._noPauseOnUnlock = false;
      };
      this.renderer.domElement.addEventListener('click', () => { if (this.isPlaying() && !this.ui.modal && !this.paused && !this.cutscene.active) { this.audio.ensure(); this.input.lock(); } });
      window.addEventListener('beforeunload', () => { if (this.isPlaying()) this.saveNow('unload'); });
      document.addEventListener('visibilitychange', () => { if (document.hidden && this.isPlaying()) this.saveNow('hidden'); });
      /* [Đợt 2 – A2-12] the 30 s autosave (JSON.stringify of the whole state + localStorage write) landed in the middle of fights and cutscenes:
         skipped while fighting / in a cutscene / dialogue / staging, and run when the browser is idle. ?nosaveskip = old behaviour. */
      setInterval(() => {
        if (!this.isPlaying() || this.cutscene.active || this._travelling) return;
        if (G.A2.off('nosaveskip')) { this.saveNow('auto'); return; }
        if (this._a2Stage || this.dialogue.active || this.inFight()) return;
        const run = () => { if (this.isPlaying() && !this.cutscene.active && !this._travelling && !this._a2Stage && !this.inFight()) this.saveNow('auto'); };
        if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 4000 }); else setTimeout(run, 0);
      }, 30000);
    }
    isPlaying() { return this.mode !== 'menu' && this.mode !== 'trailer'; } // the trailer never saves
    // any encounter running (boss fight, Part 1 duel, practice arena)?
    inFight() { for (const m of G.Combat.managers) if (m.active) return true; return false; }
    endAllFights() {
      if (this.combat && this.combat.active) this.combat.stop();
      if (this.practice && this.practice.active) this.practice.end(true);
      if (this.bossfight) this.bossfight.end(true);
      for (const m of [...G.Combat.managers]) m.end(true);
      if (this.weapons) { this.weapons.forced = null; this.weapons.action = null; this.weapons.lockTarget = null; }
      if (this.ui) this.ui.showCombatHud(false);
    }
    lockSoon() { if (this.isPlaying() && !this.ui.modal && !this.paused) this.input.lock(); }

    // ------------------------------------------------------------------ worlds
    makeBoat(p) {
      const g = new THREE.Group(), L = c => new THREE.MeshLambertMaterial({ color: c });
      const wood = L('#8a5a32'), dark = L('#5b3a1e'), sail = L('#efe6d0'), red = L('#b03a2e');
      const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
      box(1.6, 0.25, 4.2, dark, 0, 0, 0);                       // keel / bottom
      box(0.2, 0.7, 4.2, wood, -0.9, 0.3, 0); box(0.2, 0.7, 4.2, wood, 0.9, 0.3, 0);
      box(2.0, 0.7, 0.2, wood, 0, 0.3, -2.1); box(1.2, 0.7, 0.2, wood, 0, 0.3, 2.1);
      box(0.6, 0.6, 0.6, wood, 0, 0.35, 2.5).rotation.y = Math.PI / 4; // bow
      box(1.6, 0.12, 0.5, dark, 0, 0.45, 0.6); box(1.6, 0.12, 0.5, dark, 0, 0.45, -1.2); // seats
      box(0.12, 3.2, 0.12, dark, 0, 1.9, 0.2);                  // mast
      const s = box(0.05, 2.0, 1.5, sail, 0.04, 2.3, -0.35); s.rotation.y = 0.15;
      box(0.06, 0.4, 0.6, red, 0, 3.6, 0.45);                   // flag
      for (const sx of [-1, 1]) { const o = box(0.08, 0.08, 2.4, dark, sx * 1.2, 0.5, -0.4); o.rotation.x = 0.4; o.rotation.z = sx * 0.5; }
      g.position.set(p.x, p.y, p.z); g.rotation.y = p.yaw || 0;
      g.userData.baseY = p.y;
      this.scene.add(g);
      return g;
    }
    // ocean that continues to the horizon outside the island bounds (a ring around the map)
    makeOcean(W, sl) {
      const S = 2000, shape = new THREE.Shape();
      shape.moveTo(-S, -S); shape.lineTo(W.WX + S, -S); shape.lineTo(W.WX + S, W.WZ + S); shape.lineTo(-S, W.WZ + S); shape.lineTo(-S, -S);
      const hole = new THREE.Path(); hole.moveTo(0, 0); hole.lineTo(0, W.WZ); hole.lineTo(W.WX, W.WZ); hole.lineTo(W.WX, 0); hole.lineTo(0, 0);
      shape.holes.push(hole);
      const geo = new THREE.ShapeGeometry(shape);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
      const mat = new THREE.MeshPhongMaterial({ map: G.waterTex, color: 0xb7cde6, transparent: true, opacity: 0.93, shininess: 90, specular: new THREE.Color(0x9fc8ff), side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(geo, mat); m.rotation.x = Math.PI / 2; m.position.y = sl + 0.88; m.renderOrder = 3;
      // dark sea floor under the horizon so you never see the sky through the water
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(S * 3, S * 3), new THREE.MeshBasicMaterial({ color: 0x1d3c55 }));
      floor.rotation.x = -Math.PI / 2; floor.position.set(W.WX / 2, sl - 12, W.WZ / 2);
      const grp = new THREE.Group(); grp.add(m); grp.add(floor); this.scene.add(grp);
      return grp;
    }
    // [C] 27/11 user "sao bạn không thay cả map bằng model mới từ đầu luôn mà phải load": a world was shown as soon as its voxel
    // blocks were built, and the real-model map (envmap.js) replaced them seconds later in front of the player (old blocks first,
    // then the swap). The loading screen now waits for the model map of the world (max 30 s, then it carries on as before).
    async envReady(W) {
      if (!W) return W;
      const waits = [], p = G.EnvMap && G.EnvMap.maps && G.EnvMap.maps[W.id];
      if (p && !(W.envmap && W.envmap.userData.ready)) waits.push(p.catch(() => { }));
      /* [Đợt 2 – A2-2] Hanoi / Trường Sa / the Vietnam market have no G.EnvMap.maps entry: their model layers (HanoiMap, TruongSaMap,
         VietnamDetails.marketReady) used to finish AFTER the player was already in. The loading screen now waits for them too. ?nomapwait = old. */
      if (!G.A2.off('nomapwait')) {
        const d = W.id === 'hanoi' ? this.part4Details && this.part4Details.hanoi && this.part4Details.hanoi.hanoiReady
          : W.id === 'truongsa' ? this.part4Details && this.part4Details.truongsa && this.part4Details.truongsa.tsReady
            : W.id === 'vietnam' ? this.vietnamDetails && this.vietnamDetails.marketReady : null;
        if (d && d.then) waits.push(d.catch(() => { }));
        const ph = G.EnvMap && typeof G.EnvMap.photoReady === 'function' ? G.EnvMap.photoReady() : null; /* [C] C-6: chunk photo materials ready (no late recompile) */
        if (ph && ph.then) waits.push(ph.catch(() => { }));
      }
      if (!waits.length) return W;
      const lt = G.$('loadText'), was = lt ? lt.textContent : '';
      if (lt) lt.textContent = 'Đang dựng bản đồ…';
      await Promise.race([Promise.all(waits), new Promise(r => setTimeout(r, 30000))]);
      if (lt && lt.textContent === 'Đang dựng bản đồ…') lt.textContent = was;
      return W;
    }
    // [Đợt 2 – A2-4] the voxel chunk meshes of a world whose real-model map is shown (W.envHideVoxels + holder ready) are never seen: skip them.
    // The block DATA (collision, light, edits) is untouched. Chunks still build lazily on setBlock / updateDirty, and when ?vox / ?nomap / a failed map
    // make the blocks visible. ?keepbuild / ?oldload = always build.
    a2VoxelsHidden(W) {
      if (!W || !W.envHideVoxels || !W.envmap || !W.envmap.userData.ready) return false;
      const st = W.envmap.userData.stats;
      if (Array.isArray(st) && st.length > 1 && st.slice(0, -1).every(s => s && s.error)) { W.envHideVoxels = false; if (W.envmap.visible) W.group.visible = true; return false; } // every model scene failed: show the blocks instead of an empty world
      return true;
    }
    a2Build(W) {
      if (!W) return false;
      if (!G.A2.off('keepbuild') && this.a2VoxelsHidden(W)) { W.dirty.clear(); W._a2NoMesh = true; return false; }
      W._a2NoMesh = false; W.buildAll(); return true;
    }
    // [Đợt 2 – A2-4] relight only when the block data differs from what was lit last time (every session start used to relight all worlds)
    a2Light(W) {
      if (!W) return false;
      if (G.A2.off()) { W.computeLightAll(); return true; }
      const h = G.A2.hash(W.data);
      if (W._a2LitHash === h) return false;
      W.computeLightAll(); W._a2LitHash = h; return true;
    }
    async ensureIsland() {
      if (this.worlds.island) return this.envReady(this.worlds.island); /* [C] wait for the model map */
      const W = new G.WorldManager(this.scene, { id: 'island', WX: 224, WY: 72, WZ: 224, outside: 0, minLight: 0.075 });
      W.setVisible(false);
      G.generateIsland(W);
      W.baseData = W.data.slice();
      this.worlds.island = W;
      this.boats.island = this.makeBoat(G.ISLAND.boat); this.boats.island.visible = false;
      this.ocean = this.makeOcean(W, G.ISLAND.SL); this.ocean.visible = false;
      return this.envReady(W); /* [C] wait for the model map */
    }
    // Part 3 island (Đảo Bí Ẩn): overcast, graded world (lamp warmth, wind sway), own ocean ring and props
    async ensureRE4() {
      if (this.worlds.re4) return this.envReady(this.worlds.re4); /* [C] wait for the model map */
      const W = new G.WorldManager(this.scene, { id: 're4', WX: 208, WY: 72, WZ: 208, outside: 0, // 16×16 chunks: a 32×32 column cut draw calls but made every dig a 200 ms freeze minLight: 0.13, lightFalloff: 0.85, graded: true, grade: { sat: 0.8, tint: [0.97, 1.0, 0.975], warm: [1.1, 0.9, 0.64], lift: 0.012 }, waterColor: 0xaebfbd,
        tints: { GRASS: [0.8, 0.88, 0.72], TALLGRASS: [0.8, 0.88, 0.72], LEAVES: [0.74, 0.84, 0.7], SAND: [0.92, 0.91, 0.86], FARMLAND_WET: [0.9, 0.9, 0.88] } });
      W.setVisible(false);
      G.generateRE4(W);
      W.baseData = W.data.slice();
      this.worlds.re4 = W;
      this.oceanRE4 = this.makeOcean(W, G.RE4.SL); this.oceanRE4.visible = false;
      this.oceanRE4.children[0].material.color.set(0x9fb2b4); this.oceanRE4.children[1].material.color.set(0x1f3238);
      this.oceanRE4.children[1].position.y = -0.6; // dark sea-floor plane below bedrock: never cuts through the underground base
      this.re4fx = new G.RE4FX(this);
      return this.envReady(W); /* [C] wait for the model map */
    }
    async ensureVietnam(o) {
      /* [Đợt 2 – A2-7] the 6 surveillance photos (4 Characters + an off-screen render with its own shaders, ~1.5 s after entering) are taken here, behind the
         loading screen, once. ensureVietnam({ photos: false }) skips them (Part 3 epilogue preloads the campus mid-cutscene; they are taken at the next entry). */
      const photos = () => { if (!(o && o.photos === false) && !G.A2.off('nophotosearly') && this.vietnamDetails && this.vietnamDetails.makePhotos && !this.vietnamDetails.photosDone) return G.A2.yield().then(() => { try { this.vietnamDetails.makePhotos(); } catch (e) { console.warn('[A2] makePhotos', e); } }); };
      if (this.worlds.vietnam) { const W0 = await this.envReady(this.worlds.vietnam); /* [C] wait for the model map */ await photos(); return W0; }
      const W = new G.WorldManager(this.scene, { id: 'vietnam', WX: G.VIETNAM.WX, WY: G.VIETNAM.WY, WZ: G.VIETNAM.WZ, outside: 0, minLight: 0.12, lightFalloff: 0.86, graded: true, grade: { sat: 0.92, tint: [1.0, 0.99, 0.94], warm: [1.08, 0.94, 0.72], lift: 0.018 } });
      W.setVisible(false); G.generateVietnam(W); W.baseData = W.data.slice(); this.worlds.vietnam = W;
      this.vietnamDetails = new G.VietnamDetails(this); this.vietnamDetails.show(false);
      await this.envReady(W); /* [C] wait for the model map */
      await photos();
      return W;
    }
    // [Đợt 2 – A2-3] the Trường Sa model map bakes the voxel data (structures + light) the moment it starts: apply the saved edits to the block data first
    // so it is built once, on the final data (before: build on base data, then edits + a second relight + second buildAll)
    a2PreEdits(W, key, state) {
      if (G.A2.off('nopreedit')) return;
      const st = state || this.state, ed = (st && st[key]) || {};
      W.data.set(W.baseData); W.applyEdits(ed); W.edits = Object.assign({}, ed);
    }
    async ensureHanoi() {
      if (this.worlds.hanoi) return this.envReady(this.worlds.hanoi); /* [C] wait for the model map */
      const W = new G.WorldManager(this.scene, { id: 'hanoi', WX: G.P4_HANOI.WX, WY: G.P4_HANOI.WY, WZ: G.P4_HANOI.WZ, outside: G.B.STONE, minLight: 0.13, lightFalloff: 0.87, graded: true, grade: { sat: 0.93, tint: [1.0, 0.99, 0.96], warm: [1.1, 0.94, 0.74], lift: 0.018 } });
      W.setVisible(false); G.generateHanoi(W); W.baseData = W.data.slice(); this.worlds.hanoi = W;
      if (!this.part4Details) this.part4Details = {};
      this.part4Details.hanoi = new G.P4Details(this, 'hanoi'); this.part4Details.hanoi.show(false);
      return this.envReady(W); /* [C] wait for the model map */
    }
    async ensureTruongSa(state) {
      if (this.worlds.truongsa) return this.envReady(this.worlds.truongsa); /* [C] wait for the model map */
      const W = new G.WorldManager(this.scene, { id: 'truongsa', WX: G.P4_TRUONGSA.WX, WY: G.P4_TRUONGSA.WY, WZ: G.P4_TRUONGSA.WZ, outside: 0, minLight: 0.085, lightFalloff: 0.84, graded: true, grade: { sat: 0.9, tint: [0.94, 1.0, 1.0], warm: [1.08, 0.95, 0.74], lift: 0.02 }, waterColor: 0x76b9c7 });
      W.setVisible(false); G.generateTruongSa(W); W.baseData = W.data.slice(); this.worlds.truongsa = W;
      this.oceanTruongSa = this.makeOcean(W, G.P4_TRUONGSA.sea); this.oceanTruongSa.visible = false;
      this.a2PreEdits(W, 'truongsaEdits', state); /* [Đợt 2 – A2-3] edits first, then the map bakes once */
      if (!this.part4Details) this.part4Details = {};
      this.part4Details.truongsa = new G.P4Details(this, 'truongsa'); this.part4Details.truongsa.show(false);
      return this.envReady(W); /* [C] wait for the model map (+ [Đợt 2] TruongSaMap.build, see envReady) */
    }
    resetVietnamWorld(state) {
      const W = this.worlds.vietnam;
      W.data.set(W.baseData); W.edits = {}; this.a2Light(W); this.a2Build(W); /* [Đợt 2] was computeLightAll + buildAll */
      // Older Vietnam saves could contain a position captured while the player
      // was falling through the unfinished map. Do not restore a point in air,
      // outside the campus, or inside a solid block; use the safe gate spawn.
      const p = state && state.playerPosition;
      if (!p) return;
      const ix = Math.floor(p.x), iy = Math.floor(p.y), iz = Math.floor(p.z);
      const clear = W.inBounds(ix, Math.max(0, iy), iz) &&
        p.x >= 1.5 && p.z >= 1.5 && p.x <= W.WX - 1.5 && p.z <= W.WZ - 1.5 &&
        p.y >= 4 && p.y < W.WY - 2 &&
        !W.aabbCollides(p.x - 0.3, p.y, p.z - 0.3, p.x + 0.3, p.y + 1.8, p.z + 0.3) &&
        W.isSolid(ix, iy - 1, iz);
      if (!clear) {
        state.playerPosition = null;
        state.playerYaw = G.VIETNAM.spawn.yaw;
        state._vietnamSpawnReset = true;
      }
    }
    resetHanoiWorld(state) {
      const W = this.worlds.hanoi; W.data.set(W.baseData); W.applyEdits((state && state.hanoiEdits) || {}); W.edits = Object.assign({}, (state && state.hanoiEdits) || {}); this.a2Light(W); this.a2Build(W); /* [Đợt 2] was computeLightAll + buildAll */
      /* [fix 09/12] same guard as Trường Sa / Vietnam: a saved point inside a block or in the air (e.g. the menu position written by the old
         loading-screen save bug) falls back to the hall spawn */
      const p = state && state.playerPosition;
      const clear = p && W.inBounds(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) && p.x > 1.5 && p.z > 1.5 && p.x < W.WX - 1.5 && p.z < W.WZ - 1.5 && p.y >= 4 && p.y < W.WY - 2 && !W.aabbCollides(p.x - 0.3, p.y, p.z - 0.3, p.x + 0.3, p.y + 1.8, p.z + 0.3) && W.isSolid(Math.floor(p.x), Math.floor(p.y - 1), Math.floor(p.z));
      if (p && !clear) { state.playerPosition = null; state.playerYaw = G.P4_HANOI.spawn.yaw; }
    }
    resetTruongSaWorld(state) {
      const W = this.worlds.truongsa; W.data.set(W.baseData); W.applyEdits((state && state.truongsaEdits) || {}); W.edits = Object.assign({}, (state && state.truongsaEdits) || {}); this.a2Light(W); this.a2Build(W); /* [Đợt 2] was computeLightAll + buildAll (TruongSaMap already lit + baked this exact data) */
      const p = state && state.playerPosition;
      const clear = p && W.inBounds(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) && p.x > 1.5 && p.z > 1.5 && p.x < W.WX - 1.5 && p.z < W.WZ - 1.5 && p.y >= 4 && p.y < W.WY - 2 && !W.aabbCollides(p.x - 0.3, p.y, p.z - 0.3, p.x + 0.3, p.y + 1.8, p.z + 0.3) && W.isSolid(Math.floor(p.x), Math.floor(p.y - 1), Math.floor(p.z));
      if (p && !clear) { state.playerPosition = null; state.playerYaw = G.P4_TRUONGSA.spawn.yaw; state._truongSaSpawnReset = true; }
    }
    resetRE4World(state) {
      const W = this.worlds.re4;
      W.data.set(W.baseData);
      let edits = state.re4Edits || {};
      const r = this.story.repairEdits(edits, W, 're4'); edits = state.re4Edits = r.edits;
      W.applyEdits(edits);
      this.a2Light(W); this.a2Build(W); /* [Đợt 2] was computeLightAll + buildAll */
    }
    spawnPoint() { return this.worldId === 'island' ? G.ISLAND.spawn : this.worldId === 're4' ? G.RE4.spawn : this.worldId === 'hanoi' ? G.P4_HANOI.spawn : this.worldId === 'truongsa' ? G.P4_TRUONGSA.spawn : null; }
    resetIslandWorld(state) {
      const W = this.worlds.island;
      W.data.set(W.baseData);
      let edits = state.islandEdits || {};
      if (state.mode !== 'sandbox') { const r = this.story.repairEdits(edits, W, 'island'); edits = state.islandEdits = r.edits; }
      W.applyEdits(edits);
      this.a2Light(W); this.a2Build(W); /* [Đợt 2] was computeLightAll + buildAll */
    }
    // instant switch of the active world (rendering, NPCs, systems)
    switchWorld(id) {
      if (this.worldId === id && this.world === this.worlds[id]) return;
      if (G.MobileC) G.MobileC.beforeSwitch(this, id); /* [C] phone mode: rebuild the voxel chunks freed while this world was hidden */
      { const tw = this.worlds[id]; if (tw && tw._a2NoMesh && !this.a2VoxelsHidden(tw)) this.a2Build(tw); } /* [Đợt 2] the blocks became visible after all: mesh them now */
      for (const k in this.worlds) this.worlds[k].setVisible(k === id);
      this.world = this.worlds[id]; this.worldId = id;
      if (this.boats.main) this.boats.main.visible = id === 'main';
      if (this.boats.island) this.boats.island.visible = id === 'island';
      if (this.ocean) this.ocean.visible = id === 'island';
      if (this.oceanRE4) this.oceanRE4.visible = id === 're4';
      if (this.oceanTruongSa) this.oceanTruongSa.visible = id === 'truongsa';
      if (this.re4fx) this.re4fx.show(id === 're4');
      if (this.vietnamDetails) this.vietnamDetails.show(id === 'vietnam');
      if (this.part4Details) { if (this.part4Details.hanoi) this.part4Details.hanoi.show(id === 'hanoi'); if (this.part4Details.truongsa) this.part4Details.truongsa.show(id === 'truongsa'); }
      this.particles.clear(); this.blocks.clearGhosts(); this.ui.waypoint(null);
      if (G.MobileC) G.MobileC.afterSwitch(this, id); /* [C] phone mode: free the hidden worlds (GPU + chunk meshes) */
      if (this.combat.active) this.combat.stop();
      this.fogFar = id === 'island' ? 230 : id === 're4' ? 135 : id === 'vietnam' ? 155 : id === 'hanoi' ? 150 : id === 'truongsa' ? 190 : 120;
      // sky: overcast late afternoon on the Part 3 island (grey-blue, diffuse light, no sun disc) — bright enough to see
      const re4 = id === 're4', vn = id === 'vietnam', hn = id === 'hanoi', ts = id === 'truongsa';
      this.skyColor.set(re4 ? '#a7b1b5' : ts ? '#8fb9c9' : vn ? '#9dbbc7' : hn ? '#b8cad7' : '#8ec9f5');
      this.cloudMat.color.set(re4 ? '#c3c8ca' : ts ? '#d8edf0' : vn ? '#d7e1dc' : '#ffffff'); this.cloudMat.opacity = re4 ? 0.95 : ts ? 0.82 : 0.85;
      this.overcast.visible = re4; this.sunDisc.visible = !re4;
      this.envHemi = re4 ? 1.9 : ts ? 2.15 : vn ? 2.25 : hn ? 2.2 : 2.1; this.envSun = re4 ? 1.15 : ts ? 2.0 : vn ? 2.0 : hn ? 1.9 : 2.2;
      this.sun.color.set(re4 ? '#e8e4da' : ts ? '#fff4db' : vn ? '#fff1d4' : hn ? '#fff0d4' : '#fff1dd');
      this._camInit = false;
    }
    canSail() { return this.mode === 'sandbox' || this.mode === 'island' || this.mode === 'part2' || (this.state && this.state.storyComplete); }
    // held weapon / shield / armour shown on the player's model
    updatePlayerGear() {
      const c = this.player.char; if (!c) return;
      const h = this.inventory.held(), wid = h && G.WEAPONS[h.id] ? h.id : null;
      if (c.weaponId !== wid && !(this.combat.active && !wid)) c.setWeapon(wid);
      const sh = this.inventory.count(G.I.DIAMOND_SHIELD) ? 'diamond' : this.inventory.count(G.I.SHIELD) ? 'wood' : null;
      if (c._shieldKind !== sh) { c.setShield(sh); c._shieldKind = sh; }
      const ar = (this.inventory.count(G.I.DIAMOND_ARMOR) || (this.state && this.state.part2 && this.state.part2.diamondGear)) ? 'diamond' : null;
      if (c._armorKind !== ar) { c.setArmor(ar); c._armorKind = ar; }
      if (ar && this.player.maxHp < 40) { this.player.maxHp = 40; }
      const songHoa = c.key === 'lon' && this.state && this.state.lonSongHoaArmor;
      if (songHoa && G.attachLonSongHoaArmor) { const overlay = G.attachLonSongHoaArmor(c); overlay.active = true; }
      else if (c.songHoaArmor && G.detachLonSongHoaArmor) G.detachLonSongHoaArmor(c);
      if (this.weapons) this.weapons.armorBonus = songHoa && c.songHoaArmor && c.songHoaArmor.guardT > 0 ? 55 : 0;
    }
    enableLonSongHoaArmor(enabled, announce) {
      if (!this.state || !this.player || !this.player.char || this.player.char.key !== 'lon') return false;
      enabled = !!enabled; this.state.lonSongHoaArmor = enabled; if (enabled) this.state.songHoaUnlocked = true;
      this.updatePlayerGear(); const a = this.player.char.songHoaArmor;
      if (enabled && a) { a.trigger('armorActivation', 1.25); a.setHelmet(false, true); }
      if (announce !== false && this.ui) this.ui.hint(enabled ? 'HỎA ẢNH — SONG HỎA ARMOR đã kích hoạt. R: Pulse · Z: Dash · X: Guard · V: Twin Strike · B: Overdrive · H: Helmet.' : 'Đã tháo HỎA ẢNH — SONG HỎA ARMOR.');
      this.saveNow('lonArmor'); return enabled;
    }
    toggleLonSongHoaArmor() { return this.enableLonSongHoaArmor(!(this.state && this.state.lonSongHoaArmor), true); }
    cameraShake(a, d) { this._shake = { a: Math.min(0.35, a), t: d, d }; }
    setMood(kind, k) { this.mood = kind ? { kind, k: k == null ? 1 : k } : null; }
    async travel(to) {
      if (this._travelling) return;
      if (to === 'island' && !this.canSail()) { this.ui.hint('⛵ Thuyền ra Đảo Đầu Lâu chỉ khởi hành sau khi bạn hoàn thành Phần 1.', 3.5); return; }
      if (to === 'main' && this.mode === 'island') { this.ui.confirm('Rời Đảo Đầu Lâu?', 'Tiến trình trên đảo đã được lưu. Quay về menu chính?', () => this.toMenu()); return; }
      this._travelling = true;
      this.input.reset();
      this.ui.fade(true, 0.6); this.audio.play('water');
      await new Promise(r => setTimeout(r, 650));
      this.saveNow('travel');
      G.$('loading').classList.add('show'); G.$('loadText').textContent = to === 'island' ? 'Đang ra khơi tới Đảo Đầu Lâu...' : 'Đang quay về bộ lạc Hạnh và Phúc...'; G.$('loadFill').style.width = '60%';
      await this.frame(); await this.frame();
      try {
        if (to === 'island') { await this.ensureIsland(); if (!this._islandReady) { this.resetIslandWorld(this.state); this._islandReady = true; } }
        this.switchWorld(to);
        const sp = to === 'island' ? G.ISLAND.spawn : G.LAYOUT.farm.dockSpawn;
        this.player.teleport(sp, sp.yaw);
        this.story.setupNPCs();
        this.state.world = to;
        this.audio.startMusic(to === 'island' ? 'village' : 'village');
        this.saveNow('travel');
        setTimeout(() => this.events.emit('travelled', to), 200);
      } catch (e) { console.error(e); this.ui.toast('Không thể chuyển vùng: ' + e.message); }
      await this.a2WarmLoad({ text: 'Biên dịch đồ hoạ…', frameFirst: true }); /* [Đợt 2 – A2-1] one frame so the camera sits at the arrival point, then shaders + textures, then the screen opens */
      this._a2EnterAt = performance.now();
      G.$('loading').classList.remove('show');
      this.ui.fade(false, 0.8);
      this.ui.chapterCard(to === 'island' ? 'PHẦN 2' : 'PHẦN 1', to === 'island' ? 'Đảo Đầu Lâu' : 'Bộ lạc Hạnh và Phúc', to === 'island' ? 'Skull Island — vùng đất mới của Phần 2' : 'Về lại đất liền');
      this._travelling = false;
      this.lockSoon();
    }
    interactables() {
      if (this.mode === 'part4' && this.part4) return this.part4.interactables();
      if (this.worldId === 'vietnam') { // leave the campus at the street gate (no boat here)
        const s = G.VIETNAM.spawn;
        return [{ pos: { x: s.x, y: s.y, z: s.z + 2 }, r: 3, label: 'Rời khuôn viên Đai Nồng (về menu)', action: () => this.ui.confirm('Rời khuôn viên?', 'Vị trí của bạn đã được lưu. Quay về menu chính?', () => this.toMenu()) }];
      }
      if (this.worldId === 're4') {
        const h = G.RE4.heli;
        return [{ pos: h, r: 5, label: 'Rời Đảo Bí Ẩn (về menu)', action: () => this.ui.confirm('Rời Đảo Bí Ẩn?', 'Vị trí của bạn đã được lưu. Quay về menu chính?', () => this.toMenu()) }];
      }
      if (this.worldId === 'hanoi') {
        const s = G.P4_HANOI.spawn;
        return [{ pos: s, r: 4, label: 'Rời hội trường Hà Nội (về menu)', action: () => this.ui.confirm('Rời hội trường Hà Nội?', 'Vị trí của bạn đã được lưu. Quay về menu chính?', () => this.toMenu()) }];
      }
      if (this.worldId === 'truongsa') {
        const s = G.P4_TRUONGSA.spawn;
        return [{ pos: s, r: 4, label: 'Rời Trường Sa (về menu)', action: () => this.ui.confirm('Rời Trường Sa?', 'Vị trí của bạn đã được lưu. Quay về menu chính?', () => this.toMenu()) }];
      }
      if (this.worldId === 'island') {
        const b = G.ISLAND.boat;
        return [{ pos: b, r: 5.2, label: this.mode === 'island' ? 'Lên thuyền rời đảo (về menu)' : 'Lên thuyền về đất liền', action: () => this.travel('main') }];
      }
      const b = G.LAYOUT.farm.boat;
      return [{ pos: b, r: 4.6, label: 'Lên thuyền ra <b>Đảo Đầu Lâu</b>', action: () => this.travel('island') }];
    }

    // ------------------------------------------------------------------ sessions
    resetWorld(state) {
      const W = this.worlds.main;
      W.data.set(W.baseData);
      if (state.mode !== 'sandbox' && state.worldEdits && this.story) {
        const r = this.story.repairEdits(state.worldEdits, W, 'main');
        state.worldEdits = r.edits;
        if (r.fixed) setTimeout(() => this.ui.toast('🔧 Đã sửa lại ' + r.fixed + ' khối công trình bị phá trước đó.'), 1500);
      }
      W.applyEdits(state.worldEdits || {});
      W.edits = Object.assign({}, state.worldEdits || {});
      const open = state.mode === 'sandbox' || state.storyComplete || state.mode === 'island';
      G.applyGates(W, state.worldFlags || {}, open);
      this.a2Light(W); this.a2Build(W); /* [Đợt 2] was computeLightAll + buildAll (every session start / back to menu relit and re-meshed the whole village) */
    }
    // ------------------------------------------------------------------ [Đợt 2] loading-screen warm-up
    // Measured: the worst frame after entering a map was 0.5-2.9 s (compileAsync results + first texture / geometry uploads happened AFTER the
    // loading screen was gone), then many 100-1000 ms frames in the first 8 s. Now the screen stays up until: the model layers are built
    // (envReady), shaders are compiled (renderer.compileAsync, no draw call while it runs), the textures of everything visible are on the GPU
    // (renderer.initTexture, yielding between slices) and two real frames were drawn. ?nowarmload / ?oldload = previous behaviour.
    async a2InitTextures(sliceMs) {
      const r = this.renderer, props = r.properties, seen = new Set(), list = [];
      const add = t => {
        if (!t || !t.isTexture || seen.has(t)) return; seen.add(t);
        if (t.isVideoTexture || !t.image || !(t.version > 0)) return;
        if (t.image.complete === false) return;
        const p = props && props.get ? props.get(t) : null; if (p && p.__webglTexture) return; // already on the GPU
        list.push(t);
      };
      const mat = m => { if (!m) return; for (const k in m) { const v = m[k]; if (v && v.isTexture) add(v); } if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) add(v); } };
      this.scene.traverseVisible(o => { const m = o.material; if (m) { if (Array.isArray(m)) m.forEach(mat); else mat(m); } });
      let t0 = performance.now(), n = 0;
      for (const t of list) {
        try { r.initTexture(t); n++; } catch (e) { }
        if (performance.now() - t0 > (sliceMs || 8)) { await G.A2.yield(); t0 = performance.now(); }
      }
      return n;
    }
    async a2WarmLoad(o) {
      if (G.A2.off('nowarmload') || window.DONLON_MOBILE /* [C] phone mode: no warm-up (memory) */ || !this.renderer || !this.renderer.compileAsync || !this.camera) return;
      o = o || {};
      const t0 = performance.now(), lt = G.$('loadText'), was = lt ? lt.textContent : '';
      if (lt && o.text) lt.textContent = o.text;
      if (o.pct != null && G.$('loadFill')) G.$('loadFill').style.width = o.pct + '%';
      try {
        if (o.frameFirst) await this.frame();
        this._a2NoRender = true; // no draw call while the parallel compile runs (drawing a program that is not ready would block on the driver)
        await Promise.race([this.renderer.compileAsync(this.scene, this.camera), G.A2.sleep(o.timeout || 20000)]);
        await this.a2InitTextures(o.slice);
        if (G.ModelCacheB && typeof G.ModelCacheB.warm === 'function') { /* [B] templates + hidden copies: shaders + textures */
          try { await Promise.race([G.ModelCacheB.warm(this.renderer, this.camera, this.scene), G.A2.sleep(10000)]); } catch (e) { console.warn('[A2] ModelCacheB.warm', e); }
        }
      } catch (e) { console.warn('[A2] warm-up', e); }
      finally { this._a2NoRender = false; }
      if (o.cam) { // boot: the main loop is not running yet, so draw the first frames here
        const c = o.cam; this.camera.position.set(c.pos[0], c.pos[1], c.pos[2]); this.camera.lookAt(c.look[0], c.look[1], c.look[2]);
        for (let i = 0; i < 2; i++) { try { this.renderer.render(this.scene, this.camera); } catch (e) { } await this.frame(); }
      }
      await this.frame(); await this.frame(); // the first real draws (geometry upload) while the screen is still covered
      if (lt && o.text && lt.textContent === o.text) lt.textContent = was;
      this._a2WarmMs = Math.round(performance.now() - t0);
    }
    // which world / spawn / character a session is about to show (only used to warm the right things; the story code still places everything itself)
    a2Target(state) {
      const m = state.mode, W = this.worlds; let id = 'main', char = null;
      if (m === 'vietnam') { id = 'vietnam'; char = 'lon'; }
      else if (m === 'hanoi') { id = 'hanoi'; char = 'don'; }
      else if (m === 'truongsa' || m === 'lonarmor') { id = 'truongsa'; char = m === 'lonarmor' ? 'lon' : 'don'; }
      else if (m === 'island3' || m === 'part3') { id = 're4'; char = m === 'island3' ? 'don' : null; }
      else if (m === 'part4') id = W[state.world] ? state.world : 'main';
      else if (m === 'sandbox' || m === 'island') { id = state.world === 'island' ? 'island' : 'main'; char = 'don'; }
      else if (m === 'part2') id = state.world === 'island' ? 'island' : 'main';
      else id = state.world === 'island' && state.storyComplete ? 'island' : 'main';
      if (!W[id]) id = 'main';
      const sp = id === 'island' ? G.ISLAND.spawn : id === 're4' ? G.RE4.spawn : id === 'vietnam' ? G.VIETNAM.spawn : id === 'hanoi' ? G.P4_HANOI.spawn : id === 'truongsa' ? G.P4_TRUONGSA.spawn : G.LAYOUT.spawn;
      const pp = state.playerPosition && state.world === id ? state.playerPosition : sp;
      return { id, char, pos: { x: pp.x, y: pp.y, z: pp.z } };
    }
    async a2EnterWarm(state) {
      if (G.A2.off('nowarmload') || window.DONLON_MOBILE || !this.renderer || !this.renderer.compileAsync) return;
      try {
        const t = this.a2Target(state);
        this._a2Hold = true; // logic sleeps: the story managers are not started yet
        if (this.worldId !== t.id || this.world !== this.worlds[t.id]) this.switchWorld(t.id); // the story branch below switches to the same world: no-op then
        if (t.char && this.player && this.player.setCharacter) { try { this.player.setCharacter(t.char); } catch (e) { } }
        this._a2Cam = { pos: [t.pos.x, t.pos.y + 2.2, t.pos.z], look: [t.pos.x, t.pos.y + 1.6, t.pos.z + 10] };
        await this.a2Preload(state.mode); /* [B] ModelCacheB.preload: the story models of this part are fetched + parsed now, not at the first cutscene */
        // the story code creates its characters right after the loading screen (story.js setupNPCs, part2 / part3 addParty): build one of each kind
        // off-screen now so their shaders are already compiled when the real ones appear (thrown away after the warm-up)
        const C = (k, o) => () => new G.Character(k, o || {});
        const vn = () => new G.Character('villager', { name: 'x', lod: 'low', override: { name: 'x', color: '#f4f4f0', skin: '#e0b08c', crop: null, face: null, pants: '#1f2a4a', acc: null, draw: { hair: '#1a1410', mouth: 'smile', brows: false, cheeks: false } } }); // as G.vietnamPeople makes them
        const kinds = state.mode === 'vietnam' ? [vn]
          : state.mode === 'part4' ? [C('don'), C('nhon'), C('chon'), C('lon'), vn, () => G.createVillager('x', '#33415e', '#e0b896', { seed: 3 })]
          : state.mode === 'part3' ? [C('don'), C('nhon'), C('chon2'), () => G.createVillager('x', '#8a4a3a', '#d8a888', { seed: 13 }), () => G.createWitch && G.createWitch()]
            : state.mode === 'part2' ? [C('don'), C('nhon'), C('chon2'), C('lon'), () => G.createVillager('x', '#8a4a3a', '#d8a888', { seed: 13 })]
              : (state.mode === 'story' || state.mode === 'replay') ? [C('lon'), C('nhon'), C('chon'), () => G.createVillager('x', '#8a4a3a', '#d8a888', { seed: 13 })] : [];
        if (kinds.length) this.a2Throwaway(kinds);
        if (G.prewarmPortraits) G.prewarmPortraits(['don', 'lon', 'nhon', 'chon', 'chon2', 'usrep'], 60); // dialogue portraits of the main cast, spread over the next ~0.4 s
        await this.a2WarmLoad({ text: 'Biên dịch đồ hoạ…', pct: 92 });
      } catch (e) { console.warn('[A2] enter warm-up', e); }
      finally { try { this.a2ClearThrowaway(); } catch (e) { } this._a2Hold = false; this._a2NoRender = false; this._a2Cam = null; this._a2EnterAt = performance.now(); this._camInit = false; }
    }
    // [Đợt 2 – A2-5] cutscene staging: black out, let `make()` create the actors / rigs / props while nothing is visible, compile + upload them
    // (with the first shot's camera so geometry is uploaded too), then fade back in. Callers start the cutscene right after the await.
    // o.black: the screen is already black / fading to black (no fade-out here) · o.keepBlack: caller fades in · o.cam: {pos, look} of the first shot
    async a2Stage(make, o) {
      o = o || {};
      if (G.A2.off('nocutwarm') || window.DONLON_MOBILE || !this.renderer || !this.renderer.compileAsync) { return make(); }
      this._a2Stage = (this._a2Stage || 0) + 1; this.input.reset();
      let res; const prevHold = this._a2Hold;
      try {
        if (!o.black) { this.ui.fade(true, 0.3); await G.A2.sleep(340); }
        this._a2Hold = true; // game logic sleeps while everything is covered: nothing created below starts moving before the cutscene does
        try { res = await make(); } catch (e) { console.error('[A2 stage]', e); }
        if (o.cam) this._a2Cam = o.cam;
        await this.a2WarmLoad({ timeout: 8000 });
      } finally { try { this.a2ClearThrowaway(); } catch (e) { } this._a2Hold = prevHold; this._a2Cam = null; this._a2Stage--; this._a2EnterAt = performance.now(); }
      if (!o.keepBlack) this.ui.fade(false, o.fadeIn || 0.5);
      return res;
    }
    // [Đợt 2 – A2-5] rigs a cutscene will create LATER (inside fx steps: transformations, summons, reinforcements) are built once off-screen during the
    // blackout so their shaders / textures are compiled (the real ones then reuse the programs). Same trick as lightpool_c.js warmRigs: the rigs are thrown
    // away afterwards, materials are NOT disposed so three.js keeps the programs. factories: [() => rig, ...] (G.createX() / new G.GlbRig(..) / G.Character)
    a2Throwaway(factories) {
      if (G.A2.off('nocutwarm') || window.DONLON_MOBILE) return;
      const h = this._a2Throw || (this._a2Throw = new THREE.Group()); h.name = 'a2Throwaway'; h.position.set(0, -500, 0);
      this._a2ThrowRigs = this._a2ThrowRigs || [];
      for (const f of factories) { try { const r = f(); const root = r && (r.root || r); if (root && root.isObject3D) { h.add(root); this._a2ThrowRigs.push(r); } } catch (e) { console.warn('[A2] throwaway rig', e); } }
      if (!h.parent) this.scene.add(h);
    }
    a2ClearThrowaway() {
      const h = this._a2Throw; if (!h || !h.parent) return;
      for (const r of this._a2ThrowRigs || []) { try { if (r.mixer && r.mixer.stopAllAction) r.mixer.stopAllAction(); } catch (e) { } }
      this._a2ThrowRigs = [];
      h.traverse(o => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); });
      this.scene.remove(h); h.clear();
    }
    // [Đợt 2 – A2-5] same idea without a blackout, for rigs a fight will spawn later (clones, summoned soldiers): built hidden (never drawn), compiled in
    // parallel by compileAsync (no stall), thrown away when ready. Cheap enough to call when the fight starts.
    a2WarmBackground(factories) {
      if (G.A2.off('nocutwarm') || window.DONLON_MOBILE || !this.renderer || !this.renderer.compileAsync) return;
      const h = new THREE.Group(); h.name = 'a2WarmBg'; h.visible = false; h.position.set(0, -500, 0); const rigs = [];
      for (const f of factories) { try { const r = f(); const root = r && (r.root || r); if (root && root.isObject3D) { h.add(root); rigs.push(r); } } catch (e) { console.warn('[A2] warm rig', e); } }
      if (!rigs.length) return;
      this.scene.add(h);
      const done = () => { for (const r of rigs) { try { if (r.mixer && r.mixer.stopAllAction) r.mixer.stopAllAction(); } catch (e) { } } h.traverse(o => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }); this.scene.remove(h); h.clear(); };
      try { this.renderer.compileAsync(this.scene, this.camera).then(done, done); } catch (e) { done(); }
    }
    // a2Cine(make, firstCam, play): `make` creates the cutscene actors, `play` starts the cutscene. With staging on, `make` runs under a blackout,
    // shaders + textures are warmed with the first shot's camera ({pos:[x,y,z], look:[x,y,z]}), then `play` runs and the screen fades in.
    // ?nocutwarm / ?oldload: exactly the old sequence make(); play(). Returns a Promise (resolved when the cutscene has been started).
    a2Cine(make, cam, play, o) {
      if (G.A2.off('nocutwarm') || window.DONLON_MOBILE || !this.renderer || !this.renderer.compileAsync) { try { make(); } finally { play(); } return Promise.resolve(); }
      const wasBody = document.body.classList.contains('cutscene');
      document.body.classList.add('cutscene'); // HUD off while the screen is black
      return this.a2Stage(make, Object.assign({ cam, keepBlack: true }, o)).then(() => {
        try { play(); } finally {
          if (!this.cutscene.active && !wasBody) document.body.classList.remove('cutscene');
          this.ui.fade(false, (o && o.fadeIn) || 0.5);
        }
      });
    }
    // [Đợt 2] back at the menu: every world ever entered stayed in memory (JS heap 540 MB -> 1250 MB after 5 maps, textures 335 -> 1088). When part C's
    // G.WorldMem.disposeWorld exists the other worlds are disposed and forgotten (entering them again rebuilds them, like the first time); part B's
    // G.ModelCacheB.release frees unused templates. Everything is existence-checked: nothing happens until those APIs are there. ?nodispose = keep all.
    a2ReleaseWorlds() {
      if (G.A2.off('nodispose')) return;
      const drop = o => { if (!o) return; if (o.parent) o.parent.remove(o); o.traverse && o.traverse(c => { if (c.geometry && c.geometry.dispose) c.geometry.dispose(); const ms = c.material ? [].concat(c.material) : []; for (const m of ms) if (m && m.dispose) m.dispose(); }); };
      if (G.WorldMem && typeof G.WorldMem.disposeWorld === 'function') {
        for (const id of Object.keys(this.worlds)) {
          if (id === 'main') continue;
          const W = this.worlds[id];
          try { G.WorldMem.disposeWorld(W); } catch (e) { console.warn('[A2] disposeWorld ' + id, e); continue; }
          try { if (G.EnvMap && typeof G.EnvMap.release === 'function') G.EnvMap.release(id); } catch (e) { console.warn('[A2] EnvMap.release ' + id, e); }
          if (W.group && W.group.parent) W.group.parent.remove(W.group);
          if (W.envmap && W.envmap.parent) W.envmap.parent.remove(W.envmap);
          delete this.worlds[id];
          if (id === 'island') { drop(this.boats.island); delete this.boats.island; drop(this.ocean); this.ocean = null; this._islandReady = false; }
          else if (id === 're4') { drop(this.oceanRE4); this.oceanRE4 = null; if (this.re4fx) { if (this.re4fx.show) this.re4fx.show(false); if (this.re4fx.dispose) this.re4fx.dispose(); } this.re4fx = null; this._re4Ready = false; }
          else if (id === 'vietnam') { if (this.vietnamDetails) { if (this.vietnamDetails.group) drop(this.vietnamDetails.group); } this.vietnamDetails = null; }
          else if (id === 'hanoi' || id === 'truongsa') {
            const d = this.part4Details && this.part4Details[id]; if (d && d.group) drop(d.group); if (this.part4Details) delete this.part4Details[id];
            if (id === 'truongsa') { drop(this.oceanTruongSa); this.oceanTruongSa = null; if (G.TruongSaMap) G.TruongSaMap.flags = []; }
            else if (G.HanoiMap) G.HanoiMap.flags = [];
            if (this.part4 && this.part4.loaded) delete this.part4.loaded[id];
          }
        }
      }
      if (G.ModelCacheB && typeof G.ModelCacheB.release === 'function') { try { G.ModelCacheB.release(['don', 'lon', 'nhon', 'chon', 'Don.glb', 'Lon.glb', 'Nhon.glb', 'Chon_P1.glb']); } catch (e) { console.warn('[A2] ModelCacheB.release', e); } } // keep the menu's Dôn & Lôn (+ friends)
    }
    // models a story mode will need (part B's lists in COORDINATION.md): fetched + parsed behind the loading screen, shaders/textures by ModelCacheB.warm
    a2ModelKeys(mode) {
      // lists from part B (COORDINATION.md "Danh sách model theo bản đồ"); unknown keys only warn once inside ModelCacheB
      if (mode === 'part2') return ['DatC.glb', 'SonP1.glb', 'UALg1.glb', 'UALg2.glb', 'usrep'];
      if (mode === 'part3') return ['Xeno.glb', 'Gang.glb', 'MrX2.glb', 'IronMan_Mark85', 'Goblin.glb', 'Robot.glb', 'Witch.glb', 'USMarine.glb', 'USMarineB.glb', 'DatE.glb', 'SonP2.glb', 'UALg1.glb', 'UALg2.glb', 'don', 'lon', 'nhon', 'chon'];
      if (mode === 'part4') return ['TVMan.glb', 'CameraMan.glb', 'Tillagemon.glb', 'USMarineB.glb', 'DatE.glb', 'SonP2.glb', 'usrep', 'chon2', 'don', 'lon', 'nhon', 'chon'];
      return null;
    }
    async a2Preload(mode) {
      const keys = this.a2ModelKeys(mode);
      if (!keys || G.A2.off('nomodelpreload') || !G.ModelCacheB || typeof G.ModelCacheB.preload !== 'function') return;
      try { await Promise.race([G.ModelCacheB.preload(keys), G.A2.sleep(20000)]); } catch (e) { console.warn('[A2] ModelCacheB.preload', e); }
    }
    async startSession(state, how) {
      G.$('loading').classList.add('show'); G.$('loadText').textContent = 'Đang tải thế giới...'; G.$('loadFill').style.width = '50%';
      await this.frame(); await this.frame();
      this.ui.hide('mainMenu'); this.ui.hide('chapterMenu'); this.ui.hide('pauseMenu'); this.ui.hide('endingScreen');
      this.cutscene.active = false; this.dialogue.active && this.dialogue.finish(true);
      this.combat.active && this.combat.stop();
      this.state = state; this.mode = state.mode; this.paused = false;
      this.part3.cleanup(); if (this.part4) this.part4.cleanup();
      this.story = state.mode === 'part2' ? this.part2 : state.mode === 'part3' ? this.part3 : state.mode === 'part4' && this.part4 ? this.part4 : this.story1;
      this.endAllFights(); this.projectiles.clear(); for (const d of this.weapons.extra) d.dispose(); this.weapons.extra = []; this.part2.clearActors(); this.setMood(null);
      // Menu previews are persistent NPCs; remove them before spawning any world
      // actors so they cannot leak into the selected session (especially Vietnam).
      this.npcs.clear(); this.animals.clear();
      this.quests.completing = false; this.quests.pollT = 0;
      this.switchWorld('main');
      this.particles.clear(); this.blocks.clearGhosts(); this.ui.waypoint(null);
      this.resetWorld(state);
      this._islandReady = false; this._re4Ready = false;
      if (state.world === 'island') {
        G.$('loadText').textContent = 'Đang dựng Đảo Đầu Lâu...'; G.$('loadFill').style.width = '75%';
        await this.frame();
        await this.ensureIsland(); this.resetIslandWorld(state); this._islandReady = true;
      } else if (state.world === 're4') {
        G.$('loadText').textContent = 'Đang dựng Đảo Bí Ẩn (Phần 3)...'; G.$('loadFill').style.width = '75%';
        await this.frame();
        await this.ensureRE4(); this.resetRE4World(state); this._re4Ready = true;
      } else if (state.world === 'vietnam') {
        G.$('loadText').textContent = 'Đang dựng khuôn viên Việt Nam...'; G.$('loadFill').style.width = '75%';
        await this.frame();
        await this.ensureVietnam(); this.resetVietnamWorld(state);
      } else if (state.world === 'hanoi') {
        G.$('loadText').textContent = 'Đang dựng hội trường Hà Nội...'; G.$('loadFill').style.width = '75%';
        await this.frame();
        await this.ensureHanoi(); this.resetHanoiWorld(state);
      } else if (state.world === 'truongsa') {
        G.$('loadText').textContent = 'Đang dựng đảo Trường Sa hư cấu...'; G.$('loadFill').style.width = '75%';
        await this.frame();
        await this.ensureTruongSa(state); this.resetTruongSaWorld(state);
      }
      this.inventory.load(state.inventory);
      this.farm.syncWorld();
      await this.a2EnterWarm(state); /* [Đợt 2 – A2-1] the loading screen stays until the target world is shown, its shaders compiled and its textures uploaded */
      G.$('loading').classList.remove('show');
      this.ui.setHud(true); this.ui.renderHotbar(); this.ui.updateQuest();
      this._camInit = false;
      if (this.mode === 'vietnam') {
        this.switchWorld('vietnam'); this.player.setCharacter('lon'); this.player.maxHp = 40; this.player.hp = Math.min(40, state.hp || 40);
        this.player.teleport(state.playerPosition || G.VIETNAM.spawn, state.playerPosition ? (state.playerYaw || 0) : G.VIETNAM.spawn.yaw);
        this.npcs.clear(); G.vietnamPeople(this); // students, teachers, townsfolk
        if (state._vietnamSpawnReset) { delete state._vietnamSpawnReset; this.ui.toast('Đã đưa bạn về cổng khuôn viên vì vị trí save cũ không hợp lệ.'); }
        this.audio.startMusic('town'); this.ui.chapterCard('PHẦN 3', 'Cao đẳng Kỹ thuật - Công nghệ Đai Nồng', 'Khu vực Việt Nam hư cấu — lối vào căn cứ bí mật'); this.saveNow('start');
      } else if (this.mode === 'hanoi') {
        this.switchWorld('hanoi'); this.player.setCharacter('don'); this.player.maxHp = 20; this.player.hp = Math.min(20, state.hp || 20);
        this.player.teleport(state.playerPosition || G.P4_HANOI.spawn, state.playerPosition ? (state.playerYaw || 0) : G.P4_HANOI.spawn.yaw);
        this.npcs.clear(); this.audio.startMusic('town'); this.ui.chapterCard('PHẦN 4', 'Hội trường Hà Nội', 'Môi trường họp khẩn cấp — bản đồ độc lập'); this.saveNow('start');
      } else if (this.mode === 'truongsa' || this.mode === 'lonarmor') {
        this.switchWorld('truongsa'); this.player.setCharacter(this.mode === 'lonarmor' ? 'lon' : 'don'); this.player.maxHp = 20; this.player.hp = Math.min(20, state.hp || 20);
        if (this.mode === 'lonarmor') { state.songHoaUnlocked = true; state.lonSongHoaArmor = true; }
        this.player.teleport(state.playerPosition || G.P4_TRUONGSA.spawn, state.playerPosition ? (state.playerYaw || 0) : G.P4_TRUONGSA.spawn.yaw);
        this.npcs.clear(); this.updatePlayerGear(); if (state._truongSaSpawnReset) { delete state._truongSaSpawnReset; this.ui.toast('Đã đưa bạn về điểm hạ cánh vì vị trí save cũ không hợp lệ.'); } this.audio.startMusic('tense'); this.ui.chapterCard('PHẦN 4', this.mode === 'lonarmor' ? 'Lôn — Hỏa Ảnh / Song Hỏa' : 'Trường Sa hư cấu', this.mode === 'lonarmor' ? 'Preview gameplay giáp Lôn trên đảo Trường Sa' : 'Khu A–D · bản đồ môi trường độc lập'); this.saveNow('start');
      } else if (this.mode === 'island3') {
        this.player.setCharacter('don');
        this.switchWorld('re4');
        this.story.setupNPCs();
        const sp = G.RE4.spawn;
        this.player.teleport(state.playerPosition || sp, state.playerPosition ? (state.playerYaw || 0) : sp.yaw);
        this.ui.chapterCard('PHẦN 3', 'Đảo Bí Ẩn', 'Bản đồ Phần 3 — khám phá môi trường (chưa có cốt truyện)');
        this.saveNow('start');
      } else if (this.mode === 'sandbox' || this.mode === 'island') {
        this.player.setCharacter('don');
        if (state.world === 'island') this.switchWorld('island');
        this.story.setupNPCs();
        const sp = state.world === 'island' ? G.ISLAND.spawn : G.LAYOUT.spawn;
        this.player.teleport(state.playerPosition || sp, state.playerPosition ? (state.playerYaw || 0) : (sp.yaw || 0));
        this.audio.startMusic('village');
        if (this.mode === 'island') this.ui.chapterCard('PHẦN 2', 'Đảo Đầu Lâu', 'Bản đồ Phần 2 — khám phá tự do');
        else this.ui.chapterCard('∞', 'Chế độ Sandbox', 'Xây, đào và khám phá tự do');
        this.saveNow('start');
      } else if (this.mode === 'part4' && this.part4) {
        if (this.worlds[state.world]) this.switchWorld(state.world);
        this.part4.begin(how);
      } else if (this.mode === 'part3') {
        this.switchWorld('re4');
        this.player.maxHp = 40; this.player.hp = Math.min(40, state.hp || 40);
        if (how === 'new') this.part3.startNew();
        else if (how && how.p3chapter) this.part3.startChapter(how.p3chapter, true);
        else this.part3.resume();
      } else if (this.mode === 'part2') {
        if (state.world === 'island') this.switchWorld('island');
        this.player.maxHp = state.part2.diamondGear ? 40 : 20; this.player.hp = Math.min(this.player.maxHp, state.hp || this.player.maxHp);
        if (how === 'new') this.part2.startNew(); else this.part2.resume();
      } else if (how === 'new') this.story.startNewGame();
      else if (how && how.chapter) this.story.startChapter(how.chapter);
      else {
        this.story.resume();
        if (state.world === 'island' && state.storyComplete) {
          const pos = state.playerPosition;
          this.switchWorld('island'); this.story.setupNPCs();
          this.player.teleport(pos || G.ISLAND.spawn, pos ? (state.playerYaw || 0) : G.ISLAND.spawn.yaw);
        }
      }
      this.ui.updateQuest();
      this.input.gameplay = true;
      this.lockSoon();
    }
    newStory() {
      this.saves.clear('story');
      const s = this.saves.newState('story');
      this.startSession(s, 'new');
    }
    continueStory() {
      const s = this.saves.load('story');
      if (!s) { this.ui.toast('Không tìm thấy save.'); this.ui.refreshMenu(); return; }
      this.startSession(s, 'resume');
    }
    replayChapter(n) {
      const snap = this.saves.getSnapshot(n);
      if (!snap) { this.ui.toast('Chưa có ảnh chụp cho chương này.'); return; }
      snap.mode = 'replay'; snap.world = 'main';
      for (let k = n; k <= 8; k++) for (const q of G.CHAPTERS[k].quests) { const i = snap.completedQuests.indexOf(q); if (i >= 0) snap.completedQuests.splice(i, 1); delete snap.questProgress[q]; }
      delete snap.worldFlags['intro' + n]; snap.storyComplete = false;
      this.startSession(snap, { chapter: n });
      this.ui.toast('Đang chơi lại chương ' + n + ' (bản riêng — save chính không bị thay đổi).');
    }
    startSandbox() {
      let s = this.saves.load('sandbox');
      if (!s) {
        s = this.saves.newState('sandbox');
        const B = G.B, I = G.I;
        s.inventory = { slots: [[B.PLANKS, 64], [B.COBBLE, 64], [B.GLASS, 64], [B.TORCH, 64], [I.STONE_SWORD, 1], [I.HOE, 1], [I.SEEDS, 32], [I.CAN, 1], [B.BRICK, 64], [B.LOG, 64], [B.WOOL_RED, 64], [B.WOOL_BLUE, 64], [B.WOOL_YELLOW, 64], [B.LANTERN, 32], [B.STONEBRICK, 64], [B.SAND, 64], [B.GOLD_BLOCK, 16], [B.FENCE, 64], [B.DARK_PLANKS, 64], [B.BOOKSHELF, 16], [B.HAY, 32], [I.BREAD, 16], [I.IRON_SWORD, 1], [I.BATTLE_AXE, 1], [I.SPEAR, 1], [I.WAR_HAMMER, 1], [I.BOW, 1], [I.CROSSBOW, 1], [I.ARROW, 64], [I.SHIELD, 1], [I.BOMB, 16], [I.SWORD_BAT, 1]], selected: 0 };
      }
      this.startSession(s, 'sandbox');
    }
    // Skull Island explore mode (Part 2 map) — its own save slot
    startIsland() {
      let s = this.saves.load('island');
      if (!s) {
        s = this.saves.newState('island');
        s.world = 'island'; s.storyComplete = true;
        const B = G.B, I = G.I;
        s.inventory = { slots: [[I.STONE_SWORD, 1], [B.TORCH, 32], [B.PLANKS, 32], [B.LANTERN, 8], [I.BREAD, 8], [B.COBBLE, 32]], selected: 1 };
      }
      s.world = 'island';
      this.startSession(s, 'island');
    }
    // Part 3 island explore mode (environment only for now) — its own save slot
    startIsland3() {
      let s = this.saves.load('island3');
      if (!s) {
        s = this.saves.newState('island3');
        s.storyComplete = true; s.currentPart = 3;
        s.inventory = { slots: [[G.B.TORCH, 16], [G.I.BREAD, 8]], selected: 0 };
      }
      s.world = 're4';
      return this.startSession(s, 'island3');
    }
    startVietnam() {
      let s = this.saves.load('vietnam');
      if (!s) {
        s = this.saves.newState('vietnam'); s.storyComplete = true; s.currentPart = 3; s.world = 'vietnam'; s.character = 'lon';
        s.inventory = { slots: [[G.I.DIAMOND_SWORD, 1], [G.I.BREAD, 8], [G.B.TORCH, 16], [G.I.RADIO, 1]], selected: 0 };
      }
      s.mode = 'vietnam'; s.world = 'vietnam'; return this.startSession(s, 'vietnam');
    }
    startHanoi() {
      let s = this.saves.load('hanoi');
      if (!s) {
        s = this.saves.newState('hanoi'); s.storyComplete = true; s.currentPart = 4; s.world = 'hanoi'; s.character = 'don';
        s.inventory = { slots: [[G.I.DIAMOND_SWORD, 1], [G.I.BREAD, 8], [G.B.TORCH, 16], [G.B.LANTERN, 8]], selected: 0 };
      }
      s.mode = 'hanoi'; s.world = 'hanoi'; return this.startSession(s, 'hanoi');
    }
    startTruongSa() {
      let s = this.saves.load('truongsa');
      if (!s) {
        s = this.saves.newState('truongsa'); s.storyComplete = true; s.currentPart = 4; s.world = 'truongsa'; s.character = 'don';
        s.inventory = { slots: [[G.I.DIAMOND_SWORD, 1], [G.I.BREAD, 8], [G.B.TORCH, 24], [G.B.LANTERN, 12], [G.B.COBBLE, 32]], selected: 0 };
      }
      s.mode = 'truongsa'; s.world = 'truongsa'; return this.startSession(s, 'truongsa');
    }
    startLonArmor() {
      let s = this.saves.load('lonarmor');
      if (!s) {
        s = this.saves.newState('lonarmor'); s.storyComplete = true; s.currentPart = 4; s.world = 'truongsa'; s.character = 'lon'; s.songHoaUnlocked = true; s.lonSongHoaArmor = true;
        s.inventory = { slots: [[G.I.DIAMOND_SWORD, 1], [G.I.BREAD, 8], [G.B.TORCH, 24], [G.B.LANTERN, 12]], selected: 0 };
      }
      s.mode = 'lonarmor'; s.world = 'truongsa'; s.songHoaUnlocked = true; s.lonSongHoaArmor = true; s.character = 'lon'; return this.startSession(s, 'lonarmor');
    }
    // Part 2 story (own save slot; never touches the Part 1 save)
    startPart2(fresh) {
      let s = fresh ? null : this.saves.load('part2');
      if (!s) { s = this.saves.newState('part2'); s.storyComplete = true; s.currentPart = 2; s.world = 'main'; return this.startSession(s, 'new'); }
      this.startSession(s, 'resume');
    }
    // Part 3 story campaign (own save slot; never touches the Part 1 / Part 2 saves)
    startPart3(fresh) {
      let s = fresh ? null : this.saves.load('part3');
      if (!s) { s = this.saves.newState('part3'); s.storyComplete = true; s.currentPart = 3; s.world = 're4'; return this.startSession(s, 'new'); }
      return this.startSession(s, 'resume');
    }
    // Part 4 story campaign (own save slot 'part4'; spans the Vietnam campus, Hanoi and Trường Sa maps)
    startPart4(fresh) {
      let s = fresh ? null : this.saves.load('part4');
      if (!s) { s = this.saves.newState('part4'); s.storyComplete = true; s.currentPart = 4; s.world = 'hanoi'; s.character = 'don'; s.part4 = G.part4Defaults ? G.part4Defaults() : { ch: 0 }; return this.startSession(s, 'new'); }
      return this.startSession(s, 'resume');
    }
    // chapter select: replay from chapter n (only chapters already reached)
    startPart3Chapter(n) {
      const s = this.saves.load('part3'); if (!s || n > (s.part3.maxCh || 1)) { this.ui.toast('Chương này chưa mở khoá.'); return; }
      s.part3.ended = false; s.playerPosition = null;
      return this.startSession(s, { p3chapter: n });
    }
    toMenu(first) {
      if (!first && this.isPlaying()) this.saveNow('menu');
      /* [C] phone mode: every world ever entered stays in memory (JS heap 290 MB at the menu -> ~710 MB after Parts 3, 2, 4 = iOS
         kills the tab). Back to the menu with another world loaded = reload the page (the progress was just saved). */
      if (!first && window.DONLON_MOBILE && Object.keys(this.worlds).some(k => k !== 'main') && !new URLSearchParams(location.search).has('noreload')) {
        this.input.gameplay = false; G.$('loading') && G.$('loading').classList.add('show'); location.reload(); return;
      }
      if (this.part3) this.part3.cleanup();
      if (this.part4) this.part4.cleanup();
      this.story = this.story1;
      if (this.bossfight) { this.endAllFights(); this.projectiles.clear(); for (const d of this.weapons.extra) d.dispose(); this.weapons.extra = []; this.part2.clearActors(); this.setMood(null); }
      this.mode = 'menu'; this.paused = false; this.input.gameplay = false;
      this.input.unlock();
      this.cutscene.active = false; document.body.classList.remove('cutscene');
      if (this.dialogue.active) this.dialogue.finish(true);
      if (this.combat.active) this.combat.stop();
      for (const id of ['pauseMenu', 'endingScreen', 'inventory', 'questLog', 'puzzle', 'contract', 'loseBox', 'chapterDone', 'confirmBox']) this.ui.hide(id);
      this.ui.modal = null;
      this.ui.setHud(false); this.ui.prompt(null); this.ui.waypoint(null); this.blocks.clearGhosts();
      G.$('clickToPlay').classList.remove('show'); this._ctp = false;
      this.switchWorld('main');
      if (!first) this.a2ReleaseWorlds(); /* [Đợt 2 – A2-4 / C-12 / B] free the worlds that are no longer shown (needs G.WorldMem from C; no-op until then) */
      // menu backdrop: base village with Dôn & Lôn
      if (!first) { this.state = this.saves.newState('story'); this.resetWorld(this.state); }
      this.npcs.clear(); this.animals.clear(); this.particles.clear();
      if (this.player.char) { this.player.char.dispose(); this.player.char = null; this.player.charKey = null; }
      this.npcs.add('menuDon', G.createDon(), { x: 31.2, y: 13, z: 33 }, { yaw: 0.3, mode: 'static', talkable: false, anim: 'celebrate' });
      this.npcs.add('menuLon', G.createLon(), { x: 33.6, y: 13, z: 33.2 }, { yaw: -0.3, mode: 'static', talkable: false, anim: 'talk' });
      this.npcs.get('menuLon').char.setSword('stone');
      this.story.villageAnimals();
      this.player.pos.set(32.5, 13, 40);
      this.audio.stopMusic();
      this.ui.refreshMenu(); this.ui.show('mainMenu');
    }
    pause() {
      if (!this.isPlaying() || this.paused) return;
      this.paused = true; this._pausedAt = this.time; this.saveNow('pause');
      this.input.unlock(); this.ui.show('pauseMenu');
      G.$('btnPauseRestart').style.display = this.checkpointFight() ? '' : 'none';
      G.$('clickToPlay').classList.remove('show'); this._ctp = false;
    }
    // an encounter that can be restarted from its checkpoint (pause menu): Part 3 fights, Part 2 boss stages
    checkpointFight() { if (this.part3 && this.part3.fight.active && !this.cutscene.active) return this.part3.fight; if (this.bossfight && this.bossfight.active && !this.cutscene.active) return this.bossfight; return null; }
    restartCheckpoint() {
      const f = this.checkpointFight(); if (!f) return;
      this.projectiles.clear();
      if (f === this.bossfight) { this.ui.hide('loseBox'); this.ui.modal = null; f.failed = false; f.start(f.stage); } else f.restartCheckpoint();
      this.resumeFromPause(); this.ui.toast('Đã khởi động lại từ checkpoint.');
    }
    resumeFromPause() { this.paused = false; this.ui.hide('pauseMenu'); this.ui.hide('settingsMenu'); this.input.reset(); this.input.lock(); }

    // ------------------------------------------------------------------ saving
    collectState() {
      const s = this.state, P = this.player;
      const p = (P.onGround || !P.lastSafe.lengthSq()) ? P.pos : P.lastSafe;
      s.playerPosition = { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) };
      s.playerYaw = +P.bodyYaw.toFixed(3);
      s.character = P.charKey || 'don';
      s.hp = this.combat.active ? 20 : P.hp;
      s.inventory = this.inventory.serialize();
      s.hotbar = this.inventory.selected;
      s.world = this.worldId;
      if (this.worlds.main) s.worldEdits = this.worlds.main.edits;
      if (this.worlds.island && this._islandReady) s.islandEdits = this.worlds.island.edits;
      if (this.worlds.re4 && this._re4Ready) s.re4Edits = this.worlds.re4.edits;
      if (this.worlds.hanoi) s.hanoiEdits = this.worlds.hanoi.edits;
      if (this.worlds.truongsa) s.truongsaEdits = this.worlds.truongsa.edits;
      return s;
    }
    saveNow(reason) {
      if (!this.isPlaying() || !this.state) return false;
      /* [fix 09/12] never save while the loading screen is up: the Đợt 2 warm-up keeps it ~2-3 s, and the 1.5 s inventory save used to fire
         before the player was teleported, storing the MENU position (32.5, 13, 40) as the new world's position -> spawned under the map.
         The pending save is retried once the screen is gone. */
      const ld = G.$('loading');
      if (this._a2Hold || (ld && ld.classList.contains('show'))) { clearTimeout(this._saveT); this._saveT = setTimeout(() => { this._saveT = null; this.saveNow(reason); }, 1000); return false; }
      clearTimeout(this._saveT); this._saveT = null;
      this.collectState();
      const ok = this.saves.save(this.state);
      if (ok && reason !== 'auto' && reason !== 'inventory') { const el = G.$('saveIcon'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
      return ok;
    }
    saveSoon() { if (!this.isPlaying() || this._saveT) return; this._saveT = setTimeout(() => { this._saveT = null; this.saveNow('inventory'); }, 1500); }
    npcOverlapsCell(x, y, z) {
      for (const n of this.npcs.list) { if (!n.visible) continue; const p = n.pos; if (p.x + 0.3 > x && p.x - 0.3 < x + 1 && p.y + 1.8 > y && p.y < y + 1 && p.z + 0.3 > z && p.z - 0.3 < z + 1) return true; }
      return false;
    }

    // ------------------------------------------------------------------ background music
    // fights → battle / boss music; otherwise the zone the player stands in (chill in villages and farms,
    // exploring in forests, tense on the lava parkour, mysterious in the temple, echoing in mines and caves)
    musicTrack() {
      const A = this.audio;
      if (this.mode === 'trailer') return A.mood ? G.AudioManager.MOOD_TRACK[A.mood] || null : null;
      if (this.mode === 'menu' || !this.player) return 'menu';
      const fight = [...G.Combat.managers].find(m => m.active);
      if (fight) return fight.name === 'boss' || (fight.name === 'practice' && fight.wave >= 3) ? 'boss' : 'battle';
      const P = this.player.pos;
      if (this.worldId === 're4') return G.re4MusicAt(G.re4AreaAt(P, this.world));
      if (this.worldId === 'vietnam') return P.y < 14 ? 'tense' : 'town';
      if (this.worldId === 'hanoi') return P.y < 14 ? 'tense' : 'town';
      if (this.worldId === 'truongsa') { const a = G.truongSaAreaAt(P, this.world); return /Khu C|Khu D/.test(a) ? 'cave' : 'tense'; }
      if (this.worldId === 'island') {
        const a = G.islandAreaAt(P, this.world);
        if (/Đại sảnh|Kho báu|Hang Đầu Lâu/.test(a)) return 'cave';
        if (/Làng|Bến thuyền/.test(a)) return 'islandtown';
        return 'island';
      }
      const reg = G.regionAt(P.x, P.z);
      if (reg === 'village') return 'town';
      if (reg === 'farm') return 'calm';
      if (reg === 'parkour') return 'tense';
      if (reg === 'arena') {
        if (P.y < 11) return 'cave';                                                     // secret gold mine
        if (P.x >= 44 && P.x <= 58 && P.z >= 109 && P.z <= 123) return 'temple';         // puzzle temple
        return 'tense';
      }
      return 'explore'; // tribe forest, peaks
    }

    // ------------------------------------------------------------------ loop
    loop(t) {
      requestAnimationFrame(tt => this.loop(tt));
      let dt = (t - this.last) / 1000; this.last = t;
      this.adaptResolution(dt);
      if (!(dt > 0)) dt = 0.016; dt = Math.min(dt, 0.1);
      this.time += dt;
      if (!this._a2Hold) { // [Đợt 2] _a2Hold: the game logic sleeps while the loading screen compiles shaders for the world about to start
        try { this.update(dt); } catch (e) { console.error('[update]', e); }
        try { this.audio.music(dt, this.musicTrack(), this.paused || !!this.ui.modal); } catch (e) { console.error('[music]', e); }
      }
      if (this._a2Cam) { const c = this._a2Cam; this.camera.position.set(c.pos[0], c.pos[1], c.pos[2]); this.camera.lookAt(c.look[0], c.look[1], c.look[2]); } // [Đợt 2] camera of the first cutscene shot while the actors warm up
      if (!this._a2NoRender) this.renderer.render(this.scene, this.camera); // [Đợt 2] no draw call while compileAsync runs: drawing a program that is not ready blocks on the driver
      this.input.endFrame();
    }
    // dynamic resolution: weak GPUs (integrated graphics at 150% Windows scaling) drop the render scale step by
    // step while frames are slow, and win it back when there is headroom. Never below 0.75, never above 1.5.
    adaptResolution(dt) {
      /* [C] 27/11 v3 user screenshot "mờ quá" (P2 arrival, PC): one-off hitches (map / model loading, shader compiles at cutscene
         starts) were read as a slow GPU: the scale fell to 0.5 and, after two "failed" raises, never came back for the session.
         Now: frames over 70 ms (hitches) are ignored, the floor on a PC is 0.75, and the fail count is forgiven after 45 s. */
      const ms = dt * 1000; if (!(ms > 0) || ms > 250 || document.hidden) return; // tab switches / hidden pane
      const q = this._q || (this._q = { ema: 16.7, cool: 3, good: 0, fails: 0, max: this.gfxMaxRatio(), failAt: 0 });
      if (ms > 70) { q.cool = Math.max(q.cool, 1.5); return; }
      /* [Đợt 2 – A2-11] setSize() re-allocates the drawing buffer (a visible hitch of its own) and the first seconds after entering a map are the slowest
         (uploads, late compiles): no resolution change in the first 10 s after a map / cutscene start. ?noresgate = old. */
      if (!G.A2.off('noresgate') && (this._a2Stage || performance.now() - (this._a2EnterAt || 0) < 10000)) { q.cool = Math.max(q.cool, 1); return; }
      if (q.fails > 0 && performance.now() - (q.failAt || 0) > 45000) q.fails = 0;
      q.ema += (ms - q.ema) * 0.04; q.cool -= dt;
      q.good = q.ema < 17.6 ? q.good + dt : 0;
      if (q.cool > 0) return;
      const pr = this.renderer.getPixelRatio();
      if (pr > q.max + 0.01) { this.renderer.setPixelRatio(q.max); this.renderer.setSize(innerWidth, innerHeight); q.cool = 1; return; } // quality lowered in settings
      const floor = window.DONLON_MOBILE ? 0.9 : 0.75; /* [C] phone 0.9 ("ảnh vỡ"); PC back to 0.75 ("mờ quá" at 0.5) */
      if (q.ema > 23 && pr > floor) {
        if (q.raisedAt != null && performance.now() - q.raisedAt < 8000) { q.fails++; q.failAt = performance.now(); } // the last raise did not hold
        this.renderer.setPixelRatio(Math.max(floor, pr - 0.25)); this.renderer.setSize(innerWidth, innerHeight);
        q.cool = 2.5; q.ema = 18; q.good = 0; q.raisedAt = null;
      } else if (q.good > (window.DONLON_MOBILE || G.A2.off('noresgate') ? 10 : 20) && pr < q.max && q.fails < 2) { // [Đợt 2] desktop: 20 s of stable frames before raising the scale again
        this.renderer.setPixelRatio(Math.min(q.max, pr + 0.25)); this.renderer.setSize(innerWidth, innerHeight);
        q.cool = 4; q.good = 0; q.raisedAt = performance.now();
      }
    }
    // graphics quality (Settings): render-scale cap for the adaptive resolution + view distance
    //   high = up to 1.5× (default, as before) · med = up to 1.0× · low = 0.75× and 25% shorter view distance
    gfxMaxRatio() { const q = (this.settings && this.settings.gfx) || 'high', d = devicePixelRatio || 1;
      if (window.DONLON_MOBILE) return Math.min(d, q === 'low' ? 1.25 : q === 'med' ? 1.75 : 2.25); /* [C] phone mode: retina screens, sharper (adaptive still lowers it) */
      return q === 'low' ? 0.75 : q === 'med' ? Math.min(d, 1) : Math.min(d, 1.5); }
    applyGfx() { if (this._q) { this._q.max = this.gfxMaxRatio(); this._q.fails = 0; this._q.good = 0; this._q.cool = 0; } }
    update(dt) {
      const I = this.input;
      if (this.world) G.navigation(this.world).budget = 2; // [C] no world yet on the menu: this threw every frame (navigation.js:115)
      this.clouds.position.x = (this.time * 0.6) % 160;
      G.envUniforms.uTime.value = this.time; // wind sway in graded worlds
      if (this.re4fx && this.worldId === 're4') this.re4fx.update(dt, this.camera.position);
      // animated water (sea, lakes, waterfalls) + bobbing boats
      if (G.waterTex) { G.waterTex.offset.x = (this.time * 0.025) % 1; G.waterTex.offset.y = (-this.time * 0.07) % 1; }
      for (const k in this.boats) { const b = this.boats[k]; if (b && b.visible) { b.position.y = b.userData.baseY + Math.sin(this.time * 1.6) * 0.06; b.rotation.z = Math.sin(this.time * 1.1) * 0.03; } }
      G.Combat.freezeT = Math.max(0, G.Combat.freezeT - dt); // hitstop runs on real time
      if (G.Parry) dt *= G.Parry.timeFactor(dt); /* [C] parry.js global time factor: hitstop 0.12 s (x0.05) then slow-mo 0.25 s (x0.3) after a perfect parry */
      if (this.ultraVFX) this.ultraVFX.update(dt);
      if (this.mode === 'trailer') { this.trailer.update(dt); G.Combat.vfx.update(dt, this.camera); return; }
      if (this.mode === 'menu') {
        const a = this.time * 0.05;
        this.camera.position.set(32.5 + Math.sin(a) * 9, 16.5 + Math.sin(a * 0.7) * 0.6, 33 + Math.cos(a) * 9);
        this.camera.lookAt(32.5, 14.2, 33);
        this.npcs.update(dt, this.camera.position); this.animals.update(dt); this.world.updateDirty(32, 32, 4);
        return;
      }
      const ui = this.ui;
      if (I.hit('Escape')) {
        if (this.ui.isShown('confirmBox')) this.ui.hide('confirmBox');
        else if (this.ui.isShown('settingsMenu')) this.ui.hide('settingsMenu');
        else if (ui.modal && !['loseBox', 'chapterDone', 'contract'].includes(ui.modal)) ui.closeModal(ui.modal);
        else if (ui.modal === 'contract') ui.closeModal('contract');
        else if (this.paused) { if (this.time - (this._pausedAt || 0) > 0.3) this.resumeFromPause(); }
        else if (!this.cutscene.active && !this.dialogue.active) this.pause();
      }
      const free = !this.paused && !ui.modal && !this.dialogue.active && !this.cutscene.active && !this._travelling && !this._a2Stage && !this.ui.isShown('confirmBox');
      if (!this.paused && !this.cutscene.active && !this.dialogue.active) {
        if (I.hit('KeyI') && (!ui.modal || ui.modal === 'inventory')) { this._noPauseOnUnlock = true; if (ui.modal === 'inventory') ui.closeModal('inventory'); else ui.openInventory(); }
        if (I.hit('KeyJ') && (!ui.modal || ui.modal === 'questLog')) { this._noPauseOnUnlock = true; if (ui.modal === 'questLog') ui.closeModal('questLog'); else ui.openQuestLog(); }
      }
      if (free) {
        for (let k = 1; k <= 9; k++) if (I.hit('Digit' + k)) this.inventory.select(k - 1);
        if (I.wheel && !I.down('AltLeft')) this.inventory.select((this.inventory.selected + (I.wheel > 0 ? 1 : 8)) % 9);
      }
      this.cutscene.update(dt);
      this.dialogue.update(dt);
      const allowMove = free;
      this.player.update(this.paused ? 0 : dt, I, allowMove);
      if (this.player.char && this.player.char.songHoaArmor) this.player.char.songHoaArmor.update(this.paused ? 0 : dt);
      if (free && I.hit('KeyL') && this.player.char && this.player.char.key === 'lon') this.toggleLonSongHoaArmor();
      if (this.player.pos.y < -8) {
        const sp = this.spawnPoint() || G.LAYOUT.spawn;
        this.player.teleport(this.player.lastSafe.lengthSq() ? this.player.lastSafe : sp); this.ui.hint('Bạn rơi khỏi thế giới — đã đưa về chỗ an toàn.');
      }
      let camDir;
      if (!this.cutscene.active) camDir = G.updateCamera(this, dt);
      else camDir = this._a2CamDir || (this._a2CamDir = new THREE.Vector3()); this.camera.getWorldDirection(camDir); /* [Đợt 2 – A2-14] reused vector */
      // bounded camera shake (Đại Địa Chấn, bombs)
      if (this._shake && this._shake.t > 0) { this._shake.t -= dt; const a = this._shake.a * Math.max(0, this._shake.t / this._shake.d); this.camera.position.x += (Math.random() - 0.5) * a; this.camera.position.y += (Math.random() - 0.5) * a; this.camera.position.z += (Math.random() - 0.5) * a; }
      // interaction prompt: NPCs first, then world objects (boats)
      let talkTarget = null, objTarget = null;
      if (free && !this.combat.active) {
        talkTarget = this.npcs.nearestTalkable(this.player.pos, this.player.yaw, 3.2);
        const pp = this.player.pos;
        for (const it of this.interactables()) if (G.dist2(it.pos.x, it.pos.z, pp.x, pp.z) < it.r * it.r && Math.abs(it.pos.y - pp.y) < 4) { objTarget = it; break; }
        // whichever is closer wins (e.g. a villager wandering onto the pier must not hide the boat)
        // party followers always stand next to the player, so they never hide a world object
        if (talkTarget && objTarget && talkTarget.mode === 'follow') talkTarget = null;
        if (talkTarget && objTarget) { if (G.dist2(objTarget.pos.x, objTarget.pos.z, pp.x, pp.z) < G.dist2(talkTarget.pos.x, talkTarget.pos.z, pp.x, pp.z)) talkTarget = null; else objTarget = null; }
        ui.prompt(talkTarget ? `<kbd>E</kbd> Nói chuyện với <b>${G.esc(talkTarget.name)}</b>` : objTarget ? `<kbd>E</kbd> ${objTarget.label}` : null);
        // holding a usable tool (radio, barrel): right click uses the tool, E still talks
        const hIt = this.inventory.held(), toolRC = !!(hIt && G.ITEMS[hIt.id] && (G.ITEMS[hIt.id].tool === 'radio' || G.ITEMS[hIt.id].tool === 'barrel'));
        if ((talkTarget || objTarget) && (I.hit('KeyE') || (I.clicked[2] && !toolRC))) {
          I.consume('KeyE'); I.clicked[2] = false; this.eDigArmed = false;
          if (talkTarget) {
            talkTarget.char.face(Math.atan2(this.player.pos.x - talkTarget.pos.x, this.player.pos.z - talkTarget.pos.z));
            this.player.bodyYaw = Math.atan2(talkTarget.pos.x - this.player.pos.x, talkTarget.pos.z - this.player.pos.z);
            talkTarget.onTalk();
          } else objTarget.action();
        }
      } else ui.prompt(null);
      if (I.hit('KeyE') && free && !talkTarget && !objTarget) this.eDigArmed = true;
      if (!I.down('KeyE')) this.eDigArmed = false;
      // ---- combat (WeaponSystem): LMB light/combo · RMB heavy · C guard/parry · F dodge · R Song Hỏa · Tab lock
      const W8 = this.weapons, inFight = this.inFight();
      if (free && I.hit('KeyK') && (this.mode === 'sandbox' || this.mode === 'island')) { if (this.practice.active) this.practice.stop(); else if (!inFight) this.practice.start(); }
      const heldId = W8.held(), hw = heldId && G.WEAPONS[heldId];
      if (free && G.handleLonSongHoaSkills && G.handleLonSongHoaSkills(this, I, camDir)) { I.consume('KeyR'); I.consume('KeyZ'); I.consume('KeyX'); I.consume('KeyV'); I.consume('KeyB'); I.consume('KeyH'); }
      const attacked = W8.control(dt, I, camDir, free, inFight);
      const heldTool = this.inventory.held() && G.ITEMS[this.inventory.held().id] && G.ITEMS[this.inventory.held().id].tool;
      if (free && heldTool === 'radio' && (I.clicked[2] || I.hit('KeyQ')) && this.story.useTool) { I.clicked[2] = false; I.consume('KeyQ'); this.story.useTool('radio'); }
      if (inFight) this.blocks.update(dt, camDir, false, false, false);
      else {
        const dig = free && !attacked && !(hw && hw.kind !== 'melee') && (I.mouse[0] || (this.eDigArmed && I.down('KeyE')));
        const place = free && !attacked && (I.clicked[2] || I.hit('KeyQ'));
        this.blocks.update(dt, camDir, dig, place, free);
      }
      if (!this.paused) {
        W8.update(dt); this.projectiles.update(dt * G.Combat.timeScale());
        // every running encounter (boss fight, Part 1 duel, practice arena) — frozen in place during cutscenes / dialogue
        for (const m of G.Combat.managers) { if (!m.active) continue; if (!this.cutscene.active && !this.dialogue.active && !this._a2Stage) m.update(dt); else m.syncOnly(dt); } /* [Đợt 2] _a2Stage: frozen during the cutscene blackout too */
        if (!this.bossfight.active && this.cutscene.active) for (const f of this.bossfight.fx) if (f.rig) f.update(dt, f);
        if (this.mode === 'part2') { this.part2.update(dt); this.quests.update(dt); }
        if (this.mode === 'part3') { this.part3.update(dt); this.quests.update(dt); }
        if (this.mode === 'part4' && this.part4) { this.part4.update(dt); this.quests.update(dt); }
        if (this.worldId === 'vietnam' && this.vietnamDetails) this.vietnamDetails.update(dt);
        if (this.part4Details && this.part4Details.hanoi && this.worldId === 'hanoi') this.part4Details.hanoi.update(dt);
        if (this.part4Details && this.part4Details.truongsa && this.worldId === 'truongsa') this.part4Details.truongsa.update(dt);
        if (this.worldId === 'main' && this.mode !== 'part2') { this.quests.update(dt); this.parkour.update(dt); this.farm.update(dt); }
        this.npcs.update(dt, this.player.pos);
        this.animals.update(dt);
        this.particles.update(dt);
      }
      this.world.updateDirty(this.player.pos.x, this.player.pos.z, 3);
      this.updateEnv(dt, this.player.pos, 1.5);
      G.Combat.vfx.update(dt, this.camera);
      ui.updateHud(dt);
      const ctp = !I.locked && free && !this.combat.active;
      if (ctp !== this._ctp) { this._ctp = ctp; G.$('clickToPlay').classList.toggle('show', ctp); }
      if (this.player.hp < this.player.maxHp && !inFight) this.player.hp = Math.min(this.player.maxHp, this.player.hp + dt * 0.25);
    }
    // ambient light (dim when underground), mood tint, fog & chunk culling — measured at `ref` (player or trailer camera)
    updateEnv(dt, ref, eyeY) {
      const sky = this.world.skyAt(ref.x, ref.y + (eyeY || 0), ref.z);
      const k = G.clamp(sky / 15, 0.12, 1);
      this.hemi.intensity += (this.envHemi * k + 0.25 - this.hemi.intensity) * Math.min(1, dt * 3);
      this.sun.intensity += (this.envSun * k - this.sun.intensity) * Math.min(1, dt * 3);
      // [Đợt 2 – A2-14] reused Colors (3-4 allocations per frame before)
      const T = this._a2T || (this._a2T = { fog: new THREE.Color(), void: new THREE.Color('#1c0730'), white: new THREE.Color('#ffffff'), purple: new THREE.Color('#c27bff') });
      const fogC = T.fog.copy(this.skyColor).multiplyScalar(0.15 + 0.85 * k);
      // Phase 2 mood: the hall darkens and turns purple
      this._moodK = (this._moodK || 0) + (((this.mood && this.mood.kind === 'void') ? 1 : 0) - (this._moodK || 0)) * Math.min(1, dt * 1.5);
      if (this._moodK > 0.01) { fogC.lerp(T.void, this._moodK); this.hemi.color.lerpColors(T.white, T.purple, this._moodK); this.hemi.intensity *= 1 - 0.35 * this._moodK; }
      else this.hemi.color.set('#ffffff');
      this.scene.fog.color.copy(fogC); this.scene.background.copy(fogC);
      const far = (this.fogFar || 120) * (this.settings && this.settings.gfx === 'low' ? 0.75 : 1);
      this.scene.fog.near = 20 + (far * 0.38) * k; this.scene.fog.far = 50 + (far - 50) * k;
      if (this.worldId === 're4') { this.scene.fog.near = Math.max(this.scene.fog.near, 34); this.scene.fog.far = Math.max(this.scene.fog.far, 100); } // big halls stay readable underground
      this.world.updateVisibility(this.camera.position, this.scene.fog.far + 8);
    }
  }
  G.GameApp = GameApp;
})();
