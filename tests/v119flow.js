// 1.19: which notes are card bills, EMIs, cash, wallet top-ups, savings or moves between your own accounts, and which stay plain
// spending. Spending that only looks like one ("auto to MG Rd", "take out dinner", "leather wallet") must never drop out.
require('../parser.js'); const X = globalThis.XT; X.setRegions(['in']);
const IN = { today: new Date(2026, 11, 12), people: ['Rahul', 'Mom', 'Priya'], incomeSources: ['Salary'], learn: {} };
// [note, expected: 'bill'|'emi'|'cash'|'wallet'|'savings'|'account'|'-' (plain, no note)]
const C = [
 ['Pay credit card bill. 1200','bill'],['HDFC credit card bill 18000','bill'],['ICICI card payment 12000','bill'],['cleared my axis card dues 9000','bill'],['amex bill 30000','bill'],['paid amex 30000','bill'],
 ['paid card bill 15000 from my sbi account','bill'],['credit card 5000 paid','bill'],['cc bill 4000','bill'],['paid this month\'s card bill 12000','bill'],['last month\'s credit card bill 9000','bill'],['paid november\'s amex bill 20000','bill'],
 ['paid 800 for memory card','-'],['graphics card 35000 paid','-'],['scratch card 100 paid','-'],['paid 100 for card reader','-'],['paid 1000 for credit card cover','-'],['groceries 800, paid card','-'],['petrol 2000 card payment','-'],['paid 2500 with my amex','-'],['Lunch on my HDFC card 400','-'],['credit card late fee 500','-'],
 ["Paid mom's card bill 5000",'other'],['paid mom card bill 5000','other'],['paid card bill for papa 6000','other'],['papa ka credit card bill 8000','other'],['paid rahul credit card bill 4000','other'],
 ['Paid EMI. for phone, 1200.','emi'],['fridge EMI 2000','emi'],['phone installment 3000','emi'],['no cost EMI 2500 for TV','emi'],['today phone emi 3000','emi'],['phone ki emi 3000','emi'],
 ['bought phone on emi 30000','-'],['bought laptop 60000 on emi','-'],['mutual fund instalment 5000','-'],['SIP instalment 5000','-'],['house emi 20000','-'],['flat emi 20000','-'],['Home loan EMI 25000','-'],['car loan emi 12000','-'],['emi bounce charges 500','-'],
 ['paid RD instalment 3000','savings'],['FD 50000','savings'],['put 10000 in FD','savings'],['5000 in PPF','savings'],['NPS contribution 5000','savings'],['moved 5000 to savings','savings'],
 ['auto to mg rd 150','-'],['uber to residency rd 300','-'],['shopping at linking rd 2000','-'],['dinner at brigade rd 1500','-'],['lunch at nps canteen 200','-'],['bought ppf passbook cover 50','-'],
 ['Took out 2000 from ATM','cash'],['withdrew 2000','cash'],['atm 2000','cash'],['took out 3000 cash','cash'],['ATM se 2000 nikale','cash'],
 ['take out dinner 800','-'],['paid for take out 500','-'],['chai near the atm 20','-'],['auto to the atm 50','-'],['withdrew 20000 from mutual funds','-'],
 ['Added 500 to Paytm wallet','wallet'],['paytm top up 500','wallet'],['loaded 1000 in amazon pay','wallet'],['added 500 to wallet','wallet'],
 ['leather wallet 1500','-'],['gave mom 500 for her wallet','-'],['uber via paytm wallet 300','-'],['uber 250 paytm wallet','-'],['zomato 450 from amazon pay balance','-'],['swiggy 300 via phonepe wallet','-'],['paytm recharge 299','-'],
 // round 2: places, names and fees that only look like money moves
 ['auto to NPS 80','-'],['cab to nps 250','-'],['nps school fees 45000','-'],['NPS fees 30000','-'],['paid fees to nps 30000','-'],['nps admission 20000','-'],['srs movie 400','-'],['SRS cinemas 600','-'],['booked tickets for srs cinema 600','-'],['made payment 500 at srs','-'],['rd sharma book 450','-'],['booked cab to fd office 300','-'],
 ['gift for sukanya 2000','-'],['sent 500 to sukanya','-'],['sukanya birthday 1000','-'],['sukanya samriddhi 5000','savings'],['hdfc fd 100000','savings'],['my fd 50000 at sbi','savings'],['50000 in fd','savings'],['put 10000 in sbi fd','savings'],['booked an fd 20000','savings'],
 ['transferred 3000 to my landlord account','-'],['sent 5000 to my driver account','-'],['transferred 6000 to my plumber account','-'],['sent 5000 to my society account','-'],['transferred 15000 to my home loan account','-'],['transferred 20000 to my loan account','-'],['transferred 10000 to my CA account','-'],['moved 5000 to my savings account','savings'],['moved 5000 to my other account','account'],
 ['paid 150 for library card','-'],['paid 50 for smart card','-'],['paid 100 for pvc card','-'],['paid 99 for a new card','-'],['card printing 500 paid','-'],['paid 1200 for card swipe machine','-'],
 ['atm card replacement 200','-'],['new atm card 150','-'],['withdrew 500 for petrol','-'],['petrol ke liye 500 nikala','-'],['500 nikale sabzi ke liye','-'],
 ['school fees second installment 20000','-'],['advance tax instalment 50000','-'],['property tax installment 3000','-'],['maintenance instalment 4000','-'],['gym fee installment 3000','-'],['coaching installment 15000','-'],['dinner with Emi 2000','-'],['gift for Emi 1500','-'],
 ['kabootar ko dana dala 50','-'],
 // round 3: spending said with a card, cash or a wallet stays that spending
 ['electricity bill on credit card 1800','-'],['mobile bill on my hdfc card 799','-'],['restaurant bill on amex 4000','-'],['hotel bill on card 12000','-'],['gas bill on card 650','-'],
 ['daant nikala dentist 1500','-'],['parking se gaadi nikali 100','-'],['print nikale 50','-'],['dinner 2000, paid cash from atm','-'],['groceries 1200 cash from atm','-'],['took 1000 from atm for vegetables','-'],
 ['petrol 500 dala paytm se','-'],['kal petrol dala 1500 phonepe se','-'],['paytm se 500 ka petrol dala','-'],['uber 300 added tip 50 venmo','-'],['added to cart 2000 amazon pay','-'],
 ['booked srs bus to chennai 900','-'],['transferred 50000 to dad for his fd','-'],['2 pizza slice bill 300','-'],['uni bill 2000','-'],['paid bob bill 500','-'],
 ['iphone 80000 on emi','-'],['tv 45000 on no cost emi','-'],['lunch with emi 500','-'],['paid 500 for new icici card','-'],['paid 200 for hdfc card delivery','-'],
 ['Dinner 1500 paid on card, card bill due next week','-'],['flight tickets 12000 on my HDFC card, will clear the card bill next month','-'],
 ['paytm mein 500 dale','wallet'],['atm se 2000 nikale','cash'],['moved 10000 from savings to fd','savings'],
 // round 4
 ['laptop 60000 on 6 month emi','-'],['bought tv 45000 on 12 months emi','-'],['bought fridge 30000 on hdfc card emi','-'],['iphone 80000 on credit card emi','-'],['tv 45000 no cost emi','-'],['iphone on emi 80000','-'],
 ["mom's emi 5000",'-'],["mom's phone emi 1500",'-'],["emi for dad's car 10000",'-'],["paid brother's laptop emi 3000",'-'],['sister ka emi 3000','-'],
 ['paid vendor 500 from hdfc credit card','-'],['paid shopkeeper 1200 icici card','-'],["paid amex 200 at Joe's",'-'],['paid 1500 from credit card','-'],
 ['gave 2000 cash to Rahul from atm','-'],
 ['fd 1,00,000','savings'],['ppf 12,500','savings'],['FD of 2 lakh','savings'],['opened rd 2000','savings'],['rd 2000','savings'],['5000 to ppf','savings'],
 ['hdfc 25000 card payment','bill'],['2500 for emi','emi'],['paid 3000 for emi','emi'],['paid hdfc credit card 20000','bill'],['Paid EMI. for phone, 1200.','emi'],
 // round 5
 ['tailor 400 at new rd','-'],['parcel 200 to new rd','-'],['courier 150 to my rd','-'],['sent parcel to new rd 300','-'],['shifted to new rd 5000','-'],['put 5000 in my rd','savings'],['my rd 3000','savings'],
 ['emi for car 15000','-'],['emi for flat 40000','-'],['car installment 12000','-'],['bike installment 3000','-'],
 ['paid 2000 for 150 cc bike service','-'],['paid 300 for 500 cc engine oil','-'],
 ['took out the car for servicing 3000','-'],['took out a loan 50000','-'],['autorickshaw 150 to SBI atm','-'],['took out 2000 cash','cash'],['atm 2000','cash'],
 // round 6
 ['sent 1500 to my a/c mechanic','-'],['transferred 800 to my bank relationship manager','-'],['sent 300 to my account executive','-'],['sent 2000 to my bank agent for documents','-'],
 ['booked srs 1200','-'],['srs booked 1200 for bangalore','-'],['srs contribution 15300','savings'],
 ['transferred 10000 from my current account to my savings account','account'],['moved 10000 from current to savings','account'],['moved 15000 from my salary account to my savings account','account'],
 ['company transferred 50000 to my account','-'],['priya transferred 3000 to my account','-'],['boss sent 2000 to my account','-'],['just transferred 5000 to my hdfc account','account'],
 ['flipkart axis card bill 6000','bill'],['swiggy hdfc card bill 5000','bill'],['amazon icici card bill 8000','bill'],['paid my myntra kotak card bill 2500','bill'],
 ['ssy 5000 for beti','savings'],['sukanya samriddhi 12000 for my daughter','savings'],['transferred 50000 to dad for his fd','-'],
 ['transferred 10000 to my sbi account for emi','account'],
 // round 7
 ['laptop 60000 via bajaj emi','-'],['iphone 80000 through hdfc emi','-'],['phone 25000 in 6 emis','-'],['sofa 45000 in 3 instalments','-'],['washing machine 28000 6 month emi','-'],['laptop 75000 converted to emi','-'],
 ['fd 50000 yesterday','savings'],['ppf 10000 last month','savings'],['fd 50000 on 3rd','savings'],['rd 5000 in sbi','savings'],['FD 50000 hdfc','savings'],['5000 in rd','savings'],['fd 100000 for 1 year','savings'],
 ['transferred 25000 to my hdfc credit card','bill'],['sent 5000 to my amex','bill'],['moved 10000 to my sbi card','bill'],
 ['pf withdrawal 50000','-'],['withdrew 50000 from pf','-'],['withdrew 10000 from zerodha','-'],['ppf withdrawal 50000','-'],
 ['Moved 10000 to my SBI account','account'],['transferred 5000 to my hdfc account','account'],['moved 20000 from my savings account to my salary account','account'],
 ['rent 15000 transferred from my sbi account','-'],['sent 2000 from my account to rahul','-'],['sent 5000 to my mom account','-'],['transferred 5000 to my son account for fees','-'],['transferred 5000 to my wife account','-'],['sent 5000 to mom','-'],
 ];
