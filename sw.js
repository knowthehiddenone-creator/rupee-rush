/* Rupee Rush service worker: opens the app with no internet, and sends waiting expenses in the background where the phone allows it. */
'use strict';
var VERSION = '1.2.0'; // change this number whenever any file in this folder changes
var CACHE = 'rupee-rush-' + VERSION, LIBS = 'rupee-rush-libs';
var FILES = ['./', 'index.html', 'app.css', 'core.js', 'store.js', 'xlsx-lite.js', 'app.js', 'sample.json', 'guide.html', 'guide.css', 'guide.js', 'setup-script.txt', 'manifest.webmanifest'];
var ICONS = ['icon.svg', 'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png']; // the app still works offline if one is missing

self.addEventListener('install', function (e) {
 e.waitUntil(caches.open(CACHE).then(function (c) {
   return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })).then(function () { return Promise.all(ICONS.map(function (f) { return c.add(f).catch(function () {}); })); });
 }));
});
self.addEventListener('activate', function (e) {
 e.waitUntil(caches.keys().then(function (keys) {
   return Promise.all(keys.filter(function (k) { return k.indexOf('rupee-rush-') === 0 && k !== CACHE && k !== LIBS; }).map(function (k) { return caches.delete(k); }));
 }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'update-now') self.skipWaiting(); });

self.addEventListener('fetch', function (e) {
 var u = new URL(e.request.url);
 if (e.request.method !== 'GET') return;
 if (u.origin === location.origin) {
   e.respondWith(caches.open(CACHE).then(function (c) {
     return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
       return hit || fetch(e.request).catch(function (err) { if (e.request.mode === 'navigate') return c.match('index.html'); throw err; });
     });
   }));
 } else if (['https://cdn.sheetjs.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'].indexOf(u.origin) >= 0) { // pinned Excel maker and the heading font: keep a copy for offline use
   e.respondWith(caches.open(LIBS).then(function (c) {
     return c.match(e.request.url).then(function (hit) {
       return hit || fetch(e.request).then(function (r) { if (r.ok) c.put(e.request.url, r.clone()); return r; });
     });
   }));
 }
});

/* Android and desktop Chrome/Edge: send while the app is closed. iPhone does not support this; there it sends when the app opens. */
function db(work, mode, store) {
 return new Promise(function (ok, no) {
   var r = indexedDB.open('rupee-rush', 1);
   r.onerror = function () { no(r.error); };
   r.onupgradeneeded = function () { r.transaction.abort(); };
   r.onsuccess = function () {
     var t = r.result.transaction(store, mode), q = work(t.objectStore(store));
     t.oncomplete = function () { r.result.close(); ok(q && q.result); }; t.onerror = function () { r.result.close(); no(t.error); };
   };
 });
}
self.addEventListener('sync', function (e) {
 if (e.tag !== 'send-expenses') return;
 e.waitUntil((async function () {
   var open = await self.clients.matchAll({ type: 'window' });
   if (open.length) { open.forEach(function (c) { c.postMessage('sync-now'); }); return; }
   var cfg = await db(function (s) { return s.get('config'); }, 'readonly', 'kv'), items = await db(function (s) { return s.getAll(); }, 'readonly', 'queue');
   if (!cfg || cfg.mode === 'form' || !items.length) return;
   var res = await fetch(cfg.url, {
     method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
     body: JSON.stringify({ token: cfg.token, action: 'add', entries: items.slice(0, 50).map(function (x) { return { id: x.id, amount: x.amount, category: x.category, subcategory: x.sub, payment: x.pay, notes: x.notes, date: x.when.slice(0, 10), time: x.when.slice(11, 16) }; }) })
   });
   var data = await res.json();
   if (!data.ok) throw new Error(data.error);
   // The app re-reads the sheet and clears the queue when it next opens. The IDs stop any second copy.
 })());
});
 
