/* Rupee Rush: screens and interaction. */
(function () {
 'use strict';
 var C = window.Core, D = window.Store, $ = function (id) { return document.getElementById(id); };
 var XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
 var VIEWS = ['board', 'pay', 'deeds', 'log', 'settings'];
 var calm = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width:1000px)');

 var S = { raw: null, model: null, entries: [], queue: [], cfg: null, demo: false, month: '', view: 'board', filter: '', token: 0, receipt: null, problem: '', readAt: 0, form: null, moving: null, hold: false };

 /* ---------- helpers ---------- */
 function h(tag, props) {
   var e = document.createElement(tag), kids = Array.prototype.slice.call(arguments, 2);
   Object.keys(props || {}).forEach(function (k) {
     var v = props[k];
     if (v == null || v === false) return;
     if (k === 'class') e.className = v;
     else if (k === 'css') Object.keys(v).forEach(function (n) { e.style.setProperty(n, v[n]); });
     else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
     else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v;
     else e.setAttribute(k, v === true ? '' : v);
   });
   kids.flat(3).forEach(function (c) { if (c != null && c !== false) e.append(c.nodeType ? c : String(c)); });
   return e;
 }
 function svg(id, cls) {
   var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use');
   u.setAttribute('href', '#' + id); s.append(u); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls);
   return s;
 }
 var fill = function (node) { node.replaceChildren.apply(node, Array.prototype.slice.call(arguments, 1).flat(3).filter(Boolean)); };
 var pad = function (n) { return ('0' + n).slice(-2); };
 function nowText() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
 var today = function () { return nowText().slice(0, 10); };
 var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
 var LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
 var monthName = function (m, long) { return (long ? LONG : MON)[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); };
 function dayName(d) {
   if (d === today()) return 'Today';
   return new Date(d + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
 }
 function pref(k, v) { try { if (v === undefined) return localStorage.getItem('rr-' + k) || ''; localStorage.setItem('rr-' + k, v); } catch (e) { return ''; } }
 function onColour(hex) { // ink or white text, whichever is easier to read
   var l = [1, 3, 5].map(function (i) { var c = parseInt(hex.substr(i, 2), 16) / 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); });
   var L = .2126 * l[0] + .7152 * l[1] + .0722 * l[2];
   return 1.05 / (L + .05) > (L + .05) / .0657 ? '#ffffff' : '#16213D';
 }
 function shortName(n) {
   var w = n.split(/\s*(?:&|and)\s*|\s+/i)[0];
   return w.length > 11 ? w.replace(/(ment|tion|sion|ness|ings?|ology|ical)$/i, '\u00AD$1') : w;
 }

 function all() { // sheet rows plus whatever still waits on this phone
   var ids = {}; S.entries.forEach(function (e) { ids[e.id] = 1; });
   return S.entries.concat(S.queue.filter(function (q) { return !ids[q.id]; }).map(function (q) { return Object.assign({ queued: true }, q); }));
 }
 var view = function (m) { return C.monthView(S.model, all(), m || S.month, today()); };

 /* ---------- cards (dialogs) ---------- */
 function card(o) {
   return new Promise(function (done) {
     var d = $('dialog'), result = null, back = document.activeElement;
     if (d.open) d.close();
     var col = o.color || '#FFC61A';
     d.style.setProperty('--c', col); d.style.setProperty('--on', onColour(col));
     var title = h('h2', { id: 'card-title', tabindex: '-1' }, o.title);
     fill(d, h('div', { class: 'head' }, o.svg ? svg(o.svg) : o.icon ? h('i', { 'aria-hidden': 'true' }, o.icon) : null, title),
       h('div', { class: 'body', tabindex: '-1' }, o.body),
       h('div', { class: 'foot' }, (o.actions || [['Close', null, 'main']]).map(function (a) {
         return h('button', { type: 'button', class: 'btn ' + (a[2] || ''), onclick: function () { result = a[1]; d.close(); } }, a[0]);
       })));
     d.setAttribute('aria-labelledby', 'card-title');
     d.onclose = function () { done(result); if (back && back.isConnected) back.focus({ preventScroll: true }); };
     d.onclick = function (e) { if (e.target === d) d.close(); };
     d.showModal(); title.focus();
   });
 }

 function deedCard(name) {
   var v = view(), c = v.cats.find(function (x) { return x.name === name; });
   if (!c) return;
   var subs = c.subs.slice().sort(function (a, b) { return (b.limit > 0) - (a.limit > 0) || b.spent - a.spent || b.limit - a.limit; });
   var busy = subs.filter(function (s) { return s.limit > 0 || s.spent > 0; }), quiet = subs.filter(function (s) { return !(s.limit > 0 || s.spent > 0); });
   card({
     title: c.name, icon: c.icon, color: c.color,
     body: [
       h('dl', { class: 'three' }, [['Limit', c.limit > 0 ? C.rupees(c.limit) : 'None'], ['Spent', C.rupees(c.spent)], [c.left < 0 && c.limit > 0 ? 'Over by' : 'Left', c.limit > 0 ? C.rupees(Math.abs(c.left)) : '–']].map(function (r) { return h('div', {}, h('dt', {}, r[0]), h('dd', {}, r[1])); })),
       h('p', {}, tag(c.status), ' in ' + monthName(v.month, true)),
       h('ul', { class: 'subs' }, busy.map(function (s) {
         return h('li', {}, h('div', { class: 'l' }, h('b', {}, s.name), h('span', {}, C.rupees(s.spent) + (s.limit > 0 ? ' of ' + C.rupees(s.limit) : ''))),
           s.limit > 0 ? bar(s, c.color) : null,
           h('div', { class: 'm' + (s.status === 'OVER LIMIT' ? ' bad' : '') }, s.limit > 0 ? (s.left < 0 ? 'Over by ' + C.rupees(-s.left) : C.rupees(s.left) + ' left') : 'No limit'));
       })),
       quiet.length ? h('details', {}, h('summary', {}, quiet.length + ' more with no limit and nothing spent'), h('p', { class: 'hint' }, quiet.map(function (s) { return s.name; }).join(', '))) : null
     ],
     actions: [['Close', null], ['Pay here', 'pay', 'main']]
   }).then(function (r) { if (r === 'pay') { S.form = null; go('pay'); setTimeout(function () { pickCategory(c.name); }, 0); } });
 }
 function bar(o, col) {
   var i = h('i'); i.style.width = Math.min(100, (o.used || 0) * 100) + '%';
   return h('div', { class: 'bar' + (o.status === 'OVER LIMIT' ? ' bad' : ''), css: { '--c': col }, 'aria-hidden': 'true' }, i);
 }
 var tag = function (s) { return h('span', { class: 'tag', 'data-s': s }, s); };

 function limitCard(ev, v) {
   var c = v.cats.find(function (x) { return x.name === ev.cat.name; }) || ev.cat, n = v.left;
   if (ev.type === 'OVER LIMIT') return card({
     title: 'Time Out', svg: 'i-stop', color: '#D7263D',
     body: [h('p', {}, h('b', {}, c.icon + ' ' + c.name), ' is over its limit by ', h('b', {}, C.rupees(-c.left)), '.'), h('p', {}, 'You have spent ' + C.rupees(c.spent) + ' of ' + C.rupees(c.limit) + '. Try to spend nothing more here until ' + monthName(C.shiftMonth(v.month, 1), true) + '.')],
     actions: [['Got it', null, 'main']]
   });
   return card({
     title: 'Heads Up', svg: 'i-bell', color: '#FFC61A',
     body: [h('p', {}, h('b', {}, c.icon + ' ' + c.name), ' has used ', h('b', {}, Math.floor(c.used * 100) + '%'), ' of its limit.'), h('p', {}, c.left > 0 ? C.rupees(c.left) + ' is left' + (n > 0 ? ' for ' + n + (n === 1 ? ' day' : ' days') + '. That is about ' + C.rupees(Math.floor(c.left / n), true) + ' a day.' : '.') : 'Nothing is left. The next expense here goes over.')],
     actions: [['Got it', null, 'main']]
   });
 }
 function monthCard() {
   var v = view();
   card({ title: 'New Month', svg: 'i-sun', color: '#BFEBCF', body: [h('p', {}, monthName(S.month, true) + ' started with ', h('b', {}, C.rupees(v.limit)), ' in the bank.'), h('p', {}, v.count ? v.count + (v.count === 1 ? ' expense' : ' expenses') + ' so far, ' + C.rupees(v.spent) + ' in total.' : 'Nothing spent yet.')] });
 }
 function timeoutCard() {
   var bad = view().cats.filter(function (c) { return c.status === 'OVER LIMIT'; });
   card({ title: 'Time Out', svg: 'i-stop', color: '#D7263D', body: bad.length ? h('ul', { class: 'plain' }, bad.map(function (c) { return h('li', {}, h('b', {}, c.icon + ' ' + c.name), ' is over by ' + C.rupees(-c.left)); })) : h('p', {}, 'No category is over its limit in ' + monthName(S.month, true) + '. Keep it that way.') });
 }
 function piggyCard() {
   var v = view(), t = C.savingTips(v);
   card({
     title: 'Piggy Bank', svg: 'i-pot', color: '#F7C9AE',
     body: t.length ? [h('p', {}, 'These are spending slower than the month is passing. You could move the spare money to savings.'), h('ul', { class: 'plain' }, t.map(function (x) { return h('li', {}, h('b', {}, x.icon + ' ' + x.name), ': about ' + C.rupees(x.spare, true) + ' spare'); }))]
       : h('p', {}, v.days < 10 || v.count < 5 ? 'Too early to tell. Saving tips appear from the 10th of the month, once you have added a few expenses.' : 'No spare money to point out in ' + monthName(S.month, true) + '.')
   });
 }

 /* ---------- board ---------- */
 function ring(n) { // positions around the edge, clockwise from the top left
   var rows = Math.max(4, Math.ceil((n + 4) / 2) - 5), out = [], r, c;
   for (c = 1; c <= 5; c++) out.push([1, c]);
   for (r = 2; r <= rows; r++) out.push([r, 5]);
   for (c = 4; c >= 1; c--) out.push([rows, c]);
   for (r = rows - 1; r >= 2; r--) out.push([r, 1]);
   return { rows: rows, cells: out };
 }

 function drawBoard() {
   var v = view(), cats = v.cats, need = cats.length + 3, r = ring(need), cells = r.cells;
   var over = cats.filter(function (c) { return c.status === 'OVER LIMIT'; }).length, tips = C.savingTips(v).length;
   var special = {}; special[0] = ['i-sun', 'New month', monthCard, 0]; special[4] = ['i-stop', 'Time out', timeoutCard, over]; special[4 + r.rows - 1] = ['i-pot', 'Piggy bank', piggyCard, tips];
   var tiles = [], k = 0;
   cells.forEach(function (p, i) {
     var t, sp = special[i];
     if (sp) t = h('button', { type: 'button', class: 'tile special', onclick: sp[2], 'aria-label': sp[1] + (sp[3] ? ', ' + sp[3] + (sp[1] === 'Time out' ? ' over limit' : ' tips') : '') }, svg(sp[0]), h('span', { class: 'nm' }, sp[1]), sp[3] ? h('span', { class: 'badge', 'aria-hidden': 'true' }, sp[3]) : null);
     else if (k < cats.length) {
       var c = cats[k++], f = h('span', { class: 'fill' });
       var pc = c.status === 'NO LIMIT' ? (c.spent ? C.rupees(c.spent, true) : 'No limit') : c.status === 'OVER LIMIT' ? 'OVER' : Math.floor(c.used * 100) + '%';
       f.dataset.to = Math.min(1, c.used || 0);
       t = h('button', { type: 'button', class: 'tile', 'data-s': c.status, 'data-cat': c.name, css: { '--c': c.color }, onclick: function () { deedCard(c.name); },
         'aria-label': c.name + ', ' + C.rupees(c.spent) + ' spent' + (c.limit > 0 ? ' of ' + C.rupees(c.limit) : '') + ', ' + c.status.toLowerCase() },
         h('span', { class: 'band' }), f, h('span', { class: 'ico', 'aria-hidden': 'true' }, c.icon), h('span', { class: 'nm' }, shortName(c.name)), h('span', { class: 'pc' }, pc));
     } else t = h('div', { class: 'tile rest' });
     t.style.gridArea = p[0] + ' / ' + p[1]; t.dataset.i = i; tiles.push(t);
   });
   var m = h('i'); m.style.transform = 'scaleX(' + Math.max(0, Math.min(1, v.limit ? v.balance / v.limit : 0)) + ')';
   var bank = h('div', { class: 'bank' }, h('span', { class: 'lbl' }, 'Bank balance'), h('strong', { class: 'bal' + (v.balance < 0 ? ' neg' : '') }, C.rupees(v.balance, Math.abs(v.balance) >= 100000)),
     h('span', { class: 'meter' + (v.balance < v.limit * .2 ? ' bad' : ''), 'aria-hidden': 'true' }, m), h('span', { class: 'of' }, C.rupees(v.spent) + ' spent of ' + C.rupees(v.limit)));
   bank.style.gridArea = '2 / 2 / ' + r.rows + ' / 5';
   var token = svg('i-rick', 'token');
   var board = h('div', { class: 'board', id: 'c-board' }, tiles, bank, token);
   fill($('board-wrap'), board);
   var set = function () { board.querySelectorAll('.fill').forEach(function (f) { f.style.transform = 'scaleY(' + f.dataset.to + ')'; }); };
   set();
   placeToken();
   fill($('stats'), [['Daily limit', C.rupees(Math.round(v.daily * 100) / 100)], v.hasFixed ? ['Without EMI and savings', C.rupees(Math.round(v.dailyFree * 100) / 100)] : null, ['Average per day', C.rupees(Math.round(v.average * 100) / 100)], ['Expenses', v.count]].filter(Boolean).map(function (x) { return h('div', {}, h('dt', {}, x[0]), h('dd', {}, x[1])); }));
 }

 function spot(i) {
   var b = $('c-board'), t = b && b.querySelector('[data-i="' + i + '"]'), k = b && b.querySelector('.token');
   if (!t) return null;
   var w = k.getBoundingClientRect();
   return [t.offsetLeft + t.offsetWidth - w.width * .86, t.offsetTop - w.height * .5];
 }
 function tokenIndex() {
   var last = view().rows[0], t = last && Array.prototype.find.call($('c-board').querySelectorAll('[data-cat]'), function (x) { return x.dataset.cat === last.category; });
   return t ? +t.dataset.i : 0;
 }
 function placeToken() {
   S.token = S.moving != null ? S.moving : tokenIndex();
   var p = spot(S.token); if (p) $('c-board').querySelector('.token').style.transform = 'translate(' + p[0] + 'px,' + p[1] + 'px)';
 }

 /** Notes fly from the bank to the category while the auto drives round to it. */
 async function payAnimation(catName, from) {
   var b = $('c-board'), t = b && Array.prototype.find.call(b.querySelectorAll('[data-cat]'), function (x) { return x.dataset.cat === catName; });
   if (!t || calm.matches || !b.animate || !b.offsetWidth) return;
   b.scrollIntoView({ block: 'start', behavior: 'instant' }); window.scrollTo(0, 0);
   var n = b.querySelectorAll('[data-i]').length, to = +t.dataset.i, path = [], i = from;
   while (path.length <= n) { path.push(spot(i)); if (i === to) break; i = (i + 1) % n; }
   var k = b.querySelector('.token'), bank = b.querySelector('.bank'), runs = [];
   if (path.length > 1) runs.push(k.animate(path.map(function (p) { return { transform: 'translate(' + p[0] + 'px,' + p[1] + 'px)' }; }), { duration: Math.min(1300, 260 + path.length * 95), easing: 'ease-in-out' }));
   var x0 = bank.offsetLeft + bank.offsetWidth / 2 - 23, y0 = bank.offsetTop + bank.offsetHeight / 2 - 14, x1 = t.offsetLeft + t.offsetWidth / 2 - 23, y1 = t.offsetTop + t.offsetHeight / 2 - 14;
   for (var j = 0; j < 5; j++) {
     var note = svg('i-note', 'fly'); b.append(note);
     var a = note.animate([{ transform: 'translate(' + x0 + 'px,' + y0 + 'px) rotate(0) scale(.6)', opacity: 0 }, { opacity: 1, offset: .2 }, { transform: 'translate(' + (x0 + x1) / 2 + 'px,' + ((y0 + y1) / 2 - 26 + j * 9) + 'px) rotate(' + (j * 24 - 40) + 'deg) scale(1.1)', opacity: 1, offset: .55 }, { transform: 'translate(' + x1 + 'px,' + y1 + 'px) rotate(' + (j * 30 - 60) + 'deg) scale(.5)', opacity: 0 }], { duration: 850, delay: j * 85, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' });
     a.finished.then(function (n) { return function () { n.remove(); }; }(note), function () {});
     runs.push(a);
   }
   await Promise.race([Promise.all(runs.map(function (r) { return r.finished; })).catch(function () {}), new Promise(function (r) { setTimeout(r, 2200); })]);
 }

 /* ---------- deeds ---------- */
 function drawDeeds() {
   var v = view();
   fill($('c-deeds'), h('ul', { class: 'deedlist' }, v.cats.map(function (c) {
     return h('li', {}, h('button', { type: 'button', class: 'deed', css: { '--c': c.color }, onclick: function () { deedCard(c.name); } },
       h('span', { class: 'hd' }, h('i', { 'aria-hidden': 'true' }, c.icon), h('b', {}, c.name), tag(c.status)),
       h('span', { class: 'ft' }, h('span', {}, C.rupees(c.spent) + (c.limit > 0 ? ' of ' + C.rupees(c.limit) : ' spent')), h('span', {}, c.limit > 0 ? (c.left < 0 ? C.rupees(-c.left) + ' over' : C.rupees(c.left) + ' left') : ''))));
   })));
 }

 /* ---------- pay ---------- */
 function blankForm() { return { amount: '', cat: '', sub: '', pay: pref('pay'), notes: '', when: null, errors: {} }; }

 function pickCategory(name) { S.form = S.form || blankForm(); S.form.cat = name; S.form.sub = ''; drawPay(); var s = document.querySelector('#c-pay [name=sub]'); if (s) s.closest('fieldset').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); }

 function drawPay() {
   var f = S.form = S.form || blankForm(), m = S.model, v = view(C.monthOf(f.when || nowText()));
   if (f.pay && m.payments.indexOf(f.pay) < 0) f.pay = '';
   var cat = m.categories.find(function (c) { return c.name === f.cat; }), vc = cat && v.cats.find(function (c) { return c.name === cat.name; });
   var err = function (k) { return f.errors[k] ? h('p', { class: 'err', id: 'e-' + k }, f.errors[k]) : null; };
   var radio = function (name, value, checked, pick, label, css) { return h('label', { class: 'pick', css: css }, h('input', { type: 'radio', name: name, value: value, checked: checked, onchange: function () { pick(value); } }), label); };
   var when = f.when || nowText();
   var label = function () { var a = C.parseAmount(f.amount); return a > 0 ? 'Pay ' + C.rupees(a) : 'Pay'; };
   var btn = h('button', { type: 'submit', class: 'btn main' }, label());
   var focus = document.activeElement && document.activeElement.name ? [document.activeElement.name, document.activeElement.value, document.activeElement.type] : null;

   fill($('c-pay'), h('form', { novalidate: true, onsubmit: submitPay, autocomplete: 'off' },
     h('div', { class: 'group' }, h('label', { class: 'field', for: 'amount' }, h('span', {}, 'Amount')), h('div', { class: 'amount' }, h('b', { 'aria-hidden': 'true' }, '₹'),
       h('input', { id: 'amount', name: 'amount', type: 'text', inputmode: 'decimal', maxlength: '11', value: f.amount, placeholder: '0', 'aria-invalid': f.errors.amount ? 'true' : null, 'aria-describedby': f.errors.amount ? 'e-amount' : null, oninput: function (e) { f.amount = e.target.value; btn.textContent = label(); } })), err('amount')),
     h('fieldset', { class: 'group' }, h('legend', {}, 'Main category'), h('div', { class: 'cats' }, m.categories.map(function (c) {
       return radio('cat', c.name, c.name === f.cat, function (n) { f.cat = n; f.sub = ''; delete f.errors.cat; delete f.errors.sub; drawPay(); }, h('span', {}, h('i', { 'aria-hidden': 'true' }, c.icon), h('span', {}, c.name)), { '--c': c.color });
     })), err('cat')),
     cat ? h('fieldset', { class: 'group' }, h('legend', {}, 'Sub-category'), h('div', { class: 'chips' }, cat.subs.map(function (s) {
       var vs = vc.subs.find(function (x) { return x.name === s.name; });
       return radio('sub', s.name, s.name === f.sub, function (n) { f.sub = n; delete f.errors.sub; var e = $('e-sub'); if (e) e.remove(); }, h('span', {}, s.name, s.limit > 0 ? h('small', {}, vs.left < 0 ? C.rupees(-vs.left, true) + ' over' : C.rupees(vs.left, true) + ' left') : null));
     })), err('sub')) : err('sub'),
     h('fieldset', { class: 'group' }, h('legend', {}, 'Paid with'), h('div', { class: 'chips' }, m.payments.map(function (p) { return radio('pay', p, p === f.pay, function (n) { f.pay = n; delete f.errors.pay; var e = $('e-pay'); if (e) e.remove(); }, h('span', {}, p)); })), err('pay')),
     h('div', { class: 'two' },
       h('label', { class: 'field' }, h('span', {}, 'Date'), h('input', { type: 'date', name: 'date', value: when.slice(0, 10), min: '2000-01-01', max: '2099-12-31', onchange: function (e) { setWhen(e.target.value, null); } })),
       h('label', { class: 'field' }, h('span', {}, 'Time'), h('input', { type: 'time', name: 'time', value: when.slice(11, 16), onchange: function (e) { setWhen(null, e.target.value); } }))),
     err('when'),
     f.when ? h('div', { class: 'when' }, h('p', { class: 'hint' }, 'Counts in ' + monthName(f.when, true) + '.'), h('button', { type: 'button', class: 'btn', onclick: function () { f.when = null; delete f.errors.when; drawPay(); } }, 'Use now')) : null,
     h('label', { class: 'field' }, h('span', {}, 'Notes (optional)'), h('input', { type: 'text', name: 'notes', maxlength: '200', value: f.notes, oninput: function (e) { f.notes = e.target.value; } })),
     h('div', { class: 'paybar' }, btn)));

   function setWhen(d, t) {
     var w = f.when || nowText(); d = d === null ? w.slice(0, 10) : d; t = t === null ? w.slice(11, 16) : t;
     f.when = d + 'T' + t; if (C.parseDay(d) && C.parseTime(t)) delete f.errors.when;
     drawPay();
   }
   if (focus) { var again = Array.prototype.find.call($('c-pay').querySelectorAll('[name="' + focus[0] + '"]'), function (x) { return focus[2] !== 'radio' || x.value === focus[1]; }); if (again) again.focus({ preventScroll: true }); }
 }

 async function submitPay(ev) {
   ev.preventDefault();
   if (S.saving) return;
   var f = S.form, amount = C.parseAmount(f.amount), e = f.errors = {}, when = f.when || nowText();
   if (!(amount > 0)) e.amount = f.amount ? 'Type the amount in numbers, like 120 or 120.50.' : 'Type the amount.';
   else if (amount > 10000000) e.amount = 'That is more than ₹1 crore. Check the amount.';
   if (!f.cat) e.cat = 'Pick a main category.';
   if (!f.sub) e.sub = f.cat ? 'Pick a sub-category.' : '';
   if (!e.sub) delete e.sub;
   if (!f.pay) e.pay = 'Pick how you paid.';
   if (!C.parseDay(when.slice(0, 10)) || !C.parseTime(when.slice(11))) e.when = 'Pick a full date and time.';
   if (Object.keys(e).length) { drawPay(); var bad = $('c-pay').querySelector('.err'); if (bad) { var fs = bad.closest('fieldset,.group'), inp = fs && fs.querySelector('input'); (inp || bad).focus && inp && inp.focus(); bad.scrollIntoView({ block: 'center' }); } return; }

   var entry = { id: C.newId(), at: Date.now(), when: when, amount: amount, category: f.cat, sub: f.sub, pay: f.pay, notes: f.notes.trim() };
   var check = C.checkEntry(S.model, all(), entry, today());
   S.saving = true;
   try {
     if (check.over.length) {
       var yes = await card({
         title: 'This goes over your limit', svg: 'i-stop', color: '#FFC61A',
         body: [h('ul', { class: 'plain' }, check.over.map(function (o) { return h('li', {}, h('b', {}, o.name), ' would be over its ' + C.rupees(o.limit) + ' limit by ', h('b', {}, C.rupees(o.by)), o.already ? ' (it is already over).' : '.'); })), h('p', {}, 'Nothing is saved yet.')],
         actions: [['Cancel', false], ['Pay anyway', true, 'risk']]
       });
       if (!yes) return;
     }
     var from = S.token;
     if (S.demo) S.entries = S.entries.concat([Object.assign({ row: 0 }, entry)]);
     else { await D.queuePut(entry); S.queue = await D.queueAll(); }
     pref('pay', f.pay); S.form = null; S.month = C.monthOf(when);
     setReceipt(S.demo ? { s: 'wait', id: entry.id, title: 'Sample only', text: 'Connect your sheet to save real expenses.' } : { s: 'wait', id: entry.id, title: C.rupees(amount) + ' saved on this phone', text: navigator.onLine ? 'Sending to your sheet…' : 'No internet. It will be sent when you are online.' });
     S.saving = false; // it is stored: the next expense may be added while the animation still plays
     var run = S.run = (S.run || 0) + 1;
     S.moving = from; go('board'); S.hold = true;
     if (!S.demo) sendSoon();
     await payAnimation(entry.category, from);
     if (S.run === run) { S.hold = false; S.moving = null; if (!busyTyping()) draw(); }
     for (var i = 0; i < check.events.length; i++) await limitCard(check.events[i], view(C.monthOf(when)));
   } catch (x) { S.hold = false; S.moving = null; setReceipt({ s: 'bad', title: 'Not saved', text: x.message }); }
   finally { S.saving = false; }
 }

 /* ---------- log ---------- */
 function drawLog() {
   var v = view(), rows = v.rows.filter(function (r) { return !S.filter || r.category === S.filter; }), out = [], day = '';
   var sum = function (list) { return list.reduce(function (a, r) { return a + Math.round(r.amount * 100); }, 0) / 100; };
   rows.forEach(function (r) {
     var d = r.when.slice(0, 10);
     if (d !== day) { day = d; out.push(h('h2', { class: 'day' }, h('span', {}, dayName(d)), h('span', {}, C.rupees(sum(rows.filter(function (x) { return x.when.slice(0, 10) === d; })))))); }
     out.push(h('div', { class: 'item', 'data-id': r.id }, h('i', { 'aria-hidden': 'true' }, r.icon), h('b', {}, r.sub), h('span', { class: 'amt' }, C.rupees(r.amount)),
       h('span', { class: 'sm' }, [r.category, r.when.slice(11, 16), r.pay].filter(Boolean).join(', ') + (r.notes ? '. ' + r.notes : '')), h('span', { class: 'st' + (r.queued ? ' wait' : '') }, S.demo ? 'Sample' : r.queued ? 'Waiting' : '✓ Row ' + r.row)));
   });
   var sel = h('select', { id: 'filter', onchange: function (e) { S.filter = e.target.value; drawLog(); $('filter').focus(); } }, h('option', { value: '' }, 'All categories'), v.cats.map(function (c) { return h('option', { value: c.name, selected: c.name === S.filter }, c.icon + ' ' + c.name); }));
   fill($('c-log'), h('div', { class: 'tools' }, h('label', { class: 'field', for: 'filter' }, h('span', {}, 'Show'), sel),
     h('p', { id: 'log-sum' }, h('b', {}, rows.length + (rows.length === 1 ? ' expense' : ' expenses') + ', ' + C.rupees(sum(rows))), ' in ' + monthName(S.month, true)),
     h('div', { class: 'two' }, h('button', { type: 'button', class: 'btn', id: 'xlsx', disabled: !v.count, onclick: downloadExcel }, 'Download Excel'), h('button', { type: 'button', class: 'btn', id: 'csv', disabled: !v.count, onclick: function () { save(new Blob([C.toCsv(view())], { type: 'text/csv;charset=utf-8' }), 'csv'); } }, 'Download CSV'))),
     rows.length ? out : h('div', { class: 'empty' }, h('p', {}, S.filter ? 'Nothing spent on ' + S.filter + ' in ' + monthName(S.month, true) + '.' : 'No expenses in ' + monthName(S.month, true) + ' yet.'), h('a', { class: 'btn main', href: '#pay' }, 'Pay an expense')));
 }
 function save(blob, ext) {
   var a = h('a', { href: URL.createObjectURL(blob), download: 'Rupee-Rush-' + S.month + '.' + ext });
   document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
 }
 function loadXlsx() {
   return window.XLSX ? Promise.resolve() : new Promise(function (ok, no) {
     setTimeout(no, 8000);
     document.head.append(h('script', { src: XLSX_URL, crossorigin: 'anonymous', onload: ok, onerror: no }));
   });
 }
 async function downloadExcel() {
   var b = $('xlsx'); b.disabled = true; b.textContent = 'Making file…';
   try {
     var t = C.toSheets(view()), file;
     try {
       await loadXlsx();
       var X = window.XLSX, wb = X.utils.book_new();
       Object.keys(t).forEach(function (n) { X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(t[n]), n); });
       file = new Blob([X.write(wb, { bookType: 'xlsx', type: 'array', compression: true })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
     } catch (e) { file = window.XlsxLite(t); } // no internet, or SheetJS is blocked: use the built-in writer
     save(file, 'xlsx');
   } catch (e) { setReceipt({ s: 'bad', title: 'Excel file not made', text: e.message }); }
   b.disabled = false; b.textContent = 'Download Excel';
 }

 /* ---------- settings ---------- */
 function drawSettings() {
   var c = S.cfg || {}, mode = S.setMode || c.mode || 'script', msg = h('p', { id: 'set-msg', role: 'status' });
   var field = function (name, label, type, val, ph, hint) { return h('label', { class: 'field' }, h('span', {}, label), h('input', { type: type, name: name, value: val || '', placeholder: ph, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', autocomplete: 'off' }), hint ? h('p', { class: 'hint' }, hint) : null); };
   var way = function (v, text) { return h('label', { class: 'pick' }, h('input', { type: 'radio', name: 'mode', value: v, checked: mode === v, onchange: function () { S.setMode = v; drawSettings(); document.querySelector('#c-settings [name=mode]:checked').focus(); } }), h('span', {}, text)); };
   var d = S.raw && !S.demo && S.raw.dashboard, dv = d && d.month ? C.monthView(S.model, S.entries, d.month, today()) : null, diff = dv ? dv.cats.filter(function (x) { var k = Object.keys(d.categories).find(function (n) { return C.key(n) === C.key(x.name); }); return Math.abs(x.spent - (k ? d.categories[k] : 0)) > .004; }) : [];
   fill($('c-settings'),
     h('div', { class: 'set' }, h('h2', {}, S.cfg ? 'Connected to your sheet' : 'Connect your Google Sheet'),
       S.cfg ? null : h('p', {}, 'First time? ', h('a', { href: 'guide.html' }, 'Follow the set-up guide'), '. It takes you through every click.'),
       h('form', { novalidate: true, onsubmit: connect, id: 'connect' },
         h('fieldset', { class: 'group' }, h('legend', {}, 'How to connect'), h('div', { class: 'chips' }, way('script', 'Script (best)'), way('form', 'Form and shared sheet'))),
         mode === 'script' ? [field('url', 'Web app address', 'url', c.url, 'https://script.google.com/macros/s/…/exec', 'Or paste a connect link copied from your other device, and leave the token empty.'), field('token', 'Token', 'password', c.token, '', 'In your sheet: Rupee Rush menu > Show my token.')]
           : [h('p', { class: 'hint' }, 'Use this only if the script cannot run. Anyone with your sheet link will be able to read the sheet.'), h('br'), field('form', 'Pre-filled form link', 'url', c.form, 'https://docs.google.com/forms/d/e/…/viewform?usp=pp_url&…'), field('sheet', 'Sheet link', 'url', c.sheet, 'https://docs.google.com/spreadsheets/d/…')],
         h('button', { type: 'submit', class: 'btn main' }, S.cfg ? 'Save and test' : 'Connect'), msg)),
     S.cfg && S.cfg.mode !== 'form' ? h('div', { class: 'set' }, h('h2', {}, 'Use it on another phone or computer'), h('p', {}, 'This copies a link that connects the other device. It contains your token, so send it only to yourself.'), h('button', { type: 'button', class: 'btn', onclick: copyLink }, 'Copy the connect link')) : null,
     dv ? h('div', { class: 'set' }, h('h2', {}, 'Check against your Dashboard'), h('p', { id: 'dash-check' }, d.spent === dv.spent && !diff.length && d.count === dv.count ? '✓ ' + monthName(d.month, true) + ' matches: ' + C.rupees(d.spent) + ' from ' + d.count + ' expenses in both.' : 'Not the same for ' + monthName(d.month, true) + '. Dashboard: ' + C.rupees(d.spent) + ' from ' + d.count + '. App: ' + C.rupees(dv.spent) + ' from ' + dv.count + '.' + (diff.length ? ' Different: ' + diff.map(function (x) { return x.name; }).join(', ') + '.' : '')), S.raw.sheetUrl && /^https:\/\/docs\.google\.com\//.test(S.raw.sheetUrl) ? h('a', { class: 'btn', href: S.raw.sheetUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Open my sheet') : null) : null,
     S.queue.length ? h('div', { class: 'set' }, h('h2', {}, S.queue.length + (S.queue.length === 1 ? ' expense waits' : ' expenses wait') + ' on this phone'), h('p', {}, S.problem || 'They are sent when you are online.'), h('button', { type: 'button', class: 'btn', onclick: function () { engine.sync(); } }, 'Send now')) : null,
     h('div', { class: 'set' }, h('h2', {}, 'Help'), h('div', { class: 'btns' }, h('a', { class: 'btn', href: 'guide.html' }, 'Open the guide'), S.demo ? h('button', { type: 'button', class: 'btn', onclick: leaveDemo }, 'Leave the sample') : !S.cfg ? h('button', { type: 'button', class: 'btn', onclick: demo }, 'Try with sample data') : null)),
     h('div', { class: 'set' }, h('h2', {}, 'App looks old or stuck?'), h('p', {}, 'This fetches a fresh copy of the app. Your expenses, waiting ones too, are kept.'), h('button', { type: 'button', class: 'btn', onclick: fresh }, 'Get a fresh copy')));
 }

 async function connect(ev) {
   ev.preventDefault();
   var f = new FormData(ev.target), cfg = { mode: f.get('mode'), url: (f.get('url') || '').trim(), token: (f.get('token') || '').trim(), form: (f.get('form') || '').trim(), sheet: (f.get('sheet') || '').trim() };
   var m = cfg.url.match(/#connect=([\w-]+)$/), l = m && readLink(m[1]); // a pasted connect link works too: handy on iPhone
   if (l) { cfg.url = l.url; cfg.token = l.token; }
   await tryConnect(cfg);
 }
 function readLink(code) { try { var c = JSON.parse(atob(code.replace(/-/g, '+').replace(/_/g, '/'))); return { url: String(c.u || ''), token: String(c.t || '') }; } catch (e) { return null; } }
 async function tryConnect(cfg) {
   var say = function (t, bad) { var m = $('set-msg'); if (m) { m.className = bad ? 'err' : 'hint'; m.textContent = t; } }, b = document.querySelector('#connect button[type=submit]');
   say('Testing the connection…'); if (b) b.disabled = true;
   try {
     var state = await D.read(cfg), model = C.buildModel(state);
     if (!model.categories.length) throw new Error('Connected, but the "Spending Limits" tab has no categories.');
     if (cfg.mode === 'form') { var p = C.parsePrefilled(cfg.form || model.prefilled, model); if (!p.ok) throw new Error('The pre-filled form link is missing: ' + p.missing.join(', ') + '. Fill in every question before you copy the link.'); }
     await D.kvSet('config', cfg); S.cfg = cfg; S.demo = false; S.setMode = null;
     if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
     await take(state); S.month = C.monthOf(today()); pref('month', S.month); draw(); notice();
     say('Connected. ' + model.categories.length + ' categories and ' + state.entries.length + ' expenses found.');
     if (S.queue.length) engine.sync();
     return true;
   } catch (e) { say(e.message, true); return false; }
   finally { if (b) b.disabled = false; }
 }
 async function copyLink() {
   var link = location.origin + location.pathname + '#connect=' + btoa(JSON.stringify({ u: S.cfg.url, t: S.cfg.token })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
   try { await navigator.clipboard.writeText(link); setReceipt({ s: 'ok', title: 'Link copied', text: 'Open it on your other device.' }); }
   catch (e) { card({ title: 'Copy this link', body: h('p', { css: { 'overflow-wrap': 'anywhere', 'user-select': 'all' } }, link) }); }
 }
 async function fresh() {
   if (!navigator.onLine) return setReceipt({ s: 'bad', title: 'You are offline', text: 'Connect to the internet first.' });
   try { var r = await navigator.serviceWorker.getRegistrations(); await Promise.all(r.map(function (x) { return x.unregister(); })); var k = await caches.keys(); await Promise.all(k.map(function (n) { return caches.delete(n); })); } catch (e) {}
   location.replace(location.pathname + '?fresh=' + Date.now() + '#board'); 
 }

 /* ---------- sample data ---------- */
 async function demo() {
   try {
     var s = await (await fetch('sample.json')).json(), m = C.monthOf(today()), d = +today().slice(8, 10);
     s.entries = s.sample.map(function (r, i) { var back = r[0] > d, mm = back ? C.shiftMonth(m, -1) : m; return ['s' + i, mm + '-' + pad(Math.min(r[0], C.daysIn(mm))) + 'T' + r[1], r[2], r[3], r[4], r[5], r[6], i + 2]; });
     S.demo = true; S.raw = s; S.model = C.buildModel(s); S.entries = s.entries.map(C.entryFromRow); S.month = m; draw(); notice(); go('board');
   } catch (e) { setReceipt({ s: 'bad', title: 'Sample not loaded', text: 'Connect to the internet and try again.' }); }
 }
 function leaveDemo() { S.demo = false; S.raw = S.model = null; S.entries = []; setReceipt(null); draw(); notice(); go('settings'); }

 /* ---------- status ---------- */
 function setReceipt(r) {
   S.receipt = r; var n = $('receipt');
   clearTimeout(S.hide);
   if (!r) { n.hidden = true; n.replaceChildren(); return; }
   n.dataset.s = r.s; n.hidden = false;
   fill(n, h('div', {}, h('b', {}, r.title), h('span', {}, r.text)), r.retry ? h('button', { type: 'button', onclick: function () { engine.sync(); } }, 'Try again') : null, h('button', { type: 'button', 'aria-label': 'Close message', onclick: function () { setReceipt(null); } }, '✕'));
   if (r.s === 'ok') S.hide = setTimeout(function () { setReceipt(null); }, 8000);
 }
 function drawSync(busy) {
   var b = $('sync'), n = S.queue.length;
   b.hidden = !S.cfg || S.demo; if (b.hidden) return;
   if (busy !== undefined) S.syncing = busy;
   b.dataset.s = S.problem && n ? 'bad' : n || S.problem ? 'wait' : 'ok';
   b.textContent = S.syncing ? 'Syncing…' : n ? n + ' waiting' : !navigator.onLine ? 'Offline' : S.problem ? 'Not synced' : 'In sheet ✓';
   b.setAttribute('aria-label', b.textContent + '. Sync now');
 }
 function notice() {
   var n = $('notice');
   if (S.update) { n.hidden = false; fill(n, h('p', {}, 'A new version of Rupee Rush is ready.'), h('button', { type: 'button', class: 'btn main', onclick: function () { S.update.postMessage('update-now'); } }, 'Update now')); }
   else if (S.demo) { n.hidden = false; fill(n, h('p', {}, h('b', {}, 'Sample data.'), ' Nothing you add here is saved.'), h('div', { class: 'row' }, h('a', { class: 'btn', href: '#settings' }, 'Connect my sheet'))); }
   else n.hidden = true;
 }

 var engine = new D.Engine({
   offline: function () { S.problem = ''; drawSync(false); },
   sending: function () { drawSync(true); },
   late: function (items) { mine(items, function (x) { setReceipt({ s: 'bad', id: x.id, title: 'Not in your sheet yet', text: 'This is taking longer than 15 seconds. It is safe on this phone and still being sent.' }); }); },
   confirmed: function (x, row) { if (S.receipt && S.receipt.id === x.id) setReceipt({ s: 'ok', id: x.id, title: 'IN YOUR SHEET ✓', text: C.rupees(row.amount) + ' found in ' + row.tab + ', row ' + row.row + '.' }); },
   failed: function (items, why, code) { S.problem = why; mine(items, function (x) { setReceipt({ s: 'bad', id: x.id, title: 'Not in your sheet yet', text: why + ' It is safe on this phone' + (x.formSent ? ' and was also sent through your form.' : '.'), retry: true }); }); if (!items.length && code !== 'NETWORK') setReceipt({ s: 'bad', title: 'Could not read your sheet', text: why, retry: true }); },
   state: function (state) { if (!S.demo) return take(state); },
   idle: async function () { S.queue = await D.queueAll(); drawSync(false); if (!S.hold && !busyTyping()) draw(); else S.dirty = true; }
 });
 function mine(items, f) { var x = S.receipt && items.find(function (i) { return i.id === S.receipt.id; }); if (x) f(x); }
 var busyTyping = function () { return S.view === 'pay' || (S.view === 'settings' && !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#connect'))) || $('dialog').open; };

 async function take(state) {
   S.raw = state; S.model = C.buildModel(state); S.entries = state.entries.map(C.entryFromRow); S.queue = await D.queueAll(); S.problem = ''; S.readAt = Date.now();
   await D.kvSet('state', state).catch(function () {});
 }
 function sendSoon() {
   if (navigator.serviceWorker) navigator.serviceWorker.ready.then(function (r) { return r.sync && r.sync.register('send-expenses'); }).catch(function () {});
   engine.sync();
 }

 /* ---------- drawing and moving around ---------- */
 function draw() {
   S.dirty = false;
   var ready = !!S.model;
   $('month').textContent = monthName(S.month);
   var months = all().map(function (e) { return C.monthOf(e.when); }).filter(Boolean).sort(), now = C.monthOf(today());
   $('prev').disabled = !ready || !(months[0] && months[0] < S.month); $('next').disabled = !ready || !(S.month < now || (months.length && months[months.length - 1] > S.month));
   drawSync();
   document.querySelector('.month').hidden = !ready;
   $('v-board').hidden = !ready || !(wide.matches || S.view === 'board');
   if (!ready) { if (S.view !== 'settings') welcome(); else show('settings', drawSettings); return; }
   var side = S.view === 'board' ? (wide.matches ? 'deeds' : '') : S.view;
   $('h-deeds').textContent = 'Deeds';
   if (!$('v-board').hidden) drawBoard();
   show(side, { deeds: drawDeeds, pay: drawPay, log: drawLog, settings: drawSettings }[side]);
 }
 function show(name, paint) { ['deeds', 'pay', 'log', 'settings'].forEach(function (n) { $('v-' + n).hidden = n !== name; }); if (paint) paint(); }
 function welcome() {
   show('deeds'); $('h-deeds').textContent = 'Your month, as a board game';
   fill($('c-deeds'), h('p', {}, 'Your limit for the month is the money in the bank. Every expense pays it down, and it all lands in your own Google Sheet.'), h('br'), h('div', { class: 'set' }, h('h2', {}, 'Start here'), h('p', {}, 'Connect the sheet to begin. If you have not made it yet, the guide shows every click.'), h('div', { class: 'btns' }, h('a', { class: 'btn main', href: '#settings' }, 'Connect my sheet'), h('a', { class: 'btn', href: 'guide.html' }, 'Open the guide'), h('button', { type: 'button', class: 'btn', onclick: demo }, 'Try with sample data'))));
 }
 function go(v) { if (location.hash !== '#' + v) location.hash = v; else route(true); if (S.view !== v) { S.view = v; route(); } }
 function route(same) {
   var v = location.hash.slice(1); if (/^connect=/.test(v)) return;
   v = VIEWS.indexOf(v) >= 0 ? v : 'board';
   var moved = v !== S.view || same === true; S.view = v;
   document.querySelectorAll('.nav a').forEach(function (a) { if (a.hash === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
   if (v === 'pay' && moved) setReceipt(null); // it would cover the Pay button; the header still shows what is waiting
   document.title = (v === 'board' ? '' : { pay: 'Pay', deeds: 'Deeds', log: 'Log', settings: 'Settings' }[v] + ' | ') + 'Rupee Rush';
   draw();
   if (moved) { window.scrollTo(0, 0); var t = S.model && v !== 'board' && $('h-' + v); if (t && S.booted) t.focus({ preventScroll: true }); }
 }

 async function connectLink() {
   var m = location.hash.match(/^#connect=([\w-]+)$/), c;
   if (!m) return;
   history.replaceState(null, '', location.pathname + '#settings');
   c = readLink(m[1]);
   if (!c || !D.SCRIPT_URL.test(c.url)) return;
   route();
   var yes = await card({ title: 'Connect this device?', svg: 'i-rick', body: [h('p', {}, 'This link connects Rupee Rush to a Google Sheet. Your expenses will be sent there.'), h('p', {}, h('b', {}, 'Say yes only if you made this link yourself.'))], actions: [['No', false], ['Yes, connect', true, 'main']] });
   if (yes) { S.setMode = 'script'; S.cfg = S.cfg || null; drawSettings(); if (await tryConnect({ mode: 'script', url: c.url, token: c.token })) go('board'); }
 }

 function worker() {
   if (!('serviceWorker' in navigator)) return;
   navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (r) {
     var offer = function (w) { if (w && navigator.serviceWorker.controller) { S.update = w; notice(); } };
     offer(r.waiting);
     r.addEventListener('updatefound', function () { var w = r.installing; w.addEventListener('statechange', function () { if (w.state === 'installed') offer(w); }); });
     document.addEventListener('visibilitychange', function () { if (!document.hidden && navigator.onLine) r.update().catch(function () {}); });
   }).catch(function () {});
   var had = !!navigator.serviceWorker.controller;
   navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && S.update) location.reload(); had = true; });
   navigator.serviceWorker.addEventListener('message', function (e) { if (e.data === 'sync-now') engine.sync(); });
 }

 async function boot() {
   S.month = C.monthOf(today());
   try { S.cfg = await D.kvGet('config'); S.queue = await D.queueAll(); var last = await D.kvGet('state'); if (S.cfg && last) { S.raw = last; S.model = C.buildModel(last); S.entries = last.entries.map(C.entryFromRow); } } catch (e) { S.queue = await D.queueAll(); }
   window.addEventListener('hashchange', function () { if (/^#connect=/.test(location.hash)) connectLink(); else if (location.hash.slice(1) !== S.view) route(); }); // go() has already drawn it otherwise
   $('prev').onclick = function () { S.month = C.shiftMonth(S.month, -1); draw(); };
   $('next').onclick = function () { S.month = C.shiftMonth(S.month, 1); draw(); };
   $('sync').onclick = function () { engine.sync(); };
   addEventListener('online', function () { drawSync(); engine.sync(); }); addEventListener('offline', function () { drawSync(false); });
   document.addEventListener('visibilitychange', function () { if (!document.hidden && S.cfg && !S.demo && (S.queue.length || Date.now() - S.readAt > 30000)) engine.sync(); });
   var size; addEventListener('resize', function () { clearTimeout(size); size = setTimeout(function () { if (S.model && $('c-board') && !S.hold) placeToken(); }, 120); });
   wide.addEventListener('change', draw);
   if (/[?&]fresh=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
   worker();
   if (/^#connect=/.test(location.hash)) { await connectLink(); } else route();
   S.booted = true;
   if (document.fonts) document.fonts.ready.then(function () { if (S.model && $('c-board') && !S.hold) placeToken(); });
   if (S.cfg && S.model && pref('month') !== C.monthOf(today()) && !$('dialog').open && S.view !== 'pay') { monthCard(); }
   if (S.cfg) { pref('month', C.monthOf(today())); engine.sync(); }
 }
 boot();
})();
 
