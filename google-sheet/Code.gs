/**
 * Sterling → Google Sheet sync.
 * 1. Paste this whole file into Extensions › Apps Script (replace what's there).
 * 2. Run `setup` once (pick it in the function menu, press Run, allow access).
 * 3. Deploy › New deployment › Web app · Execute as: Me · Who has access: Anyone.
 * 4. Copy the web app link into Sterling › Settings › Google Sheet.
 */

var HEAD = ['ID', 'Date', 'Month', 'Type', 'Bucket', 'Sub-bucket', 'Amount (₹)', 'Currency', 'Original amount', 'Person', 'Note', 'What you said', 'Spend', 'Income', 'Invested', 'Owed to you change', 'Logged at'];
var INR = '[>=10000000]₹##\\,##\\,##\\,##0;[>=100000]₹##\\,##\\,##0;₹##,##0';
var BG = '#0B0C0E', CARD = '#15171A', TEXT = '#E6E8EB', MUTED = '#9AA0A6', LINE = '#2A2D32';

function setup() {
  var ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('Asia/Kolkata');

  // ---------- Log ----------
  var log = ss.getSheetByName('Log') || ss.insertSheet('Log', 0);
  log.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground(CARD).setFontColor(TEXT);
  log.setFrozenRows(1);
  log.getRange('A:C').setNumberFormat('@');
  log.getRange('G:G').setNumberFormat(INR);
  log.getRange('M:P').setNumberFormat(INR);
  log.hideColumns(1);
  log.setColumnWidth(12, 260);

  // ---------- Dashboard ----------
  var d = ss.getSheetByName('Dashboard') || ss.insertSheet('Dashboard', 0);
  d.clear(); d.getCharts().forEach(function (c) { d.removeChart(c); });
  d.getRange('A1:Z200').setBackground(BG).setFontColor(TEXT).setFontFamily('Inter');
  d.setColumnWidths(1, 8, 130);
  d.setHiddenGridlines(true);

  d.getRange('A1').setValue('STERLING').setFontColor(MUTED).setFontSize(9);
  d.getRange('A2').setValue('Month (type yyyy-mm to change)').setFontColor(MUTED).setFontSize(9);
  d.getRange('B2').setFormula('=TEXT(TODAY(),"yyyy-mm")').setFontWeight('bold').setFontSize(14);

  var tiles = [['A4', 'Spent', '=SUMIFS(Log!M:M,Log!C:C,$B$2)'], ['C4', 'Earned', '=SUMIFS(Log!N:N,Log!C:C,$B$2)'], ['E4', 'Invested', '=SUMIFS(Log!O:O,Log!C:C,$B$2)'], ['G4', 'Owed to you (all time)', '=SUMIF(People!B2:B,">0")']];
  tiles.forEach(function (t) {
    var r = d.getRange(t[0]);
    r.setValue(t[1]).setFontColor(MUTED).setFontSize(9);
    r.offset(1, 0).setFormula(t[2]).setNumberFormat(INR).setFontSize(20).setFontWeight('bold');
    r.offset(0, 0, 2, 2).setBackground(CARD);
  });

  d.getRange('A8').setValue('Spend by bucket').setFontWeight('bold');
  d.getRange('A9').setFormula('=IFERROR(QUERY(Log!A:P,"select E, sum(M) where C = \'"&$B$2&"\' and M <> 0 group by E order by sum(M) desc label E \'Bucket\', sum(M) \'Spent\'",1),"No spending yet")');
  d.getRange('B10:B30').setNumberFormat(INR);

  d.getRange('A32').setValue('Sub-buckets this month').setFontWeight('bold');
  d.getRange('A33').setFormula('=IFERROR(QUERY(Log!A:P,"select E, F, sum(M) where C = \'"&$B$2&"\' and M <> 0 group by E, F order by E, sum(M) desc label E \'Bucket\', F \'Sub-bucket\', sum(M) \'Spent\'",1),"")');
  d.getRange('C34:C90').setNumberFormat(INR);

  d.getRange('E8').setValue('Month by month').setFontWeight('bold');
  d.getRange('E9').setFormula('=IFERROR(QUERY(Log!A:P,"select C, sum(M), sum(N), sum(O) where C is not null group by C order by C label C \'Month\', sum(M) \'Spent\', sum(N) \'Earned\', sum(O) \'Invested\'",1),"")');
  d.getRange('F10:H60').setNumberFormat(INR);

  var pie = d.newChart().setChartType(Charts.ChartType.PIE).addRange(d.getRange('A9:B22'))
    .setOption('title', 'Spend by bucket').setOption('pieHole', 0.55)
    .setOption('backgroundColor', BG).setOption('titleTextStyle', { color: TEXT }).setOption('legend', { textStyle: { color: TEXT } })
    .setOption('pieSliceBorderColor', BG)
    .setOption('colors', ['#E6E8EB', '#D9C79A', '#E8B4A0', '#8FD8B4', '#8FB3D9', '#C3A6E0', '#7CC9C9', '#A7B0BA', '#7D828A'])
    .setPosition(8, 10, 0, 0).setOption('width', 480).setOption('height', 320).build();
  d.insertChart(pie);
  var col = d.newChart().setChartType(Charts.ChartType.COLUMN).addRange(d.getRange('E9:G40'))
    .setOption('title', 'Spent vs earned').setOption('backgroundColor', BG).setOption('titleTextStyle', { color: TEXT })
    .setOption('legend', { textStyle: { color: TEXT }, position: 'top' }).setOption('colors', ['#8C9198', '#8FD8B4'])
    .setOption('hAxis', { textStyle: { color: MUTED } }).setOption('vAxis', { textStyle: { color: MUTED }, gridlines: { color: LINE } })
    .setPosition(26, 10, 0, 0).setOption('width', 480).setOption('height', 300).build();
  d.insertChart(col);

  // ---------- People ----------
  var p = ss.getSheetByName('People') || ss.insertSheet('People');
  p.clear();
  p.getRange('A1:F200').setBackground(BG).setFontColor(TEXT);
  p.getRange('A1').setFormula('=IFERROR(QUERY(Log!A:P,"select J, sum(P) where J is not null and J <> \'\' and P <> 0 group by J order by sum(P) desc label J \'Person\', sum(P) \'Balance (+ they owe you, − you owe)\'",1),"No loans yet")');
  p.getRange('B2:B200').setNumberFormat(INR);
  p.setColumnWidths(1, 3, 220);
  p.setHiddenGridlines(true);

  var blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  ss.setActiveSheet(d);
}

