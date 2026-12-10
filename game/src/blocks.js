// blocks.js — block & item definitions
'use strict';
(function () {
  // render: cube | cutout (solid, alpha-tested cube) | cross (plant sprite) | trans (translucent cube)
  // tex: tile index or {top,side,bottom}
  const B = {};
  const DEF = [];
  function def(id, key, o) {
    const d = Object.assign({
      id, key, name: key, solid: true, opaque: true, render: 'cube', tex: 0, hardness: 0.6,
      drop: id, light: 0, unbreakable: false, sound: 'stone', placeable: true
    }, o);
    if (typeof d.tex === 'number') d.tex = { top: d.tex, side: d.tex, bottom: d.tex };
    DEF[id] = d; B[key] = id; return d;
  }
  def(0, 'AIR', { name: 'Không khí', solid: false, opaque: false, render: 'none', drop: 0, placeable: false });
  def(1, 'GRASS', { name: 'Cỏ', tex: { top: 0, side: 1, bottom: 2 }, hardness: 0.45, drop: 2, sound: 'grass' });
  def(2, 'DIRT', { name: 'Đất', tex: 2, hardness: 0.4, sound: 'grass' });
  def(3, 'STONE', { name: 'Đá', tex: 3, hardness: 1.1, drop: 4 });
  def(4, 'COBBLE', { name: 'Đá cuội', tex: 4, hardness: 1.1 });
  def(5, 'LOG', { name: 'Gỗ khúc', tex: { top: 6, side: 5, bottom: 6 }, hardness: 0.8, sound: 'wood' });
  def(6, 'PLANKS', { name: 'Ván gỗ', tex: 7, hardness: 0.6, sound: 'wood' });
  def(7, 'LEAVES', { name: 'Lá cây', tex: 8, hardness: 0.15, drop: 0, render: 'cutout', opaque: false, sound: 'grass' });
  def(8, 'SAND', { name: 'Cát', tex: 9, hardness: 0.4, sound: 'grass' });
  def(9, 'GLASS', { name: 'Kính', tex: 10, hardness: 0.3, render: 'trans', opaque: false, drop: 0 });
  def(10, 'GOLD_ORE', { name: 'Quặng vàng', tex: 11, hardness: 1.3, light: 4, drop: 107, placeable: false });
  def(11, 'MOUNTAIN', { name: 'Đá núi', tex: 12, unbreakable: true, placeable: false });
  def(12, 'BEDROCK', { name: 'Đá gốc', tex: 13, unbreakable: true, placeable: false });
  def(13, 'GATE', { name: 'Cổng sắt', tex: 14, render: 'cutout', opaque: false, unbreakable: true, placeable: false });
  def(14, 'BRICK', { name: 'Gạch', tex: 15, hardness: 1.0 });
  def(15, 'WOOL_RED', { name: 'Len đỏ', tex: 16, hardness: 0.3, sound: 'grass' });
  def(16, 'WOOL_WHITE', { name: 'Len trắng', tex: 17, hardness: 0.3, sound: 'grass' });
  def(17, 'WOOL_YELLOW', { name: 'Len vàng', tex: 18, hardness: 0.3, sound: 'grass' });
  def(18, 'WOOL_BLUE', { name: 'Len xanh', tex: 19, hardness: 0.3, sound: 'grass' });
  def(19, 'HAY', { name: 'Kiện rơm', tex: { top: 21, side: 20, bottom: 21 }, hardness: 0.3, sound: 'grass' });
  def(20, 'FARMLAND', { name: 'Đất đã cày', tex: { top: 22, side: 2, bottom: 2 }, hardness: 0.4, drop: 2, sound: 'grass', placeable: false });
  def(21, 'FARMLAND_WET', { name: 'Đất ẩm', tex: { top: 23, side: 2, bottom: 2 }, hardness: 0.4, drop: 2, sound: 'grass', placeable: false });
  def(22, 'CROP0', { name: 'Mầm lúa', tex: 24, render: 'cross', solid: false, opaque: false, hardness: 0, drop: 0, sound: 'grass', placeable: false });
  def(23, 'CROP1', { name: 'Lúa non', tex: 25, render: 'cross', solid: false, opaque: false, hardness: 0, drop: 0, sound: 'grass', placeable: false });
  def(24, 'CROP2', { name: 'Lúa xanh', tex: 26, render: 'cross', solid: false, opaque: false, hardness: 0, drop: 0, sound: 'grass', placeable: false });
  def(25, 'CROP3', { name: 'Lúa chín', tex: 27, render: 'cross', solid: false, opaque: false, hardness: 0, drop: 106, sound: 'grass', placeable: false });
  def(26, 'TORCH', { name: 'Đuốc', tex: 28, render: 'cross', solid: false, opaque: false, hardness: 0, light: 14, sound: 'wood' });
  def(27, 'LAVA', { name: 'Dung nham', tex: 29, solid: false, opaque: true, light: 15, unbreakable: true, placeable: false });
  def(28, 'WATER', { name: 'Nước', tex: 30, render: 'trans', solid: false, opaque: false, unbreakable: true, placeable: false });
  def(29, 'TERRACOTTA', { name: 'Đất nung', tex: 31, hardness: 0.9 });
  def(30, 'CHECKPOINT', { name: 'Checkpoint', tex: 32, light: 11, unbreakable: true, placeable: false });
  def(31, 'FINISH', { name: 'Cổng đích', tex: 33, light: 13, unbreakable: true, placeable: false });
  def(32, 'LANTERN', { name: 'Đèn lồng đá', tex: 34, light: 15, hardness: 0.5, sound: 'glass' });
  def(33, 'BOUNCE', { name: 'Bục nhảy', tex: { top: 35, side: 36, bottom: 36 }, unbreakable: true, placeable: false });
  def(34, 'FLOWER_RED', { name: 'Hoa đỏ', tex: 37, render: 'cross', solid: false, opaque: false, hardness: 0, sound: 'grass' });
  def(35, 'FLOWER_YELLOW', { name: 'Hoa vàng', tex: 38, render: 'cross', solid: false, opaque: false, hardness: 0, sound: 'grass' });
  def(36, 'TALLGRASS', { name: 'Cỏ cao', tex: 39, render: 'cross', solid: false, opaque: false, hardness: 0, drop: 104, sound: 'grass', placeable: false });
  def(37, 'FENCE', { name: 'Hàng rào', tex: 40, render: 'cutout', opaque: false, hardness: 0.6, sound: 'wood' });
  def(38, 'BOOKSHELF', { name: 'Giá sách', tex: { top: 7, side: 41, bottom: 7 }, hardness: 0.6, sound: 'wood' });
  def(39, 'GOLD_BLOCK', { name: 'Khối vàng', tex: 42, hardness: 1.5, light: 3 });
  def(40, 'DARK_PLANKS', { name: 'Ván sẫm', tex: 43, hardness: 0.6, sound: 'wood' });
  def(41, 'WOOL_GREEN', { name: 'Len lục', tex: 44, hardness: 0.3, sound: 'grass' });
  def(42, 'STONEBRICK', { name: 'Gạch đá', tex: 45, hardness: 1.2 });
  def(43, 'PATH', { name: 'Đường đất', tex: { top: 46, side: 2, bottom: 2 }, hardness: 0.4, drop: 2, sound: 'grass' });
  def(44, 'GRAVEL', { name: 'Sỏi', tex: 47, hardness: 0.5, sound: 'grass' });
  // ---- Skull Island (Part 2) materials
  def(45, 'PALM_LOG', { name: 'Gỗ cọ', tex: { top: 49, side: 48, bottom: 49 }, hardness: 0.8, sound: 'wood' });
  def(46, 'PALM_LEAVES', { name: 'Lá cọ', tex: 50, hardness: 0.15, drop: 0, render: 'cutout', opaque: false, leaf: true, sound: 'grass' });
  def(47, 'MOSSY_COBBLE', { name: 'Đá rêu', tex: 51, hardness: 1.1 });
  def(48, 'MUSHROOM_RED', { name: 'Nấm đỏ', tex: 52, render: 'cross', solid: false, opaque: false, hardness: 0, sound: 'grass' });
  def(49, 'MUSHROOM_BROWN', { name: 'Nấm nâu', tex: 53, render: 'cross', solid: false, opaque: false, hardness: 0, sound: 'grass' });
  def(50, 'CRYSTAL', { name: 'Tinh thể', tex: 54, light: 12, hardness: 1.0, sound: 'glass' });
  def(51, 'DEEPSTONE', { name: 'Đá sâu', tex: 55, hardness: 1.5 });
  def(52, 'DRIPSTONE', { name: 'Nhũ đá', tex: 56, render: 'cross', solid: false, opaque: false, hardness: 0.3 });
  def(53, 'CHEST', { name: 'Rương', tex: { top: 58, side: 57, bottom: 58 }, hardness: 0.6, sound: 'wood' });
  def(54, 'BARREL', { name: 'Thùng gỗ', tex: { top: 60, side: 59, bottom: 60 }, hardness: 0.6, sound: 'wood' });
  def(55, 'CRAFT_TABLE', { name: 'Bàn chế tạo', tex: { top: 62, side: 61, bottom: 7 }, hardness: 0.6, sound: 'wood' });
  def(56, 'SANDSTONE', { name: 'Đá cát', tex: { top: 74, side: 63, bottom: 74 }, hardness: 0.9 });
  def(57, 'BIRCH_LOG', { name: 'Gỗ bạch dương', tex: { top: 6, side: 75, bottom: 6 }, hardness: 0.8, sound: 'wood' });
  def(58, 'BIRCH_LEAVES', { name: 'Lá bạch dương', tex: 76, hardness: 0.15, drop: 0, render: 'cutout', opaque: false, leaf: true, sound: 'grass' });
  def(59, 'BED', { name: 'Giường', tex: { top: 77, side: 16, bottom: 7 }, hardness: 0.3, sound: 'grass' });
  def(60, 'OIL', { name: 'Dầu mỏ', tex: 78, render: 'trans', solid: false, opaque: false, unbreakable: true, placeable: false });
  def(61, 'STAIRS', { name: 'Bậc thang đá', tex: { top: 80, side: 79, bottom: 45 }, hardness: 1.2, step: true });
  def(62, 'STAIRS_WOOD', { name: 'Bậc thang gỗ', tex: { top: 7, side: 81, bottom: 7 }, hardness: 0.6, step: true, sound: 'wood' });
  // ---- Part 3 island (Đảo Bí Ẩn) materials: weathered wood, roofs, industrial metal & concrete, forest floor
  def(63, 'OLD_PLANKS', { name: 'Ván gỗ cũ', tex: 99, hardness: 0.6, sound: 'wood' });
  def(64, 'OLD_LOG', { name: 'Gỗ khúc cũ', tex: { top: 6, side: 100, bottom: 6 }, hardness: 0.8, sound: 'wood' });
  def(65, 'MOSSY_BRICK', { name: 'Gạch đá rêu', tex: 101, hardness: 1.2 });
  def(66, 'ROOF_TILE', { name: 'Ngói cũ', tex: 102, hardness: 0.9 });
  def(67, 'ROOF_SLATE', { name: 'Ngói đá', tex: 103, hardness: 0.9 });
  def(68, 'THATCH', { name: 'Mái rơm', tex: { top: 104, side: 105, bottom: 105 }, hardness: 0.3, sound: 'grass' });
  def(69, 'PLASTER', { name: 'Tường vữa', tex: 106, hardness: 0.8 });
  def(70, 'CONCRETE', { name: 'Bê tông', tex: 107, hardness: 1.4 });
  def(71, 'CONCRETE_STAIN', { name: 'Bê tông ố', tex: 108, hardness: 1.4 });
  def(72, 'STEEL_PLATE', { name: 'Sàn thép', tex: 109, hardness: 1.6, sound: 'stone' });
  def(73, 'RUST_METAL', { name: 'Tôn gỉ', tex: 110, hardness: 1.2 });
  def(74, 'STEEL_WALL', { name: 'Vách thép', tex: 111, hardness: 1.6 });
  def(75, 'GIRDER', { name: 'Dầm thép', tex: 112, render: 'cutout', opaque: false, hardness: 1.6 });
  def(76, 'GRATE', { name: 'Sàn lưới thép', tex: 113, render: 'cutout', opaque: false, hardness: 1.2 });
  def(77, 'PIPE', { name: 'Ống thép', tex: { top: 115, side: 114, bottom: 115 }, hardness: 1.4 });
  def(78, 'CONTAINER_RED', { name: 'Container đỏ', tex: { top: 119, side: 116, bottom: 119 }, hardness: 1.6 });
  def(79, 'CONTAINER_BLUE', { name: 'Container xanh', tex: { top: 119, side: 117, bottom: 119 }, hardness: 1.6 });
  def(80, 'CONTAINER_GREEN', { name: 'Container lục', tex: { top: 119, side: 118, bottom: 119 }, hardness: 1.6 });
  def(81, 'HAZARD', { name: 'Vạch cảnh báo', tex: 120, hardness: 1.4 });
  def(82, 'WARN_LAMP', { name: 'Đèn cảnh báo', tex: 121, light: 10, hardness: 0.5, sound: 'glass' });
  def(83, 'CEIL_LAMP', { name: 'Đèn trần', tex: 122, light: 14, hardness: 0.5, sound: 'glass' });
  def(84, 'MACHINE', { name: 'Máy móc', tex: { top: 109, side: 123, bottom: 109 }, hardness: 1.6 });
  def(85, 'CONVEYOR', { name: 'Băng chuyền', tex: { top: 124, side: 125, bottom: 109 }, hardness: 1.4 });
  def(86, 'STEEL_DOOR', { name: 'Cửa thép', tex: 126, hardness: 2, unbreakable: true, placeable: false });
  def(87, 'SPRUCE_LOG', { name: 'Gỗ thông', tex: { top: 128, side: 127, bottom: 128 }, hardness: 0.8, sound: 'wood' });
  def(88, 'SPRUCE_LEAVES', { name: 'Lá thông', tex: 129, hardness: 0.15, drop: 0, render: 'cutout', opaque: false, leaf: true, sound: 'grass' });
  def(89, 'FOREST_FLOOR', { name: 'Đất rừng', tex: { top: 130, side: 131, bottom: 2 }, hardness: 0.45, drop: 2, sound: 'grass' });
  def(90, 'MUD', { name: 'Bùn', tex: 132, hardness: 0.4, sound: 'grass' });
  def(91, 'FERN', { name: 'Dương xỉ', tex: 133, render: 'cross', solid: false, opaque: false, hardness: 0, drop: 0, sound: 'grass' });
  def(92, 'PAPERS', { name: 'Giấy tờ', tex: 134, render: 'flat', solid: false, opaque: false, hardness: 0, drop: 0, sound: 'grass' });
  def(93, 'FILES', { name: 'Chồng hồ sơ', tex: { top: 136, side: 135, bottom: 136 }, hardness: 0.3, sound: 'wood' });
  def(94, 'STAINED_GLASS', { name: 'Kính màu', tex: 137, render: 'trans', opaque: false, hardness: 0.3, drop: 0 });
  def(95, 'WINDOW_LIT', { name: 'Cửa sổ sáng đèn', tex: 138, light: 9, hardness: 0.3, sound: 'glass', drop: 0 });
  def(96, 'MAP_BOARD', { name: 'Bảng bản đồ', tex: { top: 7, side: 139, bottom: 7 }, hardness: 0.6, sound: 'wood' });
  def(97, 'TABLE', { name: 'Bàn gỗ', tex: { top: 99, side: 140, bottom: 99 }, render: 'cutout', opaque: false, hardness: 0.6, sound: 'wood' });
  def(98, 'CANDLE', { name: 'Nến', tex: 141, render: 'cross', solid: false, opaque: false, light: 11, hardness: 0, sound: 'wood' });
  def(99, 'SCRAP', { name: 'Đống sắt vụn', tex: 142, hardness: 1.2 });
  DEF[7].leaf = true; // oak leaves

  // Items (ids >= 100). icon = atlas tile
  const ITEMS = {
    100: { key: 'STICK', name: 'Que gỗ', icon: 64 },
    101: { key: 'WOOD_SWORD', name: 'Kiếm gỗ', icon: 65, tool: 'sword', damage: 4, stack: 1 },
    102: { key: 'STONE_SWORD', name: 'Kiếm đá', icon: 66, tool: 'sword', damage: 5, stack: 1 },
    103: { key: 'HOE', name: 'Cuốc', icon: 67, tool: 'hoe', stack: 1 },
    104: { key: 'SEEDS', name: 'Hạt giống', icon: 68, tool: 'seeds' },
    105: { key: 'CAN', name: 'Bình tưới', icon: 69, tool: 'can', stack: 1 },
    106: { key: 'WHEAT', name: 'Lúa mì', icon: 70 },
    107: { key: 'GOLD', name: 'Vàng thô', icon: 71 },
    108: { key: 'BREAD', name: 'Bánh mì', icon: 72, food: 6 },
    109: { key: 'CONTRACT', name: 'Hợp đồng', icon: 73, stack: 1 },
    // ---- weapons & combat gear (see weapons.js for stats)
    110: { key: 'IRON_SWORD', name: 'Kiếm sắt', icon: 82, tool: 'weapon', stack: 1 },
    111: { key: 'GOLD_SWORD', name: 'Kiếm vàng', icon: 83, tool: 'weapon', stack: 1 },
    112: { key: 'DIAMOND_SWORD', name: 'Kiếm kim cương', icon: 84, tool: 'weapon', stack: 1 },
    113: { key: 'BATTLE_AXE', name: 'Rìu chiến', icon: 85, tool: 'weapon', stack: 1 },
    114: { key: 'SPEAR', name: 'Giáo dài', icon: 86, tool: 'weapon', stack: 1 },
    115: { key: 'WAR_HAMMER', name: 'Búa chiến', icon: 87, tool: 'weapon', stack: 1 },
    116: { key: 'BOW', name: 'Cung', icon: 88, tool: 'weapon', stack: 1 },
    117: { key: 'CROSSBOW', name: 'Nỏ', icon: 89, tool: 'weapon', stack: 1 },
    118: { key: 'ARROW', name: 'Mũi tên', icon: 90 },
    119: { key: 'SHIELD', name: 'Khiên', icon: 91, stack: 1 },
    120: { key: 'BOMB', name: 'Bom', icon: 92, tool: 'weapon', stack: 16 },
    121: { key: 'DIAMOND_ARMOR', name: 'Bộ giáp kim cương', icon: 93, stack: 1 },
    122: { key: 'OIL_BARREL', name: 'Thùng dầu mỏ', icon: 94 },
    123: { key: 'EMPTY_BARREL', name: 'Thùng rỗng', icon: 95, tool: 'barrel' },
    124: { key: 'RADIO', name: 'Bộ đàm', icon: 96, tool: 'radio', stack: 1 },
    125: { key: 'DIAMOND_SHIELD', name: 'Khiên kim cương', icon: 97, stack: 1 },
    126: { key: 'SWORD_BAT', name: 'Kiếm lửa', icon: 98, tool: 'weapon', stack: 1 }
  };
  const I = {};
  for (const id in ITEMS) { ITEMS[id].id = +id; I[ITEMS[id].key] = +id; }

  G.B = B; G.BLOCKS = DEF; G.ITEMS = ITEMS; G.I = I;
  G.isBlockItem = id => id > 0 && id < 100;
  G.itemName = id => (id < 100 ? (DEF[id] ? DEF[id].name : '?') : (ITEMS[id] ? ITEMS[id].name : '?'));
  G.itemIcon = id => (id < 100 ? DEF[id].tex.side : ITEMS[id].icon);
  G.itemStack = id => (id >= 100 && ITEMS[id] && ITEMS[id].stack) || 64;
})();
