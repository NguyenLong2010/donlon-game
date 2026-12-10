// ui.js — UIManager: menus, HUD, hotbar, inventory+crafting, quest log, dialogs, overlays
'use strict';
(function () {
  class UIManager {
    constructor(game) {
      this.game = game; this.modal = null; this.hintT = 0; this.wp = null;
      this.$ = G.$;
      this.bind();
    }
    bind() {
      const g = this.game, $ = this.$;
      $('btnStory').onclick = () => { g.audio.ensure(); if (g.saves.has('story')) this.confirm('Bắt đầu cốt truyện mới?', 'Tiến trình Story hiện tại sẽ bị ghi đè (ảnh chụp chương cũ cũng bị xoá).', () => g.newStory()); else g.newStory(); };
      $('btnContinue').onclick = () => { g.audio.ensure(); g.continueStory(); };
      $('btnChapters').onclick = () => { this.renderChapters(); this.show('chapterMenu'); };
      $('btnSandbox').onclick = () => { g.audio.ensure(); g.startSandbox(); };
      $('btnTrailer').onclick = () => { g.audio.ensure(); g.trailer.start(); };
      $('btnIsland').onclick = () => { g.audio.ensure(); g.startIsland(); };
      $('btnIsland3').onclick = () => { g.audio.ensure(); g.startIsland3(); };
      $('btnVietnam').onclick = () => { g.audio.ensure(); g.startVietnam(); };
      $('btnHanoi').onclick = () => { g.audio.ensure(); g.startHanoi(); };
      $('btnTruongSa').onclick = () => { g.audio.ensure(); g.startTruongSa(); };
      $('btnLonArmor').onclick = () => { g.audio.ensure(); g.startLonArmor(); };
      $('btnPart2').onclick = () => { g.audio.ensure(); g.startPart2(false); };
      $('btnPart2New').onclick = () => { g.audio.ensure(); if (g.saves.has('part2')) this.confirm('Chơi lại Phần 2 từ đầu?', 'Tiến trình Phần 2 sẽ bị ghi đè. Save Phần 1 không bị ảnh hưởng.', () => { g.saves.clear('part2'); g.startPart2(true); }); else g.startPart2(true); };
      $('btnP2Menu').onclick = () => { this.hide('part2Ending'); g.toMenu(); };
      $('btnP2Explore').onclick = () => { this.hide('part2Ending'); g.lockSoon(); };
      $('btnPart3').onclick = () => { g.audio.ensure(); g.startPart3(false); };
      if ($('btnPart4')) {
        $('btnPart4').onclick = () => { g.audio.ensure(); g.startPart4(false); };
        $('btnPart4New').onclick = () => { g.audio.ensure(); this.confirm('Chơi lại Phần 4 từ đầu?', 'Tiến trình Phần 4 sẽ bị ghi đè. Save các phần khác không bị ảnh hưởng.', () => { g.saves.clear('part4'); g.startPart4(true); }); };
      }
      $('btnPart3New').onclick = () => { g.audio.ensure(); if (g.saves.has('part3')) this.confirm('Chơi lại Phần 3 từ đầu?', 'Tiến trình Phần 3 sẽ bị ghi đè. Save Phần 1, Phần 2 không bị ảnh hưởng.', () => { g.saves.clear('part3'); g.startPart3(true); }); else g.startPart3(true); };
      $('btnPart3Chapters').onclick = () => { this.renderP3Chapters(); this.show('part3Chapters'); };
      $('btnCredits').onclick = () => this.show('creditsMenu');
      $('btnP3Credits').onclick = () => this.show('creditsMenu');
      $('btnP3Menu').onclick = () => { this.hide('part3Ending'); g.toMenu(); };
      $('btnP3Explore').onclick = () => { this.hide('part3Ending'); g.lockSoon(); };
      $('btnPauseRestart').onclick = () => g.restartCheckpoint();
      $('btnSettings').onclick = () => { this.renderSettings(); this.show('settingsMenu'); };
      $('btnDelete').onclick = () => this.confirm('Xoá toàn bộ save?', 'Tiến trình Story, Phần 2, Phần 3, khuôn viên Việt Nam, hai bản đồ môi trường Phần 4, ảnh chụp chương và bản chơi lại sẽ bị xoá vĩnh viễn. Không thể hoàn tác!', () => { g.saves.clear('story'); g.saves.clear('sandbox'); g.saves.clear('island'); g.saves.clear('part2'); g.saves.clear('island3'); g.saves.clear('part3'); g.saves.clear('vietnam'); g.saves.clear('hanoi'); g.saves.clear('truongsa'); g.saves.clear('lonarmor'); this.refreshMenu(); this.toast('Đã xoá save.'); }, 'Xoá vĩnh viễn');
      for (const b of document.querySelectorAll('[data-back]')) b.onclick = () => { this.hide(b.dataset.back); this.refreshMenu(); };
      $('btnResume').onclick = () => g.resumeFromPause();
      $('btnPauseQuest').onclick = () => { this.hide('pauseMenu'); this.openQuestLog(); };
      $('btnPauseSettings').onclick = () => { this.renderSettings(); this.show('settingsMenu'); };
      $('btnPauseMenu').onclick = () => { g.saveNow('pause'); g.toMenu(); };
      $('btnConfirmNo').onclick = () => this.hide('confirmBox');
      // settings
      $('setVolume').oninput = e => { g.settings.volume = +e.target.value; g.audio.applyVolume(); g.saves.saveSettings(g.settings); };
      $('setMusic').oninput = e => { g.settings.music = +e.target.value; g.audio.applyVolume(); g.saves.saveSettings(g.settings); };
      $('setMute').onchange = e => { g.settings.muted = e.target.checked; g.audio.applyVolume(); g.saves.saveSettings(g.settings); };
      $('setSens').oninput = e => { g.settings.sens = +e.target.value; g.saves.saveSettings(g.settings); };
      $('setSfx').oninput = e => { g.settings.sfx = +e.target.value; g.saves.saveSettings(g.settings); };
      $('setGfx').onchange = e => { g.settings.gfx = e.target.value; g.saves.saveSettings(g.settings); g.applyGfx(); this.toast('Đồ hoạ: ' + e.target.options[e.target.selectedIndex].text); };
      $('btnTestSound').onclick = () => { g.audio.ensure(); g.audio.play('quest'); };
      // modals close
      for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => this.closeModal(b.dataset.close);
      // ending
      $('btnEndReplay').onclick = () => this.confirm('Chơi lại cốt truyện từ đầu?', 'Save Story hiện tại sẽ được thay bằng một hành trình mới.', () => { this.hide('endingScreen'); g.newStory(); });
      $('btnEndExplore').onclick = () => { this.hide('endingScreen'); g.story.enterFreeRoam(false); g.lockSoon(); };
      $('btnEndMenu').onclick = () => { this.hide('endingScreen'); g.toMenu(); };
      // hotbar click
      $('hotbar').addEventListener('mousedown', e => { const s = e.target.closest('.slot'); if (s) g.inventory.select(+s.dataset.i); });
    }
    show(id) { this.$(id).classList.add('show'); }
    hide(id) { this.$(id).classList.remove('show'); }
    isShown(id) { return this.$(id).classList.contains('show'); }
    refreshMenu() {
      const g = this.game, has = g.saves.has('story');
      this.$('btnContinue').disabled = !has;
      const s = has ? g.saves.load('story') : null;
      this.$('continueInfo').textContent = s ? (s.storyComplete ? 'Đã hoàn thành cốt truyện · khám phá tự do' : `Chương ${s.chapterPending || s.currentChapter}: ${G.CHAPTERS[s.chapterPending || s.currentChapter].title}`) : 'Chưa có save';
      this.$('btnChapters').disabled = !has;
      const p2 = g.saves.load('part2'), A = p2 && G.PART2_ACTS[p2.part2.act];
      this.$('btnPart2').textContent = p2 ? 'Tiếp tục Phần 2' : 'Phần 2: Đảo Đầu Lâu';
      this.$('part2Info').textContent = p2 ? (p2.part2.ended ? 'Đã hoàn thành Phần 2 · khám phá tự do' : `Hồi ${p2.part2.act}/8: ${A ? A.title : ''}`) : '10 năm sau · bộ đồ kim cương · boss fight';
      this.$('btnPart2New').style.display = p2 ? '' : 'none';
      const p3 = g.saves.load('part3'), C3 = p3 && G.PART3_CH[p3.part3.ch];
      this.$('btnPart3').textContent = p3 ? 'Tiếp tục Phần 3' : 'Phần 3: The Island Conspiracy';
      this.$('part3Info').textContent = p3 ? (p3.part3.ended ? 'Đã hoàn thành Phần 3 · khám phá tự do' : `Chương ${p3.part3.ch}/6: ${C3 ? C3.title : ''}`) : 'Đảo Bí Ẩn · Salaza · Mr. X · Iron Man';
      this.$('btnPart3New').style.display = p3 ? '' : 'none'; this.$('btnPart3Chapters').style.display = p3 ? '' : 'none';
      if (this.$('btnPart4') && G.PART4_CH) {
        const p4 = g.saves.load('part4'), C4 = p4 && p4.part4 && G.PART4_CH[p4.part4.ch];
        this.$('btnPart4').textContent = p4 ? 'Tiếp tục Phần 4' : 'Phần 4: ULTRA-MAN — The Trường Sa Incident';
        this.$('part4Info').textContent = p4 ? (p4.part4.ended ? 'Đã hoàn thành Phần 4' : `${C4 ? C4.label : ''}: ${C4 ? C4.title : ''}`) : 'Đồng Nai · Hà Nội · Trường Sa · Camera Man · T-A.L.O.S. · TV Man';
        this.$('btnPart4New').style.display = p4 ? '' : 'none';
      }
      this.$('storageWarn').style.display = g.saves.storageOK ? 'none' : '';
    }
    renderChapters() {
      const g = this.game, s = g.saves.load('story'), box = this.$('chapterList'); box.innerHTML = '';
      const un = s ? s.unlockedChapter : 0;
      for (let n = 1; n <= 8; n++) {
        const C = G.CHAPTERS[n], snap = n <= un ? g.saves.getSnapshot(n) : null;
        const b = G.el('button', 'chapter-btn' + (n <= un ? '' : ' locked'), `<b>Chương ${n}</b><span>${G.esc(C.title)}</span><small>${n <= un ? (snap ? 'Chơi lại (bản riêng, không ảnh hưởng save chính)' : 'Đã mở — chưa có ảnh chụp') : '🔒 Chưa mở khoá'}</small>`);
        b.disabled = !(n <= un && snap);
        b.onclick = () => { this.hide('chapterMenu'); g.replayChapter(n); };
        box.appendChild(b);
      }
    }
    renderSettings() {
      const s = this.game.settings;
      this.$('setVolume').value = s.volume; this.$('setMusic').value = s.music; this.$('setMute').checked = s.muted; this.$('setSens').value = s.sens;
      this.$('setSfx').value = s.sfx == null ? 1 : s.sfx; this.$('setGfx').value = s.gfx || 'high';
    }
    renderP3Chapters() {
      const g = this.game, s = g.saves.load('part3'), box = this.$('p3ChapterList'); box.innerHTML = '';
      const un = s ? (s.part3.maxCh || 1) : 0;
      for (let n = 1; n <= 6; n++) {
        const C = G.PART3_CH[n];
        const b = G.el('button', 'chapter-btn' + (n <= un ? '' : ' locked'), `<b>Chương ${n}</b><span>${G.esc(C.title)} — ${G.esc(C.sub)}</span><small>${n <= un ? 'Chơi lại từ đầu chương này' : '🔒 Chưa mở khoá'}</small>`);
        b.disabled = !(n <= un);
        b.onclick = () => { this.confirm('Chơi lại Chương ' + n + '?', 'Tiến trình Phần 3 từ chương ' + n + ' trở đi sẽ được chơi lại.', () => { this.hide('part3Chapters'); g.audio.ensure(); g.startPart3Chapter(n); }); };
        box.appendChild(b);
      }
    }
    confirm(title, text, onYes, yesLabel) {
      this.$('confirmTitle').textContent = title; this.$('confirmText').textContent = text;
      this.$('btnConfirmYes').textContent = yesLabel || 'Đồng ý';
      this.$('btnConfirmYes').onclick = () => { this.hide('confirmBox'); onYes(); };
      this.show('confirmBox');
    }
    // -------------------------------------------------------------- HUD
    setHud(on) { document.body.classList.toggle('playing', on); }
    renderHotbar() {
      const inv = this.game.inventory, hb = this.$('hotbar');
      if (!hb.childElementCount) for (let i = 0; i < 9; i++) { const d = G.el('div', 'slot'); d.dataset.i = i; hb.appendChild(d); }
      for (let i = 0; i < 9; i++) this.fillSlot(hb.children[i], inv.slots[i], i + 1, i === inv.selected);
      const h = inv.held();
      this.$('heldName').textContent = h ? G.itemName(h.id) : '';
      this.$('heldName').classList.remove('fade'); void this.$('heldName').offsetWidth; this.$('heldName').classList.add('fade');
    }
    fillSlot(el, s, num, active) {
      el.className = 'slot' + (active ? ' active' : '');
      el.innerHTML = (s ? `<img src="${G.iconURL(G.itemIcon(s.id))}" alt="">` + (s.n > 1 ? `<small>${s.n}</small>` : '') : '') + (num ? `<i>${num}</i>` : '');
      el.title = s ? G.itemName(s.id) : '';
    }
    updateHud(dt) {
      const g = this.game, P = g.player;
      // hearts
      const hp = Math.max(0, Math.ceil(P.hp)), hearts = this.$('hearts'), nH = Math.ceil((P.maxHp || 20) / 2);
      if (hearts.dataset.v !== hp + '/' + nH) {
        hearts.dataset.v = hp + '/' + nH; let h = '';
        for (let i = 0; i < nH; i++) { const v = hp - i * 2; h += `<span class="heart ${v >= 2 ? 'full' : v === 1 ? 'half' : 'empty'}"></span>`; }
        hearts.innerHTML = h;
      }
      /* [Đợt 2 – A2-13] DOM writes only when the value changed (stamina bar, area name and coordinates were rewritten every frame). ?noui / ?oldload = old. */
      const A2ui = !(G.A2 && G.A2.off('noui'));
      const stW = P.stamina + '%'; if (!A2ui || this._stW !== stW) { this._stW = stW; this.$('staminaFill').style.width = stW; }
      // area & coords
      let area = '';
      if (g.worldId === 'island') area = G.islandAreaAt(P.pos, g.world);
      else if (g.worldId === 're4') area = G.re4AreaAt(P.pos, g.world);
      else if (g.worldId === 'vietnam') area = G.vietnamAreaAt(P.pos);
      else if (g.worldId === 'hanoi') area = G.hanoiAreaAt(P.pos);
      else if (g.worldId === 'truongsa') area = G.truongSaAreaAt(P.pos, g.world);
      else {
        const reg = G.regionAt(P.pos.x, P.pos.z), R = reg && G.LAYOUT.regions[reg];
        area = R ? R.name : '';
        if (reg === 'arena' && P.pos.y < 11) area = 'Mỏ vàng bí mật';
        if (reg === 'farm' && P.pos.z > 176 && P.pos.x > 38) area = 'Bến thuyền ra đảo';
      }
      const coords = `${Math.floor(P.pos.x)}, ${Math.floor(P.pos.y)}, ${Math.floor(P.pos.z)}`;
      if (!A2ui || this._area !== area) { this._area = area; this.$('areaName').textContent = area; }
      if (!A2ui || this._coords !== coords) { this._coords = coords; this.$('coords').textContent = coords; }
      // hints
      if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0) this.$('hint').classList.remove('show'); }
      // waypoint
      this.updateWaypoint();
      // chapter progress
      const s = g.state;
      this.updateAbilities();
      if (s && g.mode === 'part3') {
        const C3 = G.PART3_CH[s.part3.ch], done = C3.quests.filter(q => s.completedQuests.includes(q)).length;
        this.$('chapterBar').style.display = '';
        this.$('chapterLabel').textContent = s.part3.ended ? 'Phần 3 · Hoàn thành' : `Phần 3 · Chương ${s.part3.ch}/6 · ${C3.title}`;
        this.$('chapterFill').style.width = (s.part3.ended ? 100 : done / C3.quests.length * 100) + '%';
      } else if (s && g.mode === 'part4' && s.part4 && G.PART4_CH) {
        const C4 = G.PART4_CH[s.part4.ch] || G.PART4_CH[0];
        this.$('chapterBar').style.display = '';
        this.$('chapterLabel').textContent = s.part4.ended ? 'Phần 4 · Hoàn thành' : `Phần 4 · ${C4.label} · ${C4.title}`;
        this.$('chapterFill').style.width = (s.part4.ended ? 100 : (s.part4.ch / 8) * 100) + '%';
      } else if (s && g.mode === 'part2') {
        const A = G.PART2_ACTS[s.part2.act], done = A.quests.filter(q => s.completedQuests.includes(q)).length;
        this.$('chapterBar').style.display = '';
        this.$('chapterLabel').textContent = s.part2.ended ? 'Phần 2 · Hoàn thành' : `Phần 2 · Hồi ${s.part2.act}/8 · ${A.title}`;
        this.$('chapterFill').style.width = (s.part2.ended ? 100 : done / A.quests.length * 100) + '%';
      } else if (s && g.mode !== 'sandbox' && !s.storyComplete) {
        const C = G.CHAPTERS[s.currentChapter], done = C.quests.filter(q => s.completedQuests.includes(q)).length;
        this.$('chapterBar').style.display = '';
        this.$('chapterLabel').textContent = `Chương ${s.currentChapter}/8 · ${C.title}`;
        this.$('chapterFill').style.width = (done / C.quests.length * 100) + '%';
      } else this.$('chapterBar').style.display = 'none';
    }
    // ability bar: weapon (combo pips / draw / reload / ammo), heavy, guard, dodge, Song Hỏa — radial cooldowns
    updateAbilities() {
      const g = this.game, W = g.weapons, box = this.$('abilities'), s = g.state, P = g.player;
      if (!W || !s) { box.style.display = 'none'; return; }
      const inFight = g.inFight && g.inFight();
      const wid = W.forced || W.held(), wp = G.WEAPONS[wid], cls = G.Combat.weaponClass(wid);
      // [Đợt 2 – A2-13] the bar used to be rebuilt through innerHTML on every frame while any cooldown ran (--p changes each frame): the slots are built
      // once per STRUCTURE (keys / icons / labels / classes / pips / whether a cooldown ring is shown) and only `--p` + the seconds text are written afterwards.
      const sigs = [], dyn = [], A2ui = !(G.A2 && G.A2.off('noui'));
      const slot = (key, icon, label, opts) => {
        opts = opts || {};
        const p = opts.p ? Math.round(opts.p * 100) : 0;
        sigs.push(key + '|' + icon + '|' + label + '|' + (opts.cls || '') + '|' + (opts.pips || '') + '|' + (p > 0 ? 1 : 0) + '|' + (p > 0 && !opts.t ? 0 : 1)); dyn.push([p, opts.t || '']);
        return `<div class="ab ${opts.cls || ''}"><b>${key}</b><span class="ic">${icon}</span><span class="lb">${label}</span>${opts.pips || ''}${p > 0 ? `<i class="cdv" style="--p:${p}%"></i><span class="cdt">${opts.t || ''}</span>` : ''}</div>`;
      };
      const parts = [];
      if (wp || inFight) {
        if (!wp || wp.kind === 'melee') {
          const pips = `<span class="pips">${[0, 1, 2].map(i => `<i class="${W.action && W.comboIdx >= i ? 'on' : ''}"></i>`).join('')}</span>`;
          parts.push(slot('LMB', cls === 'axe' ? '🪓' : cls === 'spear' ? '🔱' : cls === 'hammer' ? '🔨' : cls === 'fists' ? '👊' : '⚔', 'Combo', { pips }));
          parts.push(slot('RMB', '💥', 'Đòn mạnh'));
        } else if (cls === 'bow') parts.push(slot('LMB', '🏹', `Tên ${W.infiniteAmmo() ? '∞' : g.inventory.count(wp.ammo)}`, { cls: W.bow.drawing ? 'on' : '' }));
        else if (cls === 'crossbow') parts.push(slot('LMB', '🎯', W.xbow.loaded ? 'Đã nạp' : 'Đang nạp', { cls: W.xbow.loaded ? 'ready' : '', p: W.xbow.loaded ? 0 : Math.max(0, W.xbow.reload / wp.reload), t: '' }));
        else if (cls === 'bomb') parts.push(slot('LMB', '💣', 'x' + g.inventory.count(wid)));
      }
      if (W.hasShield() && (inFight || W.blocking)) parts.push(slot('C', '🛡', W.guardCd > 0 ? 'Vỡ thế' : W.blocking ? 'Đang đỡ' : 'Khiên', { cls: W.guardCd > 0 ? 'broken' : W.blocking ? 'on' : '', p: W.guardCd > 0 ? W.guardCd / 1.4 : 0, t: W.guardCd > 0 ? W.guardCd.toFixed(1) : '' }));
      if (inFight) parts.push(slot('F', '💨', 'Né', { p: P.dodgeCd > 0 ? P.dodgeCd / 0.75 : 0 }));
      const son = g.mode === 'part3' && g.part3.sonSlots && g.part3.sonSlots();
      if (son) for (const [k, ic, lb, cd, max] of son) parts.push(slot(k, ic, lb, { cls: cd > 0 ? '' : 'ready', p: cd / max, t: cd > 0 ? cd.toFixed(1) : '' }));
      if (s.songHoaUnlocked) { const cd = W.songCd; parts.push(slot('R', '🔥', 'Song Hỏa', { cls: cd > 0 ? '' : 'ready', p: cd / 6, t: cd > 0 ? cd.toFixed(1) : '' })); }
      const armor = P && P.char && P.char.songHoaArmor;
      if (armor && armor.active) {
        const abilitySlots = [['Z', '💨', 'Dash', 'dash', 4.5], ['X', '🛡', 'Guard', 'guard', 8], ['V', '⚔', 'Twin', 'twin', 3.2], ['B', '✦', 'Overdrive', 'overdrive', 18]];
        for (const [k, ic, lb, id, max] of abilitySlots) { const cd = armor.cooldowns[id] || 0; parts.push(slot(k, ic, lb, { cls: cd > 0 ? '' : 'ready', p: cd / max, t: cd > 0 ? cd.toFixed(1) : '' })); }
      }
      const html = parts.join('');
      if (!A2ui) { if (box.dataset.h !== html) { box.dataset.h = html; box.innerHTML = html; } }
      else {
        const sig = sigs.join('\n');
        if (box._sig !== sig) { // structure changed: rebuild once, remember the two nodes of every slot that can change
          box._sig = sig; box.innerHTML = html;
          box._cd = [...box.children].map(el => ({ v: el.querySelector('.cdv'), t: el.querySelector('.cdt'), p: -1, s: null }));
        } else {
          for (let i = 0; i < dyn.length; i++) {
            const c = box._cd[i]; if (!c) continue;
            if (c.v && c.p !== dyn[i][0]) { c.p = dyn[i][0]; c.v.style.setProperty('--p', c.p + '%'); }
            if (c.t && c.s !== dyn[i][1]) { c.s = dyn[i][1]; c.t.textContent = c.s; }
          }
        }
      }
      box.style.display = html ? '' : 'none';
      // bow charge ring around the crosshair
      const ring = this.$('chargeRing');
      if (W.bow.drawing) { ring.style.display = ''; ring.style.setProperty('--p', Math.round(W.bow.draw * 100) + '%'); ring.classList.toggle('full', W.bow.draw >= 0.98); } else ring.style.display = 'none';
      // target frame (non-boss soft / locked target)
      const tf = this.$('targetFrame'), t = W.softTarget;
      if (t && t.alive && t.kind !== 'boss' && t.max < 9000) {
        tf.style.display = ''; tf.classList.toggle('locked', t === W.lockTarget);
        tf.querySelector('b').textContent = (t === W.lockTarget ? '🔒 ' : '') + (t.name || '');
        tf.querySelector('i').style.width = Math.max(0, t.hp / t.max * 100) + '%';
        const st = []; if (t.status && t.status.burn) st.push('🔥 Bỏng'); if (t.status && t.status.mark) st.push('✦ Bị đánh dấu'); if (t.staggerT > 0) st.push('💫 Choáng'); if (t.guard && t.guard.active) st.push('🛡 Đang đỡ');
        tf.querySelector('.tf-st').textContent = st.join(' · ');
      } else tf.style.display = 'none';
    }
    // full combat HUD for any encounter (boss bar with phases, minions, allies)
    renderCombat(m) {
      const boss = m.boss && m.boss.alive && !m.boss.yielded ? m.boss : m.entities.find(e => e.kind === 'boss' && e.alive && !e.yielded && !e.passive);
      const bp = this.$('bossPanel');
      if (boss) {
        bp.style.display = 'block'; // the stylesheet hides it by default, so '' would not show it
        this.$('bpName').textContent = boss.name;
        const ph = boss.currentPhase && boss.currentPhase(); this.$('bpPhase').textContent = ph ? ph.name : ''; this.$('bpPhase').style.display = ph ? '' : 'none';
        const k = Math.max(0, boss.hp / boss.max * 100);
        bp.querySelector('.fill').style.width = k + '%'; bp.querySelector('.trail').style.width = k + '%';
        const marks = (boss.phases || []).filter(p => p.at < 1).map(p => `<i style="left:${p.at * 100}%"></i>`).join('');
        const mk = bp.querySelector('.marks'); if (mk.dataset.h !== marks) { mk.dataset.h = marks; mk.innerHTML = marks; }
        this.$('bpHp').textContent = Math.ceil(boss.hp) + ' / ' + boss.max + (boss.staggerT > 0 ? '  ·  CHOÁNG' : '');
      } else bp.style.display = 'none';
      const minions = m.enemies().filter(e => e.alive && e !== boss && !e.passive).slice(0, 6);
      const duel = m.name === 'duel';
      this.$('minionList').innerHTML = minions.map(e => `<div class="mn${duel ? ' duel' : ''}${e.kind === 'boss' ? ' boss2' : ''}"><span>${e.kind === 'boss' ? '☠ ' : ''}${G.esc(e.name)}</span><div class="b"><i style="width:${Math.max(0, e.hp / e.max * 100)}%"></i></div></div>`).join('')
        + (duel ? m.enemies().filter(e => !e.alive).map(e => `<div class="mn duel"><span>${G.esc(e.name)} — BỊ HẠ GỤC</span></div>`).join('') : '');
      const icons = { tank: '🛡', archer: '🏹', support: '✚', duelist: '⚔' };
      this.$('allyFrames').innerHTML = m.entities.filter(e => e.team === 'hero').map(e => `<div class="af${e.downed ? ' down' : ''}"><b>${icons[e.role] || ''} ${G.esc(e.name)}</b><small>${e.downed ? 'gục' : Math.ceil(e.hp) + '/' + e.max}</small><div class="b"><i style="width:${Math.max(0, e.hp / e.max * 100)}%"></i></div>${e.mana != null ? `<div class="mana" title="Mana"><i style="width:${Math.max(0, e.mana / (e.maxMana || 100) * 100)}%"></i></div>` : ''}${e.skillLabel ? '<span class="st">⚡ ' + G.esc(e.skillLabel) + '</span>' : ''}${e.retreating ? '<span class="st">rút lui hồi sức</span>' : e.status && e.status.regen ? '<span class="st">đang hồi máu</span>' : ''}</div>`).join('');
    }
    updateQuest() {
      const g = this.game, q = g.quests.active(), box = this.$('questTracker');
      if (!q || g.mode === 'sandbox') { box.style.display = 'none'; return; }
      box.style.display = '';
      this.$('qtTitle').textContent = g.quests.describe(q.id);
      this.$('qtDesc').textContent = q.desc || '';
    }
    questBanner(top, title, good) {
      const b = this.$('banner');
      b.innerHTML = `<small>${G.esc(top)}</small><b>${G.esc(title)}</b>`;
      b.className = 'banner show' + (good ? ' good' : '');
      clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('show'), 2800);
    }
    hint(text, t) { const h = this.$('hint'); h.textContent = text; h.classList.add('show'); this.hintT = t || 2.6; }
    toast(text) {
      const t = G.el('div', 'toast', G.esc(text)); this.$('toasts').appendChild(t);
      setTimeout(() => t.classList.add('out'), 2200); setTimeout(() => t.remove(), 2700);
    }
    itemToast(id, n) {
      const t = G.el('div', 'toast item', `<img src="${G.iconURL(G.itemIcon(id))}"> +${n} ${G.esc(G.itemName(id))}`); this.$('toasts').appendChild(t);
      setTimeout(() => t.classList.add('out'), 1600); setTimeout(() => t.remove(), 2100);
    }
    prompt(text) { // [Đợt 2 – A2-13] called every frame: innerHTML only when the text changed (was re-parsed 60 times a second)
      const p = this.$('prompt'), keep = !(G.A2 && G.A2.off('noui'));
      if (text) { if (!keep || this._prm !== text || p.innerHTML === '') { p.innerHTML = text; this._prm = text; } if (!p.classList.contains('show')) p.classList.add('show'); }
      else { this._prm = null; if (p.classList.contains('show')) p.classList.remove('show'); }
    }
    fade(out, dur) { const f = this.$('fader'); f.style.transitionDuration = (dur || 0.5) + 's'; f.classList.toggle('on', !!out); }
    caption(text) { const c = this.$('caption'); if (text) { c.textContent = text; c.classList.add('show'); } else c.classList.remove('show'); }
    damageFlash() { const d = this.$('dmgFlash'); d.classList.remove('on'); void d.offsetWidth; d.classList.add('on'); }
    chapterCard(n, title, sub) {
      const c = this.$('chapterCard');
      c.innerHTML = `<small>${typeof n === 'number' ? 'CHƯƠNG ' + n : n}</small><h2>${G.esc(title)}</h2><p>${G.esc(sub || '')}</p>`;
      c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
    }
    // waypoint marker projected to screen
    waypoint(p) { this.wp = p; if (!p) this.$('waypoint').style.display = 'none'; }
    updateWaypoint() {
      const el = this.$('waypoint');
      if (!this.wp || this.game.cutscene.active) { el.style.display = 'none'; return; }
      const v = new THREE.Vector3(this.wp.x, this.wp.y, this.wp.z).project(this.game.camera);
      const behind = v.z > 1;
      let x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
      if (behind) { x = innerWidth - x; y = innerHeight - 40; }
      x = G.clamp(x, 30, innerWidth - 30); y = G.clamp(y, 60, innerHeight - 110);
      const d = this.game.player.pos.distanceTo(new THREE.Vector3(this.wp.x, this.wp.y, this.wp.z));
      el.style.display = ''; el.style.transform = `translate(${x}px, ${y}px)`;
      el.querySelector('span').textContent = Math.round(d) + 'm';
    }
    // -------------------------------------------------------------- modals
    openModal(id) {
      if (this.modal && this.modal !== id) this.closeModal(this.modal);
      this.modal = id; this.show(id); this.game.input.unlock(); this.game.input.reset();
    }
    closeModal(id) {
      if (!this.isShown(id)) return;
      this.hide(id); if (this.modal === id) this.modal = null;
      if (id === 'puzzle') this.game.puzzle.open = false;
      this.game.input.reset(); this.game.lockSoon();
    }
    openInventory() {
      this.renderInventory(); this.openModal('inventory');
    }
    renderInventory() {
      const g = this.game, inv = g.inventory, grid = this.$('invGrid'), hb = this.$('invHotbar');
      grid.innerHTML = ''; hb.innerHTML = '';
      const mk = (i, parent) => {
        const d = G.el('div', 'slot' + (this._pick === i ? ' picked' : '') + (i === inv.selected ? ' active' : ''));
        this.fillSlot(d, inv.slots[i], i < 9 ? i + 1 : 0, i === inv.selected);
        if (this._pick === i) d.classList.add('picked');
        d.onclick = () => {
          if (this._pick == null) { if (inv.slots[i]) this._pick = i; }
          else { inv.swap(this._pick, i); this._pick = null; g.audio.play('ui'); }
          this.renderInventory();
        };
        parent.appendChild(d);
      };
      for (let i = 9; i < 36; i++) mk(i, grid);
      for (let i = 0; i < 9; i++) mk(i, hb);
      const rl = this.$('recipes'); rl.innerHTML = '';
      for (const r of g.crafting.recipes) {
        const can = g.crafting.can(r);
        const need = r.need.map(([id, n]) => `<span class="${inv.count(id) >= n ? 'ok' : 'no'}"><img src="${G.iconURL(G.itemIcon(id))}">${n} ${G.esc(G.itemName(id))}</span>`).join(' + ');
        const b = G.el('button', 'recipe' + (can ? '' : ' off'), `<img class="out" src="${G.iconURL(G.itemIcon(r.out[0]))}"><div><b>${G.esc(r.label)}</b><div class="need">${need}</div></div>`);
        b.disabled = !can;
        b.onclick = () => { if (g.crafting.craft(r.id)) { g.audio.play('place'); this.toast('Đã chế tạo: ' + r.label); } else g.audio.play('wrong'); this.renderInventory(); };
        rl.appendChild(b);
      }
    }
    openQuestLog() {
      const g = this.game, s = g.state, box = this.$('questList'); box.innerHTML = '';
      if (g.mode === 'sandbox') box.innerHTML = '<p>Chế độ Sandbox không có nhiệm vụ. Hãy xây thoả thích!</p>';
      else if (g.mode === 'part2') {
        const p2 = s.part2;
        for (let n = 1; n <= p2.act; n++) {
          const A = G.PART2_ACTS[n], sec = G.el('div', 'ql-ch', `<h4>Hồi ${n} — ${G.esc(A.title)}</h4>`);
          for (const id of A.quests) {
            const d = g.quests.defs[id], doneQ = s.completedQuests.includes(id), act = s.activeQuest === id;
            if (!d || (!doneQ && !act)) continue;
            sec.appendChild(G.el('div', 'ql-q' + (doneQ ? ' done' : ' act'), `<b>${doneQ ? '✔' : '►'} ${G.esc(g.quests.describe(id))}</b>${act ? `<p>${G.esc(d.desc || '')}</p>` : ''}`));
          }
          box.appendChild(sec);
        }
        if (p2.ended) box.appendChild(G.el('p', 'ql-end', '★ Đã hoàn thành: PART II — THE SKULL ISLAND'));
        const out = p2.bossOutcome || {};
        box.appendChild(G.el('p', 'ql-stats', `Vàng kho báu: ${p2.goldVault} · Dầu mỏ: ${p2.oilCollected} thùng · Song Hỏa: ${s.songHoaUnlocked ? 'đã mở' : 'chưa'} · Boss: ${out.zoro && out.zoro.yielded ? 'cả hai đã chịu thua' : out.luffy ? 'Luffy Đạt chịu thua' : '—'}`));
      }
      else if (g.mode === 'island') box.innerHTML = '<p>🏝 <b>Đảo Đầu Lâu</b> — bản đồ chuẩn bị cho Phần 2. Chưa có nhiệm vụ: hãy khám phá làng, rừng, hồ, thác nước, điểm ngắm cảnh trên núi và hang động bí ẩn.</p>';
      else {
        for (let n = 1; n <= Math.min(8, s.unlockedChapter); n++) {
          const C = G.CHAPTERS[n];
          const sec = G.el('div', 'ql-ch', `<h4>Chương ${n} — ${G.esc(C.title)}</h4>`);
          for (const id of C.quests) {
            const d = g.quests.defs[id], doneQ = s.completedQuests.includes(id), act = s.activeQuest === id;
            if (!doneQ && !act) continue;
            sec.appendChild(G.el('div', 'ql-q' + (doneQ ? ' done' : ' act'), `<b>${doneQ ? '✔' : '►'} ${G.esc(g.quests.describe(id))}</b>${act ? `<p>${G.esc(d.desc || '')}</p>` : ''}`));
          }
          box.appendChild(sec);
        }
        if (s.storyComplete) box.appendChild(G.el('p', 'ql-end', '★ Đã hoàn thành: THE END — HUYỀN THOẠI DÔN & LÔN'));
        const stats = `Vàng đã đào: ${s.goldCollected} · Câu đố đúng: ${g.puzzle.correctCount()}/5 · Kết quả PvP: ${s.combatResult === 'lonVictory' ? 'Lôn thắng' : s.combatResult === 'lonDefeated' ? 'Lôn thua (đang thử lại)' : '—'}`;
        box.appendChild(G.el('p', 'ql-stats', stats));
      }
      this.openModal('questLog');
    }
    openContract(onSigned) {
      const $ = this.$, scroll = $('contractScroll'), chk = $('contractCheck'), sign = $('btnSign'), cv = $('signPad');
      chk.checked = false; chk.disabled = true; sign.disabled = true; scroll.scrollTop = 0;
      $('contractStatus').textContent = 'Hãy đọc và kéo xuống cuối hợp đồng.';
      const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, cv.width, cv.height); ctx.strokeStyle = '#1a2a6a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      let ink = 0, drawing = false, last = null;
      const upd = () => { sign.disabled = !(chk.checked && ink > 120); if (!chk.disabled && !chk.checked) $('contractStatus').textContent = 'Tick ô xác nhận đã đọc.'; else if (chk.checked && ink <= 120) $('contractStatus').textContent = 'Ký tên vào khung bên dưới (kéo chuột).'; else if (chk.checked) $('contractStatus').textContent = 'Sẵn sàng ký!'; };
      scroll.onscroll = () => { if (scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 8) { chk.disabled = false; upd(); } };
      chk.onchange = upd;
      const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
      cv.onpointerdown = e => { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); };
      cv.onpointermove = e => { if (!drawing) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); ink += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; upd(); };
      cv.onpointerup = cv.onpointercancel = () => { drawing = false; };
      $('btnClearSign').onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); ink = 0; upd(); };
      sign.onclick = () => { if (sign.disabled) return; this.closeModal('contract'); this.game.audio.play('quest'); onSigned(); };
      this.openModal('contract');
    }
    // -------------------------------------------------------------- combat HUD
    showCombatHud(on) { this.$('bossBars').style.display = 'none'; this.$('combatHud').style.display = on ? '' : 'none'; }
    updateCombatHud(list, alliesText) {
      this.$('bossBars').innerHTML = list.map(e => `<div class="boss"><b style="color:${e.color}">${G.esc(e.name)}</b><div class="bar"><i style="width:${e.hp / e.max * 100}%;background:${e.hp ? e.color : '#555'}"></i></div><span>${e.hp ? e.hp + '/' + e.max : 'BỊ HẠ GỤC'}</span></div>`).join('')
        + (alliesText ? `<div class="allies">Đồng đội: ${G.esc(alliesText)}</div>` : '');
    }
    combatLost(onRetry, text) {
      this.$('loseText').textContent = text || 'Lôn đã gục ngã! Nhôn và Chôn đang nhảy múa ăn mừng... Nhưng chiến binh thật sự không bỏ cuộc.';
      this.$('btnRetry').onclick = () => { this.closeModal('loseBox'); onRetry(); };
      this.openModal('loseBox');
    }
    chapterComplete(n, title, nextTitle, onNext) {
      this.$('ccTitle').textContent = 'HOÀN THÀNH CHƯƠNG ' + n;
      this.$('ccSub').textContent = title;
      this.$('ccNext').textContent = 'Tiếp theo: Chương ' + (n + 1) + ' — ' + nextTitle;
      this.$('btnCcNext').onclick = () => { this.closeModal('chapterDone'); onNext(); };
      this.openModal('chapterDone');
    }
    ending() { this.game.input.unlock(); this.show('endingScreen'); }
    part3Ending() { this.game.input.unlock(); this.game.audio.play('win'); this.show('part3Ending'); }
    part2Ending() { this.game.input.unlock(); this.game.audio.play('win'); this.show('part2Ending'); }
  }
  G.UIManager = UIManager;
})();
