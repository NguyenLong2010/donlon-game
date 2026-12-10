// build-voice.js — voice acting folders.
//   node game/tools/build-voice.js
// 1. Collects every spoken dialogue line ({ s: 'speaker', t: '...' }) from game/src/*.js.
// 2. Creates outputs/voice/<speaker>/ with KICH-BAN.txt (numbered script for that character).
//    Record each line and save it in that folder as <number>.<ext> (001.mp3, 002.wav, 017.m4a, ...).
// 3. Writes outputs/voice/index.js: which recordings exist + the voice settings from
//    outputs/voice/giong-nhan-vat.json, so the game (also from file://) knows what to play.
// Numbers never change once given: they are stored in outputs/voice/lines.json (new lines get new numbers,
// a line whose text was edited keeps its number and is marked "ĐÃ SỬA LỜI" in the script).
'use strict';
const fs = require('fs'), path = require('path');
const OUT = path.resolve(__dirname, '../..'), SRC = path.join(OUT, 'game', 'src'), VOICE = path.join(OUT, 'voice');
const EXTS = ['.mp3', '.wav', '.ogg', '.m4a', '.webm', '.aac', '.flac', '.opus'];

// same hash as game/src/voice.js (FNV-1a over speaker|text)
function key(s, t) { let h = 0x811c9dc5; const str = s + '|' + t; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
const unq = (q, body) => q === '`' ? body : body.replace(/\\(.)/g, (m, c) => c === 'n' ? '\n' : c);

// ---- 1. collect lines in source order (file order below = story order)
const ORDER = ['story.js', 'farm.js', 'puzzle.js', 'combat.js', 'part2.js', 'game.js', 'entities.js', 'island.js'];
const files = fs.readdirSync(SRC).filter(f => f.endsWith('.js')).sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
const found = [];
const re = /\{\s*s:\s*'(\w+)'\s*,\s*t:\s*(['"`])((?:\\.|(?!\2)[^\\])*)\2/g;
for (const f of files) {
  const src = fs.readFileSync(path.join(SRC, f), 'utf8');
  let m; while ((m = re.exec(src))) {
    const s = m[1], q = m[2], body = m[3];
    if (s === 'narrator' || (q === '`' && body.includes('${'))) continue; // narration is not voiced; dynamic text can't be pre-recorded
    const t = unq(q, body);
    const line = src.slice(0, m.index).split('\n').length;
    found.push({ s, t, k: key(s, t), where: f + ':' + line });
  }
  // story.js helper D('speaker', 'text') and D('speaker', ['random', 'variants', ...])
  const reD = /\bD\(\s*'(\w+)'\s*,\s*(\[[^\]]*\]|'(?:\\.|[^'\\])*')/g;
  while ((m = reD.exec(src))) {
    const s = m[1]; if (s === 'narrator') continue;
    const line = src.slice(0, m.index).split('\n').length;
    const strs = []; const rs = /'((?:\\.|[^'\\])*)'/g; let q; while ((q = rs.exec(m[2]))) strs.push(unq("'", q[1]));
    strs.forEach((t, i) => found.push({ s, t, k: key(s, t), where: f + ':' + line + (strs.length > 1 ? '#' + i : '') }));
  }
}

// ---- 2. stable numbering per speaker
fs.mkdirSync(VOICE, { recursive: true });
const dbFile = path.join(VOICE, 'lines.json');
const db = fs.existsSync(dbFile) ? JSON.parse(fs.readFileSync(dbFile, 'utf8')) : {};
const seen = new Set();
for (const L of found) {
  if (seen.has(L.k)) continue; seen.add(L.k);
  const list = db[L.s] || (db[L.s] = []);
  let e = list.find(x => x.k === L.k);
  if (!e) { // same place, text edited → keep the number
    e = list.find(x => x.where === L.where && !found.some(F => F.k === x.k));
    if (e) { e.old = e.old || e.t; e.k = L.k; e.t = L.t; }
  }
  if (!e) { e = { n: list.reduce((a, x) => Math.max(a, x.n), 0) + 1, k: L.k, t: L.t }; list.push(e); }
  e.where = L.where; e.live = true;
}
for (const s in db) for (const e of db[s]) { if (!e.live) e.gone = true; else delete e.gone; delete e.live; }
fs.writeFileSync(dbFile, JSON.stringify(db, null, 1));

