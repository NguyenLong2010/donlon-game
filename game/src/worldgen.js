// worldgen.js — deterministic finite world: 6 regions joined by story gates
'use strict';
(function () {
  const GY = 12; // grass level; players stand at y = 13
  const B = () => G.B;

  // ---------------------------------------------------------------- layout (shared with story)
  const L = {
    GY,
    regions: {
      village: { x0: 0, z0: 0, x1: 63, z1: 63, name: 'Làng Khởi Đầu' },
      tribe: { x0: 64, z0: 0, x1: 127, z1: 63, name: 'Rừng & Bộ Lạc Bí Ẩn' },
      parkour: { x0: 64, z0: 64, x1: 127, z1: 127, name: 'Hẻm Vực Parkour' },
      arena: { x0: 0, z0: 64, x1: 63, z1: 127, name: 'Đấu Trường & Đền Câu Đố' },
      farm: { x0: 0, z0: 128, x1: 63, z1: 191, name: 'Bộ Lạc Hạnh và Phúc' },
      peaks: { x0: 64, z0: 128, x1: 127, z1: 191, name: 'Núi Cao' }
    },
    gates: {
      forest: { flag: 'gateForest', box: [64, 13, 31, 64, 16, 33] },
      prison: { flag: 'prisonOpen', box: [107, 13, 58, 109, 16, 58] },
      parkour: { flag: 'parkourDone', box: [64, 13, 119, 64, 16, 121] },
      puzzle: { flag: 'puzzleDone', box: [44, 13, 115, 44, 15, 117] },
      mine: { flag: 'mineOpen', box: [8, 13, 112, 10, 15, 112] },
      farm: { flag: 'farmOpen', box: [23, 13, 128, 25, 16, 128] }
    },
    spawn: { x: 32.5, y: 13, z: 30.5 },
    village: {
      roofSlots: [[16, 16, 16], [18, 16, 16], [16, 16, 18], [18, 16, 18]],
      gateZone: [50, 12, 28, 58, 18, 36]
    },
    tribe: {
      captureZone: [73, 10, 5, 79, 24, 58],
      cell: { x: 108.5, y: 13, z: 54.5 },
      cellLon: { x: 106.5, y: 13, z: 55.5 },
      nhonOutside: { x: 107.5, y: 13, z: 47.9 },
      chonOutside: { x: 110.5, y: 13, z: 47.9 },
      clearing: { x: 82.5, y: 13, z: 32.5 }
    },
    parkour: {
      start: { x: 108.5, y: 13, z: 71.5 },
      checkpoints: [
        { id: 1, pos: { x: 108.5, y: 15, z: 90.5 }, zone: [106, 15, 89, 110, 18, 91] },
        { id: 2, pos: { x: 84.5, y: 18, z: 98.5 }, zone: [82, 18, 97, 86, 21, 99] },
        { id: 3, pos: { x: 84.5, y: 21, z: 112.5 }, zone: [82, 21, 111, 86, 24, 114] }
      ],
      finishZone: [69, 13, 119, 72, 17, 121],
      killY: 9
    },
    arena: {
      center: { x: 24.5, y: 13, z: 92.5 }, radius: 11.5,
      entryZone: [36, 12, 89, 44, 18, 96],
      hall: [44, 12, 110, 57, 20, 122],
      nhonHall: { x: 49.5, y: 13, z: 113.5 },
      chonHall: { x: 52.5, y: 13, z: 113.5 },
      lonHall: { x: 54.5, y: 13, z: 118.5 },
      lectern: { x: 50.5, y: 13, z: 116.5 },
      mineHutDoor: { x: 9.5, y: 13, z: 110.5 },
      mineEntryZone: [4, 3, 99, 12, 9, 108],
      goldZone: [22, 2, 104, 38, 10, 120],
      mineZone: [3, 1, 92, 42, 10, 123]
    },
    farm: {
      entryZone: [18, 12, 133, 30, 20, 140],
      plot: [[27, 150], [28, 150], [29, 150], [27, 151], [28, 151], [29, 151]],
      hanh: { x: 21.5, y: 13, z: 148.5 },
      phuc: { x: 33.5, y: 13, z: 148.5 },
      warehouse: { x: 28.5, y: 13, z: 166.5 },
      fieldBox: [40, 12, 150, 55, 14, 175]
    },
    ores: [],
    villageTrees: []
  };
  G.LAYOUT = L;

  G.regionAt = function (x, z) {
    for (const k in L.regions) { const r = L.regions[k]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return k; }
    return null;
  };
  G.inBox = function (p, b) { return p.x >= b[0] && p.x <= b[3] + 1 && p.y >= b[1] && p.y <= b[4] + 1 && p.z >= b[2] && p.z <= b[5] + 1; };

  G.generateWorld = function (W) {
    const b = G.B, R = G.rng(20261119);
    const set = (x, y, z, id) => W.rawSet(x, y, z, id);
    const get = (x, y, z) => W.get(x, y, z);
    function fill(x0, y0, z0, x1, y1, z1, id) {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, z, id);
    }
    const flat = []; // rects kept flat (x0,z0,x1,z1)
    const isFlat = (x, z) => flat.some(r => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]);

    // --- flat areas (structures)
    flat.push([5, 5, 58, 58]); // whole village flat
    flat.push([92, 5, 122, 58]); // tribe camp
    flat.push([5, 69, 58, 122]); // arena region
    flat.push([5, 133, 58, 186]); // farm

    // --- base terrain
    for (let z = 0; z < W.WZ; z++) for (let x = 0; x < W.WX; x++) {
      const reg = G.regionAt(x, z), r = L.regions[reg];
      const lx = x - r.x0, lz = z - r.z0;
      const d = Math.min(lx, 63 - lx, lz, 63 - lz);
      set(x, 0, z, b.BEDROCK);
      if (reg === 'peaks' || d < 5) {
        // terraced mountains: low at the region side, tall at the border line
        const n = G.fbm2(x * 0.09, z * 0.09, 3, 3);
        const mh = reg === 'peaks' ? 30 + Math.floor(G.fbm2(x * 0.08, z * 0.08, 7, 3) * 14)
          : Math.min(45, GY + 8 + (4 - d) * 5 + Math.floor(n * 7));
        for (let y = 1; y <= mh; y++) set(x, y, z, b.MOUNTAIN);
        if (mh < 41) { set(x, mh, z, b.GRASS); set(x, mh - 1, z, b.DIRT); }
        continue;
      }
      if (reg === 'parkour') { set(x, 1, z, b.LAVA); set(x, 2, z, b.LAVA); continue; }
      let h = GY;
      if (!isFlat(x, z)) { const n = G.fbm2(x * 0.07, z * 0.07, 11, 3); h += n > 0.62 ? 1 : 0; h += n > 0.74 ? 1 : 0; }
      for (let y = 1; y <= h; y++) set(x, y, z, y === h ? b.GRASS : y >= h - 3 ? b.DIRT : b.STONE);
    }

    // --- helpers
    L.zones = [];
    // protected zone (story mode): no digging or building inside
    function zone(name, x0, y0, z0, x1, y1, z1) { L.zones.push({ name, b: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)] }); }
    G._zone = zone;
    function tunnel(x0, z0, x1, z1) {
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        set(x, GY, z, b.PATH);
        for (let y = GY + 1; y <= GY + 4; y++) set(x, y, z, 0);
      }
    }
    function tree(x, y, z, h) {
      h = h || 4 + Math.floor(R() * 2);
      for (let k = 0; k < h; k++) set(x, y + k, z, b.LOG);
      for (let dy = h - 2; dy <= h + 1; dy++) {
        const r = dy >= h ? 1 : 2;
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && (dy > h - 2 || R() < 0.5)) continue;
          if (get(x + dx, y + dy, z + dz) === 0) set(x + dx, y + dy, z + dz, b.LEAVES);
        }
      }
    }
    function house(x0, z0, x1, z1, o) {
      o = o || {};
      const wall = o.wall || b.PLANKS, corner = o.corner || b.LOG, roof = o.roof || b.DARK_PLANKS, floor = o.floor || b.PLANKS;
      const top = GY + (o.h || 3);
      zone(o.name || 'Nhà của dân làng', x0 - 1, GY, z0 - 1, x1 + 1, top + 9, z1 + 1);
      fill(x0, GY, z0, x1, GY, z1, floor);
      for (let y = GY + 1; y <= top; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const edgeX = x === x0 || x === x1, edgeZ = z === z0 || z === z1;
        if (!(edgeX || edgeZ)) { set(x, y, z, 0); continue; }
        set(x, y, z, edgeX && edgeZ ? corner : wall);
      }
      // windows
      const midX = (x0 + x1) >> 1, midZ = (z0 + z1) >> 1;
      if (!o.noWindows) { set(x0, GY + 2, midZ, b.GLASS); set(x1, GY + 2, midZ, b.GLASS); set(midX - 1, GY + 2, z0, b.GLASS); set(midX + 1, GY + 2, z1, b.GLASS); }
      // door
      const door = o.door || 'z1';
      const dx = door === 'x0' ? x0 : door === 'x1' ? x1 : midX, dz = door === 'z0' ? z0 : door === 'z1' ? z1 : midZ;
      set(dx, GY + 1, dz, 0); set(dx, GY + 2, dz, 0);
      // roof
      if (o.flatRoof) { fill(x0, top + 1, z0, x1, top + 1, z1, roof); }
      else {
        let k = 0;
        while (x0 - 1 + k <= x1 + 1 - k && z0 - 1 + k <= z1 + 1 - k) {
          fill(x0 - 1 + k, top + 1 + k, z0 - 1 + k, x1 + 1 - k, top + 1 + k, z1 + 1 - k, roof);
          if (k > 0) fill(x0 + k, top + k, z0 + k, x1 - k, top + k, z1 - k, 0);
          k++;
        }
      }
      // interior torch
      set(x0 + 1, GY + 1, z0 + 1, b.TORCH);
    }
    function lamppost(x, z, h) { zone('Cột đèn', x, GY + 1, z, x, GY + (h || 3) + 1, z); for (let y = GY + 1; y <= GY + (h || 3); y++) set(x, y, z, b.LOG); set(x, GY + (h || 3) + 1, z, b.LANTERN); }
    function scatterTrees(x0, z0, x1, z1, count, avoid, list) {
      let tries = 0, placed = 0;
      while (placed < count && tries++ < count * 30) {
        const x = x0 + Math.floor(R() * (x1 - x0 + 1)), z = z0 + Math.floor(R() * (z1 - z0 + 1));
        if (avoid && avoid(x, z)) continue;
        const gy = W.groundY(x, z, 40);
        if (get(x, gy - 1, z) !== b.GRASS) continue;
        let ok = true;
        for (let dz = -3; dz <= 3 && ok; dz++) for (let dx = -3; dx <= 3; dx++) if (get(x + dx, gy, z + dz) === b.LOG) { ok = false; break; }
        if (!ok) continue;
        tree(x, gy, z); placed++;
        if (list) list.push([x, gy, z]);
      }
    }
    function plants(x0, z0, x1, z1, density, avoid) {
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        if (avoid && avoid(x, z)) continue;
        const gy = W.groundY(x, z, 30);
        if (get(x, gy - 1, z) !== b.GRASS || get(x, gy, z) !== 0) continue;
        const r = R();
        if (r < density) set(x, gy, z, b.TALLGRASS);
        else if (r < density * 1.18) set(x, gy, z, R() < 0.5 ? b.FLOWER_RED : b.FLOWER_YELLOW);
      }
    }
    const inRect = (x, z, r) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];

    // ================================================================ VILLAGE (0,0)
    // paths
    for (let i = 6; i <= 58; i++) { set(32, GY, i, b.PATH); set(33, GY, i, b.PATH); set(i, GY, 32, b.PATH); set(i, GY, 31, b.PATH); }
    house(14, 14, 20, 20, { flatRoof: true, door: 'z1' });
    for (const s of L.village.roofSlots) set(s[0], s[1], s[2], 0); // broken roof
    set(21, GY + 1, 18, b.HAY); set(21, GY + 1, 19, b.HAY); // hay bales beside the quest house
    house(40, 12, 46, 18, { door: 'z1', roof: b.BRICK });
    house(12, 40, 18, 46, { door: 'x1', wall: b.COBBLE, corner: b.LOG });
    house(40, 52, 45, 57, { door: 'z0', roof: b.WOOL_RED });
    zone('Ruộng lúa của làng', 37, GY - 1, 37, 53, GY + 3, 51);
    zone('Chuồng thú', 22, GY - 1, 44, 30, GY + 3, 54);
    zone('Giếng làng', 25, GY - 1, 25, 29, GY + 5, 29);
    zone('Cổng làng', 55, GY, 29, 55, GY + 6, 34);
    // field
    for (let z = 38; z <= 50; z++) for (let x = 38; x <= 52; x++) {
      if (x === 45) { set(x, GY, z, b.WATER); continue; }
      set(x, GY, z, b.FARMLAND_WET); set(x, GY + 1, z, (x + z) % 5 === 0 ? b.CROP2 : b.CROP3);
    }
    for (let x = 37; x <= 53; x++) { set(x, GY + 1, 37, b.FENCE); set(x, GY + 1, 51, b.FENCE); }
    for (let z = 37; z <= 51; z++) { set(37, GY + 1, z, b.FENCE); set(53, GY + 1, z, b.FENCE); }
    set(37, GY + 1, 44, 0);
    // animal pen
    for (let x = 22; x <= 30; x++) { set(x, GY + 1, 44, b.FENCE); set(x, GY + 1, 54, b.FENCE); }
    for (let z = 44; z <= 54; z++) { set(22, GY + 1, z, b.FENCE); set(30, GY + 1, z, b.FENCE); }
    set(26, GY + 1, 44, 0);
    fill(23, GY + 1, 52, 24, GY + 1, 53, b.HAY);
    // well
    fill(26, GY, 26, 28, GY + 1, 28, b.COBBLE); set(27, GY, 27, b.WATER); set(27, GY + 1, 27, b.WATER);
    for (const [x, z] of [[26, 26], [28, 26], [26, 28], [28, 28]]) { set(x, GY + 2, z, b.FENCE); set(x, GY + 3, z, b.FENCE); }
    fill(26, GY + 4, 26, 28, GY + 4, 28, b.DARK_PLANKS);
    // village gate arch (east)
    for (let y = GY + 1; y <= GY + 5; y++) { set(55, y, 29, b.LOG); set(55, y, 34, b.LOG); }
    fill(55, GY + 5, 29, 55, GY + 5, 34, b.PLANKS);
    lamppost(29, 29); lamppost(36, 35); lamppost(50, 30); lamppost(36, 22); lamppost(22, 35);
    const villageAvoid = (x, z) => inRect(x, z, [11, 11, 23, 24]) || inRect(x, z, [37, 9, 49, 21]) || inRect(x, z, [9, 37, 21, 49]) || inRect(x, z, [36, 36, 54, 52]) || inRect(x, z, [20, 42, 32, 56]) || inRect(x, z, [24, 24, 30, 30]) || inRect(x, z, [29, 5, 36, 58]) || inRect(x, z, [5, 28, 58, 35]) || inRect(x, z, [38, 50, 47, 59]);
    // guaranteed trees near the quest house
    for (const [x, z] of [[8, 22], [9, 9], [24, 8], [27, 14]]) { tree(x, GY + 1, z, 5); L.villageTrees.push([x, GY + 1, z]); }
    scatterTrees(6, 6, 57, 57, 22, villageAvoid, L.villageTrees);
    plants(6, 6, 57, 57, 0.06, villageAvoid);

    // tunnel village -> tribe
    tunnel(56, 31, 71, 33);

    // ================================================================ TRIBE (1,0)
    // forest
    const forestAvoid = (x, z) => (z >= 29 && z <= 35) || (x >= 72 && x <= 80 && z >= 27 && z <= 37) || x > 91;
    scatterTrees(69, 6, 91, 57, 70, forestAvoid);
    plants(69, 6, 91, 57, 0.1, forestAvoid);
    for (let x = 69; x <= 100; x++) { const gy = W.groundY(x, 32, 30) - 1; for (const z of [31, 32, 33]) if (get(x, gy, z) === b.GRASS) set(x, gy, z, b.PATH); }
    // clearing
    for (let z = 27; z <= 37; z++) for (let x = 78; x <= 86; x++) { for (let y = GY + 1; y < 28; y++) if (get(x, y, z) === b.LOG || get(x, y, z) === b.LEAVES) set(x, y, z, 0); }
    // camp huts
    function hut(cx, cz, wallId, roofId) {
      zone('Lều của bộ lạc', cx - 4, GY, cz - 4, cx + 4, GY + 9, cz + 4);
      for (let y = GY + 1; y <= GY + 3; y++) for (let z = cz - 3; z <= cz + 3; z++) for (let x = cx - 3; x <= cx + 3; x++) {
        const dd = Math.max(Math.abs(x - cx), Math.abs(z - cz)); if (dd === 3 && !(Math.abs(x - cx) === 3 && Math.abs(z - cz) === 3)) set(x, y, z, wallId); else if (dd < 3) set(x, y, z, 0);
      }
      for (let k = 0; k < 4; k++) fill(cx - 3 + k, GY + 4 + k, cz - 3 + k, cx + 3 - k, GY + 4 + k, cz + 3 - k, roofId);
      for (let k = 1; k < 4; k++) fill(cx - 3 + k, GY + 3 + k, cz - 3 + k, cx + 3 - k, GY + 3 + k, cz + 3 - k, 0);
      set(cx, GY + 1, cz + 3, 0); set(cx, GY + 2, cz + 3, 0);
      set(cx - 2, GY + 1, cz - 2, b.TORCH);
    }
    hut(100, 14, b.TERRACOTTA, b.WOOL_YELLOW); hut(116, 14, b.TERRACOTTA, b.WOOL_RED); hut(100, 26, b.DARK_PLANKS, b.HAY); hut(117, 30, b.TERRACOTTA, b.WOOL_BLUE);
    zone('Lửa trại bộ lạc', 106, GY, 28, 110, GY + 3, 32);
    zone('Nhà tù bộ lạc', 101, GY - 1, 45, 115, GY + 8, 59);
    // totems
    for (const [x, z] of [[96, 36], [120, 40], [108, 8], [104, 38]]) {
      zone('Cột vật tổ', x, GY + 1, z, x, GY + 5, z); set(x, GY + 1, z, b.WOOL_RED); set(x, GY + 2, z, b.WOOL_YELLOW); set(x, GY + 3, z, b.WOOL_BLUE); set(x, GY + 4, z, b.TERRACOTTA); set(x, GY + 5, z, b.LANTERN); }
    // campfire
    for (const [x, z] of [[107, 30], [109, 30], [108, 29], [108, 31]]) set(x, GY + 1, z, b.COBBLE);
    set(108, GY + 1, 30, b.LANTERN);
    plants(92, 5, 122, 44, 0.05, (x, z) => z > 42);
    // prison
    fill(102, GY, 46, 114, GY, 58, b.STONEBRICK);
    for (let y = GY + 1; y <= GY + 5; y++) for (let z = 49; z <= 58; z++) for (let x = 103; x <= 113; x++) {
      const edge = x === 103 || x === 113 || z === 49 || z === 58;
      set(x, y, z, edge ? b.STONEBRICK : 0);
    }
    fill(103, GY + 6, 49, 113, GY + 6, 58, b.STONEBRICK);
    fill(104, GY + 1, 49, 112, GY + 4, 49, b.GATE); // bars facing the camp
    fill(110, GY + 1, 55, 111, GY + 1, 57, b.HAY);
    set(104, GY + 1, 50, b.TORCH); set(112, GY + 1, 50, b.TORCH);
    fill(103, GY + 1, 46, 113, GY + 1, 46, 0);
    lamppost(102, 45); lamppost(114, 45);
    // tunnel prison -> parkour
    tunnel(107, 58, 109, 72);

    // ================================================================ PARKOUR (1,1)
    const P = b.STONEBRICK;
    fill(104, GY, 69, 112, GY, 73, P); // start
    fill(107, GY, 76, 108, GY, 77, b.COBBLE);
    // rule: rising jumps have 1-block gaps; flat jumps up to 2; only the "big gap" needs sprinting
    set(108, GY + 1, 79, b.COBBLE); set(108, GY + 1, 82, b.COBBLE); fill(107, GY + 2, 84, 108, GY + 2, 84, b.COBBLE); set(108, GY + 2, 87, b.COBBLE);
    fill(106, 14, 89, 110, 14, 91, P); set(108, 14, 90, b.CHECKPOINT);
    for (let x = 94; x <= 105; x++) if (x !== 101 && x !== 97) set(x, 14, 90, b.GRAVEL);
    fill(91, 15, 90, 92, 15, 90, b.COBBLE); fill(88, 16, 91, 89, 16, 92, b.COBBLE); fill(86, 16, 93, 87, 16, 94, b.COBBLE); fill(85, 17, 95, 86, 17, 95, b.COBBLE);
    fill(82, 17, 97, 86, 17, 99, P); set(84, 17, 98, b.CHECKPOINT);
    set(84, 17, 101, b.BOUNCE);
    fill(83, 20, 103, 85, 20, 107, P);
    fill(82, 20, 111, 86, 20, 114, P); set(84, 20, 112, b.CHECKPOINT); // big gap: z 108..110 (sprint!)
    fill(80, 19, 112, 80, 19, 113, b.COBBLE); fill(77, 18, 113, 78, 18, 114, b.COBBLE); fill(74, 17, 115, 75, 17, 116, b.COBBLE);
    fill(69, GY, 118, 73, GY, 122, P);
    for (let y = GY + 1; y <= GY + 4; y++) { set(71, y, 118, b.FINISH); set(71, y, 122, b.FINISH); }
    fill(71, GY + 5, 118, 71, GY + 5, 122, b.FINISH);
    // lanterns floating as guidance
    set(110, 15, 89, b.LANTERN); set(82, 18, 97, b.LANTERN); set(86, 21, 114, b.LANTERN); set(112, GY + 1, 69, b.LANTERN);
    tunnel(57, 119, 68, 121);

    // ================================================================ ARENA REGION (0,1)
    const AC = L.arena.center, ax = 24, az = 92;
    for (let z = az - 19; z <= az + 19; z++) for (let x = ax - 19; x <= ax + 19; x++) {
      const r = Math.hypot(x - ax, z - az);
      if (r <= 12.5) { set(x, GY, z, (Math.floor(r) % 4 === 0) ? b.STONEBRICK : b.SAND); }
      else if (r <= 13.4) { set(x, GY, z, b.STONEBRICK); if (!(x >= 36 && z >= 90 && z <= 94)) set(x, GY + 1, z, b.FENCE); }
      else if (r <= 18.6) {
        if (x >= 35 && z >= 90 && z <= 94) { set(x, GY, z, b.PATH); continue; } // entrance
        const step = Math.min(5, Math.floor(r - 13.4) + 1);
        for (let y = GY; y < GY + step; y++) set(x, y, z, b.STONEBRICK);
        set(x, GY + step, z, (Math.floor(Math.atan2(z - az, x - ax) * 6) % 2) ? b.WOOL_RED : b.WOOL_WHITE);
      }
    }
    for (let a = 0; a < 8; a++) { const ang = a / 8 * Math.PI * 2 + 0.2; const x = Math.round(ax + Math.cos(ang) * 13.9), z = Math.round(az + Math.sin(ang) * 13.9); if (x >= 35 && z >= 89 && z <= 95) continue; for (let y = GY + 1; y <= GY + 4; y++) set(x, y, z, b.FENCE); set(x, GY + 5, z, b.LANTERN); }
    // path hall -> arena
    for (let z = 92; z <= 117; z++) { set(43, GY, z, b.PATH); if (z < 110) set(44, GY, z, b.PATH); }
    for (let x = 35; x <= 43; x++) for (let z = 91; z <= 93; z++) set(x, GY, z, b.PATH);
    zone('Đấu trường', ax - 19, GY - 1, az - 19, ax + 19, GY + 8, az + 19);
    zone('Đền Câu Đố', 44, GY - 1, 110, 57, GY + 8, 122);
    zone('Chòi đá', 3, GY - 3, 105, 15, GY + 5, 121);
    // puzzle hall
    fill(44, GY, 110, 57, GY, 122, b.STONEBRICK);
    for (let y = GY + 1; y <= GY + 6; y++) for (let z = 110; z <= 122; z++) for (let x = 44; x <= 57; x++) {
      const edge = x === 44 || x === 57 || z === 110 || z === 122;
      set(x, y, z, edge ? b.STONEBRICK : 0);
    }
    fill(44, GY + 7, 110, 57, GY + 7, 122, b.STONEBRICK);
    for (const [x, z] of [[48, 113], [53, 113], [48, 119], [53, 119]]) set(x, GY + 7, z, b.GLASS);
    for (let x = 46; x <= 55; x++) { set(x, GY + 1, 111, b.BOOKSHELF); set(x, GY + 2, 111, b.BOOKSHELF); }
    set(50, GY + 1, 116, b.BOOKSHELF);
    set(45, GY + 1, 111, b.LANTERN); set(56, GY + 1, 111, b.LANTERN); set(45, GY + 1, 121, b.LANTERN); set(56, GY + 1, 121, b.LANTERN);
    for (let z = 115; z <= 117; z++) for (let y = GY + 1; y <= GY + 3; y++) set(44, y, z, 0); // west door (gated)
    for (let z = 119; z <= 121; z++) for (let y = GY + 1; y <= GY + 4; y++) set(57, y, z, 0); // east entrance from tunnel
    // mine hut
    // Hut: door (gated) on the north wall, walkway along the front, stairs along the back wall
    // descending west (x 13 -> 5), then an underground corridor north into the caverns.
    fill(4, GY, 112, 14, GY, 118, b.COBBLE);
    for (let y = GY + 1; y <= GY + 3; y++) for (let z = 112; z <= 118; z++) for (let x = 4; x <= 14; x++) {
      const edge = x === 4 || x === 14 || z === 112 || z === 118; set(x, y, z, edge ? b.COBBLE : 0);
    }
    fill(3, GY + 4, 111, 15, GY + 4, 119, b.DARK_PLANKS);
    for (let x = 8; x <= 10; x++) for (let y = GY + 1; y <= GY + 3; y++) set(x, y, 112, 0);
    set(5, GY + 1, 113, b.LANTERN); set(13, GY + 1, 113, b.LANTERN);
    for (let k = 0; k <= 8; k++) {
      const xc = 13 - k, yt = GY - 1 - k;
      for (let z = 116; z <= 117; z++) { set(xc, yt, z, b.COBBLE); for (let y = yt + 1; y <= Math.min(yt + 4, GY + 3); y++) set(xc, y, z, 0); }
    }
    // railing so nobody falls in from the walkway by accident (open at the top step x=13)
    for (let x = 5; x <= 12; x++) set(x, GY + 1, 115, b.FENCE);
    // corridor: from stair bottom (x5..6, z116..117, floor y3) north to the first cavern
    for (let z = 101; z <= 115; z++) for (let x = 5; x <= 6; x++) { set(x, 3, z, b.STONE); for (let y = 4; y <= 6; y++) set(x, y, z, 0); }
    for (let z = 104; z <= 116; z += 4) set(5, 4, z, b.TORCH);
    // mine caverns
    const carveEll = (cx, cy, cz, rx, ry, rz) => {
      for (let y = Math.max(1, cy - ry); y <= cy + ry; y++) for (let z = cz - rz; z <= cz + rz; z++) for (let x = cx - rx; x <= cx + rx; x++) {
        const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2;
        if (d <= 1 && y <= 9 && y >= 2) set(x, y, z, 0);
      }
    };
    carveEll(9, 5, 102, 4, 3, 5);
    carveEll(17, 5, 104, 6, 3, 3);
    carveEll(27, 5, 110, 7, 4, 6);
    carveEll(35, 5, 101, 4, 3, 5);
    carveEll(20, 5, 117, 5, 3, 4);
    // flatten floors
    for (let z = 95; z <= 122; z++) for (let x = 4; x <= 41; x++) { if (get(x, 3, z) === 0 && get(x, 4, z) === 0) set(x, 3, z, b.STONE); if (get(x, 2, z) === 0) set(x, 2, z, b.STONE); }
    // gold ores on cavern walls in the deep chamber area
    const oreCandidates = [];
    for (let y = 3; y <= 8; y++) for (let z = 96; z <= 121; z++) for (let x = 14; x <= 40; x++) {
      if (get(x, y, z) !== b.STONE) continue;
      const adjAir = get(x + 1, y, z) === 0 || get(x - 1, y, z) === 0 || get(x, y, z + 1) === 0 || get(x, y, z - 1) === 0 || get(x, y + 1, z) === 0 || get(x, y - 1, z) === 0;
      if (adjAir) oreCandidates.push([x, y, z]);
    }
    const ores = [];
    const OR = G.rng(777);
    for (const c of oreCandidates) if (OR() < 0.08 && ores.length < 22) { if (!ores.some(o => Math.abs(o[0] - c[0]) + Math.abs(o[1] - c[1]) + Math.abs(o[2] - c[2]) < 3)) ores.push(c); }
    for (const o of ores) set(o[0], o[1], o[2], b.GOLD_ORE);
    L.ores = ores;
    // mine torches
    for (const [x, z] of [[9, 101], [12, 104], [18, 104], [22, 106], [33, 101], [20, 117], [27, 104]]) { const y = W.groundY(x, z, 9); if (y >= 3 && y <= 8 && get(x, y, z) === 0) set(x, y, z, b.TORCH); }
    set(27, 3, 110, b.LANTERN);
    // decor around arena region
    const arenaAvoid = (x, z) => Math.hypot(x - ax, z - az) < 21 || inRect(x, z, [40, 88, 58, 123]) || inRect(x, z, [1, 107, 17, 123]) || inRect(x, z, [21, 118, 27, 127]);
    scatterTrees(6, 70, 57, 121, 14, arenaAvoid);
    plants(6, 70, 57, 121, 0.05, arenaAvoid);
    lamppost(42, 104); lamppost(42, 114); lamppost(16, 109);
    // path arena -> farm tunnel
    for (let z = 111; z <= 127; z++) for (let x = 23; x <= 25; x++) set(x, GY, z, b.PATH);
    tunnel(23, 120, 25, 136);

    // ================================================================ FARM (0,2)
    for (let z = 133; z <= 180; z++) { set(24, GY, z, b.PATH); set(25, GY, z, b.PATH); }
    for (let x = 8; x <= 50; x++) { set(x, GY, 156, b.PATH); set(x, GY, 157, b.PATH); }
    house(10, 140, 17, 147, { door: 'x1', roof: b.WOOL_RED });
    house(33, 137, 40, 144, { door: 'x0', roof: b.WOOL_YELLOW });
    zone('Cánh đồng của bộ lạc', 39, GY - 1, 149, 56, GY + 3, 176);
    zone('Chuồng gia súc', 5, GY - 1, 159, 21, GY + 11, 185);
    zone('Mảnh ruộng của bạn', 26, GY + 1, 149, 30, GY + 3, 152);
    // big fields
    for (let z = 150; z <= 175; z++) for (let x = 40; x <= 55; x++) {
      if (z === 162) { set(x, GY, z, b.WATER); continue; }
      set(x, GY, z, b.FARMLAND_WET); set(x, GY + 1, z, (x * 7 + z) % 6 === 0 ? b.CROP1 : b.CROP3);
    }
    for (let x = 39; x <= 56; x++) { set(x, GY + 1, 149, b.FENCE); set(x, GY + 1, 176, b.FENCE); }
    for (let z = 149; z <= 176; z++) { set(39, GY + 1, z, b.FENCE); set(56, GY + 1, z, b.FENCE); }
    // barn (chuồng gia súc)
    for (let y = GY + 1; y <= GY + 5; y++) for (let z = 160; z <= 170; z++) for (let x = 6; x <= 18; x++) {
      const edge = x === 6 || x === 18 || z === 160 || z === 170; set(x, y, z, edge ? ((x === 6 || x === 18) && (z === 160 || z === 170) ? b.LOG : b.WOOL_RED) : 0);
    }
    fill(6, GY, 160, 18, GY, 170, b.PLANKS);
    for (let k = 0; k < 4; k++) fill(5 + k, GY + 6 + k, 159, 19 - k, GY + 6 + k, 171, b.DARK_PLANKS), (k > 0 && fill(6 + k, GY + 5 + k, 160, 18 - k, GY + 5 + k, 170, 0));
    for (let y = GY + 1; y <= GY + 3; y++) for (let x = 11; x <= 13; x++) set(x, y, 170, 0);
    fill(7, GY + 1, 161, 8, GY + 2, 162, b.HAY);
    // pen
    for (let x = 6; x <= 20; x++) { set(x, GY + 1, 172, x >= 11 && x <= 13 ? 0 : b.FENCE); set(x, GY + 1, 184, b.FENCE); }
    for (let z = 172; z <= 184; z++) { set(6, GY + 1, z, b.FENCE); set(20, GY + 1, z, b.FENCE); }
    // warehouse (nhà kho)
    house(24, 168, 33, 176, { door: 'z0', wall: b.PLANKS, corner: b.DARK_PLANKS, roof: b.BRICK });
    fill(25, GY + 1, 173, 27, GY + 2, 175, b.HAY); fill(30, GY + 1, 173, 32, GY + 1, 175, b.HAY);
    set(30, GY + 1, 167, b.HAY);
    // harbour pond + pier: the boat to Skull Island (Part 2) leaves from here
    for (let x = 51; x <= 58; x++) { set(x, GY, 156, b.PATH); set(x, GY, 157, b.PATH); }
    for (let z = 156; z <= 178; z++) { set(57, GY, z, b.PATH); set(58, GY, z, b.PATH); }
    for (let x = 46; x <= 58; x++) { set(x, GY, 177, b.PATH); set(x, GY, 178, b.PATH); }
    for (let z = 179; z <= 186; z++) for (let x = 39; x <= 56; x++) {
      const e = ((x - 47.5) / 9) ** 2 + ((z - 183) / 4.6) ** 2;
      if (e <= 1) { set(x, GY, z, b.WATER); set(x, GY - 1, z, b.WATER); set(x, GY - 2, z, b.SAND); for (let y = GY + 1; y <= GY + 4; y++) set(x, y, z, 0); }
      else if (e <= 1.3) { set(x, GY, z, b.SAND); for (let y = GY + 1; y <= GY + 4; y++) set(x, y, z, 0); }
    }
    for (let z = 179; z <= 184; z++) { set(47, GY, z, b.PLANKS); set(48, GY, z, b.PLANKS); }
    for (const z of [180, 184]) { set(46, GY + 1, z, b.LOG); set(49, GY + 1, z, b.LOG); set(46, GY + 2, z, b.LANTERN); }
    set(49, GY + 2, 184, b.LANTERN);
    zone('Bến thuyền ra đảo', 39, GY - 3, 177, 56, GY + 4, 186);
    L.farm.boat = { x: 50.6, y: GY + 0.35, z: 183.2, yaw: 0 };
    L.farm.dockSpawn = { x: 47.5, y: GY + 1, z: 183.5, yaw: Math.PI / 2 };
    // player plot
    for (const [x, z] of L.farm.plot) { set(x, GY, z, b.GRASS); set(x, GY + 1, z, 0); }
    for (let x = 26; x <= 30; x++) { set(x, GY + 1, 149, x === 28 ? 0 : b.FENCE); set(x, GY + 1, 152, b.FENCE); }
    for (let z = 149; z <= 152; z++) { set(26, GY + 1, z, b.FENCE); set(30, GY + 1, z, b.FENCE); }
    set(31, GY, 150, b.WATER);
    lamppost(22, 150); lamppost(27, 158); lamppost(22, 140); lamppost(36, 158); lamppost(22, 166);
    const farmAvoid = (x, z) => inRect(x, z, [8, 136, 58, 186]) || inRect(x, z, [20, 133, 29, 140]);
    scatterTrees(6, 134, 57, 185, 10, farmAvoid);
    plants(6, 134, 57, 185, 0.05, (x, z) => farmAvoid(x, z) || inRect(x, z, [5, 158, 21, 185]));
    plants(9, 133, 38, 155, 0.03, (x, z) => inRect(x, z, [9, 139, 18, 148]) || inRect(x, z, [32, 136, 41, 145]) || inRect(x, z, [21, 133, 31, 158]));
  };

  // Apply gates according to flags (story) or open all (sandbox / free roam)
  G.applyGates = function (W, flags, openAll) {
    const changed = [];
    for (const k in L.gates) {
      const g = L.gates[k], open = openAll || !!flags[g.flag], bx = g.box;
      for (let y = bx[1]; y <= bx[4]; y++) for (let z = bx[2]; z <= bx[5]; z++) for (let x = bx[0]; x <= bx[3]; x++) {
        if (W.setStoryBlock(x, y, z, open ? 0 : G.B.GATE)) changed.push([x, y, z]);
      }
    }
    return changed;
  };
})();
