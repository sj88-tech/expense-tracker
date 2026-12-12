/**
 * Sterling → Google Sheet.
 * Paste this whole file into Extensions › Apps Script, run `setup` once,
 * then Deploy › New deployment › Web app (Execute as: Me · Who has access: Anyone).
 * The parser below is the same one the app uses, so Siri entries are sorted the same way.
 */
/* Parser + taxonomy. Pure functions, no DOM. */
(function (g) {
  'use strict';

  const DEFAULT_BUCKETS = [
    { id: 'personal', label: 'Personal', color: '#E8B4A0', subs: ['Food', 'Shopping', 'Travel', 'Internet', 'Personal Maintenance', 'Health', 'Entertainment', 'Subscriptions', 'Misc'] },
    { id: 'famtravel', label: 'Fam Travel', color: '#8FB3D9', subs: ['Cab', 'Train', 'Flight', 'Accommodation', 'Food', 'Visa', 'Misc'] },
    { id: 'household', label: 'Household', color: '#D9C79A', subs: ['Grocery', 'Shopping', 'Entertainment', 'Electricity', 'Internet', 'Food', 'Travel', 'Misc'] },
    { id: 'family', label: 'Family', color: '#E6E8EB', subs: ['Mom Allowance', 'Dad Allowance', 'Krishna Allowance', 'Health Insurance', 'Others'] },
    { id: 'mommed', label: "Mom's Medical", color: '#8FD8B4', subs: [] },
    { id: 'dadmed', label: "Dad's Medical", color: '#7CC9C9', subs: [] },
    { id: 'gifts', label: 'Gifts', color: '#C3A6E0', subs: ['Maau Maau', 'Others'] },
    { id: 'business', label: 'Business', color: '#A7B0BA', subs: ['Software & Tools', 'Equipment', 'Internet', 'Co-working', 'Misc'] },
    { id: 'misc', label: 'Misc', color: '#7D828A', subs: [] }
  ];
  const clone = x => JSON.parse(JSON.stringify(x));
  // The live bucket list. Starts as the defaults; the app swaps in the user's own list with setBuckets().
  const BUCKETS = clone(DEFAULT_BUCKETS);
  const DEFAULT_SUBS = new Set(DEFAULT_BUCKETS.reduce((a, b) => a.concat(b.subs.map(x => b.id + '|' + x)), []));
  function setBuckets(list) {
    if (!Array.isArray(list) || !list.length) return;
    BUCKETS.length = 0;
    list.forEach(b => BUCKETS.push(clone(b)));
    if (!BUCKETS.some(b => b.id === 'misc')) BUCKETS.push({ id: 'misc', label: 'Misc', color: '#7D828A', subs: [] });
  }
  const STARTER_BUCKETS = function (family) {
    const list = clone(DEFAULT_BUCKETS).filter(b => b.id !== 'mommed' && b.id !== 'dadmed');
    const fam = list.find(b => b.id === 'family');
    fam.subs = (family || []).map(n => n + ' Allowance').concat(['Health Insurance', 'Others']);
    const ft = list.find(b => b.id === 'famtravel'); ft.label = 'Family Travel';
    const gifts = list.find(b => b.id === 'gifts'); gifts.subs = ['Family', 'Friends', 'Others'];
    const biz = list.find(b => b.id === 'business'); biz.label = 'Work';
    return (family && family.length) ? list : list.filter(b => b.id !== 'family' && b.id !== 'famtravel');
  };
  const INVEST_SUBS = ['SIPs/Stocks', 'Physical Gold'];

  const TYPES = {
    expense: { label: 'Expense', short: 'Expense' },
    income: { label: 'Income', short: 'Income' },
    lent: { label: 'Lent', short: 'Lent' },
    repaid_to_me: { label: 'Got back', short: 'Got back' },
    borrowed: { label: 'Borrowed', short: 'Borrowed' },
    repaid_by_me: { label: 'Paid back', short: 'Paid back' },
    investment: { label: 'Invested', short: 'Invested' },
    refund: { label: 'Refund', short: 'Refund' }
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
    if (/\bday before yesterday\b/.test(t)) return shift(2);
    if (/\byesterday\b/.test(t)) return shift(1);
    const wd = t.match(/\b(?:last|on|this)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
    if (wd) {
      const target = DAYS.indexOf(wd[1]);
      let diff = (base.getDay() - target + 7) % 7;
      if (/\blast\b/.test(wd[0]) && diff === 0) diff = 7;
      return shift(diff);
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
  const BIG = { thousand: 1e3, k: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };
  const SUFFIX = { k: 1e3, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7, hundred: 100 };

  function wordNumbers(t) {
    const toks = t.split(/[^a-z]+/).filter(Boolean);
    let best = null, total = 0, cur = 0, active = false;
    const flush = () => { if (active) { const v = total + cur; if (v > 0 && (best === null || v > best)) best = v; } total = 0; cur = 0; active = false; };
    for (let i = 0; i < toks.length; i++) {
      const w = toks[i], next = toks[i + 1];
      if (w in NUMW) { cur += NUMW[w]; active = true; }
      else if (w === 'a' && next && (next === 'hundred' || next in BIG)) { cur += 1; active = true; }
      else if (w === 'half' && active) { cur += 0.5; }
      else if (w === 'hundred' && active) { cur = (cur || 1) * 100; }
      else if (w in BIG && active) { total += (cur || 1) * BIG[w]; cur = 0; }
      else if (w === 'and' && active) { /* keep going */ }
      else flush();
    }
    flush();
    return best;
  }

  function parseAmount(t) {
    const usd = /\$|\bdollars?\b|\busd\b|\bbucks\b/.test(t);
    let clean = t.replace(/(\d),(?=\d)/g, '$1');
    // dictation sometimes splits a number: "four ₹50" / "four rupees 50" for 450, "two ₹99" for 299
    const DIG = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
    clean = clean.replace(/\b(one|two|three|four|five|six|seven|eight|nine)\s*(₹|rs\.?|rupees?)\s*(\d{2})\b/g, (m, w, cur, n) => '₹' + DIG[w] + n);
    const re = /(₹|\brs\.?|\binr|\$)?\s*(\d+(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|crores?|hundred)?\b/g;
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
    return { amount: amount === null ? null : Math.round(amount * 100) / 100, currency: usd ? 'USD' : 'INR' };
  }

  /* ---------- people ---------- */
  const STOP = new Set(('me my the a an him her them back rs rupees rupee inr for it some money cash i you on and half dinner lunch breakfast via ' +
    'paytm gpay upi bank account to from with of in at by this that today yesterday last week next return returned will he she they ' +
    'paid pay gave give got received lent borrowed loan owes owe split taco qualtivate dollars dollar usd bucks k thousand lakh hundred ' +
    'please also just again our your their his it\'s its was is be has had have bill fees fee').split(' '));
  const FAMILY_WORDS = /\b(mom|mum|mother|maa|mummy|ma|dad|papa|father|krishna|bro|brother|family|fam|parents)\b/;

  function findPerson(t, raw, people) {
    // known people first (longest name first)
    const known = [...people].sort((a, b) => b.length - a.length);
    for (const p of known) {
      const re = new RegExp('\\b' + p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
      if (re.test(t)) return p;
    }
    const pats = [
      /\b(?:lent|loaned|loan to|gave|give|paid|pay|returned|repaid|owe|borrowed from|took from|back from|back to|from|to|with)\s+(?:back\s+)?(?:to\s+)?([a-z]+)/g,
      /^([a-z]+)\s+(?:paid|returned|gave|lent|owes|sent|repaid|ne)\b/g
    ];
    for (const re of pats) {
      let m;
      while ((m = re.exec(t))) {
        const w = m[1];
        if (!STOP.has(w) && !/^\d/.test(w) && w.length > 1) {
          const orig = raw.match(new RegExp('\\b' + w + '\\b', 'i'));
          const s = orig ? orig[0] : w;
          return s.charAt(0).toUpperCase() + s.slice(1);
        }
      }
    }
    return null;
  }

  /* ---------- type ---------- */
  function detectType(t, incomeSources) {
    const srcRe = incomeSources.length ? new RegExp('\\b(' + incomeSources.map(s => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b') : null;
    if (/\b(refund(ed)?|cashback|cash back)\b/.test(t)) return 'refund';
    // repayments
    if (/\b(i|we)\s+(paid|gave|returned|repaid|sent)\b.*\bback\b/.test(t) || /\b(paid|gave|returned|sent)\b.*\bback to\b/.test(t) || /\bpaid back\s+(?!me\b)[a-z]+/.test(t) && /^(i\b|paid back)/.test(t) || /\b(returned|repaid)\b.*\bto\b/.test(t) || /^repaid\b/.test(t))
      return 'repaid_by_me';
    if (/^(?!i\b|we\b)[a-z]+ (returned|repaid)\b(?!.*\bto\b)/.test(t)) return 'repaid_to_me';
    if (/\b[a-z]+ ne\b.*\b(wapas|vapas|vaapas|lautaye|lauta|return)\b/.test(t)) return 'repaid_to_me';
    if (/\b(wapas|vapas)\b.*\b(kiye|kiya|diye|diya|de diye)\b/.test(t) && /\bko\b/.test(t)) return 'repaid_by_me';
    if (/\budhaar\b/.test(t) && /\bliye|liya\b/.test(t)) return 'borrowed';
    if (/\budhaar\b/.test(t)) return 'lent';
    if (/\b(got|get|received|recieved)\b.*\bback\b/.test(t) || /\b(paid|gave|returned|repaid|sent)\s+(me\s+)?back\b/.test(t) || /\breturned (me|my)\b/.test(t) || /\brepaid me\b/.test(t) || /\bpaid me back\b/.test(t))
      return 'repaid_to_me';
    if (/\b(borrowed|borrow)\b/.test(t) || /\blent me\b/.test(t) || /\btook (a )?loan\b/.test(t) || /\btook (?:₹|rs\.?\s*)?(?:\d[\d,]*k?|money|cash|some money|a few)\b.* from\b/.test(t) && !/\bfrom (?:the )?(atm|bank|account)\b/.test(t))
      return 'borrowed';
    if (/\blent\b|\bloaned\b|\bloan to\b|\bgave .*\b(return|back|loan)\b/.test(t)) return 'lent';
    if (/\bsip\b|\bmutual funds?\b|\bstocks?\b|\bshares\b|\binvest(ed|ment|ing)?\b|\b(gold (coin|coins|bar|biscuit))\b|\bphysical gold\b|\bdigital gold\b|\bbought gold\b/.test(t)) return 'investment';
    if (srcRe && srcRe.test(t) && !/\bfor\s+(taco|qualtivate)\b/.test(t)) return 'income';
    if (/\b(maid|cook|driver|staff|help|helper|nanny|guard)\b/.test(t)) return 'expense';
    if (/\b(salary|invoice|got paid|credited|earned|income|payment from|paid me|received (payment|money|from))\b/.test(t)) return 'income';
    return 'expense';
  }

  /* ---------- buckets ---------- */
  const R = {
    mom: /\b(mom|mum|mother|maa|mummy|ma)\b/,
    dad: /\b(dad|papa|father|daddy)\b/,
    krishna: /\b(krishna|bro|brother|bhai|bhaiya)\b/,
    fam: FAMILY_WORDS,
    home: /\b(home|house|ghar|household|flat)\b/,
    med: /\b(medicine|medicines|meds|medical|doctor|dr|hospital|pharmacy|chemist|tests?|lab|scan|mri|x-?ray|checkup|check-up|clinic|physio|physiotherapy|surgery|consultation|tablets?|dawai|dawa|dava|injection|blood test|1mg|pharmeasy|netmeds|apollo|medplus|practo)\b/,
    insurance: /\b(insurance|mediclaim)\b/,
    allowance: /\b(allowance|pocket money|monthly money|sent|transfer(red)?|gave|give|kharcha)\b/,
    gift: /\b(gift|gifts|present|presents)\b/,
    maau: /\b(maau|mau|maau maau)\b/,
    trip: /\b(trip|vacation|holiday|travel|travelling|traveling|tour)\b/,
    cab: /\b(cab|uber|ola|rapido|auto|taxi|rickshaw|metro|bus|petrol|fuel|toll|parking)\b/,
    train: /\b(train|irctc|railway)\b/,
    flight: /\b(flight|flights|indigo|air india|vistara|akasa|airfare|plane)\b/,
    stay: /\b(hotel|hotels|airbnb|stay|hostel|resort|accommodation|homestay|guesthouse|guest house|lodge|villa|oyo|booking\.com|makemytrip)\b/,
    visa: /\b(visa|passport)\b/,
    wifi: /\b(wifi|wi-fi|broadband|fiber|fibre|act fibernet|home internet)\b/,
    mobile: /\b(recharge|recharged|recharging|mobile data|phone bill|data pack|postpaid|prepaid|jio|airtel|vi)\b/,
    internet: /\binternet\b/,
    electricity: /\b(electricity|electric|power bill|light bill|bescom|msedcl|tata power|adani)\b/,
    grocery: /\b(grocer(y|ies)|blinkit|zepto|instamart|bigbasket|big basket|dmart|d-mart|vegetables|veggies|sabzi|milk|fruits|kirana|ration)\b/,
    food: /\b(swiggy|zomato|food|lunch|dinner|breakfast|snacks?|coffee|chai|tea|restaurant|cafe|pizza|burger|biryani|starbucks|dominos|kfc|mcdonalds|eat|ate|eating|meal|dessert|ice ?cream)\b/,
    maint: /\b(salon|haircut|hair|parlou?r|spa|manicure|pedicure|nails|skincare|skin care|makeup|nykaa|waxing|facial|grooming|threading)\b/,
    shopping: /\b(amazon|flipkart|myntra|ajio|meesho|shopping|clothes|shoes|dress|kurta|jeans|top|bag|bought|purchase|zara|h&m)\b/,
    subs: /\b(netflix|spotify|prime|hotstar|youtube premium|icloud|apple music|apple one|subscription|membership)\b/,
    ent: /\b(movie|movies|cinema|pvr|inox|concert|bookmyshow|game|games|gaming|party|drinks|bar|club|pub|outing|event|bowling|arcade|museum|theatre|theater|standup|stand-up|comedy show|play|zoo|amusement)\b/,
    health: /\b(gym|fitness|yoga|vitamins|supplements?|protein|whey|therapy|dentist|eye|spectacles|glasses|lenses)\b/,
    bizSoftware: /\b(software|figma|canva|notion|ahrefs|semrush|chatgpt|claude|domain|hosting|wordpress|grammarly|adobe|zoom|slack|tool|tools|saas|api)\b/,
    bizEquip: /\b(printer|ink|scanner|router|laptop|monitor|keyboard|mouse|headphones|headset|webcam|mic|microphone|equipment|desk|chair|charger|ssd|ipad|macbook)\b/,
    foodApp: /\b(uber eats|swiggy|zomato|eatsure|dominos|domino's|mcdonalds|kfc)\b/,
    homeShop: /\b(curtains?|furniture|sofa|mattress|bedsheets?|pillows?|cushions?|utensils|cookware|decor|appliance|mixer|fridge|washing machine|bulbs?|home decor)\b/,
    homeMisc: /\b(gas cylinder|cylinder|lpg|maid|cook|plumber|electrician|carpenter|rent|society maintenance|water bill|repair|repairs|pest control|cleaning|laundry|ironing|dhobi|house help)\b/,
    cowork: /\b(cowork|co-work|coworking|co-working|wework|office space)\b/,
    work: /\b(work|business|client|office)\b/
  };

  const escRe = x => x.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Words the user's own buckets add: custom buckets/sub-buckets, and family members' allowance names.
  function customMatch(t) {
    for (const b of BUCKETS) {
      if (b.id === 'family') {
        for (const sub of b.subs) {
          const m = sub.match(/^(.+?)\s+allowance$/i);
          if (m && !/^(mom|dad|krishna)$/i.test(m[1]) && new RegExp('\\b' + escRe(m[1]) + '\\b').test(t)) return [b.id, sub];
        }
      }
      for (const sub of b.subs) {
        if (DEFAULT_SUBS.has(b.id + '|' + sub)) continue;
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
    const fam = FAMILY_WORDS.test(t);
    for (const x of b.subs) {
      const w = x.toLowerCase();
      if (new RegExp('\\b' + escRe(w) + 's?\\b').test(t)) return x;
      if (bid === 'gifts' && w === 'family' && fam) return x;
      if (bid === 'gifts' && (w === 'friends' || w === 'friend') && /\bfriends?\b/.test(t)) return x;
    }
    return sub;
  }
  // Make sure a guess points at a bucket/sub-bucket that still exists in the user's list.
  function settle(pair) {
    let [bid, sub] = pair;
    let b = bucketById(bid);
    // a default bucket the user removed: fall back to the nearest one they still have
    const FALLBACK = { mommed: [['family', 'Others'], ['personal', 'Health']], dadmed: [['family', 'Others'], ['personal', 'Health']], famtravel: [['personal', 'Travel']], gifts: [['personal', 'Shopping']], business: [['personal', 'Misc']] };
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
  function classifyExpense(t) {
    const c = customMatch(t);
    const r = c ? settle(c) : settle(rawClassify(t));
    if (r[2] && r[0] !== 'misc') r[1] = refineSub(r[0], r[1], t);
    return r;
  }
  function rawClassify(t) {
    const has = k => R[k].test(t);
    const famTrip = has('fam') && (has('trip') || has('flight') || has('train') || has('stay') || has('visa'));
    // medical for parents
    const goingSomewhere = has('cab') || has('train') || has('flight');
    if (has('med') && has('mom') && !has('dad') && !goingSomewhere) return ['mommed', null];
    if (has('med') && has('dad') && !has('mom') && !goingSomewhere) return ['dadmed', null];
    if (has('insurance')) return ['family', 'Health Insurance'];
    // gifts
    if (has('gift')) return ['gifts', has('maau') ? 'Maau Maau' : 'Others'];
    // business
    if (has('cowork')) return ['business', 'Co-working'];
    if (has('bizSoftware')) return ['business', 'Software & Tools'];
    if (has('bizEquip')) return ['business', 'Equipment'];
    if (has('work') && (has('internet') || has('wifi') || has('mobile'))) return ['business', 'Internet'];
    // travel
    const travelSub = has('visa') ? 'Visa' : has('flight') ? 'Flight' : has('train') ? 'Train' : has('stay') ? 'Accommodation' : has('cab') ? 'Cab' : null;
    if (famTrip || (has('fam') && travelSub)) {
      const sub = travelSub || (has('food') ? 'Food' : 'Misc');
      return ['famtravel', sub];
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
    if (has('ent')) return [has('home') ? 'household' : 'personal', 'Entertainment'];
    if (has('shopping')) return [has('home') ? 'household' : 'personal', 'Shopping'];
    // family allowances (family member mentioned, nothing more specific)
    if (has('mom') && !has('dad') && !has('krishna')) return ['family', 'Mom Allowance'];
    if (has('dad') && !has('mom') && !has('krishna')) return ['family', 'Dad Allowance'];
    if (has('krishna') && !has('mom') && !has('dad')) return ['family', 'Krishna Allowance'];
    if (has('fam')) return ['family', 'Others'];
    if (has('maau')) return ['gifts', 'Maau Maau'];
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
  function parseText(raw, ctx) {
    ctx = ctx || {};
    const today = ctx.today || new Date();
    const people = ctx.people || [];
    const sources = ctx.incomeSources || ['Taco', 'Qualtivate'];
    const learn = ctx.learn || {};
    const t = ' ' + String(raw || '').toLowerCase().replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim() + ' ';
    const tt = t.trim();

    const { amount, currency } = parseAmount(tt);
    let type = detectType(tt, sources);
    const date = ymd(parseDate(tt, today));
    const d = { type, amount, currency, date, bucket: null, sub: null, person: null, note: '', raw: String(raw || '').trim(), split: null, confident: true };

    // split: "dinner 3000 split with priya" / "priya owes half" / "priya owes me 1200"
    const splitWith = tt.match(/\bsplit(?: it)?(?: with| between)?\s+([a-z]+)/);
    const owesHalf = tt.match(/\b([a-z]+)\s+owes?\s+(?:me\s+)?half\b/);
    const owesAmt = tt.match(/\b([a-z]+)\s+owes?\s+(?:me\s+)?(?:₹|rs\.?\s*)?(\d[\d,]*)/);
    if (type === 'expense' && (splitWith || owesHalf || owesAmt)) {
      const who = (splitWith && splitWith[1]) || (owesHalf && owesHalf[1]) || (owesAmt && owesAmt[1]);
      if (who && !STOP.has(who)) {
        const orig = d.raw.match(new RegExp('\\b' + who + '\\b', 'i'));
        const name = orig ? orig[0].charAt(0).toUpperCase() + orig[0].slice(1) : who;
        let share = null;
        if (owesAmt && !owesHalf) share = Number(owesAmt[2].replace(/,/g, ''));
        const { amount: total } = parseAmount(tt.replace(owesAmt && !owesHalf ? owesAmt[0] : '§', ''));
        if (total) d.amount = total;
        if (!share && d.amount) share = Math.round(d.amount / 2);
        d.split = { person: name, share };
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
            const BIAS = { famtravel: ' family trip', household: ' home', business: ' work' };
            const again = BIAS[b] ? settle(rawClassify(tt + BIAS[b])) : null;
            if (again && again[0] === b && again[1]) sb = again[1];
            else sb = bk && rule[1] && bk.subs.includes(rule[1]) ? rule[1] : lb[1];
          }
          ok = true;
        }
      }
      d.bucket = b; d.sub = sb;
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
  const TR = { sip: 'SIP', sips: 'SIPs', emi: 'EMI', upi: 'UPI', mummy: 'Mom', mumma: 'Mom', mummyji: 'Mom', mom: 'Mom', mommy: 'Mom', maa: 'Mom', ma: 'Mom', mother: 'Mom', papa: 'Dad', dad: 'Dad', daddy: 'Dad', pappa: 'Dad', father: 'Dad', bhai: 'Krishna', bhaiya: 'Krishna', brother: 'Krishna', dawai: 'medicines', dawaai: 'medicines', dawa: 'medicines', khana: 'food', sabzi: 'vegetables', sabji: 'vegetables', doodh: 'milk', kiraya: 'rent', bijli: 'electricity', kapde: 'clothes', chai: 'chai' };
  const AMT_RE = /(?:₹|rs\.?|inr|\$|usd)\s*\d(?:[\d,.]*\d)?\s*(?:k|lakhs?|thousand|hundred)?|\b\d(?:[\d,.]*\d)?\s*(?:k|lakhs?|thousand|hundred)?\s*(?:rupees|rupaye|rupay|rs\.?|bucks|dollars|usd|inr)?(?=\s|$|[,.!?])|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakh|and)(?:[\s-]+(?:one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|and))*\s+(?:rupees|bucks|dollars|hundred|thousand)\b|\b(?:rupees|rupaye|rupay|bucks)\b/gi;
  const DATE_RE = /\b(?:today|yesterday|tonight|this (?:morning|evening|afternoon)|last (?:night|week|month)|day before yesterday|kal|aaj|parso|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:last )?(?:mon|tues|wednes|thurs|fri|satur|sun)day|on (?:the )?\d{1,2}(?:st|nd|rd|th)?(?: of)?(?: \w+)?|\d{1,2}(?:st|nd|rd|th)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*)\b/gi;
  const FILLER = new Set(('um uh umm like just basically actually okay ok so please log add note it the a an i we my our me some of worth rs inr was were is are have has had ko ki ka ke ne diye diya de dena diye liye liya kiye kiya kar karke kiya hai tha thi mein main se par pe wala wali wale kharcha kharch total about around approx approximately').split(' '));
  const VERBS = new Set('invested invest transferred transfer paid pay spent spend bought buy got get ordered order took take gave give sent send booked book purchased purchase renewed renew recharged recharge topped had did made'.split(' '));
  const CONNECT = new Set('for to from with at in on during via by split'.split(' '));
  const cap = s => s && !/^[a-z][A-Z]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s || '';
  const DNUMW = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|lakhs?|crores?)';
  const DNUMRUN = new RegExp('\\b' + DNUMW + '(?:[\\s-]+(?:and[\\s-]+)?' + DNUMW + ')*\\b', 'gi');
  function strip(raw) {
    return String(raw || '').replace(/[“”"]/g, '').replace(/\b(?:one|two|three|four|five|six|seven|eight|nine)\s*(?=₹|rs\b)/gi, ' ').replace(AMT_RE, ' ').replace(DNUMRUN, m => /hundred|thousand|lakh|crore|ty\b|teen\b/i.test(m) || /\s/.test(m.trim()) ? ' ' : m).replace(/\b(?:rupees|rupaye|bucks|dollars)\b/gi, ' ').replace(DATE_RE, ' ');
  }
  const tidy = s => s.replace(/\s+([,.!?])/g, '$1').replace(/([,.!?])(?:\s*[,.!?])+/g, '$1').replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,-]+$/g, '').trim();
  function words(raw) {
    const s = strip(raw).replace(/[.!?;:]+/g, ' ').replace(/,/g, ' , ').replace(/\s+/g, ' ').trim();
    return s ? s.split(' ').map(w => { const l = w.toLowerCase().replace(/['’]s$/, ''); return TR[w.toLowerCase()] || (TR[l] && /^[A-Z]/.test(TR[l]) ? TR[l] : w); }) : [];
  }
  function describe(raw, d) {
    d = d || {};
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
    else if (d.bucket === 'family' && /Allowance$/.test(d.sub || '')) title = 'Given to ' + d.sub.replace(/ Allowance$/, '') + (why && !/^(Mom|Dad|Krishna)$/.test(why) ? ' · ' + why : '');
    else {
      const head = []; let i = 0;
      const FAM = ['Mom', 'Dad', 'Krishna'];
      while (i < ws.length && (FILLER.has(low[i]) || VERBS.has(low[i]) || CONNECT.has(low[i]) || ws[i] === ',' || (FAM.includes(ws[i]) && ws.slice(i + 1).some((w, k) => !FILLER.has(low[i + 1 + k]) && !CONNECT.has(low[i + 1 + k]) && !FAM.includes(w) && w !== ',')))) i++;
      for (; i < ws.length && head.length < 4; i++) {
        if (CONNECT.has(low[i]) || ws[i] === ',' || FILLER.has(low[i])) break;
        head.push(ws[i]);
      }
      const hl = head.map(h => h.toLowerCase());
      let ctx = '';
      const ti = low.findIndex(w => /^(trip|vacation|holiday|holidays)$/.test(w));
      if (ti >= 0 && !hl.includes(low[ti])) {
        const nx = low[ti + 1], pv = low[ti - 1];
        const place = (nx === 'to' || nx === 'in') && ws[ti + 2] && !FILLER.has(low[ti + 2]) ? ws[ti + 2] : (pv && !FILLER.has(pv) && !CONNECT.has(pv) && !['family', 'fam', 'our', 'work', 'office', 'a'].includes(pv) ? ws[ti - 1] : '');
        ctx = place ? cap(place) + ' trip' : (low.includes('family') || low.includes('fam') ? 'family trip' : 'trip');
      } else {
        const fam = [];
        low.forEach((w, k) => { if ((w === 'for' || w === 'with') && ws[k + 1] && ws[k + 1] !== ',' && (['Mom', 'Dad', 'Krishna', 'parents', 'family', 'friends'].includes(ws[k + 1]) || /^[A-Z]/.test(ws[k + 1])) && !hl.includes(low[k + 1])) fam.push([w, ws[k + 1]]); });
        ['Mom', 'Dad', 'Krishna'].forEach(n => { if (ws.includes(n) && !head.includes(n) && !fam.some(f => f[1] === n)) fam.push(['for', n]); });
        if (fam.length) ctx = fam[0][0] + ' ' + fam.map(f => f[1]).join(' & ');
      }
      title = cap(head.join(' '));
      if (title && ctx) title += ' · ' + ctx;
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
    return { title: title.slice(0, 48), note };
  }

  /* ---------- sheet rows (shared by the app and the Google Sheet script) ---------- */
  const SPECIAL_LABELS = { income: 'Income', investments: 'Investments', loans: 'Loans' };
  function effectOf(e) {
    return {
      spend: e.type === 'expense' ? e.amount : e.type === 'refund' ? -e.amount : 0,
      income: e.type === 'income' ? e.amount : 0,
      invest: e.type === 'investment' ? e.amount : 0,
      owed: e.type === 'lent' ? e.amount : e.type === 'repaid_to_me' ? -e.amount : e.type === 'borrowed' ? -e.amount : e.type === 'repaid_by_me' ? e.amount : 0
    };
  }
  const SHEET_HEAD = ['ID', 'Date', 'Month', 'Type', 'Bucket', 'Sub-bucket', 'Amount (₹)', 'Currency', 'Original amount', 'Person', 'Title', 'Note', 'Spend', 'Income', 'Invested', 'Owed to you change', 'Logged at', 'Data'];
  function toRow(e) {
    const f = effectOf(e); const b = bucketById(e.bucket);
    const label = b ? b.label : SPECIAL_LABELS[e.bucket] || 'Misc';
    return [e.id, e.date, e.date.slice(0, 7), TYPES[e.type] ? TYPES[e.type].label : e.type, label, e.sub || '', e.amount, e.currency || 'INR', e.origAmount || '', e.person || '', e.title || '', e.note || '', f.spend, f.income, f.invest, f.owed, new Date(e.createdAt || Date.now()).toISOString(), JSON.stringify(e)];
  }
  // A parsed draft -> one or two finished entries (two when a split creates a loan)
  function draftToEntries(d, rate, idFn) {
    const r = d.currency === 'USD' ? (rate || 85) : 1;
    const inr = Math.round(d.amount * r * 100) / 100;
    const now = Date.now();
    const e = { id: idFn(), date: d.date, type: d.type, amount: inr, currency: d.currency, origAmount: d.currency === 'USD' ? d.amount : null, rate: d.currency === 'USD' ? r : null,
      bucket: d.bucket, sub: d.sub || null, person: ['lent', 'borrowed', 'repaid_to_me', 'repaid_by_me'].includes(d.type) ? d.person : null, title: d.title || '', note: d.note || '', createdAt: now, group: null, splitTotal: null };
    const out = [e];
    if (d.split && d.type === 'expense' && d.split.person && d.split.share > 0 && d.split.share < d.amount) {
      const share = Math.round(d.split.share * r * 100) / 100; const group = idFn();
      e.amount = Math.round((inr - share) * 100) / 100; e.splitTotal = inr; e.group = group;
      out.push({ id: idFn(), date: e.date, type: 'lent', amount: share, currency: d.currency, origAmount: d.currency === 'USD' ? d.split.share : null, rate: e.rate, bucket: 'loans', sub: null, person: d.split.person, title: 'Split: ' + (d.title || ''), note: '', createdAt: now + 1, group: group, splitTotal: null });
    }
    return out;
  }

  g.XT = { cleanLearn, learnTokens, DEFAULT_BUCKETS, STARTER_BUCKETS, setBuckets, effectOf, toRow, SHEET_HEAD, draftToEntries, describe, BUCKETS, INVEST_SUBS, TYPES, bucketById, parseText, parseAmount, parseDate, learnFrom, ymd, fromYmd, classifyExpense, detectType };
})(typeof window !== 'undefined' ? window : globalThis);

/* ======================= Google Sheet side ======================= */
var XT = globalThis.XT;
var HEAD = XT.SHEET_HEAD;
var INR = '[>=10000000]₹##\\,##\\,##\\,##0;[>=100000]₹##\\,##\\,##0;₹##,##0';
var BG = '#0B0C0E', CARD = '#15171A', TEXT = '#E6E8EB', MUTED = '#9AA0A6', LINE = '#2A2D32';

function setup() {
  var ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('Asia/Kolkata');
  var log = ss.getSheetByName('Log') || ss.insertSheet('Log', 0);
  log.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground(CARD).setFontColor(TEXT);
  log.setFrozenRows(1);
  log.getRange('A:C').setNumberFormat('@');
  log.getRange('G:G').setNumberFormat(INR);
  log.getRange('M:P').setNumberFormat(INR);
  log.hideColumns(1); log.hideColumns(18);
  log.setColumnWidth(12, 260);

  var d = ss.getSheetByName('Dashboard') || ss.insertSheet('Dashboard', 0);
  d.clear(); d.getCharts().forEach(function (c) { d.removeChart(c); });
  d.getRange('A1:Z200').setBackground(BG).setFontColor(TEXT);
  d.setColumnWidths(1, 8, 130);
  d.setHiddenGridlines(true);
  d.getRange('A1').setValue('STERLING').setFontColor(MUTED).setFontSize(9);
  d.getRange('A2').setValue('Month (type yyyy-mm to change)').setFontColor(MUTED).setFontSize(9);
  d.getRange('B2').setFormula('=TEXT(TODAY(),"yyyy-mm")').setFontWeight('bold').setFontSize(14);
  var tiles = [['A4', 'Spent', '=SUMIFS(Log!M:M,Log!C:C,$B$2)'], ['C4', 'Earned', '=SUMIFS(Log!N:N,Log!C:C,$B$2)'], ['E4', 'Invested', '=SUMIFS(Log!O:O,Log!C:C,$B$2)'], ['G4', 'Owed to you (all time)', '=SUMIF(People!B2:B,">0")']];
  tiles.forEach(function (t) {
    var r = d.getRange(t[0]);
    r.setValue(t[1]).setFontColor(MUTED).setFontSize(9);
    r.offset(1, 0).setFormula(t[2]).setNumberFormat(INR).setFontSize(20).setFontWeight('bold');
    r.offset(0, 0, 2, 2).setBackground(CARD);
  });
  d.getRange('A8').setValue('Spend by bucket').setFontWeight('bold');
  d.getRange('A9').setFormula('=IFERROR(QUERY(Log!A:P,"select E, sum(M) where C = \'"&$B$2&"\' and M <> 0 group by E order by sum(M) desc label E \'Bucket\', sum(M) \'Spent\'",1),"No spending yet")');
  d.getRange('B10:B30').setNumberFormat(INR);
  d.getRange('A32').setValue('Sub-buckets this month').setFontWeight('bold');
  d.getRange('A33').setFormula('=IFERROR(QUERY(Log!A:P,"select E, F, sum(M) where C = \'"&$B$2&"\' and M <> 0 group by E, F order by E, sum(M) desc label E \'Bucket\', F \'Sub-bucket\', sum(M) \'Spent\'",1),"")');
  d.getRange('C34:C90').setNumberFormat(INR);
  d.getRange('E8').setValue('Month by month').setFontWeight('bold');
  d.getRange('E9').setFormula('=IFERROR(QUERY(Log!A:P,"select C, sum(M), sum(N), sum(O) where C is not null group by C order by C label C \'Month\', sum(M) \'Spent\', sum(N) \'Earned\', sum(O) \'Invested\'",1),"")');
  d.getRange('F10:H60').setNumberFormat(INR);
  var pie = d.newChart().setChartType(Charts.ChartType.PIE).addRange(d.getRange('A9:B22'))
    .setOption('title', 'Spend by bucket').setOption('pieHole', 0.55)
    .setOption('backgroundColor', BG).setOption('titleTextStyle', { color: TEXT }).setOption('legend', { textStyle: { color: TEXT } })
    .setOption('pieSliceBorderColor', BG)
    .setOption('colors', ['#E6E8EB', '#D9C79A', '#E8B4A0', '#8FD8B4', '#8FB3D9', '#C3A6E0', '#7CC9C9', '#A7B0BA', '#7D828A'])
    .setPosition(8, 10, 0, 0).setOption('width', 480).setOption('height', 320).build();
  d.insertChart(pie);
  var col = d.newChart().setChartType(Charts.ChartType.COLUMN).addRange(d.getRange('E9:G40'))
    .setOption('title', 'Spent vs earned').setOption('backgroundColor', BG).setOption('titleTextStyle', { color: TEXT })
    .setOption('legend', { textStyle: { color: TEXT }, position: 'top' }).setOption('colors', ['#8C9198', '#8FD8B4'])
    .setOption('hAxis', { textStyle: { color: MUTED } }).setOption('vAxis', { textStyle: { color: MUTED }, gridlines: { color: LINE } })
    .setPosition(26, 10, 0, 0).setOption('width', 480).setOption('height', 300).build();
  d.insertChart(col);

  var p = ss.getSheetByName('People') || ss.insertSheet('People');
  p.clear();
  p.getRange('A1:F200').setBackground(BG).setFontColor(TEXT);
  p.getRange('A1').setFormula('=IFERROR(QUERY(Log!A:P,"select J, sum(P) where J is not null and J <> \'\' and P <> 0 group by J order by sum(P) desc label J \'Person\', sum(P) \'Balance (+ they owe you, − you owe)\'",1),"No loans yet")');
  p.getRange('B2:B200').setNumberFormat(INR);
  p.setColumnWidths(1, 3, 220);
  p.setHiddenGridlines(true);

  var blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  ss.setActiveSheet(d);
}

// Adds a "Sterling" menu to the sheet, so a fresh copy can be connected in two taps.
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Sterling').addItem('Connect to the app', 'connectSterling').addToUi();
}
function connectSterling() {
  setup();
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#202124">' +
    '<p style="font-size:16px;margin:0 0 8px"><b>✓ Your Sterling sheet is ready.</b></p>' +
    '<p style="margin:0 0 8px">One last step to get the link for the app:</p>' +
    '<ol style="padding-left:18px;margin:0">' +
    '<li>Open <b>Extensions → Apps Script</b>.</li>' +
    '<li>Click the blue <b>Deploy</b> button → <b>New deployment</b>.</li>' +
    '<li>Click the ⚙ next to “Select type” → <b>Web app</b>.</li>' +
    '<li>Set <b>Who has access</b> to <b>Anyone</b>, then click <b>Deploy</b>.</li>' +
    '<li>If asked, click <b>Authorize access</b> and allow it.</li>' +
    '<li>Copy the <b>Web app URL</b> and paste it into Sterling.</li>' +
    '</ol><p style="color:#5f6368;margin:10px 0 0">Keep that link private. It lets the app write to this sheet.</p></div>'
  ).setWidth(420).setHeight(330);
  SpreadsheetApp.getUi().showModalDialog(html, 'Connect Sterling');
}

function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function logSheet() { var ss = SpreadsheetApp.getActive(); var l = ss.getSheetByName('Log'); if (!l) { setup(); l = ss.getSheetByName('Log'); } return l; }

function doGet(e) {
  if (e && e.parameter && e.parameter.pull) {
    var log = logSheet(); var last = log.getLastRow(); var out = [];
    if (last > 1) log.getRange(2, 1, last - 1, HEAD.length).getValues().forEach(function (r) {
      if (r[17]) { try { out.push(JSON.parse(r[17])); } catch (_) {} }  // every entry, so a fresh install can restore everything
    });
    var props = PropertiesService.getScriptProperties(), bl = null, cx = null;
    try { bl = JSON.parse(props.getProperty('buckets') || 'null'); } catch (_) {}
    try { cx = JSON.parse(props.getProperty('ctx') || 'null'); } catch (_) {}
    return json({ ok: true, entries: out, buckets: bl, ctx: cx });
  }
  return json({ ok: true, app: 'sterling' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.say !== undefined) return json(fromShortcut(body));
    if (body.ctx) {
      var props = PropertiesService.getScriptProperties();
      if (body.ctx.buckets) { var bs = JSON.stringify(body.ctx.buckets); if (bs.length <= 8800) props.setProperty('buckets', bs); delete body.ctx.buckets; }
      var learnKeys = Object.keys(body.ctx.learn || {});
      var str = JSON.stringify(body.ctx);
      while (str.length > 8800 && learnKeys.length) { delete body.ctx.learn[learnKeys.pop()]; str = JSON.stringify(body.ctx); }
      if (str.length <= 8800) props.setProperty('ctx', str);
    }
    applyOps(body.ops || []);
    return json({ ok: true, applied: (body.ops || []).length });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function applyOps(ops) {
  if (!ops.length) return;
  var log = logSheet();
  var h1 = log.getRange(1, 1, 1, HEAD.length).getValues()[0] || [];
  if (String(h1[10]) !== HEAD[10] || String(h1[11]) !== HEAD[11]) log.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
  var last = log.getLastRow();
  var ids = last > 1 ? log.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var index = {};
  ids.forEach(function (id, i) { index[id] = i + 2; });
  var toDelete = [], appends = [];
  ops.forEach(function (op) {
    if (!op || !op.id) return;
    var id = String(op.id);
    if (op.op === 'upsert' && op.row && op.row.length === HEAD.length) {
      var row = op.row.slice(); row[0] = id;
      if (index[id] > 0) log.getRange(index[id], 1, 1, HEAD.length).setValues([row]);
      else if (index[id] === -1) appends = appends.map(function (r) { return r[0] === id ? row : r; });
      else { appends.push(row); index[id] = -1; }
    } else if (op.op === 'delete') {
      if (index[id] > 0) toDelete.push(index[id]);
      appends = appends.filter(function (r) { return r[0] !== id; });
      delete index[id];
    }
  });
  if (appends.length) log.getRange(log.getLastRow() + 1, 1, appends.length, HEAD.length).setValues(appends);
  toDelete.sort(function (a, b) { return b - a; }).forEach(function (r) { log.deleteRow(r); });
}

function rupees(n) { var s = String(Math.round(Math.abs(n))); var last3 = s.slice(-3), rest = s.slice(0, -3); return '₹' + (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + last3; }

// Called by the Siri shortcut: {say: "...", commit: false} returns a preview, commit: true saves it.
function fromShortcut(body) {
  var ctx = {};
  try { ctx = JSON.parse(PropertiesService.getScriptProperties().getProperty('ctx') || '{}'); } catch (_) {}
  try { var bl = JSON.parse(PropertiesService.getScriptProperties().getProperty('buckets') || 'null'); if (bl) XT.setBuckets(bl); } catch (_) {}
  var text = String(body.say || '').trim();
  if (!text) return { ok: false, summary: 'I didn’t hear anything.' };
  var d = XT.parseText(text, { today: new Date(), people: ctx.people || [], incomeSources: ctx.incomeSources || ['Taco', 'Qualtivate'], learn: XT.cleanLearn(ctx.learn || {}) });
  var loan = ['lent', 'borrowed', 'repaid_to_me', 'repaid_by_me'].indexOf(d.type) >= 0;
  if (d.amount == null) return { ok: false, summary: 'I didn’t catch an amount. Try again with the number.' };
  if (loan && !d.person) return { ok: false, summary: 'Who was that with? Try again with their name.' };
  var entries = XT.draftToEntries(d, ctx.usdRate || 85, function () { return 's_' + Utilities.getUuid().replace(/-/g, '').slice(0, 14); });
  var e0 = entries[0];
  var b = XT.bucketById(e0.bucket);
  var what = loan ? XT.TYPES[d.type].label + ' · ' + d.person
    : d.type === 'income' ? 'Income · ' + (d.sub || 'Other')
    : d.type === 'investment' ? 'Invested · ' + d.sub
    : (d.type === 'refund' ? 'Refund · ' : '') + (b ? b.label : 'Misc') + (d.sub ? ' · ' + d.sub : '');
  var summary = rupees(e0.amount) + ' · ' + what;
  if (d.currency === 'USD') summary += ' ($' + d.amount + ')';
  if (entries[1]) summary += ' · ' + entries[1].person + ' owes you ' + rupees(entries[1].amount);
  var today = XT.ymd(new Date());
  if (e0.date !== today) summary += ' · ' + e0.date;
  if (!body.commit) return { ok: true, summary: summary };
  applyOps(entries.map(function (x) { return { op: 'upsert', id: x.id, row: XT.toRow(x) }; }));
  return { ok: true, summary: 'Saved: ' + summary };
}
