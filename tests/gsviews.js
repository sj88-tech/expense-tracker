// Sheet script 1.18: it says its version; only a sync saves your settings (a request it doesn't know is turned away, so
// it can't overwrite them); and it writes the tabs the app sends (Buckets), only tabs it made itself, as plain text.
// Run from the tests folder: node gsviews.js
const fs = require('fs'), crypto = require('crypto');
let props = {}, fail = 0;
const ck = (name, ok, got) => { if (!ok) { fail++; console.log('FAIL', name, '| got', JSON.stringify(got)); } else console.log('ok  ', name); };
function makeSheet(name, ours) {
  const sh = { name, cells: {}, bgs: {}, meta: [], frozen: 0, widths: {}, writes: 0,
    getLastRow: () => 0,
    clear() { sh.cells = {}; sh.bgs = {}; },
    addDeveloperMetadata(k, v) { sh.meta.push({ getKey: () => k, getValue: () => v }); },
    getDeveloperMetadata: () => sh.meta,
    setFrozenRows(n) { sh.frozen = n; }, setHiddenGridlines() {}, setColumnWidth(c, w) { sh.widths[c] = w; },
    getRange(r, c, nr, nc) {
      const rng = {
        setValues(v) { sh.writes++; if (v.length !== (nr || 1) || v.some(x => x.length !== (nc || 1))) throw new Error('size'); v.forEach((row, i) => row.forEach((x, j) => { sh.cells[(r + i) + ',' + (c + j)] = x; })); return rng; },
        setValue(x) { sh.cells[r + ',' + c] = x; return rng; },
        getValues() { return [...Array(nr || 1)].map((_, i) => [...Array(nc || 1)].map((_, j) => sh.cells[(r + i) + ',' + (c + j)] ?? '')); },
        setBackgrounds(v) { v.forEach((row, i) => row.forEach((x, j) => { sh.bgs[(r + i) + ',' + (c + j)] = x; })); return rng; },
        setBackground() { return rng; }, setFontColor() { return rng; }, setFontWeight() { return rng; }, setWrap() { return rng; }, setVerticalAlignment() { return rng; }
      };
      return rng;
    } };
  if (ours) sh.addDeveloperMetadata('sterlingView', name);
  return sh;
}
const sheets = { Log: makeSheet('Log'), Dashboard: makeSheet('Dashboard'), People: makeSheet('People') };
let boom = false;
const at = {};
global.SpreadsheetApp = { getActive: () => ({ getSheetByName: n => sheets[n] || null, getNumSheets: () => Object.keys(sheets).length, insertSheet: (n, i) => { if (boom) throw new Error('no room'); at[n] = i; return (sheets[n] = makeSheet(n)); } }) };
global.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
global.ContentService = { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } };
global.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => props[k] = v, deleteProperty: k => delete props[k] }) };
global.Utilities = { getUuid: () => 'x', base64Encode: b => Buffer.from(b).toString('base64'), computeDigest: (a, s) => [...crypto.createHash('md5').update(s, 'utf8').digest()], DigestAlgorithm: { MD5: 'md5' }, Charset: { UTF_8: 'utf8' } };
eval(fs.readFileSync('../google-sheet/Code.gs', 'utf8') + ';globalThis.doPost=doPost;globalThis.doGet=doGet;');
const G = q => JSON.parse(doGet({ parameter: q || {} }));
const P = b => JSON.parse(doPost({ postData: { contents: JSON.stringify(b) } }));

// 1. the version
ck('a plain GET says this is the 1.19.2 script (v 120)', G().v === 120 && G().app === 'sterling', G());
ck('…and so does pull', G({ pull: '1' }).v === 120, G({ pull: '1' }));

// 2. only a sync saves your settings
let r = P({ ops: [], ctx: { people: ['Rahul'], learn: { chaayos: { bucket: 'personal', sub: 'Food', at: 1 } }, setupAt: 5, buckets: [{ id: 'personal', label: 'Personal', subs: ['Food'], color: '#E8B4A0' }] } });
const ctx0 = readBig(PropertiesService.getScriptProperties(), 'ctx'), b0 = readBig(PropertiesService.getScriptProperties(), 'buckets');
ck('a sync saves your settings and buckets', r.ok && /Rahul/.test(ctx0) && /E8B4A0/.test(b0), [r, ctx0]);
r = P({ aiSomethingNew: 'coffee 200 and cab 300', ctx: { today: '2026-12-14', buckets: [{ id: 'personal', label: 'Personal', subs: [] }] } });
ck('a request this script doesn\'t know is turned away ("unknown")', !r.ok && r.error === 'unknown', r);
ck('…and your saved settings and buckets are untouched', readBig(PropertiesService.getScriptProperties(), 'ctx') === ctx0 && readBig(PropertiesService.getScriptProperties(), 'buckets') === b0, ctx0);
r = P({ ctx: { today: 'x' } });
ck('settings sent without a sync (no ops) are turned away too', !r.ok && r.error === 'unknown' && readBig(PropertiesService.getScriptProperties(), 'ctx') === ctx0, r);

