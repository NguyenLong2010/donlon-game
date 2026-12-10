// Skull Island exploration test (dev only): eval after tests/bot.js while the island is loaded.
// Walks the real player (keyboard + physics) from the harbour up the stairs, through the village,
// along the trail to the skull cave, through the tunnels into the boss hall, then to the lookout.
(function () {
  const B = window.BOT, g = B.g, P = g.player, I = G.ISLAND, out = [];
  const go = (x, z, label) => {
    const ok = B.walkTo(x, z, { tol: 1.1, maxFrames: 60 * 45 });
    out.push(`${ok ? 'OK  ' : 'FAIL'} ${label} @ ${P.pos.x.toFixed(1)},${P.pos.y.toFixed(1)},${P.pos.z.toFixed(1)} [${G.$('areaName').textContent}]`);
    return ok;
  };
  B.step(10);
  const S = I.harbourStairs, V = I.V, E = I.entrance;
  go(S.x + 0.5, S.z0 + 2, 'pier end');
  go(S.x + 0.5, S.zEnd, 'harbour stairs top');
  go(V.x - 2, V.z + 14, 'village path');
  go(V.x, V.z + 7, 'plaza');
  go(V.x - 9, V.z - 12, 'beside chief house');
  go(V.x - 8, V.z - 22, 'north path');
  go(V.x, V.z - 26, 'trail start');
  for (const [x, z] of [[86, 118], [92, 114], [102, 117], [116, 122], [125, 122]]) go(x, z, 'trail ' + x + ',' + z);
  go(E.x, E.z + 4, 'cave plaza');
  go(E.x, E.z - 3, 'skull mouth');
  for (const [x, , z] of I.cavePath) go(x, z, 'cave ' + Math.round(x) + ',' + Math.round(z));
  go(I.hall.x, I.hall.z, 'BOSS HALL centre');
  // and back out again (must be possible without getting stuck), then up to the lookout
  for (const [x, , z] of I.cavePath.slice().reverse()) go(x, z, 'out ' + Math.round(x) + ',' + Math.round(z));
  go(E.x, E.z + 2, 'mouth (out)'); go(E.x, E.z + 8, 'plaza (out)'); go(125, 122, 'trail end (out)');
  for (const [x, z] of [[114, 112], [110, 100], [116, 94], [112, 86], [115.5, 78.5]]) go(x, z, 'lookout trail ' + x + ',' + z);
  go(I.lookout.x, I.lookout.z, 'LOOKOUT');
  window.ISLAND_WALK = out;
  return out;
})();
