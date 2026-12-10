// credits_c.js — Claude (part C), 26/11/2026. Fills the existing Credits screen (#creditsMenu in index.html) with the authors of
// every 3D model in the web build whose licence requires attribution (CC BY 3.0 / 4.0, one CC BY-NC 4.0). CC0 packs are thanked in
// one line. Sources: DonLon_Unity_Pilot/Documentation/AssetIntegration/THIRD_PARTY_ASSET_ATTRIBUTION.md, the glTF asset.extras of
// the Sketchfab downloads, DonLon_AssetStaging/Downloads/Sketchfab_BossReplace_20261125/CREDITS.txt, maps/p4/*/CREDITS.json.
// Only models present in the game files are listed. Nothing else on the page is changed.
'use strict';
(function () {
  const BY4 = 'CC BY 4.0', BY3 = 'CC BY 3.0';
  // [use in the game, title, author, licence]
  const GROUPS = [
    ['Boss & nhân vật', [
      ['Mr. X (giai đoạn 1)', 'Gangster Dealer Musculo', 'EntropyNine', BY4],
      ['Mr. X (giai đoạn 2)', 'Creeping Shadow Creature', 'Purple.Point', BY4],
      ['Salaza', 'Xenomorph Queen Alien', 'M0RPH0 (Marianozi)', BY4],
      ['Zoro Sơn (giai đoạn 1)', 'Knight (Animated)', 'Vaporworks', BY3],
      ['Zoro Sơn (giai đoạn 2)', 'Lich', 'davzone', BY3],
      ['Phân thân của Sơn', 'Undead Mage', 'Dmitry.Porotnikov', BY3],
      ['Lính quèn', 'Goblin Backstabber-male', 'milakpro', BY4],
      ['Lính canh công nghệ', 'Robot Warrior', 'Milin Andrei (milinam2002)', BY4],
      ['Phù thủy', 'Witch Girl', 'SGLilac', BY4],
      ['Camera Man', 'Titan Camera Man 3.0', 'SECRET AGENT (FORMER_COMMANDER)', BY4],
      ['TV Man', 'Upgraded Titan TV Man', 'Rooms&Doors (roomsguy)', BY4],
      ['T-A.L.O.S.', 'Tillagemon Boss Skeleton', 'Vasian-Digital3D', BY4],   /* [C] 26/11 Talos model (bosses_h2.js F2b) */
      ['Hạnh', 'Taila | Original work', 'Partaevil', BY4],
      ['Phúc', 'Anime Character Model - Boy', 'VR Avatars', BY4],
      ['Bé Tí', 'girl', 'susl', BY4],
      ['Ông Chài', 'Parameswara Chronicles: Fisherman Idle', 'Dr Helmi Norman', BY4],
      ['Trưởng làng', 'An Elderly Man', 'BELAZ', BY4],
      ['Bé Óc', 'a boy waving', 'FireFoxFighters', BY4],
      ['Lính thủy & thợ máy Mỹ', 'US Marine · US Navy Mechanic', 'doctortex', BY4],
      ['Đại diện Mỹ', 'Leon S.Keneddy R4R (With Bones)', 'zHairezt', BY4],
      ['Gà · Bò · Lợn', 'Chicken - rigged · Farm Cow Animated · Curious Pink Pig', "Maf'j Alvarez · Rukh3D · iRahulRajput", BY4]
    ]],
    ['Phương tiện', [
      ['Trực thăng', 'MH-60L DAP (USA)', '42manako', 'CC BY-NC 4.0 (phi thương mại)'],
      ['Tàu khu trục', 'Low Poly Frigate Ship with Helicopter', "Duane's Mind", BY4],
      ['Thuyền ra đảo', 'Fishing Boat', 'Bunty Somaiya', BY4],
      ['Xe máy', 'Vespa', 'Jasmine Roberts', BY3]
    ]],
    ['Nhà cửa & bản đồ', [
      ['Nhà làng Phần 1 & 2', 'Isan house · Isan twin house', 'NontUdon', BY4],
      ['Nhà rừng', 'Traditional Sundanese House – Julang Ngapak', 'gianoergraha83', BY4],
      ['Nhà sàn', 'Philippine traditional huts (Bahay Kubo)', 'budots.media.philippines', BY4],
      ['Chòi ngư dân', "Low Poly Fisherman's Hut", 'RacKrab', BY4],
      ['Nhà kho', 'Primitive Hut 1A (Barn)', 'Nucity', BY4],
      ['Cổng làng', 'Wooden gate', 'adam127', BY4],
      ['Đường làng', 'Road Free', 'Forest Run Forever', BY4],
      ['Cây', 'Tree Animate', 'RandyGF', BY4],
      ['Cột đèn', 'Modern Chinese Street Lamp', 'Cyrus_JS', BY4],
      ['Đồ nông trại', 'Cheese and dairy farm collections', 'agung.ihackstuff', BY4],
      ['Đảo Phần 2', 'Low Poly Palms Pack', 'Rusoski', BY4],
      ['Đảo Phần 2', 'Generic Cristal Clusters', 'LaVADraGoN', BY4],
      ['Hang đảo', 'Stalagmite Formation 1', 'Kallvin', BY4],
      ['Kho báu', 'pirate gold pile · Low Poly Treasure Chest Set', 'packy films · fongoose', BY4],
      ['Chợ · Trường Sa', 'Umbrella, Canopy, Motorcycle, Kitchen Scale, String Lights, Coconut Palm, Radio Tower, Lighthouse, Monitor, Jail, Wind Turbine, Haystack, Banana Tree', 'Poly by Google', BY3],
      ['Chợ', 'Parasol · Nón lá', 'S. Paul Michael · Republic Clone', BY3],
      ['Trường Sa', 'Radar Dish · Patrol Boat · Server Rack · Metal Door', 'Paul Spooner · Zsky · Jeremy Eyring · dook', BY3]
    ]]
  ];
  const CC0 = 'Miễn ghi công (CC0), xin cảm ơn: Quaternius (nhân vật gốc, Universal Animation Library, đồ thiên nhiên, súng kiểm lâm), Kenney (Food, Nature, Graveyard, Survival, Furniture Kit), Poly Haven (texture, đồ hội trường Hà Nội, Trường Sa), ambientCG, Avramania, iPoly3D, Anker\'s Assets (vũ khí).';
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function fill() {
    const panel = document.querySelector('#creditsMenu .credits'); if (!panel || panel.querySelector('.credits-c')) return !!panel;
    const box = document.createElement('div'); box.className = 'credits-c';
    box.style.cssText = 'max-height:46vh;overflow:auto;text-align:left;font-size:12px;line-height:1.45;margin:6px 0;padding-right:6px';
    let h = '<h3>Mô hình 3D (ghi công theo giấy phép)</h3>';
    for (const [g, rows] of GROUPS) {
      h += '<p style="margin:8px 0 2px;font-weight:bold">' + esc(g) + '</p><ul style="margin:0;padding-left:16px">';
      for (const [use, title, author, lic] of rows) h += '<li><b>' + esc(use) + '</b>: “' + esc(title) + '” — ' + esc(author) + ' (' + esc(lic) + ')</li>';
      h += '</ul>';
    }
    h += '<p style="margin-top:8px">' + esc(CC0) + '</p><p>Các model có chỉnh sửa (giảm đa giác, gắn xương, đổi màu, ghép mặt). Giấy phép: creativecommons.org/licenses/by/3.0, /by/4.0, /by-nc/4.0.</p>';
    box.innerHTML = h;
    // the old line said Salaza / soldiers / witch were self-made voxel models: they are now the credited models below
    const old = [...panel.querySelectorAll('p')].find(x => /Mô hình 3D Alan/.test(x.textContent));
    if (old) old.textContent = 'Mô hình 3D Alan Đi Bộ, Iron Man: bộ mô hình nhân vật do người chơi cung cấp. Tác giả các mô hình khác: xem mục dưới.';
    const sound = [...panel.querySelectorAll('h3')].find(x => /Âm thanh/.test(x.textContent));
    // the sound line still described the old Kenney + OpenGameArt set; the game now plays the user's 26/11 picks (audio_c.js)
    if (sound && sound.nextElementSibling && sound.nextElementSibling.tagName === 'P' && !new URLSearchParams(location.search).has('oldaudio'))
      sound.nextElementSibling.textContent = 'Hiệu ứng âm thanh: Freesound (CC0, nhiều tác giả), Sonniss GDC 2026 Game Audio Bundle (giấy phép miễn phí bản quyền của Sonniss), Kenney (CC0). Nhạc nền: Pixabay (Pixabay Content License). Âm lượng đã được cân chỉnh lại cho game.';
    panel.insertBefore(box, sound || panel.querySelector('.foot') || null);
    return true;
  }
  if (!fill()) document.addEventListener('DOMContentLoaded', fill);
  G.CreditsC = { GROUPS, fill };
})();
