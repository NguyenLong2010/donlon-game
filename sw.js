// sw.js — Claude (part C), 27/11/2026. User: "lúc nào cũng cần mạng vậy? tốn mạng lắm ... dùng 4G load 1 hồi hết sạch mạng".
// The web build downloads ~600 MB of models / maps / music; Safari's HTTP cache does not keep files that big, and every crash or reload
// fetched them again. This service worker keeps every model / map / texture / music file in Cache Storage after the first download, so
// each file costs mobile data ONCE (until ASSET_CACHE is renamed). Code (html / js / json) is network-first so updates still arrive,
// with the cached copy as the offline fallback. Audio range requests are answered from the cached full file.
const ASSET_CACHE = 'donlon-assets-v1', CODE_CACHE = 'donlon-code-v1';
const ASSET_RE = /\.(glb|gltf|bin|png|jpe?g|webp|ogg|mp3|wav|m4a)$/i;

// [D 09/12] assets rebuilt IN PLACE (same file name, new content) must leave the cache once, or the browser keeps the old copy forever
// (the step-4 combat clips did not show: the cached Lon.glb had no Parry_Deflect). Each tag is applied once per browser; when you
// rebuild GLBs again, add a NEW tag with the changed paths (relative to the outputs/ folder). Only the listed files are downloaded again.
const STALE = {
  'd-clips-2026-12-09': ['game/models/main/Don.glb', 'game/models/main/Lon.glb', 'game/models/main/Nhon.glb', 'game/models/main/Chon_P1.glb',
    'game/models/main/Chon_P2.glb', 'game/models/main/Leon.glb', 'game/maps/bosses/UALg1.glb', 'game/maps/bosses/UALg2.glb'],
  // [D 09/12] step 4b: Mixamo Sword and Shield clips (MX_*) added to the 6 main models and the enemy library
  'd-mixamo-2026-12-09': ['game/models/main/Don.glb', 'game/models/main/Lon.glb', 'game/models/main/Nhon.glb', 'game/models/main/Chon_P1.glb',
    'game/models/main/Chon_P2.glb', 'game/models/main/Leon.glb', 'game/maps/bosses/UALg2.glb'],
  // [D 09/12] takedown kicks (MX_Kick_Flying / MX_Kick_Front / MX_Kick_Spin) added to the 6 main models
  'd-takedown-2026-12-09': ['game/models/main/Don.glb', 'game/models/main/Lon.glb', 'game/models/main/Nhon.glb', 'game/models/main/Chon_P1.glb',
    'game/models/main/Chon_P2.glb', 'game/models/main/Leon.glb'],
  // [D 09/12] gun soldiers: MX_Gun_Turn / MX_Gun_Peek added to the enemy library
  'd-guns-2026-12-09': ['game/maps/bosses/UALg2.glb'],
};
async function dropStale() {
  const cache = await caches.open(ASSET_CACHE);
  for (const tag in STALE) {
    const mark = new URL('__stale__/' + tag, self.registration.scope).toString();
    if (await cache.match(mark)) continue;
    await Promise.all(STALE[tag].map(p => cache.delete(new URL(p, self.registration.scope).toString())));
    await cache.put(mark, new Response('1'));
  }
}

self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('donlon-') && k !== ASSET_CACHE && k !== CODE_CACHE).map(k => caches.delete(k))))
    .then(() => dropStale().catch(() => { })).then(() => self.clients.claim()));
});

async function rangeFromCache(req, full) {
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || ''); if (!m) return full;
  const buf = await full.arrayBuffer(), len = buf.byteLength;
  let start = m[1] === '' ? Math.max(0, len - (+m[2])) : +m[1], end = m[1] !== '' && m[2] !== '' ? Math.min(+m[2], len - 1) : len - 1;
  if (start >= len) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + len } });
  return new Response(buf.slice(start, end + 1), { status: 206, headers: { 'Content-Type': full.headers.get('Content-Type') || 'application/octet-stream', 'Content-Range': 'bytes ' + start + '-' + end + '/' + len, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}

async function asset(req) {
  const url = new URL(req.url); url.search = '';
  const key = url.toString(), cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(key);
  if (hit) return req.headers.has('range') ? rangeFromCache(req, hit) : hit;
  if (req.headers.has('range')) {
    // audio streaming: answer this range from the network, and fetch the whole file once in the background for next time
    fetch(key).then(r => { if (r.ok && r.status === 200) cache.put(key, r); }).catch(() => { });
    return fetch(req);
  }
  const res = await fetch(req);
  if (res.ok && res.status === 200) cache.put(key, res.clone()).catch(() => { });
  return res;
}

async function code(req) {
  const cache = await caches.open(CODE_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok && res.status === 200) cache.put(req, res.clone()).catch(() => { });
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (ASSET_RE.test(url.pathname) || /three\.min\.js$/.test(url.pathname)) e.respondWith(asset(req));
  else if (/\.(html?|js|json|css)$/i.test(url.pathname) || url.pathname.endsWith('/')) e.respondWith(code(req));
});
