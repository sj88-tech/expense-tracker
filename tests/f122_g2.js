// 1.22 fixes, group g2: what a note means (kinds, loans, splits, lists, corrections, titles). Each block names the bug it locks in.
// Run: node tests/f122_g2.js (from the repo folder or the tests folder)
const path = require('path');
require(process.env.XT_PARSER || path.join(__dirname, '..', 'parser.js')); // XT_PARSER: try an older parser.js (to see a check fail before its fix)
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

/* ---------- B026: lists said without commas keep every amount ---------- */
for (const [t, want] of [['movie 600 popcorn 300', 900], ['coffee 300 cake 200', 500], ['lunch 300 coffee 100 and cab 200', 600], ['Paid electricity 1840 water 300 and gas 1100', 3240], ['mom 2000 dad 1000', 3000], ['tea 20 tea 20 tea 20', 60], ['coffee 200 an cab 300', 500], ['coffee 200 after that cab 300', 500]]) {
  const g = XT.groupMany(M(t), t), sum = g.reduce((a, d) => a + d.amount, 0);
  ck(`B026 "${t}" adds up to ${want}`, Math.abs(sum - want) < 0.01 && g.length >= 1, g.map(d => [d.amount, d.title]));
}
{
  const g = M('mom 2000 dad 1000');
  ck('B026 "mom 2000 dad 1000": Given to Mom 2000 and Given to Dad 1000', g.length === 2 && g[0].title === 'Given to Mom' && g[1].title === 'Given to Dad', g.map(brief));
  for (const [t, a] of [['300 to 400 for dinner', 1], ['uber 250 to office', 1], ['bus 23 fare 40', 1], ['2 coffees 300', 1], ['coffee 300 or 400', 1]]) ck(`B026 "${t}" stays one entry`, M(t).length === a, list(t));
}

/* ---------- B027: income said with a spend that has no verb keeps the spend ---------- */
for (const [t, want] of [['salary 85000 and coffee 200', 'income 85000|expense 200'], ['salary 85000, rent 25000', 'income 85000|expense 25000'], ['rent 25000 and salary 85000', 'expense 25000|income 85000'], ['northwind paid 50000 and lunch 300', 'income 50000|expense 300']]) {
  const got = M(t).map(d => d.type + ' ' + d.amount).join('|');
  ck(`B027 "${t}" = ${want}`, got === want, got);
}
for (const t of ['salary 50000 and 5000 tax', 'lent rahul 500 and cab 200']) ck(`B027 "${t}" still one entry (L021, L026)`, M(t).length === 1, list(t));

/* ---------- B035 (+ R4 note "got 2000 from mom and 500"): money from family is money in ---------- */
for (const t of ['mom sent me 2000', 'dad gave me 5000', 'received 2000 from dad', 'dad transferred 5000 to me', 'pocket money 2000 from dad', 'gift money 5000 from mama', 'got 2000 from mom']) {
  const d = P(t);
  ck(`B035 "${t}" is income`, d.type === 'income' && d.bucket === 'income', brief(d));
}
for (const [t, ty] of [['sent mom 5000', 'expense'], ['gave dad 5000', 'expense'], ['sent 5000 to mom', 'expense'], ['mummy ne 2000 bheje', 'income'], ['got 2000 back from mom', 'repaid_to_me'], ['borrowed 5000 from dad', 'borrowed']]) {
  const d = P(t);
  ck(`B035 unchanged: "${t}" = ${ty}`, d.type === ty, brief(d));
}
{
  const got = M('got 2000 from mom and 500').map(d => d.type + ' ' + d.amount).join('|');
  ck('R4 note "got 2000 from mom and 500" = two incomes', got === 'income 2000|income 500', got);
}

