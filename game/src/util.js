// util.js — shared helpers (namespace G)
'use strict';
var G = window.G || (window.G = {});

G.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
G.lerp = (a, b, t) => a + (b - a) * t;
G.smooth = t => t * t * (3 - 2 * t);
G.dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
G.angleDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// Deterministic PRNG (mulberry32)
G.rng = function (seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Integer hash -> [0,1)
G.hash2 = function (x, z, seed) {
  let h = (x * 374761393 + z * 668265263 + (seed || 0) * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

// Smooth value noise 2D
G.noise2 = function (x, z, seed) {
  const x0 = Math.floor(x), z0 = Math.floor(z);
  const fx = G.smooth(x - x0), fz = G.smooth(z - z0);
  const a = G.hash2(x0, z0, seed), b = G.hash2(x0 + 1, z0, seed);
  const c = G.hash2(x0, z0 + 1, seed), d = G.hash2(x0 + 1, z0 + 1, seed);
  return G.lerp(G.lerp(a, b, fx), G.lerp(c, d, fx), fz);
};
G.fbm2 = function (x, z, seed, oct) {
  let v = 0, amp = 0.5, f = 1, tot = 0;
  for (let i = 0; i < (oct || 3); i++) { v += G.noise2(x * f, z * f, seed + i * 17) * amp; tot += amp; amp *= 0.5; f *= 2; }
  return v / tot;
};

G.el = function (tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};
G.$ = id => document.getElementById(id);
G.esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Simple event bus
G.Events = class {
  constructor() { this.map = {}; }
  on(name, fn) { (this.map[name] || (this.map[name] = [])).push(fn); return fn; }
  off(name, fn) { const a = this.map[name]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  emit(name, data) { const a = this.map[name]; if (a) for (const fn of a.slice()) { try { fn(data); } catch (e) { console.error('[event ' + name + ']', e); } } }
};
