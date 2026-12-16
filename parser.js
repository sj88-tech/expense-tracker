/* Parser + taxonomy. Pure functions, no DOM. */
(function (g) {
  'use strict';

  const DEFAULT_BUCKETS = [
    { id: 'personal', label: 'Personal', color: '#E8B4A0', subs: ['Food', 'Shopping', 'Travel', 'Internet', 'Personal Maintenance', 'Health', 'Entertainment', 'Subscriptions', 'Misc'] },
    { id: 'famtravel', label: 'Fam Travel', color: '#8FB3D9', subs: ['Cab', 'Train', 'Flight', 'Accommodation', 'Food', 'Visa', 'Misc'] },
    { id: 'household', label: 'Household', color: '#D9C79A', subs: ['Grocery', 'Shopping', 'Entertainment', 'Electricity', 'Internet', 'Food', 'Travel', 'Misc'] },
    { id: 'family', label: 'Family', color: '#E6E8EB', subs: ['Mom Allowance', 'Dad Allowance', 'Brother Allowance', 'Health Insurance', 'Others'] },
    { id: 'mommed', label: "Mom's Medical", color: '#8FD8B4', subs: [] },
    { id: 'dadmed', label: "Dad's Medical", color: '#7CC9C9', subs: [] },
    { id: 'gifts', label: 'Gifts', color: '#C3A6E0', subs: ['Family', 'Friends', 'Others'] },
    { id: 'business', label: 'Business', color: '#A7B0BA', subs: ['Software & Tools', 'Equipment', 'Internet', 'Co-working', 'Misc'] },
    { id: 'misc', label: 'Misc', color: '#7D828A', subs: [] }
  ];
  const clone = x => JSON.parse(JSON.stringify(x));
  // 1.17: one Travel bucket for every trip (who you went with is part of the trip, not the bucket).
  // The aliases let older sub-bucket names (Fam Travel's "Flight", Personal's "Travel" on a trip) land in the right place.
  const TRAVEL_SUBS = ['Flights', 'Stay', 'Cabs & trains', 'Food', 'Shopping', 'Activities & experiences', 'Visa & fees', 'Misc'];
  const TRAVEL_BUCKET = { id: 'travel', label: 'Travel', color: '#8FB3D9', icon: 'plane', subs: TRAVEL_SUBS.slice(),
    aliases: { Flight: 'Flights', Accommodation: 'Stay', Cab: 'Cabs & trains', Train: 'Cabs & trains', Visa: 'Visa & fees', Entertainment: 'Activities & experiences', Travel: 'Cabs & trains', Others: 'Misc' } };
  // The live bucket list. Starts as the defaults; the app swaps in the user's own list with setBuckets().
  const BUCKETS = clone(DEFAULT_BUCKETS);
  const DEFAULT_SUBS = new Set(DEFAULT_BUCKETS.reduce((a, b) => a.concat(b.subs.map(x => b.id + '|' + x)), []));
  function setBuckets(list) {
    if (!Array.isArray(list) || !list.length) return;
    BUCKETS.length = 0;
    // bucket lists can come back from the sheet: keep only safe ids, colours and plain text
    const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').slice(0, n);
    list.forEach(b => {
      if (!b || typeof b !== 'object') return;
      const c = clone(b);
      c.id = String(c.id || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40); if (!c.id || BUCKETS.some(x => x.id === c.id)) return;
      c.label = txt(c.label, 40) || 'Bucket';
      c.color = /^#[0-9A-Fa-f]{6}$/.test(c.color || '') ? c.color : '#7D828A';
      c.subs = Array.isArray(c.subs) ? c.subs.map(x => txt(x, 40)).filter(Boolean).slice(0, 30) : [];
      if (c.words) c.words = txt(c.words, 2000);
      if (c.subWords && typeof c.subWords === 'object') { const o = {}; for (const k of c.subs) if (c.subWords[k]) o[k] = txt(c.subWords[k], 600); c.subWords = o; } else delete c.subWords;
      if (c.aliases && typeof c.aliases !== 'object') delete c.aliases;
      if (c.icon != null) { c.icon = String(c.icon).replace(/[^a-z]/g, '').slice(0, 12); if (!c.icon) delete c.icon; }
      BUCKETS.push(c);
    });
    if (!BUCKETS.some(b => b.id === 'misc')) BUCKETS.push({ id: 'misc', label: 'Misc', color: '#7D828A', subs: [] });
  }
  const STARTER_BUCKETS = function (family) {
    const list = clone(DEFAULT_BUCKETS).filter(b => b.id !== 'mommed' && b.id !== 'dadmed' && b.id !== 'famtravel');
    const fam = list.find(b => b.id === 'family');
    fam.subs = (family || []).concat(['Health Insurance', 'Others']); // one sub-bucket per person you named in setup
    const per = list.find(b => b.id === 'personal'); per.subs = per.subs.map(x => x === 'Travel' ? 'Commute' : x); per.aliases = { Travel: 'Commute' };
    list.splice(1, 0, clone(TRAVEL_BUCKET));
    const gifts = list.find(b => b.id === 'gifts'); gifts.subs = ['Family', 'Friends', 'Others'];
    const biz = list.find(b => b.id === 'business'); biz.label = 'Work';
    return (family && family.length) ? list : list.filter(b => b.id !== 'family');
  };
  const INVEST_SUBS = ['SIPs/Stocks', 'Physical Gold', 'Savings'];
  // 1.19: money that moves between your own pockets is never spending (bucket "transfers")
  const TRANSFER_SUBS = ['Card bill', 'EMI', 'Cash', 'Wallet', 'Between accounts'];

  const TYPES = {
    expense: { label: 'Expense', short: 'Expense' },
    income: { label: 'Income', short: 'Income' },
    lent: { label: 'Lent', short: 'Lent' },
    repaid_to_me: { label: 'Got back', short: 'Got back' },
    borrowed: { label: 'Borrowed', short: 'Borrowed' },
    repaid_by_me: { label: 'Paid back', short: 'Paid back' },
    investment: { label: 'Invested', short: 'Invested' },
    refund: { label: 'Refund', short: 'Refund' },
    transfer: { label: 'Not spending', short: 'Not spending' }
  };

  const bucketById = id => BUCKETS.find(b => b.id === id);

  /* ---------- dates ---------- */
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

  function parseDate(t, today) {
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const shift = n => { const d = new Date(base); d.setDate(d.getDate() - n); return d; };
    // "due on the 25th", "for yesterday's cab", "kal wale 500": another day is named, not when this happened
    t = String(t).replace(/\bdue (?:on |by )?(?:the )?\d{1,2}(?:st|nd|rd|th)?\b/g, ' ').replace(/\bfor (?:yesterday's|last night's)/g, ' ').replace(/\bkal (?:wale|wala|wali|waale|waala)\b/g, ' ');
    if (/\bday before yesterday\b/.test(t)) return shift(2);
    if (/\byesterday\b/.test(t)) return shift(1);
    if (/\blast (?:night|evening)\b/.test(t)) return shift(1);
    const ago = t.match(/\b(\d{1,2}|a|one|two|three|four|five|six|seven|eight|nine|ten|couple(?: of)?)\s+(days?|weeks?)\s+(?:ago|back|before)\b/) || t.match(/\b(\d{1,2}|ek|do|teen|char|paanch)\s+(din|hafte|hafta)\s+(?:pehle|pahle|pehele)\b/); // 1.22: "3 din pehle"
    if (ago) {
      const AGO_N = { ek: 1, do: 2, teen: 3, char: 4, paanch: 5, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, couple: 2, 'couple of': 2 };
      const n = /^\d+$/.test(ago[1]) ? Number(ago[1]) : AGO_N[ago[1]];
      const days = /^(?:week|haft)/.test(ago[2]) ? n * 7 : n;
      if (days > 0 && days <= 62) return shift(days);
    }
    // Hindi: "kal 500 diye" is yesterday and "parso" the day before; "kal dunga", "kal karwana hai" is still to come.
    // The verb in kal's own part of the sentence decides ("kal dinner ka bill tha ..., wo kal dega": yesterday).
    const LATER = /\b(?:dunga|dungi|denge|dega|degi|dena hai|dene hai|karunga|karungi|karenge|karna hai|karwana hai|karwani hai|karvana hai|lunga|lungi|lenge|lena hai|jaunga|jaungi|jayenge|jaana hai|bharna hai|bharwana hai|hoga|hogi|honge|aayega|aayegi|lautayega|lautaega|lautayegi|tomorrow)\b/;
    const PAST = /\b(?:tha|thi|diya|diye|liya|liye|li|kiya|kiye|hua|hui|hue|gaya|gayi|gaye|laga|lagi|lage|bharwaya|bharwayi|dalwaya|dalwayi|mangaya|mangwaya|karwaya|karaya|khareeda|kharida|bheja|bheje|chukaya|paid|spent|bought|gave)\b/;
    const dayWord = (re, n) => { const m = re.exec(t); if (!m) return null; const cl = t.slice(m.index).split(/[,.;!?]/)[0]; if (LATER.test(cl)) return 0; if (PAST.test(cl)) return n; return LATER.test(t) ? 0 : n; };
    if (!/\baaj\b/.test(t)) {
      const p2 = dayWord(/\b(?:parso|parson|parsoo)\b/, 2); if (p2) return shift(p2); if (p2 === 0) return base;
      const k1 = dayWord(/\bkal\b/, 1); if (k1) return shift(k1); if (k1 === 0) return base;
    }
    const wd = t.match(/\b(?:last|on|this)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
    if (wd) {
      const target = DAYS.indexOf(wd[1]);
      let diff = (base.getDay() - target + 7) % 7;
      if (/\blast\b/.test(wd[0]) && diff === 0) diff = 7;
      return shift(diff);
    }
    const MON = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
    // 1.22: only real month names, so "2 novels", "3 decaf" and "Marriott 20" aren't dates
    const MONW = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?';
    const md = t.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (' + MONW + ')(?![a-z])')) || t.match(new RegExp('\\b(' + MONW + ') (?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\b'));
    if (md) { // 1.19: a month said with the day
      const a1 = /^\d/.test(md[1]), day = Number(a1 ? md[1] : md[2]), mon = MON.split('|').indexOf((a1 ? md[2] : md[1]).slice(0, 3));
      if (day >= 1 && day <= 31 && mon >= 0) { let d = new Date(base.getFullYear(), mon, day); if (d > base) d = new Date(base.getFullYear() - 1, mon, day); if (d.getDate() === day) return d; }
    }
    const dm = t.match(/\bon (?:the )?(\d{1,2})(?:st|nd|rd|th)\b/);
    if (dm) {
      const day = Number(dm[1]);
      if (day >= 1 && day <= 31) {
        let d = new Date(base.getFullYear(), base.getMonth(), day);
        if (d.getMonth() !== base.getMonth() || d > base) d = new Date(base.getFullYear(), base.getMonth() - 1, day);
        if (d.getDate() === day) return d;
      }
    }
    return base;
  }

  /* ---------- amounts ---------- */
  const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const BIG = { million: 1e6, thousand: 1e3, k: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
  const SUFFIX = { million: 1e6, k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, hundred: 100 };

  function wordNumbers(t, all) {
    const toks = t.split(/[^a-z]+/).filter(Boolean);
    let best = null, total = 0, cur = 0, active = false; const runs = [];
    const flush = () => { if (active) { const v = total + cur; if (v > 0) runs.push(v); if (v > 0 && (best === null || v > best)) best = v; } total = 0; cur = 0; active = false; };
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i], next = toks[i + 1];
      if (w in NUMW) { cur += NUMW[w]; active = true; }
      else if (w === 'a' && next && (next === 'hundred' || next in BIG)) { cur += 1; active = true; }
      else if (!active && /^(hundred|thousand|lakhs?|lacs?|crores?|million)$/.test(w)) { if (w === 'hundred') cur = 100; else total = BIG[w]; active = true; } // 1.22: "paid hundred", "thousand two hundred"
      else if (w === 'half' && active) { cur += 0.5; }
      else if (w === 'hundred' && active) { cur = (cur || 1) * 100; }
      else if (w in BIG && active) { total += (cur || 1) * BIG[w]; cur = 0; }
      else if (w === 'and' && active) { /* keep going */ }
      else flush();
    }
    flush();
    return all ? runs : best; // all: every amount said in words ("forty rupees and coffee thirty" = 40, 30), for amountsOk
  }

  // Currencies said out loud. Order matters: specific names before generic ones ("sri lankan rupees" before "rupees").
  const CUR_WORDS = [
    ['USD', /\b(usd|us dollars?|american dollars?)\b|\bus\$/], ['SGD', /\b(sgd|singapore dollars?|sing dollars?)\b|\bsg?\$/],
    ['AUD', /\b(aud|australian dollars?|aussie dollars?)\b|\bau?\$/], ['CAD', /\b(cad|canadian dollars?)\b|\bca?\$/], ['HKD', /\b(hkd|hong kong dollars?)\b|\bhk\$/], ['NZD', /\b(nzd|new zealand dollars?|kiwi dollars?)\b|\bnz\$/],
    ['EUR', /€|\b(eur|euros?)\b/], ['GBP', /£|\b(gbp|pounds? sterling|quid)\b|(?<!\b(?:lost|lose|losing|gained|gain|weigh|weighs|weighed|weighing)\s+[\d.]*)\d\s?pounds?\b(?!\s*\d|\s+(?:of|chicken|mutton|meat|beef|pork|lamb|fish|prawns?|shrimps?|salmon|rice|flour|atta|sugar|dal|potatoes|onions|tomatoes|apples|bananas|grapes|coffee beans|cheese|butter|paneer|veggies|vegetables)\b)/], ['JPY', /¥|\b(jpy|yen)\b/], ['THB', /฿|\b(thb|baht)\b/],
    ['MYR', /\b(myr|ringgit)\b|\brm\s?\d/], ['IDR', /\b(idr|rupiah)\b/], ['PHP', /₱|\bpesos?\b|\bphp\s?\d|\d\s?php\b/], ['VND', /₫|\bvnd\b|\d\s?dong\b/], // "php course", "Dong Phuong": only next to a number
    ['AED', /\b(aed|dirhams?)\b/], ['LKR', /\b(lkr|sri lankan rupees?)\b/], ['NPR', /\b(npr|nepali rupees?)\b/], ['KRW', /₩|\bkrw\b|\d\s?won\b(?!\s*\d|\s+(?:the|a|an|it|this|that|my|our|by|from|against|back|me|us|him|her|them)\b)/],
    ['CNY', /\b(cny|rmb|yuan)\b/], ['CHF', /\b(chf|swiss francs?)\b|\d\s?francs?\b/],
    ['INR', /₹|\b(inr|rs\.?|rupees?|rupaye|rupay|rupaiye)(?![a-z])/]
  ];
  // The currency a sentence names, or null. "dollars" alone means the local dollar when travelling (e.g. SGD), else US dollars.
  function detectCurrency(t, dollar) {
    for (const [code, re] of CUR_WORDS) if (re.test(t)) return code;
    if (/\$|\bdollars?\b/.test(t)) return dollar || 'USD';
    if (/\bbucks\b/.test(t)) return dollar || null; // "340 bucks" at home is the home currency; abroad, the local dollar
    return null;
  }
  // a currency named by name or symbol ("baht", "S$"), not just "$" or "dollars"
  function namedCurrency(t) { for (const [code, re] of CUR_WORDS) if (re.test(t)) return code; return null; }
  function parseAmount(t, ctx) {
    ctx = ctx || {};
    const named = detectCurrency(t, ctx.dollar);
    let clean = t.replace(/(\d),(?=\d)/g, '$1');
    // dictation sometimes splits a number: "four ₹50" / "four rupees 50" for 450, "two ₹99" for 299
    const DIG = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
    clean = clean.replace(/\b(one|two|three|four|five|six|seven|eight|nine)\s*(₹|rs\.?|rupees?)\s*(\d{2})\b/g, (m, w, cur, n) => '₹' + DIG[w] + n);
    const re = /(₹|\brs\.?|\binr|\$|€|£|¥|฿|₱|₫|₩|\brm)?\s*(\d+(?:\.\d+)?)\s*(k|thousand|million|lakhs?|lacs?|crores?|hundred)?\b/g;
    let m, best = null, marked = null;
    while ((m = re.exec(clean))) {
      let v = parseFloat(m[2]);
      if (m[3]) v *= SUFFIX[m[3]];
      const after = clean.slice(m.index + m[0].length, m.index + m[0].length + 4);
      const isDay = !m[1] && !m[3] && /^(st|nd|rd|th)\b/.test(after);
      const isDateCtx = !m[1] && !m[3] && /\bon (the )?$/.test(clean.slice(Math.max(0, m.index - 7), m.index));
      if (isDay || isDateCtx) continue;
      if (m[1] && marked === null) marked = v;
      if (best === null || v > best) best = v;
    }
    let amount = marked !== null ? marked : best;
    if (amount === null) amount = wordNumbers(clean);
    return { amount: amount === null ? null : Math.round(amount * 100) / 100, currency: named || ctx.currency || 'INR', named: !!named };
  }

  /* ---------- people ---------- */
  const STOP = new Set(('me my the a an him her them back rs rupees rupee inr for it some money cash i you on and half dinner lunch breakfast via ' +
    'paytm gpay upi bank account to from with of in at by this that today yesterday last week next return returned will he she they ' +
    'paid pay gave give got received lent borrowed loan owes owe split dollars dollar usd bucks k thousand lakh hundred ' +
    'please also just again our your their his it\'s its was is be has had have bill fees fee').split(' '));
  const FAMILY_WORDS = /\b(mom|mum|mother|maa|mummy|mumma|ma|dad|papa|father|bro|brother|bhai|family|fam|parents|mom's|dad's|mummy's|papa's)\b/;

  // your income sources ("Salary", a client's name) are never read as a person (set for each note from your own settings)
  let SRC_WORDS = new Set();
  const notPerson = w => STOP.has(w) || SRC_WORDS.has(w);
  // 1.22: Devanagari letters to plain Latin, only to match a name with your people ("राहुल" → "rahul", "प्रिया" → "priya")
  const DV_C = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h' };
  const DV_V = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n' };
  function devLatin(w) {
    const cs = [...String(w).replace(/\u093C/g, '')]; let out = '';
    cs.forEach((c, i) => { if (DV_C[c]) { out += DV_C[c]; if (cs[i + 1] && DV_C[cs[i + 1]]) out += 'a'; } else if (DV_V[c]) out += DV_V[c]; });
    return out;
  }
  function findPerson(t, raw, people) {
    // known people first (longest name first)
    const known = [...people].sort((a, b) => b.length - a.length);
    for (const p of known) {
      const re = new RegExp('\\b' + p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
      if (re.test(t)) return p;
    }
    // 1.22: a name in Devanagari ("राहुल को 500 उधार दिए"): one of your people when it sounds the same, else the name as said
    const dv = /([\u0900-\u097F]+)\s+(?:ko|ne|se)\b/.exec(t);
    if (dv) { const sq = x => String(x).toLowerCase().replace(/w/g, 'v').replace(/(.)\1+/g, '$1'); const lat = sq(devLatin(dv[1])); return known.find(p => sq(p) === lat) || dv[1]; }
    // 1.22: "lent 500 to my friend Meera": the name after friend/colleague/cousin
    const fm = /\bmy\s+(?:friend|colleague|cousin|buddy|roommate|flatmate|neighbou?r)\s+([a-z]+)/.exec(t);
    if (fm && !notPerson(fm[1]) && !PERSON.bro.test(fm[1]) && fm[1].length > 1) { const o = raw.match(new RegExp('\\b' + fm[1] + '\\b', 'i')); const s = o ? o[0] : fm[1]; return s.charAt(0).toUpperCase() + s.slice(1); }
    // 1.22: "lent 1000 to my brother", "lent bro 1000": your brother from Family (L071), never a person called "Bro"
    if (/\b(?:lent|loaned|loan to|gave|give|paid|pay|returned|repaid|owe|borrowed from|took from|back from|back to|from|to|with)\s+(?:back\s+)?(?:to\s+)?(?:my\s+)?(?:bro|brother|bhai|bhaiya)\b/.test(t) || /^(?:my\s+)?(?:bro|brother|bhai|bhaiya)\s+(?:paid|returned|gave|lent|owes|sent|repaid|ne|borrowed)\b/.test(t) || /\b(?:bhai|bhaiya)\s+(?:ko|se|ne)\b/.test(t)) { const bp = broPerson(); return bp ? bp.name.charAt(0).toUpperCase() + bp.name.slice(1) : null; }
    const pats = [
      /\b(?:lent|loaned|loan to|gave|give|paid|pay|returned|repaid|owe|borrowed from|took from|back from|back to|from|to|with)\s+(?:back\s+)?(?:to\s+)?([a-z]+)/g,
      /^([a-z]+)\s+(?:paid|returned|gave|lent|owes|sent|repaid|ne|borrowed)\b/g
    ];
    for (const re of pats) {
      let m;
      while ((m = re.exec(t))) {
        const w = m[1];
        if (!notPerson(w) && !/^\d/.test(w) && w.length > 1) {
          const orig = raw.match(new RegExp('\\b' + w + '\\b', 'i'));
          const s = orig ? orig[0] : w;
          return s.charAt(0).toUpperCase() + s.slice(1);
        }
      }
    }
    return null;
  }

  /* ---------- type ---------- */
  // "the cab back", "auto back home", "on the way back": a trip back, not money coming back
  const TRIP_BACK = /\b(?:cab|cabs|taxi|taxis|auto|autos|rickshaw|uber|ola|rapido|grab|gojek|lyft|ride|rides|bus|train|metro|flight|flights|drive|walk|way|came|come|coming|went|go|going|trip|journey|ferry|boat|tuk ?tuk|ticket|tickets|fare)\s+(?:(?:rs\.?|₹|s\$|\$)?\s*\d[\d,.]*\s*(?:rs|rupees|bucks|dollars)?\s+)?back\b|\bback\s+(?:home|to (?:the )?(?:office|work|home|hotel|room|flat|apartment|airport|station|city|town|hostel|pg))\b/gi;
  const noTripBack = t => String(t || '').replace(TRIP_BACK, ' ');
  function detectType(t, incomeSources, people) {
    const t0 = String(t || '').replace(/\s+/g, ' ');
    t = noTripBack(t).replace(/\s+/g, ' ').trim();
    // money back from a shop or a cancelled order: "the money came back to the wallet", "returned the kurta, 1,499 back to my card"
    if (/\b(?:cancel(?:l)?ed|cancellation|returned|return)\b/.test(t0) && /\b(?:came back|money back|credited back|back to (?:my |the )?(?:wallet|card|account|bank|upi))\b/.test(t0)) return 'refund';
    if (/\bmoney came back\b|\bcame back to (?:my |the )?(?:wallet|card|account)\b/.test(t0)) return 'refund';
    const srcRe = incomeSources.length ? new RegExp('\\b(' + incomeSources.map(s => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b') : null;
    if (/\b(refund(ed)?|cashback|cash back)\b/.test(t)) return 'refund';
    // 1.22: "zomato gave 100 back": a shop or an app giving money back is a refund, not a person
    const SHOPS = /^(amazon|flipkart|myntra|ajio|meesho|nykaa|swiggy|zomato|blinkit|zepto|bigbasket|instamart|dmart|uber|ola|rapido|airline|indigo|irctc|makemytrip|goibibo|hotel|store|shop|mall|seller|merchant|paytm|phonepe|gpay|bank)$/;
    const subj = (/^(?:the\s+)?([a-z]+)\s+(?:gave|paid|sent|returned|refunded|credited|transferred)\b.*\bback\b/.exec(t) || [])[1];
    if (subj && (SHOPS.test(subj) || isBrand(subj))) return 'refund';
    // 1.22: "gave Priya 1000 back", "gave priya back 1000", "finally gave rahul his 500 back": paying someone back; "gave me 500 back" is money back to you
    const LEAD = '^(?:(?:i|we|finally|today|yesterday|just|already|also|ok|okay|so|then|and|kal|aaj|have|has|had)\\s+)*';
    const BAMT = '(?:(?:rs\\.?|₹|inr|s?\\$)\\s*)?\\d[\\d,.]*\\s*(?:k\\b)?\\s*(?:(?:rs|rupees|bucks|dollars|inr)\\b)?\\s*';
    const NOTWHO = '(?!(?:the|a|an|it|that|this|money|cash|amount|loan|some|back|to)\\b)';
    if (new RegExp('^(?:[a-z]+\\s+)?(?:paid|gave|sent|returned|transferred)\\s+(?:me|us)\\s+(?:(?:my|our|the)\\s+)?' + BAMT + 'back\\b').test(t)) return 'repaid_to_me';
    if (new RegExp(LEAD + '(?:paid|gave|sent|returned|transferred)\\s+(?!me\\b|us\\b)' + NOTWHO + '[a-z]+\\s+(?:(?:his|her|their|the)\\s+)?' + BAMT + 'back\\b').test(t) || new RegExp(LEAD + '(?:paid|gave|sent|returned|transferred)\\s+(?!me\\b|us\\b)' + NOTWHO + '[a-z]+\\s+back\\s+' + BAMT.replace(/\\s\*$/, '') + '(?!\\S)').test(t)) return 'repaid_by_me';
    // 1.22: with someone you know: "returned priya 1000", "received 500 from rahul", "2000 back from asha", "rahul sent me 500",
    // "rahul paid 300 of the 500 he owes me" are loans paid back; "rahul se 500 liye" is borrowing (as "took 500 from rahul")
    const kp = (people || []).map(p => String(p || '').toLowerCase().trim()).filter(p => p.length > 1 && !/^(?:mummy|mumma|mommy|mom|mum|mother|maa|papa|dad|daddy|father|bhai|bhaiya|brother|sister|didi)$/.test(p) && !(incomeSources || []).some(s => String(s).toLowerCase() === p));
    if (kp.length) {
      const KP = '(?:' + kp.sort((a, b) => b.length - a.length).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b';
      if (new RegExp(LEAD + '(?:returned|repaid)\\s+' + KP + '(?!.*\\bto\\s+(?:me|us)\\b)').test(t)) return 'repaid_by_me';
      if (new RegExp('^(?:(?:today|yesterday|kal|aaj|just|also|finally|so|ok|okay|and|then)\\s+)*' + KP + '\\s+(?:(?:just|also|finally|has|have|had|already)\\s+)*(?:gave|sent|transferred|paid|returned)\\s+(?:me|us)\\b').test(t) || new RegExp('\\b(?:got|get|received|recieved|receive)\\b.*\\bfrom\\s+' + KP).test(t) || new RegExp('\\bback\\s+from\\s+' + KP).test(t) || new RegExp('^' + KP + '\\s+(?:paid|gave|sent|returned|transferred)\\b.*\\b(?:he|she|they)\\s+(?:still\\s+)?owes?\\s+(?:me|us)\\b').test(t)) return 'repaid_to_me';
      if (new RegExp('^' + KP + '\\s+se\\b.*\\b(?:liye|liya|le liye|le liya|lie)\\b').test(t) && !/\b(?:udhaar|wapas|vapas)\b/.test(t)) return 'borrowed';
    }
    // "rahul ko 500 lautaye", "rahul ke 500 wapas kar diye": you paid back
    if (/\b(?:ko|ke)\b.*\b(?:lautaye|lautaya|lautayi|lauta diye|lauta diya|lauta di)\b/.test(t) && !/\bne\b/.test(t)) return 'repaid_by_me';
    if (/\bke\b.*\b(?:wapas|vapas)\b.*\b(?:kiye|kiya|diye|diya|de diye|kar diye|kar diya)\b/.test(t) && !/\bne\b/.test(t)) return 'repaid_by_me';
    // "transferred 1000 back to priya" (not back to your own account)
    if (/\b(?:transferred|transfered)\b.*\bback to\b(?!\s+(?:me|us|my|the|our|savings|account|wallet|card|bank)\b)/.test(t)) return 'repaid_by_me';
    // repayments
    const tMe =t.replace(/\b(?:pay|pays|paid|give|gives|gave|return|returns|returned|send|sends|sent|transfer|transfers)\s+(?:me|us)\s+back\b/g, ' ');
    if (/\b(i|we)\s+(paid|gave|returned|repaid|sent)\b.*\bback\b/.test(tMe) || /\b(paid|gave|returned|sent)\b.*\bback to\b/.test(t) || /\b(?:paid|gave|sent|returned) back\s+(?!me\b|us\b)[a-z]+/.test(t) && /^(?:(?:i|we|finally|today|yesterday|just|already|also|ok|okay|so|then|and|kal|aaj|have|has|had)\s+)*(?:i\b|we\b|paid back|gave back|sent back|returned back)/.test(t) || /^(?:(?:i|we|finally|today|yesterday|just|already|also|ok|so|then|kal|aaj)\s+)*(?:paid|gave|sent|returned) back\b.*\bto\s+(?!me\b|us\b)[a-z]+/.test(t) || /\b(returned|repaid)\b.*\bto\b(?!\s+(?:me|us)\b)/.test(t) && !/\b(amazon|flipkart|myntra|ajio|meesho|nykaa|swiggy|zomato|blinkit|zepto|bigbasket|instamart|dmart|store|shop|mall|seller|shoes|order)\b/.test(t) || /^repaid\b/.test(t))
      return 'repaid_by_me';
    if (/^(?!i\b|we\b)[a-z]+ (returned|repaid)\b(?!.*\bto\b(?!\s+(?:me|us)\b))/.test(t) && !/\b(amazon|flipkart|myntra|ajio|meesho|nykaa|swiggy|zomato|blinkit|zepto|bigbasket|instamart|dmart|store|shop|mall|seller|shoes|order)\b/.test(t)) return 'repaid_to_me';
    if (/\b[a-z]+ ne\b.*\b(wapas|vapas|vaapas|lautaye|lauta|return)\b/.test(t)) return 'repaid_to_me';
    if (/\b(wapas|vapas)\b.*\b(kiye|kiya|diye|diya|de diye)\b/.test(t) && /\bko\b/.test(t)) return 'repaid_by_me';
    if (/\budhaar\b/.test(t) && /\bliye|liya\b/.test(t)) return 'borrowed';
    if (/\budhaar\b/.test(t) && /\bne\b/.test(t) && /\b(?:mujhe|mujhko|hume|humein|hamein|humko)\b/.test(t)) return 'borrowed'; // 1.22: "rahul ne mujhe 500 udhaar diye": he lent to you
    if (/\budhaar\b/.test(t)) return 'lent';
    // "got 500 back from amazon for the returned shoes": money back from a shop or an order is a refund
    if (/\b(got|get|received|recieved)\b.*\bback\b/.test(t) && /\b(returned|return|returning|order|ordered|cancel(?:l)?ed|cancel(?:l)?ation|amazon|flipkart|myntra|ajio|meesho|nykaa|swiggy|zomato|blinkit|zepto|bigbasket|instamart|dmart|uber|ola|rapido|airline|indigo|irctc|makemytrip|goibibo|hotel|store|shop|mall|merchant|seller)\b/.test(t)) return 'refund';
    if (/\b(got|get|received|recieved)\b.*\bback\b/.test(t) || /\b(paid|gave|returned|repaid|sent)\s+(me\s+)?back\b/.test(t) || /\breturned (me|my)\b/.test(t) || /\brepaid me\b/.test(t) || /\bpaid me back\b/.test(t))
      return 'repaid_to_me';
    if (/\b(?:i|we) (?:still )?owe\b/.test(t)) return 'borrowed';
    if (/\bborrowed\b.*\bfrom (?:me|us)\b/.test(t)) return 'lent'; // 1.19: someone borrowed from you
    // 1.22: "rahul borrowed 500": someone else is the one who borrowed (not "I borrowed", not "borrowed from Priya")
    const bw = /^(?:(?:today|yesterday|kal|aaj|just|also|finally|so|ok|okay|and|then)\s+)*([a-z]+)\s+(?:(?:has|had|just|also|again)\s+)*borrowed\b(.*)$/.exec(t);
    if (bw && !/^(i|we|me|us|you|money|cash|amount|loan|have|has|had|just|already|maine|mene|humne|today|yesterday|kal|aaj)$/.test(bw[1]) && !/\bfrom\s+(?!me\b|us\b)[a-z]/.test(bw[2])) return 'lent';
    if (/\b(borrowed|borrow)\b/.test(t) || /\blent me\b/.test(t) || /\btook (a )?loan\b/.test(t) || /\btook (?:₹|rs\.?\s*)?(?:\d[\d,]*k?|money|cash|some money|a few)\b.* from\b/.test(t) && !/\bfrom (?:the )?(atm|bank|account)\b/.test(t))
      return 'borrowed';
    if (/\blent\b|\bloaned\b|\bloan to\b|\bgave .*\b(return|back|loan)\b/.test(t)) return 'lent';
    if (/\b\d+(?:\.\d+)?\s*(?:g|gm|gms|gram|grams)\s+(?:of\s+)?(?:(?:22|24|18)\s*(?:k|kt|carat)\s+)?gold\b/.test(t) && !/\b(?:chain|ring|rings|earrings|necklace|bangle|bangles|bracelet|pendant|jewellery|jewelry)\b/.test(t)) return 'investment'; // 1.22: "bought 10 grams of gold"
    if (/\bsip\b|\bmutual funds?\b|\bstocks?\b|\bshares\b|\binvest(ed|ment|ing)?\b|\b(gold (coin|coins|bar|biscuit))\b|\bphysical gold\b|\bdigital gold\b|\bbought gold\b/.test(t.replace(/\b(?:out of|in) stock\b/g, ' '))) return 'investment';
    // money given to you: "got 500 shagun from mama", "collected 888 in ang bao", "mummy ne 2000 bheje", "tuition fees from my students"
    if (/\b(?:got|received|recieved|collected|mila|mile|mili)\b/.test(t) && /\b(?:shagun|ang ?bao|ang ?pow|hong ?bao|red packets?|eidi|salami|birthday money|gift money|cash gift)\b/.test(t)) return 'income';
    if (/\b(?:mummy|mumma|mom|maa|papa|dad|daddy|bhai|bhaiya|didi|nani|nana|dadi|dada|mama|mami|chacha|chachi|bua|mausi|uncle|aunty)\s+ne\b/.test(t) && /\b(?:bheje|bheja|bhej diye|bhejwaye|diye|diya|de diye|transfer kiye|send kiye)\b/.test(t) && !/\b(?:udhaar|wapas|vapas|lauta)/.test(t)) return 'income';
    // 1.22: the same in English: "mom sent me 2000", "dad transferred 5000 to me", "received 2000 from dad", "pocket money 2000 from dad" ("sent mom 5000" is still money you give)
    const KIN = '(?:mummy|mumma|mommy|mom|mum|mother|maa|papa|pappa|dad|daddy|father|parents|bhai|bhaiya|brother|sister|didi|nani|nana|dadi|dada|mama|mami|chacha|chachi|bua|mausi|uncle|aunty|aunt|grandma|grandpa|granny|grandmother|grandfather|in ?laws)';
    if (new RegExp('\\b' + KIN + '\\s+(?:(?:just|also|finally)\\s+)?(?:sent|gave|transferred|gifted|paid|gpayed|upied)\\s+(?:me|us)\\b').test(t) || new RegExp('\\b' + KIN + '\\s+(?:(?:just|also|finally)\\s+)?(?:sent|gave|transferred|gifted)\\b.*\\bto\\s+(?:me|us)\\b').test(t) ||
      new RegExp('\\b(?:got|get|received|recieved|receive)\\b.*\\bfrom\\s+(?:my\\s+)?' + KIN + '\\b').test(t) || new RegExp('\\b(?:pocket|gift|birthday)\\s+money\\b.*\\bfrom\\s+(?:my\\s+)?' + KIN + '\\b').test(t)) return 'income';
    if (/\b(?:fees?|tuition|payment|rent)\s+from\s+(?:my\s+|the\s+)?(?:\d+\s+)?(?:students?|clients?|tenants?|customers?|kids|batch)\b/.test(t)) return 'income';
    if (/\b(?:tenants?|kirayedar)\b/.test(t) && /\b(?:rent|kiraya)\b/.test(t) && /\b(?:paid|gave|sent|transferred|diya|diye|bheja|bheje|came|received|got)\b/.test(t)) return 'income';
    if (/\b(?:bonus|incentive|stipend|pension|arrears)\b/.test(t) && /\b(?:came|come|credited|received|got|mila|mili|aaya|aayi|hit|landed)\b/.test(t)) return 'income';
    if (/\b(maid|cook|driver|staff|helper|nanny|guard|bai|didi)\b/.test(t) && /\b(salary|salaries|pay|paid|wages?)\b/.test(t)) return 'expense'; // 1.19: "maid salary 3000" is what you pay
    if (srcRe && srcRe.test(t) && !new RegExp('\\bfor\\s+' + srcRe.source).test(t)) return 'income'; // "worked for <client>" isn't pay
    if (/\b(maid|cook|driver|staff|help|helper|nanny|guard)\b/.test(t)) return 'expense';
    if (/\b(salary|invoice (?:got )?(?:paid|cleared|settled)|got paid|credited|earned|income(?! tax)|payment from|paid me|received (payment|money|from))\b/.test(t)) return 'income';
    // 1.22: pay said on its own ("bonus 10000", "stipend 15000", "dividend 1200"), unless you're the one giving it ("gave maid bonus 2000")
    if (/\b(?:bonus|bonuses|stipend|dividends?|pension|arrears|incentive)\b/.test(t) && !/\b(?:gave|give|given|paid|pay|sent|send|transferred|to|for|diye|diya|bheje|bheja|de diye)\b/.test(t)) return 'income';
    // selling something: "sold my old phone for 8000", "sale of old bike 20000", "got 8000 for my old phone"
    if (/\b(?:sold|sale of|selling)\b/.test(t) && !/\bsold out\b/.test(t) && !/\b(?:bought|buy|paid|spent|ordered)\b/.test(t)) return 'income';
    if (/\b(?:got|received|recieved)\s+(?:rs\.?\s*|₹\s*|s?\$\s*)?\d[\d,.]*\s*k?\s*(?:rs|rupees|bucks|dollars)?\s+for\s+(?:my|our|the)\s+old\b/.test(t)) return 'income';
    // "returned the shirt 1299": money back for something you sent back (not "returned priya 1000", read above with your people)
    const rt = /^(?:(?:i|we|today|yesterday|just|finally|also|so|kal|aaj)\s+)*returned\s+(?:the|my|a|an|those|these|that|this)?\s*([a-z]+(?:\s+[a-z]+)?)/.exec(t);
    if (rt && !/\b(?:bought|buy|paid|spent|ordered|to)\b/.test(t) && detect(rt[1]).size) return 'refund';
    return 'expense';
  }

  /* ---------- buckets ---------- */
  /* ---------- vocabulary: a global core plus country packs ----------
     Each concept lists words for everyone (g) and for a country pack (in = India, sg = Singapore).
     A leading * marks a brand/shop name: those also match small typos ("zomatoe"). */
  const LEX = {
    med: {
      g: 'eye drops|ear drops|nasal drops|nose drops|cough syrup|medicine|medicines|meds|medication|medical|doctor|doctors|dr|hospital|pharmacy|chemist|drugstore|prescription|test|tests|test report|test reports|lab|labs|lab test|blood test|blood work|bloodwork|diagnostic|diagnostics|diagnostic centre|diagnostic center|pathology|pathlab|scan|scans|mri|ct scan|x ray|xray|x-ray|ultrasound|sonography|ecg|ekg|echo test|checkup|check up|check-up|health checkup|clinic|physio|physiotherapy|surgery|operation|consultation|consult|tablet|tablets|pills|capsules|syrup|injection|vaccine|vaccination|shot|ambulance|icu|admission|biopsy|dialysis|chemo|specialist|cardiologist|dermatologist|gynae|gynaecologist|gynecologist|orthopedic|orthopaedic|neurologist|ent specialist|pediatrician|paediatrician|nurse|nursing|inhaler|insulin|bandage|first aid|antibiotics|painkiller|painkillers|thermometer|bp machine|glucometer|hearing aid|dentist|dental|root canal|eye test|eye checkup|eye check up|optician|*apollo|*fortis|*practo',
      in: 'dawai|dawaai|dawa|dava|davai|*1mg|tata 1mg|*pharmeasy|*netmeds|*medplus|*lal pathlabs|lal path|dr lal|*thyrocare|*metropolis|srl diagnostics|*redcliffe|*healthians|*manipal|*medanta|aiims|max hospital|*narayana|ayurvedic|homeopathy|homeopathic|vaid|apollo pharmacy|wellness forever|truemeds|*orange health|*tata health|jan aushadhi|mri centre',
      sg: 'polyclinic|gp|*guardian|*unity pharmacy|*raffles medical|*parkway|mount elizabeth|*gleneagles|tan tock seng|sgh|nuh|ttsh|ktph|doctor anywhere|healthhub|*fullerton health|*minmed|*mylife clinic|*jaga-me', jp: '*matsumoto kiyoshi|*matsukiyo|*sundrug|*welcia|*tsuruha|*cocokara', th: '*fascino|*bumrungrad|*bangkok hospital|*samitivej|boots pharmacy', my: '*caring pharmacy|*big pharmacy|*alpro|*aa pharmacy|*guardian', lk: '*healthguard|*osu sala|*union chemists|*asiri|*nawaloka', ae: '*life pharmacy|*boots uae|*supercare pharmacy', gb: 'boots pharmacy|boots chemist|*superdrug|*lloyds pharmacy|nhs|prescription charge|*well pharmacy', us: '*cvs|*walgreens|*rite aid|urgent care|copay|co-pay|*one medical|*cvs pharmacy|*minuteclinic', au: '*chemist warehouse|*priceline pharmacy|*terrywhite|*terry white|*amcal|medicare gap|*blooms the chemist', fr: 'pharmacie|*citypharma', it: 'farmacia', ch: 'apotheke|*amavita|*sun store|*toppharm'
    },
    insurance: { g: 'insurance|health insurance|life insurance|term insurance|term plan|insurance premium|mediclaim|health cover|policy premium|*star health|*hdfc ergo|*niva bupa|*care health|*aia|*prudential|*great eastern', in: 'lic|*acko|*digit insurance|*icici lombard|*bajaj allianz|*max life|*policybazaar', sg: 'medishield|integrated shield|*income insurance|*singlife|*aviva|*ntuc income' },
    gift: { g: 'gift|gifts|present|presents|birthday gift|anniversary gift|wedding gift|gift card|gift voucher|bouquet|flowers|hamper|*ferns n petals|*fnp|*igp', in: 'shagun|tohfa|uphaar', sg: 'ang bao|angpao|hongbao|red packet' },
    trip: { g: 'trip|trips|vacation|holiday|holidays|travel|travelling|traveling|tour|tours|tourist|sightseeing|excursion|day trip|getaway|honeymoon|souvenir|souvenirs|outstation|road trip|weekend trip|backpacking|*makemytrip|*goibibo|*cleartrip|*yatra|*expedia|*klook|*viator|*get your guide|*getyourguide|*easemytrip|*ixigo', in: 'yatra|ghoomna|pilgrimage|teerth', sg: '' },
    cab: {
      g: 'cab|cabs|taxi|taxis|*uber|*lyft|ride|rides|auto|tuk tuk|tuktuk|chauffeur|driver|metro|subway ride|bus|bus fare|bus ticket|tram|ferry|transit|metro card|bus pass|petrol|diesel|fuel|parking|toll|tolls|car wash|car service|ev charging|airport transfer|pickup|drop|bike taxi|scooter rental',
      in: '*ola|*rapido|auto rickshaw|rickshaw|e rickshaw|*blusmart|namma yatri|*meru|*indrive|fastag|metro recharge|metro card recharge|indian oil|bharat petroleum|hp petrol|local train pass',
      sg: '*grab|*gojek|*tada|*ryde|*cdg|*comfortdelgro|*zig|private hire|mrt|lrt|ez link|ezlink|ez-link|simplygo|erp|*esso|*caltex|*spc|*sinopec', jp: 'suica|pasmo|icoca|ic card|*tokyo metro|toei subway|*keisei|narita express|*limousine bus|*go taxi|*nihon kotsu', th: 'tuk tuk|tuktuk|songthaew|bts skytrain|skytrain|rabbit card|airport rail link|longtail boat|long tail boat|*bolt|*grab', my: '*grab|lrt|mrt|monorail|touch n go|*tng|*rapidkl|*rapid kl|*mycar|*airasia ride', id: '*gojek|go ride|go car|*grab|*bluebird|*blue bird|ojek|scooter rental|fastboat|fast boat', vn: '*grab|*xanh sm|*mai linh|*vinasun|xe om|cyclo|*be app', lk: '*pickme|tuk tuk|tuktuk|three wheeler|*kangaroo cabs', np: '*pathao|*tootle|micro bus|sajha yatayat', mv: 'speedboat|speedboat transfer|seaplane|seaplane transfer|sea plane transfer|resort transfer', ae: '*careem|hala taxi|nol card|dubai metro|*salik|abra ride|dubai tram', gb: 'oyster card|the tube|tube fare|tube ride|underground|*tfl|*addison lee|black cab|*citymapper|*santander cycles', us: '*lyft|*mta|*metrocard|*omny|*clipper card|*septa|*waymo|yellow cab|*citi bike|path train|*wmata', au: 'opal card|*myki|go card|*13cabs|*shebah|*transperth|*translink', fr: '*ratp|navigo|metro ticket|*heetch|*velib|*rer|*orlyval|*roissybus|*free now', it: '*atac|*atm milano|vaporetto|water taxi|*itabus|*freenow|*actv', ch: '*zvv|*tpg|*postbus|*postauto|half fare card|swiss pass|*publibike'
    },
    train: { g: 'train|trains|rail|railway|railways|railpass|rail pass|eurail|sleeper train|bullet train', in: '*irctc|tatkal|vande bharat|rajdhani|shatabdi|sleeper class|3ac|2ac|chair car', sg: 'ktm|shuttle tebrau', jp: 'shinkansen|jr pass|japan rail pass|jr line|jr east|jr west|nozomi|hikari|kodama|*romancecar|*skyliner|*kintetsu|*hankyu|*odakyu', th: '*state railway of thailand|sleeper to chiang mai', my: 'ets train|*klia ekspres|klia express|*komuter|ktm|*erl', vn: 'reunification express|*lotus train|*vietnam railways', lk: 'kandy train|ella train|*sri lanka railways|observation car|observation saloon', gb: '*national rail|*trainline|*lner|*avanti west coast|*gwr|*eurostar|*heathrow express|*gatwick express|railcard|elizabeth line|*scotrail|*thameslink|*southern rail', us: '*amtrak|*nj transit|*lirr|*metro north|*acela|*caltrain', au: '*v line|*vline|*nsw trainlink|*queensland rail|*the ghan|*indian pacific|*skybus', fr: '*sncf|*tgv|*ouigo|*eurostar|*thalys|*tgv lyria|ter train|*sncf connect', it: '*trenitalia|*italo|*frecciarossa|*frecciargento|*leonardo express|*malpensa express|*circumvesuviana|*trenord', ch: '*sbb|swiss travel pass|*glacier express|*bernina express|*goldenpass|*golden pass|*gornergrat|*jungfraubahn|pilatus railway|*rigi|saver day pass|cogwheel|*cff|*sbb mobile' },
    flight: { g: 'flight|flights|airfare|air fare|air ticket|air tickets|plane|plane ticket|airline|airlines|baggage|excess baggage|check in bag|lounge|airport lounge|*emirates|*qatar airways|*lufthansa|*british airways|*thai airways|*cathay', in: '*indigo|air india|*vistara|*spicejet|*akasa|air india express', sg: 'singapore airlines|*scoot|*jetstar|*airasia|air asia', jp: 'all nippon airways|*ana flight|*japan airlines|*peach aviation|*zipair|*skymark', th: '*bangkok airways|*nok air|*thai lion|*thai vietjet|*thai airasia|*thai smile', my: '*malaysia airlines|*batik air|*firefly|*airasia', id: '*garuda indonesia|*garuda airlines|*lion air|*citilink|*batik air|*super air jet|*wings air', vn: '*vietnam airlines|*vietjet|*bamboo airways|*vietravel airlines', lk: '*srilankan airlines|*srilankan|*cinnamon air|*fitsair', np: '*buddha air|*yeti airlines|*shree airlines|*nepal airlines|mountain flight|everest flight|*tara air|*summit air', mv: '*maldivian airlines|*manta air|*trans maldivian|*flyme', ae: '*flydubai|fly dubai|*etihad|*air arabia', gb: '*easyjet|*virgin atlantic|*jet2|*loganair', us: '*united airlines|*delta airlines|*delta air lines|*american airlines|*southwest airlines|*jetblue|*alaska airlines|*spirit airlines|*frontier airlines|*hawaiian airlines', au: '*qantas|*virgin australia|*rex airlines|*jetstar', fr: '*air france|*transavia|*easyjet', it: '*ita airways|*alitalia|*volotea|*wizz air|*ryanair', ch: '*swiss air|*swiss international|*edelweiss air|*easyjet' },
    stay: { g: 'hotel|hotels|motel|airbnb|hostel|hostels|resort|resorts|accommodation|homestay|home stay|guesthouse|guest house|lodge|villa|room booking|hotel booking|hotel stay|check in|check-in|*booking.com|*agoda|*marriott|*hilton|*hyatt|*taj|*ibis|*novotel|*holiday inn', in: '*oyo|*treebo|*fabhotels|*zostel|dharamshala', sg: 'capsule hotel', jp: 'ryokan|minshuku|*toyoko inn|*apa hotel|*dormy inn|love hotel', id: '*reddoorz|*traveloka', np: 'teahouse|tea house|*yak and yeti|*dwarika\'s', mv: 'water villa|overwater villa|over water villa|beach villa|liveaboard|*soneva|*conrad maldives|*sun siyam|*kurumba|*cinnamon dhonveli', gb: '*premier inn|*travelodge|*hub by premier inn|*yotel', us: '*motel 6|*holiday inn express|*hampton inn|*best western|*la quinta|*super 8|*days inn|*red roof inn' },
    visa: { g: 'visa|visas|passport|evisa|e visa|e-visa|immigration|vfs|embassy|travel insurance|forex card|sim card abroad|international sim|airport tax', in: '', sg: '', np: 'tims card|acap|acap permit|annapurna permit|trekking permit|everest permit|sagarmatha permit' },
    wifi: { g: 'wifi|wi-fi|wi fi|broadband|fiber|fibre|router rent|home internet|internet bill', in: 'act fibernet|*act fiber|jiofiber|jio fiber|airtel xstream|*hathway|*excitel|*tikona', sg: '*myrepublic|*viewqwest|*whizcomms|singtel fibre' },
    mobile: { g: 'recharge|recharged|recharging|top up|top-up|topup|mobile data|phone bill|mobile bill|data pack|data plan|postpaid|prepaid|sim|esim|roaming|talktime', in: 'jio|airtel|vi|vodafone|idea|bsnl', sg: '*singtel|*starhub|*m1|*simba|*giga|*circles.life|*circles life|*gomo' },
    internet: { g: 'internet', in: '', sg: '' },
    electricity: { g: 'electricity|electric bill|power bill|light bill|electricity bill|utilities|utility bill', in: 'bijli|*bescom|*msedcl|tata power|*adani electricity|*bses|*tneb|*cesc|*torrent power|*uppcl', sg: 'sp services|sp group|*geneco|*senoko|*keppel electric' },
    grocery: {
      g: 'soap bar|soap bars|bar soap|grocery|groceries|grocer|supermarket|toilet roll|toilet rolls|tissue roll|tissue rolls|kitchen roll|kitchen rolls|paper towel|paper towels|curry cut|curry cuts|vegetables|veggies|vegetable|fruits|fruit|milk|eggs|bread|rice|flour|cooking oil|curd|apples|bananas|oranges|grapes|tomatoes|onions|potatoes|carrots|cucumbers|lemons|lentils|pulses|oats|yogurt|yoghurt|provisions|household supplies|detergent|toilet paper|tissues|cereal|butter|cheese|paneer|chicken breast|meat|fish market|*costco|*walmart|*tesco|*aldi|*lidl|*whole foods|*trader joe|*amazon fresh',
      in: '*blinkit|*zepto|*instamart|swiggy instamart|*bigbasket|big basket|*dmart|d mart|d-mart|*jiomart|reliance fresh|reliance smart|more supermarket|*spencers|nature\'s basket|natures basket|kirana|sabzi|sabji|doodh|anda|atta|dal|ration|kela|kele|chawal|cheeni|namak|makhan|pyaz|pyaaz|tamatar|ghee|bb daily|*country delight|*milkbasket|flipkart minutes|*star bazaar|*ratnadeep',
      sg: '*fairprice|ntuc fairprice|ntuc|cold storage|*giant|*sheng siong|*redmart|don don donki|*donki|*mustafa|prime supermarket|wet market|*finest|*little farms', jp: '*lawson|*family mart|*familymart|konbini|combini|*ministop|depachika|*aeon|*seijo ishii|*7 eleven|*seven eleven', th: '*big c|*tops market|*lotus\'s|*villa market|*gourmet market|*makro|*foodland|*family mart|*7 eleven|*seven eleven', my: '*mydin|*99 speedmart|*jaya grocer|*village grocer|*lotus\'s|*aeon|*kk mart|*family mart|*7 eleven|*econsave', id: '*indomaret|*alfamart|*pepito|*bintang supermarket|*coco mart|*circle k|*hardys|*popular deli', vn: '*winmart|*vinmart|*circle k|*family mart|*co op mart|*coopmart|*bach hoa xanh|*lotte mart|*big c|*gs25', lk: '*keells|*cargills|*cargills food city|*arpico|*glomark|*laugfs super', np: '*bhat bhateni|*bhatbhateni|*big mart|*salesberry', ae: '*carrefour|*spinneys|*waitrose|*union coop|*choithrams|*geant|*viva supermarket', gb: '*tesco|*sainsbury\'s|*sainsburys|*asda|*morrisons|m&s food|*marks and spencer|*m and s|*aldi|*lidl|*ocado|*co op food', us: '*walmart|*costco|*whole foods|*trader joe\'s|*trader joes|*safeway|*kroger|*publix|*duane reade|*wegmans|bodega|*target store|*food lion|*stop and shop|*shoprite|*aldi', au: '*woolworths|*woolies|*coles|*aldi|*iga|*harris farm|*foodworks', fr: '*carrefour|*monoprix|*franprix|*auchan|*leclerc|*e leclerc|*intermarche|*lidl|*picard|*naturalia|*casino supermarche', it: '*esselunga|*conad|*coop italia|*eataly|*despar|*eurospin|*pam panorama', ch: '*coop|*migros|*denner|*aldi suisse|*volg|*coop pronto|*coop city|*migrolino|*manor food'
    },
    food: {
      g: 'cold drink|cold drinks|soft drink|soft drinks|chocolate bar|chocolate bars|protein bar|protein bars|granola bar|food|lunch|dinner|breakfast|brunch|supper|snack|snacks|coffee|tea|latte|cappuccino|espresso|cold brew|juice|smoothie|cafe|café|coffee shop|restaurant|restaurants|eatery|diner|bistro|bakery|cake|pastry|pastries|dessert|desserts|ice cream|icecream|gelato|pizza|burger|burgers|sandwich|wrap|pasta|noodles|ramen|sushi|fries|steak|salad|soup|takeaway|take away|takeout|buffet|eat|ate|eating|eating out|meal|meals|street food|boba|bubble tea|milk tea|donut|doughnut|bagel|croissant|waffle|waffles|pancakes|shawarma|kebab|kebabs|tacos|burrito|dim sum|dumplings|omelette|omelettes|omelet|omelets|curry|curries|pie|pies|tart|tarts|egg tart|milkshake|milkshakes|milk shake|sundae|brownie|brownies|muffin|muffins|cheesecake|crepe|crepes|risotto|lasagna|quesadilla|congee|fried rice|egg fried rice|chicken fried rice|veg fried rice|chicken rice|mixed rice|rice bowl|bbq|barbecue|hotpot|hot pot|food court|canteen|cafeteria|tiffin|chai|*starbucks|*mcdonalds|*mcdonald\'s|*kfc|*subway|*dominos|*domino\'s|*pizza hut|*burger king|*costa|*dunkin|*tim hortons|*chipotle|*krispy kreme|*baskin robbins|*taco bell|*nandos|*nando\'s|*paul|*pret',
      in: 'samosa|vada pav|pav bhaji|dosa|idli|tikka|bhurji|pulao|pulav|manchurian|chowmein|chow mein|frankie|pakora|pakoras|pakoda|pakodas|bhajji|bhajiya|naan|kulcha|halwa|kheer|cutlet|cutlets|tikki|butter chicken|dal makhani|curd rice|lemon rice|jeera rice|ghee rice|coconut rice|tomato rice|tamarind rice|sambar rice|rasam rice|dal rice|dal chawal|rajma chawal|rajma rice|kadhi chawal|kadhi rice|chole chawal|chole rice|thali|paratha|parantha|chaat|pani puri|golgappa|momos|momo|maggi|biryani|kulfi|jalebi|lassi|dhaba|chole bhature|kathi roll|rolls|khana|nashta|mithai|sweets|*chaayos|chai point|*haldiram|*haldirams|barbeque nation|*third wave|*blue tokai|cafe coffee day|ccd|*faasos|*behrouz|wow momo|*burger singh|*bikanervala|*social|*theobroma|*naturals ice cream|*keventers',
      sg: 'kopi|teh|kaya toast|hawker|hawker centre|hawker center|kopitiam|chicken rice|laksa|nasi lemak|char kway teow|bak kut teh|prata|roti prata|satay|economy rice|cai fan|mala|yong tau foo|hokkien mee|fish soup|carrot cake|zi char|*toast box|*ya kun|*old chang kee|*bengawan solo|*jollibee|*mr bean|*koi|*liho|*gong cha|*chagee|*din tai fung|*jumbo seafood|*paradise dynasty|*crystal jade', jp: 'ramen|sushi|sashimi|udon|soba|tempura|tonkatsu|yakitori|izakaya|okonomiyaki|takoyaki|gyudon|onigiri|bento|kaiseki|wagyu|matcha|mochi|*ichiran|*ippudo|*sukiya|*yoshinoya|*matsuya|*coco ichibanya|*mos burger|*kura sushi|*sushiro|tsukiji|*afuri|*komeda|*doutor|*tully\'s', th: 'pad thai|tom yum|som tam|green curry|massaman|khao soi|mango sticky rice|pad kra pao|boat noodles|moo ping|khao man gai|thai tea|*after you|*cha tra mue|*jay fai|*thipsamai|*mk restaurant', my: 'nasi lemak|roti canai|teh tarik|char kway teow|nasi kandar|mamak|rendang|laksa|cendol|*secret recipe|*oldtown|*old town white coffee|*marrybrown|*pelita|*village park|*madam kwan\'s', id: 'nasi goreng|mie goreng|babi guling|sate|bakso|gado gado|warung|nasi campur|*naughty nuri\'s|*ku de ta|*potato head|kopi luwak|luwak coffee|*revolver espresso|*crate cafe|*clear cafe|*sisterfields', vn: 'pho|banh mi|bun cha|bun bo hue|com tam|goi cuon|egg coffee|ca phe|ca phe sua da|*cong caphe|*highlands coffee|*phuc long|*trung nguyen|*pho 24|*banh mi 25|*pho thin|*bun cha huong lien', lk: 'kottu|hoppers|string hoppers|lamprais|rice and curry|*ministry of crab|*barefoot cafe|ceylon tea|king coconut|*upali\'s|*paradise road', np: 'momo|momos|dal bhat|thukpa|sel roti|newari|chatamari|yomari|*roadhouse cafe|*or2k|juju dhau', mv: 'all inclusive|half board|full board|mas huni|garudhiya|hedhika|sunset dinner', ae: 'shawarma|karak|karak chai|luqaimat|*al mallah|*operation falafel|*ravi restaurant|*al baik|*al ustad|*salt burger|*arabian tea house|*zaatar w zeit', gb: '*pret|*pret a manger|*greggs|*nando\'s|*wagamama|*itsu|*dishoom|fish and chips|full english|sunday roast|*caffe nero|meal deal|*honest burgers|*pizza express|*five guys|cream tea|scones|*franco manca|*gail\'s|*leon restaurant', us: '*chipotle|*shake shack|*in n out|*in-n-out|*taco bell|*chick fil a|*chick-fil-a|*wendy\'s|*panera|*dunkin|*sweetgreen|*popeyes|*cheesecake factory|*ihop|*denny\'s|*halal guys|*joe\'s pizza|*olive garden|*jack in the box|*whataburger|*raising cane\'s|*five guys|*panda express|*blue bottle|*peet\'s', au: '*hungry jack\'s|*hungry jacks|*guzman y gomez|*gyg|*grill\'d|*oporto|*red rooster|*boost juice|*zambrero|flat white|meat pie|*four n twenty|*bakers delight|tim tam|vegemite|*mad mex|*nando\'s', fr: 'croissant|croissants|baguette|creperie|boulangerie|patisserie|brasserie|*laduree|escargot|steak frites|croque monsieur|pain au chocolat|*pierre herme|*big fernand|*maison kayser|*cafe de flore|*les deux magots|macarons', it: 'gelato|gelateria|trattoria|osteria|cannoli|pizza al taglio|arancini|coperto|aperitivo|*antico vinaio|*all\'antico vinaio|*roscioli|*grom|*pompi|*sorbillo|suppli|maritozzo|cacio e pepe', ch: 'fondue|raclette|rosti|*sprungli|*lindt cafe|*laderach|*cailler|*zeughauskeller|*tibits|*hiltl'
    },
    foodApp: { g: '*uber eats|*deliveroo|*doordash|*grubhub|*foodpanda|food delivery|*dominos|*domino\'s|*mcdonalds|*kfc', in: '*swiggy|*zomato|*eatsure|*magicpin|swiggy dineout|zomato order', sg: '*grabfood|grab food|*wolt', th: '*lineman|line man|*grabfood', my: '*grabfood|*foodpanda|*shopeefood', id: '*gofood|go food|*grabfood|*shopeefood', vn: '*grabfood|*shopeefood|*baemin|*be food', ae: '*talabat|*noon food|*careem food', gb: '*just eat', us: '*instacart|*postmates', au: '*menulog' },
    drinks: { g: 'drinks|beer|beers|wine|cocktail|cocktails|whisky|whiskey|vodka|rum|gin|bar|pub|brewery|nightclub|club|bar tab', in: 'daru|theka', sg: 'tiger beer', jp: 'sake|*asahi|*kirin|*suntory|chuhai|highball|nomihodai', th: '*singha|*chang beer|*leo beer|bucket drinks|*sangsom|*sang som|*hong thong', id: '*bintang|arak|*arak bali', vn: 'bia hoi|*saigon beer|*bia saigon|*hanoi beer|*bia ha noi|*333 beer|*huda beer', lk: '*lion lager|arrack', np: '*gorkha beer|*everest beer|*nepal ice|raksi|tongba', ae: '*mmi|*african eastern|ladies night', gb: '*wetherspoons|*greene king|*brewdog', au: '*bws|*dan murphy\'s|*dan murphys|*liquorland|*bottle o|schooner|*first choice liquor', fr: 'aperitif|pastis|*kronenbourg|vin chaud|*nicolas cave', it: '*aperol|aperol spritz|spritz|limoncello|chianti|*peroni|*moretti', ch: 'gluhwein|*feldschlosschen|*rivella' },
    maint: {
      g: 'salon|haircut|hair cut|hair|hairdresser|barber|parlour|parlor|spa|massage|manicure|pedicure|nails|nail art|facial|waxing|threading|eyebrows|skincare|skin care|makeup|make up|cosmetics|lipstick|serum|moisturizer|moisturiser|sunscreen|shampoo|conditioner|perfume|fragrance|deodorant|face wash|body lotion|body wash|hair colour|hair color|hair spa|beard trim|grooming|toiletries|razor|*sephora|*the body shop|*lush|*mac cosmetics|*bath and body works',
      in: '*nykaa|*purplle|*mamaearth|*lakme|*jawed habib|*tira|*minimalist|*myglamm|sugar cosmetics|*forest essentials|*kama ayurveda|urban company salon|*looks salon|*naturals salon|*enrich salon',
      sg: '*watsons|*sasa|*innisfree|*benjamin barker', th: 'thai massage|foot massage|*health land|*let\'s relax|*divana', id: 'balinese massage|*bali botanica|*spring spa|*cantika'
    },
    shopping: {
      g: 'shopping|clothes|clothing|shoes|sneakers|dress|dresses|jeans|top|tops|shirt|t shirt|tshirt|jacket|hoodie|bag|handbag|wallet|watch|jewellery|jewelry|earrings|sunglasses|accessories|bought|purchase|purchased|online order|mall|*amazon|*zara|*h&m|*uniqlo|*nike|*adidas|*puma|*mango|*shein|*apple store|*decathlon',
      in: '*flipkart|*myntra|*ajio|*meesho|*snapdeal|*tata cliq|*lifestyle|*westside|*pantaloons|*max fashion|kurta|kurti|saree|sari|lehenga|dupatta|salwar|*fabindia|*biba|*w for woman|*bewakoof|*souled store|*croma|*reliance digital|*firstcry',
      sg: '*shopee|*lazada|*qoo10|*taobao|*takashimaya|*ion orchard|*vivocity|*challenger|*daiso|*miniso|*cotton on|*charles & keith|*charles and keith|*love bonito|*pedro', jp: '*uniqlo|*muji|*don quijote|*tokyu hands|*bic camera|*yodobashi|gachapon|*pokemon center|*nakamise|*gu store|*parco|*isetan|*mitsukoshi|*daimaru', th: '*central world|*centralworld|*siam paragon|*iconsiam|*mbk|*terminal 21|*chatuchak|*platinum mall|*central embassy|*emquartier|*asiatique|*jodd fairs', my: '*pavilion kl|*suria klcc|*mid valley|*sunway pyramid|*petaling street|*central market kl|*mr diy|*shopee|*lazada|*bukit bintang|*johor premium outlets', id: '*beachwalk|*seminyak village|*krisna|*krishna oleh oleh|ubud market|*sukawati|*seminyak square|*bali collection', vn: '*ben thanh|ben thanh market|*vincom|*saigon centre|*dong khoi|hoi an tailor|night market hanoi', lk: '*odel|*cotton collection|*laksala|*one galle face|*barefoot gallery|*mlesna', np: '*thamel|*durbar marg|*labim mall|*civil mall', ae: '*dubai mall|*mall of the emirates|*ibn battuta|*dragon mart|gold souk|spice souk|*souk madinat|*namshi|noon.com|*sharaf dg|*virgin megastore|*dubai duty free|global village|*city centre deira|*dubai festival city|*yas mall', gb: '*primark|*selfridges|*harrods|*john lewis|*argos|*tk maxx|*sports direct|oxford street|*westfield|covent garden|camden market|*hamleys|*liberty london|*fortnum|*fortnum and mason|*bicester village', us: '*macy\'s|*macys|*nordstrom|*bloomingdale\'s|*best buy|*tj maxx|*marshalls|*ulta|*old navy|*woodbury|premium outlets|times square|*nordstrom rack|*saks|*b&h photo', au: '*kmart|*big w|*myer|*david jones|*jb hi fi|*jb hi-fi|*bunnings|*officeworks|*the iconic|*westfield|*queen victoria market|*rebel sport', fr: '*galeries lafayette|*printemps|*le bon marche|*fnac|*la vallee village|champs elysees|*la samaritaine|*bhv|*shakespeare and company', it: '*rinascente|*la rinascente|*the mall firenze|*serravalle|via condotti|murano glass|galleria vittorio emanuele|ponte vecchio|san lorenzo market|*fidenza village', ch: '*bahnhofstrasse|*jelmoli|*bucherer|*kirchhofer|*manor store|*mammut|*foxtown'
    },
    subs: {
      g: 'subscription|subscriptions|membership|renewal|*netflix|*spotify|prime video|amazon prime|prime membership|youtube premium|youtube music|apple music|apple tv|apple one|*icloud|google one|disney plus|disney+|*hbo|*hulu|*audible|kindle unlimited|*duolingo|linkedin premium|*patreon|*substack|*crunchyroll|*paramount',
      in: '*hotstar|*jiocinema|*jiohotstar|*sonyliv|*zee5|*gaana|*jiosaavn|*aha|*mx player|times prime|swiggy one|zomato gold',
      sg: '*mewatch|*viu|*iqiyi|grab unlimited'
    },
    ent: {
      g: 'movie|movies|film|cinema|concert|concerts|gig|show|shows|game|games|gaming|video game|party|outing|event|events|bowling|arcade|museum|theatre|theater|standup|stand-up|comedy show|musical|play|zoo|aquarium|amusement park|theme park|escape room|karaoke|festival|tickets for|match tickets|stadium|*steam|*playstation|*xbox|*nintendo|*imax|*ticketmaster',
      in: '*pvr|*inox|*cinepolis|*bookmyshow|*district|*paytm insider|*insider|*imagicaa|*wonderla|*smaaash|*timezone',
      sg: '*sistic|*golden village|*gv|*cathay cineplex|*shaw theatres|universal studios|*sentosa|gardens by the bay|*night safari|*river wonders|*bird paradise|*adventure cove|*skypark', jp: '*teamlab|tokyo disney|disneysea|disney sea|universal studios japan|*usj|skytree|tokyo tower|*shibuya sky|onsen|sento|pachinko|kabuki|*ghibli museum|fushimi inari|kinkakuji|arashiyama|nara park|*sanrio puroland|mt fuji|mount fuji', th: 'muay thai|*safari world|tiger kingdom|elephant sanctuary|island hopping|phi phi tour|full moon party|*calypso cabaret|grand palace|wat arun|wat pho|*dream world bangkok|*tiffany\'s show', my: 'petronas towers|klcc|batu caves|*genting skyworlds|*skyworlds|*legoland malaysia|*sunway lagoon|*aquaria klcc|langkawi cable car|*kl tower|*resorts world genting', id: 'beach club|*finns|*atlas beach club|*waterbom|*bali swing|tanah lot|*tegallalang|monkey forest|mount batur|nusa penida tour|kecak|*garuda wisnu kencana|*gwk|*bali zoo|*bali safari', vn: '*vinwonders|*vinpearl|ha long cruise|halong bay cruise|*sun world|ba na hills|golden bridge|cu chi tunnels|water puppet|mekong tour|*hoi an memories|sapa trek|*fansipan', lk: 'yala safari|jeep safari|sigiriya rock|*dambulla|temple of the tooth|galle fort|whale watching|*pinnawala|*minneriya|*udawalawe|nine arches|little adam\'s peak|adam\'s peak', np: 'everest base camp|ebc trek|paragliding pokhara|phewa lake|chandragiri cable car|*chandragiri|pashupatinath|swayambhunath|boudhanath|bhaktapur durbar|durbar square|world peace pagoda|sarangkot', mv: 'snorkelling|snorkeling|scuba|scuba diving|dive trip|sandbank|sunset cruise|dolphin cruise|manta snorkel|whale shark|bioluminescent beach', ae: '*burj khalifa|desert safari|dune bashing|*img worlds|*ferrari world|*yas waterworld|*warner bros world|*aquaventure|*atlantis|*dubai frame|museum of the future|*ski dubai|dhow cruise|*miracle garden|*dubai parks|*expo city|sheikh zayed grand mosque|*louvre abu dhabi|*dubai aquarium', gb: '*west end|*london eye|*madame tussauds|tower of london|harry potter studio|warner bros studio tour|kew gardens|*the shard|*stonehenge|premier league|*wembley|*o2 arena|*national trust|*english heritage|*legoland windsor|*thorpe park|edinburgh castle|windsor castle|buckingham palace', us: '*broadway|statue of liberty|*empire state|*top of the rock|*one world observatory|*disneyland|*disney world|*walt disney world|universal studios hollywood|*universal orlando|*six flags|grand canyon|yosemite|national park pass|*nba|*nfl|*mlb|*stubhub|*moma|*smithsonian|golden gate|hollywood sign|*seaworld|*edge nyc|*summit one vanderbilt', au: '*sydney opera house|*opera house|*bondi|great barrier reef|reef tour|*taronga zoo|*australia zoo|*sea world gold coast|*dreamworld|*movie world|*sydney tower|bridge climb|*phillip island|great ocean road|*afl|*nrl|*mcg|*sea life sydney|luna park|*skyrail', fr: '*eiffel tower|tour eiffel|*louvre|*musee d\'orsay|*orsay|*versailles|*disneyland paris|*moulin rouge|seine cruise|*bateaux mouches|*sainte chapelle|arc de triomphe|*sacre coeur|*mont saint michel|paris museum pass|*catacombs|*centre pompidou|*parc asterix|*fondation louis vuitton', it: '*colosseum|*colosseo|*vatican|vatican museums|sistine chapel|*uffizi|*accademia|gondola ride|leaning tower|*duomo|*pompeii|trevi fountain|*borghese|last supper|capri boat|blue grotto|amalfi boat|cinque terre card|st peter\'s|doge\'s palace|*burano', ch: '*jungfraujoch|top of europe|*titlis|*mount titlis|*schilthorn|*harder kulm|first cliff walk|paragliding interlaken|*rhine falls|*matterhorn|ski pass|ski rental|lindt home of chocolate|*chillon|*aletsch|grindelwald first|*mount pilatus|lake lucerne cruise|*glacier 3000'
    },
    health: { g: 'gym|gym membership|fitness|workout|yoga|pilates|zumba|crossfit|personal trainer|trainer|protein|protein powder|whey|creatine|supplement|supplements|vitamins|multivitamin|sports|badminton|tennis|swimming|swimming pool|squash|football turf|turf|marathon|race entry|therapy|therapist|counselling|counseling|dentist|dental|eye|eyes|eye test|optician|spectacles|glasses|lenses|contact lenses|*anytime fitness|*fitness first', in: '*cult|*cultfit|cult fit|*curefit|*healthifyme|*gold\'s gym', sg: '*activesg|*virgin active|*ritual gym|*f45|*the gym pod' },
    bizSoftware: { g: 'software|*figma|*canva|*notion|*ahrefs|*semrush|*chatgpt|chatgpt plus|*claude|claude pro|*openai|*anthropic|*midjourney|domain|domains|hosting|web hosting|*wordpress|*grammarly|*adobe|*photoshop|*zoom|*slack|tool|tools|saas|api|*github|*vercel|*webflow|*framer|*airtable|*zapier|*make.com|*hubspot|*mailchimp|*google workspace|gsuite|*microsoft 365|*office 365|*dropbox|*loom|*calendly|*jasper|*surfer|*clearscope|*frase|*screaming frog|*godaddy|*namecheap|*hostinger|*bluehost|*cloudflare|*squarespace|*wix|*shopify|*linkedin sales navigator|*upwork|*fiverr', in: '*zoho|*razorpay|*freshbooks|*tally', sg: '' },
    bizEquip: { g: 'printer|ink|toner|scanner|router|laptop|monitor|keyboard|mouse|trackpad|headset|webcam|mic|microphone|equipment|desk|office chair|chair|charger|cable|cables|adapter|hub|ssd|hard disk|hard drive|pendrive|pen drive|*ipad|*macbook|tripod|ring light|camera|stationery|notebook|notebooks', in: '', sg: '' },
    homeShop: { g: 'curtain|curtains|furniture|sofa|couch|mattress|bedsheet|bedsheets|bed sheet|pillow|pillows|cushion|cushions|utensils|cookware|crockery|cutlery|decor|home decor|appliance|appliances|mixer|blender|fridge|refrigerator|washing machine|microwave|oven|air fryer|vacuum|vacuum cleaner|bulb|bulbs|lamp|fan|heater|geyser|ac|air conditioner|air purifier|water purifier|plants|planters|rug|carpet|towels|storage boxes|*ikea|*pepperfry|*urban ladder|*home centre|*home center|*wakefit|*sleepwell', in: '*duroflex|*nilkamal|*havells|*prestige', sg: 'courts store|*harvey norman|*best denki|*gain city' },
    homeMisc: { g: 'gas cylinder|cylinder|lpg|cooking gas|maid|cook|cook salary|maid salary|nanny|plumber|electrician|carpenter|rent|house rent|society maintenance|maintenance charges|water bill|repair|repairs|pest control|cleaning|deep cleaning|laundry|dry cleaning|ironing|house help|housekeeping|security deposit|brokerage|movers|packers|shifting|*urban company|*urbanclap', in: 'dhobi|kaamwali|bai|bhaiya ji|*indane|bharat gas|hp gas|kiraya|*nobroker|*housejoy', sg: 'town council|s&cc|conservancy|aircon servicing|aircon service|helper|*helpling' },
    cowork: { g: 'cowork|co-work|coworking|co-working|*wework|office space|hot desk|day pass|*regus|*awfis|*91springboard|*the hive|*justco|*spaces', in: '*innov8|*smartworks|*cowrks', sg: '*the great room|*the working capitol' },
    education: { g: 'course|courses|class|classes|tuition|tutor|coaching|workshop|exam fee|exam fees|exam|certification|textbook|books|book|ebook|kindle|udemy|coursera|masterclass|skillshare|school fees|college fees|university|semester fees', in: '*unacademy|*byjus|*physics wallah|*upgrad', sg: 'skillsfuture' },
    charity: { g: 'donation|donate|donated|charity|temple|church|mosque|gurudwara|offering|ngo|fundraiser', in: 'daan|chadhava|mandir|prasad', sg: 'hongbao for temple' },
    allowance: { g: 'allowance|pocket money|monthly money|sent|transfer|transferred|gave|give|given|money|cash|support|expenses', in: 'kharcha|kharchi|paise|paisa|rupaye|diye|diya|de diye|bheje|bheja', sg: '' },
    work: { g: 'work|business|client|clients|office|professional|freelance', in: '', sg: '' },
    home: { g: 'home|house|household|flat|apartment|for the house', in: 'ghar', sg: 'hdb|condo' }
  };
  // Words that make "money to mom" read as support, not a purchase for her
  const PERSON = {
    mom: /\b(mom|mum|mother|maa|mummy|mumma|mommy|ma|mom's|mum's|mummy's|mother's)\b/,
    dad: /\b(dad|papa|father|daddy|pappa|dad's|papa's|father's)\b/,
    bro: /\b(bro|brother|bhai|bhaiya|brother's)\b/
  };
  /* ---------- matching ---------- */
  // 1.18: words that make a dish of the ingredient words just before them: "fruit salad", "egg roll", "paneer tikka", "cheese pizza".
  // The whole dish is food then, not groceries (a grocery shop named elsewhere in the note still says groceries).
  const DISH_HEADS = new Set(('salad sandwich omelette omelet curry tikka makhani masala bhurji biryani pulao pulav pizza burger soup cake cheesecake ' +
    'pie tart shake milkshake smoothie paratha parantha dosa pav chaat kebab manchurian noodles pasta chowmein frankie momo dumpling pakora pakoda ' +
    'bhaji bhajji bhajiya vada sundae sushi wrap bowl platter thali naan kulcha toast fritter fry halwa kheer raita tadka puff custard wedge maggi ' +
    'roll ring porridge congee risotto lasagna stew taco burrito quesadilla crepe pancake waffle muffin brownie brownies croissant bagel donut doughnut ' +
    'nugget finger cutlet samosa patty tikki tea coffee juice chai lassi').split(' '));
  // grocery words that name the shop or the shopping, not something in a dish
  const NOT_INGREDIENT = new Set('grocery groceries grocer supermarket provisions kirana ration'.split(' '));
  let REGIONS = ['in'];
  function setRegions(list) { if (Array.isArray(list) && list.length) { REGIONS = [...new Set(list.map(x => String(x).toLowerCase()))]; DET_CACHE.k = null; } }
  const norm = s => ' ' + String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/'/g, '').replace(/[-.]/g, ' ').replace(/[^a-z0-9&+₹$ ]/g, ' ').replace(/\bgrab(?:bed)? (a|an|some|the|my) (?!grab|cab|car|ride|taxi|bike)/g, 'got $1 ').replace(/\s+/g, ' ').trim() + ' ';
  const stem = w => w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + 'y' : w.length > 4 && /(ches|shes|sses|xes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w;
  const INDEXES = {};
  function lexIndex() {
    const key = REGIONS.slice().sort().join(',');
    if (INDEXES[key]) return INDEXES[key];
    const single = new Map(), phrases = [], fuzzy = [], ingr = new Set();
    for (const c in LEX) {
      const parts = [LEX[c].g].concat(REGIONS.map(r => LEX[c][r] || ''));
      for (const p of parts) for (let term of p.split('|')) {
        if (!term) continue;
        const brand = term[0] === '*'; if (brand) term = term.slice(1);
        const n = norm(term).trim(); if (!n) continue;
        if (n.includes(' ')) phrases.push([n, c]);
        else {
          for (const k of new Set([n, stem(n)])) { if (!single.has(k)) single.set(k, new Set()); single.get(k).add(c); if (c === 'grocery' && !brand && !NOT_INGREDIENT.has(n)) ingr.add(k); }
          if (brand && n.length >= 5) fuzzy.push([n, c]);
        }
      }
    }
    phrases.sort((a, b) => b[0].length - a[0].length);
    return (INDEXES[key] = { single, phrases, fuzzy, ingr });
  }
  function near(a, b, max) {
    if (Math.abs(a.length - b.length) > max || a[0] !== b[0]) return false;
    const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= n; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
      if (best > max) return false; prev = cur;
    }
    return prev[n] <= max;
  }
  const DET_CACHE = { k: null, v: null };
  // Which concepts a sentence mentions, and where each first appears (word position).
  function detect(text) {
    const k = REGIONS.join(',') + '|' + text;
    if (DET_CACHE.k === k) return DET_CACHE.v;
    const ix = lexIndex();
    const toks = norm(text).trim().split(' ').filter(Boolean);
    const used = new Array(toks.length).fill(false), pcat = new Array(toks.length).fill(null);
    const found = new Map();
    const add = (c, pos) => { if (!found.has(c) || found.get(c) > pos) found.set(c, pos); };
    const stemmed = toks.map(stem);
    for (const [ph, c] of ix.phrases) {
      const pw = ph.split(' '), ps = pw.map(stem);
      for (let i = 0; i + pw.length <= toks.length; i++) {
        let ok = true;
        for (let j = 0; j < pw.length; j++) if (used[i + j] || (toks[i + j] !== pw[j] && stemmed[i + j] !== ps[j])) { ok = false; break; }
        if (ok) { add(c, i); for (let j = 0; j < pw.length; j++) { used[i + j] = true; pcat[i + j] = c; } }
      }
    }
    // a dish named after what's in it: the ingredient words (up to two) just before a dish word go with it, as food
    for (let i = 1; i < toks.length; i++) {
      const head = pcat[i] === 'food' ? pcat[i - 1] !== 'food' : !used[i] && (DISH_HEADS.has(toks[i]) || DISH_HEADS.has(stemmed[i]));
      if (!head) continue;
      let j = i - 1;
      while (j >= 0 && i - j <= 2 && !used[j] && (ix.ingr.has(toks[j]) || ix.ingr.has(stemmed[j]))) j--;
      if (j === i - 1) continue;
      for (let k = j + 1; k <= i; k++) used[k] = true;
      add('food', j + 1);
    }
    toks.forEach((w, i) => {
      if (used[i]) return;
      const hit = ix.single.get(w) || (/^(canvas|notions|figures|calendars)$/.test(w) ? null : ix.single.get(stemmed[i])); // 1.19: canvas shoes aren't Canva
      if (hit) { hit.forEach(c => add(c, i)); return; }
      if (w.length >= 5 && !/^\d/.test(w)) for (const [b, c] of ix.fuzzy) if (!(w.startsWith(b) && /^(s|es|r|ar|er|ed|ing|ly)$/.test(w.slice(b.length))) && near(w, b, w.length >= 9 ? 2 : 1)) { add(c, i); break; } // 1.19: "canvas" isn't Canva, "calendar" isn't Calendly
    });
    DET_CACHE.k = k; DET_CACHE.v = found;
    return found;
  }
  // R keeps the old shape (R.med.test(text)) so the rest of the parser reads naturally.
  const R = {};
  for (const c in LEX) R[c] = { test: s => detect(s).has(c) };
  for (const p in PERSON) R[p] = PERSON[p];
  R.fam = FAMILY_WORDS;
  const CATEGORY = ['med', 'insurance', 'gift', 'cab', 'train', 'flight', 'stay', 'visa', 'wifi', 'mobile', 'internet', 'electricity', 'grocery', 'food', 'foodApp', 'drinks', 'maint', 'shopping', 'subs', 'ent', 'health', 'bizSoftware', 'bizEquip', 'homeShop', 'homeMisc', 'cowork', 'education', 'charity'];

  const escRe = x => x.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Words the user's own buckets add: custom buckets/sub-buckets, and family members' allowance names.
  // "What goes in here?" words you gave a bucket or sub-bucket win over the built-in rules
  function wordsHit(list, t) {
    if (!list) return -1;
    const nt = norm(t); const st = ' ' + nt.trim().split(' ').map(stem).join(' ') + ' ';
    let best = -1;
    for (const w of String(list).split(',')) {
      const n = norm(w).trim(); if (!n || n.length < 2) continue;
      const sn = n.split(' ').map(stem).join(' ');
      if (nt.includes(' ' + n + ' ') || st.includes(' ' + sn + ' ')) best = Math.max(best, n.length);
    }
    return best;
  }
  function wordsMatch(t) {
    let hit = null;
    for (const b of BUCKETS) {
      const sw = b.subWords || {};
      for (const sub of b.subs) { const n = wordsHit(sw[sub], t); if (n > 0 && (!hit || n > hit.n)) hit = { n, pair: [b.id, sub] }; }
      const n = wordsHit(b.words, t); if (n > 0 && (!hit || n > hit.n)) hit = { n, pair: [b.id, null] };
    }
    return hit ? hit.pair : null;
  }
  // People in your Family bucket: "Rohan" or "Rohan Allowance" sub-buckets (not "Health Insurance", "Others"...)
  const NOT_PERSON = /^(others?|misc|general|health insurance|insurance|school|fees|rent|education|household|savings)$/i;
  function famPeople() {
    const b = bucketById('family'); if (!b) return [];
    const out = [];
    for (const sub of b.subs) {
      const m = sub.match(/^(.+?)\s+allowance$/i);
      const name = m ? m[1] : (NOT_PERSON.test(sub) || sub.trim().split(/\s+/).length > 2 || DEFAULT_SUBS.has('family|' + sub) ? null : sub);
      if (name) out.push({ name, sub });
    }
    return out;
  }
  const BUILTIN_FAM = { mom: 'mom', dad: 'dad' };
  // "bhai", "brother": the family member called that, or else the one who isn't Mom or Dad (yours, from your own Family bucket)
  function broPerson() {
    const ps = famPeople().filter(p => { const n = p.name.toLowerCase(); return !PERSON.mom.test(n) && !PERSON.dad.test(n); });
    return ps.find(p => PERSON.bro.test(p.name.toLowerCase())) || (ps.length === 1 ? ps[0] : null);
  }
  // a sub-bucket of yours that's named in the note ("gift for Tara" → Gifts › Tara)
  function subSaid(bid, t) {
    const b = bucketById(bid); if (!b) return null;
    return b.subs.find(x => x.toLowerCase().split(/\s+/).some(w => w.length > 2 && !/^(family|friends?|others?|misc|general|gifts?|presents?)$/.test(w) && new RegExp('\\b' + escRe(w) + "(?:'s)?\\b").test(t))) || null;
  }
  function famPersonIn(t) {
    for (const p of famPeople()) {
      const n = p.name.toLowerCase();
      if (BUILTIN_FAM[n] ? R[BUILTIN_FAM[n]].test(t) : new RegExp('\\b' + escRe(n) + "(?:'s|s)?\\b").test(t)) return p;
    }
    return null;
  }
  function customMatch(t) {
    const w = wordsMatch(t); if (w) return w;
    for (const b of BUCKETS) {
      // people in Family are handled in classifyExpense, after the built-in rules; other Family subs ("School fees") still match by name
      const ppl = b.id === 'family' ? new Set(famPeople().map(p => p.sub)) : null;
      for (const sub of b.subs) {
        if (DEFAULT_SUBS.has(b.id + '|' + sub) || (ppl && ppl.has(sub))) continue;
        const w = sub.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim();
        if (!labelIsDistinctive(w)) continue; // "Family", "Food", "Others"... too common to steer sorting
        if (w.length > 2 && new RegExp('\\b' + escRe(w) + 's?\\b').test(t)) return [b.id, sub];
      }
      const isDefault = DEFAULT_BUCKETS.some(d => d.id === b.id);
      if (!isDefault) { const w = b.label.toLowerCase().trim(); if (!labelIsDistinctive(w)) continue; if (w.length > 2 && new RegExp('\\b' + escRe(w) + 's?\\b').test(t)) return [b.id, b.subs[0] && b.subs.length === 1 ? b.subs[0] : null]; }
    }
    return null;
  }
  function labelIsDistinctive(w) {
    const words = w.split(/\s+/).filter(Boolean);
    return words.some(x => x.length > 2 && !GENERIC.has(x) && !FAMILY_WORDS.test(x) && !['others', 'other', 'friends', 'friend', 'misc', 'general'].includes(x) && !Object.keys(R).some(k => R[k].test(x)));
  }
  // Inside the chosen bucket, a sub-bucket you named that's said outright wins (e.g. Gifts → "Family" for "gift for mom").
  function refineSub(bid, sub, t) {
    const b = bucketById(bid); if (!b) return sub;
    const fam = FAMILY_WORDS.test(t) || !!famPersonIn(t);
    for (const x of b.subs) {
      const w = x.toLowerCase();
      if (DEFAULT_SUBS.has(bid + '|' + x) && bid !== 'gifts') continue;
      if (bid === 'family' && famPeople().some(p => p.sub === x)) continue; // people are placed in classifyExpense
      if (new RegExp('\\b' + escRe(w) + 's?\\b').test(t)) return x;
      if (bid === 'gifts' && w === 'family' && fam) return x;
      if (bid === 'gifts' && (w === 'friends' || w === 'friend') && /\bfriends?\b/.test(t)) return x;
    }
    return sub;
  }
  // Make sure a guess points at a bucket/sub-bucket that still exists in the user's list.
  let REDIRECT = {};
  function setRedirects(map) { REDIRECT = Object.assign({}, map || {}); }
  function settle(pair) {
    let [bid, sub] = pair;
    let b = bucketById(bid);
    // a default bucket the user removed: fall back to the nearest one they still have
    const FALLBACK = { mommed: [['family', 'Others'], ['personal', 'Health']], dadmed: [['family', 'Others'], ['personal', 'Health']], famtravel: [['travel', 'Misc'], ['personal', 'Travel']], travel: [['famtravel', 'Misc'], ['personal', 'Travel']], gifts: [['personal', 'Shopping']], business: [['personal', 'Misc']] };
    if (!b && REDIRECT[bid] && bucketById(REDIRECT[bid])) { const to = REDIRECT[bid]; const f = (FALLBACK[bid] || []).find(x => x[0] === to); sub = f ? f[1] : null; bid = to; b = bucketById(bid); }
    if (!b && FALLBACK[bid]) { for (const f of FALLBACK[bid]) if (bucketById(f[0])) { bid = f[0]; sub = f[1]; b = bucketById(bid); break; } }
    if (!b) return ['misc', null, false];
    if (sub && !b.subs.includes(sub) && b.aliases && b.aliases[sub] && b.subs.includes(b.aliases[sub])) sub = b.aliases[sub];
    if (sub && !b.subs.includes(sub)) {
      const first = sub.split(' ')[0].toLowerCase();
      const near = b.subs.find(x => x.toLowerCase().split(' ')[0] === first) || b.subs.find(x => x.toLowerCase() === 'misc') || b.subs.find(x => x.toLowerCase() === 'others') || null;
      sub = near;
    }
    return [bid, sub, true];
  }
  // While travelling: is this clearly a home thing (a bill, an online order from a home-country app, family money)?
  const HOMEY = ['subs', 'mobile', 'wifi', 'electricity', 'internet', 'homeMisc', 'homeShop', 'insurance', 'bizSoftware', 'cowork'];
  const PACK_TERMS = {};
  function packHit(text, pack) {
    if (!pack) return false;
    if (!PACK_TERMS[pack]) {
      const out = [];
      for (const c in LEX) { if (['allowance', 'work', 'home', 'trip', 'food', 'drinks', 'charity'].includes(c)) continue; for (const t of (LEX[c][pack] || '').split('|')) { const n = norm(t.replace('*', '')).trim(); if (n.length > 2) out.push(n); } }
      PACK_TERMS[pack] = out;
    }
    const nt = norm(text); return PACK_TERMS[pack].some(t => nt.includes(' ' + t + ' '));
  }
  function isHomey(text, bucket, homePack, tripPack) {
    const t = String(text || '').toLowerCase();
    if (/\b(roaming|esim|e sim|tourist sim|travel sim|international sim)\b/.test(t)) return false;
    // 1.19: rent, laundry, a SIM or a top-up said with a trip word is trip spending ("scooter rent", "laundry at the hotel", "pocket wifi")
    if (/\b(hotel|hostel|airbnb|villa|resort|guesthouse|ryokan|scooter|bike|moped|car rental|rental car|rent a|airport|tourist|pocket wifi|local sim|ez ?link|octopus|suica|pasmo|oyster|opal|metro card|travel card|rabbit card|touch n go)\b/.test(t)) return false;
    if (['family', 'mommed', 'dadmed', 'business'].includes(bucket)) return true;
    const det = detect(t); if (HOMEY.some(k => det.has(k))) return true;
    return !!(homePack && homePack !== tripPack && packHit(t, homePack));
  }
  const MISSABLE = { mommed: "Mom's Medical", dadmed: "Dad's Medical", famtravel: 'Fam Travel', gifts: 'Gifts', business: 'Business' };
  function classifyExpense(t) {
    t = String(t || '').replace(/\b(back|to|from|reached|reach|going|go|went|came|come|coming|towards|toward|way|drop(?:ped)?(?: me)?|ride)\s+(?:to\s+)?home\b/g, '$1 there').replace(/\bauto[\s-]?(?:debit(?:ed)?|deduct(?:ed|ion)?|pay|payment|renew(?:al|ed)?|cut)\b/g, 'autopay');
    const c = customMatch(t);
    if (c) { const r = settle(c); if (r[2] && r[0] !== 'misc') r[1] = refineSub(r[0], r[1], t); return r; }
    const rawA = rawClassify(t);
    let r = settle(rawA);
    if (r[2] && r[0] !== 'misc') r[1] = refineSub(r[0], r[1], t);
    // a default bucket the rules wanted, but you don't have it (e.g. Mom's Medical)
    if (!bucketById(rawA[0]) && MISSABLE[rawA[0]]) {
      r.missing = rawA[0];
      // meanwhile it goes to that person's own Family sub-bucket, if you have one ("Mom")
      const who = rawA[0] === 'mommed' ? 'mom' : rawA[0] === 'dadmed' ? 'dad' : null;
      // (not an "Allowance" sub-bucket: allowance and medical are kept apart)
      const p = who && r[0] === 'family' && famPeople().find(x => x.name.toLowerCase() === who && !/allowance$/i.test(x.sub));
      if (p) r[1] = p.sub;
    }
    // 1.22: a new-layout phone (Personal has Commute) with Travel unticked: a flight, stay, visa, train or trip offers "Add Travel" (meanwhile Commute, L359)
    if (!r.missing && rawA[0] === 'personal' && rawA[1] === 'Travel' && !bucketById('travel') && !bucketById('famtravel')) {
      const pb = bucketById('personal');
      if (pb && pb.aliases && pb.aliases.Travel && (R.flight.test(t) || R.stay.test(t) || R.visa.test(t) || R.trip.test(t) || (R.train.test(t) && !/\blocal train|\bmetro\b|\bmrt\b/.test(t)))) r.missing = 'travel';
    }
    // someone from your Family bucket (other than the built-in Mom/Dad rules)
    const fp = famPersonIn(t);
    if (fp && !BUILTIN_FAM[fp.name.toLowerCase()]) {
      const name = fp.name.toLowerCase();
      const shared = new RegExp('\\bwith ' + escRe(name) + '\\b').test(t);
      const keep = (o) => { const x = [o[0], o[1], o[2]]; return x; };
      if (rawA[0] === 'gifts') {
        const g = bucketById('gifts');
        if (g) r = keep([g.id, g.subs.find(x => x.toLowerCase() === 'family') || r[1], true]);
      } else if (R.med.test(t)) {
        const mb = BUCKETS.find(b => b.label.toLowerCase() === name + "'s medical");
        if (mb) r = keep([mb.id, null, true]);
        else { r = keep(['family', fp.sub, true]); r.offerMed = fp.name; }
      } else if (rawA[0] === 'famtravel' || rawA[0] === 'travel' || (rawA[0] === 'family' && rawA[1] === 'Health Insurance')) {
        // a family trip or insurance: keep
      } else if (shared && rawA[0] !== 'misc' && rawA[0] !== 'family') {
        // something you did together ("dinner with Rohan"): it's your own spending
      } else r = keep(['family', fp.sub, true]);
    }
    // two different things mentioned: also read it by the thing said first, and ask if the readings disagree
    const det = detect(t.replace(/\b(?:bought|purchase|purchased)\b/g, ' ')); // 1.22: a verb isn't a kind ("bought milk 60" doesn't ask Grocery or Shopping)
    const cats = CATEGORY.filter(k => det.has(k)).sort((a, b) => det.get(a) - det.get(b));
    const GROUP = { wifi: 'net', mobile: 'net', internet: 'net', food: 'food', foodApp: 'food', cab: 'go', train: 'go', flight: 'go', stay: 'go', visa: 'go', med: 'med', health: 'med' };
    if (cats.length >= 2 && new Set(cats.map(k => GROUP[k] || k)).size >= 2 && (GROUP[cats[0]] || cats[0]) !== (GROUP[cats[1]] || cats[1])) {
      const h = settle(rawClassify(t, new Set([cats[0]])));
      if (h[2] && h[0] !== 'misc') h[1] = refineSub(h[0], h[1], t);
      if (h[2] && h[0] !== r[0] && h[0] !== 'misc') r.choices = [[r[0], r[1]], [h[0], h[1]]];
    }
    return r;
  }
  function rawClassify(t, only) {
    const has = k => only && CATEGORY.includes(k) ? only.has(k) : R[k].test(t);
    const famTrip = has('fam') && (has('trip') || has('flight') || has('train') || has('stay') || has('visa'));
    // medical for parents
    const goingSomewhere = has('cab') || has('train') || has('flight');
    if (has('med') && has('mom') && !has('dad') && !goingSomewhere) return ['mommed', null];
    if (has('med') && has('dad') && !has('mom') && !goingSomewhere) return ['dadmed', null];
    if (has('insurance')) return ['family', 'Health Insurance'];
    // gifts ("cake for mom's birthday" is a gift too)
    if (/\bfor (?:[a-z]+(?:'s|s)? )?(?:birthday|bday|anniversary)\b/.test(t) && !has('trip')) return ['gifts', subSaid('gifts', t) || 'Others'];
    if (has('gift')) return ['gifts', subSaid('gifts', t) || 'Others'];
    // business
    if (has('cowork')) return ['business', 'Co-working'];
    if (has('bizSoftware')) return ['business', 'Software & Tools'];
    if (has('bizEquip')) return ['business', 'Equipment'];
    if (has('work') && (has('internet') || has('wifi') || has('mobile'))) return ['business', 'Internet'];
    // travel
    const TS = [['visa', 'Visa'], ['flight', 'Flight'], ['train', 'Train'], ['stay', 'Accommodation'], ['cab', 'Cab']].filter(x => has(x[0]));
    const dt = detect(t);
    TS.sort((a, b) => (dt.has(a[0]) ? dt.get(a[0]) : 99) - (dt.has(b[0]) ? dt.get(b[0]) : 99));
    const travelSub = TS.length ? TS[0][1] : null;
    // with a Travel bucket, trips (with anyone) and long-distance travel go there; a cab or the metro at home is a commute
    const TV = !!bucketById('travel');
    if (famTrip || (has('fam') && travelSub)) {
      const sub = travelSub || (has('food') || has('foodApp') ? 'Food' : 'Misc');
      return [TV ? 'travel' : 'famtravel', sub];
    }
    if (TV && !has('home') && (has('trip') || (travelSub && travelSub !== 'Cab')) && !(travelSub === 'Train' && /\blocal train|\bmetro\b|\bmrt\b/.test(t))) {
      if (travelSub) return ['travel', travelSub];
      if (!has('grocery') && (has('food') || has('foodApp'))) return ['travel', 'Food'];
      if (has('shopping')) return ['travel', 'Shopping'];
      if (has('ent')) return ['travel', 'Activities & experiences'];
      return ['travel', 'Misc'];
    }
    if (has('grocery')) return ['household', 'Grocery'];
    if (has('foodApp')) return [has('home') ? 'household' : 'personal', 'Food'];
    if (travelSub || has('trip')) {
      if (has('home')) return ['household', 'Travel'];
      return ['personal', 'Travel'];
    }
    // bills
    if (has('electricity')) return ['household', 'Electricity'];
    if (has('wifi')) return ['household', 'Internet'];
    if (has('mobile')) return ['personal', 'Internet'];
    if (has('internet')) return ['household', 'Internet'];
    if (has('grocery')) return ['household', 'Grocery'];
    if (has('homeShop')) return ['household', 'Shopping'];
    if (has('homeMisc')) return ['household', 'Misc'];
    if (has('health') && !has('med')) return ['personal', 'Health'];
    if (has('subs')) return ['personal', 'Subscriptions'];
    if (has('maint')) return ['personal', 'Personal Maintenance'];
    if (has('med') || has('health')) return ['personal', 'Health'];
    if (has('food')) return [has('home') ? 'household' : 'personal', 'Food'];
    if (has('ent') || has('drinks')) return [has('home') ? 'household' : 'personal', 'Entertainment'];
    if (has('shopping')) return [has('home') ? 'household' : 'personal', 'Shopping'];
    if (has('education')) return ['personal', 'Misc'];
    if (has('charity')) return ['misc', null];
    // family allowances (family member mentioned, nothing more specific)
    if (has('mom') && !has('dad') && !has('bro')) return ['family', 'Mom Allowance'];
    if (has('dad') && !has('mom') && !has('bro')) return ['family', 'Dad Allowance'];
    if (has('bro') && !has('mom') && !has('dad')) { const p = broPerson(); return ['family', p ? p.sub : 'Brother Allowance']; }
    if (has('fam')) return ['family', 'Others'];
    { const g = subSaid('gifts', t); if (g) return ['gifts', g]; } // someone you keep a Gifts sub-bucket for
    if (has('home')) return ['household', 'Misc'];
    if (has('work')) return ['business', 'Misc'];
    return ['misc', null];
  }

  /* ---------- learning ---------- */
  // Words too common to learn from: the rules already understand them, or they say nothing about where money goes.
  const GENERIC = new Set(('spent spend bought buy paid pay order ordered payment bill bills ticket tickets new trip family fam home house ' +
    'for the and with from to at on in of my our a an rupees rupee rs inr today yesterday last week month this that some stuff thing things ' +
    'ko ne ki ka ke se diye diya kiye kiya liye liya wala wali hai tha thi aur bhi ' +
    'small big quick extra another other misc got gave sent').split(' '));
  function isLearnable(w) {
    if (w.length < 3 || GENERIC.has(w) || LEARN_STOP.has(w) || (w in NUMW) || (w in BIG) || /^\d/.test(w)) return false;
    for (const k in R) if (R[k].test(w)) return false; // the rules already know this word
    if (FAMILY_WORDS.test(w)) return false;
    if (famPeople().some(p => p.name.toLowerCase() === w)) return false; // the Family rules handle them
    return true;
  }
  const LEARN_STOP = new Set([...STOP, 'spent', 'spend', 'bought', 'for', 'the', 'and', 'paid', 'rs', 'rupees', 'today', 'yesterday', 'bill']);
  function learnTokens(t) {
    return [...new Set(t.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(isLearnable))];
  }
  function learnedMatch(t, learn) {
    let hit = null;
    for (const w of learnTokens(t)) {
      const v = learn[w];
      if (v && (!hit || v.at > hit.at)) hit = v;
    }
    return hit;
  }
  // Drop remembered words that are now considered too generic (cleans up older memories).
  function cleanLearn(learn) {
    const out = {};
    for (const k in learn) if (isLearnable(k)) out[k] = learn[k];
    return out;
  }

  /* ---------- main ---------- */
  /* ---------- places: noticing a trip in what you log (1.17.1) ---------- */
  // Cities people travel to, by country. Country names come from the app (setCountries).
  const CITY_DATA = 'sg:singapore|sentosa|changi|marina bay|orchard road;th:bangkok|phuket|pattaya|krabi|chiang mai|koh samui|koh phangan|phi phi|koh tao|hua hin|ayutthaya|chiang rai|koh lanta|koh chang;ae:dubai|abu dhabi|sharjah|ras al khaimah|fujairah|al ain;my:kuala lumpur|penang|langkawi|malacca|melaka|genting|johor bahru|kota kinabalu|sabah|kuching|cameron highlands|ipoh|putrajaya;' +
    'id:bali|jakarta|ubud|seminyak|canggu|lombok|nusa penida|kuta|sanur|nusa dua|jimbaran|uluwatu|yogyakarta|labuan bajo;vn:hanoi|ho chi minh|saigon|da nang|hoi an|ha long|halong|nha trang|phu quoc|sapa|ninh binh|dalat|da lat|mui ne;jp:tokyo|kyoto|osaka|hokkaido|sapporo|nara|hiroshima|okinawa|fukuoka|hakone|kamakura|yokohama|kanazawa|takayama|shirakawa go|niseko|kawaguchiko;kr:seoul|busan|jeju;' +
    'cn:beijing|shanghai|shenzhen|guangzhou;hk:hong kong;mo:macau|macao;tw:taipei;lk:colombo|kandy|galle|ella|bentota|sigiriya|nuwara eliya|mirissa|trincomalee|negombo|unawatuna|hikkaduwa;np:kathmandu|pokhara|chitwan|lumbini|nagarkot|bhaktapur|lukla|namche;bt:thimphu|paro;mv:maldives|maafushi|hulhumale;mu:mauritius;' +
    'gb:london|edinburgh|manchester|england|scotland|britain|glasgow|cotswolds|lake district;fr:paris|nice|lyon|marseille|bordeaux|strasbourg|chamonix|cannes;it:rome|milan|venice|florence|amalfi|naples|positano|capri|cinque terre|lake como|sorrento|verona|tuscany|sicily;es:barcelona|madrid|ibiza|seville;nl:amsterdam|holland;de:berlin|munich|frankfurt;ch:zurich|geneva|interlaken|lucerne|switzerland|basel|grindelwald|zermatt|lauterbrunnen|st moritz|montreux|lausanne;' +
    'at:vienna|salzburg;cz:prague;hu:budapest;tr:istanbul|cappadocia|antalya|turkiye;gr:athens|santorini|mykonos;pt:lisbon|porto;ie:dublin;be:brussels;' +
    'us:new york|nyc|manhattan|san francisco|los angeles|las vegas|chicago|seattle|boston|washington dc|miami|orlando|hawaii|america|san diego|new orleans|philadelphia|houston|dallas|atlanta;ca:toronto|vancouver|montreal|canada;au:sydney|melbourne|perth|brisbane|gold coast|cairns|adelaide|hobart|tasmania|uluru|canberra|byron bay;nz:auckland|queenstown|wellington;' +
    'qa:doha;om:muscat;sa:riyadh|jeddah|mecca|makkah|medina;eg:cairo;za:cape town|johannesburg;ke:nairobi|masai mara;ph:manila|boracay|cebu|palawan;kh:siem reap|angkor|phnom penh;la:luang prabang|vientiane;' +
    'in:goa|manali|shimla|ladakh|leh|kerala|munnar|coorg|ooty|jaipur|udaipur|jodhpur|jaisalmer|rishikesh|andaman|havelock|pondicherry|puducherry|darjeeling|gangtok|kashmir|srinagar|gulmarg|varanasi|agra|hampi|gokarna|alleppey|kochi|kodaikanal|mussoorie|nainital|lonavala|mahabaleshwar|spiti|kasol|meghalaya|shillong|' +
    'mumbai|bombay|delhi|bangalore|bengaluru|chennai|hyderabad|kolkata|pune|ahmedabad|amritsar|chandigarh|lucknow|indore|bhubaneswar|guwahati|mysore|mysuru|vizag|visakhapatnam';
  // country names that are also everyday words or people's names
  const NOT_COUNTRY = new Set(['jordan', 'chad', 'georgia', 'turkey', 'guinea', 'niger', 'mali', 'china', 'togo', 'peru', 'monaco', 'dominica', 'grenada', 'jersey']);
  // food and brands named after places
  const NOT_PLACE = /\b(singapore (noodles?|fried|sling|mei fun|chilli crab sauce)|dubai chocolate|london (dairy|pilsner)|paris baguette|hong kong (noodles?|style)|new york (cheesecake|style|burrito)|goa (sausage|curry|fish curry)|kerala (paratha|parotta|curry|style)|mysore (pak|masala|dosa)|hyderabadi|bombay (sandwich|duck|brasserie|canteen)|delhi (darbar|6|highway)|kashmiri|amritsari|bangalore days|chennai express|london bridge|jaipur rugs)\b/g;
  const PLACE_DOLLARS = new Set(['USD', 'SGD', 'AUD', 'CAD', 'HKD', 'NZD', 'TWD', 'BND']);
  const CUR_COUNTRY = { SGD: 'sg', THB: 'th', JPY: 'jp', AED: 'ae', MYR: 'my', IDR: 'id', VND: 'vn', GBP: 'gb', AUD: 'au', CAD: 'ca', HKD: 'hk', NZD: 'nz', LKR: 'lk', NPR: 'np', KRW: 'kr', CNY: 'cn', CHF: 'ch', PHP: 'ph', INR: 'in' };
  let PLACES = null, COUNTRY_INFO = {};
  function setCountries(list) {
    COUNTRY_INFO = {}; const out = [];
    for (const c of list || []) { const id = String(c[0]).toLowerCase(); COUNTRY_INFO[id] = { id, name: c[1], cur: c[2] }; const n = String(c[1]).toLowerCase(); if (!NOT_COUNTRY.has(n)) out.push([n, id, c[1]]); }
    for (const part of CITY_DATA.split(';')) { const [id, words] = part.split(':'); for (const w of words.split('|')) out.push([w, id, w.replace(/\b[a-z]/g, x => x.toUpperCase())]); }
    out.push(['uk', 'gb', 'UK'], ['usa', 'us', 'USA'], ['uae', 'ae', 'UAE'], ['korea', 'kr', 'South Korea'], ['viet nam', 'vn', 'Vietnam']);
    PLACES = out.sort((a, b) => b[0].length - a[0].length);
  }
  // cities whose names are also everyday words or people's names: only a place when said like one ("in Nice", "Milan trip")
  const PLACE_AMBIG = /^(nice|ella|milan|florence|medina|nara|kandy|galle|paro)$/;
  // 1.22: a place right before one of these is a thing you buy ("brussels sprouts", "brazil nuts", "japan jersey", "canada goose jacket")
  const PLACE_THING = /^(sprouts?|nuts?|jerseys?|kit|shirts?|tea|oil|rum|hats?|cotton|goose|cream|fog|libre|united)$/;
  function findPlace(tt) {
    if (!PLACES) return null;
    const t = ' ' + tt.replace(NOT_PLACE, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ';
    const tripSaid = /\b(trip|travel|travelling|traveling|holiday|vacation|tour|flights?|hotel|hostel|airbnb|visa)\b/.test(t);
    for (const [w, id, label] of PLACES) if (t.includes(' ' + w + ' ')) {
      if (!tripSaid && PLACE_THING.test((t.slice(t.indexOf(' ' + w + ' ') + w.length + 2).split(' ')[0]) || '') && !new RegExp('\\b(?:in|at|from|to|visit|visiting|around|near|reached|landed|left)\\s+(?:the\\s+)?' + w + '\\b').test(t)) continue;
      if (PLACE_AMBIG.test(w) && !new RegExp('\\b(?:in|at|from|to|visit|visiting|around|near|reached|landed|left)\\s+(?:the\\s+)?' + w + '\\b|\\b' + w + '\\s+(?:trip|airport|station|hotel|beach)\\b').test(t)) continue; // 1.19: "a nice lunch", "lunch with Ella"
      const info = COUNTRY_INFO[id]; if (!info) continue;
      return { id, country: info.name, cur: info.cur, place: label.toLowerCase() === info.name.toLowerCase() ? null : label };
    }
    return null;
  }
  // a word that only makes sense in another country you've got words for ("grab" → Singapore)
  const PACK_ONLY = {};
  // brands and dishes you also find at home, and plain words, so they don't suggest a trip
  const PACK_COMMON = new Set(['coop', 'miniso', 'daiso', 'cotton on', 'charles keith', 'charles and keith', 'din tai fung', 'gong cha', 'koi', 'mr bean', 'jollibee', 'taobao', 'shopee', 'giant', 'finest', 'teh', 'mala', 'satay', 'prata', 'roti prata', 'chicken rice', 'fish soup', 'carrot cake', 'economy rice', 'wet market', 'prime supermarket', 'challenger', 'pedro', 'crystal jade', 'paradise dynasty', 'liho', 'chagee', 'zara', 'h m', 'uniqlo', 'decathlon', 'ikea', 'starbucks', 'mcdonalds', 'kfc', '7 eleven', 'seven eleven', 'ramen', 'sushi', 'sashimi', 'udon', 'soba', 'tempura', 'tonkatsu', 'yakitori', 'izakaya', 'okonomiyaki', 'takoyaki', 'gyudon', 'onigiri', 'bento', 'wagyu', 'matcha', 'mochi', 'ippudo', 'sukiya', 'yoshinoya', 'coco ichibanya', 'mos burger', 'kura sushi', 'sushiro', 'komeda', 'doutor', 'sake', 'asahi', 'kirin', 'suntory', 'highball', 'muji', 'tokyu hands', 'matsumoto kiyoshi', 'bolt', 'makro', 'pad thai', 'tom yum', 'som tam', 'green curry', 'massaman', 'khao soi', 'mango sticky rice', 'pad kra pao', 'boat noodles', 'thai tea', 'after you', 'cha tra mue', 'singha', 'chang beer', 'thai massage', 'foot massage', 'elephant sanctuary', 'island hopping', 'roti canai', 'teh tarik', 'mamak', 'rendang', 'cendol', 'secret recipe', 'oldtown', 'old town white coffee', 'marrybrown', 'foodpanda', 'scooter rental', 'nasi goreng', 'mie goreng', 'sate', 'gado gado', 'warung', 'naughty nuris', 'ku de ta', 'potato head', 'bintang', 'balinese massage', 'beach club', 'pho', 'banh mi', 'goi cuon', 'egg coffee', 'ca phe', 'ca phe sua da', 'trung nguyen', 'three wheeler', 'kottu', 'hoppers', 'string hoppers', 'rice and curry', 'ministry of crab', 'ceylon tea', 'king coconut', 'arrack', 'jeep safari', 'whale watching', 'micro bus', 'teahouse', 'tea house', 'big mart', 'dal bhat', 'thukpa', 'sel roti', 'yomari', 'tongba', 'trekking permit', 'speedboat', 'seaplane', 'beach villa', 'all inclusive', 'half board', 'full board', 'sunset dinner', 'snorkelling', 'snorkeling', 'scuba', 'scuba diving', 'dive trip', 'sandbank', 'sunset cruise', 'dolphin cruise', 'whale shark', 'bioluminescent beach', 'carrefour', 'shawarma', 'karak', 'karak chai', 'ladies night', 'global village', 'desert safari', 'dune bashing', 'atlantis', 'dhow cruise', 'underground', 'citymapper', 'premier inn', 'yotel', 'marks and spencer', 'm and s', 'pret', 'pret a manger', 'nandos', 'wagamama', 'dishoom', 'fish and chips', 'meal deal', 'pizza express', 'five guys', 'cream tea', 'scones', 'hamleys', 'madame tussauds', 'premier league', 'yellow cab', 'holiday inn express', 'best western', 'days inn', 'bodega', 'shake shack', 'taco bell', 'wendys', 'dunkin', 'popeyes', 'premium outlets', 'broadway', 'nba', 'nfl', 'mlb', 'copay', 'co pay', 'guzman y gomez', 'gyg', 'boost juice', 'flat white', 'tim tam', 'luna park', 'croissant', 'croissants', 'baguette', 'creperie', 'boulangerie', 'patisserie', 'brasserie', 'croque monsieur', 'pain au chocolat', 'macarons', 'aperitif', 'kronenbourg', 'water taxi', 'gelato', 'gelateria', 'trattoria', 'osteria', 'cannoli', 'arancini', 'aperitivo', 'cacio e pepe', 'aperol', 'aperol spritz', 'spritz', 'limoncello', 'chianti', 'peroni', 'moretti', 'fondue', 'raclette', 'rosti', 'ski pass', 'ski rental']);
  // 1.20: the packs in the order they came; a word two packs share (Grab) points to the older one
  const CORE_PACKS = ['in', 'sg'], PACK_ORDER = ['in', 'sg', 'jp', 'th', 'my', 'id', 'vn', 'lk', 'np', 'mv', 'ae', 'gb', 'us', 'au', 'fr', 'it', 'ch'];
  const packRank = p => { const i = PACK_ORDER.indexOf(p); return i < 0 ? 99 : i; };
  function packIds() { const p = new Set(); for (const c in LEX) for (const k in LEX[c]) if (k !== 'g') p.add(k); return [...p]; }
  // 1.22: a word that is also in one of your own (home) packs is yours, wherever else it's used (grab at a Malaysian home)
  const OWN_WORDS = { k: null, set: null };
  function ownWords() {
    const k = REGIONS.join(','); if (OWN_WORDS.k === k) return OWN_WORDS.set;
    const set = new Set(); for (const c in LEX) for (const r of REGIONS) for (const w of (LEX[c][r] || '').split('|')) set.add(norm(w.replace('*', '')).trim());
    OWN_WORDS.k = k; OWN_WORDS.set = set; return set;
  }
  function foreignPack(tt) {
    const nt = norm(tt); const own = ownWords();
    for (const p of packIds()) {
      if (REGIONS.includes(p)) continue;
      if (!PACK_ONLY[p]) {
        const mine = new Set(); for (const c in LEX) for (const r of ['g'].concat(packIds().filter(x => x !== p && (CORE_PACKS.includes(x) || packRank(x) < packRank(p))))) for (const w of (LEX[c][r] || '').split('|')) mine.add(norm(w.replace('*', '')).trim());
        const out = [];
        for (const c in LEX) { if (HOMEY.includes(c) || ['allowance', 'work', 'home', 'charity', 'mom', 'dad', 'bro', 'trip'].includes(c)) continue; for (const w of (LEX[c][p] || '').split('|')) { const n = norm(w.replace('*', '')).trim(); if (n.length > 2 && !mine.has(n) && !PACK_COMMON.has(n)) out.push(n); } }
        PACK_ONLY[p] = out;
      }
      if (PACK_ONLY[p].some(w => !own.has(w) && nt.includes(' ' + w + ' '))) return p;
    }
    return null;
  }
  /* ---------- sums in what you say (1.18.0) ----------
     One entry with the worked-out total: "INR 300 + INR 200", "INR (300+200)", "(300 + 200) x 2", "2 coffees at 150 each",
     "150 per head for 4", "500 with 50 off", "10% off on 2000", "500 + 10% tip", "dinner 3000 with 300 tip", "300 twice".
     One entry per amount (parseMany): "300 and 200", "coffee 300 and cake 200 at Costa", "300 aur 200".
     Anything unclear is left alone: a wrong total is worse than the old reading, which you can still fix on the card. */
  const M_SYM = { '₹': 'INR', '$': '$', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '฿': 'THB', '₱': 'PHP', '₫': 'VND', '₩': 'KRW' };
  const M_DOLLAR = { s: 'SGD', sg: 'SGD', us: 'USD', a: 'AUD', au: 'AUD', c: 'CAD', ca: 'CAD', hk: 'HKD', nz: 'NZD' };
  const M_PRE = { rs: 'INR', inr: 'INR', sgd: 'SGD', usd: 'USD', aud: 'AUD', cad: 'CAD', hkd: 'HKD', nzd: 'NZD', eur: 'EUR', gbp: 'GBP', jpy: 'JPY', thb: 'THB', myr: 'MYR', rm: 'MYR', idr: 'IDR', php: 'PHP', vnd: 'VND', aed: 'AED', lkr: 'LKR', npr: 'NPR', krw: 'KRW', cny: 'CNY', rmb: 'CNY', chf: 'CHF' };
  const M_SUF = Object.assign({ rupee: 'INR', rupees: 'INR', rupaye: 'INR', rupay: 'INR', rupaiye: 'INR', bucks: '$', dollar: '$', dollars: '$', euro: 'EUR', euros: 'EUR', pounds: 'GBP', quid: 'GBP', franc: 'CHF', francs: 'CHF', yen: 'JPY', baht: 'THB', ringgit: 'MYR', rupiah: 'IDR', pesos: 'PHP', dirham: 'AED', dirhams: 'AED', yuan: 'CNY' }, M_PRE);
  const M_CUR2 = { 'singapore dollar': 'SGD', 'sing dollar': 'SGD', 'us dollar': 'USD', 'american dollar': 'USD', 'australian dollar': 'AUD', 'aussie dollar': 'AUD', 'canadian dollar': 'CAD', 'hong kong dollar': 'HKD', 'new zealand dollar': 'NZD', 'kiwi dollar': 'NZD', 'sri lankan rupee': 'LKR', 'nepali rupee': 'NPR', 'nepalese rupee': 'NPR', 'swiss franc': 'CHF', 'indian rupee': 'INR', 'thai baht': 'THB', 'japanese yen': 'JPY', 'malaysian ringgit': 'MYR', 'indonesian rupiah': 'IDR', 'uae dirham': 'AED' };
  const mCur2 = (T, j) => { for (const n of [3, 2]) { const ws = T.slice(j, j + n); if (ws.length === n && ws.every(x => x && x.k === 'w')) { const c = M_CUR2[ws.map(x => x.v).join(' ').replace(/s$/, '')]; if (c) return [c, n]; } } return null; };
  const M_SCALE = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, hundred: 100, million: 1e6 };
  const M_NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const M_MONTH = /^(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)$/;
  // a number followed by one of these is not money: "5th", "7 pm", "3 ways", "4 people", "2 nights", "2 baar"
  const M_UNIT = /^(st|nd|rd|th|am|pm|hrs?|hours?|mins?|minutes?|secs?|seconds?|km|kms|kg|kgs|gm|gms|grams?|ml|ltrs?|litres?|liters?|people|persons?|pax|ways?|nights?|days?|weeks?|months?|years?|yrs?|times|baar|guests?|adults?|kids?|children|members?|pcs|pieces?|items?|units?|floors?|stars?|seater|bhk|gb|mb|tb|inch|inches|cm|mm|ft|feet|metres?|meters?)$/;
  // words that can follow a small amount ("kopi 2 and teh 1.5", "grab 12 to work"); any other word after 1–20 means it's a count ("2 coffees")
  const M_FOLLOW = /^(and|aur|also|then|phir|or|at|for|on|in|to|from|via|by|with|each|per|a|an|off|x|into|times|plus|minus|less|only|total|today|yesterday|tonight|kal|aaj|last|this|is|was|were|paid|spent|so|but|after|before|incl|including|included|twice|thrice|double|the|my|our|ka|ki|ke|ko|se|mein|me|pe|par|wala|wali|wale|hai|tha|thi|tip|tips|gst|tax|vat|discount|cashback|cash|coupon|apiece|ea|pp|both|in)$/;
  const M_FEE = /^(tip|tips|gst|tax|taxes|vat|cess|surcharge|service|delivery|convenience|platform|packing|packaging|handling|booking|fee|fees|charge|charges)$/;
  const M_FEE1 = /^(tip|tips|gst|tax|taxes|vat|cess|surcharge)$/; // a fee word that is clear on its own
  const M_FEE2 = /^(service|delivery|convenience|platform|packing|handling|booking)$/; // needs "fee"/"charge" after it
  const M_DISC = /^(off|discount|disc|cashback|coupon|voucher|promo|rebate|waiver|saving|savings)$/;
  const M_PER = /^(person|head|pax|piece|pc|item|ticket|plate|unit|night|day|kg|one|month|week|hour|hr|class|session|ride|seat|room|guest|adult|kid|child|bottle|box|pack|cup|glass|portion|serving|game|entry|pass|lesson|visit)$/;
  const M_PERQ = /^(dozen|litre|liter|ltr|kilo|gram|gm)$/; // 1.22: measures a price can be "per" (not in M_PER: "2 dozen eggs" stays a count)
  const M_JUSTUNIT = /^(people|persons?|pax|heads?|nights?|days?|units?|pcs|pieces?|kgs?|hours?|hrs?|months?|weeks?|years?|guests?|adults?|kids?|children|members?|times)$/;
  const M_STOP = /^(and|aur|also|then|phir|or|at|for|on|in|to|from|via|by|with|each|per|plus|minus|less|into|times|x|split|between|among|the|a|an|is|was|i|we|me|my|our|paid|spent|got|after|incl|including|included|off|ka|ki|ke|ko|se|mein|pe|par)$/;
  const M_SPLITTY = /\b(split|ways|each of us|we each|everyone|everybody|all of us|my share|our share|each paid|each person paid|per head share)\b/;
  const mRound = v => Math.round(v * 100) / 100;
  const mFmt = v => String(mRound(v));
  const isS = (t, v) => !!t && t.k === 's' && (v === undefined || (Array.isArray(v) ? v.includes(t.v) : t.v === v));
  const isW = (t, re) => !!t && t.k === 'w' && (typeof re === 'string' ? t.v === re : re.test(t.v));

  // Read the numbers in a note, with their currency and what they stand for. Works on the text as typed (same positions).
  function mRead(raw) {
    const low = raw.toLowerCase();
    if (low.length !== raw.length || !/\d/.test(low)) return null;
    const T = []; const re = /(\d+(?:[.,]\d+)*)|([a-z\u0900-\u097F]+)|(\s+)|([^\sa-z\u0900-\u097F\d])/g; let m; // 1.22: a Devanagari word is a word ("दूध 60 और ब्रेड 40")
    while ((m = re.exec(low))) { if (m[3]) { if (T.length) T[T.length - 1].sp = 1; continue; } T.push({ k: m[1] ? 'n' : m[2] ? 'w' : 's', v: m[0], s: m.index, e: re.lastIndex, sp: 0 }); }
    const seq = [];
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (t.k !== 'n') { seq.push(t); continue; }
      const c = t.v.replace(/,/g, '');
      if (!(/^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(t.v) || /^\d+(\.\d+)?$/.test(t.v))) { seq.push({ k: 'x', v: t.v, s: t.s, e: t.e, sp: t.sp }); continue; }
      const a = { k: 'A', v: parseFloat(c), s: t.s, e: t.e, sp: t.sp, int: /^\d+$/.test(c), digits: c.replace(/\D/g, '').length, cur: null, mk: '', mkPre: false, pct: false, scale: 0, nm: null };
      const L = seq[seq.length - 1], L2 = seq[seq.length - 2];
      if (isS(L) && M_SYM[L.v]) {
        seq.pop(); a.cur = M_SYM[L.v]; a.s = L.s;
        const W = seq[seq.length - 1];
        if (L.v === '$' && isW(W, /./) && M_DOLLAR[W.v] && W.e === L.s) { seq.pop(); a.cur = M_DOLLAR[W.v]; a.s = W.s; }
        a.mkPre = true;
      } else if (isW(L, /./) && M_PRE[L.v]) { seq.pop(); a.cur = M_PRE[L.v]; a.s = L.s; a.mkPre = true; }
      else if (isS(L, '.') && isW(L2, 'rs') && L2.e === L.s) { seq.pop(); seq.pop(); a.cur = 'INR'; a.s = L2.s; a.mkPre = true; }
      if (a.mkPre) a.mk = raw.slice(a.s, t.s).trim();
      let j = i + 1;
      if (isW(T[j], /./) && M_SCALE[T[j].v] !== undefined) { a.v *= M_SCALE[T[j].v]; a.scale = M_SCALE[T[j].v]; a.sw = T[j].v; a.e = T[j].e; a.sp = T[j].sp; j++; }
      if (isS(T[j], '%') || isW(T[j], /^(percent|pct)$/)) { a.pct = true; a.e = T[j].e; a.sp = T[j].sp; j++; }
      else if (isW(T[j], 'per') && isW(T[j + 1], 'cent')) { a.pct = true; a.e = T[j + 1].e; a.sp = T[j + 1].sp; j += 2; }
      else if (mCur2(T, j)) { const [code, n2] = mCur2(T, j), z = T[j + n2 - 1]; if (!a.cur) { a.cur = code; a.mk = raw.slice(T[j].s, z.e); a.mkPre = false; } a.e = z.e; a.sp = z.sp; j += n2; } // 1.19: "5 Singapore dollars"
      else if (((isW(T[j], /./) && M_SUF[T[j].v]) || (isS(T[j]) && M_SYM[T[j].v])) && !(T[j + 1] && T[j + 1].k === 'n' && (T[j].k === 's' || M_PRE[T[j].v]))) {
        const code = T[j].k === 's' ? M_SYM[T[j].v] : M_SUF[T[j].v];
        if (!a.cur) { a.cur = code; a.mk = raw.slice(T[j].s, T[j].e); a.mkPre = false; }
        a.e = T[j].e; a.sp = T[j].sp; j++;
      }
      i = j - 1; seq.push(a);
    }
    // what each number is: money, or a date, time, count, id...
    for (let j = 0; j < seq.length; j++) {
      const a = seq[j]; if (a.k !== 'A') continue;
      const p = seq[j - 1], p2 = seq[j - 2], n = seq[j + 1], n2 = seq[j + 2];
      let nm = null;
      if (a.pct) nm = 'pct';
      else if (a.digits >= 10 && !a.cur) nm = 'id';
      else if ((isS(n, ['/', ':', '.', '-']) && n.s === a.e && n2 && (n2.k === 'A' || n2.k === 'x') && n2.s === n.e) || (isS(p, ['/', ':', '.', '-']) && p.e === a.s && p2 && (p2.k === 'A' || p2.k === 'x') && p2.e === p.s)) nm = 'date';
      else if (a.cur || a.scale) nm = null;
      else if (isW(n, /^(st|nd|rd|th)$/) && n.s === a.e) nm = 'date';
      else if ((isW(p, /^(on|dated)$/) || (isW(p, 'the') && isW(p2, 'on'))) && a.int && a.v <= 31 && !(isW(n, /./) && !isW(n, M_MONTH))) nm = 'date';
      else if ((isW(n, M_MONTH) && a.int && a.v <= 31) || (isW(p, M_MONTH) && a.int && (a.v <= 31 || (a.v >= 1990 && a.v <= 2100)))) nm = 'date';
      else if (isW(p, /^(pnr|gate|platform|terminal|no|number|flight|bus|route|seat|row|table|booth)$/) && a.int && !(a.v >= 50 && isW(p, /^(bus|flight|seat|table)$/))) nm = 'id';
      else if (isS(p, '#')) nm = 'id';
      else if (isW(p, /^(between|among|amongst|into|in)$/) && isW(p2, /^(split|it)$/)) nm = 'count';
      else if (isW(n, M_UNIT)) nm = 'count';
      else if (isW(n, 'of') && isW(n2, /^(us|them|you)$/)) nm = 'count';
      else if (a.int && a.v <= 20 && isW(n, /./) && !(isW(p, /./) && p.v === n.v) && !M_FOLLOW.test(n.v) && !M_DISC.test(n.v) && !M_FEE.test(n.v) && !M_PER.test(n.v)) nm = 'count';
      a.nm = nm;
    }
    // "dinner for 2 and drinks 1500": next to a much bigger amount, a small "for 2" is how many people
    const top = Math.max(0, ...seq.filter(t => t.k === 'A' && !t.nm).map(t => t.v));
    seq.forEach((a, j) => { if (a.k === 'A' && !a.nm && a.int && !a.cur && !a.scale && a.v <= 12 && isW(seq[j - 1], 'for') && top >= a.v * 10) a.nm = 'count'; });
    return seq;
  }
  const mMoney = a => !!a && a.k === 'A' && !a.used && !a.nm;
  function mOp(seq, j) {
    const t = seq[j]; if (!t) return null;
    if (t.k === 's') {
      if (t.v === '+') return { op: '+', n: 1 };
      if (t.v === '−') return { op: '-', n: 1 };
      if (t.v === '×' || t.v === '*') return { op: '*', n: 1 };
      if (t.v === '-' || t.v === '–' || t.v === '—') return { op: '-', n: 1, dash: true };
      return null;
    }
    if (t.k !== 'w') return null;
    if (t.v === 'plus') return { op: '+', n: 1 };
    if (t.v === 'minus' || t.v === 'less') return { op: '-', n: 1 };
    if (t.v === 'x' || t.v === 'times' || (t.v === 'into' && !seq.noInto)) return { op: '*', n: 1, word: true };
    if (t.v === 'multiplied' && isW(seq[j + 1], 'by')) return { op: '*', n: 2, word: true };
    return null;
  }
  // "300 + 200", "(300+200) x 2", "500 - 10% discount", "coffee 300 + cake 200": a sum with signs
  function mChain(seq, j0, dashes) {
    let j = j0, ops = 0; const keep = [];
    const bad = a => a.nm && a.nm !== 'count' && a.nm !== 'pct';
    function operand() {
      const t = seq[j];
      if (isS(t, '(')) {
        const save = j; j++;
        const x = expr();
        if (x && isS(seq[j], ')')) { j++; return { t: 'par', x }; }
        j = save; return null;
      }
      if (t && t.k === 'A' && !t.used && !bad(t)) { j++; return { t: 'n', a: t }; }
      return null;
    }
    const plain = x => x.t === 'n' ? x.a : null;
    function term() {
      let l = operand(); if (!l) return null;
      for (;;) {
        const o = mOp(seq, j); if (!o || o.op !== '*') break;
        const save = j; j += o.n;
        const r = operand();
        const la = plain(l), ra = r && plain(r);
        if (!r || (la && la.pct) || (ra && ra.pct) || (la && ra && la.nm && ra.nm)) { j = save; break; }
        l = { t: '*', l, r }; ops++;
      }
      return l;
    }
    function expr() {
      let l = term(); if (!l) return null;
      for (;;) {
        const save = j;
        const o = mOp(seq, j); if (!o || o.op === '*') break;
        if (o.dash && !(dashes === 1 && seq[j - 1] && seq[j - 1].sp && seq[j].sp)) break;
        j += o.n;
        const kept = [];
        while (isW(seq[j], /^(a|an|the)$/)) j++;
        if (o.op === '+') {
          if (isW(seq[j], M_FEE)) { while (isW(seq[j], M_FEE)) j++; if (isW(seq[j], 'of')) j++; }
          else { const k0 = j; while (isW(seq[j], /./) && !M_STOP.test(seq[j].v) && !M_DISC.test(seq[j].v) && !M_SUF[seq[j].v] && j - k0 < 3) j++; if (j > k0) { if (seq.splitNamed) { j = save; break; } kept.push([seq[k0].s, seq[j - 1].e]); } }
        } else if (isW(seq[j], M_DISC)) { while (isW(seq[j], M_DISC)) j++; if (isW(seq[j], 'of')) j++; }
        const r = term();
        const ra = r && plain(r), la = plain(l);
        // both sides of a + or − must be money; "−" from a dash only when it's clearly a sum: "500 - 50"
        if (!r || (ra && ra.nm && ra.nm !== 'pct') || (la && la.nm) || (o.dash && !(ra && la && (ra.pct ? ra.v < 100 : ra.v < la.v)))) { j = save; break; }
        if (o.op === '+') { if (isW(seq[j], M_FEE)) while (isW(seq[j], M_FEE)) j++; }
        else if (isW(seq[j], M_DISC) || (isW(seq[j], 'cash') && isW(seq[j + 1], 'back'))) { while (isW(seq[j], M_DISC) || isW(seq[j], /^(cash|back)$/)) j++; }
        keep.push(...kept);
        l = { t: o.op, l, r }; ops++;
      }
      return l;
    }
    const x = expr();
    if (!x || !ops) return null;
    return { x, j1: j - 1, keep };
  }
  function mEval(x) {
    if (x.t === 'n') return x.a.pct ? NaN : x.a.v;
    if (x.t === 'par') return mEval(x.x);
    if (x.t === '*') return mEval(x.l) * mEval(x.r);
    const l = mEval(x.l);
    const r = x.r.t === 'n' && x.r.a.pct ? l * x.r.a.v / 100 : mEval(x.r);
    return x.t === '+' ? l + r : l - r;
  }
  function mStr(x) {
    if (x.t === 'n') return mFmt(x.a.v) + (x.a.pct ? '%' : '');
    if (x.t === 'par') return '(' + mStr(x.x) + ')';
    return mStr(x.l) + (x.t === '+' ? ' + ' : x.t === '-' ? ' − ' : ' × ') + mStr(x.r);
  }
  function mLeaves(x, out) { out = out || []; if (x.t === 'n') out.push(x.a); else if (x.t === 'par') mLeaves(x.x, out); else { mLeaves(x.l, out); mLeaves(x.r, out); } return out; }
  // one currency for a sum, or false when it mixes two ("INR 300 + SGD 20")
  function mCur(list) {
    let code = null;
    for (const a of list) {
      if (!a || !a.cur) continue;
      if (!code || code === '$') code = code === '$' && a.cur !== '$' && !/D$/.test(a.cur) ? false : (code === '$' ? a.cur : a.cur);
      else if (a.cur !== code && !(a.cur === '$' && /D$/.test(code))) return false;
      if (code === false) return false;
    }
    return code;
  }
  const mMark = list => list.find(a => a && a.mk) || null;
  function mTok(v, mark) {
    const n = mFmt(v);
    if (!mark) return n;
    return mark.mkPre ? mark.mk + (/[a-z.]$/i.test(mark.mk) ? ' ' : '') + n : n + ' ' + mark.mk;
  }
  // every sum, product and "each" in a note; returns the groups found and the note with each group written as its total
  function mathScan(raw, splitNamed) {
    raw = String(raw || '');
    const seq = mRead(raw); if (!seq) return null;
    seq.noInto = /\b(split|divide|divided|share|shared|cut)\b/i.test(raw); // "split 600 into 3" is not 1800
    seq.splitNamed = !!splitNamed; // 1.18: when cutting a note into entries, "coffee 200 plus cab 300" is two things said with plus
    const groups = [];
    const dashes = seq.filter(t => isS(t, ['-', '–', '—']) && t.sp && seq[seq.indexOf(t) - 1] && seq[seq.indexOf(t) - 1].sp).length;
    const take = (j0, j1) => { for (let k = j0; k <= j1; k++) seq[k].used = 1; };
    const add = g => { if (!(g.v > 0) || !isFinite(g.v)) return false; g.v = mRound(g.v); groups.push(g); return true; };
    const outerMark = j => { const p = seq[j - 1]; return p && ((isS(p) && M_SYM[p.v]) || (isW(p, /./) && M_PRE[p.v])) ? { cur: p.k === 's' ? M_SYM[p.v] : M_PRE[p.v] } : null; };
    // 0. one number said in parts, not a sum: "1 lakh 20 thousand", "2 thousand and 500" (math stays empty)
    for (let j = 0; j < seq.length; j++) {
      const a = seq[j]; if (!a || a.k !== 'A' || a.used || a.pct || !(a.scale >= 1000) || a.sw === 'k') continue;
      let k = j + 1; if (isW(seq[k], 'and')) k++;
      const b = seq[k]; if (!b || b.k !== 'A' || b.used || b.pct || (a.cur && b.cur && a.cur !== b.cur)) continue;
      if (!(b.v < a.scale) || (b.scale ? !(b.scale < a.scale) : b.nm || !b.int)) continue;
      const v = a.v + b.v;
      if (add({ s: a.s, e: b.e, j0: j, j1: k, v, math: null, cur: a.cur || b.cur || null, edits: [[a.s, b.e, mTok(v, mMark([a, b]))]] })) take(j, k);
    }
    // 1. signs and brackets
    for (let j = 0; j < seq.length; j++) {
      const t = seq[j];
      if (t.used || !(t.k === 'A' || isS(t, '('))) continue;
      const c = mChain(seq, j, dashes); if (!c) continue;
      let j1 = c.j1; const leaves = mLeaves(c.x);
      const om = isS(t, '(') ? outerMark(j) : null;
      const cur = mCur(leaves.concat(om ? [om] : [])); if (cur === false) continue;
      let v = mEval(c.x);
      if (isS(seq[j1 + 1], '=') && seq[j1 + 2] && seq[j1 + 2].k === 'A') { if (Math.abs(seq[j1 + 2].v - v) > 0.01) continue; j1 += 2; }
      if (seq[j1 + 1] && seq[j1 + 1].k === 'A' && !seq[j1 + 1].nm) continue; // "+65 9123 4567" is a phone number
      const mark = om ? null : mMark(leaves);
      const txt = mTok(v, mark);
      const before = seq[j - 1];
      const keepTxt = c.keep.map(k => raw.slice(k[0], k[1]));
      const glue = keepTxt.length ? (isW(before, /./) && !M_STOP.test(before.v) && !M_PRE[before.v] ? ' & ' : ' ') + keepTxt[0] + (keepTxt.length > 1 ? ', ' + keepTxt.slice(1).join(', ') : '') : '';
      if (add({ s: seq[j].s, e: seq[j1].e, j0: j, j1, v, math: mStr(c.x.t === 'par' ? c.x.x : c.x), cur: cur || null, edits: [[seq[j].s, seq[j1].e, txt + glue]] })) take(j, j1);
    }
    const splitty = M_SPLITTY.test(raw.toLowerCase());
    const qtyAt = j => { const t = seq[j]; if (!t || t.used) return null; if (t.k === 'A' && t.int && !t.cur && !t.scale && !t.pct && t.v >= 1 && t.v <= 99 && t.nm !== 'date' && t.nm !== 'id') return t.v; if (isW(t, /./) && M_NUMW[t.v]) return M_NUMW[t.v]; if (isW(t, /^(twice|thrice)$/) && perAt(j + 2)) return t.v === 'twice' ? 2 : 3; return null; }; // 1.22: "coffee twice 150 each"
    const perAt = j => {
      const t = seq[j], n = seq[j + 1];
      if (isW(t, /^(each|apiece|ea|pp)$/)) return 1;
      if (isW(t, 'per') && isW(n, M_PER)) return 2;
      if (isW(t, /^(per|a|an)$/) && isW(n, M_PERQ)) return 2; // 1.22: "84 per dozen", "105 a litre"
      if (isW(t, /^(a|an)$/) && isW(n, M_PER) && n.v !== 'one') return 2;
      if (isS(t, '/') && isW(n, M_PER) && n.s === t.e) return 2;
      return 0;
    };
    const items = (j, max) => { const k0 = j; while (isW(seq[j], /./) && !seq[j].used && !M_STOP.test(seq[j].v) && !M_NUMW[seq[j].v] && !M_FEE1.test(seq[j].v) && !M_DISC.test(seq[j].v) && j - k0 < max) j++; return j; };
    const keepItems = (j0, j1) => seq.slice(j0, j1).filter(t => !M_JUSTUNIT.test(t.v)).map(t => raw.slice(t.s, t.e)).join(' ');
    // 2. "2 coffees at 150 each", "3 nights at 3000 a night", "150 per person for 4", "150 each x 3", "2 @ 150"
    if (!splitty) for (let j = 0; j < seq.length; j++) {
      const q = qtyAt(j);
      if (q != null) {
        // count first
        const i1 = items(j + 1, 4); let k = i1; let sep = null;
        if (isW(seq[k], /^(at|for)$/) || isS(seq[k], ['@', ',', ':', '-', '=', '×', '*']) || isW(seq[k], 'x')) { sep = seq[k].v; k++; }
        const pr = seq[k];
        if (mMoney(pr)) {
          const pl = perAt(k + 1);
          if (pl || sep === '@' || sep === 'x' || sep === '×' || sep === '*' || (sep === 'at' && i1 === j + 2 && isW(seq[j + 1], /^(litres?|liters?|ltrs?|l|kgs?|kilos?|dozen)$/))) { // 1.22: "5 litres at 105" is 105 a litre
            const end = k + pl; const v = q * pr.v;
            const txt = mTok(v, pr.mk ? pr : null); const kept = keepItems(j + 1, i1);
            if (add({ s: seq[j].s, e: seq[end].e, j0: j, j1: end, v, math: mFmt(q) + ' × ' + mFmt(pr.v), cur: pr.cur, edits: [[seq[j].s, seq[end].e, txt + (kept ? ' ' + kept : '')]] })) take(j, end);
            continue;
          }
        }
      }
      // price first
      const pr = seq[j];
      if (mMoney(pr)) {
        const pl = perAt(j + 1); if (!pl) continue;
        let k = j + 1 + pl;
        if (isS(seq[k], ',')) k++;
        if (isW(seq[k], /^(for|x|into|times)$/) || isS(seq[k], ['×', '*'])) k++;
        if (isW(seq[k - 1], 'for') && pl === 1) { // 1.22: "tickets 250 each for me and asha": one each for every one named, you included
          let n = 0, me = false, i = k;
          for (;;) { const w = seq[i]; if (!isW(w, /./) || (M_STOP.test(w.v) && !/^(me|i)$/.test(w.v)) || M_FEE.test(w.v) || M_DISC.test(w.v)) break; n++; if (/^(me|i|myself)$/.test(w.v)) me = true; i++; if (isS(seq[i], ',') || isW(seq[i], 'and')) { i++; continue; } break; }
          if (me && n >= 2 && n <= 12) { const end = i - 1, v = n * pr.v; if (add({ s: pr.s, e: seq[end].e, j0: j, j1: end, v, math: mFmt(n) + ' × ' + mFmt(pr.v), cur: pr.cur, edits: [[pr.s, seq[k - 1].e, mTok(v, pr.mk ? pr : null) + ' for']] })) take(j, k - 1); continue; }
        }
        const q2 = qtyAt(k); if (q2 == null) continue;
        const i1 = items(k + 1, 3);
        const v = q2 * pr.v; const txt = mTok(v, pr.mk ? pr : null); const kept = keepItems(k + 1, i1);
        if (add({ s: pr.s, e: seq[i1 - 1].e, j0: j, j1: i1 - 1, v, math: mFmt(q2) + ' × ' + mFmt(pr.v), cur: pr.cur, edits: [[pr.s, seq[i1 - 1].e, txt + (kept ? ' ' + kept : '')]] })) take(j, i1 - 1);
      }
    }
    // 3. "300 twice", "300 2 baar", "charged twice", "double charged"
    const MULT = { twice: 2, thrice: 3, double: 2 };
    const multAt = j => {
      const t = seq[j], n = seq[j + 1];
      if (isW(t, /^(twice|thrice)$/)) return [MULT[t.v], 1];
      if (isW(t, 'double') && (!n || isS(n) || isW(n, /^(charged|charge|payment|deducted|debited|and|at|on|in|for|by|from|today|yesterday)$/))) return [2, 1];
      if (((t && t.k === 'A' && t.int && t.v >= 2 && t.v <= 10 && !t.cur && !t.scale) || isW(t, /^(two|three|four|five|do|teen|char)$/)) && isW(n, /^(times|baar)$/)) {
        const v = t.k === 'A' ? t.v : { two: 2, three: 3, four: 4, five: 5, do: 2, teen: 3, char: 4 }[t.v];
        if (n.v === 'times' && /^(do|teen|char)$/.test(t.v)) return null;
        return [v, 2];
      }
      return null;
    };
    const often = j => isW(seq[j], /^(a|an|per|every|each|daily|weekly|monthly|yearly)$/) && (isW(seq[j + 1], /^(day|week|month|year|night|time)$/) || /^(daily|weekly|monthly|yearly)$/.test(seq[j].v));
    for (let j = 0; j < seq.length; j++) {
      const pr = seq[j]; if (!mMoney(pr)) continue;
      const mu = multAt(j + 1); if (!mu || often(j + 1 + mu[1])) continue;
      let end = j + mu[1]; const v = pr.v * mu[0];
      if (isW(seq[end + 1], /^(charged|charge|debited|deducted|billed)$/)) end++; // "300 double charged
      if (add({ s: pr.s, e: seq[end].e, j0: j, j1: end, v, math: mFmt(pr.v) + ' × ' + mu[0], cur: pr.cur, edits: [[pr.s, seq[end].e, mTok(v, pr.mk ? pr : null)]] })) take(j, end);
    }
    {
      const free = seq.filter(mMoney);
      const low = raw.toLowerCase();
      const ph = /\b(?:double|twice)[ -]?(?:charged|charge|debited|deducted|billed)\b|\b(?:charged|debited|deducted|billed|paid|swiped|cut|kat|kata|kate|kaate)(?: me| us| it)? (twice|thrice|double|two times|three times|2 times|3 times|2 baar|do baar|3 baar|teen baar)\b|\b(?:2|do|two|3|teen|three) baar\b/.exec(low);
      if (ph && free.length === 1 && !groups.length && !/\b(?:ek|har|is|pichli|agli|kitni|kai) baar\b/.test(low)) {
        const w = ph[0]; const n = /thrice|three|3|teen/.test(w) ? 3 : 2; const pr = free[0];
        if (!often(seq.findIndex(t => t.s >= ph.index + w.length))) {
          const v = pr.v * n;
          if (add({ s: Math.min(pr.s, ph.index), e: Math.max(pr.e, ph.index + w.length), j0: seq.indexOf(pr), j1: seq.indexOf(pr), v, math: mFmt(pr.v) + ' × ' + n, cur: pr.cur, edits: [[pr.s, pr.e, mTok(v, pr.mk ? pr : null)], [ph.index, ph.index + w.length, '']] })) pr.used = 1;
        }
      }
    }
    // 4. discounts, cashback, tips and taxes said in words: "500 with 50 off", "2000, 10% off", "50 off on 500",
    //    "dinner 3000 with 300 tip", "500 with 18% gst", "dinner 3000 tip 300". "incl." / "including" means it's already in.
    const incl = j => isW(seq[j], /^(incl|including|inclusive|inc|included)$/);
    const offAt = j => { let k = j; while (isW(seq[k], M_DISC) || (isW(seq[k], 'cash') && isW(seq[k + 1], 'back')) || (isW(seq[k], 'back') && isW(seq[k - 1], 'cash'))) k++; return k - j; };
    const feeAt0 = j => { const t = seq[j], n = seq[j + 1]; if (isW(t, M_FEE1)) return isW(n, /^(fee|fees|charge|charges)$/) ? 2 : 1; if (isW(t, M_FEE2) && isW(n, /^(fee|fees|charge|charges)$/)) return 2; if (isW(t, 'service') && isW(n, 'tax')) return 2; return 0; };
    // "500 tax refund", "200 gst back", "40 delivery charges returned": money coming back, not an add-on
    const feeAt = j => { const c = feeAt0(j); return c && isW(seq[j + c], /^(refund|refunds|refunded|back|return|returned|reversed|reversal|cashback|wapas|vapas)$/) ? 0 : c; };
    for (let j = 0; j < seq.length; j++) {
      const pr = seq[j]; if (!mMoney(pr)) continue;
      let k = j + 1; if (isS(seq[k], ',')) k++;
      const but = isW(seq[k], 'but') && isW(seq[k + 1], /^(got|getting|with)$/); if (but) k++; // 1.22: "shoes for 2000 but got 500 discount"
      const conn = isW(seq[k], /^(with|after|got|getting|plus|and|aur)$/) ? seq[k].v : null; if (conn) k++; // "and 50 tip": an add-on, not another entry
      if (conn === 'after' && isW(seq[j - 1], /^(was|is|to|came|final|total|bill|became|paid|charged|cost|costs)$/)) continue; // "came to 2,340 after the 200 discount": already taken off
      while (isW(seq[k], /^(a|an|the)$/)) k++;
      const am = seq[k];
      let off = null, fee = null, end = -1;
      if (am && am.k === 'A' && !am.used && (am.nm === null || am.nm === 'pct')) {
        const d1 = offAt(k + 1), f1 = feeAt(k + 1);
        if (d1 && conn !== 'plus') { off = am; end = k + d1; }
        else if (f1 && conn !== 'after' && conn !== 'got' && conn !== 'getting' && !incl(k + 1 + f1) && !incl(j + 1)) { fee = am; end = k + f1; }
      } else {
        const d0 = offAt(k), f0 = feeAt(k);
        let kk = k + (d0 || f0); if (isW(seq[kk], 'of')) kk++;
        else if (f0 && isW(seq[kk], /^(was|is|came)$/)) { kk++; if (isW(seq[kk], 'to')) kk++; } // 1.22: "dinner 2400, tip was 200"
        const a2 = seq[kk];
        if (a2 && a2.k === 'A' && !a2.used && (a2.nm === null || a2.nm === 'pct')) {
          if (d0 && conn && conn !== 'plus') { off = a2; end = kk; }
          else if (f0 && conn !== 'after' && conn !== 'got' && !incl(kk + 1) && !incl(j + 1)) { fee = a2; end = kk; }
        }
      }
      const x = off || fee; if (!x || (but && !off)) continue;
      const part = x.pct ? pr.v * x.v / 100 : x.v;
      if (off && !(part < pr.v)) continue;
      if (mCur([pr, x]) === false) continue;
      const v = off ? pr.v - part : pr.v + part;
      const math = mFmt(pr.v) + (off ? ' − ' : ' + ') + mFmt(x.v) + (x.pct ? '%' : '');
      if (add({ s: pr.s, e: seq[end].e, j0: j, j1: end, v, math, fee: !!fee, cur: mCur([pr, x]) || null, edits: [[pr.s, seq[end].e, mTok(v, mMark([pr, x]))]] })) take(j, end);
    }
    for (let j = 0; j < seq.length; j++) {
      // "50 off on 500", "10% off on 2000", "50 cashback on 500"
      const x = seq[j]; if (!x || x.k !== 'A' || x.used || !(x.nm === null || x.nm === 'pct')) continue;
      const d1 = offAt(j + 1), f1 = d1 ? 0 : feeAt(j + 1); if (!d1 && !f1) continue;
      let k = j + 1 + (d1 || f1); if (!isW(seq[k], /^(on|of|from)$/) || (f1 && seq[k].v === 'from')) continue; k++;
      while (isW(seq[k], /^(a|an|the)$/)) k++;
      const pr = seq[k]; if (!mMoney(pr)) continue;
      const part = x.pct ? pr.v * x.v / 100 : x.v; if ((d1 && !(part < pr.v)) || mCur([pr, x]) === false) continue;
      const v = d1 ? pr.v - part : pr.v + part;
      if (add({ s: x.s, e: pr.e, j0: j, j1: k, v, math: mFmt(pr.v) + (d1 ? ' − ' : ' + ') + mFmt(x.v) + (x.pct ? '%' : ''), fee: !d1, cur: mCur([pr, x]) || null, edits: [[x.s, pr.e, mTok(v, mMark([pr, x]))]] })) take(j, k);
    }
    if (!groups.length) return { seq, groups, text: raw };
    groups.sort((a, b) => a.s - b.s);
    let text = raw;
    const edits = [].concat(...groups.map(g => g.edits)).sort((a, b) => b[0] - a[0]);
    for (const [s, e, t] of edits) text = text.slice(0, s) + (t ? ' ' + t + ' ' : ' ') + text.slice(e);
    text = text.replace(/\(\s*\)/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/\s+/g, ' ').trim();
    return { seq, groups, text };
  }

  // several amounts joined by "and" / "aur" / "&" / commas: one note per amount, with what they share (where, when, which currency)
  const M_SEP = /^(and|aur|also|then|phir|fir|afterwards|later|so|along)$/;
  const M_SHARE = /^(at|in|from|via|during|using|through|yesterday|today|tonight|kal|aaj|last|this)$/;
  const LIST_LEAD = /^(an|n|then|after|that|phir|fir|also)$/; // "coffee 200 an cab 300" ("and" misheard), "coffee 200 after that cab 300"
  const LIST_FIX = /^(no|nope|sorry|actually|wait|oops|nahi|nahin|correction)$/; // 1.22: a correction said between two amounts
  const LIST_NOT = /^(no|not|nope|sorry|actually|wait|oops|nahi|nahin|mean|meant|rather|correction|instead|than|but|or|x|times|into|minus|less|per|each|ka|ki|ke|se|ko|ne|of|out|till|until|upto|till|every|month|months|week|weeks|year|years|day|days|night|nights|time|times|baar|liye|wala|wali|wale|hai|tha|thi|left|remaining|balance)$/;
  function splitParts(raw, scan) {
    const S = scan || mathScan(raw, true); if (!S) return null;
    const { seq, groups } = S;
    const units = groups.map(g => ({ j0: g.j0, j1: g.j1, s: g.s, e: g.e, v: g.v, cur: g.cur, mark: null, g }));
    seq.forEach((t, j) => { if (t.k === 'A' && !t.used && !t.nm) units.push({ j0: j, j1: j, s: t.s, e: t.e, v: t.v, cur: t.cur, mark: t.mk ? t : null }); });
    units.sort((a, b) => a.s - b.s);
    if (units.length < 2) return null;
    if (isW(seq[units[0].j0 - 1], /^(between|from)$/)) return null; // "between 300 and 400" is a range
    const cuts = []; let words = 0;
    const isSep = t => isW(t, M_SEP) || isW(t, 'plus') || isS(t, [',', '&', ';', '.', '!', '?', '+']);
    for (let u = 0; u < units.length - 1; u++) {
      let k = units[u].j1 + 1; const stop = units[u + 1].j0;
      // right after the amount: cut there ("coffee 300 and cake and cookies 200"); otherwise at the last one ("300 at Marks and Spencer and 200 at Zara")
      let k2 = -1;
      if (!isSep(seq[k])) {
        k = stop - 1; while (k > units[u].j1 && !isSep(seq[k])) k--;
        if (k <= units[u].j1) {
          // 1.22: "movie 600 popcorn 300", "coffee 200 an cab 300": a thing and its amount said again with no "and" or comma.
          // Only words in between, naming the next thing (not "to", "or", "per", a fee, a discount, a currency or a correction)
          const gap = seq.slice(units[u].j1 + 1, stop);
          let g0 = 0; while (g0 < gap.length && isW(gap[g0], LIST_LEAD) && !(g0 === 0 && gap.length === 1)) g0++;
          const rest = gap.slice(g0);
          // 1.22: "cab 200 no sorry cab 250", "dinner 500 sorry dinner 600", "cab 200 i mean auto 250": a correction starts the next piece (parseMany drops the one it corrects)
          if (gap.length > 1 && gap.every(t => t.k === 'w') && (isW(gap[0], LIST_FIX) || (isW(gap[0], /^(i|or|oh)$/) && isW(gap[1], /^(mean|meant|rather|wait|no|sorry)$/)))) { cuts.push([units[u].j1 + 1, units[u].j1 + 1]); continue; }
          if (!(rest.length && gap.every(t => t.k === 'w') && rest.every(t => !M_STOP.test(t.v) && !M_FEE.test(t.v) && !M_DISC.test(t.v) && !Object.prototype.hasOwnProperty.call(M_SUF, t.v) && !LIST_NOT.test(t.v)))) return null;
          k = units[u].j1 + 1; k2 = k + g0;
        }
        else while (isSep(seq[k - 1]) && k - 1 > units[u].j1) k--;
      }
      if (k2 < 0) { k2 = k; while (k2 < stop && isSep(seq[k2])) k2++; }
      if (seq.slice(k, k2).some(t => t.k === 'w' || t.v === '&')) words++;
      cuts.push([k, k2]);
    }
    // segments as typed
    const segs = units.map((u, i) => {
      const a = i ? cuts[i - 1][1] : 0, b = i < cuts.length ? cuts[i][0] - 1 : seq.length - 1;
      return { u, a, b, s: i ? seq[a] && seq[a].s : 0, e: i < cuts.length ? seq[cuts[i][0]].s : raw.length };
    });
    const own = (a, b) => seq.slice(a, b + 1).some(t => t.k === 'w' && !t.used && !M_STOP.test(t.v) && (!VERBS.has(t.v) || /^(recharge|recharged|renew|renewed)$/.test(t.v)) && !FILLER.has(t.v) && !CONNECT.has(t.v) && !M_SUF[t.v] && !/^(another|again|more|one|today|yesterday|tonight|kal|aaj|total|only|rupees|bucks)$/.test(t.v));
    // what comes after the last amount is shared when the earlier ones have nothing after them ("coffee 300 and cake 200 at Costa")
    const K = segs.length - 1, last = segs[K];
    let tailFrom = -1;
    // 1.19: a full stop between entries ends the sentence: "Rent 25000. Dinner 3000 in Bangkok." keeps Bangkok with the dinner
    const sentence = cuts.some(c => /[.!?](?:\s|$)/.test(raw.slice(seq[c[0]].s, seq[c[1] - 1].e + 1)));
    if (sentence) { /* nothing is shared across sentences */ }
    else if (segs.slice(0, K).every(sg => !seq.slice(sg.u.j1 + 1, sg.b + 1).some(t => t.k === 'w'))) {
      // ...when it starts with "at / for / on / yesterday..." or ends like "costa mein"; "300 and 50 tip": the tip is the second one's
      const tw = seq.slice(last.u.j1 + 1, last.b + 1).filter(t => t.k === 'w');
      // "at Costa", "yesterday" fit every amount; "for medicines" only when the others say nothing ("300 and 200 for lunch", not "gave mom 2000 and 500 for medicines")
      const bare = segs.slice(0, K).every(sg => !own(sg.a, sg.b));
      const endW = tw.length ? tw[tw.length - 1].v : '';
      // 1.19: "coffee 200 and took 2000 from ATM": where the money came from belongs to the entry that says it
      // ...only when that entry has its own money-moving verb and the others don't ("withdrew 2000 and 3000 from ATM" shares it),
      // and a savings product ("in FD", "in PPF") never goes onto spending the others named
      const MOVE = /^(took|take|taken|withdrew|withdraw|withdrawn|nikala|nikale|nikali|moved|move|transferred|transfer|added|add|topped|top|deposited|deposit|sent|put|invested|loaded|load)$/;
      const leadV = sg => seq.slice(sg.a, sg.u.j0).some(t => t.k === 'w' && MOVE.test(t.v));
      const tailTxt = tw.length ? raw.slice(tw[0].s, last.e) : '';
      const srcWord = tw.length && !/^(at|on|near)$/.test(tw[0].v) && /\b(?:in|into|from|to)\s+(?:my\s+|the\s+|an?\s+)?(?:[a-z]+\s+)?(?:atm|fds?|ppf|nps|rd|vpf|ssy|srs|cpf)\b/i.test(tailTxt);
      const flowSeg = sg => { const f = flowOf(raw.slice(sg.s, sg.e)); return !!(f && f.strong && f.kind !== 'other'); };
      const plainTail = !!tailTxt.trim() && /^\s*(?:(?:all\s+)?in\s+)?(?:(?:us\s+|singapore\s+|sg\s+|hong\s+kong\s+|australian\s+|canadian\s+)?dollars?|usd|bucks|sgd|euros?|eur|pounds?|gbp|yen|jpy|baht|thb|aed|dirhams?|ringgit|myr|rupees?|inr|won|krw|rupiah|idr|dong|vnd|francs?|chf|aud|cad|nzd|hkd|lira|yuan|rmb|cny|pesos?|php)?\s*(?:today|yesterday|tonight|this morning|last night|kal|aaj)?\s*$/i.test(tailTxt);
      const source = !plainTail && ((leadV(last) && !segs.slice(0, K).some(leadV) && !!flowOf(raw.slice(last.s, last.e))) || (srcWord && segs.slice(0, K).some(sg => own(sg.a, sg.b))) || segs.slice(0, K).some(flowSeg));
      if (tw.length && !source && !/[,;]/.test(raw.slice(tw[0].s, last.e)) && !tw.some(t => /^(bhej|bheja|bheje|diye|diya|liya|kiya|gave|paid|spent|bought|sent|transferred)$/.test(t.v)) && (M_SHARE.test(tw[0].v) || /^(mein|me|pe|par)$/.test(endW) || (bare && (/^(for|on|to|with|ka|ki|ke)$/.test(tw[0].v) || /^(se|ko|liye)$/.test(endW))))) tailFrom = last.u.j1 + 1;
    }
    else { for (let k = last.u.j1 + 2; k <= last.b; k++) if (isW(seq[k], /^(back|wapas|vapas)$/)) break; else if (isW(seq[k], /^(yesterday|today|tonight|kal|aaj|last|this)$/) || (isW(seq[k], 'on') && isW(seq[k + 1], /^(mon|tues|wednes|thurs|fri|satur|sun)day$/))) { tailFrom = k; break; } }
    const tail = tailFrom >= 0 ? raw.slice(seq[tailFrom].s, last.e).trim() : '';
    if (!words && !segs.every((sg, i) => own(sg.a, i === K && tailFrom >= 0 ? tailFrom - 1 : sg.b) || (i === K && K >= 2 && /\b(total|totals|in all|altogether|overall|kul)\b/i.test(raw.slice(sg.s, sg.e))))) return null; // "300, 200" alone: not sure
    const markOf = u => {
      if (u.mark) return u.mark;
      if (!u.g) return null;
      const m = mMark(seq.slice(u.j0, u.j1 + 1).filter(t => t.k === 'A')); if (m) return m;
      const p = seq[u.j0 - 1]; // "INR (300 + 200)": the INR sits outside the brackets
      return p && ((isS(p) && M_SYM[p.v]) || (isW(p, /./) && M_PRE[p.v])) ? { mk: raw.slice(p.s, p.e), mkPre: true } : null;
    };
    const out = segs.map((sg, i) => {
      const segEnd = i === K && tailFrom >= 0 ? seq[tailFrom].s : sg.e;
      const uTxt = raw.slice(sg.u.s, sg.u.e);
      let unit = uTxt;
      if (!sg.u.cur) { // "INR 300 and 200": the 200 is INR too
        const nu = units.slice(0, i).reverse().concat(units.slice(i + 1)).find(u => markOf(u)), near = nu && markOf(nu);
        // 1.19: an entry with its own words takes the other's money only when the amounts are alike ("taxi 20 dollars and lunch 15", not "rent 25000 and coffee 5 dollars")
        const small = near && /yen|¥|jpy|won|₩|krw|rupiah|idr|\brp\b|dong|₫|vnd|lkr|huf|forint|pkr|npr|riel|khr|kip|lak|kyat|mmk/i.test(near.mk || '');
        const alike = !nu || !(nu.v > 0) || !(sg.u.v > 0) || small || !(sg.u.v >= 10000 && sg.u.v > nu.v * 1000); // only a much bigger unmarked amount stays in your own money ("rent 25000 and coffee 5 dollars")
        if (near && (alike || !own(sg.a, i === K && tailFrom >= 0 ? tailFrom - 1 : sg.b))) unit = near.mkPre ? near.mk + (/[a-z.]$/i.test(near.mk) ? ' ' : '') + uTxt : uTxt + ' ' + near.mk;
      }
      let txt;
      const hasOwn = own(sg.a, i === K && tailFrom >= 0 ? tailFrom - 1 : sg.b);
      if (i > 0 && !hasOwn && !(/\b(back|returned|return|refund|refunded|cashback)\b/i.test(raw.slice(segs[0].s, segs[0].e)) && /\b(paid|spent|bought|ordered|booked|purchased|gave)\b/i.test(raw.slice(sg.s, sg.e)))) { const f = segs[0]; txt = raw.slice(f.s, f.u.s) + unit + raw.slice(f.u.e, f.e); } // "coffee 300 and 200": another coffee
      else txt = raw.slice(sg.s, sg.u.s) + unit + raw.slice(sg.u.e, segEnd);
      if (tail) txt += ' ' + tail;
      return { text: txt.replace(/\s+/g, ' ').replace(/^[\s,;&]+|[\s,;&]+$/g, '').trim(), v: sg.u.v, seg: raw.slice(sg.s, sg.e), sep: i ? raw.slice(seq[cuts[i - 1][0]].s, seq[cuts[i - 1][1] - 1].e) : '' };
    });
    return out;
  }
  // a note can hold several entries: "coffee 300 and cake 200 at Costa" -> two. Anything unclear stays one entry.

  // 1.18: amounts said together that land in the same bucket and sub-bucket are one entry ("Swiggy 450 + Zomato 320",
  // "milk 60, bread 45, eggs 90"); different things stay apart ("coffee 200 plus cab 300"). Another day, person, currency,
  // a trip or a split always stays apart. The pieces are kept on the entry (d.pieces) for "Make it N entries".
  let BRANDS = null;
  function isBrand(w) {
    if (!BRANDS) { BRANDS = new Set(); for (const c in LEX) for (const r in LEX[c]) for (const t of String(LEX[c][r] || '').split('|')) if (t[0] === '*' && !t.includes(' ')) BRANDS.add(norm(t.slice(1)).trim()); }
    return BRANDS.has(norm(String(w || '')).trim());
  }
  // 1.22: a row said as a bill (billAsk) is never joined: each bill said is its own bill
  function groupKey(d) {
    if (!d || d.off || (d.part && d.part.skip) || d.flow || d.flowAsk || d.flowSet || d.billAsk || d.type !== 'expense' || d.splitN || d.split || d.person || !(d.amount > 0) || !d.bucket || d.bucket === 'misc') return null;
    return [d.bucket || '', d.sub || '', d.currency || '', d.date || '', d.tripTag ? 1 : 0, d.away ? d.away.id : ''].join('|');
  }
  // later items in a joined title read as said: "Milk, bread & eggs", but brands and names keep their capitals ("Swiggy + Zomato")
  function caseAsSaid(t, src) {
    t = String(t || '').trim(); if (!t) return t;
    const w = t.split(' ')[0], m = new RegExp('(^|[^A-Za-z])(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![A-Za-z])', 'i').exec(src);
    const said = m ? m[2] : '', start = m ? /(^|[.!?]\s*)$/.test(src.slice(0, m.index + m[1].length)) : true;
    return isBrand(w) || (said && /^[A-Z]/.test(said) && !start) ? t : t[0].toLowerCase() + t.slice(1);
  }
  function groupTitle(ds, raw) {
    const src = String(raw || ''), hs = ds.map(d => String(d.title || '').split(' · '));
    const ctx = hs.every(h => h.slice(1).join(' · ') === hs[0].slice(1).join(' · ')) ? hs[0].slice(1).join(' · ') : '';
    const names = [];
    hs.forEach((h, k) => {
      let t = String(h[0] || '').trim(); if (!t) return;
      if (k > 0) t = caseAsSaid(t, src);
      if (!names.some(x => x.toLowerCase() === t.toLowerCase())) names.push(t);
    });
    if (!names.length) return String(ds[0].title || '');
    const plus = names.length === 2 && /\+|\bplus\b/i.test(src);
    let t = names.length === 1 ? names[0] : plus ? names.join(' + ') : names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
    if (t.length > 40 && names.length > 2) t = names.slice(0, 2).join(', ') + ' & ' + (names.length - 2) + ' more';
    if (ctx && (t + ' · ' + ctx).length <= 48) t += ' · ' + ctx;
    return t.slice(0, 48);
  }
  function groupMany(list, raw) {
    const out = [], at = new Map();
    (list || []).forEach(d => {
      const k = groupKey(d);
      if (k === null || !at.has(k)) { if (k !== null) at.set(k, out.length); out.push(d); return; }
      const i = at.get(k);
      if (!out[i].pieces) out[i] = Object.assign({}, out[i], { pieces: [out[i]] });
      out[i].pieces.push(d);
    });
    return out.map(g => {
      if (!g.pieces) return g;
      const ps = g.pieces;
      g.amount = mRound(ps.reduce((a, d) => a + d.amount, 0));
      g.math = ps.map(d => d.math || mFmt(d.amount)).join(' + ');
      g.title = groupTitle(ps, raw); g.titleEdited = false; g.titleFor = g.type; // the editor keeps this title unless the kind changes
      if (!g.note) g.note = ps.map((d, k) => { const h = String(d.title || '').split(' · ')[0] || 'Item'; return (k ? caseAsSaid(h, String(raw || '')) : h) + ' ' + mFmt(d.amount); }).join(', ').slice(0, 300);
      g.part = Object.assign({}, g.part || {}, { text: ps.map(d => d.part ? d.part.text : '').filter(Boolean).join(', ') });
      return g;
    });
  }
  // 1.21.1: "Northwind paid $200 and $1200": the second piece is just an amount, so it's read with the first one's words (two incomes, not one lost)
  const bareSeg = sg => !/[a-z]{2}|[\u0900-\u097F]{2}/i.test(String(sg || '').replace(/\b(?:and|aid|add|plus|aur|more|another|dollars?|usd|bucks|rupees?|inr|rs|euros?|eur|pounds?|gbp)\b/gi, ' '));
  const LOAN_T = ['lent', 'borrowed', 'repaid_to_me', 'repaid_by_me'];
  // 1.22.1: "Coffee at CCD, 500 for netflix": two things, one amount. Each is its own entry; the one with no amount says
  // "No amount" on the card (it was dropped, and its amount given to the other). Only when both pieces name a thing of
  // their own, in different buckets or sub-buckets, so "coffee and cake 300", "groceries, 1200 at DMart",
  // "lunch with Rahul, 450" and "At CCD, coffee 300" stay one entry.
  function noAmountPair(raw, ctx, one) {
    if (!one || one.type !== 'expense' || one.amount == null || one.split || one.splitN || one.flowAsk || one.flowFrom) return null;
    const t = String(raw || '');
    if ((t.match(/\d[\d,]*(?:\.\d+)?/g) || []).length !== 1) return null;
    if (/\b(?:total|altogether|in all|each|per|split|share|half|owes?|lent|borrowed|paid back|refund|from that|of that|of it)\b/i.test(t)) return null;
    // one cut: a comma, semicolon or full stop. Never "and": "snacks and decorations 500", "flight and cab 9000" are one thing bought
    const cuts = []; const re = /\s*(?:[,;]|\.(?=\s))\s*/g; let m;
    while ((m = re.exec(t))) cuts.push([m.index, m.index + m[0].length]);
    if (cuts.length !== 1) return null;
    const segs = [t.slice(0, cuts[0][0]).trim(), t.slice(cuts[0][1]).trim()];
    if (segs.some(x => !x)) return null;
    const withAmt = segs.findIndex(x => /\d/.test(x)); if (withAmt < 0) return null;
    // what a piece names, leaving out where ("at CCD", "in Bangkok") and the amount
    const thing = x => x.replace(/\b(?:at|in|from|near|@)\s+[^\s,]+(?:\s+[^\s,]+)?/gi, ' ').replace(/(?:rs\.?|₹|inr|\$)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|rs|rupees|inr|bucks|dollars?)?/gi, ' ').replace(/\s+/g, ' ').trim();
    const read = x => { const w = thing(x); if (!w) return null; const d = parseText(w + ' 1', ctx); return d && d.type === 'expense' && d.bucket && d.bucket !== 'misc' && !d.person ? d : null; };
    const ra = read(segs[0]), rb = read(segs[1]);
    if (!ra || !rb || (ra.bucket === rb.bucket && (ra.sub || '') === (rb.sub || ''))) return null;
    const out = segs.map(x => parseText(x, ctx));
    if (out[withAmt].amount == null || out[1 - withAmt].amount != null) return null;
    out.forEach((d, i) => { d.raw = t.trim(); d.part = { i, n: 2, text: segs[i] }; });
    return out;
  }
  function parseMany(raw, ctx) {
    const one = parseText(raw, ctx);
    // 1.22 (the owner's call, changes L026): a split said with other things saves every item
    // ("dinner 1200 split with rahul, cab 300, snacks 150"): only when each piece has its own amount and just one piece is the split
    if (one.splitN || one.split) {
      let ps = null; try { ps = splitParts(normSay(raw, ctx)); } catch (_) { ps = null; }
      if (!ps || ps.length < 2 || ps.length > 12) return [one];
      // each piece names a thing ("300 and 200 split with rahul" stays one split entry)
      const named = p => /\b(?!(?:rs|inr|usd|k|and|aur|plus|split|with|ways?|between|among|equally|evenly|us|me|the|for|on|in|at|of)\b)[a-z]{2,}/i.test(String(p.text).replace(/\bsplit\b.*$/i, '').replace(/\d[\d,.]*/g, ' '));
      if (ps.some(p => !named(p))) return [one];
      if (ps.some(p => !/\d/.test(p.text) || /\b(?:share|half|my part|of (?:that|it|this|which))\b/i.test(p.text) || /^\s*(?:i|we|he|she|they|mine|my|our)\b/i.test(p.seg || ''))) return [one];
      const each = ps.map(p => parseText(p.text, ctx));
      if (each.filter(d => d.split || d.splitN).length !== 1 || each.some(d => d.amount == null || !(d.type === 'expense' || d.type === 'refund'))) return [one];
      const tot = each.reduce((s2, d) => s2 + (d.amount || 0), 0);
      if (one.amount != null && Math.abs(tot - one.amount) < 0.01) return [one]; // the pieces are the split itself ("300 + 200 split with rahul")
      each.forEach((d, i) => { d.raw = String(raw || '').trim(); d.part = { i, n: each.length, text: ps[i].text }; });
      return each;
    }
    const mixed = !((one.flowFrom || one.type) === 'expense' || (one.flowFrom || one.type) === 'refund');
    const SPENT_ANY = /\b(paid|pay|paying|spent|spend|bought|buy|gave|give|ordered|booked|purchased|transferred|sent|cleared|settled|cut|deducted|diye|diya|bheje|bheja|bhej|liya|kharida|kharidi|bharwaya|mangaya|karwaya)\b/i;
    let parts = null;
    try { parts = splitParts(normSay(raw, ctx)); } catch (_) { parts = null; }
    if (!parts || parts.length < 2) { const two = noAmountPair(raw, ctx, one); return two || [one]; }
    if (parts.length > 12) return [one];
    const notMine = sg => /^\s*(?:mine\b|(?:my|our)\s+(?:share|part|portion|hissa|half|cut|bit|contribution)\b)/i.test(sg) || /^\s*(?:i|we)\s+(?:only\s+|just\s+|also\s+)?(?:paid|pay|spent|gave|put in)\s+(?:(?:rs\.?|₹|inr|\$|s\$)\s*)?[\d,.]+\s*(?:k|rs|rupees|bucks|dollars)?\s*(?:of it|for it|of that|for that|for mine|as my share|only)?\s*[.!]*\s*$/i.test(sg) || /^\s*(?:i|we)\s+(?:still\s+|also\s+|just\s+)*(?:owe|owed|have|has|had\s+\d|need|needs|will|would|want|wanted|am|was|were|received|earned|lent|borrowed|must|should|can|could|think|guess|'ll|'m|'d)\b/i.test(sg);
    if (parts.some((p, i) => i > 0 && notMine(p.seg)) || parts.some(p => /\b(share|half)\b/i.test(p.text))) return [one];
    // "groceries 1200, and 300 of that was for mom": a piece of an amount already said, not more spending
    const ofThat = parts.some((p, i) => i > 0 && /\b(?:(?:out )?of (?:that|it|this|which|them|those|these)|out of which|(?:us|is) ?(?:me|mein|mai|mei) se)\b/i.test(p.seg));
    const out = parts.map(p => parseText(p.text, ctx));
    for (let i = parts.length - 1; i > 0; i--) {
      const sg = String(parts[i].seg || ''), pv = out[i - 1], d = out[i];
      // "Lent Rohan 500, no actually he lent me 500 for the cab": the second says what really happened
      // 1.22: also "actually cab was 250", "oh wait it was 250"
      const FX = /^[\s,.;:-]*(?:(?:no+|nope|nahi|nahin|sorry|oops|wait|actually|oh(?=\s+(?:wait|no|sorry)\b))\b[\s,.!-]*(?:(?:no+|actually|sorry|i mean|i meant|my bad|wait|correction)\b[\s,.!-]*)*|(?:i mean|i meant|correction|scratch that|my bad|or rather)\b[\s,.!-]*)/i;
      const fx = FX.exec(sg);
      if (fx && fx[0].trim() && !/^(?:also|and|plus|another|one more|aur|bhi|forgot|forget|missed|i forgot|left out)\b/i.test(sg.slice(fx[0].length)) && !(/^\W*actually\b/i.test(fx[0]) && /\b(?:also|too|as well|another|more|extra|plus)\b/i.test(sg))) {
        const who = pv.person || null;
        if (who && !d.person && /\b(?:he|she|they|him|her|them|usne|unhone)\b/i.test(sg)) out[i] = parseText(parts[i].text.replace(/\b(?:he|she|they|him|her|them|usne|unhone)\b/i, who), ctx);
        else {
          // the corrected entry is read without the correction words ("no actually tea 350" is "Tea"); "oh wait it was 250" is the thing before at 250;
          // "lent rahul 500 no priya 500" is the same loan to Priya
          const pt = String(parts[i].text || ''), body = FX.test(pt) ? pt.replace(FX, '').replace(/^(?:it was|it is|it's|its|that was|that's|thats|was|make (?:it|that))\s+/i, '').replace(/^not\s+[a-z]+\s+(?=[a-z])/i, '').trim() : pt;
          const AMT1 = /(?:(?:rs\.?|₹|inr|s?\$)\s*)?\d[\d,]*(?:\.\d+)?(?:\s*k\b)?/i, prevT = String(parts[i - 1].text || ''), am = body.match(AMT1), wm = /^([a-z]+)\s+(?:(?:rs\.?|₹|inr|s?\$)\s*)?\d[\d,.]*\s*k?$/i.exec(body);
          let nt = body;
          if (am && bareSeg(body) && AMT1.test(prevT)) nt = prevT.replace(AMT1, am[0]);
          else if (am && wm && who && LOAN_T.includes(pv.type) && AMT1.test(prevT) && new RegExp('\\b' + who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(prevT)) { const q = parseText(body, ctx); if (!LOAN_T.includes(q.type)) nt = prevT.replace(new RegExp('\\b' + who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'), wm[1]).replace(AMT1, am[0]); }
          if (nt && nt !== pt && /\d/.test(nt)) { parts[i].text = nt; out[i] = parseText(nt, ctx); }
        }
        parts.splice(i - 1, 1); out.splice(i - 1, 1); i--; continue;
      }
      // "Paid USD 49 for the course, card got charged 4,180 rupees": the same payment, in the money it came to
      if (d.currency && pv.currency && d.currency !== pv.currency && pv.amount > 0 && d.amount > 0 && /\b(?:card|bank|account|it|that|i|we)\s+(?:got\s+|was\s+|been\s+|has been\s+|is\s+)?(?:charged|debited|deducted|billed)\b|\b(?:charged|debited|deducted|billed)\s+(?:on|to|from)\s+(?:my|the)\s+(?:card|account|bank)\b|^\W*(?:which|that)\s+(?:is|was|came to|comes to|works out to)\b|\b(?:came to|comes to|works out to|converted to)\b/i.test(sg)) {
        if (d.currency === (ctx.currency || 'INR')) pv.rate = Math.round(d.amount / pv.amount * 10000) / 10000;
        parts.splice(i, 1); out.splice(i, 1);
      }
    }
    if (parts.length < 2) { const d = out[0] || one; d.raw = String(raw || '').trim(); if (d.part) d.part = { i: 0, n: 1, text: d.part.text }; return [d]; }
    if (ofThat && out.every(d => d.type === out[0].type)) return [one]; // "salary 45k, usme se 10k ghar bheje": income, then spending out of it
    // a total or a balance said with them is not money spent: "coffee 300 and cake 200, total 500", "1700 left", "had 2000 in my wallet"
    const SPENT = /\b(paid|pay|paying|spent|spend|bought|buy|gave|give|ordered|booked|purchased|transferred|sent|cleared|settled)\b/i;
    const skip = [];
    parts.forEach((p, i) => {
      const t = String(p.seg || ''), v = p.v;
      const kept = out.filter((d, k) => k < i && !skip[k]), sum = kept.reduce((a, d) => a + (d.amount || 0), 0);
      let r = null;
      if (i === parts.length - 1 && /\b(total|totals|in all|altogether|all together|overall|kul|milake|mila ke)\b/i.test(t) && (Math.abs(v - parts.slice(0, i).reduce((a, q) => a + (q.v || 0), 0)) <= Math.max(1, v * 0.03) || /\b(?:total|totals|kul|overall)\b[^\d]{0,24}\d/i.test(t) || /^\W*(?:(?:rs\.?|₹|\$|inr)\s*)?[\d,.]+\s*k?\s*(?:rs|rupees|bucks|dollars|inr)?\s*(?:in total|total|in all|altogether|all together|overall)\b/i.test(t))) r = 'total'; // 1.19: "dinner 800 in all" with lunch 450 is more spending
      else if (i > 0 && /\b(?:effectively|in effect|net|in the end)\b/i.test(t)) r = 'total';
      // "Swiggy 389 plus 30 tip so 419", "...so yeah, 3,250 at the rooftop place": said again, not spent again
      else if (i > 0 && kept.length && /^[\s,.;]*(?:(?:and|aur)\s+)?(?:so(?: yeah| ya| basically)?|that's|thats|that is|which is|=|toh|matlab|basically|anyway|i\.e\.?)(?![a-z])/i.test(((/^\s*(?:(?:and|aur)\s+)?(?:so(?: yeah| ya| basically)?|that's|thats|that is|which is|toh|matlab|basically|anyway)\s*$/i.test(String(parts[i - 1].seg || '').replace(/^[\s\S]*[,;.\d]/, '')) ? String(parts[i - 1].seg || '').replace(/^[\s\S]*[,;.\d]/, '') : '') + ' ' + String(p.sep || '') + ' ' + t).trim()) && (Math.abs(v - sum) < 0.01 || Math.abs(v - kept[kept.length - 1].amount) < 0.01)) r = 'total';
      else if (!SPENT_ANY.test(t) && (/\b(left|remaining|balance|bal|bacha|bache|bachi|baki|baaki)\b/i.test(t) || /\b(?:still )?in (?:my |the |his |her )?(?:wallet|purse|pocket|account|bank|cash|hand)\b/i.test(t))) r = 'balance';
      // cash taken out, a budget or a plan, something not bought: not money spent
      else if (/\b(?:took out|take out|withdrew|withdrawn|withdrawal|from the atm|atm se)\b/i.test(t) && (!(out[i] && out[i].flow && out[i].flow.kind === 'cash') || parts.some((q, k) => k !== i && (SPENT.test(String(q.seg || '')) || /\b(left|remaining|balance|bacha|bache|bachi|baki|baaki|still in)\b/i.test(String(q.seg || '')))))) r = 'cash';
      else if (/\b(?:budget|plan was|planned|planning|max(?:imum)?(?: of| budget| limit| spend)|maximum|limit)\b/i.test(t) && !/\b(?:spent|paid|bought|became|came to|cost)\b/i.test(t)) r = 'budget';
      else if (/\b(?:tomorrow(?!'s| ka| ki| ke)|have to|has to|need to|needs to|will (?:pay|give|send|buy)|going to|gonna|dunga|dungi|denge|karna hai|karwana hai|dena hai|lena hai)\b/i.test(t) && !/\b(?:paid|spent|bought|gave|sent|diye|diya|liya|kiya)\b/i.test(t)) r = 'plan';
      else if (/\b(?:out of stock|sold out|not available|unavailable|didn'?t buy|did not buy)\b/i.test(t)) r = 'skip';
      skip.push(r);
    });
    if (!skip.some(x => !x)) return [one];
    // "Rahul paid 300 and I paid 200", "she spent 200": not all of it is yours
    const someoneElse = t => { const m = /\b([a-z]+) (paid|spent|gave|bought|covered)\b/.exec(t.toLowerCase()); if (m && /\b(?:the|those|these|that|some|all|his|her|their)\s+[a-z]+\s+$/.test(t.toLowerCase().slice(0, m.index)) && /^(he|she|they|it)$/.test(m[1])) return /\bowes?\b/.test(t.toLowerCase()); return (m && !/^(i|we|have|has|had|already|just|was|were|is|also|then|and|me|us|ive|weve|aur|yesterday|today|tonight|kal|aaj|earlier|so|ok|okay|maine|mene|humne|maine|humne|finally|only|actually|together)$/.test(m[1])) || /\bowes?\b/.test(t.toLowerCase()); };
    if (out.some((d, i) => !skip[i] && (!(d.type === 'expense' || d.type === 'refund' || detectType(bareSeg(parts[i].seg) ? String(parts[i].text || '').toLowerCase() : String(parts[i].seg || '').toLowerCase(), ctx.incomeSources || [], ctx.people || []) === d.type || d.flowSet) || (mixed && d.type === 'expense' && !SPENT_ANY.test(String(parts[i].seg || '')) && !(one.type === 'income' && d.bucket && d.bucket !== 'misc' && d.confident !== false && !d.choices)) || d.splitN || d.split || !(d.amount > 0) || Math.abs(d.amount - parts[i].v) > 0.01 || ((d.type === 'expense' || d.type === 'refund') && someoneElse(parts[i].text)) || (d.type === 'expense' && /\b(back|returned|return|refunded|wapas|vapas)\b/i.test(noTripBack(parts[i].text)))))) return [one];
    const rawT = String(raw || '').trim();
    // A place said for the whole note ("In Bangkok: coffee 300 and cake 200", "coffee 300 and cake 200 in Bangkok") goes to
    // every entry. A place said inside one entry ("EMI 1200. Japan trip, 200") stays with that entry only.
    const sameAway = d => !!(d.away && one.away && d.away.id === one.away.id);
    const owners = out.map((d, i) => sameAway(d) ? i : -1).filter(i => i >= 0);
    // 1.19: a place said up front ("In Bangkok:", "Trip to Japan:", "Day 2 in Tokyo,") is the whole note's; a place said with one entry is that entry's.
    // A place said at the end is shared only when splitParts copied the tail onto every entry ("coffee 300 and cake 200 in Bangkok").
    const LEAD_OK = /^(the|a|an|on|in|at|from|to|our|my|we|i|re|m|s|ll|are|were|was|am|is|while|when|back|still|now|here|there|so|ok|okay|and|of|during|this|that|day|days|night|week|trip|trips|holiday|holidays|vacation|tour|visit|honeymoon|first|second|third|last|today|yesterday|tonight|morning|evening|afternoon|kal|aaj|family|work|business|office|offsite)$/;
    const placeFirst = i => {
      const t = String(parts[i].text || '').toLowerCase().replace(/[’‘]/g, "'");
      const tok = t.match(/[a-z]+|\d[\d,.]*|[:\-–—]/g) || [];
      let end = tok.findIndex((x, k) => /^\d/.test(x) && !(k && /^(day|days|night|week|no)$/.test(tok[k - 1])));
      if (end < 0) end = tok.length;
      const w = tok.slice(0, end);
      for (let s0 = 0; s0 < w.length; s0++) for (let L = 1; L <= 3 && s0 + L <= w.length; L++) {
        const f = findPlace(w.slice(s0, s0 + L).join(' '));
        if (!f || f.id !== one.away.id || (L > 1 && findPlace(w.slice(s0 + 1, s0 + L).join(' ')))) continue;
        if (!w.slice(0, s0).every(x => LEAD_OK.test(x) || /^\d/.test(x))) return false;
        const after = w.slice(s0 + L);
        return after.some(x => /^[:\-–—]$/.test(x)) || after.some(x => /^[a-z]/.test(x) && !LEAD_OK.test(x));
      }
      return false;
    };
    const shareAway = !!one.away && (!owners.length || (owners.length === 1 && owners[0] === 0 && out.length > 1 && placeFirst(0)));
    out.forEach((d, i) => {
      d.raw = rawT; d.part = { i, n: out.length, text: parts[i].text }; if (skip[i]) d.part.skip = skip[i];
      if (!String(parts[i].text).match(DATE_RE)) d.date = one.date;
      if (!d.away && shareAway && d.currency === one.currency) d.away = Object.assign({}, one.away);
    });
    // "uber 250 to office and 50 tip": a tip, tax or fee said on its own belongs to the entry before it (the same words sums use)
    const hasK = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const FEE_ONLY = { test: seg => {
      const w = String(seg || '').toLowerCase().replace(/[₹$€£¥฿₱₫₩]/g, ' ').replace(/\d[\d,]*(?:\.\d+)?/g, ' 0 ').split(/[^a-z0-9]+/).filter(Boolean);
      if (w.filter(x => x === '0').length !== 1) return false;
      const r = w.map(x => /^tipp(?:ed|ing)$/.test(x) ? 'tip' : x).filter(x => x !== '0' && !/^(a|an|the|of|also|and|aur|then|phir|with|extra|i|we|he|she|they|him|her|them|guy|man|boy|lady|driver|waiter|waitress|staff|bhaiya|bhaiyya|uncle|aunty|person|rider|too|as|gave|paid|left|added|plus|for|my|our|his)$/.test(x) && !hasK(M_PRE, x) && !hasK(M_SUF, x) && !hasK(M_DOLLAR, x));
      if (r.length === 1) return M_FEE1.test(r[0]);
      return r.length === 2 && (((M_FEE1.test(r[0]) || M_FEE2.test(r[0])) && /^(fee|fees|charge|charges)$/.test(r[1])) || (r[0] === 'service' && r[1] === 'tax'));
    } };
    for (let i = out.length - 1; i > 0; i--) {
      const d = out[i], pv = out[i - 1];
      if (d.part.skip || pv.part.skip || !FEE_ONLY.test(String(parts[i].seg || '')) || !(pv.type === 'expense' || pv.type === 'refund') || pv.currency !== d.currency) continue;
      const was = pv.amount; pv.amount = mRound(was + d.amount);
      pv.math = (pv.math || mFmt(was)) + ' + ' + mFmt(d.amount);
      pv.part.text = pv.part.text + ', ' + String(parts[i].text); pv.title = describe(pv.part.text, pv).title;
      out.splice(i, 1);
    }
    out.forEach((d, i) => { d.part.i = i; d.part.n = out.length; });
    const kept = out.filter(d => !d.part.skip);
    if (kept.length === 1) { kept[0].part = { i: 0, n: 1, text: kept[0].part.text }; return kept; } // "spent 300 on lunch, 1700 left": just the lunch
    return out;
  }
  /* ---------- 1.18: what people say, made plain before reading ----------
     Hindi amounts ("dedh sau" 150, "saade teen sau" 350, "do hazaar" 2000, "5 hazaar" 5000),
     spoken English ("one fifty" 150, "one and a half thousand" 1500, "two point five k" 2.5k),
     and corrections ("coffee 300, no sorry, 350" is coffee 350). The note itself is kept as said. */
  const H_NUM = { ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5, panj: 5, chhe: 6, che: 6, chhah: 6, chah: 6, saat: 7, aath: 8, aat: 8, nau: 9, das: 10, dus: 10, gyarah: 11, gyara: 11, barah: 12, bara: 12, terah: 13, tera: 13, chaudah: 14, chauda: 14, pandrah: 15, pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17, atharah: 18, athara: 18, unnis: 19, bees: 20, bis: 20, pachees: 25, pachis: 25, tees: 30, chalis: 40, chaalis: 40, pachaas: 50, pachas: 50, sattar: 70, assi: 80, nabbe: 90 };
  const H_MUL = { sau: 100, hazaar: 1e3, hazar: 1e3, hajar: 1e3, hajaar: 1e3, hazzar: 1e3, lakh: 1e5, lac: 1e5, lakhs: 1e5, crore: 1e7, karod: 1e7, karor: 1e7 };
  const H_TIMES = { dedh: 1.5, derh: 1.5, dhai: 2.5, dhaai: 2.5, adhai: 2.5, arhai: 2.5, dhaee: 2.5 };
  const H_PLUS = { sawa: 0.25, sava: 0.25, saade: 0.5, sade: 0.5, saadhe: 0.5, sadhe: 0.5, paune: -0.25, pone: -0.25, paone: -0.25 };
  const E_SMALL = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const E_TENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const E_UNIT = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
  const E_MUL = { hundred: 100, thousand: 1e3, k: 1e3, grand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, crore: 1e7, million: 1e6 };
  const CENTS = new Set(['SGD', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'HKD', 'MYR', 'CHF', 'AED']);
  const numTxt = v => String(Math.round(v * 100) / 100);
  function sayHindi(s) {
    const w = s.split(/(\s+)/); // words and the spaces between them
    const out = []; let i = 0;
    const L = k => (w[k] || '').toLowerCase().replace(/[.,!?]+$/, '');
    const tail = k => (w[k] || '').match(/[.,!?]+$/) ? w[k].match(/[.,!?]+$/)[0] : '';
    const isMul = k => H_MUL[L(k)] !== undefined, isNum = k => H_NUM[L(k)] !== undefined || /^\d+$/.test(L(k));
    const numOf = k => H_NUM[L(k)] !== undefined ? H_NUM[L(k)] : Number(L(k));
    const RUP = /^(rupaye|rupay|rupaiye|rupaiya|rupees|rupee|rs|ka|ki|ke|ko|wala|wali|wale)$/;
    while (i < w.length) {
      if (!w[i] || /^\s+$/.test(w[i])) { out.push(w[i]); i++; continue; }
      // a run of groups: "do hazaar paanch sau", "dedh lakh", "saade teen sau", "sawa sau"
      let total = 0, any = false, last = Infinity, j = i, end = -1;
      for (;;) {
        let g = null, k = j;
        if (H_TIMES[L(k)] !== undefined && isMul(k + 2)) { g = H_TIMES[L(k)] * H_MUL[L(k + 2)]; k += 2; }
        else if (H_PLUS[L(k)] !== undefined && isNum(k + 2) && isMul(k + 4) && H_NUM[L(k + 2)] !== undefined) { g = (H_NUM[L(k + 2)] + H_PLUS[L(k)]) * H_MUL[L(k + 4)]; k += 4; }
        else if (H_PLUS[L(k)] !== undefined && H_PLUS[L(k)] !== 0.5 && isMul(k + 2)) { g = (1 + H_PLUS[L(k)]) * H_MUL[L(k + 2)]; k += 2; }
        else if (H_NUM[L(k)] !== undefined && isMul(k + 2)) { g = H_NUM[L(k)] * H_MUL[L(k + 2)]; k += 2; }
        else if (/^\d+$/.test(L(k)) && /^(sau|hazaar|hazar|hajar|hajaar|hazzar)$/.test(L(k + 2))) { g = Number(L(k)) * H_MUL[L(k + 2)]; k += 2; }
        else if (!any && /^(sau|hazaar|hazar|hajar|hajaar)$/.test(L(k)) && RUP.test(L(k + 2))) { g = H_MUL[L(k)]; }
        else if (!any && H_NUM[L(k)] !== undefined && H_NUM[L(k)] >= 10 && /^(rupaye|rupay|rupaiye|rupees|rs)$/.test(L(k + 2))) { g = H_NUM[L(k)]; }
        if (g === null) break;
        const unit = g >= 1e7 ? 1e7 : g >= 1e5 ? 1e5 : g >= 1e3 ? 1e3 : g >= 100 ? 100 : 1;
        if (any && !(unit < last)) break;
        total += g; any = true; last = unit; end = k;
        if (tail(k)) break;
        if (!(w[k + 2] && (isNum(k + 2) || H_TIMES[L(k + 2)] !== undefined || H_PLUS[L(k + 2)] !== undefined))) break;
        j = k + 2;
      }
      if (any && last >= 100 && !tail(end) && H_NUM[L(end + 2)] !== undefined && H_NUM[L(end + 2)] < 100 && !isMul(end + 4) && !/^(baar|bar|times|log|logon|cup|cups|plate|plates|kilo|kg|dozen|packet|packets|bottle|bottles)$/.test(L(end + 4))) { total += H_NUM[L(end + 2)]; end += 2; }
      if (any) { out.push(numTxt(total) + tail(end)); i = end + 1; continue; }
      out.push(w[i]); i++;
    }
    return out.join('');
  }
  function sayEnglish(s, cur) {
    const cents = CENTS.has(cur);
    const W = '(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)';
    const T = '(ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)';
    const U = '(?:[\\s-]+(one|two|three|four|five|six|seven|eight|nine))?';
    const M = '(hundred|thousand|k|grand|lakhs?|lac|crore|million)';
    // "one and a half thousand", "two and half lakh", "half a lakh"
    s = s.replace(new RegExp('\\b' + W + ' and (?:a )?half ' + M + '\\b', 'gi'), (m, a, b) => numTxt((E_SMALL[a.toLowerCase()] + 0.5) * E_MUL[b.toLowerCase().replace(/s$/, '')]));
    s = s.replace(new RegExp('\\bhalf a ' + M + '\\b', 'gi'), (m, b) => numTxt(0.5 * E_MUL[b.toLowerCase().replace(/s$/, '')]));
    // "two point five k", "one point two lakh", "four point five"
    s = s.replace(new RegExp('\\b' + W + ' point (zero|one|two|three|four|five|six|seven|eight|nine)(?:\\s+(k|thousand|lakhs?|lac|crore))?\\b', 'gi'), (m, a, b, c) => { const v = E_SMALL[a.toLowerCase()] + (b.toLowerCase() === 'zero' ? 0 : E_UNIT[b.toLowerCase()]) / 10; return c ? numTxt(v) + ' ' + c : numTxt(v); });
    // "one fifty" (150, or 1.50 where prices have cents), "four ninety nine"; not a time ("at one fifty", "one fifty pm")
    s = s.replace(new RegExp('(^|[^a-z\\d])((?:at|by|till|until|from|around)\\s+)?' + W + '[\\s-]+' + T + U + '\\b(?!\\s*(?:hundred|thousand|k\\b|grand|lakh|lac|crore|million|am\\b|pm\\b|o\'?clock|baje|hrs|hours|minutes|mins))', 'gi'), (m, pre, at, a, b, c) => {
      if (at && /^(at|by|till|until|from)\s+$/i.test(at)) return m;
      const hi = E_SMALL[a.toLowerCase()], lo = E_TENS[b.toLowerCase()] + (c ? E_UNIT[c.toLowerCase()] : 0);
      if (lo >= 100 || (E_TENS[b.toLowerCase()] < 20 && c)) return m;
      return pre + (at || '') + (cents ? hi + '.' + String(lo).padStart(2, '0') : String(hi * 100 + lo));
    });
    return s;
  }
  const C_AMT = '(?:(?:rs\\.?|₹|inr|sgd|s\\$|us\\$|\\$|usd|rm)\\s*)?\\d[\\d,]*(?:\\.\\d+)?(?:\\s*(?:k|lakhs?|thousand|hundred))?(?:\\s*(?:rs|rupees|rupaye|bucks|dollars|sgd|inr))?';
  const C_FIX = new RegExp('(?:\\bnot\\s+)?' + C_AMT + '(?:\\s+(?:each|per (?:head|person|piece|plate)|only|total))?\\s*[,.?!]?\\s*(?:(?:no+|nope|sorry|wait|oops|i mean|i meant|actually|correction|or rather|rather|make (?:that|it)|scratch that|nahi|nahin|nai|matlab|but)\\b[\\s,.:;!?-]*)+(?:(?:it was|it is|it\'s|its|that\'s|thats|was|it|it showed|it shows|it came to|it became|the bill was|the total was|the fare was|showed|came to|became)\\s+)?(?:like\\s+)?(?=' + C_AMT + '(?![\\d,.]*\\d))', 'gi');
  // Hindi voice typing writes Devanagari: the words and digits Sterling reads money and days from
  const DEV_W = { 'डेढ़': 'dedh', 'डेढ': 'dedh', 'ढाई': 'dhai', 'सवा': 'sawa', 'साढ़े': 'saade', 'साढे': 'saade', 'पौने': 'paune', 'सौ': 'sau', 'हज़ार': 'hazaar', 'हजार': 'hazaar', 'लाख': 'lakh', 'करोड़': 'crore', 'एक': 'ek', 'दो': 'do', 'तीन': 'teen', 'चार': 'char', 'पांच': 'paanch', 'पाँच': 'paanch', 'छह': 'chhe', 'सात': 'saat', 'आठ': 'aath', 'नौ': 'nau', 'दस': 'das', 'बीस': 'bees', 'पचास': 'pachaas', 'रुपये': 'rupaye', 'रुपए': 'rupaye', 'रुपया': 'rupaye', 'का': 'ka', 'की': 'ki', 'के': 'ke', 'कल': 'kal', 'आज': 'aaj', 'परसों': 'parso', 'रात': 'raat', 'सुबह': 'subah', 'शाम': 'shaam', 'और': 'aur', 'भी': 'bhi', 'दिए': 'diye', 'दिये': 'diye', 'दिया': 'diya', 'लिया': 'liya', 'मंगाया': 'mangaya', 'करवाया': 'karwaya',
    // 1.22: loans and the everyday things said most ("राहुल को 500 उधार दिए", "पेट्रोल 500", "दूध 60")
    'उधार': 'udhaar', 'को': 'ko', 'ने': 'ne', 'से': 'se', 'लिए': 'liye', 'लिये': 'liye', 'लिया': 'liya', 'वापस': 'wapas', 'लौटाए': 'lautaye', 'लौटाये': 'lautaye', 'मुझे': 'mujhe',
    'पेट्रोल': 'petrol', 'डीजल': 'diesel', 'डीज़ल': 'diesel', 'दूध': 'doodh', 'ब्रेड': 'bread', 'चाय': 'chai', 'समोसा': 'samosa', 'खाना': 'khana', 'सब्ज़ी': 'sabzi', 'सब्जी': 'sabzi', 'किराया': 'kiraya', 'किराना': 'kirana', 'बिजली': 'bijli', 'दवाई': 'dawai', 'दवा': 'dawai', 'ऑटो': 'auto', 'टैक्सी': 'taxi' };
  // a number that isn't money ("took bus 174", "Bangkok day 2", "the 2027 planner") is kept in wide digits, which no amount rule reads
  const wide = d => String(d).replace(/\d/g, c => String.fromCharCode(c.charCodeAt(0) + 0xFEE0));
  const unwide = x => String(x).replace(/[\uFF10-\uFF19]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const DOT_K = new Set(['IDR', 'VND', 'JPY', 'KRW', 'HUF', 'CLP', 'COP', 'ISK', 'KHR', 'LAK', 'MMK']); // money without cents, where "35.000" is thirty-five thousand
  function normSay(raw, ctx) {
    const s0 = String(raw == null ? '' : raw).replace(/[’‘]/g, "'");
    try {
      let s = s0.replace(/[०-९]/g, c => String('०१२३४५६७८९'.indexOf(c))).replace(/[\u0900-\u097F]+/g, w => DEV_W[w] || w);
      // 1.22: numbers written the euro, rupiah and dong way: "3,50" and "1.234,56" have a decimal comma; "4.500.000" and, where money has no cents, "35.000" group thousands with dots
      const cur0 = detectCurrency(s.toLowerCase(), ctx && ctx.dollar) || (ctx && ctx.currency) || 'INR';
      s = s.replace(/\b(\d{1,3}(?:\.\d{3})+),(\d{1,2})(?![.,]?\d)/g, (m, a, b) => a.replace(/\./g, '') + '.' + b)
        .replace(/\b\d{1,3}(?:\.\d{3}){2,}(?![.,]?\d)/g, m => m.replace(/\./g, ''))
        .replace(/\b(\d{1,3})\.(\d{3})(?![.,]?\d)/g, (m, a, b) => DOT_K.has(cur0) ? a + b : m)
        .replace(/\b(\d+),(\d{1,2})(?![.,]?\d)/g, '$1.$2');
      // money as dictation writes it: "99 rupees 50 paise", "5 dollars 50 cents", "1.5L", "Rs. 750/-", "ate hundred", "125-0000", "recharge 4 299"
      s = s.replace(/\b(\d+)\s*(rupees?|rs\.?|dollars?|bucks|ringgit|euros?|pounds?)\s+(?:and\s+)?(\d{1,2})\s*(?:paise|paisa|cents?|sen|pence)\b/gi, (m, a, u, b) => a + '.' + b.padStart(2, '0') + ' ' + u)
        // 1.22: "3 euros 50", "12 dollars 99" are 3.50 and 12.99 when nothing else follows the cents
        .replace(/\b(\d+)\s+(dollars?|bucks|euros?|sgd|usd|aud|cad|nzd|hkd|eur|gbp|myr|ringgit|chf|aed|dirhams?|quid)\s+(\d{2})(?=\s*$|\s*[,;!?]|\s*\.(?!\d)|\s+(?:at|in|from|today|yesterday|tonight|for|on|each|only)\b)/gi, (m, a, u, b) => a + '.' + b + ' ' + u)
        .replace(/\b(\d+(?:\.\d+)?)\s?L\b/g, (m, a, off, all) => /\b(milk|doodh|water|oil|juice|coke|pepsi|sprite|soda|cola|bottle|bottles|can|cans|tin|pack|petrol|diesel|fuel|paint|ghee|curd|dahi|beer|wine)\b/i.test(all) || /\d/.test(all.slice(0, off) + all.slice(off + m.length)) ? m : numTxt(parseFloat(a) * 1e5))
        .replace(/\b(\d+(?:\.\d+)?)\s?(?:cr|crs)\b\.?/gi, (m, a) => numTxt(parseFloat(a) * 1e7))
        .replace(/(\d)\s*\/-/g, '$1')
        .replace(/\bate (hundred|thousand)\b/gi, 'eight $1')
        .replace(/\b(\d{3})-(\d{4})\b/g, (m, a, b) => /^0/.test(b) || !(Number(a) % 50 === 0 && Number(b) > Number(a)) ? a + b : m)
        .replace(/\b4\s+(?=\d{3,}\b)/g, 'for ')
        // 1.21.1: dictation hears "and" as "aid"/"add" between two amounts: "paid $200 aid $1200", "lunch 200 add dinner 300"
        .replace(/(\d)(\s*(?:dollars?|bucks|rupees?|rs\.?|usd|inr|euros?|pounds?)?)\s+(?:aid|add)\s+(?=(?:[$₹€£]|rs\.?\s*)?\d|[a-z]+(?:\s+[a-z]+)?\s+(?:[$₹€£]|rs\.?\s*)?\d)/gi, '$1$2 and ')
        .replace(/\b(?:7|seven)[- ]?eleven\b/gi, () => wide('7') + '-Eleven');
      s = sayHindi(s);
      const named = detectCurrency(s.toLowerCase(), ctx && ctx.dollar);
      const cur = named || (ctx && ctx.currency) || 'INR', cents = CENTS.has(cur);
      s = sayEnglish(s, cur);
      // "coffee 2:50", "medicine 1 50": "two fifty" written as a time or in two pieces, when nothing else is a number (not "at 7:30", "the 6 30 show")
      const nums = s.match(/\d+(?:[.,:]\d+)*/g) || [];
      if (nums.length && nums.length <= 2) s = s.replace(/(^|[^\w:.,$₹])(\d{1,2})(?::(\d{2})|\s(\d{2}))(?![\w:.,\/-]|\s*(?:am|pm|a\.m|p\.m|baje|o'?clock|hrs|hours|mins?|minutes|show|%))/gi, (m, pre, h, m1, m2, off, all) => {
        if (m2 && (nums.length !== 2 || Number(h) > 9)) return m;
        if (m1 && nums.length !== 1) return m;
        if (/\b(?:at|by|around|from|till|until|since|before|after|the)\s*$/i.test(all.slice(0, off + pre.length))) return m;
        const mm = m1 || m2;
        return pre + (cents ? h + '.' + mm : String(Number(h) * 100 + Number(mm)));
      });
      const many = (s.match(/\d+(?:[.,]\d+)*/g) || []).length > 1;
      if (many) s = s.replace(/\b(platform|gate|terminal|seat|room|flat|block|tower|ward|bed|counter|pnr|day)(\s+(?:no\.?\s*|number\s+)?)(\d{1,4})\b(?!\s*(?:k\b|rs\b|rupees|dollars|bucks|sgd|inr|baht|%|[.,]\d))/gi, (m, w, sp, n) => /^day$/i.test(w) && Number(n) > 31 ? m : w + sp + wide(n))
        // 1.22: "pnr 4512378", "order number 4521", "trip id 99812", "meter 5523", "shop no 1250", "sector 1830" name a thing, not what was paid (an auto or taxi meter shows the fare)
        .replace(/\b(pnr|order\s+(?:no\.?|number|id|#)|(?:trip|booking|ride|ticket|transaction|txn)\s+(?:id|no\.?|number|ref)|meter(?:\s+(?:no\.?|number|reading))?|(?:shop|house|flat|plot|door)\s+(?:no\.?|number)|sector)(\s*#?\s*)(\d{1,12})\b(?!\s*(?:k\b|rs\b|rupees|dollars|bucks|sgd|inr|baht|%|[.,]\d))/gi, (m, w, sp, n, off, all) => /^meter$/i.test(w) && /\b(auto|autos|taxi|cab|rickshaw|tuk|uber|ola|ride|fare)\b/i.test(all) ? m : w + sp + wide(n))
        .replace(/\b((?:took|take|taking|caught|catch)\s+(?:the\s+)?bus\s+(?:no\.?\s*)?)(\d{1,3})\b(?![.,]\d)/gi, (m, w, n) => cents || Number(n) >= 100 ? w + wide(n) : m)
        .replace(/\b(the|a|my)\s+((?:19|20)\d{2})\s+(planner|calendar|diary|model|edition|collection|season|batch|series|version|range|lineup)\b/gi, (m, w, y, n) => w + ' ' + wide(y) + ' ' + n)
        .replace(/\b(in|since|year|class of|batch of)\s+((?:19|20)\d{2})\b(?!\s*(?:rs\b|rupees|dollars|bucks|k\b))/gi, (m, w, y) => w + ' ' + wide(y));
      // corrections: "300, no sorry, 350", "200, not 250 like he first asked", "15k, scratch that, ... 15,500"
      s = s.replace(/\b(?:day before yesterday|yesterday|today|tonight|last night)\s*,?\s+(?:(?:no+|nope|sorry|oops|wait|i mean|i meant|actually)\b[\s,.!-]*)+(?=(?:day before yesterday|yesterday|today|tonight|last night)\b)/gi, ''); // 1.22: "lunch yesterday no today" is today
      s = s.replace(C_FIX, m => /\d/.test(m) && /(no|nope|sorry|wait|oops|mean|meant|actually|correction|rather|make|scratch|nahi|nahin|nai|matlab|not|but)/i.test(m) && (!/\bbut\b/i.test(m) || /^\s*not\b/i.test(m)) ? '' : m);
      s = s.replace(new RegExp('(' + C_AMT + ')\\s*,?\\s+not\\s+' + C_AMT + '(?:\\s+(?:like|as)\\s+(?:he|she|they|the \\w+)\\s+(?:first\\s+)?(?:asked|said|quoted|wanted|told))?', 'gi'), '$1')
        .replace(new RegExp(C_AMT + '[^\\d]{0,60}?\\b(?:scratch that|ignore that|forget that|cancel that|strike that)\\b[^\\d]{0,90}?(?=' + C_AMT + ')', 'gi'), '');
      // what was asked or handed over isn't what was paid: "pehle 3500 bol raha tha", "he first asked 250", "500 ka note diya"
      s = s.replace(new RegExp('(?:\\bpehle\\s+)?' + C_AMT + '\\s+(?:bol|maang|mang|keh)\\w*\\s+(?:raha|rahi|rahe)?\\s*(?:tha|thi)\\b', 'gi'), ' ')
        .replace(new RegExp('\\b(?:he|she|they|the (?:guy|shop|driver|seller|vendor|shopkeeper))\\s+(?:first\\s+)?(?:asked|quoted|wanted)\\s+(?:for\\s+)?' + C_AMT, 'gi'), ' ')
        .replace(new RegExp(C_AMT + '\\s+(?:ka|ki|ke)\\s+note\\b', 'gi'), ' note');
      s = s.replace(new RegExp('(' + C_AMT + ')([^.;]{0,80}?\\bbut\\b[^.;]{0,60}?\\b(?:cut|cuts|deducted|deduct|kept|took|minus|less)\\b[^.;]{0,50}?\\b(?:so|toh|and)\\s+)(?=' + C_AMT + '\\s*(?:came|come|got|was|is|credited|received|in hand|reached|hit|landed))', 'gi'), (m, a, mid) => ' ' + mid);
      // "1,500 of the 2,000 I lent": the part, not the whole
      s = s.replace(new RegExp('(' + C_AMT + ')\\s+(?:out\\s+)?of\\s+(?:the|my|that|those|his|her)\\s+' + C_AMT, 'gi'), '$1');
      // 1.22: "asha paid 3000 for dinner my share is 1500": someone else paid the bill and your part is a whole share of it, so it's a split they paid
      s = s.replace(/\b([a-z]+)\s+paid\s+(?:rs\.?\s*|₹\s*|s\$\s*|\$\s*)?(\d[\d,]*(?:\.\d+)?)(\s*k)?\b([^.;]*?)\bmy (?:share|part|portion|hissa)\b(?:\s+(?:was|is|came to|comes to|=|:))?\s*(?:₹|rs\.?\s*|s\$|\$)?\s*(\d[\d,]*(?:\.\d+)?)(\s*k)?(?![\d.])(?:\s*(?:rs|rupees|bucks|dollars))?/i, (m, who, a, ak, mid, b, bk) => {
        if (/^(i|we|maine|mene|humne|have|has|had|already|just|also|and|then|so|you|me|us)$/i.test(who) || /\bsplit\b/i.test(s)) return m;
        const x = parseFloat(a.replace(/,/g, '')) * (ak ? 1e3 : 1), y = parseFloat(b.replace(/,/g, '')) * (bk ? 1e3 : 1), n = x / y;
        return y > 0 && Math.abs(n - Math.round(n)) < 1e-9 && n >= 2 && n <= 30 ? who + ' paid ' + a + (ak || '') + mid + 'split ' + Math.round(n) + ' ways' : m;
      });
      // "my share was 12k": that's yours; the bill's total isn't
      const SHARE = /\bmy (?:share|part|portion|hissa|cut)\b(?:\s+(?:was|is|came to|comes to|of it|=|:))?\s*$/i;
      if (/\bmy (?:share|part|portion|hissa|cut)\b(?:\s+(?:was|is|came to|comes to|of it|=|:))?\s*(?:₹|rs\.?\s*|s\$|\$)?\s*\d/i.test(s) && !/\bsplit\b/i.test(s))
        s = s.replace(new RegExp(C_AMT, 'gi'), (m, off, all) => SHARE.test(all.slice(0, off)) ? m : ' ');
      // a range: "roughly 1,200 to 1,300", "anywhere between 60 and 80" is the middle
      s = s.replace(/\b(between|roughly|around|about|approx(?:imately)?|maybe|like)\s+((?:rs\.?|₹|s\$|\$)\s*)?(\d[\d,]*)\s*(to|-|and|or)\s*(?:rs\.?|₹|s\$|\$)?\s*(\d[\d,]*)(?![\d.])/gi, (m, w, c, a, j, b) => { const x = Number(a.replace(/,/g, '')), y = Number(b.replace(/,/g, '')); if (/^and$/i.test(j) && !/^between$/i.test(w)) return m; return y > x && y <= x * 1.6 && x >= 10 ? (/^between$/i.test(w) ? '' : w + ' ') + (c || '') + numTxt((x + y) / 2) : m; });
      // Singapore "68++" is before service charge and GST: the final amount said after it stands; alone, it's worked out
      s = s.replace(/(?:(?:s\$|\$)\s*)?(\d[\d,]*(?:\.\d+)?)\s*\+\+/g, (m, a, off, all) => /\d/.test(all.slice(off + m.length)) ? ' ' : (cur === 'SGD' ? numTxt(parseFloat(a.replace(/,/g, '')) * 1.1 * 1.09) : a));
      // "RM250, about 75 Sing dollars": the second is only what it comes to in another currency
      s = s.replace(/,?\s*(?:about|around|approx\.?|approximately|roughly|which is(?: about| around)?|that's(?: about| around)?|so about|~|=)\s*(?:s\$|\$|₹|rs\.?|inr|sgd|usd|myr|rm)?\s*\d[\d,.]*\s*(?:sing(?:apore)?\s+dollars?|sgd|dollars?|rupees|inr|usd|ringgit|bucks)\b/gi, (m, off, all) => /(?:₹|rs\.?|inr|s\$|\$|usd|sgd|rm|myr|baht|thb|€|£|aed)\s*\d|\d\s*(?:rupees|baht|ringgit|euros?|dirhams?|dollars?|sgd|usd|inr|aed|thb|myr)\b/i.test(all.slice(0, off)) ? '' : m);
      return s;
    } catch (_) { return s0; }
  }
  // the note as said; sums are worked out first ("INR 300 + INR 200" reads as INR 500), d.math says how
  /* ---------- 1.19: money that moves rather than gets spent ----------
     Card bills, EMIs, cash from an ATM and wallet top-ups: the card asks whether to count them (flowOf → d.flow).
     Savings (FD, PPF, "moved to savings") are investments; money between your own accounts is never spending. */
  const FLOW_BANKS = 'hdfc|icici|sbi|axis|kotak|amex|american express|citi|citibank|hsbc|standard chartered|sc|rbl|indusind|yes bank|idfc|idfc first|au|bob|onecard|one card|scapia|slice|uni|dbs|ocbc|uob|maybank|posb|chase|capital one|discover|barclays|bofa|wells fargo';
  const FLOW_SPENT = /\b(spent|spend|bought|buy|ordered|for (?:lunch|dinner|food|groceries|auto|cab|taxi)|take ?out|takeaway|takeout)\b/;
  const FLOW_KIN = 'mom|mum|mummy|mother|maa|amma|dad|papa|father|pappa|bhai|brother|sister|didi|behen|wife|husband|son|daughter|beta|beti|friend|bro|sis|uncle|aunty|aunt|chacha|mama|nana|nani|dadi|dada|sasur|saas';
  const FLOW_NOTWHO = /^(this|last|next|that|it|let|what|month|week|year|day|today|yesterday|tomorrow|night|morning|evening|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|one|everyone|someone|card|bank|hdfc|icici|sbi|axis|kotak|amex)$/;
  const FLOW_BANK_NAME = { hdfc: 'HDFC', icici: 'ICICI', sbi: 'SBI', axis: 'Axis', kotak: 'Kotak', amex: 'Amex', 'american express': 'Amex', citi: 'Citi', citibank: 'Citibank', hsbc: 'HSBC', 'standard chartered': 'Standard Chartered', sc: 'SC', rbl: 'RBL', indusind: 'IndusInd', 'yes bank': 'Yes Bank', idfc: 'IDFC', 'idfc first': 'IDFC First', au: 'AU', bob: 'BOB', onecard: 'OneCard', 'one card': 'OneCard', scapia: 'Scapia', slice: 'Slice', uni: 'Uni', dbs: 'DBS', ocbc: 'OCBC', uob: 'UOB', maybank: 'Maybank', posb: 'POSB', chase: 'Chase', 'capital one': 'Capital One', discover: 'Discover', barclays: 'Barclays', bofa: 'BofA', 'wells fargo': 'Wells Fargo', pnb: 'PNB', canara: 'Canara', federal: 'Federal', iob: 'IOB', boi: 'BOI', union: 'Union' };
  function flowClean(raw) { return String(raw || '').toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9'$₹ ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  const flowCap = s => s.replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
  const flowName = w => { w = String(w || '').trim(); return FLOW_BANK_NAME[w] || (w.length <= 3 ? w.toUpperCase() : flowCap(w)); };
  /* 1.19: which kind of money move a note is. "strong" means the wording itself says so ("card bill", "from ATM", "top up Paytm",
     "in FD", "to my SBI account"); anything weaker counts only when nothing else in the note was recognised (applyFlow), so plain
     spending that merely looks like one ("auto to MG Rd", "take out dinner", "petrol, card payment") always stays spending. */
  function flowOf(raw, people) {
    const t = (' ' + flowClean(String(raw || '').replace(/(\d),(?=\d)/g, '$1').replace(/(\d)\.(\d)/g, '$1$2')) + ' ').replace(/(\d)\s*cc\b/g, '$1 ccm');
    const B = '(' + FLOW_BANKS + ')';
    // fees, interest and charges on a card or a loan are spending, said plainly
    const fee = /\b(late fee|annual fee|joining fee|renewal fee|processing fee|interest|finance charges?|gst on|penalty|overlimit|over limit|bounce|bounced|charges?)\b/.test(t);
    const kin = new RegExp('\\b(' + FLOW_KIN + ")(?:'s|s)?\\b").exec(t);
    const named = (people || []).map(p => String(p || '').toLowerCase().trim()).filter(p => p.length > 1).find(p => new RegExp('\\b' + p.replace(/[^a-z0-9 ]/g, '') + "(?:'s|s)?\\b").test(t));
    // ---- card bills ----
    const cardWord = /\b(credit ?card|cc|card|amex|american express)\b/.test(t);
    const billStrong = /\b(credit ?card|cc|card|amex|american express)\s+(?:ka\s+|ki\s+|ke\s+)?(bill|bills|dues|due|statement|outstanding)\b/.test(t) || /\b(bill|dues|statement|outstanding)\s+of\s+(?:my\s+)?(?:[a-z]+\s+)?(?:credit ?card|card|cc|amex)\b/.test(t) || new RegExp('\\b' + B + '\\s+(?:credit\\s*card\\s+|card\\s+|cc\\s+)?(?:bill|dues|statement|outstanding)\\b').exec(t) && !/\b(slice|uni|bob|au|sc|union|federal|discover)\s+(?:bill|dues|statement|outstanding)\b/.test(t);
    const payee = /\bpaid\s+([a-z]+)/.exec(t);
    const buyOnCard = /\bat\s+[a-z]/.test(t) || /\bfrom\s+(?:my\s+)?(?:[a-z]+\s+)?(?:credit\s*)?card\b/.test(t) || (payee && !new RegExp('^(?:' + FLOW_BANKS + '|credit|card|cc|amex|american|my|the|a|off|rs|bill|dues|full|total|minimum|min|it|to|for|on|via|by)$').test(payee[1]));
    const billWeak = /\b(?:transferred|transfer|moved|sent)\b[^]*\b(?:to|into)\s+my\s+(?:[a-z]+\s+)?(?:credit\s*card|card|cc|amex)\b/.test(t) || !buyOnCard && (new RegExp('\\b' + B + '\\s+(?:\\d+\\s*k?\\s+)?(?:credit\\s*)?card\\b').test(t) || /\b(credit ?card|cc|amex|american express)\b/.test(t)) && /\b(payment|paid|pay|paying|cleared?|clearing|settled?)\b/.test(t) && !/\bcard\s+(?:printing|print|machine|swipe|replacement|holder|cover|reader|delivery|issuance|kit|fee|charges?)\b|\bnew\s+(?:[a-z]+\s+)?card\b/.test(t);
    const notACard = /\b(debit card|gift card|sim card|card ?board|cards? (?:game|holder|reader|cover|case)|greeting card|birthday card|wedding card|invitation card|visiting card|business cards?|id card|pan card|aadhaar card|aadhar card|metro card|ez ?link card|memory card|sd card|graphics card|video card|sound card|scratch card|playing cards?|tarot|swiped|tapped)\b/.test(t);
    const onCard = new RegExp('\\b(?:by|with|on|using|via|through|from)\\s+(?:my\\s+|the\\s+|a\\s+)?(?:' + FLOW_BANKS + ')?\\s*(?:credit\\s*)?(?:card|cc|amex)?\\b(?!\\s+(?:bill|dues|statement|outstanding))').exec(t);
    const paidOnCard = !billStrong && onCard && /\b(?:by|with|on|using|via|through)\s+(?:my\s+|the\s+|a\s+)?(?:[a-z]+\s+)?(?:credit\s*)?(?:card|cc|amex)\b|\b(?:with|using|via|through)\s+(?:my\s+)?(?:hdfc|icici|sbi|axis|kotak|amex|citi|hsbc|rbl|indusind|idfc|onecard|scapia|dbs|ocbc|uob|chase|discover|barclays)\b/.test(t);
    if ((billStrong || billWeak) && !notACard && !paidOnCard) {
      if (fee) return null; // "card late fee 500": spending
      // someone else's card bill: spending, in their bucket, no question
      const poss = /\b([a-z]+)'s\s+(?:[a-z]+\s+){0,2}(?:credit ?card|card|cc|amex|bill)\b/.exec(t);
      const who = kin ? kin[1] : named ? named : poss && !FLOW_NOTWHO.test(poss[1]) && poss[1] !== 'my' ? poss[1] : /\b(her|his|their)\s+(?:[a-z]+\s+)?(?:credit ?card|card|cc|amex)\b/.test(t) ? 'their' : '';
      if (who) return who === 'their' ? { kind: 'other', title: 'Card bill' } : { kind: 'other', person: who, title: flowCap(who) + '’s card bill' };
      // the card's bank: the one next to "card"/"bill", not the account it was paid from
      const near = new RegExp('\\b' + B + '\\s+(?:[a-z0-9]+\\s+)?(?:credit\\s*card|card|cc|bill|dues|statement)\\b').exec(t) || (/\bamex\b|\bamerican express\b/.test(t) ? [0, /\bamex\b/.test(t) ? 'amex' : 'american express'] : null);
      const any = new RegExp('(?:^|\\s)(?!from\\s|via\\s|using\\s)(?:[a-z]+\\s)?' + B + '\\b').exec(t.replace(/\b(?:from|via|using|through)\s+(?:my\s+)?[a-z]+(?:\s+bank)?(?:\s+account)?\b/g, ' '));
      const b = near ? near[1] : any ? any[1] : '';
      return { kind: 'bill', key: b || 'card', title: (b ? flowName(b) + ' card bill' : 'Card bill'), strong: billStrong };
    }
    // ---- savings (beside SIPs, under the Investments switch); before EMIs so "RD instalment" is savings ----
    const kinFor = kin && new RegExp('\\b(?:for|of)\\s+(?:my\\s+)?(?:' + FLOW_KIN + ")(?:'s)?\\b|\\b(?:" + FLOW_KIN + ')\\s+(?:ke|ki|ka)\\s+liye\\b').test(t) && !new RegExp('\\b(?:to|gave|give|sent|diye|diya)\\s+(?:my\\s+)?(?:' + FLOW_KIN + ')\\b').test(t);
    if (!/\b(interest|matured|maturity|broke|break|closed|withdr\w*|redeem\w*|from (?:my )?(?:fd|rd|ppf))\b/.test(t) && (!kin || kinFor) && !named && !/\b(?:his|her|their)\s+(?:fd|rd|ppf|nps)\b/.test(t) && !/\bsrs\s+(?:bus|travels?|tickets?|cinemas?|movie)\b/.test(t)) {
      const P = '(fd|fds|fixed deposit|recurring deposit|ppf|nps|vpf|sukanya samriddhi|ssy|cpf top ?up|cpf|srs)';
      const MV = /\b(put|putting|invested|invest|deposited|deposit|transferred|transfer|moved|move|added|add|kept|parked|daale|dala|dale|jama)\b/.test(t);
      const rd = /\b(?:opened|booked|started|renewed)\s+(?:an?\s+|my\s+|new\s+)?rd\b|^\s(?:my\s+)?rd\s+\d+\s*(?:k|lakh|lakhs)?\s*$|(?<!\b(?:to|at|on|near|from|via|in|into)\s)\b(?:an|my|new)\s+rd\b(?=\s+(?:\d|of\b|instal|deposit|account|contribution))|\brd\s+(?:instal\w*|deposit|account|contribution|payment)\b/.test(t) || (/\b(put|putting|invested|invest|deposited|deposit|added|daale|dala|jama)\b/.test(t) && /\b(?:in|into)\s+(?:my\s+|an?\s+|new\s+)?rd\b/.test(t));
      let S = new RegExp('\\b' + P + '\\b').exec(t) || /\bsukanya\s+(?:account|yojana|deposit)\b/.exec(t) && [0, 'sukanya'] || (rd ? [0, 'rd'] : null);
      const BK = '(?:(?:' + FLOW_BANKS + ')\\s+|my\\s+|new\\s+|an?\\s+)?';
      const AMT = '(?:rs\\s+|₹\\s*)?\\d[\\d,.]*\\s*(?:k|lakh|lakhs|l|cr)?';
      const tK = kinFor ? t.replace(new RegExp('\\s(?:for|of)\\s+(?:my\\s+)?(?:' + FLOW_KIN + ")(?:'s)?(?:\\s+[a-z]+)?\\s*$"), ' ') : t; // "ssy 5000 for beti"
      const MON = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
      let tQ = tK; for (let n = 0; n < 3; n++) tQ = tQ.replace(new RegExp('\\s(?:today|yesterday|tonight|last\\s+(?:week|month|year)|this\\s+(?:week|month|year)|on\\s+\\w+|for\\s+\\d+\\s+(?:months?|years?|yrs?)|for\\s+(?:' + MON + ')|per\\s+month|monthly|at\\s+\\d+\\s*%?|(?:(?:in|at|with)\\s+)?(?:' + FLOW_BANKS + '))\\s*$'), ' ');
      const rdOnly = new RegExp('^\\s(?:my\\s+)?rd\\s+' + AMT + '\\s*$|^\\s' + AMT + '\\s+(?:in|into)\\s+(?:my\\s+|an?\\s+)?rd\\s*$').test(tQ);
      if (!S && rdOnly) S = [0, 'rd'];
      const only = new RegExp('^\\s' + BK + P + '(?:\\s+(?:deposit|instal\\w*|contribution|account|top ?up))?\\s+(?:of\\s+)?' + AMT + '(?:\\s+(?:at|in|with)\\s+(?:' + FLOW_BANKS + '))?\\s*$').test(tQ) || new RegExp('^\\s' + AMT + '\\s+(?:in\\s+|into\\s+|for\\s+|to\\s+)?' + BK + P + '(?:\\s+(?:at|in|with)\\s+(?:' + FLOW_BANKS + '))?\\s*$').test(tQ);
      const verbS = only || rd || (MV && new RegExp('\\b(?:in|into|to|towards|for)\\s+(?:my\\s+|an?\\s+|new\\s+|the\\s+)?(?:[a-z]+\\s+)?' + P + '\\b').test(t)) || new RegExp('\\b' + P + '\\s+(?:deposit|instal\\w*|contribution|top ?up|booked|opened|kiya|karwaya|karwai)\\b').test(t) || new RegExp('\\b(?:opened|booked|started|made|invested|deposited|karwai|karwaya|khola|kholi)\\s+(?:an?\\s+|my\\s+|new\\s+|one\\s+)?' + P + '\\b').test(t) || /\bsukanya\s+(?:account|yojana|deposit)\b/.test(t);
      const sgOnly = S && /^(srs|cpf|cpf top ?up)$/.test(S[1]) && !(/\b(?:srs|cpf)\s+(?:contribution|top ?up|account|deposit)\b/.test(t) || (MV && /\b(?:to|into|in)\s+(?:my\s+)?(?:srs|cpf)\b/.test(t)));
      if (S && (verbS || rdOnly) && !sgOnly) { const k = S[1]; const n = { fd: 'Fixed deposit', fds: 'Fixed deposit', 'fixed deposit': 'Fixed deposit', rd: 'Recurring deposit', 'recurring deposit': 'Recurring deposit', ppf: 'PPF', nps: 'NPS', vpf: 'VPF', sukanya: 'Sukanya Samriddhi', 'sukanya samriddhi': 'Sukanya Samriddhi', ssy: 'Sukanya Samriddhi', cpf: 'CPF top-up', srs: 'SRS' }[k] || (k.startsWith('cpf') ? 'CPF top-up' : flowCap(k)); return { kind: 'savings', title: n, strong: true }; }
      if (!/\bfrom\s+(?:my\s+)?(?:own\s+)?(?:[a-z]+\s+){0,2}?(?:account|acct|current|salary|bank)\b/.test(t) && /\b(moved|move|put|transferred|transfer|sent|added|parked|kept|saved)\b[^]*\b(?:to|in|into)\s+(?:my\s+)?(?:savings|saving account|savings account|piggy bank|emergency fund)\b/.test(t) && !kin && !named) return { kind: 'savings', title: 'Savings', strong: true };
    }
    // ---- EMIs ----
    if (/\b(emi|emis|instal{1,2}ments?)\b/.test(t) && !/\b(?:transferred|moved|sent)\b[^]*\b(?:to|into)\s+my\s+(?:[a-z]+\s+){0,2}?(?:account|acct)\b/.test(t)) {
      if (/\b(home|house|housing|flat|apartment|property|plot|car|bike|scooter|personal|education|student|gold|business|mortgage)\s+loan\b|\bloan\b|\b(home|house|flat|car|bike)\s+(?:emi|emis|instal{1,2}ments?|kist|kisht)\b|\b(?:emi|emis|instal{1,2}ments?)\s+(?:for|of|on)\s+(?:my\s+|the\s+|new\s+)?(?:home|house|housing|flat|apartment|property|car|bike)\b/.test(t)) return null; // a loan's EMI: spending, no question
      if (fee) return null;
      if (/\b(fee|fees|tax|taxes|maintenance|tuition|coaching|booking|admission|school|college|gym|rent|deposit)\b/.test(t)) return null; // a fee or a tax paid in parts is spending
      if (/\b(?:with|for|to|and|from)\s+Emi\b/.test(String(raw || '')) || /\bEmi\b(?!\s*\d)/.test(String(raw || '')) && !/\b(?:EMI|emi)\b/.test(String(raw || ''))) return null; // someone called Emi
      if (/\b(sip|sips|mutual funds?|mf|lic|insurance|premium|chit|policy|stocks?|shares?)\b/.test(t)) return null; // an investment's or a policy's instalment
      if (/\b(bought|purchased|buy|got|kharida|kharidi|liya|li)\b[^]*\bon\s+(?:no ?cost\s+)?emis?\b/.test(t) || /\d[\d,.]*\s*(?:k|lakh)?\s+on\s+(?:no ?cost\s+)?emis?\s*$/.test(t)) return null;
      if (/\bwith\s+emi\b/.test(t) && !/\bEMI\b/.test(String(raw || '')) && !/\bemi\s+(?:for|of|on|paid)\b/.test(t)) return null;
      // bought on EMI ("laptop 60000 on 6 month emi", "fridge on hdfc card emi"): the full price, plain spending
      const onEmi = new RegExp('\\b(?:on|in|via|through|using|with|into|to)\\s+(?:(?:no|cost|\\d+|months?|mo|credit|card|my|the|a|easy|bank|bajaj|finserv|' + FLOW_BANKS + ')\\s+){0,4}(?:emis?|instal\\w*)\\b').test(t) || /\bconverted\s+(?:to|into)\s+emi/.test(t) || /\d+\s*(?:months?|mo)\s+emi\b/.test(t);
      if ((onEmi && !/\b(paid|pay|paying|spent)\b/.test(t)) || /\d\s*(?:k|lakh)?\s+no ?cost\s+emis?\b/.test(t)) return null;
      // someone else's EMI: family money, said as it is
      const possE = /\b([a-z]+)'s\s+(?:[a-z]+\s+)?(?:emi|emis|instal)/.exec(t);
      if (kin || named || /\b(?:his|her|their)\s+(?:[a-z]+\s+)?(?:emi|emis|instal)/.test(t) || (possE && !FLOW_NOTWHO.test(possE[1]))) return null; // someone called Emi // bought on EMI: the full price, plain spending
      const DROP = /\b(paid|pay|paying|my|the|a|an|for|of|on|this|that|month'?s?|monthly|first|second|third|last|next|rs|inr|rupees|no|cost|today|yesterday|tomorrow|kal|aaj|ka|ki|ke|wala|wali|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|\d+(?:st|nd|rd|th))\b/g;
      const m = /\b(?:emi|emis|instal{1,2}ments?)\b(?:\s+(?:for|of|on)\s+(?:my |the |a |new )?([a-z0-9][a-z0-9 ]{1,24}?))?(?=\s+\d|\s*$|\s+(?:paid|today|yesterday|this|last|and)\b)/.exec(t);
      let before = /(?:^|\s)((?:[a-z0-9]+\s+)?[a-z0-9]+)\s+(?:no cost |no-cost )?(?:emi|emis|instal{1,2}ments?)\b/.exec(t);
      if (before && /\b(account|acct|bank|transferred|sent|moved|to|for|from)\b/.test(before[1])) before = null;
      const after = /\b(?:for|of|on)\s+(?:my\s+|the\s+|a\s+|new\s+)?([a-z][a-z0-9 ]{1,20}?)(?=\s+\d|\s*$)/.exec(t);
      const itemOf = x => String(x || '').replace(DROP, ' ').replace(/\s+/g, ' ').trim().replace(/\b\d+\s*(?:k|lakh|lakhs|months?|mo)?\b/g, ' ').replace(new RegExp('\\b(?:credit|card|' + FLOW_BANKS + ')\\b', 'g'), ' ').replace(/\s+/g, ' ').trim();
      let item = [m && m[1], before && !/^(?:no cost|no|cost)$/.test(before[1].trim()) ? before[1] : '', after && after[1]].map(itemOf).find(Boolean) || '';
      if (item.split(' ').length > 3) item = item.split(' ').slice(-2).join(' ');
      // the item as you wrote it ("iPhone"), capitalised only when you wrote it all in small letters
      if (item) { const m2 = new RegExp('\\b' + item.replace(/[^a-z0-9 ]/g, '').replace(/ /g, '\\s+') + '\\b', 'i').exec(String(raw || '')); const w = m2 ? m2[0] : item; item = w === w.toLowerCase() ? flowCap(w) : w; }
      return { kind: 'emi', key: item.toLowerCase() || 'emi', item, title: item ? item + ' EMI' : 'EMI', strong: true };
    }
    // ---- cash taken out ----
    if (!/\bfrom (?:my )?(?:fd|savings|ppf|e?pf|rd|nps|sips?|mutual funds?|mf|investments?|stocks?|shares?|demat|zerodha|groww|upstox|broker)\b/.test(t) && !/\b(?:e?pf|ppf|fd|rd|nps|vpf|mf|mutual funds?|sips?|demat|zerodha|groww|upstox|stocks?|shares?|investments?)\s+withdraw\w*\b/.test(t) && !/\b(fee|charges?)\b/.test(t) && !/\batm\s+(?:card|pin|machine)\b/.test(t)) {
      const cashStrong = /\b(?:from|at)\s+(?:the\s+|an\s+)?atm\b|\batm\s+(?:se|withdrawal|cash)\b|\bcash\s+(?:from\s+)?atm\b|^\s(?:rs\s+|₹\s*)?\d[\d,.]*k?\s+atm\s*$|^\satm\s+(?:rs\s+|₹\s*)?\d[\d,.]*k?\s*$|\b(?:withdrew|withdrawn|withdrawal|withdraw)\b/.test(t) || (/\bnik(?:a|aa)l[aei]\b/.test(t) && /\b(atm|cash|paise|paisa|rupaye|rupees|rs)\b/.test(t)) || /\b(?:took|take|taken)\s+out\s+(?:rs\s+|₹\s*)?(?:\d[\d,.]*k?\s+)?(?:cash|money|paise|paisa)\b/.test(t) || /\bcash\s+(?:withdrawal|out)\b/.test(t);
      const cashWeak = /(?<!\b(?:to|near|towards|opposite)\s+(?:[a-z]+\s+)?)\batm\b/.test(t) || /\b(?:took|taken)\s+out\s+(?:rs\s+|₹\s*)?(?:\d|cash|money|paise)/.test(t) || /\bcash out\b/.test(t);
      const purpose = /\bfor\s+[a-z]|\bke\s+liye\b|\bliye\b|\b(?:paid|pay|paying)\b/.test(t);
      if (kin || named || /\b(gave|give|given|giving|diye|diya|handed)\b/.test(t)) return null; // cash handed to someone: spending or a loan
      if ((cashStrong || cashWeak) && !FLOW_SPENT.test(t)) return { kind: 'cash', key: 'cash', title: 'Cash' + (/\batm\b/.test(t) ? ' from ATM' : ''), strong: cashStrong && !purpose };
    }
    // ---- wallets topped up (the wallet named, with a top-up word; paying from a wallet is spending) ----
    const W = /\b(paytm|phonepe|phone pe|amazon pay|mobikwik|freecharge|ola money|airtel money|jiomoney|jio money|grabpay|grab pay|shopeepay|touch n go|tng|gopay|apple cash|venmo|paypal)\b/.exec(t) || /\b(ovo|dana)\b(?=\s+(?:wallet|top ?up|topup))/.exec(t);
    const topUp = (/\b(add|added|adding|load|loaded|loading|top ?up|topped up|topup|reload|reloaded)\b/.test(t) && !/\badded\s+(?:a\s+)?(?:tip|to cart|cart|topping)/.test(t)) || /\b(?:mein|me|main)\s+(?:\S+\s+){0,2}(?:daale|dale|dala|daala)\b/.test(t) || /\b(?:put|transferred|transfer|moved|sent)\b[^]*\b(?:to|in|into)\s+(?:my\s+)?(?:[a-z]+\s+){0,2}wallet\b/.test(t);
    const payFrom = /\b(?:paytm|phonepe|phone pe|amazon pay|mobikwik|gpay|google pay|wallet)\s+(?:se|pe|par|through|via)\b/.test(t) || /\b(?:via|using|through|from|with|se|by)\s+(?:my\s+)?(?:paytm|phonepe|phone pe|amazon pay|mobikwik|freecharge|ola money|airtel money|jio ?money|grab ?pay|shopee ?pay|touch n go|tng|gopay|ovo|dana|apple cash|venmo|paypal|wallet)\b/.test(t);
    if ((W || /\bwallet\b/.test(t)) && topUp && !payFrom && !/\b(paid|pay|bought|spent|ordered|cashback|refund|got back|received|recharge|recharged|bill|leather|new wallet|buy|purchase)\b/.test(t.replace(/\b(amazon pay|apple pay|google pay|samsung pay|grab ?pay|shopee ?pay|go ?pay)\b/g, ' '))) {
      const w = !W ? '' : ({ 'phone pe': 'PhonePe', phonepe: 'PhonePe', paytm: 'Paytm', 'amazon pay': 'Amazon Pay', 'grab pay': 'GrabPay', grabpay: 'GrabPay', tng: 'Touch n Go', 'touch n go': 'Touch n Go', mobikwik: 'MobiKwik', jiomoney: 'JioMoney', 'jio money': 'JioMoney', paypal: 'PayPal', 'apple cash': 'Apple Cash', 'ola money': 'Ola Money', 'airtel money': 'Airtel Money' }[W[1]] || flowCap(W[1]));
      return { kind: 'wallet', key: w.toLowerCase() || 'wallet', item: w, title: w ? (/\bbalance\b/.test(t) ? w + ' balance' : w + ' wallet') : 'Wallet', strong: true };
    }
    // ---- between your own accounts (never spending, never income) ----
    const acct = '(?:account|acct|bank account|bank|a c(?=\\s*(?:$|\\d|for\\b|from\\b|to\\b|into\\b|and\\b|today\\b|yesterday\\b)))(?=\\s*(?:$|\\d|for\\b|from\\b|to\\b|into\\b|and\\b|today\\b|yesterday\\b|via\\b|using\\b|through\\b|se\\b|mein?\\b|in\\b|on\\b|account\\b|acct\\b|rs\\b|inr\\b))';
    const toMy = new RegExp('\\b(?:to|into)\\s+my\\s+(?:own\\s+)?((?:[a-z]+\\s+){0,2}?)' + acct + '\\b').exec(t);
    const fromMy = new RegExp('\\bfrom\\s+my\\s+(?:own\\s+)?((?:[a-z]+\\s+){0,2}?)' + acct + '\\b').exec(t);
    const ownWord = w => !w.trim() || w.trim().split(/\s+/).every(x => FLOW_BANK_NAME[x] || new RegExp('^(?:' + FLOW_BANKS + ')$').test(x) || /^(own|other|second|2nd|another|savings|saving|current|salary|joint|nre|nro|bank|fixed|sb)$/.test(x));
    const someone = (toMy && !ownWord(toMy[1])) || (fromMy && !ownWord(fromMy[1])) || /\b(loan|mortgage)\b/.test(t) || /\bto\s+(?!my\b)[a-z]+\b(?!\s+(?:account|acct|bank))/.test(t.replace(/\bfrom\b[^]*$/, '').replace(/\b(?:to|into)\s+my\b[^]*$/, '')) && !toMy;
    const both = !!(toMy && fromMy) || /\bfrom (?:my )?savings (?:account )?to (?:my )?current\b|\bfrom (?:my )?current (?:account )?to (?:my )?savings\b|\bbetween (?:my )?(?:own )?accounts\b/.test(t);
    const theirs = /^\s*(?!i\b|we\b|me\b|maine\b|just\b|today\b|yesterday\b|aaj\b|kal\b|also\b|then\b|finally\b)[a-z]+(?:\s+[a-z]+)?\s+(?:sent|transferred|moved|bheje|bheja)\b/.test(t) || /\b(got|received|credited|recieved)\b/.test(t);
    if (/\b(moved|move|transferred|transfer|sent|send|bheje|bheja|dale|daale)\b/.test(t) && (toMy || both) && !someone && !kin && !named && !theirs) {
      const nm = toMy && toMy[1].trim() ? 'To ' + flowName(toMy[1].trim()) + ' account' : 'Between accounts';
      return { kind: 'account', title: nm, strong: both || !!toMy, both };
    }
    return null;
  }

  const FLOW_LOANS = ['lent', 'borrowed', 'repaid_to_me', 'repaid_by_me'];
  const FLOW_WORDS = new RegExp('\\b(?:' + FLOW_BANKS + '|credit|card|cards|cc|bill|bills|dues|due|statement|outstanding|payment|paid|pay|paying|cleared?|clearing|settled?|atm|cash|withdrew|withdrawn|withdrawal|withdraw|took|take|taken|out|nikala|nikale|nikali|nikaale|money|paise|paisa|wallet|balance|paytm|phonepe|phone pe|amazon pay|mobikwik|freecharge|ola money|airtel money|jiomoney|jio money|grabpay|grab pay|shopeepay|touch n go|tng|gopay|ovo|dana|apple cash|venmo|paypal|top|up|topup|topped|add|added|adding|load|loaded|reload|reloaded|put|transferred|transfer|moved|move|sent|send|my|own|to|into|in|from|at|account|acct|bank|fd|fds|fixed|deposit|rd|recurring|ppf|nps|vpf|ssy|sukanya|samriddhi|cpf|srs|savings|saving|current|salary|se|pe|par|ki|ka|ke|me|mein|the|a|an|of|for|on|with|rs|inr|rupees|rupaye|today|yesterday|kal|aaj|and|via|using|through|by|this|last|month|months|monthly)\\b', 'g');
  // 1.19: what a note says once its money-move words are taken out; something left that's spending ("electricity", "dinner", "petrol")
  // means it IS that spending, said with a card, cash or a wallet
  function flowRest(raw) { return flowClean(raw).replace(/\d[\d,.]*\s*(?:k|lakh|lakhs|l|cr)?\b/g, ' ').replace(FLOW_WORDS, ' ').replace(/\s+/g, ' ').trim(); }
  function flowGuard(f, d, raw) {
    if (!f || f.kind === 'emi' || f.kind === 'other') return f;
    const plain = d && (d.type === 'expense' || d.type === undefined) && d.bucket && d.bucket !== 'misc' && d.bucket !== 'investments' && d.bucket !== 'transfers' && d.confident !== false;
    if (!plain) return f;
    if (!f.strong) return null;
    const rest = flowRest(f.kind === 'bill' ? flowClean(raw).replace(new RegExp('\\b[a-z]+(?:\\s+[a-z]+)?\\s+(?=(?:' + FLOW_BANKS + ')\\s+(?:credit\\s*)?card\\b)'), ' ') : raw); if (!rest) return f;
    const c = classifyExpense(rest);
    return c && c[0] && c[0] !== 'misc' ? null : f;
  }
  function applyFlow(d, raw, ctx) {
    if (!d || FLOW_LOANS.includes(d.type) || d.type === 'refund' || d.split || d.splitN) return d;
    const f = flowGuard(flowOf(raw, ctx && ctx.people), d, raw); if (!f) return d;
    if (d.type === 'income' && !(f.kind === 'account' && f.both)) return d; // "salary 50000 to my SBI account" is income
    // plain spending the parser was sure of stays spending unless the words themselves say otherwise
    if (f.kind === 'other') { if (f.title && (d.type === 'expense')) { d.title = f.title; d.flowOther = true; } return d; } // someone else's bill: spending, no question
    if (d.type === 'investment' && f.kind !== 'savings') return d; // a SIP or a fund stays an investment
    d.flowFrom = d.type;
    if (f.kind === 'savings') { d.type = 'investment'; d.bucket = 'investments'; d.sub = 'Savings'; d.title = f.title; d.flowSet = 'savings'; d.warnBucket = false; d.choices = null; d.missing = null; d.away = null; return d; }
    if (f.kind === 'account') { d.type = 'transfer'; d.bucket = 'transfers'; d.sub = 'Between accounts'; d.title = f.title; d.flowSet = 'account'; d.warnBucket = false; d.choices = null; d.missing = null; d.away = null; d.person = null; return d; }
    if (d.type !== 'expense') return d;
    // counted as spending, these sit in Misc (card bills, cash) or where Sterling put them (EMIs, wallets)
    const plainB = f.kind === 'bill' || f.kind === 'cash' || !bucketById(d.bucket);
    d.flow = { kind: f.kind, key: f.key, item: f.item || '', title: f.title, bucket: plainB ? 'misc' : d.bucket, sub: plainB ? null : (d.sub || null) };
    d.bucket = d.flow.bucket; d.sub = d.flow.sub; d.title = f.title; d.warnBucket = false; d.choices = null; d.missing = null;
    return d;
  }
  function parseText(raw, ctx) {
    SRC_WORDS = new Set(((ctx && ctx.incomeSources) || []).flatMap(x => String(x).toLowerCase().split(/\s+/)).filter(w => w.length > 1));
    const said = normSay(raw, ctx);
    const d = parseTextS(said, ctx);
    if (said !== String(raw == null ? '' : raw)) d.raw = String(raw || '').trim();
    return applyFlow(d, raw, ctx);
  }
  function parseTextS(raw, ctx) {
    let scan = null;
    try { scan = mathScan(String(raw || '')); } catch (_) { scan = null; }
    if (!scan || !scan.groups.length) return parseText1(raw, ctx);
    const d = parseText1(scan.text, ctx);
    const g = scan.groups.find(x => d.amount != null && Math.abs(x.v - d.amount) < 0.005);
    if (!g) return parseText1(raw, ctx); // the sum isn't the amount ("4x4 rental 3000"): read it as before
    if (g.fee && !(d.type === 'expense' || d.type === 'refund')) return parseText1(raw, ctx); // "salary 50000 and 5000 tax": tax is taken out of pay, a tip isn't lent
    d.math = g.math;
    d.raw = String(raw || '').trim();
    d.title = describe(d.raw, d).title; // "dinner 3000 plus 300 tip" reads "Dinner + tip"
    return d;
  }
  function parseText1(raw, ctx) {
    ctx = ctx || {};
    const tt = String(raw || '').toLowerCase().replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
    const place = findPlace(tt);
    const pack = ctx.onTrip ? null : place ? (packIds().includes(place.id) && !REGIONS.includes(place.id) ? place.id : null) : foreignPack(tt);
    const packCountry = !place && pack && COUNTRY_INFO[pack] ? COUNTRY_INFO[pack] : null;
    // "$5" next to Singapore is Singapore dollars
    let c2 = ctx;
    const near = place || (packCountry ? { cur: packCountry.cur } : null);
    if (near && PLACE_DOLLARS.has(near.cur) && !CUR_WORDS.some(([, re]) => re.test(tt)) && /\$|\bdollars?\b|\bbucks\b/.test(tt)) c2 = Object.assign({}, ctx, { dollar: near.cur });
    const keep = REGIONS;
    if (pack) { REGIONS = REGIONS.concat([pack]); DET_CACHE.k = null; }
    let d;
    try { d = parseText0(raw, c2); } finally { if (pack) { REGIONS = keep; DET_CACHE.k = null; } }
    if (d.type === 'expense' || d.type === 'refund') {
      const home = String(ctx.homeCountry || 'in').toLowerCase();
      const named = CUR_WORDS.find(([, re]) => re.test(tt));
      const viaCur = named && CUR_COUNTRY[named[0]] && COUNTRY_INFO[CUR_COUNTRY[named[0]]] ? COUNTRY_INFO[CUR_COUNTRY[named[0]]] : null;
      const det = detect(tt);
      const booking = (d.bucket === 'travel' && ['Flights', 'Stay', 'Visa & fees'].includes(d.sub)) || det.has('flight') || det.has('stay') || det.has('visa');
      const tripWord = /\b(trip|holiday|vacation|getaway|honeymoon)\b/.test(tt);
      let a = null;
      if (place) a = { id: place.id, country: place.country, cur: place.cur, place: place.place, how: 'place' };
      else if (viaCur) a = { id: viaCur.id, country: viaCur.name, cur: viaCur.cur, place: null, how: 'currency' };
      else if (packCountry) a = { id: packCountry.id, country: packCountry.name, cur: packCountry.cur, place: null, how: 'word' };
      // on a trip, a place at home counts too: its money isn't the trip's
      if (a && (a.id !== home || booking || tripWord || ctx.onTrip)) { a.booking = booking; a.home = a.id === home; a.curSaid = !!named || /\$|\bdollars?\b|\bbucks\b/.test(tt); d.away = a; }
    }
    return d;
  }
  function parseText0(raw, ctx) {
    ctx = ctx || {};
    const today = ctx.today || new Date();
    const people = ctx.people || [];
    const sources = ctx.incomeSources || ['Salary'];
    const learn = ctx.learn || {};
    const t = ' ' + String(raw || '').toLowerCase().replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim() + ' ';
    const tt = t.trim();

    let type = detectType(tt, sources, people);
    // income in "dollars" is US dollars even while travelling somewhere with its own dollar
    let { amount, currency } = parseAmount(tt, { currency: ctx.currency, dollar: type === 'income' ? 'USD' : ctx.dollar });
    if (type === 'income' && (detect(tt).has('insurance') || /\btaco bell\b/.test(tt))) type = 'expense';
    if (type === 'refund') {
      const cb = tt.match(/(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:rs\.?|rupees|₹)?\s*(?:cash ?back|refund(?:ed)?|back)\b/) || tt.match(/\b(?:cash ?back|refund(?:ed)?)\s+(?:of\s+)?(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/);
      const v = cb ? parseFloat(cb[1].replace(/,/g, '')) : NaN;
      if (v > 0 && amount != null && v < amount) amount = v;
    }
    const date = ymd(parseDate(tt, today));
    const d = { type, amount, currency, date, bucket: null, sub: null, person: null, note: '', raw: String(raw || '').trim(), split: null, confident: true };

    // group splits (1.17): "dinner 4000 split 4 ways", "split between 3", "split with priya and anu",
    // "rahul paid 1000 for the cab, split 3 ways", "cab 900 split" (asks how many)
    const NW = '(\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)';
    const NUMW = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
    const toN = w => /^\d+$/.test(w) ? Number(w) : NUMW[w];
    const waysM = tt.match(new RegExp('\\bsplit(?: it| the bill| equally)*\\s+(?:in(?:to)?\\s+)?' + NW + '\\s*(?:ways?|people|of us)?(?![\\d.,]*\\s*(?:k|rs|rupees|₹))\\b'))
      || tt.match(new RegExp('\\bsplit(?: it| the bill| equally)*\\s+(?:between|among(?:st)?)\\s+' + NW + '(?:\\s+(?:people|of us))?\\b'))
      || tt.match(new RegExp('\\b' + NW + '\\s+ways\\b'));
    const NOTNAME = /^(i|we|me|already|have|has|just|was|is|are|maine|mene|humne|then|actually|earlier|finally|kal|aaj|only|ok|okay|so|also|today|yesterday|tonight|and|but|first|later|amount|bill|total|she|he|they|who|you|everyone|all|each|someone|people|us|it|that|this|ways|way)$/;
    // 1.22: who a split is with, wherever it's said: "split 3 ways with Rahul and Priya", "split cab 600 with rahul", "between asha rahul and me",
    // "rahul and I split the cab"; not "equally", "everyone", "friends", "the team", or the next thing in a list ("split with rahul and cab 300")
    const known = (ctx.people || []).map(p => String(p).toLowerCase());
    const GROUPW = /^(everyone|everybody|all|friends|friend|team|the|guys|them|colleagues|family|roommates|flatmates|group|gang|others|equally|evenly|both|bill|whole|my|our|of|people|ways?)$/;
    const okName = w => known.includes(w) || (w.length > 1 && !NOTNAME.test(w) && !STOP.has(w) && !GROUPW.test(w) && !FILLER.has(w) && !notPerson(w) && !NUMW[w] && !detect(w).size && !Object.keys(E_SMALL).includes(w));
    const splitNames = (() => {
      const sm = /\bsplit\b(.*)$/.exec(tt); if (!sm) return [];
      const wm = /\b(?:with|between|among(?:st)?)\s+(.*)$/.exec(sm[1]);
      const out = [];
      if (wm) {
        const tok = wm[1].match(/[a-z]+|\d[\d,.]*|[,&;.]/g) || [];
        for (let k = 0; k < tok.length; k++) {
          const w = tok[k];
          if (w === ',' || w === '&' || w === 'and') continue;
          if (/^[;.]$/.test(w) || /^\d/.test(w) || (tok[k + 1] && /^\d/.test(tok[k + 1]) && !known.includes(w))) break; // "and cab 300": the next thing
          if (/^(me|myself|i|us)$/.test(w)) continue;
          if (!okName(w)) break;
          if (k > 0 && !known.includes(w) && !/^(,|&|and)$/.test(tok[k - 1])) break; // names said without "and" or a comma: only people you know
          out.push(w);
        }
      }
      const am = /(?:^|[,.;]\s*)(?:(?:today|yesterday|so|ok|and|then)\s+)*(?:me and ([a-z]+)|([a-z]+) and (?:i|me)) split\b/.exec(tt);
      if (!out.length && am && okName(am[1] || am[2])) out.push(am[1] || am[2]);
      if (!out.length && !wm) { const dm = /\bsplit(?: it)?\s+([a-z]+)/.exec(tt); if (dm && known.includes(dm[1])) out.push(dm[1]); }
      if (!out.length) { const w2 = /\bwith\s+([a-z]+)\b/.exec(tt); if (w2 && known.includes(w2[1])) out.push(w2[1]); } // "lunch 300 with Priya split equally"

      return out;
    })();
    const namesM = splitNames.length >= 2 || (splitNames.length && tt.match(new RegExp('\\b' + NW + '\\s+ways\\b|\\bsplit(?: it| the bill| equally)*\\s+(?:in(?:to)?\\s+|between\\s+|among(?:st)?\\s+)?' + NW + '\\b'))) ? [null, splitNames.join(',')] : null;
    const payerM = tt.match(/\bpaid by ([a-z]+)\b/) || tt.match(/(?:^|[,.;]\s*|\band\s+)([a-z]+) paid\b/);
    const twoOfUs = /\bsplit(?: it| the bill| equally)*\s+(?:with me|between (?:us|the two of us|both of us)|50[- ]?50|half and half)\b|\bmy half\b|\b(?:aadha[ -]aadha|half[ -]half|fifty[ -]fifty)\b/.test(tt);
    const bareSplit = /\bsplit\b/.test(tt) && !twoOfUs && !splitNames.length;
    let payer = null;
    if (payerM && !NOTNAME.test(payerM[1]) && !notPerson(payerM[1])) payer = payerM[1];
    const capName = w => { const o = d.raw.match(new RegExp('\\b' + w + '\\b', 'i')); const x = o ? o[0] : w; return x.charAt(0).toUpperCase() + x.slice(1); };
    if ((type === 'expense' || payer) && (waysM || namesM || twoOfUs || (bareSplit && /\bsplit\b/.test(tt)))) {
      let names = namesM ? namesM[1].split(',').filter(Boolean).map(capName) : [];
      const payerName = payer ? capName(payer) : 'me';
      if (payer) names = names.filter(x => x.toLowerCase() !== payer);
      let n = waysM ? toN(waysM[1]) : (names.length ? names.length + 1 + (payer ? 1 : 0) : twoOfUs ? 2 : null);
      if (n != null && (n < 2 || n > 30)) n = null;
      if (n != null || names.length || payer || bareSplit) {
        type = 'expense'; d.type = 'expense';
        const cleaned = tt.replace(waysM ? waysM[0] : '§', ' ');
        const am = parseAmount(cleaned, { currency: ctx.currency, dollar: ctx.dollar });
        if (am.amount) { d.amount = am.amount; d.currency = am.currency; }
        d.splitN = { n, payer: payerName, names };
      }
    }
    // split: "dinner 3000 split with priya" / "priya owes half" / "priya owes me 1200"
    const forUs = tt.match(/\bfor (?:me and ([a-z]+)|([a-z]+) and me)\b/);
    const splitWith = (splitNames.length === 1 ? [null, splitNames[0]] : null) || (forUs && /\b(?:pay|give|return|send|transfer)s? (?:me|us) (?:back )?half\b|\bhalf\b|\bsplit\b|\bshare\b/.test(tt) ? [null, forUs[1] || forUs[2]] : null);
    const owesHalf = tt.match(/\b([a-z]+)\s+owes?\s+(?:me\s+)?half\b/);
    const owesAmt = tt.match(/\b([a-z]+)\s+owes?\s+(?:me\s+)?(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d{1,2}(?!\d))?)/);
    if (type === 'expense' && !d.splitN && (splitWith || owesHalf || owesAmt)) {
      const who = (splitWith && splitWith[1]) || (owesHalf && owesHalf[1]) || (owesAmt && owesAmt[1]);
      if (who && !STOP.has(who)) {
        const orig = d.raw.match(new RegExp('\\b' + who + '\\b', 'i'));
        const name = orig ? orig[0].charAt(0).toUpperCase() + orig[0].slice(1) : who;
        let share = null;
        if (owesAmt && !owesHalf) share = Number(owesAmt[2].replace(/,/g, ''));
        const { amount: total } = parseAmount(tt.replace(owesAmt && !owesHalf ? owesAmt[0] : '§', ''));
        if (total) d.amount = total;
        if (!share && d.amount) share = splitShares(d.amount, 2, d.currency).base; // 1.22: half to the paisa (85.60 → 42.80), you cover an odd one
        // 1.22: "rahul owes me 500" with no bill said: money lent to Rahul, not a split of nothing
        if (owesAmt && !owesHalf && !splitWith && !total && !/\bsplit\b/.test(tt)) { type = 'lent'; d.type = 'lent'; d.amount = share; }
        else d.split = { person: name, share };
      }
    }

    if (['lent', 'borrowed', 'repaid_to_me', 'repaid_by_me'].includes(type)) {
      d.person = findPerson(tt, d.raw, people);
      d.bucket = 'loans';
      if (!d.person) d.confident = false;
    } else if (type === 'income') {
      const src = sources.find(s => new RegExp('\\b' + s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(tt));
      d.bucket = 'income';
      d.sub = src || 'Other';
      if (!src) d.confident = false;
    } else if (type === 'investment') {
      d.bucket = 'investments';
      d.sub = /\bgold\b/.test(tt) ? 'Physical Gold' : 'SIPs/Stocks';
    } else {
      const learned = learnedMatch(tt, learn);
      const rule = classifyExpense(tt); // [bucket, sub, ok]
      let b = rule[0], sb = rule[1], ok = rule[2] && rule[0] !== 'misc';
      if (learned) {
        const lb = settle([learned.bucket, learned.sub]);
        if (lb[2]) {
          if (lb[0] === b) { if (!sb) sb = lb[1]; }               // same bucket: the rules pick the more specific sub-bucket
          else {
            const bk = bucketById(lb[0]);
            b = lb[0];                                               // you've moved this word before: your choice wins
            // work out the sub-bucket as if the sentence had said the context word for that bucket
            const BIAS = { famtravel: ' family trip', travel: ' trip', household: ' home', business: ' work' };
            const again = BIAS[b] ? settle(rawClassify(tt + BIAS[b])) : null;
            if (again && again[0] === b && again[1]) sb = again[1];
            else sb = bk && rule[1] && bk.subs.includes(rule[1]) ? rule[1] : lb[1];
          }
          ok = true;
        }
      }
      // on any trip, with a Travel bucket: everyday rides, food, outings and shopping there are part of the trip
      const TMAP = { Travel: 'Cabs & trains', Commute: 'Cabs & trains', Food: 'Food', Entertainment: 'Activities & experiences', Shopping: 'Shopping', Misc: 'Misc' };
      const tv = bucketById('travel');
      if (tv && ctx.onTrip && currency === (ctx.currency || currency) && !learned && !isHomey(tt, b, ctx.homePack, ctx.tripPack) && b === 'personal' && (sb == null || TMAP[sb])) {
        const want = sb == null ? 'Misc' : TMAP[sb];
        b = 'travel'; sb = tv.subs.includes(want) ? want : (tv.aliases && tv.aliases[want] && tv.subs.includes(tv.aliases[want]) ? tv.aliases[want] : (tv.subs.find(x => x.toLowerCase() === 'misc') || null));
      }
      // on a family trip, everyday travel, food and outings count as family travel
      else if (ctx.familyTrip && currency === (ctx.currency || currency) && !learned && !isHomey(tt, b, ctx.homePack, ctx.tripPack) && b === 'personal' && ['Travel', 'Food', 'Entertainment', 'Shopping', 'Misc', null].includes(sb || null)) {
        const ft = classifyExpense(tt + ' family trip');
        if (ft[2] && ft[0] !== 'personal' && ft[0] !== 'misc' && bucketById(ft[0])) { b = ft[0]; sb = ft[1]; }
      }
      d.bucket = b; d.sub = sb;
      if (!learned && rule.choices) d.choices = rule.choices.map(c => ({ bucket: c[0], sub: c[1] || null }));
      if (!learned && rule.missing) d.missing = rule.missing;
      if (!learned && rule.offerMed && d.bucket === 'family') d.offerMed = rule.offerMed;
      // "sent Priya 3000": someone not in your Family bucket yet. Offer to add them.
      if (d.bucket !== 'family' && !learned) {
        const m = String(d.raw || '').match(/\b(?:sent|send|gave|give|given|transferred|transfer)\s+(?:to\s+)?([A-Za-z]{3,})\b/i);
        const n = m && m[1].toLowerCase();
        if (n && !GENERIC.has(n) && !LEARN_STOP.has(n) && !/^(money|cash|rupees|rupee|her|him|them|back|some|our|his|their|you|bucks|dollars|amount|payment)$/.test(n)
          && !famPersonIn(n)) {
          const fw = FAMILY_WORDS.test(n);
          if (fw ? !/^(family|fam|parents|home)$/.test(n) : (!detect(n).size && !Object.keys(R).some(k => R[k].test(n)))) d.offerPerson = cap(TR[n] || n);
        }
      }
      if (!ok) d.confident = false;
    }
    if (d.amount === null) d.confident = false;
    const ds = describe(d.raw, d); d.title = ds.title; d.note = ds.note;
    return d;
  }

  function learnFrom(raw, bucket, sub, learn) {
    const t = String(raw || '').toLowerCase();
    const now = Date.now();
    for (const w of learnTokens(t)) learn[w] = { bucket, sub, at: now };
    return learn;
  }


  /* ---------- clean title + note ---------- */
  const TR = { sip: 'SIP', sips: 'SIPs', emi: 'EMI', upi: 'UPI', mummy: 'Mom', mumma: 'Mom', mummyji: 'Mom', mom: 'Mom', mommy: 'Mom', maa: 'Mom', ma: 'Mom', mother: 'Mom', papa: 'Dad', dad: 'Dad', daddy: 'Dad', pappa: 'Dad', father: 'Dad', bhai: 'Brother', bhaiya: 'Brother', brother: 'Brother', dawai: 'medicines', dawaai: 'medicines', dawa: 'medicines', khana: 'food', sabzi: 'vegetables', sabji: 'vegetables', doodh: 'milk', kiraya: 'rent', bijli: 'electricity', kapde: 'clothes', chai: 'chai' };
  // in titles, "bhai" is your brother's name when your Family bucket has one ("Movie with Kabir")
  ['bhai', 'bhaiya', 'brother'].forEach(w => Object.defineProperty(TR, w, { enumerable: true, get: () => { const p = broPerson(); return p ? cap(p.name) : 'Brother'; } }));
  const AMT_RE = /(?:₹|\brs\.?|\binr|\$|\busd)\s*\d(?:[\d,.]*\d)?\s*(?:k|lakhs?|thousand|hundred)?|\b\d(?:[\d,.]*\d)?(?![.,]\d)\s*(?:k|lakhs?|thousand|hundred|million)?\s*(?:rupees|rupaye|rupay|rs\.?|bucks|dollars|usd|inr)?(?=\s|$|[,.!?])|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|and)(?:[\s-]+(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|and))*\s+(?:rupees|bucks|dollars|hundred|thousand)\b|\b(?:rupees|rupaye|rupay|bucks)\b/gi;
  const DATE_RE = /\b(?:(?:a few |few |couple of |couple )?(?:days?|weeks?) (?:ago|back)|last to last \w+|yesterday (?:night|morning|evening|afternoon)|last evening|(?:kal|aaj|parso|parson) (?:raat|subah|sham|shaam|dopahar)|(?:\d{1,2}|a|one|two|three|four|five|six|seven|couple of) (?:days?|weeks?) (?:ago|back|before)|(?:(?:\d{1,2}|ek|do|teen|char|paanch) )?(?:din|hafte|hafta) (?:pehle|pahle|pehele)|parson|today|yesterday|tonight|this (?:morning|evening|afternoon)|last (?:night|week|month)|day before yesterday|kal|aaj|parso|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:last )?(?:mon|tues|wednes|thurs|fri|satur|sun)day|on (?:the )?\d{1,2}(?:st|nd|rd|th)(?: of)?(?: \w+)?|on (?:the )?\d{1,2}(?: of)? (?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)(?![a-z])|\d{1,2}(?:st|nd|rd|th)? (?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)(?![a-z]))\b/gi;
  const FILLER = new Set(('her his their your its um uh umm like just basically actually okay ok so please log add note it the a an i we my our me some of worth rs inr was were is are have has had ko ki ka ke ne diye diya de dena diye liye liya kiye kiya kar karke kiya hai tha thi mein main se par pe wala wali wale kharcha kharch total about around approx approximately').split(' '));
  const VERBS = new Set('invested invest transferred transfer paid pay spent spend bought buy got get ordered order took take gave give sent send booked book purchased purchase renewed renew recharged recharge topped had did made'.split(' '));
  const CONNECT = new Set('for to from with at in on during via by split'.split(' '));
  const cap = s => s && !/^[a-z][A-Z]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s || '';
  const DNUMW = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|crores?)';
  const DNUMRUN = new RegExp('\\b' + DNUMW + '(?:[\\s-]+(?:and[\\s-]+)?' + DNUMW + ')*\\b', 'gi');
  // "S$30", "SGD 30", "30 sgd", "30 singapore dollars", "€30": the currency isn't part of the title
  const T_CODES = 'sgd|usd|aud|cad|hkd|nzd|eur|gbp|jpy|thb|myr|idr|php|vnd|aed|lkr|npr|krw|cny|rmb|chf|inr';
  const T_NAMES = '(?:singapore|sing|us|american|australian|aussie|canadian|hong kong|new zealand|kiwi) dollars?|euros?|pounds? sterling|pounds|quid|yen|baht|ringgit|rupiah|pesos?|dong|dirhams?|(?:sri lankan|nepali) rupees?|yuan|swiss francs?|francs?|won(?!\\s*\\d|\\s+(?:the|a|an|it|this|that|my|our|by|from|against|back|me|us|him|her|them)\\b)|(?:japanese|thai|malaysian|indonesian|philippine|uae|indian|vietnamese|korean|chinese) (?:yen|baht|ringgit|rupiah|pesos?|dirhams?|rupees?|dong|won|yuan)|dollar|rupee'; // 1.22: "3000 japanese yen", "20 dollar"
  const T_PRE = new RegExp('\\b(?:' + T_CODES + '|rm)\\.?\\s*(?=[\\d$€£¥฿₱₫₩₹])', 'gi'), T_SUF = new RegExp('(\\d)(?:\\s*million)?\\s*(?:' + T_CODES + '|' + T_NAMES + ')\\b', 'gi');
  const noCur = s => s.replace(/\b(?:us|sg|s|au|a|ca|c|hk|nz)\$/gi, '$').replace(T_PRE, ' ').replace(T_SUF, '$1 ').replace(/[€£¥฿₱₫₩]/g, ' ');
  // 1.22: "5 March", "March 5th", "on the 5th of March" anywhere in the note, taken out before the amounts so the month word doesn't stay behind
  const T_MONW = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?';
  const T_DAYMON = new RegExp('\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ' + T_MONW + '(?![a-z])|\\b(?:on )?' + T_MONW + ' (?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\b(?![.,]?\\d)', 'gi');
  function strip(raw) {
    return noCur(normSay(String(raw || ''))).replace(/[“”"]/g, '').replace(/\b(?:yesterday|today|tonight|last night|kal)'s\b/gi, ' ').replace(/\b\d+(?:\.\d+)?\s?(?:l|ltr|ltrs|litres?|liters?|ml)\b/gi, ' ').replace(/\b(?:one|two|three|four|five|six|seven|eight|nine)\s*(?=₹|rs\b)/gi, ' ').replace(T_DAYMON, (m, a, b) => +(a || b) >= 1 && +(a || b) <= 31 ? ' ' : m).replace(/(?<![\d,.])[\d\uFF10-\uFF19]+\s*(?:days?|weeks?|months?|nights?|hours?|hrs?|kgs?|kilos?|grams?|gms?|gm|dozen)\b/gi, ' ').replace(AMT_RE, ' ').replace(DNUMRUN, m => /hundred|thousand|lakh|crore|ty\b|teen\b/i.test(m) || /\s/.test(m.trim()) ? ' ' : m).replace(/\b(?:rupees|rupaye|bucks|dollars)\b/gi, ' ').replace(DATE_RE, ' ')
      .replace(/(^|\s)[\d\uFF10-\uFF19]+(?:\.\d+)?\s*[-–](?=\s|$)/g, ' '); // 1.22: "5-6k", "300-400": what's left of a range
  }
  const tidy = s => s.replace(/\s+([,.!?])/g, '$1').replace(/([,.!?])(?:\s*[,.!?])+/g, '$1').replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,-]+$/g, '').trim();
  function words(raw) {
    const s = strip(raw).replace(/[.!?;:]+/g, ' ').replace(/,/g, ' , ').replace(/\s+/g, ' ').trim();
    return s ? s.split(' ').map(w => { const l = w.toLowerCase().replace(/['’]s$/, ''); return TR[w.toLowerCase()] || (TR[l] && /^[A-Z]/.test(TR[l]) ? TR[l] : w); }) : [];
  }
  // 1.18 titles: the words that name the thing, after the chatter ("so um I went to the mall and bought like a shirt" is a shirt)
  const T_FILL = new Set(("maine humne hamne mujhe hum mera meri mere apna apni apne he she they them him that this these those roughly nearly almost only exactly another overall altogether lol haha lmao yaar bro na toh bhi wo woh ye yeh mangaya mangwaya manga li khareeda kharida khareedi kharidi dalwaya dalwayi dalwai bharwaya bharwayi bhara bhari karaya karwaya karvaya gaye gaya gayi aaya aayi laga lage lagi hua hui hue bheja bheje chukaya chukaye listen think guess know mean yeah ya yup hmm hmmm share portion hissa i'm im i've ive i'll it's that's thats there's we're what else subah shaam sham raat dopahar effectively net quick note achha acha matlab karwana karwani karna between one dala dali dale dalaya khaya khayi khaye piya piye pi").split(' ')); // 1.22: "petrol 500 dala", "khana khaya"
  const T_VERBS = new Set('went go going came come ate eat eaten grabbed picked pick filled fill refilled refuelled refueled used use hired hire called visited visit watched played tipped donated contributed shopped splurged treated dropped withdrew collected received earned lost wasted blew tried decided ended became become stopped reached'.split(' '));
  const T_START = new Set('then phir fir after afterwards later next finally first plus up out off down over'.split(' '));
  const T_STOP = new Set('got get gets getting came comes coming cost costs costed charged charges charging renewed renews debited deducted credited refunded reversed went goes took takes including incl inclusive which who whom whose so but then after before while when where as till until into near per each both became becomes become ended paid spent bought ordered booked purchased gave sent transferred invested received earned lent borrowed due bol'.split(' '));
  const T_MEASURE = /^(gram|grams|gm|gms|pair|pairs|bunch|couple|set|sets|box|boxes|packet|packets|pack|packs|bottle|bottles|kg|kgs|kilo|kilos|plate|plates|cup|cups|glass|glasses|piece|pieces|dozen|bag|bags|loaf|loaves|can|cans|round|rounds|bowl|bowls|slice|slices|carton|cartons|litre|litres|liter|liters|pcs|tin|tins|jar|jars)$/;
  const T_MOTION = /^(went|go|going|gone|came|come|been|visited|reached|headed|stopped|dropped)$/;
  const tFill = w => FILLER.has(w) || T_FILL.has(String(w || '').replace(/’/g, "'"));
  function headFrom(ws, low, FAM, i0) {
    let i = i0 || 0, place = false, motion = false;
    while (i < ws.length && (tFill(low[i]) || VERBS.has(low[i]) || T_VERBS.has(low[i]) || CONNECT.has(low[i]) || T_START.has(low[i]) || ws[i] === ',' || /^(and|aur|&|also|plus)$/.test(low[i]) || (FAM.includes(ws[i]) && ws.slice(i + 1).some((w, k) => !tFill(low[i + 1 + k]) && !CONNECT.has(low[i + 1 + k]) && !FAM.includes(w) && w !== ',')))) {
      if (T_MOTION.test(low[i])) motion = true;
      else if ((motion && /^(to|at|in|near)$/.test(low[i])) || /^(after|before|while|when)$/.test(low[i])) place = true;
      i++;
    }
    const start = i, head = [];
    for (; i < ws.length && head.length < 4; i++) {
      if (CONNECT.has(low[i]) || ws[i] === ',' || tFill(low[i]) || /^(because|coz|cuz|since|kyunki|kyuki|kyonki)$/.test(low[i]) || (low[i] === 'out' && low[i + 1] === 'of') || (head.length && T_STOP.has(low[i]))) break;
      if (head.length && FAM.includes(ws[i]) && /^(ke|ki|ka|liye|lie|,)?$/.test(low[i + 1] || '')) break; // 1.22: "dawai 450 mummy ke liye": Medicines, for Mom
      head.push(ws[i]);
    }
    // "a new pair of running shoes": the shoes
    if (head.length && T_MEASURE.test(low[start + head.length - 1]) && low[start + head.length] === 'of') { const h2 = headFrom(ws, low, FAM, start + head.length + 1); if (h2.head.length) return { head: h2.head, start: h2.start, place }; }
    while (head.length && /^(and|aur|&|or|plus|also|with|then)$/i.test(head[head.length - 1])) head.pop();
    return { head, start, place };
  }
  // the part of a long note that has the money in it
  const CLAUSE = /\s*(?:[;!?]|,(?!\d)|\.(?!\d)|\b(?:and then|then|so|but|because|coz|cuz|which|after that|aur phir|phir|fir|toh)\b|\band\b(?=\s+(?:i|we|it|he|she|they|my|our|that|this|bought|got|paid|spent|ate|had|took|ordered|grabbed|picked|went|came|filled|gave|also)\b)|\baur\b(?=\s+(?:maine|humne|phir)\b))\s*/i;
  function amtClause(raw, amount) {
    const cl = normSay(String(raw || '')).split(CLAUSE).map(x => String(x || '').trim()).filter(x => /[a-z\d]/i.test(x));
    if (cl.length < 2) return null;
    const vals = c => (c.replace(/(\d),(?=\d)/g, '$1').match(/\d+(?:\.\d+)?(?:\s*(?:k|lakhs?|thousand))?/gi) || []).map(x => parseFloat(x) * (/k$|thousand/i.test(x) ? 1e3 : /lakh/i.test(x) ? 1e5 : 1));
    return cl.find(c => amount != null && vals(c).some(v => Math.abs(v - amount) < 0.005)) || cl.find(c => /\d/.test(c)) || null;
  }
  function describe(raw, d) {
    d = d || {};
    if (d.flow || d.flowSet || d.flowOther) { const f = flowOf(d.part && d.part.text && raw === d.raw ? d.part.text : raw); if (f && f.title) return Object.assign(describe0(raw, d), { title: f.title }); }
    return describe0(raw, d);
  }
  function describe0(raw, d) {
    if (d.part && d.part.text && raw === d.raw) raw = d.part.text; // one of several entries from one note: its own words
    const raw0 = String(raw || '');
    if (d.amount != null) { let sc = null; try { sc = mathScan(String(raw || '')); } catch (_) { sc = null; } if (sc && sc.groups.some(g => Math.abs(g.v - d.amount) < 0.005)) raw = sc.text; } // "300 + 200 coffee": the sum isn't a word
    const ws = words(raw);
    const low = ws.map(w => w.toLowerCase());
    const person = d.person || null;
    let title = '';
    const forI = low.indexOf('for');
    const why = forI >= 0 && ws[forI + 1] && !FILLER.has(low[forI + 1]) ? ws.slice(forI + 1, forI + 3).filter((w, k) => !FILLER.has(low[forI + 1 + k]) && !CONNECT.has(low[forI + 1 + k]) && w !== ',').join(' ') : '';
    if (d.type === 'lent') title = (person ? 'Lent to ' + person : 'Lent') + (why ? ' · ' + why : '');
    else if (d.type === 'borrowed') title = person ? 'Borrowed from ' + person : 'Borrowed';
    else if (d.type === 'repaid_to_me') title = person ? person + ' paid back' : 'Paid back to me';
    else if (d.type === 'repaid_by_me') title = person ? 'Paid back ' + person : 'Paid back';
    else if (d.type === 'income') title = d.sub && d.sub !== 'Other' ? d.sub + ' payment' : 'Income';
    else if (d.bucket === 'family' && (/Allowance$/.test(d.sub || '') || (famPeople().some(p => p.sub === d.sub) && !d.offerMed && !CATEGORY.some(k => detect(String(raw).toLowerCase()).has(k))))) { const who = d.sub.replace(/ Allowance$/, ''); title = 'Given to ' + who + (why && !/^(Mom|Dad)$/.test(why) && !famPeople().some(p => cap(p.name) === why) && why.toLowerCase() !== who.toLowerCase() ? ' · ' + why : ''); }
    else {
      const FAM = ['Mom', 'Dad'].concat(famPeople().map(p => cap(p.name)));
      const H = headFrom(ws, low, FAM);
      let head = H.head, placeW = '';
      // a long, chatty note: the title comes from the words around the money ("...went to the mall and bought a shirt for 1,299")
      const clause = amtClause(raw, d.amount);
      if (clause) {
        const cws = words(clause), C = headFrom(cws, cws.map(w => w.toLowerCase()), FAM);
        const weak = h => !h.length || !CATEGORY.some(k => detect(h.join(' ').toLowerCase()).has(k));
        if (C.head.length && C.head.join(' ').toLowerCase() !== head.join(' ').toLowerCase() && ((H.place && !weak(C.head)) || weak(head))) {
          if (H.place && head.some(w => /^[A-Z]/.test(w)) && H.start > 0) placeW = head.join(' ');
          head = C.head;
        }
      }
      // 1.22: "book 499", "bought a book for 499", "recharge 299": the thing is a word that is also a verb
      if (!head.length) { const vi = low.findIndex(w => /^(book|recharge|order)$/.test(w)); if (vi >= 0) head = [ws[vi]]; }
      // 1.22: "total bill 3400 for dinner": the dinner; "spent 1,850 at Decathlon on running shoes": the shoes, at Decathlon
      if (head.length) {
        const hi = low.indexOf(head.length ? head[0].toLowerCase() : '§');
        const oi = head.length === 1 && /^(bill|amount|payment|total)$/i.test(head[0]) ? low.findIndex((w, k) => k > hi && /^(for|on)$/.test(w)) : H.start > 0 && /^(at|from)$/.test(low[H.start - 1]) && /^[A-Z]/.test(head[0] || '') ? low.findIndex((w, k) => k > hi && w === 'on') : -1;
        if (oi > hi && hi >= 0) { const F = headFrom(ws, low, FAM, oi + 1); if (F.head.length && CATEGORY.some(k => detect(F.head.join(' ').toLowerCase()).has(k))) { if (!/^(bill|amount|payment|total)$/i.test(head[0])) placeW = head.join(' '); head = F.head; } }
      }
      // 1.22: "Rahul paid 6000 for the taxi", "paid 500 to rahul for the concert tickets": the title is what it was for, not who paid or was paid
      if (head.length === 1 && forI > 0 && d.type === 'expense') {
        const hi = low.indexOf(head[0].toLowerCase());
        if (hi >= 0 && forI > hi && (/^(paid|pays|covered|bought|treated|got)$/.test(low[hi + 1] || '') || low[hi - 1] === 'to')) {
          const F = headFrom(ws, low, FAM, forI + 1);
          if (F.head.length && CATEGORY.some(k => detect(F.head.join(' ').toLowerCase()).has(k))) head = F.head;
        }
      }
      // a refund: where it came from ("got 500 back from amazon" is an Amazon refund; "50 cashback on the paytm recharge")
      if (d.type === 'refund' && /^returned$/i.test(head[0] || '')) { const R = head.length > 1 ? { head: head.slice(1) } : headFrom(ws, low, FAM, H.start + 1); if (R.head.length) head = R.head.concat(['refund']); } // 1.22: "returned the shirt 1299" is a shirt refund
      if (d.type === 'refund' && (!head.length || /^(back|refund|refunds|cashback|cash back|money|money back|amount|reversal)$/i.test(head.join(' ')))) {
        const fi = low.findIndex((w, k) => /^(from|on|for)$/.test(w) && ws[k + 1]);
        if (fi >= 0) { const O = headFrom(ws, low, FAM, fi + 1); if (O.head.length) head = O.head.concat([/cash ?back/i.test(head.join(' ')) || low.includes('cashback') ? 'cashback' : 'refund']); }
      }
      // "sashimi japan trip 400": the thing, then the trip it was on ("Sashimi · Japan trip")
      if (head.length >= 3 && /^(trip|vacation|holiday|holidays)$/i.test(head[head.length - 1]) && findPlace(String(head[head.length - 2]).toLowerCase())) head = head.slice(0, -2);
      const hl = head.map(h => h.toLowerCase());
      let ctx = '';
      const ti = low.findIndex(w => /^(trip|vacation|holiday|holidays)$/.test(w));
      if (ti >= 0 && !hl.includes(low[ti])) {
        const nx = low[ti + 1], pv = low[ti - 1];
        const place = (nx === 'to' || nx === 'in') && ws[ti + 2] && !FILLER.has(low[ti + 2]) ? ws[ti + 2] : (pv && !FILLER.has(pv) && !CONNECT.has(pv) && !['family', 'fam', 'our', 'work', 'office', 'a'].includes(pv) ? ws[ti - 1] : '');
        ctx = place ? cap(place) + ' trip' : (low.includes('family') || low.includes('fam') ? 'family trip' : 'trip');
      } else {
        const fam = [];
        low.forEach((w, k) => { if (w !== 'for' && w !== 'with') return; let q = k + 1; if (/^(my|the|our)$/.test(low[q] || '')) q++; const x = ws[q]; if (x && x !== ',' && (['Mom', 'Dad', 'Brother', 'parents', 'family', 'friends', 'team', 'colleagues', 'kids', 'wife', 'husband', 'cousins', 'roommates', 'sister'].includes(x) || (/^[A-Z]/.test(x) && !/^(I|I'm|The)$/.test(x))) && !hl.includes(low[q]) && !fam.some(f => f[1] === x)) fam.push([w, x]); });
        FAM.forEach(n => { if (ws.includes(n) && !head.includes(n) && !fam.some(f => f[1] === n)) fam.push(['for', n]); });
        if (fam.length) ctx = fam[0][0] + ' ' + fam.map(f => f[1]).join(' & ');
      }
      // where a ride went ("Uber · to airport"), or the shop ("Running shoes · from Decathlon")
      let ctx2 = '';
      if (!ctx && head.length) {
        const RIDE = /^(cab|cabs|taxi|uber|ola|rapido|grab|gojek|lyft|auto|rickshaw|bus|train|metro|mrt|flight|ferry|tram|ride|tuk)$/;
        const rk = low.findIndex(w => RIDE.test(w));
        if (rk >= 0 && RIDE.test(hl[0])) {
          const tk = low.findIndex((w, k) => k > rk && w === 'to' && ws[k + 1]);
          if (tk >= 0) { const o = headFrom(ws, low, FAM, tk + 1).head.slice(0, 2); if (o.length && !/^(me|him|her|them|us|it|pay|work)$/i.test(o[0]) && !hl.includes(o[0].toLowerCase())) ctx2 = 'to ' + o.join(' '); }
        }
        if (!ctx2 && placeW) ctx2 = 'at ' + placeW;
        if (!ctx2) {
          const ak = low.findIndex((w, k) => (w === 'at' || w === 'from') && ws[k + 1] && /^[A-Z]/.test(ws[k + 1]) && !FAM.includes(ws[k + 1]) && !/^(I|The|My|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/.test(ws[k + 1]));
          if (ak >= 0) { const pl = []; for (let q = ak + 1; q < ws.length && pl.length < 3 && /^[A-Z0-9\uFF10-\uFF19]/.test(ws[q]) && ws[q] !== ','; q++) pl.push(ws[q]); if (pl.length && !hl.includes(pl[0].toLowerCase())) ctx2 = low[ak] + ' ' + pl.join(' '); }
        }
      }
      title = cap(head.join(' '));
      // "dinner 3000 plus 300 tip" reads "Dinner + tip"
      if (title && d.math) { const fm = raw0.toLowerCase().match(/\b(tip|tips|service charge|delivery fee|delivery charges?|convenience fee|platform fee|packing charges?|gst|vat|tax)\b/); if (fm && !hl.some(w => fm[1].startsWith(w))) title += ' + ' + (/^tips?$/.test(fm[1]) ? 'tip' : /^(gst|vat)$/.test(fm[1]) ? fm[1].toUpperCase() : /^delivery/.test(fm[1]) ? 'delivery' : /^(convenience|platform) fee$/.test(fm[1]) ? 'fee' : /^packing/.test(fm[1]) ? 'packing' : fm[1]); }
      if (title && ctx) title += ' · ' + ctx;
      else if (title && ctx2 && (title + ' · ' + ctx2).length <= 40) title += ' · ' + ctx2;
      if (!title) title = d.sub || (bucketById(d.bucket) || {}).label || '';
    }
    let note = '';
    const meaningful = low.filter(w => w !== ',' && !FILLER.has(w) && !VERBS.has(w) && !CONNECT.has(w));
    const tWords = title.toLowerCase().split(/[\s·&]+/).filter(Boolean);
    const extra = meaningful.filter(w => !tWords.includes(w));
    if (extra.length >= 3) {
      let n = strip(raw).replace(/\b(?:um+|uh+|basically|like|okay|ok|so|just|please)\b/gi, ' ').replace(/\b[a-z]+\b/gi, w => TR[w.toLowerCase()] && /^[A-Z]/.test(TR[w.toLowerCase()]) ? TR[w.toLowerCase()] : w);
      n = tidy(n).replace(/^(?:i|we)\s+/i, '');
      note = cap(n);
      if (note && !/[.!?]$/.test(note)) note += '.';
    }
    return { title: unwide(title).slice(0, 48), note: unwide(note) };
  }

  /* ---------- sheet rows (shared by the app and the Google Sheet script) ---------- */
  const SPECIAL_LABELS = { income: 'Income', investments: 'Investments', loans: 'Loans', transfers: 'Not spending' };
  function effectOf(e) {
    return {
      spend: e.type === 'expense' ? e.amount : e.type === 'refund' ? -e.amount : 0,
      income: e.type === 'income' ? e.amount : 0,
      invest: e.type === 'investment' ? e.amount : 0,
      owed: e.type === 'lent' ? e.amount : e.type === 'repaid_to_me' ? -e.amount : e.type === 'borrowed' ? -e.amount : e.type === 'repaid_by_me' ? e.amount : 0
    };
  }
  const SHEET_HEAD = ['ID', 'Date', 'Month', 'Type', 'Bucket', 'Sub-bucket', 'Amount', 'Currency', 'Original amount', 'Person', 'Title', 'Note', 'Spend', 'Income', 'Invested', 'Owed to you change', 'Logged at', 'Data'];
  function toRow(e) {
    const f = effectOf(e); const b = bucketById(e.bucket);
    const label = b ? b.label : SPECIAL_LABELS[e.bucket] || 'Misc';
    return [e.id, e.date, e.date.slice(0, 7), TYPES[e.type] ? TYPES[e.type].label : e.type, label, e.sub || '', e.amount, e.currency || 'INR', e.origAmount || '', e.person || '', e.title || '', e.note || '', f.spend, f.income, f.invest, f.owed, new Date(e.createdAt || Date.now()).toISOString(), JSON.stringify(e)];
  }
  // A parsed draft -> one or two finished entries (two when a split creates a loan)
  // n equal shares, exact to the paisa: whoever paid covers the leftover paisa
  // 1.22: yen, won, dong and rupiah have no cents, so their shares are whole (the payer covers the leftover)
  const NO_CENTS = new Set(['JPY', 'KRW', 'VND', 'IDR']);
  function splitShares(total, n, cur) {
    const u = cur && NO_CENTS.has(cur) ? 1 : 100;
    const p = Math.round(total * u); const base = Math.floor(p / n);
    return { base: base / u, payerPart: (p - base * (n - 1)) / u };
  }
  // a group split -> your expense (your share only) plus who owes whom, all tagged to the same group id
  function splitEntries(d, e, r, home, idFn, now) {
    const sp = d.splitN; if (!sp || !sp.n || sp.n < 2 || !(d.amount > 0)) return null;
    const conv = v => Math.round(v * r * 100) / 100;
    const { base, payerPart } = splitShares(d.amount, sp.n, d.currency);
    const group = idFn(); const foreign = d.currency !== home;
    const loan = (type, person, amt, orig, i) => ({ id: idFn(), date: e.date, type, amount: amt, currency: d.currency, origAmount: foreign ? orig : null, rate: e.rate, bucket: 'loans', sub: null, person, title: 'Split: ' + (e.title || ''), note: '', createdAt: now + 1 + i, group, splitTotal: null, trip: e.trip || null });
    e.group = group; e.splitTotal = conv(d.amount); e.splitN = sp.n;
    if (sp.payer && sp.payer !== 'me') {
      e.amount = conv(base); e.origAmount = foreign ? base : null; e.paidBy = sp.payer;
      return [e, loan('borrowed', sp.payer, conv(base), base, 0)];
    }
    const names = (sp.names || []).slice(0, sp.n - 1);
    const out = [e];
    names.forEach((p, i) => out.push(loan('lent', p, conv(base), base, i)));
    // the loans are converted one by one; your share is what's left, so everything adds up to the bill exactly
    e.amount = Math.round((e.splitTotal - out.slice(1).reduce((x, l) => x + l.amount, 0) - (sp.n - 1 - names.length) * conv(base)) * 100) / 100;
    e.origAmount = foreign ? payerPart : null;
    if (names.length < sp.n - 1) e.note = (e.note ? e.note + ' ' : '') + `Split ${sp.n} ways. Add who owes you in the app.`;
    return out;
  }
  function draftToEntries(d, rate, idFn) {
    const home = arguments[3] || 'INR';
    const r = d.currency !== home ? (rate || 85) : 1;
    const inr = Math.round(d.amount * r * 100) / 100;
    const now = Date.now();
    const e = { id: idFn(), date: d.date, type: d.type, amount: inr, currency: d.currency, origAmount: d.currency !== home ? d.amount : null, rate: d.currency !== home ? r : null,
      bucket: d.bucket, sub: d.sub || null, person: ['lent', 'borrowed', 'repaid_to_me', 'repaid_by_me'].includes(d.type) ? d.person : null, title: d.title || '', note: d.note || '', createdAt: now, group: null, splitTotal: null };
    if (d.splitN && d.type === 'expense') { const sp = splitEntries(d, e, r, home, idFn, now); if (sp) return sp; }
    const out = [e];
    if (d.split && d.type === 'expense' && d.split.person && d.split.share > 0 && d.split.share < d.amount) {
      const share = Math.round(d.split.share * r * 100) / 100; const group = idFn();
      e.amount = Math.round((inr - share) * 100) / 100; e.splitTotal = inr; e.group = group;
      if (d.currency !== home) { e.origAmount = Math.round((d.amount - d.split.share) * 100) / 100; e.splitOrig = d.amount; } // 1.22: your share, as for group splits
      out.push({ id: idFn(), date: e.date, type: 'lent', amount: share, currency: d.currency, origAmount: d.currency !== home ? d.split.share : null, rate: e.rate, bucket: 'loans', sub: null, person: d.split.person, title: 'Split: ' + (d.title || ''), note: '', createdAt: now + 1, group: group, splitTotal: null });
    }
    return out;
  }


  /* ---------- Gemini: the instructions and answer shapes, shared by the app (key on the phone) and the sheet script ---------- */
  const AI_MODELS = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.6-flash'];
  const AI_SCHEMA = { type: 'OBJECT', properties: {
    type: { type: 'STRING', enum: ['expense', 'income', 'lent', 'repaid_to_me', 'borrowed', 'repaid_by_me', 'investment', 'refund', 'transfer'] },
    amount: { type: 'NUMBER', nullable: true }, currency: { type: 'STRING', nullable: true }, date: { type: 'STRING', nullable: true },
    bucket: { type: 'STRING' }, sub: { type: 'STRING', nullable: true }, person: { type: 'STRING', nullable: true },
    title: { type: 'STRING' }, note: { type: 'STRING', nullable: true },
    splitPerson: { type: 'STRING', nullable: true }, splitShare: { type: 'NUMBER', nullable: true }, tripRelated: { type: 'BOOLEAN', nullable: true }, country: { type: 'STRING', nullable: true }, confident: { type: 'BOOLEAN' } },
    required: ['type', 'bucket', 'title', 'confident'] };
  function aiSystem(c) {
    var lines = (c.buckets || []).map(function (b) {
      var sw = b.subWords || {};
      return '- ' + b.id + ' = "' + b.label + '"' + (b.subs && b.subs.length ? ' (sub-buckets: ' + b.subs.map(function (s) { return '"' + s + '"' + (sw[s] ? ' [the user puts here: ' + String(sw[s]).slice(0, 200) + ']' : ''); }).join(', ') + ')' : '') + (b.words ? ' [the user puts here: ' + String(b.words).slice(0, 300) + ']' : '');
    });
    return [
      'You turn one spoken or typed personal-finance note into a structured entry for the Sterling expense tracker.',
      'Today is ' + c.today + '. Home currency: ' + (c.home || 'INR') + '. Amounts said without a currency are in ' + (c.local || c.home || 'INR') + '. The user may speak English, Hindi, Hinglish or Singlish.',
      (c.trip ? 'tripRelated: true if this was spent as part of the trip (food, rides, stays, tickets, shopping there); false for things back home such as bills, subscriptions, online orders from home-country apps, rent or money for family. Amounts for home things are usually in ' + (c.home || 'INR') + '.' : 'tripRelated: null.'),
      (c.trip ? 'The user is travelling in ' + c.trip.country + (c.trip.withFamily ? ' with family' : '') + ': everyday travel, food, outings and shopping on this trip belong to the "travel" bucket if one exists' + (c.trip.withFamily ? ', otherwise to the family travel bucket' : '') + '.' : ''),
      'Types: expense (money spent), income (money earned, sources: ' + (c.incomeSources || []).join(', ') + '), lent (user gave a loan to someone), borrowed (user took a loan), repaid_to_me (someone returned money they owed the user), repaid_by_me (user returned borrowed money), investment (SIPs, stocks, gold), refund (money back from a purchase).',
      'Money given to a family member for their upkeep is an expense (family allowance), not a loan, unless the user says it is a loan.',
      'transfer: money moved between the user\'s OWN accounts ("to my SBI account", "from savings"): bucket "transfers", sub "Between accounts". FD, RD, PPF, NPS, CPF top-ups or money moved to savings: investment, sub "Savings". A credit card bill, an EMI, cash from an ATM and a wallet top-up are expense (the app asks the user whether to count them); a card fee, interest, a loan EMI (home, car) and someone else\'s card bill are expense too.',
      'For expense and refund, pick bucket (use the id) and sub (exact sub-bucket text, or null) ONLY from this list:',
      lines.join('\n'),
      'For income use bucket "income" with sub = the source name. For investment use bucket "investments". For loans use bucket "loans" and set person.',
      'Medical costs for a parent go to that parent\'s medical bucket if one exists. If there is a "travel" bucket, flights, stays, visas, long-distance trains and anything spent as part of a trip go there (a cab or metro ride at home is not travel). Otherwise things for a family trip go to the family travel bucket. Choose the closest bucket; use "misc" only if nothing fits.',
      'title: 2 to 6 words someone scrolling their list later would recognise: what it was, plus where, who or why when the user said so, like "Dinner + tip at Toit", "Uber to airport", "Running shoes from Decathlon", "Lunch with team", "Cab · Ladakh trip", "Test reports for Mom", "Given to Mom". Title-case first word. Never just a verb, a filler word or a place on its own. No amounts.',
      'note: only if the user gave extra detail worth keeping, as one clean sentence in English; otherwise null.',
      'amount: the number in the user\'s words (e.g. "4.5k" = 4500, "two lakh" = 200000); if they add, subtract or multiply ("300 + 200", "2 coffees at 150 each", "500 with 50 off", "plus 10% tip"), the total they paid; currency as an ISO code. date as YYYY-MM-DD (resolve "yesterday" etc.), null if not said.',
      'If the user split a bill with someone, set splitPerson and splitShare (their share; half if not said).',
      'country: for an expense, the two-letter ISO country code (lower case) of where the money was spent, or of the destination for a flight, hotel, visa or other trip booking, when a place, a currency or a local brand outside the user\'s home country (' + (c.homeCountry || 'in') + ') makes it clear (e.g. "grab 12" or "kopi" = sg, "300 baht" = th, "flights to Dubai" = ae). For trips inside the home country, the home code only if it is a trip booking or a trip is mentioned. null for everyday spending at home, online subscriptions and when unsure. Food named after a place ("Singapore noodles", "Dubai chocolate") is not a place.',
      'currency: "$" or "dollars" said together with a place that uses its own dollar means that dollar ("Singapore $5" = SGD, "taxi Sydney 30 dollars" = AUD).',
      'confident: false if the note is ambiguous.',
      (c.corrections && c.corrections.length ? 'The user corrected these before; follow their preferences:\n' + c.corrections.map(function (x) { return '- "' + x.t + '" -> ' + x.b + (x.s ? ' / ' + x.s : ''); }).join('\n') : '')
    ].join('\n');
  }
  // Receipts: the same fields as a spoken entry, plus the shop and the items bought, and (1.18) whether the bill shows its
  // currency: on a trip, a bill that doesn't is asked about ("Where is this bill from?") instead of guessed.
  const SCAN_SCHEMA = JSON.parse(JSON.stringify(AI_SCHEMA));
  SCAN_SCHEMA.properties.shop = { type: 'STRING', nullable: true };
  SCAN_SCHEMA.properties.items = { type: 'ARRAY', items: { type: 'STRING' } };
  SCAN_SCHEMA.properties.isBill = { type: 'BOOLEAN' };
  SCAN_SCHEMA.properties.currencyShown = { type: 'BOOLEAN' };
  SCAN_SCHEMA.required = ['type', 'bucket', 'title', 'confident', 'isBill', 'currencyShown'];
  function scanSystem(c) {
    return aiSystem(c) + '\n' + [
      'The user sent a PHOTO of a bill, receipt, invoice or payment screenshot instead of words. Read it carefully.',
      'isBill: false if the image is not a bill, receipt, invoice or payment confirmation.',
      'type: "expense" (or "refund" if it is clearly a refund). amount: the final total actually paid (after tax, discounts and tips), not a subtotal. currency: the ISO code printed or implied by the bill.',
      'currencyShown: true if the bill itself shows its currency: a currency symbol, code or word with the amounts (like ₹, Rs, S$, $, ฿, ¥, "baht"), or a shop address or phone number in one country. false if nothing on the bill shows it and the currency is a guess.',
      'date: the bill date as YYYY-MM-DD if printed, else null. shop: the shop or company name as printed, in normal capitalisation.',
      'title: 2 to 4 words, like "DMart groceries" or "Dinner at Toit". items: up to 12 short item names in plain English, without prices. note: null.'
    ].join('\n');
  }
  const RECAP_SYSTEM = 'You write one short, warm, specific sentence (under 25 words) about a person\'s month of spending for their own money app. Plain English, no emojis, no advice lists, no judgement. Mention the most notable change or pattern using the numbers given. Use the currency symbol given.';
  const RECAP_SCHEMA = { type: 'OBJECT', properties: { insight: { type: 'STRING' } }, required: ['insight'] };
  function suggestPrompt(q) {
    return {
      system: 'You help set up a personal expense tracker. For a spending bucket, list words people would say when logging an expense that belongs there: item names, shop and app names, services (common worldwide plus India and Singapore). Lowercase, 1 to 3 words each, no duplicates. Avoid words that clearly belong to these other buckets: ' + (q.others || []).join(', ') + '.',
      user: 'Bucket: "' + String(q.label).slice(0, 60) + '". Sub-buckets: ' + (q.subs || []).slice(0, 12).map(function (x) { return '"' + String(x).slice(0, 40) + '"'; }).join(', ') + '. Give up to 25 words for the bucket overall and up to 12 for each sub-bucket.',
      schema: { type: 'OBJECT', properties: { words: { type: 'ARRAY', items: { type: 'STRING' } }, subs: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, words: { type: 'ARRAY', items: { type: 'STRING' } } } } } }, required: ['words'] }
    };
  }
  // 1.18: a note with several entries is read as a list. Joining things of the same bucket happens on the phone, as for the rules.
  const LIST_SCHEMA = { type: 'OBJECT', properties: { entries: { type: 'ARRAY', items: AI_SCHEMA } }, required: ['entries'] };
  function listSystem(c) {
    return aiSystem(c).replace('into a structured entry for', 'into structured entries for') + '\n' + [
      'The note may describe several separate payments. Return entries: one object per separate thing the money went to, in the order the user said them, each with the fields above.',
      'One entry, not several: a sum or product for one thing ("300 + 200 at Costa", "2 coffees at 150 each", "500 with 50 off"); a tip, tax, delivery or service fee (it joins the thing before it); a correction ("300, no sorry 350" is one entry of 350).',
      'Not an entry at all: a total or an amount said again ("so 419 in all"), money left over or a balance, a budget or limit, a plan for later, cash taken out of an ATM, an asking price that was not paid.',
      'Different things said together are separate entries ("coffee 200 plus cab 300", "lunch 450 and dinner 800"), even when they belong in the same bucket.',
      'Every amount must come from the user\'s words (or be their sum or product). Never invent an entry or an amount.'
    ].join('\n');
  }
  // the phone checks Gemini: every amount must be a number the user said, or a sum or product of a few of them
  function amountsOk(raw, amounts, ctx) {
    let S = null; try { S = mathScan(normSay(String(raw || ''), ctx)); } catch (_) { S = null; }
    const nums = [];
    if (S) { S.seq.forEach(t => { if (t.k === 'A' && !t.pct && t.v > 0) nums.push(t.v); }); S.groups.forEach(g => nums.push(g.v)); }
    try { wordNumbers(normSay(String(raw || ''), ctx).toLowerCase(), true).forEach(v => nums.push(v)); } catch (_) {} // 1.22: amounts said in words, as the rules read them
    const n = nums.slice(0, 12);
    const ok = v => {
      if (!(typeof v === 'number' && v > 0)) return false;
      for (let m = 1; m < (1 << n.length); m++) { let x = 0; for (let i = 0; i < n.length; i++) if (m & (1 << i)) x += n[i]; if (Math.abs(x - v) < 0.011) return true; }
      for (let i = 0; i < n.length; i++) for (let j = 0; j < n.length; j++) if (i !== j && Math.abs(n[i] * n[j] - v) < 0.011) return true;
      return false;
    };
    return (amounts || []).length > 0 && amounts.every(ok);
  }
  const AI = { MODELS: AI_MODELS, SCHEMA: AI_SCHEMA, SCAN_SCHEMA, LIST_SCHEMA, system: aiSystem, listSystem, amountsOk, scanSystem, RECAP_SYSTEM, RECAP_SCHEMA, suggestPrompt };

  g.XT = { flowOf, flowGuard, TRANSFER_SUBS, normSay, splitParts, groupMany, namedCurrency, setCountries, findPlace, TMAP_TRIP: { Travel: 'Cabs & trains', Commute: 'Cabs & trains', Food: 'Food', Entertainment: 'Activities & experiences', Shopping: 'Shopping', Misc: 'Misc' }, splitShares, splitEntries, TRAVEL_BUCKET, TRAVEL_SUBS, AI, famPeople, cleanLearn, learnTokens, DEFAULT_BUCKETS, STARTER_BUCKETS, detectCurrency, isHomey, setBuckets, setRedirects, setRegions, detect, effectOf, toRow, SHEET_HEAD, draftToEntries, describe, BUCKETS, INVEST_SUBS, TYPES, bucketById, parseText, parseMany, parseAmount, parseDate, learnFrom, ymd, fromYmd, classifyExpense, detectType };
})(typeof window !== 'undefined' ? window : globalThis);
