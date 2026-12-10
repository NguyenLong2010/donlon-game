const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),THREE=require('../../three.min.js');
const x={THREE,console,URLSearchParams,location:{search:''}};x.window=x;vm.createContext(x);
for(const n of ['util','combat-core','clip_contacts','bossfight','talos','tvman','cameraman'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',n+'.js'),'utf8'),x,{filename:n});
const G=x.G,C=G.Combat;let passed=0;
for(const [Type,moves] of [[G.TalosBoss,G.TALOS_MOVES],[G.TVManBoss,G.TVMAN_MOVES],[G.CameraManBoss,G.CAMERAMAN_MOVES]]){
 assert.ok(Type);
 for(const [name,m] of Object.entries(moves)) {
  if(m.range){assert.ok(C.inMoveRange(m,m.range[0]));assert.ok(C.inMoveRange(m,m.range[1]));assert.ok(!C.inMoveRange(m,m.range[1]+.01));passed++;}
  const o=Object.create(Type.prototype);o.rig={trigger(){}};o.bossPhase='active';o.bossMove=m;o.bossHit=false;
  o.setAI('recover',m.rec);assert.equal(o.ai,'follow',name);assert.equal(o.bossPhase,'follow');assert.ok(Math.abs(o.bossRecovery.time-m.rec-.3)<1e-8);passed++;
 }
}
// Real picker boundaries (smash used to stop at 4.3 although declared range is 4.6).
const o=Object.create(G.TalosBoss.prototype);Object.assign(o,{cd:{smash:0,sweep:99,stomp:99,guard:99,burst:99,charge:99,deploy:99,push:99},pos:new THREE.Vector3(),yaw:0,hp:100,max:100,fight:{heroes:()=>[]},clearPath:()=>true});
assert.equal(o.pick({pos:new THREE.Vector3(0,0,5)},4.5),'smash');assert.equal(o.pick({pos:new THREE.Vector3(0,0,5)},4.7),null);passed++;
const tv=Object.create(G.TVManBoss.prototype);Object.assign(tv,{cd:{impact:99,pulse:99,distort:99,deploy:99,core:0,clones:99,transmit:99},phaseIdx:1,pos:new THREE.Vector3(),heroesAlive:()=>[],shieldOn:()=>true,clones:[{}],relays:[]});
assert.equal(tv.pick({},G.TVMAN_MOVES.core.range[1]+1),null);passed++;
console.log(`${passed} passed, 0 failed`);
// Execute real machine attack entries with FX stubbed; damage and emissions must be active.
for(const [Type,moves,names] of [[G.TalosBoss,G.TALOS_MOVES,['smash','sweep','stomp','burst','push']], [G.TVManBoss,G.TVMAN_MOVES,['core','impact','pulse']], [G.CameraManBoss,G.CAMERAMAN_MOVES,['flash','zoom']]]) {
 for(const name of names){
  const o=Object.create(Type.prototype),trace=[],v=()=>new THREE.Vector3(),fx=new Proxy({},{get:()=>()=>({kill(){}})});
  const h={alive:true,pos:new THREE.Vector3(0,0,1),radius:.4,height:2,facingYaw:()=>Math.PI};
  Object.assign(o,{alive:true,yaw:0,pos:v(),move:name,bossMove:moves[name],bossPhase:'windup',phaseIdx:0,mv:{pt:v(),aim:new THREE.Vector3(0,0,5)},pending:[],rig:new Proxy({trigger(){},scaleMul:1,bones:{}},{get:(r,k)=>k in r?r[k]:v}),dmgMul:1,fxs:fx,cfx:fx,enc:{fxs:fx,impact(){}},told:{},game:{audio:{play(){}},particles:{burst(){}},cameraShake(){},ui:{hint(){}},projectiles:{spawn(){trace.push(o.bossPhase);}}},fight:{targetsFor:()=>[h],cracks(){},shockwave(){trace.push(o.bossPhase);}},shake(){},hint(){},airborne:()=>false,rayLen:()=>30});
  o.later=(t,fn)=>o.pending.push({t,fn});o.pulseWave=()=>trace.push(o.bossPhase);
  const damage=C.damage;C.damage=()=>{trace.push(o.bossPhase);return {dmg:1};};C.vfx.text=()=>{};C.los=()=>true;
  o.startExec(h);for(const p of o.pending){assert.ok(p.t<=o.aiT,`${name} callback after active`);p.fn();}C.damage=damage;
  assert.ok(trace.length,`${name} never emitted`);assert.ok(trace.every(p=>p==='active'),`${name}: ${trace}`);passed++;
 }
}
console.log(`TOTAL ${passed} passed, 0 failed`);
