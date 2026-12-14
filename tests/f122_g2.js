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

/* ---------- B025 + T09: who borrowed from whom ---------- */
{
  const a = P('rahul borrowed 500');
  ck('B025 "rahul borrowed 500": Rahul borrowed from you = lent to Rahul', a.type === 'lent' && a.person === 'Rahul', brief(a));
  const b = P('rahul ne mujhe 500 udhaar diye');
  ck('B025 "rahul ne mujhe 500 udhaar diye": he lent to you = borrowed from Rahul', b.type === 'borrowed' && b.person === 'Rahul', brief(b));
  const c = P('rahul ko 500 udhaar diye'), e = P('rahul se 500 udhaar liye'), f = P('i borrowed 500 from rahul'), g = P('borrowed 500 from priya');
  ck('B025 unchanged: "ko … udhaar diye" lent, "se … udhaar liye" borrowed, "I borrowed from Rahul", "borrowed from Priya"', c.type === 'lent' && e.type === 'borrowed' && f.type === 'borrowed' && f.person === 'Rahul' && g.type === 'borrowed' && g.person === 'Priya', [c.type, e.type, f.type, g.type]);
  const t = P('Meera borrowed 400 from me', { people: [] });
  ck('T09 "Meera borrowed 400 from me" (new name): lent, person Meera', t.type === 'lent' && t.person === 'Meera' && t.title === 'Lent to Meera', brief(t));
  const y = P('yesterday borrowed 2000');
  ck('B025 "yesterday borrowed 2000" is still you borrowing', y.type === 'borrowed' && !y.person, brief(y));
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exitCode = fails ? 1 : 0;
