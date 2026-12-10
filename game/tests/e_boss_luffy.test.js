const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),THREE=require('../../three.min.js');
const x={THREE,console,URLSearchParams,location:{search:''}};x.window=x;vm.createContext(x);
for(const n of ['util','combat-core','clip_contacts','bossfight'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',n+'.js'),'utf8'),x);
const C=x.G.Combat;let passed=0;
for(const clip of ['Punch_Jab','Punch_Cross','Melee_Hook',null])for(const dt of [.01,.13,1.2]){
 const trace=[],owner={yaw:0,alive:true,rig:{act:{punch:clip},trigger:(n)=>trace.push(['clip',n])}};
 const a=new C.BossAction(owner,{prep:.65,strike:.45,trigger:'punch',contactHit:act=>{assert.equal(act.phase,'active');assert.ok(act.t>=act.move.windup);assert.ok(trace.length);trace.push(['hit']);return true;}});
 a.update(.64);assert.ok(!trace.length);for(let i=0;i<400&&!a.done;i++)a.update(dt);assert.equal(trace.filter(t=>t[0]==='hit').length,1);assert.ok(a.done);passed++;
}
const b={yaw:0,alive:true,rig:{trigger(){}}},a=new C.BossAction(b,{prep:.6,strike:.4,recovery:.9,contactHit:()=>false});for(let i=0;i<300&&!a.done;i++)a.update(.01);assert.ok(Math.abs(a.move.recovery-1.2)<1e-8);passed++;
console.log(`${passed} passed, 0 failed`);
for(const kind of ['punch','combo','chargeWind','stomp','quake']){
 const G=x.G,o=Object.create(G.LuffyDatBoss.prototype),hits=[];
 const h={alive:true,pos:new THREE.Vector3(0,0,1.5),radius:.4,isPlayer:true};
 Object.assign(o,{alive:true,pos:new THREE.Vector3(),yaw:0,radius:1.2,dmgMul:1,target:h,rig:{scaleMul:1,hover:0,trigger(){}},game:{audio:{play(){}},cameraShake(){},player:{onGround:true}},fight:{telegraphRing(){},targetsFor:()=>[h],heroesAndPlayer:()=>[h],shockwave(){hits.push(o.bossAction.phase);}},step(x,z){this.pos.x+=x;this.pos.z+=z;}});
 const damage=C.damage;C.damage=()=>{hits.push(o.bossAction.phase);return {dmg:1};};o.beginRhythm(kind);assert.equal(hits.length,0);for(let i=0;i<1500&&o.bossAction;i++)o.runBossAction(.01);C.damage=damage;
 assert.ok(hits.length,kind);assert.ok(hits.every(p=>p==='active'),kind);if(kind==='combo')assert.equal(hits.length,3);passed++;
}
console.log(`TOTAL ${passed} passed, 0 failed`);
