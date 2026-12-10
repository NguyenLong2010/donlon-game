// Claude 2026-11-25 (WEB-02 part C): shared real-model vehicles built from the user's imported GLBs.
// G.MH60.create(opts) returns a THREE.Group right away (same contract as the old block helicopter):
//   - nose toward +z, wheels at y = 0, centred on the rotor hub in x/z, metres;
//   - group.userData.rotor is a Group on the main-rotor axis, so `rotor.rotation.y += dt * 30` spins the blades;
//   - until the GLB has loaded, the group holds opts.fallback() (the old block helicopter) and swaps itself when ready.
// Off with ?blockheli. The GLB is the one the Part 2 map uses (maps/assets/...mh-60l...), same scale as on the map.
(function () {
  'use strict';
  const URL = 'maps/assets/Imported_Part2_People_mh-60l_dap_usa_glb.glb';
  const OFF = new URLSearchParams(location.search).has('blockheli');
  // rotation + scale of the MH-60L on the Part 2 map (maps/Env_P2_DaoDauLau/scene.json, glTF space), mirrored back like the map group
  const PLACE = [0.01753, 0, -0.06543, 0, -0.06543, 0, -0.01753, 0, 0, 0.06774, 0, 0, 0, 0, 0, 1];

  // In the GLB's own scene space (z up, nose +x) the four main blades and the rotor head are separate islands of mesh_358,
  // all above z = 35 around the hub at (-0.45, -0.05). Found by a connected-component scan in the browser (part C notes).
  const HUB = { x: -0.45, y: -0.05 }, ROTOR_MIN_Z = 34, HEAD_R = 18, BLADE_MIN_LEN = 30;

  function components(pos, idx) {
    const n = pos.count, par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
    const f = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const u = (a, b) => { a = f(a); b = f(b); if (a !== b) par[a] = b; };
    const seen = new Map();
    for (let i = 0; i < n; i++) {
      const k = Math.round(pos.getX(i) * 100) + ',' + Math.round(pos.getY(i) * 100) + ',' + Math.round(pos.getZ(i) * 100);
      const j = seen.get(k); if (j === undefined) seen.set(k, i); else u(i, j);
    }
    for (let t = 0; t < idx.length; t += 3) { u(idx[t], idx[t + 1]); u(idx[t], idx[t + 2]); }
    return f;
  }

  // Bake `mat` into a copy of the triangles `tris` (list of index triples) of geometry `geo`; fixes winding when mat mirrors.
  function bake(geo, idx, tris, mat) {
    const P = geo.attributes.position, N = geo.attributes.normal, UV = geo.attributes.uv;
    const flip = mat.determinant() < 0, nm = new THREE.Matrix3().getNormalMatrix(mat), v = new THREE.Vector3();
    const cnt = tris.length * 3, pos = new Float32Array(cnt * 3), nor = N ? new Float32Array(cnt * 3) : null, uv = UV ? new Float32Array(cnt * 2) : null;
    let o = 0;
    for (const t of tris) {
      const order = flip ? [idx[t], idx[t + 2], idx[t + 1]] : [idx[t], idx[t + 1], idx[t + 2]];
      for (const i of order) {
        v.fromBufferAttribute(P, i).applyMatrix4(mat); pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
        if (nor) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z; }
        if (uv) { uv[o * 2] = UV.getX(i); uv[o * 2 + 1] = UV.getY(i); }
        o++;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); else g.computeVertexNormals();
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeBoundingSphere(); return g;
  }

  // Parse once into baked parts: [{geo, mat, rotor:boolean}], plus hub position and size, in the canonical frame.
  function prepare(buf) {
    const scene = G.parseGLB(buf, 'mh60').scene; scene.updateMatrixWorld(true);
    const inner = new THREE.Matrix4().makeScale(-1, 1, 1).multiply(new THREE.Matrix4().fromArray(PLACE));
    // turn the nose (scene +x) to +z
    const nose = new THREE.Vector3(1, 0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(inner).setPosition(0, 0, 0));
    const toFront = new THREE.Matrix4().makeRotationY(-Math.atan2(nose.x, nose.z));
    const canon = toFront.multiply(inner);
    const parts = [], box = new THREE.Box3();
    scene.traverse(o => {
      if (!o.isMesh) return;
      const geo = o.geometry, P = geo.attributes.position;
      const idx = geo.index ? geo.index.array : Uint32Array.from({ length: P.count }, (_, i) => i);
      const world = new THREE.Matrix4().multiplyMatrices(canon, o.matrixWorld);
      // rotor islands: tested in the GLB scene space (o.matrixWorld)
      const f = components(P, idx), C = new Map(), v = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        const r = f(i); let c = C.get(r); if (!c) C.set(r, c = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] });
        for (let a = 0; a < 3; a++) { const x = v.getComponent(a); if (x < c.mn[a]) c.mn[a] = x; if (x > c.mx[a]) c.mx[a] = x; }
      }
      const isRotor = c => {
        if (c.mn[2] < ROTOR_MIN_Z) return false;
        const cx = (c.mn[0] + c.mx[0]) / 2 - HUB.x, cy = (c.mn[1] + c.mx[1]) / 2 - HUB.y;
        if (Math.hypot(cx, cy) < HEAD_R && c.mx[0] - c.mn[0] < 2 * HEAD_R && c.mx[1] - c.mn[1] < 2 * HEAD_R) return true;   // rotor head
        return (c.mx[0] - c.mn[0] > BLADE_MIN_LEN || c.mx[1] - c.mn[1] > BLADE_MIN_LEN) && c.mx[2] < 50;                 // blade
      };
      const rot = [], body = [];
      for (let t = 0; t < idx.length; t += 3) (isRotor(C.get(f(idx[t]))) ? rot : body).push(t);
      for (const [tris, rotor] of [[body, false], [rot, true]]) {
        if (!tris.length) continue;
        const g = bake(geo, idx, tris, world); g.computeBoundingBox(); box.union(g.boundingBox);
        parts.push({ geo: g, mat: o.material, rotor });
      }
    });
    // hub axis in the canonical frame
    const hub = new THREE.Vector3(HUB.x, HUB.y, 0).applyMatrix4(canon);   // HUB was measured in the same space as o.matrixWorld
    // move everything so the hub is at x = z = 0 and the wheels at y = 0
    const sh = new THREE.Vector3(-hub.x, -box.min.y, -hub.z);
    let rotorY = -1e9;
    for (const p of parts) { p.geo.translate(sh.x, sh.y, sh.z); p.geo.computeBoundingBox(); if (p.rotor) rotorY = Math.max(rotorY, p.geo.boundingBox.min.y); }
    // rotor parts: put their origin on the hub axis so rotation.y spins them in place
    for (const p of parts) if (p.rotor) p.geo.translate(0, -rotorY, 0);
    box.translate(sh);
    return { parts, rotorY, size: box.getSize(new THREE.Vector3()), box };
  }

  const MH60 = {
    url: URL, data: null, promise: null, enabled: !OFF,
    load() {
      if (!this.enabled) return Promise.reject(new Error('off (?blockheli)'));
      if (!this.promise) this.promise = fetch(URL).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
        .then(buf => (this.data = prepare(buf)))
        .catch(e => { console.warn('[C] MH-60L not loaded, block helicopter stays:', e); throw e; });
      return this.promise;
    },
    // fill `g` with the real model (removes the fallback children)
    build(g) {
      const d = this.data; if (!d || g.userData.real) return g;
      for (const ch of [...g.children]) g.remove(ch);
      const rotor = new THREE.Group(); rotor.position.y = d.rotorY; rotor.name = 'MH60_rotor';
      for (const p of d.parts) {
        const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = true; m.receiveShadow = true;
        (p.rotor ? rotor : g).add(m);
      }
      g.add(rotor); g.userData.rotor = rotor; g.userData.real = true; g.userData.size = d.size;
      return g;
    },
    // returns a Group now; opts.fallback() fills it until the GLB is ready
    create(opts) {
      opts = opts || {};
      const g = new THREE.Group(); g.name = 'MH60L';
      if (this.data) return this.build(g);
      if (opts.fallback) { const fb = opts.fallback(); for (const ch of [...fb.children]) g.add(ch); g.userData.rotor = fb.userData.rotor || new THREE.Group(); }
      if (!g.userData.rotor) g.userData.rotor = new THREE.Group();
      if (this.enabled) this.load().then(() => this.build(g), () => {});
      return g;
    }
  };
  G.MH60 = MH60;
  if (MH60.enabled) MH60.load().catch(() => {});   // preload at startup so cutscenes get the real model at once
})();
