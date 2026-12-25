/* Rupee Rush: all the money, date and name logic. No screen code here, so it can be tested on its own. */
(function (root, factory) {
 if (typeof module === 'object' && module.exports) module.exports = factory();
 else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
 'use strict';

 var pad = function (n) { return ('0' + n).slice(-2); };
 var paise = function (n) { return Math.round((Number(n) || 0) * 100); };

 /* ---------- names ---------- */

 /** Compare names while ignoring emoji, case, "and"/"&" and extra spaces. */
 function key(s) {
   return String(s == null ? '' : s).normalize('NFKD').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
 }

 function matchCategory(name, model) {
   var k = key(name);
   if (!k) return null;
   var hit = model.categories.find(function (c) { return key(c.name) === k; });
   if (hit) return hit;
   var alias = (model.aliases || []).find(function (a) { return key(a[0]) === k; });
   if (!alias) return null;
   return model.categories.find(function (c) { return key(c.name) === key(alias[1]); }) || null;
 }

 function matchSub(category, name) {
   var k = key(name);
   return (k && category && category.subs.find(function (s) { return key(s.name) === k; })) || null;
 }

 /* ---------- amounts, dates and times ---------- */

 function parseAmount(v) {
   if (typeof v === 'number') return isFinite(v) ? paise(v) / 100 : 0;
   var t = String(v == null ? '' : v).replace(/[₹,\s]|rs\.?|inr/gi, '');
   var n = Number(t);
   return t !== '' && isFinite(n) ? paise(n) / 100 : 0;
 }

 /** Time from "14:30", "2:30:00 pm", [14,30,0,0] or a date value. Returns "HH:mm" or "". */
 function parseTime(v) {
   if (Array.isArray(v)) return v.length >= 2 && v[0] < 24 && v[1] < 60 ? pad(v[0]) + ':' + pad(v[1]) : '';
   if (v instanceof Date) return isNaN(v) ? '' : pad(v.getHours()) + ':' + pad(v.getMinutes());
   var s = String(v == null ? '' : v), g = s.match(/^Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+)(?:,(\d+))?)?\)$/);
   if (g) return g[4] === undefined ? '' : pad(g[4]) + ':' + pad(g[5]);
   var m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?\s*(?:([ap])\.?m\.?)?/i);
   if (!m) return '';
   var h = Number(m[1]);
   if (m[3]) h = h % 12 + (/p/i.test(m[3]) ? 12 : 0);
   return h < 24 && Number(m[2]) < 60 ? pad(h) + ':' + m[2] : '';
 }

 function realDay(y, m, d) {
   var t = new Date(Date.UTC(y, m - 1, d));
   return y >= 2000 && y <= 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? y + '-' + pad(m) + '-' + pad(d) : '';
 }

 /** Day from dd/mm/yyyy text, yyyy-mm-dd, Google's Date(y,m,d,...) or a date value. Returns "yyyy-mm-dd" or "". */
 function parseDay(v) {
   if (v instanceof Date) return isNaN(v) ? '' : realDay(v.getFullYear(), v.getMonth() + 1, v.getDate());
   var s = String(v == null ? '' : v).trim(), m;
   if ((m = s.match(/^Date\((\d+),(\d+),(\d+)/))) return realDay(+m[1], +m[2] + 1, +m[3]); // Google counts months from 0
   if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return realDay(+m[1], +m[2], +m[3]);
   if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/))) return realDay(+m[3], +m[2], +m[1]);
   return '';
 }

 /** The moment an expense belongs to: its chosen date and time first, the form's timestamp only as a last resort. */
 function parseWhen(date, time, stamp) {
   var day = parseDay(date), t;
   if (day) t = parseTime(time) || parseTime(date);
   else { day = parseDay(stamp); t = parseTime(time) || parseTime(stamp); }
   return day ? day + 'T' + (t || '12:00') : '';
 }

 var monthOf = function (when) { return String(when || '').slice(0, 7); };
 function shiftMonth(month, by) {
   var y = +month.slice(0, 4), m = +month.slice(5, 7) - 1 + by, d = new Date(Date.UTC(y, m, 1));
   return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1);
 }
 function daysIn(month) { return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate(); }

 /* ---------- the sheet, turned into a model ---------- */

 function buildModel(state) {
   var cats = [], byKey = {}, setup = {}, set = state.settings || {};
   (state.setup || []).forEach(function (s) { setup[key(s[0])] = s; });
   (state.limits || []).forEach(function (r) {
     var k = key(r[0]), name = String(r[0] || '').trim(), sub = String(r[1] || '').trim();
     if (!k || !sub) return;
     if (!byKey[k]) {
       var s = setup[k] || [];
       byKey[k] = { name: name, icon: s[1] || '🏷️', color: /^#[0-9a-f]{6}$/i.test(s[2] || '') ? s[2] : '#6B7280', fixed: !!s[3], limit: 0, subs: [] };
       cats.push(byKey[k]);
     }
     var lim = Math.max(0, parseAmount(r[2]));
     byKey[k].subs.push({ name: sub, limit: lim });
     byKey[k].limit = (paise(byKey[k].limit) + paise(lim)) / 100;
   });
   var days = Number(set['Days used for daily limit']), warn = Number(set['Warn at (0.8 = 80%)']);
   return {
     categories: cats, payments: state.payments || [], aliases: state.aliases || [],
     days: days > 0 ? days : 30, warn: warn > 0 && warn <= 1 ? warn : 0.8,
     prefilled: set['Pre-filled form link'] || ''
   };
 }

 /** Same rule as the sheet: exactly on the limit is NEAR, one paisa more is OVER. */
 function status(spent, limit, warn) {
   if (!(paise(limit) > 0)) return 'NO LIMIT';
   if (paise(spent) > paise(limit)) return 'OVER LIMIT';
   return paise(spent) >= Math.round(paise(limit) * (warn || 0.8)) ? 'NEAR LIMIT' : 'OK';
 }

 var NO_SUB = 'No sub-category';

 function monthView(model, entries, month, today) {
   var v = { month: month, spent: 0, count: 0, limit: 0, fixed: 0, rows: [] };
   var cats = model.categories.map(function (c) {
     v.limit += paise(c.limit); if (c.fixed) v.fixed += paise(c.limit);
     return { name: c.name, icon: c.icon, color: c.color, fixed: c.fixed, limit: c.limit, p: 0, count: 0, subs: c.subs.map(function (s) { return { name: s.name, limit: s.limit, p: 0, count: 0 }; }) };
   });
   var other = null;
   entries.forEach(function (e) {
     if (monthOf(e.when) !== month) return;
     var real = matchCategory(e.category, model), p = paise(e.amount), cat = real ? cats[model.categories.indexOf(real)] : null;
     if (!cat) cat = other = other || { name: 'Not in your limits', icon: '❓', color: '#6B7280', fixed: false, limit: 0, p: 0, count: 0, subs: [] };
     var label = String(e.sub || '').trim() || NO_SUB, sub = cat.subs.find(function (s) { return key(s.name) === key(label); });
     if (!sub) cat.subs.push(sub = { name: label, limit: 0, p: 0, count: 0, extra: true });
     cat.p += p; cat.count++; sub.p += p; sub.count++; v.spent += p; v.count++;
     v.rows.push(Object.assign({}, e, { n: v.rows.length, category: cat.name, icon: cat.icon, color: cat.color, sub: sub.name }));
   });
   if (other) cats.push(other);
   var done = function (o) {
     o.spent = o.p / 100; o.left = (paise(o.limit) - o.p) / 100; o.used = o.limit > 0 ? o.spent / o.limit : null;
     o.status = status(o.spent, o.limit, model.warn); delete o.p;
   };
   cats.forEach(function (c) { done(c); c.subs.forEach(done); });
   var cur = monthOf(today);
   v.days = month === cur ? +today.slice(8, 10) : daysIn(month);
   v.left = month === cur ? daysIn(month) - v.days : 0;
   v.balance = (v.limit - v.spent) / 100;
   v.daily = v.limit / 100 / model.days;
   v.dailyFree = (v.limit - v.fixed) / 100 / model.days;
   v.hasFixed = v.fixed > 0;
   v.average = v.spent / 100 / v.days;
   v.limit /= 100; v.spent /= 100; v.fixed /= 100;
   v.cats = cats;
   v.rows.sort(function (a, b) { return a.when < b.when ? 1 : a.when > b.when ? -1 : b.n - a.n; }); // same minute: the later one first
   return v;
 }

 /** What this expense would do to its category and sub-category. Used before saving. */
 function checkEntry(model, entries, entry, today) {
   var month = monthOf(entry.when), before = monthView(model, entries, month, today), after = monthView(model, entries.concat([entry]), month, today);
   var cat = matchCategory(entry.category, model), out = { over: [], events: [] };
   if (!cat) return out;
   var find = function (v) { return v.cats.find(function (c) { return c.name === cat.name; }); };
   var b = find(before), a = find(after), sb = b.subs.find(function (s) { return key(s.name) === key(entry.sub); }), sa = a.subs.find(function (s) { return key(s.name) === key(entry.sub); });
   [[a, b, 'category'], [sa, sb, 'sub-category']].forEach(function (x) {
     if (!x[0]) return;
     if (x[0].status === 'OVER LIMIT') out.over.push({ kind: x[2], name: x[0].name, by: -x[0].left, limit: x[0].limit, already: !!x[1] && x[1].status === 'OVER LIMIT' });
   });
   if (a.status !== b.status && (a.status === 'NEAR LIMIT' || a.status === 'OVER LIMIT')) out.events.push({ type: a.status, cat: a });
   return out;
 }

 /** Categories well behind the pace of the month, so there is money that could be saved. */
 function savingTips(view) {
   var whole = daysIn(view.month), pace = view.days / whole;
   if (view.days < 10 || view.count < 5) return []; // too little to judge by
   return view.cats.filter(function (c) { return !c.fixed && c.limit >= 100 && c.used < pace - 0.25; })
     .map(function (c) { return { name: c.name, icon: c.icon, spare: Math.floor(c.limit * pace - c.spent) }; })
     .filter(function (t) { return t.spare >= 50; })
     .sort(function (a, b) { return b.spare - a.spare; });
 }

 /* ---------- Google Form ---------- */

 /** Reads every entry ID out of a pre-filled link by looking at what each one was filled with. Nothing is guessed. */
 function parsePrefilled(link, model) {
   var u;
   try { u = new URL(String(link).trim()); } catch (e) { return { ok: false, missing: ['a valid link'] }; }
   if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com' || !/^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform$/.test(u.pathname)) return { ok: false, missing: ['a pre-filled Google Form link'] };
   var ids = {}, rest = [], parts = {};
   var isPay = function (v) { return (model.payments || []).some(function (p) { return key(p) === key(v); }); };
   var isSub = function (v) { return model.categories.some(function (c) { return matchSub(c, v); }); };
   u.searchParams.forEach(function (v, k) {
     var m = k.match(/^entry\.(\d+)(?:_(year|month|day|hour|minute))?$/);
     if (!m) return;
     if (m[2]) { (parts[m[1]] = parts[m[1]] || {})[m[2]] = 1; return; }
     if (!ids.date && /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2})?$/.test(v)) { ids.date = m[1]; ids.dateHasTime = v.length > 10; }
     else if (!ids.time && /^\d{2}:\d{2}$/.test(v)) ids.time = m[1];
     else if (!ids.amount && /^\d+(\.\d+)?$/.test(v)) ids.amount = m[1];
     else if (!ids.category && matchCategory(v, model)) ids.category = m[1];
     else if (!ids.payment && isPay(v)) ids.payment = m[1];
     else if (!ids.sub && isSub(v)) ids.sub = m[1];
     else rest.push(m[1]);
   });
   Object.keys(parts).forEach(function (id) {
     if (parts[id].year) { ids.date = id; ids.dateHasTime = !!parts[id].hour; } else if (parts[id].hour) ids.time = id;
   });
   if (rest.length === 1) ids.notes = rest[0];
   var missing = ['amount', 'category', 'sub', 'payment', 'notes', 'date'].filter(function (f) { return !ids[f]; });
   if (!ids.time && !ids.dateHasTime) missing.push('time');
   return { ok: !missing.length, missing: missing, ids: ids, action: u.origin + u.pathname.replace(/viewform$/, 'formResponse') };
 }

 /** The fields a Google Form accepts. A date question needs its parts sent separately. */
 function formBody(form, entry) {
   var b = new URLSearchParams(), i = form.ids, d = entry.when.slice(0, 10).split('-'), t = entry.when.slice(11).split(':');
   b.set('entry.' + i.amount, String(entry.amount));
   b.set('entry.' + i.category, entry.category);
   b.set('entry.' + i.sub, entry.sub);
   b.set('entry.' + i.payment, entry.pay);
   b.set('entry.' + i.notes, ((entry.notes || '') + ' [#' + entry.id + ']').trim());
   b.set('entry.' + i.date + '_year', d[0]);
   b.set('entry.' + i.date + '_month', String(+d[1]));
   b.set('entry.' + i.date + '_day', String(+d[2]));
   var timeId = i.dateHasTime ? i.date : i.time;
   b.set('entry.' + timeId + '_hour', String(+t[0]));
   b.set('entry.' + timeId + '_minute', String(+t[1]));
   b.set('fvv', '1');
   b.set('pageHistory', '0');
   return b;
 }

 /* ---------- reading a shared sheet without the script (plan B) ---------- */

 function gvizTable(text) {
   var a = text.indexOf('{'), b = text.lastIndexOf('}');
   if (a < 0 || b < a) throw new Error('Google did not send the sheet. Check that link sharing is on.');
   var j = JSON.parse(text.slice(a, b + 1));
   if (j.status === 'error') throw new Error((j.errors && j.errors[0] && (j.errors[0].detailed_message || j.errors[0].message)) || 'Google could not read that tab.');
   var val = function (c) { return !c || c.v == null ? '' : c.v; };
   return { labels: j.table.cols.map(function (c) { return c.label || ''; }), rows: j.table.rows.map(function (r) { return r.c.map(val); }) };
 }

 function stateFromTables(t) {
   var log = [], seen = {};
   var cell = function (table, row, name) { var i = table.labels.findIndex(function (l) { return key(l) === key(name); }); return i < 0 ? '' : row[i]; };
   t.log.rows.forEach(function (r, i) {
     var id = String(r[8] || 'row-' + (i + 2));
     if (r[0] === '' && r[1] === '') return;
     seen[id] = 1;
     log.push([id, parseWhen(r[0], '', ''), parseAmount(r[1]), String(r[2]), String(r[3]), String(r[4]), String(r[5]), i + 2]);
   });
   ((t.form && t.form.rows) || []).forEach(function (r, i) {
     if (cell(t.form, r, 'Imported') !== '') return;
     var notes = String(cell(t.form, r, 'Notes')), tag = notes.match(/\s*\[#([A-Za-z0-9-]{6,40})\]\s*$/), id = tag ? tag[1] : 'form-' + (i + 2), amount = parseAmount(cell(t.form, r, 'Amount'));
     if (seen[id] || !(amount > 0)) return;
     seen[id] = 1;
     log.push([id, parseWhen(cell(t.form, r, 'Date'), cell(t.form, r, 'Time'), cell(t.form, r, 'Timestamp')), amount, String(cell(t.form, r, 'Main Category')), String(cell(t.form, r, 'Subcategory')), String(cell(t.form, r, 'Payment Method')), tag ? notes.replace(tag[0], '') : notes, i + 2, 'form']);
   });
   var out = { ok: true, limits: [], setup: [], payments: [], aliases: [], settings: {}, entries: log };
   t.limits.rows.forEach(function (r) { if (r[0] && r[1]) out.limits.push([r[0], r[1], r[2]]); });
   t.setup.rows.forEach(function (r) {
     if (r[0]) out.setup.push([String(r[0]), String(r[1]), String(r[2]), /^y/i.test(String(r[3]))]);
     if (r[5]) out.payments.push(String(r[5]));
     if (r[7]) out.settings[String(r[7])] = r[8];
     if (r[10] && r[11]) out.aliases.push([String(r[10]), String(r[11])]);
   });
   return out;
 }

 var entryFromRow = function (r) { return { id: r[0], when: r[1], amount: Number(r[2]) || 0, category: r[3], sub: r[4], pay: r[5], notes: r[6], row: r[7], tab: r[8] === 'form' ? 'Form responses 1' : 'Expense Log' }; };

 /* ---------- downloads ---------- */

 var HEAD = ['Date', 'Time', 'Amount', 'Main Category', 'Subcategory', 'Payment Method', 'Notes', 'Saved'];
 var ddmm = function (when) { return when.slice(8, 10) + '/' + when.slice(5, 7) + '/' + when.slice(0, 4); };
 var plain = function (s) { s = String(s == null ? '' : s); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
 function exportRows(view) {
   return view.rows.slice().reverse().map(function (e) { return [ddmm(e.when), e.when.slice(11, 16), e.amount, plain(e.category), plain(e.sub), plain(e.pay), plain(e.notes), e.queued ? 'Only on this phone' : 'In your sheet']; });
 }
 function toCsv(view) {
   var q = function (c) { c = String(c); return /[",\r\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; };
   return '\uFEFF' + [HEAD].concat(exportRows(view)).map(function (r) { return r.map(q).join(','); }).join('\r\n') + '\r\n';
 }
 /** Three Excel tabs as plain rows; app.js hands them to SheetJS. */
 function toSheets(view) {
   var sum = [['Rupee Rush', view.month], [], ['Total limit', view.limit], ['Spent', view.spent], ['Bank balance', view.balance], ['Daily limit', Math.round(view.daily * 100) / 100], ['Average per day', Math.round(view.average * 100) / 100], ['Transactions', view.count], [], ['Main Category', 'Limit', 'Spent', 'Left', 'Used', 'Status']];
   view.cats.forEach(function (c) { sum.push([plain(c.name), c.limit, c.spent, c.left, c.used == null ? '' : Math.round(c.used * 1000) / 1000, c.status]); });
   var subs = [['Main Category', 'Subcategory', 'Limit', 'Spent', 'Left', 'Status']];
   view.cats.forEach(function (c) { c.subs.forEach(function (s) { subs.push([plain(c.name), plain(s.name), s.limit, s.spent, s.left, s.status]); }); });
   return { Summary: sum, Expenses: [HEAD].concat(exportRows(view)), 'Sub-categories': subs };
 }

 function rupees(n, noPaise) {
   var neg = n < 0, a = Math.abs(n), whole = noPaise || paise(a) % 100 === 0;
   return (neg ? '−' : '') + '₹' + a.toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
 }

 function newId() {
   var a = new Uint8Array(8); crypto.getRandomValues(a);
   return 'a' + Date.now().toString(36) + '-' + Array.from(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
 }

 return {
   key: key, matchCategory: matchCategory, matchSub: matchSub, parseAmount: parseAmount, parseTime: parseTime, parseDay: parseDay, parseWhen: parseWhen,
   monthOf: monthOf, shiftMonth: shiftMonth, daysIn: daysIn, buildModel: buildModel, status: status, monthView: monthView, checkEntry: checkEntry, savingTips: savingTips,
   parsePrefilled: parsePrefilled, formBody: formBody, gvizTable: gvizTable, stateFromTables: stateFromTables, entryFromRow: entryFromRow,
   toCsv: toCsv, toSheets: toSheets, rupees: rupees, newId: newId, NO_SUB: NO_SUB
 };
});
 
