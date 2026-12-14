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
  check('B009 "Priya owes me 12.35 for the cab": Priya owes 12.35, no 35 bill (a loan to her since B037)', d.type === 'lent' && d.person === 'Priya' && d.amount === 12.35 && !d.split, pick(d));
  d = P('Priya owes me 7.50');
  check('B009 "Priya owes me 7.50": she owes 7.5 (a loan to her since B037)', d.type === 'lent' && d.amount === 7.5 && !d.split, pick(d));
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

/* ---------- B033: order numbers, PNRs, trip ids, meter, shop and sector numbers are not the amount ---------- */
{
  const cases = [['train 1200 pnr 4512378', 1200], ['swiggy 389 order number 4521', 389], ['uber 240 trip id 99812', 240], ['electricity 1840 meter 5523', 1840],
    ['pizza 650 from shop no 1250', 650], ['cab 450 to sector 1830', 450], ['zomato order id 774512 dinner 560', 560], ['flight 8400 booking ref 552301', 8400]];
  for (const [t, a] of cases) { const d = P(t); check('B033 "' + t + '": ' + a + ', no wide digits in the title', d.amount === a && !/[\uFF10-\uFF19]/.test(d.title), pick(d)); }
  let d = P('meter 5523');
  check('B033 "meter 5523" alone is still read', d.amount === 5523, pick(d));
  d = P('auto meter 120 plus 20 tip');
  check('B033 "auto meter 120 plus 20 tip": a taxi or auto meter is the fare, 140', d.amount === 140, pick(d));
  d = P('bus 23 fare 40');
  check('B033 "bus 23 fare 40" still 40 "Bus fare" (L013)', d.amount === 40 && d.title === 'Bus fare', pick(d));
}

/* ---------- B034: a bare "hundred" or "thousand" is 100 or 1000 ---------- */
{
  const cases = [['auto for hundred', 100], ['paid hundred for parking', 100], ['thousand for groceries', 1000], ['cab for hundred fifty', 150],
    ['dinner thousand two hundred', 1200], ['a hundred for parking', 100], ['two thousand five hundred for shoes', 2500], ['lunch three hundred', 300]];
  for (const [t, a] of cases) { const d = P(t); check('B034 "' + t + '": ' + a, d.amount === a, pick(d)); }
}

/* ---------- B103: amounts written the euro, rupiah and dong way ---------- */
{
  const EUR = { currency: 'EUR', homeCountry: 'de' }, IDR = { currency: 'IDR', homeCountry: 'id' }, VND = { currency: 'VND', homeCountry: 'vn' };
  const cases = [['coffee 3,50', EUR, 3.5], ['groceries 1.234,56', EUR, 1234.56], ['lunch 12,90 euro', EUR, 12.9], ['dinner 45,5', EUR, 45.5],
    ['coffee 35.000', IDR, 35000], ['rent 4.500.000', IDR, 4500000], ['pho 45.000', VND, 45000], ['rent 4.500.000', EUR, 4500000],
    ['coffee 3.50', EUR, 3.5], ['coffee 35.000', EUR, 35], ['rent 1,50,000', {}, 150000], ['shoes 1,500', {}, 1500], ['tv 45,000', {}, 45000], ['lunch 12,90 euro', {}, 12.9]];
  for (const [t, ctx, a] of cases) { const d = P(t, ctx); check('B103 "' + t + '" (' + (ctx.currency || 'INR') + ' home): ' + a, d.amount === a, pick(d)); }
}

