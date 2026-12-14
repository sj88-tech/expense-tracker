// 1.22 baseline (part 5, Node): ledger lines no test checked yet, locked in on the 1.21 code.
//   L066  your own bucket names made only of common words never take a note away from the rules
//   L281  the sheet's Log tab: 18 columns (SHEET_HEAD) built by XT.toRow; header rewritten when it differs
//   L339  index.html Content-Security-Policy and referrer
// Run from the tests folder:  node b122_5.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok || extra === undefined ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

/* ---------------- L066: common-word bucket names don't steer sorting ---------------- */
require('../parser.js');
const X = globalThis.XT;
{
  const ctx = { today: new Date(2026, 11, 12), people: ['Rahul', 'Priya'], incomeSources: ['Salary'], learn: {} };
  const base = X.STARTER_BUCKETS(['Kabir']);
  X.setBuckets(base.concat([
    { id: 'foodothers', label: 'Food Others', color: '#5A7D9A', subs: ['General'] },
    { id: 'famfriends', label: 'Family Friends', color: '#9A7D5A', subs: ['Misc'] },
    { id: 'myfood', label: 'Food', color: '#7D9A5A', subs: ['Others'] },
    { id: 'pottery', label: 'Pottery Class', color: '#9A5A7D', subs: ['Clay'] }
  ]));
  const P = t => X.parseText(t, ctx);
  const at = (d, b, s) => d.type === 'expense' && d.bucket === b && (s === undefined || d.sub === s);
  let d = P('swiggy 450');
  check('L066 "swiggy 450" still goes to Personal · Food with a "Food Others" bucket', at(d, 'personal', 'Food') && d.amount === 450, [d.bucket, d.sub, d.amount]);
  d = P('food 300');
  check('L066 "food 300" isn\'t taken by your own "Food" or "Food Others" bucket', at(d, 'personal', 'Food'), [d.bucket, d.sub]);
  d = P('food others 300');
  check('L066 even saying "food others" doesn\'t pick the "Food Others" bucket', at(d, 'personal', 'Food'), [d.bucket, d.sub]);
  d = P('family friends dinner 800');
  check('L066 "family friends dinner" isn\'t taken by a "Family Friends" bucket', at(d, 'personal', 'Food'), [d.bucket, d.sub]);
  d = P('others 200');
  check('L066 "others 200" stays in Misc (not your "Food" bucket\'s "Others")', at(d, 'misc'), [d.bucket, d.sub]);
  d = P('general 100');
  check('L066 "general 100" stays in Misc (not "Food Others · General")', at(d, 'misc'), [d.bucket, d.sub]);
  d = P('pottery class 1200');
  check('L066 control: a distinctive name ("Pottery Class") does steer the note there', at(d, 'pottery') && d.amount === 1200, [d.bucket, d.sub]);
  X.setBuckets(X.DEFAULT_BUCKETS);
}

