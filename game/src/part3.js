// part3.js — MINECRAFT: DÔN & LÔN — PART III: RESIDENT EVIL 4 · THE ISLAND CONSPIRACY
// Story campaign on the Part 3 island (world 're4', see re4island.js anchors). Own save slot (mode 'part3').
//   P3Fight (CombatManager): every encounter — harbour grunts, village (5 tech guards + Alan Đi Bộ),
//     the industrial boss stages: 'trio' (Salaza + Iron Man P1 + Mr. X P1) → 'giants' (Mr. X P2 + Iron Man
//     scrap giant, Dôn & Chôn knocked out) → 'son' (the player controls Sơn vs Mr. X P2).
//   Enemies: GruntEnemy, TechGuardEnemy, AlanBoss, SalazaBoss, IronManBoss (P1 GLB / P2 scrap giant),
//     MrXBoss (P1 / P2 GLB). Allies: Nhôn / Dôn / Chôn (shared makeAlly), DatAlly (brawler), WitchAlly
//     (healer with mana), phantom knights (Sơn's summons), US riflemen.
//   Part3StoryManager: 6 chapters, quests on the shared QuestManager, cinematics on CutsceneManager,
//     party followers, villagers, rangers, Salaza's hut, epilogue + Hà Nội night cinematic and ending.
// Characters/places in this chapter are fictional (game world); nothing here depicts real events.
'use strict';
(function () {
  const C = G.Combat, V3 = (x, y, z) => new THREE.Vector3(x, y, z), P = (x, y, z) => ({ x, y, z });
  const R4 = () => G.RE4;

  G.SPEAKERS = Object.assign(G.SPEAKERS || {}, {
    dat: { name: 'Đạt', color: '#c07a2a' }, son: { name: 'Sơn', color: '#8e37bd' }, salaza: { name: 'Salaza', color: '#a040e0' },
    alan: { name: 'Alan Đi Bộ', color: '#1fb8d8' }, mrx: { name: 'Mr. X', color: '#3a3f44' }, ironman: { name: 'Iron Man', color: '#b02a20' },
    witch: { name: 'Phù thủy', color: '#2f9a6a' }, ranger: { name: 'Đội trưởng kiểm lâm', color: '#6a7a3a' }, ranger2: { name: 'Kiểm lâm Mai', color: '#6a7a3a' },
    pilot: { name: 'Phi công Mỹ', color: '#3a4a5a' }, general: { name: 'Tướng Mỹ', color: '#1f2733' }, general2: { name: 'Tướng hải quân', color: '#1f2a44' },
    villager: { name: 'Dân làng', color: '#8a6a4a' }, grunt: { name: 'Lính quèn', color: '#8a5a3a' }
  });
  const CH = {
    1: { title: 'The Landing', sub: 'Bến cảng đổ bộ', quests: ['p3_harbor', 'p3_forest'] },
    2: { title: 'The Forest', sub: 'Khu rừng bí ẩn', quests: ['p3_rangers', 'p3_village'] },
    3: { title: 'The Village of Exploitation', sub: 'Ngôi làng bị bóc lột', quests: ['p3_alan', 'p3_witch'] },
    4: { title: 'The House of Salaza', sub: '"Lâu đài" trên đồi', quests: ['p3_castle', 'p3_salaza'] },
    5: { title: 'Industrial Nightmare', sub: 'Khu công nghiệp & căn cứ ngầm', quests: ['p3_factory', 'p3_arena', 'p3_boss'] },
    6: { title: 'Epilogue', sub: 'Căn cứ mới trên đảo', quests: ['p3_epilogue'] }
  };
  G.PART3_CH = CH;
  const part3Defaults = () => ({ ch: 1, maxCh: 1, stage: null, ended: false, witch: false, ultraManUnlocked: false, ultraManEquipped: false });
  G.part3Defaults = part3Defaults;

  // ================================================================== small FX helpers
  // cosmetic rings live on the story manager's own fx list: they keep animating during cutscenes (fights freeze there)
  // [Đợt 2 – A2-15] one shared unit geometry per kind (a new RingGeometry / BoxGeometry per ring / beam = a new GPU upload on its first frame); scaled per use.
  // The shared geometry is never disposed. ?nofxshare / ?oldload = a geometry per effect like before.
  const FXG = {}, fxShare = () => !(G.A2 && G.A2.off('nofxshare'));
  const fxGeo = (k, make) => fxShare() ? (FXG[k] || (FXG[k] = make())) : make();
  const fxDispose = o => { if (!fxShare()) o.geometry.dispose(); };
  function ring(host, pos, r, color, dur, grow) { // expanding/fading flat ring (teleports, sound rings, phase bursts)
    const g = host.game, m = new THREE.Mesh(fxGeo('ring85', () => new THREE.RingGeometry(0.85, 1, 48)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(pos.x, pos.y + 0.1, pos.z); m.scale.setScalar(grow ? 0.3 : r); g.scene.add(m);
    g.part3.fx.push({ t: 0, update: (dt, f) => { f.t += dt; const k = f.t / dur; if (grow) m.scale.setScalar(0.3 + r * k); m.material.opacity = 0.85 * (1 - k); return k < 1; }, dispose: () => { g.scene.remove(m); fxDispose(m); m.material.dispose(); } });
  }
  function teleportFx(fight, pos, color) {
    const g = fight.game; ring(fight, pos, 3.2, color || '#c14dff', 1.0, true);
    for (let k = 0; k < 3; k++) g.particles.burst(pos.x, pos.y + 0.5 + k * 0.8, pos.z, k % 2 ? '#e28bff' : '#7a2ac0', 10, { glow: true, speed: 3, up: 3 });
    g.audio.play('teleport');
  }
  // straight beam (Iron Man unibeam / repulsor ray, giant beam): telegraph line, then a hitting beam for `dur`
  function beam(fight, owner, from, dir, len, width, warn, dur, dmg, color) {
    const g = fight.game, id = C.newId();
    const wall = g.world.raycast(from.x, from.y, from.z, dir.x, dir.y, dir.z, len, block => g.world.solidLUT[block]);
    if (wall) len = Math.max(0.1, wall.dist - 0.1);
    const mk = (w, op, col) => { const sh = fxShare(), m = new THREE.Mesh(sh ? fxGeo('box1', () => new THREE.BoxGeometry(1, 1, 1)) : new THREE.BoxGeometry(w, w, len), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false })); if (sh) m.scale.set(w, w, len); g.scene.add(m); return m; };
    const line = mk(0.08, 0.6, '#ff4030'), core = mk(width * 0.45, 0, '#fff6d0'), glow = mk(width, 0, color || '#ff7a2a');
    const place = () => { for (const m of [line, core, glow]) { m.position.copy(from).addScaledVector(dir, len / 2); m.lookAt(from.clone().addScaledVector(dir, len)); } };
    place();
    fight.fx.push({ t: 0, update: (dt, f) => {
      f.t += dt; const firing = f.t > warn && f.t < warn + dur;
      line.material.opacity = f.t < warn ? 0.35 + 0.35 * Math.sin(f.t * 30) : 0;
      core.material.opacity = firing ? 0.95 : 0; glow.material.opacity = firing ? 0.45 + Math.sin(f.t * 40) * 0.1 : 0;
      if (firing) {
        if (!f.snd) { f.snd = true; g.audio.play('songhoa'); g.cameraShake(0.08, 0.3); }
        for (const h of fight.targetsFor(owner)) {
          if (!h.alive || h.downed) continue;
          const rel = V3(h.pos.x - from.x, h.pos.y + 1 - from.y, h.pos.z - from.z), along = rel.dot(dir);
          if (along < 0 || along > len) continue;
          const side = rel.clone().addScaledVector(dir, -along).length();
          if (side < width * 0.5 + h.radius) C.damage(h, { id, amount: dmg, type: 'fire', source: owner, from: from.clone(), knock: 5, poise: 24, kind: 'laser' });
        }
      }
      return f.t < warn + dur;
    }, dispose: () => { for (const m of [line, core, glow]) { g.scene.remove(m); fxDispose(m); m.material.dispose(); } } });
  }
  const strike = (o, range, cone, dmg, knock, extra) => { // cone melee hit from o's facing
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), id = C.newId(); let n = 0;
    for (const h of o.fight.targetsFor(o)) {
      if (!h.alive || h.downed) continue;
      const dx = h.pos.x - o.pos.x, dz = h.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d - h.radius > range || (dx * fx + dz * fz) / (d || 1) < cone) continue;
      if (Math.abs(h.pos.y - o.pos.y) > Math.max(o.height, h.height)) continue;
      const wall = o.game.world.raycast(o.pos.x, o.pos.y + 1, o.pos.z, dx / (d || 1), 0, dz / (d || 1), d);
      if (wall && wall.dist < d - h.radius) continue;
      C.damage(h, Object.assign({ id, amount: dmg, source: o, from: o.pos.clone(), knock, kind: 'punch' }, extra || {})); n++;
    }
    return n;
  };
  const radial = (o, center, r, dmg, knock, extra) => { const id = C.newId(); let hits=0; for (const h of o.fight.targetsFor(o)) { if (!h.alive || h.downed) continue; if (Math.hypot(h.pos.x - center.x, h.pos.z - center.z) < r + h.radius) { const res=C.damage(h, Object.assign({ id, amount: dmg, source: o, from: center.clone(), knock, poise: 30, unblockable: true, kind: 'aoe' }, extra || {})); if(res&&!res.evaded)hits++; } } return hits; };

  // ================================================================== ENEMIES
  // [E] Shared four-phase entries for Part III. Existing idle selection/cooldowns remain below.
  function p3Action(o, kind, t) {
    const g = o.game, M = o.dmgMul || 1, id = o.id;
    const cone = (r, d, extra) => strike(o, r, .35, d * M, 8, extra);
    const wave = (r, d) => { o.fight.shockwave(o.pos.clone(), r, .9, d * M, 7, o); return true; };
    let s;
    if (id === 'alan') {
      const specs = {
        notes: { prep: .45, trigger: 'cast', recovery: .5, contactHit: () => { o.fireNotes(t, o.phaseIdx > 0 ? 5 : 3); return true; } },
        wave: { prep: .7, trigger: 'attack', recovery: .8, contactHit: () => { o.soundWave(); return true; } },
        ring: { prep: 1.1, trigger: 'dj', recovery: 1.2, unblockable: true, contactHit: () => radial(o, o.pos, 6.5, 6 * M, 7, { type: 'magic' }) },
        dj: { prep: .9, trigger: 'dj', recovery: .6, unblockable: true, contactHit: () => { o.noteRain(); return true; } }
      }; s = specs[kind];
    } else if (id === 'salaza') {
      if (kind === 'lash') s = { prep: .55, trigger: 'attack', recovery: .8, contactHit: () => cone(4.6, 6, { poise: 24, kind: 'tentacle' }) };
      if (kind === 'sweep') s = { prep: .8, trigger: 'sweep', strike: .7, recovery: 1, unblockable: true, contactHit: () => radial(o, o.pos, 4.8, 7, 8, { type: 'magic' }) };
    } else if (id === 'ironman' || id === 'ironman2') {
      if (kind === 'beam') s = { prep:o.giant?1.1:.9,trigger:o.giant?'beam':'laser',active:o.giant?1:.9,recovery:.9,unblockable:true,contactHit:()=>{beam(o.fight,o,o.hand(),new THREE.Vector3(Math.sin(o.yaw),0,Math.cos(o.yaw)),o.giant?18:16,o.giant?1.8:.9,0,o.giant?1:.9,o.giant?11:9,'#ff7a2a');return true;} };
      if (kind === 'rep') s = { prep: .4, trigger: 'laser', recovery: .6, contactHit: () => { for (let k=-1;k<=1;k++) { const p=o.hand(),dir=new THREE.Vector3(Math.sin(o.yaw),0,Math.cos(o.yaw)).applyAxisAngle(new THREE.Vector3(0,1,0),k*.12); g.projectiles.spawn({type:'laser',pos:p,vel:dir.multiplyScalar(30),team:'enemy',dmg:3.5,owner:o,life:1.4,knock:3,poise:10}); } return true; } };
      if (kind === 'punch') s = { prep: .7, trigger: 'punch', recovery: 1, contactHit: () => cone(4.6, 9, { poise:40,guardBreak:1 }) };
      if (kind === 'stomp') s = { prep: .8, trigger: 'stomp', recovery: 1.1, unblockable:true, contactHit:()=>wave(10,6) };
      if (kind === 'throw') s = { prep:.7,trigger:'throw',recovery:.8,contactHit:()=>{const p=o.hand(),v=t.pos.clone().sub(p).normalize().multiplyScalar(16);v.y+=4;g.projectiles.spawn({type:'scrap',pos:p,vel:v,gravity:9,team:'enemy',dmg:7,owner:o,life:3,aoe:2.4,knock:6});return true;} };
      if (kind === 'dash') s = { prep:.6,trigger:'attack',active:.45,recovery:.9,activeTick:(dt,a)=>{o.step(Math.sin(a.yaw)*15*dt,Math.cos(a.yaw)*15*dt);return cone(1.5,6,{id:a.id,kind:'charge',poise:30});} };
    } else if (id === 'mrx') {
      if (kind === 'punch' || kind === 'combo') s = { prep:kind==='combo'?.35:o.p2?.5:.75,trigger:kind==='combo'?'attack':'punch',recovery:kind==='combo'?.7:o.p2?.6:1,contactHit:()=>cone(3.6,kind==='combo'?4:8,{poise:36,guardBreak:1}) };
      if (kind === 'slam') s = {prep:.85,trigger:'stomp',recovery:1.1,unblockable:true,contactHit:()=>wave(8,6)};
      if (kind === 'chargeWind') s = {prep:o.p2?.5:.75,trigger:'attack',active:.8,recovery:1.1,activeTick:(dt,a)=>{o.step(Math.sin(a.yaw)*13*dt,Math.cos(a.yaw)*13*dt);return cone(o.radius+1,7,{id:a.id,kind:'charge',poise:36,guardBreak:1});}};
      if (kind === 'leap') { const from=o.pos.clone(),to=t.pos.clone();s={prep:1,trigger:'stomp',charge:'stompUp',recovery:1.1,unblockable:true,poseTick:a=>{const k=Math.min(1,a.t/a.move.windup);o.pos.lerpVectors(from,to,k);o.rig.hover=Math.sin(k*Math.PI)*5;},contactHit:()=>{o.pos.copy(to);o.rig.hover=0;return radial(o,o.pos,4.2,11*M,9);},onCancel:()=>{o.rig.hover=0;}}; }
      if (kind === 'roar') s = {prep:1.2,trigger:'roar',recovery:.6,unblockable:true,contactHit:()=>radial(o,o.pos,5,2,9,{poise:60})};
    }
    if (!s) return false;
    s.strike = s.strike || .45; s.charge = s.charge || 'windup';
    s.onStart = a => o.fight.telegraphRing(o.pos.clone(), kind==='slam'||kind==='stomp'?8:3, a.move.windup, s.unblockable?'#ff6040':'#ffc080');
    if (id === 'mrx' && kind === 'combo') {
      let count=0; const next=()=>{const part=Object.assign({},s,{recovery:count<2?.18:.7});count++;part.onDone=()=>{if(count<3)next();};o.startBossAction(part);};next();
    } else o.startBossAction(s); return true;
  }
  class GruntEnemy extends G.HumanoidFighter {
    constructor(fight, pos, n) {
      super(fight, { id: 'grunt' + n, name: 'Lính quèn ' + n, team: 'enemy', kind: 'soldier', role: 'duelist', rig: G.createGrunt({ name: 'Lính quèn ' + n }), hp: 34, radius: 0.5, height: 1.9, speed: 3.4, pos,
        moveset: 'blade', atkDmg: 3, reach: 2.3, dodgeChance: 0.15, dodgeCd: 4, aggression: 0.45, tokenMax: 2, stats: { armor: 18, poise: 22, kbRes: 0.1 } });
    }
  }
  class TechGuardEnemy extends G.HumanoidFighter {
    constructor(fight, pos, n) {
      super(fight, { id: 'guard' + n, name: 'Lính canh công nghệ ' + n, team: 'enemy', kind: 'soldier', role: 'archer', rig: G.createTechGuard({ name: 'Lính canh ' + n }), hp: 48, radius: 0.5, height: 1.9, speed: 3.2, pos,
        bow: { dmg: 3, draw: 0.9, cd: 1.1, speed: 26 }, dodgeChance: 0.3, dodgeCd: 3.5, preferRange: [6, 11], stats: { armor: 26, poise: 30, kbRes: 0.2 } });
    }
    shoot(t) { // energy rifle bolt (no gravity)
      const g = this.game, o = V3(this.pos.x, this.pos.y + 1.4, this.pos.z), tc = t.center || V3(t.pos.x, t.pos.y + 1, t.pos.z);
      const aim = tc.clone().sub(o).normalize();
      g.projectiles.spawn({ type: 'plasma', pos: o, vel: aim.multiplyScalar(26), team: this.team, dmg: this.bow.dmg, owner: this, life: 2, poise: 8, knock: 2 });
      this.rig.trigger('shoot', 0.3); g.audio.play('reloadDone');
    }
  }

  // ------------------------------------------------------------------ ALAN ĐI BỘ (mini boss, DJ with the Walker Sound Controller)
  class AlanBoss extends G.FightEntity {
    constructor(fight, pos) {
      super(fight, { id: 'alan', name: 'Alan Đi Bộ', team: 'enemy', kind: 'boss', rig: new G.GlbRig('Alan_Di_Bo', { name: 'Alan Đi Bộ', scale: 0.82, height: 2.6, tagColor: '#3fe6ff', clips: { attack: 'Attack', hit: 'Hit', stagger: 'Stagger', dj: 'DJ', cast: 'DJ', defeat: 'Defeat' } }),
        hp: 230, radius: 0.6, height: 2.2, speed: 3.6, pos, stats: { armor: 18, poise: 70, kbRes: 0.4 } });
      this.st = 'idle'; this.cd = { notes: 1.5, wave: 4, ring: 7, dodge: 0, rain: 3 };
      this.initBoss([{ name: 'Giai điệu', at: 1 }, { name: 'REMIX', at: 0.5, speedMul: 1.15, enter: b => { b.st = 'dj'; b.stT = 1.6; b.rig.trigger('dj', 1.6); b.game.ui.questBanner('ALAN: REMIX!', 'Nốt nhạc rơi từ trên cao — nhìn vòng sáng dưới chân!', false); b.game.audio.play('magic'); } }]);
    }
    onZero() { this.alive = false; this.rig.defeated = true; this.rig.once && this.rig.once('Defeat', 1.6); this.fight.hudDirty = true; this.removeT = 99; this.fight.onBossDown && this.fight.onBossDown(this); }
    stagger(t) { if (this.st === 'ring' || this.st === 'dj') return; super.stagger(t); }
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      this.updatePhase(); if (this.handleStagger(dt)) { this.sync(dt); return; }
      this.retarget -= dt; if (!this.target || !this.target.alive || this.target.downed || this.retarget <= 0) { this.retarget = 3; this.target = G.pickTarget(this, this.fight, h => h.isPlayer || h.id === 'dat'); }
      const t = this.target; if (!t) { this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z), remix = this.phaseIdx > 0;
      if (C.bossRhythmOn && (this.runBossAction(dt) || p3Action(this, this.st, t))) { this.sync(dt); return; }
      // moderate dodging: rolls away from incoming swings / projectiles every few seconds
      const inc = this.st === 'idle' && this.cd.dodge <= 0 && this.incoming(); if (inc && Math.random() < 0.45) { this.dodge(inc); this.cd.dodge = 3.2; }
      switch (this.st) {
        case 'notes': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.fireNotes(t, remix ? 5 : 3); this.st = 'recover'; this.stT = 0.5; } break;
        case 'wave': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.soundWave(); this.st = 'recover'; this.stT = 0.8; } break;
        case 'ring': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { ring(this.fight, this.pos, 6.5, '#3fe6ff', 0.6, true); radial(this, this.pos, 6.5, 6 * this.dmgMul, 7, { type: 'magic' }); g.audio.play('quake'); g.cameraShake(0.12, 0.3); this.st = 'recover'; this.stT = 1.2; } break;
        case 'dj': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { this.noteRain(); this.st = 'recover'; this.stT = 0.6; } break;
        case 'recover': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) this.st = 'idle'; break;
        default: {
          if (this.cd.ring <= 0 && d < 5.5) { this.st = 'ring'; this.stT = 1.1; this.cd.ring = remix ? 7 : 9; this.fight.telegraphRing(this.pos.clone(), 6.5, 1.1, '#3fe6ff'); this.rig.trigger('dj', 1.1); g.audio.play('magic'); }
          else if (remix && this.cd.rain <= 0) { this.st = 'dj'; this.stT = 0.9; this.cd.rain = 8; this.rig.trigger('dj', 0.9); }
          else if (this.cd.wave <= 0 && d < 9) { this.st = 'wave'; this.stT = 0.7; this.cd.wave = 5.5; this.rig.trigger('attack', 0.7); this.fight.telegraphRing(this.pos.clone().addScaledVector(V3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), 3), 2.2, 0.7, '#1b9fd6'); }
          else if (this.cd.notes <= 0 && d < 16) { this.st = 'notes'; this.stT = 0.45; this.cd.notes = remix ? 2.2 : 3; this.rig.trigger('cast', 0.6); }
          else { // keep 5–8 blocks away, strafe (DJ footwork)
            this.orbit = this.orbit || 1; const ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1;
            this.moveToward(t.pos.x + ax / l * 6.5 - az / l * this.orbit * 2, t.pos.z + az / l * 6.5 + ax / l * this.orbit * 2, this.speed, dt, 0.3); this.face(t);
            if (Math.random() < 0.006) this.orbit *= -1;
          }
        }
      }
      G.separateFighters(this, this.fight, dt); this.sync(dt);
    }
    fireNotes(t, n) {
      const g = this.game, tc = t.center || V3(t.pos.x, t.pos.y + 1, t.pos.z);
      for (let k = 0; k < n; k++) {
        const o = V3(this.pos.x, this.pos.y + 1.5, this.pos.z), aim = tc.clone().sub(o).normalize(); aim.applyAxisAngle(V3(0, 1, 0), (k - (n - 1) / 2) * 0.28);
        g.projectiles.spawn({ type: 'note', pos: o, vel: aim.multiplyScalar(12), team: 'enemy', dmg: 3 * this.dmgMul, owner: this, life: 3, homing: { target: t, turn: 0.6 }, poise: 8, knock: 2 });
      }
      g.audio.play('bounce');
    }
    soundWave() { // forward cone sound blast (blockable with a shield, dodge through)
      const g = this.game, fwd = V3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      for (let k = 1; k <= 3; k++) setTimeout(() => { if (!this.fight.active) return; const c = this.pos.clone().addScaledVector(fwd, k * 1.6); ring(this.fight, c, 1.6 + k * 0.6, '#3fe6ff', 0.4, true); }, k * 70);
      strike(this, 7, 0.55, 5 * this.dmgMul, 8, { type: 'magic', poise: 28, kind: 'soundwave' }); g.audio.play('explode');
    }
    noteRain() { // remix: telegraphed circles under every hero, cyan burst after 1.2 s
      for (const h of this.fight.heroesAndPlayer()) if (h.alive && !h.downed) {
        const p = h.pos.clone(); this.fight.telegraphRing(p, 2.2, 1.2, '#3fe6ff');
        const id = C.newId(), fight = this.fight, owner = this;
        fight.fx.push({ t: 1.2, update: (dt, f) => { f.t -= dt; if (f.t <= 0) { fight.game.particles.burst(p.x, p.y + 0.6, p.z, '#3fe6ff', 16, { glow: true, speed: 3, up: 5 }); for (const q of fight.heroesAndPlayer()) if (q.alive && !q.downed && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < 2.2 + q.radius) C.damage(q, { id, amount: 4, type: 'magic', source: owner, from: p, knock: 4, unblockable: true, kind: 'magic' }); return false; } return true; } });
      }
      this.game.audio.play('magic');
    }
  }
  Object.assign(AlanBoss.prototype, G.BossMixin);

  // ------------------------------------------------------------------ SALAZA (tentacles, teleport; leaves at the threshold)
  class SalazaBoss extends G.FightEntity {
    constructor(fight, pos) {
      super(fight, { id: 'salaza', name: 'Salaza', team: 'enemy', kind: 'boss', rig: G.createSalaza(), hp: 260, radius: 0.7, height: 2.4, speed: 3.0, pos, stats: { armor: 25, poise: 90, kbRes: 0.6, resist: { magic: 0.3 } } });
      this.st = 'idle'; this.cd = { lash: 1.5, sweep: 5, tp: 6, dodge: 0 };
      this.initBoss([{ name: 'Trùm đảo', at: 1 }]);
    }
    onZero() { this.hp = 1; this.alive = true; } // he never dies here — the story makes him leave
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.handleStagger(dt)) { this.sync(dt); return; }
      this.retarget -= dt; if (!this.target || !this.target.alive || this.target.downed || this.retarget <= 0) { this.retarget = 3; this.target = G.pickTarget(this, this.fight, h => h.isPlayer); }
      const t = this.target; if (!t) { this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius;
      if (C.bossRhythmOn && (this.runBossAction(dt) || p3Action(this, this.st, t))) { this.sync(dt); return; }
      switch (this.st) {
        case 'lash': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.rig.trigger('attack', 0.45); g.audio.play('swingHeavy'); strike(this, 4.6, 0.5, 6, 6, { poise: 24, kind: 'tentacle' }); g.particles.burst(this.pos.x + Math.sin(this.yaw) * 3, this.pos.y + 1.2, this.pos.z + Math.cos(this.yaw) * 3, '#d65cff', 10, { glow: true, speed: 3 }); this.st = 'recover'; this.stT = 0.6; } break;
        case 'sweep': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { this.rig.trigger('sweep', 0.7); this.rig.trigger('laugh', 0.8); g.audio.play('slam'); radial(this, this.pos, 4.8, 7, 8, { type: 'magic' }); ring(this.fight, this.pos, 4.8, '#c14dff', 0.5, true); this.st = 'recover'; this.stT = 0.9; } break;
        case 'vanish': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { // reappear behind the target
          const bx = t.pos.x - Math.sin(t.facingYaw ? t.facingYaw() : 0) * 2.5, bz = t.pos.z - Math.cos(t.facingYaw ? t.facingYaw() : 0) * 2.5;
          const p = this.fight.safePoint({ x: bx, y: this.pos.y, z: bz }, this, this.fight.entities.filter(e => e !== this)) || this.pos;
          this.pos.set(p.x, g.world.groundY(p.x, p.z, this.pos.y + 3), p.z); this.rig.root.position.copy(this.pos); this.face(t);
          teleportFx(this.fight, this.pos); this.rig.timers.vanish = 0; this.invuln = 0.3; this.st = 'lash'; this.stT = 0.35; } break;
        case 'recover': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) this.st = 'idle'; break;
        default:
          if (this.cd.tp <= 0 && (d > 7 || Math.random() < 0.01)) { this.st = 'vanish'; this.stT = 0.6; this.rig.vanishDur = 0.6; this.rig.trigger('vanish', 0.6); teleportFx(this.fight, this.pos); this.cd.tp = 7; }
          else if (this.cd.sweep <= 0 && d < 4.2) { this.st = 'sweep'; this.stT = 0.8; this.cd.sweep = 6; this.fight.telegraphRing(this.pos.clone(), 4.8, 0.8, '#c14dff'); this.rig.trigger('cast', 0.8); }
          else if (this.cd.lash <= 0 && d < 4.4) { this.st = 'lash'; this.stT = 0.55; this.cd.lash = 2.2; this.rig.trigger('windup', 0.55); }
          else this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 3.2);
      }
      G.separateFighters(this, this.fight, dt); this.sync(dt);
    }
  }
  Object.assign(SalazaBoss.prototype, G.BossMixin);

  // ------------------------------------------------------------------ IRON MAN (P1: Mark-85 GLB · P2: scrap giant)
  class IronManBoss extends G.FightEntity {
    constructor(fight, pos, giant) {
      const rig = giant ? G.createScrapGiant() : new G.GlbRig('IronMan_Mark85', { name: 'Iron Man', scale: 0.95, height: 2.2, tagColor: '#ff7a4a',
        extra: (r, dt) => { r.hover = r.flying ? 0.9 + Math.sin(r.t * 3) * 0.15 : Math.max(0, r.hover - dt * 3); } });
      super(fight, { id: giant ? 'ironman2' : 'ironman', name: giant ? 'Iron Man — Giáp Sắt Vụn' : 'Iron Man', team: 'enemy', kind: 'boss', rig, hp: giant ? 280 : 240, radius: giant ? 1.3 : 0.6, height: giant ? 4.2 : 2.1, speed: giant ? 2.4 : 3.6, pos, heavy: giant,
        stats: giant ? { armor: 34, poise: 200, kbRes: 0.9 } : { armor: 40, poise: 80, kbRes: 0.4, resist: { fire: 0.4 } } });
      this.giant = giant; this.st = 'idle'; this.cd = { rep: 1.2, beam: 6, dash: 4, fly: 3, punch: 1, stomp: 5, throw: 3, gbeam: 9 };
      this.initBoss([{ name: giant ? 'Khổng lồ sắt vụn' : 'Mark 85', at: 1 }]);
    }
    onZero() { this.alive = false; this.rig.defeated = true; this.fight.hudDirty = true; this.removeT = 99; this.game.particles.burst(this.pos.x, this.pos.y + 1.5, this.pos.z, '#ffb04a', 30, { glow: true, speed: 5, up: 3 }); this.game.audio.play('explode'); this.fight.onBossDown && this.fight.onBossDown(this); }
    stagger(t) { if (this.giant && this.st !== 'idle') return; super.stagger(t); }
    hand() { return V3(this.pos.x + Math.sin(this.yaw) * 0.6, this.pos.y + (this.giant ? 2.6 : 1.5) + (this.rig.hover || 0), this.pos.z + Math.cos(this.yaw) * 0.6); }
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.handleStagger(dt)) { this.sync(dt); return; }
      this.retarget -= dt; if (!this.target || !this.target.alive || this.target.downed || this.retarget <= 0) { this.retarget = 3; this.target = G.pickTarget(this, this.fight, h => h.isPlayer || h.id === 'dat'); }
      const t = this.target; if (!t) { this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius, aim = () => V3(t.pos.x, t.pos.y + 1, t.pos.z).sub(this.hand()).normalize();
      if (C.bossRhythmOn && (this.runBossAction(dt) || p3Action(this, this.st, t))) { this.sync(dt); return; }
      switch (this.st) {
        case 'rep': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { for (let k = -1; k <= 1; k++) { const a = aim().applyAxisAngle(V3(0, 1, 0), k * 0.12); g.projectiles.spawn({ type: 'laser', pos: this.hand(), vel: a.multiplyScalar(30), team: 'enemy', dmg: 3.5, owner: this, life: 1.4, knock: 3, poise: 10 }); } g.audio.play('songhoa'); this.st = 'recover'; this.stT = 0.6; } break;
        case 'beam': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.st = 'recover'; this.stT = 0.7; this.rig.timers.beam = 0; } break;
        case 'dash': { this.step(this.dashDir.x * 15 * dt, this.dashDir.z * 15 * dt); this.moveSpeed = 8; for (const h of this.fight.targetsFor(this)) if (h.alive && !h.downed && Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < 1.5) C.damage(h, { id: this.dashId, amount: 6, source: this, from: this.pos.clone(), knock: 9, poise: 30, kind: 'charge' }); if ((this.stT -= dt) <= 0) { this.st = 'recover'; this.stT = 0.9; } break; }
        case 'punch': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.rig.trigger('punch', 0.3); g.audio.play('hit'); strike(this, 4.6, 0.4, 9, 10, { poise: 40, guardBreak: 1 }); this.st = 'recover'; this.stT = 1.0; } break;
        case 'stomp': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { this.rig.trigger('stomp', 0.4); g.audio.play('quake'); g.cameraShake(0.2, 0.4); this.fight.shockwave(this.pos.clone(), 10, 1.0, 6, 7, this); this.st = 'recover'; this.stT = 1.1; } break;
        case 'throw': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { const o = this.hand(); o.y += 1; const tc = V3(t.pos.x, t.pos.y + 0.5, t.pos.z), dd = o.distanceTo(tc), tt = dd / 16; const v = tc.sub(o).normalize().multiplyScalar(16); v.y += 0.5 * 9 * tt; g.projectiles.spawn({ type: 'scrap', pos: o, vel: v, gravity: 9, team: 'enemy', dmg: 7, owner: this, life: 3, aoe: 2.4, knock: 6 }); g.audio.play('swingHeavy'); this.st = 'recover'; this.stT = 0.8; } break;
        case 'recover': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) this.st = 'idle'; break;
        default:
          if (!this.giant) {
            if (this.cd.fly <= 0) { this.rig.flying = !this.rig.flying; this.cd.fly = this.rig.flying ? 5 : 6; if (this.rig.flying) g.particles.burst(this.pos.x, this.pos.y + 0.2, this.pos.z, '#ffd080', 12, { glow: true, speed: 2, up: -1 }); }
            if (this.cd.beam <= 0 && d < 15) { this.st = 'beam'; this.stT = 1.9; this.cd.beam = 8; if (!C.bossRhythmOn) { this.face(t); this.rig.trigger('laser', 1.9); const f = this.hand(); beam(this.fight, this, f, aim(), 16, 0.9, 0.9, 0.9, 9, '#ff7a2a'); } this.game.ui.hint('Iron Man nạp UNIBEAM — tránh khỏi đường đỏ!'); }
            else if (this.cd.dash <= 0 && d > 5 && d < 12) { this.st = 'dash'; this.stT = 0.45; this.cd.dash = 6; this.dashDir = V3(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z).normalize(); this.dashId = C.newId(); this.fight.telegraphRing(this.pos.clone(), 1.2, 0.3, '#ff7a4a'); }
            else if (this.cd.rep <= 0 && d < 18) { this.st = 'rep'; this.stT = 0.4; this.cd.rep = 2.4; this.rig.trigger('laser', 0.5); }
            else { const want = 7, ax = this.pos.x - t.pos.x, az = this.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1; this.orbit = this.orbit || 1; this.moveToward(t.pos.x + ax / l * want - az / l * this.orbit * 2.5, t.pos.z + az / l * want + ax / l * this.orbit * 2.5, this.speed, dt, 0.3); this.face(t); if (Math.random() < 0.005) this.orbit *= -1; }
          } else {
            if (this.cd.gbeam <= 0 && d < 16) { this.st = 'beam'; this.stT = 2.2; this.cd.gbeam = 10; if (!C.bossRhythmOn) { this.face(t); this.rig.trigger('beam', 2.2); beam(this.fight, this, V3(this.pos.x, this.pos.y + 2.4, this.pos.z), aim(), 18, 1.8, 1.1, 1.0, 11, '#7ff0ff'); } this.game.ui.hint('Lò phản ứng quá tải — né đường đỏ!'); }
            else if (this.cd.stomp <= 0 && d < 7) { this.st = 'stomp'; this.stT = 0.8; this.cd.stomp = 6; this.rig.trigger('stompUp', 0.8); this.fight.telegraphRing(this.pos.clone(), 10, 0.8, '#ffb040'); }
            else if (this.cd.punch <= 0 && d < 4.4) { this.st = 'punch'; this.stT = 0.7; this.cd.punch = 2.4; this.rig.trigger('windup', 0.7); }
            else if (this.cd.throw <= 0 && d > 6) { this.st = 'throw'; this.stT = 0.7; this.cd.throw = 3.5; this.rig.trigger('throw', 0.7); }
            else this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 3.6);
          }
      }
      G.separateFighters(this, this.fight, dt); this.sync(dt);
    }
  }
  Object.assign(IronManBoss.prototype, G.BossMixin);

  // ------------------------------------------------------------------ MR. X (P1 tyrant · P2 super tyrant)
  class MrXBoss extends G.FightEntity {
    constructor(fight, pos, phase2, o) {
      o = o || {};
      const rig = new G.GlbRig(phase2 ? 'MrX_Phase2' : 'MrX_Phase1', { name: phase2 ? 'Mr. X — Super Tyrant' : 'Mr. X', scale: phase2 ? 0.95 : 0.9, height: phase2 ? 4.0 : 3.0, tagColor: phase2 ? '#ff4a3a' : '#c8ccd0', brighten: phase2 ? 0.55 : 0 }); // [C] 26/11 "Mr X phase 2 nhỏ tí tẹo": P2 height 3.3 -> 4.0, the hunched creature measured only 2.65 m (idle) / 2.9 m (walk); now ~3.2 / 3.5 m
      super(fight, { id: 'mrx', name: phase2 ? 'Mr. X — Super Tyrant' : 'Mr. X', team: 'enemy', kind: 'boss', rig, hp: o.hp || (phase2 ? 360 : 300), radius: phase2 ? 1.0 : 0.8, height: phase2 ? 3.4 : 2.8, speed: phase2 ? 3.9 : 2.7, pos, heavy: true, // [C] P2 hitbox height 3.1 -> 3.4 to match the bigger model
        stats: phase2 ? { armor: 30, poise: 160, kbRes: 0.85 } : { armor: 36, poise: 220, kbRes: 0.95 } });
      this.p2 = phase2; this.st = 'idle'; this.cd = { punch: 1, charge: 5, slam: 6, combo: 2, leap: 6, roar: 12, dodge: 0 };
      this.hpFloor = o.hpFloor || 0;
      this.initBoss(phase2 ? [{ name: 'Đột biến', at: 1 }, { name: 'Cuồng nộ', at: 0.5, speedMul: 1.15, dmgMul: 1.2, enter: b => { b.st = 'roar'; b.stT = 1.2; b.rig.trigger('roar', 1.2); b.game.audio.play('roar'); b.game.ui.questBanner('MR. X CUỒNG NỘ!', 'Tốc độ và sức mạnh tăng — chú ý vòng đỏ!', false); } }] : [{ name: 'Tyrant', at: 1 }]);
    }
    setHp(v) { super.setHp(Math.max(this.hpFloor, v)); }
    onZero() {
      if (this.hpFloor > 0) { this.hp = this.hpFloor; return; }
      this.alive = true; this.hp = 0; this.passive = true; this.rig.kneel = true; this.fight.hudDirty = true; this.fight.onBossDown && this.fight.onBossDown(this);
    }
    stagger(t) { if (this.st === 'leap' || this.st === 'roar' || this.st === 'charge') return; super.stagger(t * 0.6); }
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      if (this.hp < this.hpFloor) this.hp = this.hpFloor;
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      this.updatePhase(); if (this.handleStagger(dt)) { this.sync(dt); return; }
      this.retarget -= dt; if (!this.target || !this.target.alive || this.target.downed || this.retarget <= 0) { this.retarget = 3; this.target = G.pickTarget(this, this.fight, this.preferFn || (h => h.isPlayer)); }
      const t = this.target; if (!t) { this.sync(dt); return; }
      const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius, M = this.dmgMul;
      if (C.bossRhythmOn && (this.runBossAction(dt) || p3Action(this, this.st, t))) { this.sync(dt); return; }
      if (this.p2 && this.st === 'idle' && this.cd.dodge <= 0) { const inc = this.incoming(); if (inc && Math.random() < 0.3) { this.dodge(inc); this.cd.dodge = 4; } }
      switch (this.st) {
        case 'punch': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.rig.trigger('punch', 0.3); g.audio.play('hit'); strike(this, 3.6, 0.4, 8 * M, 10, { poise: 36, guardBreak: 1 }); this.st = 'recover'; this.stT = this.p2 ? 0.6 : 1.0; } break;
        case 'combo': this.moveSpeed = 0; this.face(t); this.comboT -= dt; if (this.comboT <= 0 && this.comboN > 0) { this.comboN--; this.comboT = 0.32; this.rig.trigger('attack', 0.3); g.audio.play('swingHeavy'); this.step(Math.sin(this.yaw) * 0.6, Math.cos(this.yaw) * 0.6); strike(this, 3.4, 0.35, 4 * M, 4, { poise: 14, kind: 'claw' }); } if (this.comboN <= 0 && this.comboT <= 0) { this.st = 'recover'; this.stT = 0.7; } break;
        case 'slam': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { this.rig.trigger('stomp', 0.4); g.audio.play('quake'); g.cameraShake(0.2, 0.4); this.fight.shockwave(this.pos.clone(), 8, 0.9, 6 * M, 7, this); this.st = 'recover'; this.stT = 1.1; } break;
        case 'chargeWind': this.moveSpeed = 0; this.face(t); if ((this.stT -= dt) <= 0) { this.st = 'charge'; this.stT = 0.8; this.chargeDir = V3(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z).normalize(); this.chargeId = C.newId(); } break;
        case 'charge': { this.step(this.chargeDir.x * 13 * dt, this.chargeDir.z * 13 * dt); this.moveSpeed = 8; this.yaw = Math.atan2(this.chargeDir.x, this.chargeDir.z); for (const h of this.fight.targetsFor(this)) if (h.alive && !h.downed && Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z) < this.radius + h.radius + 0.4) C.damage(h, { id: this.chargeId, amount: 7 * M, source: this, from: this.pos.clone(), knock: 10, poise: 36, guardBreak: 1, kind: 'charge' }); if ((this.stT -= dt) <= 0) { this.st = 'recover'; this.stT = 1.1; } break; }
        case 'leap': { this.leapT += dt; const k = Math.min(1, this.leapT / 1.0); this.pos.x = G.lerp(this.leapFrom.x, this.leapTo.x, k); this.pos.z = G.lerp(this.leapFrom.z, this.leapTo.z, k); this.rig.hover = Math.sin(k * Math.PI) * 5; this.moveSpeed = 0;
          if (k >= 1) { this.rig.hover = 0; this.rig.trigger('stomp', 0.4); g.audio.play('quake'); g.cameraShake(0.3, 0.6); C.hitstop(0.06); radial(this, this.pos, 4.2, 11 * M, 9); for (let i = 0; i < 16; i++) g.particles.burst(this.pos.x + (Math.random() - 0.5) * 6, this.pos.y + 0.2, this.pos.z + (Math.random() - 0.5) * 6, '#6a5a50', 1, { speed: 3, up: 5 }); this.st = 'recover'; this.stT = 1.0; } break; }
        case 'roar': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { radial(this, this.pos, 5, 2, 9, { poise: 60 }); this.st = 'idle'; } break;
        case 'recover': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) this.st = 'idle'; break;
        default:
          if (this.p2 && this.cd.leap <= 0 && d > 5 && d < 16) { this.st = 'leap'; this.leapT = 0; this.leapFrom = this.pos.clone(); this.leapTo = t.pos.clone(); this.cd.leap = 7; this.fight.telegraphRing(this.leapTo.clone(), 4.2, 1.0, '#ff3a20'); this.rig.trigger('stompUp', 0.5); g.audio.play('roar'); }
          else if (this.cd.charge <= 0 && d > 5 && d < 14) { this.st = 'chargeWind'; this.stT = this.p2 ? 0.5 : 0.75; this.cd.charge = this.p2 ? 5 : 7; this.rig.trigger('roar', 0.6); this.fight.telegraphRing(this.pos.clone(), 1.6, 0.6, '#ff6040'); }
          else if (this.cd.slam <= 0 && d < 5) { this.st = 'slam'; this.stT = 0.85; this.cd.slam = this.p2 ? 6 : 7; this.rig.trigger('stompUp', 0.85); this.fight.telegraphRing(this.pos.clone(), 8, 0.85, '#ffb040'); }
          else if (this.p2 && this.cd.combo <= 0 && d < 3.4) { this.st = 'combo'; this.comboN = 3; this.comboT = 0.35; this.cd.combo = 3; this.rig.trigger('windup', 0.35); }
          else if (this.cd.punch <= 0 && d < 3.4) { this.st = 'punch'; this.stT = this.p2 ? 0.5 : 0.75; this.cd.punch = this.p2 ? 1.6 : 2.4; this.rig.trigger('windup', this.stT); }
          else this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 2.6);
      }
      G.separateFighters(this, this.fight, dt); this.sync(dt);
    }
  }
  Object.assign(MrXBoss.prototype, G.BossMixin);

  // ================================================================== ALLIES
  // Đạt: the iron colossus fights with his double-bit battle axe (taken off his back) and has three skills of his own:
  //   Rìu Xoáy (whirlwind, hits everything around him), Bổ Rìu Địa Chấn (telegraphed leap slam that staggers),
  //   Gầm Chiến Binh (war cry: pulls the bosses onto himself, heals the team over time, hardens his armour)
  class DatAlly extends G.FightEntity {
    constructor(fight, pos) {
      const ultra = false; // Part 3: no ULTRA-MAN armour yet (he gets it in Part 4)
      const rig = ultra && G.createUltraManDat ? G.createUltraManDat({ name: 'Đạt — ULTRA-MAN', tagColor: '#8ffaff' }) : G.createLuffyDat();
      super(fight, { id: 'dat', name: 'Đạt', team: 'hero', kind: 'ally', role: 'tank', rig, hp: ultra ? 175 : 140, radius: 1.1, height: 3.5, speed: 3.2, pos, heavy: true, stats: { armor: ultra ? 58 : 35, poise: 140, kbRes: 0.8 } });
      this.ultra = ultra;
      this.rig.setNameVisible && this.rig.setNameVisible(false); this.st = 'idle'; this.cd = { slash: 0.5, whirl: 5, leap: 7, cry: 9, dodge: 0, pillars: this.ultra ? 4 : 999, drones: this.ultra ? 9 : 999 }; this.dodgeCd = 3; this.downable = true; this.swing = 0;
      this.armAxe();
    }
    armAxe() { // move the axe from the back into the right fist (haft pointing forward, two blades at the far end)
      const r = this.rig, arm = r.bones.armR; if (!arm || r.handAxe) return;
      if (r instanceof G.UltraManRig || r.parts && r.parts.axeHeld) return;
      if (r.bones.axe) r.bones.axe.visible = false;
      const haft = r.mat('l', 0x4a4440), blade = r.mat('l', 0xe8e6dc, { emissive: '#1a1a18' }), dark = r.mat('l', 0x5a5c58), edge = r.mat('basic', 0xfff6e0);
      const X = 2.08, Y = -0.98;
      r.handAxe = [r.box(arm, 0.2, 0.2, 3.3, haft, X, Y, 1.0), r.box(arm, 0.36, 0.5, 0.36, dark, X, Y, 2.45)];
      for (const s of [-1, 1]) { r.handAxe.push(r.box(arm, 0.12, 1.15, 1.0, blade, X, Y + s * 0.78, 2.45)); r.handAxe.push(r.box(arm, 0.14, 0.14, 1.04, edge, X, Y + s * 1.36, 2.45)); }
    }
    label(t, dur) { this.skillLabel = t; this.labelT = dur || 1.5; this.fight.hudDirty = true; C.vfx.text(this, t.toUpperCase() + '!', '#ffb35a'); }
    onZero() { this.downed = true; this.downT = 7; this.hp = 0; this.rig.kneel = true; this.st = 'idle'; this.rig.hover = 0; this.fight.hudDirty = true; this.game.ui.hint('Đạt bị hạ gục — sẽ đứng dậy sau ít giây!'); }
    stagger(t) { if (this.st === 'whirl' || this.st === 'leap') return; super.stagger(t); }
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      if (this.labelT > 0 && (this.labelT -= dt) <= 0) { this.skillLabel = null; this.fight.hudDirty = true; }
      if (this.cryT > 0 && (this.cryT -= dt) <= 0) { this.stats.armor -= 25; }
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.downed) { this.moveSpeed = 0; if (this.downT < 1e8 && (this.downT -= dt) <= 0) { this.downed = false; this.rig.kneel = false; this.hp = this.max * 0.5; this.fight.hudDirty = true; } this.sync(dt); return; }
      if (this.handleStagger(dt)) { this.sync(dt); return; }
      this.retarget -= dt; if (!this.target || !this.target.alive || this.target.passive || this.retarget <= 0) { this.retarget = 2.5; this.target = G.pickTarget(this, this.fight, e => (e.target && e.target.isPlayer) || e.kind === 'boss'); }
      const t = this.target;
      if (!t && this.st === 'idle') { const Pp = g.player.pos; if (Math.hypot(Pp.x - this.pos.x, Pp.z - this.pos.z) > 5) this.moveToward(Pp.x, Pp.z, this.speed, dt, 4); else this.moveSpeed = 0; this.sync(dt); return; }
      const d = t ? Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) - t.radius : 99;
      const near = this.fight.enemies().filter(e => e.alive && !e.passive && e.pos.distanceTo(this.pos) < 4.8);
      switch (this.st) {
        case 'slash': this.moveSpeed = 0; if (t) this.face(t); if ((this.stT -= dt) <= 0) {
          this.rig.trigger(this.ultra ? 'ultraAxe' : 'punch', this.ultra ? 0.86 : 0.3); g.audio.play('swingHeavy'); const n = strike(this, 4.2, 0.15, this.ultra ? 10 : 8, 8, { poise: 34, kind: 'axe' }); if (n) g.audio.play('hit');
          const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); g.particles.burst(this.pos.x + fx * 3, this.pos.y + 1.6, this.pos.z + fz * 3, '#fff2c0', 8, { glow: true, speed: 3 });
          if (this.ultra && g.ultraVFX) { g.ultraVFX.axeTrail(this.pos.clone().add(V3(fx * 0.5, 1.5, fz * 0.5)), this.pos.clone().add(V3(fx * 3.3, 1.7, fz * 3.3))); }
          this.swing++; this.st = 'recover'; this.stT = this.swing % 3 ? 0.45 : 0.9; } break;
        case 'whirl': { this.moveSpeed = 0; this.whirlT -= dt; this.wTick -= dt; this.yaw += dt * 15; this.rig.trigger('combo', 0.2);
          if (t && d > 1.5) this.step(Math.sin(Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z)) * 2.2 * dt, Math.cos(Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z)) * 2.2 * dt);
          if (this.wTick <= 0) { this.wTick = 0.33; radial(this, this.pos, 4.4, 4, 5, { unblockable: false, poise: 18, kind: 'axe' }); g.audio.play('swingHeavy'); ring(this.fight, this.pos, 4.4, '#ffd27a', 0.3, true); g.particles.burst(this.pos.x, this.pos.y + 1.5, this.pos.z, '#fff2c0', 10, { glow: true, speed: 5 }); }
          if (this.whirlT <= 0) { this.st = 'recover'; this.stT = 0.8; } break; }
        case 'leapWind': this.moveSpeed = 0; if (t) this.face(t); if ((this.stT -= dt) <= 0) { this.st = 'leap'; this.leapT = 0; g.audio.play('roar'); } break;
        case 'leap': { this.leapT += dt; const k = Math.min(1, this.leapT / 0.75);
          this.pos.x = G.lerp(this.leapFrom.x, this.leapTo.x, k); this.pos.z = G.lerp(this.leapFrom.z, this.leapTo.z, k); this.rig.hover = Math.sin(k * Math.PI) * 4; this.moveSpeed = 0;
          if (k >= 1) { this.rig.hover = 0; this.rig.trigger('stomp', 0.45); g.audio.play('quake'); g.cameraShake(0.25, 0.4); C.hitstop(0.05);
            const id = C.newId(); for (const e of this.fight.targetsFor(this)) if (e.alive && !e.passive && Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z) < 3.6 + e.radius) { C.damage(e, { id, amount: 12, source: this, from: this.pos.clone(), knock: 9, poise: 80, kind: 'axe' }); if (e.stagger) e.stagger(1.2); }
            this.fight.cracks(this.pos.clone(), 3.6, 0.6); g.particles.burst(this.pos.x, this.pos.y + 0.4, this.pos.z, '#8a7a6a', 24, { speed: 4, up: 5 }); this.st = 'recover'; this.stT = 1.0; } break; }
        case 'cry': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) {
          g.audio.play('roar'); g.cameraShake(0.15, 0.4); ring(this.fight, this.pos, 10, '#ffb35a', 0.8, true);
          for (const h of this.fight.heroes()) if (h.alive && !h.downed && h.pos.distanceTo(this.pos) < 11) { C.status.apply(h, 'regen', { t: 5, hps: h.isPlayer ? 1.5 : 3 }); g.particles.burst(h.pos.x, h.pos.y + 1.2, h.pos.z, '#ffd27a', 8, { glow: true, speed: 2, up: 2 }); }
          for (const e of this.fight.enemies()) if (e.alive && !e.passive && e.pos.distanceTo(this.pos) < 12) { e.target = this; e.retarget = 4; e.forcedTarget = this; e.forcedT = 4; }
          this.stats.armor += 25; this.cryT = 5; this.st = 'recover'; this.stT = 0.4; } break;
        case 'recover': this.moveSpeed = 0; if ((this.stT -= dt) <= 0) this.st = 'idle'; break;
        default: {
          // read the fight: get out of telegraphed area attacks, cut a boss's wind-up short with the leap slam
          const DANGER = ['slam', 'stomp', 'sweep', 'ring', 'leap', 'chargeWind', 'charge', 'beam', 'dj'], WIND = ['punch', 'chargeWind', 'lash', 'sweep', 'slam', 'notes', 'wave', 'throw'];
          const threat = this.fight.enemies().find(e => e.alive && !e.passive && DANGER.includes(e.st) && e.pos.distanceTo(this.pos) < (e.st === 'beam' ? 16 : 9));
          if (threat && this.cd.dodge <= 0) { this.dodge(threat); this.cd.dodge = 3; break; }
          if (t && t.kind === 'boss' && WIND.includes(t.st) && this.cd.leap <= 0 && d > 2.5 && d < 14) { this.st = 'leapWind'; this.stT = 0.35; this.cd.leap = 12; this.leapFrom = this.pos.clone(); this.leapTo = V3(t.pos.x, t.pos.y, t.pos.z); this.fight.telegraphRing(this.leapTo.clone(), 3.6, 1.1, '#ffb35a'); this.rig.trigger('stompUp', 0.35); this.label('Bổ Rìu Địa Chấn', 1.5); break; }
          const teamHurt = this.fight.heroes().some(h => h.alive && !h.downed && h.hp / h.max < 0.45);
          if (this.cd.cry <= 0 && (teamHurt || near.length >= 2)) { this.st = 'cry'; this.stT = 0.9; this.cd.cry = 20; this.rig.trigger('roar', 1.0); this.label('Gầm Chiến Binh', 2.5); }
          else if (this.ultra && t && this.cd.drones <= 0 && d < 15) { this.cd.drones = 18; this.rig.trigger('droneAirstrike', 2.8); this.label('DRONE AIRSTRIKE', 2.4); if (g.ultraVFX) { g.ultraVFX.droneAirstrike(this.pos.clone().add(V3(0, 1.8, 0)), t.pos.clone().add(V3(0, 0.2, 0))); } }
          else if (this.ultra && t && this.cd.pillars <= 0 && d < 11) { this.cd.pillars = 10; this.rig.trigger('ironPillars', 1.05); this.label('IRON PILLARS', 1.6); if (g.ultraVFX) g.ultraVFX.ironPillars(t.pos.clone(), 4); }
          else if (t && this.cd.whirl <= 0 && (near.length >= 2 || (near.length && d < 3.5))) { this.st = 'whirl'; this.whirlT = 1.5; this.wTick = 0; this.cd.whirl = 10; this.label('Rìu Xoáy', 1.6); }
          else if (t && this.cd.leap <= 0 && d > 5 && d < 14) { this.st = 'leapWind'; this.stT = 0.8; this.cd.leap = 12; this.leapFrom = this.pos.clone(); this.leapTo = V3(t.pos.x - Math.sin(this.yaw) * 1.2, t.pos.y, t.pos.z - Math.cos(this.yaw) * 1.2); if (!this.fight.inArena(this.leapTo.x, this.leapTo.z)) this.leapTo.set(t.pos.x, t.pos.y, t.pos.z); this.fight.telegraphRing(this.leapTo.clone(), 3.6, 1.55, '#ffb35a'); this.rig.trigger('stompUp', 0.8); this.label('Bổ Rìu Địa Chấn', 1.8); }
          else if (t && this.cd.slash <= 0 && d < 3.8) { this.st = 'slash'; this.stT = 0.45; this.cd.slash = 0.9; this.rig.trigger('windup', 0.45); }
          else if (t) this.moveToward(t.pos.x, t.pos.z, this.speed, dt, 3.0);
        }
      }
      G.separateFighters(this, this.fight, dt); this.sync(dt);
    }
  }  class WitchAlly extends G.FightEntity { // healer: mana-limited heals, keeps distance, follows the player
    constructor(fight, pos) {
      super(fight, { id: 'witch', name: 'Phù thủy', team: 'hero', kind: 'ally', role: 'support', rig: G.createWitch(), hp: 70, radius: 0.45, height: 1.9, speed: 3.6, pos, stats: { armor: 12, poise: 20 } });
      this.mana = 130; this.maxMana = 130; this.cd = { heal: 2, aura: 8 }; this.rig.setNameVisible(false); this.downable = true;
    }
    onZero() { this.downed = true; this.downT = 6; this.hp = 0; this.rig.kneel = true; this.fight.hudDirty = true; this.game.ui.hint('Phù thủy bị hạ gục — sẽ hồi lại sau ít giây!'); }
    get name2() { return 'Phù thủy · Mana ' + Math.round(this.mana); }
    healOne(h, amount) {
      const g = this.game; if (h.isPlayer) g.player.hp = Math.min(g.player.maxHp, g.player.hp + amount); else h.setHp(h.hp + amount);
      C.vfx.text(h, '+' + amount, '#7dffb0'); g.particles.burst(h.pos.x, h.pos.y + 1.2, h.pos.z, '#7dffb0', 14, { glow: true, speed: 2, up: 3 }); ring(this.fight, h.pos, 1.6, '#7dffb0', 0.6, true);
    }
    update(dt) {
      const g = this.game; this.physics(dt); this.t += dt;
      this.mana = Math.min(this.maxMana, this.mana + dt * (this.fight.manaRegen != null ? this.fight.manaRegen : 2.8));
      if (!this.alive || this.passive || this.fight.paused) { this.moveSpeed = 0; this.sync(dt); return; }
      if (this.downed) { this.moveSpeed = 0; if ((this.downT -= dt) <= 0) { this.downed = false; this.rig.kneel = false; this.hp = this.max * 0.5; this.fight.hudDirty = true; } this.sync(dt); return; }
      if (this.handleStagger(dt)) { this.sync(dt); return; }
      const heroes = this.fight.heroes().filter(h => h.alive && !h.downed && h !== this);
      const low = heroes.sort((a, b) => a.hp / a.max - b.hp / b.max)[0];
      if (this.st === 'cast') { this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { if (this.castTarget && this.castTarget.alive) this.healOne(this.castTarget, this.castTarget.isPlayer ? 8 : 14); this.st = 'idle'; } this.sync(dt); return; }
      if (this.st === 'aura') { this.moveSpeed = 0; if ((this.stT -= dt) <= 0) { for (const h of heroes) if (h.pos.distanceTo(this.pos) < 9) this.healOne(h, h.isPlayer ? 5 : 8); g.audio.play('correct'); this.st = 'idle'; } this.sync(dt); return; }
      if (low && low.hp / low.max < 0.6 && this.cd.heal <= 0 && this.mana >= 30) { this.st = 'cast'; this.stT = 0.6; this.castTarget = low; this.mana -= 30; this.cd.heal = 4.5; this.rig.trigger('heal', 0.7); this.face(low); g.audio.play('magic'); C.vfx.text(this, 'HỒI MÁU', '#7dffb0'); }
      else if (this.cd.aura <= 0 && this.mana >= 55 && heroes.filter(h => h.hp / h.max < 0.75 && h.pos.distanceTo(this.pos) < 9).length >= 2) { this.st = 'aura'; this.stT = 0.9; this.mana -= 55; this.cd.aura = 14; this.rig.trigger('heal', 1.0); this.fight.telegraphRing(this.pos.clone(), 9, 0.9, '#7dffb0'); }
      else { // stay behind the player, away from enemies
        const Pp = this.game.player.pos, foe = this.fight.enemies().find(e => e.alive && !e.passive && e.pos.distanceTo(this.pos) < 5);
        if (foe) { const ax = this.pos.x - foe.pos.x, az = this.pos.z - foe.pos.z, l = Math.hypot(ax, az) || 1; this.moveToward(this.pos.x + ax / l * 3, this.pos.z + az / l * 3, this.speed, dt, 0.2); }
        else if (Math.hypot(Pp.x - this.pos.x, Pp.z - this.pos.z) > 6) this.moveToward(Pp.x, Pp.z, this.speed, dt, 4.5);
        else this.moveSpeed = 0;
      }
      G.separateFighters(this, this.fight, dt); this.sync(dt);
    }
  }
  function phantomKnight(fight, pos, n) { // Sơn's summon: translucent purple Phase-1 knight on the hero team
    const k = new G.ZoroPhase1Controller(fight, pos, { id: 'phantom' + n, name: 'Lính triệu hồi ' + n, soldier: true, team: 'hero', hp: 60, atkDmg: 5, prefer: e => e.kind === 'boss' });
    for (const m of k.rig.mats) { m.transparent = true; m.opacity = 0.7; if (m.emissive) { m.emissive.set('#5a1a9a'); m.userData.baseEmissive = m.emissive.clone(); } m.color.lerp(new THREE.Color('#d9a8ff'), 0.5); }
    k.lifeT = 22; return k;
  }
  function usRifleman(fight, pos, n) {
    const r = new G.HumanoidFighter(fight, { id: 'us' + n, name: 'Lính Mỹ ' + n, team: 'hero', kind: 'ally', role: 'archer', rig: G.createUSSoldier({ name: 'Lính Mỹ ' + n }), hp: 50, radius: 0.45, height: 1.9, speed: 3.4, pos,
      bow: { dmg: 2.5, draw: 0.8, cd: 1.0, speed: 30 }, preferRange: [8, 13], downable: true, stats: { armor: 15, poise: 20 } });
    r.shoot = TechGuardEnemy.prototype.shoot; r.rig.setNameVisible(false); return r;
  }

  // ================================================================== ENCOUNTER RUNTIME
  class P3Fight extends G.CombatManager {
    constructor(game) { super(game, 'p3'); }
    start(stage, opts) {
      const g = this.game, A = R4().anchors, p3 = g.state.part3;
      this.end(true); this.gen = (this.gen || 0) + 1; this.stage = stage; this.entities = []; this.fx = []; this.failed = false; this.done = false; this.dmgDealt = 0; this.manaRegen = null;
      this.name = ['trio', 'giants', 'son'].includes(stage) ? 'boss' : 'p3';
      const S = this.stages()[stage];
      this.arena = S.arena; this.activate();
      g.story.hideParty(true);
      const P0 = S.player; g.player.teleport(P0, P0.yaw); g.player.hp = g.player.maxHp; g.player.stamina = 100;
      S.spawn(this);
      if (stage === 'village') for (const n of g.npcs.list) if (n.id.startsWith('vl')) n.visible = false; // villagers hide in their houses
      p3.stage = stage; g.saveNow('p3stage');
      if (S.banner) g.ui.questBanner(S.banner[0], S.banner[1], false);
    }
    ally(kind, x, z, yaw) {
      const y = this.game.world.groundY(x, z, (this.arena.y || 20) + 4);
      if (kind === 'dat') return this.add(new DatAlly(this, { x, y, z }));
      if (kind === 'witch') return this.add(new WitchAlly(this, { x, y, z }));
      return this.add(G.makeAlly(this, kind, { x, y, z }, { yaw: yaw || 0 }));
    }
    enemy(make, x, z) { const y = this.game.world.groundY(x, z, (this.arena.y || 20) + 4); return this.add(make({ x, y, z })); }
    party(cx, cz, kinds) { (kinds || ['nhon', 'don', 'chon', 'dat']).forEach((k, i) => { const a = (i - 1.5) * 0.7; this.ally(k, cx + Math.sin(a) * 3, cz + Math.cos(a) * 3); }); }
    stages() {
      const A = R4().anchors, ar = A.arena, g = this.game, hasWitch = g.state.part3.witch;
      return {
        harbor: { arena: { type: 'ellipse', x: 86, z: 168, rx: 10, rz: 13, y: R4().HY + 1 }, player: P(86.5, R4().HY + 1, 174.5, Math.PI), banner: ['TRẬN ĐẦU TIÊN', 'Đánh bại 4 lính quèn mở đường vào rừng'],
          spawn: f => { f.party(87, 175); for (let n = 1; n <= 4; n++) f.enemy(p => new GruntEnemy(f, p, n), 82 + n * 2, 159); } },
        village: { arena: { type: 'ellipse', x: 66, z: 100, rx: 12, rz: 12, y: R4().VY + 1 }, player: P(66.5, R4().VY + 1, 108.5, Math.PI), banner: ['ĐẤU TRƯỜNG LÀNG', '5 lính canh công nghệ + Mini Boss Alan Đi Bộ'],
          spawn: f => { f.party(66, 106); for (let n = 1; n <= 5; n++) f.enemy(p => new TechGuardEnemy(f, p, n), 58 + n * 3, 94 - (n % 2) * 2); f.boss = f.enemy(p => new AlanBoss(f, p), 66, 91); } },
        trio: { arena: { type: 'ellipse', x: ar.x, z: ar.z, rx: 19, rz: 14, y: ar.y }, player: P(ar.x + 4, ar.y, ar.z + 9, Math.PI), banner: ['BỘ BA ÁC MỘNG', 'Salaza · Iron Man · Mr. X'],
          spawn: f => { f.party(ar.x + 4, ar.z + 7); if (hasWitch) f.ally('witch', ar.x + 8, ar.z + 9);
            f.salaza = f.enemy(p => new SalazaBoss(f, p), ar.x, ar.z - 9); f.iron = f.enemy(p => new IronManBoss(f, p, false), ar.x - 7, ar.z - 4); f.boss = f.mrx = f.enemy(p => new MrXBoss(f, p, false), ar.x + 7, ar.z - 4); } },
        giants: { arena: { type: 'ellipse', x: ar.x, z: ar.z, rx: 19, rz: 14, y: ar.y }, player: P(ar.x + 3, ar.y, ar.z + 10, Math.PI), banner: ['GIAI ĐOẠN 2', 'Mr. X đột biến · Iron Man giáp sắt vụn'],
          spawn: f => { f.ally('nhon', ar.x + 1, ar.z + 11); f.ally('dat', ar.x + 6, ar.z + 9); if (hasWitch) f.ally('witch', ar.x + 8, ar.z + 10);
            for (const [k, x] of [['don', -6], ['chon', -3]]) { const a = f.ally(k, ar.x + x, ar.z + 12); a.downed = true; a.downT = 1e9; a.hp = 0; a.rig.kneel = true; a.passive = true; a.name += ' (bất tỉnh)'; }
            f.manaRegen = 1.3; f.iron = f.enemy(p => new IronManBoss(f, p, true), ar.x - 6, ar.z - 5); f.boss = f.mrx = f.enemy(p => { const b = new MrXBoss(f, p, true, { hpFloor: 110 }); b.preferFn = h => h.id === 'dat' || h.isPlayer; return b; }, ar.x + 6, ar.z - 5); } },
        son: { arena: { type: 'ellipse', x: ar.x, z: ar.z, rx: 19, rz: 14, y: ar.y }, player: P(ar.x + 5, ar.y, ar.z + 9, Math.PI), banner: ['SƠN XUẤT TRẬN', 'Q: triệu hồi lính · R: cầu phép · X: giáp ảo · Chuột trái: chém phép'],
          spawn: f => { for (let n = 1; n <= 2; n++) f.ally2(usRifleman(f, { x: ar.x - 8 + n * 5, y: ar.y, z: ar.z + 12 }, n)); f.boss = f.mrx = f.enemy(p => new MrXBoss(f, p, true, { hp: 300 }), ar.x, ar.z - 9); g.story.sonMode(true); } }
      };
    }
    ally2(e) { return this.add(e); }
    tick(dt) {
      const g = this.game; if (this.paused || this.done) return;
      // summons expire
      for (const e of this.entities) if (e.lifeT != null && e.alive && (e.lifeT -= dt) <= 0) { e.alive = false; e.die(); }
      const S = this.stage, alive = es => es.filter(e => e.alive && !e.passive);
      if (S === 'harbor' && !alive(this.enemies()).length) this.win();
      if (S === 'village' && !alive(this.enemies()).length) this.win();
      if (S === 'trio') { // enough damage dealt to the three → Salaza leaves to hand in his deadline
        const lost = ['salaza', 'iron', 'mrx'].reduce((a, k) => a + (this[k] ? (this[k].max - this[k].hp) : 0), 0);
        if (lost >= 0.35 * (this.salaza.max + this.iron.max + this.mrx.max) || this.salaza.hp < this.salaza.max * 0.45) { this.done = true; this.pauseAndRun(() => g.story.trioToGiants()); }
      }
      if (S === 'giants') {
        if (this.iron && !this.iron.alive) { this.done = true; this.pauseAndRun(() => g.story.giantsToSon(false)); }
        else if (this.teamLow()) this.rescue();
      }
      if (S === 'son' && this.mrx && this.mrx.passive) { this.done = true; this.pauseAndRun(() => g.story.afterMrX()); }
    }
    onBossDown(b) { this.hudDirty = true; if (b instanceof AlanBoss) C.vfx.text(b, 'ALAN GỤC NGÃ!', '#3fe6ff'); }
    win() { this.done = true; const g = this.game; g.audio.play('win'); g.ui.questBanner('CHIẾN THẮNG', 'Khu vực đã an toàn', true); this.pauseAndRun(() => { const st = this.stage; this.end(); g.story.afterFight(st); }); }
    pauseAndRun(fn) { this.paused = true; this.game.projectiles.clear(); const gen = this.gen; setTimeout(() => { if (this.gen === gen) fn(); }, 900); }
    // stage 2 rescue rule: the player under 30% HP, or the whole team (player + standing allies) under 35% → Sơn flies in
    teamLow() {
      const P = this.game.player, hs = this.entities.filter(e => e.team === 'hero' && !e.passive);
      const cur = hs.reduce((a, e) => a + Math.max(0, e.downed ? 0 : e.hp), 0) + P.hp, max = hs.reduce((a, e) => a + e.max, 0) + P.maxHp;
      return P.hp <= P.maxHp * 0.3 || cur <= max * 0.35;
    }
    rescue() {
      const g = this.game; if (this.done) return; this.done = true;
      g.player.hp = Math.max(1, g.player.hp); g.player.invuln = 3; this.game.projectiles.clear();
      g.ui.questBanner('SƠN ĐANG TỚI!', 'Cầm cự thêm một chút...', true);
      this.pauseAndRun(() => g.story.giantsToSon(true));
    }
    fail() {
      const g = this.game; if (!this.active || this.failed) return;
      if (this.stage === 'giants') { this.rescue(); return; } /* stage 2 is never lost: Sơn arrives instead. [C] 26/11 the '//' used to swallow the 3 statements below */ this.failed = true; this.paused = true; g.audio.play('lose');
      const st = this.stage, names = { harbor: 'Bến cảng', village: 'Alan Đi Bộ', trio: 'Bộ ba ác mộng', giants: 'Mr. X & Iron Man (giai đoạn 2)', son: 'Sơn vs Mr. X' };
      const h2 = document.querySelector('#loseBox h2'); if (h2) h2.textContent = st === 'son' ? 'SƠN BỊ HẠ GỤC' : 'LÔN BỊ HẠ GỤC';
      g.ui.combatLost(() => { this.failed = false; g.story.sonMode(false); this.start(st); }, 'Đội bị đánh bại! Thử lại từ checkpoint: ' + (names[st] || st) + '.');
    }
    restartCheckpoint() { if (this.active) { this.failed = false; this.game.ui.hide('loseBox'); this.game.ui.modal = null; this.game.story.sonMode(false); this.start(this.stage); return true; } return false; }
  }
  G.P3Fight = P3Fight;

  // ================================================================== STORY MANAGER
  class Part3StoryManager {
    constructor(game, base) { this.game = game; this.base = base; this.actors = {}; this.props = []; this.fx = []; this.fight = new P3Fight(game); this.registerQuests(); }
    // leaving Part 3 (menu / another mode): drop every cinematic leftover
    cleanup() {
      this.sonMode(false); this.fight.end(true); this.clearActors(); this.clearProps(); this.anim = null; this._asm = null; this._fadeIn = null; this._shots = 0; this._guide = false;
      for (const f of this.fx) f.dispose && f.dispose(); this.fx = [];
      if (this._hn || this._hnPre) this.hanoiNight(false);
      if (this.game.re4fx) this.game.re4fx.heli.visible = true;
    }
    get s() { return this.game.state; }
    // Story rule: Đạt only gets the ULTRA-MAN armour in Part 4 ("mới ăn hôi được quả áo giáp") — in Part 3 he stays
    // in his normal (Luffy) look. Old saves that auto-unlocked it at Chương 5 are cleaned here.
    get p3() { const p = this.game.state.part3; if (p && (p.ultraManUnlocked || p.ultraManEquipped)) { p.ultraManUnlocked = false; p.ultraManEquipped = false; } return p; }
    get flags() { return this.game.state.worldFlags; }
    zoneAt(...a) { return this.base.zoneAt(...a); } isNatural(id) { return this.base.isNatural(id); } placedByPlayer(...a) { return this.base.placedByPlayer(...a); }
    repairEdits(e, W, id) { return this.base.repairEdits(e, W, id); } villageAnimals() { }
    canEdit(action, x, y, z, id) { if (this.fight.active) return { ok: false, reason: 'Đang chiến đấu!' }; return this.base.canEdit(action, x, y, z, id); }
    say(lines, after) { this.game.dialogue.start(lines, after); }
    talk(id) { this.talkParty(id); }

    // ---------------------------------------------------------------- party, NPCs, actors
    partyList() { return ['don', 'nhon', 'chon', 'dat'].concat(this.p3.witch ? ['witch'] : []); }
    addParty() {
      const g = this.game, P0 = g.player.pos, offs = { don: [-2, 1.6], nhon: [2, 1.6], chon: [-1, 3], dat: [2.6, 3.4], witch: [0, 4.4] };
      for (const id of this.partyList()) {
        let c;
        if (id === 'dat') { c = this.p3.ultraManEquipped && G.createUltraManDat ? G.createUltraManDat({ name: 'Đạt — ULTRA-MAN', tagColor: '#8ffaff' }) : G.createLuffyDat(); c.name = 'Đạt'; c.setNameVisible = c.setNameVisible || (() => { }); }
        else if (id === 'witch') c = G.createWitch();
        else { c = new G.Character(id === 'chon' ? 'chon2' : id, { name: G.CHAR_SPECS[id === 'chon' ? 'chon2' : id].name }); c.setArmor('diamond'); if (id === 'nhon') { c.setWeapon(G.I.DIAMOND_SWORD); c.setShield('diamond'); } else c.setWeapon(G.I.BOW); }
        const o = offs[id], n = g.npcs.add(id, c, P(P0.x + o[0], P0.y, P0.z + o[1]), { mode: 'follow', onTalk: () => this.talkParty(id), speed: 3.2 });
        n.followTarget = g.player.pos; n.followOffset = { x: o[0], z: o[1] };
      }
    }
    hideParty(hide) { for (const id of this.partyList()) { const n = this.game.npcs.get(id); if (n) n.visible = !hide; } }
    regroup() { const g = this.game, P0 = g.player.pos; this.hideParty(false); for (const id of this.partyList()) { const n = g.npcs.get(id); if (n) { n.mode = 'follow'; g.npcs.place(id, P(P0.x + n.followOffset.x, P0.y, P0.z + n.followOffset.z)); } } }
    setDatArmor(enabled, announce) {
      const g = this.game, s = this.p3; if (!s || !s.ultraManUnlocked || !G.createUltraManDat) return false;
      enabled = !!enabled; if (s.ultraManEquipped === enabled && !announce) return enabled;
      s.ultraManEquipped = enabled;
      const make = () => enabled ? G.createUltraManDat({ name: 'Đạt — ULTRA-MAN', tagColor: '#8ffaff' }) : G.createLuffyDat();
      const n = g.npcs && g.npcs.get('dat');
      if (n) { const old = n.char, rig = make(); rig.root.position.copy(n.pos); rig.face(n.yaw, true); rig.setAnim(n.baseAnim || 'idle'); n.char = rig; n.name = 'Đạt'; g.scene.add(rig.root); old.dispose(); if (enabled && g.ultraVFX) g.ultraVFX.armorActivation(n.pos.clone().add(V3(0, 1.3, 0))); }
      const f = this.fight && this.fight.entities && this.fight.entities.find(e => e.id === 'dat');
      if (f && f.alive) { const old = f.rig, rig = make(); rig.root.position.copy(old.root.position); rig.face(old.yaw, true); f.rig = rig; f.ultra = enabled; f.max = enabled ? 175 : 140; f.hp = Math.min(f.max, f.hp + (enabled ? 35 : 0)); f.stats.armor = enabled ? 58 : 35; g.scene.add(rig.root); old.dispose(); if (enabled) { rig.trigger('armorActivation', 1.2); if (g.ultraVFX) g.ultraVFX.armorActivation(f.pos.clone().add(V3(0, 1.3, 0))); } }
      if (announce && g.ui) g.ui.hint(enabled ? 'ĐẠT ĐÃ KÍCH HOẠT ULTRA-MAN — nhấn U để tháo giáp.' : 'Đạt trở về trạng thái ban đầu.');
      g.saveNow && g.saveNow('ultraman'); return enabled;
    }
    toggleDatArmor() { return this.setDatArmor(!this.p3.ultraManEquipped, true); }
    createDatRig() { return this.p3.ultraManEquipped && G.createUltraManDat ? G.createUltraManDat({ name: 'Đạt — ULTRA-MAN', tagColor: '#8ffaff' }) : G.createLuffyDat(); }
    talkParty(id) {
      const L = {
        don: ['Đảo này u ám thật, nhưng tao ngửi thấy mùi vàng đâu đây.', 'Cung tao sẵn sàng. Thằng nào ló đầu là ăn tên.'],
        nhon: ['Câu đố hôm nay: lâu đài nào nhỏ nhất thế giới? ...Tao có linh cảm xấu.', 'Đứng sau khiên tao, đừng ham chém.'],
        chon: ['Mặt mới của tao hợp với đảo u ám này ghê.', 'Tao lo hậu cần: tên, bánh mì, và... thêm bánh mì.'],
        dat: ['Lần trước tao bị sếp của tụi nó đấm, lần này tới lượt tao.', 'Mấy đứa đi sau tao cho an toàn.'],
        witch: ['Mana của tôi có hạn đấy, đừng lao đầu vào chỗ nguy hiểm nhé.', 'Cứ đánh, tôi lo phần hồi máu.']
      }[id] || ['...'];
      this.say([{ s: id === 'chon' ? 'chon2' : id, t: L[Math.floor(Math.random() * L.length)] }]);
    }
    clearActors() { for (const k in this.actors) { const a = this.actors[k]; if (a.rig) a.rig.dispose(); } this.actors = {}; }
    clearProps() { for (const p of this.props) { this.game.scene.remove(p); p.traverse && p.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); } this.props = []; }
    actor(key, rig, pos, yaw) {
      if (this.actors[key]) this.actors[key].rig.dispose();
      const g = this.game, y = pos.y != null && pos.fixed ? pos.y : g.world.groundY(pos.x, pos.z, (pos.y || 40) + 3);
      rig.root.position.set(pos.x, y, pos.z); rig.face(yaw || 0, true); g.scene.add(rig.root);
      if (rig.setNameVisible) rig.setNameVisible(false);
      return (this.actors[key] = { rig, pos: V3(pos.x, y, pos.z), goal: null, speed: 2.6, fixed: !!pos.fixed });
    }
    updateActors(dt) {
      const g = this.game;
      for (const k in this.actors) {
        const a = this.actors[k]; let sp = 0;
        if (a.goal) { const dx = a.goal.x - a.pos.x, dz = a.goal.z - a.pos.z, d = Math.hypot(dx, dz); if (d > 0.2) { const s = Math.min(d, a.speed * dt); a.pos.x += dx / d * s; a.pos.z += dz / d * s; a.rig.face(Math.atan2(dx, dz)); sp = a.speed; } else { a.goal = null; if (a.onArrive) { const f = a.onArrive; a.onArrive = null; f(); } } }
        if (!a.fixed) a.pos.y += (g.world.groundY(a.pos.x, a.pos.z, a.pos.y + 2) - a.pos.y) * Math.min(1, dt * 10);
        a.rig.root.position.copy(a.pos); a.rig.update(dt, sp);
      }
    }
    villagers(scared) { // villagers on the plaza (wander), or hidden while the guards rule the village
      const g = this.game, V = R4().VC, VY = R4().VY;
      const list = [['vl1', 'Bà Tư', '#8a4a3a', -4, 3], ['vl2', 'Ông Sáu', '#4a5a7a', 4, 4], ['vl3', 'Chị Ba', '#7a5a2a', -3, -4], ['vl4', 'Bé Na', '#c07090', 2, -3], ['vl5', 'Chú Bảy', '#5a6a3a', 6, -1], ['vl6', 'Cô Út', '#6a3a7a', -6, 0]];
      for (const [id, name, col, dx, dz] of list) {
        const c = G.createVillager(name, col, '#d8a888', { seed: id.charCodeAt(2) * 13 });
        const n = g.npcs.add(id, c, P(V.x + dx + 0.5, VY + 1, V.z + dz + 0.5), { mode: 'wander', wanderR: 3, onTalk: () => this.talkVillager(id) });
        n.visible = !scared;
      }
    }
    talkVillager(id) {
      const ch = this.p3.ch;
      const t = ch < 3 ? 'Suỵt... lính của Salaza đi tuần suốt. Đừng để chúng thấy anh.' : ch === 3 && !this.s.completedQuests.includes('p3_alan') ? 'Cứu chúng tôi với! Bọn lính bắt cả làng làm việc ngày đêm!' : ['Cảm ơn các anh! Lần đầu tiên làng được thở.', 'Lâu đài của Salaza ở trên đồi kia. Nghe nói đáng sợ lắm...', 'Bọn chúng chở sắt thép về khu công nghiệp mỗi đêm.'][Math.floor(Math.random() * 3)];
      this.say([{ s: 'villager', t }]);
    }
    rangers() {
      const g = this.game, cx = 110, cz = 147, y = g.world.groundY(cx, cz, 40);
      [['ranger', 'Đội trưởng kiểm lâm', -1.5, 0, 0x5a6a3a], ['ranger2', 'Kiểm lâm Mai', 1.5, 0.5, 0x5a6a3a], ['ranger3', 'Kiểm lâm Tâm', 0, 2, 0x5a6a3a]].forEach(([id, name, dx, dz]) => {
        const c = G.createRanger({ name, skin: id === 'ranger2' ? 0xe0b090 : 0xc8956e });
        g.npcs.add(id, c, P(cx + dx, y, cz + dz), { mode: 'idle', onTalk: () => this.say([{ s: id === 'ranger3' ? 'ranger2' : id, t: ['Khu công nghiệp ở phía đông bắc, qua cây cầu đá.', 'Nghe nói dưới nhà máy có thứ gì đó rất quan trọng.', 'Chúng tôi sẽ canh giữ khu rừng này.'][Math.floor(Math.random() * 3)] }]) });
      });
    }

    // ---------------------------------------------------------------- setup / flow
    setupNPCs() {
      const g = this.game; g.npcs.clear(); g.animals.clear(); this.clearActors();
      this.addParty();
      const ch = this.p3.ch, done = q => this.s.completedQuests.includes(q);
      if (ch >= 2 && ch <= 4) this.rangers();
      this.villagers(ch === 3 && !done('p3_alan'));
      this.applyWorld();
      g.player.setCharacter('lon'); this.s.character = 'lon'; g.updatePlayerGear();
    }
    applyWorld() { // Salaza's chair (he sits on the "air" in front of his desk) — story block, not a player edit
      const W = this.game.worlds.re4, A = R4().anchors.salazaDesk; if (!W || !A) return;
      if (W.get(Math.floor(A.x), A.y, Math.floor(A.z)) === G.B.STAIRS_WOOD && W.setStoryBlock(Math.floor(A.x), A.y, Math.floor(A.z), 0)) { W.relightBox(Math.floor(A.x) - 2, Math.floor(A.z) - 2, Math.floor(A.x) + 2, Math.floor(A.z) + 2, Math.floor(A.x), Math.floor(A.z)); W.markDirtyAround(Math.floor(A.x), Math.floor(A.z), true); }
    }
    gear() {
      const g = this.game, inv = g.inventory, I = G.I;
      for (const [id, n] of [[I.DIAMOND_SWORD, 1], [I.DIAMOND_SHIELD, 1], [I.DIAMOND_ARMOR, 1], [I.BOW, 1], [I.ARROW, 64], [I.BATTLE_AXE, 1], [I.WAR_HAMMER, 1], [I.BOMB, 8], [I.BREAD, 10]]) if (!inv.count(id)) inv.add(id, n, true);
      inv.select(0); g.player.maxHp = 40; g.player.hp = 40; this.s.songHoaUnlocked = true; g.updatePlayerGear();
    }
    startNew() { const s = this.s; s.part3 = part3Defaults(); s.world = 're4'; this.game.inventory.clear(); this.gear(); this.startChapter(1, true); }
    startChapter(n, fresh) {
      const g = this.game, s = this.s, c = CH[n];
      s.part3.ch = n; s.part3.maxCh = Math.max(s.part3.maxCh || 1, n); s.activeQuest = null; s.currentPart = 3;
      if (fresh) {
        // replaying a chapter: forget this and later chapters' quests and intros
        for (let k = n; k <= 6; k++) { for (const q of CH[k].quests) { const i = s.completedQuests.indexOf(q); if (i >= 0) s.completedQuests.splice(i, 1); delete s.questProgress[q]; } delete this.flags['p3intro' + k]; }
        if (n <= 3) s.part3.witch = false; else s.part3.witch = true;
        if (n <= 5) s.part3.stage = null;
        const start = { 1: [74.5, R4().HY + 1, 172.5, Math.PI], 2: [90.5, 0, 146.5, Math.PI * 0.85], 3: [66.5, 0, 124.5, Math.PI], 4: [56.5, 0, 70.5, Math.PI * 1.2], 5: [124.5, 0, 94.5, -Math.PI / 2], 6: [74.5, R4().HY + 1, 172.5, Math.PI] }[n];
        g.player.teleport(P(start[0], start[1] || g.world.groundY(start[0], start[2], 60), start[2]), start[3]);
        if (!g.inventory.count(G.I.DIAMOND_SWORD)) this.gear();
      }
      this.setupNPCs();
      g.ui.chapterCard('PHẦN 3 · CHƯƠNG ' + n, c.title, c.sub);
      g.saveNow('p3chapter');
      const intro = this.intros()[n];
      if (intro && !this.flags['p3intro' + n]) intro(() => { this.flags['p3intro' + n] = true; g.saveNow('cutscene'); this.nextQuest(false); });
      else this.nextQuest(!fresh);
    }
    nextQuest(resumed) {
      const c = CH[this.p3.ch];
      const id = c.quests.find(q => !this.s.completedQuests.includes(q));
      if (id) this.game.quests.start(id, resumed && this.s.activeQuest === id);
      else if (this.p3.ch < 6) this.startChapter(this.p3.ch + 1, false);
    }
    resume() {
      const g = this.game, s = this.s;
      this.setupNPCs();
      if (s.playerPosition) g.player.teleport(s.playerPosition, s.playerYaw || 0);
      if (s.part3.ended) { g.ui.questBanner('Phần 3 đã hoàn thành', 'Khám phá đảo tự do', true); return; }
      g.ui.chapterCard('PHẦN 3 · CHƯƠNG ' + s.part3.ch, CH[s.part3.ch].title, 'Tiếp tục');
      this.nextQuest(true);
    }
    onQuestComplete() { this.nextQuest(false); }

    // ---------------------------------------------------------------- quests
    registerQuests() {
      const g = this.game, Q = d => g.quests.register(d), A = () => R4().anchors, wp = (x, y, z) => g.ui.waypoint(P(x, y, z));
      const near = (x, z, r) => Math.hypot(g.player.pos.x - x, g.player.pos.z - z) < r;
      Q({ id: 'p3_harbor', title: 'Đánh bại lính quèn ở bến cảng', desc: 'Chuột trái: combo · C: khiên · F: né · R: Song Hỏa. Đồng đội sẽ giúp bạn.', key: 'p3:harbor',
        onStart: () => this.harborAmbush() });
      Q({ id: 'p3_forest', title: 'Theo đường mòn vào rừng', desc: 'Đi về phía bắc theo con đường đất qua cổng hàng rào.', check: () => near(90, 147, 6),
        onStart: () => wp(90, 26, 147), onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'p3_rangers', title: 'Tìm nhóm kiểm lâm', desc: 'Trại kiểm lâm ở phía đông đường mòn, cạnh trạm gỗ.', check: () => near(108, 147, 5),
        onStart: () => wp(108, 28, 147), onComplete: (gg, done) => { g.ui.waypoint(null); this.rangerTalk(done); return 'async'; } });
      Q({ id: 'p3_village', title: 'Đến ngôi làng', desc: 'Theo đường mòn về phía tây bắc, tới cổng nam của làng.', check: () => near(66, 124, 6),
        onStart: () => wp(66, 30, 124), onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'p3_alan', title: 'Giải phóng ngôi làng', desc: 'Đánh bại 5 lính canh công nghệ và Mini Boss Alan Đi Bộ trên quảng trường.', key: 'p3:alan',
        onStart: (gg, resumed) => this.villageStandoff(resumed) });
      Q({ id: 'p3_witch', title: 'Phù thủy của làng', desc: 'Nói chuyện với phù thủy.', key: 'p3:witch', onStart: () => this.witchScene() });
      Q({ id: 'p3_castle', title: 'Lên "lâu đài" của Salaza', desc: 'Đường dốc chữ chi phía tây bắc làng, lên đỉnh đồi.', check: () => near(36, 47, 5),
        onStart: () => wp(36, 46, 46), onComplete: (gg, done) => { g.ui.waypoint(null); this.castleReveal(done); return 'async'; } });
      Q({ id: 'p3_salaza', title: 'Vào căn nhà tranh', desc: 'Bước vào trong nhà.', check: () => near(36.5, 40.5, 2.6) && g.player.pos.y > 42,
        onStart: () => wp(36.5, 46, 41), onComplete: (gg, done) => { g.ui.waypoint(null); this.salazaWakes(done); return 'async'; } });
      Q({ id: 'p3_factory', title: 'Đến khu công nghiệp', desc: 'Từ làng đi về phía đông, qua cầu đá, vào nhà máy.', check: () => { const p = g.player.pos, F = R4().FAC; return p.x > F.x0 && p.x < F.x1 && p.z > F.z0 && p.z < F.z1 && p.y > R4().IY - 1; },
        onStart: () => wp(153, 34, 90), onComplete: () => g.ui.waypoint(null) });
      Q({ id: 'p3_arena', title: 'Xuống căn cứ ngầm', desc: 'Cầu thang ở góc đông bắc nhà máy → tầng trên → tầng giữa → hành lang phía đông → đấu trường.', check: () => { const p = g.player.pos, a = A().arena; return p.y < 8 && Math.abs(p.x - a.x) < 22 && Math.abs(p.z - a.z) < 17; },
        onStart: () => this.arenaGuide(true), onComplete: () => { this.arenaGuide(false); g.ui.waypoint(null); } });
      Q({ id: 'p3_boss', title: 'Industrial Nightmare', desc: 'Đánh bại bộ ba Salaza, Iron Man và Mr. X.', key: 'p3:boss',
        onStart: (gg, resumed) => { const st = this.p3.stage; if (st === 'giants' || st === 'son') this.fight.start(st); else this.trioIntro(); } });
      Q({ id: 'p3_epilogue', title: 'Họp tại căn cứ mới', desc: 'Các tướng Mỹ đang chờ.', key: 'p3:end', onStart: () => this.epilogue() });
    }
    arenaGuide(on) { this._guide = on; }

    // ---------------------------------------------------------------- chapter intros & scenes
    intros() {
      const g = this.game;
      return {
        1: done => this.landingCinematic(done),
        2: done => done(), // [C] user 26/11: chapter 2 only shows the chapter card text, no camera scene
        4: done => done(),
        5: done => { g.cutscene.play([{ cam: { pos: [120, 46, 116], look: [156, 40, 70] } }, { cam: { pos: [128, 40, 100], look: [158, 50, 60] }, dur: 3.5 },
          { say: [{ s: 'narrator', t: 'Khu công nghiệp. Ống khói nhả khói đen, máy móc rền vang. Ở đâu đó bên dưới là căn cứ của Mr. X.' }, { s: 'dat', t: 'Hắn chạy xuống dưới đó. Đi thôi.' }, { s: 'witch', t: 'Tôi cảm nhận được ma lực rất nặng nề phía dưới... cẩn thận.' }] }], done); }
      };
    }
    landingCinematic(done) {
      const g = this.game, I = R4(), h = I.heli, fx = g.re4fx;
      const heli = G.Part2StoryManager.prototype.makeHeli.call(null); if (!heli.userData.real) heli.scale.setScalar(1.15); g.scene.add(heli); this.props.push(heli); /* [C] the MH-60L is already full size (13.6 m rotor); props.push was lost inside a comment -> 2 helicopters */
      if (fx) fx.heli.visible = false;
      const from = V3(h.x - 8, 60, h.z + 120), to = V3(h.x, h.y, h.z);
      let tt = 0; this.anim = dt => { tt += dt; const k = Math.min(1, tt / 9), e = 1 - Math.pow(1 - k, 2); heli.position.lerpVectors(from, to, e); heli.position.y = G.lerp(from.y, to.y, Math.min(1, e * 1.1)); heli.rotation.y = Math.PI; heli.userData.rotor.rotation.y += dt * 30; };
      this.hideParty(true);
      g.cutscene.play([
        { title: 'PHẦN 3 — THE ISLAND CONSPIRACY', show: 3 },
        { cam: { pos: [h.x + 40, 40, h.z + 90], look: [h.x, 40, h.z + 60] } },
        { fx: () => g.audio.play('heli') },
        { say: [
          { s: 'narrator', t: 'Sau trận chiến ở Đảo Đầu Lâu, quân đội Mỹ đến bảo vệ người dân và lập doanh trại. Sơn và Đạt được kiểm tra tại căn cứ.' },
          { s: 'son', t: 'Có một vùng đất xa xôi tên Resident Evil 4. Tài nguyên rất nhiều... nhưng người vô tội bị bắt giữ và bóc lột.' },
          { s: 'dat', t: 'Kẻ cầm đầu là Salaza. Hắn có hai thuộc hạ cực kỳ nguy hiểm.' },
          { s: 'son', t: 'Mr. X: cao lớn, mặc đồ đen, mặt trắng bệch, sức mạnh khủng khiếp. Hắn có hai dạng.' },
          { s: 'dat', t: 'Iron Man: bộ giáp công nghệ cứng như thép, bắn ra cả rổ tia laser.' },
          { s: 'narrator', t: 'Phía Mỹ cử Dôn, Lôn, Nhôn, Chôn và Đạt đến điều tra. Sơn cùng quân đội sẽ đến sau.' }
        ] },
        { cam: { pos: [h.x + 26, 34, h.z + 30], look: [h.x, 26, h.z + 12] }, dur: 4 },
        { say: [{ s: 'pilot', t: 'Sắp hạ cánh! Bám chắc vào!' }, { s: 'chon2', t: 'Tao say máy bay... à không, say trực thăng.' }] },
        { wait: 2.2 },
        { cam: { pos: [h.x + 9, h.y + 4, h.z + 12], look: [h.x, h.y + 1.5, h.z] }, dur: 1.5 },
        { keep: true, fx: () => { this.anim = null; heli.position.copy(to); this.hideParty(false); /* [C] keep: runs on skip too */ this.placeParty([[h.x + 2.5, h.z + 4], [h.x - 2.5, h.z + 4], [h.x + 1, h.z + 5.5], [h.x - 1.5, h.z + 6.5]]); g.player.teleport(P(h.x + 0.5, h.y, h.z + 5), Math.PI); } },
        { wait: 0.8 },
        { cam: { pos: [h.x + 18, 36, h.z + 18], look: [90, 30, 110] }, dur: 1 },
        { cam: { pos: [h.x - 10, 44, h.z - 10], look: [66, 40, 60] }, dur: 5 },
        { say: [{ s: 'lon', t: 'Thế là tới rồi. Đảo này nhìn còn u ám hơn lời kể.' }, { s: 'nhon', t: 'Câu đố: hòn đảo nào vừa đẹp vừa đáng sợ? Đáp án: hòn này.' }, { s: 'dat', t: 'Cẩn thận. Lính của Salaza tuần tra ngay bến cảng.' }] }
      ], () => { if (fx) fx.heli.visible = true; this.clearProps(); this.anim = null; done(); });
    }
    placeParty(list) { const g = this.game; this.partyList().forEach((id, i) => { const n = g.npcs.get(id); if (n && list[i]) g.npcs.place(id, P(list[i][0], g.player.pos.y, list[i][1])); }); }
    harborAmbush() {
      const g = this.game;
      if (this.flags.p3ambush) { this.fight.start('harbor'); return; }
      let grunts = [];
      const make = () => { grunts = [0, 1, 2, 3].map(i => this.actor('g' + i, G.createGrunt(), P(80 + i * 3, 30, 150), 0)); }; // [Đợt 2 – A2-5] 4 grunts made under a blackout + compiled
      const play = () => {
        grunts.forEach((a, i) => { a.goal = { x: 82 + i * 2, z: 160 }; a.speed = 3.4; });
        g.cutscene.play([
          { cam: { pos: [88, 27, 172], look: [84, 24, 156] } },
          { wait: 1.8 },
          { say: [{ s: 'grunt', t: 'Người lạ! Bắt lấy chúng, mang về cho ngài Salaza!' }, { s: 'lon', t: 'Mới xuống trực thăng đã có tiệc chào mừng.' }, { s: 'don', t: 'Mã tấu kìa! Lôn, lên trước đi!' }] }
        ], () => { this.flags.p3ambush = true; this.clearActors(); this.fight.start('harbor'); });
      };
      g.a2Cine(make, { pos: [88, 27, 172], look: [84, 24, 156] }, play);
    }
    afterFight(stage) {
      const g = this.game; this.regroup();
      if (stage === 'harbor') g.quests.notify('p3:harbor');
      if (stage === 'village') this.villageVictory();
    }
    rangerTalk(done) {
      const g = this.game, cx = 110, cz = 147, y = g.world.groundY(cx, cz, 40);
      g.cutscene.play([
        { cam: { pos: [cx - 6, y + 4, cz + 6], look: [cx, y + 1.6, cz] } },
        { say: [
          { s: 'ranger', t: 'Đứng lại! ...Khoan, các anh không mặc đồ của lính Salaza. Các anh là ai?' },
          { s: 'lon', t: 'Bọn tôi được phía Mỹ cử tới điều tra hòn đảo này.' },
          { s: 'ranger', t: 'Ơn trời. Chúng tôi là kiểm lâm, đang chống lại Salaza. Hắn kiểm soát cả hòn đảo, bắt dân làng làm việc ngày đêm.' },
          { s: 'ranger2', t: 'Ai không nghe lời thì bị nhốt vào khu giam giữ trong làng.' },
          { s: 'nhon', t: 'Hắn mạnh cỡ nào?' },
          { s: 'ranger', t: 'Bản thân Salaza thì khó nói. Nhưng hai thuộc hạ của hắn ở khu công nghiệp phía đông bắc mới là thứ đáng sợ.' },
          { s: 'ranger2', t: 'Và bên dưới khu công nghiệp có một thứ rất quan trọng. Chúng canh giữ nó cẩn thận lắm.' },
          { s: 'chon2', t: 'Thứ quan trọng... là kho bánh mì à?' },
          { s: 'don', t: 'Mày im đi.' },
          { s: 'ranger', t: 'Đi tiếp về phía tây bắc là tới làng. Hãy giúp dân làng trước. Chúc may mắn!' }
        ] }
      ], done);
    }
    villageStandoff(resumed) {
      const g = this.game, V = R4().VC, VY = R4().VY;
      if (this.flags.p3standoff) { this.fight.start('village'); return; }
      let alan;
      // [Đợt 2 – A2-5] 6 villagers + Alan (GLB) + 5 guards made under a blackout and compiled before the scene plays
      const make = () => {
        this.villagers(false);
        alan = this.actor('alan', new G.GlbRig('Alan_Di_Bo', { name: 'Alan Đi Bộ', scale: 0.82, height: 2.6, clips: { dj: 'DJ' } }), P(V.x, VY + 4, V.z - 8), 0);
        const guards = [0, 1, 2, 3, 4].map(i => this.actor('tg' + i, G.createTechGuard(), P(V.x - 6 + i * 3, VY + 4, V.z - 5), 0)); void guards;
        g.player.teleport(P(V.x + 0.5, VY + 1, V.z + 9.5), Math.PI); this.placeParty([[V.x - 2, V.z + 10.5], [V.x + 2.5, V.z + 10], [V.x - 1, V.z + 12], [V.x + 3.5, V.z + 12.5]]);
      };
      const flee = () => { const doors = R4().doors.filter(d => /Nhà dân/.test(d.name)); g.npcs.list.filter(n => n.id.startsWith('vl')).forEach((n, i) => { const d = doors.length ? doors[i % doors.length] : { door: [V.x - 12, V.z] }; g.npcs.goTo(n.id, d.door[0] + 0.5, d.door[1] + 0.5, 4.5); setTimeout(() => { n.visible = false; }, 2600); }); };
      const play = () => { alan.rig.trigger('dj', 2); g.cutscene.play([
        { cam: { pos: [V.x + 7, VY + 5, V.z + 12], look: [V.x, VY + 2, V.z - 6] } },
        { say: [{ s: 'narrator', t: 'Quảng trường làng. Lính canh công nghệ đứng thành hàng. Ở giữa, một gã trùm hoodie đen, đeo tai nghe DJ, đang chỉnh bàn điều khiển âm thanh.' }] },
        { cam: { pos: [V.x + 2, VY + 3.2, V.z - 2], look: [V.x, VY + 2.4, V.z - 8] }, dur: 2 },
        { anim: ['player', 'idle'] },
        { say: [
          { s: 'alan', t: 'Well well, xem ai tới này. Một kẻ bị sếp tao đấm đến đi cầu, ngươi dẫn mấy đứa... con nít tới à? Haha!' },
          { s: 'dat', t: 'Tao tới đây là để gặp sếp mi. Lần này tao không nương tay đâu, haha!' },
          { s: 'chon2', t: 'Con nít? Tao ba mươi tuổi rồi nhé!' },
          { s: 'don', t: 'Mày ba mươi tuổi mà vẫn mang phao vịt đi biển.' },
          { s: 'nhon', t: 'Câu đố cho mày, DJ: cái gì càng vặn to càng dễ bị đánh? Đáp án: cái loa của mày.' },
          { s: 'lon', t: 'Tắt nhạc đi. Đến giờ chiến đấu rồi.' },
          { s: 'alan', t: 'Dám chê nhạc của tao?! Lính canh — XỬ CHÚNG!' }
        ] },
        { fx: flee },
        { cam: { pos: [V.x - 10, VY + 6, V.z + 4], look: [V.x, VY + 1, V.z] }, dur: 2 },
        { say: [{ s: 'villager', t: 'Chạy mau! Vào nhà! Đóng cửa lại!' }] }
      ], () => { this.flags.p3standoff = true; this.clearActors(); this.fight.start('village'); }); };
      g.a2Cine(make, { pos: [V.x + 7, VY + 5, V.z + 12], look: [V.x, VY + 2, V.z - 6] }, play);
    }
    villageVictory() {
      const g = this.game, V = R4().VC, VY = R4().VY;
      for (const n of g.npcs.list) if (n.id.startsWith('vl')) { n.visible = true; n.mode = 'wander'; g.npcs.place(n.id, P(V.x + (Math.random() - 0.5) * 10, VY + 1, V.z + 3 + Math.random() * 4)); n.baseAnim = 'celebrate'; n.char.setAnim('celebrate'); setTimeout(() => { if (g.npcs.get(n.id) === n) { n.baseAnim = 'idle'; n.char.setAnim('idle'); } }, 6000); }
      g.quests.notify('p3:alan');
    }
    witchScene() {
      const g = this.game, V = R4().VC, VY = R4().VY, P0 = g.player.pos;
      const w = this.actor('witch', G.createWitch(), P(V.x - 9, VY + 3, V.z + 2), Math.PI / 2); w.goal = { x: P0.x - 1.8, z: P0.z - 1.5 }; w.speed = 2.6;
      g.cutscene.play([
        { cam: { pos: [P0.x + 5, P0.y + 3, P0.z + 5], look: [P0.x - 3, P0.y + 1.5, P0.z - 1] } },
        { say: [{ s: 'villager', t: 'Họ thắng rồi! Lính canh chạy hết rồi!' }] },
        { wait: 2.6 },
        { fx: () => { w.rig.trigger('heal', 1.4); g.audio.play('magic'); for (const n of g.npcs.list) g.particles.burst(n.pos.x, n.pos.y + 1, n.pos.z, '#7dffb0', 10, { glow: true, speed: 2, up: 3 }); g.particles.burst(P0.x, P0.y + 1, P0.z, '#7dffb0', 18, { glow: true, speed: 2, up: 3 }); g.player.hp = g.player.maxHp; } },
        { say: [
          { s: 'witch', t: 'Đừng sợ, tôi là phù thủy của làng. Để tôi hồi phục cho các vị.' },
          { s: 'don', t: 'Ồ... ấm áp thật. Như vừa ăn một ổ bánh mì nóng.' },
          { s: 'witch', t: 'Phía trên là lâu đài của Salaza. Hắn không chỉ có một mình... khoảng hai tên thuộc hạ rất nguy hiểm. Sức mạnh của hắn vô cùng dị, tay hắn là một đống xúc tu... bạch tuộc căng? Các vị nên cảnh giác nhé. Tôi sẽ đi cùng và giúp hồi máu mọi người.' },
          { s: 'chon2', t: 'Bạch tuộc căng... tao đói rồi.' },
          { s: 'lon', t: 'Chào mừng vào đội. Lên lâu đài thôi!' }
        ] }
      ], () => {
        this.p3.witch = true; this.clearActors(); this.setupNPCs(); g.saveNow('witch');
        g.ui.questBanner('ĐỒNG ĐỘI MỚI', 'Phù thủy — hồi máu cho cả đội (có giới hạn mana)', true); g.quests.notify('p3:witch');
      });
    }
    castleReveal(done) {
      const g = this.game, H = R4().HUT, y = g.world.groundY(H.x, H.z + 6, 60);
      g.cutscene.play([
        { cam: { pos: [H.x + 3, y + 3, H.z + 12], look: [H.x, y + 2, H.z] } },
        { wait: 1 },
        { cam: { pos: [H.x + 1, y + 2.2, H.z + 8], look: [H.x, y + 1.5, H.z] }, dur: 2.5 },
        { say: [
          { s: 'lon', t: 'Không thể nào... sao có thể là một nhà nhỏ thôi chứ?' },
          { s: 'nhon', t: 'Câu đố: lâu đài nào nhỏ nhất thế giới? Đáp án: cái này.' },
          { s: 'dat', t: 'Hồi trước nghe đồn ghê lắm mà...' },
          { s: 'chon2', t: 'Mái rơm. Tường gỗ. Đây là lâu đài á?' },
          { s: 'witch', t: 'Tôi... cũng chỉ nghe kể thôi.' }
        ] }
      ], done);
    }
    salazaWakes(done) {
      const g = this.game, A = R4().anchors.salazaDesk;
      const sz = this.actor('salaza', G.createSalaza(), { x: A.x, y: A.y, z: A.z, fixed: true }, Math.PI); sz.rig.sitting = true; sz.rig.sleeping = true;
      const zz = G.makeNameTag ? G.makeNameTag('z Z z', '#d070ff') : null; if (zz) { zz.position.set(0, 2.2, 0); sz.rig.root.add(zz); }
      g.player.teleport(P(36.5, A.y, 41.6), Math.PI);
      // the team crowds in behind the camera (doorway), never between the camera and Salaza
      this.placeParty([[34.8, 42.7], [38.2, 42.7], [36.5, 43.5], [35.6, 45.2], [37.6, 45.4]]); for (const id of this.partyList()) { const n = g.npcs.get(id); if (n) { n.mode = 'idle'; n.char.face(Math.PI, true); } }
      g.cutscene.play([
        { cam: { pos: [35.2, A.y + 2.4, 41.6], look: [A.x, A.y + 0.9, A.z - 0.6] } },
        { say: [{ s: 'narrator', t: 'Bên trong ngập giấy tờ, hồ sơ, bản đồ. Gục trên bàn là một người tóc bạc... đang ngủ say.' }, { s: 'don', t: '(nói thầm) Thằng này bị dí deadline à...' }, { s: 'chon2', t: '(nói thầm) Ngủ chảy cả nước miếng lên tài liệu kìa.' }] },
        { fx: () => { sz.rig.sleeping = false; sz.rig.trigger('wake', 1); sz.rig.trigger('shock', 6); sz.rig.face(0); if (zz) zz.visible = false; g.audio.play('roar'); } },
        { cam: { pos: [36.6, A.y + 2.2, 41.2], look: [A.x, A.y + 1.6, A.z] }, dur: 0.6 },
        { say: [
          { s: 'salaza', t: 'Ai đó!!' },
          { fn: () => { sz.rig.sitting = false; sz.rig.face(0); sz.pos.y = A.y; sz.fixed = false; } },
          { s: 'salaza', t: 'Là ngươi à? Còn mấy đứa kia là... con mày à?' },
          { s: 'dat', t: 'Sao ai cũng bảo con tao vậy?' },
          { fn: () => sz.rig.trigger('laugh', 2.5) },
          { s: 'salaza', t: 'Tao biết thể nào cũng có ngày này mà.' },
          { s: 'salaza', t: 'Hẹn mấy đứa con dưới khu công nghiệp nhé, haha!' }
        ] },
        { fx: () => { sz.rig.vanishDur = 0.8; sz.rig.trigger('vanish', 0.8); const p = sz.pos; g.particles.burst(p.x, p.y + 1, p.z, '#c14dff', 30, { glow: true, speed: 4, up: 3 }); g.audio.play('teleport'); } },
        { wait: 1.0 },
        { fx: () => { sz.rig.root.visible = false; } },
        { say: [{ s: 'lon', t: 'Biến mất rồi! Đuổi theo, xuống khu công nghiệp!' }, { s: 'witch', t: 'Dịch chuyển tức thời... hắn mạnh hơn tôi tưởng.' }] }
      ], () => { this.clearActors(); done(); });
    }
    trioIntro() {
      const g = this.game, a = R4().anchors.arena; let S, I, X;
      // [Đợt 2 – A2-5] Salaza + Iron Man + Mr. X (3 rigs, 3.4 s of shader compile before) are made behind a blackout and compiled before the scene plays
      const make = async () => {
        S = this.actor('salaza', G.createSalaza(), P(a.x, a.y + 2, a.z - 9), 0); I = this.actor('iron', new G.GlbRig('IronMan_Mark85', { name: 'Iron Man', scale: 0.95 }), P(a.x - 7, a.y + 2, a.z - 4), 0.3); X = this.actor('mrx', new G.GlbRig('MrX_Phase1', { name: 'Mr. X', scale: 0.9 }), P(a.x + 7, a.y + 2, a.z - 4), -0.3);
        g.player.teleport(P(a.x + 4, a.y, a.z + 9), Math.PI); this.hideParty(true);
        // the fight that follows + the next cutscene bring Mr. X phase 2, the scrap giant and Salaza's fight rig: compile those too (B's cache when present)
        if (G.ModelCacheB && G.ModelCacheB.prebuild) { try { await G.ModelCacheB.prebuild('mrx2', 1); } catch (e) { } }
      };
      const play = () => g.cutscene.play([
        { cam: { pos: [a.x + 10, a.y + 9, a.z + 16], look: [a.x, a.y + 2, a.z - 4] } },
        { fx: () => { teleportFx(this, S.pos); S.rig.trigger('laugh', 1.5); } },
        { cam: { pos: [a.x + 2, a.y + 3.4, a.z + 1], look: [a.x, a.y + 2.4, a.z - 9] }, dur: 2.5 },
        { say: [
          { s: 'salaza', t: 'Chào mừng tới căn cứ của ta, mấy đứa con. Giới thiệu nhé: Iron Man, và Mr. X.' },
          { fn: () => I.rig.trigger('laser', 1) },
          { s: 'ironman', t: 'Giáp của tao vừa nâng cấp tuần trước. Tụi mày là bài test đầu tiên.' },
          { fn: () => X.rig.trigger('roar', 1.2) },
          { s: 'mrx', t: '...' },
          { s: 'chon2', t: 'Ông kia không nói gì hết à?' },
          { s: 'salaza', t: 'Hắn nói chuyện bằng nắm đấm. Haha! Lên đi!' },
          { s: 'lon', t: 'Cả đội — chiến!' }
        ] }
      ], () => { this.clearActors(); this.fight.start('trio'); });
      g.a2Cine(make, { pos: [a.x + 10, a.y + 9, a.z + 16], look: [a.x, a.y + 2, a.z - 4] }, play);
    }
    trioToGiants() {
      const g = this.game, f = this.fight, S = f.salaza, X = f.mrx, I = f.iron;
      const sp = S.pos.clone(), xp = X.pos.clone(), ip = I.pos.clone();
      // [Đợt 2 – A2-5] Mr. X phase 2 + the scrap giant are created inside fx steps in the middle of this scene (3.4 s of shader compile in view):
      // one of each is built off-screen under a blackout first, so the real ones only reuse compiled programs
      const make = () => g.a2Throwaway([() => new G.GlbRig('MrX_Phase2', { name: 'Mr. X', scale: 0.95, height: 4.0, brighten: 0.55 }), () => G.createScrapGiant()]);
      const play = () => g.cutscene.play([
        { cam: { pos: [sp.x + 4, sp.y + 3, sp.z + 6], look: [sp.x, sp.y + 1.8, sp.z] } },
        { say: [{ s: 'salaza', t: 'Hừ, mấy đứa con khá đấy. Nhưng tao còn deadline phải nộp. Hai đứa ở lại xử chúng nhé!' }] },
        { fx: () => { S.rig.vanishDur = 0.8; S.rig.trigger('vanish', 0.8); teleportFx(f, sp); } },
        { wait: 0.9 },
        { fx: () => { S.rig.root.visible = false; S.alive = false; } },
        { cam: { pos: [xp.x + 5, xp.y + 4, xp.z + 7], look: [xp.x, xp.y + 2, xp.z] }, dur: 1 },
        { fx: () => { X.rig.trigger('transform', 2.4); g.audio.play('roar'); g.cameraShake(0.2, 2); g.particles.burst(xp.x, xp.y + 2, xp.z, '#8a1a1a', 40, { glow: true, speed: 5, up: 3 }); ring(f, xp, 6, '#ff3a20', 1.2, true); } },
        { say: [{ s: 'narrator', t: 'Mr. X gầm lên. Áo khoác rách toạc, cơ thể biến dạng, móng vuốt mọc dài...' }] },
        { fx: () => { // swap Mr. X P1 → P2 rig (never both at once)
          X.rig.root.visible = false; const x2 = this.actor('mrx2', new G.GlbRig('MrX_Phase2', { name: 'Mr. X', scale: 0.95, height: 4.0, brighten: 0.55 }), P(xp.x, xp.y + 2, xp.z), X.yaw); x2.rig.trigger('roar', 1.5); g.particles.burst(xp.x, xp.y + 2, xp.z, '#ff3a20', 30, { glow: true, speed: 4 }); } }, // [C] 26/11 height 4.0 (was the default 2 -> much smaller creature in the transform cutscene), same size as the fight rig
        { wait: 1.4 },
        { cam: { pos: [ip.x - 5, ip.y + 4, ip.z + 8], look: [ip.x, ip.y + 2, ip.z] }, dur: 1 },
        { fx: () => { // Iron Man pulls the scrap metal of the base into a giant armour
          const gi = this.actor('giant', G.createScrapGiant(), P(ip.x, ip.y + 2, ip.z), I.yaw); gi.rig.assemble(0); I.rig.root.visible = false; this._asm = gi; this._asmT = 0; g.audio.play('magic'); } },
        { say: [{ s: 'ironman', t: 'Sắt vụn của cả căn cứ này... TẬP HỢP!' }] },
        { wait: 2.8 },
        { fx: () => { g.cameraShake(0.25, 0.5); g.audio.play('quake'); } },
        { say: [{ s: 'dat', t: 'Nó... to gấp ba lần!' }, { s: 'narrator', t: 'Mr. X gầm lên một tiếng. Sóng xung kích hất văng Dôn và Chôn vào tường. Cả hai bất tỉnh.' }, { s: 'witch', t: 'Dôn! Chôn! Họ vẫn thở... tôi sẽ lo cho họ sau, giờ phải chiến đấu đã!' }] }
      ], () => { this._asm = null; this.clearActors(); f.end(true); this.fight.start('giants'); });
      g.a2Cine(make, { pos: [sp.x + 4, sp.y + 3, sp.z + 6], look: [sp.x, sp.y + 1.8, sp.z] }, play);
    }
    // stage 2 ends when Iron Man falls OR when the team is beaten down (rescue): Sơn flies in. If the scrap giant is
    // still standing, Sơn's arrival blast tears the armour apart (the story keeps "Iron Man defeated, Mr. X remains").
    giantsToSon(rescued) {
      const g = this.game, f = this.fight, X = f.mrx, xp = X.pos.clone(), P0 = g.player.pos.clone(), I = f.iron, ironUp = !!(I && I.alive);
      X.passive = true; f.paused = true; if (I) I.passive = true;
      for (const e of f.entities) if (e.team === 'hero' && e.st) { e.st = 'idle'; e.moveSpeed = 0; }
      const AC = R4().anchors.arena, toC = V3(AC.x - P0.x, 0, AC.z - P0.z).normalize(), land = { x: P0.x + toC.x * 3.5 - toC.z * 2, z: P0.z + toC.z * 3.5 + toC.x * 2 }, cv = V3(AC.x - land.x, 0, AC.z - land.z).normalize(), landY = g.world.groundY(land.x, land.z, P0.y + 4), skyY = landY + 16;
      const tween = (dur, fn) => this.fx.push({ t: 0, update: (dt, s) => { s.t += dt; fn(Math.min(1, s.t / dur)); return s.t < dur; } });
      // [Đợt 2 – A2-5] phantom armour, Sơn (Zoro P2) and the US soldiers appear in fx steps mid-scene: compiled off-screen under a blackout first
      const make = () => g.a2Throwaway([() => G.createPhantomArmor(2.2), () => G.createZoroP2({ name: 'Sơn' }), () => G.createUSSoldier()]);
      const play = () => g.cutscene.play([
        { cam: { pos: [P0.x + 4, P0.y + 3, P0.z + 5], look: [P0.x, P0.y + 1.4, P0.z] } },
        rescued ? { say: [{ s: 'narrator', t: 'Cả đội bị dồn vào chân tường. Máu đã cạn gần hết...' }] } : { wait: 0.1 },
        { say: [
          { s: 'dat', t: 'Thằng này phase 2 khó thế mày!' },
          { s: 'lon', t: 'Thằng này uống thuốc trước khi tao với mày tới à?' },
          { s: 'witch', t: 'Bay ơi, tao sắp hết mana rồi, nó vụt thêm cái nữa là anh em mình toang đấy!' },
          { s: 'dat', t: 'Trời đất, tụi Sơn kia tới chưa?' }
        ] },
        { cam: { pos: [xp.x + 6, xp.y + 4, xp.z + 3], look: [P0.x, P0.y + 1.5, P0.z] }, dur: 1 },
        { fx: () => { X.rig.trigger('windup', 1.2); g.audio.play('roar'); } },
        { say: [{ s: 'narrator', t: 'Mr. X lao tới, giơ móng vuốt chuẩn bị tung đòn quyết định...' }] },
        { fx: () => { // Sơn's magic armour appears and blocks the blow
          const mid = V3((xp.x + P0.x) / 2, P0.y, (xp.z + P0.z) / 2), ar = this.actor('phantom', G.createPhantomArmor(2.2), P(mid.x, mid.y + 2, mid.z), Math.atan2(xp.x - mid.x, xp.z - mid.z)); ar.rig.trigger('block', 2);
          ring(f, mid, 4, '#e070ff', 1.2, true); g.audio.play('parry'); g.cameraShake(0.3, 0.4); C.hitstop(0.12); g.particles.burst(mid.x, mid.y + 2, mid.z, '#e070ff', 40, { glow: true, speed: 6, up: 2 }); } },
        // Sơn flies down from the dark above the arena, a purple comet trail behind him
        { fx: () => { const son = this.actor('son', G.createZoroP2({ name: 'Sơn' }), { x: land.x, y: skyY, z: land.z, fixed: true }, Math.atan2(xp.x - land.x, xp.z - land.z)); son.rig.trigger('summon', 2.5); g.audio.play('magic');
          tween(1.6, k => { const e = 1 - Math.pow(1 - k, 3); son.pos.y = skyY + (landY - skyY) * e; if (Math.random() < 0.6) g.particles.burst(son.pos.x, son.pos.y + 1.4, son.pos.z, Math.random() < 0.5 ? '#e070ff' : '#7a2ac0', 3, { glow: true, speed: 1, up: 2 }); if (k >= 1 && !son.landed) { son.landed = true; ring(f, son.pos, 5, '#e070ff', 0.9, true); g.cameraShake(0.25, 0.4); g.audio.play('quake'); } }); } },
        { cam: { pos: [land.x + cv.x * 8, landY + 3, land.z + cv.z * 8], look: [land.x, landY + 8, land.z] } },
        { cam: { pos: [land.x + cv.x * 6 - cv.z * 1.5, landY + 2.6, land.z + cv.z * 6 + cv.x * 1.5], look: [land.x, landY + 1.8, land.z] }, dur: 1.7 },
        { say: [{ s: 'son', t: 'Đứng yên đó. Tới lượt tao.' }] },
        ...(ironUp ? [
          { cam: { pos: [land.x + cv.x * 4 + cv.z * 3, landY + 4, land.z + cv.z * 4 - cv.x * 3], look: [I.pos.x, I.pos.y + 2.5, I.pos.z] }, dur: 1 },
          { fx: () => { const son = this.actors.son, o = V3(son.pos.x, son.pos.y + 2.2, son.pos.z), tgt = V3(I.pos.x, I.pos.y + 2.4, I.pos.z); son.rig.trigger('cast', 1.2); g.audio.play('songhoa');
            const orb = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), new THREE.MeshBasicMaterial({ color: '#e070ff' })); orb.position.copy(o); g.scene.add(orb);
            this.fx.push({ t: 0, update: (dt, s) => { s.t += dt; const k = Math.min(1, s.t / 0.7); orb.position.lerpVectors(o, tgt, k); orb.scale.setScalar(1 + k); g.particles.burst(orb.position.x, orb.position.y, orb.position.z, '#e070ff', 2, { glow: true, speed: 1 });
              if (k >= 1 && !s.boom) { s.boom = true; g.audio.play('explode'); g.cameraShake(0.35, 0.6); C.hitstop(0.1); g.particles.burst(tgt.x, tgt.y, tgt.z, '#ffb04a', 40, { glow: true, speed: 7, up: 3 }); ring(f, I.pos, 7, '#ffb04a', 0.9, true);
                tween(1.6, q => { I.rig.assemble && I.rig.assemble(1 - q); if (q >= 1) { I.alive = false; I.rig.root.visible = false; f.hudDirty = true; } }); }
              return s.t < 0.75; }, dispose: () => { g.scene.remove(orb); orb.geometry.dispose(); orb.material.dispose(); } }); } },
          { wait: 2.4 },
          { say: [{ s: 'narrator', t: 'Quả cầu phép khổng lồ của Sơn xé toạc bộ giáp sắt vụn. Từng mảnh kim loại văng ra khắp đấu trường — Iron Man gục xuống.' }, { s: 'mrx', t: '...!!' }] }
        ] : []),
        { fx: () => { for (let n = 0; n < 3; n++) this.actor('us' + n, G.createUSSoldier(), P(P0.x - 6 + n * 2.5, P0.y + 2, P0.z + 8), Math.PI); g.audio.play('heli'); } },
        { cam: { pos: [P0.x - 3, P0.y + 3.5, P0.z + 6], look: [xp.x, xp.y + 2, xp.z] }, dur: 1.2 },
        { say: [
          { s: 'son', t: 'Xin lỗi tới trễ. Quân đội Mỹ kẹt xe ngoài cảng.' },
          { s: 'dat', t: 'Mày tới đúng lúc lắm rồi đấy!' },
          { s: 'son', t: 'Đưa mọi người ra phía sau chăm sóc. Thằng này để tao.' },
          { s: 'narrator', t: 'Quân đội Mỹ đưa cả đội về phía sau. Quyền điều khiển chuyển sang SƠN.' }
        ] }
      ], () => { this.clearActors(); f.end(true); this.fight.start('son'); });
      g.a2Cine(make, { pos: [P0.x + 4, P0.y + 3, P0.z + 5], look: [P0.x, P0.y + 1.4, P0.z] }, play);
    }
    // ---- playing as Sơn: the player's body becomes the Phase-2 mage rig with his own skills
    sonMode(on) {
      const g = this.game, W = g.weapons;
      if (on === !!this.son) return;
      if (on) {
        const rig = G.createZoroP2({ name: 'Sơn' }); rig.flying = false; g.scene.add(rig.root); rig.setNameVisible(false);
        this.son = { rig, cd: { q: 0, r: 0, x: 0 }, armorT: 0, armor: null, prevSong: this.s.songHoaUnlocked };
        this.s.songHoaUnlocked = false; W.forced = G.I.DIAMOND_SWORD; W.nameOverride = 'Sơn'; g.player.maxHp = 60; g.player.hp = 60;
        W.skillHook = (I, camDir) => this.sonSkills(I, camDir);
      } else {
        const s = this.son; if (s.armor) s.armor.dispose(); s.rig.dispose();
        this.s.songHoaUnlocked = true; W.forced = null; W.nameOverride = null; W.skillHook = null; W.armorBonus = 0; g.player.maxHp = 40; g.player.hp = Math.min(g.player.hp, 40);
        if (g.player.char) g.player.char.root.visible = true; this.son = null;
      }
    }
    sonSkills(I, camDir) {
      const g = this.game, s = this.son, f = this.fight, P0 = g.player.pos;
      if (I.hit('KeyQ') && s.cd.q <= 0) { // summon two phantom knights
        s.cd.q = 16; s.rig.trigger('summon', 1); g.audio.play('magic');
        for (let n = 1; n <= 2; n++) { const a = g.player.bodyYaw + (n === 1 ? 1.2 : -1.2), x = P0.x + Math.sin(a) * 2.2, z = P0.z + Math.cos(a) * 2.2; const k = f.add(phantomKnight(f, { x, y: g.world.groundY(x, z, P0.y + 3), z }, n + Math.floor(g.time))); ring(f, k.pos, 1.6, '#e070ff', 0.8, true); }
        g.ui.hint('Triệu hồi 2 lính giáp ảo!'); return true;
      }
      if (I.hit('KeyR') && s.cd.r <= 0) { // homing magic orbs at the nearest enemies
        s.cd.r = 3.5; s.rig.trigger('cast', 0.5); g.audio.play('magic');
        const foes = f.enemies().filter(e => e.alive && !e.passive);
        for (let k = 0; k < 4; k++) { const t = foes[k % Math.max(1, foes.length)]; const o = V3(P0.x, P0.y + 2.2, P0.z), dir = camDir.clone().applyAxisAngle(V3(0, 1, 0), (k - 1.5) * 0.25); g.projectiles.spawn({ type: 'orb', pos: o, vel: dir.multiplyScalar(13), team: 'hero', dmg: 6, owner: W8(g).playerC, byPlayer: true, life: 3, homing: t ? { target: t, turn: 1.6 } : null, knock: 3, poise: 14 }); }
        return true;
      }
      if (I.hit('KeyX') && s.cd.x <= 0) { // phantom armour: big damage reduction for 6 s
        s.cd.x = 18; s.armorT = 6; W8(g).armorBonus = 70; g.audio.play('parry');
        if (!s.armor) { s.armor = G.createPhantomArmor(1.25); g.scene.add(s.armor.root); }
        s.armor.root.visible = true; ring(f, P0, 2.4, '#e070ff', 0.7, true); g.ui.hint('GIÁP ẢO — giảm mạnh sát thương trong 6 giây'); return true;
      }
      if (I.hit('KeyQ') || I.hit('KeyR') || I.hit('KeyX')) { g.ui.hint('Kỹ năng đang hồi chiêu'); return true; }
      return false;
    }
    sonSlots() {
      const s = this.son; if (!s) return null;
      return [['Q', '👻', 'Triệu hồi', s.cd.q, 16], ['R', '🔮', 'Cầu phép', s.cd.r, 3.5], ['X', '🛡', s.armorT > 0 ? 'Giáp ảo ' + s.armorT.toFixed(1) : 'Giáp ảo', s.cd.x, 18]];
    }
    updateSon(dt) {
      const g = this.game, s = this.son; if (!s) return;
      for (const k in s.cd) s.cd[k] = Math.max(0, s.cd[k] - dt);
      if (s.armorT > 0 && (s.armorT -= dt) <= 0) { W8(g).armorBonus = 0; if (s.armor) s.armor.root.visible = false; }
      if (g.player.char) g.player.char.root.visible = false;
      const P0 = g.player.pos, rig = s.rig; rig.root.position.copy(P0); rig.face(g.player.bodyYaw); rig.hover = 0.25;
      if (W8(g).action && !rig.timers.cast) rig.trigger('cast', 0.35);
      rig.update(dt, g.player.speedNow || Math.hypot(g.player.vel.x, g.player.vel.z));
      if (s.armor && s.armor.root.visible) { s.armor.root.position.copy(P0); s.armor.face(g.player.bodyYaw); s.armor.update(dt, 0); }
    }
    afterMrX() {
      const g = this.game, f = this.fight, X = f.mrx, xp = X.pos.clone(), P0 = g.player.pos.clone();
      // [Đợt 2 – A2-5] Sơn, Đạt, Salaza and 3 soldiers are created in fx steps mid-scene: compiled off-screen under a blackout first
      const make = () => g.a2Throwaway([() => G.createZoroP2({ name: 'Sơn' }), () => this.createDatRig(), () => { const s = G.createSalaza(); if (s.mats) for (const m of s.mats) { m.transparent = true; m.opacity = 0.0; } return s; } /* same transparent variant as the fade-in below */, () => G.createUSSoldier()]);
      const play = () => g.cutscene.play([
        { cam: { pos: [xp.x + 5, xp.y + 3, xp.z + 6], look: [xp.x, xp.y + 1.5, xp.z] } },
        { fx: () => { this.sonMode(false); const son = this.actor('son', G.createZoroP2({ name: 'Sơn' }), P(P0.x, P0.y + 2, P0.z), Math.atan2(xp.x - P0.x, xp.z - P0.z)); son.rig.flying = false; this.actor('dat', this.createDatRig(), P(P0.x + 3, P0.y + 2, P0.z + 1), Math.atan2(xp.x - P0.x, xp.z - P0.z)); g.player.char.root.visible = false; } },
        { say: [
          { s: 'son', t: 'Tụi bay kém lắm...' },
          { s: 'dat', t: '...mày bị sếp bỏ đi nộp deadline, haha!' },
          { s: 'mrx', t: 'Sếp... sếp... sếp sẽ tới cứu tao sớm thôi, haha!' }
        ] },
        { fx: () => { const sz = this.actor('salaza', G.createSalaza(), P(xp.x - 2.5, xp.y + 2, xp.z - 1), 0.4); for (const m of sz.rig.mats) { m.transparent = true; m.opacity = 0.0; } this._fadeIn = sz; teleportFx(f, sz.pos); g.setMood('void', 0.6); } },
        { cam: { pos: [xp.x + 3, xp.y + 2.6, xp.z + 7], look: [xp.x - 1.5, xp.y + 1.6, xp.z] }, dur: 1.5 },
        { say: [{ s: 'narrator', t: 'Một cái bóng hiện ra sau lưng Mr. X... Salaza đã quay lại.' }, { s: 'salaza', t: 'Deadline nộp xong rồi. Giờ tới lượt đón nhân viên về.' }] },
        { fx: () => { for (let n = 0; n < 3; n++) { const a = this.actor('us' + n, G.createUSSoldier(), P(P0.x - 3 + n * 2, P0.y + 2, P0.z + 4), Math.PI); a.rig.trigger('shoot', 2); } this._shots = 2.2; } },
        { say: [{ s: 'narrator', t: 'Quân đội Mỹ nổ súng! Nhưng đạn xuyên qua cái bóng như xuyên qua khói.' }] },
        { say: [{ s: 'son', t: 'Tất cả chúng ta chiếm được đảo rồi, bình tĩnh đã.' }, { s: 'salaza', t: 'Hẹn gặp lại, mấy đứa con. Haha!' }] },
        { fx: () => { const sz = this.actors.salaza; if (sz) { sz.rig.vanishDur = 1; sz.rig.trigger('vanish', 1); } teleportFx(f, xp); teleportFx(f, f.iron ? f.iron.pos : xp); X.rig.root.visible = false; } },
        { wait: 1.2 },
        { fx: () => { if (this.actors.salaza) this.actors.salaza.rig.root.visible = false; g.setMood(null); } },
        { say: [{ s: 'narrator', t: 'Salaza biến mất cùng Mr. X và Iron Man. Hòn đảo đã được giải phóng.' }] },
        { fade: 'out', dur: 1.2 }, { wait: 1.3 }
      ], () => {
        this._fadeIn = null; this._shots = 0; this.clearActors(); f.end(); this.p3.stage = 'done'; g.ui.fade(false, 0.5);
        if (g.player.char) g.player.char.root.visible = true; this.regroup(); g.quests.notify('p3:boss');
      });
      g.a2Cine(make, { pos: [xp.x + 5, xp.y + 3, xp.z + 6], look: [xp.x, xp.y + 1.5, xp.z] }, play);
    }
    // ---------------------------------------------------------------- epilogue + Hà Nội night + ending
    epilogue() {
      const g = this.game, h = R4().heli, cx = h.x - 12, cz = h.z + 2, y = R4().HY + 1;
      // [Đợt 2 – A2-5] the base + 9-13 rigs (generals, Sơn, Đạt, party, witch, soldiers) used to be built in the frame the cutscene started (shaders compiled in view),
      // and the Hà Nội night diorama (~600 meshes) + the whole Vietnam campus world in the middle of it. Now all of it is made under a blackout first.
      const make = async () => {
      // the new base on the island: command tent, table, flags of the base, guards, generals
      const base = new THREE.Group(), L = c => new THREE.MeshLambertMaterial({ color: c });
      const box = (w, hh, d, c, x, yy, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), L(c)); m.position.set(x, yy, z); if (ry) m.rotation.y = ry; base.add(m); return m; };
      box(9, 0.15, 7, '#4a5638', cx, y + 4, cz); for (const [dx, dz] of [[-4.4, -3.4], [4.4, -3.4], [-4.4, 3.4], [4.4, 3.4]]) box(0.2, 4, 0.2, '#3a3a30', cx + dx, y + 2, cz + dz);
      box(9, 2.2, 0.1, '#56603f', cx, y + 2.9, cz - 3.5); box(4, 0.15, 1.6, '#6a4a2a', cx, y + 1.0, cz); for (const dx of [-1.6, 1.6]) box(0.15, 1, 1.4, '#4a3420', cx + dx, y + 0.5, cz);
      box(2.2, 0.04, 1.2, '#d8d0b0', cx, y + 1.1, cz); box(0.5, 0.3, 0.5, '#2a3a2a', cx + 1.2, y + 1.25, cz - 0.3);
      for (let k = 0; k < 3; k++) { box(3, 2, 3, '#4f5a3c', cx + 9, y + 1, cz - 6 + k * 4); box(3.2, 0.2, 3.2, '#3f4a30', cx + 9, y + 2.1, cz - 6 + k * 4); }
      g.scene.add(base); this.props.push(base);
      const gen = this.actor('general', G.createUSRep({ name: 'Tướng Mỹ' }), P(cx, y + 2, cz - 1.8), 0), gen2 = this.actor('general2', G.createUSRep({ name: 'Tướng hải quân' }), P(cx + 1.6, y + 2, cz - 1.6), -0.3);
      const son = this.actor('son', G.createZoroP2({ name: 'Sơn' }), P(cx - 1.8, y + 2, cz + 1.6), Math.PI * 0.85); son.rig.flying = false;
      const dat = this.actor('dat', this.createDatRig(), P(cx + 3.6, y + 2, cz + 2.2), Math.PI * 1.15);
      this.hideParty(true); g.player.teleport(P(cx - 0.2, y, cz + 1.8), Math.PI);
      ['don', 'nhon', 'chon2'].forEach((k, i) => this.actor('p' + k, new G.Character(k, {}), P(cx - 3 + i * 1.2, y + 2, cz + 3 + (i % 2) * 0.6), Math.PI));
      if (this.p3.witch) this.actor('pw', G.createWitch(), P(cx + 1.6, y + 2, cz + 3.4), Math.PI);
      for (let n = 0; n < 2; n++) this.actor('g' + n, G.createUSSoldier(), P(cx - 5 + n * 10, y + 2, cz - 2), 0);
      if (!G.A2.off('nocutwarm')) { this.hanoiNight(true, true); await this._hnPre.vn; } // the night diorama + campus world, built hidden (revealed by the cutscene's own step)
      };
      const play = () => g.cutscene.play([
        { title: 'CHƯƠNG 6 — EPILOGUE', show: 2.5 },
        { cam: { pos: [cx + 10, y + 7, cz + 12], look: [cx, y + 1, cz] } },
        { cam: { pos: [cx + 4, y + 3, cz + 5], look: [cx, y + 1.2, cz] }, dur: 3 },
        { say: [
          { s: 'general', t: 'Hòn đảo đã được giải phóng. Dân làng an toàn, khu công nghiệp đã bị phong tỏa. Cảm ơn các anh.' },
          { s: 'general2', t: 'Nhưng Salaza và hai thuộc hạ vẫn còn ngoài kia. Hắn có thể đi đâu?' },
          { s: 'son', t: 'Lúc còn ở căn cứ, Salaza từng nói một câu... Hắn có một căn cứ bí mật sâu bên trong Việt Nam.' },
          { s: 'dat', t: 'Dưới lòng đất ở Đồng Nai. Người dân bên trên không hề biết nó tồn tại.' },
          { s: 'nhon', t: 'Câu đố khó nhất từ trước tới giờ: căn cứ ngầm ở đâu? Đáp án: ...ở Đồng Nai, nhưng chỗ nào thì chịu.' },
          { s: 'chon2', t: 'Đồng Nai có bưởi ngon không?' },
          { s: 'don', t: 'Tập trung đi!' },
          { s: 'general', t: 'Đây là chuyện rất nghiêm trọng. Chúng ta cần sự phối hợp của phía Việt Nam.' },
          { s: 'general2', t: 'Chúng tôi quyết định: Lôn sẽ bay đến Hà Nội ngay trong đêm nay, gặp Chủ tịch nước Nguyễn Thanh Hải Lôn.' },
          { s: 'lon', t: 'Trùng tên tôi luôn à? ...Được. Tôi đi ngay.' },
          { s: 'son', t: 'Cẩn thận. Salaza không bao giờ chỉ có một kế hoạch.' }
        ] },
        { fx: () => { const P0 = g.player.pos; this._heli = G.Part2StoryManager.prototype.makeHeli.call(null); this._heli.position.set(h.x, h.y, h.z); this._heli.rotation.y = Math.PI; /* [C] nose -z like the parked one, so it takes off forward */ g.scene.add(this._heli); this.props.push(this._heli); if (g.re4fx) g.re4fx.heli.visible = false; g.player.teleport(P(h.x + 3, h.y, h.z + 2), -Math.PI / 2); } },
        { cam: { pos: [h.x + 12, h.y + 5, h.z + 10], look: [h.x, h.y + 1.5, h.z] }, dur: 2 },
        { say: [{ s: 'narrator', t: 'Lôn chuẩn bị hành trang. Song Hỏa, giáp kim cương... và một ổ bánh mì Chôn nhét vào túi.' }] },
        { fx: () => { g.player.char.root.visible = false; let up = 0; this.anim = dt => { up += dt; const hl = this._heli; hl.position.y = h.y + up * up * 2.2; hl.position.z = h.z - up * up * 3; hl.userData.rotor.rotation.y += dt * 30; }; g.audio.play('heli'); } },
        { cam: { pos: [h.x - 14, h.y + 8, h.z + 20], look: [h.x, h.y + 10, h.z - 10] }, dur: 4 },
        { fade: 'out', dur: 1 }, { wait: 1.2 },
        { fx: () => this.hanoiNight(true) },
        { fade: 'in', dur: 1 },
        { title: 'HÀ NỘI — 23:40', show: 3 },
        { cam: { pos: [0, 30, 70], look: [0, 6, 0] } },
        { cam: { pos: [26, 14, 30], look: [0, 4, 0] }, dur: 5 },
        { say: [{ s: 'narrator', t: 'Thủ đô về đêm. Trực thăng chở Lôn hạ cánh trong im lặng.' }] },
        { fade: 'out', dur: 0.8 }, { wait: 0.9 },
        { fx: () => this.showCampusNight() },
        { fade: 'in', dur: 0.8 },
        { title: 'ĐỒNG NAI — CÙNG LÚC ĐÓ', show: 3 },
        { cam: { pos: [64, 39, 139], look: [64, 20, 112] } },
        { cam: { pos: [106, 28, 105], look: [64, 20, 68] }, dur: 6 },
        { say: [{ s: 'narrator', t: 'Cao đẳng Kỹ thuật - Công nghệ Đai Nồng. Ban ngày là một ngôi trường yên bình.' }, { s: 'narrator', t: 'Nhưng sâu dưới sân trường, những cỗ máy của Salaza bắt đầu chuyển động...' }] },
        { cam: { pos: [39, 25, 71], look: [46, 21, 66] }, dur: 3 },
        { fade: 'out', dur: 1.5 }, { wait: 1.6 }
      ], () => {
        this.hanoiNight(false); this.anim = null; this.clearActors(); this.clearProps(); if (g.re4fx) g.re4fx.heli.visible = true;
        g.player.char.root.visible = true; this.p3.ended = true; g.saveNow('p3end'); g.ui.fade(false, 0.6); this.regroup();
        g.quests.notify('p3:end'); g.ui.part3Ending();
      });
      g.a2Cine(make, { pos: [cx + 10, y + 7, cz + 12], look: [cx, y + 1, cz] }, play);
    }
    showCampusNight() { // second half of the final cinematic: Đồng Nai, the campus at night (real voxel world + details)
      const g = this.game, hn = this._hn; if (!hn) return;
      hn.vn.then(W => { if (this._hn !== hn) return; hn.grp.visible = false; if (!W.chunks.size) { g.a2Light(W); g.a2Build(W); } /* [C] phone / desktop memory manager may have freed the chunks of a hidden world */ W.setVisible(true); for (const ms of W.chunks.values()) for (const m of ms) m.visible = true; if (g.vietnamDetails) g.vietnamDetails.show(true); });
    }
    // [Đợt 2 – A2-5/8] hanoiNight(true, true) only BUILDS the diorama (hidden) + starts the Vietnam campus world; hanoiNight(true) reveals it. The epilogue builds
    // both under a blackout before the cutscene; with ?nocutwarm hanoiNight(true) builds + reveals in one go like before.
    hanoiNight(on, prepOnly) { // fictional night diorama of the capital, built for the final cinematic (world hidden meanwhile)
      const g = this.game;
      if (on) {
        if (!this._hnPre) this._hnPre = this._hnBuild();
        if (prepOnly) return;
        const pre = this._hnPre; this._hnPre = null;
        pre.grp.visible = true;
        this._hn = { grp: pre.grp, sky: g.skyColor.clone(), fogFar: g.fogFar, vn: pre.vn };
        g.world.setVisible(false); if (g.oceanRE4) g.oceanRE4.visible = false; g.clouds.visible = false; if (g.re4fx) g.re4fx.show(false);
        g.skyColor.set('#0b1424'); g.fogFar = 260; g.hemi.color.set('#6a7aa8');
        for (const n of g.npcs.list) { n._hnVis = n.visible; n.visible = false; } for (const k in this.actors) this.actors[k].rig.root.visible = false; // island people stay off-screen
      } else if (this._hnPre && !this._hn) { // built but never shown (cutscene aborted): throw it away
        const pre = this._hnPre; this._hnPre = null; g.scene.remove(pre.grp); pre.grp.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); if (this._hnLon) { this._hnLon.dispose(); this._hnLon = null; }
      } else if (this._hn) {
        g.scene.remove(this._hn.grp); this._hn.grp.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); if (this._hnLon) this._hnLon.dispose();
        if (g.vietnamDetails) g.vietnamDetails.show(false); if (g.worlds.vietnam) g.worlds.vietnam.setVisible(false);
        for (const n of g.npcs.list) if (n._hnVis != null) { n.visible = n._hnVis; delete n._hnVis; }
        g.world.setVisible(true); if (g.oceanRE4) g.oceanRE4.visible = true; g.clouds.visible = true; if (g.re4fx) g.re4fx.show(true);
        g.skyColor.copy(this._hn.sky); g.fogFar = this._hn.fogFar; g.hemi.color.set('#ffffff'); this._hn = null;
      }
    }
    _hnBuild() {
      const g = this.game;
      {
        // [Đợt 2 – A2-8] one material per colour (was a NEW material per box: ~600 materials) and the diorama is built hidden under a blackout
        const Lc = {}, Bc = {}, cache = !G.A2.off('nocutwarm');
        const grp = new THREE.Group(), L = c => cache ? (Lc[c] || (Lc[c] = new THREE.MeshLambertMaterial({ color: c }))) : new THREE.MeshLambertMaterial({ color: c }), B = c => cache ? (Bc[c] || (Bc[c] = new THREE.MeshBasicMaterial({ color: c }))) : new THREE.MeshBasicMaterial({ color: c });
        const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); grp.add(o); return o; };
        const ground = box(260, 1, 260, L('#1c2228'), 0, -0.5, 0); void ground;
        const lake = new THREE.Mesh(new THREE.CircleGeometry(22, 40), new THREE.MeshLambertMaterial({ color: '#1a3346', emissive: '#08121c' })); lake.rotation.x = -Math.PI / 2; lake.position.y = 0.05; grp.add(lake);
        // small three-tier tower on an islet + an arched red bridge (stylized)
        box(4, 0.6, 4, L('#3a4a3a'), 6, 0.3, 4); for (let k = 0; k < 3; k++) box(2.4 - k * 0.6, 1.4, 2.4 - k * 0.6, L('#cfc6a8'), 6, 1.2 + k * 1.4, 4); box(0.6, 0.8, 0.6, L('#8a3a2a'), 6, 5.3, 4);
        for (let k = 0; k < 14; k++) { const a = k / 13 * Math.PI; box(1.4, 0.25, 1.2, L('#c0302a'), -18 + k * 1.5, 0.8 + Math.sin(a) * 2.2, -8); }
        // city blocks with warm/cool lit windows, street lamps
        const R = G.rng(77), wins = [B('#ffd890'), B('#ffeec0'), B('#9fd0ff')];
        for (let k = 0; k < 60; k++) {
          const a = R() * Math.PI * 2, r = 30 + R() * 60, x = Math.cos(a) * r, z = Math.sin(a) * r, w = 5 + R() * 7, h = 6 + R() * 26, d = 5 + R() * 7;
          box(w, h, d, L(['#2a2f38', '#323844', '#3a3530'][k % 3]), x, h / 2, z);
          for (let j = 0; j < 8; j++) if (R() < 0.7) box(0.8, 0.9, 0.1, wins[Math.floor(R() * 3)], x + (R() - 0.5) * (w - 1), 1.5 + R() * (h - 2), z + d / 2 + 0.06);
        }
        for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; box(0.2, 3, 0.2, L('#202020'), Math.cos(a) * 25, 1.5, Math.sin(a) * 25); box(0.5, 0.4, 0.5, B('#ffe0a0'), Math.cos(a) * 25, 3.1, Math.sin(a) * 25); }
        const moon = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), B('#f4f0d8')); moon.position.set(-60, 70, -120); grp.add(moon);
        const heli = G.Part2StoryManager.prototype.makeHeli.call(null); heli.position.set(31, 0.2, 9); heli.rotation.y = -0.6; grp.add(heli); // landed on the lakeside promenade
        const lon = new G.Character('lon', {}); lon.root.position.set(26, 0, 13); lon.face(-0.6, true); lon.update(0.016, 0); grp.add(lon.root); this._hnLon = lon;
        grp.position.set(0, 0, 0);
        grp.visible = false; g.scene.add(grp); // revealed by hanoiNight(true)
        // the campus world (cut to after Hà Nội) loads lazily in the background meanwhile
        const vn = g.ensureVietnam({ photos: false }).then(W => { if (!W.chunks.size) { g.a2Light(W); g.a2Build(W); } return W; });
        return { grp, vn };
      }
    }

    // ---------------------------------------------------------------- per-frame
    update(dt) {
      const g = this.game;
      this.updateActors(dt);
      for (let i = this.fx.length - 1; i >= 0; i--) { const f = this.fx[i]; if (f.update(dt, f) === false) { f.dispose && f.dispose(); this.fx.splice(i, 1); } }
      if (this.anim) this.anim(dt);
      if (this._asm) { this._asmT += dt; this._asm.rig.assemble(Math.min(1, this._asmT / 2.6)); }
      if (this._fadeIn) for (const m of this._fadeIn.rig.mats) m.opacity = Math.min(0.75, m.opacity + dt * 0.6);
      if (this._shots > 0) { this._shots -= dt; if (Math.random() < 0.3) { const p = g.player.pos; g.particles.burst(p.x + (Math.random() - 0.5) * 6, p.y + 1.4, p.z + 4, '#ffd070', 3, { glow: true, speed: 1, life: 0.15 }); g.audio.play('reloadDone'); } }
      this.updateSon(dt);
      // dynamic waypoint for the long walk down to the base
      if (this._guide && !g.cutscene.active) {
        const p = g.player.pos, A = R4().anchors;
        // factory floor → stair S1 (NE corner) → upper corridor west → stair S2 → middle corridor east → arena corridor → balcony stair
        if (p.y > 28) g.ui.waypoint(P(168.5, R4().IY + 1.5, 64.5));
        else if (p.y > 20) g.ui.waypoint(P(137.5, 25, 70.5));
        else if (p.y > 12) g.ui.waypoint(p.x < 171 ? P(173.5, 17, 61.5) : P(173.5, 17, 84.5));
        else g.ui.waypoint(P(A.arena.x, A.arena.y + 2, A.arena.z));
      }
      // keep the Hà Nội diorama night sky
      if (this._hn) { g.skyColor.set('#0b1424'); }
    }
  }
  const W8 = g => g.weapons;
  G.Part3StoryManager = Part3StoryManager;
})();
