// 1.20: fifteen more country packs. On a trip there, local rides, food, shops and sights sort themselves; at home, only words
// that belong to one country make Sterling ask "Are you in …?", and words also said at home never do.
require('../parser.js'); const X = globalThis.XT;
let fail = 0; const ck = (name, ok, got) => { if (!ok) { fail++; console.log('FAIL', name, '| got', JSON.stringify(got)); } else console.log('ok  ', name); };
X.setCountries([['in', 'India', 'INR'], ['sg', 'Singapore', 'SGD'], ['jp', 'Japan', 'JPY'], ['th', 'Thailand', 'THB'], ['my', 'Malaysia', 'MYR'], ['id', 'Indonesia', 'IDR'], ['vn', 'Vietnam', 'VND'], ['lk', 'Sri Lanka', 'LKR'], ['np', 'Nepal', 'NPR'], ['mv', 'Maldives', 'MVR'], ['ae', 'United Arab Emirates', 'AED'], ['gb', 'United Kingdom', 'GBP'], ['us', 'United States', 'USD'], ['au', 'Australia', 'AUD'], ['fr', 'France', 'EUR'], ['it', 'Italy', 'EUR'], ['ch', 'Switzerland', 'CHF']]);
const today = new Date('2026-12-14T10:00:00');
const trip = (pack, cur, note) => { X.setRegions(['in', pack]); const d = X.parseText(note, { homeCountry: 'in', currency: cur, dollar: 'USD', onTrip: true, homePack: 'in', tripPack: pack, today }); X.setRegions(['in']); return d.bucket + '/' + d.sub; };
const T = [
  ['jp', 'JPY', 'suica top up 3000', 'personal/Travel'], ['jp', 'JPY', 'ichiran 1200', 'personal/Food'], ['jp', 'JPY', 'lawson 450', 'household/Grocery'], ['jp', 'JPY', 'matsukiyo 2200', 'personal/Health'],
  ['th', 'THB', 'tuk tuk 200', 'personal/Travel'], ['th', 'THB', 'big c 650', 'household/Grocery'], ['th', 'THB', 'thai massage 400', 'personal/Personal Maintenance'],
  ['my', 'MYR', 'touch n go reload 30', 'personal/Travel'], ['my', 'MYR', 'mydin 45', 'household/Grocery'],
  ['id', 'IDR', 'gojek 25000', 'personal/Travel'], ['id', 'IDR', 'indomaret 40000', 'household/Grocery'], ['id', 'IDR', 'babi guling 60000', 'personal/Food'],
  ['vn', 'VND', 'grab 85000', 'personal/Travel'], ['vn', 'VND', 'bun cha 50000', 'personal/Food'],
  ['lk', 'LKR', 'pickme 900', 'personal/Travel'], ['lk', 'LKR', 'keells 3000', 'household/Grocery'],
  ['np', 'NPR', 'pathao 250', 'personal/Travel'], ['np', 'NPR', 'buddha air 18000', 'personal/Travel'],
  ['mv', 'MVR', 'seaplane transfer 9000', 'personal/Travel'],
  ['ae', 'AED', 'careem 45', 'personal/Travel'], ['ae', 'AED', 'talabat 60', 'personal/Food'], ['ae', 'AED', 'spinneys 120', 'household/Grocery'],
  ['gb', 'GBP', 'oyster card 20', 'personal/Travel'], ['gb', 'GBP', 'tesco 34', 'household/Grocery'], ['gb', 'GBP', 'greggs 4', 'personal/Food'],
  ['us', 'USD', 'lyft 18', 'personal/Travel'], ['us', 'USD', 'trader joe\'s 40', 'household/Grocery'], ['us', 'USD', 'chipotle 14', 'personal/Food'], ['us', 'USD', 'cvs 12', 'personal/Health'],
  ['au', 'AUD', 'opal card 30', 'personal/Travel'], ['au', 'AUD', 'woolies 60', 'household/Grocery'],
  ['fr', 'EUR', 'navigo 30', 'personal/Travel'], ['fr', 'EUR', 'monoprix 25', 'household/Grocery'], ['fr', 'EUR', 'pharmacie 15', 'personal/Health'],
  ['it', 'EUR', 'trenitalia 45', 'personal/Travel'], ['it', 'EUR', 'esselunga 30', 'household/Grocery'], ['it', 'EUR', 'farmacia 12', 'personal/Health'],
  ['ch', 'CHF', 'sbb 72', 'personal/Travel'], ['ch', 'CHF', 'coop 23', 'household/Grocery'], ['ch', 'CHF', 'migros 40', 'household/Grocery'],
];
for (const [p, cur, note, want] of T) { const got = trip(p, cur, note); ck(`${p} trip: "${note}" → ${want}`, got === want, got); }
const home = (note, h) => { h = h || 'in'; X.setRegions([h]); const d = X.parseText(note, { homeCountry: h, currency: h === 'in' ? 'INR' : 'SGD', dollar: h === 'in' ? 'USD' : 'SGD', homePack: h, today }); return d.away ? d.away.country : '-'; };
for (const [note, want] of [['grab 12', 'Singapore'], ['suica 3000', 'Japan'], ['careem 45', 'United Arab Emirates'], ['oyster card 20', 'United Kingdom'], ['shinkansen 14000', 'Japan'], ['touch n go reload 30', 'Malaysia']])
  ck(`at home: "${note}" asks about ${want}`, home(note) === want, home(note));
for (const note of ['ramen 450', 'sushi 900', 'momos 120', 'pret 300', 'wagamama 1800', 'shake shack 700', 'nba league pass 999', 'sake 1500', 'croissant 180', 'gelato 250', 'coop 200', 'carrefour 500', 'uniqlo 2990', 'premier inn 6000', 'shawarma 150', 'flat white 260', 'fish and chips 450', 'kottu 200', 'desert safari 2500'])
  ck(`at home: "${note}" stays home`, home(note) === '-', home(note));
ck('Singapore home: "laksa 7", "Lazada 55" stay home', home('laksa 7', 'sg') === '-' && home('Lazada 55', 'sg') === '-', [home('laksa 7', 'sg'), home('Lazada 55', 'sg')]);
ck('India home: "laksa 7" still asks about Singapore', home('laksa 7') === 'Singapore', home('laksa 7'));
for (const [note, want] of [['dinner in zermatt 80', 'Switzerland'], ['hakone ropeway 1500', 'Japan'], ['cab in hua hin 300', 'Thailand'], ['coffee in pisa 3', '-']])
  ck(`a town: "${note}" → ${want}`, home(note) === want, home(note));
console.log(fail ? fail + ' FAILED' : 'all passed'); process.exit(fail ? 1 : 0);
