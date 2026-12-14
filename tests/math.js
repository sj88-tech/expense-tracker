// Sums and several amounts in one note (1.18.0): "INR 300 + INR 200", "2 coffees at 150 each", "500 with 50 off",
// "coffee 300 and cake 200 at Costa". Run from tests/: node math.js
require('../parser.js');
const IN = { today: new Date(2026, 11, 12), people: ['Rahul', 'Priya'], incomeSources: ['Northwind', 'Brightleaf'], learn: {} };
const SG = Object.assign({}, IN, { homeCountry: 'sg', currency: 'SGD', dollar: 'SGD', homePack: 'sg' });
let n = 0, fail = 0;
const bad = (t, why, got) => { fail++; console.log('FAIL', t.padEnd(56), '|', why, '| got', got); };
const show = ds => ds.map(d => `${d.type} ${d.amount} ${d.currency} ${d.bucket}/${d.sub || ''} "${d.title}" math=${d.math || '-'}`).join(' || ');
const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.005;
// one entry: [text, amount, math (null = none), extra checks]
function one(t, amount, math, x, ctx) {
  n++; x = x || {}; ctx = ctx || (x.sg ? SG : IN);
  if (x.sg) XT.setRegions(['sg']); else XT.setRegions(['in']);
  const many = XT.parseMany(t, ctx); const d = XT.parseText(t, ctx);
  const why = [];
  if (many.length !== 1) why.push('want 1 entry, got ' + many.length);
  if (!near(d.amount, amount)) why.push('amount ' + amount);
  if ((d.math || null) !== math) why.push('math ' + math);
  if (x.title && d.title !== x.title) why.push('title ' + x.title);
  if (x.cur && d.currency !== x.cur) why.push('cur ' + x.cur);
  if (x.type && d.type !== x.type) why.push('type ' + x.type);
  if (x.bucket && d.bucket !== x.bucket) why.push('bucket ' + x.bucket);
  if (x.sub && d.sub !== x.sub) why.push('sub ' + x.sub);
  if (x.splitN && !(d.splitN && d.splitN.n === x.splitN)) why.push('splitN ' + x.splitN);
  if (x.split && !(d.split && d.split.person === x.split)) why.push('split ' + x.split);
  if (d.raw !== t.trim()) why.push('raw kept as said');
  if (many.length === 1 && JSON.stringify(many[0]) !== JSON.stringify(d)) why.push('parseMany(1) differs from parseText');
  // the review screen re-titles from d.raw: same title as the card
  if (XT.describe(d.raw, d).title !== d.title) why.push('describe(d.raw) gives "' + XT.describe(d.raw, d).title + '"');
  if (why.length) bad(t, why.join(', '), show(many));
}
// several entries: [text, amounts, extra checks]
function many(t, amounts, x, ctx) {
  n++; x = x || {}; ctx = ctx || (x.sg ? SG : IN);
  if (x.sg) XT.setRegions(['sg']); else XT.setRegions(['in']);
  const ds = XT.parseMany(t, ctx);
  const why = [];
  if (ds.length !== amounts.length) why.push('want ' + amounts.length + ' entries');
  else {
    ds.forEach((d, i) => {
      if (!near(d.amount, amounts[i])) why.push(`#${i + 1} amount ${amounts[i]}`);
      if (d.raw !== t.trim()) why.push(`#${i + 1} raw`);
      if (!d.part || d.part.i !== i || d.part.n !== ds.length || !d.part.text) why.push(`#${i + 1} part`);
      if (x.titles && d.title !== x.titles[i]) why.push(`#${i + 1} title ${x.titles[i]}`);
      if (x.curs && d.currency !== x.curs[i]) why.push(`#${i + 1} cur ${x.curs[i]}`);
      if (x.types && d.type !== x.types[i]) why.push(`#${i + 1} type ${x.types[i]}`);
      if (x.buckets && d.bucket !== x.buckets[i]) why.push(`#${i + 1} bucket ${x.buckets[i]}`);
      if (x.subs && (d.sub || null) !== x.subs[i]) why.push(`#${i + 1} sub ${x.subs[i]}`);
      if (x.dates && d.date !== x.dates[i]) why.push(`#${i + 1} date ${x.dates[i]}`);
      if (x.maths && (d.math || null) !== x.maths[i]) why.push(`#${i + 1} math ${x.maths[i]}`);
      if (x.parts && d.part && d.part.text !== x.parts[i]) why.push(`#${i + 1} part text "${x.parts[i]}"`);
      if (x.skips && ((d.part && d.part.skip) || null) !== x.skips[i]) why.push(`#${i + 1} left out as ${x.skips[i]}`);
      // the review screen re-titles from d.raw: it must still give this part's own title
      if (d.title !== XT.describe(d.raw, d).title) why.push(`#${i + 1} describe(d.raw) gives "${XT.describe(d.raw, d).title}"`);
    });
  }
  if (why.length) bad(t, why.join(', '), show(ds));
}

