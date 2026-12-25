/* Rupee Rush: safe storage on the device, and sending to the sheet. An expense leaves the queue only after it is found in the sheet. */
(function (root) {
 'use strict';
 var Core = root.Core, DB = 'rupee-rush', MIRROR = 'rr-queue', dbp;

 /* ---------- device storage ---------- */
 function open() {
   if (!dbp) dbp = new Promise(function (ok, no) {
     var r = indexedDB.open(DB, 1);
     r.onupgradeneeded = function () { r.result.createObjectStore('kv'); r.result.createObjectStore('queue', { keyPath: 'id' }); };
     r.onsuccess = function () { ok(r.result); }; r.onerror = function () { dbp = null; no(r.error); };
   });
   return dbp;
 }
 function tx(store, mode, work) {
   return open().then(function (db) {
     return new Promise(function (ok, no) {
       var t = db.transaction(store, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined), req = work(t.objectStore(store));
       t.oncomplete = function () { ok(req && req.result); }; t.onerror = t.onabort = function () { no(t.error); };
     });
   });
 }
 var kvGet = function (k) { return tx('kv', 'readonly', function (s) { return s.get(k); }); };
 var kvSet = function (k, v) { return tx('kv', 'readwrite', function (s) { return s.put(v, k); }); };

 // A second copy of the queue in localStorage, in case one of the two stores fails.
 function mirrorRead() { try { return JSON.parse(localStorage.getItem(MIRROR)) || []; } catch (e) { return []; } }
 function mirrorWrite(list) { try { localStorage.setItem(MIRROR, JSON.stringify(list)); return true; } catch (e) { return false; } }
 async function queueAll() {
   var a = [], b = mirrorRead();
   try { a = await tx('queue', 'readonly', function (s) { return s.getAll(); }); } catch (e) { return b; }
   b.forEach(function (x) { if (!a.some(function (y) { return y.id === x.id; })) a.push(x); });
   return a.sort(function (x, y) { return x.at - y.at; });
 }
 async function queuePut(item) {
   var list = mirrorRead().filter(function (x) { return x.id !== item.id; }).concat([item]), second = mirrorWrite(list);
   try { await tx('queue', 'readwrite', function (s) { return s.put(item); }); } catch (e) { if (!second) throw new Error('This device could not store the expense. Free some space and try again.'); }
 }
 async function queueRemove(id) {
   mirrorWrite(mirrorRead().filter(function (x) { return x.id !== id; }));
   try { await tx('queue', 'readwrite', function (s) { return s.delete(id); }); } catch (e) {}
 }

 /* ---------- talking to Google ---------- */
 var LATE = 15000, GIVE_UP = 45000;
 var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

 function problem(code, text) { var e = new Error(text); e.code = code; return e; }

 async function request(url, opts, ms) {
   var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms || GIVE_UP);
   try { return await fetch(url, Object.assign({ signal: c.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }, opts)); }
   catch (e) { throw problem(c.signal.aborted ? 'SLOW' : 'NETWORK', c.signal.aborted ? 'Google took too long to answer.' : 'No connection to Google right now.'); }
   finally { clearTimeout(t); }
 }

 var SCRIPT_URL = /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;
 var ERRORS = {
   BAD_TOKEN: 'The token is wrong. In your sheet open Rupee Rush > Show my token, then paste it in Settings.',
   BUSY: 'Your sheet is busy. Trying again shortly.',
   SCRIPT_ERROR: 'The script in your sheet reported an error.'
 };

 async function callScript(cfg, action, entries) {
   if (!SCRIPT_URL.test(cfg.url || '')) throw problem('SETUP', 'The web app address is not right. It should start with https://script.google.com and end with /exec.');
   var res = await request(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: cfg.token, action: action, entries: entries }) });
   var text = await res.text(), data;
   try { data = JSON.parse(text); } catch (e) { throw problem('NOT_JSON', 'Google answered with a page, not data. Check that the web app is deployed with access set to "Anyone".'); }
   if (!data.ok) throw problem(data.error, (ERRORS[data.error] || 'Your sheet refused the request.') + (data.detail ? ' (' + data.detail + ')' : ''));
   return data;
 }

 async function postForm(form, entry) {
   // The browser is not allowed to read Google's reply, so this only means "sent", never "saved".
   await request(form.action, { method: 'POST', mode: 'no-cors', body: Core.formBody(form, entry) }, 20000);
 }

 async function readPublic(cfg) {
   var m = String(cfg.sheet || '').match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
   if (!m) throw problem('SETUP', 'The sheet link is not right. It should start with https://docs.google.com/spreadsheets/');
   var tab = async function (name) {
     var r = await request('https://docs.google.com/spreadsheets/d/' + m[1] + '/gviz/tq?tqx=out:json&headers=1&sheet=' + encodeURIComponent(name) + '&_=' + Date.now());
     return Core.gvizTable(await r.text());
   };
   var t = await Promise.all([tab('Expense Log'), tab('Spending Limits'), tab('Setup'), tab('Form responses 1').catch(function () { return null; })]);
   return Core.stateFromTables({ log: t[0], limits: t[1], setup: t[2], form: t[3] });
 }

 function read(cfg) { return cfg.mode === 'form' ? readPublic(cfg) : callScript(cfg, 'state'); }

 /* ---------- the sync engine ---------- */
 function Engine(hooks) { this.h = hooks; this.busy = false; this.again = false; this.tries = 0; this.timer = null; }

 Engine.prototype.sync = async function () {
   if (this.busy) { this.again = true; return; }
   this.busy = true; clearTimeout(this.timer);
   try {
     do { this.again = false; await this.once(); } while (this.again);
   } finally { this.busy = false; this.h.idle(); }
 };

 Engine.prototype.once = async function () {
   var self = this, h = this.h, cfg = await kvGet('config'), items = await queueAll();
   if (!cfg) return;
   if (!navigator.onLine) { h.offline(items); return; }
   h.sending(items);
   var late = setTimeout(function () { if (items.length) h.late(items); }, LATE);
   try {
     var state = cfg.mode === 'form' ? await this.viaForm(cfg, items) : await callScript(cfg, items.length ? 'add' : 'state', items.slice(0, 50).map(wire));
     var left = await this.settle(state, items);
     this.tries = left.length ? this.tries + 1 : 0;
     if (left.length) h.failed(left, left[0].error); else if (items.length > 50) this.again = true;
     h.state(state);
     if (left.length) this.later();
   } catch (e) {
     this.tries++;
     for (var i = 0; i < items.length; i++) { items[i].error = e.message; }
     if (cfg.mode !== 'form' && items.length && this.tries >= 2 && e.code !== 'NETWORK') await this.backup(cfg, items);
     h.failed(items, e.message, e.code);
     this.later();
   } finally { clearTimeout(late); }
 };

 var wire = function (x) { return { id: x.id, amount: x.amount, category: x.category, subcategory: x.sub, payment: x.pay, notes: x.notes, date: x.when.slice(0, 10), time: x.when.slice(11, 16) }; };

 /** Only an entry whose ID is really in the rows read back from the sheet leaves the queue. */
 Engine.prototype.settle = async function (state, items) {
   var found = {}, left = [], why = {};
   state.entries.forEach(function (r) { found[r[0]] = r; });
   (state.rejected || []).forEach(function (r) { why[r.id] = r.why; });
   for (var i = 0; i < items.length; i++) {
     var x = items[i];
     if (found[x.id]) { await queueRemove(x.id); this.h.confirmed(x, Core.entryFromRow(found[x.id])); }
     else if (i < 50) { x.error = why[x.id] ? 'Your sheet refused it: ' + why[x.id] + '.' : 'It was sent, but it is not in your sheet yet.'; left.push(x); }
   }
   return left;
 };

 Engine.prototype.form = async function (cfg) {
   var link = cfg.form, last = await kvGet('state');
   if (!last) return null;
   var model = Core.buildModel(last), f = Core.parsePrefilled(link || model.prefilled, model);
   return f.ok ? f : null;
 };

 /** The script failed twice: also send through the Google Form. The ID in the notes stops a second copy. */
 Engine.prototype.backup = async function (cfg, items) {
   var form = await this.form(cfg);
   if (!form) return;
   for (var i = 0; i < items.length; i++) {
     if (items[i].formSent) continue;
     try { await postForm(form, items[i]); items[i].formSent = Date.now(); await queuePut(items[i]); } catch (e) { return; }
   }
 };

 /** Plan B: Google Form in, shared sheet out. */
 Engine.prototype.viaForm = async function (cfg, items) {
   var state = null, start = Date.now(), form;
   if (items.length) {
     form = await this.form(cfg);
     if (!form) throw problem('SETUP', 'The pre-filled form link is missing or incomplete. Check it in Settings.');
     for (var i = 0; i < items.length; i++) {
       if (items[i].formSent && Date.now() - items[i].formSent < 120000) continue;
       await postForm(form, items[i]); items[i].formSent = Date.now(); await queuePut(items[i]);
     }
     await wait(1500);
   }
   for (;;) {
     state = await readPublic(cfg);
     var ids = state.entries.map(function (r) { return r[0]; });
     if (items.every(function (x) { return ids.indexOf(x.id) >= 0; }) || Date.now() - start > LATE) return state;
     await wait(2500);
   }
 };

 Engine.prototype.later = function () {
   var self = this, s = [5, 15, 30, 60, 120, 300][Math.min(this.tries, 5)];
   clearTimeout(this.timer); this.timer = setTimeout(function () { self.sync(); }, s * 1000);
 };

 root.Store = { kvGet: kvGet, kvSet: kvSet, queueAll: queueAll, queuePut: queuePut, queueRemove: queueRemove, read: read, Engine: Engine, SCRIPT_URL: SCRIPT_URL };
})(self);
 