// 1.22 fixes, group g6 (Gemini and scanning), the Node half of f122_g6.py.
//   B050 amountsOk reads amounts said in words ("forty rupees", "twenty five", "two lakh")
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

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exitCode = fails ? 1 : 0;
