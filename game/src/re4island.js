// re4island.js — PART 3 ENVIRONMENT: "Đảo Bí Ẩn" (Resident-Evil-4 style mysterious island).
// A separate 208×72×208 world (the island itself ≈ 160×160 blocks) — ENVIRONMENT ONLY:
//   A  Bến cảng đổ bộ      south: quay, wooden pier, moored transport ship, warehouse, containers, crane, helipad
//   B  Khu rừng bí ẩn      dense spruce/oak forest, creek + wooden bridges, ranger station & camp, lookout, abandoned cabins
//   C  Ngôi làng bị bóc lột medieval village: 10 houses, church with bell tower, plaza, 2 barns, farm, 2 watchtowers, prison
//   D  Nhà tranh La Salaza  small thatched hut on the hill above the village, crammed with papers & files
//   E  Khu công nghiệp      plateau with factory hall, chimneys, tanks, pipes, yard + 3-level underground base & boss arena
// No characters, NPCs, AI, combat, quests, dialogue or cutscenes are created here (empty anchors only).
'use strict';
(function () {
  const WX = 208, WY = 72, WZ = 208, SL = 20;
  const C = { x: 104, z: 104 };          // island centre
  const VC = { x: 66, z: 98 }, VY = 27;  // village centre / ground
  const HUT = { x: 36, z: 40 };          // Salaza's hut (hill top)
  const PL = { x0: 128, z0: 50, x1: 180, z1: 124 }, IY = 30; // industrial plateau
  const FAC = { x0: 140, z0: 62, x1: 172, z1: 90 };             // factory hall walls
  const HB = { x0: 56, z0: 150, x1: 120, z1: 183 }, HY = SL + 2;  // harbour flat area, quay front at z = 183

  const R4 = {
    WX, WY, WZ, SL, C, VC, VY, HUT, PL, IY, FAC, HB, HY,
    name: 'Đảo Bí Ẩn',
    zones: [], areas: [], smoke: [], spawn: null, heli: null, anchors: {}
  };
  G.RE4 = R4;
  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

  G.generateRE4 = function (W) {
    const b = G.B, R = G.rng(31337);
    const set = (x, y, z, id) => W.rawSet(x, y, z, id);
    const get = (x, y, z) => W.get(x, y, z);
    const fill = (x0, y0, z0, x1, y1, z1, id) => {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, z, typeof id === 'function' ? id(x, y, z) : id);
    };
    const zone = (name, x0, y0, z0, x1, y1, z1) => R4.zones.push({ name, b: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)] });
    const area = (name, x0, z0, x1, z1, y0, y1) => R4.areas.push({ name, x0, z0, x1, z1, y0: y0 == null ? -99 : y0, y1: y1 == null ? 999 : y1 });
    R4.zones = []; R4.areas = []; R4.smoke = []; R4.anchors = {}; R4.doors = [];
    const reserved = new Uint8Array(WX * WZ);
    const reserve = (x, z, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Z = z + dz; if (X >= 0 && Z >= 0 && X < WX && Z < WZ) reserved[X + Z * WX] = 1; } };
    const reserveRect = (x0, z0, x1, z1, m) => { m = m || 0; for (let z = z0 - m; z <= z1 + m; z++) for (let x = x0 - m; x <= x1 + m; x++) if (x >= 0 && z >= 0 && x < WX && z < WZ) reserved[x + z * WX] = 1; };
    const isRes = (x, z) => reserved[x + z * WX] === 1;
    const built = new Uint8Array(WX * WZ); // footprints of buildings / pads (roads and margins are not 'built')
    const pick = (arr, x, y, z, s) => arr[Math.floor(G.hash2(x * 31 + y * 7, z, s || 1) * arr.length)];

    // ================================================================== 1. land mask & heightmap
    const S = new Float32Array(WX * WZ), H = new Int16Array(WX * WZ), top = new Uint8Array(WX * WZ);
    const forest = new Float32Array(WX * WZ); // 0..1 forest density
    const rectOut = (x, z, r) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const dx = x - C.x, dz = z - C.z, d = Math.hypot(dx, dz), th = Math.atan2(dz, dx);
      let r = 79 + 7 * Math.sin(3 * th + 0.7) + 5 * Math.sin(5 * th + 1.9) + 3 * Math.sin(9 * th + 0.3);
      r += (G.fbm2(Math.cos(th) * 2 + 4, Math.sin(th) * 2 + 4, 41, 3) - 0.5) * 14;
      let s = r - d + (G.fbm2(x * 0.05, z * 0.05, 9, 4) - 0.5) * 10;
      s = Math.max(s, 54 - Math.hypot(x - VC.x, z - VC.z));          // village always on land
      s = Math.max(s, 24 - Math.hypot(x - HUT.x, z - HUT.z));        // hill peninsula
      s = Math.max(s, 12 - rectOut(x, z, PL) * 1.4);                  // industrial plateau
      // harbour: straight-ish coast with the quay front at z = 183
      const wH = smooth(1 - Math.abs(x - 88) / 38);
      if (wH > 0) s = G.lerp(s, Math.min(40, 183.5 - z), wH);
      S[x + z * WX] = s;
    }
    const sAt = (x, z) => (x < 0 || z < 0 || x >= WX || z >= WZ) ? -50 : S[x + z * WX];
    R4.sAt = sAt;
    const ridgeZ = x => 36 + 5 * Math.sin(x * 0.055 + 1.2);
    const mountainH = (x, z) => {
      const fx = smooth((x - 44) / 22) * smooth((196 - x) / 18);
      if (fx <= 0) return 0;
      const amp = 20 + 18 * G.fbm2(x * 0.035, 3.1, 57, 3);
      let m = amp * Math.exp(-(((z - ridgeZ(x)) / 13) ** 2)) * fx;
      m += 14 * Math.exp(-((x - 126) ** 2 + (z - 32) ** 2) / 260);                   // the highest peak
      m += (G.fbm2(x * 0.11, z * 0.11, 58, 3) - 0.5) * 8 * Math.min(1, m / 10);         // rocky detail
      return Math.max(0, m);
    };
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const i = x + z * WX, s = S[i];
      let h, t;
      if (s < 0) {
        h = SL - 1 - Math.min(11, Math.floor(-s * 0.5));
        t = -s < 5 ? b.SAND : (G.hash2(x, z, 5) < 0.35 ? b.GRAVEL : b.SAND);
        if (h < SL - 6) t = G.hash2(x, z, 9) < 0.5 ? b.GRAVEL : b.STONE;
      } else {
        const mh = mountainH(x, z);
        const hills = Math.max(0, (G.fbm2(x * 0.028, z * 0.028, 21, 4) - 0.36) * 11);
        h = SL + 2 + Math.min(5, Math.max(0, s - 3) * 0.3) + hills + mh;
        h += 13 * Math.exp(-((x - HUT.x) ** 2 + (z - HUT.z) ** 2) / 300);             // Salaza's hill
        t = b.GRASS;
        if (s < 3.5 && mh < 4) { h = SL + 1; t = b.SAND; }
        else if (s < 6 && mh < 4) t = b.SAND;
        h = Math.round(h);
      }
      H[i] = h; top[i] = t;
      // forest density: dense band between harbour and village, lighter elsewhere
      const band = smooth((z - 122) / 8) * smooth((182 - z) / 8) * smooth((x - 18) / 8) * smooth((176 - x) / 8);
      const west = smooth((60 - x) / 14) * smooth((z - 40) / 10); // wooded west slopes around the hill
      forest[i] = Math.max(band * (0.7 + 0.3 * G.fbm2(x * 0.06, z * 0.06, 71, 3)), west * 0.75, 0.38 * G.fbm2(x * 0.04, z * 0.04, 72, 3));
    }
    // ---- flatten: village, plateau, harbour, hut pad
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const i = x + z * WX; if (S[i] < 1) continue;
      const dv = Math.hypot(x - (VC.x + 2), (z - (VC.z + 4)) * 0.95);
      if (dv < 54) { const k = smooth((54 - dv) / 12); H[i] = Math.round(G.lerp(H[i], VY, k)); if (k > 0.5) top[i] = b.GRASS; }
      const dh = rectOut(x, z, HB);
      if (dh < 10 && z > 140) { const k = smooth((10 - dh) / 10); H[i] = Math.round(G.lerp(H[i], HY, k)); if (k > 0.9) top[i] = b.GRASS; }
    }
    // plateau: hard edge (retaining walls are added after the columns)
    for (let z = PL.z0; z <= PL.z1; z++) for (let x = PL.x0; x <= PL.x1; x++) { H[x + z * WX] = IY; top[x + z * WX] = b.GRAVEL; }
    // hut pad
    const hutY = Math.round(H[HUT.x + HUT.z * WX]);
    for (let z = HUT.z - 9; z <= HUT.z + 9; z++) for (let x = HUT.x - 9; x <= HUT.x + 9; x++) {
      const d = Math.hypot(x - HUT.x, z - HUT.z); if (d > 9) continue;
      const k = smooth((9 - d) / 3); H[x + z * WX] = Math.round(G.lerp(H[x + z * WX], hutY, k));
    }
    // surface materials: rock on steep slopes and high ground, forest floor in the woods, mud near water
    for (let z = 1; z < WZ - 1; z++) for (let x = 1; x < WX - 1; x++) {
      const i = x + z * WX; if (S[i] < 0 || top[i] === b.SAND) continue;
      if (x >= PL.x0 && x <= PL.x1 && z >= PL.z0 && z <= PL.z1) continue;
      const h = H[i], sl = Math.max(Math.abs(h - H[i - 1]), Math.abs(h - H[i + 1]), Math.abs(h - H[i - WX]), Math.abs(h - H[i + WX]));
      if (h > SL + 30) top[i] = G.hash2(x, z, 3) < 0.3 ? b.GRAVEL : b.STONE;
      else if (sl >= 3) top[i] = G.hash2(x, z, 4) < 0.35 ? b.MOSSY_COBBLE : b.STONE;
      else if (h > SL + 22 && G.hash2(x, z, 6) < 0.25) top[i] = b.STONE;
      else if (forest[i] > 0.55) top[i] = G.noise2(x * 0.2, z * 0.2, 8) > 0.35 ? b.FOREST_FLOOR : b.GRASS;
    }

    // ================================================================== 2. columns
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
      const i = x + z * WX, h = H[i], t = top[i];
      set(x, 0, z, b.BEDROCK);
      for (let y = 1; y < h; y++) {
        let id = b.STONE;
        if (y < 9 && G.hash2(x * 7 + y, z, 11) < 0.6) id = b.DEEPSTONE;
        if (y >= h - 3) id = t === b.SAND ? (y >= h - 2 ? b.SAND : b.SANDSTONE) : (t === b.GRASS || t === b.FOREST_FLOOR || t === b.GRAVEL) ? b.DIRT : id;
        set(x, y, z, id);
      }
      set(x, h, z, t);
      for (let y = h + 1; y <= SL; y++) set(x, y, z, b.WATER);
    }
    const ground = (x, z) => H[x + z * WX];
    const setH = (x, z, h, t) => {
      const i = x + z * WX, old = H[i];
      if (h > old) for (let y = old; y < h; y++) set(x, y, z, y < h - 3 ? b.STONE : b.DIRT);
      else for (let y = h + 1; y <= old; y++) set(x, y, z, y <= SL ? b.WATER : 0);
      set(x, h, z, t || b.GRASS); H[i] = h;
    };
    // plateau retaining walls (stained concrete with mossy bands) where the land outside is lower
    for (let z = PL.z0; z <= PL.z1; z++) for (let x = PL.x0; x <= PL.x1; x++) {
      if (x !== PL.x0 && x !== PL.x1 && z !== PL.z0 && z !== PL.z1) continue;
      let low = IY;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Z = z + dz; if (X < PL.x0 || X > PL.x1 || Z < PL.z0 || Z > PL.z1) low = Math.min(low, X >= 0 && Z >= 0 && X < WX && Z < WZ ? ground(X, Z) : SL); }
      if (low < IY - 1) for (let y = Math.max(1, low - 1); y <= IY; y++) set(x, y, z, (y % 5 === 0) ? b.MOSSY_BRICK : (G.hash2(x + y, z, 13) < 0.3 ? b.CONCRETE : b.CONCRETE_STAIN));
    }

    // ================================================================== 3. roads & trails
    const roadCells = new Map(); // idx -> walking height (kept clear of foliage, bridged over water)
    function trail(points, w, mat, opts) {
      opts = opts || {};
      const orig = H.slice(), best = new Map();
      const centre = []; let lastH = null, lastKey = -1;
      for (let p = 0; p < points.length - 1; p++) {
        const [ax, az] = points[p], [bx, bz] = points[p + 1], L = Math.max(1, Math.hypot(bx - ax, bz - az));
        for (let t = 0; t <= L; t += 0.3) {
          const fx = ax + (bx - ax) * t / L, fz = az + (bz - az) * t / L, x = Math.round(fx), z = Math.round(fz), key = x + z * WX;
          if (key === lastKey) continue;
          let h = orig[key];
          if (opts.flatY != null) h = opts.flatY;
          if (lastH !== null) h = G.clamp(h, lastH - 1, lastH + 1);
          centre.push([fx, fz, h]); lastH = h; lastKey = key;
        }
      }
      for (const [fx, fz, h] of centre) {
        for (let dz = -w - 1; dz <= w + 1; dz++) for (let dx = -w - 1; dx <= w + 1; dx++) {
          const X = Math.round(fx) + dx, Z = Math.round(fz) + dz; if (X < 1 || Z < 1 || X >= WX - 1 || Z >= WZ - 1) continue;
          const d = Math.hypot(X - fx, Z - fz); if (d > w + 0.75) continue;
          const k = X + Z * WX, cur = best.get(k);
          if (!cur || d < cur[0]) best.set(k, [d, h]);
        }
      }
      const hm = new Map(); for (const [k, [, h]] of best) hm.set(k, h);
      for (let iter = 0, changed = true; changed && iter < 20; iter++) {
        changed = false;
        for (const [k, h] of hm) for (const o of [1, -1, WX, -WX]) { const hn = hm.get(k + o); if (hn != null && hn < h - 1) { hm.set(k + o, h - 1); changed = true; } }
      }
      const cells = new Map();
      for (const [k, h] of hm) {
        const X = k % WX, Z = (k / WX) | 0;
        if (sAt(X, Z) < 0) continue;
        setH(X, Z, h, mat(X, Z));
        for (let y = h + 1; y <= h + 4; y++) set(X, y, Z, 0);
        cells.set(k, h); roadCells.set(k, h);
      }
      for (const k of hm.keys()) { const X = k % WX, Z = (k / WX) | 0; reserve(X, Z, 1); }
      for (const [i, h] of cells) { // each 1-block rise is a stair (walkable without jumping)
        const X = i % WX, Z = (i / WX) | 0;
        if ([1, -1, WX, -WX].some(o => cells.get(i + o) === h - 1)) { set(X, h, Z, opts.stair || b.STAIRS); for (let y = h - 3; y < h; y++) if (get(X, y, Z) === 0) set(X, y, Z, b.DIRT); }
      }
      return cells;
    }
    const dirtRoad = (x, z) => { const r = G.hash2(x, z, 12); return r < 0.18 ? b.GRAVEL : r < 0.24 ? b.MUD : b.PATH; };
    const gravelRoad = (x, z) => { const r = G.hash2(x, z, 14); return r < 0.45 ? b.GRAVEL : r < 0.75 ? b.PATH : b.COBBLE; };
    const cobbleRoad = (x, z) => { const r = G.hash2(x, z, 15); return r < 0.5 ? b.COBBLE : r < 0.7 ? b.MOSSY_COBBLE : r < 0.85 ? b.GRAVEL : b.STONEBRICK; };
    // A → C : harbour road through the forest to the village south gate
    trail([[88, 152], [93, 156 - 4], [91, 145], [85, 137], [75, 130], [66, 125]], 1, dirtRoad, { stair: b.STAIRS_WOOD });
    // C → E : old cobbled road from the village east gate over the river up to the factory gate
    trail([[VC.x + 30, VC.z - 1], [106, 97], [116, 96], [124, 94], [131, 94]], 1, cobbleRoad);
    // C → D : switchback dirt path up the hill to Salaza's hut
    trail([[VC.x - 10, VC.z - 30], [50, 62], [45, 57], [50, 52], [44, 48], [36, 46]], 1, dirtRoad, { stair: b.STAIRS_WOOD });
    // forest side paths: ranger station, lookout, abandoned cabins
    trail([[91, 145], [94, 141]], 0, dirtRoad, { stair: b.STAIRS_WOOD });
    trail([[93, 142], [95, 146], [101, 148], [106, 148]], 0, dirtRoad, { stair: b.STAIRS_WOOD }); // ranger station → camp
    trail([[92, 150], [84, 152], [80, 154]], 0, dirtRoad, { stair: b.STAIRS_WOOD });
    trail([[85, 137], [74, 145], [67, 153]], 0, dirtRoad, { stair: b.STAIRS_WOOD });
    trail([[93, 154], [104, 154], [116, 152], [124, 150], [128, 148]], 0, dirtRoad, { stair: b.STAIRS_WOOD });
    // harbour approach road (flat)
    trail([[88, 174], [88, 152]], 1, gravelRoad, { flatY: HY });

    // ================================================================== 4. river, creek, pond
    const water = new Uint8Array(WX * WZ);
    G.URLQ_DEEPCREEK = new URLSearchParams(location.search).has('deepcreek');
    const H0 = H.slice();   // [C] ground before any carving: the depth cap measures against it, not against cells this stream already dug
    function stream(points, width, startY, maxDepth) {
      let wy = startY;
      for (let p = 0; p < points.length - 1; p++) {
        const [ax, az] = points[p], [bx, bz] = points[p + 1], L = Math.hypot(bx - ax, bz - az);
        for (let t = 0; t <= L; t += 0.5) {
          const x = Math.round(ax + (bx - ax) * t / L), z = Math.round(az + (bz - az) * t / L);
          const gy = ground(x, z);
          wy = Math.max(SL, Math.min(wy, Math.max(SL, gy - 1)));
          if (maxDepth && !G.URLQ_DEEPCREEK) wy = Math.max(wy, H0[x + z * WX] - maxDepth);   // [C] 26/11 never more than maxDepth under the ground (user: "rãnh suối sâu chỗ cây cầu gỗ")
          for (let dz = -width; dz <= width; dz++) for (let dx = -width; dx <= width; dx++) {
            const X = x + dx, Z = z + dz; if (X < 1 || Z < 1 || X >= WX - 1 || Z >= WZ - 1 || sAt(X, Z) < 0) continue;
            if (Math.abs(dx) === width && Math.abs(dz) === width && width > 1) continue;
            for (let y = wy + 1; y <= ground(X, Z); y++) set(X, y, Z, 0);
            set(X, wy, Z, b.WATER); set(X, wy - 1, Z, G.hash2(X, Z, 8) < 0.5 ? b.GRAVEL : b.SAND);
            if (width > 1 && Math.abs(dx) + Math.abs(dz) <= width) set(X, wy - 1, Z, b.WATER), set(X, wy - 2, Z, b.GRAVEL);
            H[X + Z * WX] = wy - 1; water[X + Z * WX] = 1; reserved[X + Z * WX] = 1;
          }
        }
      }
    }
    // spring pool at the foot of the mountain, then the river runs south to the sea
    const SP = { x: 115, z: 58 }, spY = Math.min(...[-3, 0, 3].flatMap(d => [ground(SP.x + d, SP.z - 3), ground(SP.x + d, SP.z + 3)])) - 1;
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const X = SP.x + dx, Z = SP.z + dz, d = Math.hypot(dx, dz * 1.2); if (d > 4.2) continue;
      for (let y = spY - 1; y <= ground(X, Z); y++) set(X, y, Z, y <= spY ? b.WATER : 0);
      set(X, spY - 2, Z, b.GRAVEL); H[X + Z * WX] = spY - 2; water[X + Z * WX] = 1; reserved[X + Z * WX] = 1;
      if (d > 3.2 && dz < 0) for (let y = spY + 1; y <= spY + 3; y++) set(X, y, Z, G.hash2(X, y, 48) < 0.4 ? b.MOSSY_COBBLE : b.STONE); // rocky back wall
    }
    stream([[SP.x, SP.z + 3], [114, 72], [117, 86], [118, 100], [118, 116], [119, 128], [124, 144], [127, 160], [131, 176], [136, 194]], 2, spY, 3);
    // pond in the west forest and the creek that feeds the river
    const PO = { x: 47, z: 150 };
    const pondY = ground(PO.x, PO.z) - 1;
    for (let dz = -7; dz <= 7; dz++) for (let dx = -8; dx <= 8; dx++) {
      const X = PO.x + dx, Z = PO.z + dz, e = Math.hypot(dx / 1.2, dz) + (G.noise2(X * 0.3, Z * 0.3, 77) - 0.5) * 2.5;
      if (e < 5.5) { const dep = e < 3 ? 2 : 1; for (let y = pondY - dep + 1; y <= ground(X, Z); y++) set(X, y, Z, y <= pondY ? b.WATER : 0); set(X, pondY - dep, Z, b.MUD); H[X + Z * WX] = pondY - dep; water[X + Z * WX] = 1; reserved[X + Z * WX] = 1; }
      else if (e < 7) { if (ground(X, Z) > pondY + 1) setH(X, Z, Math.max(pondY + 1, ground(X, Z) - 1), b.MUD); else set(X, ground(X, Z), Z, G.hash2(X, Z, 6) < 0.5 ? b.MUD : b.GRASS); }
    }
    stream([[PO.x + 6, PO.z - 2], [66, 143], [78, 139], [86, 137], [96, 135], [106, 133], [117, 131]], 1, pondY, 2);
    // water columns: no gravel bands sandwiched between water (cascades stay clean), no air under water
    for (let z = 1; z < WZ - 1; z++) for (let x = 1; x < WX - 1; x++) {
      if (!water[x + z * WX]) continue;
      let top = -1; for (let y = WY - 1; y > SL; y--) if (get(x, y, z) === b.WATER) { top = y; break; }
      if (top < 0) continue;
      for (let y = top - 1; y > SL; y--) { const id = get(x, y, z); if (id === b.WATER) continue; if ((id === b.GRAVEL || id === b.SAND || id === 0) && get(x, y - 1, z) === b.WATER) { set(x, y, z, b.WATER); continue; } break; }
      // support: a water block must never float over air
      for (let y = top; y > 1; y--) { if (get(x, y, z) !== b.WATER) break; if (get(x, y - 1, z) === 0) set(x, y - 1, z, b.GRAVEL); }
    }
    // ---- bridges: every road cell whose ground was cut away by water gets a deck, supports and railings
    {
      const deck = [];
      for (const [k, h] of roadCells) {
        const X = k % WX, Z = (k / WX) | 0;
        if (!water[k] && G.BLOCKS[get(X, h, Z)].solid) continue;
        deck.push([X, Z, h]);
      }
      const isDeck = new Set(deck.map(([X, Z]) => X + Z * WX));
      for (const [X, Z, h] of deck) {
        const stone = X > 108 && Z < 110; // the old road bridge to the factory is stone, forest bridges are wood
        set(X, h, Z, stone ? (G.hash2(X, Z, 30) < 0.25 ? b.MOSSY_BRICK : b.STONEBRICK) : b.OLD_PLANKS);
        for (let y = h + 1; y <= h + 4; y++) set(X, y, Z, 0);
        if ((X + Z) % 3 === 0) for (let y = h - 1; y > 1 && (get(X, y, Z) === b.WATER || get(X, y, Z) === 0); y--) set(X, y, Z, stone ? b.STONEBRICK : b.OLD_LOG);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = X + dx, nz = Z + dz, nk = nx + nz * WX;
          if (roadCells.has(nk) || isDeck.has(nk)) continue;
          if (G.BLOCKS[get(nx, h, nz)].solid && get(nx, h + 1, nz) === 0 && !water[nk]) continue;
          set(nx, h, nz, stone ? b.STONEBRICK : b.OLD_PLANKS); set(nx, h + 1, nz, stone ? b.STONEBRICK : b.FENCE);
          if (stone && (nx + nz) % 4 === 0) set(nx, h + 2, nz, b.LANTERN);
          set(nx, h + 2 + (stone && (nx + nz) % 4 === 0 ? 1 : 0), nz, 0);
        }
        zone(stone ? 'Cầu đá cũ' : 'Cầu gỗ', X, h, Z, X, h + 1, Z);
      }
      // a deck that climbs with the road keeps its steps walkable (stair blocks, no jumping)
      for (const [X, Z, h] of deck) if ([1, -1, WX, -WX].some(o => roadCells.get(X + Z * WX + o) === h - 1)) set(X, h, Z, X > 108 && Z < 110 ? b.STAIRS : b.STAIRS_WOOD);
    }

    // ================================================================== 5. building helpers
    const clear = (x0, y0, z0, x1, y1, z1) => fill(x0, y0, z0, x1, y1, z1, 0);
    // flat pad at height y (foundation fills dips, clears above)
    function pad(x0, z0, x1, z1, y, floor, found, opts) {
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const g = ground(x, z);
        for (let yy = Math.min(g, y); yy < y; yy++) set(x, yy, z, found || b.COBBLE);
        for (let yy = y + 1; yy <= Math.max(g, y) + 1; yy++) set(x, yy, z, 0);
        set(x, y, z, typeof floor === 'function' ? floor(x, z) : (floor || b.PLANKS)); H[x + z * WX] = y;
      }
      // steps down from the pad edge wherever the ground outside is lower (every building can be walked into)
      const isWood = id => id === b.PLANKS || id === b.OLD_PLANKS || id === b.DARK_PLANKS;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        if (x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let X = x + dx, Z = z + dz; if (X >= x0 && X <= x1 && Z >= z0 && Z <= z1) continue;
          if (X < 1 || Z < 1 || X >= WX - 1 || Z >= WZ - 1 || water[X + Z * WX] || sAt(X, Z) < 0) continue;
          let gn = ground(X, Z); if (gn >= y || gn < y - 6) continue;
          if (get(x, y + 1, z) !== 0 && G.BLOCKS[get(x, y + 1, z)].render !== 'cross') continue; // a wall or post stands on this edge cell
          const stair = isWood(get(x, y, z)) ? b.STAIRS_WOOD : b.STAIRS;
          set(x, y, z, stair);
          // longer drop: a short flight outward — only where a road / trail arrives (no stair terraces all around)
          let nearRoad = false; for (let dz2 = -1; dz2 <= 1 && !nearRoad; dz2++) for (let dx2 = -1; dx2 <= 1; dx2++) if (roadCells.has(X + dx2 + (Z + dz2) * WX)) { nearRoad = true; break; }
          if (!nearRoad && !(opts && opts.flights)) continue;
          for (let k = 1, h = y - 1; h > gn && k <= 5; k++, h--) {
            if (built[X + Z * WX] || water[X + Z * WX] || X < 1 || Z < 1 || X >= WX - 1 || Z >= WZ - 1) break;
            setH(X, Z, h, stair); for (let yy = h + 1; yy <= h + 3; yy++) if (get(X, yy, Z) && G.BLOCKS[get(X, yy, Z)].render !== 'cube') set(X, yy, Z, 0);
            X += dx; Z += dz; gn = ground(X, Z);
          }
        }
      }
      reserveRect(x0, z0, x1, z1, 1);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) built[x + z * WX] = 1;
    }
    function lampPost(x, z, h, base) {
      const g = ground(x, z); if (base) set(x, g + 1, z, base);
      const y0 = g + (base ? 2 : 1);
      for (let y = y0; y < y0 + (h || 3); y++) set(x, y, z, b.FENCE);
      set(x, y0 + (h || 3), z, b.LANTERN); reserve(x, z, 0);
      zone('Cột đèn', x, g + 1, z, x, y0 + (h || 3), z);
    }
    // gable / hip roof over a rectangle (overhang 1), walls of gable ends in `gable` material
    function roof(x0, z0, x1, z1, y, mat, style, gable, ridgeMat) {
      if (style === 'gableX') { // ridge runs along x
        for (let k = 0; z0 - 1 + k <= z1 + 1 - k; k++) {
          const ya = y + k, za = z0 - 1 + k, zb = z1 + 1 - k, ridge = za >= zb - 1;
          for (let x = x0 - 1; x <= x1 + 1; x++) { set(x, ya, za, ridge && ridgeMat ? ridgeMat : mat); set(x, ya, zb, ridge && ridgeMat ? ridgeMat : mat); }
          for (let z = za + 1; z < zb; z++) { set(x0, ya, z, gable); set(x1, ya, z, gable); }
        }
      } else if (style === 'gableZ') {
        for (let k = 0; x0 - 1 + k <= x1 + 1 - k; k++) {
          const ya = y + k, xa = x0 - 1 + k, xb = x1 + 1 - k, ridge = xa >= xb - 1;
          for (let z = z0 - 1; z <= z1 + 1; z++) { set(xa, ya, z, ridge && ridgeMat ? ridgeMat : mat); set(xb, ya, z, ridge && ridgeMat ? ridgeMat : mat); }
          for (let x = xa + 1; x < xb; x++) { set(x, ya, z0, gable); set(x, ya, z1, gable); }
        }
      } else { // hip / pyramid
        for (let k = 0; x0 - 1 + k <= x1 + 1 - k && z0 - 1 + k <= z1 + 1 - k; k++) {
          for (let x = x0 - 1 + k; x <= x1 + 1 - k; x++) { set(x, y + k, z0 - 1 + k, mat); set(x, y + k, z1 + 1 - k, mat); }
          for (let z = z0 - 1 + k; z <= z1 + 1 - k; z++) { set(x0 - 1 + k, y + k, z, mat); set(x1 + 1 - k, y + k, z, mat); }
        }
      }
    }
    // spiral wooden/stone stair inside a 5×5 tower (ring around a centre post); top platform at yTop (walk yTop+1)
    function spiral(cx, cz, y0, yTop, step, post) {
      const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
      for (let y = y0 + 1; y <= yTop; y++) set(cx, y, cz, post || b.OLD_LOG);
      const n = yTop - y0; // steps: block at y0+1+i (i = 0..n-1); last one is level with the platform
      for (let i = 0; i < n; i++) {
        const [dx, dz] = ring[i % 8], X = cx + dx, Z = cz + dz, y = y0 + 1 + i;
        set(X, y, Z, step || b.STAIRS_WOOD);
        for (let yy = y + 1; yy <= y + 3; yy++) if (yy <= yTop + 3) set(X, yy, Z, 0);
      }
      // platform holes above the last few steps (headroom while climbing)
      for (let i = Math.max(0, n - 4); i < n - 1; i++) { const [dx, dz] = ring[i % 8]; set(cx + dx, yTop, cz + dz, 0); }
    }
    // railing cage around a 5×5 spiral tower: fences on every other level (a 1-block gap can't be fallen through),
    // with the doorway left open at the bottom on the west side (where the first step is)
    function towerRails(cx, cz, g, yT, mat) {
      for (let y = g + 2; y < yT; y += 2) for (let d = -1; d <= 1; d++) for (const [x, z] of [[cx + d, cz - 2], [cx + d, cz + 2], [cx - 2, cz + d], [cx + 2, cz + d]]) {
        if (get(x, y, z) === 0) set(x, y, z, mat || b.FENCE);
      }
      for (const z of [cz - 1, cz]) for (let y = g + 1; y <= g + 3; y++) set(cx - 2, y, z, 0); // doorway
    }
    // pieces of furniture placed along the inside of a room's walls, away from doors
    function furnish(x0, z0, x1, z1, y, doors, items, seed) {
      const RR = G.rng(seed || 7), spots = [];
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const wall = x === x0 || x === x1 || z === z0 || z === z1; if (!wall) continue;
        if (doors.some(([dx, dz]) => Math.abs(dx - x) + Math.abs(dz - z) <= 1)) continue;
        if (get(x, y, z) !== 0) continue;
        spots.push([x, z]);
      }
      for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(RR() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
      for (const it of items) {
        const s = spots.pop(); if (!s) break;
        const [x, z] = s;
        if (Array.isArray(it)) { it.forEach((id, k) => set(x, y + k, z, id)); }
        else if (it === 'table') { set(x, y, z, b.TABLE); set(x, y + 1, z, RR() < 0.5 ? b.CANDLE : b.PAPERS); }
        else if (it === 'bed') { set(x, y, z, b.BED); const nb = spots.findIndex(([a, c]) => Math.abs(a - x) + Math.abs(c - z) === 1); if (nb >= 0) { const [a, c] = spots.splice(nb, 1)[0]; set(a, y, c, b.BED); } }
        else set(x, y, z, it);
      }
    }
    // general house: timber-framed walls, stone base, windows, door(s), roof, chimney, interior
    function house(o) {
      const { x0, z0, x1, z1 } = o, y0 = o.y != null ? o.y : VY, h = o.h || 4, topY = y0 + h, RR = G.rng(o.seed || (x0 * 13 + z0));
      zone(o.name, x0 - 1, y0, z0 - 1, x1 + 1, topY + 12, z1 + 1);
      pad(x0 - 1, z0 - 1, x1 + 1, z1 + 1, y0, (x, z) => (x < x0 || x > x1 || z < z0 || z > z1) ? (o.apron || b.PATH) : (o.floor || b.OLD_PLANKS), b.COBBLE);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (let y = y0 + 1; y <= topY + 10; y++) set(x, y, z, 0);
      const wallAt = (x, y, z) => {
        const ex = x === x0 || x === x1, ez = z === z0 || z === z1, corner = ex && ez;
        if (corner) return o.corner || b.OLD_LOG;
        if (y === y0 + 1 && o.base) return o.base;
        if (o.frame && (y === topY || (o.h2 && y === y0 + o.h2))) return o.frame;
        if (o.frame && !o.noPosts && ((ex && (z - z0) % 4 === 0) || (ez && (x - x0) % 4 === 0))) return o.frame;
        let m = typeof o.wall === 'function' ? o.wall(x, y, z) : (o.wall || b.PLASTER);
        if (o.weather && G.hash2(x * 3 + y, z, 21) < o.weather) m = o.weatherMat || b.BRICK; // patches where plaster fell off
        return m;
      };
      for (let y = y0 + 1; y <= topY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        if (!(x === x0 || x === x1 || z === z0 || z === z1)) continue;
        set(x, y, z, wallAt(x, y, z));
      }
      // windows (pairs of panes at y0+2..3), some lit from inside
      const win = (x, z) => { const lit = o.lit && G.hash2(x, z, 22) < o.lit; for (let y = y0 + 2; y <= y0 + 3; y++) set(x, y, z, lit ? b.WINDOW_LIT : (o.broken ? 0 : b.GLASS)); if (o.h2) for (let y = y0 + o.h2 + 2; y <= y0 + o.h2 + 3 && y < topY; y++) set(x, y, z, lit ? b.WINDOW_LIT : b.GLASS); };
      for (let x = x0 + 2; x < x1 - 1; x += 3) { win(x, z0); win(x, z1); }
      for (let z = z0 + 2; z < z1 - 1; z += 3) { win(x0, z); win(x1, z); }
      // doors (1 wide, 2 high) — closed ones are boarded up
      const doors = o.doors || [o.door];
      for (const d of doors) {
        const [dx, dz, closed] = d;
        if (closed) { set(dx, y0 + 1, dz, b.DARK_PLANKS); set(dx, y0 + 2, dz, b.DARK_PLANKS); continue; }
        set(dx, y0 + 1, dz, 0); set(dx, y0 + 2, dz, 0); set(dx, y0 + 3, dz, o.frame || b.DARK_PLANKS);
        const ox = dx === x0 ? -1 : dx === x1 ? 1 : 0, oz = dz === z0 ? -1 : dz === z1 ? 1 : 0;
        R4.doors.push({ name: o.name, door: [dx, dz], dir: [ox, oz], y: y0 });
        for (let k = 1; k <= 2; k++) { const X = dx + ox * k, Z = dz + oz * k; if (ground(X, Z) === y0 && !G.BLOCKS[get(X, y0, Z)].step) { set(X, y0, Z, k === 1 ? b.STONEBRICK : b.PATH); set(X, y0 + 1, Z, 0); set(X, y0 + 2, Z, 0); } }
        // steps down from the doorstep when the ground in front of the door is lower
        { let X = dx + ox, Z = dz + oz, h = y0; const st = o.floor === b.CONCRETE ? b.STAIRS : b.STAIRS_WOOD;
          for (let k = 0; k < 6; k++) {
            const NX = X + ox, NZ = Z + oz; if (NX < 1 || NZ < 1 || NX >= WX - 1 || NZ >= WZ - 1 || water[NX + NZ * WX] || built[NX + NZ * WX] || sAt(NX, NZ) < 0) break;
            const gn = ground(NX, NZ);
            if (gn >= h - 1) { if (gn === h - 1 && !G.BLOCKS[get(X, h, Z)].step) set(X, h, Z, st); break; }
            set(X, h, Z, st); setH(NX, NZ, h - 1, st); for (let y = h; y <= h + 2; y++) set(NX, y, NZ, 0);
            X = NX; Z = NZ; h--;
          } }
      }
      // upper floor + inner stair
      if (o.h2) {
        for (let z = z0 + 1; z <= z1 - 1; z++) for (let x = x0 + 1; x <= x1 - 1; x++) set(x, y0 + o.h2, z, b.OLD_PLANKS);
        // stair along the far wall (from the first door)
        const sx = x1 - 1;
        for (let k = 0; k < o.h2; k++) { const Z = z0 + 1 + k; set(sx, y0 + 1 + k, Z, b.STAIRS_WOOD); for (let y = y0 + 2 + k; y <= y0 + o.h2 + 2; y++) if (y > y0 + 1 + k) set(sx, y, Z, 0); }
        for (let k = 0; k < o.h2 + 1; k++) set(sx - 1, y0 + o.h2 + 1, z0 + 1 + k, b.FENCE);
        set(sx - 1, y0 + o.h2 + 1, z0 + 1 + o.h2, 0);
      }
      const rm = o.roof || b.ROOF_TILE;
      roof(x0, z0, x1, z1, topY + 1, rm, o.roofStyle || ((x1 - x0) >= (z1 - z0) ? 'gableX' : 'gableZ'), o.gable || o.wall && typeof o.wall !== 'function' ? (o.gable || o.wall) : b.OLD_PLANKS, o.ridge);
      if (o.holes) for (let k = 0; k < o.holes; k++) { // broken roof (abandoned houses)
        const X = x0 + 1 + Math.floor(RR() * (x1 - x0 - 1)), Z = z0 + 1 + Math.floor(RR() * (z1 - z0 - 1));
        for (let y = topY + 1; y <= topY + 8; y++) if (get(X, y, Z) === rm) { set(X, y, Z, 0); if (RR() < 0.5) set(X + 1, y, Z, 0); break; }
      }
      // chimney
      if (o.chimney) {
        const [cx, cz] = o.chimney;
        let yTop = topY + 1; while (get(cx, yTop, cz) !== 0 && yTop < WY - 3) yTop++;
        for (let y = y0 + 1; y <= yTop + 1; y++) set(cx, y, cz, y <= y0 + 1 ? b.COBBLE : (y > topY ? b.BRICK : b.COBBLE));
        set(cx, yTop + 2, cz, 0);
        R4.smoke.push({ x: cx + 0.5, y: yTop + 2.2, z: cz + 0.5, rate: 0.8, size: 1 });
        // hearth glow
        const ix = cx === x0 ? cx + 1 : cx === x1 ? cx - 1 : cx, iz = cz === z0 ? cz + 1 : cz === z1 ? cz - 1 : cz;
        if (get(ix, y0 + 1, iz) === 0) set(ix, y0 + 1, iz, b.LANTERN);
      }
      // interior
      set((x0 + x1) >> 1, topY, (z0 + z1) >> 1, o.dark ? 0 : b.LANTERN);
      const dl = doors.filter(d => !d[2]).map(d => [d[0], d[1]]);
      furnish(x0 + 1, z0 + 1, x1 - 1, z1 - 1, y0 + 1, dl.concat(o.h2 ? [1, 2, 3, 4, 5, 6].flatMap(k => [[x1 - 1, z0 + k], [x1 - 2, z0 + k]]) : []), o.items || ['bed', 'table', b.CHEST, b.BARREL, b.BOOKSHELF, b.CRAFT_TABLE, b.STAIRS_WOOD], o.seed || x0 * 7 + z1);
      if (o.h2) furnish(x0 + 1, z0 + 1, x1 - 3, z1 - 1, y0 + o.h2 + 1, [], ['bed', b.CHEST, b.BOOKSHELF, 'table'], (o.seed || 3) + 5);
      if (o.rug) for (let z = z0 + 2; z <= z1 - 2; z++) for (let x = x0 + 2; x <= x1 - 2; x++) if (get(x, y0 + 1, z) === 0 && (x + z) % 2 === 0) set(x, y0, z, o.rug);
      return { x0, z0, x1, z1, y0, topY };
    }

    // ================================================================== 6. ZONE A — harbour
    {
      // flat quay area: gravel / concrete / old planks
      for (let z = 158; z <= HB.z1; z++) for (let x = HB.x0; x <= HB.x1; x++) {
        if (sAt(x, z) < -0.5 && z < HB.z1 - 1) continue;
        const front = z >= HB.z1 - 1;
        setH(x, z, HY, front ? (G.hash2(x, z, 31) < 0.3 ? b.MOSSY_BRICK : b.STONEBRICK) : z > 170 ? (G.hash2(x, z, 32) < 0.55 ? b.CONCRETE_STAIN : b.CONCRETE) : (G.hash2(x, z, 33) < 0.6 ? b.GRAVEL : b.PATH));
        for (let y = HY + 1; y <= HY + 6; y++) if (!roadCells.has(x + z * WX)) set(x, y, z, 0);
      }
      // quay wall face down to the sea floor
      for (let x = HB.x0; x <= HB.x1; x++) for (let y = 2; y <= HY; y++) { const z = HB.z1; set(x, y, z, y > SL - 2 && y <= SL + 1 ? b.MOSSY_BRICK : b.STONEBRICK); }
      reserveRect(HB.x0, 158, HB.x1, HB.z1, 0);
      zone('Bờ kè bến cảng', HB.x0, 2, HB.z1 - 1, HB.x1, HY, HB.z1);
      // bollards + lamp posts along the quay
      for (let x = HB.x0 + 3; x <= HB.x1 - 3; x += 7) { set(x, HY + 1, HB.z1 - 1, b.OLD_LOG); if ((x - HB.x0) % 14 === 3) lampPost(x + 2, HB.z1 - 2, 3); }
      // wooden pier with piles + T head
      const PX0 = 84, PX1 = 87, PZ0 = HB.z1 + 1, PZ1 = 200;
      for (let z = PZ0; z <= PZ1; z++) for (let x = PX0; x <= PX1; x++) { set(x, HY, z, b.OLD_PLANKS); for (let y = HY + 1; y <= HY + 4; y++) set(x, y, z, 0); }
      for (let z = 197; z <= PZ1; z++) for (let x = 79; x <= 92; x++) set(x, HY, z, b.OLD_PLANKS);
      for (let z = PZ0 + 1; z <= PZ1; z += 4) for (const x of [PX0 - 1, PX1 + 1]) { for (let y = 2; y <= HY + 1; y++) if (get(x, y, z) === b.WATER || get(x, y, z) === 0 || y >= HY) set(x, y, z, b.OLD_LOG); }
      for (const x of [79, 92]) for (const z of [197, 200]) { for (let y = 2; y <= HY + 1; y++) set(x, y, z, b.OLD_LOG); }
      set(79, HY + 2, 200, b.LANTERN); set(92, HY + 2, 197, b.LANTERN);
      for (let x = 80; x <= 91; x++) if (x < PX0 || x > PX1) set(x, HY + 1, 200, b.FENCE);
      set(80, HY + 1, 198, b.BARREL); set(81, HY + 1, 198, b.BARREL); set(80, HY + 1, 199, b.CHEST); set(91, HY + 1, 199, b.BARREL);
      zone('Cầu tàu', 79, SL - 2, PZ0, 92, HY + 3, PZ1);
      // crane at the root of the pier (girder tower + arm over the water)
      { const cx = 80, cz = 181;
        for (let y = HY + 1; y <= HY + 13; y++) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set(cx + dx, y, cz + dz, b.GIRDER);
        fill(cx - 1, HY + 14, cz - 1, cx + 2, HY + 14, cz + 2, b.STEEL_PLATE); fill(cx, HY + 15, cz, cx + 1, HY + 16, cz + 1, b.STEEL_WALL); set(cx, HY + 16, cz, b.GLASS);
        for (let z = cz + 2; z <= cz + 14; z++) set(cx, HY + 15, z, b.GIRDER);
        for (let z = cz - 4; z < cz; z++) set(cx, HY + 15, z, b.GIRDER); fill(cx, HY + 14, cz - 5, cx + 1, HY + 15, cz - 4, b.CONCRETE);
        for (let y = HY + 9; y <= HY + 14; y++) set(cx, y, cz + 13, b.FENCE); set(cx, HY + 8, cz + 13, b.STEEL_PLATE);
        fill(cx - 1, HY + 1, cz - 1, cx + 2, HY + 1, cz + 2, b.HAZARD); for (let y = HY + 1; y <= HY + 13; y++) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set(cx + dx, y, cz + dz, b.GIRDER);
        set(cx, HY + 14, cz + 1, b.WARN_LAMP);
        zone('Cần cẩu cảng', cx - 1, HY, cz - 6, cx + 2, HY + 17, cz + 15);
      }
      // transport ship moored east of the pier (hull, deck, bridge house, mast, containers on deck)
      { const sx0 = 93, sx1 = 102, sz0 = 186, sz1 = 205, keel = SL - 4, deckY = HY + 1;
        const halfW = z => { const t = (z - sz0) / (sz1 - sz0); return t > 0.82 ? Math.max(1, Math.round(4.5 * (1 - (t - 0.82) / 0.18 * 0.8))) : t < 0.06 ? 4 : 4.5; };
        const cxs = (sx0 + sx1) / 2;
        for (let z = sz0; z <= sz1; z++) {
          const hw = halfW(z);
          for (let x = sx0; x <= sx1; x++) {
            const dx = Math.abs(x + 0.5 - (cxs + 0.5)); if (dx > hw + 0.01) continue;
            const edge = dx > hw - 1 || z === sz0 || z === sz1 || halfW(z + 1) < dx + 0.5;
            for (let y = keel; y <= deckY; y++) {
              const bottomRow = y === keel || (y < keel + 2 && dx > hw - 2);
              if (edge || bottomRow) set(x, y, z, y >= SL - 1 && y <= SL ? b.RUST_METAL : y > SL ? (y === deckY - 1 ? b.HAZARD : b.STEEL_WALL) : b.RUST_METAL);
              else set(x, y, z, 0); // dry hold inside the hull
            }
            set(x, deckY, z, edge ? b.STEEL_WALL : (G.hash2(x, z, 40) < 0.3 ? b.STEEL_PLATE : b.OLD_PLANKS));
            if (edge) set(x, deckY + 1, z, b.GATE);
            for (let y = deckY + 2; y <= deckY + 6; y++) set(x, y, z, 0);
          }
        }
        // hold below deck: floor + lamp
        for (let z = sz0 + 2; z <= sz1 - 5; z++) for (let x = sx0 + 2; x <= sx1 - 2; x++) { set(x, keel + 1, z, b.STEEL_PLATE); for (let y = keel + 2; y < deckY; y++) set(x, y, z, 0); }
        set(sx0 + 4, deckY - 1, sz0 + 9, b.CEIL_LAMP); set(sx0 + 5, keel + 2, sz0 + 6, b.BARREL); set(sx0 + 3, keel + 2, sz0 + 12, b.CHEST);
        // hatch + ladder-stair into the hold
        for (let k = 0; k < deckY - keel - 1; k++) { set(sx1 - 2, deckY - k, sz0 + 6 + k, 0); set(sx1 - 2, deckY - 1 - k, sz0 + 6 + k, b.STAIRS); for (let y = deckY - k; y <= deckY + 2; y++) set(sx1 - 2, y, sz0 + 6 + k, 0); }
        // bridge house at the stern (north end), 2 decks with windows
        const bx0 = sx0 + 1, bx1 = sx1 - 1, bz0 = sz0 + 1, bz1 = sz0 + 5, by = deckY;
        for (let y = by + 1; y <= by + 7; y++) for (let z = bz0; z <= bz1; z++) for (let x = bx0; x <= bx1; x++) {
          const wall = x === bx0 || x === bx1 || z === bz0 || z === bz1; if (!wall) { set(x, y, z, y === by + 4 ? b.STEEL_PLATE : 0); continue; }
          set(x, y, z, (y === by + 2 || y === by + 6) && (x + z) % 2 === 0 ? b.GLASS : (y === by + 7 ? b.STEEL_PLATE : b.PLASTER));
        }
        fill(bx0, by + 8, bz0, bx1, by + 8, bz1, b.STEEL_PLATE);
        set((bx0 + bx1) >> 1, by + 1, bz1, 0); set((bx0 + bx1) >> 1, by + 2, bz1, 0); // door to the deck
        for (let k = 0; k < 4; k++) { set(bx0 + 1 + k, by + 1 + k, bz0 + 1, b.STAIRS); if (k < 3) set(bx0 + 1 + k, by + 4, bz0 + 1, 0); }
        set(bx1 - 1, by + 5, bz0 + 1, b.MACHINE); set(bx1 - 2, by + 5, bz0 + 1, b.MACHINE); set(bx1 - 1, by + 5, bz1 - 1, b.MAP_BOARD); set(bx0 + 2, by + 7, bz0 + 2, b.CEIL_LAMP); set(bx1 - 1, by + 3, bz1 - 1, b.CEIL_LAMP);
        for (let y = by + 9; y <= by + 11; y++) set(bx1 - 1, y, bz0 + 2, b.PIPE); // funnel
        R4.smoke.push({ x: bx1 - 0.5, y: by + 12.2, z: bz0 + 2.5, rate: 1.4, size: 0.8 });
        // mast + boom
        const mz = sz0 + 13; for (let y = deckY + 1; y <= deckY + 12; y++) set((sx0 + sx1) >> 1, y, mz, b.GIRDER);
        for (let x = sx0 + 1; x <= sx1 - 1; x++) set(x, deckY + 10, mz, b.GIRDER); set((sx0 + sx1) >> 1, deckY + 13, mz, b.WARN_LAMP);
        // containers on deck
        fill(sx0 + 2, deckY + 1, sz0 + 8, sx0 + 4, deckY + 3, sz0 + 11, b.CONTAINER_BLUE); fill(sx1 - 4, deckY + 1, sz0 + 15, sx1 - 2, deckY + 3, sz0 + 18, b.CONTAINER_RED);
        // gangway from the pier
        for (let x = PX1 + 1; x <= sx0; x++) { set(x, HY, 192, b.OLD_PLANKS); set(x, HY, 193, b.OLD_PLANKS); set(x, HY + 1, 192, 0); set(x, HY + 1, 193, 0); set(x, HY + 2, 192, 0); set(x, HY + 2, 193, 0); }
        set(sx0, deckY, 192, b.STAIRS); set(sx0, deckY, 193, b.STAIRS); set(sx0, deckY + 1, 192, 0); set(sx0, deckY + 1, 193, 0);
        set(sx0 + 1, deckY + 1, 192, 0); set(sx0 + 1, deckY + 1, 193, 0);
        zone('Tàu vận tải', sx0 - 1, keel - 1, sz0 - 1, sx1 + 1, deckY + 14, sz1 + 1);
        R4.anchors.ship = { x: cxs + 0.5, y: deckY + 1, z: sz0 + 12 };
      }
      // harbour warehouse (corrugated, open front, crates & containers inside)
      house({ name: 'Nhà kho bến cảng', x0: 98, z0: 158, x1: 113, z1: 170, y: HY, h: 7, wall: (x, y) => y <= HY + 2 ? b.CONCRETE_STAIN : b.RUST_METAL, corner: b.GIRDER, frame: b.STEEL_WALL, noPosts: false, roof: b.ROOF_SLATE, roofStyle: 'gableX', floor: b.CONCRETE, apron: b.CONCRETE, doors: [[105, 170], [98, 164]], items: [b.BARREL, b.BARREL, b.CHEST, b.FILES, b.CHEST, b.BARREL, b.HAY], seed: 91 });
      for (let x = 104; x <= 106; x++) for (let y = HY + 1; y <= HY + 4; y++) set(x, y, 170, 0); // wide loading door
      fill(100, HY + 1, 159, 102, HY + 3, 162, b.CONTAINER_GREEN); fill(108, HY + 1, 160, 111, HY + 2, 162, b.CONTAINER_RED);
      for (let x = 108; x <= 111; x++) { set(x, HY + 1, 166, b.OLD_PLANKS); set(x, HY + 3, 166, b.OLD_PLANKS); set(x, HY + 2, 166, x % 2 ? b.BARREL : b.CHEST); set(x, HY + 4, 166, x % 2 ? b.FILES : b.BARREL); }
      // container stacks on the quay (2 wide, 2 high, 5 long)
      const cont = (x, z, alongX, lvl, id) => { const y = HY + 1 + lvl * 2; if (alongX) fill(x, y, z, x + 4, y + 1, z + 1, id); else fill(x, y, z, x + 1, y + 1, z + 4, id); zone('Container', alongX ? x : x, y, z, alongX ? x + 4 : x + 1, y + 1, alongX ? z + 1 : z + 4); reserveRect(x, z, alongX ? x + 4 : x + 1, alongX ? z + 1 : z + 4, 0); };
      cont(60, 173, false, 0, b.CONTAINER_RED); cont(63, 173, false, 0, b.CONTAINER_BLUE); cont(63, 173, false, 1, b.CONTAINER_GREEN); cont(66, 175, false, 0, b.CONTAINER_BLUE);
      cont(92, 176, true, 0, b.CONTAINER_GREEN); cont(98, 176, true, 0, b.CONTAINER_RED); cont(98, 176, true, 1, b.CONTAINER_BLUE); cont(110, 175, false, 0, b.CONTAINER_GREEN); cont(113, 176, false, 0, b.CONTAINER_RED);
      // crates & barrels
      for (const [x, z, id] of [[91, 172, b.CHEST], [92, 172, b.BARREL], [91, 173, b.BARREL], [74, 178, b.CHEST], [75, 178, b.CHEST], [74, 177, b.BARREL], [116, 172, b.BARREL], [117, 172, b.BARREL], [116, 171, b.CHEST], [96, 180, b.HAY]]) { set(x, HY + 1, z, id); reserve(x, z, 0); }
      set(75, HY + 2, 178, b.CHEST);
      // old wagons (transport carts) on a short gravel track + an upturned rowing boat on the beach
      for (let x = 70; x <= 96; x++) { if (G.BLOCKS[get(x, HY, 181)].solid) set(x, HY, 181, x % 2 ? b.GRAVEL : b.OLD_PLANKS); }
      for (const wx of [68, 72]) { fill(wx, HY + 1, 180, wx + 2, HY + 1, 182, b.OLD_LOG); fill(wx, HY + 2, 180, wx + 2, HY + 2, 182, b.OLD_PLANKS); set(wx + 1, HY + 3, 181, b.BARREL); fill(wx, HY + 1, 181, wx + 2, HY + 1, 181, 0); set(wx + 1, HY + 1, 181, 0); zone('Xe goòng cũ', wx, HY + 1, 180, wx + 2, HY + 3, 182); }
      { let bx = 40, bz = 0; for (let z = 160; z < 200; z++) if (sAt(bx, z) < 2.5 && sAt(bx, z) > 0.5) { bz = z; break; }
        if (bz) { const g = ground(bx, bz); fill(bx - 1, g + 1, bz, bx + 3, g + 1, bz + 1, b.OLD_PLANKS); set(bx - 1, g + 2, bz, b.OLD_PLANKS); set(bx + 3, g + 2, bz + 1, b.OLD_PLANKS); set(bx + 1, g + 2, bz, b.OLD_PLANKS); zone('Thuyền mục', bx - 1, g + 1, bz, bx + 3, g + 2, bz + 1); } }
      // helipad (where the US helicopter drops the team) + static helicopter model
      const hp = { x0: 64, z0: 158, x1: 76, z1: 170 };
      for (let z = hp.z0; z <= hp.z1; z++) for (let x = hp.x0; x <= hp.x1; x++) {
        const edge = x === hp.x0 || x === hp.x1 || z === hp.z0 || z === hp.z1, cx = x - 70, cz = z - 164;
        const H_mark = (Math.abs(cx) === 3 && Math.abs(cz) <= 4) || (cz === 0 && Math.abs(cx) <= 3);
        setH(x, z, HY, edge ? b.HAZARD : H_mark ? b.PLASTER : (G.hash2(x, z, 35) < 0.3 ? b.CONCRETE_STAIN : b.CONCRETE));
        for (let y = HY + 1; y <= HY + 7; y++) set(x, y, z, 0);
      }
      for (const [x, z] of [[hp.x0, hp.z0], [hp.x1, hp.z0], [hp.x0, hp.z1], [hp.x1, hp.z1]]) set(x, HY, z, b.WARN_LAMP);
      reserveRect(hp.x0, hp.z0, hp.x1, hp.z1, 2);
      zone('Bãi đáp trực thăng', hp.x0, HY - 1, hp.z0, hp.x1, HY, hp.z1);
      R4.heli = { x: 70.5, y: HY + 1, z: 164.5, yaw: 0 };
      R4.spawn = { x: 74.5, y: HY + 1, z: 172.5, yaw: Math.PI }; // facing north, toward the island
      // harbour fence with a gap for the road, lamps along the road
      for (let x = HB.x0; x <= HB.x1; x++) { const z = 156; if (Math.abs(x - 88) <= 2 || x === 70) continue; const g = ground(x, z); if (G.BLOCKS[get(x, g + 1, z)].render === 'cross' || get(x, g + 1, z) === 0) set(x, g + 1, z, (x - HB.x0) % 4 === 0 ? b.OLD_LOG : b.FENCE); }
      for (const z of [158, 166, 174]) { lampPost(85, z, 3); lampPost(91, z, 3); }
      lampPost(62, 172, 3); lampPost(78, 160, 3);
      area('Bãi đáp trực thăng', hp.x0, hp.z0, hp.x1, hp.z1);
      area('Tàu vận tải', 92, 185, 103, 206);
    }

    // ================================================================== 7. ZONE C — the exploited village
    const V = VC;
    {
      // plaza (paved, well, lamps, notice board, crates, cart)
      const P0 = { x0: V.x - 7, z0: V.z - 7, x1: V.x + 7, z1: V.z + 7 };
      for (let z = P0.z0; z <= P0.z1; z++) for (let x = P0.x0; x <= P0.x1; x++) {
        const r = G.hash2(x, z, 50);
        setH(x, z, VY, (x === P0.x0 || x === P0.x1 || z === P0.z0 || z === P0.z1) ? b.STONEBRICK : r < 0.45 ? b.COBBLE : r < 0.65 ? b.MOSSY_COBBLE : r < 0.9 ? b.STONEBRICK : b.GRAVEL);
        for (let y = VY + 1; y <= VY + 9; y++) set(x, y, z, 0);
      }
      reserveRect(P0.x0, P0.z0, P0.x1, P0.z1, 1);
      zone('Quảng trường làng', P0.x0, VY - 1, P0.z0, P0.x1, VY, P0.z1);
      area('Quảng trường làng', P0.x0, P0.z0, P0.x1, P0.z1);
      fill(V.x - 1, VY, V.z - 1, V.x + 1, VY + 1, V.z + 1, b.MOSSY_BRICK); for (let y = VY - 3; y <= VY + 1; y++) set(V.x, y, V.z, y <= VY ? b.WATER : 0);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { set(V.x + dx, VY + 2, V.z + dz, b.OLD_LOG); set(V.x + dx, VY + 3, V.z + dz, b.OLD_LOG); }
      roof(V.x - 1, V.z - 1, V.x + 1, V.z + 1, VY + 4, b.ROOF_TILE, 'gableX', 0); set(V.x, VY + 3, V.z, b.FENCE);
      zone('Giếng nước', V.x - 2, VY, V.z - 2, V.x + 2, VY + 7, V.z + 2);
      for (const [x, z] of [[P0.x0, P0.z0], [P0.x1, P0.z0], [P0.x0, P0.z1], [P0.x1, P0.z1]]) lampPost(x, z, 3);
      // notice board on posts (ordinances of the ruler)
      { const x = V.x + 4, z = P0.z0 + 1; set(x - 1, VY + 1, z, b.OLD_LOG); set(x + 1, VY + 1, z, b.OLD_LOG); for (let dx = -1; dx <= 1; dx++) { set(x + dx, VY + 2, z, b.MAP_BOARD); set(x + dx, VY + 3, z, b.MAP_BOARD); set(x + dx, VY + 4, z, b.OLD_PLANKS); } zone('Bảng thông báo', x - 1, VY + 1, z, x + 1, VY + 4, z); }
      // crates, barrels, a hand cart, benches
      for (const [x, z, id] of [[V.x - 6, V.z + 5, b.CHEST], [V.x - 6, V.z + 6, b.BARREL], [V.x - 5, V.z + 6, b.BARREL], [V.x + 6, V.z + 6, b.HAY], [V.x + 5, V.z + 6, b.CHEST], [V.x - 6, V.z - 5, b.BARREL]]) set(x, VY + 1, z, id);
      fill(V.x + 3, VY + 1, V.z + 3, V.x + 5, VY + 1, V.z + 4, b.OLD_PLANKS); set(V.x + 3, VY + 1, V.z + 2, b.OLD_LOG); set(V.x + 5, VY + 1, V.z + 2, b.OLD_LOG); set(V.x + 4, VY + 2, V.z + 4, b.HAY); set(V.x + 4, VY + 1, V.z + 5, b.FENCE);
      for (const x of [V.x - 4, V.x - 3]) set(x, VY + 1, V.z - 6, b.STAIRS_WOOD);

      // ---- church (the tallest building): nave + bell tower with spiral stair, stained glass, pews, altar
      const CH = { x0: V.x - 5, z0: V.z - 40, x1: V.x + 5, z1: V.z - 20 }, cy = VY;
      zone('Nhà thờ làng', CH.x0 - 1, cy, CH.z0 - 1, CH.x1 + 1, cy + 40, CH.z1 + 8);
      area('Nhà thờ làng', CH.x0, CH.z0, CH.x1, CH.z1 + 7);
      pad(CH.x0 - 1, CH.z0 - 1, CH.x1 + 1, CH.z1 + 8, cy, (x, z) => b.STONEBRICK, b.STONEBRICK);
      const ch = 10, cTop = cy + ch;
      for (let y = cy + 1; y <= cTop; y++) for (let z = CH.z0; z <= CH.z1; z++) for (let x = CH.x0; x <= CH.x1; x++) {
        const wall = x === CH.x0 || x === CH.x1 || z === CH.z0 || z === CH.z1; if (!wall) { set(x, y, z, 0); continue; }
        const butt = (z - CH.z0) % 5 === 0 && (x === CH.x0 || x === CH.x1);
        set(x, y, z, butt ? b.STONEBRICK : (y < cy + 3 ? b.MOSSY_BRICK : (G.hash2(x + y, z, 51) < 0.12 ? b.MOSSY_BRICK : b.STONEBRICK)));
      }
      // buttresses outside
      for (let z = CH.z0; z <= CH.z1; z += 5) for (const x of [CH.x0 - 1, CH.x1 + 1]) for (let y = cy + 1; y <= cy + 6; y++) set(x, y, z, y === cy + 6 ? b.STAIRS : b.STONEBRICK);
      // tall stained glass windows
      for (let z = CH.z0 + 2; z <= CH.z1 - 2; z += 5) for (const x of [CH.x0, CH.x1]) for (let y = cy + 3; y <= cy + 8; y++) { set(x, y, z + 1, b.STAINED_GLASS); set(x, y, z + 2, b.STAINED_GLASS); }
      for (let y = cy + 4; y <= cy + 9; y++) for (let x = V.x - 1; x <= V.x + 1; x++) set(x, y, CH.z0, Math.abs(x - V.x) + Math.abs(y - (cy + 7)) <= 2 ? b.STAINED_GLASS : b.STONEBRICK); // rose window over the altar
      // steep roof
      roof(CH.x0, CH.z0, CH.x1, CH.z1, cTop + 1, b.ROOF_SLATE, 'gableZ', b.STONEBRICK, b.MOSSY_BRICK);
      // interior: aisle carpet, pews, altar, candles, chandeliers
      for (let z = CH.z0 + 1; z <= CH.z1 - 1; z++) for (let x = CH.x0 + 1; x <= CH.x1 - 1; x++) set(x, cy, z, Math.abs(x - V.x) <= 1 ? b.WOOL_RED : b.OLD_PLANKS);
      for (let z = CH.z0 + 7; z <= CH.z1 - 3; z += 2) for (let x = CH.x0 + 1; x <= CH.x1 - 1; x++) if (Math.abs(x - V.x) > 1) set(x, cy + 1, z, b.STAIRS_WOOD);
      fill(V.x - 3, cy, CH.z0 + 1, V.x + 3, cy, CH.z0 + 4, b.STONEBRICK); // chancel step
      fill(V.x - 2, cy + 1, CH.z0 + 2, V.x + 2, cy + 1, CH.z0 + 2, b.DARK_PLANKS); for (let x = V.x - 2; x <= V.x + 2; x += 2) set(x, cy + 2, CH.z0 + 2, b.CANDLE); // altar
      set(V.x, cy + 2, CH.z0 + 1, b.GOLD_BLOCK); set(V.x - 4, cy + 1, CH.z0 + 1, b.CANDLE); set(V.x + 4, cy + 1, CH.z0 + 1, b.CANDLE);
      for (const z of [CH.z0 + 6, CH.z0 + 12]) { set(V.x, cTop + 3, z, b.FENCE); set(V.x, cTop + 2, z, b.FENCE); set(V.x, cTop + 1, z, b.FENCE); set(V.x, cTop, z, b.LANTERN); }
      set(CH.x0 + 1, cy + 1, CH.z0 + 1, b.BOOKSHELF); set(CH.x1 - 1, cy + 1, CH.z0 + 1, b.BOOKSHELF); set(CH.x1 - 1, cy + 1, CH.z0 + 2, b.CHEST);
      // bell tower at the front (7×7), entrance arch 3 wide × 4 high through it
      const TW = { x0: V.x - 3, z0: CH.z1 + 1, x1: V.x + 3, z1: CH.z1 + 7 }, tTop = cy + 24;
      for (let y = cy + 1; y <= tTop; y++) for (let z = TW.z0; z <= TW.z1; z++) for (let x = TW.x0; x <= TW.x1; x++) {
        const wall = x === TW.x0 || x === TW.x1 || z === TW.z0 || z === TW.z1; set(x, y, z, wall ? (y % 6 === 0 ? b.MOSSY_BRICK : b.STONEBRICK) : 0);
      }
      // the nave wall shared with the tower gets a 3-wide arch; front entrance arch
      for (let x = V.x - 1; x <= V.x + 1; x++) for (let y = cy + 1; y <= cy + 4; y++) { set(x, y, TW.z1, 0); set(x, y, CH.z1, 0); set(x, y, TW.z0, 0); }
      // spiral stair in the tower — it sits off the entrance axis: tower interior is 5×5 (x0+1..x1-1), stair ring around (V.x+1, z0+3)?
      // interior free 5×5: put the stair ring in the west half so the walkway (x = V.x .. V.x+1) stays open up to y = cy + 5
      { const startY = cy + 5, ix0 = TW.x0 + 1, ix1 = TW.x1 - 1, iz0 = TW.z0 + 1, iz1 = TW.z1 - 1, platY = tTop - 6;
        // landing floor at cy+5 over the entrance passage; reached by a short stair along the east wall
        fill(ix0, startY, iz0, ix1, startY, iz1, b.OLD_PLANKS);
        for (let k = 0; k < 5; k++) { const X = ix1, Z = iz1 - k; set(X, cy + 1 + k, Z, b.STAIRS_WOOD); for (let y = cy + 2 + k; y <= cy + 7; y++) set(X, y, Z, 0); }
        // wall-hugging stair around a solid central pier (no open shaft to fall into), up to the belfry floor
        const per = [];
        for (let x = ix1 - 1; x >= ix0; x--) per.push([x, iz0]);
        for (let z = iz0 + 1; z <= iz1; z++) per.push([ix0, z]);
        for (let x = ix0 + 1; x <= ix1; x++) per.push([x, iz1]);
        for (let z = iz1 - 1; z >= iz0; z--) per.push([ix1, z]);
        fill(ix0 + 1, startY + 1, iz0 + 1, ix1 - 1, platY - 1, iz1 - 1, (x, y) => y % 5 === 0 ? b.MOSSY_BRICK : b.STONEBRICK);
        const nSteps = platY - startY;
        for (let i = 0; i < nSteps; i++) { const [X, Z] = per[i % per.length], y = startY + 1 + i; set(X, y, Z, b.STAIRS_WOOD); for (let yy = y + 1; yy <= y + 3 && yy < platY; yy++) set(X, yy, Z, 0); }
        fill(ix0, platY, iz0, ix1, platY, iz1, b.OLD_PLANKS);
        for (let i = nSteps - 4; i < nSteps - 1; i++) { const [X, Z] = per[i % per.length]; set(X, platY, Z, 0); } // headroom over the last steps
        { const [X, Z] = per[(nSteps - 1) % per.length]; set(X, platY, Z, b.STAIRS_WOOD); } // top step stays a step
        set(ix0 + 1, startY + 3, iz0 + 1, b.LANTERN); // lamp set into the pier
        R4.anchors.belfry = { x: V.x + 0.5, y: platY + 1, z: TW.z0 + 3.5, steps: per.slice(0, nSteps) };
        // belfry: open arches on all sides + bell
        for (let y = tTop - 5; y <= tTop - 2; y++) for (let k = -1; k <= 1; k++) { set(V.x + k, y, TW.z0, 0); set(V.x + k, y, TW.z1, 0); set(TW.x0, y, TW.z0 + 3 + k, 0); set(TW.x1, y, TW.z0 + 3 + k, 0); }
        set(V.x + 1, tTop - 2, TW.z0 + 3, b.FENCE); set(V.x + 1, tTop - 3, TW.z0 + 3, b.GOLD_BLOCK); set(V.x + 1, tTop - 1, TW.z0 + 3, b.DARK_PLANKS);
        set(TW.x0 + 1, tTop - 1, TW.z0 + 1, b.LANTERN); // belfry lamp up in the corner, clear of the stair
      }
      // spire
      for (let k = 0; k < 7; k++) fill(TW.x0 + Math.floor(k / 2), tTop + 1 + k, TW.z0 + Math.floor(k / 2), TW.x1 - Math.floor(k / 2), tTop + 1 + k, TW.z1 - Math.floor(k / 2), (x, y, z) => (x === TW.x0 + Math.floor(k / 2) || x === TW.x1 - Math.floor(k / 2) || z === TW.z0 + Math.floor(k / 2) || z === TW.z1 - Math.floor(k / 2)) ? b.ROOF_SLATE : 0);
      set(V.x, tTop + 8, TW.z0 + 3, b.FENCE); set(V.x, tTop + 9, TW.z0 + 3, b.FENCE); set(V.x - 1, tTop + 9, TW.z0 + 3, b.FENCE); set(V.x + 1, tTop + 9, TW.z0 + 3, b.FENCE); set(V.x, tTop + 10, TW.z0 + 3, b.FENCE);
      lampPost(V.x - 3, CH.z1 + 9, 3); lampPost(V.x + 3, CH.z1 + 9, 3);
      R4.anchors.church = { x: V.x + 0.5, y: cy + 1, z: CH.z0 + 8 };

      // village streets (flat, between houses) — laid before the houses so walls are never cut
      const street = (pts, w, mat) => trail(pts, w, mat || dirtRoad, { flatY: VY });
      street([[V.x, V.z + 8], [V.x, V.z + 26]], 1);
      street([[V.x, V.z - 8], [V.x, V.z - 13]], 1, cobbleRoad);
      street([[V.x - 8, V.z - 2], [V.x - 16, V.z - 6]], 0);
      street([[V.x - 8, V.z + 3], [V.x - 15, V.z + 6]], 0);
      street([[V.x + 8, V.z - 2], [V.x + 12, V.z - 7]], 0);
      street([[V.x + 8, V.z + 3], [V.x + 12, V.z + 7]], 0);
      street([[V.x + 8, V.z], [V.x + 36, V.z - 1]], 1, cobbleRoad);
      street([[V.x - 8, V.z - 7], [V.x - 12, V.z - 18], [V.x - 16, V.z - 23]], 0);
      street([[V.x + 8, V.z - 7], [V.x + 11, V.z - 25]], 0);
      street([[V.x + 8, V.z - 7], [V.x + 28, V.z - 17]], 0);
      street([[V.x - 8, V.z + 7], [V.x - 12, V.z + 14]], 0);
      street([[V.x + 8, V.z + 7], [V.x + 11, V.z + 14]], 0);
      street([[V.x + 8, V.z + 8], [V.x + 20, V.z + 18], [V.x + 21, V.z + 19]], 0);
      street([[V.x - 8, V.z + 2], [V.x - 26, V.z + 2], [V.x - 30, V.z + 2]], 0);
      street([[V.x - 18, V.z + 12], [V.x - 25, V.z + 16]], 0);
      street([[V.x - 8, V.z + 8], [V.x - 18, V.z + 26], [V.x - 19, V.z + 34]], 0);
      street([[V.x - 10, V.z - 8], [V.x - 10, V.z - 30]], 0);
      // ---- houses (all different: size, materials, roofs, storeys, lit windows)
      const plasterWall = (x, y, z) => G.hash2(x * 5 + y, z, 52) < 0.08 ? b.BRICK : b.PLASTER;
      const houses = [
        { name: 'Nhà dân 1', x0: V.x - 24, z0: V.z - 9, x1: V.x - 17, z1: V.z - 3, h: 4, door: [V.x - 17, V.z - 6], wall: plasterWall, base: b.COBBLE, frame: b.OLD_LOG, roof: b.ROOF_TILE, chimney: [V.x - 24, V.z - 5], lit: 0.6, rug: b.WOOL_RED },
        { name: 'Nhà dân 2', x0: V.x - 23, z0: V.z + 3, x1: V.x - 16, z1: V.z + 10, h: 4, door: [V.x - 16, V.z + 6], wall: b.OLD_PLANKS, base: b.MOSSY_COBBLE, corner: b.OLD_LOG, roof: b.ROOF_SLATE, roofStyle: 'gableZ', chimney: [V.x - 23, V.z + 8] },
        { name: 'Nhà dân 3', x0: V.x + 13, z0: V.z - 10, x1: V.x + 20, z1: V.z - 4, h: 4, door: [V.x + 13, V.z - 7], wall: b.BRICK, base: b.STONEBRICK, corner: b.STONEBRICK, roof: b.ROOF_TILE, chimney: [V.x + 20, V.z - 9], lit: 0.5, weather: 0.06, weatherMat: b.MOSSY_BRICK },
        { name: 'Nhà dân 4 (hai tầng)', x0: V.x + 13, z0: V.z + 3, x1: V.x + 21, z1: V.z + 10, h: 8, h2: 4, door: [V.x + 13, V.z + 7], wall: plasterWall, base: b.STONEBRICK, frame: b.OLD_LOG, roof: b.ROOF_TILE, roofStyle: 'gableZ', chimney: [V.x + 21, V.z + 4], lit: 0.7 },
        { name: 'Nhà dân 5', x0: V.x - 15, z0: V.z + 15, x1: V.x - 9, z1: V.z + 21, h: 4, door: [V.x - 12, V.z + 15], wall: b.STONEBRICK, base: b.MOSSY_COBBLE, corner: b.OLD_LOG, roof: b.THATCH, roofStyle: 'hip', weather: 0.1, weatherMat: b.MOSSY_BRICK },
        { name: 'Nhà dân 6', x0: V.x + 8, z0: V.z + 15, x1: V.x + 15, z1: V.z + 22, h: 4, doors: [[V.x + 11, V.z + 15], [V.x + 15, V.z + 19, true]], wall: plasterWall, base: b.COBBLE, frame: b.DARK_PLANKS, roof: b.ROOF_SLATE, chimney: [V.x + 8, V.z + 20], lit: 0.4 },
        { name: 'Nhà dân 7', x0: V.x - 24, z0: V.z - 27, x1: V.x - 17, z1: V.z - 20, h: 5, doors: [[V.x - 17, V.z - 23], [V.x - 24, V.z - 23, true]], wall: b.OLD_PLANKS, base: b.STONEBRICK, corner: b.SPRUCE_LOG, frame: b.SPRUCE_LOG, roof: b.ROOF_TILE, roofStyle: 'gableZ', chimney: [V.x - 20, V.z - 27] },
        { name: 'Nhà dân 8 (hai tầng)', x0: V.x + 12, z0: V.z - 29, x1: V.x + 20, z1: V.z - 21, h: 8, h2: 4, door: [V.x + 12, V.z - 25], wall: b.STONEBRICK, base: b.MOSSY_BRICK, corner: b.OLD_LOG, frame: b.OLD_LOG, roof: b.ROOF_SLATE, chimney: [V.x + 20, V.z - 28], lit: 0.5, weather: 0.08, weatherMat: b.MOSSY_BRICK },
        { name: 'Nhà dân 9', x0: V.x + 25, z0: V.z - 11, x1: V.x + 31, z1: V.z - 5, h: 4, door: [V.x + 25, V.z - 8], wall: plasterWall, base: b.COBBLE, frame: b.OLD_LOG, roof: b.THATCH, roofStyle: 'gableX', chimney: [V.x + 31, V.z - 6] },
        { name: 'Nhà dân 10', x0: V.x - 35, z0: V.z - 8, x1: V.x - 28, z1: V.z - 1, h: 4, doors: [[V.x - 28, V.z - 4, true], [V.x - 31, V.z - 1]], wall: b.OLD_PLANKS, base: b.COBBLE, corner: b.OLD_LOG, roof: b.ROOF_TILE, roofStyle: 'gableX', weather: 0, holes: 1, dark: true }
      ];
      houses.forEach((o, i) => { o.seed = 100 + i * 17; house(o); });
      // ---- barns / storehouses
      house({ name: 'Nhà kho làng 1', x0: V.x - 37, z0: V.z + 12, x1: V.x - 26, z1: V.z + 22, h: 6, doors: [[V.x - 26, V.z + 16], [V.x - 26, V.z + 17]], wall: b.OLD_PLANKS, corner: b.OLD_LOG, frame: b.DARK_PLANKS, base: b.COBBLE, roof: b.ROOF_SLATE, roofStyle: 'gableX', floor: b.COBBLE, items: [b.HAY, b.HAY, [b.HAY, b.HAY], b.BARREL, b.BARREL, b.CHEST, [b.HAY, b.HAY], b.CRAFT_TABLE, b.BARREL], seed: 301 });
      for (let y = VY + 1; y <= VY + 3; y++) { set(V.x - 26, y, V.z + 16, 0); set(V.x - 26, y, V.z + 17, 0); }
      house({ name: 'Nhà kho làng 2', x0: V.x + 23, z0: V.z - 31, x1: V.x + 34, z1: V.z - 21, h: 6, doors: [[V.x + 28, V.z - 21], [V.x + 29, V.z - 21]], wall: b.OLD_PLANKS, corner: b.OLD_LOG, frame: b.OLD_LOG, base: b.STONEBRICK, roof: b.ROOF_TILE, roofStyle: 'gableZ', floor: b.COBBLE, items: [b.BARREL, b.BARREL, [b.BARREL, b.BARREL], b.CHEST, b.CHEST, b.HAY, [b.CHEST, b.BARREL], b.FILES], seed: 302 });
      for (let y = VY + 1; y <= VY + 3; y++) { set(V.x + 28, y, V.z - 21, 0); set(V.x + 29, y, V.z - 21, 0); }
      // ---- farm (fields, irrigation ditch, fence, scarecrow, tool shed)
      { const f = { x0: V.x - 38, z0: V.z + 27, x1: V.x - 20, z1: V.z + 41 };
        zone('Trang trại', f.x0 - 1, VY - 1, f.z0 - 1, f.x1 + 1, VY + 3, f.z1 + 1); area('Trang trại', f.x0 - 1, f.z0 - 1, f.x1 + 1, f.z1 + 1);
        pad(f.x0 - 1, f.z0 - 1, f.x1 + 1, f.z1 + 1, VY, b.GRASS, b.DIRT);
        for (let z = f.z0; z <= f.z1; z++) for (let x = f.x0; x <= f.x1; x++) {
          for (let y = VY + 1; y <= VY + 6; y++) set(x, y, z, 0);
          if ((x - f.x0) % 7 === 3) { set(x, VY, z, b.WATER); set(x, VY - 1, z, b.MUD); continue; }
          if (z === (f.z0 + f.z1 >> 1)) { set(x, VY, z, b.PATH); continue; }
          set(x, VY, z, b.FARMLAND_WET); set(x, VY + 1, z, [b.CROP1, b.CROP2, b.CROP3, b.CROP3, b.CROP2][(x * 3 + z * 7) % 5]);
        }
        for (let x = f.x0 - 1; x <= f.x1 + 1; x++) { set(x, VY + 1, f.z0 - 1, b.FENCE); set(x, VY + 1, f.z1 + 1, b.FENCE); }
        for (let z = f.z0 - 1; z <= f.z1 + 1; z++) { set(f.x0 - 1, VY + 1, z, b.FENCE); set(f.x1 + 1, VY + 1, z, b.FENCE); }
        set(f.x1 + 1, VY + 1, (f.z0 + f.z1) >> 1, 0);
        { const x = f.x0 + 9, z = f.z0 + 4; set(x, VY + 1, z, b.FENCE); set(x, VY + 2, z, b.HAY); set(x, VY + 3, z, b.WOOL_WHITE); set(x - 1, VY + 2, z, b.FENCE); set(x + 1, VY + 2, z, b.FENCE); }
        house({ name: 'Chòi nông cụ', x0: f.x1 + 3, z0: f.z0 + 1, x1: f.x1 + 7, z1: f.z0 + 5, h: 3, door: [f.x1 + 3, f.z0 + 3], wall: b.OLD_PLANKS, corner: b.OLD_LOG, roof: b.THATCH, roofStyle: 'hip', items: [b.HAY, b.BARREL, b.CRAFT_TABLE, b.CHEST], seed: 303 });
        for (const [x, z] of [[f.x1 + 3, f.z1], [f.x1 + 4, f.z1], [f.x1 + 3, f.z1 - 1]]) set(x, ground(x, z) + 1, z, b.HAY);
      }
      // ---- watchtowers at the south and east entrances (log frame, spiral stair, roofed platform)
      function watchtower(cx, cz, name, hgt) {
        const g = Math.max(...[-2, -1, 0, 1, 2].flatMap(dx => [-2, 2].map(dz => ground(cx + dx, cz + dz))));
        pad(cx - 2, cz - 2, cx + 2, cz + 2, g, b.OLD_PLANKS, b.COBBLE);
        const yT = g + (hgt || 9);
        for (let y = g + 1; y <= yT; y++) for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) set(cx + dx, y, cz + dz, b.OLD_LOG);
        spiral(cx, cz, g, yT, b.STAIRS_WOOD, b.OLD_LOG);
        towerRails(cx, cz, g, yT);
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue; set(cx + dx, yT, cz + dz, b.OLD_PLANKS); }
        for (let k = -3; k <= 3; k++) { set(cx + k, yT + 1, cz - 3, b.FENCE); set(cx + k, yT + 1, cz + 3, b.FENCE); set(cx - 3, yT + 1, cz + k, b.FENCE); set(cx + 3, yT + 1, cz + k, b.FENCE); }
        for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) for (let y = yT + 1; y <= yT + 3; y++) set(cx + dx, y, cz + dz, b.OLD_LOG);
        roof(cx - 3, cz - 3, cx + 3, cz + 3, yT + 4, b.THATCH, 'hip');
        set(cx + 2, yT + 1, cz + 2, b.LANTERN);
        set(cx - 2, yT + 1, cz - 2, b.BARREL);
        zone(name, cx - 3, g, cz - 3, cx + 3, yT + 8, cz + 3);
        return { x: cx + 0.5, y: yT + 1, z: cz + 0.5 };
      }
      R4.anchors.towerSouth = watchtower(V.x - 6, V.z + 27, 'Trạm gác cổng nam');
      R4.anchors.towerEast = watchtower(V.x + 40, V.z - 5, 'Trạm gác cổng đông');
      // ---- prison / holding compound (stone walls, cells with iron bars, patrol walkway on the walls)
      { const P = { x0: V.x + 22, z0: V.z + 12, x1: V.x + 40, z1: V.z + 26 }, y0 = VY, wh = 5;
        zone('Khu giam giữ', P.x0 - 1, y0, P.z0 - 1, P.x1 + 1, y0 + 12, P.z1 + 1); area('Khu giam giữ', P.x0, P.z0, P.x1, P.z1);
        pad(P.x0 - 1, P.z0 - 1, P.x1 + 1, P.z1 + 1, y0, (x, z) => G.hash2(x, z, 60) < 0.4 ? b.GRAVEL : b.MUD, b.COBBLE);
        for (let y = y0 + 1; y <= y0 + wh; y++) for (let z = P.z0; z <= P.z1; z++) for (let x = P.x0; x <= P.x1; x++) {
          const wall = x === P.x0 || x === P.x1 || z === P.z0 || z === P.z1; set(x, y, z, wall ? (G.hash2(x + y, z, 61) < 0.2 ? b.MOSSY_BRICK : b.STONEBRICK) : 0);
        }
        // walkway (patrol path) on top of the walls with a parapet
        for (let z = P.z0; z <= P.z1; z++) for (let x = P.x0; x <= P.x1; x++) {
          const onWall = x === P.x0 || x === P.x1 || z === P.z0 || z === P.z1, inner = x === P.x0 + 1 || x === P.x1 - 1 || z === P.z0 + 1 || z === P.z1 - 1;
          if (inner && !onWall) set(x, y0 + wh, z, b.OLD_PLANKS);          // patrol walkway behind the parapet
          if (onWall) set(x, y0 + wh + 1, z, (x + z) % 2 ? b.STONEBRICK : 0); // crenellated parapet
        }
        // the gate (iron bars swung open) on the west side
        const gz = (P.z0 + P.z1) >> 1;
        for (let y = y0 + 1; y <= y0 + 3; y++) { set(P.x0, y, gz, 0); set(P.x0, y, gz + 1, 0); set(P.x0 - 1, y, gz - 1, b.GATE); set(P.x0 - 1, y, gz + 2, b.GATE); }
        set(P.x0, y0 + 4, gz, b.STONEBRICK); set(P.x0, y0 + 4, gz + 1, b.STONEBRICK);
        // cells along the east wall (3×3 each, iron-bar fronts, one door open)
        for (let k = 0; k < 4; k++) {
          const z0 = P.z0 + 2 + k * 3, x0 = P.x1 - 4;
          for (let y = y0 + 1; y <= y0 + 3; y++) {
            for (let z = z0; z <= z0 + 2; z++) set(x0, y, z, b.GATE);
            set(x0 + 1, y, z0 + 2, b.STONEBRICK); set(x0 + 2, y, z0 + 2, b.STONEBRICK); set(x0 + 3, y, z0 + 2, b.STONEBRICK);
          }
          fill(x0, y0 + 4, z0, x0 + 3, y0 + 4, z0 + 2, b.STONEBRICK);
          set(x0 + 3, y0 + 1, z0, b.HAY); set(x0 + 3, y0 + 1, z0 + 1, k % 2 ? b.BARREL : b.HAY);
          if (k === 1) { set(x0, y0 + 1, z0 + 1, 0); set(x0, y0 + 2, z0 + 1, 0); set(x0 - 1, y0 + 1, z0, b.GATE); set(x0 - 1, y0 + 2, z0, b.GATE); }
        }
        // guard hut inside (steel door frame, table, lantern) + stairs up to the walkway
        fill(P.x0 + 2, y0 + 1, P.z0 + 2, P.x0 + 6, y0 + 3, P.z0 + 5, (x, y, z) => (x === P.x0 + 2 || x === P.x0 + 6 || z === P.z0 + 2 || z === P.z0 + 5) ? b.STONEBRICK : 0);
        fill(P.x0 + 2, y0 + 4, P.z0 + 2, P.x0 + 6, y0 + 4, P.z0 + 5, b.OLD_PLANKS);
        set(P.x0 + 4, y0 + 1, P.z0 + 5, 0); set(P.x0 + 4, y0 + 2, P.z0 + 5, 0); set(P.x0 + 3, y0 + 1, P.z0 + 5, b.STEEL_DOOR); set(P.x0 + 3, y0 + 2, P.z0 + 5, b.STEEL_DOOR);
        set(P.x0 + 3, y0 + 1, P.z0 + 3, b.TABLE); set(P.x0 + 3, y0 + 2, P.z0 + 3, b.CANDLE); set(P.x0 + 5, y0 + 1, P.z0 + 3, b.CHEST); set(P.x0 + 5, y0 + 1, P.z0 + 4, b.STAIRS_WOOD); set(P.x0 + 4, y0 + 3, P.z0 + 4, b.LANTERN);
        for (let k = 0; k < wh - 1; k++) { const X = P.x0 + 8 + k, Z = P.z1 - 1; set(X, y0 + 1 + k, Z, b.STAIRS); for (let y = y0 + 2 + k; y <= y0 + wh + 2; y++) set(X, y, Z, 0); }
        set(P.x0 + 8 + wh - 1, y0 + wh, P.z1 - 1, b.STAIRS); // top step, level with the walkway
        for (const [x, z] of [[P.x0 + 1, P.z0 + 1], [P.x1 - 1, P.z1 - 1], [P.x0 + 1, P.z1 - 1]]) set(x, y0 + 1, z, b.LANTERN);
        for (const [x, z] of [[P.x0, P.z0], [P.x1, P.z0], [P.x0, P.z1], [P.x1, P.z1]]) { set(x, y0 + wh + 1, z, b.STONEBRICK); set(x, y0 + wh + 2, z, b.LANTERN); }
        R4.anchors.prisonYard = { x: P.x0 + 9.5, y: y0 + 1, z: gz + 0.5 };
      }
      for (const [x, z] of [[V.x - 12, V.z + 12], [V.x + 10, V.z - 14], [V.x + 24, V.z + 1], [V.x - 26, V.z - 1], [V.x + 3, V.z + 20], [V.x - 12, V.z - 26]]) lampPost(x, z, 3);
      // palisade segments flanking the gates
      for (const [x0, z0, x1, z1] of [[V.x - 20, V.z + 29, V.x - 10, V.z + 29], [V.x + 8, V.z + 29, V.x + 18, V.z + 29], [V.x + 44, V.z - 14, V.x + 44, V.z - 3], [V.x + 44, V.z + 3, V.x + 44, V.z + 10]])
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { if (roadCells.has(x + z * WX)) continue; const g = ground(x, z); for (let y = g + 1; y <= g + 3; y++) set(x, y, z, y === g + 3 && (x + z) % 2 ? 0 : b.OLD_LOG); reserve(x, z, 0); }
      // carts, tools, firewood and closed crates around the houses
      for (const [x, z, id] of [[V.x - 16, V.z - 10, b.BARREL], [V.x - 25, V.z - 2, b.HAY], [V.x + 22, V.z - 3, b.BARREL], [V.x + 12, V.z + 12, b.CHEST], [V.x - 8, V.z + 23, b.HAY], [V.x + 32, V.z - 13, b.BARREL], [V.x - 27, V.z + 10, b.LOG], [V.x - 27, V.z + 11, b.LOG]]) { const g = ground(x, z); if (get(x, g + 1, z) === 0 || G.BLOCKS[get(x, g + 1, z)].render === 'cross') set(x, g + 1, z, id); }
    }

    // ================================================================== 8. ZONE D — Salaza's thatched hut
    {
      const x0 = HUT.x - 4, x1 = HUT.x + 4, z0 = HUT.z - 3, z1 = HUT.z + 3, y0 = hutY;
      const hut = house({ name: 'Nhà tranh La Salaza', x0, z0, x1, z1, y: y0, h: 4, door: [HUT.x, z1], wall: b.OLD_PLANKS, corner: b.OLD_LOG, frame: b.OLD_LOG, base: b.MOSSY_COBBLE, roof: b.THATCH, roofStyle: 'gableX', gable: b.OLD_PLANKS, ridge: b.THATCH, items: [], seed: 404, floor: b.OLD_PLANKS, apron: b.PATH });
      // overworked desk: tables covered with papers, files stacked on the floor, maps on the wall
      const y = y0 + 1;
      set(x0 + 1, y, z0 + 1, b.BED); set(x0 + 2, y, z0 + 1, b.BED);
      for (let x = x1 - 3; x <= x1 - 1; x++) { set(x, y, z0 + 1, b.TABLE); set(x, y + 1, z0 + 1, b.PAPERS); }
      set(x1 - 2, y + 1, z0 + 1, b.CANDLE); set(x1 - 2, y, z0 + 2, b.STAIRS_WOOD);
      set(x1 - 1, y, z0 + 2, b.TABLE); set(x1 - 1, y + 1, z0 + 2, b.PAPERS);
      for (let x = x0 + 1; x <= x0 + 3; x++) { set(x, y, z1 - 1, b.BOOKSHELF); set(x, y + 1, z1 - 1, x === x0 + 2 ? b.FILES : b.BOOKSHELF); }
      set(x1, y + 1, z0 + 2, b.MAP_BOARD); set(x1, y + 1, z0 + 1, b.MAP_BOARD); set(HUT.x - 1, y + 1, z0, b.MAP_BOARD); set(HUT.x, y + 1, z0, b.MAP_BOARD);
      for (const [x, z, n] of [[x1 - 1, z1 - 1, 2], [x1 - 1, z1 - 2, 1], [x0 + 1, z0 + 2, 2], [x0 + 3, z0 + 1, 1], [x1 - 3, z1 - 1, 1]]) for (let k = 0; k < n; k++) set(x, y + k, z, b.FILES);
      for (const [x, z] of [[HUT.x - 1, HUT.z], [HUT.x + 1, HUT.z - 1], [HUT.x, HUT.z + 1], [x0 + 2, z0 + 2], [x1 - 2, z1 - 2], [HUT.x + 2, HUT.z + 1], [HUT.x - 2, HUT.z - 1]]) if (get(x, y, z) === 0) set(x, y, z, b.PAPERS);
      set(x0 + 1, y + 1, z1 - 1, b.CANDLE); set(x0 + 1, y, z0 + 2, b.CHEST);
      set(HUT.x, y0 + 4, HUT.z, b.LANTERN);
      // small window shutters and a woodpile / water barrel outside
      set(x1 + 1, y0 + 1, z0 + 1, b.LOG); set(x1 + 1, y0 + 2, z0 + 1, b.LOG); set(x1 + 1, y0 + 1, z0 + 2, b.LOG); set(x0 - 1, y0 + 1, z1 - 1, b.BARREL);
      lampPost(HUT.x + 3, z1 + 3, 2);
      R4.anchors.salazaDesk = { x: x1 - 1.5, y, z: z0 + 2.5 };
      area('Nhà tranh La Salaza', x0 - 6, z0 - 6, x1 + 6, z1 + 8);
      void hut;
    }

    // ================================================================== 9. ZONE B — forest structures
    {
      // ranger station (cabin with porch) beside the trail + small camp
      const fy = (x0, z0, x1, z1) => { const hs = []; for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (!water[x + z * WX]) hs.push(ground(x, z)); hs.sort((a, b) => a - b); return hs.length ? hs[Math.floor(hs.length * 0.6)] : SL + 2; }; // a little above the median: cut into the slope, short steps on the low side
      const rs = { x0: 97, z0: 137, x1: 104, z1: 143 }, ry = fy(rs.x0, rs.z0, rs.x1, rs.z1);
      house({ name: 'Trạm kiểm lâm', x0: rs.x0, z0: rs.z0, x1: rs.x1, z1: rs.z1, y: ry, h: 4, door: [rs.x0, 140], wall: b.SPRUCE_LOG, corner: b.OLD_LOG, base: b.COBBLE, roof: b.ROOF_SLATE, roofStyle: 'gableX', chimney: [rs.x1, rs.z1 - 1], lit: 0.8, items: ['bed', b.CHEST, b.BARREL, b.FILES, b.CRAFT_TABLE], seed: 501 });
      set(rs.x0 + 3, ry + 1, rs.z0 + 1, b.TABLE); set(rs.x0 + 3, ry + 2, rs.z0 + 1, b.PAPERS); set(rs.x0 + 4, ry + 1, rs.z0 + 1, b.TABLE); set(rs.x0 + 4, ry + 2, rs.z0 + 1, b.CANDLE); set(rs.x0 + 3, ry + 1, rs.z0 + 2, b.STAIRS_WOOD);
      set(rs.x0 + 3, ry + 2, rs.z0, b.MAP_BOARD); set(rs.x0 + 4, ry + 2, rs.z0, b.MAP_BOARD); set(rs.x0 + 5, ry + 2, rs.z0, b.MAP_BOARD);
      // porch on the apron (its steps down to the trail come from pad()), posts + slate awning
      for (let z = rs.z0; z <= rs.z1; z++) if (!G.BLOCKS[get(rs.x0 - 1, ry, z)].step) set(rs.x0 - 1, ry, z, b.OLD_PLANKS);
      for (const z of [rs.z0 - 1, rs.z1 + 1]) for (let y = ry + 1; y <= ry + 3; y++) set(rs.x0 - 1, y, z, b.OLD_LOG);
      for (let z = rs.z0 - 1; z <= rs.z1 + 1; z++) { set(rs.x0 - 1, ry + 4, z, b.ROOF_SLATE); set(rs.x0 - 2, ry + 4, z, b.ROOF_SLATE); }
      set(rs.x0 - 1, ry + 1, rs.z0, b.BARREL); set(rs.x0 - 1, ry + 3, rs.z1, b.LANTERN);
      area('Trạm kiểm lâm', rs.x0 - 3, rs.z0 - 1, rs.x1 + 12, rs.z1 + 11);
      // camp: two A-frame tents, table, crates, firewood stack, campfire ring, lanterns, map on a post
      const cpx = 106, cpz = 143, cyy = fy(cpx, cpz, cpx + 9, cpz + 8);
      pad(cpx, cpz, cpx + 9, cpz + 8, cyy, (x, z) => G.hash2(x, z, 70) < 0.5 ? b.FOREST_FLOOR : b.PATH, b.DIRT);
      zone('Trại kiểm lâm', cpx, cyy, cpz, cpx + 9, cyy + 5, cpz + 8);
      function tent(x, z, mat) { for (let k = 0; k < 4; k++) { set(x - 1, cyy + 1, z + k, mat); set(x + 1, cyy + 1, z + k, mat); set(x, cyy + 2, z + k, mat); } set(x, cyy + 1, z + 3, mat); }
      tent(cpx + 2, cpz + 1, b.WOOL_GREEN); tent(cpx + 7, cpz + 1, b.WOOL_WHITE);
      set(cpx + 2, cyy + 1, cpz + 2, b.BED); set(cpx + 7, cyy + 1, cpz + 2, b.CHEST);
      set(cpx + 4, cyy + 1, cpz + 6, b.TABLE); set(cpx + 5, cyy + 1, cpz + 6, b.TABLE); set(cpx + 4, cyy + 2, cpz + 6, b.LANTERN); set(cpx + 5, cyy + 2, cpz + 6, b.PAPERS);
      set(cpx + 4, cyy + 1, cpz + 7, b.STAIRS_WOOD); set(cpx + 5, cyy + 1, cpz + 5, b.STAIRS_WOOD);
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) set(cpx + 8 + dx, cyy + 1, cpz + 6 + dz, b.COBBLE);
      set(cpx + 8, cyy + 1, cpz + 6, b.TORCH); R4.smoke.push({ x: cpx + 8.5, y: cyy + 2, z: cpz + 6.5, rate: 0.9, size: 0.6 });
      fill(cpx, cyy + 1, cpz + 7, cpx + 2, cyy + 2, cpz + 8, b.LOG); set(cpx + 9, cyy + 1, cpz + 3, b.CHEST); set(cpx + 9, cyy + 1, cpz + 4, b.BARREL); set(cpx + 8, cyy + 1, cpz + 3, b.BARREL);
      set(cpx + 9, cyy + 1, cpz + 1, b.FENCE); set(cpx + 9, cyy + 2, cpz + 1, b.MAP_BOARD); set(cpx + 9, cyy + 1, cpz + 8, b.FENCE); set(cpx + 9, cyy + 2, cpz + 8, b.LANTERN);
      // observation post (chòi quan sát): tall spiral tower in the woods
      { const cx = 79, cz = 156, g = fy(cx - 2, cz - 2, cx + 2, cz + 2);
        pad(cx - 2, cz - 2, cx + 2, cz + 2, g, b.OLD_PLANKS, b.COBBLE);
        const yT = g + 13;
        for (let y = g + 1; y <= yT; y++) for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) set(cx + dx, y, cz + dz, b.SPRUCE_LOG);
        for (let y = g + 3; y <= yT; y += 5) for (let k = -1; k <= 1; k++) { set(cx + k, y, cz - 2, b.FENCE); set(cx + k, y, cz + 2, b.FENCE); set(cx - 2, y, cz + k, b.FENCE); set(cx + 2, y, cz + k, b.FENCE); }
        spiral(cx, cz, g, yT, b.STAIRS_WOOD, b.SPRUCE_LOG);
        towerRails(cx, cz, g, yT);
        for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue; set(cx + dx, yT, cz + dz, b.OLD_PLANKS); }
        for (let k = -3; k <= 3; k++) { set(cx + k, yT + 1, cz - 3, b.FENCE); set(cx + k, yT + 1, cz + 3, b.FENCE); set(cx - 3, yT + 1, cz + k, b.FENCE); set(cx + 3, yT + 1, cz + k, b.FENCE); }
        for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) for (let y = yT + 1; y <= yT + 3; y++) set(cx + dx, y, cz + dz, b.SPRUCE_LOG);
        roof(cx - 3, cz - 3, cx + 3, cz + 3, yT + 4, b.ROOF_SLATE, 'hip');
        set(cx + 2, yT + 1, cz - 2, b.LANTERN); set(cx - 2, yT + 1, cz + 2, b.MAP_BOARD);
        zone('Chòi quan sát', cx - 3, g, cz - 3, cx + 3, yT + 8, cz + 3); area('Chòi quan sát', cx - 4, cz - 4, cx + 4, cz + 4);
        R4.anchors.lookout = { x: cx + 2.5, y: yT + 1, z: cz + 0.5 };
      }
      // two abandoned wooden houses (broken windows, holes in the roof, overgrown)
      const ah1 = { x0: 58, z0: 151, x1: 64, z1: 156 }, a1y = fy(ah1.x0, ah1.z0, ah1.x1, ah1.z1);
      house({ name: 'Nhà gỗ bỏ hoang 1', ...ah1, y: a1y, h: 4, door: [64, 153], wall: b.OLD_PLANKS, corner: b.OLD_LOG, base: b.MOSSY_COBBLE, roof: b.ROOF_TILE, roofStyle: 'gableX', broken: true, holes: 3, dark: true, items: [b.BARREL, b.CHEST, b.PAPERS, b.FILES, 'table'], seed: 601 });
      const ah2 = { x0: 130, z0: 145, x1: 136, z1: 151 }, a2y = fy(ah2.x0, ah2.z0, ah2.x1, ah2.z1);
      house({ name: 'Nhà gỗ bỏ hoang 2', ...ah2, y: a2y, h: 4, door: [130, 148], wall: b.OLD_PLANKS, corner: b.SPRUCE_LOG, base: b.MOSSY_COBBLE, roof: b.ROOF_SLATE, roofStyle: 'gableZ', broken: true, holes: 4, dark: true, items: ['bed', b.BARREL, b.PAPERS, b.CRAFT_TABLE], seed: 602 });
      area('Nhà gỗ bỏ hoang', ah1.x0 - 3, ah1.z0 - 3, ah1.x1 + 3, ah1.z1 + 3); area('Nhà gỗ bỏ hoang', ah2.x0 - 3, ah2.z0 - 3, ah2.x1 + 3, ah2.z1 + 3);
      R4.anchors.forestClearing = { x: 92.5, y: ground(92, 150) + 1, z: 150.5 };
    }

    // ================================================================== 10. ZONE E — industrial plateau (surface)
    const F = FAC, fy = IY;
    {
      zone('Khu công nghiệp', PL.x0, IY - 3, PL.z0, PL.x1, IY, PL.z1);
      // yard surface: concrete roads, gravel, stained patches
      for (let z = PL.z0 + 1; z < PL.z1; z++) for (let x = PL.x0 + 1; x < PL.x1; x++) {
        const road = (z >= 91 && z <= 97) || (x >= 134 && x <= 137 && z > 97) || (x >= 150 && x <= 156 && z >= 90 && z <= 97);
        set(x, IY, z, road ? (G.hash2(x, z, 80) < 0.2 ? b.CONCRETE_STAIN : b.CONCRETE) : (G.hash2(x, z, 81) < 0.25 ? b.CONCRETE_STAIN : G.hash2(x, z, 82) < 0.5 ? b.GRAVEL : b.CONCRETE));
        for (let y = IY + 1; y <= IY + 20; y++) set(x, y, z, 0);
      }
      for (let x = PL.x0 + 2; x < PL.x1 - 1; x += 2) set(x, IY, 94, b.HAZARD); // centre line
      reserveRect(PL.x0, PL.z0, PL.x1, PL.z1, 2);
      // perimeter fence (iron bars between girder posts) with the main gate on the west side
      for (let z = PL.z0; z <= PL.z1; z++) for (let x = PL.x0; x <= PL.x1; x++) {
        if (!(x === PL.x0 || x === PL.x1 || z === PL.z0 || z === PL.z1)) continue;
        if (x === PL.x0 && z >= 91 && z <= 97) continue;
        const post = (x + z) % 6 === 0;
        set(x, IY + 1, z, post ? b.GIRDER : b.GATE); set(x, IY + 2, z, post ? b.GIRDER : b.GATE); if (post) set(x, IY + 3, z, b.GIRDER);
      }
      zone('Hàng rào công nghiệp', PL.x0, IY, PL.z0, PL.x1, IY + 3, PL.z0); zone('Hàng rào công nghiệp', PL.x0, IY, PL.z1, PL.x1, IY + 3, PL.z1);
      zone('Hàng rào công nghiệp', PL.x0, IY, PL.z0, PL.x0, IY + 3, 90); zone('Hàng rào công nghiệp', PL.x0, IY, 98, PL.x0, IY + 3, PL.z1); zone('Hàng rào công nghiệp', PL.x1, IY, PL.z0, PL.x1, IY + 3, PL.z1);
      // gate posts, raised barrier arm, guard booth
      for (const z of [90, 98]) { for (let y = IY + 1; y <= IY + 5; y++) set(PL.x0, y, z, b.CONCRETE); set(PL.x0, IY + 6, z, b.WARN_LAMP); }
      for (let y = IY + 1; y <= IY + 2; y++) set(PL.x0 + 1, y, 98, b.HAZARD); for (let y = IY + 3; y <= IY + 7; y++) set(PL.x0 + 1, y, 98, b.HAZARD); // barrier arm (raised)
      { const gx0 = PL.x0 + 2, gz0 = 84, gx1 = PL.x0 + 6, gz1 = 88; // guard booth just inside the gate (north side of the road)
        for (let y = IY + 1; y <= IY + 4; y++) for (let z = gz0; z <= gz1; z++) for (let x = gx0; x <= gx1; x++) {
          const wall = x === gx0 || x === gx1 || z === gz0 || z === gz1, corner = (x === gx0 || x === gx1) && (z === gz0 || z === gz1);
          set(x, y, z, wall ? (y === IY + 3 && !corner ? b.GLASS : b.CONCRETE) : 0);
        }
        fill(gx0 - 1, IY + 5, gz0 - 1, gx1 + 1, IY + 5, gz1 + 1, b.STEEL_PLATE);
        set(gx0 + 2, IY + 1, gz1, 0); set(gx0 + 2, IY + 2, gz1, 0); set(gx0 + 1, IY + 1, gz1, b.STEEL_DOOR); set(gx0 + 1, IY + 2, gz1, b.STEEL_DOOR);
        set(gx1 - 1, IY + 1, gz0 + 1, b.MACHINE); set(gx1 - 1, IY + 1, gz0 + 2, b.TABLE); set(gx1 - 1, IY + 2, gz0 + 2, b.PAPERS); set(gx0 + 1, IY + 1, gz0 + 1, b.STAIRS); set(gx0 + 2, IY + 4, gz0 + 2, b.CEIL_LAMP);
        zone('Cổng bảo vệ', gx0 - 1, IY, gz0 - 1, gx1 + 1, IY + 6, gz1 + 1);
      }
      area('Cổng bảo vệ', PL.x0 - 6, 88, PL.x0 + 8, 104);
      // light poles along the roads
      for (const [x, z] of [[134, 91], [146, 91], [160, 97], [138, 104], [138, 116], [164, 97], [176, 91]]) { for (let y = IY + 1; y <= IY + 6; y++) set(x, y, z, b.GIRDER); set(x, IY + 7, z, b.CEIL_LAMP); set(x, IY + 8, z, b.STEEL_PLATE); zone('Cột đèn', x, IY + 1, z, x, IY + 8, z); }

      // ---- factory hall
      zone('Nhà máy', F.x0, fy, F.z0, F.x1, fy + 22, F.z1); area('Nhà máy', F.x0, F.z0, F.x1, F.z1, fy - 1, fy + 30);
      const wTop = fy + 14, rY = wTop + 1;
      for (let z = F.z0; z <= F.z1; z++) for (let x = F.x0; x <= F.x1; x++) {
        set(x, fy, z, ((x - F.x0) % 8 === 0 || (z - F.z0) % 8 === 0) ? b.CONCRETE_STAIN : b.CONCRETE);
        const wall = x === F.x0 || x === F.x1 || z === F.z0 || z === F.z1;
        for (let y = fy + 1; y <= wTop; y++) {
          if (!wall) { set(x, y, z, 0); continue; }
          const pil = (x - F.x0) % 6 === 0 && (z === F.z0 || z === F.z1) || (z - F.z0) % 6 === 0 && (x === F.x0 || x === F.x1);
          set(x, y, z, pil ? b.STEEL_WALL : y <= fy + 3 ? b.CONCRETE : (y === fy + 4 ? b.CONCRETE_STAIN : ((x + z) % 12 < 6 ? b.RUST_METAL : b.STEEL_WALL)));
        }
        // roof with skylight strips
        set(x, rY, z, wall ? b.CONCRETE : ((x - F.x0) % 6 === 3 ? b.GLASS : b.RUST_METAL));
        if (wall) set(x, rY + 1, z, (x + z) % 2 ? b.CONCRETE : 0);
      }
      // clerestory windows (high glass strips) and big doors
      for (let x = F.x0 + 2; x < F.x1 - 1; x++) for (const z of [F.z0, F.z1]) if ((x - F.x0) % 6 !== 0) for (let y = fy + 9; y <= fy + 11; y++) set(x, y, z, b.GLASS);
      for (let z = F.z0 + 2; z < F.z1 - 1; z++) for (const x of [F.x0, F.x1]) if ((z - F.z0) % 6 !== 0) for (let y = fy + 9; y <= fy + 11; y++) set(x, y, z, b.GLASS);
      for (let x = 150; x <= 156; x++) for (let y = fy + 1; y <= fy + 6; y++) set(x, y, F.z1, 0);
      for (let x = 149; x <= 157; x++) set(x, fy + 7, F.z1, b.HAZARD);
      for (let z = 75; z <= 76; z++) for (let y = fy + 1; y <= fy + 3; y++) set(F.x0, y, z, 0);
      set(F.x0, fy + 1, 74, b.STEEL_DOOR); set(F.x0, fy + 2, 74, b.STEEL_DOOR); set(F.x0, fy + 4, 75, b.WARN_LAMP);
      // loading dock outside the big door
      fill(149, fy, F.z1 + 1, 157, fy, F.z1 + 2, b.HAZARD);
      // interior: conveyor lines with machine stations
      for (let x = 145; x <= 166; x++) { set(x, fy + 1, 73, b.CONVEYOR); if (x % 2) set(x, fy + 1, 72, b.GIRDER); }
      for (const x of [148, 155, 162]) { fill(x, fy + 1, 70, x + 2, fy + 3, 71, b.MACHINE); fill(x, fy + 1, 75, x + 2, fy + 2, 75, b.MACHINE); for (let y = fy + 4; y <= wTop; y++) set(x + 1, y, 70, b.PIPE); set(x + 1, fy + 4, 71, b.WARN_LAMP); }
      for (let x = 147; x <= 165; x++) set(x, fy + 1, 81, b.CONVEYOR);
      fill(166, fy + 1, 80, 168, fy + 3, 82, b.SCRAP); fill(144, fy + 1, 80, 145, fy + 2, 82, b.MACHINE);
      // heavy press bays along the east wall
      for (const z0 of [74, 82]) { fill(166, fy + 1, z0, 169, fy + 1, z0 + 3, b.STEEL_PLATE); for (const [dx, dz] of [[0, 0], [3, 0], [0, 3], [3, 3]]) for (let y = fy + 2; y <= fy + 7; y++) set(166 + dx, y, z0 + dz, b.GIRDER); fill(167, fy + 2, z0 + 1, 168, fy + 4, z0 + 2, b.MACHINE); fill(166, fy + 8, z0, 169, fy + 8, z0 + 3, b.STEEL_WALL); set(167, fy + 5, z0 + 1, b.PIPE); set(167, fy + 6, z0 + 1, b.PIPE); set(168, fy + 7, z0 + 2, b.WARN_LAMP); }
      // barrels, crates, hazard floor markings
      for (const [x, z] of [[142, 64], [142, 65], [143, 64], [170, 88], [169, 88], [142, 88]]) set(x, fy + 1, z, (x + z) % 2 ? b.BARREL : b.CHEST);
      for (let x = F.x0 + 2; x <= F.x1 - 2; x++) { if (get(x, fy + 1, 77) === 0) set(x, fy, 77, b.HAZARD); }
      // catwalks (grating) along north, west and east walls + a bridge across, with railings
      const cw = fy + 8;
      const grate = (x, z) => { set(x, cw, z, b.GRATE); for (let y = cw + 1; y <= cw + 3; y++) if (get(x, y, z) !== b.GLASS && !(x === F.x0 || x === F.x1 || z === F.z0 || z === F.z1)) set(x, y, z, 0); };
      for (let x = F.x0 + 1; x <= F.x1 - 1; x++) { grate(x, F.z0 + 1); grate(x, F.z0 + 2); }
      for (let z = F.z0 + 1; z <= 88; z++) { grate(F.x0 + 1, z); grate(F.x0 + 2, z); }
      for (let z = F.z0 + 1; z <= 81; z++) { grate(F.x1 - 1, z); grate(F.x1 - 2, z); }
      for (let x = F.x0 + 3; x <= F.x1 - 3; x++) { grate(x, 77); grate(x, 78); }
      // stair (stone steps) up to the east catwalk — lands on the catwalk at z = 82
      for (let k = 0; k < 8; k++) { const Z = 89 - k; for (const X of [F.x1 - 2, F.x1 - 1]) { set(X, fy + 1 + k, Z, k === 7 ? b.GRATE : b.STAIRS); for (let y = fy + 2 + k; y <= fy + 4 + k; y++) set(X, y, Z, 0); } }
      // control room on the mezzanine (NW corner, glass front, consoles); the north & west catwalks pass through it
      { const x0 = F.x0 + 1, x1 = F.x0 + 9, z0 = F.z0 + 1, z1 = F.z0 + 7, y0 = cw;
        fill(x0, y0, z0, x1, y0, z1, b.STEEL_PLATE);
        for (let y = y0 + 1; y <= y0 + 4; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
          const wall = x === x1 || z === z1; if (!wall) { set(x, y, z, 0); continue; }
          set(x, y, z, (y >= y0 + 2 && y <= y0 + 3) ? b.GLASS : b.STEEL_WALL);
        }
        fill(x0, y0 + 5, z0, x1, y0 + 5, z1, b.STEEL_PLATE);
        for (const z of [z0, z0 + 1]) { set(x1, y0 + 1, z, 0); set(x1, y0 + 2, z, 0); }   // door: north catwalk
        for (const x of [x0, x0 + 1]) { set(x, y0 + 1, z1, 0); set(x, y0 + 2, z1, 0); }   // door: west catwalk
        for (let x = x0 + 2; x <= x1 - 2; x++) set(x, y0 + 1, z1 - 1, b.MACHINE);
        set(x0 + 3, y0 + 1, z1 - 2, b.STAIRS); set(x0 + 5, y0 + 1, z1 - 2, b.STAIRS);
        set(x1 - 1, y0 + 1, z0 + 2, b.TABLE); set(x1 - 1, y0 + 2, z0 + 2, b.PAPERS); set(x1 - 1, y0 + 1, z0 + 3, b.FILES); set(x1 - 1, y0 + 2, z0 + 3, b.FILES);
        set(x0 + 2, y0 + 1, z0 + 2, b.FILES); set(x0 + 2, y0 + 1, z0 + 3, b.MACHINE); set(x0 + 2, y0 + 2, z0 + 3, b.MAP_BOARD);
        set(x0 + 4, y0 + 4, z0 + 3, b.CEIL_LAMP); set(x1 - 1, y0 + 4, z1 - 1, b.WARN_LAMP);
        zone('Phòng điều khiển nhà máy', x0, y0, z0, x1, y0 + 5, z1);
        R4.anchors.factoryControl = { x: x0 + 4.5, y: y0 + 1, z: z0 + 3.5 };
      }
      // railings on the open edges of every catwalk cell (not on stair landings / doorways)
      for (let z = F.z0 + 1; z <= F.z1 - 1; z++) for (let x = F.x0 + 1; x <= F.x1 - 1; x++) {
        if (get(x, cw, z) !== b.GRATE || get(x, cw + 1, z) !== 0) continue;
        if (x >= F.x1 - 2 && z >= 81) continue; // where the stair arrives
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Z = z + dz; if (get(X, cw, Z) === 0 && X > F.x0 && X < F.x1 && Z > F.z0 && Z < F.z1) { set(x, cw + 1, z, b.GATE); break; } }
      }
      // ceiling lamps hanging under the roof
      for (let x = F.x0 + 4; x < F.x1; x += 8) for (let z = F.z0 + 6; z < F.z1; z += 8) { set(x, wTop, z, b.CEIL_LAMP); }
      // ---- chimneys (with smoke) and the pipe into the factory
      for (const cx of [149, 163]) {
        const cz = 56;
        for (let y = IY + 1; y <= 64; y++) for (let dz = 0; dz < 4; dz++) for (let dx = 0; dx < 4; dx++) {
          const shell = dx === 0 || dx === 3 || dz === 0 || dz === 3; set(cx + dx, y, cz + dz, shell ? (y % 7 === 0 ? b.CONCRETE : (y > 60 ? b.CONCRETE_STAIN : b.BRICK)) : 0);
        }
        for (let dz = 0; dz < 4; dz++) for (let dx = 0; dx < 4; dx++) set(cx + dx, IY + 1, cz + dz, b.CONCRETE);
        set(cx + 1, 62, cz - 1, b.WARN_LAMP);
        for (let z = cz + 4; z < F.z0; z++) { set(cx + 1, IY + 3, z, b.PIPE); set(cx + 2, IY + 3, z, b.PIPE); }
        R4.smoke.push({ x: cx + 2, y: 65.5, z: cz + 2, rate: 2.6, size: 2.8 });
        zone('Ống khói', cx, IY, cz, cx + 3, 64, cz + 3);
      }
      // ---- storage tanks + elevated pipes to the factory
      const tank = (cx, cz) => {
        for (let y = IY + 1; y <= IY + 11; y++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
          const d = Math.hypot(dx, dz), rr = y > IY + 9 ? 3.4 - (y - IY - 9) * 1.2 : 3.6;
          if (d > rr + 0.5) continue;
          set(cx + dx, y, cz + dz, d > rr - 0.6 ? (y === IY + 5 ? b.HAZARD : (y === IY + 1 ? b.CONCRETE : b.STEEL_WALL)) : 0);
        }
        for (let y = IY + 1; y <= IY + 9; y++) set(cx - 4, y, cz, b.GIRDER);
        zone('Bồn chứa', cx - 4, IY, cz - 4, cx + 4, IY + 12, cz + 4);
      };
      tank(171, 104); tank(171, 116);
      for (let z = 92; z <= 116; z++) { set(176, IY + 6, z, b.PIPE); if (z % 4 === 0) for (let y = IY + 1; y <= IY + 5; y++) set(176, y, z, b.GIRDER); }
      for (let z = 80; z <= 91; z++) set(176, IY + 6, z, b.PIPE);
      for (let x = F.x1 + 1; x <= 176; x++) set(x, IY + 6, 80, b.PIPE);
      for (const z of [104, 116]) for (let x = 175; x <= 176; x++) set(x, IY + 6, z, b.PIPE);
      // a big pipe bridge crossing the road
      for (let x = 140; x <= 148; x++) { set(x, IY + 7, 94, b.PIPE); set(x, IY + 7, 95, b.PIPE); }
      for (const x of [140, 148]) for (let y = IY + 1; y <= IY + 6; y++) { set(x, y, 93, b.GIRDER); set(x, y, 96, b.GIRDER); }
      for (let y = IY + 1; y <= IY + 7; y++) set(140, y, 95, y === IY + 7 ? b.PIPE : 0);
      zone('Đường ống', 140, IY + 1, 93, 148, IY + 7, 96);
      // ---- industrial warehouse
      house({ name: 'Nhà kho công nghiệp', x0: 145, z0: 103, x1: 161, z1: 117, y: IY, h: 7, doors: [[153, 103], [152, 103], [154, 103]], wall: (x, y) => y <= IY + 2 ? b.CONCRETE : b.RUST_METAL, corner: b.GIRDER, frame: b.STEEL_WALL, roof: b.RUST_METAL, roofStyle: 'gableX', floor: b.CONCRETE, apron: b.CONCRETE, gable: b.RUST_METAL, items: [b.BARREL, b.BARREL, b.CHEST, b.FILES, [b.BARREL, b.BARREL], [b.CHEST, b.CHEST], b.SCRAP, b.MACHINE], seed: 701 });
      for (let x = 152; x <= 154; x++) for (let y = IY + 1; y <= IY + 4; y++) set(x, y, 103, 0);
      fill(147, IY + 1, 110, 148, IY + 2, 114, b.CONTAINER_BLUE); fill(157, IY + 1, 111, 159, IY + 3, 115, b.CONTAINER_RED);
      for (let z = 106; z <= 108; z++) for (const x of [147, 159]) { for (let y = IY + 1; y <= IY + 4; y++) set(x, y, z, y % 2 ? b.GRATE : (x + z + y) % 3 ? b.BARREL : b.FILES); }
      // ---- metal yard: containers, scrap, stacked beams, barrels
      const cyd = (x, z, l, id, lv) => { const y = IY + 1 + (lv || 0) * 2; fill(x, y, z, x + 1, y + 1, z + l - 1, id); };
      cyd(130, 100, 5, b.CONTAINER_RED); cyd(130, 100, 5, b.CONTAINER_BLUE, 1); cyd(130, 107, 5, b.CONTAINER_GREEN); cyd(130, 114, 5, b.CONTAINER_BLUE); cyd(130, 114, 5, b.CONTAINER_RED, 1);
      cyd(140, 112, 5, b.CONTAINER_GREEN);
      for (const [x, z, s] of [[141, 101, 2], [141, 120, 2], [137, 121, 1]]) for (let dz = -s; dz <= s; dz++) for (let dx = -s; dx <= s; dx++) { const hh = s - Math.max(Math.abs(dx), Math.abs(dz)) + (G.hash2(x + dx, z + dz, 83) < 0.5 ? 1 : 0); for (let y = IY + 1; y <= IY + hh; y++) set(x + dx, y, z + dz, b.SCRAP); }
      for (let x = 139; x <= 142; x++) { set(x, IY + 1, 107, b.GIRDER); set(x, IY + 1, 108, b.GIRDER); set(x, IY + 2, 107, b.GIRDER); }
      for (const [x, z] of [[138, 101], [138, 102], [139, 103], [143, 110], [143, 111], [142, 110]]) set(x, IY + 1, z, b.BARREL);
      zone('Bãi chứa kim loại', 129, IY, 99, 146, IY + 5, 123); area('Bãi chứa kim loại', 129, 99, 146, 123);
      area('Khu công nghiệp', PL.x0, PL.z0, PL.x1, PL.z1, IY - 2, 80);
    }

    // ================================================================== 11. underground base (3 levels) + boss arena
    {
      const rooms = [];
      // r(name, x0,y0,z0, x1,y1,z1, opts{wall, floor, ceil, top:false, area})
      const room = (name, x0, y0, z0, x1, y1, z1, o) => { const r = Object.assign({ name, x0, y0, z0, x1, y1, z1, wall: b.CONCRETE, floor: b.CONCRETE, ceil: b.CONCRETE, top: true }, o || {}); rooms.push(r); return r; };
      // stairwell from the factory floor down to the upper level (hole in the factory floor)
      const S1 = room('Cầu thang xuống tầng trên', 168, 24, 64, 169, IY, 70, { top: false, area: 'Căn cứ ngầm — tầng trên' });
      const U1 = room('Hành lang tầng trên', 136, 24, 71, 170, 27, 73, { area: 'Căn cứ ngầm — tầng trên' });
      const U2 = room('Phòng bảo vệ', 152, 24, 75, 160, 27, 81, { area: 'Căn cứ ngầm — phòng bảo vệ' });
      const U3 = room('Kho vật tư', 138, 24, 75, 149, 27, 81, { area: 'Căn cứ ngầm — kho vật tư' });
      const S2 = room('Cầu thang xuống tầng giữa', 136, 16, 63, 138, 27, 70, { area: 'Căn cứ ngầm — tầng giữa' });
      const M1 = room('Hành lang tầng giữa', 136, 16, 60, 174, 19, 62, { area: 'Căn cứ ngầm — tầng giữa' });
      const M2 = room('Phòng thí nghiệm', 144, 16, 64, 158, 20, 74, { floor: b.STEEL_PLATE, area: 'Phòng thí nghiệm' });
      const M3 = room('Phòng máy', 160, 16, 64, 170, 20, 74, { floor: b.STEEL_PLATE, wall: b.CONCRETE_STAIN, area: 'Phòng máy' });
      const M4 = room('Phòng lưu trữ', 138, 16, 52, 152, 19, 58, { area: 'Phòng lưu trữ' });
      const M5 = room('Phòng điều khiển ngầm', 144, 16, 76, 170, 20, 83, { floor: b.STEEL_PLATE, area: 'Phòng điều khiển ngầm' });
      const M6 = room('Hành lang tới đấu trường', 172, 16, 63, 174, 19, 83, { area: 'Căn cứ ngầm — tầng giữa' });
      const AR = room('Đấu trường ngầm', 132, 3, 85, 176, 22, 118, { wall: b.CONCRETE_STAIN, floor: b.STEEL_PLATE, ceil: b.CONCRETE, area: 'Đấu trường ngầm' });
      const EL = room('Giếng thang máy', 142, 3, 85, 145, IY, 88, { top: false, wall: b.STEEL_WALL, area: 'Giếng thang máy' });
      // pass 1: shells (walls/floor/ceiling); pass 2: interiors (air) — shared walls between touching rooms open up
      for (const r of rooms) for (let y = r.y0 - 1; y <= r.y1 + 1; y++) for (let z = r.z0 - 1; z <= r.z1 + 1; z++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
        if (y > r.y1 && !r.top) continue;
        if (y > IY) continue;
        set(x, y, z, y === r.y0 - 1 ? r.floor : y === r.y1 + 1 ? r.ceil : r.wall);
      }
      for (const r of rooms) fill(r.x0, r.y0, r.z0, r.x1, r.y1, r.z1, 0);
      // floors (walkable surface = y0-1) with wear
      for (const r of rooms) for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) if (get(x, r.y0 - 1, z) === 0) set(x, r.y0 - 1, z, r.floor);
      // doors between rooms (2 high openings + steel door leaves beside them)
      const door = (x, y, z, alongX) => { set(x, y, z, 0); set(x, y + 1, z, 0); if (alongX) { set(x - 1, y, z, b.STEEL_DOOR); set(x - 1, y + 1, z, b.STEEL_DOOR); } else { set(x, y, z - 1, b.STEEL_DOOR); set(x, y + 1, z - 1, b.STEEL_DOOR); } set(x, y + 2, z, b.HAZARD); };
      door(156, 24, 74, true); door(157, 24, 74, true);  // guard room
      door(143, 24, 74, true); door(144, 24, 74, true);  // supply room
      door(151, 16, 63, true); door(152, 16, 63, true);  // lab
      door(165, 16, 63, true); door(166, 16, 63, true);  // machine room
      door(145, 16, 59, true); door(146, 16, 59, true);  // storage
      door(171, 16, 79, false); door(171, 16, 80, false); // control room ← corridor
      door(173, 16, 84, true);                           // corridor → arena balcony
      // ---- stair flights
      // S1: factory floor (walk IY+1) → upper level (walk 24), descending south from z = 64
      for (let k = 0; k <= 6; k++) { const Z = 64 + k, yb = IY - 1 - k; for (const X of [168, 169]) { for (let y = 23; y < yb; y++) set(X, y, Z, b.CONCRETE); set(X, yb, Z, b.STAIRS); for (let y = yb + 1; y <= IY + 3; y++) set(X, y, Z, 0); } }
      for (let z = 64; z <= 70; z++) { set(167, IY + 1, z, b.GATE); set(170, IY + 1, z, b.GATE); }
      set(168, IY + 1, 71, b.GATE); set(169, IY + 1, 71, b.GATE); set(167, IY, 63, b.HAZARD); set(170, IY, 63, b.HAZARD); set(168, IY, 63, b.HAZARD); set(169, IY, 63, b.HAZARD);
      for (let x = 167; x <= 170; x++) set(x, IY + 4, 63, 0);
      // S2: upper corridor (walk 24) → middle level (walk 16), descending north from z = 70
      for (let k = 0; k <= 7; k++) { const Z = 70 - k, yb = 22 - k; for (const X of [136, 137, 138]) { for (let y = 15; y < yb; y++) set(X, y, Z, b.CONCRETE); set(X, yb, Z, b.STAIRS); for (let y = yb + 1; y <= 27; y++) set(X, y, Z, 0); } }
      // arena balcony stair: corridor door (walk 16) → arena floor (walk 3), descending west along the north wall
      for (let k = 0; k <= 13; k++) { const X = 173 - k, yb = 15 - k; for (const Z of [85, 86, 87]) { for (let y = 2; y < yb; y++) set(X, y, Z, b.CONCRETE_STAIN); set(X, yb, Z, k === 0 ? b.STEEL_PLATE : b.STAIRS); } set(X, yb + 1, 87, b.GATE); }
      set(174, 15, 85, b.STEEL_PLATE); set(174, 15, 86, b.STEEL_PLATE); set(175, 15, 85, b.STEEL_PLATE); set(175, 15, 86, b.STEEL_PLATE); set(175, 16, 87, b.GATE); set(174, 16, 87, b.GATE); set(176, 16, 85, b.GATE); set(176, 16, 86, b.GATE);
      for (let x = 174; x <= 176; x++) for (let z = 85; z <= 87; z++) if (get(x, 15, z) === 0) set(x, 15, z, b.STEEL_PLATE);
      // ---- furnishing
      const lampRow = (r, step, y) => { for (let x = r.x0 + 2; x <= r.x1; x += step) for (let z = r.z0 + 1; z <= r.z1; z += step) set(x, y == null ? r.y1 + 1 : y, z, b.CEIL_LAMP); };
      lampRow(U1, 6); lampRow(U2, 4); lampRow(U3, 5); lampRow(M1, 6); lampRow(M2, 5); lampRow(M3, 5); lampRow(M4, 5); lampRow(M5, 6); lampRow(M6, 5);
      for (let x = U1.x0; x <= U1.x1; x++) { set(x, 27, U1.z0, b.PIPE); if (x % 5 === 0) set(x, 23, U1.z1, b.HAZARD); }
      for (let x = M1.x0; x <= M1.x1; x++) { set(x, 19, M1.z0, b.PIPE); set(x, 18, M1.z0, x % 9 === 0 ? b.WARN_LAMP : b.PIPE); }
      for (let z = M6.z0; z <= M6.z1; z++) set(M6.x1, 19, z, b.PIPE);
      // guard room: desk with monitors, lockers (bars), chairs
      fill(153, 24, 81, 156, 24, 81, b.MACHINE); set(154, 25, 81, b.MACHINE); set(155, 25, 81, b.MACHINE); set(154, 24, 80, b.STAIRS); set(156, 24, 80, b.STAIRS);
      for (let z = 76; z <= 80; z++) { set(160, 24, z, b.GATE); set(160, 25, z, b.GATE); }
      set(152, 24, 76, b.TABLE); set(152, 25, 76, b.PAPERS); set(153, 24, 76, b.CHEST); set(158, 26, 81, b.WARN_LAMP); set(152, 24, 81, b.FILES);
      // supply storage: steel shelving with boxes, crates, barrels
      for (const x of [140, 143, 146]) for (let z = 76; z <= 80; z++) for (let y = 24; y <= 26; y++) set(x, y, z, y === 25 ? b.GRATE : (x + z + y) % 3 === 0 ? b.FILES : (x + z) % 2 ? b.BARREL : b.CHEST);
      set(149, 24, 81, b.CHEST); set(148, 24, 81, b.BARREL); set(149, 24, 80, b.BARREL); set(138, 24, 75, b.SCRAP);
      // lab: benches, specimen tanks (glass with water), files, machines
      for (let x = 146; x <= 156; x += 5) { fill(x, 16, 67, x + 2, 16, 67, b.TABLE); set(x, 17, 67, b.PAPERS); set(x + 2, 17, 67, b.PAPERS); }
      // specimen tanks: glass cylinders (2×2×3) on machine bases, capped with steel
      for (const x of [146, 150, 154]) { for (let y = 16; y <= 18; y++) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) set(x + dx, y, 72 + dz, b.GLASS); for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { set(x + dx, 19, 72 + dz, b.STEEL_PLATE); set(x + dx, 15, 72 + dz, b.MACHINE); } }
      for (let z = 64; z <= 70; z++) { set(144, 16, z, z % 2 ? b.MACHINE : b.FILES); set(144, 17, z, z % 3 ? b.FILES : b.MACHINE); }
      set(158, 16, 64, b.MAP_BOARD); set(158, 17, 64, b.MAP_BOARD); set(158, 16, 74, b.CHEST);
      // machine room: generators, vertical pipes, warning lamps, grating
      for (const [x, z] of [[161, 66], [165, 66], [161, 71], [165, 71]]) { fill(x, 16, z, x + 2, 18, z + 1, b.MACHINE); set(x + 1, 19, z, b.PIPE); set(x + 1, 20, z, b.PIPE); set(x + 2, 19, z + 1, b.WARN_LAMP); }
      for (let z = 64; z <= 74; z++) { set(170, 16, z, b.PIPE); set(170, 17, z, b.PIPE); }
      // storage room: archive shelves full of files
      for (const z of [53, 55, 57]) for (let x = 139; x <= 150; x++) if (x !== 145 && x !== 146) for (let y = 16; y <= 18; y++) set(x, y, z, y === 17 ? b.FILES : (x + y) % 2 ? b.FILES : b.BOOKSHELF);
      set(151, 16, 52, b.CHEST); set(152, 16, 52, b.CHEST); set(151, 16, 58, b.BARREL);
      // control room: long console facing a window into the arena
      for (let x = 146; x <= 168; x++) { set(x, 16, 83, b.MACHINE); for (let y = 17; y <= 19; y++) set(x, y, 84, b.GLASS); }
      for (let x = 147; x <= 167; x += 3) set(x, 16, 81, b.STAIRS);
      set(145, 16, 77, b.MAP_BOARD); set(145, 17, 77, b.MAP_BOARD); set(169, 16, 77, b.FILES); set(169, 17, 77, b.FILES); set(169, 16, 78, b.TABLE); set(169, 17, 78, b.PAPERS);
      for (let x = 146; x <= 168; x += 11) set(x, 20, 77, b.WARN_LAMP);
      // ---- arena: pillars, girders, lamps, raised steel platforms, central drain grate, wall pipes
      for (let z = AR.z0; z <= AR.z1; z++) for (let x = AR.x0; x <= AR.x1; x++) {
        const fx = G.noise2(x * 0.18, z * 0.18, 90);
        if (get(x, 2, z) === b.STEEL_PLATE) set(x, 2, z, fx < 0.3 ? b.STONE : fx < 0.38 ? b.CONCRETE_STAIN : ((x + z) % 2 ? b.STEEL_PLATE : b.CONCRETE));
      }
      const pillars = [];
      for (const px of [133, 176]) for (const pz of [92, 114]) {
        pillars.push([px, pz]);
        for (let y = 3; y <= 22; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) set(px + dx, y, pz + dz, y === 5 || y === 6 ? b.HAZARD : (y > 19 ? b.CONCRETE_STAIN : b.CONCRETE));
        for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) set(px + dx, 14, pz + dz, b.CEIL_LAMP);
      }
      for (let x = AR.x0; x <= AR.x1; x += 8) for (let z = AR.z0; z <= AR.z1; z++) set(x, 22, z, b.GIRDER);
      // hanging lamps (girder drops), lamps set into the walls and a grid of floor lights — the arena must read clearly
      for (let x = AR.x0 + 4; x <= AR.x1; x += 8) for (let z = AR.z0 + 4; z <= AR.z1; z += 8) { for (let y = 17; y <= 22; y++) set(x, y, z, b.GIRDER); set(x, 16, z, b.CEIL_LAMP); }
      for (let x = AR.x0 + 2; x <= AR.x1 - 2; x += 6) { set(x, 6, AR.z1 + 1, b.CEIL_LAMP); if (get(x, 6, AR.z0 - 1) !== b.GLASS) set(x, 6, AR.z0 - 1, b.CEIL_LAMP); }
      for (let z = AR.z0 + 2; z <= AR.z1 - 2; z += 6) { set(AR.x0 - 1, 6, z, b.CEIL_LAMP); set(AR.x1 + 1, 6, z, b.CEIL_LAMP); }
      for (let x = AR.x0 + 3; x <= AR.x1 - 3; x += 7) for (let z = AR.z0 + 6; z <= AR.z1 - 3; z += 7) if (get(x, 3, z) === 0 && get(x, 2, z) !== b.GRATE) set(x, 2, z, b.CEIL_LAMP);
      for (let x = AR.x0 + 3; x <= AR.x1 - 3; x += 9) { set(x, 8, AR.z1 + 1, b.WARN_LAMP); set(x, 8, AR.z0 - 1, get(x, 8, AR.z0 - 1) === b.GLASS ? b.GLASS : b.WARN_LAMP); }
      for (let z = AR.z0 + 3; z <= AR.z1 - 3; z += 9) { set(AR.x0 - 1, 8, z, b.WARN_LAMP); set(AR.x1 + 1, 8, z, b.WARN_LAMP); }
      for (let x = AR.x0; x <= AR.x1; x++) { set(x, 12, AR.z1, b.PIPE); set(x, 13, AR.z1, b.PIPE); }
      for (let z = AR.z0 + 4; z <= AR.z1; z++) { set(AR.x0, 10, z, b.PIPE); set(AR.x1, 10, z, b.PIPE); }
      for (const [x0, z0] of [[AR.x0 + 1, AR.z1 - 5], [AR.x1 - 5, AR.z1 - 5]]) { fill(x0, 3, z0, x0 + 4, 3, z0 + 4, b.STEEL_PLATE); for (let k = 0; k < 5; k++) set(x0 + k, 3, z0 - 1 >= AR.z0 ? z0 - 1 : z0, b.STAIRS); }
      { const cx = 154, cz = 103; for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { set(cx + dx, 2, cz + dz, b.GRATE); set(cx + dx, 1, cz + dz, b.WATER); } }
      for (const [x, z] of [[134, 116], [135, 116], [134, 115], [175, 89], [175, 90]]) set(x, 3, z, b.BARREL);
      // elevator shaft: girder rails, grating platform at the bottom, cage + gate on the factory floor
      for (let y = 3; y <= IY; y++) for (const [x, z] of [[142, 85], [145, 85], [142, 88], [145, 88]]) set(x, y, z, b.GIRDER);
      for (let z = 85; z <= 88; z++) for (let x = 142; x <= 145; x++) if (get(x, 2, z) !== b.GIRDER) set(x, 2, z, b.GRATE);
      fill(143, 3, 86, 144, 3, 87, b.STEEL_PLATE); set(143, 4, 86, b.GATE); set(144, 4, 86, b.GATE);
      for (let y = 7; y <= 22; y += 5) for (const [x, z] of [[143, 85], [144, 85], [143, 88], [144, 88]]) set(x, y, z, b.GIRDER);
      for (let x = 141; x <= 146; x++) for (let z = 84; z <= 89; z++) { const edge = x === 141 || x === 146 || z === 84 || z === 89; if (edge) { set(x, IY, z, b.HAZARD); if (z !== 84 || x < 143 || x > 144) { set(x, IY + 1, z, b.GATE); set(x, IY + 2, z, b.GATE); } } }
      for (let x = 141; x <= 146; x++) set(x, IY + 3, 84, b.STEEL_WALL); set(143, IY + 3, 85, b.WARN_LAMP);
      for (let x = 142; x <= 145; x++) for (let z = 85; z <= 88; z++) set(x, IY + 6, z, b.GIRDER);
      zone('Căn cứ ngầm', 131, 1, 51, 177, IY - 1, 119);
      for (const r of rooms) if (r.area) area(r.area, r.x0 - 1, r.z0 - 1, r.x1 + 1, r.z1 + 1, r.y0 - 1, r.y1 + 1);
      // anchors for later phases (empty — nothing is spawned)
      R4.anchors.arena = { x: 154.5, y: 3, z: 103.5, rx: 21, rz: 16, pillars };
      R4.anchors.arenaEntry = { x: 159.5, y: 3, z: 86.5 };
      R4.anchors.baseEntry = { x: 168.5, y: IY + 1, z: 62.5 };
      R4.anchors.controlRoom = { x: 157.5, y: 16, z: 80.5 };
      R4.anchors.lab = { x: 151.5, y: 16, z: 69.5 };
    }

    // ================================================================== 12. vegetation
    function spruce(x, y, z, big) {
      const h = big ? 13 + Math.floor(R() * 5) : 7 + Math.floor(R() * 5);
      const trunk = big ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
      for (let k = 0; k < h; k++) for (const [dx, dz] of trunk) set(x + dx, y + k, z + dz, b.SPRUCE_LOG);
      const ox = big ? 0.5 : 0, base = big ? 4 : 2;
      for (let dy = base; dy <= h + 1; dy++) {
        const t = (dy - base) / (h + 1 - base), r = Math.max(0.6, (big ? 4.2 : 2.6) * (1 - t) + (dy % 2 ? 0.6 : 0));
        const ri = Math.ceil(r);
        for (let dz = -ri; dz <= ri + (big ? 1 : 0); dz++) for (let dx = -ri; dx <= ri + (big ? 1 : 0); dx++) {
          if (Math.hypot(dx - ox, dz - ox) > r) continue;
          const X = x + dx, Y = y + dy, Z = z + dz; if (get(X, Y, Z) === 0 && !isRes(X, Z)) set(X, Y, Z, b.SPRUCE_LEAVES);
        }
      }
      set(x, y + h + 1, z, b.SPRUCE_LEAVES); set(x, y + h + 2, z, b.SPRUCE_LEAVES);
    }
    function oak(x, y, z, big, dark) {
      const h = big ? 7 + Math.floor(R() * 3) : 4 + Math.floor(R() * 3), log = dark ? b.OLD_LOG : b.LOG;
      const trunk = big ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]];
      for (let k = 0; k < h; k++) for (const [dx, dz] of trunk) set(x + dx, y + k, z + dz, log);
      const rr = big ? 4 : 2, ox = big ? 0.5 : 0;
      for (let dy = h - (big ? 4 : 2); dy <= h + 1; dy++) {
        const r = dy >= h ? rr - 1 : rr;
        for (let dz = -r - 1; dz <= r + 1; dz++) for (let dx = -r - 1; dx <= r + 1; dx++) {
          const d = Math.hypot(dx - ox, dz - ox); if (d > r + 0.3) continue;
          if (d > r - 0.7 && R() < 0.35) continue;
          if (get(x + dx, y + dy, z + dz) === 0 && !isRes(x + dx, z + dz)) set(x + dx, y + dy, z + dz, b.LEAVES);
        }
      }
      if (big) for (const [dx, dz] of [[2, 0], [-1, 0], [0, 2], [0, -1]]) if (R() < 0.6) set(x + dx, y + h - 2, z + dz, log);
    }
    function deadTree(x, y, z) {
      const h = 5 + Math.floor(R() * 4);
      for (let k = 0; k < h; k++) set(x, y + k, z, b.OLD_LOG);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (R() < 0.5) { const yy = y + h - 1 - Math.floor(R() * 3); set(x + dx, yy, z + dz, b.OLD_LOG); if (R() < 0.5) set(x + dx * 2, yy + 1, z + dz * 2, b.OLD_LOG); }
    }
    const treeAt = new Uint8Array(WX * WZ);
    const spaced = (x, z, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Z = z + dz; if (X >= 0 && Z >= 0 && X < WX && Z < WZ && treeAt[X + Z * WX]) return false; } return true; };
    const freeArea = (x, z, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Z = z + dz; if (X < 3 || Z < 3 || X >= WX - 3 || Z >= WZ - 3 || isRes(X, Z)) return false; } return true; };
    const inVillage = (x, z) => x >= 26 && x <= 110 && z >= 56 && z <= 129;
    for (let k = 0; k < 45000; k++) {
      const x = 4 + Math.floor(R() * (WX - 8)), z = 4 + Math.floor(R() * (WZ - 8));
      if (isRes(x, z)) continue;
      if (inVillage(x, z) && R() < 0.9) continue; // only the odd tree inside the village
      const s = sAt(x, z); if (s < 1.5) continue;
      const g = ground(x, z), t = get(x, g, z);
      if (get(x, g + 1, z) !== 0 && G.BLOCKS[get(x, g + 1, z)].render !== 'cross') continue;
      if (!(t === b.GRASS || t === b.FOREST_FLOOR || t === b.DIRT || (t === b.STONE && g < SL + 34 && R() < 0.15))) continue;
      const fd = forest[x + z * WX], high = g > SL + 18;
      if (R() > fd * 0.9 + (high ? 0.06 : 0.01)) continue;
      const big = R() < 0.12 && fd > 0.55;
      if (!freeArea(x, z, big ? 2 : 1)) continue;
      if (!spaced(x, z, fd > 0.6 ? 2 : fd > 0.4 ? 3 : 5)) continue;
      const roll = R();
      if (high || roll < 0.55) spruce(x, g + 1, z, big);
      else if (roll < 0.93) oak(x, g + 1, z, big, R() < 0.5);
      else deadTree(x, g + 1, z);
      treeAt[x + z * WX] = 1;
    }
    // undergrowth: tall grass, ferns, flowers, bushes, mushrooms
    for (let z = 3; z < WZ - 3; z++) for (let x = 3; x < WX - 3; x++) {
      const g = ground(x, z), t = get(x, g, z); if (get(x, g + 1, z) !== 0 || g + 1 >= WY) continue;
      if (isRes(x, z) && !(t === b.GRASS && G.hash2(x, z, 90) < 0.05)) continue;
      if (water[x + z * WX] || roadCells.has(x + z * WX)) continue;
      const fd = forest[x + z * WX], r = G.hash2(x, z, 13);
      if (t === b.GRASS || t === b.FOREST_FLOOR) {
        if (fd > 0.5 && r < 0.12) set(x, g + 1, z, b.FERN);
        else if (fd > 0.5 && r < 0.14) set(x, g + 1, z, r < 0.13 ? b.MUSHROOM_BROWN : b.MUSHROOM_RED);
        else if (fd < 0.4 && r < 0.025) set(x, g + 1, z, r < 0.012 ? b.FLOWER_RED : b.FLOWER_YELLOW);
        else if (r < 0.24) set(x, g + 1, z, b.TALLGRASS);
        else if (r > 0.992 && spaced(x, z, 1)) { set(x, g + 1, z, fd > 0.5 ? b.SPRUCE_LEAVES : b.LEAVES); if (G.hash2(x, z, 14) < 0.5) set(x + 1, g + 1, z, b.LEAVES); }
      } else if (t === b.SAND && sAt(x, z) > 2 && r < 0.02) set(x, g + 1, z, b.TALLGRASS);
    }
    // fallen logs, boulders, puddles
    for (let k = 0; k < 90; k++) {
      const x = 6 + Math.floor(R() * (WX - 12)), z = 6 + Math.floor(R() * (WZ - 12));
      if (isRes(x, z) || sAt(x, z) < 6 || forest[x + z * WX] < 0.4) continue;
      const g = ground(x, z), alongX = R() < 0.5, L = 3 + Math.floor(R() * 4);
      let ok = true; for (let i = 0; i < L; i++) { const X = x + (alongX ? i : 0), Z = z + (alongX ? 0 : i); if (isRes(X, Z) || ground(X, Z) !== g || (get(X, g + 1, Z) !== 0 && G.BLOCKS[get(X, g + 1, Z)].render !== 'cross')) ok = false; }
      if (!ok) continue;
      for (let i = 0; i < L; i++) { const X = x + (alongX ? i : 0), Z = z + (alongX ? 0 : i); set(X, g + 1, Z, k % 3 ? b.OLD_LOG : b.SPRUCE_LOG); if (R() < 0.3) set(X, g + 2, Z, b.FERN); }
    }
    for (let k = 0; k < 140; k++) {
      const x = 4 + Math.floor(R() * (WX - 8)), z = 4 + Math.floor(R() * (WZ - 8));
      if (isRes(x, z) || sAt(x, z) < 1) continue;
      const g = ground(x, z); if (get(x, g + 1, z) !== 0 && G.BLOCKS[get(x, g + 1, z)].render !== 'cross') continue;
      const big = R() < 0.25;
      set(x, g + 1, z, R() < 0.5 ? b.MOSSY_COBBLE : b.STONE);
      if (big || R() < 0.4) set(x + 1, g + 1, z, b.STONE);
      if (big) { set(x, g + 1, z + 1, b.MOSSY_COBBLE); set(x, g + 2, z, b.MOSSY_COBBLE); }
    }
    // puddles on roads / in the village (1-block deep, never on stairs or bridges)
    let puddles = 0;
    const puddleOK = new Set([b.PATH, b.GRAVEL, b.MUD, b.COBBLE, b.MOSSY_COBBLE]);
    // (beside the road, never on the walking line: a puddle is a 1-block dip)
    for (const [k0, h] of roadCells) {
      if (puddles > 60 || G.hash2(k0, 1, 95) > 0.05) continue;
      const side = [1, -1, WX, -WX][Math.floor(G.hash2(k0, 2, 96) * 4)], k = k0 + side;
      if (roadCells.has(k) || water[k]) continue;
      const X = k % WX, Z = (k / WX) | 0;
      let nearBuilt = false; for (let dz = -3; dz <= 3 && !nearBuilt; dz++) for (let dx = -3; dx <= 3; dx++) if (built[X + dx + (Z + dz) * WX]) { nearBuilt = true; break; }
      if (nearBuilt) continue; // never in front of a door or against a building
      if (ground(X, Z) !== h || get(X, h + 1, Z) !== 0 && G.BLOCKS[get(X, h + 1, Z)].render !== 'cross') continue;
      const t = get(X, h, Z); if (!(puddleOK.has(t) || t === b.GRASS || t === b.FOREST_FLOOR)) continue;
      if (![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => G.BLOCKS[get(X + dx, h, Z + dz)].solid && get(X + dx, h, Z + dz) !== b.WATER)) continue;
      set(X, h + 1, Z, 0); set(X, h, Z, b.WATER); set(X, h - 1, Z, b.MUD);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!roadCells.has(X + dx + (Z + dz) * WX) && G.hash2(X + dx, Z + dz, 97) < 0.6 && (get(X + dx, h, Z + dz) === b.GRASS || get(X + dx, h, Z + dz) === b.FOREST_FLOOR)) set(X + dx, h, Z + dz, b.MUD);
      puddles++;
    }
    // where trails meet, each 1-block rise between road cells becomes a stair (walkable without jumping)
    {
      const woodRoad = new Set([b.PATH, b.MUD, b.GRAVEL, b.OLD_PLANKS, b.FOREST_FLOOR, b.GRASS]), anyRoad = new Set([...woodRoad, b.COBBLE, b.MOSSY_COBBLE, b.STONEBRICK, b.MOSSY_BRICK, b.CONCRETE, b.CONCRETE_STAIN]);
      const upd = [];
      for (const k of roadCells.keys()) {
        const X = k % WX, Z = (k / WX) | 0, h = H[k], t = get(X, h, Z);
        if (!anyRoad.has(t) || get(X, h + 1, Z) !== 0 && G.BLOCKS[get(X, h + 1, Z)].solid) continue;
        if ([1, -1, WX, -WX].some(o => roadCells.has(k + o) && H[k + o] === h - 1 && G.BLOCKS[get((k + o) % WX, h - 1, ((k + o) / WX) | 0)].solid)) upd.push([X, h, Z, woodRoad.has(t) ? b.STAIRS_WOOD : b.STAIRS]);
      }
      for (const [X, h, Z, id] of upd) set(X, h, Z, id);
    }
    // keep every road and trail walkable: trim leaves / logs / plants hanging into the headroom
    for (const [k, h] of roadCells) {
      const X = k % WX, Z = (k / WX) | 0;
      for (let y = h + 1; y <= h + 3; y++) { const id = get(X, y, Z); if (id && (G.BLOCKS[id].leaf || (G.BLOCKS[id].render === 'cross' && id !== b.CANDLE && id !== b.TORCH && id !== b.PAPERS))) set(X, y, Z, 0); }
    }
    // broad area names (checked after the specific ones)
    area('Ngôi làng bị bóc lột', VC.x - 44, VC.z - 44, VC.x + 44, VC.z + 33);
    area('Bến cảng đổ bộ', 50, 157, 124, 208);
    area('Núi phía bắc', 40, 0, 200, 52);
    area('Khu rừng bí ẩn', 40, 116, 160, 178);
    R4.anchors.harbourLanding = { x: R4.spawn.x, y: R4.spawn.y, z: R4.spawn.z };
    return R4;
  };

  // ------------------------------------------------------------------ HUD area name
  G.re4AreaAt = function (p, world) {
    const I = G.RE4;
    for (const a of I.areas) if (p.x >= a.x0 && p.x <= a.x1 + 1 && p.z >= a.z0 && p.z <= a.z1 + 1 && p.y >= a.y0 && p.y <= a.y1) {
      if (a.name === 'Khu công nghiệp' && p.y < I.IY - 1) continue;
      return a.name;
    }
    const s = I.sAt ? I.sAt(Math.floor(p.x), Math.floor(p.z)) : 10;
    if (s < 0) return 'Biển';
    if (s < 6) return 'Bờ biển';
    if (world && world.skyAt(p.x, p.y + 1.5, p.z) < 6) return 'Dưới lòng đất';
    return 'Đồi hoang';
  };
  // music per area: tense outside, mysterious in the village, echoing in the factory & base
  G.re4MusicAt = function (a) {
    if (/Đấu trường|Căn cứ|Phòng|Giếng|Nhà máy|Dưới lòng đất/.test(a)) return 'cave';
    if (/Khu công nghiệp|Cổng bảo vệ|Bãi chứa/.test(a)) return 'cave';
    if (/làng|Nhà thờ|Quảng trường|giam giữ|Trang trại|Salaza/.test(a)) return 'temple';
    return 'tense';
  };

  // ------------------------------------------------------------------ static props & ambient effects (cheap)
  // Helicopter (static decoration on the helipad), chimney smoke puffs, dust motes indoors.
  G.RE4FX = class {
    constructor(game) {
      this.game = game; this.group = new THREE.Group(); this.group.visible = false; game.scene.add(this.group);
      this.heli = this.makeHeli(); this.group.add(this.heli);
      const I = G.RE4; this.heli.position.set(I.heli.x, I.heli.y, I.heli.z); this.heli.rotation.y = I.heli.yaw;
      // [C] the user's MH-60L (same model and scale as on the Part 2 map) replaces the block helicopter once its GLB has loaded.
      // this.heli stays the same Group, so the story code that shows/hides re4fx.heli keeps working.
      // Shared factory G.MH60 (src/vehicles_c.js): nose +z, so turn it half a turn to face -z like the block one; hub on the pad centre.
      if (G.MH60 && G.MH60.enabled) {
        G.MH60.load().then(() => {
          const holder = G.MH60.create(); holder.rotation.y = Math.PI + (this.MH60_YAW || 0);
          for (const ch of this.heli.children) ch.visible = false;
          this.heli.add(holder); this.mh60 = { holder, size: G.MH60.data.size };
        }, () => {});
      }
      // [C] helipad marking sized for the MH-60L: touchdown circle as wide as the pad (12 m, the 13.6 m rotor overhangs a little, like a real
      // pad), yellow ring, white H along the helicopter's axis, centred on the rotor hub. One textured quad just above the Unity pad mesh.
      {
        const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'), c = S / 2, m = S / 12; // m = px per metre
        x.fillStyle = 'rgba(92,94,92,0.92)'; x.beginPath(); x.arc(c, c, 6 * m - 2, 0, Math.PI * 2); x.fill();                      // dark touchdown disc
        for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},0.05)`; const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 5.9 * m; x.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, 3, 3); }
        x.strokeStyle = '#e8c21e'; x.lineWidth = 0.45 * m; x.beginPath(); x.arc(c, c, 5.35 * m, 0, Math.PI * 2); x.stroke();      // yellow ring
        x.fillStyle = '#f2f2ee'; const bw = 0.75 * m, hh = 5 * m, hw = 3.2 * m;                                                 // white H (5 m tall, 3.2 m wide)
        x.fillRect(c - hw / 2, c - hh / 2, bw, hh); x.fillRect(c + hw / 2 - bw, c - hh / 2, bw, hh); x.fillRect(c - hw / 2, c - bw / 2, hw, bw);
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), mat); pad.rotation.x = -Math.PI / 2; pad.name = 'MH60_padMarking';
        pad.position.set(I.heli.x, I.heli.y + 0.03, I.heli.z); pad.receiveShadow = true; pad.renderOrder = 1;
        this.group.add(pad); this.padMark = pad;
      }
      // smoke: one shared soft sprite texture, a fixed pool of sprites
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d');
      const gr = x.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(235,235,232,0.85)'); gr.addColorStop(0.5, 'rgba(210,210,206,0.35)'); gr.addColorStop(1, 'rgba(200,200,200,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      this.smokeTex = new THREE.CanvasTexture(cv); this.smokeTex.colorSpace = THREE.SRGBColorSpace;
      // all puffs are ONE point cloud (one draw call): per-puff size & alpha attributes, faded by distance like fog
      const N = this.N = 160;
      this.puffs = Array.from({ length: N }, () => ({ life: 0, max: 0, alive: false, x: 0, y: -999, z: 0, size: 1, vx: 0, vz: 0 }));
      const sg = new THREE.BufferGeometry();
      this.sPos = new Float32Array(N * 3); this.sSize = new Float32Array(N); this.sAlpha = new Float32Array(N);
      sg.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3)); sg.setAttribute('aSize', new THREE.BufferAttribute(this.sSize, 1)); sg.setAttribute('aAlpha', new THREE.BufferAttribute(this.sAlpha, 1));
      this.smokeMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { map: { value: this.smokeTex }, color: { value: new THREE.Color(0xa29f99) }, uScale: { value: 400 }, uFar: { value: 175 } },
        vertexShader: 'attribute float aSize; attribute float aAlpha; uniform float uScale; uniform float uFar; varying float vA;\n' +
          'void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;\n' +
          '  gl_PointSize = aSize * uScale / max(d, 0.5); vA = aAlpha * clamp(1.0 - (d - uFar * 0.5) / (uFar * 0.5), 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D map; uniform vec3 color; varying float vA;\n' +
          'void main(){ vec4 t = texture2D(map, gl_PointCoord); if (t.a * vA < 0.01) discard; gl_FragColor = vec4(color * (0.85 + 0.15 * t.r), t.a * vA); }'
      });
      this.smoke = new THREE.Points(sg, this.smokeMat); this.smoke.frustumCulled = false; this.smoke.renderOrder = 4; this.group.add(this.smoke);
      this.emitT = I.smoke.map(() => Math.random());
      // dust motes (only visible indoors / underground)
      const n = 160, pos = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = (Math.random() - 0.5) * 16;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe8dcc0, size: 0.05, transparent: true, opacity: 0, depthWrite: false }));
      this.group.add(this.dust); this.dustK = 0;
    }
    show(v) { this.group.visible = v; }
    makeHeli() {
      const g = new THREE.Group(), M = c => new THREE.MeshLambertMaterial({ color: c });
      const olive = M('#4f5a3f'), dark = M('#2c3128'), glass = new THREE.MeshLambertMaterial({ color: '#1e2a30', transparent: true, opacity: 0.75 }), grey = M('#6d7066'), star = M('#d8d8d0');
      const box = (w, h, d, m, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; if (ry) o.rotation.y = ry; if (rz) o.rotation.z = rz; g.add(o); return o; };
      // fuselage (nose toward -z)
      box(2.3, 1.9, 4.6, olive, 0, 1.75, 0.3); box(2.0, 1.4, 1.4, olive, 0, 1.6, -2.5); box(1.9, 0.9, 0.9, glass, 0, 2.0, -2.95, -0.5);
      box(0.05, 0.85, 1.5, glass, 1.16, 2.1, -1.6); box(0.05, 0.85, 1.5, glass, -1.16, 2.1, -1.6);
      box(0.05, 1.3, 1.6, dark, 1.16, 1.5, 0.7); box(0.05, 1.3, 1.6, dark, -1.16, 1.5, 0.7); // open cargo doors
      box(1.6, 0.6, 2.4, olive, 0, 2.95, 0.2); box(0.5, 0.5, 0.5, dark, 0, 3.35, 0.0);  // engine housing + rotor hub
      box(0.7, 0.7, 5.2, olive, 0, 2.3, 4.9); box(0.12, 1.6, 0.9, olive, 0, 3.0, 7.3); box(1.6, 0.1, 0.5, olive, 0, 2.4, 6.9); // tail boom, fin, stabiliser
      box(0.06, 1.3, 0.14, dark, 0.2, 3.0, 7.45); box(0.06, 0.14, 1.3, dark, 0.2, 3.0, 7.45);                               // tail rotor
      for (const a of [0.35, 0.35 + Math.PI / 2]) { box(11.5, 0.06, 0.32, dark, 0, 3.65, 0, 0, a, 0); }                     // main rotor (still)
      for (const sx of [-1, 1]) { box(0.14, 0.14, 4.6, grey, sx * 1.15, 0.12, 0.1); box(0.1, 0.7, 0.1, grey, sx * 1.0, 0.45, -1.2); box(0.1, 0.7, 0.1, grey, sx * 1.0, 0.45, 1.4); }
      box(0.06, 0.5, 0.5, star, 1.17, 1.8, -0.4); box(0.06, 0.5, 0.5, star, -1.17, 1.8, -0.4); // white star marks
      // merge all parts that share a material into one mesh (≈25 draw calls → 5)
      const buckets = new Map();
      for (const m of g.children) { m.updateMatrix(); const geo = m.geometry.clone().applyMatrix4(m.matrix).toNonIndexed(); if (!buckets.has(m.material)) buckets.set(m.material, []); buckets.get(m.material).push(geo); m.geometry.dispose(); }
      const out = new THREE.Group();
      for (const [mat, geos] of buckets) {
        let n = 0; for (const q of geos) n += q.attributes.position.count;
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
        for (const q of geos) { pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3); o += q.attributes.position.count; q.dispose(); }
        const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); mg.computeBoundingSphere();
        out.add(new THREE.Mesh(mg, mat));
      }
      return out;
    }
    update(dt, cam) {
      if (!this.group.visible) return;
      const I = G.RE4, W = this.game.world;
      // emit from smoke sources near the camera
      I.smoke.forEach((s, i) => {
        if ((s.x - cam.x) ** 2 + (s.z - cam.z) ** 2 > 140 * 140) return;
        this.emitT[i] -= dt * s.rate;
        if (this.emitT[i] > 0) return;
        this.emitT[i] = 0.6 + Math.random() * 0.6;
        const p = this.puffs.find(q => !q.alive); if (!p) return;
        Object.assign(p, { alive: true, life: 0, max: 5 + Math.random() * 3, size: s.size, x: s.x + (Math.random() - 0.5) * 0.4, y: s.y, z: s.z + (Math.random() - 0.5) * 0.4, vx: 0.55 + Math.random() * 0.3, vz: 0.22 + Math.random() * 0.1 });
      });
      const P = this.sPos, S = this.sSize, A = this.sAlpha;
      this.puffs.forEach((p, i) => {
        if (p.alive) { p.life += dt; if (p.life > p.max) p.alive = false; }
        if (!p.alive) { S[i] = 0; A[i] = 0; P[i * 3 + 1] = -999; return; }
        const t = p.life / p.max;
        p.x += p.vx * dt * (0.4 + t); p.z += p.vz * dt * (0.4 + t); p.y += (1.15 - t * 0.55) * dt;
        P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
        S[i] = p.size * (1.0 + t * 4.2); A[i] = 0.5 * Math.min(1, p.life * 1.5) * (1 - t) * (1 - t * 0.5);
      });
      const gg = this.smoke.geometry; gg.attributes.position.needsUpdate = true; gg.attributes.aSize.needsUpdate = true; gg.attributes.aAlpha.needsUpdate = true;
      // point size in pixels per world unit at distance 1 (matches the perspective projection)
      const r = this.game.renderer, cam3 = this.game.camera;
      this.smokeMat.uniforms.uScale.value = r.domElement.height / (2 * Math.tan(cam3.fov * Math.PI / 360));
      this.smokeMat.uniforms.uFar.value = this.game.scene.fog ? this.game.scene.fog.far : 175;
      // ambience with the project's own CC0 clips: distant metal clanks inside the factory and the base
      this.ambT = (this.ambT == null ? 4 : this.ambT) - dt;
      if (this.ambT <= 0) {
        this.ambT = 5 + Math.random() * 8;
        const a = G.re4AreaAt(this.game.player.pos, W), A = this.game.audio;
        if (/Nhà máy|Căn cứ|Đấu trường|Phòng|Giếng thang/.test(a) && A && A.ctx) A._play(Math.random() < 0.5 ? 'hitArmor' : 'block', { vol: 0.12 + Math.random() * 0.08 });
      }
      // dust: shown when the camera is under a roof / underground
      const sky = W.skyAt(cam.x, cam.y, cam.z), want = sky < 11 ? 1 : 0;
      this.dustK += (want - this.dustK) * Math.min(1, dt * 1.5);
      this.dust.material.opacity = 0.55 * this.dustK; this.dust.visible = this.dustK > 0.02;
      if (this.dust.visible) {
        this.dust.position.set(Math.floor(cam.x / 16) * 16, Math.floor(cam.y / 16) * 16, Math.floor(cam.z / 16) * 16);
        const p = this.dust.geometry.attributes.position, tt = this.game.time;
        for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * 0.05 * (0.5 + (i % 5) * 0.2); if (y > 8) y = -8; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(tt * 0.3 + i) * dt * 0.03); }
        p.needsUpdate = true;
      }
    }
  };
})();
