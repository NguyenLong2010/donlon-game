// Sequential Node runner used at each E step/group boundary. No browser or output-file writes.
const fs = require('fs'), path = require('path'), cp = require('child_process');
let files = 0;
for (const name of ['player','weapons','combat-core','bossfight','part3','talos','tvman','cameraman','parry']) {
  const r=cp.spawnSync(process.execPath,['--check',path.join(__dirname,'../src',name+'.js')],{stdio:'inherit'});if(r.status!==0)process.exit(1);
}
for(const name of fs.readdirSync(__dirname).filter(n=>n.startsWith('e_')&&n.endsWith('.js'))) {
  const r=cp.spawnSync(process.execPath,['--check',path.join(__dirname,name)],{stdio:'inherit'});if(r.status!==0)process.exit(1);
}
for (const name of fs.readdirSync(__dirname).filter(n => n.endsWith('.test.js')).sort()) {
  console.log('\n' + name);
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, name)], { stdio: 'inherit', timeout: 240000 });
  if (r.status !== 0) process.exit(r.status || 1);
  files++;
}
console.log(`\nALL ${files} TEST FILES PASSED`);
