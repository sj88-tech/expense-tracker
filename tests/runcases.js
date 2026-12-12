require('../parser.js');
const fs = require('fs');
const lines = fs.readFileSync('./cases.txt', 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#'));
const ctx = { today: new Date(2026, 11, 12), people: ['Rahul', 'Priya'], incomeSources: ['Taco', 'Qualtivate'], learn: {} };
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
const OLD_STARTER = XT.STARTER_BUCKETS(['Mom', 'Dad', 'Krishna']).map(b => b.id === 'family' ? Object.assign({}, b, { subs: ['Mom Allowance', 'Dad Allowance', 'Krishna Allowance', 'Health Insurance', 'Others'] }) : b);
XT.setBuckets(OLD_STARTER);
const S2 = [['paid for cab 450 rupees for a family trip to Ladakh', 'famtravel', 'Cab'], ['gift for mom 2000', 'gifts', 'Family'], ['birthday gift for a friend 1500', 'gifts', 'Friends'],
  ['gift for Maau 900', 'gifts', 'Others'], ['Mom medicines 1200', 'family', 'Others'], ['dinner on family trip 2600', 'famtravel', 'Food'], ['sent Krishna 2000', 'family', 'Krishna Allowance'], ['Swiggy 450', 'personal', 'Food'],
  ['dinner with Krishna 800', 'personal', 'Food'], ['Krishna birthday gift 1500', 'gifts', 'Family']];
for (const [t, b, s] of S2) { const d = XT.parseText(t, ctx); if (d.bucket !== b || d.sub !== s) { fail++; console.log('FAIL starter (old layout):', t, '| got', d.bucket, d.sub); } }
// 1.15 starter: one sub-bucket per person named in setup
XT.setBuckets(XT.STARTER_BUCKETS(['Mom', 'Rohan', 'Priya Didi']));
const S3 = [['sent mom 5000', 'family', 'Mom'], ['Mom medicines 1200', 'family', 'Mom'], ['gave Rohan 2000', 'family', 'Rohan'], ['Rohan pocket money 1000', 'family', 'Rohan'],
  ['Rohan school fees 20000', 'family', 'Rohan'], ['Rohan birthday gift 1500', 'gifts', 'Family'], ['dinner with Rohan 1200', 'personal', 'Food'], ['cab with rohan 300', 'personal', 'Travel'],
  ['train tickets for mom 1200', 'famtravel', 'Train'], ['sent priya didi 3000', 'family', 'Priya Didi'], ['health insurance for mom 12000', 'family', 'Health Insurance'], ['Swiggy 450', 'personal', 'Food']];
for (const [t, b, s] of S3) { const d = XT.parseText(t, ctx); if (d.bucket !== b || d.sub !== s) { fail++; console.log('FAIL starter (1.15):', t, '| got', d.bucket, d.sub); } }
{ const d = XT.parseText('Rohan medicines 600', ctx); if (d.offerMed !== 'Rohan') { fail++; console.log('FAIL offerMed', d.offerMed); } }
{ const d = XT.parseText('sent Meera 3000', ctx); if (d.offerPerson !== 'Meera') { fail++; console.log('FAIL offerPerson', d.offerPerson); } }
{ const d = XT.parseText('sent 500 to swiggy', ctx); if (d.offerPerson) { fail++; console.log('FAIL offerPerson on a brand', d.offerPerson); } }
{ const L = {}; XT.learnFrom('sent Rohan 2000', 'family', 'Rohan', L); if (L.rohan) { fail++; console.log('FAIL learned a family name'); } }
XT.setBuckets(XT.DEFAULT_BUCKETS);
console.log(fail ? `${fail} total failures` : 'starter-bucket checks passed');
