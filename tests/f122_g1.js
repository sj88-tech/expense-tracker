// 1.22 fixes, group 1: amounts, currencies, numbers and date words the parser read wrong.
// Run: node tests/f122_g1.js (from the repo folder or the tests folder)
const path = require('path');
const ROOT = path.join(__dirname, '..');
require(path.join(ROOT, 'parser.js'));
const XT = globalThis.XT;
let fails = 0;
const check = (name, ok, got) => { if (ok) console.log('ok  ', name); else { fails++; console.log('FAIL', name, '|', JSON.stringify(got)); } };
const P = (t, ctx) => XT.parseText(t, ctx || {});
const pick = d => ({ type: d.type, amount: d.amount, currency: d.currency, date: d.date, title: d.title, split: d.split });

/* ---------- B009: a decimal amount in "X owes me 12.35" is not cut in two ---------- */
{
  let d = P('Priya owes me 12.35 for the cab');
  check('B009 "Priya owes me 12.35 for the cab": Priya owes 12.35, no 35 bill', d.split && d.split.person === 'Priya' && d.split.share === 12.35 && d.amount === 12.35, pick(d));
  d = P('Priya owes me 7.50');
  check('B009 "Priya owes me 7.50": share 7.5', d.split && d.split.share === 7.5 && d.amount === 7.5, pick(d));
  d = P('dinner 3000 Rahul owes me 250.50 for the tickets');
  check('B009 "dinner 3000 Rahul owes me 250.50": bill 3000, Rahul owes 250.50', d.amount === 3000 && d.split && d.split.share === 250.5, pick(d));
  d = P('dinner 3000 Priya owes me 1200');
  check('B009 whole numbers unchanged: bill 3000, Priya owes 1200', d.amount === 3000 && d.split && d.split.share === 1200, pick(d));
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
