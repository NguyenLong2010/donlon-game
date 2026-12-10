// guns_c.js — Claude (part C), 26/11/2026. The block rifle of the Part 3 humanoids (kiểm lâm = G.createRanger, lính Mỹ =
// G.createUSSoldier; built by humanoid() in part3models.js as 3 boxes on the 'weapon' bone) is swapped for a real gun model:
// Quaternius "Ultimate Gun Pack" AssaultRifle_1 (CC0), converted with pipeline_C/fbx_to_glb.py to maps/assets/guns/AssaultRifle_1.glb.
// Only the rifle boxes are hidden; the bone, its animation and everything else on the rig stay. ?oldgun turns it off.
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('oldgun')) return;
  const URL_ = 'maps/assets/guns/AssaultRifle_1.glb';
  let proto = null, waiting = [];
  // the fetch can finish before glb.js / the rest of the page scripts ran (then parseGLB threw and no rifle appeared): wait for load
  const pageReady = new Promise(res => document.readyState === 'complete' ? res() : window.addEventListener('load', () => res()));
  Promise.all([fetch(URL_).then(r => r.arrayBuffer()), pageReady]).then(([buf]) => {
    const p = G.parseGLB(buf, 'gun_ar1').scene;
    // GLB: barrel along +x (stock -0.18 .. muzzle 2.13), up +y. Rig: barrel along +z. Turn and scale to 2.2 rig units (~0.85 m) long.
    const box = new THREE.Box3().setFromObject(p), len = box.max.x - box.min.x, k = 2.2 / len;
    const g = new THREE.Group(); p.scale.setScalar(k); p.rotation.y = -Math.PI / 2;
    p.position.set(0, 0.2 - box.max.y * k, -box.min.x * k - 0.6);      // bone-local, like the boxes: barrel top at the old barrel, stock behind the hand
    p.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    g.add(p); proto = g; waiting.forEach(fit); waiting = [];
  }).catch(e => console.warn('[guns_c] gun model not loaded', e));

  function fit(r) {
    const w = r && r.bones && r.bones.weapon; if (!w || w.userData.gunC) return;
    // rifle boxes: the barrel (0.16 x 0.24 x 1.3), the grip and the glow tip, all children of the weapon bone
    const boxes = w.children.filter(c => c.isMesh); if (!boxes.length) return;
    boxes.forEach(b => { b.visible = false; });
    const gun = proto.clone(true); w.add(gun); w.userData.gunC = gun;
  }
  const want = r => { if (proto) fit(r); else waiting.push(r); return r; };
  for (const name of ['createRanger', 'createUSSoldier']) {
    const f = G[name]; if (!f) continue;
    G[name] = function (o) { const r = f.call(this, o); if (!(o && o.armed === false)) want(r); return r; };
  }
  G.GunsC = { fit: want, proto: () => proto };   // proto: rifle Group in block-rig units (0.38 m), barrel along +z
})();
