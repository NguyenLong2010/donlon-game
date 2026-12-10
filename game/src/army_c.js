// army_c.js — Claude (part C), 26/11/2026. User: "quân đội ?? model họ đâu" — the US soldiers (G.createUSSoldier: Part 3 allies
// and cutscene troops, Talos reinforcements, Part 4 'soldier') were still block men. They now use the real "US Marine" model
// (doctortex, CC BY 4.0, already credited in credits_c.js; Unity file Imported/Part2/People/U1_USMarine_A.glb, 28 MB → 2.4 MB with
// pipeline_C/decimate_glb.py + shrink_glb_images.py → maps/bosses/USMarine.glb), driven by the shared UAL clips through BossRig,
// holding the Quaternius rifle of guns_c.js in the right hand. Loaded after bosses_h1.js. ?oldarmy keeps the block soldiers.
'use strict';
(function () {
  const B = G.BossC, H = G.bossesH1;
  if (!B || !B.register || new URLSearchParams(location.search).has('oldarmy')) return;
  const mx = re => new RegExp(re.source.replace('mixamorig', 'mixamorig:?'));          // node names keep the ':' of "mixamorig:Hips_01"
  const MAP = B.MAP_MIXAMO.map(([re, ual]) => [mx(re), ual]);
  const HAND = /mixamorig:?RightHand_\d+$/;
  B.register('US_Marine', {
    file: 'USMarine.glb', map: MAP, head: /mixamorig:?Head_\d+$/, feet: [/mixamorig:?LeftFoot_\d+$/, /mixamorig:?RightFoot_\d+$/], footH: 0.08,
    clamp: [[/mixamorig:?Head_\d+$/, 0.2], [/mixamorig:?Spine2_\d+$/, 0.18], [/mixamorig:?Hips_\d+$/, 0.15]],
    act: { attack: 'Pistol_Shoot', shoot: 'Pistol_Shoot', aim: 'Pistol_Aim_Neutral', laser: 'Pistol_Aim_Neutral', punch: 'Punch_Jab', combo: 'Punch_Cross',
      windup: 'Pistol_Aim_Neutral', stagger: 'Hit_Chest' }
  });
  B.wrapFactory('createUSSoldier', 'US_Marine', o => ({ name: o.name || 'Lính Mỹ', height: 1.85, tagColor: '#9fc4ff' }));
  // kiểm lâm (G.createRanger, Part 3 forest camp): user "kiểm lâm cũng dùng model lính hẳn hoi" -> the second marine model
  // (U2_USMarine_B, doctortex, same licence) with its uniform tinted forest olive, same rifle
  const RANGER_CFG = Object.assign({}, { file: 'USMarineB.glb', map: MAP, head: /mixamorig:?Head_\d+$/, feet: [/mixamorig:?LeftFoot_\d+$/, /mixamorig:?RightFoot_\d+$/], footH: 0.08,
    clamp: [[/mixamorig:?Head_\d+$/, 0.2], [/mixamorig:?Spine2_\d+$/, 0.18], [/mixamorig:?Hips_\d+$/, 0.15]],
    act: { attack: 'Pistol_Shoot', shoot: 'Pistol_Shoot', aim: 'Pistol_Aim_Neutral', laser: 'Pistol_Aim_Neutral', punch: 'Punch_Jab', combo: 'Punch_Cross', windup: 'Pistol_Aim_Neutral', stagger: 'Hit_Chest' } });
  B.register('Ranger_Soldier', RANGER_CFG);
  B.wrapFactory('createRanger', 'Ranger_Soldier', o => ({ name: o.name || 'Kiểm lâm', height: 1.8, tagColor: '#b8e07a' }));
  const OLIVE = { Topmat: 0x9aa878, Bottommat: 0x8a9670, Hatmat: 0xb09a70 };
  // [B] with the model cache every rig already owns private copies of its materials, so the uniform is tinted IN PLACE (the old code
  // cloned every material again for every ranger / policeman and the rig's flash list pointed at the originals). A material shared
  // by two meshes of one rig is tinted once. ?nomodelcache = the old clone-per-mesh tint.
  const NOCACHE = new URLSearchParams(location.search).has('nomodelcache');
  function tint(root, table) {
    if (NOCACHE) { root.traverse(m => { if (m.isMesh) m.material = [].concat(m.material).map(x => { const t = table[x.name]; if (!t) return x; const c = x.clone(); c.color.multiply(new THREE.Color(t)); return c; }).reduce((a, x, i, all) => all.length > 1 ? all : x, null); }); return; }
    const seen = new Set();
    root.traverse(m => { if (!m.isMesh) return; for (const x of [].concat(m.material)) { if (seen.has(x)) continue; seen.add(x); const t = table[x.name]; if (t) x.color.multiply(new THREE.Color(t)); } });
  }

  // rifle in the right hand: barrel along the body's forward direction in the bind pose, then it follows the hand bone
  const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
  function arm(rig) {
    if (!rig || !rig._bossC || rig._armyGun) return rig;
    if (H && H.fit && !rig._armyFit) H.fit(rig, rig.modelName === 'Ranger_Soldier' ? 1.8 : 1.85, 0.08);
    const proto = G.GunsC && G.GunsC.proto && G.GunsC.proto();
    if (!proto) { rig._armyTry = (rig._armyTry || 0) + 1; if (rig._armyTry < 40) setTimeout(() => { rig._armyFit = true; arm(rig); }, 500); return rig; }   // rifle GLB still loading
    const hand = Object.values(rig.bones).find(b => HAND.test(b.name)); if (!hand) return rig;
    rig.frame.updateMatrixWorld(true);
    const gun = proto.clone(true), s = 0.38 / (hand.getWorldScale(_v).x || 1);    // proto is in block-rig units (0.38 m each)
    gun.scale.setScalar(s);
    // proto barrel runs along +z, top along +y. Bind pose = T-pose: aim the barrel along forearm -> hand (so it points where the arm
    // points in every clip: forward when aiming/shooting), top of the gun = world up; then express that in the hand's space.
    const fore = hand.parent, hw = hand.getWorldPosition(new THREE.Vector3()), dir = hw.clone().sub(fore.getWorldPosition(_v)).normalize();
    const up = new THREE.Vector3(0, 1, 0), x = new THREE.Vector3().crossVectors(up, dir).normalize(), y = new THREE.Vector3().crossVectors(dir, x);
    const wq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, dir));
    const hq = hand.getWorldQuaternion(_q);
    gun.quaternion.copy(hq.invert()).multiply(wq);
    gun.position.copy(hand.worldToLocal(hw.clone().addScaledVector(dir, 0.06).addScaledVector(y, -0.02))); hand.add(gun);
    gun.traverse(o => { if (o.isMesh && o.material) [].concat(o.material).forEach(m => rig.mats && rig.mats.add && rig.mats.add(m)); });
    rig._armyGun = gun; return rig;
  }
  const cur = G.createUSSoldier;
  G.createUSSoldier = function () { return arm(cur.apply(this, arguments)); };
  const curR = G.createRanger;
  G.createRanger = function (o) {
    const r = curR.apply(this, arguments); if (!r || !r._bossC) return r;
    tint(r.root, OLIVE);   // [B] was a per-mesh material clone
    return (o && o.armed === false) ? (H && H.fit && H.fit(r, 1.8, 0.08), r) : arm(r);
  };
  G.ArmyC = { arm, RANGER_CFG, MAP, tint };   // [C] police_c.js reuses the second marine model
})();
