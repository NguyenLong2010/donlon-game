// ULTRA-MAN preview: open with game/index.html?dev=1&ultra=1
(function () {
  if (!/[?&]ultra=1(?:&|$)/.test(location.search)) return;
  const boot = () => {
    if (!window.G || !G.createUltraManDat || !G.game || !G.game.renderer) { setTimeout(boot, 120); return; }
    const old = document.getElementById('ultraPreview'); if (old) old.remove();
    const wrap = document.createElement('div'); wrap.id = 'ultraPreview'; wrap.style.cssText = 'position:fixed;inset:0;z-index:9998;background:radial-gradient(circle at 50% 25%,#25384d,#070a10 70%);display:flex;align-items:center;justify-content:center;';
    const title = document.createElement('div'); title.textContent = 'ĐẠT — ULTRA-MAN  |  MODEL / RIG / VFX PREVIEW'; title.style.cssText = 'position:absolute;top:18px;left:0;right:0;text-align:center;color:#8ffaff;font:700 18px Segoe UI,Arial;letter-spacing:.08em;text-shadow:0 2px 0 #000;'; wrap.appendChild(title);
    const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 720; cv.style.cssText = 'width:min(1200px,96vw);height:auto;box-shadow:0 0 0 3px #101722,0 0 40px #000;'; wrap.appendChild(cv); document.body.appendChild(wrap);
    const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); r.setSize(1200, 720, false); r.outputColorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene(); sc.background = new THREE.Color('#121b27'); sc.add(new THREE.HemisphereLight(0xdffaff, 0x101722, 2.2)); const dl = new THREE.DirectionalLight(0xffffff, 2.4); dl.position.set(-5, 8, 7); sc.add(dl);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), new THREE.MeshStandardMaterial({ color: '#1a2731', roughness: 0.86, metalness: 0.15 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.02; sc.add(floor);
    const labels = ['FULL ARMOR', 'HELMET OPEN', 'FLIGHT + DRONES'];
    const rigs = labels.map((label, i) => { const rig = G.createUltraManDat({ name: 'Đạt — ULTRA-MAN' }); rig.root.position.x = (i - 1) * 3.9; rig.setNameVisible(false); rig.face(i === 1 ? -0.22 : i === 2 ? Math.PI : 0, true); if (i === 1) { rig.setHelmet(true, true); } if (i === 2) { rig.flightMode = true; rig.trigger('flightStart', 0.9); rig.trigger('droneAirstrike', 2.8); rig._droneHoldT = 999; rig.drones.forEach(d => { d.visible = true; d.scale.setScalar(1.35); }); } sc.add(rig.root); const lab = document.createElement('div'); lab.textContent = label; lab.style.cssText = 'position:absolute;top:calc(50% + 160px);color:#9fefff;font:700 12px Segoe UI,Arial;letter-spacing:.12em;text-shadow:0 2px #000;'; lab.style.left = (50 + (i - 1) * 27) + '%'; lab.style.transform = 'translateX(-50%)'; wrap.appendChild(lab); return rig; });
    const cam = new THREE.PerspectiveCamera(30, 1200 / 720, 0.1, 100); cam.position.set(0, 2.5, 14); cam.lookAt(0, 2, 0);
    const text = document.createElement('div'); text.style.cssText = 'position:absolute;bottom:18px;left:50%;transform:translateX(-50%);color:#e8f7ff;background:rgba(0,0,0,.55);padding:6px 14px;font:600 13px Segoe UI,Arial;letter-spacing:.05em;'; text.textContent = 'Đỏ / vàng / graphite · lõi cyan · helmet mở · động cơ bay · 4 drone độc lập · phím U trong Phần 3'; wrap.appendChild(text);
    let last = performance.now(); const tick = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; for (const rig of rigs) rig.update(dt, 0); r.render(sc, cam); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove(); });
    window.ULTRA_PREVIEW = { wrap, scene: sc, renderer: r, rigs, close: () => wrap.remove() };
  };
  window.addEventListener('load', boot);
})();
