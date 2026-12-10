// paths_d.js — D, 10/12/2026. User: "bạn up thành link github dc ko" (put the game on GitHub Pages).
// On GitHub Pages the game lives under a sub-path (https://<user>.github.io/<repo>/game/index.html), not at the site root. A few
// model URLs are written root-absolute ('/game/models/npc_farmer.glb' in npc_a.js, '/game/models/animal_cow.glb' in entities.js),
// which only works when the site root is DonLon_Web/outputs (serve.js). Without touching those files: when the page is NOT served
// from '/game/', a fetch of '/game/...' is sent relative to the page's own game folder instead. Served from '/game/' (serve.js,
// LAN, Tailscale) nothing changes. Loaded first, right after three.min.js. ?nopathfix = off.
(function () {
  'use strict';
  if (/[?&]nopathfix\b/.test(location.search) || typeof window.fetch !== 'function') return;
  const p = location.pathname, i = p.lastIndexOf('/game/');
  if (i <= 0) return;                                   // served at /game/ (or not inside a game folder): nothing to fix
  const base = p.slice(0, i);                            // e.g. '/donlon-game'
  const fix = u => (typeof u === 'string' && u.startsWith('/game/')) ? base + u : u;
  const F0 = window.fetch;
  window.fetch = function (input, init) {
    if (typeof input === 'string') input = fix(input);
    else if (input && typeof input.url === 'string' && input.url.startsWith(location.origin + '/game/')) input = new Request(location.origin + base + input.url.slice(location.origin.length), input);
    return F0.call(this, input, init);
  };
  window.DONLON_BASE = base;
})();
