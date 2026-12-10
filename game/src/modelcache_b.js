// modelcache_b.js — [B] 09/12 (Đợt 3, AUDIT_LAG phần B). G.ModelCacheB: one place to load / prepare / free character models.
// The cache itself lives in glb.js (G.glbTemplate = parse a GLB once, G.cloneGLB = instance sharing geometry / textures / clips).
// This file is the API that story / cutscene code calls so no model is parsed, compiled or uploaded in the middle of a scene:
//   preload(keys)                 Promise  fetch + parse (template only, no instance) the named models, one per frame
//   prebuild(kind, n, opts)       Promise  build n hidden spare rigs of a kind (not in any scene); take(kind) hands one out
//   warm(renderer, camera, scene) Promise  compile shaders + upload textures of every template / spare rig (yields between steps)
//   release(keepKeys)             void     free templates / spare rigs that are not in keepKeys (GPU + JS memory)
//   stats()                       { templates, instances, textures, ... }
// ?nomodelcache turns the whole thing off (every function resolves at once, the old per-rig parse is used).
'use strict';
(function () {
  const QS = new URLSearchParams(location.search), OFF = QS.has('nomodelcache');
  const norm = s => String(s).toLowerCase().replace(/\.glb$/, '');
  const loaders = new Map();   // normalized alias -> { fn, p }   (registered by the module that knows where the file is)
  const kinds = new Map();     // normalized kind  -> { files, make(opts) }
  const pool = new Map();      // normalized kind  -> [rig]       (hidden spare rigs, not in any scene)
  const variants = new Map();  // template key -> throw-away clone whose materials keep the "brightened" shader program alive
  const warned = new Set();
  const warn = (k, e) => { if (warned.has(k)) return; warned.add(k); console.warn('[B] ModelCacheB:', k, e || ''); };
  const nextFrame = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; if (typeof requestAnimationFrame === 'function') requestAnimationFrame(f); setTimeout(f, 60); });
  // heavy synchronous steps (parse a template, build a rig) run one per frame, never two in the same frame
  let chain = Promise.resolve();
  const defer = fn => { const p = chain.then(nextFrame).then(fn); chain = p.catch(() => { }); return p; };

  function loadKey(key) {
    const e = loaders.get(norm(key));
    if (e) return e.p || (e.p = Promise.resolve().then(e.fn).catch(err => { e.p = null; warn('load ' + key, err); }));
    if (G.hasP3Model && G.hasP3Model(key)) return defer(() => G.p3Template(key));
    warn('unknown model key ' + key); return Promise.resolve();
  }

  const API = {
    off: OFF,
    // module hooks --------------------------------------------------------------------------------------------------
    // register(names, fn): fn() fetches the file(s) and builds the template(s) (use ModelCacheB.defer for the parse); called once
    register(names, fn) { const e = { fn, p: null }; for (const n of [].concat(names)) loaders.set(norm(n), e); },
    // defineKind(kind, files, make): `make(opts)` builds one rig of this kind (what prebuild stores and take hands out)
    defineKind(kind, files, make) { kinds.set(norm(kind), { files: [].concat(files || []), make }); },
    defer,
    // public API ----------------------------------------------------------------------------------------------------
    async preload(keys) {
      if (OFF) return;
      const list = [].concat(keys || []).filter(Boolean);
      await Promise.all(list.map(loadKey));
    },
    async prebuild(kind, n, opts) {
      if (OFF) return;
      n = n == null ? 1 : n;
      const kk = norm(kind); let k = kinds.get(kk);
      if (!k) {   // a boss / embedded model name: new G.GlbRig(name, opts) (BossRig when the file is loaded)
        const B = G.BossC && G.BossC.BOSSES && G.BossC.BOSSES[kind];
        if (B) k = { files: [B.file].concat(B.own ? [] : ['UALg1.glb', 'UALg2.glb']), make: o => new G.GlbRig(kind, o) };
        else if (G.hasP3Model && G.hasP3Model(kind)) k = { files: [kind], make: o => new G.GlbRig(kind, o) };
        else if (/^main:/.test(kk) && G.Character) { const id = kk.slice(5); k = { files: [id], make: o => new G.Character(id, o) }; }
      }
      if (!k) { warn('unknown kind ' + kind); return; }
      await API.preload(k.files);
      let arr = pool.get(kk); if (!arr) pool.set(kk, arr = []);
      while (arr.length < n) {
        const ok = await defer(() => {
          try { const r = k.make(opts || {}); if (r && r.root) { r.root.position.set(0, -500, 0); r._poolB = kk; arr.push(r); } return !!r; }
          catch (e) { warn('prebuild ' + kind, e); return false; }
        });
        if (!ok) break;
      }
    },
    // a spare rig made by prebuild (or null). The caller owns it: set its position, add it to the scene, dispose it later.
    take(kind) { const arr = pool.get(norm(kind)); const r = arr && arr.pop(); if (r && r.root) r.root.position.set(0, 0, 0); return r || null; },
    async warm(renderer, camera, scene) {
      if (OFF || !renderer) return;
      if (G.glbTexturesReady) await G.glbTexturesReady();
      const roots = (G.glbTemplateRoots ? G.glbTemplateRoots() : []);
      for (const arr of pool.values()) for (const r of arr) if (r.root) roots.push(r.root);
      const comp = (renderer.compileAsync ? o => renderer.compileAsync(o, camera, scene) : o => { renderer.compile(o, camera, scene); return Promise.resolve(); });
      for (const o of roots) {
        try { await comp(o); } catch (e) { warn('warm compile', e); }
        await nextFrame();
      }
      // rigs made with `brighten` give every textured material emissiveMap = map, which is another shader program than the plain
      // template: compile that variant from throw-away clones so the first brightened rig does not compile mid-scene
      if (!G.glbUnifyEmissive && G.glbTemplateList) {
        for (const t of G.glbTemplateList()) {
          let any = false; const c = G.cloneGLB(t);
          c.scene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.map && !m.emissiveMap) { m.emissiveMap = m.map; any = true; } });
          if (any) { try { await comp(c.scene); } catch (e) { warn('warm brighten', e); } await nextFrame(); variants.set(t.key, c.scene); }   // kept alive on purpose: disposing would drop the compiled program
        }
      }
      if (renderer.initTexture) {
        let i = 0;
        for (const t of G.glbTemplateTextures ? G.glbTemplateTextures() : []) {
          if (!t.image) continue;
          try { renderer.initTexture(t); } catch (e) { warn('warm texture', e); }
          if (++i % 2 === 0) await nextFrame();
        }
      }
    },
    release(keepKeys) {
      if (OFF) return;
      const keep = [].concat(keepKeys || []).map(norm);
      const kept = key => { const k = norm(key); return keep.some(x => k === x || k.endsWith(':' + x) || k.endsWith('_' + x)); };
      for (const [kk, arr] of [...pool]) {
        if (keep.includes(kk)) continue;
        for (const r of arr) { try { if (r.dispose) r.dispose(); } catch (e) { warn('release rig', e); } }
        pool.delete(kk);
      }
      for (const key of G.glbTemplateKeys ? G.glbTemplateKeys() : []) if (!kept(key)) {
        const v = variants.get(key); if (v) { v.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) m.dispose(); }); variants.delete(key); }
        G.releaseGLBTemplate(key);
      }
    },
    stats() {
      let instances = 0; for (const arr of pool.values()) instances += arr.length;
      const s = G.glbTemplateStats ? G.glbTemplateStats() : { templates: 0, textures: 0 };
      return Object.assign({}, s, { templates: s.templates, instances, textures: s.textures, off: OFF });
    }
  };
  G.ModelCacheB = API;

  // ready-made kinds for the cutscene actors (opts override the defaults used by the fights)
  const D = (o, d) => Object.assign({}, d, o || {});
  API.defineKind('mrx1', ['Gang.glb', 'UALg1.glb', 'UALg2.glb'], o => new G.GlbRig('MrX_Phase1', D(o, { name: 'Mr. X', scale: 0.9, height: 3.0, brighten: 0.45 })));
  API.defineKind('mrx2', ['MrX2.glb', 'UALg1.glb', 'UALg2.glb'], o => new G.GlbRig('MrX_Phase2', D(o, { name: 'Mr. X', scale: 0.95, height: 3.3, brighten: 0.55 })));
  API.defineKind('ironman', ['IronMan_Mark85'], o => new G.GlbRig('IronMan_Mark85', D(o, { name: 'Iron Man', scale: 0.95 })));
  API.defineKind('salaza', ['Xeno.glb'], o => G.createSalaza(o));
  const UAL = ['UALg1.glb', 'UALg2.glb'];
  API.defineKind('luffy', ['DatC.glb'], o => G.createLuffyDat(o));
  API.defineKind('zoro1', ['SonP1.glb'].concat(UAL), o => G.createZoroP1(o || {}));
  API.defineKind('zoro2', ['SonP2.glb'], o => G.createZoroP2(o || {}));
  API.defineKind('grunt', ['Goblin.glb'].concat(UAL), o => G.createGrunt(o || {}));
  API.defineKind('techguard', ['Robot.glb'].concat(UAL), o => G.createTechGuard(o || {}));
  API.defineKind('witch', ['Witch.glb'].concat(UAL), o => G.createWitch(o || {}));
  API.defineKind('soldier', ['USMarine.glb'].concat(UAL), o => G.createUSSoldier(o || {}));
  API.defineKind('ranger', ['USMarineB.glb'].concat(UAL), o => G.createRanger(o || {}));
  API.defineKind('ultraman', ['DatE.glb'], o => G.createUltraManDat(o));
  API.defineKind('tvman', ['TVMan.glb'], o => G.createTVMan(o || {}));
  API.defineKind('cameraman', ['CameraMan.glb'], o => G.createCameraMan(o || {}));
  for (const id of ['don', 'lon', 'nhon', 'chon', 'chon2', 'usrep']) API.defineKind('main:' + id, [id], o => new G.Character(id, o));
})();