// what the list shows after joining the same bucket and sub-bucket (1.18 decisions 2 and 3): [text, amounts, extra checks]
function grouped(t, amounts, x, ctx) {
  n++; x = x || {}; ctx = ctx || (x.sg ? SG : IN);
  if (x.sg) XT.setRegions(['sg']); else XT.setRegions(['in']);
  const ds = XT.groupMany(XT.parseMany(t, ctx), t).filter(d => !(d.part && d.part.skip));
  const why = [];
  if (ds.length !== amounts.length) why.push('want ' + amounts.length + ' entries');
  else ds.forEach((d, i) => {
    if (!near(d.amount, amounts[i])) why.push(`#${i + 1} amount ${amounts[i]}`);
    if (x.titles && d.title !== x.titles[i]) why.push(`#${i + 1} title ${x.titles[i]}`);
    if (x.maths && (d.math || null) !== x.maths[i]) why.push(`#${i + 1} math ${x.maths[i]}`);
    if (x.pieces && (d.pieces ? d.pieces.length : 1) !== x.pieces[i]) why.push(`#${i + 1} pieces ${x.pieces[i]}`);
    if (d.pieces && d.pieces.reduce((a, p) => a + p.amount, 0) !== d.amount) why.push(`#${i + 1} pieces don't add up`);
  });
  if (why.length) bad(t, why.join(', '), show(ds));
}
/* ---- the three sentences from the report ---- */
one('Spent INR 300 + INR 200 at Costa Coffee', 500, '300 + 200', { title: 'Costa Coffee', cur: 'INR' });
one('Spent INR (300 + 200) at Costa Coffee', 500, '300 + 200', { title: 'Costa Coffee', cur: 'INR' });
many('Spent INR 300 and INR 200 at Costa Coffee', [300, 200], { titles: ['Costa Coffee', 'Costa Coffee'], curs: ['INR', 'INR'], parts: ['Spent INR 300 at Costa Coffee', 'Spent INR 200 at Costa Coffee'] });
// and for someone whose home is Singapore: still INR, never SGD
one('Spent INR 300 + INR 200 at Costa Coffee', 500, '300 + 200', { sg: true, cur: 'INR', title: 'Costa Coffee' });
one('Spent INR (300 + 200) at Costa Coffee', 500, '300 + 200', { sg: true, cur: 'INR' });
many('Spent INR 300 and INR 200 at Costa Coffee', [300, 200], { sg: true, curs: ['INR', 'INR'] });
one('Spent INR 1000 at Costa Coffee', 1000, null, { sg: true, cur: 'INR', title: 'Costa Coffee' });

/* ---- adding: "+", "plus", brackets, currency inside or outside ---- */
one('Spent INR (300+200) at Costa Coffee', 500, '300 + 200', { title: 'Costa Coffee' });
one('spent (₹300 + ₹200) at costa', 500, '300 + 200', { cur: 'INR' });
one('₹300 + ₹200 coffee', 500, '300 + 200', { title: 'Coffee' });
one('300 + 200 coffee', 500, '300 + 200', { title: 'Coffee' });
one('coffee 300+200', 500, '300 + 200', { title: 'Coffee' });
one('coffee 300 plus 200', 500, '300 + 200', { title: 'Coffee' });
grouped('coffee 300 plus cake 200 at costa', [500], { titles: ['Coffee + cake'], maths: ['300 + 200'] }); // two food things said with plus: one entry (1.18 decision)
grouped('coffee 300 + cake 200 + tea 100', [600], { titles: ['Coffee, cake & tea'], maths: ['300 + 200 + 100'] });
one('300 rupees + 200 rupees for lunch', 500, '300 + 200', { title: 'Lunch', cur: 'INR' });
one('Rs. 300 + Rs. 200 lunch', 500, '300 + 200', { title: 'Lunch' });
one('rs 300 + rs 200 lunch', 500, '300 + 200');
one('1.5k + 500 groceries', 2000, '1500 + 500', { bucket: 'household' });
one('2 lakh + 50k for the car', 250000, '200000 + 50000');
one('300 plus 200 diye costa ko', 500, '300 + 200');
one('lunch 120.50 + 30.25', 150.75, '120.5 + 30.25');
one('300 + 200 = 500 lunch', 500, '300 + 200', { title: 'Lunch' });
one('300 + 200 = 600 lunch', 600, null); // the sum doesn't add up: left as said
one('INR 300 + SGD 20 dinner', 300, null); // two currencies: no sum
one('S$5 + S$3 kopi', 8, '5 + 3', { sg: true, cur: 'SGD' });
one('kopi 5 + 3', 8, '5 + 3', { sg: true, cur: 'SGD' });
one('$5 + $3 coffee', 8, '5 + 3', { sg: true, cur: 'SGD' });

