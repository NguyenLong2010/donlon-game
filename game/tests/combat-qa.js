// Combat QA bot (dev only): eval after tests/bot.js. Plays the real game loop with real input:
// walks to the soft target, light combos with correct timing, heavy attacks, guards against wind-ups,
// directional dodges against telegraphs, Song Hỏa when ready. Collects combat events + frame cost.
(function () {
  const B = window.BOT, g = B.g, C = G.Combat, I = g.input;
  const S = window.CQA = { log: [] };
  const stats = S.stats = { dmg: {}, hits: 0, blocked: 0, parried: 0, broke: 0, evaded: 0, staggers: 0, kills: 0, abilities: {}, combos: [0, 0, 0], heavy: 0, run: 0, air: 0, maxEnemies: 0, frames: 0, ms: 0, worstMs: 0, playerDmgTaken: 0 };
  const who = c => !c ? 'env' : c.isPlayer || c === g.weapons.playerOwner ? 'player' : c.team === 'hero' ? 'ally:' + c.id : 'enemy:' + (c.kind || c.id);
  if (!S.wired) {
    S.wired = true;
    C.events.on('damage', r => { const k = who(r.hit.source); stats.dmg[k] = (stats.dmg[k] || 0) + r.dmg; stats.hits++; if (r.blocked) stats.blocked++; if (r.broke) stats.broke++; if (r.staggered) stats.staggers++; if (r.target.isPlayer) stats.playerDmgTaken += r.dmg; if (r.target.hp <= 0) stats.kills++; });
    C.events.on('parry', () => stats.parried++);
    C.events.on('evade', () => stats.evaded++);
    C.events.on('ability', e => { const k = (e.owner.isPlayer ? 'player' : e.owner.id) + ':' + e.id; stats.abilities[k] = (stats.abilities[k] || 0) + 1; });
  }
  const press = code => B.kd(code), release = code => B.ku(code);
  S.fight = function (maxS, o) {
    o = o || {};
    const P = g.player, W = g.weapons; let lastAct = null;
    for (let f = 0; f < maxS * 60; f++) {
      const m = [...C.managers].find(x => x.active); if (!m) { S.log.push('fight ended @' + (f / 60).toFixed(1)); break; }
      if (g.ui.modal === 'loseBox') { S.log.push('LOST @' + (f / 60).toFixed(1)); break; }
      if (g.cutscene.active || g.dialogue.active) { B.finishDialogue(); B.step(1); continue; }
      const en = m.enemies().filter(e => e.alive && !e.passive); stats.maxEnemies = Math.max(stats.maxEnemies, en.length);
      const t = en.sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0];
      if (!t) { B.step(1); continue; }
      const dx = t.pos.x - P.pos.x, dz = t.pos.z - P.pos.z, d = Math.hypot(dx, dz) - t.radius;
      P.yaw = Math.atan2(-dx, -dz); P.pitch = -0.12;
      const w = W.weapon(), reach = w.reach || 2.5;
      // defence: enemy wind-up aimed at me → guard (if shield) or dodge sideways; Luffy quake → jump; telegraphs → dodge
      const threat = en.find(e => e.target === W.playerC && ((e.action && e.action.phase === 'windup') || ['punch', 'windup', 'dashWind', 'chargeWind', 'stomp'].includes(e.st)) && e.pos.distanceTo(P.pos) < 6);
      const quake = en.find(e => e.st === 'quake' && e.quakeT > 1.45 && e.quakeT < 1.62);
      if (quake && P.onGround) B.tap('Space');
      const wantGuard = threat && W.hasShield() && o.guard !== false && !(threat.st === 'stomp');
      if (wantGuard) { if (!I.keys.has('KeyC')) press('KeyC'); } else if (I.keys.has('KeyC')) release('KeyC');
      if (threat && !wantGuard && P.dodgeCd <= 0 && P.stamina > 30 && Math.random() < 0.08) { press('KeyA'); B.tap('KeyF'); release('KeyA'); }
      // movement
      if (!wantGuard && d > reach * 0.8) { if (!I.keys.has('KeyW')) press('KeyW'); } else if (I.keys.has('KeyW')) release('KeyW');
      // attacks: click at the start or inside the combo window; sometimes heavy; Song Hỏa when ready
      if (!wantGuard && d < reach + 0.6) {
        const a = W.action;
        if (!a && f % 4 === 0) { I.clicked[0] = true; I.mouse[0] = true; if (o.heavy && Math.random() < 0.15) { I.clicked[2] = true; } }
        else if (a && a.inComboWindow && a.inComboWindow() && f % 3 === 0) { I.clicked[0] = true; I.mouse[0] = true; }
        else I.mouse[0] = false;
      } else I.mouse[0] = false;
      if (g.state.songHoaUnlocked && W.songCd <= 0 && f % 30 === 0) B.tap('KeyR');
      const t0 = performance.now(); B.step(1); const ms = performance.now() - t0;
      stats.frames++; stats.ms += ms; stats.worstMs = Math.max(stats.worstMs, ms);
      if (W.action && W.action !== lastAct) { const mvn = W.action.move; const set = C.MOVESETS[C.weaponClass(W.forced || W.held())]; if (set) { const i = set.light.indexOf(mvn); if (i >= 0) stats.combos[i]++; else if (mvn === set.heavy) stats.heavy++; else if (mvn === set.run) stats.run++; else if (mvn === set.air) stats.air++; } lastAct = W.action; }
    }
    for (const k of ['KeyW', 'KeyC', 'KeyA']) release(k); I.mouse[0] = false;
    return S.report();
  };
  S.report = () => JSON.parse(JSON.stringify(Object.assign({}, stats, { avgMs: +(stats.ms / Math.max(1, stats.frames)).toFixed(2), worstMs: +stats.worstMs.toFixed(1), log: S.log.slice(-6), hp: Math.round(g.player.hp) })));
  S.reset = () => { for (const k in stats) { if (typeof stats[k] === 'number') stats[k] = 0; } stats.dmg = {}; stats.abilities = {}; stats.combos = [0, 0, 0]; S.log.length = 0; };
  B.say('combat QA ready');
})();
