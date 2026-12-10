// talos.js — MR. X · T-A.L.O.S. ARMORED FORM (Phần 4 · Chương 2 "Mr. X: tái ngộ và lột xác")
// Self-contained module (loaded after part3.js). Nothing else in the game is edited except one <script> line.
//   TalosRig   multi-part asymmetric exo-armour built AROUND the real Mr. X Phase-1 GLB (his head stays visible
//              in the hood). Every armour piece is its own mesh group on its own bone: legs, knees, pelvis, torso
//              plates, core, shoulders, the oversized right arm (upper / elbow / forearm layers / fist / 4 two-joint
//              fingers + thumb), small left arm, back reactor module with opening flaps, shoulder missile pod, hood.
//              assemble()  — 12 s staged build-up on Mr. X (activation → deployment → lock → power-up → intro)
//              disassemble() — defeat: visor shuts, shoulders pop, back module off, arm dies, plates fall, hood opens,
//                              Mr. X drops out as the weakened Phase 2 (the P1→P2 swap happens behind the shut visor)
//   TalosFX    stand-alone VFX (rings, sparks, dust, smoke, sweep trail, lightning arcs, missiles) — no game deps
//   TALOS_MOVES the 7 skills + grab / recovery timings (shared by the boss AI and the preview page)
// When the combat engine is present (game build) part 2 below adds TalosBoss, the jammer device, Đạt ULTRA-MAN
// player control, Sơn / army allies and the scripted Chapter-2 encounter: G.startTalosBattle(game, opts).
// Audio: only the project's existing CC0 clips (hitArmor, reloadDone, slam, quake, explode, songhoa, roar...).
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  let PRE_MRX2 = null; // [Đợt 2 – A2-6] Mr. X phase-2 model made in G.prebuildTalosLair, mounted by TalosRig._mountMrX('MrX_Phase2') mid-cutscene instead of being built then
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const angD = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const COL = { white: '#d9dde0', grey: '#a3abb2', blue: '#213a5e', blue2: '#2f5a8c', graph: '#3a3e44', black: '#16181b', steel: '#7a858f' };
  const ASM_END = 12.0, DIS_END = 6.4, LIFT = 3.55;
  // assembly timeline (seconds): the five required stages
  const STAGES = [
    { id: 'activation', t0: 0, t1: 1.4, label: 'Kích hoạt' },
    { id: 'deployment', t0: 1.4, t1: 8.2, label: 'Triển khai giáp' },
    { id: 'lock', t0: 8.2, t1: 8.9, label: 'Khóa cơ khí' },
    { id: 'power', t0: 8.9, t1: 10.3, label: 'Khởi động năng lượng' },
    { id: 'intro', t0: 10.3, t1: ASM_END, label: 'Giới thiệu Boss' }
  ];

  function mat(rig, color, o) {
    o = o || {};
    const p = { color, metalness: o.metal == null ? 0.32 : o.metal, roughness: o.rough == null ? 0.4 : o.rough };
    if (o.emissive) { p.emissive = o.emissive; p.emissiveIntensity = o.ei == null ? 1 : o.ei; }
    if (o.transparent) { p.transparent = true; p.opacity = o.opacity == null ? 1 : o.opacity; p.depthWrite = false; }
    if (o.additive) p.blending = THREE.AdditiveBlending;
    const m = new THREE.MeshStandardMaterial(p); m.userData.baseEmissive = m.emissive.clone(); m.userData.baseEI = m.emissiveIntensity;
    rig.mats.push(m); return m;
  }

  // ================================================================== TalosFX (stand-alone effects)
  class TalosFX {
    constructor(scene) { this.scene = scene; this.items = []; }
    _m(color, op, add) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, blending: add === false ? THREE.NormalBlending : THREE.AdditiveBlending }); }
    _add(obj, life, tick) { this.scene.add(obj); const it = { obj, life, max: life, tick }; this.items.push(it); return it; }
    ring(pos, r, color, life, o) {
      o = o || {}; const op = o.op || 0.85, m = this._m(color, op), w = o.w || 0.14;
      const mesh = new THREE.Mesh(new THREE.RingGeometry(1 - w, 1, 56), m); mesh.rotation.x = -Math.PI / 2; mesh.position.set(pos.x, pos.y + (o.y == null ? 0.12 : o.y), pos.z);
      return this._add(mesh, life, k => { mesh.scale.setScalar(o.grow === false ? r : lerp(o.r0 || 0.3, r, ease(k))); m.opacity = op * (1 - k); });
    }
    flash(pos, r, color, life) {
      const m = this._m(color || '#ffd6b0', 0.9), s = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), m); s.position.copy(pos);
      return this._add(s, life || 0.35, k => { s.scale.setScalar(r * (0.4 + ease(k) * 0.8)); m.opacity = 0.9 * (1 - k); });
    }
    sparks(pos, n, color, sp, life) {
      const g = new THREE.Group(), m = this._m(color || '#ffd27a', 1); g.position.copy(pos);
      for (let i = 0; i < (n || 12); i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.22), m); b.userData.v = V3((Math.random() - 0.5) * sp, Math.random() * sp * 0.9, (Math.random() - 0.5) * sp); g.add(b); }
      return this._add(g, life || 0.6, (k, dt) => { for (const b of g.children) { const v = b.userData.v; v.y -= dt * 14; b.position.addScaledVector(v, dt); b.lookAt(b.position.clone().add(v)); } m.opacity = 1 - k; });
    }
    dust(pos, n, r, color) {
      const g = new THREE.Group(), m = this._m(color || '#8d8478', 0.55, false); g.position.copy(pos);
      for (let i = 0; i < (n || 10); i++) { const a = Math.random() * 6.28, s = 0.25 + Math.random() * 0.35, b = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), m); b.position.set(Math.cos(a) * 0.4, 0.15, Math.sin(a) * 0.4); b.userData.v = V3(Math.cos(a) * (r || 2.5), 0.6 + Math.random() * 1.2, Math.sin(a) * (r || 2.5)); g.add(b); }
      return this._add(g, 1.1, (k, dt) => { for (const b of g.children) { b.position.addScaledVector(b.userData.v, dt); b.userData.v.multiplyScalar(Math.max(0, 1 - dt * 3)); b.scale.setScalar(1 + k * 1.5); } m.opacity = 0.55 * (1 - k); });
    }
    smoke(pos, n, color, life) {
      const g = new THREE.Group(), m = this._m(color || '#3c3c40', 0.5, false); g.position.copy(pos);
      for (let i = 0; i < (n || 6); i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.3 + Math.random() * 0.3, 8, 6), m); b.position.set((Math.random() - 0.5) * 0.8, Math.random() * 0.5, (Math.random() - 0.5) * 0.8); b.userData.v = V3((Math.random() - 0.5) * 0.6, 1 + Math.random(), (Math.random() - 0.5) * 0.6); g.add(b); }
      return this._add(g, life || 1.6, (k, dt) => { for (const b of g.children) { b.position.addScaledVector(b.userData.v, dt); b.scale.setScalar(1 + k * 2.2); } m.opacity = 0.5 * (1 - k); });
    }
    // horizontal arc trail of the big-arm sweep: yaw0 → yaw1 (game yaw: forward = (sin, cos))
    sweep(center, r, yaw0, yaw1, y, color, life) {
      const a = Math.min(yaw0, yaw1), len = Math.abs(yaw1 - yaw0), m = this._m(color || '#ff8a3a', 0.8);
      const mesh = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.2, r - 1.6), r + 0.15, 40, 1, a - Math.PI / 2, len), m);
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(center.x, center.y + y, center.z);
      return this._add(mesh, life || 0.45, k => { m.opacity = 0.8 * (1 - k); mesh.position.y = center.y + y - k * 0.4; });
    }
    // flickering lightning between two moving points (jammer → armour)
    arcs(getA, getB, life, color) {
      const m = new THREE.LineBasicMaterial({ color: color || '#7ff6ff', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const geo = new THREE.BufferGeometry(), N = 14; geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3 * 2), 3));
      const line = new THREE.LineSegments(geo, m); line.frustumCulled = false;
      return this._add(line, life, (k) => {
        const A = getA(), B = getB(), p = geo.attributes.position.array; let prev = A.clone();
        for (let i = 1; i <= N; i++) { const q = A.clone().lerp(B, i / N); if (i < N) q.add(V3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9)); p.set([prev.x, prev.y, prev.z, q.x, q.y, q.z], (i - 1) * 6); prev = q; }
        geo.attributes.position.needsUpdate = true; m.opacity = (Math.random() < 0.25 ? 0.2 : 0.95) * (1 - k * 0.5);
      });
    }
    // ballistic missile with a smoke trail; onHit(pos) when it lands
    missile(from, to, flight, onHit, arc) {
      const g = new THREE.Group(), body = this._m('#c9ccd0', 1, false), fire = this._m('#ff9a3a', 1);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.7, 8), body); b.rotation.x = Math.PI / 2; g.add(b);
      const n = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.25, 8), this._m('#b0201a', 1, false)); n.rotation.x = Math.PI / 2; n.position.z = 0.47; g.add(n);
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 8), fire); f.rotation.x = -Math.PI / 2; f.position.z = -0.55; g.add(f);
      g.position.copy(from); let puff = 0; const h = arc == null ? 3 : arc;
      return this._add(g, flight, (k, dt) => {
        const p = from.clone().lerp(to, k); p.y += h * 4 * k * (1 - k);
        const nk = Math.min(1, k + 0.02), q = from.clone().lerp(to, nk); q.y += h * 4 * nk * (1 - nk);
        g.position.copy(p); if (q.distanceToSquared(p) > 1e-6) g.lookAt(q); f.scale.setScalar(0.8 + Math.random() * 0.5);
        if ((puff -= dt) <= 0) { puff = 0.035; this.smoke(p.clone(), 1, '#6a6a6e', 0.8); }
        if (k >= 1 && !g.userData.hit) { g.userData.hit = true; this.flash(to.clone().add(V3(0, 0.6, 0)), 2.2, '#ffb060', 0.4); this.ring(to, 3, '#ff7a2a', 0.5); this.sparks(to.clone().add(V3(0, 0.4, 0)), 18, '#ffb04a', 7, 0.7); this.smoke(to.clone(), 8, '#2e2e32', 2); if (onHit) onHit(to); }
      });
    }
    // flat danger lane on the floor (Mechanical Charge telegraph)
    lane(from, yaw, len, width, color, life) {
      const m = this._m(color || '#ff4a2a', 0.0, false), mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, len), m);
      mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = yaw; mesh.position.set(from.x + Math.sin(yaw) * len / 2, from.y + 0.08, from.z + Math.cos(yaw) * len / 2);
      return this._add(mesh, life, k => { m.opacity = (0.2 + 0.25 * Math.abs(Math.sin(k * 18))) * (k < 0.9 ? 1 : (1 - k) * 10); });
    }
    update(dt) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const it = this.items[i]; it.life -= dt; const k = clamp(1 - it.life / it.max, 0, 1);
        if (it.tick) it.tick(it.life <= 0 ? 1 : k, dt);
        if (it.life <= 0) this._remove(i);
      }
    }
    _remove(i) { const it = this.items[i]; this.items.splice(i, 1); if (it.obj.parent) it.obj.parent.remove(it.obj); it.obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
    clear() { while (this.items.length) this._remove(this.items.length - 1); }
  }

  // ================================================================== TalosRig
  class TalosRig {
    constructor(opts) {
      opts = opts || {};
      this.opts = opts; this.name = opts.name || 'MR. X – T-A.L.O.S.';
      this.root = new THREE.Group(); this.model = new THREE.Group(); this.root.add(this.model);
      this.bones = {}; this.parts = {}; this.mats = []; this.red = []; this.pieces = []; this.debris = [];
      this.timers = {}; this.durs = {}; this.t = Math.random() * 3; this.yaw = 0; this.targetYaw = 0; this.speed = 0; this.hover = 0;
      this.turnRate = 2.0; this.glow = 1; this.lift = LIFT; this.mrxOffset = 0; this.ph = 0; this.prevS = 0;
      this.asmT = null; this.disT = null; this.asmSpeed = 1; this.kneel = false; this.defeated = false; this.cur = {};
      this.mxPose = { bow: 0, open: 0, laugh: 0 }; this.events = [];
      this._build();
      this.nameTag = G.makeNameTag ? G.makeNameTag(this.name, opts.tagColor || '#ff5a4a') : null;
      if (this.nameTag) { this.nameTag.position.y = 7.2; this.root.add(this.nameTag); this.nameTag.visible = false; }
      if (opts.assembled === false) this.setAssembly(0); else this.setAssembly(ASM_END);
    }
    // ---------------------------------------------------------------- construction helpers (absolute model space)
    bone(name, parent, x, y, z) {
      const g = new THREE.Group(), pv = V3(x, y, z), pp = parent ? parent.userData.pivot : V3(0, 0, 0);
      g.position.copy(pv).sub(pp); g.userData.pivot = pv; g.userData.rest = g.position.clone();
      (parent || this.model).add(g); this.bones[name] = g; return g;
    }
    piece(bone, key, delay, from, dur) {
      const g = new THREE.Group(); g.name = key; g.userData.pivot = bone.userData.pivot;
      g.userData.piece = { key, delay, dur: dur || 0.62, from: from || [0, 3, 0, 0, 0, 0], bone };
      bone.add(g); this.pieces.push(g); this.parts[key] = g; return g;
    }
    sub(parent, x, y, z) { const g = new THREE.Group(), pv = V3(x, y, z), pp = parent.userData.pivot; g.position.copy(pv).sub(pp); g.userData.pivot = pv; parent.add(g); return g; }
    box(p, w, h, d, m, x, y, z, rx, ry, rz) { const pv = p.userData.pivot, o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o; }
    cyl(p, r1, r2, h, m, x, y, z, rx, ry, rz, seg) { const pv = p.userData.pivot, o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 10), m); o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o; }
    sph(p, r, m, x, y, z) { const pv = p.userData.pivot, o = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m); o.position.set(x - pv.x, y - pv.y, z - pv.z); p.add(o); return o; }
    redLight(p, w, h, d, x, y, z) { return this.box(p, w, h, d, this.M.R, x, y, z); }
    tube(p, pts, r, m) { const pv = p.userData.pivot, c = new THREE.CatmullRomCurve3(pts.map(q => V3(q[0] - pv.x, q[1] - pv.y, q[2] - pv.z))), o = new THREE.Mesh(new THREE.TubeGeometry(c, 16, r, 6, false), m); p.add(o); return o; }

    _build() {
      const M = this.M = {
        W: mat(this, COL.white, { metal: 0.3, rough: 0.34 }), Gm: mat(this, COL.grey, { metal: 0.38, rough: 0.4 }),
        Bl: mat(this, COL.blue, { metal: 0.35, rough: 0.38 }), B2: mat(this, COL.blue2, { metal: 0.35, rough: 0.36 }),
        Gr: mat(this, COL.graph, { metal: 0.45, rough: 0.45 }), Bk: mat(this, COL.black, { metal: 0.3, rough: 0.6 }),
        St: mat(this, COL.steel, { metal: 0.6, rough: 0.3 }),
        R: mat(this, '#4a0806', { emissive: '#ff2a1e', ei: 1.6, metal: 0, rough: 0.6 }),
        RC: mat(this, '#5a0a06', { emissive: '#ff3322', ei: 2.4, metal: 0, rough: 0.5 }),
        T: mat(this, '#3a2a10', { emissive: '#ff8a2a', ei: 0, metal: 0, rough: 0.6 })
      };
      this.red.push(M.R, M.RC);
      const md = this.model;
      md.userData.pivot = V3(0, 0, 0);
      const hips = this.bone('hips', null, 0, 3.0, 0), torso = this.bone('torso', hips, 0, 3.6, 0);
      const head = this.bone('head', torso, 0, 5.78, 0);
      const padL = this.bone('padL', torso, 1.72, 5.3, 0), shL = this.bone('shL', torso, 1.78, 5.2, 0), elbL = this.bone('elbL', shL, 1.9, 4.0, 0.05), handL = this.bone('handL', elbL, 1.94, 2.95, 0.1);
      const padR = this.bone('padR', torso, -2.3, 5.35, 0), shR = this.bone('shR', torso, -2.35, 5.2, 0), elbR = this.bone('elbR', shR, -2.5, 3.75, 0.1), wristR = this.bone('wristR', elbR, -2.58, 1.95, 0.22);
      const back = this.bone('back', torso, 0, 4.9, -1.05), flapL = this.bone('flapL', back, 0.42, 5.75, -1.94), flapR = this.bone('flapR', back, -0.42, 5.75, -1.94);
      const legL = this.bone('legL', hips, 0.95, 3.0, 0), kneeL = this.bone('kneeL', legL, 1.0, 1.62, 0.08), footL = this.bone('footL', kneeL, 1.0, 0.48, 0.02);
      const legR = this.bone('legR', hips, -0.98, 3.0, 0), kneeR = this.bone('kneeR', legR, -1.02, 1.62, 0.08), footR = this.bone('footR', kneeR, -1.02, 0.48, 0.02);
      const thumb = this.bone('thumb', wristR, -1.75, 1.55, 0.55);
      const fx = i => -2.58 + (i - 1.5) * 0.37;
      for (let i = 0; i < 4; i++) { const a = this.bone('f' + i + 'a', wristR, fx(i), 1.1, 0.8); this.bone('f' + i + 'b', a, fx(i), 0.6, 0.8); }
      const { W, Gm, Bl, B2, Gr, Bk, St } = M, H = Math.PI / 2;
      let p;
      // ---- legs (feet → shins → thighs), right side heavier
      for (const s of [1, -1]) {
        const L = s > 0, x = L ? 1.0 : -1.02, k = L ? 1 : 1.1, foot = L ? footL : footR, knee = L ? kneeL : kneeR, leg = L ? legL : legR, sd = L ? 'L' : 'R';
        p = this.piece(foot, 'foot' + sd, L ? 1.45 : 1.55, [s * 0.8, 6, 1.2, 0.8, 0, s * 0.4]);
        this.box(p, 1.25 * k, 0.3, 2.05, Gr, x, 0.15, 0.28); this.box(p, 1.1 * k, 0.32, 1.45, W, x, 0.45, 0.12); this.box(p, 1.2 * k, 0.38, 0.55, Bl, x, 0.28, 1.18);
        this.box(p, 0.6, 0.32, 0.5, Bk, x, 0.28, -0.72); this.redLight(p, 0.3, 0.1, 0.1, x, 0.62, 0.9);
        for (const c of [-0.38, 0, 0.38]) this.box(p, 0.25, 0.2, 0.28, Bk, x + c * k, 0.12, 1.55);
        p = this.piece(knee, 'shin' + sd, L ? 1.9 : 2.0, [s * 1.6, 2.5, 1.0, 0, 0, s * 1.2]);
        this.box(p, 0.72 * k, 1.25, 0.72, Bk, x, 1.02, 0.08); this.box(p, 0.95 * k, 1.2, 0.34, W, x, 1.08, 0.5); this.box(p, 0.26, 1.0, 0.82, Bl, x + s * 0.5 * k, 1.05, 0.08);
        this.box(p, 0.85 * k, 0.95, 0.42, Gm, x, 1.15, -0.34); this.box(p, 0.72 * k, 0.58, 0.42, W, x, 1.68, 0.62); this.redLight(p, 0.22, 0.22, 0.06, x, 1.68, 0.85);
        this.cyl(p, 0.3, 0.3, 0.95 * k, Bk, x, 0.5, 0.04, 0, 0, H);
        p = this.piece(leg, 'thigh' + sd, L ? 2.35 : 2.45, [s * 2.2, 1.5, 0, 0, 0, -s * 0.9]);
        this.box(p, 0.82 * k, 1.25, 0.82, Gr, x - s * 0.02, 2.32, 0); this.box(p, 1.0 * k, 1.05, 0.34, W, x - s * 0.02, 2.4, 0.5); this.box(p, 0.3, 1.1, 0.92, Bl, x + s * 0.5 * k, 2.38, 0);
        this.cyl(p, 0.1, 0.1, 1.1, St, x, 2.3, -0.52); this.cyl(p, 0.46, 0.46, 0.55, Bk, x - s * 0.05, 3.0, 0, 0, 0, H);
      }
      // ---- pelvis, lift column (only during the build), torso plates, core
      p = this.piece(hips, 'pelvis', 2.85, [0, -1.6, -2.4, 0.5, 0, 0]);
      this.box(p, 2.25, 0.85, 1.6, Gr, 0, 3.2, 0); this.box(p, 2.5, 0.42, 1.78, Bl, 0, 3.66, 0); this.box(p, 0.95, 0.72, 0.42, W, 0, 3.0, 0.72);
      for (const s of [1, -1]) this.box(p, 0.25, 0.8, 1.2, W, s * 1.3, 3.25, 0); this.box(p, 1.6, 0.6, 0.35, Gm, 0, 3.3, -0.85);
      const col = this.parts.column = new THREE.Group(); md.add(col);
      const colM = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 1, 12), St); colM.position.y = 0.5; col.add(colM);
      const sad = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.62), Bk); col.add(sad); col.userData = { m: colM, sad };
      p = this.piece(torso, 'backPlate', 3.2, [0, 1.2, -2.8, -0.6, 0, 0]);
      this.box(p, 2.6, 1.95, 0.34, W, 0, 4.72, -0.88); this.box(p, 0.5, 1.85, 0.3, Bk, 0, 4.72, -1.08);
      for (const y of [4.25, 4.6]) for (const s of [1, -1]) this.box(p, 0.7, 0.1, 0.12, Bk, s * 0.75, y, -1.06);
      for (const s of [1, -1]) {
        p = this.piece(torso, s > 0 ? 'sideL' : 'sideR', s > 0 ? 3.45 : 3.6, [s * 3, 0.4, 0.4, 0, 0, s * 0.8]);
        this.box(p, 0.42, 1.85, 1.85, Bl, s * 1.3, 4.68, 0); for (let i = 0; i < 3; i++) this.box(p, 0.06, 0.14, 1.4, Bk, s * 1.52, 4.3 + i * 0.35, 0);
        this.redLight(p, 0.06, 0.6, 0.12, s * 1.53, 5.2, 0.6);
      }
      p = this.piece(torso, 'abdomen', 3.75, [0, -1.2, 2.6, 0.7, 0, 0]);
      this.box(p, 2.05, 0.78, 1.7, Gm, 0, 4.05, 0.05); for (const x of [-0.6, 0, 0.6]) this.box(p, 0.5, 0.26, 0.16, Bk, x, 4.05, 0.95);
      // the chest shell stays LOW: Mr. X's coat, shoulders and head ride exposed above it (he is fused into the frame)
      for (const s of [1, -1]) {
        p = this.piece(torso, s > 0 ? 'chestL' : 'chestR', s > 0 ? 3.95 : 4.1, [s * 2.4, 0.8, 2.4, 0, s * 0.9, 0]);
        this.box(p, 0.9, 0.9, 0.42, W, s * 0.93, 4.55, 0.8); this.box(p, 0.92, 0.12, 0.44, Bl, s * 0.93, 5.04, 0.8); this.box(p, 0.5, 0.3, 0.3, B2, s * 1.1, 4.15, 0.86);
        this.box(p, 0.22, 0.75, 1.3, Gr, s * 1.12, 5.32, -0.05); // flank rails beside his ribs
      }
      p = this.piece(torso, 'core', 4.3, [0, 0.3, 2.4, 0, 0, 3.14]);
      this.box(p, 0.96, 0.96, 0.24, Bk, 0, 4.5, 1.0); this.box(p, 2.1, 0.14, 0.2, Bk, 0, 5.08, 0.62); // restraint bar across his chest
      this.parts.coreBall = this.sph(p, 0.27, M.RC, 0, 4.5, 1.08);
      this.parts.doors = [this.box(p, 0.44, 0.8, 0.1, Gr, 0.22, 4.5, 1.2), this.box(p, 0.44, 0.8, 0.1, Gr, -0.22, 4.5, 1.2)];
      p = this.piece(torso, 'collar', 7.65, [0, 2.2, 0, 0, 1.2, 0]); // tall cobra collar behind him + red feed cables plugged into his shoulders
      this.box(p, 1.9, 1.0, 0.42, W, 0, 5.8, -0.62); this.box(p, 1.5, 0.2, 0.46, Bl, 0, 6.35, -0.62); for (const s of [1, -1]) this.box(p, 0.35, 0.85, 0.85, W, s * 0.98, 5.65, -0.25);
      for (const s of [1, -1]) this.tube(p, [[s * 0.62, 6.05, -0.78], [s * 0.72, 6.1, -0.3], [s * 0.56, 5.62, 0.02]], 0.07, M.R);
      this.tube(p, [[0, 6.0, -0.8], [0, 5.9, -0.45], [0, 5.55, -0.3]], 0.09, Bk);
      // ---- hood around Mr. X's own head (face stays open), visor only closes at the defeat
      p = this.piece(head, 'hoodBack', 7.8, [0, 1.4, -1.6, -0.8, 0, 0]); this.box(p, 0.86, 0.78, 0.24, W, 0, 6.06, -0.4); this.box(p, 0.9, 0.3, 0.3, Bk, 0, 5.72, -0.36);
      p = this.piece(head, 'hoodSides', 7.9, [0, 1.6, 0, 0, 0, 0]); for (const s of [1, -1]) { this.box(p, 0.18, 0.62, 0.66, Bl, s * 0.4, 6.02, -0.06); this.box(p, 0.16, 0.25, 0.3, W, s * 0.39, 5.8, 0.22); }
      p = this.piece(head, 'crown', 8.0, [0, 1.8, 0, 0, 1.57, 0]); this.box(p, 0.86, 0.16, 0.86, W, 0, 6.42, -0.06); this.box(p, 0.14, 0.24, 0.72, Bk, 0, 6.56, -0.12); this.redLight(p, 0.1, 0.1, 0.24, 0, 6.56, 0.3); this.cyl(p, 0.03, 0.03, 0.5, St, -0.3, 6.72, -0.3);
      p = this.piece(head, 'visor', 99, [0, 0.55, 0, 0, 0, 0]); p.userData.piece.never = true;
      this.box(p, 0.64, 0.5, 0.12, Gr, 0, 6.0, 0.33); this.redLight(p, 0.46, 0.06, 0.04, 0, 6.06, 0.4);
      // ---- small left arm
      p = this.piece(padL, 'shoulderL', 4.6, [2.6, 2.2, 0, 0, 0, -1.2]); this.box(p, 1.0, 0.62, 1.18, W, 1.9, 5.48, 0); this.box(p, 0.92, 0.34, 1.05, Bl, 1.92, 5.1, 0); this.redLight(p, 0.08, 0.2, 0.5, 2.42, 5.48, 0);
      p = this.piece(shL, 'upperL', 4.8, [2.4, 0.3, 0.6, 0, 0, -1]); this.box(p, 0.6, 1.15, 0.6, Gr, 1.84, 4.62, 0.02); this.box(p, 0.24, 0.95, 0.66, W, 2.17, 4.62, 0.02); this.cyl(p, 0.33, 0.33, 0.7, Bk, 1.88, 4.0, 0.05, 0, 0, H);
      p = this.piece(elbL, 'foreL', 5.0, [2.4, -0.4, 0.8, 0.8, 0, 0]); this.box(p, 0.64, 1.05, 0.64, W, 1.92, 3.45, 0.08); this.box(p, 0.7, 0.18, 0.7, Bl, 1.92, 3.2, 0.08); this.redLight(p, 0.06, 0.5, 0.1, 2.25, 3.5, 0.08);
      p = this.piece(handL, 'handL', 5.15, [2, -1, 1, 0, 0, 0]); this.box(p, 0.56, 0.48, 0.56, Bk, 1.94, 2.68, 0.12); for (let i = 0; i < 3; i++) this.box(p, 0.14, 0.36, 0.16, Gr, 1.94 + (i - 1) * 0.17, 2.32, 0.28);
      // ---- the oversized right arm, layer by layer
      p = this.piece(padR, 'shoulderR', 5.35, [-3.2, 2.6, 0, 0, 0, 1.3]);
      this.box(p, 1.75, 0.85, 1.8, W, -2.5, 5.68, 0); this.box(p, 1.55, 0.5, 1.62, Bl, -2.55, 5.2, 0); this.box(p, 0.32, 0.32, 1.82, Bk, -3.05, 6.1, 0); this.box(p, 1.3, 0.2, 0.2, Bk, -2.5, 5.78, 0.94);
      this.box(p, 1.2, 0.35, 1.2, Gm, -2.45, 6.18, 0); this.redLight(p, 0.08, 0.1, 1.3, -3.4, 5.45, 0);
      p = this.piece(padR, 'pod', 7.5, [0, 2.8, -1, -1, 0, 0]);
      const tilt = this.parts.podTilt = this.sub(p, -2.2, 6.35, -0.6);
      this.box(tilt, 0.82, 0.58, 1.05, Gr, -2.2, 6.62, -0.15); this.box(tilt, 0.86, 0.12, 1.08, Bl, -2.2, 6.96, -0.15);
      for (const dx of [-0.18, 0.18]) for (const dy of [-0.13, 0.13]) this.cyl(tilt, 0.1, 0.1, 0.1, Bk, -2.2 + dx, 6.62 + dy, 0.39, H, 0, 0);
      this.parts.podMuzzle = this.sub(tilt, -2.2, 6.62, 0.55);
      p = this.piece(shR, 'upperRframe', 5.55, [-2.6, 1.2, 0.8, 0, 0, 1]); this.box(p, 1.0, 1.62, 1.0, Bk, -2.42, 4.52, 0.03);
      p = this.piece(shR, 'upperRplates', 5.75, [-2.4, 0.2, 1.8, 0, 1.2, 0]); this.box(p, 1.4, 1.35, 1.35, W, -2.45, 4.55, 0.03); this.box(p, 0.3, 1.3, 1.4, Bl, -3.2, 4.55, 0.03); this.redLight(p, 0.06, 0.9, 0.12, -3.37, 4.55, 0.5);
      p = this.piece(elbR, 'elbowR', 5.9, [-2.8, 0, 0.5, 0, 0, 2]); this.cyl(p, 0.64, 0.64, 1.45, Gr, -2.5, 3.75, 0.1, 0, 0, H, 14); this.box(p, 1.1, 0.8, 0.55, W, -2.5, 3.82, -0.5);
      p = this.piece(elbR, 'foreRframe', 6.05, [-2.2, -1.5, 1.4, 0.9, 0, 0]); this.box(p, 1.25, 1.9, 1.25, Bk, -2.55, 2.84, 0.15);
      p = this.piece(elbR, 'foreRA', 6.2, [-1.6, 0.4, 2.2, 0, 0.9, 0]); this.box(p, 1.85, 1.75, 1.7, W, -2.58, 2.85, 0.17); this.box(p, 1.35, 1.45, 0.2, Gm, -2.58, 2.85, 1.08);
      this.box(p, 1.9, 0.22, 1.75, Bl, -2.58, 2.1, 0.17);
      p = this.piece(elbR, 'foreRB', 6.35, [-3.2, 0, 0, 0, 0, 1.1]); this.box(p, 0.38, 1.65, 1.75, Bl, -3.68, 2.85, 0.17); this.box(p, 1.5, 0.12, 1.35, Bk, -2.58, 3.78, 0.17); this.redLight(p, 0.06, 1.2, 0.12, -3.9, 2.85, 0.7);
      for (let i = 0; i < 3; i++) this.box(p, 0.12, 0.55, 0.12, St, -3.0 + i * 0.42, 4.0, -0.42);
      p = this.piece(elbR, 'pistons', 6.45, [0, 0, 1.5, 0, 0, 0]); this.cyl(p, 0.1, 0.1, 1.6, St, -1.6, 2.95, 0.62); this.cyl(p, 0.1, 0.1, 1.6, St, -1.6, 2.95, -0.25);
      p = this.piece(wristR, 'fist', 6.6, [-0.6, -1.8, 2.2, 1.2, 0, 0]); this.box(p, 1.62, 1.05, 1.45, Gr, -2.58, 1.55, 0.32); this.box(p, 1.68, 0.5, 0.55, W, -2.58, 1.3, 0.95); this.cyl(p, 0.72, 0.72, 0.32, Bk, -2.58, 2.04, 0.22, 0, 0, 0, 14);
      this.redLight(p, 1.2, 0.08, 0.06, -2.58, 1.62, 1.06);
      for (let i = 0; i < 4; i++) {
        p = this.piece(this.bones['f' + i + 'a'], 'f' + i, 6.75 + i * 0.09, [0, -0.6, 0.8, 0.8, 0, 0], 0.4); this.box(p, 0.32, 0.56, 0.38, Bk, fx(i), 0.84, 0.8);
        p = this.piece(this.bones['f' + i + 'b'], 'f' + i + 't', 6.8 + i * 0.09, [0, -0.6, 0.8, 0.8, 0, 0], 0.4); this.box(p, 0.3, 0.44, 0.36, W, fx(i), 0.38, 0.8); this.box(p, 0.16, 0.2, 0.22, Bk, fx(i), 0.1, 0.88);
      }
      p = this.piece(thumb, 'thumb', 7.1, [0.6, -0.5, 0.8, 0, 0, 0], 0.4); this.box(p, 0.36, 0.66, 0.38, Gr, -1.72, 1.28, 0.62); this.box(p, 0.32, 0.32, 0.34, W, -1.7, 0.88, 0.66);
      // ---- back reactor module + opening flaps
      p = this.piece(back, 'back', 7.25, [0, 2.6, -3.2, -1, 0, 0]);
      this.box(p, 1.75, 1.75, 0.85, Gr, 0, 5.0, -1.48); this.box(p, 1.9, 0.25, 0.95, Bk, 0, 5.95, -1.48); this.cyl(p, 0.32, 0.32, 0.2, M.RC, 0, 4.95, -1.93, H, 0, 0);
      this.parts.thrusters = [];
      for (const s of [1, -1]) { this.cyl(p, 0.23, 0.3, 0.65, St, s * 0.55, 4.05, -1.62); this.parts.thrusters.push(this.cyl(p, 0.2, 0.2, 0.06, M.T, s * 0.55, 3.71, -1.62)); }
      p = this.piece(flapL, 'flapL', 7.4, [1.6, 1, -1, 0, 0, 0]); this.box(p, 0.72, 1.28, 0.14, W, 0.42, 5.1, -1.98);
      p = this.piece(flapR, 'flapR', 7.45, [-1.6, 1, -1, 0, 0, 0]); this.box(p, 0.72, 1.28, 0.14, W, -0.42, 5.1, -1.98);
      // ---- energy barrier (Armor Guard)
      const sm = mat(this, '#0a2a40', { emissive: '#4ac8ff', ei: 1.2, transparent: true, opacity: 0, additive: true, metal: 0, rough: 1 });
      sm.side = THREE.DoubleSide; const sh = this.parts.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), sm); sh.scale.set(3.0, 3.6, 2.6); sh.position.set(0, 3.5, 0.3); sh.visible = false; md.add(sh);
      // ---- Mr. X himself (Phase-1 GLB) on a mount inside the torso + glowing implant points
      const mount = this.parts.mount = new THREE.Group(); torso.add(mount);
      this._mountMrX(this.opts.mrx || 'MrX_Phase1');
      const imp = this.parts.implants = new THREE.Group(); mount.add(imp);
      const im = this.M.imp = mat(this, '#300', { emissive: '#ff2a1e', ei: 0, metal: 0, rough: 0.6 });
      for (const q of [[0, 1.76, 0.3], [0.53, 1.95, 0.15], [-0.53, 1.95, 0.15], [0.21, 1.06, 0.25], [-0.21, 1.06, 0.25], [0, 1.42, -0.3], [0, 2.08, 0.22]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), im); s.position.set(q[0], q[1], q[2]); imp.add(s); }
      for (const pc of this.pieces) pc.userData.piece.bone = pc.parent;
    }
    _mountMrX(name) {
      if (this.mrx) { this.mrx.dispose(); this.mrx = null; }
      this.mrxName = name; const p2 = /Phase2/.test(name);
      try {
        if (p2 && PRE_MRX2) { this.mrx = PRE_MRX2; PRE_MRX2 = null; if (this.mrx.root.parent) this.mrx.root.parent.remove(this.mrx.root); this.mrx.root.visible = true; this.mrx.root.position.set(0, 0, 0); } // [Đợt 2 – A2-6] made (and compiled) while the chapter loaded
        else this.mrx = new G.GlbRig(name, { name: 'Mr. X', scale: p2 ? 0.95 : 0.9, height: p2 ? 3.3 : 3.0, brighten: p2 ? 0.55 : 0.45 });
      }
      catch (e) { // preview without the embedded GLBs: a dark stand-in figure (never used in the game build)
        const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#2a2c30' }); const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.5), m); b.position.y = 1.5; g.add(b); const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.42), new THREE.MeshStandardMaterial({ color: '#8a8f94' })); h.position.y = 2.45; g.add(h);
        this.mrx = { root: g, model: g, bones: {}, update() { }, rot() { }, setNameVisible() { }, dispose() { g.traverse(o => o.geometry && o.geometry.dispose()); if (g.parent) g.parent.remove(g); }, mats: new Set([m]) };
      }
      this.mrx.setNameVisible && this.mrx.setNameVisible(false);
      this.mrxOffset = p2 ? -0.64 : 0; // keep the head at the same height inside the hood (P2 head bone is 0.64 m higher)
      this.parts.mount.add(this.mrx.root); this._placeMount();
    }
    _placeMount() { this.parts.mount.position.set(0, this.lift + this.mrxOffset - 3.6, 0); }

    // ---------------------------------------------------------------- rig contract
    face(yaw, instant) { this.targetYaw = yaw || 0; if (instant) this.yaw = this.targetYaw; }
    setAnim() { }
    setScaleMul() { } // T-A.L.O.S. never fakes size with a scale trick
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = !!v; }
    flash() { this.timers.flash = 0.16; }
    setPose(name, k) { if (name === 'stagger') { this.timers.stagger = Math.max(this.timers.stagger || 0, 0.15); this.durs.stagger = this.durs.stagger || 0.6; } }
    trigger(k, dur) { const d = dur == null ? 0.6 : dur; this.timers[k] = d; this.durs[k] = d; }
    stop(k) { this.timers[k] = 0; }
    _k(n) { const d = this.durs[n] || 1; return clamp(1 - (this.timers[n] || 0) / d, 0, 1); }
    on(n) { return (this.timers[n] || 0) > 0; }
    emit(type, data) { if (this.opts.onEvent) this.opts.onEvent(type, data, this); }
    wpos(obj, out) { return (obj || this.root).getWorldPosition(out || V3()); }
    fistPos() { return this.wpos(this.parts.fist ? this.bones.wristR : this.root).add(V3(0, -0.6, 0)); }
    corePos() { return this.wpos(this.parts.coreBall); }
    muzzlePos() { return this.wpos(this.parts.podMuzzle); }
    headPos() { return this.wpos(this.bones.head).add(V3(0, 0.3, 0)); }
    footPos(side) { return this.wpos(this.bones[side === 'L' ? 'footL' : 'footR']); }
    get stage() { const t = this.asmT; if (t == null) return null; for (const s of STAGES) if (t < s.t1) return s.id; return 'intro'; }

    // ---------------------------------------------------------------- assembly (deterministic in t → skippable & replayable)
    assemble(speed) { this.clearDebris(); if (/Phase2/.test(this.mrxName)) this._mountMrX('MrX_Phase1'); this.kneel = this.defeated = false; this.disT = null; this.asmSpeed = speed || 1; this.asmT = 0; this._locks = 0; this._pw = false; for (const p of this.pieces) { p.userData.piece.landed = false; p.userData.piece.gone = false; } this.setAssembly(0); this.emit('assembleStart'); }
    finishAssembly() { if (this.asmT == null) return; this.asmT = null; this.setAssembly(ASM_END); this.emit('assembled'); }
    setAssembly(t) {
      this._asmView = t;
      for (const p of this.pieces) {
        const d = p.userData.piece; if (d.gone) continue;
        if (d.never) { p.visible = false; continue; }
        const k = clamp((t - d.delay) / d.dur, 0, 1), e = ease(k), f = d.from, inv = 1 - e;
        p.visible = k > 0;
        // lock stage: every plate seats with a short downward clamp jolt
        const lk = t > 8.2 && t < 8.9 ? Math.sin((t - 8.2) / 0.7 * Math.PI * 4) * 0.03 * (1 - (t - 8.2) / 0.7) : 0;
        p.position.set(f[0] * inv, f[1] * inv + lk, f[2] * inv); p.rotation.set(f[3] * inv, f[4] * inv, f[5] * inv);
        if (t < ASM_END && this.asmT != null && k >= 1 && !d.landed) { d.landed = true; this.emit('clank', p); }
      }
      // the frame lifts Mr. X piece by piece as the legs build up under him (mechanical lift, no scaling)
      const L = t < 1.4 ? 0 : t < 2.0 ? 0.55 * ease((t - 1.4) / 0.6) : t < 2.5 ? lerp(0.55, 1.7, ease((t - 2.0) / 0.5)) : t < 3.0 ? lerp(1.7, 3.0, ease((t - 2.5) / 0.5)) : t < 3.45 ? lerp(3.0, LIFT, ease((t - 3.0) / 0.45)) : LIFT;
      this.lift = L; this._placeMount();
      const col = this.parts.column, ch = t < 1.4 ? 0 : t < 3.45 ? L : LIFT * (1 - ease((t - 3.45) / 0.8));
      col.visible = ch > 0.05 && t < 4.3; col.userData.m.scale.y = Math.max(0.01, ch); col.userData.m.position.y = ch / 2; col.userData.sad.position.y = ch;
      // Mr. X activation pose, implants, power-up glow
      this.mxPose.bow = t < 1.4 ? smooth(t / 0.8) : t < 8.9 ? 1 : 1 - smooth((t - 8.9) / 0.9);
      this.mxPose.open = t < 0.25 ? 0 : t < 1.0 ? smooth((t - 0.25) / 0.75) : t < 2.8 ? 1 : 1 - smooth((t - 2.8) / 0.5);
      this.M.imp.emissiveIntensity = t < 1.2 ? 3 * smooth(t / 1.2) * (0.75 + 0.25 * Math.sin(t * 22)) : t < 8.9 ? 2.6 : 0;
      this.parts.implants.visible = t < 8.9;
      this.glow = t < 8.9 ? 0.06 : t < 10.0 ? smooth((t - 8.9) / 1.1) * (t < 9.5 ? 0.6 + 0.4 * Math.sin(t * 40) : 1) : 1;
      this.coreBoost = t > 8.9 && t < 10.3 ? Math.sin((t - 8.9) / 1.4 * Math.PI) * 2.5 : 0;
      this.asmArm = t > 9.3 && t < 10.3 ? Math.sin((t - 9.3) / 1.0 * Math.PI) : 0;
      this.asmCurl = t > 9.0 && t < 9.9 ? Math.sin((t - 9.0) * 10) : null;
      this.mxPose.laugh = t > 10.3 && t < 11.9 ? 1 : 0;
      if (this.asmT != null) {
        if (t > 8.2 && t < 8.9) { const n = Math.floor((t - 8.2) / 0.7 * 8); while (this._locks <= n && this._locks < 8) { this.emit('lock', this._lockPiece(this._locks)); this._locks++; } }
        if (t > 8.9 && !this._pw) { this._pw = true; this.emit('power'); }
        if (t > 10.3 && !this._laughed) { this._laughed = true; this.emit('laugh'); }
        if (t < 10.3) this._laughed = false;
      }
    }
    _lockPiece(i) { const k = ['pelvis', 'chestL', 'chestR', 'core', 'shoulderR', 'fist', 'back', 'crown'][i]; return this.parts[k]; }

    // ---------------------------------------------------------------- disassembly (defeat) → weakened Phase 2
    disassemble(o) {
      o = o || {}; if (this.asmT != null) this.finishAssembly();
      this.disT = 0; this.disOpts = o; this.defeated = true; this._dis = {}; this.emit('disassembleStart');
    }
    _applyDis(t, dt) {
      const D = this._dis, at = (k, time, fn) => { if (t >= time && !D[k]) { D[k] = true; fn(); } };
      const v = this.parts.visor;
      at('visor', 0, () => { v.visible = true; v.userData.piece.gone = true; this.emit('malfunction'); });
      if (t < 0.45) v.position.y = 0.55 * (1 - ease(t / 0.45));
      else v.position.y = 0;
      this.glow = t < 3.3 ? (Math.random() < 0.35 ? 0.15 : 0.7) * (1 - t / 3.3) + 0.05 : 0;
      at('swap', 0.6, () => { if (this.disOpts.toPhase2 !== false) { this._mountMrX('MrX_Phase2'); this.emit('swap'); } });
      const drop = (keys, kick) => { for (const k of keys) { const p = this.parts[k]; if (p && p.visible) this._toDebris(p, kick); } };
      at('shoulders', 0.9, () => { drop(['shoulderL', 'shoulderR', 'pod'], 4); this.emit('pop', 'shoulders'); });
      at('back', 1.5, () => { drop(['back', 'flapL', 'flapR'], 3); this.emit('pop', 'back'); });
      at('armPlates', 2.6, () => { drop(['upperRplates', 'foreRA', 'foreRB', 'pistons'], 3); this.emit('pop', 'arm'); });
      at('hand', 2.95, () => { drop(['fist', 'f0', 'f1', 'f2', 'f3', 'f0t', 'f1t', 'f2t', 'f3t', 'thumb'], 2); });
      at('torso', 3.3, () => { drop(['chestL', 'chestR', 'core', 'sideL', 'sideR', 'collar'], 3.5); this.emit('pop', 'torso'); });
      at('torso2', 3.6, () => drop(['abdomen', 'backPlate'], 2.5));
      at('head', 3.9, () => { drop(['crown', 'hoodBack', 'hoodSides', 'visor'], 2.5); this.emit('pop', 'head'); });
      at('arms', 4.4, () => drop(['upperL', 'foreL', 'handL', 'upperRframe', 'elbowR', 'foreRframe'], 2));
      at('legs', 4.8, () => { drop(['thighL', 'thighR', 'shinL', 'shinR', 'pelvis'], 2.5); this.emit('pop', 'legs'); this._fallFrom = this.wpos(this.parts.mount).y; this._fallT = 0; this.root.attach(this.parts.mount); });
      at('feet', 5.2, () => drop(['footL', 'footR'], 1.2));
      if (D.legs) { // Mr. X drops out of the empty frame and kneels, weakened
        const m = this.parts.mount, gy = this.root.position.y; this._fallT += dt;
        const k = clamp(this._fallT / 0.55, 0, 1), wy = lerp(this._fallFrom, gy, k * k);
        m.position.y = wy - gy; m.position.x *= 0.9; m.position.z *= 0.9; m.rotation.x *= 0.85; m.rotation.z *= 0.85;
        if (k >= 1 && !D.landed) { D.landed = true; this.mrx.kneel = true; this.emit('mrxLanded'); }
      }
      if (t >= DIS_END && !D.done) { D.done = true; this.disT = null; this.emit('disassembled'); }
    }
    _toDebris(p, kick) {
      const sc = this.root.parent; if (!sc) { p.visible = false; return; }
      p.userData.piece.gone = true; sc.attach(p);
      const c = this.wpos(this.root), w = p.getWorldPosition(V3()), out = w.clone().sub(c).setY(0); if (out.lengthSq() < 0.01) out.set(Math.random() - 0.5, 0, Math.random() - 0.5); out.normalize();
      this.debris.push({ o: p, v: out.multiplyScalar(kick * (0.6 + Math.random() * 0.6)).add(V3(0, 2 + Math.random() * 3, 0)), w: V3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6), rest: false });
    }
    _updDebris(dt) {
      const gyF = this.opts.groundY, base = this.root.position.y;
      for (const d of this.debris) {
        if (d.rest) continue; const o = d.o; d.v.y -= 20 * dt; o.position.addScaledVector(d.v, dt);
        o.rotation.x += d.w.x * dt; o.rotation.y += d.w.y * dt; o.rotation.z += d.w.z * dt;
        const g = (gyF ? gyF(o.position.x, o.position.z, o.position.y + 1) : base) + 0.18;
        if (o.position.y < g) { o.position.y = g; if (Math.abs(d.v.y) > 2) { d.v.y *= -0.3; d.v.x *= 0.55; d.v.z *= 0.55; d.w.multiplyScalar(0.5); if (!d.bounced) { d.bounced = true; this.emit('debrisHit', o.position.clone()); } } else { d.rest = true; } }
      }
    }
    clearDebris() { // fallen plates go back onto their bones (replay, retry, dispose)
      for (const d of this.debris) { const b = d.o.userData.piece.bone; b.add(d.o); d.o.position.set(0, 0, 0); d.o.rotation.set(0, 0, 0); }
      this.debris = []; const m = this.parts.mount;
      if (m && m.parent !== this.bones.torso) { this.bones.torso.add(m); m.rotation.set(0, 0, 0); m.position.x = m.position.z = 0; this._placeMount(); }
      if (this.mrx) this.mrx.kneel = false;
    }

    // ---------------------------------------------------------------- per-frame pose (procedural, heavy)
    _pose(dt) {
      const T = this.timers, on = n => (T[n] || 0) > 0, k = n => this._k(n), b = this.bones, t = this.t;
      const P = { hipsY: 0, tX: 0.04, tY: 0, tZ: 0, legL: 0, legR: 0, kneeL: 0.08, kneeR: 0.08, shLx: 0.05, shLz: -0.12, elbL: -0.25, shRx: -0.12, shRz: 0.08, elbR: -0.18, wrR: 0, curl: 0.85, thumb: 0.25, headX: 0, flaps: 0, doors: 0, pod: 0, shield: 0, thrust: 0 };
      // walk: slow heavy gait, torso leads the turn, footfalls emit 'step'
      const sp = this.speed, w = clamp(sp / 2.4, 0, 1.5);
      if (w > 0.04 && this.asmT == null && !this.defeated) {
        this.ph += dt * (1.6 + sp * 0.9); const s = Math.sin(this.ph);
        P.legL = s * 0.4 * Math.min(1, w); P.legR = -P.legL; P.kneeL = 0.1 + Math.max(0, s) * 0.8 * Math.min(1, w); P.kneeR = 0.1 + Math.max(0, -s) * 0.8 * Math.min(1, w);
        P.hipsY = -Math.abs(Math.cos(this.ph)) * 0.14 * Math.min(1, w); P.tZ = s * 0.05 * w; P.tX = 0.1 * Math.min(1, w);
        P.shRx += -s * 0.22 * w; P.shLx += s * 0.3 * w; P.curl = 1.1;
        if (Math.sign(s) !== Math.sign(this.prevS) && this.prevS !== 0) this.emit('step', s > 0 ? 'R' : 'L');
        this.prevS = s;
      } else { this.prevS = 0; P.tX += Math.sin(t * 1.3) * 0.02; P.shRx += Math.sin(t * 1.3 + 1) * 0.035; P.curl = 0.8 + 0.12 * Math.sin(t * 0.7); }
      P.tY = clamp(angD(this.yaw, this.lookYaw != null ? this.lookYaw : this.targetYaw), -0.7, 0.7) * 0.8; // the torso leads every turn
      // skills
      if (on('smashUp')) Object.assign(P, { shRx: -2.75, shRz: 0.25, elbR: -0.55, tX: -0.18, curl: 1.35, hipsY: 0.04 });
      if (on('smash')) { const e = ease(Math.min(1, k('smash') * 2.4)); Object.assign(P, { shRx: lerp(-2.75, 0.2, e), shRz: 0.2, elbR: lerp(-0.55, -0.05, e), tX: lerp(-0.18, 0.45, e), hipsY: -0.32 * e, curl: 1.35, shLx: -0.4, kneeL: 0.4 * e, kneeR: 0.4 * e }); }
      if (on('sweepPrep')) Object.assign(P, { tY: 0.75, shRx: -1.3, shRz: 0.95, elbR: -0.35, curl: 0.5, hipsY: -0.1 });
      if (on('sweep')) { const e = ease(Math.min(1, k('sweep') * 1.6)); Object.assign(P, { tY: lerp(0.75, -0.95, e), shRx: -1.45, shRz: lerp(0.95, 0.25, e), elbR: -0.2, curl: 0.5, hipsY: -0.12 }); }
      if (on('stompPrep')) Object.assign(P, { legR: -1.05, kneeR: 1.25, hipsY: 0.12, shRz: 0.45, shLz: -0.55, tX: -0.12 });
      if (on('stomp')) { const e = ease(Math.min(1, k('stomp') * 3)); Object.assign(P, { legR: lerp(-1.05, 0.05, e), kneeR: lerp(1.25, 0.15, e), hipsY: -0.3 * e, tX: 0.25 * e }); }
      if (on('guard')) Object.assign(P, { shRx: -1.35, shRz: -0.85, elbR: -1.15, shLx: -1.1, shLz: 0.45, elbL: -1.25, tX: 0.22, hipsY: -0.2, kneeL: 0.45, kneeR: 0.45, legL: -0.25, legR: -0.25, shield: 1, curl: 1.35 });
      if (on('burstPrep')) Object.assign(P, { shRz: 0.95, shLz: -1.0, shRx: -0.5, shLx: -0.5, tX: -0.3, headX: -0.25, doors: 1, flaps: 1, curl: -0.6 });
      if (on('burst')) Object.assign(P, { tX: 0.25, shRx: -1.3, shLx: -1.3, shRz: 0.5, shLz: -0.5, doors: 1, flaps: 1, curl: -0.8 });
      if (on('chargePrep') || on('charge')) Object.assign(P, { tX: 0.45, shRx: -1.55, shRz: 0.1, elbR: -0.15, curl: 1.35, kneeL: on('charge') ? P.kneeL + 0.3 : 0.55, kneeR: on('charge') ? P.kneeR + 0.3 : 0.55, hipsY: -0.28, flaps: 0.5, thrust: 1 });
      if (on('deploy')) Object.assign(P, { flaps: 1, doors: 1, pod: 1, tX: -0.12, shRx: -0.3 });
      if (on('missile')) { P.pod = 1; P.tX -= 0.1 * (1 - k('missile')); }
      if (on('pushPrep')) Object.assign(P, { shRx: -1.2, elbR: -1.35, curl: -1.3, tY: 0.3 });
      if (on('push')) { const e = ease(Math.min(1, k('push') * 2.5)); Object.assign(P, { shRx: -1.55, elbR: lerp(-1.35, -0.05, e), tY: lerp(0.3, -0.2, e), tX: 0.3, curl: -1.4 }); }
      if (on('recover')) { const j = Math.sin(t * 31) * 0.04; Object.assign(P, { tX: 0.32 + j, shRx: 0.25, shRz: 0.18, elbR: -0.05, curl: 0.3, headX: 0.25, hipsY: -0.18, kneeL: 0.35, kneeR: 0.35 }); }
      if (on('roar')) Object.assign(P, { shRz: 0.9, shLz: -0.9, headX: -0.4, tX: -0.2 });
      if (on('hit')) P.tX -= 0.14 * Math.sin(k('hit') * Math.PI);
      if (on('stagger')) { P.tX = -0.28 + Math.sin(t * 16) * 0.06; P.shRz = 0.4; P.shLz = -0.4; }
      if (this.asmArm) { P.shRx = -1.4 * this.asmArm; P.elbR = -0.95 * this.asmArm; }
      if (this.asmCurl != null) P.curl = 0.6 + this.asmCurl * 0.8;
      const mal = on('interrupted');
      if (mal) Object.assign(P, { tX: 0.38, shRx: 0.35, shRz: 0.2, elbR: -0.05, curl: 0.05, kneeL: 0.55, kneeR: 0.55, hipsY: -0.34, headX: 0.4, flaps: 0.4, doors: 0.5 });
      if (this.kneel || this.defeated) Object.assign(P, { legL: -0.85, legR: -0.85, kneeL: 1.7, kneeR: 1.7, hipsY: -0.86, tX: 0.42, shRx: 0.55, shRz: 0.25, elbR: -0.1, curl: 0.15, shLx: 0.2, headX: 0.3, tY: 0 });
      if (this.asmT != null) { P.tY = 0; }
      // smoothing (heavier = slower), electrical jitter while jammed
      const C = this.cur, sm = Math.min(1, dt * (on('smash') || on('sweep') || on('push') || on('stomp') ? 14 : 7));
      for (const key in P) { if (C[key] == null) C[key] = P[key]; C[key] += (P[key] - C[key]) * sm; }
      const J = mal || (this.disT != null && this.disT < 3.3) ? () => (Math.random() - 0.5) * 0.14 : () => 0;
      b.hips.position.y = b.hips.userData.rest.y + C.hipsY;
      b.torso.rotation.set(C.tX + J(), C.tY, C.tZ + J());
      b.legL.rotation.x = C.legL; b.legR.rotation.x = C.legR; b.kneeL.rotation.x = C.kneeL; b.kneeR.rotation.x = C.kneeR;
      b.footL.rotation.x = -(C.legL + C.kneeL) * 0.85; b.footR.rotation.x = -(C.legR + C.kneeR) * 0.85;
      b.shL.rotation.set(C.shLx + J(), 0, C.shLz); b.elbL.rotation.x = C.elbL; b.padL.rotation.set(C.shLx * 0.25, 0, Math.min(0, C.shLz) * 0.3);
      b.shR.rotation.set(C.shRx + J(), 0, C.shRz); b.elbR.rotation.x = C.elbR + J(); b.wristR.rotation.x = C.wrR; b.padR.rotation.set(C.shRx * 0.22, 0, Math.max(0, C.shRz) * 0.3);
      for (let i = 0; i < 4; i++) { const c = C.curl + Math.sin(t * 2 + i) * 0.02 + J(); b['f' + i + 'a'].rotation.x = c * 0.9; b['f' + i + 'b'].rotation.x = c * 0.8; }
      b.thumb.rotation.set(C.curl * 0.5, 0, -C.thumb - Math.max(0, C.curl) * 0.4);
      b.head.rotation.x = C.headX * 0.6 + this.mxPose.bow * 0.45;
      b.flapL.rotation.set(C.flaps * 1.1, 0, C.flaps * 0.35); b.flapR.rotation.set(C.flaps * 1.1, 0, -C.flaps * 0.35);
      const [dl, dr] = this.parts.doors; dl.position.x = 0.22 + C.doors * 0.36; dr.position.x = -0.22 - C.doors * 0.36;
      this.parts.podTilt.rotation.x = -C.pod * 0.55;
      const shm = this.parts.shield.material; shm.opacity = C.shield * (0.22 + 0.08 * Math.sin(t * 9)); this.parts.shield.visible = C.shield > 0.02; this.parts.shield.rotation.y = t * 0.6;
      this.M.T.emissiveIntensity = C.thrust * (2 + Math.random());
      this._mal = mal;
    }
    update(dt, speed) {
      this.t += dt;
      for (const k in this.timers) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      this.speed += ((speed || 0) - this.speed) * Math.min(1, dt * 3.5); // inertia: starts and stops late
      const dy = angD(this.yaw, this.targetYaw), mx = this.turnRate * dt; this.yaw += clamp(dy, -mx, mx);
      this.model.rotation.y = this.yaw; this.model.position.y = this.hover;
      if (this.asmT != null) { this.asmT += dt * this.asmSpeed; if (this.asmT >= ASM_END) this.finishAssembly(); else this.setAssembly(this.asmT); }
      if (this.disT != null) { this.disT += dt; this._applyDis(this.disT, dt); }
      this._pose(dt);
      this._updDebris(dt);
      // Mr. X inside: his own GLB idle + overlays (bowed head, arms opened by the activation, laugh)
      const X = this.mrx; X.update(dt, 0);
      if (X.rot) {
        const p = this.mxPose; X.rot('Head', 0.55 * p.bow + (p.laugh ? -0.35 + Math.sin(this.t * 17) * 0.1 : 0), 0, 0, 1); X.rot('Neck', 0.25 * p.bow, 0, 0, 1);
        X.rot('Shoulder_L', 0, 0, 1.15 * p.open, 1); X.rot('Shoulder_R', 0, 0, -1.15 * p.open, 1); X.rot('Chest', p.laugh ? Math.sin(this.t * 17) * 0.05 : 0, 0, 0, 1);
        if (this.disT == null && !this.mrx.kneel && this.lift > 1) { X.rot('Shoulder_L', 0.1, 0, -0.12, 1); X.rot('Shoulder_R', 0.1, 0, 0.12, 1); } // arms tucked inside the torso shell
      }
      // red energy points + core
      const fl = this._mal ? (Math.random() < 0.4 ? 0.1 : 1) : 1;
      this.M.R.emissiveIntensity = 1.7 * this.glow * fl; this.M.RC.emissiveIntensity = (2.2 + (this.coreBoost || 0) + (this.exposed ? 2 + Math.sin(this.t * 12) : 0)) * Math.max(0.05, this.glow) * fl;
      if (this.parts.coreBall) this.parts.coreBall.scale.setScalar(1 + (this.exposed ? 0.18 * Math.sin(this.t * 12) : 0) + (this.coreBoost || 0) * 0.12);
      const f = this.timers.flash > 0;
      if (f !== this._fl) { this._fl = f; for (const m of this.mats) if (m !== this.M.R && m !== this.M.RC && m !== this.M.T && m !== this.M.imp && m.emissive) { if (f) { m.emissive.set('#ff4030'); m.emissiveIntensity = 0.6; } else { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; } } }
      if (this.nameTag) this.nameTag.position.y = 7.2 + this.hover;
    }
    dispose() {
      this.clearDebris(); if (this.mrx) this.mrx.dispose();
      this.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      for (const m of this.mats) m.dispose();
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }

  // ================================================================== skill table (timings shared by AI and preview)
  // prep = telegraph / wind-up (readable), exec = active frames, rec = mechanical recovery (punish window)
  const TALOS_MOVES = {
    smash: { name: 'Heavy Arm Smash', vi: 'Đập tay nặng', prep: 1.05, exec: 0.45, rec: 1.25, cd: 5.5, range: [0, 4.6], dmg: 13, r: 3.4 },
    sweep: { name: 'Arm Sweep', vi: 'Quét tay', prep: 0.85, exec: 0.5, rec: 1.0, cd: 6.5, range: [0, 5.6], dmg: 9, r: 5.8 },
    stomp: { name: 'Stomp Shockwave', vi: 'Dậm chân sóng chấn', prep: 0.8, exec: 0.35, rec: 1.0, cd: 8, range: [0, 8], dmg: 7, r: 12 },
    guard: { name: 'Armor Guard', vi: 'Giáp phòng ngự', prep: 0.3, exec: 3.4, rec: 0.6, cd: 15, mul: 0.3 },
    burst: { name: 'Energy Burst', vi: 'Bùng nổ năng lượng', prep: 1.7, exec: 0.4, rec: 1.6, cd: 14, range: [0, 9], dmg: 11, r: 7.5 },
    charge: { name: 'Mechanical Charge', vi: 'Húc cơ khí', prep: 0.95, exec: 1.1, rec: 1.1, cd: 10, range: [6, 18], dmg: 10, speed: 12 },
    deploy: { name: 'Module Deployment', vi: 'Triển khai module', prep: 0.9, exec: 1.6, rec: 2.4, cd: 16, range: [4, 22], dmg: 7, r: 2.3, missiles: 6 },
    push: { name: 'Grab / Push', vi: 'Tóm & đẩy', prep: 0.55, exec: 0.35, rec: 0.8, cd: 7, range: [0, 3.4], dmg: 6 }
  };

  G.TalosRig = TalosRig; G.TalosFX = TalosFX; G.TALOS_MOVES = TALOS_MOVES; G.TALOS_STAGES = STAGES; G.TALOS_ASM_END = ASM_END; G.TALOS_DIS_END = DIS_END;
  G.createTalos = opts => new TalosRig(opts);

  // ================================================================== PART 2 — game integration (needs the combat engine)
  if (!G.FightEntity || !G.CombatManager) return;
  const C = G.Combat, MV = TALOS_MOVES;
  G.SPEAKERS = G.SPEAKERS || {};
  for (const [k, v] of Object.entries({ mrx: { name: 'Mr. X', color: '#3a3f44' }, dat: { name: 'Đạt', color: '#c07a2a' }, son: { name: 'Sơn', color: '#8e37bd' }, army: { name: 'Chỉ huy quân đội', color: '#3a4a5a' } })) if (!G.SPEAKERS[k]) G.SPEAKERS[k] = v;
  const strike = (o, range, cone, dmg, knock, extra) => { // cone hit in front of o
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), id = C.newId(); let n = 0;
    for (const h of o.fight.targetsFor(o)) {
      if (!h.alive || h.downed || h.passive) continue;
      const dx = h.pos.x - o.pos.x, dz = h.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d - (h.radius || 0.4) > range || (dx * fx + dz * fz) / (d || 1) < cone) continue;
      if (Math.abs(h.pos.y - o.pos.y) > o.height) continue;
      C.damage(h, Object.assign({ id, amount: dmg, source: o, from: o.pos.clone(), knock, poise: 30, kind: 'punch' }, extra || {})); n++;
    }
    return n;
  };
  const radial = (o, center, r, dmg, knock, extra) => { const id = C.newId(); let n = 0; for (const h of o.fight.targetsFor(o)) { if (!h.alive || h.downed || h.passive) continue; if (Math.hypot(h.pos.x - center.x, h.pos.z - center.z) < r + (h.radius || 0.4) && Math.abs(h.pos.y - center.y) < 4) { C.damage(h, Object.assign({ id, amount: dmg, source: o, from: center.clone(), knock, poise: 30, unblockable: true, kind: 'aoe' }, extra || {})); n++; } } return n; };
  const SKILL_TIMERS = ['smashUp', 'smash', 'sweepPrep', 'sweep', 'stompPrep', 'stomp', 'guard', 'burstPrep', 'burst', 'chargePrep', 'charge', 'deploy', 'missile', 'pushPrep', 'push', 'recover', 'interrupted', 'stagger'];

  // ================================================================== T-A.L.O.S. boss AI
  // states: detect → approach → prepare (telegraph) → execute → recover · defend (Armor Guard) · interrupted (jammer)
  //         · defeated (→ disassembly, scripted by the encounter; there is NO second fight afterwards)
  class TalosBoss extends G.FightEntity {
    constructor(enc, pos, rig) {
      super(enc, { id: 'talos', name: 'MR. X – T-A.L.O.S.', team: 'enemy', kind: 'boss', rig, hp: enc.opts.hp || 900, radius: 1.9, height: 6.6, speed: 2.2, pos, heavy: true, external: true, stats: { armor: 22, poise: 999, kbRes: 0.95 } });
      this.enc = enc; this.staggerImmune = true; this.ai = 'detect'; this.aiT = 1.3; this.st = 'detect'; this.move = null; this.mv = {}; this.pending = []; this.hits = []; this.exposedT = 0;
      this.cd = { smash: 1.5, sweep: 3, stomp: 4, guard: 6, burst: 8, charge: 5, deploy: 9, push: 2 };
      this.initBoss([{ name: 'Giáp T-A.L.O.S.', at: 1 }, { name: 'QUÁ TẢI', at: 0.25, speedMul: 1.12, dmgMul: 1.2, enter: () => enc.lowHpWarning() }]);
    }
    onDamaged(res) { super.onDamaged(res); if (res.dmg > 0) this.hits.push([this.t, res.dmg]); }
    onZero() { this.hp = 0; this.passive = true; this.ai = 'defeated'; this.st = 'defeated'; this.pending = []; this.fight.hudDirty = true; this.enc.onTalosDefeated(); }
    setAI(ai, t, trig) { this.ai = ai; this.aiT = t; this.st = ai; if (trig) this.rig.trigger(trig, t); }
    later(t, fn) { this.pending.push({ t, fn }); }
    faceYaw(want, dt, rate) { this.yaw += clamp(angD(this.yaw, want), -rate * dt, rate * dt); this.rig.lookYaw = want; return Math.cos(angD(this.yaw, want)); }
    faceSlow(x, z, dt, rate) { return this.faceYaw(Math.atan2(x - this.pos.x, z - this.pos.z), dt, rate); }
    moveToward(tx, tz, sp, dt, keep) { // heavy: turns slowly, walks slower while not facing the goal
      const y0 = this.yaw, want = Math.atan2(tx - this.pos.x, tz - this.pos.z), k = Math.max(0.25, Math.cos(angD(y0, want)));
      const r = super.moveToward(tx, tz, sp * k, dt, keep); this.yaw = y0; this.faceYaw(want, dt, 1.6); return r;
    }
    stopSkills() { for (const k of SKILL_TIMERS) this.rig.stop(k); this.pending = []; this.move = null; }
    interrupt(dur) {
      if (this.passive || this.ai === 'defeated') return false;
      this.stopSkills(); this.setAI('interrupted', dur, 'interrupted'); this.st = 'stunned'; this.moveSpeed = 0; return true;
    }
    update(dt) {
      const R = this.rig, f = this.fight; this.physics(dt); this.t += dt;
      for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; if ((p.t -= dt) <= 0) { this.pending.splice(i, 1); if (this.ai !== 'interrupted' && !this.passive && !f.paused) p.fn(); } }
      this.exposedT = Math.max(0, this.exposedT - dt); R.exposed = this.exposedT > 0 || this.ai === 'interrupted';
      this.armorMul = this.ai === 'interrupted' ? 1.8 : this.ai === 'defend' ? MV.guard.mul : this.exposedT > 0 ? 1.6 : this.ai === 'recover' ? 1.35 : 1;
      if (!this.alive || this.passive || f.paused || this.scripted) { this.moveSpeed = 0; this.sync(dt); return; }
      this.updatePhase();
      if (this.ai === 'interrupted') {
        this.moveSpeed = 0;
        if (Math.random() < dt * 7) { const b = ['shR', 'elbR', 'torso', 'kneeL', 'kneeR', 'back', 'head'][Math.floor(Math.random() * 7)]; this.enc.fxs.sparks(R.wpos(R.bones[b]), 6, '#7ff6ff', 4, 0.4); }
        if ((this.aiT -= dt) <= 0) { this.setAI('recover', 1.4, 'recover'); this.game.audio.play('reload'); }
        this.sync(dt); return;
      }
      this.retarget -= dt;
      if (!this.target || !this.target.alive || this.target.downed || this.target.passive || this.retarget <= 0) { this.retarget = 3.5; this.target = G.pickTarget(this, f, this.preferFn || (h => h.isPlayer)); }
      const t = this.target; if (!t) { this.moveSpeed = 0; this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - (t.radius || 0.4);
      this.hits = this.hits.filter(h => this.t - h[0] < 2.5);
      switch (this.ai) {
        case 'detect': this.moveSpeed = 0; this.faceSlow(t.pos.x, t.pos.z, dt, 1.4); if ((this.aiT -= dt) <= 0) this.setAI('approach', 0); break;
        case 'prepare': this.moveSpeed = 0; this.prepare(dt, t); break;
        case 'execute': this.execute(dt, t); break;
        case 'defend': this.moveSpeed = 0; this.faceSlow(t.pos.x, t.pos.z, dt, 0.8); if ((this.aiT -= dt) <= 0) { R.stop('guard'); this.setAI('recover', MV.guard.rec); } break;
        case 'recover': this.moveSpeed = 0; if ((this.aiT -= dt) <= 0) { this.setAI('approach', 0); this.gcd = 0.6 + Math.random() * 0.6; } break;
        default: {
          const recent = this.hits.reduce((a, h) => a + h[1], 0);
          this.gcd = (this.gcd || 0) - dt; // short breather between skills: walking only
          const id = recent > 24 && this.cd.guard <= 0 ? 'guard' : this.gcd > 0 ? null : this.pick(t, d);
          if (id) this.begin(id, t); else this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 3.0);
        }
      }
      G.separateFighters(this, f, dt); this.sync(dt);
    }
    // weighted choice among the skills that are off cooldown and make sense at this distance
    pick(t, d) {
      const c = this.cd, heroes = this.fight.heroes().filter(h => h.alive && !h.downed && !h.passive);
      const near = heroes.filter(h => Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < 6.2).length;
      const facing = Math.cos(angD(this.yaw, Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z))), low = this.hp / this.max < 0.6;
      const opts = [], add = (id, w) => { if (c[id] <= 0 && w > 0 && (!C.bossRhythmOn || C.inMoveRange(MV[id], d))) opts.push([id, w]); };
      if (C.bossRhythmOn) {
        if (facing > .5) add('push', 2); add('sweep', near >= 2 ? 4 : 2); if (facing > .3) add('smash',3);
        add('stomp', near >= 2 ? 2.5 : 1.2); if (near >= 2 || low) add('burst',2); add('deploy',2.5);
        if (facing > .5 && this.clearPath(t)) add('charge',3); if (d < 5 && (low || near >= 2)) add('guard',.5);
      } else {
      if (d < 3.0 && facing > 0.5) add('push', 2);
      if (d < 5.2) add('sweep', near >= 2 ? 4 : 2);
      if (d < 4.3 && facing > 0.3) add('smash', 3);
      if (d < 7) add('stomp', near >= 2 ? 2.5 : 1.2);
      if (d < 8.5 && (near >= 2 || low)) add('burst', 2);
      add('deploy', d > 4.5 ? 2.5 : 0.8);
      if (d > 6.5 && d < 17 && facing > 0.5 && this.clearPath(t)) add('charge', 3);
      if (d < 5 && (low || near >= 2)) add('guard', 0.5);
      }
      if (!opts.length) return null;
      let r = Math.random() * opts.reduce((a, o) => a + o[1], 0); for (const o of opts) if ((r -= o[1]) <= 0) return o[0];
      return opts[0][0];
    }
    clearPath(t) { const W = this.game.world, dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z, L = Math.hypot(dx, dz) || 1; return !W.raycast(this.pos.x, this.pos.y + 1.4, this.pos.z, dx / L, 0, dz / L, L, b => W.solidLUT[b]); }
    ground(x, z) { return this.game.world.groundY(x, z, this.pos.y + 3); }
    begin(id, t) {
      const m = MV[id], g = this.game, f = this.fight, R = this.rig, E = this.enc;
      this.move = id; this.cd[id] = m.cd; this.mv = {}; this.setAI('prepare', m.prep); this.st = 'windup'; E.moveLabel(m);
      const aim = () => Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      switch (id) {
        case 'smash': { const y = this.mv.yaw = aim(), p = V3(this.pos.x + Math.sin(y) * 3.6, 0, this.pos.z + Math.cos(y) * 3.6); p.y = this.ground(p.x, p.z); this.mv.pt = p; f.telegraphRing(p.clone(), m.r, m.prep + 0.17, '#ff6a2a'); R.trigger('smashUp', m.prep); g.audio.play('reload'); break; }
        case 'sweep': f.telegraphRing(this.pos.clone(), m.r, m.prep + 0.12, '#ffa040'); R.trigger('sweepPrep', m.prep); g.audio.play('reload'); break;
        case 'stomp': f.telegraphRing(this.pos.clone(), 4.2, m.prep, '#ffd080'); R.trigger('stompPrep', m.prep); if (!E.told.stomp) { E.told.stomp = 1; g.ui.hint('Sóng chấn lan ra từ chân — NHẢY (Space) qua vòng sáng để né!'); } break;
        case 'guard': R.trigger('guard', m.prep + m.exec); break;
        case 'burst': f.telegraphRing(this.pos.clone(), m.r, m.prep, '#ff2a1e'); R.trigger('burstPrep', m.prep); g.audio.play('magic'); if (!E.told.burst) { E.told.burst = 1; g.ui.hint('Lõi năng lượng quá tải — chạy ra khỏi vòng đỏ!'); } break;
        case 'charge': { const y = this.mv.yaw = aim(); E.fxs.lane(this.pos.clone(), y, 17, 3.8, '#ff4a2a', m.prep + 0.25); R.trigger('chargePrep', m.prep); g.audio.play('reload'); break; }
        case 'deploy': R.trigger('deploy', m.prep + m.exec + 1.2); g.audio.play('door'); break;
        case 'push': { const y = this.mv.yaw = aim(), p = V3(this.pos.x + Math.sin(y) * 2.4, 0, this.pos.z + Math.cos(y) * 2.4); p.y = this.ground(p.x, p.z); f.telegraphRing(p, 1.9, m.prep, '#ffb040'); R.trigger('pushPrep', m.prep); break; }
      }
    }
    prepare(dt, t) {
      this.aiT -= dt;
      if (this.mv.yaw != null) this.faceYaw(this.mv.yaw, dt, 2.8); else this.faceSlow(t.pos.x, t.pos.z, dt, 1.2);
      if (this.move === 'burst' && Math.random() < dt * 12) this.enc.fxs.sparks(this.rig.corePos(), 2, '#ff5a3a', 3, 0.4);
      if (this.move === 'charge' && Math.random() < dt * 8) this.enc.fxs.smoke(this.rig.wpos(this.rig.bones.back).add(V3(0, -0.8, -0.6)), 1, '#c06a2a', 0.6);
      if (this.aiT <= 0) this.startExec(t);
    }
    startExec(t) {
      const id = this.move, m = MV[id], g = this.game, f = this.fight, R = this.rig, E = this.enc, M = this.dmgMul;
      this.setAI('execute', m.exec); this.st = { smash: 'slam', burst: 'ring' }[id] || id;
      if (this.mv.yaw != null) this.yaw = this.mv.yaw;
      switch (id) {
        case 'smash': R.trigger('smash', m.exec + 0.3); this.later(0.17, () => { const p = this.mv.pt; E.impact(p, m.r, 0.4); radial(this, p, m.r, m.dmg * M, 9, { kind: 'smash', poise: 60 }); g.audio.play('slam'); g.audio.play('quake'); f.cracks(p.clone(), m.r, 0.6); }); break;
        case 'sweep': R.trigger('sweep', m.exec + 0.1); this.later(0.12, () => { E.fxs.sweep(this.pos, 5.6, this.yaw + 0.95, this.yaw - 1.0, 2.2, '#ff8a3a', 0.45); strike(this, m.r, -0.25, m.dmg * M, 10, { kind: 'sweep', poise: 40 }); g.audio.play('swingHeavy'); }); break;
        case 'stomp': R.trigger('stomp', 0.4); this.later(0.1, () => { f.shockwave(this.pos.clone(), m.r, 1.15, m.dmg * M, 8, this); E.impact(this.rig.footPos('R'), 2.2, 0.3); g.audio.play('quake'); }); break;
        case 'guard': R.trigger('guard', m.exec); this.setAI('defend', m.exec); g.audio.play('block'); E.fxs.ring(this.pos, 3.4, '#4ac8ff', 0.6); C.vfx.text(this, 'GIÁP PHÒNG NGỰ', '#7fd8ff'); break;
        case 'burst': R.trigger('burst', 0.45); E.fxs.flash(R.corePos(), 4, '#ff6a40', 0.45); E.fxs.ring(this.pos, m.r, '#ff3a20', 0.6, { w: 0.25 }); E.fxs.ring(this.pos, m.r * 1.2, '#ffb060', 0.8); if(C.bossRhythmOn)this.later(.12,()=>radial(this,this.pos,m.r,m.dmg*M,10,{type:'magic',kind:'burst'}));else radial(this, this.pos, m.r, m.dmg * M, 10, { type: 'magic', kind: 'burst' }); g.audio.play('explode'); g.audio.play('songhoa'); g.cameraShake && g.cameraShake(0.3, 0.5); this.exposedT = 1.8; break;
        case 'charge': R.trigger('charge', m.exec); this.mv.id = C.newId(); this.mv.dir = V3(Math.sin(this.mv.yaw), 0, Math.cos(this.mv.yaw)); this.mv.stuck = 0; this.mv.dust = 0; g.audio.play('roar'); break;
        case 'deploy': this.exposedT = m.exec + 2.6; this.mv.shot = 0; this.mv.next = 0; C.vfx.text(this, 'LÕI LỘ RA!', '#ffb060'); g.ui.hint('Module mở — lõi năng lượng lộ ra: dồn sát thương ngay!'); break;
        case 'push': R.trigger('push', 0.4); this.later(0.12, () => { strike(this, 3.8, 0.3, m.dmg * M, 14, { kind: 'push', poise: 60, unblockable: true }); E.fxs.sparks(this.rig.fistPos(), 8, '#ffd27a', 4, 0.4); g.audio.play('hit'); }); break;
      }
    }
    execute(dt) {
      const id = this.move, m = MV[id], f = this.fight, E = this.enc;
      this.aiT -= dt; this.moveSpeed = 0;
      if (id === 'charge') {
        const want = m.speed * dt, moved = this.step(this.mv.dir.x * want, this.mv.dir.z * want); this.moveSpeed = 7; this.yaw = this.mv.yaw;
        if ((this.mv.dust -= dt) <= 0) { this.mv.dust = 0.12; E.fxs.dust(this.pos.clone(), 3, 1.5); }
        for (const h of f.targetsFor(this)) if (h.alive && !h.downed && !h.passive && Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < this.radius + (h.radius || 0.4) + 0.5) C.damage(h, { id: this.mv.id, amount: m.dmg * this.dmgMul, source: this, from: this.pos.clone(), knock: 10, poise: 50, guardBreak: 1, kind: 'charge' });
        if (moved < want * 0.35) { if (++this.mv.stuck >= 2) { this.crash(); return; } } else this.mv.stuck = 0; // blocked by a wall / the arena edge: it stops, never passes through
      }
      if (id === 'deploy') { this.mv.next -= dt; if (this.mv.shot < m.missiles && this.mv.next <= 0) { this.mv.next = 0.22; this.fireMissile(this.mv.shot++); } }
      if (this.aiT <= 0) {
        const heavy = id === 'smash' || id === 'burst' || id === 'deploy' || id === 'charge';
        this.setAI('recover', m.rec, heavy ? 'recover' : null);
        if (heavy) E.fxs.smoke(this.rig.wpos(this.rig.bones.back).add(V3(0, 0.6, -0.4)), 5, '#9a9a9e', 1.2);
      }
    }
    crash() {
      const g = this.game, E = this.enc; this.rig.stop('charge'); this.setAI('recover', 2.1, 'recover'); this.rig.trigger('stagger', 1.0); this.exposedT = 2.1;
      g.audio.play('slam'); g.audio.play('hitArmor'); g.cameraShake && g.cameraShake(0.35, 0.5);
      const p = this.pos.clone().add(this.mv.dir.clone().multiplyScalar(this.radius + 0.4)); p.y += 2; E.fxs.sparks(p, 22, '#ffd27a', 7, 0.7); E.fxs.dust(this.pos.clone(), 10, 3);
      C.vfx.text(this, 'ĐÂM VÀO VẬT CẢN!', '#ffd27a');
    }
    fireMissile(i) {
      const f = this.fight, E = this.enc, g = this.game, hs = f.heroes().filter(h => h.alive && !h.downed && !h.passive); if (!hs.length) return;
      const h = hs[i % hs.length], tp = V3(h.pos.x + (Math.random() - 0.5) * 2.5, 0, h.pos.z + (Math.random() - 0.5) * 2.5); tp.y = g.world.groundY(tp.x, tp.z, h.pos.y + 3);
      const r = MV.deploy.r, id = C.newId(), dmg = MV.deploy.dmg * this.dmgMul, owner = this;
      f.telegraphRing(tp.clone(), r, 1.25, '#ff3a20'); this.rig.trigger('missile', 0.25); g.audio.play('bowRelease');
      E.fxs.missile(this.rig.muzzlePos(), tp, 1.25, p => { if (!f.active) return; g.audio.play('explode'); for (const q of f.targetsFor(owner)) if (q.alive && !q.downed && !q.passive && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < r + (q.radius || 0.4)) C.damage(q, { id, amount: dmg, type: 'explosion', source: owner, from: p.clone(), knock: 6, poise: 20, unblockable: true, kind: 'missile' }); }, 4);
    }
  }
  Object.assign(TalosBoss.prototype, G.BossMixin);
  C.installBossStages(TalosBoss, MV);

  // ================================================================== Sơn (ally in the second half) and the reinforcement troops
  class SonAlly extends G.FightEntity {
    constructor(f, pos) {
      const rig = G.createZoroP2({ name: 'Sơn' }); if (rig.setNameVisible) rig.setNameVisible(false);
      super(f, { id: 'son', name: 'Sơn', team: 'hero', kind: 'ally', role: 'support', rig, hp: 150, radius: 0.55, height: 2.4, speed: 4.2, pos, stats: { armor: 30, poise: 60, kbRes: 0.5 } });
      this.cd = { orb: 1.5, circle: 5, shield: 4, dodge: 0 }; this.downable = true; this.orbit = 1;
    }
    onZero() { this.downed = true; this.downT = 6; this.hp = 0; this.fight.hudDirty = true; this.rig.kneel = true; this.game.ui.hint('Sơn bị hạ gục — sẽ hồi lại sau ít giây!'); }
    update(dt) {
      const g = this.game, f = this.fight; this.physics(dt); this.t += dt;
      if (!this.alive || this.passive || f.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.downed) { this.moveSpeed = 0; if ((this.downT -= dt) <= 0) { this.downed = false; this.rig.kneel = false; this.hp = this.max * 0.5; f.hudDirty = true; } this.sync(dt); return; }
      const B = f.boss; if (!B || B.passive) { this.moveSpeed = 0; this.sync(dt); return; }
      const d = Math.hypot(B.pos.x - this.pos.x, B.pos.z - this.pos.z);
      if (this.cd.dodge <= 0 && (B.ai === 'prepare' || B.ai === 'execute') && d < 9) { this.dodge(B); this.cd.dodge = 2.6; }
      if (this.cd.orb <= 0 && d < 22) { // homing magic orbs
        this.cd.orb = 2.4; this.rig.trigger('cast', 0.5); g.audio.play('magic');
        for (let k = 0; k < 3; k++) { const o = V3(this.pos.x, this.pos.y + 2.2, this.pos.z), dir = V3(B.pos.x - o.x, B.pos.y + 3.5 - o.y, B.pos.z - o.z).normalize().applyAxisAngle(V3(0, 1, 0), (k - 1) * 0.35); g.projectiles.spawn({ type: 'orb', pos: o, vel: dir.multiplyScalar(13), team: 'hero', dmg: 4, owner: this, life: 3, homing: { target: B, turn: 1.6 }, knock: 1, poise: 8 }); }
      } else if (this.cd.circle <= 0) { // magic circle under the boss
        this.cd.circle = 9; this.rig.trigger('summon', 0.9); const p = B.pos.clone(), E = this.fight;
        f.telegraphRing(p.clone(), 3.3, 1.0, '#c050ff'); E.fxs.ring(p, 3.3, '#e070ff', 1.0, { grow: false, op: 0.6 });
        E.later(1.0, () => { E.fxs.flash(p.clone().add(V3(0, 1, 0)), 2.6, '#e070ff', 0.4); g.particles.burst(p.x, p.y + 0.5, p.z, '#e070ff', 22, { glow: true, speed: 3, up: 6 }); radial(this, p, 3.3, 12, 4, { type: 'magic', kind: 'magic' }); g.audio.play('magic'); });
      } else if (this.cd.shield <= 0 && g.player.hp < g.player.maxHp * 0.65 && f.dat) { this.cd.shield = 16; this.rig.trigger('cast', 0.8); f.dat.shield(5); g.ui.hint('Sơn: GIÁP ẢO cho Đạt — giảm mạnh sát thương 5 giây!'); }
      // keep 7–9 m from the boss, circle around it
      const ax = this.pos.x - B.pos.x, az = this.pos.z - B.pos.z, l = Math.hypot(ax, az) || 1;
      this.moveToward(B.pos.x + ax / l * 8 - az / l * this.orbit * 2.5, B.pos.z + az / l * 8 + ax / l * this.orbit * 2.5, this.speed, dt, 0.4); this.face(B);
      if (Math.random() < 0.004) this.orbit *= -1;
      G.separateFighters(this, f, dt); this.sync(dt);
    }
  }
  function rifleman(f, pos, n) {
    const r = new G.HumanoidFighter(f, { id: 'army' + n, name: 'Lính tiếp viện ' + n, team: 'hero', kind: 'ally', role: 'archer', rig: G.createUSSoldier({ name: 'Lính ' + n }), hp: 55, radius: 0.45, height: 1.9, speed: 3.4, pos,
      bow: { dmg: 2.5, draw: 0.8, cd: 1.1, speed: 30 }, preferRange: [9, 14], downable: true, stats: { armor: 15, poise: 20 } });
    r.shoot = function (t) { const g = this.game, o = V3(this.pos.x, this.pos.y + 1.4, this.pos.z), tc = t.center || V3(t.pos.x, t.pos.y + 1, t.pos.z); g.projectiles.spawn({ type: 'plasma', pos: o, vel: tc.clone().sub(o).normalize().multiplyScalar(28), team: this.team, dmg: this.bow.dmg, owner: this, life: 2, poise: 6, knock: 1 }); if (this.rig.trigger) this.rig.trigger('shoot', 0.3); g.audio.play('reloadDone'); };
    if (r.rig.setNameVisible) r.rig.setNameVisible(false); return r;
  }

  // ================================================================== Jammer: game-only device (fictional) — freezes the armour 5–6 s, limited uses
  class Jammer {
    constructor(enc, pos) {
      this.enc = enc; this.g = enc.game; this.pos = pos.clone(); this.uses = enc.opts.jammerUses; this.cd = 0; this.state = 'ready'; this.t = 0; this.mats = [];
      const grp = this.root = new THREE.Group(), L = c => { const m = new THREE.MeshStandardMaterial({ color: c, metalness: 0.4, roughness: 0.5 }); this.mats.push(m); return m; }, Bm = c => { const m = new THREE.MeshBasicMaterial({ color: c }); this.mats.push(m); return m; };
      const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); grp.add(o); return o; };
      this.body = box(1.5, 0.9, 1.0, L('#2c3036'), 0, 0.45, 0); box(1.6, 0.12, 1.1, L('#d0a020'), 0, 0.06, 0);
      this.screen = box(0.9, 0.5, 0.05, Bm('#3ff0ff'), 0, 0.62, 0.52); box(0.18, 1.6, 0.18, L('#7a858f'), 0.45, 1.6, -0.2);
      const dish = this.dish = new THREE.Group(); dish.position.set(0.45, 2.45, -0.2); grp.add(dish);
      const dm = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.15, 0.25, 16, 1, true), L('#c8ccd0')); dm.material.side = THREE.DoubleSide; dm.rotation.x = Math.PI / 2; dish.add(dm);
      this.emitter = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), Bm('#7ff6ff')); this.emitter.position.z = 0.2; dish.add(this.emitter);
      for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 10), L('#b06a2a')); c.position.set(s * 0.55, 1.25, 0.1); grp.add(c); }
      this.light = box(0.18, 0.18, 0.18, Bm('#40ff70'), -0.5, 1.0, 0.3);
      this.tag = G.makeNameTag ? G.makeNameTag('THIẾT BỊ GÂY NHIỄU', '#7ff6ff') : null; if (this.tag) { this.tag.position.y = 3.3; grp.add(this.tag); this.tag.visible = false; }
      grp.position.copy(pos); this.g.scene.add(grp);
    }
    canUse() { return this.state === 'ready' && this.uses > 0 && this.cd <= 0; }
    use(boss) {
      const E = this.enc, g = this.g, dur = E.opts.jamDur;
      if (!boss.interrupt(dur)) return false;
      this.uses--; this.cd = 11; if (this.uses <= 0) this.state = 'spent';
      E.fxs.ring(this.pos, 9, '#7ff6ff', 0.8, { w: 0.2 }); E.fxs.ring(this.pos, 16, '#7ff6ff', 1.2);
      this.arc = E.fxs.arcs(() => this.dish.getWorldPosition(V3()), () => boss.rig.wpos(boss.rig.bones.torso).add(V3((Math.random() - 0.5) * 2.4, 0.5 + Math.random() * 2.4, (Math.random() - 0.5) * 2.4)), dur, '#7ff6ff');
      g.audio.play('songhoa'); g.audio.play('teleport'); return true;
    }
    restore(uses) { this.uses = uses; this.cd = 0; this.state = uses > 0 ? 'ready' : 'spent'; this.root.rotation.set(0, 0, 0); this.dish.visible = true; this.screen.material.color.set('#3ff0ff'); }
    destroy() {
      const E = this.enc; this.state = 'destroyed'; this.dish.visible = false; this.screen.material.color.set('#101010'); this.light.material.color.set('#300');
      this.root.rotation.set(0.25, 0.4, -0.18); E.fxs.flash(this.pos.clone().add(V3(0, 1, 0)), 3, '#ffb060', 0.5); E.fxs.sparks(this.pos.clone().add(V3(0, 1, 0)), 26, '#ffb04a', 8, 0.8); E.fxs.smoke(this.pos.clone(), 10, '#2a2a2e', 2.5);
      if (this.tag) this.tag.visible = false;
    }
    update(dt) {
      this.t += dt; if (this.cd > 0) this.cd -= dt;
      if (this.state === 'destroyed') { if ((this._sm = (this._sm || 0) - dt) <= 0) { this._sm = 0.5; this.enc.fxs.smoke(this.pos.clone().add(V3(0, 0.8, 0)), 1, '#2a2a2e', 1.8); } return; }
      this.dish.rotation.y = Math.sin(this.t * 0.8) * 0.7; this.emitter.scale.setScalar(1 + Math.sin(this.t * 8) * 0.2);
      this.light.material.color.set(this.state === 'spent' ? '#ff3020' : this.cd > 0 ? '#ffa020' : '#40ff70');
      this.screen.material.color.set(this.canUse() ? (Math.sin(this.t * 6) > 0 ? '#3ff0ff' : '#1aa8c0') : '#145060');
    }
    dispose() { this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); for (const m of this.mats) m.dispose(); if (this.root.parent) this.root.parent.remove(this.root); }
  }

  // ================================================================== the player as Đạt ULTRA-MAN (second half of the fight)
  class DatControl {
    constructor(enc) { this.enc = enc; this.g = enc.game; this.active = false; }
    on() {
      const g = this.g, W = g.weapons, P = g.player; if (this.active) return; this.active = true;
      this.prev = { maxHp: P.maxHp, forced: W.forced, name: W.nameOverride, hook: W.skillHook, armor: W.armorBonus || 0, song: g.state ? g.state.songHoaUnlocked : false };
      const rig = this.rig = G.createUltraManDat({ name: 'Đạt — ULTRA-MAN', tagColor: '#8ffaff' }); g.scene.add(rig.root); if (rig.setNameVisible) rig.setNameVisible(false); rig.face(P.bodyYaw, true); rig.root.position.copy(P.pos);
      if (rig.setHelmet) rig.setHelmet(!!(g.state && g.state.datHelmetOpen), true); // H opens/closes the face plate (remembered in the save)
      W.forced = G.I.BATTLE_AXE || G.I.DIAMOND_SWORD; W.nameOverride = 'Đạt'; W.skillHook = (I, cam) => this.skills(I, cam); this.baseArmor = 30; W.armorBonus = 30;
      if (g.state) g.state.songHoaUnlocked = false;
      P.maxHp = 90; P.hp = 90; this.cd = { q: 0, r: 0, x: 0 }; this.rods = []; this.shieldT = 0; this.dash = null; this.lastAct = null;
      this.prev.camDist = P.camDist; this.prev.camLift = P.camLift || 0; P.camDist = Math.max(P.camDist, 7.5); P.camLift = 2.0; // the armour is ~3.6 m tall: lift + pull the camera back
    }
    off() {
      if (!this.active) return; const g = this.g, W = g.weapons, P = g.player, p = this.prev; this.active = false;
      W.forced = p.forced; W.nameOverride = p.name; W.skillHook = p.hook; W.armorBonus = p.armor; if (g.state) g.state.songHoaUnlocked = p.song;
      P.camDist = p.camDist || 4.6; P.camLift = p.camLift || 0;
      for (const r of this.rods || []) this.killRod(r); this.rods = [];
      this.rig.dispose(); this.rig = null; if (this.armor) { this.armor.dispose(); this.armor = null; }
      if (P.char) P.char.root.visible = true;
    }
    shield(t) { const g = this.g; g.weapons.armorBonus = this.baseArmor + 45; this.shieldT = t; if (!this.armor && G.createPhantomArmor) { this.armor = G.createPhantomArmor(1.9); g.scene.add(this.armor.root); } if (this.armor) this.armor.root.visible = true; this.enc.fxs.ring(g.player.pos, 2.6, '#e070ff', 0.7); g.audio.play('parry'); }
    hitEnemies(center, r, dmg, knock, extra) {
      const id = C.newId(), PC = this.g.weapons.playerC, skip = extra && extra.exclude; let n = 0; if (skip !== undefined) { extra = Object.assign({}, extra); delete extra.exclude; }
      for (const e of this.enc.enemies()) if (e !== skip && e.alive && !e.passive && Math.hypot(e.pos.x - center.x, e.pos.z - center.z) < r + e.radius) { C.damage(e, Object.assign({ id, amount: dmg, source: PC, byPlayer: true, from: center.clone(), knock, poise: 30, kind: 'ultra' }, extra || {})); n++; }
      return n;
    }
    target(maxD) { const g = this.g, P = g.player, B = this.enc.boss, W = g.weapons; const t = W.lockTarget && W.lockTarget.alive ? W.lockTarget : B; return t && t.alive && !t.passive && Math.hypot(t.pos.x - P.pos.x, t.pos.z - P.pos.z) < maxD ? t : null; }
    skills(I, camDir) {
      const g = this.g, P = g.player, E = this.enc, rig = this.rig;
      if (I.hit('KeyQ')) { // IRON PILLARS: rip 3 tech steel pillars out of the ground, hover them, then hurl them (guided) at the target
        if (this.cd.q > 0) { g.ui.hint('Iron Pillars đang hồi chiêu'); return true; }
        this.cd.q = 7; rig.trigger('ironPillars', 1.05); g.audio.play('magic');
        const fx = Math.sin(P.bodyYaw), fz = Math.cos(P.bodyYaw);
        for (let k = 0; k < 3; k++) {
          const s = k - 1, gx = P.pos.x + fx * 1.8 + fz * s * 1.8, gz = P.pos.z + fz * 1.8 - fx * s * 1.8, gy = g.world.groundY(gx, gz, P.pos.y + 3);
          this.rods.push(this.makeRod(V3(gx, gy, gz), V3(s * 1.9, 3.7 + (s === 0 ? 0.7 : 0), 1.0), 10 + k * 0.4)); // held until thrown with G (auto-throw after ~10 s)
          E.fxs.dust(V3(gx, gy + 0.2, gz), 6, 1.6);
        }
        g.cameraShake && g.cameraShake(0.12, 0.3); g.audio.play('slam');
        g.ui.hint('Iron Pillars — Đạt giữ 3 cột sắt. Bấm G để ném từng cột!', 2.2);
        return true;
      }
      if (I.hit('KeyG')) { // NÉM: hurl one held pillar at the locked target / boss (or along the camera)
        const r = this.rods.find(x => x.state === 'hold') || this.rods.find(x => x.state === 'rise');
        if (!r) { g.ui.hint('Không có cột sắt — bấm Q để bốc cột trước', 1.4); return true; }
        if (r.state === 'rise') r.state = 'hold';
        this.launchRod(r, camDir); rig.trigger('ultraAxe', 0.45);
        return true;
      }
      if (I.hit('KeyR')) { // DRONE AIRSTRIKE: four drones line up and fire laser volleys at the target
        if (this.cd.r > 0) { g.ui.hint('Drone Airstrike đang hồi chiêu'); return true; }
        const t = this.target(24); if (!t) { g.ui.hint('Không có mục tiêu trong tầm drone'); return true; }
        this.cd.r = 14; rig.trigger('droneAirstrike', 2.8); g.audio.play('heli');
        E.later(0.6, () => { if (g.ultraVFX) g.ultraVFX.droneAirstrike(P.pos.clone().add(V3(0, 1.8, 0)), t.pos.clone().add(V3(0, 0.3, 0))); });
        for (let k = 0; k < 4; k++) E.later(0.75 + k * 0.28, () => { const p = t.pos.clone(); this.hitEnemies(p, 3.0, 6, 2, { type: 'fire', poise: 20 }); E.fxs.sparks(p.clone().add(V3(0, 2 + Math.random() * 2, 0)), 10, '#7ff6ff', 5, 0.5); g.audio.play('songhoa'); });
        return true;
      }
      if (I.hit('KeyX')) { // ULTRA FLIGHT: short jet dash with invulnerability
        if (this.cd.x > 0) { g.ui.hint('Ultra Flight đang hồi'); return true; }
        this.cd.x = 3.5; const d = V3(camDir.x, 0, camDir.z); if (d.lengthSq() < 0.01) d.set(Math.sin(P.bodyYaw), 0, Math.cos(P.bodyYaw)); d.normalize();
        this.dash = { t: 0.42, dir: d }; P.invuln = Math.max(P.invuln || 0, 0.55); rig.trigger('flightBoost', 0.55); g.audio.play('dodge');
        return true;
      }
      if (I.hit('KeyH')) { // MẶT NẠ: open / close the helmet face plate (cosmetic, no cooldown)
        const open = !rig.helmetOpen; rig.trigger(open ? 'helmetOpen' : 'helmetClose', 0.42); rig.setHelmet(open);
        if (g.state) g.state.datHelmetOpen = open; g.audio.play(open ? 'door' : 'reloadDone');
        if (g.ultraVFX && !open) g.ultraVFX.burst(P.pos.clone().add(V3(0, 3.2, 0)), '#58efff', 8, 1.6, 0.5);
        g.ui.hint(open ? 'Đạt mở mặt nạ' : 'Đạt đóng mặt nạ — HUD ULTRA-MAN trực tuyến', 1.6);
        return true;
      }
      return false;
    }
    // ---- Iron Pillars rods: rise out of the ground -> hover beside Đạt -> fly guided into the target
    makeRod(ground, off, delay) {
      const root = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#6b7986', metalness: 0.7, roughness: 0.35 }), glow = new THREE.MeshBasicMaterial({ color: '#5deeff' });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.4, 0.5), steel); root.add(body);
      for (const [x, z] of [[0.26, 0], [-0.26, 0], [0, 0.26], [0, -0.26]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(x ? 0.04 : 0.12, 1.9, z ? 0.04 : 0.12), glow); c.position.set(x, 0, z); root.add(c); }
      for (const y of [-1.05, 1.05]) { const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.62), steel); cap.position.y = y; root.add(cap); }
      root.position.copy(ground).add(V3(0, -1.3, 0)); this.g.scene.add(root);
      return { root, mats: [steel, glow], from: ground.clone(), off, state: 'rise', t: 0, delay, vel: V3(), target: null, life: 0 };
    }
    launchRod(r, camDir) { // aim at the locked target / boss, else along the camera / facing
      const g = this.g, P = g.player; r.state = 'fly'; r.life = 0; r.target = this.target(32);
      let aim; if (r.target) aim = r.target.pos.clone().add(V3(0, (r.target.height || 2) * 0.5, 0));
      else { const d = camDir && camDir.lengthSq() > 0.01 ? camDir.clone().normalize() : V3(Math.sin(P.bodyYaw), 0, Math.cos(P.bodyYaw)); aim = r.root.position.clone().addScaledVector(d, 30); }
      r.vel = aim.sub(r.root.position).normalize().multiplyScalar(28); g.audio.play('dodge');
      this.enc.fxs.ring(r.root.position.clone(), 1.2, '#5deeff', 0.3);
    }
    killRod(r) { r.root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); for (const m of r.mats) m.dispose(); if (r.root.parent) r.root.parent.remove(r.root); r.dead = true; }
    rodImpact(r, direct) {
      const g = this.g, E = this.enc, p = r.root.position.clone();
      if (direct) C.damage(direct, { id: C.newId(), amount: 12, source: g.weapons.playerC, byPlayer: true, from: p.clone(), knock: 6, poise: 45, kind: 'ultra' });
      this.hitEnemies(p, 2.4, 5, 3, { poise: 20, exclude: direct });
      E.fxs.flash(p.clone(), 2.2, '#7ff6ff', 0.3); E.fxs.sparks(p.clone(), 18, '#9ff8ff', 7, 0.6); E.fxs.dust(p.clone(), 8, 2.2); E.fxs.ring(V3(p.x, p.y - 0.8, p.z), 2.4, '#5deeff', 0.45);
      g.audio.play('slam'); g.cameraShake && g.cameraShake(0.14, 0.22); this.killRod(r);
    }
    updateRods(dt) {
      if (!this.rods.length) return; const g = this.g, P = g.player, fx = Math.sin(P.bodyYaw), fz = Math.cos(P.bodyYaw), Y = V3(0, 1, 0);
      for (const r of this.rods) {
        r.t += dt; const o = r.off, hold = V3(P.pos.x + fz * o.x + fx * o.z, P.pos.y + o.y, P.pos.z - fx * o.x + fz * o.z);
        if (r.state === 'rise') { const k = Math.min(1, r.t / 0.4), e = 1 - (1 - k) * (1 - k); r.root.position.lerpVectors(V3(r.from.x, r.from.y - 1.3, r.from.z), hold, e); r.root.rotation.set(0, r.t * 3, 0); if (k >= 1) r.state = 'hold'; }
        else if (r.state === 'hold') {
          r.root.position.lerp(hold.add(V3(0, Math.sin(r.t * 6) * 0.08, 0)), Math.min(1, dt * 12)); r.root.rotation.set(0, r.t * 3, 0);
          if (r.t >= r.delay) this.launchRod(r, null); // held too long: throw it automatically
        } else if (r.state === 'fly') {
          r.life += dt; const t = r.target;
          if (t && t.alive) { const want = t.pos.clone().add(V3(0, (t.height || 2) * 0.5, 0)).sub(r.root.position).normalize().multiplyScalar(28); r.vel.lerp(want, Math.min(1, dt * 6)).setLength(28); }
          r.root.position.addScaledVector(r.vel, dt); r.root.quaternion.setFromUnitVectors(Y, r.vel.clone().normalize());
          if (Math.random() < 0.5) this.enc.fxs.sparks(r.root.position.clone(), 2, '#5deeff', 1.5, 0.3);
          const p = r.root.position; let hit = null;
          for (const e of this.enc.enemies()) if (e.alive && !e.passive && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < (e.radius || 0.6) + 1.0 && p.y > e.pos.y - 0.8 && p.y < e.pos.y + (e.height || 2) + 0.8) { hit = e; break; }
          if (hit) this.rodImpact(r, hit); else if (g.world.isSolid(p.x, p.y, p.z) || r.life > 2.6) this.rodImpact(r, null);
        }
      }
      this.rods = this.rods.filter(r => !r.dead);
    }
    update(dt) {
      if (!this.active) return; const g = this.g, P = g.player, W = g.weapons, rig = this.rig;
      for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
      this.updateRods(dt);
      if (this.dash) { const d = this.dash, s = 21 * dt; G.navigation(g.world).move(P.pos, d.dir.x * s, d.dir.z * s, { radius: 0.35, height: 1.8, arena: this.enc.arena, step: 1, drop: 3 }); if (g.ultraVFX && Math.random() < 0.6) g.ultraVFX.flightTrail(P.pos.clone().add(V3(0, 1.6, 0)), d.dir); if ((d.t -= dt) <= 0) { this.dash = null; rig.trigger('flightLand', 0.5); } }
      if (this.shieldT > 0 && (this.shieldT -= dt) <= 0) { W.armorBonus = this.baseArmor; if (this.armor) this.armor.root.visible = false; }
      if (P.char) P.char.root.visible = false;
      rig.root.position.copy(P.pos); rig.face(P.bodyYaw); rig.hover = this.dash ? 0.6 : 0;
      if (W.action && W.action !== this.lastAct) { // every axe swing of the player plays the Ultra Axe animation + trail
        this.lastAct = W.action; rig.trigger('ultraAxe', 0.7);
        this.enc.later(0.22, () => { if (!this.active || !g.ultraVFX) return; const fx = Math.sin(P.bodyYaw), fz = Math.cos(P.bodyYaw); g.ultraVFX.axeTrail(P.pos.clone().add(V3(fx * 0.5 - fz * 1.2, 2.2, fz * 0.5 + fx * 1.2)), P.pos.clone().add(V3(fx * 3.2 + fz * 0.8, 0.8, fz * 3.2 - fx * 0.8))); });
      }
      if (!W.action) this.lastAct = null;
      rig.update(dt, P.speedNow || Math.hypot(P.vel.x, P.vel.z));
      if (this.armor && this.armor.root.visible) { this.armor.root.position.copy(P.pos); this.armor.face(P.bodyYaw); this.armor.update(dt, 0); }
    }
  }

  // ================================================================== small HUD overlay (own DOM, no ui.js changes)
  class TalosHud {
    constructor(enc) {
      this.enc = enc; const el = this.el = document.createElement('div'); el.id = 'talosHud';
      el.innerHTML = `<style>
#talosHud{position:fixed;inset:0;pointer-events:none;z-index:40;font-family:inherit}
#talosHud .tt{position:absolute;left:50%;top:30%;transform:translate(-50%,-50%);text-align:center;opacity:0;transition:opacity .5s;color:#fff;text-shadow:0 0 18px #ff2a1e,0 2px 0 #000}
#talosHud .tt b{display:block;font-size:54px;letter-spacing:6px;font-weight:900}#talosHud .tt small{font-size:16px;letter-spacing:5px;color:#ffb0a8}
#talosHud .chips{position:absolute;left:50%;top:96px;transform:translateX(-50%);display:flex;gap:8px}
#talosHud .chip{background:rgba(10,14,20,.72);border:1px solid #3a5a6a;color:#cfefff;padding:4px 10px;border-radius:6px;font-size:13px;display:none;white-space:nowrap}
#talosHud .chip.warn{border-color:#ff5a3a;color:#ffd0c0}
#talosHud .vig{position:absolute;inset:0;box-shadow:inset 0 0 120px 30px rgba(255,30,20,.55);opacity:0;transition:opacity .4s}
#talosHud .sk{position:absolute;left:50%;bottom:122px;transform:translateX(-50%);display:none;gap:8px}
#talosHud .s{width:86px;background:rgba(8,16,22,.8);border:1px solid #2f7f95;border-radius:8px;color:#dff;padding:5px;text-align:center;position:relative;overflow:hidden;font-size:11px}
#talosHud .s kbd{display:block;font-size:15px;font-weight:800;color:#8ffaff}#talosHud .s i{position:absolute;left:0;bottom:0;width:100%;background:rgba(0,0,0,.6)}
</style><div class="vig"></div><div class="tt"><b></b><small></small></div><div class="chips"><span class="chip jam"></span><span class="chip mv warn"></span></div>
<div class="sk"><div class="s" data-k="q"><kbd>Q</kbd>Iron Pillars<i></i></div><div class="s" data-k="g"><kbd>G</kbd>Ném cột <b class="n"></b></div><div class="s" data-k="r"><kbd>R</kbd>Drone Airstrike<i></i></div><div class="s" data-k="x"><kbd>X</kbd>Ultra Flight<i></i></div><div class="s"><kbd>LMB</kbd>Ultra Axe</div><div class="s"><kbd>H</kbd>Mặt nạ</div></div>`;
      document.body.appendChild(el); this.q = s => el.querySelector(s); this.mvT = 0; this.titleT = 0; this.vigT = 0;
    }
    title(a, b, t) { this.q('.tt b').textContent = a; this.q('.tt small').textContent = b || ''; this.q('.tt').style.opacity = 1; this.titleT = t || 2.8; }
    move(m) { const c = this.q('.mv'); c.textContent = '⚠ ' + m.name + ' — ' + m.vi; c.style.display = 'block'; this.mvT = 1.8; }
    vignette(t) { this.vigT = t; }
    update(dt) {
      const E = this.enc, J = E.jammer, g = E.game;
      if (this.titleT > 0 && (this.titleT -= dt) <= 0) this.q('.tt').style.opacity = 0;
      if (this.mvT > 0 && (this.mvT -= dt) <= 0) this.q('.mv').style.display = 'none';
      this.vigT = Math.max(0, this.vigT - dt); const low = g.player.hp < g.player.maxHp * 0.3 && E.phase !== 'intro';
      this.q('.vig').style.opacity = this.vigT > 0 ? 0.6 + 0.4 * Math.sin(E.t * 9) : low ? 0.35 + 0.25 * Math.sin(E.t * 6) : 0;
      const jc = this.q('.jam'), showJ = J && E.found && (E.phase === 'A' || E.phase === 'press');
      jc.style.display = showJ ? 'block' : 'none';
      if (showJ) { const h = J.state === 'destroyed' ? '✖ Thiết bị gây nhiễu: BỊ PHÁ HỦY' : J.state === 'spent' ? '⚡ Thiết bị gây nhiễu: hết năng lượng' : J.cd > 0 ? `⚡ Thiết bị gây nhiễu: nạp lại ${Math.ceil(J.cd)} s · còn ${J.uses}` : `⚡ Thiết bị gây nhiễu: SẴN SÀNG · còn ${J.uses} lần`; if (jc.textContent !== h) jc.textContent = h; }
      const sk = this.q('.sk'), D = E.dat; sk.style.display = D && D.active && !g.cutscene.active ? 'flex' : 'none';
      if (D && D.active) for (const [k, max] of [['q', 7], ['r', 14], ['x', 3.5]]) { const v = D.cd[k] || 0; this.q(`.s[data-k="${k}"] i`).style.height = Math.round(v / max * 100) + '%'; }
      if (D && D.active) { const n = (D.rods || []).filter(r => r.state !== 'fly').length, el = this.q('.s[data-k="g"]'); el.querySelector('.n').textContent = n ? '×' + n : ''; el.style.opacity = n ? 1 : 0.45; }
    }
    dispose() { this.el.remove(); }
  }

  // ================================================================== the scripted Chapter-2 encounter
  // order (script "KICHJ BAN MOI", Chapter 2): Mr. X P1 → Dôn/Nhôn/Chôn taunt → transformation → T-A.L.O.S. →
  // fight → jammer found → 5–6 s interrupt windows → Mr. X fires a missile at the jammer → he closes in for the
  // finisher → two missiles from afar + Đạt & Sơn with the troops → control to Đạt ULTRA-MAN → defeat →
  // disassembly → weakened Phase 2 → helicopter brings Lôn's test armour → "take me outside" → TV Man + Lôn reveal.
  class TalosEncounter extends G.CombatManager {
    constructor(game) { super(game, 'boss'); this.cine = {}; this.timers = []; this.told = {}; this.phase = null; this.t = 0; }
    later(t, fn) { this.timers.push({ t, fn }); }
    P(dx, dz) { const x = this.C.x + dx, z = this.C.z + dz; return V3(x, this.gy(x, z), z); }
    start(opts) {
      const g = this.game; if (this.active) this.end(true);
      opts = this.opts = Object.assign({ hp: 900, jammerUses: 2, jamDur: 5.5, skipIntro: false }, opts || {});
      const A = G.P4_TRUONGSA && G.P4_TRUONGSA.anchors && G.P4_TRUONGSA.anchors.boss, ts = g.worldId === 'truongsa' && A;
      const c = opts.center || (ts ? { x: A[0] + 0.5, z: A[2] + 0.5 } : { x: g.player.pos.x, z: g.player.pos.z });
      const top = opts.ceilY || (ts ? 24 : g.player.pos.y + 6);
      this.gy = (x, z) => g.world.groundY(x, z, top); this.C = V3(c.x, this.gy(c.x, c.z), c.z);
      this.outside = opts.outside ? V3(opts.outside.x, 0, opts.outside.z) : ts ? V3(95.5, 0, 80.5) : null;
      if (this.outside) this.outside.y = g.world.groundY(this.outside.x, this.outside.z, 44);
      this.arena = { type: 'ellipse', x: c.x, z: c.z, rx: opts.rx || 21, rz: opts.rz || 19, y: this.C.y };
      this.entities = []; this.fx = []; this.timers = []; this.told = {}; this.cine = {}; this.found = false; this.failed = false; this.done = false; this.lowWarned = false; this.gen = (this.gen || 0) + 1; this.t = 0;
      this.fxs = new TalosFX(g.scene); this.hud = new TalosHud(this);
      this.saved = { maxHp: g.player.maxHp, hp: g.player.hp };
      this.hiddenNpcs = []; for (const n of (g.npcs.list || [])) if (n.visible !== false) { this.hiddenNpcs.push(n); n.visible = false; }
      this.patchPlayer(true); g.player.maxHp = 40; g.player.hp = 40;
      this.activate();
      this.rig = this.preRig || new TalosRig({ assembled: false, onEvent: (t, d) => this.onRig(t, d), groundY: (x, z, y) => g.world.groundY(x, z, y) }); this.preRig = null; this.rig.root.visible = true;   /* [C] the boss made while chapter 5 loaded (G.prebuildTalosLair) */
      this.rig.turnRate = 6; g.scene.add(this.rig.root); this.rig.root.position.copy(this.P(0, -8)); this.rig.face(0, true);
      this.jammer = new Jammer(this, this.P(-(this.arena.rx - 3.5), 2));
      this.phase = 'intro';
      if (opts.skipIntro) { this.rig.finishAssembly(); this.beginA(); } else this.intro();
      return this;
    }
    // ---------------------------------------------------------------- per-frame (also during cutscenes / dialogue)
    update(dt) { super.update(dt); if (this.active) this.frame(dt); }
    syncOnly(dt) { super.syncOnly(dt); if (this.active) this.frame(dt); }
    frame(dt) {
      const g = this.game; this.t += dt;
      for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if ((t.t -= dt) <= 0) { this.timers.splice(i, 1); t.fn(); } }
      if (this.rig && !this.boss) this.rig.update(dt, 0);
      this.fxs.update(dt); if (this.jammer) this.jammer.update(dt); if (this.dat) this.dat.update(dt);
      if (this.lair) this.lairTick(dt);   /* [C] flesh room: pulsing lumps, soul wisps, the merge */
      this.updateCine(dt);
      if (this.camDrive && g.cutscene.active) this.camDrive(dt);
      this.hud.update(dt);
    }
    tick(dt) {
      const g = this.game, B = this.boss; if (this.paused || this.done || !B) return;
      if (this.phase === 'A' || this.phase === 'press') {
        this.aT += dt;
        if (!this.found && (this.aT > 9 || g.player.pos.distanceTo(this.jammer.pos) < 6)) this.discover();
        if (this.found && this.jammer.state !== 'destroyed') this.jammerPrompt();
        if (this.phase === 'A' && B.hp <= B.max * 0.66) { this.phase = 'jamDestroy'; this.jammerDestroyedScene(); return; }
        if (this.phase === 'press' && ((this.pressT += dt) > 10 || this.teamLow())) { this.phase = 'finisher'; this.finisherScene(); return; }
      }
      if (g.player.hp < g.player.maxHp * 0.3 && (this._lowHintT = (this._lowHintT || 0) - dt) <= 0) { this._lowHintT = 14; g.ui.hint('Máu thấp! Lùi lại, né vòng đỏ và chờ thời cơ.'); }
    }
    clearTelegraphs() { for (const f of this.fx) { if (f.dispose) f.dispose(); if (f.rig) f.rig.dispose(); } this.fx = []; } // fight fx freeze during cutscenes
    teamLow() { const P = this.game.player, hs = this.entities.filter(e => e.team === 'hero' && !e.passive); const cur = hs.reduce((a, e) => a + (e.downed ? 0 : Math.max(0, e.hp)), 0) + P.hp, max = hs.reduce((a, e) => a + e.max, 0) + P.maxHp; return P.hp <= P.maxHp * 0.3 || cur <= max * 0.35; }
    moveLabel(m) { this.hud.move(m); }
    lowHpWarning() { if (this.lowWarned) return; this.lowWarned = true; const g = this.game; g.ui.questBanner('CẢNH BÁO', 'T-A.L.O.S. QUÁ TẢI — máu dưới 25%, đòn đánh mạnh và nhanh hơn!', false); this.hud.vignette(2.5); g.audio.play('roar'); }
    impact(p, r, shake) { const g = this.game, F = this.fxs; F.ring(p, r, '#ffb060', 0.5, { w: 0.25 }); F.dust(p.clone(), 12, r); F.sparks(p.clone().add(V3(0, 0.4, 0)), 14, '#ffd27a', 6, 0.6); if (g.cameraShake && shake) g.cameraShake(shake, 0.45); C.hitstop(0.05); }
    // ---------------------------------------------------------------- player death redirected to our retry (no respawn teleport)
    patchPlayer(on) {
      const g = this.game, W = g.weapons, PC = W.playerC;
      if (on && !this._patched) {
        this._patched = { onZero: PC.onZero }; const self = this;
        W.onPlayerDamaged = function (res) { const P = g.player; if (res.dmg > 0 && !res.blocked) { if (P.char && P.char.root.visible) { P.char.trigger('hit'); P.char.flash(); } if (self.dat && self.dat.active) { self.dat.rig.trigger('hit', 0.3); self.dat.rig.flash(); } g.audio.play('hurt'); g.ui.damageFlash(); } if (P.hp <= 0) self.playerDown(); };
        PC.onZero = () => this.playerDown();
      } else if (!on && this._patched) { delete W.onPlayerDamaged; PC.onZero = this._patched.onZero; this._patched = null; }
    }
    playerDown() {
      const g = this.game; if (this.failed || !this.active || this.done) return; this.failed = true; this.paused = true; g.projectiles.clear(); this.clearTelegraphs(); g.audio.play('lose');
      this.hpAtDeath = this.boss ? this.boss.hp : null;
      const b = this.phase === 'B', h2 = document.querySelector('#loseBox h2'); if (h2) h2.textContent = b ? 'ĐẠT BỊ HẠ GỤC' : 'DÔN BỊ HẠ GỤC';
      g.ui.combatLost(() => { this.failed = false; this.retry(); }, b ? 'Thử lại: Đạt & Sơn vs MR. X – T-A.L.O.S.' : 'Thử lại trận MR. X – T-A.L.O.S. từ checkpoint.');
    }
    checkpoint() { const B = this.boss; this.ck = { phase: this.phase, hp: B.hp, uses: this.jammer.uses, jamDead: this.jammer.state === 'destroyed', player: this.game.player.pos.clone(), yaw: this.game.player.bodyYaw }; }
    retry() {
      const g = this.game, B = this.boss, ck = this.ck; if (!B || !ck) return;
      g.projectiles.clear(); this.timers = [];
      // retry keeps most of the damage already dealt (only 12 % of the bar comes back)
      B.stopSkills(); B.hp = this.hpAtDeath != null ? Math.min(ck.hp, this.hpAtDeath + B.max * 0.12) : ck.hp; B.setAI('detect', 1.6); B.exposedT = 0; B.hits = []; B.pos.copy(this.P(0, -8)); B.yaw = 0; B.rig.face(0, true);
      for (const e of this.entities) if (e.team === 'hero') { e.downed = false; e.passive = false; e.hp = e.max; if (e.rig) e.rig.kneel = false; }
      if (!ck.jamDead) this.jammer.restore(ck.uses);
      g.player.teleport(ck.player, ck.yaw); g.player.hp = g.player.maxHp; g.player.invuln = 1.5;
      this.phase = ck.phase; this.aT = 0; this.pressT = 0; this.paused = false; this.hudDirty = true;
      g.ui.questBanner('THỬ LẠI', 'MR. X – T-A.L.O.S.', false);
    }
    // ---------------------------------------------------------------- cinematic actors (plain rigs, not fighters)
    makeChar(id) {
      const spec = id === 'chon' ? 'chon2' : id, c = new G.Character(spec, { name: { don: 'Dôn', nhon: 'Nhôn', chon: 'Chôn' }[id] });
      c.setArmor && c.setArmor('diamond'); if (id === 'nhon') { c.setWeapon(G.I.DIAMOND_SWORD); c.setShield && c.setShield('diamond'); } else c.setWeapon(G.I.BOW); return c;
    }
    actor(key, rig, pos, yaw, o) {
      o = o || {}; if (this.cine[key]) this.cine[key].rig.dispose();
      const y = o.fixed ? pos.y : this.game.world.groundY(pos.x, pos.z, pos.y + 4);
      rig.root.position.set(pos.x, y, pos.z); rig.face(yaw || 0, true); this.game.scene.add(rig.root); if (rig.setNameVisible) rig.setNameVisible(false);
      return (this.cine[key] = { rig, pos: V3(pos.x, y, pos.z), goal: null, speed: o.speed || 3, fixed: !!o.fixed, fly: null });
    }
    flyIn(key, to, dur, onLand) { const a = this.cine[key]; a.fixed = true; a.fly = { from: a.pos.clone(), to: to.clone(), t: 0, dur, onLand }; }
    clearCine(keys) { for (const k of keys || Object.keys(this.cine)) { const a = this.cine[k]; if (a) { a.rig.dispose(); delete this.cine[k]; } } }
    updateCine(dt) {
      const g = this.game;
      for (const k in this.cine) {
        const a = this.cine[k]; let sp = 0;
        if (a.fly) { const f = a.fly; f.t += dt; const e = ease(Math.min(1, f.t / f.dur)); a.pos.lerpVectors(f.from, f.to, e); if (Math.random() < 0.5) this.fxs.sparks(a.pos.clone().add(V3(0, 1.2, 0)), 1, k === 'son' ? '#e070ff' : '#7ff6ff', 1, 0.4); if (f.t >= f.dur) { a.fly = null; a.fixed = false; this.fxs.ring(a.pos, 3.5, k === 'son' ? '#e070ff' : '#55e8ff', 0.7); g.audio.play('quake'); g.cameraShake && g.cameraShake(0.2, 0.3); if (f.onLand) f.onLand(); } }
        else if (a.goal) { const dx = a.goal.x - a.pos.x, dz = a.goal.z - a.pos.z, d = Math.hypot(dx, dz); if (d > 0.2) { const s = Math.min(d, a.speed * dt); a.pos.x += dx / d * s; a.pos.z += dz / d * s; a.rig.face(Math.atan2(dx, dz)); sp = a.speed; } else a.goal = null; }
        if (!a.fixed) a.pos.y += (g.world.groundY(a.pos.x, a.pos.z, a.pos.y + 2) - a.pos.y) * Math.min(1, dt * 10);
        a.rig.root.position.copy(a.pos); a.rig.update(dt, sp);
      }
    }
    orbitCam(center, r, h, speed, a0) { let a = a0 || 0; return dt => { a += speed * dt; const c = this.game.cutscene.cam; c.pos.set(center.x + Math.sin(a) * r, center.y + h, center.z + Math.cos(a) * r); c.look.set(center.x, center.y + h * 0.55, center.z); }; }
    // assembly camera: follows the build stage by stage (smoothed), orbits for the boss intro
    asmCam(bp) {
      const R = this.rig, cam = this.game.cutscene.cam, P = (x, y, z) => V3(bp.x + x, bp.y + y, bp.z + z); let orbit = 0.3;
      return dt => {
        const t = R.asmT == null ? ASM_END : R.asmT; let pos, look;
        if (t < 1.4) { pos = P(1.4, 2.5, 4.0); look = P(0, 2.0, 0); }
        else if (t < 3.6) { pos = P(6.5, 2.2, 7.5); look = P(0, 2.4, 0); }
        else if (t < 5.3) { pos = P(-4.0, 5.4, 8.5); look = P(0, 4.4, 0); }
        else if (t < 7.3) { pos = P(-9.0, 4.4, 8.5); look = P(-2.2, 3.2, 0); }
        else if (t < 8.9) { pos = P(4.0, 7.6, -6.5); look = P(0, 5.4, 0); }
        else if (t < 10.3) { pos = P(1.2, 1.4, 7.4); look = P(0, 4.8, 0); }
        else { orbit += dt * 0.55; pos = P(Math.sin(orbit) * 10.5, 4.6, Math.cos(orbit) * 10.5); look = P(0, 4.2, 0); }
        const k = Math.min(1, dt * 2.6); cam.pos.lerp(pos, k); cam.look.lerp(look, k);
      };
    }
    // ---------------------------------------------------------------- rig events → VFX / audio
    onRig(type, d) {
      const g = this.game, R = this.rig, F = this.fxs; if (!R || !F) return;
      const vol = (ev, v) => { if (g.audio._play) g.audio._play(ev, { vol: v }); else g.audio.play(ev); };
      if (R._fType === 'talosMonster' && (type === 'malfunction' || type === 'swap' || type === 'pop')) {   /* [C] Tillagemon defeat: no armour sparks / flashes, wet bursts instead */
        if (type === 'pop') { const p = R.corePos().add(V3(0, -0.4, 0)); F.dust(p, 8, 2, '#3a0a10'); F.smoke(p, 5, '#2a0608', 1.6); vol('bullet_impact_flesh', 0.5); }
        return;
      }
      switch (type) {
        case 'assembleStart': F.ring(R.wpos(), 3, '#ff3a20', 1.2); g.audio.play('magic'); break;
        case 'clank': { const p = d.getWorldPosition(V3()); F.sparks(p, 8, '#ffd27a', 4, 0.5); vol('hitArmor', 0.8); break; }
        case 'lock': { if (d) { const p = d.getWorldPosition(V3()); F.sparks(p, 12, '#fff2b0', 5, 0.5); F.flash(p, 0.6, '#ffffff', 0.15); } g.audio.play('reloadDone'); g.cameraShake && g.cameraShake(0.06, 0.12); break; }
        case 'power': F.ring(R.wpos(), 5.5, '#ff3a20', 1.0, { w: 0.3 }); F.flash(R.corePos(), 1.4, '#ff5a3a', 0.6); g.audio.play('songhoa'); break;
        case 'laugh': g.audio.play('roar'); this.hud.title('MR. X – T-A.L.O.S.', 'HÌNH THÁI GIÁP · PHẦN IV', 2.6); break;
        case 'step': { const p = R.footPos(d); p.y = R.root.position.y + 0.1; F.dust(p, 5, 1.6); const dd = g.player.pos.distanceTo(p); if (dd < 24) { if (g.cameraShake) g.cameraShake(0.05 * (1 - dd / 24) + 0.02, 0.15); vol('slam', 0.08 + 0.3 * (1 - dd / 24)); } break; }
        case 'malfunction': F.sparks(R.headPos(), 16, '#ffd27a', 5, 0.6); F.smoke(R.wpos(R.bones.torso).add(V3(0, 1.5, 0)), 8, '#2a2a2e', 2); g.audio.play('guardBreak'); break;
        case 'swap': F.flash(R.wpos(R.bones.torso).add(V3(0, 1.8, 0)), 1.8, '#ffffff', 0.3); F.smoke(R.wpos(R.bones.torso).add(V3(0, 1.6, 0)), 10, '#3a3a3e', 2.5); break;
        case 'pop': F.sparks(R.wpos(R.bones.torso).add(V3(0, 1.8, 0)), 18, '#ffb04a', 7, 0.7); g.audio.play('explode'); g.cameraShake && g.cameraShake(0.15, 0.3); break;
        case 'debrisHit': if (R._fType === 'talosMonster') break; F.dust(d, 3, 1); vol('hitArmor', 0.45); break;   /* [C] Tillagemon: the old plates are invisible, no dust / clank where they land */
        case 'mrxLanded': F.dust(R.wpos(), 12, 3); g.audio.play('slam'); break;
        case 'slime': F.dust(d.clone(), 9, 2.4, '#3a0a10'); F.smoke(d.clone(), 4, '#4a0c14', 1.0); F.ring(d, 2.4, '#b01828', 0.5, { w: 0.3 }); vol('slam', 0.45); break;   /* [C] Tillagemon pitchfork / hand hits the floor (bosses_h2.js F2b) */
      }
    }
    // ---------------------------------------------------------------- 1. re-encounter + 2. transformation
    intro() {
      if (this.rig && this.rig._fType === 'talosMonster') return this.introFlesh();   /* [C] 26/11 Tillagemon: flesh + corpses scene (below); ?oldtalos keeps this armour build */
      const g = this.game, R = this.rig, bp = R.root.position.clone(), P0 = this.P(0, 9), look = h => [bp.x, bp.y + h, bp.z];
      g.player.teleport(P0, Math.PI); if (g.player.char) g.player.char.root.visible = true;
      this.actor('nhon', this.makeChar('nhon'), this.P(-2.6, 10), Math.PI); this.actor('chon', this.makeChar('chon'), this.P(2.6, 10.5), Math.PI);
      const laugh = () => { R.mxPose.laugh = 1; this.later(1.6, () => { if (R.asmT == null) R.mxPose.laugh = 0; }); g.audio.play('roar'); };
      g.cutscene.play([
        { cam: { pos: [P0.x + 3, P0.y + 3, P0.z + 6], look: look(2) } },
        { cam: { pos: [bp.x + 1.8, bp.y + 2.5, bp.z + 5], look: look(2.1) }, dur: 2.0 },
        { say: [
          { s: 'mrx', t: 'Tụi bay... hôm nay sẽ phải nhận lấy cái kết!' },
          { s: 'don', t: 'Ủa, lại là mày à?' },
          { s: 'nhon', t: 'Lần trước bị đánh rồi mà vẫn chưa chừa?' },
          { s: 'chon2', t: 'Mày thử lại xem lần này tao có kill được mày không!' },
          { fn: laugh },
          { s: 'mrx', t: 'HAHAHAHA! Lần này chúng mày không thể thắng dễ dàng như trước đâu!' }
        ] },
        { fx: () => { R.mxPose.laugh = 0; R.assemble(1); this.camDrive = this.asmCam(bp); } },
        { wait: ASM_END + 0.4 },
        { fx: () => { this.camDrive = null; } },
        { cam: { pos: [P0.x + 2.2, P0.y + 2.4, P0.z + 4.2], look: look(4.6) } },
        { say: [
          { s: 'don', t: 'Ủa... cái gì vậy trời?' },
          { s: 'nhon', t: 'Nó vừa thay nguyên cái người luôn à?' },
          { s: 'chon2', t: 'Thôi đừng nói nữa, chuẩn bị đánh đi!' }
        ] }
      ], () => { this.camDrive = null; this.beginA(); });
    }
    // [C] ---------------------------------------------------------- 1b. Tillagemon transformation (26/11, user scene + art pass): Mr. X's
    // [C] room is slimy with flesh, sinew and corpses; he walks out, talks, summons the souls of the dead and pulls every flesh lump into
    // [C] one mass that rises as the boss (bosses_h2.js F2b). Survival-horror mood while the cutscene runs (low-key light, red fog,
    // [C] grade / vignette / grain overlay, small cuts). Every state change sits in an idempotent fx step (Enter-skip runs them all).
    introFlesh() {   /* [C] */
      const g = this.game, R = this.rig, P0 = this.P(0, 9), M = this.P(0, -4), from = this.P(0.4, -16.5);
      g.player.teleport(P0, Math.PI); if (g.player.char) g.player.char.root.visible = true;
      this.actor('nhon', this.makeChar('nhon'), this.P(-2.6, 10), Math.PI); this.actor('chon', this.makeChar('chon'), this.P(2.6, 10.5), Math.PI);
      R.root.visible = false; R.root.position.copy(M); R.face(0, true); R.lookYaw = 0;
      const L = (this.lair && this.lair.pre && this.lair.M.distanceTo(M) < 0.5) ? this.lair : this.buildLair(M); this.lairMood(true);   /* [C] 26/11 already built when chapter 5 started (G.prebuildTalosLair): no freeze here */
      const stand = M.clone().add(V3(0, 0, 1.4)), cp = (L.corpses[0] && L.corpses[0].pos) || M.clone().add(V3(-4, 0, -2));
      this.actor('mrxW', new G.GlbRig('MrX_Phase1', { name: 'Mr. X', scale: 0.9, height: 3.0, brighten: 0.45 }), from, 0, { speed: 1.7 });
      const C3 = a => [a.x, a.y, a.z], at = (p, x, y, z) => [p.x + x, p.y + y, p.z + z];
      // camera helpers: breathing sway on every shot, follow / tilt / handheld drives
      const drive = fn => dt => { const c = g.cutscene.cam; fn(c, dt); };
      const lowFollow = drive((c, dt) => { const a = this.cine.mrxW; if (!a) return; const p = a.pos, k = Math.min(1, dt * 2.4); c.pos.lerp(V3(p.x - 1.1, p.y + 0.45, p.z + 3.6), k); c.look.lerp(V3(p.x, p.y + 2.25, p.z), k); });
      const laugh = () => { const a = this.cine.mrxW; if (a && a.rig.trigger) a.rig.trigger('laugh', 1.6); this.lairSound('boss_mrx_roar_cine', 0.55); };
      const ots = [P0.x + 0.75, P0.y + 1.95, P0.z + 1.7], otsL = at(stand, 0, 1.75, 0);   // over Dôn's shoulder toward Mr. X
      g.cutscene.play([
        // slow reveal: a corpse close-up, pulled back to the wide room
        { cam: { pos: at(cp, 1.3, 0.55, 1.5), look: at(cp, 0, 0.25, 0) } },
        { wait: 0.6 },
        { cam: { pos: at(M, -6.5, 4.2, 10.5), look: at(M, 0, 0.6, -4) }, dur: 3.6 },
        { wait: 0.4 },
        // Mr. X walks out of the dark: low angle, face caught by the flickering lamp
        { fx: () => { const a = this.cine.mrxW; if (a && !(this.lair && this.lair.arrived)) a.goal = stand.clone(); if (a && !(this.lair && this.lair.arrived)) { const c = g.cutscene.cam; c.pos.set(a.pos.x - 1.1, a.pos.y + 0.45, a.pos.z + 3.6); c.look.set(a.pos.x, a.pos.y + 2.25, a.pos.z); } this.camDrive = lowFollow; } },
        { wait: 4.2 },
        { fx: () => { this.camDrive = null; } },
        { cam: { pos: at(stand, 2.6, 1.2, 6.2), look: at(stand, 0, 1.6, 0) } },
        { cam: { pos: at(stand, 2.2, 1.3, 5.4), look: at(stand, 0, 1.7, 0) }, dur: 4.0 },
        { fx: () => { this.camDrive = null; if (this.lair) this.lair.arrived = true; const a = this.cine.mrxW; if (a) { a.goal = null; a.pos.copy(stand); a.rig.face(0, true); } } },
        { cam: { pos: at(stand, 1.0, 1.55, 4.6), look: at(stand, 0, 1.85, 0) } },
        { cam: { pos: at(stand, 0.7, 1.7, 3.4), look: at(stand, 0, 1.95, 0) }, dur: 1.2 },
        { say: [{ s: 'mrx', t: 'Tụi bay... hôm nay sẽ phải nhận lấy cái kết!' }] },
        { cam: { pos: ots, look: otsL } },
        { say: [
          { s: 'don', t: 'Ủa, lại là mày à?' },
          { s: 'nhon', t: 'Lần trước bị đánh rồi mà vẫn chưa chừa?' },
          { s: 'chon2', t: 'Mày thử lại xem lần này tao có kill được mày không!' }
        ] },
        { cam: { pos: at(stand, -0.6, 0.9, 2.6), look: at(stand, 0, 2.15, 0) } },
        { wait: 0.5 },
        { say: [{ fn: laugh }, { s: 'mrx', t: 'HAHAHAHA! Lần này chúng mày không thể thắng dễ dàng như trước đâu!' }] },
        { cam: { pos: at(M, 7.5, 3.4, 7.5), look: at(M, -1, 0.8, -3) } },
        { cam: { pos: at(M, 6.2, 3.0, 6.0), look: at(M, -1, 0.8, -3) }, dur: 2.2 },
        { say: [{ s: 'mrx', t: 'Nhìn quanh đi. Đống thịt với đám xác này... tao nuôi chúng cho ngày hôm nay đấy.' }] },
        { cam: { pos: at(stand, 0.4, 1.1, 2.9), look: at(stand, 0, 2.05, 0) } },
        { wait: 0.7 },
        { say: [{ s: 'mrx', t: 'Hỡi những linh hồn dưới chân tao... trỗi dậy! Hợp lại thành MỘT với tao!' }] },
        // summon: souls rise from the corpses
        { cam: { pos: at(M, -5.5, 1.2, 6.5), look: at(stand, 0, 1.8, 0) } },
        { fx: () => this.lairSummon() },
        { cam: { pos: at(M, -4.2, 1.6, 5.2), look: at(stand, 0, 2.0, 0) }, dur: 2.9 },
        // merge: two cuts, handheld shake that builds up
        { fx: () => { this.lairMerge(); this.camDrive = this.lairShake(at(M, 2.5, 2.4, 11), at(M, 0, 1.2, 0), 0.02, 0.12); } },
        { wait: 2.0 },
        { fx: () => { this.camDrive = this.lairShake(at(M, -2.2, 1.0, 6.0), at(M, 0, 1.4, 0), 0.08, 0.3); } },
        { wait: 1.9 },
        // a beat of darkness, then the flash and the reveal: low on the claws, tilt up to the head
        { fade: 'out', dur: 0.35 },
        { wait: 0.45 },
        { fx: () => { this.lairReveal(); this.camDrive = this.lairTilt(M); } },
        { fade: 'in', dur: 0.25 },
        { wait: 3.0 },
        { fx: () => { this.lairSettle(); this.camDrive = null; } },
        { cam: { pos: [P0.x - 0.9, P0.y + 1.9, P0.z + 1.5], look: at(M, 0, 2.2, 0) } },
        { say: [
          { s: 'don', t: 'Ủa... cái gì vậy trời?' },
          { s: 'nhon', t: 'Nó vừa thay nguyên cái người luôn à?' },
          { s: 'chon2', t: 'Thôi đừng nói nữa, chuẩn bị đánh đi!' }
        ] }
      ], () => { this.lairReveal(); this.lairSettle(); this.camDrive = null; this.beginA(); });
    }
    lairSound(ev, v) { const a = this.game.audio; if (a.play !== Object.getPrototypeOf(a).play) return; if (a._play) a._play(ev, { vol: v }); else a.play(ev); }   /* [C] quiet existing clips; silent while Enter-skip runs the fx steps (play is muted then) */
    lairShake(pos, look, a0, a1) {   /* [C] handheld camera: shake amplitude grows a0 -> a1 over ~2 s */
      const P = V3(...pos), Lk = V3(...look); let t = 0;
      return dt => { t += dt; const c = this.game.cutscene.cam, a = a0 + (a1 - a0) * Math.min(1, t / 2), n = s => Math.sin(t * s) * 0.6 + Math.sin(t * s * 2.3 + 1) * 0.4;
        c.pos.set(P.x + n(5.1) * a, P.y + n(6.3) * a, P.z + n(4.4) * a * 0.5); c.look.set(Lk.x + n(3.7) * a * 1.5, Lk.y + n(4.9) * a * 1.5, Lk.z); P.z -= dt * 0.35; };
    }
    lairTilt(M) {   /* [C] reveal: low on the front claws, slow tilt up to the head, slight dolly back */
      let t = 0; const head = () => { const m = this.rig && this.rig._fModel, h = m && m.anchor && m.anchor.head; return h ? h.getWorldPosition(V3(0, 0, 0)) : M.clone().add(V3(0, 3, 1.5)); };
      return dt => { t += dt; const c = this.game.cutscene.cam, k = smooth(Math.min(1, t / 2.6)), hp = head();
        c.pos.set(M.x + 1.4 + 0.4 * k, M.y + 0.35 + 1.5 * k, M.z + 5.4 + 1.3 * k); c.look.set(M.x + 0.2, M.y + 0.3 + (hp.y - M.y - 0.3) * k, M.z + 2.2 - (2.2 - (hp.z - M.z)) * k); };
    }
    // [C] procedural noise (value noise + fBm) for the flesh shapes, colours and the canvas maps
    _vn(x, y, z) {   /* [C] */
      const h = (i, j, k) => { let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), s = q => q * q * (3 - 2 * q), u = s(x - xi), v = s(y - yi), w = s(z - zi), l = (a, b, q) => a + (b - a) * q;
      return l(l(l(h(xi, yi, zi), h(xi + 1, yi, zi), u), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v), l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
    }
    _fbm(x, y, z, o) { let a = 0.5, f = 1, s = 0; for (let i = 0; i < (o || 4); i++) { s += a * this._vn(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return s; }   /* [C] ~0..0.94 */
    // [C] one flesh lump: 1-4 overlapping noise-displaced icospheres merged in one geometry; maroon -> pink-red vertex colours with
    // [C] dark purple veins; smooth normals; flat underside (it sits on the floor / a wall along local +Y)
    fleshGeo(rnd, nb) {   /* [C] */
      const parts = [], col = new THREE.Color(), deep = new THREE.Color(0.2, 0.012, 0.04), pink = new THREE.Color(0.62, 0.16, 0.2), vein = new THREE.Color(0.09, 0.008, 0.08), v = V3(0, 0, 0);
      for (let b = 0; b < nb; b++) {
        const r = b ? 0.45 + rnd() * 0.4 : 1, off = b ? V3((rnd() - 0.5) * 1.3, (rnd() - 0.3) * 0.5, (rnd() - 0.5) * 1.3) : V3(0, 0, 0);
        const geo = new THREE.IcosahedronGeometry(1, 8), p = geo.attributes.position, n = p.count, c = new Float32Array(n * 3);
        const o1 = rnd() * 50, o2 = rnd() * 50, o3 = rnd() * 50;
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(p, i).normalize();
          const d = 1 + 0.42 * (this._fbm(v.x * 1.5 + o1, v.y * 1.5, v.z * 1.5, 3) - 0.45) + 0.07 * (this._vn(v.x * 7 + o2, v.y * 7, v.z * 7) - 0.5);
          v.multiplyScalar(d * r); v.y *= 0.74; v.add(off); if (v.y < -0.4) v.y = -0.4 + (v.y + 0.4) * 0.12;
          p.setXYZ(i, v.x, v.y, v.z);
          const t = Math.pow(this._fbm(v.x * 1.8 + o2, v.y * 1.8, v.z * 1.8, 3) / 0.9, 1.6), rid = Math.abs(this._fbm(v.x * 2.6 + o3, v.y * 2.6, v.z * 2.6, 3) - 0.46);
          col.copy(deep).lerp(pink, Math.min(1, t * 1.3)); if (rid < 0.035) col.lerp(vein, 1 - rid / 0.035);
          c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.computeVertexNormals();
        const nr = geo.attributes.normal, acc = new Map(), key = i => Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
        for (let i = 0; i < n; i++) { const k = key(i), s = acc.get(k) || [0, 0, 0]; s[0] += nr.getX(i); s[1] += nr.getY(i); s[2] += nr.getZ(i); acc.set(k, s); }
        for (let i = 0; i < n; i++) { const s = acc.get(key(i)), l = Math.hypot(s[0], s[1], s[2]) || 1; nr.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); }
        const uv = geo.attributes.uv;   // box-projected UVs: no star-shaped pinch of the sphere poles in the vein maps
        for (let i = 0; i < n; i++) { const ax = Math.abs(nr.getX(i)), ay = Math.abs(nr.getY(i)), az = Math.abs(nr.getZ(i)), X = p.getX(i) * 0.7, Y = p.getY(i) * 0.7, Z = p.getZ(i) * 0.7; if (ay >= ax && ay >= az) uv.setXY(i, X, Z); else if (ax >= az) uv.setXY(i, Z, Y); else uv.setXY(i, X, Y); }
        parts.push(geo);
      }
      const out = new THREE.BufferGeometry(), cat = name => { const sz = parts[0].attributes[name].itemSize, arr = new Float32Array(parts.reduce((a, q) => a + q.attributes[name].array.length, 0)); let o = 0; for (const q of parts) { arr.set(q.attributes[name].array, o); o += q.attributes[name].array.length; } return new THREE.BufferAttribute(arr, sz); };
      for (const nm of ['position', 'normal', 'color', 'uv']) out.setAttribute(nm, cat(nm));
      for (const q of parts) q.dispose();
      out.computeBoundingSphere(); return out;
    }
    // [C] canvas maps: vein normal map, glowing vein emissive map, floor blood decals (pool / splatter / smear)
    lairTextures(L) {   /* [C] */
      const mk = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h); fn(im.data, w, h); x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); L.texs.push(t); return t; };
      const S = 128, hgt = new Float32Array(S * S), vein = new Float32Array(S * S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = x / S * 6.283, b = y / S * 6.283, px = Math.cos(a) * 1.3, pz = Math.sin(a) * 1.3, py = Math.cos(b) * 1.3, pw = Math.sin(b) * 1.3;
        const rid = Math.abs(this._fbm(px + 3, py + pw * 0.7, pz + 5, 3) - 0.46), vv = Math.max(0, 1 - rid / 0.05); vein[y * S + x] = vv; hgt[y * S + x] = this._fbm(px * 2 + 9, py * 2, pz * 2 + pw, 3) * 0.6 - vv * 0.5; }
      L.nrm = mk(S, S, (d, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const H = (i, j) => hgt[((j + h) % h) * w + ((i + w) % w)], dx = (H(x + 1, y) - H(x - 1, y)) * 4, dy = (H(x, y + 1) - H(x, y - 1)) * 4, l = Math.hypot(dx, dy, 1), o = (y * w + x) * 4; d[o] = (-dx / l * 0.5 + 0.5) * 255; d[o + 1] = (-dy / l * 0.5 + 0.5) * 255; d[o + 2] = (1 / l * 0.5 + 0.5) * 255; d[o + 3] = 255; } });
      L.glow = mk(S, S, (d, w, h) => { for (let i = 0; i < w * h; i++) { const q = vein[i], o = i * 4; d[o] = 255 * q; d[o + 1] = 60 * q; d[o + 2] = 50 * q; d[o + 3] = 255; } });
      for (const t of [L.nrm, L.glow]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); }
      const D = 192, blood = (d, w, h, kind) => {
        const drops = []; for (let i = 0; i < (kind === 2 ? 26 : 16); i++) drops.push([Math.random(), Math.random(), 0.01 + Math.random() * 0.035]);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const u = x / w - 0.5, v = y / h - 0.5, o = (y * w + x) * 4; let a = 0, dk = 0;
          if (kind === 3) { const edge = 0.28 + 0.12 * (this._fbm(u * 3 + 7, 0.3, v * 0.6, 3) - 0.45), streak = this._fbm(u * 2, v * 26, 1.7, 2); a = (Math.abs(v) < edge * (0.55 + 0.6 * (u + 0.5)) && Math.abs(u) < 0.47 ? 1 : 0) * (0.45 + 0.55 * streak); dk = streak; }
          else { const r = Math.hypot(u, v) * 2, ang = Math.atan2(v, u), e = (kind === 2 ? 0.42 : 0.72) + 0.28 * (this._fbm(Math.cos(ang) * 2 + kind, Math.sin(ang) * 2, 0.5, 4) - 0.45); a = r < e ? Math.min(1, (e - r) * 12) : 0; dk = 1 - Math.min(1, r / Math.max(0.1, e));
            for (const [dx, dy, rr] of drops) { const q = Math.hypot(x / w - dx, y / h - dy); if (q < rr && Math.hypot(dx - 0.5, dy - 0.5) > 0.2) { a = Math.max(a, Math.min(1, (rr - q) * 80)); } } }
          d[o] = 40 + 70 * (1 - dk); d[o + 1] = 2 + 6 * (1 - dk); d[o + 2] = 6 + 8 * (1 - dk); d[o + 3] = 255 * a * 0.95;
        } };
      L.decalTex = [1, 2, 3].map(k => mk(D, D, (d, w, h) => blood(d, w, h, k)));
      L.dot = mk(32, 32, (d, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 15.5, y - 15.5) / 16, o = (y * w + x) * 4, a = Math.max(0, 1 - r); d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = 255 * a * a; } });
    }
    buildLair(M) {   /* [C] flesh lumps (floor, walls, ceiling), sinew, slime strings, blood decals, posed corpses, spores, low-key lights */
      this.clearLair();
      const g = this.game, W = g.world, grp = new THREE.Group(); grp.name = 'talosLair'; g.scene.add(grp);
      const L = this.lair = { grp, lumps: [], tendrils: [], strings: [], wisps: [], corpses: [], mats: [], geos: [], texs: [], M: M.clone(), mass: null, r: 0, t: 0, absorbed: 0, lights: [] };
      let seed = 911; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      this.lairTextures(L);
      const phys = (o) => { const m = new THREE.MeshPhysicalMaterial(Object.assign({ vertexColors: true, roughness: 0.36, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.15, sheen: 0.5, sheenColor: new THREE.Color('#ff5a6a'), sheenRoughness: 0.45, normalMap: L.nrm, normalScale: new THREE.Vector2(0.7, 0.7), emissive: new THREE.Color('#ff2418'), emissiveMap: L.glow, emissiveIntensity: 0.12 }, o || {})); L.mats.push(m); return m; };
      const flesh = [phys(), phys({ color: new THREE.Color(0.85, 0.72, 0.9) }), phys({ color: new THREE.Color(1, 0.85, 0.8) })];
      const geos = []; for (let i = 0; i < 7; i++) { const q = this.fleshGeo(rnd, 1 + (i % 4)); geos.push(q); L.geos.push(q); }
      const up = V3(0, 1, 0), C = this.C;
      const lump = (pos, s, n, kind) => {   // n = surface normal (local +Y of the lump goes along it)
        const o = new THREE.Mesh(geos[Math.floor(rnd() * geos.length)], flesh[Math.floor(rnd() * flesh.length)]);
        const sc = kind === 'floor' ? V3(s, s * (0.75 + rnd() * 0.35), s * (0.8 + rnd() * 0.4)) : V3(s * 1.3, s * 0.3, s * (1 + rnd() * 0.4)); o.scale.copy(sc);
        o.quaternion.setFromUnitVectors(up, n || up).multiply(new THREE.Quaternion().setFromAxisAngle(up, rnd() * 6.28));
        o.position.copy(pos); grp.add(o);
        const q = { mesh: o, home: o.position.clone(), q0: o.quaternion.clone(), sc, s, kind, pulse: rnd() < 0.4, ps: 1.2 + rnd() * 1.6, ph: rnd() * 6.28, fly: null };
        L.lumps.push(q); return q;
      };
      const near = (x, z) => Math.hypot(x - M.x, z - M.z) < 2.8 || (Math.abs(x - C.x) < 1.7 && z < M.z + 1 && z > C.z - 18);
      // floor lumps, deeper half of the hall (the team stands at +9)
      for (let i = 0, n = 0; i < 500 && n < 34; i++) {
        const x = C.x + (rnd() - 0.5) * 32, z = C.z - 19 + rnd() * 22; if (near(x, z)) continue;
        const s = 0.45 + Math.pow(rnd(), 1.5) * 1.25; lump(V3(x, this.gy(x, z) + 0.36 * s, z), s, up, 'floor'); n++;
      }
      // walls / pillars / ceiling: voxel raycasts from the centre (the hall shell is made of blocks)
      const solid = b => W.solidLUT[b], hits = [];
      for (let i = 0; i < 140 && hits.length < 18; i++) {
        const ang = rnd() * 6.283, dx = Math.sin(ang), dz = Math.cos(ang), y0 = M.y + 0.4 + rnd() * 5.5, h = W.raycast(M.x, y0, M.z, dx, 0, dz, 48, solid);
        if (!h || h.dist < 3 || (dz > 0.6 && h.dist > 10)) continue;   // nothing on the wall behind the team
        const nrm = V3(h.nx, h.ny, h.nz); if (nrm.lengthSq() < 0.5) continue;
        hits.push(lump(V3(M.x + dx * h.dist, y0, M.z + dz * h.dist).addScaledVector(nrm, 0.04), 0.9 + rnd() * 1.4, nrm, 'wall'));
      }
      const ceil = [];
      for (let i = 0; i < 30 && ceil.length < 8; i++) {
        const x = C.x + (rnd() - 0.5) * 26, z = C.z - 18 + rnd() * 18, y0 = this.gy(x, z) + 1, h = W.raycast(x, y0, z, 0, 1, 0, 20, solid);
        if (!h) continue; ceil.push(lump(V3(x, y0 + h.dist - 0.1, z), 0.8 + rnd() * 1.1, V3(0, -1, 0), 'ceil'));
      }
      L.hitsWall = hits.length; L.hitsCeil = ceil.length;
      // heaps: smaller lumps piled on the bigger floor lumps
      for (const q of L.lumps.slice(0, 14)) { if (q.kind !== 'floor' || q.s < 0.8 || L.lumps.length >= 60) continue; const s2 = q.s * (0.4 + rnd() * 0.3); lump(q.home.clone().add(V3((rnd() - 0.5) * q.s, q.sc.y * 0.45 + s2 * 0.25, (rnd() - 0.5) * q.s)), s2, up, 'floor'); }
      // sinew: sagging tubes between nearby lumps and from floor lumps up to the walls / ceiling
      const tMat = phys({ vertexColors: false, color: new THREE.Color('#6a1020'), roughness: 0.3 }), sMat = new THREE.MeshPhysicalMaterial({ color: '#d04058', roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.45, depthWrite: false }); L.mats.push(sMat);
      const tendril = (A, B, r, sag) => {
        const len = A.distanceTo(B); if (len < 0.5) return null;
        const pts = []; for (let i = 0; i <= 6; i++) { const k = i / 6; pts.push(V3((rnd() - 0.5) * 0.15 * len * Math.sin(k * Math.PI), -sag * len * Math.sin(k * Math.PI), k * len)); }
        const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 6, false); L.geos.push(geo);
        const gp = new THREE.Group(), o = new THREE.Mesh(geo, tMat); gp.add(o); gp.position.copy(A); gp.lookAt(B); grp.add(gp);
        const t = { gp, A: A.clone(), B: B.clone(), len, q0: gp.quaternion.clone(), ph: rnd() * 6.28 }; L.tendrils.push(t); return t;
      };
      const top = q => q.mesh.position.clone().add(V3(0, q.kind === 'floor' ? q.sc.y * 0.35 : 0, 0));
      const floors = L.lumps.filter(q => q.kind === 'floor');
      for (let i = 0; i < floors.length && L.tendrils.length < 22; i++) { const a = floors[i], b = floors.filter(q => q !== a).sort((p, q) => p.home.distanceTo(a.home) - q.home.distanceTo(a.home))[0]; if (b && b.home.distanceTo(a.home) < 7) tendril(top(a), top(b), 0.04 + rnd() * 0.06, 0.12 + rnd() * 0.1); }
      for (const w of hits.concat(ceil).slice(0, 10)) { const a = floors[Math.floor(rnd() * floors.length)]; if (a && a.home.distanceTo(w.home) < 16) tendril(top(a), w.home.clone(), 0.035 + rnd() * 0.04, 0.08); }
      // dripping slime strings under the ceiling lumps and over the big floor lumps
      const string = (A, len) => { const pts = [A.clone(), A.clone().add(V3((rnd() - 0.5) * 0.2, -len * 0.5, (rnd() - 0.5) * 0.2)), A.clone().add(V3((rnd() - 0.5) * 0.3, -len, (rnd() - 0.5) * 0.3))]; const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.012 + rnd() * 0.02, 5, false); L.geos.push(geo); const o = new THREE.Mesh(geo, sMat); grp.add(o); L.strings.push({ o, ph: rnd() * 6.28 }); };
      for (const q of ceil) for (let j = 0; j < 3; j++) string(q.home.clone().add(V3((rnd() - 0.5) * q.s, -q.s * 0.3, (rnd() - 0.5) * q.s)), 1.2 + rnd() * 3.5);
      for (const q of hits.slice(0, 8)) string(q.home.clone().add(V3(0, -q.s * 0.3, 0)), 0.6 + rnd() * 1.6);
      // blood / slime decals: three canvas textures, one InstancedMesh each, raised + polygonOffset (no z-fighting)
      const dGeo = new THREE.PlaneGeometry(1, 1); dGeo.rotateX(-Math.PI / 2); L.geos.push(dGeo);
      const decal = (tex, n) => { const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.08, metalness: 0.25, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); L.mats.push(m); const im = new THREE.InstancedMesh(dGeo, m, n); im.count = 0; im.frustumCulled = false; grp.add(im); return im; };
      L.dec = [decal(L.decalTex[0], 40), decal(L.decalTex[1], 40), decal(L.decalTex[2], 12)];
      const dm = new THREE.Matrix4(), dq = new THREE.Quaternion();
      const putDecal = (kind, x, z, s, asp, yaw) => { const im = L.dec[kind]; if (im.count >= im.instanceMatrix.count) return; dq.setFromAxisAngle(up, yaw == null ? rnd() * 6.28 : yaw); dm.compose(V3(x, this.gy(x, z) + 0.018 + im.count * 0.0004 + kind * 0.003, z), dq, V3(s, 1, s * (asp || 1))); im.setMatrixAt(im.count++, dm); im.instanceMatrix.needsUpdate = true; };
      for (const q of floors) { putDecal(0, q.home.x + (rnd() - 0.5) * q.s, q.home.z + (rnd() - 0.5) * q.s, q.s * (2.2 + rnd() * 1.6)); if (rnd() < 0.5) putDecal(1, q.home.x + (rnd() - 0.5) * 2, q.home.z + (rnd() - 0.5) * 2, 1 + rnd() * 1.8); }
      for (let i = 0; i < 12; i++) putDecal(1, M.x + (rnd() - 0.5) * 14, M.z - rnd() * 12 + 2, 0.8 + rnd() * 2);
      for (let i = 0; i < 6; i++) putDecal(0, M.x + (rnd() - 0.5) * 10, M.z - rnd() * 10 + 1, 2 + rnd() * 2.5);
      // corpses: villager models frozen in a sprawled pose (bones bent once), pale and partly blood-dark, some leaning on / sunk into the flesh
      const spots = [[-4.5, -2, 'back'], [5, -1.5, 'side'], [-7.5, -8, 'front'], [3.2, -9.5, 'slump'], [8.5, -6, 'back'], [-2.8, -13, 'sunk'], [6.5, -13.5, 'front'], [-9.5, -3.5, 'slump']];
      const pale = new THREE.Color(0.55, 0.6, 0.5), dark = new THREE.Color(0.22, 0.02, 0.03), qa = new THREE.Quaternion(), ax = V3(0, 0, 0);
      spots.forEach(([dx, dz, pose], i) => {
        try {
          const x = C.x + dx, z = C.z + dz, y = this.gy(x, z), rig = G.createVillager ? G.createVillager('Xác ' + i, '#6a7a60', '#b8c0a8', { seed: i * 17 + 3 }) : null; if (!rig) return;
          if (rig.setNameVisible) rig.setNameVisible(false); if (rig.update) rig.update(0.016, 0);
          rig.root.traverse(b => { if (!b.isBone) return; const nm = b.name.toLowerCase(); let amt = 0;
            if (/forearm|lowerarm/.test(nm)) amt = 0.3 + rnd() * 0.8; else if (/upperarm|shoulder|(^|[^a-z])arm/.test(nm)) amt = 0.5 + rnd() * 0.9;
            else if (/lowerleg|shin|calf|(^|[^a-z])leg[lr]?$/.test(nm)) amt = 0.15 + rnd() * 0.7; else if (/upperleg|thigh|upleg/.test(nm)) amt = 0.1 + rnd() * 0.4;
            else if (/head|neck/.test(nm)) amt = 0.25 + rnd() * 0.45; else if (/spine|chest|torso|abdomen/.test(nm)) amt = 0.05 + rnd() * 0.2;
            if (amt) { ax.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); b.quaternion.multiply(qa.setFromAxisAngle(ax, amt * (rnd() < 0.5 ? -1 : 1))); } });
          const h = new THREE.Group(); h.position.set(x, y + 0.14, z); h.rotation.y = rnd() * 6.28; h.add(rig.root); rig.root.position.set(0, 0, 0);
          if (pose === 'back') rig.root.rotation.set(-Math.PI / 2, 0, (rnd() - 0.5) * 0.4);
          else if (pose === 'front') rig.root.rotation.set(Math.PI / 2, 0, (rnd() - 0.5) * 0.4);
          else if (pose === 'side') rig.root.rotation.set(-Math.PI / 2, 0, Math.PI / 2 * (rnd() < 0.5 ? 1 : -1));
          else if (pose === 'slump') { rig.root.rotation.set(-0.95, 0, (rnd() - 0.5) * 0.3); h.position.y = y + 0.05; const back = V3(0, 0, -1).applyAxisAngle(up, h.rotation.y); lump(V3(x, y, z).addScaledVector(back, 1.0).add(V3(0, 0.45, 0)), 1.25, up, 'floor'); }
          else { rig.root.rotation.set(-Math.PI / 2, 0, (rnd() - 0.5) * 0.6); h.position.y = y - 0.12; lump(V3(x, y + 0.2, z).add(V3(0.3, 0, 0.2)), 1.05, up, 'floor'); }
          let k = 0; rig.root.traverse(o => { if (!o.isMesh || !o.material) return; o.material = [].concat(o.material).map(m0 => { const m = m0.clone(); if (m.color) { m.color.lerp(pale, 0.55).multiplyScalar(0.78); if ((k++ + i) % 3 === 0) m.color.lerp(dark, 0.55); } if (m.emissive) m.emissive.set(0); L.mats.push(m); return m; }); if (o.material.length === 1) o.material = o.material[0]; });
          grp.add(h); L.corpses.push({ rig, h, pos: V3(x, y + 0.4, z) });
          putDecal(0, x, z, 2.2 + rnd() * 1.2); putDecal(1, x + (rnd() - 0.5), z + (rnd() - 0.5), 1.2 + rnd()); if (i % 2) putDecal(2, x, z, 1.1, 2.8 + rnd() * 1.5);
          if (pose === 'sunk' || pose === 'slump' || i === 0) { const a = floors.sort((p, q) => p.home.distanceTo(V3(x, y, z)) - q.home.distanceTo(V3(x, y, z)))[0]; if (a) { tendril(top(a), V3(x, y + 0.25, z), 0.05, 0.05); tendril(top(a), V3(x + 0.4, y + 0.2, z - 0.3), 0.035, 0.1); } }
        } catch (e) { console.warn('[C] corpse failed', e); }
      });
      // spores / embers: one Points cloud drifting slowly in the room
      const N = 260, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) { sp[i * 3] = M.x + (rnd() - 0.5) * 30; sp[i * 3 + 1] = M.y + rnd() * 7; sp[i * 3 + 2] = M.z - 14 + rnd() * 22; const e = rnd() < 0.3; sc[i * 3] = e ? 1 : 0.75; sc[i * 3 + 1] = e ? 0.45 : 0.7; sc[i * 3 + 2] = e ? 0.2 : 0.62; }
      const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3)); L.geos.push(sGeo);
      const pMat = new THREE.PointsMaterial({ size: 0.09, map: L.dot, vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }); L.mats.push(pMat);
      L.spores = new THREE.Points(sGeo, pMat); L.spores.frustumCulled = false; grp.add(L.spores);
      // lights: red accents, one flickering ceiling lamp over the centre, cold blue-grey fill + rim
      const light = (l, x, y, z) => { l.position.set(M.x + x, M.y + y, M.z + z); grp.add(l); L.lights.push(l); return l; };
      light(new THREE.PointLight(0xff2a20, 36, 20, 2), -3, 3.0, -9); light(new THREE.PointLight(0xff3020, 24, 12, 2), 6.5, 2.4, 0.5);   /* [C] 3 red lights -> 2: every point light more costs all shaders (lightpool_c.js keeps the count at 10) */
      L.lamp = light(new THREE.PointLight(0xffe6c8, 55, 16, 2), 0.4, 6.5, 1.6); L.lampBase = 55;
      const lampM = new THREE.MeshBasicMaterial({ color: '#fff2dc' }), lampG = new THREE.BoxGeometry(0.9, 0.08, 0.35); L.mats.push(lampM); L.geos.push(lampG); L.lampMesh = new THREE.Mesh(lampG, lampM); L.lampMesh.position.copy(L.lamp.position).add(V3(0, 0.3, 0)); grp.add(L.lampMesh);
      L.face = light(new THREE.PointLight(0xffd2b0, 10, 4.5, 2), 0, 2, 0);   // warm light catching Mr. X's face (moves with him)
      /* [Đợt 1] directional lights are reused from the park (clearLair leaves them in the scene at intensity 0), so the scene's
         directional-light count never drops back and every shader is not recompiled on the next lair build / restart */
      const dirL = (c, i) => { const P = G._talosParkedDir || (G._talosParkedDir = []); const l = P.shift() || new THREE.DirectionalLight(); if (l.parent) l.parent.remove(l); if (l.target.parent) l.target.parent.remove(l.target); l.color.set(c); l.intensity = i; l.visible = true; return l; };
      const fill = dirL(0x8aa2c8, 0.45); fill.position.set(M.x - 8, M.y + 9, M.z + 12); fill.target.position.copy(M); grp.add(fill); grp.add(fill.target); L.lights.push(fill); L.cineLights = [fill];
      const rim = dirL(0xa8c0ff, 0.6); rim.position.set(M.x + 4, M.y + 6, M.z - 14); rim.target.position.copy(M); grp.add(rim); grp.add(rim.target); L.lights.push(rim); L.cineLights.push(rim, L.lamp, L.face);
      return L;
    }
    // [C] survival-horror mood while the cutscene plays: dimmed hall light, dark red fog, canvas grade + vignette + grain (restored by off)
    lairMood(on) {   /* [C] */
      const g = this.game, L = this.lair, cv = g.renderer && g.renderer.domElement;
      if (on && L && !L.mood) {
        const md = L.mood = { env: g.updateEnv, filter: cv ? cv.style.filter : '' }, self = this;
        g.updateEnv = function () {   // instance wrapper over GameApp.updateEnv (game.js is not edited)
          if (md.hemiB != null) { this.hemi.intensity = md.hemiB; this.sun.intensity = md.sunB; }
          const r = md.env.apply(this, arguments);
          md.hemiB = this.hemi.intensity; md.sunB = this.sun.intensity; const k = self.lair && self.lair.moodK != null ? self.lair.moodK : 1;
          this.hemi.intensity *= 1 - 0.72 * k; this.sun.intensity *= 1 - 0.8 * k;
          this.scene.fog.color.lerp(new THREE.Color('#14030a'), k); this.scene.background.copy(this.scene.fog.color);
          this.scene.fog.near += (3 - this.scene.fog.near) * k; this.scene.fog.far += (42 - this.scene.fog.far) * k;
          return r;
        };
        if (cv) cv.style.filter = 'contrast(1.15) saturate(0.75) brightness(0.9)';
        const ov = md.ov = document.createElement('div'); ov.id = 'talosGrade';
        const gc = document.createElement('canvas'); gc.width = gc.height = 128; const gx = gc.getContext('2d'), im = gx.createImageData(128, 128); for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } gx.putImageData(im, 0, 0);
        ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;background:radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,0.72) 100%)';
        const gr = document.createElement('div'); gr.style.cssText = 'position:absolute;inset:0;opacity:0.06;mix-blend-mode:overlay;background-image:url(' + gc.toDataURL() + ')'; ov.appendChild(gr); md.grain = gr;
        document.body.appendChild(ov); L.moodK = 0;
      } else if (!on) {
        const md = L && L.mood; if (!md) return;
        g.updateEnv = md.env; if (md.hemiB != null) { g.hemi.intensity = md.hemiB; g.sun.intensity = md.sunB; }
        if (cv) cv.style.filter = md.filter || ''; if (md.ov && md.ov.parentNode) md.ov.parentNode.removeChild(md.ov);
        L.mood = null;
      }
    }
    lairSummon() {   /* [C] soul wisps rise from every corpse and spiral into Mr. X (idempotent) */
      const L = this.lair; if (!L || L.summoned) return; L.summoned = true;
      const a = this.cine.mrxW; if (a && a.rig.trigger) a.rig.trigger('summon', 2.8);
      this.lairSound('magic_cine', 0.5);
      let k = 0;
      for (const cp of L.corpses) for (let i = 0; i < 6; i++, k++) {
        const m = new THREE.SpriteMaterial({ map: L.dot, color: k % 3 ? '#9dffc8' : '#c69cff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
        const s = new THREE.Sprite(m); s.scale.setScalar(0.45 + Math.random() * 0.5); s.position.copy(cp.pos); L.grp.add(s);
        L.wisps.push({ s, m, from: cp.pos.clone().add(V3((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8)), t: 0, delay: Math.random() * 1.2, dur: 1.5 + Math.random() * 0.9, spin: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 3), ph: Math.random() * 6.28, tr: [] });
      }
    }
    lairMerge() {   /* [C] lumps stretch and fly into the centre (ease-in, slime trails), sinew whips in, a pulsing mass swallows Mr. X (idempotent) */
      const L = this.lair, g = this.game; if (!L || L.merging) return; L.merging = true; L.mt = 0;
      for (const q of L.lumps) q.fly = { from: q.mesh.position.clone(), t: -Math.random() * 0.9, dur: 1.9 + Math.random() * 1.0, to: L.M.clone().add(V3((Math.random() - 0.5) * 0.8, 0.7 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8)), prev: q.mesh.position.clone(), trail: 0 };
      for (const t of L.tendrils) t.whip = { t: -Math.random() * 0.8, dur: 1.4 + Math.random() * 0.8 };
      { const n = 480, pos = new Float32Array(n * 3).fill(-999), gq = new THREE.BufferGeometry(); gq.setAttribute('position', new THREE.BufferAttribute(pos, 3)); L.geos.push(gq); const pm = new THREE.PointsMaterial({ size: 0.2, map: L.dot, color: '#6a0c18', transparent: true, opacity: 0.9, depthWrite: false }); L.mats.push(pm); const pts = new THREE.Points(gq, pm); pts.frustumCulled = false; L.grp.add(pts); L.trail = { n, pos, life: new Float32Array(n), i: 0, pts }; }   /* [C] slime trails */
      const mm = L.massMat = L.mats[0].clone(); mm.emissiveIntensity = 0.3; L.mats.push(mm);
      const m = L.mass = new THREE.Mesh(L.geos[3] || L.geos[0], mm); m.position.copy(L.M); m.scale.setScalar(0.01); L.grp.add(m); L.r = 0.3;
      const a = this.cine.mrxW; if (a && a.rig.trigger) a.rig.trigger('cast', 3.6);
      this.lairSound('quake_cine', 0.5); if (g.cameraShake) g.cameraShake(0.12, 3.8); L.beat = 0;
    }
    lairReveal() {   /* [C] flash: the boss rises out of the mass; lumps / sinew / wisps / Mr. X gone (idempotent) */
      const L = this.lair, g = this.game, R = this.rig; if (!L || L.revealed) return; L.revealed = true; L.merging = true;
      for (const q of L.lumps) { q.mesh.visible = false; q.fly = null; }
      for (const t of L.tendrils) t.gp.visible = false;
      for (const w of L.wisps) { L.grp.remove(w.s); w.m.dispose(); } L.wisps = [];
      this.clearCine(['mrxW']);
      if (R) { R.root.visible = true; R.root.position.copy(L.M); R.face(0, true); R.setAssembly(ASM_END); R.trigger('roar', 2.4); }
      L.massOut = 0;
      const F = this.fxs, p = L.M.clone();
      F.flash(p.clone().add(V3(0, 2.2, 0)), 1.8, '#ff8a7a', 0.35); F.ring(p, 6.5, '#ff2a1e', 0.9, { w: 0.3 }); F.dust(p.clone(), 16, 4.5, '#3a0a10'); F.smoke(p.clone(), 10, '#2a0608', 2.2);
      this.lairSound('boss_mrx_roar_cine', 0.7); this.lairSound('slam_cine', 0.6); if (g.cameraShake) g.cameraShake(0.3, 0.8);
      this.onRig('laugh');
    }
    lairSettle() {   /* [C] end state of the scene: no lumps, sinew, wisps or mass; mood off (decals, corpses, spores, lights stay for the fight) */
      const L = this.lair; if (!L) return; this.lairMood(false); if (L.settled) return; L.settled = true;
      for (const q of L.lumps) L.grp.remove(q.mesh); L.lumps = [];
      for (const t of L.tendrils) L.grp.remove(t.gp); L.tendrils = [];
      for (const w of L.wisps) { L.grp.remove(w.s); w.m.dispose(); } L.wisps = [];
      if (L.mass) { L.grp.remove(L.mass); L.mass = null; }
      if (L.trail) { L.grp.remove(L.trail.pts); L.trail = null; }
      /* [Đợt 1] directional lights are dimmed, never hidden: NUM_DIR_LIGHTS is part of every shader key and the light pool only pads
         point/spot lights, so hiding them recompiled every material in view at the fight start. Point lights still hide (pooled). */
      for (const l of L.cineLights || []) { if (l.isDirectionalLight) l.intensity = 0; else l.visible = false; }   // fewer lights in the fight (each one costs every lit pixel)
      if (L.lampMesh) L.lampMesh.material.color.setScalar(0.25);
    }
    lairTick(dt) {   /* [C] */
      const L = this.lair, g = this.game; L.t += dt;
      if (L.mood) { L.moodK = Math.min(1, (L.moodK || 0) + dt * 0.8); if (L.mood.grain) L.mood.grain.style.backgroundPosition = ((Math.random() * 128) | 0) + 'px ' + ((Math.random() * 128) | 0) + 'px'; }
      // flickering lamp: irregular blinks
      if (L.lamp && !L.settled) { L.flk = (L.flk || 0) - dt; if (L.flk <= 0) { L.flk = 0.04 + Math.random() * (Math.random() < 0.15 ? 0.5 : 0.12); L.lampOn = Math.random() < 0.8 ? 1 : 0.08 + Math.random() * 0.2; } const v = L.lampBase * L.lampOn * (0.9 + Math.random() * 0.1); L.lamp.intensity = v; if (L.lampMesh) L.lampMesh.material.color.setScalar(0.2 + 0.8 * L.lampOn); }
      // camera breathing sway on top of whatever drives the cutscene camera
      if (g.cutscene.active && L.mood) { const c = g.cutscene.cam; c.look.x += Math.sin(L.t * 0.7) * 0.004; c.look.y += Math.sin(L.t * 0.9 + 1) * 0.003; }
      if (L.face && L.face.visible) { const a = this.cine.mrxW; if (a && a.rig.root.visible) { L.face.position.set(a.pos.x + 0.35, a.pos.y + 2.35, a.pos.z + 1.1); L.face.intensity = 10; L.face.distance = 4.5; } else if (L.revealed && this.rig && this.rig._fModel && this.rig._fModel.anchor.head) { const hp = this.rig._fModel.anchor.head.getWorldPosition(V3(0, 0, 0)); L.face.position.set(hp.x + 0.8, hp.y + 0.9, hp.z + 2.2); L.face.intensity = 60; L.face.distance = 9; } else L.face.intensity = 0; }   /* [C] after the reveal it lights the boss's head */
      if (L.spores) { const p = L.spores.geometry.attributes.position, a = p.array; for (let i = 0; i < a.length; i += 3) { a[i + 1] += dt * (0.05 + (i % 7) * 0.012); a[i] += Math.sin(L.t * 0.4 + i) * dt * 0.06; if (a[i + 1] > L.M.y + 7.5) a[i + 1] = L.M.y + 0.2; } p.needsUpdate = true; }
      for (const s of L.strings) s.o.scale.y = 1 + 0.04 * Math.sin(L.t * 1.3 + s.ph);
      if (L.trail) { const T = L.trail; for (let j = 0; j < T.n; j++) { if (T.life[j] <= 0) continue; T.life[j] -= dt; T.pos[j * 3 + 1] -= dt * 1.4; if (T.life[j] <= 0) T.pos[j * 3 + 1] = -999; } T.pts.geometry.attributes.position.needsUpdate = true; }
      const vel = V3(0, 0, 0), z = V3(0, 0, 1);
      for (const q of L.lumps) {
        const o = q.mesh; if (!o.visible) continue;
        if (q.fly) {
          const f = q.fly; f.t += dt;
          if (f.t < 0) { o.position.set(q.home.x + (Math.random() - 0.5) * 0.06, q.home.y, q.home.z + (Math.random() - 0.5) * 0.06); continue; }
          const k = Math.min(1, f.t / f.dur), e = k * k;
          f.prev.copy(o.position); o.position.lerpVectors(f.from, f.to, e); o.position.y += (q.kind === 'floor' ? 1.1 : 0.3) * Math.sin(k * Math.PI);
          vel.subVectors(o.position, f.prev); const sp = vel.length() / Math.max(1e-4, dt), st = Math.min(2.2, 1 + sp * 0.12), sh = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25 * 0.9;
          if (sp > 0.5) o.quaternion.setFromUnitVectors(z, vel.normalize());   // stretched along the flight
          o.scale.set(q.s * sh / Math.sqrt(st), q.s * sh / Math.sqrt(st), q.s * sh * st);
          if ((f.trail -= dt) <= 0 && k > 0.05 && k < 0.95 && L.trail) { f.trail = 0.05; const T = L.trail, j = T.i++ % T.n; T.pos[j * 3] = o.position.x; T.pos[j * 3 + 1] = o.position.y; T.pos[j * 3 + 2] = o.position.z; T.life[j] = 0.7; }   // slime trail: pooled points, one draw call
          if (k >= 1) { o.visible = false; L.absorbed++; }
        } else if (q.pulse) { const s = 1 + 0.07 * Math.sin(L.t * q.ps + q.ph); o.scale.set(q.sc.x * s, q.sc.y * (2 - s), q.sc.z * s); }
      }
      const tq = new THREE.Quaternion(), tm = new THREE.Matrix4();
      for (const t of L.tendrils) {
        if (!t.whip || !t.gp.visible) continue; const w = t.whip; w.t += dt; if (w.t < 0) continue;
        const k = Math.min(1, w.t / w.dur); tm.lookAt(L.M.clone().add(V3(0, 1, 0)), t.A, V3(0, 1, 0)); tq.setFromRotationMatrix(tm);
        t.gp.quaternion.copy(t.q0).slerp(tq, Math.min(1, k * 1.6)); t.gp.rotateY(Math.sin(L.t * 14 + t.ph) * 0.25 * (1 - k)); t.gp.rotateX(Math.sin(L.t * 11 + t.ph) * 0.2 * (1 - k));
        const reach = t.A.distanceTo(L.M) / t.len; t.gp.scale.set(1 - 0.6 * k, 1 - 0.6 * k, (1 + (reach - 1) * Math.min(1, k * 2)) * (k > 0.8 ? 1 - (k - 0.8) * 5 : 1));
        if (k >= 1) t.gp.visible = false;
      }
      if (L.mass) {
        L.mt += dt; const n = L.lumps.length || 1, want = 0.3 + 2.1 * Math.min(1, L.absorbed / n);
        L.r += (want - L.r) * Math.min(1, dt * 4);
        let r = L.r; if (L.massOut != null) { L.massOut += dt; r *= Math.max(0, 1 - L.massOut / 0.9); }
        const w = Math.sin(L.t * 7) * 0.06 + Math.sin(L.t * 2.3) * 0.04; L.mass.scale.set(r * (1 + w), r * (0.95 - w), r * (1 + w * 0.7)); L.mass.position.y = L.M.y + r * 0.42; L.mass.rotation.y += dt * 0.6;
        L.mass.visible = r > 0.02; if (L.massMat) L.massMat.emissiveIntensity = 0.3 + Math.pow(Math.min(1, L.mt / 3.8), 3) * 3.2 * (L.massOut != null ? 0 : 1);   // veins blaze before the flash
        if (L.r > 1.3 && this.cine.mrxW) this.cine.mrxW.rig.root.visible = false;   // engulfed
        if (L.massOut == null && (L.beat -= dt) <= 0) { L.beat = Math.max(0.32, 0.7 - L.mt * 0.1); this.lairSound('slam_cine', 0.25 + Math.min(0.3, L.mt * 0.08)); }
      }
      const a = this.cine.mrxW, to = a ? a.pos.clone().add(V3(0, 1.7, 0)) : L.M.clone().add(V3(0, 1.5, 0));
      for (let i = L.wisps.length - 1; i >= 0; i--) {
        const w = L.wisps[i]; w.t += dt; const k = (w.t - w.delay) / w.dur;
        if (k < 0) continue; if (k >= 1) { L.grp.remove(w.s); w.m.dispose(); L.wisps.splice(i, 1); continue; }
        const e = k * k * (3 - 2 * k), rad = 0.9 * (1 - e), ang = w.ph + w.spin * k;
        w.s.position.lerpVectors(w.from, to, e); w.s.position.y += 1.6 * Math.sin(k * Math.PI); w.s.position.x += Math.cos(ang) * rad; w.s.position.z += Math.sin(ang) * rad;
        w.m.opacity = 0.95 * Math.sin(Math.min(1, k * 1.15) * Math.PI);
      }
    }
    clearLair() {   /* [C] all flesh-room props + the mood overlay (end of the encounter, restart, leaving) */
      const L = this.lair; if (!L) return; this.lairMood(false); this.lair = null;
      for (const w of L.wisps) w.m.dispose();
      for (const c of L.corpses) { try { if (c.rig.dispose) c.rig.dispose(); } catch (e) { } }
      /* [Đợt 1] park the directional lights in the scene (dark) instead of removing them with the room: see dirL in the lair build */
      const host = L.grp.parent;
      if (host) for (const l of L.lights) if (l.isDirectionalLight) { l.intensity = 0; host.add(l); host.add(l.target); (G._talosParkedDir || (G._talosParkedDir = [])).push(l); }
      if (L.grp.parent) L.grp.parent.remove(L.grp);
      for (const im of L.dec || []) im.dispose && im.dispose();
      for (const q of L.geos) q.dispose(); for (const m of L.mats) m.dispose(); for (const t of L.texs) t.dispose();
    }
    // ---------------------------------------------------------------- 3. the trio's fight (player = Dôn)
    beginA() {
      const g = this.game, R = this.rig; R.finishAssembly(); R.mxPose.laugh = 0;
      this.clearCine(['nhon', 'chon']);
      if (!this.boss) { this.boss = this.add(new TalosBoss(this, R.root.position.clone(), R)); }
      const B = this.boss; B.minHp = B.max * 0.64; B.dmgMul = 0.8; // the trio (Dôn 40 HP) takes lighter hits than Đạt in the armour
      this.nhon = this.add(G.makeAlly(this, 'nhon', this.P(-2.6, 10), { yaw: Math.PI })); this.chon = this.add(G.makeAlly(this, 'chon', this.P(2.6, 10.5), { yaw: Math.PI }));
      g.player.teleport(this.P(0, 9), Math.PI); g.player.hp = g.player.maxHp;
      this.phase = 'A'; this.aT = 0; this.pressT = 0; this.checkpoint();
      g.ui.questBanner('MR. X – T-A.L.O.S.', 'Cầm cự và tìm cách khống chế bộ giáp!', false);
    }
    discover() {
      const g = this.game, J = this.jammer; this.found = true; if (J.tag) J.tag.visible = true; g.ui.waypoint && g.ui.waypoint(J.pos.clone().add(V3(0, 2.6, 0)));
      g.dialogue.start([
        { s: 'narrator', t: 'Trong lúc tìm kiếm xung quanh, nhóm phát hiện một thiết bị công nghệ đặc biệt có thể làm gián đoạn hệ thống máy móc.' },
        { s: 'don', t: 'Ê, cái máy này làm được gì vậy?' },
        { s: 'nhon', t: 'Thử lên nó đi, chứ đứng nhìn cũng không giải quyết được gì!' }
      ], () => g.ui.hint('Chạy tới THIẾT BỊ GÂY NHIỄU (bên trái sảnh) và nhấn E — bộ giáp sẽ đứng khựng 5–6 giây!', 5));
    }
    jammerPrompt() {
      const g = this.game, J = this.jammer, P = g.player; if (P.pos.distanceTo(J.pos) > 3.2) return;
      g.ui.prompt(J.canUse() ? `<kbd>E</kbd> Kích hoạt <b>thiết bị gây nhiễu</b> (còn ${J.uses} lần)` : J.state === 'spent' ? 'Thiết bị gây nhiễu đã cạn năng lượng' : `Thiết bị đang nạp lại... ${Math.ceil(J.cd)} s`);
      if (J.canUse() && g.input.hit('KeyE')) { if (g.input.consume) g.input.consume('KeyE'); this.useJammer(); }
    }
    useJammer() {
      const g = this.game; if (!this.jammer.use(this.boss)) return;
      g.ui.questBanner('T-A.L.O.S. BỊ NHIỄU!', 'Bộ giáp đứng khựng ' + this.opts.jamDur + ' giây — tấn công ngay!', true); g.ui.waypoint && g.ui.waypoint(null);
    }
    // ---------------------------------------------------------------- Mr. X destroys the jammer with a missile
    jammerDestroyedScene() {
      const g = this.game, B = this.boss, J = this.jammer, R = this.rig; this.paused = true; g.projectiles.clear(); this.clearTelegraphs(); B.scripted = true; B.stopSkills(); B.setAI('approach', 0);
      if (J.arc) J.arc.life = Math.min(J.arc.life, 0.05);
      const bp = B.pos.clone(), jp = J.pos.clone(), mid = bp.clone().lerp(jp, 0.5);
      g.cutscene.play([
        { cam: { pos: [mid.x + 2, bp.y + 7, mid.z + 13], look: [mid.x, bp.y + 3, mid.z] } },
        { fx: () => { B.yaw = Math.atan2(jp.x - bp.x, jp.z - bp.z); R.face(B.yaw); R.lookYaw = B.yaw; R.trigger('deploy', 2.6); g.audio.play('door'); } },
        { say: [{ s: 'narrator', t: 'Mr. X nhận ra thiết bị gây nhiễu đang đe dọa hệ thống của mình...' }] },
        { fx: () => { R.trigger('missile', 0.4); g.audio.play('bowRelease'); this.fxs.missile(R.muzzlePos(), jp.clone().add(V3(0, 0.8, 0)), 1.1, () => { J.destroy(); g.audio.play('explode'); if (g.cameraShake) g.cameraShake(0.35, 0.6); }, 3); } },
        { cam: { pos: [jp.x + 5, jp.y + 3, jp.z + 6], look: [jp.x, jp.y + 1, jp.z] }, dur: 0.9 },
        { wait: 1.3 },
        { say: [{ s: 'don', t: 'Chết tồ!' }, { s: 'nhon', t: 'Xong rồi! Giờ lấy gì khống chế nó đây?' }, { s: 'chon2', t: 'Chạy thì còn kịp không?' }] }
      ], () => {
        if (J.state !== 'destroyed') J.destroy(); // cutscene skipped before the missile landed
        this.paused = false; B.scripted = false; B.minHp = B.max * 0.5; B.dmgMul *= 1.25; this.phase = 'press'; this.pressT = 0; this.checkpoint();
        g.ui.waypoint && g.ui.waypoint(null); g.ui.questBanner('MR. X NỔI ĐIÊN', 'Không còn thiết bị gây nhiễu — cố cầm cự!', false);
      });
    }
    // ---------------------------------------------------------------- the finisher is cut short: reinforcements
    finisherScene() {
      const g = this.game, B = this.boss, R = this.rig; this.paused = true; g.projectiles.clear(); this.clearTelegraphs(); B.scripted = true; B.stopSkills();
      for (const e of this.entities) if (e.team === 'hero') { e.moveSpeed = 0; if (e.cancelState) e.cancelState(); }
      const P0 = g.player.pos.clone(), dir = V3(P0.x - B.pos.x, 0, P0.z - B.pos.z); if (dir.lengthSq() < 0.01) dir.set(0, 0, 1); dir.normalize();
      const stand = V3(P0.x - dir.x * 6, 0, P0.z - dir.z * 6); stand.y = this.gy(stand.x, stand.z);
      const L = this.P(3.5, 11), L2 = this.P(-3.5, 11.5), sky = V3(this.C.x + 10, this.C.y + 9, this.C.z + 18), side = V3(-dir.z, 0, dir.x);
      g.cutscene.play([
        { fx: () => { B.pos.copy(stand); B.yaw = Math.atan2(dir.x, dir.z); R.root.position.copy(stand); R.face(B.yaw, true); R.lookYaw = B.yaw; R.trigger('smashUp', 5); R.coreBoost = 1.5; g.audio.play('roar'); } },
        { cam: { pos: [P0.x + side.x * 5 + dir.x * 3, P0.y + 2.2, P0.z + side.z * 5 + dir.z * 3], look: [stand.x, stand.y + 5, stand.z] } },
        { say: [{ s: 'narrator', t: 'Mr. X – T-A.L.O.S. tiến đến. Cánh tay khổng lồ giơ cao, chuẩn bị tung đòn quyết định...' }] },
        { fx: () => { // two missiles from afar hit the armour
          const fire = (k, delay) => this.later(delay, () => { const from = sky.clone().add(V3(k * 2, 0, 0)); g.audio.play('bowRelease'); this.fxs.missile(from, R.corePos().add(V3(k * 0.6, 0.4, 0)), 0.9, () => { g.audio.play('explode'); R.trigger('stagger', 1.1); R.stop('smashUp'); if (g.cameraShake) g.cameraShake(0.4, 0.6); B.setHp(Math.max(B.max * 0.3, B.hp - B.max * 0.06)); this.fxs.flash(R.corePos(), 3, '#ffb060', 0.5); }, 1.5); });
          fire(-1, 0); fire(1, 0.35); } },
        { cam: { pos: [stand.x + side.x * 9 + dir.x * 6, stand.y + 5, stand.z + side.z * 9 + dir.z * 6], look: [stand.x, stand.y + 4, stand.z] }, dur: 0.7 },
        { wait: 1.9 },
        { say: [{ s: 'narrator', t: 'Hai quả tên lửa từ phía xa lao thẳng vào Mr. X – T-A.L.O.S.! Đạt và quân đội tăng viện đã đến.' }] },
        { fx: () => { // Đạt flies in, Sơn lands, the troops run in
          const d = this.actor('dat', G.createUltraManDat({ name: 'Đạt' }), sky.clone().add(V3(-4, 2, 0)), Math.atan2(stand.x - L.x, stand.z - L.z), { fixed: true }); d.rig.trigger('flightStart', 1.8);
          this.flyIn('dat', L, 1.7, () => { const a = this.cine.dat; if (a) a.rig.trigger('flightLand', 0.9); if (g.ultraVFX) g.ultraVFX.armorActivation(L.clone().add(V3(0, 1.3, 0))); });
          const s = this.actor('son', G.createZoroP2({ name: 'Sơn' }), V3(L2.x, L2.y + 14, L2.z), Math.atan2(stand.x - L2.x, stand.z - L2.z), { fixed: true }); s.rig.trigger && s.rig.trigger('summon', 2.5);
          this.later(0.4, () => { if (this.cine.son) this.flyIn('son', L2, 1.5); });   /* [C] Enter-skip removed the actor before this timer: TypeError */
          for (let n = 0; n < 3; n++) { const a = this.actor('army' + n, G.createUSSoldier({ name: 'Lính' }), this.P(-4 + n * 4, 19), Math.PI); a.goal = this.P(-5 + n * 5, 14); a.speed = 4; }
          g.audio.play('heli'); } },
        { cam: { pos: [L.x + 5, L.y + 2.6, L.z + 7], look: [L.x - 1, L.y + 3, L.z] }, dur: 1.7 },
        { wait: 0.3 },
        { say: [
          { s: 'dat', t: 'Tụi bay đánh nhau vui quá nhỉ? Không đợi tao à?' },
          { s: 'son', t: 'Đứng sang một bên đi. Để bọn tao xử lý!' },
          { s: 'narrator', t: 'Quyền điều khiển chuyển sang ĐẠT — ULTRA-MAN. Phối hợp cùng Sơn hạ gục Mr. X – T-A.L.O.S.!' }
        ] }
      ], () => this.beginB(L, L2));
    }
    // ---------------------------------------------------------------- 4. Đạt ULTRA-MAN + Sơn finish the same fight
    beginB(L, L2) {
      const g = this.game, B = this.boss, R = this.rig;
      L = L || this.P(3.5, 11); L2 = L2 || this.P(-3.5, 11.5);
      this.clearCine(); R.coreBoost = 0;
      for (const e of [this.nhon, this.chon]) if (e) { e.dispose(); this.entities.splice(this.entities.indexOf(e), 1); } this.nhon = this.chon = null;
      // Dôn, Nhôn, Chôn step aside to the south edge of the hall and watch
      [['don', -3], ['nhon', 0], ['chon', 3]].forEach(([k, dx]) => this.actor(k, this.makeChar(k), this.P(dx, this.arena.rz + 1.2), Math.PI));
      g.player.teleport(L, Math.atan2(B.pos.x - L.x, B.pos.z - L.z)); this.dat = new DatControl(this); this.dat.on();
      this.son = this.add(new SonAlly(this, L2));
      for (let n = 0; n < 3; n++) this.add(rifleman(this, this.P(-6 + n * 6, 15), n + 1));
      B.scripted = false; B.minHp = 0; B.stopSkills(); B.setAI('detect', 1.2); B.preferFn = h => h.isPlayer || h.id === 'son'; B.dmgMul = 1;
      this.paused = false; this.phase = 'B'; this.checkpoint(); this.hudDirty = true;
      g.ui.questBanner('ĐẠT — ULTRA-MAN', 'Q Iron Pillars · G Ném cột · R Drone Airstrike · X Ultra Flight · Chuột trái Ultra Axe · H Mặt nạ', true);
    }
    // ---------------------------------------------------------------- 5. defeat → disassembly → weakened Phase 2 (no further fight)
    onTalosDefeated() {
      const g = this.game; if (this.phase === 'defeat') return; this.phase = 'defeat'; this.paused = true; g.projectiles.clear(); this.timers = []; this.clearTelegraphs();
      g.ui.questBanner('T-A.L.O.S. NGỪNG HOẠT ĐỘNG', 'Bộ giáp bị phá hỏng!', true); g.audio.play('win');
      const gen = this.gen; setTimeout(() => { if (this.gen === gen && this.active) this.defeatScene(); }, 900);
    }
    defeatScene() {
      const g = this.game, B = this.boss, R = this.rig, P0 = g.player.pos.clone(), bp = B.pos.clone(), yawTo = p => Math.atan2(bp.x - p.x, bp.z - p.z);
      // allies stop fighting: troops line up at the south side, Sơn's fighter body is replaced by a cinematic actor
      let n = 0; for (const e of this.entities) if (e !== B) { e.passive = true; e.moveSpeed = 0; if (e.id === 'son') e.rig.root.visible = false; else { const p = this.P(-7 + (n++) * 3.5, this.arena.rz - 2); e.pos.copy(p); e.yaw = Math.PI; } }
      const crateAt = this.P(0, this.arena.rz - 1);
      g.cutscene.play([
        { fx: () => {
          this.dat.off(); this.actor('datA', G.createUltraManDat({ name: 'Đạt' }), P0, yawTo(P0)); if (g.player.char) g.player.char.root.visible = false;
          R.disassemble({ toPhase2: true }); this.camDrive = this.orbitCam(bp, 11, 5, 0.32, B.yaw + 0.6); } },
        { wait: DIS_END + 0.4 },
        { fx: () => { this.camDrive = null; } },
        { cam: { pos: [bp.x + Math.sin(B.yaw) * 4.5 + 1.5, bp.y + 2.0, bp.z + Math.cos(B.yaw) * 4.5], look: [bp.x, bp.y + 1.2, bp.z] } },
        { say: [{ s: 'narrator', t: 'Các lớp giáp T-A.L.O.S. rời ra và rơi xuống sàn. Cơ thể Mr. X trở về hình thái Phase 2 — suy yếu, không còn khả năng chiến đấu.' }] },
        // Part 4 story (opts.noCrate): Lôn's armour arrives later, after his rescue — only Sơn's actor is needed here
        ...(this.opts.noCrate ? [{ fx: () => this.actor('sonA', G.createZoroP2({ name: 'Sơn' }), this.P(-2, this.arena.rz - 3), Math.PI) }] : [
        { fx: () => { // the test armour for Lôn arrives (closed case — its design comes later)
          g.audio.play('heli'); const crate = new THREE.Group(), m1 = new THREE.MeshStandardMaterial({ color: '#4a5a3a', metalness: 0.3, roughness: 0.6 }), m2 = new THREE.MeshBasicMaterial({ color: '#55e8ff' });
          const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 1.0), m1); b.position.y = 0.5; crate.add(b); const s = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.02), m2); s.position.set(0, 0.7, 0.51); crate.add(s);
          const rig = { root: crate, face() { }, update() { }, setNameVisible() { }, dispose() { crate.traverse(o => o.geometry && o.geometry.dispose()); m1.dispose(); m2.dispose(); if (crate.parent) crate.parent.remove(crate); } };
          const c = this.actor('crate', rig, this.P(0, this.arena.rz + 5), 0); c.goal = crateAt; c.speed = 2.2;
          for (let n = 0; n < 2; n++) { const a = this.actor('carry' + n, G.createUSSoldier({ name: 'Lính' }), this.P(n ? 1.3 : -1.3, this.arena.rz + 5), Math.PI); a.goal = this.P(n ? 1.3 : -1.3, this.arena.rz - 1); a.speed = 2.2; }
          const s2 = this.actor('sonA', G.createZoroP2({ name: 'Sơn' }), this.P(-2, this.arena.rz - 3), Math.PI); } },
        { say: [{ s: 'narrator', t: 'Một chiếc trực thăng quân sự hạ cánh gần khu nghiên cứu. Quân đội đưa xuống một bộ giáp thử nghiệm đã được kiểm tra tương thích với cơ thể Lôn.' }] },
        { cam: { pos: [crateAt.x + 4, crateAt.y + 2.6, crateAt.z - 4], look: [crateAt.x, crateAt.y + 0.8, crateAt.z] }, dur: 1.2 },
        { say: [
          { s: 'son', t: 'Đây là bộ giáp có thể vừa với Lôn. Đưa nó cho cậu ấy!' },
          { s: 'don', t: 'May quá, cuối cùng cũng tìm được đồ cho nó.' },
          { s: 'nhon', t: 'Hy vọng mặc vào nó không bay lên trời luôn.' }
        ] }]),
        { cam: { pos: [bp.x + Math.sin(B.yaw) * 4 + 1.2, bp.y + 1.9, bp.z + Math.cos(B.yaw) * 4], look: [bp.x, bp.y + 1.1, bp.z] }, dur: 1.0 },
        { fx: () => { if (R.mrx && R.mrx.trigger) R.mrx.trigger('cast', 2.2); } },
        { say: [
          { s: 'narrator', t: 'Nhưng ngay khi mọi người chuẩn bị rời đi, Mr. X bất ngờ có phản ứng.' },
          { s: 'mrx', t: 'Khoan! Dừng lại! Tao sẽ nói cho chúng mày biết mọi thứ!' },
          { s: 'dat', t: 'Giờ mới chịu khai à?' },
          { s: 'mrx', t: 'Nhưng trước tiên đưa tao ra ngoài kia đi! Tao ngửi mùi khói khó chịu quá... ọe ọe!' },
          { s: 'don', t: 'Đánh nhau xong còn đòi phục vụ tận nơi.' },
          { s: 'nhon', t: 'Thôi đưa nó ra, biết đâu nó khai thật.' }
        ] },
        { fade: 'out', dur: 0.8 }, { wait: 0.9 },
        { fx: () => this.moveOutside() },
        { fade: 'in', dur: 0.8 },
        { fx: () => { const o = this.outsideAt; const c = this.game.cutscene.cam; c.pos.set(o.x + 2.4, o.y + 1.7, o.z + 1.0); c.look.set(o.x, o.y + 1.0, o.z); } },
        { wait: 0.6 },
        { say: [
          { s: 'narrator', t: 'Nhóm đưa Mr. X ra khỏi khu vực đầy khói rồi hỏi về Lôn và TV Man.' },
          { s: 'mrx', t: 'Nghe đây. Bên trong còn một tên tên là TV Man.' },
          { s: 'mrx', t: 'Hắn to hơn tao rất nhiều, cũng mạnh hơn những con Boss chúng mày từng gặp.' },
          { s: 'mrx', t: 'À QUÊN! Còn thằng Lôn nữa. Bọn tao vẫn giữ nó ở khu vực sâu bên trong. Bay xuống bê nó lên đây lẹ đi!' },
          { s: 'mrx', t: 'Tao nghĩ chúng mày nên gọi thêm tiếp viện. Không thì gặp thằng đó dễ oẳng lắm.' },
          { s: 'narrator', t: 'Camera Man chỉ là lớp bảo vệ bên ngoài. Mr. X – T-A.L.O.S. chỉ là một chướng ngại... kẻ thực sự nguy hiểm vẫn đang chờ: TV MAN.' },
          { s: 'son', t: 'Được. Tao gọi tiếp viện ngay. Đội quân thử nghiệm của Mỹ và Việt Nam sẽ tới bãi đáp.' },
          { s: 'don', t: 'Còn Lôn thì tụi tao đi bê nó lên. Không đợi được nữa.' }
        ] }
      ], () => this.finish());
    }
    moveOutside() {
      const g = this.game, R = this.rig, B = this.boss;
      const o = this.outsideAt = this.outside ? this.outside.clone() : this.P(0, this.arena.rz + 4);
      // Mr. X (Phase 2 GLB) leaves the empty armour frame: hand his rig over to the cinematic actors
      const X = R.mrx; R.mrx = { root: new THREE.Group(), update() { }, rot() { }, setNameVisible() { }, dispose() { } };
      if (X.root.parent) X.root.parent.remove(X.root); X.root.position.set(0, 0, 0); X.root.rotation.set(0, 0, 0); X.kneel = true;
      if (B) { this.entities.splice(this.entities.indexOf(B), 1); B.dispose(); this.boss = null; }
      R.dispose(); this.rig = null; if (this.jammer) { this.jammer.dispose(); this.jammer = null; }
      for (const e of this.entities) e.dispose(); this.entities = [];
      this.clearCine(); this.fxs.clear();
      this.actor('mrx', X, o, Math.PI / 2);
      const ring = [['datA', 'dat', 3.2, 0.6], ['sonA', 'son', 3.0, -0.4], ['don', 'don', 3.4, 1.4], ['nhon', 'nhon', 3.6, 2.1], ['chon', 'chon', 3.4, -1.2]];
      for (const [key, kind, r, a] of ring) {
        const p = V3(o.x + Math.sin(Math.PI / 2 + a) * r, o.y, o.z + Math.cos(Math.PI / 2 + a) * r), yaw = Math.atan2(o.x - p.x, o.z - p.z);
        const rig = kind === 'dat' ? G.createUltraManDat({ name: 'Đạt' }) : kind === 'son' ? G.createZoroP2({ name: 'Sơn' }) : this.makeChar(kind);
        this.actor(key, rig, p, yaw);
      }
      g.player.teleport(V3(o.x + 6, o.y, o.z), -Math.PI / 2); if (g.player.char) g.player.char.root.visible = false;
    }
    finish() {
      const g = this.game, o = this.outsideAt || this.P(0, 0), keep = !!this.opts.keepMrX, cb = this.opts.onComplete;
      const res = { mrx: null, outside: o.clone() };
      if (keep && this.cine.mrx) { res.mrx = this.cine.mrx.rig; delete this.cine.mrx; }
      this.done = true; this.phase = 'done';
      if (g.state) g.state.talos = { done: true, at: Date.now() };
      this.end();
      g.player.teleport(V3(o.x + 2.5, o.y, o.z + 2), -Math.PI / 2); if (g.player.char) g.player.char.root.visible = true;
      g.ui.questBanner('CHƯƠNG 2 HOÀN THÀNH', 'Mr. X đã khai: TV Man và nơi giam Lôn', true);
      if (g.saveNow) g.saveNow('talos');
      if (cb) cb(res); else if (res.mrx) res.mrx.dispose();
    }
    end(silent) {
      const g = this.game;
      if (this.dat) { this.dat.off(); this.dat = null; }
      this.clearCine(); this.clearLair();   /* [C] flesh room props */
      if (this.rig) { this.rig.dispose(); this.rig = null; }
      if (this.jammer) { this.jammer.dispose(); this.jammer = null; }
      if (this.fxs) this.fxs.clear();
      if (this.hud) { this.hud.dispose(); this.hud = null; }
      this.patchPlayer(false); this.timers = []; this.camDrive = null;
      if (this.saved) { g.player.maxHp = this.saved.maxHp; g.player.hp = Math.max(1, Math.min(this.saved.maxHp, this.saved.hp)); this.saved = null; }
      if (this.hiddenNpcs) { for (const n of this.hiddenNpcs) n.visible = true; this.hiddenNpcs = null; }
      if (g.player.char) g.player.char.root.visible = true;
      if (g.ui.waypoint) g.ui.waypoint(null);
      super.end(silent); this.boss = null; if (!this.done) this.phase = null;
    }
  }

  G.TalosBoss = TalosBoss; G.TalosEncounter = TalosEncounter; G.TalosJammer = Jammer; G.TalosDatControl = DatControl;
  G.TalosSonAlly = SonAlly; G.talosRifleman = rifleman; G.TalosHud = TalosHud; // reused by the Part 4 story (Camera Man / TV Man fights)
  // ONE entry point for the Part 4 story: runs the whole Chapter-2 sequence on the Trường Sa boss floor.
  //   opts: { onComplete(res), skipIntro, hp, jammerUses, jamDur, keepMrX, center:{x,z}, outside:{x,z}, rx, rz }
  // [C] 26/11 user "load đơ quá, cho khu này nhầy nhụa từ đầu": the flesh room is built (and its shaders compiled) while chapter 5 loads
  // the Trường Sa research hall, so the area is already covered in flesh when the player walks in and the Mr. X scene starts without
  // the ~1.3 s freeze. Only for the Tillagemon boss (not ?oldtalos).
  G.prebuildTalosLair = function (game) {
    game = game || G.game; if (!game || game.worldId !== 'truongsa' || new URLSearchParams(location.search).has('oldtalos')) return false;
    const T = game.talos = game.talos || new TalosEncounter(game); if (T.active || T.lair) return false;
    const A = G.P4_TRUONGSA && G.P4_TRUONGSA.anchors && G.P4_TRUONGSA.anchors.boss; if (!A) return false;
    const c = { x: A[0] + 0.5, z: A[2] + 0.5 };
    T.gy = (x, z) => game.world.groundY(x, z, 24); T.C = V3(c.x, T.gy(c.x, c.z), c.z);
    try {
      if (!T.preRig) {   // the boss model too: parsing Tillagemon.glb (12 MB) was most of the remaining stall at the start of the scene
        T.preRig = new TalosRig({ assembled: false, onEvent: (t, d) => T.onRig(t, d), groundY: (x, z, y) => game.world.groundY(x, z, y) });
        try { T.preRig.update(0.016, 0); } catch (e) { }
        T.preRig.root.visible = false;
      }
      T.buildLair(T.P(0, -4)); T.lair.pre = true;
      // compile every new shader now, while the chapter loads: the boss and a Mr. X model are put far under the map and shown for the
      // compile only (three.js compiles visible objects). The Mr. X copy stays hidden so its programs stay cached for the scene's own.
      const far = V3(T.C.x, -600, T.C.z);
      T.preRig.root.position.copy(far); T.preRig.root.visible = true; game.scene.add(T.preRig.root);
      if (!T.warmMrx && G.GlbRig) { try { T.warmMrx = new G.GlbRig('MrX_Phase1', { name: 'Mr. X', scale: 0.9, height: 3.0, brighten: 0.45 }); T.warmMrx.root.position.copy(far); game.scene.add(T.warmMrx.root); if (T.warmMrx.update) T.warmMrx.update(0.016, 0); } catch (e) { T.warmMrx = null; } }
      // [Đợt 2 – A2-6] Mr. X phase 2 (his model is swapped in when the armour comes apart, in the middle of the cutscene): built + compiled here too, mounted later
      if (!PRE_MRX2 && G.GlbRig && !(G.A2 && G.A2.off('nopremrx2'))) { try { PRE_MRX2 = new G.GlbRig('MrX_Phase2', { name: 'Mr. X', scale: 0.95, height: 3.3, brighten: 0.55 }); PRE_MRX2.root.position.copy(far); game.scene.add(PRE_MRX2.root); if (PRE_MRX2.update) PRE_MRX2.update(0.016, 0); } catch (e) { PRE_MRX2 = null; } }
      // their own lights stay off during this compile: the shaders must be built for the light count the game really uses (lightpool_c.js)
      const offL = []; for (const o of [T.preRig && T.preRig.root, T.warmMrx && T.warmMrx.root, PRE_MRX2 && PRE_MRX2.root]) if (o) o.traverse(c => { if (c.isLight && c.visible) { c.visible = false; offL.push(c); } });
      const keepPre = PRE_MRX2;
      const done = () => { if (T.preRig) T.preRig.root.visible = false; if (T.warmMrx) T.warmMrx.root.visible = false; if (keepPre && PRE_MRX2 === keepPre) keepPre.root.visible = false; for (const c of offL) c.visible = true; };
      const R = game.renderer;
      if (R && R.compileAsync) R.compileAsync(game.scene, game.camera).then(done, done); else { if (R && R.compile) R.compile(game.scene, game.camera); done(); }
    } catch (e) { console.warn('[talos] prebuild', e); return false; }
    return true;
  };
  G.startTalosBattle = function (game, opts) { game = game || G.game; game.talos = game.talos || new TalosEncounter(game); return game.talos.start(opts); };
})();