/* ---- taking away: minus, less, a dash between two amounts, discounts ---- */
one('dinner 500 - 50', 450, '500 − 50', { title: 'Dinner' });
one('dinner 500 − 50', 450, '500 − 50');
one('dinner 500 minus 50', 450, '500 − 50');
one('dinner 500 less 50', 450, '500 − 50');
one('dinner 500 minus 50 discount', 450, '500 − 50', { title: 'Dinner' });
one('shoes 2000 - 10% discount', 1800, '2000 − 10%');
one('shoes 2000 minus 10%', 1800, '2000 − 10%');
one('500 with 50 off', 450, '500 − 50');
one('shoes 2000 with 10% off', 1800, '2000 − 10%', { title: 'Shoes' });
one('shoes 2000, 10% off', 1800, '2000 − 10%');
one('jeans 2000 after a 200 discount', 1800, '2000 − 200', { title: 'Jeans' });
one('jeans 2000 after a discount of 200', 1800, '2000 − 200', { title: 'Jeans' });
one('50 off on 500 pizza', 450, '500 − 50', { title: 'Pizza' });
one('10% off on 2000 jeans', 1800, '2000 − 10%', { title: 'Jeans' });
one('paid 500 with 50 cashback on amazon', 450, '500 − 50', { type: 'expense' });
one('got 50 cashback on 500 amazon order', 450, '500 − 50', { type: 'expense' });
one('paid 500, got 50 cashback', 450, '500 − 50', { type: 'expense' });
one('500 minus 50 ka discount', 450, '500 − 50');
one('dinner 500 - 600', 600, null); // can't spend less than nothing: left alone
one('dinner 300 with 500 off', 500, null);

/* ---- multiplying: x, ×, *, into, times, each, per head, twice ---- */
one('2 x 150 coffee', 300, '2 × 150', { title: 'Coffee' });
one('coffee 2x150', 300, '2 × 150', { title: 'Coffee' });
one('coffee 150x2', 300, '150 × 2');
one('coffee 150 x2', 300, '150 × 2');
one('coffee 150 × 2', 300, '150 × 2');
one('coffee 150*2', 300, '150 × 2');
one('3 into 150 chai', 450, '3 × 150', { title: 'Chai' });
one('chai 150 into 3', 450, '150 × 3');
one('3 times 150 for chai', 450, '3 × 150');
one('150 multiplied by 3 tea', 450, '150 × 3');
one('(300 + 200) x 2 movie tickets', 1000, '(300 + 200) × 2');
one('2 coffees at 150 each', 300, '2 × 150', { title: 'Coffees', sub: 'Food' });
one('2 coffees for 150 each at costa', 300, '2 × 150');
one('3 tickets 500 each', 1500, '3 × 500');
one('3 movie tickets at 500 each', 1500, '3 × 500', { title: 'Movie tickets' });
one('150 each for 3 coffees', 450, '3 × 150', { title: 'Coffees' });
one('chai 150 each for 3', 450, '3 × 150', { title: 'Chai' });
one('150 each x 3 coffees', 450, '3 × 150');
one('dinner 150 per person for 4', 600, '4 × 150', { title: 'Dinner' });
one('dinner for 4 people at 150 a head', 600, '4 × 150', { title: 'Dinner' });
one('dinner 1500 per head, 4 people', 6000, '4 × 1500', { title: 'Dinner' });
one('hotel 3000 per night for 3 nights', 9000, '3 × 3000', { title: 'Hotel' });
one('hotel 3 nights at 3000 a night', 9000, '3 × 3000', { title: 'Hotel' });
one('2 @ 150 coffee', 300, '2 × 150');
one('coffee 2 @ 150', 300, '2 × 150');
one('two coffees at 150 each', 300, '2 × 150', { title: 'Coffees' });
one('gym 2000 a month for 3 months', 6000, '3 × 2000');
one('300 twice costa', 600, '300 × 2');
one('costa coffee 300 double charged', 600, '300 × 2', { title: 'Costa coffee' });
one('costa charged me twice 300', 600, '300 × 2');
one('auto 50 2 baar', 100, '50 × 2', { title: 'Auto' });
one('auto 50 do baar', 100, '50 × 2');
one('300 two times parking', 600, '300 × 2');
one('2 kopi at 1.8 each', 3.6, '2 × 1.8', { sg: true, cur: 'SGD' });
one('kopi 1.8 x 2', 3.6, '1.8 × 2', { sg: true });

