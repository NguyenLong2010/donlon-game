// save.js — SaveManager: versioned single-object save, validation, migration, backup, chapter snapshots
'use strict';
(function () {
  const VERSION = 3;
  // Part 2 schema (Part2SaveMigration adds it to older saves without touching Part 1 data)
  const part2Defaults = () => ({ act: 1, bossPhase: 'luffy', bossHealth: null, bossOutcome: {}, cloneStates: [], summonedSoldierStates: [], oilCollected: 0, goldVault: 0, diamondGear: false, ended: false });
  // Part 3 schema (story campaign on the Part 3 island)
  const part3Defaults = () => ({ ch: 1, maxCh: 1, stage: null, ended: false, witch: false, ultraManUnlocked: false, ultraManEquipped: false });
  const KEYS = {
    story: 'lafm_story_save_v1',
    backup: 'lafm_story_save_v1_backup',
    chapters: 'lafm_story_chapters_v1',
    replay: 'lafm_story_replay_v1',
    sandbox: 'lafm_sandbox_save_v1',
    island: 'lafm_island_save_v1',
    part2: 'lafm_part2_save_v1',
    island3: 'lafm_island3_save_v1', // Part 3 island (environment explore mode)
    vietnam: 'lafm_vietnam_save_v1',
    hanoi: 'lafm_hanoi_save_v1',
    truongsa: 'lafm_truongsa_save_v1',
    lonarmor: 'lafm_lonarmor_save_v1',
    part3: 'lafm_part3_save_v1',     // Part 3 story campaign
    part4: 'lafm_part4_save_v1',     // Part 4 story campaign (ULTRA-MAN: The Trường Sa Incident)
    settings: 'lafm_settings_v1'
  };

  function newState(mode) {
    return {
      version: VERSION, mode: mode || 'story', savedAt: 0,
      currentChapter: 1, unlockedChapter: 1,
      completedQuests: [], activeQuest: null, questProgress: {},
      playerPosition: null, playerYaw: 0, character: 'don', hp: 20,
      inventory: { slots: [], selected: 0 }, hotbar: 0,
      checkpoint: null, parkourCheckpoints: [],
      worldFlags: {}, worldEdits: {},
      puzzleAnswers: {}, combatResult: null, combatAttempts: 0,
      goldCollected: 0, goldOres: [],
      farmProgress: { cells: {}, delivered: false, harvested: 0 },
      storyComplete: false, chapterPending: null,
      world: 'main', islandEdits: {}, re4Edits: {}, hanoiEdits: {}, truongsaEdits: {}, // world + per-map block edits
      currentPart: mode === 'part2' ? 2 : mode === 'part3' ? 3 : ['hanoi', 'truongsa', 'lonarmor', 'part4'].includes(mode) ? 4 : 1, songHoaUnlocked: false, lonSongHoaArmor: false, part2: part2Defaults(), part3: part3Defaults()
    };
  }

  // Validate & repair a loaded object. Returns repaired state or null if unusable.
  function validate(s) {
    if (!s || typeof s !== 'object') return null;
    const d = newState(s.mode);
    const out = Object.assign(d, s);
    out.currentChapter = G.clamp(parseInt(out.currentChapter) || 1, 1, 8);
    out.unlockedChapter = G.clamp(parseInt(out.unlockedChapter) || out.currentChapter, out.currentChapter, 8);
    if (!Array.isArray(out.completedQuests)) out.completedQuests = [];
    out.completedQuests = out.completedQuests.filter(q => typeof q === 'string');
    if (typeof out.questProgress !== 'object' || !out.questProgress) out.questProgress = {};
    if (typeof out.worldFlags !== 'object' || !out.worldFlags) out.worldFlags = {};
    if (typeof out.worldEdits !== 'object' || !out.worldEdits) out.worldEdits = {};
    if (typeof out.puzzleAnswers !== 'object' || !out.puzzleAnswers) out.puzzleAnswers = {};
    if (!out.inventory || !Array.isArray(out.inventory.slots)) out.inventory = { slots: [], selected: 0 };
    if (!Array.isArray(out.goldOres)) out.goldOres = [];
    out.goldCollected = Math.max(0, parseInt(out.goldCollected) || 0);
    if (!out.farmProgress || typeof out.farmProgress.cells !== 'object') out.farmProgress = { cells: {}, delivered: false, harvested: 0 };
    if (!Array.isArray(out.parkourCheckpoints)) out.parkourCheckpoints = [];
    const p = out.playerPosition;
    if (p && !(isFinite(p.x) && isFinite(p.y) && isFinite(p.z))) out.playerPosition = null;
    if (!['don', 'lon'].includes(out.character)) out.character = 'don';
    if (!['main', 'island', 're4', 'vietnam', 'hanoi', 'truongsa'].includes(out.world)) out.world = 'main';
    if (out.world === 're4' && out.mode !== 'island3' && out.mode !== 'part3') out.world = 'main';
    if (out.world === 'vietnam' && out.mode !== 'vietnam' && out.mode !== 'part4') out.world = 'main';
    if (out.world === 'hanoi' && out.mode !== 'hanoi' && out.mode !== 'part4') out.world = 'main';
    if (out.world === 'truongsa' && out.mode !== 'truongsa' && out.mode !== 'lonarmor' && out.mode !== 'part4') out.world = 'main';
    if (out.mode === 'part3') out.world = 're4';
    out.part3 = Object.assign(part3Defaults(), out.part3 && typeof out.part3 === 'object' ? out.part3 : {});
    out.part3.ch = G.clamp(parseInt(out.part3.ch) || 1, 1, 6); out.part3.maxCh = G.clamp(parseInt(out.part3.maxCh) || out.part3.ch, out.part3.ch, 6);
    if (!['harbor', 'village', 'trio', 'giants', 'son', 'done', null].includes(out.part3.stage)) out.part3.stage = null;
    if (typeof out.re4Edits !== 'object' || !out.re4Edits) out.re4Edits = {};
    if (typeof out.islandEdits !== 'object' || !out.islandEdits) out.islandEdits = {};
    if (typeof out.hanoiEdits !== 'object' || !out.hanoiEdits) out.hanoiEdits = {};
    if (typeof out.truongsaEdits !== 'object' || !out.truongsaEdits) out.truongsaEdits = {};
    if (out.world === 'island' && !out.storyComplete && out.mode === 'story') out.world = 'main'; // island only after Part 1
    if (!out.part2 || typeof out.part2 !== 'object') out.part2 = part2Defaults();
    out.part2 = Object.assign(part2Defaults(), out.part2);
    out.part2.act = G.clamp(parseInt(out.part2.act) || 1, 1, 8);
    if (!['luffy', 'zoro1', 'zoro2', 'done'].includes(out.part2.bossPhase)) out.part2.bossPhase = 'luffy';
    for (const k of ['cloneStates', 'summonedSoldierStates']) if (!Array.isArray(out.part2[k])) out.part2[k] = [];
    if (typeof out.part2.bossOutcome !== 'object' || !out.part2.bossOutcome) out.part2.bossOutcome = {};
    out.songHoaUnlocked = !!out.songHoaUnlocked;
    out.lonSongHoaArmor = !!out.lonSongHoaArmor;
    out.currentPart = out.mode === 'part2' ? 2 : out.mode === 'part3' ? 3 : out.mode === 'part4' ? 4 : (out.currentPart || 1);
    return out;
  }

  // Schema migration
  function migrate(s) {
    if (!s) return s;
    if (!s.version || s.version < 2) {
      // v1 -> v2: goldOres list and parkourCheckpoints were added
      if (!Array.isArray(s.goldOres)) s.goldOres = [];
      if (!Array.isArray(s.parkourCheckpoints)) s.parkourCheckpoints = [];
      s.version = 2;
    }
    if (s.version < 3) { // v2 -> v3: Part 2 fields
      s.part2 = Object.assign(part2Defaults(), s.part2 || {});
      if (s.songHoaUnlocked == null) s.songHoaUnlocked = false;
      if (!s.currentPart) s.currentPart = s.mode === 'part2' ? 2 : 1;
      s.version = 3;
    }
    return s;
  }

  class SaveManager {
    constructor(events) { this.events = events; this.lastError = null; this.memory = {}; this.storageOK = this._test(); }
    _test() { try { const k = '__lafm_test'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch (e) { return false; } }
    _get(key) {
      try { return this.storageOK ? localStorage.getItem(key) : (this.memory[key] || null); } catch (e) { return this.memory[key] || null; }
    }
    _set(key, val) {
      try {
        if (this.storageOK) localStorage.setItem(key, val); else this.memory[key] = val;
        this.lastError = null; return true;
      } catch (e) {
        this.memory[key] = val;
        this.lastError = (e && (e.name === 'QuotaExceededError' || e.code === 22)) ? 'quota' : 'error';
        this.events.emit('saveError', this.lastError);
        return false;
      }
    }
    _del(key) { try { if (this.storageOK) localStorage.removeItem(key); } catch (e) { } delete this.memory[key]; }
    newState(mode) { return newState(mode); }
    keyFor(mode) { return mode === 'sandbox' ? KEYS.sandbox : mode === 'replay' ? KEYS.replay : mode === 'island' ? KEYS.island : mode === 'part2' ? KEYS.part2 : mode === 'island3' ? KEYS.island3 : mode === 'part3' ? KEYS.part3 : mode === 'vietnam' ? KEYS.vietnam : mode === 'hanoi' ? KEYS.hanoi : mode === 'truongsa' ? KEYS.truongsa : mode === 'lonarmor' ? KEYS.lonarmor : mode === 'part4' ? KEYS.part4 : KEYS.story; }
    load(mode) {
      const key = this.keyFor(mode || 'story');
      const tryParse = raw => { try { return raw ? validate(migrate(JSON.parse(raw))) : null; } catch (e) { return null; } };
      let s = tryParse(this._get(key));
      if (!s && (mode || 'story') === 'story') { s = tryParse(this._get(KEYS.backup)); if (s) this.events.emit('saveRestoredFromBackup'); }
      return s;
    }
    has(mode) { return !!this.load(mode); }
    save(state) {
      state.version = VERSION; state.savedAt = Date.now();
      const key = this.keyFor(state.mode);
      const json = JSON.stringify(state);
      if (state.mode === 'story') { const prev = this._get(key); if (prev) this._set(KEYS.backup, prev); }
      return this._set(key, json);
    }
    clear(mode) {
      if (!mode || mode === 'story') { this._del(KEYS.story); this._del(KEYS.backup); this._del(KEYS.chapters); this._del(KEYS.replay); }
      else this._del(this.keyFor(mode));
    }
    // chapter snapshots: state at the start of each chapter (for replay)
    snapshot(state) {
      let all = {}; try { all = JSON.parse(this._get(KEYS.chapters) || '{}') || {}; } catch (e) { all = {}; }
      const snap = JSON.parse(JSON.stringify(state)); snap.mode = 'story';
      all[state.currentChapter] = snap;
      this._set(KEYS.chapters, JSON.stringify(all));
    }
    getSnapshot(ch) {
      try { const all = JSON.parse(this._get(KEYS.chapters) || '{}'); return all && all[ch] ? validate(migrate(all[ch])) : null; } catch (e) { return null; }
    }
    loadSettings() {
      const d = { volume: 0.6, music: 0.35, sfx: 1, muted: false, sens: 1, gfx: 'high' };
      try { return Object.assign(d, JSON.parse(this._get(KEYS.settings) || '{}')); } catch (e) { return d; }
    }
    saveSettings(s) { this._set(KEYS.settings, JSON.stringify(s)); }
  }
  G.SaveManager = SaveManager;
  G.SAVE_KEYS = KEYS;
  G.SAVE_VERSION = VERSION;
  G._saveInternals = { validate, migrate, newState };
})();
