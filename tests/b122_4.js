// 1.22 baseline (part 4, parser): locks in ledger lines that no test checked yet. Runs on 1.21 as it is.
//   L114  income that moves to your own account stays income; a counted card bill or cash goes to Misc, an EMI or wallet keeps its bucket
//   L015  after one correction ("make that 350") takes a piece out, the next correction in the same note still applies
//   L061  with several travel things named, the first one mentioned decides the travel sub (old and 1.17 layouts)
// From the tests folder: node b122_4.js
require('../parser.js'); const X = globalThis.XT; X.setRegions(['in']);
const ctx = { today: new Date(2026, 11, 12), people: ['Rahul', 'Priya'], incomeSources: ['Northwind', 'Brightleaf'], learn: {} };
let bad = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) bad++; };
const one = (t, c) => { const r = X.parseMany(t, c || ctx); return r.length === 1 ? r[0] : { many: r.map(d => [d.type, d.bucket, d.sub, d.amount]) }; };
const show = d => d.many ? d : [d.type, d.bucket, d.sub || null, d.amount, d.flow ? d.flow.kind : null, d.flowSet || null];

// ---- L114 · applyFlow ----
X.setBuckets(X.STARTER_BUCKETS([]));
for (const t of ['salary 50000 to my SBI account', 'salary 50000 credited to my hdfc account', 'Northwind paid 40000 to my SBI account']) {
  const d = one(t);
  check(`L114 "${t}" stays income (not a move between accounts)`, d.type === 'income' && !d.flow && !d.flowSet, show(d));
}
{
  const d = one('card bill 15000');
  check('L114 "card bill 15000" is a card-bill note that, counted, is spending in Misc', d.type === 'expense' && d.bucket === 'misc' && !d.sub && d.flow && d.flow.kind === 'bill' && d.flow.bucket === 'misc' && d.amount === 15000, show(d));
}
for (const t of ['took out 3000 cash', 'atm 2000']) {
  const d = one(t);
  check(`L114 "${t}": counted cash is spending in Misc`, d.type === 'expense' && d.bucket === 'misc' && d.flow && d.flow.kind === 'cash' && d.flow.bucket === 'misc', show(d));
}
{
  const d = one('fridge EMI 2000');
  check('L114 "fridge EMI 2000": a counted EMI keeps the bucket Sterling chose (Household)', d.type === 'expense' && d.flow && d.flow.kind === 'emi' && d.bucket === 'household' && d.flow.bucket === 'household' && d.sub === 'Shopping', show(d));
}
{
  const d = one('added 500 to paytm wallet');
  check('L114 "added 500 to paytm wallet": a counted top-up keeps its bucket (not Misc)', d.type === 'expense' && d.flow && d.flow.kind === 'wallet' && d.bucket !== 'misc' && d.flow.bucket === d.bucket, show(d));
}
{
  const d = one('SIP 5000');
  check('L114 "SIP 5000" stays an investment', d.type === 'investment' && !d.flow, show(d));
}
{
  const d = one('lent Rahul 2000');
  check('L114 a loan never changes ("lent Rahul 2000")', d.type === 'lent' && !d.flow && !d.flowSet, show(d));
}

// ---- L015 · corrections, one after another ----
X.setBuckets(X.DEFAULT_BUCKETS);
// the step back matters when a correction is its own piece ("no actually …", "sorry …"): without it the second correction eats the first
for (const [t, want] of [['coffee 300, no actually tea 350, cab 200, sorry auto 250', [350, 250]], ['Coffee 300. No actually tea 350. Cab 200. Sorry, auto 250.', [350, 250]],
  ['coffee 300, no actually it was tea 350, cab 200, sorry it was an auto 250', [350, 250]],
  ['coffee 300 make that 350, cab 200 make that 250', [350, 250]], ['coffee 300 make that 350 and cab 200 make that 250', [350, 250]],
  ['lunch 400 make that 450, tea 30 make that 40, cab 100 make that 120', [450, 40, 120]]]) {
  const r = X.parseMany(t, ctx).filter(d => !(d.part && d.part.skip)); const got = r.map(d => d.amount);
  check(`L015 "${t}" → ${want.join(' and ')}`, JSON.stringify(got) === JSON.stringify(want), got);
}

// ---- L061 · the first travel thing mentioned decides the sub ----
const TRAVEL = {
  'old layout (Family Travel)': [['cab to airport for flight with family 600', 'famtravel', 'Cab'], ['flight and cab for family trip 9000', 'famtravel', 'Flight'],
    ['cab to airport for the flight on our family trip 700', 'famtravel', 'Cab'], ['family trip flight and cab 9000', 'famtravel', 'Flight']],
  '1.17 layout (one Travel bucket)': [['cab to airport for flight 600', 'personal', 'Commute'], ['flight and cab 9000', 'travel', 'Flights'],
    ['hotel and flight 20000', 'travel', 'Stay'], ['flight and hotel 20000', 'travel', 'Flights'], ['train and cab 1200', 'travel', 'Cabs & trains']],
};
for (const [name, cases] of Object.entries(TRAVEL)) {
  X.setBuckets(name.startsWith('old') ? X.DEFAULT_BUCKETS : X.STARTER_BUCKETS([]));
  for (const [t, b, s] of cases) {
    const d = X.parseText(t, ctx); const m = one(t);
    check(`L061 ${name}: "${t}" → ${b} / ${s}`, d.bucket === b && d.sub === s && m.bucket === b && m.sub === s, [d.bucket, d.sub, m.bucket, m.sub]);
  }
}
X.setBuckets(X.DEFAULT_BUCKETS);
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