/* ---- tips, taxes, fees ---- */
one('dinner 3000 with 300 tip', 3300, '3000 + 300', { title: 'Dinner + tip' });
one('dinner 3000 plus 300 tip', 3300, '3000 + 300', { title: 'Dinner + tip' });
one('dinner 3000 + tip 300', 3300, '3000 + 300', { title: 'Dinner + tip' });
one('dinner 3000 tip 300', 3300, '3000 + 300', { title: 'Dinner + tip' });
one('dinner 3000 + 10% tip', 3300, '3000 + 10%', { title: 'Dinner + tip' });
one('500 plus 18% gst for the course', 590, '500 + 18%');
one('course 500 + gst 18%', 590, '500 + 18%');
one('laptop 50000 with 18% gst', 59000, '50000 + 18%');
one('swiggy 400 + 40 delivery fee', 440, '400 + 40', { title: 'Swiggy + delivery' });
one('swiggy 400 with 40 delivery charges', 440, '400 + 40', { title: 'Swiggy + delivery' });
one('dinner 3000 including 300 tip', 3000, null);
one('dinner 3000 incl 18% gst', 3000, null);
one('dinner 3000 with 300 tip included', 3000, null);
one('dinner 3000 + 10% tip split 4 ways', 3300, '3000 + 10%', { splitN: 4 });

/* ---- must not change ---- */
one('two hundred and fifty for lunch', 250, null, { title: 'Lunch' });
one('lunch and dinner 500', 500, null, { title: 'Lunch and dinner' });
one('bread and butter 120', 120, null, { title: 'Bread and butter' });
one('split 600 between me, Rahul and Priya', 600, null);
one('dinner 4000 split 4 ways', 4000, null, { splitN: 4 });
one('split 600 3 ways', 600, null, { splitN: 3 });
one('dinner 3000 split with priya', 3000, null, { split: 'Priya' });
one('Rahul and Priya owe me 300', 300, null);
one('dinner 3000 and priya owes me 1200', 3000, null, { split: 'Priya' });
many('cab 900 split 3 ways and 200 tip', [900, 200]); // 1.22 (the owner's call, changes L026): a split said with other things saves every item
one('on 12-12 lunch 300', 300, null);
one('lunch 300 on 12/12', 300, null);
one('5-6 people dinner 3000', 3000, null);
one('dinner 3000 - 4 people', 3000, null);
one('xbox game 3000', 3000, null);
one('max fashion 1200', 1200, null);
one('four ₹50 for chai', 450, null);
one('4.5k for shoes', 4500, null);
one('2 lakh gold coins', 200000, null, { type: 'investment' });
one('got 50 back', 50, null);
one('refund of 500 from amazon', 500, null, { type: 'refund' });
one('got 50 cashback', 50, null, { type: 'refund' });
one('uber 250 at 7 pm', 250, null);
one('flight 6e 2134 for 5600', 5600, null);
one('spent between 300 and 400 on dinner', 350, null, { title: 'Dinner' }); // a range: the middle
// 1.22 (R4 note): 'salary 50000 and bonus 10000' was one 50,000 income here, which lost the bonus; it is now two incomes (tests/f122_g2.js).
one('lent rahul 500 and priya 300', 500, null, { type: 'lent' });
one('rahul paid 300 and i paid 200 for dinner', 300, null);
one('yoga 300 twice a week', 300, null);
one('double room 5000', 5000, null);
one('double espresso 300', 300, null);
one('2 coffees and 3 teas for 450', 450, null);
one('2 coffees and a cake 450', 450, null);
one('coffee at 150', 150, null);
one('3 tickets for 1500', 1500, null);
one('2 coffees at 150', 150, null); // "each" not said: 150 could be the total
one('tickets 500 each', 500, null);
one('we paid 500 each for dinner', 500, null);
one('dinner 1200, 300 each', 1200, null);
one('dinner 4 people 1500 each split', 1500, null);
one('netflix 649 per month', 649, null);
one('300, 200', 300, null);
// 1.22 (B026): "coffee 300 cake 200" is two things said without "and"; it used to keep 300 and drop the cake (see f122_g2.js)
one('300 or 400 for dinner', 400, null);
one('I paid back Rahul 500', 500, null, { type: 'repaid_by_me' });
one('mom medicines 1200 and', 1200, null);
one('Spent INR 1000 at Costa Coffee', 1000, null, { title: 'Costa Coffee', cur: 'INR' });
one('S$12.50 grab', 12.5, null, { sg: true, cur: 'SGD' });
one('call +65 9123 4567 about the 50 refund', 50, null); // a phone number isn't a sum, and the refund is the 50

