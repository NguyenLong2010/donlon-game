// audio_c.js — Claude (part C), 26/11/2026. Puts the user's approved sound picks (Downloads/audio_choices.json, listening page
// A5) into the game. The clips themselves were cut and loudness-levelled by pipeline_C/audio_prepare.js (user: "mọi âm lượng ko
// được quá to, ở mức vừa phải": sfx -22 dB mean, ambience -30 dB, music -24 dB, peaks <= -3 dBFS) and installed by
// pipeline_C/install_audio_c.js (sfx -> outputs/sounds/<event>/ -> src/sounds.js, music/ambience -> outputs/music/v2/).
// This file only steers WHICH clip plays (audio.js is not edited):
//   - Parts 2-4 (any world but Part 1's 'main') use the "_cine" variant of an effect when one exists (Part 1 stays lively);
//   - in a boss fight, 'roar' plays that boss's own roar (boss_<id>_roar / _cine);
//   - music: one track per zone / fight / boss from outputs/music/v2 (22 new tracks), crossfaded like audio.js does;
//   - ambience: a quiet looping bed per zone (13 loops), under the music, following the SFX volume.
// ?oldaudio turns all of it off (the old Kenney / OpenGameArt sounds folder backup is in _backup/C_GD1/sounds).
'use strict';
(function () {
  if (new URLSearchParams(location.search).has('oldaudio') || !G.AudioManager) return;
  const P = G.AudioManager.prototype, play0 = P.play, music0 = P.music;
  const game = () => G.game;
  function activeFight() { return G.Combat && G.Combat.managers ? [...G.Combat.managers].find(m => m.active) : null; }
  function bossId() {
    const f = activeFight(); if (!f || !f.entities) return null;
    const e = f.entities.find(x => x.alive !== false && (x.kind === 'boss' || x === f.boss) && x.team !== 'hero') || f.boss; if (!e) return null;
    const s = ((e.id || '') + ' ' + (e.name || '')).toLowerCase();
    if (/salaza/.test(s)) return 'salaza'; if (/talos/.test(s)) return 'talos'; if (/camera/.test(s)) return 'cameraman'; if (/tv ?man|tvman/.test(s)) return 'tvman';
    if (/iron/.test(s)) return 'ironman'; if (/mr\.? ?x|mrx/.test(s)) return 'mrx'; if (/zoro|sơn|son/.test(s)) return 'son'; if (/luffy|đạt|dat/.test(s)) return 'dat';
    return 'other';
  }
  const cine = () => { const g = game(); return !!(g && g.worldId && g.worldId !== 'main'); };
  P.play = function (name, arg) {
    try {
      if (!this.ensure()) return play0.call(this, name, arg);
      let n = name;
      if (name === 'roar') { const b = bossId(); if (b) { const k = 'boss_' + b + '_roar'; if (cine() && this.has(k + '_cine')) n = k + '_cine'; else if (this.has(k)) n = k; } }
      if (n === name && name !== 'step' && cine() && !arg && this.has(name + '_cine')) n = name + '_cine'; // [C] 'step' never: the ice-on-concrete scuff next to the grass step sounded like two surfaces at once
      return play0.call(this, n, arg);
    } catch (e) { return play0.call(this, name, arg); }
  };
  // ---------------------------------------------------------------------------------------- music + ambience
  const BOSS_MUSIC = { son: 'music_boss_son', dat: 'music_boss_son', salaza: 'music_boss_salaza', mrx: 'music_boss_mrx', ironman: 'music_boss_mrx', talos: 'music_boss_talos', cameraman: 'music_boss_talos', tvman: 'music_boss_final', other: 'music_boss_final' };
  function pick(oldTrack) {
    const g = game(); if (!g) return { m: null, a: null };
    if (g.mode === 'trailer') return { m: null, a: null, old: true };
    if (oldTrack === 'menu' || g.mode === 'menu' || !g.player) return { m: 'music_menu', a: null };
    const w = g.worldId, P0 = g.player.pos;
    if (oldTrack === 'boss') return { m: BOSS_MUSIC[bossId() || 'other'], a: null };
    if (oldTrack === 'battle') return { m: w === 'main' ? 'music_battle_p1' : 'music_battle_cine', a: null };
    if (w === 'main') {
      const reg = G.regionAt ? G.regionAt(P0.x, P0.z) : '';
      const a = { village: 'amb_p1_village', tribe: 'amb_p1_forest', parkour: 'amb_p1_lava_canyon', arena: 'amb_p1_arena', farm: 'amb_p1_farm' }[reg] || 'amb_p1_village';
      const m = { town: 'music_p1_village', calm: 'music_p1_farm', explore: 'music_p1_forest', tense: reg === 'tribe' ? 'music_p1_forest' : 'music_p1_tense', temple: 'music_p1_temple', cave: 'music_p1_mine' }[oldTrack] || 'music_p1_village';
      return { m, a };
    }
    if (w === 'island') return oldTrack === 'cave' ? { m: 'music_p2_cave', a: 'amb_p2_skull_cave' } : { m: oldTrack === 'islandtown' ? 'music_p2_islandtown' : 'music_p2_island', a: 'amb_p2_island_waves' };
    if (w === 're4') {
      const ar = G.re4AreaAt ? G.re4AreaAt(P0, g.world) : '';
      if (/Khu công nghiệp|Cổng bảo vệ|Bãi chứa|Nhà máy/.test(ar)) return { m: 'music_p3_industrial', a: 'amb_p3_industrial' };
      if (/Đấu trường|Căn cứ|Phòng|Giếng|Dưới lòng đất/.test(ar)) return { m: 'music_p3_base', a: 'amb_p3_underground_base' };
      return { m: 'music_p3_village', a: 'amb_p3_village' };
    }
    if (w === 'vietnam' || w === 'hanoi') return oldTrack === 'tense' ? { m: 'music_p4_underground', a: 'amb_p3_underground_base' } : { m: 'music_p4_city', a: w === 'hanoi' ? 'amb_p4_hanoi' : 'amb_p4_dongnai' };
    if (w === 'truongsa') return oldTrack === 'cave' ? { m: 'music_p4_underground', a: 'amb_p3_underground_base' } : { m: 'music_p4_truongsa', a: 'amb_p4_truongsa' };
    return { m: null, a: null, old: true };
  }
  const base = () => (G.MUSIC_BASE || (/\/game\//.test(location.pathname) ? '../music/' : 'music/')) + 'v2/';
  function mix(self, set, want, dt, level, fade) {
    if (want && !set[want]) {
      const el = new Audio(base() + want + '.ogg'); el.loop = true; el.preload = 'auto'; el.volume = 0;
      set[want] = { el, v: 0, playing: false, failed: false }; el.addEventListener('error', () => { set[want].failed = true; });
    }
    for (const id in set) {
      const t = set[id], go = id === want ? 1 : 0;
      t.v += Math.sign(go - t.v) * Math.min(Math.abs(go - t.v), dt / fade);
      if (t.v > 0.001 && !t.failed) {
        if (!t.playing && self.unlocked) { t.playing = true; if (go && t.v < 0.05) t.el.currentTime = 0; const p = t.el.play(); if (p && p.catch) p.catch(() => { t.playing = false; self.unlocked = false; }); }
        t.el.volume = Math.max(0, Math.min(1, t.v * t.v * level));
      } else if (t.playing) { t.el.pause(); t.playing = false; }
    }
    return set[want] && set[want].failed;
  }
  P.music = function (dt, track, duck) {
    let sel; try { sel = pick(track); } catch (e) { sel = { old: true }; }
    if (sel.old) return music0.call(this, dt, track, duck);
    music0.call(this, dt, null, duck);                                        // fade out the old tracks (and set up unlocking)
    this._v2m = this._v2m || {}; this._v2a = this._v2a || {};
    const s = this.settings, master = s.muted ? 0 : s.volume;
    const failed = mix(this, this._v2m, sel.m, dt, master * s.music * (duck ? 0.4 : 1) * 0.8, track === 'battle' || track === 'boss' ? 1.2 : 2.5);
    mix(this, this._v2a, sel.a, dt, master * (s.sfx == null ? 1 : s.sfx) * (duck ? 0.5 : 1) * 0.55, 3);
    if (failed) music0.call(this, dt, track, duck);                          // a missing v2 file: the old track keeps playing
  };
  G.AudioC = { pick, bossId };
})();
