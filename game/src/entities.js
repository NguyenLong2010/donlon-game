// entities.js — NPCManager, animals, particles
'use strict';
(function () {
  // ------------------------------------------------------------------ NPC
  class NPC {
    constructor(id, char, pos, opts) {
      opts = opts || {};
      this.id = id; this.char = char; this.name = char.name;
      this.pos = new THREE.Vector3(pos.x, pos.y, pos.z);
      this.yaw = opts.yaw || 0; char.face(this.yaw, true);
      this.mode = opts.mode || 'idle'; // idle | wander | follow | goto | static
      this.home = this.pos.clone(); this.wanderR = opts.wanderR || 3;
      this.speed = opts.speed || 2.2; this.goal = null; this.waitT = Math.random() * 3;
      this.talkable = opts.talkable !== false;
      this.onTalk = opts.onTalk || null;
      this.lookAtPlayer = opts.lookAtPlayer !== false;
      this.visible = true;
      this.curSpeed = 0;
      this.followTarget = null;
      this.bounds = opts.bounds || null; // [x0,z0,x1,z1]
      this.baseAnim = opts.anim || 'idle';
      char.setAnim(this.baseAnim);
    }
  }

  class NPCManager {
    constructor(game) { this.game = game; this.list = []; this.byId = {}; }
    add(id, char, pos, opts) {
      if (this.byId[id]) this.remove(id);
      const n = new NPC(id, char, pos, opts);
      this.list.push(n); this.byId[id] = n;
      this.game.scene.add(char.root);
      const fs = this.freeSpot(n.pos.x, n.pos.y, n.pos.z); n.pos.x = fs[0]; n.pos.z = fs[1]; n.home.copy(n.pos);
      char.root.position.copy(n.pos);
      return n;
    }
    get(id) { return this.byId[id]; }
    remove(id) {
      const n = this.byId[id]; if (!n) return;
      n.char.dispose(); delete this.byId[id];
      this.list.splice(this.list.indexOf(n), 1);
    }
    clear(keep) { for (const n of this.list.slice()) if (!keep || !keep.includes(n.id)) this.remove(n.id); }
    goTo(id, x, z, speed) { const n = this.byId[id]; if (!n) return; n.mode = 'goto'; n.goal = { x, z }; if (speed) n.speed = speed; }
    // find a free standing spot near (x,y,z): never inside a trunk/wall
    freeSpot(x, y, z) {
      const W = this.game.world, ok = (a, b) => !W.isSolid(a, y + 0.2, b) && !W.isSolid(a, y + 1.2, b);
      if (ok(x, z)) return [x, z];
      for (let r = 1; r <= 3; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (ok(x + dx, z + dz)) return [x + dx, z + dz];
      return [x, z];
    }
    place(id, p, yaw) { const n = this.byId[id]; if (!n) return; const fs = this.freeSpot(p.x, p.y, p.z); n.pos.set(fs[0], p.y, fs[1]); n.goal = null; if (n.mode === 'goto') n.mode = 'idle'; if (yaw != null) { n.yaw = yaw; n.char.face(yaw, true); } n.home.copy(n.pos); }
    update(dt, playerPos) {
      const W = this.game.world;
      for (const n of this.list) {
        const c = n.char;
        if (!n.visible) { c.root.visible = false; continue; }
        c.root.visible = true;
        if (n.external) continue; // driven by a combat entity (position, animation) this frame
        let moving = false;
        let tx = null, tz = null;
        if (n.mode === 'goto' && n.goal) { tx = n.goal.x; tz = n.goal.z; }
        else if (n.mode === 'follow' && n.followTarget) {
          const f = n.followTarget, o = n.followOffset || { x: 0, z: 0 };
          const fx = f.x + o.x, fz = f.z + o.z, d = Math.hypot(fx - n.pos.x, fz - n.pos.z);
          if (d > (n.followOffset ? 1.2 : 3.2)) { tx = fx; tz = fz; }
          // party catch-up: too far (player teleported / fast travel) or stuck for 2 s with no route → reappear
          // beside the player on a valid standing spot (pathfinding never searches 50 m routes for followers)
          if (d > 18 || (n._stuckT || 0) > 2) {
            const q = G.navigation(W).nearest({ x: fx, y: f.y, z: fz }, { radius: 0.3, height: 1.8, step: 1, drop: 3 }, 4);
            if (q) { n.pos.set(q.x, q.y, q.z); n.navigation = null; tx = null; }
            n._stuckT = 0;
          }
        } else if (n.mode === 'wander') {
          if (!n.goal) {
            n.waitT -= dt;
            if (n.waitT <= 0) {
              const a = Math.random() * Math.PI * 2, r = Math.random() * n.wanderR;
              n.goal = { x: n.home.x + Math.cos(a) * r, z: n.home.z + Math.sin(a) * r };
              if (n.bounds) { n.goal.x = G.clamp(n.goal.x, n.bounds[0], n.bounds[2]); n.goal.z = G.clamp(n.goal.z, n.bounds[1], n.bounds[3]); }
            }
          } else { tx = n.goal.x; tz = n.goal.z; }
        }
        if (tx != null) {
          const dx = tx - n.pos.x, dz = tz - n.pos.z, d = Math.hypot(dx, dz);
          const stopD = n.mode === 'follow' ? (n.followOffset ? 0.8 : 2.8) : 0.15;
          if (d > stopD) {
            const sp = n.mode === 'follow' ? Math.min(6, n.speed + d * 0.35) : n.speed;
            const reachedSpeed = G.navigation(W).follow(n, { x: tx, y: n.mode === 'follow' ? n.followTarget.y : n.pos.y, z: tz }, sp, dt, stopD, { radius: 0.3, height: 1.8, step: 1.1, drop: 3 });
            moving = reachedSpeed > 0.05;
            if (n.mode === 'follow') n._stuckT = !moving && d > 4 ? (n._stuckT || 0) + dt : 0;
            if (!moving && n.mode === 'wander' && n.navigation && !n.navigation.route.length) { n.goal = null; n.waitT = 2; }
            c.face(n.yaw);
          } else {
            if (n.mode === 'goto') { n.mode = 'idle'; n.goal = null; }
            else if (n.mode === 'wander') { n.goal = null; n.waitT = 2 + Math.random() * 4; }
          }
        }
        // ground snap (smooth)
        const gy = W.groundY(n.pos.x, n.pos.z, n.pos.y + 1.1);
        if (Math.abs(gy - n.pos.y) < 1.2) n.pos.y = gy;
        n.curSpeed = moving ? (n.mode === 'follow' ? 4 : n.speed) : (n.extSpeed || 0);
        // look at player when close & idle
        const pd2 = G.dist2(n.pos.x, n.pos.z, playerPos.x, playerPos.z);
        if (!moving && n.lookAtPlayer && pd2 < 36 && n.mode !== 'static' && n.mode !== 'combat' && !this.game.cutscene.active) { c.face(Math.atan2(playerPos.x - n.pos.x, playerPos.z - n.pos.z)); }
        c.setNameVisible(pd2 < 110 && !this.game.cutscene.active);
        c.root.position.copy(n.pos);
        c.update(dt, n.curSpeed);
      }
    }
    // nearest talkable NPC in front of player within range
    nearestTalkable(p, yaw, range) {
      let best = null, bd = range * range;
      for (const n of this.list) {
        if (!n.visible || !n.talkable || !n.onTalk) continue;
        if (Math.abs(n.pos.y - p.y) > 2.5) continue;
        const d2 = G.dist2(n.pos.x, n.pos.z, p.x, p.z);
        if (d2 < bd) { bd = d2; best = n; }
      }
      return best;
    }
  }
  G.NPCManager = NPCManager;

  // ------------------------------------------------------------------ Animals
  function boxMesh(w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; }
  // [A] real animals (task C→A). The GLBs are measured, not guessed: chicken and cow are skinned and need the
  // identity rebind (glb.js binds with matrixWorld, which doubles their parent scale); the pig has no rig.
  // Cow's nose is -z and chicken's head is -z in the file, so both get a half turn. ?blockanimals keeps boxes.
  const ANIMAL_OFF = new URLSearchParams(location.search).has('blockanimals'); // [A]
  const ANIMAL_SPEC = { // [A]
    cow: { file: '/game/models/animal_cow.glb', height: 1.5, yaw: Math.PI, idle: 'Armature|idle1', walk: null },
    pig: { file: '/game/models/animal_pig.glb', height: 0.8, yaw: 0, idle: null, walk: null },
    chicken: { file: '/game/models/animal_chicken.glb', height: 0.45, yaw: Math.PI, idle: 'chicken-rig|idle', walk: 'chicken-rig|walking', peck: 'chicken-rig|pecking' }
  }; // [A]
  const animalReady = {}; // [A]
  function preloadAnimals() { // [A]
    if (ANIMAL_OFF || !G.loadModelFile) return; // [A]
    for (const k in ANIMAL_SPEC) G.loadModelFile('animal_' + k, ANIMAL_SPEC[k].file).then(p => { animalReady[k] = p; }).catch(e => console.warn('[A] animal model failed', k, e)); // [A]
  } // [A]
  // No SkeletonUtils in this three.js build, so every animal reparses its own slice. Shared textures stay cached. // [A]
  function animalInstance(kind) { // [A]
    const src = animalReady[kind]; if (!src || !src._buf) return null; // [A]
    // [B] clone of the template parsed once in G.loadModelFile: geometry, textures, clips AND materials shared (nothing tints an animal),
    // so spawning / clearing animals neither parses nor leaks. ?nomodelcache = the old per-animal parse (random key)
    const parsed = G.instantiateGLB(src._buf, 'animal_' + kind, { shareMaterials: true, legacyKey: 'animal_' + kind + '_' + Math.floor(Math.random() * 1e9) });
    const I = new THREE.Matrix4(); // [A]
    parsed.scene.traverse(o => { if (o.isSkinnedMesh && o.skeleton) o.bind(o.skeleton, I); }); // [A]
    return parsed; // [A]
  } // [A]
  preloadAnimals(); // [A]
  function makeAnimal(kind) {
    const g = new THREE.Group(), L = c => new THREE.MeshLambertMaterial({ color: c });
    const legs = [];
    if (kind === 'cow') {
      const w = L('#f2f2f2'), b = L('#2b2b2b'), p = L('#e8a0a0');
      g.add(boxMesh(0.9, 0.7, 1.4, w, 0, 0.95, 0));
      g.add(boxMesh(0.5, 0.4, 0.5, b, 0.2, 1.1, 0.2)); g.add(boxMesh(0.45, 0.35, 0.4, b, -0.25, 1.05, -0.35));
      const head = boxMesh(0.6, 0.55, 0.45, b, 0, 1.2, 0.85); g.add(head);
      g.add(boxMesh(0.4, 0.2, 0.12, p, 0, 1.05, 1.1));
      g.add(boxMesh(0.1, 0.15, 0.1, w, 0.25, 1.52, 0.8)); g.add(boxMesh(0.1, 0.15, 0.1, w, -0.25, 1.52, 0.8));
      for (const [x, z] of [[0.3, 0.5], [-0.3, 0.5], [0.3, -0.5], [-0.3, -0.5]]) { const l = boxMesh(0.24, 0.6, 0.24, b, x, 0.3, z); legs.push(l); g.add(l); }
    } else if (kind === 'pig') {
      const pk = L('#f0a5a5'), d = L('#c97a7a');
      g.add(boxMesh(0.7, 0.55, 1.0, pk, 0, 0.62, 0));
      g.add(boxMesh(0.55, 0.5, 0.45, pk, 0, 0.75, 0.65));
      g.add(boxMesh(0.3, 0.2, 0.08, d, 0, 0.7, 0.9));
      for (const [x, z] of [[0.22, 0.35], [-0.22, 0.35], [0.22, -0.35], [-0.22, -0.35]]) { const l = boxMesh(0.2, 0.35, 0.2, pk, x, 0.18, z); legs.push(l); g.add(l); }
    } else {
      const w = L('#fafafa'), r = L('#d33'), y = L('#f2b233');
      g.add(boxMesh(0.4, 0.4, 0.5, w, 0, 0.45, 0));
      g.add(boxMesh(0.28, 0.35, 0.25, w, 0, 0.75, 0.25));
      g.add(boxMesh(0.14, 0.08, 0.14, y, 0, 0.72, 0.42)); g.add(boxMesh(0.08, 0.12, 0.06, r, 0, 0.62, 0.38));
      for (const x of [0.1, -0.1]) { const l = boxMesh(0.06, 0.25, 0.06, y, x, 0.12, 0); legs.push(l); g.add(l); }
    }
    return { group: g, legs };
  }
  class AnimalManager {
    constructor(scene, game) { this.scene = scene; this.game = game; this.list = []; }
    get world() { return this.game.world; }
    spawn(kind, x, z, bounds) {
      const a = makeAnimal(kind);
      const o = { kind, group: a.group, legs: a.legs, pos: new THREE.Vector3(x, 13, z), yaw: Math.random() * 6, goal: null, wait: Math.random() * 3, bounds, t: Math.random() * 5 };
      this.scene.add(a.group); this.list.push(o);
      const spec = ANIMAL_SPEC[kind] || ANIMAL_SPEC.chicken; // [A]
      if (!ANIMAL_OFF && animalReady[kind]) this._useModel(o, spec); else if (!ANIMAL_OFF) o._wait = spec; // [A]
      return o;
    }
    // swap the box animal for the parsed GLB, fitted so its feet sit at y = 0 and its nose points +z // [A]
    _useModel(o, spec) { // [A]
      const parsed = animalInstance(o.kind); if (!parsed) return; // [A]
      const model = parsed.scene; // [A]
      model.updateMatrixWorld(true); // [A]
      const box = new THREE.Box3().setFromObject(model), h = box.max.y - box.min.y; // [A]
      const s = h > 0.001 ? spec.height / h : 1; // [A]
      model.scale.setScalar(s); model.position.y = -box.min.y * s; model.rotation.y = spec.yaw || 0; // [A]
      model.traverse(m => { if (m.isMesh) { m.castShadow = false; m.userData.shared = true; } }); // [A]
      if (parsed.animations.length) { // [A]
        o.mixer = new THREE.AnimationMixer(model); o.clips = {}; // [A]
        for (const c of parsed.animations) o.clips[c.name] = o.mixer.clipAction(c); // [A]
        const first = o.clips[spec.idle]; if (first) { first.play(); o.clip = spec.idle; } // [A]
      } // [A]
      for (const ch of [...o.group.children]) { o.group.remove(ch); ch.traverse(q => { if (q.isMesh) { if (q.geometry) q.geometry.dispose(); if (q.material) q.material.dispose(); } }); } // [A] [B] the box stand-in was dropped without dispose (leak)
      o.group.add(model); o.legs = []; o.model = model; // [A]
    } // [A]
    clear() { for (const a of this.list) { this.scene.remove(a.group); if (a.mixer) a.mixer.stopAllAction(); a.group.traverse(m => { if (m.isMesh && !m.userData.shared) { m.geometry.dispose(); if (m.material) m.material.dispose(); } }); } this.list = []; } // [A]
    update(dt) {
      for (const a of this.list) {
        if (a._wait && animalReady[a.kind]) { this._useModel(a, a._wait); a._wait = null; } // [A]
        a.t += dt; let moving = false;
        if (!a.goal) { a.wait -= dt; if (a.wait <= 0) { const b = a.bounds; a.goal = { x: b[0] + Math.random() * (b[2] - b[0]), z: b[1] + Math.random() * (b[3] - b[1]) }; } }
        else {
          const dx = a.goal.x - a.pos.x, dz = a.goal.z - a.pos.z, d = Math.hypot(dx, dz);
          if (d < 0.2) { a.goal = null; a.wait = 2 + Math.random() * 5; }
          else { const sp = a.kind === 'chicken' ? 1.4 : 0.9; a.pos.x += dx / d * sp * dt; a.pos.z += dz / d * sp * dt; a.yaw = Math.atan2(dx, dz); moving = true; }
        }
        const gy = this.world.groundY(a.pos.x, a.pos.z, a.pos.y + 1);
        a.pos.y += (gy - a.pos.y) * Math.min(1, dt * 10);
        a.group.position.copy(a.pos); a.group.rotation.y += G.angleDiff(a.group.rotation.y, a.yaw) * Math.min(1, dt * 6);
        const sw = moving ? Math.sin(a.t * 9) * 0.5 : 0;
        a.legs.forEach((l, i) => l.rotation.x = (i % 2 ? sw : -sw));
        if (a.mixer) { // [A] chicken walks, cow has no walk clip so it idles and sways
          const spec = ANIMAL_SPEC[a.kind] || ANIMAL_SPEC.chicken; // [A]
          const want = (moving && spec.walk && a.clips[spec.walk]) ? spec.walk : (!moving && a.kind === 'chicken' && a.clips[spec.peck] && Math.floor(a.t / 4) % 3 === 0 ? spec.peck : spec.idle); // [A]
          if (want && a.clips[want] && a.clip !== want) { const nx = a.clips[want]; nx.reset().play(); if (a.clip && a.clips[a.clip]) nx.crossFadeFrom(a.clips[a.clip], 0.2, false); a.clip = want; } // [A]
          a.mixer.update(dt); // [A]
        } else if (a.model && moving && (a.kind === 'cow' || a.kind === 'pig')) { // [A] no walk clip: sway the body, do not invent one
          a.model.rotation.z = Math.sin(a.t * 6) * 0.06; // [A]
        } else if (a.model) a.model.rotation.z = 0; // [A]
      }
    }
  }
  G.AnimalManager = AnimalManager;

  // ------------------------------------------------------------------ Particles
  class Particles {
    constructor(scene) {
      this.scene = scene; this.list = [];
      this.geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
      this.mats = {};
      /* [Đợt 2 – A2-14] the pool used to grow inside burst() (a big explosion created up to 260 Mesh + scene.add in one frame): all 260 are made now,
         hidden, at start-up (when nothing else is running). ?noprealloc / ?oldload = lazy like before. */
      this.free = [];
      if (!(G.A2 && G.A2.off && G.A2.off('noprealloc'))) {
        const m0 = this.mat('#ffffff', true);
        for (let i = 0; i < 260; i++) { const m = new THREE.Mesh(this.geo, m0); m.visible = false; scene.add(m); this.free.push({ m, v: new THREE.Vector3() }); }
      }
    }
    mat(color, glow) {
      const k = color + (glow ? 'g' : '');
      return this.mats[k] || (this.mats[k] = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }));
    }
    burst(x, y, z, color, n, opts) {
      opts = opts || {};
      // pooled: meshes and particle records are reused (no per-burst allocation), hard cap 260
      this.free = this.free || [];
      for (let i = 0; i < n; i++) {
        let p;
        if (this.list.length > 260) { p = this.list.shift(); }
        else if (this.free.length) { p = this.free.pop(); p.m.visible = true; }
        else { p = { m: new THREE.Mesh(this.geo, this.mat(color, opts.glow)), v: new THREE.Vector3() }; this.scene.add(p.m); }
        const m = p.m; m.material = this.mat(color, opts.glow);
        m.position.set(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.6, z + (Math.random() - 0.5) * 0.6);
        m.scale.setScalar((opts.size || 1) * (0.6 + Math.random() * 0.8));
        const sp = opts.speed || 3;
        p.v.set((Math.random() - 0.5) * sp, Math.random() * sp + (opts.up || 1), (Math.random() - 0.5) * sp);
        p.life = opts.life || (0.5 + Math.random() * 0.5); p.g = opts.gravity == null ? 14 : opts.gravity;
        this.list.push(p);
      }
    }
    update(dt) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const p = this.list[i]; p.life -= dt;
        if (p.life <= 0) { p.m.visible = false; this.free.push(p); this.list.splice(i, 1); continue; }
        p.v.y -= p.g * dt; p.m.position.addScaledVector(p.v, dt); p.m.rotation.x += dt * 5; p.m.rotation.y += dt * 4;
        if (p.life < 0.2) p.m.scale.multiplyScalar(0.9);
      }
    }
    clear() { this.free = this.free || []; for (const p of this.list) { p.m.visible = false; this.free.push(p); } this.list = []; }
  }
  G.Particles = Particles;
})();
