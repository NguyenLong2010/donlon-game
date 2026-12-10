// island.js — SKULL ISLAND (Đảo Đầu Lâu), Part 2 environment.
// A separate 224×72×224 world: sea, natural coastline, beaches, coastal cliffs, sea stacks, forest
// (oak / birch / palm), lake + stream + waterfall, central mountain with a skull-shaped cliff whose
// mouth is the cave entrance, winding cave system with side branches, an empty natural boss hall,
// a sealed treasure vault (gold & oil, seen through bars), a planned village and a harbour.
// Environment only: no bosses, quests or dialogue systems are created here.
'use strict';
(function () {
  const WX = 224, WY = 72, WZ = 224, SL = 20; // sea level: water surface top at y = SL + 1
  const C = { x: 112, z: 112 };              // island centre
  const M = { x: 132, z: 82 };               // mountain centre
  const MR = 46;                             // mountain radius
  const V = { x: 82, z: 152 };               // village plaza centre
  const VY = SL + 4;                         // village ground (grass top) y
  const LK = { x: 74, z: 100, r: 10 };       // lake

  const IS = {
    WX, WY, WZ, SL, C, M, V, VY, LK,
    name: 'Đảo Đầu Lâu',
    zones: [], spawn: null, boat: null, dock: null, villagers: [], animalsPens: [],
    hall: null, entrance: null, lookout: null, treasure: null
  };
  G.ISLAND = IS;

  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

  G.generateIsland = function (W) {
    const b = G.B, R = G.rng(424242);
    const set = (x, y, z, id) => W.rawSet(x, y, z, id);
    const get = (x, y, z) => W.get(x, y, z);
    const fill = (x0, y0, z0, x1, y1, z1, id) => {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, z, id);
    };
    const zone = (name, x0, y0, z0, x1, y1, z1) => IS.zones.push({ name, b: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)] });
    IS.zones = []; IS.villagers = []; IS.animalPens = [];
    const reserved = new Uint8Array(WX * WZ);   // no vegetation here (village, paths, lake, plazas)
    const reserve = (x, z, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Z = z + dz; if (X >= 0 && Z >= 0 && X < WX && Z < WZ) reserved[X + Z * WX] = 1; } };
    const isRes = (x, z) => reserved[x + z * WX] === 1;
    const trailCells = new Map(); // idx -> walking height of every trail cell (kept clear of foliage)

    // ------------------------------------------------------------------ 1. land mask & heightmap
    const S = new Float32Array(WX * WZ);   // > 0 land, < 0 sea (≈ distance to coast)
    const H = new Int16Array(WX * WZ);     // top solid block y
    const top = new Uint8Array(WX * WZ);   // top block id
    const cliffDir = Math.atan2(-0.8, 0.65); // north-east coast gets sea cliffs
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const dx = x - C.x, dz = z - C.z, d = Math.hypot(dx, dz), th = Math.atan2(dz, dx);
      let r = 72 + 9 * Math.sin(3 * th + 0.7) + 6 * Math.sin(5 * th + 1.9) + 4 * Math.sin(9 * th + 0.3);
      r += (G.fbm2(Math.cos(th) * 2 + 9, Math.sin(th) * 2 + 9, 31, 3) - 0.5) * 22;
      let s = r - d + (G.fbm2(x * 0.045, z * 0.045, 7, 4) - 0.5) * 16;
      // guarantee land under village & mountain, carve two coves
      s = Math.max(s, 40 - Math.hypot(x - V.x, z - (V.z - 6)) * 1.0);
      s = Math.max(s, 54 - Math.hypot(x - M.x, z - M.z));
      s -= Math.max(0, 14 - Math.hypot(x - 30, z - 70)) * 1.2;      // west cove
      s -= Math.max(0, 12 - Math.hypot(x - 170, z - 168)) * 1.2;    // south-east cove
      S[x + z * WX] = s;
    }
    const sAt = (x, z) => (x < 0 || z < 0 || x >= WX || z >= WZ) ? -50 : S[x + z * WX];
    IS.sAt = sAt;
    const mountainH = (x, z) => {
      const d = Math.hypot(x - M.x, z - M.z);
      if (d >= MR) return 0;
      const ridge = (G.fbm2(x * 0.09, z * 0.09, 51, 3) - 0.5) * 10 * (1 - d / MR);
      return Math.max(0, 40 * Math.pow(1 - d / MR, 1.15) + ridge);
    };
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const s = S[x + z * WX];
      let h, t;
      if (s < 0) { // sea floor
        h = SL - 1 - Math.min(11, Math.floor(-s * 0.45));
        t = -s < 6 ? b.SAND : (G.hash2(x, z, 5) < 0.3 ? b.GRAVEL : b.SAND);
        if (h < SL - 6) t = G.hash2(x, z, 9) < 0.5 ? b.GRAVEL : b.STONE;
      } else {
        const th = Math.atan2(z - C.z, x - C.x);
        const cliff = Math.cos(th - cliffDir) > 0.72; // sea-cliff sector
        if (s < 3.5 && !cliff) { h = SL + 1; t = b.SAND; }
        else {
          const hills = (G.fbm2(x * 0.03, z * 0.03, 21, 4) - 0.35) * 9;
          h = SL + 2 + Math.min(5, (s - 3.5) * 0.35) + Math.max(0, hills);
          if (cliff) h = Math.max(h, SL + 7 + Math.min(4, s * 0.4));
          h += mountainH(x, z);
          h = Math.round(h);
          t = b.GRASS;
          if (s < 6 && !cliff) t = b.SAND;
        }
      }
      H[x + z * WX] = h; top[x + z * WX] = t;
    }
    // slopes -> rock; mountain tops -> stone/gravel
    for (let z = 1; z < WZ - 1; z++) for (let x = 1; x < WX - 1; x++) {
      const i = x + z * WX; if (S[i] < 0) continue;
      const h = H[i], sl = Math.max(Math.abs(h - H[i - 1]), Math.abs(h - H[i + 1]), Math.abs(h - H[i - WX]), Math.abs(h - H[i + WX]));
      if (h > SL + 30) top[i] = G.hash2(x, z, 3) < 0.25 ? b.GRAVEL : b.STONE;
      else if (sl >= 3 && top[i] === b.GRASS) top[i] = G.hash2(x, z, 4) < 0.3 ? b.MOSSY_COBBLE : b.STONE;
    }

    // ------------------------------------------------------------------ 2. village flattening (before columns)
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const d = Math.hypot(x - V.x, (z - V.z) * 0.85);
      if (d > 44) continue;
      const k = smooth((44 - d) / 12); // 1 inside village, blends out over 12 blocks
      const i = x + z * WX;
      if (S[i] < 2) continue;
      H[i] = Math.round(G.lerp(H[i], VY, k));
      if (k > 0.5 && top[i] !== b.SAND) top[i] = b.GRASS;
    }

    // ------------------------------------------------------------------ 3. columns
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const i = x + z * WX, h = H[i], t = top[i];
      set(x, 0, z, b.BEDROCK);
      for (let y = 1; y < h; y++) {
        let id = b.STONE;
        if (y < 9 && G.hash2(x * 7 + y, z, 11) < 0.6) id = b.DEEPSTONE;
        if (y >= h - 3) id = (t === b.SAND) ? (y >= h - 2 ? b.SAND : b.SANDSTONE) : (t === b.GRASS ? b.DIRT : id);
        set(x, y, z, id);
      }
      set(x, h, z, t);
      for (let y = h + 1; y <= SL; y++) set(x, y, z, b.WATER);
    }
    const ground = (x, z) => H[x + z * WX];
    const setH = (x, z, h, t) => { // reshape a column to height h with top t
      const i = x + z * WX, old = H[i];
      if (h > old) for (let y = old; y < h; y++) set(x, y, z, y < h - 3 ? b.STONE : b.DIRT);
      else for (let y = h + 1; y <= old; y++) set(x, y, z, y <= SL ? b.WATER : 0);
      set(x, h, z, t || b.GRASS); H[i] = h;
    };

    // ------------------------------------------------------------------ 4. sea stacks
    for (let k = 0; k < 40; k++) {
      const x = 8 + Math.floor(R() * (WX - 16)), z = 8 + Math.floor(R() * (WZ - 16)), s = sAt(x, z);
      if (s > -4 || s < -16) continue;
      const hh = SL + 2 + Math.floor(R() * 6), r = 1 + Math.floor(R() * 2);
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > r * r + 1) continue;
        const X = x + dx, Z = z + dz, top2 = hh - (Math.abs(dx) + Math.abs(dz)) - Math.floor(R() * 2);
        for (let y = ground(X, Z) + 1; y <= top2; y++) set(X, y, Z, y > top2 - 1 && R() < 0.5 ? b.MOSSY_COBBLE : b.STONE);
      }
    }

    // ------------------------------------------------------------------ 5. lake, waterfall pool, streams
    const lakeY = ground(LK.x, LK.z);
    for (let z = LK.z - LK.r - 4; z <= LK.z + LK.r + 4; z++) for (let x = LK.x - LK.r - 6; x <= LK.x + LK.r + 6; x++) {
      const e = Math.hypot((x - LK.x) / 1.35, z - LK.z) + (G.noise2(x * 0.3, z * 0.3, 77) - 0.5) * 3;
      if (e < LK.r) {
        const depth = Math.max(1, Math.round(3 * (1 - e / LK.r)) + 1);
        const surf = lakeY - 1;
        for (let y = surf - depth + 1; y <= H[x + z * WX]; y++) set(x, y, z, y <= surf ? b.WATER : 0);
        set(x, surf - depth, z, G.hash2(x, z, 2) < 0.5 ? b.SAND : b.GRAVEL);
        H[x + z * WX] = surf - depth; reserved[x + z * WX] = 1;
      } else if (e < LK.r + 2) { setH(x, z, Math.min(ground(x, z), lakeY), G.hash2(x, z, 6) < 0.6 ? b.SAND : b.GRAVEL); reserved[x + z * WX] = 1; }
    }
    IS.lakeY = lakeY - 1;
    // channel helper: water stream along a polyline, each segment descends gently
    function stream(points, width, startY) {
      let wy = startY;
      for (let p = 0; p < points.length - 1; p++) {
        const [ax, az] = points[p], [bx, bz] = points[p + 1], L = Math.hypot(bx - ax, bz - az);
        for (let t = 0; t <= L; t += 0.5) {
          const x = Math.round(ax + (bx - ax) * t / L), z = Math.round(az + (bz - az) * t / L);
          const gy = ground(x, z);
          const target = Math.min(wy, Math.max(SL, gy - 1));
          wy = Math.max(SL, Math.min(wy, target));
          for (let dz = -width; dz <= width; dz++) for (let dx = -width; dx <= width; dx++) {
            const X = x + dx, Z = z + dz; if (X < 1 || Z < 1 || X >= WX - 1 || Z >= WZ - 1) continue;
            if (sAt(X, Z) < 0) continue;
            for (let y = wy + 1; y <= ground(X, Z); y++) set(X, y, Z, 0);
            set(X, wy, Z, b.WATER); set(X, wy - 1, Z, G.hash2(X, Z, 8) < 0.5 ? b.GRAVEL : b.SAND);
            H[X + Z * WX] = wy - 1; reserved[X + Z * WX] = 1;
          }
        }
      }
    }
    // stream: lake -> west sea
    stream([[LK.x - 13, LK.z + 2], [58, 108], [46, 112], [34, 118], [20, 122], [6, 124]], 1, IS.lakeY);
    // waterfall: cliff west of the mountain falling into a pool, then a creek to the lake
    const WF = { x: 100, z: 90 };
    const poolY = ground(WF.x - 4, WF.z);
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dz * dz > 10) continue;
      const X = WF.x - 4 + dx, Z = WF.z + dz;
      for (let y = poolY - 2; y <= ground(X, Z); y++) set(X, y, Z, y <= poolY - 1 ? b.WATER : 0);
      set(X, poolY - 3, Z, b.GRAVEL); H[X + Z * WX] = poolY - 3; reserved[X + Z * WX] = 1;
    }
    // raise a rock cliff behind the pool and let water fall down its face
    for (let dz = -3; dz <= 3; dz++) for (let dx = 0; dx <= 2; dx++) {
      const X = WF.x + dx, Z = WF.z + dz, hh = Math.max(ground(X, Z), poolY + 11 - Math.abs(dz));
      for (let y = ground(X, Z) + 1; y <= hh; y++) set(X, y, Z, (y + dz) % 4 ? b.STONE : b.MOSSY_COBBLE);
      H[X + Z * WX] = hh;
    }
    for (const dz of [-1, 0]) for (let y = poolY; y <= poolY + 9; y++) set(WF.x - 1, y, WF.z + dz, b.WATER);
    set(WF.x - 1, poolY + 10, WF.z, b.MOSSY_COBBLE); set(WF.x - 1, poolY + 10, WF.z - 1, b.MOSSY_COBBLE);
    stream([[WF.x - 7, WF.z + 1], [92, 94], [86, 97], [LK.x + 12, LK.z]], 0, poolY - 1);
    IS.waterfall = WF;

    // ------------------------------------------------------------------ 6. village
    const PL = { x0: V.x - 6, z0: V.z - 6, x1: V.x + 6, z1: V.z + 6 };
    // plaza
    for (let z = PL.z0; z <= PL.z1; z++) for (let x = PL.x0; x <= PL.x1; x++) {
      const edge = x === PL.x0 || x === PL.x1 || z === PL.z0 || z === PL.z1;
      set(x, VY, z, edge ? b.PATH : ((x + z) % 3 ? b.COBBLE : b.STONEBRICK)); H[x + z * WX] = VY;
      for (let y = VY + 1; y < VY + 8; y++) set(x, y, z, 0);
    }
    reserve(V.x, V.z, 8);
    zone('Quảng trường làng', PL.x0, VY, PL.z0, PL.x1, VY + 5, PL.z1);
    // well
    fill(V.x - 1, VY, V.z - 1, V.x + 1, VY + 1, V.z + 1, b.STONEBRICK); set(V.x, VY, V.z, b.WATER); set(V.x, VY + 1, V.z, b.WATER); set(V.x, VY - 1, V.z, b.WATER);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { set(V.x + dx, VY + 2, V.z + dz, b.FENCE); set(V.x + dx, VY + 3, V.z + dz, b.FENCE); }
    fill(V.x - 1, VY + 4, V.z - 1, V.x + 1, VY + 4, V.z + 1, b.DARK_PLANKS); set(V.x, VY + 5, V.z, b.DARK_PLANKS);
    // benches & market stalls & notice board
    for (const [x, z] of [[V.x - 4, V.z - 4], [V.x - 3, V.z - 4], [V.x + 3, V.z + 4], [V.x + 4, V.z + 4]]) set(x, VY + 1, z, b.DARK_PLANKS);
    function stall(x, z, roof) {
      for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) for (let y = VY + 1; y <= VY + 2; y++) set(x + dx, y, z + dz, b.FENCE);
      fill(x, VY + 3, z, x + 2, VY + 3, z + 2, roof); set(x + 1, VY + 1, z, b.BARREL); set(x, VY + 1, z + 1, b.HAY); set(x + 2, VY + 1, z + 1, b.CHEST);
    }
    stall(V.x + 3, V.z - 5, b.WOOL_RED); stall(V.x - 5, V.z + 2, b.WOOL_YELLOW);
    set(V.x + 5, VY + 1, V.z + 1, b.FENCE); set(V.x + 5, VY + 2, V.z + 1, b.FENCE); set(V.x + 5, VY + 3, V.z + 1, b.PLANKS); set(V.x + 5, VY + 3, V.z + 2, b.PLANKS); set(V.x + 5, VY + 1, V.z + 2, b.FENCE); set(V.x + 5, VY + 2, V.z + 2, b.FENCE);
    function lamp(x, z, h) { const g = ground(x, z); for (let y = g + 1; y <= g + (h || 3); y++) set(x, y, z, b.LOG); set(x, g + (h || 3) + 1, z, b.LANTERN); zone('Cột đèn', x, g + 1, z, x, g + (h || 3) + 1, z); }
    for (const [x, z] of [[PL.x0 - 1, PL.z0 - 1], [PL.x1 + 1, PL.z0 - 1], [PL.x0 - 1, PL.z1 + 1], [PL.x1 + 1, PL.z1 + 1]]) lamp(x, z);

    // generic building helper: walls, windows, door, roof style, interior
    function building(o) {
      const { x0, z0, x1, z1 } = o, y0 = VY, h = o.h || 4, topY = y0 + h;
      zone(o.name, x0 - 1, y0, z0 - 1, x1 + 1, topY + 10, z1 + 1);
      reserve((x0 + x1) >> 1, (z0 + z1) >> 1, Math.max(x1 - x0, z1 - z0) / 2 + 3 | 0);
      // foundation / floor (fills dips)
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        for (let y = ground(x, z); y < y0; y++) set(x, y, z, b.COBBLE);
        set(x, y0, z, o.floor || b.PLANKS); H[x + z * WX] = y0;
        for (let y = y0 + 1; y <= topY + 8; y++) set(x, y, z, 0);
      }
      for (let y = y0 + 1; y <= topY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const ex = x === x0 || x === x1, ez = z === z0 || z === z1;
        if (!(ex || ez)) continue;
        let id = (ex && ez) ? (o.corner || b.LOG) : (y === y0 + 1 && o.base ? o.base : (o.wall || b.PLANKS));
        if (o.beam && y === topY && !(ex && ez)) id = o.beam;
        set(x, y, z, id);
      }
      // windows (glass) every 3 blocks at y0+2..3
      for (let x = x0 + 2; x < x1 - 1; x += 3) for (const z of [z0, z1]) { set(x, y0 + 2, z, b.GLASS); if (h >= 4) set(x, y0 + 3, z, b.GLASS); }
      for (let z = z0 + 2; z < z1 - 1; z += 3) for (const x of [x0, x1]) { set(x, y0 + 2, z, b.GLASS); if (h >= 4) set(x, y0 + 3, z, b.GLASS); }
      // door (2 high, optional 3 wide)
      const [dx, dz] = o.door;
      for (let k = -(o.doorW || 0); k <= (o.doorW || 0); k++) {
        const X = dx + (dz === z0 || dz === z1 ? k : 0), Z = dz + (dx === x0 || dx === x1 ? k : 0);
        set(X, y0 + 1, Z, 0); set(X, y0 + 2, Z, 0); if (o.doorW) set(X, y0 + 3, Z, 0);
      }
      // path from door outward
      const ox = dx === x0 ? -1 : dx === x1 ? 1 : 0, oz = dz === z0 ? -1 : dz === z1 ? 1 : 0;
      for (let k = 1; k <= 2; k++) { const X = dx + ox * k, Z = dz + oz * k; if (ground(X, Z) === VY && get(X, VY, Z) !== b.COBBLE) set(X, VY, Z, b.PATH); }
      // roof
      const rm = o.roof || b.DARK_PLANKS;
      if (o.roofStyle === 'flat') {
        fill(x0, topY + 1, z0, x1, topY + 1, z1, rm);
        for (let x = x0; x <= x1; x++) { set(x, topY + 2, z0, b.FENCE); set(x, topY + 2, z1, b.FENCE); }
        for (let z = z0; z <= z1; z++) { set(x0, topY + 2, z, b.FENCE); set(x1, topY + 2, z, b.FENCE); }
        set(x0 + 1, topY + 2, z0 + 1, b.LANTERN);
      } else if (o.roofStyle === 'gableX') { // ridge along x
        let k = 0;
        while (z0 - 1 + k <= z1 + 1 - k) {
          for (let x = x0 - 1; x <= x1 + 1; x++) { set(x, topY + 1 + k, z0 - 1 + k, rm); set(x, topY + 1 + k, z1 + 1 - k, rm); }
          for (let z = z0 + k; z <= z1 - k; z++) { set(x0, topY + 1 + k, z, o.wall || b.PLANKS); set(x1, topY + 1 + k, z, o.wall || b.PLANKS); }
          k++;
        }
      } else if (o.roofStyle === 'gableZ') { // ridge along z
        let k = 0;
        while (x0 - 1 + k <= x1 + 1 - k) {
          for (let z = z0 - 1; z <= z1 + 1; z++) { set(x0 - 1 + k, topY + 1 + k, z, rm); set(x1 + 1 - k, topY + 1 + k, z, rm); }
          for (let x = x0 + k; x <= x1 - k; x++) { set(x, topY + 1 + k, z0, o.wall || b.PLANKS); set(x, topY + 1 + k, z1, o.wall || b.PLANKS); }
          k++;
        }
      } else { // pyramid
        let k = 0;
        while (x0 - 1 + k <= x1 + 1 - k && z0 - 1 + k <= z1 + 1 - k) {
          fill(x0 - 1 + k, topY + 1 + k, z0 - 1 + k, x1 + 1 - k, topY + 1 + k, z1 + 1 - k, rm);
          if (k > 0) fill(x0 + k, topY + k, z0 + k, x1 - k, topY + k, z1 - k, 0);
          k++;
        }
      }
      // basic interior
      const I = o.interior || {};
      set(x0 + 1, y0 + 1, z0 + 1, b.BED); set(x0 + 1, y0 + 1, z0 + 2, b.BED);
      set(x1 - 1, y0 + 1, z0 + 1, b.CHEST);
      set(x1 - 1, y0 + 1, z1 - 1, I.table || b.CRAFT_TABLE);
      set(x0 + 1, y0 + 1, z1 - 1, b.BARREL);
      if (I.shelves) for (let x = x0 + 3; x <= Math.min(x1 - 3, x0 + 6); x++) { set(x, y0 + 1, z0 + 1, b.BOOKSHELF); set(x, y0 + 2, z0 + 1, b.BOOKSHELF); }
      if (I.carpet) for (let z = z0 + 2; z <= z1 - 2; z++) for (let x = x0 + 2; x <= x1 - 2; x++) if ((x + z) % 2 === 0) set(x, y0, z, I.carpet);
      set(((x0 + x1) >> 1), topY, ((z0 + z1) >> 1), b.LANTERN); // hanging light under the roof
    }
    // Chief's house (nhà trưởng làng): biggest, stone base, carpet, bookshelves, upper floor
    building({ name: 'Nhà trưởng làng', x0: V.x - 7, z0: V.z - 21, x1: V.x + 6, z1: V.z - 11, h: 6, door: [V.x, V.z - 11], doorW: 1, wall: b.PLANKS, base: b.STONEBRICK, corner: b.LOG, beam: b.DARK_PLANKS, roof: b.DARK_PLANKS, roofStyle: 'gableX', interior: { shelves: true, carpet: b.WOOL_RED } });
    fill(V.x - 6, VY + 3, V.z - 20, V.x - 2, VY + 3, V.z - 15, b.PLANKS); // mezzanine floor
    for (let k = 0; k < 3; k++) set(V.x - 1 + k, VY + 1 + k, V.z - 16, b.PLANKS); // steps up
    set(V.x - 5, VY + 4, V.z - 19, b.BED); set(V.x - 5, VY + 4, V.z - 18, b.BED); set(V.x - 3, VY + 4, V.z - 19, b.CHEST);
    for (let x = V.x - 6; x <= V.x - 2; x++) set(x, VY + 4, V.z - 14, b.FENCE);
    // houses with different materials & roofs
    building({ name: 'Nhà dân (đá cuội)', x0: V.x - 21, z0: V.z - 6, x1: V.x - 14, z1: V.z + 1, h: 4, door: [V.x - 14, V.z - 2], wall: b.PLANKS, base: b.COBBLE, corner: b.LOG, roof: b.BRICK, roofStyle: 'gableZ' });
    building({ name: 'Nhà dân (bạch dương)', x0: V.x - 20, z0: V.z + 8, x1: V.x - 14, z1: V.z + 14, h: 3, door: [V.x - 14, V.z + 11], wall: b.PLANKS, corner: b.BIRCH_LOG, roof: b.DARK_PLANKS, roofStyle: 'pyramid', interior: { carpet: b.WOOL_GREEN } });
    building({ name: 'Nhà dân (đá cát)', x0: V.x + 13, z0: V.z - 7, x1: V.x + 20, z1: V.z, h: 4, door: [V.x + 13, V.z - 3], wall: b.SANDSTONE, corner: b.SANDSTONE, base: b.SANDSTONE, roof: b.SANDSTONE, roofStyle: 'flat' });
    building({ name: 'Nhà dân (gạch)', x0: V.x + 12, z0: V.z + 8, x1: V.x + 18, z1: V.z + 15, h: 4, door: [V.x + 12, V.z + 11], wall: b.BRICK, corner: b.STONEBRICK, roof: b.DARK_PLANKS, roofStyle: 'gableX', interior: { carpet: b.WOOL_BLUE } });
    building({ name: 'Chòi ngư dân', x0: V.x + 2, z0: V.z + 17, x1: V.x + 7, z1: V.z + 21, h: 3, door: [V.x + 4, V.z + 17], wall: b.PLANKS, corner: b.PALM_LOG, roof: b.HAY, roofStyle: 'pyramid', interior: { table: b.BARREL } });
    // warehouse (nhà kho)
    building({ name: 'Nhà kho', x0: V.x + 22, z0: V.z - 22, x1: V.x + 34, z1: V.z - 13, h: 5, door: [V.x + 28, V.z - 13], doorW: 1, wall: b.DARK_PLANKS, corner: b.LOG, base: b.COBBLE, roof: b.BRICK, roofStyle: 'gableX', floor: b.COBBLE });
    for (let x = V.x + 23; x <= V.x + 33; x += 2) { set(x, VY + 1, V.z - 21, b.BARREL); set(x, VY + 2, V.z - 21, b.BARREL); }
    fill(V.x + 23, VY + 1, V.z - 19, V.x + 25, VY + 2, V.z - 17, b.HAY); fill(V.x + 31, VY + 1, V.z - 19, V.x + 33, VY + 1, V.z - 16, b.CHEST);
    // farms (khu trồng trọt) west of the plaza
    function farm(x0, z0, x1, z1) {
      zone('Ruộng của dân đảo', x0 - 1, VY - 1, z0 - 1, x1 + 1, VY + 3, z1 + 1);
      reserve((x0 + x1) >> 1, (z0 + z1) >> 1, Math.max(x1 - x0, z1 - z0) / 2 + 2 | 0);
      const mid = (x0 + x1) >> 1;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        for (let y = VY + 1; y <= VY + 6; y++) set(x, y, z, 0);
        if (x === mid) { set(x, VY, z, b.WATER); continue; }
        set(x, VY, z, b.FARMLAND_WET); set(x, VY + 1, z, [b.CROP1, b.CROP2, b.CROP3, b.CROP3][(x * 3 + z) % 4]);
      }
      for (let x = x0 - 1; x <= x1 + 1; x++) { set(x, VY + 1, z0 - 1, b.FENCE); set(x, VY + 1, z1 + 1, b.FENCE); }
      for (let z = z0 - 1; z <= z1 + 1; z++) { set(x0 - 1, VY + 1, z, b.FENCE); set(x1 + 1, VY + 1, z, b.FENCE); }
      set(x1 + 1, VY + 1, (z0 + z1) >> 1, 0);
    }
    farm(V.x - 34, V.z - 20, V.x - 25, V.z - 11);
    farm(V.x - 34, V.z - 7, V.x - 25, V.z + 1);
    // scarecrow
    { const x = V.x - 30, z = V.z - 9; set(x, VY + 1, z, b.FENCE); set(x, VY + 2, z, b.HAY); set(x, VY + 3, z, b.WOOL_YELLOW); }
    // animal pen (khu chăn nuôi) north-east
    { const x0 = V.x + 22, z0 = V.z - 4, x1 = V.x + 33, z1 = V.z + 6;
      zone('Chuồng thú', x0, VY - 1, z0, x1, VY + 3, z1);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { setH(x, z, VY, b.GRASS); for (let y = VY + 1; y <= VY + 7; y++) set(x, y, z, 0); }
      for (let x = x0; x <= x1; x++) { set(x, VY + 1, z0, b.FENCE); set(x, VY + 1, z1, b.FENCE); }
      for (let z = z0; z <= z1; z++) { set(x0, VY + 1, z, b.FENCE); set(x1, VY + 1, z, b.FENCE); }
      set(x0, VY + 1, (z0 + z1) >> 1, 0);
      fill(x1 - 2, VY + 1, z0 + 1, x1 - 1, VY + 1, z0 + 2, b.HAY); set(x1 - 1, VY + 1, z1 - 1, b.WATER);
      reserve((x0 + x1) >> 1, (z0 + z1) >> 1, 7);
      IS.animalPens.push([x0 + 1.5, z0 + 1.5, x1 - 1.5, z1 - 1.5]);
    }
    // village paths
    function pathLine(points, w, mat) {
      for (let p = 0; p < points.length - 1; p++) {
        const [ax, az] = points[p], [bx, bz] = points[p + 1], L = Math.max(1, Math.hypot(bx - ax, bz - az));
        for (let t = 0; t <= L; t += 0.5) {
          const x = Math.round(ax + (bx - ax) * t / L), z = Math.round(az + (bz - az) * t / L);
          for (let dz = -w; dz <= w; dz++) for (let dx = -w; dx <= w; dx++) {
            const X = x + dx, Z = z + dz; if (X < 1 || Z < 1 || X >= WX - 1 || Z >= WZ - 1) continue;
            const g = ground(X, Z), cur = get(X, g, Z);
            if (cur === b.GRASS || cur === b.DIRT || cur === b.SAND || cur === b.STONE || cur === b.GRAVEL || cur === b.MOSSY_COBBLE) set(X, g, Z, mat || b.PATH);
            const up = get(X, g + 1, Z); if (up && G.BLOCKS[up].render === 'cross') set(X, g + 1, Z, 0);
            reserved[X + Z * WX] = 1;
          }
        }
      }
    }
    pathLine([[V.x, V.z - 7], [V.x, V.z - 10]], 1);
    pathLine([[V.x - 7, V.z - 2], [V.x - 13, V.z - 2]], 0);
    pathLine([[V.x - 7, V.z + 4], [V.x - 11, V.z + 11], [V.x - 13, V.z + 11]], 0);
    pathLine([[V.x + 7, V.z - 3], [V.x + 12, V.z - 3]], 0);
    pathLine([[V.x + 7, V.z + 5], [V.x + 11, V.z + 11]], 0);
    pathLine([[V.x + 7, V.z - 6], [V.x + 18, V.z - 10], [V.x + 28, V.z - 11]], 1);
    pathLine([[V.x + 7, V.z + 1], [V.x + 21, V.z + 1]], 0);
    pathLine([[V.x - 7, V.z - 7], [V.x - 18, V.z - 9], [V.x - 24, V.z - 9]], 0);
    for (const [x, z] of [[V.x - 12, V.z - 6], [V.x + 12, V.z - 9], [V.x + 20, V.z + 4], [V.x - 12, V.z + 8], [V.x + 4, V.z - 26]]) lamp(x, z);
    // decorations: barrels & crates beside houses
    for (const [x, z, id] of [[V.x - 13, V.z - 6, b.BARREL], [V.x - 13, V.z - 5, b.CHEST], [V.x + 12, V.z - 7, b.BARREL], [V.x + 11, V.z + 15, b.HAY], [V.x + 19, V.z + 14, b.BARREL], [V.x - 21, V.z + 14, b.HAY]]) { if (ground(x, z) === VY) set(x, VY + 1, z, id); }

    // ------------------------------------------------------------------ 7. harbour (dock) south of the village
    let dockZ = V.z + 22; while (dockZ < WZ - 12 && sAt(V.x - 6, dockZ) > 0) dockZ++;
    const DX = V.x - 6;
    pathLine([[V.x, V.z + 7], [V.x - 2, V.z + 16], [DX, dockZ - 1]], 1);
    for (let z = dockZ - 3; z <= dockZ + 13; z++) for (let x = DX - 1; x <= DX + 1; x++) { set(x, SL + 1, z, b.PLANKS); for (let y = SL + 2; y <= SL + 5; y++) set(x, y, z, 0); }
    for (let z = dockZ; z <= dockZ + 13; z += 4) for (const x of [DX - 2, DX + 2]) { for (let y = ground(x, z) + 1; y <= SL + 2; y++) set(x, y, z, b.LOG); }
    fill(DX - 3, SL + 1, dockZ + 10, DX + 3, SL + 1, dockZ + 13, b.PLANKS);
    set(DX - 3, SL + 2, dockZ + 13, b.LANTERN); set(DX + 3, SL + 2, dockZ + 13, b.LANTERN); set(DX + 3, SL + 2, dockZ + 10, b.BARREL); set(DX - 3, SL + 2, dockZ + 10, b.CHEST);
    // grand stone staircase from the pier up to the village (5 wide, walls + lanterns)
    { const steps = VY - (SL + 1), z0 = dockZ - 4;
      const zEnd = z0 - steps - 3; // 3-block landing at village height
      for (let z = z0; z >= zEnd; z--) {
        const k = Math.min(steps, z0 - z + 1), top = SL + 1 + k;
        for (let x = DX - 3; x <= DX + 3; x++) {
          const wall = x === DX - 3 || x === DX + 3;
          const g = ground(x, z);
          for (let y = Math.min(g, SL - 1); y <= top; y++) set(x, y, z, wall ? b.STONEBRICK : (y === top ? (k < steps || z === z0 - steps + 1 ? b.STAIRS : b.STONEBRICK) : b.STONEBRICK));
          for (let y = top + 1; y <= top + 6; y++) set(x, y, z, 0);
          if (wall) set(x, top + 1, z, b.STONEBRICK); // parapet
          H[x + z * WX] = wall ? top + 1 : top; reserved[x + z * WX] = 1;
        }
      }
      for (let z = z0 + 1; z <= dockZ - 3; z++) for (let x = DX - 2; x <= DX + 2; x++) { set(x, SL + 1, z, b.PLANKS); for (let y = SL + 2; y <= SL + 6; y++) set(x, y, z, 0); }
      for (const [x, z] of [[DX - 3, z0], [DX + 3, z0], [DX - 3, zEnd], [DX + 3, zEnd]]) { const g = ground(x, z); set(x, g + 1, z, b.FENCE); set(x, g + 2, z, b.LANTERN); }
      zone('Cầu thang bến cảng', DX - 3, SL - 1, zEnd, DX + 3, VY + 3, z0 + 1);
      IS.harbourStairs = { x: DX, z0, zEnd };
    }
    zone('Bến thuyền', DX - 3, SL - 2, dockZ - 3, DX + 3, SL + 3, dockZ + 13);
    IS.dock = { x: DX + 0.5, z: dockZ + 11.5 };
    IS.boat = { x: DX + 5.5, y: SL + 0.75, z: dockZ + 11.5, yaw: 0 };
    IS.spawn = { x: DX + 0.5, y: SL + 2, z: dockZ + 11.5, yaw: Math.PI }; // facing the island (north)

    // ------------------------------------------------------------------ 8. mountain: skull cliff, cave entrance plaza, trail, lookout
    // The skull faces south (grid-aligned so eyes/nose/teeth are crisp blocks). a = outward, w = sideways.
    const dir = { x: 0, z: 1 };
    const perp = { x: -1, z: 0 };
    const FACE_D = 31;                                    // cliff face distance from mountain centre
    const FC = { x: M.x, z: M.z + FACE_D };
    // entrance floor = terrain height just in front of the plaza (so the approach is level, not a pit)
    let floorY = SL + 8;
    { let s2 = 0, n2 = 0; for (let w = -6; w <= 6; w++) for (let a = 11; a <= 14; a++) { s2 += H[(FC.x - w) + (FC.z + a) * WX]; n2++; } floorY = Math.max(SL + 6, Math.round(s2 / n2)); }
    // front plaza (cleared, flat) in front of the cliff
    for (let a = 0; a <= 19; a++) for (let w = -11; w <= 11; w++) {
      const X = Math.round(FC.x + dir.x * a + perp.x * w), Z = Math.round(FC.z + dir.z * a + perp.z * w);
      const k = smooth((19 - a) / 7) * smooth((11 - Math.abs(w)) / 4);
      const h = Math.round(G.lerp(ground(X, Z), floorY, Math.max(k, a < 12 && Math.abs(w) < 8 ? 1 : 0)));
      setH(X, Z, h, a < 6 && Math.abs(w) < 5 ? b.GRAVEL : b.GRASS);
      if (a < 7 && Math.abs(w) < 6) reserved[X + Z * WX] = 1;
    }
    // raise the skull cliff (a wall of rock 16 wide, 18 high) and shape eyes / nose / mouth
    for (let a = -6; a <= 0; a++) for (let w = -9; w <= 9; w++) for (let y = floorY - 1; y <= floorY + 19; y++) {
      const X = Math.round(FC.x + dir.x * a + perp.x * w), Z = Math.round(FC.z + dir.z * a + perp.z * w);
      // rounded cranium silhouette
      const nx = w / 9.5, ny = (y - floorY - 9) / 10.5;
      if (nx * nx + ny * ny > 1.05 && y > floorY + 4) continue;
      if (get(X, y, Z) === 0 || get(X, y, Z) === b.WATER || G.BLOCKS[get(X, y, Z)].render === 'cross' || G.BLOCKS[get(X, y, Z)].leaf)
        set(X, y, Z, (Math.abs(w) + y) % 5 === 0 ? b.MOSSY_COBBLE : (y > floorY + 15 ? b.STONE : b.COBBLE));
      if (y > H[X + Z * WX]) H[X + Z * WX] = y;
    }
    const at = (a, w, y) => [Math.round(FC.x + dir.x * a + perp.x * w), y, Math.round(FC.z + dir.z * a + perp.z * w)];
    // eye sockets: deep dark alcoves with a dim crystal glint
    for (const s of [-1, 1]) for (let a = -3; a <= 0; a++) for (let w = 2; w <= 5; w++) for (let y = floorY + 10; y <= floorY + 13; y++) {
      const ex = (w - 3.5) / 2, ey = (y - floorY - 11.5) / 2; if (ex * ex + ey * ey > 1.05) continue;
      const [X, Y, Z] = at(a, s * w, y); set(X, Y, Z, a === -3 ? b.DEEPSTONE : 0);
    }
    for (const s of [-1, 1]) { const [X, Y, Z] = at(-3, s * 3.5, floorY + 11); set(X, Y, Z, b.CRYSTAL); }
    // nose
    for (let a = -2; a <= 0; a++) for (const [w, y] of [[0, floorY + 9], [-1, floorY + 8], [0, floorY + 8], [1, floorY + 8]]) { const [X, Y, Z] = at(a, w, y); set(X, Y, Z, a === -2 ? b.DEEPSTONE : 0); }
    // dark rim stones for contrast around the mouth
    for (let w = -6; w <= 6; w++) { const [X, Y, Z] = at(0, w, floorY + 6); if (get(X, Y, Z)) set(X, Y, Z, b.DEEPSTONE); }
    IS.entrance = { x: FC.x + dir.x * 4, z: FC.z + dir.z * 4, y: floorY + 1, dir };

    // ------------------------------------------------------------------ 9. caves
    // carve helper: horizontal radius r, floor fy, ceiling height ch (rounded)
    const surfaceLimit = (X, Z) => H[X + Z * WX] - 3;
    const floorMap = new Map(); // idx -> lowest walking y carved in caves (for stair placement)
    function carveDisk(cx, cz, fy, r, ch, opts) {
      opts = opts || {};
      for (let dz = -Math.ceil(r); dz <= Math.ceil(r); dz++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        const d = Math.hypot(dx, dz); if (d > r) continue;
        const X = Math.round(cx + dx), Z = Math.round(cz + dz); if (X < 2 || Z < 2 || X >= WX - 2 || Z >= WZ - 2) continue;
        const kk = X + Z * WX, pv = floorMap.get(kk); floorMap.set(kk, pv == null ? fy : Math.min(pv, fy));
        const lowest = pv == null || pv >= fy; // only the lowest carving at a cell may lay a floor
        const roof = fy + Math.round(ch * Math.sqrt(Math.max(0, 1 - (d / (r + 0.5)) ** 2)));
        const lim = opts.open ? WY - 1 : surfaceLimit(X, Z);
        for (let y = fy; y <= Math.min(roof, lim); y++) set(X, y, Z, 0);
        if (lowest && get(X, fy - 1, Z) === 0) set(X, fy - 1, Z, b.STONE);
        if (lowest && opts.floor) set(X, fy - 1, Z, opts.floor(X, Z));
      }
    }
    // cubic path through control points; floor interpolated; radius & ceiling vary with noise
    function tunnel(points, r0, ch0, opts) {
      opts = opts || {};
      const pts = [];
      for (let i = 0; i < points.length - 1; i++) {
        const [ax, az, ay] = points[i], [bx, bz, by] = points[i + 1], L = Math.hypot(bx - ax, bz - az);
        for (let t = 0; t < L; t += 0.6) pts.push([ax + (bx - ax) * t / L, az + (bz - az) * t / L, Math.round(ay + (by - ay) * t / L)]);
      }
      pts.push(points[points.length - 1]);
      let k = 0;
      for (const [x, z, fy] of pts) {
        const n = G.noise2(k * 0.08, 3.3, 91); k++;
        const r = r0 + (n - 0.5) * 2, ch = ch0 + Math.round((G.noise2(k * 0.05, 7.7, 92) - 0.5) * 4);
        carveDisk(x, z, fy, r, ch, opts);
      }
      return pts;
    }
    const E0 = at(1, 0, floorY + 1);
    // point inside the mountain: distance d from its centre, rotated sideDeg from the entrance direction
    const inward = (d, sideDeg) => { const a = Math.atan2(dir.z, dir.x) + sideDeg * Math.PI / 180; return [M.x + Math.cos(a) * d, M.z + Math.sin(a) * d]; };
    // main path waypoints: mouth -> curves -> hall
    const hallC = { x: M.x + 3, z: M.z - 6 }, hallY = SL + 3;
    const p1 = inward(26, 0), p2 = inward(20, -35), p3 = inward(15, -70), p4 = [hallC.x + 8, hallC.z + 8];
    // mouth: wide and tall
    tunnel([[E0[0], E0[2], floorY + 1], [p1[0], p1[1], floorY + 1]], 3.8, 6, { open: false });
    // floor descends gently (≤ 1 block per ~2 cells) and reaches the hall floor right at the hall's edge
    const edge = [M.x + 13, M.z + 12];
    const dA = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), dB = Math.hypot(edge[0] - p2[0], edge[1] - p2[1]);
    const p2Floor = Math.round(floorY + 1 - (floorY + 1 - hallY) * dA / (dA + dB)); // even slope all the way down
    const mainPts = tunnel([[p1[0], p1[1], floorY + 1], [p2[0], p2[1], p2Floor], [edge[0], edge[1], hallY], [p3[0], p3[1], hallY], [p4[0], p4[1], hallY], [hallC.x, hallC.z, hallY]], 3.1, 7);
    // mouth "teeth": a few stone fangs hanging from the top edge of the opening
    for (const w of [-3, -1, 1, 3]) { const [X, , Z] = at(0, w, 0); set(X, floorY + 6, Z, b.STONE); if (Math.abs(w) === 1) set(X, floorY + 5, Z, b.STONE); }
    IS.cavePath = mainPts.filter((_, i) => i % 6 === 0).map(p => [p[0], p[2], p[1]]); // x, floorY, z (for tests/guides)
    // clean rocky surroundings: no exposed dirt or grass walls around the skull & mouth
    for (let a = -10; a <= 13; a++) for (let w = -15; w <= 15; w++) {
      const [X, , Z] = at(a, w, 0);
      for (let y = floorY - 4; y <= floorY + 24; y++) {
        const id = get(X, y, Z);
        if (id === b.DIRT) set(X, y, Z, G.hash2(X * 3 + y, Z, 17) < 0.25 ? b.MOSSY_COBBLE : b.STONE);
        else if (id === b.GRASS) {
          const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => get(X + dx, y, Z + dz) === 0);
          if (side || a <= 6) set(X, y, Z, G.hash2(X, Z + y, 18) < 0.5 ? b.MOSSY_COBBLE : b.STONE);
        }
      }
      if (a >= 0 && a <= 9 && Math.abs(w) <= 7) reserved[X + Z * WX] = 1;
      // paved approach into the mouth
      if (a >= 0 && a <= 7 && Math.abs(w) <= 5) {
        const g = ground(X, Z);
        set(X, g, Z, Math.abs(w) <= 2 ? (G.hash2(X, Z, 19) < 0.2 ? b.MOSSY_COBBLE : b.STONEBRICK) : (G.hash2(X, Z, 20) < 0.5 ? b.GRAVEL : b.COBBLE));
        const up = get(X, g + 1, Z); if (up && G.BLOCKS[up].render === 'cross') set(X, g + 1, Z, 0);
      }
    }
    // keep a clear approach corridor in front of the skull (no trees blocking the view)
    for (let a = 0; a <= 22; a++) for (let w = -10; w <= 10; w++) { const [X, , Z] = at(a, w, 0); if (X > 0 && Z > 0 && X < WX && Z < WZ) reserved[X + Z * WX] = 1; }
    // approach corridor: any remaining 1-block rise becomes a stone stair
    for (let a = 0; a <= 22; a++) for (let w = -4; w <= 4; w++) {
      const [X, , Z] = at(a, w, 0), g0 = ground(X, Z);
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => ground(X + dx, Z + dz) === g0 - 1)) set(X, g0, Z, b.STAIRS);
    }
    // boulders and lantern posts flanking the entrance
    for (const [a, w, hh] of [[3, -7, 2], [2, -8, 1], [4, 7, 2], [5, 8, 1], [8, -6, 1], [9, 6, 1]]) { const [X, , Z] = at(a, w, 0); const g = ground(X, Z); for (let y = g + 1; y <= g + hh; y++) set(X, y, Z, y === g + hh ? b.MOSSY_COBBLE : b.STONE); }
    for (const w of [-4, 4]) { const [X, , Z] = at(1, w, 0); const g = ground(X, Z); set(X, g + 1, Z, b.STONEBRICK); set(X, g + 2, Z, b.FENCE); set(X, g + 3, Z, b.LANTERN); }
    // pillars in a wide stretch of the main tunnel
    for (const i of [Math.floor(mainPts.length * 0.35), Math.floor(mainPts.length * 0.6)]) {
      const [x0, z0, fy] = mainPts[i], [x1, z1] = mainPts[Math.min(mainPts.length - 1, i + 3)];
      const L = Math.hypot(x1 - x0, z1 - z0) || 1, px = Math.round(x0 - (z1 - z0) / L * 2.2), pz = Math.round(z0 + (x1 - x0) / L * 2.2); // off to one side
      for (let y = fy; y < fy + 9; y++) { if (get(px, y, pz) !== 0 && y > fy + 2) break; set(px, y, pz, b.STONE); }
    }
    // branch A: underground pool chamber with mushrooms
    const bA = [mainPts[Math.floor(mainPts.length * 0.22)], inward(26, 35)];
    const brA = tunnel([[bA[0][0], bA[0][1], bA[0][2]], [bA[1][0], bA[1][1], floorY - 1]], 2.2, 4);
    const cA = brA[brA.length - 1];
    carveDisk(cA[0], cA[1], cA[2], 6, 7);
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dz * dz <= 9) { const X = Math.round(cA[0] + dx), Z = Math.round(cA[1] + dz); set(X, cA[2] - 1, Z, b.WATER); set(X, cA[2] - 2, Z, b.WATER); set(X, cA[2] - 3, Z, b.GRAVEL); }
    // branch B: crystal grotto
    const bB = [mainPts[Math.floor(mainPts.length * 0.12)], inward(20, 75)];
    const brB = tunnel([[bB[0][0], bB[0][1], bB[0][2]], [bB[1][0], bB[1][1], bB[0][2] + 2]], 2.0, 4);
    const cB = brB[brB.length - 1];
    carveDisk(cB[0], cB[1], cB[2], 5, 8);
    // branch C: winding dead-end with dripstones
    const bC = mainPts[Math.floor(mainPts.length * 0.4)];
    const brC = tunnel([[bC[0], bC[1], bC[2]], [M.x + 13, M.z + 22, bC[2]], [M.x + 21, M.z + 18, bC[2] - 1], [M.x + 26, M.z + 11, bC[2] - 1]], 1.8, 4);
    // ---- boss hall: big natural dome, flat floor, rock pillars, crystals, skylight crack
    const HR = { rx: 20, rz: 17 };
    for (let dz = -HR.rz - 1; dz <= HR.rz + 1; dz++) for (let dx = -HR.rx - 1; dx <= HR.rx + 1; dx++) {
      const e = (dx / HR.rx) ** 2 + (dz / HR.rz) ** 2 + (G.noise2((hallC.x + dx) * 0.2, (hallC.z + dz) * 0.2, 61) - 0.5) * 0.18;
      if (e > 1) continue;
      const X = hallC.x + dx, Z = hallC.z + dz;
      const roof = hallY + Math.round(16 * Math.sqrt(Math.max(0, 1 - e)) + 2);
      for (let y = hallY; y <= Math.min(roof, surfaceLimit(X, Z)); y++) set(X, y, Z, 0);
      floorMap.set(X + Z * WX, hallY);
      // floor: flat with deepstone / gravel / stone patterns
      const fn = G.noise2(X * 0.25, Z * 0.25, 62);
      set(X, hallY - 1, Z, fn < 0.33 ? b.DEEPSTONE : fn < 0.4 ? b.GRAVEL : b.STONE);
      for (let y = hallY - 4; y < hallY - 1; y++) set(X, y, Z, b.DEEPSTONE);
    }
    // openings into the hall: main tunnel (all its points) and the treasure-vault passage
    const openings = mainPts.filter((_, i) => i % 3 === 0).map(p => [p[0], p[1]]).concat([[hallC.x + 6, hallC.z - HR.rz + 2], [hallC.x + 7, hallC.z - HR.rz - 2]]);
    const nearOpening = (X, Z, r) => openings.some(([x, z]) => Math.hypot(x - X, z - Z) < r);
    // raised rock ledges around the rim (camera/vantage points)
    for (let a = 0; a < 360; a += 3) {
      const r = a / 180 * Math.PI, e2 = 0.9 + (G.noise2(a * 0.05, 1, 63)) * 0.08;
      const X = Math.round(hallC.x + Math.cos(r) * HR.rx * e2), Z = Math.round(hallC.z + Math.sin(r) * HR.rz * e2);
      if (nearOpening(X, Z, 6)) continue; // keep the tunnel mouths free
      const lh = 1 + Math.floor(G.noise2(a * 0.08, 2, 64) * 4);
      for (let y = hallY; y < hallY + lh; y++) set(X, y, Z, (y + a) % 4 ? b.STONE : b.MOSSY_COBBLE);
    }
    // big pillars on a ring (centre stays open for the future fight)
    const pillars = [];
    for (let k = 0; k < 6; k++) {
      const r = k / 6 * Math.PI * 2 + 0.3;
      const px2 = hallC.x + Math.cos(r) * 14, pz2 = hallC.z + Math.sin(r) * 11.5;
      if (nearOpening(px2, pz2, 4.5)) continue; // never block the walking route
      pillars.push([px2, pz2]);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const d = Math.hypot(dx, dz); if (d > 1.8) continue;
        const X = Math.round(px2 + dx), Z = Math.round(pz2 + dz);
        for (let y = hallY; y <= hallY + 24; y++) { if (get(X, y, Z) !== 0 && y > hallY + 3) break; set(X, y, Z, (y % 6 === 0) ? b.MOSSY_COBBLE : (d > 1.2 ? b.STONE : b.DEEPSTONE)); }
      }
    }
    // crystals on walls & ceiling (light sources) and dripstones on the floor near walls
    let crystals = 0;
    for (let k = 0; k < 900 && crystals < 26; k++) {
      const a = R() * Math.PI * 2, rr = 0.75 + R() * 0.3, X = Math.round(hallC.x + Math.cos(a) * HR.rx * rr), Z = Math.round(hallC.z + Math.sin(a) * HR.rz * rr), y = hallY + 3 + Math.floor(R() * 14);
      if (get(X, y, Z) !== 0) continue;
      const nb = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]].find(([dx, dy, dz]) => get(X + dx, y + dy, Z + dz) === b.STONE || get(X + dx, y + dy, Z + dz) === b.DEEPSTONE);
      if (!nb) continue;
      set(X + nb[0], y + nb[1], Z + nb[2], b.CRYSTAL); crystals++;
      if (R() < 0.5) set(X, y, Z, b.CRYSTAL);
    }
    for (let k = 0; k < 40; k++) {
      const a = R() * Math.PI * 2, X = Math.round(hallC.x + Math.cos(a) * HR.rx * (0.7 + R() * 0.2)), Z = Math.round(hallC.z + Math.sin(a) * HR.rz * (0.7 + R() * 0.2));
      if (get(X, hallY, Z) === 0 && get(X, hallY - 1, Z) !== 0) set(X, hallY, Z, b.DRIPSTONE);
    }
    // skylight crack: narrow shaft from the dome to the surface (light beam into the hall)
    { const sx = hallC.x + 7, sz = hallC.z - 4; for (let y = hallY + 6; y < WY; y++) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1]]) { const X = sx + dx, Z = sz + dz; if (y > H[X + Z * WX] + 2) break; set(X, y, Z, 0); }
      IS.skylight = { x: sx, z: sz }; }
    // a small pool at the side of the hall
    for (let dz = -2; dz <= 2; dz++) for (let dx = -3; dx <= 3; dx++) if ((dx / 3) ** 2 + (dz / 2) ** 2 <= 1) { const X = hallC.x - 15 + dx, Z = hallC.z + 4 + dz; set(X, hallY - 1, Z, b.WATER); set(X, hallY - 2, Z, b.GRAVEL); }
    IS.hall = { x: hallC.x + 0.5, y: hallY, z: hallC.z + 0.5, rx: HR.rx, rz: HR.rz, pillars };
    zone('Đại sảnh Đầu Lâu', hallC.x - 11, hallY - 1, hallC.z - 9, hallC.x + 11, hallY + 6, hallC.z + 9);
    // ---- sealed treasure vault behind the hall (gold & oil) — visible through iron bars
    const TV = { x: hallC.x + 8, z: hallC.z - HR.rz - 9 };
    tunnel([[hallC.x + 6, hallC.z - HR.rz + 2, hallY], [TV.x, TV.z + 5, hallY]], 2.0, 4);
    carveDisk(TV.x, TV.z, hallY, 8, 9);
    for (let dx = -3; dx <= 3; dx++) for (let y = hallY; y <= hallY + 4; y++) { const X = TV.x + dx, Z = TV.z + 8; if (get(X, y, Z) === 0) set(X, y, Z, b.GATE); }
    for (let k = 0; k < 160; k++) { // gold ore walls
      const a = R() * Math.PI * 2, X = Math.round(TV.x + Math.cos(a) * 8.6), Z = Math.round(TV.z + Math.sin(a) * 8.6), y = hallY + Math.floor(R() * 8);
      if (get(X, y, Z) === b.STONE || get(X, y, Z) === b.DEEPSTONE) set(X, y, Z, b.GOLD_ORE);
    }
    for (const [dx, dz, hh] of [[-3, -2, 3], [-2, -3, 2], [2, -3, 2], [3, -2, 1], [0, -4, 3], [-4, 0, 1]]) for (let y = hallY; y < hallY + hh; y++) set(TV.x + dx, y, TV.z + dz, b.GOLD_BLOCK);
    for (let dz = 1; dz <= 4; dz++) for (let dx = 1; dx <= 5; dx++) if ((dx - 3) ** 2 / 6 + (dz - 2.5) ** 2 / 3 <= 1) { set(TV.x + dx, hallY - 1, TV.z + dz, b.OIL); set(TV.x + dx, hallY - 2, TV.z + dz, b.DEEPSTONE); }
    for (let dz = -2; dz <= 2; dz++) { set(TV.x - 5, hallY - 1, TV.z + dz, b.OIL); }
    set(TV.x, hallY, TV.z, b.LANTERN); set(TV.x - 6, hallY, TV.z - 3, b.LANTERN); set(TV.x + 6, hallY, TV.z - 3, b.LANTERN);
    zone('Kho báu bị phong ấn (Phần 2)', TV.x - 9, hallY - 3, TV.z - 9, TV.x + 9, hallY + 10, TV.z + 9);
    IS.treasure = { x: TV.x, z: TV.z };
    // ---- cave floor smoothing: neighbouring floor cells never differ by more than 1 block
    for (let iter = 0, changed = true; changed && iter < 16; iter++) {
      changed = false;
      for (const [k, f] of floorMap) for (const o of [1, -1, WX, -WX]) {
        const fn = floorMap.get(k + o);
        if (fn != null && fn < f - 1) {
          const X = (k + o) % WX, Z = ((k + o) / WX) | 0;
          for (let y = fn; y < f - 1; y++) if (get(X, y, Z) === 0 || get(X, y, Z) === b.WATER) set(X, y, Z, b.STONE);
          floorMap.set(k + o, f - 1); changed = true;
        }
      }
    }
    IS.floorMap = floorMap;
    // ---- cave stairs: every 1-block rise in a cave floor becomes a stone stair (walk out without jumping)
    for (const [k, fy] of floorMap) {
      const X = k % WX, Z = (k / WX) | 0;
      if (get(X, fy, Z) !== 0 || !G.BLOCKS[get(X, fy - 1, Z)].solid) continue;
      if ([1, -1, WX, -WX].some(o => floorMap.get(k + o) === fy - 1 && get((k + o) % WX, fy - 1, ((k + o) / WX) | 0) === 0)) set(X, fy - 1, Z, b.STAIRS);
    }
    // ---- cave lighting: torches along the main path, lanterns in branches, mushrooms in damp spots
    for (let i = 6; i < mainPts.length - 10; i += 14) {
      const [x, z, fy] = mainPts[i];
      for (const s of [1, -1]) { const X = Math.round(x + perp.x * s * 2), Z = Math.round(z + perp.z * s * 2); if (get(X, fy, Z) === 0 && get(X, fy - 1, Z) !== 0) { set(X, fy, Z, b.TORCH); break; } }
    }
    set(Math.round(cA[0]) + 4, cA[2], Math.round(cA[1]), b.LANTERN);
    for (let k = 0; k < 14; k++) { const X = Math.round(cA[0] + (R() - 0.5) * 10), Z = Math.round(cA[1] + (R() - 0.5) * 10); if (get(X, cA[2], Z) === 0 && get(X, cA[2] - 1, Z) === b.STONE) set(X, cA[2], Z, R() < 0.5 ? b.MUSHROOM_RED : b.MUSHROOM_BROWN); }
    for (let k = 0; k < 30; k++) { // crystal grotto
      const X = Math.round(cB[0] + (R() - 0.5) * 11), Z = Math.round(cB[1] + (R() - 0.5) * 11), y = cB[2] + Math.floor(R() * 7);
      if (get(X, y, Z) === b.STONE || get(X, y, Z) === b.DEEPSTONE) { if (get(X + 1, y, Z) === 0 || get(X - 1, y, Z) === 0 || get(X, y, Z + 1) === 0 || get(X, y, Z - 1) === 0 || get(X, y - 1, Z) === 0) set(X, y, Z, b.CRYSTAL); }
    }
    for (const [x, z, fy] of brC.filter((_, i) => i % 5 === 2)) { const X = Math.round(x + 1), Z = Math.round(z); if (get(X, fy, Z) === 0 && get(X, fy - 1, Z) !== 0) set(X, fy, Z, b.DRIPSTONE); }
    { const [x, z, fy] = brC[brC.length - 1]; set(Math.round(x), fy, Math.round(z), b.LANTERN); }
    // entrance torches (outside light reaches the mouth; torches mark the way in)
    zone('Cửa hang Đầu Lâu', ...at(-1, -9, floorY + 4).map((v, i) => i === 1 ? floorY + 4 : v), ...at(0, 9, floorY + 19).map((v, i) => i === 1 ? floorY + 19 : v));

    // ---- trail: village -> lake -> mountain foot -> cave plaza; switchback up to a lookout
    function trail(points, w) { // follows the ORIGINAL terrain; neighbouring cells never differ by more than 1 block
      const orig = H.slice(), cells = new Map(), best = new Map();
      // 1) centreline: one height per distinct cell, clamped ±1 to the previous cell
      const centre = []; let lastH = null, lastKey = -1;
      for (let p = 0; p < points.length - 1; p++) {
        const [ax, az] = points[p], [bx, bz] = points[p + 1], L = Math.max(1, Math.hypot(bx - ax, bz - az));
        for (let t = 0; t <= L; t += 0.3) {
          const fx = ax + (bx - ax) * t / L, fz = az + (bz - az) * t / L, x = Math.round(fx), z = Math.round(fz), key = x + z * WX;
          if (key === lastKey) continue;
          let h = orig[key];
          if (lastH !== null) h = G.clamp(h, lastH - 1, lastH + 1);
          centre.push([fx, fz, h]); lastH = h; lastKey = key;
        }
      }
      // 2) each trail cell takes the height of its nearest centreline sample
      for (const [fx, fz, h] of centre) {
        for (let dz = -w - 1; dz <= w + 1; dz++) for (let dx = -w - 1; dx <= w + 1; dx++) {
          const X = Math.round(fx) + dx, Z = Math.round(fz) + dz; if (X < 1 || Z < 1 || X >= WX - 1 || Z >= WZ - 1) continue;
          const d = Math.hypot(X - fx, Z - fz); if (d > w + 0.75) continue;
          const k = X + Z * WX, cur = best.get(k);
          if (!cur || d < cur[0]) best.set(k, [d, h]);
        }
      }
      // 3) smoothing: at switchback corners two legs meet — raise lower cells so neighbours differ ≤ 1
      const hm = new Map(); for (const [k, [, h]] of best) hm.set(k, h);
      for (let iter = 0, changed = true; changed && iter < 20; iter++) {
        changed = false;
        for (const [k, h] of hm) for (const o of [1, -1, WX, -WX]) { const hn = hm.get(k + o); if (hn != null && hn < h - 1) { hm.set(k + o, h - 1); changed = true; } }
      }
      for (const [k, h] of hm) best.get(k)[1] = h;
      for (const [k, [, h]] of best) {
        const X = k % WX, Z = (k / WX) | 0;
        if (sAt(X, Z) < 0 || get(X, ground(X, Z), Z) === b.WATER) continue;
        setH(X, Z, h, (G.hash2(X, Z, 12) < 0.25) ? b.GRAVEL : b.PATH);
        for (let y = h + 1; y <= h + 4; y++) set(X, y, Z, 0);
        cells.set(k, h); trailCells.set(k, h);
      }
      for (const k of best.keys()) { const X = k % WX, Z = (k / WX) | 0; reserve(X, Z, 2); }
      // every 1-block rise along the trail becomes a stone stair (walkable without jumping)
      for (const [i, h] of cells) {
        const X = i % WX, Z = (i / WX) | 0;
        if ([1, -1, WX, -WX].some(o => cells.get(i + o) === h - 1)) { set(X, h, Z, b.STAIRS); for (let y = h - 3; y < h; y++) if (get(X, y, Z) === b.DIRT || get(X, y, Z) === 0) set(X, y, Z, b.STONEBRICK); }
      }
    }
    const EP = at(8, 0, 0);
    trail([[V.x, V.z - 26], [86, 118], [92, 114], [102, 117], [116, 122], [EP[0] - 3, EP[2]]], 1);
    trail([[92, 114], [87, 111]], 0); // short spur to the lake shore
    pathLine([[V.x, V.z - 22], [V.x, V.z - 26]], 1);
    pathLine([[V.x - 7, V.z - 7], [V.x - 9, V.z - 12], [V.x - 9, V.z - 22], [V.x - 4, V.z - 24], [V.x, V.z - 25]], 1); // plaza -> north trail
    // switchback to the lookout on the mountain's west shoulder
    const LO = { x: M.x - 19, z: M.z - 6 };
    trail([[EP[0] - 7, EP[2] - 1], [114, 112], [110, 100], [116, 94], [112, 86], [LO.x + 2, LO.z + 2]], 2);
    { const g = ground(LO.x + 2, LO.z + 2); // platform at the height the trail arrives
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) for (let y = g + 1; y <= g + 6; y++) set(LO.x + dx, y, LO.z + dz, 0);
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { setH(LO.x + dx, LO.z + dz, g, b.PLANKS); for (let y = g + 1; y <= g + 5; y++) set(LO.x + dx, y, LO.z + dz, 0); }
      for (let k = -3; k <= 3; k++) { set(LO.x + k, g + 1, LO.z - 3, b.FENCE); set(LO.x - 3, g + 1, LO.z + k, b.FENCE); if (k < 1) set(LO.x + 3, g + 1, LO.z + k, b.FENCE); }
      set(LO.x - 2, g + 1, LO.z - 2, b.LANTERN); set(LO.x - 2, g + 1, LO.z + 2, b.DARK_PLANKS);
      IS.lookout = { x: LO.x + 0.5, y: g + 1, z: LO.z + 0.5 };
      zone('Điểm ngắm cảnh', LO.x - 3, g, LO.z - 3, LO.x + 3, g + 2, LO.z + 3);
      reserve(LO.x, LO.z, 4);
    }

    // ------------------------------------------------------------------ 10. vegetation (logical placement)
    function oak(x, y, z, big) {
      const h = big ? 6 + Math.floor(R() * 2) : 4 + Math.floor(R() * 3);
      for (let k = 0; k < h; k++) set(x, y + k, z, b.LOG);
      const rr = big ? 3 : 2;
      for (let dy = h - (big ? 3 : 2); dy <= h + 1; dy++) {
        const r = dy >= h ? rr - 1 : rr;
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (dx * dx + dz * dz > r * r + (big ? 1 : 0)) continue;
          if (Math.abs(dx) === r && Math.abs(dz) === r && R() < 0.6) continue;
          if (get(x + dx, y + dy, z + dz) === 0) set(x + dx, y + dy, z + dz, b.LEAVES);
        }
      }
      if (big) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (R() < 0.5) { set(x + dx * 2, y + h - 2, z + dz * 2, b.LOG); }
    }
    function birch(x, y, z) {
      const h = 6 + Math.floor(R() * 3);
      for (let k = 0; k < h; k++) set(x, y + k, z, b.BIRCH_LOG);
      for (let dy = h - 3; dy <= h; dy++) { const r = dy >= h - 1 ? 1 : 2; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.abs(dx) === r && Math.abs(dz) === r) continue; if (get(x + dx, y + dy, z + dz) === 0) set(x + dx, y + dy, z + dz, b.BIRCH_LEAVES); } }
      set(x, y + h, z, b.BIRCH_LEAVES);
    }
    function palm(x, y, z) {
      const h = 5 + Math.floor(R() * 3), lean = R() < 0.5 ? [1, 0] : [0, 1], s = R() < 0.5 ? 1 : -1;
      let cx = x, cz = z;
      for (let k = 0; k < h; k++) { if (k === Math.floor(h * 0.6)) { cx += lean[0] * s; cz += lean[1] * s; } set(cx, y + k, cz, b.PALM_LOG); }
      const ty = y + h;
      set(cx, ty, cz, b.PALM_LEAVES);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        for (let k = 1; k <= 3; k++) { const yy = ty - (k === 3 ? 1 : 0); if (Math.abs(dx) + Math.abs(dz) === 2 && k === 3) continue; const X = cx + dx * k, Z = cz + dz * k; if (get(X, yy, Z) === 0) set(X, yy, Z, b.PALM_LEAVES); }
      }
    }
    const canGrow = (x, z) => x > 2 && z > 2 && x < WX - 3 && z < WZ - 3 && !isRes(x, z);
    const treeAt = new Uint8Array(WX * WZ);
    const spaced = (x, z, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Z = z + dz; if (X >= 0 && Z >= 0 && X < WX && Z < WZ && treeAt[X + Z * WX]) return false; } return true; };
    for (let k = 0; k < 9000; k++) {
      const x = 3 + Math.floor(R() * (WX - 6)), z = 3 + Math.floor(R() * (WZ - 6));
      if (!canGrow(x, z)) continue;
      const s = sAt(x, z), g = ground(x, z), t = get(x, g, z);
      if (s < 0 || get(x, g + 1, z) !== 0) continue;
      const dm = Math.hypot(x - M.x, z - M.z);
      const density = G.fbm2(x * 0.035, z * 0.035, 71, 3); // clearings where low
      if (t === b.SAND) { // beach palms (sparse)
        if (s > 1.5 && s < 7 && R() < 0.05 && spaced(x, z, 4)) { palm(x, g + 1, z); treeAt[x + z * WX] = 1; }
        continue;
      }
      if (t !== b.GRASS) continue;
      if (dm < MR * 0.55) continue; // upper mountain stays rocky
      const forest = density > 0.47 ? 1 : density > 0.4 ? 0.35 : 0.06;
      if (R() > forest * 0.5) continue;
      if (!spaced(x, z, density > 0.55 ? 2 : 3)) continue;
      const birchZone = G.noise2(x * 0.06, z * 0.06, 72) > 0.62;
      if (birchZone) birch(x, g + 1, z); else oak(x, g + 1, z, R() < 0.12);
      treeAt[x + z * WX] = 1;
    }
    // undergrowth: grass, flowers in clearings/meadows, bushes, fallen logs, rocks, mushrooms in shade
    for (let z = 3; z < WZ - 3; z++) for (let x = 3; x < WX - 3; x++) {
      if (isRes(x, z)) continue;
      const g = ground(x, z), t = get(x, g, z);
      if (get(x, g + 1, z) !== 0 || g + 1 >= WY) continue;
      if (t === b.GRASS) {
        const density = G.fbm2(x * 0.035, z * 0.035, 71, 3), r = G.hash2(x, z, 13);
        const nearTree = !spaced(x, z, 2);
        if (nearTree && density > 0.5 && r < 0.035) set(x, g + 1, z, r < 0.018 ? b.MUSHROOM_RED : b.MUSHROOM_BROWN);
        else if (density < 0.42 && r < 0.05) set(x, g + 1, z, r < 0.025 ? b.FLOWER_RED : b.FLOWER_YELLOW); // meadow flowers
        else if (r < 0.16) set(x, g + 1, z, b.TALLGRASS);
        else if (r > 0.995 && !nearTree) set(x, g + 1, z, b.LEAVES); // bush
      } else if (t === b.SAND && sAt(x, z) > 1 && G.hash2(x, z, 14) < 0.01) set(x, g + 1, z, b.TALLGRASS);
    }
    // fallen logs in the forest & rocks along trails / shore
    for (let k = 0; k < 60; k++) {
      const x = 6 + Math.floor(R() * (WX - 12)), z = 6 + Math.floor(R() * (WZ - 12));
      if (isRes(x, z) || sAt(x, z) < 8 || Math.hypot(x - M.x, z - M.z) < MR * 0.6) continue;
      const g = ground(x, z), alongX = R() < 0.5, L = 3 + Math.floor(R() * 3);
      let ok = true; for (let i = 0; i < L; i++) { const X = x + (alongX ? i : 0), Z = z + (alongX ? 0 : i); if (ground(X, Z) !== g || get(X, g + 1, Z) !== 0 && G.BLOCKS[get(X, g + 1, Z)].render !== 'cross') ok = false; }
      if (!ok) continue;
      for (let i = 0; i < L; i++) { const X = x + (alongX ? i : 0), Z = z + (alongX ? 0 : i); set(X, g + 1, Z, k % 3 ? b.LOG : b.BIRCH_LOG); }
    }
    for (let k = 0; k < 90; k++) {
      const x = 4 + Math.floor(R() * (WX - 8)), z = 4 + Math.floor(R() * (WZ - 8));
      if (isRes(x, z) || sAt(x, z) < 1) continue;
      const g = ground(x, z); if (get(x, g + 1, z) !== 0 && G.BLOCKS[get(x, g + 1, z)].render !== 'cross') continue;
      set(x, g + 1, z, R() < 0.5 ? b.MOSSY_COBBLE : b.STONE);
      if (R() < 0.4) set(x + 1, g + 1, z, b.STONE);
      if (R() < 0.2) set(x, g + 2, z, b.MOSSY_COBBLE);
    }
    // keep every trail walkable: trim leaves / branches / plants hanging into the 3-block headroom
    for (const [k, h] of trailCells) {
      const X = k % WX, Z = (k / WX) | 0;
      for (let y = h + 1; y <= h + 3; y++) { const id = get(X, y, Z); if (id && (G.BLOCKS[id].leaf || id === b.LOG || id === b.BIRCH_LOG || id === b.PALM_LOG || G.BLOCKS[id].render === 'cross')) set(X, y, Z, 0); }
    }
    // small wooden structures: fishing jetty at the lake, a woodcutter's log pile
    { const g = IS.lakeY + 1; for (let k = 0; k < 6; k++) { set(LK.x + LK.r + 2 - k, g, LK.z - 6, b.PLANKS); for (let y = g + 1; y <= g + 3; y++) set(LK.x + LK.r + 2 - k, y, LK.z - 6, 0); }
      set(LK.x + LK.r + 2, g + 1, LK.z - 6, b.BARREL); }
    { const x = V.x - 2, z = V.z - 40, g = ground(x, z); if (!isRes(x, z)) { fill(x, g + 1, z, x + 3, g + 1, z + 1, b.LOG); fill(x, g + 2, z, x + 2, g + 2, z, b.LOG); set(x + 4, g + 1, z, b.CRAFT_TABLE); } }

    // villager spawn points (existing NPC system), on paths around the plaza
    IS.villagers = [
      { id: 'dl1', name: 'Ông Chài', color: '#2f6f8f', pos: [V.x + 4.5, VY + 1, V.z + 18.5] },
      { id: 'dl2', name: 'Trưởng làng Đá', color: '#6b3f8f', pos: [V.x + 0.5, VY + 1, V.z - 9.5] },
      { id: 'dl3', name: 'Cô Sò', color: '#c46a3a', pos: [V.x - 3.5, VY + 1, V.z + 2.5], wander: 4 },
      { id: 'dl4', name: 'Bác Dừa', color: '#5a8a3a', pos: [V.x - 22.5, VY + 1, V.z - 9.5], wander: 3 },
      { id: 'dl5', name: 'Bé Ốc', color: '#d0a030', pos: [V.x + 3.5, VY + 1, V.z - 3.5], wander: 5 },
      { id: 'dl6', name: 'Anh Kho', color: '#7a5030', pos: [V.x + 28.5, VY + 1, V.z - 11.5], wander: 2 }
    ];
    return IS;
  };

  // Area names for the HUD
  G.islandAreaAt = function (p, world) {
    const I = G.ISLAND; if (!I.hall) return I.name;
    const h = I.hall;
    if (Math.abs(p.x - h.x) < h.rx + 1 && Math.abs(p.z - h.z) < h.rz + 1 && p.y < h.y + 18 && p.y > h.y - 3) return 'Đại sảnh Đầu Lâu';
    if (I.treasure && Math.hypot(p.x - I.treasure.x, p.z - I.treasure.z) < 10 && p.y < h.y + 10) return 'Kho báu phong ấn';
    if (world && world.skyAt(p.x, p.y + 1.5, p.z) < 7 && Math.hypot(p.x - I.M.x, p.z - I.M.z) < 42) return 'Hang Đầu Lâu';
    if (I.dock && Math.hypot(p.x - I.dock.x, p.z - I.dock.z) < 9) return 'Bến thuyền';
    if (I.entrance && Math.abs(p.x - I.entrance.x) < 12 && p.z > I.entrance.z - 4 && p.z < I.entrance.z + 14) return 'Cửa hang Đầu Lâu';
    if (Math.hypot(p.x - I.V.x, (p.z - I.V.z) * 0.85) < 36) return 'Làng Đảo Đầu Lâu';
    if (Math.hypot((p.x - I.LK.x) / 1.35, p.z - I.LK.z) < I.LK.r + 4) return 'Hồ Gương';
    if (I.lookout && Math.hypot(p.x - I.lookout.x, p.z - I.lookout.z) < 6) return 'Điểm ngắm cảnh';
    if (Math.hypot(p.x - I.M.x, p.z - I.M.z) < 34) return 'Núi Đầu Lâu';
    const s = I.sAt ? I.sAt(Math.floor(p.x), Math.floor(p.z)) : 10;
    if (s < 0) return 'Biển';
    if (s < 7) return 'Bờ biển';
    return 'Rừng đảo';
  };
})();
