// dialogue.js — DialogueManager (typewriter, speaker, portrait, choices, skip) + CutsceneManager
'use strict';
(function () {
  const portraitCache = {};
  G.portraitURL = function (key) {
    if (portraitCache[key]) return portraitCache[key];
    const spec = G.CHAR_SPECS[key];
    const cv = document.createElement('canvas'); cv.width = cv.height = 96;
    const x = cv.getContext('2d');
    x.fillStyle = spec ? spec.color : '#556'; x.fillRect(0, 0, 96, 96);
    x.save(); x.beginPath(); x.ellipse(48, 50, 38, 44, 0, 0, Math.PI * 2); x.clip();
    const tmp = document.createElement('canvas'); tmp.width = 512; tmp.height = 640;
    const tx = tmp.getContext('2d');
    if (spec) {
      const img = new Image(); // drawn synchronously only if already decoded
      if (G.FACE_DATA && G.FACE_DATA[spec.face] && G._faceImgs && G._faceImgs[spec.face]) {
        const im = G._faceImgs[spec.face];
        if (spec.crop) { const [a, b, c, d] = spec.crop; tx.drawImage(im, a, b, c, d, 0, 0, 512, 640); } else tx.drawImage(im, 0, 0, 512, 640);
      } else { tx.fillStyle = spec.skin; tx.fillRect(0, 0, 512, 640); G._paintFace && G._paintFace(tx, spec); }
      void img;
    }
    x.drawImage(tmp, 0, 0, 512, 640, 6, 2, 84, 105);
    x.restore();
    x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 4; x.strokeRect(2, 2, 92, 92);
    return (portraitCache[key] = cv.toDataURL());
  };

  // [Đợt 2 – A2-10] the portrait canvas (512x640 draw + toDataURL, ~10 ms) was built the first time each person spoke, inside the dialogue's first frame.
  // The other speakers of a conversation are now prepared one per timer tick while the first line is being typed; main characters at session start.
  G.prewarmPortraits = function (keys, gap) {
    if (G.A2 && G.A2.off('nopreportrait')) return;
    let i = 0; for (const k of keys) { if (!k || portraitCache[k] || !G.CHAR_SPECS || !G.CHAR_SPECS[k] || G.CHAR_SPECS[k].face === undefined) continue; setTimeout(() => { try { G.portraitURL(k); } catch (e) { } }, (++i) * (gap || 40)); }
  };

  class DialogueManager {
    constructor(game) {
      this.game = game; this.active = false; this.lines = []; this.i = 0; this.shown = 0; this.full = ''; this.onDone = null; this.blip = 0;
      this.box = G.$('dialogue'); this.nameEl = G.$('dlgName'); this.textEl = G.$('dlgText'); this.portEl = G.$('dlgPortrait'); this.choicesEl = G.$('dlgChoices'); this.hintEl = G.$('dlgHint');
      this.box.addEventListener('mousedown', e => { if (e.target.tagName !== 'BUTTON') this.advance(); });
    }
    speakerInfo(s) {
      const npcName = this.game.npcs.get(s) ? this.game.npcs.get(s).name : null;
      const spec = G.CHAR_SPECS[s], sp = G.SPEAKERS && G.SPEAKERS[s];
      const name = (spec && G.CHAR_SPECS[s].name) || npcName || (sp && sp.name) || s;
      return { name, portrait: spec && spec.face !== undefined ? G.portraitURL(s) : null, color: spec ? spec.color : sp ? sp.color : '#bbb' };
    }
    start(lines, onDone) {
      if (this.active) this.finish(); // never drop a pending callback (it may complete a quest)
      this.lines = lines.filter(Boolean); this.i = 0; this.onDone = onDone || null; this.active = true;
      this.box.classList.add('show'); document.body.classList.add('talking');
      this.game.input.reset();
      this.showLine();
      if (G.prewarmPortraits) { const seen = new Set(); for (const L of this.lines) if (L && L.s && !seen.has(L.s)) seen.add(L.s); G.prewarmPortraits([...seen]); }
    }
    showLine() {
      const L = this.lines[this.i];
      if (!L) { this.finish(); return; }
      if (L.fn) { try { L.fn(); } catch (e) { console.error(e); } this.i++; this.showLine(); return; }
      const sp = this.speakerInfo(L.s || 'narrator');
      this.nameEl.textContent = L.s === 'narrator' || !L.s ? '' : sp.name;
      this.nameEl.style.background = sp.color;
      this.nameEl.style.display = this.nameEl.textContent ? '' : 'none';
      if (sp.portrait) { this.portEl.style.display = ''; this.portEl.src = sp.portrait; } else this.portEl.style.display = 'none';
      this.full = L.t; this.shown = 0; this.textEl.textContent = '';
      this.textEl.classList.toggle('narr', !L.s || L.s === 'narrator');
      this.choicesEl.innerHTML = '';
      // speaking animation
      for (const n of this.game.npcs.list) if (n.char.state === 'talk') n.char.setAnim(n.baseAnim || 'idle');
      const npc = this.game.npcs.get(L.s);
      if (npc) npc.char.setAnim(L.anim || 'talk');
      else if (L.s && this.game.player.charKey === L.s && this.game.player.char) this.game.player.char.setAnim(L.anim || 'talk');
      if (L.anim && npc) npc.char.setAnim(L.anim);
      this.hintEl.textContent = L.choices ? 'Chọn một câu trả lời' : 'E / Space: tiếp · Enter: bỏ qua';
    }
    update(dt) {
      if (!this.active) return;
      const I = this.game.input;
      if (this.shown < this.full.length) {
        this.shown = Math.min(this.full.length, this.shown + dt * 48);
        this.textEl.textContent = this.full.slice(0, Math.floor(this.shown));
        this.blip -= dt; if (this.blip <= 0) { this.blip = 0.07; this.game.audio.play('talk'); }
        if (this.shown >= this.full.length) this.showChoices();
      }
      if (I.hit('KeyE') || I.hit('Space')) this.advance();
      else if (I.hit('Enter')) this.skipAll();
    }
    showChoices() {
      const L = this.lines[this.i]; if (!L || !L.choices || this.choicesEl.childElementCount) return;
      L.choices.forEach((c, k) => {
        const b = G.el('button', 'mc-btn small', (k + 1) + '. ' + G.esc(c.label));
        b.onclick = () => { this.game.audio.play('ui'); const cb = c.fn; this.i++; if (c.lines) this.lines.splice(this.i, 0, ...c.lines); if (cb) cb(); this.showLine(); };
        this.choicesEl.appendChild(b);
      });
    }
    advance() {
      if (!this.active) return;
      const L = this.lines[this.i];
      if (this.shown < this.full.length) { this.shown = this.full.length; this.textEl.textContent = this.full; this.showChoices(); return; }
      if (L && L.choices) return; // must pick
      this.i++; this.showLine();
    }
    skipAll() {
      // Skip presentation only; stops at lines that require a choice; runs fn lines
      while (this.i < this.lines.length) {
        const L = this.lines[this.i];
        if (L.choices) { this.showLine(); this.shown = this.full.length; this.textEl.textContent = this.full; this.showChoices(); return; }
        if (L.fn) { try { L.fn(); } catch (e) { console.error(e); } }
        this.i++;
      }
      this.finish();
    }
    finish(silent) {
      this.active = false; this.box.classList.remove('show'); document.body.classList.remove('talking');
      for (const n of this.game.npcs.list) if (n.char.state === 'talk') n.char.setAnim(n.baseAnim || 'idle');
      if (this.game.player.char && this.game.player.char.state === 'talk') this.game.player.char.setAnim('idle');
      const cb = this.onDone; this.onDone = null;
      this.game.input.reset();
      if (cb && !silent) cb();
    }
  }
  G.DialogueManager = DialogueManager;

  // ------------------------------------------------------------------ Cutscenes
  class CutsceneManager {
    constructor(game) { this.game = game; this.active = false; this.steps = []; this.k = 0; this.t = 0; this.onEnd = null; this.camFrom = null; this.camTo = null; this.ended = false; }
    play(steps, onEnd) {
      this.steps = steps; this.k = 0; this.t = 0; this.onEnd = onEnd; this.active = true; this.ended = false;
      this.cam = { pos: this.game.camera.position.clone(), look: this.game.camera.position.clone().add(new THREE.Vector3(0, 0, -1)) };
      document.body.classList.add('cutscene');
      this.game.input.unlock();
      this.game.input.reset();
      this.enter();
    }
    enter() {
      const s = this.steps[this.k];
      if (!s) { this.end(); return; }
      this.t = 0;
      const g = this.game;
      if (s.cam) { this.from = { pos: this.cam.pos.clone(), look: this.cam.look.clone() }; this.to = { pos: new THREE.Vector3(...s.cam.pos), look: new THREE.Vector3(...s.cam.look) }; if (!s.dur) { this.cam.pos.copy(this.to.pos); this.cam.look.copy(this.to.look); } }
      if (s.place) { const [id, p, yaw] = s.place; if (id === 'player') g.player.teleport({ x: p[0], y: p[1], z: p[2] }, yaw); else g.npcs.place(id, { x: p[0], y: p[1], z: p[2] }, yaw); }
      if (s.move) { const [id, x, z, sp] = s.move; g.npcs.goTo(id, x, z, sp); }
      if (s.anim) { const [id, a] = s.anim; const c = id === 'player' ? g.player.char : g.npcs.get(id) && g.npcs.get(id).char; if (c) { c.setAnim(a); if (id !== 'player') g.npcs.get(id).baseAnim = a; } }
      if (s.face) { const [id, yaw] = s.face; const n = g.npcs.get(id); if (n) { n.yaw = yaw; n.char.face(yaw); } }
      if (s.trigger) { const [id, k] = s.trigger; const c = id === 'player' ? g.player.char : g.npcs.get(id) && g.npcs.get(id).char; if (c) { c.trigger(k); if (k === 'hit') c.flash(); } }
      if (s.fx) { try { s.fx(); } catch (e) { console.error(e); } }
      if (s.fade) g.ui.fade(s.fade === 'out', s.dur || 0.6);
      if (s.title) { g.ui.caption(s.title); clearTimeout(this._capT); this._capT = setTimeout(() => g.ui.caption(null), (s.show || 2.2) * 1000); }
      if (s.say) { g.dialogue.start(s.say, () => { if (this.active && this.steps[this.k] === s) this.next(); }); return; }
      if (s.sound) g.audio.play(s.sound);
      if (!s.dur && !s.wait) this.next();
    }
    next() { this.k++; this.enter(); }
    update(dt) {
      if (!this.active) return;
      const s = this.steps[this.k];
      if (s && !s.say) {
        this.t += dt;
        const dur = s.dur || s.wait || 0;
        if (s.cam && s.dur) { const k = G.smooth(Math.min(1, this.t / s.dur)); this.cam.pos.lerpVectors(this.from.pos, this.to.pos, k); this.cam.look.lerpVectors(this.from.look, this.to.look, k); }
        if (this.t >= dur) this.next();
      }
      if (!this.active) return;
      if (this.game.input.hit('Enter') && !this.game.dialogue.active) this.skip();
      else if (this.game.input.hit('Enter') && this.game.dialogue.active) { this.game.input.consume('Enter'); this.skip(); }
      const c = this.game.camera; c.position.copy(this.cam.pos);
      if (this.game.worldId === 're4') this.unclip(c.position, this.cam.look);
      c.lookAt(this.cam.look);
    }
    // cinematic camera never ends up inside / behind a wall: if a solid block sits between the look target and the
    // camera, slide the camera forward to just in front of it (Part 3 island: pillars, houses, hut walls, base corridors)
    unclip(pos, look) {
      const W = this.game.world; if (!W) return;
      const dx = pos.x - look.x, dy = pos.y - look.y, dz = pos.z - look.z, L = Math.hypot(dx, dy, dz); if (L < 0.6 || L > 30) return; // [C] wide shots (look target ~100 m away) were dragged 77 m into the castle
      const solid = id => W.solidLUT[id] && W.opaqueLUT[id];
      const hit = W.raycast(look.x, look.y, look.z, dx / L, dy / L, dz / L, L, solid);
      if (hit && !(hit.dist < 0.05 && solid(W.get(Math.floor(look.x), Math.floor(look.y), Math.floor(look.z))))) { // look point itself buried: leave it
        const d = Math.max(0.9, hit.dist - 0.3); pos.set(look.x + dx / L * d, look.y + dy / L * d, look.z + dz / L * d);
      }
    }
    // [Đợt 2 – A2-10] skipping ran every remaining fx step (actor swaps, teleports, rig creation) in ONE frame in front of the player: fade to black first,
    // do it under the blackout (the existing fade-in at the end opens the screen). ?nocutwarm / ?oldload = immediate like before.
    skip() {
      if (!this.active) return;
      if (G.A2 && G.A2.off('nocutwarm')) return this._skipNow();
      if (this._skipPending) return;
      this._skipPending = true;
      const g = this.game; g.input.consume && g.input.consume('Enter'); g.ui.fade(true, 0.18);
      setTimeout(() => { this._skipPending = false; if (this.active) this._skipNow(); else g.ui.fade(false, 0.3); }, 200);
    }
    _skipNow() {
      if (!this.active) return;
      const g = this.game;
      // apply final positions/anims from remaining steps; run choice-free fn lines; never skip required gameplay
      for (let i = this.k; i < this.steps.length; i++) {
        const s = this.steps[i];
        if (s.place) { const [id, p, yaw] = s.place; if (id === 'player') g.player.teleport({ x: p[0], y: p[1], z: p[2] }, yaw); else g.npcs.place(id, { x: p[0], y: p[1], z: p[2] }, yaw); }
        if (s.move) { const [id, x, z] = s.move; const n = g.npcs.get(id); if (n) g.npcs.place(id, { x, y: g.world.groundY(x, z, n.pos.y + 3), z }); }
        if (s.anim) { const [id, a] = s.anim; const c = id === 'player' ? g.player.char : g.npcs.get(id) && g.npcs.get(id).char; if (c) { c.setAnim(a); if (id !== 'player') g.npcs.get(id).baseAnim = a; } }
        if (s.say) for (const L of s.say) if (L && L.fn) { try { L.fn(); } catch (e) { console.error(e); } }
        // [C] 26/11 every fx runs on skip too (user: "skip cutscene gặp rất nhiều lỗi (cả game)", two Dôn): fx steps swap the player,
        // remove cutscene actors, teleport, equip; skipping them left the game in a half state. Sounds are muted while they run.
        if (s.fx && i > this.k) { const ap = g.audio && g.audio.play; if (ap) g.audio.play = () => null; try { s.fx(); } catch (e) { console.error('[cutscene skip fx]', e); } if (ap) g.audio.play = ap; }
      }
      if (g.dialogue.active) g.dialogue.finish(true);
      g.ui.fade(false, 0.3);
      this.end();
    }
    end() {
      if (this.ended) return;
      this.ended = true; this.active = false;
      document.body.classList.remove('cutscene');
      this.game.ui.caption(null);
      this.game._camInit = false;
      this.game.input.reset();
      const cb = this.onEnd; this.onEnd = null;
      if (cb) { try { cb(); } catch (e) { console.error('[cutscene end]', e); } }
    }
  }
  G.CutsceneManager = CutsceneManager;
})();
