// npc_a.js — [A] ordinary villagers on the user's rigged GLBs (WEB-02 task C→A, section 2).
// Loaded after glb.js, humanrig.js and characters.js. Don, Lon, Nhon, Chon, Hanh, Phuc, usrep and the
// bosses are untouched: only G.createVillager is replaced, and only when the model has loaded.
// ?blocknpc on the URL keeps the old block villager.
(function () {
  'use strict';
  const OFF = new URLSearchParams(location.search).has('blocknpc');
  const NOCACHE = new URLSearchParams(location.search).has('nomodelcache');   // [B]
  const HEIGHT = 1.8;

  // Measured from the files (Box3, identity rebind, idle pose). Each entry: file, clip map, yaw fix so the
  // nose points +z (the game drives yaw with atan2(dx, dz)), and the coat material name when one exists.
  // Anne and Shaun carry a weapon in the bind pose, which a height fit would shrink; they are fitted to the
  // body height of the same rig family instead (Farmer / WomanC are 1.80–1.82).
  const MODELS = [
    { key: 'npc_farmer', file: '/game/models/npc_farmer.glb', clips: { idle: 'CharacterArmature|Idle', walk: 'CharacterArmature|Walk', run: 'CharacterArmature|Run' }, yaw: 0 /* [C] was Math.PI: these Quaternius files already face +z, villagers turned their backs to the player (user 26/11) */, coat: ['Brown', 'Brown2'] },
    { key: 'npc_anne', file: '/game/models/npc_anne.glb', clips: { idle: 'CharacterArmature|CharacterArmature|CharacterArmature|Idle|CharacterArmature|Idle', walk: 'CharacterArmature|CharacterArmature|CharacterArmature|Walk|CharacterArmature|Walk', run: 'CharacterArmature|CharacterArmature|CharacterArmature|Run|CharacterArmature|Run' }, yaw: 0 /* [C] was Math.PI: these Quaternius files already face +z, villagers turned their backs to the player (user 26/11) */, bodyHeight: 1.81 },
    { key: 'npc_shaun', file: '/game/models/npc_shaun.glb', clips: { idle: 'CharacterArmature|Idle', walk: 'CharacterArmature|Walk', run: 'CharacterArmature|Run' }, yaw: 0 /* [C] was Math.PI: these Quaternius files already face +z, villagers turned their backs to the player (user 26/11) */, bodyHeight: 1.81 },
    { key: 'npc_womanb', file: '/game/models/npc_womanb.glb', clips: { idle: 'Armature|Idle', walk: 'Armature|Walking', run: 'Armature|Running' }, yaw: 0 /* [C] was Math.PI (faced away) */ },
    { key: 'npc_womanc', file: '/game/models/npc_womanc.glb', clips: { idle: 'CharacterArmature|Idle', walk: 'CharacterArmature|Walk', run: 'CharacterArmature|Run' }, yaw: 0 /* [C] was Math.PI: these Quaternius files already face +z, villagers turned their backs to the player (user 26/11) */, coat: ['Red'] },
    { key: 'npc_human', file: '/game/models/npc_human.glb', clips: { idle: 'Human Armature|Idle', walk: 'Human Armature|Walk', run: 'Human Armature|Run' }, yaw: 0 }
  ];

  const ready = {};
  function preload() {
    if (OFF || !G.loadModelFile) return;
    for (const m of MODELS) G.loadModelFile(m.key, m.file).then(p => { ready[m.key] = p; }).catch(e => console.warn('[A] npc model failed', m.key, e));
  }

  // glb.js binds a skin with mesh.matrixWorld, which doubles the parent scale of these files (the same fix
  // humanrig.js cloneParsed applies). There is no SkeletonUtils in this three.js build, so each villager
  // reparses its own slice of the cached buffer.
  function instance(key) {
    const buf = ready[key] && ready[key]._buf;
    if (!buf || !G.parseGLB) return null;
    // [B] clone of the template parsed in G.loadModelFile (shared geometry / textures / clips); ?nomodelcache = fresh parse, random key
    const parsed = G.instantiateGLB(buf, key, { legacyKey: key + '_' + Math.floor(Math.random() * 1e9) });
    const I = new THREE.Matrix4();
    parsed.scene.traverse(o => { if (o.isSkinnedMesh && o.skeleton) o.bind(o.skeleton, I); });
    return parsed;
  }

  class NpcRig extends G.GlbRig {
    constructor(spec, o) {
      const real = G.loadP3Model;
      G.loadP3Model = function (n) { if (n === spec.key) return instance(spec.key); return real(n); };
      try { super(spec.key, { name: o.name, clips: spec.clips, tagColor: o.tagColor }); }
      finally { G.loadP3Model = real; }
      this._npc = true;
      this.key = 'villager';
      this.state = 'idle';
      this.blocking = false; this.defeated = false; this.kneel = false; this.airborne = false;
      this.songHoaArmor = null; this.weaponId = null; this.sword = null; this.shield = null; this.armor = null;
      this._speedAvg = 0; this._fit(spec);
      this.model.rotation.y = spec.yaw || 0;   // nose toward +z; GlbRig.update overwrites this every frame, restored in our update
      this._yawFix = spec.yaw || 0;
      if (o.color && spec.coat) this._tintCoat(spec.coat, o.color);
    }
    _fit(spec) {
      this.inner.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(this.inner);
      const h = spec.bodyHeight || (box.max.y - box.min.y);
      if (h > 0.01) this.baseScale = HEIGHT / h;
      this.model.scale.setScalar(this.baseScale);
      this.model.position.y = -box.min.y * this.baseScale;
      this.height = HEIGHT;
      if (this.nameTag) this.nameTag.position.y = HEIGHT + 0.4;
    }
    // only materials named as the coat are recoloured, and only their flat colour; the texture stays
    _tintCoat(names, color) {
      const want = new Set(names);
      this.inner.traverse(o => {
        if (!o.material || !want.has(o.material.name)) return;
        const src = Array.isArray(o.material) ? o.material : [o.material];
        // [B] with the model cache this villager already owns its material copies: recolour them in place (was one more clone per villager)
        if (!NOCACHE) { for (const m of src) { m.color.set(color); if (!m.userData.baseEmissive) m.userData.baseEmissive = m.emissive ? m.emissive.clone() : new THREE.Color(0); } return; }
        const made = src.map(m => { const c = m.clone(); c.color = new THREE.Color(color); c.userData.baseEmissive = c.emissive ? c.emissive.clone() : new THREE.Color(0); return c; });
        o.material = made.length === 1 ? made[0] : made;
        this.mats.delete(src[0]); for (const c of made) this.mats.add(c);
      });
    }
    // ---- Character contract (evidence/GD0/CONTRACT.md). Poses these GLBs have no clip for are ignored. ----
    setAnim(s) { this.state = s || 'idle'; }
    setSword() { }
    setWeapon() { }
    setShield() { }
    setArmor() { }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = v; }
    trigger(kind, dur) { if (kind && this.map[kind] && this.clips[this.map[kind]]) this.once(this.map[kind], dur); }
    setPose() { }
    flash() { this.timers.flash = 0.14; }
    face(yaw, instant) { this.targetYaw = yaw; if (instant) this.yaw = yaw; }
    update(dt, speed) {
      const sp = speed || 0, a = dt > 0 ? Math.min(1, dt / 0.1) : 1;
      this._speedAvg += (sp - this._speedAvg) * a;
      const v = this._speedAvg;
      let want = 'idle';
      if (v >= 4.4) want = 'run';
      else if (v >= 0.15) want = 'walk';
      if (this.state === 'talk' && v < 0.15) want = 'idle';
      if (this.defeated) want = 'idle';
      if (want !== this._loco) { this._loco = want; this.play(this.map[want], 0.2); }
      G.GlbRig.prototype.update.call(this, dt, 0);
      this.model.rotation.y = this.yaw + this._yawFix;
    }
    dispose() { G.GlbRig.prototype.dispose.call(this); }
  }

  const blockVillager = G.createVillager;
  G.createVillager = function (name, color, skin, o) {
    o = o || {};
    if (OFF || !G.GlbRig) return blockVillager(name, color, skin, o);
    const R = G.rng(name.length * 131 + (o.seed || 0));
    const order = MODELS.map((m, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    for (const i of order) { const spec = MODELS[i]; if (ready[spec.key] && spec.key !== 'npc_human') return new NpcRig(spec, { name, color, tagColor: o.tagColor }); }   // [C] npc_human (Quaternius Animated Human) is a bare grey mannequin: not used for villagers (user report 26/11)
    return blockVillager(name, color, skin, o);
  };
  G._npcBlock = blockVillager;

  preload();
})();