/* ---------- B003: words that only start like a month ("novels", "decaf", "Marriott") are not dates ---------- */
{
  const today = new Date(2026, 5, 14), T = { today };
  for (const t of ['bought 2 novels 700', '3 decaf lattes 450', '1 junk food 120', '2 margherita pizzas 900', '2 mayo sandwiches 300', 'Decathlon 25 dollars',
    'Marriott 20 dollars', '4 apricots 200', 'novel 25', 'octopus 20', 'junction 12 parking 100', '2 augmented reality tickets 900']) {
    const d = P(t, T); check('B003 "' + t + '" is dated today', d.date === '2026-06-14', pick(d));
  }
  for (const [t, dt] of [['lunch 400 on 5 March', '2026-03-05'], ['lunch 400 on 5th of March', '2026-03-05'], ['lunch 400 on March 5th', '2026-03-05'], ['dinner 900 on 3 dec', '2025-12-03'],
    ['dinner 900 on 3 dec.', '2025-12-03'], ['cab 300 on 2 sept', '2025-09-02'], ['cab 300 on 2nd september', '2025-09-02'], ['cab 300 on 31 feb', '2026-06-14']]) {
    const d = P(t, T); check('B003 real month names still date (L042): "' + t + '" → ' + dt, d.date === dt, pick(d));
  }
}

/* ---------- B032: pounds, francs, aussie and kiwi dollars, won ---------- */
{
  const cases = [['coffee 4 pounds', 4, 'GBP', 'Coffee'], ['fish and chips 12 pounds', 12, 'GBP', 'Fish and chips'], ['taxi 15 francs', 15, 'CHF', 'Taxi'],
    ['dinner 45 aussie dollars', 45, 'AUD', 'Dinner'], ['dinner 45 kiwi dollars', 45, 'NZD', 'Dinner'], ['bibimbap 15000 won', 15000, 'KRW', 'Bibimbap'],
    ['2 pounds of chicken 400', 400, 'INR', 'Chicken'], ['chicken 2 pounds 400', 400, 'INR', null], ['gym 2000 lost 5 pounds', 2000, 'INR', null], ['coffee 4 pounds sterling', 4, 'GBP', 'Coffee']];
  for (const [t, a, c, ti] of cases) { const d = P(t); check('B032 "' + t + '": ' + c + ' ' + a + (ti ? ' "' + ti + '"' : ''), d.amount === a && d.currency === c && (!ti || d.title === ti), pick(d)); }
  // weights and "won" as a verb are not money
  for (const [t, a] of [['gym 2000 lost 15 pounds', 2000], ['we 2 won the match 500', 500], ['lottery ticket 100 won 500', 500]]) { const d = P(t); check('B032 "' + t + '" stays ' + a + ' INR', d.amount === a && d.currency === 'INR', pick(d)); }
  // several entries in one note
  for (const [t, want] of [['taxi 15 francs and coffee 6 francs', '15 CHF Taxi;6 CHF Coffee'], ['dinner 45 kiwi dollars and cab 20 kiwi dollars', '45 NZD Dinner;20 NZD Cab'], ['coffee 4 pounds, cab 12 pounds', '4 GBP Coffee;12 GBP Cab']]) {
    const got = XT.parseMany(t, {}).map(x => x.amount + ' ' + x.currency + ' ' + x.title).join(';'); check('B032 "' + t + '" → ' + want, got === want, got);
  }
}

/* ---------- T01: a date said first, or without "on", leaves no month word in the title (L042) ---------- */
{
  const ctx = { today: new Date(2026, 11, 12) };
  for (const t of ['on 5 March lunch 400', 'lunch 400 5 March', 'lunch 400 March 5', 'lunch 400 March 5th', 'on March 5 lunch 400', '5 March lunch 400', 'lunch 400 on 5 March', 'lunch 400 on the 5th of march']) {
    const d = P(t, ctx), m = XT.parseMany(t, ctx);
    check('T01 "' + t + '": 2026-03-05 "Lunch"', d.date === '2026-03-05' && d.title === 'Lunch' && m.length === 1 && m[0].title === 'Lunch', pick(d));
  }
  // a month without a day, or with a number too big to be a day, stays in the title
  for (const [t, ti] of [['march rent 25000', 'March rent'], ['lunch march 50', 'Lunch march']]) { const d = P(t, ctx); check('T01 "' + t + '" keeps "' + ti + '"', d.title === ti, pick(d)); }
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
