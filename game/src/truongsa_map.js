// truongsa_map.js — WEB-03 (26/11/2026). Visual layer of the Part 4 Trường Sa research island (world 'truongsa').
// The voxel world built by G.generateTruongSa (part4environment.js, lines marked // [TS]) stays the truth for collision, NPC paths,
// light and the story. This file hides the voxel chunks (G.EnvMap.attach hideVoxels) and draws instead:
//  - terrain: one height-field mesh through the voxel ground tops (exact at every column centre), sand / grass / concrete / coral
//    blended per column from T.vis.kind (PBR textures maps/p4/truongsa/tex, ambientCG CC0);
//  - sea: own water plane, colour + opacity from the real depth of every column (turquoise lagoon, dark reef, deep blue), foam line;
//  - structures: every non-ground voxel face greedy-merged per material (painted concrete, white panels, steel plates, rusty
//    sheet, glass, lamps...), lit by the voxel light baked per vertex (attribute vl: sky, lamp), gable roofs on the barracks/warehouse;
//  - story blocks drawn per cell and hidden as the cells turn to air: detention bars (G.B.GATE) and the deep steel door (G.B.STEEL_DOOR);
//  - helipad, flag of Viet Nam (canvas), sovereignty stele (canvas engraving), labels stay in part4environment.js;
//  - models (G.EnvMap.addModels, one InstancedMesh per file part): palms, rocks, pier, patrol boat, lighthouse, containers, towers...
// ?nomap keeps the old voxel look. Credits of the CC-BY models: src/credits_c.js (already lists every Trường Sa author).
'use strict';
(function () {
  const DIR = 'maps/p4/truongsa/';
  const Q = new URLSearchParams(location.search);
  const TL = new THREE.TextureLoader(), texC = new Map();
  const tex = (id, s, srgb) => {
    const k = id + s; if (texC.has(k)) return texC.get(k);
    const t = TL.load(DIR + 'tex/' + id + '/' + id + '_1K-JPG_' + s + '.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; texC.set(k, t); return t;
  };
  const canvasTex = (w, h, draw, srgb = true) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ------------------------------------------------------------------ voxel light baked per vertex
  const LAMP = { value: 0.62 };
  function lit(m) {
    m.onBeforeCompile = sh => {
      sh.uniforms.uLamp = LAMP;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 vl; varying vec2 vVL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVL = vl;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vVL; uniform float uLamp;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 tsBase = diffuseColor.rgb; diffuseColor.rgb *= 0.3 + 0.7 * vVL.x;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tsBase * vVL.y * uLamp;');
    };
    m.customProgramCacheKey = () => 'ts-vl'; return m;
  }
  const skyF = l => l >= 15 ? 1 : Math.pow(0.85, 15 - l), lampF = l => l <= 3 ? 0 : Math.pow((l - 3) / 11, 1.6);

  // ------------------------------------------------------------------ materials of the structure layer (tile = metres per texture repeat)
  function hazardTex() { return canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#e8b81e'; c.fillRect(0, 0, w, h); c.fillStyle = '#1d1d1f'; for (let i = -2; i < 4; i++) { c.beginPath(); c.moveTo(i * 128, 0); c.lineTo(i * 128 + 64, 0); c.lineTo(i * 128 + 64 + 256, h); c.lineTo(i * 128 + 256, h); c.fill(); } c.globalAlpha = 0.18; for (let i = 0; i < 900; i++) { c.fillStyle = Math.random() < 0.5 ? '#000' : '#fff'; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); } }); }
  const DEF = {
    concrete: { t: 'Concrete034', tile: 3, color: 0xdedad2 },
    concrete_dark: { t: 'Concrete034', tile: 3, color: 0xa29e96 },
    paint_yellow: { t: 'Concrete034', tile: 3, color: 0xf3d28a },
    stone: { t: 'Concrete034', tile: 2, color: 0x8c8984 },
    panel: { c: 'panel', n: 'Concrete034', tile: 2.5, color: 0xffffff, metal: 0.1 },
    ceiling: { c: 'ceiling', n: 'Concrete034', tile: 2.4, color: 0xffffff },
    plates: { t: 'MetalPlates006', tile: 2, color: 0xb5bcc2, metal: 0.35 },
    diamond: { t: 'DiamondPlate008A', tile: 1.6, color: 0xffffff, metal: 0.35 },
    rust: { t: 'Metal064', tile: 3, color: 0xe6e0d8, metal: 0.25 },
    roof_red: { c: 'roof_red', nc: 'corr', tile: 2, color: 0xffffff },
    roof_green: { c: 'roof_green', nc: 'corr', tile: 2, color: 0xffffff, metal: 0.2 },
    machine: { t: 'MetalPlates006', tile: 1.2, color: 0x56606a, metal: 0.5 },
    girder: { t: 'MetalPlates006', tile: 2, color: 0x8a96a2, metal: 0.5 },
    hazard: { hazard: true, tile: 1.5 },
    glass: { glass: true }, lamp: { emis: 0xfff4dc, ei: 1.6 }, warn: { emis: 0xff4a2a, ei: 2.2 }, screen: { emis: 0x63d8ff, ei: 1.3, screen: true }, crystal: { emis: 0xc26bff, ei: 2.0 }
  };
  const mats = {}, CAN = {};
  // painted / corrugated surfaces drawn on canvas over the light concrete photo (PaintedMetal004 is red, MetalPlates006 near black)
  async function makeCanvases() {
    if (CAN.panel) return;
    const im = new Image(); await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = DIR + 'tex/Concrete034/Concrete034_1K-JPG_Color.jpg'; });   // (img.decode() never settles in a hidden tab)
    const mk = (draw, srgb = true) => canvasTex(512, 512, (c, w, h) => draw(c, w, h), srgb);
    CAN.panel = mk((c, w, h) => { c.drawImage(im, 0, 0, w, h); c.fillStyle = 'rgba(238,242,244,.72)'; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(70,80,88,.55)'; c.fillRect(0, 0, w, 4); c.fillRect(0, 0, 4, h); c.fillRect(w / 2 - 1, 0, 2, h); c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(4, 4, w, 2);
      c.fillStyle = 'rgba(90,96,100,.6)'; for (const x of [12, w / 2 + 10, w - 12]) for (let y = 16; y < h; y += 64) { c.beginPath(); c.arc(x, y, 2.5, 0, 6.3); c.fill(); } });
    CAN.ceiling = mk((c, w, h) => { c.drawImage(im, 0, 0, w, h); c.fillStyle = 'rgba(245,244,238,.8)'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(120,122,120,.7)'; c.lineWidth = 4; for (let k = 0; k <= 4; k++) { c.beginPath(); c.moveTo(k * w / 4, 0); c.lineTo(k * w / 4, h); c.moveTo(0, k * h / 4); c.lineTo(w, k * h / 4); c.stroke(); } });
    const corr = col => mk((c, w, h) => { c.drawImage(im, 0, 0, w, h); c.fillStyle = col; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 32) { const g = c.createLinearGradient(x, 0, x + 32, 0); g.addColorStop(0, 'rgba(0,0,0,.22)'); g.addColorStop(0.5, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(0,0,0,.22)'); c.fillStyle = g; c.fillRect(x, 0, 32, h); } });
    CAN.roof_red = corr('rgba(196,82,52,.78)'); CAN.roof_green = corr('rgba(104,134,118,.78)');
    CAN.corr = mk((c, w, h) => { const d = c.createImageData(w, h); for (let x = 0; x < w; x++) { const nx = Math.cos(x / 32 * 6.283) * 0.6, l = Math.hypot(nx, 1); for (let y = 0; y < h; y++) { const k = (y * w + x) * 4; d.data[k] = (nx / l * 0.5 + 0.5) * 255; d.data[k + 1] = 128; d.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; d.data[k + 3] = 255; } } c.putImageData(d, 0, 0); }, false);
  }
  function mat(key) {
    if (mats[key]) return mats[key];
    const d = DEF[key]; let m;
    if (d.glass) m = new THREE.MeshStandardMaterial({ color: 0x9fc6d6, transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.3, depthWrite: false, side: THREE.DoubleSide });
    else if (d.emis) m = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: d.emis, emissiveIntensity: d.ei, emissiveMap: d.screen ? canvasTex(64, 64, (c) => { c.fillStyle = '#123'; c.fillRect(0, 0, 64, 64); for (let i = 0; i < 9; i++) { c.fillStyle = ['#7fe9ff', '#3aa7ff', '#9cffb0'][i % 3]; c.fillRect(6, 6 + i * 6, 10 + (i * 23) % 44, 3); } }) : null, roughness: 0.4 });
    else if (d.hazard) m = lit(new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.75 }));
    else if (d.c) m = lit(new THREE.MeshStandardMaterial({ map: CAN[d.c], normalMap: d.nc ? CAN[d.nc] : tex(d.n, 'NormalGL'), roughness: d.c === 'panel' ? 0.55 : 0.8, color: d.color, metalness: d.metal || 0 }));
    else m = lit(new THREE.MeshStandardMaterial({ map: tex(d.t, 'Color', true), normalMap: tex(d.t, 'NormalGL'), roughnessMap: tex(d.t, 'Roughness'), color: d.color, metalness: d.metal || 0, roughness: 1 }));
    m.name = 'ts:' + key; mats[key] = m; return m;
  }
  const tileOf = key => DEF[key].tile || 1;

  // per-material geometry buffers
  function Buf() { return { p: [], n: [], uv: [], vl: [], i: [] }; }
  const bufs = {};
  const bufOf = key => bufs[key] || (bufs[key] = Buf());
  // quad: 4 corners (array of [x,y,z]), normal, uv per corner (metres, divided by the tile), vl per corner
  function quad(key, P, N, UV, VL) {
    const B = bufOf(key), o = B.p.length / 3, s = 1 / tileOf(key);
    for (let k = 0; k < 4; k++) { B.p.push(P[k][0], P[k][1], P[k][2]); B.n.push(N[0], N[1], N[2]); B.uv.push(UV[k][0] * s, UV[k][1] * s); B.vl.push(VL ? VL[k][0] : 1, VL ? VL[k][1] : 0); }
    // winding: counter-clockwise seen along -N
    const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1], cy = e1[2] * e2[0] - e1[0] * e2[2], cz = e1[0] * e2[1] - e1[1] * e2[0];
    if (cx * N[0] + cy * N[1] + cz * N[2] >= 0) B.i.push(o, o + 1, o + 2, o, o + 2, o + 3); else B.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  function tri(key, P, N, UV) { const B = bufOf(key), o = B.p.length / 3, s = 1 / tileOf(key); for (let k = 0; k < 3; k++) { B.p.push(...P[k]); B.n.push(...N); B.uv.push(UV[k][0] * s, UV[k][1] * s); B.vl.push(1, 0); } const e1 = [0, 1, 2].map(a => P[1][a] - P[0][a]), e2 = [0, 1, 2].map(a => P[2][a] - P[0][a]); const c = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; if (c[0] * N[0] + c[1] * N[1] + c[2] * N[2] >= 0) B.i.push(o, o + 1, o + 2); else B.i.push(o, o + 2, o + 1); }
  // axis-aligned box into a material buffer (world-metre UVs on every face)
  function box(key, x0, y0, z0, x1, y1, z1, vl) {
    const V = vl ? [vl, vl, vl, vl] : null;
    quad(key, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], [[z0, y0], [z0, y1], [z1, y1], [z1, y0]], V);
    quad(key, [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], [-1, 0, 0], [[z0, y0], [z0, y1], [z1, y1], [z1, y0]], V);
    quad(key, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], V);
    quad(key, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], V);
    quad(key, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], V);
    quad(key, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], V);
  }
  function flushBufs(group, stats) {
    for (const key in bufs) {
      const B = bufs[key]; if (!B.i.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); g.setAttribute('vl', new THREE.Float32BufferAttribute(B.vl, 2));
      g.setIndex(B.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(B.i, 1) : new THREE.Uint16BufferAttribute(B.i, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat(key)); m.name = 'ts:' + key; if (key === 'glass') m.renderOrder = 4; group.add(m);
      stats.tris += B.i.length / 3; stats.meshes++; delete bufs[key];
    }
  }

  // ------------------------------------------------------------------ classification of voxel cells
  function classify(W, T) {
    const b = G.B, WX = W.WX, WY = W.WY, WZ = W.WZ;
    const GROUND = new Set([b.GRASS, b.DIRT, b.STONE, b.SAND, b.SANDSTONE, b.BEDROCK, b.GRAVEL, b.COBBLE]);
    const slotCell = new Set();
    for (const s of T.vis.slots) { const [x0, y0, z0, x1, y1, z1] = s.box; for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) slotCell.add(x + WX * (z + WZ * y)); }
    const topSolid = new Int16Array(WX * WZ).fill(-1);
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) for (let y = WY - 1; y >= 0; y--) if (W.solidLUT[W.get(x, y, z)]) { topSolid[x + z * WX] = y; break; }
    // terrain-like: natural ground, or a concrete / step block that is the top of its column (roads, plazas, revetment, beach steps)
    const isTerrain = (x, y, z, id) => GROUND.has(id) || ((id === b.CONCRETE || id === b.STAIRS) && topSolid[x + z * WX] === y && !slotCell.has(x + WX * (z + WZ * y)));
    // terrain height per column: top of the highest terrain block; covered columns (something built on top) sink 0.2 m out of sight
    const hgt = new Float32Array(WX * WZ), covered = new Uint8Array(WX * WZ);
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      let h = 0;
      for (let y = topSolid[x + z * WX]; y >= 0; y--) { const id = W.get(x, y, z); if (id && W.solidLUT[id] && isTerrain(x, y, z, id)) { h = y + 1; if (y !== topSolid[x + z * WX]) covered[x + z * WX] = 1; break; } }
      hgt[x + z * WX] = h;
    }
    return { GROUND, slotCell, topSolid, isTerrain, hgt, covered };
  }

  // ------------------------------------------------------------------ structure mesher (greedy, per material, max 4x4 cells per quad)
  // [Đợt 2 – A2-3] was one synchronous task over 2.36 M cells (with a new [sky, lamp] array per light lookup): now async, hands the thread back to the
  // browser every ~6 ms (the loading screen stays alive, no 300-600 ms frame), light lookups return numbers. ?noyieldmap = never yield.
  async function meshStructures(W, C) {
    const b = G.B, WX = W.WX, WY = W.WY, WZ = W.WZ, D = W.data;
    const lazy = !(G.A2 && G.A2.off('noyieldmap')); let tYield = performance.now();
    const nap = async () => { await new Promise(r => setTimeout(r, 0)); tYield = performance.now(); };
    const idx = (x, y, z) => x + WX * (z + WZ * y);
    const SKIP = new Set([b.GATE, b.STEEL_DOOR, b.WATER, 0]);
    const kindAt = (x, y, z) => {       // 0 none, 1 structure, 2 terrain
      if (x < 0 || y < 0 || z < 0 || x >= WX || y >= WY || z >= WZ) return 0;
      const id = D[idx(x, y, z)]; if (SKIP.has(id) || !W.solidLUT[id]) return 0;
      if (C.slotCell.has(idx(x, y, z))) return 3;
      return C.isTerrain(x, y, z, id) ? 2 : 1;
    };
    const opaqueStruct = (x, y, z) => { const k = kindAt(x, y, z); if (k !== 1) return false; const id = D[idx(x, y, z)]; return id !== b.GLASS; };
    const skyAtL = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= WX || y >= WY || z >= WZ) ? 15 : W.sky[idx(x, y, z)];
    const blkAtL = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= WX || y >= WY || z >= WZ) ? 0 : W.blk[idx(x, y, z)];
    const passes = (x, y, z) => { if (x < 0 || y < 0 || z < 0 || x >= WX || y >= WY || z >= WZ) return true; return !W.opaqueLUT[D[idx(x, y, z)]] || D[idx(x, y, z)] === b.GLASS; };
    const matOf = (id, d, nx, ny, nz) => {
      switch (id) {
        case b.PLASTER: return 'paint_yellow';
        case b.CONCRETE: case b.STAIRS: return 'concrete';
        case b.CONCRETE_STAIN: return 'concrete_dark';
        case b.STONEBRICK: return 'stone';
        case b.STEEL_WALL: return 'panel';
        case b.STEEL_PLATE: return d === 2 ? (skyAtL(nx, ny, nz) >= 15 ? 'plates' : 'diamond') : d === 3 ? 'ceiling' : 'concrete_dark';
        case b.RUST_METAL: return 'rust';
        case b.ROOF_TILE: return 'roof_red';
        case b.HAZARD: return 'hazard';
        case b.MACHINE: case b.CONTAINER_RED: case b.CONTAINER_BLUE: case b.CONTAINER_GREEN: return 'machine';
        case b.GIRDER: case b.PIPE: return 'girder';
        case b.GLASS: return 'glass';
        case b.CEIL_LAMP: return skyAtL(nx, ny, nz) >= 15 ? 'plates' : 'lamp';
        case b.WARN_LAMP: return 'warn';
        case b.WINDOW_LIT: return 'screen';
        case b.CRYSTAL: return 'crystal';
        default: return 'concrete';
      }
    };
    const keys = Object.keys(DEF), keyId = new Map(keys.map((k, i) => [k, i + 1]));
    const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    // faces grouped by slice: key = d * 4096 + plane
    const slices = new Map();
    for (let y = 0; y < WY; y++) for (let z = 0; z < WZ; z++) {
      if (lazy && performance.now() - tYield > 6) await nap();
      for (let x = 0; x < WX; x++) {
      if (kindAt(x, y, z) !== 1) continue;
      const id = D[idx(x, y, z)];
      for (let d = 0; d < 6; d++) {
        const [dx, dy, dz] = DIRS[d], nx = x + dx, ny = y + dy, nz = z + dz;
        const nk = kindAt(nx, ny, nz);
        if (nk === 1) { if (id === b.GLASS) { if (D[idx(nx, ny, nz)] === b.GLASS || opaqueStruct(nx, ny, nz)) continue; } else if (opaqueStruct(nx, ny, nz)) continue; }
        if (nk === 2 && ny + 1 < C.hgt[nx + nz * WX] - 1.5) continue;              // deep in the ground
        if (nk === 0 && ny < 0) continue;
        if (id === b.GLASS && nk === 2) continue;
        const a = d >> 1, plane = [x, y, z][a] + (dx + dy + dz > 0 ? 1 : 0), key = d * 4096 + plane;
        const u = a === 0 ? z : x, v = a === 1 ? z : y;
        if (!slices.has(key)) slices.set(key, []);
        slices.get(key).push(u, v, keyId.get(matOf(id, d, nx, ny, nz)));
      }
      }
    }
    const DIM = [WX, WY, WZ], mask = new Uint8Array(256 * 256);
    let faces = 0;
    for (const [key, list] of slices) {
      if (lazy && performance.now() - tYield > 6) await nap();
      const d = Math.floor(key / 4096), plane = key % 4096, a = d >> 1, s = DIRS[d][a];
      const UA = a === 0 ? 2 : 0, VA = a === 1 ? 2 : 1, NU = DIM[UA], NV = DIM[VA];
      mask.fill(0, 0, NU * NV);
      for (let k = 0; k < list.length; k += 3) mask[list[k + 1] * NU + list[k]] = list[k + 2];
      const front = plane - (s > 0 ? 0 : 1) + (s > 0 ? 0 : 0);   // a-coordinate of the cells in front of the face
      const fa = s > 0 ? plane : plane - 1;
      const cornerVL = (pu, pv) => {   // smooth light: mean of the light-passing front cells around the corner
        let sk = 0, bl = 0, n = 0;
        for (const ou of [-1, 0]) for (const ov of [-1, 0]) {
          const c = [0, 0, 0]; c[a] = fa; c[UA] = pu + ou; c[VA] = pv + ov;
          if (!passes(c[0], c[1], c[2])) continue; sk += skyF(skyAtL(c[0], c[1], c[2])); bl += lampF(blkAtL(c[0], c[1], c[2])); n++;
        }
        return n ? [sk / n, bl / n] : [0.25, 0];
      };
      void front;
      for (let v = 0; v < NV; v++) for (let u = 0; u < NU; u++) {
        const m = mask[v * NU + u]; if (!m) continue;
        let w = 1; while (w < 4 && u + w < NU && mask[v * NU + u + w] === m) w++;
        let h = 1; outer: while (h < 4 && v + h < NV) { for (let k = 0; k < w; k++) if (mask[(v + h) * NU + u + k] !== m) break outer; h++; }
        for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) mask[(v + j) * NU + u + k] = 0;
        const P = [[u, v], [u + w, v], [u + w, v + h], [u, v + h]].map(([pu, pv]) => { const c = [0, 0, 0]; c[a] = plane; c[UA] = pu; c[VA] = pv; return c; });
        const N = [0, 0, 0]; N[a] = s;
        const UV = [[u, v], [u + w, v], [u + w, v + h], [u, v + h]];
        quad(keys[m - 1], P, N, UV, [[u, v], [u + w, v], [u + w, v + h], [u, v + h]].map(([pu, pv]) => cornerVL(pu, pv)));
        faces++;
      }
    }
    return faces;
  }

  // ------------------------------------------------------------------ gable roofs over the pitched buildings (visual only)
  function roofs(T) {
    for (const B of T.vis.buildings) {
      if (!B.pitch) continue;
      const x0 = B.x0 - 0.6, x1 = B.x1 + 1.6, z0 = B.z0 - 0.6, z1 = B.z1 + 1.6, y = B.yr + 1, alongX = (x1 - x0) >= (z1 - z0);
      const span = alongX ? z1 - z0 : x1 - x0, rise = span * 0.24, key = B.wall === G.B.RUST_METAL ? 'roof_green' : 'roof_red', wall = B.wall === G.B.RUST_METAL ? 'rust' : 'paint_yellow';
      const slope = Math.hypot(span / 2, rise), len = alongX ? x1 - x0 : z1 - z0;
      if (alongX) {
        const zm = (z0 + z1) / 2;
        for (const [za, sgn] of [[z0, -1], [z1, 1]]) { const n = [0, span / 2, sgn * rise]; const l = Math.hypot(...n); quad(key, [[x0, y, za], [x1, y, za], [x1, y + rise, zm], [x0, y + rise, zm]], n.map(v => v / l), [[x0, 0], [x1, 0], [x1, slope], [x0, slope]]); }
        for (const [xa, sgn] of [[x0 + 0.6, -1], [x1 - 0.6, 1]]) tri(wall, [[xa, y, z0 + 0.6], [xa, y, z1 - 0.6], [xa, y + rise * (1 - 1.2 / span), zm]], [sgn, 0, 0], [[z0, y], [z1, y], [zm, y + rise]]);
        // underside of the eaves
        quad(key, [[x0, y - 0.02, z0], [x1, y - 0.02, z0], [x1, y - 0.02, z1], [x0, y - 0.02, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
      } else {
        const xm = (x0 + x1) / 2;
        for (const [xa, sgn] of [[x0, -1], [x1, 1]]) { const n = [sgn * rise, span / 2, 0]; const l = Math.hypot(...n); quad(key, [[xa, y, z0], [xa, y, z1], [xm, y + rise, z1], [xm, y + rise, z0]], n.map(v => v / l), [[z0, 0], [z1, 0], [z1, slope], [z0, slope]]); }
        for (const [za, sgn] of [[z0 + 0.6, -1], [z1 - 0.6, 1]]) tri(wall, [[x0 + 0.6, y, za], [x1 - 0.6, y, za], [xm, y + rise * (1 - 1.2 / span), za]], [0, 0, sgn], [[x0, y], [x1, y], [xm, y + rise]]);
        quad(key, [[x0, y - 0.02, z0], [x1, y - 0.02, z0], [x1, y - 0.02, z1], [x0, y - 0.02, z1]], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
      }
      void len;
    }
  }

  // ------------------------------------------------------------------ terrain
  function buildTerrain(W, T, C) {
    const WX = W.WX, WZ = W.WZ, K = T.KIND;
    const pos = new Float32Array(WX * WZ * 3), vl = new Float32Array(WX * WZ * 2);
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const k = x + z * WX, h = C.hgt[k] - (C.covered[k] ? 0.2 : 0);
      pos[k * 3] = x + 0.5; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z + 0.5;
      const yy = Math.min(W.WY - 1, Math.floor(C.hgt[k])), L = W.inBounds(x, yy, z) ? [W.sky[W.idx(x, yy, z)], W.blk[W.idx(x, yy, z)]] : [15, 0];
      vl[k * 2] = C.hgt[k] < T.sea + 1 ? 1 : skyF(L[0]); vl[k * 2 + 1] = lampF(L[1]);
    }
    const idx = []; for (let z = 0; z < WZ - 1; z++) for (let x = 0; x < WX - 1; x++) { const a = x + z * WX, b2 = a + 1, c = a + WX, d = c + 1; idx.push(a, c, b2, b2, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('vl', new THREE.BufferAttribute(vl, 2));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    // kind weights per column: r sand, g grass, b concrete, a coral (linear filtered = soft 1 m transitions)
    const kd = new Uint8Array(WX * WZ * 4);
    for (let k = 0; k < WX * WZ; k++) { const kk = T.vis.kind[k]; kd[k * 4] = (kk === K.SAND || kk === K.WET) ? 255 : 0; kd[k * 4 + 1] = kk === K.GRASS ? 255 : 0; kd[k * 4 + 2] = kk === K.CONC ? 255 : 0; kd[k * 4 + 3] = kk === K.CORAL ? 255 : 0; }
    const kt = new THREE.DataTexture(kd, WX, WZ, THREE.RGBAFormat); kt.magFilter = kt.minFilter = THREE.LinearFilter; kt.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, normalMap: tex('Ground054', 'NormalGL'), normalScale: new THREE.Vector2(0.6, 0.6) });
    const U = { tSand: { value: tex('Ground054', 'Color', true) }, tGrass: { value: tex('Grass004', 'Color', true) }, tConc: { value: tex('Concrete034', 'Color', true) }, tKind: { value: kt }, uLamp: LAMP };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 vl; varying vec2 vVL; varying vec3 vWP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVL = vl; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_NORMALMAP\nvNormalMapUv = (modelMatrix * vec4(position, 1.0)).xz / 4.0;\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vVL; varying vec3 vWP; uniform float uLamp; uniform sampler2D tSand, tGrass, tConc, tKind;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 p = vWP.xz;
          vec4 kw = texture2D(tKind, p / 192.0);
          float br = 0.5 + 0.5 * sin(p.x * 0.093 + sin(p.y * 0.071) * 2.3) * sin(p.y * 0.083 + 1.7);
          kw.g *= smoothstep(0.15, 0.55, kw.g + (br - 0.5) * 0.5);
          vec3 cs = texture2D(tSand, p / 4.0).rgb; cs = mix(cs, vec3(dot(cs, vec3(0.3, 0.59, 0.11))), 0.45) * vec3(1.42, 1.38, 1.27) * mix(1.03, 0.94, br);
          vec3 cg = texture2D(tGrass, p / 3.0).rgb * mix(vec3(0.95, 1.05, 0.85), vec3(1.08, 1.0, 0.8), br);
          vec3 cc = texture2D(tConc, p / 3.0).rgb * vec3(0.93, 0.92, 0.9);
          vec3 co = texture2D(tSand, p / 6.7).rgb * mix(vec3(0.42, 0.40, 0.33), vec3(0.62, 0.42, 0.40), br);
          float sw = kw.r + kw.g + kw.b + kw.a + 1e-4;
          vec3 tc = (cs * kw.r + cg * kw.g + cc * kw.b + co * kw.a) / sw;
          tc *= mix(0.7, 1.0, smoothstep(11.1, 12.1, vWP.y));
          tc = mix(tc, tc * vec3(0.62, 0.9, 0.88), smoothstep(10.9, 9.0, vWP.y));
          diffuseColor.rgb *= tc;
          vec3 tsBase = diffuseColor.rgb; diffuseColor.rgb *= 0.3 + 0.7 * vVL.x;`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tsBase * vVL.y * uLamp;');
    };
    m.customProgramCacheKey = () => 'ts-terrain';
    const mesh = new THREE.Mesh(g, m); mesh.name = 'ts:terrain'; mesh.receiveShadow = true;
    return mesh;
  }

  // ------------------------------------------------------------------ sea
  function waterNormalTex() {
    const N = 256, hgt = new Float32Array(N * N), P = Math.PI * 2 / N;
    const waves = [[3, 1, 1.0, 0.3], [1, 4, 0.8, 1.1], [5, -2, 0.5, 2.0], [-7, 3, 0.35, 0.7], [9, 8, 0.2, 2.6], [2, -11, 0.18, 1.9]];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let h = 0; for (const [a, b2, amp, ph] of waves) h += amp * Math.sin((a * x + b2 * y) * P + ph); hgt[y * N + x] = h; }
    return canvasTex(N, N, (c) => { const im = c.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = hgt[y * N + (x + 1) % N] - hgt[y * N + (x + N - 1) % N], dy = hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x]; const l = Math.hypot(dx, dy, 1.6), k = (y * N + x) * 4; im.data[k] = (-dx / l * 0.5 + 0.5) * 255; im.data[k + 1] = (-dy / l * 0.5 + 0.5) * 255; im.data[k + 2] = (1.6 / l * 0.5 + 0.5) * 255; im.data[k + 3] = 255; } c.putImageData(im, 0, 0); }, false);
  }
  function buildSea(W, T, C, game) {
    const WX = W.WX, WZ = W.WZ, sea = T.sea + 0.9, dd = new Uint8Array(WX * WZ * 4);
    for (let k = 0; k < WX * WZ; k++) { const d = Math.max(0, sea - C.hgt[k]); dd[k * 4] = Math.min(255, d * 20); dd[k * 4 + 3] = 255; }
    const dt = new THREE.DataTexture(dd, WX, WZ, THREE.RGBAFormat); dt.magFilter = dt.minFilter = THREE.LinearFilter; dt.needsUpdate = true;
    const nt = waterNormalTex(); nt.repeat.set(1600 / 9, 1600 / 9);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, roughness: 0.06, metalness: 0.0, normalMap: nt, normalScale: new THREE.Vector2(0.32, 0.32), depthWrite: false });
    const U = { tDepth: { value: dt }, uTime: { value: 0 }, uSky: { value: new THREE.Color(0x9cc8d8) } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform sampler2D tDepth; uniform float uTime; uniform vec3 uSky;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 duv = vWP.xz / 192.0; float dep = 14.0;
          if (duv.x > 0.003 && duv.y > 0.003 && duv.x < 0.997 && duv.y < 0.997) dep = texture2D(tDepth, duv).r * 12.75;
          vec3 wc = mix(vec3(0.33, 0.88, 0.80), vec3(0.06, 0.60, 0.68), smoothstep(0.4, 2.6, dep));
          wc = mix(wc, vec3(0.03, 0.27, 0.45), smoothstep(2.6, 7.5, dep));
          diffuseColor.rgb = wc; diffuseColor.a = mix(0.42, 0.96, smoothstep(0.3, 6.5, dep));
          float foam = smoothstep(0.45, 0.05, dep) * (0.55 + 0.45 * sin(uTime * 1.7 + vWP.x * 0.9 + vWP.z * 0.7));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.98, 0.97), foam * 0.75); diffuseColor.a = max(diffuseColor.a, foam * 0.85);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
          totalEmissiveRadiance += uSky * fres * 0.6;`);
    };
    m.customProgramCacheKey = () => 'ts-sea';
    const g = new THREE.PlaneGeometry(1600, 1600, 1, 1); g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, m); mesh.position.set(96, sea, 96); mesh.renderOrder = 3; mesh.name = 'ts:sea';
    return { mesh, U, nt };
  }

  // ------------------------------------------------------------------ story cells drawn per cell (bars, the deep steel door)
  function dynCells(W, id, buildCell, material, name) {
    const b = G.B, cells = [];
    for (let y = 0; y < W.WY; y++) for (let z = 0; z < W.WZ; z++) for (let x = 0; x < W.WX; x++) if (W.get(x, y, z) === id) cells.push({ x, y, z });
    if (!cells.length) return null;
    const p = [], n = [], uv = [], ix = [];
    const boxP = (x0, y0, z0, x1, y1, z1, uvf) => {
      const F = [[[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]], [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0]], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]],
        [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]], [[x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [0, 0, 1]], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1]]];
      for (const f of F) { const o = p.length / 3; for (let k = 0; k < 4; k++) { p.push(...f[k]); n.push(...f[4]); const t = uvf ? uvf(f[k], f[4]) : [0, 0]; uv.push(t[0], t[1]); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    };
    for (const c of cells) { c.v0 = p.length / 3; buildCell(c, boxP); c.v1 = p.length / 3; c.on = true; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    // faces must point outwards: fix winding per quad from its normal
    { const P = g.attributes.position.array, I = g.index.array, N = g.attributes.normal.array; for (let t = 0; t < I.length; t += 3) { const a = I[t], b2 = I[t + 1], c = I[t + 2]; const e1 = [0, 1, 2].map(k => P[b2 * 3 + k] - P[a * 3 + k]), e2 = [0, 1, 2].map(k => P[c * 3 + k] - P[a * 3 + k]); const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; if (cr[0] * N[a * 3] + cr[1] * N[a * 3 + 1] + cr[2] * N[a * 3 + 2] < 0) { I[t + 1] = c; I[t + 2] = b2; } } }
    g.computeBoundingSphere();
    const orig = g.attributes.position.array.slice(), mesh = new THREE.Mesh(g, material); mesh.name = name;
    void b;
    return {
      mesh, cells,
      update() {
        let ch = false; const P = g.attributes.position.array;
        for (const c of cells) {
          const on = W.get(c.x, c.y, c.z) === id; if (on === c.on) continue; c.on = on; ch = true;
          for (let v = c.v0; v < c.v1; v++) for (let k = 0; k < 3; k++) P[v * 3 + k] = on ? orig[v * 3 + k] : orig[c.v0 * 3 + k];
        }
        if (ch) g.attributes.position.needsUpdate = true;
      }
    };
  }
  function barsCell(W) {
    return (c, boxP) => {
      const G2 = G.B.GATE, alongZ = W.get(c.x, c.y, c.z - 1) === G2 || W.get(c.x, c.y, c.z + 1) === G2 || W.isSolid(c.x, c.y, c.z - 1);
      const t = 0.035;
      for (const o of [0.17, 0.5, 0.83]) alongZ ? boxP(c.x + 0.5 - t, c.y, c.z + o - t, c.x + 0.5 + t, c.y + 1, c.z + o + t) : boxP(c.x + o - t, c.y, c.z + 0.5 - t, c.x + o + t, c.y + 1, c.z + 0.5 + t);
      const strap = (y0, y1) => alongZ ? boxP(c.x + 0.44, y0, c.z, c.x + 0.56, y1, c.z + 1) : boxP(c.x, y0, c.z + 0.44, c.x + 1, y1, c.z + 0.56);
      if (W.get(c.x, c.y + 1, c.z) !== G2) strap(c.y + 0.9, c.y + 1);
      if (W.get(c.x, c.y - 1, c.z) !== G2) strap(c.y, c.y + 0.1);
      if ((c.y % 3) === 1) strap(c.y + 0.45, c.y + 0.53);
    };
  }
  function doorTex() {
    return canvasTex(1024, 576, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#59616a'); g.addColorStop(1, '#3a4047'); c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 6; for (let x = 0; x <= w; x += w / 15) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = 0; y <= h; y += h / 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      c.fillStyle = 'rgba(255,255,255,.08)'; for (let x = 8; x < w; x += w / 15) for (let y = 8; y < h; y += h / 8) { c.fillRect(x, y, w / 15 - 16, 4); }
      c.fillStyle = '#9aa3ab'; for (let x = 12; x < w; x += 34) for (const y of [10, h / 2 - 4, h - 18]) { c.beginPath(); c.arc(x, y, 3, 0, 6.3); c.fill(); }
      c.fillStyle = '#1b1d20'; c.fillRect(w / 2 - 6, 0, 12, h);
      c.save(); c.beginPath(); c.rect(0, h - 72, w, 72); c.clip(); c.fillStyle = '#e8b81e'; c.fillRect(0, h - 72, w, 72); c.fillStyle = '#1b1b1d'; for (let x = -80; x < w + 80; x += 80) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 40, h); c.lineTo(x + 112, h - 72); c.lineTo(x + 72, h - 72); c.fill(); } c.restore();
      c.fillStyle = '#d23a2a'; c.font = 'bold 52px Arial'; c.textAlign = 'center'; c.fillText('KHU VỰC CẤM · RESTRICTED', w / 2, 120);
      c.fillStyle = '#d9dee2'; c.font = 'bold 38px Arial'; c.fillText('PHÒNG MÀN HÌNH  —  TẦNG SÂU E', w / 2, 180);
    });
  }
  function doorCell(d0) {   // UVs: front/back faces map the whole door picture (x131-145, y2-9), sides a dark strip
    return (c, boxP) => boxP(c.x, c.y, c.z + 0.08, c.x + 1, c.y + 1, c.z + 0.92, (P, N) => N[2] !== 0 ? [(N[2] > 0 ? (d0.x1 + 1 - P[0]) : (P[0] - d0.x0)) / (d0.x1 + 1 - d0.x0), (P[1] - d0.y0) / (d0.y1 + 1 - d0.y0)] : [0.5, 0.995]);
  }

  // ------------------------------------------------------------------ helipad, flag, stele
  function helipadMesh(s) {
    const [x0, y0, z0, x1, y1, z1] = s.box, w = x1 + 1 - x0, d = z1 + 1 - z0;
    const t = canvasTex(1024, 1024, (c, W2, H) => {
      c.fillStyle = '#7b7d7c'; c.fillRect(0, 0, W2, H); for (let i = 0; i < 9000; i++) { const v = 100 + Math.random() * 40 | 0; c.fillStyle = `rgba(${v},${v},${v},.35)`; c.fillRect(Math.random() * W2, Math.random() * H, 3, 3); }
      c.strokeStyle = '#3b3d3e'; c.lineWidth = 3; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(k * W2 / 4, 0); c.lineTo(k * W2 / 4, H); c.moveTo(0, k * H / 4); c.lineTo(W2, k * H / 4); c.stroke(); }
      c.strokeStyle = '#f2f2ee'; c.lineWidth = 26; c.strokeRect(40, 40, W2 - 80, H - 80);
      c.strokeStyle = '#f0c419'; c.lineWidth = 34; c.beginPath(); c.arc(W2 / 2, H / 2, 330, 0, 6.3); c.stroke();
      c.fillStyle = '#f2f2ee'; c.fillRect(W2 / 2 - 170, H / 2 - 220, 80, 440); c.fillRect(W2 / 2 + 90, H / 2 - 220, 80, 440); c.fillRect(W2 / 2 - 90, H / 2 - 40, 180, 80);
    });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, normalMap: tex('Concrete034', 'NormalGL'), normalScale: new THREE.Vector2(0.4, 0.4) }));
    top.rotation.x = -Math.PI / 2; top.position.set(x0 + w / 2, y1 + 1.005, z0 + d / 2);
    box('concrete_dark', x0, y0, z0, x1 + 1, y1 + 0.995, z1 + 1);
    // edge lights
    const L = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0x9cff7a }), 32); let k = 0; const M = new THREE.Matrix4();
    for (let i = 0; i < 8; i++) { const f = (i + 0.5) / 8; for (const [x, z] of [[x0 + 0.5, z0 + f * d], [x1 + 0.5, z0 + f * d], [x0 + f * w, z0 + 0.5], [x0 + f * w, z1 + 0.5]]) L.setMatrixAt(k++, M.makeTranslation(x, y1 + 1.05, z)); }
    L.name = 'ts:padLights'; const g = new THREE.Group(); g.add(top, L); return g;
  }
  function vnFlagTex() { return canvasTex(384, 256, (c) => { c.fillStyle = '#da251d'; c.fillRect(0, 0, 384, 256); const cx = 192, cy = 128, R = 76, r = R * 0.382; c.fillStyle = '#ffff00'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } c.closePath(); c.fill(); }); }
  function steleTex() {
    return canvasTex(512, 1024, (c, w, h) => {
      c.fillStyle = '#77736d'; c.fillRect(0, 0, w, h); for (let i = 0; i < 14000; i++) { const v = 90 + Math.random() * 70 | 0; c.fillStyle = `rgba(${v},${v - 4},${v - 8},.3)`; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      c.strokeStyle = '#4c4945'; c.lineWidth = 10; c.strokeRect(26, 26, w - 52, h - 52);
      const eng = (t, y, size) => { c.font = 'bold ' + size + 'px "Times New Roman", serif'; c.textAlign = 'center'; c.fillStyle = 'rgba(0,0,0,.55)'; c.fillText(t, w / 2 + 3, y + 3, w - 80); c.fillStyle = '#e9c45a'; c.fillText(t, w / 2, y, w - 80); };
      // small flag emblem
      c.fillStyle = '#c92a20'; c.fillRect(w / 2 - 60, 80, 120, 80); c.fillStyle = '#ffde00'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 11 : 29; c.lineTo(w / 2 + Math.cos(a) * rr, 120 + Math.sin(a) * rr); } c.fill();
      eng('CỘNG HÒA XÃ HỘI CHỦ NGHĨA', 260, 30); eng('VIỆT NAM', 310, 46); eng('QUẦN ĐẢO', 470, 54); eng('TRƯỜNG', 600, 104); eng('SA', 720, 120);
      eng('BIA CHỦ QUYỀN', 860, 40);
    });
  }

  // ------------------------------------------------------------------ the map
  const TS = {
    flags: [], t: 0, ready: null, stats: null,
    build(game, W) {
      if (!G.EnvMap || !G.EnvMap.enabled || !W || W.tsMap) return null; W.tsMap = true;
      this.ready = this._build(game, W).catch(e => { console.error('[truongsa_map]', e); throw e; });
      return this.ready;
    },
    async _build(game, W) {
      const T = G.P4_TRUONGSA, t0 = performance.now(), st = { tris: 0, meshes: 0 };
      this.game = game; this.W = W;
      const holder = G.EnvMap.attach(W, { hideVoxels: true }), grp = new THREE.Group(); grp.name = 'truongsa visual'; holder.add(grp);
      /* [Đợt 2 – A2-3] game.js (resetTruongSaWorld) used to relight the same data right after this: the fingerprint makes the second pass a no-op */
      if (G.game && G.game.a2Light) G.game.a2Light(W); else W.computeLightAll();
      await makeCanvases();
      const C = this.C = classify(W, T);
      // terrain + sea
      const terr = buildTerrain(W, T, C); grp.add(terr); st.tris += (WX => (WX - 1) * (WX - 1) * 2)(W.WX); st.meshes++;
      const sea = this.sea = buildSea(W, T, C, game); grp.add(sea.mesh); st.meshes++;
      if (game.oceanTruongSa && game.oceanTruongSa.children[0]) game.oceanTruongSa.children[0].visible = false;   // our sea replaces the ring
      // structures + roofs + helipad / stele boxes
      st.faces = await meshStructures(W, C); roofs(T);
      for (const s of T.vis.slots) if (s.kind === 'helipad') grp.add(helipadMesh(s));
      for (const s of T.vis.slots) if (s.kind === 'bench') { const [x0, y0, z0, x1, , z1] = s.box; box('machine', x0 + 0.08, y0, z0 + 0.12, x1 + 0.92, y0 + 0.84, z1 + 0.88); box('panel', x0, y0 + 0.84, z0, x1 + 1, y0 + 0.92, z1 + 1); }
      for (const s of T.vis.slots) if (s.kind === 'stele') {
        const [x0, y0, z0, x1, y1, z1] = s.box; box('stone', x0 + 0.15, y0, z0 - 0.2, x1 + 0.85, y1 + 1.35, z1 + 1.2);
        const f = new THREE.Mesh(new THREE.PlaneGeometry(z1 + 1.4 - z0, y1 + 1.35 - y0), new THREE.MeshStandardMaterial({ map: steleTex(), roughness: 0.7 }));
        f.rotation.y = -Math.PI / 2; f.position.set(x0 + 0.14, (y0 + y1 + 1.35) / 2, (z0 + z1 + 1) / 2); grp.add(f);
        box('concrete', x0 - 0.05, y1 + 1.35, z0 - 0.35, x1 + 1.05, y1 + 1.55, z1 + 1.35);
      }
      flushBufs(grp, st);
      // flag of Viet Nam on its pole
      const fp = T.vis.slots.find(s => s.kind === 'flagpole');
      if (fp) {
        const [x0, y0, z0, , y1] = fp.box, x = x0 + 0.5, z = z0 + 0.5, h = y1 + 1 - y0 + 1.5;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, h, 12), new THREE.MeshStandardMaterial({ color: 0xdedbd2, metalness: 0.6, roughness: 0.35 })); pole.position.set(x, y0 + h / 2, z); grp.add(pole);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshStandardMaterial({ color: 0xe2b23a, metalness: 0.8, roughness: 0.3 })); knob.position.set(x, y0 + h + 0.08, z); grp.add(knob);
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.8, 16, 8), new THREE.MeshStandardMaterial({ map: vnFlagTex(), side: THREE.DoubleSide, roughness: 0.8 }));
        cloth.position.set(x, y0 + h - 1.0, z - 1.38); cloth.rotation.y = Math.PI / 2; grp.add(cloth);
        this.flags.push({ cloth, base: cloth.geometry.attributes.position.array.slice() });
      }
      // story cells
      const barMat = new THREE.MeshStandardMaterial({ color: 0x2f3439, metalness: 0.75, roughness: 0.38 });
      this.bars = dynCells(W, G.B.GATE, barsCell(W), barMat, 'ts:bars'); if (this.bars) grp.add(this.bars.mesh);
      const dc = []; for (let y = 0; y < W.WY; y++) for (let z = 0; z < W.WZ; z++) for (let x = 0; x < W.WX; x++) if (W.get(x, y, z) === G.B.STEEL_DOOR) dc.push([x, y, z]);
      if (dc.length) {
        const d0 = { x0: Math.min(...dc.map(c => c[0])), x1: Math.max(...dc.map(c => c[0])), y0: Math.min(...dc.map(c => c[1])), y1: Math.max(...dc.map(c => c[1])) };
        this.door = dynCells(W, G.B.STEEL_DOOR, doorCell(d0), new THREE.MeshStandardMaterial({ map: doorTex(), metalness: 0.55, roughness: 0.45, emissive: 0x111418 }), 'ts:door'); grp.add(this.door.mesh);
      }
      st.meshMs = Math.round(performance.now() - t0);
      // models
      const items = this.items(W, T, C);
      st.models = await G.EnvMap.addModels(W, items, { name: 'truongsa', hideVoxels: true });
      // the patrol boat bobs on the swell
      this.boat = []; holder.traverse(o => { if (!o.isInstancedMesh) return; if (/patrol_boat/.test(o.name)) this.boat.push(o); if (/solar_(panel|flat)/.test(o.name)) o.material.side = THREE.DoubleSide; });   // the panel faces are one-sided
      st.ms = Math.round(performance.now() - t0); this.stats = st;
      console.log('[truongsa_map]', st);
      return st;
    },
    // ---------------------------------------------------------------- model placement
    items(W, T, C) {
      const M = [], add = (f, x, y, z, o) => M.push(Object.assign({ file: DIR + f + '.glb', x, y, z }, o || {}));
      const WX = W.WX, K = T.KIND, hAt = (x, z) => C.hgt[Math.floor(x) + Math.floor(z) * WX];
      // slots: model drawn over a voxel box
      for (const s of T.vis.slots) {
        const [x0, y0, z0, x1, y1, z1] = s.box, cx = (x0 + x1 + 1) / 2, cz = (z0 + z1 + 1) / 2;
        if (s.kind === 'container_red') add('container_red', cx, y0, cz, { fitH: 2.7, yaw: s.yaw || 0, collide: false });
        else if (s.kind === 'container') add('container', cx, y0, cz, { fitH: 2.35, yaw: s.yaw || 0, collide: false });
        else if (s.kind === 'water_tower') add('water_tower', cx, y0, cz, { fitH: 9, collide: false });
        else if (s.kind === 'container_building') add('container_building', cx, y0, cz, { fitH: 5, collide: false });
        else if (s.kind === 'lighthouse') add('lighthouse', cx, y0, cz, { fitH: 14, collide: false });
        else if (s.kind === 'rack') add('server_rack', cx, y0, cz, { fitH: 2.1, yaw: s.yaw || 0, collide: false });
        else if (s.kind === 'dock') { const len = x1 + 1 - x0, sc = len / 2 / 21.7; for (let k = 0; k < 2; k++) add('dock_long', x0 + len * (k + 0.5) / 2, y1 + 1 - 4.01 * sc + 0.02, cz, { scale: sc, yaw: Math.PI / 2, collide: false }); }   // deck plane of the model: 4.01 above its base
      }
      // pier props + the patrol boat
      add('patrol_boat', 16, T.sea - 0.75, 132.6, { fitH: 3, yaw: Math.PI / 2, collide: false });
      for (const x of [12, 18, 24]) add('lifebuoy', x, 12.05, 139.85, { fitH: 0.75, yaw: 0, collide: false });
      add('fuel_drum', 29, hAt(29, 140), 140.5, { fitH: 0.9 }); add('fuel_drum', 30, hAt(30, 141.3), 141.3, { fitH: 0.9 }); add('gas_can', 28.4, hAt(28.4, 141.6), 141.6, { fitH: 0.45, yaw: 0.6 });
      add('wooden_crate', 30.5, hAt(30.5, 133), 133, { fitH: 0.8, yaw: 0.3 }); add('military_crate', 29.2, hAt(29.2, 132.4), 132.4, { fitH: 0.5, yaw: 1.2 });
      // helipad + beach defence
      add('sandbag_trench', 34, hAt(34, 146), 146, { fitH: 1.1, yaw: Math.PI / 4 }); add('sandbag_trench', 51.8, 15, 146.2, { fitH: 1.1, yaw: -Math.PI / 4 });
      add('sandbag_small', 52.5, 15, 162.3, { fitH: 0.9, yaw: 0.2 });
      add('security_light', 50.5, 15, 147.5, { fitH: 0.6, collide: false });
      // gate plaza (Khu C)
      add('traffic_barrier', 95, 16, 52.6, { fitH: 1.0, yaw: Math.PI / 2 }); add('traffic_barrier', 95, 16, 61.4, { fitH: 1.0, yaw: Math.PI / 2 });
      add('sandbag_trench', 98.5, 15, 50.5, { fitH: 1.1, yaw: Math.PI / 2 }); add('sandbag_trench', 98.5, 15, 64.5, { fitH: 1.1, yaw: Math.PI / 2 });
      add('security_camera', 92.9, 21, 52.5, { fitH: 0.45, yaw: Math.PI / 2, collide: false }); add('security_camera', 92.9, 21, 61.5, { fitH: 0.45, yaw: Math.PI / 2, collide: false });
      add('radio_tower', 70, 15, 40, { fitH: 28 });
      add('generator', 81, 15, 46, { fitH: 0.7 }); add('propane_tank', 83, 15, 46, { fitH: 1.2 });
      for (let x = 40; x <= 80; x += 3.6) add('metal_fence', x, 15, 47.5, { fitH: 2.4 });
      // laboratory interior
      for (const s of T.vis.slots) if (s.kind === 'bench') for (let x = s.box[0] + 0.8; x < s.box[3] + 1; x += 1.6) for (const [z, yw] of [[s.box[2] + 0.45, Math.PI], [s.box[5] + 0.55, 0]]) add('monitor', x, s.box[1] + 0.92, z, { fitH: 0.42, yaw: yw, collide: false });
      for (const [x, z] of [[50, 72.5], [54, 72.5], [66, 72.5], [70, 72.5], [50, 92], [54, 92], [66, 93.5], [70, 93.5]]) {
        add('lab_desk', x, 15, z, { fitH: 0.8, yaw: z < 80 ? 0 : Math.PI }); add('monitor', x + 0.3, 15.79, z, { fitH: 0.45, yaw: z < 80 ? Math.PI : 0, collide: false });
      }
      add('pipes', 76.5, 15, 90, { fitH: 2.6, yaw: -Math.PI / 2, collide: false }); add('metal_rack', 76.8, 15, 76, { fitH: 1.9, yaw: -Math.PI / 2 });
      add('water_tank', 74, 15, 95, { fitH: 2.2 });
      // lab + hall roofs
      for (const [x, z] of [[44, 70], [44, 92], [72, 70], [72, 92]]) add('aircon', x, 23, z, { fitH: 0.9, yaw: rnd() * 6 });
      add('roof_antenna', 60, 23, 82, { fitH: 3.2, collide: false }); add('satellite_dish', 50, 23, 80, { fitH: 1.4, yaw: 2.4, collide: false });
      for (let x = 110; x <= 162; x += 3) for (const z of [44, 47, 50]) add('solar_flat', x, 28, z, { scale: 1.1, yaw: 0, collide: false });
      for (const [x, z, f] of [[120, 92, 'satellite_dish'], [158, 80, 'satellite_dish'], [112, 70, 'roof_antenna'], [166, 60, 'roof_antenna']]) add(f, x, 28, z, { fitH: f === 'satellite_dish' ? 2 : 3.4, yaw: 2.2, collide: false });
      for (const [x, z] of [[130, 98], [146, 98], [168, 70]]) add('aircon', x, 28, z, { fitH: 0.9, yaw: 1.57 });
      // hall interior: pipes and tanks on the east wall, generator by the lift
      for (const z of [46, 60, 104 - 18]) add('pipes', 168.4, 15, z, { fitH: 3, yaw: Math.PI / 2, collide: false });
      add('generator', 162, 15, 97, { fitH: 0.7 }); add('propane_tank', 166, 15, 99, { fitH: 1.2 }); add('propane_tank', 167.5, 15, 99, { fitH: 1.2 });
      // deep chamber: server racks behind the arena ring, pipes
      for (let x = 118; x <= 158; x += 2.2) { if (Math.abs(x - 138) < 6) continue; add('server_rack', x, 2, 42.6, { fitH: 2.1, collide: false }); }
      for (const x of [112, 162]) add('pipes', x, 2, 96, { fitH: 3, collide: false });
      // detention: a cage in a west cell, crates in the rear corridor
      add('jail', 41.5, 15, 118.2, { fitH: 2.2, collide: false });
      add('military_crate', 58.8, 15, 109, { fitH: 0.5 }); add('military_crate', 58.8, 15, 110, { fitH: 0.5, yaw: 0.4 });
      add('security_camera', 47, 18.6, 106.2, { fitH: 0.4, yaw: Math.PI, collide: false });
      // barracks + warehouse + yard
      for (const z of [112, 123, 127, 138]) for (const x of [74]) add('aircon', x, 15, z + (z === 112 || z === 127 ? -0.3 : 1.3), { fitH: 0.85, yaw: z === 112 || z === 127 ? Math.PI : 0 });
      add('water_tank', 100, 15, 120, { fitH: 3.4 }); add('water_tank', 100, 15, 132, { fitH: 3.4 });
      for (const z of [118, 126, 134]) { add('metal_rack', 106.2, 15, z, { fitH: 1.9, yaw: Math.PI / 2 }); add('metal_rack', 128.2, 15, z + 1, { fitH: 1.9, yaw: -Math.PI / 2 }); }
      for (const [x, z, f] of [[112, 128, 'wooden_crate'], [113, 128.9, 'wooden_crate'], [112.5, 128.4, 'military_crate'], [118, 131, 'military_crate'], [119, 131.8, 'military_crate'], [121, 126, 'fuel_drum'], [122, 126.7, 'fuel_drum'], [121.4, 127.6, 'barrel_03'], [124, 133, 'jerrycan'], [116, 133.5, 'propane_tank']]) add(f, x, 15, z, { fitH: f === 'wooden_crate' ? 0.8 : f === 'military_crate' ? 0.5 : f === 'propane_tank' ? 1.2 : f === 'jerrycan' ? 0.4 : 0.9, yaw: rnd() * 3 });
      add('jail', 124.5, 15, 118, { fitH: 2.4, collide: false });
      add('roller_door', 108, 15, 112.85, { fitH: 3, yaw: Math.PI, collide: false }); add('roller_door', 124.5, 15, 112.85, { fitH: 3, yaw: Math.PI, collide: false });
      add('generator', 132, 15, 113, { fitH: 0.7 }); add('generator', 133.2, 15, 113, { fitH: 0.7 });
      for (let x = 132; x <= 170; x += 3.6) { if (x > 148 && x < 156) continue; add('barrier_large', x, 15, 111.6, { fitH: 2.4 }); }
      for (const x of [150, 154]) add('jersey_barrier', x, 15, 111.6, { fitH: 1.0 });
      // south of the main road: solar field, radar station, wind turbines
      for (let x = 99; x <= 133; x += 3) for (const z of [151, 154.5, 158]) add('solar_panel', x, 15, z, { fitH: 1.7, yaw: 0 });
      add('radar_dish', 146.5, 15, 155, { fitH: 4.5, yaw: 0.6 }); add('satellite_dish', 141.5, 15, 151, { fitH: 1.5, yaw: 2.6 }); add('satellite_dish', 151, 15, 158.5, { fitH: 1.5, yaw: 0.4 });
      add('generator', 142, 15, 158.5, { fitH: 0.7 }); add('antenna', 151.5, 15, 150.5, { fitH: 3, collide: false });
      for (const [x, z] of [[166, 166], [177, 148], [177, 120]]) add('wind_turbine', x, 15, z, { fitH: 18, yaw: Math.PI / 2 });
      add('jersey_barrier', 60.5, 15, 126, { fitH: 1.0, yaw: Math.PI / 2 }); add('jersey_barrier', 68.6, 15, 126, { fitH: 1.0, yaw: Math.PI / 2 });
      add('jersey_barrier', 60.5, 15, 131, { fitH: 1.0, yaw: Math.PI / 2 }); add('jersey_barrier', 68.6, 15, 131, { fitH: 1.0, yaw: Math.PI / 2 });
      // ---- vegetation + shore rocks (deterministic)
      seed = 20261126;
      const keep = [[58, 156, 7], [37.5, 163.5, 15], [43, 170, 9], [89.5, 58.5, 4], [46.5, 103.5, 4], [95.5, 80.5, 6]];
      const free = (x, z, r) => {
        if (keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr)) return false;
        if (x > 32 && x < 54 && z > 144) return false;                                  // helicopter approach (ch6)
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          const xx = Math.floor(x) + dx, zz = Math.floor(z) + dz; if (xx < 1 || zz < 1 || xx >= WX - 1 || zz >= W.WZ - 1) return false;
          const k = xx + zz * WX; if (T.vis.kind[k] === K.CONC || C.covered[k]) return false;
          const h = C.hgt[k]; for (let y = h; y < h + 6; y++) if (W.isSolid(xx, y, zz)) return false;
        }
        return true;
      };
      const palms = ['palm_a', 'palm_b', 'palm_c', 'palm_a', 'palm_b', 'coconut_palm'];
      let np = 0, nb = 0, nr = 0;
      for (let tries = 0; tries < 9000 && np < 78; tries++) {
        const x = 6 + rnd() * 180, z = 6 + rnd() * 180, k = Math.floor(x) + Math.floor(z) * WX, h = C.hgt[k], kd = T.vis.kind[k];
        if (h < 13 || (kd !== K.SAND && kd !== K.GRASS) || !free(x, z, 2)) continue;
        if (h >= 15 && rnd() < 0.55) continue;                                           // fewer inland, most along the beach
        const f = palms[Math.floor(rnd() * palms.length)];
        add(f, x, h - 0.05, z, { fitH: f === 'coconut_palm' ? 9 + rnd() * 3 : 6 + rnd() * 3.5, yaw: rnd() * 6.283, collide: true, tag: 'veg' }); np++;
        if (rnd() < 0.5) { add(rnd() < 0.85 ? 'bushes' : 'shrub_03', x + 1.6 * (rnd() - 0.5) * 2, h - 0.05, z + 1.6 * (rnd() - 0.5) * 2, { fitH: 0.8 + rnd() * 0.6, yaw: rnd() * 6.283, collide: false }); nb++; }
      }
      for (let tries = 0; tries < 6000 && nb < 70; tries++) {
        const x = 6 + rnd() * 180, z = 6 + rnd() * 180, k = Math.floor(x) + Math.floor(z) * WX, h = C.hgt[k];
        if (h < 14 || T.vis.kind[k] !== K.GRASS || !free(x, z, 1)) continue;
        add(rnd() < 0.85 ? 'bushes' : 'shrub_03', x, h - 0.05, z, { fitH: 0.7 + rnd() * 0.7, yaw: rnd() * 6.283, collide: false }); nb++;
      }
      for (let tries = 0; tries < 9000 && nr < 46; tries++) {
        const x = 4 + rnd() * 184, z = 4 + rnd() * 184, k = Math.floor(x) + Math.floor(z) * WX, h = C.hgt[k];
        if (h > 11.6 || h < 7.5) continue;
        if (keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr) || (x > 6 && x < 30 && z > 126 && z < 142)) continue;
        add(rnd() < 0.5 ? 'rock_07' : 'rock_09', x, h - 0.25, z, { fitH: 0.7 + rnd() * 1.6, yaw: rnd() * 6.283, collide: false, tag: 'rock' }); nr++;
      }
      this.veg = { palms: np, bushes: nb, rocks: nr };
      return M;
    },
    update(dt) {
      this.t += dt; const t = this.t;
      if (this.bars) this.bars.update(); if (this.door) this.door.update();
      if (this.sea) { this.sea.U.uTime.value = t; this.sea.nt.offset.set(t * 0.012, t * 0.007); if (this.game) this.sea.U.uSky.value.copy(this.game.skyColor); }
      for (const f of this.flags) { const a = f.cloth.geometry.attributes.position, b = f.base; for (let i = 0; i < a.count; i++) { const x = b[i * 3] + 1.35; a.array[i * 3 + 2] = Math.sin(x * 2.4 - t * 3.6) * 0.09 * x; } a.needsUpdate = true; }
      for (const m of this.boat || []) m.position.y = Math.sin(t * 1.1) * 0.08;
    }
  };
  G.TruongSaMap = TS;
  void Q;
})();
