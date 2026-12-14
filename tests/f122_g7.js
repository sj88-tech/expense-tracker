// 1.22 fixes, group 7, the Node half of f122_g7.py. Each check names the bug it covers (B1xx in the 1.22 sweep).
// Run: node tests/f122_g7.js (from the repo folder or the tests folder)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const check = (name, ok, got) => { if (ok) console.log('ok  ', name); else { fails++; console.log('FAIL', name, '|', JSON.stringify(got)); } };
require(path.join(ROOT, 'parser.js'));
const XT = globalThis.XT;
const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const cd = /const COUNTRY_DATA = '(.*?)';\r?\n/s.exec(src)[1].replace(/\\'/g, "'");
XT.setCountries(cd.split('|').map(x => { const i = x.indexOf(' '), j = x.lastIndexOf(' '); return [x.slice(0, i), x.slice(i + 1, j), x.slice(j + 1)]; }));
XT.setBuckets(XT.STARTER_BUCKETS(['Rahul']));

/* ---------- B104: at home in Malaysia, Indonesia, Thailand or Vietnam a Grab/Gojek ride is home spending ---------- */
{
  const HOME = { my: 'MYR', id: 'IDR', th: 'THB', vn: 'VND' };
  const NOTES = { my: ['grab 12', 'grab to work 15'], id: ['gojek 25000', 'grab 30000'], th: ['grab 150'], vn: ['grab 50000'] };
  for (const [home, cur] of Object.entries(HOME)) {
    XT.setRegions([home]);
    const ctx = { homeCountry: home, currency: cur, dollar: 'USD', homePack: home, tripPack: null, onTrip: false, incomeSources: ['Salary'], people: [] };
    for (const n of NOTES[home]) {
      const d = XT.parseText(n, ctx);
      check(`B104 ${home} home: "${n}" is home money with no "Are you in…?"`, !d.away && d.currency === cur, { cur: d.currency, away: d.away });
    }
  }
  // still asks at an India home (L081): grab isn't an India word
  XT.setRegions(['in']);
  const d = XT.parseText('grab 12', { homeCountry: 'in', currency: 'INR', dollar: 'USD', homePack: 'in', tripPack: null, onTrip: false, incomeSources: ['Salary'], people: [] });
  check('B104 at an India home "grab 12" still asks about Singapore (L081)', d.away && /Singapore/.test(d.away.country), d.away);
}

/* ---------- B111: with Travel unticked in setup, a flight or a hotel offers "Add Travel" ---------- */
{
  XT.setRegions(['in']);
  const ctx = { homeCountry: 'in', currency: 'INR', dollar: 'USD', homePack: 'in', tripPack: null, onTrip: false, incomeSources: ['Salary'], people: [] };
  XT.setBuckets(XT.STARTER_BUCKETS(['Rahul']).filter(b => b.id !== 'travel'));
  for (const n of ['flight to goa 6000', 'hotel in goa 4000', 'visa fees 3000', 'train to pune 800']) {
    const d = XT.parseText(n, ctx);
    check(`B111 no Travel bucket: "${n}" offers Add Travel (meanwhile ${d.bucket} · ${d.sub}, L359)`, d.missing === 'travel' && d.bucket === 'personal', { b: d.bucket, s: d.sub, m: d.missing });
  }
  for (const n of ['uber 300', 'metro 40', 'coffee 200']) {
    const d = XT.parseText(n, ctx);
    check(`B111 …"${n}" doesn't`, !d.missing, { b: d.bucket, s: d.sub, m: d.missing });
  }
  // an old phone (Personal has its own Travel sub, no Fam Travel) keeps L359 as it was
  XT.setBuckets(XT.DEFAULT_BUCKETS.filter(b => b.id !== 'famtravel'));
  const o = XT.parseText('flight to goa 6000', ctx);
  check('B111 an old-layout phone with no Fam Travel: flight still Personal · Travel, no offer', o.bucket === 'personal' && o.sub === 'Travel' && !o.missing, { b: o.bucket, s: o.sub, m: o.missing });
  XT.setBuckets(XT.STARTER_BUCKETS(['Rahul']));
  const n = XT.parseText('flight to goa 6000', ctx);
  check('B111 with Travel: flight goes to Travel · Flights, no offer', n.bucket === 'travel' && n.sub === 'Flights' && !n.missing, { b: n.bucket, s: n.sub, m: n.missing });
}

/* ---------- B099: at home, buys named after places (Brussels sprouts, a Brazil jersey, Canada Goose) aren't a trip ---------- */
{
  XT.setRegions(['in']); XT.setBuckets(XT.STARTER_BUCKETS(['Rahul']));
  const ctx = { homeCountry: 'in', currency: 'INR', dollar: 'USD', homePack: 'in', tripPack: null, onTrip: false, incomeSources: ['Salary'], people: [] };
  for (const n of ['brussels sprouts 200', 'brazil nuts 400', 'boston cream donut 150', 'manchester united jersey 3500', 'real madrid jersey 3000', 'argentina jersey 2500', 'japan jersey 2000', 'panama hat 900', 'kenya tea 300', 'morocco oil 900', 'egypt cotton bedsheet 2000', 'london fog jacket 4000', 'jamaica rum 1500', 'cuba libre 400', 'canada goose jacket 30000']) {
    const d = XT.parseText(n, ctx);
    check(`B099 "${n}" at home: rupees, no "Are you in…?"`, !d.away && d.currency === 'INR', { away: d.away && d.away.country, cur: d.currency });
  }
  // still noticed when said like a place or a trip (L083)
  for (const [n, c] of [['brussels trip 20000', 'Belgium'], ['flights to brazil 80000', 'Brazil'], ['hotel in boston 30000', 'USA'], ['tea in kenya 300', 'Kenya'], ['coffee in tokyo 500', 'Japan'], ['japan trip 100000', 'Japan'], ['jersey shopping in madrid 3000', 'Spain']]) {
    const d = XT.parseText(n, ctx);
    check(`B099 …"${n}" is still noticed as ${c}`, d.away && d.away.country === c, d.away);
  }
}

console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
