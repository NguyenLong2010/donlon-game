// glb.js — minimal glTF 2.0 binary (.glb) loader for the classic THREE r160 build (no modules / no GLTFLoader):
// meshes (indexed, multi-primitive), PBR materials (baseColor / ORM / emissive), embedded PNG textures, skins
// (SkinnedMesh + Skeleton), node hierarchy, animations (translation / rotation / scale, LINEAR / STEP / CUBICSPLINE).
// The Part 3 character models (D:\Minecraft_Don_Lon_Character_Models, *_Game.glb) are embedded by
// tools/build-assets.js as base64 in G.P3_GLB and parsed on demand — works from file:// too.
// G.GlbRig wraps a parsed model in the same rig contract as every other boss (root, model, face, update,
// trigger, flash, kneel, defeated, hover, setScaleMul, setNameVisible, dispose) and adds procedural bone
// poses for actions the GLB has no clip for (punch, laser, stomp, roar, stagger, kneel, defeat, victory).
'use strict';
(function () {
  const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const texCache = new Map(); // per model+image → THREE.Texture (shared by every instance)
  // [B] 09/12 model cache (AUDIT_LAG phần B). Each GLB is parsed ONCE into a template; every rig is a clone that shares geometry,
  // textures and AnimationClips (own Skeleton + own material copies). URL switches:
  //   ?nomodelcache  everything back to the old behaviour (parse per rig, per-primitive skeletons, Array.from tracks)
  //   ?bitmaptex     decode textures with createImageBitmap (off the main thread). OFF by default: not checked by eye
  //   ?staticcull    leave frustumCulled = true on non-skinned meshes (map GLBs too). OFF by default: not checked by eye
  //   ?skincull      skinned meshes keep frustumCulled = true with a padded bounding sphere. OFF by default: not checked by eye
  //   ?unifyemissive emissiveMap = map on every textured template material (one shader variant). OFF by default (changes hit-flash look)
  const QS = new URLSearchParams(location.search);
  const NOCACHE = QS.has('nomodelcache'), BITMAP_TEX = QS.has('bitmaptex'), STATIC_CULL = QS.has('staticcull'), SKIN_CULL = QS.has('skincull'), UNIFY_EMISSIVE = QS.has('unifyemissive');
  const NOOP = function () { };
  const pendingTex = new Set();   // [B] textures whose image is still being decoded (G.glbTexturesReady)

  function b64ToBuf(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }

  // opt.shared (templates only): geometry / textures are shared by all clones, so their dispose() is a no-op until
  // G.releaseGLBTemplate (the real dispose is kept in userData.realDispose). opt.legacy forces the old parse.
  G.parseGLB = function (buf, key, opt) {
    opt = opt || {};
    const shared = !!opt.shared && !NOCACHE, modern = !NOCACHE;
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB');
    let off = 12, json = null, bin = null;
    while (off < dv.byteLength) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
      else if (type === 0x004e4942) bin = new Uint8Array(buf, off + 8, len);
      off += 8 + len;
    }
    const J = json, bvs = J.bufferViews || [];
    const accessor = i => {
      const a = J.accessors[i], bv = bvs[a.bufferView], T = CT[a.componentType], n = NC[a.type], cnt = a.count * n;
      const base = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || 0, es = T.BYTES_PER_ELEMENT;
      let arr;
      if (!stride || stride === n * es) arr = new T(bin.buffer.slice(base, base + cnt * es));
      else { arr = new T(cnt); const v = new DataView(bin.buffer); for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { const p = base + k * stride + c * es; arr[k * n + c] = T === Float32Array ? v.getFloat32(p, true) : T === Uint16Array ? v.getUint16(p, true) : T === Uint8Array ? v.getUint8(p) : v.getUint32(p, true); } }
      return { arr, n, normalized: !!a.normalized, T };
    };
    // textures (async decode of the embedded PNG; the material shows as soon as it is ready)
    const texture = (ti, srgb) => {
      if (ti == null) return null;
      const t = J.textures[ti], img = J.images[t.source], ck = key + ':' + t.source + (srgb ? 's' : 'l');
      if (texCache.has(ck)) return texCache.get(ck);
      const bv = bvs[img.bufferView], bytes = new Uint8Array(bin.buffer, bin.byteOffset + (bv.byteOffset || 0), bv.byteLength);
      const tex = new THREE.Texture(); tex.flipY = false; tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      const s = (J.samplers || [])[t.sampler] || {};
      tex.magFilter = s.magFilter === 9728 ? THREE.NearestFilter : THREE.LinearFilter;
      tex.minFilter = s.minFilter === 9728 ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
      const blob = new Blob([bytes], { type: img.mimeType || 'image/png' });
      if (!modern) {
        const im = new Image(); im.onload = () => { tex.image = im; tex.needsUpdate = true; };
        im.src = URL.createObjectURL(blob);
      } else {
        // [B] revoke the blob URL once decoded (it leaked before); optional off-thread decode
        const done = () => { pendingTex.delete(tex); };
        pendingTex.add(tex); tex.userData.pending = true;
        const viaImage = () => {
          const url = URL.createObjectURL(blob), im = new Image();
          im.onload = () => { tex.image = im; tex.needsUpdate = true; tex.userData.pending = false; URL.revokeObjectURL(url); done(); };
          im.onerror = () => { URL.revokeObjectURL(url); done(); };
          im.src = url;
        };
        if (BITMAP_TEX && typeof createImageBitmap === 'function') {
          // GLB textures are flipY = false, so the bitmap keeps its orientation ('none')
          createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
            .then(bm => { tex.image = bm; tex.needsUpdate = true; tex.userData.pending = false; done(); }, viaImage);
        } else viaImage();
      }
      if (shared) { tex.userData.cached = true; tex.userData.realDispose = tex.dispose; tex.dispose = NOOP; }
      texCache.set(ck, tex); return tex;
    };
    const mats = (J.materials || []).map(m => {
      const pb = m.pbrMetallicRoughness || {}, c = pb.baseColorFactor || [1, 1, 1, 1];
      const p = { color: new THREE.Color(c[0], c[1], c[2]), metalness: pb.metallicFactor != null ? pb.metallicFactor : 1, roughness: pb.roughnessFactor != null ? pb.roughnessFactor : 1 };
      if (pb.baseColorTexture) p.map = texture(pb.baseColorTexture.index, true);
      if (pb.metallicRoughnessTexture) p.metalnessMap = p.roughnessMap = texture(pb.metallicRoughnessTexture.index, false);
      if (m.emissiveFactor) p.emissive = new THREE.Color(...m.emissiveFactor);
      if (m.emissiveTexture) p.emissiveMap = texture(m.emissiveTexture.index, true);
      if (m.alphaMode === 'BLEND') { p.transparent = true; p.opacity = c[3]; }
      if (m.alphaMode === 'MASK') p.alphaTest = m.alphaCutoff != null ? m.alphaCutoff : 0.5;
      if (m.doubleSided) p.side = THREE.DoubleSide;
      // [B] ?unifyemissive (OFF by default): emissiveMap = map even when the emissive colour is black, so a rig lit later with `brighten`
      // uses the same shader as one that is not. Off because hit-flash (emissive red) would then be multiplied by the texture. The
      // default instead lets ModelCacheB.warm compile BOTH variants (see modelcache_b.js).
      if (shared && UNIFY_EMISSIVE && p.map && !p.emissiveMap && !p.emissive) p.emissiveMap = p.map;
      const mt = new THREE.MeshStandardMaterial(p); mt.name = m.name || '';
      // voxel worlds are lit by hemisphere + sun only: keep metals readable (no env map)
      mt.metalness = Math.min(mt.metalness, 0.55); mt.userData.baseEmissive = mt.emissive.clone();
      return mt;
    });
    const jointSet = new Set(); for (const s of J.skins || []) for (const j of s.joints) jointSet.add(j);
    const names = new Map();
    const objs = J.nodes.map((n, i) => {
      const o = jointSet.has(i) ? new THREE.Bone() : new THREE.Group();
      let nm = THREE.PropertyBinding.sanitizeNodeName(n.name || ('node_' + i)); if (names.has(nm)) nm += '_' + i; names.set(nm, i); o.name = nm;
      if (n.matrix) { const M = new THREE.Matrix4().fromArray(n.matrix); M.decompose(o.position, o.quaternion, o.scale); }
      else { if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); }
      return o;
    });
    J.nodes.forEach((n, i) => { for (const c of n.children || []) objs[i].add(objs[c]); });
    const skinned = [];
    J.nodes.forEach((n, i) => {
      if (n.mesh == null) return;
      for (const pr of J.meshes[n.mesh].primitives) {
        const g = new THREE.BufferGeometry(), A = pr.attributes;
        const add = (name, k) => { if (A[k] == null) return; const a = accessor(A[k]); g.setAttribute(name, new THREE.BufferAttribute(a.arr, a.n, a.normalized)); };
        add('position', 'POSITION'); add('normal', 'NORMAL'); add('uv', 'TEXCOORD_0'); add('color', 'COLOR_0');
        if (A.JOINTS_0 != null) { const a = accessor(A.JOINTS_0); g.setAttribute('skinIndex', new THREE.BufferAttribute(a.T === Uint8Array ? new Uint16Array(a.arr) : a.arr, 4)); }
        if (A.WEIGHTS_0 != null) { const a = accessor(A.WEIGHTS_0); let w = a.arr; if (!(w instanceof Float32Array)) { const s = w instanceof Uint8Array ? 255 : 65535; w = Float32Array.from(w, v => v / s); } g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); }
        if (pr.indices != null) g.setIndex(new THREE.BufferAttribute(accessor(pr.indices).arr, 1));
        if (!g.attributes.normal) g.computeVertexNormals();
        g.computeBoundingSphere();
        const mat = pr.material != null ? mats[pr.material] : new THREE.MeshStandardMaterial();
        const mesh = n.skin != null ? new THREE.SkinnedMesh(g, mat) : new THREE.Mesh(g, mat);
        // [B] culling: skinned meshes stay uncullable (their bounding sphere is the bind pose) unless ?skincull pads the sphere;
        // static meshes keep three's default only with ?staticcull (off by default, not checked by eye)
        mesh.name = objs[i].name + '_mesh'; mesh.frustumCulled = false;
        if (modern && n.skin == null && STATIC_CULL) mesh.frustumCulled = true;
        if (modern && n.skin != null && SKIN_CULL && g.boundingSphere) { g.boundingSphere.radius *= 2.5; mesh.frustumCulled = true; }
        if (shared) { g.userData.shared = true; g.userData.realDispose = g.dispose; g.dispose = NOOP; }
        objs[i].add(mesh); if (n.skin != null) skinned.push([mesh, n.skin]);
      }
    });
    const scene = new THREE.Group(); scene.name = key;
    const sc = J.scenes ? J.scenes[J.scene || 0] : { nodes: J.nodes.map((_, i) => i).filter(i => !J.nodes.some(p => (p.children || []).includes(i))) };
    for (const i of sc.nodes) scene.add(objs[i]);
    scene.updateMatrixWorld(true);
    const skels = new Map();   // [B] ONE Skeleton per glTF skin (was one per primitive: bone matrices computed / uploaded N times a frame)
    for (const [mesh, si] of skinned) {
      let sk = modern ? skels.get(si) : null;
      if (!sk) {
        const s = J.skins[si], bones = s.joints.map(j => objs[j]), inv = [];
        const ib = s.inverseBindMatrices != null ? accessor(s.inverseBindMatrices).arr : null;
        for (let k = 0; k < bones.length; k++) inv.push(ib ? new THREE.Matrix4().fromArray(ib, k * 16) : new THREE.Matrix4());
        sk = new THREE.Skeleton(bones, inv); if (modern) skels.set(si, sk);
      }
      mesh.bind(sk, mesh.matrixWorld);
      if (modern && SKIN_CULL && mesh.boundingSphere !== undefined) { mesh.computeBoundingSphere(); if (mesh.boundingSphere) mesh.boundingSphere.radius *= 2.5; }
    }
    const animations = (J.animations || []).map((an, ai) => {
      const tracks = [];
      for (const ch of an.channels) {
        const smp = an.samplers[ch.sampler], o = objs[ch.target.node]; if (!o) continue;
        const times = accessor(smp.input).arr; let vals = accessor(smp.output).arr;
        const path = ch.target.path, n = path === 'rotation' ? 4 : 3;
        if (smp.interpolation === 'CUBICSPLINE') { const v2 = new Float32Array(times.length * n); for (let k = 0; k < times.length; k++) for (let c = 0; c < n; c++) v2[k * n + c] = vals[(k * 3 + 1) * n + c]; vals = v2; }
        const Tr = path === 'rotation' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        const prop = path === 'rotation' ? 'quaternion' : path === 'translation' ? 'position' : 'scale';
        // [B] typed arrays go straight into the track (Array.from copied every keyframe of every clip on every parse)
        const tr = new Tr(o.name + '.' + prop, modern ? times : Array.from(times), modern ? vals : Array.from(vals), smp.interpolation === 'STEP' ? THREE.InterpolateDiscrete : THREE.InterpolateLinear);
        tracks.push(tr);
      }
      return new THREE.AnimationClip(an.name || ('anim' + ai), -1, tracks);
    });
    return { scene, animations, json: J };
  };

  // ================================================================== [B] model templates (parse once, clone many)
  const tpls = new Map();   // key -> template {scene, animations, json, key, clones}
  const tstats = { parsed: 0, clones: 0, released: 0 };
  // template of one GLB (parsed on the first call only). `key` must identify the file, e.g. 'bossC:Gang.glb'
  G.glbTemplate = function (buf, key) {
    let t = tpls.get(key);
    if (!t) {
      t = G.parseGLB(buf, key, { shared: true }); t.key = key; t.clones = 0; t.shared = !NOCACHE;
      tpls.set(key, t); tstats.parsed++;
    }
    return t;
  };
  G.hasGLBTemplate = key => tpls.has(key);
  // opt.noMesh: clone only the Bone / Group tree (e.g. the hidden UAL animation skeleton: its mannequin mesh is never drawn)
  // opt.shareMaterials: keep the template's materials (props nobody tints); default = one copy per instance (rigs flash, tint,
  // fade and brighten their materials, and clones of one material share the same shader program anyway)
  G.cloneGLB = function (t, opt) {
    opt = opt || {};
    const map = new Map(), mats = new Map(), binds = [];
    const matFor = m => {
      if (opt.shareMaterials) return m;
      let c = mats.get(m);
      if (!c) { c = m.clone(); c.userData = {}; if (m.userData.baseEmissive && c.emissive) c.userData.baseEmissive = c.emissive.clone(); mats.set(m, c); }   // Material.clone would JSON-round-trip the Color in userData
      return c;
    };
    const cl = s => {
      let o;
      if (s.isMesh) {
        if (opt.noMesh) return null;
        const m = Array.isArray(s.material) ? s.material.map(matFor) : matFor(s.material);
        o = s.isSkinnedMesh ? new THREE.SkinnedMesh(s.geometry, m) : new THREE.Mesh(s.geometry, m);
        if (s.isSkinnedMesh) binds.push([s, o]);
        o.frustumCulled = s.frustumCulled; o.castShadow = s.castShadow; o.receiveShadow = s.receiveShadow; o.renderOrder = s.renderOrder;
      } else o = s.isBone ? new THREE.Bone() : new THREE.Group();
      o.name = s.name; o.visible = s.visible;
      o.position.copy(s.position); o.quaternion.copy(s.quaternion); o.scale.copy(s.scale);
      map.set(s, o);
      for (const c of s.children) { const k = cl(c); if (k) o.add(k); }
      return o;
    };
    const scene = cl(t.scene);
    const skels = new Map();   // one cloned Skeleton per template Skeleton: bones remapped by identity, inverse binds shared
    for (const [s, o] of binds) {
      let sk = skels.get(s.skeleton);
      if (!sk) { sk = new THREE.Skeleton(s.skeleton.bones.map(b => map.get(b)), s.skeleton.boneInverses); skels.set(s.skeleton, sk); }
      o.bindMode = s.bindMode; o.bind(sk, s.bindMatrix);
      if (s.boundingSphere) { o.boundingSphere = s.boundingSphere.clone(); }
    }
    scene.updateMatrixWorld(true);
    t.clones++; tstats.clones++;
    return { scene, animations: t.animations, json: t.json, template: t };
  };
  // instance of a model file: clone of the (once parsed) template; with ?nomodelcache a fresh parse like before.
  // `legacyKey` is only used by the old path (the old call sites made random keys, which also kept textures from being shared)
  G.instantiateGLB = function (buf, key, opt) {
    if (NOCACHE) return G.parseGLB(buf, (opt && opt.legacyKey) || key);
    return G.cloneGLB(G.glbTemplate(buf, key), opt);
  };
  // free a template: real dispose of geometry / materials / textures (clones keep drawing: three re-uploads on demand)
  G.releaseGLBTemplate = function (key) {
    const t = tpls.get(key); if (!t) return false;
    t.scene.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry;
      if (g) {
        for (const d of g.userData.deps || []) { if (d.userData.realDispose) d.userData.realDispose.call(d); else d.dispose(); }   // derived geometry (e.g. main_c armour skin)
        if (g.userData.realDispose) g.userData.realDispose.call(g); else g.dispose();
      }
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        for (const k of ['map', 'emissiveMap', 'metalnessMap', 'roughnessMap']) { const tx = m[k]; if (tx && tx.userData.realDispose) tx.userData.realDispose.call(tx); }
        m.dispose();
      }
    });
    for (const k of [...texCache.keys()]) if (k.startsWith(key + ':')) { const tx = texCache.get(k); if (tx.userData.realDispose) tx.userData.realDispose.call(tx); else tx.dispose(); texCache.delete(k); pendingTex.delete(tx); }
    tpls.delete(key); tstats.released++; return true;
  };
  G.glbTemplateKeys = () => [...tpls.keys()];
  G.glbTemplateRoots = () => [...tpls.values()].map(t => t.scene);
  G.glbTemplateList = () => [...tpls.values()];
  G.glbUnifyEmissive = UNIFY_EMISSIVE;
  G.glbTemplateStats = function () {
    let geos = 0, texs = 0; const seenT = new Set();
    for (const t of tpls.values()) t.scene.traverse(o => { if (o.isMesh) { geos++; for (const m of [].concat(o.material)) for (const k of ['map', 'emissiveMap', 'metalnessMap', 'roughnessMap']) if (m && m[k]) seenT.add(m[k]); } });
    texs = seenT.size;
    return { templates: tpls.size, geometries: geos, textures: texs, parsed: tstats.parsed, clones: tstats.clones, released: tstats.released, pendingTextures: pendingTex.size };
  };
  // all template textures of the given template keys (default: every template), for warm-up
  G.glbTemplateTextures = function (keys) {
    const out = new Set();
    for (const [k, t] of tpls) { if (keys && !keys.includes(k)) continue; t.scene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) for (const n of ['map', 'emissiveMap', 'metalnessMap', 'roughnessMap']) if (m && m[n]) out.add(m[n]); }); }
    return [...out];
  };
  // resolves when every texture decoded so far has an image (G.ModelCacheB.warm waits for it before initTexture)
  G.glbTexturesReady = function () {
    const list = [...pendingTex]; if (!list.length) return Promise.resolve();
    return new Promise(res => { const t0 = performance.now(); const chk = () => { if (![...pendingTex].some(t => list.includes(t)) || performance.now() - t0 > 8000) res(); else setTimeout(chk, 30); }; chk(); });
  };

  // parse an embedded model by name. [B] the file is parsed once (template) and every call returns a clone; ?nomodelcache = old behaviour
  const bufCache = {};
  function p3Buf(name) {
    if (bufCache[name]) return bufCache[name];
    const src = G.P3_GLB && G.P3_GLB[name];
    if (!src) throw new Error('model not embedded: ' + name);
    const b = bufCache[name] = b64ToBuf(src);
    if (!NOCACHE) delete G.P3_GLB[name];   // [B] the base64 string (up to ~7 MB each) is no longer needed once decoded
    return b;
  }
  G.loadP3Model = function (name) {
    if (NOCACHE) return G.parseGLB(p3Buf(name), name);
    return G.instantiateGLB(p3Buf(name), name);
  };
  G.hasP3Model = name => !!(bufCache[name] || (G.P3_GLB && G.P3_GLB[name]));
  G.p3Template = name => G.glbTemplate(p3Buf(name), name);

  // ================================================================== GlbRig — boss/NPC rig contract over a GLB
  // clips: map of our trigger / state names → GLB clip names. Procedural overlays (radians, per bone) for the rest.
  const Q = new THREE.Quaternion(), E = new THREE.Euler();
  class GlbRig {
    constructor(modelName, o) {
      o = o || {};
      const m = G.loadP3Model(modelName);
      this.name = o.name || modelName; this.modelName = modelName;
      this.root = new THREE.Group(); this.model = new THREE.Group(); this.root.add(this.model);
      this.inner = m.scene; this.model.add(this.inner);
      this.baseScale = o.scale || 1; this.scaleMul = 1; this.model.scale.setScalar(this.baseScale);
      this.yaw = 0; this.targetYaw = 0; this.hover = 0; this.timers = {}; this.t = Math.random() * 5;
      this.mixer = new THREE.AnimationMixer(this.inner);
      this.clips = {}; for (const c of m.animations) this.clips[c.name] = c;
      this.map = Object.assign({ idle: 'Idle', walk: 'Walk_preview', run: 'Run' }, o.clips || {});
      this.bones = {}; this.mats = new Set();
      this.inner.traverse(n => { if (n.isBone) this.bones[n.name] = n; if (n.isMesh) { this.mats.add(n.material); n.castShadow = false; } });
      this.rest = {}; for (const k in this.bones) this.rest[k] = this.bones[k].quaternion.clone();
      // o.brighten (0..1): the model lights itself with its own texture (readable in dark places), less metallic
      if (o.brighten) for (const m of this.mats) {
        if (m.map) { m.emissiveMap = m.map; m.emissive = new THREE.Color(1, 1, 1).multiplyScalar(o.brighten); }
        else m.emissive = m.color.clone().multiplyScalar(o.brighten);
        if (m.metalness != null) m.metalness = Math.min(m.metalness, 0.2); if (m.roughness != null) m.roughness = Math.max(m.roughness, 0.55);
        m.userData.baseEmissive = m.emissive.clone(); m.needsUpdate = true;
      }
      this.height = o.height || 2;
      this.nameTag = G.makeNameTag ? G.makeNameTag(this.name, o.tagColor || '#ffffff') : null;
      if (this.nameTag) { this.nameTag.position.y = this.height * this.baseScale + 0.4; this.root.add(this.nameTag); }
      this.base = null; this.one = null; this.oneT = 0;
      this.play(this.map.idle);
      this.extra = o.extra || null; // per-model procedural hook (e.g. Iron Man glow, scrap armour)
    }
    action(name) { const c = this.clips[name]; return c ? this.mixer.clipAction(c) : null; }
    play(name, fade) {
      const a = this.action(name); if (!a || this.base === a) return;
      a.reset().setLoop(THREE.LoopRepeat).play();
      if (this.base) a.crossFadeFrom(this.base, fade == null ? 0.25 : fade, false);
      this.base = a;
    }
    // one-shot clip on top of the base loop (returns true if the GLB has it)
    once(name, dur) {
      const a = this.action(name); if (!a) return false;
      if (this.one && this.one !== a) this.one.fadeOut(0.1);
      a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveWeight(1);
      if (dur) a.setDuration(dur); a.fadeIn(0.08).play(); this.one = a; this.oneT = dur || a.getClip().duration; return true;
    }
    face(yaw, instant) { this.targetYaw = yaw; if (instant) this.yaw = yaw; }
    trigger(k, d) {
      this.timers[k] = d; this.timers[k + '_max'] = d;
      const clip = this.map[k]; if (clip) this.once(clip, Math.max(0.3, d));
    }
    setAnim() { }
    setPose(name, k) { // combat-core poses → short procedural overlays
      if (/slash|overhead|thrust|heavy|lunge/.test(name)) this.timers.attack = Math.max(this.timers.attack || 0, 0.15), this.timers.attack_max = 0.3;
      else if (name === 'stagger') this.timers.stagger = Math.max(this.timers.stagger || 0, 0.15), this.timers.stagger_max = 0.4;
    }
    flash() { this.timers.flash = 0.14; }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = v; }
    setScaleMul(k) { this.scaleMul = k; }
    rot(name, x, y, z, w) { // additive local rotation on a bone (after the mixer pose)
      const b = this.bones[name]; if (!b || !(w > 0.001)) return;
      E.set(x * w, y * w, z * w); Q.setFromEuler(E); b.quaternion.multiply(Q);
    }
    k(name) { const t = this.timers[name] || 0, m = this.timers[name + '_max'] || 1; return t > 0 ? Math.sin(Math.min(1, 1 - t / m) * Math.PI) : 0; }
    update(dt, speed) {
      this.t += dt; for (const k in this.timers) if (!k.endsWith('_max') && this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      this.yaw += G.angleDiff(this.yaw, this.targetYaw) * Math.min(1, dt * 10); this.model.rotation.y = this.yaw;
      const sc = this.baseScale * this.scaleMul, cur = this.model.scale.x, ns = cur + (sc - cur) * Math.min(1, dt * 3);
      this.model.scale.setScalar(ns); this.model.position.y = this.hover;
      if (this.nameTag) this.nameTag.position.y = this.height * ns + 0.4 + this.hover;
      // base loop by speed
      const sp = speed || 0, map = this.map;
      // HumanRig picks its own clip before calling here and passes speed 0 on purpose.
      if (this._human || this._poseAction) { /* clip already chosen, or a scrubbed pose owns the mixer */ }
      else if (this.defeated || this.kneel) { /* hold */ }
      else if (sp > 4.2 && this.clips[map.run]) this.play(map.run, 0.2);
      else if (sp > 0.2) this.play(map.walk, 0.2);
      else this.play(this.combatIdle && this.clips[map.combat] ? map.combat : map.idle, 0.3);
      if (this.base) this.base.timeScale = sp > 0.2 ? Math.max(0.6, Math.min(1.8, sp / (sp > 4.2 ? 6 : 3))) : 1;
      if (this.one && (this.oneT -= dt) <= 0) { this.one.fadeOut(0.15); this.one = null; }
      // A skinned HumanRig plays real clips. Resetting every bone to its rest quaternion
      // and then running the mixer made the clip fight the reset, so walk/run never showed.
      // Boss rigs (no _human flag) keep the old behaviour: overlays must not accumulate.
      if (!this._human) for (const k in this.bones) this.bones[k].quaternion.copy(this.rest[k]);
      this.mixer.update(dt);
      // procedural overlays (only for actions without a clip in this GLB)
      const T = this.timers, has = n => !!(this.map[n] && this.clips[this.map[n]]);
      if (!has('windup') && T.windup > 0) { const w = 1; this.rot('Shoulder_R', -2.2, 0, -0.3, w); this.rot('Spine', 0.15, 0.3, 0, w); }
      if (!has('attack')) { const w = this.k('attack') + this.k('punch'); this.rot('Shoulder_R', -1.6, 0, 0.2, w); this.rot('Elbow_R', -0.3, 0, 0, w); this.rot('Spine', 0.25, -0.4, 0, w); }
      if (!has('combo') && T.combo > 0) { const s = Math.sin(this.t * 22); this.rot('Shoulder_R', -1.4 + s * 0.4, 0, 0, 1); this.rot('Shoulder_L', -1.4 - s * 0.4, 0, 0, 1); }
      if (!has('laser')) { const w = this.k('laser') + (T.beam > 0 ? 1 : 0); this.rot('Shoulder_R', -1.5, 0, 0, Math.min(1, w)); this.rot('Shoulder_L', -1.5, 0, 0, Math.min(1, w)); this.rot('Elbow_R', 0, 0, 0, 0); }
      if (!has('stompUp') && T.stompUp > 0) { this.rot('Shoulder_R', -2.7, 0, 0.4, 1); this.rot('Shoulder_L', -2.7, 0, -0.4, 1); this.rot('Spine', -0.2, 0, 0, 1); }
      if (!has('stomp')) { const w = this.k('stomp'); this.rot('Spine', 0.4, 0, 0, w); this.rot('Shoulder_R', -0.8, 0, 0, w); this.rot('Shoulder_L', -0.8, 0, 0, w); this.rot('Hip_R', -0.5, 0, 0, w); }
      if (!has('roar')) { const w = this.k('roar'); this.rot('Chest', -0.35, 0, 0, w); this.rot('Head', -0.4, 0, 0, w); this.rot('Shoulder_L', 0, 0, 1.0, w); this.rot('Shoulder_R', 0, 0, -1.0, w); }
      if (!has('cast')) { const w = this.k('cast'); this.rot('Shoulder_R', -1.9, 0, 0, w); this.rot('Shoulder_L', -1.2, 0, 0, w); }
      if (!has('hit')) { const w = this.k('hit'); this.rot('Spine', -0.25, 0, 0, w); this.rot('Head', -0.2, 0, 0, w); }
      if (!has('stagger')) { const w = this.k('stagger'); this.rot('Spine', -0.4, Math.sin(this.t * 14) * 0.2, 0, w); this.rot('Shoulder_L', 0, 0, 0.9, w); this.rot('Shoulder_R', 0, 0, -0.9, w); }
      if (!has('victory') && T.victory > 0) { this.rot('Shoulder_R', -2.8, 0, 0, 1); this.rot('Chest', -0.2, 0, 0, 1); }
      if (!has('transform') && T.transform > 0) { const s = Math.sin(this.t * 30) * 0.08; this.rot('Chest', -0.5 + s, 0, 0, 1); this.rot('Shoulder_L', 0, 0, 1.3, 1); this.rot('Shoulder_R', 0, 0, -1.3, 1); this.rot('Head', -0.5, 0, 0, 1); }
      if (this.kneel) { this.rot('Spine', 0.5, 0, 0, 1); this.rot('Hip_L', -1.3, 0, 0, 1); this.rot('Hip_R', -0.4, 0, 0, 1); this.rot('Knee_L', 1.6, 0, 0, 1); this.rot('Knee_R', 1.9, 0, 0, 1); this.model.position.y -= 0.45 * ns; }
      if (this.defeated) { const k = Math.min(1, (this.defT = (this.defT || 0) + dt) * 1.4); this.model.rotation.x = -k * 1.45; this.model.position.y -= 0; }
      if (this.extra) this.extra(this, dt);
      const fl = this.timers.flash > 0;
      if (fl !== this._fl) { this._fl = fl; for (const m of this.mats) if (m.emissive) { if (fl) m.emissive.set('#b01010'); else m.emissive.copy(m.userData.baseEmissive || new THREE.Color(0)); } }
    }
    dispose() {
      this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.inner);
      this.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });   // [B] template geometry has a no-op dispose (shared by every clone)
      for (const m of this.mats) m.dispose(); // textures are cached & shared
      if (this.nameTag && G.disposeNameTag) G.disposeNameTag(this.nameTag);   // [B] its CanvasTexture + material leaked
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }
  G.GlbRig = GlbRig;
})();
