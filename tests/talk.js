// Long, natural notes (1.18.0): corrections, Hinglish numbers, "kal", totals said again, mixed kinds, rides back.
// The notes are in talk.txt. Run from tests/: node talk.js [ids or groups, e.g. C or C3]
const fs = require('fs');
require('../parser.js');
const TODAY = new Date(2026, 11, 12);
const ymd = n => { const x = new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate() - n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const base = { today: TODAY, people: ['Rahul', 'Priya', 'Amit', 'Neha', 'Rohan'], incomeSources: ['Salary', 'Freelance'], learn: {} };
const KIND = { spending: 'expense', income: 'income', refund: 'refund', lent: 'lent', borrowed: 'borrowed', repaid_to_me: 'repaid_to_me', repaid_by_me: 'repaid_by_me' };
const CUR = { '₹': 'INR', 'S$': 'SGD', MYR: 'MYR', THB: 'THB', USD: 'USD', AED: 'AED' };
// Too subtle for rules: Gemini reads these ("the rest on stationery", "after today's coffee of 150 that she paid")
const GEMINI = { E13: 1, H3: 1, H10: 1, J5: 1, K2: 1 };
// Wait on the "plus" rule: different things said with "plus" become their own entries
const LATER = { B3: 1 };
const only = process.argv.slice(2);
let pass = 0, fail = 0, none = 0, left = 0; const out = [];
for (const line of fs.readFileSync(__dirname + '/talk.txt', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^- \*\*([A-M]\d+)\*\* "(.+)" → (.+)$/); if (!m) continue;
  const [, id, note, exp] = m; if (only.length && !only.includes(id) && !only.includes(id[0])) continue;
  const f = exp.split(' · '), want = parseInt(f[0], 10);
  XT.setRegions([id[0] === 'L' ? 'sg' : 'in']);
  const ctx = Object.assign({}, base, id[0] === 'L' ? { homeCountry: 'sg', currency: 'SGD', dollar: 'SGD', homePack: 'sg' } : { currency: 'INR' });
  let L; try { L = XT.parseMany(note, ctx); } catch (e) { fail++; out.push(`FAIL ${id} threw ${e.message}`); continue; }
  const got = L.filter(d => !(d.part && d.part.skip));
  const read = got.map(d => `${d.type} ${d.currency} ${d.amount}${d.splitN ? ' split' + (d.splitN.n || '?') : ''} "${d.title}" ${d.date === ymd(0) ? 'T0' : d.date}`).join(' | ');
  if (want === 0) { none++; continue; } // a plan or a reminder: the app still shows it, and the person decides
  const bad = [];
  if (got.length !== want) bad.push(`want ${want} entries, got ${got.length}`);
  const items = (f[1] || '').split(/, (?=[₹S]|MYR|THB|USD|AED)/);
  items.forEach((it, k) => {
    const a = it.match(/(₹|S\$|MYR |THB |USD |AED )([\d,]+(?:\.\d+)?)/); if (!a) return;
    const v = parseFloat(a[2].replace(/,/g, '')), cur = CUR[a[1].trim()];
    const d = got.length === items.length ? got[k] : got.find(x => Math.abs(x.amount - v) < 0.01);
    if (!d || Math.abs(d.amount - v) > 0.01) bad.push(`amount ${a[1]}${a[2]}`);
    else if (d.currency !== cur) bad.push(`currency ${cur}, got ${d.currency}`);
    const kk = it.match(/\((spending|income|refund|borrowed|lent)\)/); if (kk && d && d.type !== KIND[kk[1]]) bad.push(`kind ${kk[1]}, got ${d.type}`);
  });
  const day = (f[2] || '').match(/^T(-?\d)$/);
  if (day && got.some(d => d.date !== ymd(-Number(day[1])))) bad.push(`day T${day[1]}`);
  const kind = (f[f.length - 1] || '').split(/[ (]/)[0];
  if (KIND[kind] && !items.some(it => /\((spending|income|refund|borrowed|lent)\)/.test(it)) && got.some(d => d.type !== KIND[kind])) bad.push(`kind ${kind}`);
  if (!bad.length) { pass++; if (GEMINI[id] || LATER[id]) out.push(`now right: ${id} (take it off the list)`); continue; }
  if (GEMINI[id] || LATER[id]) { left++; continue; }
  fail++; out.push(`FAIL ${id} ${bad.join('; ')}\n     "${note}"\n     got ${read}`);
}
out.forEach(x => console.log(x));
console.log(`talk ${pass}/${pass + fail + left} right${left ? `, ${left} left to Gemini or the plus rule` : ''}${none ? `, ${none} plans shown as they are` : ''}${fail ? `, ${fail} failures` : ''}`);
process.exitCode = fail ? 1 : 0;
