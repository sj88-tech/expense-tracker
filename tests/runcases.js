require('../parser.js');
const fs = require('fs');
const lines = fs.readFileSync('/home/claude/test/cases.txt', 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#'));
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
const bad = XT.cleanLearn({ trip: { bucket: 'gifts', sub: 'Others', at: 1 }, paid: { bucket: 'gifts', sub: 'Others', at: 1 }, chaayos: { bucket: 'personal', sub: 'Food', at: 1 } });
check('generic memories removed', !bad.trip && !bad.paid && bad.chaayos);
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
XT.setBuckets(XT.STARTER_BUCKETS(['Mom', 'Dad', 'Krishna']));
const S2 = [['paid for cab 450 rupees for a family trip to Ladakh', 'famtravel', 'Cab'], ['gift for mom 2000', 'gifts', 'Family'], ['birthday gift for a friend 1500', 'gifts', 'Friends'],
  ['gift for Maau 900', 'gifts', 'Others'], ['Mom medicines 1200', 'family', 'Others'], ['dinner on family trip 2600', 'famtravel', 'Food'], ['sent Krishna 2000', 'family', 'Krishna Allowance'], ['Swiggy 450', 'personal', 'Food']];
for (const [t, b, s] of S2) { const d = XT.parseText(t, ctx); if (d.bucket !== b || d.sub !== s) { fail++; console.log('FAIL starter:', t, '| got', d.bucket, d.sub); } }
XT.setBuckets(XT.DEFAULT_BUCKETS);
console.log(fail ? `${fail} total failures` : 'starter-bucket checks passed');