/* ---------- B036: more ways of saying a loan was paid back ---------- */
for (const [t, ty, who, amt] of [['returned priya 1000', 'repaid_by_me', 'Priya', 1000], ['transferred 1000 back to priya', 'repaid_by_me', 'Priya', 1000], ['2000 back from asha', 'repaid_to_me', 'Asha', 2000], ['received 500 from rahul', 'repaid_to_me', 'Rahul', 500], ['rahul gave me 500', 'repaid_to_me', 'Rahul', 500], ['rahul sent me 500', 'repaid_to_me', 'Rahul', 500], ['rahul paid 300 of the 500 he owes me', 'repaid_to_me', 'Rahul', 300], ['rahul ko 500 lautaye', 'repaid_by_me', 'Rahul', 500], ['rahul ke 500 wapas kar diye', 'repaid_by_me', 'Rahul', 500], ['rahul se 500 liye', 'borrowed', 'Rahul', 500]]) {
  const d = P(t);
  ck(`B036 "${t}" = ${ty} ${who} ${amt}`, d.type === ty && d.person === who && d.amount === amt && d.bucket === 'loans', brief(d));
}
for (const [t, ty] of [['returned the shirt 1299', 'refund'] /* not paying a person back; B041 made it a refund */, ['transferred 1000 back to my account', 'transfer'], ['rahul ne 500 lautaye', 'repaid_to_me'], ['Priya paid me back 2000', 'repaid_to_me'], ['took 500 from rahul', 'borrowed'], ['received 500 from amazon', 'expense'], ['northwind paid me 50000', 'income']]) {
  const d = P(t);
  ck(`B036 unchanged: "${t}" = ${ty}`, d.type === ty, brief(d));
}

/* ---------- B028 + T07: corrections inside a list keep the other items, count the corrected one once, and title it by the new thing ---------- */
const listG = t => XT.groupMany(M(t), t).map(d => [d.type, d.amount, d.title, d.person || ''].join(' ')).join(' | ');
for (const [t, want] of [
  ['coffee 120 and cab 200 no sorry cab 250', 'expense 120 Coffee  | expense 250 Cab '],
  ['coffee 120 and cab 200, actually cab was 250', 'expense 120 Coffee  | expense 250 Cab '],
  ['coffee 200, oh wait it was 250', 'expense 250 Coffee '],
  ['petrol 2000 no petrol 1500', 'expense 1500 Petrol '],
  ['lent rahul 500 no priya 500', 'lent 500 Lent to Priya Priya'],
  ['coffee 300, no actually tea 350', 'expense 350 Tea '],
  ['coffee 300, no actually tea 350, cab 200, sorry auto 250', 'expense 350 Tea  | expense 250 Auto '],
  ['coffee 300, no actually it was tea 350', 'expense 350 Tea '],
  ['lunch 400 no actually dinner 450', 'expense 450 Dinner '],
  ['lunch 400 and cab 200 i mean auto 250', 'expense 400 Lunch  | expense 250 Auto '],
  ['coffee 200 sorry not coffee tea 200', 'expense 200 Tea '],
]) { const got = listG(t); ck(`B028 "${t}" = ${want}`, got === want, got); }
{
  const ds = M('lunch 300 and dinner 500 sorry dinner 600'), sum = ds.reduce((a, d) => a + d.amount, 0);
  ck('B028 "lunch 300 and dinner 500 sorry dinner 600" = lunch 300 + dinner 600', sum === 900 && ds.length === 2 && ds[1].title === 'Dinner', ds.map(brief));
  const y = P('spent 400 on lunch yesterday no today');
  ck('B028 "spent 400 on lunch yesterday no today" is today, titled Lunch', y.date === '2026-12-14' && y.title === 'Lunch', [y.date, y.title]);
  for (const [t, want] of [['coffee 300 no sorry 350', 'expense 350 Coffee '], ['Lent Rahul 500, no actually he lent me 500', 'borrowed 500 Borrowed from Rahul Rahul'], ['lunch 300, actually also coffee 100', 'expense 400 Lunch & coffee ']]) { const got = listG(t); ck(`B028 unchanged: "${t}" = ${want}`, got === want, got); }
}