/* ---- "and" / "aur" / "&" / commas: one entry per amount ---- */
many('coffee 300 and cake 200 at Costa', [300, 200], { titles: ['Coffee · at Costa', 'Cake · at Costa'], parts: ['coffee 300 at Costa', 'cake 200 at Costa'] });
many('spent 300 on coffee and 200 on cake', [300, 200], { titles: ['Coffee', 'Cake'] });
many('uber 250 and lunch 400', [250, 400], { titles: ['Uber', 'Lunch'], subs: ['Travel', 'Food'] });
many('uber 250, lunch 400 and coffee 150', [250, 400, 150], { titles: ['Uber', 'Lunch', 'Coffee'] });
many('coffee 300, cake 200', [300, 200], { titles: ['Coffee', 'Cake'] });
many('300 and 200', [300, 200]);
many('coffee 300 and 200', [300, 200], { titles: ['Coffee', 'Coffee'] });
many('costa coffee 300 and 300', [300, 300], { titles: ['Costa coffee', 'Costa coffee'] });
many('300 aur 200 costa mein', [300, 200], { titles: ['Costa', 'Costa'] });
many('coffee 300 and also cake 200', [300, 200], { titles: ['Coffee', 'Cake'] });
many('coffee 300 & cake 200', [300, 200], { titles: ['Coffee', 'Cake'] });
many('coffee 2 x 150 and cake 200', [300, 200], { maths: ['2 × 150', null], titles: ['Coffee', 'Cake'] });
many('2 coffees at 150 each and a cake for 200', [300, 200], { maths: ['2 × 150', null] });
many('coffee 300 plus cake 200 and tea 100', [300, 200, 100], { titles: ['Coffee', 'Cake', 'Tea'] });
grouped('coffee 300 plus cake 200 and tea 100', [600], { titles: ['Coffee, cake & tea'] });
many('INR 300 and 200 at costa', [300, 200], { sg: true, curs: ['INR', 'INR'] });
many('300 and 200 rupees at costa', [300, 200], { sg: true, curs: ['INR', 'INR'] });
many('SGD 5 and INR 300 for snacks', [5, 300], { sg: true, curs: ['SGD', 'INR'] });
many('kopi 2 and teh 1.5', [2, 1.5], { sg: true, curs: ['SGD', 'SGD'], titles: ['Kopi', 'Teh'] });
many('grab 12 and lunch 8 at the hawker centre', [12, 8], { sg: true });
many('300 on monday and 200 on tuesday for lunch', [300, 200], { dates: ['2026-12-07', '2026-12-08'] });
many('yesterday coffee 300 and cake 200', [300, 200], { dates: ['2026-12-11', '2026-12-11'] });
many('coffee 300 and cake 200 yesterday', [300, 200], { dates: ['2026-12-11', '2026-12-11'] });
many('paid 500 and got 50 cashback', [500, 50], { types: ['expense', 'refund'] });
one('dinner 3000 and 300 tip', 3300, '3000 + 300', { title: 'Dinner + tip' }); // add-ons join the item before them, even after "and" (design doc)
many('sent mom 5000 and dad 3000', [5000, 3000], { buckets: ['family', 'family'], subs: ['Mom Allowance', 'Dad Allowance'] });
many('300 for petrol and 2000 for the electricity bill', [300, 2000], { subs: ['Travel', 'Electricity'] });
many('refund 300 and 200 from amazon', [300, 200], { types: ['refund', 'refund'] });
many('coffee ₹300 and cake ₹200', [300, 200], { curs: ['INR', 'INR'] });
many('INR (300 + 200) and INR 100 at costa', [500, 100], { sg: true, curs: ['INR', 'INR'], maths: ['300 + 200', null] });
many('INR (300 + 200) and 100 at costa', [500, 100], { sg: true, curs: ['INR', 'INR'] });
many('uber 250 then lunch 400', [250, 400]);
many('lunch 300 and coffee 150 at starbucks in singapore', [300, 150]);

