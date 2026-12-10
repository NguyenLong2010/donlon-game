// Part 2 boss-fight play-test (dev only): eval after tests/bot.js while the Part 2 boss fight is active.
// Plays like a careful human: walks to the nearest enemy, attacks, raises the shield (C) when a boss winds up,
// backs off from stomp telegraphs, jumps over the ĐẠI ĐỊA CHẤN slam and casts Song Hỏa (R) when unlocked.
// FIGHT2(maxSeconds) runs until the stage ends (cutscene / pause / loss) and returns a report.
(function () {
  const B = window.BOT, g = B.g;
  window.SND = window.SND || {};
  if (!g.audio._counted) { const op = g.audio.play.bind(g.audio); g.audio.play = (n, a) => { SND[n] = (SND[n] || 0) + 1; return op(n, a); }; g.audio._counted = true; }
  window.FIGHT2 = function (maxS) {
    const P = g.player, f = g.bossfight, I = g.input, log = [], cnt = { clones: 0, soldiers: 0 };
    let minHp = 999, frames = 0, jumps = 0, blocks = 0;
    for (const k in SND) delete SND[k];
    for (let i = 0; i < maxS * 60; i++) {
      frames++;
      if (g.cutscene.active || g.dialogue.active) { log.push('cutscene@' + (i / 60).toFixed(1)); break; }
      if (g.ui.modal === 'loseBox') { log.push('LOST@' + (i / 60).toFixed(1)); break; }
      if (!f.active || f.paused) { log.push('end@' + (i / 60).toFixed(1)); break; }
      const en = f.entities.filter(e => e.alive && e.team !== 'hero');
      cnt.clones = Math.max(cnt.clones, en.filter(e => e.kind === 'clone').length);
      cnt.soldiers = Math.max(cnt.soldiers, en.filter(e => e.kind === 'soldier').length);
      const t = en.filter(e => !e.yielded && !e.passive && !e.vanished).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos))[0];
      if (!t) { B.step(1); continue; }
      const dx = t.pos.x - P.pos.x, dz = t.pos.z - P.pos.z, d = Math.hypot(dx, dz);
      P.yaw = Math.atan2(-dx, -dz); P.pitch = -0.15;
      // incoming enemy projectile (magic orb) heading at us → shield up
      const orb = g.projectiles.list.some(p => p.team === 'enemy' && p.pos.distanceTo(P.pos) < 6 && p.vel.clone().normalize().dot(P.pos.clone().sub(p.pos).normalize()) > 0.6);
      const block = orb || ['punch', 'combo', 'windup', 'counter'].includes(t.st), back = t.st === 'stomp' && d < 9;
      if (t.st === 'quake' && t.quakeT > 1.45 && t.quakeT < 1.6 && P.onGround) { B.tap('Space'); jumps++; }
      if (block && !I.keys.has('KeyC')) { B.kd('KeyC'); blocks++; } else if (!block && I.keys.has('KeyC')) B.ku('KeyC');
      if (back) { B.ku('KeyW'); if (!I.keys.has('KeyS')) B.kd('KeyS'); }
      else { if (I.keys.has('KeyS')) B.ku('KeyS'); if (d > 2.2 + (t.radius || 0.5)) { if (!I.keys.has('KeyW')) B.kd('KeyW'); } else if (I.keys.has('KeyW')) B.ku('KeyW'); }
      if (!block && i % 9 === 0) { I.mouse[0] = true; I.clicked[0] = true; } else I.mouse[0] = false;
      if (g.state.songHoaUnlocked && i % 30 === 0 && g.weapons.songCd <= 0) B.tap('KeyR');
      B.step(1); minHp = Math.min(minHp, P.hp);
    }
    for (const k of ['KeyW', 'KeyS', 'KeyC']) B.ku(k); I.mouse[0] = false;
    return { log, cnt, jumps, blocks, stage: f.stage, minHp: Math.round(minHp), hp: Math.round(P.hp), secs: (frames / 60).toFixed(1), ents: f.entities.map(e => e.name + ' hp' + Math.ceil(e.hp)), snd: Object.assign({}, SND) };
  };
  B.say('fight bot ready');
})();
