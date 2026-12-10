// Model studio (dev only): eval in game/index.html?dev=1, then e.g.
//   STUDIO.shot(() => G.createLuffyDat(), [0, -0.7, -Math.PI / 2, Math.PI])
// renders the rig from several yaw angles side by side on a neutral set, for model review screenshots.
(function () {
  const W = 1200, H = 520;
  let cv = document.getElementById('studio');
  if (!cv) { cv = document.createElement('canvas'); cv.id = 'studio'; cv.width = W; cv.height = H; cv.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:auto;z-index:9999;background:#222'; document.body.appendChild(cv); }
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); r.setSize(W, H, false); r.outputColorSpace = THREE.SRGBColorSpace;
  window.STUDIO = {
    r, W, H,
    hide() { cv.style.display = 'none'; }, show() { cv.style.display = ''; },
    shot(make, angles, opt) {
      opt = opt || {}; cv.style.display = '';
      r.setScissorTest(true); const n = angles.length, w = W / n;
      angles.forEach((a, i) => {
        const sc = new THREE.Scene(); sc.background = new THREE.Color(opt.bg || '#3a3f47');
        sc.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.0)); const d = new THREE.DirectionalLight(0xffffff, 2.0); d.position.set(3, 6, 5); sc.add(d);
        const fl = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshLambertMaterial({ color: '#5a5f66' })); fl.rotation.x = -Math.PI / 2; sc.add(fl);
        const rig = make(); const o = rig.root || rig; sc.add(o); if (rig.setNameVisible) rig.setNameVisible(false);
        if (opt.pose) opt.pose(rig);
        for (let k = 0; k < (opt.frames || 20); k++) rig.update(1 / 30, 0);
        o.rotation.y = a;
        const bb = new THREE.Box3().setFromObject(o); const c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3());
        const cam = new THREE.PerspectiveCamera(30, w / H, 0.05, 100); const dist = Math.max(s.y, s.x * H / w) * 1.9;
        cam.position.set(c.x, c.y + s.y * 0.08, c.z + dist); cam.lookAt(c);
        r.setViewport(i * w, 0, w, H); r.setScissor(i * w, 0, w, H); r.render(sc, cam);
        rig.dispose && rig.dispose();
      });
      r.setScissorTest(false); return 'ok';
    }
  };
})();