/* ---- more ways people say it ---- */
one('Spent INR 300 plus INR 200 at Costa Coffee', 500, '300 + 200', { title: 'Costa Coffee' });
one('spent inr 300 + inr 200 at costa coffee', 500, '300 + 200', { title: 'Costa coffee' });
one('INR 300+INR 200 costa', 500, '300 + 200');
one('300 + 200 + 150 for groceries', 650, '300 + 200 + 150', { bucket: 'household' });
one('3 samosas @ 20', 60, '3 × 20', { title: 'Samosas' });
one('500 + 50 convenience fee movie tickets', 550, '500 + 50');
one('movie 2 tickets x 350', 700, '2 × 350');
one('₹350 x 2 movie tickets', 700, '350 × 2', { cur: 'INR' });
one('20% tip on 3000 dinner', 3600, '3000 + 20%', { title: 'Dinner + tip' });
one('300 tip on 3000 dinner', 3300, '3000 + 300', { title: 'Dinner + tip' });
one('grab 12.50 + 2 tip', 14.5, '12.5 + 2', { sg: true, cur: 'SGD' });
one('taxi 25 x 2', 50, '25 × 2', { sg: true });
/* ---- more that must stay as they were ---- */
one('split 600 into 3', 600, null);
one('dinner bill 1200 and I paid 600', 1200, null);
one('paid 500 and 200 was returned', 500, null);
one('4x4 rental 3000', 3000, null, { title: '4x4 rental' });
one('12 x 12 photo print 300', 300, null);
one('2+2 offer pizza 600', 600, null);
one('1+1 combo 250', 250, null);
one('groceries 1200 (milk 60, bread 40)', 1200, null);
one('500/2 dinner', 500, null);
one('7-eleven snacks 12', 12, null, { sg: true });
one('iphone 15 pro 120000', 120000, null);
one('disney plus 299', 299, null);
one('less than 500 for lunch', 500, null);
one('500 less than last month', 500, null);
one('half of 600 dinner', 600, null);
/* ---- more "and" ---- */
many('spent 300 at marks and spencer and 200 at zara', [300, 200], { titles: ['Marks and spencer', 'Zara'] });
many('coffee 300 and cake and cookies 200', [300, 200], { titles: ['Coffee', 'Cake and cookies'] });
many('lunch 300 and 200 more', [300, 200], { titles: ['Lunch', 'Lunch'] });
many('uber 250 + 30 tip and lunch 400', [280, 400], { maths: ['250 + 30', null], titles: ['Uber + tip', 'Lunch'] });
many('bought milk 60, bread 40 and eggs 90', [60, 40, 90], { titles: ['Milk', 'Bread', 'Eggs'] });
many('rent 25000, electricity 2000', [25000, 2000], { titles: ['Rent', 'Electricity'] });
many('petrol 2000 and 500 parking', [2000, 500], { titles: ['Petrol', 'Parking'] });
many('300 aur 200 ka coffee', [300, 200], { titles: ['Coffee', 'Coffee'] });
many('costa mein 300 aur 200', [300, 200], { titles: ['Costa', 'Costa'] });
many('chicken rice 5.50 and kopi 1.80 at maxwell', [5.5, 1.8], { sg: true, curs: ['SGD', 'SGD'], titles: ['Chicken rice', 'Kopi'] });

many('gave mom 2000 and 500 for medicines', [2000, 500], { subs: ['Mom Allowance', 'Health'] });
many('300 and 200 for lunch', [300, 200], { titles: ['Lunch', 'Lunch'] });
many('coffee 300 aur cake 200 costa mein', [300, 200], { parts: ['coffee 300 costa mein', 'cake 200 costa mein'] });
many('auto 20 and lunch 300', [20, 300], { titles: ['Auto', 'Lunch'] });
many('chai for 15 and samosa for 20', [15, 20], { titles: ['Chai', 'Samosa'] });
many('flight 5600 and hotel for 3 nights 6000', [5600, 6000], { titles: ['Flight', 'Hotel'] });
one('dinner for 2 and drinks 1500', 1500, null);
one('I spent 300 and she spent 200', 300, null);
one('spent 500 on 2 pizzas and 1 coke', 500, null);
one('300, 200, 100 for groceries', 300, null);

/* ---- one number said in parts is one amount, not two entries ---- */
one('1 lakh 20 thousand for the car', 120000, null, { title: 'Car' });
one('1 lakh and 20 thousand for the car', 120000, null, { title: 'Car' });
one('2 thousand and 500 for rent', 2500, null, { title: 'Rent' });
one('2 thousand 5 hundred rent', 2500, null);
one('2 lakh and 50k', 250000, null);
many('rent 25 thousand and electricity 2000', [25000, 2000], { titles: ['Rent', 'Electricity'] });
many('uber 1k and 500 lunch', [1000, 500], { titles: ['Uber', 'Lunch'] });

/* ---- 1.18: tips, GST, tax and fees after "and" / "aur" join the item before them; titles stop before a reason ---- */
one('zomato 400 and 50 tip', 450, '400 + 50', { title: 'Zomato + tip' });
one('zomato 400 aur 50 tip', 450, '400 + 50', { title: 'Zomato + tip' });
one('coffee 200 and service charge 20', 220, '200 + 20', { title: 'Coffee + service charge' });
one('electricity 2000 and 18% gst', 2360, '2000 + 18%', { title: 'Electricity + GST' });
one('uber 230 and tip 20', 250, '230 + 20', { title: 'Uber + tip' });
many('swiggy 450 and 40 delivery fee and uber 180', [490, 180], { titles: ['Swiggy + delivery', 'Uber'] });
many('rent 20000 and maintenance 3000', [20000, 3000], { titles: ['Rent', 'Maintenance'] });
one('Spent INR 300 plus INR 300 at Costa Coffee because I was charged twice', 600, '300 + 300', { title: 'Costa Coffee' });
one('costa coffee 350 coz they charged me twice', 700, '350 × 2', { title: 'Costa coffee' });

