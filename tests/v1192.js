// 1.19.2: the sheet shows money in your home currency and keeps your home's time zone (it started as rupees and India
// time for everyone). Run from the tests folder: node v1192.js
const fs = require('fs');
let props = {}, fail = 0, fmts = {}, tz = null, setups = 0;
const ck = (name, ok, got) => { if (!ok) { fail++; console.log('FAIL', name, '| got', JSON.stringify(got)); } else console.log('ok  ', name); };
function sheet(name) {
  const sh = { name, cells: {},
    getRange(a) { const key = name + '!' + a; const rng = { setNumberFormat(f) { fmts[key] = f; return rng; }, getValue: () => sh.cells[a] || '', setValue(v) { sh.cells[a] = v; return rng; } }; return rng; } };
  return sh;
}
const sheets = { Log: sheet('Log'), Dashboard: sheet('Dashboard'), People: sheet('People') };
sheets.Dashboard.cells.A1 = 'STERLING';
const ss = { getSheetByName: n => sheets[n] || null, setSpreadsheetTimeZone(z) { tz = z; } };
global.SpreadsheetApp = { getActive: () => ss };
global.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
global.ContentService = { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } };
global.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => props[k] = v, deleteProperty: k => delete props[k] }) };
eval(fs.readFileSync('../google-sheet/Code.gs', 'utf8') + ';globalThis.doPost=doPost;');
const P = b => JSON.parse(doPost({ postData: { contents: JSON.stringify(b) } }));
const MONEY = ['Log!G:G', 'Log!M:P', 'Dashboard!A5', 'Dashboard!C5', 'Dashboard!E5', 'Dashboard!G5', 'Dashboard!B10:B30', 'Dashboard!C34:C90', 'Dashboard!F10:H60', 'People!B2:B200'];
const all = f => MONEY.every(k => fmts[k] === f);

ck('the money formats', moneyFormat('INR') === INR && moneyFormat('SGD') === '"S$"#,##0.00' && moneyFormat('JPY') === '"¥"#,##0' && moneyFormat('XYZ') === '"XYZ "#,##0.00' && moneyFormat('') === INR,
  [moneyFormat('SGD'), moneyFormat('JPY'), moneyFormat('XYZ')]);

// 1. India home: rupees and India time, set once
let r = P({ ops: [], ctx: { home: 'INR', homeTz: 'Asia/Kolkata', tz: 'Asia/Kolkata' } });
ck('India home: every money cell in rupees (lakh style), India time', r.ok && all(INR) && tz === 'Asia/Kolkata', [fmts, tz]);
fmts = {}; tz = null;
P({ ops: [], ctx: { home: 'INR', homeTz: 'Asia/Kolkata', tz: 'Asia/Kolkata' } });
ck('…and not set again on every sync', !Object.keys(fmts).length && tz === null, fmts);

// 2. a Singapore home: the dashboard follows
r = P({ ops: [], ctx: { home: 'SGD', homeTz: 'Asia/Singapore', tz: 'Asia/Singapore' } });
ck('Singapore home: every money cell in S$, Singapore time', r.ok && all('"S$"#,##0.00') && tz === 'Asia/Singapore', [fmts, tz]);

// 3. on a trip, the sheet keeps home's clock
fmts = {}; tz = null;
P({ ops: [], ctx: { home: 'SGD', homeTz: 'Asia/Singapore', tz: 'Asia/Tokyo', trip: { id: 't1', currency: 'JPY', start: '2026-12-01' } } });
ck('on a trip to Japan: nothing changes (home money, home clock)', !Object.keys(fmts).length && tz === null, [fmts, tz]);

// 4. an older app (no homeTz): the phone's own zone when not on a trip; nothing odd sent is used
P({ ops: [], ctx: { home: 'USD', tz: 'America/New_York' } });
ck('older app without homeTz: the phone\'s zone, US dollars', tz === 'America/New_York' && all('"$"#,##0.00'), [tz, fmts['Log!G:G']]);
fmts = {}; tz = null;
P({ ops: [], ctx: { home: 'USD', tz: 'not a zone"; drop', homeTz: 12 } });
ck('a strange time zone falls back to India time, never errors', tz === 'Asia/Kolkata', tz);

// 5. a sheet that isn't Sterling's dashboard is left alone
sheets.Dashboard.cells.A1 = 'My own notes'; fmts = {};
P({ ops: [], ctx: { home: 'EUR', homeTz: 'Europe/Paris' } });
ck('a Dashboard tab that isn\'t Sterling\'s keeps its formats', !Object.keys(fmts).some(k => k.startsWith('Dashboard!')) && fmts['Log!G:G'] === '"€"#,##0.00', fmts);

console.log(fail ? fail + ' FAILED' : 'all 1.19.2 sheet checks passed'); process.exit(fail ? 1 : 0);
