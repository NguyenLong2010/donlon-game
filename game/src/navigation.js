// Shared voxel navigation. Body clearance, swept movement and height-aware A* use the same rules.
'use strict';
(function () {
  const EPS = 0.001;
  const solid = (w, x, y, z) => w.isSolid(x, y, z);
  // [C4] 09/12 (AUDIT_LAG C-11): A* search with the same results, less garbage: numeric node keys (were a template string per node and per
  // neighbour), one constant direction table (was 8 arrays per expansion). ?nonavopt = the old key. ?navlimit=<ms> (default OFF) stops a
  // search that runs longer than that and reports "unreachable" (a path found later than that is lost, so it is not on by default).
  const _qs = typeof location !== 'undefined' ? location.search : '';
  const NAVOPT = !/[?&]nonavopt\b/.test(_qs), NAV_LIMIT = +((/[?&]navlimit=(\d+)/.exec(_qs) || [])[1] || 0);
  const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const nodeKey = NAVOPT ? (p => { const x = Math.floor(p.x), z = Math.floor(p.z), y = p.y; return (x >= 0 && x < 4096 && z >= 0 && z < 4096 && y >= -512 && y < 512 && y === (y | 0)) ? (x * 4096 + z) * 1024 + (y + 512) : x + ',' + y + ',' + z; })
    : (p => `${Math.floor(p.x)},${p.y},${Math.floor(p.z)}`);
  G.bodyFree = function (w, x, y, z, r, h) {
    if (x - r < 0 || z - r < 0 || x + r >= w.WX || z + r >= w.WZ) return false;
    for (let iz = Math.floor(z - r); iz <= Math.floor(z + r - EPS); iz++) {
      for (let ix = Math.floor(x - r); ix <= Math.floor(x + r - EPS); ix++) {
        const dx = Math.max(ix - x, 0, x - ix - 1), dz = Math.max(iz - z, 0, z - iz - 1);
        if (dx * dx + dz * dz >= r * r) continue;
        for (let iy = Math.floor(y + EPS); iy <= Math.floor(y + h - EPS); iy++) if (solid(w, ix, iy, iz)) return false;
      }
    }
    return true;
  };
  G.arenaContains = function (a, x, z, margin) {
    if (!a) return true;
    const rx = (a.r || a.rx) - (margin || 0), rz = (a.r || a.rz) - (margin || 0);
    return rx > 0 && rz > 0 && ((x - a.x) / rx) ** 2 + ((z - a.z) / rz) ** 2 <= 1;
  };
  class Navigator {
    constructor(w) { this.world = w; this.budget = 3; this.searches = 0; this.visited = 0; }
    stand(x, y, z, o) {
      o = o || {}; const r = o.radius || 0.3, h = o.height || 1.8, w = this.world;
      if (!G.arenaContains(o.arena, x, z, r + 0.2)) return null;
      for (let yy = Math.floor(y + (o.step == null ? 1 : o.step) + EPS); yy >= Math.ceil(y - (o.drop == null ? 2 : o.drop) - EPS); yy--) {
        if (!solid(w, x, yy - 0.05, z) || !G.bodyFree(w, x, yy, z, r, h)) continue;
        // A stair must also clear the source body's head, not lift through a ceiling.
        return { x, y: yy, z };
      }
      return null;
    }
    segment(a, b, o) {
      const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / 0.22));
      let p = { x: a.x, y: a.y, z: a.z };
      for (let i = 1; i <= n; i++) {
        const q = this.stand(a.x + (b.x - a.x) * i / n, p.y, a.z + (b.z - a.z) * i / n, o);
        if (!q || (q.y > p.y && !G.bodyFree(this.world, p.x, q.y, p.z, o.radius || 0.3, o.height || 1.8))) return null;
        p = q;
      }
      return p;
    }
    move(p, dx, dz, o) {
      const startX = p.x, startZ = p.z, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.18));
      for (let i = 0; i < n; i++) {
        const attempt = (mx, mz) => {
          const q = this.segment(p, { x: p.x + mx, z: p.z + mz }, o);
          if (!q) return false; p.x = q.x; p.y = q.y; p.z = q.z; return true;
        };
        if (!attempt(dx / n, dz / n)) { attempt(dx / n, 0); attempt(0, dz / n); }
      }
      return Math.hypot(p.x - startX, p.z - startZ);
    }
    nearest(p, o, range, occupied) {
      const valid = q => q && (!occupied || occupied.every(e => !e.alive || Math.hypot(q.x - e.pos.x, q.z - e.pos.z) > (o.radius || 0.3) + (e.radius || 0.3) + 0.35));
      let q = this.stand(p.x, p.y, p.z, o); if (valid(q)) return q;
      for (let r = 1; r <= (range || 10); r++) for (let k = 0; k < r * 12; k++) {
        const a = k / (r * 12) * Math.PI * 2;
        q = this.stand(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, o);
        if (valid(q)) return q;
      }
      return null;
    }
    path(start, goal, o) {
      this.searches++; this.visited = 0;
      const src = this.stand(Math.floor(start.x) + 0.5, start.y, Math.floor(start.z) + 0.5, o);
      if (!src || !this.segment(start, src, o)) return [];
      const dest = this.nearest(goal, o, 4); if (!dest) return [];
      const key = nodeKey, t0 = NAV_LIMIT ? performance.now() : 0;
      const heuristic = p => Math.hypot(p.x - dest.x, p.z - dest.z) + Math.abs(p.y - dest.y);
      const heap = [], push = n => { let i = heap.length; heap.push(n); while (i) { const p = (i - 1) >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
      const pop = () => { const first = heap[0], last = heap.pop(); if (heap.length) { let i = 0; while (2 * i + 1 < heap.length) { let k = 2 * i + 1; if (k + 1 < heap.length && heap[k + 1].f < heap[k].f) k++; if (heap[k].f >= last.f) break; heap[i] = heap[k]; i = k; } heap[i] = last; } return first; };
      const costs = new Map(), closed = new Set(); push({ p: src, g: 0, f: heuristic(src), prev: null }); costs.set(key(src), 0);
      while (heap.length && this.visited++ < (o.maxNodes || 1400)) {
        if (NAV_LIMIT && (this.visited & 7) === 0 && performance.now() - t0 > NAV_LIMIT) break;   // [C4] opt-in time limit
        const n = pop(), nk = key(n.p); if (closed.has(nk)) continue; closed.add(nk);
        if (Math.hypot(n.p.x - dest.x, n.p.z - dest.z) < 1.25 && Math.abs(n.p.y - dest.y) < 1.1 && this.segment(n.p, dest, o)) {
          const out = [dest]; for (let t = n; t; t = t.prev) out.push(t.p); return out.reverse();
        }
        for (const [dx, dz] of DIRS8) {
          const p = this.segment(n.p, { x: n.p.x + dx, z: n.p.z + dz }, o); if (!p) continue;
          const k = key(p), g = n.g + Math.hypot(dx, dz) + Math.abs(p.y - n.p.y) * 0.35;
          if (closed.has(k) || (costs.has(k) && costs.get(k) <= g)) continue;
          costs.set(k, g); push({ p, g, f: g + heuristic(p), prev: n });
        }
      }
      return []; // unreachable is explicit; never teleport or cut through an obstacle
    }
    follow(actor, goal, speed, dt, keep, o) {
      const p = actor.pos, d = Math.hypot(goal.x - p.x, goal.z - p.z);
      goal = { x: goal.x, y: goal.y == null ? p.y : goal.y, z: goal.z };
      if (d <= keep) return 0;
      let s = actor.navigation;
      if (!s || s.world !== this.world) s = actor.navigation = { world: this.world, timer: 0, route: [], index: 0, stuck: 0, target: goal };
      s.timer -= dt;
      const revision = this.world.navRevision || 0;
      if (s.revision !== revision || Math.hypot(goal.x - s.target.x, goal.z - s.target.z) > 3 || s.stuck > 0.8) s.timer = 0;
      if (s.timer <= 0) {
        const straight = this.segment(p, goal, o);
        if (straight) { s.route = [straight]; s.index = 0; s.timer = 0.35; }
        else if (this.budget > 0) { this.budget--; s.route = this.path(p, goal, o); s.index = 0; s.timer = s.route.length ? 0.9 : 1.5; s.stuck = 0; }
        s.target = { x: goal.x, z: goal.z }; s.revision = revision;
      }
      while (s.index < s.route.length - 1 && Math.hypot(s.route[s.index].x - p.x, s.route[s.index].z - p.z) < 0.22) s.index++;
      const q = s.route[s.index]; if (!q) return 0;
      const dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz); if (len < 0.01) return 0;
      const amount = Math.min(speed * dt, len, Math.max(0, d - keep));
      const moved = this.move(p, dx / len * amount, dz / len * amount, o);
      actor.yaw = Math.atan2(dx, dz); s.stuck = moved < amount * 0.15 ? s.stuck + dt : 0;
      if (moved < amount * 0.15) s.timer = Math.min(s.timer, 0.25);
      return moved / Math.max(dt, 0.001);
    }
  }
  G.Navigator = Navigator;
  G.navigation = w => w.navigation || (w.navigation = new Navigator(w));
  // Swept camera volume: retract immediately; only its outward recovery is smoothed.
  G.clipCamera = function (w, from, to, radius) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz), r = radius || 0.18;
    const n = Math.max(1, Math.ceil(len / 0.1)); let k = 0;
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = from.x + dx * t, y = from.y + dy * t, z = from.z + dz * t;
      if (w.aabbCollides(x-r, y-r, z-r, x+r, y+r, z+r)) break;
      k = t;
    }
    return { x: from.x + dx*k, y: from.y + dy*k, z: from.z + dz*k };
  };
})();
