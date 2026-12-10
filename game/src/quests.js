// quests.js — QuestManager: quest definitions are registered by the story; progress lives in the save state
'use strict';
(function () {
  class QuestManager {
    constructor(game) { this.game = game; this.defs = {}; this.pollT = 0; this.completing = false; }
    register(def) { this.defs[def.id] = def; }
    get state() { return this.game.state; }
    active() { const id = this.state.activeQuest; return id ? this.defs[id] : null; }
    isDone(id) { return this.state.completedQuests.includes(id); }
    progress(id) { return this.state.questProgress[id] || 0; }
    setProgress(id, v) {
      const d = this.defs[id]; if (!d) return;
      const old = this.state.questProgress[id] || 0;
      v = Math.min(v, d.goal || 1);
      if (v === old && !(v >= (d.goal || 1) && !this.isDone(id))) return; // reached-but-not-completed (e.g. repaired save) still completes
      this.state.questProgress[id] = v;
      this.game.ui.updateQuest();
      if (v >= (d.goal || 1)) this.complete(id);
    }
    // event-style progress (e.g. "talk:lon", "break:log", "craft:planks")
    notify(key, amount) {
      const d = this.active(); if (!d || this.completing) return false;
      if (d.key === key || (Array.isArray(d.key) && d.key.includes(key))) {
        if (d.unique) { // distinct keys required (e.g. talk to two people)
          const p = this.state.questProgress[d.id + '_set'] || [];
          if (!p.includes(key)) { p.push(key); this.state.questProgress[d.id + '_set'] = p; this.setProgress(d.id, p.length); }
        } else this.setProgress(d.id, this.progress(d.id) + (amount || 1));
        return true;
      }
      return false;
    }
    start(id, resumed) {
      const d = this.defs[id]; if (!d) { console.warn('unknown quest', id); return; }
      this.state.activeQuest = id;
      if (this.state.questProgress[id] == null) this.state.questProgress[id] = 0;
      if (d.onStart) { try { d.onStart(this.game, !!resumed); } catch (e) { console.error('[quest onStart ' + id + ']', e); } }
      this.game.ui.updateQuest();
      if (!resumed) this.game.ui.questBanner('Nhiệm vụ mới', d.title);
      this.poll(true);
    }
    complete(id) {
      if (this.isDone(id) || this.completing) return;
      const d = this.defs[id];
      this.completing = true;
      this.state.completedQuests.push(id);
      this.state.questProgress[id] = d.goal || 1;
      if (this.state.activeQuest === id) this.state.activeQuest = null;
      this.game.audio.play('quest');
      this.game.ui.questBanner('Hoàn thành nhiệm vụ', d.title, true);
      if (d.reward) for (const [item, n] of d.reward) this.game.inventory.add(item, n);
      this.game.saveNow('quest');
      const after = () => { this.completing = false; this.game.story.onQuestComplete(id); };
      if (d.onComplete) {
        let called = false; const done = () => { if (!called) { called = true; after(); } };
        try { const r = d.onComplete(this.game, done); if (r !== 'async') done(); } catch (e) { console.error('[quest onComplete ' + id + ']', e); done(); }
      } else after();
    }
    // polled checks (zones, counts, world state)
    poll(force) {
      const d = this.active(); if (!d || !d.check || this.completing) return;
      if (this.game.cutscene.active || this.game.dialogue.active) return;
      const v = d.check(this.game);
      if (v === true) this.setProgress(d.id, d.goal || 1);
      else if (typeof v === 'number') this.setProgress(d.id, v);
    }
    update(dt) {
      this.pollT -= dt;
      if (this.pollT <= 0) { this.pollT = 0.2; this.poll(); }
    }
    describe(id) {
      const d = this.defs[id]; if (!d) return '';
      const g = d.goal || 1;
      return d.title + (g > 1 ? ` (${this.progress(id)}/${g})` : '');
    }
  }
  G.QuestManager = QuestManager;
})();
