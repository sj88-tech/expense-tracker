// 1.22 baseline (b122_2): L046, the rules engine on its own. "paid/gave/sent back X" with leading fillers = you repaid;
// "returned X to Amazon/store/shop/order" is not a repayment; "returned to me/us" = repaid to you; "X borrowed from me" = you lent.
// (b122_2.py checks the same through Speak in a browser.) Run: node tests/b122_2.js
require('../parser.js');
const XT = globalThis.XT;
let fail = 0, n = 0;
const ck = (name, ok, got) => { n++; if (!ok) { fail++; console.log('FAIL', name, '| got', JSON.stringify(got)); } else console.log('ok  ', name); };
const opt = { today: new Date(2026, 11, 14), people: ['Rahul', 'Priya', 'Kabir'], incomeSources: ['Salary'] };
const P = t => { const r = XT.parseText(t, opt); return { type: r.type, person: r.person || null, bucket: r.bucket, amount: r.amount }; };

const CASES = [
  // [said, type, person, amount]
  ['paid back 500 to Rahul', 'repaid_by_me', 'Rahul', 500],
  ['today finally paid back Rahul 500', 'repaid_by_me', 'Rahul', 500],
  ['finally paid back 1200 to Priya', 'repaid_by_me', 'Priya', 1200],
  ['kal paid back 300 to Priya', 'repaid_by_me', 'Priya', 300],
  ['kal gave back 300 to Priya', 'repaid_by_me', 'Priya', 300],
  ['today sent back 650 to Kabir', 'repaid_by_me', 'Kabir', 650],
  ['Rahul returned 500 to me', 'repaid_to_me', 'Rahul', 500],
  ['Priya returned 900 to us', 'repaid_to_me', 'Priya', 900],
  ['Rahul borrowed 500 from me', 'lent', 'Rahul', 500],
  ['Kabir borrowed 400 from me', 'lent', 'Kabir', 400],
];
for (const [t, type, person, amount] of CASES) {
  const r = P(t);
  ck(`"${t}" = ${type} · ${person}`, r.type === type && r.person === person && r.amount === amount, r);
}
for (const t of ['returned 800 to Amazon', 'returned 450 to the store', 'returned 1200 to the shop', 'returned 300 to the order']) {
  const r = P(t);
  ck(`"${t}" is not a repayment`, !['repaid_by_me', 'repaid_to_me', 'lent', 'borrowed'].includes(r.type) && !r.person && r.bucket !== 'loans', r);
}
console.log(fail ? `FAILED ${fail} of ${n}` : 'all passed'); process.exit(fail ? 1 : 0);
