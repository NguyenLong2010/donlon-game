// Copy the chosen Kenney CC0 sounds (tools/sound-map.json) from outputs/sounds/_kenney/<pack>/ into
// outputs/sounds/<event>/. An event folder that already contains audio files is left untouched, so sounds you
// replaced by hand are never overwritten. Usage: node game/tools/pick-sounds.js
const fs = require('fs'), path = require('path');
const outDir = path.join(__dirname, '..', '..', 'sounds');
const src = path.join(outDir, '_kenney');
const map = JSON.parse(fs.readFileSync(path.join(__dirname, 'sound-map.json'), 'utf8'));
const isAudio = f => /\.(ogg|mp3|wav)$/i.test(f);
// find a file by name anywhere inside its pack (packs nest files in sub-folders such as "Audio/8-Bit jingles")
const findIn = (dir, name) => { if (!fs.existsSync(dir)) return null; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { const r = findIn(p, name); if (r) return r; } else if (e.name === name) return p; } return null; };
let copied = 0, kept = 0, missing = 0;
for (const [ev, files] of Object.entries(map)) {
  if (ev.startsWith('_')) continue;
  const dir = path.join(outDir, ev);
  if (fs.existsSync(dir) && fs.readdirSync(dir).some(isAudio)) { kept++; continue; }
  fs.mkdirSync(dir, { recursive: true });
  files.forEach((rel, i) => {
    let from = rel.startsWith('freesound/') ? path.join(outDir, '_freesound', rel.slice(10)) : path.join(src, rel);
    if (!fs.existsSync(from) && !rel.startsWith('freesound/')) from = findIn(path.join(src, rel.split('/')[0]), path.basename(rel));
    if (from && !fs.existsSync(from)) from = null;
    if (!from) { console.warn('missing', rel); missing++; return; }
    fs.copyFileSync(from, path.join(dir, String(i + 1).padStart(2, '0') + '_' + path.basename(rel)));
    copied++;
  });
}
// licence note next to the sounds
const lic = path.join(outDir, 'LICENSE-Kenney-CC0.txt');
fs.writeFileSync(lic, 'Sound effects and jingles: Kenney (www.kenney.nl) — packs Impact Sounds, RPG Audio, Interface Sounds,\nMusic Jingles, Sci-fi Sounds. License: Creative Commons Zero (CC0) — http://creativecommons.org/publicdomain/zero/1.0/\n' +
  '\nFrom freesound.org (all Creative Commons 0, credited as a courtesy):\n' +
  '  quest      "Achievement Accomplish Jingle App UI" by CogFireStudios — https://freesound.org/people/CogFireStudios/sounds/619840/\n' +
  '  chapter    "WinFantasia.wav" by Fupicat — https://freesound.org/people/Fupicat/sounds/521645/\n' +
  '  checkpoint "Echo Chime Chime.mp3" by husky70 — https://freesound.org/people/husky70/sounds/161316/\n');
console.log(`sounds: ${copied} files copied, ${kept} event folders kept as they were, ${missing} missing`);
