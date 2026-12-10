// bosses_h1.js — [E] real models for the human-shaped grunts / tech guards / witch and Zoro Sơn phase 1 (WEB-04-E).
// Loaded after bosses_c.js and uses only the helper API Claude exposes there:
//   G.BossC.register(name, cfg) · G.BossC.wrapFactory(fname, name, opt) · G.BossC.MAP_CC / MAP_MIXAMO / ACT
// The four factories below keep their old signature and still return the old block model while the GLB is loading
// (or with ?oldboss, where G.BossC.register does not even exist and this file returns at once).
//
// Models — all CC-BY 4.0 (credits in reports/E_GD1.md):
//   Goblin.glb  "GoblinBackstabber" by milakpro   — Character-Creator (CC_Base_*) skeleton, no usable clip → UAL retarget, B.MAP_CC
//   Robot.glb   "RobotWarrior"      by milinam2002 — own skeleton (Torso1 / arm1..4 / leg1..4), no clip → UAL retarget + hand-built map
//   Witch.glb   "WitchGirl"         by SGLilac     — own skeleton (Waist / Hip / Knee / Heel …),  no clip → UAL retarget + hand-built map
//   SonP1.glb   Zoro Sơn phase 1 (Son_P1_Knight.fbx re-exported) — its only clip is a 41-frame weapon idle → UAL retarget
//
// BossRig itself is not modified. Two small helpers live here:
//   fit()    BossRig sizes a model from its head/foot BONES ("head to feet = height × scale × 0.92"). These four rigs
//            have bones that do not sit where the mesh sits (the knight's IK feet are 5 units below the boots, the robot's
//            feet hang off a 4-segment digitigrade leg), so each new rig is measured again from its skinned geometry and
//            the whole rig is scaled with the public setScaleMul()/baseY so the visible model is exactly `height` tall
//            with its lowest vertex at footH (BossRig re-pins the pelvis every frame, so model.scale cannot be touched —
//            frame scale, which setScaleMul drives, scales the finished retargeted pose as a whole).
//   weapon() a box-built weapon Group (same block sizes as the old `if (o.weapon)` code in part3models.js and the sword
//            in part2models.js — no new asset pack) parented to the right hand bone, sized in metres so it stays in
//            proportion with the rig around it.
'use strict';
(function () {
  const B = G.BossC; if (!B || !B.register) return;              // ?oldboss: no register → leave everything old

  // ================================================================== bone maps (only for the two own-skeleton models)
  // Robot (milinam2002). Bone tree + dominant-vertex counts from work_E/analyze_bones.py and bone_regions.py:
  //   _rootJoint (0 verts, parent of every joint) → Torso1_01 (chest 2463 v) → arm1_l/r (shoulder 312) → arm2_l/r
  //   (upper arm + pauldron 2318) → arm3_l/r (elbow 248) → arm4_l/r (forearm 370) → hand_l/r (624) → fingers
  //   neck_019 → neck1_00 (834) → head_020 (1160)
  //   leg1_l/r (hip block 464) → leg2_l/r (thigh, y 1.203→0.840) → leg3_l/r (shin, 0.840→0.482) →
  //   leg4_l/r (metatarsus/ankle, 0.482→0.066) → foot1_l/r (toe plate 356) + foot2_l/r (heel plate 311)
  //   torso2_039 = waist block (890) but this file parents it under leg1_l, not under Torso1.
  // Choice: thigh = leg2 (the real thigh), calf = leg3 (the real shin), foot = leg4 (the ankle the two foot plates hang off).
  // foot1/foot2 are only used to measure the height (cfg.feet) — they are plates, not a joint of the leg chain.
  const MAP_ROBOT = [
    [/^_rootJoint$/, 'pelvis'], [/^torso2_039$/, 'spine_01'], [/^Torso1_01$/, 'spine_03'], [/^neck1_00$/, 'neck_01'], [/^head_020$/, 'Head'],
    [/^arm1_l_02$/, 'clavicle_l'], [/^arm2_l_03$/, 'upperarm_l'], [/^arm3_l_04$/, 'lowerarm_l'], [/^hand_l_06$/, 'hand_l'],
    [/^arm1_r_021$/, 'clavicle_r'], [/^arm2_r_022$/, 'upperarm_r'], [/^arm3_r_023$/, 'lowerarm_r'], [/^hand_r_025$/, 'hand_r'],
    [/^leg2_l_040$/, 'thigh_l'], [/^leg3_l_041$/, 'calf_l'], [/^leg4_l_042$/, 'foot_l'],
    [/^leg2_r_046$/, 'thigh_r'], [/^leg3_r_047$/, 'calf_r'], [/^leg4_r_048$/, 'foot_r']
  ];
  // Witch (SGLilac). Waist_00 (174 v) → Hip_L/R (1417/1338) → Knee_L/R (608/673) → Heel_L/R (235) → Ball_L/R (77) → Toe_L/R;
  // Back_011 → Chest_012 (1917) → Collar_L/R → Shoulder_L/R (upper arm) → Elbow_L/R (forearm) → Wrist_L/R → fingers;
  // Neck_036 (7707 v — the head, hat and hair are all weighted to the neck bone) → TopOfHead_037 → HatMid → HatEnd.
  // Choice: thigh = Hip (hip joint → knee), calf = Knee (knee → ankle), foot = Heel (ankle; Ball/Toe hang off it).
  const MAP_WITCH = [
    [/^Waist_00$/, 'pelvis'], [/^Back_011$/, 'spine_01'], [/^Chest_012$/, 'spine_03'], [/^Neck_036$/, 'neck_01'], [/^TopOfHead_037$/, 'Head'],
    [/^Collar_L_013$/, 'clavicle_l'], [/^Shoulder_L_014$/, 'upperarm_l'], [/^Elbow_L_015$/, 'lowerarm_l'], [/^Wrist_L_016$/, 'hand_l'],
    [/^Collar_R_040$/, 'clavicle_r'], [/^Shoulder_R_041$/, 'upperarm_r'], [/^Elbow_R_042$/, 'lowerarm_r'], [/^Wrist_R_043$/, 'hand_r'],
    [/^Hip_L_01$/, 'thigh_l'], [/^Knee_L_02$/, 'calf_l'], [/^Heel_L_03$/, 'foot_l'],
    [/^Hip_R_06$/, 'thigh_r'], [/^Knee_R_07$/, 'calf_r'], [/^Heel_R_08$/, 'foot_r']
  ];
  // Zoro Sơn phase 1 (Son_P1_Knight.fbx → SonP1.glb). 24 joints:
  //   Spine1 (pelvis) → Spine2 → Spine3 → Neck → Head → Hair1..3; ClavicleL/R → Arm1 (upper) → Arm2 (forearm);
  //   Leg1 (thigh) → Leg2 (calf); IKL/R → FootL/R (ankle, weighted to the boots); PullL/R (unused).
  // The FBX names are "Clavicle.L" etc., but glb.js sanitises node names (THREE sanitizeNodeName drops the dot), so the
  // names the game sees have no dot: ClavicleL, Arm1R, Leg2L, FootR ...
  // This rig has NO hand bones and no toe bones (see reports/E_GD1.md, "nhóm xương thiếu").
  const MAP_SONP1 = [
    [/^Spine1$/, 'pelvis'], [/^Spine2$/, 'spine_01'], [/^Spine3$/, 'spine_03'], [/^Neck$/, 'neck_01'], [/^Head$/, 'Head'],
    [/^ClavicleL$/, 'clavicle_l'], [/^Arm1L$/, 'upperarm_l'], [/^Arm2L$/, 'lowerarm_l'],
    [/^ClavicleR$/, 'clavicle_r'], [/^Arm1R$/, 'upperarm_r'], [/^Arm2R$/, 'lowerarm_r'],
    [/^Leg1L$/, 'thigh_l'], [/^Leg2L$/, 'calf_l'], [/^FootL$/, 'foot_l'],
    [/^Leg1R$/, 'thigh_r'], [/^Leg2R$/, 'calf_r'], [/^FootR$/, 'foot_r']
  ];

  // ================================================================== configs (same fields as BOSSES in bosses_c.js)
  const CFG = {
    Grunt_Goblin: {
      file: 'Goblin.glb', map: B.MAP_CC, head: /CC_Base_Head_\d+$/, feet: [/CC_Base_L_Foot_\d+$/, /CC_Base_R_Foot_\d+$/], footH: 0.10,
      clamp: [[/CC_Base_Head_\d+$/, 0.2], [/CC_Base_Spine02_\d+$/, 0.18], [/CC_Base_Hip_\d+$/, 0.15]],
      act: { attack: 'Sword_Regular_A', combo: 'Sword_Regular_B', windup: 'Sword_Regular_C', sweep: 'Sword_Regular_B' }
    },
    TechGuard_Robot: {
      file: 'Robot.glb', map: MAP_ROBOT, head: /^head_020$/, feet: [/^foot1_l_043$/, /^foot1_r_049$/], footH: 0.05,
      clamp: [[/^head_020$/, 0.2], [/^Torso1_01$/, 0.18], [/^torso2_039$/, 0.15]],
      act: { attack: 'Melee_Hook', punch: 'Punch_Jab', combo: 'Punch_Cross', windup: 'Punch_Cross', shoot: 'Pistol_Shoot', laser: 'Pistol_Aim_Neutral', stagger: 'Idle_Shield_Break' }
    },
    Witch_Girl: {
      file: 'Witch.glb', map: MAP_WITCH, head: /^TopOfHead_037$/, feet: [/^Heel_L_03$/, /^Heel_R_08$/], footH: 0.05,
      clamp: [[/^TopOfHead_037$/, 0.2], [/^Chest_012$/, 0.18], [/^Waist_00$/, 0.15]],
      act: { attack: 'Spell_Simple_Shoot', cast: 'Spell_Simple_Shoot', beam: 'Spell_Simple_Shoot', heal: 'Consume',
        summon: 'Spell_Simple_Enter', windup: 'Spell_Simple_Enter', shoot: 'Spell_Simple_Shoot', block: null, sweep: null, stagger: 'Idle_Shield_Break' }
    },
    ZoroP1_Real: {
      file: 'SonP1.glb', map: MAP_SONP1, head: /^Head$/, feet: [/^FootL$/, /^FootR$/], footH: 0.10,
      clamp: [[/^Head$/, 0.2], [/^Spine2$/, 0.18], [/^Spine1$/, 0.15]],
      act: { attack: 'Sword_Regular_A', combo: 'Sword_Regular_B', windup: 'Sword_Regular_C', sweep: 'Sword_Regular_B',
        block: 'Sword_Block', split: 'Sword_Dash', stomp: 'Sword_Heavy_Combo', stagger: 'Idle_Shield_Break' }
    }
  };
  // per-model extras this file adds on top of the config: wanted height, hand bone for the weapon, weapon shape
  const EXTRA = {
    Grunt_Goblin: { height: 1.9, hand: /CC_Base_R_Hand_\d+$/, wep: 'machete' },
    TechGuard_Robot: { height: 2.0, hand: /^hand_r_025$/, wep: 'rifle' },
    Witch_Girl: { height: 1.9, hand: /^Wrist_R_043$/, wep: 'staff' },
    ZoroP1_Real: { height: 2.1, hand: /^Arm2R$/, wep: 'sword' }   // no hand bone in this rig → grip at the forearm's end
  };

  // ================================================================== visible size + fit
  // Per-geometry cache: for every bone index, the bind-space AABB of the vertices that bone dominates. Turning those
  // 8 corners by the bone's current matrix (bone.matrixWorld · boneInverse) gives the skinned silhouette box cheaply.
  const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _b = new THREE.Box3(), _fv = new THREE.Vector3();
  function regions(geo, stride) {
    let R = geo.userData.h1regions;
    if (R) return R;
    const pos = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    if (!si || !sw) { geo.userData.h1regions = null; return null; }
    const boxes = new Map(); R = { boxes };
    for (let i = 0; i < pos.count; i++) {
      let bi = si.getX(i), bw = sw.getX(i);
      const w = [sw.getY(i), sw.getZ(i), sw.getW(i)], j = [si.getY(i), si.getZ(i), si.getW(i)];
      for (let k = 0; k < 3; k++) if (w[k] > bw) { bw = w[k]; bi = j[k]; }
      if (bw < 0.4) continue;
      let bx = boxes.get(bi); if (!bx) boxes.set(bi, bx = new THREE.Box3());
      bx.expandByPoint(_v.set(pos.getX(i), pos.getY(i), pos.getZ(i)));
    }
    return (geo.userData.h1regions = R);
  }
  // tallest/lowest point of the *visible* skinned mesh (real vertex transform, same maths as the GPU skinning),
  // in frame-local units so the answer does not depend on where the rig stands.
  function meshBox(rig, step) {
    _b.makeEmpty(); rig.frame.updateMatrixWorld(true);
    const sk0 = rig.skins.length;
    let any = false;
    for (let i = 0; i < sk0; i++) {
      const s = rig.skins[i], sk = s.skeleton, g = s.geometry;
      const pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      if (!si || !sw) continue;
      const n = pos.count, st = step || 1;
      for (let v = 0; v < n; v += st) {
        let x = 0, y = 0, z = 0;
        for (let k = 0; k < 4; k++) {
          const w = k === 0 ? sw.getX(v) : k === 1 ? sw.getY(v) : k === 2 ? sw.getZ(v) : sw.getW(v);
          if (!w) continue;
          const bi = k === 0 ? si.getX(v) : k === 1 ? si.getY(v) : k === 2 ? si.getZ(v) : si.getW(v);
          const bn = sk.bones[bi], inv = sk.boneInverses[bi];
          if (!bn || !inv) continue;
          _m.multiplyMatrices(bn.matrixWorld, inv);
          _v.set(pos.getX(v), pos.getY(v), pos.getZ(v)).applyMatrix4(_m);
          x += _v.x * w; y += _v.y * w; z += _v.z * w; any = true;
        }
        _b.expandByPoint(_v.set(x, y, z));
      }
    }
    if (!any) return null;
    const S = rig.frame.getWorldScale(_fv).y || 1, fy = rig.frame.getWorldPosition(new THREE.Vector3()).y;
    return { min: (_b.min.y - fy) / S, max: (_b.max.y - fy) / S, S: S, fy: fy };
  }
  // Scale the finished rig so the visible mesh is exactly `height` tall and its lowest vertex sits on footH.
  // Two knobs, both stable over the per-frame update():
  //   frame scale  — what setScaleMul drives; sets the size of the finished (retargeted) pose.
  //   rt.hip.y     — the retarget pins the pelvis to this frame-space point every frame, so shifting it lifts the whole
  //                  skeleton; model.position.y would be undone by that pin (that is why it cannot be used here).
  // [B] the fit is deterministic per model: measure (CPU-skin every vertex up to 6 times) once, then replay {scale, lift} on later rigs
  const NOCACHE = new URLSearchParams(location.search).has('nomodelcache');
  const fitCache = {};
  function fit(rig, height, footH) {
    if (!rig || !rig.skins || !rig.skins.length) return rig;
    const ck = !NOCACHE && rig.modelName ? rig.modelName + '|' + height + '|' + footH : null, hit = ck && fitCache[ck];
    if (hit) {
      rig._ns = hit.ns; rig.scaleMul = hit.ns; rig.frame.scale.setScalar(hit.ns);
      if (rig.rt) rig.rt.hip.y += hit.d; else { rig.baseY = (rig.baseY || 0) + hit.d; rig.model.position.y = rig.baseY; }
      rig.want = height; rig.update(0, 0); rig.frame.updateMatrixWorld(true);
      return rig;
    }
    const lift0 = rig.rt ? rig.rt.hip.y : (rig.baseY || 0);
    const step = rig.skins.reduce((a, s) => a + s.geometry.attributes.position.count, 0) > 40000 ? 3 : 1;
    for (let pass = 0; pass < 6; pass++) {
      const b = meshBox(rig, step);
      if (!b) break;
      const h = b.max - b.min;
      if (!(h > 1e-4)) break;
      const S = b.S;
      const k = height / (h * S);                     // world-scale multiplier that lands on the wanted height
      const dy = footH - (b.fy + S * b.min);          // how far the soles are off the floor
      if (pass && Math.abs(k - 1) < 0.002 && Math.abs(dy) < 0.002) break;
      const ns = S * k;
      rig._ns = ns; rig.scaleMul = ns;
      rig.frame.scale.setScalar(ns);
      if (rig.rt) rig.rt.hip.y += dy / Math.max(1e-6, ns);   // frame-space lift
      else { rig.baseY = (rig.baseY || 0) + dy / Math.max(1e-6, ns); rig.model.position.y = rig.baseY; }
      rig.update(0, 0);
    }
    rig.want = height;
    rig.update(0, 0);
    rig.frame.updateMatrixWorld(true);
    if (ck && rig._ns != null) fitCache[ck] = { ns: rig._ns, d: (rig.rt ? rig.rt.hip.y : (rig.baseY || 0)) - lift0 };
    return rig;
  }

  // ================================================================== weapons (box blocks, same sizes as the old models)
  const MAT = (c, em) => { const m = new THREE.MeshLambertMaterial({ color: c }); if (em) m.emissive = new THREE.Color(em); m.userData.baseEmissive = new THREE.Color(em || 0x000000); return m; };
  const BOX = (g, w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x || 0, y || 0, z || 0); o.castShadow = false; g.add(o); return o; };
  // every shape points along +Y with the grip at the origin; 'along' says whether +Y follows the hand (held blade/gun)
  // or stays vertical in the world (a staff is planted, not aimed at the fingertips)
  const WEAPONS = {
    machete(g) { const wood = MAT(0x3a2618), bl = MAT(0x9aa0a4, '#181a1c');
      BOX(g, 0.055, 0.16, 0.07, wood, 0, 0, 0);                       // grip
      BOX(g, 0.035, 0.44, 0.13, bl, 0, 0.30, 0.01);                   // blade
      BOX(g, 0.035, 0.11, 0.16, bl, 0, 0.57, 0.02);                   // tip
      return [wood, bl]; },
    rifle(g) { const gm = MAT(0x22262c), hi = MAT(0x3fe0ff, '#0a2a33');
      BOX(g, 0.075, 0.5, 0.11, gm, 0, 0.16, 0.02);                    // receiver + barrel
      BOX(g, 0.055, 0.14, 0.075, gm, 0, -0.10, 0.0);                  // grip
      BOX(g, 0.045, 0.12, 0.045, hi, 0, 0.45, 0.03);                  // muzzle glow
      return [gm, hi]; },
    staff(g) { const wood = MAT(0x5a3a22), gem = MAT(0x7dffb0, '#0d3a22');
      BOX(g, 0.045, 1.5, 0.045, wood, 0, 0.35, 0);                    // shaft (grip 0.4 from the bottom)
      BOX(g, 0.11, 0.11, 0.11, gem, 0, 1.12, 0);                      // gem
      return [wood, gem]; },
    sword(g) { const steel = MAT(0xdfe5e7, '#22282c'), dark = MAT(0x8e9597), hilt = MAT(0x3d2b20);
      BOX(g, 0.055, 0.72, 0.03, steel, 0, 0.40, 0);                   // blade
      BOX(g, 0.024, 0.58, 0.04, dark, 0, 0.38, 0);                    // fuller
      BOX(g, 0.24, 0.05, 0.06, hilt, 0, 0.05, 0);                     // cross-guard
      BOX(g, 0.05, 0.18, 0.05, hilt, 0, -0.06, 0);                    // grip
      return [steel, dark, hilt]; }
  };
  // where each shape points relative to the hand: 'up' = world vertical (staff planted), 'fwd' = the rig's forward +Z
  // (a rifle is carried level, not along the hanging fingers), 'downf' = down and a little forward (a machete hangs at
  // the side without going through the leg), otherwise along the bone chain.
  const AIM = { staff: 'up', rifle: 'fwd', machete: 'downf' };
  const _up = new THREE.Vector3(0, 1, 0), _fwd = new THREE.Vector3(0, 0, 1), _q = new THREE.Quaternion();
  // world point where a hand grip should sit: the far end of the bone (its child's head), or — for the last bone of a
  // chain such as Zoro P1's Arm2 (no hand bone) — one segment further along the parent→bone direction.
  function gripPoint(rig, bone) {
    rig.frame.updateMatrixWorld(true);
    const p = bone.getWorldPosition(new THREE.Vector3());
    const kids = bone.children.filter(c => c.isBone);
    if (kids.length) return kids[0].getWorldPosition(new THREE.Vector3());
    const par = bone.parent;
    if (!par) return p.clone();
    const pp = par.getWorldPosition(new THREE.Vector3());
    const dir = p.clone().sub(pp), len = dir.length();
    if (!(len > 1e-5)) return p.clone();
    return p.clone().addScaledVector(dir.normalize(), len);
  }
  // parent a weapon to a hand bone. The shapes are authored in metres along +Y, so the bone's world scale is cancelled;
  // then +Y is aimed at the hand (bind pose) — or, for a staff, at the world up — and the result is converted into the
  // bone's local space so it follows the animation.
  function weapon(rig, boneRe, kind) {
    const bone = Object.values(rig.bones).find(b => boneRe.test(b.name));
    if (!bone) { console.warn('[E] weapon: no bone', boneRe, 'on', rig.modelName); return null; }
    const g = new THREE.Group(); g.name = 'h1_' + kind;
    const mats = WEAPONS[kind](g);
    bone.add(g);
    rig.frame.updateMatrixWorld(true);
    const ws = bone.getWorldScale(new THREE.Vector3()).x || 1;
    const grip = gripPoint(rig, bone);
    const head = bone.getWorldPosition(new THREE.Vector3());
    let dir;
    if (AIM[kind] === 'up') dir = _up.clone();
    else if (AIM[kind] === 'downf') dir = _up.clone().negate().addScaledVector(_fwd.clone().applyQuaternion(rig.frame.getWorldQuaternion(new THREE.Quaternion())), 0.45);
    else if (AIM[kind] === 'fwd') dir = _fwd.clone().applyQuaternion(rig.frame.getWorldQuaternion(new THREE.Quaternion()));
    else {
      dir = grip.clone().sub(head);
      if (dir.lengthSq() < 1e-8) dir = _up.clone();
    }
    dir.normalize();
    const world = _q.setFromUnitVectors(_up, dir).clone();
    const boneQ = bone.getWorldQuaternion(new THREE.Quaternion());
    g.scale.setScalar(1 / ws);
    g.quaternion.copy(boneQ.invert()).multiply(world);
    g.position.copy(bone.worldToLocal(grip));
    for (const m of mats) rig.mats.add(m);                 // flash + dispose come along for free
    rig._h1w = g;
    return g;
  }

  // ================================================================== register + swap
  for (const n in CFG) B.register(n, CFG[n]);
  B.wrapFactory('createGrunt', 'Grunt_Goblin', o => ({ name: o.name || 'Lính quèn', height: 1.9, tagColor: '#ff9a7a' }));
  B.wrapFactory('createTechGuard', 'TechGuard_Robot', o => ({ name: o.name || 'Lính canh công nghệ', height: 2.0, tagColor: '#7ae8ff' }));
  B.wrapFactory('createWitch', 'Witch_Girl', o => ({ name: o.name || 'Phù thủy', height: 1.9, tagColor: '#7dffb0' }));

  // Zoro Sơn phase 1: only the real boss may become a BossRig. The summoned soldiers (bossfight.js:584 / part3.js:414,
  // "Lính triệu hồi N") and any other caller keep the old block model through `origZ`. "Giáp ảo" is left to the old model
  // on purpose: createPhantomArmor (part3models.js:544) resizes the result by writing r.baseScale and r.model.scale,
  // which fights the per-frame pelvis pinning of BossRig (see reports/E_GD1.md).
  const origZ = G.createZoroP1;                                        // block model, captured before wrapFactory
  if (origZ) {
    B.wrapFactory('createZoroP1', 'ZoroP1_Real', o => ({ name: o.name || 'Zoro Sơn', height: 2.1, tagColor: o.tagColor || '#cfe3ff', clone: !!o.clone }));
    const wrappedZ = G.createZoroP1;                                   // BossRig once SonP1.glb is loaded, else block model
    G.createZoroP1 = function (o) {
      const real = !o || o.name == null || /^Zoro Sơn/.test(o.name);
      return real ? wrappedZ.apply(this, arguments) : origZ.apply(this, arguments);
    };
  }

  // ================================================================== post-construction fit + weapon
  // wrapFactory hands the rig back straight away, so one thin proxy per factory measures it and attaches the weapon.
  // Only rigs BossRig actually built (r._bossC) are touched; the ?oldboss block models and the summoned soldiers
  // (a P2Rig) pass through unchanged.
  const tuned = new WeakSet();
  function tune(rig) {
    if (!rig || !rig._bossC || tuned.has(rig)) return rig;
    const X = EXTRA[rig.modelName]; if (!X) return rig;
    tuned.add(rig);
    fit(rig, X.height, CFG[rig.modelName].footH);
    if (X.wep) weapon(rig, X.hand, X.wep);
    return rig;
  }
  for (const fn of ['createGrunt', 'createTechGuard', 'createWitch', 'createZoroP1']) {
    const cur = G[fn]; if (!cur) continue;
    G[fn] = function () { return tune(cur.apply(this, arguments)); };
  }

  G.bossesH1 = { CFG, EXTRA, fit, weapon, tune, meshBox, regions, ready: n => !!(B.ready && B.ready(n)), MAP_ROBOT, MAP_WITCH, MAP_SONP1 };
})();