/* ---------- B019 + T04, B029, B030, B051: who a split is with ---------- */
const sp = d => d.splitN ? 'N' + d.splitN.n + ':' + d.splitN.names.join('+') + (d.splitN.payer !== 'me' ? ' payer ' + d.splitN.payer : '') : d.split ? 'with ' + d.split.person + ' ' + d.split.share : 'none';
for (const [t, want] of [
  ['cab 900 split 3 ways with Rahul and Priya', 'N3:Rahul+Priya'], ['cab 900 split three ways with rahul and priya', 'N3:Rahul+Priya'],
  ['cab 900 split 3 ways between rahul, priya and me', 'N3:Rahul+Priya'], ['dinner 4000 split 4 ways with Rahul, Priya and Kabir', 'N4:Rahul+Priya+Kabir'],
  ['dinner 4000 split 4 ways with Priya', 'N4:Priya'], ['dinner 4000 split 4 ways with Priya and Kabir', 'N4:Priya+Kabir'],
  ['dinner 2200 split equally', 'Nnull:'], ['dinner 2200 split evenly', 'Nnull:'], ['dinner 2200 split with everyone', 'Nnull:'], ['dinner 2200 split it with friends', 'Nnull:'],
  ['split cab 600 with rahul', 'with Rahul 300'], ['split cab 600 with rahul and priya', 'N3:Rahul+Priya'],
  ['split dinner 3000 with asha', 'with Asha 1500'], ['split the cab 600 with rahul', 'with Rahul 300'], ['rahul and I split the cab 600', 'with Rahul 300'],
  ['dinner 2200 we split it', 'Nnull:'], ['lunch 900 split with the team', 'Nnull:'], ['dinner 3000 split between asha rahul and me', 'N3:Asha+Rahul'],
  ['dinner 1200 split with rahul and cab 300 and snacks 150', 'with Rahul 600'], ['lunch 300 with Priya split equally', 'with Priya 150'],
  ['dinner 3000 split with priya', 'with Priya 1500'], ['dinner 1000 split with Rahul and Priya', 'N3:Rahul+Priya'], ['dinner 4000 split 4 ways', 'N4:'],
  ['cab 900 split', 'Nnull:'], ['split 600 between me, Rahul and Priya', 'N3:Rahul+Priya'], ['dinner 3000 split with meera', 'with Meera 1500'],
]) { const d = P(t); ck(`B019/B029/B030/B051 "${t}" = ${want}`, sp(d) === want && d.amount === (Number((t.match(/\d+/) || [])[0])), [sp(d), d.amount]); }

/* ---------- B037: "<name> owes me <amount>" with no bill said is money lent to them ---------- */
for (const [t, who, amt] of [['rahul owes me 500', 'Rahul', 500], ['Priya owes me 1200', 'Priya', 1200], ['asha owes me 300 for the movie', 'Asha', 300], ['Priya owes me 1200 for the cab', 'Priya', 1200]]) {
  const d = P(t);
  ck(`B037 "${t}" = lent to ${who} ${amt}`, d.type === 'lent' && d.person === who && d.amount === amt && !d.split && d.bucket === 'loans', brief(d));
}
{
  const d = P('dinner 3000 and priya owes me 1200');
  ck('B037 unchanged: "dinner 3000 and priya owes me 1200" is a 3000 bill with Priya owing 1200 (L099)', d.type === 'expense' && d.amount === 3000 && d.split && d.split.person === 'Priya' && d.split.share === 1200, brief(d));
}

/* ---------- B038 + B096: when someone else paid, the title is the thing, and "my share is N" makes their split ---------- */
for (const [t, title, split] of [['rahul paid 500 for lunch', 'Lunch', 'none'], ['Rahul paid 1000 for the cab, split 3 ways', 'Cab', 'N3: payer Rahul'], ['Rahul paid 6000 for the taxi, split 3 ways', 'Taxi', 'N3: payer Rahul'], ['Priya paid 4500 for lunch split 3 ways', 'Lunch', 'N3: payer Priya'], ['paid 500 to rahul for the concert tickets', 'Concert tickets', 'none'], ['asha paid 3000 for dinner my share is 1500', 'Dinner', 'N2: payer Asha'], ['taxi 6000 paid by Rahul split 3 ways', 'Taxi', 'N3: payer Rahul'], ['Cab 640, Priya paid, my half is 320', 'Cab', 'N2: payer Priya']]) {
  const d = P(t);
  ck(`B038/B096 "${t}" = "${title}" ${split}`, d.title === title && sp(d) === split, [d.title, sp(d), d.amount]);
}
{
  const d = P('Rahul paid 6000 for the taxi, split 3 ways'), es = XT.draftToEntries(d, 1, (() => { let n = 0; return () => 'id' + (n++); })());
  ck('B096 the borrowed entry reads "Split: Taxi"', es.some(e => e.type === 'borrowed' && e.title === 'Split: Taxi' && e.person === 'Rahul'), es.map(e => [e.type, e.title, e.amount]));
  const a = P('asha paid 3000 for dinner my share is 1500'), ea = XT.draftToEntries(a, 1, (() => { let n = 0; return () => 'id' + (n++); })());
  ck('B038 "asha paid 3000 for dinner my share is 1500": your 1500 + borrowed 1500 from Asha', ea.some(e => e.type === 'expense' && e.amount === 1500) && ea.some(e => e.type === 'borrowed' && e.amount === 1500 && e.person === 'Asha'), ea.map(e => [e.type, e.amount, e.person]));
  const m = P('my share was 12k');
  ck('B038 unchanged: "my share was 12k" = 12,000 (L014)', m.amount === 12000 && !m.splitN, [m.amount, sp(m)]);
}