let bad = 0;
for (const [t, want] of C) {
  const r = X.parseMany(t, IN);
  const kinds = r.map(d => d.flow ? d.flow.kind : d.flowSet ? d.flowSet : d.flowOther ? 'other' : '-');
  const desc = r.map(d => `${d.type}/${d.bucket}${d.sub ? '/' + d.sub : ''} ${d.amount} "${d.title}"`).join(' || ');
  const ok = want == null ? null : (r.length === 1 && kinds[0] === want);
  if (ok === false) bad++;
  if (ok !== true) console.log((ok === null ? '    ' : ok ? 'ok  ' : 'BAD ') + t.padEnd(52) + ' [' + kinds.join(',') + '] ' + desc);
}
// several entries: each note stays with its own entry
const M = [['coffee 200 and put 10000 in FD', ['-', 'savings']], ['lunch 300 and 5000 in PPF', ['-', 'savings']], ['HDFC credit card bill 18000 and coffee 200 and took 2000 from ATM', ['bill', '-', 'cash']],
  ['Paid EMI. for phone, 1200. Japan trip, 200', ['emi', '-']], ['milk 60 and bread 40 from the store near atm', ['-', '-']], ['transferred 5000 and 3000 to my sbi account', ['account', 'account']], ['Moved 10000 to my SBI account and coffee 200', ['account', '-']], ['cab 200 and 300 from atm', ['-', 'cash']], ['movie 500 and popcorn 200 from atm', ['-', 'cash']], ['fd 50000 and rd 5000 last month', ['savings', 'savings']], ['put 10000 in FD and 5000 in RD', ['savings', 'savings']], ['withdrew 2000 and 3000 from ATM', ['cash', 'cash']], ['lunch 300 and took out 2000 cash', ['-', 'cash']], ['withdrew 5000 from atm and gave mom 2000', ['-']], ['card bill 15000 and coffee 200 at Starbucks', ['bill', '-']], ['atm 2000 and coffee 200 at Starbucks', ['cash', '-']], ['phone emi 3000 and lunch 400 at Saravana', ['emi', '-']], ['added 1000 to paytm and 299 for recharge', ['wallet', '-']], ];
