// Browser play-test bot (dev only, open the game with ?dev=1, then eval this file).
// It steps the REAL game loop (GameApp.update) with a fixed dt and drives it with real keyboard
// events, so movement, physics, digging, placing, talking, combat and quests run through game code.
(function () {
  const g = window.LAFM; if (!g) throw new Error('open with ?dev=1');
  const DT = 1 / 60;
  const kd = code => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  const ku = code => window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
  const P = () => g.player;
  const log = []; const say = m => { log.push(m); console.log('[bot]', m); };
  function step(n) { for (let i = 0; i < (n || 1); i++) { g.time += DT; g.update(DT); g.input.endFrame(); } }
  const secs = s => step(Math.round(s / DT));
  const yieldT = () => new Promise(r => setTimeout(r, 0));
  function tap(code) { kd(code); step(2); ku(code); step(1); }
  function lookAt(x, y, z) { const e = P().eye(), dx = x - e.x, dy = y - e.y, dz = z - e.z, h = Math.hypot(dx, dz); P().yaw = Math.atan2(-dx, -dz); P().pitch = Math.atan2(dy, h); }
  function busy() { return g.dialogue.active || g.cutscene.active; }
  function finishDialogue(max) { let i = 0; while (busy() && i++ < (max || 400)) { tap('Space'); secs(0.15); } return !busy(); }
  function skipCutscene() { if (g.cutscene.active) { tap('Enter'); step(5); } finishDialogue(); }
  function walkTo(x, z, o) {
    o = o || {}; const tol = o.tol || 0.6; let stuck = 0, lastD = 1e9;
    if (o.sprint) kd('ShiftLeft'); kd('KeyW');
    for (let f = 0; f < (o.maxFrames || 60 * 60); f++) {
      const p = P().pos, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < tol) break;
      P().yaw = Math.atan2(-dx, -dz); P().pitch = -0.1;
      if (busy()) { ku('KeyW'); finishDialogue(); kd('KeyW'); }
      if (f % 10 === 0) { if (Math.abs(lastD - d) < 0.05) { stuck++; if (stuck > 1 && P().onGround) { tap('Space'); stuck = 0; } } else stuck = 0; lastD = d; }
      step(1);
    }
    ku('KeyW'); ku('ShiftLeft'); step(10);
    const p = P().pos; return Math.hypot(x - p.x, z - p.z) < tol + 0.4;
  }
  function talk(id) {
    const n = g.npcs.get(id); if (!n) throw new Error('no npc ' + id);
    walkTo(n.pos.x, n.pos.z, { tol: 2.0 }); step(5);
    tap('KeyE'); step(2);
    if (!g.dialogue.active) throw new Error('talk to ' + id + ' did not open dialogue (dist ' + P().pos.distanceTo(n.pos).toFixed(2) + ')');
    finishDialogue();
  }
  // dev-only: aim from the eye for precise block targeting (players always use third person)
  function fp(on) { P().firstPerson = !!on; step(1); }
  function dig(x, y, z, maxS) {
    fp(true); lookAt(x + 0.5, y + 0.5, z + 0.5); step(2);
    kd('KeyE'); let f = 0;
    while (g.world.get(x, y, z) !== 0 && f++ < (maxS || 5) * 60) { lookAt(x + 0.5, y + 0.5, z + 0.5); step(1); if (busy()) break; }
    ku('KeyE'); step(3);
    return g.world.get(x, y, z) === 0;
  }
  function useAt(x, y, z) { fp(true); lookAt(x + 0.5, y + 0.5, z + 0.5); step(3); tap('KeyQ'); step(14); }
  function selectItem(id) {
    let i = g.inventory.slots.findIndex(s => s && s.id === id); if (i < 0) return false;
    if (i > 8) { g.inventory.swap(i, 8); i = 8; }
    tap('Digit' + (i + 1)); return g.inventory.held() && g.inventory.held().id === id;
  }
  function state() { const s = g.state; return { ch: s.currentChapter, q: s.activeQuest, done: s.completedQuests.length, pos: [P().pos.x.toFixed(1), P().pos.y.toFixed(1), P().pos.z.toFixed(1)].join(','), modal: g.ui.modal, dlg: g.dialogue.active, cs: g.cutscene.active }; }
  function clickChapterContinue() { if (g.ui.modal === 'chapterDone') { G.$('btnCcNext').click(); step(5); } }
  // run/jump toward a platform; jumps at ledges like a player would
  function hop(x, z, o) {
    o = o || {}; const W = g.world, Pl = P(); let respawned = false; const startFalls = g.parkour.falls;
    if (o.sprint) kd('ShiftLeft'); kd('KeyW');
    for (let f = 0; f < 60 * 12; f++) {
      const p = Pl.pos, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (g.parkour.falls > startFalls) { respawned = true; break; }
      if (d < (o.tol || 0.35) && Pl.onGround) break;
      Pl.yaw = Math.atan2(-dx, -dz);
      const ax = p.x + dx / d * 0.42, az = p.z + dz / d * 0.42;
      if (Pl.onGround && d > 0.9 && !W.isSolid(ax, p.y - 0.5, az)) tap('Space');
      else if (Pl.onGround && W.isSolid(ax, p.y + 0.5, az)) tap('Space');
      step(1);
    }
    ku('KeyW'); ku('ShiftLeft'); step(8);
    return { to: [x, z], at: [Pl.pos.x.toFixed(2), Pl.pos.y.toFixed(2), Pl.pos.z.toFixed(2)], respawned, cps: g.state.parkourCheckpoints.slice() };
  }
  window.BOT = { hop, g, step, secs, tap, kd, ku, walkTo, talk, dig, useAt, lookAt, finishDialogue, skipCutscene, selectItem, fp, state, yieldT, clickChapterContinue, log, say };
  say('bot ready');
})();
