// 1.19: the logic sweep. Every note here was read wrong before 1.19; each line says what it should read as.
require('../parser.js');
const X = globalThis.XT;
X.setRegions(['in']);
X.setCountries([['in', 'India', 'INR'], ['jp', 'Japan', 'JPY'], ['th', 'Thailand', 'THB'], ['sg', 'Singapore', 'SGD'], ['us', 'United States', 'USD'], ['fr', 'France', 'EUR'], ['it', 'Italy', 'EUR'], ['lk', 'Sri Lanka', 'LKR'], ['id', 'Indonesia', 'IDR'], ['au', 'Australia', 'AUD']]);
const IN = { today: new Date(2026, 11, 12), people: ['Rahul', 'Rohan'], incomeSources: ['Salary'], learn: {} };
let fails = 0;
const ck = (name, ok, got) => { console.log((ok ? 'ok  ' : 'FAIL') + ' ' + name + (ok ? '' : '  | got ' + JSON.stringify(got))); if (!ok) fails++; };
const M = t => X.parseMany(t, IN).filter(d => !(d.part && d.part.skip));
const one = t => X.parseText(t, IN);
const at = ds => ds.map(d => d.away ? d.away.id : '-').join(',');

// places: said with one entry, it's that entry's; said up front, it's every entry's
ck('"Paid EMI. for phone, 1200. Japan trip, 200": only the 200 is in Japan', at(M('Paid EMI. for phone, 1200. Japan trip, 200')) === '-,jp', at(M('Paid EMI. for phone, 1200. Japan trip, 200')));
ck('"EMI 1200 for phone and sushi 200 in Tokyo": the EMI stays home', at(M('EMI 1200 for phone and sushi 200 in Tokyo')) === '-,jp', at(M('EMI 1200 for phone and sushi 200 in Tokyo')));
ck('"Rent 25000. Dinner 3000 in Bangkok.": a full stop keeps Bangkok with the dinner', at(M('Rent 25000. Dinner 3000 in Bangkok.')) === '-,th', at(M('Rent 25000. Dinner 3000 in Bangkok.')));
ck('"EMI 1200 for phone and sushi 200 at Ichiran in Tokyo"', at(M('EMI 1200 for phone and sushi 200 at Ichiran in Tokyo')) === '-,jp', at(M('EMI 1200 for phone and sushi 200 at Ichiran in Tokyo')));
ck('"Lunch in Tokyo, 200. Phone EMI, 1200."', at(M('Lunch in Tokyo, 200. Phone EMI, 1200.')) === 'jp,-', at(M('Lunch in Tokyo, 200. Phone EMI, 1200.')));
ck('"Japan trip, 200. Phone EMI 1200": the trip is the first entry, not the note', at(M('Japan trip, 200. Phone EMI 1200')) === 'jp,-', at(M('Japan trip, 200. Phone EMI 1200')));
for (const t of ['Trip to Japan: sushi 300, ramen 200', 'On the Japan trip, sushi 300 and ramen 200', 'Day 2 in Tokyo, sushi 300 and ramen 200', 'In Bangkok: coffee 300 and cake 200', 'We\'re in Bangkok, coffee 300 and cake 200', 'coffee 300 and cake 200 in Bangkok', 'sushi 300 and ramen 200 in Japan'])
  ck(`"${t}": every entry abroad`, M(t).length === 2 && M(t).every(d => d.away), at(M(t)));
ck('"Had a nice lunch, 600.": not France', !one('Had a nice lunch, 600.').away, one('Had a nice lunch, 600.').away);
ck('"Lunch with Ella 800": not Sri Lanka', !one('Lunch with Ella 800').away, one('Lunch with Ella 800').away);
ck('"Gift for Milan 500": not Italy', !one('Gift for Milan 500').away, one('Gift for Milan 500').away);
ck('"Dinner in Nice 40 euros": France', (one('Dinner in Nice 40 euros').away || {}).id === 'fr', one('Dinner in Nice 40 euros').away);
ck('"Grab a coffee, 200.": coffee, not a Singapore ride', one('Grab a coffee, 200.').sub === 'Food' && !one('Grab a coffee, 200.').away, one('Grab a coffee, 200.'));

