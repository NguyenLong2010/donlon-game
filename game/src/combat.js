// combat.js — Part 1 arena duel (chapter 5) on the unified combat runtime (G.CombatManager):
// the player is Lôn (stone sword, no shield), Dôn helps (his hits can never knock anyone out),
// Nhôn & Chôn are role-AI duelists that adopt the existing story NPC characters. Lôn must win.
// API kept for story.js: start(), stop(), active, events 'combatEnd' ('win' | 'lose').
'use strict';
(function () {
  const TAUNTS = {
    nhon: ['Nhôn: "Câu đố cuối: cậu thua lúc nào?"', 'Nhôn: "Hừ, né cũng giỏi đấy!"', 'Nhôn: "Đừng có chém vào kính tớ!"'],
    chon: ['Chôn: "Ê ê, đánh nhẹ thôi!"', 'Chôn: "Phao vịt của tớ là áo giáp đó nha!"', 'Chôn: "Tím thế này mà cậu nỡ đánh à?"']
  };
  class CombatSystem extends G.CombatManager {
    constructor(game) { super(game, 'duel'); this.result = null; this.tauntT = 4; }
    start() {
      const g = this.game, A = G.LAYOUT.arena, c = A.center;
      this.end(true);
      this.result = null; this.tauntT = 4; this.entities = []; this.fx = [];
      this.arena = { type: 'circle', x: c.x, z: c.z, r: A.radius, y: c.y };
      g.player.setCharacter('lon'); g.player.char.setSword('stone');
      g.weapons.forced = G.I.STONE_SWORD; // the story duel is always fought with the stone sword
      g.player.hp = g.player.maxHp = 20; g.player.stamina = 100;
      g.player.teleport({ x: c.x - 6, y: 13, z: c.z }, Math.PI / 2);
      const adopt = (id, x, z, yaw, sword, cfg) => {
        const n = g.npcs.get(id); n.visible = true; n.mode = 'combat'; n.talkable = false; n.external = true;
        g.npcs.place(id, { x, y: 13, z }, yaw); n.char.setSword(sword); n.char.setAnim('fight'); n.baseAnim = 'fight'; n.char.defeated = false;
        const e = new G.HumanoidFighter(this, Object.assign({ id, name: G.CHAR_SPECS[id].name, rig: n.char, posRef: n.pos, pos: n.pos, yaw, external: true, moveset: 'blade', reach: 2.3 }, cfg));
        e.npc = n; e.keepBody = true; return this.add(e);
      };
      // enemies: readable telegraphs (blade moveset), dodge sometimes, only Lôn can finish them
      const lon = h => h.isPlayer; // they mostly go for Lôn
      adopt('nhon', c.x + 6, c.z - 2.5, -Math.PI / 2, 'stone', { team: 'enemy', role: 'duelist', hp: 48, atkDmg: 3, speed: 3.6, dodgeChance: 0.4, aggression: 0.45, needsLon: true, prefer: lon, stats: { poise: 18 } });
      adopt('chon', c.x + 6, c.z + 2.5, -Math.PI / 2, 'wood', { team: 'enemy', role: 'duelist', hp: 48, atkDmg: 3, speed: 3.3, dodgeChance: 0.3, aggression: 0.35, needsLon: true, prefer: lon, stats: { poise: 18 } });
      // Dôn: supportive ally, chip damage only, never knocked out
      const dn = adopt('don', c.x - 7, c.z + 2, Math.PI / 2, 'wood', { team: 'hero', role: 'duelist', hp: 40, atkDmg: 1, speed: 3.2, dodgeChance: 0.5, aggression: 0.3, tokenMax: 1 });
      dn.minHp = 1;
      this.activate();
      g.audio.startMusic('fight');
    }
    stop() {
      const g = this.game;
      for (const e of this.entities) if (e.npc) { e.npc.external = false; e.npc.mode = 'static'; e.rig.defeated = false; e.rig.blocking = false; e.rig.pose = null; }
      this.end(); g.weapons.forced = null;
    }
    tick(dt) {
      if (this.result) return;
      const g = this.game;
      this.tauntT -= dt;
      if (this.tauntT <= 0) { this.tauntT = 5 + Math.random() * 4; const alive = this.enemies().filter(e => e.alive); if (alive.length) { const e = alive[Math.floor(Math.random() * alive.length)]; const t = TAUNTS[e.id]; g.ui.hint(t[Math.floor(Math.random() * t.length)]); } }
      if (g.player.hp <= 0) this.finish('lose');
      else if (this.enemies().every(e => !e.alive)) this.finish('win');
    }
    finish(res) {
      if (this.result) return;
      this.result = res; this.stop();
      this.game.events.emit('combatEnd', res);
    }
  }
  // KO'd duelists stay on the ground (they are story NPCs, never removed)
  const baseDie = G.FightEntity.prototype.die;
  G.FightEntity.prototype.die = function () {
    if (this.keepBody) { this.fight.releaseToken(this); this.rig.defeated = true; this.fight.hudDirty = true; this.game.ui.hint(this.name + ' đã bị Lôn hạ gục!'); this.game.particles.burst(this.pos.x, this.pos.y + 1, this.pos.z, '#ffffff', 16, { speed: 4 }); return; }
    return baseDie.call(this);
  };
  G.CombatSystem = CombatSystem;
})();
