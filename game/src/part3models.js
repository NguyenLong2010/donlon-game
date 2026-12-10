// part3models.js — Part 3 character rigs built on the shared boss Rig (part2models.js: G.P2Rig).
//   G.createSalaza()  — rebuilt from the user's concept sheet "SALAZA – Boss – The Island Conspiracy":
//     square Minecraft head, messy silver-lavender hair over the forehead, glowing violet eyes with dark
//     shadows, scar under the eye, smirk; long black coat with gold lapels / cuff bands / collar trim,
//     red cravat, silver buckle, red sash; six dark-purple segmented tentacles from the back with glowing
//     magenta nodes. Expressions: smirk · laugh · shock · sleep (setExpression or automatic from timers).
// Rig contract (same as every boss): root, model, face(), update(dt, speed), trigger(k, d), flash(), kneel,
// defeated, hover, setScaleMul(), setNameVisible(), dispose(). Extra: sitting / sleeping, tentacle attacks.
'use strict';
(function () {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  G.createSalaza = function (opts) {
    opts = opts || {};
    const Rig = G.P2Rig, T = G.P2Tex;
    const r = new Rig(opts.name || 'Salaza', 0.42, 2.04, opts.tagColor || '#d070ff'); r.tagY = 2.35;
    const RT = T.robeTex(), U = 0.45;
    // palette from the concept sheet
    const coat = r.mat('l', 0x2a2433, { map: RT, tile: U }), coatDark = r.mat('l', 0x18141e, { map: RT, tile: U });
    const shirt = r.mat('l', 0x352a40, { map: RT, tile: U });
    const gold = r.mat('l', 0xd29a3e, { emissive: '#2a1a00' }), goldDark = r.mat('l', 0x9a6b28);
    const red = r.mat('l', 0xb01a2c, { map: RT, tile: 0.3 }), redDark = r.mat('l', 0x7a0f1f, { map: RT, tile: 0.3 });
    const silver = r.mat('l', 0xc4c8d0), skin = r.mat('l', 0xf2d6cf), boot = r.mat('l', 0x141117);
    const hairA = r.mat('l', 0xffffff, { emissive: '#3a3444' }), hairB = r.mat('l', 0xf0eaf8, { emissive: '#2c2636' }), hairC = r.mat('l', 0xd6cce6, { emissive: '#201a2a' });
    const tent = r.mat('l', 0x2b1842, { emissive: '#0c0414' }), tentDark = r.mat('l', 0x1c0f2c);
    const glow = r.mat('basic', 0xd65cff), glowHi = r.mat('basic', 0xf2b8ff);
    const torso = r.bone('torso', r.model, V3(0, -0.3, 0));

    // ---- legs: black trousers, boots, coat skirt flaps that move with each leg
    for (const s of [-1, 1]) {
      const leg = r.bone(s < 0 ? 'legL' : 'legR', r.model, V3(s * 0.32, -0.4, 0));
      r.box(leg, 0.58, 1.3, 0.6, coatDark, s * 0.32, -1.08, 0);
      r.box(leg, 0.64, 0.34, 0.74, boot, s * 0.32, -1.86, 0.06);
      r.box(leg, 0.62, 0.08, 0.64, goldDark, s * 0.32, -1.66, 0.02);
      r.box(leg, 0.68, 1.15, 0.1, coat, s * 0.34, -0.98, 0.37);                 // coat front panel (to the knee)
      r.box(leg, 0.68, 1.25, 0.1, coat, s * 0.34, -1.02, -0.37);                // coat back panel
      r.box(leg, 0.1, 1.15, 0.7, coat, s * 0.67, -0.98, 0);                     // coat side
      r.box(leg, 0.08, 1.15, 0.12, gold, s * 0.04, -0.98, 0.39);                // gold trim along the opening
      r.box(leg, 0.68, 0.08, 0.12, gold, s * 0.34, -1.58, 0.39);                // gold hem
    }
    // ---- torso: coat, dark shirt V, lapels with gold trim, collar, cravat, belt, sash, glowing button
    r.box(torso, 1.3, 1.72, 0.7, coat, 0, 0.36, 0);
    r.box(torso, 1.4, 0.34, 0.78, coat, 0, -0.5, 0);                              // coat waist
    r.box(torso, 0.5, 1.2, 0.06, shirt, 0, 0.55, 0.37);
    for (const s of [-1, 1]) {
      r.box(torso, 0.36, 1.25, 0.08, coatDark, s * 0.36, 0.55, 0.38, 0, 0, s * 0.28);   // lapel
      r.box(torso, 0.07, 1.3, 0.1, gold, s * 0.22, 0.55, 0.42, 0, 0, s * 0.28);         // gold lapel edge
      r.box(torso, 0.07, 0.9, 0.1, gold, s * 0.6, -0.05, 0.38);                        // gold front edge below
      r.box(torso, 0.34, 0.5, 0.5, coatDark, s * 0.5, 1.42, -0.08, -0.2, 0, s * -0.15); // upturned collar
      r.box(torso, 0.06, 0.52, 0.52, gold, s * 0.67, 1.44, -0.08, -0.2, 0, s * -0.15);
    }
    r.box(torso, 1.0, 0.5, 0.18, coatDark, 0, 1.45, -0.34, -0.2, 0, 0);
    // cravat: knot + ruffles
    r.box(torso, 0.36, 0.26, 0.2, red, 0, 1.08, 0.42);
    r.box(torso, 0.52, 0.32, 0.16, red, 0, 0.84, 0.43, 0, 0, 0.12);
    r.box(torso, 0.46, 0.3, 0.16, redDark, 0.03, 0.6, 0.42, 0, 0, -0.1);
    r.box(torso, 0.3, 0.22, 0.14, red, -0.04, 0.4, 0.43, 0, 0, 0.18);
    r.box(torso, 0.1, 0.1, 0.06, glow, 0.18, 0.15, 0.4);                           // glowing button
    // belt + silver buckle, red sash hanging on the right
    r.box(torso, 1.36, 0.18, 0.76, boot, 0, -0.28, 0);
    r.box(torso, 0.34, 0.26, 0.06, silver, 0, -0.28, 0.4); r.box(torso, 0.18, 0.12, 0.08, boot, 0, -0.28, 0.41);
    const sash = r.bone('sash', torso, V3(0.3, -0.36, 0.42), torso.userData.pivot);
    r.box(sash, 0.26, 1.0, 0.08, red, 0.3, -0.86, 0.42); r.box(sash, 0.2, 0.7, 0.08, redDark, 0.12, -0.72, 0.44, 0, 0, 0.1);
    // ---- arms: coat sleeves, gold cuff bands, pale hands
    for (const s of [-1, 1]) {
      const arm = r.bone(s < 0 ? 'armL' : 'armR', torso, V3(s * 0.92, 1.0, 0), torso.userData.pivot);
      r.box(arm, 0.62, 0.5, 0.66, coatDark, s * 0.95, 0.98, 0);
      r.box(arm, 0.58, 1.7, 0.62, coat, s * 0.94, 0.15, 0);
      r.box(arm, 0.64, 0.12, 0.66, gold, s * 0.94, -0.42, 0); r.box(arm, 0.64, 0.12, 0.66, gold, s * 0.94, -0.62, 0);
      r.box(arm, 0.66, 0.06, 0.68, goldDark, s * 0.94, -0.52, 0);
      r.box(arm, 0.5, 0.32, 0.52, skin, s * 0.94, -0.88, 0);
    }
    // ---- head: square Minecraft head + face expressions (voxel pixels) + messy hair
    const head = r.bone('head', torso, V3(0, 1.5, 0), torso.userData.pivot);
    const HY = 2.12, HS = 1.2, p = HS / 8, top = HY + HS / 2, fz = HS / 2 + 0.02;
    r.box(head, HS, HS, HS, skin, 0, HY, 0);
    const pcache = {};
    const pxMat = col => col[0] === '*' ? (col === '*hi' ? glowHi : glow) : (pcache[col] || (pcache[col] = r.mat('l', col)));
    const face = (cells) => { const g = new THREE.Group(); g.userData.pivot = head.userData.pivot; head.add(g); for (const [c, row, col] of cells) r.box(g, p, p, 0.04, pxMat(col), -HS / 2 + (c + 0.5) * p, top - (row + 0.5) * p, fz); g.visible = false; return g; };
    const brow = '#2a1c2e', shadowC = '#7a5470', bag = '#a98a9c', scar = '#a3202c', mouth = '#5a2234', dark = '#2a0c18', tooth = '#f6f1ee';
    // brows angled down to the middle (sly), bags under the eyes, a thin scar running down from the right eye
    const base = [[1, 2, brow], [2, 2, brow], [5, 2, brow], [6, 2, brow], [1, 4, bag], [2, 4, bag], [5, 4, bag], [6, 4, bag], [7, 4, scar], [7, 5, scar]];
    r.faces = {
      smirk: face(base.concat([[1, 3, '*hi'], [2, 3, '*'], [5, 3, '*'], [6, 3, '*hi'], [0, 3, shadowC], [7, 3, shadowC], [3, 6, mouth], [4, 6, mouth], [5, 5, '#8a4a5a'], [2, 6, '#c9a09c']])),
      laugh: face(base.concat([[1, 3, '*'], [2, 3, '*'], [5, 3, '*'], [6, 3, '*'], [0, 3, shadowC], [7, 3, shadowC], [2, 5, dark], [3, 5, tooth], [4, 5, tooth], [5, 5, dark], [2, 6, dark], [3, 6, dark], [4, 6, dark], [5, 6, dark], [3, 7, mouth], [4, 7, mouth]])),
      shock: face([[1, 1, brow], [2, 1, brow], [5, 1, brow], [6, 1, brow], [1, 3, '*hi'], [2, 3, '*'], [5, 3, '*'], [6, 3, '*hi'], [1, 4, '*'], [2, 4, '*hi'], [5, 4, '*hi'], [6, 4, '*'], [7, 4, scar], [7, 5, scar], [3, 5, dark], [4, 5, dark], [3, 6, dark], [4, 6, dark]]),
      sleep: face([[1, 2, brow], [2, 2, brow], [5, 2, brow], [6, 2, brow], [1, 3, '#3a2a3a'], [2, 3, '#3a2a3a'], [5, 3, '#3a2a3a'], [6, 3, '#3a2a3a'], [1, 4, bag], [2, 4, bag], [5, 4, bag], [6, 4, bag], [7, 4, scar], [3, 6, mouth], [4, 6, mouth], [4, 7, '#9fd6ff']])
    };
    r.expression = null;
    r.setExpression = function (n) { if (n === this.expression || !this.faces[n]) return; for (const k in this.faces) this.faces[k].visible = k === n; this.expression = n; };
    r.setExpression('smirk');
    // hair: cap, layered side curtains, back mane, spiky top tufts and fringe that falls over the forehead
    const HR = G.rng(7311), hm = () => [hairA, hairB, hairC][Math.floor(HR() * 3)];
    r.box(head, HS + 0.18, 0.34, HS + 0.18, hairA, 0, top + 0.04, 0);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) r.box(head, 0.2, 0.75 - k * 0.08, 0.32, hm(), s * (HS / 2 + 0.08), top - 0.32 - k * 0.04, 0.42 - k * 0.32, 0, 0, s * 0.08);
    for (let k = 0; k < 5; k++) r.box(head, 0.3, 1.0 + HR() * 0.35, 0.22, hm(), -0.56 + k * 0.28, top - 0.42, -(HS / 2 + 0.08), 0.12 * (HR() - 0.5), 0, 0.12 * (HR() - 0.5));
    for (let k = 0; k < 14; k++) { const a = HR() * Math.PI * 2, rr = HR() * 0.55; r.box(head, 0.24 + HR() * 0.2, 0.3 + HR() * 0.32, 0.24 + HR() * 0.2, hm(), Math.cos(a) * rr, top + 0.2 + HR() * 0.22, Math.sin(a) * rr, (HR() - 0.5) * 0.7, HR() * 3, (HR() - 0.5) * 0.7); }
    // fringe: uneven locks down to the brow line, one lock sweeping over the left eye
    for (const [x, L, rz] of [[-0.5, 0.34, 0.2], [-0.29, 0.3, 0.08], [-0.08, 0.36, -0.04], [0.13, 0.28, -0.12], [0.34, 0.34, -0.18], [0.53, 0.3, -0.25]]) r.box(head, 0.24, L, 0.14, hm(), x, top - L / 2 + 0.06, fz + 0.06, 0.08, 0, rz);
    for (const s of [-1, 1]) r.box(head, 0.12, 0.42, 0.12, hairB, s * 0.56, top - 0.48, fz + 0.04, 0, 0, s * -0.1); // side locks frame the face
    // ---- tentacles: 6 chains of 7 segments from the upper back, glowing nodes, S-curves
    r.tentacles = [];
    const roots = [[0.32, 1.25, 0.55], [0.48, 0.8, 1.25], [0.38, 0.3, 1.95]];
    for (const s of [-1, 1]) roots.forEach(([x, y, ang], i) => {
      const rootG = new THREE.Group(); const pv = torso.userData.pivot;
      rootG.position.set(s * x - pv.x, y - pv.y, -0.36 - pv.z); torso.add(rootG);
      const segs = []; let parent = rootG;
      for (let k = 0; k < 7; k++) {
        const g = new THREE.Group(), w = 0.36 - k * 0.03, L = 0.44;
        if (k > 0) g.position.y = L; parent.add(g);
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, L * 1.02, w), k % 2 ? tent : tentDark); m.position.y = L / 2; g.add(m);
        const n = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.05), k % 3 === 1 ? glowHi : glow); n.position.set(0, L / 2, w / 2 + 0.02); g.add(n);
        const n2 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.12), glow); n2.position.set(s * (w / 2 + 0.02), L * 0.3, 0); g.add(n2);
        segs.push(g); parent = g;
      }
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.12), glowHi); tip.position.y = 0.48; parent.add(tip);
      r.tentacles.push({ s, i, ang, root: rootG, segs, ph: i * 1.3 + (s > 0 ? 0.7 : 0), curl: 0, strike: 0 });
    });
    // a soft violet glow on the body (one light per boss, like Zoro phase 2)
    const L = new THREE.PointLight(0xc040ff, 1.4, 7); L.position.set(0, 1.2, -0.6); r.model.add(L); r.light = L;

    r.animate = function (dt, sp) {
      const b = this.bones, t = this.t, Tm = this.timers;
      let legA = 0, aL = -0.06, aR = -0.06, aLz = -0.08, aRz = 0.08, tx = 0, hx = 0, hop = 0, roll = 0, lower = 0;
      if (sp > 0.1) { const f = sp > 4 ? 9 : 5; legA = Math.sin(t * f) * (sp > 4 ? 0.65 : 0.38); aL = -legA * 0.5; aR = legA * 0.5; hop = Math.abs(Math.sin(t * f)) * 0.05; }
      else { tx = Math.sin(t * 1.4) * 0.02; }
      // expression: automatic unless forced
      let ex = this.forceExpr || 'smirk';
      if (!this.forceExpr) { if (this.sleeping) ex = 'sleep'; else if (Tm.shock > 0 || Tm.hit > 0 || Tm.stagger > 0) ex = 'shock'; else if (Tm.laugh > 0 || Tm.cast > 0 || Tm.sweep > 0) ex = 'laugh'; }
      this.setExpression(ex);
      if (Tm.laugh > 0) { tx = -0.12 + Math.sin(t * 22) * 0.05; hx = -0.15; aLz = -0.3; aRz = 0.3; }
      if (Tm.cast > 0) { aR = -2.2; aRz = 0.25; aL = -1.6; aLz = -0.25; }
      if (Tm.attack > 0) { aR = -1.3; tx = 0.15; }
      if (Tm.sweep > 0) { aL = aR = -0.9; aLz = -1.0; aRz = 1.0; }
      if (Tm.hit > 0) { tx = -0.25; roll = Math.sin(t * 40) * 0.05; }
      if (Tm.stagger > 0) { tx = -0.35; hx = -0.25; aLz = -0.9; aRz = 0.9; roll = Math.sin(t * 12) * 0.08; }
      if (Tm.wake > 0) { tx = -0.2; hx = -0.3; aLz = -0.9; aRz = 0.9; hop = 0.15 * Math.sin((1 - Tm.wake) * Math.PI); }
      if (this.sitting) { legA = 0; b.legL.rotation.x = b.legR.rotation.x = -1.5; lower = -0.95; }
      if (this.sleeping) { tx = 0.95; hx = 0.35; aL = aR = -1.35; aLz = 0.35; aRz = -0.35; }
      if (this.kneel) { tx = 0.55; hx = 0.3; aL = aR = 0.1; legA = 0; lower = -0.45; }
      if (this.defeated) roll = Math.min(1.45, (this.defT = (this.defT || 0) + dt) * 1.5);
      if (!this.sitting) { b.legL.rotation.x = legA; b.legR.rotation.x = -legA; }
      const k = Math.min(1, dt * 12);
      b.armL.rotation.x += (aL - b.armL.rotation.x) * k; b.armR.rotation.x += (aR - b.armR.rotation.x) * k;
      b.armL.rotation.z += (aLz - b.armL.rotation.z) * k; b.armR.rotation.z += (aRz - b.armR.rotation.z) * k;
      b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 9); b.head.rotation.x += (hx - b.head.rotation.x) * Math.min(1, dt * 9);
      b.torso.position.y = -0.3 + hop + lower; b.sash.rotation.x = Math.sin(t * 2.1) * 0.06 + (sp > 0.1 ? 0.2 : 0);
      this.model.rotation.z = roll;
      // tentacles: slow S-curve undulation; attack = the front pair lunges forward; sweep = all swing wide
      const strike = Tm.attack > 0, sweep = Tm.sweep > 0, rest = this.sleeping || this.kneel || this.defeated;
      for (const tc of this.tentacles) {
        const front = tc.i === 1;
        const want = strike && front ? 1 : 0; tc.strike += (want - tc.strike) * Math.min(1, dt * 14);
        const wide = sweep ? 1 : 0; tc.curl += (wide - tc.curl) * Math.min(1, dt * 8);
        const droop = rest ? 0.6 : 0;
        tc.root.rotation.z = -tc.s * (tc.ang * (1 - tc.strike) + 0.15 * tc.strike + droop * 0.6) - tc.s * tc.curl * 0.5 * Math.sin(t * 9 + tc.i);
        tc.root.rotation.x = -0.55 + tc.strike * 2.3 + tc.curl * 0.8 + droop;
        tc.root.rotation.y = tc.s * tc.curl * Math.sin(t * 6 + tc.ph) * 0.6;
        tc.segs.forEach((g, j) => {
          if (j === 0) return;
          const wav = Math.sin(t * 1.7 + tc.ph + j * 0.65) * 0.16;
          g.rotation.z = (tc.s * (0.3 + wav) * (1 - tc.strike)) * (rest ? 0.4 : 1);
          g.rotation.x = Math.cos(t * 1.3 + tc.ph + j) * 0.1 * (1 - tc.strike) - (strike && front ? 0 : 0.04 * j * tc.curl);
        });
      }
      if (Tm.vanish > 0) this.model.scale.setScalar(Math.max(0.02, this.baseScale * this.scaleMul * (Tm.vanish / (this.vanishDur || 0.6))));
      if (this.light) this.light.intensity = 1.2 + Math.sin(t * 4) * 0.3 + (strike || sweep ? 0.8 : 0);
    };
    return r;
  };

  // ================================================================== shared humanoid builder (Minecraft proportions)
  // o: { name, tag, scale, skin, shirt, pants, boots, arm, face:[cells], hat:fn(r, head, top), extra:fn(r, b), weapon:'machete'|'rifle'|'staff'|null }
  function humanoid(o) {
    const Rig = G.P2Rig, T = G.P2Tex;
    const r = new Rig(o.name, o.scale || 0.38, 2.04, o.tag || '#ffffff'); r.tagY = 2.3;
    const RT = T.robeTex();
    const M = (c, tile, em) => r.mat('l', c, tile ? { map: RT, tile, emissive: em } : (em ? { emissive: em } : {}));
    const skin = M(o.skin || 0xc99a7a), shirt = M(o.shirt, 0.45), pants = M(o.pants, 0.45), boots = M(o.boots || 0x2a221c), arm = M(o.arm || o.shirt, 0.45);
    const torso = r.bone('torso', r.model, V3(0, -0.3, 0));
    for (const s of [-1, 1]) {
      const leg = r.bone(s < 0 ? 'legL' : 'legR', r.model, V3(s * 0.32, -0.4, 0));
      r.box(leg, 0.58, 1.3, 0.6, pants, s * 0.32, -1.08, 0); r.box(leg, 0.62, 0.32, 0.7, boots, s * 0.32, -1.86, 0.05);
    }
    r.box(torso, 1.24, 1.72, 0.64, shirt, 0, 0.36, 0);
    for (const s of [-1, 1]) {
      const a = r.bone(s < 0 ? 'armL' : 'armR', torso, V3(s * 0.92, 1.0, 0), torso.userData.pivot);
      r.box(a, 0.56, 1.7, 0.6, arm, s * 0.92, 0.12, 0); r.box(a, 0.5, 0.3, 0.52, skin, s * 0.92, -0.86, 0);
    }
    const head = r.bone('head', torso, V3(0, 1.5, 0), torso.userData.pivot);
    const HY = 2.12, HS = 1.2, p = HS / 8, top = HY + HS / 2, fz = HS / 2 + 0.02;
    r.box(head, HS, HS, HS, skin, 0, HY, 0);
    if (o.face) r.pixels(head, o.face, p, -HS / 2, top, fz);
    const ctx = { r, torso, head, top, fz, HS, M, skin, shirt, pants, glow: c => r.mat('basic', c) };
    if (o.hat) o.hat(ctx);
    if (o.extra) o.extra(ctx);
    // held items on the right hand
    if (o.weapon) {
      const w = r.bone('weapon', r.bones.armR, V3(0.92, -0.86, 0.1), r.bones.armR.userData.pivot);
      if (o.weapon === 'machete') { r.box(w, 0.1, 0.3, 0.12, M(0x3a2618), 0.92, -0.92, 0.1); const bl = M(0x9aa0a4, null, '#181a1c'); r.box(w, 0.06, 1.1, 0.24, bl, 0.92, -0.35, 0.18); r.box(w, 0.06, 0.25, 0.3, bl, 0.92, 0.25, 0.22); w.rotation.x = 1.25; }
      if (o.weapon === 'rifle') { const gm = M(0x22262c); r.box(w, 0.16, 0.24, 1.3, gm, 0.92, -0.8, 0.45); r.box(w, 0.12, 0.3, 0.16, gm, 0.92, -1.02, 0.05); r.box(w, 0.1, 0.1, 0.3, ctx.glow(o.rifleGlow || 0x39e0ff), 0.92, -0.72, 1.12); }
      if (o.weapon === 'staff') { r.box(w, 0.12, 2.4, 0.12, M(0x5a3a22), 0.92, -0.4, 0.1); r.staffGem = r.box(w, 0.32, 0.32, 0.32, ctx.glow(o.gem || 0x6dff9a), 0.92, 0.9, 0.1, 0.6, 0.6, 0); w.rotation.x = 0.1; }
    }
    r.animate = function (dt, sp) {
      const b = this.bones, t = this.t, Tm = this.timers;
      let legA = 0, aL = 0, aR = o.weapon === 'rifle' ? -0.9 : -0.3, aLz = -0.05, aRz = 0.05, tx = 0, hop = 0, roll = 0, lower = 0;
      if (o.weapon === 'rifle') aL = -0.9, aLz = 0.45;
      if (sp > 0.1) { const f = sp > 4 ? 9 : 5; legA = Math.sin(t * f) * (sp > 4 ? 0.7 : 0.4); if (o.weapon !== 'rifle') { aL = -legA * 0.6; aR = -0.3 + legA * 0.6; } hop = Math.abs(Math.sin(t * f)) * 0.05; }
      if (Tm.windup > 0) { aR = -2.5; tx = -0.1; }
      if (Tm.attack > 0) { const k = 1 - Tm.attack / 0.3; aR = G.lerp(-2.5, 0.4, Math.min(1, k * 1.6)); tx = 0.15; }
      if (Tm.shoot > 0) { aR = -1.5; aL = -1.4; aLz = 0.5; tx = -0.05; }
      if (Tm.cast > 0 || Tm.heal > 0) { aR = -2.6; aRz = 0.2; aL = -1.0; }
      if (Tm.cheer > 0 || this.cheer) { aL = aR = -2.8 + Math.sin(t * 12) * 0.3; aLz = -0.3; aRz = 0.3; hop = Math.abs(Math.sin(t * 8)) * 0.15; }
      if (Tm.scared > 0 || this.scared) { aL = aR = -2.2; aLz = -0.6; aRz = 0.6; tx = -0.15; }
      if (Tm.hit > 0) { tx = -0.25; roll = Math.sin(t * 40) * 0.05; }
      if (Tm.stagger > 0) { tx = -0.35; aLz = -0.8; aRz = 0.8; }
      if (this.sitting) { legA = 0; lower = -0.95; }
      if (this.kneel) { tx = 0.55; legA = 0; lower = -0.45; }
      if (this.defeated) roll = Math.min(1.45, (this.defT = (this.defT || 0) + dt) * 1.6);
      if (this.sitting) { b.legL.rotation.x = b.legR.rotation.x = -1.5; } else { b.legL.rotation.x = legA; b.legR.rotation.x = -legA; }
      if (this.pose && this._poseT > 0 && G.Combat && !this.kneel && !this.defeated) {
        this._poseT -= dt; const v = G.Combat.samplePose(this.pose.name, this.pose.k, this._pv || (this._pv = [0, 0, 0, 0, 0, 0, 0, 0]));
        b.armR.rotation.x = v[0]; b.armR.rotation.z = v[1]; b.armL.rotation.x = v[2]; b.armL.rotation.z = v[3]; b.torso.rotation.x = v[4]; b.torso.rotation.y = v[5]; hop += v[7];
      } else {
        this.pose = null; const k = Math.min(1, dt * 14);
        b.armL.rotation.x += (aL - b.armL.rotation.x) * k; b.armR.rotation.x += (aR - b.armR.rotation.x) * k;
        b.armL.rotation.z += (aLz - b.armL.rotation.z) * k; b.armR.rotation.z += (aRz - b.armR.rotation.z) * k;
        b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 10); b.torso.rotation.y *= 0.8;
      }
      b.torso.position.y = -0.3 + hop + lower; this.model.rotation.z = roll;
      if (this.staffGem) { this.staffGem.rotation.y += dt * 2; this.staffGem.scale.setScalar(1 + ((Tm.heal > 0 || Tm.cast > 0) ? 0.35 + Math.sin(t * 20) * 0.1 : Math.sin(t * 3) * 0.06)); }
      if (this.tick) this.tick(dt);
    };
    return r;
  }
  G.p3Humanoid = humanoid;
  const F = { // reusable voxel faces (8×8 grid; rows 0–1 usually under a hat)
    grim: [[1, 3, '#1a1410'], [2, 3, '#e8e0d0'], [5, 3, '#e8e0d0'], [6, 3, '#1a1410'], [3, 4, '#8a5a40'], [4, 4, '#8a5a40'], [2, 6, '#4a2a20'], [3, 6, '#4a2a20'], [4, 6, '#4a2a20'], [5, 6, '#4a2a20'], [1, 2, '#3a2418'], [2, 2, '#3a2418'], [5, 2, '#3a2418'], [6, 2, '#3a2418']],
    kind: [[2, 3, '#2a2018'], [5, 3, '#2a2018'], [3, 4, '#c08a6a'], [4, 4, '#c08a6a'], [2, 5, '#7a3a30'], [5, 5, '#7a3a30'], [3, 6, '#7a3a30'], [4, 6, '#7a3a30']],
    witch: [[1, 3, '#1c3a2a'], [2, 3, '#4adf8a'], [5, 3, '#4adf8a'], [6, 3, '#1c3a2a'], [1, 2, '#5a3a24'], [2, 2, '#5a3a24'], [5, 2, '#5a3a24'], [6, 2, '#5a3a24'], [2, 5, '#e08a8a'], [5, 5, '#e08a8a'], [3, 6, '#a04a5a'], [4, 6, '#a04a5a']]
  };

  // lính quèn: peasant soldier — sack hood + rusty helmet, leather & iron plates, machete
  G.createGrunt = function (o) {
    o = o || {};
    return humanoid({ name: o.name || 'Lính quèn', tag: '#ff9a7a', skin: 0xb98a6a, shirt: 0x5a4a32, pants: 0x3a3226, boots: 0x2a2018, arm: 0x5a4a32, face: F.grim, weapon: 'machete',
      hat: c => { const sack = c.M(0x8a7550, 0.4), rust = c.M(0x7a5a40, null, '#120a04');
        c.r.box(c.head, c.HS + 0.1, 0.5, c.HS + 0.1, sack, 0, c.top - 0.2, 0); c.r.box(c.head, c.HS + 0.16, 0.18, c.HS + 0.16, rust, 0, c.top + 0.1, 0); c.r.box(c.head, 0.3, 0.2, 0.3, rust, 0, c.top + 0.26, 0); },
      extra: c => { const iron = c.M(0x8a8e92, null, '#101214'), leather = c.M(0x6a4a2a, 0.3);
        c.r.box(c.torso, 1.0, 0.9, 0.1, iron, 0, 0.75, 0.34); c.r.box(c.torso, 1.3, 0.16, 0.7, leather, 0, -0.38, 0);
        for (const s of [-1, 1]) c.r.box(c.r.bones[s < 0 ? 'armL' : 'armR'], 0.7, 0.4, 0.72, iron, s * 0.95, 0.95, 0);
        c.r.box(c.torso, 0.14, 1.9, 0.08, leather, 0.3, 0.4, 0.36, 0, 0, 0.55); } });
  };
  // lính canh công nghệ: matte black armour, cyan visor + seams, energy rifle
  G.createTechGuard = function (o) {
    o = o || {};
    const r = humanoid({ name: o.name || 'Lính canh công nghệ', tag: '#7ae8ff', skin: 0x26292e, shirt: 0x24282e, pants: 0x1c1f24, boots: 0x101215, arm: 0x2e333a, weapon: 'rifle',
      hat: c => { const h = c.M(0x30353c, null, '#0a0c0e'), cy = c.glow(0x3fe0ff);
        c.r.box(c.head, c.HS + 0.12, c.HS + 0.1, c.HS + 0.12, h, 0, c.top - c.HS / 2, 0); c.r.box(c.head, c.HS - 0.1, 0.18, 0.06, cy, 0, c.top - 0.5, c.fz + 0.06); c.r.box(c.head, 0.12, 0.4, c.HS + 0.14, c.M(0x1a1d22), 0, c.top + 0.08, 0); },
      extra: c => { const pl = c.M(0x3a4048, null, '#0a0c0e'), cy = c.glow(0x2ad0ff);
        c.r.box(c.torso, 1.0, 0.95, 0.12, pl, 0, 0.75, 0.34); c.r.box(c.torso, 0.5, 0.1, 0.06, cy, 0, 0.75, 0.42); c.r.box(c.torso, 0.06, 0.6, 0.06, cy, 0, 0.3, 0.42);
        for (const s of [-1, 1]) { c.r.box(c.r.bones[s < 0 ? 'armL' : 'armR'], 0.72, 0.46, 0.74, pl, s * 0.95, 0.95, 0); c.r.box(c.r.bones[s < 0 ? 'legL' : 'legR'], 0.64, 0.4, 0.1, pl, s * 0.32, -1.0, 0.33); c.r.box(c.r.bones[s < 0 ? 'legL' : 'legR'], 0.06, 0.3, 0.06, cy, s * 0.32, -1.0, 0.4); } } });
    return r;
  };
  // phù thủy: travelling healer — wide pointed hat, deep-green robe with gold trim, braid, staff with a glowing green gem
  G.createWitch = function (o) {
    o = o || {};
    return humanoid({ name: o.name || 'Phù thủy', tag: '#7dffb0', skin: 0xf0cdb0, shirt: 0x1f5a44, pants: 0x18463a, boots: 0x2a1e18, arm: 0x1f5a44, face: F.witch, weapon: 'staff', gem: 0x7dffb0,
      hat: c => { const hm = c.M(0x2a1f3e, 0.4), band = c.M(0xd2a040), hair = c.M(0x6a3a1e);
        c.r.box(c.head, c.HS + 0.12, 0.3, c.HS + 0.12, hair, 0, c.top - 0.05, 0); for (const s of [-1, 1]) c.r.box(c.head, 0.16, 0.9, 0.5, hair, s * (c.HS / 2 + 0.06), c.top - 0.55, -0.2);
        c.r.box(c.head, 0.3, 1.1, 0.3, hair, 0, c.top - 1.1, -(c.HS / 2 + 0.1));                 // braid
        c.r.box(c.head, 2.1, 0.1, 2.1, hm, 0, c.top + 0.12, 0); c.r.box(c.head, 1.3, 0.12, 1.3, band, 0, c.top + 0.22, 0);
        c.r.box(c.head, 1.05, 0.5, 1.05, hm, 0, c.top + 0.45, 0); c.r.box(c.head, 0.7, 0.5, 0.7, hm, 0.05, c.top + 0.9, -0.05, 0, 0, -0.15); c.r.box(c.head, 0.36, 0.45, 0.36, hm, 0.2, c.top + 1.3, -0.1, 0, 0, -0.45); },
      extra: c => { const gold = c.M(0xd2a040, null, '#2a1a00'), robe = c.M(0x1f5a44, 0.45);
        c.r.box(c.torso, 1.5, 0.9, 0.8, robe, 0, -0.75, 0); for (const s of [-1, 1]) c.r.box(c.r.bones[s < 0 ? 'legL' : 'legR'], 0.72, 0.9, 0.74, robe, s * 0.34, -1.05, 0);
        c.r.box(c.torso, 0.1, 1.7, 0.08, gold, 0, 0.36, 0.35); c.r.box(c.torso, 1.28, 0.12, 0.7, gold, 0, -0.3, 0); c.r.box(c.torso, 0.3, 0.3, 0.06, c.glow(0x7dffb0), 0, 0.85, 0.37, 0, 0, 0.78); } });
  };
  // kiểm lâm: olive uniform, ranger hat, bandolier, rifle
  G.createRanger = function (o) {
    o = o || {};
    return humanoid({ name: o.name || 'Kiểm lâm', tag: '#b8e07a', skin: o.skin || 0xc8956e, shirt: 0x5a6a3a, pants: 0x4a4a32, boots: 0x3a2a1a, arm: 0x5a6a3a, face: F.kind, weapon: o.armed === false ? null : 'rifle', rifleGlow: 0xffd070,
      hat: c => { const h = c.M(0x7a6040); c.r.box(c.head, 1.9, 0.08, 1.9, h, 0, c.top + 0.02, 0); c.r.box(c.head, c.HS + 0.06, 0.4, c.HS + 0.06, h, 0, c.top + 0.2, 0); c.r.box(c.head, c.HS + 0.08, 0.1, c.HS + 0.08, c.M(0x3a2a1a), 0, c.top + 0.08, 0); },
      extra: c => { c.r.box(c.torso, 0.16, 2.0, 0.08, c.M(0x3a2a1a), 0, 0.4, 0.36, 0, 0, 0.6); c.r.box(c.torso, 1.0, 0.36, 0.1, c.M(0x4a5a2a, 0.3), 0, 0.15, 0.34); } });
  };
  // lính Mỹ: helmet, camo, vest, rifle (generals use G.createUSRep)
  G.createUSSoldier = function (o) {
    o = o || {};
    return humanoid({ name: o.name || 'Lính Mỹ', tag: '#9fc4ff', skin: o.skin || 0xd8a888, shirt: 0x4f5a3c, pants: 0x46503a, boots: 0x2a2620, arm: 0x4f5a3c, face: F.kind, weapon: 'rifle', rifleGlow: 0xffb050,
      hat: c => { const h = c.M(0x4a5638); c.r.box(c.head, c.HS + 0.16, 0.42, c.HS + 0.16, h, 0, c.top + 0.06, 0); c.r.box(c.head, c.HS + 0.2, 0.1, c.HS + 0.24, h, 0, c.top - 0.12, 0.02); },
      extra: c => { c.r.box(c.torso, 1.1, 1.0, 0.14, c.M(0x3a4430, 0.3), 0, 0.7, 0.33); c.r.box(c.torso, 0.3, 0.2, 0.06, c.M(0xe8e8e8), 0.32, 0.95, 0.42); } });
  };

  // ================================================================== Iron Man — Phase 2: SCRAP GIANT
  // a giant voxel humanoid assembled from scrap pieces flying in (assemble(t) 0→1); arc reactor + Mark-85 faceplate glow
  G.createScrapGiant = function (o) {
    o = o || {};
    const Rig = G.P2Rig, T = G.P2Tex;
    const r = new Rig(o.name || 'Iron Man — Giáp Sắt Vụn', 0.62, 2.04, '#ffb35a'); r.tagY = 4.2;
    const IT = T.ironTex();
    const rust = r.mat('l', 0x7a5a44, { map: IT, tile: 0.5 }), steel = r.mat('l', 0x8a8e94, { map: IT, tile: 0.5, emissive: '#0c0c0e' }), dark = r.mat('l', 0x3a3a40, { map: IT, tile: 0.5 });
    const red = r.mat('l', 0xa82020, { emissive: '#200000' }), gold = r.mat('l', 0xc8a040, { emissive: '#201400' }), core = r.mat('basic', 0x9ff8ff), eye = r.mat('basic', 0xfff4c0);
    const RNG = G.rng(4242), pick = () => [rust, steel, dark, rust][Math.floor(RNG() * 4)];
    r.pieces = [];
    const piece = (bone, w, h, d, x, y, z, m) => { const o2 = r.box(bone, w, h, d, m || pick(), x, y, z, (RNG() - 0.5) * 0.25, (RNG() - 0.5) * 0.25, (RNG() - 0.5) * 0.25); o2.userData.home = o2.position.clone(); o2.userData.homeR = o2.rotation.clone(); r.pieces.push(o2); return o2; };
    const torso = r.bone('torso', r.model, V3(0, -0.2, 0));
    for (const s of [-1, 1]) {
      const leg = r.bone(s < 0 ? 'legL' : 'legR', r.model, V3(s * 0.6, -0.5, 0));
      for (let k = 0; k < 5; k++) piece(leg, 0.8 + RNG() * 0.25, 0.42, 0.8 + RNG() * 0.2, s * 0.6 + (RNG() - 0.5) * 0.1, -0.75 - k * 0.3, (RNG() - 0.5) * 0.1);
      piece(leg, 1.0, 0.36, 1.25, s * 0.6, -1.9, 0.15, dark);
    }
    for (let k = 0; k < 14; k++) piece(torso, 0.7 + RNG() * 0.6, 0.45 + RNG() * 0.3, 0.6 + RNG() * 0.4, (RNG() - 0.5) * 1.6, 0.2 + RNG() * 1.7, (RNG() - 0.5) * 0.6);
    piece(torso, 2.4, 1.3, 1.3, 0, 1.15, 0, steel); piece(torso, 2.0, 0.7, 1.15, 0, 0.1, 0, dark);
    piece(torso, 0.7, 0.7, 0.12, 0, 1.2, 0.68, red); r.core = r.box(torso, 0.4, 0.4, 0.1, core, 0, 1.2, 0.76); // arc reactor
    for (const s of [-1, 1]) {
      const arm = r.bone(s < 0 ? 'armL' : 'armR', torso, V3(s * 1.45, 1.55, 0), torso.userData.pivot);
      piece(arm, 1.1, 0.8, 1.2, s * 1.6, 1.75, 0, rust);
      for (let k = 0; k < 4; k++) piece(arm, 0.75 + RNG() * 0.2, 0.5, 0.75 + RNG() * 0.2, s * 1.7, 1.15 - k * 0.48, 0);
      piece(arm, 1.1, 0.9, 1.1, s * 1.75, -0.95, 0.05, steel); piece(arm, 0.5, 0.18, 0.5, s * 1.75, -1.05, 0.62, core); // repulsor glow on the fist
    }
    const head = r.bone('head', torso, V3(0, 1.9, 0), torso.userData.pivot);
    piece(head, 1.15, 0.95, 1.05, 0, 2.35, 0, red); piece(head, 0.7, 0.55, 0.12, 0, 2.3, 0.56, gold);
    r.box(head, 0.2, 0.08, 0.04, eye, -0.17, 2.42, 0.64); r.box(head, 0.2, 0.08, 0.04, eye, 0.17, 2.42, 0.64);
    for (let k = 0; k < 5; k++) piece(head, 0.3, 0.3, 0.3, (RNG() - 0.5) * 1.1, 2.9 + RNG() * 0.2, (RNG() - 0.5) * 0.8);
    const L = new THREE.PointLight(0x7ff0ff, 1.6, 8); L.position.set(0, 1.2, 1.2); r.model.add(L); r.light = L;
    r.assembleK = 1;
    // pieces start scattered around (world-ish offsets in model space) and converge
    for (const pc of r.pieces) { const a = RNG() * 6.28, d = 6 + RNG() * 7; pc.userData.from = V3(Math.cos(a) * d, -1.5 + RNG() * 6, Math.sin(a) * d); pc.userData.delay = RNG() * 0.6; }
    r.assemble = function (k) { this.assembleK = k; };
    r.animate = function (dt, sp) {
      const b = this.bones, t = this.t, Tm = this.timers;
      // assembly: lerp every piece from its scattered start to its home with a spin
      for (const pc of this.pieces) {
        const u = G.clamp((this.assembleK - pc.userData.delay) / (1 - pc.userData.delay * 0.9), 0, 1), e = u * u * (3 - 2 * u);
        pc.position.lerpVectors(pc.userData.from, pc.userData.home, e); pc.visible = this.assembleK > pc.userData.delay * 0.5;
        pc.rotation.set(pc.userData.homeR.x + (1 - e) * 6, pc.userData.homeR.y + (1 - e) * 4, pc.userData.homeR.z);
      }
      let legA = 0, aL = 0, aR = 0, aLz = -0.1, aRz = 0.1, tx = 0;
      if (sp > 0.1) { legA = Math.sin(t * 3.5) * 0.4; aL = -legA * 0.5; aR = legA * 0.5; }
      if (Tm.windup > 0) { aR = -2.5; tx = -0.15; }
      if (Tm.punch > 0) { aR = -1.2; tx = 0.3; }
      if (Tm.stompUp > 0) { aL = aR = -2.8; }
      if (Tm.stomp > 0) { aL = aR = -0.8; tx = 0.35; }
      if (Tm.beam > 0 || Tm.laser > 0) { aL = aR = -1.55; aLz = 0.3; aRz = -0.3; }
      if (Tm.throw > 0) { aR = -2.9; tx = -0.2; }
      if (Tm.hit > 0) tx = -0.2;
      if (Tm.stagger > 0) { tx = -0.35; aLz = -0.9; aRz = 0.9; }
      if (this.kneel) { tx = 0.5; aL = aR = -0.3; }
      b.legL.rotation.x = legA; b.legR.rotation.x = -legA;
      const k = Math.min(1, dt * 10);
      b.armL.rotation.x += (aL - b.armL.rotation.x) * k; b.armR.rotation.x += (aR - b.armR.rotation.x) * k;
      b.armL.rotation.z += (aLz - b.armL.rotation.z) * k; b.armR.rotation.z += (aRz - b.armR.rotation.z) * k;
      b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 8);
      this.core.material.color.setHSL(0.5, 1, 0.75 + Math.sin(t * 6) * 0.15);
      if (this.light) this.light.intensity = 1.2 + Math.sin(t * 6) * 0.4 + (Tm.beam > 0 ? 1.5 : 0);
      if (this.defeated) this.model.rotation.z = Math.min(1.45, (this.defT = (this.defT || 0) + dt) * 1.2);
    };
    return r;
  };

  // ================================================================== Mr. X — Phase 2 (mutated tyrant, ROUNDED model)
  // Not voxel: smooth spheres / capsules / tapered cylinders, soft canvas textures, Phong flesh with a wet sheen.
  // Pale blue-grey skin, bald head with faintly glowing eyes and a scar; the right arm has mutated into a huge mass of
  // red flesh with bulging eye-like pustules, cuff rings at the wrist and four long curved bone claws; the flesh spreads
  // over the right shoulder and chest (root-like tendrils) around an exposed, pulsing heart; left forearm in a black
  // leather glove with a rolled cuff; torn wrap-around leather coat-skirt with silver buckles; leather trousers, boots.
  // Static parts of every bone are merged per material (few draw calls). Same rig contract / timers as every boss.
  const mx2Tex = {};
  function softTex(key, size, draw) {
    if (mx2Tex[key]) return mx2Tex[key];
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); draw(x, size, G.rng(key.length * 131 + 7));
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return (mx2Tex[key] = t);
  }
  const blot = (x, cx, cy, r, col) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
  const vein = (x, R, S, col, wdt, n) => { x.strokeStyle = col; x.lineWidth = wdt; for (let k = 0; k < n; k++) { x.beginPath(); let px = R() * S, py = R() * S; x.moveTo(px, py); for (let s = 0; s < 6; s++) { px += (R() - 0.5) * S * 0.25; py += R() * S * 0.18; x.lineTo(px, py); } x.stroke(); } };
  G.createMrX2 = function (o) {
    o = o || {};
    const Rig = G.P2Rig;
    const r = new Rig(o.name || 'Mr. X', o.scale || 0.72, 2.1, o.tagColor || '#ff4a3a'); r.tagY = 3.6;
    const S = 128;
    const fleshT = softTex('mx2_flesh', S, (x, S, R) => { x.fillStyle = '#c9b0b0'; x.fillRect(0, 0, S, S); for (let k = 0; k < 90; k++) blot(x, R() * S, R() * S, 4 + R() * 14, R() < 0.5 ? 'rgba(90,40,45,0.55)' : 'rgba(255,225,220,0.45)'); vein(x, R, S, 'rgba(60,20,30,0.75)', 1.6, 14); vein(x, R, S, 'rgba(120,60,90,0.5)', 1, 10); });
    const skinT = softTex('mx2_skin', S, (x, S, R) => { x.fillStyle = '#dcdcdc'; x.fillRect(0, 0, S, S); for (let k = 0; k < 70; k++) blot(x, R() * S, R() * S, 6 + R() * 16, R() < 0.6 ? 'rgba(120,120,135,0.25)' : 'rgba(255,255,255,0.35)'); vein(x, R, S, 'rgba(90,100,140,0.25)', 1, 6); });
    const leatherT = softTex('mx2_leather', S, (x, S, R) => { x.fillStyle = '#d2d2d2'; x.fillRect(0, 0, S, S); for (let k = 0; k < 40; k++) { x.strokeStyle = `rgba(40,40,40,${0.2 + R() * 0.3})`; x.lineWidth = 1 + R() * 2; x.beginPath(); const y = R() * S; x.moveTo(0, y); x.bezierCurveTo(S * 0.3, y + (R() - 0.5) * 20, S * 0.7, y + (R() - 0.5) * 20, S, y + (R() - 0.5) * 10); x.stroke(); } for (let k = 0; k < 50; k++) blot(x, R() * S, R() * S, 3 + R() * 8, 'rgba(255,255,255,0.3)'); });
    const M = (color, op) => { op = op || {}; const m = new THREE.MeshPhongMaterial({ color, map: op.map || null, shininess: op.sh || 10, specular: new THREE.Color(op.spec || 0x1a1a1a), emissive: new THREE.Color(op.em || 0x000000), side: op.side || THREE.FrontSide }); m.userData.baseEmissive = m.emissive.clone(); r.mats.push(m); return m; };
    const skin = M(0x98a2c2, { map: skinT, sh: 14, spec: 0x2a2c34 }), skinD = M(0x7a84a4, { map: skinT, sh: 10 }), skinL = M(0xaab4d2, { map: skinT, sh: 16, spec: 0x30323a });
    const flesh = M(0x9a3842, { map: fleshT, sh: 46, spec: 0x553035, em: 0x1a0306 }), fleshD = M(0x5e1c26, { map: fleshT, sh: 36, spec: 0x402026 }), fleshL = M(0xb8606a, { map: fleshT, sh: 60, spec: 0x664048, em: 0x200508 });
    const leather = M(0x2a2a2e, { map: leatherT, sh: 30, spec: 0x3a3a40 }), leatherD = M(0x1a1a1d, { map: leatherT, sh: 24, spec: 0x2a2a30 }), skirtM = M(0x26262a, { map: leatherT, sh: 26, spec: 0x34343a, side: THREE.DoubleSide });
    const sole = M(0x0e0e10, { sh: 6 });
    const trousers = M(0x45464e, { map: leatherT, sh: 36, spec: 0x50505a }), trousersD = M(0x2e2f35, { map: leatherT, sh: 28 });
    const metal = M(0xc4c8ce, { sh: 80, spec: 0x888888 }), bone = M(0xe0d0ae, { sh: 50, spec: 0x504838, em: 0x120e08 }), boneD = M(0x8e6c50, { sh: 40, spec: 0x403028 }), dark = M(0x1a1214);
    const heartM = M(0xd0343e, { sh: 70, spec: 0x884048, em: 0x7a0a12 }), eyeM = M(0xffd8d0, { em: 0x803020 }), white = M(0xece2cc, { sh: 90, spec: 0x777060, em: 0x161008 }), pupil = M(0x200606, { sh: 100, spec: 0x553333 });
    const SPH = new THREE.SphereGeometry(1, 20, 14), cap = (rad, len) => new THREE.CapsuleGeometry(rad, len, 6, 16);
    const cyl = (rt, rb, h, open, ts, tl) => new THREE.CylinderGeometry(rt, rb, h, 22, 1, !!open, ts || 0, tl == null ? Math.PI * 2 : tl);
    const add = (b, geo, m, x, y, z, rx, ry, rz, sx, sy, sz) => { const ms = new THREE.Mesh(geo, m), pv = b.userData.pivot || V3(0, 0, 0); ms.position.set(x - pv.x, y - pv.y, z - pv.z); ms.rotation.set(rx || 0, ry || 0, rz || 0); if (sx != null) ms.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz); b.add(ms); return ms; };
    const ball = (b, m, x, y, z, sx, sy, sz) => add(b, SPH, m, x, y, z, 0, 0, 0, sx, sy, sz);
    // ---- legs: rounded thighs and shins in leather, chunky boots with a buckle strap
    for (const s of [-1, 1]) {
      const leg = r.bone(s < 0 ? 'legL' : 'legR', r.model, V3(s * 0.42, -0.4, 0)), X = s * 0.44;
      add(leg, cap(0.33, 0.85), trousers, X, -0.62, 0); ball(leg, trousers, X, -0.55, 0.12, 0.3, 0.42, 0.28); ball(leg, trousersD, X, -1.16, 0.1, 0.28, 0.2, 0.28); add(leg, cap(0.29, 0.42), trousers, X, -1.42, 0); ball(leg, trousers, X, -1.32, -0.1, 0.24, 0.3, 0.22); for (const k of [0, 1, 2]) add(leg, new THREE.TorusGeometry(0.36 - k * 0.01, 0.03, 6, 18), trousersD, X, -0.45 - k * 0.42, 0, Math.PI / 2 + 0.15, 0, 0);
      add(leg, cyl(0.36, 0.4, 0.42), dark, X, -1.66, 0.02); ball(leg, dark, X, -1.8, 0.2, 0.38, 0.22, 0.5); add(leg, cyl(0.42, 0.42, 0.14), sole, X, -1.96, 0.12, 0, 0, 0, 1, 1, 1.45); // boot shaft, rounded toe, thick sole resting ON the floor
      add(leg, new THREE.TorusGeometry(0.37, 0.045, 8, 20), leatherD, X, -1.62, 0.03, Math.PI / 2); add(leg, new THREE.BoxGeometry(0.16, 0.1, 0.05), metal, X + s * 0.2, -1.62, 0.36);
    }
    // ---- torso: barrel chest, abs, traps, back muscles
    const torso = r.bone('torso', r.model, V3(0, -0.3, 0)); torso.position.y = 0.12;
    ball(torso, leatherD, 0, -0.42, 0, 0.7, 0.36, 0.48);
    ball(torso, skin, 0, 1.1, 0, 0.92, 0.7, 0.5); ball(torso, skin, 0, 0.32, 0.02, 0.56, 0.66, 0.4); for (const s of [-1, 1]) ball(torso, skin, s * 0.5, 0.82, -0.08, 0.36, 0.62, 0.38); // chest · waist · lats (V-shape)
    for (const s of [-1, 1]) { ball(torso, skin, s * 0.46, 1.72, -0.08, 0.5, 0.4, 0.42); ball(torso, skinL, s * 0.4, 1.24, 0.36, 0.46, 0.3, 0.2); ball(torso, skinD, s * 0.4, 1.38, 0.3, 0.42, 0.08, 0.18); ball(torso, skinD, s * 0.36, 1.0, -0.34, 0.4, 0.62, 0.2); ball(torso, skinD, s * 0.42, 0.35, 0.14, 0.13, 0.42, 0.22); for (let j = 0; j < 3; j++) ball(torso, skinD, s * 0.5, 0.95 - j * 0.15, 0.3, 0.12, 0.05, 0.12); } // traps · pecs · pec line · back · obliques · serratus
    for (let j = 0; j < 4; j++) for (const s of [-1, 1]) ball(torso, skinL, s * 0.15, 0.7 - j * 0.22, 0.38, 0.13, 0.1, 0.07); // eight-pack
    // mutation over the right chest / shoulder, tendrils creeping across, heart near the centre
    for (const [x, y, z, R0, m] of [[0.52, 1.25, 0.12, 0.44, flesh], [0.72, 1.62, 0.0, 0.42, fleshD], [0.45, 1.1, 0.26, 0.34, flesh], [0.6, 1.62, 0.22, 0.3, fleshL], [0.36, 0.9, 0.26, 0.26, flesh], [0.6, 0.8, 0.06, 0.3, fleshD], [0.28, 1.44, 0.32, 0.24, fleshL], [0.48, 1.2, -0.3, 0.36, fleshD], [0.24, 1.55, -0.34, 0.26, flesh], [0.16, 1.08, 0.38, 0.17, fleshL]]) ball(torso, m, x, y, z, R0);
    for (let k = 0; k < 7; k++) { const a = -1.0 + k * 0.3, L = 0.22 + (k % 3) * 0.06, px = 0.18 - Math.cos(a) * 0.3, py = 1.3 + Math.sin(a) * 0.28; add(torso, SPH, k % 2 ? fleshD : flesh, px, py, Math.sqrt(Math.max(0.01, 1 - (px / 0.92) ** 2 - ((py - 1.1) / 0.7) ** 2)) * 0.5 + 0.03, 0, 0, a, L, 0.035, 0.025); } // root-like tendrils hugging the chest
    const heartG = r.bone('heart', torso, V3(-0.04, 1.04, 0.5), torso.userData.pivot);
    ball(heartG, fleshD, -0.04, 1.04, 0.46, 0.22, 0.24, 0.1); ball(heartG, heartM, -0.04, 1.04, 0.5, 0.15, 0.17, 0.1); ball(heartG, fleshL, 0.03, 1.13, 0.56, 0.055); for (const [a, l] of [[0.5, 0.13], [2.4, 0.11], [4.2, 0.12]]) add(heartG, SPH, fleshD, -0.04 + Math.cos(a) * 0.16, 1.04 + Math.sin(a) * 0.16, 0.49, 0, 0, a, l, 0.022, 0.02); r.heart = heartG; // heart sunk in flesh, with vessels
    add(torso, cap(0.2, 0.9), fleshD, 0.32, 1.15, -0.4, 0.1, 0, -0.12); add(torso, cap(0.13, 0.6), flesh, 0.5, 1.3, -0.36, 0, 0, -0.35); ball(torso, fleshL, 0.25, 1.5, -0.5, 0.12, 0.1, 0.08); ball(torso, fleshL, 0.38, 0.85, -0.5, 0.09); // fused mutation along the spine         // spine ridge (mutated side)
    // wrap-around coat-skirt: back + sides as an open cylinder, two front flaps, a belt, buckles and a torn hem
    add(torso, cyl(0.72, 0.92, 0.95, true, 0.8, Math.PI * 2 - 1.6), skirtM, 0, -0.88, 0, 0, 0, 0, 1, 1, 0.78);
    for (const s of [-1, 1]) { add(torso, cyl(0.76, 0.88, 0.8, true, s < 0 ? -0.95 : 0.45, 0.5), skirtM, 0, -0.82, 0.02, 0, 0, 0, 1, 1, 0.82); add(torso, new THREE.BoxGeometry(0.07, 0.55, 0.04), leatherD, s * 0.33, -0.86, 0.54); add(torso, new THREE.BoxGeometry(0.17, 0.13, 0.04), metal, s * 0.33, -0.7, 0.57); }
    for (let k = 0; k < 13; k++) { const a = 0.85 + k * (Math.PI * 2 - 1.7) / 12, len = 0.18 + ((k * 7) % 5) * 0.06; add(torso, new THREE.ConeGeometry(0.14, len, 4), skirtM, Math.sin(a) * 0.9, -1.35 - len / 2, Math.cos(a) * 0.9 * 0.78, Math.PI, a, 0); }
    add(torso, new THREE.TorusGeometry(0.72, 0.075, 10, 30), leatherD, 0, -0.52, 0, Math.PI / 2, 0, 0, 1, 0.7, 1); add(torso, new THREE.BoxGeometry(0.22, 0.17, 0.05), metal, -0.24, -0.52, 0.52);
    // ---- head: thick neck, bald skull, heavy brow, glowing eyes, scar, ears
    const head = r.bone('head', torso, V3(0, 1.75, 0), torso.userData.pivot);
    // skull: z of the face surface ≈ -0.02 + 0.46·√(1 − (x/0.44)² − ((y−2.47)/0.54)²) — every feature sits ON it
    add(head, cyl(0.34, 0.44, 0.5), skin, 0, 1.92, 0); ball(head, skin, 0, 2.47, -0.02, 0.44, 0.54, 0.46); ball(head, skin, 0, 2.15, 0.08, 0.36, 0.24, 0.38);
    add(head, cap(0.085, 0.5), skinD, 0, 2.6, 0.42, 0, 0, Math.PI / 2);                                                         // heavy brow
    for (const s of [-1, 1]) { ball(head, dark, s * 0.16, 2.5, 0.395, 0.1, 0.06, 0.04); ball(head, eyeM, s * 0.16, 2.5, 0.41, 0.07, 0.03, 0.03); // deep socket + narrow glowing eye
      ball(head, skinL, s * 0.23, 2.38, 0.37, 0.1, 0.06, 0.07); ball(head, skin, s * 0.43, 2.46, 0.0, 0.07, 0.13, 0.1); ball(head, skinD, s * 0.2, 2.24, 0.36, 0.1, 0.08, 0.06); } // cheekbones, ears, cheek hollows
    ball(head, skin, 0, 2.43, 0.44, 0.055, 0.12, 0.06); ball(head, skinL, 0, 2.33, 0.46, 0.075, 0.06, 0.07); for (const s of [-1, 1]) ball(head, skinD, s * 0.05, 2.31, 0.45, 0.035, 0.03, 0.03); // nose
    add(head, cap(0.022, 0.2), dark, 0, 2.18, 0.455, 0, 0, Math.PI / 2); ball(head, skinD, 0, 2.15, 0.45, 0.12, 0.03, 0.04); for (const s of [-1, 1]) add(head, cap(0.018, 0.07), dark, s * 0.13, 2.165, 0.44, 0, 0, s * 1.1); // grim mouth
    add(head, cap(0.018, 0.3), fleshD, -0.24, 2.36, 0.36, 0, 0, 0.35);                                                           // scar
    r.eyes = new THREE.PointLight(0xff3020, 0.25, 1.6); r.eyes.position.set(0, 2.52 - 1.75, 1.3); head.add(r.eyes);
    // ---- left arm: round deltoid, bare upper arm, rolled cuff, black leather glove
    const aL = r.bone('armL', torso, V3(-1.12, 1.45, 0), torso.userData.pivot);
    ball(aL, skin, -1.16, 1.5, 0, 0.46, 0.42, 0.46); add(aL, cap(0.28, 0.55), skin, -1.27, 0.86, 0); ball(aL, skinL, -1.25, 0.92, 0.16, 0.25, 0.36, 0.22); ball(aL, skinD, -1.3, 0.95, -0.16, 0.24, 0.38, 0.2);
    add(aL, new THREE.TorusGeometry(0.33, 0.09, 10, 22), leatherD, -1.28, 0.42, 0, Math.PI / 2); add(aL, cyl(0.33, 0.29, 0.9), leather, -1.3, -0.08, 0.02);
    ball(aL, leather, -1.32, -0.64, 0.05, 0.28, 0.3, 0.32); for (let k = 0; k < 4; k++) add(aL, cap(0.065, 0.2), leather, -1.32 + (k - 1.5) * 0.12, -0.9, 0.14, 0.15, 0, 0);
    // ---- right arm: the mutation
    const aR = r.bone('armR', torso, V3(1.15, 1.5, 0), torso.userData.pivot);
    ball(aR, flesh, 1.36, 1.52, 0, 0.66, 0.6, 0.64); ball(aR, fleshD, 1.58, 1.85, -0.16, 0.3); ball(aR, fleshL, 1.72, 1.45, 0.3, 0.22); add(aR, new THREE.ConeGeometry(0.1, 0.4, 8), bone, 1.55, 2.2, 0.1, 0, 0, -0.5);
    add(aR, cap(0.5, 0.75), flesh, 1.5, 0.72, 0); add(aR, cap(0.26, 0.6), fleshD, 1.84, 0.8, 0.1, 0, 0, 0.12); add(aR, cap(0.22, 0.5), fleshL, 1.18, 0.6, 0.3, 0, 0, -0.1); for (let k = 0; k < 4; k++) add(aR, cap(0.05, 0.6), fleshD, 1.5 + Math.cos(k * 1.6) * 0.48, 0.8, Math.sin(k * 1.6) * 0.48, 0, 0, 0.15);
    const fore = r.bone('foreR', aR, V3(1.55, 0.15, 0), aR.userData.pivot); r.bones.foreR = fore;
    add(fore, cap(0.56, 0.75), flesh, 1.58, -0.45, 0.02); add(fore, cap(0.28, 0.7), fleshD, 1.98, -0.4, -0.15, 0, 0, 0.1); add(fore, cap(0.24, 0.6), fleshL, 1.15, -0.55, 0.3, 0, 0, -0.08); for (let k = 0; k < 5; k++) add(fore, cap(0.05, 0.8), fleshD, 1.58 + Math.cos(k * 1.3) * 0.58, -0.45, Math.sin(k * 1.3) * 0.58, 0, 0, 0.05);
    for (const y of [-1.0, -1.13]) add(fore, new THREE.TorusGeometry(0.6, 0.075, 10, 26), fleshD, 1.58, y, 0.03, Math.PI / 2);
    ball(fore, fleshD, 1.6, -1.4, 0.08, 0.74, 0.44, 0.76); ball(fore, flesh, 1.6, -1.25, 0.25, 0.62, 0.3, 0.58);
    add(fore, new THREE.ConeGeometry(0.09, 0.55, 10), bone, 0.95, -0.98, 0.12, 0, 0, 0.9);                                                 // spur claw
    // bulging eye-like pustules (they look around)
    r.pupils = [];
    for (const [b, x, y, z, s, ax] of [[aR, 1.98, 1.15, 0.3, 0.27, 1.5], [aR, 1.96, 0.42, -0.18, 0.23, 1.5], [fore, 2.14, -0.52, 0.24, 0.29, 1.58], [fore, 1.03, -0.22, 0.32, 0.21, 1.58], [fore, 2.13, -1.0, -0.26, 0.2, 1.58]]) {
      const d = V3(x - ax, 0, z).normalize(); ball(b, fleshD, x, y, z, s * 0.8); ball(b, white, x + d.x * s * 0.3, y, z + d.z * s * 0.3, s * 0.58);
      const p = ball(b, pupil, x + d.x * s * 0.8, y, z + d.z * s * 0.8, s * 0.24); p.userData.keep = true; p.userData.home = p.position.clone(); r.pupils.push(p);
    }
    // four long curved bone claws: tapered segments in nested bones (curl animated)
    r.claws = [];
    for (const [cx, cz, len] of [[1.12, 0.42, 1.6], [1.6, 0.58, 1.85], [2.06, 0.42, 1.65], [1.6, -0.42, 1.25]]) {
      ball(fore, fleshD, cx, -1.62, cz, 0.2);
      let parent = fore, y = -1.68, pv = fore.userData.pivot; const segs = [];
      for (let k = 0; k < 3; k++) {
        const L = len / 3, w0 = 0.23 - k * 0.07, w1 = Math.max(0.01, w0 - 0.05), sg = r.bone('claw', parent, V3(cx, y, cz), pv);
        add(sg, k === 2 ? new THREE.ConeGeometry(w0, L + 0.1, 14) : cyl(w0, w1, L + 0.08), k === 2 ? boneD : bone, cx, y - L / 2, cz, k === 2 ? Math.PI : 0, 0, 0); ball(sg, bone, cx, y, cz, w0 * 1.02); // joint ball → one continuous curved claw
        segs.push(sg); parent = sg; pv = V3(cx, y, cz); y -= L;
      }
      r.claws.push({ segs, back: cz < 0 });
    }
    // ---- fine detail pass (veins, tendons, bones under the skin, seams, laces, folds, spikes)
    const veinM = M(0x66729e, { map: skinT, sh: 20 }), thin = (rad, len) => cap(rad, len);
    const veinLine = (b, pts, m) => { for (let i = 0; i < pts.length - 1; i++) { const a = V3(...pts[i]), c = V3(...pts[i + 1]), d = c.clone().sub(a), L = d.length(); const ms = add(b, thin(m === veinM ? 0.022 : 0.03, L), m || veinM, (a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2); ms.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); } };
    // head: eye sockets, cheekbones, forehead creases, temple vein, neck tendons
    for (const s of [-1, 1]) add(head, thin(0.05, 0.36), skinD, s * 0.17, 1.98, 0.24, -0.35, 0, s * 0.35); // neck tendons
    for (const y of [2.7, 2.76]) add(head, thin(0.012, 0.26), skinD, 0, y, 0.39, 0, 0, Math.PI / 2);
    veinLine(head, [[0.36, 2.66, 0.25], [0.4, 2.55, 0.2], [0.42, 2.45, 0.24]]);
    // torso: collarbones, sternum line, shoulder blades, spine groove, veins over the left pec and down the belly
    for (const s of [-1, 1]) { add(torso, thin(0.045, 0.5), skinL, s * 0.3, 1.58, 0.33, 0, 0, s * 1.38); ball(torso, skinD, s * 0.3, 1.35, -0.46, 0.24, 0.3, 0.08); }
    add(torso, thin(0.02, 0.5), skinD, 0, 1.25, 0.5); add(torso, thin(0.03, 1.1), skinD, 0, 1.0, -0.49);
    veinLine(torso, [[-0.55, 1.45, 0.3], [-0.42, 1.3, 0.42], [-0.35, 1.1, 0.46], [-0.3, 0.9, 0.42]]); veinLine(torso, [[-0.38, 0.55, 0.36], [-0.3, 0.2, 0.38], [-0.24, -0.1, 0.32]]);
    // left arm: veins on the biceps, glove knuckles + seams + wrist strap
    veinLine(aL, [[-1.3, 1.2, 0.22], [-1.24, 0.95, 0.27], [-1.28, 0.7, 0.26], [-1.3, 0.5, 0.24]]); veinLine(aL, [[-1.1, 1.0, 0.2], [-1.14, 0.75, 0.24]]);
    for (let k = 0; k < 4; k++) ball(aL, leatherD, -1.32 + (k - 1.5) * 0.12, -0.74, 0.33, 0.06, 0.05, 0.05);
    for (const a of [0.4, 2.2, 4.0]) add(aL, thin(0.014, 0.8), leatherD, -1.3 + Math.sin(a) * 0.31, -0.08, 0.02 + Math.cos(a) * 0.31);
    add(aL, new THREE.TorusGeometry(0.29, 0.035, 6, 18), leatherD, -1.31, -0.48, 0.03, Math.PI / 2); add(aL, new THREE.BoxGeometry(0.09, 0.08, 0.04), metal, -1.31, -0.48, 0.33);
    // legs: outer seams, thigh strap + buckle, boot laces and toe caps
    for (const s of [-1, 1]) { const lg = r.bones[s < 0 ? 'legL' : 'legR'], X = s * 0.44;
      add(lg, thin(0.014, 1.3), trousersD, X + s * 0.33, -0.95, 0); add(lg, new THREE.TorusGeometry(0.35, 0.03, 6, 18), leatherD, X, -0.32, 0, Math.PI / 2); add(lg, new THREE.BoxGeometry(0.12, 0.09, 0.04), metal, X, -0.32, 0.35);
      for (let k = 0; k < 4; k++) add(lg, new THREE.BoxGeometry(0.2, 0.025, 0.03), leatherD, X, -1.5 - k * 0.08, 0.36 + k * 0.02, 0, 0, (k % 2 ? 0.35 : -0.35));
      ball(lg, sole, X, -1.86, 0.48, 0.24, 0.12, 0.14); }
    // skirt folds hanging in the leather (vertical creases) + a torn flap at the back
    for (let k = 0; k < 9; k++) { const a = 1.0 + k * 0.5; add(torso, thin(0.035, 0.75), skirtM, Math.sin(a) * 0.82, -0.95, Math.cos(a) * 0.82 * 0.78); }
    add(torso, new THREE.BoxGeometry(0.4, 0.3, 0.03), skirtM, -0.3, -1.55, -0.68, 0.2, 0, 0.3);
    // mutated arm: bone spikes breaking out of the shoulder, tendon ridges, glossy wet blisters
    for (const [x, y, z, rz, rx, h] of [[1.5, 2.0, -0.35, -0.6, -0.4, 0.45], [1.8, 1.75, -0.25, -1.0, -0.2, 0.35], [1.35, 1.9, 0.3, -0.3, 0.5, 0.3]]) add(aR, new THREE.ConeGeometry(0.08, h, 8), bone, x, y, z, rx, 0, rz);
    for (const [b, x, y, z, s] of [[aR, 1.15, 1.25, 0.45, 0.1], [aR, 1.8, 0.95, 0.38, 0.08], [fore, 1.3, -0.95, 0.5, 0.09], [fore, 1.95, -0.7, 0.3, 0.07], [fore, 1.4, -0.25, -0.5, 0.1]]) ball(b, fleshL, x, y, z, s);
    veinLine(aR, [[1.2, 1.3, 0.4], [1.25, 1.0, 0.48], [1.3, 0.7, 0.5], [1.32, 0.45, 0.46]], fleshD); veinLine(fore, [[1.3, -0.05, 0.5], [1.35, -0.4, 0.6], [1.42, -0.8, 0.6]], fleshD);
    r.light = new THREE.PointLight(0xff2a30, 0.5, 3.5); r.light.position.set(0, 1.0 - 0.3, 1.8); torso.add(r.light);
    // merge the static meshes of each bone per material → a handful of draw calls for the whole boss
    const merge = b => {
      const groups = new Map();
      for (const ms of b.children) if (ms.isMesh && !ms.userData.keep) { if (!groups.has(ms.material)) groups.set(ms.material, []); groups.get(ms.material).push(ms); }
      for (const [m, list] of groups) {
        if (list.length < 2) continue;
        const pos = [], nor = [], uv = [], idx = []; let base = 0;
        for (const ms of list) {
          ms.updateMatrix(); const gg = ms.geometry.clone(); gg.applyMatrix4(ms.matrix);
          const p = gg.attributes.position, n = gg.attributes.normal, u = gg.attributes.uv;
          for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); if (u) uv.push(u.getX(i), u.getY(i)); else uv.push(0, 0); }
          if (gg.index) for (const i of gg.index.array) idx.push(base + i); else for (let i = 0; i < p.count; i++) idx.push(base + i);
          base += p.count; gg.dispose(); b.remove(ms);
        }
        const g2 = new THREE.BufferGeometry();
        g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g2.setIndex(idx); g2.computeBoundingSphere(); b.add(new THREE.Mesh(g2, m));
      }
    };
    for (const k in r.bones) if (k !== 'claw') merge(r.bones[k]);
    r.model.traverse(n => { if (n.isGroup && n !== r.model && !Object.values(r.bones).includes(n)) merge(n); }); // claw segments
    r.animate = function (dt, sp) {
      const b = this.bones, t = this.t, Tm = this.timers;
      this.pupils.forEach((p, i) => { p.position.x = p.userData.home.x + Math.sin(t * 0.9 + i * 2.1) * 0.025; p.position.y = p.userData.home.y + Math.cos(t * 0.7 + i) * 0.02; });
      let legA = 0, aLx = 0.05, aRx = -0.3, aLz = -0.12, aRz = 0.32, tx = 0.06, hx = 0, hop = 0, fx = -0.5, curl = 0.42, shake = 0; // heavy arm carried forward, claws off the floor
      if (sp > 0.1) { const f = sp > 4 ? 7 : 4.2; legA = Math.sin(t * f) * (sp > 4 ? 0.65 : 0.4); aLx = -legA * 0.5; aRx = -0.3 + legA * 0.2; hop = Math.abs(Math.sin(t * f)) * 0.07; tx = sp > 4 ? 0.2 : 0.1; }
      else { tx = 0.06 + Math.sin(t * 1.4) * 0.03; aRz = 0.32 + Math.sin(t * 1.1) * 0.04; }  // heavy breathing, arm sways
      if (Tm.windup > 0) { aRx = -2.6; aRz = 0.5; fx = -0.9; tx = -0.12; curl = 0.6; }
      if (Tm.attack > 0 || Tm.punch > 0) { aRx = 0.5; aRz = 0.2; fx = -0.1; tx = 0.32; curl = 0.1; }
      if (Tm.combo > 0) { const k = Math.sin(t * 20); aRx = -1.2 + k * 1.1; fx = -0.4; tx = 0.2; curl = 0.2; }
      if (Tm.stompUp > 0) { aRx = aLx = -2.8; aRz = 0.4; aLz = -0.4; hx = -0.25; curl = 0.6; }
      if (Tm.stomp > 0) { aRx = aLx = -0.6; tx = 0.42; curl = 0.1; }
      if (Tm.roar > 0 || Tm.transform > 0) { aLz = -1.25; aRz = 1.15; aLx = aRx = -0.3; hx = -0.5; tx = -0.25; curl = 0.7; shake = Tm.transform > 0 ? 0.06 : 0.02; }
      if (Tm.hit > 0) { tx = -0.22; hx = -0.15; }
      if (Tm.stagger > 0) { tx = -0.4; hx = -0.3; aLz = -0.9; aRz = 1.0; legA = Math.sin(t * 9) * 0.15; }
      if (this.kneel) { tx = 0.55; hx = 0.3; legA = 0; aRx = 0.2; aLx = 0.1; }
      b.legL.rotation.x = legA; b.legR.rotation.x = -legA;
      const k = Math.min(1, dt * 11);
      b.armL.rotation.x += (aLx - b.armL.rotation.x) * k; b.armR.rotation.x += (aRx - b.armR.rotation.x) * k;
      b.armL.rotation.z += (aLz - b.armL.rotation.z) * k; b.armR.rotation.z += (aRz - b.armR.rotation.z) * k;
      b.foreR.rotation.x += (fx - b.foreR.rotation.x) * k;
      b.torso.rotation.x += (tx - b.torso.rotation.x) * Math.min(1, dt * 8); b.head.rotation.x += (hx - b.head.rotation.x) * Math.min(1, dt * 8);
      b.torso.position.y = 0.12 + hop - (this.kneel ? 0.6 : 0); // upper body sits higher → long legs as in the sheet b.torso.position.x = shake ? (Math.random() - 0.5) * shake : 0;
      for (const c of this.claws) c.segs.forEach((s, i) => { const want = (c.back ? -1 : 1) * (curl + Math.sin(t * 3 + i) * 0.04) * (i ? 1.2 : 0.6); s.rotation.x += (want - s.rotation.x) * k; });
      const beat = Math.pow(Math.max(0, Math.sin(t * (Tm.roar > 0 ? 9 : 5.5))), 8);
      this.heart.scale.setScalar(1 + beat * 0.28); this.light.intensity = 0.2 + beat * 0.9 + (Tm.roar > 0 ? 0.6 : 0); this.eyes.intensity = 0.15 + (Tm.windup > 0 || Tm.roar > 0 ? 0.5 : 0);
      if (this.defeated) this.model.rotation.z = Math.min(1.45, (this.defT = (this.defT || 0) + dt) * 1.2);
    };
    return r;
  };

  // phantom armour (Sơn's magic): a translucent glowing copy of the Phase-1 knight
  G.createPhantomArmor = function (scale) {
    const r = G.createZoroP1({ name: 'Giáp ảo', tagColor: '#e8a0ff' });
    r.setNameVisible(false);
    for (const m of r.mats) { m.transparent = true; m.opacity = 0.55; m.depthWrite = false; if (m.emissive) { m.emissive.set('#8a2be2'); m.userData.baseEmissive = m.emissive.clone(); } m.color.lerp(new THREE.Color('#d9a8ff'), 0.6); }
    r.baseScale *= scale || 1.6; r.model.scale.setScalar(r.baseScale);
    return r;
  };
})();
