// bosses_c.js — Claude (part C), 26/11/2026. User: "bạn làm hết đi" (all boss models by Claude, not AI-A).
// Real boss models from the 25/11 replacement set (CC-BY 4.0, credits: DonLon_AssetStaging/Downloads/Sketchfab_BossReplace_20261125/
// CREDITS.txt): Mr. X phase 1 = "Gangster Dealer Musculo" (EntropyNine), phase 2 = "Creeping Shadow Creature" (Purple.Point).
// The models keep their authors' skeletons; Quaternius UAL clips (CC0) play on a hidden UAL skeleton and are retargeted onto them
// every frame (ported from the parry3d demo, _claude_parry3d/pipeline/parry3d_fighters.js).
// G.BossRig keeps the G.GlbRig contract the fights use (root, face, trigger, setPose, setAnim, flash, kneel, defeated, hover,
// setNameVisible, setScaleMul, rot, k, once, update(dt, speed), dispose, timers, bones, mats). `new G.GlbRig('MrX_Phase1' | 'MrX_Phase2')`
// returns a BossRig once the files are loaded (preloaded at start), otherwise the old embedded model. ?oldboss keeps the old ones.
'use strict';
(function () {
  const Q = new URLSearchParams(location.search), OFF = Q.has('oldboss');
  const DIR = 'maps/bosses/';
  const _cl = new THREE.Vector3();   // [D 09/12] step 4 combat locomotion scratch
  // [D 09/12] gun soldiers (user: 2 Mixamo clips "chỉ dành cho các lính có cầm súng"): MX_Gun_Turn (turn in place) and MX_Gun_Peek
  // (crouch, lean out, aim, back) from UALg2. Gun rig = a rifle on the hand (army_c.js US / ranger / guard) or the TechGuard robot.
  //  - turn: standing still and the wanted facing is more than TURN_MIN away -> MX_Gun_Turn, the body turns slower meanwhile;
  //  - peek: the archer AI's draw (setPose('bowDraw', k), k 0..1) leans out to the aim frame (PEEK.aim); its shot (trigger('shoot'))
  //    lets the clip run on (fire while aiming, then back). While aiming, the body is turned by PEEK.yaw so the barrel points at the
  //    target (the clip aims ~92 deg to the side of its own facing);
  //  - during both clips the rifle points from the right hand to the left hand (it is fixed along the forearm in the bind pose,
  //    which points backwards in a two-handed rifle pose). ?nogunclips = off.
  const GUN = { on: !Q.has('nogunclips'), TURN_MIN: 0.6, turnDur: 0.8, turnRate: 4.5, PEEK: { aim: 1.0, hold: 1.62, yaw: -75 * Math.PI / 180 } };   // (yaw measured in the browser: barrel 0 deg off the target, US marine and robot)
  const _ga = new THREE.Vector3(), _gb = new THREE.Vector3(), _gq = new THREE.Quaternion(), _gq2 = new THREE.Quaternion();
  const sstep = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const bufs = {}, loading = {};
  const fetchBuf = f => loading[f] || (loading[f] = fetch(DIR + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer(); }).then(b => (bufs[f] = b)));

  // UAL bone names on the right
  const MAP_CC = [[/CC_Base_Hip_\d+$/, 'pelvis'], [/CC_Base_Waist_\d+$/, 'spine_01'], [/CC_Base_Spine02_\d+$/, 'spine_03'], [/CC_Base_NeckTwist01_\d+$/, 'neck_01'], [/CC_Base_Head_\d+$/, 'Head'],
    [/CC_Base_L_Clavicle_\d+$/, 'clavicle_l'], [/CC_Base_L_Upperarm_\d+$/, 'upperarm_l'], [/CC_Base_L_Forearm_\d+$/, 'lowerarm_l'], [/CC_Base_L_Hand_\d+$/, 'hand_l'],
    [/CC_Base_R_Clavicle_\d+$/, 'clavicle_r'], [/CC_Base_R_Upperarm_\d+$/, 'upperarm_r'], [/CC_Base_R_Forearm_\d+$/, 'lowerarm_r'], [/CC_Base_R_Hand_\d+$/, 'hand_r'],
    [/CC_Base_L_Thigh_\d+$/, 'thigh_l'], [/CC_Base_L_Calf_\d+$/, 'calf_l'], [/CC_Base_L_Foot_\d+$/, 'foot_l'], [/CC_Base_R_Thigh_\d+$/, 'thigh_r'], [/CC_Base_R_Calf_\d+$/, 'calf_r'], [/CC_Base_R_Foot_\d+$/, 'foot_r']];
  const MAP_MIXAMO = [[/mixamorigHips_\d+$/, 'pelvis'], [/mixamorigSpine_\d+$/, 'spine_01'], [/mixamorigSpine1_\d+$/, 'spine_02'], [/mixamorigSpine2_\d+$/, 'spine_03'], [/mixamorigNeck_\d+$/, 'neck_01'], [/mixamorigHead_\d+$/, 'Head'],
    [/mixamorigLeftShoulder_\d+$/, 'clavicle_l'], [/mixamorigLeftArm_\d+$/, 'upperarm_l'], [/mixamorigLeftForeArm_\d+$/, 'lowerarm_l'], [/mixamorigLeftHand_\d+$/, 'hand_l'],
    [/mixamorigRightShoulder_\d+$/, 'clavicle_r'], [/mixamorigRightArm_\d+$/, 'upperarm_r'], [/mixamorigRightForeArm_\d+$/, 'lowerarm_r'], [/mixamorigRightHand_\d+$/, 'hand_r'],
    [/mixamorigLeftUpLeg_\d+$/, 'thigh_l'], [/mixamorigLeftLeg_\d+$/, 'calf_l'], [/mixamorigLeftFoot_\d+$/, 'foot_l'], [/mixamorigRightUpLeg_\d+$/, 'thigh_r'], [/mixamorigRightLeg_\d+$/, 'calf_r'], [/mixamorigRightFoot_\d+$/, 'foot_r']];
  // game action -> UAL clip (one table for humanoid bosses; per-boss overrides below)
  const ACT = {
    idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', attack: 'Punch_Cross', punch: 'Punch_Jab', combo: 'Melee_Hook', windup: 'Spell_Simple_Enter',
    stomp: 'Sword_Regular_C', stompUp: 'Jump_Start', flightLand: 'NinjaJump_Land', roar: 'Idle_FoldArms_Loop', taunt: 'Idle_No_Loop', laugh: 'Idle_Talking_Loop',
    cast: 'Spell_Simple_Shoot', beam: 'Spell_Simple_Shoot', laser: 'Pistol_Aim_Neutral', summon: 'Spell_Simple_Enter', shoot: 'Pistol_Shoot', throw: 'OverhandThrow',
    missile: 'OverhandThrow', sweep: 'Sword_Regular_B', split: 'Sword_Dash', vanish: 'Roll', hit: 'Hit_Chest', shock: 'Hit_Head', stagger: 'Idle_Shield_Break',
    block: 'Sword_Block', heal: 'Consume', wake: 'LayToIdle', transform: 'Hit_Knockback', victory: 'Idle_FoldArms_Loop', death: 'Death01', kneel: 'Fixing_Kneeling'
  };
  const BOSSES = {
    MrX_Phase1: { file: 'Gang.glb', map: MAP_CC, head: /CC_Base_Head_\d+$/, feet: [/CC_Base_L_Foot_\d+$/, /CC_Base_R_Foot_\d+$/], footH: 0.10,
      clamp: [[/CC_Base_Head_\d+$/, 0.2], [/CC_Base_Spine02_\d+$/, 0.18], [/CC_Base_Hip_\d+$/, 0.15]], act: {} },
    MrX_Phase2: { file: 'MrX2.glb', map: MAP_MIXAMO, head: /mixamorigHead_\d+$/, feet: [/mixamorigLeftFoot_\d+$/, /mixamorigRightFoot_\d+$/], footH: 0.16,
      clamp: [[/mixamorigHead_\d+$/, 0.2], [/mixamorigSpine2_\d+$/, 0.2], [/mixamorigHips_\d+$/, 0.16]],
      act: { idle: 'Zombie_Idle_Loop', walk: 'Zombie_Walk_Fwd_Loop', run: 'Sprint_Loop', roar: 'Zombie_Scratch', attack: 'Zombie_Scratch' } }
  };
  // bosses that play the clips baked in their own GLB (own: true): parry3d demo exports, Claude-rigged
  Object.assign(BOSSES, {
    // Luffy Đạt = Dat_C_Giant (user decision: keep the existing model, only animation was missing); 12-bone rig with Idle/Walk/Run/Attack/Jump/Death
    LuffyDat: { own: true, file: 'DatC.glb', head: /^Head$/, feet: [/^LegL_end$/, /^LegR_end$/], footH: 0.05, clamp: [],
      act: { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Attack', punch: 'Attack', combo: 'Attack', windup: 'Attack', stomp: 'Attack', stompUp: 'Jump',
        roar: 'Jump', cast: 'Attack', hit: null, stagger: null, death: 'Death', kneel: null, flightLand: 'Jump', throw: 'Attack', shoot: 'Attack', block: null } },
    // Zoro Sơn phase 2 = Son_P2_Lich (floating hooded wraith), clips Son_Hover / OrbVolley / MagicRain / MagicCircle / Split / SummonGuards / Vanish / Appear
    ZoroP2: { own: true, fallOnDeath: false, meshFeet: true, file: 'SonP2.glb', head: /^Head$/, feet: [/^Hem$/], footH: 0.3, clamp: [],
      act: { idle: 'Son_Hover', walk: 'Son_Hover', run: 'Son_Hover', cast: 'Son_OrbVolley', attack: 'Son_OrbVolley', summon: 'Son_SummonGuards', vanish: 'Son_Vanish',
        appear: 'Son_Appear', split: 'Son_Split', beam: 'Son_MagicRain', windup: 'Son_MagicCircle', roar: 'Son_MagicCircle', death: 'Son_Vanish', hit: null, stagger: null, kneel: null } }
  });
  // Salaza = "Xenomorph Queen Alien" (Marianozi, CC-BY 4.0), beast pose kept (user, 26/11). The exported rig is flat (every limb
  // segment hangs off the root) and has no clips, so each joint drives a GROUP of bones rigidly about a pivot (parry3d boss_lady);
  // poses are procedural (_beast) and follow the game triggers.
  BOSSES.Salaza = { own: true, beast: true, fallOnDeath: false, shrinkVanish: true, file: 'Xeno.glb', head: /^headx_\d+$/, feet: [/^toes_01l_\d+$/, /^toes_01r_\d+$/], footH: 0.04, clamp: [], deadDrop: 0.9,
    limbs: { up: { re: /^(?!.*(thigh|leg|foot|toes|tail|root|pos|traj|spine_01))/, pivot: /^spine_02x_\d+$/ },
      neck: { re: /^(?!.*dupli)(c_)?(neck|head|jaw|teeth|lips|tong|eye|skull|MiniMouth|nose|chin|cheek|ear)/i, pivot: /^neckx_\d+$/ },
      jaw: { re: /^(c_)?(jaw|teeth_bot|lips_bot|tong|chin)/i, pivot: /^jawbonex_\d+$/ },
      legR: { re: /^(?!.*dupli).*(thigh|leg|foot|toes).*r_\d+$/, pivot: /^thigh_twistr_\d+$/ }, shinR: { re: /^(?!.*(thigh|dupli)).*(leg|foot|toes).*r_\d+$/, pivot: /^leg_stretchr_\d+$/ }, footR: { re: /^(?!.*(thigh|leg_|dupli)).*(foot|toes).*r_\d+$/, pivot: /^footr_\d+$/ },
      legL: { re: /^(?!.*dupli).*(thigh|leg|foot|toes).*l_\d+$/, pivot: /^thigh_twistl_\d+$/ }, shinL: { re: /^(?!.*(thigh|dupli)).*(leg|foot|toes).*l_\d+$/, pivot: /^leg_stretchl_\d+$/ }, footL: { re: /^(?!.*(thigh|leg_|dupli)).*(foot|toes).*l_\d+$/, pivot: /^footl_\d+$/ },
      armR: { re: /^(?!.*dupli)(?!.*(toes|leg|thigh|foot|shoulder)).*(arm|hand|index|middle|ring|pinky|thumb).*r_\d+$/, pivot: /^arm_stretchr_\d+$/ }, foreR: { re: /^(?!.*dupli)(?!.*(toes|leg|thigh|foot|shoulder)).*(forearm|hand|index|middle|ring|pinky|thumb).*r_\d+$/, pivot: /^forearm_stretchr_\d+$/ },
      armL: { re: /^(?!.*dupli)(?!.*(toes|leg|thigh|foot|shoulder)).*(arm|hand|index|middle|ring|pinky|thumb).*l_\d+$/, pivot: /^arm_stretchl_\d+$/ }, foreL: { re: /^(?!.*dupli)(?!.*(toes|leg|thigh|foot|shoulder)).*(forearm|hand|index|middle|ring|pinky|thumb).*l_\d+$/, pivot: /^forearm_stretchl_\d+$/ },
      miniR: { re: /^(?=.*dupli)(?!.*(toes|leg|thigh|foot|shoulder)).*(arm|hand|index|middle|ring|pinky|thumb).*r_\d+$/, pivot: /^arm_stretch_dupli_001r_\d+$/ }, miniL: { re: /^(?=.*dupli)(?!.*(toes|leg|thigh|foot|shoulder)).*(arm|hand|index|middle|ring|pinky|thumb).*l_\d+$/, pivot: /^arm_stretch_dupli_001l_\d+$/ } },
    sway: [['c_tail_01x_157', 0.10, 1.3, 0], ['c_tail_03x_155', 0.14, 1.3, 0.8], ['c_tail_05x_153', 0.18, 1.3, 1.6], ['c_tail_07x_151', 0.22, 1.3, 2.4], ['headx_413', 0.05, 0.9, 0]],
    act: {} };
  const ready = cfg =>!!(bufs[cfg.file] && (cfg.own || (bufs['UALg1.glb'] && bufs['UALg2.glb'])));

  // -------------------------------------------------------------------------------------------- run-time retarget (from parry3d)
  // UAL clips play on a hidden UAL skeleton (F.src); each mapped boss bone takes the world rotation change of its UAL bone since the
  // rest pose (arms/legs lined up first), hips take the UAL pelvis motion scaled by leg length. Maths in the fighter frame F.frame.
  class Retarget {
    constructor(F, map) {
      this.F = F; const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
      const tb = re => Object.values(F.bones).find(b => re.test(b.name)), depth = b => { let d = 0; for (let q = b.parent; q; q = q.parent) d++; return d; };
      F.frame.updateMatrixWorld(true); const Qri = F.frame.getWorldQuaternion(Qn()).invert();
      const tq = b => Qri.clone().multiply(b.getWorldQuaternion(Qn())), tp = b => F.frame.worldToLocal(b.getWorldPosition(V()));
      this.list = []; this.missing = [];
      for (const [re, sn] of map) { const b = tb(re), s = F.srcBones[sn]; if (b && s) this.list.push({ b, s, sn, tPos: tp(b), sRestInv: F.srcRest[sn].q.clone().invert(), align: Qn(), d: Qn(), lr: b.quaternion.clone(), Pr: tq(b.parent), PrInv: tq(b.parent).invert() }); else this.missing.push(sn); }
      this.list.sort((a, b) => depth(a.b) - depth(b.b)); const by = {}; for (const m of this.list) by[m.sn] = m; this.by = by;
      const ent = new Map(this.list.map(m => [m.b, m])); for (const m of this.list) { m.anc = null; for (let q = m.b.parent; q; q = q.parent) if (ent.has(q)) { m.anc = ent.get(q); break; } }
      const face = (l, r) => { const f = l.clone().sub(r).cross(new THREE.Vector3(0, 1, 0)); f.y = 0; return f.normalize(); };
      const sF = face(F.srcRest.upperarm_l.p, F.srcRest.upperarm_r.p), tF = face(by.upperarm_l.tPos, by.upperarm_r.tPos);
      this.R = Qn().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(tF.x, tF.z) - Math.atan2(sF.x, sF.z)); this.Ri = this.R.clone().invert();
      for (const [a, c] of [['upperarm', 'lowerarm'], ['lowerarm', 'hand'], ['thigh', 'calf'], ['calf', 'foot']]) for (const s of ['_l', '_r']) {
        const m = by[a + s], n = by[c + s]; if (!m || !n) continue;
        const dT = n.tPos.clone().sub(m.tPos).normalize(), dS = F.srcRest[c + s].p.clone().sub(F.srcRest[a + s].p).normalize().applyQuaternion(this.R); m.align.setFromUnitVectors(dT, dS);
      }
      for (const s of ['_l', '_r']) if (by['hand' + s] && by['lowerarm' + s]) by['hand' + s].align.copy(by['lowerarm' + s].align);
      this.pel = by.pelvis; const sFloor = Math.min(F.srcRest.foot_l.p.y, F.srcRest.foot_r.p.y), tFloor = Math.min(by.foot_l.tPos.y, by.foot_r.tPos.y);
      this.k = (this.pel.tPos.y - tFloor) / (F.srcRest.pelvis.p.y - sFloor); this.hip = this.pel.tPos.clone();
      this.sRel = F.srcRest.pelvis.p.clone().sub(F.srcRest.root ? F.srcRest.root.p : new THREE.Vector3());
      this.apply(true); F.frame.updateMatrixWorld(true); this.hip.y += tFloor - Math.min(tp(by.foot_l.b).y, tp(by.foot_r.b).y);
    }
    apply(rest) {
      const F = this.F, q = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3();
      F.src.updateMatrixWorld(true);
      for (const m of this.list) {
        if (rest) m.d.copy(m.align);
        else { m.s.getWorldQuaternion(m.d); m.d.multiply(m.sRestInv); m.d.premultiply(this.R).multiply(this.Ri); m.d.multiply(m.align); }
        q.copy(m.d); if (m.anc) q.premultiply(m.anc.d.clone().invert());
        m.b.quaternion.copy(m.PrInv).multiply(q).multiply(m.Pr).multiply(m.lr);
        if (m === this.pel) {
          v.copy(this.hip);
          if (!rest) { m.s.getWorldPosition(w); if (F.srcBones.root) w.sub(F.srcBones.root.getWorldPosition(new THREE.Vector3())); w.sub(this.sRel).applyQuaternion(this.R).multiplyScalar(this.k); v.add(w); }
          F.frame.localToWorld(v); m.b.parent.updateWorldMatrix(true, false); m.b.position.copy(m.b.parent.worldToLocal(v));
        }
      }
    }
  }

  const I4 = new THREE.Matrix4();
  // -------------------------------------------------------------------------------------------- the rig
  class BossRig {
    constructor(name, cfg, o) {
      o = o || {};
      this.name = o.name || name; this.modelName = name; this.cfg = cfg; this._bossC = true; this.extra = o.extra || null;
      const parsed = G.instantiateGLB(bufs[cfg.file], 'bossC:' + cfg.file);   // [B] clone of the once-parsed template (was parseGLB + slice(0) per rig); ?nomodelcache = old
      this.root = new THREE.Group(); this.frame = new THREE.Group(); this.root.add(this.frame);   // frame = yaw; GlbRig rotated `model`
      this.model = parsed.scene; this.frame.add(this.model);
      this.yaw = 0; this.targetYaw = 0; this.hover = 0; this.timers = {}; this.t = Math.random() * 5; this.scaleMul = 1;
      this.bones = {}; this.mats = new Set();
      this.model.traverse(n => { if (n.isBone) this.bones[n.name] = n; if (n.isMesh) { n.frustumCulled = false; n.castShadow = false; for (const m of [].concat(n.material)) { this.mats.add(m); if (m.metalness != null) m.metalness = Math.min(m.metalness, 0.15); if (m.roughness != null) m.roughness = Math.max(m.roughness, 0.6); } } });
      if (o.brighten) for (const m of this.mats) { if (m.map) { m.emissiveMap = m.map; m.emissive = new THREE.Color(1, 1, 1).multiplyScalar(o.brighten * 0.6); } m.needsUpdate = true; }
      if (o.clone) for (const m of this.mats) { m.transparent = true; m.opacity = 0.72; m.depthWrite = false; }   // Zoro's phantom clones
      for (const m of this.mats) m.userData.baseEmissive = (m.emissive || new THREE.Color(0)).clone();
      // skinned meshes: bound with an identity bind matrix in "detached" mode and drawn with an identity model matrix, so the
      // vertices follow the bone world matrices only (glb.js binds them under a scale-100 armature)
      this.frame.updateMatrixWorld(true); const skins = [];
      this.model.traverse(n => { if (n.isSkinnedMesh) skins.push(n); });
      // parts that share the same joints and inverse bind matrices share ONE THREE.Skeleton: the renderer then computes and
      // uploads the bone matrices once per frame instead of once per part (Salaza: 10 parts x 649 bones, FPS pass 26/11)
      const shared = [];
      const same = (a, b) => a.bones.length === b.bones.length && a.bones.every((x, i) => x === b.bones[i]) && a.boneInverses.every((x, i) => x.equals(b.boneInverses[i]));
      for (const m of skins) {
        m.removeFromParent(); this.root.add(m); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1);
        let sk = shared.find(s => same(s, m.skeleton)); if (!sk) { sk = m.skeleton; shared.push(sk); }
        m.bindMode = 'detached'; m.bind(sk, I4); m.onBeforeRender = () => { m.matrixWorld.identity(); };
      }
      this.skins = skins;
      this.act = Object.assign({}, ACT, cfg.act || {});
      if (cfg.own) { // the model's own clips drive its own skeleton
        this.src = this.model; this.mixer = new THREE.AnimationMixer(this.model); this.clips = {}; for (const c of parsed.animations) this.clips[c.name] = c;
      } else {      // hidden UAL skeleton with every clip
        // [B] UAL files parsed once; each boss clones only the bone tree (the mannequin mesh of the UAL files is never drawn)
        const a = G.instantiateGLB(bufs['UALg1.glb'], 'bossC:UAL1', { noMesh: true }), b = G.instantiateGLB(bufs['UALg2.glb'], 'bossC:UAL2', { noMesh: true });
        this.src = a.scene; this.src.updateMatrixWorld(true); this.srcBones = {}; this.srcRest = {};
        this.src.traverse(n => { if (n.isBone) { this.srcBones[n.name] = n; this.srcRest[n.name] = { q: n.getWorldQuaternion(new THREE.Quaternion()), p: n.getWorldPosition(new THREE.Vector3()) }; } });
        this.mixer = new THREE.AnimationMixer(this.src); this.clips = {}; for (const c of a.animations.concat(b.animations)) this.clips[c.name] = c;
        this.bindPose();
      }
      this.base = null; this.one = null; this.oneT = 0;
      this.play(this.act.idle); this.mixer.update(0);
      // size (in the bind pose, before the retarget is built, as in the demo): head-to-feet = wanted height (o.height x o.scale)
      this.frame.updateMatrixWorld(true);
      const find = re => Object.values(this.bones).find(x => re.test(x.name)), v = new THREE.Vector3(), yOf = x => x ? x.getWorldPosition(v).y : 0;
      this.headB = find(cfg.head); this.feetB = cfg.feet.map(find);
      this.height = o.height || 2; const want = this.height * (o.scale || 1) * 0.92;
      const hy = yOf(this.headB), fy = Math.min(...this.feetB.map(yOf));
      this.kS = (want - cfg.footH) / Math.max(1e-6, hy - fy); this.model.scale.multiplyScalar(this.kS); this.baseScale = this.kS;
      this.baseY = cfg.footH - fy * this.kS; this.model.position.y = this.baseY; this.frame.updateMatrixWorld(true);
      if (cfg.meshFeet) { // the model's lowest skinned vertex (not its foot bone) stands on footH: Sơn's lich robe hangs 1.7 m below the
        // "Hem" bone and was cut by the floor (user report 26/11). Measured in the model's own space, then the model is re-scaled.
        const inv = this.model.matrixWorld.clone().invert(), w = new THREE.Vector3(); let mn = Infinity;
        for (const m of skins) { const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { m.getVertexPosition(i, w); w.applyMatrix4(inv); if (w.y < mn) mn = w.y; } }
        const hl = this.headB ? this.headB.getWorldPosition(w).applyMatrix4(inv).y : null;
        if (isFinite(mn) && hl != null && hl - mn > 1e-4) {
          const k = (want - cfg.footH) / (hl - mn);                               // model-local units -> metres
          this.kS = k; this.baseScale = k; this.model.scale.setScalar(k);
          this.baseY = cfg.footH - mn * k; this.model.position.y = this.baseY; this.frame.updateMatrixWorld(true);
        }
      }
      if (!cfg.own) { this.rt = new Retarget(this, cfg.map); this.rt.apply(); }
      this.clampB = (cfg.clamp || []).map(([re, r]) => [find(re), r]).filter(x => x[0]);
      if (cfg.beast) {   // limb groups (bones moved rigidly about a pivot) + tail sway, as parry3d Fighter
        this.model.traverse(n => { if (n.isMesh && (/^Icosphere/.test(n.name) || (n.parent && /^Icosphere/.test(n.parent.name)))) n.visible = false; });
        const all = Object.values(this.bones); this.limbs = {}; this.limbA = {}; this.bs = {};
        for (const key in cfg.limbs) { const L = cfg.limbs[key], grp = all.filter(b => L.re.test(b.name)), set = new Set(grp);
          const tops = grp.filter(b => { for (let q = b.parent; q; q = q.parent) if (set.has(q)) return false; return true; }), piv = all.find(b => L.pivot.test(b.name));
          if (tops.length && piv) { this.limbs[key] = { tops, piv, rest: tops.map(b => ({ p: b.position.clone(), q: b.quaternion.clone() })) }; this.limbA[key] = 0; } }
        this.sway = cfg.sway.map(([n, amp, sp, ph]) => this.bones[n] ? { b: this.bones[n], q: this.bones[n].quaternion.clone(), amp, sp, ph } : null).filter(Boolean);
        this.bScale = want / 2.55;   // poses were tuned on a 2.55 m queen
      }
      this.nameTag = G.makeNameTag ? G.makeNameTag(this.name, o.tagColor || '#ffffff') : null;
      if (this.nameTag) { this.nameTag.position.y = want + 0.4; this.root.add(this.nameTag); }
      this.want = want;
      this.update(0, 0);
    }
    bindPose() {
      this.frame.updateMatrixWorld(true);
      const done = new Set(), list = [], depth = b => { let d = 0; for (let q = b.parent; q; q = q.parent) d++; return d; };
      for (const m of this.skins) m.skeleton.bones.forEach((b, i) => { if (!done.has(b)) { done.add(b); list.push([b, m.skeleton.boneInverses[i]]); } });
      list.sort((a, b) => depth(a[0]) - depth(b[0])); const W = new THREE.Matrix4(), L = new THREE.Matrix4(), Ie = new THREE.Matrix4().elements;
      const bogus = inv => inv.elements.every((x, i) => Math.abs(x - Ie[i]) < 1e-4);
      for (const [b, inv] of list) { if (bogus(inv)) continue; b.parent.updateWorldMatrix(true, false); W.copy(this.frame.matrixWorld).multiply(L.copy(inv).invert()); L.copy(b.parent.matrixWorld).invert().multiply(W); L.decompose(b.position, b.quaternion, b.scale); b.updateMatrix(); }
      this.frame.updateMatrixWorld(true);
    }
    action(name) { const c = name && this.clips[name]; return c ? this.mixer.clipAction(c) : null; }
    play(name, fade) {
      const a = this.action(name); if (!a || this.base === a) return;
      a.reset().setLoop(THREE.LoopRepeat).play();
      if (this.base) a.crossFadeFrom(this.base, fade == null ? 0.25 : fade, false);
      this.base = a;
    }
    // [D 09/12] takedown (takedown_d.js): one clip owns the whole body. The base loop and any one-shot fade out (three.js would
    // otherwise average two weight-1 actions 50/50), once() / setPose() are ignored meanwhile, and a defeat does not start the
    // death clip (the knock-down clip ends lying on the floor). holdT = hold that frame (paused). scriptEnd() hands back.
    scriptPlay(name, fade, holdT) {
      const c = this.clips[name]; if (!c) return false;
      const a = this.mixer.clipAction(c), f = fade == null ? 0.1 : fade;
      if (this._script && this._script !== a) this._script.fadeOut(f);
      if (this.one) { this.one.fadeOut(f); this.one = null; }
      if (this.base) { this.base.fadeOut(f); this.base = null; }
      if (this._script !== a) { a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveTimeScale(1); a.setEffectiveWeight(1); a.fadeIn(f).play(); }
      if (holdT != null) { a.paused = true; a.time = Math.min(c.duration * 0.999, holdT); } else a.paused = false;
      this._script = a; return true;
    }
    scriptTime() { return this._script ? this._script.time : -1; }
    scriptEnd(fade) { if (!this._script) return; this._script.fadeOut(fade == null ? 0.25 : fade); this._script = null; }
    once(name, dur) {
      if (this._script) return false;   // [D 09/12] takedown clip owns the body
      const a = this.action(this.clips[name] ? name : this.act[name]); if (!a) return false;
      if (this.one && this.one !== a) this.one.fadeOut(0.1);
      a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveWeight(1);
      if (dur) a.setDuration(dur); a.fadeIn(0.08).play(); this.one = a; this.oneT = dur || a.getClip().duration; return true;
    }
    face(yaw, instant) { this.targetYaw = yaw; if (instant) this.yaw = yaw; }
    trigger(k, d) { d = d || 0.6; this.timers[k] = d; this.timers[k + '_max'] = d;
      if (k === 'shoot' && this._gunShot()) return;   // [D 09/12] gun soldier aiming out of the peek: the clip runs on
      const c = this.act[k]; if (c) this.once(c, Math.max(0.3, d)); }
    // ---- [D 09/12] gun soldiers (see GUN above)
    _gun() {
      if (!GUN.on || this.cfg.own || this.cfg.beast) return null;
      const w = this._armyGun || (this._h1w && this._h1w.name === 'h1_rifle' ? this._h1w : null); if (!w) return null;
      if (!this._gunHands) {
        const R = w.parent, L = Object.values(this.bones).find(b => /(LeftHand|hand_l)(_\d+)?$/.test(b.name));
        this._gunHands = { R, L, base: w.quaternion.clone() };
      }
      return w;
    }
    _gunPeek(k) {
      const c = this.clips.MX_Gun_Peek; if (!c || this._script || !this._gun()) return false;
      const a = this.mixer.clipAction(c), P = GUN.PEEK;
      if (this.one === a && !a.paused && a.time >= P.aim && a.time < P.hold) { a.paused = true; this.oneT = 0.2; return true; }   // still out: aim again
      if (this.one === a && !a.paused) return true;   // going back in: finish it, the next draw starts after
      if (this.one !== a) { if (this.one) this.one.fadeOut(0.15); a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveTimeScale(1); a.setEffectiveWeight(1); a.fadeIn(0.15).play(); this.one = a; }
      a.paused = true; a.time = Math.max(a.time, Math.min(P.aim, Math.max(0, Math.min(1, k || 0)) * P.aim)); this.oneT = 0.2;
      return true;
    }
    _gunShot() {
      const c = this.clips.MX_Gun_Peek, a = c && this.one && this.one.getClip() === c ? this.one : null; if (!a) return false;
      a.paused = false; a.setEffectiveTimeScale(1); this.oneT = c.duration - a.time;   // fire at the aim frame, then lean back in
      return true;
    }
    _gunTurn(sp) {
      const c = this.clips.MX_Gun_Turn;
      if (!c || this.one || this.kneel || sp > 0.2 || this._script || !this._gun()) return;
      if (Math.abs(G.angleDiff(this.yaw, this.targetYaw)) < GUN.TURN_MIN) return;
      this.once('MX_Gun_Turn', GUN.turnDur);
    }
    // after the pose: the body turn of the aiming peek (the clip aims to the side) and the rifle along the hands
    _gunAfter(dt) {
      const one = this.one, cn = one && one.getClip().name, w = cn === 'MX_Gun_Peek' || cn === 'MX_Gun_Turn' ? one.getEffectiveWeight() : 0;
      const P = GUN.PEEK, off = cn === 'MX_Gun_Peek' ? P.yaw * sstep(0.35, 0.85, one.time) * (1 - sstep(P.hold, 2.05, one.time)) * w : 0;
      this._gunYaw = (this._gunYaw || 0) + (off - (this._gunYaw || 0)) * Math.min(1, dt * 12 || 1);
      if (Math.abs(this._gunYaw) > 1e-4) { this.frame.rotation.y = this.yaw + this._gunYaw; this.frame.updateMatrixWorld(true); }
      const gun = (w > 0.01 || this._gunAim) && this._gun(), H = this._gunHands;
      if (!gun) return;
      if (!(w > 0.01) || !H.L) { gun.quaternion.copy(H.base); this._gunAim = false; return; }
      // barrel (the axis the rifle points along in its bind placement) -> right hand to left hand, blended by the clip weight
      gun.quaternion.copy(H.base); gun.updateMatrixWorld(true);
      const ax = gun === this._armyGun ? _ga.set(0, 0, 1) : _ga.set(0, 1, 0);
      gun.getWorldQuaternion(_gq); ax.applyQuaternion(_gq).normalize();
      H.L.getWorldPosition(_gb); H.R.getWorldPosition(_cl); _gb.sub(_cl);
      if (_gb.lengthSq() < 1e-6) return;
      _gq2.setFromUnitVectors(ax, _gb.normalize());
      _gq2.slerp(_gq.identity(), 1 - Math.min(1, w));   // (partial while the clip fades in / out)
      gun.parent.getWorldQuaternion(_gq); const wq = gun.getWorldQuaternion(new THREE.Quaternion()).premultiply(_gq2);
      gun.quaternion.copy(_gq.invert().multiply(wq)); this._gunAim = true;
    }
    setAnim() { }
    // [D 09/12] combat poses (MeleeAction / FightEntity call this EVERY frame). Before: trigger('attack', 0.45) each frame, i.e. the
    // clip was reset to its first frame every frame and the swing never showed. Now the clip is held and scrubbed: attack poses by
    // the measured contact frames (G.ClipPhase), stagger / recoil_* by k. ?oldclips = the old call.
    setPose(name, k, action) {
      if (this._script) return;   // [D 09/12] takedown clip owns the body
      if (name === 'bowDraw' && this._gunPeek(k)) return;   // [D 09/12] gun soldier: lean out and aim
      const CP = G.ClipPhase && G.ClipPhase.on && !this.cfg.beast ? G.ClipPhase : null;
      if (!CP) { if (/slash|overhead|thrust|heavy|lunge|punch/.test(name)) this.trigger('attack', 0.45); else if (name === 'stagger') this.trigger('stagger', 0.5); return; }
      const A = this.act, has = n => !!(n && this.clips[n]);
      // [D 09/12] step 4 (E -> D request): 'stance' (AI watching / waiting to strike) is a locomotion state, not a one-shot:
      // update() plays Sword_Idle standing and the combat walk / strafe clips when moving. ?nonewclips = ignored as before.
      if (name === 'stance') { if (CP.v4) this._stanceT = 0.15; return; }
      let cn = null;
      const mx = CP.mx && CP.MX[name];   // [D 09/12] 4b: Mixamo guard / parry / recoil (?nomixamo = step 4)
      if (mx && has(mx[0])) { this._mxPose(mx, k); return; }
      if (name === 'guard' && CP.v4 && has('Sword_Block')) { cn = 'Sword_Block'; k = 0.45; }   // guard held up (same frame as the player's block)
      if (cn) { /* guard, above */ }
      else if (/^(slashR|heavySlash|punch|attack)$/.test(name)) cn = A.attack;
      else if (/^(slashL|spin|combo)$/.test(name)) cn = has(A.combo) ? A.combo : A.attack;
      else if (/^(overhead|slam)$/.test(name)) cn = has(A.windup) && G.ClipContacts[A.windup] ? A.windup : A.attack;
      else if (name === 'thrust') cn = has(A.punch) ? A.punch : A.attack;
      else if (name === 'lunge') cn = has(A.split) ? A.split : A.attack;
      else if (CP.v4 && name === 'recoil_parried' && has('Recoil_Parried')) cn = 'Recoil_Parried';   // [D 09/12] step 4
      else if (CP.v4 && name === 'recoil_blocked' && has('Recoil_Blocked')) cn = 'Recoil_Blocked';
      else if (CP.v4 && name === 'parry_perfect' && has('Parry_Deflect')) cn = 'Parry_Deflect';
      else if (CP.v4 && name === 'parry_normal' && has('Parry_Guard_Impact')) cn = 'Parry_Guard_Impact';
      else if (CP.v4 && /^dodge[LRB]$/.test(name) && has('Dodge_Step_' + name[5])) cn = 'Dodge_Step_' + name[5];
      else if (name === 'recoil_parried' || name === 'recoil_blocked' || name === 'stagger' || name === 'stagger_long') cn = A.stagger || A.hit;
      else if (/slash|overhead|thrust|heavy|lunge|punch/.test(name)) cn = A.attack;
      if (!has(cn)) { if (name === 'stagger' && !(this.timers.stagger > 0)) this.trigger('stagger', 0.5); return; }
      const r = CP.resolve(cn, k, action, has);
      const clip = r && has(r.clip) ? r.clip : cn, c = this.clips[clip];
      const t = r && has(r.clip) ? r.t : Math.max(0, Math.min(1, k || 0)) * c.duration * 0.999;
      const a = this.mixer.clipAction(c);
      if (this.one !== a) {
        if (this.one) this.one.fadeOut(0.1);
        a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveWeight(1); a.fadeIn(0.08).play(); this.one = a;
      }
      a.paused = true; a.time = Math.min(c.duration * 0.999, t); this.oneT = 0.12;   // held while the pose is driven, fades 0.12 s after
    }
    _mxPose(mx, k) {
      const c = this.clips[mx[0]], a = this.mixer.clipAction(c);
      const t = mx[1] === 'loop' ? this.t % c.duration : Math.min(1, (k || 0) / mx[1]) * c.duration;
      if (this.one !== a) { if (this.one) this.one.fadeOut(0.1); a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.setEffectiveWeight(1); a.fadeIn(0.1).play(); this.one = a; }
      a.paused = true; a.time = Math.min(c.duration * 0.999, t); this.oneT = 0.12;
    }
    // [D 09/12] contract 3.3: heavy hit -> Hit_Heavy, side / back -> Hit_Left / Right / Back (step 4 clips, ?nonewclips = off), else
    // the old hit trigger. (Hit_Knockback is a knock-down: thrown in the air and lying on the floor - not a heavy hit.)
    hitFrom(dir, heavy) {
      const C4 = G.ClipPhase && G.ClipPhase.v4 && !this.cfg.beast;
      const MX = C4 && G.ClipPhase.mx, mxh = !MX ? null : heavy ? 'MX_Hit_Heavy' : !dir || dir === 'front' ? 'MX_Hit_Light' : null;   // [D 09/12] 4b
      const clip = mxh && this.clips[mxh] ? mxh : !C4 ? null : heavy ? 'Hit_Heavy' : { back: 'Hit_Back', left: 'Hit_Left', right: 'Hit_Right' }[dir];
      if (clip && this.clips[clip]) { const d = heavy ? 0.55 : 0.35; this.timers.hit = d; this.timers.hit_max = d; this.once(clip, d); } else this.trigger('hit', 0.35);
    }
    flash() { this.timers.flash = 0.14; }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = v; }
    setScaleMul(k) { this.scaleMul = k; }
    rot() { }
    k(name) { const t = this.timers[name] || 0, m = this.timers[name + '_max'] || 1; return t > 0 ? Math.sin(Math.min(1, 1 - t / m) * Math.PI) : 0; }
    // ---- beast poses (parry3d beastPose, mapped to the game triggers). Angles in radians about the queen's left-right axis: hanging
    // limb negative = forward, up/neck positive = lean forward, jaw positive = open. Then the groups are swung parents first.
    _beast(dt, sp) {
      const Tm = this.timers, t = this.t, br = Math.sin(t * 1.8);
      const T = { up: 0.03 * br, neck: 0.04 * Math.sin(t * 1.1), jaw: 0.06 + 0.03 * br, armR: -0.15 + 0.05 * br, armL: -0.15 - 0.05 * br, foreR: -0.3, foreL: -0.3,
        miniR: -0.3 + 0.1 * Math.sin(t * 2.3), miniL: -0.3 - 0.1 * Math.sin(t * 2.3), legR: 0, legL: 0, shinR: 0, shinL: 0, footR: 0, footL: 0 };
      let drop = 0.02 * br, roll = 0, step = 0, whip = 0, fast = false;
      const pr = k => Tm[k] > 0 ? 1 - Tm[k] / (Tm[k + '_max'] || 1) : -1;
      const pose = (kind, w, hit) => {
        if (kind === 'light') { // claw swipe with a step
          if (!hit) { T.up = -0.25 * w; T.neck = -0.2 * w; T.jaw = 0.35 * w; T.armR = 0.9 * w; T.foreR = -1.2 * w; T.armL = -0.4 * w; T.legR = -0.4 * w; T.shinR = 0.55 * w; T.footR = -0.15 * w; }
          else { T.up = 0.45; T.neck = 0.3; T.jaw = 0.6; T.armR = -1.5; T.foreR = -0.2; T.armL = -0.6; T.legR = -0.45; T.shinR = 0.2; T.legL = 0.3; T.shinL = 0.15; step = 1; }
        } else if (kind === 'heavy') { // crouch, both claws overhead, slam with a tail whip
          whip = 1;
          if (!hit) { drop = 0.22 * w; T.legR = T.legL = -0.45 * w; T.shinR = T.shinL = 0.8 * w; T.footR = T.footL = -0.35 * w; T.up = -0.35 * w; T.neck = -0.25 * w; T.jaw = 0.5 * w; T.armR = T.armL = -2.2 * w; T.foreR = T.foreL = -0.5 * w; }
          else { T.up = 0.55; T.neck = 0.35; T.jaw = 0.8; T.armR = T.armL = -0.8; T.foreR = T.foreL = -0.1; T.legR = -0.3; T.shinR = 0.3; T.legL = 0.2; step = 0.7; }
        } else if (kind === 'charge') { // low charge and bite
          whip = 0.6;
          if (!hit) { drop = 0.2 * w; T.up = 0.2 * w; T.neck = -0.35 * w; T.jaw = 0.95 * w; T.armR = T.armL = 0.7 * w; T.foreR = T.foreL = -0.9 * w; T.legR = T.legL = -0.35 * w; T.shinR = T.shinL = 0.6 * w; T.footR = T.footL = -0.25 * w; }
          else { drop = 0.1; T.up = 0.6; T.neck = 0.4; T.jaw = 0.1; T.armR = T.armL = -1.2; T.foreR = T.foreL = -0.2; T.legR = -0.6; T.shinR = 0.3; T.legL = 0.5; T.shinL = 0.2; step = 1.8; }
        } else { // spit
          if (!hit) { T.up = -0.2 * w; T.neck = -0.45 * w; T.jaw = 0.25 * w; T.armR = T.armL = -0.3 * w; } else { T.up = 0.25; T.neck = 0.4; T.jaw = 1.0; T.armR = T.armL = -0.5; }
        }
        fast = hit;
      };
      const crouch = (d, lean) => { drop = d; T.legR = T.legL = -0.7; T.shinR = T.shinL = 1.25; T.footR = T.footL = -0.5; T.up = lean; T.neck = lean * 0.6; T.armR = T.armL = -0.4; T.foreR = T.foreL = -0.6; };
      let k;
      if (this.defeated) {
        this._deadT = Math.min(1, (this._deadT || 0) + dt / 1.1); const p = this._deadT * this._deadT * (3 - 2 * this._deadT);
        T.legR = T.legL = -0.9 * p; T.shinR = T.shinL = 1.6 * p; T.footR = T.footL = -0.6 * p; T.up = 0.55 * p; T.neck = 0.5 * p; T.jaw = 0.45; T.armR = T.armL = -0.3; T.foreR = T.foreL = -0.2; drop = this.cfg.deadDrop * p; roll = 0.45 * p;
      } else if (Tm.vanish > 0) { crouch(0.35, 0.5); whip = 0.6; }
      else if (Tm.stagger > 0 || Tm.shock > 0) { const f = Math.sin(t * 11); T.up = -0.35 + 0.08 * f; T.neck = -0.3; T.jaw = 0.7; T.armR = -0.5 + 0.3 * f; T.armL = -0.5 - 0.3 * f; T.foreR = T.foreL = -0.7; T.legR = -0.2; T.shinR = 0.4; T.legL = 0.15; T.shinL = 0.1; drop = 0.1; whip = 0.4; }
      else if (Tm.hit > 0) { T.up = -0.18; T.neck = -0.15; T.jaw = 0.4; }
      else if (this.sleeping) { crouch(0.55, 0.65); T.neck = 0.6; T.jaw = 0.02; }
      else if (this.sitting) crouch(0.45, 0.2);
      else if (this.kneel) { crouch(0.4, 0.45); T.jaw = 0.3; }
      else if ((k = pr('attack')) >= 0) pose('light', 1, true);
      else if ((k = pr('punch')) >= 0) pose('light', Math.min(1, k / 0.32), k > 0.4);
      else if ((k = pr('sweep')) >= 0) pose('heavy', 1, true);
      else if ((k = pr('stomp')) >= 0) pose('heavy', Math.min(1, k / 0.28), k > 0.35);
      else if ((k = pr('combo')) >= 0 || (k = pr('split')) >= 0) pose('charge', Math.min(1, k / 0.32), k > 0.4);
      else if ((k = pr('windup')) >= 0) pose('light', Math.min(1, k / 0.8), false);
      else if ((k = pr('cast')) >= 0 || (k = pr('summon')) >= 0) pose('heavy', Math.min(1, k / 0.8), false);
      else if ((k = pr('beam')) >= 0 || (k = pr('throw')) >= 0 || (k = pr('shoot')) >= 0) pose('spit', Math.min(1, k / 0.4), k > 0.5);
      // roar / laugh: head up, jaws wide (also over a sweep)
      if (!this.defeated && (Tm.laugh > 0 || Tm.roar > 0 || Tm.taunt > 0)) { const a = Math.max(this.k('laugh'), this.k('roar'), this.k('taunt')); T.jaw = Math.max(T.jaw, 1.0 * a); T.neck -= 0.45 * a; T.up -= 0.15 * a; T.armR -= 0.4 * a; T.armL -= 0.4 * a; }
      if (!this.defeated) this._deadT = 0;
      // walking: alternate the hips and knees with the distance covered
      if (!this.defeated && !this.sleeping && !this.sitting && sp > 0.2) { this._ph = (this._ph || 0) + dt * Math.min(9, 2.2 + sp * 1.3); const s = Math.sin(this._ph), c = Math.cos(this._ph), a = Math.min(1, sp / 3);
        T.legR += 0.4 * s * a; T.legL -= 0.4 * s * a; T.shinR += 0.45 * Math.max(0, c) * a; T.shinL += 0.45 * Math.max(0, -c) * a; T.armR -= 0.2 * s * a; T.armL += 0.2 * s * a; drop += 0.04 * Math.abs(c) * a; }
      const e = (a, b, r) => a + (b - a) * Math.min(1, dt * r), B = this.bs;
      B.drop = e(B.drop || 0, drop, fast ? 30 : 8); B.roll = e(B.roll || 0, roll, 6); B.step = e(B.step || 0, step, fast ? 30 : 5); B.whip = e(B.whip || 0, whip, 10);
      const s = this.bScale;
      this.model.position.y += -B.drop * s; this.model.position.z = B.step * 0.45 * s; this.model.rotation.x = 0; this.model.rotation.z = B.roll;
      // tail sway (faster and wider in a whip), then the limb groups
      for (const w of this.sway) w.b.quaternion.copy(w.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(this.t * w.sp * (1 + 2 * B.whip) + w.ph) * w.amp * (1 + 3.5 * B.whip)));
      this.frame.updateMatrixWorld(true);
      const rate = Math.min(1, dt * (fast ? 40 : 12)) || 1;
      for (const key in this.limbA) this.limbA[key] += ((T[key] || 0) - this.limbA[key]) * rate;
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(this.frame.getWorldQuaternion(new THREE.Quaternion())).normalize();
      for (const stage of [['up'], ['neck', 'armR', 'armL', 'miniR', 'miniL', 'legR', 'legL'], ['jaw', 'foreR', 'foreL', 'shinR', 'shinL'], ['footR', 'footL']]) {
        for (const key of stage) this._swing(key, this.limbA[key] || 0, ax);
        this.model.updateMatrixWorld(true);
      }
    }
    _swing(key, ang, ax) {
      const L = this.limbs[key]; if (!L || Math.abs(ang) < 1e-3) return;
      const Qa = new THREE.Quaternion().setFromAxisAngle(ax, ang), P = L.piv.getWorldPosition(new THREE.Vector3()), wp = new THREE.Vector3(), wq = new THREE.Quaternion(), pq = new THREE.Quaternion();
      for (const b of L.tops) { b.getWorldPosition(wp); b.getWorldQuaternion(wq); b.parent.getWorldQuaternion(pq);
        wp.sub(P).applyQuaternion(Qa).add(P); b.position.copy(b.parent.worldToLocal(wp)); b.quaternion.copy(pq.invert().multiply(Qa.clone().multiply(wq))); }
    }
    // [D 09/12] step 4: while the AI holds 'stance' -> Sword_Idle standing, Combat_Walk_Fwd/Back / Combat_Strafe_L/R moving
    // (direction of the movement relative to the facing; forward = (sin yaw, cos yaw), left = (cos yaw, -sin yaw)). null = old clips.
    _combatLoco(dt, sp) {
      const p = this.frame.getWorldPosition(_cl), last = this._lastPos || (this._lastPos = p.clone());
      if (dt > 0) { const vx = (p.x - last.x) / dt, vz = (p.z - last.z) / dt, a = Math.min(1, dt / 0.1), v = this._vel || (this._vel = { x: 0, z: 0 });
        if (Math.hypot(vx, vz) < 30) { v.x += (vx - v.x) * a; v.z += (vz - v.z) * a; } }
      last.copy(p);
      if (!(this._stanceT > 0) || this.cfg.beast || !(G.ClipPhase && G.ClipPhase.v4)) return null;
      this._stanceT -= dt;
      const mx = G.ClipPhase.mx;   // [D 09/12] 4b: Mixamo stance / walk / strafe (?nomixamo = step 4)
      if (!(sp > 0.2)) return mx && this.clips.MX_Idle_Loop ? 'MX_Idle_Loop' : this.clips.Sword_Idle ? 'Sword_Idle' : null;
      const v = this._vel, s = Math.sin(this.yaw), c = Math.cos(this.yaw), fwd = v.x * s + v.z * c, left = v.x * c - v.z * s;
      const useSide = this._moveSide ? Math.abs(left) > Math.abs(fwd) * 0.8 : Math.abs(left) > Math.abs(fwd) * 1.25; this._moveSide = useSide;
      const n = useSide ? (left > 0 ? 'Combat_Strafe_L_Loop' : 'Combat_Strafe_R_Loop') : (fwd >= 0 ? 'Combat_Walk_Fwd_Loop' : 'Combat_Walk_Back_Loop');
      if (mx && this.clips['MX_' + n.slice(7)]) return 'MX_' + n.slice(7);
      return this.clips[n] ? n : null;
    }
    update(dt, speed) {
      this.t += dt; for (const k in this.timers) if (!k.endsWith('_max') && this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt);
      if (!this.defeated) this._gunTurn(speed || 0);   // [D 09/12] gun soldier turning in place: clip + slower body turn
      const gt = this.one && this.one.getClip().name === 'MX_Gun_Turn';
      this.yaw += G.angleDiff(this.yaw, this.targetYaw) * Math.min(1, dt * (gt ? GUN.turnRate : 10)); this.frame.rotation.y = this.yaw;
      const sc = this.scaleMul, cur = this._ns == null ? this.frame.scale.x : this._ns, ns = this._ns = cur + (sc - cur) * Math.min(1, dt * 3 || 1);
      // vanish: shrink to nothing over rig.vanishDur (old P2Rig behaviour, part3models.js), for bosses without a vanish clip
      const vk = this.cfg.shrinkVanish && this.timers.vanish > 0 ? Math.max(0.02, this.timers.vanish / (this.vanishDur || 0.6)) : 1;
      this.frame.scale.setScalar(ns * vk);
      if (this.limbs) for (const k in this.limbs) { const L = this.limbs[k]; L.tops.forEach((b, i) => { b.position.copy(L.rest[i].p); b.quaternion.copy(L.rest[i].q); }); }
      const sp = speed || 0, A = this.act;
      if (this._script) { if (this.defeated) this._dead = true; }   // [D 09/12] takedown: no base loop, no death clip (lies where the knock-down ends)
      else if (this.defeated) { if (!this._dead) { this._dead = true; this.once(A.death, 0); } }
      else { if (this._dead && this.one) { this.one.fadeOut(0.2); this.one = null; } this._dead = false;   // revived (cutscene reset)
        const st = this._combatLoco(dt, sp);
        if (this.kneel) this.play(this.clips[A.kneel] ? A.kneel : A.idle, 0.3);
        else if (sp > 4.2 && this.clips[A.run]) this.play(A.run, 0.2);
        else if (st) this.play(st, 0.2);
        else if (sp > 0.2) this.play(A.walk, 0.2);
        else this.play(A.idle, 0.3);
      }
      const mxs = G.ClipPhase && G.ClipPhase.MX_SPEED, bn = this.base && this.base.getClip().name;
      if (this.base && mxs && mxs[bn]) this.base.timeScale = Math.max(0.6, Math.min(1.8, sp / mxs[bn]));   // [D 09/12] 4b
      else if (this.base) this.base.timeScale = sp > 0.2 ? Math.max(0.6, Math.min(1.8, sp / (sp > 4.2 ? 6 : 3))) : 1;
      if (this.one && !this.defeated && (this.oneT -= dt) <= 0) { this.one.fadeOut(0.15); this.one = null; }
      this.mixer.update(dt);
      this.model.position.y = this.baseY; if (this.rt) this.rt.apply(); this.frame.position.y = this.hover;
      // poses the model has no clip for (own-clip bosses): kneel = sink + lean forward; defeat = fall on the back once the clip ends
      const kneelK = this._kk = (this._kk || 0) + ((this.kneel && !this.clips[A.kneel] ? 1 : 0) - (this._kk || 0)) * Math.min(1, dt * 6);
      const fall = this.defeated && this.cfg.own && this.cfg.fallOnDeath !== false ? (this._fallT = (this._fallT || 0) + dt) : (this._fallT = 0);
      const fk = Math.min(1, Math.max(0, (fall - 0.35) * 1.6));
      if (this.limbs) this._beast(dt, sp);
      else { this.model.rotation.x = kneelK * 0.32 - fk * 1.45; this.model.position.y -= kneelK * this.want * 0.12 / Math.max(1e-6, ns) - fk * this.want * 0.3 / Math.max(1e-6, ns); }
      this.frame.updateMatrixWorld(true);
      if (this._armyGun || this._h1w) this._gunAfter(dt);   // [D 09/12] gun soldiers
      // keep head/torso above the floor in lying clips (bones sit at floor level, the mesh has thickness)
      let need = 0; const v = new THREE.Vector3(), fy = this.frame.getWorldPosition(new THREE.Vector3()).y;
      for (const [b, r] of this.clampB) { b.getWorldPosition(v); need = Math.max(need, r * ns - (v.y - fy)); }
      if (need > 0) { this.model.position.y = this.baseY + need / ns; this.frame.updateMatrixWorld(true); }
      if (this.nameTag) this.nameTag.position.y = this.want * ns + 0.4 + this.hover;
      const fl = this.timers.flash > 0;
      if (fl !== this._fl) { this._fl = fl; for (const m of this.mats) if (m.emissive) { if (fl) m.emissive.set('#b01010'); else m.emissive.copy(m.userData.baseEmissive); } }

      if (this.extra) this.extra(this, dt);   // per-boss hook (o.extra), as G.GlbRig
    }
    dispose() {
      this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.src);
      this.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); });   // [B] shared template geometry: dispose is a no-op
      for (const m of this.mats) m.dispose();
      if (this.nameTag && G.disposeNameTag) G.disposeNameTag(this.nameTag);   // [B] CanvasTexture + sprite material leaked
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }
  G.BossRig = BossRig;
  G.BossC = { BOSSES, GUN, ready: n => !!(BOSSES[n] && ready(BOSSES[n])), load: () => Promise.all(['UALg1.glb', 'UALg2.glb', ...new Set(Object.values(BOSSES).map(c => c.file))].map(fetchBuf)) };
  // API for the helper AIs' own files (src/bosses_h1.js, src/bosses_h2.js), loaded AFTER this file:
  //   G.BossC.register(name, cfg)            add a boss config (same fields as BOSSES above; file in maps/bosses/) and start loading it
  //   G.BossC.wrapFactory(fname, name, opt)  G[fname](o) returns new BossRig(name, cfg, opt(o)) once loaded, else the old model
  //   G.BossC.MAP_CC / MAP_MIXAMO / ACT      bone maps and the action -> UAL clip table
  // `new G.GlbRig(name)` also returns the BossRig for every registered name. ?oldboss turns all of it off.
  // [B] ModelCacheB.preload('Gang.glb' | 'MrX_Phase1' | 'UALg1.glb' ...): fetch the file and parse its template (one per frame)
  const regCache = (name, cfg) => {
    const MC = G.ModelCacheB; if (!MC || OFF || MC.off) return;
    const tpl = (f, key) => fetchBuf(f).then(b => MC.defer(() => G.glbTemplate(b, key)));
    MC.register([cfg.file, name], () => Promise.all([tpl(cfg.file, 'bossC:' + cfg.file), ...(cfg.own ? [] : [tpl('UALg1.glb', 'bossC:UAL1'), tpl('UALg2.glb', 'bossC:UAL2')])]));
  };
  if (G.ModelCacheB && !OFF) { G.ModelCacheB.register('UALg1.glb', () => fetchBuf('UALg1.glb').then(b => G.ModelCacheB.defer(() => G.glbTemplate(b, 'bossC:UAL1')))); G.ModelCacheB.register('UALg2.glb', () => fetchBuf('UALg2.glb').then(b => G.ModelCacheB.defer(() => G.glbTemplate(b, 'bossC:UAL2')))); for (const n in BOSSES) regCache(n, BOSSES[n]); }
  Object.assign(G.BossC, { MAP_CC, MAP_MIXAMO, ACT,
    register: (name, cfg) => { BOSSES[name] = cfg; regCache(name, cfg); return OFF ? Promise.resolve() : Promise.all([fetchBuf(cfg.file), ...(cfg.own ? [] : ['UALg1.glb', 'UALg2.glb'].map(fetchBuf))]).catch(e => console.warn('[C] boss model not loaded:', name, e)); },
    wrapFactory: (fname, key, opt) => { if (!OFF) wrapF(fname, key, opt); } });
  function wrapF(fname, key, opt) {
    const orig = G[fname]; if (!orig) { console.warn('[C] wrapFactory: no G.' + fname); return; }
    G[fname] = function (o) {
      const cfg = BOSSES[key];
      if (cfg && ready(cfg)) { try { return new BossRig(key, cfg, opt(o || {})); } catch (e) { console.warn('[C] boss rig failed, old model kept:', key, e); } }
      return orig.apply(this, arguments);
    };
  }

  // -------------------------------------------------------------------------------------------- swap in place of the old models
  if (!OFF && G.GlbRig) {
    const Orig = G.GlbRig;
    G.GlbRig = class GlbRigC extends Orig {
      constructor(name, o) {
        const cfg = BOSSES[name];
        if (cfg && ready(cfg)) { try { return new BossRig(name, cfg, o); } catch (e) { console.warn('[C] boss rig failed, old model kept:', name, e); } }
        super(name, o);
      }
    };
    // factory functions of the procedural bosses (part2models.js / part3models.js are loaded before this file)
    const wrap = wrapF;
    wrap('createLuffyDat', 'LuffyDat', () => ({ name: 'Luffy Đạt', height: 3.8, tagColor: '#ffb35a' }));
    wrap('createZoroP2', 'ZoroP2', o => ({ name: o.name || 'Zoro Sơn — Thức tỉnh', height: o.clone ? 2.2 : 2.5, tagColor: o.tagColor || '#f0a0ff', clone: !!o.clone }));
    wrap('createSalaza', 'Salaza', o => ({ name: o.name || 'Salaza', height: 3.0, tagColor: o.tagColor || '#d070ff' }));
    G.BossC.load().catch(e => console.warn('[C] boss models not loaded:', e));
  }
})();
