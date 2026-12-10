// PART IV environment only: Hanoi summit building + fictional Truong Sa research island.
// This module deliberately contains no character, rig, animation, NPC, combat, or boss model code.
'use strict';
(function () {
  const H = G.P4_HANOI = {
    WX: 128, WY: 48, WZ: 128, floor: 17,
    spawn: { x: 64, y: 18, z: 116, yaw: Math.PI },
    areas: [], anchors: {}
  };
  const T = G.P4_TRUONGSA = {
    WX: 192, WY: 64, WZ: 192, sea: 10, floor: 14,
    spawn: { x: 42, y: 15, z: 154, yaw: 0.1 },
    areas: [], anchors: {}
  };

  const boxFill = (W, x0, y0, z0, x1, y1, z1, id) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) W.rawSet(x, y, z, id);
  };
  const shell = (W, x0, z0, x1, z1, y0, h, wall, floorId) => {
    boxFill(W, x0, y0, z0, x1, y0, z1, floorId || wall);
    boxFill(W, x0, y0 + 1, z0, x1, y0 + h, z0, wall);
    boxFill(W, x0, y0 + 1, z1, x1, y0 + h, z1, wall);
    boxFill(W, x0, y0 + 1, z0, x0, y0 + h, z1, wall);
    boxFill(W, x1, y0 + 1, z0, x1, y0 + h, z1, wall);
  };
  const clear = (W, x0, y0, z0, x1, y1, z1) => boxFill(W, x0, y0, z0, x1, y1, z1, G.B.AIR);
  const area = (arr, name, x0, z0, x1, z1, y0, y1) => arr.push({ name, x0, z0, x1, z1, y0: y0 == null ? -99 : y0, y1: y1 == null ? 999 : y1 });

  // ------------------------------------------------------------------ Hanoi summit building
  G.generateHanoi = function (W) {
    const b = G.B, F = H.floor;
    H.areas = []; H.anchors = {};
    boxFill(W, 0, 0, 0, H.WX - 1, 16, H.WZ - 1, b.STONE);
    boxFill(W, 0, 17, 0, H.WX - 1, 17, H.WZ - 1, b.GRASS);
    // A quiet access road and a broad forecourt keep the building readable from the spawn.
    boxFill(W, 0, F, 105, H.WX - 1, F, 122, b.CONCRETE_STAIN);
    boxFill(W, 0, F, 109, H.WX - 1, F, 116, b.DEEPSTONE);
    for (let x = 4; x < H.WX; x += 10) boxFill(W, x, F, 112, x + 4, F, 112, b.PLASTER);
    boxFill(W, 15, F, 34, 112, F, 103, b.CONCRETE);
    boxFill(W, 23, F, 39, 104, F, 100, b.STONEBRICK);
    // low perimeter and a three-lane opening
    for (const x of [17, 110]) boxFill(W, x, F + 1, 35, x, F + 3, 103, b.PLASTER);
    boxFill(W, 17, F + 1, 35, 110, F + 3, 35, b.PLASTER);
    for (const x of [59, 60, 61, 62, 63, 64, 65, 66, 67, 68]) clear(W, x, F + 1, 34, x, F + 3, 36);
    // front staircase and accessible side ramps
    for (let i = 0; i < 4; i++) boxFill(W, 54 + i, F - i, 35 - i, 73 - i, F - i, 35 - i, b.STONEBRICK);
    for (let z = 37; z <= 41; z++) { boxFill(W, 24, F, z, 29, F, z, b.STONEBRICK); boxFill(W, 99, F, z, 104, F, z, b.STONEBRICK); }
    // The squat modern facade: wide glass bands, deep pale columns, a stepped roof.
    shell(W, 25, 42, 103, 86, F, 12, b.PLASTER, b.STONEBRICK);
    clear(W, 29, F + 1, 42, 99, F + 5, 42); // front lobby glazing band
    clear(W, 29, F + 7, 42, 99, F + 9, 42);
    for (const x of [29, 37, 47, 57, 67, 77, 87, 99]) {
      boxFill(W, x, F + 1, 41, x + 1, F + 10, 42, b.CONCRETE);
      boxFill(W, x, F + 1, 43, x + 1, F + 10, 43, b.GLASS);
    }
    // side wings and a recessed central entrance
    clear(W, 58, F + 1, 42, 70, F + 5, 45);
    clear(W, 61, F + 1, 42, 67, F + 7, 42);
    for (const x of [31, 39, 91, 97]) for (let z = 50; z <= 78; z += 7) {
      clear(W, x, F + 2, z, x + 2, F + 5, z);
      boxFill(W, x, F + 2, z, x + 2, F + 5, z, b.GLASS);
    }
    // roof layers evoke the broad, low profile in the reference without copying a real building.
    boxFill(W, 21, F + 13, 38, 107, F + 13, 90, b.CONCRETE);
    boxFill(W, 27, F + 14, 32, 101, F + 14, 96, b.ROOF_SLATE);
    boxFill(W, 36, F + 15, 92, F + 15, 85, b.ROOF_SLATE);
    boxFill(W, 48, F + 16, 80, F + 16, 80, b.ROOF_SLATE);
    boxFill(W, 59, F + 17, 69, F + 17, 76, b.ROOF_SLATE);
    // interior: lobby, meeting chamber, map screen, reception desk and side galleries.
    clear(W, 29, F + 1, 44, 99, F + 11, 84);
    boxFill(W, 29, F, 44, 99, F, 84, b.CONCRETE);
    // [C] 26/11: with the model layer (src/hanoi_map.js) the block tables and standing block lamps are replaced by desk/chair/
    // chandelier models; ?nomap keeps the block furniture.
    const MODELS = !!(G.EnvMap && G.EnvMap.enabled && G.HanoiMap);
    if (!MODELS) {
      boxFill(W, 34, F + 1, 50, 42, F + 1, 78, b.TABLE);
      boxFill(W, 86, F + 1, 52, 95, F + 2, 57, b.TABLE);
      for (const x of [32, 38, 44, 50, 56, 74, 80, 86, 92]) boxFill(W, x, F + 1, 56, x + 2, F + 1, 58, b.TABLE);
      for (const [x, z] of [[34, 47], [44, 47], [84, 47], [94, 47], [34, 80], [94, 80]]) boxFill(W, x, F + 1, z, x + 1, F + 3, z + 1, b.CEIL_LAMP);
    }
    boxFill(W, 62, F + 1, 79, 66, F + 1, 79, b.CONCRETE_STAIN);
    boxFill(W, 58, F + 3, 83, 70, F + 7, 83, b.MACHINE);
    boxFill(W, 59, F + 4, 82, 69, F + 4, 82, b.STAINED_GLASS);
    for (const x of [31, 40, 49, 79, 88, 97]) boxFill(W, x, F + 5, 44, x, F + 8, 44, b.GLASS);
    // small service annexes behind the main hall
    shell(W, 30, 88, 49, 98, F, 4, b.CONCRETE_STAIN, b.CONCRETE);
    shell(W, 79, 88, 98, 98, F, 4, b.CONCRETE_STAIN, b.CONCRETE);
    for (const x of [34, 43, 83, 92]) boxFill(W, x, F + 1, 88, x + 2, F + 2, 88, b.GLASS);
    // annex doors toward the access road + a lamp inside each (they were sealed shells)
    for (const x of [38, 88]) { clear(W, x, F + 1, 98, x + 2, F + 3, 98); boxFill(W, x, F, 99, x + 2, F, 102, b.CONCRETE); }
    for (const [x, z] of [[32, 90], [46, 96], [81, 90], [96, 96]]) W.rawSet(x, F + 4, z, b.CEIL_LAMP);
    boxFill(W, 41, F + 1, 91, 44, F + 1, 92, b.TABLE); boxFill(W, 85, F + 1, 91, 88, F + 1, 92, b.TABLE);
    // pendant lights for the lobby and meeting chamber (they were almost dark: ceiling 11 blocks up)
    for (let x = 33; x <= 96; x += 7) for (const z of [47, 52, 61, 67, 73, 79]) {
      if (MODELS) W.rawSet(x, F + 12, z, b.CEIL_LAMP);   // [C] flush with the ceiling (roof slab F+13); the visible lamps are models
      else { boxFill(W, x, F + 7, z, x, F + 11, z, b.FENCE); W.rawSet(x, F + 6, z, b.CEIL_LAMP); }
    }
    H.anchors = { gate: [64, F, 35], lobby: [64, F + 1, 47], meeting: [64, F + 1, 63], map: [64, F + 4, 82] };
    area(H.areas, 'Cổng chính', 50, 26, 78, 41); // the north gate + steps (anchor `gate`)
    area(H.areas, 'Đường vào hội trường', 10, 101, 118, 127);
    area(H.areas, 'Sân phía trước', 15, 34, 112, 103);
    area(H.areas, 'Sảnh lớn', 28, 43, 100, 55, F, F + 12);
    area(H.areas, 'Phòng họp khẩn cấp', 30, 56, 98, 84, F, F + 12);
    area(H.areas, 'Khu tiếp đón', 24, 87, 104, 101, F, F + 7);
    return H;
  };

  // ------------------------------------------------------------------ Fictional Truong Sa island (WEB-03 remake, 26/11/2026) // [TS]
  // Voxels stay the truth for collision, NPC paths, light and the story. T.vis tells src/truongsa_map.js what to draw on top: // [TS]
  // kind = ground material per column, slots = voxel boxes drawn by a model, buildings = roof shapes + roof props. // [TS]
  G.generateTruongSa = function (W) { // [TS]
    const b = G.B, sea = T.sea, WX = T.WX, WZ = T.WZ; // [TS]
    T.areas = []; T.anchors = {}; // [TS]
    const K = T.KIND = { SAND: 0, GRASS: 1, CONC: 2, WET: 3, CORAL: 4 }; // [TS]
    const V = T.vis = { kind: new Uint8Array(WX * WZ), slots: [], buildings: [] }; // [TS]
    const top = new Int16Array(WX * WZ), at = (x, z) => x + z * WX; // [TS]
    const noise = (x, z) => Math.sin(x * 0.21 + z * 0.07) * 0.6 + Math.sin(z * 0.17 - x * 0.11) * 0.5 + Math.sin((x + z) * 0.43) * 0.25; // [TS]
    // metres inland: a rounded rectangle (the main island) + a round sandy lobe in the south-west (landing beach, helipad) // [TS]
    const eRect = (x, z) => { const qx = Math.abs(x - 103) - 55, qz = Math.abs(z - 98) - 52; return 22 - (Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0)); }; // [TS]
    const eLobe = (x, z) => 20 - Math.hypot(x - 36, z - 164); // [TS]
    for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) { // [TS]
      const er = eRect(x + 0.5, z + 0.5), el = eLobe(x + 0.5, z + 0.5), nz = noise(x, z); // [TS]
      const wall = (x > 150 || z < 50) && el < 0;   // north + east coast: sloped concrete revetment; south + west: natural beach // [TS]
      let t, k = K.SAND; // [TS]
      if (wall) { // [TS]
        if (er >= 0) { t = 14; k = er < 1.5 ? K.CONC : K.GRASS; } // [TS]
        else if (er >= -5) { t = 13 + Math.ceil(er); k = K.CONC; } // [TS]
        else t = er > -12 ? 7 : er > -16 ? 6 : 4; // [TS]
      } else { // [TS]
        const e = Math.max(er, el) + nz * 0.8; // [TS]
        if (er + nz * 0.8 >= 9) { t = 14; k = er < 11.5 || nz > 1.05 ? K.SAND : K.GRASS; } // [TS]
        else if (e >= 3) t = 13; else if (e >= 1.5) t = 12; else if (e >= 0) { t = 11; k = K.WET; } else if (e >= -2) { t = 10; k = K.WET; } // [TS]
        else if (e >= -6) t = 9; else if (e >= -12) t = 8; else if (e >= -16) { t = noise(x * 2.3, z * 1.9) > 0.2 ? 9 : 8; k = K.CORAL; } else if (e >= -22) t = 6; else t = 4; // [TS]
      } // [TS]
      if (x < 3 || z < 3 || x > WX - 4 || z > WZ - 4) t = Math.min(t, 3); // [TS]
      top[at(x, z)] = t; V.kind[at(x, z)] = k; // [TS]
      W.rawSet(x, 0, z, b.BEDROCK); // [TS]
      for (let y = 1; y < t; y++) W.rawSet(x, y, z, y < t - 3 ? b.STONE : (k === K.GRASS ? b.DIRT : b.SAND)); // [TS]
      W.rawSet(x, t, z, k === K.GRASS ? b.GRASS : k === K.CONC ? b.CONCRETE : b.SAND); // [TS]
      for (let y = t + 1; y <= sea; y++) W.rawSet(x, y, z, b.WATER); // [TS]
    } // [TS]
    // every 1-block rise of the open ground is a step block: walking up the beach / revetment needs no jump (drawn as a smooth slope) // [TS]
    for (let z = 1; z < WZ - 1; z++) for (let x = 1; x < WX - 1; x++) { // [TS]
      const t = top[at(x, z)]; if (t < 11) continue; // [TS]
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => top[at(x + dx, z + dz)] === t - 1)) W.rawSet(x, t, z, b.STAIRS); // [TS]
    } // [TS]
    const fill = (x0, y0, z0, x1, y1, z1, id) => boxFill(W, x0, y0, z0, x1, y1, z1, id); // [TS]
    const pave = (x0, z0, x1, z1) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { if (top[at(x, z)] !== 14) continue; if (W.get(x, 14, z) !== b.STAIRS) W.rawSet(x, 14, z, b.CONCRETE); V.kind[at(x, z)] = K.CONC; } }; // [TS]
    const slot = (kind, x0, y0, z0, x1, y1, z1, id, o) => { if (id != null) fill(x0, y0, z0, x1, y1, z1, id); V.slots.push(Object.assign({ kind, box: [x0, y0, z0, x1, y1, z1] }, o || {})); }; // [TS]
    const ring = (x0, z0, x1, z1, y, id) => { for (let x = x0; x <= x1; x++) { W.rawSet(x, y, z0, id); W.rawSet(x, y, z1, id); } for (let z = z0; z <= z1; z++) { W.rawSet(x0, y, z, id); W.rawSet(x1, y, z, id); } }; // [TS]
    // building: floor y14, walls y15 .. 14+h, roof slab y15+h; o.pitch: a gable roof is drawn over the slab // [TS]
    const bld = (name, x0, z0, x1, z1, h, wallId, o) => { // [TS]
      o = o || {}; const yr = 15 + h; // [TS]
      fill(x0, 14, z0, x1, 14, z1, o.floor || b.CONCRETE_STAIN); // [TS]
      fill(x0, 15, z0, x1, yr - 1, z0, wallId); fill(x0, 15, z1, x1, yr - 1, z1, wallId); fill(x0, 15, z0, x0, yr - 1, z1, wallId); fill(x1, 15, z0, x1, yr - 1, z1, wallId); // [TS]
      clear(W, x0 + 1, 15, z0 + 1, x1 - 1, yr - 1, z1 - 1); fill(x0, yr, z0, x1, yr, z1, o.roof || b.STEEL_PLATE); // [TS]
      V.buildings.push({ name, x0, z0, x1, z1, yr, pitch: !!o.pitch, wall: wallId }); // [TS]
      return yr; // [TS]
    }; // [TS]
    // glass bands: along a wall line, 3 of every 4 cells (one solid mullion), skipping [skip0, skip1] // [TS]
    const windows = (axis, c, from, to, y0, y1, skip) => { for (let s = from; s <= to; s++) { if ((s - from) % 4 === 0) continue; if (skip && skip.some(r => s >= r[0] && s <= r[1])) continue; for (let y = y0; y <= y1; y++) axis === 'x' ? W.rawSet(s, y, c, b.GLASS) : W.rawSet(c, y, s, b.GLASS); } }; // [TS]
    const lamps = (x0, z0, x1, z1, step, y) => { for (let x = x0; x <= x1; x += step) for (let z = z0; z <= z1; z += step) W.rawSet(x, y, z, b.CEIL_LAMP); }; // [TS]
 // [TS]
    // ---- roads and squares (flush concrete on the ground, drawn by the terrain) // [TS]
    pave(50, 141, 176, 146); pave(44, 140, 50, 147); pave(62, 98, 67, 146); pave(38, 98, 80, 104); pave(84, 64, 96, 104); // [TS]
    pave(61, 105, 176, 110); pave(97, 74, 103, 84); pave(52, 148, 64, 160); pave(140, 149, 152, 159); pave(54, 54, 84, 65); // [TS]
 // [TS]
    // ---- A · beach: helipad (landing anchor), flag + sovereignty stele, lighthouse, pier // [TS]
    for (let z = 148; z <= 161; z++) for (let x = 36; x <= 49; x++) { for (let y = 1; y < 14; y++) if (!W.get(x, y, z) || W.get(x, y, z) === b.WATER) W.rawSet(x, y, z, b.SAND); V.kind[at(x, z)] = K.CONC; } // [TS]
    slot('helipad', 36, 14, 148, 49, 14, 161, b.CONCRETE_STAIN); ring(36, 148, 49, 161, 14, b.STAIRS); // [TS]
    fill(56, 15, 153, 58, 15, 159, b.CONCRETE_STAIN); slot('stele', 57, 16, 154, 57, 17, 158, b.STONEBRICK); // [TS]
    fill(60, 15, 155, 62, 15, 157, b.CONCRETE_STAIN); slot('flagpole', 61, 16, 156, 61, 24, 156, b.GIRDER); // [TS]
    for (let z = 120; z <= 124; z++) for (let x = 28; x <= 32; x++) { for (let y = 1; y < 13; y++) W.rawSet(x, y, z, b.SAND); W.rawSet(x, 13, z, b.CONCRETE_STAIN); } // [TS]
    slot('lighthouse', 29, 14, 121, 31, 26, 123, b.STEEL_WALL); // [TS]
    slot('dock', 8, 11, 136, 27, 11, 139, b.PLANKS); // [TS]
 // [TS]
    // ---- C · research compound: raised gate plaza (gate anchor), covered walkway, laboratory, detention wing // [TS]
    fill(84, 14, 50, 96, 14, 63, b.CONCRETE); fill(84, 15, 50, 96, 15, 63, b.CONCRETE); ring(84, 50, 96, 63, 15, b.STAIRS); // [TS]
    for (let z = 50; z <= 63; z++) for (let x = 84; x <= 96; x++) V.kind[at(x, z)] = K.CONC; // [TS]
    fill(92, 16, 50, 93, 20, 51, b.CONCRETE); fill(92, 16, 62, 93, 20, 63, b.CONCRETE); fill(92, 21, 50, 93, 22, 63, b.STEEL_WALL);   // gate portal // [TS]
    fill(85, 16, 60, 87, 18, 62, b.PLASTER); fill(85, 19, 60, 87, 19, 62, b.STEEL_PLATE); W.rawSet(86, 17, 62, b.GLASS); W.rawSet(87, 17, 61, b.GLASS); clear(W, 86, 16, 61, 86, 18, 61); // guard booth // [TS]
    fill(54, 20, 54, 83, 20, 60, b.STEEL_PLATE); fill(53, 20, 61, 61, 20, 65, b.STEEL_PLATE);                                           // walkway canopy // [TS]
    for (const x of [55, 61, 67, 73, 79]) { fill(x, 15, 54, x, 19, 54, b.CONCRETE); if (x > 62) fill(x, 15, 60, x, 19, 60, b.CONCRETE); }   // south row open at the lab link (x53-61) // [TS]
    bld('lab', 38, 66, 78, 97, 7, b.STEEL_WALL, { floor: b.STEEL_PLATE }); // [TS]
    windows('x', 66, 39, 77, 17, 18, [[53, 59]]); windows('x', 97, 39, 77, 17, 18, [[43, 48]]); windows('z', 38, 67, 96, 17, 18); windows('z', 78, 67, 96, 17, 18, [[79, 84]]); // [TS]
    clear(W, 54, 15, 66, 58, 17, 66); clear(W, 44, 15, 97, 47, 17, 97); clear(W, 78, 15, 80, 78, 17, 83);   // doors: walkway, courtyard, yard // [TS]
    for (const z of [69, 78, 87]) {   // glass offices along the west wall, door on the east side // [TS]
      fill(39, 15, z, 45, 18, z + 6, b.STEEL_WALL); clear(W, 40, 15, z + 1, 44, 17, z + 5); // [TS]
      fill(45, 16, z + 1, 45, 17, z + 5, b.GLASS); clear(W, 45, 15, z + 3, 45, 17, z + 4); // [TS]
    } // [TS]
    for (let x = 62; x <= 76; x += 2) slot('rack', x, 15, 67, x + 1, 16, 67, b.MACHINE, { yaw: 0 }); // [TS]
    for (const [x0, x1] of [[47, 52], [61, 70]]) slot('bench', x0, 15, 80, x1, 15, 81, b.TABLE);   // central lab benches (the anchor aisle x53-60 stays open) // [TS]
    lamps(42, 70, 76, 94, 6, 22); // [TS]
    bld('detention', 38, 105, 60, 120, 5, b.CONCRETE); // [TS]
    clear(W, 46, 15, 105, 48, 17, 105); // [TS]
    for (const z of [108, 112, 116]) { fill(39, 15, z, 44, 19, z, b.CONCRETE); fill(49, 15, z, 57, 19, z, b.CONCRETE); } // [TS]
    fill(44, 18, 109, 44, 19, 119, b.CONCRETE); fill(49, 18, 109, 49, 19, 119, b.CONCRETE); fill(57, 15, 108, 57, 19, 119, b.CONCRETE); // [TS]
    for (const z0 of [109, 113, 117]) { fill(44, 15, z0, 44, 17, z0 + 2, b.GATE); fill(49, 15, z0, 49, 17, z0 + 2, b.GATE); } // [TS]
    clear(W, 57, 15, 113, 57, 17, 114);                                   // guard door at the back of Lôn's cell (rear observation corridor x58-59) // [TS]
    for (const z of [110, 114, 118]) { W.rawSet(38, 18, z, b.GLASS); W.rawSet(60, 18, z, b.GLASS); } // [TS]
    for (const [x, z] of [[42, 106], [52, 106], [47, 110], [47, 114], [47, 118], [41, 110], [41, 114], [41, 118], [53, 110], [53, 114], [53, 118], [58, 112], [58, 117]]) W.rawSet(x, 20, z, b.CEIL_LAMP); // [TS]
    for (const [x, y, z] of [[49, 19, 112], [44, 19, 116], [57, 18, 114], [47, 18, 105]]) W.rawSet(x, y, z, b.WARN_LAMP); // [TS]
 // [TS]
    // ---- B · outer works: barracks, warehouse, container yard, water tower, site office, solar field, radar pad // [TS]
    for (const [z0, z1] of [[113, 122], [128, 137]]) { // [TS]
      bld('barracks', 70, z0, 98, z1, 5, b.PLASTER, { pitch: true, roof: b.ROOF_TILE }); // [TS]
      windows('x', z0, 71, 97, 16, 17, [[82, 86]]); windows('x', z1, 71, 97, 16, 17, [[82, 86]]); windows('z', 70, z0 + 1, z1 - 1, 16, 17); windows('z', 98, z0 + 1, z1 - 1, 16, 17); // [TS]
      clear(W, 83, 15, z0, 85, 17, z0); clear(W, 83, 15, z1, 85, 17, z1); lamps(74, z0 + 4, 94, z0 + 4, 5, 20); // [TS]
    } // [TS]
    bld('warehouse', 104, 113, 130, 137, 7, b.RUST_METAL, { pitch: true }); // [TS]
    clear(W, 114, 15, 113, 119, 18, 113); clear(W, 104, 15, 124, 104, 17, 125); lamps(108, 117, 128, 135, 6, 22); // [TS]
    windows('z', 130, 114, 136, 19, 20); windows('z', 104, 114, 136, 19, 20, [[122, 127]]); // [TS]
    [115, 121, 129, 135].forEach((z0, i) => [138, 146, 154, 162].forEach((x0, j) => { // [TS]
      const short = (i + j) % 3 === 0, id = [b.CONTAINER_RED, b.CONTAINER_BLUE, b.CONTAINER_GREEN][(i * 2 + j) % 3]; // [TS]
      slot(short ? 'container' : 'container_red', x0, 15, z0, x0 + (short ? 4 : 5), 17, z0 + 2, id, { yaw: 0 }); // [TS]
      if ((i + j) % 4 === 1) slot('container_red', x0, 18, z0, x0 + 5, 20, z0 + 2, b.CONTAINER_RED, { yaw: Math.PI }); // [TS]
    })); // [TS]
    slot('water_tower', 71, 15, 153, 73, 23, 155, b.GIRDER); // [TS]
    slot('container_building', 80, 15, 150, 88, 19, 154, b.STEEL_WALL); // [TS]
 // [TS]
    // ---- D · central research hall (Talos floor, lift) — open ellipse x117-160 z53-92 clear up to y26 (talos.js scans from y24) // [TS]
    bld('hall', 104, 36, 170, 103, 12, b.STEEL_WALL, { floor: b.STEEL_PLATE }); // [TS]
    clear(W, 134, 15, 103, 142, 20, 103); clear(W, 104, 15, 76, 104, 19, 82); // [TS]
    windows('x', 36, 105, 169, 22, 24); windows('x', 103, 105, 169, 22, 24, [[133, 143]]); windows('z', 104, 37, 102, 22, 24); windows('z', 170, 37, 102, 22, 24); // [TS]
    windows('x', 103, 106, 130, 17, 18); windows('x', 103, 146, 168, 17, 18); // [TS]
    fill(126, 15, 59, 150, 15, 83, b.CONCRETE_STAIN); ring(127, 60, 149, 82, 15, b.HAZARD); ring(126, 59, 150, 83, 15, b.STAIRS); // [TS]
    for (const [x, z] of [[111, 43], [165, 43], [111, 94], [165, 94]]) fill(x, 15, z, x + 1, 26, z + 1, b.GIRDER); // [TS]
    for (let z = 40; z <= 100; z += 2) { if (z >= 74 && z <= 84) continue; slot('rack', 105, 15, z, 105, 16, z + 1, b.MACHINE, { yaw: Math.PI / 2 }); } // [TS]
    for (let x = 116; x <= 160; x += 8) { fill(x, 15, 37, x + 3, 18, 39, b.MACHINE); fill(x, 16, 39, x + 3, 17, 39, b.WINDOW_LIT); } // [TS]
    fill(154, 14, 90, 158, 14, 94, b.HAZARD); // [TS]
    for (const [x, z] of [[154, 90], [158, 90], [154, 94], [158, 94]]) fill(x, 15, z, x, 20, z, b.GIRDER); // [TS]
    fill(154, 21, 90, 158, 21, 94, b.STEEL_PLATE); W.rawSet(156, 21, 92, b.WARN_LAMP); // [TS]
    lamps(112, 42, 164, 98, 8, 27); // [TS]
    // ---- E · deep chamber under Khu D (TV Man). Floor y1 (walk 2), ceiling y13. // [TS]
    fill(110, 1, 40, 166, 13, 100, b.STEEL_WALL); clear(W, 111, 2, 41, 165, 12, 99); // [TS]
    fill(111, 1, 41, 165, 1, 99, b.STEEL_PLATE); fill(111, 13, 41, 165, 13, 99, b.STEEL_PLATE); // [TS]
    fill(111, 2, 91, 165, 12, 91, b.STEEL_WALL); fill(131, 2, 91, 145, 9, 91, b.STEEL_DOOR); fill(131, 10, 91, 145, 10, 91, b.HAZARD); // [TS]
    fill(136, 1, 95, 140, 1, 99, b.HAZARD); for (const [x, z] of [[136, 95], [140, 95], [136, 99], [140, 99]]) fill(x, 2, z, x, 7, z, b.GIRDER); // [TS]
    for (const x of [116, 126, 150, 160]) fill(x, 2, 99, x + 2, 6, 99, b.MACHINE); // [TS]
    for (let x = 114; x <= 160; x += 6) { fill(x, 3, 41, x + 4, 8, 41, b.MACHINE); fill(x + 1, 4, 41, x + 3, 7, 41, b.WINDOW_LIT); } // [TS]
    for (const [x, z] of [[115, 45], [161, 45], [115, 86], [161, 86]]) { fill(x, 2, z, x + 1, 11, z + 1, b.CRYSTAL); fill(x - 1, 12, z - 1, x + 2, 12, z + 2, b.GIRDER); } // [TS]
    for (let a = 0; a < 64; a++) { const x = Math.round(138 + Math.cos(a / 64 * 6.283) * 13), z = Math.round(66 + Math.sin(a / 64 * 6.283) * 13); W.rawSet(x, 1, z, b.HAZARD); } // [TS]
    for (const z of [50, 60, 70, 80]) { fill(111, 2, z, 112, 7, z + 3, b.MACHINE); fill(164, 2, z, 165, 7, z + 3, b.MACHINE); } // [TS]
    lamps(118, 48, 158, 98, 10, 13); lamps(116, 46, 160, 88, 6, 1); // [TS]
    for (const [x, y, z] of [[134, 6, 100], [142, 6, 100], [120, 6, 100], [156, 6, 100], [128, 6, 91], [148, 6, 91]]) W.rawSet(x, y, z, b.WARN_LAMP); // [TS]
 // [TS]
    T.anchors = { landing: [42, 15, 154], gate: [89, 16, 56], lab: [56, 15, 84], detention: [46, 15, 110], hall: [138, 16, 72], boss: [138, 16, 72], // [TS]
      lonCell: [53, 15, 114], cellBars: [49, 15, 114], lift: [156, 15, 92], liftDown: [138, 2, 97], tvDoor: [138, 2, 91], tvArena: [138, 2, 66] }; // [TS]
    area(T.areas, 'Khu A · Bờ biển', 0, 122, 61, 191, 9, 40); // [TS]
    area(T.areas, 'Khu B · Công trình bên ngoài', 61, 104, 191, 191, 9, 45); // [TS]
    area(T.areas, 'Khu C · Khu nghiên cứu', 24, 30, 101, 121, 13, 35); // [TS]
    area(T.areas, 'Khu D · Trung tâm nghiên cứu', 102, 20, 191, 103, 13, 42); // [TS]
    return T; // [TS]
  }; // [TS]

  G.hanoiAreaAt = function (p) {
    for (const a of H.areas) if (p.x >= a.x0 && p.x <= a.x1 + 1 && p.z >= a.z0 && p.z <= a.z1 + 1 && p.y >= a.y0 && p.y <= a.y1) return a.name;
    return 'Hà Nội';
  };
  G.truongSaAreaAt = function (p, world) {
    for (const a of T.areas) if (p.x >= a.x0 && p.x <= a.x1 + 1 && p.z >= a.z0 && p.z <= a.z1 + 1 && p.y >= a.y0 && p.y <= a.y1) return a.name;
    if (world && world.get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) === G.B.WATER) return 'Biển Trường Sa';
    return 'Đảo Trường Sa';
  };

  // Lightweight static signage/lighting. It creates no character-like meshes.
  class P4Details {
    constructor(game, kind) {
      this.game = game; this.kind = kind || 'hanoi'; this.group = new THREE.Group(); this.group.name = 'Part IV environment details'; this.group.visible = false; game.scene.add(this.group);
      this.labels = []; this.lamps = [];
      const label = (text, x, y, z, width, color, bg, rot) => {
        const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = bg || '#143b45'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = color || '#f4e7bd'; c.font = 'bold 44px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 512, 65, 980);
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }); const g = new THREE.PlaneGeometry(width, width / 8); const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.rotation.y = rot || 0; this.group.add(mesh); this.labels.push(mesh);
      };
      const lamp = (x, y, z, color) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: color || 0xffe8a0 })); m.position.set(x, y, z); this.group.add(m); this.lamps.push(m); };
      if (this.kind === 'hanoi') {
        if (G.HanoiMap && game.worlds && game.worlds.hanoi) this.hanoiReady = G.HanoiMap.build(game, game.worlds.hanoi); // [C] model dressing
        label('HỘI TRƯỜNG HÀ NỘI · KHU HỌP KHẨN', 64, 28.8, 40.8, 12, '#ffe6a6', '#773d24', Math.PI); // [C] read from the gate (north): was mirrored
        label('PHÒNG HỌP · BẢN ĐỒ TRƯỜNG SA', 64, 26.5, 82.4, 8, '#b8f5ff', '#123947', Math.PI);     // [C] read from inside the chamber
        for (const p of [[64, 27.5, 44], [64, 27.5, 79]]) lamp(p[0], p[1], p[2], 0xffe6a1);
      } else {
        if (G.TruongSaMap && game.worlds && game.worlds.truongsa) this.tsReady = G.TruongSaMap.build(game, game.worlds.truongsa); // [TS] model + mesh layer (src/truongsa_map.js)
        label('KHU A · BỜ BIỂN', 45, 19, 139.5, 4.5, '#fff1c9', '#1d6670'); // [TS]
        label('KHU C · NGHIÊN CỨU', 94.06, 21.95, 56.5, 9, '#b8f5ff', '#142d43', Math.PI / 2); // [TS] on the gate portal, read from the east
        label('KHU D · TRUNG TÂM', 138, 23.2, 104.06, 9, '#b8f5ff', '#142d43'); // [TS] over the south door
        label('THANG MÁY · TẦNG SÂU', 156, 22.6, 89.94, 4.2, '#ffd27a', '#3a2a10', Math.PI); // [TS] read from the hall
        label('PHÒNG MÀN HÌNH · KHU VỰC CẤM', 138, 11, 92.06, 7, '#e0b8ff', '#2a1440'); // [TS] on the antechamber face of the wall
        for (const p of [[138, 25.6, 61], [138, 25.6, 83]]) lamp(p[0], p[1], p[2], 0xffe6a1); // [TS] under the roof slab (y27)
      }
      this.clock = 0;
    }
    show(v) { this.group.visible = !!v; }
    update(dt) { if (!this.group.visible) return; if (this.kind === 'hanoi' && G.HanoiMap) G.HanoiMap.update(dt); /* [C] flags */ this.clock += dt; const s = 0.7 + 0.3 * Math.sin(this.clock * 2.2); for (const m of this.lamps) m.scale.setScalar(s); }
  }
  { const upd = P4Details.prototype.update; P4Details.prototype.update = function (dt) { upd.call(this, dt); if (this.kind !== 'hanoi' && this.group.visible && G.TruongSaMap) G.TruongSaMap.update(dt); }; } // [TS]
  G.P4Details = P4Details;
})();
