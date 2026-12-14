// 1.22 fixes, group g6 (Gemini and scanning), the Node half of f122_g6.py.
//   B050 amountsOk reads amounts said in words ("forty rupees", "twenty five", "two lakh")
//   B048 the sheet script doesn't stay on the slow Flash model after one Flash-Lite hiccup
// Run: node tests/f122_g6.js (from the repo folder or the tests folder)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const check = (name, ok, got) => { if (ok) console.log('ok  ', name); else { fails++; console.log('FAIL', name, '|', JSON.stringify(got)); } };

require(path.join(ROOT, 'parser.js'));
const XT = globalThis.XT;
const IN = { currency: 'INR', today: new Date(2026, 11, 14) };

/* ---------- B050 ---------- */
{
  const ok = (s, a) => XT.AI.amountsOk(s, a, IN);
  check('B050 "dosa forty rupees and coffee thirty rupees": 70 (40 + 30) is in the words', ok('dosa forty rupees and coffee thirty rupees', [70]));
  check('B050 …and so are 40 and 30 on their own', ok('dosa forty rupees and coffee thirty rupees', [40, 30]));
  check('B050 "tea twenty rupees and samosa thirty rupees": 20 and 30', ok('tea twenty rupees and samosa thirty rupees', [20, 30], IN));
  check('B050 "chai for twenty five rupees": 25', ok('chai for twenty five rupees', [25]));
  check('B050 "rent two lakh": 200000', ok('rent two lakh', [200000]));
  check('B050 "rent eighteen thousand": 18000', ok('rent eighteen thousand', [18000]));
  // still refused: a number that isn't in the words at all
  check('B050 still refused: "Coffee with Priya" 150', !ok('Coffee with Priya', [150]));
  check('B050 still refused: "dosa forty rupees" 999', !ok('dosa forty rupees', [999]));
  check('B050 still refused: "taxi 400" 999', !ok('taxi 400', [999]));
  check('B050 digits as before: "taxi 300 and 50 tip" 350', ok('taxi 300 and 50 tip', [350]));
}


/* ---------- B048 (sheet script) ---------- */
{
  const vm = require('vm');
  const src = fs.readFileSync(path.join(ROOT, 'google-sheet', 'Code.gs'), 'utf8');
  const props = {}; let mode = 'hiccup'; const asked = [];
  const ok = { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ type: 'expense', amount: 30, title: 'Tea', bucket: 'personal', confident: true }) }] } }] }) };
  const busy = { getResponseCode: () => 503, getContentText: () => '{"error":{"message":"The model is overloaded."}}' };
  const sb = {
    console, JSON, Math, Date,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    UrlFetchApp: { fetch: (url) => { const m = url.split('/models/')[1].split(':')[0]; asked.push(m); return mode === 'hiccup' && /lite/.test(m) ? busy : ok; } },
  };
  vm.createContext(sb); vm.runInContext(src + ';this.aiCall = aiCall;', sb);
  const r1 = sb.aiCall('KEY', 'sys', 'tea 30', {});
  check('B048 sheet: the Flash-Lite hiccup still gets an answer from Flash', r1.ok && r1.model === 'gemini-3.6-flash', r1);
  check('B048 sheet: …but the slow Flash model is not remembered', props.GEMINI_MODEL_V2 !== 'gemini-3.6-flash', props);
  mode = 'fine'; asked.length = 0;
  const r2 = sb.aiCall('KEY', 'sys', 'tea 30', {});
  check('B048 sheet: the next call asks Flash-Lite first again', r2.ok && asked[0] === 'gemini-3.1-flash-lite', asked);
  props.GEMINI_MODEL_V2 = 'gemini-3.6-flash'; asked.length = 0; // a script that got stuck before 1.22
  sb.aiCall('KEY', 'sys', 'tea 30', {});
  check('B048 sheet: a script already stuck on Flash asks Flash-Lite first', asked[0] === 'gemini-3.1-flash-lite', asked);
  props.GEMINI_MODEL_V2 = 'gemini-flash-lite-latest'; asked.length = 0;
  sb.aiCall('KEY', 'sys', 'tea 30', {});
  check('B048 sheet: a remembered Flash-Lite model is still asked first', asked[0] === 'gemini-flash-lite-latest', asked);
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exitCode = fails ? 1 : 0;
