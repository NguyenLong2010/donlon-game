// HumanRig — skinned GLB characters (Don, Lon, Nhon, Chon) sharing the Character contract.
// Loaded after glb.js. Models come from G.loadModelFile (fetch) or, once packed, G.MODEL_GLB.
(function () {
  const G = (window.G = window.G || {});
  const fileCache = {};   // name -> parsed {scene, animations, _buf}
  const bufCache = {};    // name -> ArrayBuffer (reparse per rig)

  function b64ToBuf(s) {
    const bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }

  // fetch a .glb and parse it. Cached by name. Embedded base64 (G.MODEL_GLB) wins when present.
  // [B] the file is parsed once: with the model cache the "parsed" object is the shared template (rigs clone it, see cloneParsed);
  // ?nomodelcache keeps the old parse. The parse runs one per frame when G.ModelCacheB is there.
  const NOCACHE = new URLSearchParams(location.search).has('nomodelcache');
  const parseOnce = (name, buf) => {
    const parsed = NOCACHE ? G.parseGLB(buf, name) : G.glbTemplate(buf, name);
    parsed._buf = buf; fileCache[name] = parsed; return parsed;
  };
  const later = fn => (G.ModelCacheB && !NOCACHE ? G.ModelCacheB.defer(fn) : Promise.resolve().then(fn));
  G.loadModelFile = function (name, url) {
    if (fileCache[name]) return Promise.resolve(fileCache[name]);
    if (G.ModelCacheB && !NOCACHE) G.ModelCacheB.register(name, () => G.loadModelFile(name, url));
    if (G.MODEL_GLB && G.MODEL_GLB[name]) {
      const buf = bufCache[name] || (bufCache[name] = b64ToBuf(G.MODEL_GLB[name]));
      return Promise.resolve(parseOnce(name, buf));
    }
    return fetch(url).then(r => { if (!r.ok) throw new Error('model ' + name + ' HTTP ' + r.status); return r.arrayBuffer(); })
      .then(buf => { bufCache[name] = buf; return later(() => fileCache[name] || parseOnce(name, buf)); });
  };
  G.modelReady = name => !!fileCache[name];

  // state -> baked clip (FixAnimSet.cs table). Clips are named after the UAL clip.
  // [D 09/12] step 4: combat clips of pipeline/make_clips.js, used when the model has them and ?nonewclips is not set
  const STATE_CLIP4 = { parry_perfect: 'Parry_Deflect', parry_normal: 'Parry_Guard_Impact', recoil_blocked: 'Recoil_Blocked', recoil_parried: 'Recoil_Parried',
    dodgeL: 'Dodge_Step_L', dodgeR: 'Dodge_Step_R', dodgeB: 'Dodge_Step_B' };
  const HIT4 = { back: 'Hit_Back', left: 'Hit_Left', right: 'Hit_Right' };
  const STATE_CLIP = {
    idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop',
    attack: 'Sword_Attack', punch: 'Punch_Cross',
    slashR: 'Sword_Regular_A', slashL: 'Sword_Regular_B', overhead: 'Sword_Regular_C', heavySlash: 'Sword_Attack',
    thrust: 'Punch_Jab', lunge: 'Sword_Dash', plunge: 'NinjaJump_Land', slam: 'Sword_Regular_C', spin: 'Sword_Regular_Combo',
    throw: 'OverhandThrow', cast: 'Spell_Simple_Shoot', songPulse: 'Spell_Simple_Shoot',
    bowDraw: 'Pistol_Aim_Neutral', reload: 'Pistol_Reload', shoot: 'Pistol_Shoot',
    block: 'Sword_Block', guard: 'Idle_Shield_Loop',
    parry: 'Sword_Block', parry_normal: 'Sword_Block', parry_perfect: 'Melee_Hook', parry_whiff: 'Idle_Shield_Break',
    hit: 'Hit_Chest', stagger: 'Hit_Head', stagger_long: 'Idle_Shield_Break', death: 'Death01',
    dodge: 'Roll', dodgeF: 'Roll', dodgeB: 'Roll', dodgeL: 'Roll', dodgeR: 'Roll',
    jump: 'Jump_Loop', fall: 'Jump_Loop', land: 'Jump_Land',
    sharpen: 'Fixing_Kneeling', finisher: 'Sword_Regular_C',
    recoil_blocked: 'Hit_Chest', recoil_parried: 'Idle_Shield_Break', swordIdle: 'Sword_Idle',   // [D 09/12] contract 3.4 / 3.5 (Hit_Knockback = knock-down, not a recoil)
    dash: 'Sword_Dash', twinStrike: 'Sword_Regular_Combo', overdrive: 'Sword_Heavy_Combo',
    armorActivation: 'Chest_Open', carry: 'Push_Loop',
    talk: 'Idle_Loop', fight: 'Idle_Loop', celebrate: 'Idle_Loop', cheer: 'Idle_Loop', sad: 'Idle_Loop', think: 'Idle_Loop'
  };
  // one-shot triggers that are not also locomotion
  const TRIGGER_CLIP = {
    hit: 'Hit_Chest', attack: 'Sword_Attack', dodge: 'Roll', block: 'Sword_Block', cast: 'Spell_Simple_Shoot',
    shoot: 'Pistol_Shoot', stagger: 'Hit_Head', death: 'Death01'
  };

  const HAND_R = ['RightHand', 'Hand.R', 'hand_r'];
  const HAND_L = ['LeftHand', 'Hand.L', 'hand_l'];

  class HumanRig extends G.GlbRig {
    constructor(modelName, o) {
      o = o || {};
      if (!fileCache[modelName] && !bufCache[modelName]) throw new Error('HumanRig: model not loaded: ' + modelName);
      const real = G.loadP3Model;
      G.loadP3Model = function (n) { if (n === modelName) return cloneParsed(modelName); return real(n); };
      try { super(modelName, o); }
      finally { G.loadP3Model = real; }
      this._human = true;
      this.key = (o.key || modelName).toLowerCase();
      this.state = 'idle';
      this.blocking = false; this.defeated = false; this.kneel = false; this.airborne = false;
      this.songHoaArmor = null;
      this.weaponId = null; this.sword = null; this.shield = null; this.armor = null;
      this._speedAvg = 0; this._poseHold = 0; this._poseAction = null; this._poseName = null;
      // These FBX are authored in centimetres and the rest pose stands ~4.8 m tall.
      // The game's Lôn is 1.8 m (A6_01_MODEL_SCALE.md). Fit once, here.
      this._fitHeight(o.targetHeight || 1.8);
      this.handR = this._bone(HAND_R); this.handL = this._bone(HAND_L);
      this._weaponAnchorR = this._anchor(this.handR);
      this._weaponAnchorL = this._anchor(this.handL);
      // map used by GlbRig.update for idle/walk/run — we drive it ourselves
      this.map = Object.assign({}, STATE_CLIP);
      this.clips = this.clips || {};
    }
    _fitHeight(target) {
      this.inner.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(this.inner);
      const h = box.max.y - box.min.y;
      if (h > 0.01 && target) this.baseScale = target / h;
      this.model.scale.setScalar(this.baseScale);
      this.model.position.y = -box.min.y * this.baseScale;
      this.height = target;
    }
    _bone(names) { for (const n of names) if (this.bones[n]) return this.bones[n]; return null; }
    _anchor(bone) {
      if (!bone) return null;
      const g = new THREE.Group();
      g.name = 'weaponAnchor';
      bone.add(g);
      return g;
    }
    // ---- contract: Character methods the game calls (evidence/GD0/CONTRACT.md) ----
    setAnim(s) { this.state = s || 'idle'; }
    setSword(type) { this._dropWeapon(); if (!type) return; this._hold(this._stoneSword(type)); }
    setWeapon(id) {
      this._dropWeapon(); this.weaponId = id || null;
      if (!id || !G.makeWeaponMesh) return;
      const m = G.makeWeaponMesh(id); if (!m) return;
      this._hold(m);
    }
    setShield(kind) {
      if (this.shield && this.shield.parent) this.shield.parent.remove(this.shield);
      this.shield = null;
      if (!kind || !G.makeShieldMesh || !this._weaponAnchorL) return;
      const s = G.makeShieldMesh(kind === 'diamond');
      s.position.set(-0.05, 0.05, 0.05); s.scale.setScalar(0.5);
      this._weaponAnchorL.add(s); this.shield = s;
    }
    setArmor(kind) {
      // PARTIAL: diamond plate geometry of Character.setArmor is parented to box-rig parts
      // (this.upper / this.legs) that a skinned mesh does not have. Nothing is drawn.
      this._armorKind = kind || null;
    }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = v; }
    trigger(kind, dur) {
      const clip = TRIGGER_CLIP[kind] || STATE_CLIP[kind];
      if (clip && this.clips[clip]) { this.once(clip, dur); return; }
      G.GlbRig.prototype.trigger.call(this, kind, dur);
    }
    // [D 09/12] contract 3.3: directional / heavy hit
    hitFrom(dir, heavy) {
      const C0 = G.ClipPhase && G.ClipPhase.on, C4 = G.ClipPhase && G.ClipPhase.v4, h4 = C4 && HIT4[dir];
      const MX = G.ClipPhase && G.ClipPhase.mx, mxh = !MX ? null : heavy ? 'MX_Hit_Heavy' : !dir || dir === 'front' ? 'MX_Hit_Light' : null;   // [D 09/12] 4b
      if (mxh && this.clips[mxh]) { this.once(mxh, heavy ? 0.55 : 0.35); return; }
      const clip = C4 && heavy && this.clips.Hit_Heavy ? 'Hit_Heavy' : h4 && this.clips[h4] ? h4 : C0 && dir && dir !== 'front' ? 'Hit_Head' : 'Hit_Chest';
      if (this.clips[clip]) this.once(clip, heavy ? 0.55 : 0.35); else this.trigger('hit', 0.35);
    }
    // pose scrub: k in 0..1 maps onto the clip. Holds 0.12s after the last call (same as Character).
    // [D 09/12] attack poses: clip time from the measured contact frames (G.ClipPhase, clip_contacts.js); 3rd arg = the MeleeAction
    setPose(name, k, action) {
      if (G.AnimPriority && !G.AnimPriority.allow(this, name, k)) return false;   // [D 09/12] pose priority (combat-core.js)
      // locomotion is a looping clip, not a scrubbed pose
      if (name === 'idle' || name === 'walk' || name === 'run') {
        if (this._poseAction) { this._poseAction.stop(); this._poseAction = null; this._poseName = null; }
        if (this.base) { this.base.enabled = true; this.base.setEffectiveWeight(1); }
        this._loco = null; this._poseHold = 0; return;
      }
      let clipName = STATE_CLIP[name], at = null;
      const c4 = G.ClipPhase && G.ClipPhase.v4 && STATE_CLIP4[name];   // [D 09/12] step 4 clips (?nonewclips = off)
      if (c4 && this.clips[c4]) clipName = c4;
      const mx = G.ClipPhase && G.ClipPhase.mx && G.ClipPhase.MX[name];   // [D 09/12] 4b: Mixamo guard / parry / recoil / stance (?nomixamo = off)
      if (mx && this.clips[mx[0]]) { clipName = mx[0]; const d = this.clips[clipName].duration; at = mx[1] === 'loop' ? (performance.now() / 1000) % d : Math.min(1, (k || 0) / mx[1]) * d; }
      const r = at == null && clipName && this.clips[clipName] && G.ClipPhase && G.ClipPhase.resolve(clipName, k, action, n => !!this.clips[n]);
      if (r && this.clips[r.clip]) { clipName = r.clip; at = r.t; }
      const clip = clipName && this.clips[clipName];
      if (!clip) { this._poseHold = 0; return; }
      const key = name + '|' + clipName;                    // strike -> *_Rec switch inside one pose starts the new clip
      if (this._poseName !== key) {
        if (this._poseAction) this._poseAction.stop();
        // every other one-shot stays weight 1 from earlier previews and would blend on top
        for (const a0 of this.mixer._actions) if (a0 !== this.base) { a0.enabled = false; a0.setEffectiveWeight(0); }
        const a = this.mixer.clipAction(clip);
        a.enabled = true; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
        a.play(); a.paused = true;
        this._poseAction = a; this._poseName = key;
      }
      const a = this._poseAction;
      a.enabled = true; a.paused = true; a.setEffectiveWeight(1);
      a.time = Math.max(0, Math.min(clip.duration, at != null ? at : (k == null ? 0 : k) * clip.duration));
      if (this.base && this.base !== a) { this.base.setEffectiveWeight(0); this.base.enabled = false; }
      this._poseHold = 0.12;
    }
    update(dt, speed) {
      if (dt > 0 && G.AnimPriority) G.AnimPriority.tick(this);   // [D 09/12] a zero step is a preview scrub, keep the claim
      // smooth speed over 0.1s before picking idle/walk/run
      const sp = speed || 0;
      const a = dt > 0 ? Math.min(1, dt / 0.1) : 1;
      this._speedAvg += (sp - this._speedAvg) * a;
      // dt 0 is a scrub (preview slider). A zero step must not expire the held pose.
      if (dt > 0) this._poseHold -= dt;
      if (this._poseHold <= 0 && this._poseAction) {
        this._poseAction.stop();
        this._poseAction = null; this._poseName = null;
        if (this.base) { this.base.enabled = true; this.base.setEffectiveWeight(1); }
      }
      // pick locomotion only while no pose owns the mixer
      if (!this._poseAction && !this.defeated) {
        const v = this._speedAvg;
        let want = 'idle';
        if (v >= 4.4) want = 'run';
        else if (v <= 3.6 && v >= 0.15) want = 'walk';
        else if (v > 3.6 && v < 4.4) want = (this._loco === 'run') ? 'run' : 'walk';
        else want = 'idle';
        if (this.state === 'talk' && v < 0.15) want = 'idle';
        if (want !== this._loco) { this._loco = want; const clip = STATE_CLIP[want]; this.map[clip] = clip; this.play(clip, 0.2); if (this.base) this.base.setEffectiveWeight(1); }
      }
      if (this.defeated && this._loco !== 'death') { this._loco = 'death'; this.map.Death01 = 'Death01'; this.once('Death01'); }
      G.GlbRig.prototype.update.call(this, dt, 0); // speed 0: parent must not switch clips
    }
    _dropWeapon() {
      if (this.sword && this.sword.parent) this.sword.parent.remove(this.sword);
      this.sword = null;
    }
    _hold(mesh) {
      if (!this._weaponAnchorR) return;
      mesh.scale.setScalar(0.5);
      mesh.rotation.set(Math.PI / 2, 0, 0);
      this._weaponAnchorR.add(mesh); this.sword = mesh;
    }
    _stoneSword(type) {
      const g = new THREE.Group();
      const blade = new THREE.MeshLambertMaterial({ color: type === 'stone' ? '#a9adb3' : type === 'gold' ? '#f2c94c' : '#c49a5e' });
      const hilt = new THREE.MeshLambertMaterial({ color: '#5b3b22' });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.25, 0.04), blade); b.position.y = 0.78; g.add(b);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 4), blade); tip.position.y = 1.49; g.add(tip);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.08), hilt); guard.position.y = 0.14; g.add(guard);
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.06), hilt); grip.position.y = -0.02; g.add(grip);
      return g;
    }
  }

  // parseGLB consumes its buffer and returns live objects, so every rig reparses a slice.
  // glb.js binds a skin with mesh.matrixWorld. That doubles the parent's transform for these
  // character GLBs (bind already in armature space), which threw the body ~50 m up and the
  // limbs hundreds of metres out. Rebind with the identity once, here only.
  function cloneParsed(name) {
    const buf = bufCache[name];
    if (!buf) throw new Error('no buffer for ' + name);
    // [B] clone of the template parsed in loadModelFile (geometry / textures / clips shared); old path = random key + fresh parse
    const parsed = G.instantiateGLB(buf, name, { legacyKey: name + '_' + Math.floor(Math.random() * 1e6) });
    const I = new THREE.Matrix4();
    parsed.scene.traverse(o => {
      if (o.isSkinnedMesh && o.skeleton) o.bind(o.skeleton, I);
    });
    return parsed;
  }

  G.HumanRig = HumanRig;
})();
