(function () {
  'use strict';
  const { BUCKETS, INVEST_SUBS, TYPES, bucketById, parseText, learnFrom, ymd, fromYmd } = window.XT;
  const VERSION = '1.13.0';

  /* ================= storage ================= */
  const K = { e: 'xt_entries', s: 'xt_settings', l: 'xt_learn', q: 'xt_queue' };
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  let entries = load(K.e, []);
  let settings = Object.assign({ budgets: {}, incomeSources: ['Taco', 'Qualtivate'], sheetUrl: '', quickLaunch: false, usdRate: null, rateDate: null, lastSync: null, home: 'INR', homeCountry: 'in', homePack: 'in', rates: {}, trips: [], trip: null }, load(K.s, {}));
  if (!settings.rates) settings.rates = {};
  if (settings.usdRate && !settings.rates.USD && (settings.home || 'INR') === 'INR') settings.rates.USD = settings.usdRate;
  if (!settings.v11) { settings.quickLaunch = false; settings.v11 = true; }
  // installs from before editable buckets keep the original (personal) bucket set and skip first-run setup
  if (!settings.buckets && (localStorage.getItem(K.s) !== null || entries.length)) { settings.buckets = JSON.parse(JSON.stringify(window.XT.DEFAULT_BUCKETS)); settings.setupDone = true; }
  if (settings.buckets) window.XT.setBuckets(settings.buckets);
  window.XT.setRedirects(settings.redirects || {});
  let learn = load(K.l, {});
  { const cleaned = window.XT.cleanLearn(learn); if (Object.keys(cleaned).length !== Object.keys(learn).length) { learn = cleaned; settings.ctxAt = 0; try { localStorage.setItem(K.l, JSON.stringify(learn)); } catch (_) {} } }
  let queue = load(K.q, []);
  function persist() {
    try {
      localStorage.setItem(K.e, JSON.stringify(entries));
      localStorage.setItem(K.s, JSON.stringify(settings));
      localStorage.setItem(K.l, JSON.stringify(learn));
      localStorage.setItem(K.q, JSON.stringify(queue));
    } catch (e) { toast('Phone storage is full. Export a backup from Settings.'); }
  }

  /* ================= helpers ================= */
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const round2 = n => Math.round(n * 100) / 100;
  /* ---------- currencies ---------- */
  const CUR = {
    INR: ['₹', 'en-IN', 'Indian rupee'], SGD: ['S$', 'en-SG', 'Singapore dollar'], USD: ['$', 'en-US', 'US dollar'], EUR: ['€', 'en-IE', 'Euro'],
    GBP: ['£', 'en-GB', 'British pound'], AED: ['AED ', 'en-AE', 'UAE dirham'], THB: ['฿', 'th-TH', 'Thai baht'], MYR: ['RM', 'en-MY', 'Malaysian ringgit'],
    IDR: ['Rp', 'id-ID', 'Indonesian rupiah'], PHP: ['₱', 'en-PH', 'Philippine peso'], VND: ['₫', 'vi-VN', 'Vietnamese dong'], JPY: ['¥', 'ja-JP', 'Japanese yen'],
    AUD: ['A$', 'en-AU', 'Australian dollar'], CAD: ['C$', 'en-CA', 'Canadian dollar'], HKD: ['HK$', 'en-HK', 'Hong Kong dollar'], NZD: ['NZ$', 'en-NZ', 'NZ dollar'],
    LKR: ['Rs ', 'en-LK', 'Sri Lankan rupee'], NPR: ['Rs ', 'en-NP', 'Nepali rupee'], KRW: ['₩', 'ko-KR', 'Korean won'], CNY: ['¥', 'zh-CN', 'Chinese yuan'], CHF: ['CHF ', 'de-CH', 'Swiss franc']
  };
  // Countries for home and travel. pack = Sterling's local vocabulary pack, if it has one.
  const PACKS = { in: 'in', sg: 'sg' };
  const COUNTRY_DATA = 'af Afghanistan AFN|al Albania ALL|dz Algeria DZD|ad Andorra EUR|ao Angola AOA|ag Antigua and Barbuda XCD|ar Argentina ARS|am Armenia AMD|aw Aruba AWG|au Australia AUD|at Austria EUR|az Azerbaijan AZN|bs Bahamas BSD|bh Bahrain BHD|bd Bangladesh BDT|bb Barbados BBD|by Belarus BYN|be Belgium EUR|bz Belize BZD|bj Benin XOF|bt Bhutan BTN|bo Bolivia BOB|ba Bosnia and Herzegovina BAM|bw Botswana BWP|br Brazil BRL|bn Brunei BND|bg Bulgaria BGN|bf Burkina Faso XOF|bi Burundi BIF|kh Cambodia KHR|cm Cameroon XAF|ca Canada CAD|cv Cape Verde CVE|cf Central African Republic XAF|td Chad XAF|cl Chile CLP|cn China CNY|co Colombia COP|km Comoros KMF|cg Congo XAF|cd Congo (DRC) CDF|cr Costa Rica CRC|ci Côte d\'Ivoire XOF|hr Croatia EUR|cu Cuba CUP|cy Cyprus EUR|cz Czechia CZK|dk Denmark DKK|dj Djibouti DJF|dm Dominica XCD|do Dominican Republic DOP|ec Ecuador USD|eg Egypt EGP|sv El Salvador USD|gq Equatorial Guinea XAF|er Eritrea ERN|ee Estonia EUR|sz Eswatini SZL|et Ethiopia ETB|fj Fiji FJD|fi Finland EUR|fr France EUR|ga Gabon XAF|gm Gambia GMD|ge Georgia GEL|de Germany EUR|gh Ghana GHS|gr Greece EUR|gd Grenada XCD|gt Guatemala GTQ|gn Guinea GNF|gw Guinea-Bissau XOF|gy Guyana GYD|ht Haiti HTG|hn Honduras HNL|hk Hong Kong HKD|hu Hungary HUF|is Iceland ISK|in India INR|id Indonesia IDR|ir Iran IRR|iq Iraq IQD|ie Ireland EUR|il Israel ILS|it Italy EUR|jm Jamaica JMD|jp Japan JPY|jo Jordan JOD|kz Kazakhstan KZT|ke Kenya KES|ki Kiribati AUD|xk Kosovo EUR|kw Kuwait KWD|kg Kyrgyzstan KGS|la Laos LAK|lv Latvia EUR|lb Lebanon LBP|ls Lesotho LSL|lr Liberia LRD|ly Libya LYD|li Liechtenstein CHF|lt Lithuania EUR|lu Luxembourg EUR|mo Macau MOP|mg Madagascar MGA|mw Malawi MWK|my Malaysia MYR|mv Maldives MVR|ml Mali XOF|mt Malta EUR|mh Marshall Islands USD|mr Mauritania MRU|mu Mauritius MUR|mx Mexico MXN|fm Micronesia USD|md Moldova MDL|mc Monaco EUR|mn Mongolia MNT|me Montenegro EUR|ma Morocco MAD|mz Mozambique MZN|mm Myanmar MMK|na Namibia NAD|nr Nauru AUD|np Nepal NPR|nl Netherlands EUR|nz New Zealand NZD|ni Nicaragua NIO|ne Niger XOF|ng Nigeria NGN|kp North Korea KPW|mk North Macedonia MKD|no Norway NOK|om Oman OMR|pk Pakistan PKR|pw Palau USD|ps Palestine ILS|pa Panama PAB|pg Papua New Guinea PGK|py Paraguay PYG|pe Peru PEN|ph Philippines PHP|pl Poland PLN|pt Portugal EUR|pr Puerto Rico USD|qa Qatar QAR|ro Romania RON|ru Russia RUB|rw Rwanda RWF|kn Saint Kitts and Nevis XCD|lc Saint Lucia XCD|vc Saint Vincent and the Grenadines XCD|ws Samoa WST|sm San Marino EUR|st São Tomé and Príncipe STN|sa Saudi Arabia SAR|sn Senegal XOF|rs Serbia RSD|sc Seychelles SCR|sl Sierra Leone SLE|sg Singapore SGD|sk Slovakia EUR|si Slovenia EUR|sb Solomon Islands SBD|so Somalia SOS|za South Africa ZAR|kr South Korea KRW|ss South Sudan SSP|es Spain EUR|lk Sri Lanka LKR|sd Sudan SDG|sr Suriname SRD|se Sweden SEK|ch Switzerland CHF|sy Syria SYP|tw Taiwan TWD|tj Tajikistan TJS|tz Tanzania TZS|th Thailand THB|tl Timor-Leste USD|tg Togo XOF|to Tonga TOP|tt Trinidad and Tobago TTD|tn Tunisia TND|tr Turkey TRY|tm Turkmenistan TMT|tv Tuvalu AUD|ug Uganda UGX|ua Ukraine UAH|ae UAE AED|gb UK GBP|us USA USD|uy Uruguay UYU|uz Uzbekistan UZS|vu Vanuatu VUV|va Vatican City EUR|ve Venezuela VES|vn Vietnam VND|ye Yemen YER|zm Zambia ZMW|zw Zimbabwe ZWG';
  const COUNTRIES = COUNTRY_DATA.split('|').map(x => { const i = x.indexOf(' '), j = x.lastIndexOf(' '); const id = x.slice(0, i); return [id, x.slice(i + 1, j), x.slice(j + 1), PACKS[id]]; });
  const countryById = id => COUNTRIES.find(c => c[0] === id);
  const HOME = () => settings.home || 'INR';
  const curSym = c => {
    if (CUR[c]) return CUR[c][0];
    try { const p = new Intl.NumberFormat('en', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(x => x.type === 'currency'); if (p && p.value) return p.value.length > 1 && /[A-Z]{2}/.test(p.value) ? p.value + ' ' : p.value; } catch (_) {}
    return c + ' ';
  };
  const fmtCur = (c, n) => { const v = Math.abs(Number(n) || 0); const dec = v < 100 && v % 1 ? 2 : 0; return (n < 0 ? '−' : '') + curSym(c) + v.toLocaleString((CUR[c] || [0, 'en-IN'])[1], { maximumFractionDigits: dec, minimumFractionDigits: dec }); };
  const money = n => { const v = Math.round(Math.abs(n)); return (n < 0 ? '−' : '') + curSym(HOME()) + v.toLocaleString((CUR[HOME()] || [0, 'en-IN'])[1]); };
  // how much of your home currency one unit of `c` is worth
  function rateFor(c) {
    if (!c || c === HOME()) return 1;
    const r = settings.rates && settings.rates[c]; if (r && r > 0) return r;
    if (c === 'USD' && HOME() === 'INR' && settings.usdRate) return settings.usdRate;
    return null;
  }
  const DOLLARS = new Set(['USD', 'SGD', 'AUD', 'CAD', 'HKD', 'NZD']);
  function parseCtx() {
    const t = activeTrip(); const local = t ? t.currency : HOME();
    return { currency: local, dollar: DOLLARS.has(local) ? local : 'USD', familyTrip: !!(t && t.withFamily), homePack: settings.homePack || 'in', tripPack: t ? t.pack || null : null };
  }
  function activeRegions() { const out = [settings.homePack || 'in']; const t = activeTrip(); if (t && t.pack) out.push(t.pack); return [...new Set(out)]; }
  function activeTrip() { return settings.trip && settings.trip.id ? settings.trip : null; }
  function tripFor(date) { const t = activeTrip(); return t && date >= t.start && (!t.end || date <= t.end || date <= todayYmd()) ? t.id : null; }
  const kfmt = n => { const a = Math.abs(n); const s = a >= 1e5 ? (a / 1e5).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, '') + 'L' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(Math.round(a)); return (n < 0 ? '−' : '') + s; };
  const todayYmd = () => ymd(new Date());
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthLabel = m => { const [y, mo] = m.split('-').map(Number); return MONTHS[mo - 1] + ' ' + y; };
  const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return ymd(d).slice(0, 7); };
  const dayLabel = s => {
    const t = todayYmd(); if (s === t) return 'Today';
    const y = new Date(); y.setDate(y.getDate() - 1); if (s === ymd(y)) return 'Yesterday';
    const d = fromYmd(s); return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const sinceLabel = s => { const l = dayLabel(s); return l === 'Today' || l === 'Yesterday' ? l.toLowerCase() : l; };
  const daysBetween = (a, b) => Math.round((fromYmd(b) - fromYmd(a)) / 864e5);
  const alpha = (hex, a) => hex + Math.round(a * 255).toString(16).padStart(2, '0');
  const LOAN_TYPES = ['lent', 'borrowed', 'repaid_to_me', 'repaid_by_me'];

  const ICON = {
    gear: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>',
    mic: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    list: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    pie: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M21 12A9 9 0 1 1 12 3v9z"/></svg>',
    people: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 4a3.5 3.5 0 0 1 0 7M21.5 20a6.5 6.5 0 0 0-3.5-5.8"/></svg>',
    x: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    left: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    right: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
    chev: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>'
  };
  const BICON = {
    personal: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    famtravel: '<path d="M2 16l20-8-4 10-6-3-3 5v-6z"/>',
    household: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    family: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20a5.5 5.5 0 0 1 11 0M14 20a4 4 0 0 1 7.5-2"/>',
    mommed: '<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>',
    dadmed: '<path d="M12 8v8M8 12h8"/><rect x="3" y="3" width="18" height="18" rx="5"/>',
    gifts: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8c-2-4-6-4-6-1s6 1 6 1 6 2 6-1-4-3-6 1"/>',
    business: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 13h18"/>',
    misc: '<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>',
    income: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    investments: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    loans: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>'
  };
  const bicon = (id, color, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" aria-hidden="true">${BICON[id] || (String(id).startsWith('c_') || id === 'tag' ? BICON.tag : BICON.misc)}</svg>`;

  // colours/labels for any entry
  const SPECIAL = {
    income: { label: 'Income', color: '#8FD8B4' },
    investments: { label: 'Investments', color: '#B9C2CC' },
    loans: { label: 'Loans', color: '#F2C46D' }
  };
  const bucketInfo = id => bucketById(id) || SPECIAL[id] || { label: 'Misc', color: '#7D828A' };

  /* ================= maths ================= */
  function effect(e) {
    return {
      spend: e.type === 'expense' ? e.amount : e.type === 'refund' ? -e.amount : 0,
      income: e.type === 'income' ? e.amount : 0,
      invest: e.type === 'investment' ? e.amount : 0,
      owed: e.type === 'lent' ? e.amount : e.type === 'repaid_to_me' ? -e.amount : e.type === 'borrowed' ? -e.amount : e.type === 'repaid_by_me' ? e.amount : 0
    };
  }
  function totals(filter) {
    const t = { spend: 0, income: 0, invest: 0 };
    for (const e of entries) if (filter(e)) { const f = effect(e); t.spend += f.spend; t.income += f.income; t.invest += f.invest; }
    return t;
  }
  function spendByBucket(filter) {
    const map = {};
    for (const e of entries) {
      if (!filter(e)) continue;
      const s = effect(e).spend; if (!s) continue;
      const b = e.bucket || 'misc';
      map[b] = map[b] || { total: 0, subs: {} };
      map[b].total += s;
      const sub = e.sub || 'General';
      map[b].subs[sub] = (map[b].subs[sub] || 0) + s;
    }
    return map;
  }
  const personKey = p => String(p || '').trim().toLowerCase();
  function loanBook() {
    const book = {};
    const sorted = entries.filter(e => LOAN_TYPES.includes(e.type) && e.person).sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    for (const e of sorted) {
      const k = personKey(e.person);
      const p = book[k] = book[k] || { name: e.person, owed: 0, owe: 0, openSince: null, items: [], last: e.date };
      p.name = e.person; p.last = e.date; p.items.push(e);
      if (e.type === 'lent') { if (p.owed <= 0.5) p.openSince = e.date; p.owed += e.amount; }
      if (e.type === 'repaid_to_me') { p.owed -= e.amount; if (p.owed <= 0.5) p.openSince = null; }
      if (e.type === 'borrowed') p.owe += e.amount;
      if (e.type === 'repaid_by_me') p.owe -= e.amount;
    }
    // net each person into one direction
    for (const k in book) {
      const p = book[k]; const net = round2(p.owed - p.owe);
      p.net = net; // + they owe me, - I owe them
    }
    return book;
  }
  const people = () => { const s = {}; for (const e of entries) if (e.person) s[personKey(e.person)] = e.person; return Object.values(s); };

  /* ================= ui state ================= */
  const ui = { view: 'home', month: todayYmd().slice(0, 7), actMode: 'list', actDay: null, actFilter: 'all', statsPeriod: 'month', statsYear: new Date().getFullYear(), statsBucket: null };
  let layer = null; // {kind:'capture'|'review'|'picker'|'person'|'settings'}
  let draft = null; let editingId = null; let parsedCat = null; let deleteArmed = false;

  /* ================= rendering: shell ================= */
  function render() {
    const app = $('#app');
    if (ui.view === 'home') app.innerHTML = viewHome();
    else if (ui.view === 'activity') app.innerHTML = viewActivity();
    else if (ui.view === 'stats') app.innerHTML = viewStats();
    else if (ui.view === 'people') app.innerHTML = viewPeople();
    $('#tabs').innerHTML = [
      ['home', 'Home', ICON.home], ['activity', 'Activity', ICON.list], ['mic', '', ''], ['stats', 'Stats', ICON.pie], ['people', 'People', ICON.people]
    ].map(([id, l, ic]) => id === 'mic'
      ? `<button class="mic" data-act="capture" aria-label="Log by voice"><span>${ICON.mic}</span></button>`
      : `<button data-act="tab" data-v="${id}" class="${ui.view === id ? 'on' : ''}">${ic}${l}</button>`).join('');
  }

  function entryRow(e) {
    const b = bucketInfo(e.bucket);
    let sign = '', col = 'var(--text)';
    if (e.type === 'expense') sign = '−';
    if (e.type === 'income' || e.type === 'refund') { sign = '+'; col = 'var(--good)'; }
    if (e.type === 'repaid_to_me') { sign = '+'; col = 'var(--good)'; }
    if (e.type === 'lent' || e.type === 'borrowed') col = 'var(--warn)';
    if (e.type === 'repaid_by_me') sign = '−';
    const title = e.title || e.note || cleanTitle(e.raw) || (LOAN_TYPES.includes(e.type) ? e.person : e.sub) || b.label;
    let sub;
    if (LOAN_TYPES.includes(e.type)) sub = `${TYPES[e.type].label}${e.person ? ' · ' + e.person : ''} · not spending`;
    else if (e.type === 'refund') sub = `Refund · ${b.label}${e.sub ? ' · ' + e.sub : ''}`;
    else sub = `${b.label}${e.sub ? ' · ' + e.sub : ''}`;
    if (e.currency && e.currency !== HOME() && e.origAmount) sub += ` · ${fmtCur(e.currency, e.origAmount)}`;
    if (e.trip) { const tr = (settings.trips || []).find(x => x.id === e.trip) || (activeTrip() && activeTrip().id === e.trip ? activeTrip() : null); if (tr) sub += ` · ✈ ${tr.country}`; }
    if (e.splitTotal) sub += ` · your share of ${money(e.splitTotal)}`;
    return `<div class="swipe" data-sw="${esc(e.id)}"><div class="swacts"><button data-act="swbucket" data-id="${esc(e.id)}">${LOAN_TYPES.includes(e.type) || e.type === 'income' ? 'Edit' : 'Bucket'}</button><button data-act="swdel" data-id="${esc(e.id)}" class="del">Delete</button></div><button class="item" data-act="edit" data-id="${esc(e.id)}">
      <div class="badge" style="background:${alpha(b.color, .14)}">${bicon(e.bucket in BICON ? e.bucket : 'misc', b.color, 18)}</div>
      <div class="grow"><div class="t">${esc(title)}</div><div class="s">${esc(sub)}</div></div>
      <div class="num" style="color:${col};font-size:15px;white-space:nowrap">${sign}${money(e.amount)}</div></button></div>`;
  }
  function cleanTitle(raw) {
    if (!raw) return '';
    let s = raw.replace(/(₹|rs\.?|inr|\$)\s*[\d,.]+\s*(k|lakhs?|thousand)?/gi, '').replace(/\b\d[\d,.]*\s*(k|lakhs?|thousand|rupees|rs|dollars|bucks)?\b/gi, '').replace(/\s{2,}/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '');
    if (s.length > 48) s = s.slice(0, 46) + '…';
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }
  const sortDesc = arr => arr.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

  /* ================= home ================= */
  function viewHome() {
    const m = todayYmd().slice(0, 7);
    const t = totals(e => e.date.slice(0, 7) === m);
    const book = loanBook();
    const owedToMe = Object.values(book).reduce((s, p) => s + Math.max(0, p.net), 0);
    const budgets = settings.budgets || {};
    const totalBudget = Object.values(budgets).reduce((s, v) => s + (Number(v) || 0), 0);
    const now = new Date(); const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = daysInMonth - now.getDate();
    const pctAll = totalBudget ? Math.round(t.spend / totalBudget * 100) : 0;
    const byB = spendByBucket(e => e.date.slice(0, 7) === m);
    const hr = now.getHours();
    const greet = hr < 5 ? 'Up late' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';

    const budgetCards = BUCKETS.filter(b => Number(budgets[b.id]) > 0).map(b => {
      const spent = byB[b.id] ? byB[b.id].total : 0; const lim = Number(budgets[b.id]);
      const pct = spent / lim * 100;
      const state = pct >= 100 ? 'over' : pct >= 90 ? 'near' : 'ok';
      const border = state === 'over' ? '#4A2A2A' : state === 'near' ? '#4A3E26' : 'var(--line)';
      const msg = state === 'over' ? `<div class="small" style="color:var(--bad);margin-top:8px">Over by ${money(spent - lim)}</div>`
        : state === 'near' ? `<div class="small" style="color:var(--warn);margin-top:8px">${Math.round(pct)}% used · ${money(lim - spent)} left</div>` : '';
      return { pct, html: `<div class="card" style="border-color:${border};padding:14px 16px">
        <div class="between" style="font-size:14px"><span class="row" style="gap:8px"><span class="dot" style="background:${b.color}"></span>${esc(b.label)}</span>
        <span class="num" style="color:${state === 'over' ? 'var(--bad)' : state === 'near' ? 'var(--warn)' : '#C9CDD2'}">${money(spent)} / ${money(lim)}</span></div>
        <div class="bar" style="margin-top:10px;height:5px"><i style="width:${Math.min(100, pct)}%;background:${b.color}"></i></div>${msg}</div>` };
    }).sort((a, b) => b.pct - a.pct).map(x => x.html).join('');

    const recent = sortDesc(entries.slice()).slice(0, 5);
    const pending = settings.sheetUrl && queue.length ? `<div class="small" style="text-align:center;color:var(--warn)">${queue.length} change${queue.length > 1 ? 's haven’t' : ' hasn’t'} reached your sheet yet. Keep Sterling on your home screen until it syncs. <button class="link" data-act="sync">Sync now</button></div>` : '';

    return `<div class="col" style="gap:18px">
      <div class="between"><div><div class="cap">${esc(monthLabel(m))}</div><h1 style="margin-top:4px">${greet}${settings.name ? ', ' + esc(settings.name) : ''}</h1></div>
        <div class="row" style="gap:8px">${activeTrip() ? '' : `<button class="pill" data-act="trip" style="min-height:40px;padding:0 14px;font-size:13px;border-color:#2C3E52;color:#9CC3E8">✈ Travel</button>`}<button class="iconbtn" data-act="settings" aria-label="Settings">${ICON.gear}</button></div></div>
      ${tripBar()}
      <div class="card" style="padding:20px">
        <div class="small muted">Spent this month</div>
        <div class="num" style="font-size:40px;font-weight:500;letter-spacing:-1px;margin-top:4px;color:var(--bright)">${money(t.spend)}</div>
        ${totalBudget ? `<div class="bar" style="margin-top:14px"><i style="width:${Math.min(100, pctAll)}%;background:${pctAll >= 100 ? 'var(--bad)' : pctAll >= 90 ? 'var(--warn)' : '#D4D8DD'}"></i></div>
        <div class="between small muted" style="margin-top:8px"><span>${pctAll}% of ${money(totalBudget)} budget</span><span>${daysLeft} day${daysLeft === 1 ? '' : 's'} left</span></div>` : ''}
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:16px;border-top:1px solid var(--line2);padding-top:14px">
          <div><div class="small muted">Income</div><div class="num" style="font-size:16px;color:var(--good);margin-top:2px">${money(t.income)}</div></div>
          <div><div class="small muted">Invested</div><div class="num" style="font-size:16px;margin-top:2px">${money(t.invest)}</div></div>
          <button data-act="tab" data-v="people" style="background:none;border:0;padding:0;text-align:left"><div class="small muted">Owed to you</div><div class="num" style="font-size:16px;color:var(--warn);margin-top:2px">${money(owedToMe)}</div></button>
        </div>
      </div>
      <button data-act="capture" class="card row" style="gap:14px;width:100%;text-align:left;padding:14px 16px">
        <span style="width:48px;height:48px;border-radius:24px;background:var(--plat);color:#0B0C0E;display:flex;align-items:center;justify-content:center;flex-shrink:0">${ICON.mic}</span>
        <span style="flex:1"><span style="display:block;font-weight:600;font-size:15px;color:var(--bright)">Log something</span><span class="small muted">Say “Swiggy 450” or “Lent Rahul 2,000”</span></span>
      </button>
      <button class="link" data-act="manual" style="align-self:center;margin-top:-10px">Or add an entry manually</button>
      ${backupCard()}
      <div class="between"><h2>Budgets</h2><button class="link" data-act="settings">${budgetCards ? 'Edit' : 'Set up'}</button></div>
      ${budgetCards ? `<div class="col" style="gap:10px">${budgetCards}</div>` : `<div class="card empty" style="padding:18px">Set a monthly limit for any bucket and you'll get warnings at 90% and when you go over.</div>`}
      <div class="between"><h2>Recent</h2><button class="link" data-act="tab" data-v="activity">See all</button></div>
      ${recent.length ? `<div class="list">${recent.map(entryRow).join('')}</div>` : `<div class="card empty">Tap the mic and say something like<br>“Swiggy 450” or “Lent Rahul 2,000”.</div>`}
      ${pending}
    </div>`;
  }

  /* ================= activity ================= */
  const FILTERS = { all: () => true, spend: e => e.type === 'expense' || e.type === 'refund', income: e => e.type === 'income', loans: e => LOAN_TYPES.includes(e.type), invest: e => e.type === 'investment' };
  function searchHit(e, q) {
    const b = bucketInfo(e.bucket);
    return [e.title, e.note, e.raw, e.sub, e.person, b && b.label, TYPES[e.type] && TYPES[e.type].label, String(e.amount)].some(x => x && String(x).toLowerCase().includes(q));
  }
  function viewActivity() {
    const m = ui.month;
    const q = String(ui.actQ || '').trim().toLowerCase();
    // a search looks across every month; otherwise show the chosen month
    const inMonth = entries.filter(e => (q ? searchHit(e, q) : e.date.slice(0, 7) === m) && FILTERS[ui.actFilter](e));
    const list = sortDesc(inMonth.filter(e => !ui.actDay || e.date === ui.actDay));
    const groups = {};
    for (const e of list) (groups[e.date] = groups[e.date] || []).push(e);
    const isCurrent = m === todayYmd().slice(0, 7);

    let cal = '';
    if (ui.actMode === 'calendar') {
      const [y, mo] = m.split('-').map(Number);
      const first = new Date(y, mo - 1, 1); const lead = (first.getDay() + 6) % 7; const dim = new Date(y, mo, 0).getDate();
      const daySpend = {};
      for (const e of entries) if (e.date.slice(0, 7) === m) daySpend[e.date] = (daySpend[e.date] || 0) + effect(e).spend;
      const t = todayYmd();
      let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<div class="h">${d}</div>`).join('');
      for (let i = 0; i < lead; i++) cells += '<div></div>';
      for (let d = 1; d <= dim; d++) {
        const ds = `${m}-${String(d).padStart(2, '0')}`; const v = daySpend[ds];
        cells += `<button data-act="day" data-d="${ds}" class="${ds === t ? 'today' : ''} ${ds === ui.actDay ? 'sel' : ''} ${ds > t ? 'future' : ''}"><span class="d">${d}</span><span class="v num">${v ? kfmt(v) : '&nbsp;'}</span></button>`;
      }
      cal = `<div class="card" style="padding:12px"><div class="cal">${cells}</div></div>`;
    }

    const chips = [['all', 'All'], ['spend', 'Spend'], ['income', 'Income'], ['loans', 'Loans'], ['invest', 'Invest']].map(([k, l]) => `<button class="${ui.actFilter === k ? 'on' : ''}" data-act="filter" data-f="${k}">${l}</button>`).join('');
    const body = Object.keys(groups).map(d => {
      const sp = groups[d].reduce((s, e) => s + effect(e).spend, 0);
      return `<div class="between cap" style="margin-top:4px"><span>${esc(dayLabel(d))}</span><span class="num" style="letter-spacing:0">${sp ? '−' + money(sp) : ''}</span></div><div class="list">${groups[d].map(entryRow).join('')}</div>`;
    }).join('');

    return `<div class="col">
      <div class="between"><h1>Activity</h1><div class="seg" style="width:180px"><button class="${ui.actMode === 'list' ? 'on' : ''}" data-act="actmode" data-m="list">List</button><button class="${ui.actMode === 'calendar' ? 'on' : ''}" data-act="actmode" data-m="calendar">Calendar</button></div></div>
      <div class="between"><button class="iconbtn" data-act="month" data-n="-1" aria-label="Previous month">${ICON.left}</button><div style="font-weight:600">${esc(monthLabel(m))}</div><button class="iconbtn" data-act="month" data-n="1" aria-label="Next month" ${isCurrent ? 'disabled style="opacity:.3"' : ''}>${ICON.right}</button></div>
      <input class="setin" id="actSearch" type="search" placeholder="Search: Swiggy, Mom, Ladakh…" value="${esc(ui.actQ || '')}" autocomplete="off" autocorrect="off">
      ${q ? (() => { const tot = list.reduce((a, e) => a + effect(e).spend, 0); const inc = list.reduce((a, e) => a + effect(e).income, 0); return `<div class="card between small" style="padding:12px 14px"><span>${list.length} entr${list.length === 1 ? 'y' : 'ies'} · all time</span><span class="num">${tot ? 'Spent ' + money(tot) : ''}${tot && inc ? ' · ' : ''}${inc ? 'Earned ' + money(inc) : ''}</span></div>`; })() : cal}
      <div class="types">${chips}</div>
      ${ui.actDay ? `<div class="between small"><span class="muted">Showing ${esc(dayLabel(ui.actDay))}</span><button class="link" data-act="day" data-d="">Show whole month</button></div>` : ''}
      ${body || '<div class="card empty">Nothing here yet.</div>'}
    </div>`;
  }

  /* ================= stats ================= */
  /* ================= travel mode ================= */
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { return ''; } };
  function tripSpend(id) { let n = 0; for (const e of entries) if (e.trip === id) n += effect(e).spend; return n; }
  function tripDays(t) { const end = t.end && t.end < todayYmd() ? t.end : todayYmd(); return { day: daysBetween(t.start, end) + 1, of: t.end ? daysBetween(t.start, t.end) + 1 : null }; }
  function askBack() {
    const t = activeTrip(); if (!t) return null;
    if (t.askAfter && todayYmd() < t.askAfter) return null;
    if (t.end && todayYmd() > t.end) return `Your ${t.country} trip was set to end on ${t.end.slice(8)}/${t.end.slice(5, 7)}.`;
    if (t.sawAway && settings.homeTz && tz() === settings.homeTz && todayYmd() > t.start) return `Looks like you're back home.`;
    return null;
  }
  function tripBar() {
    const t = activeTrip(); if (!t) return '';
    const d = tripDays(t); const back = askBack();
    return `<div class="card row" style="gap:10px;padding:8px 8px 8px 16px;border-color:#2C3E52;background:#111A24">
        <button data-act="trip" class="row" style="all:unset;display:flex;align-items:center;gap:12px;flex:1;cursor:pointer;min-height:44px">
        <span style="font-size:20px">✈</span><div class="grow" style="flex:1"><div style="font-weight:600;color:#CFE3F7">${esc(t.country)} · day ${d.day}${d.of ? ' of ' + d.of : ''}</div>
        <div class="small muted">${money(tripSpend(t.id))} so far · logging in ${esc(t.currency)}${t.withFamily ? ' · family trip' : ''}</div></div></button>
        <button class="btn ghost" data-act="tripend" style="width:auto;min-height:40px;padding:0 14px;font-size:13px">End trip</button></div>
      ${back ? `<div class="card col" style="gap:10px;border-color:#2C3E52"><div class="small">${esc(back)} Turn off travel mode?</div><div class="row" style="gap:8px"><button class="btn" data-act="tripend" style="flex:1;min-height:42px;font-size:14px">I'm back</button><button class="btn ghost" data-act="tripsnooze" style="flex:1;min-height:42px;font-size:14px">Still travelling</button></div></div>` : ''}`;
  }
  function tripCards() {
    const list = [...(settings.trips || [])]; const t = activeTrip(); if (t) list.push(t);
    const rows = list.map(x => [x, tripSpend(x.id)]).filter(([, v]) => v > 0).reverse().slice(0, 8);
    if (!rows.length) return '';
    return `<div class="card"><div style="font-weight:600;font-size:13px;margin-bottom:10px">Trips</div><div class="col" style="gap:8px">${rows.map(([x, v]) => `<div class="between small"><span>✈ ${esc(x.name)}${x === t ? ' <span class="muted">· now</span>' : ''}</span><span class="num">${money(v)}</span></div>`).join('')}</div></div>`;
  }
  let tripForm = null; const rateTried = new Set();
  function openTrip() {
    layer = { kind: 'trip' };
    const t = activeTrip();
    if (t) {
      const d = tripDays(t);
      $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
        <div class="between"><button class="iconbtn" data-act="close" aria-label="Close">${ICON.x}</button><h1 style="font-size:17px">✈ ${esc(t.country)}</h1><span style="width:44px"></span></div>
        <div class="card"><div class="small muted">Spent on this trip</div><div class="num" style="font-size:32px;margin-top:4px;color:var(--bright)">${money(tripSpend(t.id))}</div>
          <div class="small muted" style="margin-top:6px">Day ${d.day}${d.of ? ' of ' + d.of : ''} · started ${esc(t.start)}${t.end ? ' · ends ' + esc(t.end) : ''}</div></div>
        <div class="list">
          <div class="field"><label>${esc(curSym(HOME()).trim())} per 1 ${esc(t.currency)}</label><input data-rate="${esc(t.currency)}" inputmode="decimal" value="${esc(rateFor(t.currency) || '')}" placeholder="rate"></div>
          <div class="field"><label>Last day</label><input id="tripEnd" type="date" value="${esc(t.end || '')}" min="${esc(t.start)}"></div>
          <div class="field"><label>Family trip</label><button class="btn ghost" data-act="tripfam" style="width:auto;min-height:36px;padding:0 14px;font-size:13px">${t.withFamily ? 'Yes' : 'No'}</button></div>
        </div>
        <div class="small muted">While you're travelling, amounts you say without a currency are in ${esc(t.currency)}${t.withFamily ? ', and food, rides and outings go to family travel' : ''}. Totals stay in ${esc(HOME())}.</div>
        <div style="flex:1"></div>
        <button class="btn" data-act="tripend">End trip</button>
      </div>`;
      return;
    }
    if (!tripForm) tripForm = { country: ((settings.trips || []).slice(-1)[0] || {}).countryId || (settings.homeCountry === 'sg' ? 'in' : 'sg'), len: '7', end: '', withFamily: false };
    const f = tripForm; const c = countryById(f.country);

    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Close">${ICON.x}</button><h1 style="font-size:17px">Travel mode</h1><span style="width:44px"></span></div>
      <div class="cap">Where are you going?</div>
      <input class="setin" id="tripSearch" placeholder="Search any country" autocomplete="off" autocorrect="off" value="${esc(f.q || '')}">
      <div class="list" id="tripList">${tripListHtml(f)}</div>
      <div class="cap">How long?</div>
      <div class="chips">${[['3', '3 days'], ['7', '1 week'], ['14', '2 weeks'], ['pick', 'Pick date'], ['', 'Not sure']].map(([v, l]) => `<button class="chip ${f.len === v ? 'on' : ''}" data-act="tripl" data-l="${v}">${l}</button>`).join('')}</div>
      ${f.len === 'pick' ? `<input class="setin" id="tripEndPick" type="date" min="${todayYmd()}" value="${esc(f.end)}">` : ''}
      <div class="cap">Who's going?</div>
      <div class="seg"><button class="${!f.withFamily ? 'on' : ''}" data-act="tripw" data-w="0">Just me / friends</button><button class="${f.withFamily ? 'on' : ''}" data-act="tripw" data-w="1">With family</button></div>
      <div class="card small muted" style="line-height:1.5">Amounts you say without a currency will be in <b style="color:var(--text)">${esc(c[2])}</b>, converted to ${esc(HOME())} at ${rateFor(c[2]) ? `${esc(curSym(HOME()).trim())}${rateFor(c[2])} per 1 ${esc(c[2])}` : 'today’s rate'}. ${c[3] ? `Sterling also switches on its ${esc(c[1])} vocabulary.` : ''} Trip spending (food, rides, stays, tickets) is tagged to this trip so you can see its total. Home things like bills, Swiggy or Nykaa orders and money for family stay in ${esc(HOME())} and aren't tagged. You can switch any entry with one tap.</div>
      <div style="flex:1"></div>
      <button class="btn" data-act="tripstart">Start travel mode</button>
    </div>`;
    if (!rateFor(c[2]) && !rateTried.has(c[2])) { rateTried.add(c[2]); fetchRates().then(() => { if (layer && layer.kind === 'trip' && !activeTrip() && rateFor(c[2])) openTrip(); }); }
  }
  function tripListHtml(f) {
    const q = String(f.q || '').trim().toLowerCase();
    let list;
    if (q) list = COUNTRIES.filter(k => k[0] !== settings.homeCountry && (k[1].toLowerCase().includes(q) || k[2].toLowerCase() === q)).sort((a, b) => (a[1].toLowerCase().startsWith(q) ? 0 : 1) - (b[1].toLowerCase().startsWith(q) ? 0 : 1)).slice(0, 8);
    else {
      // places you've been before first, then common picks
      const past = [...new Set((settings.trips || []).slice().reverse().map(t => t.countryId).filter(Boolean))];
      const ids = [f.country, ...past, 'sg', 'th', 'ae', 'my', 'id', 'vn', 'jp', 'gb', 'us', 'fr'].filter((x, i, a) => x && x !== settings.homeCountry && a.indexOf(x) === i).slice(0, 6);
      list = ids.map(countryById).filter(Boolean);
    }
    if (!list.length) return '<div class="field"><span class="small muted">No country matches that.</span></div>';
    return list.map(k => `<button class="field" data-act="tripc" data-c="${k[0]}" style="width:100%;text-align:left;background:${f.country === k[0] ? 'var(--surface2, #1E2125)' : 'transparent'};border:0;border-bottom:1px solid var(--line2);color:var(--text)"><span style="flex:1">${esc(k[1])}</span><span class="muted small">${esc(k[2])}</span>${f.country === k[0] ? '<span style="color:var(--good);margin-left:8px">✓</span>' : ''}</button>`).join('');
  }
  function startTrip() {
    const f = tripForm; const c = countryById(f.country); if (!c) return;
    const pick = $('#tripEndPick'); if (pick) f.end = pick.value;
    const start = todayYmd();
    let end = null;
    if (f.len === 'pick' && f.end) end = f.end;
    else if (f.len && f.len !== 'pick') { const d = new Date(); d.setDate(d.getDate() + Number(f.len) - 1); end = ymd(d); }
    const mon = new Date().toLocaleString('en-IN', { month: 'short', year: 'numeric' });
    if (!settings.homeTz) settings.homeTz = tz();
    settings.trip = { id: 't_' + uid(), country: c[1], countryId: c[0], currency: c[2], pack: c[3] || null, start, end, withFamily: !!f.withFamily, name: `${c[1]} · ${mon}`, sawAway: tz() !== settings.homeTz };
    tripForm = null; settings.ctxAt = 0; persist(); closeLayer(); render(); toast(`Travel mode on · ${c[1]}`);
    if (!rateFor(c[2])) fetchRates().then(render);
  }
  function endTrip() {
    const t = activeTrip(); if (!t) return;
    const end = t.end && t.end < todayYmd() ? t.end : todayYmd();
    settings.trips = (settings.trips || []).concat([{ id: t.id, name: t.name, country: t.country, currency: t.currency, start: t.start, end }]).slice(-50);
    settings.trip = null; settings.homeTz = tz(); settings.ctxAt = 0; persist();
    closeLayer(); render(); toast(`Welcome back · ${t.name}: ${money(tripSpend(t.id))}`);
  }
  // notice when the phone's time zone changes (you landed somewhere) and when it comes back
  function checkTz() {
    const t = activeTrip(); const now = tz();
    if (!t) { if (now) settings.homeTz = now; persist(); return; }
    if (settings.homeTz && now && now !== settings.homeTz && !t.sawAway) { t.sawAway = true; persist(); }
  }

  function viewStats() {
    const yearMode = ui.statsPeriod === 'year';
    const m = ui.month; const y = String(ui.statsYear);
    const inPeriod = yearMode ? (e => e.date.slice(0, 4) === y) : (e => e.date.slice(0, 7) === m);
    const t = totals(inPeriod);
    const byB = spendByBucket(inPeriod);
    const rows = Object.entries(byB).filter(([, v]) => v.total > 0).sort((a, b) => b[1].total - a[1].total);
    const sum = rows.reduce((s, [, v]) => s + v.total, 0);
    let acc = 0; const stops = [];
    rows.forEach(([id, v], i) => {
      const c = bucketInfo(id).color; const a = acc / sum * 100; acc += v.total; const b = acc / sum * 100;
      const gap = rows.length > 1 ? Math.min(0.6, (b - a) / 3) : 0;
      stops.push(`${c} ${a}% ${b - gap}%`); if (gap) stops.push(`#15171A ${b - gap}% ${b}%`);
    });
    const donutBg = rows.length ? `conic-gradient(${stops.join(',')})` : '#24272B';
    const legend = rows.map(([id, v]) => `<button data-act="sbucket" data-b="${esc(id)}" style="${ui.statsBucket === id ? 'color:var(--bright);font-weight:600' : ''}"><span class="dot" style="background:${bucketInfo(id).color}"></span><span class="grow">${esc(bucketInfo(id).label)}</span><span class="muted">${Math.round(v.total / sum * 100)}%</span></button>`).join('');

    let drill = '';
    if (ui.statsBucket && byB[ui.statsBucket]) {
      const bi = bucketInfo(ui.statsBucket); const subs = Object.entries(byB[ui.statsBucket].subs).sort((a, b) => b[1] - a[1]);
      const max = Math.max(...subs.map(s => s[1]), 1);
      drill = `<div class="card"><div class="between" style="margin-bottom:12px"><span class="row" style="gap:8px;font-weight:600">${bicon(ui.statsBucket, bi.color, 18)}${esc(bi.label)}</span><span class="num">${money(byB[ui.statsBucket].total)}</span></div>
        <div class="col" style="gap:10px">${subs.map(([s, v]) => `<div><div class="between small"><span>${esc(s)}</span><span class="num">${money(v)}</span></div><div class="bar" style="margin-top:6px;height:5px"><i style="width:${Math.max(2, v / max * 100)}%;background:${bi.color}"></i></div></div>`).join('')}</div></div>`;
    }

    // trend bars
    let periods = [];
    if (yearMode) for (let i = 1; i <= 12; i++) periods.push(`${y}-${String(i).padStart(2, '0')}`);
    else for (let i = 5; i >= 0; i--) periods.push(shiftMonth(m, -i));
    const trend = periods.map(p => ({ p, ...totals(e => e.date.slice(0, 7) === p) }));
    const max = Math.max(1, ...trend.map(x => Math.max(x.spend, x.income)));
    const bars = trend.map(x => `<div class="g"><i style="height:${Math.max(0, x.spend) / max * 100}%;background:${x.p === m && !yearMode ? '#E6E8EB' : '#8C9198'}"></i><i style="height:${x.income / max * 100}%;background:var(--good)"></i></div>`).join('');
    const labels = trend.map(x => `<span style="flex:1;text-align:center;${x.p === m ? 'color:var(--text)' : ''}">${MONTHS[Number(x.p.slice(5)) - 1].slice(0, yearMode ? 1 : 3)}</span>`).join('');

    const incomeBy = {};
    for (const e of entries) if (inPeriod(e) && e.type === 'income') incomeBy[e.sub || 'Other'] = (incomeBy[e.sub || 'Other'] || 0) + e.amount;
    const incomeRows = Object.entries(incomeBy).sort((a, b) => b[1] - a[1]);
    const net = t.income - t.spend;
    const label = yearMode ? y : monthLabel(m);
    const canNext = yearMode ? ui.statsYear < new Date().getFullYear() : m < todayYmd().slice(0, 7);

    return `<div class="col" style="gap:14px">
      <div class="between"><h1>Stats</h1><div class="seg" style="width:160px"><button class="${!yearMode ? 'on' : ''}" data-act="speriod" data-p="month">Month</button><button class="${yearMode ? 'on' : ''}" data-act="speriod" data-p="year">Year</button></div></div>
      <div class="between"><button class="iconbtn" data-act="${yearMode ? 'year' : 'month'}" data-n="-1" aria-label="Previous">${ICON.left}</button><div style="font-weight:600">${esc(label)}</div><button class="iconbtn" data-act="${yearMode ? 'year' : 'month'}" data-n="1" aria-label="Next" ${canNext ? '' : 'disabled style="opacity:.3"'}>${ICON.right}</button></div>
      <div class="card" style="display:flex;gap:16px;align-items:center">
        <div class="donut" style="background:${donutBg}" role="img" aria-label="Spending by bucket"><div><div class="small muted" style="font-size:10px">Spent</div><div class="num" style="font-size:17px;font-weight:500">${esc(curSym(HOME()).trim())}${kfmt(t.spend)}</div></div></div>
        <div class="legend">${legend || '<div class="small muted">No spending yet</div>'}</div>
      </div>
      ${rows.length ? '<div class="small muted" style="text-align:center;margin-top:-6px">Tap a bucket to see its sub-buckets</div>' : ''}
      ${drill}
      <div class="card">
        <div class="between small"><span style="font-weight:600;font-size:13px">Spent vs earned</span><span class="muted">${yearMode ? 'By month' : 'Last 6 months'}</span></div>
        <div class="bars" style="margin-top:14px">${bars}</div>
        <div style="display:flex;font-size:11px;color:var(--muted);margin-top:6px">${labels}</div>
        <div class="row small muted" style="gap:14px;margin-top:10px"><span class="row" style="gap:6px"><span class="dot" style="background:#8C9198;border-radius:2px"></span>Spent</span><span class="row" style="gap:6px"><span class="dot" style="background:var(--good);border-radius:2px"></span>Earned</span></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
        <div class="card" style="padding:14px"><div class="small muted">Earned − spent</div><div class="num" style="font-size:20px;margin-top:4px;color:${net >= 0 ? 'var(--good)' : 'var(--bad)'}">${money(net)}</div></div>
        <div class="card" style="padding:14px"><div class="small muted">Invested</div><div class="num" style="font-size:20px;margin-top:4px">${money(t.invest)}</div></div>
      </div>
      ${tripCards()}
      ${incomeRows.length ? `<div class="card"><div style="font-weight:600;font-size:13px;margin-bottom:10px">Income by source</div><div class="col" style="gap:8px">${incomeRows.map(([s, v]) => `<div class="between small"><span>${esc(s)}</span><span class="num">${money(v)} <span class="muted">· ${Math.round(v / t.income * 100)}%</span></span></div>`).join('')}</div></div>` : ''}
    </div>`;
  }

  /* ================= people ================= */
  function viewPeople() {
    const book = Object.values(loanBook());
    const t = todayYmd();
    const open = book.filter(p => Math.abs(p.net) > 0.5).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
    const settled = book.filter(p => Math.abs(p.net) <= 0.5);
    const owed = open.reduce((s, p) => s + Math.max(0, p.net), 0);
    const owe = open.reduce((s, p) => s + Math.max(0, -p.net), 0);
    const row = p => {
      const theyOwe = p.net > 0;
      const age = theyOwe && p.openSince ? daysBetween(p.openSince, t) : 0;
      const sub = theyOwe ? (age > 30 ? `<span style="color:var(--bad)">Open ${age} days</span>` : `Since ${esc(sinceLabel(p.openSince || p.last))}`) : 'You owe them';
      return `<button class="item" data-act="person" data-k="${esc(personKey(p.name))}">
        <div class="badge" style="border-radius:20px;background:#24272B;font-size:14px">${esc(p.name.charAt(0).toUpperCase())}</div>
        <div class="grow"><div class="t" style="font-size:15px">${esc(p.name)}</div><div class="s">${sub}</div></div>
        <div class="num" style="font-size:16px;color:${theyOwe ? 'var(--warn)' : 'var(--text)'}">${money(Math.abs(p.net))}</div></button>`;
    };
    return `<div class="col" style="gap:14px">
      <h1>People</h1>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
        <div class="card"><div class="small muted">Owed to you</div><div class="num" style="font-size:26px;color:var(--warn);margin-top:4px">${money(owed)}</div><div class="small muted" style="margin-top:2px">${open.filter(p => p.net > 0).length} people</div></div>
        <div class="card"><div class="small muted">You owe</div><div class="num" style="font-size:26px;margin-top:4px">${money(owe)}</div><div class="small muted" style="margin-top:2px">${owe ? open.filter(p => p.net < 0).length + ' people' : 'All clear'}</div></div>
      </div>
      <div class="cap">Open</div>
      ${open.length ? `<div class="list">${open.map(row).join('')}</div>` : '<div class="card empty">No open loans. Say “Lent Rahul 2,000” to add one.</div>'}
      ${settled.length ? `<div class="cap">Settled · net zero</div><div class="list">${settled.map(p => `<button class="item" data-act="person" data-k="${esc(personKey(p.name))}"><div class="badge" style="border-radius:20px;background:#1A2620;color:var(--good)">${ICON.check}</div><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">All paid back</div></div></button>`).join('')}</div>` : ''}
    </div>`;
  }

  function openPerson(k) {
    const p = loanBook()[k]; if (!p) return;
    layer = { kind: 'person', k };
    const theyOwe = p.net > 0;
    const items = sortDesc(p.items.slice());
    $('#layer').innerHTML = `<div class="overlay">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">${esc(p.name)}</h1><span style="width:44px"></span></div>
      <div style="text-align:center;padding:10px 0"><div class="small muted">${Math.abs(p.net) <= 0.5 ? 'Settled' : theyOwe ? 'Owes you' : 'You owe'}</div><div class="num" style="font-size:44px;color:${theyOwe ? 'var(--warn)' : 'var(--bright)'}">${money(Math.abs(p.net))}</div></div>
      ${Math.abs(p.net) > 0.5 ? `<button class="btn" data-act="repay" data-k="${esc(k)}">${theyOwe ? 'Record money you got back' : 'Record money you paid back'}</button>` : ''}
      <div class="cap">History</div><div class="list">${items.map(entryRow).join('')}</div>
    </div>`;
  }

  /* ================= capture (quick log) ================= */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let wantListen = false; let listening = false; let baseText = ''; let lastHeard = 0; let quickDraft = null; let autoTry = false; let silenceTimer = null;
  const SILENCE = 8000; // ms of quiet before we treat it as finished
  function openCapture(prefill, opts) {
    opts = opts || {};
    if (IS_IOS && micUsed) { // the mic was already used on this page: come back on a fresh one so the next tap works
      try { sessionStorage.setItem('xt_resume', JSON.stringify({ text: prefill || '', saved: opts.saved || '', at: Date.now() })); micLog('fresh-page'); flushOnLeave(); location.reload(); return; } catch (_) {}
    }
    layer = { kind: 'capture', saved: opts.saved || '' }; quickDraft = null;
    const KB = !useBuiltinMic();
    if (KB) { settings.kbHints = (settings.kbHints || 0) + 1; persist(); }
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Close">${ICON.x}</button><span class="cap" id="capState">${opts.saved ? 'Saved' : KB ? 'Speak or type' : 'Tap the mic to speak'}</span><span style="width:44px"></span></div>
      ${opts.saved ? `<div class="card row" id="savedCard" style="gap:12px;border-color:#23402F;background:#122019;padding:10px 10px 10px 16px"><span style="color:var(--good)">${ICON.check}</span><div class="grow small" style="flex:1">${esc(opts.saved)}</div>${opts.undo && undoFn ? '<button class="btn" data-act="undo" style="width:auto;min-height:36px;padding:0 14px;font-size:13px">Undo</button>' : ''}</div>` : ''}
      <textarea class="say" id="say" placeholder="“Swiggy 450”&#10;“Lent Rahul 2,000”&#10;“Taco paid 1,200 dollars”" autocapitalize="sentences">${esc(prefill || '')}</textarea>
      <div id="quickPreview"></div>
      <div style="flex:1"></div>
      <div class="small muted" id="capHint" style="text-align:center;line-height:1.5"></div>
      ${KB ? `<button class="micbig" id="micBtn" data-act="kbfocus" aria-label="Open the keyboard to dictate">${ICON.mic}</button>` : `<button class="micbig" id="micBtn" data-act="mic" aria-label="Start listening">${ICON.mic}</button>`}
      <button class="link" data-act="manual" style="align-self:center">Fill in a form instead</button>
      ${KB ? '' : '<button class="btn" id="doneBtn" data-act="done">Done</button>'}
    </div>`;
    setCapUI();
    if (prefill) showQuickPreview();
    if (KB) { const b = $('#say'); if (b && !prefill) b.focus(); } // same tap that opened this: iPhone allows the keyboard to come up
    else if (opts.auto && !prefill) { autoTry = true; startListening(); }
  }
  function useBuiltinMic() { return false; } // keyboard mic only: iPhone's web speech engine proved unreliable
  function setCapUI() {
    if (!useBuiltinMic()) {
      const s = $('#capState'); const h = $('#capHint');
      if (s) { if (quickDraft) s.textContent = 'Check and save'; else if (s.textContent !== 'Saved') s.textContent = 'Speak or type'; }
      if (h) h.innerHTML = quickDraft ? '' : (settings.kbHints || 0) <= 6 ? 'Tap <b>🎤 on your keyboard</b> (bottom right) and speak.<br>The preview fills in as you talk.' : '';
      return;
    }
    const m = $('#micBtn'); const s = $('#capState'); const h = $('#capHint'); const d = $('#doneBtn');
    if (m) { m.classList.toggle('listening', listening); m.setAttribute('aria-label', listening ? 'Stop listening' : 'Start listening'); }
    if (s) s.textContent = listening ? 'Listening…' : (quickDraft ? 'Check and save' : 'Tap the mic to speak');
    if (h) h.innerHTML = listening ? 'Take your time. It stops on its own after 8 seconds of quiet, or tap <b>Done</b>.' : quickDraft ? 'Tap the mic to add more, or edit the text.' : 'Tap the mic and speak, or type.';
    if (d) { d.style.display = listening || !quickDraft ? '' : 'none'; d.textContent = listening ? 'Done' : 'Preview'; }
  }
  // Mic. iPhone Safari's speech engine is fragile, so: a fresh listener per tap, started straight from the tap,
  // the old one fully aborted first, a watchdog that offers the keyboard mic if no sound arrives, and a log for diagnosis.
  let recog = null; let running = false; let finishing = false; let gotWords = false; let deafTimer = null; let heardAudio = false; let session = 0;
  const MICLOG_MAX = 60;
  function micLog(ev, extra) {
    try {
      const log = JSON.parse(localStorage.getItem('xt_miclog') || '[]');
      log.push(new Date().toTimeString().slice(0, 8) + ' #' + session + ' ' + ev + (extra ? ' ' + extra : ''));
      localStorage.setItem('xt_miclog', JSON.stringify(log.slice(-MICLOG_MAX)));
    } catch (_) {}
  }
  function killRecog() {
    const r = recog; recog = null; running = false;
    if (!r) return;
    r.onstart = r.onresult = r.onerror = r.onend = r.onaudiostart = r.onsoundstart = r.onspeechstart = null;
    try { r.abort(); } catch (_) {}
  }
  function newRecog() {
    killRecog();
    const r = new SR(); const me = session;
    r.lang = 'en-IN'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    r.onstart = () => { if (recog !== r) return; running = true; micLog('start'); };
    r.onaudiostart = () => { if (recog !== r) return; heardAudio = true; micLog('audio'); };
    r.onspeechstart = () => { if (recog !== r) return; heardAudio = true; micLog('speech'); };
    r.onresult = ev => {
      if (recog !== r || (!wantListen && !finishing)) return;
      let fin = '', interim = '';
      for (let i = 0; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fin += t; else interim += t; }
      const heard = (fin + ' ' + interim).replace(/\s+/g, ' ').trim();
      if (heard) { if (!gotWords) micLog('words'); lastHeard = Date.now(); autoTry = false; gotWords = true; heardAudio = true; clearTimeout(deafTimer); hideKeyboardOffer(); }
      const b = $('#say'); if (b) b.value = [baseText, heard].filter(Boolean).join(' ');
    };
    r.onerror = ev => {
      if (recog !== r) return;
      micLog('error', ev.error);
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed' || ev.error === 'audio-capture') {
        wantListen = false;
        if (autoTry) { autoTry = false; return; }
        const s = $('#capState'); if (s) s.textContent = 'Mic not available';
        offerKeyboard('Your iPhone blocked the mic for Sterling just now.');
      }
    };
    r.onend = () => {
      if (recog !== r) return;
      running = false; micLog('end');
      const b = $('#say'); if (b) baseText = b.value.trim();
      // iPhone stops after a pause: carry on with a fresh listener unless you tapped Done or it's been quiet for 8 seconds
      if (wantListen && layer && layer.kind === 'capture' && Date.now() - lastHeard < SILENCE) {
        setTimeout(() => { if (wantListen && me === session && !startRecog()) { wantListen = false; listening = false; clearSilence(); setCapUI(); } }, 120);
        return;
      }
      const wasFinishing = finishing;
      listening = false; wantListen = false; finishing = false; clearSilence(); clearTimeout(deafTimer);
      recog = null;
      if (!layer || layer.kind !== 'capture') return;
      if (b && b.value.trim() && (wasFinishing || gotWords)) showQuickPreview(); else setCapUI();
      scheduleFresh();
    };
    recog = r; return r;
  }
  // iPhone's web speech engine turns sound into words only once per page load (seen in the mic report: later tries get
  // sound but no words). So after each voice session, Sterling quietly reloads itself and comes back to the same screen.
  let micUsed = false; let freshTimer = null;
  const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function scheduleFresh() {
    if (!IS_IOS || !micUsed) return;
    clearTimeout(freshTimer);
    freshTimer = setTimeout(() => {
      if (listening || !layer || layer.kind !== 'capture') return;
      if (document.activeElement && document.activeElement.id === 'say') return; // typing: don't interrupt
      const b = $('#say');
      try { sessionStorage.setItem('xt_resume', JSON.stringify({ text: b ? b.value : '', saved: (layer.saved || ''), at: Date.now() })); } catch (_) { return; }
      micLog('fresh-page'); flushOnLeave && flushOnLeave(); location.reload();
    }, 350);
  }
  function startRecog() {
    clearTimeout(freshTimer);
    if (IS_IOS && micUsed) { micLog('used-already'); }
    try { newRecog().start(); micUsed = true; listening = true; setCapUI(); return true; } catch (e) { micLog('start-failed', e && e.name); return false; }
  }
  function offerKeyboard(why) {
    const h = $('#capHint'); if (!h) return;
    h.innerHTML = `${why ? esc(why) + ' ' : ''}<button class="btn ghost" data-act="kbmic" style="margin-top:10px">Use the keyboard mic instead</button>`;
  }
  function hideKeyboardOffer() { const h = $('#capHint'); if (h && h.querySelector('[data-act=kbmic]')) setCapUI(); }
  function showDeaf() {
    micLog('deaf', heardAudio ? 'audio-but-no-words' : 'no-audio');
    const s = $('#capState'); if (s) s.textContent = 'Not hearing anything';
    offerKeyboard("iPhone's mic for web apps isn't passing words through right now.");
  }
  function clearSilence() { if (silenceTimer) { clearInterval(silenceTimer); silenceTimer = null; } }
  // Must be called straight from a tap: iPhone only lets the mic start inside the tap itself.
  function startListening() {
    if (!SR) return;
    const box = $('#say'); if (!box) return;
    session++; micLog('tap');
    baseText = box.value.trim(); wantListen = true; finishing = false; gotWords = false; heardAudio = false; lastHeard = Date.now();
    quickDraft = null; const qp = $('#quickPreview'); if (qp) qp.innerHTML = '';
    if (!startRecog()) { wantListen = false; listening = false; setCapUI(); showDeaf(); return; }
    if (!silenceTimer) silenceTimer = setInterval(() => { if (listening && wantListen && Date.now() - lastHeard > SILENCE) finishListening(); }, 400);
    clearTimeout(deafTimer); deafTimer = setTimeout(() => { if (listening && !gotWords) showDeaf(); }, 4500);
  }
  function finishListening() {
    wantListen = false; finishing = true; clearSilence(); clearTimeout(deafTimer);
    if (running && recog) { try { recog.stop(); } catch (_) { killRecog(); listening = false; finishing = false; showQuickPreview(); } }
    else { killRecog(); listening = false; finishing = false; showQuickPreview(); }
    // safety: if iPhone never reports the end, don't hang on "Listening…"
    const me = session; setTimeout(() => { if (finishing && me === session) { killRecog(); listening = false; finishing = false; showQuickPreview(); } }, 1500);
  }
  function stopListening() {
    wantListen = false; finishing = false; clearSilence(); clearTimeout(deafTimer);
    killRecog(); listening = false;
  }
  function buildDraft(text) {
    window.XT.setRegions(activeRegions());
    const d = parseText(text, Object.assign({ today: new Date(), people: people(), incomeSources: settings.incomeSources, learn }, parseCtx()));
    parsedCat = { bucket: d.bucket, sub: d.sub, type: d.type };
    d.suggested = { bucket: d.bucket, sub: d.sub || null };
    applyTripRule(d, text);
    return Object.assign(d, { rate: rateFor(d.currency) || 1, warnBucket: !d.confident && (d.bucket === 'misc' || d.bucket === 'income'), warnPerson: LOAN_TYPES.includes(d.type) && !d.person, warnAmount: d.amount == null, fromQuick: true });
  }
  // While travelling: trip things are tagged to the trip and use the local currency;
  // home things (bills, home-country apps, family money) stay in your home currency, untagged.
  function applyTripRule(d, text) {
    const t = activeTrip(); d.tripTag = false;
    if (!t || (d.type !== 'expense' && d.type !== 'refund')) return;
    const named = window.XT.detectCurrency(String(text || '').toLowerCase(), parseCtx().dollar);
    if (named) { d.tripTag = named !== HOME(); return; }
    if (window.XT.isHomey(String(text || '').toLowerCase(), d.bucket, settings.homePack || 'in', t.pack || null)) { d.tripTag = false; d.currency = HOME(); d.rate = 1; return; }
    d.tripTag = true;
  }
  function tripChip(d) {
    const t = activeTrip(); if (!t || (d.type !== 'expense' && d.type !== 'refund')) return '';
    return `<button data-act="triptoggle" class="pill" style="margin-top:10px;min-height:34px;padding:0 12px;font-size:12px;${d.tripTag ? 'border-color:#2C3E52;color:#9CC3E8;background:#111A24' : 'color:var(--muted)'}">${d.tripTag ? '✈ Part of ' + esc(t.country) + ' trip · tap to remove' : 'Not part of the trip · tap to add'}</button>`;
  }
  function showQuickPreview() {
    const b = $('#say'); const text = b ? b.value.trim() : '';
    const qp = $('#quickPreview'); if (!qp) return;
    if (!text) { quickDraft = null; qp.innerHTML = ''; setCapUI(); return; }
    renderQuick(quickDraft = buildDraft(text));
    if (aiReady()) { quickDraft.aiPending = true; renderQuick(quickDraft); clearTimeout(aiTimer); const d = quickDraft; aiTimer = setTimeout(() => aiCheck(d), 900); }
  }
  /* ---------- Gemini: checks each entry through your own Google Sheet script ---------- */
  let aiTimer = null; let aiSeq = 0;
  function aiReady() { return !!(settings.aiOn && settings.sheetUrl && navigator.onLine !== false); }
  async function sheetCall(body, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = ctl ? setTimeout(() => ctl.abort(), ms || 10000) : null;
    try {
      const res = await fetch(settings.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
      return await res.json();
    } finally { if (to) clearTimeout(to); }
  }
  function aiContext() {
    const t = activeTrip();
    return { today: todayYmd(), home: HOME(), local: parseCtx().currency, trip: t ? { country: t.country, currency: t.currency, withFamily: !!t.withFamily } : null, incomeSources: settings.incomeSources,
      buckets: BUCKETS.map(b => ({ id: b.id, label: b.label, subs: b.subs, words: b.words || '', subWords: b.subWords || {} })), corrections: (settings.corrections || []).slice(-25) };
  }
  async function aiCheck(d) {
    const me = ++aiSeq; const text = d.raw;
    let j = null;
    try { j = await sheetCall({ ai: text, ctx: aiContext() }, 9000); } catch (_) { j = null; }
    if (me !== aiSeq) return;
    d.aiPending = false;
    if (j && j.ok && j.entry) aiMerge(d, j.entry);
    else if (j && j.error === 'nokey') { settings.aiOn = false; persist(); }
    if (layer && layer.kind === 'capture' && quickDraft === d) renderQuick(d);
    else if (layer && layer.kind === 'review' && draft === d && !editingId) openReview();
  }
  function aiMerge(d, a) {
    if (a.type && TYPES[a.type]) d.type = a.type;
    if (d.amount == null && typeof a.amount === 'number' && a.amount > 0) { d.amount = a.amount; d.warnAmount = false; }
    if (a.date && /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date <= todayYmd()) d.date = a.date;
    if (d.type === 'expense' || d.type === 'refund') {
      const b = bucketById(a.bucket);
      // on a family trip, keep the family-travel routing even if Gemini says Personal
      const keepFam = parseCtx().familyTrip && d.bucket === 'famtravel' && b && b.id === 'personal';
      if (b && !keepFam && !['income', 'loans', 'investments'].includes(b.id)) {
        const sameAsRules = b.id === d.bucket;
        d.bucket = b.id;
        d.sub = a.sub && b.subs.includes(a.sub) ? a.sub : (sameAsRules && b.subs.includes(d.sub) ? d.sub : (b.subs.length ? null : null));
        if (!sameAsRules) d.missing = null;
        d.choices = null; d.warnBucket = !a.confident && b.id === 'misc';
      }
      d.person = null;
    } else if (d.type === 'income') {
      d.bucket = 'income'; const src = settings.incomeSources.find(x => a.sub && x.toLowerCase() === String(a.sub).toLowerCase()); if (src) d.sub = src; d.choices = null; d.missing = null;
    } else if (d.type === 'investment') {
      d.bucket = 'investments'; if (a.sub && window.XT.INVEST_SUBS.includes(a.sub)) d.sub = a.sub; d.choices = null; d.missing = null;
    } else {
      d.bucket = 'loans'; d.sub = null; if (a.person) { d.person = String(a.person).trim().replace(/^./, c => c.toUpperCase()); d.warnPerson = false; } d.choices = null; d.missing = null;
    }
    if (!d.titleEdited && a.title) d.title = String(a.title).trim().slice(0, 48);
    if (a.note !== undefined) d.note = a.note ? String(a.note).trim().slice(0, 300) : '';
    if (d.type === 'expense' && a.splitPerson && typeof a.splitShare === 'number' && a.splitShare > 0 && (!d.amount || a.splitShare < d.amount)) d.split = { person: String(a.splitPerson).replace(/^./, c => c.toUpperCase()), share: a.splitShare };
    if (activeTrip() && typeof a.tripRelated === 'boolean' && !d.tripTouched && (d.type === 'expense' || d.type === 'refund') && !window.XT.detectCurrency(String(d.raw || '').toLowerCase(), parseCtx().dollar)) {
      d.tripTag = a.tripRelated;
      if (!a.tripRelated && d.currency !== HOME()) { d.currency = HOME(); d.rate = 1; }
      if (a.tripRelated && d.currency === HOME()) { d.currency = activeTrip().currency; d.rate = rateFor(d.currency) || d.rate; }
    }
    d.ai = true; d.suggested = { bucket: d.bucket, sub: d.sub || null };
  }
  function renderQuick(d) {
    const qp = $('#quickPreview'); if (!qp) return;
    const st = STATUS[d.type]; const bi = bucketInfo(d.bucket);
    const amt = d.amount == null ? '<span style="color:var(--warn)">No amount heard</span>' : (d.currency !== HOME() ? `${fmtCur(d.currency, d.amount)} <span class="muted small">≈ ${money(d.amount * (d.rate || 1))}</span>` : money(d.amount));
    let what;
    if (LOAN_TYPES.includes(d.type)) what = `${TYPES[d.type].label} · ${d.person ? esc(d.person) : '<span style="color:var(--warn)">who?</span>'}`;
    else if (d.type === 'income') what = `Income · ${esc(d.sub || 'Other')}`;
    else what = `${esc(bi.label)}${d.sub ? ' · ' + esc(d.sub) : ''}`;
    const splitLine = d.split ? `<div class="small" style="color:var(--warn);margin-top:6px">${esc(d.split.person)} owes you ${money(d.split.share || 0)} · you pay ${money((d.amount || 0) - (d.split.share || 0))}</div>` : '';
    const needsEdit = d.amount == null || (LOAN_TYPES.includes(d.type) && !d.person);
    qp.innerHTML = `<div class="card" style="padding:16px">
      <button data-act="quickedit" style="all:unset;display:block;width:100%;cursor:pointer" aria-label="Edit details">
        <div class="between"><div class="num" style="font-size:30px;font-weight:500;color:var(--bright)">${amt}</div><span class="pill" style="color:${st[1]};border-color:${st[2]}">${st[0]}</span></div>
        ${d.title ? `<div style="margin-top:8px;font-size:15px;color:var(--bright)">${esc(d.title)}</div>` : ''}
        <div class="row" style="gap:8px;margin-top:${d.title ? 4 : 10}px;font-size:14px"><span class="dot" style="background:${bi.color}"></span><span>${what}</span><span class="muted" style="margin-left:auto">${esc(dayLabel(d.date))}</span></div>
        ${splitLine}
        ${d.aiPending ? '<div class="small muted" style="margin-top:6px">✨ Checking with Gemini…</div>' : d.ai ? '<div class="small muted" style="margin-top:6px">✨ Sorted by Gemini</div>' : ''}
        ${d.warnBucket && !d.choices && !d.missing ? '<div class="small" style="color:var(--warn);margin-top:6px">Not sure about the bucket. Tap to pick one.</div>' : ''}
      </button>
      ${tripChip(d)}
      ${d.choices ? `<div class="small" style="color:var(--warn);margin-top:12px">Which one is it?</div><div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">${d.choices.map((c, i) => { const cb = bucketInfo(c.bucket); return `<button class="btn ghost" data-act="pickchoice" data-i="${i}" style="flex:1;min-height:40px;font-size:13px;padding:8px 10px"><span class="dot" style="background:${cb.color}"></span> ${esc(cb.label)}${c.sub ? ' · ' + esc(c.sub) : ''}</button>`; }).join('')}</div>` : ''}
      ${d.missing ? `<div class="small" style="color:var(--warn);margin-top:12px">This looks like <b>${esc(window.XT.DEFAULT_BUCKETS.find(b => b.id === d.missing).label)}</b>, but that isn't one of your buckets.</div><button class="btn ghost" data-act="addmissing" style="margin-top:8px;min-height:40px;font-size:13px">Add ${esc(window.XT.DEFAULT_BUCKETS.find(b => b.id === d.missing).label)}</button>` : ''}
      <div class="row" style="margin-top:14px;gap:8px">
        <button class="btn ghost" data-act="quickedit" style="flex:1">Edit</button>
        <button class="btn" data-act="quicksave" style="flex:2;min-height:46px;font-size:15px">${needsEdit ? 'Fix & save' : 'Save'}</button>
      </div></div>`;
    setCapUI();
  }
  function quickSave() {
    const d = quickDraft; if (!d) return;
    if (d.amount == null || (LOAN_TYPES.includes(d.type) && !d.person) || (d.split && (!d.split.share || d.split.share >= d.amount))) { draft = d; editingId = null; openReview(); return; }
    draft = d; editingId = null; saveDraft();
  }
  function toReview() {
    const b = $('#say'); const text = b ? b.value.trim() : '';
    stopListening();
    if (!text) { toast('Say or type something first'); return; }
    startReview(text);
  }
  function startReview(text) {
    draft = buildDraft(text);
    editingId = null; openReview();
  }

  /* ================= review ================= */
  const STATUS = {
    expense: ['Counts as spending', 'var(--text)', 'var(--line)'],
    refund: ['Reduces spending', 'var(--good)', '#23402F'],
    income: ['Income', 'var(--good)', '#23402F'],
    investment: ['Investment · not spending', '#C9CDD2', 'var(--line)'],
    lent: ['Loan · not spending', 'var(--warn)', '#4A3E26'],
    borrowed: ['Loan · not income', 'var(--warn)', '#4A3E26'],
    repaid_to_me: ['Repayment · net zero', 'var(--good)', '#23402F'],
    repaid_by_me: ['Repayment · net zero', 'var(--good)', '#23402F']
  };
  function openReview() {
    layer = { kind: 'review' }; deleteArmed = false;
    const d = draft;
    if (d.raw && !d.titleEdited) d.title = window.XT.describe(d.raw, d).title; const st = STATUS[d.type];
    const typeChips = Object.keys(TYPES).map(k => `<button class="${d.type === k ? 'on' : ''}" data-act="dtype" data-t="${k}">${TYPES[k].label}</button>`).join('');
    const pl = people();
    let fields = '';
    if (d.type === 'expense' || d.type === 'refund') {
      const b = bucketInfo(d.bucket);
      fields += `<div class="field ${d.warnBucket ? 'warn' : ''}"><label>Bucket</label><button class="val" data-act="picker"><span class="dot" style="background:${b.color}"></span>${esc(b.label)}${d.sub ? ' · ' + esc(d.sub) : ''}<span class="muted">${ICON.chev}</span></button></div>`;
    } else if (d.type === 'income') {
      fields += `<div class="field ${d.warnBucket ? 'warn' : ''}"><label>Source</label><button class="val" data-act="picker">${esc(d.sub || 'Choose')}<span class="muted">${ICON.chev}</span></button></div>`;
    } else if (d.type === 'investment') {
      fields += `<div class="field"><label>Kind</label><select id="f_sub">${INVEST_SUBS.map(s => `<option ${d.sub === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>`;
    } else {
      fields += `<div class="field ${d.warnPerson ? 'warn' : ''}"><label>Person</label><input id="f_person" list="plist" placeholder="Who?" value="${esc(d.person || '')}" autocapitalize="words"><datalist id="plist">${pl.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>`;
    }
    fields += `<div class="field"><label>Date</label><input id="f_date" type="date" value="${esc(d.date)}" max="${todayYmd()}"></div>`;
    fields += `<div class="field"><label>Title</label><input id="f_title" placeholder="${esc(d.sub || bucketInfo(d.bucket).label || 'Title')}" value="${esc(d.title || '')}"></div>`;
    fields += `<div class="field stack"><label>Note</label><textarea id="f_note" rows="2" placeholder="Optional details">${esc(d.note || '')}</textarea></div>`;
    let split = '';
    if (d.type === 'expense' && !editingId) {
      split = d.split
        ? `<div class="list"><div class="field"><label>Split with</label><input id="f_sp" list="plist2" value="${esc(d.split.person || '')}" placeholder="Name" autocapitalize="words"><datalist id="plist2">${pl.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>
           <div class="field"><label>Their share</label><input id="f_sa" inputmode="decimal" value="${d.split.share == null ? '' : esc(d.split.share)}"></div>
           <div class="field"><span class="small muted" id="splitInfo"></span><button class="link" data-act="nosplit">Remove split</button></div></div>`
        : `<button class="btn ghost" data-act="addsplit">Split with someone</button>`;
    }
    const usd = d.currency !== HOME();
    $('#layer').innerHTML = `<div class="overlay">
      <div class="between"><button class="iconbtn" data-act="${editingId || d.manual ? 'close' : 'recapture'}" aria-label="Back">${ICON.back}</button><h1 style="font-size:16px">${editingId ? 'Edit entry' : d.manual ? 'Add entry' : 'Review'}</h1><span style="width:44px"></span></div>
      ${d.raw && !editingId ? `<div class="small muted" style="text-align:center;font-style:italic">You said: “${esc(d.raw)}”</div>` : ''}
      <div style="text-align:center">
        <div class="big-amt ${d.warnAmount ? 'warnamt' : ''}"><button class="cur" data-act="cur" style="background:none;border:0;min-height:44px" aria-label="Switch currency">${esc(curSym(d.currency).trim())}</button><input id="f_amt" inputmode="decimal" placeholder="0" value="${d.amount == null ? '' : esc(d.amount)}"></div>
        ${usd ? `<div class="small muted" style="margin-top:4px">${esc(d.currency)} ≈ <span id="inrEq" class="num"></span> at ${esc(curSym(HOME()).trim())}<input id="f_rate" inputmode="decimal" value="${esc(d.rate || '')}" placeholder="rate" style="width:72px;background:var(--surface);border:1px solid var(--line);border-radius:8px;color:var(--text);text-align:center;padding:4px"> per 1 ${esc(d.currency)}</div>` : ''}
        <div class="pill" style="margin-top:10px;color:${st[1]};border-color:${st[2]}">${st[0]}</div>
      </div>
      <div class="types">${typeChips}</div>
      <div class="list">${fields}</div>
      ${split}
      ${tripChip(d) ? `<div>${tripChip(d)}</div>` : ''}
      ${d.warnBucket || d.warnPerson || d.warnAmount ? '<div class="small" style="color:var(--warn)">Highlighted fields need a check.</div>' : '<div class="small muted">Tap any row to fix it. Fixes teach the parser.</div>'}
      <div style="flex:1"></div>
      <button class="btn" data-act="save">${editingId ? 'Save changes' : 'Save entry'}</button>
      ${editingId ? '<button class="btn danger" data-act="delete" id="delBtn">Delete entry</button>' : d.manual ? '' : '<button class="btn ghost" data-act="again">Record again</button>'}
    </div>`;
    updateDerived();
  }
  function readFields() {
    const v = id => { const el = document.getElementById(id); return el ? el.value : null; };
    const amt = v('f_amt'); if (amt !== null) { const n = parseFloat(String(amt).replace(/[^\d.]/g, '')); draft.amount = isFinite(n) ? n : null; }
    const r = v('f_rate'); if (r !== null) { const n = parseFloat(r); if (isFinite(n) && n > 0) draft.rate = n; }
    const p = v('f_person'); if (p !== null) draft.person = p.trim() || null;
    const dt = v('f_date'); if (dt) draft.date = dt;
    const n = v('f_note'); if (n !== null) draft.note = n.trim();
    const ti = v('f_title'); if (ti !== null && ti.trim() !== (draft.title || '')) { draft.title = ti.trim(); draft.titleEdited = true; }
    const s = v('f_sub'); if (s !== null) draft.sub = s;
    if (draft.split) { const sp = v('f_sp'); const sa = v('f_sa'); if (sp !== null) draft.split.person = sp.trim(); if (sa !== null) { const k = parseFloat(String(sa).replace(/[^\d.]/g, '')); draft.split.share = isFinite(k) ? k : null; } }
  }
  function updateDerived() {
    if (!draft) return;
    readFields();
    const ai = $('#f_amt'); if (ai) ai.style.width = Math.max(2, (ai.value || '0').length + 0.5) + 'ch';
    const eq = $('#inrEq'); if (eq) eq.textContent = draft.amount && draft.rate ? money(draft.amount * draft.rate) : money(0);
    const si = $('#splitInfo');
    if (si && draft.split) {
      const tot = draft.amount || 0, sh = draft.split.share || 0;
      si.textContent = sh > 0 && sh < tot ? `You pay ${fmtCur(draft.currency, round2(tot - sh))}, ${draft.split.person || 'they'} owe${draft.split.person ? 's' : ''} the rest` : 'Share must be less than the total';
    }
  }
  function changeType(t) {
    readFields();
    const prev = draft.type; draft.type = t;
    if (LOAN_TYPES.includes(t)) { draft.bucket = 'loans'; draft.sub = null; draft.warnPerson = !draft.person; }
    else if (t === 'income') { draft.bucket = 'income'; if (!settings.incomeSources.includes(draft.sub)) draft.sub = settings.incomeSources[0] || 'Other'; }
    else if (t === 'investment') { draft.bucket = 'investments'; if (!INVEST_SUBS.includes(draft.sub)) draft.sub = INVEST_SUBS[0]; }
    else if (!bucketById(draft.bucket)) {
      // back to expense/refund: re-classify from words
      const re = parseText(draft.raw || '', { today: new Date(), people: people(), incomeSources: [], learn });
      const c = re.type === 'expense' || re.type === 'refund' ? [re.bucket, re.sub] : window.XT.classifyExpense((draft.raw || '').toLowerCase());
      draft.bucket = c[0]; draft.sub = c[1]; draft.warnBucket = draft.bucket === 'misc';
    }
    if (t !== 'expense') draft.split = null;
    if (prev !== t) openReview();
  }
  function saveDraft() {
    readFields();
    const d = draft;
    if (!d.amount || d.amount <= 0) { toast('Add an amount'); return; }
    if (LOAN_TYPES.includes(d.type) && !d.person) { toast('Add who it was with'); const p = $('#f_person'); p && p.focus(); return; }
    if ((d.type === 'expense' || d.type === 'refund') && !bucketById(d.bucket)) { toast('Pick a bucket'); return; }
    const foreign = d.currency && d.currency !== HOME();
    if (foreign && !(d.rate > 0)) { toast(`Add the ${d.currency} rate`); const fr = $('#f_rate'); fr && fr.focus(); return; }
    const rate = foreign ? d.rate : 1;
    if (foreign) { settings.rates = Object.assign({}, settings.rates); if (!settings.rates[d.currency]) settings.rates[d.currency] = d.rate; }
    const inr = round2(d.amount * rate);
    if (d.split) {
      if (!d.split.person) { toast('Add who you split with'); return; }
      if (!d.split.share || d.split.share <= 0 || d.split.share >= d.amount) { toast('Their share must be less than the total'); return; }
    }
    const old = editingId ? entries.find(e => e.id === editingId) : null;
    const e = {
      id: editingId || uid(), date: d.date || todayYmd(), type: d.type, amount: inr, currency: d.currency, origAmount: foreign ? d.amount : null, rate: foreign ? rate : null,
      trip: (d.type === 'expense' || d.type === 'refund') ? (d.tripTag ? (old && old.trip) || d.tripId || tripFor(d.date || todayYmd()) : (d.tripTag === undefined && old ? old.trip || null : null)) : null,
      bucket: d.bucket, sub: d.sub || null, person: LOAN_TYPES.includes(d.type) ? d.person : null, title: d.title || window.XT.describe('', d).title, note: d.note || '', createdAt: old ? old.createdAt : Date.now(), group: old ? old.group || null : null, splitTotal: null
    };
    if (old && old.splitTotal && old.type === 'expense' && e.type === 'expense' && Math.abs(old.amount - inr) < 0.01) e.splitTotal = old.splitTotal;
    const out = [e];
    if (d.split && d.type === 'expense') {
      const shareInr = round2(d.split.share * rate);
      const group = uid();
      e.amount = round2(inr - shareInr); e.splitTotal = inr; e.group = group;
      out.push({ id: uid(), date: e.date, type: 'lent', amount: shareInr, currency: d.currency, origAmount: foreign ? d.split.share : null, rate: foreign ? rate : null, bucket: 'loans', sub: null, person: d.split.person, title: `Split: ${e.title}`, note: '', createdAt: Date.now() + 1, group, splitTotal: null });
    }
    // learn from corrections
    if ((e.type === 'expense' || e.type === 'refund') && d.raw && d.suggested && (d.suggested.bucket !== e.bucket || (d.suggested.sub || null) !== (e.sub || null))) {
      settings.corrections = (settings.corrections || []).filter(x => x.t !== d.raw.slice(0, 80)).concat([{ t: d.raw.slice(0, 80), b: e.bucket, s: e.sub || null }]).slice(-40);
    }
    if ((e.type === 'expense' || e.type === 'refund') && parsedCat && d.raw && (parsedCat.bucket !== e.bucket || parsedCat.sub !== e.sub)) learnFrom(d.raw, e.bucket, e.sub, learn); settings.ctxAt = 0;
    const before = out.map(x => { const o = entries.find(y => y.id === x.id); return o ? JSON.parse(JSON.stringify(o)) : null; });
    for (const x of out) upsert(x);
    setUndo(() => { out.forEach((x, i) => { if (before[i]) upsert(before[i]); else removeEntry(x.id); }); });
    const wasQuick = d.fromQuick && !editingId;
    const summary = `${money(out[0].amount)} · ${LOAN_TYPES.includes(e.type) ? TYPES[e.type].label + ' · ' + e.person : e.type === 'income' ? 'Income · ' + (e.sub || '') : bucketInfo(e.bucket).label + (e.sub ? ' · ' + e.sub : '')}${out.length > 1 ? ` · ${out[1].person} owes you ${money(out[1].amount)}` : ''}`;
    persist(); closeLayer(); render(); sync(false);
    if (wasQuick) { draft = null; editingId = null; parsedCat = null; openCapture('', { saved: 'Saved ' + summary, undo: true }); return; }
    toast(editingId ? 'Updated' : out.length > 1 ? `Saved · ${out[1].person} owes you ${money(out[1].amount)}` : 'Saved', true);
    draft = null; editingId = null; parsedCat = null;
  }
  function upsert(e) {
    const i = entries.findIndex(x => x.id === e.id);
    if (i >= 0) entries[i] = e; else entries.push(e);
    enqueue({ op: 'upsert', id: e.id, entry: e });
  }
  let undoFn = null; let undoTimer = null;
  function setUndo(fn) { undoFn = fn; clearTimeout(undoTimer); undoTimer = setTimeout(() => { undoFn = null; }, 30000); }
  function runUndo() {
    const f = undoFn; undoFn = null; if (!f) return;
    f(); persist(); render(); sync(false);
    if (layer && layer.kind === 'capture') { const c = $('#savedCard'); if (c) c.remove(); const st = $('#capState'); if (st) st.textContent = 'Speak or type'; }
    toast('Undone');
  }
  function removeEntry(id) {
    entries = entries.filter(e => e.id !== id);
    enqueue({ op: 'delete', id });
  }
  function deleteWithUndo(id) {
    const old = entries.find(e => e.id === id); if (!old) return;
    const copy = JSON.parse(JSON.stringify(old));
    removeEntry(id); setUndo(() => upsert(copy));
    persist(); render(); sync(false);
    toast(old.group ? 'Deleted · the linked split loan is still there' : 'Deleted', true);
  }
  function editEntry(id) {
    const e = entries.find(x => x.id === id); if (!e) return;
    draft = { type: e.type, amount: e.currency && e.currency !== HOME() && e.origAmount ? e.origAmount : e.amount, currency: e.currency || HOME(), rate: e.rate || rateFor(e.currency) || 1, date: e.date, bucket: e.bucket, sub: e.sub, person: e.person, title: e.title || e.note || cleanTitle(e.raw), note: e.title ? e.note : '', raw: '', titleEdited: true, split: null, tripTag: e.trip ? true : (activeTrip() ? false : undefined), tripId: e.trip || null };
    parsedCat = { bucket: e.bucket, sub: e.sub, type: e.type };
    editingId = id; openReview();
  }

  /* ================= picker ================= */
  let pickOpen = null;
  function openPicker() {
    readFields();
    const d = draft;
    let body;
    if (d.type === 'income') {
      body = `<div class="bgrid">${settings.incomeSources.concat(['Other']).map(s => `<button class="btile" data-act="pickincome" data-s="${esc(s)}" style="${d.sub === s ? 'border:1.5px solid #8FD8B4;background:' + alpha('#8FD8B4', .12) : ''};color:#BFEBD3">${bicon('income', '#8FD8B4')}${esc(s)}</button>`).join('')}</div>
        <div class="row"><input class="setin" id="newSrc" placeholder="Add a new source" autocapitalize="words"><button class="btn" style="width:auto;padding:0 18px;min-height:44px" data-act="addsrc">Add</button></div>`;
    } else {
      const open = pickOpen || d.bucket;
      const tiles = [];
      BUCKETS.forEach((b, i) => {
        const sel = d.bucket === b.id; const isOpen = open === b.id && b.subs.length;
        tiles.push(`<button class="btile" data-act="pickb" data-b="${b.id}" style="border:${sel || isOpen ? '1.5px solid ' + b.color : '1px ' + (b.id === 'misc' ? 'dashed #3A3D42' : 'solid ' + alpha(b.color, .3))};background:${alpha(b.color, sel || isOpen ? .16 : .07)};color:${b.color}">${bicon(b.id, b.color)}<span style="color:var(--text)">${esc(b.label)}</span></button>`);
        // after each row of 3, insert open bucket's subs if it lives in that row
        if ((i + 1) % 3 === 0 || i === BUCKETS.length - 1) {
          const rowStart = i - (i % 3);
          const ob = BUCKETS.slice(rowStart, i + 1).find(x => x.id === open && x.subs.length);
          if (ob) tiles.push(`<div class="subs" style="grid-column:1/-1;margin:4px 0"><div class="rail" style="background:${ob.color}"></div><div style="flex:1;display:flex;flex-direction:column;gap:8px"><div class="small" style="color:${ob.color}">${esc(ob.label)} ›</div><div class="chips">${ob.subs.map(s => { const on = d.bucket === ob.id && d.sub === s; return `<button class="chip" data-act="picks" data-b="${ob.id}" data-s="${esc(s)}" style="${on ? `background:${ob.color};color:#111;border:0;font-weight:600` : `border:1px solid ${alpha(ob.color, .35)};color:var(--text)`}">${esc(s)}</button>`; }).join('')}</div></div></div>`);
        }
      });
      body = `<div class="cap">Buckets</div><div class="bgrid">${tiles.join('')}</div>`;
    }
    const sheet = document.createElement('div');
    sheet.className = 'sheet-back'; sheet.id = 'pickerSheet';
    sheet.innerHTML = `<div class="sheet"><div class="grab"></div><div class="between"><h1 style="font-size:17px">${d.type === 'income' ? 'Choose source' : 'Choose bucket'}</h1><button class="iconbtn" style="border:0;background:none" data-act="closepicker" aria-label="Close">${ICON.x}</button></div>${body}</div>`;
    const oldS = $('#pickerSheet'); if (oldS) oldS.remove();
    document.body.appendChild(sheet);
  }
  function closePicker() { const s = $('#pickerSheet'); if (s) s.remove(); pickOpen = null; }

  /* ================= settings ================= */
  function openSettings() {
    layer = { kind: 'settings' };
    const b = settings.budgets || {};
    const learnCount = Object.keys(learn).length;
    $('#layer').innerHTML = `<div class="overlay" style="gap:16px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Settings</h1><span style="width:44px"></span></div>
      <div class="cap">Opening the app</div>
      <div class="list"><div class="field"><label style="color:var(--text)">Open straight to the mic</label><button data-act="qlaunch" role="switch" aria-checked="${settings.quickLaunch ? 'true' : 'false'}" style="width:52px;height:32px;border-radius:16px;border:0;background:${settings.quickLaunch ? 'var(--plat)' : '#3A3D42'};position:relative;flex-shrink:0"><span style="position:absolute;top:3px;${settings.quickLaunch ? 'right:3px' : 'left:3px'};width:26px;height:26px;border-radius:13px;background:${settings.quickLaunch ? '#0B0C0E' : '#9AA0A6'}"></span></button></div></div>
      <div class="small muted" style="margin-top:-8px">When on, Sterling opens on the mic screen instead of Home. Close it with ✕ to see the full app.</div>

      <div class="cap">You</div>
      <div class="list"><div class="field"><label>Name</label><input id="s_name" value="${esc(settings.name || '')}" placeholder="Your first name" autocapitalize="words"></div></div>

      <div class="cap">Buckets</div>
      <div class="list">${BUCKETS.map(x => `<button class="item" data-act="editbucket" data-b="${esc(x.id)}"><div class="badge" style="background:${alpha(x.color, .14)}">${bicon(x.id, x.color, 18)}</div><div class="grow"><div class="t">${esc(x.label)}</div><div class="s">${x.subs.length ? esc(x.subs.join(' · ')) : 'No sub-buckets'}</div></div><span class="muted">${ICON.chev}</span></button>`).join('')}</div>
      <div class="row"><button class="btn ghost" data-act="editbucket" data-b="new" style="flex:1">+ Add a bucket</button><button class="btn ghost" data-act="addbackdefaults" style="flex:1">Add back defaults</button></div>

      <div class="cap">Monthly budgets</div>
      <div class="list">${BUCKETS.map(x => `<div class="field"><label class="row" style="gap:8px;color:var(--text)"><span class="dot" style="background:${x.color}"></span>${esc(x.label)}</label><input data-budget="${x.id}" inputmode="numeric" placeholder="No limit" value="${b[x.id] ? esc(b[x.id]) : ''}"></div>`).join('')}</div>
      <div class="small muted" style="margin-top:-8px">Leave blank for no limit. You'll see a warning at 90% and when you go over.</div>

      <div class="cap">Income sources</div>
      <div class="chips">${settings.incomeSources.map(s => `<span class="chip row" style="border:1px solid #23402F;color:#BFEBD3;gap:6px;padding-right:4px">${esc(s)}<button data-act="rmsrc" data-s="${esc(s)}" aria-label="Remove ${esc(s)}" style="background:none;border:0;color:var(--muted);min-width:32px;min-height:32px">${ICON.x}</button></span>`).join('')}</div>
      <div class="row"><input class="setin" id="newSrc2" placeholder="Add a source, e.g. a new client" autocapitalize="words"><button class="btn" style="width:auto;padding:0 18px;min-height:44px" data-act="addsrc2">Add</button></div>

      <div class="cap">Google Sheet</div>
      <div class="card col" style="gap:10px">
        <input class="setin" id="sheetUrl" placeholder="Paste your web app link (script.google.com/…)" value="${esc(settings.sheetUrl)}" autocapitalize="off" autocorrect="off">
        <div class="row"><button class="btn" style="min-height:44px;font-size:14px" data-act="saveurl">Save & test</button><button class="btn ghost" data-act="resync">Send everything again</button></div>
        <div class="small muted">${settings.sheetUrl ? (queue.length ? `⚠ ${queue.length} change${queue.length > 1 ? 's haven’t' : ' hasn’t'} reached your sheet yet` : 'All synced') + (settings.lastSync ? ` · last sync ${new Date(settings.lastSync).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : '') : 'Not connected.'}</div>
        ${settings.sheetUrl ? '' : '<button class="link" data-act="sheetguide" style="text-align:left">Don’t have a sheet yet? Make my Sheet →</button>'}
      </div>

      <div class="cap">Smarter sorting with Gemini</div>
      <div class="card col" style="gap:10px">
        ${!settings.sheetUrl ? '<div class="small muted">Connect your Google Sheet first. Gemini works through it, so your key stays in your own Google account.</div>'
          : settings.aiOn ? `<div class="small" style="color:var(--good)">✓ Connected. Gemini checks each entry and Sterling's own rules learn from it.</div><button class="btn ghost" data-act="gemoff">Disconnect Gemini</button>`
          : `<div class="small muted">Optional. Paste a Gemini API key from aistudio.google.com. It's sent once to your own Google Sheet script and isn't kept on this phone. With Google AI Pro, your monthly credits cover it.</div>
             <input class="setin" id="gemKey" type="password" placeholder="Paste your Gemini API key" autocapitalize="off" autocorrect="off" autocomplete="off">
             <button class="btn" style="min-height:44px;font-size:14px" data-act="gemon">Connect Gemini</button>`}
      </div>

      <div class="cap">Dollar rate</div>
      <div class="list">
        <div class="field"><label>Home</label><select id="homeCountry">${COUNTRIES.map(c => `<option value="${c[0]}" ${settings.homeCountry === c[0] ? 'selected' : ''}>${esc(c[1])} · ${c[2]}</option>`).join('')}</select></div>
        ${[...new Set(['USD', activeTrip() && activeTrip().currency].filter(c => c && c !== HOME()))].map(c => `<div class="field"><label>${esc(curSym(HOME()).trim())} per 1 ${c}</label><input data-rate="${c}" inputmode="decimal" value="${esc(rateFor(c) || '')}" placeholder="rate"></div>`).join('')}
      </div>
      <div class="small muted" style="margin-top:-8px">${settings.rateDate ? 'Updated automatically on ' + esc(settings.rateDate) + '. ' : ''}Totals are kept in ${esc(HOME())}. Other currencies are converted at these rates, which update daily.</div>

      <div class="cap">Backup</div>
      <div class="small muted" style="margin-top:-8px">${settings.lastBackup ? 'Last backup file: ' + esc(new Date(settings.lastBackup).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })) : 'No backup file saved yet.'}${settings.sheetUrl ? ' Your Google Sheet also keeps a live copy.' : ''}</div>
      <div class="row"><button class="btn ghost" data-act="backup">Save backup file</button><button class="btn ghost" data-act="csv">Export CSV</button></div>
      <label class="btn ghost" style="display:flex;align-items:center;justify-content:center">Restore from backup<input type="file" id="restore" accept=".json,application/json" style="display:none"></label>

      <div class="cap">Parser</div>
      <div class="between small"><span class="muted">Learned ${learnCount} word${learnCount === 1 ? '' : 's'} from your fixes</span>${learnCount ? '<button class="link" data-act="resetlearn">Reset</button>' : ''}</div>
      <div class="small muted" style="text-align:center;padding:10px 0">Sterling ${VERSION} · ${entries.length} entries stored on this phone</div>
    </div>`;
  }

  /* ================= buckets: edit ================= */
  const PALETTE = ['#E8B4A0', '#8FB3D9', '#D9C79A', '#E6E8EB', '#8FD8B4', '#7CC9C9', '#C3A6E0', '#A7B0BA', '#F2A7B5', '#B5C99A', '#F2C46D', '#7D828A'];
  let bEdit = null;
  function saveBuckets() { settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); settings.ctxAt = 0; persist(); }
  function openBucketEditor(id, armed) {
    if (id === 'keep' && bEdit) { /* re-render the bucket being edited */ }
    else if (id === 'new') {
      bEdit = { id: 'c_' + uid(), label: '', color: PALETTE[(BUCKETS.length + 3) % PALETTE.length], subs: [], words: '', isNew: true };
    } else if (!bEdit || bEdit.id !== id) {
      const b = bucketById(id); if (!b) return;
      bEdit = { id: b.id, label: b.label, color: b.color, subs: b.subs.map(s => ({ old: s, name: s, words: (b.subWords || {})[s] || '' })), words: b.words || '', isNew: false };
    }
    layer = { kind: 'bucket' }; deleteArmed = !!armed;
    const e = bEdit; const used = entries.filter(x => x.bucket === e.id).length;
    $('#layer').innerHTML = `<div class="overlay" style="gap:16px">
      <div class="between"><button class="iconbtn" data-act="settings" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">${e.isNew ? 'New bucket' : 'Edit bucket'}</h1><span style="width:44px"></span></div>
      <div class="row" style="justify-content:center;padding:6px 0"><div class="btile" style="width:120px;border:1.5px solid ${e.color};background:${alpha(e.color, .14)};color:${e.color}">${bicon(e.isNew || e.id.startsWith('c_') ? 'tag' : e.id, e.color)}<span style="color:var(--text)" id="bPrevName">${esc(e.label || 'Name')}</span></div></div>
      <div class="cap">Name</div>
      <input class="setin" id="b_name" value="${esc(e.label)}" placeholder="e.g. Pets, Wedding, Car" ${e.id === 'misc' ? 'disabled' : ''} autocapitalize="words">
      <div class="cap">Colour</div>
      <div class="chips">${PALETTE.map(c => `<button data-act="bcolor" data-c="${c}" aria-label="Colour ${c}" style="width:40px;height:40px;border-radius:20px;background:${c};border:${c === e.color ? '3px solid #FFFFFF' : '0'}"></button>`).join('')}</div>
      <div class="cap">What goes in here?</div>
      <textarea class="setin" id="b_words" rows="2" placeholder="Words, shops or things, separated by commas. e.g. vet, dog food, Supertails" style="resize:none;line-height:1.4">${esc(e.words || '')}</textarea>
      <div class="row" style="gap:8px;align-items:center"><div class="small muted" style="flex:1">${DEFAULT_IDS.has(e.id) ? 'Sterling already knows the usual words for this bucket. Add your own shops or habits here.' : 'When you say any of these, the entry goes here.'}</div>${settings.aiOn ? '<button class="btn ghost" data-act="bsuggest" style="width:auto;min-height:40px;padding:0 14px;font-size:13px">✨ Suggest</button>' : ''}</div>
      <div class="cap">Sub-buckets</div>
      <div class="list">${e.subs.length ? e.subs.map((s, i) => `<div class="field" style="flex-direction:column;align-items:stretch;gap:2px"><div class="row" style="gap:6px"><input data-subi="${i}" value="${esc(s.name)}" style="text-align:left;flex:1" autocapitalize="words"><button data-act="rmsub" data-i="${i}" aria-label="Remove ${esc(s.name)}" class="iconbtn" style="border:0;background:none;width:40px">${ICON.x}</button></div><input data-subw="${i}" value="${esc(s.words || '')}" placeholder="Words for this sub-bucket (optional)" style="text-align:left;font-size:13px;color:var(--muted);min-height:32px"></div>`).join('') : '<div class="field"><span class="small muted">No sub-buckets. Entries go straight into this bucket.</span></div>'}</div>
      <div class="row"><input class="setin" id="newSub" placeholder="Add a sub-bucket" autocapitalize="words"><button class="btn" style="width:auto;padding:0 18px;min-height:44px" data-act="addsub">Add</button></div>
      <div class="small muted">Renaming updates your past entries too. Removing a sub-bucket keeps old entries as they are.</div>
      <div style="flex:1"></div>
      <button class="btn" data-act="bsave">${e.isNew ? 'Create bucket' : 'Save changes'}</button>
      ${!e.isNew && e.id !== 'misc' ? (deleteArmed ? `<div class="card col" style="gap:8px"><div class="small">Delete <b>${esc(e.label)}</b>? ${used ? `Move its ${used} entr${used === 1 ? 'y' : 'ies'}, and anything Sterling would have put here, to:` : 'Anything Sterling would have put here goes to:'}</div>${BUCKETS.filter(b => b.id !== e.id).map(b => `<button class="btn ghost" data-act="bdelto" data-to="${b.id}" style="min-height:40px;font-size:14px;justify-content:flex-start;gap:8px"><span class="dot" style="background:${b.color}"></span>${esc(b.label)}</button>`).join('')}<button class="link" data-act="bdelcancel">Cancel</button></div>` : `<button class="btn danger" data-act="bdelete">Delete bucket…</button>`) : ''}
    </div>`;
  }
  function readBucketForm() {
    if (!bEdit) return;
    const n = $('#b_name'); if (n && !n.disabled) bEdit.label = n.value.trim();
    document.querySelectorAll('[data-subi]').forEach(inp => { const s = bEdit.subs[Number(inp.dataset.subi)]; if (s) s.name = inp.value.trim(); });
    document.querySelectorAll('[data-subw]').forEach(inp => { const s = bEdit.subs[Number(inp.dataset.subw)]; if (s) s.words = cleanWords(inp.value); });
    const w = $('#b_words'); if (w) bEdit.words = cleanWords(w.value);
  }
  function saveBucketEdit() {
    readBucketForm();
    const e = bEdit;
    if (!e.label) { toast('Give the bucket a name'); return; }
    if (BUCKETS.some(b => b.id !== e.id && b.label.toLowerCase() === e.label.toLowerCase())) { toast('You already have a bucket with that name'); return; }
    const names = e.subs.map(s => s.name).filter(Boolean);
    if (new Set(names.map(n => n.toLowerCase())).size !== names.length) { toast('Two sub-buckets have the same name'); return; }
    const old = bucketById(e.id);
    const labelChanged = old && old.label !== e.label;
    let touched = 0;
    for (const s of e.subs) if (s.old && s.name && s.name !== s.old) {
      for (const x of entries) if (x.bucket === e.id && x.sub === s.old) { x.sub = s.name; enqueue({ op: 'upsert', id: x.id, entry: x }); touched++; }
      for (const k in learn) if (learn[k].bucket === e.id && learn[k].sub === s.old) learn[k].sub = s.name;
    }
    if (labelChanged) for (const x of entries) if (x.bucket === e.id) enqueue({ op: 'upsert', id: x.id, entry: x });
    // remember renames so the parser's built-in words (e.g. "coffee" -> Food) follow the new name
    const aliases = Object.assign({}, old && old.aliases);
    for (const s of e.subs) if (s.old && s.name && s.name !== s.old) { aliases[s.old] = s.name; for (const k in aliases) if (aliases[k] === s.old) aliases[k] = s.name; }
    const subWords = {}; for (const s of e.subs) if (s.name && s.words) subWords[s.name] = s.words;
    const nb = { id: e.id, label: e.label, color: e.color, subs: names, aliases, words: e.words || '', subWords };
    if (old) Object.assign(old, nb);
    else { const mi = BUCKETS.findIndex(b => b.id === 'misc'); BUCKETS.splice(mi < 0 ? BUCKETS.length : mi, 0, nb); }
    saveBuckets(); bEdit = null; openSettings(); render(); sync(false);
    toast(old ? (touched ? `Saved · ${touched} past entr${touched === 1 ? 'y' : 'ies'} updated` : 'Saved') : 'Bucket created');
  }
  function cleanWords(v) { return String(v || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean).filter((x, i, a) => a.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i).slice(0, 80).join(', '); }
  const DEFAULT_IDS = new Set(window.XT.DEFAULT_BUCKETS.map(b => b.id));
  function deleteBucket(to) {
    const e = bEdit; if (!e || e.id === 'misc') return;
    to = bucketById(to) ? to : 'misc';
    let moved = 0;
    for (const x of entries) if (x.bucket === e.id) { x.bucket = to; x.sub = null; enqueue({ op: 'upsert', id: x.id, entry: x }); moved++; }
    settings.redirects = Object.assign({}, settings.redirects); settings.redirects[e.id] = to;
    for (const k in settings.redirects) if (settings.redirects[k] === e.id) settings.redirects[k] = to;
    window.XT.setRedirects(settings.redirects);
    for (const k in learn) if (learn[k].bucket === e.id) delete learn[k];
    const i = BUCKETS.findIndex(b => b.id === e.id); if (i >= 0) BUCKETS.splice(i, 1);
    if (settings.budgets) delete settings.budgets[e.id];
    saveBuckets(); bEdit = null; openSettings(); render(); sync(false);
    toast(moved ? `Deleted · ${moved} entr${moved === 1 ? 'y' : 'ies'} moved to ${bucketInfo(to).label}` : 'Bucket deleted');
  }

  /* ================= first-run setup ================= */
  let setup = null;
  function openSetup() {
    if (!setup) setup = { step: 0, name: '', family: [], sources: ['Salary'], plan: 'starter', safety: 'sheet', country: guessCountry() };
    layer = { kind: 'setup' };
    const s = setup; const dots = [0, 1, 2, 3, 4].map(i => `<span style="width:${i === s.step ? 18 : 6}px;height:6px;border-radius:3px;background:${i === s.step ? 'var(--plat)' : '#3A3D42'}"></span>`).join('');
    let body = '';
    if (s.step === 0) body = `
      <div style="text-align:center;padding:24px 0 8px"><div style="width:84px;height:84px;border-radius:42px;background:var(--plat);color:#0B0C0E;display:inline-flex;align-items:center;justify-content:center">${ICON.mic}</div></div>
      <h1 style="text-align:center;font-size:28px">Sterling</h1>
      <p class="muted" style="text-align:center;margin:0;line-height:1.5">Say what you spent. Sterling sorts it into buckets, keeps track of who owes you, and shows you where it all goes.</p>
      <div class="cap" style="margin-top:12px">What should we call you?</div>
      <input class="setin" id="su_name" value="${esc(s.name)}" placeholder="Your first name" autocapitalize="words">
      <div class="cap" style="margin-top:6px">Where do you live?</div>
      <select class="setin" id="su_country">${COUNTRIES.map(c => `<option value="${c[0]}" ${s.country === c[0] ? 'selected' : ''}>${esc(c[1])} · ${c[2]}</option>`).join('')}</select>
      <div class="small muted" style="margin-top:-4px">Your totals are kept in this currency. You can log other currencies too.</div>
      <button class="link" data-act="su_restore" style="align-self:center;margin-top:4px">Already use Sterling? Restore from your Sheet</button>`;
    if (s.step === 1) body = `
      <h1>Who do you send money to?</h1>
      <p class="muted" style="margin:0;line-height:1.5">Family or anyone you give a regular allowance. Each person gets their own sub-bucket, so “sent Mom 5,000” lands in the right place.</p>
      <div class="chips">${s.family.map((n, i) => `<span class="chip row" style="border:1px solid var(--line);gap:4px;padding-right:2px">${esc(n)}<button data-act="su_rmfam" data-i="${i}" aria-label="Remove ${esc(n)}" style="background:none;border:0;color:var(--muted);min-width:36px;min-height:36px">${ICON.x}</button></span>`).join('') || '<span class="small muted">No one yet. That’s fine too.</span>'}</div>
      <div class="row"><input class="setin" id="su_fam" placeholder="e.g. Mom, Dad, Riya" autocapitalize="words"><button class="btn" style="width:auto;padding:0 18px;min-height:44px" data-act="su_addfam">Add</button></div>`;
    if (s.step === 2) body = `
      <h1>Where does your money come from?</h1>
      <p class="muted" style="margin:0;line-height:1.5">Your salary, clients or side income. Say “got paid by Acme 40,000” and Sterling knows it’s income.</p>
      <div class="chips">${s.sources.map((n, i) => `<span class="chip row" style="border:1px solid #23402F;color:#BFEBD3;gap:4px;padding-right:2px">${esc(n)}<button data-act="su_rmsrc" data-i="${i}" aria-label="Remove ${esc(n)}" style="background:none;border:0;color:var(--muted);min-width:36px;min-height:36px">${ICON.x}</button></span>`).join('') || '<span class="small muted">None yet.</span>'}</div>
      <div class="row"><input class="setin" id="su_src" placeholder="e.g. Salary, a client’s name" autocapitalize="words"><button class="btn" style="width:auto;padding:0 18px;min-height:44px" data-act="su_addsrc">Add</button></div>`;
    if (s.step === 3) {
      const starter = window.XT.STARTER_BUCKETS(s.family);
      const card = (k, title, sub, extra) => `<button data-act="su_plan" data-p="${k}" class="card" style="text-align:left;width:100%;border:${s.plan === k ? '1.5px solid var(--plat)' : '1px solid var(--line)'}"><div class="between"><span style="font-weight:600;font-size:15px;color:var(--bright)">${title}</span>${s.plan === k ? `<span style="color:var(--plat)">${ICON.check}</span>` : ''}</div><div class="small muted" style="margin-top:6px;line-height:1.5">${sub}</div>${extra || ''}</button>`;
      body = `
      <h1>Pick your buckets</h1>
      <p class="muted" style="margin:0;line-height:1.5">You can rename, add or delete buckets any time in Settings.</p>
      ${card('starter', 'Starter set', 'Ready-made buckets with sub-buckets, so the voice sorting works well from day one.', `<div class="chips" style="margin-top:10px">${starter.map(b => `<span class="chip row" style="border:1px solid ${alpha(b.color, .4)};gap:6px;min-height:30px"><span class="dot" style="background:${b.color}"></span>${esc(b.label)}</span>`).join('')}</div>`)}
      ${card('blank', 'Start blank', 'Just a Misc bucket. Build your own in Settings. Sterling learns your words as you fix entries.')}`;
    }
    if (s.step === 4) {
      const card = (k, title, sub, tag) => `<button data-act="su_safety" data-p="${k}" class="card" style="text-align:left;width:100%;border:${s.safety === k ? '1.5px solid var(--plat)' : '1px solid var(--line)'}"><div class="between"><span style="font-weight:600;font-size:15px;color:var(--bright)">${title}${tag ? ` <span class="pill" style="font-size:11px;padding:2px 8px;margin-left:6px;color:var(--good);border-color:#23402F">${tag}</span>` : ''}</span>${s.safety === k ? `<span style="color:var(--plat)">${ICON.check}</span>` : ''}</div><div class="small muted" style="margin-top:6px;line-height:1.5">${sub}</div></button>`;
      body = `
      <h1>Keep your data safe</h1>
      <p class="muted" style="margin:0;line-height:1.5">Sterling keeps your entries on this phone. Pick how you’d like them backed up. You can change this later in Settings.</p>
      ${card('sheet', 'Make my Sheet', 'Your own private Google Sheet: a live backup plus a dashboard on any device. About 3 minutes, easiest on a laptop.', 'Recommended')}
      ${card('remind', 'Just remind me to back up', 'No Google account needed. Once a week Sterling reminds you to save a backup file, ideally to iCloud Drive.')}
      ${card('skip', 'Skip for now', 'You can set up either one later in Settings.')}`;
    }
    $('#layer').innerHTML = `<div class="overlay" style="gap:16px">
      <div class="between"><span style="width:44px">${s.step ? `<button class="iconbtn" data-act="su_back" aria-label="Back">${ICON.back}</button>` : ''}</span><div class="row" style="gap:6px">${dots}</div><span style="width:44px"></span></div>
      ${body}
      <div style="flex:1"></div>
      <button class="btn" data-act="su_next">${s.step === 4 ? (s.safety === 'sheet' ? 'Continue to Sheet setup' : 'Start using Sterling') : s.step === 0 ? 'Get started' : 'Next'}</button>
      ${s.step === 1 || s.step === 2 ? '<button class="btn ghost" data-act="su_next" data-skip="1">Skip</button>' : ''}
    </div>`;
  }
  function guessCountry() {
    const z = tz();
    const map = { 'Asia/Kolkata': 'in', 'Asia/Calcutta': 'in', 'Asia/Singapore': 'sg', 'Asia/Bangkok': 'th', 'Asia/Kuala_Lumpur': 'my', 'Asia/Jakarta': 'id', 'Asia/Manila': 'ph', 'Asia/Ho_Chi_Minh': 'vn', 'Asia/Colombo': 'lk', 'Asia/Kathmandu': 'np', 'Asia/Dubai': 'ae', 'Asia/Tokyo': 'jp', 'Asia/Seoul': 'kr', 'Asia/Hong_Kong': 'hk', 'Asia/Shanghai': 'cn', 'Europe/London': 'gb', 'Australia/Sydney': 'au', 'Australia/Melbourne': 'au', 'Pacific/Auckland': 'nz', 'Europe/Zurich': 'ch' };
    if (map[z]) return map[z];
    if (/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix)/.test(z)) return 'us';
    if (/^America\/(Toronto|Vancouver)/.test(z)) return 'ca';
    if (/^Europe\//.test(z)) return 'eu';
    return 'in';
  }
  function readSetup() {
    if (!setup) return;
    const n = $('#su_name'); if (n) setup.name = n.value.trim();
    const sc = $('#su_country'); if (sc) setup.country = sc.value;
    const f = $('#su_fam'); if (f && f.value.trim()) { addNames(setup.family, f.value); f.value = ''; }
    const r = $('#su_src'); if (r && r.value.trim()) { addNames(setup.sources, r.value); r.value = ''; }
  }
  function addNames(list, text) {
    for (let n of text.split(/,| and /i)) { n = n.trim(); if (!n) continue; n = n.charAt(0).toUpperCase() + n.slice(1); if (!list.some(x => x.toLowerCase() === n.toLowerCase())) list.push(n); }
  }
  function finishSetup() {
    const s = setup;
    settings.name = s.name;
    { const c = countryById(s.country) || COUNTRIES[0]; settings.homeCountry = c[0]; settings.home = c[2]; settings.homePack = c[3] || 'in'; settings.rateDate = null; settings.homeTz = tz(); }
    settings.incomeSources = s.sources.slice();
    const list = s.plan === 'starter' ? window.XT.STARTER_BUCKETS(s.family) : [{ id: 'misc', label: 'Misc', color: '#7D828A', subs: [] }];
    window.XT.setBuckets(list);
    settings.backupMode = s.safety; settings.setupDone = true; saveBuckets();
    setup = null; closeLayer(); render();
    if (s.safety === 'sheet') { openSheetGuide('setup'); return; }
    toast('You’re set. Tap the mic to log your first one.');
  }

  /* ================= sheet guide + backup reminders ================= */
  const TEMPLATE_COPY_URL = 'https://docs.google.com/spreadsheets/d/1naXWpT-tIA_qCiO2g1zFe3HMkM6GFQsmF6EgsISD6ck/copy';
  function openSheetGuide(from) {
    layer = { kind: 'sheetguide', from: from || 'settings' };
    const step = (n, title, body) => `<div class="card row" style="align-items:flex-start;gap:14px"><span style="width:30px;height:30px;border-radius:15px;background:var(--plat);color:#0B0C0E;display:flex;align-items:center;justify-content:center;font-weight:600;flex-shrink:0">${n}</span><div style="flex:1"><div style="font-weight:600;color:var(--bright)">${title}</div><div class="small muted" style="margin-top:4px;line-height:1.55">${body}</div></div></div>`;
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="${layer.from === 'setup' ? 'guide_done' : 'settings'}" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Make your Sheet</h1><span style="width:44px"></span></div>
      <p class="muted" style="margin:0;line-height:1.5">Your own private Google Sheet keeps a live backup of everything and gives you a dashboard on any device. It takes about 3 minutes and is <b>easiest on a laptop</b>.</p>
      <div class="row"><a class="btn" href="${TEMPLATE_COPY_URL}" target="_blank" rel="noopener" style="display:flex;align-items:center;justify-content:center;text-decoration:none;flex:2">Make my copy</a><button class="btn ghost" data-act="copytpl" style="flex:1">Copy link</button></div>
      ${step(1, 'Make a copy', 'Google opens and asks to <b>Make a copy</b>. Tap it. Your own empty Sterling sheet opens. Nobody else can see it.')}
      ${step(2, 'Sterling → Connect to the app', 'In the new sheet, open the <b>Sterling</b> menu at the top (it can take a few seconds to appear) and choose <b>Connect to the app</b>.')}
      ${step(3, 'Allow access', 'Google asks for permission. Pick your account → <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>. The warning is normal: the script is your own copy.')}
      ${step(4, 'Deploy and copy the link', 'A box shows the last steps: <b>Extensions → Apps Script → Deploy → New deployment → Web app → Anyone → Deploy</b>. Copy the <b>Web app URL</b>.')}
      ${step(5, 'Paste it here', '<input class="setin" id="guideUrl" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off" style="margin-top:8px">')}
      <button class="btn" data-act="guide_connect">Connect</button>
      <button class="btn ghost" data-act="${layer.from === 'setup' ? 'guide_done' : 'settings'}">${layer.from === 'setup' ? 'I’ll do this later' : 'Back to Settings'}</button>
    </div>`;
  }
  async function connectSheet(url) {
    url = (url || '').trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { toast('That doesn’t look like the Web app link. It starts with script.google.com'); return false; }
    toast('Testing…');
    const ok = await testUrl(url);
    if (!ok) { toast('Couldn’t reach your sheet. Check the link, and that access is “Anyone”.'); return false; }
    settings.sheetUrl = url; settings.ctxAt = 0;
    for (const e of entries) enqueue({ op: 'upsert', id: e.id, entry: e });
    persist(); await sync(false); toast('Connected to your sheet ✓');
    return true;
  }
  const DAY = 864e5;
  function backupDue() {
    if (settings.sheetUrl || !entries.length) return null;
    const now = Date.now();
    if (settings.backupSnooze && now < settings.backupSnooze) return null;
    if (settings.lastBackup) { const d = Math.floor((now - settings.lastBackup) / DAY); return d >= 7 ? d : null; }
    const first = Math.min(...entries.map(e => e.createdAt || now));
    return now - first >= 7 * DAY ? -1 : null;
  }
  function backupCard() {
    const d = backupDue(); if (d === null) return '';
    return `<div class="card" style="border-color:#4A3E26;background:#1C1912">
      <div style="font-weight:600;color:var(--bright)">Back up your entries</div>
      <div class="small muted" style="margin-top:4px;line-height:1.5">${d < 0 ? 'You haven’t saved a backup yet.' : `Your last backup was ${d} days ago.`} Sterling keeps everything on this phone, so a backup protects you if the app gets deleted or you switch phones.</div>
      <div class="row" style="margin-top:12px"><button class="btn" data-act="backup" style="min-height:44px;font-size:14px;flex:2">Save backup</button><button class="btn ghost" data-act="snooze" style="flex:1">Later</button></div>
      <button class="link" data-act="sheetguide" style="margin-top:4px">Or set up a Google Sheet for automatic backups</button>
    </div>`;
  }

  /* ================= sync ================= */
  function enqueue(op) {
    queue = queue.filter(o => o.id !== op.id);
    queue.push(op);
  }
  const toRow = window.XT.toRow;
  let syncing = false;
  async function post(body) {
    const res = await fetch(settings.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    const j = await res.json(); if (!j.ok) throw new Error(j.error || 'Sheet said no'); return j;
  }
  function shareCtx() {
    // what the Siri shortcut needs to understand you the same way the app does
    let lr = Object.entries(learn).sort((a, b) => b[1].at - a[1].at).slice(0, 150);
    return { buckets: BUCKETS, budgets: settings.budgets || {}, name: settings.name || '', learn: Object.fromEntries(lr), people: people().slice(0, 100), incomeSources: settings.incomeSources, usdRate: settings.usdRate || 85, home: HOME(), homeCountry: settings.homeCountry, homePack: settings.homePack, redirects: settings.redirects || {}, trips: (settings.trips || []).slice(-30), trip: settings.trip || null };
  }
  // On a fresh install connected to an existing sheet, bring back your buckets, budgets, sources and learned words too.
  function adoptRemote(j) {
    const c = j.ctx || {};
    if (Array.isArray(j.buckets) && j.buckets.length) { window.XT.setBuckets(j.buckets); settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); }
    if (Array.isArray(c.incomeSources) && c.incomeSources.length) settings.incomeSources = c.incomeSources.slice();
    if (c.budgets && typeof c.budgets === 'object') settings.budgets = Object.assign({}, c.budgets);
    if (c.name) settings.name = c.name;
    if (c.usdRate) settings.usdRate = c.usdRate;
    if (c.home && /^[A-Z]{3}$/.test(c.home)) { settings.home = c.home; settings.homeCountry = c.homeCountry || settings.homeCountry; settings.homePack = c.homePack || settings.homePack; }
    if (c.redirects && typeof c.redirects === 'object') { settings.redirects = c.redirects; window.XT.setRedirects(c.redirects); }
    if (Array.isArray(c.trips)) settings.trips = c.trips;
    if (c.trip && c.trip.id) settings.trip = c.trip;
    if (c.learn && typeof c.learn === 'object') learn = Object.assign(window.XT.cleanLearn(c.learn), learn);
    settings.restoredFromSheet = true; settings.setupDone = true; persist();
  }
  // entries can come back from the sheet: keep their fields to plain, expected values
  function cleanEntry(e) {
    const t = (v, n) => v == null ? null : String(v).slice(0, n);
    return { id: String(e.id).slice(0, 60), date: e.date, type: e.type, amount: e.amount, currency: /^[A-Z]{3}$/.test(e.currency || '') ? e.currency : HOME(), origAmount: typeof e.origAmount === 'number' ? e.origAmount : null, rate: typeof e.rate === 'number' ? e.rate : null,
      trip: t(e.trip, 40), bucket: String(e.bucket || 'misc').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'misc', sub: t(e.sub, 40), person: t(e.person, 60), title: t(e.title, 80) || '', note: t(e.note, 400) || '', raw: t(e.raw, 300) || '',
      createdAt: typeof e.createdAt === 'number' ? e.createdAt : Date.now(), group: t(e.group, 60), splitTotal: typeof e.splitTotal === 'number' ? e.splitTotal : null };
  }
  async function pull() {
    const r = await fetch(settings.sheetUrl + (settings.sheetUrl.includes('?') ? '&' : '?') + 'pull=1');
    const j = await r.json(); if (!j.ok || !Array.isArray(j.entries)) return 0;
    if (typeof j.ai === 'boolean' && settings.aiOn !== j.ai) { settings.aiOn = j.ai; persist(); }
    if (!entries.length && j.ctx && !settings.restoredFromSheet) adoptRemote(j);
    const have = new Set(entries.map(e => e.id)); const deleting = new Set(queue.filter(o => o.op === 'delete').map(o => o.id));
    let n = 0;
    for (const e of j.entries) if (e && e.id && !have.has(e.id) && !deleting.has(e.id) && TYPES[e.type] && typeof e.amount === 'number' && isFinite(e.amount) && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) { entries.push(cleanEntry(e)); n++; }
    if (n) persist();
    return n;
  }
  async function sync(manual) {
    if (!settings.sheetUrl) { if (manual) toast('Add your Google Sheet link in Settings first'); return; }
    if (syncing) return;
    if (!navigator.onLine) { if (manual) toast('You’re offline. It will sync later.'); return; }
    syncing = true; let pulled = 0;
    try {
      while (queue.length) {
        const batch = queue.slice(0, 150);
        await post({ ops: batch.map(o => o.op === 'upsert' ? { op: 'upsert', id: o.id, row: toRow(o.entry) } : { op: 'delete', id: o.id }), ctx: (entries.length || settings.restoredFromSheet) ? shareCtx() : undefined });
        const sent = new Set(batch.map(o => o.id + '|' + JSON.stringify(o.entry || null)));
        // only drop ops that weren't replaced while we were sending
        queue = queue.filter(o => !sent.has(o.id + '|' + JSON.stringify(o.entry || null)));
        persist();
      }
      pulled = await pull(); // read first, so a fresh install picks up your settings before sending its own
      if (!settings.ctxAt || Date.now() - settings.ctxAt > 6 * 3600e3) { await post({ ops: [], ctx: shareCtx() }); settings.ctxAt = Date.now(); }
      settings.lastSync = Date.now(); persist();
      if (manual) toast(pulled ? `Synced · ${pulled} entr${pulled === 1 ? 'y' : 'ies'} brought in from your sheet` : 'Synced to Google Sheet');
      else if (pulled) toast(`${pulled} entr${pulled === 1 ? 'y' : 'ies'} brought in from your sheet`);
    } catch (e) {
      if (manual) toast('Sync failed: ' + (e.message || 'check the link'));
    } finally {
      syncing = false;
      if (layer && layer.kind === 'settings') openSettings();
      else if (!layer) render();
    }
  }
  async function testUrl(url) {
    try {
      const r = await fetch(url, { method: 'GET' }); const j = await r.json();
      return j && j.ok;
    } catch (_) { return false; }
  }

  /* ================= rates ================= */
  // Rates: how much of your home currency 1 unit of each currency is worth. One free lookup a day.
  async function fetchRates(need) {
    if (navigator.onLine === false) return false;
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/' + HOME()); const j = await r.json();
      if (j && j.rates) {
        const out = Object.assign({}, settings.rates);
        for (const c of Object.keys(j.rates)) if (/^[A-Z]{3}$/.test(c) && j.rates[c] > 0 && c !== HOME()) { const v = 1 / j.rates[c]; out[c] = v >= 1 ? round2(v) : Math.round(v * 1e6) / 1e6; }
        // keep a rate you typed yourself for the currency of your current trip
        const t = activeTrip(); if (t && t.rateManual && settings.rates[t.currency]) out[t.currency] = settings.rates[t.currency];
        settings.rates = out; settings.rateDate = todayYmd(); if (HOME() === 'INR' && out.USD) settings.usdRate = out.USD; persist(); return true;
      }
    } catch (_) {}
    return false;
  }
  async function refreshRate() {
    const t = todayYmd();
    if (settings.rateDate === t || !navigator.onLine) return;
    if (await fetchRates()) return;
    if (HOME() !== 'INR') return;
    const tries = [
      ['https://api.frankfurter.app/latest?from=USD&to=INR', j => j.rates && j.rates.INR],
      ['https://open.er-api.com/v6/latest/USD', j => j.rates && j.rates.INR]
    ];
    for (const [u, pick] of tries) {
      try { const r = await fetch(u); const j = await r.json(); const v = pick(j); if (v > 0) { settings.usdRate = round2(v); settings.rates = Object.assign({}, settings.rates, { USD: round2(v) }); settings.rateDate = t; persist(); return; } } catch (_) {}
    }
  }

  /* ================= backup ================= */
  async function shareOrDownload(name, text, type) {
    const blob = new Blob([text], { type });
    try {
      const file = new File([blob], name, { type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; }
    } catch (e) { if (e && e.name === 'AbortError') return false; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return true;
  }
  const csvCell = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  /* ================= misc ui ================= */
  let toastTimer = null;
  function toast(msg, withUndo) {
    let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.style.display = 'block';
    if (withUndo && undoFn) { const b = document.createElement('button'); b.className = 'toastbtn'; b.dataset.act = 'undo'; b.textContent = 'Undo'; t.appendChild(b); }
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.display = 'none'; }, withUndo ? 5000 : 2600);
  }
  function closeLayer() { stopListening(); closePicker(); $('#layer').innerHTML = ''; layer = null; }

  /* ================= events ================= */
  document.addEventListener('click', async ev => {
    const el = ev.target.closest('[data-act]'); if (!el) {
      if (ev.target.id === 'pickerSheet') closePicker();
      return;
    }
    const a = el.dataset.act;
    switch (a) {
      case 'tab': closeLayer(); ui.view = el.dataset.v; ui.actDay = null; render(); window.scrollTo(0, 0); break;
      case 'capture': closeLayer(); openCapture('', { auto: true }); break;
      case 'mic': autoTry = false; listening ? finishListening() : startListening(); break;
      case 'done': listening ? finishListening() : showQuickPreview(); break;
      case 'quicksave': quickSave(); break;
      case 'quickedit': if (listening) stopListening(); if (!quickDraft) { const b = $('#say'); if (!b || !b.value.trim()) break; quickDraft = buildDraft(b.value.trim()); } draft = quickDraft; editingId = null; openReview(); break;
      case 'toreview': toReview(); break;
      case 'qlaunch': settings.quickLaunch = !settings.quickLaunch; persist(); openSettings(); break;
      case 'recapture': { const raw = draft && draft.raw; closeLayer(); openCapture(raw || ''); break; }
      case 'trip': closeLayer(); openTrip(); break;
      case 'tripc': tripForm.country = el.dataset.c; tripForm.q = ''; openTrip(); break;
      case 'tripl': { const p = $('#tripEndPick'); if (p) tripForm.end = p.value; tripForm.len = el.dataset.l; openTrip(); break; }
      case 'tripw': tripForm.withFamily = el.dataset.w === '1'; openTrip(); break;
      case 'tripstart': startTrip(); break;
      case 'tripend': endTrip(); break;
      case 'tripsnooze': { const t = activeTrip(); if (t) { const d = new Date(); d.setDate(d.getDate() + 1); t.askAfter = ymd(d); t.sawAway = t.sawAway && tz() !== settings.homeTz; persist(); render(); } break; }
      case 'tripfam': { const t = activeTrip(); if (t) { t.withFamily = !t.withFamily; persist(); openTrip(); } break; }
      case 'kbfocus': { const b = $('#say'); if (b) { b.focus(); const n = b.value.length; b.setSelectionRange(n, n); } break; }
      case 'pickchoice': {
        const d = quickDraft || draft; if (!d || !d.choices) break;
        const c = d.choices[Number(el.dataset.i)]; d.bucket = c.bucket; d.sub = c.sub; d.choices = null; d.warnBucket = false; d.confident = true;
        if (d.raw) { learnFrom(d.raw, c.bucket, c.sub, learn); settings.ctxAt = 0; persist(); }
        if (d.raw && !d.titleEdited) { const ds = window.XT.describe(d.raw, d); d.title = ds.title; }
        if (quickDraft === d) renderQuick(d); else openReview();
        break;
      }
      case 'addmissing': {
        const d = quickDraft || draft; if (!d || !d.missing) break;
        const def = window.XT.DEFAULT_BUCKETS.find(b => b.id === d.missing);
        if (def && settings.redirects) { delete settings.redirects[def.id]; window.XT.setRedirects(settings.redirects); }
        if (def && !bucketById(def.id)) { const mi = BUCKETS.findIndex(b => b.id === 'misc'); BUCKETS.splice(mi < 0 ? BUCKETS.length : mi, 0, JSON.parse(JSON.stringify(def))); saveBuckets(); }
        if (quickDraft === d) showQuickPreview(); else { const re = buildDraft(d.raw || ''); d.bucket = re.bucket; d.sub = re.sub; d.missing = null; openReview(); }
        toast('Added ' + (def ? def.label : 'bucket'));
        break;
      }
      case 'manual': closeLayer(); draft = { type: 'expense', amount: null, currency: parseCtx().currency, rate: rateFor(parseCtx().currency) || 1, date: todayYmd(), bucket: 'misc', sub: null, person: null, note: '', raw: '', split: null, warnBucket: false, manual: true, tripTag: !!activeTrip() }; parsedCat = null; editingId = null; openReview(); setTimeout(() => { const a = $('#f_amt'); if (a) a.focus(); }, 60); break;
      case 'again': closeLayer(); openCapture(''); break;
      case 'close': closeLayer(); render(); break;
      case 'settings': openSettings(); break;
      case 'month': {
        const n = Number(el.dataset.n); const next = shiftMonth(ui.month, n);
        if (next > todayYmd().slice(0, 7)) break;
        ui.month = next; ui.actDay = null; render(); break;
      }
      case 'year': { const n = ui.statsYear + Number(el.dataset.n); if (n > new Date().getFullYear()) break; ui.statsYear = n; render(); break; }
      case 'actmode': ui.actMode = el.dataset.m; render(); break;
      case 'filter': ui.actFilter = el.dataset.f; render(); break;
      case 'day': ui.actDay = el.dataset.d && el.dataset.d !== ui.actDay ? el.dataset.d : null; render(); break;
      case 'speriod': ui.statsPeriod = el.dataset.p; if (el.dataset.p === 'year') ui.statsYear = Number(ui.month.slice(0, 4)); render(); break;
      case 'sbucket': ui.statsBucket = ui.statsBucket === el.dataset.b ? null : el.dataset.b; render(); break;
      case 'person': openPerson(el.dataset.k); break;
      case 'repay': {
        const p = loanBook()[el.dataset.k]; if (!p) break;
        const theyOwe = p.net > 0;
        draft = { type: theyOwe ? 'repaid_to_me' : 'repaid_by_me', amount: Math.abs(p.net), currency: HOME(), rate: 1, date: todayYmd(), bucket: 'loans', sub: null, person: p.name, note: '', raw: '', split: null };
        parsedCat = null; editingId = null; openReview(); break;
      }
      case 'edit': editEntry(el.dataset.id); break;
      case 'dtype': changeType(el.dataset.t); break;
      case 'cur': {
        readFields();
        const recent = entries.slice(-200).map(e => e.currency).filter(c => c && c !== HOME());
        const opts = [...new Set([HOME(), activeTrip() && activeTrip().currency, 'USD', ...recent].filter(Boolean))].slice(0, 6);
        draft.currency = opts[(opts.indexOf(draft.currency) + 1) % opts.length]; draft.rate = rateFor(draft.currency) || draft.rate || null;
        if (draft.currency !== HOME() && !rateFor(draft.currency)) fetchRates([draft.currency]).then(() => { if (draft && !draft.rate) { draft.rate = rateFor(draft.currency); if (layer && layer.kind === 'review') openReview(); } });
        openReview(); break;
      }
      case 'addsplit': readFields(); draft.split = { person: '', share: draft.amount ? round2(draft.amount / 2) : null }; openReview(); break;
      case 'nosplit': readFields(); draft.split = null; openReview(); break;
      case 'picker': pickOpen = null; openPicker(); break;
      case 'closepicker': closePicker(); break;
      case 'pickb': {
        const b = bucketById(el.dataset.b);
        if (!b.subs.length) { draft.bucket = b.id; draft.sub = null; draft.warnBucket = false; closePicker(); openReview(); }
        else { pickOpen = b.id; openPicker(); }
        break;
      }
      case 'picks': draft.bucket = el.dataset.b; draft.sub = el.dataset.s; draft.warnBucket = false; closePicker(); openReview(); break;
      case 'pickincome': draft.sub = el.dataset.s; draft.warnBucket = false; closePicker(); openReview(); break;
      case 'addsrc': case 'addsrc2': {
        const inp = $(a === 'addsrc' ? '#newSrc' : '#newSrc2'); const v = inp && inp.value.trim();
        if (!v) break;
        if (!settings.incomeSources.some(s => s.toLowerCase() === v.toLowerCase())) settings.incomeSources.push(v);
        persist();
        if (a === 'addsrc') { draft.sub = v; draft.warnBucket = false; closePicker(); openReview(); } else openSettings();
        break;
      }
      case 'rmsrc': settings.incomeSources = settings.incomeSources.filter(s => s !== el.dataset.s); persist(); openSettings(); break;
      case 'save': saveDraft(); break;
      case 'delete': { const id = editingId; closeLayer(); deleteWithUndo(id); draft = null; editingId = null; break; }
      case 'triptoggle': {
        const d = layer && layer.kind === 'capture' ? quickDraft : draft; if (!d) break;
        if (layer.kind === 'review') readFields();
        d.tripTag = !d.tripTag; d.tripTouched = true;
        if (layer.kind === 'capture') renderQuick(d); else openReview();
        break;
      }
      case 'undo': runUndo(); { const t = $('#toast'); if (t) t.style.display = 'none'; } break;
      case 'swdel': deleteWithUndo(el.dataset.id); break;
      case 'swbucket': { const id = el.dataset.id; closeSwipes(); editEntry(id); const e = entries.find(x => x.id === id); if (e && (e.type === 'expense' || e.type === 'refund')) { pickOpen = null; openPicker(); } break; }
      case 'sync': sync(true); break;
      case 'gemon': {
        const k = (($('#gemKey') || {}).value || '').trim();
        if (!k) { toast('Paste your key first'); break; }
        toast('Checking your key…');
        let j = null; try { j = await sheetCall({ setGeminiKey: k }, 20000); } catch (_) {}
        const inp = $('#gemKey'); if (inp) inp.value = '';
        if (j && j.ok && j.connected) { settings.aiOn = true; persist(); toast('Gemini connected'); openSettings(); }
        else if (j && j.error === 'key') toast('Google didn’t accept that key. Check it and try again.');
        else if (j && j.error === 'limit') toast('Google says the key is out of quota. Check billing in AI Studio.');
        else if (j && /doGet|aiHandle|not defined|Unknown/i.test(String(j.error || ''))) toast('Your sheet script needs the latest version first.');
        else toast('Couldn’t reach Gemini just now. Try again in a minute.');
        break;
      }
      case 'gemoff': {
        try { await sheetCall({ setGeminiKey: '' }, 15000); } catch (_) {}
        settings.aiOn = false; persist(); toast('Gemini disconnected'); openSettings(); break;
      }
      case 'saveurl': {
        const v = ($('#sheetUrl').value || '').trim();
        if (v && !/^https:\/\/script\.google(usercontent)?\.com\//.test(v)) { toast('That doesn’t look like an Apps Script web app link'); break; }
        settings.sheetUrl = v; persist();
        if (!v) { openSettings(); break; }
        toast('Testing…');
        const ok = await testUrl(v);
        toast(ok ? 'Connected to your sheet' : 'Couldn’t reach the sheet. Check the link and that access is “Anyone”.');
        if (ok) await sync(false);
        openSettings(); break;
      }
      case 'resync': for (const e of entries) enqueue({ op: 'upsert', id: e.id, entry: e }); persist(); sync(true); break;
      case 'backup': if (await shareOrDownload(`sterling-backup-${todayYmd()}.json`, JSON.stringify({ app: 'sterling', version: VERSION, exportedAt: new Date().toISOString(), entries, settings: Object.assign({}, settings, { sheetUrl: settings.sheetUrl }), learn }, null, 1), 'application/json')) { settings.lastBackup = Date.now(); settings.backupSnooze = 0; persist(); if (layer && layer.kind === 'settings') openSettings(); else if (!layer) render(); toast('Backup saved'); } break;
      case 'snooze': settings.backupSnooze = Date.now() + 2 * DAY; persist(); render(); break;
      case 'sheetguide': openSheetGuide('settings'); break;
      case 'guide_done': closeLayer(); render(); toast('You’re set. Tap the mic to log your first one.'); break;
      case 'guide_connect': { const ok = await connectSheet(($('#guideUrl') || {}).value); if (ok) { if (layer && layer.from === 'setup') { closeLayer(); render(); } else openSettings(); } break; }
      case 'copytpl': try { await navigator.clipboard.writeText(TEMPLATE_COPY_URL); toast('Link copied. Open it on your laptop.'); } catch (_) { toast(TEMPLATE_COPY_URL); } break;
      case 'su_restore': {
        layer = { kind: 'restore' };
        $('#layer').innerHTML = `<div class="overlay" style="gap:16px">
          <div class="between"><button class="iconbtn" data-act="su_back0" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Restore from your Sheet</h1><span style="width:44px"></span></div>
          <p class="muted" style="margin:0;line-height:1.5">Paste the Web app link of your Sterling sheet (it starts with script.google.com). Sterling brings back your entries, buckets, budgets and income sources.</p>
          <input class="setin" id="restoreUrl" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off">
          <button class="btn" data-act="do_restore">Restore</button></div>`;
        break;
      }
      case 'su_back0': openSetup(); break;
      case 'do_restore': {
        const ok = await connectSheet(($('#restoreUrl') || {}).value);
        if (ok) { setup = null; settings.setupDone = true; persist(); closeLayer(); render(); toast(`Restored ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} from your sheet`); }
        break;
      }
      case 'su_safety': setup.safety = el.dataset.p; openSetup(); break;
      case 'csv': {
        const head = window.XT.SHEET_HEAD;
        const lines = [head].concat(sortDesc(entries.slice()).map(toRow)).map(r => r.map(csvCell).join(','));
        shareOrDownload(`sterling-${todayYmd()}.csv`, lines.join('\n'), 'text/csv'); break;
      }
      case 'addbackdefaults': {
        // brings back Sterling's original buckets and sub-buckets you're missing; keeps your names, colours and extras
        let added = 0;
        window.XT.DEFAULT_BUCKETS.forEach((d, i) => {
          const have = bucketById(d.id);
          if (!have) { const mi = BUCKETS.findIndex(b => b.id === 'misc'); BUCKETS.splice(mi < 0 ? BUCKETS.length : mi, 0, JSON.parse(JSON.stringify(d))); if (settings.redirects) delete settings.redirects[d.id]; added++; return; }
          for (const s of d.subs) if (!have.subs.includes(s) && !(have.aliases && Object.keys(have.aliases).includes(s))) { have.subs.push(s); added++; }
        });
        saveBuckets(); openSettings(); render();
        toast(added ? `Added back ${added} bucket${added === 1 ? '' : 's'} / sub-bucket${added === 1 ? '' : 's'}` : 'You already have all the defaults');
        break;
      }
      case 'editbucket': bEdit = null; openBucketEditor(el.dataset.b); break;
      case 'bcolor': readBucketForm(); bEdit.color = el.dataset.c; openBucketEditor(bEdit.id); break;
      case 'addsub': { readBucketForm(); const v = ($('#newSub').value || '').trim(); if (v && !bEdit.subs.some(x => x.name.toLowerCase() === v.toLowerCase())) bEdit.subs.push({ old: null, name: v.charAt(0).toUpperCase() + v.slice(1) }); openBucketEditor(bEdit.id); const ns = $('#newSub'); if (ns) ns.focus(); break; }
      case 'rmsub': readBucketForm(); bEdit.subs.splice(Number(el.dataset.i), 1); openBucketEditor(bEdit.id); break;
      case 'bsave': saveBucketEdit(); break;
      case 'bdelete': readBucketForm(); openBucketEditor('keep', true); break;
      case 'bdelcancel': openBucketEditor('keep', false); break;
      case 'bdelto': deleteBucket(el.dataset.to); break;
      case 'bsuggest': {
        readBucketForm();
        if (!bEdit.label) { toast('Give the bucket a name first'); break; }
        toast('Asking Gemini…');
        let j = null; try { j = await sheetCall({ suggestWords: { label: bEdit.label, subs: bEdit.subs.map(x => x.name).filter(Boolean), others: BUCKETS.filter(b => b.id !== bEdit.id).map(b => b.label) } }, 15000); } catch (_) {}
        if (j && j.ok && j.words) {
          bEdit.words = cleanWords([bEdit.words, (j.words || []).join(', ')].join(', '));
          for (const s of bEdit.subs) { const add = j.subWords && j.subWords[s.name]; if (add && add.length) s.words = cleanWords([s.words, add.join(', ')].join(', ')); }
          openBucketEditor('keep', false); toast('Added suggestions. Edit them as you like.');
        } else toast('Gemini couldn’t suggest anything right now');
        break;
      }
      case 'su_next': readSetup(); if (setup.step === 4) finishSetup(); else { setup.step++; openSetup(); } break;
      case 'su_back': readSetup(); setup.step = Math.max(0, setup.step - 1); openSetup(); break;
      case 'su_addfam': readSetup(); openSetup(); { const f = $('#su_fam'); if (f) f.focus(); } break;
      case 'su_addsrc': readSetup(); openSetup(); { const f = $('#su_src'); if (f) f.focus(); } break;
      case 'su_rmfam': setup.family.splice(Number(el.dataset.i), 1); openSetup(); break;
      case 'su_rmsrc': setup.sources.splice(Number(el.dataset.i), 1); openSetup(); break;
      case 'su_plan': setup.plan = el.dataset.p; openSetup(); break;
      case 'resetlearn': learn = {}; persist(); openSettings(); toast('Parser memory cleared'); break;
    }
  });
  let previewTimer = null; let searchTimer = null;
  document.addEventListener('input', ev => {
    const t = ev.target;
    if (layer && layer.kind === 'review' && /^f_/.test(t.id)) updateDerived();
    if (t.id === 'say' && !listening && (quickDraft || !useBuiltinMic())) { clearTimeout(previewTimer); previewTimer = setTimeout(showQuickPreview, useBuiltinMic() ? 500 : 700); }
    if (t.dataset && t.dataset.budget) {
      const n = parseFloat(t.value.replace(/[^\d.]/g, ''));
      if (isFinite(n) && n > 0) settings.budgets[t.dataset.budget] = n; else delete settings.budgets[t.dataset.budget];
      persist();
    }
    if (t.id === 's_name') { settings.name = t.value.trim(); persist(); }
    if (t.id === 'b_name') { const p = $('#bPrevName'); if (p) p.textContent = t.value.trim() || 'Name'; }
    if (t.id === 'actSearch') { ui.actQ = t.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => { const pos = t.selectionStart; render(); const n = $('#actSearch'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} } }, 250); return; }
    if (t.id === 'tripSearch' && tripForm) { tripForm.q = t.value; const l = $('#tripList'); if (l) l.innerHTML = tripListHtml(tripForm); return; }
    if (t.dataset && t.dataset.rate) { const n = parseFloat(t.value); if (isFinite(n) && n > 0) { settings.rates = Object.assign({}, settings.rates, { [t.dataset.rate]: n }); if (t.dataset.rate === 'USD' && HOME() === 'INR') settings.usdRate = n; const tr = activeTrip(); if (tr && tr.currency === t.dataset.rate) tr.rateManual = true; persist(); } }
  });
  document.addEventListener('change', async ev => {
    const t = ev.target;
    if (t.id === 'tripEnd') { const tr = activeTrip(); if (tr) { tr.end = t.value || null; tr.askAfter = null; persist(); openTrip(); } return; }

    if (t.id === 'homeCountry') {
      const c = countryById(t.value); if (!c) return;
      if (c[2] !== HOME() && entries.length && !confirm(`Your ${entries.length} entries are stored in ${HOME()}. Switch your home currency to ${c[2]}? Old amounts stay as they are; new ones are kept in ${c[2]}.`)) { t.value = settings.homeCountry; return; }
      settings.homeCountry = c[0]; settings.home = c[2]; settings.homePack = c[3] || settings.homePack || 'in'; settings.rateDate = null; settings.ctxAt = 0; persist();
      fetchRates().then(() => { if (layer && layer.kind === 'settings') openSettings(); render(); }); openSettings(); render(); return;
    }
    if (t.id === 'restore' && t.files && t.files[0]) {
      try {
        const j = JSON.parse(await t.files[0].text());
        if (!j || !Array.isArray(j.entries)) throw new Error('bad');
        const ids = new Set(entries.map(e => e.id)); let added = 0; const wasEmpty = !entries.length;
        for (const e0 of j.entries) if (e0 && e0.id && /^\d{4}-\d{2}-\d{2}$/.test(e0.date || '') && TYPES[e0.type] && typeof e0.amount === 'number' && isFinite(e0.amount) && !ids.has(e0.id)) { const e = cleanEntry(e0); entries.push(e); enqueue({ op: 'upsert', id: e.id, entry: e }); added++; }
        if (j.learn && typeof j.learn === 'object') learn = Object.assign(window.XT.cleanLearn(j.learn), learn);
        if (j.settings && wasEmpty) {
          // a fresh install restoring a backup: bring back buckets, home currency, trips and preferences too
          const o = j.settings;
          if (Array.isArray(o.buckets) && o.buckets.length) { window.XT.setBuckets(o.buckets); settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); }
          if (o.home && /^[A-Z]{3}$/.test(o.home)) { settings.home = o.home; settings.homeCountry = o.homeCountry || settings.homeCountry; settings.homePack = o.homePack || settings.homePack; }
          if (o.redirects && typeof o.redirects === 'object') { settings.redirects = o.redirects; window.XT.setRedirects(o.redirects); }
          if (Array.isArray(o.trips)) settings.trips = o.trips.slice(-50);
          if (Array.isArray(o.corrections)) settings.corrections = o.corrections.slice(-40);
          if (o.name && !settings.name) settings.name = String(o.name).slice(0, 40);
          if (o.rates && typeof o.rates === 'object') settings.rates = Object.assign({}, o.rates, settings.rates);
        }
        if (j.settings) {
          settings.budgets = Object.assign({}, j.settings.budgets || {}, settings.budgets);
          for (const s of j.settings.incomeSources || []) if (!settings.incomeSources.includes(s)) settings.incomeSources.push(s);
          if (!settings.sheetUrl && /^https:\/\/script\.google(usercontent)?\.com\//.test(j.settings.sheetUrl || '')) settings.sheetUrl = j.settings.sheetUrl;
        }
        persist(); toast(`Restored ${added} entr${added === 1 ? 'y' : 'ies'}`); openSettings(); sync(false);
      } catch (_) { toast('That file isn’t a Sterling backup'); }
    }
    if (t.id === 'f_sub' && draft) draft.sub = t.value;
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ['su_fam', 'su_src', 'newSub', 'su_name'].includes(ev.target.id)) { ev.preventDefault(); const map = { su_fam: 'su_addfam', su_src: 'su_addsrc', newSub: 'addsub', su_name: 'su_next' }; const b = document.querySelector(`[data-act="${map[ev.target.id]}"]`); if (b) b.click(); return; }
    if (ev.key === 'Enter' && ev.target.id === 'say' && !ev.shiftKey) { ev.preventDefault(); if (listening) finishListening(); else showQuickPreview(); }
  });
  window.addEventListener('online', () => sync(false));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); if (listening) stopListening(); return; }
    checkTz(); refreshRate(); sync(false);
    const away = hiddenAt && Date.now() - hiddenAt > 60000;
    const busyEditing = layer && (layer.kind === 'review' || layer.kind === 'settings');
    if (away && settings.quickLaunch && !busyEditing) { closeLayer(); render(); openCapture('', { auto: true }); }
    else if (!layer) render();
  });

  // keep retrying until the sheet confirms every change
  setInterval(() => { if (queue.length && settings.sheetUrl && !syncing && navigator.onLine) sync(false); }, 30000);
  // when you switch away or close the app, fire off whatever is still waiting (the sheet ignores repeats)
  function flushOnLeave() {
    if (!settings.sheetUrl || !queue.length) return;
    try {
      fetch(settings.sheetUrl, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ops: queue.slice(0, 40).map(o => o.op === 'upsert' ? { op: 'upsert', id: o.id, row: toRow(o.entry) } : { op: 'delete', id: o.id }) }) }).catch(() => {});
    } catch (_) {}
  }
  window.addEventListener('pagehide', flushOnLeave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushOnLeave(); });

  /* ================= boot ================= */
  render();
  const params = new URLSearchParams(location.search);
  if (!settings.setupDone) openSetup();
  else if ((() => { try { const j = JSON.parse(sessionStorage.getItem('xt_resume') || 'null'); sessionStorage.removeItem('xt_resume'); if (j && Date.now() - j.at < 60000) { openCapture(j.text || '', j.saved ? { saved: j.saved } : {}); if (j.saved && !j.text) { const s = $('#capState'); if (s) s.textContent = 'Saved'; } return true; } } catch (_) {} return false; })()) { /* resumed after a fresh page for the mic */ }
  else if (params.get('say')) { startReview(params.get('say')); history.replaceState(null, '', location.pathname); }
  else if (params.get('add') || settings.quickLaunch) { openCapture('', { auto: true }); if (params.get('add')) history.replaceState(null, '', location.pathname); }
  /* swipe a row left to reveal Bucket / Delete */
  function closeSwipes(except) { document.querySelectorAll('.swipe.open').forEach(w => { if (w !== except) w.classList.remove('open'); }); }
  let sw = null;
  document.addEventListener('touchstart', ev => {
    const w = ev.target.closest && ev.target.closest('.swipe');
    if (!w || ev.target.closest('.swacts')) { if (!w) closeSwipes(); return; }
    const t = ev.touches[0]; sw = { w, x: t.clientX, y: t.clientY, dx: 0, locked: null, base: w.classList.contains('open') ? -168 : 0 };
  }, { passive: true });
  document.addEventListener('touchmove', ev => {
    if (!sw) return; const t = ev.touches[0]; const dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (sw.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) sw.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (sw.locked !== 'x') return;
    sw.dx = dx; const x = Math.max(-168, Math.min(0, sw.base + dx));
    const item = sw.w.querySelector('.item'); item.style.transition = 'none'; item.style.transform = `translateX(${x}px)`;
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!sw) return; const item = sw.w.querySelector('.item'); item.style.transition = ''; item.style.transform = '';
    if (sw.locked === 'x') { const open = sw.base + sw.dx < -70; closeSwipes(sw.w); sw.w.classList.toggle('open', open); sw.w.dataset.justSwiped = '1'; setTimeout(() => { if (sw0) delete sw0.dataset.justSwiped; }, 350); var sw0 = sw.w; }
    sw = null;
  });
  // a tap on an open row closes it instead of opening the entry
  document.addEventListener('click', ev => {
    const w = ev.target.closest && ev.target.closest('.swipe');
    if (w && (w.dataset.justSwiped || (w.classList.contains('open') && !ev.target.closest('.swacts')))) { ev.stopPropagation(); ev.preventDefault(); w.classList.remove('open'); delete w.dataset.justSwiped; }
  }, true);

  try { localStorage.removeItem('xt_miclog'); } catch (_) {}
  checkTz(); refreshRate(); sync(false);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { r.update().catch(() => {}); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); }); }).catch(() => {});
  if ('serviceWorker' in navigator) { let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded || (layer && layer.kind === 'capture')) return; reloaded = true; location.reload(); }); }
  window.__ledger = { get entries() { return entries; }, get queue() { return queue; }, settings };
})();