// several entries
const amts = t => M(t).map(d => d.amount).join('+');
ck('"Lunch 450, cab 200, no wait, the cab was 250": lunch stays', amts('Lunch 450, cab 200, no wait, the cab was 250') === '450+250', amts('Lunch 450, cab 200, no wait, the cab was 250'));
ck('"Uber 250 and my haircut 400": two entries', amts('Uber 250 and my haircut 400') === '250+400', amts('Uber 250 and my haircut 400'));
ck('"Dinner 1200, my share 300": still your share', amts('Dinner 1200, my share 300') === '300', amts('Dinner 1200, my share 300'));
ck('"Today bought milk 60 and bread 45": two entries', amts('Today bought milk 60 and bread 45') === '60+45', amts('Today bought milk 60 and bread 45'));
ck('"Yesterday paid rent 25000 and electricity bill 3000"', amts('Yesterday paid rent 25000 and electricity bill 3000') === '25000+3000', amts('Yesterday paid rent 25000 and electricity bill 3000'));
ck('"Lunch was about 450 and 600 for dinner": two amounts, not 525', amts('Lunch was about 450 and 600 for dinner') === '450+600', amts('Lunch was about 450 and 600 for dinner'));
ck('"anywhere between 60 and 80": still the middle', one('anywhere between 60 and 80 for chai').amount === 70, one('anywhere between 60 and 80 for chai').amount);
ck('"Shirt 1200 at Max and jeans 2000 at Zara": Max is a shop', amts('Shirt 1200 at Max and jeans 2000 at Zara') === '1200+2000', amts('Shirt 1200 at Max and jeans 2000 at Zara'));
ck('"Jio recharge 299 for the plan and Netflix 649"', amts('Jio recharge 299 for the plan and Netflix 649') === '299+649', amts('Jio recharge 299 for the plan and Netflix 649'));
ck('"Coffee 300 and 200 for tomorrow\'s lunch"', amts('Coffee 300 and 200 for tomorrow\'s lunch') === '300+200', amts('Coffee 300 and 200 for tomorrow\'s lunch'));
ck('"Lunch 450 and dinner 800 in all": 800 isn\'t the total', amts('Lunch 450 and dinner 800 in all') === '450+800', amts('Lunch 450 and dinner 800 in all'));
ck('"coffee 300 and cake 200, total 500": the total is left out', amts('coffee 300 and cake 200, total 500') === '300+200', amts('coffee 300 and cake 200, total 500'));
ck('"Coffee 5 Singapore dollars and cake 7 Singapore dollars"', M('Coffee 5 Singapore dollars and cake 7 Singapore dollars').map(d => d.amount + d.currency).join('+') === '5SGD+7SGD', M('Coffee 5 Singapore dollars and cake 7 Singapore dollars').map(d => d.amount + d.currency));
ck('"Rent 25000 and coffee 5 dollars": rent stays in rupees', M('Rent 25000 and coffee 5 dollars').map(d => d.currency).join(',') === 'INR,USD', M('Rent 25000 and coffee 5 dollars').map(d => d.currency));
ck('"Taxi 20 dollars and lunch 15": lunch in dollars too', M('Taxi 20 dollars and lunch 15').map(d => d.currency).join(',') === 'USD,USD', M('Taxi 20 dollars and lunch 15').map(d => d.currency));
ck('"Spent 300 on 2 coffees and cake 200 yesterday": both yesterday', M('Spent 300 on 2 coffees and cake 200 yesterday').every(d => d.date === '2026-12-11'), M('Spent 300 on 2 coffees and cake 200 yesterday').map(d => d.date));
ck('"Maine paid 900 for the cab, split 3 ways": you paid', one('Maine paid 900 for the cab, split 3 ways').splitN && one('Maine paid 900 for the cab, split 3 ways').splitN.payer === 'me', one('Maine paid 900 for the cab, split 3 ways').splitN);

// amounts
ck('"Milk 2L 120": ₹120', one('Milk 2L 120').amount === 120, one('Milk 2L 120').amount);
ck('"Coke 1.5L 90": ₹90, titled Coke', one('Coke 1.5L 90').amount === 90 && one('Coke 1.5L 90').title === 'Coke', [one('Coke 1.5L 90').amount, one('Coke 1.5L 90').title]);
ck('"Car 1.5L": still 1.5 lakh', one('Car 1.5L').amount === 150000, one('Car 1.5L').amount);
ck('"Paanch sau do baar kata card se": 500 twice', one('Paanch sau do baar kata card se').amount === 1000, one('Paanch sau do baar kata card se').amount);
ck('"Villa 2 million rupiah": 2,000,000 IDR', one('Villa 2 million rupiah').amount === 2000000 && one('Villa 2 million rupiah').currency === 'IDR', [one('Villa 2 million rupiah').amount, one('Villa 2 million rupiah').title]);
ck('on a Thailand trip, "Lunch, 500 rupees." is rupees', X.parseText('Lunch, 500 rupees.', Object.assign({}, IN, { currency: 'THB', onTrip: true })).currency === 'INR', X.parseText('Lunch, 500 rupees.', Object.assign({}, IN, { currency: 'THB', onTrip: true })).currency);