function doGet() {
  return json({ ok: true, app: 'sterling' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var body = JSON.parse(e.postData.contents);
    var ops = body.ops || [];
    var ss = SpreadsheetApp.getActive();
    var log = ss.getSheetByName('Log');
    if (!log) { setup(); log = ss.getSheetByName('Log'); }
    var last = log.getLastRow();
    var ids = last > 1 ? log.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var index = {};
    ids.forEach(function (id, i) { index[id] = i + 2; });
    var toDelete = [];
    var appends = [];
    ops.forEach(function (op) {
      if (!op || !op.id) return;
      var id = String(op.id);
      if (op.op === 'upsert' && op.row && op.row.length === HEAD.length) {
        var row = op.row.slice();
        row[0] = id;
        if (index[id]) log.getRange(index[id], 1, 1, HEAD.length).setValues([row]);
        else { appends.push(row); index[id] = -1; }
      } else if (op.op === 'delete') {
        if (index[id] > 0) toDelete.push(index[id]);
        appends = appends.filter(function (r) { return r[0] !== id; });
        delete index[id];
      }
    });
    if (appends.length) log.getRange(log.getLastRow() + 1, 1, appends.length, HEAD.length).setValues(appends);
    toDelete.sort(function (a, b) { return b - a; }).forEach(function (r) { log.deleteRow(r); });
    return json({ ok: true, applied: ops.length });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
