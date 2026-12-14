// 1.22 baseline (batch 1), the Node half of b122_1.py: ledger lines no test checked yet, locked in on 1.21 as it is.
//   L103 a split with fewer names than n−1 that you paid: only the named people get loans, and your note says so
//   L297 opening the sheet adds a "Sterling" menu; "Connect to the app" runs setup() and shows the deploy dialog
// Run: node tests/b122_1.js (from the repo folder or the tests folder)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const check = (name, ok, got) => { if (ok) console.log('ok  ', name); else { fails++; console.log('FAIL', name, '|', JSON.stringify(got)); } };

/* ---------- L103 ---------- */
require(path.join(ROOT, 'parser.js'));
const XT = globalThis.XT;
let n = 0; const idFn = () => 'id' + (++n);
{
  const d = XT.parseText('dinner 4000 split with Priya and Kabir, 4 ways');
  check('L103 "split with Priya and Kabir, 4 ways": 4 ways, you paid, two names', d.splitN && d.splitN.n === 4 && d.splitN.payer === 'me' && JSON.stringify(d.splitN.names) === '["Priya","Kabir"]', d.splitN);
  const out = XT.draftToEntries(d, 1, idFn, 'INR');
  const lent = out.filter(e => e.type === 'lent');
  check('L103 …only the two named people get loans, ₹1,000 each', out.length === 3 && lent.length === 2 && lent.map(e => e.person).join() === 'Priya,Kabir' && lent.every(e => e.amount === 1000 && e.bucket === 'loans' && e.group === out[0].group), out.map(e => [e.type, e.person, e.amount]));
  check('L103 …your expense is just your share (₹1,000; the unnamed person\'s share isn\'t put on you), bill ₹4,000, 4 ways', out[0].type === 'expense' && out[0].amount === 1000 && out[0].splitTotal === 4000 && out[0].splitN === 4, out[0]);
  check('L103 …and your note says "Split 4 ways. Add who owes you in the app."', / ?Split 4 ways\. Add who owes you in the app\.$/.test(out[0].note) && out.slice(1).every(e => e.note === ''), out[0].note);
}
{
  const d = XT.parseText('dinner 4000 split 4 ways');
  const out = XT.draftToEntries(d, 1, idFn, 'INR');
  check('L103 no names at all: one expense, your share ₹1,000, with the note', out.length === 1 && out[0].amount === 1000 && out[0].splitTotal === 4000 && out[0].note === 'Split 4 ways. Add who owes you in the app.', out.map(e => [e.type, e.amount, e.note]));
}
{
  const d = XT.parseText('dinner 3000 split with Priya and Kabir');
  const out = XT.draftToEntries(d, 1, idFn, 'INR');
  check('L103 everyone named (3 ways): no note', out.length === 3 && out[0].amount === 1000 && !/Add who owes you/.test(out[0].note), out.map(e => [e.type, e.amount, e.note]));
}
{
  // splitEntries straight, with a foreign bill: the parts still add up and the note is the same
  const d = { type: 'expense', amount: 100, currency: 'USD', date: '2026-12-01', splitN: { n: 5, payer: 'me', names: ['Priya'] } };
  const e = { id: idFn(), date: d.date, type: 'expense', amount: 8500, currency: 'USD', rate: 85, title: 'Dinner', note: 'at Northwind' };
  const out = XT.splitEntries(d, e, 85, 'INR', idFn, 1);
  const sum = Math.round(out.reduce((a, x) => a + x.amount, 0) + 3 * 1700);
  check('L103 splitEntries, 5 ways in USD with one name: one loan, note appended to yours', out.length === 2 && out[1].person === 'Priya' && out[1].amount === 1700 && out[0].note === 'at Northwind Split 5 ways. Add who owes you in the app.' && sum === 8500, out.map(x => [x.type, x.person, x.amount, x.note]));
}

