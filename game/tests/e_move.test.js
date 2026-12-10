const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const THREE = require('../../three.min.js');
let passed = 0;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
function boot(qs = '') {
  const x = { THREE, console, URLSearchParams, location: { search: qs } }; x.window = x; vm.createContext(x);
  for (const f of ['util', 'combat-core', 'clip_contacts', 'player']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', f + '.js'), 'utf8'), x);
  const G = x.G; G.B = { WATER: 2, BOUNCE: 3 }; G.BLOCKS = {}; G.bodyFree = (w, x, y) => y >= 0;
  const g = { settings: {}, world: { get: () => 0 }, audio: { play() {} }, weapons: {}, combat: { active: false } };
  const p = g.player = new G.PlayerController(g); p.onGround = true; p.char = { root: { position: new THREE.Vector3() }, face() {}, update() {} };
  const keys = new Set(), I = { dx: 0, dy: 0, wheel: 0, down: k => keys.has(k), hit: () => false };
  return { G, p, g, keys, I };
}
function test(n, f) { f(); passed++; console.log('ok', n); }
test('ground acceleration 24, stop 30; oldmove 42', () => {
  for (const [qs, accel] of [['',24], ['?oldmove',42]]) { const { p } = boot(qs); p._step(.01, 1, 0, 7.6); near(p.vel.x, accel * .01); p.vel.x = 4; p._step(.01, 0, 0, 0); near(p.vel.x, 4 - (qs ? 42 : 30) * .01); }
});
test('air, water, knockback and dodge retain old velocity behavior', () => {
  for (const mode of ['air','water','knock','dodge']) {
    const out = ['', '?oldmove'].map(q => { const { p, g } = boot(q); if (mode === 'air') { p.pos.y = 5; p.onGround = false; } if (mode === 'water') g.world.get = () => 2; if (mode === 'knock') p.knockT = .2; if (mode === 'dodge') { p.dodgeT = .2; p.dodgeV = { x: 10.5, z: 0 }; } p._step(.01, 1, 0, 7.6); return p.vel.clone(); }); near(out[0].distanceTo(out[1]), 0);
  }
});
test('turn speed capped at 540 degrees per second', () => { const { p, keys, I } = boot(); keys.add('KeyW'); p.update(.01, I, true); near(Math.abs(p.bodyYaw), 540 * Math.PI / 180 * .01); });
test('lock sets stance, caps turning at 360 and strafes at .7 speed', () => { const { p, g, keys, I } = boot(); g.weapons.lockTarget = { alive: true, pos: new THREE.Vector3(5,0,0) }; keys.add('KeyW'); p.update(.01, I, true); near(p.bodyYaw, 360 * Math.PI / 180 * .01); assert.ok(p.char.combatStance); for (let i=0;i<100;i++) p.update(.01,I,true); near(Math.hypot(p.vel.x,p.vel.z),4.3*.7); });
test('near enemy sets stance; clears outside combat', () => { const { G,p,g,I } = boot(); g.combat.active=true; G.Combat.allTargets=()=>[{ alive:true,team:'enemy',pos:new THREE.Vector3(0,0,7) }]; p.update(.01,I,true); assert.ok(p.char.combatStance); g.combat.active=false;p.update(.01,I,true);assert.equal(p.char.combatStance,false); });
test('direction reversal pause expires within .12 seconds without retrigger', () => { const {p,keys,I}=boot();keys.add('KeyW');p.update(.01,I,true);keys.delete('KeyW');keys.add('KeyS');p.update(.01,I,true);near(p.turnPause,.12);for(let i=0;i<13;i++)p.update(.01,I,true);near(p.turnPause,0); });
test('[D] boss fight / practice (game.inFight) with an enemy near also sets stance', () => { const { G,p,g,I } = boot(); g.combat.active=false; g.inFight=()=>true; G.Combat.allTargets=()=>[{ alive:true,team:'enemy',pos:new THREE.Vector3(0,0,7) }]; p.update(.01,I,true); assert.ok(p.char.combatStance); g.inFight=()=>false; p.update(.01,I,true); assert.equal(p.char.combatStance,false); });
test('oldmove retains instant facing and no combat stance', () => { const {p,keys,I}=boot('?oldmove');keys.add('KeyW');p.update(.01,I,true);near(p.bodyYaw,Math.PI);assert.equal(p.char.combatStance,false); });
test('follow uses measured clip, preserves total duration and original dodge/combo unlock', () => { const {G}=boot(),C=G.Combat,base=C.MOVESETS.sword.light[0],m=C.playerMove(base,1);assert.ok(m.follow>=.06&&m.follow<=.1);near(m.follow+m.recovery,base.recovery);assert.equal(base.follow,undefined);const a=new C.MeleeAction({facingYaw:()=>0},m);a.t=m.windup+m.active+.001;assert.equal(a.phase,'follow');assert.ok(a.inComboWindow());near(a.total,base.windup+base.active+base.recovery); });
test('oldmove and missing contact data retain original move identity', () => { const {G}=boot('?oldmove');const m=G.Combat.MOVESETS.sword.light[0];assert.strictEqual(G.Combat.playerMove(m),m);const n=boot().G;delete n.ClipContacts;const b=n.Combat.MOVESETS.sword.heavy;assert.strictEqual(n.Combat.playerMove(b),b); });
console.log(`${passed} passed, 0 failed`);