/* ---- 1.18: money coming back is never an add-on ("500 tax refund", "200 gst back") ---- */
one('hotel 8000 and 1440 tax', 9440, '8000 + 1440', { title: 'Hotel + tax' });
many('shopping 2000 and 500 tax refund', [2000, 500], { titles: ['Shopping', 'Tax refund'], types: ['expense', 'refund'] });
one('bill 1000 and 200 gst back', 1000, null); // as in 1.17: the first amount, never 1,200
one('amazon 1500 and 40 delivery charges returned', 1500, null);
// add-ons only join an expense or a refund: tax on pay is taken out, a tip isn't lent
one('salary 50000 and 5000 tax', 50000, null, { type: 'income' });
one('salary 50000 with 5000 tax', 50000, null, { type: 'income' });
one('Northwind paid 1200 dollars and 100 tax', 1200, null, { type: 'income', cur: 'USD' });
one('lent Rahul 500 and 50 tip', 500, null, { type: 'lent' });
one('refund 500 and 90 gst', 590, '500 + 90', { type: 'refund' });

/* ---- 1.18: a total or a balance said with the amounts is not money spent ---- */
// one entry is left: that part alone, with its own words
function kept(t, amount, title, math) {
  n++; XT.setRegions(['in']);
  const ds = XT.parseMany(t, IN), d = ds[0] || {}, why = [];
  if (ds.length !== 1) why.push('want 1 entry, got ' + ds.length);
  if (!near(d.amount, amount)) why.push('amount ' + amount);
  if (title && d.title !== title) why.push('title ' + title);
  if (math !== undefined && (d.math || null) !== math) why.push('math ' + math);
  if (d.part && (d.part.n !== 1 || d.part.skip)) why.push('part should be the only one');
  if (d.title !== XT.describe(d.raw, d).title) why.push('describe(d.raw) gives "' + XT.describe(d.raw, d).title + '"');
  if (why.length) bad(t, why.join(', '), show(ds));
}
many('coffee 300 and cake 200, total 500', [300, 200, 500], { titles: ['Coffee', 'Cake', 'Coffee'], skips: [null, null, 'total'] });
many('coffee 300 and cake 200, 500 in all', [300, 200, 500], { skips: [null, null, 'total'] });
many('swiggy 450, zomato 320 and uber 180, total 950', [450, 320, 180, 950], { skips: [null, null, null, 'total'] });
kept('spent 300 on lunch, 1700 left', 300, 'Lunch');
kept('lunch 300, balance 1700', 300, 'Lunch');
kept('had 2000 in my wallet, spent 300 on lunch', 300, 'Lunch');
kept('groceries 1200 and 800 left in wallet', 1200, 'Groceries');
many('paid balance 2000 for the sofa and 300 delivery', [2000, 300], { skips: [null, null] }); // "paid": a balance being paid is spending
many('total bill 500 and parking 50', [500, 50], { skips: [null, null] }); // a total only at the end

/* ---- 1.18: a tip or fee said after other words still joins its entry; "of that" is a piece, not more ---- */
kept('uber 250 to office and 50 tip', 300, 'Uber + tip · to office', '250 + 50');
kept('paid 300 for coffee, also 50 tip', 350, 'Coffee + tip', '300 + 50'); // was two entries before the rule
kept('lunch 400 with team and tip of 40', 440, 'Lunch + tip · with team', '400 + 40');
kept('swiggy 450 at home and 40 delivery fee', 490, 'Swiggy + delivery', '450 + 40');
many('dinner 3000 at Toit and 300 tip, uber 250', [3300, 250], { titles: ['Dinner + tip · at Toit', 'Uber'], maths: ['3000 + 300', null] });
many('cab 300 to airport and 50 toll', [300, 50], { titles: ['Cab · to airport', 'Toll'] }); // a toll isn't an add-on
kept('groceries 1200, and 300 of that was for mom', 1200, 'Groceries · for Mom', null);
kept('groceries 1200 out of which 300 for mom', 1200, 'Groceries · for Mom', null);
kept('groceries 1200, usme se 300 mom ke liye', 1200, null, null);
kept('dinner S$30 at Lau Pa Sat and S$5 tip', 35, 'Dinner + tip · at Lau Pa Sat', '30 + 5');
kept('swiggy 450 at home and 40 delivery charges', 490, 'Swiggy + delivery', '450 + 40');
many('swiggy 450 at home and 40 delivery', [450, 40]); // "delivery" alone isn't a fee, as in sums
many('dinner 3000 at Toit and 300 tip yesterday, uber 250', [3000, 300, 250]); // a tip with its own day stays its own entry

