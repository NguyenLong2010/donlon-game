// player.js — Input, PlayerController (physics) and camera rig
'use strict';
(function () {
  // ------------------------------------------------------------------ Input
  class Input {
    constructor(canvas) {
      this.canvas = canvas; this.keys = new Set(); this.pressed = new Set(); this.mouse = [false, false, false]; this.clicked = [false, false, false];
      this.dx = 0; this.dy = 0; this.wheel = 0; this.locked = false; this.gameplay = false;
      window.addEventListener('keydown', e => {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        const k = e.code;
        if (!this.keys.has(k)) this.pressed.add(k);
        this.keys.add(k);
        if (this.gameplay && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'F5'].includes(k)) e.preventDefault();
      });
      window.addEventListener('keyup', e => this.keys.delete(e.code));
      window.addEventListener('blur', () => { this.keys.clear(); this.mouse = [false, false, false]; });
      this.dragMoved = 0; this.lastMX = null; this.lastMY = null;
      canvas.addEventListener('mousedown', e => { this.mouse[e.button] = true; this.clicked[e.button] = true; this.dragMoved = 0; this.lastMX = e.clientX; this.lastMY = e.clientY; });
      window.addEventListener('mouseup', e => { this.mouse[e.button] = false; if (!this.mouse.some(Boolean)) { this.lastMX = null; } });
      canvas.addEventListener('contextmenu', e => e.preventDefault());
      document.addEventListener('mousemove', e => {
        if (this.locked) { this.dx += e.movementX; this.dy += e.movementY; return; }
        // without pointer lock the camera still follows every mouse movement (no click needed)
        if (!this.gameplay) return;
        let mx = e.movementX, my = e.movementY;
        if (mx == null || (mx === 0 && my === 0 && this.lastMX != null)) { mx = e.clientX - (this.lastMX == null ? e.clientX : this.lastMX); my = e.clientY - (this.lastMY == null ? e.clientY : this.lastMY); }
        this.lastMX = e.clientX; this.lastMY = e.clientY;
        if (Math.abs(mx) > 200 || Math.abs(my) > 200) return; // ignore jumps when the cursor re-enters
        this.dx += mx * 1.4; this.dy += my * 1.4;
      });
      canvas.addEventListener('wheel', e => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
      document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; if (this.onLockChange) this.onLockChange(this.locked); });
    }
    lock() { if (!this.locked && this.canvas.requestPointerLock) { try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } } }
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
    down(code) { return this.keys.has(code); }
    hit(code) { return this.pressed.has(code); }
    consume(code) { this.pressed.delete(code); }
    endFrame() { this.pressed.clear(); this.clicked = [false, false, false]; this.dx = 0; this.dy = 0; this.wheel = 0; }
    reset() { this.keys.clear(); this.pressed.clear(); this.mouse = [false, false, false]; this.clicked = [false, false, false]; }
  }
  G.Input = Input;

  // ------------------------------------------------------------------ Player
  const HW = 0.3, PH = 1.8, EYE = 1.62;
  /* [09/12 user] sprint a bit faster and free (no stamina): RUN 6.6 -> 7.6. ?oldsprint brings the old speed + stamina drain back */
  const OLD_SPRINT = new URLSearchParams(location.search).has('oldsprint');
  const OLD_MOVE = new URLSearchParams(location.search).has('oldmove');
  const GRAV = 26, JUMP = 8.6, WALK = 4.3, RUN = OLD_SPRINT ? 6.6 : 7.6, BOUNCE = 17;

  class PlayerController {
    constructor(game) {
      this.game = game; // world is read live (game.world changes when travelling between worlds)
      this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
      this.onGround = false; this.coyote = 0; this.jumpBuf = 0;
      this.yaw = 0; this.pitch = -0.2; // camera
      this.bodyYaw = 0;
      this.hp = 20; this.maxHp = 20; this.stamina = 100;
      this.invuln = 0; this.dodgeT = 0; this.dodgeCd = 0;
      this.char = null; this.charKey = null;
      this.acc = 0; this.frozen = false; this.lastSafe = new THREE.Vector3();
      this.inWater = false; this.speedNow = 0; this.faceCamT = 0;
      this.firstPerson = false; this.camDist = 4.6;
    }
    get world() { return this.game.world; }
    setCharacter(key) {
      if (this.charKey === key && this.char) return;
      if (this.char) this.char.dispose();
      this.char = new G.Character(key, { tagColor: '#ffe680' });
      this.charKey = key;
      this.game.scene.add(this.char.root);
      this.char.root.position.copy(this.pos);
      this.char.face(this.bodyYaw, true);
      if (this.game.updatePlayerGear) this.game.updatePlayerGear();
    }
    teleport(p, yaw) {
      this.pos.set(p.x, p.y, p.z); this.vel.set(0, 0, 0);
      if (yaw != null) { this.yaw = yaw + Math.PI; this.bodyYaw = yaw; if (this.char) this.char.face(yaw, true); }
      this.lastSafe.copy(this.pos);
    }
    collides(x, y, z) { return !G.bodyFree(this.world, x, y, z, HW, PH); }
    // intersects a voxel cell? (used to forbid placing blocks inside the player)
    overlapsCell(x, y, z) {
      return this.pos.x + HW > x && this.pos.x - HW < x + 1 && this.pos.y + PH > y && this.pos.y < y + 1 && this.pos.z + HW > z && this.pos.z - HW < z + 1;
    }
    update(dt, input, allowMove) {
      const I = input;
      // camera look
      const sens = 0.0024 * (this.game.settings.sens || 1);
      if (allowMove || I.locked) {
        this.yaw -= I.dx * sens; this.pitch -= I.dy * sens;
      }
      if (allowMove) { // arrow keys rotate too
        if (I.down('ArrowLeft')) this.yaw += 2.4 * dt; if (I.down('ArrowRight')) this.yaw -= 2.4 * dt;
        if (I.down('ArrowUp')) this.pitch += 1.6 * dt; if (I.down('ArrowDown')) this.pitch -= 1.6 * dt;
      }
      this.pitch = G.clamp(this.pitch, -1.45, 1.35);
      // third-person only (firstPerson stays false; only the dev test bot may flip it for precise aiming)
      if (I.wheel && I.down('AltLeft')) this.camDist = G.clamp(this.camDist + I.wheel * 0.4, 2.5, 8);
      // movement intent
      let fx = 0, fz = 0;
      if (allowMove && !this.frozen) {
        if (I.down('KeyW')) fz += 1; if (I.down('KeyS')) fz -= 1; if (I.down('KeyD')) fx += 1; if (I.down('KeyA')) fx -= 1;
      }
      // forward = horizontal direction the camera looks
      const fwdX = Math.sin(this.yaw + Math.PI), fwdZ = Math.cos(this.yaw + Math.PI);
      const rightX = Math.sin(this.yaw + Math.PI / 2), rightZ = Math.cos(this.yaw + Math.PI / 2);
      let mx = fwdX * fz + rightX * fx, mz = fwdZ * fz + rightZ * fx;
      const ml = Math.hypot(mx, mz); if (ml > 0) { mx /= ml; mz /= ml; }
      // combat state: stagger locks input, attacks / guard slow you down (moveMul set by WeaponSystem)
      this.staggerT = Math.max(0, (this.staggerT || 0) - dt); this.knockT = Math.max(0, (this.knockT || 0) - dt);
      const staggered = this.staggerT > 0;
      const sprint = allowMove && !staggered && I.down('ShiftLeft') && ml > 0 && (!OLD_SPRINT || this.stamina > 2) && (this.moveMul == null || this.moveMul >= 1);
      this.sprinting = sprint;
      const lock = !OLD_MOVE && this.game.weapons && this.game.weapons.lockTarget;
      const locked = lock && lock.alive && !lock.passive && lock.pos.distanceTo(this.pos) <= 22 ? lock : null;
      const stance = !OLD_MOVE && (!!locked || !!(((this.game.combat && this.game.combat.active) || (this.game.inFight && this.game.inFight())) && G.Combat && G.Combat.allTargets().some(e => e.alive && !e.passive && e.team === 'enemy' && e.pos.distanceTo(this.pos) < 8)));
      if (this.char) this.char.combatStance = stance;   // [D 09/12 overall check] boss fight / practice / Part 3-4 managers count too (game.inFight), not only the Part-1 CombatSystem
      this.turnPause = Math.max(0, (this.turnPause || 0) - dt);
      if (!OLD_MOVE && ml > 0 && this.onGround && !this.inWater && !this.knockT && !this.dodgeT) {
        const intent = Math.atan2(mx, mz);
        if (this.lastIntent != null && Math.abs(G.angleDiff(this.lastIntent, intent)) > Math.PI * .75) this.turnPause = .12;
        this.lastIntent = intent;
      } else if (!ml) this.lastIntent = null;
      const weighted = !OLD_MOVE && this.onGround && !this.inWater && !this.knockT && !this.dodgeT;
      const target = (staggered ? 0 : (ml > 0 ? (sprint ? RUN : WALK) : 0) * (this.moveMul == null ? 1 : this.moveMul)) * (weighted && locked ? .7 : 1) * (weighted && this.turnPause > 0 ? .45 : 1);
      this.staminaDelay = Math.max(0, (this.staminaDelay || 0) - dt);
      if (sprint && OLD_SPRINT) { this.stamina = Math.max(0, this.stamina - 10 * dt); this.staminaDelay = Math.max(this.staminaDelay, 0.3); }
      else if (this.staminaDelay <= 0) this.stamina = Math.min(100, this.stamina + 24 * dt);
      if (allowMove && !staggered && (I.hit('Space') || (this.inWater && I.down('Space')))) this.jumpBuf = 0.14; // hold Space to swim up
      // dodge: directional (left / right / back, forward roll), short i-frame window, cooldown, stamina
      this.dodgeCd = Math.max(0, this.dodgeCd - dt); this.invuln = Math.max(0, this.invuln - dt); this.dodgeT = Math.max(0, this.dodgeT - dt);
      const W8 = this.game.weapons;
      if (allowMove && !staggered && I.hit('KeyF') && this.dodgeCd <= 0) {
        if (this.stamina < 25) { this.game.ui.hint('Không đủ thể lực để né!'); }
        else if (!W8 || W8.cancelForDodge()) {
          let dx = mx, dz = mz; if (!ml) { dx = -Math.sin(this.bodyYaw); dz = -Math.cos(this.bodyYaw); }
          const rel = G.angleDiff(this.bodyYaw, Math.atan2(dx, dz));
          this.dodgeDir = Math.abs(rel) < Math.PI / 4 ? 'dodgeF' : Math.abs(rel) > Math.PI * 0.75 ? 'dodgeB' : rel > 0 ? 'dodgeL' : 'dodgeR';
          this.dodgeV = { x: dx * 10.5, z: dz * 10.5 };
          this.vel.x = this.dodgeV.x; this.vel.z = this.dodgeV.z; this.dodgeT = 0.3; this.invuln = Math.max(this.invuln, 0.26); this.dodgeCd = 0.75;
          this.stamina -= 25; this.staminaDelay = 0.7;
          if (W8) { W8.blocking = false; }
          this.game.audio.play('dodge');
        }
      }
      if (this.dodgeT > 0 && this.char) this.char.setPose(this.dodgeDir || 'dodgeB', 1 - this.dodgeT / 0.3);
      // fixed-step physics
      this.acc += Math.min(dt, 0.1);
      const step = 1 / 120;
      while (this.acc >= step) { this.acc -= step; this._step(step, mx, mz, target); }
      // footsteps: real recorded steps, surface picked from the block underfoot
      const spd = Math.hypot(this.vel.x, this.vel.z);
      if (this.onGround && !this.inWater && spd > 1.2) {
        this.stepAcc = (this.stepAcc || 0) + spd * dt;
        if (this.stepAcc > (spd > 5 ? 2.2 : 1.7)) {
          this.stepAcc = 0;
          const id = this.world.get(Math.floor(this.pos.x), Math.floor(this.pos.y - 0.5), Math.floor(this.pos.z)), d = G.BLOCKS[id];
          const surf = (id === G.B.SAND || id === G.B.GRAVEL) ? 'sand' : d && d.sound === 'grass' ? 'grass' : d && d.sound === 'wood' ? 'wood' : null;
          this.game.audio.play('step', surf);
        }
      } else if (!this.onGround) this.stepAcc = 1.2; // first step lands soon after touching down
      else this.stepAcc = 1.6; /* [C] 26/11 standing still: the first footstep plays after ~0.1 m (user: "âm thanh di chuyển delay": it waited 1.7 m) */
      // facing
      let wantYaw = this.bodyYaw;
      if (ml > 0 && this.dodgeT <= 0 && !staggered) wantYaw = Math.atan2(mx, mz);
      if (this.faceCamT > 0) { this.faceCamT -= dt; wantYaw = this.yaw + Math.PI; }
      if (locked && this.dodgeT <= 0 && !staggered) wantYaw = Math.atan2(locked.pos.x - this.pos.x, locked.pos.z - this.pos.z);
      if (this.forceYaw != null) wantYaw = this.forceYaw; // committed attack / aim takes precedence
      this.bodyYaw = OLD_MOVE || this.dodgeT > 0 || this.inWater || !this.onGround || this.knockT > 0 ? wantYaw
        : this.bodyYaw + G.clamp(G.angleDiff(this.bodyYaw, wantYaw), -(stance ? 360 : 540) * Math.PI / 180 * dt, (stance ? 360 : 540) * Math.PI / 180 * dt);
      if (this.char) {
        this.char.airborne = !this.onGround && !this.inWater && Math.abs(this.vel.y) > 1.2;
        this.char.face(this.bodyYaw);
        this.char.root.position.copy(this.pos);
        this.speedNow = Math.hypot(this.vel.x, this.vel.z);
        this.char.update(dt, this.onGround ? this.speedNow : this.speedNow * 0.4);
        this.char.root.visible = !this.firstPerson;
      }
    }
    _step(dt, mx, mz, target) {
      const W = this.world;
      const feet = W.get(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.2), Math.floor(this.pos.z));
      this.inWater = feet === G.B.WATER;
      const accel = this.knockT > 0 ? 6 : this.onGround ? (!OLD_MOVE && !this.inWater ? (target > 0 ? 24 : 30) : 42) : 14; // knockback / lunges keep their momentum briefly
      if (this.dodgeT > 0 && this.dodgeV) { this.vel.x = this.dodgeV.x * (0.4 + 0.6 * this.dodgeT / 0.3); this.vel.z = this.dodgeV.z * (0.4 + 0.6 * this.dodgeT / 0.3); }
      else {
        const tx = mx * target * (this.inWater ? 0.55 : 1), tz = mz * target * (this.inWater ? 0.55 : 1);
        const dvx = tx - this.vel.x, dvz = tz - this.vel.z, dl = Math.hypot(dvx, dvz), mv = accel * dt;
        if (dl <= mv) { this.vel.x = tx; this.vel.z = tz; } else { this.vel.x += dvx / dl * mv; this.vel.z += dvz / dl * mv; }
      }
      // jump
      this.jumpBuf = Math.max(0, this.jumpBuf - dt); this.coyote = Math.max(0, this.coyote - dt);
      if (this.jumpBuf > 0 && (this.coyote > 0 || this.inWater)) {
        // swimming against a wall climbs out over the edge (wells, ponds, pier sides)
        const wall = this.inWater && (mx || mz) && this.collides(this.pos.x + mx * 0.35, this.pos.y + 0.3, this.pos.z + mz * 0.35);
        this.vel.y = this.inWater ? (wall ? 8.2 : 5) : JUMP; this.jumpBuf = 0; this.coyote = 0; this.onGround = false;
        if (!this.inWater) this.game.audio.play('jump');
      }
      this.vel.y -= GRAV * (this.inWater ? 0.35 : 1) * dt;
      if (this.vel.y < -40) this.vel.y = -40;
      if (this.inWater && this.vel.y < -4) this.vel.y = -4;
      // Y
      let ny = this.pos.y + this.vel.y * dt;
      if (this.collides(this.pos.x, ny, this.pos.z)) {
        if (this.vel.y < 0) {
          ny = Math.floor(ny) + 1;
          if (this.collides(this.pos.x, ny, this.pos.z)) ny = this.pos.y; // safety
          this.onGround = true; this.coyote = 0.1;
          const below = W.get(Math.floor(this.pos.x), Math.floor(ny - 0.5), Math.floor(this.pos.z));
          if (below === G.B.BOUNCE) { this.vel.y = BOUNCE; this.onGround = false; this.game.audio.play('bounce'); this.game.particles.burst(this.pos.x, ny, this.pos.z, '#7dff7d', 10, { glow: true }); }
          else { if (this.vel.y < -7.5 && !this.inWater) this.game.audio.play('land'); this.vel.y = 0; }
        } else { ny = Math.floor(ny + PH) - PH - 0.001; this.vel.y = 0; }
        if (this.collides(this.pos.x, ny, this.pos.z)) ny = this.pos.y;
      } else {
        this.onGround = false;
      }
      this.pos.y = ny;
      // stairs: walking into a 1-block stair step lifts you up automatically (no jump needed)
      const stepUp = (tx, tz) => {
        if (!this.onGround && this.coyote <= 0) return false;
        const y = Math.floor(this.pos.y + 0.01);
        let isStair = false;
        for (let z = Math.floor(tz - HW); z <= Math.floor(tz + HW - 1e-6) && !isStair; z++)
          for (let x = Math.floor(tx - HW); x <= Math.floor(tx + HW - 1e-6); x++) { const d = G.BLOCKS[W.get(x, y, z)]; if (d && d.step) { isStair = true; break; } }
        if (!isStair || this.collides(tx, y + 1, tz)) return false;
        this.pos.y = y + 1; this.onGround = true; this.coyote = 0.1; if (this.vel.y < 0) this.vel.y = 0;
        return true;
      };
      // X
      let nx = this.pos.x + this.vel.x * dt;
      if (this.collides(nx, this.pos.y, this.pos.z) && stepUp(nx, this.pos.z)) { /* stepped onto a stair */ }
      else if (this.collides(nx, this.pos.y, this.pos.z)) {
        nx = this.vel.x > 0 ? Math.floor(nx + HW) - HW - 0.001 : Math.floor(nx - HW) + 1 + HW + 0.001;
        if (this.collides(nx, this.pos.y, this.pos.z)) nx = this.pos.x;
        this.vel.x = 0;
      }
      this.pos.x = nx;
      // Z
      let nz = this.pos.z + this.vel.z * dt;
      if (this.collides(this.pos.x, this.pos.y, nz) && stepUp(this.pos.x, nz)) { /* stepped onto a stair */ }
      else if (this.collides(this.pos.x, this.pos.y, nz)) {
        nz = this.vel.z > 0 ? Math.floor(nz + HW) - HW - 0.001 : Math.floor(nz - HW) + 1 + HW + 0.001;
        if (this.collides(this.pos.x, this.pos.y, nz)) nz = this.pos.z;
        this.vel.z = 0;
      }
      this.pos.z = nz;
      // open worlds (island): invisible border at the edge of the map
      if (W.outside === 0) {
        const m = 1.5;
        if (this.pos.x < m) { this.pos.x = m; this.vel.x = 0; } if (this.pos.x > W.WX - m) { this.pos.x = W.WX - m; this.vel.x = 0; }
        if (this.pos.z < m) { this.pos.z = m; this.vel.z = 0; } if (this.pos.z > W.WZ - m) { this.pos.z = W.WZ - m; this.vel.z = 0; }
      }
      // Resolve invalid edited geometry locally, never climb vertically through a building.
      if (this.collides(this.pos.x, this.pos.y, this.pos.z)) {
        const q = G.navigation(W).nearest(this.pos, { radius: HW, height: PH, step: 0, drop: 1 }, 2);
        if (q) { this.pos.set(q.x, q.y, q.z); this.vel.set(0, 0, 0); }
      }
      if (this.onGround && !this.inWater) this.lastSafe.copy(this.pos);
    }
    eye() { return new THREE.Vector3(this.pos.x, this.pos.y + EYE, this.pos.z); }
  }
  G.PlayerController = PlayerController;

  // ------------------------------------------------------------------ Camera rig
  // [Đợt 2 – A2-14] scratch vectors (this ran 8-9 `new Vector3` + clones every frame). `dir` is returned and kept fresh: callers may hold on to it.
  // [09/12 user] over-the-shoulder third person: the camera sits behind the RIGHT shoulder, the back / shoulder / head stay in
  // frame, it follows and turns with the controls, it slides in toward the shoulder and looks at the locked target while a fight
  // is on, and a light shake rides on top. ?oldcam restores the old centred camera. The aim ray (bow, throw, Song Hỏa) still
  // passes through the middle of the screen, so shots land where the crosshair points.
  const _ch = new THREE.Vector3(), _cr = new THREE.Vector3(), _cb = new THREE.Vector3(), _ct = new THREE.Vector3(), _cq = new THREE.Vector3(), _cl = new THREE.Vector3();
  const _cf = new THREE.Vector3(), _ca = new THREE.Vector3(), _cs = new THREE.Vector3();
  const OLD_CAM = new URLSearchParams(location.search).has('oldcam');
  const OTS = { side: 0.62, back: 2.35, up: 0.42, focus: 9, fightSide: 0.34, fightBack: 1.55 };
  G.updateCamera = function (game, dt) {
    const P = game.player, cam = game.camera, W = game.world;
    const dir = new THREE.Vector3(Math.sin(P.yaw + Math.PI) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw + Math.PI) * Math.cos(P.pitch));
    if (P.firstPerson) {
      cam.position.copy(P.eye());
      cam.lookAt(_cl.copy(cam.position).add(dir));
      return dir;
    }
    const head = _ch.set(P.pos.x, P.pos.y + 1.55 + (P.camLift || 0), P.pos.z); // camLift: taller bodies (Đạt ULTRA-MAN)
    if (OLD_CAM) {
      const right = _cr.set(Math.cos(P.yaw + Math.PI), 0, -Math.sin(P.yaw + Math.PI));
      head.copy(G.clipCamera(W, head, _cq.copy(head).addScaledVector(right, -0.45), 0.2));
      const back = _cb.copy(dir).multiplyScalar(-1);
      const target = _ct.copy(G.clipCamera(W, head, _cq.copy(head).addScaledVector(back, P.camDist), 0.22));
      if (!game._camInit) { cam.position.copy(target); game._camInit = true; }
      cam.position.lerp(target, Math.min(1, dt * 20));
      cam.position.copy(G.clipCamera(W, head, cam.position, 0.22));
      cam.lookAt(_cl.copy(cam.position).add(dir));
      return dir;
    }
    // a fight is on when something is locked (Tab) or an enemy stands close in front
    const W8 = game.weapons; let foe = W8 && W8.lockTarget && W8.lockTarget.alive ? W8.lockTarget : null;
    if (!foe && game.combat && game.combat.active && W8 && W8.softTarget && W8.softTarget.alive) foe = W8.softTarget;
    const k = (game._otsK = (game._otsK || 0) + ((foe ? 1 : 0) - (game._otsK || 0)) * Math.min(1, dt * 3));
    // shoulder side: stay on the right, but flip when a wall is pressed against that shoulder
    const right = _cr.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    let side = 1;
    if (W && W.raycast) { const hit = W.raycast(head.x, head.y, head.z, right.x, 0, right.z, OTS.side + 0.5, b => W.solidLUT ? W.solidLUT[b] : b !== 0); if (hit && hit.dist < OTS.side + 0.3) side = -1; }
    side = (game._otsSide = (game._otsSide == null ? side : game._otsSide + (side - game._otsSide) * Math.min(1, dt * 6)));
    const back = OTS.back + (OTS.fightBack - OTS.back) * k, lateral = (OTS.side + (OTS.fightSide - OTS.side) * k) * side;
    const anchor = _ca.copy(head).addScaledVector(right, lateral * 0.45);
    const want = _ct.copy(anchor).addScaledVector(dir, -back).addScaledVector(right, lateral);
    want.y += OTS.up * (1 - k * 0.4);
    const placed = G.clipCamera(W, anchor, want, 0.22);
    if (!game._camInit) { cam.position.copy(placed); game._camInit = true; }
    cam.position.lerp(placed, Math.min(1, dt * 8));
    cam.position.copy(G.clipCamera(W, anchor, cam.position, 0.22));
    // look a little ahead of the shoulder; in a fight, drift the gaze toward whoever is locked
    const look = _cl.copy(anchor).addScaledVector(dir, OTS.focus);
    if (foe && foe.pos) { const f = _cf.set(foe.pos.x, foe.pos.y + (foe.height || 1.8) * 0.6, foe.pos.z); look.lerp(f, 0.55 * k); }
    cam.lookAt(look);
    // aim where the centre of the screen points, not where the body faces (the shoulder offset would otherwise skew shots)
    cam.getWorldDirection(_cs); dir.copy(_cs);
    // light cinematic shake while fighting (the big hit shakes still come from game.cameraShake)
    if (k > 0.05) { const a = 0.012 * k, s = performance.now() * 0.02; cam.position.x += Math.sin(s) * a; cam.position.y += Math.sin(s * 1.7) * a * 0.6; }
    return dir;
  };
})();
