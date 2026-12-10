// Build a single self-contained offline HTML: outputs/lafm.html
// Inlines style.css, three.min.js, assets (face images as data URIs) and every game script.
// Usage: node tools/build.js
const fs = require('fs'), path = require('path');
const gameDir = path.join(__dirname, '..');
const outDir = path.join(gameDir, '..');
require('./build-assets.js'); // refresh embedded faces (also picks up hanh-face.png / phuc-face.png if present)
let html = fs.readFileSync(path.join(gameDir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(gameDir, 'style.css'), 'utf8');
html = html.replace('<link rel="stylesheet" href="style.css">', () => '<style>\n' + css + '\n</style>');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const file = path.join(gameDir, src);
  const js = fs.readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script');
  return '<script>/* ' + src + ' */\n' + js + '\n</script>';
});
if (/src="(?!data:)[^"]+\.js"/.test(html)) throw new Error('external script left in build');
html = html.replace('<title>', '<!-- Built by tools/build.js — edit sources in outputs/game/, not this file -->\n<title>');
const out = path.join(outDir, 'lafm.html');
fs.writeFileSync(out, html);
console.log('built', out, (html.length / 1024 / 1024).toFixed(2) + ' MB');
// trailer: the same self-contained game, opening on the trailer's "▶ Xem trailer" screen
const trailer = html
  .replace(/<title>[^<]*<\/title>/, '<title>Minecraft: Dôn &amp; Lôn — Trailer</title>')
  .replace('<head>', () => '<head>\n<script>window.LAFM_TRAILER = true;</script>');
const outT = path.join(outDir, 'lafm-trailer.html');
fs.writeFileSync(outT, trailer);
console.log('built', outT, (trailer.length / 1024 / 1024).toFixed(2) + ' MB');
