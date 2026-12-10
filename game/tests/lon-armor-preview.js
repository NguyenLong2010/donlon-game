// Lôn — Hỏa Ảnh / Song Hỏa preview: open with game/index.html?lonarmor=1
(function () {
  if (!/[?&]lonarmor=1(?:&|$)/.test(location.search)) return;
  const boot = () => {
    if (!window.G || !window.THREE || !G.createLon || !G.attachLonSongHoaArmor || !G.game || !G.game.renderer) { setTimeout(boot, 120); return; }
    const old = document.getElementById('lonArmorPreview'); if (old) old.remove();
    const wrap = document.createElement('div'); wrap.id = 'lonArmorPreview';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:9998;background:radial-gradient(circle at 50% 18%,#28445a,#070b12 72%);display:flex;align-items:center;justify-content:center;';
    const title = document.createElement('div'); title.textContent = 'LÔN — HỎA ẢNH / SONG HỎA ARMOR  |  MODEL / RIG / VFX PREVIEW';
    title.style.cssText = 'position:absolute;top:16px;left:0;right:0;text-align:center;color:#c5f5ff;font:700 17px Segoe UI,Arial;letter-spacing:.08em;text-shadow:0 2px 0 #000;'; wrap.appendChild(title);
    const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 720;
    cv.style.cssText = 'width:min(1200px,96vw);height:auto;box-shadow:0 0 0 3px #101722,0 0 40px #000;'; wrap.appendChild(cv); document.body.appendChild(wrap);
    const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); renderer.setSize(1200, 720, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#101b28');
    scene.add(new THREE.HemisphereLight(0xd9f7ff, 0x11151e, 2.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(-5, 8, 8); scene.add(key);
    const rim = new THREE.PointLight(0x2bcbff, 2.2, 12); rim.position.set(3, 3, -3); scene.add(rim);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), new THREE.MeshStandardMaterial({ color: '#182633', roughness: 0.86, metalness: 0.15 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.03; scene.add(floor);
    const rigs = [];
    const labels = ['HELMET CLOSED', 'HELMET OPEN', 'OVERDRIVE / DUAL CORE'];
    labels.forEach((label, i) => {
      const c = G.createLon({ name: 'Lôn — Hỏa Ảnh' });
      const armor = G.attachLonSongHoaArmor(c); armor.active = true;
      armor.preview = true;
      c.root.scale.setScalar(1.18); c.root.position.set((i - 1) * 2.65, 0, 0); c.face(i === 1 ? -0.12 : i === 2 ? 0.14 : 0, true);
      if (i === 1) armor.setHelmet(true, true);
      if (i === 2) { armor.setHelmet(false, true); armor.trigger('overdrive', 999); }
      scene.add(c.root); rigs.push({ c, armor });
      const lab = document.createElement('div'); lab.textContent = label;
      lab.style.cssText = 'position:absolute;top:calc(50% + 166px);color:#9fefff;font:700 11px Segoe UI,Arial;letter-spacing:.1em;text-shadow:0 2px #000;white-space:nowrap;';
      lab.style.left = (50 + (i - 1) * 27) + '%'; lab.style.transform = 'translateX(-50%)'; wrap.appendChild(lab);
    });
    const cam = new THREE.PerspectiveCamera(31, 1200 / 720, 0.1, 100); cam.position.set(0, 2.45, 10.6); cam.lookAt(0, 1.62, 0);
    const hint = document.createElement('div'); hint.style.cssText = 'position:absolute;bottom:16px;left:50%;transform:translateX(-50%);color:#e8f7ff;background:rgba(0,0,0,.55);padding:6px 14px;font:600 12px Segoe UI,Arial;letter-spacing:.04em;';
    hint.textContent = 'Navy / graphite / bạc · lõi Song Hỏa cam + lam · H mở helmet · R/Z/X/V/B kỹ năng trong gameplay'; wrap.appendChild(hint);
    let last = performance.now();
    const tick = now => { if (!wrap.isConnected) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; for (const r of rigs) { r.c.update(dt, 0); r.armor.update(dt); } renderer.render(scene, cam); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const close = () => { for (const r of rigs) { r.armor.dispose(); r.c.dispose(); } renderer.dispose(); wrap.remove(); };
    wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
    window.LON_ARMOR_PREVIEW = { wrap, scene, renderer, rigs, close };
  };
  window.addEventListener('load', boot);
})();
