// envmap.js — WEB-02 part C (Claude, 2026-11-25). Real-model maps exported from the Unity environment scenes (maps/<scene>/…),
// drawn on top of the voxel worlds. Collision, heights and gameplay stay on the voxel world (G.WorldManager); this file only replaces
// what is SEEN. While a map is shown, the voxel chunks of that world are hidden; ?vox=1 keeps them, ?nomap=1 disables maps.
//
// Spaces (see DonLon_Web/pipeline_C/unity/EnvExport.cs): GLBs and instance matrices are glTF space and go in a group with scale x = -1,
// which puts every vertex back on its Unity numbers; Unity numbers + yOffset = source game numbers (12 for Part 1, 21 for Parts 2 and 3).
// Terrain is built here directly in Unity numbers + yOffset.
'use strict';
(function () {
  const Q = new URLSearchParams(location.search);
  const ROOT = 'maps/';
  const BY_WORLD = { main: ['Env_A1_LangKhoiDau', 'Env_A2_RungBoLac', 'Env_A3_HemVucDungNham', 'Env_A4_DauTruong', 'Env_A5_NongTraiHanhPhuc'],
                     island: ['Env_P2_DaoDauLau'], re4: ['Env_P3_DaoBiAn'] };
  const assetCache = new Map();   // key -> Promise<{meshes:[{geometry, material, matrix}]}>

  // ================================================================ [C4] 09/12 memory / hitch pass (AUDIT_LAG C-2 .. C-9)
  // Switches (all OFF = old behaviour): ?oldkeys string "x,y,z" cell keys | ?noyield no frame yielding while a map is post-processed |
  // ?keepcache keep parsed GLBs / collider cells after a world is ready | ?notexcache no shared textures | ?keepjson / ?keepcovered keep
  // the scene json / the covered-cell masks | ?oldcull scan the whole scene for far-culled objects every 2 s | ?noprogkey no terrain /
  // rock program cache key | ?oldtile late KHR_texture_transform swap | ?noturns scenes of one world race for the collider cache (old) |
  // ?imgbitmap (OFF by default) decode map textures with createImageBitmap.
  const OLDKEYS = Q.has('oldkeys'), NOYIELD = Q.has('noyield'), KEEPCACHE = Q.has('keepcache'), NOTEXCACHE = Q.has('notexcache');
  // one task boundary (MessageChannel: no 4 ms timer clamp, not throttled in a background tab; rendering still gets its turn between tasks)
  const yieldTask = NOYIELD ? () => Promise.resolve() : (() => {
    try { const ch = new MessageChannel(), q = []; ch.port1.onmessage = () => { const r = q.shift(); if (r) r(); }; return () => new Promise(r => { q.push(r); ch.port2.postMessage(0); }); }
    catch (e) { return () => new Promise(r => setTimeout(r, 0)); }
  })();
  const SLICE_MS = 8; let sliceT = 0;
  const needSlice = () => !NOYIELD && performance.now() - sliceT > SLICE_MS;
  const slice = async () => { if (NOYIELD) return; if (performance.now() - sliceT > SLICE_MS) { await yieldTask(); sliceT = performance.now(); } };
  const yieldNow = async () => { if (NOYIELD) return; await yieldTask(); sliceT = performance.now(); };
  // Cells of a world as a bit mask (index = W.idx) instead of a Set of "x,y,z" strings (those were millions of strings and one string built
  // per physics collision query). Cells outside the world, or non-integers, keep the string key, so every answer equals the old Set's.
  class CellMask {
    constructor(WX, WY, WZ) { this.WX = WX; this.WY = WY; this.WZ = WZ; this.count = 0; this.over = null; this.old = OLDKEYS ? new Set() : null; this.bits = OLDKEYS ? null : new Uint8Array((WX * WY * WZ + 7) >> 3); }
    add(x, y, z) {
      if (this.old) { const k = x + ',' + y + ',' + z; if (!this.old.has(k)) { this.old.add(k); this.count++; } return; }
      if (x >= 0 && y >= 0 && z >= 0 && x < this.WX && y < this.WY && z < this.WZ && (x | 0) === x && (y | 0) === y && (z | 0) === z) {
        const i = x + this.WX * (z + this.WZ * y), m = 1 << (i & 7); if (!(this.bits[i >> 3] & m)) { this.bits[i >> 3] |= m; this.count++; } return;
      }
      (this.over || (this.over = new Set())).add(x + ',' + y + ',' + z);
    }
    has(x, y, z) {
      if (this.old) return this.old.has(x + ',' + y + ',' + z);
      if (x >= 0 && y >= 0 && z >= 0 && x < this.WX && y < this.WY && z < this.WZ && (x | 0) === x && (y | 0) === y && (z | 0) === z) { const i = x + this.WX * (z + this.WZ * y); return (this.bits[i >> 3] & (1 << (i & 7))) !== 0; }
      return this.over !== null && this.over.has(x + ',' + y + ',' + z);
    }
  }
  const newMask = W => new CellMask(W.WX, W.WY, W.WZ);
  const NOMASK = { has: () => false, add: () => { } };
  // exact unit faces drawn by static meshes: 'axis:plane:a:b' -> one mask per axis (plane 0..dim, a,b in the two other axes)
  class FaceMask {
    constructor(WX, WY, WZ) { this.D = [WX, WY, WZ]; this.old = OLDKEYS ? new Set() : null; this.bits = OLDKEYS ? null : [0, 1, 2].map(a => new Uint8Array(((this.D[a] + 1) * this.D[(a + 1) % 3] * this.D[(a + 2) % 3] + 7) >> 3)); this.over = null; }
    _i(ax, plane, a, b) { const D = this.D, d1 = D[(ax + 1) % 3], d2 = D[(ax + 2) % 3]; return (plane >= 0 && plane <= D[ax] && a >= 0 && a < d1 && b >= 0 && b < d2 && (plane | 0) === plane && (a | 0) === a && (b | 0) === b) ? (plane * d1 + a) * d2 + b : -1; }
    add(ax, plane, a, b) {
      if (this.old) { this.old.add(ax + ':' + plane + ':' + a + ':' + b); return; }
      const i = this._i(ax, plane, a, b);
      if (i >= 0) this.bits[ax][i >> 3] |= 1 << (i & 7); else (this.over || (this.over = new Set())).add(ax + ':' + plane + ':' + a + ':' + b);
    }
    has(ax, plane, a, b) {
      if (this.old) return this.old.has(ax + ':' + plane + ':' + a + ':' + b);
      const i = this._i(ax, plane, a, b);
      return i >= 0 ? (this.bits[ax][i >> 3] & (1 << (i & 7))) !== 0 : this.over !== null && this.over.has(ax + ':' + plane + ':' + a + ':' + b);
    }
  }
  // Collider cells of one asset (voxeliseAsset): cell (i, j, l) -> ONE number relative to the asset's cell bounds (no string per cell, none
  // per physics query). A cell outside the bounds (never happens for finite input) keeps the string key; strings and numbers never meet.
  class CellGrid {
    constructor(i0, j0, l0, ni, nj, nl) { this.i0 = i0; this.j0 = j0; this.l0 = l0; this.ni = ni; this.nj = nj; this.nl = nl; this.str = OLDKEYS || !(ni * nj * nl < 9e15); }
    key(i, j, l) {
      if (!this.str) { const a = i - this.i0, b = j - this.j0, c = l - this.l0; if (a >= 0 && b >= 0 && c >= 0 && a < this.ni && b < this.nj && c < this.nl) return (a * this.nj + b) * this.nl + c; }
      return i + ',' + j + ',' + l;
    }
    unkey(k, o) {
      if (typeof k === 'string') { const s = k.split(','); o[0] = +s[0]; o[1] = +s[1]; o[2] = +s[2]; return o; }
      const nl = this.nl, nj = this.nj, c = k % nl, t = (k - c) / nl, b = t % nj, a = (t - b) / nj; o[0] = a + this.i0; o[1] = b + this.j0; o[2] = c + this.l0; return o;
    }
  }
  class CellSet extends CellGrid {
    constructor(...a) { super(...a); this.s = new Set(); }
    add(i, j, l) { this.s.add(this.key(i, j, l)); }
    has(i, j, l) { return this.s.has(this.key(i, j, l)); }
    del(k) { this.s.delete(k); }
    keys() { return [...this.s]; }
    get size() { return this.s.size; }
  }
  class CellMap extends CellGrid {
    constructor(...a) { super(...a); this.m = new Map(); }
    get(i, j, l) { return this.m.get(this.key(i, j, l)); }
    set(i, j, l, v) { this.m.set(this.key(i, j, l), v); }
    get size() { return this.m.size; }
  }
  // model collider cells of a map are looked up per 8 m cell: numeric key (|c| < 2^25, else the old string)
  const colKey = (cx, cz) => OLDKEYS || !(cx > -33554432 && cx < 33554432 && cz > -33554432 && cz < 33554432) ? cx + ',' + cz : cx * 67108864 + cz;
  // welded-vertex key (voxelLook / atlasLook): the three rounded ints of the old string key packed into one number
  const weldKey = (x, y, z) => {
    const a = Math.round(x * 64), b = Math.round(y * 64), c = Math.round(z * 64);
    if (OLDKEYS || !(a >= -65536 && a < 65536 && b >= -65536 && b < 65536 && c >= -65536 && c < 65536)) return a + ',' + b + ',' + c;
    return ((a + 65536) * 131072 + (b + 65536)) * 131072 + (c + 65536);
  };
  // shared textures (C-5): one Texture per url + sampler setup instead of one per terrain layer / material. ?notexcache = old.
  const TEXC = new Map(), USE_BITMAP = Q.has('imgbitmap') && typeof createImageBitmap === 'function';
  function texC(url, o) {
    o = o || {};
    const key = url + '|' + (o.aniso || 1) + (USE_BITMAP ? 'b' : '');
    if (!NOTEXCACHE && TEXC.has(key)) return TEXC.get(key);
    let t;
    if (USE_BITMAP) {   // decoded off the main thread; an ImageBitmap ignores flipY, so it is made flipped and flipY is off (as GLTFLoader does)
      t = new THREE.Texture(); t.flipY = false;
      fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(b => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
        .then(bm => { t.image = bm; t.needsUpdate = true; }).catch(e => console.warn('[envmap] texture', url, e));
    } else t = new THREE.TextureLoader().load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; if (o.aniso) t.anisotropy = o.aniso;
    t.userData.sharedC4 = !NOTEXCACHE; if (!NOTEXCACHE) TEXC.set(key, t);
    return t;
  }
  // who uses which cache entry (C-4): key -> Set(worldId); G.EnvMap.release(worldId) drops the entries nobody else uses
  const cacheUsers = new Map();
  const useCache = (ck, wid) => { if (wid == null) return; let s = cacheUsers.get(ck); if (!s) cacheUsers.set(ck, s = new Set()); s.add(wid); };
  function releaseCaches(wid) {
    let n = 0;
    for (const [k, s] of cacheUsers) {
      s.delete(wid); if (s.size) continue; cacheUsers.delete(k);
      const c = k.charAt(0), key = k.slice(2);
      if (c === 'a') assetCache.delete(key); else if (c === 'l') lodCache.delete(key); else if (c === 'c') colCache.delete(key); n++;
      // glb.js (B) keeps its own url+image -> Texture index per parse key; ask it to forget these (optional hook: G.releaseGLBTextures)
      if (G.releaseGLBTextures && c !== 'c') { try { G.releaseGLBTextures(c === 'l' ? 'map:lod:' + key : key.indexOf('file:') === 0 ? key : 'map:' + key); } catch (e) { } }
    }
    return n;
  }
  // chunk-photo array readiness (C-6)
  const photoPending = new Set();

  const fetchBuf = url => fetch(url).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.arrayBuffer(); });
  const fetchJson = url => fetch(url).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); });

  function meshesOf(root) {
    root.updateMatrixWorld(true);
    const out = [];
    root.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      let path = '', p = o; while (p) { path = (p.name || '') + '/' + path; p = p.parent; }   // node names, so doors can be told apart
      out.push({ geometry: o.geometry, material: o.material, matrix: o.matrixWorld.clone(), path });
    });
    return out;
  }
  // Draw-call merge (FPS pass 26/11): a map asset is drawn as ONE InstancedMesh per material instead of one per node (the Isan houses
  // have 40-50 nodes each: 82 + 98 draw calls for 4 houses). Parts with the same material and the same attribute set are baked with
  // their node matrix (door leaves with their opened matrix) into one geometry. Collision keeps using A.meshes. ?nomerge turns it off.
  // [C] 26/11 FPS: the static.glb of a map holds hundreds of tiny separate meshes (Part 3: 152 fence posts, parapets, candles), one
  // draw call each. Small meshes sharing a material are baked into one mesh. ?nomergestatic keeps them apart.
  // [C] 26/11 user screenshot "lỗi map p3 nặng": stone posts floating ~0.5-1 m over a slope. The static.glb keeps single voxel props
  // (Post(x,y,z), Candle, Lantern...) at their voxel height, but the shown terrain was conformed / smoothed under them. A small static
  // mesh whose bottom is above the shown ground with no solid voxel under it is lowered onto the ground. ?nosnapstatic = off.
  function snapStatic(W, mirror, groundAt) {
    mirror.updateMatrixWorld(true);
    const box = new THREE.Box3(), sup = W.envSuppress || NOMASK; let n = 0;   // [C4] CellMask
    const list = []; mirror.traverse(o => { if (o.isMesh && !o.isInstancedMesh && /^[A-Za-z_]+\(-?\d+,-?\d+,-?\d+\)/.test(o.name || '') && o.geometry.attributes.position.count < 3000) list.push(o); });
    for (const o of list) {
      box.setFromObject(o); const s = box.getSize(new THREE.Vector3()); if (s.x > 3 || s.z > 3) continue;
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, gh = groundAt(cx, cz); if (gh == null) continue;
      const gap = box.min.y - gh; if (gap < 0.2 || gap > 6) continue;
      const bx = Math.floor(cx), bz = Math.floor(cz), by = Math.floor(box.min.y - 0.5), id = W.get(bx, by, bz);
      if (id && W.solidLUT[id] && !sup.has(bx, by, bz) && !GROUND.has(id)) continue;      // stands on a deck / wall / bridge
      // move in world space: the parent chain contains the x mirror, so convert the world drop into the parent's space
      const wp = o.getWorldPosition(new THREE.Vector3()); wp.y -= gap - 0.02; o.parent.worldToLocal(wp); o.position.copy(wp); o.updateMatrixWorld(true); n++;
      (W.envSnapped || (W.envSnapped = [])).push([o.name.replace(/_mesh$/, ''), Math.round(cx), Math.round(box.min.y), Math.round(cz), +gap.toFixed(2)]);
    }
    return n;
  }
  // [C] 26/11 user "lỗi" (Đền Câu Đố walls and roof drawn as dead leaves): in the Part 1 exports several voxel-face materials carry the
  // wrong picture: *_StoneBrick / *_Cobble / *_MineRock / *_BrickRoof got the forest-floor photo, *_ClothRed / *_ClothWhite / *_Farmland
  // the furrow photo. Those materials get the game's own block tile (textures.js atlas), one tile per metre like the voxel world.
  const BLOCK_TILE = { StoneBrick: 45, Cobble: 4, MineRock: 3, BrickRoof: 15, ClothRed: 16, ClothWhite: 17, Farmland: 22 };
  const tileTex = {};
  function fixBlockMaterials(root) {
    if (Q.has('oldblocktex') || !G.atlasCanvas) return 0;
    let n = 0;
    root.traverse(o => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        const k = (m.name || '').replace(/^[A-Z]\d_/, ''), t = BLOCK_TILE[k]; if (t == null || m.userData.blockTexC) continue;
        if (!tileTex[t]) {
          const cv = document.createElement('canvas'); cv.width = cv.height = 16; const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
          x.drawImage(G.atlasCanvas, (t % 16) * 16, Math.floor(t / 16) * 16, 16, 16, 0, 0, 16, 16);
          const tx = new THREE.CanvasTexture(cv); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestMipmapLinearFilter; tx.colorSpace = THREE.SRGBColorSpace;
          tx.userData.sharedC4 = true; tileTex[t] = tx;
        }
        m.map = tileTex[t]; m.color.set(0xffffff); m.userData.blockTexC = true; m.needsUpdate = true; n++;
      }
    });
    return n;
  }
  // [C] 26/11 user "lỗi bản đồ p1" (parkour canyon: blue sky seen below the ground): the canyon runs along the map's east edge and
  // nothing was drawn beyond the last terrain row, so looking across or down showed the clear colour. A rock skirt hangs from every
  // OUTER terrain edge (an edge with no other terrain just outside it) down to y = -40. ?noskirt turns it off.
  function worldSkirt(W, holder) {
    if (Q.has('noskirt')) return 0;
    const terr = []; holder.traverse(o => { if (o.name === 'terrain' && o.userData.grid) terr.push(o.userData.grid); });
    if (!terr.length) return 0;
    const hAt = (x, z) => { for (const g of terr) { const v = bilinear(g.T, g.h, x, z); if (v != null) return v + g.yOff; } return null; };
    const pos = [], uv = [], STEP = 1, Y0 = -40;
    const quad = (ax, az, bx, bz, ha, hb, ox, oz, yb) => {   // ox,oz: outward normal (double-sided material, winding only cosmetic)
      const p = [[ax, ha, az], [bx, hb, bz], [bx, yb, bz], [ax, yb, az]], u = [[0, ha / 4], [STEP / 4, hb / 4], [STEP / 4, yb / 4], [0, yb / 4]];
      const nx = (p[1][2] - p[0][2]) * 0 , flip = (bx - ax) * oz - (bz - az) * ox > 0;   // winding by the outward direction
      const tri = flip ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (const i of tri) { pos.push(...p[i]); uv.push(...u[i]); }
    };
    for (const g of terr) {
      const T = g.T, x0 = T.pos[0], z0 = T.pos[2], x1 = x0 + T.size[0], z1 = z0 + T.size[2];
      const edges = [[x0, z0, x1, z0, 0, -1], [x1, z0, x1, z1, 1, 0], [x1, z1, x0, z1, 0, 1], [x0, z1, x0, z0, -1, 0]];
      for (const [ax, az, bx, bz, ox, oz] of edges) {
        const len = Math.hypot(bx - ax, bz - az), n = Math.round(len / STEP), dx = (bx - ax) / n, dz = (bz - az) / n;
        for (let i = 0; i < n; i++) {
          const px = ax + dx * (i + 0.5), pz = az + dz * (i + 0.5);
          const nb = hAt(px + ox * 0.6, pz + oz * 0.6);                                             // another terrain continues here?
          // up to the rim: a canyon reaching the map edge would otherwise still show sky above its floor
          const rim = j => { let m = -1e9; for (let k = -10; k <= 10; k++) { const v = bilinear(T, g.h, ax + dx * (j + k) - ox * 0.5, az + dz * (j + k) - oz * 0.5); if (v != null && v > m) m = v; } return m; };
          let ha = bilinear(T, g.h, ax + dx * i - ox * 0.01, az + dz * i - oz * 0.01), hb = bilinear(T, g.h, ax + dx * (i + 1) - ox * 0.01, az + dz * (i + 1) - oz * 0.01);
          if (ha == null || hb == null) continue;
          if (nb == null) { ha = Math.max(ha, rim(i)); hb = Math.max(hb, rim(i + 1)); quad(ax + dx * i, az + dz * i, ax + dx * (i + 1), az + dz * (i + 1), ha + g.yOff, hb + g.yOff, ox, oz, Y0); }
          else if (Math.min(ha, hb) + g.yOff > nb + 0.4) quad(ax + dx * i, az + dz * i, ax + dx * (i + 1), az + dz * (i + 1), ha + g.yOff, hb + g.yOff, ox, oz, nb - 1);   // inner seam: a step between two map pieces
        }
      }
    }
    if (!pos.length) return 0;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    const tex = texC(ROOT + 'tex/Imported_Part3_Textures_Rocks_Diffuse.png');   // [C4] shared
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, color: 0xb0aaa0, side: THREE.DoubleSide })); m.name = 'worldSkirtC'; holder.add(m);
    return pos.length / 18;
  }
  // [C] 26/11 Part 3 creek / river surface. re4island.js now keeps the creek at most 2 blocks (river 3) under the ground instead of a
  // deep gully under the wooden bridges; the exported map still had its water faces down in the old gully (now under the terrain),
  // so the water above sea level is drawn here from the voxels: one quad per water column at the voxel water height.
  function creekWater(W, holder) {
    if (W.id !== 're4' || Q.has('nocreekwater')) return 0;
    const WATER = G.B.WATER, SL = 20, pos = [];
    let wmat = null; holder.traverse(o => { if (!wmat && o.isMesh && /water/i.test(o.name + ' ' + [].concat(o.material).map(m => m.name).join(' '))) wmat = [].concat(o.material).find(m => /water/i.test(m.name)) || [].concat(o.material)[0]; });
    for (let x = 0; x < W.WX; x++) for (let z = 0; z < W.WZ; z++) {
      let y = W.WY - 1; while (y > 0 && !W.get(x, y, z)) y--;
      if (y <= SL + 1 || W.get(x, y, z) !== WATER) continue;
      // no water hanging in the air: every neighbour column must reach the water level (water or ground at y)
      let open = false; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const id = W.get(x + dx, y, z + dz); if (!id) { let yy = y - 1; while (yy > 0 && !W.get(x + dx, yy, z + dz)) yy--; if (yy < y - 0.5) { open = true; break; } } }
      if (open) continue;
      // a little lower than the voxel water and pulled 0.35 m in on the bank sides: the smoothed terrain of a bank dips under the
      // voxel water height near the edge, and a full-size quad showed there as a pane hanging over the sand
      const h = y + 0.68, wat = (dx, dz) => W.get(x + dx, y, z + dz) === WATER, I = 0.35;
      if (!wat(1, 0) && !wat(-1, 0) && !wat(0, 1) && !wat(0, -1)) continue;   // single-block puddles: the smoothed ground hides them anyway
      const x0 = x + (wat(-1, 0) ? 0 : I), x1 = x + 1 - (wat(1, 0) ? 0 : I), z0 = z + (wat(0, -1) ? 0 : I), z1 = z + 1 - (wat(0, 1) ? 0 : I);
      pos.push(x0, h, z0, x0, h, z1, x1, h, z1, x0, h, z0, x1, h, z1, x1, h, z0);
    }
    if (!pos.length) return 0;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uv = new Float32Array(pos.length / 3 * 2); for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) { uv[j] = pos[i] / 2; uv[j + 1] = pos[i + 2] / 2; } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mat = wmat ? wmat : new THREE.MeshStandardMaterial({ color: 0x3a7fa8, transparent: true, opacity: 0.75, roughness: 0.15, metalness: 0.1 });
    const m = new THREE.Mesh(geo, mat); m.name = 'creekWaterC'; m.renderOrder = 2; holder.add(m);
    return pos.length / 18;
  }
  // [C] 27/11 user "thay khối cũ P2 bằng model mới" (Yes, start with P2): the Part 2 export still draws cliffs, the skull mountain,
  // the pier and paths as voxel faces (Voxel_<material>_faces meshes) with the pixel block atlas. Natural ones (rock, moss, sand,
  // gravel, dirt, grass) are welded and Taubin-smoothed into rounded rock (open borders pinned so nothing gaps against the terrain
  // or the sea), with a small noise along the normal; built ones (planks, cobble, bricks) keep their shape. All get Poly Haven CC0
  // photo textures (maps/tex/ph, 1K) projected in world space (triplanar, normal-mapped; moss on upward faces of rock).
  // Collision is untouched (it uses the voxel data). ?oldvox keeps the old block look.
  const PH = ROOT + 'tex/ph/';
  const VOX_LOOK = {
    rock: ['cliff_side', 0.18, 3, 'mossy_rock'], deeprock: ['cliff_side', 0.18, 3, 'mossy_rock'], goldore: ['cliff_side', 0.18, 3, 'mossy_rock'],
    mossy: ['mossy_rock', 0.25, 3], grass: ['mossy_rock', 0.25, 3], gravel: ['coast_sand_rocks_02', 0.3, 2], sand: ['coast_sand_rocks_02', 0.3, 2],
    sandstone: ['coast_sand_rocks_02', 0.3, 2], dirt: ['coast_sand_rocks_02', 0.3, 2], farmland: ['coast_sand_rocks_02', 0.3, 1], path: ['coast_sand_rocks_02', 0.3, 1],
    wood: ['weathered_planks', 0.5, 0], darkwood: ['weathered_planks', 0.5, 0, null, 0x6a5a4a], cobble: ['cliff_side', 0.18, 3, 'mossy_rock'] /* P2: cobble = the carved skull face */, stonebrick: ['cliff_side', 0.18, 3, 'mossy_rock']   /* P2: stonebrick = the skull mountain's slopes, not a wall */
  };
  // [C] 27/11 P1 (Yes, P1 + P4): its Voxel_* faces are temple walls (StoneBrick = built), mine rock, planks, cobble, a brick roof
  const VOX_BY_WORLD = { island: VOX_LOOK, main: { rock: ['cliff_side', 0.18, 3, 'mossy_rock'], gold: ['cliff_side', 0.18, 3, 'mossy_rock'], stone: ['castle_brick_07', 0.45, 0], cobble: ['cobblestone_floor_04', 0.5, 0], wood: ['weathered_planks', 0.5, 0], misc_brick: ['clay_roof_tiles_02', 0.5, 0], clothred: ['concrete_wall_008', 0.35, 0, null, 0xc8453a], clothwhite: ['concrete_wall_008', 0.35, 0, null, 0xf0ece4] } };   /* arena stands: painted concrete */
  const phTex = {}, phMat = {};
  const phLoad = (id, kind) => {
    const k = id + kind; if (phTex[k]) return phTex[k];
    const t = new THREE.TextureLoader().load(PH + id + (kind === 'n' ? '_nor_gl_1k.jpg' : '_diff_1k.jpg'));
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = kind === 'n' ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 4;
    t.userData.sharedC4 = true;   // [C4] module-level cache: disposeWorld leaves it alone
    return (phTex[k] = t);
  };
  function triplanarMat(id, scale, topId, tint) {
    const key = id + '|' + scale + '|' + topId + '|' + tint; if (phMat[key]) return phMat[key];
    const m = new THREE.MeshStandardMaterial({ color: tint || 0xffffff, roughness: 0.92, metalness: 0 });
    const U = { tA: { value: phLoad(id, 'd') }, nA: { value: phLoad(id, 'n') }, tB: { value: phLoad(topId || id, 'd') }, nB: { value: phLoad(topId || id, 'n') }, sA: { value: scale }, top: { value: topId ? 1 : 0 }, dsat: { value: id === 'cliff_side' ? 0.4 : (id === 'container_side' || (tint && id === 'concrete_wall_008')) ? 1.0 : 0 } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vTpP; varying vec3 vTpN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vec4 tpw = modelMatrix * vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n tpw = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );\n#endif\n vTpP = tpw.xyz; vTpN = normalize( mat3( modelMatrix ) * objectNormal );');
      sh.fragmentShader = 'uniform sampler2D tA, nA, tB, nB; uniform float sA, top, dsat; varying vec3 vTpP; varying vec3 vTpN;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', [
          'vec3 tpn = normalize( vTpN ); vec3 tpw3 = pow( abs( tpn ), vec3( 4.0 ) ); tpw3 /= ( tpw3.x + tpw3.y + tpw3.z );',
          'vec2 tuX = vTpP.zy * sA, tuY = vTpP.xz * sA, tuZ = vTpP.xy * sA;',
          'float tpTop = top * smoothstep( 0.55, 0.85, tpn.y );',
          'vec4 tcol = texture2D( tA, tuX ) * tpw3.x + mix( texture2D( tA, tuY ), texture2D( tB, tuY * 1.3 ), tpTop ) * tpw3.y + texture2D( tA, tuZ ) * tpw3.z;',
          'tcol.rgb = mix( tcol.rgb, vec3( dot( tcol.rgb, vec3( 0.299, 0.587, 0.114 ) ) ), dsat * ( 1.0 - tpTop ) );', 'diffuseColor *= tcol;'].join('\n'))
        .replace('#include <normal_fragment_maps>', [
          'vec3 tnX = texture2D( nA, tuX ).xyz * 2.0 - 1.0, tnY = mix( texture2D( nA, tuY ), texture2D( nB, tuY * 1.3 ), tpTop ).xyz * 2.0 - 1.0, tnZ = texture2D( nA, tuZ ).xyz * 2.0 - 1.0;',
          'tnX = vec3( tnX.xy + tpn.zy, abs( tnX.z ) * tpn.x ); tnY = vec3( tnY.xy + tpn.xz, abs( tnY.z ) * tpn.y ); tnZ = vec3( tnZ.xy + tpn.xy, abs( tnZ.z ) * tpn.z );',
          'vec3 tpWN = normalize( tnX.zyx * tpw3.x + tnY.xzy * tpw3.y + tnZ.xyz * tpw3.z );',
          'normal = normalize( ( viewMatrix * vec4( tpWN, 0.0 ) ).xyz );'].join('\n'));
    };
    m.customProgramCacheKey = () => 'triplanarC';
    m.userData.sharedC4 = true;   // [C4] module-level material cache (shared by every world): disposeWorld leaves it alone
    return (phMat[key] = m);
  }
  // v2: the natural meshes are smoothed TOGETHER (one welded vertex space): smoothed one by one, every seam between two materials
  // (rock | moss | gravel) was an open border, pinned, and the block steps stayed. Only real open borders (to the terrain / sea) and
  // vertices shared with built meshes (bricks, planks: unsmoothed) are pinned.
  async function voxelLook(W, holder) {   // [C4] async: yields between meshes / smoothing passes
    const LOOK = VOX_BY_WORLD[W.id]; if (Q.has('oldvox') || !LOOK) return 0;
    const nat = [], built = [];
    holder.updateMatrixWorld(true);
    holder.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.voxLookC) return;
      const m = /^Voxel_([a-z]+(?:_[a-z]+)?)_faces/i.exec(o.name || (o.parent && o.parent.name) || ''); if (!m) return;
      const L = LOOK[m[1].toLowerCase()]; if (!L) return;
      (L[2] > 0 ? nat : built).push([o, L]);
    });
    const key = new Map(), pos = [], K = weldKey, v3 = new THREE.Vector3();   // [C4] numeric weld key (was a string per vertex)
    const id = (x, y, z) => { const k = K(x, y, z); let v = key.get(k); if (v == null) { v = pos.length / 3; key.set(k, v); pos.push(x, y, z); } return v; };
    const meshTris = [];
    for (const [o] of nat) {   // world space, so meshes under different parents weld
      if (needSlice()) await slice();
      const P = o.geometry.attributes.position, idx = o.geometry.index ? o.geometry.index.array : null, map = new Int32Array(P.count);
      for (let i = 0; i < P.count; i++) { v3.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); map[i] = id(v3.x, v3.y, v3.z); }
      const tri = []; const n = idx ? idx.length : P.count; for (let i = 0; i < n; i++) tri.push(map[idx ? idx[i] : i]); meshTris.push(tri);
    }
    const nv = pos.length / 3; if (!nv) return 0;
    const nb = Array.from({ length: nv }, () => []), edges = new Map(), pin = new Uint8Array(nv);
    for (const tri of meshTris) for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = tri[t + e], b = tri[t + (e + 1) % 3]; if (a === b) continue;
      const ek = a < b ? a * nv + b : b * nv + a, c = edges.get(ek) || 0; edges.set(ek, c + 1); if (!c) { nb[a].push(b); nb[b].push(a); }
    }
    for (const [ek, c] of edges) if (c === 1) { pin[Math.floor(ek / nv)] = 1; pin[ek % nv] = 1; }
    for (const [o] of built) { const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v3.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); const v = key.get(K(v3.x, v3.y, v3.z)); if (v != null) pin[v] = 1; } }
    const p = Float32Array.from(pos), q = new Float32Array(p.length);
    const pass = f => { for (let v = 0; v < nv; v++) { const o = v * 3, L = nb[v]; if (pin[v] || !L.length) { q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2]; continue; } let sx = 0, sy = 0, sz = 0; for (const u of L) { sx += p[u * 3]; sy += p[u * 3 + 1]; sz += p[u * 3 + 2]; } const k = 1 / L.length; q[o] = p[o] + f * (sx * k - p[o]); q[o + 1] = p[o + 1] + f * (sy * k - p[o + 1]); q[o + 2] = p[o + 2] + f * (sz * k - p[o + 2]); } p.set(q); };
    const IT = +(Q.get('voxsmooth') || 8); for (let i = 0; i < IT; i++) { pass(0.6); pass(-0.62); if (needSlice()) await slice(); }
    // per-mesh geometry back in each mesh's local space, smooth normals from the shared surface
    let n = 0;
    const all = new THREE.BufferGeometry(); all.setAttribute('position', new THREE.BufferAttribute(p, 3)); all.setIndex(meshTris.flat()); all.computeVertexNormals();
    const NA = all.attributes.normal, inv = new THREE.Matrix4(), nm = new THREE.Matrix3();
    for (let mi = 0; mi < nat.length; mi++) {
      const [o, L] = nat[mi]; if (needSlice()) await slice();
      try {
        const tri = meshTris[mi], used = new Map(), lp = [], ln = [], li = [];
        inv.copy(o.matrixWorld).invert(); nm.getNormalMatrix(inv);
        for (const v of tri) { let j = used.get(v); if (j == null) { j = lp.length / 3; used.set(v, j);
          const h = Math.sin(p[v * 3] * 12.9898 + p[v * 3 + 1] * 78.233 + p[v * 3 + 2] * 37.719) * 43758.5453, d = pin[v] ? 0 : ((h - Math.floor(h)) - 0.5) * 0.18;
          v3.set(p[v * 3] + NA.getX(v) * d, p[v * 3 + 1] + NA.getY(v) * d, p[v * 3 + 2] + NA.getZ(v) * d).applyMatrix4(inv); lp.push(v3.x, v3.y, v3.z);
          v3.set(NA.getX(v), NA.getY(v), NA.getZ(v)).applyMatrix3(nm).normalize(); ln.push(v3.x, v3.y, v3.z); } li.push(j); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3)); g.setIndex(li);
        g.computeBoundingBox(); g.computeBoundingSphere();
        const old = o.geometry; o.geometry = g; old.dispose();
        o.material = triplanarMat(L[0], L[1], L[3], L[4]); o.userData.voxLookC = true; n++;
      } catch (e) { console.warn('[envmap] voxelLook', o.name, e); }
    }
    for (const [o, L] of built) { o.material = triplanarMat(L[0], L[1], L[3], L[4]); o.userData.voxLookC = true; n++; }
    holder.traverse(o => { if (o.isMesh && /^mountainSmooth/.test(o.name || (o.parent && o.parent.name) || '')) { o.material = triplanarMat('cliff_side', 0.18, 'mossy_rock'); n++; } });   /* the older smoothed peak patch: same rock */
    return n;
  }
  // [C] 27/11 "Yes, P1 + P4": the Part 4 maps (Vietnam campus, Hanoi, Trường Sa) ARE the live voxel world (chunks rebuilt when blocks
  // change), so the photo look is done in the chunk shader: a lookup texture laid out like the block atlas gives, per atlas tile,
  // a photo layer (+ tint for painted walls / containers); the fragment shader projects that photo in world space on the face's
  // axis plane (faces are axis-aligned; normal from screen derivatives). Light (vertex colours) and the P4 colour grade stay.
  // Tiles without a layer (glass, lamps, leaves…) keep the atlas. ?oldvox turns it off.
  const CHUNK_PHOTO = {
    GRASS: { top: ['aerial_grass_rock', null, 0.35], side: ['coast_sand_rocks_02', 0x8f7a60, 0.5] },
    CONCRETE: ['concrete_wall_008', null, 0.3], CONCRETE_STAIN: ['concrete_wall_008', 0xb8b0a4, 0.3], PLASTER: ['concrete_wall_008', 0xf0ece4, 0.3],
    WOOL_YELLOW: ['concrete_wall_008', 0xf2c94c, 0.3], WOOL_WHITE: ['concrete_wall_008', 0xf4f2ee, 0.3], WOOL_RED: ['concrete_wall_008', 0xc8453a, 0.3],
    WOOL_GREEN: ['concrete_wall_008', 0x5f9a58, 0.3], WOOL_BLUE: ['concrete_wall_008', 0x4a74b8, 0.3],
    ROOF_TILE: ['clay_roof_tiles_02', null, 0.5], TERRACOTTA: ['clay_roof_tiles_02', 0xd08060, 0.5], ROOF_SLATE: ['grey_roof_tiles', null, 0.5],
    STONEBRICK: ['castle_brick_07', null, 0.45], BRICK: ['castle_brick_07', 0xc87860, 0.45], STAIRS: ['castle_brick_07', null, 0.45],
    MOSSY_COBBLE: ['cobblestone_floor_04', null, 0.5], COBBLE: ['cobblestone_floor_04', null, 0.5], PATH: ['cobblestone_floor_04', 0xb8a88c, 0.5],
    STONE: ['cliff_side', 0xa8a49c, 0.25], DEEPSTONE: ['cliff_side', 0x8a8a8a, 0.25], SAND: ['coast_sand_rocks_02', null, 0.35], SANDSTONE: ['coast_sand_rocks_02', 0xe0c9a0, 0.35], DIRT: ['coast_sand_rocks_02', 0x9a8064, 0.35],
    PLANKS: ['weathered_planks', null, 0.5], OLD_PLANKS: ['weathered_planks', null, 0.5], LOG: ['bark_brown_02', null, 0.5],
    STEEL_PLATE: ['corrugated_iron_02', null, 0.4], STEEL_WALL: ['corrugated_iron_02', 0xb0b4b8, 0.4], RUST_METAL: ['rusty_metal_02', null, 0.4], MACHINE: ['rusty_metal_02', 0x9aa0a6, 0.4],
    CONTAINER_RED: ['container_side', 0xd05040, 0.33], CONTAINER_BLUE: ['container_side', 0x4a78c8, 0.33], CONTAINER_GREEN: ['container_side', 0x4f9a55, 0.33]
  };
  const CHUNK_PHOTO_WORLDS = new Set(['vietnam', 'hanoi', 'truongsa']);
  let photoArr = null;
  function photoArray() {
    if (photoArr) return photoArr;
    const B = G.B, N = G.TILES_PER_ROW || 16, rows = Math.max(1, Math.round((G.atlasCanvas ? G.atlasCanvas.height : 256) / (G.TILE || 16)));
    const layers = [], layerOf = id => { let i = layers.indexOf(id); if (i < 0) { layers.push(id); i = layers.length - 1; } return i + 1; };
    const lut = new Uint8Array(N * rows * 4), scale = new Float32Array(32).fill(0.5);
    const setTile = (t, spec) => { if (t == null || t < 0) return; const [id, tint, sc] = spec, L = layerOf(id), col = t % N, row = rows - 1 - Math.floor(t / N), o = (row * N + col) * 4, c = new THREE.Color(tint == null ? 0xffffff : tint);
      lut[o] = L; lut[o + 1] = tint == null ? 255 : Math.round(c.r * 254); lut[o + 2] = tint == null ? 255 : Math.round(c.g * 254); lut[o + 3] = tint == null ? 255 : Math.round(c.b * 254); scale[L] = sc || 0.5; };
    for (const name in CHUNK_PHOTO) {
      const id = B[name], d = id != null && G.BLOCKS[id]; if (!d) continue; const spec = CHUNK_PHOTO[name], tx = d.tex;
      if (spec.top) { if (typeof tx === 'number') setTile(tx, spec.top); else { setTile(tx.top, spec.top); setTile(tx.side, spec.side); setTile(tx.bottom, spec.side); } }
      else if (typeof tx === 'number') setTile(tx, spec); else for (const k of ['top', 'side', 'bottom']) setTile(tx[k], spec);
    }
    const lutTex = new THREE.DataTexture(lut, N, rows); lutTex.magFilter = lutTex.minFilter = THREE.NearestFilter; lutTex.generateMipmaps = false; lutTex.needsUpdate = true;
    const S = 512;
    // [C4] C-6: decode each picture before it is drawn, and give the frame back between layers (30 layers x getImageData was one long task)
    photoArr = Promise.all(layers.map(id => new Promise(res => { const im = new Image(); im.onload = () => { if (im.decode && !NOYIELD) im.decode().then(() => res(im), () => res(im)); else res(im); }; im.onerror = () => res(null); im.src = PH + id + '_diff_1k.jpg'; })))
      .then(async ims => {
        const data = new Uint8Array(S * S * 4 * Math.max(1, ims.length)), cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d', { willReadFrequently: true });
        for (let i = 0; i < ims.length; i++) { const im = ims[i]; x.fillStyle = '#808080'; x.fillRect(0, 0, S, S); if (im) x.drawImage(im, 0, 0, S, S); data.set(x.getImageData(0, 0, S, S).data, i * S * S * 4); if (needSlice()) await slice(); }
        const arr = new THREE.DataArrayTexture(data, S, S, Math.max(1, ims.length));
        arr.wrapS = arr.wrapT = THREE.RepeatWrapping; arr.colorSpace = THREE.SRGBColorSpace; arr.minFilter = THREE.LinearMipmapLinearFilter; arr.magFilter = THREE.LinearFilter; arr.generateMipmaps = true; arr.anisotropy = 4; arr.needsUpdate = true;
        arr.userData.sharedC4 = true; lutTex.userData.sharedC4 = true;   // [C4] one picture array for every Part 4 world
        return { arr, lutTex, scale, n: ims.length };
      });
    return photoArr;
  }
  function chunkPhotos(W) {
    if (Q.has('oldvox') || !CHUNK_PHOTO_WORLDS.has(W.id) || !W.matOpaque || W.matOpaque.userData.photoC) return 0;
    const mat = W.matOpaque; mat.userData.photoC = true;
    const pr = photoArray().then(P => {
      const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
      mat.onBeforeCompile = (sh, r) => {
        if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
        sh.uniforms.uPhotos = { value: P.arr }; sh.uniforms.uLut = { value: P.lutTex }; sh.uniforms.uPS = { value: P.scale };
        sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
        sh.fragmentShader = 'precision highp sampler2DArray;\nuniform sampler2DArray uPhotos; uniform sampler2D uLut; uniform float uPS[32]; varying vec3 vWP;\n' + sh.fragmentShader.replace('#include <map_fragment>', [
          '#ifdef USE_MAP',
          ' vec4 sampledDiffuseColor = texture2D( map, vMapUv );',
          ' vec4 cl = texture2D( uLut, vMapUv ); float ly = floor( cl.r * 255.0 + 0.5 );',
          ' if ( ly > 0.5 ) {',
          '  vec3 fn = cross( dFdx( vWP ), dFdy( vWP ) ); vec3 an = abs( fn );',
          '  vec2 puv = ( an.x > an.y && an.x > an.z ) ? vWP.zy : ( an.y > an.z ? vWP.xz : vWP.xy );',
          '  vec3 ph = texture( uPhotos, vec3( puv * uPS[ int( ly ) ], ly - 1.0 ) ).rgb;',
          '  vec3 tn = cl.gba * ( 255.0 / 254.0 );',
          '  if ( cl.g < 0.999 || cl.b < 0.999 || cl.a < 0.999 ) ph = vec3( dot( ph, vec3( 0.299, 0.587, 0.114 ) ) ) * 1.25 * tn;',
          '  sampledDiffuseColor.rgb = ph;',
          ' }',
          ' diffuseColor *= sampledDiffuseColor;',
          '#endif'].join('\n'));
      };
      mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : '') + '|photoC';
      mat.needsUpdate = true;
    }).catch(e => console.warn('[envmap] chunkPhotos', e));
    photoPending.add(pr); pr.then(() => photoPending.delete(pr));   // [C4] G.EnvMap.photoReady() waits for this (the shader variant is final once it is done)
    return 1;
  }
  // [C] 27/11 "Yes, do P3": the Part 3 export draws every block face in ONE mesh (Atlas_Opaque, 127k triangles, P3_BlockAtlas) — mostly
  // houses and the industrial zone (concrete, slate / tile / thatch roofs, rusty metal, planks, logs, bricks, containers) plus some rock (roofs keep their steps: smoothing melted them).
  // Each triangle is classified by the voxel just behind it (same voxel world the scene was exported from), the classes get their own
  // mesh with a Poly Haven photo texture (triplanar), roofs and natural rock are smoothed (stepped roofs become slopes), the rest
  // (water, leaves, glass, books, lamps…) stays in the atlas mesh. Collision unchanged. ?oldvox turns it off.
  const ATLAS_CLASS = {
    rock: [['STONE', 'DEEPSTONE', 'GRAVEL', 'DIRT', 'SAND', 'SANDSTONE', 'GRASS', 'MOSSY_STONE'], 'cliff_side', 0.18, 3, 'mossy_rock'],
    brick: [['STONEBRICK', 'MOSSY_BRICK', 'BRICK', 'STAIRS', 'COBBLE', 'MOSSY_COBBLE'], 'castle_brick_07', 0.45, 0],
    concrete: [['CONCRETE', 'CONCRETE_STAIN', 'PLASTER'], 'concrete_wall_008', 0.3, 0],
    roofTile: [['ROOF_TILE'], 'clay_roof_tiles_02', 0.5, 0], roofSlate: [['ROOF_SLATE'], 'grey_roof_tiles', 0.5, 0], thatch: [['THATCH'], 'thatch_roof_angled', 0.4, 0],   /* roofs NOT smoothed: stepped roofs melted into waves */
    planks: [['OLD_PLANKS', 'DARK_PLANKS', 'STAIRS_WOOD', 'PLANKS', 'FENCE', 'GATE'], 'weathered_planks', 0.5, 0],
    logs: [['OLD_LOG', 'SPRUCE_LOG', 'LOG', 'BIRCH_LOG', 'PALM_LOG'], 'bark_brown_02', 0.5, 0],
    rust: [['RUST_METAL', 'SCRAP', 'PIPE', 'MACHINE'], 'rusty_metal_02', 0.4, 0], steel: [['STEEL_WALL', 'STEEL_PLATE'], 'corrugated_iron_02', 0.4, 0],
    contR: [['CONTAINER_RED'], 'container_side', 0.33, 0, null, 0xd05040], contB: [['CONTAINER_BLUE'], 'container_side', 0.33, 0, null, 0x4a78c8], contG: [['CONTAINER_GREEN'], 'container_side', 0.33, 0, null, 0x4f9a55]
  };
  async function atlasLook(W, holder) {   // [C4] async: yields between triangle batches / classes
    if (Q.has('oldvox') || W.id !== 're4') return 0;
    const B = G.B, cls = {}; for (const k in ATLAS_CLASS) for (const b of ATLAS_CLASS[k][0]) if (B[b] != null) cls[B[b]] = k;
    let mesh = null; holder.traverse(o => { if (!mesh && o.isMesh && /^Atlas_Opaque/.test(o.name || '')) mesh = o; }); if (!mesh) return 0;
    holder.updateMatrixWorld(true);
    const geo = mesh.geometry, P = geo.attributes.position, idx = geo.index ? geo.index.array : null, NT = (idx ? idx.length : P.count) / 3, MW = mesh.matrixWorld;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3(), ctr = new THREE.Vector3();
    const triCls = new Array(NT); const by = {};
    for (let t = 0; t < NT; t++) {
      if ((t & 2047) === 0 && needSlice()) await slice();
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      a.fromBufferAttribute(P, i0).applyMatrix4(MW); b.fromBufferAttribute(P, i1).applyMatrix4(MW); c.fromBufferAttribute(P, i2).applyMatrix4(MW);
      nrm.subVectors(c, b).cross(ctr.subVectors(a, b)).normalize(); ctr.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      let id = W.get(Math.floor(ctr.x - nrm.x * 0.3), Math.floor(ctr.y - nrm.y * 0.3), Math.floor(ctr.z - nrm.z * 0.3));
      if (!id) id = W.get(Math.floor(ctr.x + nrm.x * 0.3), Math.floor(ctr.y + nrm.y * 0.3), Math.floor(ctr.z + nrm.z * 0.3));
      const k = cls[id] || null; triCls[t] = k; if (k) (by[k] || (by[k] = [])).push(t);
    }
    // welded world-space vertex ids (shared by every class, so seams between classes can be pinned)
    const key = new Map(), wpos = [], vid = new Int32Array(P.count), Kf = weldKey;   // [C4] numeric weld key
    for (let i = 0; i < P.count; i++) { if ((i & 4095) === 0 && needSlice()) await slice(); a.fromBufferAttribute(P, i).applyMatrix4(MW); const k = Kf(a.x, a.y, a.z); let v = key.get(k); if (v == null) { v = wpos.length / 3; key.set(k, v); wpos.push(a.x, a.y, a.z); } vid[i] = v; }
    const nv = wpos.length / 3, owner = new Int32Array(nv).fill(-1), multi = new Uint8Array(nv), names = Object.keys(ATLAS_CLASS);
    for (let t = 0; t < NT; t++) { const ci = triCls[t] ? names.indexOf(triCls[t]) : 99; for (let e = 0; e < 3; e++) { const v = vid[idx ? idx[t * 3 + e] : t * 3 + e]; if (owner[v] === -1) owner[v] = ci; else if (owner[v] !== ci) multi[v] = 1; } }
    const p = Float32Array.from(wpos), q = new Float32Array(p.length);
    const toLocal = new THREE.Matrix4().copy(holder.matrixWorld).invert();
    let made = 0;
    for (const k of Object.keys(by)) {
      if (needSlice()) await slice();
      const [, tex, scale, iters, top, tint] = ATLAS_CLASS[k], tris = by[k];
      const flip = MW.determinant() < 0;   /* mirrored export (scene mirrorX): world-space winding is reversed */
      const triV = []; for (const t of tris) for (const e of (flip ? [0, 2, 1] : [0, 1, 2])) triV.push(vid[idx ? idx[t * 3 + e] : t * 3 + e]);
      if (iters > 0) {   // smooth this class: pinned = open border of the class or shared with another class
        const nb = new Map(), edges = new Map();
        for (let t = 0; t < triV.length; t += 3) for (let e = 0; e < 3; e++) { const u = triV[t + e], w = triV[t + (e + 1) % 3]; if (u === w) continue; const ek = u < w ? u * nv + w : w * nv + u, cnt = edges.get(ek) || 0; edges.set(ek, cnt + 1); if (!cnt) { (nb.get(u) || nb.set(u, []).get(u)).push(w); (nb.get(w) || nb.set(w, []).get(w)).push(u); } }
        const pin = new Set(); for (const [ek, cnt] of edges) if (cnt === 1) { pin.add(Math.floor(ek / nv)); pin.add(ek % nv); }
        const verts = [...nb.keys()].filter(v => !pin.has(v) && !multi[v]);
        const pass = f => { for (const v of verts) { const L = nb.get(v); let sx = 0, sy = 0, sz = 0; for (const u of L) { sx += p[u * 3]; sy += p[u * 3 + 1]; sz += p[u * 3 + 2]; } const kk = 1 / L.length, o = v * 3; q[o] = p[o] + f * (sx * kk - p[o]); q[o + 1] = p[o + 1] + f * (sy * kk - p[o + 1]); q[o + 2] = p[o + 2] + f * (sz * kk - p[o + 2]); } for (const v of verts) { const o = v * 3; p[o] = q[o]; p[o + 1] = q[o + 1]; p[o + 2] = q[o + 2]; } };
        for (let i = 0; i < iters * 2; i++) { pass(0.6); pass(-0.62); }
      }
      // class mesh (local to the holder), smooth normals for smoothed classes, flat for built ones
      const used = new Map(), lp = [], li = [];
      for (const v of triV) { let j = used.get(v); if (j == null) { j = lp.length / 3; used.set(v, j); a.set(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]).applyMatrix4(toLocal); lp.push(a.x, a.y, a.z); } li.push(j); }
      let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); g.setIndex(li);
      if (!iters) g = g.toNonIndexed();
      g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, triplanarMat(tex, scale, top, tint)); m.name = 'atlasLook:' + k; m.userData.voxLookC = true; m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow;
      holder.add(m); made++;
    }
    // what stays in the atlas mesh: the unclassified triangles (water, leaves, glass, lamps, books…)
    const keep = []; for (let t = 0; t < NT; t++) if (!triCls[t]) keep.push(t);
    const ng = new THREE.BufferGeometry();
    for (const name in geo.attributes) {
      const A = geo.attributes[name], out = new A.array.constructor(keep.length * 3 * A.itemSize);
      let o = 0; for (const t of keep) for (let e = 0; e < 3; e++) { const i = idx ? idx[t * 3 + e] : t * 3 + e; for (let s = 0; s < A.itemSize; s++) out[o++] = A.array[i * A.itemSize + s]; }
      ng.setAttribute(name, new THREE.BufferAttribute(out, A.itemSize, A.normalized));
    }
    ng.computeBoundingBox(); ng.computeBoundingSphere();
    const old = mesh.geometry; mesh.geometry = ng; old.dispose();
    return { classes: made, moved: NT - keep.length, kept: keep.length };
  }
  // [C] 27/11 user screenshot (Part 2 arrival, "sao vẫn còn các khối cũ"): the exported scene keeps tree instances whose base is
  // under the sea or buried inside solid blocks (P2 dock: 10 Quaternius trees rooted at y 15-20 in the sand under sea level 20, their
  // crowns stood on the boat and the pier, one trunk filled the cutscene camera like a rock pillar). Such instances are hidden.
  function pruneBuriedTrees(W) {
    if (Q.has('keepburied') || !W.envmap) return 0;
    // only "rooted under the sea": the voxel data under the conformed / smoothed model terrain (Part 3) no longer matches what is shown,
    // so "inside solid blocks" flagged 682 good P3 trees; and "fir" alone matched "fire-basket"
    const SL = W.id === 'island' ? G.ISLAND && G.ISLAND.SL : W.id === 're4' ? G.RE4 && G.RE4.SL : null;
    if (SL == null) return 0;
    const TREE = /tree|palm|pine|birch|oak|bush|sapling|(^|[^a-z])fir([^a-z]|$)/i;
    const M = new THREE.Matrix4(), Z = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Vector3(); let n = 0;
    W.envmap.updateMatrixWorld(true);
    W.envmap.traverse(o => {
      if (!o.isInstancedMesh || !TREE.test(o.name)) return;
      let hit = 0;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, M); if (M.elements[0] === 0 && M.elements[5] === 0 && M.elements[10] === 0) continue;
        c.setFromMatrixPosition(M).applyMatrix4(o.matrixWorld);
        if (c.y < SL - 0.3) { o.setMatrixAt(i, Z); hit++; }
      }
      if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); n += hit; }
    });
    return n;
  }
  // [C] 26/11 user "cầu vẫn lỗi, nhìn xuyên được": the exported Part 3 bridges only have the faces that were visible over the old deep
  // gully (deck tops, railings), so with the creek now shallow the decks are see-through from the banks. Every deck block of a bridge
  // (story zones "Cầu gỗ" / "Cầu đá cũ" + their edge planks) gets a solid 1 x 1 block drawn with its own block tile.
  function bridgeBlocks(W, holder) {
    if (W.id !== 're4' || Q.has('nobridgefix') || !G.RE4 || !G.RE4.zones || !G.atlasCanvas) return 0;
    const B = G.B, ids = new Set([B.OLD_PLANKS, B.STONEBRICK, B.MOSSY_BRICK, B.STAIRS, B.STAIRS_WOOD]), cells = new Map();
    for (const z of G.RE4.zones) {
      if (!/^Cầu (gỗ|đá)/.test(z.name)) continue;
      const [x, h, zz] = z.b;
      for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const id = W.get(x + dx, h, zz + dz); if (ids.has(id)) cells.set((x + dx) + ',' + h + ',' + (zz + dz), id); }
    }
    const byTile = new Map();
    for (const [k, id] of cells) { const d = G.BLOCKS[id], t = typeof d.tex === 'number' ? d.tex : d.tex.side; if (!byTile.has(t)) byTile.set(t, []); byTile.get(t).push(k.split(',').map(Number)); }
    const geo = new THREE.BoxGeometry(0.99, 0.97, 0.99), M = new THREE.Matrix4(); let n = 0;   // a hair inside the exported faces: no z-fighting
    for (const [t, list] of byTile) {
      if (!tileTex[t]) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 16; const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
        x.drawImage(G.atlasCanvas, (t % 16) * 16, Math.floor(t / 16) * 16, 16, 16, 0, 0, 16, 16);
        const tx = new THREE.CanvasTexture(cv); tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestMipmapLinearFilter; tx.colorSpace = THREE.SRGBColorSpace; tx.userData.sharedC4 = true; tileTex[t] = tx;
      }
      const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ map: tileTex[t] }), list.length);
      list.forEach(([x, y, z], i) => { M.makeTranslation(x + 0.5, y + 0.49, z + 0.5); im.setMatrixAt(i, M); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = 'bridgeBlocksC'; holder.add(im); n += list.length;
    }
    return n;
  }
  function mergeStatic(mirror) {
    mirror.updateMatrixWorld(true);
    const inv = mirror.matrixWorld.clone().invert(), groups = new Map(), SKIP = /^Voxel_|^Atlas_|Water|Lava|Sea|terrain|draped|tunnel|hole|Gate|door/i;
    mirror.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || !o.geometry.attributes.position || o.geometry.attributes.position.count > 3000 || SKIP.test(o.name || '') || o.children.length) return;
      const k = o.material.uuid + '|' + Object.keys(o.geometry.attributes).sort().join(',');
      if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o);
    });
    let n = 0;
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const out = mergeParts(list.map(o => ({ geometry: o.geometry, material: o.material, matrix: inv.clone().multiply(o.matrixWorld), path: o.name })));
      if (out.length !== 1) continue;
      const m = new THREE.Mesh(out[0].geometry, out[0].material); m.name = 'staticMerged:' + list.length; m.receiveShadow = list[0].receiveShadow; m.castShadow = list[0].castShadow;
      for (const o of list) o.parent.remove(o);
      mirror.add(m); n += list.length;
    }
    return n;
  }
  function mergeParts(parts) {
    if (Q.has('nomerge')) return parts;
    const groups = new Map(), out = [];
    for (const p of parts) {
      const g = p.geometry;
      if (Array.isArray(p.material) || (g.morphAttributes && Object.keys(g.morphAttributes).length) || !g.attributes.position) { out.push(p); continue; }
      const names = Object.keys(g.attributes).sort(), key = p.material.uuid + '|' + names.join(',');
      if (!groups.has(key)) groups.set(key, { material: p.material, names, list: [] });
      groups.get(key).list.push(p);
    }
    for (const G0 of groups.values()) {
      if (G0.list.length === 1) { out.push(G0.list[0]); continue; }
      let nv = 0, ni = 0; for (const p of G0.list) { const g = p.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const geo = new THREE.BufferGeometry(), arrays = {}, sizes = {};
      for (const n of G0.names) { const a = G0.list[0].geometry.attributes[n]; sizes[n] = a.itemSize; arrays[n] = new Float32Array(nv * a.itemSize); }
      const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), v = new THREE.Vector3(), nm = new THREE.Matrix3();
      let vo = 0, io = 0;
      for (const p of G0.list) {
        const g = p.geometry, cnt = g.attributes.position.count; nm.getNormalMatrix(p.matrix);
        for (const n of G0.names) {
          const a = g.attributes[n], sz = sizes[n], dst = arrays[n], comp = ['getX', 'getY', 'getZ', 'getW'];
          for (let i = 0; i < cnt; i++) {
            if (n === 'position') { v.fromBufferAttribute(a, i).applyMatrix4(p.matrix); dst[(vo + i) * 3] = v.x; dst[(vo + i) * 3 + 1] = v.y; dst[(vo + i) * 3 + 2] = v.z; }
            else if (n === 'normal') { v.fromBufferAttribute(a, i).applyMatrix3(nm).normalize(); dst[(vo + i) * 3] = v.x; dst[(vo + i) * 3 + 1] = v.y; dst[(vo + i) * 3 + 2] = v.z; }
            else for (let c = 0; c < sz; c++) dst[(vo + i) * sz + c] = a[comp[c]](i);
          }
        }
        // a mirrored node matrix flips the winding: swap two corners so the faces keep facing out
        const flip = p.matrix.determinant() < 0;
        if (g.index) for (let i = 0; i < g.index.count; i += 3) { const a0 = g.index.getX(i), a1 = g.index.getX(i + 1), a2 = g.index.getX(i + 2); index[io++] = vo + a0; index[io++] = vo + (flip ? a2 : a1); index[io++] = vo + (flip ? a1 : a2); }
        else for (let i = 0; i < cnt; i += 3) { index[io++] = vo + i; index[io++] = vo + i + (flip ? 2 : 1); index[io++] = vo + i + (flip ? 1 : 2); }
        vo += cnt;
      }
      for (const n of G0.names) { const a0 = G0.list[0].geometry.attributes[n]; geo.setAttribute(n, new THREE.BufferAttribute(arrays[n], sizes[n], n === 'color' ? false : a0.normalized && false)); }
      geo.setIndex(new THREE.BufferAttribute(index, 1)); geo.computeBoundingSphere(); geo.computeBoundingBox();
      out.push({ geometry: geo, material: G0.material, matrix: new THREE.Matrix4(), path: 'merged:' + G0.list.length });
    }
    return out;
  }
  // G.parseGLB (glb.js, owned by AI-A) leaves textures on three's default clamp wrap and ignores KHR_texture_transform. The map GLBs need both:
  // - glTF's default wrap is REPEAT; Unity's plank/sand/grass faces use UVs far outside 0..1 (clamped, the whole face took the dark edge pixel);
  // - the Part 3 voxel props pick one tile of the 256 px block atlas with KHR_texture_transform (ignored, the whole atlas showed as confetti).
  // So read the GLB's own JSON here and correct the materials that came out of G.parseGLB, matched by material name.
  const WRAP = { 33071: THREE.ClampToEdgeWrapping, 33648: THREE.MirroredRepeatWrapping, 10497: THREE.RepeatWrapping };
  const whenImage = (tex, cb, n = 0) => { if (tex.image) cb(); else if (n < 300) setTimeout(() => whenImage(tex, cb, n + 1), 100); };
  const fixStats = { wrap: 0, tile: 0, metal: 0 };
  const uvSpan = o => { const uv = o.geometry && o.geometry.attributes.uv; if (!uv) return 0; let mn = 1e9, mx = -1e9; const a = uv.array; for (let i = 0; i < a.length; i++) { if (a[i] < mn) mn = a[i]; if (a[i] > mx) mx = a[i]; } return mx - mn; };
  function fixMaterials(buf, scene, J0) {   // [C4] C-9: J0 = parsed.json from G.parseGLB (the GLB JSON was parsed again here, and a third time in fillMissingMaterials)
    let J = J0; if (!J) try { const dv = new DataView(buf); J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, dv.getUint32(12, true)))); } catch (e) { return; }
    const byName = new Map(); for (const m of J.materials || []) if (!byName.has(m.name || '')) byName.set(m.name || '', m);
    const done = new Set();
    scene.traverse(o => {
      if (!o.isMesh) return;
      const arr = Array.isArray(o.material) ? o.material : [o.material];
      // COLOR_0 is read into geometry.color by glb.js, but the material never turns vertexColors on: Isan_twin_house came out all white
      if (o.geometry && o.geometry.attributes.color) for (const mt of arr) if (!mt.vertexColors) { mt.vertexColors = true; mt.needsUpdate = true; fixStats.vcol = (fixStats.vcol || 0) + 1; }
      arr.forEach((mt, k) => {
        if (done.has(mt)) return; done.add(mt);
        const jm = byName.get(mt.name || ''); if (!jm) return;
        const bt = (jm.pbrMetallicRoughness || {}).baseColorTexture;
        if (bt && mt.map) {
          const t = J.textures[bt.index], s = (J.samplers || [])[t.sampler] || {};
          const ws = WRAP[s.wrapS != null ? s.wrapS : 10497], wt = WRAP[s.wrapT != null ? s.wrapT : 10497];
          const tr = bt.extensions && bt.extensions.KHR_texture_transform;
          if (tr) {      // own copy of the shared atlas texture with this material's tile
            const src = mt.map, apply = () => {
              const c = src.clone(); c.offset.fromArray(tr.offset || [0, 0]); c.repeat.fromArray(tr.scale || [1, 1]); c.rotation = tr.rotation || 0;
              c.wrapS = ws; c.wrapT = wt; c.needsUpdate = true; mt.map = c; mt.needsUpdate = true;
            };
            if (Q.has('oldtile')) whenImage(src, apply);
            else {   // [C4] C-5: the tile is applied while the model is parsed (the clone shares the picture's Source, so the image still arrives by itself); only the upload waits for the picture
              const c = src.clone(); c.offset.fromArray(tr.offset || [0, 0]); c.repeat.fromArray(tr.scale || [1, 1]); c.rotation = tr.rotation || 0; c.wrapS = ws; c.wrapT = wt;
              mt.map = c; mt.needsUpdate = true; if (src.image) c.needsUpdate = true; else whenImage(src, () => { c.needsUpdate = true; });
            }
            fixStats.tile++;
          } else if (ws === THREE.ClampToEdgeWrapping && uvSpan(o) > 2) {
            // Unity imported the tileable 64 px road textures (Road_Cobble/Dirt/Gravel_Atlas) as Clamp although the voxel faces use world-metre
            // UVs (-45..46): every face smeared into one grey colour, in Unity as well. A clamped texture under such UVs can only be meant to tile.
            mt.map.wrapS = mt.map.wrapT = THREE.RepeatWrapping; if (mt.map.image) mt.map.needsUpdate = true; fixStats.wrap++;
          } else if (mt.map.wrapS !== ws || mt.map.wrapT !== wt) {
            mt.map.wrapS = ws; mt.map.wrapT = wt; if (mt.map.image) mt.map.needsUpdate = true; fixStats.wrap++;
          }
        }
        // a missing metallicFactor means 1 (glb.js caps it at 0.55); with no environment map that only darkens wood/cloth/grass props
        if (!mt.metalnessMap && mt.metalness > 0.3 && !/metal|gold|steel|iron|chrome|silver|gun|blade/i.test(mt.name)) { mt.metalness = 0; fixStats.metal++; }
      });
    });
  }
  // any GLB by path (model layers): materials fixed like the map assets, plus the model's local box (all parts)
  function loadFile(file, wid) {
    const ck = 'file:' + file; useCache('a|' + ck, wid);   // [C4] C-4
    if (!assetCache.has(ck)) assetCache.set(ck, fetchBuf(file).then(b => {
      const P = G.parseGLB(b, 'file:' + file), sc = P.scene; fixMaterials(b, sc, P.json);
      const meshes = meshesOf(sc), box = new THREE.Box3();
      for (const p of meshes) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox.clone().applyMatrix4(p.matrix)); }
      return { meshes, box };
    }));
    return assetCache.get(ck);
  }
  // Primitives exported WITHOUT a material (Unity foliage shaders glTFast could not export: the P3 pine/fir sapling needles) render as
  // plain white "cobwebs". If the asset has exactly one textured material, those primitives use it (it is the foliage atlas).
  function fillMissingMaterials(buf, scene, J0) {
    let J = J0; if (!J) try { const dv = new DataView(buf); J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, dv.getUint32(12, true)))); } catch (e) { return 0; }
    const tex = (J.materials || []).filter(m => (m.pbrMetallicRoughness || {}).baseColorTexture);
    const missing = (J.meshes || []).some(me => me.primitives.some(p => p.material == null));
    if (!missing || tex.length !== 1) return 0;
    let shared = null; scene.traverse(o => { if (o.isMesh && !shared) for (const m of [].concat(o.material)) if (m.name === tex[0].name) shared = m; });
    if (!shared) return 0;
    let n = 0; scene.traverse(o => { if (!o.isMesh) return; const ms = [].concat(o.material); ms.forEach((m, i) => { if (!m.name && !m.map) { if (Array.isArray(o.material)) o.material[i] = shared; else o.material = shared; n++; } }); });
    return n;
  }
  // [C] 26/11 far-tree LOD: maps/assets/lod/<key>.glb = the same tree decimated to ~1/5 (pipeline_C/decimate_glb.py). Its parts reuse the
  // full model's materials (same names), so no second copy of the textures. ?nolod turns it off.
  const _sz = new THREE.Vector3();
  const LOD_KEYS = new Set(['Imported_Part3_Trees_Tree_A_static_glb', 'Imported_Part3_Trees_Tree_B_static_glb', 'EnvPilot_P3_Trees_fir_sapling_P3_prefab',
    'EnvPilot_P3_Trees_pine_sapling_small_P3_prefab', 'Imported_Part1_StartingVillage_Tree_Tree_A_static_glb', 'Imported_Part1_StartingVillage_Tree_Tree_B_static_glb']);
  const lodCache = new Map();
  function loadLod(key, near, wid) {
    useCache('l|' + key, wid);   // [C4] C-4
    if (!lodCache.has(key)) lodCache.set(key, fetchBuf(ROOT + 'assets/lod/' + key + '.glb').then(b => {
      const P = G.parseGLB(b, 'map:lod:' + key), sc = P.scene; fixMaterials(b, sc, P.json); fillMissingMaterials(b, sc, P.json);
      const byName = new Map(); for (const p of near.meshes) for (const m of [].concat(p.material)) byName.set(m.name, m);
      const parts = meshesOf(sc).map(p => ({ geometry: p.geometry, matrix: p.matrix, path: p.path, material: Array.isArray(p.material) ? p.material.map(m => byName.get(m.name) || m) : (byName.get(p.material.name) || p.material) }));
      return mergeParts(parts);
    }));
    return lodCache.get(key);
  }
  function loadAsset(key, wid) {
    useCache('a|' + key, wid);   // [C4] C-4
    if (!assetCache.has(key)) assetCache.set(key, fetchBuf(ROOT + 'assets/' + key + '.glb').then(b => {
      const P = G.parseGLB(b, 'map:' + key), sc = P.scene; fixMaterials(b, sc, P.json); fillMissingMaterials(b, sc, P.json);
      // Kenney wheat: the stalk material is an untextured pure-white "_defaultMat" in the source GLB itself (white tufts all over the
      // fields of Parts 1-3, 637 instances): give it ripe-wheat gold
      if (/wheat/i.test(key)) sc.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.name === '_defaultMat' && !m.map) { m.color.set(0xd6b558); m.roughness = 0.9; } });
      return { meshes: meshesOf(sc) };
    }));
    return assetCache.get(key);
  }

  // ------------------------------------------------------------------ terrain with up to 12 splat layers
  function terrainMaterial(T, sceneDir, texLoader) {
    const n = T.layers.length, uni = { uSize: { value: new THREE.Vector2(T.size[0], T.size[2]) }, uOrigin: { value: new THREE.Vector2(T.pos[0], T.pos[2]) } };
    const tile = [], tint = [];
    for (let i = 0; i < 12; i++) { tile.push(new THREE.Vector2(1, 1)); tint.push(new THREE.Vector3(1, 1, 1)); }
    T.layers.forEach((L, i) => {
      tile[i].set(L.tile[0], L.tile[1]); tint[i].set(L.tint[0], L.tint[1], L.tint[2]);
      // [C] 26/11: the three 64 px pixel-art road layers (Minecraft-like tiles next to the photo forest floor, user: "lỗi đất") are
      // replaced by 1024 px textures made by pipeline_C/make_road_tex.py (cobble / gravel / Ground054 dirt). ?oldroadtex keeps them.
      // [C] 26/11 the Part 1 / Part 2 exports only had two pictures (forest floor, furrows), so many layers wore the wrong one (arena sand
      // and paths as furrows, stone brick / mountain / canyon rock as dead leaves; user: "lỗi đất khu đấu trường"). Layers are re-dressed
      // by their NAME: [regex, texture under maps/, tile metres, tint]. ?oldlayers keeps the export.
      const BYNAME = Q.has('oldlayers') ? null : [
        [/ArenaSand|_Sand$|Sandstone/i, 'p4/truongsa/tex/Ground054/Ground054_1K-JPG_Color.jpg', 5, [1, 0.97, 0.9]],
        [/Path|Trail/i, 'tex/c/P3_Road_Dirt_C.jpg', 6, [1, 1, 1]],
        [/StoneBrick/i, 'tex/c/P3_Road_Cobble_C.jpg', 3.2, [1, 1, 1]],
        [/Gravel/i, 'tex/c/P3_Road_Gravel_C.jpg', 3, [1, 1, 1]],
        [/Mountain|CanyonRock|_Rock$/i, 'tex/Imported_Part3_Textures_Rocks_Diffuse.png', 5, [0.85, 0.83, 0.8]],
        [/Water_bed|Seafloor/i, 'tex/Imported_Part3_Textures_Road_Seafloor_Dark.png', 4, [0.8, 0.82, 0.8]]
      ];
      const BN = BYNAME && BYNAME.find(r => r[0].test(L.name || ''));
      if (BN) { tile[i].set(BN[2], BN[2]); tint[i].set(...BN[3]); const t = texC(ROOT + BN[1], { aniso: 4 }); uni['uL' + i] = { value: t }; return; }   // [C4] shared texture
      const RT = !Q.has('oldroadtex') && L.tex && { Imported_Part3_Textures_Road_Road_Cobble_Atlas: ['c/P3_Road_Cobble_C.jpg', 3.2], Imported_Part3_Textures_Road_Road_Gravel_Atlas: ['c/P3_Road_Gravel_C.jpg', 3], Imported_Part3_Textures_Road_Road_Dirt_Atlas: ['c/P3_Road_Dirt_C.jpg', 6] }[L.tex.replace(/\.png$/, '')];
      if (RT) { tile[i].set(RT[1], RT[1]); tint[i].set(1, 1, 1); }
      const t = L.tex ? texC(ROOT + 'tex/' + (RT ? RT[0] : L.tex), { aniso: 4 }) : null;   // [C4] shared texture (was one load per layer)
      uni['uL' + i] = { value: t };
    });
    for (let p = 0; p < T.splats; p++) { const s = texLoader.load(sceneDir + 'terrain' + T._i + '_splat' + p + '.png'); s.colorSpace = THREE.NoColorSpace; s.generateMipmaps = false; s.minFilter = s.magFilter = THREE.LinearFilter; uni['uS' + p] = { value: s }; }
    uni.uTile = { value: tile }; uni.uTint = { value: tint };
    const rock = texC(ROOT + 'tex/Imported_Part3_Textures_Rocks_Diffuse.png', { aniso: 4 }); uni.uRock = { value: rock };   // [C4] shared texture
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    m.userData.c4uni = uni;   // [C4] G.WorldMem.disposeWorld frees the layer / splat textures held only by these uniforms
    // [C4] C-7: the shader text depends on the layer count, splat count, which layers have a picture and the blend mode; without a key every
    // terrain shared the first compiled variant (three's default key is the onBeforeCompile source). ?noprogkey = old.
    if (!Q.has('noprogkey')) { const pk = 'terrainC:' + n + ':' + T.splats + ':' + (Q.has('softblend') ? 's' : 'h') + ':' + T.layers.map(L => L.tex ? 1 : 0).join(''); m.customProgramCacheKey = () => pk; }
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ; varying vec3 vWP; varying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWXZ = vWP.xz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
      let decl = 'varying vec2 vWXZ; varying vec3 vWP; varying vec3 vWN;\nuniform vec2 uSize, uOrigin;\nuniform vec2 uTile[12];\nuniform vec3 uTint[12];\n';
      for (let i = 0; i < n; i++) decl += 'uniform sampler2D uL' + i + ';\n';
      for (let p = 0; p < T.splats; p++) decl += 'uniform sampler2D uS' + p + ';\n';
      let body = 'vec2 sUv = (vWXZ - uOrigin) / uSize;\nvec3 tcol = vec3(0.0); float tw = 0.0;\n';
      for (let p = 0; p < T.splats; p++) body += 'vec4 s' + p + ' = texture2D(uS' + p + ', sUv);\n';
      // [C] 26/11 height blend: where two layers meet, the brighter texel (stone tops, leaves) wins instead of a 1 m wide smeared mix
      // (the 1 m splat map made blurry blotches of leaves over the road). ?softblend = the old linear mix.
      const HB = !Q.has('softblend');
      if (HB) body += 'float hm = 0.0;\n';
      for (let i = 0; i < n; i++) {
        const w = 's' + (i >> 2) + '.' + 'rgba'[i & 3];
        const col = T.layers[i].tex ? 'texture2D(uL' + i + ', vWXZ / uTile[' + i + ']).rgb * uTint[' + i + ']' : 'vec3(0.5) * uTint[' + i + ']';
        if (HB) body += 'vec3 c' + i + ' = ' + col + '; float h' + i + ' = ' + w + ' > 0.01 ? ' + w + ' + dot(c' + i + ', vec3(0.3, 0.5, 0.2)) * 0.22 : -1.0; hm = max(hm, h' + i + ');\n';
        else body += 'tcol += ' + w + ' * ' + col + ';\ntw += ' + w + ';\n';
      }
      if (HB) for (let i = 0; i < n; i++) body += '{ float b = max(h' + i + ' - hm + 0.2, 0.0); tcol += b * c' + i + '; tw += b; }\n';
      // steep faces (voxel cliffs, the mountain ring): a rock layer projected from the side, so the texture is not stretched
      // texels the Unity scene left unpainted (all layer weights 0, e.g. around the Part 3 docks) fall back to the first layer, not black
      if (T.layers[0] && T.layers[0].tex) body += 'if (tw < 0.05) { tcol += texture2D(uL0, vWXZ / uTile[0]).rgb * uTint[0]; tw += 1.0; }\n';
      // one rock texture for every map (Part 1 has no real rock layer: its "Mountain" layer is forest soil)
      body += 'vec3 an = abs(normalize(vWN)); float steep = smoothstep(0.6, 0.35, an.y);\n';
      body += 'vec3 side = (texture2D(uRock, vWP.zy / 5.0).rgb * an.x + texture2D(uRock, vWP.xy / 5.0).rgb * an.z) / max(an.x + an.z, 0.001) * vec3(0.85, 0.82, 0.78);\n';
      body += 'tcol = mix(tcol / max(tw, 0.001), side, steep); tw = 1.0;\n';
      decl += 'uniform sampler2D uRock;\n';
      body += 'diffuseColor.rgb *= tcol / max(tw, 0.001);\n';
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + decl).replace('#include <map_fragment>', '#include <map_fragment>\n' + body);
    };
    return m;
  }
  // Ground height of a voxel column = top of its highest natural-ground block.
  // Natural ground blocks (ids from G.BLOCKS): grass, dirt, stone, cobble, sand, ore, mountain stone, bedrock, terracotta, tilled/wet soil,
  // dirt path, gravel, mossy stone, deep stone, sandstone, forest soil, mud. Anything else (planks, brick, wool, logs, metal...) is a building,
  // a wall or a tree, already replaced by real models: the scan goes THROUGH those blocks down to the ground under them.
  const GROUND = new Set([1, 2, 3, 4, 8, 10, 11, 12, 29, 20, 21, 43, 44, 47, 51, 56, 89, 90]);
  // footprints of voxel houses replaced by models (villageHouses): their walls/roof are not ground, so the shown terrain stays flat
  // there (the Part 2 sandstone house counted as natural "sandstone" ground and the terrain was pulled up into a house-shaped mound)
  function houseZoneTop(W, x, z) {
    if (W._terrZones === undefined || (W._terrZones && !W._terrZones.length)) W._terrZones = Q.has('nohousepads') ? null : terrainZones(W);   // lazy: zones exist once the world is generated
    const Z = W._terrZones; if (!Z) return null;
    for (const b of Z) if (x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5]) return b[1] + 1;
    return null;
  }
  function voxelTop(W, x, z) {
    if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ) return null;
    const cap = houseZoneTop(W, x, z);
    for (let y = cap != null ? cap : W.WY - 1; y >= 0; y--) {
      const id = W.get(x, y, z); if (!GROUND.has(id)) continue;
      // terracotta carrying a building block (e.g. the wool-topped stall legs in the Part 1 village) is a structure, not ground: skip the stack
      if (id === 29) { const up = W.get(x, y + 1, z); if (up && !GROUND.has(up)) { while (y > 0 && W.get(x, y - 1, z) === 29) y--; continue; } }
      // paving laid on the ground (one opaque cube course, air above, part of a wide flat floor: stonebrick plazas, the A4 arena
      // approach) is the floor the player walks on; without it the shown ground sat 1 m under the floor and the A4->A3 tunnel
      // mouth became a 1 m step nobody can climb (26/11)
      if (isPaving(W, x, y + 1, z)) return y + 2;
      return y + 1;
    }
    return null;
  }
  const pavingCell = (W, x, y, z) => {
    if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ) return false;
    const id = W.get(x, y, z), d = G.BLOCKS && G.BLOCKS[id];
    return !!(id && !GROUND.has(id) && d && d.render === 'cube' && d.opaque && d.solid && !W.get(x, y + 1, z) && GROUND.has(W.get(x, y - 1, z)));
  };
  function isPaving(W, x, y, z) {
    if (!pavingCell(W, x, y, z)) return false;
    let n = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, nz = z + dz; if (pavingCell(W, nx, y, nz) || (GROUND.has(W.get(nx, y, nz)) && !W.get(nx, y + 1, nz))) n++; }
    return n >= 3;
  }
  // Rebuild the height grid at twice the resolution and snap it onto the voxel ground the player walks on: a vertex at a column centre takes
  // that column's top, a vertex on a column edge/corner the mean of the columns touching it. Without the extra vertices a 1-unit grid can't
  // follow a vertical voxel step (measured: up to 6 m off at cliff edges). Returns a new terrain descriptor (res, heights, holes).
  // voxel tops of the whole world, cached, with narrow pits filled: a well shaft or a 1-3 column hole pulled the shown terrain down
  // into a crater (Part 2 plaza well, user report 26/11). A cell more than 1.5 below the median of its 5x5 neighbourhood, where at
  // most 6 of those 25 cells are that low, takes the median. ?nopitfill
  function topGrid(W) {
    if (W._topF) return W._topF;
    const X = W.WX, Z = W.WZ, t = new Float32Array(X * Z).fill(NaN);
    for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) { const v = voxelTop(W, x, z); if (v != null) t[z * X + x] = v; }
    const f = t.slice();
    if (!Q.has('nopitfill')) for (let z = 2; z < Z - 2; z++) for (let x = 2; x < X - 2; x++) {
      const v = t[z * X + x]; if (isNaN(v)) continue;
      const nb = []; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const u = t[(z + dz) * X + x + dx]; if (!isNaN(u)) nb.push(u); }
      if (nb.length < 12) continue; nb.sort((a, b) => a - b); const med = nb[nb.length >> 1];
      if (v < med - 1.5 && nb.filter(u => u < med - 1.5).length <= 6) f[z * X + x] = med;
    }
    return (W._topF = f);
  }
  const topAt = (W, x, z) => { if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ) return null; const v = topGrid(W)[z * W.WX + x]; return isNaN(v) ? null : v; };
  async function refineToVoxels(W, T, h, holes, yOff) {   // [C4] async: one slice check per row
    const R = T.res, R2 = (R - 1) * 2 + 1, h2 = new Float32Array(R2 * R2), sx = T.size[0] / (R2 - 1), sz = T.size[2] / (R2 - 1);
    const T2 = Object.assign({}, T, { res: R2 });
    for (let j = 0; j < R2; j++) for (let i = 0; i < R2; i++) {
      if (i === 0 && needSlice()) await slice();
      const wx = T.pos[0] + i * sx, wz = T.pos[2] + j * sz;
      const xs = Math.abs(wx - Math.round(wx)) < 1e-3 ? [Math.round(wx) - 1, Math.round(wx)] : [Math.floor(wx)];
      const zs = Math.abs(wz - Math.round(wz)) < 1e-3 ? [Math.round(wz) - 1, Math.round(wz)] : [Math.floor(wz)];
      let sum = 0, n = 0;
      if (W) for (const cx of xs) for (const cz of zs) { const t = topAt(W, cx, cz); if (t != null) { sum += t; n++; } }
      h2[j * R2 + i] = n ? sum / n - yOff : bilinear(T, h, wx, wz);
    }
    let holes2 = null;
    if (holes) { holes2 = new Uint8Array((R2 - 1) * (R2 - 1)); for (let j = 0; j < R2 - 1; j++) for (let i = 0; i < R2 - 1; i++) holes2[j * (R2 - 1) + i] = holes[(j >> 1) * (R - 1) + (i >> 1)]; }
    // [C] 26/11 Part 3: the export cut terrain holes along the old deep creek / river gully (its bed was drawn by voxel faces down
    // there). The creek is shallow now (re4island.js maxDepth), so the terrain stays closed over water columns above sea level and
    // shows the new bed under creekWater().
    if (holes2 && W && W.id === 're4' && !Q.has('deepcreek')) for (let j = 0; j < R2 - 1; j++) for (let i = 0; i < R2 - 1; i++) {
      if (i === 0 && needSlice()) await slice();
      const k = j * (R2 - 1) + i; if (holes2[k]) continue;
      const cx = Math.floor(T.pos[0] + (i + 0.5) * sx), cz = Math.floor(T.pos[2] + (j + 0.5) * sz);
      let y = W.WY - 1; while (y > 0 && !W.get(cx, y, cz)) y--;
      if (y > 21 && W.get(cx, y, cz) === G.B.WATER) holes2[k] = 1;
    }
    return { T2, h2, holes2 };
  }
  function bilinear(T, f, x, z) {
    const R = T.res, u = (x - T.pos[0]) / T.size[0] * (R - 1), v = (z - T.pos[2]) / T.size[2] * (R - 1);
    if (u < 0 || v < 0 || u > R - 1 || v > R - 1) return null;
    const i = Math.min(R - 2, Math.floor(u)), j = Math.min(R - 2, Math.floor(v)), a = u - i, b = v - j;
    return (f[j * R + i] * (1 - a) + f[j * R + i + 1] * a) * (1 - b) + (f[(j + 1) * R + i] * (1 - a) + f[(j + 1) * R + i + 1] * a) * b;
  }
  function buildTerrain(T, h, holes, yOff, sceneDir, texLoader) {
    const R = T.res, pos = new Float32Array(R * R * 3);
    for (let z = 0; z < R; z++) for (let x = 0; x < R; x++) {
      const k = (z * R + x) * 3;
      pos[k] = T.pos[0] + x / (R - 1) * T.size[0]; pos[k + 1] = h[z * R + x] + yOff; pos[k + 2] = T.pos[2] + z / (R - 1) * T.size[2];
    }
    const idx = [];
    for (let z = 0; z < R - 1; z++) for (let x = 0; x < R - 1; x++) {
      if (holes && holes[z * (R - 1) + x] === 0) continue;
      const a = z * R + x, b = a + 1, c = a + R, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // [C] 27/11 P3 forest lag: the refined terrain is 505k triangles. A second index buffer uses every other vertex (4x fewer
    // triangles); cullFar switches to it at graphics level >= 1 (Settings med / low, or a struggling GPU). A coarse cell is kept when
    // at most one of its four fine cells is a hole.
    if (R > 64) {
      const lo = [];
      for (let z = 0; z + 2 < R; z += 2) for (let x = 0; x + 2 < R; x += 2) {
        if (holes) { let hcount = 0; for (const [dz, dx] of [[0, 0], [0, 1], [1, 0], [1, 1]]) if (holes[(z + dz) * (R - 1) + x + dx] === 0) hcount++; if (hcount > 1) continue; }
        const a = z * R + x, b = a + 2, c = a + 2 * R, d = c + 2;
        lo.push(a, c, b, b, c, d);
      }
      g.userData.idxHi = g.index; g.userData.idxLo = new THREE.BufferAttribute(R * R > 65535 ? new Uint32Array(lo) : new Uint16Array(lo), 1);
    }
    const mesh = new THREE.Mesh(g, terrainMaterial(T, sceneDir, texLoader));
    mesh.name = 'terrain'; mesh.receiveShadow = true; mesh.userData.grid = { T, h, yOff, holes };
    return mesh;
  }

  // Re-mesh every static road/trail mesh (name Road_* / Trail_*, not tunnels or bridges) in root space, draped 4 cm above heightFn.
  async function drapeRoads(mirror, root, heightFn) {   // [C4] async: slice checks per road / every 64 triangles
    root.updateMatrixWorld(true);
    const list = []; mirror.traverse(o => { if (o.isMesh && /^(Road|Trail)/i.test(o.name) && !/Tunnel|Bridge/i.test(o.name)) list.push(o); });
    const STEP = 0.6, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
    let n = 0;
    for (const o of list) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g.attributes.position, UV = g.attributes.uv;
      const ua = new THREE.Vector2(), ub = new THREE.Vector2(), uc = new THREE.Vector2();
      const pos = [], uv = [];
      for (let t = 0; t < P.count; t += 3) {
        if ((t % 192) === 0 && needSlice()) await slice();
        a.fromBufferAttribute(P, t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, t + 2).applyMatrix4(o.matrixWorld);
        if (UV) { ua.fromBufferAttribute(UV, t); ub.fromBufferAttribute(UV, t + 1); uc.fromBufferAttribute(UV, t + 2); }
        const k = Math.min(160, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / STEP)));
        const vert = (i, j) => {   // barycentric grid point (i, j) of k
          const wb = i / k, wc = j / k, wa = 1 - wb - wc;
          p.set(a.x * wa + b.x * wb + c.x * wc, a.y * wa + b.y * wb + c.y * wc, a.z * wa + b.z * wb + c.z * wc);
          const h = heightFn(p.x, p.z); return [p.x, h == null ? p.y : h + 0.04, p.z, ua.x * wa + ub.x * wb + uc.x * wc, ua.y * wa + ub.y * wb + uc.y * wc];
        };
        const push = (q, r, s) => {   // keep every small triangle facing up
          const ux = r[0] - q[0], uz = r[2] - q[2], vx = s[0] - q[0], vz = s[2] - q[2];
          const up = (uz * vx - ux * vz) > 0; const tri = up ? [q, r, s] : [q, s, r];
          for (const v of tri) { pos.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); }
        };
        for (let i = 0; i < k; i++) for (let j = 0; j < k - i; j++) {
          push(vert(i, j), vert(i + 1, j), vert(i, j + 1));
          if (j < k - i - 1) push(vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1));
        }
      }
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (UV) ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      ng.computeVertexNormals(); ng.computeBoundingSphere();
      const mats = [].concat(o.material); for (const m of mats) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
      const mesh = new THREE.Mesh(ng, o.material); mesh.name = o.name + ':draped'; mesh.receiveShadow = true;
      o.parent.remove(o); root.add(mesh); n++;
    }
    return n;
  }

  // ------------------------------------------------------------------ collision for the real models
  // The game collides on 1 m voxel cells (G.bodyFree in navigation.js); model houses had no voxels, so the player walked through them.
  // Each solid-looking asset is voxelised ONCE in its own space at ~25 cm (walls, posts, steep roofs: triangles whose normal is not near
  // vertical; floors and flat roofs are left out so the player still walks on the voxel ground). G.bodyFree is wrapped: after the voxel test,
  // the body cylinder is sampled from 0.35 m above the feet to the head and tested against the cells of nearby instances. ?nocollide turns it off.
  const COL_SKIP = /Wooden_gate|Grass|Flower|Fern|Plant|Bush|Mushroom|crops|Leaves|Petal|Clover|Sapling|Water|Particle|Smoke|Fire_|Rug|Carpet|Road/i;
  const COL_RES = 0.15, COL_FOOT = 0.35, CELL = 8;
  const TREE_COL = /tree|palm|pine|birch|oak|spruce|(^|[^a-z])fir([^a-z]|$)|trunk|dead_?tree/i;   /* [C] trees: trunk-only collider */
  // node names of door leaves in the house models (Isan A/B, Sundanese; Isan twin house names its four leaves dA0/dA1/dB0/dB1; the fisherman's hut door is the unnamed Cube005)
  const DOOR = /(^|[\/_ .-])(door|pintu|gate_leaf)|twin_house_glb\/.*\/d[AB]\d_\d+\/|FishermansHut_Hawsky_glb\/.*\/Cube005\//i;
  const BUILDING = /Houses|_Hut|house|bahay|Building|Church|Chapel|Hall|Shop|Barn|Cabin|Shack|Temple|Tower|Castle|Fort/i;
  const colCache = new Map();   // asset key -> {res, set, box} (local space)
  // Voxelised in an UP-ALIGNED copy of the asset space (R turns the asset's own up axis, often +Z, onto +Y), so 'flat' and floor heights
  // mean the same thing as in the world.
  function voxeliseAsset(key, A, scale, R, wid) {
    const ck = key + '|' + R.elements.map(v => v.toFixed(3)).join(',');
    useCache('c|' + ck, wid);   // [C4] C-4
    if (colCache.has(ck)) return colCache.get(ck);
    const res = COL_RES / Math.max(1e-3, scale), box = new THREE.Box3();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    // [C4] C-2: cells are numbers relative to the asset's cell bounds (bounds from the part boxes, +2 cells; samples are convex mixes of vertices)
    const bb = new THREE.Box3(), tb = new THREE.Box3();
    for (const part of A.meshes) { if (DOOR.test(part.path || '')) continue; part.geometry.computeBoundingBox(); tb.copy(part.geometry.boundingBox).applyMatrix4(part.matrix).applyMatrix4(R); bb.union(tb); }
    const gi = Math.floor(bb.min.x / res) - 2, gj = Math.floor(bb.min.y / res) - 2, gl = Math.floor(bb.min.z / res) - 2;
    const grid = bb.isEmpty() ? [0, 0, 0, 0, 0, 0] : [gi, gj, gl, Math.floor(bb.max.x / res) + 3 - gi, Math.floor(bb.max.y / res) + 3 - gj, Math.floor(bb.max.z / res) + 3 - gl];
    const set = new CellSet(...grid), floor = new CellMap(...grid), U = [0, 0, 0];
    for (const part of A.meshes) {
      if (DOOR.test(part.path || '')) continue;                                    // door leaves: left open
      const P = part.geometry.attributes.position, I = part.geometry.index, cnt = I ? I.count : P.count;
      for (let t = 0; t < cnt; t += 3) {
        const ia = I ? I.getX(t) : t, ib = I ? I.getX(t + 1) : t + 1, ic = I ? I.getX(t + 2) : t + 2;
        a.fromBufferAttribute(P, ia).applyMatrix4(part.matrix).applyMatrix4(R); b.fromBufferAttribute(P, ib).applyMatrix4(part.matrix).applyMatrix4(R); c.fromBufferAttribute(P, ic).applyMatrix4(part.matrix).applyMatrix4(R);
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); const len = n.length(); if (len < 1e-9) continue;
        const flat = Math.abs(n.y / len) > 0.8;                                    // floors, stair treads, flat roofs -> walkable surfaces
        const k = Math.min(64, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (res * 0.5))));
        for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
          const wb = i / k, wc = j / k, wa = 1 - wb - wc;
          const x = a.x * wa + b.x * wb + c.x * wc, y = a.y * wa + b.y * wb + c.y * wc, z = a.z * wa + b.z * wb + c.z * wc;
          const ci = Math.floor(x / res), cj = Math.floor(y / res), cl = Math.floor(z / res);
          if (flat) { const f = floor.get(ci, cj, cl); if (f == null || y > f) floor.set(ci, cj, cl, y); }
          else set.add(ci, cj, cl);
          box.expandByPoint(e1.set(x, y, z));
        }
      }
    }
    // door openings: the village house doors are only 1.3-1.45 m tall (the houses are modelled small) while the player is 1.8 m, so the
    // wall above each door leaf (lintel) is cut from the collider up to 2.3 m above the threshold, 1 m to each side of the wall
    const cut = []; let carved = 0;
    for (const part of A.meshes) {
      if (!DOOR.test(part.path || '')) continue;
      part.geometry.computeBoundingBox(); const b = part.geometry.boundingBox.clone().applyMatrix4(part.matrix).applyMatrix4(R), sz = b.getSize(a);
      const thin = sz.x < sz.z ? 'x' : 'z', m = 1 / Math.max(1e-3, scale);
      const wide = thin === 'x' ? 'z' : 'x'; b.min[wide] -= 0.3 * m; b.max[wide] += 0.3 * m;   // the leaves are 0.5 m wide, the player 0.6 m
      b.min[thin] -= 1.0 * m; b.max[thin] += 1.0 * m;   // 1 m each side: low porch beams in front of the small-scale doors
      b.max.y = Math.max(b.max.y, b.min.y + 2.3 * m); b.min.y += 0.02 * m;
      cut.push(b);
    }
    if (cut.length) for (const k3 of set.keys()) { set.unkey(k3, U); a.set((U[0] + 0.5) * res, (U[1] + 0.5) * res, (U[2] + 0.5) * res); if (cut.some(b => b.containsPoint(a))) { set.del(k3); carved++; } }
    // [C] 27/11 user "bị block đường rất nhiều, ví dụ ở các cành cây không đi xuyên được": a tree collided with every branch and the
    // crown (voxelised like a wall). Trees keep only their trunk: cells within 0.5 m of the trunk axis (centre of the lowest 0.6 m of
    // cells) and below 3 m above the base.
    if (TREE_COL.test(key) && set.size) {
      const m = 1 / Math.max(1e-3, scale), lowTop = box.min.y + 0.6 * m; let sx = 0, sz = 0, nn = 0;
      for (const k3 of set.s) { set.unkey(k3, U); const i = U[0], j = U[1], l = U[2]; if ((j + 0.5) * res <= lowTop) { sx += (i + 0.5) * res; sz += (l + 0.5) * res; nn++; } }
      if (nn) {
        const cx = sx / nn, cz = sz / nn, r2 = (0.5 * m) ** 2, top = box.min.y + 3.0 * m;
        for (const k3 of set.keys()) { set.unkey(k3, U); const i = U[0], j = U[1], l = U[2]; const x = (i + 0.5) * res - cx, z = (l + 0.5) * res - cz; if (x * x + z * z > r2 || (j + 0.5) * res > top) { set.del(k3); carved++; } }
      }
    }
    const out = { res, set, floor, box, carved }; colCache.set(ck, out); return out;
  }
  function addColliders(W, key, A, list, mirrorMatrix) {
    if (COL_SKIP.test(key) || Q.has('nocollide')) return 0;
    const M = new THREE.Matrix4(), WM = new THREE.Matrix4(), s = new THREE.Vector3();
    M.fromArray(list[0]); s.setFromMatrixScale(M);
    // the asset's own up axis = world up seen from the first instance
    const upL = new THREE.Vector3(0, 1, 0).transformDirection(new THREE.Matrix4().multiplyMatrices(mirrorMatrix, M).invert());
    const R = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(upL, new THREE.Vector3(0, 1, 0))), Rinv = R.clone().invert();
    const vox = voxeliseAsset(key, A, (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, R, W.id);
    if (!vox.set.size || vox.box.isEmpty()) return 0;
    if (!W.envCol) W.envCol = new Map();
    let added = 0;
    for (const m of list) {
      WM.multiplyMatrices(mirrorMatrix, M.fromArray(m));
      WM.multiply(Rinv);                                                         // world <- up-aligned asset space
      const wb = vox.box.clone().applyMatrix4(WM), size = wb.getSize(s);
      if (size.y < 1.0 || Math.max(size.x, size.z) < 0.3) continue;              // too low/small to block a person
      const ent = { vox, inv: WM.clone().invert(), m: WM.clone(), box: wb };
      // a model building standing where the voxel world still has its old block house: the invisible block walls/doors don't match
      // the model's, so inside the model's box the building blocks (non-ground ids) stop colliding and the model collider takes over
      if (BUILDING.test(key)) {
        if (!W.envSuppress) W.envSuppress = newMask(W);   // [C4] bit mask, not a Set of strings
        for (let x = Math.floor(wb.min.x); x <= Math.floor(wb.max.x); x++) for (let z = Math.floor(wb.min.z); z <= Math.floor(wb.max.z); z++)
          for (let y = Math.max(0, Math.floor(wb.min.y) - 1); y <= Math.min(W.WY - 1, Math.ceil(wb.max.y)); y++) {
            const id = W.get(x, y, z); if (id && !GROUND.has(id)) W.envSuppress.add(x, y, z);
          }
      }
      for (let cx = Math.floor(wb.min.x / CELL); cx <= Math.floor(wb.max.x / CELL); cx++)
        for (let cz = Math.floor(wb.min.z / CELL); cz <= Math.floor(wb.max.z / CELL); cz++) {
          const k = colKey(cx, cz); if (!W.envCol.has(k)) W.envCol.set(k, []); W.envCol.get(k).push(ent);
        }
      added++;
    }
    return added;
  }
  // A door leaf turned 85 degrees about its hinge: the asset's up axis (seen from the first instance, as in addColliders) through the end of
  // the leaf's widest horizontal side, swinging into the house (the leaf's free end moves toward the centre of the whole model).
  function openDoor(A, part, m0, mirrorMatrix) {
    if (!A.box) { A.box = new THREE.Box3(); for (const p of A.meshes) { p.geometry.computeBoundingBox(); A.box.union(p.geometry.boundingBox.clone().applyMatrix4(p.matrix)); } }
    const up = new THREE.Vector3(0, 1, 0).transformDirection(new THREE.Matrix4().multiplyMatrices(mirrorMatrix, new THREE.Matrix4().fromArray(m0)).invert());
    part.geometry.computeBoundingBox(); const b = part.geometry.boundingBox.clone().applyMatrix4(part.matrix), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    // widest axis across the up direction = the leaf's width
    const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)], ext = [sz.x, sz.y, sz.z];
    let wi = -1; for (let i = 0; i < 3; i++) if (Math.abs(axes[i].dot(up)) < 0.7 && (wi < 0 || ext[i] > ext[wi])) wi = i;
    if (wi < 0 || ext[wi] < 1e-6) return part.matrix;
    // hinge end: for a double door (door_main1 / door_main2, dA0 / dA1) the end away from the other leaf; otherwise the -u end
    const leafRaw = q => ((q.path || '').match(/[^\/]*(door|pintu|gate_leaf)[^\/]*|\/d[AB]\d_\d+/i) || [''])[0], leafName = q => leafRaw(q).replace(/\d+/g, '');
    const me = leafName(part), meRaw = leafRaw(part), sib = A.meshes.filter(q => DOOR.test(q.path || '') && leafName(q) === me && leafRaw(q) !== meRaw);
    let side = -1;
    if (sib.length) { const sc = new THREE.Vector3(); for (const q of sib) { q.geometry.computeBoundingBox(); sc.add(q.geometry.boundingBox.clone().applyMatrix4(q.matrix).getCenter(new THREE.Vector3())); } sc.divideScalar(sib.length);
      if (sc.distanceTo(c) < ext[wi] * 1.6) side = sc.clone().sub(c).dot(axes[wi]) > 0 ? -1 : 1; }
    const u = axes[wi], hinge = c.clone().addScaledVector(u, side * ext[wi] / 2), ctr = A.box.getCenter(new THREE.Vector3());
    let best = null;
    for (const sg of [1, -1]) {
      const R = new THREE.Matrix4().makeRotationAxis(up, sg * 85 * Math.PI / 180);
      const tip = hinge.clone().add(u.clone().multiplyScalar(-side * ext[wi]).applyMatrix4(R));
      const d = tip.distanceTo(ctr); if (!best || d < best.d) best = { d, R };
    }
    return new THREE.Matrix4().makeTranslation(hinge.x, hinge.y, hinge.z).multiply(best.R).multiply(new THREE.Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z)).multiply(part.matrix);
  }
  const _p = new THREE.Vector3();
  function modelBlocks(W, x, y, z, r, h) {
    const list = W.envCol.get(colKey(Math.floor(x / CELL), Math.floor(z / CELL))); if (!list) return false;   // [C4] numeric keys: no string per physics query
    const y0 = y + COL_FOOT, y1 = y + h - 0.05;
    for (const e of list) {
      const B = e.box; if (x + r < B.min.x || x - r > B.max.x || z + r < B.min.z || z - r > B.max.z || y1 < B.min.y || y0 > B.max.y) continue;
      const v = e.vox, R = v.res, S = v.set;
      for (let yy = y0; yy <= y1 + 1e-6; yy += 0.25) for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
        _p.set(x + ox * r * 0.6, yy, z + oz * r * 0.6).applyMatrix4(e.inv);
        if (S.has(Math.floor(_p.x / R), Math.floor(_p.y / R), Math.floor(_p.z / R))) return true;
      }
    }
    return false;
  }
  // Voxel blocks nobody can see. The map hides the voxel chunks; the static meshes of a scene redraw some voxel structures exactly
  // (A3 parkour, A4 arena, P2/P3 "Voxel_*" faces), but the old block village (trees, fences, stalls, block houses: ~10 000 solid blocks in
  // Part 1) is drawn by nothing and still collided as invisible walls. Cells touched by a static mesh are "covered"; every other solid
  // non-ground block stops colliding while the map is shown (models carry their own colliders). Gameplay blocks always stay solid.
  const KEEP_SOLID = new Set(['GATE', 'CHECKPOINT', 'FINISH', 'BOUNCE', 'CHEST', 'DOOR', 'BEDROCK']);
  async function markCovered(W, root) {   // [C4] async + bit masks (C-2 / C-3): was a Set of millions of "x,y,z" strings, one task
    if (!W.envCovered) W.envCovered = newMask(W);
    root.updateMatrixWorld(true);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
    const meshes = []; root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.name === 'terrain' || /draped|Water|Lava|Sea/i.test(o.name)) return;
      meshes.push(o);
    });
    for (const o of meshes) {
      const P = o.geometry.attributes.position, I = o.geometry.index, cnt = I ? I.count : P.count;
      for (let t = 0; t < cnt; t += 3) {
        if ((t % 384) === 0 && needSlice()) await slice();
        a.fromBufferAttribute(P, I ? I.getX(t) : t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, I ? I.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, I ? I.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
        n.subVectors(b, a).cross(m.subVectors(c, a)); if (n.lengthSq() < 1e-12) continue; n.normalize().multiplyScalar(0.3);
        // sample the whole triangle (merged faces can span many blocks), every ~0.5 m
        const k = Math.min(200, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.5)));
        for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
          const wb = i / k, wc = j / k, wa = 1 - wb - wc;
          m.set(a.x * wa + b.x * wb + c.x * wc, a.y * wa + b.y * wb + c.y * wc, a.z * wa + b.z * wb + c.z * wc);
          W.envCovered.add(Math.floor(m.x + n.x * -1), Math.floor(m.y + n.y * -1), Math.floor(m.z + n.z * -1)); W.envCovered.add(Math.floor(m.x + n.x), Math.floor(m.y + n.y), Math.floor(m.z + n.z));
          // exact unit faces drawn by static meshes (axis-aligned voxel faces): 'axis:plane:cellA:cellB' -> holePatch skips only these
          const ax = Math.abs(n.x) > 0.27 ? 0 : Math.abs(n.y) > 0.27 ? 1 : Math.abs(n.z) > 0.27 ? 2 : -1;
          if (ax >= 0) { const p = [m.x, m.y, m.z], plane = Math.round(p[ax]); if (Math.abs(p[ax] - plane) < 0.05) { const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3; (W.envFaces || (W.envFaces = new FaceMask(W.WX, W.WY, W.WZ))).add(ax, plane, Math.floor(p[o1] + 1e-4), Math.floor(p[o2] + 1e-4)); } }
        }
      }
    }
  }
  // Tunnels the terrain hides. The voxel worlds have walk-through tunnels under ridges (Part 1: A1->A2 x59-68 z31-33, A4->A5 x23-25
  // z123-132, A4->A3 x59-62 z119-121); the exported Unity terrain (conformed to the column tops) draws the ridge solid over them, so the
  // player walked into the rock. Columns with a walkable covered gap that no static mesh draws (+2 columns around) are cut out of the
  // terrain (and of draped roads) and rebuilt as rock blocks straight from the voxels, tunnel included. ?notunnel turns it off.
  async function tunnelPatch(W, holder) {   // [C4] async: slice check per x column
    if (Q.has('notunnel')) return 0;
    const GATE_ID = G.B.GATE, cov = W.envCovered || NOMASK;
    const solid = (x, y, z) => { if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ || y < 0 || y >= W.WY) return false; const id = W.get(x, y, z); return id !== GATE_ID && W.solidLUT[id] === 1; }; // story gates are drawn by storyGates()
    const terr = []; holder.traverse(o => { if (o.name === 'terrain' && o.userData.grid) terr.push(o); });
    const hAt = (x, z) => { for (const t of terr) { const g = t.userData.grid, v = bilinear(g.T, g.h, x, z); if (v != null) return v + g.yOff; } return null; };
    const core = [];
    for (let x = 0; x < W.WX; x++) for (let z = 0; z < W.WZ; z++) {
      if (z === 0 && needSlice()) await slice();
      const g = hAt(x + 0.5, z + 0.5); if (g == null) continue;
      for (let y = 1; y < Math.floor(g) - 2; y++) {
        if (!solid(x, y - 1, z) || solid(x, y, z) || solid(x, y + 1, z)) continue;
        let top = y; while (top < W.WY && !solid(x, top, z)) top++;
        if (top < g - 0.5 && top < W.WY && !cov.has(x, y - 1, z) && !cov.has(x, top, z)) core.push([x, z, y - 1]);
        y = top;
      }
    }
    if (!core.length) return 0;
    // keep only corridor-shaped clusters (tunnels: <= 4 columns wide, >= 6 columns of gap): a hollow block HOUSE under a ground-id
    // roof (the sandstone hut by the Part 2 plaza, 7x8) is not a tunnel and must not become a rock box (26/11)
    {
      const byKey = new Map(core.map(c => [c[0] + ',' + c[1], c])), seen = new Set(), keep = [];
      for (const c of core) {
        const k0 = c[0] + ',' + c[1]; if (seen.has(k0)) continue;
        const comp = [], st = [k0]; seen.add(k0);
        while (st.length) { const k = st.pop(), cc = byKey.get(k); comp.push(cc); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nk = (cc[0] + dx) + ',' + (cc[1] + dz); if (byKey.has(nk) && !seen.has(nk)) { seen.add(nk); st.push(nk); } } }
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of comp) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        if (comp.length >= 6 && Math.min(x1 - x0 + 1, z1 - z0 + 1) <= 4) keep.push(...comp);
      }
      core.length = 0; core.push(...keep);
      if (!core.length) return 0;
    }
    const R = new Set(); let floorMin = 1e9;
    for (const [x, z, fy] of core) { floorMin = Math.min(floorMin, fy); for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) R.add((x + dx) + ',' + (z + dz)); }
    const inR = (x, z) => R.has(Math.floor(x) + ',' + Math.floor(z));
    // cut terrain + draped road triangles whose centre is in a patched column
    const cut = mesh => {
      const g = mesh.geometry, P = g.attributes.position;
      if (g.index) { const I = g.index.array, keep = [];
        for (let t = 0; t < I.length; t += 3) { const cx = (P.getX(I[t]) + P.getX(I[t + 1]) + P.getX(I[t + 2])) / 3, cz = (P.getZ(I[t]) + P.getZ(I[t + 1]) + P.getZ(I[t + 2])) / 3; if (!inR(cx, cz)) keep.push(I[t], I[t + 1], I[t + 2]); }
        g.setIndex(keep);
      } else { const keep = []; for (let t = 0; t < P.count; t += 3) { const cx = (P.getX(t) + P.getX(t + 1) + P.getX(t + 2)) / 3, cz = (P.getZ(t) + P.getZ(t + 1) + P.getZ(t + 2)) / 3; if (!inR(cx, cz)) keep.push(t); }
        const nb = {}; for (const k in g.attributes) { const a = g.attributes[k], n = a.itemSize, arr = new Float32Array(keep.length * 3 * n); keep.forEach((t, i) => { for (let v = 0; v < 3; v++) for (let c = 0; c < n; c++) arr[(i * 3 + v) * n + c] = a.array[(t + v) * n + c]; }); nb[k] = new THREE.BufferAttribute(arr, n); }
        for (const k in nb) g.setAttribute(k, nb[k]); }
    };
    for (const t of terr) cut(t);
    holder.traverse(o => { if (o.isMesh && /:draped$/.test(o.name)) cut(o); });
    // rock blocks for the patched columns (exposed faces only), world-space UVs
    const pos = [], nor = [], uv = [], F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    const quad = (x, y, z, d) => {
      const [nx, ny, nz] = d, c = [x + 0.5 + nx * 0.5, y + 0.5 + ny * 0.5, z + 0.5 + nz * 0.5];
      const u = nx ? [0, 0, 1] : [1, 0, 0], v = ny ? [0, 0, 1] : [0, 1, 0];
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [c[0] + (u[0] * a + v[0] * b) * 0.5, c[1] + (u[1] * a + v[1] * b) * 0.5, c[2] + (u[2] * a + v[2] * b) * 0.5]);
      const cx = u[1] * v[2] - u[2] * v[1], cy = u[2] * v[0] - u[0] * v[2], cz = u[0] * v[1] - u[1] * v[0];   // u x v
      const face = (cx * nx + cy * ny + cz * nz) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];               // counter-clockwise seen from outside
      for (const i of face) { const p = corners[i]; pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); uv.push((nx ? p[2] : p[0]) / 4, (ny ? p[2] : p[1]) / 4); }
    };
    for (const k of R) {
      const [x, z] = k.split(',').map(Number); if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ) continue;
      let top = W.WY - 1; while (top > 0 && !solid(x, top, z)) top--;
      for (let y = Math.max(0, floorMin - 3); y <= top; y++) {
        if (!solid(x, y, z)) continue;
        for (const d of F) { const ax = x + d[0], ay = y + d[1], az = z + d[2]; if (!solid(ax, ay, az)) quad(x, y, z, d); }
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const tex = texC(ROOT + 'tex/Imported_Part3_Textures_Rocks_Diffuse.png');   // [C4] shared
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, color: 0x9a968c, roughness: 0.95 })); mesh.name = 'tunnelPatch'; mesh.receiveShadow = mesh.castShadow = true; holder.add(mesh);
    return core.length;
  }
  // Terrain holes (Unity cut them at cave mouths, e.g. the Part 2 cave by caveMouth (132, 32, 117)): the voxel floor and slope under
  // the hole are drawn by nothing, so through the hole one saw the sea plane under the island and the player looked like wading in
  // water (user report 26/11). Rebuild the voxel blocks of every hole column (+1 around) as textured cubes, faces only where the
  // static meshes do not already draw that face. Tinted per block kind (grass, soil/sand, stone).
  // ------------------------------------------------------------------ Part 2 skull mountain, smooth (user 26/11 "dựng lại núi")
  // The mountain of Đảo Đầu Lâu was drawn as unit voxel faces (the scene's Voxel_* meshes + holePatch), blocky next to the smooth
  // terrain. Inside the mountain zone (G.ISLAND.M, radius MR + 3), every voxel face open to the sky is dropped and a smooth surface
  // (voxel tops, pit-filled; rock on steep faces, forest floor on the flats) is drawn instead; faces inside the caves stay. Kept as
  // voxels: the skull face / cave mouth (a box in front of G.ISLAND.entrance) and the skylight shaft. Colliders stay the voxels.
  // ?blockmountain
  function mountainZone(W) {
    if (W.id !== 'island' || Q.has('blockmountain') || !G.ISLAND || !G.ISLAND.M) return null;
    if (W._mtZone !== undefined) return W._mtZone;
    const I = G.ISLAND, M = I.M, R = 49, E = I.entrance, S = I.skylight;
    const keepFace = (x, z) => E && x >= E.x - 14 && x <= E.x + 14 && z >= E.z - 13 && z <= E.z + 5;   // skull cliff + cave mouth
    const keepSky = (x, z) => S && Math.hypot(x + 0.5 - S.x, z + 0.5 - S.z) < 4;
    return (W._mtZone = { inside: (x, z) => Math.hypot(x + 0.5 - M.x, z + 0.5 - M.z) < R && !keepFace(x, z) && !keepSky(x, z) });
  }
  function mountainPatch(W, holder) {
    const MT = mountainZone(W); if (!MT) return null;
    // 1) the scene's static voxel faces: drop the sky-facing ones inside the zone
    let dropped = 0; const c = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    holder.updateMatrixWorld(true);
    holder.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !/^Voxel_/.test(o.name || '')) return;
      const g0 = o.geometry, ng = g0.index ? g0.toNonIndexed() : g0, P = ng.attributes.position, keep = [];
      for (let t = 0; t < P.count; t += 3) {
        a.fromBufferAttribute(P, t).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, t + 1).applyMatrix4(o.matrixWorld); d.fromBufferAttribute(P, t + 2).applyMatrix4(o.matrixWorld);
        c.copy(a).add(b).add(d).multiplyScalar(1 / 3); n.subVectors(b, a).cross(d.clone().sub(a)).normalize();
        // the map group is mirrored (scale.x -1), so the winding does not tell the outside: the air side is the one without a block
        let sg = 1; const p1 = [Math.floor(c.x + n.x * 0.5), Math.floor(c.y + n.y * 0.5), Math.floor(c.z + n.z * 0.5)], p2 = [Math.floor(c.x - n.x * 0.5), Math.floor(c.y - n.y * 0.5), Math.floor(c.z - n.z * 0.5)];
        const air = W.get(p1[0], p1[1], p1[2]) ? (W.get(p2[0], p2[1], p2[2]) ? null : p2) : p1, sol = air === p1 ? p2 : p1; void sg;
        if (air && MT.inside(sol[0], sol[2]) && W.skyAt(air[0], air[1], air[2]) >= 14) { dropped++; continue; }
        keep.push(t);
      }
      if (keep.length * 3 === P.count) return;
      const out = new THREE.BufferGeometry();
      for (const name in ng.attributes) { const A = ng.attributes[name], sz = A.itemSize, arr = new A.array.constructor(keep.length * 3 * sz); keep.forEach((t, i) => { for (let v = 0; v < 3; v++) for (let k = 0; k < sz; k++) arr[(i * 3 + v) * sz + k] = A.array[(t + v) * sz + k]; }); out.setAttribute(name, new THREE.BufferAttribute(arr, sz, A.normalized)); }
      out.computeBoundingSphere(); o.geometry = out;
    });
    // 2) smooth surface over every column of the zone whose terrain is a hole (the Unity terrain draws the others already)
    const holes = new Set(); holder.traverse(o => { if (o.name === 'terrain' && o.userData.grid && o.userData.grid.holes) { const gr = o.userData.grid, T = gr.T, nn = T.res - 1, sx = T.size[0] / nn, sz = T.size[2] / nn;
      for (let j = 0; j < nn; j++) for (let i = 0; i < nn; i++) if (gr.holes[j * nn + i] === 0) { const x = Math.floor(T.pos[0] + (i + 0.5) * sx), z = Math.floor(T.pos[2] + (j + 0.5) * sz); for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) holes.add((x + dx) + ',' + (z + dz)); } } });
    const set = new Set(); for (const k of holes) { const [x, z] = k.split(',').map(Number); if (MT.inside(x, z)) set.add(k); }
    if (set.size) { const m = smoothHoles(W, set); m.name = 'mountainSmooth'; holder.add(m); }
    return { droppedFaces: dropped, smoothColumns: set.size };
  }

  // smooth surface over hole columns: one quad per column, corner heights = mean voxel top (pit-filled) of the 4 columns around it
  function smoothHoles(W, set) {
    const pos = [], idx = [], vmap = new Map();
    const corner = (x, z) => { const k = x + ',' + z; if (vmap.has(k)) return vmap.get(k); let s = 0, n = 0; for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const t = topAt(W, x + dx, z + dz); if (t != null) { s += t; n++; } }
      const i = pos.length / 3; pos.push(x, n ? s / n : 0, z); vmap.set(k, i); return i; };
    for (const k of set) { const [x, z] = k.split(',').map(Number); const a = corner(x, z), b = corner(x + 1, z), c = corner(x, z + 1), d = corner(x + 1, z + 1); idx.push(a, c, b, b, c, d); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockGrassMaterial({ snow: W.id === 'main' })); m.name = 'holeSmooth'; m.receiveShadow = true; return m;
  }
  async function holePatch(W, holder) {   // [C4] async: slice check per hole column
    if (Q.has('nohole')) return 0;
    const grids = []; holder.traverse(o => { if (o.name === 'terrain' && o.userData.grid && o.userData.grid.holes) grids.push(o.userData.grid); });
    if (!grids.length) return 0;
    const cov = W.envCovered || new Set(), R = new Set();
    for (const g of grids) {
      const T = g.T, n = T.res - 1, sx = T.size[0] / n, sz = T.size[2] / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (g.holes[j * n + i] === 0) {
        const x = Math.floor(T.pos[0] + (i + 0.5) * sx), z = Math.floor(T.pos[2] + (j + 0.5) * sz);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) R.add((x + dx) + ',' + (z + dz));
      }
    }
    if (!R.size) return 0;
    const GATE_ID = G.B.GATE, solid = (x, y, z) => { if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ || y < 0 || y >= W.WY) return false; const id = W.get(x, y, z); return id !== GATE_ID && W.solidLUT[id] === 1 && !(W.envSuppress && W.envSuppress.has(x, y, z)); };
    const tint = id => { const k = Object.keys(G.B).find(n => G.B[n] === id) || ''; return /GRASS|FOREST/.test(k) ? [0.55, 0.72, 0.38] : /DIRT|SAND|PATH|MUD|FARM|TERRACOTTA/.test(k) ? [0.78, 0.66, 0.5] : [0.72, 0.72, 0.7]; };
    // columns with no cave/air under their top get a smooth surface instead of unit cube faces (the Part 2 skull mountain showed as
    // grey/green voxel blocks, user report 26/11); columns with air below the top (cave mouths, overhangs) keep the cube faces. Off by default (the skull mountain is mostly the scene's own voxel mesh): ?smoothholes
    const smoothSet = new Set(), MT = mountainZone(W);
    if (MT) for (const k of R) { const [x, z] = k.split(',').map(Number); if (MT.inside(x, z)) smoothSet.add(k); }
    if (Q.has('smoothholes')) for (const k of R) {
      const [x, z] = k.split(',').map(Number); if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ) continue;
      let top = -1; for (let y = W.WY - 2; y >= 1; y--) if (solid(x, y, z)) { top = y; break; }
      if (top < 0) continue; let cave = false; for (let y = top - 1; y >= 1; y--) if (!solid(x, y, z)) { cave = true; break; }
      if (!cave) smoothSet.add(k);
    }
    const tintCache = new Map(), T = id => { if (!tintCache.has(id)) tintCache.set(id, tint(id)); return tintCache.get(id); };
    const pos = [], nor = [], uv = [], col = [], F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    let faces = 0;
    for (const k of R) {
      if (needSlice()) await slice();
      const [x, z] = k.split(',').map(Number); if (x < 0 || z < 0 || x >= W.WX || z >= W.WZ) continue;
      const smoothCol = smoothSet.has(k);
      for (let y = 1; y < W.WY - 1; y++) {
        if (!solid(x, y, z)) continue;
        const sk = x + ',' + y + ',' + z, c = T(W.get(x, y, z));
        for (const d of F) {
          const ax = x + d[0], ay = y + d[1], az = z + d[2]; if (solid(ax, ay, az)) continue;
          if (smoothCol && W.skyAt(ax, ay, az) >= 14) continue;   // mountain surface: drawn by the smooth mesh instead
          { // a static mesh already draws exactly this unit face
            const axi = d[0] ? 0 : d[1] ? 1 : 2, cell = [x, y, z], plane = cell[axi] + (d[axi] > 0 ? 1 : 0), o1 = (axi + 1) % 3, o2 = (axi + 2) % 3;
            if (W.envFaces && W.envFaces.has(axi, plane, cell[o1], cell[o2])) continue;
          }
          const [nx, ny, nz] = d, cc = [x + 0.5 + nx * 0.5, y + 0.5 + ny * 0.5, z + 0.5 + nz * 0.5];
          const u = nx ? [0, 0, 1] : [1, 0, 0], v = ny ? [0, 0, 1] : [0, 1, 0];
          const crx = u[1] * v[2] - u[2] * v[1], cry = u[2] * v[0] - u[0] * v[2], crz = u[0] * v[1] - u[1] * v[0];
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cc[0] + (u[0] * a + v[0] * b) * 0.5, cc[1] + (u[1] * a + v[1] * b) * 0.5, cc[2] + (u[2] * a + v[2] * b) * 0.5]);
          for (const i of (crx * nx + cry * ny + crz * nz) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { const p = corners[i]; pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz); uv.push((nx ? p[2] : p[0]) / 4, (ny ? p[2] : p[1]) / 4); col.push(c[0], c[1], c[2]); }
          faces++;
        }
      }
    }
    if (!faces) { if (smoothSet.size && !MT) holder.add(smoothHoles(W, smoothSet)); return smoothSet.size; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const tex = texC(ROOT + 'tex/Imported_Part3_Textures_Rocks_Diffuse.png');   // [C4] shared
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    mesh.name = 'holePatch'; mesh.receiveShadow = mesh.castShadow = true; holder.add(mesh);
    if (smoothSet.size && !MT) holder.add(smoothHoles(W, smoothSet));
    return faces;
  }
  // Story gates (G.LAYOUT.gates, worldgen.js: forest, prison, parkour, puzzle, mine, farm) are voxel GATE blocks that G.applyGates
  // opens/closes. With the voxel chunks hidden they were invisible walls. Draw iron bars on each gate box; every frame the bars show
  // only while the first gate cell is still a GATE block. The Unity wooden gate model at the forest tunnel (A1, (55.4, 31.9)) follows
  // the forest gate the same way (and does not collide: the voxel gate is the real barrier).
  // move every instance part of the wooden gate model so the whole gate fills the opening in front of gate box b: it stands on the
  // tunnel floor at the first solid wall column west of the gate cells, as wide as the opening (+0.4 m) and as tall as the opening
  function fitGateModel(W, parts, b, alongX) {
    if (alongX) return false;
    const x0 = b[0], z0 = b[2], z1 = b[5] + 1, y0 = b[1];
    let wx = null; for (let x = x0 - 1; x > x0 - 12; x--) { if (!W.get(x, y0 + 1, z0 - 1)) { wx = x + 1; break; } }   // wall face (first air column)
    if (wx == null) return false;
    let top = y0; while (top < y0 + 8 && !W.get(x0 - 1, top, z0 + 1)) top++;                                           // tunnel ceiling
    const M = new THREE.Matrix4(), box = new THREE.Box3();
    for (const o of parts) { o.updateMatrixWorld(true); o.geometry.computeBoundingBox(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); box.union(o.geometry.boundingBox.clone().applyMatrix4(M)); } }
    // [C] 26/11 fill the whole opening (user: "cổng hở"): width and height scaled separately (one uniform scale left a slit at the side)
    const sz = box.getSize(new THREE.Vector3()), want = (z1 - z0) + 0.5, kz = want / Math.max(0.01, sz.z), ky = (top - y0 + 0.15) / Math.max(0.01, sz.y), kx = Math.min(kz, ky);
    const ctr = box.getCenter(new THREE.Vector3());
    const T = new THREE.Matrix4().makeTranslation(wx + 0.05, y0, (z0 + z1) / 2).multiply(new THREE.Matrix4().makeScale(kx, ky, kz)).multiply(new THREE.Matrix4().makeTranslation(-ctr.x, -box.min.y, -ctr.z));
    W.envGateFit = { wx, y0, top, z0, z1 };
    for (const o of parts) {
      const inv = o.matrixWorld.clone().invert();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); M.premultiply(T); M.premultiply(inv); o.setMatrixAt(i, M); }
      o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere && o.computeBoundingSphere();
    }
    return true;
  }
  // [C] 26/11 forest gate (user: "cổng hở", "thậm chí đi xuyên cổng được"):
  //  - the gate model stands in the tunnel mouth but the story's GATE voxels are 5 m deeper in the tunnel: cells of the model's plane
  //    are solid while the gate is closed (W.envGateCells, read by the W.isSolid wrapper);
  //  - the terrain cliff (x 58.7) and the voxel rock face of the tunnel (x 59) leave open vertical slits where they meet: two rock
  //    pillars cover them, and a rock lintel closes the dark hole above the gate roof.
  async function gateSeams(W, holder, F, b) {   // [C4] async: ~120 ray casts against the terrain, one slice check per ray
    const cells = newMask(W); for (let y = F.y0; y < F.top; y++) for (let z = F.z0; z < F.z1; z++) cells.add(F.wx, y, z);   // [C4] bit mask (read by W.isSolid on every collision query)
    W.envGateCells = { cells, probe: [b[0], b[1], b[2]] };
    let rockMat = null; holder.traverse(o => { if (!rockMat && o.isMesh && o.name === 'tunnelPatch') rockMat = o.material; });
    if (!rockMat) rockMat = new THREE.MeshStandardMaterial({ color: 0x6f6e66, roughness: 0.95 });
    const objs = []; holder.traverse(o => { if (o.isMesh && (o.name === 'terrain' || o.name === 'tunnelPatch')) objs.push(o); });
    const ray = new THREE.Raycaster(), topAt = (x, z) => { ray.set(new THREE.Vector3(x, 80, z), new THREE.Vector3(0, -1, 0)); const h = ray.intersectObjects(objs, false)[0]; return h ? h.point.y : F.top + 3; };
    // where the hit surface changes between the terrain and the voxel rock patch, looking at the wall face along z, is a seam
    const seams = []; let prev = null;
    for (let z = F.z0 - 9; z <= F.z1 + 9; z += 0.25) {
      if (needSlice()) await slice();
      ray.set(new THREE.Vector3(F.wx - 6, F.y0 + 2, z), new THREE.Vector3(1, 0, 0)); ray.far = 12;
      const h = ray.intersectObjects(objs, false)[0], nm = h ? h.object.name : 'none';
      if (prev && nm !== prev && (z < F.z0 - 0.3 || z > F.z1 + 0.3)) seams.push(z - 0.125);
      prev = nm;
    }
    const box = (x0, x1, y0, y1, z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), rockMat); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.name = 'gateSeamC'; holder.add(m); return m; };
    for (const z of seams) box(F.wx - 0.45, F.wx + 0.45, F.y0 - 1.2, Math.max(topAt(F.wx - 0.2, z - 0.6), topAt(F.wx - 0.2, z + 0.6)) - 0.05, z - 0.35, z + 0.35);
    box(F.wx + 0.12, F.wx + 0.9, F.top - 0.05, F.top + 2.5, F.z0 - 0.3, F.z1 + 0.3);
    box(F.wx + 0.3, F.wx + 0.45, F.y0 + 2.55, F.top + 0.1, F.z0 - 0.2, F.z1 + 0.2);   // rock behind the open top of the gate model (player height 1.8 m still passes when open)
  }
  async function storyGates(W, holder) {   // [C4] async (gateSeams)
    const L = G.LAYOUT; if (!L || !L.gates || W.id !== 'main') return 0;
    const mat = new THREE.MeshStandardMaterial({ color: 0x2c2f33, metalness: 0.7, roughness: 0.45 }), list = [];
    let wooden = []; holder.traverse(o => { if (o.isInstancedMesh && /Wooden_gate/.test(o.name)) wooden.push(o); });
    for (const k in L.gates) {
      const b = L.gates[k].box, x0 = b[0], y0 = b[1], z0 = b[2], x1 = b[3] + 1, y1 = b[4] + 1, z1 = b[5] + 1;
      const g = new THREE.Group(); g.name = 'storyGate:' + k;
      const alongX = (x1 - x0) >= (z1 - z0), len = alongX ? x1 - x0 : z1 - z0, h = y1 - y0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const bar = (w, hh, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat); m.position.set(x, y, z); g.add(m); };
      // the forest gate: the Part 1 scene's wooden gate model stood free 5 m in front of the rock tunnel (at the village-gate cell
      // x 55) and was hidden/shown with the forest gate (user report 26/11 "cổng làng lỗi"). It is moved INTO the tunnel mouth (west
      // face of the rock wall), scaled to the opening, and stands in for the iron bars; it disappears when the story opens the gate.
      const useWooden = k === 'forest' && wooden.length && fitGateModel(W, wooden, b, alongX);
      if (!useWooden) {
        for (let i = 0; i <= Math.round(len * 4); i++) { const t = -len / 2 + i / 4; bar(alongX ? 0.06 : 0.06, h, 0.06, alongX ? cx + t : cx, y0 + h / 2, alongX ? cz : cz + t); }
        for (const yy of [y0 + 0.1, y0 + h / 2, y1 - 0.1]) bar(alongX ? len : 0.12, 0.12, alongX ? 0.12 : len, cx, yy, cz);
      }
      holder.add(g);
      if (useWooden && W.envGateFit) await gateSeams(W, holder, W.envGateFit, b);   // [C]
      const tie = useWooden ? wooden : [];
      list.push({ g, cell: [x0, y0, z0], tie });
    }
    holder.userData.storyGates = list;
    const probe = new THREE.Object3D(); probe.name = 'storyGateProbe'; holder.add(probe);
    // cheap per-frame check (onBeforeRender only runs for drawable objects, so check from the world's setVisible + a timer)
    const tick = () => { for (const s of list) { const closed = W.get(s.cell[0], s.cell[1], s.cell[2]) === G.B.GATE; s.g.visible = closed; for (const w of s.tie) w.visible = closed; } };
    tick(); W.envGateTick = tick;
    // [C4] C-8: the 250 ms timer used to run for ever for every world (hidden ones too); now only while the world is shown, and disposeWorld stops it
    const run = () => { if (!W.envGateTimer) W.envGateTimer = setInterval(() => { if (holder.visible) tick(); }, 250); };
    const stop = () => { if (W.envGateTimer) { clearInterval(W.envGateTimer); W.envGateTimer = 0; } };
    if (Q.has('oldcull')) setInterval(() => { if (holder.visible) tick(); }, 250);
    else { if (holder.visible) run(); const sv = W.setVisible; W.setVisible = v => { sv(v); if (v) { tick(); run(); } else stop(); }; }
    return list.length;
  }
  // [C] 26/11 user "vùng cấm còn nhiều ở nơi ko có gì": the protected zones of story.js (G.LAYOUT / G.ISLAND / G.RE4 .zones) were laid out
  // around the VOXEL buildings, lamps and gates. On the model maps many of those things were moved (lamps re-laid along the roads,
  // the village gate into the tunnel mouth) or replaced, so the player was told "Vùng cấm" in front of empty grass. A zone is kept
  // only when something is drawn inside it: a static map mesh (W.envCovered cells) or a placed model larger than a plant. ?allzones = old.
  function pruneZones(W) {
    if (Q.has('allzones') || !W.envmap) return null;
    const list = W.id === 'main' ? G.LAYOUT && G.LAYOUT.zones : W.id === 'island' ? G.ISLAND && G.ISLAND.zones : W.id === 're4' ? G.RE4 && G.RE4.zones : null;
    if (!list || !list.length) return null;
    W.envmap.updateMatrixWorld(true);
    const boxes = [], M = new THREE.Matrix4(), bb = new THREE.Box3(), sz = new THREE.Vector3();
    W.envmap.traverse(o => {
      if (!o.isInstancedMesh || !o.visible) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); bb.copy(o.geometry.boundingBox).applyMatrix4(M); if (bb.getSize(sz).length() > 1.6) boxes.push(bb.clone()); }
    });
    const cov = W.envCovered || NOMASK, keep = [], dropped = [];
    for (const zn of list) {
      const b = zn.b, small = (b[3] - b[0] + 1) * (b[5] - b[2] + 1) <= 4, zb = new THREE.Box3(new THREE.Vector3(b[0] - 0.5, b[1] - 0.5, b[2] - 0.5), new THREE.Vector3(b[3] + 1.5, b[4] + 1.5, b[5] + 1.5));
      let hit = /Ruộng|ruộng|Cánh đồng|Chuồng|Đấu trường|Đền|Nhà tù|Bến|Hang|Mỏ|Lâu đài|Căn cứ/.test(zn.name) || (small ? boxes.some(x => { x.getCenter(sz); return sz.x > b[0] - 1 && sz.x < b[3] + 2 && sz.z > b[2] - 1 && sz.z < b[5] + 2; }) : boxes.some(x => x.intersectsBox(zb)));   // gameplay areas always stay; a lamp-sized zone needs a model standing IN it
      for (let x = b[0]; !hit && x <= b[3]; x++) for (let y = Math.max(b[1], 0); !hit && y <= b[4]; y++) for (let z = b[2]; !hit && z <= b[5]; z++) if (cov.has(x, y, z)) hit = true;
      (hit ? keep : dropped).push(zn);
    }
    list.length = 0; for (const z of keep) list.push(z);
    return dropped.map(z => z.name);
  }
  async function suppressHidden(W, st) {   // [C4] async + bit mask: slice check per x column (WX*WY*WZ cells)
    if (Q.has('nocollide') || Q.has('keepvox') || !W.envCovered) return;
    if (!W.envSuppress) W.envSuppress = newMask(W);
    const keepId = new Set(); for (const k of KEEP_SOLID) if (G.B[k] != null) keepId.add(G.B[k]);
    let n = 0;
    // floor-level blocks (paving, path slabs: block top within 0.5 m of the shown terrain) stay solid: the player stands on them
    // (stonebrick paving at the A4->A3 tunnel was suppressed and the player sank one block and got stuck, 26/11)
    const terr = []; if (W.envmap) W.envmap.traverse(o => { if (o.name === 'terrain' && o.userData.grid) terr.push(o.userData.grid); });
    const hAt = (x, z) => { for (const g of terr) { const v = bilinear(g.T, g.h, x, z); if (v != null) return v + g.yOff; } return null; };
    for (let x = 0; x < W.WX; x++) for (let z = 0; z < W.WZ; z++) {
      if (z === 0 && needSlice()) await slice();
      const gh = hAt(x + 0.5, z + 0.5);
      for (let y = 0; y < W.WY; y++) {
      const id = W.get(x, y, z); if (!id || GROUND.has(id) || keepId.has(id) || W.solidLUT[id] !== 1) continue;
      // [C] 26/11 leaf blocks are never solid on these maps (user: "lá cây dính nguyên khối block, di chuyển quá cực"): the canopy of
      // the tree models counted as "covered", so the old voxel leaves stayed as invisible walls. Trunks stay solid. ?solidleaves = old.
      if (W.leafLUT && W.leafLUT[id] && !Q.has('solidleaves')) { W.envSuppress.add(x, y, z); n++; continue; }
      if (gh != null && y + 1 <= gh + 0.5) continue;
      if (W.envCovered.has(x, y, z)) continue;
      W.envSuppress.add(x, y, z); n++;
      }
    }
    if (Array.isArray(st)) st.push({ hiddenBlocksNoLongerSolid: n });
  }
  // Highest walkable model surface (floor, stair tread, deck) at (x, z) between yBot and yTop, or null.
  const _q = new THREE.Vector3();
  function modelFloorAt(W, x, z, yBot, yTop) {
    const list = W.envCol && W.envCol.get(colKey(Math.floor(x / CELL), Math.floor(z / CELL))); if (!list) return null;   // [C4] numeric keys
    let best = null;
    for (const e of list) {
      const B = e.box; if (x < B.min.x || x > B.max.x || z < B.min.z || z > B.max.z || yTop < B.min.y || yBot > B.max.y) continue;
      const v = e.vox, R = v.res; if (!v.floor.size) continue;
      for (let yy = Math.min(yTop, B.max.y); yy >= Math.max(yBot, B.min.y) - 0.08; yy -= 0.07) {
        _p.set(x, yy, z).applyMatrix4(e.inv);
        const fy = v.floor.get(Math.floor(_p.x / R), Math.floor(_p.y / R), Math.floor(_p.z / R));
        if (fy == null) continue;
        const wy = _q.set(_p.x, fy, _p.z).applyMatrix4(e.m).y;
        if (wy <= yTop + 1e-3 && wy >= yBot - 1e-3 && (best == null || wy > best)) best = wy;
        break;
      }
    }
    return best;
  }
  // The player physics (player.js) only stands on voxel tops. After each player update, stand it on a model floor it walked onto
  // (step up to STEP_UP, e.g. stair treads, door sills, the raised floor of a stilt house via its stairs) or fell onto from above.
  const STEP_UP = 0.55;
  function wrapPlayer() {
    const PC = G.PlayerController; if (!PC || PC.prototype._step._envmap || Q.has('nocollide')) return;
    const orig = PC.prototype._step;
    PC.prototype._step = function (dt, mx, mz, target) {
      const y0 = this.pos.y, supported = this.onGround || this.coyote > 0;
      orig.call(this, dt, mx, mz, target);
      const W = this.world || (this.game && this.game.world);
      if (!W || !W.envCol || !W.envmap || !W.envmap.visible || !W.envmap.userData.ready || this.inWater) return;
      if (this.vel.y > 0.5) return;                                                        // jumping up
      const top = Math.max(y0, this.pos.y) + (supported ? STEP_UP : 0.02), f = modelFloorAt(W, this.pos.x, this.pos.z, this.pos.y - 0.02, top);
      if (f == null || f < this.pos.y - 0.02) return;
      if (!G.bodyFree(W, this.pos.x, f + 0.01, this.pos.z, 0.3, 1.75)) return;          // no head room up there
      this.pos.y = f + 0.001; if (this.vel.y < 0) this.vel.y = 0; this.onGround = true; this.coyote = 0.1;
      if (this.lastSafe) this.lastSafe.copy(this.pos);
    };
    PC.prototype._step._envmap = true;
  }
  function wrapBodyFree() {
    if (!G.bodyFree || G.bodyFree._envmap) return;
    const orig = G.bodyFree;
    G.bodyFree = function (w, x, y, z, r, h) {
      if (!orig(w, x, y, z, r, h)) return false;
      if (w && w.envCol && w.envmap && w.envmap.visible && w.envmap.userData.ready) return !modelBlocks(w, x, y, z, r, h);
      return true;
    };
    G.bodyFree._envmap = true;
  }

  // ------------------------------------------------------------------ street lamps along the roads
  // The Unity scene left the Part 1 village's 5 street lamps scattered on the grass, all facing the same way (user report 26/11).
  // They are re-placed along both sides of the village roads, staggered every 10 m, lamp head over the road, skipping the crossroads and
  // any spot taken by a building/prop collider or a voxel block. ?oldlamps keeps the Unity placement.
  const LAMP_KEY = 'Imported_Part1_StartingVillage_Lamp_Street_lamp_glb';
  // road: along 'z' (runs north-south, occupies x c0..c1) or along 'x' (runs east-west, occupies z c0..c1), from..to along its length
  const LAMP_ROADS = { Env_A1_LangKhoiDau: [{ along: 'z', c0: 32, c1: 34, from: 6, to: 60 }, { along: 'x', c0: 31, c1: 33, from: 6, to: 60 }] };
  function layoutLamps(W, A, oldList, roads, mirrorMatrix, groundAt) {
    const MW = mirrorMatrix, MWinv = MW.clone().invert(), M0 = new THREE.Matrix4().multiplyMatrices(MW, new THREE.Matrix4().fromArray(oldList[0]));
    // pole base and lamp head of the first lamp in world space -> its head direction at its current yaw
    const v = new THREE.Vector3(), pts = [];
    for (const part of A.meshes) { const P = part.geometry.attributes.position, T = new THREE.Matrix4().multiplyMatrices(M0, part.matrix); for (let i = 0; i < P.count; i += 3) pts.push(v.fromBufferAttribute(P, i).applyMatrix4(T).clone()); }
    let y0 = 1e9, y1 = -1e9; for (const p of pts) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const mean = f => { let x = 0, z = 0, n = 0; for (const p of pts) if (f(p)) { x += p.x; z += p.z; n++; } return n ? [x / n, z / n] : null; };
    // the asset is a PAIR of lamp posts: find the two pole feet, turn the pair so it stands parallel to the road edge, centred on the spot
    const feet = pts.filter(p => p.y < y0 + 0.4);
    let fx0 = 1e9, fx1 = -1e9, fz0 = 1e9, fz1 = -1e9; for (const p of feet) { fx0 = Math.min(fx0, p.x); fx1 = Math.max(fx1, p.x); fz0 = Math.min(fz0, p.z); fz1 = Math.max(fz1, p.z); }
    const alongX = fx1 - fx0 >= fz1 - fz0, mid = alongX ? (fx0 + fx1) / 2 : (fz0 + fz1) / 2;
    const fa = mean(p => p.y < y0 + 0.4 && (alongX ? p.x : p.z) < mid), fb = mean(p => p.y < y0 + 0.4 && (alongX ? p.x : p.z) >= mid);
    const base = mean(p => p.y < y0 + 0.4), pairAng = Math.atan2(fb[0] - fa[0], fb[1] - fa[1]);
    void y1;
    const p0 = new THREE.Vector3().setFromMatrixPosition(M0), lift = p0.y - (groundAt(p0.x, p0.z) ?? p0.y);
    const cross = roads.map(r => (r.c0 + r.c1) / 2), out = [];
    for (const r of roads) {
      const other = roads.find(o => o !== r);
      for (let s = r.from + 3, side = 0; s <= r.to - 2; s += 10, side ^= 1) {
        if (other && Math.abs(s - (other.c0 + other.c1) / 2) < 5) { s -= 5; continue; }          // keep the crossroads clear
        for (const sd of [side, side ^ 1]) {                                                    // preferred side, else the other one
          const off = sd ? r.c1 + 0.9 : r.c0 - 0.9, x = r.along === 'z' ? off : s, z = r.along === 'z' ? s : off;
          const gy = groundAt(x, z); if (gy == null) continue;
          const ex = r.along === 'x' ? 1.6 : 0, ez = r.along === 'z' ? 1.6 : 0;               // both poles' spots must be free
          if ([[x - ex, z - ez], [x, z], [x + ex, z + ez]].some(([a, b]) => W.isSolid(a, gy + 0.5, b) || W.isSolid(a, gy + 1.5, b) || (W.envCol && modelBlocks(W, a, gy, b, 0.45, 2.2)))) continue;
          const yaw = (r.along === 'z' ? 0 : Math.PI / 2) - pairAng;                           // pair axis along the road
          const Mw = new THREE.Matrix4().makeTranslation(x, gy + lift, z).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeTranslation(-base[0], -p0.y, -base[1])).multiply(M0);   // turn about the pole foot
          out.push(new THREE.Matrix4().multiplyMatrices(MWinv, Mw).toArray());
          break;
        }
      }
    }
    void cross;
    return out.length ? out : oldList;
  }

  // ------------------------------------------------------------------ one exported scene
  // [C4] Part 1 loads 5 scenes in parallel that share assets. voxeliseAsset caches its cells per asset key (cell size = 0.15 m / the scale
  // of the FIRST instance list that asks), so which scene reached addColliders first decided the collider of an asset used at two
  // scales (17 of 691 collider entities in Part 1 differ between two loads: 0.056 vs 0.037 m cells). The instance / collider phase of the
  // scenes of one world now takes turns in scene order (BY_WORLD order): same result on every load, and the one a sequential load gives.
  // The downloads / parses / terrain work still run in parallel. ?noturns = old (racy) order.
  const turnWait = (W, ord) => (ord < 0 || W._envTurn >= ord) ? null : new Promise(r => (W._envWait || (W._envWait = [])).push([ord, r]));
  function turnDone(W, ord) {
    const d = W._envDone || (W._envDone = new Set()); d.add(ord); if (W._envTurn == null) W._envTurn = 0; while (d.has(W._envTurn)) W._envTurn++;
    const w = W._envWait; if (w) for (let i = w.length - 1; i >= 0; i--) if (W._envTurn >= w[i][0]) w.splice(i, 1)[0][1]();
  }
  async function loadScene(name, W) {
    const ord = W && W._envScenes && !Q.has('noturns') ? W._envScenes.indexOf(name) : -1;
    if (ord >= 0 && W._envTurn == null) W._envTurn = 0;
    try { return await loadSceneImpl(name, W, ord); } finally { if (ord >= 0) turnDone(W, ord); }
  }
  async function loadSceneImpl(name, W, ord) {
    const dir = ROOT + name + '/', J = await fetchJson(dir + 'scene.json');
    const conform = [];   // per terrain: {T, oldH, shift}
    const root = new THREE.Group(); root.name = 'envmap:' + name;
    const mirror = new THREE.Group(); mirror.scale.x = -1; mirror.position.y = J.yOffset; root.add(mirror);
    const texLoader = new THREE.TextureLoader();
    const stats = { scene: name, instances: J.instances.length, drawCalls: 0, tris: 0, missing: [] };
    // terrains
    for (let i = 0; i < J.terrains.length; i++) {
      const T = J.terrains[i]; T._i = i;
      const [hb, holesB] = await Promise.all([fetchBuf(dir + 'terrain' + i + '_h.bin'), fetchBuf(dir + 'terrain' + i + '_holes.bin').catch(() => null)]);
      const h = new Float32Array(hb), holes = holesB ? new Uint8Array(holesB) : null;
      if (W && !Q.has('noconform') && !W._topF) { await yieldNow(); topGrid(W); await yieldNow(); }   // [C4] C-3: the column-top grid is one long task: alone in its own
      const R = (W && !Q.has('noconform')) ? await refineToVoxels(W, T, h, holes, J.yOffset) : { T2: T, h2: h, holes2: holes };
      conform.push({ T, oldH: h, T2: R.T2, newH: R.h2 });
      await slice();
      const tm = buildTerrain(R.T2, R.h2, R.holes2, J.yOffset, dir, texLoader);
      root.add(tm); stats.drawCalls++; stats.tris += tm.geometry.index.count / 3;
      await slice();
    }
    // static meshes (voxel atlas remainders, water, primitives)
    try { const sb = await fetchBuf(dir + 'static.glb'); await slice(); const P = G.parseGLB(sb, 'map:' + name + ':static'), st = P.scene; fixMaterials(sb, st, P.json); stats.blockTexFixed = fixBlockMaterials(st); mirror.add(st); st.traverse(o => { if (o.isMesh) { stats.drawCalls++; stats.tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); }
    catch (e) { stats.missing.push('static.glb'); }
    // roads/trails: Unity baked each segment as ONE flat quad (up to 37 m long) at one height; on the conformed terrain they ended up buried
    // or floating (measured up to 30 m off on the forest trail). Re-mesh them as a fine grid draped on the shown terrain.
    const groundAt = (x, z) => { for (const c of conform) { const v = bilinear(c.T2, c.newH, x, z); if (v != null) return v + J.yOffset; } return null; };
    await slice();
    if (conform.length && !Q.has('nodrape')) stats.draped = await drapeRoads(mirror, root, groundAt);
    if (W) await markCovered(W, root);   // [C4] async (C-3)
    await slice();
    if (conform.length && W && !Q.has('nosnapstatic')) stats.staticSnapped = snapStatic(W, mirror, groundAt);   // [C]
    await slice();
    if (!Q.has('nomergestatic')) stats.staticMerged = mergeStatic(mirror);   // [C] after markCovered: it reads the single meshes
    await slice();
    // instanced assets
    // props that stood on the exported terrain follow its conformed height (instance origin within 0.6 m of the old ground)
    let moved = 0;
    for (const I of J.instances) {
      const ux = -I.m[12], uz = I.m[14], uy = I.m[13];
      for (const c of conform) {
        const old = bilinear(c.T, c.oldH, ux, uz); if (old == null) continue;
        if (Math.abs(uy - old) < 0.6) { const d = bilinear(c.T2, c.newH, ux, uz) - old; if (Math.abs(d) > 1e-3) { I.m[13] += d; moved++; } }
        break;
      }
    }
    stats.propsMoved = moved;
    // instances the Unity scenes placed that the web game must not show (user 26/11): on Đảo Đầu Lâu a fishing-boat model sat on
    // the jetty right where the player boards the (block) boat, and an MH-60L stood parked by the chief's house although the
    // helicopter only exists in the cutscenes (which bring their own G.MH60). ?keepsceneprops shows them again.
    const DROP = { Env_P2_DaoDauLau: /FishingBoat_BuntySomaiya|mh-60l_dap_usa/ }[name];
    if (DROP && !Q.has('keepsceneprops')) J.instances = J.instances.filter(I => !DROP.test(I.a));
    const byAsset = new Map();
    for (const I of J.instances) { if (!byAsset.has(I.a)) byAsset.set(I.a, []); byAsset.get(I.a).push(I.m); }
    const M = new THREE.Matrix4(), WM = new THREE.Matrix4();
    const relayout = W && LAMP_ROADS[name] && byAsset.has(LAMP_KEY) && !Q.has('oldlamps');
    const addInstances = (key, A, list) => {
      mirror.updateMatrix();
      // door leaves swung open (no collider either), then every part baked per material (mergeParts)
      if (!A.drawParts) A.drawParts = mergeParts(A.meshes.map(part => ({ geometry: part.geometry, material: part.material, path: part.path,
        matrix: DOOR.test(part.path || '') && !Q.has('closeddoors') ? openDoor(A, part, list[0], mirror.matrix) : part.matrix })));
      // [C] 26/11 FPS ("game còn rất lag ... do cây"): one InstancedMesh holding every tree of a kind is never frustum-culled (its bounding
      // sphere is the whole island), so all ~350 trees (4-10k triangles each, alpha leaves) were drawn every frame, also far beyond the
      // fog. Assets with many copies are split into 64 m cells: each cell is culled by the frustum and by distance (cullFar). ?nochunk = old.
      const cells = new Map();
      if (list.length >= 8 && !Q.has('nochunk')) for (let k = 0; k < list.length; k++) { const c = Math.floor(-list[k][12] / CHUNK) + ',' + Math.floor(list[k][14] / CHUNK); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(list[k]); }
      else cells.set('all', list);
      const sets = [[A.drawParts, A.lodParts && cells.size > 1 ? 'lodNear' : null]]; if (A.lodParts && cells.size > 1) sets.push([A.lodParts, 'lodFar']);
      for (const [parts, lodTag] of sets) for (const part of parts) for (const sub of cells.values()) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, sub.length); if (lodTag) im.userData[lodTag] = true;
        const pm = part.matrix;
        for (let k = 0; k < sub.length; k++) { M.fromArray(sub[k]); WM.multiplyMatrices(M, pm); im.setMatrixAt(k, WM); }
        im.instanceMatrix.needsUpdate = true;
        if (im.computeBoundingSphere) im.computeBoundingSphere(); else im.frustumCulled = false;
        im.name = key; mirror.add(im); if (cells.size > 1) { im.userData.cullFar = true; if (A.box && A.box.getSize(_sz).length() < 3) im.userData.small = true; }
        stats.drawCalls++; stats.tris += sub.length * (part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count) / 3;
      }
      if (W) { mirror.updateMatrix(); stats.colliders = (stats.colliders || 0) + addColliders(W, key, A, list, mirror.matrix); }
    };
    await Promise.all([...byAsset].map(async ([key, list]) => {
      if (relayout && key === LAMP_KEY) return;   // placed below, once every other collider exists
      let A; try { A = await loadAsset(key, W && W.id); } catch (e) { stats.missing.push(key); return; }
      // Some Unity prefabs carry a huge instance scale that compensated a tiny mesh scale inside the prefab, while the exported asset
      // is already at real size: P2 treasure chest x9500 (a 13 km brown slab over the whole island, user report 26/11), A2 bahay_kubo
      // x154. An instance whose placed box exceeds 300 m is put back to scale 1 (same position and rotation).
      if (!A.box) { A.box = new THREE.Box3(); for (const p of A.meshes) { p.geometry.computeBoundingBox(); A.box.union(p.geometry.boundingBox.clone().applyMatrix4(p.matrix)); } }
      const native = A.box.getSize(new THREE.Vector3()), nmax = Math.max(native.x, native.y, native.z);
      for (let k = 0; k < list.length; k++) {
        const m = list[k], s = Math.hypot(m[0], m[1], m[2]);
        if (nmax * s > 300 && nmax < 100) { const f = 1 / s; for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) m[i] *= f; (stats.scaleFixed = stats.scaleFixed || []).push(key.slice(-40) + ' x' + s.toFixed(0)); }
      }
      if (LOD_KEYS.has(key) && list.length >= 8 && !Q.has('nolod') && !Q.has('nochunk') && !A.lodParts) { try { A.lodParts = await loadLod(key, A, W && W.id); } catch (e) { A.lodParts = null; } } // [C]
      await slice();   // [C4] C-3: one asset (instances + colliders) per slice
      await turnWait(W, ord);   // [C4] scenes of one world add their instances / colliders in scene order
      addInstances(key, A, list);
    }));
    if (relayout) {
      try {
        const A = await loadAsset(LAMP_KEY, W && W.id); mirror.updateMatrix();
        const list = layoutLamps(W, A, byAsset.get(LAMP_KEY), LAMP_ROADS[name], mirror.matrix, groundAt);
        stats.lamps = { before: byAsset.get(LAMP_KEY).length, after: list.length };
        addInstances(LAMP_KEY, A, list);
      } catch (e) { stats.missing.push(LAMP_KEY + ' ' + e); }
    }
    root.userData.stats = stats; if (Q.has('keepjson')) root.userData.json = J;   // [C4] C-2: the scene json (every instance matrix) was kept for ever
    return root;
  }

  // ------------------------------------------------------------------ house pads
  // The shown terrain must not cover the floor of a model house (Isan A/B, twin house, Part 2 wooden houses were sunk 0.3-0.9 m at
  // a corner, user report 26/11). After the models are placed, every terrain vertex inside a house's footprint (its instance box,
  // 0.15 m in) is lowered to the house's base. Visual only (the voxels stay the colliders). ?nohousepads
  // [C] 26/11 distance culling of the chunked instance cells (see addInstances): a cell whose nearest point is beyond the fog end is
  // not drawn. Runs in scene.onBeforeRender, i.e. before three.js builds its render list, once per frame and per scene.
  const CHUNK = 32, LOD_D = 46, SMALL_D = 40, TREE_D = 100;   /* [C] 27/11 shorter grass range, far trees end at 100 m (fog) */   // cell size; cells farther than LOD_D show the LOD trees; small props (grass, flowers) end at SMALL_D
  function installCullFar(scene) {
    if (!scene || scene.userData.cullFarC) return; scene.userData.cullFarC = true;
    const prev = scene.onBeforeRender, list = [], terr = [], sph = new THREE.Sphere();
    let scanAt = 0;
    // [C4] C-8: the far-cull lists are kept per world holder (rebuilt only when the holder's children change) and only the SHOWN worlds are
    // processed; was a traverse of the whole scene (NPCs, chunks, every world) every 2 s = a hitch. ?oldcull = the old scan.
    const holderLists = h => {
      const u = h.userData;
      if (!u.cullL || u.cullDirty || u.cullN !== h.children.length) {
        const l = [], t = []; h.traverse(o => { if (o.isInstancedMesh && o.userData.cullFar) l.push(o); else if (o.isMesh && o.geometry && o.geometry.userData.idxLo) t.push(o); });
        u.cullL = { list: l, terr: t }; u.cullDirty = false; u.cullN = h.children.length;
      }
      return u.cullL;
    };
    scene.onBeforeRender = function (r, sc, cam, ...rest) {
      const now = performance.now(), hs = sc.userData.cullHolders, perWorld = !Q.has('oldcull') && hs;
      if (!perWorld && now > scanAt) { scanAt = now + 2000; list.length = 0; terr.length = 0; sc.traverse(o => { if (o.isInstancedMesh && o.userData.cullFar) list.push(o); else if (o.isMesh && o.geometry && o.geometry.userData.idxLo) terr.push(o); }); }
      const far = (sc.fog && sc.fog.far ? sc.fog.far : 400) + 8, cp = cam.position;
      /* [C] 27/11 user "màn rừng ở phần 3 RẤT LAG": the P3 forest drew 1.8 M triangles (full-detail trees out to ~65 m, grass to 40 m).
         Detail now follows the graphics level: Settings low / med, or automatically when the adaptive resolution sits at its floor
         (the GPU is struggling): level 0 = as before, 1 = LOD 28 / grass 28 / trees 85, 2 = LOD 10 / grass 20 / trees 65; coarse terrain from level 1. */
      const gm = G.game, st = gm && gm.settings, q = gm && gm._q, pr = gm && gm.renderer ? gm.renderer.getPixelRatio() : 1;
      let lv = st && st.gfx === 'low' ? 2 : st && st.gfx === 'med' ? 1 : 0;
      if (q && pr <= (window.DONLON_MOBILE ? 0.9 : 0.75) + 0.01 && q.ema > 19) lv = Math.min(2, lv + 1);
      const lodD = [36, 28, 10][lv], smallD = [34, 28, 20][lv], treeD = [TREE_D, 85, 65][lv];
      const fine = Q.has('fineterrain');
      const run = (terr, list) => {
        for (const o of terr) { const gg = o.geometry, want = !fine ? gg.userData.idxLo : gg.userData.idxHi; if (gg.index !== want) gg.setIndex(want); }   /* [C] coarse terrain always: side-by-side shots of P3 looked the same, 505k -> 126k triangles */
        for (const o of list) {
          if (!o.boundingSphere) { o.visible = true; continue; }
          sph.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
          const dc = cp.distanceTo(sph.center);
          o.visible = dc - sph.radius < (o.userData.small ? Math.min(far, smallD) : o.userData.lodFar ? Math.min(far, treeD) : far) && (o.userData.lodNear ? dc < lodD : o.userData.lodFar ? dc >= lodD : true);
        }
      };
      if (perWorld) { for (const h of hs) if (h.visible) { const L = holderLists(h); run(L.terr, L.list); } }
      else run(terr, list);
      if (prev) return prev.call(this, r, sc, cam, ...rest);
    };
  }
  const PAD_ASSET = /Houses|_Hut|bahay|house_084|pirate_house/i;
  function housePads(W) {
    if (Q.has('nohousepads') || !W.envmap) return 0;
    W.envmap.updateMatrixWorld(true);
    const boxes = new Map(), M = new THREE.Matrix4();
    W.envmap.traverse(o => {
      if (!o.isInstancedMesh || !PAD_ASSET.test(o.name)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, M); M.premultiply(o.matrixWorld);
        const b = o.geometry.boundingBox.clone().applyMatrix4(M), k = o.name + '#' + i;
        if (boxes.has(k)) boxes.get(k).union(b); else boxes.set(k, b);
      }
    });
    const list = [...boxes.values()].filter(b => b.max.x - b.min.x > 2 && b.max.z - b.min.z > 2);
    let moved = 0; const v = new THREE.Vector3(), inv = new THREE.Matrix4();
    W.envmap.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !(o.userData.grid || o.name === 'terrain' || o.name === 'peaks:terrain')) return;
      const pos = o.geometry.attributes.position; inv.copy(o.matrixWorld).invert(); let ch = false;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        for (const b of list) {
          if (v.x > b.min.x + 0.15 && v.x < b.max.x - 0.15 && v.z > b.min.z + 0.15 && v.z < b.max.z - 0.15 && v.y > b.min.y + 0.02 && v.y < b.min.y + 3) {
            v.y = b.min.y; const l = v.clone().applyMatrix4(inv); pos.setY(i, l.y); ch = true; moved++; break;
          }
        }
      }
      if (ch) { pos.needsUpdate = true; o.geometry.computeVertexNormals(); o.geometry.computeBoundingSphere(); }
    });
    return moved;
  }

  // ------------------------------------------------------------------ Part 2 village: the 4 "Nhà dân" voxel houses -> model houses
  // User decision 24/11: the four villager houses use the wooden house "084" of the Stylized Pirate Island Pack (CG Lads, CC-BY 4.0),
  // exactly as the Unity build planned (Tools/EnvPilot/BuildIslandP2.cs:332-335) but never placed in the web build. Extracted with
  // pipeline_C/extract_node_glb.py + repair_glb.py -> maps/assets/P2_pirate_house_084.glb (7.5 x 3.5 x 6.9 m, door on its -x side).
  // Each house turns its door the way the voxel house's door faced (toward the plaza). building:true -> the hidden voxel walls stop
  // colliding inside the model's box and the model's walls take over. ?novillagehouses.
  const HOUSE084 = ROOT + 'assets/P2_pirate_house_084.glb';
  // the 4 "Nhà dân" voxel houses of Part 2 get model houses (villageHouses); for the terrain, every dwelling zone of Part 1 and
  // Part 2 counts (their walls/roofs of stone, cobble, sandstone are "ground" ids and pulled the terrain up over the model houses:
  // the A1 twin house sat 11 m under a mound, user report 26/11)
  function houseZones(W) {
    if (W.id !== 'island' || Q.has('novillagehouses') || !G.ISLAND || !G.ISLAND.zones) return null;
    return G.ISLAND.zones.filter(z => /^Nhà dân/.test(z.name)).map(z => z.b);
  }
  function terrainZones(W) {
    const Z = W.id === 'island' ? G.ISLAND && G.ISLAND.zones : W.id === 'main' ? G.LAYOUT && G.LAYOUT.zones : null;
    return (Z || []).filter(z => /^(Nhà|Chòi)/.test(z.name) && !/tù/.test(z.name)).map(z => z.b);
  }
  function villageHouses(W) {
    if (!W._houseZones || !W._houseZones.length) W._houseZones = houseZones(W);
    const Z = W._houseZones; if (!Z || !Z.length) return null;
    const V = G.ISLAND.V || { x: 82, z: 152 };
    const items = Z.map(b => {
      const cx = (b[0] + b[3] + 1) / 2, cz = (b[2] + b[5] + 1) / 2, w = b[3] - b[0] - 1, d = b[5] - b[2] - 1;
      const doorEast = cx < V.x;                                           // west of the plaza -> door on the +x side
      const s = Math.min(w / 7.48, d / 6.93) * 0.98;
      // stand on the ground around the plot (median voxel top of the ring just outside the zone), not on the old house's floor
      const ring = []; for (let x = b[0] - 1; x <= b[3] + 1; x++) for (const z of [b[2] - 1, b[5] + 1]) ring.push(voxelTop(W, x, z)); for (let z = b[2]; z <= b[5]; z++) for (const x of [b[0] - 1, b[3] + 1]) ring.push(voxelTop(W, x, z));
      const rs = ring.filter(t => t != null).sort((p, q) => p - q), y = rs.length ? rs[rs.length >> 1] : b[1] + 1;
      return { file: HOUSE084, x: cx, y, z: cz, yaw: doorEast ? Math.PI : 0, scale: s, building: true, tag: 'village084' };
    });
    EnvMap.addModels(W, items, { name: 'village084', hideVoxels: true }).then(() => housePads(W)).catch(e => console.warn('[envmap] village houses', e));
    return items.length;
  }

  // forest floor on the flats, the shared rock texture on steep faces (triplanar), light snow above 44 m: Núi Cao and the smoothed
  // terrain holes use it
  function rockGrassMaterial(o) {
    const snow = !(o && o.snow === false);   // the Part 2 tropical island has no snow cap
    const tex = f => texC(ROOT + 'tex/' + f, { aniso: 4 });   // [C4] C-5: shared textures (every call made two new ones)
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    if (!Q.has('noprogkey')) { const pk = 'rockGrassC:' + (snow ? 1 : 0); mat.customProgramCacheKey = () => pk; }   // [C4] C-7: the snow variant has other shader text
    const uG = { value: tex('Imported_Part1_ForestTribePrison_forest_floor_Color.png') }, uR = { value: tex('Imported_Part3_Textures_Rocks_Diffuse.png') };
    mat.onBeforeCompile = sh => {
      sh.uniforms.uGrass = uG; sh.uniforms.uRockP = uR;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW; varying vec3 vPN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPW = (modelMatrix * vec4(position, 1.0)).xyz; vPN = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPW; varying vec3 vPN; uniform sampler2D uGrass; uniform sampler2D uRockP;')
        .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 an = abs(normalize(vPN)); float steep = smoothstep(0.8, 0.5, an.y);
        vec3 gr = texture2D(uGrass, vPW.xz / 4.0).rgb;
        vec3 rs = (texture2D(uRockP, vPW.zy / 5.0).rgb * an.x + texture2D(uRockP, vPW.xy / 5.0).rgb * an.z) / max(an.x + an.z, 0.001);
        vec3 rk = mix(rs, texture2D(uRockP, vPW.xz / 5.0).rgb, an.y) * vec3(0.85, 0.82, 0.78);
        vec3 tc = mix(gr, rk, steep);
        ${snow ? 'tc = mix(tc, vec3(0.93, 0.95, 0.98), smoothstep(44.0, 46.5, vPW.y) * (1.0 - steep) * 0.85);' : ''}
        diffuseColor.rgb *= tc;`);
    };
    return mat;
  }
  // ------------------------------------------------------------------ Part 1 "Núi Cao" (G.LAYOUT.regions.peaks, x 64-127, z 128-191)
  // No Unity scene covers this mountain region, so with the voxel chunks hidden it was empty sky behind the farm's cliff. A terrain mesh
  // follows the voxel tops (so it matches the colliders), smoothed inside the region (edges keep the raw heights), with forest floor on the
  // flats, the shared rock texture on the steep faces, light snow above 44 m; Part 1 trees are scattered on the gentle slopes. ?nopeaks.
  function peaksPatch(W, holder) {
    const R = W.id === 'main' && !Q.has('nopeaks') && G.LAYOUT && G.LAYOUT.regions && G.LAYOUT.regions.peaks; if (!R) return null;
    const x0 = R.x0 - 1, z0 = R.z0 - 1, x1 = Math.min(W.WX - 1, R.x1 + 1), z1 = Math.min(W.WZ - 1, R.z1 + 1), nx = x1 - x0 + 1, nz = z1 - z0 + 1;
    const raw = new Float32Array(nx * nz), id = (i, j) => j * nx + i;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const y = W.groundY(x0 + i + 0.5, z0 + j + 0.5, W.WY - 1); raw[id(i, j)] = isFinite(y) ? y : 0; }
    let H = raw.slice();
    for (let pass = 0; pass < 3; pass++) {
      const N = H.slice();
      for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) {
        let a = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) a += H[id(i + di, j + dj)];
        N[id(i, j)] = a / 9;
      }
      H = N;
    }
    // never more than 1 m under or 0.25 m over the voxel ground (the colliders stay the voxels), plus a little rock noise on the slopes
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = id(i, j), r = raw[k], e = Math.min(i, j, nx - 1 - i, nz - 1 - j);
      const n = e > 2 ? (Math.sin((x0 + i) * 0.71 + (z0 + j) * 0.37) * Math.cos((z0 + j) * 0.53 - (x0 + i) * 0.29)) * 0.35 : 0;
      H[k] = e < 2 ? r : Math.min(r + 0.25, Math.max(r - 1.0, H[k] + n)); }
    const pos = new Float32Array(nx * nz * 3); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = id(i, j); pos[k * 3] = x0 + i + 0.5; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z0 + j + 0.5; }
    const idx = []; for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = id(i, j), b = id(i + 1, j), c = id(i, j + 1), d = id(i + 1, j + 1); idx.push(a, c, b, b, c, d); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const mat = rockGrassMaterial();
    const mesh = new THREE.Mesh(geo, mat); mesh.name = 'peaks:terrain'; mesh.receiveShadow = true; holder.add(mesh);
    // trees on the gentle slopes below the snow line (no colliders: the region is scenery seen from the farm and the canyon)
    const files = ['Imported_Part1_StartingVillage_Tree_Tree_A_static_glb', 'Imported_Part1_StartingVillage_Tree_Tree_B_static_glb', 'EnvPilot_P3_Trees_fir_sapling_P3_prefab'];
    const items = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let j = 3; j < nz - 3; j += 3) for (let i = 3; i < nx - 3; i += 3) {
      const ii = i + Math.floor(rnd() * 3) - 1, jj = j + Math.floor(rnd() * 3) - 1, h = H[id(ii, jj)];
      const sx = H[id(ii + 1, jj)] - H[id(ii - 1, jj)], sz = H[id(ii, jj + 1)] - H[id(ii, jj - 1)];
      if (Math.hypot(sx, sz) > 1.1 || h > 43.5 || rnd() > 0.36) continue;
      const f = files[rnd() < 0.7 ? 2 : Math.floor(rnd() * 2)];   // mostly the 4k-triangle fir (the 8-10k village trees cost 570k triangles here)
      items.push({ file: ROOT + 'assets/' + f + '.glb', x: x0 + ii + 0.5, y: Math.min(h, raw[id(ii, jj)]) - 0.05, z: z0 + jj + 0.5, yaw: rnd() * 6.283, fitH: 5 + rnd() * 4, collide: false, tag: 'peaks' });
    }
    if (items.length) EnvMap.addModels(W, items, { name: 'peaks', hideVoxels: true }).catch(e => console.warn('[envmap] peaks trees', e));
    return { verts: nx * nz, trees: items.length };
  }

  // ------------------------------------------------------------------ [C4] post-processing of a model map, one step per slice
  // The chain used to be ONE synchronous .then(): suppressHidden over every voxel, tunnelPatch, holePatch, peaksPatch, ... voxelLook, atlasLook
  // (hundreds of ms in a single task, on top of the scene load). Same steps in the same order, but every step may give the frame back
  // (?noyield = old). holder.userData.chainBusy keeps addModels from flagging the map "ready" before the last step is done.
  async function postProcess(W, holder, st) {
    try {
      await yieldNow();
      await suppressHidden(W, st);
      const R = {}, step = async (k, f) => { await slice(); R[k] = await f(); };
      await step('tunnelColumns', () => tunnelPatch(W, holder));
      await step('storyGates', () => storyGates(W, holder));
      await step('holeFaces', () => holePatch(W, holder));
      await step('peaks', () => peaksPatch(W, holder));
      await step('villageHouses', () => villageHouses(W));
      await step('housePads', () => housePads(W));
      await step('mountain', () => mountainPatch(W, holder));
      await step('zonesDropped', () => pruneZones(W));
      await step('skirt', () => worldSkirt(W, holder));
      await step('creekWater', () => creekWater(W, holder));
      await step('bridgeBlocks', () => bridgeBlocks(W, holder));
      await step('buriedTrees', () => pruneBuriedTrees(W));
      await step('voxelLook', () => voxelLook(W, holder));
      await step('atlasLook', () => atlasLook(W, holder));
      st.push(R);
    } finally { holder.userData.chainBusy = false; }
    holder.userData.cullDirty = true;
    holder.userData.ready = true; holder.userData.stats = st; if (W.envHideVoxels && holder.visible) W.group.visible = false;
    // [C4] C-2 / C-4: what only the loading needed is dropped now (covered-cell masks, column-top grid, parsed GLBs that no live mesh uses)
    if (!Q.has('keepcovered')) { W.envCovered = null; W.envFaces = null; }
    W._envTrim = true; maybeTrim(W);
    console.log('[envmap]', W.id, st); return st;
  }
  // parsed GLBs / collider cells / column-top grid that only the loading needs; waits for models still being added to this world
  function maybeTrim(W) { if (!W._envTrim || W._envPend || KEEPCACHE) return; W._topF = null; releaseCaches(W.id); }
  const dropMapPromise = (EM, id) => { const W = G.game && G.game.worlds && G.game.worlds[id]; if (!W || !W.envmap || W.envmap.userData.ready) delete EM.maps[id]; };

  // ------------------------------------------------------------------ attach to the game's worlds
  const EnvMap = G.EnvMap = { fixStats, floorAt: modelFloorAt, asset: k => loadAsset(k), blocks: (W, x, y, z, r, h) => !!(W.envCol && modelBlocks(W, x, y, z, r, h)),
    enabled: !Q.has('nomap'), keepVoxels: Q.has('vox'), maps: {},
    loadScene,
    // height of the shown terrain at (x, z) in game numbers, or null outside every map terrain of that world (tests / tools)
    heightAt(worldId, x, z) {
      const W = G.game && G.game.worlds[worldId]; if (!W || !W.envmap) return null;
      let out = null;
      W.envmap.traverse(o => { if (out == null && o.userData.grid) { const g = o.userData.grid, v = bilinear(g.T, g.h, x, z); if (v != null) out = v + g.yOff; } });
      return out;
    },
    // called by WorldManager's constructor (world.js)
    // Make W able to carry a model layer: holder group W.envmap (shown/hidden with the world), collision wrappers (model colliders,
    // walkable model floors, voxel blocks suppressed under model buildings). hideVoxels: hide the voxel chunks once the layer is ready
    // (the Part 1-3 maps do); false keeps the voxel world visible under the models (Part 4 worlds by default).
    attach(W, o) {
      if (W.envmap) return W.envmap;
      o = o || {};
      wrapBodyFree(); wrapPlayer();
      if (!Q.has('nocollide')) {   // see addColliders: old block houses under model houses stop colliding while the map is shown
        const isSolid = W.isSolid.bind(W);
        // [C4] C-2: same answers as before (gate cells -> solid; else voxel solid unless suppressed under a model), but the three floors are
        // taken once and the cell lookups are bit masks: this runs for every collision query of every body, and built 2 strings per call
        W.isSolid = (x, y, z) => {
          const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z), gc = W.envGateCells;
          if (gc && W.envmap.visible && gc.cells.has(fx, fy, fz) && W.get(...gc.probe) === G.B.GATE) return true;
          return isSolid(x, y, z) && !(W.envSuppress && W.envmap.visible && W.envmap.userData.ready && W.envSuppress.has(fx, fy, fz));
        };
      }
      const holder = new THREE.Group(); holder.name = 'envmap:' + W.id; holder.visible = W.group.visible;
      W.scene.add(holder); W.envmap = holder; if (!Q.has('nochunk')) installCullFar(W.scene); /* [C] */ W.envHideVoxels = !!o.hideVoxels && !this.keepVoxels;
      (W.scene.userData.cullHolders || (W.scene.userData.cullHolders = [])).push(holder);   // [C4] C-8
      const setVis = W.setVisible.bind(W);
      W.setVisible = v => { setVis(v); holder.visible = v; if (holder.userData.ready && W.envHideVoxels) W.group.visible = false; };
      return holder;
    },
    // called by WorldManager's constructor (world.js)
    onWorld(W) {
      if (this.enabled && W.scene) chunkPhotos(W);   /* [C] P4 voxel worlds: photo materials in the chunk shader */
      if (!this.enabled || !BY_WORLD[W.id] || !W.scene) return;
      const holder = this.attach(W, { hideVoxels: true }), names = BY_WORLD[W.id];
      holder.userData.chainBusy = true;   // [C4] C-3: no addModels may flag the map ready before postProcess has run every step
      W._envScenes = names; W._envTurn = 0; W._envDone = new Set(); W._envWait = [];
      this.maps[W.id] = Promise.all(names.map(n => loadScene(n, W).then(g => { holder.add(g); holder.userData.cullDirty = true; return g.userData.stats; }).catch(e => ({ scene: n, error: String(e) }))))
        .then(st => postProcess(W, holder, st));
    },
    // ---------------------------------------------------------------- model layer for any world (Part 4 maps, market, Truong Sa)
    // items: [{ file: 'models/p4/x.glb', x, y, z, yaw = 0 (radians about +y), scale = 1 | fitH: wanted height in m (overrides scale),
    //           align: 'base' (default: bottom centre of the model's box goes to x,y,z) | 'origin' (the GLB's own origin),
    //           collide = true, building = false (true: voxel blocks inside the model's box stop colliding, the model's walls take over),
    //           tag: optional string added to the instanced mesh name }]
    // o: { name, hideVoxels }. One fetch + parse per file, one InstancedMesh per mesh part per file.
    // Returns Promise<{files, instances, colliders, missing}>.
    async addModels(W, items, o) {
      o = o || {};
      const holder = this.attach(W, o), layer = new THREE.Group(); layer.name = 'models:' + (o.name || 'layer'); holder.add(layer);
      const byFile = new Map(); for (const it of items) { if (!byFile.has(it.file)) byFile.set(it.file, []); byFile.get(it.file).push(it); }
      const out = { files: byFile.size, instances: 0, colliders: 0, missing: [] }, I4 = new THREE.Matrix4();
      W._envPend = (W._envPend || 0) + 1;   // [C4] C-4: the loader caches of this world are trimmed once no model is being added any more
      try {
      await Promise.all([...byFile].map(async ([file, its]) => {
        let A; try { A = await loadFile(file, W.id); } catch (e) { out.missing.push(file + ' ' + e.message); return; }
        await slice();   // [C4] C-3
        const box = A.box, size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
        const list = its.map(it => {
          const s = it.fitH ? it.fitH / Math.max(1e-6, size.y) : (it.scale || 1);
          const pre = it.align === 'origin' ? new THREE.Matrix4() : new THREE.Matrix4().makeTranslation(-ctr.x, -box.min.y, -ctr.z);
          return new THREE.Matrix4().makeTranslation(it.x, it.y, it.z).multiply(new THREE.Matrix4().makeRotationY(it.yaw || 0))
            .multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(pre).toArray();
        });
        if (!A.drawParts) A.drawParts = mergeParts(A.meshes);
        for (const part of A.drawParts) {
          const im = new THREE.InstancedMesh(part.geometry, part.material, list.length), M = new THREE.Matrix4(), WM = new THREE.Matrix4();
          for (let k = 0; k < list.length; k++) { M.fromArray(list[k]); WM.multiplyMatrices(M, part.matrix); im.setMatrixAt(k, WM); }
          im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true;
          im.name = file + (its[0].tag ? '#' + its[0].tag : ''); layer.add(im);
        }
        out.instances += list.length;
        const base = file.replace(/^.*\//, '').replace(/\.glb$/i, '');
        const bld = list.filter((m, k) => its[k].collide !== false && its[k].building), rest = list.filter((m, k) => its[k].collide !== false && !its[k].building);
        if (bld.length) out.colliders += addColliders(W, base + '_Building', A, bld, I4);
        if (rest.length) out.colliders += addColliders(W, base.replace(BUILDING, 'Bldg'), A, rest, I4);
      }));
      } finally { W._envPend--; }
      if (!holder.userData.chainBusy) holder.userData.ready = true;   // [C4] a map still in postProcess becomes ready at the end of it
      if (holder.userData.ready && W.envHideVoxels && holder.visible) W.group.visible = false;
      console.log('[envmap] addModels', W.id, o.name || '', out); maybeTrim(W); return out;
    },
    // local bounding box of a model file (for placement planning)
    async modelBox(file) { const A = await loadFile(file); return A.box.clone(); },
    // ---------------------------------------------------------------- [C4] memory / readiness API (COORDINATION.md "API sẵn sàng")
    // release(worldId): forget everything the LOADING of that world cached and nothing alive needs: parsed GLB source meshes (assetCache /
    // lodCache), collider cell sets nobody else uses (colCache), the column-top grid, the covered-cell masks, EnvMap.maps[worldId]. Entries
    // another world still uses stay. The world itself keeps working (its meshes / colliders hold what they need). Safe to call any time
    // after the world is ready; also called by postProcess for the Part 1-3 maps unless ?keepcache. Returns the number of cache entries freed.
    release(worldId) {
      const n = releaseCaches(worldId), W = G.game && G.game.worlds && G.game.worlds[worldId];
      if (W) { W._topF = null; if (!Q.has('keepcovered') && W.envmap && W.envmap.userData.ready) { W.envCovered = null; W.envFaces = null; } }
      dropMapPromise(this, worldId);
      return n;
    },
    // photoReady(): Promise<true> that resolves once every chunk-photo shader variant that was started (worlds vietnam / hanoi / truongsa:
    // WorldManager constructor -> chunkPhotos) has been applied to its material (picture array decoded, onBeforeCompile set, needsUpdate).
    // await it after constructing the world and before compile / show, so the photo shader is not compiled in the middle of play.
    photoReady() { return Promise.all([...photoPending]).then(() => true, () => true); },
    // photoPrefetch(): start decoding the picture array now (e.g. while the menu is up); photoReady() still has to be awaited per world.
    photoPrefetch() { try { if (!this.enabled || Q.has('oldvox') || !G.B) return Promise.resolve(false); return photoArray().then(() => true, () => false); } catch (e) { return Promise.resolve(false); } },
    // forget(W): drop every per-world structure this file hung on W (used by G.WorldMem.disposeWorld): colliders, masks, timers, cull registration, caches
    forget(W) {
      if (!W) return;
      if (W.envGateTimer) { clearInterval(W.envGateTimer); W.envGateTimer = 0; }
      const hs = W.scene && W.scene.userData.cullHolders; if (hs && W.envmap) { const i = hs.indexOf(W.envmap); if (i >= 0) hs.splice(i, 1); }
      W.envCol = null; W.envSuppress = null; W.envGateCells = null; W.envGateTick = null; W.envCovered = null; W.envFaces = null; W._topF = null; W._envTrim = false;
      releaseCaches(W.id); delete this.maps[W.id];
    },
    // pure helpers + hot paths, exposed for tests/c4_keys_compare.js (old vs new key code) - not a gameplay API
    _c4: { CellMask, FaceMask, CellGrid, CellSet, CellMap, colKey, weldKey, voxeliseAsset, addColliders, modelBlocks, markCovered, suppressHidden, colCache, assetCache, lodCache, TEXC, cacheUsers, releaseCaches, newMask, OLDKEYS },
  };
})();
