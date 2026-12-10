// audio.js — AudioManager: plays REAL recorded sounds (Kenney CC0 packs, embedded by tools/build-assets.js as
// G.SOUND_DATA = { event: [dataURI, ...] }). No synthesized beeps any more.
//   play(name, arg)   one-shot; picks a random variant, slight pitch variation; arg selects a surface variant
//                     ('wood' / 'grass' / 'sand' -> event_wood ...) when such a folder exists
//   music(dt, track)  looping background music per zone (outputs/music/*.ogg, CC0), crossfaded; the game picks
//                     the track every frame (GameApp.musicTrack). startMusic(mood) only steers the trailer.
// To change a sound: replace the files in outputs/sounds/<event>/ and run node game/tools/build.js.
'use strict';
(function () {
  // [volume, pitch range, minimum gap between two plays (s), base playback rate, max length (s, faded out)]
  const CFG = {
    dig: [0.45, 0.12, 0.15], dig_wood: [0.5, 0.1, 0.15], dig_grass: [0.55, 0.1, 0.15],
    break: [0.7, 0.1], break_wood: [0.7, 0.1], break_grass: [0.7, 0.1], place: [0.55, 0.12],
    step: [0.22, 0.1, 0.12], step_grass: [0.26, 0.1, 0.12], step_wood: [0.26, 0.1, 0.12], step_sand: [0.24, 0.1, 0.12],
    jump: [0.35, 0.1], land: [0.4, 0.1, 0.15], bounce: [0.7, 0.05], hit: [0.75, 0.12, 0.04], hurt: [0.8, 0.08, 0.1],
    swing: [0.5, 0.15, 0.05], block: [0.75, 0.1, 0.06], dodge: [0.55, 0.1], explode: [0.85, 0.12, 0.05],
    correct: [0.55, 0], wrong: [0.5, 0], quest: [0.6, 0, 0.3], checkpoint: [0.5, 0, 0.3, 1, 2.4], chapter: [0.6, 0], win: [0.6, 0], lose: [0.55, 0],
    gold: [0.8, 0.08], pickup: [0.45, 0.1, 0.05], talk: [0.16, 0.15, 0.06], ui: [0.5, 0.05, 0.03], fall: [0.7, 0], till: [0.6, 0.1],
    water: [0.5, 0.15], songhoa: [0.9, 0.05, 0, 1.15, 1.2], magic: [0.65, 0.12, 0.08], teleport: [0.65, 0.1], heli: [0.8, 0, 0, 1, 3.2],
    roar: [1.0, 0.05, 0, 0.62, 1.6], quake: [1.0, 0.05, 0, 0.8, 1.8], door: [0.6, 0.05],
    // combat-specific (each action sounds different)
    swingHeavy: [0.6, 0.08, 0.05, 0.8], hitArmor: [0.65, 0.12, 0.04], stagger: [0.6, 0.1, 0.15], parry: [0.7, 0.05, 0.1],
    guardBreak: [0.75, 0.05, 0.2], slam: [0.8, 0.1, 0.1, 0.85], arrowHit: [0.5, 0.15, 0.03], bowDraw: [0.45, 0.1, 0.2],
    bowRelease: [0.55, 0.12, 0.05, 1.3], reload: [0.55, 0.05, 0.3], reloadDone: [0.6, 0.05]
  };
  // loudness normalisation measured once per clip: jingles / musical stings are brought to a calm -24 dBFS RMS;
  // any other clip louder than -16 dBFS RMS is turned down to it (never boosted)
  const MUSICAL = /^(quest|chapter|checkpoint|win|lose|correct|wrong|mood_)/;
  function normGain(ev, buf) {
    const d = buf.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const rmsDb = 20 * Math.log10(Math.sqrt(s / Math.max(1, d.length)) || 1e-6);
    const target = MUSICAL.test(ev) ? -24 : Math.min(rmsDb, -16);
    return Math.max(0.15, Math.min(2.5, Math.pow(10, (target - rmsDb) / 20)));
  }
  class AudioManager {
    constructor(settings) {
      this.settings = settings; this.ctx = null; this.master = null; this.musicGain = null;
      this.buffers = {}; this.loading = null; this.last = {}; this.sting = null; this.mood = null;
    }
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
      try {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
        this.ctx = new AC(); this.master = this.ctx.createGain();
        // ear protection: a gentle compressor/limiter before the speakers, so stacked or loud clips never blast
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.25;
        this.master.connect(comp); comp.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain(); this.musicGain.connect(this.master);
        this.applyVolume(); this.load(); return true;
      } catch (e) { return false; }
    }
    // decode every embedded sound once (small files, a few hundred ms in total)
    load() {
      if (this.loading) return this.loading;
      const data = G.SOUND_DATA || {}, jobs = [];
      /* [Đợt 2 – A2 / C-13] the base64 -> bytes conversion of every embedded sound ran in ONE task on the first click (a visible hitch), and the base64
         strings of sounds.js then stayed in the heap for ever. Now: one sound per timer turn, and each event's strings are deleted once queued for
         decoding. ?noaudiolazy / ?oldload = old behaviour. */
      const lazy = !(G.A2 && G.A2.off && G.A2.off('noaudiolazy'));
      const one = ev => {
        this.buffers[ev] = [];
        data[ev].forEach(uri => {
          const b64 = uri.slice(uri.indexOf(',') + 1), bin = atob(b64), arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          jobs.push(new Promise(res => this.ctx.decodeAudioData(arr.buffer, buf => { buf.norm = normGain(ev, buf); this.buffers[ev].push(buf); res(); }, () => res())));
        });
        if (lazy) delete data[ev];
      };
      if (!lazy) { for (const ev in data) one(ev); return (this.loading = Promise.all(jobs)); }
      const evs = Object.keys(data);
      return (this.loading = (async () => { for (const ev of evs) { try { one(ev); } catch (e) { console.warn('[audio] decode', ev, e); } await new Promise(r => setTimeout(r, 0)); } await Promise.all(jobs); })());
    }
    applyVolume() {
      if (!this.master) return;
      const s = this.settings; this.master.gain.value = s.muted ? 0 : s.volume;
      this.musicGain.gain.value = s.music;
    }
    has(ev) { return !!(this.buffers[ev] && this.buffers[ev].length); }
    _play(ev, opts) {
      opts = opts || {};
      if (!this.ensure() || !this.has(ev)) return null;
      if (!opts.music && this.settings.sfx === 0) return null;
      const cfg = CFG[ev] || CFG[ev.split('_')[0]] || [0.6, 0.08, 0];
      const now = this.ctx.currentTime, gap = cfg[2] || 0;
      if (gap && this.last[ev] != null && now - this.last[ev] < gap) return null;
      this.last[ev] = now;
      const list = this.buffers[ev], buf = list[Math.floor(Math.random() * list.length)];
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      src.playbackRate.value = (cfg[3] || 1) * (1 + (Math.random() * 2 - 1) * (cfg[1] || 0));
      const sfx = opts.music ? 1 : (this.settings.sfx == null ? 1 : this.settings.sfx); // SFX slider (music has its own)
      const g = this.ctx.createGain(), vol = (opts.vol == null ? 1 : opts.vol) * cfg[0] * (buf.norm || 1) * sfx, t0 = now + (opts.delay || 0);
      g.gain.value = vol;
      src.connect(g); g.connect(opts.music ? this.musicGain : this.master);
      src.start(t0);
      if (cfg[4]) { const end = t0 + cfg[4]; g.gain.setValueAtTime(vol, Math.max(t0, end - 0.45)); g.gain.linearRampToValueAtTime(0.0001, end); src.stop(end + 0.05); } // long source clips: cut with a fade
      return src;
    }
    play(name, arg) {
      if (!this.ensure()) return;
      // surface variant: dig/break/step + 'wood' | 'grass' | 'sand'
      const ev = arg && this.has(name + '_' + arg) ? name + '_' + arg : name;
      if (!this.has(ev) && this.loading) { this.loading.then(() => this._play(ev)); return; } // first sounds while decoding
      this._play(ev);
    }
    // short musical sting when the mood changes (no synthesized background loop)
    // Since the zone music (music() below) the old short mood stings are no longer played: gameplay picks the
    // track from the zone / fight automatically; the trailer uses this mood as its forced track.
    startMusic(mood) { this.mood = mood || null; }
    stopMusic() { if (this.sting) { try { this.sting.stop(); } catch (e) { } } this.sting = null; this.mood = null; }

    // ---------------------------------------------------------------- background music per zone
    // Real CC0 music loops in outputs/music/ (streamed with <audio>, not embedded in the HTML).
    // music(dt, track) is called every frame with the wanted track id; tracks crossfade over ~2.5 s.
    music(dt, track, duck) {
      if (!this.tracks) {
        this.tracks = {};
        // browsers only allow audio after a click / key press
        const un = () => { this.unlocked = true; for (const id in this.tracks) this.tracks[id].playing = false; };
        ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, un, { capture: true }));
      }
      const base = G.MUSIC_BASE || (/\/game\//.test(location.pathname) ? '../music/' : 'music/');
      if (track && TRACKS[track] && !this.tracks[track]) {
        const el = new Audio(base + TRACKS[track]); el.loop = true; el.preload = 'auto'; el.volume = 0;
        this.tracks[track] = { el, v: 0, playing: false, failed: false };
        el.addEventListener('error', () => { this.tracks[track].failed = true; }); // missing music folder → silent, game unaffected
      }
      const fade = track === 'battle' || track === 'boss' ? 1.2 : 2.5; // fights kick in faster
      const s = this.settings, master = s.muted ? 0 : s.volume * s.music * (duck ? 0.4 : 1);
      for (const id in this.tracks) {
        const t = this.tracks[id], want = id === track ? 1 : 0;
        t.v += Math.sign(want - t.v) * Math.min(Math.abs(want - t.v), dt / fade);
        const vol = Math.max(0, Math.min(1, t.v * t.v * master * 0.8));
        if (t.v > 0.001 && !t.failed) {
          if (!t.playing && this.unlocked) {
            t.playing = true; if (want && t.v < 0.05) t.el.currentTime = 0; // a newly entered zone starts its tune from the top
            const p = t.el.play(); if (p && p.catch) p.catch(() => { t.playing = false; this.unlocked = false; }); // blocked → wait for the next click
          }
          t.el.volume = vol;
        } else if (t.playing) { t.el.pause(); t.playing = false; }
      }
    }
  }
  // zone / situation → file in outputs/music/
  const TRACKS = {
    menu: 'menu.ogg', town: 'town.ogg', calm: 'calm.ogg', explore: 'explore.ogg', tense: 'tense.ogg', temple: 'temple.ogg',
    cave: 'cave.ogg', island: 'island.ogg', islandtown: 'islandtown.ogg', battle: 'battle.mp3', boss: 'boss.ogg'
  };
  // old mood names used by the trailer / scripted moments → music track
  AudioManager.MOOD_TRACK = { village: 'town', tense: 'tense', cave: 'cave', fight: 'battle', fight2: 'boss' };
  G.AudioManager = AudioManager;
})();