/* ---------- B041 + R4 notes: selling, dividends, stipends, bonus are money in; a returned thing is a refund; grams of gold is an investment ---------- */
for (const [t, type, extra] of [['sold my old phone for 8000', 'income'], ['got 8000 for my old phone', 'income'], ['dividend 1200', 'income'], ['stipend 15000', 'income'], ['bonus 10000', 'income'], ['returned the shirt 1299', 'refund', 'Shirt refund'], ['bought 10 grams of gold 65000', 'investment', 'Gold']]) {
  const d = P(t);
  ck(`B041 "${t}" = ${type}${extra ? ' "' + extra + '"' : ''}`, d.type === type && (!extra || d.title === extra) && (type !== 'income' || d.bucket === 'income'), brief(d));
}
for (const [t, want] of [['salary credited 90000 and 5000 bonus', 'income 90000|income 5000'], ['bonus 10000 and 5000', 'income 10000|income 5000'], ['salary 50000 and bonus 10000', 'income 50000|income 10000'], ['got 2000 from mom and 500', 'income 2000|income 500']]) {
  const got = M(t).map(d => d.type + ' ' + d.amount).join('|');
  ck(`R4 note "${t}" = ${want}`, got === want, got);
}
for (const [t, type] of [['gave maid bonus 2000', 'expense'], ['diwali bonus to driver 3000', 'expense'], ['sold out tickets 500', 'expense'], ['returned priya 1000', 'repaid_by_me'], ['bought gold chain 10 grams 60000', 'investment']]) {
  const d = P(t);
  ck(`B041 unchanged: "${t}" = ${type}`, d.type === type, brief(d));
}

/* ---------- B040: unit prices, "each for me and X", "twice … each" and "but got N discount" are worked out ---------- */
for (const [t, want, math] of [['petrol 5 litres at 105', 525, '5 × 105'], ['2 dozen eggs 84 per dozen', 168, '2 × 84'], ['tickets 250 each for me and asha', 500, '2 × 250'], ['shoes for 2000 but got 500 discount', 1500, '2000 − 500'], ['coffee twice 150 each', 300, '2 × 150'], ['tickets 250 each for me, asha and rahul', 750, '3 × 250'], ['eggs 84 per dozen 2 dozen', 168, '2 × 84']]) {
  const d = P(t);
  ck(`B040 "${t}" = ${want} (${math})`, d.amount === want && d.math === math && !d.person, [d.amount, d.math, d.person, d.title]);
}
for (const [t, want] of [['petrol 5 litres 525', 525], ['2 pizzas at 600', 600], ['3 kg apples at 180 per kg', 540], ['shoes 2000 minus 200 discount', 1800], ['dinner 2000 but 200 tip', 2000], ['lunch 200 each for me', 200], ['300 twice', 600]]) {
  const d = P(t);
  ck(`B040 unchanged: "${t}" = ${want}`, d.amount === want, [d.amount, d.math]);
}

/* ---------- B039: "bought" is a verb, not a second kind: no "Which one is it?" ---------- */
for (const [t, bucket, sub] of [['bought milk 60', 'household', 'Grocery'], ['bought groceries 1200', 'household', 'Grocery'], ['bought vegetables 200', 'household', 'Grocery'], ['bought a gift for mom 1500', 'gifts', 'Family'], ['purchased vegetables 200', 'household', 'Grocery'], ['bought a book 499', 'personal', 'Shopping']]) {
  const d = P(t);
  ck(`B039 "${t}" = ${bucket} · ${sub}, no question`, !d.choices && d.bucket === bucket && d.sub === sub, [d.bucket, d.sub, d.choices]);
}
{
  const d = P('shirt and groceries 600');
  ck('B039 unchanged: "shirt and groceries 600" still asks (L062)', !!(d.choices && d.choices.length === 2), d.choices);
}

/* ---------- B042: "tip was 200" after a bill is the bill's tip ---------- */
for (const [t, want, title] of [['dinner 2400, tip was 200', 2600, 'Dinner + tip'], ['dinner 2400, tip came to 200', 2600, 'Dinner + tip'], ['lunch 300 and the tip was 30', 330, 'Lunch + tip']]) {
  const g = M(t);
  ck(`B042 "${t}" = one ${want} "${title}"`, g.length === 1 && g[0].amount === want && g[0].title === title && g[0].math, g.map(d => [d.amount, d.title, d.math]));
}
{
  const g = M('salary 50000, tax was 5000');
  ck('B042 unchanged: "salary 50000, tax was 5000" stays one 50,000 income (L021)', g.length === 1 && g[0].type === 'income' && g[0].amount === 50000, g.map(brief));
}

