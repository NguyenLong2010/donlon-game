// world.js — WorldManager: voxel storage, light propagation, chunk meshing, raycast, collision
// One instance per world (main story world 128×48×192, Skull Island 224×72×224, …).
'use strict';
(function () {
  const CS = 16;
  const FACES = [
    // normal, 4 corners (CCW from outside), shade, texture side
    { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.78, side: 'side' },
    { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.78, side: 'side' },
    { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0, side: 'top' },
    { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.52, side: 'bottom' },
    { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.9, side: 'side' },
    { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.9, side: 'side' }
  ];
  const QUV = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const AO_CURVE = [0.5, 0.68, 0.84, 1.0];
  let WATER_MAT = null;

  // [C4] 09/12 (AUDIT_LAG C-10): every world owned an Int32Array(WX*WY*WZ) light queue (island 14.4 MB, Part 3 12.4 MB, ...), but the queue
  // is scratch space of ONE synchronous call (computeLightAll / relightBox / bfs), so all worlds share one, sized for the biggest.
  // buildChunk writes into reusable typed scratch buffers instead of a JS array per attribute, and the chunk attributes it hands to three.js are
  // byte-identical to the old ones (tests/c4_world_compare.js). ?oldworld = the old code (own queues, arrays, immediate builds).
  const OLDWORLD = typeof location !== 'undefined' && /[?&]oldworld\b/.test(location.search);
  let SHARED_Q = null;
  const sharedQueue = n => (!SHARED_Q || SHARED_Q.length < n) ? (SHARED_Q = new Int32Array(n)) : SHARED_Q;
  let OLD_BUF = new Uint8Array(1 << 16);
  const oldBuf = n => (OLD_BUF.length < n ? (OLD_BUF = new Uint8Array(n)) : OLD_BUF);
  // growable typed scratch array with a write cursor (n = number of elements written)
  class Grow {
    constructor(T, cap) { this.T = T; this.a = new T(cap || 1 << 14); this.n = 0; }
    ensure(k) { if (this.n + k > this.a.length) { const b = new this.T(Math.max(this.a.length * 2, this.n + k)); b.set(this.a.subarray(0, this.n)); this.a = b; } }
    push1(a) { this.ensure(1); this.a[this.n++] = a; }
    push2(a, b) { this.ensure(2); const t = this.a, n = this.n; t[n] = a; t[n + 1] = b; this.n = n + 2; }
    push3(a, b, c) { this.ensure(3); const t = this.a, n = this.n; t[n] = a; t[n + 1] = b; t[n + 2] = c; this.n = n + 3; }
    push6(a, b, c, d, e, f) { this.ensure(6); const t = this.a, n = this.n; t[n] = a; t[n + 1] = b; t[n + 2] = c; t[n + 3] = d; t[n + 4] = e; t[n + 5] = f; this.n = n + 6; }
    take() { return this.a.slice(0, this.n); }   // own copy (the scratch buffer is reused by the next chunk)
    reset() { this.n = 0; }
  }
  // per-attribute scratch sets (opaque / transparent / water); built once, reused by every buildChunk (it is synchronous)
  const mkSet = water => ({ p: new Grow(Float32Array), u: new Grow(Float32Array), c: new Grow(Float32Array), i: new Grow(Uint32Array), n: water ? new Grow(Float32Array) : null, w: new Grow(Float32Array), s: new Grow(Float32Array) });
  const SCR = { O: mkSet(false), Tr: mkSet(false), Wt: mkSet(true) };
  const resetSet = (S, graded) => { S.p.reset(); S.u.reset(); S.c.reset(); S.i.reset(); if (S.n) S.n.reset(); if (graded) { S.w.reset(); S.s.reset(); } };
  const AOS = [0, 0, 0, 0];
  const CROSS_QUADS = [[[0.15, 0, 0.15], [0.85, 0, 0.85], [0.85, 1, 0.85], [0.15, 1, 0.15]], [[0.85, 0, 0.15], [0.15, 0, 0.85], [0.15, 1, 0.85], [0.85, 1, 0.15]]];
  const CROSS_FWD = [0, 1, 2, 3], CROSS_REV = [1, 0, 3, 2], FLAT_FWD = [0, 1, 2, 3], FLAT_REV = [0, 3, 2, 1];

  // Animated, light-reflecting water material (shared by every world)
  G.getWaterMaterial = function () {
    if (WATER_MAT) return WATER_MAT;
    WATER_MAT = new THREE.MeshPhongMaterial({
      map: G.waterTex, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false,
      shininess: 90, specular: new THREE.Color(0x9fc8ff), side: THREE.DoubleSide
    });
    return WATER_MAT;
  };

  // Shared animation time for graded materials (game loop advances it)
  G.envUniforms = G.envUniforms || { uTime: { value: 0 } };
  // Colour grade + per-vertex extras for a chunk material:
  //   aWarm (0..1) share of lamp light at the vertex → pale-yellow tint (lamps vs grey daylight)
  //   aSway (0..2) wind amplitude: leaves move as a coherent field (no cracks), plants bend at the top
  //   grade.sat / grade.tint: gentle desaturation and cool-green tint (overcast, not dark)
  G.gradeMaterial = function (mat, grade) {
    grade = Object.assign({ sat: 0.8, tint: [0.97, 1.0, 0.97], warm: [1.08, 0.9, 0.66], lift: 0.0 }, grade || {});
    const v3 = a => `vec3(${a.map(x => x.toFixed(3)).join(',')})`;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = G.envUniforms.uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aWarm;\nattribute float aSway;\nvarying float vWarm;\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  vWarm = aWarm;
  if (aSway > 0.0) {
    float ph = uTime * 1.55 + position.x * 0.31 + position.z * 0.23;
    float gust = 0.65 + 0.35 * sin(uTime * 0.37 + position.x * 0.05);
    transformed.x += sin(ph) * 0.055 * aSway * gust;
    transformed.z += cos(ph * 0.83 + 1.3) * 0.045 * aSway * gust;
  }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vWarm;')
        .replace('#include <opaque_fragment>', `outgoingLight *= mix(vec3(1.0), ${v3(grade.warm)}, vWarm);
  float lumG = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
  outgoingLight = mix(vec3(lumG), outgoingLight, ${grade.sat.toFixed(3)}) * ${v3(grade.tint)} + ${grade.lift.toFixed(3)};
  #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => 'graded:' + JSON.stringify(grade);
    mat.needsUpdate = true;
    return mat;
  };

  class WorldManager {
    constructor(scene, opts) {
      opts = opts || {};
      const WX = this.WX = opts.WX || 128, WY = this.WY = opts.WY || 48, WZ = this.WZ = opts.WZ || 192;
      this.CS = opts.chunk || CS; this.id = opts.id || 'main'; // chunk size: re4 uses 32×32 columns (4× fewer draw calls)
      this.outside = opts.outside != null ? opts.outside : G.B.MOUNTAIN;
      this.scene = scene;
      this.data = new Uint8Array(WX * WY * WZ);
      this.sky = new Uint8Array(WX * WY * WZ);
      this.blk = new Uint8Array(WX * WY * WZ);
      if (OLDWORLD) this._q = new Int32Array(WX * WY * WZ);   // [C4] otherwise the shared queue (see `get queue`)
      this.edits = {};            // idx -> id (player/story modifications)
      this.baseData = null;       // generated world (for repair / player-placed checks)
      this.chunks = new Map();     // "cx,cz" -> meshes
      this.dirty = new Set();
      this.group = new THREE.Group();
      scene.add(this.group);
      this.LIGHT_CURVE = []; const minL = opts.minLight || 0.035, fall = opts.lightFalloff || 0.8;
      for (let l = 0; l <= 15; l++) this.LIGHT_CURVE[l] = Math.max(minL, Math.pow(fall, 15 - l));
      this.matOpaque = new THREE.MeshBasicMaterial({ map: G.atlas, vertexColors: true, alphaTest: 0.5 });
      this.matTrans = new THREE.MeshBasicMaterial({ map: G.atlas, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      this.matWater = G.getWaterMaterial();
      // graded worlds (Part 3 island): warm lamp light, wind sway for leaves & plants, overcast colour grade
      this.graded = !!opts.graded;
      this.tints = null; // per-block colour tint (graded worlds): mossy grass, darker foliage, grey sand
      if (opts.tints) { this.tints = []; for (const k in opts.tints) this.tints[G.B[k]] = opts.tints[k]; }
      if (this.graded) {
        G.gradeMaterial(this.matOpaque, opts.grade); G.gradeMaterial(this.matTrans, opts.grade);
        if (opts.waterColor != null) { this.matWater = G.getWaterMaterial().clone(); this.matWater.color = new THREE.Color(opts.waterColor); }
      }
      this.solidLUT = new Uint8Array(256); this.opaqueLUT = new Uint8Array(256); this.lightLUT = new Uint8Array(256); this.leafLUT = new Uint8Array(256);
      for (const d of G.BLOCKS) if (d) { this.solidLUT[d.id] = d.solid ? 1 : 0; this.opaqueLUT[d.id] = d.opaque ? 1 : 0; this.lightLUT[d.id] = d.light; this.leafLUT[d.id] = d.leaf ? 1 : 0; }
      if (G.EnvMap) G.EnvMap.onWorld(this); // [C] real-model map for this world (envmap.js)
    }
    setVisible(v) { this.group.visible = v; }
    get queue() { return this._q || sharedQueue(this.WX * this.WY * this.WZ); }   // [C4] light-BFS scratch queue
    idx(x, y, z) { return x + this.WX * (z + this.WZ * y); }
    inBounds(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.WX && y < this.WY && z < this.WZ; }
    get(x, y, z) {
      if (y < 0) return G.B.BEDROCK;
      if (y >= this.WY) return 0;
      if (x < 0 || z < 0 || x >= this.WX || z >= this.WZ) return this.outside;
      return this.data[x + this.WX * (z + this.WZ * y)];
    }
    rawSet(x, y, z, id) { if (this.inBounds(x, y, z)) this.data[this.idx(x, y, z)] = id; }
    isSolid(x, y, z) { return this.solidLUT[this.get(Math.floor(x), Math.floor(y), Math.floor(z))] === 1; }
    lightAt(x, y, z) {
      x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
      if (!this.inBounds(x, y, z)) return 15;
      const i = this.idx(x, y, z); return Math.max(this.sky[i], this.blk[i]);
    }
    skyAt(x, y, z) { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); if (!this.inBounds(x, y, z)) return 15; return this.sky[this.idx(x, y, z)]; }

    // Player/story edit: records the edit, relights and remeshes
    setBlock(x, y, z, id, opts) {
      if (!this.inBounds(x, y, z)) return false;
      const i = this.idx(x, y, z);
      if (this.data[i] === id) return false;
      this.data[i] = id;
      this.navRevision = (this.navRevision || 0) + 1;
      if (!opts || opts.record !== false) this.edits[i] = id;
      this.relightBox(x - 14, z - 14, x + 14, z + 14, x, z);
      this.markDirtyAround(x, z, true);
      return true;
    }
    // Batch change (list of [x,y,z,id]) with a single relight pass
    setMany(list, record) {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, any = false;
      for (const [x, y, z, id] of list) {
        if (!this.inBounds(x, y, z)) continue;
        const i = this.idx(x, y, z); if (this.data[i] === id) continue;
        this.data[i] = id; any = true; if (record) this.edits[i] = id;
        x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z);
        this.markDirtyAround(x, z, false);
      }
      if (any) { this.navRevision = (this.navRevision || 0) + 1; this.relightBox(x0 - 14, z0 - 14, x1 + 14, z1 + 14, x0, z0); }
      return any;
    }
    applyEdits(edits) {
      this.navRevision = (this.navRevision || 0) + 1;
      for (const k in edits) { const i = +k; if (i >= 0 && i < this.data.length) this.data[i] = edits[k] & 255; }
      this.edits = Object.assign({}, edits);
    }
    // Story gates: set without recording (state derived from flags)
    setStoryBlock(x, y, z, id) { if (this.inBounds(x, y, z)) { const i = this.idx(x, y, z); if (this.data[i] !== id) { this.data[i] = id; return true; } } return false; }

    // ------------------------------------------------------------- light
    _skyColumn(x, z, q, qt) {
      const WX = this.WX, WZ = this.WZ;
      for (let y = this.WY - 1; y >= 0; y--) {
        const i = x + WX * (z + WZ * y), id = this.data[i];
        if (this.opaqueLUT[id] || this.leafLUT[id]) break;
        this.sky[i] = 15; q[qt++] = i;
      }
      return qt;
    }
    computeLightAll() {
      this.sky.fill(0); this.blk.fill(0);
      const q = this.queue; let qt = 0;
      for (let z = 0; z < this.WZ; z++) for (let x = 0; x < this.WX; x++) qt = this._skyColumn(x, z, q, qt);
      this.bfs(this.sky, qt, true);
      qt = 0;
      for (let i = 0; i < this.data.length; i++) { const L = this.lightLUT[this.data[i]]; if (L) { this.blk[i] = L; q[qt++] = i; } }
      this.bfs(this.blk, qt, false);
    }
    bfs(arr, qt, isSky, trackOld) {
      const q = this.queue, data = this.data, op = this.opaqueLUT, leaf = this.leafLUT, WX = this.WX, WY = this.WY, WZ = this.WZ;
      let qh = 0;
      const plane = WX * WZ;
      while (qh < qt) {
        const i = q[qh++], v = arr[i];
        if (v <= 1) continue;
        const x = i % WX, z = ((i / WX) | 0) % WZ, y = (i / plane) | 0;
        for (let f = 0; f < 6; f++) {
          let n;
          if (f === 0) { if (x === WX - 1) continue; n = i + 1; }
          else if (f === 1) { if (x === 0) continue; n = i - 1; }
          else if (f === 2) { if (z === WZ - 1) continue; n = i + WX; }
          else if (f === 3) { if (z === 0) continue; n = i - WX; }
          else if (f === 4) { if (y === WY - 1) continue; n = i + plane; }
          else { if (y === 0) continue; n = i - plane; }
          const id = data[n];
          if (op[id]) continue;
          let nv = v - 1;
          if (leaf[id]) nv -= 1;
          else if (isSky && f === 5 && v === 15) nv = 15;
          if (nv > arr[n]) {
            arr[n] = nv; q[qt++] = n;
            if (trackOld) this._track(n);
          }
        }
      }
    }
    _track(i) {
      const x = i % this.WX, z = ((i / this.WX) | 0) % this.WZ;
      const b = this._chg; if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z;
    }
    relightBox(x0, z0, x1, z1, ex, ez) {
      const WX = this.WX, WY = this.WY, WZ = this.WZ;
      x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(WX - 1, x1); z1 = Math.min(WZ - 1, z1);
      const w = x1 - x0 + 1, d = z1 - z0 + 1;
      const old = OLDWORLD ? new Uint8Array(w * d * WY * 2) : oldBuf(w * d * WY * 2);   // [C4] reused scratch (every cell is written before it is read)
      let k = 0;
      for (let y = 0; y < WY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const i = x + WX * (z + WZ * y); old[k++] = this.sky[i]; old[k++] = this.blk[i]; this.sky[i] = 0; this.blk[i] = 0;
      }
      this._chg = [ex, ez, ex, ez];
      const q = this.queue;
      let qt = 0;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) qt = this._skyColumn(x, z, q, qt);
      qt = this._seedRing(this.sky, x0, z0, x1, z1, qt);
      this.bfs(this.sky, qt, true, true);
      qt = 0;
      for (let y = 0; y < WY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const i = x + WX * (z + WZ * y), L = this.lightLUT[this.data[i]];
        if (L) { this.blk[i] = L; q[qt++] = i; }
      }
      qt = this._seedRing(this.blk, x0, z0, x1, z1, qt);
      this.bfs(this.blk, qt, false, true);
      k = 0;
      for (let y = 0; y < WY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const i = x + WX * (z + WZ * y);
        if (old[k] !== this.sky[i] || old[k + 1] !== this.blk[i]) this._track(i);
        k += 2;
      }
      const c = this._chg;
      for (let cx = Math.floor((c[0] - 1) / this.CS); cx <= Math.floor((c[2] + 1) / this.CS); cx++)
        for (let cz = Math.floor((c[1] - 1) / this.CS); cz <= Math.floor((c[3] + 1) / this.CS); cz++) this.markDirty(cx, cz);
    }
    _seedRing(arr, x0, z0, x1, z1, qt) {
      const q = this.queue, WX = this.WX, WZ = this.WZ;
      for (let y = 0; y < this.WY; y++) {
        for (let x = x0 - 1; x <= x1 + 1; x++) for (const z of [z0 - 1, z1 + 1]) {
          if (x < 0 || z < 0 || x >= WX || z >= WZ) continue;
          const i = x + WX * (z + WZ * y); if (arr[i] > 1) q[qt++] = i;
        }
        for (let z = z0; z <= z1; z++) for (const x of [x0 - 1, x1 + 1]) {
          if (x < 0 || x >= WX) continue;
          const i = x + WX * (z + WZ * y); if (arr[i] > 1) q[qt++] = i;
        }
      }
      return qt;
    }

    // ------------------------------------------------------------- meshing
    markDirty(cx, cz) { if (cx >= 0 && cz >= 0 && cx < this.WX / this.CS && cz < this.WZ / this.CS) this.dirty.add(cx + ',' + cz); }
    markDirtyAround(x, z, immediate) {
      const cx = Math.floor(x / this.CS), cz = Math.floor(z / this.CS);
      this.markDirty(cx, cz);
      const lx = x - cx * this.CS, lz = z - cz * this.CS;
      if (lx === 0) this.markDirty(cx - 1, cz); if (lx === this.CS - 1) this.markDirty(cx + 1, cz);
      if (lz === 0) this.markDirty(cx, cz - 1); if (lz === this.CS - 1) this.markDirty(cx, cz + 1);
      if (immediate) {
        if (!OLDWORLD && this._voxHidden()) return;   // [C4] the voxel layer is drawn by the model map and hidden: do not mesh it (it stays dirty)
        this.buildChunk(cx, cz); this.dirty.delete(cx + ',' + cz);
      }
    }
    // [C4] true while this world's voxel chunks are intentionally not drawn (envmap.js: the real-model map is ready and hides them)
    _voxHidden() { return !!(this.envHideVoxels && this.envmap && this.envmap.userData.ready); }
    buildAll() {
      for (let cx = 0; cx < this.WX / this.CS; cx++) for (let cz = 0; cz < this.WZ / this.CS; cz++) this.buildChunk(cx, cz);
      this.dirty.clear();
    }
    updateDirty(px, pz, budget) {
      if (!this.dirty.size) return;
      if (!OLDWORLD && (!this.group.visible || this._voxHidden())) return;   // [C4] C-10: nothing to mesh for a hidden group (they are rebuilt when the world is shown: buildAll)
      const list = [...this.dirty].map(k => { const [cx, cz] = k.split(',').map(Number); return { k, cx, cz, d: G.dist2(cx * this.CS + this.CS / 2, cz * this.CS + this.CS / 2, px, pz) }; });
      list.sort((a, b) => a.d - b.d);
      for (let i = 0; i < Math.min(budget, list.length); i++) { this.buildChunk(list[i].cx, list[i].cz); this.dirty.delete(list[i].k); }
    }
    // distance culling: hide whole chunks beyond the fog
    updateVisibility(cam, maxDist) {
      const m2 = (maxDist + this.CS) * (maxDist + this.CS);
      for (const [key, ms] of this.chunks) {
        const c = ms._c || (ms._c = key.split(',').map(Number));
        const v = G.dist2(c[0] * this.CS + this.CS / 2, c[1] * this.CS + this.CS / 2, cam.x, cam.z) < m2;
        for (const m of ms) m.visible = v;
      }
    }
    cellLight(x, y, z) {
      if (y >= this.WY) return 15;
      if (x < 0 || z < 0 || x >= this.WX || z >= this.WZ || y < 0) return this.outside === 0 ? 15 : 0;
      const i = x + this.WX * (z + this.WZ * y);
      const s = this.sky[i], b = this.blk[i];
      return s > b ? s : b;
    }
    opaqueAt(x, y, z) { return this.opaqueLUT[this.get(x, y, z)] === 1; }

    buildChunk(cx, cz) { return OLDWORLD ? this._buildChunkOld(cx, cz) : this._buildChunkNew(cx, cz); }   // [C4] ?oldworld = the code below, unchanged
    _buildChunkOld(cx, cz) {
      const key = cx + ',' + cz, WX = this.WX, WZ = this.WZ, LC = this.LIGHT_CURVE;
      const old = this.chunks.get(key);
      if (old) { for (const m of old) { this.group.remove(m); m.geometry.dispose(); } }
      const GR = this.graded;
      const O = { p: [], u: [], c: [], i: [] }, Tr = { p: [], u: [], c: [], i: [] }, Wt = { p: [], u: [], c: [], i: [], n: [] };
      if (GR) { O.w = []; O.s = []; Tr.w = []; Tr.s = []; }
      const N = G.TILES_PER_ROW, eps = 0.0008;
      const x0 = cx * this.CS, z0 = cz * this.CS;
      const BL = G.BLOCKS, WATER = G.B.WATER;
      for (let y = 0; y < this.WY; y++) for (let z = z0; z < Math.min(z0 + this.CS, WZ); z++) for (let x = x0; x < Math.min(x0 + this.CS, WX); x++) {
        const id = this.data[x + WX * (z + WZ * y)];
        if (!id) continue;
        const d = BL[id];
        if (d.render === 'cross') { this._crossOld(O, x, y, z, d, N, eps); continue; }
        if (d.render === 'flat') { this._flatOld(O, x, y, z, d, N, eps); continue; }
        if (id === WATER) { this._waterOld(Wt, x, y, z); continue; }
        const out = d.render === 'trans' ? Tr : O;
        for (let f = 0; f < 6; f++) {
          const F = FACES[f], nx = x + F.n[0], ny = y + F.n[1], nz = z + F.n[2];
          if (ny < 0) continue;
          const nid = this.get(nx, ny, nz);
          if (this.opaqueLUT[nid]) continue;
          if (nid === id && d.render !== 'cube') continue;
          if (d.render === 'trans' && nid !== 0 && BL[nid].render === 'cube') continue;
          const tile = d.tex[F.side];
          const tu = tile % N, tv = Math.floor(tile / N);
          const base = out.p.length / 3;
          const aos = [];
          const ax = F.n[0] ? 0 : F.n[1] ? 1 : 2;
          const t1 = ax === 0 ? 1 : 0, t2 = ax === 2 ? 1 : 2;
          for (let k = 0; k < 4; k++) {
            const c = F.c[k];
            out.p.push(x + c[0], y + c[1], z + c[2]);
            const uv = QUV[k];
            out.u.push((tu + eps + uv[0] * (1 - 2 * eps)) / N, 1 - (tv + 1 - eps - uv[1] * (1 - 2 * eps)) / N);
            const s1 = [nx, ny, nz], s2 = [nx, ny, nz], cc = [nx, ny, nz];
            const d1 = c[t1] ? 1 : -1, d2 = c[t2] ? 1 : -1;
            s1[t1] += d1; s2[t2] += d2; cc[t1] += d1; cc[t2] += d2;
            const o1 = this.opaqueAt(s1[0], s1[1], s1[2]), o2 = this.opaqueAt(s2[0], s2[1], s2[2]), oc = this.opaqueAt(cc[0], cc[1], cc[2]);
            const ao = (o1 && o2) ? 0 : 3 - (o1 + o2 + oc);
            let L = this.cellLight(nx, ny, nz), cnt = 1;
            if (!o1) { L += this.cellLight(s1[0], s1[1], s1[2]); cnt++; }
            if (!o2) { L += this.cellLight(s2[0], s2[1], s2[2]); cnt++; }
            if (!oc && !(o1 && o2)) { L += this.cellLight(cc[0], cc[1], cc[2]); cnt++; }
            let br = LC[Math.round(L / cnt)] * F.shade * AO_CURVE[ao];
            if (d.light >= 11) br = Math.max(br, 0.95 * F.shade);
            else if (d.light > 0) br = Math.max(br, (0.35 + d.light / 15 * 0.6) * F.shade); // glowing ores/crystals
            aos.push(ao);
            // tint: whole block, except the dirt part of a grass block's side (only its top edge gets the tint)
            const tn = this.tints && this.tints[id];
            if (tn && !(F.side === 'side' && id === G.B.GRASS && !c[1])) out.c.push(br * tn[0], br * tn[1], br * tn[2]); else out.c.push(br, br, br);
            if (GR) {
              let wm;
              if (d.light > 0) wm = d.light >= 14 && d.render === 'cube' && id !== G.B.LANTERN ? 0.1 : 0.55;
              else {
                wm = this._wl(nx, ny, nz); let wc = 1;
                if (!o1) { wm += this._wl(s1[0], s1[1], s1[2]); wc++; }
                if (!o2) { wm += this._wl(s2[0], s2[1], s2[2]); wc++; }
                if (!oc && !(o1 && o2)) { wm += this._wl(cc[0], cc[1], cc[2]); wc++; }
                wm /= wc;
              }
              out.w.push(wm); out.s.push(d.leaf ? 0.6 : 0);
            }
          }
          if (aos[0] + aos[2] < aos[1] + aos[3]) out.i.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          else out.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
      const meshes = [];
      for (const [buf, mat] of [[O, this.matOpaque], [Tr, this.matTrans], [Wt, this.matWater]]) {
        if (!buf.i.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(buf.p, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.u, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(buf.c, 3));
        if (buf.n) g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.n, 3));
        if (buf.w) { g.setAttribute('aWarm', new THREE.Float32BufferAttribute(buf.w, 1)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(buf.s, 1)); }
        g.setIndex(buf.i);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.matrixAutoUpdate = false;
        if (mat !== this.matOpaque) m.renderOrder = mat === this.matWater ? 3 : 2;
        this.group.add(m); meshes.push(m);
      }
      this.chunks.set(key, meshes);
    }
    // [C4] C-10: same geometry as _buildChunkOld, written into reusable typed scratch buffers (no JS array per attribute, no tiny arrays per
    // face / vertex). Equality of every attribute and index array with the old code is checked by tests/c4_world_compare.js.
    _buildChunkNew(cx, cz) {
      const key = cx + ',' + cz, WX = this.WX, WZ = this.WZ, LC = this.LIGHT_CURVE;
      const old = this.chunks.get(key);
      if (old) { for (const m of old) { this.group.remove(m); m.geometry.dispose(); } }
      const GR = this.graded;
      const O = SCR.O, Tr = SCR.Tr, Wt = SCR.Wt;
      resetSet(O, GR); resetSet(Tr, GR); resetSet(Wt, false); O.useW = GR; Tr.useW = GR; Wt.useW = false;
      const N = G.TILES_PER_ROW, eps = 0.0008, e2 = 1 - 2 * eps;
      const x0 = cx * this.CS, z0 = cz * this.CS, zEnd = Math.min(z0 + this.CS, WZ), xEnd = Math.min(x0 + this.CS, WX);
      const BL = G.BLOCKS, WATER = G.B.WATER, GRASS = G.B.GRASS, tints = this.tints;
      for (let y = 0; y < this.WY; y++) for (let z = z0; z < zEnd; z++) for (let x = x0; x < xEnd; x++) {
        const id = this.data[x + WX * (z + WZ * y)];
        if (!id) continue;
        const d = BL[id];
        if (d.render === 'cross') { this._crossNew(O, x, y, z, d, N, eps); continue; }
        if (d.render === 'flat') { this._flatNew(O, x, y, z, d, N, eps); continue; }
        if (id === WATER) { this._waterNew(Wt, x, y, z); continue; }
        const out = d.render === 'trans' ? Tr : O, tn = tints && tints[id];
        for (let f = 0; f < 6; f++) {
          const F = FACES[f], nx = x + F.n[0], ny = y + F.n[1], nz = z + F.n[2];
          if (ny < 0) continue;
          const nid = this.get(nx, ny, nz);
          if (this.opaqueLUT[nid]) continue;
          if (nid === id && d.render !== 'cube') continue;
          if (d.render === 'trans' && nid !== 0 && BL[nid].render === 'cube') continue;
          const tile = d.tex[F.side];
          const tu = tile % N, tv = Math.floor(tile / N);
          const base = out.p.n / 3;
          const ax = F.n[0] ? 0 : F.n[1] ? 1 : 2;
          const t1 = ax === 0 ? 1 : 0, t2 = ax === 2 ? 1 : 2;
          for (let k = 0; k < 4; k++) {
            const c = F.c[k];
            out.p.push3(x + c[0], y + c[1], z + c[2]);
            const uv = QUV[k];
            out.u.push2((tu + eps + uv[0] * e2) / N, 1 - (tv + 1 - eps - uv[1] * e2) / N);
            const d1 = c[t1] ? 1 : -1, d2 = c[t2] ? 1 : -1;
            // the three neighbour cells of this corner: along tangent t1, along tangent t2, and the diagonal (were s1 / s2 / cc arrays)
            const s1x = nx + (t1 === 0 ? d1 : 0), s1y = ny + (t1 === 1 ? d1 : 0), s1z = nz + (t1 === 2 ? d1 : 0);
            const s2x = nx + (t2 === 0 ? d2 : 0), s2y = ny + (t2 === 1 ? d2 : 0), s2z = nz + (t2 === 2 ? d2 : 0);
            const ccx = s1x + s2x - nx, ccy = s1y + s2y - ny, ccz = s1z + s2z - nz;
            const o1 = this.opaqueAt(s1x, s1y, s1z), o2 = this.opaqueAt(s2x, s2y, s2z), oc = this.opaqueAt(ccx, ccy, ccz);
            const ao = (o1 && o2) ? 0 : 3 - (o1 + o2 + oc);
            let L = this.cellLight(nx, ny, nz), cnt = 1;
            if (!o1) { L += this.cellLight(s1x, s1y, s1z); cnt++; }
            if (!o2) { L += this.cellLight(s2x, s2y, s2z); cnt++; }
            if (!oc && !(o1 && o2)) { L += this.cellLight(ccx, ccy, ccz); cnt++; }
            let br = LC[Math.round(L / cnt)] * F.shade * AO_CURVE[ao];
            if (d.light >= 11) br = Math.max(br, 0.95 * F.shade);
            else if (d.light > 0) br = Math.max(br, (0.35 + d.light / 15 * 0.6) * F.shade); // glowing ores/crystals
            AOS[k] = ao;
            // tint: whole block, except the dirt part of a grass block's side (only its top edge gets the tint)
            if (tn && !(F.side === 'side' && id === GRASS && !c[1])) out.c.push3(br * tn[0], br * tn[1], br * tn[2]); else out.c.push3(br, br, br);
            if (GR) {
              let wm;
              if (d.light > 0) wm = d.light >= 14 && d.render === 'cube' && id !== G.B.LANTERN ? 0.1 : 0.55;
              else {
                wm = this._wl(nx, ny, nz); let wc = 1;
                if (!o1) { wm += this._wl(s1x, s1y, s1z); wc++; }
                if (!o2) { wm += this._wl(s2x, s2y, s2z); wc++; }
                if (!oc && !(o1 && o2)) { wm += this._wl(ccx, ccy, ccz); wc++; }
                wm /= wc;
              }
              out.w.push1(wm); out.s.push1(d.leaf ? 0.6 : 0);
            }
          }
          if (AOS[0] + AOS[2] < AOS[1] + AOS[3]) out.i.push6(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          else out.i.push6(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
      const meshes = [];
      for (const [buf, mat] of [[O, this.matOpaque], [Tr, this.matTrans], [Wt, this.matWater]]) {
        if (!buf.i.n) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(buf.p.take(), 3));
        g.setAttribute('uv', new THREE.BufferAttribute(buf.u.take(), 2));
        g.setAttribute('color', new THREE.BufferAttribute(buf.c.take(), 3));
        if (buf.n) g.setAttribute('normal', new THREE.BufferAttribute(buf.n.take(), 3));
        if (buf.useW) { g.setAttribute('aWarm', new THREE.BufferAttribute(buf.w.take(), 1)); g.setAttribute('aSway', new THREE.BufferAttribute(buf.s.take(), 1)); }
        const I = buf.i, ia = I.a; let big = false; for (let t = I.n - 1; t >= 0; t--) if (ia[t] >= 65535) { big = true; break; }   // same rule as three's setIndex(array)
        g.setIndex(new THREE.BufferAttribute(big ? ia.slice(0, I.n) : Uint16Array.from(ia.subarray(0, I.n)), 1));
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.matrixAutoUpdate = false;
        if (mat !== this.matOpaque) m.renderOrder = mat === this.matWater ? 3 : 2;
        this.group.add(m); meshes.push(m);
      }
      this.chunks.set(key, meshes);
    }
    _waterNew(out, x, y, z) {
      const WATER = G.B.WATER, LC = this.LIGHT_CURVE;
      const topH = this.get(x, y + 1, z) === WATER ? 1 : 0.88;
      for (let f = 0; f < 6; f++) {
        const F = FACES[f], nx = x + F.n[0], ny = y + F.n[1], nz = z + F.n[2];
        if (ny >= 0 && ny < this.WY && !this.inBounds(nx, ny, nz)) continue; // no walls at the map edge (ocean plane continues)
        const nid = this.get(nx, ny, nz);
        if (nid === WATER || this.opaqueLUT[nid]) continue;
        if (nid !== 0 && G.BLOCKS[nid].render === 'cube') continue;
        if (f === 3 && nid !== 0) continue;
        const base = out.p.n / 3;
        const L = Math.max(this.cellLight(nx, ny, nz), this.cellLight(x, y, z));
        const br = Math.max(0.25, LC[L]) * (f === 2 ? 1 : 0.85);
        for (let k = 0; k < 4; k++) {
          const c = F.c[k];
          const py = y + (c[1] ? topH : 0);
          out.p.push3(x + c[0], py, z + c[2]);
          if (F.n[1]) out.u.push2((x + c[0]) * 0.5, (z + c[2]) * 0.5);
          else if (F.n[0]) out.u.push2((z + c[2]) * 0.5, py * 0.5);
          else out.u.push2((x + c[0]) * 0.5, py * 0.5);
          out.n.push3(F.n[0], F.n[1], F.n[2]);
          out.c.push3(br, br, br);
        }
        out.i.push6(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    _crossNew(out, x, y, z, d, N, eps) {
      const tile = d.tex.side, tu = tile % N, tv = Math.floor(tile / N);
      const L = this.cellLight(x, y, z);
      const br = d.light >= 11 ? 1 : this.LIGHT_CURVE[L];
      const wm = out.useW ? (d.light ? 0.6 : this._wl(x, y, z)) : 0, sw = d.light || d.id === G.B.PAPERS ? 0 : 1.7;
      const tn = this.tints && this.tints[d.id], cr = tn ? br * tn[0] : br, cg = tn ? br * tn[1] : br, cb = tn ? br * tn[2] : br;
      for (let q = 0; q < 2; q++) for (let rv = 0; rv < 2; rv++) {   // the two diagonal quads, each front and back (same order as the old quads / rev loops)
        const qd = CROSS_QUADS[q], rev = rv === 1, order = rev ? CROSS_REV : CROSS_FWD;
        const base = out.p.n / 3;
        for (let k = 0; k < 4; k++) {
          const c = qd[order[k]], uv = QUV[order[k]];
          out.p.push3(x + c[0], y + c[1], z + c[2]);
          out.u.push2((tu + eps + uv[0] * (1 - 2 * eps)) / N, 1 - (tv + 1 - eps - uv[1] * (1 - 2 * eps)) / N);
          out.c.push3(cr, cg, cb);
          if (out.useW) { out.w.push1(wm); out.s.push1(c[1] ? sw : 0); }
        }
        out.i.push6(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    _flatNew(out, x, y, z, d, N, eps) {
      const tile = d.tex.top, tu = tile % N, tv = Math.floor(tile / N);
      const br = this.LIGHT_CURVE[this.cellLight(x, y, z)], wm = out.useW ? this._wl(x, y, z) : 0, h = 0.03;
      const q = [[0, h, 0], [1, h, 0], [1, h, 1], [0, h, 1]];
      for (let rv = 0; rv < 2; rv++) {
        const base = out.p.n / 3, order = rv === 1 ? FLAT_REV : FLAT_FWD;
        for (let k = 0; k < 4; k++) {
          const c = q[order[k]], uv = QUV[order[k]];
          out.p.push3(x + c[0], y + c[1], z + c[2]);
          out.u.push2((tu + eps + uv[0] * (1 - 2 * eps)) / N, 1 - (tv + 1 - eps - uv[1] * (1 - 2 * eps)) / N);
          out.c.push3(br, br, br);
          if (out.useW) { out.w.push1(wm); out.s.push1(0); }
        }
        out.i.push6(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    // water: world-aligned UVs (texture repeats & scrolls), lowered surface, normals for highlights
    _waterOld(out, x, y, z) {
      const WATER = G.B.WATER, LC = this.LIGHT_CURVE;
      const topH = this.get(x, y + 1, z) === WATER ? 1 : 0.88;
      for (let f = 0; f < 6; f++) {
        const F = FACES[f], nx = x + F.n[0], ny = y + F.n[1], nz = z + F.n[2];
        if (ny >= 0 && ny < this.WY && !this.inBounds(nx, ny, nz)) continue; // no walls at the map edge (ocean plane continues)
        const nid = this.get(nx, ny, nz);
        if (nid === WATER || this.opaqueLUT[nid]) continue;
        if (nid !== 0 && G.BLOCKS[nid].render === 'cube') continue;
        if (f === 3 && nid !== 0) continue;
        const base = out.p.length / 3;
        const L = Math.max(this.cellLight(nx, ny, nz), this.cellLight(x, y, z));
        const br = Math.max(0.25, LC[L]) * (f === 2 ? 1 : 0.85);
        for (let k = 0; k < 4; k++) {
          const c = F.c[k];
          const py = y + (c[1] ? topH : 0);
          out.p.push(x + c[0], py, z + c[2]);
          if (F.n[1]) out.u.push((x + c[0]) * 0.5, (z + c[2]) * 0.5);
          else if (F.n[0]) out.u.push((z + c[2]) * 0.5, py * 0.5);
          else out.u.push((x + c[0]) * 0.5, py * 0.5);
          out.n.push(F.n[0], F.n[1], F.n[2]);
          out.c.push(br, br, br);
        }
        out.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    _crossOld(out, x, y, z, d, N, eps) {
      const tile = d.tex.side, tu = tile % N, tv = Math.floor(tile / N);
      const L = this.cellLight(x, y, z);
      const br = d.light >= 11 ? 1 : this.LIGHT_CURVE[L];
      const wm = out.w ? (d.light ? 0.6 : this._wl(x, y, z)) : 0, sw = d.light || d.id === G.B.PAPERS ? 0 : 1.7;
      const tn = this.tints && this.tints[d.id], cr = tn ? br * tn[0] : br, cg = tn ? br * tn[1] : br, cb = tn ? br * tn[2] : br;
      const quads = [
        [[0.15, 0, 0.15], [0.85, 0, 0.85], [0.85, 1, 0.85], [0.15, 1, 0.15]],
        [[0.85, 0, 0.15], [0.15, 0, 0.85], [0.15, 1, 0.85], [0.85, 1, 0.15]]
      ];
      for (const qd of quads) for (const rev of [false, true]) {
        const base = out.p.length / 3;
        const order = rev ? [1, 0, 3, 2] : [0, 1, 2, 3];
        for (let k = 0; k < 4; k++) {
          const c = qd[order[k]], uv = QUV[order[k]];
          out.p.push(x + c[0], y + c[1], z + c[2]);
          out.u.push((tu + eps + uv[0] * (1 - 2 * eps)) / N, 1 - (tv + 1 - eps - uv[1] * (1 - 2 * eps)) / N);
          out.c.push(cr, cg, cb);
          if (out.w) { out.w.push(wm); out.s.push(c[1] ? sw : 0); }
        }
        out.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    // flat decal lying on the block below (papers on desks / floors): one double-sided horizontal quad
    _flatOld(out, x, y, z, d, N, eps) {
      const tile = d.tex.top, tu = tile % N, tv = Math.floor(tile / N);
      const br = this.LIGHT_CURVE[this.cellLight(x, y, z)], wm = out.w ? this._wl(x, y, z) : 0, h = 0.03;
      const q = [[0, h, 0], [1, h, 0], [1, h, 1], [0, h, 1]];
      for (const rev of [false, true]) {
        const base = out.p.length / 3, order = rev ? [0, 3, 2, 1] : [0, 1, 2, 3];
        for (let k = 0; k < 4; k++) {
          const c = q[order[k]], uv = QUV[order[k]];
          out.p.push(x + c[0], y + c[1], z + c[2]);
          out.u.push((tu + eps + uv[0] * (1 - 2 * eps)) / N, 1 - (tv + 1 - eps - uv[1] * (1 - 2 * eps)) / N);
          out.c.push(br, br, br);
          if (out.w) { out.w.push(wm); out.s.push(0); }
        }
        out.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    // share of lamp light in a cell (0 = pure daylight, 1 = lamp-lit room)
    _wl(x, y, z) {
      if (y < 0 || y >= this.WY || x < 0 || z < 0 || x >= this.WX || z >= this.WZ) return 0;
      const i = x + this.WX * (z + this.WZ * y), s = this.sky[i], b = this.blk[i];
      return b > s ? Math.min(1, (b - s) / 5) : 0;
    }

    // ------------------------------------------------------------- queries
    raycast(ox, oy, oz, dx, dy, dz, maxDist, filter) {
      let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
      const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
      const tdx = sx ? Math.abs(1 / dx) : Infinity, tdy = sy ? Math.abs(1 / dy) : Infinity, tdz = sz ? Math.abs(1 / dz) : Infinity;
      let tmx = sx > 0 ? (x + 1 - ox) * tdx : sx < 0 ? (ox - x) * tdx : Infinity;
      let tmy = sy > 0 ? (y + 1 - oy) * tdy : sy < 0 ? (oy - y) * tdy : Infinity;
      let tmz = sz > 0 ? (z + 1 - oz) * tdz : sz < 0 ? (oz - z) * tdz : Infinity;
      let nx = 0, ny = 0, nz = 0, t = 0;
      for (let step = 0; step < 256; step++) {
        const id = this.get(x, y, z);
        if (id && (filter ? filter(id, x, y, z) : id !== G.B.WATER)) return { x, y, z, nx, ny, nz, id, dist: t };
        if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; nx = -sx; ny = 0; nz = 0; }
        else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; nx = 0; ny = -sy; nz = 0; }
        else { z += sz; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -sz; }
        if (t > maxDist) return null;
      }
      return null;
    }
    lineClear(a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
      if (L < 0.01) return true;
      const hit = this.raycast(a.x, a.y, a.z, dx / L, dy / L, dz / L, L, id => this.solidLUT[id] && this.opaqueLUT[id]);
      return !hit;
    }
    aabbCollides(minX, minY, minZ, maxX, maxY, maxZ) {
      for (let y = Math.floor(minY); y <= Math.floor(maxY - 1e-6); y++)
        for (let z = Math.floor(minZ); z <= Math.floor(maxZ - 1e-6); z++)
          for (let x = Math.floor(minX); x <= Math.floor(maxX - 1e-6); x++)
            if (this.solidLUT[this.get(x, y, z)]) return true;
      return false;
    }
    groundY(x, z, yStart) {
      x = Math.floor(x); z = Math.floor(z);
      for (let y = Math.min(this.WY - 1, Math.floor(yStart)); y >= 0; y--) if (this.solidLUT[this.get(x, y, z)]) return y + 1;
      return 0;
    }
    dispose() {
      for (const ms of this.chunks.values()) for (const m of ms) { this.group.remove(m); m.geometry.dispose(); }
      this.chunks.clear();
      this.scene.remove(this.group);
    }
  }
  G.WorldManager = WorldManager;
})();