for (const [t, want] of M) {
  const k = X.parseMany(t, IN).map(d => d.flow ? d.flow.kind : d.flowSet ? d.flowSet : '-');
  const ok = want === null || JSON.stringify(k) === JSON.stringify(want); if (!ok) bad++;
  console.log((ok ? 'ok  ' : 'BAD ') + t + ' [' + k.join(',') + ']');
}
for (const [t, want] of [['dinner 80 SGD and grab 12', ['SGD', 'SGD']], ['flight 600 dollars and taxi 30', ['USD', 'USD']], ['hotel 200 dollars and lunch 15', ['USD', 'USD']], ['coffee 5 dollars and dinner 40', ['USD', 'USD']], ['taxi 10 usd and hotel 180', ['USD', 'USD']], ['coffee 5 sgd and lunch 30', ['SGD', 'SGD']], ['flight 1100 and taxi 40 USD', ['USD', 'USD']], ['laptop 1500 and mouse 25 dollars', ['USD', 'USD']], ['rent 15000 and coffee 6 sgd', ['INR', 'SGD']], ['hotel 60000 and coffee 450 yen', ['JPY', 'JPY']], ['hotel 6000 and tuk tuk 50 baht', ['THB', 'THB']], ['macbook 5000 and case 40 dollars', ['USD', 'USD']], ['card bill 2000 and dinner 100 in usd', ['USD', 'USD']], ['amex bill 500 and chase bill 300 in dollars', ['USD', 'USD']], ['rent 25000 and coffee 5 dollars', ['INR', 'USD']]]) {
  X.setRegions(['in', 'sg']); const k = X.parseMany(t, IN).map(d => d.currency); X.setRegions(['in']);
  const ok = JSON.stringify(k) === JSON.stringify(want); if (!ok) bad++; console.log((ok ? 'ok  ' : 'BAD ') + t + ' [' + k.join(',') + ']');
}
for (const [t, want] of [['lunch 200 and dinner 300 at MG rd', 'at MG'], ['dinner 1200 and drinks 800 at ATM bar', 'ATM'], ['coffee 200 and cake 300 at Brigade Rd', 'Brigade'], ['dinner 2000 and put 200 in tip jar at Toit', 'Toit']]) {
  const r = X.parseMany(t, IN); const ok = r.length === 2 && r.every(d => (d.title + ' ' + (d.note || '') + ' ' + ((d.part && d.part.text) || '')).includes(want)); if (!ok) bad++; console.log((ok ? 'ok  ' : 'BAD ') + t + ' ' + JSON.stringify(r.map(d => d.title)));
}
for (const [t, want] of [['uob one card bill 600', 'UOB card bill'], ['paid emi 3000 for my iphone', 'iphone EMI'], ['emi of 5000 for phone', 'Phone EMI'], ['Paid EMI. for phone, 1200.', 'Phone EMI']]) {
  const d = X.parseMany(t, IN)[0]; const ok = !!d && d.title.toLowerCase() === want.toLowerCase(); if (!ok) bad++; console.log((ok ? 'ok  ' : 'BAD ') + t + ' "' + (d && d.title) + '"');
}
for (const [t, n] of [['coffee 300 and cake 200, 520 in total', 2], ['coffee 300 and cake 200, 560 in total with tax', 2], ['lunch 450 and dinner 800, 1400 total including tip', 2], ['milk 60, bread 45, eggs 90, 210 altogether', 3], ['lunch 450 and dinner 800 in all', 2]]) {
  const k = X.parseMany(t, IN).filter(d => !(d.part && d.part.skip)).length; const ok = k === n; if (!ok) bad++; console.log((ok ? 'ok  ' : 'BAD ') + t + ' [' + k + ' entries]');
}
console.log(bad ? bad + ' BAD' : 'all as expected'); process.exit(bad ? 1 : 0);
