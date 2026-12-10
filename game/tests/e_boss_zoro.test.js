const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert'),THREE=require('../../three.min.js');let passed=0;
for(const qs of ['', '?oldbossai'])for(const clone of [false,true]){
 const x={THREE,console,URLSearchParams,location:{search:qs}};x.window=x;vm.createContext(x);for(const n of ['util','combat-core','clip_contacts','bossfight'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src',n+'.js'),'utf8'),x);
 const G=x.G,trace=[],o=Object.create(G.ZoroPhase2Controller.prototype);Object.assign(o,{yaw:0,alive:true,clone,pos:new THREE.Vector3(),rig:{hover:0,trigger(){}},game:{audio:{play(){}},projectiles:{spawn(){trace.push(o.bossAction&&o.bossAction.phase);}}},fight:{telegraphRing(){},magicCircle(){trace.push(o.bossAction.phase);}}});const t={pos:new THREE.Vector3(0,0,5)};o.target=t;
 o.castOrbs(t,clone?1:3);if(!qs){assert.equal(trace.length,0);for(let i=0;i<200&&o.bossAction;i++)o.runBossAction(.01);assert.ok(trace.every(p=>p==='active'));}assert.equal(trace.length,clone?1:3);passed++;
 if(!qs){trace.length=0;o.castCircle(t);assert.equal(trace.length,0);for(let i=0;i<300&&o.bossAction;i++)o.runBossAction(.01);assert.deepEqual(trace,['active']);passed++;}
}
console.log(`${passed} passed, 0 failed`);
