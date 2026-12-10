// textures.js — procedural 16x16 pixel-art atlas (no external assets)
'use strict';
(function () {
  const T = 16, N = 16; // tile size, tiles per row
  const SIZE = T * N;

  function hex(c) { return [(c >> 16) & 255, (c >> 8) & 255, c & 255]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  G.buildAtlas = function () {
    const cv = document.createElement('canvas');
    cv.width = cv.height = SIZE;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(SIZE, SIZE);
    const D = img.data;
    let tile = 0, R = Math.random;
    function px(x, y, c, a) {
      if (x < 0 || y < 0 || x >= T || y >= T) return;
      const tx = (tile % N) * T + x, ty = Math.floor(tile / N) * T + y;
      const i = (ty * SIZE + tx) * 4;
      D[i] = G.clamp(c[0], 0, 255) | 0; D[i + 1] = G.clamp(c[1], 0, 255) | 0; D[i + 2] = G.clamp(c[2], 0, 255) | 0; D[i + 3] = a == null ? 255 : a;
    }
    function noiseFill(base, amt, alpha) {
      const b = hex(base);
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const n = (R() - 0.5) * amt;
        px(x, y, [b[0] + n, b[1] + n, b[2] + n], alpha);
      }
    }
    function speckle(col, chance) {
      const c = hex(col);
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (R() < chance) { const n = (R() - 0.5) * 20; px(x, y, [c[0] + n, c[1] + n, c[2] + n]); }
    }
    function begin(i) { tile = i; R = G.rng(1000 + i * 77); }
    function clearTile() { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(x, y, [0, 0, 0], 0); }

    // 0 grass top
    begin(0); noiseFill(0x6fb04a, 34); speckle(0x8fd062, 0.12); speckle(0x4e8a35, 0.1);
    // 1 grass side
    begin(1); noiseFill(0x86603f, 26); speckle(0x6b4a30, 0.15);
    for (let x = 0; x < T; x++) { const h = 3 + Math.floor(R() * 3); for (let y = 0; y < h; y++) { const n = (R() - .5) * 30; px(x, y, [111 + n, 176 + n, 74 + n]); } }
    // 2 dirt
    begin(2); noiseFill(0x86603f, 28); speckle(0x6b4a30, 0.18); speckle(0x9c7853, 0.08);
    // 3 stone
    begin(3); noiseFill(0x8a8d90, 22); speckle(0x707377, 0.16); speckle(0xa0a3a6, 0.06);
    // 4 cobble
    begin(4); noiseFill(0x7d7f82, 18);
    for (let k = 0; k < 9; k++) { const cx = R() * T, cy = R() * T, r = 2 + R() * 2.5, sh = (R() - .5) * 40; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) px(x, y, [135 + sh - d * 6, 137 + sh - d * 6, 140 + sh - d * 6]); else if (d < r + 1) px(x, y, [70, 72, 75]); } }
    // 5 log side
    begin(5); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const st = (x % 4 === 0) ? -25 : 0, n = (R() - .5) * 18; px(x, y, [108 + st + n, 80 + st + n, 50 + st + n]); }
    // 6 log top
    begin(6); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - 7.5, y - 7.5); const ring = Math.floor(d) % 2 ? -14 : 8; const n = (R() - .5) * 10; if (d > 7) px(x, y, [100 + n, 74 + n, 46 + n]); else px(x, y, [176 + ring + n, 140 + ring + n, 90 + ring + n]); }
    // 7 planks
    begin(7); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 14; const seam = (y % 4 === 3) ? -40 : 0; const nail = ((y % 4 === 1) && (x === 2 || x === 13)) ? -30 : 0; px(x, y, [176 + seam + nail + n, 136 + seam + nail + n, 84 + seam + nail + n]); }
    for (let y = 0; y < T; y += 4) { const off = (y / 4) % 2 ? 4 : 11; for (let k = 0; k < 3; k++) px(off, y + k, [120, 88, 52]); }
    // 8 leaves (cutout)
    begin(8); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const r = R(); if (r < 0.12) px(x, y, [0, 0, 0], 0); else { const n = (R() - .5) * 50; px(x, y, [58 + n, 128 + n, 48 + n * .6]); } }
    // 9 sand
    begin(9); noiseFill(0xdcc98d, 22); speckle(0xc8b276, 0.15);
    // 10 glass
    begin(10); clearTile(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const edge = x === 0 || y === 0 || x === 15 || y === 15; px(x, y, edge ? [200, 235, 245] : [170, 215, 235], edge ? 230 : 60); }
    for (let k = 3; k < 8; k++) px(k, 11 - k, [255, 255, 255], 170);
    // 11 gold ore
    begin(11); noiseFill(0x7c7f83, 20); for (let k = 0; k < 12; k++) { const cx = 2 + R() * 12 | 0, cy = 2 + R() * 12 | 0; px(cx, cy, [255, 214, 74]); px(cx + 1, cy, [240, 190, 40]); px(cx, cy + 1, [214, 160, 30]); px(cx + 1, cy + 1, [255, 236, 140]); }
    // 12 mountain stone (dark, unbreakable)
    begin(12); noiseFill(0x6a6e73, 18); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if ((x + y * 3) % 11 === 0) px(x, y, [80, 84, 90]); speckle(0x585c61, 0.15);
    // 13 bedrock
    begin(13); noiseFill(0x3d3d40, 50);
    // 14 gate (iron bars, cutout)
    begin(14); clearTile(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const bar = (x % 4 === 1 || x % 4 === 2); const rail = (y === 1 || y === 2 || y === 13 || y === 14); if (bar || rail) { const v = (x % 4 === 1 ? 190 : 140) + (R() - .5) * 20; px(x, y, [v, v * 0.98, v * 0.95]); } }
    // 15 brick
    begin(15); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const row = Math.floor(y / 4), off = row % 2 ? 4 : 0; const mortar = (y % 4 === 3) || ((x + off) % 8 === 7); const n = (R() - .5) * 18; px(x, y, mortar ? [190 + n, 186 + n, 178 + n] : [158 + n, 72 + n, 56 + n]); }
    // 16-19 wool
    const wool = [0xc23b3b, 0xeeeeee, 0xf2c933, 0x3a62c9];
    for (let i = 0; i < 4; i++) { begin(16 + i); noiseFill(wool[i], 18); for (let y = 0; y < T; y += 2) for (let x = (y / 2) % 2; x < T; x += 3) { const c = hex(wool[i]); px(x, y, [c[0] - 18, c[1] - 18, c[2] - 18]); } }
    // 20 hay side, 21 hay top
    begin(20); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 30; const band = (y === 3 || y === 12) ? -60 : 0; px(x, y, [205 + n + band, 170 + n + band, 60 + n + band * .4]); }
    begin(21); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 40; px(x, y, [200 + n, 165 + n, 58 + n]); }
    // 22 farmland dry, 23 farmland wet
    for (let w = 0; w < 2; w++) { begin(22 + w); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 16; const furrow = (y % 4 === 0) ? -28 : 0; const k = w ? 0.62 : 1; px(x, y, [(124 + furrow + n) * k, (88 + furrow + n) * k, (56 + furrow + n) * k]); } }
    // 24-27 crop stages (cross)
    for (let s = 0; s < 4; s++) {
      begin(24 + s); clearTile();
      const h = [4, 8, 12, 15][s];
      for (let k = 0; k < 5; k++) {
        const x = 1 + k * 3 + (R() * 2 | 0);
        for (let y = T - 1; y > T - 1 - h * (0.75 + R() * 0.25); y--) {
          const top = y < T - h + 3;
          const col = s === 3 ? (top ? [222, 186, 66] : [190, 160, 60]) : (s === 2 && top ? [150, 180, 60] : [70 + s * 15, 150 + s * 5, 50]);
          px(x, y, col);
          if (s === 3 && top) px(x + 1, y, [240, 205, 90]);
        }
      }
    }
    // 28 torch
    begin(28); clearTile(); for (let y = 6; y < 16; y++) { px(7, y, [120, 84, 48]); px(8, y, [96, 66, 38]); }
    px(7, 4, [255, 240, 150]); px(8, 4, [255, 220, 90]); px(7, 5, [255, 190, 60]); px(8, 5, [255, 160, 40]); px(7, 3, [255, 255, 210]); px(8, 3, [255, 230, 120]);
    // 29 lava
    begin(29); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = Math.sin(x * 0.9 + y * 0.5) * 30 + (R() - .5) * 30; px(x, y, [230 + n * .3, 100 + n, 20 + n * .2]); }
    // 30 water
    begin(30); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = Math.sin((x + y) * 0.7) * 14 + (R() - .5) * 10; px(x, y, [50 + n, 110 + n, 200 + n], 170); }
    // 31 terracotta
    begin(31); noiseFill(0xb4673f, 14); for (let x = 0; x < T; x++) { px(x, 4, [150, 80, 50]); px(x, 11, [210, 160, 80]); }
    // 32 checkpoint
    begin(32); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const edge = x < 2 || y < 2 || x > 13 || y > 13; const d = Math.hypot(x - 7.5, y - 7.5); px(x, y, edge ? [40, 80, 70] : d < 4 ? [190, 255, 230] : [80, 210, 170]); }
    // 33 finish
    begin(33); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const sw = Math.sin((x + y) * 0.8) * 40; px(x, y, [150 + sw, 70 + sw * .5, 230]); }
    // 34 lantern
    begin(34); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const edge = x < 2 || x > 13 || y < 2 || y > 13; const n = (R() - .5) * 30; px(x, y, edge ? [70, 60, 50] : [255, 220 + n * .3, 140 + n]); }
    // 35 bounce top, 36 side
    begin(35); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); px(x, y, Math.floor(d) % 3 === 0 ? [255, 255, 255] : [90, 220, 90]); }
    begin(36); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 20; px(x, y, y < 4 ? [90 + n, 210 + n, 90 + n] : [120 + n, 120 + n, 125 + n]); }
    // 37 flower red, 38 flower yellow, 39 tall grass
    for (let f = 0; f < 2; f++) { begin(37 + f); clearTile(); for (let y = 8; y < 16; y++) px(7, y, [60, 140, 50]); px(6, 12, [60, 150, 50]); px(8, 11, [60, 150, 50]); const c = f ? [250, 214, 60] : [220, 40, 50]; for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1], [0, 0]]) px(7 + dx, 6 + dy, dx || dy ? c : [255, 240, 140]); }
    begin(39); clearTile(); for (let k = 0; k < 7; k++) { const x = 1 + k * 2 + (R() * 2 | 0), h = 6 + R() * 9; for (let y = 15; y > 15 - h; y--) { const n = (R() - .5) * 30; px(x, y, [70 + n, 150 + n, 50 + n]); } }
    // 40 fence (cutout)
    begin(40); clearTile(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const post = (x >= 6 && x <= 9); const rail = (y >= 3 && y <= 5) || (y >= 10 && y <= 12); if (post || rail) { const n = (R() - .5) * 16; px(x, y, [160 + n, 122 + n, 74 + n]); } }
    // 41 bookshelf side
    begin(41); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const shelf = y === 0 || y === 7 || y === 8 || y === 15; px(x, y, shelf ? [150, 112, 66] : [0, 0, 0]); }
    for (let row = 0; row < 2; row++) for (let x = 1; x < 15;) { const w = 1 + (R() * 2 | 0), c = [[150, 40, 40], [40, 80, 150], [50, 120, 60], [190, 160, 60]][R() * 4 | 0]; const h = 4 + (R() * 3 | 0); for (let dx = 0; dx < w && x < 15; dx++, x++) for (let y = 0; y < h; y++) px(x, row * 8 + 7 - y, c); x++; }
    // 42 gold block
    begin(42); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const edge = x === 0 || y === 0 || x === 15 || y === 15; const n = (R() - .5) * 20; px(x, y, edge ? [200, 150, 30] : [250 + n * .2, 210 + n, 70 + n]); }
    // 43 dark planks
    begin(43); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12; const seam = (y % 4 === 3) ? -25 : 0; px(x, y, [78 + seam + n, 52 + seam + n, 30 + seam + n]); }
    // 44 wool green
    begin(44); noiseFill(0x4f9a3a, 18);
    // 45 stone brick
    begin(45); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const row = Math.floor(y / 8), off = row % 2 ? 8 : 0; const mortar = (y % 8 === 7) || ((x + off) % 16 === 15); const n = (R() - .5) * 16; px(x, y, mortar ? [90 + n, 92 + n, 95 + n] : [140 + n, 142 + n, 146 + n]); }
    // 46 path top
    begin(46); noiseFill(0xa8875a, 24); speckle(0x8c6d45, 0.2);
    // ---------- Skull Island tiles (48–63, 74–78)
    // 48 palm log side (ringed), 49 palm log top
    begin(48); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const ring = (y % 4 === 0) ? -30 : 0, n = (R() - .5) * 16; px(x, y, [150 + ring + n, 118 + ring + n, 78 + ring + n]); }
    begin(49); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - 7.5, y - 7.5), n = (R() - .5) * 10; px(x, y, d > 7 ? [120 + n, 92 + n, 60 + n] : [196 + n - d * 4, 170 + n - d * 4, 120 + n - d * 4]); }
    // 50 palm leaves (cutout fronds)
    begin(50); clearTile(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const frond = ((x + y) % 4 < 3) && R() > 0.08; if (frond) { const n = (R() - .5) * 40; px(x, y, [70 + n, 150 + n, 45 + n * .5]); } }
    // 51 mossy cobble
    begin(51); noiseFill(0x7d7f82, 18);
    for (let k = 0; k < 9; k++) { const cx = R() * T, cy = R() * T, r = 2 + R() * 2.5, sh = (R() - .5) * 40; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) px(x, y, [130 + sh - d * 6, 132 + sh - d * 6, 135 + sh - d * 6]); else if (d < r + 1) px(x, y, [70, 72, 75]); } }
    speckle(0x4f7f3a, 0.28); speckle(0x6a9a4a, 0.12);
    // 52 red mushroom, 53 brown mushroom
    for (let m = 0; m < 2; m++) { begin(52 + m); clearTile(); for (let y = 9; y < 16; y++) { px(7, y, [230, 220, 200]); px(8, y, [210, 200, 180]); } const cap = m ? [150, 105, 70] : [205, 40, 40]; for (let y = 5; y < 10; y++) for (let x = 3; x < 13; x++) if (Math.hypot((x - 7.5) / 1.4, y - 9) < 4) px(x, y, cap); if (!m) for (const [x, y] of [[5, 7], [9, 6], [10, 8]]) px(x, y, [250, 250, 250]); }
    // 54 crystal (glowing cyan/violet)
    begin(54); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const facet = ((x * 3 + y * 5) % 11) / 11, edge = x === 0 || y === 0 || x === 15 || y === 15; px(x, y, edge ? [70, 40, 120] : [120 + facet * 100, 190 + facet * 60, 255]); }
    for (let k = 0; k < 6; k++) px(R() * 14 + 1 | 0, R() * 14 + 1 | 0, [255, 255, 255]);
    // 55 deepstone (dark layered rock)
    begin(55); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 18, band = (y % 5 === 0) ? -12 : 0; px(x, y, [72 + n + band, 70 + n + band, 78 + n + band]); }
    // 56 dripstone (stalagmite sprite)
    begin(56); clearTile(); for (let y = 0; y < T; y++) { const w = Math.max(1, Math.round((y + 1) / 3)); for (let x = 8 - w; x <= 7 + w; x++) { const n = (R() - .5) * 20; px(x, y, [150 + n, 120 + n, 100 + n]); } }
    // 57 chest side, 58 chest top
    begin(57); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12, edge = x === 0 || x === 15 || y === 0 || y === 15 || y === 6; px(x, y, edge ? [70, 45, 22] : [160 + n, 108 + n, 50 + n]); } for (const [x, y] of [[7, 5], [8, 5], [7, 6], [8, 6], [7, 7], [8, 7]]) px(x, y, [200, 200, 210]);
    begin(58); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12, edge = x === 0 || x === 15 || y === 0 || y === 15; px(x, y, edge ? [70, 45, 22] : [150 + n, 100 + n, 46 + n]); }
    // 59 barrel side, 60 barrel top
    begin(59); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12, hoop = y === 2 || y === 13, plank = x % 4 === 0; px(x, y, hoop ? [70, 70, 76] : [128 + n - (plank ? 25 : 0), 88 + n - (plank ? 18 : 0), 50 + n]); }
    begin(60); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), n = (R() - .5) * 10; px(x, y, d > 6.5 ? [70, 70, 76] : [140 + n, 100 + n, 58 + n]); }
    // 61 crafting table side, 62 top
    begin(61); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12; px(x, y, y < 3 ? [110 + n, 76 + n, 40 + n] : [168 + n, 128 + n, 80 + n]); } for (let y = 6; y < 13; y++) { px(4, y, [90, 90, 96]); px(11, y, [120, 80, 50]); } for (let x = 3; x < 6; x++) px(x, 6, [150, 150, 158]);
    begin(62); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12, grid = x % 5 === 0 || y % 5 === 0; px(x, y, grid ? [90, 60, 30] : [176 + n, 136 + n, 84 + n]); }
    // 63 sandstone side, 74 sandstone top
    begin(63); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 14, band = (y === 4 || y === 11) ? -24 : 0; px(x, y, [216 + n + band, 196 + n + band, 140 + n + band]); }
    begin(74); noiseFill(0xd8c48a, 14);
    // 75 birch log side, 76 birch leaves
    begin(75); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12; px(x, y, [226 + n, 224 + n, 214 + n]); } for (let k = 0; k < 9; k++) { const x = R() * 13 | 0, y = R() * 15 | 0; px(x, y, [40, 40, 40]); px(x + 1, y, [60, 60, 60]); px(x + 2, y, [50, 50, 50]); }
    begin(76); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { if (R() < 0.12) px(x, y, [0, 0, 0], 0); else { const n = (R() - .5) * 40; px(x, y, [110 + n, 160 + n, 60 + n * .5]); } }
    // 77 bed top (pillow + blanket)
    begin(77); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12; px(x, y, y < 5 ? [240 + n * .3, 240 + n * .3, 236] : [190 + n, 40 + n, 45 + n]); }
    // 78 oil (dark glossy)
    begin(78); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const sh = Math.sin((x + y * 0.6) * 0.8) * 10 + (R() - .5) * 8; px(x, y, [20 + sh, 18 + sh, 26 + sh], 235); }
    for (let k = 0; k < 6; k++) px(R() * 16 | 0, R() * 16 | 0, [90, 60, 130], 235);
    // 79 stone stair side (step profile), 80 stone stair top (worn tread), 81 wooden stair side
    begin(79); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 14, lip = y === 0 || y === 8, mortar = (y % 8 === 7) || (x % 8 === 7 && y < 8); px(x, y, lip ? [175 + n, 177 + n, 180 + n] : mortar ? [88 + n, 90 + n, 94 + n] : [140 + n, 142 + n, 146 + n]); }
    begin(80); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12, edge = y < 2; px(x, y, edge ? [178 + n, 180 + n, 184 + n] : [146 + n, 148 + n, 152 + n]); if (y === 2) px(x, y, [96, 98, 102]); }
    begin(81); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const n = (R() - .5) * 12, lip = y === 0 || y === 8, seam = y % 4 === 3; px(x, y, lip ? [200 + n, 160 + n, 100 + n] : seam ? [120 + n, 88 + n, 52 + n] : [176 + n, 136 + n, 84 + n]); }
    // ---------- Part 3 island tiles (99–142): muted, weathered palette (moss, old wood, grey stone, rusty steel)
    const P3 = (t, fn) => { begin(t); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const c = fn(x, y, (R() - .5)); if (c) px(x, y, c, c[3]); } };
    // 99 old planks: greyed, cracked boards with uneven seams
    P3(99, (x, y, n) => { const row = y >> 2, seam = y % 4 === 3 ? -30 : 0, crack = (x === (row * 5 + 3) % 16) && y % 4 === 1 ? -26 : 0, g = row % 2 ? 6 : -4; return [118 + g + seam + crack + n * 18, 100 + g + seam + crack + n * 16, 80 + g + seam + crack + n * 14]; });
    // 100 old log side: dark bark with grey lichen
    P3(100, (x, y, n) => { const st = x % 4 === 0 ? -20 : 0, lich = G.hash2(x, y, 100) < 0.12 ? 34 : 0; return [80 + st + lich + n * 16, 64 + st + lich + n * 14, 48 + st + lich * 0.9 + n * 12]; });
    // 101 mossy stone brick
    P3(101, (x, y, n) => { const row = y >> 3, off = row % 2 ? 8 : 0, mortar = y % 8 === 7 || (x + off) % 16 === 15, moss = G.noise2(x * 0.35, y * 0.35, 101) > 0.55; const c = mortar ? [78, 82, 78] : [124, 128, 126]; return moss ? [c[0] - 40 + n * 20, c[1] - 6 + n * 24, c[2] - 50 + n * 16] : [c[0] + n * 16, c[1] + n * 16, c[2] + n * 16]; });
    // 102 old clay roof tiles (dark terracotta, overlapping rows)
    P3(102, (x, y, n) => { const row = y >> 2, off = row % 2 ? 2 : 0, edge = y % 4 === 3 ? -34 : 0, gap = (x + off) % 4 === 0 ? -18 : 0, age = G.hash2(x >> 1, row, 102) < 0.2 ? -18 : 0; return [128 + edge + gap + age + n * 16, 72 + edge + gap + age + n * 12, 54 + edge + gap + age + n * 10]; });
    // 103 slate roof (blue-grey, staggered)
    P3(103, (x, y, n) => { const row = y >> 2, off = row % 2 ? 3 : 0, edge = y % 4 === 3 ? -28 : 0, gap = (x + off) % 6 === 0 ? -16 : 0, v = G.hash2((x + off) / 6 | 0, row, 103) * 16; return [78 + edge + gap + v + n * 12, 86 + edge + gap + v + n * 12, 96 + edge + gap + v + n * 12]; });
    // 104 thatch top, 105 thatch side (straw strands, aged)
    P3(104, (x, y, n) => { const s = Math.sin(x * 1.7 + y * 0.4) * 14, d = G.hash2(x, y, 104) < 0.15 ? -36 : 0; return [168 + s + d + n * 26, 138 + s + d + n * 22, 76 + s * 0.5 + d + n * 16]; });
    P3(105, (x, y, n) => { const strand = (x + (y >> 1)) % 3 === 0 ? -24 : 0, band = y % 6 === 5 ? -30 : 0, d = G.hash2(x, y, 105) < 0.1 ? -30 : 0; return [160 + strand + band + d + n * 20, 128 + strand + band + d + n * 18, 70 + strand + band + d + n * 12]; });
    // 106 whitewashed plaster with stains and a few exposed bricks
    P3(106, (x, y, n) => { const st = G.noise2(x * 0.3, y * 0.18, 106) * 34, brick = G.noise2(x * 0.5, y * 0.5, 107) > 0.78; return brick ? [140 + n * 20, 82 + n * 14, 62 + n * 12] : [196 - st + n * 12, 190 - st + n * 12, 172 - st * 1.1 + n * 12]; });
    // 107 concrete (cast panels), 108 stained concrete (rust & water streaks)
    P3(107, (x, y, n) => { const seam = x === 0 || y === 0 ? -16 : 0, hole = (x === 3 || x === 12) && (y === 3 || y === 12) ? -30 : 0; return [134 + seam + hole + n * 14, 136 + seam + hole + n * 14, 132 + seam + hole + n * 14]; });
    P3(108, (x, y, n) => { const streak = G.noise2(x * 0.9, y * 0.08, 108) > 0.62 ? 1 : 0, rust = G.noise2(x * 0.4, y * 0.4, 109) > 0.7 ? 1 : 0, seam = x === 0 || y === 0 ? -16 : 0; return [122 + seam - streak * 24 + rust * 18 + n * 14, 122 + seam - streak * 22 - rust * 6 + n * 14, 118 + seam - streak * 18 - rust * 20 + n * 14]; });
    // 109 steel floor plate (diamond tread), 110 corrugated rusty sheet, 111 painted steel wall with rivets
    P3(109, (x, y, n) => { const d = ((x + y) % 4 === 0 && (x - y + 16) % 4 === 2) ? 26 : 0, worn = G.noise2(x * 0.3, y * 0.3, 110) * 20; return [98 + d - worn + n * 10, 102 + d - worn + n * 10, 104 + d - worn + n * 10]; });
    P3(110, (x, y, n) => { const rib = Math.sin(x / 16 * Math.PI * 8) * 18, rust = G.noise2(x * 0.25, y * 0.25, 111); const r = rust > 0.55 ? (rust - 0.55) * 2.2 : 0; return [116 + rib + r * 50 + n * 12, 112 + rib - r * 10 + n * 12, 104 + rib - r * 40 + n * 12]; });
    P3(111, (x, y, n) => { const seam = y === 0 || x === 0 ? -26 : 0, rivet = (y === 2 || y === 13) && x % 4 === 2 ? 30 : 0, chip = G.hash2(x, y, 112) < 0.05 ? -30 : 0; return [86 + seam + rivet + chip + n * 10, 98 + seam + rivet + chip + n * 10, 90 + seam + rivet + chip + n * 10]; });
    // 112 girder (lattice beam, cutout), 113 grating (cutout)
    begin(112); clearTile(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const frame = x < 2 || x > 13 || y < 2 || y > 13, diag = Math.abs(x - y) < 1.5 || Math.abs(x + y - 15) < 1.5; if (frame || diag) { const n = (R() - .5) * 14, rust = G.hash2(x, y, 113) < 0.15 ? 20 : 0; px(x, y, [92 + rust + n, 88 + n, 82 - rust * .5 + n]); } }
    begin(113); clearTile(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { if (x % 4 === 0 || y % 4 === 0 || x === 15 || y === 15) { const n = (R() - .5) * 14; px(x, y, [106 + n, 108 + n, 110 + n]); } }
    // 114 pipe side (banded), 115 pipe end
    P3(114, (x, y, n) => { const sh = Math.sin(x / 15 * Math.PI) * 30, band = y % 8 < 2 ? -24 : 0, rust = G.noise2(x * 0.3, y * 0.3, 114) > 0.68 ? 22 : 0; return [80 + sh + band + rust + n * 8, 86 + sh + band + n * 8, 84 + sh + band - rust * .6 + n * 8]; });
    P3(115, (x, y, n) => { const d = Math.hypot(x - 7.5, y - 7.5); return d > 7 ? [60 + n * 8, 64 + n * 8, 62 + n * 8] : d > 4.5 ? [104 + n * 10, 108 + n * 10, 106 + n * 10] : [30 + n * 6, 30 + n * 6, 32 + n * 6]; });
    // 116–118 shipping containers (corrugated, faded red / blue / green), 119 container roof
    [[132, 52, 42], [52, 78, 104], [64, 92, 62]].forEach((c, i) => P3(116 + i, (x, y, n) => { const rib = x % 3 === 0 ? -22 : x % 3 === 1 ? 8 : 0, edge = y < 1 || y > 14 ? -30 : 0, rust = G.noise2(x * 0.3, y * 0.3, 116 + i) > 0.66 ? 1 : 0; return [c[0] + rib + edge + rust * 30 + n * 10, c[1] + rib + edge - rust * 6 + n * 10, c[2] + rib + edge - rust * 16 + n * 10]; }));
    P3(119, (x, y, n) => { const rib = y % 3 === 0 ? -16 : 0; return [104 + rib + n * 10, 104 + rib + n * 10, 100 + rib + n * 10]; });
    // 120 hazard stripes (faded yellow / black)
    P3(120, (x, y, n) => { const s = ((x + y) >> 2) % 2, dirt = G.noise2(x * 0.4, y * 0.4, 120) * 26; return s ? [190 - dirt + n * 14, 160 - dirt + n * 14, 52 - dirt * .3 + n * 10] : [44 + n * 8, 42 + n * 8, 40 + n * 8]; });
    // 121 warning lamp (orange-red glass in a cage), 122 ceiling lamp (fluorescent panel)
    P3(121, (x, y, n) => { const cage = x % 5 === 0 || y % 5 === 0, d = Math.hypot(x - 7.5, y - 7.5); return cage ? [60, 58, 56] : [255, 120 + (7 - d) * 10 + n * 16, 40 + n * 10]; });
    P3(122, (x, y, n) => { const rim = x < 2 || x > 13 || y < 2 || y > 13, div = x === 7 || x === 8; return rim ? [96 + n * 8, 98 + n * 8, 100 + n * 8] : div ? [180, 182, 178] : [246 + n * 6, 244 + n * 6, 222 + n * 6]; });
    // 123 machine / control panel side (dials, buttons, vents)
    P3(123, (x, y, n) => { const rim = x === 0 || x === 15 || y === 0 || y === 15; if (rim) return [56, 62, 60]; if (y >= 2 && y <= 6 && x >= 2 && x <= 13) return (x + y) % 5 === 0 ? [120, 200, 120] : [34 + n * 6, 52 + n * 6, 44 + n * 6]; if (y === 9 && x % 3 === 1) return [[200, 60, 50], [230, 190, 60], [80, 170, 90]][x % 9 / 3 | 0]; if (y >= 11 && y <= 13 && x % 2 === 0) return [40, 42, 42]; return [96 + n * 8, 104 + n * 8, 98 + n * 8]; });
    // 124 conveyor belt top (dark rubber with ribs), 125 conveyor side (rollers)
    P3(124, (x, y, n) => { const rail = x < 2 || x > 13, rib = y % 3 === 0; return rail ? [110 + n * 8, 112 + n * 8, 112 + n * 8] : rib ? [56 + n * 6, 56 + n * 6, 58 + n * 6] : [40 + n * 6, 40 + n * 6, 42 + n * 6]; });
    P3(125, (x, y, n) => { const roller = y >= 2 && y <= 6 && Math.hypot((x % 5) - 2, y - 4) < 2.2; if (roller) return [140 + n * 8, 140 + n * 8, 136 + n * 8]; if (y < 2) return [40, 40, 42]; return [74 + n * 8, 82 + n * 8, 76 + n * 8]; });
    // 126 steel door (reinforced, bolts, warning band)
    P3(126, (x, y, n) => { const rim = x < 1 || x > 14 || y < 1, bolt = (x === 2 || x === 13) && y % 4 === 2, band = y >= 9 && y <= 10, win = y >= 2 && y <= 5 && x >= 5 && x <= 10; if (win) return [40, 52, 58]; if (band) return ((x >> 1) % 2) ? [186, 156, 54] : [40, 40, 40]; return [(rim ? 70 : 104) + (bolt ? 40 : 0) + n * 8, (rim ? 74 : 110) + (bolt ? 40 : 0) + n * 8, (rim ? 74 : 108) + (bolt ? 40 : 0) + n * 8]; });
    // 127 spruce log side (dark furrowed bark), 128 spruce log top
    P3(127, (x, y, n) => { const f = (x * 3 + (y >> 2)) % 5 === 0 ? -22 : 0; return [70 + f + n * 14, 52 + f + n * 12, 36 + f + n * 10]; });
    P3(128, (x, y, n) => { const d = Math.hypot(x - 7.5, y - 7.5), ring = Math.floor(d) % 2 ? -12 : 6; return d > 7 ? [66 + n * 10, 48 + n * 10, 32 + n * 10] : [150 + ring + n * 10, 116 + ring + n * 10, 76 + ring + n * 10]; });
    // 129 spruce leaves (dark blue-green needles, cutout)
    begin(129); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { if (R() < 0.1) { px(x, y, [0, 0, 0], 0); continue; } const n = (R() - .5) * 36, needle = (x + y * 2) % 4 === 0 ? 12 : 0; px(x, y, [36 + n + needle, 74 + n + needle, 52 + n * .7 + needle]); }
    // 130 forest floor top (moss, needles, leaf litter), 131 forest floor side
    P3(130, (x, y, n) => { const m = G.noise2(x * 0.45, y * 0.45, 130), lit = G.hash2(x, y, 131); if (lit < 0.08) return [118 + n * 20, 84 + n * 14, 46 + n * 10]; return m > 0.5 ? [70 + n * 26, 98 + n * 26, 46 + n * 18] : [92 + n * 22, 86 + n * 20, 50 + n * 14]; });
    P3(131, (x, y, n) => { if (y < 3 + (G.hash2(x, 0, 132) * 2 | 0)) return [74 + n * 22, 96 + n * 22, 48 + n * 16]; return [104 + n * 22, 76 + n * 18, 52 + n * 14]; });
    // 132 mud (dark wet earth with glossy patches)
    P3(132, (x, y, n) => { const wet = G.noise2(x * 0.35, y * 0.35, 132) > 0.6 ? 22 : 0; return [84 + wet + n * 16, 66 + wet + n * 14, 48 + wet * 1.1 + n * 12]; });
    // 133 fern (cross sprite)
    begin(133); clearTile(); for (let k = 0; k < 5; k++) { const bx = 2 + k * 3, lean = (k - 2) * 0.35; for (let y = 15; y > 3 + (k % 2) * 3; y--) { const x = Math.round(bx + (15 - y) * lean * 0.3); const n = (R() - .5) * 24; px(x, y, [52 + n, 104 + n, 44 + n]); if (y % 2 === 0) { px(x - 1, y, [62 + n, 118 + n, 50 + n]); px(x + 1, y - 1, [46 + n, 96 + n, 40 + n]); } } }
    // 134 papers (top-down: loose overlapping sheets with text lines — a flat decal on desks and floors)
    begin(134); clearTile(); for (let k = 0; k < 5; k++) { const x0 = (R() * 8 | 0), y0 = (R() * 8 | 0), w = 6 + (R() * 3 | 0), h = 7 + (R() * 3 | 0); for (let y = y0; y < Math.min(16, y0 + h); y++) for (let x = x0; x < Math.min(16, x0 + w); x++) { const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1, line = (y - y0) % 2 === 0 && y > y0 + 1 && x > x0 + 1 && x < x0 + w - 2 && G.hash2(x, y + k * 16, 134) < 0.8; px(x, y, edge ? [190 - k * 6, 184 - k * 6, 168 - k * 6] : line ? [96, 92, 86] : [234 - k * 7, 228 - k * 7, 210 - k * 9]); } }
    // 135 files side (stacked folders & paper edges), 136 files top
    P3(135, (x, y, n) => { const layer = y % 3, col = [[214, 206, 186], [188, 160, 108], [222, 216, 198], [150, 120, 84]][((y / 3) | 0) % 4]; return layer === 2 ? [col[0] - 50, col[1] - 50, col[2] - 50] : [col[0] + n * 10 - (x === 0 || x === 15 ? 20 : 0), col[1] + n * 10, col[2] + n * 10]; });
    P3(136, (x, y, n) => { const text = y % 2 === 1 && x > 2 && x < 13 && G.hash2(x, y, 136) < 0.7; return text ? [90, 88, 84] : [226 + n * 8, 220 + n * 8, 200 + n * 8]; });
    // 137 stained glass (church: lead lines, deep colours, translucent)
    begin(137); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const lead = x % 5 === 0 || y % 5 === 0 || x === 15 || y === 15; if (lead) { px(x, y, [40, 38, 36], 255); continue; } const cell = ((x / 5) | 0) + ((y / 5) | 0) * 3, c = [[150, 40, 46], [46, 70, 140], [170, 140, 50], [50, 110, 70]][cell % 4]; px(x, y, c, 190); }
    // 138 lit window (warm light behind small panes)
    P3(138, (x, y, n) => { const frame = x === 0 || x === 15 || y === 0 || y === 15 || x === 7 || x === 8 || y === 7 || y === 8; return frame ? [70, 52, 34] : [250 + n * 4, 206 + n * 16 - y * 2, 120 + n * 14 - y * 3]; });
    // 139 map / notice board (pinned sheets, island map with red marks)
    P3(139, (x, y, n) => { const frame = x === 0 || x === 15 || y === 0 || y === 15; if (frame) return [96, 68, 40]; if (x >= 2 && x <= 10 && y >= 2 && y <= 10) { const land = Math.hypot(x - 6, y - 6) < 3.6 + Math.sin(x * 1.3 + y) * 0.8; if ((x === 5 && y === 5) || (x === 8 && y === 7)) return [200, 30, 30]; return land ? [150, 160, 110] : [176, 190, 196]; } if (x >= 11 && x <= 14 && y >= 3 && y <= 12) return y % 2 ? [120, 116, 108] : [226, 220, 204]; if (y >= 12 && x >= 2 && x <= 9) return [214, 206, 180]; return [150 + n * 10, 120 + n * 10, 80 + n * 10]; });
    // 140 table side (top board + legs, cutout)
    begin(140); clearTile(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const top = y < 3, leg = (x < 2 || x > 13) && y >= 3; if (top || leg) { const n = (R() - .5) * 14; px(x, y, top ? [118 + n, 92 + n, 62 + n] : [92 + n, 70 + n, 46 + n]); } }
    // 141 candle (cross sprite)
    begin(141); clearTile(); for (let y = 9; y < 16; y++) for (let x = 6; x < 10; x++) px(x, y, [226, 216, 186]); for (let y = 12; y < 16; y++) for (let x = 4; x < 12; x++) if (y >= 14) px(x, y, [110, 100, 80]); px(7, 8, [60, 50, 40]); px(7, 6, [255, 240, 170]); px(8, 7, [255, 200, 90]); px(7, 7, [255, 220, 120]); px(7, 5, [255, 250, 210]);
    // 142 scrap metal pile (twisted beams, rust)
    P3(142, (x, y, n) => { const k = G.noise2(x * 0.5, y * 0.5, 142), bar = Math.abs(((x * 2 + y) % 9) - 4) < 1; return bar ? [140 + n * 20, 100 + n * 16, 70 + n * 12] : k > 0.5 ? [96 + n * 16, 70 + n * 12, 50 + n * 10] : [70 + n * 12, 72 + n * 12, 74 + n * 12]; });

    // 47 gravel
    begin(47); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const v = 110 + R() * 60; px(x, y, [v, v * 0.97, v * 0.93]); }

    // ---------- item icons ----------
    function line(pts, c) { for (const [x, y] of pts) px(x, y, c); }
    // 64 stick
    begin(64); clearTile(); for (let k = 0; k < 11; k++) { px(3 + k, 13 - k, [140, 100, 60]); px(4 + k, 13 - k, [100, 70, 40]); }
    // 65 wooden sword, 66 stone sword
    for (let s = 0; s < 2; s++) {
      begin(65 + s); clearTile();
      const blade = s ? [[170, 172, 178], [120, 122, 128]] : [[190, 150, 95], [140, 100, 60]];
      for (let k = 0; k < 9; k++) { px(5 + k, 10 - k, blade[0]); px(6 + k, 10 - k, blade[1]); px(5 + k, 9 - k, blade[0]); }
      line([[3, 10], [4, 11], [5, 12], [6, 13]], [80, 60, 40]);
      line([[2, 13], [3, 12], [4, 12], [3, 13]], [110, 80, 50]);
      line([[3, 9], [4, 9], [6, 11], [6, 12]], [60, 50, 40]);
    }
    // 67 hoe
    begin(67); clearTile(); for (let k = 0; k < 11; k++) px(3 + k, 14 - k, [130, 95, 55]); line([[10, 2], [11, 2], [12, 2], [13, 3], [9, 3], [10, 3]], [170, 172, 178]);
    // 68 seeds
    begin(68); clearTile(); for (let k = 0; k < 14; k++) { const x = 3 + (R() * 10 | 0), y = 4 + (R() * 9 | 0); px(x, y, [90, 170, 60]); px(x + 1, y, [60, 120, 40]); }
    // 69 watering can
    begin(69); clearTile(); for (let y = 6; y < 14; y++) for (let x = 3; x < 11; x++) px(x, y, [80 + y * 4, 140 + y * 3, 190]); line([[11, 8], [12, 7], [13, 6], [14, 5]], [90, 150, 200]); line([[4, 4], [5, 3], [6, 3], [7, 3], [8, 4]], [60, 100, 140]);
    // 70 wheat
    begin(70); clearTile(); for (let k = 0; k < 4; k++) for (let y = 3; y < 14; y++) px(4 + k * 2 + (y < 7 ? 0 : 0), y, y < 7 ? [230, 190, 70] : [190, 160, 60]);
    // 71 gold nugget
    begin(71); clearTile(); for (let y = 5; y < 12; y++) for (let x = 4; x < 12; x++) if (Math.hypot(x - 7.5, y - 8.5) < 3.8) px(x, y, (x + y) % 3 ? [250, 205, 60] : [255, 240, 150]);
    // 72 bread
    begin(72); clearTile(); for (let y = 6; y < 12; y++) for (let x = 2; x < 14; x++) if (Math.hypot((x - 7.5) / 1.8, y - 8.8) < 3.2) px(x, y, y < 8 ? [200, 140, 60] : [170, 110, 45]);
    // 73 contract scroll
    begin(73); clearTile(); for (let y = 3; y < 13; y++) for (let x = 4; x < 12; x++) px(x, y, [240, 230, 200]); for (let y = 5; y < 11; y += 2) line([[5, y], [6, y], [7, y], [8, y], [9, y], [10, y]], [120, 110, 100]); line([[9, 11], [10, 11], [10, 10]], [200, 40, 40]);
    // ---------- weapon icons (82–98)
    function swordIcon(t, blade, dark, hilt) {
      begin(t); clearTile();
      for (let k = 0; k < 9; k++) { px(5 + k, 10 - k, blade); px(6 + k, 10 - k, dark); px(5 + k, 9 - k, blade); }
      line([[3, 10], [4, 11], [5, 12], [6, 13]], hilt || [80, 60, 40]);
      line([[2, 13], [3, 12], [4, 12], [3, 13]], [110, 80, 50]); line([[3, 9], [4, 9], [6, 11], [6, 12]], [60, 50, 40]);
    }
    swordIcon(82, [215, 218, 222], [150, 154, 160]);
    swordIcon(83, [255, 222, 90], [214, 160, 30]);
    swordIcon(84, [120, 240, 230], [40, 170, 170]);
    swordIcon(98, [255, 140, 50], [200, 40, 20], [60, 30, 20]);
    begin(85); clearTile(); for (let k = 0; k < 12; k++) px(3 + k, 14 - k, [120, 85, 50]); for (let y = 1; y < 8; y++) for (let x = 9; x < 15; x++) if (x - 9 + Math.abs(y - 4) < 6) px(x, y, (x + y) % 3 ? [190, 194, 200] : [140, 144, 150]); // axe
    begin(86); clearTile(); for (let k = 0; k < 13; k++) px(2 + k, 14 - k, [130, 95, 55]); line([[13, 1], [14, 1], [14, 2], [12, 2], [13, 3], [11, 3]], [210, 214, 220]); // spear
    begin(87); clearTile(); for (let k = 0; k < 10; k++) px(4 + k, 14 - k, [120, 85, 50]); for (let y = 1; y < 7; y++) for (let x = 9; x < 15; x++) px(x, y, (x + y) % 4 ? [120, 124, 132] : [80, 84, 90]); // hammer
    begin(88); clearTile(); for (let k = 0; k < 11; k++) { const x = 3 + Math.round(Math.sin(k / 10 * Math.PI) * 4), y = 2 + k; px(x, y, [150, 105, 60]); px(x + 1, y, [110, 75, 40]); } for (let y = 2; y < 13; y++) px(3, y, [235, 235, 235]); // bow
    begin(89); clearTile(); for (let k = 0; k < 9; k++) px(4 + k, 11 - k, [120, 85, 50]); line([[3, 4], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10], [11, 11]], [70, 70, 76]); line([[10, 4], [11, 3], [12, 2]], [200, 204, 210]); // crossbow
    begin(90); clearTile(); for (let k = 0; k < 10; k++) px(3 + k, 12 - k, [140, 100, 60]); line([[12, 2], [13, 2], [13, 3], [11, 2], [13, 1]], [200, 204, 210]); line([[2, 12], [3, 13], [2, 13], [4, 13]], [240, 240, 240]); // arrow
    function shieldIcon(t, face, rim) { begin(t); clearTile(); for (let y = 2; y < 14; y++) for (let x = 3; x < 13; x++) { const inside = y < 10 || Math.abs(x - 7.5) < (14 - y) * 1.2; if (!inside) continue; const edge = x === 3 || x === 12 || y === 2 || (y > 9 && Math.abs(x - 7.5) > (13 - y) * 1.2 - 1); px(x, y, edge ? rim : face); } line([[7, 4], [8, 4], [7, 5], [8, 5], [7, 6], [8, 6], [7, 7], [8, 7], [7, 8], [8, 8]], rim); }
    shieldIcon(91, [150, 110, 70], [190, 190, 196]);
    shieldIcon(97, [70, 210, 205], [210, 250, 250]);
    begin(92); clearTile(); for (let y = 4; y < 14; y++) for (let x = 3; x < 13; x++) if (Math.hypot(x - 7.5, y - 9) < 5) px(x, y, (x + y) % 5 ? [50, 50, 56] : [90, 90, 96]); line([[8, 4], [9, 3], [10, 2], [11, 1]], [160, 120, 70]); px(11, 1, [255, 200, 60]); // bomb
    begin(93); clearTile(); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) { const body = (y < 5 && (x < 6 || x > 9)) || (y >= 5 && x > 3 && x < 12); if (body) px(x, y, (x + y) % 4 ? [100, 230, 225] : [50, 170, 170]); } // chestplate
    begin(94); clearTile(); for (let y = 2; y < 15; y++) for (let x = 4; x < 12; x++) px(x, y, (y === 4 || y === 12) ? [60, 60, 66] : [30, 26, 34]); line([[6, 7], [7, 7], [8, 8]], [120, 80, 160]); // oil barrel
    begin(95); clearTile(); for (let y = 2; y < 15; y++) for (let x = 4; x < 12; x++) px(x, y, (y === 4 || y === 12) ? [70, 70, 76] : [140, 100, 58]); // empty barrel
    begin(96); clearTile(); for (let y = 4; y < 15; y++) for (let x = 5; x < 11; x++) px(x, y, [40, 44, 50]); for (let y = 0; y < 5; y++) px(9, y, [60, 64, 70]); px(7, 6, [80, 220, 120]); for (let y = 9; y < 13; y++) line([[6, y], [7, y], [8, y], [9, y]], [90, 96, 104]); // radio

    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    G.atlasCanvas = cv;
    G.atlas = tex;
    // animated water: a seamless 32×32 tile with ripples, repeated in world space and scrolled each frame
    const wc = document.createElement('canvas'); wc.width = wc.height = 32;
    const wx = wc.getContext('2d'), wd = wx.createImageData(32, 32), WR = G.rng(99);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const v = Math.sin(x / 32 * Math.PI * 4 + Math.sin(y / 32 * Math.PI * 2) * 1.5) * 0.5 + Math.sin(y / 32 * Math.PI * 6 + x / 32 * Math.PI * 2) * 0.5;
      const n = (WR() - 0.5) * 10, hi = v > 0.75 ? 40 : 0, i = (y * 32 + x) * 4;
      wd.data[i] = 52 + v * 14 + n + hi; wd.data[i + 1] = 118 + v * 18 + n + hi; wd.data[i + 2] = 196 + v * 16 + n + hi * 0.6; wd.data[i + 3] = 255;
    }
    wx.putImageData(wd, 0, 0);
    const wt = new THREE.CanvasTexture(wc);
    wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.magFilter = THREE.NearestFilter; wt.minFilter = THREE.NearestFilter; wt.generateMipmaps = false;
    wt.colorSpace = THREE.SRGBColorSpace;
    G.waterTex = wt;
    G.TILE = T; G.TILES_PER_ROW = N;
    return tex;
  };

  // Icon as a data URL for UI (cached)
  const iconCache = {};
  G.iconURL = function (tileIdx) {
    if (iconCache[tileIdx]) return iconCache[tileIdx];
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    x.drawImage(G.atlasCanvas, (tileIdx % N) * T, Math.floor(tileIdx / N) * T, T, T, 0, 0, 32, 32);
    return (iconCache[tileIdx] = c.toDataURL());
  };
})();
