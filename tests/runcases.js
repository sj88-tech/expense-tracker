require('../parser.js');
const fs = require('fs');
const lines = fs.readFileSync('./cases.txt', 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#'));
const ctx = { today: new Date(2026, 11, 12), people: ['Rahul', 'Priya'], incomeSources: ['Northwind', 'Brightleaf'], learn: {} };
// a family layout like a pre-1.17 phone's, with made-up people: Kabir (a brother) and Tara (someone you buy gifts for)
const TEST_BUCKETS = JSON.parse(JSON.stringify(XT.DEFAULT_BUCKETS)).map(b => b.id === 'family' ? Object.assign({}, b, { subs: ['Mom Allowance', 'Dad Allowance', 'Kabir Allowance', 'Health Insurance', 'Others'] }) : b.id === 'gifts' ? Object.assign({}, b, { subs: ['Tara Gifts', 'Others'] }) : b);
XT.setBuckets(TEST_BUCKETS);
let fail = 0;
for (const l of lines) {
  const [t, type, bucket, sub, person] = l.split('|').map(x => (x || '').trim());
  const d = XT.parseText(t, ctx);
  const ok = d.type === type && d.bucket === bucket && (!sub || d.sub === sub) && (!person || d.person === person) && d.amount;
  if (!ok) { fail++; console.log('FAIL', t.padEnd(52), '| got', d.type, d.bucket, d.sub || '', d.person || '', d.amount, '| want', type, bucket, sub, person || ''); }
}
console.log(`${lines.length - fail}/${lines.length} passed`);

// ---- learning behaviour ----
const L = {}; const T = (t, l) => XT.parseText(t, Object.assign({}, ctx, { learn: l || L }));
const check = (name, cond) => { if (!cond) { fail++; console.log('FAIL learning:', name); } };
// the bad memory she likely had: "trip" -> gifts. It must be cleaned and never override.
const bad = XT.cleanLearn({ trip: { bucket: 'gifts', sub: 'Others', at: 1 }, paid: { bucket: 'gifts', sub: 'Others', at: 1 }, zorvela: { bucket: 'personal', sub: 'Food', at: 1 } });
check('generic memories removed', !bad.trip && !bad.paid && bad.zorvela);
check('Ladakh cab with old bad memory', (d => d.bucket === 'famtravel' && d.sub === 'Cab')(T('paid for cab 450 rupees for a family trip to Ladakh', bad)));
// learning a distinctive word
XT.learnFrom('Chaayos 220', 'personal', 'Food', L);
check('learned chaayos', (d => d.bucket === 'personal' && d.sub === 'Food' && d.confident)(T('chaayos 180')));
// correction to a different bucket keeps the rules' sub-bucket when it exists there
XT.learnFrom('Ladakh hotel 4000', 'famtravel', 'Accommodation', L);
check('ladakh cab -> famtravel Cab', (d => d.bucket === 'famtravel' && d.sub === 'Cab')(T('cab in Ladakh 600')));
check('ladakh hotel -> famtravel Accommodation', (d => d.bucket === 'famtravel' && d.sub === 'Accommodation')(T('Ladakh guesthouse 2500')));
// learning never grabs rule words
XT.learnFrom('Uber to airport 700', 'business', 'Misc', L);
check('uber not learned', !L.uber && T('Uber 230').bucket === 'personal');
check('learned word airport only', !!L.airport);
console.log(fail ? `${fail} failures` : 'all learning checks passed');

// ---- her reinstall-starter buckets (Gifts has a "Family" sub, no medical buckets) ----
// her phone still has the pre-1.15 starter layout ("Mom Allowance"...): it must keep sorting the same
// (built by hand: the starter set itself has changed since, 1.17 has one Travel bucket)
const OLD_STARTER = JSON.parse(JSON.stringify(XT.DEFAULT_BUCKETS)).filter(b => b.id !== 'mommed' && b.id !== 'dadmed').map(b => b.id === 'family' ? Object.assign({}, b, { subs: ['Mom Allowance', 'Dad Allowance', 'Kabir Allowance', 'Health Insurance', 'Others'] }) : b.id === 'famtravel' ? Object.assign({}, b, { label: 'Family Travel' }) : b.id === 'gifts' ? Object.assign({}, b, { subs: ['Family', 'Friends', 'Others'] }) : b);
XT.setBuckets(OLD_STARTER);
const S2 = [['paid for cab 450 rupees for a family trip to Ladakh', 'famtravel', 'Cab'], ['gift for mom 2000', 'gifts', 'Family'], ['birthday gift for a friend 1500', 'gifts', 'Friends'],
  ['gift for Tara 900', 'gifts', 'Others'], ['Mom medicines 1200', 'family', 'Others'], ['dinner on family trip 2600', 'famtravel', 'Food'], ['sent Kabir 2000', 'family', 'Kabir Allowance'], ['bhai ko 1500', 'family', 'Kabir Allowance'], ['Swiggy 450', 'personal', 'Food'],
  ['dinner with Kabir 800', 'personal', 'Food'], ['Kabir birthday gift 1500', 'gifts', 'Family']];
for (const [t, b, s] of S2) { const d = XT.parseText(t, ctx); if (d.bucket !== b || d.sub !== s) { fail++; console.log('FAIL starter (old layout):', t, '| got', d.bucket, d.sub); } }
// 1.15 starter: one sub-bucket per person named in setup
XT.setBuckets(XT.STARTER_BUCKETS(['Mom', 'Rohan', 'Priya Didi']));
const S3 = [['sent mom 5000', 'family', 'Mom'], ['Mom medicines 1200', 'family', 'Mom'], ['gave Rohan 2000', 'family', 'Rohan'], ['Rohan pocket money 1000', 'family', 'Rohan'],
  ['Rohan school fees 20000', 'family', 'Rohan'], ['Rohan birthday gift 1500', 'gifts', 'Family'], ['dinner with Rohan 1200', 'personal', 'Food'], ['cab with rohan 300', 'personal', 'Commute'],
  ['train tickets for mom 1200', 'travel', 'Cabs & trains'], ['sent priya didi 3000', 'family', 'Priya Didi'], ['health insurance for mom 12000', 'family', 'Health Insurance'], ['Swiggy 450', 'personal', 'Food']];
for (const [t, b, s] of S3) { const d = XT.parseText(t, ctx); if (d.bucket !== b || d.sub !== s) { fail++; console.log('FAIL starter (1.15):', t, '| got', d.bucket, d.sub); } }
// 1.17 starter: one Travel bucket. Trips (with anyone), flights, stays and visas go there; a cab or the metro at home is a commute.
const S4 = [['flight to goa 6500', 'travel', 'Flights'], ['hotel in manali 4000', 'travel', 'Stay'], ['airbnb 12000', 'travel', 'Stay'], ['visa fee 3200', 'travel', 'Visa & fees'],
  ['train to pune 900', 'travel', 'Cabs & trains'], ['uber 250', 'personal', 'Commute'], ['metro 60', 'personal', 'Commute'], ['local train 20', 'personal', 'Commute'],
  ['cab family trip to ladakh 900', 'travel', 'Cabs & trains'], ['dinner on family trip 2600', 'travel', 'Food'], ['shopping on our trip 3000', 'travel', 'Shopping'],
  ['trip to coorg 15000', 'travel', 'Misc'], ['swiggy 400', 'personal', 'Food'], ['groceries 1200', 'household', 'Grocery'], ['auto 80', 'personal', 'Commute']];
for (const [t, b, s] of S4) { const d = XT.parseText(t, ctx); if (d.bucket !== b || d.sub !== s) { fail++; console.log('FAIL travel set:', t, '| got', d.bucket, d.sub); } }
// while on a trip (any kind): everyday rides, food, outings and shopping go to Travel; bills from home don't
const TC = Object.assign({}, ctx, { onTrip: true, currency: 'INR' });
const S5 = [['lunch 600', 'travel', 'Food'], ['uber 300', 'travel', 'Cabs & trains'], ['museum tickets 800', 'travel', 'Activities & experiences'], ['bought a jacket 2500', 'travel', 'Shopping'],
  ['electricity bill 2000', 'household', 'Electricity'], ['netflix 649', 'personal', 'Subscriptions'], ['groceries 900', 'household', 'Grocery']];
for (const [t, b, s] of S5) { const d = XT.parseText(t, TC); if (d.bucket !== b || d.sub !== s) { fail++; console.log('FAIL on a trip:', t, '| got', d.bucket, d.sub); } }
// someone kept the old set (no Travel bucket): exactly the old behaviour
XT.setBuckets(OLD_STARTER);
{ const d = XT.parseText('flight to goa 6500', ctx); if (d.bucket !== 'personal' || d.sub !== 'Travel') { fail++; console.log('FAIL old set flight', d.bucket, d.sub); } }
{ const d = XT.parseText('lunch 600', TC); if (d.bucket !== 'personal' || d.sub !== 'Food') { fail++; console.log('FAIL old set lunch on a trip', d.bucket, d.sub); } }
XT.setBuckets(XT.STARTER_BUCKETS(['Mom', 'Rohan', 'Priya Didi']));
{ const d = XT.parseText('Rohan medicines 600', ctx); if (d.offerMed !== 'Rohan') { fail++; console.log('FAIL offerMed', d.offerMed); } }
{ const d = XT.parseText('sent Meera 3000', ctx); if (d.offerPerson !== 'Meera') { fail++; console.log('FAIL offerPerson', d.offerPerson); } }
{ const d = XT.parseText('sent 500 to swiggy', ctx); if (d.offerPerson) { fail++; console.log('FAIL offerPerson on a brand', d.offerPerson); } }
{ const L = {}; XT.learnFrom('sent Rohan 2000', 'family', 'Rohan', L); if (L.rohan) { fail++; console.log('FAIL learned a family name'); } }
XT.setBuckets(XT.DEFAULT_BUCKETS);
console.log(fail ? `${fail} total failures` : 'starter-bucket checks passed');
if (fail) process.exitCode = 1;