/* ---------- B043: "my brother" / "bro" in a loan is your brother from Family; "my friend Meera" is Meera ---------- */
for (const [t, type, who] of [['lent 1000 to my brother', 'lent', 'Kabir'], ['lent bro 1000', 'lent', 'Kabir'], ['lent bhai 500', 'lent', 'Kabir'], ['borrowed 500 from my brother', 'borrowed', 'Kabir'], ['lent 500 to my friend Meera', 'lent', 'Meera'], ['lent 500 to my colleague asha', 'lent', 'Asha']]) {
  const d = P(t, { people: ['Rahul', 'Priya', 'Asha'] });
  ck(`B043 "${t}" = ${type} ${who}`, d.type === type && d.person === who, brief(d));
}
{
  XT.setBuckets(XT.STARTER_BUCKETS(['Mom', 'Dad']));
  const d = P('lent bro 1000', { people: ['Rahul'] });
  ck('B043 "lent bro 1000" with no brother in Family: no person called "Bro" (card asks who)', d.type === 'lent' && !d.person, brief(d));
  XT.setBuckets(XT.STARTER_BUCKETS(['Mom', 'Dad', 'Kabir']));
  const g = P('gave bro 1500');
  ck('B043 unchanged: "gave bro 1500" = Given to Kabir (L071)', g.type === 'expense' && g.title === 'Given to Kabir', brief(g));
}

/* ---------- B044: Hindi in Devanagari: each thing keeps its own name, loans are loans ---------- */
for (const [t, want] of [['दूध 60 और ब्रेड 40', 'expense 60 Milk household|expense 40 Bread household'], ['चाय 20 और समोसा 30', 'expense 20 Chai personal|expense 30 Samosa personal'], ['पेट्रोल 500', 'expense 500 Petrol personal'], ['राहुल को 500 उधार दिए', 'lent 500 Lent to Rahul loans'], ['प्रिया से 300 उधार लिए', 'borrowed 300 Borrowed from Priya loans'], ['मीरा को 500 उधार दिए', 'lent 500 Lent to मीरा loans']]) {
  const got = M(t).map(d => [d.type, d.amount, d.title, d.bucket].join(' ')).join('|');
  ck(`B044 "${t}" = ${want}`, got === want, got);
}
{
  const g = M('चाय 20 और समोसा 30');
  ck('B044 the second item is not given the first one\'s name', g.length === 2 && g[0].title !== g[1].title, g.map(x => x.title));
}

/* ---------- B045: titles name the thing, without counts, ranges, currency names or Hinglish verbs ---------- */
for (const [t, title] of [['paid 100 for 3 days of parking', 'Parking'], ['recharge 299 for 28 days', 'Recharge'], ['bought a book for 499', 'Book'], ['book 499', 'Book'], ['paid 500 for 2 kg mangoes', 'Mangoes'], ['total bill 3400 for dinner', 'Dinner'], ['spent 5-6k on shopping', 'Shopping'], ['lunch 300-400', 'Lunch'], ['sushi 3000 japanese yen', 'Sushi'], ['lunch 20 dollar', 'Lunch'], ['petrol 500 dala', 'Petrol'], ['kal 500 ka khana khaya', 'Food'], ['3 din pehle petrol 500', 'Petrol'], ['dawai 450 mummy ke liye', 'Medicines · for Mom'], ['spent 1,850 at Decathlon on running shoes', 'Running shoes · at Decathlon'], ['we each paid 500 for the cab', 'Cab'], ['coffee 200 sorry not coffee tea 200', 'Tea']]) {
  const g = M(t); // as Speak reads it
  ck(`B045 "${t}" = "${title}"`, g.length === 1 && g[0].title === title, g.map(d => d.title));
}
{
  const d = P('3 din pehle petrol 500');
  ck('B045 "3 din pehle petrol 500" is dated 3 days ago', d.date === '2026-12-11', d.date);
  for (const [t, title] of [['booked cab 500', 'Cab'], ['dinner at Toit 2400', 'Dinner · at Toit'], ['cab 400 for ladakh trip', 'Cab · Ladakh trip'], ['3 kg apples at 180 per kg', 'Apples']]) { const x = P(t); ck(`B045 unchanged: "${t}" = "${title}"`, x.title === title, x.title); }
}

console.log(fails ? fails + ' failed' : 'all passed');
process.exitCode = fails ? 1 : 0;
