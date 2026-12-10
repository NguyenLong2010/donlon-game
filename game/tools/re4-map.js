// re4-map.js — top-down overview map of the Part 3 island (Đảo Bí Ẩn), straight from the generator.
//   node game/tools/re4-map.js
// Writes outputs/phan3-ban-do.png (4 px per block) and outputs/phan3-ban-do.html (map + labelled zones + legend).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const SRC = path.join(__dirname, '..', 'src'), OUT = path.join(__dirname, '..', '..');
const ctx = { console, Math }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['util.js', 'blocks.js', 're4island.js']) vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
const G = ctx.G;
const W = { WX: 208, WY: 72, WZ: 208, outside: 0, data: new Uint8Array(208 * 72 * 208) };
W.idx = (x, y, z) => x + W.WX * (z + W.WZ * y);
W.inBounds = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < W.WX && y < W.WY && z < W.WZ;
W.get = (x, y, z) => y < 0 ? G.B.BEDROCK : (y >= W.WY || !W.inBounds(x, y, z)) ? 0 : W.data[W.idx(x, y, z)];
W.rawSet = (x, y, z, id) => { if (W.inBounds(x, y, z)) W.data[W.idx(x, y, z)] = id; };
const t0 = Date.now(); const R = G.generateRE4(W); const ms = Date.now() - t0;

