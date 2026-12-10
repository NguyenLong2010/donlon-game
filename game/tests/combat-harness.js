// Targeted combat test harness (dev only): eval after tests/bot.js inside a sandbox session.
// T.arena() opens an empty test encounter around the player, T.spawn() places a soldier in front
// (AI frozen unless {ai:true}), T.log collects every damage / parry / evade event.
(function () {
  const g = window.LAFM, B = window.BOT, C = G.Combat, P = g.player, I = g.input, W = g.weapons;
  const T = window.T = { log: [] };
  const isP = c => !!c && (c.isPlayer || c === W.playerC || c === W.playerOwner || c === g.player);
  T.arena = () => {
    for (const m of [...C.managers]) m.end && m.end(true);
    const m = new G.CombatManager(g, 'test');
    m.arena = { type: 'circle', x: P.pos.x, z: P.pos.z, r: 30, y: P.pos.y }; m.entities = []; m.fx = []; m.tick = () => { };
    m.activate(); T.m = m; return m;
  };
  T.spawn = o => {
    o = o || {}; const yaw = P.yaw, dd = o.d || 2.2;
    const x = P.pos.x - Math.sin(yaw) * dd, z = P.pos.z - Math.cos(yaw) * dd, y = g.world.groundY(x, z, P.pos.y + 6);
    const Cls = o.cls || G.ZoroPhase1Controller;
    const e = T.m.add(new Cls(T.m, { x, y, z }, Object.assign({ id: 't' + (Math.random() * 1e4 | 0), name: 'Target', soldier: true, hp: o.hp || 400 }, o.opts || {})));
    if (!o.ai) { e.decide = () => { }; e.act = () => { e.moveSpeed = 0; }; e.face && e.face(P); }
    return e;
  };
  T.give = id => {
    const inv = g.inventory; let i = inv.slots.findIndex(s => s && s.id === id); if (i < 0) return false;
    if (i > 8) { inv.swap(i, 8); i = 8; }
    B.tap('Digit' + (i + 1)); return !!(W.held() && W.held().id === id);
  };
  T.face = e => { const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z; P.yaw = Math.atan2(-dx, -dz); P.pitch = -0.1; };
  if (!C.__harness) {
    C.__harness = true;
    C.events.on('damage', r => T.log.push({ src: isP(r.hit.source) ? 'P' : (r.hit.source && r.hit.source.id) || '?', tgt: isP(r.target) ? 'P' : r.target.id, kind: r.hit.kind, type: r.hit.type, dmg: +(r.dmg || 0).toFixed(1), blocked: !!r.blocked, broke: !!r.broke, stag: !!r.staggered }));
    C.events.on('parry', e => T.log.push({ parry: 1 }));
    C.events.on('evade', () => T.log.push({ evade: 1 }));
  }
  T.hitsBy = who => T.log.filter(x => x.src === who);
  B.say('combat harness ready');
})();