/* ---------------- L281: the Log tab layout (Code.gs with a pretend SpreadsheetApp) ---------------- */
{
  const HEAD = ['ID', 'Date', 'Month', 'Type', 'Bucket', 'Sub-bucket', 'Amount', 'Currency', 'Original amount', 'Person', 'Title', 'Note', 'Spend', 'Income', 'Invested', 'Owed to you change', 'Logged at', 'Data'];
  check('L281 the app\'s XT.SHEET_HEAD is the 18 columns', JSON.stringify(X.SHEET_HEAD) === JSON.stringify(HEAD), X.SHEET_HEAD);
  check('L281 …"Amount" (no ₹) is column 7, "Title"/"Note" columns 11/12, no "What you said"', X.SHEET_HEAD[6] === 'Amount' && X.SHEET_HEAD[10] === 'Title' && X.SHEET_HEAD[11] === 'Note' && !X.SHEET_HEAD.some(h => /said|₹/.test(h)));

  // a recording stand-in for anything the script touches that this test doesn't look at
  const calls = [];
  const any = name => new Proxy(function () {}, {
    get: (t, p) => {
      if (p === 'then' || typeof p === 'symbol') return undefined;
      if (p === 'getCharts') return () => [];
      if (p === 'getValue') return () => '';
      if (p === 'getValues') return () => [[]];
      if (p === 'getLastRow') return () => 0;
      if (p === 'getSheets') return () => [1, 2];
      return (...a) => { calls.push([name, p, a]); return any(name + '.' + p); };
    }
  });
  // the Log tab: real cells
  let rows = [];
  const fmt = {}, hidden = [];
  const cellRange = (r, c, nr, nc) => {
    const rg = {
      getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = rows[r - 1 + i] || []; out.push(Array.from({ length: nc }, (_, j) => row[c - 1 + j] === undefined ? '' : row[c - 1 + j])); } return out; },
      setValues: v => { v.forEach((row, i) => { const cur = rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { cur[c - 1 + j] = x; }); }); return px; },
    };
    const px = new Proxy(rg, { get: (t, p) => p in t ? t[p] : (...a) => px }); return px;
  };
  const a1Range = a1 => { const rg = { setNumberFormat: f => { fmt[a1] = f; return px; } }; const px = new Proxy(rg, { get: (t, p) => p in t ? t[p] : (...a) => px }); return px; };
  const logT = {
    getLastRow: () => rows.length,
    getRange: (r, c, nr, nc) => typeof r === 'string' ? a1Range(r) : cellRange(r, c, nr || 1, nc || 1),
    hideColumns: n => { hidden.push(n); },
    deleteRow: r => { rows.splice(r - 1, 1); }
  };
  const log = new Proxy(logT, { get: (t, p) => p in t ? t[p] : (...a) => { calls.push(['Log', p, a]); return any('Log.' + p); } });
  const dash = any('Dashboard'), people = any('People');
  const sheets = {};
  const formulas = [];
  const dashRange = a1 => { const r = { setFormula: f => { formulas.push(f); return px; } }; const px = new Proxy(r, { get: (t, p) => p in t ? t[p] : (...a) => px }); return px; };
  const dashT = new Proxy({ getRange: dashRange, getCharts: () => [] }, { get: (t, p) => p in t ? t[p] : (...a) => any('Dashboard.' + p) });
  const peopleT = new Proxy({ getRange: dashRange }, { get: (t, p) => p in t ? t[p] : (...a) => any('People.' + p) });
  const ss = new Proxy({
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = n === 'Log' ? log : n === 'Dashboard' ? dashT : n === 'People' ? peopleT : any(n)),
    getSheets: () => Object.values(sheets),
  }, { get: (t, p) => p in t ? t[p] : (...a) => any('ss.' + p) });
  const props = {};
  global.SpreadsheetApp = { getActive: () => ss, getUi: () => any('ui') };
  global.PropertiesService = { getScriptProperties: () => ({ getProperty: k => k in props ? props[k] : null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; }, getProperties: () => Object.assign({}, props) }) };
  global.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
  global.ContentService = { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } };
  global.Charts = { ChartType: { PIE: 'pie', COLUMN: 'column' } };
  global.HtmlService = any('html');
  global.UrlFetchApp = any('fetch');
  global.Utilities = any('util');
  global.Session = any('session');
  const src = fs.readFileSync(path.join(ROOT, 'google-sheet', 'Code.gs'), 'utf8');
  // Code.gs carries its own copy of the parser: load it on its own, so the app's copy above isn't touched
  const saved = globalThis.XT; delete globalThis.XT;
  (0, eval)(src);
  const GS = globalThis.XT; globalThis.XT = saved;
  check('L281 the sheet script\'s SHEET_HEAD is the same 18 columns', JSON.stringify(GS.SHEET_HEAD) === JSON.stringify(HEAD), GS.SHEET_HEAD);

  // first sync on a fresh sheet: setup() makes the Log tab
  const post = body => JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } }));
  const e1 = { id: 'k1', date: '2026-12-05', type: 'expense', amount: 450, currency: 'INR', origAmount: null, bucket: 'personal', sub: 'Food', person: null, title: 'Swiggy dinner', note: 'with Priya', raw: 'swiggy 450', createdAt: Date.UTC(2026, 11, 5, 8) };
  const e2 = { id: 'k2', date: '2026-12-06', type: 'lent', amount: 1200, currency: 'INR', bucket: 'loans', sub: null, person: 'Rahul', title: '', note: '', raw: 'lent Rahul 1200', createdAt: Date.UTC(2026, 11, 6, 8) };
  const r = post({ ops: [{ op: 'upsert', id: 'k1', row: X.toRow(e1) }, { op: 'upsert', id: 'k2', row: X.toRow(e2) }] });
  check('L281 an upsert on a fresh sheet is applied', r.ok && r.applied === 2, r);
  check('L281 the header row is exactly SHEET_HEAD', JSON.stringify(rows[0]) === JSON.stringify(HEAD), rows[0]);
  check('L281 ID, Date and Month (A:C) are plain text', fmt['A:C'] === '@', fmt);
  check('L281 ID (column 1) and Data (column 18) are hidden', hidden.includes(1) && hidden.includes(18) && hidden.length === 2, hidden);
  const row = rows[1] || [];
  check('L281 each row is XT.toRow\'s 18 cells', row.length === 18 && JSON.stringify(row) === JSON.stringify(X.toRow(e1)), row);
  check('L281 …ID, Date, Month as text', row[0] === 'k1' && row[1] === '2026-12-05' && row[2] === '2026-12', row.slice(0, 3));
  check('L281 …Type, Bucket, Sub-bucket as words', row[3] === 'Expense' && row[4] === 'Personal' && row[5] === 'Food', row.slice(3, 6));
  check('L281 …Amount in column 7 is a plain number', row[6] === 450 && typeof row[6] === 'number', row[6]);
  check('L281 …Title / Note in columns 11 / 12', row[10] === 'Swiggy dinner' && row[11] === 'with Priya', row.slice(10, 12));
  check('L281 …Spend 450, nothing else in columns 13-16', row[12] === 450 && row[13] === 0 && row[14] === 0 && row[15] === 0, row.slice(12, 16));
  let data = null; try { data = JSON.parse(row[17]); } catch (_) {}
  check('L281 …Data (column 18) is the whole entry as JSON', !!data && data.id === 'k1' && data.raw === 'swiggy 450' && data.note === 'with Priya' && data.createdAt === e1.createdAt, row[17]);
  const row2 = rows[2] || [];
  check('L281 a loan row: Person in column 10, owed-to-you change in column 16', row2[9] === 'Rahul' && row2[15] === 1200 && row2[12] === 0, row2.slice(9, 16));
  // the pull reads the Data column back
  const pulled = JSON.parse(doGet({ parameter: { pull: '1' } }));
  check('L281 the pull hands back each entry from the Data column', pulled.ok && pulled.entries.length === 2 && pulled.entries[0].title === 'Swiggy dinner' && pulled.entries[1].person === 'Rahul', pulled.entries);

  // an old or hand-edited header is rewritten on the next sync
  rows[0][6] = 'Amount (₹)'; rows[0][10] = 'What you said';
  const e1b = Object.assign({}, e1, { amount: 500 });
  post({ ops: [{ op: 'upsert', id: 'k1', row: X.toRow(e1b) }] });
  check('L281 a header cell that differs is rewritten on the next sync', JSON.stringify(rows[0]) === JSON.stringify(HEAD), rows[0]);
  check('L281 …and the upsert updates the row in place (no new row)', rows.length === 3 && rows[1][6] === 500, rows.map(x => x[0] + ':' + x[6]));
  rows[0] = HEAD.slice(0, 17); // a 17-column header from before 1.3
  post({ ops: [{ op: 'delete', id: 'k2' }] });
  check('L281 a short (17-column) header gets the Data column back', JSON.stringify(rows[0]) === JSON.stringify(HEAD) && rows.length === 2, rows[0]);
  // a row that isn't 18 cells is turned away
  post({ ops: [{ op: 'upsert', id: 'k9', row: X.toRow(e1).slice(0, 17) }] });
  check('L281 a row that isn\'t 18 cells is never written', rows.length === 2 && !rows.some(x => x[0] === 'k9'), rows.map(x => x[0]));
  // the dashboard's formulas read the Log by column letter: they must still point at the right columns
  const L = n => String.fromCharCode(64 + n), col = h => L(HEAD.indexOf(h) + 1);
  const all = formulas.join('\n');
  check('L281 Dashboard: Spent/Earned/Invested sum Spend/Income/Invested by Month', all.includes(`SUMIFS(Log!${col('Spend')}:${col('Spend')},Log!${col('Month')}:${col('Month')}`) && all.includes(`SUMIFS(Log!${col('Income')}:${col('Income')},Log!${col('Month')}:${col('Month')}`) && all.includes(`SUMIFS(Log!${col('Invested')}:${col('Invested')},Log!${col('Month')}:${col('Month')}`), formulas.slice(0, 4));
  check('L281 Dashboard: spend by bucket groups Bucket (E) and sub (F)', all.includes(`select ${col('Bucket')}, sum(${col('Spend')})`) && all.includes(`select ${col('Bucket')}, ${col('Sub-bucket')}, sum(${col('Spend')})`));
  check('L281 People: Person (J) and owed change (P)', all.includes(`select ${col('Person')}, sum(${col('Owed to you change')})`));
}

