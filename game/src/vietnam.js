// Fictional Vietnamese campus. One world unit = one metre; not a reconstruction of a real school.
'use strict';
(function () {
  const V = G.VIETNAM = {
    name: 'Cao đẳng Kỹ thuật - Công nghệ Đai Nồng', WX: 128, WY: 48, WZ: 272, floor: 18, // z 138–271: Khu phố An Hòa (across the street)
    spawn: { x: 64, y: 18, z: 121, yaw: Math.PI },
    anchors: { gate: [64,18,116], court: [64,18,81], house: [46,18,66], hall: [77,18,64],
      balcony: [77,23,64], stair: [22,18,82], control: [35,5,55], server: [43,5,48] }
  };
  // ================================================================== KHU PHỐ AN HÒA (fictional), across the main street
  // Placeholder layout until the user's own design map arrives. Grid: main street z121–137 (campus side) · south
  // sidewalk z138–139 · three hẻm (alleys) x30–32 / x62–65 / x95–97 running south · cross street z199–206 · canal z262–271.
  // Blocks: row 1 z140–198 (shophouses, Chợ An Hòa), row 2 z207–259 (park, shophouses, café corner, Đình An Hòa).
  // Every walking surface is y17 (walk 18): no kerbs or steps anywhere outdoors.
  function buildTown(w, fill, B, V) {
    const R = G.rng(2026), set = (x, y, z, b) => w.rawSet(x, y, z, b), GY = 17;
    V.shops = []; V.poles = []; V.scooters = []; V.umbrellas = []; V.benches = []; V.redLanterns = []; V.stools = [];
    // ---- streets, alleys, cross street, canal
    fill(0, GY, 138, 127, GY, 139, B.CONCRETE);
    for (const [a, b] of [[30, 32], [62, 65], [95, 97]]) fill(a, GY, 140, b, GY, 259, B.CONCRETE_STAIN);
    fill(0, GY, 199, 127, GY, 206, B.CONCRETE); fill(0, GY, 200, 127, GY, 205, B.DEEPSTONE); for (let x = 3; x < 128; x += 9) fill(x, GY, 202, x + 3, GY, 202, B.PLASTER);
    fill(0, GY, 260, 127, GY, 262, B.CONCRETE); fill(0, GY + 1, 262, 127, GY + 1, 262, B.FENCE);                  // canal walk + railing
    fill(0, 12, 263, 127, 12, 269, B.STONE); fill(0, 13, 263, 127, 16, 269, B.WATER); fill(0, GY, 263, 127, GY, 269, 0);
    fill(0, 13, 263, 127, 16, 263, B.MOSSY_COBBLE); fill(0, 13, 269, 127, 16, 269, B.MOSSY_COBBLE); fill(0, GY, 270, 127, GY, 271, B.GRASS);
    // ---- tube houses (nhà ống): narrow lots, 2–4 storeys, open shop on the ground floor, balconies, roof parapet + water tank
    const PAL = [B.WOOL_YELLOW, B.PLASTER, B.WOOL_BLUE, B.WOOL_GREEN, B.WOOL_WHITE, B.TERRACOTTA, B.SANDSTONE, B.WOOL_YELLOW, B.PLASTER, B.BRICK, B.WOOL_RED];
    const SHOP = ['TẠP HÓA', 'PHỞ BÒ', 'CÀ PHÊ', 'SỬA XE', 'BÁNH MÌ', 'HỚT TÓC', 'NHÀ THUỐC', 'ĐIỆN THOẠI', 'CƠM TẤM', 'VĂN PHÒNG PHẨM', 'BÚN BÒ', 'TIỆM MAY', 'KHÓA - CHÌA', 'NƯỚC MÍA', 'ĐIỆN MÁY', 'TRÀ SỮA', 'HỦ TIẾU', 'TIỆM BÁNH'];
    const SIGN = ['#b3261e', '#1f5fa8', '#1d7a4a', '#c27a12', '#6a2a8a', '#0f6a73'];
    let shopN = 0;
    const tube = (x0, x1, zf, d, dir, floors, wall) => {
      const zb = zf + dir * (d - 1), z0 = Math.min(zf, zb), z1 = Math.max(zf, zb), top = GY + floors * 4;
      fill(x0, GY, z0, x1, top, z1, wall); fill(x0, top + 1, z0, x1, top + 1, z1, B.CONCRETE);
      for (let x = x0; x <= x1; x++) { set(x, top + 2, zf, wall); set(x, top + 2, zb, wall); } for (let z = z0; z <= z1; z++) { set(x0, top + 2, z, wall); set(x1, top + 2, z, wall); }
      if (R() < 0.6) { set(x0 + 1, top + 2, zb - dir, B.BARREL); set(x0 + 1, top + 3, zb - dir, B.BARREL); }                  // water tank
      // ground-floor shop: open front (2 m high under a half-rolled shutter), tiled floor, counter at the back
      const sd = Math.min(7, d - 2);
      for (let k = 0; k < sd; k++) { const z = zf + dir * k; fill(x0 + 1, GY + 1, z, x1 - 1, GY + 3, z, 0); fill(x0 + 1, GY, z, x1 - 1, GY, z, B.PLANKS); }
      fill(x0 + 1, GY + 3, zf, x1 - 1, GY + 3, zf, B.GATE);
      fill(x0 + 1, GY + 1, zf + dir * (sd - 1), x1 - 1, GY + 1, zf + dir * (sd - 1), B.TABLE);
      set(x0 + 1, GY + 1, zf + dir * (sd - 2), R() < 0.5 ? B.BARREL : B.CHEST);
      set(Math.floor((x0 + x1) / 2), GY + 3, zf + dir * 3, B.LANTERN);
      // upper floors: windows (some lit) + balcony slab with railing over the sidewalk
      for (let f = 1; f < floors; f++) {
        const y = GY + 4 * f;
        fill(x0, y, zf - dir, x1, y, zf - dir, B.PLASTER); fill(x0, y + 1, zf - dir, x1, y + 1, zf - dir, B.FENCE);
        for (let x = x0 + 1; x < x1; x++) { const b = R() < 0.35 ? B.WINDOW_LIT : B.GLASS; set(x, y + 1, zf, b); set(x, y + 2, zf, b); }
      }
      V.shops.push([(x0 + x1 + 1) / 2, GY + 3.5, dir > 0 ? zf - 0.03 : zf + 1.03, dir > 0 ? Math.PI : 0, Math.min(x1 - x0 + 0.6, 5.5), SHOP[shopN % SHOP.length], SIGN[shopN % SIGN.length]]); shopN++;
      if (R() < 0.45) V.scooters.push([x0 + 1 + R() * (x1 - x0 - 1), dir > 0 ? zf - 1.3 : zf + 2.3, Math.PI / 2 + (R() - 0.5) * 0.3]);
    };
    const row = (xa, xb, zf, d, dir) => { let x = xa; while (x <= xb) { let wd = 4 + Math.floor(R() * 3); if (xb - (x + wd - 1) < 4) wd = xb - x + 1; tube(x, x + wd - 1, zf, d, dir, 2 + Math.floor(R() * 3), PAL[Math.floor(R() * PAL.length)]); x += wd; } };
    const S1 = [0, 29], S2 = [33, 61], S3 = [66, 94], S4 = [98, 127];
    for (const S of [S1, S2, S4]) { row(S[0], S[1], 140, 14, 1); row(S[0], S[1], 198, 13, -1); }                       // row 1: main-street + cross-street fronts
    row(S2[0], S2[1], 207, 13, 1); row(S2[0], S2[1], 259, 12, -1); row(76, S3[1], 207, 13, 1); row(S3[0], S3[1], 259, 12, -1); // row 2
    // back yards between the two rows of houses: grass, a few trees
    for (const S of [S1, S2, S4]) for (let k = 0; k < 2; k++) V.trees.push([S[0] + 5 + Math.floor(R() * (S[1] - S[0] - 10)), 160 + k * 14 + Math.floor(R() * 6), 6 + Math.floor(R() * 3), Math.floor(R() * 3)]);
    for (const S of [S2, S3]) V.trees.push([S[0] + 8 + Math.floor(R() * 12), 228 + Math.floor(R() * 12), 7, Math.floor(R() * 3)]);
    // ---- CHỢ AN HÒA (market): open hall with pillars + stepped slate roof, stall rows, outdoor stalls, scooter parking
    // [C] 26/11 remade with real models (maps/p4/market, CC0 / CC-BY, credits in maps/p4/market/CREDITS.json): two covered stall rows
    // under tarp canopies (x68-74 and x84-90, z152-187), open central aisle x75-85, parasol stalls on the street front (z141-149),
    // scooter parking (z190-195). The voxel layer keeps only the concrete floor; stalls collide through G.EnvMap (envmap.js).
    // The vendor spots (vendors at (xa+1.5, z+2.5) for xa 70/86, z 154..178) are unchanged and stay clear.
    fill(S3[0], GY, 140, S3[1], GY, 198, B.CONCRETE);
    fill(67, GY, 151, 93, GY, 187, B.STONEBRICK);                                                            // tiled hall floor
    {
      const M = V.market = [], P = 'maps/p4/market/', add = (f, x, z, o) => M.push(Object.assign({ file: P + f + '.glb', x, y: GY + 1, z }, o));
      const goods = ['crate_lettuce', 'crate_tomatoes', 'crate_carrots', 'fruit_crate'];
      for (const cx of [71, 87]) for (const zc of [156.5, 165.5, 174.5, 183.5]) add('canopy', cx, zc, { yaw: Math.PI / 2, scale: 0.95, tag: 'roof' });
      let n = 0;
      for (const xa of [70, 86]) for (const z of [154, 162, 170, 178]) {
        const vx = xa + 1.5;                                                                                   // vendor x
        add('market_stand_a', vx, z + 0.7, { fitH: 2.3, yaw: 0 });
        for (const dx of [-0.55, 0.55]) M.push({ file: P + goods[n++ % goods.length] + '.glb', x: vx + dx, y: GY + 1 + 1.11, z: z + 1.85, fitH: 0.3, collide: false }); // on the counter (top measured at +1.11 m, z+1.9)
        add(goods[n % goods.length], vx + 1.9, z + 0.4, { fitH: 0.45, collide: false });                                                    // one more on the floor
        const extra = ['banana_bundle', 'watermelon', 'cabbage', 'bags', 'steak'][n % 5];
        add(extra, vx + (n % 2 ? 2.3 : -2.3), z + 2.2, { fitH: extra === 'steak' ? 0.12 : 0.35, collide: false });
        add('stool', vx + 0.7, z + 3.1, { fitH: 0.45, collide: false });
      }
      // street front: five parasol stalls (were block umbrellas) + two hand carts
      [[70, 143.5], [76, 145.5], [82, 143.5], [88, 145.5], [92, 143.5]].forEach(([x, z], i) => {
        add(i % 2 ? 'parasol_rw' : 'umbrella', x, z, { fitH: 2.8, collide: false });
        add(goods[i % goods.length], x - 0.6, z + 0.3, { fitH: 0.45, collide: false }); add(['watermelon', 'banana_bundle', 'cabbage'][i % 3], x + 0.6, z - 0.2, { fitH: 0.35, collide: false });
        add('stool', x + 0.9, z + 0.9, { fitH: 0.45, collide: false });
      });
      add('cart', 73.5, 148.2, { fitH: 1.9, yaw: Math.PI / 2 }); add('cart', 86.5, 148.2, { fitH: 1.9, yaw: -Math.PI / 2 });
      for (let k = 0; k < 9; k++) add('vespa', 69 + k * 2.8, 192 + (k % 2) * 2.2, { fitH: 1.15, yaw: Math.PI / 2 + (k % 3 - 1) * 0.12, tag: 'scooter' });
    }
    // ---- CÔNG VIÊN (park): lawn, crossing paths, a pond with a stone rim, trees, benches
    fill(S1[0], GY, 207, S1[1], GY, 259, B.GRASS);
    fill(14, GY, 207, 15, GY, 259, B.PATH); fill(0, GY, 214, 29, GY, 215, B.PATH);
    fill(4, GY, 223, 25, GY, 243, B.STONEBRICK); fill(5, 15, 224, 24, 15, 242, B.STONE); fill(5, 16, 224, 24, GY, 242, B.WATER);
    for (let x = 4; x <= 25; x++) { set(x, GY + 1, 223, B.FENCE); set(x, GY + 1, 243, B.FENCE); } for (let z = 223; z <= 243; z++) { set(4, GY + 1, z, B.FENCE); set(25, GY + 1, z, B.FENCE); } // pond railing (nobody gets stuck in the water)
    for (const t of [[3, 210, 7, 0], [26, 211, 8, 1], [3, 250, 8, 2], [26, 252, 7, 0], [9, 256, 9, 1], [21, 219, 6, 2], [28, 233, 8, 1]]) V.trees.push(t);
    for (const [x, z, r] of [[12, 218, 0], [17, 218, 0], [12, 247, Math.PI], [17, 247, Math.PI]]) V.benches.push([x, z, r]);
    // ---- CÀ PHÊ VỈA HÈ (café corner): paving, a shade tree, plastic stools (details)
    fill(S3[0], GY, 207, 75, GY, 220, B.CONCRETE); V.trees.push([70, 216, 7, 1]);
    for (let k = 0; k < 6; k++) V.stools.push([67.5 + (k % 3) * 2.6, 209.5 + Math.floor(k / 3) * 3]);
    // ---- ĐÌNH AN HÒA (communal house): gate with tiled roof, stone courtyard, colonnaded hall with layered roof, altar
    fill(S4[0], GY, 207, S4[1], GY, 259, B.STONEBRICK); fill(S4[0], GY, 250, S4[1], GY, 259, B.GRASS);
    for (const x of [105, 110, 115, 120]) fill(x, GY + 1, 208, x, GY + 5, 209, B.WOOL_RED);
    fill(104, GY + 6, 208, 121, GY + 6, 209, B.PLASTER); fill(103, GY + 7, 207, 122, GY + 7, 210, B.ROOF_TILE); fill(105, GY + 8, 208, 120, GY + 8, 209, B.ROOF_TILE);
    fill(103, GY + 1, 231, 122, GY + 5, 246, B.WOOL_YELLOW); fill(104, GY + 1, 232, 121, GY + 5, 245, 0); fill(104, GY, 232, 121, GY, 245, B.PLANKS);
    fill(109, GY + 1, 231, 116, GY + 3, 231, 0);                                                                       // main door
    for (const x of [103, 107, 111, 114, 118, 122]) fill(x, GY + 1, 228, x, GY + 5, 228, B.WOOL_RED);                // front colonnade
    fill(101, GY + 6, 226, 124, GY + 6, 248, B.ROOF_TILE); fill(103, GY + 7, 228, 122, GY + 7, 246, B.ROOF_TILE); fill(106, GY + 8, 231, 119, GY + 8, 243, B.ROOF_TILE); fill(109, GY + 9, 234, 116, GY + 9, 240, B.ROOF_TILE);
    fill(110, GY + 1, 244, 115, GY + 1, 244, B.TABLE); set(111, GY + 2, 244, B.CANDLE); set(114, GY + 2, 244, B.CANDLE); set(112, GY + 2, 244, B.LANTERN);
    set(112, GY + 1, 219, B.STONEBRICK); set(112, GY + 2, 219, B.LANTERN);                                            // incense stand
    V.trees.push([101, 215, 9, 1], [124, 215, 9, 0]);
    for (const x of [106, 111, 114, 119]) V.redLanterns.push([x + 0.5, GY + 5.3, 208.3]); for (const x of [104, 109, 116, 121]) V.redLanterns.push([x + 0.5, GY + 5.4, 226.6]);
    // ---- electric poles (wires/lamps are details): main-street south side, cross street, canal walk
    for (let x = 6; x < 128; x += 14) V.poles.push([x + 0.5, 138.5]); for (let x = 10; x < 128; x += 16) V.poles.push([x + 0.5, 206.5]); for (let x = 2; x < 128; x += 18) V.poles.push([x + 0.5, 260.5]);
  }
  G.generateVietnam = function (w) {
    const B = G.B;
    const fill = (x0,y0,z0,x1,y1,z1,b) => {
      for (let y=y0;y<=y1;y++) for (let z=z0;z<=z1;z++) for (let x=x0;x<=x1;x++) w.rawSet(x,y,z,b);
    };
    fill(0,0,0,127,16,V.WZ-1,B.STONE);
    fill(0,17,0,127,17,V.WZ-1,B.GRASS);
    // Broad paved court, continuous accessible walks and two-lane street.
    fill(28,17,68,106,17,111,B.CONCRETE);
    fill(58,17,108,70,17,125,B.CONCRETE);
    fill(0,17,121,127,17,137,B.CONCRETE_STAIN);
    fill(0,17,125,127,17,133,B.DEEPSTONE);
    for (let x=4;x<128;x+=10) fill(x,17,129,x+4,17,129,B.PLASTER);
    // Perimeter: openings always at least three metres wide.
    for (const x of [12,114]) { fill(x,18,24,x,19,116,B.PLASTER); fill(x,20,24,x,20,116,B.GATE); }
    fill(12,18,24,114,20,24,B.PLASTER);
    for (const [a,b] of [[12,56],[72,114]]) { fill(a,18,116,b,18,116,B.PLASTER); fill(a,19,116,b,20,116,B.GATE); }
    fill(54,18,115,56,22,117,B.PLASTER); fill(72,18,115,74,22,117,B.PLASTER);
    // Architecture: solid voxel walls, real floor slabs, accessible doors and roof.
    const shell = (x0,z0,x1,z1,h,wall=B.PLASTER) => {
      fill(x0,17,z0,x1,17,z1,wall);
      fill(x0,18,z0,x1,18+h,z0,wall); fill(x0,18,z1,x1,18+h,z1,wall);
      fill(x0,18,z0,x0,18+h,z1,wall); fill(x1,18,z0,x1,18+h,z1,wall);
    };
    // The two-storey guest house is the visual anchor from the reference photos:
    // warm yellow walls, dark green shutters, a tiled roof and a deep verandah.
    shell(32,46,60,65,9,B.WOOL_YELLOW);
    fill(33,22,47,59,22,64,B.PLANKS); fill(32,28,46,60,28,65,B.PLASTER);
    // Front and rear entrances, balcony, and a straight stair with overhead clearance.
    fill(44,18,65,48,21,65,0); fill(35,18,46,38,21,46,0);
    fill(43,23,65,49,26,65,0); fill(41,22,66,51,22,69,B.PLASTER);
    for (let i=0;i<5;i++) { fill(34,18+i,56-i,36,18+i,56-i,B.STAIRS_WOOD); fill(34,19+i,56-i,36,26,56-i,0); }
    fill(34,22,50,36,22,51,B.PLANKS);
    // Windows are physical, with shutters and frames added by instanced detail meshes.
    V.windows = [];
    for (const y of [19,24]) for (const z of [46,65]) for (const x of [36,53]) {
      fill(x,y,z,x+2,y+2,z,B.GLASS); V.windows.push([x+1.5,y+1.5,z === 65 ? z+1.02 : z-0.02,z === 65 ? 0 : Math.PI]);
    }
    for (const y of [19,24]) for (const x of [32,60]) for (const z of [50,59]) {
      fill(x,y,z,x,y+2,z+2,B.GLASS); V.windows.push([x===60?x+1.02:x-0.02,y+1.5,z+1.5,x===60?Math.PI/2:-Math.PI/2]);
    }
    for (let i=0;i<6;i++) fill(30+i,29+i,44+i,62-i,29+i,67-i,B.ROOF_TILE);
    // Four-metre verandah and seven repeated bays in the two-storey long wing.
    shell(81,36,104,98,9,B.PLASTER);
    fill(75,17,35,104,17,101,B.CONCRETE);
    fill(75,22,35,104,22,99,B.PLASTER); fill(75,28,35,105,28,99,B.PLASTER);
    V.rooms = [];
    for (let z=40;z<=94;z+=9) {
      V.rooms.push(z);
      for (const y of [18,23]) {
        fill(81,y,z,81,y+3,z+2,0);
        fill(83,y,z+5,103,y+3,z+5,B.PLASTER);
        fill(104,y+1,z,104,y+3,z+2,B.GLASS);
      }
      fill(75,18,z-2,75,27,z-2,B.BRICK);
      fill(75,24,z-1,75,24,z+5,B.GATE);
    }
    // Stairs at the southern end of the corridor, clear landing on both floors.
    for (let i=0;i<5;i++) {
      fill(77,18+i,103-i,79,18+i,103-i,B.STAIRS);
      fill(77,19+i,103-i,79,27,103-i,0);
    }
    fill(77,22,97,79,22,98,B.PLASTER);
    for (let k=0;k<5;k++) fill(79+k,29+k,34+k,106-k,29+k,100-k,B.ROOF_TILE);
    // Gatehouse and maintenance room. Neither blocks the axial route.
    shell(85,108,95,115,3); fill(88,18,108,91,20,108,0);
    fill(84,22,107,96,22,116,B.ROOF_TILE);
    shell(16,72,27,84,3); fill(20,18,84,23,21,84,0);
    fill(15,22,71,28,22,85,B.ROOF_SLATE);
    // Concealed descent: ground level 18, underground floor 5. No negative voxels.
    for (let i=0;i<13;i++) {
      const z=80-i, y=16-i;
      fill(20,y+1,z,23,21,z,0); fill(20,y,z,23,y,z,B.STAIRS);
      if (i>4) fill(20,17,z,23,17,z,B.GRASS);
    }
    fill(20,17,81,23,17,81,B.STAIRS); // top step: the climb back out of the base (a plain floor block there made it one-way)
    fill(19,5,47,25,9,67,0); fill(19,4,47,25,4,68,B.STEEL_PLATE);
    fill(26,5,44,49,9,59,0); fill(26,4,44,49,4,59,B.STEEL_PLATE);
    fill(25,5,52,26,8,56,0);
    fill(38,5,44,38,8,59,B.STEEL_WALL); fill(38,5,51,38,8,54,0);
    fill(40,5,43,46,8,43,B.STEEL_DOOR); // unexplored continuation remains closed
    for (let z=48;z<67;z+=6) fill(21,9,z,23,9,z,B.CEIL_LAMP);
    for (const x of [30,35,42,47]) fill(x,9,47,x,9,56,B.CEIL_LAMP);
    for (const x of [29,46]) for (let z=46;z<=58;z+=4) fill(x,5,z,x+1,7,z+1,B.MACHINE);
    fill(30,5,45,36,5,46,B.STEEL_WALL);
    // ---- SURVEILLANCE ROOM, deep under the schoolyard (two levels below the base, floor 2, walk 3).
    // Route: east wall of the control room → corridor east under the court → south leg → two steps down → steel door.
    fill(50,5,55,61,7,57,0); fill(50,4,55,61,4,57,B.CONCRETE_STAIN);                  // east corridor (walk 5)
    fill(59,5,58,61,7,65,0); fill(59,4,58,61,4,65,B.CONCRETE_STAIN);                  // south leg
    for (let i=0;i<2;i++) { const z=66+i, y=3-i; fill(59,y,z,61,y,z,B.STAIRS); fill(59,y+1,z,61,y+4,z,0); }   // two steps down
    fill(59,4,65,61,4,65,B.STAIRS);                                                    // top step (every 1-block rise is a stair)
    fill(59,3,68,61,6,73,0); fill(59,2,68,61,2,73,B.STEEL_PLATE);                     // lower approach (walk 3)
    for (const [x,y,z] of [[52,8,56],[57,8,56],[60,8,61],[60,7,70]]) w.rawSet(x,y,z,B.CEIL_LAMP);                // corridor lights
    fill(53,2,74,77,9,94,B.STEEL_WALL); fill(54,3,75,76,8,93,0);                       // room shell + interior
    fill(54,2,75,76,2,93,B.STEEL_PLATE); fill(53,9,74,77,9,94,B.CONCRETE);
    fill(59,3,74,61,5,74,0); fill(58,3,74,58,5,74,B.STEEL_DOOR); fill(62,3,74,62,5,74,B.STEEL_DOOR); fill(59,6,74,61,6,74,B.HAZARD);
    // monitor wall + operator desk (south), chairs, evidence table (centre), archive shelves (east)
    fill(55,3,93,75,6,93,B.MACHINE); fill(56,3,91,74,3,91,B.TABLE);
    for (const x of [58,62,66,70]) w.rawSet(x,3,89,B.STAIRS);
    fill(62,3,82,68,3,84,B.TABLE); for (const [x,z] of [[62,82],[64,83],[66,82],[68,84],[63,84]]) w.rawSet(x,4,z,B.PAPERS); w.rawSet(67,4,83,B.FILES); w.rawSet(67,5,83,B.FILES);
    for (let z=77;z<=91;z++) for (let y=3;y<=6;y++) w.rawSet(76,y,z,(y+z)%3 ? B.FILES : B.BOOKSHELF);
    for (const [x,z] of [[57,79],[71,79],[57,88],[71,88]]) w.rawSet(x,9,z,B.CEIL_LAMP);
    for (const [x,z] of [[54,75],[76,75],[54,93]]) w.rawSet(x,8,z,B.WARN_LAMP);
    for (const [x,z] of [[56,77],[74,77],[56,87]]) w.rawSet(x,3,z,B.PAPERS);
    V.anchors.surveil = [65,3,84];
    V.surveil = { x0: 54, x1: 77, z0: 75, z1: 94, y0: 2, y1: 9 };
    fill(14,17,84,28,17,108,B.CONCRETE); fill(25,17,101,59,17,108,B.CONCRETE);
    V.trees = [[22,40,9,0],[21,62,11,1],[68,39,8,2],[108,40,10,0],[110,65,9,2],
      [108,96,10,1],[26,113,8,0],[48,111,9,2],[85,120,8,1],[9,121,11,0],[116,120,10,2],[63,31,8,1]];
    buildTown(w, fill, B, V);
    // ---- map edge: road-works barriers where the streets leave the playable area, hedges elsewhere
    // (the world beyond is a non-walkable backdrop built in VietnamDetails)
    for (const x of [0, 127]) for (let z = 0; z < V.WZ; z++) {
      if (w.get(x, 18, z) !== 0 || (z >= 263 && z <= 269)) continue;
      if ((z >= 121 && z <= 139) || (z >= 199 && z <= 206) || (z >= 260 && z <= 262)) { w.rawSet(x, 18, z, z % 2 ? B.HAZARD : B.PLASTER); w.rawSet(x, 19, z, B.GATE); }
      else { w.rawSet(x, 18, z, B.LEAVES); w.rawSet(x, 19, z, B.LEAVES); }
    }
    for (let x = 1; x < 127; x++) for (const z of [0, 271]) if (w.get(x, 18, z) === 0) { w.rawSet(x, 18, z, B.LEAVES); w.rawSet(x, 19, z, B.LEAVES); }
    for (const [x,z,h] of V.trees) fill(x,18,z,x,18+h,z,B.LOG);
    w.baseData = w.data.slice();
    return V;
  };
  G.VietnamDetails = class {
    constructor(game) {
      this.game=game; this.group=new THREE.Group(); this.group.name='Vietnam reference architecture';
      // [C] real-model market layer (V.market, see buildTown) on top of the visible voxel world; colliders via envmap.js
      if (G.EnvMap && G.EnvMap.enabled && V.market && game.worlds && game.worlds.vietnam) this.marketReady = G.EnvMap.addModels(game.worlds.vietnam, V.market, { name: 'market', hideVoxels: false });
      this.materials=new Map(); this.geometries=[]; this.textures=[];
      const batches=new Map(), matrix=new THREE.Matrix4(), quat=new THREE.Quaternion(), up=new THREE.Vector3(0,1,0);
      const box=(x,y,z,w,h,d,color,rot=0) => {
        if(!batches.has(color)) batches.set(color,[]);
        quat.setFromAxisAngle(up,rot); matrix.compose(new THREE.Vector3(x,y,z),quat,new THREE.Vector3(w,h,d));
        batches.get(color).push(matrix.clone());
      };
      const label=(text,x,y,z,width,color='#efe5be',bg='#194d45',rot=0) => {
        const canvas=document.createElement('canvas'); canvas.width=1024;canvas.height=128;
        const c=canvas.getContext('2d');c.fillStyle=bg;c.fillRect(0,0,1024,128);
        c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.font='bold 46px Arial';c.fillText(text,512,65,985);
        const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;this.textures.push(tex);
        const geo=new THREE.PlaneGeometry(width,width/8);this.geometries.push(geo);
        const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
        m.position.set(x,y,z);m.rotation.y=rot;this.group.add(m);
      };
      label('CAO ĐẲNG KỸ THUẬT - CÔNG NGHỆ ĐAI NỒNG',64,22.8,116.8,14);
      label('NHÀ KHÁCH',46,22,66.08,5,'#f7ecd1','#73513b');
      label('KỸ THUẬT',22,21.3,85.06,3.5);
      label('LỐI ĐI BỘ',60,19.3,120,2.4);
      label('KHU VỰC HẠN CHẾ',43,7.3,43.08,5,'#87d9f0','#142b36');
      // Layered shutters with visible louvres, mullions and pale lintels.
      for(const [x,y,z,rot] of V.windows) {
        const local=(dx,dy,dz,w,h,d,col)=>box(x+Math.cos(rot)*dx+Math.sin(rot)*dz,y+dy,z-Math.sin(rot)*dx+Math.cos(rot)*dz,w,h,d,col,rot);
        local(0,1.7,0,3.7,.24,.28,'#efe0b7'); local(0,-1.65,0,3.7,.24,.3,'#c7b382');
        for(const dx of [-1.7,1.7]) {local(dx,0,0,.6,3.1,.18,'#31574b');for(let k=-6;k<=6;k++)local(dx,k*.22,.12,.55,.07,.1,'#547666');}
        local(0,0,.08,.12,3,.16,'#ded4af');
      }
      // Villa verandah: slender columns, entablature and fine balustrade.
      for(const x of [41,51]) {box(x,20,69,.4,4,.4,'#eee1b7');box(x,18.15,69,.85,.3,.85,'#b8ae94');}
      box(46,22,69,11,.3,.8,'#f3e7c8');
      for(let x=41;x<=51;x+=.6)box(x,23,69,.12,1.6,.12,'#ece6d4');
      box(46,23.85,69,10.5,.14,.25,'#e5d9bd');
      // Long wing: white balcony fascia, brick bands, continuous sightline and room signs.
      box(75,22.25,67,.28,.5,64,'#e6dfc9');box(75,27.8,67,.35,.3,64,'#f0ead8');
      V.rooms.forEach((z,i)=>{
        for(const y of [18,23]) {box(81.04,y+1.5,z+3.3,.14,3,.5,'#466a5c');label('A'+(y===18?'1':'2')+(i+1),80.9,y+3.5,z+1,1.3,'#fff4ce','#294f47',-Math.PI/2);}
        for(let y=18.2;y<28;y+=.45)box(74.94,y,z-1.5,.08,.035,1,'#997554');
      });
      // Planters and benches stay outside the clear circulation routes.
      for(const [x,z] of [[31,91],[49,97],[99,83],[100,103]]) {
        box(x,18.3,z,4,.6,2,'#a69f8c');box(x,18.65,z,3.7,.1,1.7,'#564c35');
        for(let j=-1;j<=1;j++)box(x+j,19,z,.9,.65,1.1,j%2?'#5a7846':'#557a36');
        box(x,18.65,z+2.4,3.6,.25,.7,'#bcb6a7');for(const dx of [-1.3,1.3])box(x+dx,18.3,z+2.4,.3,.6,.65,'#aaa491');
      }
      // Three distinct tree silhouettes, high canopies and soft contact shadows.
      V.trees.forEach(([x,z,h,k])=>{
        const rng=G.rng(x*137+z);
        for(let i=0;i<13;i++){
          const a=i/13*Math.PI*2,r=1.8+rng()*2.8;
          box(x+Math.cos(a)*r,18+h-1+rng()*2.7,z+Math.sin(a)*r,2+rng()*2,1.7+rng()*2,2+rng()*2,['#537349','#41683c','#637f44'][k]);
        }
        const geo=new THREE.CircleGeometry(5,24);this.geometries.push(geo);
        const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0x263b25,transparent:true,opacity:.14,depthWrite:false}));
        m.rotation.x=-Math.PI/2;m.position.set(x,18.015,z);this.group.add(m);
      });
      // Street lamps and wires follow the street, not random scenery.
      for(const x of [16,44,84,112]){
        box(x,21.7,123,.18,7.4,.18,'#677273');box(x+.8,25.2,123,1.7,.12,.12,'#677273');
        box(x+1.45,25.1,123,.65,.15,.32,'#f8dfad');
        box(x,22,137,.25,8,.25,'#8b887a');
      }
      for(const z of [136.7,137,137.3])box(64,25.1,z,112,.045,.045,'#383b39');
      // Parked scooters: open space remains over three metres wide beside the gatehouse.
      for(const [x,z] of [[100,112],[103,112],[106,112]]) {
        box(x,18.45,z,.4,.8,1.8,'#262b2b');box(x,18.95,z,.6,.35,1.25,'#395d66');
        box(x,19.2,z+.2,.55,.15,.8,'#22292b');box(x,19.45,z-.65,.85,.08,.1,'#909993');
      }
      // ---- KHU PHỐ AN HÒA details
      if (V.shops) {
        const sign = (text, x, y, z, w, bg, rot) => { // small shop signboard (own little canvas, cheap)
          const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const c = cv.getContext('2d');
          c.fillStyle = bg; c.fillRect(0, 0, 256, 64); c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 3; c.strokeRect(4, 4, 248, 56);
          c.fillStyle = '#fff8e0'; c.font = 'bold 30px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 128, 34, 236);
          const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; this.textures.push(tex);
          const geo = new THREE.PlaneGeometry(w, w / 4); this.geometries.push(geo);
          const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, emissive: 0x222222, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = rot; this.group.add(m);
        };
        { // all shop signs in ONE canvas atlas + ONE merged mesh (was one texture + one draw call per sign)
          const cols = 4, rows = Math.ceil(V.shops.length / cols), cv = document.createElement('canvas'); cv.width = 1024; cv.height = 64 * rows; const c = cv.getContext('2d');
          const pos = [], uv = [], idx = [];
          V.shops.forEach(([x, y, z, rot, w, text, bg], i) => {
            const ox = (i % cols) * 256, oy = Math.floor(i / cols) * 64;
            c.fillStyle = bg; c.fillRect(ox, oy, 256, 64); c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 3; c.strokeRect(ox + 4, oy + 4, 248, 56);
            c.fillStyle = '#fff8e0'; c.font = 'bold 30px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, ox + 128, oy + 34, 236);
            const h = w / 4, cs = Math.cos(rot), sn = Math.sin(rot), b = pos.length / 3;
            for (const [lx, ly] of [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) pos.push(x + lx * cs, y + ly, z - lx * sn);
            const u0 = ox / 1024, u1 = (ox + 256) / 1024, v0 = 1 - (oy + 64) / cv.height, v1 = 1 - oy / cv.height;
            uv.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
          });
          const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; this.textures.push(tex);
          const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals(); this.geometries.push(geo);
          this.group.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, emissive: 0x222222, side: THREE.DoubleSide })));
        }
        label('CHỢ AN HÒA', 80, 23.6, 150.9, 9, '#fff1c8', '#8a2418', Math.PI);
        label('ĐÌNH AN HÒA', 112.5, 23.5, 206.9, 8, '#ffd76a', '#7a1a12', Math.PI);
        label('CÀ PHÊ VỈA HÈ', 70.5, 20.2, 206.9, 4, '#fff4dd', '#5a3a22', Math.PI);
        label('CÔNG VIÊN AN HÒA', 14.5, 19.4, 206.9, 5, '#f2ffe6', '#2f6a35', Math.PI);
        label('KHU PHỐ AN HÒA', 64, 21.6, 138.9, 6, '#ffffff', '#1d4f8a', Math.PI);
        // electric poles with a crossbar, a street lamp and the sagging bundle of wires between neighbours
        const wire = [];
        const byLine = new Map(); for (const p of V.poles) { if (!byLine.has(p[1])) byLine.set(p[1], []); byLine.get(p[1]).push(p); }
        for (const [z, list] of byLine) {
          for (const [x] of list) { box(x, 21.8, z, .26, 7.6, .26, '#7d7a70'); box(x, 25.2, z, .14, .14, 2.2, '#5f5c55'); box(x, 24.2, z + .55, .55, .5, .45, '#4a4f4a'); box(x, 23.2, z - .7, .5, .14, .5, '#f8dfad'); }
          list.sort((a, b) => a[0] - b[0]);
          for (let i = 0; i < list.length - 1; i++) for (const dz of [-0.9, -0.3, 0.3, 0.9]) {
            const a = list[i][0], b = list[i + 1][0], n = 8;
            for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, s = t => 25.2 - Math.sin(t * Math.PI) * (0.9 + Math.abs(dz) * 0.3); wire.push(a + (b - a) * t0, s(t0), z + dz, a + (b - a) * t1, s(t1), z + dz); }
          }
        }
        { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); this.geometries.push(geo); this.group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x1e2020 }))); }
        // parked scooters (seat colour varies), market umbrellas, park benches, café stools + low tables, red lanterns
        const seat = ['#7a1f1f', '#1f3f7a', '#2a2a2e', '#7a6a1f', '#e8e2d0'];
        V.scooters.forEach(([x, z, r], i) => { box(x, 18.45, z, .4, .8, 1.8, '#262b2b', r); box(x, 18.95, z, .6, .35, 1.25, seat[i % seat.length], r); box(x, 19.45, z, .1, .5, .1, '#909993', r); box(x, 19.7, z, .85, .08, .1, '#909993', r); });
        for (const [x, z, col] of V.umbrellas) { box(x, 19.4, z, .1, 2.8, .1, '#d8d2c2'); box(x, 20.85, z, 2.6, .12, 2.6, col); box(x, 20.7, z, 2.9, .1, 2.9, col); }
        for (const [x, z, r] of V.benches) { box(x, 18.45, z, 2.4, .12, .7, '#b8b2a2', r); for (const dx of [-1, 1]) box(x + dx * Math.cos(r), 18.2, z, .2, .4, .6, '#8a8577', r); }
        V.stools.forEach(([x, z], i) => { box(x, 18.3, z, .7, .6, .7, i % 2 ? '#1f6fbf' : '#c22a24'); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1]]) box(x + dx * .9, 18.18, z + dz * .9, .38, .36, .38, ['#c22a24', '#1f6fbf', '#e8c22a'][(i + dx + 1) % 3]); });
        for (const [x, y, z] of V.redLanterns) { box(x, y, z, .5, .6, .5, '#d0281e'); box(x, y + .38, z, .3, .1, .3, '#e2b23a'); box(x, y - .38, z, .2, .12, .2, '#e2b23a'); }
        this.townLight = new THREE.PointLight(0xffb070, 0.8, 14); this.townLight.position.set(112.5, 21, 238); this.group.add(this.townLight); // warm glow in the đình
      }
      // ---- SURROUNDINGS (backdrop, not walkable): ground ring, streets and canal running on, more city blocks to the
      // west/east, rice paddies and hills to the north, houses across the canal. Same-colour boxes share one draw call.
      {
        const WX = V.WX, WZ = V.WZ, S = 900, R = G.rng(9090);
        const plane = (x0, z0, x1, z1, y, col, op) => { if (op) { const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0); this.geometries.push(geo); const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial(Object.assign({ color: col }, op))); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); this.group.add(m); return m; }
          box((x0 + x1) / 2, y - 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, '#' + new THREE.Color(col).getHexString()); }; // opaque strips share the colour batches
        { // ground ring around the voxel map (hole = playable area), grass with a soft noise texture
          const sh = new THREE.Shape(); sh.moveTo(-S, -S); sh.lineTo(WX + S, -S); sh.lineTo(WX + S, WZ + S); sh.lineTo(-S, WZ + S); sh.lineTo(-S, -S);
          const hole = new THREE.Path(); hole.moveTo(0, 0); hole.lineTo(0, WZ); hole.lineTo(WX, WZ); hole.lineTo(WX, 0); hole.lineTo(0, 0); sh.holes.push(hole);
          const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'); c.fillStyle = '#ffffff'; c.fillRect(0, 0, 64, 64); for (let k = 0; k < 600; k++) { const v = 200 + Math.floor(R() * 55); c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.floor(R() * 64), Math.floor(R() * 64), 2, 2); }
          const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace; this.textures.push(tex);
          const geo = new THREE.ShapeGeometry(sh); const uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 16, p.getY(i) / 16); this.geometries.push(geo);
          const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x6f9a52, map: tex })); m.rotation.x = Math.PI / 2; m.position.y = 18.0; m.material.side = THREE.DoubleSide; this.group.add(m);
        }
        // streets and the canal carry on out of the map (asphalt + pavements + lane marks, water strip)
        for (const [a, b] of [[-S, 0], [WX, WX + S]]) {
          plane(a, 121, b, 138, 18.02, 0x9a968c); plane(a, 125, b, 134, 18.03, 0x3c3f43);
          plane(a, 199, b, 207, 18.02, 0x9a968c); plane(a, 200, b, 206, 18.03, 0x3c3f43);
          plane(a, 260, b, 263, 18.02, 0x9a968c); plane(a, 263, b, 270, 17.2, 0x4f7f86, { transparent: true, opacity: 0.92 });
          for (let x = a + 4; x < b; x += 10) { box(x, 18.04, 129.5, 4, .02, .25, '#e6e1d3'); box(x, 18.04, 203, 4, .02, .25, '#e6e1d3'); }
        }
        // more tube-house blocks along the streets on both sides (west x<0, east x>WX), varied heights and colours
        const COL = ['#e8c95a', '#e9e4d4', '#7fa3c9', '#8fbf7a', '#d98a5a', '#c9b48a', '#b5523f', '#f2f0e8'], WIN = '#3b4a55', ROOF = '#8a8378';
        const blockRow = (xa, xb, zf, dir) => { let x = xa; while ((xb - x) * Math.sign(xb - xa) > 0) {
          const wd = 4 + Math.floor(R() * 3), h = 6 + Math.floor(R() * 4) * 4, d = 12, cx = x + Math.sign(xb - xa) * wd / 2, cz = zf + dir * d / 2, col = COL[Math.floor(R() * COL.length)];
          box(cx, 18 + h / 2, cz, wd - 0.1, h, d, col); box(cx, 18 + h + 0.25, cz, wd - 0.1, 0.5, d, ROOF);
          for (let f = 1; f * 4 < h; f++) box(cx, 18 + f * 4 + 1.6, zf - dir * 0.02, wd - 1.4, 1.2, 0.06, R() < 0.3 ? '#f4d98a' : WIN);     // windows
          box(cx, 19.3, zf - dir * 0.05, wd - 1.2, 2.4, 0.08, '#2c2f33');                                                                  // shopfront
          x += Math.sign(xb - xa) * wd; } };
        for (const [a, b] of [[-2, -260], [WX + 2, WX + 260]]) { blockRow(a, b, 139.5, 1); blockRow(a, b, 120.5, -1); blockRow(a, b, 207.5, 1); blockRow(a, b, 198.5, -1); blockRow(a, b, 259.5, -1); }
        // across the canal: a row of houses facing the water, then the town carries on
        blockRow(-120, WX + 120, 273.5, 1); for (let z = 300; z < 520; z += 34) blockRow(-200, WX + 200, z, 1);
        // north (behind the campus): rice paddies with dykes, a few huts, palms, then hills on the horizon
        for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) { const x0 = -180 + i * 54, z0 = -26 - j * 30; plane(x0, z0 - 28, x0 + 52, z0, 18.01, [0x7fae4a, 0x96b84e, 0x6e9e42, 0xb2b65a][(i + j) % 4]); }
        for (let k = 0; k < 40; k++) { const x = -180 + R() * 480, z = -20 - R() * 120; box(x, 21, z, .5, 6, .5, '#7a5a3a'); box(x, 24.2, z, 3.2, .5, 3.2, '#4f8a3a'); }
        for (let k = 0; k < 14; k++) { const x = -220 + k * 45 + R() * 20, z = -220 - R() * 80, s = 40 + R() * 50; box(x, 18 + s * 0.3, z, s, s * 0.6, s * 0.8, ['#4d7a4a', '#5a8650', '#456f46'][k % 3], R()); }
        // trees scattered along the ring (east/west lawns between the streets)
        for (let k = 0; k < 80; k++) { const side = R() < 0.5, x = side ? -8 - R() * 60 : WX + 8 + R() * 60, z = 156 + R() * 38; if (R() < 0.5) continue; box(x, 20.5, z, .7, 5, .7, '#6b4a2a'); box(x, 24, z, 3.6, 3, 3.6, ['#537349', '#41683c', '#637f44'][k % 3]); }
      }
      // Underground consoles, servers, pipes and restrained blue lighting.
      for(const x of [31,33,35]){box(x,6.5,45.95,1.4,.8,.15,'#306e82');box(x,6.5,46.04,1,.48,.03,'#7ac5cd');}
      for(const x of [29.95,47.04])for(const z of [46.5,50.5,54.5,58.5])for(let y=5.5;y<8;y+=.4)box(x,y,z,.08,.12,.6,'#73abb5');
      box(23,8.4,57,.2,.2,18,'#637882');box(35,8.5,57,24,.2,.2,'#637882');
      // ---- surveillance room: cork evidence board (west wall), monitor bezels (south wall), red string, sign
      box(54.06,5.7,84,.1,3.4,15,'#8a6a44'); box(54.04,5.7,84,.06,3.6,15.3,'#4b3524');
      for(let i=0;i<5;i++){const x=56.6+i*4;box(x,5.25,92.92,3.6,2.4,.12,'#15191c');box(x,3.9,92.6,.3,.6,.3,'#15191c');}
      label('PHÒNG QUAN SÁT — HỒ SƠ: DÔN & LÔN',65,8.2,74.92,9,'#ff7a6a','#1a0d0e',Math.PI);
      label('CẤM VÀO',60,6.5,73.9,2.2,'#ffd23a','#3a1010',Math.PI);
      this.photoSlots=[]; // [x,y,z,rotY,w,h,photoIndex,frame]
      const pins=[[80.5,6.6],[83.5,6.5],[86.6,6.7],[89.4,6.4],[79.6,4.7],[82.6,4.6],[85.8,4.8],[88.9,4.6]];
      pins.forEach(([z,y],i)=>this.photoSlots.push([54.16,y,z,Math.PI/2,2.3,1.72,i%6,true]));
      for(let i=0;i<5;i++)this.photoSlots.push([56.6+i*4,5.25,92.84,Math.PI,3.3,2.15,[0,2,4,1,3][i],false]);
      { const pts=[]; for(const [a,b] of [[0,1],[1,2],[2,3],[4,5],[5,6],[0,5],[2,6],[3,7],[1,4]]) pts.push(54.25,pins[a][1]+0.95,pins[a][0],54.25,pins[b][1]+0.95,pins[b][0]);
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));this.geometries.push(geo);
        this.group.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0xd0201a}))); }   // red string between pins
      for(const [z,y] of pins) box(54.26,y+0.95,z,.08,.12,.12,'#e02a20');
      for(const [col,list] of batches){
        const geo=new THREE.BoxGeometry(1,1,1),mat=new THREE.MeshLambertMaterial({color:col});
        this.geometries.push(geo);this.materials.set(col,mat);
        const mesh=new THREE.InstancedMesh(geo,mat,list.length);
        list.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
        this.group.add(mesh);
      }
      // Moving car is used only in the travel cinematic.
      this.car=new THREE.Group();
      for(const [w,h,d,x,y,z,col] of [[2,.65,4,0,.65,0,'#283e49'],[1.7,.7,2,0,1.25,0,'#49636b'],[1.6,.4,.08,0,1.35,1.04,'#8da9ab']]){
        const geo=new THREE.BoxGeometry(w,h,d),mat=new THREE.MeshLambertMaterial({color:col});this.geometries.push(geo);
        const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);this.car.add(m);
      }
      this.car.position.set(64,18,129);this.car.rotation.y=Math.PI/2;this.group.add(this.car);this.car.visible=false;
      // photo planes (evidence board = polaroids, monitors = glowing screens); textures are filled by makePhotos()
      this.photoTex=[]; for(let i=0;i<6;i++){const c=document.createElement('canvas');c.width=320;c.height=240;const x=c.getContext('2d');x.fillStyle='#101418';x.fillRect(0,0,320,240);x.fillStyle='#3a4a50';x.font='bold 22px monospace';x.fillText('NO SIGNAL',96,126);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;this.textures.push(t);this.photoTex.push({c,t});}
      for(const [x,y,z,rot,w,h,k,frame] of this.photoSlots){
        if(frame){const fg=new THREE.PlaneGeometry(w+0.22,h+0.42);this.geometries.push(fg);const f=new THREE.Mesh(fg,new THREE.MeshLambertMaterial({color:0xf2eee2}));f.position.set(x-0.015,y-0.08,z);f.rotation.set(0,rot,(k%3-1)*0.05);this.group.add(f);}
        const geo=new THREE.PlaneGeometry(w,h);this.geometries.push(geo);
        const mat=frame?new THREE.MeshLambertMaterial({map:this.photoTex[k].t}):new THREE.MeshBasicMaterial({map:this.photoTex[k].t,color:0xb8d8d0});
        const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(0,rot,frame?(k%3-1)*0.05:0);this.group.add(m);
      }
      this.screenLight=new THREE.PointLight(0x7fd0c8,0.9,9);this.screenLight.position.set(65,5.5,91);this.group.add(this.screenLight);
      game.scene.add(this.group);this.group.visible=false;
    }
    show(on) { this.group.visible=on; }
    // Surveillance photos of the four friends in Part 1, taken with the real Part 1 character models in a small
    // village set (rendered once off-screen, read back, then aged with a CCTV overlay: REC, camera, timestamp, scanlines).
    makePhotos() {
      if (this.photosDone) return; this.photosDone = true;
      const g = this.game, R = g.renderer, W = 320, H = 240, rt = new THREE.WebGLRenderTarget(W, H); rt.texture.colorSpace = THREE.SRGBColorSpace;
      const sc = new THREE.Scene(); sc.background = new THREE.Color('#8ec9f5');
      sc.add(new THREE.HemisphereLight(0xffffff, 0x6b5a45, 2.1)); const sun = new THREE.DirectionalLight(0xfff1dd, 2.2); sun.position.set(-6, 12, 8); sc.add(sun);
      const L = c => new THREE.MeshLambertMaterial({ color: c }), tmp = [];
      const blk = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), L(c)); m.position.set(x, y, z); sc.add(m); tmp.push(m); return m; };
      blk(60, 1, 60, '#6aa84f', 0, -0.5, 0); blk(3, 1.02, 60, '#c9a777', 0, -0.49, 0);                                    // grass + dirt path
      blk(6, 4, 5, '#c9a26b', -5, 2, -9); blk(6.6, 1.2, 5.6, '#a33b2a', -5, 4.6, -9); blk(1.2, 2.2, 0.2, '#5b3a1e', -5, 1.1, -6.45);  // house
      for (const [x, z] of [[6, -10], [9, -6], [-11, -4]]) { blk(0.8, 3, 0.8, '#6b4a2a', x, 1.5, z); blk(3.4, 3, 3.4, '#4f8a3a', x, 4.2, z); }   // trees
      blk(5, 0.6, 3, '#d9c24f', 7, 0.3, 2); for (let i = 0; i < 6; i++) blk(0.4, 0.9, 0.4, '#6fae3a', 5.2 + (i % 3) * 1.6, 1.05, 1.2 + Math.floor(i / 3) * 1.4); // crops
      const chars = { don: new G.Character('don', {}), lon: new G.Character('lon', {}), nhon: new G.Character('nhon', {}), chon: new G.Character('chon', {}) };
      chars.lon.setSword && chars.lon.setSword('stone');
      for (const k in chars) { sc.add(chars[k].root); chars[k].root.visible = false; }
      const shots = [
        { who: { don: [-1.1, 0, 0.3, 'celebrate'], lon: [1.1, 0, -0.3, 'celebrate'] }, cam: [1.2, 1.9, 5.2], look: [0, 1.15, 0], cap: 'CAM 01 · LÀNG KHỞI ĐẦU', t: 'NGÀY 01  09:14:52', ring: 'lon' },
        { who: { nhon: [-1.0, 0, 0.4, 'talk'], chon: [1.0, 0, -0.4, 'celebrate'] }, cam: [-1.4, 1.9, 5.0], look: [0, 1.15, 0], cap: 'CAM 03 · BỘ LẠC', t: 'NGÀY 04  16:02:11', ring: 'chon' },
        { who: { don: [-2.7, 0, 0, 'celebrate'], lon: [-0.9, 0, 0.3, 'celebrate'], nhon: [0.9, 0, 0.3, 'celebrate'], chon: [2.7, 0, 0, 'celebrate'] }, cam: [0, 2.3, 7.6], look: [0, 1.1, 0], cap: 'CAM 07 · QUẢNG TRƯỜNG', t: 'NGÀY 08  18:47:30' },
        { who: { lon: [0.6, 0, 0, 'attack', 2.4], don: [-1.8, 0, -1, 'talk', 0.8] }, cam: [3.2, 1.9, 4.6], look: [-0.4, 1.1, 0], cap: 'CAM 02 · ĐẤU TRƯỜNG', ring: 'don', t: 'NGÀY 06  11:20:05' },
        { who: { don: [6, 0, 4.5, 'celebrate', Math.PI * 0.85], chon: [8.2, 0, 4.2, 'talk', -Math.PI * 0.9] }, cam: [4.6, 2.5, 9.2], look: [7, 1.0, 3.6], cap: 'CAM 05 · RUỘNG HẠNH & PHÚC', t: 'NGÀY 09  07:31:44' },
        { who: { lon: [0, 0, 0, 'idle'] }, cam: [0.3, 1.72, 2.3], look: [0, 1.5, 0], cap: 'ĐỐI TƯỢNG: LÔN', t: 'ẢNH ZOOM  ×8', ring: 'lon', big: true }
      ];
      const cam = new THREE.PerspectiveCamera(48, W / H, 0.1, 200), px = new Uint8Array(W * H * 4), prevRT = R.getRenderTarget();
      shots.forEach((s, i) => {
        for (const k in chars) chars[k].root.visible = false;
        for (const k in s.who) { const [x, y, z, anim, yaw] = s.who[k], c = chars[k]; c.root.visible = true; c.root.position.set(x, y, z); c.face(yaw == null ? 0 : yaw, true); c.setAnim(anim === 'attack' ? 'idle' : anim); if (anim === 'attack') c.trigger('attack', 0.32); for (let f = 0; f < (anim === 'attack' ? 5 : 14); f++) c.update(1 / 30, 0); }
        cam.position.set(...s.cam); cam.lookAt(...s.look); R.setRenderTarget(rt); R.render(sc, cam); R.readRenderTargetPixels(rt, 0, 0, W, H, px);
        const { c: cv } = this.photoTex[i], x = cv.getContext('2d'), img = x.createImageData(W, H);
        for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const si = ((H - 1 - yy) * W + xx) * 4, di = (yy * W + xx) * 4, l = px[si] * 0.3 + px[si + 1] * 0.59 + px[si + 2] * 0.11;
          img.data[di] = l * 0.55 + px[si] * 0.35; img.data[di + 1] = l * 0.6 + px[si + 1] * 0.38; img.data[di + 2] = l * 0.5 + px[si + 2] * 0.3; img.data[di + 3] = 255; } // faded CCTV colour
        x.putImageData(img, 0, 0);
        x.fillStyle = 'rgba(0,0,0,0.13)'; for (let yy = 0; yy < H; yy += 3) x.fillRect(0, yy, W, 1);                                     // scanlines
        const vg = x.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
        x.font = 'bold 15px monospace'; x.fillStyle = '#ff3a2a'; x.beginPath(); x.arc(16, 16, 5, 0, 7); x.fill(); x.fillText('REC', 26, 21);
        x.fillStyle = '#e8f0e0'; x.textAlign = 'right'; x.fillText(s.cap, W - 8, 21); x.textAlign = 'left'; x.fillText('PHẦN 1 · ' + s.t, 8, H - 10);
        if (s.ring) { const c = chars[s.ring], hp = c.root.position.clone().add(new THREE.Vector3(0, 1.55, 0)).project(cam); x.strokeStyle = '#ff2a20'; x.lineWidth = 3; x.beginPath(); x.ellipse((hp.x * 0.5 + 0.5) * W, (-hp.y * 0.5 + 0.5) * H, s.big ? 84 : 26, s.big ? 96 : 30, 0, 0, 7); x.stroke(); } // circle the target's head
        this.photoTex[i].t.needsUpdate = true;
      });
      R.setRenderTarget(prevRT); rt.dispose();
      for (const k in chars) chars[k].dispose(); for (const m of tmp) { m.geometry.dispose(); m.material.dispose(); }
    }
    // per frame (Vietnam world): photos are made once the faces have loaded; first entry into the room plays a discovery scene
    update(dt) {
      const g = this.game, S = G.VIETNAM.surveil, p = g.player.pos;
      this.t = (this.t || 0) + dt; if (!this.photosDone && this.t > 1.5) this.makePhotos();
      if ((this._cullT = (this._cullT || 0) - dt) <= 0) { this._cullT = 0.4; const c = g.camera.position; const near = []; for (const n of g.npcs.list) if (n.vn) { const d2 = G.dist2(n.pos.x, n.pos.z, c.x, c.z); n.visible = false; if (d2 < 1024 && Math.abs(n.pos.y - p.y) < 12) near.push([d2, n]); } near.sort((a, b) => a[0] - b[0]); for (let i = 0; i < Math.min(8, near.length); i++) near[i][1].visible = true; } // only the 8 nearest people within 32 m are drawn (25 meshes each)
      if (this.screenLight) this.screenLight.intensity = 0.8 + Math.sin(this.t * 7) * 0.08 + (Math.random() < 0.02 ? -0.4 : 0); // flickering screens
      const inRoom = p.x > S.x0 && p.x < S.x1 && p.z > S.z0 && p.z < S.z1 && p.y < S.y1;
      const flags = g.state && g.state.worldFlags; if (!inRoom || !flags || flags.vnSurveillance || g.cutscene.active) return;
      flags.vnSurveillance = true; this.makePhotos();
      g.cutscene.play([
        { cam: { pos: [62, 5.2, 79], look: [54.2, 5.6, 84.5] } },
        { cam: { pos: [58.5, 5.4, 82.5], look: [54.2, 5.7, 84.5] }, dur: 3 },
        { say: [
          { s: 'lon', t: 'Cái gì đây... ảnh của tụi mình?!' },
          { s: 'lon', t: 'Đây là hồi ở Làng Khởi Đầu. Tao với Dôn... cả Nhôn với Chôn đang chơi nữa.' },
          { s: 'narrator', t: 'Hàng chục tấm ảnh chụp lén, ghi số camera và giờ giấc cẩn thận. Dây đỏ nối từ mặt người này sang người kia.' }
        ] },
        { cam: { pos: [65, 5.4, 85], look: [65, 5.2, 93] }, dur: 2.5 },
        { say: [
          { s: 'narrator', t: 'Trên màn hình, những đoạn ghi hình từ Phần 1 vẫn đang phát lại. Có kẻ đã theo dõi cả nhóm từ rất lâu — từ trước cả chuyến phiêu lưu đầu tiên.' },
          { s: 'lon', t: 'Ai đã nhìn tụi mình suốt thời gian đó...? Phải báo cho mọi người ngay.' }
        ] }
      ], () => { g.ui.questBanner('PHÁT HIỆN', 'Phòng quan sát bí mật dưới sân trường', true); g.saveNow('vnSurveillance'); });
    }
  };
  // ================================================================== PEOPLE of the campus and Khu phố An Hòa
  // Ordinary daily life — nobody here has ever heard the name Salaza. NPCs reuse the shared Character rig (low LOD),
  // wander inside bounds with the navigation system, and are hidden beyond ~60 m (VietnamDetails.update).
  const LINES = {
    student: ['Chiều nay thi Kỹ thuật điện, tao chưa ôn chữ nào hết.', 'Căng tin hôm nay có bánh mì thịt nướng đó, đi sớm kẻo hết!', 'Anh là sinh viên mới hả? Phòng A23 ở tầng hai dãy hành lang.', 'Thầy dạy Cơ khí khó tính lắm, đi trễ là bị điểm danh vắng.', 'Cuối tuần lớp mình đi phụ chợ An Hòa, vui lắm.', 'Wifi thư viện yếu quá, tải tài liệu mãi không xong.', 'Mai nghỉ học, tụi mình ra quán cà phê vỉa hè ngồi đi.', 'Đồ án nhóm tui còn thiếu cái mô hình, tối nay thức trắng rồi.'],
    girl: ['Hôm nay thứ Hai nên tụi mình mặc áo dài đó.', 'Bạn ơi, nhà khách là toà nhà màu vàng kia kìa.', 'Mình đang tìm phòng thí nghiệm, bạn biết ở đâu không?', 'Chiều nay có buổi tập văn nghệ ở sân trường nha.'],
    teacher: ['Em nhớ nộp đồ án trước thứ Sáu nhé.', 'Dãy hành lang mới được sửa lại năm ngoái, giờ khang trang hơn nhiều.', 'Phòng kỹ thuật cạnh sân là khu hạn chế, sinh viên không được vào.', 'Ra trường rồi nhớ quay về thăm thầy cô nghe.'],
    guard: ['Giờ ra vào: 6 giờ sáng đến 10 giờ tối nghe.', 'Xe máy để ở bãi phía đông, đừng đậu trước cổng.', 'Dạo này hay có xe tải chở thiết bị vào ban đêm, chắc nhà trường lắp máy mới.', 'Tui gác cổng trường này mười lăm năm rồi đó.'],
    vendor: ['Mua gì đi con, rau mới hái sáng nay!', 'Cá tươi đây, cá tươi đây!', 'Cuối tuần chợ đông lắm, tới sớm mới có đồ ngon.', 'Trái cây ngọt lắm, cô bớt cho nè.', 'Bún riêu nóng hổi, ăn một tô không con?'],
    keeper: ['Vào xem đi anh, hàng mới về.', 'Tiệm mở tới khuya, có gì cứ ghé.', 'Hôm nay ế quá trời, mua giùm cái gì đi.', 'Xe hư hả? Để đó tui coi cho.'],
    cafe: ['Một ly cà phê sữa đá, ngồi vỉa hè ngắm phố là nhất.', 'Trưa nay nóng quá trời.', 'Ông có coi trận bóng tối qua không? Hay dữ!', 'Ngồi đây riết rồi quen mặt hết cả phố.'],
    kid: ['Anh ơi chơi đá cầu không?', 'Hồ này có cá vàng đó, mà mẹ không cho lại gần.', 'Em được mười điểm toán nè!', 'Chiều nào em cũng ra công viên chơi.'],
    elder: ['Đình An Hòa này có từ thời ông cố tôi đó con.', 'Rằm tháng này làng làm lễ, nhớ ghé nghe con.', 'Trẻ bây giờ đi đâu cũng cầm điện thoại.', 'Hồi xưa chỗ trường học là cánh đồng, giờ khác hết rồi.'],
    walker: ['Khu phố này yên bình lắm.', 'Đi chợ sớm cho rẻ.', 'Coi chừng xe máy nghe!', 'Tối nay có chiếu phim ở công viên đó.', 'Kênh này trước đây bơi được, giờ thì thôi.']
  };
  G.vietnamPeople = function (game) {
    const g = game, R = G.rng(777), V = G.VIETNAM, hair = ['#1a1410', '#2a1d14', '#3a2618', '#1a1a1a'], skins = ['#e0b08c', '#d6a77f', '#c8946a', '#e8c09a'];
    let n = 0;
    const person = (kind, name, shirt, pants, acc, pos, mode, extra) => {
      extra = extra || {};
      const c = new G.Character('villager', { name, lod: 'low', override: { name, color: shirt, skin: skins[Math.floor(R() * skins.length)], crop: null, face: null, pants, acc,
        draw: { hair: hair[Math.floor(R() * hair.length)], mouth: R() < 0.6 ? 'smile' : 'grin', brows: R() < 0.5, cheeks: R() < 0.4 } } });
      if (extra.scale) c.root.scale.setScalar(extra.scale);
      const id = 'vn' + (n++), lines = LINES[kind];
      const npc = g.npcs.add(id, c, { x: pos[0], y: pos[1], z: pos[2] }, Object.assign({ mode: mode || 'wander', wanderR: extra.r || 4, yaw: extra.yaw || 0, speed: extra.speed || 1.6,
        onTalk: () => g.dialogue.start([{ s: id, t: lines[Math.floor(Math.random() * lines.length)] }]) }, extra.bounds ? { bounds: extra.bounds } : {}));
      npc.vn = true; if (extra.anim) { npc.baseAnim = extra.anim; c.setAnim(extra.anim); } return npc;
    };
    const SM = ['Minh', 'Tuấn', 'Huy', 'Khoa', 'Phúc', 'Nam', 'Long', 'Bảo'], SF = ['Lan', 'Mai', 'Thảo', 'Ngọc', 'Hương', 'Vy'];
    // campus: students in uniform (white shirt, navy trousers; girls in white áo dài), teachers, the gate guard
    const court = [30, 70, 72, 110];
    for (let i = 0; i < 7; i++) person('student', 'SV ' + SM[i % SM.length], '#f4f4f0', '#1f2a4a', null, [34 + R() * 36, 18, 72 + R() * 36], 'wander', { bounds: court, r: 6 });
    for (let i = 0; i < 4; i++) person('girl', 'SV ' + SF[i], '#f6f4ee', '#f6f4ee', 'villager', [34 + R() * 36, 18, 72 + R() * 36], 'wander', { bounds: court, r: 5 });
    for (let i = 0; i < 3; i++) person('student', 'SV ' + SM[(i + 3) % SM.length], '#f4f4f0', '#1f2a4a', null, [77.5, 18, 44 + i * 18], 'wander', { bounds: [76, 38, 79.5, 98], r: 8 });
    for (let i = 0; i < 2; i++) person(i ? 'girl' : 'student', 'SV ' + (i ? SF[4] : SM[6]), '#f6f4ee', i ? '#f6f4ee' : '#1f2a4a', i ? 'villager' : null, [77.5, 23, 50 + i * 24], 'wander', { bounds: [76, 38, 79.5, 96], r: 6 });
    [[49, 104, 0.9], [51.5, 105.5, -2.2], [50.2, 106.8, Math.PI]].forEach(([x, z, yaw], i) => person(i === 1 ? 'girl' : 'student', 'SV ' + (i === 1 ? SF[5] : SM[i + 4]), '#f4f4f0', i === 1 ? '#f6f4ee' : '#1f2a4a', i === 1 ? 'villager' : null, [x, 18, z], 'idle', { yaw, anim: 'talk' }));
    person('teacher', 'Thầy Hoàng', '#33415e', '#2a2f3a', 'suit', [46, 18, 70], 'idle', { yaw: 0 });
    person('teacher', 'Cô Diệu', '#8a3a4a', '#2a2a30', 'suit', [77.5, 18, 70], 'wander', { bounds: [76, 40, 79.5, 96], r: 10 });
    person('guard', 'Bác bảo vệ', '#6a6a44', '#3a3a2a', 'cap', [82.5, 18, 112.5], 'idle', { yaw: -Math.PI / 2 });
    // market: vendors behind the stall rows (nón lá + skirt), shoppers in the hall, outdoor stalls
    let k = 0; for (const xa of [70, 86]) for (const z of [154, 162, 170, 178]) if (k++ % 2 === 0 || xa === 86) person('vendor', ['Cô Ba', 'Bà Sáu', 'Chị Tư', 'Cô Năm', 'Bà Bảy', 'Chị Hai'][k % 6], ['#c94a4a', '#4a7ac9', '#6aa04a', '#d9a03a'][k % 4], '#2a2a30', 'straw', [xa + 1.5, 18, z + 2.5], 'idle', { yaw: Math.PI });
    for (let i = 0; i < 4; i++) person('walker', 'Người đi chợ', ['#9a6a4a', '#4a6a8a', '#7a4a7a', '#5a7a4a'][i], '#3a3530', null, [76 + R() * 8, 18, 156 + R() * 26], 'wander', { bounds: [75, 152, 85, 184], r: 6 });
    // shopkeepers standing in some of the open shops
    (V.shops || []).forEach(([x, y, z, rot], i) => { if (i % 6) return; const dir = rot === Math.PI ? 1 : -1; person('keeper', 'Chủ tiệm', ['#4a6a8a', '#8a5a3a', '#3a7a5a', '#7a3a5a'][i % 4], '#2a2a30', null, [x, 18, z + dir * 4.5], 'idle', { yaw: dir > 0 ? Math.PI : 0 }); });
    // café corner customers, kids at the park, elders at the đình, people strolling the streets and the canal
    for (const [x, z, yaw] of [[68.5, 210.5, 1.2], [71, 211.5, -1.6], [69.5, 213, 3], [72.5, 214, -2.4]]) person('cafe', 'Khách quán', ['#5a5a6a', '#8a6a4a', '#4a7a7a', '#7a5a5a'][Math.floor(R() * 4)], '#2e2e34', null, [x, 18, z], 'idle', { yaw });
    for (let i = 0; i < 4; i++) person('kid', ['Bé Bin', 'Bé Na', 'Bé Tí', 'Bé Su'][i], ['#e05a3a', '#3a8ae0', '#e0c03a', '#5ac05a'][i], '#2a3a6a', null, [8 + R() * 14, 18, 208 + R() * 12], 'wander', { bounds: [2, 207, 28, 221], r: 6, scale: 0.72, speed: 2.4 });
    person('elder', 'Ông Tư', '#e8e0d0', '#3a3a3a', null, [112.5, 18, 236], 'idle', { yaw: Math.PI, anim: 'talk' });
    person('elder', 'Bà Chín', '#5a4a6a', '#2a2a2a', 'villager', [104, 18, 214], 'wander', { bounds: [100, 211, 125, 225], r: 6, speed: 1.0 });
    for (let i = 0; i < 4; i++) person('walker', 'Người đi đường', ['#6a8aa0', '#a06a5a', '#5a8a5a', '#8a7a5a'][i], '#2e3038', null, [10 + i * 30, 18, 138.6], 'wander', { bounds: [4, 138.2, 124, 139.6], r: 14 });
    for (let i = 0; i < 2; i++) person('walker', 'Người tập thể dục', ['#e0e0e0', '#3a6aa0'][i], '#2a2a2a', null, [30 + i * 50, 18, 261], 'wander', { bounds: [4, 260.3, 124, 261.6], r: 16 });
    for (let i = 0; i < 2; i++) person('walker', 'Người đi đường', ['#9a7a5a', '#5a7a9a'][i], '#2e3038', null, [40 + i * 40, 18, 206.4], 'wander', { bounds: [4, 206.1, 124, 206.8], r: 12 });
    return n;
  };
  const townArea = p => p.z>=262?'Bờ kênh An Hòa':p.x>=66&&p.x<=95&&p.z>=140&&p.z<=198?'Chợ An Hòa':p.x<=29.9&&p.z>=207&&p.z<=259?'Công viên An Hòa':p.x>=98&&p.z>=207&&p.z<=259?'Đình An Hòa':p.x>=66&&p.x<76&&p.z>=207&&p.z<=220?'Cà phê vỉa hè':p.z>=199&&p.z<=206?'Đường ngang An Hòa':[[30,33],[62,66],[95,98]].some(([a,b])=>p.x>=a&&p.x<b)?'Hẻm An Hòa':'Khu phố An Hòa';
  G.vietnamAreaAt = p => p.y<14 && V.surveil && p.x>V.surveil.x0 && p.x<V.surveil.x1 && p.z>V.surveil.z0-1 && p.z<V.surveil.z1 ? 'Phòng quan sát bí mật' : p.y<14?'Căn cứ ngầm — khu vực chưa hé lộ':p.z>137?townArea(p):p.z>120?'Đường phố Việt Nam':p.x>73&&p.z<104?'Dãy hành lang Đai Nồng':p.z<70&&p.x<62?'Nhà khách hai tầng':'Sân trường Đai Nồng';
})();
