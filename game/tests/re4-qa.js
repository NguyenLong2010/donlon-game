// re4-qa.js — browser QA helpers for the Part 3 island (Đảo Bí Ẩn). Load in a ?dev=1 tab:
//   await (await fetch('tests/re4-qa.js', {cache:'reload'})).text().then(eval)
//   await RE4QA.open()                      start the Part 3 explore mode
//   RE4QA.shot([cx,cy,cz],[lx,ly,lz],[px,py,pz]?)   fixed cinematic camera (player optionally moved there for lighting)
//   RE4QA.walk(points)                      bot-walks the player along waypoints with real physics, reports stuck spots
//   RE4QA.perf(frames)                      render timing at the current view
(function () {
  const g = () => window.LAFM;
  const QA = window.RE4QA = {
    async open() {
      const G0 = g(); if (G0.mode !== 'island3') await G0.startIsland3();
      document.getElementById('hud').style.visibility = 'hidden';
      return { mode: G0.mode, world: G0.worldId };
    },
    shot(pos, look, ppos) {
      const G0 = g();
      if (ppos) G0.player.teleport({ x: ppos[0], y: ppos[1], z: ppos[2] });
      if (G0.cutscene.active) G0.cutscene.end();
      G0.cutscene.play([{ cam: { pos, look }, wait: 999 }]);
      for (let i = 0; i < 30; i++) G0.update(0.033);
      for (let i = 0; i < 40; i++) G0.world.updateDirty(G0.player.pos.x, G0.player.pos.z, 20);
      G0.updateEnv(1, { x: pos[0], y: pos[1], z: pos[2] }, 0);
      G0.renderer.render(G0.scene, G0.camera);
      return 'ok';
    },
    end() { const G0 = g(); if (G0.cutscene.active) G0.cutscene.end(); document.getElementById('hud').style.visibility = ''; },
    // walk along waypoints [[x,z],...] using the real player controller (forward key + yaw steering)
    walk(points, opts) {
      opts = opts || {};
      const G0 = g(), P = G0.player; QA.end();
      const st = points[0]; P.teleport({ x: st[0] + 0.5, y: st[2] != null ? st[2] : G0.world.groundY(st[0], st[1], 70), z: st[1] + 0.5 });
      const log = []; let k = 1, stuckT = 0, last = P.pos.clone(), t = 0, jumps = 0;
      while (k < points.length && t < (opts.maxT || 600)) {
        const [tx, tz] = points[k], dx = tx + 0.5 - P.pos.x, dz = tz + 0.5 - P.pos.z, d = Math.hypot(dx, dz);
        if (d < (opts.r || 0.55)) { k++; continue; }
        P.yaw = Math.atan2(dx, dz) + Math.PI; P.bodyYaw = Math.atan2(dx, dz);
        const jump = opts.jump !== false && stuckT > 0.6 && Math.floor(stuckT * 10) % 6 === 0;
        if (jump) { jumps++; log.push(`jump at ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)}`); }
        const fake = { dx: 0, dy: 0, wheel: 0, locked: false, down: c => c === 'KeyW', hit: c => c === 'Space' && jump };
        P.update(1 / 30, fake, true);
        t += 1 / 30;
        if (P.pos.distanceTo(last) < 0.02) stuckT += 1 / 30; else stuckT = 0;
        last.copy(P.pos);
        if (stuckT > 3) { log.push(`STUCK near ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)} → wp ${k} (${tx},${tz})`); k++; stuckT = 0; }
        if (P.pos.y < 2) { log.push('FELL at ' + P.pos.toArray().map(v => v.toFixed(1))); break; }
      }
      for (let i = 0; i < 30; i++) G0.world.updateDirty(P.pos.x, P.pos.z, 20);
      return { reached: k >= points.length, t: +t.toFixed(1), jumps, end: P.pos.toArray().map(v => +v.toFixed(1)), area: G.re4AreaAt(P.pos, G0.world), log };
    },
    // every walking route of the island (real player physics, no jumping expected)
    routes() {
      const W = g().world, A = G.RE4.anchors, gy = (x, z) => W.groundY(x, z, 46);
      const ring = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
      const climb = (cx, cz, n, entry, exit) => { const p = [[entry[0], entry[1], W.groundY(entry[0], entry[1], 34)]]; for (let i = 0; i < n; i++) p.push([cx + ring[i % 8][0], cz + ring[i % 8][1]]); p.push(exit); return p; };
      const R = {
        'A→C cảng → rừng → làng': [[74, 172, 23], [88, 168], [88, 153], [93, 152], [91, 145], [85, 137], [75, 130], [66, 125], [66, 106], [66, 103]],
        'C→D làng → nhà tranh': [[60, 96, 28], [56, 88], [56, 68], [50, 62], [45, 57], [50, 52], [44, 48], [36, 46], [36, 42], [37, 40]],
        'C→E làng → cổng nhà máy': [[73, 98, 28], [100, 97], [106, 97], [116, 96], [124, 94], [131, 94], [146, 94], [153, 94], [153, 88]],
        'E nhà máy → căn cứ → đấu trường': [[168, 63, 31], [168, 64], [168, 70], [168, 72], [150, 72], [137, 72], [137, 70], [137, 63], [137, 61], [160, 61], [173, 61], [173, 70], [173, 83], [173, 85], [173, 86], [166, 86], [160, 86], [160, 92], [148, 103]],
        'tháp canh nam': climb(60, 125, 9, [57, 124], [58, 124]),
        'tháp canh đông': climb(106, 93, 9, [103, 92], [104, 92]),
        'chòi quan sát': climb(79, 156, 13, [76, 155], [81, 157]),
        'tháp chuông nhà thờ': [[66, 88, 28], [66, 85], [66, 84], [67, 84], [68, 84], [68, 82], [68, 80]].concat(A.belfry.steps).concat([[67, 83]]),
        'tàu: cầu tàu → boong → khoang': [[86, 186, 23], [86, 192], [90, 192], [93, 192], [96, 192], [99, 192], [100, 192], [100, 195], [100, 197], [98, 197], [96, 194]],
        'khu giam giữ + lối tuần tra': [[84, 110, 28], [84, 117], [89, 117], [95, 120], [96, 123], [99, 123], [100, 123], [104, 123], [105, 123], [105, 120], [105, 114]],
        'trạm kiểm lâm': [[91, 145, gy(91, 145)], [94, 141], [96, 140], [99, 140], [101, 139]],
        'trạm → trại kiểm lâm': [[93, 142, gy(93, 142)], [95, 146], [101, 148], [106, 148], [110, 148]],
        'nhà gỗ bỏ hoang 1': [[85, 137, gy(85, 137)], [74, 145], [67, 153], [64, 153], [61, 153]],
        'nhà gỗ bỏ hoang 2 (qua cầu gỗ)': [[93, 154, gy(93, 154)], [104, 154], [116, 152], [124, 150], [128, 148], [130, 148], [133, 148]],
        'nhà dân 4 lên tầng 2': [[76, 105, 28], [79, 105], [82, 104], [85, 102], [86, 102], [86, 103], [86, 104], [86, 105], [86, 106], [84, 106]]
      };
      const out = {};
      for (const k in R) { const r = QA.walk(R[k], { maxT: 120 }); out[k] = (r.reached && !r.jumps ? 'OK  ' : 'FAIL') + ` y=${r.end[1]} t=${r.t}s jumps=${r.jumps} [${r.area}]` + (r.log.length ? ' ' + r.log.slice(0, 2).join('; ') : ''); }
      return out;
    },
    // walk into every building through each open door: from 3 cells outside to 2 cells inside
    doors() {
      const res = [];
      for (const d of G.RE4.doors) {
        const [dx, dz] = d.door, [ox, oz] = d.dir, W = g().world;
        const out = [dx + ox * 3, dz + oz * 3], inn = [dx - ox, dz - oz];
        const r = QA.walk([[out[0], out[1], W.groundY(out[0], out[1], d.y + 4)], [dx + ox, dz + oz], [dx, dz], inn], { maxT: 20 });
        const inside = Math.floor(g().player.pos.x) === inn[0] && Math.floor(g().player.pos.z) === inn[1];
        res.push((r.reached && inside && !r.jumps ? 'OK  ' : 'FAIL') + ' ' + d.name + ` door ${dx},${dz} jumps=${r.jumps}` + (r.log.length ? ' ' + r.log[0] : ''));
      }
      return res;
    },
    perf(frames) {
      const G0 = g(); frames = frames || 60; const ts = [];
      for (let i = 0; i < frames; i++) { const t0 = performance.now(); G0.update(1 / 60); G0.renderer.render(G0.scene, G0.camera); G0.renderer.getContext().finish(); ts.push(performance.now() - t0); }
      ts.sort((a, b) => a - b);
      const info = G0.renderer.info;
      return { avg: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(2), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(2), calls: info.render.calls, tris: info.render.triangles, geoms: info.memory.geometries, textures: info.memory.textures };
    }
  };
  return 'RE4QA ready';
})();
