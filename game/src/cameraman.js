// cameraman.js — CAMERA MAN (Phần 4 · mini boss trên đảo nghiên cứu Trường Sa — hư cấu)
// Self-contained module, loaded AFTER talos.js (reuses G.TalosFX when present). Nothing else is edited.
//   CameraManRig   ~3.0 m security robot built from boxes / cylinders on a procedural bone rig. The head is a big
//                  camera assembly: boxy body, lens barrel (glass, rotating iris, zoom = scale z), flash panel on top,
//                  blinking red REC light, antenna. Chest "viewfinder" screen (canvas HUD), shoulder sub-camera pods,
//                  forearm laser emitters, back thruster pack with exhaust, 3 small sub-camera drones orbiting the head.
//   CameraDroneRig small hovering turret drone (phase 2 minions)
//   CameraManFX    persistent skill visuals (beam, sight line, sweep sector, reticle, preview bolts) on top of TalosFX
//   CAMERAMAN_MOVES timings shared by the boss AI and the preview page
//   G.cameraFlashBlind(game, seconds)  white "blinded" screen overlay for the player
// When the combat engine is present (game build) part 2 adds G.CameraManBoss and G.CameraDrone.
// Audio: only the project's existing clips (reload, reloadDone, songhoa, parry, magic, bowRelease, explode...).
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
  const angD = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const H = Math.PI / 2;
  const COL = { gun: '#5a626d', graph: '#383d45', black: '#16181c', steel: '#9aa3ac', dark: '#262a30' };

  // ================================================================== blinding flash overlay (player)
  G.cameraFlashBlind = function (game, seconds) {
    const s = seconds || 1.5; if (typeof document === 'undefined') return null;
    let el = document.getElementById('camFlashBlind');
    if (!el) {
      el = document.createElement('div'); el.id = 'camFlashBlind';
      el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:90;opacity:0;background:radial-gradient(circle at 50% 46%,#ffffff 0%,#fffef6 40%,#f3efe2 100%)';
      document.body.appendChild(el);
    }
    el.style.transition = 'none'; el.style.opacity = '1'; void el.offsetWidth;
    el.style.transition = 'opacity ' + s + 's cubic-bezier(.55,0,.85,.6) 0.15s'; el.style.opacity = '0';
    G.cameraBlindUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + s * 1000;
    return el;
  };
  G.cameraFlashBlindClear = function () { const el = typeof document !== 'undefined' && document.getElementById('camFlashBlind'); if (el) el.remove(); };

  // ================================================================== no-op stand-in when talos.js is missing
  const NullFX = { ring() { }, flash() { }, sparks() { }, dust() { }, smoke() { }, sweep() { }, lane() { }, arcs() { }, missile() { }, update() { }, clear() { } };
  const makeBaseFX = scene => G.TalosFX ? new G.TalosFX(scene) : Object.create(NullFX);

  // ================================================================== CameraManFX (persistent skill visuals)
  // [B] FX geometry shared for the session (dispose = no-op, so _drop() leaves it alone): a beam / line / reticle / bolt no longer builds
  // and frees 1-8 geometries per use. ?nomodelcache = old per-effect geometry.
  const CFX_OLD = new URLSearchParams(location.search).has('nomodelcache'), CFX_GEO = new Map();
  function cg(type, ...a) {
    if (CFX_OLD) return new THREE[type](...a);
    const k = type + ':' + a.join(','); let g = CFX_GEO.get(k);
    if (!g) { g = new THREE[type](...a); g.dispose = function () { }; CFX_GEO.set(k, g); }
    return g;
  }
  class CameraManFX {
    constructor(scene, base) { this.scene = scene; this.own = !base; this.base = base || makeBaseFX(scene); this.h = []; }
    _mesh(geo, color, op, add) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, blending: add === false ? THREE.NormalBlending : THREE.AdditiveBlending }));
      m.frustumCulled = false; this.scene.add(m); return m;
    }
    _h(objs, tick, life) { const h = { objs, tick, life: life == null ? Infinity : life, t: 0, dead: false }; h.kill = () => { h.dead = true; }; this.h.push(h); return h; }
    _drop(h) { for (const o of h.objs) { if (o.parent) o.parent.remove(o); o.traverse(q => { if (q.geometry) q.geometry.dispose(); if (q.material) q.material.dispose(); }); } }
    update(dt) {
      if (this.own) this.base.update(dt);
      for (let i = this.h.length - 1; i >= 0; i--) {
        const h = this.h[i]; h.t += dt;
        if (!h.dead && h.tick && h.tick(dt, h) === false) h.dead = true;
        if (h.t >= h.life) h.dead = true;
        if (h.dead) { this._drop(h); this.h.splice(i, 1); }
      }
    }
    clear() { for (const h of this.h) this._drop(h); this.h = []; }
    dispose() { this.clear(); if (this.own) this.base.clear(); }
    // straight energy beam from → to (core + glow), set() every frame
    beam(color, width) {
      const core = this._mesh(cg('BoxGeometry', 1, 1, 1), '#fff4ea', 0), glow = this._mesh(cg('BoxGeometry', 1, 1, 1), color || '#ff3a2a', 0);
      const tip = this._mesh(cg('SphereGeometry', 1, 12, 8), color || '#ff6a4a', 0);
      const h = this._h([core, glow, tip], (dt, h) => { if (h.on) { const f = 0.85 + Math.random() * 0.3; glow.material.opacity = 0.42 * f; core.material.opacity = 0.95; tip.material.opacity = 0.7 * f; } });
      const w0 = width || 0.6;
      h.set = (from, to, w, on) => {
        const L = Math.max(0.05, from.distanceTo(to)), ww = w || w0; h.on = on !== false;
        for (const [m, k] of [[core, 0.32], [glow, 1]]) { m.scale.set(ww * k, ww * k, L); m.position.copy(from).lerp(to, 0.5); m.lookAt(to); }
        tip.position.copy(to); tip.scale.setScalar(ww * 0.9);
        if (!h.on) { core.material.opacity = 0; glow.material.opacity = 0; tip.material.opacity = 0; }
      };
      return h;
    }
    // thin sight / telegraph line (pulses while `blink`)
    line(color, w) {
      const m = this._mesh(cg('BoxGeometry', 1, 1, 1), color || '#ff2020', 0.6), ww = w || 0.04;
      const h = this._h([m], (dt, h) => { m.material.opacity = h.blink ? 0.35 + 0.45 * Math.abs(Math.sin(h.t * 22)) : h.op != null ? h.op : 0.7; });
      h.set = (from, to, op, blink) => { const L = Math.max(0.05, from.distanceTo(to)); m.scale.set(ww, ww, L); m.position.copy(from).lerp(to, 0.5); m.lookAt(to); h.op = op; h.blink = !!blink; };
      return h;
    }
    // ground sector yaw0 → yaw1 (game yaw: forward = (sin, cos)) — laser sweep telegraph
    sector(center, yaw0, yaw1, r, color, life) {
      const a = Math.min(yaw0, yaw1), len = Math.abs(yaw1 - yaw0);
      const fill = this._mesh(new THREE.RingGeometry(0.8, r, 40, 1, a - H, len), color || '#ff3a2a', 0.1, false);
      const edge = this._mesh(new THREE.RingGeometry(r - 0.18, r, 40, 1, a - H, len), color || '#ff3a2a', 0.6, false);
      for (const m of [fill, edge]) { m.rotation.x = -H; m.position.set(center.x, center.y + 0.07, center.z); }
      return this._h([fill, edge], (dt, h) => { const k = h.t / h.life; fill.material.opacity = 0.08 + 0.2 * k; edge.material.opacity = 0.4 + 0.35 * Math.abs(Math.sin(h.t * 14)); }, life);
    }
    // red target-lock reticle on the ground (k: 0 → 1 tightens)
    reticle(color) {
      const g = new THREE.Group(), c = color || '#ff2a2a';
      const mk = (geo, op) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); m.rotation.x = -H; g.add(m); return m; };
      const outer = mk(cg('RingGeometry', 1.75, 1.9, 48), 0.8), inner = mk(cg('RingGeometry', 0.42, 0.52, 32), 0.9);
      for (let i = 0; i < 4; i++) { const t = mk(cg('PlaneGeometry', 0.12, 0.7), 0.9); const a = i * H; t.position.set(Math.sin(a) * 1.25, 0, Math.cos(a) * 1.25); t.rotation.z = a; }
      const dot = mk(cg('CircleGeometry', 0.14, 16), 1);
      g.frustumCulled = false; this.scene.add(g);
      const h = this._h([g], (dt, h) => { g.rotation.y += dt * (1.5 + (h.k || 0) * 6); dot.material.opacity = 0.5 + 0.5 * Math.abs(Math.sin(h.t * 16)); });
      h.set = (pos, k) => { h.k = k; g.position.set(pos.x, pos.y + 0.1, pos.z); g.scale.setScalar(lerp(1.6, 0.9, ease(k))); outer.material.opacity = k >= 1 ? 1 : 0.7; };
      return h;
    }
    // own-mesh energy bolt (preview only; the game uses game.projectiles)
    bolt(from, to, speed, color, onHit) {
      const m = this._mesh(cg('BoxGeometry', 0.1, 0.1, 0.8), '#e8fdff', 1), gl = this._mesh(cg('BoxGeometry', 0.26, 0.26, 1.0), color || '#28c8ff', 0.5);
      const dir = to.clone().sub(from), L = dir.length(); dir.normalize(); const T = L / (speed || 30);
      const place = p => { for (const o of [m, gl]) { o.position.copy(p); o.lookAt(p.clone().add(dir)); } };
      place(from);
      return this._h([m, gl], (dt, h) => { const k = Math.min(1, h.t / T); place(from.clone().addScaledVector(dir, L * k)); if (k >= 1) { this.base.flash(to.clone(), 0.9, color || '#5ad8ff', 0.25); this.base.sparks(to.clone(), 8, color || '#7fe8ff', 4, 0.4); if (onHit) onHit(to); return false; } });
    }
  }

  // ================================================================== shared rig helpers
  function mat(rig, color, o) {
    o = o || {};
    const p = { color, metalness: o.metal == null ? 0.5 : o.metal, roughness: o.rough == null ? 0.42 : o.rough };
    if (o.emissive) { p.emissive = o.emissive; p.emissiveIntensity = o.ei == null ? 1 : o.ei; }
    if (o.transparent) { p.transparent = true; p.opacity = o.opacity == null ? 1 : o.opacity; p.depthWrite = false; }
    if (o.additive) p.blending = THREE.AdditiveBlending;
    const m = new THREE.MeshStandardMaterial(p); m.userData.baseEmissive = m.emissive.clone(); m.userData.baseEI = m.emissiveIntensity;
    rig.mats.push(m); return m;
  }
  // small hovering camera drone body (unit size, scale the returned group)
  function droneBody(M, eye, big) {
    const g = new THREE.Group(), add = (geo, m, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); g.add(o); return o; };
    add(new THREE.BoxGeometry(0.24, 0.16, 0.24), M.Gm, 0, 0, 0);
    add(new THREE.BoxGeometry(0.16, 0.05, 0.16), M.Bk, 0, 0.1, -0.01);
    add(new THREE.CylinderGeometry(0.068, 0.075, 0.1, 14), M.Gr, 0, 0, 0.16, H, 0, 0);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 14), M.Gl, 0, 0, 0.212, H, 0, 0);
    add(new THREE.SphereGeometry(0.024, 8, 6), eye, 0, 0, 0.214);
    add(new THREE.TorusGeometry(0.19, 0.012, 6, 28), M.Cy, 0, -0.01, 0, H, 0, 0);
    for (const s of [1, -1]) add(new THREE.BoxGeometry(0.035, 0.09, 0.18), M.Bk, s * 0.14, 0, -0.01);
    add(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4), M.St, 0.06, 0.17, -0.06);
    const rotors = [];
    if (big) {
      for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        add(new THREE.BoxGeometry(0.2, 0.025, 0.035), M.Bk, sx * 0.17, 0.05, sz * 0.13, 0, sx * sz * 0.65, 0);
        const r = add(new THREE.CylinderGeometry(0.1, 0.1, 0.008, 12), M.Rt, sx * 0.25, 0.075, sz * 0.2); rotors.push(r);
        add(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 6), M.St, sx * 0.25, 0.06, sz * 0.2);
      }
      add(new THREE.CylinderGeometry(0.025, 0.03, 0.2, 8), M.St, 0, -0.1, 0.1, H, 0, 0);
      add(new THREE.BoxGeometry(0.1, 0.05, 0.1), M.Bk, 0, -0.1, 0.02);
    }
    g.userData.rotors = rotors; return g;
  }

  // ================================================================== CameraManRig
  class CameraManRig {
    constructor(opts) {
      opts = opts || {};
      this.opts = opts; this.name = opts.name || 'Camera Man';
      this.root = new THREE.Group(); this.model = new THREE.Group(); this.root.add(this.model);
      this.bones = {}; this.parts = {}; this.mats = []; this.armour = []; this.drones = [];
      this.timers = {}; this.durs = {}; this.t = Math.random() * 4; this.yaw = 0; this.targetYaw = 0; this.speed = 0; this.ph = 0; this.prevS = 0;
      this.hover = 0; this.hv = 0; this.turnRate = 5; this.kneel = false; this.defeated = false; this.overexposed = false; this.cur = {};
      this.screenMode = 'watch'; this.droneOut = 0; this.flashV = 0; this.defT = 0; this.fx = opts.fx || null; this.droneGoals = null;
      this._build();
      this.nameTag = G.makeNameTag ? G.makeNameTag(this.name, opts.tagColor || '#ff5a4a') : null;
      if (this.nameTag) { this.nameTag.position.y = 3.85; this.root.add(this.nameTag); this.nameTag.visible = false; }
    }
    bone(name, parent, x, y, z) {
      const g = new THREE.Group(), pv = V3(x, y, z), pp = parent ? parent.userData.pivot : V3(0, 0, 0);
      g.position.copy(pv).sub(pp); g.userData.pivot = pv; g.userData.rest = g.position.clone();
      (parent || this.model).add(g); this.bones[name] = g; return g;
    }
    sub(parent, x, y, z) { const g = new THREE.Group(), pv = V3(x, y, z), pp = parent.userData.pivot; g.position.copy(pv).sub(pp); g.userData.pivot = pv; parent.add(g); return g; }
    box(p, w, h, d, m, x, y, z, rx, ry, rz) { const pv = p.userData.pivot, o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o; }
    cyl(p, r1, r2, h, m, x, y, z, rx, ry, rz, seg) { const pv = p.userData.pivot, o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 14), m); o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o; }
    sph(p, r, m, x, y, z) { const pv = p.userData.pivot, o = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m); o.position.set(x - pv.x, y - pv.y, z - pv.z); p.add(o); return o; }
    tor(p, r, tube, m, x, y, z, rx, ry) { const pv = p.userData.pivot, o = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 36), m); o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, 0); p.add(o); return o; }

    _build() {
      const M = this.M = {
        Gm: mat(this, COL.gun, { metal: 0.62, rough: 0.36 }), Gr: mat(this, COL.graph, { metal: 0.55, rough: 0.45 }),
        Bk: mat(this, COL.black, { metal: 0.3, rough: 0.7 }), St: mat(this, COL.steel, { metal: 0.8, rough: 0.25 }), Dk: mat(this, COL.dark, { metal: 0.5, rough: 0.5 }),
        Gl: mat(this, '#0a1824', { metal: 0.95, rough: 0.06, emissive: '#0b3550', ei: 0.6 }),
        Cy: mat(this, '#0d3a44', { emissive: '#6ff4ff', ei: 1.4, metal: 0, rough: 0.5 }),
        LG: mat(this, '#0d3a44', { emissive: '#7ff6ff', ei: 1.6, metal: 0, rough: 0.4 }),
        R: mat(this, '#3a0505', { emissive: '#ff2222', ei: 2.5, metal: 0, rough: 0.5 }),
        FL: mat(this, '#d8dde0', { emissive: '#ffffff', ei: 0.25, metal: 0.1, rough: 0.3 }),
        DE: mat(this, '#2a0a0a', { emissive: '#7ff6ff', ei: 2.0, metal: 0, rough: 0.5 }),
        Rt: mat(this, '#202428', { transparent: true, opacity: 0.45, metal: 0.2, rough: 0.6 }),
        Sc: mat(this, '#1a2a30', { emissive: '#3ad8f0', ei: 0.7, metal: 0, rough: 0.6 })
      };
      this.armour = [M.Gm, M.Gr, M.Dk, M.St];
      const TH = this.M.TH = new THREE.MeshBasicMaterial({ color: '#8ff8ff', transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }); this.mats.push(TH);
      const md = this.model; md.userData.pivot = V3(0, 0, 0);
      const { Gm, Gr, Bk, St, Dk, Gl, Cy, LG, R, FL } = M;
      // ---- skeleton
      const hips = this.bone('hips', null, 0, 1.36, 0), torso = this.bone('torso', hips, 0, 1.52, 0), head = this.bone('head', torso, 0, 2.5, 0);
      const shL = this.bone('shL', torso, 0.68, 2.3, 0), elbL = this.bone('elbL', shL, 0.74, 1.78, 0.02), handL = this.bone('handL', elbL, 0.76, 1.22, 0.05);
      const shR = this.bone('shR', torso, -0.68, 2.3, 0), elbR = this.bone('elbR', shR, -0.74, 1.78, 0.02), handR = this.bone('handR', elbR, -0.76, 1.22, 0.05);
      const legL = this.bone('legL', hips, 0.26, 1.3, 0), kneeL = this.bone('kneeL', legL, 0.28, 0.76, 0.03), footL = this.bone('footL', kneeL, 0.28, 0.17, 0);
      const legR = this.bone('legR', hips, -0.26, 1.3, 0), kneeR = this.bone('kneeR', legR, -0.28, 0.76, 0.03), footR = this.bone('footR', kneeR, -0.28, 0.17, 0);
      const pack = this.bone('pack', torso, 0, 2.05, -0.36);
      // ---- pelvis
      this.box(hips, 0.7, 0.26, 0.44, Gr, 0, 1.38, 0); this.box(hips, 0.74, 0.07, 0.48, Bk, 0, 1.5, 0);
      this.box(hips, 0.26, 0.22, 0.1, Gm, 0, 1.3, 0.22); this.box(hips, 0.16, 0.04, 0.02, Cy, 0, 1.33, 0.275);
      for (const s of [1, -1]) this.box(hips, 0.08, 0.3, 0.36, Gm, s * 0.39, 1.33, 0, 0, 0, s * 0.12);
      // ---- legs
      for (const s of [1, -1]) {
        const L = s > 0, x = s * 0.27, leg = L ? legL : legR, knee = L ? kneeL : kneeR, foot = L ? footL : footR;
        this.cyl(leg, 0.13, 0.13, 0.24, Bk, s * 0.26, 1.3, 0, 0, 0, H);
        this.box(leg, 0.3, 0.5, 0.34, Gm, x, 1.04, 0); this.box(leg, 0.24, 0.36, 0.06, Gr, x, 1.07, 0.19); this.box(leg, 0.06, 0.4, 0.26, Dk, x + s * 0.16, 1.05, 0);
        this.cyl(knee, 0.11, 0.11, 0.26, Bk, x, 0.77, 0.03, 0, 0, H); this.box(knee, 0.22, 0.18, 0.1, Gr, x, 0.79, 0.19, -0.15);
        this.box(knee, 0.28, 0.46, 0.32, Gm, x, 0.5, 0.0); this.box(knee, 0.24, 0.4, 0.06, Gr, x, 0.52, 0.18); this.box(knee, 0.03, 0.26, 0.02, Cy, x, 0.52, 0.215);
        this.box(knee, 0.2, 0.16, 0.1, Dk, x, 0.38, -0.2); this.cyl(knee, 0.05, 0.07, 0.08, St, x, 0.36, -0.27, H, 0, 0);
        this.box(foot, 0.3, 0.16, 0.5, Bk, x, 0.08, 0.06); this.box(foot, 0.31, 0.1, 0.16, Gr, x, 0.09, 0.34); this.box(foot, 0.24, 0.08, 0.12, Gm, x, 0.18, 0.12);
      }
      // ---- torso: chest, viewfinder screen, abdomen, lats, collar
      this.box(torso, 0.66, 0.3, 0.42, Bk, 0, 1.66, 0); for (const y of [1.6, 1.7, 1.8]) this.box(torso, 0.5, 0.07, 0.06, Gr, 0, y, 0.22);
      this.box(torso, 1.0, 0.62, 0.58, Gm, 0, 2.06, 0);
      for (const s of [1, -1]) { this.box(torso, 0.24, 0.5, 0.08, Gr, s * 0.38, 2.08, 0.3, 0, s * 0.18, 0); this.box(torso, 0.14, 0.46, 0.44, Gr, s * 0.54, 1.98, -0.02); this.box(torso, 0.02, 0.2, 0.02, Cy, s * 0.48, 2.12, 0.355); }
      this.box(torso, 0.48, 0.34, 0.05, Bk, 0, 2.08, 0.34);
      const sc = this.parts.screenCanvas = document.createElement('canvas'); sc.width = 192; sc.height = 120; this.sctx = sc.getContext('2d');
      const tex = this.parts.screenTex = new THREE.CanvasTexture(sc); if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
      const scm = new THREE.MeshBasicMaterial({ map: tex }); this.mats.push(scm);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.27), scm); scr.position.set(0, 2.08 - 1.52, 0.368); torso.add(scr); this.parts.screen = scr;
      this.box(torso, 0.64, 0.12, 0.46, Gr, 0, 2.42, -0.02); this.box(torso, 0.6, 0.025, 0.02, Cy, 0, 2.31, 0.3);
      for (const s of [1, -1]) this.box(torso, 0.16, 0.2, 0.36, Gm, s * 0.26, 2.47, -0.04, 0, 0, -s * 0.25);
      // ---- shoulder sub-camera pods
      this.parts.pods = [];
      for (const s of [1, -1]) {
        this.box(torso, 0.26, 0.08, 0.26, Bk, s * 0.7, 2.56, -0.04);
        const pod = this.sub(torso, s * 0.7, 2.66, -0.04); this.parts.pods.push(pod);
        this.box(pod, 0.2, 0.15, 0.24, Gr, s * 0.7, 2.68, -0.04); this.cyl(pod, 0.05, 0.055, 0.1, Gm, s * 0.7, 2.68, 0.12, H, 0, 0);
        this.cyl(pod, 0.038, 0.038, 0.01, Gl, s * 0.7, 2.68, 0.172, H, 0, 0); this.sph(pod, 0.018, R, s * 0.77, 2.75, 0.08);
      }
      // ---- back thruster pack
      this.box(pack, 0.66, 0.7, 0.26, Gr, 0, 2.02, -0.43); this.box(pack, 0.5, 0.5, 0.06, Dk, 0, 2.06, -0.58);
      for (const s of [1, -1]) { this.box(pack, 0.08, 0.6, 0.2, Gm, s * 0.37, 2.0, -0.44); this.box(pack, 0.02, 0.36, 0.02, Cy, s * 0.14, 2.08, -0.615); }
      this.box(pack, 0.12, 0.3, 0.12, Bk, 0, 2.5, -0.44); this.parts.flames = [];
      for (const s of [1, -1]) {
        this.cyl(pack, 0.09, 0.13, 0.26, St, s * 0.19, 1.6, -0.48); this.cyl(pack, 0.1, 0.1, 0.02, Cy, s * 0.19, 1.47, -0.48);
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 12, 1, true), TH); f.rotation.x = Math.PI; const fp = pack.userData.pivot; f.position.set(s * 0.19 - fp.x, 1.22 - fp.y, -0.48 - fp.z); pack.add(f); this.parts.flames.push(f);
      }
      // ---- arms (both forearms carry a laser emitter barrel)
      this.parts.muzzles = {};
      for (const s of [1, -1]) {
        const L = s > 0, sh = L ? shL : shR, el = L ? elbL : elbR, hd = L ? handL : handR, x = s * 0.75;
        this.sph(sh, 0.14, Bk, s * 0.69, 2.3, 0); this.box(sh, 0.42, 0.3, 0.5, Gm, s * 0.79, 2.39, 0, 0, 0, -s * 0.14); this.box(sh, 0.44, 0.06, 0.52, Bk, s * 0.81, 2.23, 0, 0, 0, -s * 0.14);
        this.box(sh, 0.02, 0.16, 0.3, Cy, s * 1.0, 2.38, 0, 0, 0, -s * 0.14);
        this.box(sh, 0.22, 0.42, 0.24, Gr, s * 0.74, 2.0, 0);
        this.cyl(el, 0.1, 0.1, 0.24, Bk, s * 0.74, 1.78, 0.02, 0, 0, H);
        this.box(el, 0.26, 0.44, 0.28, Gm, x, 1.52, 0.03); this.box(el, 0.28, 0.08, 0.3, Gr, x, 1.33, 0.03);
        this.cyl(el, 0.055, 0.065, 0.36, St, x, 1.5, 0.19); this.cyl(el, 0.07, 0.07, 0.05, Dk, x, 1.35, 0.19); this.cyl(el, 0.072, 0.072, 0.02, Cy, x, 1.62, 0.19);
        this.parts.muzzles[L ? 'L' : 'R'] = this.sub(el, x, 1.3, 0.19);
        const tip = this.sph(el, 0.04, LG, x, 1.31, 0.19); this.parts['emit' + (L ? 'L' : 'R')] = tip;
        this.box(hd, 0.2, 0.2, 0.22, Bk, s * 0.76, 1.15, 0.04); this.box(hd, 0.18, 0.13, 0.2, Gr, s * 0.76, 1.0, 0.06);
      }
      // ---- the camera head
      this.cyl(head, 0.13, 0.15, 0.2, Bk, 0, 2.53, 0);
      this.box(head, 0.74, 0.48, 0.56, Gm, 0, 2.78, -0.02); this.box(head, 0.6, 0.06, 0.5, Gr, 0, 3.05, -0.04);
      this.box(head, 0.58, 0.44, 0.06, Bk, 0, 2.77, 0.28);
      this.box(head, 0.14, 0.42, 0.34, Gr, -0.43, 2.76, 0.06); for (let i = 0; i < 4; i++) this.box(head, 0.02, 0.3, 0.03, Bk, -0.5, 2.76, -0.06 + i * 0.08);
      for (const s of [1, -1]) { this.cyl(head, 0.11, 0.11, 0.05, Gr, s * (s > 0 ? 0.385 : 0.5), 2.86, -0.12, 0, 0, H); this.tor(head, 0.09, 0.012, Cy, s * (s > 0 ? 0.41 : 0.525), 2.86, -0.12, 0, H); }
      this.box(head, 0.02, 0.24, 0.22, Cy, 0.375, 2.7, 0.08);
      this.box(head, 0.36, 0.24, 0.02, M.Sc, -0.08, 2.78, -0.305); this.box(head, 0.18, 0.14, 0.14, Bk, 0.2, 2.9, -0.36);
      this.box(head, 0.16, 0.04, 0.14, Bk, 0.14, 3.09, 0.06); this.box(head, 0.34, 0.16, 0.18, Gr, 0.14, 3.19, 0.08);
      this.parts.flashPanel = this.box(head, 0.28, 0.1, 0.02, FL, 0.14, 3.2, 0.175);
      this.cyl(head, 0.08, 0.08, 0.05, St, -0.2, 3.1, -0.02); this.cyl(head, 0.04, 0.04, 0.05, M.R, -0.3, 3.1, 0.14);
      this.box(head, 0.09, 0.07, 0.04, Bk, -0.26, 2.94, 0.31); this.parts.rec = this.sph(head, 0.032, R, -0.26, 2.94, 0.335);
      this.cyl(head, 0.012, 0.016, 0.38, St, -0.3, 3.27, -0.18); this.sph(head, 0.026, R, -0.3, 3.47, -0.18);
      // lens assembly (zoom = scale z of this group)
      const lens = this.parts.lens = this.sub(head, 0, 2.76, 0.31);
      this.cyl(lens, 0.25, 0.25, 0.06, St, 0, 2.76, 0.34, H, 0, 0, 24); this.cyl(lens, 0.23, 0.23, 0.16, Gr, 0, 2.76, 0.45, H, 0, 0, 24);
      this.cyl(lens, 0.245, 0.245, 0.08, Bk, 0, 2.76, 0.52, H, 0, 0, 24);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; this.box(lens, 0.03, 0.03, 0.08, Dk, Math.cos(a) * 0.25, 2.76 + Math.sin(a) * 0.25, 0.52, 0, 0, a); }
      this.cyl(lens, 0.21, 0.22, 0.12, Gm, 0, 2.76, 0.62, H, 0, 0, 24); this.tor(lens, 0.2, 0.016, Cy, 0, 2.76, 0.6, 0, 0);
      this.cyl(lens, 0.225, 0.225, 0.04, St, 0, 2.76, 0.69, H, 0, 0, 24);
      this.cyl(lens, 0.18, 0.18, 0.02, Gl, 0, 2.76, 0.695, H, 0, 0, 24);
      const iris = this.parts.iris = this.sub(lens, 0, 2.76, 0.708);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; this.box(iris, 0.11, 0.045, 0.006, Dk, Math.cos(a) * 0.11, 2.76 + Math.sin(a) * 0.11, 0.708, 0, 0, a + 1.1); }
      this.parts.irisRing = this.tor(iris, 0.1, 0.01, LG, 0, 2.76, 0.709, 0, 0);
      this.parts.pupil = this.cyl(lens, 0.05, 0.05, 0.01, LG, 0, 2.76, 0.712, H, 0, 0, 16);
      const fg = this.parts.flashGlow = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.mats.push(fg.material); fg.position.set(0, 0, 0.42); lens.add(fg); fg.visible = false;
      const crk = this.parts.cracks = new THREE.Group(); crk.position.set(0, 0, 0.405); lens.add(crk); crk.visible = false;
      const cm = new THREE.MeshBasicMaterial({ color: '#e6f2f8' }); this.mats.push(cm);
      for (const [a, l] of [[0.3, 0.16], [1.4, 0.13], [2.5, 0.17], [3.6, 0.1], [4.6, 0.15], [5.5, 0.12]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(l, 0.008, 0.004), cm); c.position.set(0.04 + Math.cos(a) * l / 2, 0.03 + Math.sin(a) * l / 2, 0); c.rotation.z = a; crk.add(c); }
      // ---- orbiting sub-camera drones
      for (let i = 0; i < 3; i++) { const d = droneBody(M, M.DE, false); d.scale.setScalar(0.85); md.add(d); this.drones.push(d); }
      this.lensMats = [LG];
      this._drawScreen(true);
    }

    // ---------------------------------------------------------------- rig contract
    face(yaw, instant) { this.targetYaw = yaw || 0; if (instant) this.yaw = this.targetYaw; }
    setAnim() { }
    setScaleMul() { }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = !!v; }
    flash() { this.timers.flash = 0.14; }
    setPose(name, k) { if (name === 'stagger') { this.timers.stagger = Math.max(this.timers.stagger || 0, 0.15); this.durs.stagger = this.durs.stagger || 0.6; } }
    trigger(k, dur) { const d = dur == null ? 0.6 : dur; this.timers[k] = d; this.durs[k] = d; if (k === 'taunt') this._snapped = false; if (k === 'flashBurst') this.flashV = 2.2; }
    stop(k) { this.timers[k] = 0; }
    _k(n) { const d = this.durs[n] || 1; return clamp(1 - (this.timers[n] || 0) / d, 0, 1); }
    on(n) { return (this.timers[n] || 0) > 0; }
    emit(type, data) { if (this.opts.onEvent) this.opts.onEvent(type, data, this); }
    wpos(obj, out) { return (obj || this.root).getWorldPosition(out || V3()); }
    lensPos() { return this.parts.lens.localToWorld(V3(0, 0, 0.44)); }
    headPos() { return this.wpos(this.bones.head).add(V3(0, 0.3, 0)); }
    muzzlePos(side) { return this.wpos(this.parts.muzzles[side === 'L' ? 'L' : 'R']); }
    packPos() { return this.wpos(this.bones.pack); }
    droneWorldPos(i) { return this.wpos(this.drones[((i % 3) + 3) % 3]); }
    footPos(side) { return this.wpos(this.bones[side === 'L' ? 'footL' : 'footR']); }

    // ---------------------------------------------------------------- chest viewfinder (canvas HUD)
    _drawScreen(force) {
      const blink = Math.floor(this.t * 2) % 2 === 0, sec = Math.floor(this.t), mode = this.defeated ? 'off' : this.overexposed ? 'over' : this.screenMode;
      const key = mode + '|' + (mode === 'off' ? Math.floor(this.t * 8) : blink + '|' + sec);
      if (!force && key === this._scrKey) return; this._scrKey = key;
      const c = this.sctx, W = 192, Hh = 120;
      c.fillStyle = mode === 'over' ? '#e8f6f8' : '#04161c'; c.fillRect(0, 0, W, Hh);
      if (mode === 'off') {
        for (let i = 0; i < 260; i++) { const v = Math.random() * 120 | 0; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.random() * W, Math.random() * Hh, 4, 2); }
        c.fillStyle = '#000a'; c.fillRect(0, 48, W, 26); c.fillStyle = '#ff5a4a'; c.font = 'bold 17px Arial'; c.textAlign = 'center'; c.fillText('MẤT TÍN HIỆU', W / 2, 67);
      } else {
        const cy = mode === 'over' ? '#5a7a80' : '#6ff4ff'; c.strokeStyle = cy; c.lineWidth = 3;
        for (const [x, y, dx, dy] of [[8, 8, 1, 1], [W - 8, 8, -1, 1], [8, Hh - 8, 1, -1], [W - 8, Hh - 8, -1, -1]]) { c.beginPath(); c.moveTo(x + dx * 22, y); c.lineTo(x, y); c.lineTo(x, y + dy * 16); c.stroke(); }
        c.lineWidth = 1.5; c.beginPath(); c.moveTo(W / 2 - 14, Hh / 2); c.lineTo(W / 2 + 14, Hh / 2); c.moveTo(W / 2, Hh / 2 - 10); c.lineTo(W / 2, Hh / 2 + 10); c.stroke();
        c.strokeRect(W / 2 - 30, Hh / 2 - 20, 60, 40);
        if (blink || mode === 'over') { c.fillStyle = '#ff2a2a'; c.beginPath(); c.arc(22, 22, 6, 0, 7); c.fill(); }
        c.fillStyle = mode === 'over' ? '#3a4a50' : '#ffffff'; c.font = 'bold 14px Arial'; c.textAlign = 'left'; c.fillText('REC', 32, 27);
        c.strokeStyle = cy; c.strokeRect(W - 46, 15, 28, 13); c.fillStyle = cy; c.fillRect(W - 18, 18, 3, 7); c.fillRect(W - 43, 18, 18, 7);
        const mm = String(Math.floor(sec / 60) % 60).padStart(2, '0'), ss = String(sec % 60).padStart(2, '0');
        c.font = '12px monospace'; c.fillStyle = cy; c.fillText('00:' + mm + ':' + ss, 16, Hh - 14);
        c.textAlign = 'right'; c.font = 'bold 11px Arial'; c.fillText(mode === 'over' ? 'QUÁ SÁNG' : mode === 'pano' ? 'TOÀN CẢNH' : 'GIÁM SÁT', W - 14, Hh - 14);
      }
      this.parts.screenTex.needsUpdate = true;
    }

    // ---------------------------------------------------------------- per-frame pose
    _pose(dt) {
      const T = this.timers, on = n => (T[n] || 0) > 0, k = n => this._k(n), b = this.bones, t = this.t;
      const P = { hipsY: 0, tX: 0.03, tY: 0, tZ: 0, legL: 0, legR: 0, kneeL: 0.06, kneeR: 0.06, shLx: 0.05, shLz: 0.12, elbL: -0.22, shRx: 0.05, shRz: -0.12, elbR: -0.22, headX: 0, headY: 0, headZ: 0, zoom: 0, thrust: 0, out: 0, podY: 0 };
      const sp = this.speed, w = clamp(sp / 3, 0, 1.4), dead = this.kneel || this.defeated;
      const s0 = Math.sin(t * 0.42), scan = 0.55 * Math.sign(s0) * Math.min(1, Math.abs(s0) * 1.7);
      P.podY = Math.sin(t * 0.8) * 0.7; P.zoom = 0.12 + 0.18 * Math.max(0, Math.sin(t * 0.9 + 1));
      if (w > 0.05 && !dead) {
        this.ph += dt * (2.4 + sp * 1.25); const s = Math.sin(this.ph), m = Math.min(1, w);
        P.legL = s * 0.5 * m; P.legR = -P.legL; P.kneeL = 0.08 + Math.max(0, s) * 0.9 * m; P.kneeR = 0.08 + Math.max(0, -s) * 0.9 * m;
        P.hipsY = -Math.abs(Math.cos(this.ph)) * 0.06 * m; P.tZ = s * 0.04 * m; P.tX = 0.08 * m;
        P.shLx = -s * 0.4 * m; P.shRx = s * 0.4 * m; P.elbL = -0.35; P.elbR = -0.35; P.headY = scan * 0.3;
        if (Math.sign(s) !== Math.sign(this.prevS) && this.prevS !== 0) this.emit('step', s > 0 ? 'R' : 'L');
        this.prevS = s;
      } else { this.prevS = 0; P.headY = scan; P.headX = 0.06 * Math.sin(t * 0.31); P.tX += Math.sin(t * 1.4) * 0.015; P.shLz += Math.sin(t * 1.4) * 0.02; P.shRz -= Math.sin(t * 1.4) * 0.02; }
      P.tY = clamp(angD(this.yaw, this.lookYaw != null ? this.lookYaw : this.targetYaw), -0.6, 0.6) * 0.6;
      const skill = ['laserAim', 'laserFire', 'flashCharge', 'flashBurst', 'droneLaunch', 'volley', 'dashPrep', 'dash', 'zoomCharge', 'zoomFire', 'taunt'].some(on);
      if (skill) { P.headY = 0; P.headX = 0; }
      if (on('hover')) P.thrust = Math.max(P.thrust, 0.8);
      if (on('laserAim') || on('laserFire')) {
        const f = on('laserFire'), j = f ? (Math.random() - 0.5) * 0.04 : 0;
        Object.assign(P, { shRx: -1.56 + j, shRz: -0.04, elbR: -0.04, shLx: -1.05, shLz: -0.3, elbL: -0.9, tY: P.tY - 0.22, tX: f ? -0.04 : 0.04, kneeL: 0.25, kneeR: 0.25, legL: -0.15, legR: 0.1, hipsY: -0.06 });
      }
      if (on('flashCharge')) { const e = ease(k('flashCharge')); Object.assign(P, { shLx: 0.35, shLz: 0.35 + 0.35 * e, shRx: 0.35, shRz: -0.35 - 0.35 * e, elbL: -0.6, elbR: -0.6, tX: -0.16 * e, headX: -0.12 * e, kneeL: 0.18, kneeR: 0.18 }); }
      if (on('flashBurst')) { const e = 1 - k('flashBurst'); Object.assign(P, { shLx: -0.25, shLz: 1.15 * e + 0.2, shRx: -0.25, shRz: -1.15 * e - 0.2, elbL: -0.2, elbR: -0.2, tX: 0.16 * e, headX: 0.12 * e }); }
      if (on('droneLaunch')) Object.assign(P, { shLx: -0.7, shLz: 0.95, shRx: -0.7, shRz: -0.95, elbL: -0.5, elbR: -0.5, headX: -0.28, tX: -0.08, out: 1 });
      if (on('volley')) Object.assign(P, { shRx: -1.5, shRz: -0.05, elbR: -0.05, shLx: -0.3, shLz: 0.8, elbL: -0.4, headX: 0, out: 1, tY: P.tY - 0.15 });
      if (on('dashPrep')) Object.assign(P, { kneeL: 0.75, kneeR: 0.75, legL: -0.45, legR: -0.45, hipsY: -0.2, tX: 0.32, shLx: 0.7, shRx: 0.7, shLz: 0.35, shRz: -0.35, elbL: -0.3, elbR: -0.3, thrust: 0.4 + 0.3 * Math.random() });
      if (on('dash')) Object.assign(P, { tX: 0.55, legL: 0.35, legR: 0.1, kneeL: 0.9, kneeR: 0.6, shLx: 1.0, shRx: 1.0, shLz: 0.3, shRz: -0.3, elbL: -0.1, elbR: -0.1, headX: -0.4, thrust: 1, hipsY: 0.02 });
      if (on('zoomCharge')) { const e = ease(k('zoomCharge')); Object.assign(P, { zoom: 1.0 * e, shLx: -2.15, shLz: 0.55, elbL: -1.75, shRx: -1.25, shRz: -0.1, elbR: -0.25, tX: 0.08, headX: 0.06, kneeL: 0.2, kneeR: 0.2, legL: -0.2, legR: 0.15 }); }
      if (on('zoomFire')) { const e = 1 - k('zoomFire'); Object.assign(P, { zoom: 1.0 * e, headX: -0.4 * e, tX: -0.12 * e, shRx: -1.25, elbR: -0.25, shLx: -1.2, shLz: 0.5, elbL: -1.2 }); }
      if (on('taunt')) {
        const kk = k('taunt'), e = Math.sin(Math.min(1, kk * 1.4) * Math.PI * 0.5);
        Object.assign(P, { shLx: -2.25 * e, shLz: 0.65 * e + 0.1, elbL: -1.9 * e, headZ: -0.22 * e, headX: 0.05, shRz: -0.3, tZ: 0.05 * e });
        if (kk > 0.55 && !this._snapped) { this._snapped = true; this.flashV = Math.max(this.flashV, 1.2); this.emit('snap', this.lensPos()); if (this.fx) this.fx.flash(this.lensPos(), 0.9, '#ffffff', 0.22); }
      }
      if (on('hit')) { const s = Math.sin(k('hit') * Math.PI); P.tX -= 0.12 * s; P.headX -= 0.3 * s; P.headZ += 0.18 * s * (this._hitSide || 1); }
      else this._hitSide = Math.random() < 0.5 ? -1 : 1;
      if (on('stagger')) { P.tX = -0.2 + Math.sin(t * 15) * 0.07; P.headX = -0.35 + Math.sin(t * 21) * 0.12; P.headZ = Math.sin(t * 9) * 0.25; P.shLz = 0.55; P.shRz = -0.55; P.kneeL = 0.35; P.kneeR = 0.35; P.hipsY = -0.08; P.zoom = 0.5 + 0.5 * Math.sin(t * 30); }
      if (dead) Object.assign(P, { legL: 0.05, legR: -0.25, kneeL: 1.55, kneeR: 1.45, hipsY: -0.56, tX: 0.36, tY: 0, tZ: 0.04, shLx: 0.25, shLz: 0.2, elbL: -0.15, shRx: 0.3, shRz: -0.22, elbR: -0.25, headX: lerp(0.1, 0.55, clamp(this.defT / 2.2, 0, 1)), headY: 0, headZ: 0.12, zoom: 0, out: 0 });
      // smoothing, defeat jitter
      const C = this.cur, sm = Math.min(1, dt * (on('dash') || on('flashBurst') || on('zoomFire') || on('hit') ? 16 : 9));
      for (const key in P) { if (C[key] == null) C[key] = P[key]; C[key] += (P[key] - C[key]) * sm; }
      const J = this.defeated && this.defT < 3 ? () => (Math.random() - 0.5) * 0.08 : () => 0;
      b.hips.position.y = b.hips.userData.rest.y + C.hipsY;
      b.torso.rotation.set(C.tX, C.tY, C.tZ);
      b.head.rotation.set(C.headX + J(), C.headY + J(), C.headZ + J());
      b.legL.rotation.x = C.legL; b.legR.rotation.x = C.legR; b.kneeL.rotation.x = C.kneeL; b.kneeR.rotation.x = C.kneeR;
      b.footL.rotation.x = -(C.legL + C.kneeL) * (dead ? 0.2 : 0.85); b.footR.rotation.x = -(C.legR + C.kneeR) * (dead ? 0.2 : 0.85);
      b.shL.rotation.set(C.shLx + J(), 0, C.shLz); b.elbL.rotation.x = C.elbL; b.shR.rotation.set(C.shRx + J(), 0, C.shRz); b.elbR.rotation.x = C.elbR;
      this.parts.lens.scale.z = 1 + C.zoom * 0.95;
      this.parts.iris.rotation.z += dt * (0.5 + C.zoom * 5); this.parts.irisRing.scale.setScalar(1.15 - C.zoom * 0.55);
      for (let i = 0; i < 2; i++) this.parts.pods[i].rotation.y = (i ? -1 : 1) * C.podY * (dead ? 0 : 1);
      this.droneOut = C.out; this._thrust = C.thrust;
    }
    _drones(dt) {
      const t = this.t, o = clamp(this.droneOut, 0, 1), dead = this.defeated;
      for (let i = 0; i < this.drones.length; i++) {
        const d = this.drones[i], a = t * 1.3 + i * Math.PI * 2 / 3;
        const ox = Math.sin(a) * 0.68, oz = Math.cos(a) * 0.68, oy = 3.12 + Math.sin(t * 2.3 + i) * 0.05;
        const F = this.droneGoals ? this.droneGoals[i] : [(i - 1) * 1.25, 3.55 + (i === 1 ? 0.35 : 0) + Math.sin(t * 3 + i) * 0.06, 1.0 + (i === 1 ? 0.2 : 0)];
        if (dead) { const k = clamp(this.defT / 1.2, 0, 1); d.position.set(lerp(ox, ox * 1.6, k), lerp(oy, 0.12, k * k), lerp(oz, oz * 1.6, k)); d.rotation.set(k * 1.4, a, k * 0.8); continue; }
        d.position.set(lerp(ox, F[0], o), lerp(oy, F[1], o), lerp(oz, F[2], o));
        d.rotation.set(0, lerp(a, 0, o), 0);
      }
    }
    _lights(dt) {
      const M = this.M, t = this.t, dead = this.defeated, over = this.overexposed || this.on('stagger');
      const fast = this.on('droneLaunch') || this.on('volley') || this.on('zoomCharge');
      let rec = (t % 1) < 0.6 ? 2.8 : 0.15; if (fast) rec = Math.sin(t * 25) > 0 ? 3.2 : 0.2;
      if (dead) rec = this.defT < 1.3 ? (Math.random() < 0.5 ? 2.5 : 0) : 0;
      M.R.emissiveIntensity = rec;
      // flash glow: charge grows, burst spikes then decays
      if (this.on('flashCharge')) this.flashV = Math.max(this.flashV, 0.08 + ease(this._k('flashCharge')) * 1.0 + Math.random() * 0.06);
      else this.flashV = Math.max(0, this.flashV - dt * (this.flashV > 1 ? 6 : 2.5));
      const fv = this.flashV, fg = this.parts.flashGlow; fg.visible = fv > 0.02; fg.scale.setScalar(0.12 + fv * 0.28); fg.material.opacity = Math.min(1, fv * 0.9);
      M.FL.emissiveIntensity = 0.25 + fv * 4;
      let lg = 1.4 + this.cur.zoom * 1.6 + fv * 3; M.LG.emissive.set(this.on('zoomCharge') || this.on('zoomFire') ? '#ff3a2a' : '#7ff6ff');
      if (over) { lg = Math.random() < 0.5 ? 5 : 0.3; M.LG.emissive.set('#ffffff'); }
      if (dead) lg = this.defT < 2 ? (Math.random() < 0.4 ? 1.5 : 0.1) * (1 - this.defT / 2) : 0;
      M.LG.emissiveIntensity = lg;
      M.Cy.emissiveIntensity = dead ? Math.max(0, 1.2 - this.defT * 0.6) * (Math.random() < 0.3 ? 0.2 : 1) : 1.3;
      M.Sc.emissiveIntensity = dead ? 0 : 0.7;
      M.DE.emissive.set(this.droneOut > 0.5 ? '#ff2a2a' : '#7ff6ff'); M.DE.emissiveIntensity = dead ? 0 : 2;
      const lit = (this.on('laserAim') ? 1.5 : 0) + (this.on('laserFire') ? 4 + Math.random() * 2 : 0);
      for (const s of ['L', 'R']) { const e = this.parts['emit' + s]; e.scale.setScalar(1 + (s === 'R' ? lit * 0.35 : 0)); }
      // thrusters
      const th = dead ? 0 : Math.max(this._thrust || 0, clamp((this.hover + this.hv) * 1.6, 0, 1));
      for (const f of this.parts.flames) { f.visible = th > 0.04; f.scale.set(0.7 + th * 0.5, 0.25 + th * (1.1 + Math.random() * 0.35), 0.7 + th * 0.5); f.position.y = (1.22 - 2.05) + 0.25 - f.scale.y * 0.25; }
      M.TH.opacity = 0.5 + 0.4 * th;
      // hit flash on the armour
      const fl = (this.timers.flash || 0) > 0;
      if (fl !== this._fl) { this._fl = fl; for (const m of this.armour) { if (fl) { m.emissive.set('#ff5a40'); m.emissiveIntensity = 0.55; } else { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; } } }
    }
    update(dt, speed) {
      this.t += dt;
      for (const k in this.timers) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      this.speed += ((speed || 0) - this.speed) * Math.min(1, dt * 6);
      const dy = angD(this.yaw, this.targetYaw), mx = this.turnRate * dt; this.yaw += clamp(dy, -mx, mx);
      this.model.rotation.y = this.yaw;
      this.hv += ((this.on('hover') && !this.defeated ? 0.55 : 0) - this.hv) * Math.min(1, dt * 4);
      this.model.position.y = (this.defeated ? 0 : this.hover) + this.hv + (this.hover + this.hv > 0.05 ? Math.sin(this.t * 3.2) * 0.04 : 0);
      if (this.defeated) { if (!this._wasDef) { this._wasDef = true; this.defT = 0; this.emit('defeat'); } this.defT += dt; } else if (this._wasDef) { this._wasDef = false; this.defT = 0; }
      this.parts.cracks.visible = this.defeated && this.defT > 0.15;
      this._pose(dt); this._drones(dt); this._lights(dt); this._drawScreen();
      if (this.defeated && this.fx) { // head sparks + smoke while it dies
        this._spk = (this._spk || 0) - dt;
        if (this._spk <= 0) { this._spk = this.defT < 3 ? 0.12 + Math.random() * 0.15 : 0.7 + Math.random() * 0.8; const p = this.headPos().add(V3((Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.4, (Math.random() - 0.5) * 0.6)); this.fx.sparks(p, this.defT < 3 ? 7 : 4, Math.random() < 0.5 ? '#7ff6ff' : '#ffd27a', 3.5, 0.45); if (Math.random() < 0.35) this.fx.smoke(this.headPos(), 2, '#2c2c30', 1.4); }
      }
      if (this.nameTag) this.nameTag.position.y = 3.85 + this.model.position.y;
    }
    dispose() {
      this.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
      for (const m of this.mats) m.dispose(); if (this.parts.screenTex) this.parts.screenTex.dispose();
      if (this.nameTag && G.disposeNameTag) G.disposeNameTag(this.nameTag);   // [B]
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }

  // ================================================================== CameraDroneRig (phase-2 turret drone)
  class CameraDroneRig {
    constructor(opts) {
      opts = opts || {}; this.opts = opts; this.name = opts.name || 'Camera phụ';
      this.root = new THREE.Group(); this.model = new THREE.Group(); this.root.add(this.model); this.mats = []; this.bones = {}; this.timers = {}; this.durs = {};
      this.t = Math.random() * 5; this.yaw = 0; this.targetYaw = 0; this.hover = 0; this.kneel = false; this.defeated = false; this.fallT = 0;
      const M = this.M = { Gm: mat(this, COL.gun, { metal: 0.62, rough: 0.36 }), Gr: mat(this, COL.graph, { metal: 0.55, rough: 0.45 }), Bk: mat(this, COL.black, { metal: 0.3, rough: 0.7 }), St: mat(this, COL.steel, { metal: 0.8, rough: 0.25 }),
        Gl: mat(this, '#0a1824', { metal: 0.95, rough: 0.06, emissive: '#0b3550', ei: 0.6 }), Cy: mat(this, '#0d3a44', { emissive: '#6ff4ff', ei: 1.4, metal: 0, rough: 0.5 }),
        Rt: mat(this, '#202428', { transparent: true, opacity: 0.45, metal: 0.2, rough: 0.6 }), E: mat(this, '#2a0a0a', { emissive: '#ff3a2a', ei: 2.2, metal: 0, rough: 0.5 }) };
      this.armour = [M.Gm, M.Gr];
      const body = this.body = droneBody(M, M.E, true); body.scale.setScalar(1.7); body.position.y = 2.3; this.model.add(body);
      this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, -0.1, 0.22); body.add(this.muzzle);
      this.nameTag = G.makeNameTag ? G.makeNameTag(this.name, opts.tagColor || '#ff8a6a') : null;
      if (this.nameTag) { this.nameTag.position.y = 3.1; this.root.add(this.nameTag); this.nameTag.visible = false; }
    }
    face(yaw, instant) { this.targetYaw = yaw || 0; if (instant) this.yaw = this.targetYaw; }
    setAnim() { } setScaleMul() { }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = !!v; }
    flash() { this.timers.flash = 0.12; }
    setPose() { }
    trigger(k, dur) { const d = dur == null ? 0.5 : dur; this.timers[k] = d; this.durs[k] = d; }
    stop(k) { this.timers[k] = 0; }
    on(n) { return (this.timers[n] || 0) > 0; }
    muzzlePos() { return this.muzzle.getWorldPosition(V3()); }
    update(dt) {
      this.t += dt; for (const k in this.timers) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      const dy = angD(this.yaw, this.targetYaw); this.yaw += clamp(dy, -8 * dt, 8 * dt); this.model.rotation.y = this.yaw;
      const b = this.body;
      if (this.defeated) { this.fallT += dt; const k = clamp(this.fallT / 0.7, 0, 1); b.position.y = lerp(2.3, 0.25, k * k); b.rotation.x += dt * 5; b.rotation.z += dt * 3; this.M.E.emissiveIntensity = 0; this.M.Cy.emissiveIntensity = 0.1; return; }
      b.position.y = 2.3 + this.hover + Math.sin(this.t * 3.1) * 0.08; b.rotation.z = Math.sin(this.t * 1.7) * 0.06; b.rotation.x = this.on('hit') ? -0.4 : this.on('aim') ? 0.12 : 0;
      for (const r of b.userData.rotors) r.rotation.y += dt * 40;
      this.M.E.emissiveIntensity = this.on('aim') ? 2 + 3 * Math.abs(Math.sin(this.t * 30)) : 1.6;
      const fl = (this.timers.flash || 0) > 0;
      if (fl !== this._fl) { this._fl = fl; for (const m of this.armour) { if (fl) { m.emissive.set('#ff5a40'); m.emissiveIntensity = 0.6; } else { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; } } }
    }
    dispose() { this.root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); for (const m of this.mats) m.dispose(); if (this.root.parent) this.root.parent.remove(this.root); }
  }

  // ================================================================== skill table (shared by the AI and the preview)
  // prep = telegraph / wind-up, exec = active frames, rec = recovery (punish window); cd = per-skill cooldown (s)
  const CAMERAMAN_MOVES = {
    flash: { name: 'Camera Flash', vi: 'Chụp Flash', prep: 0.9, exec: 0.3, rec: 0.8, cd: 10, cd2: 6.5, range: [0, 18], dmg: 3, blind: 1.5, cone: 0.45 },
    laser: { name: 'Sweeping Laser', vi: 'Tia laser quét', prep: 0.8, exec: 1.0, rec: 0.7, cd: 6.5, range: [0, 15], dmg: 8, len: 18, arc: 40, width: 0.55 },
    lock: { name: 'Target Lock + Volley', vi: 'Khóa mục tiêu', prep: 1.2, exec: 0.9, rec: 0.8, cd: 9, range: [4, 26], dmg: 4, bolts: 5, aoe: 1.6, speed: 26 },
    dash: { name: 'Thruster Dash', vi: 'Lướt phản lực', prep: 0.6, exec: 0.7, rec: 0.8, cd: 7, range: [4.5, 14], dmg: 8, speed: 20, width: 2.2 },
    zoom: { name: 'Zoom Shot', vi: 'Ống kính zoom', prep: 1.4, exec: 0.25, rec: 0.9, cd: 9, range: [7, 30], dmg: 13, speed: 46, lock: 0.3 },
    turrets: { name: 'Sub-camera Turrets', vi: 'Camera phụ', prep: 1.0, exec: 0.5, rec: 0.8, cd: 24, count: 3, droneHp: 30, droneDmg: 2.5 }
  };
  const ANIMS = ['idle', 'walk', 'hover', 'laserAim', 'laserFire', 'flashCharge', 'flashBurst', 'droneLaunch', 'volley', 'dash', 'hit', 'stagger', 'defeat', 'taunt'];

  G.CameraManRig = CameraManRig; G.CameraDroneRig = CameraDroneRig; G.CameraManFX = CameraManFX; G.CAMERAMAN_MOVES = CAMERAMAN_MOVES; G.CAMERAMAN_ANIMS = ANIMS;
  G.createCameraMan = opts => new CameraManRig(opts);
  G.createCameraDrone = opts => new CameraDroneRig(opts);

  // ================================================================== PART 2 — game integration (needs the combat engine)
  if (!G.FightEntity || !G.CombatManager) return;
  const C = G.Combat, MV = CAMERAMAN_MOVES;
  const live = h => h && h.alive && !h.downed && !h.passive;
  const SKILL_TIMERS = ['laserAim', 'laserFire', 'flashCharge', 'flashBurst', 'droneLaunch', 'volley', 'dashPrep', 'dash', 'zoomCharge', 'zoomFire', 'taunt', 'hover'];

  // ------------------------------------------------------------------ phase-2 sub-camera turret drone
  class CameraDrone extends G.FightEntity {
    constructor(fight, pos, o) {
      o = o || {};
      const rig = new CameraDroneRig({ name: o.name || 'Camera phụ' }); if (rig.setNameVisible) rig.setNameVisible(false);
      super(fight, { id: o.id || ('camdrone' + C.newId()), name: o.name || 'Camera phụ', team: 'enemy', kind: 'minion', rig, hp: o.hp || MV.turrets.droneHp, radius: 0.5, height: 2.9, speed: 3.6, pos, stats: { armor: 6, poise: 999, kbRes: 0.6 } });
      this.owner = o.owner || null; this.dmg = o.dmg || MV.turrets.droneDmg; this.staggerImmune = true; this.ang = o.angle != null ? o.angle : Math.random() * 6.28; this.dir = Math.random() < 0.5 ? 1 : -1;
      this.cd = { shot: 1.4 + Math.random() * 1.2 }; this.aimT = 0;
    }
    onZero() { this.hp = 0; this.alive = false; this.die(); }
    die() {
      super.die(); const g = this.game, p = this.rig.muzzlePos(); g.audio.play('explode');
      const F = this.owner && this.owner.fxs; if (F) { F.flash(p, 0.9, '#ffb060', 0.3); F.sparks(p, 14, '#ffd27a', 5, 0.6); F.smoke(p, 3, '#2a2a2e', 1.2); }
    }
    update(dt) {
      const g = this.game, f = this.fight; this.physics(dt); this.t += dt;
      if (!this.alive || this.passive || f.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      this.retarget -= dt;
      if (!live(this.target) || this.retarget <= 0) { this.retarget = 3; this.target = G.pickTarget(this, f, h => h.isPlayer); }
      const t = this.target; if (!t) { this.moveSpeed = 0; this.sync(dt); return; }
      if (C.bossRhythmOn) {
        if (this.runBossAction(dt)) { this.sync(dt); return; }
        if (this.cd.shot <= 0) {
          this.startBossAction({ prep:.45,strike:.3,recovery:.6,trigger:'aim',punishMiss:false,contactHit:()=>{
            const p=this.rig.muzzlePos(),dir=V3(Math.sin(this.yaw),0,Math.cos(this.yaw));
            if(C.los(p,t))g.projectiles.spawn({type:'plasma',pos:p,vel:dir.multiplyScalar(24),team:'enemy',dmg:this.dmg,owner:this,life:2,knock:1.5,poise:6});
            this.cd.shot=2.2+Math.random()*1.2;return true;
          }}); this.sync(dt); return;
        }
      }
      this.ang += dt * 0.35 * this.dir; if (Math.random() < dt * 0.15) this.dir *= -1;
      this.moveToward(t.pos.x + Math.sin(this.ang) * 7, t.pos.z + Math.cos(this.ang) * 7, this.speed, dt, 0.5); this.face(t);
      if (this.aimT > 0) {
        this.moveSpeed = 0;
        if ((this.aimT -= dt) <= 0) {
          const o = this.rig.muzzlePos(), tc = V3(t.pos.x, t.pos.y + Math.min(1.2, (t.height || 1.8) * 0.55), t.pos.z);
          if (C.los(o, t)) { g.projectiles.spawn({ type: 'plasma', pos: o, vel: tc.sub(o).normalize().multiplyScalar(24), team: 'enemy', dmg: this.dmg, owner: this, life: 2, knock: 1.5, poise: 6 }); g.audio.play('reloadDone'); }
          this.cd.shot = 2.2 + Math.random() * 1.2;
        }
      } else if (this.cd.shot <= 0) { this.aimT = 0.45; this.rig.trigger('aim', 0.45); }
      G.separateFighters(this, f, dt); this.sync(dt);
    }
    dispose() { if (this._disposed) return; this._disposed = true; super.dispose(); }
  }

  // ------------------------------------------------------------------ CAMERA MAN boss AI
  // states: detect → approach (strafe 6–10 m, thruster hop back when crowded) → prepare (telegraph) → execute → recover
  //         · overexposed (≥ 40 damage within 2 s: 1 s stagger, punish window) · defeated (passive, kneels, REC dies)
  class CameraManBoss extends G.FightEntity {
    constructor(fight, pos, opts) {
      opts = opts || {};
      const rig = new CameraManRig({ name: 'Camera Man', onEvent: opts.onRigEvent });
      super(fight, { id: 'cameraman', name: 'Camera Man', team: 'enemy', kind: 'boss', rig, hp: opts.hp || 520, radius: 0.9, height: 3.0, speed: 3.4, pos, heavy: true, stats: { armor: 20, poise: 999, kbRes: 0.85, resist: { fire: 0.8 } } });
      if (rig.setNameVisible) rig.setNameVisible(false);
      this.opts = opts; this.preferFn = opts.preferFn || null; this.onMove = opts.onMove || null; this.staggerImmune = true;
      this.ai = 'detect'; this.aiT = 1.3; this.st = 'detect'; this.move = null; this.mv = {}; this.pending = []; this.hits = []; this.overT = 0; this.overCd = 0; this.gcd = 0.4; this.orbit = 1;
      this.drones = []; this.phase2 = false; this.forceNext = null; this.told = {}; this.moveLog = []; this.hoverGoal = 0;
      this.cd = { flash: 4, laser: 1.2, lock: 3, dash: 2.5, zoom: 5, turrets: 0 };
      this.ownFx = !fight.fxs; this.fxs = fight.fxs || makeBaseFX(this.game.scene); this.cfx = new CameraManFX(this.game.scene, this.fxs);
      rig.fx = this.fxs; rig.turnRate = 6;
      this.initBoss([{ name: 'Giám sát', at: 1 }, { name: 'Ghi hình toàn cảnh', at: 0.5, speedMul: 1.1, enter: b => b.enterPhase2() }]);
      rig.trigger('taunt', 1.3);
    }
    get flashCd() { return this.phase2 ? MV.flash.cd2 : MV.flash.cd; }
    enterPhase2() {
      const g = this.game; this.phase2 = true; this.forceNext = 'turrets'; this.cd.turrets = 0; this.cd.flash = Math.min(this.cd.flash, 2); this.rig.screenMode = 'pano';
      g.ui && g.ui.questBanner && g.ui.questBanner('CẢNH BÁO', 'CAMERA MAN: CHẾ ĐỘ GHI HÌNH TOÀN CẢNH', false);
      g.audio.play('roar'); this.fxs.ring(this.pos, 6, '#ff3a2a', 0.9, { w: 0.2 }); this.fight.hudDirty = true;
    }
    onDamaged(res) {
      super.onDamaged(res);
      if (res.dmg > 0) { this.hits.push([this.t, res.dmg]); this.hits = this.hits.filter(h => this.t - h[0] < 2); if (this.hits.reduce((a, h) => a + h[1], 0) >= 40) this.overexpose(); }
    }
    onZero() {
      this.hp = 0; this.passive = true; this.ai = 'defeated'; this.st = 'defeated'; this.stopSkills(); this.rig.defeated = true; this.rig.hover = 0;
      for (const d of this.drones) if (d.alive) { d.hp = 0; d.alive = false; d.die(); }
      this.drones = []; const g = this.game; g.audio.play('explode'); g.audio.play('guardBreak');
      this.fxs.flash(this.rig.headPos(), 1.6, '#ffffff', 0.35); this.fxs.sparks(this.rig.headPos(), 26, '#7ff6ff', 6, 0.8); this.fxs.smoke(this.rig.headPos(), 6, '#2a2a2e', 2.2);
      this.fight.hudDirty = true; this.fight.onBossDown && this.fight.onBossDown(this);
    }
    stagger() { } // poise never interrupts it — only the overexposure window does
    setAI(ai, t, trig) { this.ai = ai; this.aiT = t; this.st = ai; if (trig) this.rig.trigger(trig, t); }
    later(t, fn) { this.pending.push({ t, fn }); }
    faceYaw(want, dt, rate) { this.yaw += clamp(angD(this.yaw, want), -rate * dt, rate * dt); this.rig.lookYaw = want; return Math.cos(angD(this.yaw, want)); }
    aimAt(t) { return Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z); }
    stopSkills() { for (const k of SKILL_TIMERS) this.rig.stop(k); this.pending = []; this.move = null; this.mv = {}; this.cfx.clear(); this.hoverGoal = 0; }
    interrupt(dur) { if (this.passive || this.ai === 'defeated') return false; this.stopSkills(); this.setAI('overexposed', dur || 1); this.rig.trigger('stagger', dur || 1); this.overT = dur || 1; return true; }
    overexpose() {
      if (this.overCd > 0 || this.passive || this.ai === 'defeated' || this.ai === 'overexposed') return;
      this.stopSkills(); this.setAI('overexposed', 1.0); this.st = 'stunned'; this.rig.trigger('stagger', 1.0); this.overT = 1.0; this.overCd = 6; this.hits = [];
      const g = this.game; C.vfx.text(this, 'QUÁ SÁNG!', '#fff6c0', true); this.fxs.flash(this.rig.lensPos(), 1.3, '#ffffff', 0.3); this.fxs.sparks(this.rig.headPos(), 12, '#7ff6ff', 4, 0.5); g.audio.play('guardBreak');
      if (!this.told.over) { this.told.over = 1; g.ui && g.ui.hint('Ống kính bị QUÁ SÁNG — Camera Man choáng 1 giây, dồn đòn ngay!'); }
    }
    clearPath(t) { const W = this.game.world, dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z, L = Math.hypot(dx, dz) || 1; return !W.raycast(this.pos.x, this.pos.y + 1.2, this.pos.z, dx / L, 0, dz / L, L, b => W.solidLUT[b]); }
    rayLen(from, dir, len) { const W = this.game.world, hit = W.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, len, b => W.solidLUT[b]); return hit ? Math.max(0.1, hit.dist - 0.05) : len; }
    update(dt) {
      const R = this.rig, f = this.fight, g = this.game; this.physics(dt); this.t += dt;
      if (this.ownFx) this.fxs.update(dt);
      if (!f.paused) this.cfx.update(dt);
      for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; if ((p.t -= dt) <= 0) { this.pending.splice(i, 1); if (!this.passive && !f.paused && this.ai !== 'overexposed') p.fn(); } }
      this.overT = Math.max(0, this.overT - dt); this.overCd = Math.max(0, this.overCd - dt); R.overexposed = this.overT > 0;
      this.armorMul = this.overT > 0 ? 1.3 : this.ai === 'recover' ? 1.15 : 1;
      R.hover += ((this.passive ? 0 : this.hoverGoal) - R.hover) * Math.min(1, dt * 5); this.hoverGoal = 0;
      if (!this.alive || this.passive || f.paused || this.scripted) { this.moveSpeed = 0; this.sync(dt); return; }
      this.updatePhase();
      if (this.drones.length) this.drones = this.drones.filter(d => d.alive);
      if (this.ai === 'overexposed') { this.moveSpeed = 0; if (Math.random() < dt * 6) this.fxs.sparks(R.lensPos(), 3, '#ffffff', 3, 0.3); if ((this.aiT -= dt) <= 0) this.setAI('recover', 0.5); this.sync(dt); return; }
      this.retarget -= dt;
      if (!live(this.target) || this.retarget <= 0) { this.retarget = 3.5; this.target = G.pickTarget(this, f, this.preferFn || (h => h.isPlayer)); }
      const t = this.target; if (!t) { this.moveSpeed = 0; this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - (t.radius || 0.4);
      switch (this.ai) {
        case 'detect': this.moveSpeed = 0; this.faceYaw(this.aimAt(t), dt, 3); if ((this.aiT -= dt) <= 0) this.setAI('approach', 0); break;
        case 'prepare': this.moveSpeed = 0; this.prepare(dt, t); break;
        case 'execute': this.execute(dt, t); break;
        case 'recover': this.moveSpeed = 0; this.faceYaw(this.aimAt(t), dt, 2); if ((this.aiT -= dt) <= 0) { this.setAI('approach', 0); this.gcd = 0.5 + Math.random() * 0.5; } break;
        default: {
          this.gcd -= dt;
          const id = this.gcd > 0 ? null : this.pick(t, d);
          if (id) this.begin(id, t, d); else this.strafe(dt, t, d);
        }
      }
      G.separateFighters(this, f, dt); this.sync(dt);
    }
    // keeps medium range (6–10 m) and circles like Iron Man; a thruster hop backwards when crowded
    strafe(dt, t, d) {
      const want = 8, ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1, close = d < 5;
      if (Math.random() < dt * 0.12) this.orbit *= -1;
      const gx = t.pos.x + ax / l * want - az / l * this.orbit * 3, gz = t.pos.z + az / l * want + ax / l * this.orbit * 3;
      const sp = close ? this.speed * 1.7 : d > 10.5 ? this.speed * 1.2 : this.speed * 0.8;
      const y0 = this.yaw; this.moveToward(gx, gz, sp, dt, 0.4); this.yaw = y0; this.faceYaw(this.aimAt(t), dt, 5);
      if (close) { this.hoverGoal = 0.5; if (!this.rig.on('hover')) this.rig.trigger('hover', 0.6); if (Math.random() < dt * 10) this.fxs.smoke(this.rig.packPos().add(V3(0, -0.7, -0.2)), 1, '#9ab8c0', 0.5); }
    }
    pick(t, d) {
      const c = this.cd, opts = [], add = (id, w) => { if (c[id] <= 0 && w > 0 && (!C.bossRhythmOn || C.inMoveRange(MV[id],d))) opts.push([id, w]); };
      if (this.forceNext && c[this.forceNext] <= 0) { const id = this.forceNext; this.forceNext = null; return id; }
      const facing = Math.cos(angD(this.yaw, this.aimAt(t)));
      if (d < MV.flash.range[1]) add('flash', this.phase2 ? 3 : 2);
      if (d < MV.laser.range[1]) add('laser', d > 3 ? 3 : 1.5);
      if (d > MV.lock.range[0]) add('lock', 2.5);
      if (d > MV.dash.range[0] && d < MV.dash.range[1] && facing > 0.4 && this.clearPath(t)) add('dash', d > 9 ? 3 : 1.6);
      if (d > MV.zoom.range[0]) add('zoom', d > 11 ? 4 : 2);
      if (this.phase2 && this.drones.length < 2) add('turrets', 5);
      if (!opts.length) return null;
      let r = Math.random() * opts.reduce((a, o) => a + o[1], 0); for (const o of opts) if ((r -= o[1]) <= 0) return o[0];
      return opts[0][0];
    }
    label(m) {
      const f = this.fight; this.skillLabel = m.vi; this.fight.hudDirty = true;
      if (f.moveLabel) f.moveLabel(m); else C.vfx.text(this, m.vi.toUpperCase(), '#ffd0c0');
    }
    hint(key, text) { if (this.told[key]) return; this.told[key] = 1; const ui = this.game.ui; if (ui && ui.hint) ui.hint(text, 3.2); }
    begin(id, t, d) {
      if (d == null) d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - (t.radius || 0.4);
      const m = MV[id], g = this.game, f = this.fight, R = this.rig;
      this.move = id; this.cd[id] = id === 'flash' ? this.flashCd : m.cd; this.mv = {}; this.setAI('prepare', m.prep); this.st = 'windup';
      this.label(m); this.moveLog.push({ id, t: this.t, hp: this.hp }); if (this.onMove) this.onMove(id, this);
      const aim = this.aimAt(t);
      switch (id) {
        case 'flash':
          R.trigger('flashCharge', m.prep); g.audio.play('reload'); for (const k of [0.3, 0.6, 0.82]) this.later(k, () => g.audio.play('reloadDone'));
          f.telegraphRing(this.pos.clone(), 2.6, m.prep, '#ffffff');
          this.hint('flash', 'Camera Man sắp CHỤP FLASH — quay mặt đi, nấp sau vật cản hoặc lăn né!'); break;
        case 'laser': {
          const side = Math.random() < 0.5 ? 1 : -1, half = m.arc / 2 * Math.PI / 180;
          this.mv.y0 = aim - half * side; this.mv.y1 = aim + half * side; this.mv.yaw = this.mv.y0; this.mv.dist = Math.max(4, d); this.mv.aimY = t.pos.y + Math.min(1.1, (t.height || 1.8) * 0.5);
          R.trigger('laserAim', m.prep); g.audio.play('reload');
          this.cfx.sector(this.pos, this.mv.y0, this.mv.y1, Math.min(m.len, this.mv.dist + 6), '#ff3a2a', m.prep);
          this.mv.tele = this.cfx.line('#ff3020', 0.05);
          this.hint('laser', 'Tia laser quét theo hình quạt đỏ — chạy ra khỏi vùng quạt hoặc nhảy lùi!'); break;
        }
        case 'lock':
          R.trigger('droneLaunch', m.prep + m.exec + 0.3); g.audio.play('reload'); g.audio.play('heli');
          this.mv.spot = t.pos.clone(); this.mv.ret = this.cfx.reticle('#ff2a2a');
          this.hint('lock', 'Camera phụ KHÓA MỤC TIÊU — chạy khỏi tâm ngắm đỏ trước khi loạt đạn bắn xuống!'); break;
        case 'dash': {
          const L = clamp(d + 2.5, 6, 14); this.mv.yaw = aim; this.mv.len = L;
          this.fxs.lane(this.pos.clone(), aim, L, m.width, '#ff4a2a', m.prep + 0.2); R.trigger('dashPrep', m.prep); g.audio.play('reload'); break;
        }
        case 'zoom':
          R.trigger('zoomCharge', m.prep); g.audio.play('reload'); this.mv.line = this.cfx.line('#ff1a1a', 0.035);
          this.hint('zoom', 'Ống kính ZOOM đang ngắm — di chuyển ngang ngay khi vạch đỏ nhấp nháy!'); break;
        case 'turrets': {
          R.trigger('droneLaunch', m.prep + m.exec); g.audio.play('door'); this.mv.pts = [];
          for (let i = 0; i < m.count; i++) {
            const a = aim + Math.PI + (i - 1) * 1.3, p = V3(this.pos.x + Math.sin(a) * 3.5, this.pos.y, this.pos.z + Math.cos(a) * 3.5);
            p.y = g.world.groundY(p.x, p.z, this.pos.y + 3); this.mv.pts.push(p); f.telegraphRing(p.clone(), 1.1, m.prep, '#7ff6ff');
          }
          break;
        }
      }
    }
    prepare(dt, t) {
      const m = MV[this.move], R = this.rig; this.aiT -= dt;
      if (this.move === 'laser' || this.move === 'dash') this.faceYaw(this.mv.yaw, dt, 6); else this.faceYaw(this.aimAt(t), dt, 4);
      if (this.move === 'laser' && this.mv.tele) { const fr = R.muzzlePos('R'), dir = this.laserDir(this.mv.y0, fr); this.mv.tele.set(fr, fr.clone().addScaledVector(dir, this.rayLen(fr, dir, m.len)), 0.6, true); }
      if (this.move === 'lock' && this.mv.ret) {
        if (this.aiT > 0.15) this.mv.spot.lerp(t.pos, Math.min(1, dt * 7));
        this.mv.ret.set(this.mv.spot, clamp(1 - this.aiT / m.prep, 0, 1));
      }
      if (this.move === 'zoom' && this.mv.line) {
        const lp = R.lensPos(); if (this.aiT > m.lock) this.mv.aim = V3(t.pos.x, t.pos.y + Math.min(1.1, (t.height || 1.8) * 0.55), t.pos.z);
        const dir = this.mv.aim.clone().sub(lp).normalize(), L = this.rayLen(lp, dir, 40); this.mv.line.set(lp, lp.clone().addScaledVector(dir, L), 0.75, this.aiT <= m.lock);
      }
      if (this.move === 'dash' && Math.random() < dt * 10) this.fxs.smoke(R.packPos().add(V3(0, -0.8, -0.25)), 1, '#9ab8c0', 0.5);
      if (this.aiT <= 0) this.startExec(t);
    }
    laserDir(yaw, from) { const dy = (this.mv.aimY - from.y) / Math.max(4, this.mv.dist); return V3(Math.sin(yaw), dy, Math.cos(yaw)).normalize(); }
    startExec(t) {
      const id = this.move, m = MV[id], g = this.game, f = this.fight, R = this.rig, M = this.dmgMul || 1;
      this.setAI('execute', m.exec); this.st = id;
      switch (id) {
        case 'flash': R.trigger('flashBurst', 0.5); if(C.bossRhythmOn)this.later(.1,()=>this.doFlash(m,M));else this.doFlash(m, M); break;
        case 'laser': R.trigger('laserFire', m.exec + 0.1); if (this.mv.tele) this.mv.tele.kill(); this.mv.beam = this.cfx.beam('#ff3a2a', m.width); this.mv.id = C.newId(); this.mv.spark = 0; g.audio.play('songhoa'); g.cameraShake && g.cameraShake(0.08, 0.3); break;
        case 'lock': {
          R.trigger('volley', m.exec + 0.3); const spot = this.mv.spot.clone(); spot.y = g.world.groundY(spot.x, spot.z, spot.y + 3);
          for (let i = 0; i < m.bolts; i++) this.later(i * 0.14, () => this.fireBolt(i, spot, m, M));
          const ret = this.mv.ret; this.later(m.bolts * 0.14 + 0.3, () => { if (ret) ret.kill(); }); break;
        }
        case 'dash': R.trigger('dash', m.exec); this.yaw = this.mv.yaw; this.mv.dir = V3(Math.sin(this.mv.yaw), 0, Math.cos(this.mv.yaw)); this.mv.id = C.newId(); this.mv.stuck = 0; this.mv.dist = 0; this.mv.trail = 0; g.audio.play('dodge'); g.audio.play('teleport'); break;
        case 'zoom': {
          R.trigger('zoomFire', 0.45); if (this.mv.line) this.mv.line.kill();
          const lp = R.lensPos(), dir = (this.mv.aim || V3(t.pos.x, t.pos.y + 1, t.pos.z)).clone().sub(lp).normalize();
          g.projectiles.spawn({ type: 'laser', pos: lp, vel: dir.multiplyScalar(m.speed), team: 'enemy', dmg: m.dmg * M, owner: this, life: 1.2, knock: 8, poise: 40, radius: 0.28 });
          this.fxs.flash(lp, 0.9, '#ff5a4a', 0.2); this.fxs.sparks(lp, 8, '#ff8a6a', 4, 0.3); g.audio.play('bowRelease'); g.audio.play('songhoa'); g.cameraShake && g.cameraShake(0.06, 0.2); break;
        }
        case 'turrets': this.spawnDrones(m); break;
      }
    }
    execute(dt, t) {
      const id = this.move, m = MV[id], f = this.fight, R = this.rig; this.aiT -= dt; this.moveSpeed = 0;
      if (id === 'laser' && this.mv.beam) {
        const k = clamp(1 - this.aiT / m.exec, 0, 1), yaw = lerp(this.mv.y0, this.mv.y1, k); this.yaw = yaw; this.rig.lookYaw = yaw;
        const fr = R.muzzlePos('R'), dir = this.laserDir(yaw, fr), L = this.rayLen(fr, dir, m.len), end = fr.clone().addScaledVector(dir, L);
        this.mv.beam.set(fr, end, m.width, true);
        if ((this.mv.spark -= dt) <= 0) { this.mv.spark = 0.05; this.fxs.sparks(end, 3, '#ff8a5a', 3, 0.3); }
        for (const h of f.targetsFor(this)) if (live(h) && C.segCylinder(fr, end, h, m.width * 0.5)) C.damage(h, { id: this.mv.id, amount: m.dmg * (this.dmgMul || 1), type: 'fire', source: this, from: fr.clone(), knock: 5, poise: 24, kind: 'laser' });
      }
      if (id === 'dash') {
        const want = m.speed * dt, moved = this.step(this.mv.dir.x * want, this.mv.dir.z * want); this.mv.dist += moved; this.moveSpeed = 8; this.yaw = this.mv.yaw; this.hoverGoal = 0.3;
        if ((this.mv.trail -= dt) <= 0) { this.mv.trail = 0.05; this.fxs.smoke(R.packPos().add(V3(0, -0.6, 0)), 1, '#8fdcf0', 0.45); }
        for (const h of f.targetsFor(this)) if (live(h) && Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < this.radius + (h.radius || 0.4) + 0.4) C.damage(h, { id: this.mv.id, amount: m.dmg * (this.dmgMul || 1), source: this, from: this.pos.clone(), knock: 10, poise: 40, kind: 'charge' });
        if (moved < want * 0.35) { if (++this.mv.stuck >= 2) { this.crash(); return; } } else this.mv.stuck = 0; // a wall / the arena edge stops it — never passes through
        if (this.mv.dist >= this.mv.len) this.aiT = 0;
      }
      if (this.aiT <= 0) { if (this.mv.beam) { this.mv.beam.kill(); this.mv.beam = null; } this.rig.stop('dash'); this.setAI('recover', m.rec); }
    }
    crash() {
      const g = this.game; this.rig.stop('dash'); this.setAI('recover', 1.4); this.rig.trigger('stagger', 0.7);
      g.audio.play('hitArmor'); g.audio.play('slam'); g.cameraShake && g.cameraShake(0.2, 0.35);
      const p = this.pos.clone().add(this.mv.dir.clone().multiplyScalar(this.radius + 0.3)); p.y += 1.4; this.fxs.sparks(p, 16, '#ffd27a', 6, 0.6); this.fxs.dust(this.pos.clone(), 8, 2.4);
      C.vfx.text(this, 'ĐÂM VÀO TƯỜNG!', '#ffd27a');
    }
    doFlash(m, M) {
      const g = this.game, f = this.fight, R = this.rig, lp = R.lensPos(), id = C.newId();
      this.fxs.flash(lp, 3.4, '#ffffff', 0.32); this.fxs.flash(lp, 8, '#fffbea', 0.16); this.fxs.ring(this.pos, m.range[1], '#ffffff', 0.55, { w: 0.03, op: 0.45 }); this.fxs.ring(this.pos, 5, '#ffffff', 0.4, { w: 0.25 });
      g.audio.play('parry'); g.audio.play('magic'); g.cameraShake && g.cameraShake(0.1, 0.25);
      const cam = g.camera, cd = V3();
      for (const h of f.targetsFor(this)) {
        if (!live(h)) continue;
        const dx = lp.x - h.pos.x, dz = lp.z - h.pos.z, dist = Math.hypot(dx, dz); if (dist > m.range[1]) continue;
        if ((h.invuln || 0) > 0) { C.vfx.text(h, 'NÉ', '#ffffff'); continue; }
        if (!C.los(lp, h)) continue; // behind cover
        let facing;
        if (h.isPlayer && cam) { cam.getWorldDirection(cd); const to = lp.clone().sub(cam.position).normalize(); facing = cd.dot(to); }
        else { const fy = h.facingYaw ? h.facingYaw() : (h.yaw || 0); facing = (Math.sin(fy) * dx + Math.cos(fy) * dz) / (dist || 1); }
        if (facing < m.cone) continue; // looking away
        C.damage(h, { id, amount: m.dmg * M, type: 'magic', source: this, from: lp.clone(), knock: 0, poise: 0, unblockable: true, kind: 'flash' });
        if (h.isPlayer) { G.cameraFlashBlind(g, m.blind); this.hint('blind', 'Bị LÓA MẮT! Lần sau hãy quay camera đi chỗ khác khi ống kính sáng trắng.'); }
        else if (h.stagger) h.stagger(0.8);
        C.vfx.text(h, 'LÓA MẮT!', '#ffffff');
      }
    }
    fireBolt(i, spot, m, M) {
      const g = this.game, o = this.rig.droneWorldPos(i), a = Math.random() * 6.28, r = i === 0 ? 0 : Math.random() * 1.3;
      const tp = V3(spot.x + Math.cos(a) * r, spot.y + 0.25, spot.z + Math.sin(a) * r), dir = tp.sub(o).normalize();
      g.projectiles.spawn({ type: 'plasma', pos: o, vel: dir.multiplyScalar(m.speed), team: 'enemy', dmg: m.dmg * M, owner: this, life: 2.2, aoe: m.aoe, knock: 3, poise: 12 });
      this.fxs.flash(o, 0.35, '#ff5a4a', 0.12); g.audio.play('bowRelease');
    }
    spawnDrones(m) {
      const g = this.game, f = this.fight, pts = this.mv.pts || [];
      for (let i = 0; i < m.count; i++) {
        const p = pts[i] || this.pos.clone(), dr = new CameraDrone(f, p, { owner: this, name: 'Camera phụ ' + (i + 1), angle: i * 2.1, hp: m.droneHp, dmg: m.droneDmg * (this.dmgMul || 1) });
        f.add(dr); this.drones.push(dr); this.fxs.ring(dr.pos, 1.4, '#7ff6ff', 0.6); this.fxs.sparks(dr.pos.clone().add(V3(0, 2.3, 0)), 10, '#7ff6ff', 4, 0.5);
      }
      g.audio.play('teleport'); this.hint('turrets', 'Camera phụ bay ra — phá hủy chúng (30 máu mỗi chiếc) để bớt đạn bắn lén!');
    }
    dispose() {
      if (this._disposed) return; this._disposed = true;
      this.stopSkills(); this.cfx.dispose(); if (this.ownFx) this.fxs.clear();
      for (const d of this.drones) if (!this.fight.entities.includes(d)) d.dispose();
      this.drones = []; G.cameraFlashBlindClear(); this.rig.fx = null;
      super.dispose();
    }
  }
  Object.assign(CameraManBoss.prototype, G.BossMixin);
  C.installBossStages(CameraManBoss, MV);
  G.CameraManBoss = CameraManBoss; G.CameraDrone = CameraDrone;
})();
