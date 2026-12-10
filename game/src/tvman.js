// tvman.js — TV MAN (Phần 4 · Chương 3 · TRÙM CUỐI "Final Transmission")
// Self-contained module (one <script> line after part3.js / talos.js). Nothing else in the game is edited.
//   TVScreen     CanvasTexture CRT screen: face / static / alert / overload / countdown / off (shrink-to-dot) / text
//   TVManFX      stand-alone VFX (rings, flash, sparks, dust, smoke, pulse wave, glitch zones, bolts, tethers,
//                light columns, implode, pixel bursts) — no game deps, also used by the preview pack
//   TVManRig     ~8.5 m black robot: big CRT TV head (deep tapered back, rounded bezel, curved glowing screen,
//                antennas), long coat (8 coat-tail panels on their own two-segment bones with spring sway),
//                purple energy spikes on the back, chest core with opening armour doors, shoulder + forearm
//                screen modules, plated mechanical armour, pistons, cables. Rig contract like talos.js.
//   TVModuleRig  floating mini-CRT (Screen Deployment) · TVRelayRig relay antenna mast (Final Transmission)
//   TVMAN_MOVES  timing / damage table shared by the boss AI and the preview page
// Part 2 (only when the combat engine exists): TVManBoss, TVScreenModule, TVHoloClone, TVRelay.
// Audio: only existing clips (hit, slam, quake, explode, songhoa, magic, teleport, roar, reload, door, ...).
'use strict';
(function () {
  const G = window.G || (window.G = {});
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3);
  const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const angD = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const PI = Math.PI, H = PI / 2;
  const PURPLE = '#b45cff', PURPLE2 = '#d9a0ff';

  // ================================================================== TVScreen (pixel CRT on a CanvasTexture)
  class TVScreen {
    constructor(w, h, o) {
      o = o || {}; this.w = w; this.h = h; this.small = !!o.small;
      const c = this.canvas = document.createElement('canvas'); c.width = w; c.height = h;
      this.ctx = c.getContext('2d');
      const tex = this.tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      this.img = this.ctx.createImageData(w, h);
      this.mode = o.mode || (this.small ? 'eyes' : 'face'); this.text = ''; this.t = Math.random() * 5; this.acc = 1; this.fps = o.fps || 15;
      this.glitchT = 0; this.offT = null; this.frac = 0; this.mood = 0; this.eyeX = 0; this.eyeY = 0; this.blinkT = 2 + Math.random() * 3; this.blink = 0; this.dirty = true; this.bright = 1;
    }
    set(mode, text) {
      text = text == null ? '' : String(text);
      if (mode === this.mode && text === this.text) return;
      if (mode === 'off' && this.mode !== 'off') this.offT = 0; else if (mode !== 'off') this.offT = null;
      this.mode = mode; this.text = text; this.dirty = true;
    }
    glitch(t) { this.glitchT = Math.max(this.glitchT, t); }
    update(dt) {
      this.t += dt; this.acc += dt; this.glitchT = Math.max(0, this.glitchT - dt);
      if (this.offT != null) this.offT += dt;
      if ((this.blinkT -= dt) <= 0) { this.blink = 0.16; this.blinkT = 2.2 + Math.random() * 3.5; }
      this.blink = Math.max(0, this.blink - dt);
      const fps = this.offT != null && this.offT < 1.3 ? 30 : this.glitchT > 0 ? 24 : this.fps;
      if (this.acc < 1 / fps && !this.dirty) return;
      this.acc = 0; this.dirty = false; this.draw(); this.tex.needsUpdate = true;
    }
    rr(x, y, w, h, r) { const c = this.ctx; r = Math.min(r, w / 2, h / 2); c.fillRect(x + r, y, w - 2 * r, h); c.fillRect(x, y + r, w, h - 2 * r); }
    noise(tr, tg, tb, dark) { // chunky 2×2 static
      const d = this.img.data, w = this.w, h = this.h;
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const v = Math.random() * 255 * (dark || 1);
        const r = v * tr, g = v * tg, b = v * tb;
        for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < 2; xx++) { const i = ((y + yy) * w + x + xx) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
      }
      this.ctx.putImageData(this.img, 0, 0);
    }
    font(px) { this.ctx.font = 'bold ' + px + 'px Arial, "Segoe UI", sans-serif'; this.ctx.textAlign = 'center'; this.ctx.textBaseline = 'middle'; }
    draw() {
      const c = this.ctx, w = this.w, h = this.h, t = this.t;
      switch (this.mode) {
        case 'face': this.drawFace(); break;
        case 'eyes': this.drawEye(); break;
        case 'static': this.noise(0.85, 0.78, 1); break;
        case 'pstatic': this.noise(0.75, 0.35, 1); break;
        case 'alert': this.drawAlert(); break;
        case 'overload': this.drawOverload(); break;
        case 'countdown': case 'count': this.drawCount(); break;
        case 'target': this.drawTarget(); break;
        case 'text': this.drawText(); break;
        case 'off': this.drawOff(); return;
        default: c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
      }
      // CRT post: scanlines, rolling band, edge vignette, glass glint, glitch slices
      c.fillStyle = 'rgba(0,0,0,0.28)'; for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
      const by = ((t * 0.35) % 1.3 - 0.15) * h; c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(0, by, w, h * 0.12);
      c.fillStyle = 'rgba(0,0,0,0.35)'; const e = Math.max(2, Math.round(w * 0.04)); c.fillRect(0, 0, w, e * 0.6); c.fillRect(0, h - e * 0.6, w, e * 0.6); c.fillRect(0, 0, e * 0.6, h); c.fillRect(w - e * 0.6, 0, e * 0.6, h);
      if (!this.small) { c.fillStyle = 'rgba(255,255,255,0.05)'; c.beginPath(); c.moveTo(w * 0.06, h * 0.06); c.lineTo(w * 0.42, h * 0.06); c.lineTo(w * 0.16, h * 0.42); c.lineTo(w * 0.06, h * 0.42); c.fill(); }
      if (this.glitchT > 0) {
        const n = 3 + Math.floor(Math.random() * 5);
        for (let i = 0; i < n; i++) { const sy = Math.floor(Math.random() * h), sh = 2 + Math.floor(Math.random() * h * 0.15), dx = Math.round((Math.random() - 0.5) * w * 0.3); c.drawImage(this.canvas, 0, sy, w, sh, dx, sy, w, sh); }
        for (let i = 0; i < 3; i++) { c.fillStyle = ['rgba(255,0,90,0.35)', 'rgba(0,255,230,0.3)', 'rgba(190,90,255,0.4)'][i]; c.fillRect(0, Math.random() * h, w, 1 + Math.random() * 3); }
        if (Math.random() < 0.3) { c.globalAlpha = 0.5; c.drawImage(this.canvas, 2, 0); c.globalAlpha = 1; }
      }
    }
    drawFace() {
      const c = this.ctx, w = this.w, h = this.h, m = this.mood;
      c.fillStyle = m ? '#16051e' : '#0a0618'; c.fillRect(0, 0, w, h);
      const gr = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w * 0.6); gr.addColorStop(0, m ? 'rgba(170,40,200,0.45)' : 'rgba(110,60,220,0.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      const col = m ? '#ffb0f4' : '#e2d6ff', halo = m ? 'rgba(255,90,220,0.28)' : 'rgba(160,120,255,0.3)';
      const ew = w * 0.15, eh = h * 0.25 * (this.blink > 0 ? 0.12 : 1), ey = h * 0.42 + this.eyeY * h * 0.06 - eh / 2;
      for (const s of [-1, 1]) {
        const ex = w / 2 + s * w * 0.2 + this.eyeX * w * 0.07 - ew / 2;
        c.fillStyle = halo; this.rr(ex - 3, ey - 3, ew + 6, eh + 6, 4);
        c.fillStyle = col; this.rr(ex, ey, ew, eh, 3);
        if (eh > 6) { c.fillStyle = m ? '#5a0a40' : '#2a1a60'; c.fillRect(ex + ew * 0.55 + this.eyeX * 2, ey + eh * 0.25, ew * 0.22, eh * 0.3); }
        if (m) { c.fillStyle = col; c.beginPath(); const bx = ex - 2, bw = ew + 4, by = ey - 9; if (s < 0) { c.moveTo(bx, by); c.lineTo(bx + bw, by + 6); c.lineTo(bx + bw, by + 9); c.lineTo(bx, by + 4); } else { c.moveTo(bx + bw, by); c.lineTo(bx, by + 6); c.lineTo(bx, by + 9); c.lineTo(bx + bw, by + 4); } c.fill(); }
      }
      // pixel mouth: smile (calm) / jagged frown (angry) / talk waveform
      c.fillStyle = col; const mw = w * 0.34, mx0 = w / 2 - mw / 2, my = h * 0.76, n = 11, bw = mw / n;
      for (let i = 0; i < n; i++) {
        const u = (i - (n - 1) / 2) / ((n - 1) / 2);
        let y = m ? my + (u * u - 0.6) * h * 0.06 + (i % 2 ? 2 : -2) * 0.6 : my - (u * u) * h * 0.07 + h * 0.02;
        if (this.text === 'talk') y = my + Math.sin(this.t * 22 + i * 1.3) * h * 0.04;
        c.fillRect(Math.round(mx0 + i * bw), Math.round(y), Math.ceil(bw) + 1, 3);
      }
    }
    drawEye() {
      const c = this.ctx, w = this.w, h = this.h;
      c.fillStyle = '#0a0618'; c.fillRect(0, 0, w, h);
      const r = h * 0.34 * (this.blink > 0 ? 0.15 : 1), cx = w / 2, cy = h / 2;
      c.fillStyle = 'rgba(160,110,255,0.35)'; c.beginPath(); c.ellipse(cx, cy, r * 1.6, r * 1.2 + 2, 0, 0, PI * 2); c.fill();
      c.fillStyle = '#e8dcff'; c.beginPath(); c.ellipse(cx, cy, r * 1.35, r, 0, 0, PI * 2); c.fill();
      if (r > 4) { c.fillStyle = '#3a1470'; c.beginPath(); c.arc(cx + Math.sin(this.t * 0.9) * r * 0.6 + this.eyeX * r * 0.5, cy, r * 0.5, 0, PI * 2); c.fill(); c.fillStyle = '#0a0410'; c.beginPath(); c.arc(cx + Math.sin(this.t * 0.9) * r * 0.6 + this.eyeX * r * 0.5, cy, r * 0.22, 0, PI * 2); c.fill(); }
    }
    drawAlert() {
      const c = this.ctx, w = this.w, h = this.h, k = 0.5 + 0.5 * Math.sin(this.t * 10);
      c.fillStyle = `rgb(${Math.round(110 + 110 * k)},0,${Math.round(14 + 10 * k)})`; c.fillRect(0, 0, w, h);
      // hazard stripes
      c.fillStyle = '#1a0000'; const sh = h * 0.09;
      for (let x = -h; x < w + h; x += 14) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 7, 0); c.lineTo(x + 7 - sh, sh); c.lineTo(x - sh, sh); c.fill(); c.beginPath(); c.moveTo(x, h - sh); c.lineTo(x + 7, h - sh); c.lineTo(x + 7 - sh, h); c.lineTo(x - sh, h); c.fill(); }
      const ts = this.small ? h * 0.32 : h * 0.24, tx = w / 2, ty = this.small ? h * 0.52 : h * 0.4;
      c.fillStyle = '#fff2e0'; c.beginPath(); c.moveTo(tx, ty - ts); c.lineTo(tx + ts * 1.1, ty + ts * 0.8); c.lineTo(tx - ts * 1.1, ty + ts * 0.8); c.fill();
      c.fillStyle = '#b00010'; c.fillRect(tx - ts * 0.1, ty - ts * 0.45, ts * 0.2, ts * 0.75); c.fillRect(tx - ts * 0.1, ty + ts * 0.42, ts * 0.2, ts * 0.2);
      if (!this.small) { c.fillStyle = '#fff'; this.font(Math.round(h * 0.15)); c.fillText(this.text || 'CẢNH BÁO', w / 2, h * 0.76); }
    }
    drawOverload() {
      const c = this.ctx, w = this.w, h = this.h, t = this.t;
      c.fillStyle = '#1a0030'; c.fillRect(0, 0, w, h);
      c.lineWidth = 2;
      for (let i = 0; i < 7; i++) { const s = (t * 0.9 + i / 7) % 1; c.strokeStyle = `rgba(${200 + 55 * s | 0},${60 + 80 * s | 0},255,${1 - s})`; c.strokeRect(w / 2 - s * w * 0.55, h / 2 - s * h * 0.55, s * w * 1.1, s * h * 1.1); }
      c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath();
      for (let x = 0; x <= w; x += 4) { const y = h * 0.5 + Math.sin(x * 0.25 + t * 18) * h * 0.08 * (0.5 + Math.random()); if (x === 0) c.moveTo(x, y); else c.lineTo(x, y); }
      c.stroke();
      if (!this.small) { this.font(Math.round(h * 0.16)); c.fillStyle = '#ff8cff'; const j = (Math.random() - 0.5) * 3; c.fillText(this.text || 'QUÁ TẢI', w / 2 + j, h * 0.22); c.fillStyle = '#ffffff'; c.fillText(this.text || 'QUÁ TẢI', w / 2, h * 0.22); }
    }
    drawCount() {
      const c = this.ctx, w = this.w, h = this.h, n = parseInt(this.text, 10), red = !isNaN(n) && n <= 3;
      c.fillStyle = red ? '#2a0006' : '#0c0418'; c.fillRect(0, 0, w, h);
      const R = Math.min(w, h) * 0.36, cx = w / 2, cy = this.small ? h / 2 : h * 0.45;
      c.lineWidth = this.small ? 3 : 6; c.strokeStyle = 'rgba(255,255,255,0.12)'; c.beginPath(); c.arc(cx, cy, R, 0, PI * 2); c.stroke();
      c.strokeStyle = red ? '#ff3a5a' : '#c070ff'; c.beginPath(); c.arc(cx, cy, R, -H, -H + PI * 2 * clamp(this.frac, 0, 1)); c.stroke();
      this.font(Math.round(R * 1.15)); c.fillStyle = red ? (Math.sin(this.t * 16) > 0 ? '#ffffff' : '#ff7a8a') : '#f0e4ff'; c.fillText(this.text || '0', cx, cy + 2);
      if (!this.small) { this.font(Math.round(h * 0.1)); c.fillStyle = red ? '#ffb0b8' : '#c9a6ff'; c.fillText('TÍN HIỆU CUỐI', cx, h * 0.89); }
    }
    drawTarget() {
      const c = this.ctx, w = this.w, h = this.h, on = Math.sin(this.t * 24) > -0.2;
      c.fillStyle = '#26000a'; c.fillRect(0, 0, w, h);
      c.strokeStyle = on ? '#ff3050' : '#801020'; c.lineWidth = 3; const r = h * 0.3;
      c.beginPath(); c.arc(w / 2, h / 2, r, 0, PI * 2); c.stroke(); c.beginPath(); c.moveTo(w / 2 - r * 1.6, h / 2); c.lineTo(w / 2 + r * 1.6, h / 2); c.moveTo(w / 2, h / 2 - r * 1.6); c.lineTo(w / 2, h / 2 + r * 1.6); c.stroke();
      c.fillStyle = on ? '#ffd0d8' : '#ff3050'; c.fillRect(w / 2 - 2, h / 2 - 2, 4, 4);
    }
    drawText() {
      const c = this.ctx, w = this.w, h = this.h;
      c.fillStyle = '#0b0618'; c.fillRect(0, 0, w, h);
      const words = this.text.split(' '), lines = []; let cur = ''; const px = Math.round(h * 0.15); this.font(px);
      for (const wd of words) { const tst = cur ? cur + ' ' + wd : wd; if (c.measureText(tst).width > w * 0.86 && cur) { lines.push(cur); cur = wd; } else cur = tst; }
      if (cur) lines.push(cur);
      c.fillStyle = '#e8dcff'; lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * px * 1.2));
    }
    drawOff() { // classic CRT power-off: squash to a line, line to a dot, dot fades
      const c = this.ctx, w = this.w, h = this.h, t = this.offT == null ? 9 : this.offT;
      c.fillStyle = '#020104'; c.fillRect(0, 0, w, h);
      if (t < 0.32) { const k = ease(t / 0.32), hh = Math.max(2, h * (1 - k)); c.fillStyle = '#f4ecff'; c.fillRect(0, h / 2 - hh / 2, w, hh); c.fillStyle = 'rgba(190,140,255,0.5)'; c.fillRect(0, h / 2 - hh / 2 - 2, w, 2); }
      else if (t < 0.68) { const k = ease((t - 0.32) / 0.36), ww = Math.max(3, w * (1 - k)); c.fillStyle = '#ffffff'; c.fillRect(w / 2 - ww / 2, h / 2 - 1, ww, 3); }
      else if (t < 1.25) { const k = (t - 0.68) / 0.57, r = 3 * (1 - k * 0.6); c.fillStyle = `rgba(255,255,255,${1 - k})`; c.beginPath(); c.arc(w / 2, h / 2, r, 0, PI * 2); c.fill(); c.fillStyle = `rgba(180,120,255,${0.4 * (1 - k)})`; c.beginPath(); c.arc(w / 2, h / 2, r * 3, 0, PI * 2); c.fill(); }
      else { c.fillStyle = 'rgba(255,255,255,0.035)'; c.beginPath(); c.ellipse(w * 0.34, h * 0.3, w * 0.2, h * 0.1, -0.4, 0, PI * 2); c.fill(); }
      this.tex.needsUpdate = true;
    }
    dispose() { this.tex.dispose(); }
  }

  // ================================================================== TVManFX (stand-alone effects)
  // [B] effect geometry is shared: one geometry per (type, size) for the whole session instead of a new BoxGeometry / SphereGeometry per
  // particle per burst (and a GPU buffer + dispose for each). Random per-particle sizes use a unit shape + mesh.scale. dispose is a no-op
  // (FX._remove still calls it). ?nomodelcache keeps the old per-particle geometry.
  const FX_NOSHARE = new URLSearchParams(location.search).has('nomodelcache'), FX_GEO = new Map();
  const GHOST_TR = new URLSearchParams(location.search).has('ghosttr');   // [B] OFF by default: lit body materials born transparent (not checked by eye)
  function sg(type, ...a) {
    if (FX_NOSHARE) return new THREE[type](...a);
    const k = type + ':' + a.join(','); let g = FX_GEO.get(k);
    if (!g) { g = new THREE[type](...a); g.dispose = function () { }; FX_GEO.set(k, g); }
    return g;
  }
  class TVManFX {
    constructor(scene) { this.scene = scene; this.items = []; this.zoneN = 0; this.nt = 0; }
    _m(color, op, add) { return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: add === false ? THREE.NormalBlending : THREE.AdditiveBlending }); }
    _add(obj, life, tick) { this.scene.add(obj); const it = { obj, life, max: life, tick }; this.items.push(it); return it; }
    kill(it) { if (it) it.life = 0; }
    noiseTex() {
      if (this._noise) return this._noise.tex;
      const c = document.createElement('canvas'); c.width = c.height = 32; const ctx = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
      this._noise = { c, ctx, tex, img: ctx.createImageData(32, 32) }; this._drawNoise(); return tex;
    }
    _drawNoise() {
      const N = this._noise, d = N.img.data;
      for (let i = 0; i < 32 * 32; i++) { const on = Math.random(), v = on * 255; d[i * 4] = v * (0.55 + Math.random() * 0.4); d[i * 4 + 1] = v * 0.3; d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
      N.ctx.putImageData(N.img, 0, 0); N.tex.needsUpdate = true;
    }
    ring(pos, r, color, life, o) {
      o = o || {}; const op = o.op || 0.85, m = this._m(color, op), w = o.w || 0.14;
      const mesh = new THREE.Mesh(sg('RingGeometry', 1 - w, 1, 56), m); mesh.rotation.x = -H; mesh.position.set(pos.x, pos.y + (o.y == null ? 0.12 : o.y), pos.z);
      return this._add(mesh, life, k => { mesh.scale.setScalar(o.grow === false ? r : lerp(o.r0 || 0.3, r, ease(k))); m.opacity = op * (1 - k); });
    }
    flash(pos, r, color, life) {
      const m = this._m(color || '#e8c8ff', 0.9), s = new THREE.Mesh(sg('SphereGeometry', 1, 16, 10), m); s.position.copy(pos);
      return this._add(s, life || 0.35, k => { s.scale.setScalar(r * (0.4 + ease(k) * 0.8)); m.opacity = 0.9 * (1 - k); });
    }
    sparks(pos, n, color, sp, life) {
      const g = new THREE.Group(), m = this._m(color || PURPLE2, 1); g.position.copy(pos);
      for (let i = 0; i < (n || 12); i++) { const b = new THREE.Mesh(sg('BoxGeometry', 0.07, 0.07, 0.24), m); b.userData.v = V3((Math.random() - 0.5) * sp, Math.random() * sp * 0.9, (Math.random() - 0.5) * sp); g.add(b); }
      return this._add(g, life || 0.6, (k, dt) => { for (const b of g.children) { const v = b.userData.v; v.y -= dt * 14; b.position.addScaledVector(v, dt); b.lookAt(b.position.clone().add(v)); } m.opacity = 1 - k; });
    }
    pixels(pos, n, color, sp, life) { // square glitch "pixels" bursting out (screens dying, clones vanishing)
      const g = new THREE.Group(), cols = [color || PURPLE, '#ffffff', '#ff4fa8', '#46f0ff']; g.position.copy(pos);
      const ms = cols.map(c => this._m(c, 1)); for (let i = 0; i < (n || 16); i++) { const s = 0.08 + Math.random() * 0.18, b = new THREE.Mesh(sg('BoxGeometry', 1, 1, 0.03), ms[i % 4]); b.scale.set(s, s, 1); b.userData.v = V3((Math.random() - 0.5) * sp, (Math.random() - 0.2) * sp, (Math.random() - 0.5) * sp); b.rotation.set(Math.random() * 3, Math.random() * 3, 0); g.add(b); }
      return this._add(g, life || 0.8, (k, dt) => { for (const b of g.children) { b.position.addScaledVector(b.userData.v, dt); b.userData.v.multiplyScalar(Math.max(0, 1 - dt * 2.5)); b.visible = Math.random() > k * 0.7; } for (const m of ms) m.opacity = 1 - k; });
    }
    dust(pos, n, r, color) {
      const g = new THREE.Group(), m = this._m(color || '#6e6876', 0.5, false); g.position.copy(pos);
      for (let i = 0; i < (n || 10); i++) { const a = Math.random() * 6.28, s = 0.25 + Math.random() * 0.35, b = new THREE.Mesh(sg('BoxGeometry', 1, 1, 1), m); b.scale.setScalar(s); b.userData.s = s; b.position.set(Math.cos(a) * 0.4, 0.15, Math.sin(a) * 0.4); b.userData.v = V3(Math.cos(a) * (r || 2.5), 0.6 + Math.random() * 1.2, Math.sin(a) * (r || 2.5)); g.add(b); }
      return this._add(g, 1.1, (k, dt) => { for (const b of g.children) { b.position.addScaledVector(b.userData.v, dt); b.userData.v.multiplyScalar(Math.max(0, 1 - dt * 3)); b.scale.setScalar(b.userData.s * (1 + k * 1.5)); } m.opacity = 0.5 * (1 - k); });
    }
    smoke(pos, n, color, life) {
      const g = new THREE.Group(), m = this._m(color || '#2c2834', 0.5, false); g.position.copy(pos);
      for (let i = 0; i < (n || 6); i++) { const rr = 0.3 + Math.random() * 0.3, b = new THREE.Mesh(sg('SphereGeometry', 1, 8, 6), m); b.scale.setScalar(rr); b.userData.s = rr; b.position.set((Math.random() - 0.5) * 0.8, Math.random() * 0.5, (Math.random() - 0.5) * 0.8); b.userData.v = V3((Math.random() - 0.5) * 0.6, 1 + Math.random(), (Math.random() - 0.5) * 0.6); g.add(b); }
      return this._add(g, life || 1.6, (k, dt) => { for (const b of g.children) { b.position.addScaledVector(b.userData.v, dt); b.scale.setScalar(b.userData.s * (1 + k * 2.2)); } m.opacity = 0.5 * (1 - k); });
    }
    // expanding vertical "screen wave" band (jumpable: 0.9 m tall) — visual of Screen Pulse
    pulseWave(center, maxR, dur, color) {
      const g = new THREE.Group(), m1 = this._m(color || PURPLE, 0.5), m2 = this._m('#ffffff', 0.9), m3 = this._m(color || PURPLE, 0.7);
      const band = new THREE.Mesh(sg('CylinderGeometry', 1, 1, 0.9, 64, 1, true), m1); band.position.y = 0.45; g.add(band);
      const edge = new THREE.Mesh(sg('CylinderGeometry', 1, 1, 0.07, 64, 1, true), m2); edge.position.y = 0.92; g.add(edge);
      const ring = new THREE.Mesh(sg('RingGeometry', 0.93, 1, 64), m3); ring.rotation.x = -H; ring.position.y = 0.07; g.add(ring);
      g.position.set(center.x, center.y, center.z);
      return this._add(g, dur, k => { const r = Math.max(0.4, maxR * k); band.scale.set(r, 1, r); edge.scale.set(r, 1, r); ring.scale.setScalar(r); const f = k > 0.85 ? (1 - k) / 0.15 : 1; m1.opacity = (0.38 + 0.18 * Math.random()) * f; m2.opacity = 0.9 * f; m3.opacity = 0.7 * f; });
    }
    // square of static on the floor: blinking outline while arming, then live noise (Signal Distortion)
    glitchZone(center, size, arm, life) {
      const g = new THREE.Group(), tex = this.noiseTex(), pm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.1, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const plane = new THREE.Mesh(sg('PlaneGeometry', size, size), pm); plane.rotation.x = -H; plane.position.y = 0.09; g.add(plane);
      const om = this._m('#d070ff', 0.9), hw = size / 2;
      for (const [x, z, w, d] of [[0, hw, size, 0.12], [0, -hw, size, 0.12], [hw, 0, 0.12, size], [-hw, 0, 0.12, size]]) { const b = new THREE.Mesh(sg('BoxGeometry', w, 0.1, d), om); b.position.set(x, 0.1, z); g.add(b); }
      const px = [], cm = [this._m('#ffffff', 0.9), this._m(PURPLE, 0.9), this._m('#46f0ff', 0.7)];
      for (let i = 0; i < 12; i++) { const s = 0.12 + Math.random() * 0.2, b = new THREE.Mesh(sg('BoxGeometry', 1, 1, 1), cm[i % 3]); b.scale.setScalar(s); b.position.set((Math.random() - 0.5) * size, 0.2 + Math.random() * 1.6, (Math.random() - 0.5) * size); b.userData.v = 0.3 + Math.random() * 0.8; g.add(b); px.push(b); }
      g.position.set(center.x, center.y, center.z); this.zoneN++;
      const it = this._add(g, life, (k, dt) => {
        const el = it.max - it.life, armed = el >= arm, fade = it.life < 0.35 ? it.life / 0.35 : 1;
        pm.opacity = (armed ? 0.62 + Math.random() * 0.2 : 0.08 + 0.1 * Math.abs(Math.sin(el * 12))) * fade;
        plane.material.map.offset.set(Math.random(), Math.random());
        om.opacity = (armed ? 0.9 : Math.sin(el * 26) > 0 ? 0.95 : 0.15) * fade;
        for (const b of px) { b.visible = armed && Math.random() > 0.25; b.position.y += b.userData.v * dt; if (b.position.y > 2.2) b.position.y = 0.2; b.rotation.y += dt * 2; }
        for (const m of cm) m.opacity = 0.85 * fade;
      });
      it.zone = true; return it;
    }
    // energy bolt: onStep(pos) returns true when it hits something → small burst and the bolt ends
    bolt(from, dir, speed, life, color, onStep) {
      const g = new THREE.Group(), m = this._m(color || '#e070ff', 1), m2 = this._m('#ffffff', 1);
      const core = new THREE.Mesh(sg('SphereGeometry', 0.11, 8, 6), m2); g.add(core);
      const glow = new THREE.Mesh(sg('SphereGeometry', 0.26, 10, 8), m); m.opacity = 0.5; g.add(glow);
      const tail = new THREE.Mesh(sg('CylinderGeometry', 0.02, 0.12, 1.1, 6), m); tail.rotation.x = -H; tail.position.z = -0.6; g.add(tail);
      g.position.copy(from); const d = dir.clone().normalize(); g.lookAt(from.clone().add(d));
      const it = this._add(g, life || 2, (k, dt) => {
        if (it.done) return; g.position.addScaledVector(d, speed * dt); glow.scale.setScalar(0.8 + Math.random() * 0.5);
        if (onStep && onStep(g.position)) { it.done = true; this.flash(g.position.clone(), 0.7, '#e070ff', 0.25); this.pixels(g.position.clone(), 6, PURPLE, 3, 0.4); it.life = 0; }
      });
      return it;
    }
    // persistent flickering energy line between two moving points (module → boss, relay → boss); kill() to end
    tether(getA, getB, color, width) {
      const g = new THREE.Group(), m = this._m(color || PURPLE, 0.6), m2 = this._m('#ffffff', 0.7), w = width || 1;
      const outer = new THREE.Mesh(sg('CylinderGeometry', 0.1 * w, 0.1 * w, 1, 6, 1, true), m), inner = new THREE.Mesh(sg('CylinderGeometry', 0.03 * w, 0.03 * w, 1, 5, 1, true), m2);
      g.add(outer, inner); const up = V3(0, 1, 0), q = new THREE.Quaternion();
      const it = this._add(g, Infinity, () => {
        const A = getA(), B = getB(); if (!A || !B) { g.visible = false; return; }
        g.visible = true; const d = B.clone().sub(A), L = d.length() || 0.01; g.position.copy(A).addScaledVector(d, 0.5);
        q.setFromUnitVectors(up, d.multiplyScalar(1 / L)); g.quaternion.copy(q); outer.scale.set(0.7 + Math.random() * 0.6, L, 0.7 + Math.random() * 0.6); inner.scale.set(1, L, 1);
        m.opacity = Math.random() < 0.12 ? 0.15 : 0.45 + Math.random() * 0.25; m2.opacity = 0.5 + Math.random() * 0.4;
      });
      return it;
    }
    column(pos, h, r, color, life) { // vertical light column (teleport / relay link)
      const m = this._m(color || PURPLE, 0.7), c = new THREE.Mesh(sg('CylinderGeometry', r, r, h, 20, 1, true), m); c.position.set(pos.x, pos.y + h / 2, pos.z);
      return this._add(c, life || 0.8, k => { c.scale.set(1 + k * 0.6, 1, 1 + k * 0.6); m.opacity = 0.7 * (1 - k); });
    }
    implode(pos, r, n, color, life) { // particles sucked into a point (charges)
      const g = new THREE.Group(), m = this._m(color || '#e8b0ff', 1); g.position.copy(pos);
      for (let i = 0; i < (n || 10); i++) { const b = new THREE.Mesh(sg('BoxGeometry', 0.08, 0.08, 0.3), m), v = V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(r * (0.7 + Math.random() * 0.5)); b.position.copy(v); b.userData.p0 = v.clone(); b.lookAt(0, 0, 0); g.add(b); }
      return this._add(g, life || 0.5, k => { for (const b of g.children) b.position.copy(b.userData.p0).multiplyScalar(1 - ease(k)); m.opacity = 0.3 + k * 0.7; });
    }
    update(dt) {
      if (this._noise && this.zoneN > 0 && (this.nt -= dt) <= 0) { this.nt = 0.06; this._drawNoise(); }
      for (let i = this.items.length - 1; i >= 0; i--) {
        const it = this.items[i]; it.life -= dt; const k = it.max === Infinity ? 0 : clamp(1 - it.life / it.max, 0, 1);
        if (it.tick && it.life > 0) it.tick(k, dt, it); else if (it.tick && it.max !== Infinity && !it.done) it.tick(1, dt, it);
        if (it.life <= 0) this._remove(i);
      }
    }
    _remove(i) {
      const it = this.items[i]; this.items.splice(i, 1); if (it.zone) this.zoneN--;
      if (it.obj.parent) it.obj.parent.remove(it.obj);
      it.obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    clear() { while (this.items.length) this._remove(this.items.length - 1); if (this._noise) { this._noise.tex.dispose(); this._noise = null; } }
  }

  // ================================================================== geometry helpers
  function curvedPlane(w, h, bulge, sx, sy) {
    const g = new THREE.PlaneGeometry(w, h, sx || 18, sy || 14), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (w / 2), y = p.getY(i) / (h / 2); p.setZ(i, bulge * (1 - (x * x + y * y) / 2)); }
    g.computeVertexNormals(); return g;
  }
  function rrShape(w, h, r, S) {
    const s = new (S || THREE.Shape)(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
  }
  function bezelGeo(w, h, r, hw, hh, hr, depth) {
    const s = rrShape(w, h, r); s.holes.push(rrShape(hw, hh, hr, THREE.Path));
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 6 });
  }

  // ================================================================== rig base (bone helpers in absolute model space)
  class RigBase {
    constructor(o) {
      this.opts = o || {}; this.root = new THREE.Group(); this.model = new THREE.Group(); this.root.add(this.model); this.model.userData.pivot = V3(0, 0, 0);
      this.bones = {}; this.mats = []; this.basic = []; this.screens = []; this.timers = {}; this.durs = {};
      this.t = Math.random() * 3; this.yaw = 0; this.targetYaw = 0; this.yawRate = 0; this.speed = 0; this.hover = 0; this.turnRate = 1.6;
      this.kneel = false; this.defeated = false; this.holo = !!this.opts.holo; this.ghost = 1;
    }
    mat(color, o) {
      o = o || {};
      if (this.holo) { // two shared front-side additive materials for the whole clone (cheap overdraw)
        if (!this._hb) { this._hg = this.bmat('#d08aff', 0.55); this._hb = this.bmat('#8c48ff', 0.22); this._hg.side = this._hb.side = THREE.FrontSide; }
        return o.glow ? this._hg : this._hb;
      }
      const p = { color, metalness: o.metal == null ? 0.5 : o.metal, roughness: o.rough == null ? 0.45 : o.rough };
      if (o.emissive) { p.emissive = o.emissive; p.emissiveIntensity = o.ei == null ? 1 : o.ei; }
      const m = new THREE.MeshStandardMaterial(p); m.userData.baseEmissive = m.emissive.clone(); m.userData.baseEI = m.emissiveIntensity; m.userData.glow = !!o.glow;
      if (GHOST_TR) { m.transparent = true; m.opacity = 1; }   // [B] ?ghosttr: born transparent, so setGhost never flips it (no OPAQUE shader variant switch)
      this.mats.push(m); return m;
    }
    bmat(color, op, add) {
      const m = new THREE.MeshBasicMaterial({ color, transparent: op < 1, opacity: op, depthWrite: op >= 1, toneMapped: false, side: THREE.DoubleSide, blending: add === false || op >= 1 ? THREE.NormalBlending : THREE.AdditiveBlending });
      m.userData.baseOp = op; m.userData.baseTr = m.transparent; this.basic.push(m); return m;
    }
    bone(name, parent, x, y, z) {
      const g = new THREE.Group(), pv = V3(x, y, z), pp = parent ? parent.userData.pivot : V3(0, 0, 0);
      g.position.copy(pv).sub(pp); g.userData.pivot = pv; g.userData.rest = g.position.clone();
      (parent || this.model).add(g); this.bones[name] = g; return g;
    }
    grp(parent, x, y, z) { const g = new THREE.Group(), pv = V3(x, y, z), pp = parent.userData.pivot; g.position.copy(pv).sub(pp); g.userData.pivot = pv; parent.add(g); return g; }
    add(p, geo, m, x, y, z, rx, ry, rz) { const pv = p.userData.pivot, o = new THREE.Mesh(geo, m); o.position.set(x - pv.x, y - pv.y, z - pv.z); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o; }
    box(p, w, h, d, m, x, y, z, rx, ry, rz) { return this.add(p, new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz); }
    cyl(p, r1, r2, h, m, x, y, z, rx, ry, rz, seg) { return this.add(p, new THREE.CylinderGeometry(r1, r2, h, seg || 12), m, x, y, z, rx, ry, rz); }
    sph(p, r, m, x, y, z, ws, hs) { return this.add(p, new THREE.SphereGeometry(r, ws || 14, hs || 10), m, x, y, z); }
    tube(p, pts, r, m) { const pv = p.userData.pivot, c = new THREE.CatmullRomCurve3(pts.map(q => V3(q[0] - pv.x, q[1] - pv.y, q[2] - pv.z))), o = new THREE.Mesh(new THREE.TubeGeometry(c, 16, r, 6, false), m); p.add(o); return o; }
    rod(p, a, b, r, m, seg) { // cylinder between two absolute points
      const A = V3(a[0], a[1], a[2]), B = V3(b[0], b[1], b[2]), d = B.clone().sub(A), L = d.length();
      const o = this.add(p, new THREE.CylinderGeometry(r, r, L, seg || 8), m, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
      o.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); return o;
    }
    screenMesh(p, scr, w, h, bulge, x, y, z, ry, rx) {
      const m = new THREE.MeshBasicMaterial({ map: scr.tex, toneMapped: false });
      if (this.holo) { m.transparent = true; m.opacity = 0.6; m.depthWrite = false; m.blending = THREE.AdditiveBlending; }
      m.userData.baseOp = m.opacity; m.userData.baseTr = m.transparent; m.userData.screen = true; this.basic.push(m);
      return this.add(p, bulge ? curvedPlane(w, h, bulge) : new THREE.PlaneGeometry(w, h), m, x, y, z, rx || 0, ry || 0, 0);
    }
    // ---- rig contract
    face(yaw, instant) { this.targetYaw = yaw || 0; if (instant) { this.yaw = this.targetYaw; this.model.rotation.y = this.yaw; } }
    setAnim() { }
    setScaleMul() { }
    setNameVisible(v) { if (this.nameTag) this.nameTag.visible = !!v; }
    flash() { this.timers.flash = 0.14; }
    setPose(name) { if (name === 'stagger') { this.timers.stagger = Math.max(this.timers.stagger || 0, 0.15); this.durs.stagger = this.durs.stagger || 0.6; } }
    trigger(k, dur) { const d = dur == null ? 0.6 : dur; this.timers[k] = d; this.durs[k] = d; }
    stop(k) { this.timers[k] = 0; }
    on(n) { return (this.timers[n] || 0) > 0; }
    _k(n) { const d = this.durs[n] || 1; return clamp(1 - (this.timers[n] || 0) / d, 0, 1); }
    emit(type, data) { if (this.opts.onEvent) this.opts.onEvent(type, data, this); }
    wpos(obj, out) { return (obj || this.root).getWorldPosition(out || V3()); }
    tick(dt) { this.t += dt; for (const k in this.timers) if (this.timers[k] > 0) this.timers[k] = Math.max(0, this.timers[k] - dt); }
    turn(dt) { const dy = angD(this.yaw, this.targetYaw), mx = this.turnRate * dt, st = clamp(dy, -mx, mx); this.yaw += st; this.yawRate += (st / Math.max(dt, 1e-4) - this.yawRate) * Math.min(1, dt * 6); this.model.rotation.y = this.yaw; }
    nameTagAt(name, color, y) { this.nameTag = G.makeNameTag ? G.makeNameTag(name, color) : null; if (this.nameTag) { this.nameTag.position.y = y; this.root.add(this.nameTag); this.nameTag.visible = false; this.tagY = y; } }
    applyFlash(col) {
      const f = this.timers.flash > 0; if (f === this._fl || this.holo) return; this._fl = f;
      for (const m of this.mats) if (!m.userData.glow) { if (f) { m.emissive.set(col || '#b070ff'); m.emissiveIntensity = 0.55; } else { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; } }
    }
    setGhost(a) { // translucent real body (Screen Clones reposition)
      a = clamp(a, 0, 1); if (Math.abs(a - this.ghost) < 0.01 || this.holo) return; this.ghost = a; const g = a < 0.999;
      for (const m of this.mats.concat(this.basic)) {
        const tr = GHOST_TR && m.isMeshStandardMaterial ? true : g || !!m.userData.baseTr; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }   // [B] ?ghosttr keeps lit materials transparent (opacity 1 = invisible change)
        m.opacity = (m.userData.baseOp == null ? 1 : m.userData.baseOp) * a; m.depthWrite = !g && (m.userData.baseTr ? false : true);
      }
    }
    dispose() {
      for (const s of this.screens) s.dispose();
      this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isSprite && o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      for (const m of this.mats) m.dispose(); for (const m of this.basic) m.dispose();
      if (this.root.parent) this.root.parent.remove(this.root);
    }
  }

  // ================================================================== TVManRig
  const SKILL_TIMERS = ['pulseCharge', 'pulseFire', 'distort', 'deploy', 'coreCharge', 'coreRelease', 'impactRaise', 'impactSlam', 'clones', 'transmitRaise', 'transmit', 'transition', 'flinch', 'stagger', 'recover', 'vent', 'hit', 'roar'];
  const SUB_MODE = { face: 'eyes', eyes: 'eyes', static: 'static', pstatic: 'pstatic', alert: 'alert', overload: 'pstatic', countdown: 'count', count: 'count', off: 'off', text: 'eyes', target: 'target' };
  class TVManRig extends RigBase {
    constructor(opts) {
      super(opts); opts = this.opts;
      this.name = opts.name || 'TV MAN'; this.turnRate = opts.turnRate || 1.5;
      this.tails = []; this.spikes = []; this.cur = {}; this.ph = 0; this.prevS = 0; this.kneelK = 0; this.fallK = 0; this.defT = null; this.glowK = 1;
      this.mood = 0; this.exposed = false; this.lookYaw = null; this.screenMode = 'face';
      this.screen = new TVScreen(160, 120, { fps: this.holo ? 10 : 15 }); this.sub = new TVScreen(48, 36, { small: true, fps: 10 }); this.screens.push(this.screen, this.sub);
      this._build();
      if (!this.holo) this.nameTagAt(this.name, opts.tagColor || '#c070ff', 9.45);
    }
    _build() {
      const M = this.M = {
        Bk: this.mat('#141419', { metal: 0.55, rough: 0.42 }), Gr: this.mat('#2c2c37', { metal: 0.62, rough: 0.34 }), Gr2: this.mat('#3a3a48', { metal: 0.6, rough: 0.32 }),
        Jt: this.mat('#0b0b0e', { metal: 0.3, rough: 0.75 }), St: this.mat('#6c7182', { metal: 0.85, rough: 0.28 }),
        Coat: this.mat('#1b1622', { metal: 0.05, rough: 0.88 }), CoatIn: this.mat('#2a1838', { metal: 0.05, rough: 0.9 }),
        TV: this.mat('#2e2a33', { metal: 0.25, rough: 0.48 }), TV2: this.mat('#232029', { metal: 0.25, rough: 0.5 }), Bez: this.mat('#17151b', { metal: 0.4, rough: 0.22 }),
        P: this.mat('#2a0650', { emissive: '#9b3dff', ei: 1.8, metal: 0, rough: 0.5, glow: true }),
        SP: this.mat('#3a0a6a', { emissive: '#b45cff', ei: 2.2, metal: 0.1, rough: 0.3, glow: true }),
        CORE: this.mat('#4a0a80', { emissive: '#c070ff', ei: 2.5, metal: 0, rough: 0.4, glow: true }),
        AN: this.mat('#3a0a6a', { emissive: '#c070ff', ei: 1.0, metal: 0, rough: 0.4, glow: true })
      };
      M.SG = this.holo ? this.mat('', { glow: true }) : this.bmat('#9a4cff', 0.28); // spike glow shells (additive)
      M.CG = this.holo ? this.mat('', { glow: true }) : this.bmat('#c070ff', 0.0); // core blaze shell
      M.AG = this.holo ? this.mat('', { glow: true }) : this.bmat('#d9a0ff', 0.0); // antenna glow balls
      const { Bk, Gr, Gr2, Jt, St, Coat, CoatIn, TV, TV2, Bez, P, SP, CORE, AN } = M;
      const hips = this.bone('hips', null, 0, 3.3, 0), torso = this.bone('torso', hips, 0, 3.75, 0);
      const neck = this.bone('neck', torso, 0, 6.0, -0.05), head = this.bone('head', neck, 0, 6.2, 0);
      // ---------------- legs
      for (const s of [1, -1]) {
        const sd = s > 0 ? 'L' : 'R', leg = this.bone('leg' + sd, hips, s * 0.72, 3.25, 0), knee = this.bone('knee' + sd, leg, s * 0.76, 1.85, 0.08), ank = this.bone('ankle' + sd, knee, s * 0.78, 0.52, 0.02);
        this.cyl(leg, 0.4, 0.4, 0.5, Jt, s * 0.8, 3.22, 0, 0, 0, H);
        this.box(leg, 0.8, 1.35, 0.85, Bk, s * 0.74, 2.55, 0); this.box(leg, 0.84, 1.0, 0.18, Gr, s * 0.74, 2.62, 0.48); this.box(leg, 0.14, 1.05, 0.75, Gr2, s * 1.15, 2.6, 0);
        this.box(leg, 0.05, 0.8, 0.05, P, s * 1.23, 2.6, 0.36); this.box(leg, 0.6, 0.12, 0.2, Jt, s * 0.74, 2.15, 0.56); this.cyl(leg, 0.06, 0.06, 1.1, St, s * 0.42, 2.55, -0.45);
        this.cyl(knee, 0.36, 0.36, 0.72, Jt, s * 0.76, 1.86, 0.05, 0, 0, H); this.box(knee, 0.62, 0.55, 0.3, Gr2, s * 0.76, 1.92, 0.5, -0.2);
        this.box(knee, 0.72, 1.2, 0.75, Bk, s * 0.77, 1.2, 0.04); this.box(knee, 0.78, 1.05, 0.2, Gr, s * 0.77, 1.25, 0.45); this.box(knee, 0.06, 0.7, 0.05, P, s * 0.77, 1.25, 0.56);
        this.cyl(knee, 0.07, 0.07, 1.05, St, s * 0.77, 1.25, -0.46); this.box(knee, 0.5, 0.55, 0.25, Gr, s * 0.77, 1.5, -0.42); this.box(knee, 0.16, 0.9, 0.6, Gr2, s * 1.16, 1.2, 0.02);
        this.box(ank, 0.92, 0.42, 1.55, Bk, s * 0.78, 0.21, 0.28); this.box(ank, 0.96, 0.25, 0.52, Gr, s * 0.78, 0.33, 0.95, 0.25); this.box(ank, 0.72, 0.36, 0.36, Gr, s * 0.78, 0.25, -0.5);
        this.box(ank, 0.42, 0.05, 0.05, P, s * 0.78, 0.45, 1.16); this.cyl(ank, 0.3, 0.3, 0.6, Jt, s * 0.78, 0.55, 0.02, 0, 0, H);
      }
      // ---------------- pelvis + belt
      this.box(hips, 1.95, 0.7, 1.25, Gr, 0, 3.35, 0); this.box(hips, 2.1, 0.22, 1.35, Bk, 0, 3.66, 0); this.box(hips, 0.42, 0.26, 0.06, P, 0, 3.64, 0.69);
      this.box(hips, 0.72, 0.62, 0.22, Bk, 0, 3.05, 0.58); for (const s of [1, -1]) this.box(hips, 0.4, 0.5, 0.2, Gr2, s * 0.85, 3.3, 0.62, 0, s * 0.3, 0);
      // ---------------- coat tails (own two-segment bones, spring sway)
      const tail = (name, kind, s, px, pz, w, l1, l2, ax) => {
        const b1 = this.bone(name + '1', hips, px, 3.72, pz), b2 = this.bone(name + '2', b1, px, 3.72 - l1, pz);
        const T = 0.085, wx = ax === 'x' ? w : T, wz = ax === 'x' ? T : w, wx2 = ax === 'x' ? w * 1.12 : T, wz2 = ax === 'x' ? T : w * 1.12;
        this.box(b1, wx, l1 + 0.04, wz, Coat, px, 3.72 - l1 / 2, pz); this.box(b2, wx2, l2, wz2, Coat, px, 3.72 - l1 - l2 / 2, pz);
        this.box(b1, ax === 'x' ? 0.05 : T + 0.02, l1, ax === 'x' ? T + 0.02 : 0.05, CoatIn, px, 3.72 - l1 / 2, pz); // seam
        this.box(b2, ax === 'x' ? wx2 : T + 0.02, 0.06, ax === 'x' ? T + 0.02 : wz2, P, px, 3.72 - l1 - l2 + 0.05, pz);   // glowing hem
        const o = { b1, b2, kind, s, a1: { x: 0, z: 0 }, v1: { x: 0, z: 0 }, a2: { x: 0, z: 0 }, v2: { x: 0, z: 0 } }; this.tails.push(o); return o;
      };
      for (const s of [1, -1]) {
        const sd = s > 0 ? 'L' : 'R';
        tail('coatBack' + sd, 'back', s, s * 0.6, -0.8, 1.18, 1.45, 1.32, 'x');
        tail('coatSide' + sd, 'side', s, s * 1.3, -0.08, 1.3, 1.4, 1.25, 'z');
        tail('coatFront' + sd, 'front', s, s * 1.08, 0.66, 0.5, 1.25, 0.95, 'x');
      }
      // ---------------- torso: abdomen bands, chest, core with doors
      this.cyl(torso, 0.75, 0.85, 0.5, Jt, 0, 3.92, 0); this.box(torso, 1.9, 0.32, 1.2, Gr, 0, 4.18, 0.05); this.box(torso, 2.0, 0.3, 1.25, Bk, 0, 4.5, 0.05);
      for (const x of [-0.55, 0, 0.55]) this.box(torso, 0.4, 0.2, 0.08, Gr2, x, 4.18, 0.67);
      this.box(torso, 2.6, 1.45, 1.5, Bk, 0, 5.2, 0); this.box(torso, 2.9, 0.55, 1.55, Gr, 0, 5.75, 0.02); this.box(torso, 2.95, 0.08, 1.58, P, 0, 5.48, 0.02);
      for (const s of [1, -1]) {
        this.box(torso, 1.05, 0.75, 0.25, Gr2, s * 0.74, 5.28, 0.78, 0, s * 0.22, 0); this.box(torso, 0.9, 0.05, 0.05, P, s * 0.74, 4.92, 0.88, 0, s * 0.22, 0);
        this.box(torso, 0.05, 0.9, 0.05, P, s * 1.32, 5.15, 0.45); for (let i = 0; i < 3; i++) this.box(torso, 0.08, 0.1, 0.8, Jt, s * 1.31, 4.75 + i * 0.2, -0.1);
        this.tube(torso, [[s * 1.15, 5.5, 0.55], [s * 0.8, 6.0, 0.2], [s * 0.35, 6.12, -0.25]], 0.07, Jt);
        this.tube(torso, [[s * 1.2, 4.6, -0.6], [s * 1.0, 5.6, -0.95], [s * 0.4, 6.1, -0.55]], 0.06, P);
      }
      this.box(torso, 2.4, 1.6, 0.25, Gr, 0, 5.1, -0.82); this.box(torso, 0.4, 1.9, 0.3, Jt, 0, 5.0, -0.95);
      this.cyl(torso, 0.56, 0.56, 0.12, Jt, 0, 4.85, 0.74, H, 0, 0, 20);
      const ringG = this.add(torso, new THREE.TorusGeometry(0.47, 0.1, 10, 28), Gr2, 0, 4.85, 0.82);
      this.parts = { ringG };
      this.parts.core = this.sph(torso, 0.3, CORE, 0, 4.85, 0.84, 18, 14);
      this.parts.coreGlow = this.sph(torso, 0.62, M.CG, 0, 4.85, 0.9, 16, 12);
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; this.box(torso, 0.06, 0.16, 0.06, P, Math.cos(a) * 0.47, 4.85 + Math.sin(a) * 0.47, 0.94, 0, 0, a); }
      const dL = this.bone('doorL', torso, 0.5, 4.85, 0.95), dR = this.bone('doorR', torso, -0.5, 4.85, 0.95);
      this.box(dL, 0.5, 1.0, 0.1, Gr, 0.25, 4.85, 0.95); this.box(dL, 0.04, 0.85, 0.04, P, 0.02, 4.85, 1.0); this.box(dL, 0.3, 0.12, 0.05, Gr2, 0.28, 5.15, 1.02);
      this.box(dR, 0.5, 1.0, 0.1, Gr, -0.25, 4.85, 0.95); this.box(dR, 0.04, 0.85, 0.04, P, -0.02, 4.85, 1.0); this.box(dR, 0.3, 0.12, 0.05, Gr2, -0.28, 4.55, 1.02);
      // ---------------- coat body: back, sides, lapels (front stays open: the core shows), mantle, high collar
      this.box(torso, 2.85, 2.4, 0.1, Coat, 0, 4.95, -1.0); this.box(torso, 2.86, 0.06, 0.12, P, 0, 3.78, -1.0);
      for (const s of [1, -1]) {
        this.box(torso, 0.1, 2.35, 1.6, Coat, s * 1.42, 4.95, -0.12);
        this.box(torso, 0.55, 2.2, 0.1, Coat, s * 1.12, 4.95, 0.8, 0, 0, s * 0.04); this.box(torso, 0.05, 2.15, 0.12, P, s * 0.84, 4.95, 0.82, 0, 0, s * 0.04);
        this.box(torso, 0.55, 0.9, 0.1, CoatIn, s * 0.98, 5.75, 0.88, -0.2, s * 0.35, 0);
        this.box(torso, 0.12, 0.85, 0.85, Coat, s * 1.05, 6.12, -0.48, 0, s * 0.25, -s * 0.22);
      }
      this.box(torso, 2.3, 0.9, 0.12, Coat, 0, 6.08, -1.02, -0.32); this.box(torso, 2.3, 0.06, 0.14, P, 0, 6.5, -1.17, -0.32);
      // ---------------- purple energy spikes on the back (pierce the coat)
      const spike = (base, dir, len, r) => {
        const g = this.grp(torso, base[0], base[1], base[2]); g.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(dir[0], dir[1], dir[2]).normalize());
        const sock = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.7, r * 2, 0.28, 8), Jt); sock.position.y = 0.05; g.add(sock);
        const cg = new THREE.ConeGeometry(r, len, 5); cg.translate(0, len / 2 + 0.12, 0); g.add(new THREE.Mesh(cg, SP));
        const gg = new THREE.ConeGeometry(r * 2.0, len * 1.14, 5); gg.translate(0, len * 0.5 + 0.08, 0); g.add(new THREE.Mesh(gg, M.SG));
        this.spikes.push({ g, ph: Math.random() * 6 });
      };
      spike([0, 5.35, -1.02], [0, 0.75, -0.66], 2.0, 0.2);
      for (const s of [1, -1]) {
        spike([s * 0.55, 5.68, -1.0], [s * 0.45, 0.8, -0.4], 1.6, 0.17);
        spike([s * 0.98, 5.05, -0.98], [s * 0.8, 0.45, -0.45], 1.35, 0.15);
        spike([s * 0.5, 4.45, -1.02], [s * 0.5, 0.12, -0.85], 1.05, 0.13);
      }
      spike([0, 4.25, -1.02], [0, -0.15, -1], 0.75, 0.12);
      // ---------------- neck + CRT TV head
      this.cyl(neck, 0.42, 0.5, 0.42, Jt, 0, 6.05, -0.05); for (const s of [1, -1]) this.rod(neck, [s * 0.32, 5.85, 0.1], [s * 0.26, 6.3, 0.05], 0.06, St);
      this.tube(neck, [[0, 6.1, -0.45], [0, 6.4, -0.95], [0, 6.75, -1.1]], 0.09, Jt);
      const HY = 7.05, SY = 7.12;
      this.box(head, 2.34, 1.94, 0.4, TV, 0, HY, 0.62);
      this.add(head, bezelGeo(2.22, 1.68, 0.3, 1.86, 1.38, 0.2, 0.1), Bez, 0, SY, 0.8);
      this.box(head, 1.96, 1.46, 0.05, Jt, 0, SY, 0.82);
      this.parts.screen = this.screenMesh(head, this.screen, 1.9, 1.42, 0.1, 0, SY, 0.84);
      this.box(head, 2.22, 1.7, 0.55, TV, 0, HY, 0.15); this.box(head, 1.9, 1.42, 0.5, TV2, 0, HY - 0.02, -0.35); this.box(head, 1.45, 1.1, 0.42, TV, 0, HY - 0.04, -0.78);
      this.cyl(head, 0.42, 0.3, 0.45, Bk, 0, HY, -1.15, H, 0, 0, 14); this.cyl(head, 0.24, 0.24, 0.06, P, 0, HY, -1.4, H, 0, 0, 14);
      for (let i = 0; i < 6; i++) for (const s of [1, -1]) this.box(head, 0.04, 0.07, 0.44, Jt, s * 1.115, 6.62 + i * 0.17, 0.15);
      for (let i = 0; i < 5; i++) this.box(head, 1.4, 0.035, 0.06, Jt, 0, HY + 0.73, -0.55 - i * 0.11);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) this.box(head, 0.05, 0.07, 0.07, Jt, 1.18, 6.6 + i * 0.13, 0.5 + j * 0.12); // speaker grille
      for (const [y, a] of [[7.42, 0.4], [6.98, -0.9]]) { this.cyl(head, 0.13, 0.13, 0.1, Gr2, -1.21, y, 0.62, 0, 0, H, 14); this.box(head, 0.03, 0.18, 0.04, P, -1.27, y, 0.62, a, 0, 0); }
      for (const s of [1, -1]) for (const t of [1, -1]) this.cyl(head, 0.05, 0.05, 0.05, St, s * 1.02, SY + t * 0.75, 0.94, H, 0, 0, 8);
      this.box(head, 0.7, 0.09, 0.05, Gr2, 0.55, 6.18, 0.84); for (let i = 0; i < 3; i++) this.box(head, 0.07, 0.07, 0.05, P, -0.75 + i * 0.16, 6.18, 0.84);
      this.box(head, 1.2, 0.1, 0.26, Gr2, 0, 8.06, 0.42);
      this.parts.ant = [];
      for (const s of [1, -1]) {
        this.sph(head, 0.22, Gr2, s * 0.25, 8.02, -0.2, 12, 8);
        const a = [s * 0.25, 8.12, -0.2], d = V3(s * 0.45, 0.85, -0.2).normalize(), L = 0.72, b = [a[0] + d.x * L, a[1] + d.y * L, a[2] + d.z * L];
        this.rod(head, a, b, 0.03, St); this.rod(head, a, [a[0] + d.x * 0.3, a[1] + d.y * 0.3, a[2] + d.z * 0.3], 0.055, Jt);
        this.sph(head, 0.07, AN, b[0], b[1], b[2], 10, 8); this.parts.ant.push(this.sph(head, 0.2, M.AG, b[0], b[1], b[2], 10, 8));
      }
      this.rod(head, [0, 8.0, -0.6], [0, 8.42, -0.78], 0.025, St); this.sph(head, 0.05, AN, 0, 8.43, -0.79, 8, 6);
      // ---------------- arms (pauldrons with screens, coat sleeves, armoured forearms with screens, fists)
      this.parts.subScreens = [];
      for (const s of [1, -1]) {
        const sd = s > 0 ? 'L' : 'R';
        const pad = this.bone('pad' + sd, torso, s * 1.62, 5.7, 0), sh = this.bone('sh' + sd, torso, s * 1.62, 5.7, 0);
        const elb = this.bone('elb' + sd, sh, s * 1.85, 4.15, 0.05), wr = this.bone('wrist' + sd, elb, s * 1.9, 2.8, 0.12), fg = this.bone('fg' + sd, wr, s * 1.92, 2.3, 0.15);
        this.box(pad, 1.25, 0.5, 1.35, Gr, s * 1.95, 6.05, 0, 0, 0, -s * 0.28); this.box(pad, 1.15, 0.32, 1.25, Bk, s * 2.12, 5.68, 0, 0, 0, -s * 0.45);
        this.box(pad, 0.08, 0.06, 1.3, P, s * 2.6, 5.5, 0, 0, 0, -s * 0.45); this.box(pad, 0.9, 0.12, 1.0, Gr2, s * 1.9, 6.33, 0, 0, 0, -s * 0.28);
        this.box(pad, 0.66, 0.52, 0.12, Jt, s * 2.02, 5.82, 0.72); this.parts.subScreens.push(this.screenMesh(pad, this.sub, 0.54, 0.4, 0, s * 2.02, 5.82, 0.79));
        this.cyl(pad, 0.025, 0.025, 0.5, St, s * 1.7, 6.55, -0.4); this.sph(pad, 0.04, AN, s * 1.7, 6.8, -0.4, 8, 6);
        this.sph(sh, 0.42, Jt, s * 1.65, 5.65, 0); this.box(sh, 0.88, 1.5, 0.88, Coat, s * 1.78, 4.95, 0); this.box(sh, 0.9, 0.06, 0.9, P, s * 1.78, 4.25, 0);
        this.cyl(elb, 0.34, 0.34, 0.72, Jt, s * 1.85, 4.15, 0.05, 0, 0, H); this.box(elb, 0.5, 0.5, 0.3, Gr2, s * 1.85, 4.2, -0.36);
        this.box(elb, 0.82, 1.3, 0.86, Bk, s * 1.88, 3.45, 0.08); this.box(elb, 0.14, 1.15, 0.8, Gr, s * 2.3, 3.5, 0.08); this.box(elb, 0.86, 0.16, 0.9, Gr2, s * 1.88, 2.9, 0.08);
        this.box(elb, 0.06, 0.46, 0.6, Jt, s * 2.38, 3.62, 0.08); this.parts.subScreens.push(this.screenMesh(elb, this.sub, 0.5, 0.36, 0, s * 2.415, 3.62, 0.08, s * H));
        this.box(elb, 0.05, 0.9, 0.05, P, s * 1.88, 3.45, 0.52); this.cyl(elb, 0.06, 0.06, 1.1, St, s * 1.45, 3.45, 0.38);
        this.box(wr, 0.66, 0.55, 0.72, Bk, s * 1.92, 2.55, 0.15); this.box(wr, 0.7, 0.24, 0.36, Gr2, s * 1.94, 2.5, 0.5); this.box(wr, 0.12, 0.4, 0.5, Gr, s * 2.27, 2.58, 0.15);
        for (let i = 0; i < 4; i++) this.box(fg, 0.17, 0.46, 0.16, Jt, s * 1.85, 2.08, -0.12 + i * 0.17);
        this.box(fg, 0.2, 0.34, 0.2, Gr, s * 1.7, 2.3, 0.46);
        this.parts['hand' + sd] = this.grp(fg, s * 1.92, 2.15, 0.15);
      }
      this.parts.footL = this.grp(this.bones.ankleL, 0.78, 0.05, 0.3); this.parts.footR = this.grp(this.bones.ankleR, -0.78, 0.05, 0.3);
      // the head screen glow (soft additive plane in front of the screen: bloom-like halo)
      this.parts.halo = this.add(head, new THREE.PlaneGeometry(2.6, 2.1), this.holo ? this.mat('', { glow: true }) : (M.HL = this.bmat('#a070ff', 0.08)), 0, SY, 0.99);
    }
    // ---------------------------------------------------------------- public helpers
    setScreen(mode, text) { this.screenMode = mode; if (mode === 'countdown' && text != null) { const n = parseFloat(text); if (!isNaN(n) && this.countMax) this.screen.frac = n / this.countMax; } this.screen.set(mode, text); }
    setCountdown(n, max) { this.countMax = max || this.countMax || n; this.screen.frac = clamp(n / this.countMax, 0, 1); this.screenMode = 'countdown'; this.screen.set('countdown', String(Math.max(0, Math.ceil(n)))); }
    glitch(t) { this.screen.glitch(t); this.sub.glitch(t); this.jitT = Math.max(this.jitT || 0, Math.min(t, 0.6)); }
    corePos() { return this.wpos(this.parts.core); }
    headPos() { return this.wpos(this.parts.screen).add(V3(0, 0, 0)); }
    screenPos() { return this.wpos(this.parts.screen); }
    antennaPos(i) { return this.wpos(this.parts.ant[i || 0]); }
    handPos(side) { return this.wpos(this.parts[side === 'R' ? 'handR' : 'handL']); }
    footPos(side) { return this.wpos(this.parts[side === 'R' ? 'footR' : 'footL']); }
    spikePos(i) { const s = this.spikes[(i || 0) % this.spikes.length]; return s.g.localToWorld(V3(0, 1.2, 0)); }
    // ---------------------------------------------------------------- per-frame pose (procedural, heavy)
    _pose(dt) {
      const on = n => this.on(n), k = n => this._k(n), t = this.t, b = this.bones;
      const P = { hipsY: 0, hipsX: 0, tX: 0.04, tY: 0, tZ: 0, legL: 0, legR: 0, kneeL: 0.06, kneeR: 0.06, shLx: 0.06, shRx: 0.06, outL: 0.1, outR: 0.1, elbL: -0.22, elbR: -0.22, curl: 0.9, headX: 0, headY: 0, headZ: 0, doors: 0, flare: 0, ant: 0, core: 0 };
      const sp = this.speed, w = clamp(sp / 2.2, 0, 1.4), busy = this.defT != null;
      if (w > 0.04 && !busy && this.kneelK < 0.2) { // heavy walk: long stride, deep bob, torso roll, arms counter-swing
        this.ph += dt * (1.35 + sp * 0.75); const s = Math.sin(this.ph), wm = Math.min(1, w);
        P.legL = s * 0.38 * wm; P.legR = -P.legL; P.kneeL = 0.08 + Math.max(0, s) * 0.75 * wm; P.kneeR = 0.08 + Math.max(0, -s) * 0.75 * wm;
        P.hipsY = -Math.abs(Math.cos(this.ph)) * 0.16 * wm; P.tZ = s * 0.045 * w; P.tX = 0.09 * wm; P.shLx = -s * 0.26 * w + 0.05; P.shRx = s * 0.26 * w + 0.05; P.headX = Math.abs(Math.cos(this.ph)) * 0.04;
        if (Math.sign(s) !== Math.sign(this.prevS) && this.prevS !== 0) this.emit('step', s > 0 ? 'R' : 'L');
        this.prevS = s;
      } else if (Math.abs(this.yawRate) > 0.35 && !busy && this.kneelK < 0.2) { // turning on the spot: shuffle steps
        this.ph += dt * 4.2; const s = Math.sin(this.ph); P.legL = -Math.max(0, s) * 0.18; P.kneeL = 0.06 + Math.max(0, s) * 0.45; P.legR = -Math.max(0, -s) * 0.18; P.kneeR = 0.06 + Math.max(0, -s) * 0.45; P.hipsY = -0.05;
        if (Math.sign(s) !== Math.sign(this.prevS) && this.prevS !== 0) this.emit('step', s > 0 ? 'R' : 'L');
        this.prevS = s;
      } else { // idle: breathing, slow head tilt, shoulders rise
        this.prevS = 0; const br = Math.sin(t * 1.15);
        P.tX += br * 0.018; P.shLx += br * 0.03; P.shRx += br * 0.03; P.outL += br * 0.02; P.outR += br * 0.02; P.hipsY += br * 0.015;
        P.headZ = Math.sin(t * 0.47) * 0.07; P.headY = Math.sin(t * 0.31) * 0.12; P.headX = Math.sin(t * 0.6) * 0.03; P.curl = 0.85 + Math.sin(t * 0.7) * 0.1;
      }
      P.tY = clamp(angD(this.yaw, this.lookYaw != null ? this.lookYaw : this.targetYaw), -0.6, 0.6) * 0.75; // the torso leads the turn
      // ---- skills
      if (on('pulseCharge')) { const e = k('pulseCharge'); Object.assign(P, { tX: -0.12, headX: -0.3 - e * 0.1, outL: 0.55, outR: 0.55, shLx: 0.25, shRx: 0.25, elbL: -0.45, elbR: -0.45, curl: -0.6, flare: e * 0.7, hipsY: -0.08 }); P.headZ = Math.sin(t * 30) * 0.03 * e; }
      if (on('pulseFire')) { const e = ease(Math.min(1, k('pulseFire') * 3)); Object.assign(P, { tX: lerp(-0.12, 0.16, e), headX: lerp(-0.4, 0.28, e), outL: 0.95, outR: 0.95, shLx: 0.3, shRx: 0.3, elbL: -0.15, elbR: -0.15, curl: -1, flare: 1, hipsY: -0.14 }); }
      if (on('distort')) Object.assign(P, { tX: 0.1, shLx: -1.25, shRx: -1.25, outL: 0.7, outR: 0.7, elbL: -0.2, elbR: -0.2, curl: -1.1, headZ: Math.sin(t * 21) * 0.1, headX: 0.12, flare: 0.5 });
      if (on('deploy')) { const e = smooth(Math.min(1, k('deploy') * 2.5)); Object.assign(P, { tX: -0.12, shLx: -0.25, shRx: -0.25, outL: 1.65 * e + 0.1, outR: 1.65 * e + 0.1, elbL: -0.55, elbR: -0.55, curl: -0.9, headX: -0.22, flare: 0.6 }); }
      if (on('coreCharge')) { const e = k('coreCharge'); Object.assign(P, { tX: -0.25, headX: -0.35, outL: 0.65, outR: 0.65, shLx: 0.55, shRx: 0.55, elbL: -0.95, elbR: -0.95, curl: 1.2, doors: 1, core: 0.4 + e * 0.6, flare: 0.4 + e * 0.6, kneeL: 0.25, kneeR: 0.25, hipsY: -0.15 }); P.tZ = Math.sin(t * 40) * 0.012 * e; }
      if (on('coreRelease')) Object.assign(P, { tX: 0.22, outL: 1.1, outR: 1.1, shLx: -0.25, shRx: -0.25, elbL: -0.1, elbR: -0.1, curl: -1.1, doors: 1, core: 1, flare: 1, headX: 0.1 });
      if (on('vent')) Object.assign(P, { tX: 0.2, doors: 1, curl: 0.4, headX: 0.25, outL: 0.25, outR: 0.25, kneeL: 0.2, kneeR: 0.2, hipsY: -0.1 });
      if (on('impactRaise')) { const e = smooth(Math.min(1, k('impactRaise') * 1.8)); Object.assign(P, { shLx: -2.9 * e, shRx: -2.9 * e, outL: 0.22, outR: 0.22, elbL: -0.75 * e - 0.2, elbR: -0.75 * e - 0.2, tX: -0.22 * e, curl: 1.4, hipsY: 0.04, headX: -0.15 * e, legL: -0.1, kneeL: 0.15 }); }
      if (on('impactSlam')) { const e = ease(Math.min(1, k('impactSlam') * 3)); Object.assign(P, { shLx: lerp(-2.9, -1.05, e), shRx: lerp(-2.9, -1.05, e), outL: 0.15, outR: 0.15, elbL: lerp(-0.95, -0.1, e), elbR: lerp(-0.95, -0.1, e), tX: lerp(-0.22, 0.78, e), hipsY: -0.85 * e, kneeL: 0.95 * e, kneeR: 0.95 * e, legL: -0.55 * e, legR: -0.45 * e, curl: 1.4, headX: 0.2 }); }
      if (on('clones')) Object.assign(P, { shLx: -1.35, shRx: -1.35, outL: -0.32, outR: -0.32, elbL: -0.95, elbR: -0.95, curl: -0.4, tX: 0.08, headX: -0.12, flare: 0.5 });
      if (on('transmitRaise')) { const e = smooth(k('transmitRaise')); Object.assign(P, { shLx: -2.55 * e, shRx: -2.55 * e, outL: 0.6 * e, outR: 0.6 * e, elbL: -0.15, elbR: -0.15, curl: -1, headX: -0.35 * e, tX: -0.18 * e, flare: e, ant: e }); }
      if (on('transmit')) { const j = Math.sin(t * 34) * 0.02; Object.assign(P, { shLx: -2.55 + j, shRx: -2.55 - j, outL: 0.6, outR: 0.6, elbL: -0.15, elbR: -0.15, curl: -1.1, headX: -0.35, tX: -0.18 + j, flare: 1, ant: 1, hipsY: -0.06 }); P.headZ = j * 2; }
      if (on('transition')) { const e = k('transition'), sh = Math.sin(t * 25) * 0.15 * (1 - e * 0.5); Object.assign(P, { tX: -0.3, headX: -0.5, headZ: sh, outL: 1.2, outR: 1.2, shLx: 0.35, shRx: 0.35, elbL: -0.5, elbR: -0.5, curl: 1.4, flare: 1, ant: 0.6, hipsY: -0.12, doors: e > 0.5 ? 1 : 0 }); }
      if (on('roar')) Object.assign(P, { tX: -0.28, headX: -0.45, outL: 1.0, outR: 1.0, curl: 1.3, flare: 1 });
      if (on('hit')) { P.tX -= 0.1 * Math.sin(k('hit') * PI); P.headX -= 0.12 * Math.sin(k('hit') * PI); }
      if (on('flinch')) { const e = Math.sin(k('flinch') * PI); P.tX -= 0.28 * e; P.headX -= 0.25 * e; P.outL += 0.3 * e; P.outR += 0.3 * e; P.hipsY -= 0.08 * e; }
      if (on('stagger')) { P.tX = -0.22 + Math.sin(t * 15) * 0.06; P.outL = 0.45; P.outR = 0.45; P.headZ = Math.sin(t * 11) * 0.12; }
      if (on('recover')) { P.tX += 0.12; P.headX += 0.12; P.curl = 0.5; }
      if (this.exposed) P.doors = 1;
      // ---- kneel (stun / defeat) and collapse blends
      const KN = { legL: -0.12, legR: -0.12, kneeL: 1.55, kneeR: 1.55, hipsY: -1.32, tX: 0.38, shLx: -0.35, shRx: -0.35, outL: 0.2, outR: 0.2, elbL: -0.35, elbR: -0.35, curl: 0.4, headX: 0.32, headZ: 0.08 };
      if (this.kneelK > 0.001) for (const key in KN) P[key] = lerp(P[key], KN[key], this.kneelK);
      const FL = { tX: 1.18, hipsX: 0.3, hipsY: -1.75, shLx: -1.45, shRx: -1.45, outL: 0.45, outR: 0.45, elbL: -0.25, elbR: -0.25, headX: 0.15, headZ: 0.25, curl: -0.4 };
      if (this.fallK > 0.001) for (const key in FL) P[key] = lerp(P[key], FL[key], this.fallK);
      // ---- smoothing (heavy) + electrical jitter while glitching
      const C = this.cur, fast = on('impactSlam') || on('pulseFire') || on('coreRelease') || on('flinch'), sm = Math.min(1, dt * (fast ? 13 : 6));
      for (const key in P) { if (C[key] == null) C[key] = P[key]; C[key] += (P[key] - C[key]) * sm; }
      this.jitT = Math.max(0, (this.jitT || 0) - dt);
      const J = this.jitT > 0 || on('transition') || (this.defT != null && this.defT < 2.6) ? () => (Math.random() - 0.5) * 0.08 : () => 0;
      b.hips.position.y = b.hips.userData.rest.y + C.hipsY; b.hips.rotation.x = C.hipsX;
      b.torso.rotation.set(C.tX + J(), C.tY, C.tZ + J());
      b.neck.rotation.set(C.headX * 0.3, C.headY * 0.3, 0);
      b.head.rotation.set(C.headX * 0.7 + J(), C.headY * 0.7, C.headZ + J());
      b.legL.rotation.x = C.legL; b.legR.rotation.x = C.legR; b.kneeL.rotation.x = C.kneeL; b.kneeR.rotation.x = C.kneeR;
      b.ankleL.rotation.x = -(C.legL + C.kneeL) * 0.9 + C.hipsX * -0.5; b.ankleR.rotation.x = -(C.legR + C.kneeR) * 0.9 + C.hipsX * -0.5;
      if (this.kneelK > 0.3) { b.ankleL.rotation.x = lerp(b.ankleL.rotation.x, 0.15, this.kneelK); b.ankleR.rotation.x = lerp(b.ankleR.rotation.x, 0.15, this.kneelK); }
      b.shL.rotation.set(C.shLx + J(), 0, C.outL); b.shR.rotation.set(C.shRx + J(), 0, -C.outR);
      b.padL.rotation.set(C.shLx * 0.18, 0, Math.max(0, C.outL) * 0.32); b.padR.rotation.set(C.shRx * 0.18, 0, -Math.max(0, C.outR) * 0.32);
      b.elbL.rotation.x = C.elbL; b.elbR.rotation.x = C.elbR;
      b.fgL.rotation.z = -C.curl * 0.85; b.fgR.rotation.z = C.curl * 0.85;
      b.doorL.rotation.y = C.doors * 1.75; b.doorR.rotation.y = -C.doors * 1.75;
      this._C = C;
    }
    // coat tails: spring–damper per segment, driven by speed, turning, steps, legs, kneeling
    _coat(dt) {
      const C = this._C, sp = this.speed, yr = clamp(this.yawRate, -2.5, 2.5), t = this.t, kn = this.kneelK;
      const step = Math.min(dt, 1 / 30), n = Math.max(1, Math.round(dt / step));
      for (let i = 0; i < this.tails.length; i++) {
        const T = this.tails[i], s = T.s, wind = Math.sin(t * 1.3 + i * 1.7) * 0.025 + Math.sin(t * 3.1 + i) * 0.01;
        const leg = s > 0 ? C.legL : C.legR;
        let tx = 0, tz = 0;
        if (T.kind === 'back') { tx = 0.06 + sp * 0.09 + kn * 1.05 + Math.max(0, leg) * 0.7 + C.tX * 0.1 + wind; tz = -yr * 0.12 + s * 0.04; }
        else if (T.kind === 'side') { tz = s * (0.07 + kn * 0.75 + Math.abs(yr) * 0.08) - yr * 0.16 + wind * s; tx = sp * 0.06 + Math.max(0, leg) * 0.3 + kn * 0.2; }
        else { tx = Math.min(0, leg) * 1.15 - kn * 1.1 - sp * 0.02 + wind; tz = s * (0.05 + kn * 0.3); }
        tx += this.fallK * (T.kind === 'front' ? -0.5 : 0.9);
        for (let j = 0; j < n; j++) {
          const h = dt / n;
          T.v1.x += ((tx - T.a1.x) * 32 - T.v1.x * 6.5) * h; T.v1.z += ((tz - T.a1.z) * 32 - T.v1.z * 6.5) * h; T.a1.x += T.v1.x * h; T.a1.z += T.v1.z * h;
          const t2x = tx * 0.35 - T.v1.x * 0.07, t2z = tz * 0.3 - T.v1.z * 0.07;
          T.v2.x += ((t2x - T.a2.x) * 24 - T.v2.x * 5) * h; T.v2.z += ((t2z - T.a2.z) * 24 - T.v2.z * 5) * h; T.a2.x += T.v2.x * h; T.a2.z += T.v2.z * h;
        }
        T.b1.rotation.set(T.a1.x, 0, T.a1.z); T.b2.rotation.set(T.a2.x, 0, T.a2.z);
      }
    }
    kick(m) { for (const T of this.tails) { T.v1.x += (T.kind === 'front' ? -1 : 1) * m * (0.6 + Math.random() * 0.4); T.v1.z += (Math.random() - 0.5) * m; } }
    _glow() {
      if (this.holo) return;
      const M = this.M, C = this._C, t = this.t, g = this.glowK, fl = this.on('transition') || (this.defT != null && this.defT < 1.6) ? (Math.random() < 0.3 ? 0.25 : 1) : 1;
      for (const s of this.spikes) s.g.scale.set(1, 1 + C.flare * 0.2 + (0.5 + 0.5 * Math.sin(t * 3 - s.ph)) * 0.03, 1);
      M.SP.emissiveIntensity = (1.3 + 0.8 * (0.5 + 0.5 * Math.sin(t * 3)) + C.flare * 2.6) * g * fl;
      M.SG.opacity = (0.16 + 0.12 * (0.5 + 0.5 * Math.sin(t * 3)) + C.flare * 0.3) * g * fl * this.ghost;
      M.P.emissiveIntensity = (1.5 + C.flare * 0.8) * g * fl;
      const ex = this.exposed ? 1 : 0;
      M.CORE.emissiveIntensity = (2.0 + C.core * 3.5 + ex * (2.2 + Math.sin(t * 12))) * Math.max(0.03, g) * fl;
      this.parts.core.scale.setScalar(1 + C.core * 0.16 + ex * 0.12 * Math.sin(t * 12));
      M.CG.opacity = clamp(C.core * 0.55 + C.doors * 0.12 + ex * (0.3 + 0.15 * Math.sin(t * 12)), 0, 0.85) * g * this.ghost;
      this.parts.coreGlow.scale.setScalar(0.8 + C.core * 0.5 + Math.random() * 0.08);
      M.AN.emissiveIntensity = (0.8 + C.ant * 4 * (0.7 + 0.3 * Math.sin(t * 20))) * g;
      M.AG.opacity = C.ant * (0.45 + 0.3 * Math.random()) * g * this.ghost;
      const sm = this.screen.mode, scr = sm === 'off' ? 0 : sm === 'alert' ? 0.1 : sm === 'overload' ? 0.08 : 0;
      M.HL.color.set(sm === 'alert' ? '#ff3040' : sm === 'countdown' ? '#c070ff' : '#a070ff'); M.HL.opacity = scr * (0.8 + Math.random() * 0.2) * this.ghost;
    }
    update(dt, speed) {
      this.tick(dt);
      this.speed += ((speed || 0) - this.speed) * Math.min(1, dt * 3.2);
      this.turn(dt); this.model.position.y = this.hover;
      // defeat: screen flickers → shrinks to a dot → off, spikes fade, kneel, then collapse forward
      if (this.defeated && this.defT == null) { this.defT = 0; this._dst = 0; this.emit('defeatStart'); }
      if (!this.defeated && this.defT != null) { this.defT = null; this.glowK = 1; this.fallK = 0; this.setScreen(this.screenMode === 'off' ? 'face' : this.screenMode); }
      const D = this.defT;
      if (D != null) {
        this.defT += dt;
        if (D < 1.6) { this.screen.glitch(0.2); if (Math.random() < dt * 5) this.screen.set(Math.random() < 0.5 ? 'static' : 'alert'); }
        if (D >= 1.6 && this._dst < 1) { this._dst = 1; this.screen.set('off'); this.sub.set('off'); this.emit('screenOff'); }
        if (D >= 4.2 && this._dst < 2) { this._dst = 2; this.emit('collapse'); this.kick(1.5); }
        this.glowK = D < 0.6 ? 1 : Math.max(0, 1 - (D - 0.6) / 3.0);
        this.fallK = smooth((D - 2.9) / 1.4);
      }
      const wantK = this.kneel || (D != null && D > 0.5) ? 1 : 0;
      this.kneelK += (wantK - this.kneelK) * Math.min(1, dt * (wantK ? 2.4 : 1.6));
      this._pose(dt); this._coat(dt); this._glow();
      // screens: eyes follow the look direction; small screens mirror the main mode
      const ly = this.lookYaw != null ? clamp(angD(this.yaw, this.lookYaw), -1, 1) : Math.sin(this.t * 0.4) * 0.4;
      this.screen.mood = this.mood; this.screen.eyeX = -ly; this.screen.eyeY = Math.sin(this.t * 0.7) * 0.2;
      if (D == null || this._dst < 1) this.sub.set(SUB_MODE[this.screen.mode] || 'eyes', this.screen.text); this.sub.frac = this.screen.frac; this.sub.eyeX = -ly;
      this.screen.update(dt); this.sub.update(dt);
      this.applyFlash('#b070ff');
      if (this.nameTag) this.nameTag.position.y = this.tagY + this.hover;
    }
  }

  // ================================================================== TVModuleRig (floating screen module, Screen Deployment)
  class TVModuleRig extends RigBase {
    constructor(opts) {
      super(opts); this.hover = this.opts.hover == null ? 3 : this.opts.hover; this.turnRate = 4; this.fallY = 0; this.fallV = 0;
      this.screen = new TVScreen(48, 36, { small: true, fps: 12 }); this.screens.push(this.screen);
      const M = this.M = { TV: this.mat('#2e2a33', { metal: 0.25, rough: 0.48 }), Bez: this.mat('#17151b', { metal: 0.4, rough: 0.22 }), Jt: this.mat('#0b0b0e', { metal: 0.3, rough: 0.75 }), St: this.mat('#6c7182', { metal: 0.85, rough: 0.28 }), P: this.mat('#2a0650', { emissive: '#9b3dff', ei: 2, metal: 0, rough: 0.5, glow: true }) };
      const body = this.body = this.bone('body', null, 0, 0, 0);
      this.box(body, 1.05, 0.82, 0.62, M.TV, 0, 0, -0.02); this.box(body, 0.78, 0.6, 0.38, M.TV, 0, -0.02, -0.5); this.cyl(body, 0.22, 0.16, 0.25, M.Jt, 0, -0.02, -0.78, H, 0, 0);
      this.add(body, bezelGeo(1.02, 0.8, 0.14, 0.84, 0.62, 0.09, 0.05), M.Bez, 0, 0, 0.28);
      this.box(body, 0.86, 0.64, 0.03, M.Jt, 0, 0, 0.29); this.parts = { screen: this.screenMesh(body, this.screen, 0.84, 0.62, 0.05, 0, 0, 0.3) };
      for (const s of [1, -1]) { this.rod(body, [s * 0.18, 0.4, -0.1], [s * 0.42, 0.95, -0.18], 0.02, M.St); this.sph(body, 0.045, M.P, s * 0.42, 0.95, -0.18, 8, 6); this.box(body, 0.08, 0.5, 0.4, M.Jt, s * 0.56, 0, -0.1); this.box(body, 0.03, 0.4, 0.04, M.P, s * 0.61, 0, 0.08); }
      this.cyl(body, 0.24, 0.14, 0.3, M.Jt, 0, -0.55, -0.05); this.parts.jet = this.cyl(body, 0.13, 0.04, 0.55, this.bmat('#c070ff', 0.7), 0, -0.95, -0.05, PI, 0, 0, 10);
      this.box(body, 1.08, 0.05, 0.64, M.P, 0, -0.42, -0.02);
      this.nameTagAt(this.opts.name || 'Màn hình vệ tinh', '#c070ff', 4.2);
    }
    muzzlePos() { return this.wpos(this.parts.screen).add(V3(0, 0, 0)); }
    screenPos() { return this.wpos(this.parts.screen); }
    update(dt) {
      this.tick(dt); this.turn(dt);
      if (this.defeated) { // dying: screen pops off, it tumbles to the floor
        if (!this._dead) { this._dead = true; this.screen.set('off'); this.fallY = this.hover; this.fallV = 0; this.emit('dead'); }
        this.fallV -= 14 * dt; this.fallY = Math.max(0.35, this.fallY + this.fallV * dt); this.model.position.y = this.fallY;
        this.body.rotation.x += dt * 4 * (this.fallY > 0.36 ? 1 : 0); this.body.rotation.z += dt * 2.5 * (this.fallY > 0.36 ? 1 : 0); this.parts.jet.visible = false;
      } else {
        this.model.position.y = this.hover + Math.sin(this.t * 2.2) * 0.14; this.body.rotation.z = Math.sin(this.t * 1.7) * 0.06; this.body.rotation.x = Math.sin(this.t * 1.3) * 0.04 + (this.on('fire') ? -0.25 : 0);
        this.screen.set(this.on('charge') ? 'target' : this.on('hit') ? 'static' : this.opts.mode || 'eyes');
        this.parts.jet.scale.set(1, 0.8 + Math.random() * 0.5, 1);
      }
      if (this.on('hit')) this.screen.glitch(0.2);
      this.screen.update(dt); this.applyFlash('#ff60c0');
      if (this.nameTag) this.nameTag.position.y = this.tagY + (this.defeated ? 0 : this.hover - 3);
    }
  }

  // ================================================================== TVRelayRig (relay antenna mast, Final Transmission)
  class TVRelayRig extends RigBase {
    constructor(opts) {
      super(opts); this.fall = 0; this.fallDir = Math.random() < 0.5 ? 1 : -1;
      this.screen = new TVScreen(48, 36, { small: true, fps: 12, mode: 'count' }); this.screens.push(this.screen);
      const M = this.M = { Bk: this.mat('#141419', { metal: 0.55, rough: 0.42 }), Gr: this.mat('#2c2c37', { metal: 0.62, rough: 0.34 }), St: this.mat('#6c7182', { metal: 0.85, rough: 0.28 }), P: this.mat('#2a0650', { emissive: '#b45cff', ei: 2.2, metal: 0, rough: 0.4, glow: true }) };
      const mast = this.mast = this.bone('mast', null, 0, 0, 0);
      for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; this.rod(mast, [Math.cos(a) * 1.1, 0.05, Math.sin(a) * 1.1], [0, 1.3, 0], 0.07, M.St); this.box(mast, 0.3, 0.12, 0.3, M.Bk, Math.cos(a) * 1.1, 0.06, Math.sin(a) * 1.1); }
      this.box(mast, 0.85, 0.75, 0.85, M.Bk, 0, 0.6, 0); this.box(mast, 0.86, 0.06, 0.86, M.P, 0, 0.98, 0);
      this.box(mast, 0.6, 0.46, 0.06, M.Gr, 0, 0.62, 0.45); this.parts = { screen: this.screenMesh(mast, this.screen, 0.5, 0.36, 0, 0, 0.62, 0.485) };
      this.cyl(mast, 0.16, 0.22, 3.6, M.Gr, 0, 2.8, 0, 0, 0, 0, 10);
      this.parts.rings = [];
      for (let i = 0; i < 4; i++) this.parts.rings.push(this.add(mast, new THREE.TorusGeometry(0.36 - i * 0.04, 0.045, 6, 20), M.P, 0, 1.6 + i * 0.85, 0, H, 0, 0));
      for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2 + 0.5; this.rod(mast, [0, 4.25, 0], [Math.cos(a) * 0.55, 4.55, Math.sin(a) * 0.55], 0.04, M.St); this.cyl(mast, 0.3, 0.05, 0.22, M.Gr, Math.cos(a) * 0.62, 4.6, Math.sin(a) * 0.62, 0, 0, Math.cos(a) * 0.9); }
      this.parts.top = this.sph(mast, 0.24, M.P, 0, 4.75, 0, 14, 10); this.parts.topGlow = this.sph(mast, 0.55, this.bmat('#c070ff', 0.25), 0, 4.75, 0, 12, 8);
      this.rod(mast, [0, 4.75, 0], [0, 5.3, 0], 0.025, M.St);
      this.nameTagAt(this.opts.name || 'Ăng-ten tiếp sóng', '#ff70d0', 5.9);
    }
    topPos() { return this.wpos(this.parts.top); }
    update(dt) {
      this.tick(dt);
      if (this.defeated) { if (!this._dead) { this._dead = true; this.screen.set('off'); this.emit('dead'); } this.fall = Math.min(1, this.fall + dt * 1.4); this.mast.rotation.z = this.fallDir * ease(this.fall) * 1.45; this.M.P.emissiveIntensity = 0.2; this.parts.topGlow.visible = false; }
      else {
        for (let i = 0; i < this.parts.rings.length; i++) this.parts.rings[i].scale.setScalar(1 + 0.12 * Math.sin(this.t * 6 - i * 1.2));
        this.M.P.emissiveIntensity = 1.8 + Math.sin(this.t * 8) * 0.8; this.parts.topGlow.scale.setScalar(0.85 + Math.random() * 0.3);
        if (this.count != null) { this.screen.frac = this.countFrac || 0; this.screen.set('count', String(Math.max(0, Math.ceil(this.count)))); } else this.screen.set(this.on('hit') ? 'static' : 'pstatic');
      }
      if (this.on('hit')) this.screen.glitch(0.2);
      this.screen.update(dt); this.applyFlash('#ff60c0');
    }
  }

  // ================================================================== skill table (shared by AI and preview)
  // prep = telegraph / wind-up, exec = active frames, rec = recovery (punish window). Per-phase arrays: [P1, P2, P3].
  const TVMAN_MOVES = {
    pulse: { name: 'Screen Pulse', vi: 'Xung màn hình', prep: 1.1, exec: 0.5, rec: 0.9, cd: 7, range: [0, 14], dmg: 8, r: 15, dur: 1.5, rings: [1, 2, 2], gap: 0.7, tele: 3.2 },
    distort: { name: 'Signal Distortion', vi: 'Nhiễu tín hiệu', prep: 0.9, exec: 0.5, rec: 0.8, cd: 13, range: [0, 24], zones: [3, 4, 5], size: 3.4, arm: 1.0, life: 4.0, dps: 3, slow: 0.5, linger: 1.5, glitch: 1.2 },
    deploy: { name: 'Screen Deployment', vi: 'Triển khai màn hình', prep: 1.0, exec: 1.2, rec: 1.0, cd: 26, count: [3, 4, 4], hp: 45, bolt: 3, boltCd: 2.8, shieldMul: 0.5, hover: 3 },
    core: { name: 'Core Burst', vi: 'Bùng nổ lõi', prep: 2.0, exec: 0.4, rec: 4.0, cd: 18, range: [0, 10], dmg: 14, r: 9, expose: 4, mul: 2 },
    impact: { name: 'Heavy Impact', vi: 'Cú đập hạng nặng', prep: 1.2, exec: 0.45, rec: 1.1, cd: 6, range: [0, 7.5], dmg: 13, r: 4, ahead: 4.4, wave: 9, waveDmg: 5 },
    clones: { name: 'Screen Clones', vi: 'Phân thân màn hình', prep: 1.0, exec: 0.8, rec: 0.6, cd: 24, n: 2, life: 10, pulseEvery: 3.4, dmg: 5, r: 12, dur: 1.3, minPhase: 1 },
    transmit: { name: 'Final Transmission', vi: 'Truyền tín hiệu cuối', prep: 1.0, exec: 8, rec: 2.0, cd: 25, relays: 3, hp: 60, dmg: 60, capFrac: 0.7, stun: 5, stunMul: 2.5, minPhase: 2 }
  };
  const TVMAN_PHASES = [{ name: 'Màn hình thống trị', at: 1 }, { name: 'Overload', at: 0.6, speedMul: 1.1, dmgMul: 1.15 }, { name: 'Final Transmission', at: 0.25, speedMul: 1.15, dmgMul: 1.3 }];

  // ================================================================== player screen-glitch overlay (DOM)
  function tvmanGlitch(game, seconds) {
    if (typeof document === 'undefined') return;
    let st = G._tvGlitch;
    if (!st) {
      const el = document.createElement('div'); el.id = 'tvmanGlitch';
      let noise = '';
      try { const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'), im = x.createImageData(96, 96); for (let i = 0; i < 96 * 96; i++) { const v = Math.random() * 255; im.data[i * 4] = v * 0.8; im.data[i * 4 + 1] = v * 0.55; im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = Math.random() < 0.5 ? 70 : 0; } x.putImageData(im, 0, 0); noise = c.toDataURL(); } catch (e) { }
      el.innerHTML = `<style>
#tvmanGlitch{position:fixed;inset:0;pointer-events:none;z-index:45;display:none;mix-blend-mode:screen}
#tvmanGlitch .n{position:absolute;inset:0;background-image:url(${noise});background-size:192px 192px;image-rendering:pixelated;opacity:.55}
#tvmanGlitch .s{position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(0,0,0,.35) 0 2px,rgba(0,0,0,0) 2px 4px)}
#tvmanGlitch .b{position:absolute;left:0;right:0;height:20px}
#tvmanGlitch .t{position:absolute;left:50%;top:18%;transform:translateX(-50%);font:900 28px/1 Arial,sans-serif;letter-spacing:6px;color:#f0d8ff;text-shadow:3px 0 #ff2a7a,-3px 0 #2af0ff}
</style><div class="n"></div><div class="b"></div><div class="b"></div><div class="b"></div><div class="b"></div><div class="s"></div><div class="t">MẤT TÍN HIỆU</div>`;
      document.body.appendChild(el); st = G._tvGlitch = { el, until: 0, iv: null };
    }
    const now = performance.now(); st.until = Math.max(st.until, now + (seconds || 1) * 1000); st.el.style.display = 'block';
    if (!st.iv) st.iv = setInterval(() => {
      if (performance.now() > st.until) { st.el.style.display = 'none'; clearInterval(st.iv); st.iv = null; return; }
      const n = st.el.querySelector('.n'); n.style.backgroundPosition = `${Math.random() * 192 | 0}px ${Math.random() * 192 | 0}px`; n.style.opacity = 0.35 + Math.random() * 0.35;
      st.el.querySelectorAll('.b').forEach((b, i) => { b.style.top = Math.random() * 100 + '%'; b.style.height = (4 + Math.random() * 40 | 0) + 'px'; b.style.background = ['rgba(255,40,140,.35)', 'rgba(40,240,255,.3)', 'rgba(190,90,255,.45)', 'rgba(255,255,255,.18)'][i]; b.style.transform = `translateX(${(Math.random() - 0.5) * 80 | 0}px)`; });
      st.el.querySelector('.t').style.opacity = Math.random() < 0.6 ? 1 : 0.2;
    }, 50);
  }
  tvmanGlitch.clear = function () { const st = G._tvGlitch; if (!st) return; if (st.iv) clearInterval(st.iv); st.el.remove(); G._tvGlitch = null; };

  G.TVScreen = TVScreen; G.TVManFX = TVManFX; G.TVManRig = TVManRig; G.TVModuleRig = TVModuleRig; G.TVRelayRig = TVRelayRig;
  G.TVMAN_MOVES = TVMAN_MOVES; G.TVMAN_PHASES = TVMAN_PHASES; G.tvmanGlitch = tvmanGlitch;
  // ---- MODEL SWAP POINT. The boss only talks to the rig through this contract:
  //   required: root, face(yaw, instant), update(dt, speed), trigger(name, dur), defeated, dispose()
  //   optional (filled by adaptTVRig when missing): model, bones, mats, setPose, flash, kneel, hover, setNameVisible,
  //     setScaleMul, setScreen(mode, text), setCountdown(n, max), glitch(t), setGhost(a), kick(m), stop(name),
  //     corePos(), headPos(), screenPos(), handPos(side), footPos(side), antennaPos(i), spikePos(i),
  //     and plain fields mood / exposed / lookYaw (written by the boss, read by the rig if it wants).
  // To use another model: set G.createTVManModel = opts => yourRig (opts.holo === true asks for the hologram clone
  // version), or pass { rig } / { createRig } in the TVManBoss opts. Everything else keeps working.
  function adaptTVRig(r) {
    const noop = () => { }, wp = (dy, fz) => () => { const p = r.root.getWorldPosition(V3()); const y = r.yaw || 0; return p.add(V3(Math.sin(y) * (fz || 0), dy, Math.cos(y) * (fz || 0))); };
    const def = { model: r.root, bones: {}, mats: [], timers: {}, kneel: false, hover: 0, setPose: noop, flash: noop, setNameVisible: noop, setScaleMul: noop, setScreen: noop, setCountdown: noop, glitch: noop, setGhost: noop, kick: noop,
      stop: k => { if (r.timers) r.timers[k] = 0; }, corePos: wp(4.85, 0.9), headPos: wp(7.1, 0.9), handPos: wp(2.3, 0.6), footPos: wp(0.05, 0), antennaPos: wp(8.8, 0), spikePos: wp(5.8, -1.5) };
    def.screenPos = r.headPos ? () => r.headPos() : def.headPos;
    for (const k in def) if (r[k] === undefined) r[k] = def[k];
    return r;
  }
  G.adaptTVRig = adaptTVRig;
  G.createTVMan = opts => adaptTVRig(G.createTVManModel ? G.createTVManModel(opts || {}) : new TVManRig(opts));

  // ================================================================== PART 2 — combat integration (needs the engine)
  if (!(G.FightEntity && G.CombatManager && G.Combat)) return;
  const C = G.Combat, MV = TVMAN_MOVES;
  const alive = h => !!(h && h.alive && !h.downed && !h.passive);
  const radial = (o, center, r, dmg, knock, extra) => {
    const id = C.newId(); let n = 0;
    for (const h of o.fight.targetsFor(o)) {
      if (!alive(h)) continue;
      if (Math.hypot(h.pos.x - center.x, h.pos.z - center.z) < r + (h.radius || 0.4) && Math.abs(h.pos.y - center.y) < 4.5) { C.damage(h, Object.assign({ id, amount: dmg, source: o, from: center.clone(), knock, poise: 30, unblockable: !(extra && extra.parryable), kind: 'aoe' }, extra || {})); n++; }
    }
    return n;
  };

  // ------------------------------------------------------------------ floating screen module: shoots weak bolts, shields the boss
  class TVScreenModule extends G.FightEntity {
    constructor(fight, pos, boss, idx, n) {
      const rig = new TVModuleRig({ hover: MV.deploy.hover });
      super(fight, { id: 'tvmodule' + idx + '_' + C.newId(), name: 'Màn hình vệ tinh', team: 'enemy', kind: 'minion', rig, hp: boss.opts.moduleHp || MV.deploy.hp, radius: 0.7, height: 4.4, speed: 3.2, pos, stats: { armor: 0, poise: 0, kbRes: 0.6 } });
      this.boss = boss; this.idx = idx; this.ang = idx / n * PI * 2 + Math.random() * 0.5; this.orbitR = 7 + Math.random() * 2.5; this.dir = Math.random() < 0.5 ? 1 : -1;
      this.fireT = 1.6 + idx * 0.6; this.introT = 0.9; this.staggerImmune = true; rig.hover = 5.6;
      this.tether = boss.fxs.tether(() => this.alive ? rig.screenPos() : null, () => this.alive && !boss.passive ? boss.rig.corePos() : null, '#b05aff', 0.8);
    }
    stagger() { }
    update(dt) {
      this.physics(dt); this.t += dt; const f = this.fight, B = this.boss, R = this.rig;
      if (!this.alive || this.passive) { this.moveSpeed = 0; this.sync(dt); return; }
      if (f.paused || B.scripted || B.passive) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.introT > 0) { this.introT -= dt; R.hover = lerp(MV.deploy.hover, 5.6, clamp(this.introT / 0.9, 0, 1)); }
      this.ang += dt * 0.22 * this.dir;
      const tx = B.pos.x + Math.cos(this.ang) * this.orbitR, tz = B.pos.z + Math.sin(this.ang) * this.orbitR;
      this.moveToward(tx, tz, this.speed, dt, 0.4);
      this.retarget -= dt;
      if (!alive(this.target) || this.retarget <= 0) { this.retarget = 3; this.target = G.pickTarget(this, f, h => h.isPlayer); }
      const t = this.target; if (t) this.yaw = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      if ((this.fireT -= dt) <= 0 && t && this.introT <= 0) {
        this.fireT = MV.deploy.boltCd + Math.random() * 0.8; R.trigger('charge', 0.55); this.game.audio.play('reload');
        const gen = B.gen; B.later(0.55, () => { if (this.alive && B.gen === gen) this.fire(t); }, true);
      }
      G.separateFighters(this, f, dt); this.sync(dt);
    }
    fire(t) {
      const B = this.boss, f = this.fight, g = this.game, R = this.rig; if (!alive(t)) return;
      const from = R.screenPos(), to = V3(t.pos.x, t.pos.y + 1.0, t.pos.z), dir = to.clone().sub(from).normalize(), id = C.newId(), dmg = MV.deploy.bolt * (B.dmgMul || 1), owner = this;
      R.trigger('fire', 0.25); g.audio.play('bowRelease');
      B.fxs.bolt(from, dir, 17, 2.2, '#e070ff', p => {
        if (!f.active || f.paused) return false;
        for (const h of f.targetsFor(owner)) { if (!alive(h)) continue; const dx = h.pos.x - p.x, dz = h.pos.z - p.z, dy = (h.pos.y + Math.min(1, (h.height || 1.8) * 0.55)) - p.y; if (dx * dx + dz * dz < (0.55 + (h.radius || 0.4)) ** 2 && Math.abs(dy) < 1.1) { C.damage(h, { id, amount: dmg, type: 'magic', source: owner, from: p.clone(), knock: 2, poise: 8, kind: 'bolt' }); return true; } }
        return g.world && g.world.isSolid ? g.world.isSolid(p.x, p.y, p.z) : false;
      });
    }
    onZero() { super.onZero(); this.boss.fxs.pixels(this.rig.screenPos(), 18, PURPLE, 5, 0.8); this.boss.fxs.flash(this.rig.screenPos(), 1.4, '#e070ff', 0.3); this.game.audio.play('explode'); this.boss.onModuleDown(this); }
    dispose() { if (this.tether) { this.boss.fxs.kill(this.tether); this.tether = null; } super.dispose(); }
  }

  // ------------------------------------------------------------------ relay antenna (Final Transmission counter)
  class TVRelay extends G.FightEntity {
    constructor(fight, pos, boss, idx) {
      const rig = new TVRelayRig();
      super(fight, { id: 'tvrelay' + idx + '_' + C.newId(), name: 'Ăng-ten tiếp sóng', team: 'enemy', kind: 'minion', rig, hp: boss.opts.relayHp || MV.transmit.hp, radius: 0.95, height: 5.2, speed: 0, pos, stats: { armor: 5, poise: 0 } });
      this.boss = boss; this.staggerImmune = true; rig.face(Math.random() * 6.28, true);
      this.tether = boss.fxs.tether(() => this.alive ? rig.topPos() : null, () => this.alive && !boss.passive ? boss.rig.antennaPos(idx % 2) : null, '#ff70d0', 1.1);
    }
    stagger() { } applyKnock() { }
    update(dt) { this.physics(dt); this.t += dt; this.moveSpeed = 0; const B = this.boss; this.rig.count = B.move === 'transmit' && B.ai === 'execute' ? B.aiT : null; this.rig.countFrac = B.aiT / MV.transmit.exec; this.sync(dt); }
    onZero() { super.onZero(); const p = this.rig.topPos(); this.boss.fxs.flash(p, 2.2, '#ff70d0', 0.4); this.boss.fxs.sparks(p, 20, '#ffb0f0', 7, 0.8); this.boss.fxs.smoke(this.pos.clone(), 6); this.game.audio.play('explode'); this.boss.onRelayDown(this); }
    dispose() { if (this.tether) { this.boss.fxs.kill(this.tether); this.tether = null; } super.dispose(); }
  }

  // ------------------------------------------------------------------ hologram clone: 1 HP, fires Screen Pulses, vanishes when hit
  class TVHoloClone extends G.FightEntity {
    constructor(fight, pos, boss, idx) {
      const rig = boss.opts.createRig ? adaptTVRig(boss.opts.createRig({ holo: true, name: 'Bản sao ảo ảnh' })) : G.createTVMan({ holo: true, name: 'Bản sao ảo ảnh' });
      super(fight, { id: 'tvclone' + idx + '_' + C.newId(), name: 'Bản sao ảo ảnh', team: 'enemy', kind: 'minion', rig, hp: 1, radius: 2.0, height: 8.5, speed: 0, pos, stats: { armor: 0, poise: 0 } });
      this.boss = boss; this.life = MV.clones.life; this.pulseT = 1.4 + idx * 1.1; this.staggerImmune = true; rig.mood = 1; rig.setScreen('face');
    }
    stagger() { } applyKnock() { }
    takeRaw() { this.vanish(); }
    vanish() {
      if (this.gone) return; this.gone = true; this.alive = false; this.hp = 0; this.removeT = 0; this.fight.hudDirty = true;
      const B = this.boss, p = this.pos.clone().add(V3(0, 4.5, 0)); B.fxs.pixels(p, 30, PURPLE, 7, 0.9); B.fxs.flash(p, 3, '#c070ff', 0.3); B.fxs.column(this.pos, 9, 2.2, PURPLE, 0.6); this.game.audio.play('teleport');
      this.rig.root.visible = false;
    }
    update(dt) {
      this.physics(dt); this.t += dt; const f = this.fight, B = this.boss; this.moveSpeed = 0;
      if (this.gone) return;
      if (f.paused || B.scripted) { this.sync(dt); return; }
      if ((this.life -= dt) <= 0 || B.passive) { this.vanish(); return; }
      const t = G.pickTarget(this, f, h => h.isPlayer); if (t) this.yaw = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      if (Math.random() < dt * 2) this.rig.glitch(0.15);
      if ((this.pulseT -= dt) <= 0) {
        this.pulseT = MV.clones.pulseEvery; const m = MV.clones, R = this.rig;
        R.trigger('pulseCharge', 0.8); R.setScreen('static'); f.telegraphRing(this.pos.clone(), 3.0, 0.8, '#c070ff');
        B.later(0.8, () => { if (this.gone) return; R.trigger('pulseFire', 0.5); R.setScreen('face'); B.pulseWave(this, this.pos.clone(), m.r, m.dur, m.dmg * (B.dmgMul || 1)); B.fxs.flash(R.screenPos(), 1.6, '#e0b0ff', 0.25); this.game.audio.play('songhoa'); }, true);
      }
      this.sync(dt);
    }
  }

  // ================================================================== TV MAN boss AI
  // states: detect → approach → prepare (telegraph) → execute → recover · transition (phase change, invulnerable)
  //         · stunned (Final Transmission cut) · defeated (alive stays true, passive; the story takes over)
  class TVManBoss extends G.FightEntity {
    constructor(fight, pos, opts) {
      opts = opts || {}; let self = null;
      const ro = { name: 'TV MAN', onEvent: (t, d) => self && self.onRigEvent(t, d) };
      const rig = opts.rig ? adaptTVRig(opts.rig) : opts.createRig ? adaptTVRig(opts.createRig(ro)) : G.createTVMan(ro);
      super(fight, { id: 'tvman', name: 'TV MAN', team: 'enemy', kind: 'boss', rig, hp: opts.hp || 2400, radius: 2.3, height: 8.5, speed: 2.0, pos, heavy: true, stats: { armor: 18, poise: 999, kbRes: 0.95 } });
      self = this; this.opts = opts; this.staggerImmune = true; this.fxs = new TVManFX(this.game.scene);
      this.ai = 'detect'; this.aiT = 1.6; this.st = 'detect'; this.move = null; this.mv = {}; this.pending = []; this.gen = 0;
      this.modules = []; this.clones = []; this.relays = []; this.zones = []; this.slowed = new Set(); this.exposedT = 0; this.ghostT = 0; this.flinchCd = 0; this.told = {}; this.skillLog = []; this.forceFT = false;
      this.cd = { pulse: 2.5, distort: 5, deploy: 9, core: 12, impact: 1.5, clones: 4, transmit: 0 };
      this.initBoss(TVMAN_PHASES.map(p => Object.assign({}, p)));
      if (!fight.boss) fight.boss = this;
      rig.setScreen('face'); rig.turnRate = 1.6;
    }
    // ---------------------------------------------------------------- helpers
    hint(s) { const u = this.game.ui; if (u && u.hint) u.hint(s); }
    banner(a, b) { const u = this.game.ui; if (u && u.questBanner) u.questBanner(a, b, false); }
    shake(a, d) { const g = this.game; if (g.cameraShake) g.cameraShake(a, d); }
    later(t, fn, keep) { this.pending.push({ t, fn, keep: !!keep, gen: this.gen }); }
    setAI(ai, t, trig) { this.ai = ai; this.aiT = t; this.st = ai; if (trig) this.rig.trigger(trig, t); }
    faceYaw(want, dt, rate) { this.yaw += clamp(angD(this.yaw, want), -rate * dt, rate * dt); this.rig.lookYaw = want; return Math.cos(angD(this.yaw, want)); }
    faceSlow(x, z, dt, rate) { return this.faceYaw(Math.atan2(x - this.pos.x, z - this.pos.z), dt, rate); }
    moveToward(tx, tz, sp, dt, keep) { const y0 = this.yaw, want = Math.atan2(tx - this.pos.x, tz - this.pos.z), k = Math.max(0.25, Math.cos(angD(y0, want))); const r = super.moveToward(tx, tz, sp * k, dt, keep); this.yaw = y0; this.faceYaw(want, dt, 1.5); return r; }
    ground(x, z, y) { const W = this.game.world; return W && W.groundY ? W.groundY(x, z, (y == null ? this.pos.y : y) + 3) : this.pos.y; }
    shieldOn() { return !!this.modules && this.modules.some(m => m.alive); }
    // damage multiplier read by G.Combat.damage: transition = immune, stun ×2.5, exposed core ×2, modules alive ×0.5
    // (immunity during a phase transition uses minHp: G.Combat.damage treats armorMul 0 as "unset")
    get minHp() { return this.ai === 'transition' ? this.hp : null; }
    set minHp(v) { }
    get armorMul() { const base = this.ai === 'stunned' ? MV.transmit.stunMul : this.exposedT > 0 ? MV.core.mul : 1; return base * (this.shieldOn() ? MV.deploy.shieldMul : 1); }
    set armorMul(v) { }
    idleScreen() { return this.hp / this.max < 0.25 || this.phaseIdx >= 2 ? 'alert' : 'face'; }
    heroesAlive() { return this.fight.heroes().filter(alive); }
    airborne(h) { if (h.isPlayer) { const P = this.game.player; return P.pos.y - this.ground(P.pos.x, P.pos.z, P.pos.y - 2.5) > 0.35; } return !!h.jumping; }
    arenaR() { const a = this.fight.arena; return a ? (a.type === 'circle' ? a.r : Math.max(a.rx, a.rz)) : 20; }
    logSkill(id) { this.skillLog.push({ id, t: +this.t.toFixed(2), phase: this.phaseIdx }); if (C.events) C.events.emit('tvmanSkill', { boss: this, id }); }
    stopSkills() {
      for (const k of SKILL_TIMERS) this.rig.stop(k);
      this.pending = this.pending.filter(p => p.keep); this.gen++; this.move = null; this.mv = {}; this.exposedT = 0; this.rig.kneel = false; this.ghostT = 0; this.rig.setGhost(1);
    }
    // ---------------------------------------------------------------- damage reactions
    onDamaged(res) {
      super.onDamaged(res);
      if (res.dmg > 0) {
        this.rig.glitch(0.25);
        if ((this.exposedT > 0 || this.ai === 'stunned') && res.dmg >= 6 && this.flinchCd <= 0) { this.flinchCd = 0.8; this.rig.trigger('flinch', 0.45); this.fxs.sparks(this.rig.corePos(), 10, '#f0c0ff', 5, 0.5); if (this.ai === 'recover') this.aiT = Math.min(this.aiT + 0.25, 5); }
      } else if (this.ai === 'transition' && (this._immT || 0) <= this.t) { this._immT = this.t + 1; C.vfx.text(this, 'MIỄN NHIỄM', '#d9a0ff'); }
    }
    onZero() {
      this.hp = 0; this.passive = true; this.ai = 'defeated'; this.st = 'defeated'; this.stopSkills(); this.pending = []; this.rig.lookYaw = null;
      this.rig.defeated = true; this.killMinions(); this.clearZones(); this.fight.hudDirty = true;
      this.fxs.flash(this.rig.screenPos(), 3, '#ffffff', 0.5); this.fxs.pixels(this.rig.screenPos(), 30, PURPLE, 6, 1); this.game.audio.play('explode'); this.shake(0.3, 0.6);
      if (this.fight.onBossDown) this.fight.onBossDown(this);
    }
    killMinions() {
      for (const m of this.modules.concat(this.relays)) if (m.alive) { m.hp = 0; m.alive = false; m.die(); }
      for (const c of this.clones) if (!c.gone) c.vanish();
      this.fight.hudDirty = true;
    }
    clearZones() { for (const z of this.zones) this.fxs.kill(z.vis); this.zones = []; this.restoreSlow(true); }
    restoreSlow(all) { for (const h of this.slowed) { if (all || !(h._tvSlowT > 0)) { if (h._tvBaseSpeed != null) { h.speed = h._tvBaseSpeed; h._tvBaseSpeed = null; } h._tvSlowT = 0; this.slowed.delete(h); } } }
    onModuleDown() { if (!this.shieldOn() && !this.passive) { C.vfx.text(this, 'LÁ CHẮN TẮT', '#9fffcf'); this.hint('Mọi màn hình vệ tinh đã bị phá — lá chắn của TV MAN biến mất!'); this.rig.glitch(0.5); } }
    onRelayDown() { if (this.move === 'transmit' && this.ai === 'execute' && this.relays.length && this.relays.every(r => !r.alive)) this.transmitCut(); }
    onRigEvent(type, d) {
      if (type === 'step') { const p = this.rig.footPos(d); p.y = this.pos.y + 0.05; this.fxs.dust(p, 4, 1.4); this.rig.kick(0.15); }
      if (type === 'screenOff') { this.fxs.sparks(this.rig.screenPos(), 16, '#e8d8ff', 5, 0.6); this.fxs.smoke(this.rig.screenPos(), 6); }
      if (type === 'collapse') { this.fxs.dust(this.pos.clone().add(V3(Math.sin(this.yaw) * 3, 0, Math.cos(this.yaw) * 3)), 16, 4); this.shake(0.25, 0.5); this.game.audio.play('slam'); }
    }
    // ---------------------------------------------------------------- per frame
    update(dt) {
      const R = this.rig, f = this.fight, g = this.game; this.physics(dt); this.t += dt;
      this.fxs.update(dt);
      const frozen = f.paused || this.scripted;
      if (!frozen) {
        for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; if ((p.t -= dt) <= 0) { this.pending.splice(i, 1); if (!this.passive && (p.keep || p.gen === this.gen)) p.fn(); } }
        this.updateZones(dt);
        this.exposedT = Math.max(0, this.exposedT - dt); this.flinchCd = Math.max(0, this.flinchCd - dt);
        if (this.ghostT > 0) { this.ghostT -= dt; R.setGhost(this.ghostT > 0 ? 0.3 : 1); }
      }
      this.updateSlow(dt);
      this.modules = this.modules.filter(m => m.alive || m.removeT > 0); this.clones = this.clones.filter(c => !c.gone);
      R.exposed = this.exposedT > 0 || this.ai === 'stunned';
      R.mood = this.phaseIdx >= 1 ? 1 : 0;
      if (!this.alive || this.passive) { this.moveSpeed = 0; this.sync(dt); return; }
      if (frozen) { this.moveSpeed = 0; this.sync(dt); return; }
      this.checkPhase();
      if (this.ai === 'transition') { this.moveSpeed = 0; if (Math.random() < dt * 10) this.fxs.sparks(R.spikePos(Math.random() * 9 | 0), 4, PURPLE2, 4, 0.4); if ((this.aiT -= dt) <= 0) this.endTransition(); this.sync(dt); return; }
      if (this.ai === 'stunned') { this.moveSpeed = 0; if (Math.random() < dt * 6) this.fxs.sparks(R.screenPos(), 5, '#e8d8ff', 4, 0.4); if ((this.aiT -= dt) <= 0) { R.kneel = false; this.setAI('recover', 1.4); R.setScreen(this.idleScreen()); g.audio.play('reloadDone'); } this.sync(dt); return; }
      this.retarget -= dt;
      if (!alive(this.target) || this.retarget <= 0) { this.retarget = 3.5; this.target = G.pickTarget(this, f, h => h.isPlayer); }
      const t = this.target;
      if (!t) { this.moveSpeed = 0; this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - (t.radius || 0.4);
      switch (this.ai) {
        case 'detect': this.moveSpeed = 0; this.faceSlow(t.pos.x, t.pos.z, dt, 1.2); if ((this.aiT -= dt) <= 0) this.setAI('approach', 0); break;
        case 'prepare': this.moveSpeed = 0; this.prepare(dt, t); break;
        case 'execute': this.execute(dt, t); break;
        case 'recover': this.moveSpeed = 0; if ((this.aiT -= dt) <= 0) { this.setAI('approach', 0); this.gcd = 0.5 + Math.random() * 0.6; R.setScreen(this.idleScreen()); } break;
        default: {
          this.gcd = (this.gcd || 0) - dt;
          const id = this.gcd > 0 ? null : this.pick(t, d);
          if (id) this.begin(id, t); else this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 4.6);
          if (this.moveSpeed === 0) this.faceSlow(t.pos.x, t.pos.z, dt, 1.2);
        }
      }
      G.separateFighters(this, f, dt); this.sync(dt);
    }
    // ---------------------------------------------------------------- phases (one step at a time; each change = 2.5 s invulnerable transition)
    checkPhase() {
      if (this.ai === 'transition' || this.passive) return;
      const next = this.phaseIdx + 1;
      if (next < this.phases.length && this.hp / this.max <= this.phases[next].at) this.beginTransition(next);
    }
    beginTransition(idx) {
      const g = this.game, R = this.rig, p = this.phases[idx];
      this.stopSkills(); for (const c of this.clones) c.vanish();
      this.phaseIdx = idx; if (p.speedMul) this.speed = this.speedBase * p.speedMul; if (p.dmgMul) this.dmgMul = p.dmgMul;
      this.fight.hudDirty = true; if (C.events) C.events.emit('phase', { boss: this, phase: p });
      this.setAI('transition', 2.5); R.trigger('transition', 2.5); R.glitch(2.5); R.setScreen('static'); R.kick(1.2);
      this.later(1.0, () => { R.setScreen(idx >= 2 ? 'alert' : 'overload', idx >= 2 ? 'CẢNH BÁO' : 'QUÁ TẢI'); g.audio.play('roar'); this.fxs.ring(this.pos, 10, PURPLE, 0.9, { w: 0.25 }); this.fxs.flash(R.screenPos(), 3, '#e0b0ff', 0.4); this.shake(0.25, 0.6); }, true);
      this.fxs.ring(this.pos, 6, PURPLE, 0.7); g.audio.play('songhoa');
      this.banner(idx >= 2 ? 'TV MAN — FINAL TRANSMISSION' : 'TV MAN — OVERLOAD', idx >= 2 ? 'Máu dưới 25% · tín hiệu cuối đang được chuẩn bị!' : 'Giai đoạn 2 · Phân thân màn hình và sóng kép!');
      this.transIdx = idx;
    }
    endTransition() {
      const idx = this.transIdx, R = this.rig; this.setAI('recover', 0.4); R.setScreen(this.idleScreen());
      if (idx >= 2) { this.forceFT = true; this.cd.transmit = 0; }
      if (idx === 1) { this.cd.clones = 0; this.forceClones = true; } // Overload opens with the hologram trick
      if (this.opts.onPhase) this.opts.onPhase(idx, this);
      if (this.fight.onTVPhase) this.fight.onTVPhase(idx, this);
    }
    // ---------------------------------------------------------------- skill choice (weighted, off cooldown, sensible at this distance)
    pick(t, d) {
      const c = this.cd, P = this.phaseIdx, opts = [], add = (id, w) => { const m = MV[id]; if ((c[id] || 0) <= 0 && w > 0 && (m.minPhase == null || P >= m.minPhase) && (!C.bossRhythmOn || C.inMoveRange(m,d))) opts.push([id, w]); };
      if (this.forceFT && P >= 2) return 'transmit';
      if (this.forceClones && P >= 1) { this.forceClones = false; return 'clones'; }
      const near = this.heroesAlive().filter(h => Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < 8).length;
      if (C.bossRhythmOn || d < 7.5) add('impact', 3);
      if (C.bossRhythmOn || d < 14) add('pulse', d < 6 ? 3 : 2);
      add('distort', d > 5 ? 2.5 : 1.2);
      if (!this.shieldOn()) add('deploy', P >= 1 ? 2.2 : 1.6);
      add('core', d < 9 && (near >= 2 || P >= 1) ? 2 : 0.7);
      if (!this.clones.length) add('clones', 1.8);
      if (!this.relays.some(r => r.alive)) add('transmit', 2.6);
      if (!opts.length) return null;
      let r = Math.random() * opts.reduce((a, o) => a + o[1], 0); for (const o of opts) if ((r -= o[1]) <= 0) return o[0];
      return opts[0][0];
    }
    begin(id, t) {
      const m = MV[id], g = this.game, f = this.fight, R = this.rig;
      this.move = id; this.cd[id] = m.cd; this.mv = {}; this.setAI('prepare', m.prep); this.st = 'windup'; this.logSkill(id);
      C.vfx.text(this, '⚠ ' + m.vi.toUpperCase(), '#e0b0ff');
      const aim = () => Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
      switch (id) {
        case 'pulse': R.trigger('pulseCharge', m.prep); R.setScreen('static'); f.telegraphRing(this.pos.clone(), m.tele, m.prep, '#c070ff'); g.audio.play('magic');
          if (!this.told.pulse) { this.told.pulse = 1; this.hint('Sóng màn hình lan ra từ TV MAN — NHẢY (Space) qua vòng tím để né!'); } break;
        case 'distort': R.trigger('distort', m.prep + m.exec); R.setScreen('pstatic'); g.audio.play('magic'); this.mv.pts = this.distortPoints(m.zones[Math.min(2, this.phaseIdx)]); break;
        case 'deploy': R.trigger('deploy', m.prep + m.exec + 0.4); R.setScreen('text', '◉ ◉ ◉'); g.audio.play('door'); break;
        case 'core': R.trigger('coreCharge', m.prep); R.setScreen('overload'); f.telegraphRing(this.pos.clone(), m.r, m.prep, '#d040ff'); g.audio.play('magic'); this.later(m.prep * 0.5, () => g.audio.play('reload'));
          if (!this.told.core) { this.told.core = 1; this.hint('Lõi năng lượng đang nạp — chạy ra khỏi vòng tím!'); } break;
        case 'impact': { const y = this.mv.yaw = aim(), p = V3(this.pos.x + Math.sin(y) * m.ahead, 0, this.pos.z + Math.cos(y) * m.ahead); p.y = this.ground(p.x, p.z); this.mv.pt = p;
          f.telegraphRing(p.clone(), m.r, m.prep + 0.18, '#ff5ad0'); R.trigger('impactRaise', m.prep); g.audio.play('reload'); break; }
        case 'clones': R.trigger('clones', m.prep + m.exec); R.setScreen('static'); g.audio.play('teleport'); break;
        case 'transmit': this.forceFT = false; R.trigger('transmitRaise', m.prep); this.rig.setCountdown(m.exec, m.exec); g.audio.play('roar');
          this.banner('FINAL TRANSMISSION', 'Phá hủy 3 ăng-ten tiếp sóng trước khi đếm ngược kết thúc!'); break;
      }
    }
    prepare(dt, t) {
      this.aiT -= dt; const R = this.rig;
      if (this.mv.yaw != null) this.faceYaw(this.mv.yaw, dt, 2.4); else this.faceSlow(t.pos.x, t.pos.z, dt, 1.0);
      if (this.move === 'core' && Math.random() < dt * 10) this.fxs.implode(R.corePos(), 2.6, 6, '#e8b0ff', 0.45);
      if (this.move === 'pulse') R.glitch(0.05);
      if (this.move === 'transmit' && Math.random() < dt * 8) this.fxs.sparks(R.antennaPos(Math.random() < 0.5 ? 0 : 1), 3, '#ffd0ff', 3, 0.3);
      if (this.aiT <= 0) this.startExec(t);
    }
    startExec(t) {
      const id = this.move, m = MV[id], g = this.game, f = this.fight, R = this.rig, M = this.dmgMul || 1;
      this.setAI('execute', m.exec); this.st = id;
      if (this.mv.yaw != null) this.yaw = this.mv.yaw;
      switch (id) {
        case 'pulse': {
          const n = m.rings[Math.min(2, this.phaseIdx)];
          for (let i = 0; i < n; i++) this.later(i * m.gap, () => { R.trigger('pulseFire', 0.6); R.setScreen('static'); this.pulseWave(this, this.pos.clone(), m.r, m.dur, m.dmg * M); this.fxs.flash(R.screenPos(), 2.2, '#f0d8ff', 0.3); g.audio.play('songhoa'); g.audio.play('quake'); this.shake(0.12, 0.3); });
          if (n > 1) this.aiT = m.exec + m.gap * (n - 1); break;
        }
        case 'distort': for (const p of this.mv.pts) this.addZone(p); g.audio.play('teleport'); R.glitch(0.4);
          if (!this.told.distort) { this.told.distort = 1; this.hint('Vùng nhiễu tín hiệu! Rời khỏi ô nhiễu trước khi nó kích hoạt — bên trong bị làm chậm và mất máu.'); } break;
        case 'deploy': { const n = m.count[Math.min(2, this.phaseIdx)]; for (let i = 0; i < n; i++) this.later(i * 0.25, () => this.spawnModule(i, n));
          if (!this.told.deploy) { this.told.deploy = 1; this.hint('Màn hình vệ tinh tiếp năng lượng cho TV MAN (giảm 50% sát thương) — phá hủy chúng!'); } break; }
        /* [09/12] the core burst and the heavy slam are telegraphed physical strikes: they can be parried now */
        case 'core': R.trigger('coreRelease', 0.6); if(C.bossRhythmOn)this.later(.12,()=>radial(this,this.pos,m.r,m.dmg*M,10,{type:'magic',kind:'coreBurst',parryable:true}));else radial(this, this.pos, m.r, m.dmg * M, 10, { type: 'magic', kind: 'coreBurst', parryable: true });
          this.fxs.flash(R.corePos(), 5, '#e0a0ff', 0.5); this.fxs.ring(this.pos, m.r, PURPLE, 0.6, { w: 0.3 }); this.fxs.ring(this.pos, m.r * 1.25, '#ffd0ff', 0.8); this.fxs.sparks(R.corePos(), 26, '#f0c0ff', 8, 0.8); this.fxs.pixels(R.corePos(), 20, PURPLE, 6, 0.8);
          g.audio.play('explode'); g.audio.play('songhoa'); this.shake(0.35, 0.6); C.hitstop && C.hitstop(0.05);
          this.exposedT = m.expose; C.vfx.text(this, 'LÕI NĂNG LƯỢNG LỘ RA!', '#f0b0ff'); this.hint('LÕI NĂNG LƯỢNG LỘ RA! Tấn công ngay — sát thương x2 trong 4 giây!'); break;
        case 'impact': R.trigger('impactSlam', m.exec + 0.5); this.later(0.18, () => {
          const p = this.mv.pt; radial(this, p, m.r, m.dmg * M, 9, { type: 'physical', kind: 'smash', poise: 60, parryable: true });
          f.cracks(p.clone(), m.r + 0.5, 0.8); f.shockwave(p.clone(), m.wave, 1.1, m.waveDmg * M, 6, this);
          this.fxs.ring(p, m.r, '#ff8ae0', 0.5, { w: 0.25 }); this.fxs.dust(p.clone(), 14, m.r); this.fxs.sparks(p.clone().add(V3(0, 0.4, 0)), 16, '#ffd0ff', 6, 0.6);
          g.audio.play('slam'); g.audio.play('quake'); this.shake(0.33, 0.5); C.hitstop && C.hitstop(0.05); this.rig.kick(1);
        }); break;
        case 'clones': this.doClones(); break;
        case 'transmit': R.trigger('transmit', m.exec + 0.3); this.mv.sec = Math.ceil(m.exec); this.spawnRelays(m.relays);
          this.hint('TÍN HIỆU CUỐI! Phá hủy 3 ăng-ten tiếp sóng trước khi đếm ngược về 0 — nếu không, cả đấu trường sẽ nổ tung!'); break;
      }
    }
    execute(dt) {
      const id = this.move, m = MV[id], R = this.rig; this.aiT -= dt; this.moveSpeed = 0;
      if (!m) { this.setAI('recover', 0.4, null); return; } // skill was cleared mid-execute (phase transition / scripted pause)
      if (id === 'transmit') {
        R.setCountdown(this.aiT, m.exec); const s = Math.ceil(this.aiT);
        if (s < this.mv.sec) { this.mv.sec = s; this.game.audio.play(s <= 3 ? 'reloadDone' : 'reload'); if (s === 2) this.fight.telegraphRing(this.pos.clone(), this.arenaR(), 2.0, '#ff2a6a'); }
        if (Math.random() < dt * 5) this.fxs.sparks(R.antennaPos(Math.random() < 0.5 ? 0 : 1), 3, '#ffd0ff', 3, 0.3);
        if (this.aiT <= 0) this.transmitBlast();
        return;
      }
      if (this.aiT <= 0) {
        this.setAI('recover', m.rec, id === 'core' ? 'vent' : null);
        R.setScreen(id === 'core' ? 'overload' : this.idleScreen());
        if (id === 'core' || id === 'impact') this.fxs.smoke(R.spikePos(0), 4, '#3a2a4a', 1.4);
      }
    }
    // ---------------------------------------------------------------- skill pieces
    pulseWave(owner, center, maxR, dur, dmg) { // ground ring wave: unblockable, jump over it, one hit per target
      const f = this.fight, id = C.newId(); this.fxs.pulseWave(center, maxR, dur, PURPLE);
      f.fx.push({ t: 0, update: (dt, e) => {
        if (f.paused) return true; e.t += dt; const r = maxR * Math.min(1, e.t / dur);
        /* [09/12] the screen-pulse ring can be parried; jumping over it still dodges it */
        for (const h of f.targetsFor(owner)) { if (!alive(h)) continue; const dd = Math.hypot(h.pos.x - center.x, h.pos.z - center.z); if (Math.abs(dd - r) < 0.85 && Math.abs(h.pos.y - center.y) < 3 && !this.airborne(h)) C.damage(h, { id, amount: dmg, type: 'magic', source: owner, from: center.clone(), knock: 6, poise: 26, kind: 'pulse' }); }
        return e.t < dur;
      } });
    }
    distortPoints(n) {
      const hs = this.heroesAlive(), pts = [], f = this.fight;
      for (let i = 0; i < n; i++) {
        let x, z;
        if (hs.length && i < hs.length) { x = hs[i].pos.x; z = hs[i].pos.z; }
        else if (hs.length) { const h = hs[i % hs.length], a = Math.random() * PI * 2, r = 2.6 + Math.random() * 2.4; x = h.pos.x + Math.cos(a) * r; z = h.pos.z + Math.sin(a) * r; }
        else { const q = f.randomArenaPoint ? f.randomArenaPoint() : { x: this.pos.x, z: this.pos.z }; x = q.x; z = q.z; }
        if (f.inArena && !f.inArena(x, z)) { const q = f.randomArenaPoint(); x = q.x; z = q.z; }
        pts.push(V3(x, this.ground(x, z), z));
      }
      return pts;
    }
    addZone(p) { const m = MV.distort; this.zones.push({ pos: p.clone(), t: 0, tick: 0, vis: this.fxs.glitchZone(p, m.size, m.arm, m.arm + m.life) }); }
    updateZones(dt) {
      const m = MV.distort, f = this.fight, hs = this.heroesAlive(), half = m.size / 2;
      for (let i = this.zones.length - 1; i >= 0; i--) {
        const z = this.zones[i]; z.t += dt; if (z.t >= m.arm + m.life) { this.zones.splice(i, 1); continue; }
        if (z.t < m.arm) continue;
        z.tick -= dt; const doTick = z.tick <= 0; if (doTick) z.tick = 0.5; const id = doTick ? C.newId() : 0;
        for (const h of hs) {
          if (Math.abs(h.pos.x - z.pos.x) > half + (h.radius || 0.4) * 0.5 || Math.abs(h.pos.z - z.pos.z) > half + (h.radius || 0.4) * 0.5 || Math.abs(h.pos.y - z.pos.y) > 2.5) continue;
          h._tvSlowT = m.linger; this.slowed.add(h);
          if (h.isPlayer && (h._tvGlitchCd || 0) <= this.t) { h._tvGlitchCd = this.t + m.glitch + 0.6; tvmanGlitch(this.game, m.glitch); }
          if (doTick) C.damage(h, { id, amount: m.dps * 0.5 * (this.dmgMul || 1), type: 'magic', kind: 'distortion', unblockable: true, source: this, from: z.pos.clone(), knock: 0, poise: 0, hitstop: 0 });
        }
      }
    }
    updateSlow(dt) {
      const m = MV.distort, P = this.game.player;
      for (const h of this.slowed) {
        h._tvSlowT = (h._tvSlowT || 0) - dt;
        if (h._tvSlowT > 0) {
          if (h.isPlayer) { if (P) P.moveMul = Math.min(P.moveMul == null ? 1 : P.moveMul, m.slow); }
          else if (h._tvBaseSpeed == null) { h._tvBaseSpeed = h.speed; h.speed *= m.slow; }
          if (Math.random() < dt * 6) this.fxs.pixels(V3(h.pos.x, h.pos.y + 1.2, h.pos.z), 2, PURPLE, 1.5, 0.4);
        }
      }
      this.restoreSlow(false);
    }
    spawnModule(i, n) {
      if (this.passive || !this.fight.active) return;
      const back = V3(this.pos.x - Math.sin(this.yaw) * 1.5 + Math.cos(i / n * PI * 2) * 1.2, this.pos.y, this.pos.z - Math.cos(this.yaw) * 1.5 + Math.sin(i / n * PI * 2) * 1.2);
      const mod = new TVScreenModule(this.fight, back, this, i, n); this.fight.add(mod); this.modules.push(mod);
      this.fxs.flash(this.rig.spikePos(i), 1.2, '#e0b0ff', 0.3); this.fxs.pixels(this.rig.spikePos(i), 10, PURPLE, 4, 0.5); this.game.audio.play('teleport');
    }
    spreadPoints(n, minFromBoss, minApart) {
      const f = this.fight, pts = [];
      for (let k = 0; k < 60 && pts.length < n; k++) {
        const q = f.randomArenaPoint ? f.randomArenaPoint(this.pos, minFromBoss) : { x: this.pos.x + (Math.random() - 0.5) * 20, z: this.pos.z + (Math.random() - 0.5) * 20 };
        if (Math.hypot(q.x - this.pos.x, q.z - this.pos.z) < minFromBoss && k < 50) continue;
        if (pts.some(p => Math.hypot(p.x - q.x, p.z - q.z) < minApart) && k < 50) continue;
        pts.push(V3(q.x, this.ground(q.x, q.z), q.z));
      }
      return pts;
    }
    doClones() {
      const m = MV.clones, f = this.fight, g = this.game, R = this.rig;
      const pts = this.spreadPoints(m.n + 1, 7, 7);
      this.ghostT = 1.5; R.setGhost(0.3); this.fxs.column(this.pos, 9.5, 2.4, PURPLE, 0.7);
      for (let i = 0; i < m.n && i < pts.length - 1; i++) { const c = new TVHoloClone(f, pts[i], this, i); c.yaw = this.yaw; f.add(c); this.clones.push(c); this.fxs.column(c.pos, 9.5, 2.4, PURPLE, 0.8); this.fxs.pixels(c.pos.clone().add(V3(0, 4, 0)), 20, PURPLE, 5, 0.7); }
      const np = pts[pts.length - 1];
      this.later(0.6, () => { if (!np) return; const q = f.safePoint ? f.safePoint(np, this, []) : null; this.pos.set(q ? q.x : np.x, q ? q.y : np.y, q ? q.z : np.z); this.rig.root.position.copy(this.pos); this.fxs.column(this.pos, 9.5, 2.4, PURPLE, 0.8); g.audio.play('teleport'); });
      if (!this.told.clones) { this.told.clones = 1; this.hint('Phân thân ảo ảnh! Bản sao tan biến chỉ sau một đòn — TV MAN thật đang di chuyển trong lúc mờ ảo.'); }
    }
    spawnRelays(n) {
      const f = this.fight, pts = this.spreadPoints(n, Math.min(12, this.arenaR() * 0.55), 8);
      this.relays = [];
      pts.forEach((p, i) => { const r = new TVRelay(f, p, this, i); f.add(r); this.relays.push(r); this.fxs.column(r.pos, 12, 1.2, '#ff70d0', 1.0); });
      this.game.audio.play('heli');
    }
    transmitCut() { // all relays down in time → stunned, core exposed ×2.5
      const g = this.game, R = this.rig; this.stopSkills(); this.relays = [];
      R.kneel = true; this.setAI('stunned', MV.transmit.stun); R.setScreen('static'); R.glitch(1.2);
      this.fxs.flash(R.screenPos(), 3, '#ffffff', 0.4); this.fxs.pixels(R.screenPos(), 30, PURPLE, 6, 1);
      g.audio.play('guardBreak'); g.audio.play('explode'); this.shake(0.25, 0.5);
      C.vfx.text(this, 'TÍN HIỆU BỊ CẮT!', '#9fffcf'); this.hint('TÍN HIỆU BỊ CẮT! TV MAN choáng 5 giây — lõi lộ ra, sát thương x2.5!');
      if (this.fight.onTVTransmission) this.fight.onTVTransmission(true, this);
    }
    transmitBlast() { // countdown reached 0 → arena-wide blast (never a one-shot from full HP: capFrac)
      const g = this.game, f = this.fight, R = this.rig, m = MV.transmit, id = C.newId();
      for (const h of f.targetsFor(this)) if (alive(h)) C.damage(h, { id, amount: m.dmg * (this.dmgMul || 1), capFrac: m.capFrac, type: 'magic', unblockable: true, knock: 12, poise: 60, kind: 'finalTransmission', source: this, from: this.pos.clone() });
      const ar = this.arenaR();
      this.fxs.flash(R.screenPos(), 7, '#ffffff', 0.6); this.fxs.ring(this.pos, ar, PURPLE, 1.0, { w: 0.3 }); this.fxs.ring(this.pos, ar * 0.6, '#ff70d0', 0.8, { w: 0.2 }); this.fxs.column(this.pos, 14, 4, '#e0a0ff', 1.0);
      for (const r of this.relays) if (r.alive) { this.fxs.column(r.pos, 14, 1.5, '#ff70d0', 1.0); r.hp = 0; r.alive = false; r.die(); }
      this.relays = []; tvmanGlitch(g, 2.0);
      g.audio.play('explode'); g.audio.play('quake'); g.audio.play('songhoa'); this.shake(0.35, 1.0);
      this.setAI('recover', m.rec, 'vent'); R.setScreen(this.idleScreen()); R.stop('transmit'); this.move = null;
      this.hint('Tín hiệu cuối đã phát nổ! Lần sau hãy phá các ăng-ten nhanh hơn.');
      if (this.fight.onTVTransmission) this.fight.onTVTransmission(false, this);
    }
    dispose() {
      this.clearZones(); this.fxs.clear(); tvmanGlitch.clear();
      if (this.fight.boss === this) this.fight.boss = null;
      super.dispose();
    }
  }
  for (const k in G.BossMixin) if (!Object.prototype.hasOwnProperty.call(TVManBoss.prototype, k)) TVManBoss.prototype[k] = G.BossMixin[k];
  C.installBossStages(TVManBoss, MV);

  G.TVManBoss = TVManBoss; G.TVScreenModule = TVScreenModule; G.TVRelay = TVRelay; G.TVHoloClone = TVHoloClone;
})();
