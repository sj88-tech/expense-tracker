// 1.22 baseline (part 3, parser): ledger lines no test checked yet. Run: node tests/b122_3.js
// L042  a day with a month ("5 March", "5th of March", "March 5th") is that date this year, or last year if still ahead;
//       invalid days (31 Feb) are ignored; the title drops "on 5 March".
// L057  dishes with an ingredient word go to Food, not Grocery; a grocery shop named in the note still wins.
require('../parser.js');
const X = globalThis.XT;
X.setRegions(['in']);
const IN = { today: new Date(2026, 11, 12), people: ['Rahul', 'Priya'], incomeSources: ['Northwind', 'Brightleaf'], learn: {} };
let fails = 0;
const ck = (name, ok, got) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : '  | got ' + JSON.stringify(got))); if (!ok) fails++; };
const one = (t, ctx) => X.parseText(t, ctx || IN);
const dt = (t, ctx) => { const d = one(t, ctx); return [d.date, d.title]; };

// L042: today is 12 Dec 2026
for (const t of ['lunch 400 on 5 March', 'lunch 400 on 5th of March', 'lunch 400 on March 5th', 'lunch 400 on the 5th of March', 'lunch 400 on 5 Mar', 'lunch on 5 March 400'])
  ck(`L042 "${t}": 5 March this year, title "Lunch"`, JSON.stringify(dt(t)) === JSON.stringify(['2026-03-05', 'Lunch']), dt(t));
ck('L042 "dinner 600 on 28 December": still ahead, so last year', JSON.stringify(dt('dinner 600 on 28 December')) === JSON.stringify(['2025-12-28', 'Dinner']), dt('dinner 600 on 28 December'));
ck('L042 "dinner 600 on December 20th": last year', dt('dinner 600 on December 20th')[0] === '2025-12-20', dt('dinner 600 on December 20th'));
ck('L042 "dinner 600 on 13 December": tomorrow is still ahead, so last year', dt('dinner 600 on 13 December')[0] === '2025-12-13', dt('dinner 600 on 13 December'));
ck('L042 "dinner 600 on 12 December": today is this year', dt('dinner 600 on 12 December')[0] === '2026-12-12', dt('dinner 600 on 12 December'));
ck('L042 "cab 200 on 31 Feb": ignored, today, title "Cab"', JSON.stringify(dt('cab 200 on 31 Feb')) === JSON.stringify(['2026-12-12', 'Cab']), dt('cab 200 on 31 Feb'));
ck('L042 "lunch 400 on 31 April": ignored', dt('lunch 400 on 31 April')[0] === '2026-12-12', dt('lunch 400 on 31 April'));
ck('L042 "lunch 400 on 30 April": a real day is kept', dt('lunch 400 on 30 April')[0] === '2026-04-30', dt('lunch 400 on 30 April'));
ck('L042 "cab 200 on 29 Feb" in 2026 (not a leap year): ignored', dt('cab 200 on 29 Feb')[0] === '2026-12-12', dt('cab 200 on 29 Feb'));
const FEB = { today: new Date(2026, 1, 10), people: [], incomeSources: [], learn: {} };
ck('L042 on 10 Feb 2026, "lunch 400 on 28 Feb": still ahead, so 2025', dt('lunch 400 on 28 Feb', FEB)[0] === '2025-02-28', dt('lunch 400 on 28 Feb', FEB));
ck('L042 on 10 Feb 2026, "lunch 400 on 5 March": 2025', dt('lunch 400 on 5 March', FEB)[0] === '2025-03-05', dt('lunch 400 on 5 March', FEB));

// L057
const cat = t => { const d = one(t); return [d.bucket, d.sub, d.amount]; };
for (const [t, a] of [['fruit salad 120', 120], ['curd rice 90', 90], ['egg roll 60', 60], ['bread omelette 80', 80]])
  ck(`L057 "${t}": Food, not Grocery`, JSON.stringify(cat(t)) === JSON.stringify(['personal', 'Food', a]), cat(t));
for (const t of ['fruit salad from blinkit 120', 'curd rice from zepto 90', 'egg roll from bigbasket 60'])
  ck(`L057 "${t}": the grocery shop wins`, cat(t)[0] === 'household' && cat(t)[1] === 'Grocery', cat(t));
for (const t of ['fruit 120', 'curd 90', 'eggs 60'])
  ck(`L057 "${t}": the plain ingredient is still Grocery`, cat(t)[1] === 'Grocery', cat(t));

console.log(fails ? `FAILED: ${fails}` : 'all passed');
process.exit(fails ? 1 : 0);
