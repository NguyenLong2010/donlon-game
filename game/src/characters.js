// characters.js — reusable rigged human characters built from the approved preview models
// (don.html / lon.html / nhon.html / chon.html: same body construction, own color/skin/face crop).
'use strict';
(function () {
  const NOCACHE_B = new URLSearchParams(location.search).has('nomodelcache');   // [B] model cache switch (keeps the old texture dispose)
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const SPHERE_FULL = new THREE.SphereGeometry(1, 28, 18);
  const SPHERE_LOW = new THREE.SphereGeometry(1, 14, 10);
  const faceImages = {};

  // Character specs. color/skin/crop values come straight from the preview files.
  const SPECS = {
    // outfit: body-only clothing details (belt, boots, role gear) — heads/faces are untouched
    don: { name: 'Dôn', color: '#efcf3c', skin: '#c4a182', crop: [12, 4, 139, 144], face: 'don', pants: '#253240', hair: '#1b1716', acc: 'hardhat', role: 'Thợ xây & khai thác', shoes: '#6b4426', outfit: 'toolbelt' },
    lon: { name: 'Lôn', color: '#ed884b', skin: '#c4a185', crop: [80, 25, 300, 389], face: 'lon', pants: '#253240', hair: '#141212', acc: 'viking', role: 'Chiến binh', shoes: '#3b2a20', outfit: 'warrior' },
    nhon: { name: 'Nhôn', color: '#269dc6', skin: '#b99273', crop: [38, 6, 245, 270], face: 'nhon', pants: '#1d2633', hair: '#161414', acc: 'pith', role: 'Kẻ ra câu đố', shoes: '#2b2b2e', outfit: 'buttons' },
    // Part 1 Chôn keeps his ORIGINAL purple cartoon face (chon-face-p1.png)
    chon: { name: 'Chôn', color: '#9560b8', skin: '#b54dac', crop: [35, 0, 92, 170], face: 'chon', pants: '#2e2140', hair: null, acc: 'duck', role: 'Kẻ thích thử thách', shoes: '#3a2a50', outfit: 'plain' },
    // Hạnh & Phúc: placeholder painted faces until the user's design images arrive
    // (drop outputs/hanh-face.png / phuc-face.png and re-run tools/build-assets.js).
    // Part 2 — Chôn 10 years later: new face (chon-face-v2.jpg), human skin tone, white cap
    chon2: { name: 'Chôn', color: '#9560b8', skin: '#d6a383', crop: [432, 24, 480, 600], face: 'chon2', pants: '#2e2140', hair: '#1a1514', acc: 'cap', role: 'Xạ thủ (10 năm sau)', shoes: '#3a2a20', outfit: 'archer' },
    hanh: { name: 'Hạnh', color: '#6fae5a', skin: '#d9ab86', crop: null, face: 'hanh', draw: { hair: '#2a1a12', long: true, mouth: 'smile', cheeks: true }, pants: '#6b4b2e', hair: '#2a1a12', acc: 'straw', role: 'Nông dân' },
    phuc: { name: 'Phúc', color: '#c94f3f', skin: '#c99872', crop: null, face: 'phuc', draw: { hair: '#1c1410', mouth: 'grin', brows: true }, pants: '#3a5a9a', hair: '#1c1410', acc: 'strawOveralls', role: 'Nông dân' },
    usrep: { name: 'Đại diện Mỹ', color: '#1f2733', skin: '#e2b896', crop: null, draw: { hair: '#c9a46a', mouth: 'smile', sunglasses: true }, pants: '#1a2029', hair: '#c9a46a', acc: 'suit', role: 'Phái viên' }
  };
  G.CHAR_SPECS = SPECS;

  G.loadFaces = function () {
    const keys = Object.keys(G.FACE_DATA || {});
    return Promise.all(keys.map(k => new Promise(res => {
      const im = new Image();
      im.onload = () => { faceImages[k] = im; res(); };
      im.onerror = () => { console.warn('Face image failed to load:', k); res(); };
      im.src = G.FACE_DATA[k];
    })));
  };

  // Painted cartoon face (placeholder for characters without a photo)
  function paintFace(ctx, spec) {
    const d = spec.draw || {};
    ctx.fillStyle = spec.skin; ctx.fillRect(0, 0, 512, 640);
    if (d.hair) { ctx.fillStyle = d.hair; ctx.beginPath(); ctx.ellipse(256, 60, 300, 170, 0, 0, Math.PI * 2); ctx.fill(); if (d.long) { ctx.fillRect(0, 60, 70, 520); ctx.fillRect(442, 60, 70, 520); } }
    const eyeY = 300;
    if (d.sunglasses) {
      ctx.fillStyle = '#0d0f12'; ctx.beginPath(); ctx.roundRect(110, eyeY - 45, 130, 85, 30); ctx.roundRect(272, eyeY - 45, 130, 85, 30); ctx.fill();
      ctx.fillRect(230, eyeY - 20, 52, 14);
      ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(130, eyeY - 30, 40, 10); ctx.fillRect(292, eyeY - 30, 40, 10);
    } else {
      for (const ex of [180, 332]) {
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(ex, eyeY, 38, 30, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3b2615'; ctx.beginPath(); ctx.arc(ex, eyeY + 2, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(ex, eyeY + 2, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + 7, eyeY - 6, 6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = d.hair || '#3a2a1a'; ctx.lineWidth = d.brows ? 16 : 10; ctx.lineCap = 'round';
      for (const ex of [180, 332]) { ctx.beginPath(); ctx.moveTo(ex - 38, eyeY - 52); ctx.quadraticCurveTo(ex, eyeY - 72, ex + 38, eyeY - 54); ctx.stroke(); }
    }
    ctx.fillStyle = 'rgba(120,60,40,.35)'; ctx.beginPath(); ctx.ellipse(256, 380, 22, 34, 0, 0, Math.PI * 2); ctx.fill();
    if (d.cheeks) { ctx.fillStyle = 'rgba(230,90,90,.35)'; ctx.beginPath(); ctx.arc(140, 400, 36, 0, Math.PI * 2); ctx.arc(372, 400, 36, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#7a2d22'; ctx.lineWidth = 12; ctx.lineCap = 'round';
    ctx.beginPath();
    if (d.mouth === 'grin') { ctx.fillStyle = '#7a2d22'; ctx.moveTo(180, 450); ctx.quadraticCurveTo(256, 540, 332, 450); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(200, 452, 112, 18); }
    else { ctx.moveTo(190, 455); ctx.quadraticCurveTo(256, 505, 322, 455); ctx.stroke(); }
  }

  function buildFaceTexture(spec) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 640;
    const cx = cv.getContext('2d');
    const im = spec.face && faceImages[spec.face];
    if (im && spec.crop) {
      const [a, b, c, d] = spec.crop; cx.drawImage(im, a, b, c, d, 0, 0, 512, 640);
    } else if (im) {
      cx.drawImage(im, 0, 0, 512, 640);
    } else {
      paintFace(cx, spec);
    }
    // feathered oval mask so the photo blends into the skin-coloured 3D head
    cx.globalCompositeOperation = 'destination-in';
    cx.save(); cx.translate(256, 320); cx.scale(1, 1.25);
    const gr = cx.createRadialGradient(0, 0, 0, 0, 0, 256);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.84, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = gr; cx.fillRect(-256, -256, 512, 512);
    cx.restore();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  // Curved face patch that hugs the front of the head (same parametrisation as the previews)
  let FACE_GEO = null;
  function faceGeometry() {
    if (FACE_GEO) return FACE_GEO;
    const pos = [], uv = [], ind = [], nx = 32, ny = 32;
    for (let j = 0; j <= ny; j++) {
      const v = j / ny, lat = (0.5 - v) * Math.PI * 0.88;
      for (let i = 0; i <= nx; i++) {
        const u = i / nx, lon = (u - 0.5) * Math.PI * 0.93;
        pos.push(0.404 * Math.cos(lat) * Math.sin(lon), 0.515 * Math.sin(lat), 0.347 * Math.cos(lat) * Math.cos(lon));
        uv.push(u, 1 - v);
      }
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; ind.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(ind); g.computeVertexNormals();
    return (FACE_GEO = g);
  }

  // Minecraft-style diamond armour pixels (shared texture, tiled)
  let DIA_TEX = null;
  function diamondTex() {
    if (DIA_TEX) return DIA_TEX;
    const cv = document.createElement('canvas'); cv.width = cv.height = 16; const x = cv.getContext('2d'), R = G.rng(77);
    const pal = ['#2fb8b0', '#46d1c9', '#5fe3da', '#86f2ea', '#1f8f89'];
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
      let k = 1 + Math.floor(R() * 2); if (R() < 0.08) k = 3; if (R() < 0.06) k = 0;
      if (i === 0 || j === 0) k = 3; if (i === 15 || j === 15) k = 4;
      x.fillStyle = pal[k]; x.fillRect(i, j, 1, 1);
    }
    for (const [i, j] of [[3, 3], [4, 3], [3, 4], [11, 9], [12, 9], [11, 10]]) { x.fillStyle = '#e8fffd'; x.fillRect(i, j, 1, 1); }
    const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); t.colorSpace = THREE.SRGBColorSpace;
    return (DIA_TEX = t);
  }

  function makeNameTag(text, color) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const x = cv.getContext('2d');
    x.font = 'bold 34px "Segoe UI", Arial, sans-serif';
    const w = Math.min(250, x.measureText(text).width + 28);
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(128 - w / 2, 8, w, 48);
    x.fillStyle = color || '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 33);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true }));
    s.scale.set(1.6, 0.4, 1);
    return s;
  }
  // [B] name tags own a CanvasTexture + SpriteMaterial; rigs that are not block Characters (GlbRig, BossRig, P2Rig...) never freed them
  G.disposeNameTag = function (s) {
    if (!s) return;
    if (s.material) { if (s.material.map) s.material.map.dispose(); s.material.dispose(); }
    if (s.parent) s.parent.remove(s);
  };

  class Character {
    constructor(specKey, opts) {
      opts = opts || {};
      const spec = Object.assign({}, SPECS[specKey] || SPECS.don, opts.override || {});
      this.key = specKey; this.spec = spec; this.name = opts.name || spec.name;
      this.lod = opts.lod || 'full';
      const SG = this.lod === 'full' ? SPHERE_FULL : SPHERE_LOW;
      this.root = new THREE.Group();
      this.model = new THREE.Group(); this.model.scale.setScalar(0.5); this.root.add(this.model);
      const M = c => new THREE.MeshLambertMaterial({ color: c });
      this.mats = [];
      const mk = c => { const m = M(c); this.mats.push(m); return m; };
      const skin = mk(spec.skin), cloth = mk(spec.color), dark = mk(spec.pants || '#253240'), sole = mk(spec.shoes || '#151c27');
      this.skinMat = skin;
      const self = this;
      function ell(parent, pivot, x, y, z, sx, sy, sz, m) {
        const o = new THREE.Mesh(SG, m); o.position.set(x - pivot.x, y - pivot.y, z - pivot.z); o.scale.set(sx, sy, sz); parent.add(o); return o;
      }
      function limb(parent, pivot, a, b, r1, r2, m) {
        const av = V3(...a), bv = V3(...b), d = bv.clone().sub(av);
        const o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), self.lod === 'full' ? 16 : 8), m);
        o.position.copy(av.add(bv).multiplyScalar(0.5)).sub(pivot);
        o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
        parent.add(o); return o;
      }
      const P0 = V3(0, 0, 0);
      // legs (pivot at hip)
      this.legs = [];
      for (const s of [-1, 1]) {
        const pv = V3(s * 0.23, 1.5, 0), g = new THREE.Group(); g.position.copy(pv); this.model.add(g);
        limb(g, pv, [s * 0.23, 1.5, 0], [s * 0.25, 0.88, 0], 0.19, 0.14, dark);
        ell(g, pv, s * 0.25, 0.88, 0, 0.145, 0.15, 0.15, dark);
        limb(g, pv, [s * 0.25, 0.88, 0], [s * 0.26, 0.25, 0], 0.14, 0.10, dark);
        ell(g, pv, s * 0.26, 0.17, 0.12, 0.17, 0.15, 0.3, sole);
        if (spec.outfit) { // boots: rubber sole + ankle cuff
          if (!this._soleMat) this._soleMat = mk('#17120e');
          ell(g, pv, s * 0.26, 0.045, 0.12, 0.185, 0.045, 0.315, this._soleMat);
          limb(g, pv, [s * 0.26, 0.24, 0], [s * 0.26, 0.36, 0], 0.125, 0.115, sole);
        }
        this.legs.push(g);
      }
      // upper body (pivot at hips)
      const UP = V3(0, 1.5, 0);
      this.upper = new THREE.Group(); this.upper.position.copy(UP); this.model.add(this.upper);
      ell(this.upper, UP, 0, 2.12, 0, 0.48, 0.67, 0.27, cloth);
      ell(this.upper, UP, 0, 1.56, 0, 0.39, 0.25, 0.25, dark);
      limb(this.upper, UP, [0, 2.63, 0], [0, 2.87, 0], 0.14, 0.14, skin);
      this.arms = [];
      for (const s of [-1, 1]) {
        ell(this.upper, UP, s * 0.45, 2.47, 0, 0.19, 0.21, 0.2, cloth);
        const pv = V3(s * 0.45, 2.45, 0), g = new THREE.Group(); g.position.copy(pv).sub(UP); this.upper.add(g);
        limb(g, pv, [s * 0.47, 2.45, 0], [s * 0.64, 2.0, 0], 0.15, 0.12, cloth);
        ell(g, pv, s * 0.64, 2, 0, 0.12, 0.13, 0.13, skin);
        limb(g, pv, [s * 0.64, 2, 0], [s * 0.69, 1.64, 0.06], 0.12, 0.09, skin);
        ell(g, pv, s * 0.7, 1.54, 0.07, 0.11, 0.16, 0.08, skin);
        if (this.lod === 'full') {
          ell(g, pv, s * 0.61, 1.57, 0.12, 0.045, 0.08, 0.045, skin);
          for (let f = 0; f < 4; f++) ell(g, pv, s * 0.70 + (f - 1.5) * 0.037, 1.42, 0.075, 0.022, 0.075, 0.035, skin);
        }
        const hand = new THREE.Group(); hand.position.set(s * 0.7 - pv.x, 1.5 - pv.y, 0.08); g.add(hand);
        g.userData.hand = hand;
        this.arms.push(g);
      }
      // head (pivot at neck)
      const HP = V3(0, 2.8, 0);
      this.head = new THREE.Group(); this.head.position.copy(HP).sub(UP); this.upper.add(this.head);
      ell(this.head, HP, 0, 3.15, 0, 0.40, 0.51, 0.34, skin);
      ell(this.head, HP, -0.4, 3.15, 0, 0.075, 0.12, 0.07, skin);
      ell(this.head, HP, 0.4, 3.15, 0, 0.075, 0.12, 0.07, skin);
      if (spec.hair) {
        const hm = mk(spec.hair);
        const back = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, Math.PI + 0.55, Math.PI - 1.1, 0, Math.PI * 0.6), hm);
        back.position.set(0, 3.17 - HP.y, -0.01); back.scale.set(0.418, 0.53, 0.36); this.head.add(back);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.2), hm);
        cap.position.set(0, 3.16 - HP.y, -0.02); cap.scale.set(0.415, 0.53, 0.355); this.head.add(cap);
      }
      // face patch
      const ftex = buildFaceTexture(spec);
      this.faceMat = new THREE.MeshLambertMaterial({ map: ftex, transparent: true, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: ftex, emissiveIntensity: 0.16, depthWrite: true, alphaTest: 0.04 });
      this.mats.push(this.faceMat);
      const face = new THREE.Mesh(faceGeometry(), this.faceMat);
      face.position.set(0, 3.15 - HP.y, 0.004); face.scale.setScalar(1.012);
      this.head.add(face);
      this._buildAccessory(spec.acc, HP, UP, mk, SG);
      if (spec.outfit) this._buildOutfit(spec, UP, mk, SG);
      // name tag
      this.nameTag = makeNameTag(this.name, opts.tagColor);
      this.nameTag.position.y = 2.25; this.root.add(this.nameTag);
      this.nameTag.visible = false;
      // sword
      this.sword = null;
      // anim
      this.state = 'idle'; this.t = Math.random() * 10; this.phase = 0; this.speed = 0;
      this.timers = { hit: 0, attack: 0, windup: 0, dodge: 0, flash: 0 };
      this.yaw = 0; this.targetYaw = 0;
      this.root.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
    }
    _buildAccessory(acc, HP, UP, mk, SG) {
      const H = this.head, add = (geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, parent) => {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0); if (sx) m.scale.set(sx, sy, sz); (parent || H).add(m); return m;
      };
      const hy = 3.15 - HP.y; // head centre in head-group space
      if (acc === 'hardhat') {
        const y = mk('#f2c418');
        add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), y, 0, hy + 0.28, -0.03, 0, 0, 0, 0.46, 0.36, 0.42);
        add(new THREE.CylinderGeometry(0.56, 0.56, 0.05, 28), y, 0, hy + 0.28, 0.04, 0, 0, 0, 1, 1, 0.92);
        add(new THREE.BoxGeometry(0.08, 0.2, 0.5), y, 0, hy + 0.55, -0.03);
      } else if (acc === 'viking') {
        const steel = mk('#b9b9bf'), gold = mk('#e8b82a'), horn = mk('#f1e6c8');
        add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel, 0, hy + 0.26, -0.03, 0, 0, 0, 0.45, 0.38, 0.41);
        add(new THREE.TorusGeometry(0.43, 0.04, 8, 28), gold, 0, hy + 0.27, -0.02, Math.PI / 2, 0, 0, 1, 0.92, 1);
        for (const s of [-1, 1]) {
          const h = add(new THREE.ConeGeometry(0.08, 0.42, 12), horn, s * 0.44, hy + 0.5, -0.03, 0, 0, -s * 0.9);
          h.userData.horn = true;
        }
        add(new THREE.BoxGeometry(0.06, 0.25, 0.06), gold, 0, hy + 0.66, 0.08);
      } else if (acc === 'pith') {
        const w = mk('#efe8d6'), band = mk('#6b5a3a'), pack = mk('#f0c419');
        add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), w, 0, hy + 0.3, -0.02, 0, 0, 0, 0.47, 0.4, 0.43);
        add(new THREE.CylinderGeometry(0.66, 0.66, 0.04, 28), w, 0, hy + 0.3, 0);
        add(new THREE.CylinderGeometry(0.475, 0.475, 0.08, 28), band, 0, hy + 0.34, -0.02, 0, 0, 0, 1, 1, 0.92);
        // delivery backpack from the reference sheet
        const bp = add(new THREE.BoxGeometry(0.85, 0.95, 0.5), pack, 0, 2.2 - UP.y, -0.5, 0, 0, 0, 0, 0, 0, this.upper); bp.scale.set(1, 1, 1);
        add(new THREE.BoxGeometry(0.87, 0.05, 0.52), mk('#3a3a3a'), 0, 2.45 - UP.y, -0.5, 0, 0, 0, 0, 0, 0, this.upper).scale.set(1, 1, 1);
      } else if (acc === 'cap') {
        const white = mk('#f4f4f4'), red = mk('#d23b3b');
        add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, hy + 0.3, -0.04, 0, 0, 0, 0.43, 0.3, 0.4);
        add(new THREE.BoxGeometry(0.5, 0.04, 0.36), red, 0, hy + 0.31, 0.42, 0.18, 0, 0);
      } else if (acc === 'duck') {
        const red = mk('#d23b3b'), white = mk('#f4f4f4'), yl = mk('#f6d23a'), or = mk('#f08a24');
        add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, hy + 0.24, -0.04, 0, 0, 0, 0.43, 0.36, 0.4);
        add(new THREE.BoxGeometry(0.5, 0.04, 0.38), red, 0, hy + 0.25, 0.42, 0.15, 0, 0);
        // rubber-duck swim ring around the waist (reference sheet)
        const ring = add(new THREE.TorusGeometry(0.55, 0.16, 12, 28), yl, 0, 1.62 - UP.y, 0, Math.PI / 2, 0, 0, 1, 1, 1, this.upper);
        ring.scale.set(1, 0.75, 1);
        add(new THREE.SphereGeometry(0.17, 14, 10), yl, 0, 1.8 - UP.y, 0.62, 0, 0, 0, 1, 1, 1, this.upper);
        add(new THREE.ConeGeometry(0.06, 0.14, 8), or, 0, 1.79 - UP.y, 0.8, Math.PI / 2, 0, 0, 1, 1, 1, this.upper);
      } else if (acc === 'straw' || acc === 'strawOveralls') {
        const straw = mk('#e2c27a'), band = mk('#b03a2e');
        add(new THREE.CylinderGeometry(0.3, 0.42, 0.32, 24), straw, 0, hy + 0.42, -0.02);
        add(new THREE.CylinderGeometry(0.78, 0.78, 0.04, 28), straw, 0, hy + 0.28, 0);
        add(new THREE.CylinderGeometry(0.425, 0.425, 0.08, 24), band, 0, hy + 0.32, -0.02);
        if (acc === 'strawOveralls') {
          const ov = mk('#3a5a9a');
          add(SG, ov, 0, 1.95 - UP.y, 0.03, 0, 0, 0, 0.5, 0.42, 0.28, this.upper);
          for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.1, 0.62, 0.05), ov, s * 0.22, 2.4 - UP.y, 0.24, 0.12, 0, 0, 1, 1, 1, this.upper);
        } else {
          const skirt = mk('#4f8a40');
          add(new THREE.CylinderGeometry(0.42, 0.6, 0.7, 24), skirt, 0, 1.4 - UP.y, 0, 0, 0, 0, 1, 1, 1, this.upper);
        }
      } else if (acc === 'suit') {
        const shirt = mk('#f4f4f4'), tie = mk('#b3202a'), pin = mk('#2f5fb3');
        add(new THREE.BoxGeometry(0.28, 0.55, 0.05), shirt, 0, 2.4 - UP.y, 0.24, 0.1, 0, 0, 1, 1, 1, this.upper);
        add(new THREE.BoxGeometry(0.1, 0.5, 0.06), tie, 0, 2.35 - UP.y, 0.27, 0.12, 0, 0, 1, 1, 1, this.upper);
        add(new THREE.BoxGeometry(0.09, 0.06, 0.04), pin, 0.3, 2.5 - UP.y, 0.24, 0, 0, 0, 1, 1, 1, this.upper);
        // briefcase
        const bc = mk('#4a3524');
        add(new THREE.BoxGeometry(0.5, 0.36, 0.12), bc, 0, -0.12, 0.02, 0, 0, 0, 1, 1, 1, this.arms[0].userData.hand);
      } else if (acc === 'villager') {
        const robe = mk(this.spec.color);
        add(new THREE.CylinderGeometry(0.42, 0.55, 1.0, 16), robe, 0, 1.35 - UP.y, 0, 0, 0, 0, 1, 1, 1, this.upper);
      }
    }
    // body-only clothing details per role (collar, belt + buckle, and role gear). Heads are never touched.
    _buildOutfit(spec, UP, mk, SG) {
      const U = this.upper, add = (geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, parent) => {
        const m = new THREE.Mesh(geo, mat); m.position.set(x, y - UP.y, z); m.rotation.set(rx || 0, ry || 0, rz || 0); if (sx) m.scale.set(sx, sy, sz); (parent || U).add(m); return m;
      };
      const shade = c => '#' + new THREE.Color(c).multiplyScalar(0.72).getHexString();
      const collar = mk(shade(spec.color)), leather = mk('#5a3a22'), metal = mk('#c9b26a');
      add(new THREE.TorusGeometry(0.16, 0.05, 8, 20), collar, 0, 2.65, 0.0, Math.PI / 2);                  // collar
      add(new THREE.TorusGeometry(0.4, 0.055, 8, 32), leather, 0, 1.72, 0, Math.PI / 2, 0, 0, 1, 0.62, 1); // belt
      add(new THREE.BoxGeometry(0.13, 0.1, 0.04), metal, 0, 1.72, 0.27);                                  // buckle
      const o = spec.outfit;
      if (o === 'toolbelt') { // builder/miner: pouches + hammer hanging from the belt
        const pouch = mk('#7a5130');
        for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.16, 0.18, 0.1), pouch, s * 0.3, 1.62, 0.2, 0, s * 0.35, 0);
        const handle = add(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8), mk('#6a4a2a'), 0.42, 1.5, 0.05, 0, 0, 0.12);
        add(new THREE.BoxGeometry(0.16, 0.07, 0.07), mk('#8d8f94'), 0, 0, 0, 0, 0, 0, 1, 1, 1, handle).position.y = 0.2; // hammer head (handle space)
      } else if (o === 'warrior') { // diagonal leather strap across the chest + small pouch
        add(new THREE.BoxGeometry(0.08, 1.02, 0.03), leather, 0.02, 2.17, 0.27, -0.14, 0, 0.72);
        add(new THREE.BoxGeometry(0.08, 1.0, 0.03), leather, 0.02, 2.17, -0.27, 0.14, 0, -0.72);
        add(new THREE.BoxGeometry(0.15, 0.13, 0.08), mk('#6a4428'), -0.3, 1.62, 0.2, 0, -0.35, 0);
      } else if (o === 'buttons') { // puzzle-maker's tidy shirt: three buttons
        const b = mk('#f2f2ea');
        for (const y of [2.42, 2.2, 1.98]) add(new THREE.SphereGeometry(0.032, 8, 6), b, 0, y, 0.272 - (2.42 - y) * 0.02);
      } else if (o === 'archer') { // quiver on the back with arrows + strap
        add(new THREE.BoxGeometry(0.07, 1.02, 0.03), leather, 0.02, 2.17, 0.27, -0.14, 0, -0.72);
        const q = add(new THREE.CylinderGeometry(0.12, 0.1, 0.72, 12), mk('#6e4527'), 0.16, 2.22, -0.4, 0, 0, -0.32);
        const shaft = mk('#c9a46a'), fl = mk('#f2f2f2'), fr = mk('#c0392b');
        for (let k = 0; k < 4; k++) {
          const a = add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5), shaft, (k - 1.5) * 0.045, 0.45, (k % 2) * 0.04 - 0.02, 0, 0, 0, 1, 1, 1, q);
          a.position.y = 0.45; // arrows stick out of the quiver mouth (quiver space)
          const f = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.012), k % 2 ? fr : fl); f.position.y = 0.12; a.add(f);
        }
      }
    }
    setSword(type) {
      const hand = this.arms[1].userData.hand;
      if (this.sword) { hand.remove(this.sword); this.sword = null; }
      if (!type) return;
      const g = new THREE.Group();
      const blade = new THREE.MeshLambertMaterial({ color: type === 'stone' ? '#a9adb3' : type === 'gold' ? '#f2c94c' : '#c49a5e', emissive: '#000' });
      const hilt = new THREE.MeshLambertMaterial({ color: '#5b3b22' });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.25, 0.04), blade); b.position.y = 0.78; g.add(b);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 4), blade); tip.position.y = 1.49; g.add(tip);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.08), hilt); guard.position.y = 0.14; g.add(guard);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), hilt); grip.position.y = -0.02; g.add(grip);
      g.rotation.x = Math.PI / 2 - 0.35;
      this.mats.push(blade, hilt);
      hand.add(g); this.sword = g;
    }
    // any weapon item from weapons.js held in the right hand (replaces sword)
    setWeapon(id) {
      const hand = this.arms[1].userData.hand;
      if (this.sword) { hand.remove(this.sword); this.sword = null; }
      this.weaponId = id || null;
      if (!id || !G.makeWeaponMesh) return;
      const m = G.makeWeaponMesh(id); if (!m) return;
      if (m.userData.bow) m.rotation.set(0, 0, 0);
      hand.add(m); this.sword = m;
    }
    setShield(kind) {
      const hand = this.arms[0].userData.hand;
      if (this.shield) { hand.remove(this.shield); this.shield = null; }
      if (!kind) return;
      const s = G.makeShieldMesh(kind === 'diamond'); s.position.set(-0.05, 0.25, 0.12); s.rotation.y = -0.15;
      hand.add(s); this.shield = s;
    }
    // full diamond armour (chestplate, pauldrons, greaves, boots) — head stays free so the face is visible
    setArmor(kind) {
      if (this.armor) { for (const m of this.armor) m.parent && m.parent.remove(m); this.armor = null; }
      if (kind !== 'diamond') return;
      const tex = diamondTex();
      const dia = new THREE.MeshLambertMaterial({ map: tex, color: '#ffffff', emissive: '#0f4a47', emissiveIntensity: 0.35 });
      const dia2 = new THREE.MeshLambertMaterial({ map: tex, color: '#d8fffc', emissive: '#1b6763', emissiveIntensity: 0.3 });
      const trim = new THREE.MeshLambertMaterial({ color: '#1d8f8a' });
      this.mats.push(dia, dia2, trim);
      const UPy = 1.5, out = [];
      const add = (parent, geo, mat, x, y, z, sx, sy, sz, rz, rx) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (sx) m.scale.set(sx, sy, sz); if (rz) m.rotation.z = rz; if (rx) m.rotation.x = rx; parent.add(m); out.push(m); return m; };
      const S = new THREE.SphereGeometry(1, 20, 14), B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 14, 1, true);
      // chestplate shell + rim at the collar + centre ridge + plate seams
      add(this.upper, S, dia, 0, 2.18 - UPy, 0.01, 0.53, 0.62, 0.31);
      add(this.upper, new THREE.TorusGeometry(0.2, 0.045, 8, 20), trim, 0, 2.64 - UPy, 0, 1, 1, 1, 0, Math.PI / 2);
      add(this.upper, B(0.07, 0.62, 0.05), dia2, 0, 2.12 - UPy, 0.31);
      for (const y of [1.98, 2.2]) add(this.upper, new THREE.TorusGeometry(0.5, 0.02, 6, 30), trim, 0, y - UPy, 0.01, 1, 1, 0.6, 0, Math.PI / 2);
      // tassets: armoured skirt that closes the gap between chestplate and leg greaves
      add(this.upper, C(0.42, 0.48, 0.34), dia, 0, 1.58 - UPy, 0, 1, 1, 0.66);
      add(this.upper, new THREE.TorusGeometry(0.47, 0.03, 6, 30), trim, 0, 1.42 - UPy, 0, 1, 1, 0.66, 0, Math.PI / 2);
      // layered pauldrons
      for (const s of [-1, 1]) { add(this.upper, S, dia2, s * 0.47, 2.52 - UPy, 0, 0.26, 0.17, 0.27); add(this.upper, S, dia, s * 0.53, 2.4 - UPy, 0, 0.22, 0.12, 0.24); }
      // vambraces on the forearms (move with the arms)
      this.arms.forEach((arm, i) => { const s = i ? 1 : -1, pv = { x: s * 0.45, y: 2.45 };
        add(arm, new THREE.CylinderGeometry(0.135, 0.115, 0.34, 12), dia, s * 0.665 - pv.x, 1.83 - pv.y, 0.03, 1, 1, 1, s * 0.14);
        add(arm, new THREE.TorusGeometry(0.13, 0.025, 6, 16), trim, s * 0.645 - pv.x, 1.99 - pv.y, 0.02, 1, 1, 1, s * 0.14, Math.PI / 2); });
      // greaves, knee caps, sabatons
      this.legs.forEach((leg, i) => { const s = i ? 1 : -1, pv = { x: s * 0.23, y: 1.5 };
        add(leg, new THREE.CylinderGeometry(0.17, 0.2, 0.55, 12), dia, s * 0.24 - pv.x, 1.2 - pv.y, 0);
        add(leg, S, dia2, s * 0.25 - pv.x, 0.88 - pv.y, 0.07, 0.15, 0.13, 0.12);
        add(leg, new THREE.CylinderGeometry(0.15, 0.17, 0.5, 12), dia, s * 0.255 - pv.x, 0.56 - pv.y, 0);
        add(leg, B(0.36, 0.2, 0.6), dia2, s * 0.26 - pv.x, 0.17 - pv.y, 0.12); });
      this.armor = out;
    }
    setAnim(s) { this.state = s; }
    // combat pose from the AnimationController (must be refreshed every frame while it plays)
    // [D 09/12] G.AnimPriority (combat-core.js) refuses a lower-priority pose while a higher one is still being driven; returns false when refused
    // [D 09/12] 3rd argument = the MeleeAction driving the pose (combat-core contract 3.1): main_c.js reads its phase to pick the clip time
    setPose(name, k, action) { if (G.AnimPriority && !G.AnimPriority.allow(this, name, k)) return false; this.pose = this.pose || {}; this.pose.name = name; this.pose.k = k; this.pose.action = action || null; this._poseT = 0.12; return true; }
    trigger(kind, dur) { if (kind === 'hit') { this._hitDir = null; this._hitHeavy = false; } this.timers[kind] = dur || ({ hit: 0.35, attack: 0.32, windup: 0.45, dodge: 0.35, flash: 0.18, shoot: 0.45, cast: 0.6 }[kind]); }
    // [D 09/12] directional hit reaction (contract 3.3): dir 'front'|'back'|'left'|'right' from the victim's facing, heavy = big hit / stagger
    hitFrom(dir, heavy) { this.trigger('hit', heavy ? 0.55 : 0.35); this._hitDir = dir || 'front'; this._hitHeavy = !!heavy; }
    flash() { this.timers.flash = 0.18; }
    face(yaw, instant) { this.targetYaw = yaw; if (instant) this.yaw = yaw; }
    setNameVisible(v) { this.nameTag.visible = v; }
    update(dt, speed) {
      if (G.AnimPriority) G.AnimPriority.tick(this);   // [D 09/12] poses set before this frame's update are now stale
      this.t += dt; const t = this.t;
      for (const k in this.timers) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      // facing
      this.yaw += G.angleDiff(this.yaw, this.targetYaw) * Math.min(1, dt * 12);
      this.model.rotation.y = this.yaw;
      const sp = speed == null ? this.speed : speed;
      this.speed = sp;
      const walkAmt = G.clamp(sp / 4.3, 0, 1.5);
      this.phase += dt * (4 + sp * 1.9);
      const st = this.state;
      let legA = 0, armX = [0, 0], armZ = [0.06, -0.06], upX = 0, upY = 0, headX = 0, headY = 0, hop = 0;
      // idle breathing
      upY = Math.sin(t * 2.1) * 0.012;
      armZ = [-0.06 - Math.sin(t * 2.1) * 0.02, 0.06 + Math.sin(t * 2.1) * 0.02];
      if (walkAmt > 0.05 && st !== 'celebrate') {
        legA = Math.sin(this.phase) * 0.62 * Math.min(1, walkAmt);
        armX = [-legA * 0.8, legA * 0.8];
        upY += Math.abs(Math.sin(this.phase)) * 0.05 * walkAmt;
        upX = 0.06 * walkAmt;
      }
      if (st === 'talk') { headX = Math.sin(t * 8) * 0.07; headY = Math.sin(t * 2.3) * 0.12; armX[1] = -0.55 + Math.sin(t * 4) * 0.3; armZ[1] = 0.25; }
      if (st === 'celebrate') { armZ = [-2.5 - Math.sin(t * 10) * 0.25, 2.5 + Math.sin(t * 10) * 0.25]; hop = Math.abs(Math.sin(t * 6)) * 0.25; headX = -0.15; }
      if (st === 'cheer') { armZ = [-2.2 - Math.sin(t * 8) * 0.3, 0.06]; hop = Math.abs(Math.sin(t * 5 + this.phase)) * 0.12; }
      if (st === 'sad') { headX = 0.35; upX = 0.15; }
      if (st === 'think') { armX[1] = -1.9; armZ[1] = -0.6; headY = 0.25; headX = 0.12; }
      if (st === 'fight') { armX[1] = -0.9; armZ[1] = 0.15; armX[0] = -0.4; upX = 0.12; }
      if (this.timers.windup > 0) { armX[1] = -2.6; armZ[1] = 0.2; upX = -0.08; }
      if (this.timers.attack > 0) { const k = 1 - this.timers.attack / 0.32; armX[1] = G.lerp(-2.6, 0.7, Math.min(1, k * 1.6)); armZ[1] = 0.2; upX = 0.12 + Math.sin(k * Math.PI) * 0.15; }
      if (this.timers.shoot > 0 || this.aiming) { armX = [-1.45, -1.55]; armZ = [0.35, -0.05]; upX = 0.05; }
      if (this.timers.cast > 0) { armX = [-1.7, -1.7]; armZ = [-0.25, 0.25]; headX = -0.1; }
      if (this.blocking) { armX[0] = -1.15; armZ[0] = 0.55; }
      if (this.kneel) { upX = 0.55; headX = 0.4; hop = -0.35; legA = 0; }
      if (this.timers.hit > 0) { upX = -0.32 * (this.timers.hit / 0.35); headX = -0.2; }
      if (this.timers.dodge > 0) { upX = 0.3; hop = 0.05; }
      // airborne: knees up, arms out for balance
      let legB = -legA;
      if (this.airborne && !this.kneel) { legA = -0.55; legB = 0.35; armZ = [-0.55, 0.55]; armX = [-0.45, -0.45]; }
      this.legs[0].rotation.x = legA; this.legs[1].rotation.x = legB;
      // combat pose (AnimationController): keyframed, applied directly so swings reach their full range
      let posed = false, upTwist = 0, upTilt = 0;
      if (this.pose && this._poseT > 0 && G.Combat) {
        this._poseT -= dt; posed = true;
        const v = G.Combat.samplePose(this.pose.name, this.pose.k, this._pv || (this._pv = [0, 0, 0, 0, 0, 0, 0, 0]));
        this.arms[1].rotation.x = v[0]; this.arms[1].rotation.z = v[1];
        if (this.blocking) { this.arms[0].rotation.x = -1.15; this.arms[0].rotation.z = 0.55; } else { this.arms[0].rotation.x = v[2]; this.arms[0].rotation.z = v[3]; }
        this.upper.rotation.x = v[4]; upTwist = v[5]; upTilt = v[6]; hop = Math.max(hop, v[7]);
        this.upper.rotation.y = v[5]; this.upper.rotation.z = v[6];
        this._spin = this.pose.name === 'spin' ? Math.max(0, Math.min(1, (this.pose.k - 1 / 3) * 3)) * Math.PI * 2 : 0;
      } else { this.pose = null; this._spin = 0; }
      if (!posed) {
        for (let i = 0; i < 2; i++) { this.arms[i].rotation.x += (armX[i] - this.arms[i].rotation.x) * Math.min(1, dt * 14); this.arms[i].rotation.z += (armZ[i] - this.arms[i].rotation.z) * Math.min(1, dt * 14); }
        this.upper.rotation.x += (upX - this.upper.rotation.x) * Math.min(1, dt * 10);
        this.upper.rotation.y += (upTwist - this.upper.rotation.y) * Math.min(1, dt * 10);
        this.upper.rotation.z += (upTilt - this.upper.rotation.z) * Math.min(1, dt * 10);
      }
      this.model.rotation.y = this.yaw + (this._spin || 0);
      this.upper.position.y = 1.5 + upY;
      this.head.rotation.x += (headX - this.head.rotation.x) * Math.min(1, dt * 10);
      this.head.rotation.y += (headY - this.head.rotation.y) * Math.min(1, dt * 6);
      // defeat: fall onto the back (pivot at the feet), body kept above the ground
      if (this.defeated) {
        this._defK = Math.min(1, (this._defK || 0) + dt * 2.8);
        const e = 1 - Math.pow(1 - this._defK, 3);
        this.model.rotation.x = -1.45 * e; this.model.position.y = 0.13 * e;
      } else {
        if (this._defK) { this._defK = 0; this.model.rotation.x = 0; }
        this.model.position.y = hop;
      }
      // hit flash
      const fl = this.timers.flash > 0;
      if (fl !== this._flashing) {
        this._flashing = fl;
        for (const m of this.mats) { if (m === this.faceMat) { m.emissive.set(fl ? '#ff3030' : '#ffffff'); m.emissiveIntensity = fl ? 0.6 : 0.16; } else m.emissive.set(fl ? '#a01010' : '#000000'); }
      }
    }
    dispose() {
      this.root.traverse(o => {
        if (o.isMesh && o.geometry !== SPHERE_FULL && o.geometry !== SPHERE_LOW && o.geometry !== FACE_GEO) o.geometry.dispose();
        if (o.material) {
          // [B] a GLB texture from the model cache (userData.cached) / the shared armour-skin textures are shared by every character:
          // disposing it made each cutscene upload Dôn's and Lôn's textures again
          const mp = o.material.map; if (mp && (NOCACHE_B || !(mp.userData && mp.userData.cached))) mp.dispose();
          o.material.dispose();
        }
      });
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }
  G.Character = Character;
  G._faceImgs = faceImages;
  G.makeNameTag = makeNameTag;
  G._paintFace = paintFace;
  G.createDon = o => new Character('don', o);
  G.createLon = o => new Character('lon', o);
  G.createNhon = o => new Character('nhon', o);
  G.createChon = o => new Character('chon', o);
  G.createHanh = o => new Character('hanh', o);
  G.createPhuc = o => new Character('phuc', o);
  G.createUSRep = o => new Character('usrep', o);
  G.createVillager = function (name, color, skin, o) {
    o = o || {};
    const R = G.rng(name.length * 131 + (o.seed || 0));
    const hairs = ['#2a1d14', '#4a3020', '#1a1a1a', '#8a6a40', '#c9c9c9'];
    return new Character('villager', Object.assign({
      name, lod: o.lod || 'low', override: {
        name, color, skin: skin || '#d6a77f', crop: null, face: null, pants: '#4b3a2a', hair: hairs[Math.floor(R() * hairs.length)], acc: 'villager',
        draw: { hair: hairs[Math.floor(R() * hairs.length)], mouth: R() < 0.5 ? 'smile' : 'grin', brows: R() < 0.5, cheeks: R() < 0.4 }
      }
    }, o));
  };
  SPECS.villager = { name: 'Dân làng', color: '#7a5a3a', skin: '#d6a77f', crop: null, pants: '#4b3a2a', acc: 'villager' };
})();
