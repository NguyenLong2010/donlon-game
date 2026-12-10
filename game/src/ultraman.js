// ultraman.js — Đạt / ULTRA-MAN procedural voxel rig and VFX
// This is an additive armor state. The original Luffy Đạt rig remains available
// through G.createLuffyDat(); this module supplies the upgraded state only.
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const DUR = {
    armorActivation: 1.2, helmetOpen: 0.42, helmetClose: 0.42,
    punch: 0.34, attack: 0.34, ultraAxe: 0.86, combo: 0.7,
    ironPillars: 1.05, skillCasting: 0.85, cast: 0.85,
    droneSummon: 1.4, droneAirstrike: 2.8,
    flightStart: 0.9, flightBoost: 0.55, flightLand: 0.9,
    hit: 0.35, stagger: 0.75, victory: 2.2, defeat: 1.3,
    stompUp: 0.48, stomp: 0.34, roar: 0.9
  };

  function makeMat(rig, color, opts) {
    opts = opts || {};
    const p = { color };
    if (opts.emissive && !opts.basic) { p.emissive = opts.emissive; p.emissiveIntensity = opts.emissiveIntensity == null ? 1 : opts.emissiveIntensity; }
    if (opts.transparent) { p.transparent = true; p.opacity = opts.opacity == null ? 1 : opts.opacity; p.depthWrite = opts.depthWrite !== false; }
    if (opts.side) p.side = opts.side;
    // painted armour reads as metal through specular, not near-black metalness (the game has no environment map)
    const m = opts.basic ? new THREE.MeshBasicMaterial(p) : new THREE.MeshStandardMaterial(Object.assign({ roughness: opts.rough == null ? 0.36 : opts.rough, metalness: opts.metal == null ? 0.28 : opts.metal }, p));
    m.userData.baseEmissive = m.emissive ? m.emissive.clone() : null;
    rig.mats.push(m);
    return m;
  }

  class UltraRig {
    constructor(opts) {
      opts = opts || {};
      this.name = opts.name || 'Đạt — ULTRA-MAN';
      this.baseScale = opts.scale || 0.55;
      this.root = new THREE.Group();
      this.model = new THREE.Group();
      this.model.scale.setScalar(this.baseScale);
      this.root.add(this.model);
      this.model.position.y = 2.16 * this.baseScale;
      this.bones = {}; this.parts = {}; this.mats = []; this.drones = [];
      this.t = Math.random() * 5; this.yaw = 0; this.targetYaw = 0; this.speed = 0; this.hover = 0;
      this.state = 'idle'; this.timers = {}; this.actionDur = {}; this.flightMode = false; this.helmetOpen = false;
      this.armorActive = opts.armorActive !== false; this.pose = null; this.kneel = false; this.defeated = false;
      this.nameTag = G.makeNameTag ? G.makeNameTag(this.name, opts.tagColor || '#8ffaff') : null;
      if (this.nameTag) { this.nameTag.position.y = 4.7; this.root.add(this.nameTag); this.nameTag.visible = false; }
      this._build();
    }
    bone(name, parent, pivot, parentPivot) {
      const g = new THREE.Group();
      g.position.copy(pivot).sub(parentPivot || V3(0, 0, 0));
      g.userData.pivot = pivot.clone();
      (parent || this.model).add(g); this.bones[name] = g; return g;
    }
    box(parent, w, h, d, mat, x, y, z, rx, ry, rz) {
      const pv = parent.userData.pivot || V3(0, 0, 0);
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); parent.add(o); return o;
    }
    cyl(parent, r1, r2, h, mat, x, y, z, rx, ry, rz, seg) {
      const pv = parent.userData.pivot || V3(0, 0, 0);
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 8), mat);
      o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); parent.add(o); return o;
    }
    sph(parent, r, mat, x, y, z, seg) {
      const pv = parent.userData.pivot || V3(0, 0, 0);
      const o = new THREE.Mesh(new THREE.SphereGeometry(r, seg || 12, 8), mat);
      o.position.set(x - pv.x, y - pv.y, z - pv.z); parent.add(o); return o;
    }
    // MASSIVE build (reworked): same skeleton names as before (torso, legL/R + kneeL/R, armL/R, forearmL/R, handL/R,
    // head, helmet, helmetFace, backModule, jetL/R) so every animation, skill and the game integration keep working.
    // Silhouette from the concept sheet: broad V chest with a big cyan core, three-layer pauldrons, heavy gauntlets,
    // thick thighs tapering into big boots, crested helmet with cyan visor slits, winged jet pack.
    _build() {
      const red = makeMat(this, '#b52a24'), redHi = makeMat(this, '#d9412f'), redDk = makeMat(this, '#7e1c19');
      const gold = makeMat(this, '#d39b22', { metal: 0.55, rough: 0.3 }), goldHi = makeMat(this, '#f2c95a', { metal: 0.55, rough: 0.28 });
      const graphite = makeMat(this, '#1d242d', { metal: 0.35, rough: 0.5 }), graphiteHi = makeMat(this, '#38434f', { metal: 0.35, rough: 0.45 }), silver = makeMat(this, '#b8c4cc', { metal: 0.5, rough: 0.3 });
      const skin = makeMat(this, '#c99d7e', { metal: 0, rough: 0.8 }), hair = makeMat(this, '#211916', { metal: 0, rough: 0.9 });
      const cyan = makeMat(this, '#7ff3ff', { basic: true });
      const cyanSoft = makeMat(this, '#1bb9d6', { emissive: '#0eb6d1', emissiveIntensity: 1.4 });
      const black = makeMat(this, '#05070b', { metal: 0, rough: 0.9 });
      this.m = { red, redHi, redDk, gold, goldHi, graphite, graphiteHi, silver, skin, hair, cyan, cyanSoft, black };
      const B = (p, w, h, d, m, x, y, z, rx, ry, rz) => this.box(p, w, h, d, m, x, y, z, rx, ry, rz);
      const torso = this.bone('torso', this.model, V3(0, -0.3, 0)); this.parts.torso = torso;
      // ---------------- legs: hip joint, thick thigh with plates, knee (own bone), shin, big boot
      for (const s of [-1, 1]) {
        const X = s * 0.74, leg = this.bone(s < 0 ? 'legL' : 'legR', this.model, V3(X, -0.62, 0));
        this.cyl(leg, 0.42, 0.42, 0.5, graphite, X, -0.62, 0, 0, 0, Math.PI / 2, 12);
        B(leg, 1.06, 0.92, 1.08, red, X, -1.0, 0); B(leg, 0.82, 0.62, 0.16, redHi, X, -0.98, 0.58, -0.1); B(leg, 0.16, 0.8, 0.9, gold, X + s * 0.56, -1.0, 0);
        B(leg, 0.9, 0.12, 1.1, graphite, X, -1.38, 0);
        const knee = this.bone(s < 0 ? 'kneeL' : 'kneeR', leg, V3(X, -1.45, 0.02), leg.userData.pivot);
        B(knee, 0.7, 0.52, 0.32, goldHi, X, -1.5, 0.52, 0.18); B(knee, 0.4, 0.16, 0.1, cyan, X, -1.5, 0.7);
        B(knee, 0.98, 0.56, 0.98, red, X, -1.78, 0); B(knee, 0.84, 0.46, 0.14, redHi, X, -1.76, 0.54); B(knee, 0.14, 0.5, 0.86, graphiteHi, X + s * 0.52, -1.78, 0);
        B(knee, 1.14, 0.38, 1.5, graphite, X, -1.97, 0.18); B(knee, 1.0, 0.24, 0.5, redDk, X, -1.92, 0.78); B(knee, 0.8, 0.08, 0.12, cyan, X, -1.9, 1.04);
        B(knee, 1.18, 0.12, 1.56, black, X, -2.1, 0.18);                                                       // sole
      }
      // ---------------- torso: waist, belt, abs plates, big V chest, collar, side vents, back plate
      B(torso, 1.7, 0.56, 1.16, graphite, 0, -0.24, 0);
      B(torso, 1.94, 0.18, 1.28, gold, 0, 0.03, 0); B(torso, 0.42, 0.26, 0.12, goldHi, 0, 0.03, 0.66); B(torso, 0.2, 0.12, 0.06, cyan, 0, 0.03, 0.73);
      B(torso, 1.78, 1.0, 1.14, graphiteHi, 0, 0.6, 0);
      for (let r = 0; r < 3; r++) for (const s of [-1, 1]) B(torso, 0.6, 0.24, 0.14, r % 2 ? red : redHi, s * 0.34, 0.27 + r * 0.29, 0.62, -0.05);
      B(torso, 3.36, 1.42, 1.8, redHi, 0, 1.38, 0);
      for (const s of [-1, 1]) { B(torso, 1.56, 0.86, 0.22, red, s * 0.8, 1.5, 0.92, 0, s * 0.2, s * 0.06); B(torso, 1.4, 0.1, 0.12, goldHi, s * 0.74, 1.02, 0.98, 0, s * 0.2, -s * 0.16); B(torso, 0.5, 0.6, 1.2, graphite, s * 1.55, 0.86, 0); for (let k = 0; k < 3; k++) B(torso, 0.06, 0.4, 0.06, cyanSoft, s * 1.81, 0.86, -0.3 + k * 0.3); }
      B(torso, 1.7, 0.4, 1.42, graphite, 0, 2.12, -0.02); B(torso, 2.2, 0.12, 1.5, gold, 0, 1.96, 0);                // collar + trim
      B(torso, 2.9, 1.5, 0.3, red, 0, 1.3, -0.96);                                                                 // back plate
      this.parts.coreHousing = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.1, 10, 28), goldHi);
      this.parts.coreHousing.position.set(0, 1.32 - torso.userData.pivot.y, 1.0); torso.add(this.parts.coreHousing);
      B(torso, 1.2, 1.2, 0.1, graphite, 0, 1.32, 0.93, 0, 0, Math.PI / 4);                                       // diamond socket behind the core
      this.parts.core = this.sph(torso, 0.32, cyan, 0, 1.32, 1.02, 18);
      this.parts.coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.05, 8, 28), cyanSoft);
      this.parts.coreRing.position.set(0, 1.32 - torso.userData.pivot.y, 1.08); torso.add(this.parts.coreRing);
      this.parts.coreLight = new THREE.PointLight(0x55e8ff, 0.8, 4); this.parts.coreLight.position.set(0, 1.32 - torso.userData.pivot.y, 1.4); torso.add(this.parts.coreLight);
      for (const [a, l] of [[0.62, 1.0], [-0.62, 1.0], [2.52, 0.9], [-2.52, 0.9]]) B(torso, 0.07, l, 0.05, cyanSoft, Math.sin(a) * 0.95, 1.32 + Math.cos(a) * 0.62, 0.99, 0, 0, -a); // energy conduits
      // ---------------- back: jet pack frame, two big thruster pods with nozzles, folding wings
      const back = this.bone('backModule', torso, V3(0, 1.3, -1.1), torso.userData.pivot); this.parts.backModule = back;
      B(back, 1.9, 1.6, 0.5, graphite, 0, 1.3, -1.32); B(back, 1.2, 0.9, 0.12, red, 0, 1.4, -1.6); B(back, 0.5, 0.5, 0.1, cyan, 0, 1.4, -1.67);
      for (const s of [-1, 1]) {
        const pod = this.bone(s < 0 ? 'jetL' : 'jetR', back, V3(s * 0.78, 1.5, -1.55), back.userData.pivot);
        B(pod, 0.72, 1.45, 0.66, graphiteHi, s * 0.78, 1.35, -1.62); B(pod, 0.76, 0.5, 0.7, redHi, s * 0.78, 1.95, -1.62); B(pod, 0.8, 0.12, 0.74, gold, s * 0.78, 1.66, -1.62);
        this.cyl(pod, 0.22, 0.3, 0.42, graphite, s * 0.78, 0.45, -1.62, 0, 0, 0, 12); this.cyl(pod, 0.16, 0.2, 0.08, cyan, s * 0.78, 0.22, -1.62, 0, 0, 0, 12);
        pod.userData.home = pod.rotation.clone(); pod.userData.side = s;
      }
      this.parts.backWings = [];
      for (const s of [-1, 1]) {
        const wing = new THREE.Group(); const pv = back.userData.pivot; wing.position.set(s * 1.0 - pv.x, 1.75 - pv.y, -1.4 - pv.z); back.add(wing);
        const w1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.9), gold); w1.position.set(s * 0.75, 0, 0); w1.rotation.z = s * 0.35; wing.add(w1);
        const w2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.6), red); w2.position.set(s * 0.95, -0.35, 0.05); w2.rotation.z = s * 0.55; wing.add(w2);
        const w3 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.12), cyanSoft); w3.position.set(s * 1.0, 0.1, 0.46); w3.rotation.z = s * 0.35; wing.add(w3);
        wing.userData.side = s; this.parts.backWings.push(wing);
      }
      // ---------------- arms: three-layer pauldrons, armoured upper arm, heavy gauntlet, fist
      for (const s of [-1, 1]) {
        const arm = this.bone(s < 0 ? 'armL' : 'armR', torso, V3(s * 1.78, 1.56, 0), torso.userData.pivot);
        const pX = s * 2.02;
        const pauldron = B(arm, 1.62, 0.6, 1.62, redHi, pX, 2.12, 0, 0, 0, s * 0.24); this.parts[s < 0 ? 'shoulderL' : 'shoulderR'] = pauldron;
        B(arm, 1.52, 0.18, 1.58, gold, pX + s * 0.05, 1.82, 0, 0, 0, s * 0.18); B(arm, 1.4, 0.42, 1.48, red, pX + s * 0.1, 1.6, 0, 0, 0, s * 0.12);
        B(arm, 0.5, 0.36, 1.2, graphiteHi, pX + s * 0.18, 2.5, 0, 0, 0, s * 0.3); B(arm, 0.08, 0.3, 1.0, cyanSoft, pX + s * 0.64, 1.62, 0);
        B(arm, 0.92, 1.0, 0.96, graphiteHi, s * 2.08, 0.98, 0); B(arm, 1.0, 0.66, 1.04, red, s * 2.1, 1.0, 0.02); B(arm, 0.96, 0.14, 1.0, gold, s * 2.1, 0.62, 0.02);
        const fore = this.bone(s < 0 ? 'forearmL' : 'forearmR', arm, V3(s * 2.12, 0.42, 0), arm.userData.pivot);
        this.cyl(fore, 0.4, 0.4, 0.5, graphite, s * 2.12, 0.42, 0, 0, 0, Math.PI / 2, 10);
        B(fore, 1.3, 1.16, 1.32, redHi, s * 2.16, -0.36, 0.02); B(fore, 1.38, 0.2, 1.4, gold, s * 2.16, -0.94, 0.02); B(fore, 1.38, 0.16, 1.4, gold, s * 2.16, 0.2, 0.02);
        B(fore, 0.18, 0.9, 1.0, graphiteHi, s * 2.88, -0.36, 0); B(fore, 0.9, 0.12, 0.08, cyan, s * 2.16, -0.4, 0.68);
        const hand = this.bone(s < 0 ? 'handL' : 'handR', fore, V3(s * 2.16, -1.24, 0.05), fore.userData.pivot);
        B(hand, 0.96, 0.74, 0.94, graphiteHi, s * 2.16, -1.4, 0.06); B(hand, 1.0, 0.24, 0.42, red, s * 2.16, -1.24, 0.42); B(hand, 0.5, 0.12, 0.5, cyanSoft, s * 2.16, -1.6, 0.2);
      }
      // ---------------- head: Đạt's face (identity, visible with the visor open) inside an open-front helmet shell
      const head = this.bone('head', torso, V3(0, 2.2, 0), torso.userData.pivot); this.parts.head = head;
      this.cyl(head, 0.4, 0.5, 0.4, graphite, 0, 2.3, 0, 0, 0, 0, 12);
      B(head, 1.1, 1.1, 1.0, skin, 0, 2.95, 0); B(head, 1.0, 0.26, 1.0, hair, 0, 3.48, -0.02);
      // FLAT face slot (user request): a plain square on the front of the head. Drop outputs/dat-face.png and rebuild
      // (tools/build-assets.js embeds it as G.FACE_DATA.dat) — the photo is then mapped onto this square.
      {
        const fm = makeMat(this, '#c99d7e', { metal: 0, rough: 0.85 }), pv = head.userData.pivot, fg = new THREE.PlaneGeometry(1.0, 1.0);
        const face = new THREE.Mesh(fg, fm); face.position.set(0 - pv.x, 2.95 - pv.y, 0.505 - pv.z); head.add(face); this.parts.face = face;
        const src = G.FACE_DATA && G.FACE_DATA.dat;
        if (src) { const img = new Image(); img.onload = () => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; fm.map = t; fm.color.set('#ffffff'); fm.needsUpdate = true; }; img.src = src; }
      }
      const helmet = this.bone('helmet', head, V3(0, 2.95, 0), head.userData.pivot); this.parts.helmet = helmet;
      B(helmet, 1.5, 0.36, 1.42, red, 0, 3.66, -0.02); B(helmet, 1.36, 0.16, 1.3, redHi, 0, 3.88, -0.05);                     // cap
      B(helmet, 0.26, 0.42, 1.5, goldHi, 0, 3.98, -0.02); B(helmet, 0.12, 0.16, 1.3, cyanSoft, 0, 4.2, -0.05);             // crest
      for (const s of [-1, 1]) { B(helmet, 0.22, 1.12, 1.4, graphiteHi, s * 0.72, 3.0, -0.02); B(helmet, 0.2, 0.8, 0.5, gold, s * 0.86, 3.25, -0.2, 0.25, 0, s * 0.15); B(helmet, 0.1, 0.5, 0.1, cyanSoft, s * 0.84, 3.0, 0.46); } // sides + ear fins
      B(helmet, 1.42, 1.12, 0.22, red, 0, 3.0, -0.62); B(helmet, 1.46, 0.26, 1.38, graphite, 0, 2.4, -0.04);                  // back + jaw ring
      this.parts.helmetLines = [B(helmet, 0.06, 0.7, 0.08, cyanSoft, -0.6, 3.1, 0.62), B(helmet, 0.06, 0.7, 0.08, cyanSoft, 0.6, 3.1, 0.62)];
      this.parts.dome = null;
      const faceplate = this.bone('helmetFace', helmet, V3(0, 2.95, 0.66), helmet.userData.pivot); this.parts.faceplate = faceplate;
      B(faceplate, 1.22, 1.02, 0.18, redHi, 0, 2.98, 0.7); B(faceplate, 0.9, 0.42, 0.06, silver, 0, 2.66, 0.8);
      for (const s of [-1, 1]) { B(faceplate, 0.38, 0.11, 0.06, cyan, s * 0.27, 3.12, 0.82, 0, 0, s * 0.18); B(faceplate, 0.14, 0.5, 0.06, gold, s * 0.5, 2.95, 0.82); }
      B(faceplate, 0.14, 0.62, 0.07, goldHi, 0, 3.18, 0.82); for (let k = 0; k < 3; k++) B(faceplate, 0.5, 0.05, 0.03, graphite, 0, 2.58 + k * 0.1, 0.84);
      // Ultra Axe (back mount + hand copy) and four drones
      this.parts.axeBack = this._axe(torso, false); this.parts.axeHeld = this._axe(this.bones.handR, true); this.parts.axeHeld.visible = false;
      for (let i = 0; i < 4; i++) {
        const d = new THREE.Group(); d.visible = false; d.userData.index = i; d.userData.base = V3(0, 1.6, -0.2);
        this.box(d, 0.56, 0.24, 0.96, graphiteHi, 0, 0, 0); this.box(d, 0.36, 0.18, 0.5, red, 0, 0.16, 0.05);
        for (const s of [-1, 1]) { this.box(d, 0.7, 0.06, 0.3, gold, s * 0.55, 0.02, -0.1, 0, 0, s * 0.15); this.cyl(d, 0.2, 0.2, 0.06, cyanSoft, s * 0.86, 0.06, -0.1, 0, 0, 0, 14); }
        this.sph(d, 0.12, cyan, 0, -0.04, 0.5, 10); this.box(d, 0.06, 0.06, 0.4, graphite, 0, -0.14, 0.4);
        this.model.add(d); this.drones.push(d);
      }
      this.root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      this._setArmorOpacity(1);
    }
    _axe(parent, held) {
      const g = new THREE.Group(); g.userData.held = held;
      const pv = parent.userData.pivot || V3(0, 0, 0); g.position.set((held ? 2.16 : 0) - pv.x, (held ? -1.42 : 1.3) - pv.y, held ? 0.45 : -2.12); parent.add(g);
      const haft = makeMat(this, '#3a3f46', { metal: 0.4 }), blade = this.m.redHi, edge = this.m.goldHi, glow = this.m.cyan;
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3.6, 0.2), haft); h.rotation.z = held ? -0.3 : 0.55; h.position.y = 0.2; g.add(h);
      const head = new THREE.Group(); head.position.y = held ? 1.92 : 1.73; head.position.x = held ? 0.53 : -0.94; head.rotation.z = held ? -0.3 : 0.55; g.add(head); /* top of the tilted haft. [C] 26/11 the '//' comment used to swallow rotation + g.add(head): the axe had no head */
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.6, 0.34), this.m.graphite));
      for (const s of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.3, 0.14), blade); b.position.set(s * 0.6, 0, 0); head.add(b);
        const e = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.42, 0.16), edge); e.position.set(s * 1.12, 0, 0.02); head.add(e);
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.18), glow); c.position.set(s * 0.6, 0, 0.1); head.add(c);
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), glow); cap.rotation.z = held ? -0.3 : 0.55; if (held) cap.position.set(0.67, 2.35, 0); else cap.position.set(-1.18, 2.11, 0); g.add(cap);
      return g;
    }
    _setArmorOpacity(k) {
      for (const m of this.mats) { if (!m) continue; if (k < 0.999) { m.transparent = true; m.opacity = k; } else { m.transparent = false; m.opacity = 1; } }
    }
    setArmorActive(v) { this.armorActive = !!v; this.root.visible = this.armorActive; }
    setScaleMul(k) { this.scaleMul = k; }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = !!v; }
    setAnim(s) { this.state = s || 'idle'; }
    face(yaw, instant) { this.targetYaw = yaw || 0; if (instant) this.yaw = this.targetYaw; }
    setHelmet(open, instant) { this.helmetOpen = !!open; this._helmetTarget = this.helmetOpen ? 1 : 0; if (instant) this._helmetK = this._helmetTarget; }
    trigger(kind, dur) {
      const key = kind === 'punch' ? 'attack' : kind;
      const d = dur == null ? (DUR[key] || 0.45) : dur;
      this.timers[key] = d; this.actionDur[key] = d;
      if (key === 'helmetOpen') this._helmetTarget = 1;
      if (key === 'helmetClose') this._helmetTarget = 0;
      if (key === 'flightStart' || key === 'flightBoost') this.flightMode = true;
      if (key === 'flightLand') this.flightMode = false;
      if (key === 'droneSummon' || key === 'droneAirstrike') this.drones.forEach(dn => { dn.visible = true; });
      if (key === 'defeat') this.defeated = true;
    }
    _k(name) { const d = this.actionDur[name] || DUR[name] || 1; return clamp(1 - (this.timers[name] || 0) / d, 0, 1); }
    _animate(dt, sp) {
      const b = this.bones, t = this.t, T = this.timers;
      let legA = 0, armL = 0, armR = 0, armLz = -0.04, armRz = 0.04, torsoX = 0, headX = 0, hop = 0;
      const walk = clamp(sp / 4.8, 0, 1.2);
      if (walk > 0.05) { legA = Math.sin(t * (3.4 + sp)) * 0.46 * walk; armL = -legA * 0.65; armR = legA * 0.65; hop = Math.abs(Math.sin(t * (3.4 + sp))) * 0.08 * walk; }
      else torsoX = Math.sin(t * 1.6) * 0.024;
      if (this.state === 'victory' || T.victory > 0) { armLz = -1.55; armRz = 1.55; hop = Math.abs(Math.sin(t * 6)) * 0.18; }
      if (T.skillCasting > 0 || T.cast > 0 || T.ironPillars > 0) { armL = armR = -1.9; armLz = -0.3; armRz = 0.3; headX = -0.1; }
      if (T.attack > 0 || T.ultraAxe > 0) { const k = this._k(T.ultraAxe > 0 ? 'ultraAxe' : 'attack'); armR = lerp(-2.35, 0.75, k); armRz = 0.25; armL = -0.6; torsoX = 0.16 + Math.sin(k * Math.PI) * 0.2; }
      if (T.combo > 0) { armR = -1.1 + Math.sin(t * 22) * 0.55; armL = -1.1 - Math.sin(t * 22) * 0.55; torsoX = 0.18; }
      if (T.stompUp > 0) { armL = armR = -2.55; armLz = -0.5; armRz = 0.5; torsoX = -0.16; }
      if (T.stomp > 0) { armL = armR = -0.75; torsoX = 0.3; }
      if (T.roar > 0) { armLz = -1.15; armRz = 1.15; headX = -0.3; }
      if (T.hit > 0 || T.stagger > 0) { torsoX = -0.32; headX = -0.2; armL = armR = -0.35; armLz = -0.8; armRz = 0.8; }
      if (this.flightMode || T.flightStart > 0 || T.flightBoost > 0) { armL = armR = -0.65; armLz = -0.55; armRz = 0.55; legA = -0.25; hop = 0.16; }
      if (this.kneel || this.defeated) { torsoX = 0.55; headX = 0.35; legA = 0; hop = -0.28; }
      const smooth = Math.min(1, dt * 13);
      b.legL.rotation.x += (legA - b.legL.rotation.x) * smooth; b.legR.rotation.x += (-legA - b.legR.rotation.x) * smooth;
      // knees: bend on the back-swing while walking, tucked in flight, folded when kneeling / defeated
      if (b.kneeL) {
        const fly = this.flightMode || T.flightStart > 0 || T.flightBoost > 0, down = this.kneel || this.defeated;
        const kL = down ? 1.1 : fly ? 0.55 : walk > 0.05 ? 0.12 + Math.max(0, Math.sin(t * (3.4 + sp))) * 0.7 * walk : 0.04;
        const kR = down ? 1.1 : fly ? 0.75 : walk > 0.05 ? 0.12 + Math.max(0, -Math.sin(t * (3.4 + sp))) * 0.7 * walk : 0.04;
        b.kneeL.rotation.x += (kL - b.kneeL.rotation.x) * smooth; b.kneeR.rotation.x += (kR - b.kneeR.rotation.x) * smooth;
      }
      // jet-pack wings fold flat against the pack, spread wide in flight
      if (this.parts.backWings) for (const w of this.parts.backWings) { const s = w.userData.side || 1, open = this.flightMode || T.flightStart > 0 || T.droneSummon > 0 ? 1 : 0; w.rotation.y += (s * (open ? 0.1 : 0.9) - w.rotation.y) * Math.min(1, dt * 6); w.rotation.z += (s * (open ? -0.15 : 0.35) - w.rotation.z) * Math.min(1, dt * 6); }
      b.armL.rotation.x += (armL - b.armL.rotation.x) * smooth; b.armR.rotation.x += (armR - b.armR.rotation.x) * smooth;
      b.armL.rotation.z += (armLz - b.armL.rotation.z) * smooth; b.armR.rotation.z += (armRz - b.armR.rotation.z) * smooth;
      b.torso.rotation.x += (torsoX - b.torso.rotation.x) * Math.min(1, dt * 9);
      b.head.rotation.x += (headX - b.head.rotation.x) * Math.min(1, dt * 10);
      const armorK = T.armorActivation > 0 ? this._k('armorActivation') : 1;
      this._setArmorOpacity(armorK);
      this.parts.axeHeld.visible = T.ultraAxe > 0 || T.attack > 0;
      this.parts.axeBack.visible = !this.parts.axeHeld.visible;
      const helmetK = this._helmetK == null ? (this.helmetOpen ? 1 : 0) : this._helmetK;
      const target = this._helmetTarget == null ? (this.helmetOpen ? 1 : 0) : this._helmetTarget;
      this._helmetK = lerp(helmetK, target, Math.min(1, dt * 10));
      this.parts.faceplate.position.y = lerp(0, 0.54, this._helmetK);
      this.parts.faceplate.rotation.x = lerp(0, -0.16, this._helmetK);
      this.parts.faceplate.visible = this._helmetK < 0.98;
      if (this.parts.dome) this.parts.dome.visible = this._helmetK < 0.72;
      const pulse = 1 + Math.sin(t * 5.5) * 0.1 + (T.skillCasting > 0 || T.droneAirstrike > 0 ? 0.25 : 0);
      this.parts.core.scale.setScalar(pulse); this.parts.coreRing.rotation.z += dt * 1.5;
      if (this.parts.coreLight) this.parts.coreLight.intensity = 0.65 + (pulse - 1) * 2.4;
      for (const s of [-1, 1]) { const jet = b[s < 0 ? 'jetL' : 'jetR']; jet.rotation.x = Math.sin(t * 5 + s) * 0.05 + (this.flightMode ? 0.12 : 0); jet.rotation.z = s * (this.flightMode ? 0.08 : 0); }
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i];
        if (!d.visible) continue;
        // keep clear of the body: a wide, high orbit (~2.5 m out, above the helmet); during the airstrike the four
        // drones fan out into a line formation in front of Đạt and point their emitters forward/down
        let px, py, pz, ry;
        if (T.droneAirstrike > 0) {
          const k = Math.min(1, (2.8 - T.droneAirstrike) / 0.5), slot = i - 1.5;
          const oa = t * 0.5 + i * Math.PI / 2, ox = Math.cos(oa) * 4.6, oz = Math.sin(oa) * 4.6;
          px = lerp(ox, slot * 2.6, k); py = lerp(6.0, 6.6 + Math.abs(slot) * 0.4, k) + Math.sin(t * 4 + i) * 0.12; pz = lerp(oz, 4.2 - Math.abs(slot) * 0.6, k); ry = lerp(-oa + Math.PI / 2, 0, k);
        } else {
          const a = t * 0.55 + i * Math.PI / 2;
          px = Math.cos(a) * 4.6; py = 6.0 + Math.sin(t * 2 + i) * 0.25; pz = Math.sin(a) * 4.6; ry = -a + Math.PI / 2;
        }
        d.position.set(px, py, pz);
        d.rotation.y = ry; d.rotation.x = T.droneAirstrike > 0 ? 0.35 : 0; d.rotation.z = Math.sin(t * 3 + i) * 0.08;
        if (T.droneAirstrike <= 0 && T.droneSummon <= 0 && this._droneHoldT > 0) this._droneHoldT -= dt;
        if (T.droneAirstrike <= 0 && T.droneSummon <= 0 && this._droneHoldT <= 0) d.visible = false;
      }
      if (T.droneSummon > 0) this._droneHoldT = 2.2;
      b.torso.position.y = -0.3 + hop - (this.kneel || this.defeated ? 0.45 : 0);
    }
    update(dt, speed) {
      this.t += dt; this.speed = speed || 0;
      for (const k in this.timers) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      this.yaw += G.angleDiff(this.yaw, this.targetYaw) * Math.min(1, dt * 10);
      this.model.rotation.y = this.yaw;
      const ns = this.baseScale * (this.scaleMul || 1), cur = this.model.scale.x;
      this.model.scale.setScalar(cur + (ns - cur) * Math.min(1, dt * 4));
      this.model.position.y = 2.16 * this.model.scale.x + this.hover + (this.flightMode ? Math.sin(this.t * 3) * 0.08 : 0);
      if (this.nameTag) this.nameTag.position.y = 4.7 * (this.model.scale.x / this.baseScale) + this.hover;
      this._animate(dt, this.speed);
      const flash = this.timers.flash > 0;
      if (flash !== this._flash) { this._flash = flash; for (const m of this.mats) if (m.emissive) m.emissive.set(flash ? '#ff5a50' : (m.userData.baseEmissive || '#000000')); }
    }
    flash() { this.timers.flash = 0.18; }
    dispose() {
      this.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      for (const m of this.mats) if (m && m.dispose) m.dispose();
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }

  // [B] VFX geometry is shared (one per type / size for the session, dispose = no-op): bursts made a BoxGeometry per particle and
  // flightTrail (called ~60%/frame while flying, talos.js) two ConeGeometry per frame. Lengths that vary use a unit shape + scale.
  // ?nomodelcache = old behaviour (per-effect geometry, one shared material per colour whose opacity every effect overwrote).
  const VFX_OLD = new URLSearchParams(location.search).has('nomodelcache'), VFX_GEO = new Map();
  function ug(type, ...a) {
    if (VFX_OLD) return new THREE[type](...a);
    const k = type + ':' + a.join(','); let g = VFX_GEO.get(k);
    if (!g) { g = new THREE[type](...a); g.dispose = function () { }; VFX_GEO.set(k, g); }
    return g;
  }
  class UltraManVFX {
    constructor(scene) { this.scene = scene; this.items = []; this.cache = {}; }
    _mat(color, opacity) {
      const k = color + ':' + (opacity == null ? 1 : opacity);
      const base = this.cache[k] || (this.cache[k] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacity == null ? 1 : opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
      return VFX_OLD ? base : base.clone();   // [B] each effect fades its own copy (overlapping effects of one colour used to share one opacity); same shader program
    }
    _add(obj, life, tick) { this.scene.add(obj); this.items.push({ obj, life, max: life, tick }); return obj; }
    _remove(i) { const it = this.items[i]; if (!it) return; if (it.obj.parent) it.obj.parent.remove(it.obj); it.obj.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); this.items.splice(i, 1); }
    _ring(pos, radius, color, life) { const o = new THREE.Mesh(ug('TorusGeometry', radius * 0.76, 0.045, 8, 32), this._mat(color, 0.9)); o.position.copy(pos); o.rotation.x = Math.PI / 2; return this._add(o, life, (k, t) => { o.scale.setScalar(0.5 + k * 1.1); o.material.opacity = 0.9 * (1 - k); o.rotation.z += t * 2; }); }
    armorActivation(pos) { this._ring(pos, 1.1, '#58efff', 0.9); this.burst(pos, '#e6453c', 18, 2.6, 0.9); }
    burst(pos, color, count, speed, life) {
      const g = new THREE.Group(), m = this._mat(color, 0.9);
      for (let i = 0; i < (count || 12); i++) { const p = new THREE.Mesh(ug('BoxGeometry', 0.07, 0.07, 0.07), m); p.userData.v = V3((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed); g.add(p); }
      g.position.copy(pos); return this._add(g, life || 0.8, (k, dt) => { for (const p of g.children) { p.position.addScaledVector(p.userData.v, dt); p.userData.v.y -= dt * 3; p.rotation.x += dt * 8; } m.opacity = 0.9 * (1 - k); });
    }
    ironPillars(pos, count) {
      const g = new THREE.Group(), n = count || 4, m = this._mat('#5deeff', 0.75), steel = this._mat('#6b7986', 0.95);
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = 1.15; const p = new THREE.Group(); p.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); p.scale.y = 0.02; const body = new THREE.Mesh(ug('BoxGeometry', 0.34, 2.2, 0.34), steel); body.position.y = 1.1; p.add(body); const core = new THREE.Mesh(ug('BoxGeometry', 0.08, 1.7, 0.08), m); core.position.set(0, 1.15, 0.19); p.add(core); g.add(p); }
      g.position.copy(pos); this._ring(pos, 1.7, '#55e8ff', 1.0); return this._add(g, 1.5, (k, dt) => { for (const p of g.children) p.scale.y = Math.min(1, k * 2.2); m.opacity = 0.75 * (1 - Math.max(0, k - 0.55) / 0.45); });
    }
    axeTrail(start, end) {
      const d = end.clone().sub(start), len = d.length(); if (len < 0.01) return;
      const o = new THREE.Mesh(ug('BoxGeometry', 0.09, 0.09, 1), this._mat('#55e8ff', 0.85)); o.scale.z = len; o.position.copy(start.clone().add(end).multiplyScalar(0.5)); o.quaternion.setFromUnitVectors(V3(0, 0, 1), d.normalize());
      return this._add(o, 0.28, (k) => { o.material.opacity = 0.85 * (1 - k); o.scale.x = 1 + k * 4; });
    }
    flightTrail(pos, dir) {
      const g = new THREE.Group(), m = this._mat('#55e8ff', 0.8); for (const s of [-1, 1]) { const c = new THREE.Mesh(ug('ConeGeometry', 0.18, 1.1, 8), m); c.rotation.x = -Math.PI / 2; c.position.set(s * 0.55, 0, -0.55); g.add(c); } g.position.copy(pos); if (dir) g.lookAt(pos.clone().add(dir)); return this._add(g, 0.34, k => { g.scale.setScalar(1 + k); m.opacity = 0.8 * (1 - k); });
    }
    droneAirstrike(pos, target) {
      const p = target ? target.clone() : pos.clone().add(V3(0, 0, 4)); this._ring(p, 1.35, '#55e8ff', 1.8);
      // beams start where the drones hover (line formation in front of and above Đạt, ~1.4 m apart, ~4.3 m up)
      const fwd = p.clone().sub(pos).setY(0); if (fwd.lengthSq() < 0.01) fwd.set(0, 0, 1); fwd.normalize(); const side = V3(fwd.z, 0, -fwd.x);
      for (let i = 0; i < 4; i++) { const slot = i - 1.5, from = pos.clone().addScaledVector(side, slot * 1.45).addScaledVector(fwd, 2.3 - Math.abs(slot) * 0.3).add(V3(0, 4.6 + Math.abs(slot) * 0.2, 0)); this._beam(from, p, 1.3 + i * 0.12); }
      this.burst(p, '#55e8ff', 24, 3.2, 1.0);
    }
    _beam(a, b, life) {
      const d = b.clone().sub(a), len = d.length(); const o = new THREE.Mesh(ug('CylinderGeometry', 0.055, 0.16, 1, 8), this._mat('#55e8ff', 0.82)); o.scale.y = len; o.position.copy(a.clone().add(b).multiplyScalar(0.5)); o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); return this._add(o, life, (k) => { o.material.opacity = 0.82 * (1 - k); o.scale.x = 1 + Math.sin(k * Math.PI) * 1.8; o.scale.z = o.scale.x; });
    }
    ultimateBurst(pos) { this._ring(pos, 2.5, '#55e8ff', 1.1); this.burst(pos, '#e6453c', 26, 5, 1.1); }
    update(dt) { for (let i = this.items.length - 1; i >= 0; i--) { const it = this.items[i]; it.life -= dt; const k = clamp(1 - it.life / it.max, 0, 1); if (it.tick) it.tick(k, dt); if (it.life <= 0) this._remove(i); } }
    clear() { for (let i = this.items.length - 1; i >= 0; i--) this._remove(i); }
  }

  G.UltraManRig = UltraRig;
  G.createUltraManDat = opts => new UltraRig(opts);
  G.UltraManVFX = UltraManVFX;
})();