// ---- 3. folders, scripts, manifest
const NAMES = {};
for (const f of ['characters.js', 'part2.js', 'island.js', 'entities.js', 'story.js']) {
  const src = fs.readFileSync(path.join(SRC, f), 'utf8');
  let m; const r = /(\w+):\s*\{[^{}]*?name:\s*'([^']+)'/g; while ((m = r.exec(src))) if (!NAMES[m[1]]) NAMES[m[1]] = m[2];
  const r2 = /id:\s*'(\w+)',\s*name:\s*'([^']+)'/g; while ((m = r2.exec(src))) if (!NAMES[m[1]]) NAMES[m[1]] = m[2];
}
const pad = n => String(n).padStart(3, '0');
const manifest = {}; let have = 0, total = 0; const report = [];
// readable folder names: "<id> - <Tên>" (the id prefix is what links the folder to the game)
const PART = { chon: ' (Phần 1)', chon2: ' (Phần 2)', usa: ' (Phần 1)', usrep: ' (Phần 2)', zoro: ' (Phase 1)', zoro2: ' (Phase 2)' };
const dirOf = s => {
  const existing = fs.readdirSync(VOICE, { withFileTypes: true }).find(d => d.isDirectory() && (d.name === s || d.name.startsWith(s + ' - ')));
  return path.join(VOICE, existing ? existing.name : s + ' - ' + (NAMES[s] || s) + (PART[s] || ''));
};
for (const s of Object.keys(db).sort()) {
  const dir = dirOf(s); fs.mkdirSync(dir, { recursive: true });
  const present = fs.readdirSync(dir).filter(f => EXTS.includes(path.extname(f).toLowerCase()));
  const live = db[s].filter(e => !e.gone).sort((a, b) => a.n - b.n);
  let txt = `KỊCH BẢN LỒNG TIẾNG — ${NAMES[s] || s}${PART[s] || ''}  (thư mục voice/${path.basename(dir)}/)\n` +
    `Thu từng câu rồi lưu vào thư mục này, đặt tên theo SỐ: ${pad(1)}.mp3, ${pad(2)}.wav, ${pad(3)}.m4a ...\n` +
    `(nhận .mp3 .wav .ogg .m4a .webm .aac .flac .opus). [x] = đã có file thu, [ ] = chưa thu.\n` +
    `Thu xong chạy: node game/tools/build-voice.js để cập nhật dấu [x].\n\n`;
  let mine = 0;
  for (const e of live) {
    total++;
    const file = present.find(f => path.basename(f, path.extname(f)) === pad(e.n) || path.basename(f, path.extname(f)) === String(e.n));
    if (file) { manifest[e.k] = path.basename(dir) + '/' + file; have++; mine++; }
    txt += `[${file ? 'x' : ' '}] ${pad(e.n)}  ${e.t.replace(/\n/g, ' ')}${e.old ? '   (ĐÃ SỬA LỜI — nên thu lại)' : ''}\n`;
  }
  const gone = db[s].filter(e => e.gone);
  if (gone.length) txt += `\nCâu đã bị bỏ khỏi game (không cần thu): ${gone.map(e => pad(e.n)).join(', ')}\n`;
  fs.writeFileSync(path.join(dir, 'KICH-BAN.txt'), '\ufeff' + txt);
  report.push(`${(NAMES[s] || s).padEnd(22)} ${s.padEnd(10)} ${mine}/${live.length}`);
}
const fxFile = path.join(VOICE, 'giong-nhan-vat.json');
let fx = {}; try { fx = JSON.parse(fs.readFileSync(fxFile, 'utf8').replace(/^\ufeff/, '')); } catch (e) { fx = {}; }
fs.writeFileSync(path.join(VOICE, 'index.js'),
  '// generated by game/tools/build-voice.js — do not edit (re-run the tool after recording)\n' +
  'window.G = window.G || {};\nG.VOICE_FILES = ' + JSON.stringify(manifest) + ';\nG.VOICE_FX_USER = ' + JSON.stringify(fx) + ';\n');
console.log(report.join('\n'));
console.log(`voice: ${have}/${total} câu đã thu, ${Object.keys(db).length} nhân vật → ${VOICE}`);
module.exports = { key };
