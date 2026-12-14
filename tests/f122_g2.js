// 1.22 fixes, group g2: what a note means (kinds, loans, splits, lists, corrections, titles). Each block names the bug it locks in.
// Run: node tests/f122_g2.js (from the repo folder or the tests folder)
const path = require('path');
require(path.join(__dirname, '..', 'parser.js'));
const XT = globalThis.XT;
XT.setRegions(['in']);
XT.setBuckets(XT.STARTER_BUCKETS(['Mom', 'Dad', 'Kabir']));
let fails = 0;
const ck = (name, ok, got) => { if (ok) console.log('ok  ', name); else { fails++; console.log('FAIL', name, '|', JSON.stringify(got)); } };
const CTX = { today: new Date(2026, 11, 14), people: ['Rahul', 'Priya', 'Asha', 'Kabir'], incomeSources: ['Salary', 'Northwind', 'Brightleaf'], learn: {}, homeCountry: 'in', currency: 'INR', dollar: 'USD', homePack: 'in' };
const P = (t, x) => XT.parseText(t, Object.assign({}, CTX, x || {}));
const M = (t, x) => XT.parseMany(t, Object.assign({}, CTX, x || {})).filter(d => !(d.part && d.part.skip));
const brief = d => ({ type: d.type, amount: d.amount, person: d.person || null, title: d.title, bucket: d.bucket, sub: d.sub });
const list = t => M(t).map(d => [d.type, d.amount, d.title]);

/* ---------- B024: "gave <person> <amount> back" is paying them back, not a new loan ---------- */
for (const [t, who, amt] of [['gave Priya 1000 back', 'Priya', 1000], ['gave priya back 1000', 'Priya', 1000], ['finally gave rahul his 500 back', 'Rahul', 500], ['paid Asha 300 back', 'Asha', 300]]) {
  const d = P(t);
  ck(`B024 "${t}" = paid back ${who}`, d.type === 'repaid_by_me' && d.person === who && d.amount === amt && d.title === 'Paid back ' + who, brief(d));
}
{
  const d = P('zomato gave 100 back');
  ck('B024 "zomato gave 100 back" is a refund, not a loan to Zomato', d.type === 'refund' && !d.person && d.bucket !== 'loans', brief(d));
  const g = P('gave Priya 1000, she will return it');
  ck('B024 "gave Priya 1000, she will return it" is still a loan to Priya', g.type === 'lent' && g.person === 'Priya', brief(g));
  const m = P('gave me 500 back');
  ck('B024 "gave me 500 back" is still money back to you', m.type === 'repaid_to_me', brief(m));
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exitCode = fails ? 1 : 0;