// ---- colours (top view)
const C = {
  GRASS: [96, 128, 72], FOREST_FLOOR: [82, 92, 58], TALLGRASS: [96, 128, 72], FERN: [70, 104, 60], DIRT: [120, 92, 64], MUD: [92, 74, 56],
  SAND: [196, 186, 150], SANDSTONE: [190, 176, 136], STONE: [128, 130, 132], MOSSY_COBBLE: [106, 118, 98], GRAVEL: [140, 136, 130], DEEPSTONE: [90, 90, 96],
  WATER: [62, 96, 112], LEAVES: [56, 92, 52], SPRUCE_LEAVES: [40, 66, 52], BIRCH_LEAVES: [104, 140, 70], LOG: [100, 76, 50], OLD_LOG: [86, 70, 54], SPRUCE_LOG: [74, 56, 40],
  PATH: [160, 134, 94], COBBLE: [118, 118, 118], STONEBRICK: [140, 140, 142], MOSSY_BRICK: [116, 124, 112], STAIRS: [150, 150, 152], STAIRS_WOOD: [168, 132, 86],
  PLANKS: [170, 132, 82], OLD_PLANKS: [124, 106, 86], DARK_PLANKS: [82, 58, 36], ROOF_TILE: [132, 70, 54], ROOF_SLATE: [82, 90, 102], THATCH: [184, 152, 84],
  PLASTER: [200, 194, 176], BRICK: [150, 76, 60], CONCRETE: [156, 158, 154], CONCRETE_STAIN: [132, 132, 126], STEEL_PLATE: [104, 108, 110], RUST_METAL: [132, 104, 84],
  STEEL_WALL: [92, 104, 96], GIRDER: [96, 92, 86], GRATE: [110, 112, 114], PIPE: [96, 102, 100], CONTAINER_RED: [140, 56, 46], CONTAINER_BLUE: [56, 82, 110],
  CONTAINER_GREEN: [68, 98, 66], HAZARD: [190, 160, 56], GLASS: [176, 210, 220], STAINED_GLASS: [130, 70, 110], FARMLAND_WET: [92, 70, 48], CROP1: [110, 150, 60],
  CROP2: [150, 170, 60], CROP3: [200, 176, 70], WOOL_GREEN: [70, 120, 60], WOOL_WHITE: [220, 220, 216], WOOL_RED: [170, 50, 50], HAY: [200, 170, 70], SCRAP: [110, 86, 70],
  FENCE: [150, 120, 80], GATE: [120, 120, 124], LANTERN: [250, 220, 140], CEIL_LAMP: [240, 240, 220], WARN_LAMP: [240, 110, 50]
};
const S = 4, WX = 208, WZ = 208, img = Buffer.alloc(WX * S * WZ * S * 3);
const topAt = (x, z) => { let y = 71; while (y > 0) { const id = W.get(x, y, z); if (id && G.BLOCKS[id].render !== 'cross' && G.BLOCKS[id].render !== 'flat') return [y, id]; y--; } return [0, 0]; };
const hAt = (x, z) => topAt(Math.max(0, Math.min(WX - 1, x)), Math.max(0, Math.min(WZ - 1, z)))[0];
for (let z = 0; z < WZ; z++) for (let x = 0; x < WX; x++) {
  const [y, id] = topAt(x, z), key = G.BLOCKS[id] ? G.BLOCKS[id].key : '';
  let c = C[key] || [170, 150, 170];
  if (key === 'WATER') { let d = 0; for (let yy = y; yy > 0 && W.get(x, yy, z) === G.B.WATER; yy--) d++; const k = Math.min(1, d / 10); c = [c[0] * (1 - k * 0.45), c[1] * (1 - k * 0.35), c[2] * (1 - k * 0.2)]; }
  const slope = (hAt(x - 1, z) - hAt(x + 1, z)) * 0.06 + (hAt(x, z - 1) - hAt(x, z + 1)) * 0.06, sh = Math.max(0.6, Math.min(1.35, 0.78 + y / 72 * 0.45 + slope));
  for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) { const i = (((z * S + dy) * WX * S) + x * S + dx) * 3; img[i] = Math.min(255, c[0] * sh); img[i + 1] = Math.min(255, c[1] * sh); img[i + 2] = Math.min(255, c[2] * sh); }
}
// ---- PNG encoder
const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
const crc = buf => { let c = 0xffffffff; for (const v of buf) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const PW = WX * S, PH = WZ * S, raw = Buffer.alloc((PW * 3 + 1) * PH);
for (let y = 0; y < PH; y++) { raw[y * (PW * 3 + 1)] = 0; img.copy(raw, y * (PW * 3 + 1) + 1, y * PW * 3, (y + 1) * PW * 3); }
const ih = Buffer.alloc(13); ih.writeUInt32BE(PW, 0); ih.writeUInt32BE(PH, 4); ih[8] = 8; ih[9] = 2;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(path.join(OUT, 'phan3-ban-do.png'), png);

// ---- HTML with labels
const A = R.anchors, P = (x, z) => `left:${(x / WX * 100).toFixed(2)}%;top:${(z / WZ * 100).toFixed(2)}%`;
const labels = [
  ['A', 'Bến cảng đổ bộ', 88, 176, 'zone'], ['B', 'Khu rừng bí ẩn', 100, 152, 'zone'], ['C', 'Ngôi làng bị bóc lột', 66, 98, 'zone'],
  ['D', 'Nhà tranh La Salaza', R.HUT.x, R.HUT.z, 'zone'], ['E', 'Khu công nghiệp + căn cứ ngầm', 156, 92, 'zone'],
  ['', 'Bãi đáp trực thăng', 70, 164], ['', 'Tàu vận tải', 98, 196], ['', 'Nhà thờ', 66, 70], ['', 'Khu giam giữ', 97, 117], ['', 'Trang trại', 37, 133],
  ['', 'Trạm & trại kiểm lâm', 104, 142], ['', 'Chòi quan sát', 79, 156], ['', 'Nhà máy', 156, 76], ['', 'Đấu trường ngầm (dưới đất)', 154, 104],
  ['', 'Núi phía bắc', 120, 30], ['', 'Sông', 118, 112], ['', 'Ao + suối', 50, 148]
];
const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bản đồ Phần 3</title><style>
:root{--bg:#1d2124;--fg:#e8e6df;--mut:#a9aca7;--acc:#d8b25a}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:16px}
h1{font-size:22px;margin:4px 0 2px}p{color:var(--mut);margin:0 0 12px}
.map{position:relative;width:100%;max-width:832px;aspect-ratio:1;border-radius:8px;overflow:hidden;box-shadow:0 6px 24px #0008}
.map img{width:100%;height:100%;image-rendering:pixelated;display:block}
.lb{position:absolute;transform:translate(-50%,-50%);font-size:12px;white-space:nowrap;background:#000a;padding:1px 6px;border-radius:4px;pointer-events:none}
.lb.zone{font-size:14px;font-weight:700;background:#1d2124e6;border:1px solid var(--acc)}
.lb.zone b{color:var(--acc);margin-right:4px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:16px}
.card{background:#262b2e;border-radius:8px;padding:10px 12px}.card h3{margin:0 0 4px;font-size:15px;color:var(--acc)}.card ul{margin:0;padding-left:18px;color:var(--mut)}
</style></head><body><main>
<h1>Đảo Bí Ẩn — Phần 3 (bản đồ tổng thể)</h1>
<p>Nhìn từ trên xuống, sinh trực tiếp từ bộ tạo bản đồ trong game (1 ô = 1 block, thế giới 208×208, phần đảo ≈ 160×160). Bắc ở trên.</p>
<div class="map"><img src="phan3-ban-do.png" alt="Bản đồ đảo Phần 3">
${labels.map(([k, n, x, z, c]) => `<div class="lb ${c || ''}" style="${P(x, z)}">${k ? `<b>${k}</b>` : ''}${n}</div>`).join('\n')}
</div>
<div class="grid">
<div class="card"><h3>A · Bến cảng đổ bộ</h3><ul><li>Bãi đáp trực thăng + trực thăng (mô hình tĩnh)</li><li>Cầu tàu gỗ, bờ kè đá, tàu vận tải (vào được boong, buồng lái, khoang hàng)</li><li>Nhà kho, container, cần cẩu, xe goòng cũ, đèn, hàng rào</li></ul></div>
<div class="card"><h3>B · Khu rừng bí ẩn</h3><ul><li>Rừng thông/sồi dày, cây chết, bụi, dương xỉ, khúc gỗ mục</li><li>Ao + suối, 2 cầu gỗ, đường mòn đất</li><li>Trạm kiểm lâm, trại (lều, bàn, củi, bản đồ), chòi quan sát, 2 nhà bỏ hoang</li></ul></div>
<div class="card"><h3>C · Ngôi làng bị bóc lột</h3><ul><li>10 nhà dân (khác nhau, có nhà 2 tầng), nhà thờ + tháp chuông leo được</li><li>Quảng trường, giếng, bảng thông báo, 2 nhà kho, trang trại</li><li>2 trạm gác, khu giam giữ (phòng giam, lối tuần tra)</li></ul></div>
<div class="card"><h3>D · Nhà tranh La Salaza</h3><ul><li>Nhà tranh nhỏ trên đồi phía tây bắc làng</li><li>Bàn làm việc ngập giấy tờ, chồng hồ sơ, bản đồ, giá sách, giường, nến</li></ul></div>
<div class="card"><h3>E · Khu công nghiệp</h3><ul><li>Nhà máy: băng chuyền, máy móc, sàn lưới, phòng điều khiển, 2 ống khói</li><li>Bồn chứa, đường ống, bãi kim loại, nhà kho, cổng bảo vệ, hàng rào</li></ul></div>
<div class="card"><h3>E · Căn cứ ngầm (3 tầng)</h3><ul><li>Tầng trên: hành lang, phòng bảo vệ, kho vật tư</li><li>Tầng giữa: phòng thí nghiệm, phòng máy, lưu trữ, phòng điều khiển nhìn xuống đấu trường</li><li>Tầng dưới: đấu trường 45×34, cao 20 block, 6 cột, giếng thang máy</li></ul></div>
</div></main></body></html>`;
fs.writeFileSync(path.join(OUT, 'phan3-ban-do.html'), html);
console.log(`re4 map: generated in ${ms} ms → phan3-ban-do.png (${PW}×${PH}) + phan3-ban-do.html · zones ${R.zones.length}, doors ${R.doors.length}`);
