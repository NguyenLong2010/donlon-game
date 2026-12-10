// main_c.js — Claude (part C), 26/11/2026. User: "BẠN làm fully đi" — the four friends use their real FaceWrapV2 models everywhere
// (player, party, NPCs, cutscenes, allies) instead of the block bodies of characters.js:
//   Dôn  models/main/Don.glb      (Don_HeadWrapV2_Humanoid.fbx)        Lôn   models/main/Lon.glb (Lon_Face_Humanoid_Staged_V4_claude.fbx)
//   Nhôn models/main/Nhon.glb     (Nhon_HeadWrapV2_Humanoid.fbx)       Chôn  models/main/Chon_P1.glb, 'chon2' = models/main/Chon_P2.glb
// Each GLB carries the 31 Quaternius UAL clips baked by DonLon_Web/pipeline/export_character.py (idle, walk, jog, sword combos, block,
// roll, hit, death, aim, throw, cast...).
// How it fits the game without touching characters.js: G.Character is subclassed. The block body is still built (its joint groups
// upper / head / arms / hands / legs are what weapons, the diamond armour, lonarmor.js and the shield hang on) but its meshes are
// hidden once the GLB is in, and every frame each joint group is pinned to the matching bone of the real skeleton (same offset as in
// the rest pose). State / timers / combat poses (setPose) choose and scrub the UAL clips. Until the GLB has loaded, the block body
// shows. ?blockchars keeps the old block friends.
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('blockchars') || !G.Character) return;
  const FILES = { don: 'models/main/Don.glb', lon: 'models/main/Lon.glb', nhon: 'models/main/Nhon.glb', chon: 'models/main/Chon_P1.glb', chon2: 'models/main/Chon_P2.glb', usrep: 'models/main/Leon.glb' };   // [C] usrep = Leon (Washington's representative), UAL baked by pipeline_C/export_leon.py
  const YAW = { don: Math.PI };   // Don's FBX faces the other way in its rest pose
  const HEIGHT = { usrep: 1.82, don: 1.78, lon: 1.76, nhon: 1.74, chon: 1.78, chon2: 1.8 };
  // combat pose (combat-core.js C.POSES) -> UAL clip, scrubbed by the pose's k (0..1)
  const POSE_CLIP = { stance: 'Idle_Shield_Loop', slashR: 'Sword_Regular_A', slashL: 'Sword_Regular_B', overhead: 'Sword_Regular_C', heavySlash: 'Sword_Attack',
    thrust: 'Punch_Jab', lunge: 'Sword_Dash', slam: 'Sword_Regular_C', spin: 'Sword_Regular_Combo', plunge: 'NinjaJump_Land', throw: 'OverhandThrow',
    bowDraw: 'Pistol_Aim_Neutral', reload: 'Pistol_Reload', parry: 'Sword_Block', stagger: 'Hit_Head', cast: 'Spell_Simple_Shoot',
    dodgeL: 'Roll', dodgeR: 'Roll', dodgeB: 'Roll', dodgeF: 'Roll',
    parry_perfect: 'Melee_Hook', parry_normal: 'Sword_Block', parry_whiff: 'Idle_Shield_Break', finisher: 'Sword_Heavy_Combo', sharpen: 'Fixing_Kneeling', stagger_long: 'Hit_Head', guard: 'Idle_Shield_Loop',   // [C] parry contract of WEB_02_CHUNG §3
    recoil_blocked: 'Hit_Chest', recoil_parried: 'Idle_Shield_Break' };   // [D 09/12] contract 3.4 (attack blocked / parried) without the step-4 clips
  // [D 09/12] step 2 of the combat rework: attack poses follow the measured contact frames (clip_contacts.js G.ClipPhase), the
  // recovery plays the UAL *_Rec clip, Sword_Idle while char.combatStance, Hit_Head for side / back hits. ?oldclips = before.
  // (Hit_Knockback is a knock-down - thrown in the air, lying on the floor - and is NOT used for heavy hits / blocked recoils.)
  const CP = () => G.ClipPhase && G.ClipPhase.on ? G.ClipPhase : null;
  // [D 09/12] step 4: combat clips built by pipeline/make_clips.js (baked into every main GLB). ?nonewclips = step 2 only.
  const POSE_CLIP4 = { parry_perfect: 'Parry_Deflect', parry_normal: 'Parry_Guard_Impact', recoil_blocked: 'Recoil_Blocked', recoil_parried: 'Recoil_Parried',
    dodgeL: 'Dodge_Step_L', dodgeR: 'Dodge_Step_R', dodgeB: 'Dodge_Step_B' };
  const HIT4 = { back: 'Hit_Back', left: 'Hit_Left', right: 'Hit_Right' };
  const SCRIPT_RAMP = 0.28;   // [D 09/12] takedown: seconds the mesh takes to turn into a scripted clip's first pose (see _scriptShift)
  const CP4 = () => G.ClipPhase && G.ClipPhase.v4 ? G.ClipPhase : null;
  // [D 09/12] step 4b: Mixamo clips (MX_*, table in clip_contacts.js). ?nomixamo = step 4 again
  const CPX = () => G.ClipPhase && G.ClipPhase.mx ? G.ClipPhase : null;
  const bufs = {}, loading = {};
  // [D 10/12, user "ý à dùng các model cũ á"] over Wi-Fi / Tailscale one dropped download left the character as the old block body for
  // the whole session (the failed promise was kept). Now: up to 5 tries, 1.5 / 3 / 4.5 / 6 s apart, a fresh copy each retry; if all fail
  // the promise is forgotten, so the next character built from that model tries again. ?noretry = before.
  const RETRY = new URLSearchParams(location.search).has('noretry') ? 0 : 4;
  const getBuf = (key, n) => fetch(FILES[key], n ? { cache: 'reload' } : undefined)
    .then(r => { if (!r.ok) throw new Error(FILES[key] + ' ' + r.status); return r.arrayBuffer(); })
    .catch(e => { if (n >= RETRY) throw e; console.warn('[main_c] retry', key, n + 1, e && e.message); return new Promise(ok => setTimeout(ok, 1500 * (n + 1))).then(() => getBuf(key, n + 1)); });
  const load = key => loading[key] || (loading[key] = getBuf(key, 0).then(b => (bufs[key] = b), e => { delete loading[key]; throw e; }));
  for (const k in FILES) load(k).catch(e => console.warn('[main_c] model not loaded', k, e));
  G.MainC = { FILES, load, ready: k => !!bufs[k] };
  const NOCACHE = new URLSearchParams(location.search).has('nomodelcache');   // [B]
  // [B] ModelCacheB.preload('don' | 'Don.glb' | ...): the buffer is already being fetched above; parse its template (one per frame)
  if (G.ModelCacheB && !G.ModelCacheB.off) for (const k in FILES) G.ModelCacheB.register([k, FILES[k].replace(/^.*\//, '')], () => load(k).then(b => G.ModelCacheB.defer(() => G.glbTemplate(b, 'main_' + k))));
  // [B] armour skin shared by every character of a model: geometry once per source geometry, two shared materials (same shader
  // program: both carry a map, songhoa a 1x1 white one) so switching diamond <-> Song Hỏa is a material swap, no needsUpdate
  let SUIT_MATS = null, SUIT_DIA = null;
  const suitMats = () => {
    if (SUIT_MATS) return SUIT_MATS;
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.colorSpace = THREE.SRGBColorSpace; white.needsUpdate = true; white.userData.cached = true;
    return (SUIT_MATS = {
      songhoa: new THREE.MeshLambertMaterial({ color: '#193b51', map: white, emissive: '#06121c', emissiveIntensity: 1 }),
      diamond: new THREE.MeshLambertMaterial({ color: '#ffffff', map: white, emissive: '#0f4a47', emissiveIntensity: 0.35 })
    });
  };

  const Base = G.Character;
  const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  class MainChar extends Base {
    constructor(key, opts) {
      super(key, opts);
      this._mergeC = true;                                   // chars_c.js: do not merge the block meshes, they get hidden
      this.realKey = key; this.real = null;
      this._blockMeshes = []; this.model.traverse(o => { if (o.isMesh) this._blockMeshes.push(o); });   // the block body only (built by characters.js just now)
      if (bufs[key]) this._attach(); else load(key).then(() => { if (!this._disposed) this._attach(); }).catch(() => {});
    }
    _attach() {
      const parsed = G.instantiateGLB(bufs[this.realKey], 'main_' + this.realKey, { legacyKey: 'main_' + this.realKey });   // [B] clone of the once-parsed template (was parseGLB + slice(0) per character); ?nomodelcache = old
      const I = new THREE.Matrix4(); const skins = [];
      parsed.scene.traverse(o => { if (o.isSkinnedMesh && o.skeleton) { o.bind(o.skeleton, I); o.frustumCulled = false; skins.push(o); } if (o.isMesh) o.castShadow = false; });
      // fit: height of the bind-pose mesh -> HEIGHT, feet on y = 0
      const holder = new THREE.Group(), fit = new THREE.Group(); holder.add(fit); fit.add(parsed.scene);
      parsed.scene.updateMatrixWorld(true);
      const box = new THREE.Box3(); for (const s of skins) box.expandByObject(s, true);
      const k = (HEIGHT[this.realKey] || 1.78) / Math.max(0.01, box.max.y - box.min.y);
      fit.scale.setScalar(k); fit.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
      if (YAW[this.realKey]) { holder.remove(fit); const turn = new THREE.Group(); turn.rotation.y = YAW[this.realKey]; turn.add(fit); holder.add(turn); }
      this.root.add(holder);
      const bones = {}; parsed.scene.traverse(o => { if (o.isBone) bones[o.name] = o; });
      // Leon's rig uses its own bone names: give the standard names the pins use
      if (this.realKey === 'usrep') {
        const raw = Object.values(bones), find = re => raw.find(b => re.test(b.name));
        const A = { Hips: /^root[ _]hips_\d+$/, Chest: /^spine[ _]upper_\d+$/, Neck: /^head[ _]neck[ _]lower_\d+$/, Head: /^head_\d+$/ };
        for (const [side, s2] of [['Left', 'left'], ['Right', 'right']]) Object.assign(A, { [side + 'UpperArm']: new RegExp('^arm[ _]' + s2 + '[ _]upperarm_[0-9]+$'), [side + 'LowerArm']: new RegExp('^arm[ _]' + s2 + '[ _]forearm_[0-9]+$'),
          [side + 'Hand']: new RegExp('^arm[ _]' + s2 + '[ _]wrist_[0-9]+$'), [side + 'UpperLeg']: new RegExp('^leg[ _]' + s2 + '[ _]thigh_[0-9]+$'), [side + 'LowerLeg']: new RegExp('^leg[ _]' + s2 + '[ _]knee_[0-9]+$'), [side + 'Foot']: new RegExp('^leg[ _]' + s2 + '[ _]ankle_[0-9]+$') });
        for (const k in A) { const b = find(A[k]); if (b) bones[k] = b; }
      }
      this.real = { holder, fit, scene: parsed.scene, skins, bones, mixer: new THREE.AnimationMixer(parsed.scene), clips: {}, cur: null, curName: '', k };
      for (const c of parsed.animations) this.real.clips[c.name] = c;
      // hide the block body that exists now (later weapons / armour / shield stay visible); the head hat accessories too:
      // the FaceWrapV2 heads have their own hair and face
      for (const o of this._blockMeshes) o.visible = false;
      for (const m of skins) for (const mat of [].concat(m.material)) { if (mat.emissive) this.mats.push(mat); }
      this._play('Idle_Loop', 0);
      // Pins. Every block joint group (its origin = the block joint) is put on the matching real joint, in the model's orientation,
      // shrunk by (real segment length / block segment length) so the block-sized armour of characters.js / lonarmor.js fits the real
      // body. The block arm and leg are one rigid piece each, the real ones bend: parts below the elbow / knee are moved onto extra
      // forearm / shin anchors (see _split). Weapons sit at the hand bone at block scale.
      this.root.updateMatrixWorld(true); holder.updateMatrixWorld(true);
      const pin = this._pins = [], wp = n => bones[n].getWorldPosition(new THREE.Vector3()), MS = this.model.getWorldScale(new THREE.Vector3()).x;
      this.model.matrixWorld.decompose(_p, _q, _s); const mq = _q.clone();
      const seg = (a, b) => wp(a).distanceTo(wp(b));
      const add = (group, boneName, origin, s, parentGroup) => {
        const b = bones[boneName]; if (!group || !b) return;
        const want = new THREE.Matrix4().compose(origin, mq, new THREE.Vector3(MS * s, MS * s, MS * s));
        pin.push({ group, bone: b, off: new THREE.Matrix4().copy(b.matrixWorld).invert().multiply(want) });
        if (parentGroup && group.parent !== parentGroup) parentGroup.add(group);
        group.matrixAutoUpdate = false;
      };
      const B = n => !!bones[n], bh = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * MS;       // block segment length in metres
      const box2 = new THREE.Box3(); for (const s of skins) box2.expandByObject(s, true);
      add(this.upper, 'Chest', wp('Hips'), (wp('Neck').y - wp('Hips').y) / bh([0, 1.5], [0, 2.8]));
      add(this.head, 'Head', wp('Head'), Math.min(1, (box2.max.y - wp('Head').y) / bh([0, 2.8], [0, 3.66])));
      // arms[1] holds the weapon in characters.js -> the real RIGHT arm (UAL sword clips swing the right hand); arms[0] = left
      this._fore = []; this._shin = [];
      for (const [i, side] of [[1, 'Right'], [0, 'Left']]) {
        const s = i ? 1 : -1, A = this.arms[i];
        add(A, side + 'UpperArm', wp(side + 'UpperArm'), seg(side + 'UpperArm', side + 'LowerArm') / bh([0.45, 2.45], [0.64, 2.0]));
        const F = new THREE.Group(); F.name = 'foreC'; this.model.add(F);
        add(F, side + 'LowerArm', wp(side + 'LowerArm'), seg(side + 'LowerArm', side + 'Hand') / bh([0.64, 2.0], [0.7, 1.5]));
        this._fore[i] = { F, cut: 2.0 - 2.45 + 0.08, dx: s * (0.64 - 0.45), dy: 2.0 - 2.45 };
        add(A.userData.hand, side + 'Hand', wp(side + 'Hand'), 1);
      }
      for (const [i, side] of [[0, 'Right'], [1, 'Left']]) {
        const s = i ? 1 : -1, L = this.legs[i];
        add(L, side + 'UpperLeg', wp(side + 'UpperLeg'), seg(side + 'UpperLeg', side + 'LowerLeg') / bh([0.23, 1.5], [0.25, 0.88]));
        const K = new THREE.Group(); K.name = 'shinC'; this.model.add(K);
        add(K, side + 'LowerLeg', wp(side + 'LowerLeg'), seg(side + 'LowerLeg', side + 'Foot') / bh([0.25, 0.88], [0.26, 0.17]));
        this._shin[i] = { F: K, cut: 0.88 - 1.5 + 0.12, dx: s * 0.02, dy: 0.88 - 1.5 };
      }
      // the hand pins must be updated after their arm (they are its children)
      pin.sort((a, b) => (a.group === this.upper ? 0 : a.group.parent === this.upper || a.group.name === 'foreC' ? 1 : 2) - (b.group === this.upper ? 0 : b.group.parent === this.upper || b.group.name === 'foreC' ? 1 : 2));
      this._suitPrep();   // [B]
    }
    // [C] user "giáp bị lỗi khi mặc / vẫn hở": the block armour plates leave gaps on a real body. Under them the body itself gets an
    // armour skin: a copy of the skinned body (head and neck left out, by skin weight) pushed 1.2 cm outwards along the normals, drawn
    // with the diamond texture (diamond armour) or Song Hỏa navy (lonarmor.js). It is skinned to the same skeleton, so it bends exactly.
    // [B] same armour skin, built once per model (cached on the source geometry) and with two shared pre-made materials
    _suit(kind) {
      if (NOCACHE) return this._suitOld(kind);
      const R = this.real; if (!R || (!kind && !R.suit)) return;
      const MT = suitMats();
      if (!R.suit) {
        R.suit = []; const I = new THREE.Matrix4();
        for (const sm of R.skins) {
          const g = sm.geometry, P = g.attributes.position, N = g.attributes.normal, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
          if (!P || !N || !SI || !SW) continue;
          const ck = g.userData.suitC; let geo = ck && ck.k === R.k ? ck.geo : null;
          if (!geo) {
            const head = new Set(); sm.skeleton.bones.forEach((b, i) => { if (/Head|Neck|Eye|Jaw|Hair/i.test(b.name)) head.add(i); });
            const n = P.count, keep = new Uint8Array(n), d = 0.012 / (R.k || 1), np = new Float32Array(n * 3);
            for (let v = 0; v < n; v++) {
              let hw = 0; for (let c = 0; c < 4; c++) if (head.has(SI.getComponent(v, c))) hw += SW.getComponent(v, c);
              keep[v] = hw < 0.25 ? 1 : 0;
              np[v * 3] = P.getX(v) + N.getX(v) * d; np[v * 3 + 1] = P.getY(v) + N.getY(v) * d; np[v * 3 + 2] = P.getZ(v) + N.getZ(v) * d;
            }
            const src = g.index ? g.index.array : null, cnt = src ? src.length : n, idx = [];
            for (let t = 0; t < cnt; t += 3) { const a = src ? src[t] : t, b = src ? src[t + 1] : t + 1, c = src ? src[t + 2] : t + 2; if (keep[a] && keep[b] && keep[c]) idx.push(a, b, c); }
            geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.BufferAttribute(np, 3)); geo.setAttribute('normal', N);
            if (g.attributes.uv) geo.setAttribute('uv', g.attributes.uv);
            geo.setAttribute('skinIndex', SI); geo.setAttribute('skinWeight', SW); geo.setIndex(idx);
            geo.computeBoundingSphere();
            geo.userData.shared = true; geo.userData.realDispose = geo.dispose; geo.dispose = function () { };   // shared by every character of this model
            (g.userData.deps || (g.userData.deps = [])).push(geo); g.userData.suitC = { k: R.k, geo };   // released with the template (glb.js)
          }
          const m = new THREE.SkinnedMesh(geo, MT.songhoa);
          m.bind(sm.skeleton, I); m.frustumCulled = false; m.name = 'armourSkinC'; m.visible = false; sm.parent.add(m); R.suit.push(m);
        }
      }
      for (const m of R.suit) {
        m.visible = !!kind;
        if (!kind || m.userData.kind === kind) continue;
        m.userData.kind = kind;
        if (kind === 'diamond' && !SUIT_DIA) {
          const src = this.armor && this.armor.find(o => o.material && o.material.map);
          if (src) { const t = src.material.map.clone(); t.needsUpdate = true; t.repeat.set(10, 10); t.userData.cached = true; SUIT_DIA = t; MT.diamond.map = t; MT.diamond.needsUpdate = true; }
        }
        m.material = kind === 'diamond' ? MT.diamond : MT.songhoa;
      }
    }
    // [B] suit skins built as soon as the model is in (hidden), so equipping armour mid-fight neither loops over every vertex nor compiles
    _suitPrep() { if (!NOCACHE && this.real) { try { this._suit('songhoa'); this._suit(null); } catch (e) { console.warn('[B] suit prep failed', e); } } }
    _suitOld(kind) {
      const R = this.real; if (!R || (!kind && !R.suit)) return;
      if (!R.suit) {
        R.suit = []; const I = new THREE.Matrix4();
        for (const sm of R.skins) {
          const g = sm.geometry, P = g.attributes.position, N = g.attributes.normal, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
          if (!P || !N || !SI || !SW) continue;
          const head = new Set(); sm.skeleton.bones.forEach((b, i) => { if (/Head|Neck|Eye|Jaw|Hair/i.test(b.name)) head.add(i); });
          const n = P.count, keep = new Uint8Array(n), d = 0.012 / (R.k || 1), np = new Float32Array(n * 3);
          for (let v = 0; v < n; v++) {
            let hw = 0; for (let c = 0; c < 4; c++) if (head.has(SI.getComponent(v, c))) hw += SW.getComponent(v, c);
            keep[v] = hw < 0.25 ? 1 : 0;
            np[v * 3] = P.getX(v) + N.getX(v) * d; np[v * 3 + 1] = P.getY(v) + N.getY(v) * d; np[v * 3 + 2] = P.getZ(v) + N.getZ(v) * d;
          }
          const src = g.index ? g.index.array : null, cnt = src ? src.length : n, idx = [];
          for (let t = 0; t < cnt; t += 3) { const a = src ? src[t] : t, b = src ? src[t + 1] : t + 1, c = src ? src[t + 2] : t + 2; if (keep[a] && keep[b] && keep[c]) idx.push(a, b, c); }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(np, 3)); geo.setAttribute('normal', N);
          if (g.attributes.uv) geo.setAttribute('uv', g.attributes.uv);
          geo.setAttribute('skinIndex', SI); geo.setAttribute('skinWeight', SW); geo.setIndex(idx);
          const m = new THREE.SkinnedMesh(geo, new THREE.MeshLambertMaterial({ color: '#ffffff' }));
          m.bind(sm.skeleton, I); m.frustumCulled = false; m.name = 'armourSkinC'; sm.parent.add(m); R.suit.push(m);
        }
      }
      for (const m of R.suit) {
        m.visible = !!kind;
        if (!kind || m.userData.kind === kind) continue;
        m.userData.kind = kind; const mat = m.material;
        if (kind === 'diamond') {
          const src = this.armor && this.armor.find(o => o.material && o.material.map);
          if (src && !mat.userData.dia) { const t = src.material.map.clone(); t.needsUpdate = true; t.repeat.set(10, 10); mat.userData.dia = t; }
          mat.map = mat.userData.dia || null; mat.color.set('#ffffff'); mat.emissive.set('#0f4a47'); mat.emissiveIntensity = 0.35;
        } else { mat.map = null; mat.color.set('#193b51'); mat.emissive.set('#06121c'); mat.emissiveIntensity = 1; }
        mat.needsUpdate = true;
      }
    }
    // move armour parts that hang below the elbow / knee of the rigid block limb onto the forearm / shin anchor (once per part)
    _split() {
      const go = (G0, info, skip) => {
        for (const o of G0.children.slice()) {
          if (o === skip || o.userData.splitC || this._blockMeshes.includes(o)) continue;
          o.userData.splitC = true;
          if (o.position.y < info.cut) { o.position.x -= info.dx; o.position.y -= info.dy; info.F.add(o); }
        }
      };
      for (let i = 0; i < 2; i++) { go(this.arms[i], this._fore[i], this.arms[i].userData.hand); go(this.legs[i], this._shin[i]); }
    }
    _play(name, fade, scrubK) {
      const R = this.real, clip = R.clips[name] || R.clips.Idle_Loop; if (!clip) return;
      let a = R.mixer.clipAction(clip);
      if (R.cur !== a) {
        a.reset(); a.enabled = true; a.setEffectiveWeight(1);
        if (R.cur && fade > 0) { a.play(); R.cur.crossFadeTo(a, fade, false); } else { if (R.cur) R.cur.stop(); a.play(); }
        R.cur = a; R.curName = clip.name;
      }
      if (scrubK != null) { a.paused = true; a.time = G.clamp(scrubK, 0, 0.999) * clip.duration; } else a.paused = false;
      const once = /Death|Hit_|Roll|Jump_Land|NinjaJump|Sword_|Punch|OverhandThrow|Spell_Simple_Shoot|Pistol_Shoot|Pistol_Reload|Melee_Hook|Chest_Open|Shield_OneShot|Combat_Turn|Dodge_Step|Parry_|Recoil_|MX_Turn|MX_Block_Raise|MX_Block_Impact/.test(clip.name) && !/Loop|Sword_Idle/.test(clip.name);   // [D 09/12] Sword_Idle loops
      a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = once;
      return a;
    }
    // [D 09/12] takedown (takedown_d.js): one clip plays once at x1 and overrides the usual clip choice. Its root motion (the Hips
    // moving on the floor plane) is taken OUT of the mesh every frame (holder shifted back by the same amount) and handed to the
    // caller through rootCurve() / scriptTime(), which moves the body (player.pos) by it. So the motion is applied exactly once:
    // never animation + code together (no double travel, no foot sliding). When the clip ends, scriptStop(fade) blends back to
    // the normal clips while the holder shift fades out with the clip's weight (mesh stays where the body is).
    scriptPlay(name, fade) {
      const R = this.real, clip = R && R.clips[name]; if (!clip) return false;
      const curve = this.rootCurve(name); if (!curve) return false;
      const a = R.mixer.clipAction(clip), f = fade == null ? 0.1 : fade;
      a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.setEffectiveTimeScale(1); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
      if (R.cur && R.cur !== a && f > 0) { a.play(); R.cur.crossFadeTo(a, f, false); } else { if (R.cur && R.cur !== a) R.cur.stop(); a.play(); }
      // faceStart: the clip's first pose is turned this much from the idle pose (Mixamo kicks start in a side stance: Chapa about 100 deg).
      // The mesh turns into it over SCRIPT_RAMP s instead of snapping (see _scriptShift); the body is not touched.
      R.cur = a; R.curName = name; R.script = { name, a, curve, end: false, turnIn: Math.abs(curve.faceStart || 0) > 0.05 ? curve.faceStart : 0 };
      return true;
    }
    scriptTime() { const S = this.real && this.real.script; return S ? S.a.time : -1; }
    scriptStop(fade) {
      const R = this.real, S = R && R.script; if (!S || S.end) return;
      S.end = true; S.fade = fade == null ? 0.25 : fade;
      // the body takes the clip's final facing at once; the mesh is turned back by the same angle and that fades with the clip's
      // weight, so the hips keep facing the same way through the blend (no 100-degree swivel of the feet back to the old facing)
      // faceEnd = where the last pose really faces relative to the idle pose (absolute, not "turned since the first frame": the first
      // frame itself is already turned, so the relative angle left Chapa 160 deg off at the end)
      const turn = Math.abs(S.curve.faceEnd || 0) > 0.05 && S.a.time >= S.curve.dur * 0.95 ? S.curve.faceEnd : 0;   // (aborted mid-clip: no turn)
      S.turnOff = -turn; if (turn) this.face(this.yaw + turn, true);
      const [name, k] = this._choose(0); this._play(name, S.fade, k);   // cross-fade from the held last frame to the normal clip
      return turn;   // the caller turns its own facing (player.bodyYaw) by this
    }
    // Hips track of a clip in the holder's own frame (60 samples / s), sampled once per model + clip with a temporary mixer
    // (the real mixer rewrites every bone on its next update, the same frame). x/z = floor plane, foot = lowest ankle height.
    rootCurve(name) {
      const R = this.real, clip = R && R.clips[name], H = R && R.bones.Hips; if (!clip || !H) return null;
      const cache = MainChar._curves || (MainChar._curves = new WeakMap());
      let byModel = cache.get(clip); if (byModel && byModel[this.realKey]) return byModel[this.realKey];
      const tmp = new THREE.AnimationMixer(R.scene), a = tmp.clipAction(clip);
      a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play();   // a looping action wraps t = duration back to frame 0
      const n = Math.max(2, Math.ceil(clip.duration * 60) + 1), hx = new Float32Array(n), hz = new Float32Array(n), fy = new Float32Array(n);
      const LF = R.bones.LeftFoot, RF = R.bones.RightFoot, feet = { Left: [], Right: [] }, inv = new THREE.Matrix4(), v = new THREE.Vector3();
      const hp = R.holder.position.clone(); R.holder.position.set(0, 0, 0); R.holder.updateMatrixWorld(true);
      inv.copy(R.holder.matrixWorld).invert();
      for (let i = 0; i < n; i++) {
        tmp.setTime(Math.min(clip.duration * 0.9999, i / 60)); R.scene.updateMatrixWorld(true);
        H.getWorldPosition(v).applyMatrix4(inv); hx[i] = v.x; hz[i] = v.z;
        let lo = 1e9;
        for (const [side, B] of [['Left', LF], ['Right', RF]]) { if (!B) continue; B.getWorldPosition(v).applyMatrix4(inv); feet[side].push(v.clone()); lo = Math.min(lo, v.y); }
        fy[i] = lo === 1e9 ? 0 : lo;
      }
      // facing change over the clip (line between the thighs; Chapa-Giratoria ends turned ~-104 deg, Flying Kick ~-31 deg)
      const legYaw = (t, asIs) => {   // asIs: the pose is already set (the idle reference)
        const L = R.bones.LeftUpperLeg, Rr = R.bones.RightUpperLeg; if (!L || !Rr) return 0;
        if (!asIs) tmp.setTime(t); R.scene.updateMatrixWorld(true);
        const a1 = L.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv), b1 = Rr.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        return Math.atan2(b1.x - a1.x, b1.z - a1.z);
      };
      const turn = G.angleDiff ? G.angleDiff(legYaw(0), legYaw(clip.duration * 0.9999)) : 0;
      // facing of the first / last pose relative to the idle pose (same thigh line, holder frame): absolute, see scriptPlay / scriptStop
      let faceStart = 0, faceEnd = 0;
      if (G.angleDiff && R.clips.Idle_Loop) {
        const t2 = new THREE.AnimationMixer(R.scene), ia = t2.clipAction(R.clips.Idle_Loop); ia.play(); t2.setTime(0);
        const ref = legYaw(0, true); ia.stop(); t2.uncacheRoot(R.scene);
        faceStart = G.angleDiff(ref, legYaw(0)); faceEnd = G.angleDiff(ref, legYaw(clip.duration * 0.9999));   // angleDiff(a, b) = b - a, wrapped
      }
      a.stop(); tmp.uncacheRoot(R.scene); R.holder.position.copy(hp); R.holder.updateMatrixWorld(true);
      // [D 09/12, user "Sửa Kicking"] a clip whose first pose faces away from the stand pose (Kicking -46 deg, Chapa ~161 deg) made the
      // mesh whirl into it at the start (the cross-fade between two poses that far apart flips the hips, 47 deg / 132 deg in one frame).
      // The clip itself is turned once (Hips position + rotation tracks, about the vertical through the holder origin) so its first pose
      // faces like the stand pose; then the curve is measured again. The takedown plan reads the kick line from this curve, so the foot
      // still meets the target.
      if (Math.abs(faceStart) > 0.05 && !(clip.userData && clip.userData.tdAligned) && this._alignClip(clip, -faceStart)) {
        if (byModel) delete byModel[this.realKey];
        return this.rootCurve(name);
      }
      // [D 10/12, user "khảo sát kĩ rồi sửa" (Chapa)] a clip whose first frame stands far from the model origin (Chapa-Giratoria: 1.56 m)
      // jumped 1.5 m sideways for one frame when it started: _scriptShift moves the mesh back by that offset at once, while the
      // cross-fade still shows mostly the previous clip (hips at the origin). The clip is moved once (Hips position track, floor plane)
      // so its first frame stands on the origin; then the curve is measured again (o ~ 0, nothing to undo at the start).
      if (Math.hypot(hx[0], hz[0]) > 0.1 && !(clip.userData && clip.userData.tdCentered) && this._shiftClip(clip, -hx[0], -hz[0])) {
        if (byModel) delete byModel[this.realKey];
        return this.rootCurve(name);
      }
      // the curve is stored relative to the hips of the FIRST frame (origin = where the body stands when the clip starts). Chapa-Giratoria
      // starts 1.54 m away from the model origin: with the raw coordinates the mesh stood 1.5 m off the body for the whole clip and slid
      // back at the end. o = that first-frame offset (the mesh is pinned onto the body by it, see _scriptShift).
      const ox = hx[0], oz = hz[0];
      for (let i = 0; i < n; i++) { hx[i] -= ox; hz[i] -= oz; }
      for (const sd of ['Left', 'Right']) for (const v of feet[sd]) { v.x -= ox; v.z -= oz; }
      // hips at a time, foot positions and the in-air flag (lowest ankle clearly above where it stands at the start)
      const c = { name, dur: clip.duration, n, hx, hz, fy, feet, ground: fy[0], turn, faceStart, faceEnd, o: { x: ox, z: oz },
        at(t) { const f = Math.max(0, Math.min(n - 1, t * 60)), i = Math.min(n - 2, Math.floor(f)), u = f - i; return { x: hx[i] + (hx[i + 1] - hx[i]) * u, z: hz[i] + (hz[i + 1] - hz[i]) * u }; },
        foot(side, t) { const L = feet[side]; if (!L || !L.length) return null; const i = Math.max(0, Math.min(L.length - 1, Math.round(t * 60))); return L[i]; },
        air(i) { return fy[i] > fy[0] + 0.1; } };
      if (!byModel) cache.set(clip, byModel = {}); byModel[this.realKey] = c;
      return c;
    }
    // turn a clip's Hips tracks by ang (rad) about the vertical axis through the holder origin (holder frame). The Hips' parent is
    // static, so in its own space the turn is the fixed transform A = Mp^-1 * Ry * Mp: positions p' = A p, rotations q' = qA q.
    // Done once per clip object (clip.userData.tdAligned); the values are changed in place, so actions already made keep working.
    // [D 10/12, user "khảo sát kĩ rồi sửa" (Chapa)] the bone that carries the body in a clip: Hips, or the animated bone(s) above it.
    // The UAL rig is Root > Body > Hips and the retargeted Mixamo clips put the root travel and the facing in BODY (Chapa: Body starts
    // at 1.56 m off and turned ~150 deg; Root is constant in every clip). The old code turned the Hips in the frame of Body's CURRENT
    // (idle) pose: wrong frame, the hips ended up 1.5 m off the body. Climb while the parent moves in this clip (or holds another
    // value than its current one); the parent of the result is still, so one fixed frame change is exact.
    _moverOf(clip) {
      const R = this.real, H = R && R.bones.Hips; if (!H) return null;
      const sn = s => THREE.PropertyBinding.sanitizeNodeName(s);
      const own = node => clip.tracks.filter(t => { const p = THREE.PropertyBinding.parseTrackName(t.name); return sn(p.nodeName) === sn(node.name) && (p.propertyName === 'position' || p.propertyName === 'quaternion'); });
      const moves = node => own(node).some(t => {
        const k = t.getValueSize(), V = t.values, cur = (/position$/.test(t.name) ? node.position : node.quaternion).toArray();
        for (let j = 0; j < k; j++) if (Math.abs(V[j] - cur[j]) > 1e-3) return true;
        for (let i = k; i < V.length; i++) if (Math.abs(V[i] - V[i % k]) > 1e-4) return true;
        return false; });
      let N = H; while (N.parent && N.parent.isBone && moves(N.parent)) N = N.parent;
      return { node: N, tracks: own(N) };
    }
    // apply a holder-frame transform M (a turn about the vertical through the holder origin, or a move on the floor) to a clip: on the
    // tracks of the bone that carries the body (_moverOf). Its parent is still, so in the parent's space the change is the fixed
    // A = Mp^-1 * M * Mp: positions p' = A p, rotations q' = qA q. In place (actions already made keep working).
    _xformClip(clip, M) {
      const R = this.real, mv = this._moverOf(clip), par = mv && mv.node.parent; if (!par || !mv.tracks.length) return false;
      const hp = R.holder.position.clone(), hr = R.holder.rotation.y; R.holder.position.set(0, 0, 0); R.holder.rotation.y = 0; R.holder.updateMatrixWorld(true);
      const Mp = new THREE.Matrix4().copy(R.holder.matrixWorld).invert().multiply(par.matrixWorld);
      R.holder.position.copy(hp); R.holder.rotation.y = hr; R.holder.updateMatrixWorld(true);
      const A = new THREE.Matrix4().copy(Mp).invert().multiply(M).multiply(Mp);
      const qA = new THREE.Quaternion(), tA = new THREE.Vector3(), sA = new THREE.Vector3(); A.decompose(tA, qA, sA);
      const v = new THREE.Vector3(), q = new THREE.Quaternion();
      for (const t of mv.tracks) {
        const V = t.values;
        if (/position$/.test(t.name)) for (let i = 0; i < V.length; i += 3) { v.fromArray(V, i).applyMatrix4(A); v.toArray(V, i); }
        else for (let i = 0; i < V.length; i += 4) { q.fromArray(V, i).premultiply(qA).normalize(); q.toArray(V, i); }
      }
      clip.userData = clip.userData || {}; clip.userData.tdBone = mv.node.name;
      return true;
    }
    // turn a clip by ang (rad) about the vertical through the holder origin; once per clip object (clip.userData.tdAligned)
    _alignClip(clip, ang) {
      if (!this._xformClip(clip, new THREE.Matrix4().makeRotationY(ang))) return false;
      clip.userData.tdAligned = ang; return true;
    }
    // move a clip by (dx, dz) on the floor plane of the holder frame; once per clip object (clip.userData.tdCentered)
    _shiftClip(clip, dx, dz) {
      if (!this._xformClip(clip, new THREE.Matrix4().makeTranslation(dx, 0, dz))) return false;
      clip.userData.tdCentered = [dx, dz]; return true;
    }
    // holder shift that keeps the clip's own root travel out of the mesh (holder frame -> root frame: turned by holder.rotation.y)
    _scriptShift() {
      const R = this.real, S = R.script; if (!S) { return; }
      let w = S.end ? S.a.getEffectiveWeight() : 1;
      if (S.end && (!S.a.enabled || w <= 1e-3)) { R.holder.position.x = 0; R.holder.position.z = 0; R.script = null; return; }
      // [D 09/12] three.js averages the poses by the TOTAL weight of the active actions: when the next clip comes in at full weight
      // (an in-place turn right after the scene) the kick's real share of the pose is w / total, not w. The shift used w and the hips
      // jumped 0.86 m at the end of the Flying Kick, then slid back.
      if (S.end) {
        const M = R.mixer, acts = M._actions || [], nA = M._nActiveActions != null ? M._nActiveActions : acts.length;
        let sum = 0; for (let i = 0; i < nA; i++) { const x = acts[i]; if (x && x.enabled) sum += x.getEffectiveWeight(); }
        if (sum > 1) w = w / sum;
      }
      if (S.end && S.turnOff) R.holder.rotation.y += S.turnOff * w;
      // turn-in: the clip's first pose is faceStart off the idle pose; the mesh is turned back by it and eases into the clip's own
      // facing over SCRIPT_RAMP s (a quick pivot into the stance instead of a snap). The hips stay exactly where they would be without
      // it (the extra turn is about the hips, not about the body origin), so root motion and the contact point do not change.
      const k = S.turnIn ? Math.min(1, S.a.time / SCRIPT_RAMP) : 1, cc = S.turnIn ? -S.turnIn * (1 - k * k * (3 - 2 * k)) * w : 0;
      const p = S.curve.at(S.a.time), o = S.curve.o || { x: 0, z: 0 }, ry = R.holder.rotation.y + cc;   // ry = facing incl. the turn-in
      R.holder.rotation.y = ry;
      // the hips (holder frame, absolute = relative curve + first-frame offset) are pinned onto the body origin: no root motion in the
      // mesh (the body carries it), no first-frame offset, and the turn-in is a twist about the hips
      const ax = p.x + o.x, az = p.z + o.z, c1 = Math.cos(ry), s1 = Math.sin(ry);
      R.holder.position.x = -w * (ax * c1 + az * s1); R.holder.position.z = -w * (-ax * s1 + az * c1);
    }
    // [D 09/12] step 4: fighting = combatStance (E sets it for the player) or the 'fight' state (allies / party in a fight)
    _combat() { return !!this.combatStance || this.state === 'fight'; }
    // [D 09/12] step 4: where the body moves relative to where it faces (combat walk / strafe) and in-place turns
    _track(dt) {
      if (!(dt > 0)) return;
      const p = this.root.getWorldPosition(_p), last = this._lastPos || (this._lastPos = p.clone());
      const vx = (p.x - last.x) / dt, vz = (p.z - last.z) / dt; last.copy(p);
      const a = Math.min(1, dt / 0.1), v = this._vel || (this._vel = { x: 0, z: 0 });
      if (Math.hypot(vx, vz) < 30) { v.x += (vx - v.x) * a; v.z += (vz - v.z) * a; }     // ignore teleports
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), fwd = v.x * s + v.z * c, left = v.x * c - v.z * s;   // yaw 0 faces +Z, its left is +X
      const af = Math.abs(fwd), al = Math.abs(left), side = this._moveSide;
      // hysteresis: the current direction is kept until the other axis is clearly stronger
      const useSide = side ? al > af * 0.8 : al > af * 1.25; this._moveSide = useSide;
      this._moveClip = useSide ? (left > 0 ? 'Combat_Strafe_L_Loop' : 'Combat_Strafe_R_Loop') : (fwd >= 0 ? 'Combat_Walk_Fwd_Loop' : 'Combat_Walk_Back_Loop');
      const mx = CPX() && this.real && this.real.clips['MX_' + this._moveClip.slice(7)] ? 'MX_' + this._moveClip.slice(7) : null;   // [D 09/12] 4b
      if (mx) this._moveClip = mx;
      this._blockAge = this.blocking ? (this._blockAge || 0) + dt : 0;
      // in-place turn: standing, fighting, the body yaw swinging faster than ~140 deg/s
      const dy = this._lastYaw == null ? 0 : G.angleDiff(this._lastYaw, this.yaw) / dt; this._lastYaw = this.yaw;
      this._turnT = Math.max(0, (this._turnT || 0) - dt);
      if (!(this._turnT > 0) && Math.abs(dy) > 2.4 && (this.speed || 0) < 0.35 && this._combat() && !(this.pose && this._poseT > 0)) {
        this._turnT = 0.4; this._turnClip = dy > 0 ? 'Combat_Turn_L' : 'Combat_Turn_R';
        if (CPX() && this.real && this.real.clips['MX' + this._turnClip.slice(6)]) { this._turnClip = 'MX' + this._turnClip.slice(6); this._turnT = 0.55; }   // played x1.6
      }
    }
    _choose(dt) {
      const T = this.timers, sp = this.speed || 0;
      if (this.defeated) return ['Death01'];
      // [C] Song Hỏa armour skills (lonarmor.js timers) move the whole body too, not only the armour parts
      const AT = this.songHoaArmor && this.songHoaArmor.timers;
      if (AT) {
        const k = (n, d) => 1 - AT[n] / d;
        if (AT.overdrive > 0) return ['Sword_Heavy_Combo', k('overdrive', 1.35)];
        if (AT.twinStrike > 0) return ['Sword_Regular_Combo', k('twinStrike', 0.78)];
        if (AT.songPulse > 0) return ['Spell_Simple_Shoot', k('songPulse', 0.6)];
        if (AT.armorActivation > 0) return ['Chest_Open', k('armorActivation', 1.25)];
        if (AT.guard > 0 && !(this.speed > 0.35)) return ['Idle_Shield_Loop'];
      }
      const cp = CP(), cp4 = CP4(), cpx = CPX(), clips = this.real.clips;
      if (this.pose && this._poseT > 0) {
        const mx = cpx && cpx.MX[this.pose.name];   // [D 09/12] 4b: Mixamo guard / parry / recoil / stance
        if (mx && clips[mx[0]]) return mx[1] === 'loop' ? [mx[0]] : [mx[0], Math.min(0.999, (this.pose.k || 0) / mx[1])];
        const c4 = cp4 && POSE_CLIP4[this.pose.name];
        if (c4 && clips[c4]) return [c4, this.pose.k];
        const cn = POSE_CLIP[this.pose.name] || 'Idle_Loop';
        const r = cp && clips[cn] && cp.resolve(cn, this.pose.k, this.pose.action, n => !!clips[n]);
        if (r && clips[r.clip]) return [r.clip, r.t / clips[r.clip].duration];
        return [clips[cn] ? cn : (/^recoil_/.test(this.pose.name) ? 'Hit_Head' : cn), this.pose.k];
      }
      if (T.hit > 0) {
        if (cpx && this._hitHeavy && clips.MX_Hit_Heavy) return ['MX_Hit_Heavy'];   // [D 09/12] 4b (side / back stay step 4)
        if (cpx && !this._hitHeavy && (!this._hitDir || this._hitDir === 'front') && clips.MX_Hit_Light) return ['MX_Hit_Light'];
        if (cp4 && this._hitHeavy && clips.Hit_Heavy) return ['Hit_Heavy'];
        const h4 = cp4 && HIT4[this._hitDir]; if (h4 && clips[h4]) return [h4];
        if (cp && this._hitDir && this._hitDir !== 'front') return ['Hit_Head'];   // only two light hit clips in UAL: head snap for back / side
        return ['Hit_Chest'];
      }
      if (cp4 && this._turnT > 0 && clips[this._turnClip]) return [this._turnClip];
      if (T.dodge > 0) return ['Roll'];
      if (T.attack > 0) return ['Sword_Attack', 0.25 + 0.75 * (1 - T.attack / 0.32)];
      if (T.windup > 0) return ['Sword_Attack', 0.25 * (1 - T.windup / 0.45)];
      if (T.shoot > 0) return ['Pistol_Shoot'];
      if (this.aiming) return ['Pistol_Aim_Neutral'];
      if (T.cast > 0) return ['Spell_Simple_Shoot'];
      if (this.blocking && cpx && clips.MX_Block_Idle_Loop) return this._blockAge < 0.3 && clips.MX_Block_Raise ? ['MX_Block_Raise', this._blockAge / 0.3] : ['MX_Block_Idle_Loop'];   // [D 09/12] 4b: shield snaps up, then held
      if (this.blocking) return ['Sword_Block', 0.45];
      if (this.kneel) return ['Fixing_Kneeling'];
      if (this.airborne) return ['Jump_Loop'];
      if (sp > 4.6) return ['Jog_Fwd_Loop'];
      if (sp > 0.35 && cp4 && this._combat() && this._moveClip && clips[this._moveClip]) return [this._moveClip];   // [D 09/12] step 4
      if (sp > 0.35) return ['Walk_Loop'];
      if (cpx && this._combat() && clips.MX_Idle_Loop) return ['MX_Idle_Loop'];   // [D 09/12] 4b: combat stance (player flag or 'fight' state)
      if (cp && this.combatStance && clips.Sword_Idle) return ['Sword_Idle'];   // [D 09/12] contract 3.5 (E sets the flag)
      if (this.state === 'fight') return ['Idle_Shield_Loop'];
      return ['Idle_Loop'];
    }
    update(dt, speed) {
      super.update(dt, speed);                               // timers, yaw, combat pose bookkeeping, flash, block joints (ignored)
      const R = this.real; if (!R) return;
      for (const o of this._blockMeshes) o.visible = false;   // lonarmor.js restores head parts it hid; keep the block body hidden
      this._split();
      this._suit(this.songHoaArmor ? 'songhoa' : this.armor && this.armor.length ? 'diamond' : null);
      this._track(dt);
      const SC = R.script && !R.script.end;   // [D 09/12] takedown clip playing: it owns the body (see scriptPlay)
      const [name, k] = SC ? [R.script.name, null] : this._choose(dt);
      const a = SC ? null : this._play(name, k != null ? 0.08 : 0.18, k);
      if (a && !a.paused) a.timeScale =/^MX_Turn/.test(name) ? 1.6 : G.ClipPhase && G.ClipPhase.MX_SPEED && G.ClipPhase.MX_SPEED[name] ? G.clamp((this.speed || 0) / G.ClipPhase.MX_SPEED[name], 0.6, 1.8) : name === 'Walk_Loop' || /^Combat_(Walk|Strafe)/.test(name) ? G.clamp((this.speed || 0) / 1.6, 0.6, 1.8) : name === 'Jog_Fwd_Loop' ? G.clamp((this.speed || 0) / 5, 0.8, 1.5) : 1;
      R.mixer.update(dt);
      // same yaw / spin / hop as the block model; the defeat fall is the Death01 clip
      R.holder.rotation.y = this.model.rotation.y; R.holder.position.y = this.defeated ? 0 : this.model.position.y;
      if (R.script) this._scriptShift();   // [D 09/12] takedown root motion out of the mesh
      R.holder.updateMatrixWorld(true);
      // pin the block joint groups (weapons, armour, shield, Song Hỏa parts) onto the real bones
      this.model.updateWorldMatrix(true, false);
      for (const P of this._pins) {
        _m.copy(P.bone.matrixWorld).multiply(P.off);                       // wanted world matrix
        _m2.copy(P.group.parent.matrixWorld).invert().multiply(_m);        // -> local
        P.group.matrix.copy(_m2); P.group.matrixWorld.copy(_m); P.group.matrixWorldNeedsUpdate = true;
        P.group.updateMatrixWorld(true);
      }
    }
    dispose() {
      this._disposed = true;
      if (this.real) { this.real.mixer.stopAllAction(); this.real.holder.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); }
      return super.dispose();
    }
  }
  const MAIN = new Set(Object.keys(FILES));
  // the five friends become MainChar wherever they are made (new G.Character(id), G.createDon/Lon/Nhon/Chon, story / part3 / part4 / allies)
  const C2 = function (key, opts) {
    if (MAIN.has(key) && !(opts && (opts.override || opts.lod === 'low'))) return new MainChar(key, opts);
    return new Base(key, opts);
  };
  C2.prototype = Base.prototype; Object.setPrototypeOf(C2, Base);   // instanceof G.Character and later prototype patches still work
  G.Character = C2; G.MainChar = MainChar;
  G.createUSRep = o => new C2('usrep', o);   // [C] Leon everywhere the US representative / generals / officer appear
  for (const [fn, key] of [['createDon', 'don'], ['createLon', 'lon'], ['createNhon', 'nhon'], ['createChon', 'chon']]) G[fn] = o => new C2(key, o);
})();
