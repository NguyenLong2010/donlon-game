// ambience_c.js — Claude (part C), 26/11/2026. User: "map còn hơi tối làm sinh động lên đi" + "toàn bộ map luôn làm sinh động nhiều vào
// (tùy map tùy tình huống)". Adds life to every map and lifts the light where it was too dark, without touching other parts' code:
//  - light: Part 3 island (re4) goes from grey overcast to warm late afternoon (blue sky, sun disc, warmer sun); caves/halls/indoor
//    spaces keep a minimum ambient light so they are dim but readable (all maps).
//  - life (instanced, a few draw calls): flocks of birds circling (swallows/crows inland, gulls by the sea), butterflies / moths around
//    the player outdoors, floating motes (pollen outdoors, warm dust indoors, fireflies in dark places, purple embers in the 'void' mood).
//  - situation: butterflies fly off during fights, birds climb higher; everything hides in the cinematic dioramas (clouds hidden).
// Hooks the game instance (update / updateEnv / switchWorld wrappers). ?noamb turns it off.
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('noamb')) return;
  // per map: sky/light overrides, bird kinds, butterfly palette, outdoor mote colour
  const MAPS = {
    main: { birds: ['swallow', 'swallow', 'crow'], bf: ['#ff9a2e', '#ffe14a', '#ffffff', '#5aa8ff', '#ff6fb0'], pollen: '#fff3b0', flies: 16 },
    island: { birds: ['gull', 'gull', 'swallow'], bf: ['#ffb02e', '#ffffff', '#7fd0ff'], pollen: '#fff6d0', flies: 10 },
    re4: { birds: ['crow', 'gull', 'crow'], bf: ['#f4efd8', '#e8d890', '#c8d8ff'], pollen: '#ffe9b8', flies: 12,
      light: { sky: '#9cc4dd', cloud: '#eef2f4', cloudOp: 0.88, overcast: false, sunDisc: true, hemi: 2.4, sun: 2.0, sunColor: '#ffdcaa', ground: '#6e6a4a' } },
    vietnam: { birds: ['swallow', 'swallow', 'swallow'], bf: ['#ff9a2e', '#ffe14a', '#ffffff', '#ff6fb0', '#9b6bff'], pollen: '#fff3b0', flies: 16 },
    hanoi: { birds: ['swallow', 'crow'], bf: ['#ffe14a', '#ffffff'], pollen: '#fff0c8', flies: 6, indoorDust: true },
    truongsa: { birds: ['gull', 'gull', 'gull'], bf: ['#ffffff', '#ffe14a'], pollen: '#ffffff', flies: 4 }
  };
  const BIRD = { swallow: { col: '#2a2f3a', size: 0.32, speed: 9, flap: 11 }, crow: { col: '#17171b', size: 0.55, speed: 7, flap: 6 }, gull: { col: '#f4f4f0', size: 0.6, speed: 8, flap: 4.5 } };
  const MIN_AMBIENT = 1.05;   // hemi floor in caves / halls / indoors (updateEnv went down to ~0.5)
  const V = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4(), E = new THREE.Euler();
  const UP = new THREE.Vector3(0, 1, 0);
  const AXZ = new THREE.Vector3(0, 0, 1), QZ = new THREE.Quaternion(); // [Đợt 2 – A2-14] scratch (a new Quaternion + Vector3 per wing per bird / butterfly per frame before)

  // one wing = a thin triangle, root at the origin, spanning +x; the right wing is the same instance mirrored by its matrix
  function wingGeo(span, chord) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, chord * 0.5, 0, 0, -chord * 0.5, span, 0, -chord * 0.15, 0, 0, chord * 0.5, span, 0, -chord * 0.15, span * 0.55, 0, chord * 0.35], 3));
    g.computeVertexNormals(); return g;
  }

  class Ambience {
    constructor(game) {
      this.g = game; this.t = 0; this.group = new THREE.Group(); this.group.name = 'ambienceC'; game.scene.add(this.group);
      // birds: 3 flocks x 7, two instanced wing meshes + a body
      this.NB = 21; const bm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: false });
      this.bWingL = new THREE.InstancedMesh(wingGeo(1, 0.45), bm, this.NB); this.bWingR = new THREE.InstancedMesh(wingGeo(1, 0.45), bm, this.NB);
      this.bBody = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.12, 0.7), bm, this.NB);
      for (const m of [this.bWingL, this.bWingR, this.bBody]) { m.frustumCulled = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.NB * 3), 3); this.group.add(m); }
      this.birds = []; for (let i = 0; i < this.NB; i++) this.birds.push({ f: Math.floor(i / 7), off: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 9), ph: Math.random() * 6.28, kind: 'swallow' });
      this.flocks = [0, 1, 2].map(i => ({ c: new THREE.Vector3(), r: 18 + i * 9, a: Math.random() * 6.28, dir: i % 2 ? 1 : -1, alt: 24 + i * 7, kind: 'swallow' }));
      // butterflies / moths
      this.NF = 18; const fm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: new THREE.Color('#222222') });
      this.fWingL = new THREE.InstancedMesh(wingGeo(0.19, 0.22), fm, this.NF); this.fWingR = new THREE.InstancedMesh(wingGeo(0.19, 0.22), fm, this.NF);
      for (const m of [this.fWingL, this.fWingR]) { m.frustumCulled = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.NF * 3), 3); this.group.add(m); }
      this.flies = []; for (let i = 0; i < this.NF; i++) this.flies.push({ p: new THREE.Vector3(), home: new THREE.Vector3(), ph: Math.random() * 6.28, live: false, gone: 0, yaw: 0 });
      // motes
      this.NM = 220; const pos = new Float32Array(this.NM * 3); this.mv = [];
      for (let i = 0; i < this.NM; i++) { pos[i * 3] = (Math.random() - 0.5) * 30; pos[i * 3 + 1] = (Math.random() - 0.5) * 12; pos[i * 3 + 2] = (Math.random() - 0.5) * 30; this.mv.push(Math.random() * 6.28); }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.moteMat = new THREE.PointsMaterial({ color: '#fff3b0', size: 0.09, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, map: this.dotTex() });
      this.motes = new THREE.Points(pg, this.moteMat); this.motes.frustumCulled = false; this.group.add(this.motes);
      this.moteC = new THREE.Vector3(); this.map = null;
    }
    dotTex() { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
    // world switched: light overrides + bird kinds/colours + butterfly palette
    onWorld(id) {
      const g = this.g, cfg = this.map = MAPS[id] || MAPS.main, L = cfg.light;
      if (L) {
        g.skyColor.set(L.sky); g.cloudMat.color.set(L.cloud); g.cloudMat.opacity = L.cloudOp; g.overcast.visible = L.overcast; g.sunDisc.visible = L.sunDisc;
        g.envHemi = L.hemi; g.envSun = L.sun; g.sun.color.set(L.sunColor);
      }
      g.hemi.groundColor.set(L && L.ground ? L.ground : '#6b5a45');
      const col = new THREE.Color();
      this.flocks.forEach((f, i) => { f.kind = cfg.birds[i % cfg.birds.length]; f.a = Math.random() * 6.28; f.c.set(1e9, 0, 0); });
      this.birds.forEach((b, i) => { b.kind = this.flocks[b.f].kind; col.set(BIRD[b.kind].col); for (const m of [this.bWingL, this.bWingR, this.bBody]) m.setColorAt(i, col); });
      this.flies.forEach((f, i) => { f.live = false; f.gone = Math.random() * 2; col.set(cfg.bf[i % cfg.bf.length]); this.fWingL.setColorAt(i, col); this.fWingR.setColorAt(i, col); });
      for (const m of [this.bWingL, this.bWingR, this.bBody, this.fWingL, this.fWingR]) m.instanceColor.needsUpdate = true;
    }
    fighting() { const g = this.g; return !!((g.combat && g.combat.active) || (g.bossfight && g.bossfight.active) || (g.part3 && g.part3.fight && g.part3.fight.active && !g.part3.fight.done)); }
    ground(x, z, y) { const W = this.g.world; try { const gy = W.groundY(x, z, y + 12); return isFinite(gy) ? gy : y; } catch (e) { return y; } }
    update(dt) {
      const g = this.g; if (!this.map) this.onWorld(g.worldId);
      const show = g.clouds.visible !== false && !!g.world;   // the cinematic dioramas hide the clouds and the world
      this.group.visible = show; if (!show || !dt) return;
      this.t += dt; const t = this.t, cam = g.camera.position, cfg = this.map, fight = this.fighting();
      const sky = g.world.skyAt(cam.x, cam.y, cam.z), outside = sky >= 12, voidMood = (g._moodK || 0) > 0.3;
      // ---- birds: flocks circle an anchor that drifts after the camera
      this.flocks.forEach((f, i) => {
        if (f.c.distanceTo(cam) > 90) { const a = Math.random() * 6.28; f.c.set(cam.x + Math.cos(a) * 30, 0, cam.z + Math.sin(a) * 30); }
        f.c.x += (cam.x - f.c.x) * dt * 0.05; f.c.z += (cam.z - f.c.z) * dt * 0.05;
        const B = BIRD[f.kind]; f.a += f.dir * dt * B.speed / f.r;
        f.pos = f.pos || new THREE.Vector3(); f.pos.set(f.c.x + Math.cos(f.a) * f.r, 0, f.c.z + Math.sin(f.a) * f.r);
        const gy = this.ground(f.pos.x, f.pos.z, cam.y), ty = Math.max(gy, cam.y - 6) + f.alt + (fight ? 12 : 0) + Math.sin(t * 0.3 + i) * 4;
        f.y = f.y == null ? ty : f.y + (ty - f.y) * Math.min(1, dt * 0.5);
        f.yaw = Math.atan2(-Math.sin(f.a) * f.dir, Math.cos(f.a) * f.dir);   // tangent of the circle; +z is the bird's forward
      });
      for (let i = 0; i < this.NB; i++) {
        const b = this.birds[i], f = this.flocks[b.f], B = BIRD[b.kind], s = B.size;
        V.set(f.pos.x + b.off.x + Math.sin(t * 0.7 + b.ph) * 1.5, f.y + b.off.y + Math.sin(t * 1.1 + b.ph) * 0.6, f.pos.z + b.off.z + Math.cos(t * 0.6 + b.ph) * 1.5);
        const glide = Math.sin(t * 0.5 + b.ph) > 0.55, flap = glide ? 0.12 : Math.sin(t * B.flap + b.ph) * 0.75;
        const yaw = f.yaw;
        const bank = -f.dir * 0.35;
        Q.setFromEuler(E.set(0, yaw, bank, 'YXZ'));
        S.setScalar(s); M.compose(V, Q, S); this.bBody.setMatrixAt(i, M);
        Q2.copy(Q).multiply(QZ.setFromAxisAngle(AXZ, flap)); S.set(s * 1.6, s, s); M.compose(V, Q2, S); this.bWingL.setMatrixAt(i, M);
        Q2.copy(Q).multiply(QZ.setFromAxisAngle(AXZ, Math.PI - flap)); M.compose(V, Q2, S); this.bWingR.setMatrixAt(i, M);
      }
      for (const m of [this.bWingL, this.bWingR, this.bBody]) m.instanceMatrix.needsUpdate = true;
      // ---- butterflies: live around the player outdoors, flee during fights / in the void mood / indoors
      const want = (!fight && !voidMood && outside) ? cfg.flies : 0;
      for (let i = 0; i < this.NF; i++) {
        const f = this.flies[i];
        if (f.live && (i >= want || f.home.distanceTo(cam) > 24)) { f.live = false; f.gone = 0.5 + Math.random() * 3; }
        if (!f.live) {
          if (i < want && (f.gone -= dt) <= 0) {   // new one somewhere outdoors 5-16 m away
            const a = Math.random() * 6.28, r = 5 + Math.random() * 11, x = cam.x + Math.cos(a) * r, z = cam.z + Math.sin(a) * r, gy = this.ground(x, z, cam.y);
            if (Math.abs(gy - cam.y) < 10 && g.world.skyAt(x, gy + 1, z) >= 12) { f.home.set(x, gy + 0.6 + Math.random() * 1.2, z); f.p.copy(f.home); f.live = true; }
            else f.gone = 0.3;
          }
          M.makeScale(0, 0, 0); this.fWingL.setMatrixAt(i, M); this.fWingR.setMatrixAt(i, M); continue;
        }
        const ph = f.ph, px = f.p.x, pz = f.p.z;
        f.p.set(f.home.x + Math.sin(t * 0.6 + ph) * 2.2 + Math.sin(t * 1.7 + ph * 2) * 0.5, f.home.y + Math.sin(t * 2.3 + ph) * 0.35 + Math.sin(t * 5.1 + ph) * 0.08, f.home.z + Math.cos(t * 0.45 + ph) * 2.2 + Math.cos(t * 1.9 + ph) * 0.5);
        f.home.x += Math.sin(t * 0.13 + ph) * dt * 0.4; f.home.z += Math.cos(t * 0.11 + ph) * dt * 0.4;
        const dx = f.p.x - px, dz = f.p.z - pz; if (dx * dx + dz * dz > 1e-8) f.yaw = Math.atan2(dx, dz);
        const flap = 0.2 + Math.abs(Math.sin(t * 16 + ph)) * 1.2;
        Q.setFromAxisAngle(UP, f.yaw); S.setScalar(1);
        Q2.copy(Q).multiply(QZ.setFromAxisAngle(AXZ, flap)); M.compose(f.p, Q2, S); this.fWingL.setMatrixAt(i, M);
        Q2.copy(Q).multiply(QZ.setFromAxisAngle(AXZ, Math.PI - flap)); M.compose(f.p, Q2, S); this.fWingR.setMatrixAt(i, M);
      }
      this.fWingL.instanceMatrix.needsUpdate = true; this.fWingR.instanceMatrix.needsUpdate = true;
      // ---- motes around the camera (wrap inside a 30 x 12 x 30 box); kind depends on the place
      let col, op, size, rise, n;
      if (voidMood) { col = '#c46bff'; op = 0.9; size = 0.13; rise = 0.6; n = this.NM; }
      else if (cfg.indoorDust && !outside) { col = '#ffe2a8'; op = 0.55; size = 0.07; rise = 0.03; n = 160; }
      else if (sky < 6) { col = '#b8ff7a'; op = 0.85; size = 0.11; rise = 0.05; n = 70; }       // fireflies / glowing spores in caves and dark halls
      else if (!outside) { col = '#ffe8c0'; op = 0.45; size = 0.07; rise = 0.02; n = 90; }      // dust in the light indoors
      else { col = cfg.pollen; op = 0.6; size = 0.08; rise = 0.08; n = 120; }                   // pollen / seeds outdoors
      this.moteMat.color.set(col); this.moteMat.size = size; this.moteMat.opacity = op * (sky < 6 && !voidMood ? 0.55 + 0.45 * Math.sin(t * 2.2) ** 2 : 1);
      this.motes.geometry.setDrawRange(0, n);
      const P = this.motes.geometry.attributes.position.array, C = this.moteC.copy(cam);
      this.motes.position.set(0, 0, 0);
      for (let i = 0; i < n; i++) {
        const k = i * 3, w = this.mv[i];
        let x = P[k] + Math.sin(t * 0.5 + w) * dt * 0.35, y = P[k + 1] + rise * dt + Math.sin(t * 0.8 + w * 1.3) * dt * 0.15, z = P[k + 2] + Math.cos(t * 0.4 + w) * dt * 0.35;
        // keep each mote within the box around the camera (stored in world space)
        if (x - C.x > 15) x -= 30; else if (x - C.x < -15) x += 30;
        if (z - C.z > 15) z -= 30; else if (z - C.z < -15) z += 30;
        if (y - C.y > 6) y -= 12; else if (y - C.y < -6) y += 12;
        P[k] = x; P[k + 1] = y; P[k + 2] = z;
      }
      this.motes.geometry.attributes.position.needsUpdate = true;
    }
  }
  G.AmbienceC = Ambience;

  // hook the running game instance
  const hook = () => {
    const g = G.game; if (!g || !g.scene || !g.update || g._ambC) return false;
    const amb = g._ambC = new Ambience(g);
    const up = g.update.bind(g); g.update = function (dt) { up(dt); try { amb.update(dt); } catch (e) { if (!amb._warned) { amb._warned = true; console.warn('[C] ambience', e); } } };
    const sw = g.switchWorld.bind(g); g.switchWorld = function (id) { const r = sw(id); try { amb.onWorld(id); } catch (e) { console.warn('[C] ambience', e); } return r; };
    const ue = g.updateEnv.bind(g); g.updateEnv = function (dt, ref, eyeY) { ue(dt, ref, eyeY); if (this.hemi.intensity < MIN_AMBIENT * (1 - 0.35 * (this._moodK || 0))) this.hemi.intensity = MIN_AMBIENT * (1 - 0.35 * (this._moodK || 0)); };
    if (g.worldId) amb.onWorld(g.worldId);
    return true;
  };
  if (!hook()) { const iv = setInterval(() => { if (hook()) clearInterval(iv); }, 200); }
})();
