// perf_d.js — D, 10/12/2026. User: "hãy fix lag để các máy khác có thể chơi" (make it run on other, weaker machines).
//
// Measured on the dev PC (RTX 2060 SUPER, 120 fps everywhere) the frame is cheap, but a laptop GPU is 15-20x slower. Where the cost was:
//  1. CHARACTERS were always drawn: every character mesh has frustumCulled = false (skinned meshes have no reliable bounds), so the
//     ones behind the camera or deep in the fog were drawn too. Village: 199 of 405 draw calls and 256k triangles were characters,
//     e.g. a 139-mesh model 74 m away with the fog closed at 58 m. -> character culling below (render pass only).
//  2. The environment maps (envmap.js, owner C) are ~0.5-1 M triangles; "low" removes only ~13 %. Not touched here (see COORDINATION.md).
//  3. Integrated GPUs started on the "high" preset. -> first-run default "med" for them (only if the player never picked one).
//  4. The first takedown sampled the kick clips on the spot (~30 ms hitch). -> sampled ahead in idle time.
//
// Character culling: for the MAIN render pass only (game.renderer.render(game.scene, game.camera)), the meshes of a character whose
// bounding sphere is outside the camera frustum, or beyond the fog's far distance, are set invisible, the frame is drawn, and they are
// set visible again right after. Game logic, other cameras (TV screens, photos) and other render targets never see a change.
// A "character" = the model root of a skinned mesh (the lowest ancestor that also holds the skeleton's first bone) with every mesh
// under it (hats, weapons in the hands). Its sphere = root position + the bind-pose bounds of all its meshes, plus a margin for
// animation. Switches: ?noperfd = all off, ?nocharcull = no culling, ?noautogfx = no preset change, ?noprewarm.
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search);
  // [D 10/12 b] user: "Bản đồ môi trường vẫn nặng trên máy yếu" -> PLANT CULL. Measured (Part 3 map, 'low', 4 view directions): almost
  // nothing of the map lies beyond the fog, so hiding far objects gains nothing; what 'low' still draws far away is the flower clusters
  // (Flower_4_Group: ~1200 triangles a cluster, 95k of 486k triangles in the worst view, 41-95 m away). envmap.js hides SMALL props
  // beyond 28 / 20 m at med / low, but this asset is not flagged small (its box is > 3 m), so it stayed until the fog. Now plant cells
  // (flowers / grass / mushrooms...) that envmap.js does not already handle get the same med / low distance. 'high' is unchanged.
  // Done inside the render call right AFTER envmap.js's own cull (scene.onBeforeRender), restored right after the draw. ?noplantcull = off.
  // Also: the Settings graphics menu now marks the choice as the player's (gfxUserSet), so the automatic presets (this file's integrated-GPU
  // one, touch_c.js's phone one) never override it again on the next start.
  const PF = G.PerfD = {
    on: !Q.has('noperfd'), cull: !Q.has('nocharcull') && !Q.has('noperfd'), autoGfx: !Q.has('noautogfx') && !Q.has('noperfd'), prewarm: !Q.has('noprewarm') && !Q.has('noperfd'),
    plants: !Q.has('noplantcull') && !Q.has('noperfd'),
    PLANT: /Plants?_|Flower|Grass|mushroom|Fern|Bush|Clover|Weed/i,
    PLANT_D: [Infinity, 28, 20],   // m per graphics level 0 / 1 / 2 (high / med / low) = envmap.js's distance for small props
    PLANT_RESCAN: 5,               // s between two scans of a map for plant cells
    plantStats: { cells: 0, hidden: 0, lv: 0, ms: 0 },
    // [D 10/12 c] user "làm cây rút gọn cho cả đồ họa cao và thấp": far LOD for the island trees (see PF.treePass), every preset
    treeLod: !Q.has('notreelod') && !Q.has('noperfd'),
    TREE_KEYS: ['Imported_Part2_Quaternius_Nature_CommonTree_1_gltf', 'Imported_Part2_Quaternius_Nature_CommonTree_2_gltf', 'Imported_Part2_Quaternius_Nature_CommonTree_3_gltf',
      'Imported_Part2_Quaternius_Nature_CommonTree_4_gltf', 'Imported_Part2_Quaternius_Nature_CommonTree_5_gltf'],
    TREE_DIR: 'maps/assets/lod_d/',   // made by F:\DonLon_Web\pipeline\make_tree_lod_d.py (no images: the full tree's materials are reused)
    TREE_LOD_D: [40, 30, 20],         // m per graphics level high / med / low: a tree cell farther than this draws the reduced tree
    treeStats: { pairs: 0, far: 0, lv: 0, ms: 0, failed: [] },
    REBUILD: 1.0,        // s between two scans of the scene for characters
    MARGIN: 1.5,         // m added to every sphere (limbs swing out of the bind pose, root motion)
    GROW: 1.3,           // x the bind-pose radius, same reason
    FOV_PAD: 8,          // deg added to the camera FOV for the test (the takedown shot may widen it inside its own render hook)
    MAX_R: 40,           // m: a "character" bigger than this is a map / set piece, never culled
    MAX_MESHES: 300,
    REMEASURE: 10,       // s: a known character's radius is measured again this often (scale changes, transformations)
    groups: [], lastScan: -1e9, stats: { groups: 0, hidden: 0, meshes: 0, ms: 0 }, installed: null
  };
  if (!PF.on) return;

  const _v = new THREE.Vector3(), _s = new THREE.Sphere(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _vp = new THREE.Matrix4(), _cp = new THREE.Vector3();
  const rootOf = new WeakMap(), groupOf = new WeakMap();   // skinned mesh -> model root; model root -> its group (scan cache)
  const inScene = (o, scene) => { for (let p = o; p; p = p.parent) if (p === scene) return true; return false; };
  const holds = (anc, node) => { for (let p = node; p; p = p.parent) if (p === anc) return true; return false; };

  // ---------------------------------------------------------------- scan: skinned meshes -> character groups
  PF.scan = function (scene) {
    const roots = new Map();   // (world matrices of the last frame: no scene.updateMatrixWorld here, that alone cost ~3 ms)
    const now = performance.now();
    scene.traverse(o => {
      if (!o.isSkinnedMesh || !o.skeleton || !o.skeleton.bones.length) return;
      let r = rootOf.get(o);                              // cached model root, still valid while it is an ancestor of the mesh
      if (!(r && holds(r, o))) {
        const b0 = o.skeleton.bones[0]; r = o.parent;
        while (r && r !== scene && !holds(r, b0)) r = r.parent;
        rootOf.set(o, r || null);
      }
      if (!r || r === scene) return;                    // bones outside the mesh's branch: leave it alone
      if (!roots.has(r)) roots.set(r, true);
    });
    // nested roots (a character inside another one's branch) -> keep the outer one only
    const list = [...roots.keys()].filter(r => { for (let p = r.parent; p; p = p.parent) if (roots.has(p)) return false; return true; });
    const groups = [];
    for (const root of list) {
      const meshes = []; root.traverse(o => { if (o.isMesh || o.isPoints || o.isLine) meshes.push(o); });
      if (!meshes.length || meshes.length > PF.MAX_MESHES) continue;
      // same meshes as last time and measured less than REMEASURE s ago: keep its radius (the bone walk is the costly part)
      const old = groupOf.get(root);
      if (old && old.meshes.length === meshes.length && old.meshes.every((m, i) => m === meshes[i]) && now - old.at < PF.REMEASURE * 1000) { groups.push(old); continue; }
      // radius around the root origin (world units): skinned meshes by their BONES as posed now (the bind-space bounds of a skinned
      // geometry say nothing in some models: Leon's geometry is in its own units and the size lives in the bones) + 0.6 m of
      // flesh; other meshes (props on the bones) by their bounds
      const rp = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld); let R = 0; const bones = new Set();
      for (const m of meshes) if (m.isSkinnedMesh && m.skeleton) for (const b of m.skeleton.bones) bones.add(b);
      for (const b of bones) { _s.center.setFromMatrixPosition(b.matrixWorld); R = Math.max(R, _s.center.distanceTo(rp) + 0.6); }
      for (const m of meshes) {
        if (m.isSkinnedMesh) continue;
        const gm = m.geometry; if (!gm || !gm.attributes || !gm.attributes.position) continue;
        if (!gm.boundingSphere) gm.computeBoundingSphere();
        _s.copy(gm.boundingSphere).applyMatrix4(m.matrixWorld);
        if (!Number.isFinite(_s.radius)) continue;
        R = Math.max(R, _s.center.distanceTo(rp) + _s.radius);
      }
      if (!(R > 0) || R > PF.MAX_R) { groupOf.delete(root); continue; }
      const gp = { root, meshes, R: R * PF.GROW + PF.MARGIN, at: now }; groupOf.set(root, gp); groups.push(gp);
    }
    PF.groups = groups; PF.stats.groups = groups.length; PF.stats.meshes = groups.reduce((a, g) => a + g.meshes.length, 0);
    return groups;
  };

  // ---------------------------------------------------------------- one main pass: hide what cannot be seen; returns the hidden meshes
  PF.cullPass = function (scene, camera, now) {
    if (!PF.cull) return [];
    const t0 = performance.now();
    if (now - PF.lastScan > PF.REBUILD * 1000 || !PF.groups) { PF.lastScan = now; PF.scan(scene); }
    camera.updateMatrixWorld();
    // test frustum: the camera's own, a little wider (FOV_PAD, and the takedown's FOV if that is wider)
    const TD = G.Takedown, fov = Math.max(camera.fov || 60, (TD && TD.fovNow) || 0) + PF.FOV_PAD;
    if (camera.isPerspectiveCamera) {
      const top = (camera.near || 0.1) * Math.tan(THREE.MathUtils.degToRad(0.5 * Math.min(170, fov))), h = 2 * top, w = (camera.aspect || 1) * h;
      _pm.makePerspective(-w / 2, w / 2, top, top - h, camera.near || 0.1, camera.far || 1000);
    } else _pm.copy(camera.projectionMatrix);
    _vp.multiplyMatrices(_pm, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_vp);
    const fog = scene.fog, cp = camera.getWorldPosition(_cp);
    const far = !fog ? Infinity : fog.isFogExp2 ? (fog.density > 0 ? 2.2 / fog.density : Infinity) : (fog.far > 0 ? fog.far : Infinity);
    const hidden = [];
    for (const gp of PF.groups) {
      const root = gp.root; if (!root.parent || !inScene(root, scene)) continue;
      _s.center.setFromMatrixPosition(root.matrixWorld); _s.radius = gp.R;   // (last frame's matrix: no parent-chain updates)
      const out = (_s.center.distanceTo(cp) - gp.R > far) || !_fr.intersectsSphere(_s);
      if (!out) continue;
      for (const m of gp.meshes) if (m.visible) { m.visible = false; hidden.push(m); }
    }
    PF.stats.hidden = hidden.length; PF.stats.ms = +(performance.now() - t0).toFixed(3);
    return hidden;
  };

  // ---------------------------------------------------------------- plant cells of the environment maps (see the top of the file)
  // graphics level as envmap.js computes it: preset, +1 while the adaptive resolution sits at its floor because the GPU is struggling
  PF.level = function (game) {
    const st = game && game.settings, q = game && game._q, pr = game && game.renderer && game.renderer.getPixelRatio ? game.renderer.getPixelRatio() : 1;
    let lv = st && st.gfx === 'low' ? 2 : st && st.gfx === 'med' ? 1 : 0;
    if (q && pr <= (window.DONLON_MOBILE ? 0.9 : 0.75) + 0.01 && q.ema > 19) lv = Math.min(2, lv + 1);
    return lv;
  };
  const plantCache = new WeakMap();   // map holder -> { at, cells: [{ m, c: Vector3, r }] }
  PF.plantCells = function (holder, now) {
    let L = plantCache.get(holder);
    if (L && now - L.at < PF.PLANT_RESCAN * 1000) return L.cells;
    const cells = [];
    holder.traverse(o => {
      const u = o.userData;   // only the distance-managed instanced cells of envmap.js that it does NOT cut early itself (small / LOD trees)
      if (!o.isInstancedMesh || !u || !u.cullFar || u.small || u.lodNear || u.lodFar || !PF.PLANT.test(o.name || '')) return;
      if (!o.boundingSphere && o.computeBoundingSphere) o.computeBoundingSphere();
      if (!o.boundingSphere) return;
      o.updateWorldMatrix(true, false);
      const s = o.boundingSphere.clone().applyMatrix4(o.matrixWorld);   // map cells never move
      cells.push({ m: o, c: s.center, r: s.radius });
    });
    plantCache.set(holder, { at: now, cells });
    return cells;
  };
  PF.plantPass = function (scene, camera, game, now) {
    if (!PF.plants) return [];
    const t0 = performance.now(), lv = PF.level(game), D = PF.PLANT_D[lv] || Infinity;
    PF.plantStats.lv = lv;
    if (!(D < Infinity)) { PF.plantStats.hidden = 0; return []; }
    let holders = scene.userData && scene.userData.cullHolders;
    if (!holders || !holders.length) { const W = game.worlds && game.worlds[game.worldId]; holders = W && W.envmap ? [W.envmap] : []; }
    const cp = camera.getWorldPosition(_cp), hidden = []; let n = 0;
    for (const h of holders) {
      if (!h || !h.visible || !(h.userData && h.userData.ready)) continue;
      for (const c of PF.plantCells(h, now)) { n++; if (c.m.visible && c.m.parent && cp.distanceTo(c.c) - c.r > D) { c.m.visible = false; hidden.push(c.m); } }
    }
    PF.plantStats.cells = n; PF.plantStats.hidden = hidden.length; PF.plantStats.ms = +(performance.now() - t0).toFixed(3);
    return hidden;
  };

  // ---------------------------------------------------------------- far tree LOD (island CommonTree_1..5)
  // envmap.js draws each tree kind as one InstancedMesh per material per 32 m cell (cullFar). For each such cell a twin InstancedMesh
  // with the reduced geometry is made: SAME material object, SAME instanceMatrix buffer (the reduced parts are in the full parts' own
  // space: make_tree_lod_d.py keeps the transforms; checked below with the trunk bounds), hidden outside the main pass. In the main pass,
  // after envmap.js's own cull: a cell envmap.js shows that is farther than TREE_LOD_D[level] draws its twin instead. Restored after.
  const lodGeo = new Map();   // key -> Promise<Map(materialName -> geometry)>
  PF.loadTreeLod = function (key) {
    if (!lodGeo.has(key)) lodGeo.set(key, fetch(PF.TREE_DIR + key + '.glb').then(r => { if (!r.ok) throw new Error(key + ' ' + r.status); return r.arrayBuffer(); }).then(b => {
      const P = G.parseGLB(b, 'map:lod_d:' + key), m = new Map(); P.scene.updateMatrixWorld(true);
      P.scene.traverse(o => { if (o.isMesh && o.geometry && o.material && !Array.isArray(o.material)) { const g2 = o.geometry; if (!o.matrixWorld.equals(_ID)) g2.applyMatrix4(o.matrixWorld); m.set(o.material.name, g2); } });
      return m;
    }).catch(e => { PF.treeStats.failed.push(key); console.warn('[perf_d] tree LOD', key, e && e.message); return null; }));
    return lodGeo.get(key);
  };
  const _ID = new THREE.Matrix4(), _bb = new THREE.Box3(), _bb2 = new THREE.Box3(), _tv = new THREE.Vector3();
  const idxBox = (geo, box) => { const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count; box.makeEmpty(); for (let i = 0; i < n; i++) box.expandByPoint(_tv.fromBufferAttribute(p, ix ? ix.getX(i) : i)); return box; };
  const fits = new Map();   // key|material -> true / false (the reduced part lines up with the full one)
  PF.treeFits = function (key, full, red) {
    const k = key + '|' + full.material.name; if (fits.has(k)) return fits.get(k);
    idxBox(full.geometry, _bb); idxBox(red, _bb2);
    const s = _bb.getSize(new THREE.Vector3()), tol = Math.max(0.35, 0.25 * Math.max(s.x, s.y, s.z));
    const ok = !_bb.isEmpty() && !_bb2.isEmpty() && _bb.min.distanceTo(_bb2.min) < tol && _bb.max.distanceTo(_bb2.max) < tol;
    if (!ok) console.warn('[perf_d] tree LOD does not line up, not used:', k);
    fits.set(k, ok); return ok;
  };
  const treeCache = new WeakMap();   // holder -> { at, pairs: [{ full, lod, c, r }] }
  const twinOf = new WeakMap();      // full cell -> twin
  PF.treePairs = function (holder, now) {
    let L = treeCache.get(holder);
    if (L && now - L.at < PF.PLANT_RESCAN * 1000) return L.pairs;
    const pairs = [], keys = new Set(PF.TREE_KEYS), cells = [];
    holder.traverse(o => { if (o.isInstancedMesh && o.userData && o.userData.cullFar && keys.has(o.name) && !o.userData.lodNear && !o.userData.lodFar) cells.push(o); });
    for (const full of cells) {
      let lod = twinOf.get(full);
      if (!lod) {
        const p = PF.loadTreeLod(full.name), m = p && p._done;   // loaded? (else build on a later scan)
        if (!p._wait) { p._wait = true; p.then(v => { p._done = v || null; p._settled = true; }); }
        if (!p._settled) continue;
        const red = m && m.get(full.material && full.material.name);
        if (!red || !PF.treeFits(full.name, full, red)) continue;
        lod = new THREE.InstancedMesh(red, full.material, full.count);
        lod.instanceMatrix = full.instanceMatrix;                          // same placements, same GPU buffer
        lod.matrixAutoUpdate = full.matrixAutoUpdate; lod.position.copy(full.position); lod.quaternion.copy(full.quaternion); lod.scale.copy(full.scale); lod.matrix.copy(full.matrix);
        if (full.boundingSphere) lod.boundingSphere = full.boundingSphere.clone(); else lod.frustumCulled = false;
        lod.name = full.name + ':lod_d'; lod.userData.perfdLod = true; lod.visible = false;
        full.parent.add(lod); lod.updateMatrixWorld(true); twinOf.set(full, lod);
      }
      if (!full.boundingSphere && full.computeBoundingSphere) full.computeBoundingSphere();
      if (!full.boundingSphere) continue;
      full.updateWorldMatrix(true, false);
      const s = full.boundingSphere.clone().applyMatrix4(full.matrixWorld);
      pairs.push({ full, lod, c: s.center, r: s.radius });
    }
    // a scan that still waits for a download is repeated soon, not in PLANT_RESCAN s
    treeCache.set(holder, { at: pairs.length < cells.length ? now - PF.PLANT_RESCAN * 1000 + 500 : now, pairs });
    return pairs;
  };
  PF.treePass = function (scene, camera, game, now) {
    if (!PF.treeLod || !G.parseGLB) return [];
    const t0 = performance.now(), lv = PF.level(game), D = PF.TREE_LOD_D[lv];
    let holders = scene.userData && scene.userData.cullHolders;
    if (!holders || !holders.length) { const W = game.worlds && game.worlds[game.worldId]; holders = W && W.envmap ? [W.envmap] : []; }
    const cp = camera.getWorldPosition(_cp), swapped = []; let n = 0;
    for (const h of holders) {
      if (!h || !h.visible || !(h.userData && h.userData.ready)) continue;
      for (const p of PF.treePairs(h, now)) { n++; if (p.full.visible && p.full.parent && cp.distanceTo(p.c) - p.r > D) { p.full.visible = false; p.lod.visible = true; swapped.push(p); } }
    }
    PF.treeStats.pairs = n; PF.treeStats.far = swapped.length; PF.treeStats.lv = lv; PF.treeStats.ms = +(performance.now() - t0).toFixed(3);
    return swapped;
  };

  // ---------------------------------------------------------------- install on the game's renderer (it is made after this file runs)
  PF.install = function (game) {
    // [D 10/12 c] the mark lives on the RENDERER: takedown_d.js wraps renderer.render after this file, so a mark on the function was
    // hidden and the 1 s poll below wrapped it again every second (33 nested passes per frame measured after ~30 s on the island)
    const r = game && game.renderer; if (!r || r._perfd || r.render._perfd) return false;
    r._perfd = true;
    const R0 = r.render;
    r.render = function (scene, camera) {
      if (!(PF.cull || PF.plants || PF.treeLod) || camera !== game.camera || scene !== game.scene) return R0.call(this, scene, camera);
      let hidden = null, plantsHidden = null, trees = null; const now = performance.now();
      try { hidden = PF.cullPass(scene, camera, now); } catch (e) { hidden = null; console.error('[perf_d] cull', e); PF.cull = false; }
      // the map passes must come after envmap.js's cull, which runs inside render() (scene.onBeforeRender): chain onto it for this one call
      const own = Object.prototype.hasOwnProperty.call(scene, 'onBeforeRender'), ob = scene.onBeforeRender, chained = PF.plants || PF.treeLod;
      if (chained) scene.onBeforeRender = function () {
        const res = ob ? ob.apply(this, arguments) : undefined;
        try { plantsHidden = PF.plantPass(scene, camera, game, now); } catch (e) { plantsHidden = null; console.error('[perf_d] plants', e); PF.plants = false; }
        try { trees = PF.treePass(scene, camera, game, now); } catch (e) { trees = null; console.error('[perf_d] trees', e); PF.treeLod = false; }
        return res;
      };
      try { return R0.call(this, scene, camera); } finally {
        if (chained) { if (own) scene.onBeforeRender = ob; else delete scene.onBeforeRender; }
        if (hidden) for (const m of hidden) m.visible = true;
        if (plantsHidden) for (const m of plantsHidden) m.visible = true;
        if (trees) for (const p of trees) { p.full.visible = true; p.lod.visible = false; }
      }
    };
    r.render._perfd = true; PF.installed = r;
    if (PF.autoGfx) PF.autoPreset(game);
    return true;
  };

  // ---------------------------------------------------------------- integrated / software GPUs: start on "med" (never over a player's pick)
  PF.gpuName = function (r) {
    try { const gl = r.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) { return ''; }
  };
  PF.WEAK = /SwiftShader|llvmpipe|Microsoft Basic|Intel|UHD|Iris|HD Graphics|Radeon\(TM\) (Vega |)Graphics|Radeon Graphics|Vega \d+ Graphics|Mali|Adreno|PowerVR/i;
  PF.SOFT = /SwiftShader|llvmpipe|Microsoft Basic/i;
  PF.autoPreset = function (game) {
    const st = game.settings; if (!st || st.gfxUserSet || window.DONLON_MOBILE) return null;   // (phones: touch_c.js picks "low")
    const name = PF.gpuName(game.renderer); PF.gpu = name;
    if (!PF.WEAK.test(name)) return null;
    const want = PF.SOFT.test(name) ? 'low' : 'med';
    const rank = { high: 0, med: 1, low: 2 }; if ((rank[st.gfx] || 0) >= rank[want]) return null;
    st.gfx = want; if (game.applyGfx) try { game.applyGfx(); } catch (e) { }
    console.log('[perf_d] GPU "' + name + '" -> graphics preset ' + want + ' (Settings can change it)');
    return want;
  };

  // ---------------------------------------------------------------- takedown: sample the kick clips ahead (idle time, once per model)
  const warmed = new Set();
  PF.prewarmKicks = function (game) {
    const TD = G.Takedown, ch = game && game.player && game.player.char;
    if (!PF.prewarm || !TD || !TD.PROFILES || !ch || !ch.real || !ch.rootCurve || TD.scene) return 0;
    const key = ch.realKey || ch.key; if (warmed.has(key)) return 0; warmed.add(key);
    let n = 0; for (const p of TD.PROFILES) if (ch.real.clips[p.clip]) { try { ch.rootCurve(p.clip); n++; } catch (e) { } }
    return n;
  };
  const idle = window.requestIdleCallback || (f => setTimeout(f, 200));

  // poll until the game and its renderer exist (and again if the renderer is ever replaced)
  // the Settings graphics menu (ui.js) saves the choice but never marked it as the player's: mark it, so no automatic preset overrides it
  PF.watchGfxMenu = function (game) {
    const el = typeof document !== 'undefined' && document.getElementById && document.getElementById('setGfx');
    if (!el || el._perfd) return false; el._perfd = true;
    el.addEventListener('change', () => { if (!game.settings) return; game.settings.gfxUserSet = true; try { game.saves.saveSettings(game.settings); } catch (e) { } });
    return true;
  };
  setInterval(() => {
    const game = G.game; if (!game) return;
    if (game.renderer && !game.renderer._perfd) PF.install(game);
    PF.watchGfxMenu(game);
    if (PF.prewarm && game.player && game.player.char && game.player.char.real && game.mode !== 'menu') idle(() => PF.prewarmKicks(game));
  }, 1000);
})();