// what kind of money
const ty = t => one(t).type;
ck('"Maid salary 3000" is spending', ty('Maid salary 3000') === 'expense', ty('Maid salary 3000'));
ck('"Paid income tax 50000" is spending', ty('Paid income tax 50000') === 'expense', ty('Paid income tax 50000'));
ck('"Salary credited 90000" is still income', ty('Salary credited 90000') === 'income', ty('Salary credited 90000'));
ck('"Rahul returned 500 to me": he paid you back', ty('Rahul returned 500 to me') === 'repaid_to_me', ty('Rahul returned 500 to me'));
ck('"Returned the shoes to Myntra, got 1499 back": a refund', ty('Returned the shoes to Myntra, got 1499 back') === 'refund', ty('Returned the shoes to Myntra, got 1499 back'));
for (const t of ['Finally paid back Rahul 500', 'Today paid back Rahul 500.', 'Gave back Rahul 500', 'Sent back 500 to Rahul', 'Paid back Rahul 500']) ck(`"${t}": you paid back`, ty(t) === 'repaid_by_me', ty(t));
ck('"Rahul paid back 500": he paid back', ty('Rahul paid back 500') === 'repaid_to_me', ty('Rahul paid back 500'));
ck('"Rahul borrowed 500 from me": you lent', ty('Rahul borrowed 500 from me') === 'lent', ty('Rahul borrowed 500 from me'));
ck('"Borrowed 500 from Rahul": you borrowed', ty('Borrowed 500 from Rahul') === 'borrowed', ty('Borrowed 500 from Rahul'));

// dates and names
ck('"Rent 15000 paid on the 5th of November."', one('Rent 15000 paid on the 5th of November.').date === '2026-11-05', one('Rent 15000 paid on the 5th of November.').date);
ck('"Dinner on November 28, 1200"', one('Dinner on November 28, 1200').date === '2026-11-28', one('Dinner on November 28, 1200').date);
ck('curly apostrophe: "Paid for yesterday’s cab 300" is today, titled Cab', one('Paid for yesterday’s cab 300').date === '2026-12-12' && one('Paid for yesterday’s cab 300').title === 'Cab', [one('Paid for yesterday’s cab 300').date, one('Paid for yesterday’s cab 300').title]);
ck('curly apostrophe: "Cake for mom’s birthday 800" is a gift', one('Cake for mom’s birthday 800').bucket === 'gifts', one('Cake for mom’s birthday 800').bucket);
for (const [t, want] of [['Beers 600', 'Beers'], ['Flowers 300', 'Flowers'], ['Stickers 150', 'Stickers']]) ck(`"${t}" keeps its name`, one(t).title === want, one(t).title);

// buckets
const bs = t => one(t).bucket + '/' + one(t).sub;
ck('"Eye drops 200": health, not travel', one('Eye drops 200').sub !== 'Travel', bs('Eye drops 200'));
ck('"Cold drink 40": food', one('Cold drink 40').sub === 'Food', bs('Cold drink 40'));
ck('"Chocolate bar 100": food', one('Chocolate bar 100').sub === 'Food', bs('Chocolate bar 100'));
ck('"Canvas shoes 1200": shopping, not Canva', one('Canvas shoes 1200').sub === 'Shopping', bs('Canvas shoes 1200'));
ck('"Wall calendar 300": not Calendly', one('Wall calendar 300').bucket !== 'business', bs('Wall calendar 300'));
ck('"zomatoe 340": still Zomato', one('zomatoe 340').sub === 'Food', bs('zomatoe 340'));
for (const t of ['laundry at the hotel 200', 'scooter rent 300', 'sim card at the airport 299', 'pocket wifi 1500', 'airbnb cleaning fee 800', 'top up ez link card 20'])
  ck(`on a trip, "${t}" is trip money`, !X.isHomey(t, 'personal', 'in', 'th'), true);
for (const t of ['electricity bill 3000', 'house rent 25000', 'jio recharge 299']) ck(`on a trip, "${t}" is still a home bill`, X.isHomey(t, 'personal', 'in', 'th'), false);

console.log(fails ? fails + ' failures' : 'all 1.19 parser checks passed');
process.exitCode = fails ? 1 : 0;