/* ---------------- L339: the page's Content-Security-Policy ---------------- */
{
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const metas = [...html.matchAll(/<meta\s+([^>]*)>/gi)].map(m => { const o = {}; for (const a of m[1].matchAll(/([a-z-]+)="([^"]*)"/gi)) o[a[1].toLowerCase()] = a[2]; return o; });
  const cspTags = metas.filter(m => (m['http-equiv'] || '').toLowerCase() === 'content-security-policy');
  check('L339 exactly one CSP meta tag', cspTags.length === 1, cspTags.length);
  const csp = {}; for (const part of (cspTags[0] ? cspTags[0].content : '').split(';')) { const w = part.trim().split(/\s+/); if (w[0]) csp[w[0]] = w.slice(1); }
  const set = a => JSON.stringify((a || []).slice().sort());
  check('L339 connect-src: only self, the Apps Script hosts, the two rate hosts and Gemini', set(csp['connect-src']) === set(["'self'", 'https://script.google.com', 'https://script.googleusercontent.com', 'https://open.er-api.com', 'https://api.frankfurter.app', 'https://generativelanguage.googleapis.com']), csp['connect-src']);
  check('L339 …Gemini is the only AI host', (csp['connect-src'] || []).filter(h => /openai|anthropic|googleapis/.test(h)).join() === 'https://generativelanguage.googleapis.com');
  check("L339 default-src 'self'", set(csp['default-src']) === set(["'self'"]), csp['default-src']);
  check("L339 script-src 'self' (no inline, no eval)", set(csp['script-src']) === set(["'self'"]), csp['script-src']);
  check("L339 object-src, base-uri and form-action 'none'", set(csp['object-src']) === set(["'none'"]) && set(csp['base-uri']) === set(["'none'"]) && set(csp['form-action']) === set(["'none'"]), [csp['object-src'], csp['base-uri'], csp['form-action']]);
  const ref = metas.filter(m => (m.name || '').toLowerCase() === 'referrer');
  check('L339 referrer no-referrer', ref.length === 1 && ref[0].content === 'no-referrer', ref);
  check('L339 the CSP comes before any script tag', html.indexOf('Content-Security-Policy') > 0 && html.indexOf('Content-Security-Policy') < html.search(/<script/i), html.search(/<script/i));
}

console.log(fails ? `FAILED: ${fails}` : 'all passed');
process.exit(fails ? 1 : 0);