// 3. the Buckets tab
const view = rows => ({ Buckets: { rows, swatch: 1, widths: [150, 64, 260], note: 'From Sterling. Change your buckets in the app.' } });
const rows1 = [['Bucket', 'Colour', 'Sub-buckets'], ['Personal', '#E8B4A0', 'Food, Shopping'], ['=HYPERLINK("http://x")', '#ZZZ', '+91 98'], ['Misc', '#7D828A', '-']];
r = P({ ops: [], views: view(rows1) });
const B = sheets.Buckets;
ck('a sync with views writes the Buckets tab', r.ok && r.views && r.views.Buckets === 'written' && !!B, r);
ck('…marked inside the sheet as made by Sterling', B && B.meta.some(m => m.getKey() === 'sterlingView'));
ck('…placed after your tabs (Log, Dashboard, People)', at.Buckets === 3, at);
ck('…header and rows as sent', B.cells['1,1'] === 'Bucket' && B.cells['2,1'] === 'Personal' && B.cells['2,3'] === 'Food, Shopping', B.cells);
ck('…the colour shows as a swatch (the cell is coloured, no text)', B.cells['2,2'] === '' && B.bgs['2,2'] === '#E8B4A0' && B.bgs['4,2'] === '#7D828A', [B.cells['2,2'], B.bgs['2,2']]);
ck('…text that looks like a formula stays text', B.cells['3,1'] === '\'=HYPERLINK("http://x")' && B.cells['3,3'] === "'+91 98" && B.cells['4,3'] === "'-", [B.cells['3,1'], B.cells['3,3'], B.cells['4,3']]);
ck('…a colour that isn\'t one is plain text, not a swatch', B.cells['3,2'] === '#ZZZ' && B.bgs['3,2'] !== '#ZZZ', [B.cells['3,2'], B.bgs['3,2']]);
ck('…header frozen, widths set, the note under the table', B.frozen === 1 && B.widths[1] === 150 && B.widths[3] === 260 && B.cells['6,1'] === 'From Sterling. Change your buckets in the app.', [B.frozen, B.widths, B.cells['6,1']]);
const w0 = B.writes;
r = P({ ops: [], views: view(rows1) });
ck('the same tab again: nothing rewritten', r.views.Buckets === 'same' && B.writes === w0, [r.views, B.writes, w0]);
r = P({ ops: [], views: view(rows1.concat([['Gifts', '#C3A6E0', 'Birthdays']])) });
ck('a changed bucket list: rewritten', r.views.Buckets === 'written' && B.cells['5,1'] === 'Gifts' && B.writes === w0 + 1, r.views);

// 4. never anything else
sheets['Budget plan'] = makeSheet('Budget plan'); sheets['Budget plan'].cells['1,1'] = 'my own notes';
r = P({ ops: [], views: { 'Budget plan': { rows: [['x']] } } });
ck('a tab of yours with the same name is never touched', r.views['Budget plan'] === 'yours' && sheets['Budget plan'].cells['1,1'] === 'my own notes' && sheets['Budget plan'].writes === 0, r.views);
r = P({ ops: [], views: { Log: { rows: [['x']] }, dashboard: { rows: [['x']] }, People: { rows: [['x']] } } });
ck('Log, Dashboard and People are refused', r.views.Log === 'refused' && r.views.dashboard === 'refused' && r.views.People === 'refused' && sheets.Log.writes === 0 && sheets.Dashboard.writes === 0 && sheets.People.writes === 0, r.views);
r = P({ ops: [], views: { '=evil': { rows: [['x']] }, ['A'.repeat(31)]: { rows: [['x']] }, 'Empty': { rows: [] } } });
ck('odd names and empty tabs are refused', Object.values(r.views).every(x => x === 'refused') && !sheets['=evil'] && !sheets.Empty, r.views);
const big = [...Array(400)].map((_, i) => [...Array(20)].map((_, j) => `r${i}c${j}`));
r = P({ ops: [], views: { Big: { rows: big } } });
ck('at most 300 rows and 12 columns', r.views.Big === 'written' && sheets.Big.cells['300,12'] === 'r299c11' && !sheets.Big.cells['301,1'] && !sheets.Big.cells['1,13'], r.views);
const many = {}; for (let i = 0; i < 8; i++) many['Tab' + i] = { rows: [['x']] };
r = P({ ops: [], views: many });
ck('at most 5 tabs in one go', Object.keys(r.views).length === 5 && !sheets.Tab5, Object.keys(r.views));

// 5. a tab that can't be written never stops the sync
boom = true;
r = P({ ops: [{ op: 'delete', id: 'nothing' }], views: { Boom: { rows: [['x']] } } });
ck('a tab that can\'t be written: the sync still says ok, with the reason', r.ok && r.applied === 1 && r.views && /no room/.test(r.views.error), r);
boom = false;

console.log(fail ? `${fail} failures` : 'all sheet-tab checks passed');
process.exitCode = fail ? 1 : 0;