/* ---------- L297 ---------- */
// A recording stand-in for the Apps Script services: every call is kept; ranges remember their A1 address and offsets.
const calls = [];
const sheets = {};
function colName(c) { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; }
function a1Parse(a) { const m = /^([A-Z]+)(\d+)$/.exec(a); if (!m) return null; let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return { r: Number(m[2]), c }; }
function makeRange(sh, addr) {
  const rg = new Proxy({}, { get(_, k) {
    if (k === 'offset') return (dr, dc) => { const p = a1Parse(addr); return makeRange(sh, p ? colName(p.c + dc) + (p.r + dr) : addr + '+' + dr + ',' + dc); };
    if (k === 'getValue') return () => sh.cells[addr];
    if (k === 'setValue' || k === 'setFormula') return v => { sh.cells[addr] = v; calls.push([sh.name, addr, k, v]); return rg; };
    return (...a) => { calls.push([sh.name, addr, k, a]); return rg; };
  } });
  return rg;
}
function makeSheet(name) {
  const sh = { name, cells: {} };
  const api = new Proxy({}, { get(_, k) {
    if (k === 'getRange') return (a, c, nr, nc) => makeRange(sh, typeof a === 'string' ? a : colName(c) + a + (nr ? ':' + nr + 'x' + nc : ''));
    if (k === 'getCharts') return () => [];
    if (k === 'getLastRow') return () => 0;
    if (k === 'newChart') { const ch = new Proxy({}, { get: () => () => ch }); return () => ch; }
    if (k === '_sh') return sh;
    return (...a) => { calls.push([name, '', k, a]); return api; };
  } });
  return api;
}
const ss = new Proxy({}, { get(_, k) {
  if (k === 'getSheetByName') return nm => sheets[nm] || null;
  if (k === 'insertSheet') return (nm) => (sheets[nm] = makeSheet(nm));
  if (k === 'getSheets') return () => Object.values(sheets);
  return (...a) => { calls.push(['ss', '', k, a]); };
} });
const menus = []; const dialogs = [];
global.SpreadsheetApp = {
  getActive: () => ss, getActiveSpreadsheet: () => ss,
  getUi: () => ({
    createMenu(title) { const m = { title, items: [] }; menus.push(m); const o = { addItem(label, fn) { m.items.push([label, fn]); return o; }, addSeparator() { return o; }, addToUi() { m.added = true; return o; } }; return o; },
    showModalDialog(html, title) { dialogs.push({ html: html.html, title, w: html.w, h: html.h }); },
    showModelessDialog(html, title) { dialogs.push({ html: html.html, title, modeless: true }); }
  })
};
global.HtmlService = { createHtmlOutput: s => { const o = { html: s, setWidth(w) { o.w = w; return o; }, setHeight(h) { o.h = h; return o; } }; return o; } };
global.Charts = { ChartType: { PIE: 'pie', COLUMN: 'column' } };
const props = {};
global.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, getProperties: () => props, deleteProperty: k => { delete props[k]; } }) };
global.LockService = { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) };
global.ContentService = { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } };
global.Session = { getScriptTimeZone: () => 'Asia/Kolkata' };
global.Utilities = { formatDate: () => '2026-12', sleep() {} };

const code = fs.readFileSync(path.join(ROOT, 'google-sheet', 'Code.gs'), 'utf8');
(0, eval)(code + '\n;globalThis.__gs = { onOpen, connectSterling, setup: () => setup };');
const GS = globalThis.__gs;

GS.onOpen();
check('L297 onOpen adds one "Sterling" menu with "Connect to the app" → connectSterling', menus.length === 1 && menus[0].title === 'Sterling' && menus[0].added === true && JSON.stringify(menus[0].items) === '[["Connect to the app","connectSterling"]]', menus);
check('L297 …and the menu\'s function exists in the script', typeof globalThis[menus[0].items[0][1]] === 'function');
check('L297 opening the sheet changes nothing else (no setup, no dialog)', dialogs.length === 0 && Object.keys(sheets).length === 0, { dialogs, sheets: Object.keys(sheets) });

let ran = null;
try { globalThis[menus[0].items[0][1]](); } catch (e) { ran = e; }
check('L297 "Connect to the app" runs without an error', !ran, ran && String(ran.stack || ran).slice(0, 300));
check('L297 …setup() ran: Log, Dashboard and People tabs made', ['Log', 'Dashboard', 'People'].every(k => sheets[k]), Object.keys(sheets));
const dash = sheets.Dashboard && sheets.Dashboard._sh.cells || {};
check('L297 …Dashboard month in B2 (this month by default)', dash.B2 === '=TEXT(TODAY(),"yyyy-mm")', dash.B2);
check('L297 …tiles Spent / Earned / Invested for the B2 month, and "Owed to you (all time)" from People',
  dash.A4 === 'Spent' && dash.A5 === '=SUMIFS(Log!M:M,Log!C:C,$B$2)' && dash.C4 === 'Earned' && dash.C5 === '=SUMIFS(Log!N:N,Log!C:C,$B$2)'
  && dash.E4 === 'Invested' && dash.E5 === '=SUMIFS(Log!O:O,Log!C:C,$B$2)' && dash.G4 === 'Owed to you (all time)' && dash.G5 === '=SUMIF(People!B2:B,">0")', { A4: dash.A4, A5: dash.A5, C4: dash.C4, E4: dash.E4, G4: dash.G4, G5: dash.G5 });
const dl = dialogs[0] || { html: '' };
const txt = dl.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
check('L297 …then one modal dialog, "Connect Sterling"', dialogs.length === 1 && dl.title === 'Connect Sterling' && !dl.modeless, dialogs.map(d => d.title));
check('L297 …it says Deploy → New deployment → Web app → Who has access: Anyone', /Deploy button → New deployment/.test(txt) && /Web app/.test(txt) && /Who has access to Anyone/.test(txt) && txt.indexOf('Deploy button') < txt.indexOf('Web app') && txt.indexOf('Web app') < txt.indexOf('Anyone'), txt);
check('L297 …and "Keep that link private. It lets the app write to this sheet."', txt.includes('Keep that link private. It lets the app write to this sheet.'), txt);

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
