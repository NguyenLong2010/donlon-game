// police_c.js — Claude (part C), 26/11/2026. User: "cảnh sát cơ động đi tay không vòng vòng cổng trường và chợ, còn ở nhà quốc hội
// các anh cầm súng gác cổng". Part 4 maps:
//   world 'vietnam' (campus + town): mobile police (cảnh sát cơ động) on foot, UNARMED, patrol around the school gate and the market;
//   world 'hanoi' (summit hall): armed guards stand at the main gate and the hall door, facing out.
// Model: the second US-marine model already used for the rangers (USMarineB.glb, doctortex, CC BY 4.0, credited), uniform tinted dark
// green; guards get the Quaternius rifle of guns_c.js through G.ArmyC.arm. They are re-added whenever the story cleared the NPCs.
// ?oldpolice turns it off.
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('oldpolice')) return;
  const B = G.BossC, A = G.ArmyC; if (!B || !A || !A.RANGER_CFG || !G.BossRig) return;
  B.register('VN_Police', Object.assign({}, A.RANGER_CFG));
  const TINT = { police: { Topmat: 0x55704c, Bottommat: 0x4a6244, Hatmat: 0x3a4a30 }, guard: { Topmat: 0x3d5236, Bottommat: 0x34452e, Hatmat: 0x2a3624 } };
  const LINES = {
    police: ['Đang tuần tra khu vực, mọi người cứ yên tâm.', 'Đi đường nhớ chú ý xe cộ nhé.', 'Có gì bất thường thì báo ngay cho chúng tôi.', 'Khu này an toàn, các em cứ học bình thường.'],
    guard: ['Khu vực hội nghị. Xuất trình giấy tờ.', 'Đứng yên tại chỗ, không tự ý vào trong.', 'Đoàn đại biểu đang họp, giữ trật tự.']
  };
  function make(kind, name) {
    const r = new G.BossRig('VN_Police', B && A.RANGER_CFG, { name, height: 1.8, tagColor: kind === 'guard' ? '#d8c27a' : '#9fe0a8' });
    r.key = 'vnpolice'; r._npcC = true;
    r.setAnim = s => { r.state = s || 'idle'; r.act.idle = s === 'talk' ? 'Idle_Talking_Loop' : 'Idle_Loop'; };
    const T = TINT[kind];
    if (A.tint) A.tint(r.root, T);   // [B] in-place tint of the rig's own material copies (was a per-mesh clone)
    else r.root.traverse(m => { if (!m.isMesh) return; m.material = [].concat(m.material).map(x => { const t = T[x.name]; if (!t) return x; const c = x.clone(); c.color.multiply(new THREE.Color(t)); return c; }).reduce((a, x, i, all) => all.length > 1 ? all : x, null); });
    if (kind === 'guard') A.arm(r); else if (G.bossesH1 && G.bossesH1.fit) G.bossesH1.fit(r, 1.8, 0.08);
    return r;
  }
  const say = (g, id, kind) => () => g.dialogue.start([{ s: id, t: LINES[kind][Math.floor(Math.random() * LINES[kind].length)] }]);
  const SPOTS = {
    vietnam: [
      ['vnpol0', 'police', 'Cảnh sát cơ động', [80, 18, 108], { mode: 'wander', bounds: [77, 102, 91, 121], wanderR: 7, speed: 1.3 }],
      ['vnpol1', 'police', 'Cảnh sát cơ động', [86, 18, 116], { mode: 'wander', bounds: [77, 102, 91, 121], wanderR: 7, speed: 1.2 }],
      ['vnpol2', 'police', 'Cảnh sát cơ động', [84, 18, 104], { mode: 'wander', bounds: [77, 102, 91, 121], wanderR: 6, speed: 1.3 }],
      ['vnpol3', 'police', 'Cảnh sát cơ động', [74, 18, 156], { mode: 'wander', bounds: [72, 150, 90, 188], wanderR: 9, speed: 1.3 }],
      ['vnpol4', 'police', 'Cảnh sát cơ động', [88, 18, 176], { mode: 'wander', bounds: [72, 150, 90, 188], wanderR: 9, speed: 1.2 }]
    ],
    hanoi: [   // main gate (64, 17, 35) and the hall door (lobby 64, 18, 47), facing out (-z)
      ['hnguard0', 'guard', 'Cận vệ', [60.5, 18, 35.5], { mode: 'idle', yaw: Math.PI }],
      ['hnguard1', 'guard', 'Cận vệ', [67.5, 18, 35.5], { mode: 'idle', yaw: Math.PI }],
      ['hnguard2', 'guard', 'Cận vệ', [61.5, 18, 42.5], { mode: 'idle', yaw: Math.PI }],
      ['hnguard3', 'guard', 'Cận vệ', [66.5, 18, 42.5], { mode: 'idle', yaw: Math.PI }]
    ]
  };
  const NOCACHE = new URLSearchParams(location.search).has('nomodelcache');   // [B]
  function spawn(g, spot) {
    const [id, kind, name, p, opts] = spot;
    if (g.npcs.byId[id]) return;
    try {
      const r = make(kind, name);
      const y = g.world.groundY ? g.world.groundY(p[0], p[2], p[1] + 4) : p[1];
      g.npcs.add(id, r, { x: p[0], y: y != null ? y : p[1], z: p[2] }, Object.assign({ onTalk: say(g, id, kind) }, opts));
      if (opts.yaw != null && r.face) r.face(opts.yaw, true);
      if (G.SPEAKERS && !G.SPEAKERS[id]) G.SPEAKERS[id] = { name, color: kind === 'guard' ? '#4a5a2a' : '#3a6a40' };
    } catch (e) { console.warn('[police_c]', id, e); }
  }
  let spawning = false;
  function tick() {
    const g = G.game; if (!g || !g.npcs || !g.world || g.cutscene && g.cutscene.active) return;
    const list = SPOTS[g.worldId]; if (!list || !B.ready || !B.ready('VN_Police')) return;
    if (NOCACHE) { for (const s of list) spawn(g, s); return; }
    // [B] one policeman per animation frame, not five in one frame (each is a rig + a skeleton + a name tag)
    if (spawning) return;
    const todo = list.filter(s => !g.npcs.byId[s[0]]); if (!todo.length) return;
    spawning = true; const wid = g.worldId;
    const step = () => {
      const gg = G.game, s = todo.shift();
      if (!s || !gg || gg.worldId !== wid || !gg.npcs || (gg.cutscene && gg.cutscene.active)) { spawning = false; return; }
      spawn(gg, s);
      if (todo.length) requestAnimationFrame(step); else spawning = false;
    };
    step();
  }
  setInterval(tick, 1000);
  G.PoliceC = { SPOTS, make, tick };
})();
