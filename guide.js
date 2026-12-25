(function () {
 'use strict';
 var b = document.getElementById('copy'), t = document.getElementById('code'), said = document.getElementById('copied');
 b.addEventListener('click', async function () {
   var ok = false;
   try { await navigator.clipboard.writeText(t.value); ok = true; } catch (e) { t.focus(); t.select(); try { ok = document.execCommand('copy'); } catch (x) {} }
   said.textContent = ok ? 'Copied. Now paste it into Apps Script.' : 'Click in the box, press Ctrl+A, then Ctrl+C.';
 });
 document.querySelectorAll('.check input').forEach(function (c, i) {
   var k = 'rr-check-' + i;
   try { c.checked = localStorage.getItem(k) === '1'; } catch (e) {}
   c.addEventListener('change', function () { try { localStorage.setItem(k, c.checked ? '1' : '0'); } catch (e) {} });
 });
})();