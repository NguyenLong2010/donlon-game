// Claude (part C) inspection helpers for map reviews. NOT loaded by index.html; inject by hand in a test tab:
//   await new Promise(r => { const s = document.createElement('script'); s.src = 'tests/c_inspect.js?' + Date.now(); s.onload = r; document.head.appendChild(s); });
// _shotAt(eye xyz, look xyz) renders the current scene off-screen; _sheetOf(shots, cols, labels) -> data URL; _showImg(url) overlays it.
window._shotAt = (ex, ey, ez, lx, ly, lz, w = 400, h = 300, fov = 55) => {
  const game = G.game, R = game.renderer, rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true }); rt.texture.colorSpace = THREE.SRGBColorSpace;
  const C = new THREE.PerspectiveCamera(fov, w / h, 0.2, 600); C.position.set(ex, ey, ez); C.lookAt(lx, ly, lz); C.updateMatrixWorld();
  const old = R.getRenderTarget(); R.setRenderTarget(rt); R.clear(); R.render(game.scene, C);
  const px = new Uint8Array(w * h * 4); R.readRenderTargetPixels(rt, 0, 0, w, h, px); R.setRenderTarget(old); rt.dispose();
  const id = new ImageData(w, h); for (let y = 0; y < h; y++) id.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); return id;
};
window._sheetOf = (shots, cols, labels) => {
  const cv = document.createElement('canvas'), w = shots[0].width, h = shots[0].height; cv.width = w * cols; cv.height = h * Math.ceil(shots.length / cols);
  const c = cv.getContext('2d'); shots.forEach((s, i) => { const x = (i % cols) * w, y = Math.floor(i / cols) * h; c.putImageData(s, x, y); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(x, y, 170, 18); c.fillStyle = '#ff0'; c.font = '12px Arial'; c.fillText(labels[i], x + 3, y + 13); });
  return cv.toDataURL('image/jpeg', 0.85);
};
window._showImg = u => { let im = document.getElementById('_simg'); if (!im) { im = document.createElement('img'); im.id = '_simg'; im.style.cssText = 'position:fixed;left:0;top:0;z-index:999999;width:800px'; document.body.appendChild(im); } im.src = u; im.style.display = ''; return 'ok'; };
window._enter = async (fn, id) => { const game = G.game; game.paused = false; game[fn](); for (let i = 0; i < 150 && !G.EnvMap.maps[id]; i++) await new Promise(r => setTimeout(r, 100)); const st = await G.EnvMap.maps[id]; await new Promise(r => setTimeout(r, 2500)); game.paused = true; game.clouds.visible = false; return st; };
// boss stage: own scene, rigs side by side; _bossTest([names], steps) -> {img, info}
window._stage = () => { const S = new THREE.Scene(); S.background = new THREE.Color(0x9ab4c8); S.add(new THREE.HemisphereLight(0xffffff, 0x556644, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 1.8); d.position.set(4, 8, 6); S.add(d); const fl = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x777766 })); fl.rotation.x = -Math.PI / 2; S.add(fl); S.add(new THREE.GridHelper(60, 60)); return S; };
window._snapS = (S, eye, look, w = 400, h = 300) => { const R = G.game.renderer, rt = new THREE.WebGLRenderTarget(w, h); rt.texture.colorSpace = THREE.SRGBColorSpace; const C = new THREE.PerspectiveCamera(40, w / h, 0.1, 200); C.position.set(...eye); C.lookAt(...look); R.setRenderTarget(rt); R.clear(); R.render(S, C); const px = new Uint8Array(w * h * 4); R.readRenderTargetPixels(rt, 0, 0, w, h, px); R.setRenderTarget(null); rt.dispose(); const id = new ImageData(w, h); for (let y = 0; y < h; y++) id.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); return id; };
window._boneSpan = r => { const box = new THREE.Box3(), v = new THREE.Vector3(); r.root.updateMatrixWorld(true); for (const b of Object.values(r.bones)) box.expandByPoint(b.getWorldPosition(v)); return [+box.min.y.toFixed(2), +box.max.y.toFixed(2)]; };
window._bossTest = (rigs, seq, eye, look) => { const S = _stage(); rigs.forEach((r, i) => { r.root.position.set((i - (rigs.length - 1) / 2) * 3.4, 0, 0); S.add(r.root); });
  const step = (t, sp) => { for (let i = 0; i < Math.round(t * 60); i++) for (const r of rigs) r.update(1 / 60, sp); };
  const shots = [], labs = [], info = {};
  for (const [lab, fn, t, sp] of seq) { if (fn) for (const r of rigs) fn(r); step(t, sp || 0); shots.push(_snapS(S, eye || [0, 2.4, 10], look || [0, 1.6, 0])); labs.push(lab); info[lab] = rigs.map(_boneSpan); }
  return { img: _sheetOf(shots, 2, labs), info }; };
