/* Rupee Rush: a very small Excel (.xlsx) writer. Used when SheetJS cannot be loaded, for example with no internet. */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.XlsxLite = f(); })(typeof self !== 'undefined' ? self : this, function () {
 'use strict';
 var enc = new TextEncoder(), table = Array.from({ length: 256 }, function (_, n) { for (var k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
 function crc(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
 // eslint-disable-next-line no-control-regex
 var esc = function (s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, function (c) { return '&' + '#' + c.charCodeAt(0) + ';'; }); };
 var col = function (i) { var s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

 function zip(files) { // stored, not compressed: simple and readable by every spreadsheet app
   var parts = [], dir = [], at = 0, size = 0;
   var head = function (n, fields) { var b = new Uint8Array(n), v = new DataView(b.buffer), p = 0; fields.forEach(function (x) { if (x[0] === 4) v.setUint32(p, x[1], true); else v.setUint16(p, x[1], true); p += x[0]; }); return b; };
   files.forEach(function (f) {
     var name = enc.encode(f[0]), data = enc.encode(f[1]), c = crc(data), common = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, c], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
     parts.push(head(30, [[4, 0x04034b50]].concat(common)), name, data);
     dir.push(head(46, [[4, 0x02014b50], [2, 20]].concat(common, [[2, 0], [2, 0], [2, 0], [4, 0], [4, at]])), name);
     at += 30 + name.length + data.length; size += 46 + name.length;
   });
   return new Blob(parts.concat(dir, [head(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
 }

 function sheet(rows) {
   var w = []; rows.forEach(function (r) { r.forEach(function (c, i) { w[i] = Math.min(40, Math.max(w[i] || 9, String(c).length + 2)); }); });
   return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + w.map(function (x, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + x + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' +
     rows.map(function (r, y) { return '<row r="' + (y + 1) + '">' + r.map(function (c, x) { var ref = col(x) + (y + 1); return c === '' || c == null ? '' : typeof c === 'number' ? '<c r="' + ref + '"><v>' + c + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(c) + '</t></is></c>'; }).join('') + '</row>'; }).join('') + '</sheetData></worksheet>';
 }

 /** {tabName: [[cell, ...], ...]} to an .xlsx Blob */
 return function (sheets) {
   var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', P = 'http://schemas.openxmlformats.org/', names = Object.keys(sheets), each = function (f) { return names.map(f).join(''); };
   return zip([
     ['[Content_Types].xml', X + '<Types xmlns="' + P + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + each(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }) + '</Types>'],
     ['_rels/.rels', X + '<Relationships xmlns="' + P + 'package/2006/relationships"><Relationship Id="rId1" Type="' + P + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
     ['xl/workbook.xml', X + '<workbook xmlns="' + P + 'spreadsheetml/2006/main" xmlns:r="' + P + 'officeDocument/2006/relationships"><sheets>' + each(function (n, i) { return '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }) + '</sheets></workbook>'],
     ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="' + P + 'package/2006/relationships">' + each(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + P + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }) + '</Relationships>']
   ].concat(names.map(function (n, i) { return ['xl/worksheets/sheet' + (i + 1) + '.xml', sheet(sheets[n])]; })));
 };
});
 
