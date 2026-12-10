// lightpool_c.js — Claude (part C), 26/11/2026. User: "nhiều cảnh load đơ quá ... mỗi lần có animation nào kiểu v là đơ máy 1 cái".
// Cause (measured): three.js bakes the NUMBER of point / spot lights into every shader. Each effect that adds or removes a light
// (explosions, spells, boss glows, the Talos room) changed that number, and every material in view was recompiled on the next frame:
// adding ONE PointLight froze the game for 3.4 s in Trường Sa. Fix: the scene always holds the same number of point and spot lights.
// A pool of dark dummy lights (intensity 0) fills the gap, so a real light coming or going only swaps with a dummy and nothing
// recompiles. Lights are tracked through Object3D.add (cheap: only added subtrees are scanned). ?nolightpool turns it off, ?nowarm the warm-up.
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('nolightpool') || !window.THREE) return;
  const POOL = { PointLight: 10, SpotLight: 2 };     // constant counts kept in the scene (more real ones than this still work, they just recompile once)
  const STEPS = { PointLight: [3, 6, 10], SpotLight: [1, 2] };
  const ADAPTIVE = new URLSearchParams(location.search).has('lightsteps'); // [Đợt 1] off by default: constant light count
  const tracked = new Set();
  const add0 = THREE.Object3D.prototype.add;
  let addCount = 0;
  // [Đợt 2 – A2-9] roots added to something that is already attached (or to the scene itself) since the last warm-up: only these are compiled next time
  // (was: compileAsync of the whole scene — every material key re-hashed — whenever anything at all was added, plus a visible flip of hidden groups)
  const fresh = new Set(); const oldWarm = () => !!(window.G && G.A2 && G.A2.off && G.A2.off('oldwarm'));
  THREE.Object3D.prototype.add = function (...objs) {
    const r = add0.apply(this, objs); addCount++;
    const att = this.parent || (window.G && G.game && this === G.game.scene);
    for (const o of objs) if (o && o.traverse) {
      if (att && !o.isLight && !o.userData.poolC) { fresh.add(o); if (fresh.size > 300) fresh.delete(fresh.values().next().value); }
      if (o.isPointLight || o.isSpotLight) tracked.add(o); else if (o.children && o.children.length) o.traverse(c => { if (c.isPointLight || c.isSpotLight) tracked.add(c); });
    }
    return r;
  };
  const shown = (o, scene) => { let p = o; while (p) { if (!p.visible) return false; if (p === scene) return true; p = p.parent; } return false; };
  const pools = new WeakMap();
  function install(scene) {
    if (pools.has(scene)) return;
    const P = { PointLight: [], SpotLight: [] };
    for (const type in POOL) for (let i = 0; i < POOL[type]; i++) {
      const L = type === 'PointLight' ? new THREE.PointLight(0x000000, 0, 0.01) : new THREE.SpotLight(0x000000, 0, 0.01);
      L.position.set(0, -10000, 0); L.userData.poolC = true; L.name = 'lightPoolC';
      add0.call(scene, L); if (L.target) add0.call(scene, L.target); P[type].push(L);
    }
    P.step = { PointLight: { size: POOL.PointLight, hiCount: 0, hiAt: 0, changed: 0 }, SpotLight: { size: POOL.SpotLight, hiCount: 0, hiAt: 0, changed: 0 } };
    pools.set(scene, P);
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = function (...a) {
      const n = { PointLight: 0, SpotLight: 0 };
      for (const L of tracked) { if (L.userData.poolC) continue; if (!L.parent) { tracked.delete(L); continue; } if (shown(L, scene)) n[L.isPointLight ? 'PointLight' : 'SpotLight']++; }
      // [Đợt 1 – 09/12] the 27/11 adaptive size (3 → 6 → 10, shrinking after 15 s) CHANGED the light count every time a skill or boss
      // added a light: measured 138 → 220 programs and a 3.5 s frame on Lôn's R. The count is now truly constant (POOL), so a real
      // light coming or going only swaps with a dummy. ?lightsteps brings the old adaptive behaviour back for comparison.
      const now = performance.now();
      for (const type of ['PointLight', 'SpotLight']) {
        const st = P.step[type];
        if (ADAPTIVE) {
          if (n[type] > st.hiCount || now - st.hiAt > 15000) { st.hiCount = n[type]; st.hiAt = now; }
          const want = STEPS[type].find(k => k > st.hiCount) || STEPS[type][STEPS[type].length - 1];
          if (want > st.size || now - st.changed > 15000) { if (want !== st.size) { st.size = want; st.changed = now; } }
        } else st.size = POOL[type];
        const need = Math.max(0, st.size - n[type]); P[type].forEach((L, i) => { L.visible = i < need; });
        if (n[type] > POOL[type] && !st.warned) { st.warned = true; console.warn('[lightpool] ' + n[type] + ' real ' + type + 's > pool ' + POOL[type] + ': shaders will recompile'); }
      }
      if (prev) return prev.apply(this, a);
    };
  }
  // the game's scene exists after game.js runs: attach as soon as it is there (and to any later scene the game renders)
  // Second cause: objects never seen before (other side of a map, a boss, cutscene actors) compiled their shaders on the frame they
  // first came into view (Trường Sa: 24 programs, ~1 s). Whenever objects were added, the whole scene is compiled in the background
  // with renderer.compileAsync (parallel shader compile, no stall) — at most once per 4 s; small hidden groups are included.
  let seen = -1, busy = false;
  const inScene = (o, scene) => { let p = o; while (p) { if (p === scene) return true; p = p.parent; } return false; };
  const hasLight = o => { let lit = false; o.traverse(c => { if (c.isLight) lit = true; }); return lit; };
  function warm(g) {
    if (busy || seen === addCount || !g.renderer || !g.renderer.compileAsync || !g.camera) return;
    if (!oldWarm()) {
      // [Đợt 2 – A2-9] compile only what was added; hidden objects need no flip (compile() traverses every object, visible or not)
      if (g._a2Stage || g._a2Hold || g._a2NoRender) return; // the loading / blackout warm-up of game.js is already compiling
      const roots = []; for (const o of fresh) { if (roots.length >= 24) break; if (o.parent && inScene(o, g.scene) && !hasLight(o)) roots.push(o); fresh.delete(o); }
      if (!fresh.size) seen = addCount; // more than 24 pending: the next 4 s tick continues
      if (!roots.length) return;
      busy = true;
      Promise.all(roots.map(o => g.renderer.compileAsync(o, g.camera, g.scene))).then(() => { busy = false; }, () => { busy = false; });
      return;
    }
    seen = addCount; busy = true;
    // hidden objects (props shown only when a fight starts, alternate models) are compiled too: they are made visible for the
    // synchronous traversal of compileAsync only, never for a rendered frame. Subtrees holding a light are left alone (the light
    // count is part of every shader key).
    const flip = []; let budget = 3000;
    const small = o => { let n = 0, lit = false; const st = [o]; while (st.length) { const c = st.pop(); if (c.isLight) { lit = true; break; } if (c.isMesh && ++n > 400) break; for (const k of c.children) st.push(k); } return !lit && n <= 400 ? n : -1; };
    const walk = o => { for (const c of o.children) { if (budget <= 0) return; if (c.isLight) continue; if (!c.visible) { const n = small(c); if (n >= 0) { flip.push(c); budget -= n + 1; } continue; } walk(c); } };
    walk(g.scene);
    for (const o of flip) o.visible = true;
    try { g.renderer.compileAsync(g.scene, g.camera).then(() => { busy = false; }, () => { busy = false; }); }
    finally { for (const o of flip) o.visible = false; }
  }
  // [C] 27/11 user "DROP FPS ... lúc cảnh phim": the first frame with new boss / soldier rigs took 3.4 s (measured: 9 rigs, all of it
  // shader compiles; the same rigs a second time 0.3 s). Rigs only enter the scene when a cutscene starts, so the scene warm-up above
  // never saw them. Here one of each loaded rig type is built off-screen once, compiled in the background with compileAsync (parallel
  // compile, no stall), its textures uploaded, then thrown away: the programs and GPU textures stay cached for the real ones.
  const rigWarmed = new Set(); let rigBusy = false;
  function rigJobs() {
    const out = [], B = G.BossC && G.BossC.BOSSES, F = G.BossF;
    if (B) for (const n in B) if (!rigWarmed.has('r:' + n) && G.BossC.ready(n)) out.push(['r:' + n, () => new G.GlbRig(n)]);
    for (const [k, f, need] of [['f:tv', 'createTVMan', 'tv'], ['f:cam', 'createCameraMan', 'cam']]) if (!rigWarmed.has(k) && G[f] && F && F.ready(need)) out.push([k, () => G[f]({})]);
    return out;
  }
  async function warmRigs(g) {
    if (rigBusy || window.DONLON_MOBILE || !g.renderer || !g.renderer.compileAsync || !g.camera) return;
    const jobs = rigJobs(); if (!jobs.length) return;
    rigBusy = true;
    const holder = new THREE.Group(); holder.name = 'rigWarmC'; holder.position.set(0, -500, 0);
    const built = [];
    try {
      const lazy = !oldWarm();
      for (const [k, make] of jobs) {
        try { const r = make(); const root = r && (r.root || r); if (root && root.isObject3D) { holder.add(root); built.push(r); } } catch (e) { } rigWarmed.add(k);
        if (lazy) await new Promise(r => setTimeout(r, 0)); // [Đợt 2 – A2-9] one rig per turn (was all boss rigs in one synchronous loop = a 100 ms+ frame)
      }
      g.scene.add(holder);
      await g.renderer.compileAsync(holder, g.camera, g.scene);
      const tex = new Set(); holder.traverse(o => { for (const m of (o.material ? [].concat(o.material) : [])) for (const p in m) { const t = m[p]; if (t && t.isTexture && t.image) tex.add(t); } });
      for (const t of tex) { try { g.renderer.initTexture(t); } catch (e) { } await new Promise(r => setTimeout(r, 0)); }
    } catch (e) { console.warn('[C] rig warm-up', e); }
    finally {
      g.scene.remove(holder);
      /* materials are NOT disposed: three.js deletes a program once no material uses it, and keeping it is the whole point */
      holder.traverse(o => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); });
      for (const r of built) { try { if (r.mixer && r.mixer.stopAllAction) r.mixer.stopAllAction(); } catch (e) { } }
      built.length = 0; rigBusy = false;
    }
  }
  G.warmRigsC = () => warmRigs(G.game);
  const iv = setInterval(() => { const g = window.G && G.game; if (g && g.scene) { install(g.scene); if (!window.DONLON_MOBILE && !new URLSearchParams(location.search).has('nowarm')) { warm(g); if (oldWarm() || !window.requestIdleCallback) warmRigs(g); else if (!g._a2Stage && !(g.cutscene && g.cutscene.active) && !(g.inFight && g.combat && g.inFight())) requestIdleCallback(() => warmRigs(g), { timeout: 8000 }); /* [Đợt 2 – A2-9] idle time only, not in a fight / cutscene */ } /* [C] phone mode: no warm-up */ } }, 4000);
  G.LightPoolC = { install, tracked, POOL, STEPS, stop: () => clearInterval(iv) };
})();
