// model-preview.js — studio preview of a rig inside the running game (?dev=1):
//   await (await fetch('tests/model-preview.js',{cache:'reload'})).text().then(eval)
//   MP.show(G.createSalaza(), { yaw: 0, expr: 'smirk', dist: 3.4, h: 1.2, anim: {laugh: 1} })
(function () {
  const g = window.LAFM;
  const MP = window.MP = {
    show(rig, o) {
      o = o || {};
      if (!MP.scene) {
        MP.scene = new THREE.Scene(); MP.scene.background = new THREE.Color(o.bg || '#1b1424');
        MP.scene.add(new THREE.HemisphereLight(0xffffff, 0x302040, 1.6));
        const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(3, 6, 5); MP.scene.add(d);
        const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 40), new THREE.MeshLambertMaterial({ color: '#2a2234' })); floor.rotation.x = -Math.PI / 2; MP.scene.add(floor);
        MP.cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100);
      }
      if (MP.rig && MP.rig !== rig) MP.scene.remove(MP.rig.root);
      MP.rig = rig; MP.scene.add(rig.root); rig.root.position.set(0, 0, 0); rig.face(o.yaw || 0, true);
      if (rig.setNameVisible) rig.setNameVisible(false);
      Object.assign(rig, o.flags || {}); rig.forceExpr = o.expr || null;
      for (const k in (o.anim || {})) rig.trigger(k, o.anim[k]);
      for (let i = 0; i < (o.steps || 40); i++) rig.update(1 / 60, o.speed || 0);
      const dist = o.dist || 3.6, h = o.h || 1.2, a = o.camYaw || 0;
      MP.cam.position.set(Math.sin(a) * dist, h + (o.camUp || 0.3), Math.cos(a) * dist); MP.cam.lookAt(0, h, 0);
      MP.cam.aspect = innerWidth / innerHeight; MP.cam.updateProjectionMatrix();
      if (!o.noRender) g.renderer.render(MP.scene, MP.cam);
      g._previewHold = true; return 'shown';
    }
  };
  // contact sheet: several tiles in one frame. tiles: [{ make:()=>rig, yaw, camYaw, dist, h, expr, anim, flags }]
  MP.sheet = function (tiles, cols) {
    const R = g.renderer, W = R.domElement.width / R.getPixelRatio(), H = R.domElement.height / R.getPixelRatio();
    cols = cols || tiles.length; const rows = Math.ceil(tiles.length / cols), tw = W / cols, th = H / rows;
    MP.show(tiles[0].make(), Object.assign({}, tiles[0], { noRender: true })); R.setScissorTest(true); R.autoClear = true;
    tiles.forEach((t, i) => {
      const rig = t.make(); MP.show(rig, Object.assign({}, t, { noRender: true }));
      const cx = (i % cols) * tw, cy = H - (Math.floor(i / cols) + 1) * th;
      MP.cam.aspect = tw / th; MP.cam.updateProjectionMatrix();
      R.setViewport(cx, cy, tw, th); R.setScissor(cx, cy, tw, th); R.render(MP.scene, MP.cam);
      MP.scene.remove(rig.root);
    });
    R.setScissorTest(false); R.setViewport(0, 0, W, H); return 'sheet';
  };
  // keep the game loop from overwriting the preview frame
  if (!g._loopPatched) { const r = g.renderer.render.bind(g.renderer); g.renderer.render = (s, c) => { if (g._previewHold && s !== window.MP.scene) return; r(s, c); }; g._loopPatched = true; }
  return 'MP ready';
})();
