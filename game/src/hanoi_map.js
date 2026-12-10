// hanoi_map.js — WEB-02 part C (Claude, 26/11/2026). Real-model dressing for the Part 4 Hanoi summit hall (world 'hanoi').
// The voxel building of G.generateHanoi (part4environment.js) stays the gameplay/collision/light layer and stays visible;
// this adds on top: marble floor + red carpet (ambientCG CC0 textures), chandeliers and pendant lamps, delegate desks + leather
// chairs facing the map screen, microphone, Vietnamese flags (canvas), potted plants, parked cars (models: maps/p4/hanoi,
// credits in maps/p4/hanoi/CREDITS.json). Story spots kept clear (part4.js): aisle x60-69 from the lobby to the screen,
// president/officer at (62|67, 78.5), cameras at (58, 70) / (68, 74), north gate z26-41, east annex (lab scene x85-95 z88-103).
// ?nomap turns it off (with the rest of the model maps).
'use strict';
(function () {
  const DIR = 'maps/p4/hanoi/';
  const texCache = new Map();
  function pbr(id, rx, ry, extra) {
    const L = new THREE.TextureLoader(), load = (s, srgb) => {
      const k = id + s; if (texCache.has(k)) return texCache.get(k);
      const t = L.load(DIR + 'tex/' + id + '/' + id + '_1K-JPG_' + s + '.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace; texCache.set(k, t); return t;
    };
    return new THREE.MeshStandardMaterial(Object.assign({ map: load('Color', true), normalMap: load('NormalGL'), roughnessMap: load('Roughness'), metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }, extra || {}));
  }
  function vnFlagTexture() {
    const cv = document.createElement('canvas'); cv.width = 384; cv.height = 256; const c = cv.getContext('2d');
    c.fillStyle = '#da251d'; c.fillRect(0, 0, 384, 256);
    const cx = 192, cy = 128, R = 76, r = R * 0.382; c.fillStyle = '#ffff00'; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R; c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    c.closePath(); c.fill();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  const H = {
    flags: [], t: 0,
    async build(game, W) {
      if (!G.EnvMap || !G.EnvMap.enabled || !W || W.hanoiMap) return; W.hanoiMap = true;
      const F = G.P4_HANOI.floor, Y = F + 1;               // walking surface y18
      const holder = G.EnvMap.attach(W, { hideVoxels: false }), g = new THREE.Group(); g.name = 'hanoi dressing'; holder.add(g);
      // ---- floors: marble through lobby + chamber, red carpet down the aisle to the map screen
      const plane = (w, d, x, z, y, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m; };
      plane(71, 41, 64.5, 64.5, Y + 0.012, pbr('Marble012', 71 / 3, 41 / 3, { roughness: 0.6 }));
      plane(4.2, 40, 64.5, 63, Y + 0.022, pbr('Carpet013', 1.4, 13));
      plane(16, 4, 64.5, 46, Y + 0.022, pbr('Carpet013', 5, 1.3));                                    // lobby crossing runner
      plane(78, 5, 64, 38.5, Y + 0.012, pbr('Granite002A', 78 / 4, 5 / 4));                            // granite apron in front of the facade
      // ---- walls (inner faces of the shell x25-103 / z42-86): dark wood wainscot 1.3 m + pale plaster above; the glazed front
      //      wall (z42) is left as it is. Ceiling height F+12.
      const wall = (w, x, z, rotY, y0, h, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y0 + h / 2, z); m.rotation.y = rotY; g.add(m); };
      const wood = (w) => pbr('Wood051', w / 2, 0.65, { roughness: 0.55 }), plaster = (w) => pbr('PaintedPlaster017', w / 3, 10.7 / 3, { color: 0xf1ead8 });
      for (const [w, x, z, r] of [[44, 26.01, 64, Math.PI / 2], [44, 102.99, 64, -Math.PI / 2], [77, 64.5, 85.99, Math.PI]]) {
        wall(w, x, z, r, Y, 1.3, wood(w)); wall(w, x, z, r, Y + 1.3, F + 12 - Y - 1.3, plaster(w));
      }
      // ---- flags: two inside beside the screen, two tall poles in the forecourt
      const flagTex = vnFlagTexture(), clothGeo = new THREE.PlaneGeometry(1.8, 1.2, 12, 6);
      const flag = (x, z, h, w) => {
        const p = new THREE.Group(); p.position.set(x, 0, z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045 * w, 0.06 * w, h, 10), new THREE.MeshStandardMaterial({ color: 0xd9d4c8, metalness: 0.6, roughness: 0.35 })); pole.position.y = Y + h / 2; p.add(pole);
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.11 * w, 12, 8), new THREE.MeshStandardMaterial({ color: 0xe2b23a, metalness: 0.8, roughness: 0.3 })); top.position.y = Y + h + 0.06; p.add(top);
        const cloth = new THREE.Mesh(clothGeo.clone(), new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 }));
        cloth.scale.setScalar(w); cloth.position.set(0.9 * w, Y + h - 0.65 * w, 0); p.add(cloth); g.add(p);
        this.flags.push({ cloth, base: cloth.geometry.attributes.position.array.slice(), w });
      };
      flag(57.5, 81.5, 3.4, 0.9); flag(71.5, 81.5, 3.4, 0.9);
      flag(50, 31, 9, 1.6); flag(79, 31, 9, 1.6);
      // ---- models
      const M = [], add = (f, x, y, z, o) => M.push(Object.assign({ file: DIR + f + '.glb', x, y, z }, o || {}));
      for (const x of [44, 64.5, 85]) add('chandelier_01', x, F + 13 - 2.95, 49.5, { fitH: 2.8, collide: false });          // lobby
      for (const [x, z] of [[44, 66], [85, 66], [44, 76], [85, 76], [64.5, 70.5]]) add('chandelier_01', x, F + 13 - 2.95, z, { fitH: 2.8, collide: false });
      for (const x of [36, 52, 77, 93]) for (const z of [61, 71]) add('ceiling_lamp', x, F + 13 - 1.65, z, { fitH: 1.6, collide: false });
      // delegate desks in three rows each side of the aisle, chairs behind them, everyone facing the screen (+z)
      for (const z of [61.5, 66.5, 71.5]) for (const x of [38, 44, 50, 56, 73, 79, 85, 91]) {
        add('office_desk', x, Y, z, { fitH: 0.78, yaw: Math.PI });
        add('arm_chair', x, Y, z - 1.05, { fitH: 0.95, yaw: Math.PI });   // seat faces +z (the desk / screen)
      }
      // head table in front of the screen (behind where the president stands), microphone on a stand by the president
      for (const x of [58.5, 70.5]) add('office_desk', x, Y, 80.6, { fitH: 0.78 });
      add('mic', 63.3, Y, 79.6, { fitH: 1.55, collide: false });
      // plants: lobby corners, screen wall, entrance
      for (const [x, z] of [[31, 45.5], [97.5, 45.5], [31, 54], [97.5, 54], [54.5, 82], [74.5, 82], [59, 44.8], [70, 44.8], [31, 82], [97.5, 82]]) add('houseplant_lp', x, Y, z, { fitH: 1.3, collide: false });
      // projection screens on the side walls of the chamber (briefing material), facing the room
      add('projector_screen', 31.6, Y, 70, { fitH: 2.6, yaw: Math.PI / 2 }); add('projector_screen', 97.4, Y, 70, { fitH: 2.6, yaw: -Math.PI / 2 });
      // official cars parked on the access road side, away from the spawn (64, 116)
      [['car_sedan', 22], ['car_suv', 30], ['car_2', 38], ['car_sedan', 92], ['car_suv', 100]].forEach(([f, x], i) => add(f, x, Y, 120.2, { fitH: f === 'car_suv' ? 1.6 : 1.3, yaw: Math.PI / 2 + (i % 2) * Math.PI }));
      this.ready = G.EnvMap.addModels(W, M, { name: 'hanoi', hideVoxels: false });
      return this.ready;
    },
    update(dt) {   // gentle wave of the flag cloth
      this.t += dt;
      for (const f of this.flags) {
        const a = f.cloth.geometry.attributes.position, b = f.base;
        for (let i = 0; i < a.count; i++) { const x = b[i * 3] + 0.9; a.array[i * 3 + 2] = Math.sin(x * 3.2 - this.t * 3.4) * 0.07 * x; }
        a.needsUpdate = true;
      }
    }
  };
  G.HanoiMap = H;
})();
