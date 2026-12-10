// parry.js — RE-style parry for the web game. [C] port 26/11 of the tested C# module
//   DonLon_Unity_Pilot/Tools/Combat/ParryRE/Runtime/Core (ParryConfig, ParryEnums, ParryEvents, ParryController,
//   ParryResolver, PostureTracker, SharpnessTracker, FinisherController, IParryContext).
// Part 1 (G.ParryRE.*): the C# classes, same names / fields / formulas. Pure JS, no THREE, runs in node (tests/parry.test.js).
// Part 2 (G.ParryRE.Binding): glue to the game's combat core (combat-core.js C.damage pre-resolve hook, MeleeAction
//   telegraph, projectile incoming, boss state telegraphs), hitstop / slow-mo time factor, HUD, keys.
// Keys: tap C = parry (hold C with a shield = guard, as before) · hold G = sharpen · LMB within 1.2 s of a perfect
//   parry (or a boss posture break) = finisher. ?oldparry turns all of it off (old shield parry window 0.18 s).
'use strict';
(function (root) {
  const G = root.G || (root.G = {});
  const EPS = 1e-4;

  // ------------------------------------------------------------------ ParryEnums.cs
  const ParryMode = Object.freeze({ Original: 0, RE: 1 });
  const ParryOutcome = Object.freeze({ None: 0, Perfect: 1, Normal: 2, Whiff: 3, Blocked: 4 });
  const Difficulty = Object.freeze({ Easy: 0, Normal: 1, Hard: 2 });
  const MeleePhase = Object.freeze({ None: 0, Windup: 1, Active: 2, Recovery: 3 });

  // ------------------------------------------------------------------ ParryConfig.cs (every tunable number)
  class ParryConfig {
    constructor() {
      this.PerfectWindow = 0.10; this.NormalWindow = 0.25; this.PressCooldown = 0.35; this.WhiffRecovery = 0.45;
      this.NormalCost = 12; this.PerfectCost = 2; this.HeavyCostMul = 2; this.HitCost = 0.5; this.BluntDamageMul = 0.6;
      this.SharpenRate = 40; this.SharpenSafeTime = 2.0; this.KeenThreshold = 80; this.KeenPerfectBonus = 1.2;
      this.NormalHeavyChip = 0.25; this.NormalPushback = 1.2; this.NormalEnemyPush = 0.8; this.PerfectStagger = 1.5;
      this.PerfectEnemyPush = 1.5; this.PerfectIFrames = 0.4; this.NormalIFrames = 0.2; this.ShieldWindowMul = 1.5;
      this.FinisherWindow = 1.2; this.FinisherRange = 2.5; this.FinisherMul = 2.5; this.FinisherCapFrac = 0.8;
      this.FinisherAoe = 3.0; this.FinisherKnock = 8; this.FinisherPoise = 999; this.FinisherAoeStagger = 1.0;
      this.FinisherAoeDamageMul = 0.4; this.FinisherIFrames = 0.9;
      this.BossPostureMax = 100; this.PerfectPostureDmg = 30; this.NormalPostureDmg = 10; this.PostureRegenDelay = 3.0;
      this.PostureRegenRate = 8; this.BossBreakStagger = 2.5; this.BossFinisherMul = 1.5;
      this.PerfectHitstop = 0.12; this.NormalHitstop = 0.05; this.SlowmoScale = 0.3; this.SlowmoTime = 0.25;
      this.PerfectShake = 0.15; this.CueLeadTime = 0.65;
      this.ShowParryCue = true; this.Difficulty = Difficulty.Normal;
      // [C] 27/11 upgrade v2 (game-only; all OFF here so the C# numbers and tests are unchanged, the game presets turn them on):
      //   SpamWindow     Sekiro-style anti-mash: a press within SpamWindow s of the previous one gets its windows x SpamWindowMul
      //   EarlyBlock     Sekiro "a missed deflect becomes a guard": a melee hit landing after the window of an EARLY press is
      //                  blocked (damage x BlockDamageMul, no whiff lock) instead of a whiff
      //   NormalDeflectProjectiles  a Normal-window press also deflects arrows / rocks (only Perfect in C#)
      this.SpamWindow = 0; this.SpamWindowMul = 0.45; this.EarlyBlock = false; this.BlockDamageMul = 0.5; this.NormalDeflectProjectiles = false;
    }
    static Normal() { return new ParryConfig(); }
    // Section 5.10 overrides windows, sharpness costs and the cue. Other numbers stay at Normal.
    static ForDifficulty(d) {
      const c = new ParryConfig(); c.Difficulty = d;
      if (d === Difficulty.Easy) { c.NormalWindow = 0.35; c.PerfectWindow = 0.14; c.NormalCost = 8; c.PerfectCost = 0; c.ShowParryCue = true; }
      else if (d === Difficulty.Hard) { c.NormalWindow = 0; c.PerfectWindow = 0.08; c.NormalCost = 15; c.PerfectCost = 3; c.ShowParryCue = false; }
      return c;
    }
  }

  // ------------------------------------------------------------------ ParryEvents.cs (C# `+=` becomes events.on('OnX', fn))
  class ParryEvents {
    constructor() { this._h = {}; }
    on(name, fn) { (this._h[name] || (this._h[name] = [])).push(fn); return fn; }
    off(name, fn) { const a = this._h[name]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
    _emit(name, a, b, c, d) { const l = this._h[name]; if (l) for (const fn of l.slice()) fn(a, b, c, d); }
    Blunt(who, mul) { this._emit('OnBlunt', who, mul); }
    SharpenStart(who) { this._emit('OnSharpenStart', who); }
    SharpenTick(who, value) { this._emit('OnSharpenTick', who, value); }
    SharpenEnd(who, completed) { this._emit('OnSharpenEnd', who, completed); }
    FinisherAvailable(target, window, player) { this._emit('OnFinisherAvailable', target, window, player); }
    FinisherUsed(target, player, hits) { this._emit('OnFinisherUsed', target, player, hits); }
    PostureChanged(boss, cur, max) { this._emit('OnPostureChanged', boss, cur, max); }
    PostureBreak(boss) { this._emit('OnPostureBreak', boss); }
    UnparryableTelegraph(attacker, secondsToImpact) { this._emit('OnUnparryableTelegraph', attacker, secondsToImpact); }
    ProjectileDeflected(projectile) { this._emit('OnProjectileDeflected', projectile); }
    ParryCue(attacker, secondsToImpact, isProjectile) { this._emit('OnParryCue', attacker, secondsToImpact, isProjectile); }
    Resolved(outcome, attacker, target, delta) { this._emit('OnParryResolved', outcome, attacker, target, delta); }
    Sound(id) { this._emit('OnSound', id); }
    Shake(amount) { this._emit('OnShake', amount); }
  }

  // ------------------------------------------------------------------ ParryController.cs
  const MELEE_IDS = new Set([101, 102, 110, 111, 112, 113, 114, 115, 126]);
  class ParryController {
    constructor(cfg) {
      this._cfg = cfg; this.PressTime = -Infinity; this.CooldownLeft = 0; this.WhiffLeft = 0; this.PressConsumed = false;
      this.CancelledWindup = false; this.Phase = MeleePhase.None; this.IsSharpening = false; this.LastOutcome = ParryOutcome.None; this.MoveScale = 1;
    }
    get IsWhiffLocked() { return this.WhiffLeft > EPS; }
    get CanPress() { return this.CooldownLeft <= EPS && !this.IsWhiffLocked; }
    // Returns false when the press is ignored (cooldown, lock, or cannot parry).
    Press(now, player, sharpness) {
      this.CancelledWindup = false;
      if (!this.CanPress) return false;
      if (!this.CanParry(player, sharpness)) return false;
      if (this.Phase === MeleePhase.Windup) this.CancelledWindup = true;
      const sw = this._cfg.SpamWindow || 0;   /* [C] v2 anti-mash */
      this.Spammed = sw > 0 && this.PressTime !== -Infinity && now - this.PressTime < sw + EPS;
      this.PressTime = now; this.PressConsumed = false; this.CooldownLeft = this._cfg.PressCooldown; this.LastOutcome = ParryOutcome.None;
      return true;
    }
    HasOpenPress(impactTime) {
      if (this.PressConsumed) return false;
      if (this.PressTime === -Infinity) return false;
      return impactTime + EPS >= this.PressTime;
    }
    ConsumePress() { this.PressConsumed = true; }
    BeginWhiff(now) { this.PressConsumed = true; this.WhiffLeft = this._cfg.WhiffRecovery; this.MoveScale = 0.5; this.LastOutcome = ParryOutcome.Whiff; }
    Tick(dt) {
      if (this.CooldownLeft > 0) this.CooldownLeft -= dt;
      if (this.WhiffLeft > 0) { this.WhiffLeft -= dt; if (this.WhiffLeft <= EPS) { this.WhiffLeft = 0; this.MoveScale = 1; } }
    }
    get CanAttack() { return !this.IsWhiffLocked && this.Phase !== MeleePhase.Active && this.Phase !== MeleePhase.Recovery; }
    CanParry(player, sharpness) {
      if (!player || !player.IsPlayer) return false;
      if (player.IsStaggered || this.IsWhiffLocked || this.IsSharpening) return false;
      if (this.Phase === MeleePhase.Active || this.Phase === MeleePhase.Recovery) return false;
      if (player.IsAttackingActive && this.Phase !== MeleePhase.Windup) return false;
      if (player.HasShield) return true;
      const id = player.HeldWeaponId;
      if (!ParryController.IsMeleeWeapon(id)) return false;
      if (sharpness && sharpness.IsBlunt(id)) return false;
      return true;
    }
    static IsMeleeWeapon(id) { return MELEE_IDS.has(id); }
    static IsShield(id) { return id === 119 || id === 125; }
  }

  // ------------------------------------------------------------------ SharpnessTracker.cs
  const clamp100 = v => (v < 0 ? 0 : v > 100 ? 100 : v);
  class SharpnessTracker {
    constructor(cfg, events) { this._byWeapon = new Map(); this._cfg = cfg; this._events = events; this.Sharpening = false; this.SafeLeft = 0; this._sharpenWeapon = 0; }
    Get(weaponId) { if (weaponId === 0) return 0; return this._byWeapon.has(weaponId) ? this._byWeapon.get(weaponId) : 100; }
    IsBlunt(weaponId) { return weaponId !== 0 && this.Get(weaponId) <= EPS; }
    IsKeen(weaponId) { return this.Get(weaponId) + EPS >= this._cfg.KeenThreshold; }
    Spend(weaponId, cost, who) {
      if (weaponId === 0 || cost <= 0) return this.Get(weaponId);
      const before = this.Get(weaponId), after = clamp100(before - cost);
      this._byWeapon.set(weaponId, after);
      if (before > EPS && after <= EPS) this._events.Blunt(who, this._cfg.BluntDamageMul);
      return after;
    }
    OnMeleeHit(weaponId, who) { this.Spend(weaponId, this._cfg.HitCost, who); }
    TryBeginSharpen(weaponId, timeSinceCombat, standingStill, who) {
      if (this.Sharpening) return true;
      if (weaponId === 0) return false;
      if (!standingStill || timeSinceCombat + EPS < this._cfg.SharpenSafeTime) return false;
      if (this.Get(weaponId) + EPS >= 100) return false;
      this.Sharpening = true; this.SafeLeft = 0; this._sharpenWeapon = weaponId;
      this._events.SharpenStart(who);
      return true;
    }
    // dt is combat-clock seconds. Interrupt on move or hit.
    TickSharpen(dt, standingStill, tookHit, who) {
      if (!this.Sharpening) return;
      if (!standingStill || tookHit) { this._End(who, false); return; }
      const before = this.Get(this._sharpenWeapon), after = clamp100(before + this._cfg.SharpenRate * dt);
      this._byWeapon.set(this._sharpenWeapon, after);
      this._events.SharpenTick(who, after);
      if (after + EPS >= 100) this._End(who, true);
    }
    InterruptSharpen(who) { if (this.Sharpening) this._End(who, false); }
    NoteCombat(now) { }
    _End(who, completed) { this.Sharpening = false; this._events.SharpenEnd(who, completed); }
  }

  // ------------------------------------------------------------------ PostureTracker.cs
  class PostureState { constructor() { this.Current = 0; this.Max = 0; this.RegenWait = 0; this.Broken = false; } }
  class PostureTracker {
    constructor(cfg, events) { this._map = new Map(); this._cfg = cfg; this._events = events; }
    HasPosture(c) { return !!c && c.IsBoss; }
    Get(boss) {
      let s = this._map.get(boss.Id);
      if (!s) { s = new PostureState(); s.Current = this._cfg.BossPostureMax; s.Max = this._cfg.BossPostureMax; this._map.set(boss.Id, s); }
      return s;
    }
    Peek(id) { return this._map.get(id) || null; }
    // Returns true when this chip breaks posture.
    ApplyDamage(boss, amount) {
      const s = this.Get(boss);
      if (s.Broken) return false;
      s.Current = PostureTracker._Clamp(s.Current - amount, s.Max);
      s.RegenWait = this._cfg.PostureRegenDelay;
      this._events.PostureChanged(boss, s.Current, s.Max);
      if (s.Current <= EPS) { s.Current = 0; s.Broken = true; this._events.PostureBreak(boss); return true; }
      return false;
    }
    Refill(boss) { const s = this.Get(boss); s.Current = s.Max; s.Broken = false; s.RegenWait = 0; this._events.PostureChanged(boss, s.Current, s.Max); }
    Tick(dt, bosses) {
      if (!bosses) return;
      for (const b of bosses) {
        if (!this.HasPosture(b)) continue;
        const s = this.Get(b);
        if (s.Broken || s.Current + EPS >= s.Max) continue;
        let d = dt;   // C# reassigns the loop's dt here; a local copy keeps the other bosses on the full dt
        if (s.RegenWait > 0) { s.RegenWait -= d; if (s.RegenWait > 0) continue; d = -s.RegenWait; s.RegenWait = 0; }
        const before = s.Current;
        s.Current = PostureTracker._Clamp(s.Current + this._cfg.PostureRegenRate * d, s.Max);
        if (s.Current - before > EPS) this._events.PostureChanged(b, s.Current, s.Max);
      }
    }
    static _Clamp(v, max) { return v < 0 ? 0 : v > max ? max : v; }
  }

  // ------------------------------------------------------------------ FinisherController.cs
  class FinisherController {
    constructor(cfg, events, world, sharpness) { this._cfg = cfg; this._events = events; this._world = world; this._sharpness = sharpness; this._offer = null; }
    get HasOffer() { return this._offer != null; }
    get Offer() { return this._offer; }
    Open(player, target, boss) {
      this._offer = { Player: player, Target: target, ExpireTime: this._world.Now + this._cfg.FinisherWindow, Boss: boss };
      this._events.FinisherAvailable(target, this._cfg.FinisherWindow, player);
    }
    TryUse(player) {
      const o = this._offer, cfg = this._cfg;
      if (o == null || o.Player !== player) return false;
      if (this._world.Now > o.ExpireTime + EPS) { this._offer = null; return false; }
      const target = o.Target, dx = target.PosX - player.PosX, dz = target.PosZ - player.PosZ, dist = Math.sqrt(dx * dx + dz * dz);
      if (dist > cfg.FinisherRange + EPS) return false;
      const mul = cfg.FinisherMul * (o.Boss ? cfg.BossFinisherMul : 1), dmg = player.WeaponDamage * mul;
      player.AddIFrames(cfg.FinisherIFrames);
      this._world.ApplyDamage(target, dmg, true, cfg.FinisherCapFrac, cfg.FinisherKnock, cfg.FinisherPoise, player.PosX, player.PosZ);
      if (this._sharpness && !player.HasShield) this._sharpness.OnMeleeHit(player.HeldWeaponId, player);
      const hits = [target];
      for (const other of this._world.EnemiesOfNear(player, target.PosX, target.PosZ, cfg.FinisherAoe)) {
        if (other === target || other === player) continue;
        this._world.ApplyDamage(other, dmg * cfg.FinisherAoeDamageMul, true, cfg.FinisherCapFrac, cfg.FinisherKnock, cfg.FinisherPoise, target.PosX, target.PosZ);
        other.Stagger(cfg.FinisherAoeStagger, false);
        hits.push(other);
      }
      this._events.FinisherUsed(target, player, hits);
      this._events.Sound('finisher_hit');
      this._offer = null;
      return true;
    }
    Tick(now) { if (this._offer != null && now > this._offer.ExpireTime + EPS) this._offer = null; }
  }

  // ------------------------------------------------------------------ ParryResolver.cs
  class ParryResolveResult {
    constructor() { this.Outcome = ParryOutcome.None; this.SwallowHit = false; this.BlockMul = 1; this.ChipDamage = 0; this.FinisherOpened = false; this.PostureBroken = false; this.ProjectileDestroyed = false; this.CancelledAttack = false; }
  }
  const DEFLECTABLE = new Set(['arrow', 'bolt', 'rock', 'scrap', 'plasma', 'axe', 'orb', 'note']); /* [09/12] Zoro P2 magic orbs and note shots were showing the C mark but could not be deflected */
  class ParryResolver {
    constructor(cfg, events, world) {
      this.Mode = ParryMode.RE; this.Config = cfg; this.Events = events; this.World = world;
      this.Sharpness = new SharpnessTracker(cfg, events); this.Posture = new PostureTracker(cfg, events);
      this.Controller = new ParryController(cfg); this.Finisher = new FinisherController(cfg, events, world, this.Sharpness);
      this._cued = new Set(); this._telegraphed = new Set();
    }
    PreResolve(hit) {
      const result = new ParryResolveResult();
      if (this.Mode === ParryMode.Original) return result;
      if (hit.Target == null || !hit.Target.IsPlayer) return result;
      const now = hit.ImpactTime, C = this.Controller;
      const attempted = C.HasOpenPress(now) && C.CanParry(hit.Target, this.Sharpness);
      if (hit.Unparryable || ParryResolver._IsAlwaysUnparryable(hit)) { if (attempted) this._FailWhiff(hit, result); return result; }
      if (!attempted) return result;
      const perfect = this._PerfectWindow(hit.Target); let normal = this._NormalWindow(hit.Target);
      if (perfect > normal) normal = perfect;
      const delta = now - C.PressTime;
      if (delta < -EPS) return result;
      if (delta > normal + EPS) {
        if (this.Config.EarlyBlock && !hit.IsProjectile) {   /* [C] v2: pressed too early -> the press turns into a guard */
          C.ConsumePress(); C.LastOutcome = ParryOutcome.Blocked;
          result.Outcome = ParryOutcome.Blocked; result.BlockMul = this.Config.BlockDamageMul;
          this.Events.Sound('parry_normal'); this.Events.Resolved(ParryOutcome.Blocked, hit.Attacker, hit.Target, delta);
          return result;
        }
        this._FailWhiff(hit, result); return result;
      }
      const perfectHit = delta <= perfect + EPS;
      if (hit.IsProjectile && !perfectHit && !this.Config.NormalDeflectProjectiles) { this._FailWhiff(hit, result); return result; }
      if (hit.IsProjectile && !ParryResolver._CanDeflect(hit.ProjectileType)) { this._FailWhiff(hit, result); return result; }
      C.ConsumePress();
      C.LastOutcome = perfectHit ? ParryOutcome.Perfect : ParryOutcome.Normal;
      result.Outcome = C.LastOutcome; result.SwallowHit = true; result.CancelledAttack = C.CancelledWindup; C.CancelledWindup = false;
      this._ApplySuccess(hit, perfectHit, result);
      this.Events.Resolved(result.Outcome, hit.Attacker, hit.Target, delta);
      return result;
    }
    // Call when the press window expires with no incoming hit.
    // [C] JS: the expiry uses the same (shield / keen / difficulty) windows as PreResolve. C# used Config.NormalWindow,
    // which whiffs a still-valid shield press (0.25 < 0.375) and every Hard press (NormalWindow 0) on the next frame.
    // The 3D demo (parry3d/index.html step()) also uses the scaled windows. All C# test cases give the same result.
    ExpirePress(now, player) {
      if (this.Mode === ParryMode.Original) return;
      if (this.Controller.PressConsumed) return;
      let w = this.Config.NormalWindow;
      if (player) w = Math.max(this._NormalWindow(player), this._PerfectWindow(player));
      if (now - this.Controller.PressTime > w + EPS) {
        this.Controller.BeginWhiff(now);
        this.Events.Sound('parry_whiff');
        this.Events.Resolved(ParryOutcome.Whiff, null, player, now - this.Controller.PressTime);
      }
    }
    NoteTelegraph(hitKey, attacker, secondsToImpact, unparryable, isProjectile) {
      if (this.Mode === ParryMode.Original) return;
      if (secondsToImpact > this.Config.CueLeadTime + EPS) return;
      if (unparryable) {
        if (hitKey != null) { if (this._telegraphed.has(hitKey)) return; this._telegraphed.add(hitKey); }
        this.Events.UnparryableTelegraph(attacker, secondsToImpact); return;
      }
      if (!this.Config.ShowParryCue) return;
      // [09/12] the C mark used to be announced ONCE, then a setTimeout hid it 1.5 s later — a dash cued
      // during its wind-up went dark before the blade arrived. Re-announce every frame with the fresh eta.
      this.Events.ParryCue(attacker, secondsToImpact, isProjectile);
    }
    // [C] JS only: the key sets would grow forever in a long session (C# kept them for the test lifetime)
    PruneTelegraphs() { if (this._cued.size > 256) this._cued.clear(); if (this._telegraphed.size > 256) this._telegraphed.clear(); }
    MeleeDamageMul(player) {
      if (player == null || player.HasShield) return 1;
      if (this.Sharpness && this.Sharpness.IsBlunt(player.HeldWeaponId)) return this.Config.BluntDamageMul;
      return 1;
    }
    _PerfectWindow(player) {
      let w = this.Config.PerfectWindow;
      if (player.HasShield) w *= this.Config.ShieldWindowMul;
      else if (this.Sharpness && this.Sharpness.IsKeen(player.HeldWeaponId)) w *= this.Config.KeenPerfectBonus;
      if (this.Controller.Spammed) w *= this.Config.SpamWindowMul;   /* [C] v2 anti-mash */
      return w;
    }
    _NormalWindow(player) { let w = this.Config.NormalWindow; if (player.HasShield) w *= this.Config.ShieldWindowMul; if (this.Controller.Spammed) w *= this.Config.SpamWindowMul; return w; }
    _ApplySuccess(hit, perfect, result) {
      const cfg = this.Config, player = hit.Target, shield = player.HasShield, weapon = shield ? 0 : player.HeldWeaponId;
      if (!shield && this.Sharpness) {
        let cost = perfect ? cfg.PerfectCost : cfg.NormalCost;
        if (!perfect && hit.Heavy) cost *= cfg.HeavyCostMul;
        this.Sharpness.Spend(weapon, cost, player);
      }
      if (perfect) {
        player.AddIFrames(cfg.PerfectIFrames); this.World.Hitstop(cfg.PerfectHitstop); this.World.Slowmo(cfg.SlowmoScale, cfg.SlowmoTime);
        this.Events.Shake(cfg.PerfectShake); this.Events.Sound('parry_perfect');
      } else {
        player.AddIFrames(cfg.NormalIFrames); this.World.Hitstop(cfg.NormalHitstop); this.Events.Sound('parry_normal');
        player.Push(-Math.sin(player.Yaw), -Math.cos(player.Yaw), cfg.NormalPushback);
        if (hit.Heavy) {
          result.ChipDamage = hit.Amount * cfg.NormalHeavyChip;
          this.World.ApplyDamage(player, result.ChipDamage, true, 1, 0, 0, hit.Attacker != null ? hit.Attacker.PosX : player.PosX, hit.Attacker != null ? hit.Attacker.PosZ : player.PosZ);
        }
      }
      if (hit.IsProjectile) {
        this.World.DestroyProjectile(hit.Projectile); this.Events.ProjectileDeflected(hit.Projectile); result.ProjectileDestroyed = true; return;
      }
      if (hit.Attacker == null) return;
      const boss = this.Posture != null && this.Posture.HasPosture(hit.Attacker);
      if (boss) {
        const pd = perfect ? cfg.PerfectPostureDmg : cfg.NormalPostureDmg;
        result.PostureBroken = this.Posture.ApplyDamage(hit.Attacker, pd);
        if (result.PostureBroken) {
          hit.Attacker.Stagger(cfg.BossBreakStagger, true);
          if (!shield) { this.Finisher.Open(player, hit.Attacker, true); result.FinisherOpened = true; }
          this.Posture.Refill(hit.Attacker);
        } else ParryResolver._PushAway(player, hit.Attacker, perfect ? cfg.PerfectEnemyPush : cfg.NormalEnemyPush);
        return;
      }
      if (perfect) {
        hit.Attacker.Stagger(cfg.PerfectStagger, true);
        ParryResolver._PushAway(player, hit.Attacker, cfg.PerfectEnemyPush);
        if (!shield) { this.Finisher.Open(player, hit.Attacker, false); result.FinisherOpened = true; }
      } else ParryResolver._PushAway(player, hit.Attacker, cfg.NormalEnemyPush);
    }
    _FailWhiff(hit, result) {
      this.Controller.BeginWhiff(hit.ImpactTime);
      result.Outcome = ParryOutcome.Whiff;
      this.Events.Sound('parry_whiff');
      this.Events.Resolved(ParryOutcome.Whiff, hit.Attacker, hit.Target, hit.ImpactTime - this.Controller.PressTime);
    }
    static _PushAway(from, target, meters) {
      let dx = target.PosX - from.PosX, dz = target.PosZ - from.PosZ, len = Math.sqrt(dx * dx + dz * dz);
      if (len < 1e-4) { dx = Math.sin(from.Yaw); dz = Math.cos(from.Yaw); len = 1; }
      target.Push(dx / len, dz / len, meters);
    }
    static _CanDeflect(type) { return type != null && DEFLECTABLE.has(type); }
    static _IsAlwaysUnparryable(hit) { if (!hit.IsProjectile) return false; const t = hit.ProjectileType; return t === 'bomb' || t === 'fireball' || t === 'laser'; }
  }

  // ================================================================== GAME BINDING (combat-core.js combatants)
  const NAME_DIFF = { veryeasy: Difficulty.Easy, easy: Difficulty.Easy, normal: Difficulty.Normal, hard: Difficulty.Hard };
  // [C] 27/11 user "parry quá khó dùng": game-only "Rất dễ" level (the default) on top of Easy. The C# numbers and tests are unchanged.
  /* [09/12 user] Rất dễ much more forgiving (starting point, not final): wider windows, longer cue, shorter whiff lock. ?oldparryeasy = previous numbers */
  const VERY_EASY = new URLSearchParams(typeof location !== 'undefined' ? location.search : '').has('oldparryeasy')
    ? { NormalWindow: 0.55, PerfectWindow: 0.22, NormalCost: 3, PerfectCost: 0, WhiffRecovery: 0.2, PressCooldown: 0.2, ShowParryCue: true, CueLeadTime: 0.45 }
    : { NormalWindow: 0.70, PerfectWindow: 0.30, NormalCost: 3, PerfectCost: 0, WhiffRecovery: 0.1, PressCooldown: 0.15, ShowParryCue: true, CueLeadTime: 0.65 };
  // [C] 27/11 upgrade v2 presets (game only, on top of ForDifficulty): anti-mash from Normal up, early press = guard below Hard,
  // Normal-window projectile deflect on the easy levels
  const GAME_PRESET = {
    veryeasy: Object.assign({}, VERY_EASY, { SpamWindow: 0, EarlyBlock: true, BlockDamageMul: 0.35, NormalDeflectProjectiles: true }),
    easy: { SpamWindow: 0, EarlyBlock: true, BlockDamageMul: 0.45, NormalDeflectProjectiles: true },
    normal: { SpamWindow: 0.5, SpamWindowMul: 0.45, EarlyBlock: true, BlockDamageMul: 0.55 },
    hard: { SpamWindow: 0.6, SpamWindowMul: 0.35, EarlyBlock: false }
  };
  const UNPARRYABLE_KINDS = new Set(['laser', 'quake', 'shockwave']);
  const PROJ_TYPES = new Set(['arrow', 'bolt', 'rock', 'orb', 'fireball', 'bomb', 'note', 'laser', 'plasma', 'scrap']);
  // boss state machines that do not use MeleeAction (bossfight.js / part3.js): state -> time left to impact
  // [09/12] chargeWind (Luffy's rush) and dashWind used to cue off the wind-up timer only, so the C mark
  // died before the hit. They now count wind-up + the dash itself, and the mark is refreshed every frame.
  const ST_CUE = {
    punch: e => e.stT, lash: e => e.stT,
    dashWind: e => (e.stT || 0) + (e.dashTime || 0.2), dash: e => e.stT,
    chargeWind: e => (e.stT || 0) + (e.chargeTime || 0.75), charge: e => e.stT,
    combo: e => (e.comboN > 0 ? e.comboT : 99)
  };
  const ST_RED = { stomp: e => e.stT, slam: e => e.stT, quake: e => 1.7 - (e.quakeT || 0) };

  // IParryCombatant over a duck-typed combat-core combatant
  class View {
    constructor(b, c) { this.b = b; this.c = c; }
    get Id() { return this.c; }
    get IsPlayer() { return !!this.c.isPlayer; }
    get IsBoss() { const c = this.c; return c.kind === 'boss' || !!(c.stats && c.stats.poise >= 80); }
    get PosX() { return this.c.pos.x; }
    get PosZ() { return this.c.pos.z; }
    get Yaw() { return this.c.facingYaw ? this.c.facingYaw() : 0; }
    get WeaponDamage() { return this.IsPlayer ? this.b.env.weaponDamage() : (this.c.atkDmg || 0); }
    get HeldWeaponId() { return this.IsPlayer ? this.b.env.weaponId() : 0; }
    get HasShield() { return this.IsPlayer ? this.b.env.hasShield() : false; }
    get IsStaggered() { return this.IsPlayer ? this.b.env.staggered() : (this.c.staggerT || 0) > 0; }
    get IsAttackingActive() { return this.IsPlayer ? this.b.env.attackingActive() : !!(this.c.action && this.c.action.phase === 'active'); }
    Stagger(seconds, heavy) { if (this.c.stagger) this.c.stagger(seconds, heavy); }
    Push(dx, dz, m) { if (this.IsPlayer && this.b.env.pushPlayer) this.b.env.pushPlayer(dx, dz, m); else if (this.c.applyKnock) this.c.applyKnock(dx, dz, m); }
    AddIFrames(s) { if (s > (this.c.invuln || 0)) this.c.invuln = s; }
  }

  // IParryWorld over combat-core (C.damage, C.enemiesOf) + the binding's own clock / hitstop / slow-mo
  class GameWorld {
    constructor(b) { this.b = b; }
    get Now() { return this.b.clock; }
    ApplyDamage(target, amount, ignoreIFrames, capFrac, knock, poise, fromX, fromZ) {
      const C = G.Combat, c = target.c, b = this.b, pl = target.IsPlayer;
      b.inside = true;
      try {
        return C.damage(c, { id: C.newId(), amount, type: 'physical', source: pl ? null : b.env.player(), from: { x: fromX, y: c.pos.y, z: fromZ }, knock, poise, capFrac, ignoreIframes: ignoreIFrames, byPlayer: !pl, unblockable: true, kind: pl ? 'parry_chip' : 'finisher', hitstop: 0 });
      } finally { b.inside = false; }
    }
    EnemiesOfNear(side, cx, cz, r) {
      const C = G.Combat, out = [];
      for (const c of C.enemiesOf(side.c.team)) if (c.pos && (c.pos.x - cx) ** 2 + (c.pos.z - cz) ** 2 <= r * r) out.push(this.b.view(c));
      return out;
    }
    Hitstop(s) { this.b.hitstopT = Math.max(this.b.hitstopT, s); }
    Slowmo(scale, s) { this.b.slowScale = scale; this.b.slowT = Math.max(this.b.slowT, s); }
    DestroyProjectile(p) { if (p && typeof p === 'object') { p.deflected = true; p.life = 0; } }
  }

  class Binding {
    // env: { player(), weaponId(), weaponDamage(), hasShield(), staggered(), attackingActive(), pushPlayer(nx,nz,m) }
    constructor(env, diff) {
      this.env = env; this.on = true; this.clock = 0; this.inside = false;
      this.hitstopT = 0; this.slowT = 0; this.slowScale = 1;
      this.holdC = false; this.autoHeld = false;   // [09/12] hold-C auto parry (see preResolve)
      this.events = new ParryEvents(); this.world = new GameWorld(this);
      this.cfg = ParryConfig.ForDifficulty(diff == null ? Difficulty.Normal : diff);
      this.R = new ParryResolver(this.cfg, this.events, this.world);
      this._views = new WeakMap(); this.lastCombat = -1e9; this.tookHit = false; this.log = [];
    }
    view(c) { let v = this._views.get(c); if (!v) { v = new View(this, c); this._views.set(c, v); } return v; }
    get playerView() { const p = this.env.player(); return p ? this.view(p) : null; }
    setDifficulty(d) { const n = typeof d === 'string' ? NAME_DIFF[d] : d; if (n == null) return; Object.assign(this.cfg, ParryConfig.ForDifficulty(n)); if (typeof d === 'string' && GAME_PRESET[d]) Object.assign(this.cfg, GAME_PRESET[d]); }
    bind() { const C = G.Combat; C.preResolve = (t, h, r) => this.preResolve(t, h, r); C.onTelegraph = a => this.meleeTelegraph(a); }
    unbind() { const C = G.Combat; C.preResolve = null; C.onTelegraph = null; }
    // ---- combat-core hook: after id de-dup and i-frames, before takeRaw / guard (same place as the C# DamageSystem.PreResolve)
    preResolve(target, hit, res) {
      if (!this.on || this.inside || !target || !target.isPlayer) return null;
      if (hit.kind === 'burn' || hit.kind === 'parry_chip') return null;   // damage over time is not an attack
      const src = hit.source && hit.source !== target ? hit.source : null, proj = hit.proj || null;
      const isProj = !!proj || (PROJ_TYPES.has(hit.kind) && hit.type !== 'explosion' && !!hit.id);
      const inc = {
        Attacker: src && src.pos ? this.view(src) : null, Target: this.view(target), Amount: hit.amount || 0,
        Heavy: !!hit.heavy || (hit.guardBreak || 0) > 0, Unparryable: !!hit.unparryable || !!hit.unblockable || hit.type === 'explosion' || UNPARRYABLE_KINDS.has(hit.kind),
        IsProjectile: isProj, ProjectileType: isProj ? (proj ? proj.type : hit.kind) : null, ImpactTime: this.clock, Projectile: proj, HitId: hit.id
      };
      this.lastCombat = this.clock;
      // [09/12 user "giữ C là auto đỡ được"] holding C turns every PARRYABLE hit into a Normal parry (a tap at the right moment still gives
      // Perfect). It is done by placing a virtual press in the middle of the Normal-only part of the window, so ParryResolver, costs,
      // chain / riposte, posture and finisher rules stay exactly the same. Red / undeflectable hits are skipped (no whiff lock for holding).
      // Hard has no Normal window -> holding does nothing there. ?nohold turns it off. (holdC is set each frame by G.Parry.control.)
      const R0 = this.R, ctl = R0.Controller;
      if (this.holdC && !ctl.HasOpenPress(this.clock) && !inc.Unparryable && !ParryResolver._IsAlwaysUnparryable(inc)
        && !(inc.IsProjectile && (!ParryResolver._CanDeflect(inc.ProjectileType) || !this.cfg.NormalDeflectProjectiles))) {
        const pw = R0._PerfectWindow(inc.Target), nw = R0._NormalWindow(inc.Target);
        if (nw > pw + 0.02) { ctl.PressTime = this.clock - (pw + nw) / 2; ctl.PressConsumed = false; ctl.Spammed = false; this.autoHeld = true; }
      }
      this.inside = true; let d;
      try { d = this.R.PreResolve(inc); } finally { this.inside = false; }
      if (d.Outcome === ParryOutcome.Blocked) {   /* [C] v2: early press = guard: reduced damage, the rest can be won back (onBlocked) */
        const before = hit.amount || 0; hit.amount = before * d.BlockMul;
        if (this.onBlocked) this.onBlocked(before - hit.amount, hit.amount, inc.Attacker);
        return null;
      }
      if (!d.SwallowHit) return null;
      hit.kind = 'parry_re'; res.parried = true; res.dmg = 0; res.parryOutcome = d.Outcome; res.parryResult = d;
      const C = G.Combat; C.events.emit('parry', res); C.events.emit('damage', res);
      return res;
    }
    // ---- MeleeAction telegraph (constructor + every windup frame; NoteTelegraph keeps one cue per swing)
    meleeTelegraph(act) {
      if (!this.on) return;
      const o = act.owner, p = this.env.player();
      if (!o || !p || o.team === 'hero' || o.isPlayer || o === p || !p.alive || !o.pos) return;
      const m = act.move; if (act.t >= m.windup) return;
      if (o.target !== p && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) > 6) return;
      this.R.NoteTelegraph(act, this.view(o), (m.windup - act.t) / (act.speed || 1), !!m.unblockable, false);
    }
    // ---- projectile heading for the player (weapons.js ProjectileSystem.update), C# AnnounceIncoming eta 0.6 s
    noteProjectile(pr) {
      if (!this.on || pr.team === 'hero') return;
      const p = this.env.player(); if (!p || !p.alive) return;
      const sp = Math.hypot(pr.vel.x, pr.vel.y, pr.vel.z); if (sp < 1e-4) return;
      const dx = p.pos.x - pr.pos.x, dy = p.pos.y + 1 - pr.pos.y, dz = p.pos.z - pr.pos.z;
      if (dx * pr.vel.x + dy * pr.vel.y + dz * pr.vel.z <= 0) return;
      const eta = Math.hypot(dx, dy, dz) / sp; if (eta > 0.6) return;
      const un = pr.type === 'bomb' || pr.type === 'laser' || pr.type === 'fireball';
      this.R.NoteTelegraph(pr, pr.owner && pr.owner.pos ? this.view(pr.owner) : null, eta, un, true);
    }
    // ---- bosses driven by state timers (st / stT), not MeleeAction
    bossTelegraphs(list) {
      const p = this.env.player(); if (!p) return;
      for (const e of list) {
        if (!e.alive || e.passive || e.team === 'hero' || !e.st) continue;
        if (e._prSt !== e.st || (e.stT || 0) > (e._prT || 0) + 0.05 || (e.st === 'combo' && e._prN !== e.comboN)) e._prKey = {};
        e._prSt = e.st; e._prT = e.stT || 0; e._prN = e.comboN;
        const fc = ST_CUE[e.st], fr = ST_RED[e.st];
        let s = null, red = !!fr;
        if (fc || fr) s = (fc || fr)(e);
        // [09/12] TV MAN (tvman.js) drives attacks through ai/move, not st timers, and every one of them was
        // unblockable — so nothing could be parried. The three physical strikes (heavy impact, core burst,
        // screen pulse) are now readable; the rest stay red "NÉ!".
        else if (e.id === 'tvman' && e.ai === 'prepare' && e.move) {
          const tv = { impact: 0, core: 1, pulse: 2 }, k = tv[e.move];
          if (k != null) { s = (e.aiT || 0) + (G.Combat.bossRhythmOn ? (e.move === 'impact' ? .18 : e.move === 'core' ? .12 : 0) : 0); red = false; e._prKey = e._prKey || {}; }
          else { s = e.aiT || 0; red = true; }
        }
        if (s == null) continue;
        if (e.target && e.target !== p && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > 12) continue;
        if (!(s >= 0)) continue;
        this.R.NoteTelegraph(e._prKey, this.view(e), s, red, false);
      }
    }
    // ---- per-frame clock + timers (dt = scaled game dt)
    tick(dt, bosses) {
      this.clock += dt;
      const R = this.R, pv = this.playerView;
      R.Controller.Tick(dt); R.Finisher.Tick(this.clock);
      if (bosses) R.Posture.Tick(dt, bosses.map(c => this.view(c)));
      R.PruneTelegraphs();
      return pv;
    }
    // real-time hitstop / slow-mo: returns the factor for this frame
    timeFactor(realDt) {
      let f = 1;
      if (this.hitstopT > 0) { this.hitstopT -= realDt; f = 0.05; }
      else if (this.slowT > 0) { this.slowT -= realDt; f = this.slowScale; }
      this.factor = f;   // HUD timers divide by it so banners / flash run on real time
      return f;
    }
  }

  G.ParryRE = { EPS, ParryMode, ParryOutcome, Difficulty, MeleePhase, ParryConfig, ParryEvents, ParryController, SharpnessTracker, PostureState, PostureTracker, FinisherController, ParryResolveResult, ParryResolver, Binding, View, GameWorld };

  // ================================================================== IN-GAME: keys, poses, sounds, HUD (browser only)
  if (typeof document === 'undefined' || typeof location === 'undefined') return;
  const Q = new URLSearchParams(location.search);
  if (Q.has('oldparry') || !G.Combat) { G.Parry = null; return; }
  const OUT = ['', 'HOÀN HẢO', 'ĐỠ', 'TRƯỢT', 'CHẶN'], OUTC = ['', '#fff27a', '#9fd3ff', '#ff8a7a', '#b9c9d9'];
  const CHAIN_GAP = 1.8, RIPOSTE_T = 0.75, RIPOSTE_MUL = 1.5, REGAIN_T = 3.0, REGAIN_RATE = 0.8;   /* [C] v2 */
  const POSE = { 1: ['parry_perfect', 0.47], 2: ['parry_normal', 0.4], 3: ['parry_whiff', 0.45] };
  const HOLD = !Q.has('nohold');   /* [09/12 user] hold C = auto parry (Normal); ?nohold = old tap-only behaviour */

  const P = G.Parry = {
    on: true, b: null, game: null, hud: null,
    // weapons.js calls this once per frame (before the shield guard): press, expiry, sharpen, ticks
    init(g) {
      if (this.b) return this.b;
      this.game = g; const W = g.weapons;
      const env = {
        player: () => W.playerC,
        weaponId: () => +(W.forced || W.held() || 0),
        weaponDamage: () => W.weapon().dmg,
        hasShield: () => W.hasShield() && !ParryController.IsMeleeWeapon(+(W.forced || W.held() || 0)),
        staggered: () => (g.player.staggerT || 0) > 0,
        attackingActive: () => !!(W.action && W.action.phase === 'active'),
        pushPlayer: (nx, nz, m) => { const pl = g.player; pl.vel.x = nx * m * 3; pl.vel.z = nz * m * 3; pl.knockT = Math.max(pl.knockT || 0, 0.2); }
      };
      const d = Q.get('parrydiff') || (g.settings && g.settings.parryDiff) || 'veryeasy';   /* [C] default Rất dễ */
      const b = this.b = new Binding(env, NAME_DIFF[d] != null ? NAME_DIFF[d] : Difficulty.Easy);
      this.diff = NAME_DIFF[d] != null ? d : 'veryeasy'; b.setDifficulty(this.diff);   /* [C] v2: every level gets its game preset */
      b.bind();
      this.poseT = 0; this.poseName = null; this.poseDur = 1; this.finT = 0; this.finTarget = null; this.chase = 0; this.sndT = 0; this.warnT = 0; this.lastHp = g.player.hp;
      this.chain = 0; this.lastParryAt = -99; this.riposteUntil = 0; this.ripSwing = false; this.regain = 0; this.regainUntil = 0;   /* [C] v2 */
      const E = b.events, au = n => { try { g.audio.play(n); } catch (e) { } }, R0 = () => b.R;
      E.on('OnSound', au);
      E.on('OnShake', a => g.cameraShake && g.cameraShake(a, 0.25));
      // [C] v2 guard regain (Lies of P): damage taken through an early-press guard can be won back by hitting back within 3 s
      b.onBlocked = (saved, taken) => { this.regain += taken; this.regainUntil = b.clock + REGAIN_T; this.pose('parry_normal', 0.35); };
      E.on('OnParryResolved', (o, atk, tgt, delta) => {
        const ms = Math.round(delta * 1000), name = ['none', 'PERFECT', 'NORMAL', 'WHIFF', 'BLOCKED'][o];
        b.log.push({ t: +b.clock.toFixed(3), outcome: name, deltaMs: ms, attacker: atk && atk.c ? atk.c.id || atk.c.name : null, spam: !!R0().Controller.Spammed });
        if (b.log.length > 40) b.log.shift();
        if (Q.has('parrylog')) console.info('[parry] ' + name + ' delta ' + ms + ' ms');   /* [Đợt 1] console.info each parry is costly with DevTools open */
        // [C] v2 deflection chain (Sekiro rhythm): parries less than 1.8 s apart count up; each step adds 25 % posture damage
        // on a boss (up to +100 %) and opens a riposte (next swing within 0.75 s hits x1.5)
        let label = OUT[o];
        if (o === ParryOutcome.Perfect || o === ParryOutcome.Normal) {
          this.chain = b.clock - this.lastParryAt < CHAIN_GAP ? this.chain + 1 : 1; this.lastParryAt = b.clock;
          this.riposteUntil = b.clock + RIPOSTE_T;
          if (this.chain >= 2) {
            label += ' ×' + this.chain;
            const Rr = R0(), base = o === ParryOutcome.Perfect ? Rr.Config.PerfectPostureDmg : Rr.Config.NormalPostureDmg, extra = base * Math.min(1, 0.25 * (this.chain - 1));
            if (atk && Rr.Posture.HasPosture(atk)) {
              const ps = Rr.Posture.Peek(atk.c);
              if (ps && ps.Current < ps.Max - 1e-3 && Rr.Posture.ApplyDamage(atk, extra)) {
                atk.Stagger(Rr.Config.BossBreakStagger, true); if (!b.playerView.HasShield) Rr.Finisher.Open(b.playerView, atk, true); Rr.Posture.Refill(atk);
              }
            }
          }
        }
        this.hud && this.hud.banner(label, OUTC[o]);
        if (POSE[o]) this.pose(POSE[o][0], POSE[o][1]);
        if (o === ParryOutcome.Perfect) { this.hud && this.hud.flash(); this.hud && this.hud.cine(1); au('slowmo_whoosh'); const pc = W.playerC; g.particles.burst(pc.pos.x, pc.pos.y + 1.3, pc.pos.z, '#ffffff', 18, { glow: true, speed: 5 }); }
        else if (o === ParryOutcome.Normal) { this.hud && this.hud.cine(0.45); const pc = W.playerC; g.particles.burst(pc.pos.x, pc.pos.y + 1.2, pc.pos.z, '#cfe8ff', 8, { glow: true, speed: 3 }); }
      });
      // [C] 27/11 user "parry rất khó nhận biết ... như kiểu slow-mo": on Rất dễ / Dễ an incoming parryable hit slows the game to 35 %
      // for ~0.45 s (real time) with a big "C!" cue and a yellow screen-edge pulse, so the moment to tap C is obvious.
      E.on('OnParryCue', (atk, s) => {
        /* [09/12] ONE cue only: the C mark over the player. The floating "C!" text was a second copy of the same
           information and is gone. The weapon glint stays (it sits on the attacker, not the player). */
        if (this.hud && atk && atk.c) this.hud.glint(atk.c, '#fff1b0');   /* [C] v2 weapon glint on the attacker (Sekiro / Ghost of Tsushima) */
        if (this.hud) { const h = this.hud; h.markAt = b.clock + Math.max(0.05, s || 0.45); if (h.markAt - b.clock > (h.markLead || 0) + 0.02) h.tinged = false; h.markLead = h.markAt - b.clock; }
        /* [C] v2: the assist slow-mo on every swing read as an FPS drop in long fights -> gentler (x0.55, 0.35 s) and at most once per
           1.5 s; the C mark, glint and "ting" still show every attack */
        /* [09/12 user] the assist slow-mo is OFF: it slowed the camera and the player too, which read as lag. The C mark, glint and "ting" stay. ?parryslow brings it back */
        if (Q.has('parryslow') && assist && !(b.hitstopT > 0) && b.clock - (this.lastAssist || -9) > 1.5) { this.lastAssist = b.clock; b.slowScale = 0.55; b.slowT = Math.max(b.slowT || 0, 0.35); if (this.hud) this.hud.edge(); }
      });
      E.on('OnUnparryableTelegraph', (atk, s) => {
        /* [09/12] the red "NÉ!" now rides the SAME mark as the parry cue, so there is one indicator, not two */
        if (this.hud) { const h = this.hud; h.dodgeAt = b.clock + Math.max(0.45, s || 0.45); }
        if (this.hud && atk && atk.c) this.hud.glint(atk.c, '#ff4a3a'); au('unparryable_warn');
      });
      E.on('OnFinisherAvailable', (t) => { this.finTarget = t; });
      E.on('OnFinisherUsed', (t, pl, hits) => { this.pose('finisher', 1.0); this.hud && this.hud.banner('KẾT LIỄU', '#ffd23a'); G.Combat.vfx.text(t.c, 'KẾT LIỄU!', '#ffd23a', true); g.cameraShake && g.cameraShake(0.2, 0.3); b.log.push({ t: +b.clock.toFixed(3), outcome: 'FINISHER', hits: hits.length }); });
      E.on('OnPostureBreak', boss => { G.Combat.vfx.text(boss.c, 'GÃY THẾ!', '#ffb030', true); au('guardBreak'); g.particles.burst(boss.c.pos.x, boss.c.pos.y + 1.6, boss.c.pos.z, '#ffd23a', 20, { glow: true, speed: 5 }); b.log.push({ t: +b.clock.toFixed(3), outcome: 'POSTURE_BREAK' }); });
      E.on('OnProjectileDeflected', pr => { if (pr && pr.pos) g.particles.burst(pr.pos.x, pr.pos.y, pr.pos.z, '#ffffff', 10, { glow: true, speed: 4 }); });
      E.on('OnBlunt', () => { g.ui.hint('Vũ khí đã CÙN — không parry được, sát thương ×0,6. Giữ G để mài.', 3); au('blunt'); });
      E.on('OnSharpenStart', () => { g.ui.hint('Đang mài vũ khí… (giữ G, đứng yên)', 1.5); });
      E.on('OnSharpenEnd', (w, done) => { if (done) { g.ui.hint('Mài xong — vũ khí sắc 100.', 2); au('sharpen_done'); } });
      // player hit → sharpening stops (TickSharpen tookHit) and the combat clock for SharpenSafeTime restarts
      G.Combat.events.on('damage', r => {
        if (!r || !r.target) return;
        if (r.target.isPlayer && r.dmg > 0) { b.tookHit = true; b.lastCombat = b.clock; this.chain = 0; }   /* [C] v2: a hit breaks the chain */
        else if (r.hit && r.hit.byPlayer) b.lastCombat = b.clock;
      });
      this.hud = new Hud(this);
      try { this.hud.makeGlint(g); } catch (e) { }   /* [Đợt 1] build the glint sprite now (the light pool warm-up compiles it), not on the first parry mid-fight */
      return b;
    },
    pose(name, dur) { this.poseName = name; this.poseDur = dur; this.poseT = dur; },
    bosses() { const out = []; for (const m of G.Combat.managers) if (m.active) for (const e of m.entities) if (e.alive && e.team === 'enemy' && !e.passive && (e.kind === 'boss' || (e.stats && e.stats.poise >= 80))) out.push(e); return out; },
    enemies() { const out = []; for (const m of G.Combat.managers) if (m.active) for (const e of m.entities) if (e.alive && e.team === 'enemy') out.push(e); return out; },
    weaponId() { const W = this.game.weapons; return +(W.forced || W.held() || 0); },
    // while a parry press is open the shield guard waits (tap C = parry, keep holding = guard once it resolves)
    holdsGuard() { const b = this.b; if (!b) return false; const c = b.R.Controller; return !c.PressConsumed && c.PressTime !== -Infinity; },
    // called once per player swing (weapons.js startMelee): a swing started inside the riposte window hits x1.5
    meleeMul() {
      const b = this.b; if (!b) return 1;
      this.ripSwing = b.clock < this.riposteUntil; if (this.ripSwing) this.riposteUntil = 0;
      return b.R.MeleeDamageMul(b.playerView) * (this.ripSwing ? RIPOSTE_MUL : 1);
    },
    onMeleeHit(r) {
      const b = this.b; if (!b || !r || r.evaded || r.dmg <= 0) return; b.lastCombat = b.clock; const pv = b.playerView; if (!pv.HasShield) b.R.Sharpness.OnMeleeHit(pv.HeldWeaponId, pv);
      const g = this.game, pc = b.env.player();
      if (this.ripSwing) { this.ripSwing = false; if (r.target) G.Combat.vfx.text(r.target, 'PHẢN ĐÒN!', '#ffd23a', true); try { g.audio.play('parry'); } catch (e) { } }
      if (this.regain > 0 && b.clock < this.regainUntil && g.player) {   /* [C] v2 guard regain */
        const heal = Math.min(this.regain, r.dmg * REGAIN_RATE + 0.5); this.regain -= heal;
        g.player.hp = Math.min(g.player.maxHp, g.player.hp + heal);
        if (pc) G.Combat.vfx.text(pc, '+' + Math.max(1, Math.round(heal)), '#7dff8a');
      }
    },
    // ---- per frame, from WeaponSystem.control (dt = game dt after the global time factor)
    control(W, dt, I, camDir, free, stag) {
      const g = W.game, b = this.init(g), R = b.R, ctl = R.Controller, pl = g.player;
      const pv = b.tick(dt, this.bosses());
      b.bossTelegraphs(this.enemies());
      const a = W.action;
      ctl.Phase = !a || a.done ? MeleePhase.None : a.phase === 'windup' ? MeleePhase.Windup : a.phase === 'active' ? MeleePhase.Active : MeleePhase.Recovery;
      // sharpen: hold G, standing still, SharpenSafeTime without combat (story modes that own G — Talos — skip it)
      const sh = R.Sharpness, still = pl.onGround && (pl.speedNow || 0) < 0.4 && !stag;
      const gHeld = free && !W.skillHook && I.down('KeyG');
      if (gHeld && !sh.Sharpening && !ctl.IsWhiffLocked) {
        const id = pv.HeldWeaponId, since = b.clock - b.lastCombat;
        if (!ParryController.IsMeleeWeapon(id)) { if (I.hit('KeyG')) g.ui.hint('Cầm vũ khí cận chiến để mài.', 1.4); }
        else if (sh.Get(id) + 1e-4 >= 100) { if (I.hit('KeyG')) g.ui.hint('Vũ khí đã sắc 100.', 1.2); }
        else if (!sh.TryBeginSharpen(id, since, still, pv) && (this.warnT -= dt) <= 0) { this.warnT = 1; g.ui.hint(still ? 'Chưa mài được: cần ' + R.Config.SharpenSafeTime + ' s không giao chiến (còn ' + Math.max(0, R.Config.SharpenSafeTime - since).toFixed(1) + ' s).' : 'Đứng yên để mài.', 1.1); }
      }
      if (sh.Sharpening) {
        if (!gHeld) sh.InterruptSharpen(pv);
        else sh.TickSharpen(dt, still, b.tookHit, pv);
        if (sh.Sharpening) { if (pl.char) pl.char.setPose('sharpen', 0.5 + 0.15 * Math.sin(b.clock * 1.6)); if ((this.sndT -= dt) <= 0) { this.sndT = 0.55; try { g.audio.play('sharpen_loop'); } catch (e) { } } }
      }
      ctl.IsSharpening = sh.Sharpening; b.tookHit = false;
      // tap C: parry press (rejected while locked / cooling down / blunt / sharpening)
      if (free && !stag && I.hit('KeyC')) {
        if (ctl.Press(b.clock, pv, sh)) {
          b.lastCombat = b.clock;
          if (ctl.CancelledWindup && W.action) { W.action.cancel(); W.action = null; }
          this.pose('parry', 0.25);
        } else if (pv.HeldWeaponId && sh.IsBlunt(pv.HeldWeaponId) && !pv.HasShield) { g.ui.hint('Vũ khí cùn — không parry được. Giữ G để mài.', 1.6); try { g.audio.play('blunt'); } catch (e) { } }
      }
      // [09/12] hold C = auto parry: flag read by Binding.preResolve when a hit lands this frame
      const holding = HOLD && free && !stag && I.down('KeyC') && ctl.CanParry(pv, sh);
      b.holdC = holding; this.holding = holding;
      // press expiry: still holding C with a shield (or with hold-to-parry on) → the press simply becomes the guard / hold (no whiff)
      if (!ctl.PressConsumed && ctl.PressTime !== -Infinity) {
        const w = Math.max(R._NormalWindow(pv), R._PerfectWindow(pv));
        if (b.clock - ctl.PressTime > w + 1e-4 && I.down('KeyC') && (W.hasShield() || HOLD)) ctl.ConsumePress();
        else R.ExpirePress(b.clock, pv);
      }
      if (holding) pl.moveMul = Math.min(pl.moveMul == null ? 1 : pl.moveMul, 0.6);   // guard stance walk
      if (ctl.IsWhiffLocked) pl.moveMul = Math.min(pl.moveMul == null ? 1 : pl.moveMul, ctl.MoveScale);
      if (this.regain > 0 && b.clock >= this.regainUntil) this.regain = 0;   /* [C] v2 regain window over */
      // finisher approach + pose
      if (this.chase > 0) {
        this.chase -= dt;
        const o = R.Finisher.Offer;
        if (!o) this.chase = 0;
        else if (R.Finisher.TryUse(pv)) { this.chase = 0; this.finT = 1.0; }
        else { const t = o.Target.c, dx = t.pos.x - pl.pos.x, dz = t.pos.z - pl.pos.z, d = Math.hypot(dx, dz) || 1; pl.vel.x = dx / d * 9; pl.vel.z = dz / d * 9; pl.knockT = 0.06; pl.bodyYaw = Math.atan2(dx, dz); }
      }
      if (this.finT > 0) { this.finT -= dt; pl.moveMul = 0.2; }
      if (this.poseT > 0) { this.poseT -= dt; if (pl.char) pl.char.setPose(this.poseName, 1 - Math.max(0, this.poseT) / this.poseDur); }
      this.hud.update(dt / (b.factor || 1));
    },
    // LMB: finisher while the offer is open; whiff lock / finisher animation eat attack clicks. Returns true when used.
    attackInput(W, I) {
      const b = this.b; if (!b) return false;
      const R = b.R, ctl = R.Controller, pv = b.playerView;
      if (this.finT > 0 || this.chase > 0) { I.clicked[0] = false; I.clicked[2] = false; W.buf = 0; W.heavyBuf = 0; return true; }
      if (I.clicked[0] && R.Finisher.HasOffer && !ctl.IsWhiffLocked) {
        I.clicked[0] = false; W.buf = 0;
        if (W.action) { W.action.cancel(); W.action = null; }
        if (R.Finisher.TryUse(pv)) this.finT = 1.0;
        else if (R.Finisher.HasOffer) {
          const t = R.Finisher.Offer.Target.c, d = Math.hypot(t.pos.x - pv.PosX, t.pos.z - pv.PosZ);
          if (d < 7) this.chase = 0.4; else this.game.ui.hint('Quá xa để kết liễu.', 1);
        }
        return true;
      }
      if (!ctl.CanAttack && ctl.IsWhiffLocked) { I.clicked[0] = false; I.clicked[2] = false; W.buf = 0; W.heavyBuf = 0; return true; }
      return false;
    },
    setDifficulty(d) { if (!NAME_DIFF.hasOwnProperty(d)) return; this.diff = d; if (this.b) this.b.setDifficulty(d); const g = this.game || G.game; if (g && g.settings) { g.settings.parryDiff = d; try { g.saves.saveSettings(g.settings); } catch (e) { } } },
    timeFactor(realDt) { return this.b ? this.b.timeFactor(realDt) : 1; }
  };

  // ------------------------------------------------------------------ HUD (own DOM layer; posture bar inside #bossPanel)
  const el = (tag, css, parent) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (parent) parent.appendChild(e); return e; };
  class Hud {
    constructor(p) {
      this.p = p; const hud = document.getElementById('hud') || document.body;
      this.root = el('div', 'position:absolute;inset:0;pointer-events:none;z-index:6', hud); this.root.id = 'parryHud';
      this.ban = el('div', 'position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);font-weight:900;font-size:34px;line-height:1;letter-spacing:.08em;text-shadow:3px 3px 0 #000,-1px -1px 0 #000;opacity:0;white-space:nowrap', this.root);
      this.flashEl = el('div', 'position:absolute;inset:0;background:#fff;opacity:0', this.root);
      this.fin = el('div', 'position:absolute;left:50%;top:56%;transform:translateX(-50%);background:rgba(0,0,0,.7);border:2px solid #ffd23a;color:#ffd23a;padding:5px 14px;font-weight:800;font-size:15px;display:none;white-space:nowrap', this.root);
      this.fin.textContent = 'KẾT LIỄU — bấm chuột trái';
      this.cues = [];
      for (let i = 0; i < 4; i++) { const c = el('div', 'position:absolute;left:0;top:0;font-weight:900;font-size:26px;text-shadow:2px 2px 0 #000,-1px -1px 0 #000;display:none;white-space:nowrap', this.root); this.cues.push({ div: c, t: 0, who: null }); }
      // posture bar under the boss HP bar (#bossPanel is drawn by ui.js renderCombat; this is an extra sibling)
      const bp = document.getElementById('bossPanel');
      this.post = el('div', 'position:relative;height:7px;margin:3px auto 0;width:70%;background:#1d1d22;border:2px solid #000;display:none', bp || this.root);
      this.postFill = el('i', 'position:absolute;left:0;top:0;bottom:0;background:linear-gradient(#ffe36a,#d08a10);width:100%', this.post);
      this.postLbl = el('span', 'position:absolute;right:-46px;top:-5px;font-size:10px;color:#ffe36a;text-shadow:1px 1px 0 #000', this.post); this.postLbl.textContent = 'THẾ';
      // sharpness bar next to the stamina bar
      const st = document.getElementById('stats');
      this.sharp = el('div', 'width:60px;height:8px;background:rgba(0,0,0,.6);border:2px solid #000;position:relative;display:none', st || this.root);
      this.sharp.title = 'Độ sắc vũ khí (G: mài)';
      this.sharpFill = el('i', 'display:block;height:100%;width:100%;background:#8fe9ff', this.sharp);
      this.banT = 0; this.flashT = 0; this._v = new THREE.Vector3();
      this.settings();
    }
    banner(text, color) { if (!text) return; this.ban.textContent = text; this.ban.style.color = color; this.banT = 0.6; }
    flash() { this.flashT = 0.18; }
    // [C] 27/11 user "làm cảnh parry trông điện ảnh hơn": a parry gets a short cinematic beat. Letterbox bars slide in, the camera
    // punches in (FOV), the picture goes high-contrast and cold, and a light streak crosses the screen. k = 1 perfect, 0.45 normal.
    // Runs on real time (the game itself is in hitstop / slow-mo meanwhile).
    cine(k) {
      if (!this.cineEl) {
        const mk = st => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;right:0;pointer-events:none;z-index:58;' + st; document.body.appendChild(d); return d; };
        this.cineEl = { top: mk('top:0;height:0;background:#000'), bot: mk('bottom:0;height:0;background:#000'),
          streak: mk('top:0;bottom:0;opacity:0;background:linear-gradient(105deg,rgba(255,255,255,0) 38%,rgba(255,255,255,.85) 49%,rgba(190,230,255,.55) 51%,rgba(255,255,255,0) 62%);mix-blend-mode:screen') };
      }
      this.cineK = k; this.cineT = 0; this.cineDur = 0.55 + 0.35 * k; const cam = this.p.game.camera; if (this.cineFov == null) this.cineFov = cam.fov;
      this.cineCanvas = this.p.game.renderer && this.p.game.renderer.domElement; if (this.cineCanvas && this.cineFilter == null) this.cineFilter = this.cineCanvas.style.filter || '';
    }
    cineTick(dt) {
      if (this.cineT == null || this.cineDur == null) return;
      const C = this.cineEl, cam = this.p.game.camera, k = this.cineK; this.cineT += dt; const t = this.cineT / this.cineDur;
      if (t >= 1) { C.top.style.height = C.bot.style.height = '0'; C.streak.style.opacity = 0; if (C.tint) C.tint.style.opacity = 0; if (this.cineFov != null) { cam.fov = this.cineFov; cam.updateProjectionMatrix(); } if (this.cineCanvas) this.cineCanvas.style.filter = this.cineFilter; this.cineT = null; this.cineFov = null; this.cineFilter = null; return; }
      const inOut = t < 0.18 ? t / 0.18 : t > 0.7 ? (1 - t) / 0.3 : 1;
      const bar = (9 * k * inOut).toFixed(2) + 'vh'; C.top.style.height = C.bot.style.height = bar;
      C.streak.style.opacity = (t < 0.35 ? (1 - t / 0.35) * 0.9 * k : 0).toFixed(3); C.streak.style.transform = 'translateX(' + ((t * 2.6 - 0.8) * 100).toFixed(1) + '%)';
      const punch = t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.6);
      cam.fov = this.cineFov * (1 - 0.16 * k * punch); cam.updateProjectionMatrix();
      /* [C] v2 user "DROP FPS rất nặng khi đánh nhau": a CSS filter on the full-screen WebGL canvas made the browser re-composite
         every frame through an extra pass. The cold high-contrast look is now a cheap tinted overlay (opacity only). */
      if (!C.tint) { C.tint = document.createElement('div'); C.tint.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:57;background:radial-gradient(ellipse at center,rgba(170,200,255,0) 45%,rgba(10,20,40,.55) 100%);opacity:0;will-change:opacity'; document.body.appendChild(C.tint); }
      C.tint.style.opacity = (0.85 * k * inOut).toFixed(3);
    }
    // [C] v2: weapon glint (a star flare on the attacker, yellow = parry, red = dodge) and an audio "ting" at the perfect moment
    // (Expedition 33: a sound cue makes timing readable). The flare is one shared additive sprite; the ting is synthesized.
    makeGlint(g) {
      if (this.gl || !g || !g.scene) return;
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
      const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128); x.fillStyle = 'rgba(255,255,255,.9)'; x.fillRect(0, 61, 128, 6); x.fillRect(61, 0, 6, 128);
      const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
      this.gl = new THREE.Sprite(mat); this.gl.renderOrder = 999; this.gl.visible = false; g.scene.add(this.gl);
      if (g.renderer && g.renderer.compileAsync && g.camera) { this.gl.visible = true; try { g.renderer.compileAsync(this.gl, g.camera, g.scene).catch(() => { }); } finally { this.gl.visible = false; } }
    }
    glint(who, color) {
      const g = this.p.game; if (!g || !g.scene || !who || !who.pos) return;
      if (!this.gl) this.makeGlint(g);
      if (this.gl.parent !== g.scene) g.scene.add(this.gl);
      this.gl.material.color.set(color); this.glWho = who; this.glT = 0.32; this.gl.visible = true;
    }
    ting() {
      try {
        const A = this.p.game.audio, ctx = A && A.ctx; if (!ctx) return;
        const t = ctx.currentTime, out = A.master || ctx.destination, gn = ctx.createGain();
        gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(0.22, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); gn.connect(out);
        for (const [f, k] of [[1760, 1], [2637, 0.45]]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; og.gain.value = k; o.connect(og); og.connect(gn); o.start(t); o.stop(t + 0.34); }
      } catch (e) { }
    }
    glintTick(dt) {
      if (!this.gl || !this.gl.visible) return;
      this.glT -= dt; const w = this.glWho;
      if (this.glT <= 0 || !w || !w.pos) { this.gl.visible = false; return; }
      const k = this.glT / 0.32, s = (w.height || 1.8) * (0.35 + 0.5 * Math.sin(Math.PI * k));
      this.gl.position.set(w.pos.x, w.pos.y + (w.height || 1.8) * 0.75, w.pos.z); this.gl.scale.set(s, s, 1); this.gl.material.opacity = Math.min(1, k * 1.6);
    }
    edge() {   /* [C] yellow screen-edge pulse for the parry assist */
      let d = this.edgeDiv; if (!d) { d = this.edgeDiv = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:60;background:radial-gradient(ellipse at center,rgba(255,210,58,0) 58%,rgba(255,210,58,.6) 100%);opacity:0;will-change:opacity;transition:opacity .35s ease-out'; document.body.appendChild(d); }   /* [C] v2: gradient instead of a 90 px blurred box-shadow (cheaper to paint) */
      d.style.transition = 'none'; d.style.opacity = '1'; void d.offsetWidth; d.style.transition = 'opacity .45s ease-out'; d.style.opacity = '0';
    }
    cue(who, text, color, life) {
      let c = this.cues.find(x => x.t <= 0) || this.cues[0];
      c.who = who; c.t = life; c.div.textContent = text; c.div.style.color = color; c.div.style.display = '';
    }
    settings() {
      const panel = document.querySelector('#settingsMenu .menu-panel'); if (!panel || document.getElementById('setParryDiff')) return;
      const lab = document.createElement('label'); lab.className = 'set';
      lab.innerHTML = 'Parry (độ khó) <select id="setParryDiff"><option value="veryeasy">Rất dễ</option><option value="easy">Dễ</option><option value="normal">Thường</option><option value="hard">Khó</option></select>';
      const mute = document.getElementById('setMute'); panel.insertBefore(lab, mute && mute.parentNode && mute.parentNode.parentNode === panel ? mute.parentNode : panel.querySelector('button'));
      const sel = lab.querySelector('select'); sel.value = this.p.diff || 'veryeasy';
      sel.onchange = e => { this.p.setDifficulty(e.target.value); this.p.game.ui.toast && this.p.game.ui.toast('Parry: ' + e.target.options[e.target.selectedIndex].text); };
      const tb = panel.querySelector('table.keys');
      if (tb) { const tr = document.createElement('tr'); tr.innerHTML = '<td>C (giữ / chạm) · G (giữ)</td><td>GIỮ C = tự đỡ mọi đòn đỡ được (ĐỠ). CHẠM C đúng lúc = HOÀN HẢO (đúng lúc đòn chạm — chữ C đỏ + tiếng "ting"; đòn đỏ "NÉ!" không parry được) · Mài vũ khí. Bấm sớm = chặn (bớt sát thương, đánh trả trong 3 s để hồi máu). Parry liên tiếp = chuỗi ×2 ×3 (gãy thế nhanh hơn). Đánh ngay sau parry = PHẢN ĐÒN ×1,5. Sau parry hoàn hảo: chuột trái = kết liễu. Bấm dồn (độ khó Thường/Khó) làm cửa sổ hẹp lại</td>'; tb.appendChild(tr); }
    }
    update(dt) {
      const p = this.p, b = p.b, R = b.R, g = p.game, cam = g.camera;
      if (this.banT > 0) { this.banT -= dt; this.ban.style.opacity = Math.min(1, this.banT / 0.15); this.ban.style.transform = 'translate(-50%,-50%) scale(' + (1 + Math.max(0, this.banT - 0.45) * 2) + ')'; } else this.ban.style.opacity = 0;
      if (this.flashT > 0) { this.flashT -= dt; this.flashEl.style.opacity = Math.max(0, this.flashT / 0.18) * 0.55; } else this.flashEl.style.opacity = 0;
      this.fin.style.display = R.Finisher.HasOffer && R.Finisher.Offer.ExpireTime > b.clock ? '' : 'none';
      this.cineTick(dt); this.glintTick(dt);
      if (!this.reg) { this.reg = el('div', 'position:absolute;left:50%;bottom:118px;transform:translateX(-50%);color:#7dff8a;font-weight:800;font-size:13px;text-shadow:1px 1px 0 #000,-1px -1px 0 #000;display:none;white-space:nowrap', this.root); }
      const rg = p.regain > 0 && b.clock < p.regainUntil;   /* [C] v2 guard regain hint */
      this.reg.style.display = rg ? '' : 'none'; if (rg) this.reg.textContent = 'Đánh trả để hồi ' + Math.ceil(p.regain) + ' máu (' + Math.max(0, p.regainUntil - b.clock).toFixed(1) + ' s)';
      const W = innerWidth, H = innerHeight, v = this._v;
      // [C] 27/11 user: "hiện chữ C trên đầu nhân vật, nháy vàng khi kẻ địch chuẩn bị đánh, màu đỏ là ấn parry chuẩn"
      if (!this.mark) { this.mark = document.createElement('div'); this.mark.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:61;font:900 24px/1 system-ui,Segoe UI,sans-serif;padding:2px 8px;border-radius:7px;border:2px solid;text-shadow:0 0 8px #000;display:none'; this.mark.textContent = 'C'; document.body.appendChild(this.mark); }
      const pc = p.game && p.game.weapons && G.Combat ? (b.env && b.env.player ? b.env.player() : null) : null;
      const dodge = this.dodgeAt != null && this.dodgeAt - b.clock > -0.12;
      const rem = this.markAt != null ? this.markAt - b.clock : -1;
      if ((rem > -0.12 || dodge) && pc && pc.pos) {
        const pw = (R.Config && R.Config.PerfectWindow) || 0.12;
        const red = dodge || rem <= Math.max(0.06, pw);
        if (red && !dodge && !this.tinged) { this.tinged = true; this.ting(); }   /* [C] v2 audio cue at the perfect moment */
        v.set(pc.pos.x, pc.pos.y + (pc.height || 1.8) + 0.75, pc.pos.z).project(cam);
        if (v.z <= 1) {
          const sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H, on = red || Math.floor(b.clock * 14) % 2 === 0;
          const m = this.mark; m.style.display = ''; m.style.opacity = on ? 1 : 0.25; m.textContent = dodge ? 'NÉ' : 'C';
          m.style.color = red ? '#fff' : '#1a1400'; m.style.background = red ? 'rgba(230,30,30,.92)' : 'rgba(255,210,40,.92)'; m.style.borderColor = red ? '#ffb0b0' : '#fff2a0';
          m.style.transform = 'translate(' + sx + 'px,' + sy + 'px) translate(-50%,-50%) scale(' + (red ? 1.12 : 1) + ')';
        } else this.mark.style.display = 'none';
      } else { this.mark.style.display = 'none'; if (rem <= -0.12) this.markAt = null; if (!dodge) this.dodgeAt = null; }
      for (const c of this.cues) {
        if (c.t <= 0) { c.div.style.display = 'none'; continue; }
        c.t -= dt; const t = c.who;
        if (!t || !t.pos) { c.t = 0; continue; }
        v.set(t.pos.x, t.pos.y + (t.height || 1.8) + 0.55, t.pos.z).project(cam);
        if (v.z > 1) { c.div.style.display = 'none'; continue; }
        const sx = Math.min(W - 30, Math.max(30, (v.x * 0.5 + 0.5) * W)), sy = Math.min(H - 160, Math.max(70, (-v.y * 0.5 + 0.5) * H)); /* tall bosses: keep the mark on screen */
        c.div.style.display = ''; c.div.style.transform = 'translate(' + sx + 'px,' + sy + 'px) translate(-50%,-50%) scale(' + (1 + Math.sin(b.clock * 30) * 0.08) + ')';
      }
      // posture of the boss shown in the boss panel (same pick as ui.js renderCombat)
      let boss = null;
      for (const m of G.Combat.managers) { if (!m.active) continue; boss = m.boss && m.boss.alive && !m.boss.yielded ? m.boss : m.entities.find(e => e.kind === 'boss' && e.alive && !e.yielded && !e.passive); if (boss) break; }
      const ps = boss ? R.Posture.Peek(boss) : null, showP = !!boss && b.view(boss).IsBoss;
      this.post.style.display = showP ? '' : 'none';
      if (showP) { const k = ps ? ps.Current / ps.Max : 1; this.postFill.style.width = (k * 100).toFixed(1) + '%'; this.postFill.style.background = k < 0.35 ? 'linear-gradient(#ff8a5a,#c0301a)' : 'linear-gradient(#ffe36a,#d08a10)'; }
      const id = p.weaponId(), melee = ParryController.IsMeleeWeapon(id);
      this.sharp.style.display = melee ? '' : 'none';
      if (melee) { const s = R.Sharpness.Get(id); this.sharpFill.style.width = s.toFixed(1) + '%'; this.sharpFill.style.background = s <= 1e-4 ? '#ff4a3a' : s + 1e-4 >= R.Config.KeenThreshold ? '#8fe9ff' : '#d8d8d8'; this.sharp.title = 'Độ sắc ' + Math.round(s) + (R.Sharpness.Sharpening ? ' (đang mài)' : '') + ' — G: mài'; }
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