/* ---- 1.18: the currency is not part of the title; HK$, C$, NZ$ are their own dollars ---- */
one('dinner S$30 at Lau Pa Sat', 30, null, { cur: 'SGD', title: 'Dinner · at Lau Pa Sat' });
one('dinner 30 sgd', 30, null, { cur: 'SGD', title: 'Dinner' });
one('dinner 30 singapore dollars', 30, null, { cur: 'SGD', title: 'Dinner' });
one('grab S$ 12 to work', 12, null, { cur: 'SGD', title: 'Grab' });
one('dinner EUR 30', 30, null, { cur: 'EUR', title: 'Dinner' });
one('dinner €30', 30, null, { cur: 'EUR', title: 'Dinner' });
one('taxi 500 baht', 500, null, { cur: 'THB', title: 'Taxi' });
one('dinner THB 300', 300, null, { cur: 'THB', title: 'Dinner' });
one('dinner 30 ringgit', 30, null, { cur: 'MYR', title: 'Dinner' });
one('dinner 2000 yen', 2000, null, { cur: 'JPY', title: 'Dinner' });
one('dinner HK$80', 80, null, { cur: 'HKD', title: 'Dinner' });
one('dinner C$40', 40, null, { cur: 'CAD', title: 'Dinner' });
one('dinner NZ$40', 40, null, { cur: 'NZD', title: 'Dinner' });
one('php course 5000', 5000, null, { cur: 'INR' }); // a word, not pesos
one('lunch 500 php', 500, null, { cur: 'PHP', title: 'Lunch' });
one('dinner 30 sgd', 30, null, { cur: 'SGD', title: 'Dinner', sg: true });

/* ---- 1.18 decisions 2 and 3: the same bucket and sub-bucket said together is one entry; different things stay apart ---- */
grouped('coffee 200 plus cab 300', [200, 300], { titles: ['Coffee', 'Cab'] }); // two different things said with plus
grouped('Swiggy 450 + Zomato 320', [770], { titles: ['Swiggy + Zomato'], maths: ['450 + 320'], pieces: [2] });
grouped('swiggy 450 and zomato 320', [770], { titles: ['Swiggy & Zomato'] }); // brand names keep their capitals
grouped('milk 60, bread 45, eggs 90', [195], { titles: ['Milk, bread & eggs'], maths: ['60 + 45 + 90'], pieces: [3] });
grouped('milk 60, bread 45, eggs 90, total 195', [195], { titles: ['Milk, bread & eggs'] }); // the total isn't more spending
grouped('300 plus 200 INR at Costa Coffee', [500]); // a plain sum stays one entry
grouped('Spent INR 300 + INR 200 at Costa Coffee', [500], { maths: ['300 + 200'] });
grouped('dinner 3000 plus 300 tip plus cab 250', [3300, 250], { titles: ['Dinner + tip', 'Cab'] }); // the tip joins dinner; the cab is its own
grouped('lunch 450 yesterday and dinner 800 today', [450, 800]); // another day stays apart
grouped('lunch 450 and dinner 800 yesterday', [1250], { titles: ['Lunch & dinner'] }); // a day said once is for both
grouped('coffee 300 and cake 200 at Costa', [500], { titles: ['Coffee & cake · at Costa'] });
grouped('milk 60 and cab 200 and bread 45', [105, 200], { titles: ['Milk & bread', 'Cab'] }); // joined where the first one was
grouped('Rahul paid 600 for lunch and coffee 200', [600]); // someone else paying: never joined or cut
grouped('lunch 300 with Priya split equally and coffee 50', [300, 50]); // 1.22 (the owner's call): the split lunch and the coffee are two entries
grouped('milk 60, bread 45, curd 40, apples 180, bananas 50', [375], { titles: ['Milk, bread, curd, apples & bananas'], pieces: [5] }); // fruit and curd are groceries too
grouped('kela 40, chawal 120 and namak 20', [180], { pieces: [3] }); // Hindi staples
grouped('zorblax 100 and quintar 200', [100, 200]); // two things Sterling doesn't know are never joined
/* ---- what the Gemini instructions say about sums ---- */
n++; if (!/300 \+ 200/.test(XT.AI.system({ buckets: [], today: '2026-12-12' }))) bad('Gemini instructions', 'should mention totals', '');

console.log(fail ? `${n - fail}/${n} passed, ${fail} failures` : `${n}/${n} passed`);
if (fail) process.exitCode = 1;
