// tvman-model.js — TV MAN model from the concept sheet (built by the environment/character AI in D:\2026-11-19\workspace,
// file game/src/tvman.js there). Only its MODEL is used here; the boss AI, 7 skills, 3 phases, minions and the story
// fight live in tvman.js. This file plugs the model in through tvman.js's swap point: G.createTVManModel(opts).
//   · the source model faces -Z, the game faces +Z → the inner model is turned 180°
//   · it is ~7.2 m tall at scale 1 → scale 1.2 (~8.6 m) so it fits the 11 m deep chamber under Khu D
//   · the boss's animation names and screen modes are mapped onto the model's own ones
'use strict';
(function () {  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const C = G.Combat;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const angleDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

  // ------------------------------------------------------------------ materials
  function mat(rig, color, o) {
    o = o || {};
    const p = { color: color };
    if (!o.basic) {
      p.roughness = o.roughness == null ? 0.4 : o.roughness;
      p.metalness = o.metalness == null ? 0.55 : o.metalness;
      if (o.emissive) { p.emissive = o.emissive; p.emissiveIntensity = o.emissiveIntensity == null ? 1 : o.emissiveIntensity; }
    }
    if (o.transparent) { p.transparent = true; p.opacity = o.opacity == null ? 1 : o.opacity; p.depthWrite = o.depthWrite !== false; }
    const m = o.basic ? new THREE.MeshBasicMaterial(p) : new THREE.MeshStandardMaterial(p);
    m.userData.baseColor = new THREE.Color(color);
    m.userData.baseEmissive = m.emissive ? m.emissive.clone() : null;
    rig.mats.push(m);
    return m;
  }
  function box(parent, w, h, d, material, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z); parent.add(m); return m;
  }
  function cyl(parent, r, h, material, x, y, z, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.04, h, seg || 8), material);
    m.position.set(x, y, z); parent.add(m); return m;
  }
  function cone(parent, r, h, material, x, y, z, rot) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), material);
    m.position.set(x, y, z); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); parent.add(m); return m;
  }

  // CRT display textures are deliberately generated at low resolution: nearest
  // filtering gives the boss its readable Minecraft/voxel signal language.
  const screenCache = {};
  function screenTexture(state) {
    if (screenCache[state]) return screenCache[state];
    const c = document.createElement('canvas'); c.width = 128; c.height = 80;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    const purple = '#b75cff', white = '#f4f7ff', dark = '#120d1e';
    x.fillStyle = state === 'shutdown' ? '#030207' : state === 'overload' ? '#c37aff' : dark; x.fillRect(0, 0, 128, 80);
    if (state === 'static' || state === 'glitch') {
      for (let j = 0; j < 80; j += 4) {
        for (let i = 0; i < 128; i += 4) {
          const v = state === 'glitch' ? (Math.random() > 0.45 ? 245 : 28) : (130 + Math.random() * 125);
          x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; x.fillRect(i, j, 3, 3);
        }
      }
      if (state === 'glitch') { x.fillStyle = purple; for (let i = 0; i < 4; i++) x.fillRect(Math.random() * 128, 8 + Math.random() * 62, 20 + Math.random() * 32, 3); }
    } else if (state === 'normal') {
      x.fillStyle = white; x.fillRect(28, 27, 20, 7); x.fillRect(80, 27, 20, 7); x.fillRect(43, 51, 42, 7);
    } else if (state === 'aggressive') {
      x.fillStyle = purple; x.fillRect(18, 21, 42, 9); x.fillRect(69, 21, 42, 9); x.fillRect(34, 53, 60, 7);
      x.fillStyle = white; x.fillRect(24, 27, 29, 4); x.fillRect(75, 27, 29, 4);
    } else if (state === 'warning') {
      x.strokeStyle = '#ffae55'; x.lineWidth = 6; x.beginPath(); x.moveTo(64, 12); x.lineTo(105, 66); x.lineTo(23, 66); x.closePath(); x.stroke();
      x.fillStyle = '#ffae55'; x.fillRect(61, 29, 6, 20); x.fillRect(61, 54, 6, 6);
    } else if (state === 'target') {
      x.strokeStyle = purple; x.lineWidth = 4; x.strokeRect(12, 10, 104, 60);
      x.fillStyle = white; x.fillRect(43, 30, 42, 6); x.fillRect(61, 20, 6, 26); x.fillRect(61, 44, 6, 10);
    } else if (state === 'overload') {
      x.fillStyle = white; x.fillRect(8, 8, 112, 64); x.fillStyle = purple; x.fillRect(18, 18, 92, 44);
      x.fillStyle = white; x.fillRect(40, 35, 48, 9);
    }
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
    return (screenCache[state] = t);
  }

  // ------------------------------------------------------------------ TV MAN MODEL
  class TVManRig {
    constructor(opts) {
      opts = opts || {};
      this.name = opts.name || 'TV MAN';
      this.baseScale = opts.scale || 1;
      this.clone = !!opts.clone;
      this.root = new THREE.Group();
      this.model = new THREE.Group();
      this.model.scale.setScalar(this.baseScale);
      this.root.add(this.model);
      this.bones = {}; this.parts = {}; this.mats = [];
      this.display = 'normal'; this.action = null; this.actionT = 0; this.actionD = 0;
      this.t = Math.random() * 4; this.speed = 0; this.yaw = 0; this.targetYaw = 0;
      this.targetHead = 0; this.kneel = false; this.defeated = false; this.hover = 0;
      this._build(opts);
    }
    _bone(name, parent, x, y, z) {
      const g = new THREE.Group(); g.position.set(x, y, z); g.userData.base = V3(x, y, z); (parent || this.model).add(g); this.bones[name] = g; return g;
    }
    _build(opts) {
      const black = mat(this, '#080910', { roughness: 0.35, metalness: 0.78 });
      const graphite = mat(this, '#1b1d28', { roughness: 0.46, metalness: 0.72 });
      const edge = mat(this, '#45485a', { roughness: 0.3, metalness: 0.84 });
      const coat = mat(this, '#14131d', { roughness: 0.84, metalness: 0.12 });
      const coatEdge = mat(this, '#2c2638', { roughness: 0.72, metalness: 0.18 });
      const purple = mat(this, '#a83cff', { basic: true, emissive: '#8a1dff', emissiveIntensity: 1.8 });
      const purpleSoft = mat(this, '#d98bff', { basic: true, emissive: '#a743ff', emissiveIntensity: 1.3, transparent: true, opacity: 0.78 });
      const white = mat(this, '#f4f6ff', { basic: true, emissive: '#ffffff', emissiveIntensity: 1.8 });
      const darkGlass = mat(this, '#07050d', { roughness: 0.16, metalness: 0.2 });
      this.parts.coreMat = purple; this.parts.screenMat = white; this.parts.spikeMat = purpleSoft;
      const torso = this._bone('Chest_Armor', this.model, 0, 3.85, 0);
      this.parts.chest = torso;
      box(torso, 2.2, 1.75, 1.25, black, 0, 0, 0);
      box(torso, 1.85, 1.2, 1.38, graphite, 0, 0.16, -0.08);
      box(torso, 1.35, 0.45, 1.48, edge, 0, -0.5, -0.1);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.43, 16, 10), purple); core.position.set(0, 0.03, -0.75); torso.add(core); this.parts.core = core;
      const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.07, 8, 24), purpleSoft); coreRing.position.set(0, 0.03, -0.78); coreRing.rotation.x = Math.PI / 2; torso.add(coreRing); this.parts.coreRing = coreRing;
      const coreRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.035, 8, 24), purpleSoft); coreRing2.position.set(0, 0.03, -0.79); coreRing2.rotation.x = Math.PI / 2; torso.add(coreRing2); this.parts.coreRing2 = coreRing2;
      this.parts.coat = new THREE.Group(); torso.add(this.parts.coat);
      box(this.parts.coat, 1.12, 2.8, 0.18, coat, -0.58, -1.63, 0.24);
      box(this.parts.coat, 1.12, 2.8, 0.18, coat, 0.58, -1.63, 0.24);
      box(this.parts.coat, 2.15, 0.25, 0.42, coatEdge, 0, -2.98, 0.15);
      box(this.parts.coat, 0.18, 2.8, 0.54, coatEdge, -1.12, -1.63, 0.16);
      box(this.parts.coat, 0.18, 2.8, 0.54, coatEdge, 1.12, -1.63, 0.16);
      const waist = this._bone('Waist_Armor', torso, 0, -0.95, 0);
      box(waist, 1.72, 0.45, 1.1, black, 0, 0, 0); box(waist, 1.98, 0.22, 1.15, edge, 0, -0.22, -0.03);
      for (const side of [-1, 1]) {
        const s = side < 0 ? 'L' : 'R';
        const shoulder = this._bone('Shoulder_Armor_' + s, torso, side * 1.3, 0.58, 0);
        box(shoulder, 0.65, 0.5, 1.15, edge, 0, 0, 0);
        box(shoulder, 0.82, 0.24, 0.85, black, 0, 0.24, 0.05);
        const upper = this._bone('Upper_Arms_' + s, shoulder, 0, -0.72, 0);
        box(upper, 0.55, 1.35, 0.62, black, 0, 0, 0); box(upper, 0.67, 0.28, 0.68, graphite, 0, -0.32, -0.02);
        const fore = this._bone('Forearms_' + s, upper, 0, -1.23, 0);
        box(fore, 0.63, 1.12, 0.72, graphite, 0, 0, 0); box(fore, 0.72, 0.22, 0.78, edge, 0, 0.12, -0.04);
        const hand = this._bone('Mechanical_Hands_' + s, fore, 0, -0.78, -0.02);
        box(hand, 0.56, 0.5, 0.64, black, 0, 0, 0);
        for (let f = -1; f <= 1; f++) box(hand, 0.12, 0.42, 0.14, edge, f * 0.17, -0.36, -0.15);
      }
      const neck = this._bone('Neck_Joint', torso, 0, 1.06, 0);
      cyl(neck, 0.36, 0.42, black, 0, 0, 0, 10);
      for (let a = 0; a < 4; a++) cyl(neck, 0.09, 0.5, purpleSoft, Math.cos(a * Math.PI / 2) * 0.28, 0, Math.sin(a * Math.PI / 2) * 0.28, 6);
      const head = this._bone('TV_Head', neck, 0, 1.05, 0); this.parts.head = head;
      box(head, 2.4, 1.65, 1.7, black, 0, 0, 0);
      box(head, 2.2, 1.45, 0.18, edge, 0, 0, -0.88);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 1.08), new THREE.MeshBasicMaterial({ map: screenTexture('normal'), transparent: false })); scr.position.set(0, 0, -0.985); head.add(scr); this.parts.screen = scr;
      box(head, 0.18, 1.38, 0.12, graphite, -1.12, 0, -0.92); box(head, 0.18, 1.38, 0.12, graphite, 1.12, 0, -0.92);
      box(head, 0.7, 0.18, 1.72, graphite, -0.75, 0.78, 0); box(head, 0.7, 0.18, 1.72, graphite, 0.75, 0.78, 0);
      this.parts.headGlow = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.3, 0.04), new THREE.MeshBasicMaterial({ color: '#a43dff', transparent: true, opacity: 0.0, depthWrite: false })); this.parts.headGlow.position.set(0, 0, -1.01); head.add(this.parts.headGlow);
      const back = this._bone('Back_Screen_Modules', torso, 0, 0.3, 0.72); this.parts.back = back;
      box(back, 1.8, 1.4, 0.24, black, 0, 0, 0.35);
      for (const side of [-1, 1]) {
        const p = this._bone('Back_Spikes_' + (side < 0 ? 'L' : 'R'), back, side * 0.55, 0.42, 0.5);
        for (let i = 0; i < 3; i++) {
          const spike = cone(p, 0.17, 1.7 + i * 0.18, purpleSoft, (i - 1) * 0.32, 0.75 + i * 0.1, 0.18, [0.18 * side, 0, -0.22 * side]);
          spike.userData.energy = true;
        }
      }
      const legs = this._bone('Hips', waist, 0, -0.5, 0);
      for (const side of [-1, 1]) {
        const s = side < 0 ? 'L' : 'R';
        const thigh = this._bone('Upper_Legs_' + s, legs, side * 0.58, -0.42, 0);
        box(thigh, 0.68, 1.38, 0.78, black, 0, 0, 0); box(thigh, 0.78, 0.24, 0.85, graphite, 0, 0.2, -0.08);
        const shin = this._bone('Lower_Legs_' + s, thigh, 0, -1.28, 0);
        box(shin, 0.74, 1.5, 0.82, graphite, 0, 0, 0); box(shin, 0.82, 0.3, 0.88, edge, 0, 0.18, -0.08);
        const foot = this._bone('Mechanical_Feet_' + s, shin, 0, -0.88, -0.25);
        box(foot, 0.86, 0.46, 1.35, black, 0, 0, 0); box(foot, 0.96, 0.16, 1.4, edge, 0, 0.23, -0.02);
      }
      if (this.clone) { for (const m of this.mats) { if (m.color) m.color.lerp(new THREE.Color('#5c3480'), 0.35); if (m.emissive) m.emissive.set('#5a16a0'); } this.setDisplay('glitch'); }
      this._setScale = this.baseScale;
    }
    setDisplay(state) {
      state = state || 'normal'; this.display = state;
      if (this.parts.screen && this.parts.screen.material) this.parts.screen.material.map = screenTexture(state), this.parts.screen.material.needsUpdate = true;
      if (this.parts.headGlow) this.parts.headGlow.material.opacity = state === 'aggressive' || state === 'overload' ? 0.28 : state === 'warning' || state === 'target' ? 0.12 : 0;
      if (this.parts.coreMat && this.parts.coreMat.emissive) this.parts.coreMat.emissiveIntensity = state === 'overload' ? 4.5 : state === 'glitch' ? 2.8 : 1.8;
    }
    face(yaw, instant) {
      this.targetYaw = yaw;
      if (instant) this.yaw = yaw;
      this.root.rotation.y = this.yaw;
    }
    trigger(name, duration) {
      const d = duration == null ? ({ idle: 0.2, walk: 0.2, screenPulse: 1.35, signalDistortion: 1.2, screenDeployment: 1.4, coreBurst: 2.0, heavyImpact: 1.25, screenClones: 1.45, finalTransmission: 4.7, hit: 0.22, stagger: 0.8, phaseTransition: 1.1, overload: 2.1, defeated: 2.1, shutdown: 3.0 }[name] || 0.5) : duration;
      this.action = name; this.actionT = 0; this.actionD = d;
      if (name === 'screenPulse' || name === 'heavyImpact') this.setDisplay('warning');
      else if (name === 'signalDistortion' || name === 'screenClones') this.setDisplay('glitch');
      else if (name === 'coreBurst' || name === 'overload' || name === 'finalTransmission') this.setDisplay('overload');
      else if (name === 'shutdown') this.setDisplay('shutdown');
      else if (name === 'hit' || name === 'stagger') this.setDisplay('aggressive');
    }
    setScaleMul(k) { this.model.scale.setScalar(this.baseScale * k); this.scaleMul = k; }
    setNameVisible() {}
    update(dt, speed) {
      this.t += dt; this.speed = speed || 0; this.actionT += dt;
      const walk = Math.min(1, this.speed / 3.2), sway = Math.sin(this.t * (2.6 + walk * 2.2));
      this.yaw += angleDiff(this.yaw, this.targetYaw) * Math.min(1, dt * 8);
      this.root.rotation.y = this.yaw;
      const head = this.bones.TV_Head, neck = this.bones.Neck_Joint;
      this.targetHead += (0 - this.targetHead) * Math.min(1, dt * 4);
      head.rotation.y = this.targetHead + Math.sin(this.t * 0.7) * 0.015;
      neck.rotation.z = Math.sin(this.t * 0.8) * 0.02;
      const armL = this.bones.Upper_Arms_L, armR = this.bones.Upper_Arms_R;
      const foreL = this.bones.Forearms_L, foreR = this.bones.Forearms_R;
      if (walk && !this.action) { armL.rotation.x = sway * 0.18; armR.rotation.x = -sway * 0.18; foreL.rotation.x = -sway * 0.12; foreR.rotation.x = sway * 0.12; }
      else if (!this.action) { armL.rotation.x *= 0.9; armR.rotation.x *= 0.9; foreL.rotation.x *= 0.9; foreR.rotation.x *= 0.9; }
      const actionK = this.actionD ? clamp(this.actionT / this.actionD, 0, 1) : 1, pulse = 1 + Math.sin(this.t * 8) * 0.08;
      if (this.action === 'screenPulse') { armL.rotation.x = -0.35 * Math.sin(actionK * Math.PI); armR.rotation.x = -0.35 * Math.sin(actionK * Math.PI); head.rotation.y = 0; }
      if (this.action === 'heavyImpact') { armL.rotation.x = -1.5 + actionK * 1.6; armR.rotation.x = -1.5 + actionK * 1.6; }
      if (this.action === 'coreBurst' || this.action === 'finalTransmission') { this.parts.core.scale.setScalar(pulse); this.parts.coreRing.rotation.z += dt * 5; this.parts.coreRing2.rotation.z -= dt * 3; }
      if (this.parts.spikeMat && this.parts.spikeMat.emissive) this.parts.spikeMat.emissiveIntensity = 1.3 + (Math.sin(this.t * 5) + 1) * 0.65 + (this.display === 'overload' ? 2.5 : 0);
      if (this.kneel || this.defeated) { this.bones.Hips.rotation.x = -0.9; this.bones.TV_Head.rotation.x = 0.25; }
      else this.bones.Hips.rotation.x *= 0.9;
      if (this.action && this.actionT >= this.actionD && !['shutdown', 'defeated'].includes(this.action)) { this.action = null; this.setDisplay('normal'); }
    }
    createModule() {
      const g = new THREE.Group(), screen = box(g, 0.9, 0.65, 0.18, this.parts.screenMat, 0, 1.25, 0);
      screen.material = screenTexture('target') ? new THREE.MeshBasicMaterial({ map: screenTexture('target') }) : screen.material;
      screen.rotation.y = Math.PI;
      box(g, 1.1, 0.15, 0.7, this.mats[1], 0, 0.82, 0);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 16), this.parts.spikeMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
      g.userData.screen = screen; g.userData.ring = ring; g.userData.t = Math.random() * 2; return g;
    }
    flash() { for (const m of this.mats) if (m.emissive) m.emissiveIntensity = Math.max(m.emissiveIntensity, 3.5); }
    dispose() {
      this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== screenCache.normal && o.material.dispose) o.material.dispose(); });
      this.root.parent && this.root.parent.remove(this.root);
    }
  }
  // ------------------------------------------------------------------ adapter for tvman.js (boss logic)
  const TRIG = { pulseCharge: 'screenPulse', pulseFire: 'screenPulse', fire: 'screenPulse', distort: 'signalDistortion', deploy: 'screenDeployment',
    coreCharge: 'coreBurst', coreRelease: 'coreBurst', impactRaise: 'heavyImpact', impactSlam: 'heavyImpact', clones: 'screenClones',
    transmit: 'finalTransmission', transmitRaise: 'finalTransmission', flinch: 'hit', transition: 'overload', charge: 'phaseTransition', roar: 'phaseTransition', defeat: 'shutdown' };
  const SCREEN = { face: 'normal', normal: 'normal', static: 'static', alert: 'warning', warning: 'warning', overload: 'overload', countdown: 'overload', off: 'shutdown', shutdown: 'shutdown', text: 'target', target: 'target', aggressive: 'aggressive', glitch: 'glitch' };
  G.TVManConceptRig = TVManRig;
  G.createTVManModel = function (opts) {
    opts = opts || {};
    const r = new TVManRig({ scale: opts.scale || 1.2, clone: !!opts.holo, name: opts.name });
    r.model.rotation.y = Math.PI; r.model.position.y = 0.41 * r.baseScale; // face +Z, feet on the floor
    r.timers = {};
    // readability in the dark chamber: the source screen plane faces into the head → flip it; metals without an env
    // map render near-black → less metalness, slightly lifted blacks; a purple light from the core, a cold one from the screen
    if (r.parts.screen) { r.parts.screen.rotation.y = Math.PI; r.parts.screen.position.z -= 0.02; }
    for (const m of r.mats) if (m.isMeshStandardMaterial) { m.metalness = Math.min(m.metalness, 0.4); m.roughness = Math.max(m.roughness, 0.45); const hsl = {}; m.color.getHSL(hsl); if (hsl.l < 0.12) m.color.offsetHSL(0, 0, 0.07); }
    if (!opts.holo) { const L = new THREE.PointLight('#b45cff', 2.2, 9, 1.6); r.parts.core.add(L); const S = new THREE.PointLight('#e8e4ff', 1.2, 6, 1.6); S.position.set(0, 0, -1.6); r.parts.head.add(S); r.lights = [L, S]; }
    const trig = r.trigger.bind(r), upd = r.update.bind(r), wp = o => o.getWorldPosition(V3());
    r.trigger = (name, dur) => { r.timers[name] = dur || 0.5; trig(TRIG[name] || name, dur); };
    r.stop = name => { r.timers[name] = 0; if (r.action === (TRIG[name] || name)) { r.action = null; r.setDisplay('normal'); } };
    r.setScreen = mode => { if (!r.defeated || mode === 'off') r.setDisplay(SCREEN[mode] || 'normal'); };
    r.setCountdown = () => { if (r.display !== 'overload') r.setDisplay('overload'); };
    r.glitch = t => { const was = r.display; r.setDisplay('glitch'); clearTimeout(r._gl); r._gl = setTimeout(() => { if (r.display === 'glitch') r.setDisplay(was === 'glitch' ? 'normal' : was); }, (t || 0.3) * 1000); };
    r.setGhost = a => { const v = a == null ? 1 : a; for (const m of r.mats) { m.transparent = v < 0.99 || m.userData.wasT; m.opacity = v; } };
    for (const m of r.mats) m.userData.wasT = !!m.transparent;
    if (opts.holo) r.setGhost(0.55);
    r.kick = () => { }; r.setPose = (n) => { if (n === 'stagger') r.trigger('flinch', 0.4); };
    r.corePos = () => wp(r.parts.core); r.headPos = () => wp(r.parts.head); r.screenPos = () => wp(r.parts.screen);
    r.handPos = side => wp(r.bones['Mechanical_Hands_' + (side === 'L' ? 'L' : 'R')]); r.footPos = side => wp(r.bones['Mechanical_Feet_' + (side === 'L' ? 'L' : 'R')]);
    r.antennaPos = i => wp(r.parts.head).add(V3(i ? 0.8 : -0.8, 1.2 * r.baseScale, 0)); r.spikePos = i => wp(r.bones[i ? 'Back_Spikes_R' : 'Back_Spikes_L']);
    r.update = (dt, sp) => { for (const k in r.timers) if (r.timers[k] > 0) r.timers[k] = Math.max(0, r.timers[k] - dt); upd(dt, sp); if (r.defeated && r.display !== 'shutdown') r.setDisplay('shutdown'); };
    return r;
  };
})();