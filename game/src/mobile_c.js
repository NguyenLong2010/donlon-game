// mobile_c.js — Claude (part C), 27/11/2026. User: on iPhone the web build lags and drops back to the main menu before play.
// Measured in game (P1): ~343 MB of GPU textures (5 at 2048², 22 at 1024²) + ~370 MB JS heap -> iOS Safari kills the tab and
// reloads the page (= back at the menu). Phone mode, on touch devices (coarse pointer) or with ?mobile, ?nomobile turns it off:
//   - images given to a texture are shrunk to 1024 max (pixel-art NearestFilter ones kept), the big original freed
//   - no MSAA (antialias off; read by game.js initRenderer)
//   - lightpool_c.js background warm-up off (Safari has no parallel shader compile, so compileAsync stalls)
// Loaded right after three.min.js, before the renderer exists.
'use strict';
(function () {
  const Q = new URLSearchParams(location.search);
  const touch = ('ontouchstart' in window || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;
  const on = !Q.has('nomobile') && (Q.has('mobile') || touch);
  window.DONLON_MOBILE = on;
  // [C4] 09/12 (C-1): the free-memory paths (hidden worlds' chunk meshes, GPU of hidden worlds) used to run ONLY on phones: on a PC the JS heap
  // grew 540 -> 1250 MB over 5 maps and never came back. They now run on desktop too; ?nofree turns every one of them off (= old PC behaviour).
  // Phone-only limits stay phone-only: texture cap, no MSAA, request gating, no warm-up (DONLON_MOBILE). Dropping the CPU copy of the map
  // geometry (dropArray) stays phone-only on desktop unless ?droparrays (not verified in a browser yet).
  const FREE = !Q.has('nofree'), PHONE = on, DROPARR = on || Q.has('droparrays');
  window.DONLON_FREE = FREE;
  if (!on && !FREE) return;
  // ---- boss models: every boss GLB of every part was fetched at startup and kept (measured +120 MB JS heap at the menu: 319 -> 199
  // with ?oldboss). The big part-specific ones are held back until a world that uses them is entered; their loaders just see a
  // slower fetch (same promise), so the real models still appear. After the menu the page reloads (game.js toMenu), so they never pile up.
  const P3 = ['re4'], P4 = ['vietnam', 'hanoi', 'truongsa'];
  const GATED = { 'maps/bosses/Xeno.glb': P3, 'maps/bosses/MrX2.glb': P3, 'maps/bosses/Gang.glb': P3.concat(P4),
    'maps/bosses/Tillagemon.glb': P4, 'maps/bosses/CameraMan.glb': P4, 'maps/bosses/TVMan.glb': P4, 'maps/bosses/Talos.glb': P4,
    'maps/bosses/DatE.glb': P3.concat(P4), 'maps/bosses/Leon.glb': P4, 'models/main/Leon.glb': P4, 'maps/bosses/BossMonster.glb': P4 };
  const released = new Set(), waiting = [];
  const origFetch = window.fetch.bind(window);
  // at most 3 model files downloading at once: a part start fired dozens of GLB fetches together and every buffer sat in memory at
  // the same time (peak = Safari "a problem occurred" while loading a part). A slot is freed when the body has been read.
  let slots = 3; const slotQ = [];
  const take = () => new Promise(res => { if (slots > 0) { slots--; res(); } else slotQ.push(res); });
  const give = () => { if (slotQ.length) slotQ.shift()(); else slots++; };
  const limited = (url, opt) => take().then(() => origFetch(url, opt).then(r => {
    let freed = false; const free = () => { if (!freed) { freed = true; clearTimeout(t); give(); } }; const t = setTimeout(free, 20000);
    for (const m of ['arrayBuffer', 'json', 'text', 'blob']) { const f = r[m].bind(r); r[m] = () => f().finally(free); }
    return r;
  }, e => { give(); throw e; }));
  const isModel = u => /\.glb(\?|$)/i.test(u);
  if (PHONE && !Q.has('nogate')) window.fetch = function (url, opt) {
    const u = String(url && url.url || url), key = Object.keys(GATED).find(k => u.indexOf(k) >= 0);
    const go = () => isModel(u) && !Q.has('nolimit') ? limited(url, opt) : origFetch(url, opt);
    if (!key || released.has(key)) return go();
    return new Promise(res => waiting.push({ key, go: () => res(go()) }));
  };
  function releaseFor(worldId) {
    for (const k in GATED) if (GATED[k].includes(worldId)) released.add(k);
    for (let i = waiting.length - 1; i >= 0; i--) if (released.has(waiting[i].key)) { const w = waiting.splice(i, 1)[0]; w.go(); }
  }
  // ?gpudiag: count the real WebGL texture / buffer bytes (window.__gpu) to tell leaks from three.js counter drift
  if (Q.has('gpudiag')) {
    const T = new Map(), B = new Map(); const S = window.__gpu = { tex: () => [...T.values()].reduce((a, b) => a + b, 0) / 1e6, buf: () => [...B.values()].reduce((a, b) => a + b, 0) / 1e6, nTex: () => T.size, nBuf: () => B.size };
    const P = WebGL2RenderingContext.prototype;
    const cur = gl => gl.getParameter(gl.TEXTURE_BINDING_2D);
    const ts = P.texStorage2D; P.texStorage2D = function (t, lv, f, w, h) { if (t === this.TEXTURE_2D) { const x = cur(this); if (x) T.set(x, w * h * 4 * (lv > 1 ? 1.33 : 1)); } return ts.apply(this, arguments); };
    const ti = P.texImage2D; P.texImage2D = function (t, lv) { if (t === this.TEXTURE_2D && lv === 0) { const x = cur(this); const a = arguments; let w = 0, h = 0; if (a.length >= 9) { w = a[3]; h = a[4]; } else { const s = a[5]; w = s && (s.width || s.videoWidth) || 0; h = s && (s.height || s.videoHeight) || 0; } if (x) T.set(x, w * h * 4 * 1.33); } return ti.apply(this, arguments); };
    const dt = P.deleteTexture; P.deleteTexture = function (x) { T.delete(x); return dt.apply(this, arguments); };
    const bd = P.bufferData; P.bufferData = function (t, d) { const x = this.getParameter(t === this.ELEMENT_ARRAY_BUFFER ? this.ELEMENT_ARRAY_BUFFER_BINDING : this.ARRAY_BUFFER_BINDING); if (x) B.set(x, typeof d === 'number' ? d : (d && d.byteLength) || 0); return bd.apply(this, arguments); };
    const db = P.deleteBuffer; P.deleteBuffer = function (x) { B.delete(x); return db.apply(this, arguments); };
  }
  // 27/11 v2: 512 for everything made the block atlases and faces unreadable ("ảnh vỡ") -> 1024, pixel-art (NearestFilter)
  // textures untouched, no global MAX_TEXTURE_SIZE cap any more
  // 1024 measured 311 MB (as bad as before) -> 768 for smooth textures, 1024 for pixel-art ones (shrunk without smoothing)
  const CAP = +(Q.get('texcap') || 768), CAP_PX = 1024;
  // the full-size decoded image would stay in RAM next to the small GPU copy: images given to a texture are swapped for a
  // capped canvas at once, so the big one can be freed
  const shrink = (v, px) => {
    try {
      const ok = v && ((window.HTMLImageElement && v instanceof HTMLImageElement && v.complete && v.naturalWidth) || (window.ImageBitmap && v instanceof ImageBitmap));
      if (!ok) return v;
      const w = v.naturalWidth || v.width, h = v.naturalHeight || v.height, s = (px ? CAP_PX : CAP) / Math.max(w, h);
      if (s >= 1) return v;
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.floor(w * s)); c.height = Math.max(1, Math.floor(h * s));
      const x = c.getContext('2d'); if (px) x.imageSmoothingEnabled = false;
      x.drawImage(v, 0, 0, c.width, c.height);
      if (v.close) v.close();
      return c;
    } catch (e) { return v; }
  };
  // a canvas keeps its raw pixels for ever (Safari never purges it); a shrunk canvas is re-encoded to a PNG <img> of the same size
  // (WebKit may drop decoded image data under memory pressure), then emptied. Same size, so any later re-upload still works.
  const queue = []; let busy = false;
  const pump = () => {
    if (busy || !queue.length) return; busy = true;
    const { tex, c } = queue.shift();
    let fin = false;
    const done = () => { if (fin) return; fin = true; clearTimeout(wd); busy = false; setTimeout(pump, 30); };
    const wd = setTimeout(done, 4000);   // a callback that never comes (hidden tab) must not stall the queue
    try {
      c.toBlob(b => {
        if (!b) return done();
        const im = new Image();
        im.onload = () => { if (tex.source.data === c) { tex.source.data = im; c.width = c.height = 0; } done(); };
        im.onerror = done; im.src = URL.createObjectURL(b);
      }, 'image/png');
    } catch (e) { done(); }
  };
  const d = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, 'image');
  if (PHONE && d && d.set && !Q.has('keepimg')) Object.defineProperty(THREE.Texture.prototype, 'image', { configurable: true, get: d.get, set(v) {
    const s = shrink(v, this.magFilter === THREE.NearestFilter);
    d.set.call(this, s);
    if (s !== v && s instanceof HTMLCanvasElement && !Q.has('keepcanvas')) { queue.push({ tex: this, c: s }); pump(); }
  } });
  // ---- worlds: every world ever entered stays in the scene (hidden), and the menu backdrop is the Part 1 world, so in Part 3 the phone
  // held Part 1 + Part 3 (crashes in Parts 2-4). On a world switch: the voxel chunk meshes of hidden worlds (and of a world drawn by its
  // env model with the voxels hidden) are dropped and rebuilt from the voxel data when needed again; every geometry / texture only
  // used by hidden objects is released from the GPU (three.js uploads it again by itself if it is shown later).
  function freeChunks(W) {
    if (!W || !W.chunks || !W.chunks.size) return 0;
    let n = 0;
    for (const ms of W.chunks.values()) for (const m of ms) { W.group.remove(m); m.geometry.dispose(); n++; }
    W.chunks.clear(); if (W.dirty) W.dirty.clear(); W._mcFreed = true;
    return n;
  }
  // static map meshes (envmap holders) keep a CPU copy of every vertex next to the GPU one (Part 3: ~93 MB). Their arrays are dropped
  // right after the GPU upload (three.js onUploadCallback). Bounds are computed first (culling); runtime collision / rays use the voxel
  // data, not these meshes. Such geometries are never disposed by freeHiddenGPU (they could not be uploaded again).
  const dropArray = function () { if (this.array && this.array.length) { this._mcLen = this.count; this.array = new this.array.constructor(0); this._mcDropped = true; } };
  function releaseEnvArrays(W) {
    const h = W && W.envmap; if (!h || Q.has('keeparrays')) return 0;
    let n = 0;
    h.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh || !o.geometry || o.geometry._mcRel) return;
      const g = o.geometry; g._mcRel = true;
      if (g.morphAttributes && Object.keys(g.morphAttributes).length) return;
      try { if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere(); } catch (e) { return; }
      for (const k in g.attributes) { const a = g.attributes[k]; if (!a.isInterleavedBufferAttribute && a.usage === THREE.StaticDrawUsage) a.onUploadCallback = dropArray; }
      if (g.index && g.index.usage === THREE.StaticDrawUsage) g.index.onUploadCallback = dropArray;
      n++;
    });
    return n;
  }
  const dropped = g => { for (const k in g.attributes) if (g.attributes[k]._mcDropped) return true; return !!(g.index && g.index._mcDropped); };
  if (DROPARR) setInterval(() => { const game = window.G && G.game; if (game && game.world) releaseEnvArrays(game.world); }, 700);
  // [C4] roots: only free what hangs under these objects (desktop: the group + envmap holder of the HIDDEN worlds; phone: whole scene as before)
  function freeHiddenGPU(scene, roots) {
    const used = new Set(), hidden = [];
    const mats = o => o.material ? [].concat(o.material) : [];
    const texOf = m => { const out = []; for (const k in m) { const t = m[k]; if (t && t.isTexture) out.push(t); } return out; };
    (function walk(o, vis) {
      for (const c of o.children) {
        const v = vis && c.visible;
        if (v) { if (c.geometry) used.add(c.geometry); for (const m of mats(c)) { used.add(m); for (const t of texOf(m)) used.add(t); } }
        else hidden.push(c);
        walk(c, v);
      }
    })(scene, true);
    let g = 0, t = 0;
    const done = new Set();
    const under = o => { for (let p = o; p; p = p.parent) if (roots.indexOf(p) >= 0) return true; return false; };
    for (const o of hidden) {
      if (roots && !under(o)) continue;
      if (o.geometry && !used.has(o.geometry) && !done.has(o.geometry) && !o.geometry._mcRel) { done.add(o.geometry); o.geometry.dispose(); g++; }
      for (const m of mats(o)) for (const x of texOf(m)) if (!used.has(x) && !done.has(x)) { done.add(x); x.dispose(); t++; }
    }
    return { g, t };
  }
  let timer = 0;
  window.DONLON_MOBILE_API = {
    beforeSwitch(game, id) {
      releaseFor(id);
      const W = game.worlds[id];
      if (W && W._mcFreed && !(W.envHideVoxels && W.envmap && W.envmap.userData.ready)) { W.buildAll(); W._mcFreed = false; }
    },
    afterSwitch(game, id) {
      clearTimeout(timer);
      timer = setTimeout(() => {   // after the new world's details / envmap are shown
        try {
          let c = 0;
          for (const k in game.worlds) {
            const W = game.worlds[k];
            // [C4] a world that something else shows right now (part3 hanoiNight shows Vietnam without switchWorld) keeps its chunks
            if ((k !== id && !(W.group && W.group.visible)) || (W.envHideVoxels && W.envmap && W.envmap.userData.ready)) c += freeChunks(W);
          }
          // [C4] desktop: GPU of the hidden worlds only (the phone frees every hidden object in the scene, as before)
          let roots = null;
          if (!PHONE) { roots = []; for (const k in game.worlds) if (k !== id) { const W = game.worlds[k]; if (W.group) roots.push(W.group); if (W.envmap) roots.push(W.envmap); } }
          const r = roots && !roots.length ? { g: 0, t: 0 } : freeHiddenGPU(game.scene, roots);
          console.log('[mobile] freed chunks', c, 'geometries', r.g, 'textures', r.t);
          // [C4] desktop: the world that is shown but drawn by its model map may still be loading: free its voxel chunks once it is ready
          if (!PHONE) { const W = game.worlds[id], p = W && W.envHideVoxels && !(W.envmap && W.envmap.userData.ready) && G.EnvMap && G.EnvMap.maps && G.EnvMap.maps[id];
            if (p) p.then(() => setTimeout(() => { if (game.worldId === id && W.envHideVoxels && W.envmap && W.envmap.userData.ready) freeChunks(W); }, 1500), () => { }); }
        } catch (e) { console.warn('[mobile] free failed', e); }
      }, 2500);
    },
    freeHiddenGPU, freeChunks, releaseFor, gated: () => waiting.map(w => w.key)
  };
  document.addEventListener('DOMContentLoaded', () => { if (window.G) G.MobileC = window.DONLON_MOBILE_API; });   // G (util.js) loads after this file
  // three.js warns once per resized texture; keep the console readable
  const warn = console.warn;
  console.warn = function (...a) { if (typeof a[0] === 'string' && a[0].indexOf('Texture has been resized') >= 0) return; return warn.apply(this, a); };
})();
