// part2models.js — Part2CharacterFactory: in-game boss rigs (rework v2, matched to the reference images)
//   luffy-dat-reference.png          -> G.createLuffyDat()  iron colossus: bent horns, huge fists, engraved chest,
//                                                            double-bit battle axe on the back, EMPTY visor (face slot)
//   zoro-son-reference.png           -> G.createZoroP1()    square Minecraft head with a VOXEL face (geometry pixels,
//                                                            no image), full iron helmet, iron armour, sword + shield
//   zoro-son-phase2-ref1/ref2.png    -> G.createZoroP2()    floating hooded wraith: layered tattered purple robe,
//                                                            bone pauldrons, chain + glowing gem, magic circles
// Iron / cloth / bone surfaces use small procedural pixel textures (NearestFilter) tiled at a constant pixel size,
// so every part reads as Minecraft-style pixels instead of flat plastic. External API (used by bossfight.js,
// part2.js, trailer.js) is unchanged: root, model, face(), update(), trigger(), flash(), kneel, blocking,
// defeated, hover, scaleMul/setScaleMul(), setNameVisible(), dispose().
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  // ------------------------------------------------------------------ pixel textures (cached, shared)
  const texCache = {};
  function pixTex(key, w, h, draw) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); draw(x, w, h, G.rng(key.length * 977 + key.charCodeAt(0)));
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    return (texCache[key] = t);
  }
  const px = (x, c, X, Y) => { x.fillStyle = c; x.fillRect(X, Y, 1, 1); };
  const shade = (v) => { v = Math.max(0, Math.min(255, Math.round(v))); return `rgb(${v},${v},${v})`; };
  // neutral iron plate (tinted by material colour): noisy grey, light top/left bevel, dark bottom/right, rivets
  const ironTex = () => pixTex('iron', 16, 16, (x, w, h, R) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let v = 205 + (R() - 0.5) * 34;
      if (i === 0 || j === 0) v += 30; if (i === w - 1 || j === h - 1) v -= 55;
      if ((i === 1 || j === 1) && i < w - 1 && j < h - 1) v += 12;
      px(x, shade(v), i, j);
    }
    for (const [i, j] of [[3, 3], [12, 3], [3, 12], [12, 12]]) { px(x, shade(250), i, j); px(x, shade(120), i + 1, j + 1); }
  });
  // shiny iron for Zoro (reference has bright white highlight pixels)
  const shinyTex = () => pixTex('shiny', 16, 16, (x, w, h, R) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let v = 210 + (R() - 0.5) * 22; if (j === h - 1 || i === w - 1) v -= 40; if (j === 0) v += 18;
      px(x, shade(v), i, j);
    }
    for (let k = 0; k < 5; k++) { const i = 1 + Math.floor(R() * 13), j = 1 + Math.floor(R() * 13); px(x, '#ffffff', i, j); px(x, '#ffffff', i + 1, j); px(x, shade(238), i, j + 1); }
  });
  // engraved chest panel for Luffy: swirl/rune lines like the reference
  const engraveTex = () => pixTex('engrave', 32, 16, (x, w, h, R) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x, shade(200 + (R() - 0.5) * 30), i, j);
    const dark = '#5d5a52';
    const spiral = (cx, cy, dir) => { for (let a = 0; a < 9.5; a += 0.22) { const r = 0.4 + a * 0.42; px(x, dark, Math.round(cx + Math.cos(a * dir) * r), Math.round(cy + Math.sin(a) * r)); } };
    spiral(7, 8, 1); spiral(24, 8, -1);
    for (let k = 0; k <= 4; k++) { px(x, dark, 15 - k, 3 + k); px(x, dark, 16 + k, 3 + k); px(x, dark, 15 - k, 12 - k); px(x, dark, 16 + k, 12 - k); } // diamond rune
    for (let j = 6; j <= 9; j++) px(x, dark, 15, j), px(x, dark, 16, j);
    for (let i = 0; i < w; i++) { px(x, shade(235), i, 0); px(x, shade(110), i, h - 1); }
  });
  // vertical cloth streaks for the Phase 2 robe (tinted purple by the material)
  const robeTex = () => pixTex('robe', 16, 16, (x, w, h, R) => {
    const cols = []; for (let i = 0; i < w; i++) cols.push(150 + R() * 80);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let v = cols[i] + (R() - 0.5) * 26; if (R() < 0.04) v -= 70;
      px(x, shade(v), i, j);
    }
  });
  // bone / skull block (beige with dark holes) for the Phase 2 pauldrons
  const boneTex = () => pixTex('bone', 8, 8, (x, w, h, R) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) x.fillStyle = `rgb(${200 + R() * 25 | 0},${186 + R() * 22 | 0},${158 + R() * 20 | 0})`, x.fillRect(i, j, 1, 1);
    for (const [i, j] of [[2, 2], [5, 2], [2, 3], [5, 3], [3, 5], [4, 5], [1, 6], [6, 6]]) px(x, '#3d3630', i, j);
  });
  // magic circle (ring with runes) for hands and floor
  const circleTex = () => pixTex('circle', 64, 64, (x, w) => {
    const c = w / 2;
    x.clearRect(0, 0, w, w);
    const ring = (r, col) => { for (let a = 0; a < Math.PI * 2; a += 0.02) px(x, col, Math.round(c + Math.cos(a) * r), Math.round(c + Math.sin(a) * r)); };
    ring(30, '#ffd0ff'); ring(29, '#e070ff'); ring(21, '#f0a0ff'); ring(12, '#e070ff');
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; for (let r = 22; r < 29; r += 1) if ((r + k) % 3) px(x, '#f6c8ff', Math.round(c + Math.cos(a) * r), Math.round(c + Math.sin(a) * r)); }
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, b = (k + 2) / 6 * Math.PI * 2; for (let s = 0; s <= 1; s += 0.03) px(x, '#e070ff', Math.round(c + (Math.cos(a) * (1 - s) + Math.cos(b) * s) * 21), Math.round(c + (Math.sin(a) * (1 - s) + Math.sin(b) * s) * 21)); }
  });
  // constant pixel density on every box face (u = model units per texture repeat)
  function tileUV(geo, w, h, d, u) {
    const uv = geo.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) { const [a, b] = dims[f]; for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * a / u, uv.getY(k) * b / u); } }
    uv.needsUpdate = true;
  }

  // ------------------------------------------------------------------ rig
  class Rig {
    constructor(name, scale, footY, tagColor) {
      this.name = name; this.baseScale = scale; this.mats = []; this.bones = {}; this.timers = {}; this.state = 'idle'; this.t = Math.random() * 5;
      this.root = new THREE.Group();
      this.model = new THREE.Group(); this.model.scale.setScalar(scale); this.root.add(this.model);
      this.footY = footY; this.model.position.y = footY * scale;
      this.yaw = 0; this.targetYaw = 0; this.speed = 0; this.hover = 0; this.scaleMul = 1;
      this.nameTag = G.makeNameTag ? G.makeNameTag(name, tagColor) : null;
      if (this.nameTag) { this.root.add(this.nameTag); }
    }
    // kind 'l' = lit Lambert, 'basic' = unlit (glow). opts: emissive, map, tile, transparent/opacity, side, depthWrite
    mat(kind, color, opts) {
      opts = opts || {};
      const p = { color };
      if (opts.map) p.map = opts.map;
      if (opts.transparent) { p.transparent = true; p.opacity = opts.opacity == null ? 1 : opts.opacity; }
      if (opts.side) p.side = opts.side; if (opts.depthWrite === false) p.depthWrite = false;
      let m;
      if (kind === 'basic') m = new THREE.MeshBasicMaterial(p);
      else { p.emissive = opts.emissive || '#000000'; if (opts.emissive) p.emissiveIntensity = opts.emissiveIntensity || 1; m = new THREE.MeshLambertMaterial(p); }
      m.userData.baseEmissive = m.emissive ? m.emissive.clone() : null;
      if (opts.tile) m.userData.tile = opts.tile;
      this.mats.push(m); return m;
    }
    bone(name, parent, pivot, parentPivot) {
      const g = new THREE.Group(); g.position.copy(pivot).sub(parentPivot || V3(0, 0, 0)); (parent || this.model).add(g);
      g.userData.pivot = pivot.clone(); this.bones[name] = g; return g;
    }
    box(bone, w, h, d, m, x, y, z, rx, ry, rz) {
      const geo = new THREE.BoxGeometry(w, h, d); if (m.userData.tile) tileUV(geo, w, h, d, m.userData.tile);
      const o = new THREE.Mesh(geo, m); const pv = bone.userData.pivot || V3(0, 0, 0);
      o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); bone.add(o); return o;
    }
    cyl(bone, r1, r2, h, m, x, y, z, rx, ry, rz, seg) {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 8), m); const pv = bone.userData.pivot || V3(0, 0, 0);
      o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); bone.add(o); return o;
    }
    sph(bone, r, m, x, y, z, seg) {
      const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg || 14, 10), m); const pv = bone.userData.pivot || V3(0, 0, 0);
      o.position.set(x - pv.x, y - pv.y, z - pv.z); bone.add(o); return o;
    }
    // a voxel "pixel" row on a face: cells = [[col,row,colour],...] on a grid of size p, top-left at (x0,y0), at depth z
    pixels(bone, cells, p, x0, y0, z, depth) {
      const cache = {};
      for (const [c, r, col] of cells) {
        const m = cache[col] || (cache[col] = this.mat('l', col));
        this.box(bone, p, p, depth || 0.04, m, x0 + (c + 0.5) * p, y0 - (r + 0.5) * p, z);
      }
    }
    face(yaw, instant) { this.targetYaw = yaw; if (instant) this.yaw = yaw; }
    trigger(k, d) { this.timers[k] = d; }
    setAnim(s) { this.state = s; }
    setPose(name, k) { this.pose = this.pose || {}; this.pose.name = name; this.pose.k = k; this._poseT = 0.12; }
    flash() { this.timers.flash = 0.16; }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = v; }
    setScaleMul(k) { this.scaleMul = k; }
    update(dt, speed) {
      this.t += dt; for (const k in this.timers) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      this.yaw += G.angleDiff(this.yaw, this.targetYaw) * Math.min(1, dt * 10);
      this.model.rotation.y = this.yaw;
      const sc = this.baseScale * this.scaleMul;
      const cur = this.model.scale.x; const ns = cur + (sc - cur) * Math.min(1, dt * 3); this.model.scale.setScalar(ns);
      this.model.position.y = this.footY * ns + this.hover;
      if (this.nameTag) this.nameTag.position.y = this.tagY * (ns / this.baseScale) + this.hover;
      this.speed = speed || 0;
      this.animate(dt, this.speed);
      const fl = this.timers.flash > 0;
      if (fl !== this._fl) { this._fl = fl; for (const m of this.mats) if (m.emissive && m.userData.baseEmissive) { if (fl) m.emissive.set('#b01010'); else m.emissive.copy(m.userData.baseEmissive); } }
    }
    dispose() {
      this.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } });
      for (const m of this.mats) m.dispose(); // shared pixel textures stay cached
      if (this.nameTag && G.disposeNameTag) G.disposeNameTag(this.nameTag);   // [B] CanvasTexture + sprite material leaked
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }

  // ================================================================== LUFFY ĐẠT (iron colossus)
  G.createLuffyDat = function () {
    const r = new Rig('Luffy Đạt', 0.55, 2.16, '#ffb35a'); r.tagY = 4.05;
    const T = ironTex(), E = engraveTex(), U = 0.55;
    const steel = r.mat('l', 0xa8a69c, { map: T, tile: U }), steelLight = r.mat('l', 0xd2cfc3, { map: T, tile: U });
    const steelDark = r.mat('l', 0x6a6c68, { map: T, tile: U }), panel = r.mat('l', 0xd6d2c4, { map: E });
    const black = r.mat('l', 0x050607), red = r.mat('basic', 0xff2a2a), haft = r.mat('l', 0x4a4440, { map: T, tile: 0.3 });
    const torso = r.bone('torso', r.model, V3(0, -0.3, 0));
    // legs: thigh, knee guard, greave, heavy boot
    for (const s of [-1, 1]) {
      const leg = r.bone(s < 0 ? 'legL' : 'legR', r.model, V3(s * 0.68, -0.65, 0));
      r.box(leg, 0.98, 0.78, 0.98, steel, s * 0.68, -0.98, 0);
      r.box(leg, 1.04, 0.42, 1.0, steelLight, s * 0.68, -1.42, 0.1);
      r.box(leg, 0.88, 0.5, 0.86, steelDark, s * 0.68, -1.72, 0);
      r.box(leg, 1.02, 0.36, 1.32, steel, s * 0.68, -1.98, 0.16);
    }
    // hips, belly, huge chest (deep), engraved breastplate, collar
    r.box(torso, 2.1, 0.55, 1.3, steelDark, 0, -0.25, 0);
    r.box(torso, 2.45, 0.72, 1.45, steel, 0, 0.32, 0);
    r.box(torso, 3.1, 1.42, 1.7, steelLight, 0, 1.18, 0);
    r.box(torso, 2.3, 0.95, 0.06, panel, 0, 1.12, 0.88);
    for (const y of [0.62, 1.86]) r.box(torso, 3.16, 0.1, 1.74, steelDark, 0, y, 0);
    r.box(torso, 1.9, 0.32, 1.45, steelDark, 0, 1.96, -0.02);
    r.box(torso, 2.6, 1.2, 0.14, steel, 0, 1.15, -0.9);
    // double-bit battle axe carried on the back (reference)
    const axe = r.bone('axe', torso, V3(0, 1.2, -1.05), torso.userData.pivot), AA = 0.55, bladeMat = r.mat('l', 0xe8e6dc, { map: T, tile: 0.4 });
    r.box(axe, 0.18, 4.3, 0.18, haft, 0, 1.2, -1.05, 0, 0, AA);
    {
      const hx = -Math.sin(AA) * 1.95, hy = 1.2 + Math.cos(AA) * 1.95;     // axe head sits above the left shoulder
      r.box(axe, 0.34, 0.5, 0.3, steelDark, hx, hy, -1.08, 0, 0, AA);
      for (const s of [-1, 1]) {
        const cx = hx + Math.cos(AA) * s * 0.7, cy = hy + Math.sin(AA) * s * 0.7;
        r.box(axe, 0.95, 1.25, 0.12, bladeMat, cx, cy, -1.1, 0, 0, AA);
        r.box(axe, 0.14, 1.3, 0.16, steelDark, cx + Math.cos(AA) * s * 0.48, cy + Math.sin(AA) * s * 0.48, -1.1, 0, 0, AA);
      }
    }
    // arms: big pauldron, upper arm, elbow, gauntlet, huge fist with knuckle plate
    for (const s of [-1, 1]) {
      const arm = r.bone(s < 0 ? 'armL' : 'armR', torso, V3(s * 1.72, 1.4, 0), torso.userData.pivot);
      r.box(arm, 1.2, 0.62, 1.38, steelLight, s * 1.92, 1.72, 0, 0, 0, s * 0.16);
      r.box(arm, 0.8, 1.0, 0.84, steel, s * 2.02, 0.98, 0);
      r.box(arm, 0.74, 0.38, 0.9, steelDark, s * 2.04, 0.36, 0);
      r.box(arm, 1.0, 0.92, 1.08, steelLight, s * 2.06, -0.24, 0.02);
      r.box(arm, 1.2, 0.86, 1.2, steel, s * 2.08, -0.98, 0.06);
      r.box(arm, 1.24, 0.22, 0.2, steelDark, s * 2.08, -0.8, 0.62);
    }
    // head: horned helmet, EMPTY visor (face slot for the user's design) with glowing red eyes
    const head = r.bone('head', torso, V3(0, 1.98, 0), torso.userData.pivot);
    r.box(head, 0.95, 0.4, 0.95, steelDark, 0, 2.08, 0);
    r.box(head, 1.6, 1.3, 1.4, steelLight, 0, 2.72, 0);
    r.box(head, 1.72, 0.24, 1.52, steelDark, 0, 3.3, 0);
    r.box(head, 1.2, 0.3, 1.2, steel, 0, 3.5, -0.05);
    r.box(head, 0.86, 0.86, 0.08, black, 0, 2.62, 0.71);          // EMPTY face slot (visor) — face added later by the user
    r.box(head, 0.2, 0.13, 0.05, red, -0.22, 2.82, 0.76); r.box(head, 0.2, 0.13, 0.05, red, 0.22, 2.82, 0.76);
    r.box(head, 0.18, 0.86, 0.12, steel, 0, 2.62, 0.72);          // nose guard splits the visor like the reference
    for (const s of [-1, 1]) {                                      // bent horns: out, then up
      r.box(head, 0.95, 0.3, 0.34, steelLight, s * 1.12, 3.25, 0, 0, 0, s * 0.35);
      r.box(head, 0.3, 1.05, 0.32, steelLight, s * 1.55, 3.85, 0, 0, 0, s * -0.12);
      r.box(head, 0.22, 0.4, 0.24, steel, s * 1.6, 4.5, 0, 0, 0, s * -0.2);
    }
    r.animate = function (dt, sp) {
      const b = this.bones, t = this.t, T = this.timers;
      let legA = 0, aL = 0, aR = 0, aLz = 0, aRz = 0, tx = 0, hx = 0, hop = 0;
      if (sp > 0.1) { legA = Math.sin(t * (3 + sp)) * 0.45; aL = -legA * 0.6; aR = legA * 0.6; hop = Math.abs(Math.sin(t * (3 + sp))) * 0.08; }
      else { tx = Math.sin(t * 1.6) * 0.03; aLz = -0.05; aRz = 0.05; }
      if (T.windup > 0) { aR = -2.4; aRz = 0.3; tx = -0.12; }
      if (T.punch > 0) { const k = 1 - T.punch / 0.3; aR = G.lerp(-2.4, -1.2, k); aRz = 0.1; tx = 0.25; }
      if (T.combo > 0) { const k = Math.sin(this.t * 22); aR = -1.3 + k * 0.5; aL = -1.3 - k * 0.5; tx = 0.2; }
      if (T.stompUp > 0) { aL = aR = -2.8; aLz = -0.4; aRz = 0.4; hx = -0.2; }
      if (T.stomp > 0) { aL = aR = -0.8; tx = 0.35; legA = 0; }
      if (T.roar > 0) { aLz = -1.2; aRz = 1.2; hx = -0.35; tx = -0.15; }
      if (T.hit > 0) { tx = -0.2; }
      if (T.stagger > 0) { tx = -0.35; hx = -0.3; aL = aR = -0.4; aLz = -0.9; aRz = 0.9; legA = Math.sin(t * 9) * 0.15; }
      if (this.kneel) { tx = 0.5; hx = 0.35; aL = aR = -0.3; legA = 0; }
      b.legL.rotation.x = legA; b.legR.rotation.x = -legA;
      b.armL.rotation.x += (aL - b.armL.rotation.x) * Math.min(1, dt * 12); b.armR.rotation.x += (aR - b.armR.rotation.x) * Math.min(1, dt * 12);
      b.armL.rotation.z += (aLz - b.armL.rotation.z) * Math.min(1, dt * 10); b.armR.rotation.z += (aRz - b.armR.rotation.z) * Math.min(1, dt * 10);
      b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 8); b.head.rotation.x += (hx - b.head.rotation.x) * Math.min(1, dt * 8);
      b.torso.position.y = -0.3 + hop - (this.kneel ? 0.5 : 0);
    };
    return r;
  };

  // ================================================================== ZORO SƠN PHASE 1 (also the two summoned soldiers)
  G.createZoroP1 = function (opts) {
    opts = opts || {};
    const r = new Rig(opts.name || 'Zoro Sơn', 0.38, 2.04, opts.tagColor || '#cfe3ff'); r.tagY = 2.12;
    const S = shinyTex(), U = 0.42;
    const iron = r.mat('l', opts.tint || 0xd9dcdc, { map: S, tile: U, emissive: '#15181a' }), ironHi = r.mat('l', 0xf4f6f6, { map: S, tile: U, emissive: '#1d2022' });
    const ironDark = r.mat('l', 0x8e9597, { map: S, tile: U });
    const skin = r.mat('l', 0x9a6646), swordMat = r.mat('l', 0xdfe5e7, { map: S, tile: 0.25, emissive: '#22282c' }), handleMat = r.mat('l', 0x3d2b20);
    const shieldMat = r.mat('l', 0xc9cfd0, { map: S, tile: U }), shieldDark = r.mat('l', 0x6c777b, { map: S, tile: U });
    const torso = r.bone('torso', r.model, V3(0, -0.3, 0));
    for (const s of [-1, 1]) {
      const leg = r.bone(s < 0 ? 'legL' : 'legR', r.model, V3(s * 0.32, -0.4, 0));
      r.box(leg, 0.6, 1.3, 0.62, iron, s * 0.32, -1.08, 0);
      r.box(leg, 0.64, 0.3, 0.7, ironHi, s * 0.32, -1.86, 0.05);
      r.box(leg, 0.64, 0.12, 0.66, ironDark, s * 0.32, -0.62, 0);
    }
    // chestplate (Minecraft proportions: 1.2 wide like the head), belt
    r.box(torso, 1.24, 1.72, 0.66, iron, 0, 0.36, 0);
    r.box(torso, 1.0, 0.5, 0.06, ironHi, 0, 0.95, 0.34);
    r.box(torso, 1.28, 0.16, 0.7, ironDark, 0, -0.42, 0);
    // arms: bare skin like the reference + iron pauldron ON the arm (moves with it, no gap)
    for (const s of [-1, 1]) {
      const arm = r.bone(s < 0 ? 'armL' : 'armR', torso, V3(s * 0.92, 1.0, 0), torso.userData.pivot);
      r.box(arm, 0.56, 1.92, 0.6, skin, s * 0.92, 0.02, 0);
      r.box(arm, 0.72, 0.5, 0.74, ironHi, s * 0.95, 1.0, 0);
      r.box(arm, 0.64, 0.14, 0.66, ironDark, s * 0.95, 0.72, 0);
    }
    // sword: right hand
    const sw = r.bone('sword', r.bones.armR, V3(0.92, -0.82, 0.05), r.bones.armR.userData.pivot);
    r.box(sw, 0.14, 1.6, 0.08, swordMat, 0.92, 0.0, 0.05); r.box(sw, 0.06, 1.3, 0.1, ironDark, 0.92, -0.05, 0.05);
    r.box(sw, 0.56, 0.12, 0.16, handleMat, 0.92, -0.83, 0.05); r.box(sw, 0.13, 0.42, 0.13, handleMat, 0.92, -1.08, 0.05);
    sw.rotation.x = 1.15;
    // heater shield on the outer left forearm, angled so it reads from the front and the side
    const sh = r.bone('shield', r.bones.armL, V3(-1.32, -0.42, 0.12), r.bones.armL.userData.pivot);
    r.box(sh, 0.9, 1.0, 0.12, shieldMat, -1.32, -0.32, 0.12, 0, -0.55, 0);
    r.box(sh, 0.62, 0.36, 0.12, shieldMat, -1.32, -0.95, 0.12, 0, -0.55, 0);
    r.box(sh, 0.3, 0.22, 0.12, shieldMat, -1.32, -1.2, 0.12, 0, -0.55, 0);
    r.box(sh, 0.12, 1.25, 0.16, shieldDark, -1.32, -0.55, 0.12, 0, -0.55, 0);
    r.box(sh, 0.78, 0.12, 0.16, shieldDark, -1.32, -0.25, 0.12, 0, -0.55, 0);
    // head: square Minecraft head, VOXEL face (geometry pixels), full iron helmet
    const head = r.bone('head', torso, V3(0, 1.5, 0), torso.userData.pivot);
    const HY = 2.12, HS = 1.2, p = HS / 8, top = HY + HS / 2, fz = HS / 2 + 0.02;
    r.box(head, HS, HS, HS, skin, 0, HY, 0);
    r.pixels(head, [
      [0, 2, '#4a2e22'], [7, 2, '#4a2e22'], [1, 2, '#7d4f36'], [2, 2, '#7d4f36'], [5, 2, '#7d4f36'], [6, 2, '#7d4f36'],     // brows
      [1, 3, '#ffffff'], [2, 3, '#5a3fa0'], [5, 3, '#5a3fa0'], [6, 3, '#ffffff'],                                             // eyes
      [3, 4, '#7a4a32'], [4, 4, '#7a4a32'],                                                                                   // nose
      [2, 5, '#6b3c2a'], [3, 5, '#5a3222'], [4, 5, '#5a3222'], [5, 5, '#6b3c2a'],                                             // mouth / beard
      [2, 6, '#7b4a33'], [5, 6, '#7b4a33'], [3, 6, '#6b3c2a'], [4, 6, '#6b3c2a']
    ], p, -HS / 2, top, fz);
    r.box(head, HS + 0.12, 0.34, HS + 0.12, ironHi, 0, top - 0.11, 0);        // helmet crown (rows 0–1)
    r.box(head, HS + 0.12, 0.1, 0.1, iron, 0, top - 0.3, fz + 0.03);          // brim over the eyes
    for (const s of [-1, 1]) r.box(head, 0.08, 0.62, HS + 0.12, iron, s * (HS / 2 + 0.04), top - 0.48, 0); // cheek plates
    r.box(head, HS + 0.12, 0.95, 0.08, iron, 0, top - 0.62, -(HS / 2 + 0.04)); // back plate
    r.animate = function (dt, sp) {
      const b = this.bones, t = this.t, T = this.timers;
      let legA = 0, aL = 0, aR = -0.35, aRz = 0, aLz = 0, tx = 0, hop = 0, roll = 0;
      if (sp > 0.1) { const f = sp > 4 ? 9 : 5; legA = Math.sin(t * f) * (sp > 4 ? 0.7 : 0.4); aL = -legA * 0.6; aR = -0.35 + legA * 0.6; hop = Math.abs(Math.sin(t * f)) * 0.05; }
      if (this.blocking || T.block > 0) { aL = -1.25; aLz = 0.5; }
      if (T.windup > 0) { aR = -2.5; aRz = 0.2; tx = -0.1; }
      if (T.attack > 0) { const k = 1 - T.attack / 0.3; aR = G.lerp(-2.5, 0.4, Math.min(1, k * 1.6)); tx = 0.15; }
      if (T.hit > 0) { tx = -0.25; roll = Math.sin(t * 40) * 0.05; }
      if (T.knock > 0) { tx = -0.4; }
      if (this.kneel) { tx = 0.6; legA = 0; aR = 0.2; }
      if (this.defeated) { roll = Math.min(1.45, (this.defT = (this.defT || 0) + dt) * 1.5); }
      b.legL.rotation.x = legA; b.legR.rotation.x = -legA;
      // shared combat poses (same keyframes as the human characters): sword combos, parry, stagger...
      if (this.pose && this._poseT > 0 && G.Combat && !this.kneel && !this.defeated) {
        this._poseT -= dt;
        const v = G.Combat.samplePose(this.pose.name, this.pose.k, this._pv || (this._pv = [0, 0, 0, 0, 0, 0, 0, 0]));
        b.armR.rotation.x = v[0]; b.armR.rotation.z = v[1];
        if (this.blocking) { b.armL.rotation.x = -1.25; b.armL.rotation.z = 0.5; } else { b.armL.rotation.x = v[2]; b.armL.rotation.z = v[3]; }
        b.torso.rotation.x = v[4]; b.torso.rotation.y = v[5]; b.torso.rotation.z = v[6]; hop += v[7];
      } else {
        this.pose = null;
        b.armL.rotation.x += (aL - b.armL.rotation.x) * Math.min(1, dt * 14); b.armR.rotation.x += (aR - b.armR.rotation.x) * Math.min(1, dt * 14);
        b.armL.rotation.z += (aLz - b.armL.rotation.z) * Math.min(1, dt * 12); b.armR.rotation.z += (aRz - b.armR.rotation.z) * Math.min(1, dt * 12);
        b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 10);
        b.torso.rotation.y += (0 - b.torso.rotation.y) * Math.min(1, dt * 10); b.torso.rotation.z += (0 - b.torso.rotation.z) * Math.min(1, dt * 10);
      }
      b.torso.position.y = -0.3 + hop - (this.kneel ? 0.45 : 0);
      this.model.rotation.z = roll;
    };
    return r;
  };

  // ================================================================== ZORO SƠN PHASE 2 — AWAKENED (also the two clones)
  G.createZoroP2 = function (opts) {
    opts = opts || {};
    const clone = !!opts.clone;
    const r = new Rig(opts.name || 'Zoro Sơn — Thức tỉnh', 0.42, 1.92, opts.tagColor || '#f0a0ff'); r.tagY = 2.25;
    const tr = clone ? { transparent: true, opacity: 0.8 } : {};
    const RT = robeTex(), U = 0.5;
    const robe = r.mat('l', 0x5a2b9c, Object.assign({ map: RT, tile: U }, tr)), robeDark = r.mat('l', 0x3a1a6c, Object.assign({ map: RT, tile: U }, tr));
    const robeHi = r.mat('l', 0x7a3fc0, Object.assign({ map: RT, tile: U, emissive: '#1a0630' }, tr));
    const voidMat = r.mat('basic', 0x030105), eyeMat = r.mat('basic', 0xffb0ff), chain = r.mat('l', 0x3b4447, tr);
    const bone = r.mat('l', 0xffffff, Object.assign({ map: boneTex(), tile: 0.5 }, tr));
    const gemMat = r.mat('basic', 0xee66ff), frame = r.mat('l', 0x262a2e);
    const circleMat = r.mat('basic', 0xffffff, { map: circleTex(), transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const torso = r.bone('torso', r.model, V3(0, -0.3, 0));
    // robe body: shoulders -> waist -> flared skirt, open dark slit at the front
    r.box(torso, 1.75, 1.0, 1.18, robe, 0, 1.05, 0);
    r.box(torso, 1.5, 0.95, 1.08, robeDark, 0, 0.12, 0);
    r.box(torso, 1.85, 0.85, 1.26, robe, 0, -0.75, 0);
    r.box(torso, 0.38, 1.6, 0.05, voidMat, 0, -0.45, 0.64);
    // tattered hem: hanging strips of different lengths all around (sway)
    r.strips = [];
    const hem = [[-0.74, 0.58], [-0.34, 0.64], [0.34, 0.64], [0.74, 0.58], [-0.9, 0], [0.9, 0], [-0.68, -0.58], [-0.22, -0.64], [0.24, -0.64], [0.7, -0.58]];
    hem.forEach(([x, z], i) => {
      const L = 0.7 + ((i * 37) % 10) / 10 * 0.7;
      const b = r.bone('strip' + i, torso, V3(x, -1.15, z), torso.userData.pivot);
      r.box(b, 0.3, L, 0.12, i % 2 ? robe : robeDark, x, -1.15 - L / 2, z);
      r.box(b, 0.18, 0.22, 0.1, robeDark, x + (i % 2 ? 0.05 : -0.05), -1.15 - L - 0.1, z);
      b.userData.ph = i * 0.9; r.strips.push(b);
    });
    // hood drapes over the shoulders
    for (const s of [-1, 1]) r.box(torso, 0.4, 0.5, 1.2, robeHi, s * 0.72, 1.55, 0);
    // bone pauldron cluster on the left shoulder (reference)
    r.box(torso, 0.6, 0.55, 0.6, bone, 0.85, 1.75, 0.1, 0.2, 0.4, -0.25);
    r.box(torso, 0.52, 0.48, 0.52, bone, 1.12, 1.5, -0.28, -0.3, 0.2, 0.35);
    r.box(torso, 0.46, 0.42, 0.46, bone, 0.6, 1.66, -0.42, 0.1, -0.3, 0.1);
    // chain necklace in a V down to the glowing gem
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const f = k / 6; r.box(torso, 0.09, 0.09, 0.09, chain, s * (0.6 - f * 0.55), 1.45 - f * 0.55, 0.62 + f * 0.02, 0, 0, s * 0.5 * (k % 2)); }
    r.box(torso, 0.34, 0.34, 0.06, frame, 0, 0.82, 0.62, 0, 0, Math.PI / 4);
    r.gem = r.box(torso, 0.22, 0.22, 0.08, gemMat, 0, 0.82, 0.66, 0, 0, Math.PI / 4);
    // long sleeves widening at the cuffs, hands hidden in darkness, magic circle at each hand
    r.handCircles = [];
    for (const s of [-1, 1]) {
      const arm = r.bone(s < 0 ? 'armL' : 'armR', torso, V3(s * 1.08, 1.3, 0), torso.userData.pivot);
      r.box(arm, 0.56, 1.05, 0.6, robe, s * 1.16, 0.8, 0);
      r.box(arm, 0.8, 1.15, 0.82, robeDark, s * 1.2, -0.25, 0.02);
      r.box(arm, 0.52, 0.06, 0.54, voidMat, s * 1.2, -0.84, 0.02);
      for (const [dx, dz, L] of [[0.2, -0.24, 0.55], [0.2, 0.24, 0.4], [-0.2, 0.1, 0.5]]) r.box(arm, 0.24, L, 0.14, robe, s * (1.2 + dx), -0.84 - L / 2, dz);
      const c = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), circleMat);
      c.position.set(s * 1.2 - arm.userData.pivot.x, -1.25 - arm.userData.pivot.y, 0.02); c.rotation.x = Math.PI / 2; arm.add(c); r.handCircles.push(c);
    }
    // hood: deep box with a raised peak, overhanging brim, black void face, two glowing eyes
    const head = r.bone('head', torso, V3(0, 1.55, 0), torso.userData.pivot);
    r.box(head, 1.32, 1.2, 1.3, robe, 0, 2.1, 0);
    r.box(head, 0.9, 0.65, 0.86, robeDark, 0, 2.8, -0.2, -0.35, 0, 0);
    r.box(head, 0.55, 0.5, 0.55, robe, 0, 3.16, -0.42, -0.6, 0, 0);
    r.box(head, 1.38, 0.26, 0.32, robeHi, 0, 2.62, 0.56);
    r.box(head, 0.84, 0.88, 0.08, voidMat, 0, 2.0, 0.63);
    r.box(head, 0.14, 0.09, 0.04, eyeMat, -0.19, 2.1, 0.68); r.box(head, 0.14, 0.09, 0.04, eyeMat, 0.19, 2.1, 0.68);
    r.box(head, 0.05, 0.05, 0.03, r.mat('basic', 0xffffff), -0.14, 2.12, 0.705);
    // floor circle (pulses on summon/split) and orbiting energy particles + light
    const big = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), circleMat); big.rotation.x = -Math.PI / 2; big.position.set(0, -1.95, 0); r.model.add(big); r.groundRing = big;
    r.parts = [];
    for (let i = 0; i < (clone ? 6 : 14); i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), gemMat); p.userData = { a: Math.random() * 6.28, r: 0.9 + Math.random() * 0.9, y: Math.random() * 3.2 - 1.1, s: 0.6 + Math.random() }; r.model.add(p); r.parts.push(p); }
    if (!clone) { const L = new THREE.PointLight(0xd02bff, 2.2, 11); L.position.set(0, 1.4, 1.6); r.model.add(L); r.light = L; }
    r.animate = function (dt, sp) {
      const b = this.bones, t = this.t, T = this.timers;
      this.hover = (this.flying === false ? 0 : 0.55 + Math.sin(t * 2.4) * 0.12);
      let aL = 0, aR = 0, aLz = -0.1, aRz = 0.1, tx = 0, roll = 0;
      for (const s of this.strips) s.rotation.x = Math.sin(t * 2.6 + s.userData.ph) * 0.12 + (sp > 0.1 ? 0.25 : 0);
      if (T.cast > 0) { aR = -1.6; aL = -0.4; tx = 0.06; }
      if (T.summon > 0) { aL = aR = -2.6; aLz = -0.4; aRz = 0.4; }
      if (T.split > 0) { aLz = -1.3; aRz = 1.3; }
      if (T.hit > 0) { roll = Math.sin(t * 30) * 0.08; tx = -0.2; }
      if (T.stagger > 0) { roll = Math.sin(t * 14) * 0.15; tx = -0.35; aLz = -1.0; aRz = 1.0; this.hover *= 0.4; }
      if (this.kneel) { tx = 0.5; this.hover = 0; }
      b.armL.rotation.x += (aL - b.armL.rotation.x) * Math.min(1, dt * 10); b.armR.rotation.x += (aR - b.armR.rotation.x) * Math.min(1, dt * 10);
      b.armL.rotation.z += (aLz - b.armL.rotation.z) * Math.min(1, dt * 10); b.armR.rotation.z += (aRz - b.armR.rotation.z) * Math.min(1, dt * 10);
      b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 8);
      this.model.rotation.z = roll;
      if (T.vanish > 0) this.model.scale.setScalar(Math.max(0.02, this.baseScale * (T.vanish / 0.35)));
      // hand circles: faint while idle, big and bright while casting / summoning / splitting
      const casting = T.cast > 0 || T.summon > 0 || T.split > 0;
      this.handCircles.forEach((c, i) => {
        const k = casting && (i === 1 || T.summon > 0 || T.split > 0) ? 1 : 0.35;
        const s0 = c.scale.x + (k - c.scale.x) * Math.min(1, dt * 8); c.scale.setScalar(s0); c.rotation.z = t * (i ? 2 : -2);
      });
      const pulse = (T.summon > 0 || T.split > 0) ? 1.35 + Math.sin(t * 8) * 0.1 : 1 + Math.sin(t * 2) * 0.05;
      this.groundRing.scale.setScalar(pulse); this.groundRing.rotation.z = t * 0.6; this.groundRing.position.y = -1.95 - this.hover / this.model.scale.x;
      this.gem.material.color.setHSL(0.83, 1, 0.65 + Math.sin(t * 5) * 0.12);
      for (const p of this.parts) { const u = p.userData; u.a += dt * u.s; p.position.set(Math.cos(u.a) * u.r, u.y + Math.sin(t * 2 + u.a) * 0.2, Math.sin(u.a) * u.r * 0.6); p.rotation.y = u.a; }
      if (this.light) this.light.intensity = 1.9 + Math.sin(t * 6) * 0.5;
    };
    return r;
  };
  // shared with part3models.js (same rig contract for every boss)
  G.P2Rig = Rig; G.P2Tex = { pixTex, robeTex, shinyTex, ironTex, tileUV };
})();
