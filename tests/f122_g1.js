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

/* ---------- B031: "3 euros 50" is 3.50 euros, not 50 ---------- */
{
  const cases = [['coffee 3 euros 50', 3.5, 'EUR'], ['lunch 12 dollars 99', 12.99, 'USD'], ['taxi 30 dollars 50', 30.5, 'USD'], ['coffee 5 sgd 50', 5.5, 'SGD'],
    ['lunch 12 dollars 99 at Brightleaf', 12.99, 'USD'], ['3 dollars 50 cents', 3.5, 'USD']];
  for (const [t, a, c] of cases) { const d = P(t); check('B031 "' + t + '": ' + c + ' ' + a, d.amount === a && d.currency === c, pick(d)); }
  let d = P('coffee 5 dollars 50', { currency: 'SGD', dollar: 'SGD' });
  check('B031 "coffee 5 dollars 50" at a Singapore home: SGD 5.50', d.amount === 5.5 && d.currency === 'SGD', pick(d));
  d = P('99 rupees 50 paise');
  check('B031 "99 rupees 50 paise" still 99.5 (L012)', d.amount === 99.5, pick(d));
  d = P('coffee 3 euros 50 rupees');
  check('B031 "3 euros 50 rupees" is not joined into 3.50', d.amount !== 3.5, pick(d));
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
