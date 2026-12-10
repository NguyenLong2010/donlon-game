const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),THREE=require('../../three.min.js');
const x={THREE,console,URLSearchParams,location:{search:''},setTimeout};x.window=x;vm.createContext(x);
for(const n of ['util','combat-core','clip_contacts','bossfight'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',n+'.js'),'utf8'),x);
// Load the real local Part III entry builder with harmless FX helpers, then drive its actual callbacks.
const source=fs.readFileSync(path.join(__dirname,'../src/part3.js'),'utf8'),start=source.indexOf('  function p3Action('),end=source.indexOf('  class GruntEnemy',start);
vm.runInContext('const C=G.Combat;const strike=(o)=>{o.hits.push(o.bossAction.phase);return 1;};const radial=strike;const beam=(f,o)=>{o.hits.push(o.bossAction.phase);};'+source.slice(start,end)+';G.testP3=p3Action;',x);
let passed=0;
for(const [id,kinds] of Object.entries({alan:['notes','wave','ring','dj'],salaza:['lash','sweep'],ironman:['rep','beam','dash'],ironman2:['punch','stomp','throw','beam'],mrx:['punch','combo','slam','chargeWind','leap','roar']}))for(const dt of [.01,.2]){
 for(const kind of kinds){const o=Object.create(x.G.FightEntity.prototype);Object.assign(o,{id,yaw:0,pos:new THREE.Vector3(),alive:true,giant:id==='ironman2',p2:true,radius:1,hits:[],rig:{trigger(){},hover:0},game:{projectiles:{spawn(){o.hits.push(o.bossAction.phase);}},audio:{play(){}}},fight:{telegraphRing(){},shockwave(){o.hits.push(o.bossAction.phase);}},step(){},hand(){return this.pos.clone();},fireNotes(){o.hits.push(o.bossAction.phase);},soundWave(){o.hits.push(o.bossAction.phase);},noteRain(){o.hits.push(o.bossAction.phase);}});const t={pos:new THREE.Vector3(0,0,5)};o.target=t;assert.ok(x.G.testP3(o,kind,t));assert.equal(o.hits.length,0);for(let i=0;i<1000&&o.bossAction;i++)o.runBossAction(dt);assert.ok(o.hits.length,`${id}/${kind}`);assert.ok(o.hits.every(p=>p==='active'),`${id}/${kind}: ${o.hits}`);passed++;}
}
console.log(`${passed} passed, 0 failed`);
