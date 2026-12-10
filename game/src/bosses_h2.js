// bosses_h2.js - AI-F (WEB-04-F), 26/11/2026. Real models for the mechanical / armoured bosses.
//   F1 Dat ULTRA-MAN     G.UltraManRig      <- maps/bosses/DatE.glb      clips Ultra_Axe / Iron_Pillars / Drone_Airstrike /
//                                                                            Helmet_Open / Helmet_Close / Ultra_Flight
//   F2 Mr. X T-A.L.O.S.  G.TalosRig         <- maps/bosses/Talos.glb     clips ArmorAssembly_12s / ArmorGuard / ArmSweep /
//                                                                            HeavyArmSmash / Stomp
//   F3 Camera Man        G.CameraManRig     <- maps/bosses/CameraMan.glb (no clips -> old-rig pose copied)
//   F4 TV Man            G.createTVManModel <- maps/bosses/TVMan.glb     (19 bones, no clips -> old-rig pose copied)
//   F5 Iron Man scrap    G.createScrapGiant = IronMan_Mark85 core + scrap GLBs of maps/p4/truongsa/
// Only prototypes are patched (F1-F3), the documented model swap point of tvman.js is filled (F4) and the factory is
// wrapped (F5). The old rigs keep running: their bones are the pose source, so every skill / FX / position helper keeps
// working. ?oldboss keeps every old model.
'use strict';
(function () {
  const G = window.G || (window.G = {});
  const OFF = new URLSearchParams(location.search).has('oldboss');
  if (OFF) return;

  const DIR = 'maps/bosses/', SCRAP_DIR = 'maps/p4/truongsa/';
  const bufs = {}, loading = {}, scrapOk = {}, scrapLoading = {};
  const fetchBuf = (dir, f) => loading[dir + f] || (loading[dir + f] = fetch(dir + f).then(r => {
    if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer();
  }).then(b => { bufs[dir + f] = b; return b; }));
  const I4 = new THREE.Matrix4();
  const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
  const stats = { frames: 0, ms: 0, worst: 0 };
  const log = (w, e) => console.warn('[F]', w, e);

  // ================================================================================================== mount a GLB on a rig
  // Skinned meshes are bound with an identity bind matrix in "detached" mode, exactly like G.BossRig (bosses_c.js): they
  // are drawn with an identity model matrix, so the vertices follow the bone world matrices only (glb.js binds them under
  // a scale-100 armature). The skeleton is scaled to `height` and its feet put on y = 0 by the `holder` group.
  function mount(rig, file, o) {
    o = o || {};
    const parsed = G.instantiateGLB(bufs[DIR + file], 'bossF:' + file);   // [B] clone of the once-parsed template (was parseGLB + slice(0) per rig, 6-10 MB each); ?nomodelcache = old
    const scene = parsed.scene, pivot = new THREE.Group(), holder = new THREE.Group();
    pivot.rotation.y = o.face || 0; pivot.add(holder); holder.add(scene); rig.root.add(pivot);
    const m = { file, parsed, scene, pivot, holder, k: 1, height: o.height || 2, face: o.face || 0,
      bones: {}, mats: [], meshes: [], skins: [], clips: {}, size: new THREE.Vector3() };
    for (const c of parsed.animations || []) m.clips[c.name] = c;
    scene.traverse(n => {
      if (n.isBone) m.bones[n.name] = n;
      if (n.isMesh) {
        n.frustumCulled = false; n.castShadow = false;
        n.userData.fModel = true;                                   // hideOld() must never hide the new model
        if (o.hide && o.hide.test(n.name)) n.visible = false;
        for (const mt of [].concat(n.material)) {
          if (!mt || m.mats.indexOf(mt) >= 0) continue;
          if (mt.metalness != null) mt.metalness = Math.min(mt.metalness, 0.25);
          if (mt.roughness != null) mt.roughness = Math.max(mt.roughness, 0.55);
          // the voxel worlds are lit by hemisphere + sun only (no environment map), so very dark albedo reads as black:
          // a small self-lit term proportional to the base colour keeps the armour readable (G.GlbRig o.brighten)
          const br = o.brighten || 0;
          if (br && mt.emissive) {
            if (mt.map) { mt.emissiveMap = mt.map; mt.emissive = new THREE.Color(1, 1, 1).multiplyScalar(br); }
            else mt.emissive = (mt.color || new THREE.Color(0)).clone().multiplyScalar(br);
            if (mt.emissiveIntensity != null) mt.emissiveIntensity = 1;
          }
          mt.userData.baseEmissive = (mt.emissive || new THREE.Color(0)).clone();
          mt.userData.baseEI = mt.emissiveIntensity;
          m.mats.push(mt);
        }
        m.meshes.push(n);
        if (n.isSkinnedMesh) m.skins.push(n);
      }
    });
    // real skinned bounds in the bind pose (Box3.setFromObject reads the raw geometry, which is wrong for a skinned
    // mesh whose vertices sit at the skeleton's origin)
    scene.updateMatrixWorld(true);
    const box = skinnedBox(m, true);
    const size = V(), ctr = V();
    if (!box || box.isEmpty()) { box.setFromObject(scene); }
    box.getSize(size); box.getCenter(ctr);
    m.size.copy(size);
    let h = o.height || 2, k = h / Math.max(1e-3, size.y);
    // optional head anchor: T-A.L.O.S. has huge wings above the body, a bbox scale would shrink the mech itself
    const anchor = o.head && m.bones[o.head];
    if (anchor && o.headY) {
      holder.scale.setScalar(k); holder.updateMatrixWorld(true);
      const y0 = anchor.getWorldPosition(V()).y - rig.root.getWorldPosition(V()).y;
      if (y0 > 0.05) { k *= o.headY / y0; h = size.y * k; }
    }
    m.k = k; m.height = h; m.footY = box.min.y;
    holder.scale.setScalar(k);
    // the GLB rest pose is already centred on its own origin (feet at y = 0 for these models), so only the ground
    // offset is applied: shifting x/z would move the mech off the rig's own hips / feet bones
    holder.position.set(0, -box.min.y * k, 0);
    // detach the skinned meshes (identity bind matrix + identity model matrix)
    const sharedSk = [], sameSk = (a, b) => a.bones.length === b.bones.length && a.bones.every((x, i) => x === b.bones[i]) && a.boneInverses.every((x, i) => x.equals(b.boneInverses[i]));   // [C] one Skeleton per identical joint set (FPS pass)
    for (const s of m.skins) {
      s.removeFromParent(); rig.root.add(s);
      s.position.set(0, 0, 0); s.quaternion.identity(); s.scale.set(1, 1, 1);
      let sk = sharedSk.find(k => sameSk(k, s.skeleton)); if (!sk) { sk = s.skeleton; sharedSk.push(sk); }   // [C]
      s.bindMode = 'detached'; s.bind(sk, I4);   // [C] was s.bind(s.skeleton, I4)
      s.onBeforeRender = () => { s.matrixWorld.identity(); };
      s.userData.fModel = true;
    }
    if (parsed.animations && parsed.animations.length) m.mixer = new THREE.AnimationMixer(scene);
    rig.root.updateMatrixWorld(true);
    m.one = null; m.oneName = null; m.oneT = 0; m.flashOn = false;
    return m;
  }
  // [B] free what mount() made: geometry (template geometry has a no-op dispose, so only private geometry is really freed) and the
  // materials of this rig; textures belong to the model cache. (Scrap-giant mounts have no .meshes: nothing to do.)
  function disposeMount(m) {
    if (!m || !m.meshes) return;
    for (const me of m.meshes) if (me.geometry) me.geometry.dispose();
    for (const mt of m.mats || []) mt.dispose();
  }
  // world bounds of the visible skinned meshes with the current bone matrices (subsampled: fast enough at load time)
  function skinnedBox(m, visibleOnly) {
    const box = new THREE.Box3();
    const p = V(), o = V(), M = new THREE.Matrix4();
    for (const s of m.skins) {
      if (visibleOnly && !s.visible) continue;
      const g = s.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      if (!pos || !si || !sw) { box.expandByObject(s); continue; }
      const bones = s.skeleton.bones, inv = s.skeleton.boneInverses;
      const bm = [];
      for (let i = 0; i < bones.length; i++) { bones[i].updateWorldMatrix(true, false); bm.push(new THREE.Matrix4().multiplyMatrices(bones[i].matrixWorld, inv[i])); }
      const step = Math.max(1, Math.floor(pos.count / 2000));
      for (let i = 0; i < pos.count; i += step) {
        p.fromBufferAttribute(pos, i); o.set(0, 0, 0);
        for (let c = 0; c < 4; c++) {
          const w = sw.getComponent(i, c); if (!w) continue;
          o.add(p.clone().applyMatrix4(bm[si.getComponent(i, c)]).multiplyScalar(w));
        }
        box.expandByPoint(o);
      }
    }
    return box;
  }

  // ------------------------------------------------------------------------------------------------- pose retargeting
  // The old rig keeps animating itself. Each mapped pair copies the *change* of the old bone since its bind pose:
  //   dq        = qOldNow * qOldBind^-1                  (old-model frame, rig yaw factored out)
  //   qNewWorld = pivotWorld * C * dq * C^-1 * qNewBind  (C = constant facing rotation of the pivot)
  // The root bone also takes the vertical travel of the old root bone (crouch / bob / hop).
  class Poser {
    constructor(rig, m, pairs) {
      this.rig = rig; this.m = m; this.pairs = [];
      this.C = m.face ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), m.face) : new THREE.Quaternion();
      this.Ci = this.C.clone().invert();
      const oldModel = rig.model || rig.root;
      const Om = oldModel.getWorldQuaternion(Qn()).invert();
      const rootY = rig.root.getWorldPosition(V()).y;
      for (const [ob, name] of pairs) {
        const nb = name && m.bones[name];
        if (!ob || !nb) continue;
        this.pairs.push({
          ob, nb,
          qo: Om.clone().multiply(ob.getWorldQuaternion(Qn())),   // old bone quat, old-model frame
          qn: this.chainQuat(nb, Qn()),                           // glb bone quat, pivot frame (holder included)
          poY: ob.getWorldPosition(V()).y - rootY,                // old root bone height above the rig root
          np: nb.position.clone()                                 // glb root bone local position
        });
      }
      const depth = b => { let d = 0; for (let q = b.parent; q; q = q.parent) d++; return d; };
      this.pairs.sort((a, b) => depth(a.nb) - depth(b.nb));
      this.root = this.pairs.length ? this.pairs[0] : null;
    }
    // local quat chain of `bone` up to (excluding) the pivot: the rig yaw and the facing stay out of it
    chainQuat(bone, out) {
      out.identity();
      for (let o = bone; o && o !== this.m.pivot; o = o.parent) out.premultiply(o.quaternion);
      return out;
    }
    worldOf(bone, out, tmp) {
      out.copy(this.m.pivot.getWorldQuaternion(tmp));
      return out.multiply(this.chainQuat(bone, tmp));
    }
    apply() {
      // no per-frame allocation: all temporaries live on the instance
      this._Om = this._Om || Qn(); this._Pw = this._Pw || Qn();
      this._dq = this._dq || Qn(); this._tq = this._tq || Qn(); this._pq = this._pq || Qn(); this._tmp = this._tmp || Qn();
      this._qi = this._qi || Qn();
      const Om = (this.rig.model || this.rig.root).getWorldQuaternion(this._Om).invert();
      const Pw = this.m.pivot.getWorldQuaternion(this._Pw);
      const dq = this._dq, tq = this._tq, pq = this._pq, tmp = this._tmp, qi = this._qi;
      for (const p of this.pairs) {
        p.ob.getWorldQuaternion(dq); dq.premultiply(Om).multiply(qi.copy(p.qo).invert());
        dq.premultiply(this.C).multiply(this.Ci);
        this.worldOf(p.nb.parent, pq, tmp);
        tq.copy(Pw).multiply(dq).multiply(p.qn);
        p.nb.quaternion.copy(pq.invert().multiply(tq));
      }
      const r = this.root;
      if (r) {
        const rootY = this.rig.root.getWorldPosition(V()).y;
        const dy = (r.ob.getWorldPosition(V()).y - rootY) - r.poY;
        const ws = Math.abs(this.m.pivot.getWorldScale(V()).y) || 1;
        r.nb.position.set(r.np.x, r.np.y + dy / ws, r.np.z);
      }
    }
  }

  function byRe(m, re) { for (const k in m.bones) if (re.test(k)) return m.bones[k]; return null; }
  // the old rigs are not consistent about left/right (ultraman legL sits at -X, talos legL at +X), so pick the GLB bone
  // whose side matches the old bone's X
  function sideBone(m, a, b, oldBone) {
    const ba = m.bones[a], bb = m.bones[b];
    if (!ba) return bb; if (!bb) return ba;
    if (!oldBone) return ba;
    const ox = oldBone.getWorldPosition(V()).x;
    return Math.abs(ba.getWorldPosition(V()).x - ox) <= Math.abs(bb.getWorldPosition(V()).x - ox) ? ba : bb;
  }

  // one-shot skill clip: timer name -> clip, stretched to the timer length
  function clipTriggers(rig, m, table, dt) {
    const T = rig.timers, prev = m.prev || (m.prev = {});
    for (const k in table) {
      const on = (T[k] || 0) > 0;
      if (on && !prev[k] && m.clips[table[k]]) {
        if (m.one) m.one.fadeOut(0.08);
        const a = m.one = m.mixer.clipAction(m.clips[table[k]]);
        a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveWeight(1);
        a.setDuration(Math.max(0.2, T[k])); a.fadeIn(0.06).play();
        m.oneName = table[k]; m.oneT = Math.max(0.2, T[k]);
      }
      prev[k] = on;
    }
    if (m.one && (m.oneT -= dt) <= 0.02) { m.one.fadeOut(0.12); m.one = null; m.oneName = null; }
    if (m.mixer) m.mixer.update(dt);
  }
  // flash(): the old rig only recolours its own (now hidden) materials, so the GLB ones flash too
  function flashModel(rig, m, col, k) {
    const on = (rig.timers.flash || 0) > 0;
    if (on === m.flashOn) return;
    m.flashOn = on;
    for (const mt of m.mats) {
      if (!mt.emissive) continue;
      if (on) { mt.emissive.set(col || '#b01010'); if (mt.emissiveIntensity != null) mt.emissiveIntensity = k == null ? 0.8 : k; }
      else { mt.emissive.copy(mt.userData.baseEmissive || new THREE.Color(0)); if (mt.emissiveIntensity != null && mt.userData.baseEI != null) mt.emissiveIntensity = mt.userData.baseEI; }
    }
  }
  // height of the old rig's own body meshes, measured BEFORE anything is hidden. `skipGroups` are weapons / FX groups and
  // `fSkip` marks an embedded sub-rig (Mr. X inside Talos) so neither inflates the height.
  function bodyHeight(rig, tag, skipGroups) {
    const box = new THREE.Box3(), skip = skipGroups || [];
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(n => {
      if (!n.isMesh || !n.visible || !n.geometry) return;
      if (n.userData && n.userData.fModel) return;
      for (let o = n; o; o = o.parent) {
        if (tag && o === tag) return;
        if (skip.indexOf(o) >= 0) return;
        if (o.userData && o.userData.fSkip) return;
      }
      box.expandByObject(n);
    });
    if (!isFinite(box.max.y) || box.max.y < 0.2) return 0;
    return box.max.y - Math.min(0, box.min.y);
  }
  // hide the old rig's meshes; `keep` meshes stay, `keepGroups` stay whole (talos plates that fall off at the defeat)
  function hideOld(rig, keep, keepGroups) {
    const keepSet = new Set(), kept = [], hidden = [];
    const keepIn = o => { if (!o) return; if (o.isMesh) { keepSet.add(o); kept.push(o); } else o.traverse(n => { if (n.isMesh) { keepSet.add(n); kept.push(n); } }); };
    for (const o of keep) keepIn(o);
    const keepGrp = keepGroups || [];
    for (const g of keepGrp) g.userData.fKeep = true;
    rig.root.traverse(n => {
      if (!n.isMesh || keepSet.has(n) || n.userData.fModel) return;
      for (let o = n.parent; o; o = o.parent) if (o.userData && (o.userData.fKeep || o.userData.fModel)) return;
      n.visible = false; hidden.push(n);
    });
    return { keepSet, kept, hidden };
  }

  // ==================================================================================================== F1 - ULTRA-MAN
  // timer -> clip (ultraman.js DUR / trigger())
  const ULTRA_CLIPS = { ultraAxe: 'Ultra_Axe', ironPillars: 'Iron_Pillars', droneAirstrike: 'Drone_Airstrike',
    helmetOpen: 'Helmet_Open', helmetClose: 'Helmet_Close' };
  const ULTRA_HIDE = /^(Drone_|Drone_Laser|Ultra_Axe|Iron_Pillars|Jet_Trail)/;
  const ULTRA_FACE = 0;          // DatE.glb faces +Z (the face photo is on the +Z side of Head)

  function ultraPairs(rig, m) {
    const b = rig.bones, side = (a, c, old) => sideBone(m, a, c, old), out = [];
    const add = (old, nb) => { if (old && nb) out.push([old, nb.name]); };
    add(b.torso, m.bones.Torso); add(b.head, m.bones.Head);
    add(b.legL, side('HipL', 'HipR', b.legL)); add(b.legR, side('HipL', 'HipR', b.legR));
    add(b.kneeL, side('KneeL', 'KneeR', b.kneeL)); add(b.kneeR, side('KneeL', 'KneeR', b.kneeR));
    add(b.armL, side('ShoulderL', 'ShoulderR', b.armL)); add(b.armR, side('ShoulderL', 'ShoulderR', b.armR));
    add(b.forearmL, side('ElbowL', 'ElbowR', b.forearmL)); add(b.forearmR, side('ElbowL', 'ElbowR', b.forearmR));
    add(b.handL, side('WristL', 'WristR', b.handL)); add(b.handR, side('WristL', 'WristR', b.handR));
    return out;
  }
  function attachUltra(rig) {
    if (rig._fModel || !bufs[DIR + 'DatE.glb']) return false;
    try {
      const h = bodyHeight(rig, rig.nameTag, [rig.parts.axeBack, rig.parts.axeHeld].concat(rig.drones)) || 3.5;
      const m = mount(rig, 'DatE.glb', { height: h, hide: ULTRA_HIDE, face: ULTRA_FACE, brighten: 0.25 });
      // keep what the skills show: the four drones and both Ultra Axes; hide the rest of the old armour
      const keep = [];
      for (const d of rig.drones) keep.push(d);
      keep.push(rig.parts.axeHeld, rig.parts.axeBack);
      m.old = hideOld(rig, keep);
      m.poser = new Poser(rig, m, ultraPairs(rig, m));
      rig._fModel = m; rig._fType = 'ultra'; rig._fHeight = h;
      return true;
    } catch (e) { log('ultra model failed', e); return false; }
  }
  function driveUltra(rig, dt) {
    if (!rig._fModel && !attachUltra(rig)) return;
    const m = rig._fModel;
    m.pivot.rotation.y = rig.yaw + m.face;
    m.pivot.visible = rig.root.visible && rig.armorActive !== false;
    m.pivot.scale.setScalar(rig.model.scale.x / (rig.baseScale || 0.55));   // follows scaleMul / base scale
    clipTriggers(rig, m, ULTRA_CLIPS, dt);
    const fly = rig.flightMode || rig.timers.flightStart > 0 || rig.timers.flightBoost > 0;
    if (fly && m.clips.Ultra_Flight) {
      if (!m.flyA) { m.flyA = m.mixer.clipAction(m.clips.Ultra_Flight); m.flyA.reset().setLoop(THREE.LoopRepeat, Infinity).play(); }
      if (m.one) { m.one.stop(); m.one = null; m.oneName = null; m.oneT = 0; }
      m.mixer.update(dt);
    } else if (m.flyA) { m.flyA.stop(); m.flyA = null; }
    if (!m.one && !m.flyA) m.poser.apply();
    ultraAxeC(rig, m);   /* [C] */
    flashModel(rig, m, '#ff5a50', 0.9);
  }
  // [C] 26/11 user "sửa lại cái rìu của ultra man đạt": the Ultra Axe followed the hidden block rig's hand (it floated beside the
  // robot) and the GLB's own axe is authored on the back but skinned to the wrist. The block axe (ultraman.js _axe) is now cloned
  // onto the real model: held in WristR during ultraAxe / attack (the beam rifle is put away meanwhile), carried on the back (Torso)
  // otherwise. ?oldaxe = old behaviour.
  const OLD_AXE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('oldaxe');
  function ultraAxeC(rig, m) {
    if (OLD_AXE || !rig.parts || !rig.parts.axeHeld) return;
    if (!m.axeC) {
      const B = {}; (m.holder || m.pivot).traverse(o => { if (o.isBone) B[o.name] = o; });
      if (!B.WristR || !B.Torso || !B.ElbowR) { m.axeC = { off: true }; return; }
      m.pivot.updateMatrixWorld(true);
      const h = rig._fHeight || 3.5, k = 0.6 * h / 3.6, fq = m.pivot.getWorldQuaternion(new THREE.Quaternion());
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(fq), up = new THREE.Vector3(0, 1, 0);
      const clone = src => { const g = new THREE.Group(); for (const c of src.children) g.add(c.clone(true)); g.traverse(o => { o.visible = true; }); return g; };
      // held: haft straightened (+y), grip a third up the haft at the wrist, haft up and a little forward in the rest pose
      const wr = B.WristR, wp = wr.getWorldPosition(new THREE.Vector3()), fore = wp.clone().sub(B.ElbowR.getWorldPosition(new THREE.Vector3())).normalize();
      const inner = clone(rig.parts.axeHeld); inner.rotation.z = 0.3; inner.position.y = 1.0;
      const held = new THREE.Group(); held.add(inner);
      const hy = fwd.clone().multiplyScalar(0.3).add(up).normalize(), hx = new THREE.Vector3().crossVectors(hy, fwd).normalize(), hz = new THREE.Vector3().crossVectors(hx, hy);
      const qd = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(hx, hy, hz));
      held.quaternion.copy(wr.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(qd));
      held.scale.setScalar(k / (wr.getWorldScale(new THREE.Vector3()).x || 1));
      held.position.copy(wr.worldToLocal(wp.clone().addScaledVector(fore, 0.1 * h / 3.5)));
      wr.add(held);
      // back: the block back-mount shape, behind the torso, facing like the model
      const tb = B.Torso, tp = tb.getWorldPosition(new THREE.Vector3());
      const back = new THREE.Group(); const binner = clone(rig.parts.axeBack); back.add(binner);
      back.quaternion.copy(tb.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(fq));
      back.scale.setScalar(k / (tb.getWorldScale(new THREE.Vector3()).x || 1));
      back.position.copy(tb.worldToLocal(tp.clone().addScaledVector(fwd, -0.42 * h / 3.5).addScaledVector(up, 0.15 * h / 3.5)));
      tb.add(back);
      const rifle = (m.skins || []).filter(s => { const si = s.geometry.attributes.skinIndex; return si && s.skeleton.bones[si.getX(0)] && s.skeleton.bones[si.getX(0)].name === 'Rifle'; });
      m.axeC = { held, back, rifle };
    }
    if (m.axeC.off) return;
    const T = rig.timers, on = (T.ultraAxe || 0) > 0 || (T.attack || 0) > 0;
    rig.parts.axeHeld.visible = false; rig.parts.axeBack.visible = false;
    m.axeC.held.visible = on; m.axeC.back.visible = !on;
    for (const r of m.axeC.rifle) r.visible = !on;
  }

  // ===================================================================================================== F2 - TALOS
  // timer -> clip (talos.js trigger() calls)
  const TALOS_CLIPS = { smash: 'HeavyArmSmash', sweep: 'ArmSweep', guard: 'ArmorGuard', stomp: 'Stomp', burst: 'HeavyArmSmash', push: 'ArmSweep', charge: 'Stomp', deploy: 'ArmorGuard' };   // [C] burst/push/charge/deploy added
  const TALOS_FACE = 0;           // TLOS_60k faces +Z (breastplate z > 0, wings z < 0), same as the game rig
  function talosPairs(rig, m) {
    const b = rig.bones;
    return [['hips', 'Pelvis'], ['torso', 'Torso'], ['head', 'Cowl'],
      ['shL', 'UpperArmL'], ['elbL', 'ForearmL'], ['handL', 'FistL'],
      ['shR', 'UpperArmR'], ['elbR', 'ForearmR'], ['wristR', 'FistR'],
      ['legL', 'ThighL'], ['kneeL', 'ShinL'], ['footL', 'BootL'],
      ['legR', 'ThighR'], ['kneeR', 'ShinR'], ['footR', 'BootR']]
      .map(([a, c]) => [b[a], c]).filter(x => x[0]);
  }
  function attachTalos(rig) {
    if (TM_ON && !tmFailed) return attachTalosMonster(rig);   /* [C] 26/11 user pick: Tillagemon.glb (F2b), ?oldtalos keeps Talos.glb */
    if (rig._fModel || !bufs[DIR + 'Talos.glb']) return false;
    try {
      if (rig.mrx && rig.mrx.root) rig.mrx.root.userData.fSkip = true;   // the hidden pilot must not define the height
      rig.parts.mount && rig.parts.mount.traverse && rig.parts.mount.traverse(n => { n.userData.fSkip = true; });
      const h = bodyHeight(rig, rig.nameTag) || 7.2;
      // the wings reach 12.5 m above the feet while the cowl is at ~6.35: anchor the scale on the head so the mech keeps
      // its in-game height instead of being squashed by the wing span
      const m = mount(rig, 'Talos.glb', { height: h, face: TALOS_FACE, head: 'Cowl', headY: 6.35, brighten: 0.45 });
      // keep what the skills draw: glowing core, missile pod muzzle, energy barrier, thrusters, visor, implants
      const keep = [];
      for (const k of ['coreBall', 'podMuzzle', 'shield', 'column', 'visor', 'implants']) if (rig.parts[k]) keep.push(rig.parts[k]);
      for (const p of rig.parts.thrusters || []) keep.push(p);
      if (rig.parts.mount) keep.push(rig.parts.mount);   // [C] Mr. X (phase 1) rides on the mount: hideOld() hid his meshes for good, so he never showed before / during the transformation
      m.old = hideOld(rig, keep, rig.pieces);
      for (const p of rig.pieces) p.visible = false;      // shown again only when a plate falls off (defeat)
      // the constructor calls setAssembly() *after* _build(), which would re-show every old plate: wrap the instance so
      // the hidden plates stay hidden between frames (the real mech draws them from the GLB)
      const sa0 = rig.setAssembly;
      rig.setAssembly = function (t) {
        if (sa0) sa0.call(this, t);
        const mm = this._fModel;
        if (mm) for (const p of this.pieces) if (!(p.userData.piece && p.userData.piece.gone)) p.visible = false;
      };
      m.poser = new Poser(rig, m, talosPairs(rig, m));
      // the mech carries its own pilot head: hide Mr. X inside while the new model is shown
      if (rig.mrx && rig.mrx.root) { rig.mrx.root.visible = false; m.mrxHidden = true; }
      rig._fModel = m; rig._fType = 'talos'; rig._fHeight = h;
      return true;
    } catch (e) { log('talos model failed', e); return false; }
  }
  // [C] 26/11 "talos vẫn đúng dáng này": the GLB's own rest pose IS the source model's flying pose (wings spread 12.5 m up and out,
  // right leg kicked back, upper body leaning forward; same as DonLon_AssetStaging/.../TLOS_TyrantX_assembled_lit.png), so the
  // mech never looked like it stood. Every part is rigidly bound to one bone of a flat rig (all children of Frame), so a fixed
  // offset per part re-poses it: wings folded back and in (x0.72), right shin swung under the knee, upper body tilted back.
  // [bones, pivot (x,y,z) and rotation (x,y,z rad) in the mesh's bind space (y up, metres before the holder scale), scale]
  const TALOS_STAND = [   // [C]
    [['ShinR', 'BootR'], [-1.4, 2.05, -0.4], [-0.75, 0, 0], 1, [0, 0.16, 0]],   // [C] right shin swung forward under the knee, sole back on y = 0 (it was kicked back with the foot 0.48 m up: "đứng bằng 1 chân")
    [['WingL'], [1.1, 5.0, -1.0], [0, 0.5, 0.35], 0.72],
    [['WingR'], [-1.1, 5.0, -1.0], [0, -0.5, -0.35], 0.72],
    [['Torso', 'Breastplate', 'Cowl', 'PauldronL', 'PauldronR', 'UpperArmL', 'UpperArmR', 'ForearmL', 'ForearmR', 'FistL', 'FistR', 'Reactor', 'WingL', 'WingR', 'Pilot'], [0, 3.4, 0], [-0.26, 0, 0], 1]
  ];
  // [C] applied after the clip / rest pose every frame, in the Frame bone's REST space (Frame itself is animated by every clip,
  // so the offsets follow its twists); the bones are put back to their pre-offset values first so nothing accumulates
  function talosStand(m, on) {   // [C]
    if (m._stPre) { for (const [b, p, q, s] of m._stPre) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s); } m._stPre = null; }
    if (!on) return;
    if (!m._stW) {   // one matrix per part group: W = F0^-1 * T(p) R S T(-p) * F0, F0 = Frame's rest matrix (it is -90 deg about X)
      const F = m.bones.Frame; if (!F) { m._stW = []; return; }
      F.updateMatrix(); const F0 = F.matrix.clone(), F0i = F0.clone().invert(), M4 = () => new THREE.Matrix4();
      m._stW = TALOS_STAND.map(([names, p, r, s, t]) => {
        t = t || [0, 0, 0];   // [C] optional extra translation
        const X = M4().makeTranslation(p[0] + t[0], p[1] + t[1], p[2] + t[2]).multiply(M4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2]))).multiply(M4().makeScale(s, s, s)).multiply(M4().makeTranslation(-p[0], -p[1], -p[2]));
        return [names.map(n => m.bones[n]).filter(Boolean), F0i.clone().multiply(X).multiply(F0)];
      });
      m._stL = new THREE.Matrix4();
    }
    const L = m._stL, seen = new Set(); m._stPre = [];
    for (const [bs] of m._stW) for (const b of bs) if (!seen.has(b)) { seen.add(b); m._stPre.push([b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]); }
    for (const [bs, W] of m._stW) for (const b of bs) { b.updateMatrix(); L.multiplyMatrices(W, b.matrix); L.decompose(b.position, b.quaternion, b.scale); }
  }
  function driveTalos(rig, dt) {
    if (!rig._fModel && !attachTalos(rig)) return;
    const m = rig._fModel;
    if (m.br) return driveTalosMonster(rig, m, dt);   /* [C] Tillagemon.glb path (F2b) */
    talosStand(m, false);   // [C] undo last frame's stand offsets before the clips / rest lerp run
    m.pivot.rotation.y = rig.yaw + m.face;
    // [C] defeat (TalosRig.disassemble, talos.js:355): the plates fly off the real mech, and when the frame drops its legs (t = 4.8 s,
    // _dis.legs) the mech disappears and Mr. X (phase 2) falls out and kneels, as in the original scene. assemble() clears `defeated`.
    const out = !!(rig.defeated && rig._dis && rig._dis.legs);   // [C]
    // [C] 26/11 "lỗi cảnh mr x 1 hóa thành nó": the encounter builds the rig with assembled:false (setAssembly(0)), but the finished
    // mech was drawn and Mr. X hidden during the whole pre-transform dialogue, then nothing but a few specks showed for the first
    // seconds of the build. Now: before assemble() only Mr. X (phase 1) stands there; during the build he stays visible (the
    // column lifts him into the frame) until the chest locks and powers up (t = 8.9 s, talos.js 'power'), then the mech hides him.
    const pre = rig.asmT == null && rig._asmView === 0, building = rig.asmT != null && rig.asmT < 8.9;   // [C]
    const mechOff = out || pre;   // [C]
    m.pivot.visible = rig.root.visible && !mechOff;   // [C]
    for (const s of m.skins) s.visible = !mechOff;     // [C] the skinned meshes hang on rig.root, not under the pivot
    if (m.mrxHidden && rig.mrx && rig.mrx.root) rig.mrx.root.visible = out || pre || building;   // [C]
    for (const p of rig.pieces) p.visible = !!(p.userData.piece && p.userData.piece.gone);
    // the 12 s armour build-up owns the skeleton while it runs (same length as TALOS_ASM_END)
    if (rig.asmT != null && m.clips.ArmorAssembly_12s) {
      if (m.one) { m.one.fadeOut(0.1); m.one = null; m.oneName = null; }
      const a = m.asmA || (m.asmA = m.mixer.clipAction(m.clips.ArmorAssembly_12s));
      m.asmA = a; a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveWeight(1); a.play();
      a.time = Math.min(11.98, Math.max(0, rig.asmT)); m.mixer.update(0);
      if (rig.asmT >= 11.99) { a.fadeOut(0.15); m.asmA = null; }
    } else {
      if (m.asmA) { m.asmA.fadeOut(0.15); m.asmA = null; }
      clipTriggers(rig, m, TALOS_CLIPS, dt);
      // [C] no pose copying from the old block rig: its crouches / leans mapped onto the TLOS skeleton bent the mech double (user
      // 26/11 "talos không đứng thẳng"). Between its own clips the mech eases back to the GLB's standing bind pose.
      if (!m.one) {
        if (!m.restC) { m.restC = []; for (const k in m.bones) { const b = m.bones[k]; m.restC.push([b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]); } }   // [C]
        const r = Math.min(1, dt * 8); for (const [b, p, q, sc] of m.restC) { b.position.lerp(p, r); b.quaternion.slerp(q, r); b.scale.lerp(sc, r); }   // [C]
      }
    }
    talosStand(m, !mechOff);   // [C] standing re-pose on top of whatever the clip / rest gave this frame
    flashModel(rig, m, '#ff4030', 0.6);
  }

  // [C] ====================================================================== F2b - T-A.L.O.S. = "Tillagemon Boss Skeleton" (Vasian-Digital3D, CC-BY 4.0)
  // [C] 26/11 user pick: maps/bosses/Tillagemon.glb, a crawling fleshy horror (hood, nailed wooden wings, chains, pitchfork), Biped rig
  // [C] with 21 OWN clips (kept in its original crawling pose, user 26/11). It is a G.BossRig (bosses_c.js, own: true). The clips share
  // [C] one Sketchfab timeline, so each is shifted to start at 0 (tmClips). The old block TalosRig keeps running hidden (AI timers,
  // [C] defeat timeline, Mr. X on the mount, FX anchors); the monster plays one clip per talos.js skill timer (TM_MOVES). The Mr. X ->
  // [C] boss transformation is the flesh scene of talos.js (TalosEncounter.introFlesh). ?oldtalos keeps Talos.glb (F2 above).
  const TM_ON = !new URLSearchParams(location.search).has('oldtalos');   /* [C] */
  let tmFailed = false;   /* [C] the GLB did not load: fall back to Talos.glb */
  const bip = s => new RegExp('^Bip001[-_]' + s + '_\\d+$');   /* [C] glTF node names carry a numeric suffix (Bip001-Pelvis_03) */
  const TM_CFG = { own: true, fallOnDeath: false, file: 'Tillagemon.glb', head: bip('Head'), feet: [bip('L[-_]Foot'), bip('R[-_]Foot')], footH: 0.05, clamp: [],   /* [C] */
    act: { idle: 'Battle_Stand', walk: 'Battle_Walk', run: 'Battle_Run', death: 'Damage_Die', hit: null, stagger: null, kneel: null } };   /* [C] */
  const TM_H = 4.8, TM_FACE = 0, TM_FADE = 0.2;   /* [C] visible height incl. wings (m); the model faces +Z; crossfade (s) */
  if (TM_ON && G.BossC && G.BossC.register) G.BossC.register('TalosMonster', TM_CFG).then(() => { if (!G.BossC.ready('TalosMonster')) tmFailed = true; });   /* [C] */
  else tmFailed = true;   /* [C] */
  // [C] talos.js timer (rising edge) -> clips. len: play length s (0 = natural speed, 'T' = the timer length); at: delay s; hold: s before
  // [C] idle / walk come back ('T' = timer length, default = the play length); loop; low = only when no other clip plays;
  // [C] splash: s after the start, slime + dust where the pitchfork hits the floor (TalosEncounter.onRig 'slime')
  const TM_MOVES = {   /* [C] strike frames measured on the clips (lowest pitchfork / hand point) */
    smashUp: [{ c: 'Attack_Base_01', splash: 1.25 }],   /* [C] overhead pitchfork slam at 1.25 s = prep 1.05 + hit 0.17 */
    sweepPrep: [{ c: 'Attack_Base_05', at: 0.17, splash: 0.65 }],   /* [C] sideways pitchfork sweep, hand on the floor ~0.8 s in = exec + 0.12 */
    stompPrep: [{ c: 'Attack_Base_03', len: 1.45, splash: 0.9 }],   /* [C] hand + fork slam (1.04 s, sped up to land at prep 0.8 + 0.1) */
    pushPrep: [{ c: 'Attack_Base_08_Ready', len: 'T' }], push: [{ c: 'Attack_Base_08_Attack01' }, { c: 'Attack_Base_08_End', at: 0.6 }],   /* [C] */
    guard: [{ c: 'Attack_Base_06', len: 'T' }],   /* [C] hunched, fork planted */
    burstPrep: [{ c: 'Attack_Base_10_Start' }, { c: 'Attack_Base_10_Loop', at: 0.3, hold: 'T', loop: true }], burst: [{ c: 'Attack_Base_10_End', splash: 0.2 }],   /* [C] */
    chargePrep: [{ c: 'Attack_Base_08_Ready', hold: 'T' }], charge: [{ c: 'Battle_Run', len: 0.62, hold: 'T', loop: true }],   /* [C] */
    deploy: [{ c: 'Attack_Base_04', len: 'T' }],   /* [C] long cast while the missiles fly */
    stagger: [{ c: 'Damage_Weak_01' }], hit: [{ c: 'Damage_Weak_01', low: true }],   /* [C] */
    interrupted: [{ c: 'Abnormal_Stun', hold: 'T', loop: true }],   /* [C] jammer stun */
    roar: [{ c: 'Attack_Base_10_Start' }, { c: 'Attack_Base_10_Loop', at: 0.3, hold: 1.0, loop: true }, { c: 'Attack_Base_10_End', at: 1.3, splash: 0.2 }]   /* [C] rises out of the flesh mass (talos.js reveal) */
  };
  function tmClips(br) {   /* [C] shared Sketchfab timeline -> every clip starts at 0; short names without the TillagemonBoss01_ prefix */
    for (const n of Object.keys(br.clips)) {
      const c = br.clips[n]; let mn = Infinity;
      for (const t of c.tracks) if (t.times.length) mn = Math.min(mn, t.times[0]);
      if (mn > 0 && isFinite(mn)) for (const t of c.tracks) for (let i = 0; i < t.times.length; i++) t.times[i] -= mn;
      c.resetDuration(); br.clips[n.replace(/^TillagemonBoss0?1?_/, '')] = c;
    }
  }
  function attachTalosMonster(rig) {   /* [C] */
    if (rig._fModel || !(G.BossC && G.BossC.ready('TalosMonster'))) return false;
    try {
      const keep = [];
      for (const k of ['shield', 'mount']) if (rig.parts[k]) keep.push(rig.parts[k]);   // energy barrier (Armor Guard) + Mr. X on his mount
      const old = hideOld(rig, keep);
      const br = new G.BossRig('TalosMonster', TM_CFG, { name: rig.name, height: TM_H });
      tmClips(br); br.mixer.stopAllAction(); br.base = null; br.one = null; br.play(br.act.idle, 0); br.update(0.05, 0);
      br.setNameVisible(false); br.root.traverse(n => { n.userData.fModel = true; });
      // wet flesh: lower roughness, a faint dark-red self-light through the texture (original maps kept)
      for (const mt of br.mats) { if (mt.roughness != null) mt.roughness = 0.4; if (mt.metalness != null) mt.metalness = 0.12; if (mt.map && mt.emissive) { mt.emissiveMap = mt.map; mt.emissive = new THREE.Color(0.13, 0.016, 0.014); } mt.needsUpdate = true; mt.userData.baseEmissive = mt.emissive ? mt.emissive.clone() : new THREE.Color(0); }
      rig.root.add(br.root);
      if (G.bossesH1 && G.bossesH1.fit) G.bossesH1.fit(br, TM_H, 0);   // visible mesh (wings included) = TM_H, lowest vertex on the floor
      const light = { intensity: 0, position: new THREE.Vector3() };   /* [C] 26/11 the dim red glow light is dropped (light budget, see lightpool_c.js); the key + rim lights stay */
      // [C] art pass: warm key light above-front + cold rim behind follow the boss so its silhouette reads in the hall; glowing eyes
      const key = new THREE.SpotLight(0xffe0c4, 220, 22, 0.62, 0.65, 2); key.position.set(0, 7.5, 6.5); key.target.position.set(0, 1.4, 0.6); br.root.add(key); br.root.add(key.target);   /* [C] */
      const rimL = new THREE.PointLight(0x9ab8ff, 45, 14, 2); rimL.position.set(0, 4.6, -4.2); br.root.add(rimL);   /* [C] */
      const eyeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.3, 'rgba(255,90,40,0.8)'); gr.addColorStop(1, 'rgba(255,30,10,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();   /* [C] */
      const eyes = [0, 1, 2].map(i => { const sm = new THREE.SpriteMaterial({ map: eyeTex, color: i === 2 ? '#ff5a2a' : '#ffb070', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true }); const sp = new THREE.Sprite(sm); sp.scale.setScalar(i === 2 ? 0.55 : 0.22); br.root.add(sp); return sp; });   /* [C] two eyes + a dim mouth glow */
      const B = re => Object.values(br.bones).find(b => re.test(b.name)) || null;
      const anchor = { core: B(bip('Spine2')), fist: B(bip('R[-_]Hand')), head: br.headB, muzzle: br.headB, feet: br.feetB, fork: B(bip('Prop1')) };
      const m = { br, file: 'Tillagemon.glb', pivot: br.root, skins: br.skins, mats: [...br.mats], clips: {}, mixer: null, one: null, k: br.scaleMul, height: TM_H, face: TM_FACE,
        fitS: br.scaleMul, anchor, light, key, rimL, eyes, eyeTex, prev: {}, pend: [], old, shown: false, dead: false };   /* [C] key / rim / eyes: art pass */
      // FX anchors of talos.js follow the monster while it is shown (old block bones otherwise)
      const P = Object.getPrototypeOf(rig), live = b => rig._fModel === m && m.shown && b, wp = b => b.getWorldPosition(new THREE.Vector3());
      rig.footPos = function (side) { const b = anchor.feet[side === 'L' ? 0 : 1]; return live(b) ? wp(b) : P.footPos.call(this, side); };
      rig.fistPos = function () { return live(anchor.fist) ? wp(anchor.fist) : P.fistPos.call(this); };
      rig.corePos = function () { return live(anchor.core) ? wp(anchor.core) : P.corePos.call(this); };
      rig.muzzlePos = function () { return live(anchor.muzzle) ? wp(anchor.muzzle) : P.muzzlePos.call(this); };
      rig.headPos = function () { return live(anchor.head) ? wp(anchor.head).add(new THREE.Vector3(0, 0.3, 0)) : P.headPos.call(this); };
      rig.forkPos = function () { const b = anchor.fork; if (!live(b)) return null; const p = wp(b); p.y = this.root.position.y; return p; };   // floor point under the pitchfork
      if (rig.mrx && rig.mrx.root) rig.mrx.root.visible = false;
      rig._fModel = m; rig._fType = 'talosMonster'; rig._fHeight = TM_H;
      return true;
    } catch (e) { log('talos monster failed, Talos.glb used', e); tmFailed = true; return false; }
  }
  function tmPlay(m, e, T) {   /* [C] one clip on the BossRig "one" slot (crossfade TM_FADE); BossRig.update fades it out when oneT runs out */
    const br = m.br, a = br.action(e.c); if (!a || (e.low && br.one)) return;
    if (br.one && br.one !== a) br.one.fadeOut(TM_FADE);
    const len = e.len === 'T' ? Math.max(0.2, T || 0) : e.len || 0;
    a.reset(); a.setLoop(e.loop ? THREE.LoopRepeat : THREE.LoopOnce, e.loop ? Infinity : 1); a.clampWhenFinished = true; a.setEffectiveWeight(1);
    a.timeScale = len ? a.getClip().duration / len : 1;
    a.fadeIn(TM_FADE).play();
    br.one = a; br.oneT = e.hold === 'T' ? Math.max(0.2, T || 0) : e.hold || len || a.getClip().duration;
    if (e.splash != null) m.pend.push({ t: e.splash * (len ? len / a.getClip().duration : 1), splash: true });
  }
  const _eH = new THREE.Vector3(), _eF = new THREE.Vector3(), _eR = new THREE.Vector3(), _eP = new THREE.Vector3();   /* [C] */
  function tmEyes(m, rig, fade) {   /* [C] eye / mouth glow placed in front of the head bone, along the facing (independent of the Biped bone axes) */
    const h = m.anchor.head; if (!h) return; h.getWorldPosition(_eH); _eF.set(Math.sin(rig.yaw), 0, Math.cos(rig.yaw)); _eR.set(_eF.z, 0, -_eF.x);
    const S = m.fitS / 0.503, fl = 0.85 + 0.15 * Math.sin(m.br.t * 9) * Math.sin(m.br.t * 3.7);
    m.eyes.forEach((sp, i) => { _eP.copy(_eH).addScaledVector(_eF, TM_EYE[0] * S).addScaledVector(_eR, (i === 2 ? 0 : i ? 1 : -1) * TM_EYE[1] * S); _eP.y += (i === 2 ? TM_EYE[3] : TM_EYE[2]) * S; sp.position.copy(m.br.root.worldToLocal(_eP)); sp.material.opacity = fade * fl * (i === 2 ? 0.5 : 1); sp.visible = fade > 0.02; });
  }
  const TM_EYE = [0.42, 0.11, 0.06, -0.22];   /* [C] forward, half eye spacing, eye height, mouth height (m at the 4.8 m size) */
  function driveTalosMonster(rig, m, dt) {   /* [C] */
    const br = m.br, T = rig.timers, at = rig.asmT;
    const out = !!(rig.defeated && rig._dis && rig._dis.legs);                  // defeat: Damage_Die, then at t = 4.8 s it dissolves and Mr. X falls out
    const pre = at == null && rig._asmView === 0;                                // encounter start: only Mr. X (phase 1)
    const mrxOn = out || pre || at != null;
    if (rig.mrx && rig.mrx.root) rig.mrx.root.visible = mrxOn;
    let fade = 1;
    if (out) { m.outT = (m.outT || 0) + dt; fade = Math.max(0, 1 - m.outT / 0.6); } else m.outT = 0;
    m.shown = rig.root.visible && !pre && at == null && fade > 0;
    br.root.visible = m.shown;
    // skill timers -> clips (rising edges)
    const busy = at != null || rig.defeated;
    m.hitCd = Math.max(0, (m.hitCd || 0) - dt);
    for (const key in TM_MOVES) {
      const on = (T[key] || 0) > 0;
      if (on && !m.prev[key] && key === 'hit' && ((rig.speed || 0) > 0.3 || m.hitCd > 0)) { m.prev[key] = on; continue; }   // flinch only standing, at most every 2.5 s
      if (on && !m.prev[key] && key === 'hit') m.hitCd = 2.5;
      if (on && !m.prev[key] && !busy) {
        if (key === 'interrupted' || key === 'stagger') m.pend.length = 0;
        for (const e of TM_MOVES[key]) if (e.at) m.pend.push({ t: e.at, e, T: T[key] }); else tmPlay(m, e, T[key]);
      }
      m.prev[key] = on;
    }
    if (busy) m.pend.length = 0;
    for (let i = m.pend.length - 1; i >= 0; i--) {
      const p = m.pend[i]; if ((p.t -= dt) > 0) continue;
      m.pend.splice(i, 1);
      if (p.splash) { const q = rig.forkPos && rig.forkPos(); if (q) rig.emit('slime', q); } else tmPlay(m, p.e, p.T);
    }
    // defeat: Damage_Die held to the end (own clip, crossfaded; BossRig's own death path is not used); revived by assemble()
    if (rig.defeated && !m.dead) { m.dead = true; tmPlay(m, { c: 'Damage_Die', hold: 1e9 }); }
    else if (!rig.defeated && m.dead) { m.dead = false; if (br.one) br.one.fadeOut(TM_FADE); br.one = null; }
    // the one-shot clip replaces idle / walk (BossRig blends both at full weight otherwise: half an attack)
    const ow = br.one ? br.one.getEffectiveWeight() : 0;
    for (const n of [br.act.idle, br.act.walk, br.act.run]) { const a = br.action(n); if (a) a.weight = Math.max(0, 1 - ow); }
    br.defeated = false; br.kneel = false; br.hover = rig.hover || 0;
    br.face(rig.yaw + TM_FACE, true);
    br.timers.flash = Math.max(br.timers.flash || 0, T.flash || 0);
    br.scaleMul = br._ns = m.fitS * Math.max(0.02, fade);
    br.update(dt, at != null ? 0 : (rig.speed || 0));
    m.light.intensity = 9 * fade * (1 + 0.25 * Math.sin(br.t * 2.1));
    m.key.intensity = 220 * fade; m.rimL.intensity = 45 * fade;   /* [C] */
    tmEyes(m, rig, fade);   /* [C] */
  }
  // [C] ====================================================================== end F2b

  // ================================================================================================= F3 - CAMERA MAN
  const CAM_RE = {
    hips: /Bip01_Pelvis/, torso: /Bip01_Spine1_/, head: /Bip01_Head1/,
    shL: /Bip01_L_UpperArm/, elbL: /Bip01_L_Forearm/, handL: /Bip01_L_Hand/,
    shR: /Bip01_R_UpperArm/, elbR: /Bip01_R_Forearm/, handR: /Bip01_R_Hand/,
    legL: /Bip01_L_Thigh/, kneeL: /Bip01_L_Calf/, footL: /Bip01_L_Foot/,
    legR: /Bip01_R_Thigh/, kneeR: /Bip01_R_Calf/, footR: /Bip01_R_Foot/
  };
  const CAM_FACE = 0;            // CameraMan_60k faces +Z (the Lens bone sits at z = +15.7 in front of Head1)
  function camPairs(rig, m) {
    const out = [];
    for (const k in CAM_RE) {
      const b = rig.bones[k]; if (!b) continue;
      const nb = byRe(m, CAM_RE[k]); if (nb) out.push([b, nb.name]);
    }
    return out;
  }
  function attachCam(rig) {
    if (rig._fModel || !bufs[DIR + 'CameraMan.glb']) return false;
    try {
      const h = bodyHeight(rig, rig.nameTag) || 3.0;
      const m = mount(rig, 'CameraMan.glb', { height: h, face: CAM_FACE, brighten: 1.35 });
      // keep the lens assembly (zoom / iris / cracks), the REC light, the thruster flames and the three sub-camera drones
      const keep = [rig.parts.lens, rig.parts.rec];
      for (const p of rig.parts.flames || []) keep.push(p);
      for (const d of rig.drones) keep.push(d);
      m.old = hideOld(rig, keep);
      m.poser = new Poser(rig, m, camPairs(rig, m));
      rig._fModel = m; rig._fType = 'cam'; rig._fHeight = h;
      return true;
    } catch (e) { log('cameraman model failed', e); return false; }
  }
  function driveCam(rig, dt) {
    if (!rig._fModel && !attachCam(rig)) return;
    const m = rig._fModel;
    m.pivot.rotation.y = rig.yaw + m.face;
    m.pivot.visible = rig.root.visible;
    m.poser.apply();     // no clips in this GLB: the old rig's walk / aim / death pose is copied
    flashModel(rig, m, '#ff5a40', 0.55);
  }

  // ------------------------------------------------------------------------------------------------- patch prototypes
  function patch(cls, attach, drive, tag) {
    const P = cls && cls.prototype;
    if (!P) { log('no class ' + tag + ' - not patched'); return; }
    const build0 = P._build, update0 = P.update, dispose0 = P.dispose;
    if (typeof build0 !== 'function') { log(tag + ': no _build on the prototype - not patched'); return; }
    if (typeof update0 !== 'function') { log(tag + ': no update on the prototype - not patched'); return; }
    P._build = function () { build0.call(this); attach(this); };
    P.update = function (dt, sp) {
      update0.call(this, dt, sp);
      const t0 = performance.now(); drive(this, dt); const d = performance.now() - t0;
      stats.frames++; stats.ms += d; if (d > stats.worst) stats.worst = d;
    };
    if (typeof dispose0 === 'function') P.dispose = function () {
      const m = this._fModel;
      if (m) {
        if (m.br) { m.br.dispose(); for (const e of m.eyes || []) e.material.dispose(); if (m.eyeTex) m.eyeTex.dispose(); }   /* [C] Tillagemon.glb rig (F2b) + eye sprites */
        if (m.one) m.one.stop();
        if (m.mixer) { m.mixer.stopAllAction(); m.mixer.uncacheRoot(m.scene); }
        for (const s of m.skins || []) if (s.parent) s.parent.remove(s);
        if (m.pivot.parent) m.pivot.parent.remove(m.pivot);
        disposeMount(m);   // [B] the mounted GLB's geometry / materials were never disposed
        this._fModel = null;
      }
      return dispose0.call(this);
    };
    else log(tag + ': no dispose on the prototype - dispose not patched');
  }
  patch(G.UltraManRig, attachUltra, driveUltra, 'UltraManRig');
  patch(G.TalosRig, attachTalos, driveTalos, 'TalosRig');
  patch(G.CameraManRig, attachCam, driveCam, 'CameraManRig');

  // ==================================================================================================== F4 - TV MAN
  // G.createTVManModel is the documented swap point of tvman.js. The old TVManRig is kept as the pose / logic rig (every
  // skill, canvas screen, glitch, kick, corePos... keeps working); its body meshes are hidden, the CRT screen + core glow
  // stay, and the real TV Man GLB is attached and driven from the old bones.
  const TV_RE = {
    hips: /^Hips$/, torso: /^Spine$/, neck: /^Neck$/, head: /^Head$/,
    shL: /^Shoulder\.L$/, elbL: /^UpperArm\.L$/, handL: /^LowerArm\.L$/,
    shR: /^Shoulder\.R$/, elbR: /^UpperArm\.R$/, handR: /^LowerArm\.R$/,
    legL: /^UpperLeg\.L$/, kneeL: /^LowerLeg\.L$/, footL: /^Foot\.L$/,
    legR: /^UpperLeg\.R$/, kneeR: /^LowerLeg\.R$/, footR: /^Foot\.R$/
  };
  const TV_FACE = 0;             // TVMan_Rigged.fbx faces +Z (the CRT sits on the +Z face)
  function tvPairs(rig, m) {
    const out = [];
    for (const k in TV_RE) {
      const b = rig.bones[k]; if (!b) continue;
      const nb = byRe(m, TV_RE[k]); if (nb) out.push([b, nb.name]);
    }
    return out;
  }
  function attachTV(rig) {
    if (rig._fModel || !bufs[DIR + 'TVMan.glb']) return false;
    try {
      const h = bodyHeight(rig, rig.nameTag) || 8.5;
      const m = mount(rig, 'TVMan.glb', { height: h, face: TV_FACE, brighten: 1.25 });
      // keep the CRT screen (canvas), its halo and the chest core: the boss plays those
      const P = rig.parts || {}, keep = [];
      for (const k of ['screen', 'halo', 'core', 'coreGlow']) { if (P[k]) keep.push(P[k]); }
      for (const o of P.ant || []) keep.push(o);
      m.old = hideOld(rig, keep);
      for (const s of rig.spikes) s.g.visible = false;
      // move the CRT screen onto the model's TV face so it keeps animating there.
      // measured on TVMan.glb (8.5 m tall, model units): monitor block spans y 6.9..8.5, glass at z = +1.2, Head bone
      // at y 6.452. Offsets are metres; host.scale = 1/k cancels the holder scale. The glass is ~4.7 x 1.6 m, so the
      // 1.9 x 1.42 m canvas is scaled to cover it (and pushed in front of it).
      const head = m.bones.Head;
      if (head && P.screen && P.screen.parent) {
        const scr = P.screen, halo = P.halo, host = new THREE.Group();
        host.name = 'f_tvScreenHost';
        const hy = head.getWorldPosition(V()).y;
        const scrY = (7.7 * m.k + m.holder.position.y + m.pivot.position.y) - hy;
        host.position.set(0, scrY / m.k, 0);
        host.scale.setScalar(1 / m.k);
        scr.position.set(0, 0, 1.34);
        scr.rotation.set(0, 0, 0); scr.scale.set(2.42, 1.12, 1);
        if (halo) { halo.position.set(0, 0, 1.40); halo.rotation.set(0, 0, 0); halo.scale.set(2.42, 1.12, 1); }
        head.add(host); host.add(scr); if (halo) host.add(halo);
        m.screenHost = host;
      }
      if (rig.holo) for (const mt of m.mats) { mt.transparent = true; mt.opacity = 0.55; mt.emissive = new THREE.Color(0x3a1a6a); mt.emissiveIntensity = 0.9; mt.depthWrite = false; }
      m.poser = new Poser(rig, m, tvPairs(rig, m));
      rig._fModel = m; rig._fType = 'tv'; rig._fHeight = h;
      return true;
    } catch (e) { log('tvman model failed', e); return false; }
  }
  const TV_GHOST_LITE = new URLSearchParams(location.search).has('tvghostlite');   // [B] OFF by default: the holo clones keep the old block body (not checked by eye)
  function driveTV(rig, dt) {
    if (!rig._fModel && TV_GHOST_LITE && rig.holo) return;
    if (!rig._fModel && !attachTV(rig)) return;
    const m = rig._fModel;
    m.pivot.rotation.y = rig.yaw + m.face;
    m.pivot.visible = rig.root.visible;
    m.poser.apply();
    if (rig.holo) for (const mt of m.mats) mt.opacity = 0.55 * (rig.ghost == null ? 1 : rig.ghost);
    flashModel(rig, m, '#b070ff', 0.55);
  }
  if (G.TVManRig) {
    const OrigTV = G.TVManRig;
    G.createTVManModel = function (opts) {
      opts = opts || {};
      const rig = new OrigTV(opts);
      const u0 = rig.update, d0 = rig.dispose;
      if (!(TV_GHOST_LITE && rig.holo)) attachTV(rig);   // [B] ?tvghostlite: the translucent clones skip the 6 MB TVMan model
      rig.update = function (dt, sp) {
        u0.call(this, dt, sp);
        const t0 = performance.now(); driveTV(this, dt); const d = performance.now() - t0;
        stats.frames++; stats.ms += d; if (d > stats.worst) stats.worst = d;
      };
      rig.dispose = function () {
        const mm = this._fModel;
        if (mm) {
          if (mm.mixer) { mm.mixer.stopAllAction(); mm.mixer.uncacheRoot(mm.scene); }
          for (const s of mm.skins || []) if (s.parent) s.parent.remove(s);
          if (mm.pivot.parent) mm.pivot.parent.remove(mm.pivot);
          disposeMount(mm);   // [B]
          this._fModel = null;
        }
        return d0.call(this);
      };
      return rig;
    };
  }

  // ================================================================================================ F5 - SCRAP GIANT
  // Wrap G.createScrapGiant: the original P2Rig stays the skeleton / animation / contract, its voxel plates are hidden and
  // the real Mark-85 GLB (the core) + scrap GLBs of maps/p4/truongsa are attached to Iron Man's bones.
  const SCRAP_PARTS = ['fuel_drum', 'pipes', 'metal_door', 'metal_rack', 'generator', 'propane_tank', 'barrel_lp', 'barrel_03', 'water_tank', 'military_crate'];
  // [iron man bone, part, target size in metres, offset in metres (x, y, z), spin]
  const SCRAP_LAYOUT = [
    ['Chest', 'generator', 1.30, [0, 0.30, -0.20], 0.2],
    ['Chest', 'pipes', 1.40, [0.28, 0.10, 0.20], -0.4],
    ['Spine', 'metal_rack', 1.10, [0, 0.20, -0.30], 0.5],
    ['Spine', 'metal_door', 1.20, [0, 0.05, 0.34], 0.1],
    ['Hips', 'military_crate', 0.90, [0.34, -0.05, 0.16], -0.3],
    ['Hips', 'military_crate', 0.80, [-0.34, -0.05, 0.16], 0.3],
    ['Shoulder_L', 'fuel_drum', 0.95, [0.26, 0.18, 0], 0.4],
    ['Shoulder_R', 'fuel_drum', 0.95, [-0.26, 0.18, 0], -0.4],
    ['Shoulder_L', 'propane_tank', 0.70, [0.40, 0.02, -0.16], 0.7],
    ['Shoulder_R', 'propane_tank', 0.70, [-0.40, 0.02, -0.16], -0.7],
    ['Elbow_L', 'barrel_03', 0.70, [0.10, -0.16, 0.06], 0.2],
    ['Elbow_R', 'barrel_lp', 0.70, [-0.10, -0.16, 0.06], -0.2],
    ['Wrist_L', 'water_tank', 0.55, [0.06, -0.14, 0.08], 0],
    ['Wrist_R', 'water_tank', 0.55, [-0.06, -0.14, 0.08], 0],
    ['Knee_L', 'pipes', 0.70, [0, -0.12, 0.10], 0.3],
    ['Knee_R', 'pipes', 0.70, [0, -0.12, 0.10], -0.3],
    ['Ankle_L', 'propane_tank', 0.50, [0.06, 0.02, 0.06], 0],
    ['Ankle_R', 'propane_tank', 0.50, [-0.06, 0.02, 0.06], 0]
  ];
  function scrapPreload() {
    for (const n of SCRAP_PARTS) {
      if (scrapOk[n] || scrapLoading[n]) continue;
      scrapLoading[n] = fetchBuf(SCRAP_DIR, n + '.glb').then(() => (scrapOk[n] = true)).catch(e => log('scrap part not loaded: ' + n, e));
    }
  }
  function attachScrap(rig, o) {
    if (rig._fModel) return;
    if (typeof G.GlbRig !== 'function') return;
    let core = null;
    try {
      core = new G.GlbRig('IronMan_Mark85', { name: 'Iron Man', scale: 1, height: 2.2, tagColor: '#ff7a4a', brighten: 0.4 });
      if (core.setNameVisible) core.setNameVisible(false);   // the giant carries its own name tag
    }
    catch (e) { log('scrap core failed', e); return; }
    if (!core || !core.root) return;
    const H = 4.2;                                  // part3.js:212 hitbox height for the scrap giant
    const coreH = 2.24;                             // Iron Man himself (head + chest); measured => 4.2 m giant
    // the whole P2Rig model is scaled (`new G.P2Rig(name, 0.62, ...)` in part3models.js:298), so every metre of this
    // module is divided by that to land on the in-game height of 4.2 m
    const ms = Math.abs((rig.model && rig.model.scale.x) || 1) || 1;
    const box = new THREE.Box3().setFromObject(core.root), size = V();
    box.getSize(size);
    const k = (coreH / ms) / Math.max(0.01, size.y);   // metres -> model units
    const holder = new THREE.Group();
    holder.add(core.root);
    holder.position.y = -(box.min.y * k);
    holder.scale.setScalar(k);
    rig.model.add(holder);
    // the core is a nested G.GlbRig: mark its meshes so hideOld() keeps them visible
    holder.traverse(n => { if (n.isMesh) n.userData.fModel = true; });
    // hide the voxel plates of the old rig (keep the arc-reactor glow)
    const keep = [];
    if (rig.core && rig.core.isMesh) keep.push(rig.core);
    const old = hideOld(rig, keep);
    const bones = core.bones || {}, parts = [];
    // a scrap part becomes a child of an Iron Man bone; called now for the parts already in memory and again whenever
    // one of the remaining map GLBs finishes downloading
    const addPart = ([boneName, partName, sizeM, off, spin]) => {
      const b = bones[boneName]; if (!b) return false;
      const buf = bufs[SCRAP_DIR + partName + '.glb'];
      if (!buf) return false;
      try {
        const parsed = G.instantiateGLB(buf, 'scrapF:' + partName, { shareMaterials: true });   // [B] props nobody tints: template geometry + materials shared by every scrap giant
        const s = parsed.scene;
        const bb = new THREE.Box3().setFromObject(s), ss = V(); bb.getSize(ss);
        // sizeM and off are metres of the finished 4.2 m giant; /ms converts to P2Rig model units, /k to core units
        const kk = (sizeM / ms / Math.max(1e-3, Math.max(ss.x, ss.y, ss.z))) / k;
        const g = new THREE.Group();
        s.position.set(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2);
        g.add(s); g.scale.setScalar(kk);
        g.position.set(off[0] / ms / k, off[1] / ms / k, off[2] / ms / k);
        g.userData.home = g.position.clone();
        g.userData.spin = spin; g.userData.sz0 = kk;
        g.userData.far = g.userData.home.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6 / ms / k, (3 + Math.random() * 4) / ms / k, (Math.random() - 0.5) * 6 / ms / k));
        s.traverse(n => { if (n.isMesh) { n.castShadow = false; n.frustumCulled = false; } });
        b.add(g); parts.push(g);
        return true;
      } catch (e) { log('scrap part failed: ' + partName, e); return false; }
    };
    const pending = [];
    for (const row of SCRAP_LAYOUT) if (!addPart(row)) pending.push(row);
    // contract: assemble(k) keeps driving the original pieces and now also flies the scrap in
    const a0 = rig.assemble;
    rig.assemble = function (v) {
      if (a0) a0.call(this, v);
      const m = this._fModel; if (!m) return;
      const t = Math.max(0, Math.min(1, v == null ? 1 : v));
      m.holder.visible = t > 0.01;
      for (let i = 0; i < m.parts.length; i++) {
        const g = m.parts[i], d = (i % 7) / 9, u = Math.max(0, Math.min(1, (t - d) / Math.max(0.05, 1 - d * 0.9)));
        const e = u * u * (3 - 2 * u);
        g.position.lerpVectors(g.userData.far, g.userData.home, e);
        g.scale.setScalar(g.userData.sz0 * (0.35 + 0.65 * e));
        g.rotation.set((1 - e) * 4 * (i % 2 ? 1 : -1), (1 - e) * 6 + g.userData.spin * e, (1 - e) * 3);
        g.visible = t > d * 0.5;
      }
    };
    rig._fModel = { core, holder, parts, k, H, old };
    rig._fGiant = true;
    // the remaining map GLBs: attach each part as soon as its bytes are in, then replay the current assemble step
    if (pending.length) {
      const wait = () => Promise.allSettled(pending.map(r => fetchBuf(SCRAP_DIR, r[1] + '.glb')))
        .then(rs => {
          const m = rig._fModel; if (!m || m !== rig._fModel) return;     // disposed meanwhile
          let added = 0;
          for (const r of pending.slice()) if (addPart(r)) { pending.splice(pending.indexOf(r), 1); added++; }
          if (added && rig.assemble) rig.assemble(rig.assembleK == null ? 1 : rig.assembleK);
        });
      wait();
    }
  }
  function driveScrap(rig, dt) {
    const m = rig._fModel; if (!m) return;
    m.holder.rotation.y = rig.yaw;
    m.holder.visible = rig.root.visible && (rig.assembleK == null ? true : rig.assembleK > 0.01);
    if (m.old) for (const n of m.old.hidden) n.visible = false;   // [C] 26/11 "lỗi model": P2Rig.animate (part3models.js:334) sets pc.visible on every voxel plate each frame, so the hidden plates came back over the Mark-85 + scrap GLBs (broken heap); hide them again after it
    for (const g of m.parts) if (g.userData.spin) g.rotation.y += dt * 0.04 * g.userData.spin;
  }
  if (typeof G.createScrapGiant === 'function') {
    const origGiant = G.createScrapGiant;
    G.createScrapGiant = function (o) {
      const rig = origGiant.call(this, o);
      try {
        scrapPreload();
        attachScrap(rig, o);
        if (rig._fModel) {
          const u0 = rig.update;
          rig.update = function (dt, sp) {
            u0.call(this, dt, sp);
            const t0 = performance.now(); driveScrap(this, dt); const d = performance.now() - t0;
            stats.frames++; stats.ms += d; if (d > stats.worst) stats.worst = d;
          };
        }
      } catch (e) { log('scrap giant wrap failed', e); }
      return rig;
    };
  }

  // ---------------------------------------------------------------------------------- API for the stage test / report
  G.BossF = {
    ready: n => { const f = { ultra: 'DatE.glb', talos: 'Talos.glb', cam: 'CameraMan.glb', tv: 'TVMan.glb' }[n]; return !!(f && bufs[DIR + f]); },
    model: rig => rig && rig._fModel,
    box: rig => { const m = rig && rig._fModel; if (!m) return null; const b = skinnedBox(m, true); return b ? [+b.min.y.toFixed(2), +b.max.y.toFixed(2), +b.min.x.toFixed(2), +b.max.x.toFixed(2)] : null; },
    perf: () => ({ frames: stats.frames, avgMs: stats.frames ? +(stats.ms / stats.frames).toFixed(3) : 0, worstMs: +stats.worst.toFixed(2) }),
    resetPerf: () => { stats.frames = 0; stats.ms = 0; stats.worst = 0; },
    load: () => Promise.allSettled(['DatE.glb', 'Talos.glb', 'CameraMan.glb', 'TVMan.glb'].map(f => fetchBuf(DIR, f)))
  };
  G.BossF.load().then(r => { for (const x of r) if (x.status === 'rejected') log('boss model not loaded', x.reason); });
  // [B] ModelCacheB.preload('TVMan.glb' | 'DatE.glb' | 'Talos.glb' | 'CameraMan.glb'): fetch + parse the template (one per frame)
  if (G.ModelCacheB && !G.ModelCacheB.off) for (const f of ['DatE.glb', 'Talos.glb', 'CameraMan.glb', 'TVMan.glb']) G.ModelCacheB.register(f, () => fetchBuf(DIR, f).then(b => G.ModelCacheB.defer(() => G.glbTemplate(b, 'bossF:' + f))));
})();
