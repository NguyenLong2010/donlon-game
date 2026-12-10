// touch_c.js — Claude (part C), 27/11/2026. User: "Làm cảm ứng" (play on a phone). On touch devices (or with ?touch) the game gets:
//   - a virtual joystick (left half of the screen, appears where the thumb lands) -> W/A/S/D, pushed far = Shift (run)
//   - swipe on the right half -> camera (same path as mouse movement: input.dx / input.dy)
//   - buttons: Đánh (LMB, hold = combo), Mạnh (RMB), Nhảy (Space), Né (F), Đỡ/Parry (C: tap = parry, hold = shield),
//     E (talk / use), R Song Hỏa, Đồ ⇄ (next hotbar slot), J (quests), ☰ (Esc menu), plus Lôn's armour row (Z X V B H) when worn
//   - the light graphics preset (Settings "low") unless the player picked one, and the keyboard help hidden.
// Everything is fed into the game's own Input object (player.js G.Input: keys / pressed / mouse / clicked / dx / dy / wheel), so no
// game code changes. Dialogue taps: the dialogue box already reacts to clicks. ?notouch turns it off.
'use strict';
(function () {
  const Q = new URLSearchParams(location.search);
  const isTouch = Q.has('touch') || (('ontouchstart' in window || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches);
  if (!isTouch || Q.has('notouch')) return;
  const css = document.createElement('style');
  css.textContent = `
  #tcC{position:fixed;inset:0;z-index:40;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;opacity:0;transition:opacity .25s}
  #tcC.on{opacity:1}
  #tcC.off .zone,#tcC.off .btn{pointer-events:none!important}
  #tcC .zone{position:absolute;top:0;bottom:0;pointer-events:auto;touch-action:none}
  #tcC .stick{position:absolute;width:112px;height:112px;margin:-56px 0 0 -56px;border-radius:50%;
    background:radial-gradient(circle,rgba(255,255,255,.10) 0,rgba(255,255,255,.04) 62%,rgba(255,255,255,0) 70%);border:1.5px solid rgba(255,255,255,.28);opacity:0;transition:opacity .15s}
  #tcC .stick.show{opacity:1}
  #tcC .knob{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.42);box-shadow:0 2px 8px rgba(0,0,0,.35)}
  #tcC .btn{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;background:rgba(12,16,22,.32);border:1.5px solid rgba(255,255,255,.30);
    color:rgba(255,255,255,.92);font:700 11px/1.05 system-ui,'Segoe UI',sans-serif;letter-spacing:.3px;display:flex;align-items:center;justify-content:center;text-align:center;
    text-shadow:0 1px 2px rgba(0,0,0,.8);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);transition:transform .06s,background .1s}
  #tcC .btn.down{transform:scale(.92);background:rgba(255,205,70,.38);border-color:rgba(255,230,150,.75)}
  #tcC .btn.main{background:rgba(190,40,40,.30);border-color:rgba(255,170,150,.45);font-size:13px}
  #tcC .btn.sm{font-size:11px;opacity:.85}
  #tcC .btn i{display:block;font-style:normal;font-size:9px;opacity:.75;font-weight:600;margin-top:1px}
  body.tcOn #keysHelp, body.tcOn #clickToPlay, body.tcOn #abilities{display:none!important}
  body.tcOn #hotbar{transform:scale(.72);transform-origin:50% 100%}`;
  document.head.appendChild(css);
  const root = document.createElement('div'); root.id = 'tcC'; document.body.appendChild(root);
  const el = (cls, st, txt, parent) => { const d = document.createElement('div'); d.className = cls; if (st) d.style.cssText = st; if (txt != null) d.innerHTML = txt; (parent || root).appendChild(d); return d; };
  const I = () => G.game && G.game.input;

  // ---------------------------------------------------------------- left: floating joystick
  const lz = el('zone', 'left:0;width:45%'), stick = el('stick', '', '', root), knob = el('knob', '', '', stick);
  let sId = null, sx = 0, sy = 0;
  const MOVE = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'];
  const setMove = (dx, dy) => {
    const inp = I(); if (!inp) return;
    const m = Math.hypot(dx, dy), want = new Set();
    if (m > 14) { const a = Math.atan2(dy, dx), dz = 0.42; const cx = Math.cos(a), cy = Math.sin(a);
      if (cy < -dz) want.add('KeyW'); if (cy > dz) want.add('KeyS'); if (cx < -dz) want.add('KeyA'); if (cx > dz) want.add('KeyD'); if (m > 52) want.add('ShiftLeft'); }
    for (const k of MOVE) { if (want.has(k)) { if (!inp.keys.has(k)) inp.pressed.add(k); inp.keys.add(k); } else inp.keys.delete(k); }
  };
  lz.addEventListener('touchstart', e => { const t = e.changedTouches[0]; if (sId != null) return; sId = t.identifier; sx = t.clientX; sy = t.clientY; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.classList.add('show'); knob.style.transform = ''; e.preventDefault(); }, { passive: false });
  const sMove = e => { for (const t of e.changedTouches) if (t.identifier === sId) { let dx = t.clientX - sx, dy = t.clientY - sy; const m = Math.hypot(dx, dy), k = m > 60 ? 60 / m : 1; knob.style.transform = 'translate(' + dx * k + 'px,' + dy * k + 'px)'; setMove(dx, dy); e.preventDefault(); } };
  const sEnd = e => { for (const t of e.changedTouches) if (t.identifier === sId) { sId = null; stick.classList.remove('show'); setMove(0, 0); } };
  lz.addEventListener('touchmove', sMove, { passive: false }); lz.addEventListener('touchend', sEnd); lz.addEventListener('touchcancel', sEnd);

  // ---------------------------------------------------------------- right: camera swipe (a short tap = attack)
  const rz = el('zone', 'left:45%;right:0');
  const cams = new Map();
  rz.addEventListener('touchstart', e => { for (const t of e.changedTouches) cams.set(t.identifier, { x: t.clientX, y: t.clientY, t0: performance.now(), moved: 0 }); e.preventDefault(); }, { passive: false });
  rz.addEventListener('touchmove', e => { const inp = I(); for (const t of e.changedTouches) { const c = cams.get(t.identifier); if (!c) continue; const dx = t.clientX - c.x, dy = t.clientY - c.y; c.x = t.clientX; c.y = t.clientY; c.moved += Math.abs(dx) + Math.abs(dy); if (inp) { inp.dx += dx * 2.2; inp.dy += dy * 2.2; } } e.preventDefault(); }, { passive: false });
  const cEnd = e => { for (const t of e.changedTouches) { const c = cams.get(t.identifier); cams.delete(t.identifier); if (c && c.moved < 10 && performance.now() - c.t0 < 250) tapAttack(); } };
  rz.addEventListener('touchend', cEnd); rz.addEventListener('touchcancel', cEnd);
  function tapAttack() { const inp = I(); if (!inp) return; inp.mouse[0] = true; inp.clicked[0] = true; setTimeout(() => { inp.mouse[0] = false; }, 90); }

  // ---------------------------------------------------------------- buttons
  // kind: 'key' (held while pressed), 'mouse' (button index), 'tap' (custom)
  const btns = [];
  function button(label, st, kind, code, cls) {
    const b = el('btn ' + (cls || ''), st, label);
    const down = e => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); const inp = I(); if (!inp) return;
      if (kind === 'key') { if (!inp.keys.has(code)) inp.pressed.add(code); inp.keys.add(code); }
      else if (kind === 'mouse') { inp.mouse[code] = true; inp.clicked[code] = true; }
      else if (kind === 'tap') code(inp); };
    const up = e => { e.preventDefault(); b.classList.remove('down'); const inp = I(); if (!inp) return;
      if (kind === 'key') inp.keys.delete(code); else if (kind === 'mouse') inp.mouse[code] = false; };
    b.addEventListener('touchstart', down, { passive: false }); b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
    btns.push(b); return b;
  }
  const SR = 'env(safe-area-inset-right,0px)', SB = 'env(safe-area-inset-bottom,0px)';
  const R = (r, b, w) => 'right:calc(' + r + 'px + ' + SR + ');bottom:calc(' + b + 'px + ' + SB + ');width:' + w + 'px;height:' + w + 'px';
  // main attack button bottom-right, the others on an arc around it (thumb reach), small utility buttons at the top corners
  button('ĐÁNH', R(20, 20, 76), 'mouse', 0, 'main');
  button('MẠNH', R(106, 14, 52), 'mouse', 2);
  button('ĐỠ<i>C</i>', R(100, 78, 52), 'key', 'KeyC');
  button('NÉ<i>F</i>', R(30, 104, 52), 'key', 'KeyF');
  button('NHẢY', R(166, 34, 52), 'key', 'Space');
  button('E', R(164, 98, 42), 'key', 'KeyE', 'sm');
  button('R<i>Song Hỏa</i>', R(106, 142, 42), 'key', 'KeyR', 'sm');
  button('Đồ', R(36, 166, 42), 'tap', inp => { inp.wheel += 1; }, 'sm');
  /* [C] 27/11 v2: top centre, the corners hold the area name and the quest panel */
  button('J', 'left:calc(50% - 44px);top:calc(8px + env(safe-area-inset-top,0px));width:36px;height:36px', 'key', 'KeyJ', 'sm');
  button('☰', 'left:calc(50% + 8px);top:calc(8px + env(safe-area-inset-top,0px));width:36px;height:36px', 'key', 'Escape', 'sm');
  // Lôn's Song Hỏa armour skills, only while it is worn
  const armorRow = [['KeyZ', 'Lướt'], ['KeyX', 'Guard'], ['KeyV', 'Twin'], ['KeyB', 'Over'], ['KeyH', 'Mũ']].map(([k, n], i) => button(k.slice(3) + '<i>' + n + '</i>', R(18 + i * 46, 220, 40), 'key', k, 'sm'));

  // ---------------------------------------------------------------- cutscene / dialogue: tap = next line (Space), ⏭ = skip (Enter)
  // [C] 27/11 v2: on the phone the controls stayed on top of the pause / settings screens (class "screen", not "menu") and ate
  // every tap, and cutscenes could only be skipped with the Enter key.
  const story = document.createElement('div'); story.id = 'tcStory'; document.body.appendChild(story);
  css.textContent += `
  #tcStory{position:fixed;inset:0;z-index:39;display:none;touch-action:none}
  #tcStory.on{display:block}
  #tcSkip{position:fixed;z-index:41;display:none;right:calc(12px + env(safe-area-inset-right,0px));top:calc(10px + env(safe-area-inset-top,0px));
    padding:9px 14px;border-radius:18px;background:rgba(12,16,22,.55);border:1.5px solid rgba(255,255,255,.35);color:#fff;
    font:700 13px system-ui,'Segoe UI',sans-serif;touch-action:none}
  #tcSkip.on{display:block}
  body.tcOn #skipHint{display:none!important}`;
  const skip = document.createElement('div'); skip.id = 'tcSkip'; skip.textContent = 'Bỏ qua ⏭'; document.body.appendChild(skip);
  const key = code => { const inp = I(); if (inp) inp.pressed.add(code); };
  story.addEventListener('touchstart', e => { e.preventDefault(); key('Space'); }, { passive: false });
  skip.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); key('Enter'); }, { passive: false });

  // ---------------------------------------------------------------- show only in gameplay; light graphics preset
  let gfxSet = false;
  setInterval(() => {
    const g = G.game; if (!g) return;
    const ui = g.ui, dl = g.dialogue, cs = g.cutscene;
    const screen = !!document.querySelector('.menu.show, .overlay.show, .screen.show') || !!(ui && ui.modal) || !!g.paused || (ui && ui.isShown && ui.isShown('confirmBox'));
    const inGame = !!(g.input && g.input.gameplay) && g.mode !== 'menu' && !screen;
    const scene = inGame && !!((cs && cs.active) || (dl && dl.active));
    const play = inGame && !scene;
    root.classList.toggle('on', play); root.classList.toggle('off', !play); document.body.classList.toggle('tcOn', true);
    const choices = dl && dl.choicesEl && dl.choicesEl.childElementCount > 0;
    story.classList.toggle('on', scene && !choices);
    skip.classList.toggle('on', scene);
    if (!play) { const inp = I(); if (inp) for (const k of MOVE) inp.keys.delete(k); }
    const lon = g.player && g.player.char && g.player.char.songHoaArmor;
    for (const b of armorRow) b.style.display = lon ? '' : 'none';
    if (!gfxSet && g.settings) { gfxSet = true; if (!g.settings.gfxUserSet) { g.settings.gfx = 'low'; if (g.applyGfx) g.applyGfx(); } }
  }, 300);
  G.TouchC = { root };
})();
