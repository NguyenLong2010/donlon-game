// memory_c4.js — Claude (part C, Đợt 4), 09/12/2026. AUDIT_LAG C-12: the worlds a player has been to were only hidden, never freed
// (JS heap 540 MB -> 1250 MB after 5 maps, textures 335 -> 1088, geometries 308 -> 1297). This file gives the game one call that frees a world:
//
//   G.WorldMem.disposeWorld(W, opts?)      -> report { skipped? | chunks, geometries, materials, textures, objects }
//   G.WorldMem.disposeTree(root, opts?)    -> same counters for any Object3D tree (details groups, oceans, ...)
//   G.WorldMem.stats()                     -> { disposedWorlds, geometries, materials, textures }  (running totals)
//
// disposeWorld(W) frees the RENDER side of a world: the voxel chunk meshes (geometry), the world's chunk materials, the whole model-map
// holder (W.envmap: terrain, instanced models, static meshes ... geometry / material / texture), the per-world collider / mask structures of
// envmap.js (G.EnvMap.forget) and the objects the game keeps for that world in game.js (ocean, boat, re4fx, vietnamDetails, part4Details).
// It does NOT touch the voxel data (W.data / sky / blk / baseData / edits): save the edits first if they matter. It does NOT delete
// game.worlds[id] or null the game.* fields — the caller does that (game.js a2ReleaseWorlds already does). After it the world must not be
// shown any more: to enter it again the caller creates a NEW WorldManager (G.Game.ensureIsland / ensureRE4 / ensureVietnam ... do that when
// game.worlds[id] is gone), generates + loads it again like the first time, and (part4.js) clears its `loaded[id]` flag.
// Shared things (textures / materials flagged userData.sharedC4: block-tile, photo and triplanar caches; the shared water material;
// G.atlas) are left alone. ?nodispose in game.js turns the call off; ?nowormem here makes disposeWorld a no-op.
'use strict';
(function () {
  const Q = new URLSearchParams(location.search);
  const total = { disposedWorlds: 0, geometries: 0, materials: 0, textures: 0 };
  const TEX_KEYS = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap', 'gradientMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap', 'iridescenceMap'];
  const isShared = o => !!(o && o.userData && (o.userData.sharedC4 || o.userData.cached));

  function disposeTree(root, opts) {
    const rep = { objects: 0, geometries: 0, materials: 0, textures: 0 };
    if (!root) return rep;
    opts = opts || {};
    const geos = new Set(), mats = new Set(), texs = new Set();
    const addTex = t => { if (t && t.isTexture && !isShared(t)) texs.add(t); };
    root.traverse(o => {
      rep.objects++;
      if (o.geometry && !isShared(o.geometry)) geos.add(o.geometry);
      for (const m of o.material ? [].concat(o.material) : []) if (m && !isShared(m)) mats.add(m);
      if (o.isInstancedMesh && o.dispose) { try { o.dispose(); } catch (e) { } }
      if (o.isSkinnedMesh && o.skeleton && o.skeleton.dispose) { try { o.skeleton.dispose(); } catch (e) { } }
    });
    for (const m of mats) {
      for (const k of TEX_KEYS) addTex(m[k]);
      const u = m.userData && m.userData.c4uni;   // envmap.js terrain: layer / splat / rock textures live only in uniforms
      if (u) for (const k in u) addTex(u[k] && u[k].value);
      if (m.uniforms) for (const k in m.uniforms) addTex(m.uniforms[k] && m.uniforms[k].value);   // ShaderMaterial
    }
    for (const g of geos) { try { g.dispose(); rep.geometries++; } catch (e) { } }
    for (const m of mats) { try { m.dispose(); rep.materials++; } catch (e) { } }
    for (const t of texs) { try { t.dispose(); rep.textures++; } catch (e) { } }
    if (opts.detach !== false) { if (root.parent) root.parent.remove(root); if (root.clear) root.clear(); }
    total.geometries += rep.geometries; total.materials += rep.materials; total.textures += rep.textures;
    return rep;
  }

  function disposeWorld(W, opts) {
    opts = opts || {};
    const rep = { id: W && W.id, chunks: 0, objects: 0, geometries: 0, materials: 0, textures: 0, parts: [] };
    if (Q.has('nowormem') || !W) { rep.skipped = Q.has('nowormem') ? 'nowormem' : 'no world'; return rep; }
    if (W._disposed) { rep.skipped = 'already'; return rep; }
    if (W.id === 'main' && !opts.force) { rep.skipped = 'main'; return rep; }   // the menu backdrop / Part 1: never freed unless forced
    const game = opts.game || G.game, add = r => { rep.objects += r.objects; rep.geometries += r.geometries; rep.materials += r.materials; rep.textures += r.textures; };
    if (game && game.world === W && W.group && W.group.visible) console.warn('[WorldMem] disposing the world that is being shown:', W.id);
    // 1) voxel chunk meshes + the group they hang on + the world's own chunk materials
    try {
      for (const ms of W.chunks ? W.chunks.values() : []) for (const m of ms) { if (W.group) W.group.remove(m); if (m.geometry) { m.geometry.dispose(); rep.geometries++; } rep.chunks++; }
      if (W.chunks) W.chunks.clear(); if (W.dirty) W.dirty.clear(); W._mcFreed = true;
      if (W.group && W.group.parent) W.group.parent.remove(W.group);
      const water = G.getWaterMaterial && G.getWaterMaterial();
      for (const k of ['matOpaque', 'matTrans', 'matWater']) { const m = W[k]; if (m && m !== water && !isShared(m)) { m.dispose(); rep.materials++; total.materials++; } }
      total.geometries += rep.geometries;
    } catch (e) { console.warn('[WorldMem] chunks', e); }
    // 2) the model-map holder (terrain, instanced models, static meshes, patches) and the per-world structures of envmap.js
    try { if (W.envmap) { add(disposeTree(W.envmap)); rep.parts.push('envmap'); } } catch (e) { console.warn('[WorldMem] envmap', e); }
    try { if (G.EnvMap && G.EnvMap.forget) G.EnvMap.forget(W); } catch (e) { console.warn('[WorldMem] forget', e); }
    // 3) what game.js keeps next to the world (details, ocean, boat, effects): freed here, the references are cleared by the caller
    if (game) {
      const trees = [];
      const take = o => { if (o) trees.push(o.isObject3D ? o : o.group); };
      if (W.id === 'island') { take(game.ocean); take(game.boats && game.boats.island); }
      else if (W.id === 're4') { take(game.oceanRE4); take(game.re4fx); }
      else if (W.id === 'vietnam') take(game.vietnamDetails);
      else if (W.id === 'hanoi') take(game.part4Details && game.part4Details.hanoi);
      else if (W.id === 'truongsa') { take(game.oceanTruongSa); take(game.part4Details && game.part4Details.truongsa); }
      for (const t of trees) if (t && t.isObject3D && t.traverse) { try { add(disposeTree(t)); rep.parts.push(t.name || 'details'); } catch (e) { console.warn('[WorldMem] details', e); } }
    }
    // 4) free the scratch the world kept for building (the light queue is shared, so nothing to do for it)
    W._disposed = true; total.disposedWorlds++;
    console.log('[WorldMem] disposed', rep);
    return rep;
  }

  G.WorldMem = { disposeWorld, disposeTree, stats: () => Object.assign({}, total) };
})();
