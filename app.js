(function () {
  'use strict';
  const { BUCKETS, INVEST_SUBS, TYPES, bucketById, parseText, learnFrom, ymd, fromYmd } = window.XT;
  const VERSION = '1.23.1';

  /* ================= storage ================= */
  const K = { e: 'xt_entries', s: 'xt_settings', l: 'xt_learn', q: 'xt_queue' };
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  let entries = load(K.e, []);
  let settings = Object.assign({ budgets: {}, incomeSources: ['Salary'], sheetUrl: '', quickLaunch: false, usdRate: null, rateDate: null, lastSync: null, home: 'INR', homeCountry: 'in', homePack: 'in', rates: {}, trips: [], trip: null }, load(K.s, {}));
  if (!settings.rates) settings.rates = {};
  if (settings.usdRate && !settings.rates.USD && (settings.home || 'INR') === 'INR') settings.rates.USD = settings.usdRate;
  // 1.18: rates are "home per 1 unit". A set looked up for another home currency (the first open before setup,
  // a restore, a home switch) is wrong for this one: 1 INR came out as 1 SGD. Drop it and look rates up again.
  { const h = settings.home || 'INR'; if (settings.rates[h] || (settings.ratesFor && settings.ratesFor !== h)) { settings.rates = {}; settings.rateDate = null; } settings.ratesFor = h; } // 1.18: rates belong to one home currency; old rates that list the home itself were looked up for another home
  if (!settings.v11) { settings.quickLaunch = false; settings.v11 = true; }
  // installs from before editable buckets keep the original (personal) bucket set and skip first-run setup
  // Only a real old install (it has entries or a sheet) skips setup. Settings saved on a first open
  // (time zone, rates) and the reload when the offline helper installs must not count as "old".
  if (!settings.buckets && (entries.length || settings.sheetUrl)) { settings.buckets = JSON.parse(JSON.stringify(window.XT.DEFAULT_BUCKETS)); settings.setupDone = true; }
  // 1.14.1: repair phones that 1.12–1.14 wrongly sent past setup. If nothing was ever logged or connected, show setup now.
  if (settings.setupDone && !settings.setupChecked && !entries.length && !settings.sheetUrl && !settings.name) { settings.setupDone = false; delete settings.buckets; delete settings.incomeSources; settings.incomeSources = ['Salary']; }
  if (!settings.setupChecked) { settings.setupChecked = true; try { localStorage.setItem('xt_settings', JSON.stringify(settings)); } catch (_) {} }
  if (!Array.isArray(settings.unbacked)) {
    const since = settings.lastBackup || 0;
    const nb = entries.filter(e => (e.createdAt || 0) > since);
    settings.unbacked = nb.map(e => e.id);
    settings.unbackedSince = nb.length ? (since || Math.min(...nb.map(e => e.createdAt || Date.now()))) : 0;
  }
  if (settings.buckets) window.XT.setBuckets(settings.buckets);
  window.XT.setRedirects(settings.redirects || {});
  let learn = load(K.l, {});
  { const cleaned = window.XT.cleanLearn(learn); if (Object.keys(cleaned).length !== Object.keys(learn).length) { learn = cleaned; settings.ctxAt = 0; try { localStorage.setItem(K.l, JSON.stringify(learn)); } catch (_) {} } }
  let queue = load(K.q, []);
  let dataVer = 0; // 1.19: goes up with every saved change (the past-entries card works itself out again)
  function persist() {
    dataVer++;
    try {
      localStorage.setItem(K.e, JSON.stringify(entries));
      localStorage.setItem(K.s, JSON.stringify(settings));
      localStorage.setItem(K.l, JSON.stringify(learn));
      localStorage.setItem(K.q, JSON.stringify(queue));
    } catch (e) { try { setIssue('storage', 'Phone storage is full. Make a backup in Settings, then free some space.', 'settings', 'Settings'); } catch (_) {} }
  }

  /* ================= helpers ================= */
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const round2 = n => Math.round(n * 100) / 100;
  // 1.22: one reader for typed amounts. A comma keypad's "4,50" is 4.5; "1,234.50", "1,23,456" and "1.234,50" keep their grouping;
  // two numbers ("300 and 200", "300 200") are no amount at all (NaN), so the box asks instead of joining them up
  const numIn = s => {
    let t = String(s == null ? '' : s).trim().replace(/^[^\d]*?(?=[.,]?\d)/, '').replace(/[^\d]+$/, '').replace(/['’  ]/g, '');
    if (!/\d/.test(t) || /[^\d.,]/.test(t)) return NaN;
    const dots = (t.match(/\./g) || []).length, commas = (t.match(/,/g) || []).length;
    if (dots && commas) { const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ','; t = t.split(dec === '.' ? ',' : '.').join('').replace(',', '.'); }
    else if (commas) t = commas === 1 && /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
    else if (dots > 1 || (/^\d{1,3}\.\d{3}$/.test(t) && (1.5).toLocaleString((CUR[HOME()] || [0, 'en-US'])[1]).charAt(1) === ',')) t = t.replace(/\./g, '');
    return /^\d*\.?\d*$/.test(t) ? parseFloat(t) : NaN;
  };
  /* ---------- currencies ---------- */
  // a money missing here is grouped in thousands (en-US), never in lakh (1.22)
  const CUR = {
    INR: ['₹', 'en-IN', 'Indian rupee'], SGD: ['S$', 'en-SG', 'Singapore dollar'], USD: ['$', 'en-US', 'US dollar'], EUR: ['€', 'en-IE', 'Euro'],
    GBP: ['£', 'en-GB', 'British pound'], AED: ['AED ', 'en-AE', 'UAE dirham'], THB: ['฿', 'th-TH', 'Thai baht'], MYR: ['RM', 'en-MY', 'Malaysian ringgit'],
    IDR: ['Rp', 'id-ID', 'Indonesian rupiah'], PHP: ['₱', 'en-PH', 'Philippine peso'], VND: ['₫', 'vi-VN', 'Vietnamese dong'], JPY: ['¥', 'ja-JP', 'Japanese yen'],
    AUD: ['A$', 'en-AU', 'Australian dollar'], CAD: ['C$', 'en-CA', 'Canadian dollar'], HKD: ['HK$', 'en-HK', 'Hong Kong dollar'], NZD: ['NZ$', 'en-NZ', 'NZ dollar'],
    LKR: ['Rs ', 'en-LK', 'Sri Lankan rupee'], NPR: ['Rs ', 'en-NP', 'Nepali rupee'], KRW: ['₩', 'ko-KR', 'Korean won'], CNY: ['¥', 'zh-CN', 'Chinese yuan'], CHF: ['CHF ', 'de-CH', 'Swiss franc'],
    TWD: ['NT$', 'zh-TW', 'Taiwan dollar'], BND: ['B$', 'ms-BN', 'Brunei dollar'], FJD: ['FJ$', 'en-FJ', 'Fiji dollar']
  };
  // Countries for home and travel. pack = Sterling's local vocabulary pack, if it has one.
  // 1.20: fifteen more, for the places people go most. A trip uses its country's words, even one started before it had them.
  const PACKS = { in: 'in', sg: 'sg', jp: 'jp', th: 'th', my: 'my', id: 'id', vn: 'vn', lk: 'lk', np: 'np', mv: 'mv', ae: 'ae', gb: 'gb', us: 'us', au: 'au', fr: 'fr', it: 'it', ch: 'ch' };
  const tripPack = t => (t && (t.pack || PACKS[t.countryId])) || null;
  const COUNTRY_DATA = 'af Afghanistan AFN|al Albania ALL|dz Algeria DZD|ad Andorra EUR|ao Angola AOA|ag Antigua and Barbuda XCD|ar Argentina ARS|am Armenia AMD|aw Aruba AWG|au Australia AUD|at Austria EUR|az Azerbaijan AZN|bs Bahamas BSD|bh Bahrain BHD|bd Bangladesh BDT|bb Barbados BBD|by Belarus BYN|be Belgium EUR|bz Belize BZD|bj Benin XOF|bt Bhutan BTN|bo Bolivia BOB|ba Bosnia and Herzegovina BAM|bw Botswana BWP|br Brazil BRL|bn Brunei BND|bg Bulgaria BGN|bf Burkina Faso XOF|bi Burundi BIF|kh Cambodia KHR|cm Cameroon XAF|ca Canada CAD|cv Cape Verde CVE|cf Central African Republic XAF|td Chad XAF|cl Chile CLP|cn China CNY|co Colombia COP|km Comoros KMF|cg Congo XAF|cd Congo (DRC) CDF|cr Costa Rica CRC|ci Côte d\'Ivoire XOF|hr Croatia EUR|cu Cuba CUP|cy Cyprus EUR|cz Czechia CZK|dk Denmark DKK|dj Djibouti DJF|dm Dominica XCD|do Dominican Republic DOP|ec Ecuador USD|eg Egypt EGP|sv El Salvador USD|gq Equatorial Guinea XAF|er Eritrea ERN|ee Estonia EUR|sz Eswatini SZL|et Ethiopia ETB|fj Fiji FJD|fi Finland EUR|fr France EUR|ga Gabon XAF|gm Gambia GMD|ge Georgia GEL|de Germany EUR|gh Ghana GHS|gr Greece EUR|gd Grenada XCD|gt Guatemala GTQ|gn Guinea GNF|gw Guinea-Bissau XOF|gy Guyana GYD|ht Haiti HTG|hn Honduras HNL|hk Hong Kong HKD|hu Hungary HUF|is Iceland ISK|in India INR|id Indonesia IDR|ir Iran IRR|iq Iraq IQD|ie Ireland EUR|il Israel ILS|it Italy EUR|jm Jamaica JMD|jp Japan JPY|jo Jordan JOD|kz Kazakhstan KZT|ke Kenya KES|ki Kiribati AUD|xk Kosovo EUR|kw Kuwait KWD|kg Kyrgyzstan KGS|la Laos LAK|lv Latvia EUR|lb Lebanon LBP|ls Lesotho LSL|lr Liberia LRD|ly Libya LYD|li Liechtenstein CHF|lt Lithuania EUR|lu Luxembourg EUR|mo Macau MOP|mg Madagascar MGA|mw Malawi MWK|my Malaysia MYR|mv Maldives MVR|ml Mali XOF|mt Malta EUR|mh Marshall Islands USD|mr Mauritania MRU|mu Mauritius MUR|mx Mexico MXN|fm Micronesia USD|md Moldova MDL|mc Monaco EUR|mn Mongolia MNT|me Montenegro EUR|ma Morocco MAD|mz Mozambique MZN|mm Myanmar MMK|na Namibia NAD|nr Nauru AUD|np Nepal NPR|nl Netherlands EUR|nz New Zealand NZD|ni Nicaragua NIO|ne Niger XOF|ng Nigeria NGN|kp North Korea KPW|mk North Macedonia MKD|no Norway NOK|om Oman OMR|pk Pakistan PKR|pw Palau USD|ps Palestine ILS|pa Panama PAB|pg Papua New Guinea PGK|py Paraguay PYG|pe Peru PEN|ph Philippines PHP|pl Poland PLN|pt Portugal EUR|pr Puerto Rico USD|qa Qatar QAR|ro Romania RON|ru Russia RUB|rw Rwanda RWF|kn Saint Kitts and Nevis XCD|lc Saint Lucia XCD|vc Saint Vincent and the Grenadines XCD|ws Samoa WST|sm San Marino EUR|st São Tomé and Príncipe STN|sa Saudi Arabia SAR|sn Senegal XOF|rs Serbia RSD|sc Seychelles SCR|sl Sierra Leone SLE|sg Singapore SGD|sk Slovakia EUR|si Slovenia EUR|sb Solomon Islands SBD|so Somalia SOS|za South Africa ZAR|kr South Korea KRW|ss South Sudan SSP|es Spain EUR|lk Sri Lanka LKR|sd Sudan SDG|sr Suriname SRD|se Sweden SEK|ch Switzerland CHF|sy Syria SYP|tw Taiwan TWD|tj Tajikistan TJS|tz Tanzania TZS|th Thailand THB|tl Timor-Leste USD|tg Togo XOF|to Tonga TOP|tt Trinidad and Tobago TTD|tn Tunisia TND|tr Turkey TRY|tm Turkmenistan TMT|tv Tuvalu AUD|ug Uganda UGX|ua Ukraine UAH|ae UAE AED|gb UK GBP|us USA USD|uy Uruguay UYU|uz Uzbekistan UZS|vu Vanuatu VUV|va Vatican City EUR|ve Venezuela VES|vn Vietnam VND|ye Yemen YER|zm Zambia ZMW|zw Zimbabwe ZWG';
  const COUNTRIES = COUNTRY_DATA.split('|').map(x => { const i = x.indexOf(' '), j = x.lastIndexOf(' '); const id = x.slice(0, i); return [id, x.slice(i + 1, j), x.slice(j + 1), PACKS[id]]; });
  const countryById = id => COUNTRIES.find(c => c[0] === id);
  window.XT.setCountries(COUNTRIES.map(c => [c[0], c[1], c[2]]));
  const HOME = () => settings.home || 'INR';
  const curSym = c => {
    if (CUR[c]) return CUR[c][0];
    try { const p = new Intl.NumberFormat('en', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(x => x.type === 'currency'); if (p && p.value) return p.value.length > 1 && /[A-Z]{2}/.test(p.value) ? p.value + ' ' : p.value; } catch (_) {}
    return c + ' ';
  };
  const fmtCur = (c, n) => { const v = Math.abs(Number(n) || 0); const dec = v < 100 && v % 1 ? 2 : 0; return (n < 0 ? '−' : '') + curSym(c) + v.toLocaleString((CUR[c] || [0, 'en-US'])[1], { maximumFractionDigits: dec, minimumFractionDigits: dec }); };
  // with paise when there are any (splits: ₹333.33); 1.22: never for a money without cents (no ¥3,333.33)
  const money2 = n => { const a = Math.abs(n); if (Math.abs(a - Math.round(a)) < 0.005 || !curDec(HOME())) return money(n); return (n < 0 ? '−' : '') + curSym(HOME()) + a.toLocaleString((CUR[HOME()] || [0, 'en-US'])[1], { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const dayTot = n => n > 0.004 ? '−' + money(n) : n < -0.004 ? '+' + money(-n) : ''; // 1.17.5: a day of refunds is money back
  // 1.22: a home money with cents shows them when there are any (S$4.50, $3.20); rupees stay whole, and yen, won, dong and rupiah have none
  const NODEC = new Set(['JPY', 'KRW', 'VND', 'IDR']), decOf = {};
  const curDec = c => c in decOf ? decOf[c] : (decOf[c] = NODEC.has(c) ? 0 : (() => { try { return Math.min(2, new Intl.NumberFormat('en', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits); } catch (_) { return 2; } })());
  const money = n => { const a = Math.abs(n), c = HOME(), dec = c !== 'INR' && curDec(c) && Math.abs(a - Math.round(a)) >= 0.005 ? curDec(c) : 0; return (n < 0 ? '−' : '') + curSym(c) + (dec ? a : Math.round(a)).toLocaleString((CUR[c] || [0, 'en-US'])[1], { minimumFractionDigits: dec, maximumFractionDigits: dec }); };
  // how much of your home currency one unit of `c` is worth
  function rateFor(c) {
    if (!c || c === HOME()) return 1;
    if (settings.ratesFor && settings.ratesFor !== HOME()) return null; // looked up for another home currency
    const my = myRate(c); if (my) return my.rate; // 1.22: a rate you typed is kept until you clear it or tap "Use today's rate"
    const r = settings.rates && settings.rates[c]; if (r && r > 0) return r;
    if (c === 'USD' && HOME() === 'INR' && settings.usdRate) return settings.usdRate;
    return null;
  }
  // the home currency changed (setup, a restore, Settings): rates kept for the old one are wrong now
  function homeRates() { if (settings.ratesFor === HOME()) return; settings.rates = {}; settings.ratesFor = HOME(); settings.rateDate = null; settings.myRates = {}; settings.ratesLive = {}; }
  // 1.22 (the owner's call): rates you type, per currency: { USD: { rate, at } }, kept across the daily lookup
  function myRate(c) { const m = settings.myRates && settings.myRates[c]; return m && m.rate > 0 && settings.ratesFor === HOME() ? m : null; }
  const RATE_OLD = 7 * 864e5;
  const oldRates = () => Object.keys(settings.myRates || {}).filter(c => c !== HOME() && myRate(c) && Date.now() - (myRate(c).at || 0) >= RATE_OLD);
  // back to today's looked-up rate (fetched now if there isn't one yet)
  async function rateToday(c) {
    const my = myRate(c); if (!my) return;
    let live = (settings.ratesLive || {})[c];
    if (!(live > 0)) { await fetchRates([c]); live = (settings.ratesLive || {})[c]; }
    if (!(live > 0)) { snack('Couldn’t get today’s rate. Check your connection and try again.', 'warn'); return; }
    const prev = { my: Object.assign({}, my), rate: (settings.rates || {})[c], usd: settings.usdRate, trips: (settings.trips || []).filter(t => t.currency === c && t.rateManual).map(t => t.id) };
    settings.myRates = Object.assign({}, settings.myRates); delete settings.myRates[c];
    settings.rates = Object.assign({}, settings.rates, { [c]: live }); if (c === 'USD' && HOME() === 'INR') settings.usdRate = live;
    for (const t of settings.trips || []) if (t.currency === c) delete t.rateManual;
    const tr = activeTrip(); if (tr && tr.currency === c) delete tr.rateManual;
    settings.ctxAt = 0; persist(); render(); if (layer && layer.kind === 'settings') openSettings(layer.sec); sync(false);
    setUndo(() => { settings.myRates = Object.assign({}, settings.myRates, { [c]: prev.my }); settings.rates = Object.assign({}, settings.rates, { [c]: prev.rate }); settings.usdRate = prev.usd; for (const t of settings.trips || []) if (prev.trips.includes(t.id)) t.rateManual = true; const a = activeTrip(); if (a && prev.trips.includes(a.id)) a.rateManual = true; settings.ctxAt = 0; if (layer && layer.kind === 'settings') openSettings(layer.sec); });
    undoSpot = null; snack(`Using today’s rate: ${curSym(HOME())}${live} per 1 ${c}`, 'undo');
  }
  // a line under the rate boxes in Settings → Money & travel (and a trip's rate)
  function myRateLine(c) {
    const my = myRate(c); if (!my) return '';
    const old = Date.now() - (my.at || 0) >= RATE_OLD;
    const when = my.at ? niceDay(ymd(new Date(my.at))).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /, '') : '';
    return `<div class="small ${old ? '' : 'muted'}" data-rateline="${esc(c)}" style="margin-top:-8px;line-height:1.5;${old ? 'color:var(--warn)' : ''}">${old ? `Your ${esc(c)} rate is a week old. ` : `Your own ${esc(c)} rate${when ? ', typed ' + esc(when) : ''}. `}<button class="link" data-act="ratetoday" data-c="${esc(c)}" style="padding:0;min-height:0;${old ? 'color:var(--warn);' : ''}text-decoration:underline;text-underline-offset:3px">Use today’s rate${old ? '?' : ''}</button></div>`;
  }
  const DOLLARS = new Set(['USD', 'SGD', 'AUD', 'CAD', 'HKD', 'NZD', 'TWD', 'BND', 'FJD', 'XCD', 'BSD', 'BBD', 'BZD', 'GYD', 'JMD', 'LRD', 'NAD', 'SBD', 'SRD', 'TTD']); // every trip country whose money is a dollar
  function parseCtx() {
    const t = activeTrip(); const local = t ? t.currency : HOME();
    return { homeCountry: settings.homeCountry || 'in', currency: local, dollar: DOLLARS.has(local) ? local : t ? 'USD' : null, familyTrip: !!(t && (t.who === 'family' || t.withFamily)), onTrip: !!t, homePack: settings.homePack || 'in', tripPack: tripPack(t) };
  }
  function activeRegions() { const out = [settings.homePack || 'in']; const t = activeTrip(); if (tripPack(t)) out.push(tripPack(t)); return [...new Set(out)]; }
  function activeTrip() { return settings.trip && settings.trip.id ? settings.trip : null; }
  function tripFor(date) { const t = activeTrip(); return t && date >= t.start && (!t.end || date <= t.end || date <= todayYmd()) ? t.id : null; }
  // short numbers: lakh (L) only for rupee homes that count in lakh; everyone else gets k, M and B (1.22)
  const kfmt = n => { const a = Math.abs(n), sh = (d, u) => (a / d).toFixed(a >= d * 10 ? 0 : 1).replace(/\.0$/, '') + u; const lakh = ['INR', 'NPR', 'PKR', 'BDT'].includes(HOME());
    const s = lakh && a >= 1e5 ? sh(1e5, 'L') : !lakh && a >= 1e9 ? sh(1e9, 'B') : !lakh && a >= 1e6 ? sh(1e6, 'M') : a >= 1e3 ? sh(1e3, 'k') : String(Math.round(a)); return (n < 0 ? '−' : '') + s; };
  const todayYmd = () => ymd(new Date());
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthLabel = m => { const [y, mo] = m.split('-').map(Number); return MONTHS[mo - 1] + ' ' + y; };
  const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return ymd(d).slice(0, 7); };
  // "Today", "Yesterday", "Sat, 12 Dec", and the year when it isn't this year
  const niceDay = s => !s ? 'Pick a date' : dayLabel(s) + (s.slice(0, 4) !== todayYmd().slice(0, 4) && !/^(Today|Yesterday)$/.test(dayLabel(s)) ? ' ' + s.slice(0, 4) : '');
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
    bin: '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
    pen: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>',
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>',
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
    check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
    micS: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    cam: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
    kb: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/></svg>'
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
    transfers: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
    loans: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
    travel: '<path d="M2 16l20-8-4 10-6-3-3 5v-6z"/>'
  };
  // icons you can pick for a bucket (1.17)
  const statsTab = () => { const t = ui.statsTab || (() => { try { return localStorage.getItem('xt_statstab'); } catch (_) { return null; } })(); return ['spend', 'budget', 'bills'].includes(t) ? t : 'spend'; };
  const gearBtn = () => `<button class="iconbtn gearbtn" data-act="settings" aria-label="Settings">${ICON.gear}</button>`;
  const ICONS = {
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', plane: '<path d="M2 16l20-8-4 10-6-3-3 5v-6z"/>', home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>', gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18"/>',
    bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>', food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 3-3 7h3v11"/>', coffee: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3"/>', car: '<path d="M3 14l2-6h14l2 6v5H3z"/><circle cx="7.5" cy="17" r="1.5"/><circle cx="16.5" cy="17" r="1.5"/>',
    heart: '<path d="M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>', pill: '<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-45 12 12)"/><path d="M9 9l6 6"/>', paw: '<circle cx="7" cy="10" r="2"/><circle cx="17" cy="10" r="2"/><circle cx="10" cy="5.5" r="2"/><circle cx="14" cy="5.5" r="2"/><path d="M8 18c0-3 2-5 4-5s4 2 4 5-2 3-4 3-4 0-4-3z"/>', baby: '<circle cx="12" cy="9" r="5"/><path d="M10 12c1 1 3 1 4 0M7 21c1-4 9-4 10 0"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>', work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>', laptop: '<rect x="5" y="5" width="14" height="10" rx="1"/><path d="M3 19h18"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
    bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', wifi: '<path d="M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0M9 16.5a4 4 0 0 1 6 0"/><circle cx="12" cy="20" r="1"/>', gym: '<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>', music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', piggy: '<path d="M4 12a7 6 0 0 1 13-3h2v3l2 1v3h-3a7 6 0 0 1-3 2v2h-3v-1.5a8 8 0 0 1-2 0V20H7v-2a6 6 0 0 1-3-6z"/>', tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>'
  };
  const iconPath = id => { const b = bucketById(id); return (b && b.icon && ICONS[b.icon]) || BICON[id] || (String(id).startsWith('c_') || id === 'tag' ? BICON.tag : BICON.misc); };
  const bicon = (id, color, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.7" aria-hidden="true">${iconPath(id)}</svg>`;

  // colours/labels for any entry
  const SPECIAL = {
    income: { label: 'Income', color: '#8FD8B4' },
    investments: { label: 'Investments', color: '#B9C2CC' },
    loans: { label: 'Loans', color: '#F2C46D' },
    transfers: { label: 'Not spending', color: '#9AA3AD' } // 1.19: card bills, EMIs, cash and wallets you'd log twice, and moves between your own accounts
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
      const before = p.owed - p.owe; // 1.19: "open since" follows the net, so loans both ways (Splitwise) date it right
      // 1.22: money in another currency that pays back an open loan in that same currency is worth what the loan was worth,
      // so $100 lent at 84 and $100 paid back at 85.5 is settled; only a part beyond the open loan counts at its own rate
      const dir = e.type === 'lent' || e.type === 'repaid_by_me' ? 1 : -1; let amt = e.amount;
      if (e.currency && e.currency !== HOME() && e.origAmount > 0 && e.amount > 0) {
        const fx = p.fx = p.fx || {}, o = fx[e.currency] = fx[e.currency] || { f: 0, h: 0 };
        if (o.f * dir < 0) {
          const part = Math.min(Math.abs(o.f), e.origAmount), worth = Math.abs(o.h / o.f) * part;
          amt = worth + (e.origAmount - part) * (e.amount / e.origAmount);
          o.f += dir * part; o.h += dir * worth;
          if (e.origAmount > part) { o.f += dir * (e.origAmount - part); o.h += dir * (amt - worth); }
        } else { o.f += dir * e.origAmount; o.h += dir * e.amount; }
        o.f = round2(o.f); if (!o.f) o.h = 0;
      }
      if (e.type === 'lent') p.owed += amt;
      if (e.type === 'repaid_to_me') p.owed -= amt;
      if (e.type === 'borrowed') p.owe += amt;
      if (e.type === 'repaid_by_me') p.owe -= amt;
      const after = p.owed - p.owe; if (after <= 0.5) p.openSince = null; else if (before <= 0.5) p.openSince = e.date;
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
  // 1.22: when the month (or year) changes while Sterling is open, Activity and Stats move on too, unless you'd picked another month yourself
  let seenMonth = ui.month;
  function followMonth() {
    const nm = todayYmd().slice(0, 7); if (nm === seenMonth) return;
    if (ui.month === seenMonth) { ui.month = nm; ui.actDay = null; }
    if (ui.statsYear === Number(seenMonth.slice(0, 4))) ui.statsYear = Number(nm.slice(0, 4));
    seenMonth = nm;
  }
  let wnArmed = false, wnQueued = false; // 1.21: What's new may show later, back on Home
  let layer = null; // {kind:'capture'|'review'|'picker'|'person'|'settings'}
  let draft = null; let editingId = null; let parsedCat = null; let deleteArmed = false;

  /* ================= rendering: shell ================= */
  function render() {
    const app = $('#app'); followMonth();
    if (wnArmed && !wnQueued && !layer && ui.view === 'home') { wnQueued = true; setTimeout(() => { wnQueued = false; if (!layer && ui.view === 'home' && !$('#pickerSheet') && !selIds) maybeWhatsNew(); }, 600); }
    if (ui.view === 'home') app.innerHTML = viewHome();
    else if (ui.view === 'activity') app.innerHTML = viewActivity();
    else if (ui.view === 'stats') app.innerHTML = viewStats();
    else if (ui.view === 'people') app.innerHTML = viewPeople();
    $('#tabs').innerHTML = [
      ['home', 'Home', ICON.home], ['activity', 'Activity', ICON.list], ['mic', '', ''], ['stats', 'Stats', ICON.pie], ['people', 'People', ICON.people]
    ].map(([id, l, ic]) => id === 'mic'
      ? `<button class="mic" data-act="capture" aria-label="Log by voice"><span>${ICON.mic}</span></button>`
      : `<button data-act="tab" data-v="${id}" class="${ui.view === id ? 'on' : ''}">${ic}${l}</button>`).join('');
    if (strip && !layer) placeStrip();
  }

  // 1.22: a row's title, line under it, sign and colour (Activity, and Recently deleted)
  function rowBits(e) {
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
    else if (e.type === 'transfer') sub = statusOf(e)[0];
    else if (e.type === 'refund') sub = `Refund · ${b.label}${e.sub ? ' · ' + e.sub : ''}`;
    else sub = `${b.label}${e.sub ? ' · ' + e.sub : ''}`;
    if (e.currency && e.currency !== HOME() && e.origAmount) sub += ` · ${fmtCur(e.currency, e.origAmount)}`;
    if (e.trip) { const tr = tripById(e.trip); if (tr) sub += ` · ✈ ${tr.place || tr.country}`; }
    if (e.splitTotal) sub += e.paidBy ? ` · ${e.paidBy} paid ${money2(e.splitTotal)}` : ` · your share of ${money2(e.splitTotal)}`;
    if (e.splitN) sub += ` · ${e.splitN} ways`;
    return { b, sign, col, title, sub };
  }
  function entryRow(e) {
    const { b, sign, col, title, sub } = rowBits(e);
    const picked = selIds && selIds.has(e.id);
    return `<div class="swipe${selIds ? ' picking' : ''}${picked ? ' picked' : ''}" data-sw="${esc(e.id)}"><div class="swacts"><button data-act="swbucket" data-id="${esc(e.id)}">${LOAN_TYPES.includes(e.type) || e.type === 'income' ? 'Edit' : 'Bucket'}</button><button data-act="swdel" data-id="${esc(e.id)}" class="del">Delete</button></div><button class="item" data-act="edit" data-id="${esc(e.id)}">
      ${selIds ? `<span class="selck" aria-hidden="true">${picked ? '✓' : ''}</span>` : ''}<div class="badge" style="background:${alpha(b.color, .14)}">${bicon(e.bucket, b.color, 18)}</div>
      <div class="grow"><div class="t">${esc(title)}</div><div class="s">${esc(sub)}</div></div>
      ${e.type === 'transfer' ? `<div class="num" style="text-align:right;white-space:nowrap"><div class="muted" style="font-size:15px">${money(e.amount)}</div><div class="small muted" style="font-size:11px">Not in spending</div></div>` : `<div class="num" style="color:${col};font-size:15px;white-space:nowrap">${sign}${money(e.amount)}</div>`}</button></div>`;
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
    const owedToMe = Object.values(book).reduce((s, p) => s + (p.net > 0.5 ? p.net : 0), 0); // 1.22: like People, anyone within 0.5 is settled
    const budgets = settings.budgets || {};
    const now = new Date(); const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = daysInMonth - now.getDate();
    const byB = spendByBucket(e => e.date.slice(0, 7) === m);
    const hr = now.getHours();
    const greet = hr < 5 ? 'Up late' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';

    // "This month": every bucket with a budget, then your biggest spenders, at least three rows
    const withLimit = BUCKETS.filter(b => Number(budgets[b.id]) > 0);
    const others = BUCKETS.filter(b => !(Number(budgets[b.id]) > 0) && byB[b.id] && byB[b.id].total > 0).sort((a, b) => byB[b.id].total - byB[a.id].total);
    const pad = BUCKETS.filter(b => !withLimit.includes(b) && !others.includes(b)); // early in the month, still offer a few to set limits on
    const shown = withLimit.concat(others, pad).slice(0, Math.max(3, withLimit.length + Math.min(others.length, 3)));
    const spendTot = Object.values(byB).reduce((a, v) => a + Math.max(0, v.total), 0);
    const rows = shown.map(b => {
      const spent = byB[b.id] ? byB[b.id].total : 0; const lim = Number(budgets[b.id]) || 0;
      const pct = lim ? Math.min(100, spent / lim * 100) : 100; // 1.21: no budget, nothing to measure against: a full grey bar
      const col = !lim ? '#3A3D42' : spent > lim ? 'var(--bad)' : spent >= lim * 0.9 ? 'var(--warn)' : b.color;
      const share = spendTot > 0 && spent > 0 ? Math.max(1, Math.round(spent / spendTot * 100)) : 0;
      const state = !lim ? `<span class="muted">${spent > 0 ? `${share}% of your spending` : 'Nothing yet'}</span>` : spent > lim ? `<span style="color:var(--bad)">Over by ${money(spent - lim)}</span>` : spent >= lim ? '<span style="color:var(--warn)">Budget used up</span>' : spent >= lim * 0.9 ? `<span style="color:var(--warn)">${money(lim - spent)} left</span>` : `<span class="muted">${money(lim - spent)} left</span>`;
      return `<div class="brow" role="button" tabindex="0" data-act="bopen" data-b="${esc(b.id)}" aria-label="${esc(b.label)}: this month's expenses">
        <div class="between" style="font-size:14px"><span class="row" style="gap:8px"><span class="dot" style="background:${b.color}"></span>${esc(b.label)}<span class="bchev">${ICON.chev}</span></span>
        <span class="num">${money(spent)}${lim ? `<span class="muted" style="font-size:13px"> / ${money(lim)}</span>` : ''}</span></div>
        <div class="bar" style="margin-top:8px"><i style="width:${pct}%;background:${col}"></i></div>
        <div class="between small" style="margin-top:6px">${state}${lim ? '' : `<button class="addlim" data-act="limit" data-b="${esc(b.id)}" aria-label="Set a monthly budget for ${esc(b.label)}">+ Set budget</button>`}</div></div>`;
    }).join('');

    const recent = sortDesc(entries.slice()).slice(0, 5);
    const pending = !settings.sheetUrl ? '' : syncUi === 'busy' && queue.length ? `<div class="small" id="syncLine" role="status" style="text-align:center;color:var(--muted)"><span class="spin" aria-hidden="true"></span>Syncing ${plural(queue.length, 'change', 'changes')} to your sheet…</div>`
      : syncUi === 'ok' && !queue.length ? `<div class="small" id="syncLine" role="status" style="text-align:center;color:var(--good)">✓ Synced to your sheet</div>`
      : queue.length ? `<div class="small" id="syncLine" style="text-align:center;color:var(--warn)">${syncUi === 'fail' ? 'Couldn’t reach your sheet. Your changes are safe on this phone.' : `${queue.length} change${queue.length > 1 ? 's haven’t' : ' hasn’t'} reached your sheet yet. Keep Sterling on your home screen until it syncs.`} <button class="link" data-act="sync" data-def="Sync now"${syncUi === 'busy' ? ' disabled' : ''}>${syncLabel('Sync now')}</button></div>` : '';

    return `<div class="col" style="gap:18px">
      <div class="between"><div style="min-width:0"><div class="cap">${esc(monthLabel(m))}</div><h1 style="margin-top:4px;font-size:21px;line-height:1.2;overflow-wrap:anywhere">${greet}${settings.name ? ', ' + esc(settings.name) : ''}</h1></div>
        <div class="row" style="gap:8px;flex-shrink:0">${activeTrip() ? '' : `<button class="pill" data-act="trip" style="min-height:40px;padding:0 12px;font-size:13px;border-color:#2C3E52;color:#9CC3E8;white-space:nowrap">✈ Travel</button>`}<button class="iconbtn" data-act="settings" aria-label="Settings">${ICON.gear}</button></div></div>
      ${tripBar()}
      <div class="card" id="topCard" style="padding:18px">
        <div class="between" style="min-height:22px"><span class="small muted" style="font-size:13px">Spent this month</span>${homeTag(m)}</div>
        <div class="num" style="font-size:40px;font-weight:500;letter-spacing:-1px;margin-top:2px;color:var(--bright)">${money(t.spend)}</div>
        ${homeTiles(t, owedToMe)}
        ${monthBudgetBar(m, daysLeft)}
        <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:10px;margin-top:16px">
          <button class="btn" data-act="capture" data-m="speak" style="display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px">${ICON.micS}Speak</button>
          <button class="btn ghost" data-act="capture" data-m="scan" style="display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;font-size:15px;font-weight:600;color:var(--text);background:#24272B;border-color:#33373D">${ICON.cam}Scan bill</button>
        </div>
        <div style="text-align:center;margin-top:2px"><button class="link" data-act="capture" data-m="type" style="text-decoration:underline;text-underline-offset:3px">or type it</button></div>
      </div>
      ${(() => { const n = [sheetCard(), backupCard(), siriHomeCard(), billsHomeCard(), homeCards(), awayCards(), recapCard(), rateCard()].filter(x => x && x.trim()).join(''); return n ? `<div class="col" id="needsYou" style="gap:10px"><h2>Needs you</h2>${n}</div>` : ''; })()}
      <div>
        <div class="between"><h2>This month</h2><button class="slink" data-act="limits">Budgets${ICON.chev}</button></div>
        ${rows ? `<div>${rows}</div>` : `<div class="card empty" style="padding:18px;margin-top:6px">Your top buckets show here as you log. Tap one to give it a monthly budget, and Sterling warns you at 90% and when you go over.</div>`}
      </div>
      <div class="between"><h2>Recent</h2><button class="slink" data-act="tab" data-v="activity">See all${ICON.chev}</button></div>
      ${recent.length ? `<div class="list">${recent.map(entryRow).join('')}</div>` : `<div class="card empty">Tap <b>Speak</b> and say something like<br>“Swiggy 450” or “Lent Rahul 2,000”.</div>`}
      ${pending}
    </div>`;
  }

  // 1.21: how the month is going, next to "Spent this month" (nothing before the 5th or without a budget)
  function homeTag(m) {
    const o = MB(); if (!(o.amount > 0)) return '';
    const p = paceFor(null, o.amount); if (!p || p.state === 'mute') return '';
    const w = p.state === 'bad' ? 'Over budget' : p.state === 'warn' ? 'Heading over' : 'On track';
    return `<span class="tag ${p.state}" id="homeTag">${w}</span>`;
  }
  // Earned · Owed to you (only when someone does) · Net balance (once some income is logged) · Invested (only in a month with some)
  // 1.23: Net balance always takes off investments (that money has left your account, however you budget); two by two past two tiles
  function homeTiles(t, owed) {
    const has = t.income > 0, inv = t.invest > 0.5, net = t.income - t.spend - t.invest, owes = owed > 0.5;
    if (!has && !owes && !inv) return '<div class="small muted" id="noIncome" style="margin-top:10px">No income logged this month yet</div>';
    const tl = [`<div class="htile"><div class="l">Earned</div><div class="v num" style="color:${has ? 'var(--good)' : 'var(--muted)'}">${has ? money(t.income) : '—'}</div>${has ? '' : '<div class="c">nothing logged yet</div>'}</div>`];
    if (owes) tl.push(`<button class="htile owedpill" data-act="tab" data-v="people" aria-label="Owed to you ${esc(money(owed))}: open People"><div class="l row" style="justify-content:space-between">Owed to you${ICON.chev}</div><div class="v num">${money(owed)}</div></button>`);
    if (has) tl.push(`<div class="htile" id="netTile"><div class="l">Net balance</div><div class="v num" style="color:${net < 0 ? 'var(--bad)' : 'var(--bright)'}">${net < 0 ? '−' : ''}${money(Math.abs(net))}</div><div class="c">earned − spent${inv ? ' − invested' : ''}</div></div>`);
    if (inv) tl.push(`<div class="htile" id="invTile"><div class="l">Invested</div><div class="v num">${money(t.invest)}</div><div class="c">SIPs, stocks, savings</div></div>`);
    // three tiles: the third sits centred under the two, so it doesn't look like one is missing
    return `<div class="htiles${tl.length === 3 ? ' odd' : ''}" style="grid-template-columns:repeat(${tl.length > 2 ? 2 : tl.length},minmax(0,1fr))">${tl.join('')}</div>`;
  }
  /* ---------- monthly budget: one number for the whole month, you choose what counts ---------- */
  // settings.monthBudget = { amount, family: bool, invest: bool }. Day-to-day spending always counts.
  const MB = () => settings.monthBudget || { amount: 0, family: false, invest: false };
  const hasFamily = () => !!bucketById('family');
  function budgetParts(m, opts) {
    const o = opts || MB(); const inM = e => e.date.slice(0, 7) === m;
    const t = totals(inM); const fam = (spendByBucket(inM).family || { total: 0 }).total;
    const day = t.spend - fam;
    return { day, fam, invest: t.invest, counted: day + (o.family ? fam : 0) + (o.invest ? t.invest : 0) };
  }
  // 1.23.1: what used the budget is shown in colour, not words: spending, then family money, then investments
  // the bucket's own colour, unless it's white or grey (it would blend into the spending part): then lilac for family, blue for investments
  const vividOr = (c, fb) => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return fb; const n = parseInt(m[1], 16), r = n >> 16, g = n >> 8 & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b) < 40 ? fb : c; };
  const famCol = () => vividOr(bucketInfo('family').color, '#B7A3E0'), invCol = () => vividOr(bucketInfo('investments').color, '#7FA8CF');
  // what the bucket budgets add up to, among the buckets the monthly budget counts
  function bucketBudgetSum(o) {
    const bud = settings.budgets || {}; o = o || MB();
    return BUCKETS.reduce((s, b) => s + (b.id === 'family' && !o.family ? 0 : b.id === 'invest' && !o.invest ? 0 : (Number(bud[b.id]) || 0)), 0);
  }
  let mbDraft = null;
  function openMonthBudget(keep) {
    const m = todayYmd().slice(0, 7);
    if (!keep || !mbDraft) mbDraft = Object.assign({ amount: 0, family: false, invest: false }, MB());
    const o = mbDraft; const cur = budgetParts(m, o); const last = budgetParts(shiftMonth(m, -1), o);
    const roundUp = v => Math.ceil(v / 1000) * 1000;
    const amt = o.amount || 0;
    const sugg = [...new Set([last.counted > 0 ? roundUp(last.counted) : 0, roundUp(Math.max(cur.counted, last.counted) * 1.1)].filter(v => v > 0 && v !== amt))].slice(0, 3);
    const sw = (k, name, hint) => `<div class="item" style="padding:12px 14px"><span class="grow"><span style="display:block;font-size:15px">${name}</span><span class="small muted">${hint}</span></span><button class="switch" role="switch" aria-checked="${!!o[k]}" aria-label="Count ${name}" data-act="mbtog" data-k="${k}"><span></span></button></div>`;
    const typed = $('#mb_amt') ? $('#mb_amt').value : (amt ? Math.round(amt).toLocaleString((CUR[HOME()] || [0, 'en-US'])[1]) : '');
    showSheet(`<div class="grab"></div>
      <div class="between"><h1 style="font-size:17px">Monthly budget</h1><button class="iconbtn" style="border:0;background:none" data-act="closepicker" aria-label="Close">${ICON.x}</button></div>
      <div class="small muted" style="margin-top:-4px">One number for your whole month. Bucket budgets work on their own, inside it.</div>
      <div class="limamt"><span class="num" style="font-size:28px;color:var(--muted)">${esc(curSym(HOME()).trim())}</span><input id="mb_amt" inputmode="numeric" placeholder="No monthly budget" value="${esc(typed)}" aria-label="Monthly budget"></div>
      ${sugg.length ? `<div class="chips">${sugg.map(v => `<button class="chip" style="border:1px solid #33373D;background:#1A1C20;color:var(--text)" data-act="mbfill" data-v="${v}">${money(v)}</button>`).join('')}</div>` : ''}
      <div class="cap" style="margin-top:4px">What uses up your budget</div>
      <div class="list">
        <div class="item" style="padding:12px 14px"><span class="grow"><span style="display:block;font-size:15px">Day-to-day spending</span><span class="small muted">${money(cur.day)} this month · always counts</span></span><span class="tick on" aria-hidden="true">✓</span></div>
        ${hasFamily() || cur.fam ? sw('family', 'Money sent to family', `${money(cur.fam)} this month · your Family bucket`) : ''}
        ${sw('invest', 'Investments', `${money(cur.invest)} this month · SIPs, stocks, savings<span style="display:block;margin-top:3px">Your Net balance takes them off either way.</span>`)}
      </div>
      <div class="small muted" style="line-height:1.5">Turn them on if they’re part of your monthly plan. Leave them off if you set them aside first and budget what’s left.</div>
      <div class="card" style="padding:12px 14px;font-size:14px">So far this month you’ve used <b class="num" style="color:var(--bright)">${money(cur.counted)}</b> of it${last.counted ? ` <span class="muted">· ${money(last.counted)} last month</span>` : ''}</div>
      <button class="btn" data-act="mbsave">${amt ? 'Update budget' : 'Set budget'}</button>
      ${amt ? `<button class="btn ghost" data-act="mbrm" style="color:var(--bad)">Remove monthly budget</button>` : ''}`);
  }
  function setMonthBudget(n) {
    const prev = settings.monthBudget ? Object.assign({}, settings.monthBudget) : null;
    const o = Object.assign({}, mbDraft || MB(), { amount: n > 0 ? n : 0 });
    if (n > 0) settings.monthBudget = o; else if (settings.monthBudget) settings.monthBudget = Object.assign(o, { amount: 0 });
    mbDraft = null; touchSetup(); persist(); closePicker();
    setUndo(() => { settings.monthBudget = prev; touchSetup(); if (layer && layer.kind === 'settings') openSettings(); });
    if (layer && layer.kind === 'settings') openSettings(); render(); sync(false);
    toast(n > 0 ? `Monthly budget: ${money(n)}` : 'Monthly budget removed', true);
  }
  // the bar under "Spent this month": only your monthly budget, never the bucket budgets added up
  // 1.22: on the last day it says "Last day", not "0 days left"
  const daysLeftTxt = n => n > 0 ? `${n} day${n === 1 ? '' : 's'} left` : 'Last day';
  function monthBudgetBar(m, daysLeft) {
    const o = MB(); const days = `<span>${daysLeftTxt(daysLeft)}</span>`;
    if (!(o.amount > 0)) return `<div class="ghostbar" style="margin-top:12px" aria-hidden="true"></div>
      <div class="between small" style="margin-top:6px"><button class="minilink" data-act="monthbud">Set a monthly budget${ICON.chev}</button><span class="muted">${daysLeftTxt(daysLeft)}</span></div>`;
    const p = budgetParts(m); const pct = Math.round(p.counted / o.amount * 100);
    const left = o.amount - p.counted, over = left < 0; // 1.22: over is decided on the money, not the rounded percent (₹40 over ₹10,000 is over)
    const col = over ? 'var(--bad)' : pct >= 90 ? 'var(--warn)' : '#D4D8DD';
    // 1.23.1 (her call): one short line; the tiles, the bar's colours and Stats say what used it
    const line = over ? `<span style="color:var(--bad)">${money(-left)} over your ${money(o.amount)} budget</span>`
      : `<span${pct >= 90 ? ' style="color:var(--warn)"' : ''}>${money(left)} left of your ${money(o.amount)} budget</span>`;
    // the bar: spending, then family money, then investments (only the parts the budget counts)
    const full = Math.min(100, p.counted / o.amount * 100), sc = Math.min(100, 100 / Math.max(1, p.counted / o.amount));
    const famW = o.family && p.fam > 0.5 ? p.fam / o.amount * sc : 0, invW = o.invest && p.invest > 0.5 ? p.invest / o.amount * sc : 0;
    const segs = [[Math.max(0, full - famW - invW), col, ''], [famW, famCol(), 'fambar'], [invW, invCol(), 'invbar']].filter(x => x[0] > 0.05);
    // 1.21: the bar opens Stats → Budgets (Change is there); it says exactly what the numbers are
    return `<button data-act="gobudgets" id="homeBudget" style="all:unset;display:block;width:100%;cursor:pointer" aria-label="Monthly budget: open Budgets">
      <div class="bar segs" style="margin-top:14px">${segs.map(([w, c, k]) => `<i${k ? ` class="${k}"` : ''} style="width:${w.toFixed(2)}%;background:${c}"></i>`).join('')}</div>
      <div class="between small muted" style="margin-top:6px;align-items:flex-start;gap:10px;line-height:1.45">${line}<span class="row" style="flex-shrink:0;gap:2px;white-space:nowrap">${daysLeftTxt(daysLeft)}${ICON.chev}</span></div></button>`;
  }

  /* ---------- bucket budgets: set from Home or Settings in one small sheet ---------- */
  let limFrom = null;
  function openLimit(id) {
    const b = bucketById(id); if (!b) return;
    const m = todayYmd().slice(0, 7);
    const spent = (spendByBucket(e => e.date.slice(0, 7) === m)[id] || { total: 0 }).total;
    const last = (spendByBucket(e => e.date.slice(0, 7) === shiftMonth(m, -1))[id] || { total: 0 }).total;
    const lim = Number((settings.budgets || {})[id]) || 0;
    const roundUp = v => Math.ceil(v / 1000) * 1000;
    const sugg = [...new Set([last > 0 ? Math.round(last) : 0, roundUp(Math.max(spent, last) * 1.1), 5000, 10000, 20000].filter(v => v > 0 && v !== lim))].slice(0, 4);
    showSheet(`<div class="grab"></div>
      <div class="between"><div class="row" style="gap:8px"><span class="dot" style="background:${b.color};width:10px;height:10px;border-radius:5px"></span><h1 style="font-size:17px">${esc(b.label)}</h1></div><button class="iconbtn" style="border:0;background:none" data-act="closepicker" aria-label="Close">${ICON.x}</button></div>
      <div class="small muted" style="margin-top:-4px">Spent ${money(spent)} this month · ${last ? money(last) + ' last month' : 'nothing last month'}</div>
      <div class="cap" style="margin-top:4px">Monthly budget for ${esc(b.label)}</div>
      <div class="limamt"><span class="num" style="font-size:28px;color:var(--muted)">${esc(curSym(HOME()).trim())}</span><input id="lim_amt" inputmode="numeric" placeholder="No budget" value="${lim ? esc(Math.round(lim).toLocaleString((CUR[HOME()] || [0, 'en-US'])[1])) : ''}" aria-label="Monthly budget for ${esc(b.label)}"></div>
      <div class="chips">${sugg.map(v => `<button class="chip" style="border:1px solid #33373D;background:#1A1C20;color:var(--text)" data-act="limfill" data-v="${v}">${v === Math.round(last) ? 'Same as last month · ' : ''}${money(v)}</button>`).join('')}</div>
      <div class="small muted">Sterling warns you at 90% and when you go over. Budgets start fresh on the 1st.</div>
      <button class="btn" data-act="limsave" data-b="${esc(id)}">${lim ? 'Update budget' : 'Set budget'}</button>
      ${lim ? `<button class="btn ghost" data-act="limrm" data-b="${esc(id)}" style="color:var(--bad)">Remove budget</button>` : ''}`);
  }
  function openAllLimits() {
    const bud = settings.budgets || {}; const o = MB(); const sum = bucketBudgetSum();
    showSheet(`<div class="grab"></div>
      <div class="between"><h1 style="font-size:17px">Budgets</h1><button class="iconbtn" style="border:0;background:none" data-act="closepicker" aria-label="Close">${ICON.x}</button></div>
      <div class="list"><button class="item" data-act="monthbud"><span style="width:10px;text-align:center;color:var(--plat)">◎</span><span class="grow"><span style="display:block;font-size:15px">Monthly budget</span><span class="small muted">${o.amount > 0 ? ['Day-to-day', o.family ? 'family' : '', o.invest ? 'investments' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1') : 'One number for your whole month'}</span></span><span class="num ${o.amount > 0 ? '' : 'muted'}" style="font-size:14px">${o.amount > 0 ? money(o.amount) : 'Not set'}</span><span class="muted">${ICON.chev}</span></button></div>
      <div class="cap">Bucket budgets</div>
      <div class="list">${BUCKETS.map(b => `<button class="item" data-act="limit" data-b="${esc(b.id)}"><span class="dot" style="background:${b.color};width:10px;height:10px;border-radius:5px"></span><span class="grow" style="font-size:14px">${esc(b.label)}</span><span class="num ${bud[b.id] ? '' : 'muted'}" style="font-size:14px">${bud[b.id] ? money(bud[b.id]) : 'No budget'}</span><span class="muted">${ICON.chev}</span></button>`).join('')}</div>
      ${o.amount > 0 && sum > o.amount ? `<div class="small" style="color:var(--warn);line-height:1.5">Your bucket budgets add up to ${money(sum)}, more than your ${money(o.amount)} monthly budget. That's fine if you expect some to come in under.</div>` : ''}`);
  }
  function showSheet(html) {
    const old = $('#pickerSheet'); if (old) old.remove();
    const sh = document.createElement('div'); sh.className = 'sheet-back'; sh.id = 'pickerSheet';
    sh.innerHTML = `<div class="sheet">${html}</div>`;
    document.body.appendChild(sh);
  }
  function setLimit(id, n) {
    const prev = Object.assign({}, settings.budgets || {});
    settings.budgets = Object.assign({}, prev);
    if (n > 0) settings.budgets[id] = n; else delete settings.budgets[id];
    touchSetup(); persist(); closePicker();
    setUndo(() => { settings.budgets = prev; touchSetup(); if (layer && layer.kind === 'settings') openSettings(); });
    if (layer && layer.kind === 'settings') openSettings(); render(); sync(false);
    const b = bucketById(id); undoSpot = { near: `.brow[data-b="${id}"], [data-act=limit][data-b="${id}"]` }; // 1.17.3: under the bucket's row (its chip is gone once set)
    toast(n > 0 ? `${b ? b.label : 'Budget'}: ${money(n)} a month` : 'Budget removed', true);
  }

  /* ---------- monthly recap: a card on Home for the first week of each month ---------- */
  function recapData(m) {
    const inM = e => e.date.slice(0, 7) === m;
    const prev = shiftMonth(m, -1);
    const t = totals(inM); const tp = totals(e => e.date.slice(0, 7) === prev);
    const byB = spendByBucket(inM);
    const top = Object.entries(byB).filter(([, v]) => v.total > 0).sort((a, b) => b[1].total - a[1].total).slice(0, 3).map(([id, v]) => ({ id, label: bucketInfo(id).label, color: bucketInfo(id).color, total: v.total }));
    const bud = settings.budgets || {}; const look = []; const over = [];
    for (const b of BUCKETS) { const lim = Number(bud[b.id]) || 0; const sp = byB[b.id] ? byB[b.id].total : 0; if (lim && sp > lim) { look.push(`${b.label} went over its ${money(lim)} budget by ${money(sp - lim)}`); over.push({ bucket: b.label, limit: Math.round(lim), spent: Math.round(sp) }); } }
    const mbo = MB(); if (mbo.amount > 0) { const c = budgetParts(m).counted; if (c > mbo.amount) look.unshift(`You went ${money(c - mbo.amount)} over your ${money(mbo.amount)} monthly budget`); }
    for (const p of Object.values(loanBook())) if (p.net > 0.5 && p.openSince && daysBetween(p.openSince, todayYmd()) > 30) look.push(`${p.name} has owed you ${money(p.net)} since ${fromYmd(p.openSince).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`);
    return { m, prev, spend: t.spend, income: t.income, prevSpend: tp.spend, top, look, over, count: entries.filter(inM).length };
  }
  function recapMonth() {
    const today = todayYmd(); if (Number(today.slice(8)) > 7) return null;
    const m = shiftMonth(today.slice(0, 7), -1);
    return entries.some(e => e.date.slice(0, 7) === m) ? m : null;
  }
  function recapCard() {
    const m = recapMonth(); if (!m || settings.recapSeen === m) return '';
    const r = recapData(m);
    return nyCard({ key: 'recap:' + m, cls: 'blue', ic: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#9CC3E8" stroke-width="1.6" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 15v-3M12 15V9M16 15v-5"/></svg>',
      title: `Your ${MONTHS[Number(m.slice(5)) - 1]} recap is ready`, sub: `${money(r.spend)} spent${r.look.length ? ` · ${r.look.length} thing${r.look.length === 1 ? '' : 's'} worth a look` : ''}`, go: 'See it', act: 'recap', data: { m }, id: 'recapCard' });
  }
  const insightHtml = ins => ins ? `<div class="card row" style="gap:10px;align-items:flex-start"><span style="color:var(--plat)">✨</span><span style="font-size:14px;line-height:1.5">${esc(ins)}</span></div>` : '';
  // 1.19: the recap lists what your answers left out, so a wrong one is one tap to fix
  const LEFT_WHY = { 'Card bill': 'You’d already logged what you bought', EMI: 'You’d logged its full price when you bought it', Cash: 'You said you’d log what you buy with it', Wallet: 'You said you’d log what you buy with it' };
  function leftOutHtml(m) {
    const inM = e => e.date.slice(0, 7) === m, added = (layer && layer.added) || {};
    const rows = entries.filter(e => inM(e) && ((e.type === 'transfer' && e.sub !== 'Between accounts') || added[e.id]));
    const sav = entries.filter(e => inM(e) && e.type === 'investment').reduce((a, e) => a + e.amount, 0);
    if (!rows.length && !sav) return '';
    return `<div><h2>Left out of your spending</h2><div class="list" style="margin-top:10px">${rows.map(e => `<div class="item" style="gap:10px"><span class="grow" style="min-width:0"><span class="t" style="display:block">${esc(e.title || e.sub)}</span><span class="s" style="display:block;white-space:normal">${added[e.id] ? 'Added to your spending' : esc(LEFT_WHY[e.sub] || 'Not spending')}</span></span><span class="num">${money(e.amount)}</span><button class="btn ghost" data-act="${added[e.id] ? 'leftundo' : 'leftadd'}" data-id="${esc(e.id)}" style="width:auto;min-height:34px;padding:0 12px;font-size:13px;flex-shrink:0">${added[e.id] ? 'Undo' : 'Add it'}</button></div>`).join('')}${sav ? `<div class="item"><span class="grow"><span class="t" style="display:block">Savings and SIPs</span><span class="s">Saved and invested</span></span><span class="num">${money(sav)}</span></div>` : ''}</div>
      <div class="small muted" style="margin-top:8px;line-height:1.5">Money moved between your own accounts isn't listed. It's never spending.</div></div>`;
  }
  function openRecap(m) {
    const r = recapData(m);
    layer = { kind: 'recap', m, added: (layer && layer.kind === 'recap' && layer.m === m && layer.added) || {} };
    if (m === recapMonth() && settings.recapSeen !== m) { settings.recapSeen = m; persist(); }
    const diff = r.prevSpend > 0 ? Math.round((r.spend - r.prevSpend) / r.prevSpend * 100) : null;
    const prevName = MONTHS[Number(r.prev.slice(5)) - 1];
    const kept = r.income - r.spend;
    const maxT = Math.max(1, ...r.top.map(x => x.total));
    const ins = (settings.recapInsight || {})[m];
    $('#layer').innerHTML = `<div class="overlay" style="gap:16px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">${esc(monthLabel(m))} recap</h1><span style="width:44px"></span></div>
      <div class="card" style="padding:18px">
        <div class="small muted">You spent</div>
        <div class="num" style="font-size:38px;font-weight:500;letter-spacing:-1px;margin-top:2px;color:var(--bright)">${money(r.spend)}</div>
        <div class="small" style="margin-top:4px;color:${diff == null ? 'var(--muted)' : diff > 0 ? 'var(--warn)' : 'var(--good)'}">${diff == null ? `Nothing logged in ${prevName} to compare with` : diff === 0 ? `About the same as ${prevName}` : `${Math.abs(diff)}% ${diff > 0 ? 'more' : 'less'} than ${prevName} (${money(r.prevSpend)})`}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;border-top:1px solid var(--line2);padding-top:12px">
          <div><div class="small muted">Earned</div><div class="num" style="color:var(--good);font-size:17px;margin-top:2px">${money(r.income)}</div></div>
          <div><div class="small muted">${kept >= 0 ? 'Kept' : 'Spent beyond earnings'}</div><div class="num" style="font-size:17px;margin-top:2px;color:${kept >= 0 ? 'var(--text)' : 'var(--bad)'}">${money(Math.abs(kept))}</div></div>
        </div>
      </div>
      <div id="recapInsight">${insightHtml(ins)}</div>
      <div><h2>Where it went</h2>
        ${r.top.length ? `<div class="col" style="gap:12px;margin-top:10px">${r.top.map(x => `<div><div class="between" style="font-size:14px"><span class="row" style="gap:8px"><span class="dot" style="background:${x.color}"></span>${esc(x.label)}</span><span class="num">${money(x.total)}</span></div><div class="bar" style="margin-top:6px"><i style="width:${x.total / maxT * 100}%;background:${x.color}"></i></div></div>`).join('')}</div>` : '<div class="small muted" style="margin-top:8px">No spending logged.</div>'}</div>
      ${leftOutHtml(m)}
      <div><h2>Worth a look</h2>
        ${r.look.length ? `<div class="list" style="margin-top:10px">${r.look.map(x => `<div class="item small" style="line-height:1.45"><span style="color:var(--warn)">•</span><span class="grow" style="white-space:normal">${esc(x)}</span></div>`).join('')}</div>` : '<div class="card small muted" style="margin-top:10px">Nothing needs your attention.</div>'}</div>
      <div style="flex:1"></div>
      <button class="btn" data-act="close">Done</button>
    </div>`;
    if (!ins && geminiOn() && settings.aiRecap !== false && r.count) fetchInsight(r);
  }
  async function fetchInsight(r) {
    const box = $('#recapInsight'); if (box) box.innerHTML = '<div class="small muted">✨ Asking Gemini for a one-line summary…</div>';
    // only totals go to Gemini: no names, notes or individual entries
    const payload = { month: monthLabel(r.m), currencySymbol: curSym(HOME()).trim(), spent: Math.round(r.spend), previousMonthSpent: Math.round(r.prevSpend), earned: Math.round(r.income), topBuckets: r.top.map(x => ({ bucket: x.label, spent: Math.round(x.total) })), overLimit: r.over };
    let j = null; try { j = await aiRequest({ recap: payload }, 20000); } catch (_) {}
    const ok = j && j.ok && j.insight;
    if (ok) { const keep = Object.entries(settings.recapInsight || {}).slice(-5); settings.recapInsight = Object.fromEntries(keep.concat([[r.m, j.insight]])); persist(); }
    const b2 = $('#recapInsight'); if (b2 && layer && layer.kind === 'recap' && layer.m === r.m) b2.innerHTML = insightHtml(ok ? j.insight : '');
  }

  /* ================= activity ================= */
  /* 1.21: Activity over a range of dates, and exporting what you see */
  let actList = null;
  const dShort = ds => fromYmd(ds).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: ds.slice(0, 4) === todayYmd().slice(0, 4) ? undefined : 'numeric' });
  function actRange() {
    const r = ui.actRange; if (!r || ui.actMode === 'calendar') return null; const t = todayYmd();
    if (r === '3m') return { from: shiftMonth(t.slice(0, 7), -2) + '-01', to: t, label: 'Last 3 months', k: '3m' };
    if (r === 'year') return { from: t.slice(0, 4) + '-01-01', to: t, label: 'This year', k: 'year' };
    if (r.from && r.to) { const [a, b] = r.from <= r.to ? [r.from, r.to] : [r.to, r.from]; return { from: a, to: b, label: a === b ? dShort(a) : `${dShort(a)} – ${dShort(b)}`, k: 'custom' }; }
    return null;
  }
  function openRange() {
    const rg = actRange(), k = rg ? rg.k : 'month', t = todayYmd();
    const opt = (v, l, sub) => `<button class="radio ${k === v ? 'on' : ''}" role="radio" aria-checked="${k === v}" data-act="rangepick" data-v="${v}"><span class="o"></span><span><span style="display:block;font-weight:600">${l}</span>${sub ? `<span class="small muted" style="display:block;margin-top:2px">${sub}</span>` : ''}</span></button>`;
    showSheet(`<div class="grab"></div>
      <div class="between"><h1 style="font-size:17px">Show entries from</h1><button class="iconbtn" style="border:0;background:none" data-act="closepicker" aria-label="Close">${ICON.x}</button></div>
      <div class="list" role="radiogroup">${opt('month', 'One month', 'Use the arrows to move between months')}${opt('3m', 'Last 3 months', `${dShort(shiftMonth(t.slice(0, 7), -2) + '-01')} to today`)}${opt('year', 'This year', `1 Jan to today`)}${opt('custom', 'Pick dates', '')}</div>
      <div class="list" id="rangeCustom" style="${k === 'custom' ? '' : 'display:none'}"><div class="field"><label for="rg_from">From</label><input type="date" id="rg_from" max="${t}" value="${esc(rg && rg.k === 'custom' ? rg.from : ui.month + '-01')}"></div><div class="field"><label for="rg_to">To</label><input type="date" id="rg_to" max="${t}" value="${esc(rg && rg.k === 'custom' ? rg.to : t)}"></div></div>
      <button class="btn" data-act="rangeok">Show</button>`);
  }
  function openExport() {
    const a = actList; if (!a || !a.list.length) { snack('Nothing to export here', 'warn'); return; }
    const ic = t => `<span style="width:40px;height:40px;border-radius:12px;background:#24272B;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:var(--bright);flex-shrink:0">${t}</span>`;
    showSheet(`<div class="grab"></div>
      <div class="between"><h1 style="font-size:17px">Export ${esc(a.label)}</h1><button class="iconbtn" style="border:0;background:none" data-act="closepicker" aria-label="Close">${ICON.x}</button></div>
      <div class="small muted" style="margin-top:-4px">${a.list.length} entr${a.list.length === 1 ? 'y' : 'ies'}: exactly what Activity is showing.</div>
      <div class="list"><button class="item" data-act="exppdf" style="gap:12px">${ic('PDF')}<span class="grow"><span style="display:block;font-size:15px">PDF summary</span><span class="small muted">Totals, buckets, budgets and the biggest spends, then every entry</span></span></button>
        <button class="item" data-act="expcsv" style="gap:12px">${ic('CSV')}<span class="grow"><span style="display:block;font-size:15px">Spreadsheet</span><span class="small muted">Every entry, for Excel, Numbers or Google Sheets</span></span></button></div>`);
  }
  // 1.21: a PDF summary, drawn on the phone (pages are pictures, so every currency sign shows), nothing sent anywhere
  async function exportPdf() {
    const a = actList; if (!a || !a.list.length) return false;
    const L = a.list.slice().sort((x, y) => x.date.localeCompare(y.date) || (x.createdAt || 0) - (y.createdAt || 0));
    let spent = 0, earned = 0, inv = 0; const byB = {};
    for (const e of L) { const f = effect(e); spent += f.spend; earned += f.income; inv += f.invest; if (f.spend) byB[e.bucket || 'misc'] = (byB[e.bucket || 'misc'] || 0) + f.spend; }
    const o = MB(), net = earned - spent - inv; // 1.23: always, however you budget
    const bRows = Object.entries(byB).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]), bTot = bRows.reduce((t, [, v]) => t + v, 0);
    const big = L.filter(e => effect(e).spend > 0).sort((x, y) => effect(y).spend - effect(x).spend).slice(0, 5);
    const W = 1190, H = 1684, M = 84, FONT = '-apple-system, "SF Pro Text", "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';
    // 1.22: one page canvas, reused: each page is drawn, turned into a JPEG and cleared before the next, so a year doesn't hold every page at once.
    // A first quick pass that draws nothing counts the pages for "Page i of n".
    const jpgs = []; let cv = null, g, y = 0, dry = true, nPages = 0;
    const NOOP = () => {}, STUB = { fillRect: NOOP, fillText: NOOP, beginPath: NOOP, arc: NOOP, fill: NOOP, rect: NOOP, roundRect: NOOP, measureText: () => ({ width: 0 }) };
    const endPage = () => {
      g.font = `400 18px ${FONT}`; g.fillStyle = '#9AA0A6'; g.textAlign = 'left'; g.fillText(`Made with Sterling on ${dShort(todayYmd())}`, M, H - 50); g.textAlign = 'right'; g.fillText(`Page ${jpgs.length + 1} of ${nPages}`, W - M, H - 50); g.textAlign = 'left';
      const bin = atob(cv.toDataURL('image/jpeg', 0.86).split(',')[1]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); jpgs.push(u);
    };
    const newPage = () => {
      if (dry) { g = STUB; nPages++; y = M; return; }
      if (cv) endPage(); else { cv = document.createElement('canvas'); cv.width = W; cv.height = H; g = cv.getContext('2d'); }
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic'; y = M;
    };
    const font = (px, w) => { g.font = `${w || 400} ${px}px ${FONT}`; };
    const fit = (t, max) => { t = String(t || ''); if (g.measureText(t).width <= max) return t; while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; };
    const text = (t, x, yy, px, col, w, align, max) => { font(px, w); g.fillStyle = col || '#16181B'; g.textAlign = align || 'left'; g.fillText(max ? fit(t, max) : String(t), x, yy); g.textAlign = 'left'; };
    const room = h => { if (y + h > H - M - 30) { newPage(); return true; } return false; };
    const heading = t => { room(110); y += 36; text(t, M, y, 30, '#16181B', 700); y += 22; g.fillStyle = '#E3E5E8'; g.fillRect(M, y, W - 2 * M, 2); y += 30; };
    const sgn = e => (['income', 'refund', 'repaid_to_me', 'borrowed'].includes(e.type) ? '+' : '−') + money(e.amount).replace('−', '');
    const draw = () => {
    newPage();
    text('STERLING · SUMMARY', M, y + 6, 20, '#80868E', 600); y += 64;
    text(a.label === 'search' ? 'Search results' : a.label, M, y, 52, '#16181B', 700); y += 46;
    const span = a.from && a.to ? (a.from === a.to ? dShort(a.from) : `${dShort(a.from)} – ${dShort(a.to)}`) : '';
    const fl = { spend: 'Spending only', income: 'Income only', loans: 'Loans only', invest: 'Investments only' }[a.filter] || '';
    text([span, `${L.length} entr${L.length === 1 ? 'y' : 'ies'}`, fl, 'in ' + HOME()].filter(Boolean).join('  ·  '), M, y, 24, '#5E636A'); y += 56;
    // totals
    const boxes = [['Spent', money(spent)], ['Earned', money(earned)], ['Invested', money(inv)], ['Net', (net < 0 ? '−' : '') + money(Math.abs(net))]];
    const bw = (W - 2 * M - 3 * 20) / 4;
    boxes.forEach(([l, v], i) => { const x = M + i * (bw + 20); g.fillStyle = '#F3F4F6'; g.beginPath(); g.roundRect ? g.roundRect(x, y, bw, 128, 18) : g.rect(x, y, bw, 128); g.fill(); text(l, x + 22, y + 44, 22, '#5E636A', 500); text(v, x + 22, y + 98, 36, l === 'Net' && net < 0 ? '#B3261E' : '#16181B', 700, 'left', bw - 40); });
    y += 128 + 26; text(`Net = earned − spent${inv ? ' − invested' : ''}. Loans and money you moved between accounts aren’t counted.`, M, y, 20, '#80868E'); y += 10;
    if (bRows.length) {
      heading('Spending by bucket');
      for (const [id, v] of bRows) {
        room(58); const bi = bucketInfo(id), pct = bTot ? v / bTot : 0;
        g.fillStyle = bi.color; g.beginPath(); g.arc(M + 10, y - 9, 9, 0, 7); g.fill();
        text(bi.label, M + 34, y, 26, '#16181B', 500, 'left', 300);
        g.fillStyle = '#ECEEF0'; g.fillRect(M + 350, y - 20, 420, 14); g.fillStyle = bi.color; g.fillRect(M + 350, y - 20, Math.max(3, 420 * pct), 14);
        text(Math.round(pct * 100) + '%', M + 800, y, 24, '#5E636A', 500); text(money(v), W - M, y, 26, '#16181B', 600, 'right'); y += 58;
      }
    }
    // budgets: when this is one calendar month
    const bud = settings.budgets || {}, withB = BUCKETS.filter(b => Number(bud[b.id]) > 0);
    if (a.month && (o.amount > 0 || withB.length)) {
      heading(`Budgets for ${monthLabel(a.month)}`);
      const line = (label, sp, lim, col) => { room(92); const over = sp > lim, x0 = M + (col ? 34 : 0);
        if (col) { g.fillStyle = col; g.beginPath(); g.arc(M + 10, y - 9, 9, 0, 7); g.fill(); }
        text(label, x0, y, 26, '#16181B', 500, 'left', 420); text(over ? `${money(sp - lim)} over` : `${money(lim - sp)} left`, W - M, y, 24, over ? '#B3261E' : '#16181B', 600, 'right');
        y += 22; g.fillStyle = '#ECEEF0'; g.fillRect(x0, y, W - M - x0 - 300, 12); g.fillStyle = over ? '#B3261E' : sp >= lim * 0.9 ? '#C77700' : (col || '#5E636A'); g.fillRect(x0, y, Math.max(3, (W - M - x0 - 300) * Math.min(1, sp / lim)), 12);
        text(`${money(sp)} of ${money(lim)}`, W - M, y + 12, 22, '#5E636A', 400, 'right'); y += 70; };
      if (o.amount > 0) line('Monthly budget', budgetParts(a.month).counted, o.amount, null);
      const mb = spendByBucket(e => e.date.slice(0, 7) === a.month);
      for (const b of withB) line(b.label, mb[b.id] ? mb[b.id].total : 0, Number(bud[b.id]), b.color);
    }
    if (big.length) {
      heading('Biggest spends');
      for (const e of big) { room(52); text(dShort(e.date), M, y, 22, '#5E636A', 400, 'left', 150); text(e.title || bucketInfo(e.bucket).label, M + 170, y, 26, '#16181B', 500, 'left', 560); text(bucketInfo(e.bucket).label, M + 750, y, 22, '#5E636A', 400, 'left', 160); text(money(effect(e).spend), W - M, y, 26, '#16181B', 600, 'right'); y += 52; }
    }
    room(250); heading('Every entry');
    const head = () => { text('Date', M, y, 20, '#80868E', 600); text('What', M + 170, y, 20, '#80868E', 600); text('Bucket', M + 750, y, 20, '#80868E', 600); text('Amount', W - M, y, 20, '#80868E', 600, 'right'); y += 40; };
    head();
    for (const e of L) {
      if (room(46)) head();
      const tt = e.title || e.person || bucketInfo(e.bucket).label, inn = sgn(e).startsWith('+');
      text(dShort(e.date), M, y, 22, '#5E636A', 400, 'left', 150); text(tt + (e.person && e.title ? ' · ' + e.person : ''), M + 170, y, 24, '#16181B', 400, 'left', 560);
      text(e.type === 'expense' || e.type === 'refund' ? bucketInfo(e.bucket).label : TYPES[e.type] ? TYPES[e.type].label : '', M + 750, y, 22, '#5E636A', 400, 'left', 170);
      text(sgn(e), W - M, y, 24, inn ? '#1E7A4C' : '#16181B', 500, 'right'); y += 46;
      g.fillStyle = '#F0F1F3'; g.fillRect(M, y - 30, W - 2 * M, 1);
    }
    };
    draw(); dry = false; draw(); endPage(); cv.width = cv.height = 0;
    // pages as JPEG pictures inside a plain PDF
    const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n${body}\nendobj\n`); };
    const PW = 595.28, PH = 841.89, n = jpgs.length;
    put('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${jpgs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${n} >>`);
    jpgs.forEach((j, i) => {
      const P = 3 + i * 3, C = P + 1, I = P + 2, cs = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
      obj(P, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${I} 0 R >> >> /Contents ${C} 0 R >>`);
      obj(C, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
      offs[I] = len; put(`${I} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`); put(j); put('\nendstream\nendobj\n');
    });
    const N = 2 + n * 3, xref = len;
    put(`xref\n0 ${N + 1}\n0000000000 65535 f \n` + Array.from({ length: N }, (_, i) => String(offs[i + 1]).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${N + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const name = `Sterling ${String(a.label === 'search' ? 'search' : a.label).replace(/[\\/:*?"<>|]/g, '-')}.pdf`;
    return shareOrDownload(name, new Blob(parts, { type: 'application/pdf' }), 'application/pdf');
  }
  // a spreadsheet of exactly what Activity is showing, in your home money
  function exportCsv() {
    const a = actList; if (!a || !a.list.length) { snack('Nothing to export here', 'warn'); return; }
    const cell = (v, num) => { let x = v == null ? '' : String(v); if (!num && /^[=+\-@\t\r]/.test(x)) x = "'" + x; return /[",\n\r]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const rows = [['Date', 'Type', 'Bucket', 'Sub-bucket', 'Title', `Amount (${HOME()})`, 'Paid in', 'Amount paid', 'Person', 'Trip', 'Note']];
    for (const e of a.list.slice().sort((x, y) => x.date.localeCompare(y.date))) {
      const tr = e.trip ? tripById(e.trip) : null;
      rows.push([e.date, TYPES[e.type] ? TYPES[e.type].label : e.type, bucketInfo(e.bucket).label, e.sub || '', e.title || '', (['refund', 'income', 'repaid_to_me', 'borrowed'].includes(e.type) ? 1 : -1) * e.amount, e.currency || HOME(), e.origAmount || '', e.person || '', tr ? tr.name || tr.country : '', e.note || '']);
    }
    const csv = '\ufeff' + rows.map(r => r.map((v, i) => cell(v, i === 5 || i === 7)).join(',')).join('\r\n');
    const name = `Sterling ${String(a.label).replace(/[\\/:*?"<>|]/g, '-')}.csv`;
    return shareOrDownload(name, csv, 'text/csv');
  }
  const FILTERS = { all: () => true, spend: e => e.type === 'expense' || e.type === 'refund', income: e => e.type === 'income', loans: e => LOAN_TYPES.includes(e.type), invest: e => e.type === 'investment' };
  function searchHit(e, q) {
    const b = bucketInfo(e.bucket);
    return [e.title, e.note, e.raw, e.sub, e.person, b && b.label, TYPES[e.type] && TYPES[e.type].label, String(e.amount)].some(x => x && String(x).toLowerCase().includes(q));
  }
  function viewActivity() {
    const m = ui.month;
    const q = String(ui.actQ || '').trim().toLowerCase();
    // a search looks across every month; otherwise show the chosen month
    const trip = ui.actTrip ? tripById(ui.actTrip) : null; if (ui.actTrip && !trip) ui.actTrip = null;
    const rg = actRange();
    const inMonth = entries.filter(e => (trip ? e.trip === trip.id && (!q || searchHit(e, q)) : q ? searchHit(e, q) : rg ? e.date >= rg.from && e.date <= rg.to : e.date.slice(0, 7) === m) && FILTERS[ui.actFilter](e));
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
        cells += `<button data-act="day" data-d="${ds}" class="${ds === t ? 'today' : ''} ${ds === ui.actDay ? 'sel' : ''} ${ds > t ? 'future' : ''}"><span class="d">${d}</span><span class="v num"${v < 0 ? ' style="color:var(--good)"' : ''}>${v ? (v < 0 ? '+' + kfmt(-v) : kfmt(v)) : '&nbsp;'}</span></button>`;
      }
      cal = `<div class="card" style="padding:12px"><div class="cal">${cells}</div></div>`;
    }

    const chips = [['all', 'All'], ['spend', 'Spend'], ['income', 'Income'], ['loans', 'Loans'], ['invest', 'Invest']].map(([k, l]) => `<button class="${ui.actFilter === k ? 'on' : ''}" data-act="filter" data-f="${k}">${l}</button>`).join('');
    // 1.22: a big list (a search's first letter, a year) draws whole days up to about 200 rows; "Show more" draws the next ones
    const limKey = [q, ui.actTrip, rg ? rg.from + rg.to : '', ui.actFilter, ui.actDay, m].join('|');
    if (ui.actLimKey !== limKey) { ui.actLimKey = limKey; ui.actLimit = 200; }
    let drawn = 0;
    const days = Object.keys(groups).filter(d => { if (drawn >= ui.actLimit) return false; drawn += groups[d].length; return true; });
    const body = days.map(d => {
      const sp = groups[d].reduce((s, e) => s + effect(e).spend, 0);
      return `<div class="between cap" style="margin-top:4px"><span>${esc(dayLabel(d))}</span><span class="num" style="letter-spacing:0">${dayTot(sp)}</span></div><div class="list">${groups[d].map(entryRow).join('')}</div>`;
    }).join('') + (list.length > drawn ? `<button class="btn ghost" data-act="actmore" style="margin-top:4px">Show more · ${(list.length - drawn).toLocaleString('en-IN')} left</button>` : '');

    actList = { list, label: q ? 'search' : trip ? (trip.name || trip.country) : rg ? rg.label : monthLabel(m), month: !q && !trip && !rg && !ui.actDay ? m : null, from: !q && !trip ? (ui.actDay || (rg ? rg.from : m + '-01')) : null, to: !q && !trip ? (ui.actDay || (rg ? rg.to : (isCurrent ? todayYmd() : `${m}-${String(daysIn(m)).padStart(2, '0')}`))) : null, filter: ui.actFilter };
    return `<div class="col">
      <div class="between"><div class="row" style="gap:14px;align-items:baseline"><h1>Activity</h1>${ui.actMode === 'calendar' ? '' : '<button class="minilink" data-act="selon">Select</button>'}</div>${gearBtn()}</div>
      <div class="seg" ><button class="${ui.actMode === 'list' ? 'on' : ''}" data-act="actmode" data-m="list">List</button><button class="${ui.actMode === 'calendar' ? 'on' : ''}" data-act="actmode" data-m="calendar">Calendar</button></div>
      <div class="row" style="gap:8px;justify-content:center">${rg && !q && !trip ? `<button class="pill rangepill" data-act="actrange" aria-label="Dates: ${esc(rg.label)}. Change">${ICON.cal}<span>${esc(rg.label)}</span></button><button class="iconbtn" data-act="actrangex" aria-label="Back to one month">${ICON.x}</button>` : `${monthPill('month', 'act', monthLabel(m), !isCurrent)}${ui.actMode === 'calendar' ? '' : `<button class="iconbtn" data-act="actrange" aria-label="Pick dates">${ICON.cal}</button>`}`}</div>
      <div class="srch"><input class="setin" id="actSearch" type="search" placeholder="Search: Swiggy, Mom, Ladakh…" value="${esc(ui.actQ || '')}" autocomplete="off" autocorrect="off">${(() => { const n = binList().length; return `<button class="binb" data-act="binopen" aria-label="Recently deleted${n ? ', ' + n + ' entr' + (n === 1 ? 'y' : 'ies') : ''}">${ICON.bin}${n ? `<span class="n" id="binN">${n > 99 ? '99+' : n}</span>` : ''}</button>`; })()}</div>
      ${q ? (() => { const tot = list.reduce((a, e) => a + effect(e).spend, 0); const inc = list.reduce((a, e) => a + effect(e).income, 0); return `<div class="card between small" style="padding:12px 14px"><span>${list.length} entr${list.length === 1 ? 'y' : 'ies'} · all time</span><span class="num">${tot ? 'Spent ' + money(tot) : ''}${tot && inc ? ' · ' : ''}${inc ? 'Earned ' + money(inc) : ''}</span></div>`; })() : cal}
      ${trip ? `<div class="row" style="gap:10px;flex-wrap:wrap"><button class="pill" data-act="tripclear" style="border-color:#2C3E52;color:#9CC3E8;background:#111A24;min-height:34px;display:inline-flex;align-items:center;gap:8px" aria-label="Stop showing only this trip">✈ ${esc(trip.name || trip.country)} <span aria-hidden="true">✕</span></button><span class="small muted">${list.length} entr${list.length === 1 ? 'y' : 'ies'} · ${money(list.reduce((a, e) => a + effect(e).spend, 0))}</span></div>` : ''}
      <div class="types">${chips}</div>
      ${list.length && ui.actMode !== 'calendar' ? (() => { const sp = list.reduce((a, e) => a + effect(e).spend, 0); return `<div class="between small" id="actSum"><span class="muted">${q ? '' : `${list.length} entr${list.length === 1 ? 'y' : 'ies'}${sp ? ' · spent ' + money(sp) : ''}`}</span><button class="minilink" data-act="export" style="display:inline-flex;align-items:center;gap:6px">Export</button></div>`; })() : ''}
      ${ui.actDay ? `<div class="between small"><span class="muted">Showing ${esc(dayLabel(ui.actDay))}</span><button class="link" data-act="day" data-d="">Show whole month</button></div>` : ''}
      ${body || '<div class="card empty">Nothing here yet.</div>'}
    </div>`;
  }

  /* ================= stats ================= */
  /* ================= 1.21: bills you pay again and again, and "at this rate" ================= */
  // settings.bills: [{ id, name, amount, bucket, sub, type: 'expense'|'investment', day, every: 1|3|12, start: 'YYYY-MM', auto, about, at }]
  // A bill counts as logged for a month when an entry in that month carries its billId. Skipped months: settings.billSkips[id] = ['YYYY-MM'].
  const BILL_EVERY = { 1: 'Every month', 3: 'Every 3 months', 12: 'Every year' };
  const billsAll = () => Array.isArray(settings.bills) ? settings.bills : [];
  const ordN = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
  // said with Speak: "Netflix 649 every month", "rent 18000 on the 1st of every month", "SIP 5000 har mahine", "insurance 12000 every year"
  const BILL_RX = [[3, /\b(?:every|each)\s+(?:3|three)\s+months?\b|\bquarterly\b|\bevery\s+quarter\b|\bhar\s+teen\s+mahine\b/i],
    [12, /\b(?:every|each|per)\s+year\b|\byearly\b|\bannually\b|\bhar\s+saal\b/i],
    [1, /\b(?:every|each|per)\s+month\b|\bmonthly\b|\ba\s+month\b|\bhar\s+mahin[ae]\b|\bmahine\s+ka\b/i]];
  // 1.22: "a month ago/back", "twice a month", "for a month" aren't something you pay every month
  const NOT_BILL = /\b(?:twice|thrice|once|for)\s+a\s+month\b|\ba\s+month\s+(?:ago|back|before|earlier)\b/gi;
  function billWords(text) {
    const t = String(text || ''); const hit = BILL_RX.find(([, rx]) => rx.test(t.replace(NOT_BILL, ' '))); if (!hit) return null;
    const dm = t.match(/\b(?:on|by)\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i) || t.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/i);
    const day = dm && Number(dm[1]) >= 1 && Number(dm[1]) <= 31 ? Number(dm[1]) : /\blast\s+day\b/i.test(t) ? 31 : null;
    return { every: hit[0], day };
  }
  function stripBillWords(title) {
    let x = String(title || '');
    for (const [, rx] of BILL_RX) x = x.replace(new RegExp(rx.source, 'gi'), ' ');
    x = x.replace(/\b(?:of\s+every|due|on\s+the\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th))\b/gi, ' ').replace(/\b(?:months?|years?|(?:teen\s+)?mahin[ae]|saal)\s*$/i, '').replace(/\s+/g, ' ').trim();
    return x ? x.charAt(0).toUpperCase() + x.slice(1) : '';
  }
  // the box on the check card (and under a row of a list): add it to your bills, or just log this one
  function billAskBox(d, i, name) {
    const ba = d && d.billAsk; if (!ba || d.off || d.ph || !(d.type === 'expense' || d.type === 'investment')) return '';
    const day = ba.day || Number(String(d.date || todayYmd()).slice(8)), have = billsAll().find(b => b.name.toLowerCase() === String(d.title || '').toLowerCase());
    const when = (ba.every === 1 ? 'every month' : ba.every === 3 ? 'every 3 months' : 'every year') + ' on the ' + (day >= 31 ? 'last day' : ordN(day));
    // 1.22: that bill is already logged for this month: say so, rather than offer to mark it (saving adds a second entry)
    const dm = String(d.date || todayYmd()).slice(0, 7);
    if (have && billEntry(have, dm)) return `<div class="askbox billask" role="group" aria-label="Already logged">${name ? `<div class="small" style="color:#C9BFA6;margin-bottom:2px">${esc(name)}</div>` : ''}<div class="q">${esc(have.name)} is already logged for ${MONTHS[Number(dm.slice(5)) - 1]}</div><div class="small muted" style="line-height:1.5">Saving this adds a second entry.</div></div>`;
    const opt = (v, b, sub) => `<button class="askopt${(ba.on ? '1' : '0') === v ? ' on' : ''}" data-act="billask" data-i="${i}" data-v="${v}" aria-pressed="${(ba.on ? '1' : '0') === v}"><b>${b}</b><span>${sub}</span></button>`;
    return `<div class="askbox billask" role="group" aria-label="Add it to your bills?">${name ? `<div class="small" style="color:#C9BFA6;margin-bottom:2px">${esc(name)}</div>` : ''}<div class="q">${have ? `This month’s ${esc(have.name)}?` : 'Add it to your bills?'}</div>
      ${have ? opt('1', 'Yes, it’s this month’s', 'Marked as logged in Stats → Bills') : opt('1', 'Yes, add it to my bills', `Sterling reminds you ${when}`)}${opt('0', 'Just log this one', 'Nothing else changes')}</div>`;
  }
  // saving a draft that was said as a bill: add the bill (or mark an existing one as this month's), linked to the entry
  let madeBills = [];
  function dropBills(ids) { if (ids && ids.length) { settings.bills = billsAll().filter(b => !ids.includes(b.id)); touchSetup(); } }
  function billFromDraft(d, e) {
    const ba = d.billAsk; if (!ba || !ba.on || !(e.amount > 0) || !(e.type === 'expense' || e.type === 'investment')) return;
    const m = e.date.slice(0, 7), name = String(e.title || '').trim() || bucketInfo(e.bucket).label;
    const have = billsAll().find(b => b.name.toLowerCase() === name.toLowerCase());
    if (have) { if (!billEntry(have, m)) e.billId = have.id; return; }
    const b = { id: 'b' + uid().slice(-10), name: name.slice(0, 60), amount: e.amount, type: e.type, bucket: e.type === 'investment' ? 'investments' : e.bucket, sub: e.sub || null, day: ba.day || Number(e.date.slice(8)), every: ba.every, start: m, auto: false, about: false, at: Date.now() };
    settings.bills = billsAll().concat([b]); touchSetup(); e.billId = b.id; madeBills.push(b.id);
  }
  // 1.22: read back an amount typed (or filled in) the home money's way: Indonesia and Vietnam write Rp150.000 with a "." between thousands
  function amtIn(v) { return numIn(v); } // 1.22: g3's numIn already reads Rp150.000 / 1.500.000 ₫ the home money's way
  const daysIn = m => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
  const monthsApart = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  function billDue(b, m) {
    const k = monthsApart(b.start || m, m); if (k < 0 || k % (b.every || 1)) return null;
    return `${m}-${String(Math.min(b.day || 1, daysIn(m))).padStart(2, '0')}`;
  }
  function billNext(b) { const m = todayYmd().slice(0, 7); for (let i = 0; i < 13; i++) { const mm = shiftMonth(m, i); const d = billDue(b, mm); if (d && (i || billState(b, mm) !== 'paid')) return d; } return null; }
  // 1.22: an entry logged for month m (id bill_<id>_<m>) and later moved to another month still counts for m when that other
  // month is already paid by another entry or isn't a bill month (paid early); otherwise it counts as the month it was moved to
  const billKey = (b, m) => `bill_${b.id}_${m}`.slice(0, 60);
  function billEntry(b, m) {
    const own = entries.filter(e => e.billId === b.id);
    return own.find(e => e.date.slice(0, 7) === m) || own.find(e => { const dm = e.date.slice(0, 7); return e.id === billKey(b, m) && (!billDue(b, dm) || own.some(x => x !== e && x.date.slice(0, 7) === dm)); });
  }
  const billSkipped = (b, m) => ((settings.billSkips || {})[b.id] || []).includes(m);
  function billState(b, m) {
    m = m || todayYmd().slice(0, 7);
    const due = billDue(b, m); if (!due) return 'none';
    if (billEntry(b, m)) return 'paid'; if (billSkipped(b, m)) return 'skipped';
    const t = todayYmd(); return due < t ? 'late' : due === t ? 'today' : 'soon';
  }
  const billOpen = st => st === 'soon' || st === 'today' || st === 'late';
  // 1.22: last month's bill that fell due (after it was added) and was neither logged nor skipped is still waiting on the 1st
  function billLateMonth(b) {
    const p = shiftMonth(todayYmd().slice(0, 7), -1), due = billDue(b, p);
    return due && !billEntry(b, p) && !billSkipped(b, p) && !(b.at && ymd(new Date(b.at)) > due) ? p : null;
  }
  const billMonth = b => billLateMonth(b) || todayYmd().slice(0, 7);
  const billSkipLabel = m => m === todayYmd().slice(0, 7) ? '' : 'Skip ' + MONTHS[Number(m.slice(5)) - 1];
  const billsDueNow = () => billsAll().filter(b => { if (billLateMonth(b)) return true; const s = billState(b); return s === 'today' || s === 'late'; });
  const billAmt = b => (b.about ? '~' : '') + money(b.amount);
  const billDay = ds => { const d = fromYmd(ds); return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); };
  function billWhen(b) {
    const m = billMonth(b), s = billState(b, m), e = billEntry(b, m);
    if (s === 'paid') return `Logged · ${esc(billDay(e.date))}`;
    if (s === 'skipped') return 'Skipped this month';
    if (s === 'today') return '<span style="color:var(--warn)">Due today</span>';
    if (s === 'late') return `<span style="color:var(--warn)">Was due ${esc(billDay(billDue(b, m)))}</span>`;
    const n = billNext(b); return n ? esc(billDay(n)) : '';
  }
  // 1.22: a bill left in a bucket that was deleted logs into where that bucket's things went
  const billBucket = b => bucketById(b.bucket) || !(settings.redirects || {})[b.bucket] || !bucketById(settings.redirects[b.bucket]) ? b.bucket : settings.redirects[b.bucket];
  // logging it makes an ordinary entry (same id on both phones, so it's never there twice)
  function logBill(b, quiet, m, amt) {
    m = m || todayYmd().slice(0, 7); const due = billDue(b, m) || todayYmd(), date = due < todayYmd() ? due : todayYmd();
    const old = billEntry(b, m); if (old) return old;
    // 1.22: never write over an entry that was moved to another month; the same next id on both phones, so still never doubled
    let id = billKey(b, m); for (let k = 2; entries.some(x => x.id === id); k++) id = billKey(b, m).slice(0, 56) + '_' + k;
    const e = { id, date, type: b.type === 'investment' ? 'investment' : 'expense', amount: amt > 0 ? amt : b.amount, currency: HOME(), origAmount: null, rate: null,
      trip: null, bucket: b.type === 'investment' ? 'investments' : billBucket(b), sub: billBucket(b) === b.bucket ? b.sub || null : null, person: null, title: b.name, note: '', raw: '', createdAt: Date.now(), billId: b.id };
    upsert(e);
    if (settings.billSkips && settings.billSkips[b.id]) settings.billSkips[b.id] = settings.billSkips[b.id].filter(x => x !== m);
    persist(); if (!quiet) sync(false);
    return e;
  }
  // "Log it for me": on or after the day, once per month, only from the month the bill was added
  function autoBills() {
    const m = todayYmd().slice(0, 7), done = [];
    for (const b of billsAll()) if (b.auto) {
      const p = billLateMonth(b); if (p) done.push(logBill(b, true, p) && b); // 1.22: last month's, if it was missed
      if (billOpen(billState(b, m)) && billState(b, m) !== 'soon' && (!b.at || ymd(new Date(b.at)) <= billDue(b, m))) done.push(logBill(b, true) && b);
    }
    if (done.length) { persist(); sync(false); toast(done.length === 1 ? `Logged ${done[0].name}, ${money(done[0].amount)}, for you` : `Logged ${done.length} bills for you`); }
    return done.length;
  }
  function saveBills(list) { settings.bills = list; touchSetup(); persist(); sync(false); }
  // 1.22: deleting what "Log it for me" logged counts that month as handled (a skip, which syncs), so it isn't logged again
  function billDelMarks(ids) {
    const m0 = todayYmd().slice(0, 7), out = [];
    for (const b of billsAll()) if (b.auto) for (const m of [m0, shiftMonth(m0, -1)]) { const e = billEntry(b, m); if (e && ids.includes(e.id)) out.push([b, m]); }
    return out;
  }
  function billMarkSkips(marks, on) {
    if (on) marks = marks.filter(([b, m]) => !billEntry(b, m) && !billSkipped(b, m)); if (!marks.length) return marks;
    const sk = settings.billSkips = Object.assign({}, settings.billSkips);
    for (const [b, m] of marks) sk[b.id] = on ? [...new Set((sk[b.id] || []).concat([m]))].slice(-24) : (sk[b.id] || []).filter(x => x !== m);
    touchSetup(); return marks;
  }

  // the same amount at about the same time of the month, three months running: worth offering as a bill
  function spottedBills() {
    const spotKey = t => String(t || '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const m = todayYmd().slice(0, 7), since = shiftMonth(m, -3), have = new Set(billsAll().map(b => spotKey(b.name))), no = new Set(settings.billNo || []); // 1.22: the same key as the titles ("Cult.fit" = "cult fit")
    const by = {};
    for (const e of entries) {
      if (e.type !== 'expense' || e.billId || e.date.slice(0, 7) < since || e.date.slice(0, 7) > m) continue;
      const k = spotKey(e.title); if (!k || k.length < 3) continue;
      (by[k] = by[k] || []).push(e);
    }
    const out = [];
    for (const [k, list] of Object.entries(by)) {
      if (have.has(k) || no.has(k)) continue;
      const months = [...new Set(list.map(e => e.date.slice(0, 7)))]; if (months.length < 3) continue;
      const amts = list.map(e => e.amount).sort((a, b) => a - b), mid = amts[Math.floor(amts.length / 2)];
      if (amts.some(a => Math.abs(a - mid) > mid * 0.1) || list.length > months.length + 1) continue;
      const days = list.map(e => Number(e.date.slice(8))); if (Math.max(...days) - Math.min(...days) > 5) continue;
      const last = list.slice().sort((a, b) => b.date.localeCompare(a.date))[0];
      out.push({ key: k, name: last.title, amount: round2(mid), bucket: last.bucket, sub: last.sub, day: Math.round(days.reduce((s, x) => s + x, 0) / days.length), months: months.length });
    }
    return out.sort((a, b) => b.amount - a.amount).slice(0, 3);
  }

  // At this rate: day-to-day spending keeps its pace; bills and big one-offs (a fifth of the budget or more) count once, on their day
  function paceFor(scope, limit) {
    if (!(limit > 0)) return null;
    const t = todayYmd(), m = t.slice(0, 7), d = Number(t.slice(8)), D = daysIn(m), left = D - d, o = MB();
    const items = []; let I = 0, F = 0; // 1.23: how much of it is investments and family money (the whole-month budget only)
    for (const e of entries) {
      if (e.date.slice(0, 7) !== m) continue;
      let v = scope ? (e.bucket === scope ? effect(e).spend : 0) : (e.bucket === 'family' && !o.family ? 0 : effect(e).spend) + (o.invest ? effect(e).invest : 0);
      if (!scope && o.invest) I += effect(e).invest;
      if (!scope && o.family && e.bucket === 'family') F += effect(e).spend;
      if (v) items.push({ day: Math.min(d, Number(e.date.slice(8))), v, fixed: !!e.billId || Math.abs(v) >= limit * 0.2 }); // 1.22: a big refund is a one-off too, so it does not lower the daily pace
    }
    const S = items.reduce((s, x) => s + x.v, 0), fixed = items.filter(x => x.fixed).reduce((s, x) => s + x.v, 0);
    const ups = billsAll().filter(b => {
      if (!billOpen(billState(b, m))) return false;
      const inv = b.type === 'investment';
      return scope ? !inv && b.bucket === scope : inv ? o.invest : !(b.bucket === 'family' && !o.family);
    }).map(b => ({ b, day: Math.max(d, Number(billDue(b, m).slice(8))), v: b.amount }));
    const U = ups.reduce((s, x) => s + x.v, 0), rate = Math.max(0, S - fixed) / d;
    let overDay = 0;
    for (let k = d + 1; k <= D && !overDay; k++) if (S + rate * (k - d) + ups.filter(x => x.day <= k).reduce((s, x) => s + x.v, 0) > limit) overDay = k;
    const keepTo = left > 0 ? Math.floor((limit - S - U) / left) : 0;
    const r = { S, U, L: limit, rate, overDay, keepTo, left, items, ups, d, D, m, I: Math.max(0, Math.min(S, I)), F: Math.max(0, Math.min(S, F)) };
    const ord = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
    if (S > limit) return Object.assign(r, { state: 'bad', tag: 'Over budget', short: `Over by ${money(S - limit)}`, line: `You’re ${money(S - limit)} over this budget.${U ? ` ${money(U)} of bills still to come.` : ''}` });
    if (S + U > limit) return Object.assign(r, { state: 'warn', tag: 'Bills take you over', short: `Bills take you over by ${money(S + U - limit)}`, line: `Bills still to come (${money(U)}) take you ${money(S + U - limit)} over, even with no other spending.` });
    if (d < 5) return Object.assign(r, { state: 'mute', tag: 'Too early to tell', short: '', line: `It’s only the ${ord(d)}. Sterling starts reading your pace from the 5th, so one big day doesn’t set off alarms.` });
    if (!left) return Object.assign(r, { state: 'ok', tag: 'Made it', short: `${money(limit - S)} left`, line: `Last day of the month and you’re ${money(limit - S - U)} under${U ? `, after ${money(U)} of bills due today` : ''}. Nice.` }); // 1.22: bills due today count
    if (overDay) return Object.assign(r, { state: 'warn', tag: `Over by the ${ord(overDay)}`, short: `At this rate, over by the ${ord(overDay)}`, line: `At this rate you’ll go over around the <b>${ord(overDay)}</b>. Keep to <b>${money(keepTo)} a day</b> to stay in budget${U ? ` (that’s after ${money(U)} of bills still to come)` : ''}.` });
    return Object.assign(r, { state: 'ok', tag: 'On track', short: `On track · ${money(keepTo)} a day free`, line: `On track. About <b>${money(keepTo)} a day</b> is free to spend${U ? ', after the bills still to come' : ''}.` });
  }
  const PACE_IC = { ok: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>', mute: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>', warn: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/></svg>' };
  const paceBox = p => p ? `<div class="paceline ${p.state === 'mute' ? '' : p.state}">${PACE_IC[p.state] || PACE_IC.warn}<span>${p.line}</span></div>` : '';
  const paceTag = p => p ? `<span class="tag ${p.state}">${esc(p.tag)}</span>` : '';
  // the half circle: spent, then bills still to come (faint), and a tick where an even pace would be today
  function gaugeHtml(p) {
    const cx = 130, cy = 132, r = 108, sw = 16;
    const P = t => { const a = Math.PI * (1 - t); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
    const arc = (t0, t1, col, extra) => { if (t1 - t0 < 0.003) return ''; const [x0, y0] = P(t0), [x1, y1] = P(Math.min(t1, 0.9999)); return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" stroke="${col}" stroke-width="${sw}" fill="none" stroke-linecap="round" ${extra || ''}/>`; };
    const s = Math.min(1, p.S / p.L), u = Math.min(1 - s, p.U / p.L);
    // 1.23.1: what's used, in colour: spending, then family money, then investments (in every state, not only on track)
    const k = p.S > p.L ? p.L / p.S : 1, iv = Math.min(s, (p.I || 0) / p.L * k), fv = Math.min(s - iv, (p.F || 0) / p.L * k);
    const col = p.state === 'bad' ? 'var(--bad)' : p.state === 'warn' ? 'var(--warn)' : '#E6E8EB';
    const a = Math.PI * (1 - p.d / p.D);
    const tick = `<line x1="${(cx + (r - 14) * Math.cos(a)).toFixed(1)}" y1="${(cy - (r - 14) * Math.sin(a)).toFixed(1)}" x2="${(cx + (r + 14) * Math.cos(a)).toFixed(1)}" y2="${(cy - (r + 14) * Math.sin(a)).toFixed(1)}" stroke="#9CC3E8" stroke-width="2" stroke-linecap="round"/>`;
    const left = p.L - p.S;
    return `<div class="gwrap"><svg viewBox="0 0 260 142" role="img" aria-label="${esc(money(p.S))} of ${esc(money(p.L))} used">${arc(0, 1, '#24272B')}${arc(s, s + u, col, 'stroke-opacity=".3"')}${iv ? arc(0, s, invCol(), 'class="invarc"') : ''}${fv ? arc(0, s - iv, famCol(), 'class="famarc"') : ''}${arc(0, s - iv - fv, col)}${tick}</svg>
      <div class="gmid"><div class="cap">${left >= 0 ? 'Left to spend' : 'Over budget'}</div><div class="num" style="font-size:30px;font-weight:500;margin-top:2px;color:${left >= 0 ? 'var(--bright)' : 'var(--bad)'}">${money(Math.abs(left))}</div></div></div>
      <div class="gends" style="display:grid;grid-template-columns:repeat(${p.U ? 3 : 2},minmax(0,1fr))"><span>${iv || fv ? 'Used' : 'Spent'}<b>${money(p.S)}</b></span>${p.U ? `<span style="text-align:center">Bills to come<b>${money(p.U)}</b></span>` : ''}<span style="text-align:right">Budget<b>${money(p.L)}</b></span></div>
      <div class="row small muted" style="gap:12px;justify-content:center;margin-top:8px;flex-wrap:wrap"><span class="row" style="gap:5px"><span class="dot" style="background:${col}"></span>Spent</span>${fv ? `<span class="row" style="gap:5px"><span class="dot" style="background:${famCol()}"></span>Family</span>` : ''}${iv ? `<span class="row" style="gap:5px"><span class="dot" style="background:${invCol()}"></span>Invested</span>` : ''}${p.U ? `<span class="row" style="gap:5px"><span class="dot" style="background:${col};opacity:.35"></span>Bills to come</span>` : ''}<span class="row" style="gap:5px"><span style="width:2px;height:10px;background:#9CC3E8;display:inline-block"></span>Even pace today</span></div>`;
  }
  // spending so far this month, the pace from here, and the budget line
  function paceChart(p) {
    const W = 330, H = 150, pl = 6, pr = 6, pt = 12, pb = 20, D = p.D, d = p.d;
    const cum = []; let c = 0; for (let k = 1; k <= d; k++) { c += p.items.filter(x => x.day === k).reduce((s, x) => s + x.v, 0); cum.push([k, c]); }
    const proj = [[d, c]]; let pc = c; for (let k = d + 1; k <= D; k++) { pc += p.rate + p.ups.filter(x => x.day === k).reduce((s, x) => s + x.v, 0); proj.push([k, pc]); }
    const max = Math.max(p.L, pc, c, 1) * 1.08;
    const X = k => pl + (D > 1 ? (k - 1) / (D - 1) : 0) * (W - pl - pr), Y = v => pt + (1 - v / max) * (H - pt - pb);
    const path = pts => pts.map(([k, v], i) => (i ? 'L' : 'M') + X(k).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ');
    const pcol = pc > p.L ? 'var(--warn)' : 'var(--good)';
    const dots = p.ups.filter(x => x.day > d).map(x => { const q = proj.find(y => y[0] === x.day); return q ? `<circle cx="${X(x.day).toFixed(1)}" cy="${Y(q[1]).toFixed(1)}" r="3.5" fill="#15171A" stroke="${pcol}" stroke-width="1.6"/>` : ''; }).join('');
    const mon = MONTHS[Number(p.m.slice(5)) - 1].slice(0, 3);
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="Spending this month and where it’s heading">
      <line x1="${pl}" x2="${W - pr}" y1="${Y(p.L).toFixed(1)}" y2="${Y(p.L).toFixed(1)}" stroke="#5E636A" stroke-dasharray="4 4"/>
      <text x="${pl + 2}" y="${(Y(p.L) - 5).toFixed(1)}" fill="#9AA0A6" font-size="10">Budget ${esc(money(p.L))}</text>
      <line x1="${X(d).toFixed(1)}" x2="${X(d).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="#2A2D32"/>
      ${d < D ? `<path d="${path(proj)}" stroke="${pcol}" stroke-width="2" fill="none" stroke-dasharray="5 5"/>` : ''}
      <path d="${path(cum)} L${X(d).toFixed(1)} ${H - pb} L${X(1).toFixed(1)} ${H - pb}Z" fill="rgba(230,232,235,.07)"/>
      <path d="${path(cum)}" stroke="#E6E8EB" stroke-width="2.2" fill="none"/>
      ${dots}<circle cx="${X(d).toFixed(1)}" cy="${Y(c).toFixed(1)}" r="4" fill="#E6E8EB"/>
      <text x="${X(1)}" y="${H - 5}" fill="#9AA0A6" font-size="10">1 ${mon}</text><text x="${X(d).toFixed(1)}" y="${H - 5}" text-anchor="${d > D - 3 ? 'end' : d < 4 ? 'start' : 'middle'}" fill="#CFE3F7" font-size="10">Today</text>${d < D - 4 ? `<text x="${W - pr}" y="${H - 5}" text-anchor="end" fill="#9AA0A6" font-size="10">${D} ${mon}</text>` : ''}</svg>
      <div class="row small muted" style="gap:12px;margin-top:6px;flex-wrap:wrap"><span class="row" style="gap:5px"><span style="width:14px;height:2px;background:#E6E8EB;display:inline-block"></span>So far</span>${d < D ? `<span class="row" style="gap:5px"><span style="width:14px;border-top:2px dashed ${pcol};display:inline-block"></span>At this rate</span>` : ''}${dots ? `<span class="row" style="gap:5px"><span style="width:8px;height:8px;border-radius:4px;border:1.6px solid ${pcol};display:inline-block"></span>A bill</span>` : ''}</div>`;
  }

  /* ---------- Stats → Budgets ---------- */
  function viewBudgets() {
    const m = todayYmd().slice(0, 7), o = MB(), bud = settings.budgets || {}, byB = spendByBucket(e => e.date.slice(0, 7) === m);
    const withB = BUCKETS.filter(b => Number(bud[b.id]) > 0), rest = BUCKETS.filter(b => !(Number(bud[b.id]) > 0) && b.id !== 'misc');
    const p = paceFor(null, o.amount);
    const monthCard = p ? `<div class="card" id="budMonth" style="padding:16px">
        <div class="between"><span style="font-weight:600;font-size:14px">${esc(MONTHS[Number(m.slice(5)) - 1])} budget</span><button class="slink" data-act="monthbud" style="min-height:30px">Change</button></div>
        ${gaugeHtml(p)}<div style="margin-top:12px">${paceBox(p)}</div></div>
      <div class="card"><div class="between" style="margin-bottom:10px"><span style="font-weight:600;font-size:14px">Where ${esc(MONTHS[Number(m.slice(5)) - 1])} is heading</span><span class="small muted">${daysLeftTxt(p.left)}</span></div>${paceChart(p)}</div>`
      : `<div class="card" id="budMonth" style="padding:16px"><div style="font-weight:600;color:var(--bright)">Set a monthly budget</div><div class="small muted" style="margin-top:4px;line-height:1.5">Sterling then shows what’s left, and whether you’ll make it to the end of the month at the rate you’re going.</div><button class="btn" data-act="monthbud" style="margin-top:12px;min-height:46px;font-size:14px">Set a monthly budget</button></div>`;
    const cards = withB.map(b => {
      const lim = Number(bud[b.id]), q = paceFor(b.id, lim), spent = byB[b.id] ? byB[b.id].total : 0, pct = Math.min(100, Math.max(0, spent) / lim * 100);
      const col = spent > lim ? 'var(--bad)' : spent >= lim * 0.9 ? 'var(--warn)' : b.color;
      return `<button class="card" data-act="sbucket" data-b="${esc(b.id)}" style="text-align:left;width:100%;color:inherit;padding:14px">
        <div class="between"><span class="row" style="gap:10px;font-weight:600">${bicon(b.id, b.color, 18)}${esc(b.label)}</span>${q && q.state !== 'mute' ? paceTag(q) : ''}</div>
        <div class="between small" style="margin-top:10px"><span class="num" style="font-size:14px">${money(spent)} <span class="muted">of ${money(lim)}</span></span><span class="muted">${spent > lim ? `<span style="color:var(--bad)">${money(spent - lim)} over</span>` : money(lim - spent) + ' left'}</span></div>
        <div class="bar" style="margin-top:8px"><i style="width:${pct}%;background:${col}"></i></div>
        ${q && q.state === 'warn' ? `<div class="small" style="margin-top:8px;color:#F2DDB0">${q.overDay ? `Keep to ${money(q.keepTo)} a day to stay in budget` : esc(q.short)}</div>` : ''}</button>`;
    }).join('');
    const restRows = rest.map(b => `<div class="item"><span class="dot" style="background:${b.color};width:10px;height:10px;border-radius:5px"></span><div class="grow"><div class="t">${esc(b.label)}</div><div class="s">${byB[b.id] && byB[b.id].total > 0 ? money(byB[b.id].total) + ' spent' : 'Nothing yet'}${b.id === 'travel' ? ' · no forecast for trips' : ''}</div></div><button class="addlim" data-act="limit" data-b="${esc(b.id)}" aria-label="Set a monthly budget for ${esc(b.label)}">+ Set budget</button></div>`).join('');
    return `${monthCard}
      ${withB.length || rest.length ? '<h2 style="margin-top:4px">Buckets</h2>' : ''}${cards}
      ${restRows ? `<div class="cap" style="margin-top:4px">No budget yet</div><div class="list">${restRows}</div>` : ''}
      <div class="small muted" style="line-height:1.5;text-align:center;padding:0 8px">Bills you’ve logged and big one-offs (like rent) count once, not towards your daily pace. Bills still to come show faintly until you log them.</div>`;
  }

  function billsHomeCard() {
    const due = billsDueNow().filter(b => !nyHidden(`bill:${b.id}:${billMonth(b)}`)); if (!due.length) return '';
    return `<div class="col" id="billsDue" style="gap:8px">${due.slice(0, 3).map(b => { const bi = bucketInfo(b.type === 'investment' ? 'investments' : b.bucket), bm = billMonth(b);
      return nyCard({ key: `bill:${b.id}:${bm}`, cls: 'grey', extra: 'item', ic: `<span class="badge" style="background:${alpha(bi.color, .14)};width:30px;height:30px">${bicon(b.type === 'investment' ? 'investments' : b.bucket, bi.color, 16)}</span>`,
        title: `${esc(b.name)} · <span class="num">${billAmt(b)}</span>`, sub: `${billWhen(b)}${b.about ? ' · check the amount' : ''} · ${esc(bi.label)}`, go: 'Log it', act: b.about ? 'billopen' : 'billlog', data: { id: b.id, m: bm } }); }).join('')}</div>`;
  }
  /* ---------- Stats → Bills ---------- */
  function billRow(b) {
    const bm = billMonth(b), s = billState(b, bm), due = s === 'today' || s === 'late', bi = bucketInfo(b.type === 'investment' ? 'investments' : b.bucket);
    return `<div class="item billrow" data-act="billopen" data-id="${esc(b.id)}" role="button" tabindex="0" style="cursor:pointer${due ? ';background:#1C1912' : ''}"><div class="badge" style="background:${alpha(bi.color, .14)}">${bicon(b.type === 'investment' ? 'investments' : b.bucket, bi.color, 18)}</div>
      <div class="grow"><div class="t">${esc(b.name)}</div><div class="s">${esc(BILL_EVERY[b.every || 1])}${b.auto ? ' · logs itself' : ''}${b.type === 'investment' ? ' · not spending' : ''}</div></div>
      <div style="text-align:right;flex-shrink:0"><div class="num">${billAmt(b)}</div><div class="when">${billWhen(b)}</div></div>${due ? `<button class="duebtn" data-act="${b.about ? 'billopen' : 'billlog'}" data-id="${esc(b.id)}" data-m="${bm}">Log it</button>` : ''}</div>`;
  }
  function viewBills() {
    const m = todayYmd().slice(0, 7), all = billsAll().slice();
    const seg = ui.billSeg === 'paid' ? 'paid' : 'up';
    const thisM = all.filter(b => billDue(b, m)).sort((a, b) => billDue(a, m).localeCompare(billDue(b, m)));
    const late = all.filter(b => billLateMonth(b)); // 1.22: last month's, still waiting
    const up = late.concat(thisM.filter(b => !late.includes(b) && billOpen(billState(b, m)))), paid = thisM.filter(b => !late.includes(b) && !billOpen(billState(b, m)));
    const later = all.filter(b => !billDue(b, m) && !late.includes(b)).sort((a, b) => String(billNext(a)).localeCompare(String(billNext(b))));
    const toPay = up.filter(b => b.type !== 'investment').reduce((s, b) => s + b.amount, 0);
    const list = seg === 'paid' ? paid : up;
    const spots = seg === 'up' ? spottedBills() : [];
    return `<div class="seg" id="billSeg"><button class="${seg === 'up' ? 'on' : ''}" data-act="billseg" data-s="up">Upcoming${up.length ? ' · ' + up.length : ''}</button><button class="${seg === 'paid' ? 'on' : ''}" data-act="billseg" data-s="paid">Logged${paid.length ? ' · ' + paid.length : ''}</button></div>
      ${!all.length ? `<div class="card" style="padding:16px"><div style="font-weight:600;color:var(--bright)">Bills you pay again and again</div><div class="small muted" style="margin-top:4px;line-height:1.5">Rent, broadband, Netflix, an SIP, insurance. Add them once and Sterling reminds you on the day, so you only tap <b>Log it</b>. You can also just say it: “Netflix 649 every month”.</div></div>`
        : `<div class="between"><span class="cap">${esc(monthLabel(m))}</span><span class="small muted num">${seg === 'up' && toPay ? money(toPay) + ' to pay' : ''}</span></div>
      ${list.length ? `<div class="list" id="billList">${list.map(billRow).join('')}</div>` : `<div class="card empty">${seg === 'paid' ? 'Nothing logged yet this month.' : thisM.length ? 'All of this month’s bills are logged. Nice.' : 'No bills due this month.'}</div>`}
      ${seg === 'up' && later.length ? `<div class="cap" style="margin-top:4px">Later</div><div class="list">${later.map(billRow).join('')}</div>` : ''}`}
      <button class="btn ghost" data-act="billadd" style="display:flex;align-items:center;justify-content:center;gap:8px">+ Add a bill</button>
      ${spots.length ? `<div class="card" id="billSpots" style="padding:14px"><div style="font-weight:600;font-size:14px">Sterling spotted these repeating</div><div class="small muted" style="margin-top:4px;line-height:1.5">Same amount, about the same day, three months running. Add them so they show up here before they’re due.</div>
        <div class="list" style="margin-top:10px">${spots.map((s, i) => `<div class="item"><div class="grow"><div class="t">${esc(s.name)} · ${money(s.amount)}</div><div class="s">Around the ${s.day}${[0, 'st', 'nd', 'rd'][s.day % 10 > 3 || (s.day > 10 && s.day < 14) ? 0 : s.day % 10] || 'th'} · ${s.months} months</div></div><button class="addlim" data-act="billspot" data-i="${i}">+ Add</button><button class="link" data-act="billnospot" data-i="${i}" aria-label="Not a bill" style="min-height:30px;color:var(--muted)">✕</button></div>`).join('')}</div></div>` : ''}
      <div class="small muted" style="line-height:1.5;text-align:center;padding:0 6px">Nothing is logged on its own unless you choose that for a bill. On the day, Home asks “Log it?”.</div>`;
  }
  let billDraft = null, billTapHold = 0;
  function openBill(id, seed) {
    const b = id ? billsAll().find(x => x.id === id) : null;
    billDraft = b ? Object.assign({}, b) : Object.assign({ id: '', name: '', amount: '', bucket: 'personal', sub: null, type: 'expense', day: Number(todayYmd().slice(8)), every: 1, auto: false, about: false }, seed || {});
    const v = billDraft, bm = b ? billMonth(b) : '', s = b ? billState(b, bm) : '';
    const bks = BUCKETS.filter(x => x.id !== 'investments');
    const ord = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'));
    showSheet(`<div class="grab"></div>
      <div class="between"><h1 style="font-size:17px">${b ? esc(b.name) : 'Add a bill'}</h1><button class="iconbtn" style="border:0;background:none" data-act="closepicker" aria-label="Close">${ICON.x}</button></div>
      <div class="small muted" style="margin-top:-4px">${b ? billWhen(b) : 'Something you pay again and again, like rent, a subscription, an EMI or an SIP.'}</div>
      <div class="list" id="billForm">
        <div class="field"><label for="bl_name">Name</label><input id="bl_name" value="${esc(v.name)}" placeholder="Netflix" autocapitalize="words" maxlength="60"></div>
        <div class="field"><label for="bl_amt">Amount</label><input id="bl_amt" inputmode="decimal" value="${v.amount ? esc(plainAmt(v.amount)) : ''}" placeholder="${esc(curSym(HOME()).trim())}649"></div>
        <div class="field"><label for="bl_type">Counts as</label><select id="bl_type"><option value="expense" ${v.type !== 'investment' ? 'selected' : ''}>Spending</option><option value="investment" ${v.type === 'investment' ? 'selected' : ''}>Investment (SIP, RD)</option></select></div>
        <div class="field" id="bl_bucketRow" style="${v.type === 'investment' ? 'display:none' : ''}"><label for="bl_bucket">Bucket</label><select id="bl_bucket">${bks.map(x => `<option value="${esc(x.id)}" ${x.id === v.bucket ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="bl_every">Repeats</label><select id="bl_every">${Object.entries(BILL_EVERY).map(([k, l]) => `<option value="${k}" ${Number(k) === (v.every || 1) ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label for="bl_day">Due on the</label><select id="bl_day">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === v.day ? 'selected' : ''}>${i + 1 === 31 ? 'last day' : ord(i + 1)}</option>`).join('')}</select></div>
        <div class="field"><label for="bl_about">Amount changes</label><button class="switch" id="bl_about" role="switch" aria-checked="${!!v.about}" data-act="billabout"><span></span></button></div>
      </div>
      <div class="cap">On the day</div>
      <div class="list" role="radiogroup"><button class="radio ${!v.auto ? 'on' : ''}" role="radio" aria-checked="${!v.auto}" data-act="billmode" data-a="0"><span class="o"></span><span><span style="display:block;font-weight:600">Ask me to log it</span><span class="small muted" style="display:block;margin-top:2px">Recommended. Home shows “Log it?” on the day, so the amount is always right.</span></span></button>
        <button class="radio ${v.auto ? 'on' : ''}" role="radio" aria-checked="${!!v.auto}" data-act="billmode" data-a="1"><span class="o"></span><span><span style="display:block;font-weight:600">Log it for me</span><span class="small muted" style="display:block;margin-top:2px">For fixed amounts. Sterling adds it on the day and tells you.</span></span></button></div>
      ${b && billOpen(s) ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btn" data-act="billlog" data-id="${esc(b.id)}" data-m="${bm}" style="min-height:46px;font-size:14px">Log it now</button><button class="btn ghost" data-act="billskip" data-id="${esc(b.id)}" data-m="${bm}">${billSkipLabel(bm) || 'Skip this month'}</button></div>` : ''}
      ${b && s === 'skipped' ? `<button class="btn ghost" data-act="billlog" data-id="${esc(b.id)}" data-m="${bm}">Log it now</button>` : ''}
      <button class="btn ${b && billOpen(s) ? 'ghost' : ''}" data-act="billsave">${b ? 'Save changes' : 'Add bill'}</button>
      ${b ? `<button class="btn ghost" data-act="billdel" data-id="${esc(b.id)}" style="color:var(--bad)">Delete this bill</button>` : ''}`);
  }
  function saveBillDraft() {
    const v = billDraft; if (!v) return;
    const name = ($('#bl_name').value || '').trim().slice(0, 60), amt = numIn($('#bl_amt').value);
    if (!name) { fieldError('#bl_name', 'Give it a name'); return; }
    if (!(amt > 0)) { fieldError('#bl_amt', 'Add the amount'); return; }
    const type = $('#bl_type').value === 'investment' ? 'investment' : 'expense';
    const nb = { id: v.id || 'b' + uid().slice(-10), name, amount: Math.round(amt * 100) / 100, type, bucket: type === 'investment' ? 'investments' : ($('#bl_bucket').value || 'misc'), sub: v.bucket === $('#bl_bucket').value ? v.sub || null : null,
      day: Math.min(31, Math.max(1, Number($('#bl_day').value) || 1)), every: [1, 3, 12].includes(Number($('#bl_every').value)) ? Number($('#bl_every').value) : 1, auto: !!v.auto, about: $('#bl_about').getAttribute('aria-checked') === 'true', at: v.at || Date.now() };
    if (type === 'expense' && !nb.sub) { const g = window.XT.parseText(name, parseCtx ? parseCtx() : {}); if (g && g.bucket === nb.bucket && g.sub) nb.sub = g.sub; }
    // when it starts: this month if its day hasn't passed (or it's monthly), else the next time round
    const m = todayYmd().slice(0, 7); nb.start = v.start || (nb.every === 1 || nb.day >= Number(todayYmd().slice(8)) ? m : shiftMonth(m, 1));
    const list = billsAll().filter(x => x.id !== nb.id).concat([nb]);
    saveBills(list); closePicker(); billDraft = null; render();
    toast(v.id ? 'Saved' : `Added ${name}. Sterling will ask on the day.`);
    return nb;
  }

  /* ================= travel mode ================= */
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { return ''; } };
  function tripSpend(id) { let n = 0; for (const e of entries) if (e.trip === id) n += effect(e).spend; return n; }
  const tripCount = id => entries.filter(e => e.trip === id).length;
  const tripById = id => { const t = activeTrip(); return t && t.id === id ? t : (settings.trips || []).find(x => x.id === id) || null; };
  const tripRange = t => { const a = niceDay(t.start).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /, ''); const e = t.end || (t.planned && t.start > todayYmd() ? t.start : todayYmd()); return e === t.start ? a : a + ' – ' + niceDay(e).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /, ''); };
  // a past (or current) trip: see its expenses, rename it, delete it
  function openTripSheet(id) { closePicker(); openTripView(id); }
  const WHO = { solo: 'Solo', friends: 'Friends', family: 'Family' };
  const tripWho = t => ['solo', 'friends', 'family'].includes(t.who) ? t.who : (t.withFamily ? 'family' : 'solo'); // 1.22: only these three ever reach the page
  const tripName = t => t.name || t.place || t.country;
  // everyone you've logged with or travelled with
  function knownPeople() {
    const m = new Map();
    for (const t of allTrips()) for (const p of t.group || []) m.set(personKey(p), p);
    for (const p of people()) if (!m.has(personKey(p))) m.set(personKey(p), p);
    return [...m.values()];
  }
  const allTrips = () => { const l = (settings.trips || []).slice(); const t = activeTrip(); if (t) l.push(t); return l; };
  const tripsWith = p => allTrips().filter(t => (t.group || []).some(x => personKey(x) === personKey(p)));
  // who owes whom on one trip: + they owe you, − you owe them
  function tripBalances(id) {
    const m = {};
    for (const e of entries) if (e.trip === id && LOAN_TYPES.includes(e.type) && e.person) { const k = personKey(e.person); const p = m[k] = m[k] || { name: e.person, net: 0, paid: [] }; p.net = round2(p.net + effect(e).owed); if (e.type === 'repaid_to_me' || e.type === 'repaid_by_me') p.paid.push(e); }
    // 1.22: a repayment said away from the trip (it isn't trip-tagged) still settles it: a trip never shows more than the person owes overall
    const book = loanBook();
    for (const k in m) { const all = book[k] ? book[k].net : 0, p = m[k]; if (p.net > 0) p.net = Math.min(p.net, Math.max(0, all)); else if (p.net < 0) p.net = Math.max(p.net, Math.min(0, all)); if (Math.abs(all) <= 0.5 && Math.abs(p.net) <= 0.5) p.net = 0; }
    return m;
  }
  // what the trip's money went on: Travel's sub-buckets, or the bucket for anything else
  function tripKinds(id) {
    const m = {};
    for (const e of entries) if (e.trip === id) { const v = effect(e).spend; if (!v) continue; const k = e.bucket === 'travel' ? (e.sub || 'Misc') : (e.bucket === 'famtravel' ? (FT_SUB[e.sub] || e.sub || 'Misc') : bucketInfo(e.bucket).label); m[k] = round2((m[k] || 0) + v); }
    return Object.entries(m).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  }
  const tripKindOf = e => e.bucket === 'travel' ? (e.sub || 'Misc') : (e.bucket === 'famtravel' ? (FT_SUB[e.sub] || e.sub || 'Misc') : bucketInfo(e.bucket).label);
  function settleCard(t) {
    const bal = Object.values(tripBalances(t.id));
    const open = bal.filter(p => Math.abs(p.net) > 0.005).sort((a, b) => b.net - a.net);
    const paid = bal.flatMap(p => p.paid.map(e => [p, e]));
    if (!bal.length && tripWho(t) !== 'friends') return '';
    return `<div class="card" id="settleCard"><div class="between"><span style="font-weight:600">Settle up</span><span class="small muted">this trip</span></div>
      ${open.length ? open.map(p => `<div class="between" style="margin-top:12px;gap:10px"><span class="grow" style="min-width:0">${p.net > 0 ? `<b style="color:var(--text);font-weight:500">${esc(p.name)}</b> owes you` : `You owe <b style="color:var(--text);font-weight:500">${esc(p.name)}</b>`}</span><span class="num" style="color:${p.net > 0 ? 'var(--warn)' : 'var(--text)'}">${money2(Math.abs(p.net))}</span><button class="chip" data-act="settle" data-t="${esc(t.id)}" data-p="${esc(p.name)}" style="border-color:#2C3E52;color:#9CC3E8;flex-shrink:0">Settle</button></div>`).join('')
        : `<div class="small muted" style="margin-top:8px">${bal.length ? 'All settled. ✓' : 'Nothing split yet. Say “dinner 4000 split 4 ways” and it shows here.'}</div>`}
      ${paid.map(([p, e]) => `<div class="small muted" style="margin-top:8px">✓ ${e.type === 'repaid_to_me' ? esc(p.name) + ' paid you ' + money2(e.amount) : 'You paid ' + esc(p.name) + ' ' + money2(e.amount)} · ${esc(dayLabel(e.date))}</div>`).join('')}</div>`;
  }
  function openTripView(id) {
    const t = tripById(id); if (!t) return;
    const active = activeTrip() && activeTrip().id === id;
    const from = layer && (layer.kind === 'bview' || layer.kind === 'settings') ? Object.assign({}, layer) : layer && layer.kind === 'tripview' && layer.id === id ? layer.from || null : null;
    if (!layer || layer.kind !== 'tripview' || layer.id !== id) ui.tripKind = null;
    layer = { kind: 'tripview', id, from };
    const sp = tripSpend(id); const d = tripDays(t); const kinds = tripKinds(id); const max = kinds.length ? kinds[0][1] : 1;
    const who = tripWho(t);
    const list = sortDesc(entries.filter(e => e.trip === id && (e.type === 'expense' || e.type === 'refund') && (!ui.tripKind || tripKindOf(e) === ui.tripKind)));
    const groups = {}; for (const e of list) (groups[e.date] = groups[e.date] || []).push(e);
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      ${crumb(layer.from ? (layer.from.kind === 'bview' ? bucketInfo(layer.from.id).label : layer.from.kind === 'settings' ? 'Settings' : '') : TAB_NAME[ui.view])}<div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px;min-width:0;overflow-wrap:anywhere;text-align:center">✈ ${esc(tripName(t))}</h1><span style="width:44px"></span></div>
      <div class="card"><div class="between"><span class="small muted">${active ? 'Spent so far' : 'Spent'} · your share</span><span class="whochip ${who}">${WHO[who]}</span></div>
        <div class="num" style="font-size:32px;margin-top:4px;color:var(--bright)">${money(sp)}</div>
        <div class="small muted" style="margin-top:6px">${t.planned && t.start > todayYmd() ? `${esc(tripRange(t))} · starts in ${daysBetween(todayYmd(), t.start)} day${daysBetween(todayYmd(), t.start) === 1 ? '' : 's'}` : `${esc(tripRange(t))} · ${active ? `day ${d.day}${d.of ? ' of ' + d.of : ''}` : `${d.day} day${d.day === 1 ? '' : 's'}`}${sp && d.day ? ` · ${money(sp / d.day)} a day` : ''}`}</div>
        ${who === 'friends' || (t.group || []).length ? `<div class="between small" style="margin-top:10px;gap:8px"><span class="muted" style="min-width:0">${(t.group || []).length ? 'With ' + esc(t.group.join(', ')) : 'No one added yet'}</span><button class="minilink" data-act="tripgroup" data-id="${esc(id)}">${(t.group || []).length ? 'Edit' : 'Add people'}</button></div>` : ''}</div>
      ${kinds.length ? `<div class="card"><div class="between" style="margin-bottom:10px"><span style="font-weight:600">Spent on</span>${ui.tripKind ? `<button class="minilink" data-act="tripkind" data-k="">Show all</button>` : '<span class="small muted">tap to filter</span>'}</div>
        ${kinds.map(([k, v]) => `<button class="legrow" data-act="tripkind" data-k="${esc(k)}" style="display:block;width:100%;padding:6px 0;${ui.tripKind && ui.tripKind !== k ? 'opacity:.45' : ''}"><span class="between small"><span>${esc(k)}</span><span class="num">${money(v)}</span></span><span class="bar" style="display:block;margin-top:6px;height:5px"><i style="width:${Math.max(2, v / max * 100)}%;background:#8FB3D9"></i></span></button>`).join('')}</div>` : ''}
      ${settleCard(t)}
      ${who === 'friends' ? `<button class="btn ghost" data-act="swopen" data-id="${esc(id)}">Import from Splitwise</button>` : ''}
      ${list.length ? Object.keys(groups).map(day => `<div class="between cap" style="margin-top:4px"><span>${esc(dayLabel(day))}</span><span class="num" style="letter-spacing:0">${dayTot(groups[day].reduce((x, e) => x + effect(e).spend, 0))}</span></div><div class="list">${groups[day].map(entryRow).join('')}</div>`).join('')
        : `<div class="card small muted">${ui.tripKind ? 'Nothing here.' : active ? 'Nothing logged yet. Anything you say now goes into this trip.' : 'No expenses on this trip.'}</div>`}
      ${active ? `<div class="cap">While you're away</div><div class="list">
          ${t.currency !== HOME() ? `<div class="field"><label>${esc(curSym(HOME()).trim())} per 1 ${esc(t.currency)}</label><input data-rate="${esc(t.currency)}" inputmode="decimal" value="${esc(rateFor(t.currency) || '')}" placeholder="rate"></div>` : ''}
          <div class="field"><label>Last day</label><input id="tripEnd" type="date" value="${esc(t.end || '')}" min="${esc(t.start)}"></div>
          <div class="field"><label>Who's going</label><div class="row" style="gap:6px">${['solo', 'friends', 'family'].map(w => `<button class="chip ${who === w ? 'on' : ''}" data-act="tripsetwho" data-w="${w}" style="min-height:34px">${WHO[w]}</button>`).join('')}</div></div></div>
        <div class="small muted" style="line-height:1.5">Amounts you say without a currency are in ${esc(t.currency)}. Food, rides, stays and outings go to ${bucketById('travel') ? 'Travel' : who === 'family' ? 'family travel' : 'your buckets as usual'}. Totals stay in ${esc(HOME())}.</div>
        <button class="btn" data-act="tripend">End trip</button>` : ''}
      ${t.planned && !activeTrip() && !active ? `<button class="btn" data-act="tripgo" data-id="${esc(id)}">Start travel mode now</button>` : ''}
      <div class="list">
        <button class="item" data-act="tripsee" data-id="${esc(id)}" style="padding:14px 16px"><span class="grow">See its expenses</span><span class="muted">${ICON.chev}</span></button>
        <button class="item" data-act="triprename" data-id="${esc(id)}" style="padding:14px 16px"><span class="grow">Rename</span><span class="muted">${ICON.chev}</span></button>
        <button class="item" data-act="tripdel" data-id="${esc(id)}" style="padding:14px 16px;color:var(--bad)"><span class="grow">Delete this trip…</span></button>
      </div>
    </div>`;
  }
  // the people on a trip: add a name, pick from people you know, and catch the same name twice
  let gp = null; // { list (the array being edited), typed, dupe: { name, other }, more }
  function groupPickerHtml(list) {
    gp = gp && gp.list === list ? gp : { list, typed: '', dupe: null, more: false };
    const known = knownPeople().filter(p => !list.some(x => personKey(x) === personKey(p))).sort((a, b) => tripsWith(b).length - tripsWith(a).length);
    const shown = gp.more ? known : known.slice(0, 3);
    const d = gp.dupe; const tw = d ? tripsWith(d.name) : [];
    return `<div class="card" style="padding:12px 14px"><div style="color:var(--bright)">Who's in the group?</div><div class="small muted" style="margin-top:2px">Then “split 3 ways” needs no names.</div>
      <div class="row" style="gap:8px;margin-top:10px"><input id="gpName" class="setin" placeholder="Add a name" autocomplete="off" autocapitalize="words" style="flex:1;min-width:0" value="${esc(gp.typed || '')}"><button class="btn" data-act="gpadd" style="width:auto;min-height:44px;padding:0 16px">Add</button></div>
      ${d ? `<div class="card" style="margin-top:10px;border-color:#2C3E52;background:#111A24;padding:12px"><div style="color:var(--bright);line-height:1.45">You already have ${esc(d.name)}${tw.length ? `: ${tw.length} trip${tw.length > 1 ? 's' : ''} together (${esc(tw.map(x => x.place || x.country).join(', '))})` : ''}. Same person?</div>
          ${d.other ? `<div class="small muted" style="margin-top:8px">Add something to tell them apart:</div><div class="row" style="gap:8px;margin-top:6px"><input id="gpName2" class="setin" value="${esc(d.name)} " style="flex:1;min-width:0" autocapitalize="words"><button class="btn" data-act="gpadd2" style="width:auto;min-height:44px;padding:0 14px">Add</button></div><div class="small muted" style="margin-top:4px">e.g. ${esc(d.name)} S. or ${esc(d.name)} (work)</div>`
            : `<div class="row" style="gap:8px;margin-top:10px"><button class="btn" data-act="gpsame" style="flex:1;min-height:42px;font-size:14px">Yes, same ${esc(d.name)}</button><button class="btn ghost" data-act="gpother" style="flex:1;min-height:42px;font-size:14px">No, someone else</button></div>`}</div>` : ''}
      ${list.length ? `<div class="small muted" style="margin-top:12px">In this trip</div><div class="chips" style="margin-top:6px">${list.map(p => `<button class="chip on" data-act="gptoggle" data-v="${esc(p)}" aria-label="Remove ${esc(p)}">${esc(p)} ✕</button>`).join('')}</div>` : ''}
      ${known.length ? `<div class="small muted" style="margin-top:12px">From your people</div><div class="chips" style="margin-top:6px">${shown.map(p => `<button class="chip" data-act="gptoggle" data-v="${esc(p)}">+ ${esc(p)}${tripsWith(p).length ? ` <span class="muted" style="font-size:11px">${tripsWith(p).length} trip${tripsWith(p).length > 1 ? 's' : ''}</span>` : ''}</button>`).join('')}${!gp.more && known.length > 3 ? `<button class="chip" data-act="gpmore">${known.length - 3} more…</button>` : ''}</div>` : ''}</div>`;
  }
  function gpRefresh() {
    if (layer && layer.kind === 'trip' && !activeTrip()) openTrip();
    else if ($('#pickerSheet') && gp && gp.sheetTrip) openGroupSheet(gp.sheetTrip);
  }
  function openGroupSheet(id) {
    const t = tripById(id); if (!t) return; t.group = t.group || [];
    showSheet(`<div class="grab"></div><h1 style="font-size:18px">People on ${esc(tripName(t))}</h1>${groupPickerHtml(t.group)}<button class="btn" data-act="gpdone">Done</button>`);
    gp.sheetTrip = id;
  }
  function gpAdd(raw) {
    const name = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 60); if (!name) return 'empty';
    const nice = name.charAt(0).toUpperCase() + name.slice(1);
    if (gp.list.some(x => personKey(x) === personKey(nice))) { gp.typed = ''; return 'in'; }
    const have = knownPeople().find(p => personKey(p) === personKey(nice));
    if (have) { gp.dupe = { name: have }; gp.typed = ''; return 'dupe'; }
    gp.list.push(nice); gp.typed = ''; gp.dupe = null; return 'added';
  }
  function openTripDelete(id) {
    const t = tripById(id); if (!t) return;
    const n = tripCount(id); const sp = tripSpend(id); const name = esc(t.name || t.country);
    // 1.22: loans and repayments are counted apart from expenses ("3 expenses and 3 loans")
    const lo = entries.filter(e => e.trip === id && LOAN_TYPES.includes(e.type)).length, ex = n - lo;
    const what = lo ? [ex ? `${ex} expense${ex === 1 ? '' : 's'}` : '', `${lo} loan${lo === 1 ? '' : 's'}`].filter(Boolean).join(' and ') : `${n} expense${n === 1 ? '' : 's'}`;
    if (!n) return showSheet(`<div class="grab"></div><h1 style="font-size:18px">Delete ${name}?</h1><div class="small muted">It has no expenses.</div>
      <button class="btn danger" data-act="tripdokeep" data-id="${esc(id)}">Delete trip</button><button class="btn ghost" data-act="closepicker">Cancel</button>`);
    showSheet(`<div class="grab"></div><h1 style="font-size:18px">Delete ${name}?</h1>
      <div class="small muted" style="margin-top:-4px;line-height:1.5">It has ${what}, ${money(sp)} in total. Choose what happens to ${n === 1 ? 'it' : 'them'}.</div>
      <button class="choice rec" data-act="tripdokeep" data-id="${esc(id)}"><span style="display:block;font-weight:600;color:var(--bright)">Delete the trip, keep its expenses</span><span class="small muted" style="display:block;margin-top:4px;line-height:1.5">They stay in your buckets and totals, just not tagged to a trip. Recommended.</span></button>
      <button class="choice red" data-act="tripdelall" data-id="${esc(id)}"><span style="display:block;font-weight:600;color:var(--bad)">Delete the trip and its ${what}</span><span class="small muted" style="display:block;margin-top:4px;line-height:1.5">For a test trip. Removes ${money(sp)} from your totals, this phone${settings.sheetUrl ? ' and your sheet' : ''}.</span></button>
      <button class="btn ghost" data-act="closepicker">Cancel</button>`);
  }
  function openTripDeleteAll(id) {
    const t = tripById(id); if (!t) return;
    const all = sortDesc(entries.filter(e => e.trip === id)); const n = all.length;
    const list = all.filter(e => !LOAN_TYPES.includes(e.type)).concat(all.filter(e => LOAN_TYPES.includes(e.type))), lo = n - list.filter(e => !LOAN_TYPES.includes(e.type)).length; // 1.22: expenses first
    showSheet(`<div class="grab"></div><div style="font-size:28px;text-align:center;color:var(--bad)">⚠</div>
      <h1 style="font-size:18px;text-align:center">Delete ${n} ${lo ? (n === 1 ? 'entry' : 'entries') : n === 1 ? 'expense' : 'expenses'} for good?</h1>
      <div class="small muted" style="text-align:center;line-height:1.5">${list.slice(0, 3).map(e => esc(e.title || bucketInfo(e.bucket).label) + ' · ' + money(effect(e).spend || e.amount)).join('<br>')}${n > 3 ? `<br>and ${n - 3} more` : ''}<br>You’ll have a few seconds to Undo.</div>
      <button class="btn" data-act="tripdoall" data-id="${esc(id)}" style="background:var(--bad);border-color:var(--bad);color:#1A0B09">Delete trip and ${lo ? (n === 1 ? 'entry' : 'entries') : n === 1 ? 'expense' : 'expenses'}</button>
      <button class="btn ghost" data-act="tripdel" data-id="${esc(id)}">Go back</button>`);
  }
  function deleteTrip(id, withEntries) {
    const t = tripById(id); if (!t) return;
    const wasActive = activeTrip() && activeTrip().id === id;
    const prevTrips = (settings.trips || []).slice(); const prevActive = settings.trip ? JSON.parse(JSON.stringify(settings.trip)) : null; const prevTz = [settings.homeTz, settings.tzAsked];
    const tagged = entries.filter(e => e.trip === id).map(e => JSON.parse(JSON.stringify(e)));
    if (withEntries) for (const e of tagged) { removeEntry(e.id); binPut([e]); }
    else for (const e of tagged) { const x = entries.find(y => y.id === e.id); if (x) { x.trip = null; enqueue({ op: 'upsert', id: x.id, entry: x }); } }
    settings.trips = prevTrips.filter(x => x.id !== id);
    const prevGone = (settings.tripsGone || []).slice(); settings.tripsGone = prevGone.concat([id]).slice(-100);
    if (wasActive) { settings.trip = null; homeTzHere(); }
    if (ui.actTrip === id) ui.actTrip = null;
    settings.ctxAt = 0; persist(); closePicker();
    const back = layer && layer.kind === 'tripview' ? layer.from : null;
    if (layer && layer.kind === 'settings') openSettings('money'); else if (back) { layer = back; refreshLayer(); } else if (layer) closeLayer();
    render(); sync(false);
    setUndo(() => { settings.trips = prevTrips; settings.trip = prevActive; settings.tripsGone = prevGone; if (wasActive) [settings.homeTz, settings.tzAsked] = prevTz; for (const e of tagged) upsert(e); settings.ctxAt = 0; if (layer && layer.kind === 'settings') openSettings('money'); });
    undoSpot = { near: '.list:has(> [data-act=tripopen])' };
    toast(withEntries ? `Deleted the trip and ${tagged.length} expense${tagged.length === 1 ? '' : 's'}` : 'Trip deleted · expenses kept', true);
  }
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
        <span style="font-size:20px">✈</span><div class="grow" style="flex:1"><div style="font-weight:600;color:#CFE3F7">${esc(t.place || t.country)} · day ${d.day}${d.of ? ' of ' + d.of : ''}</div>
        <div class="small muted">${money(tripSpend(t.id))} so far · ${WHO[tripWho(t)]}${t.currency !== HOME() ? ' · logging in ' + esc(t.currency) : ''}</div></div></button>
        <button class="btn ghost" data-act="tripend" style="width:auto;min-height:40px;padding:0 14px;font-size:13px">End trip</button></div>
      ${back ? `<div class="card col" style="gap:10px;border-color:#2C3E52"><div class="small">${esc(back)} Turn off travel mode?</div><div class="row" style="gap:8px"><button class="btn" data-act="tripend" style="flex:1;min-height:42px;font-size:14px">I'm back</button><button class="btn ghost" data-act="tripsnooze" style="flex:1;min-height:42px;font-size:14px">Still travelling</button></div></div>` : ''}`;
  }
  function tripCards() {
    const list = [...(settings.trips || [])]; const t = activeTrip(); if (t) list.push(t);
    const rows = list.map(x => [x, tripSpend(x.id)]).filter(([, v]) => v > 0).reverse().slice(0, 8);
    if (!rows.length) return '';
    return `<div class="card"><div class="between" style="margin-bottom:10px"><span style="font-weight:600;font-size:13px">Trips</span>${bucketById('travel') ? '<button class="minilink" data-act="sbucket" data-b="travel">All travel ›</button>' : ''}</div><div class="col" style="gap:0">${rows.map(([x, v]) => `<button class="legrow" data-act="${x === t ? 'trip' : 'tripopen'}" data-id="${esc(x.id)}" style="font-size:13px;min-height:38px"><span>✈ ${esc(x.name)}${x === t ? ' <span class="muted">· now</span>' : ''}</span><span class="row" style="gap:4px"><span class="num">${money(v)}</span><span class="muted" style="display:inline-flex">${ICON.chev}</span></span></button>`).join('')}</div></div>`;
  }
  let tripForm = null; const rateTried = new Set();
  function openTrip() {
    layer = { kind: 'trip' };
    const t = activeTrip();
    if (t) { openTripView(t.id); return; }
    if (false) {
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
        <button class="btn danger" data-act="tripdel" data-id="${esc(t.id)}">Delete this trip…</button>
      </div>`;
      return;
    }
    if (tripForm) { const sp = $('#tripStartPick'); if (sp) tripForm.startOn = sp.value; const pl = $('#tripPlace'); if (pl) tripForm.place = pl.value; }
    if (!tripForm) tripForm = { country: ((settings.trips || []).slice(-1)[0] || {}).countryId || (settings.homeCountry === 'sg' ? 'in' : 'sg'), len: '7', end: '', who: 'solo', group: [], place: '' };
    const f = tripForm; const c = countryById(f.country);

    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Close">${ICON.x}</button><h1 style="font-size:17px">Travel mode</h1><span style="width:44px"></span></div>
      <div class="cap">Where are you going?</div>
      <input class="setin" id="tripSearch" placeholder="Search any country" autocomplete="off" autocorrect="off" value="${esc(f.q || '')}">
      <div class="list" id="tripList">${tripListHtml(f)}</div>
      <div class="cap">When?</div>
      <div class="seg"><button class="${f.when !== 'later' ? 'on' : ''}" data-act="tripwhen" data-w="now">Now</button><button class="${f.when === 'later' ? 'on' : ''}" data-act="tripwhen" data-w="later">Later</button></div>
      ${f.when === 'later' ? `<input class="setin" id="tripStartPick" type="date" min="${(() => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); })()}" value="${esc(f.startOn || '')}" aria-label="First day">${f.needStart ? '<div class="small" style="color:var(--bad);margin-top:-8px">Pick the first day of the trip</div>' : ''}` : ''}
      <div class="cap">How long?</div>
      <div class="chips">${[['3', '3 days'], ['7', '1 week'], ['14', '2 weeks'], ['pick', 'Pick date'], ['', 'Not sure']].map(([v, l]) => `<button class="chip ${f.len === v ? 'on' : ''}" data-act="tripl" data-l="${v}">${l}</button>`).join('')}</div>
      ${f.len === 'pick' ? `<input class="setin" id="tripEndPick" type="date" min="${todayYmd()}" value="${esc(f.end)}">` : ''}
      <div class="cap">Which city or place? <span style="text-transform:none;letter-spacing:0">(optional)</span></div>
      <input class="setin" id="tripPlace" placeholder="e.g. ${c[0] === settings.homeCountry ? 'Goa, Manali' : 'Tokyo, Bali'}" autocapitalize="words" maxlength="40" value="${esc(f.place || '')}">
      <div class="cap">Who's going?</div>
      <div class="seg"><button class="${f.who === 'solo' ? 'on' : ''}" data-act="tripw" data-w="0">Solo</button><button class="${f.who === 'friends' ? 'on' : ''}" data-act="tripw" data-w="f">Friends</button><button class="${f.who === 'family' ? 'on' : ''}" data-act="tripw" data-w="1">Family</button></div>
      ${f.who === 'friends' ? groupPickerHtml(f.group) : ''}
      <div class="card small muted" style="line-height:1.5">Amounts you say without a currency will be in <b style="color:var(--text)">${esc(c[2])}</b>, converted to ${esc(HOME())} at ${rateFor(c[2]) ? `${esc(curSym(HOME()).trim())}${rateFor(c[2])} per 1 ${esc(c[2])}` : 'today’s rate'}. ${c[3] ? `Sterling also switches on its ${esc(c[1])} vocabulary.` : ''} Trip spending (food, rides, stays, tickets) is tagged to this trip so you can see its total. Home things like bills, Swiggy or Nykaa orders and money for family stay in ${esc(HOME())} and aren't tagged. You can switch any entry with one tap.</div>
      <div style="flex:1"></div>
      ${f.tagIds && f.tagIds.length ? `<div class="small muted" style="line-height:1.5">The ${f.tagIds.length === 1 ? 'expense' : f.tagIds.length + ' expenses'} you just logged will go into this trip.</div>` : ''}
      <button class="btn" data-act="tripstart">${f.when === 'later' ? 'Plan this trip' : 'Start travel mode'}</button>
    </div>`;
    if (!rateFor(c[2]) && !rateTried.has(c[2])) { rateTried.add(c[2]); fetchRates().then(() => { if (layer && layer.kind === 'trip' && !activeTrip() && rateFor(c[2])) openTrip(); }); }
  }
  function tripListHtml(f) {
    const q = String(f.q || '').trim().toLowerCase();
    let list;
    if (q) list = COUNTRIES.filter(k => (k[1].toLowerCase().includes(q) || k[2].toLowerCase() === q)).sort((a, b) => (a[1].toLowerCase().startsWith(q) ? 0 : 1) - (b[1].toLowerCase().startsWith(q) ? 0 : 1)).slice(0, 8);
    else {
      // places you've been before first, then common picks
      const past = [...new Set((settings.trips || []).slice().reverse().map(t => t.countryId).filter(Boolean))];
      const ids = [settings.homeCountry, f.country, ...past, 'sg', 'th', 'ae', 'my', 'id', 'vn', 'jp', 'gb', 'us', 'fr'].filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 7);
      list = ids.map(countryById).filter(Boolean);
    }
    if (!list.length) return '<div class="field"><span class="small muted">No country matches that.</span></div>';
    return list.map(k => `<button class="field" data-act="tripc" data-c="${k[0]}" style="width:100%;text-align:left;background:${f.country === k[0] ? 'var(--surface2, #1E2125)' : 'transparent'};border:0;border-bottom:1px solid var(--line2);color:var(--text)"><span style="flex:1">${esc(k[1])}</span><span class="muted small">${esc(k[2])}</span>${f.country === k[0] ? '<span style="color:var(--good);margin-left:8px">✓</span>' : ''}</button>`).join('');
  }
  function startTrip() {
    const f = tripForm; const c = countryById(f.country); if (!c) return;
    const pick = $('#tripEndPick'); if (pick) f.end = pick.value;
    const pl = $('#tripPlace'); if (pl) f.place = pl.value.trim().slice(0, 40);
    const sp = $('#tripStartPick'); if (sp) f.startOn = sp.value;
    const later = f.when === 'later';
    if (later && !(f.startOn && f.startOn > todayYmd())) { f.needStart = true; openTrip(); const x = $('#tripStartPick'); if (x) { x.style.borderColor = 'var(--bad)'; x.scrollIntoView({ block: 'center' }); } return; }
    if (f.who === 'friends' && gp && gp.list === f.group && $('#gpName') && $('#gpName').value.trim()) { const r = gpAdd($('#gpName').value); if (r === 'dupe') { openTrip(); return; } }
    const start = later ? f.startOn : todayYmd();
    let end = null;
    if (f.len === 'pick' && f.end && f.end >= start) end = f.end;
    else if (f.len && f.len !== 'pick') { const d = fromYmd(start); d.setDate(d.getDate() + Number(f.len) - 1); end = ymd(d); }
    const mon = fromYmd(start).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
    if (!settings.homeTz) settings.homeTz = tz();
    const place = f.place ? f.place.charAt(0).toUpperCase() + f.place.slice(1) : null;
    const nt = { id: 't_' + uid(), country: c[1], countryId: c[0], currency: c[2], pack: c[3] || null, start, end, who: f.who || 'solo', withFamily: f.who === 'family', group: f.who === 'friends' ? (f.group || []).slice() : [], place, name: `${place || c[1]} · ${mon}`, sawAway: tz() !== settings.homeTz };
    if (later) { nt.planned = true; nt.sawAway = false; settings.trips = (settings.trips || []).concat([nt]).sort((a, b) => a.start.localeCompare(b.start)).slice(-50); }
    else settings.trip = nt;
    const tagged = f.tagIds && f.tagIds.length ? tagIntoTrip(nt, f.tagIds, f.away, !later) : [];
    if (tagged.length) setUndo(() => { for (const o of tagged) upsert(o); });
    tripForm = null; gp = null; settings.ctxAt = 0; persist(); closeLayer(); render(); sync(false);
    toast(later ? `Trip planned · ${place || c[1]} from ${dayLabel(start)}${tagged.length ? ' · ' + (tagged.length === 1 ? 'expense' : tagged.length + ' expenses') + ' added' : ''}` : `Travel mode on · ${place || c[1]}${tagged.length ? ' · ' + (tagged.length === 1 ? 'expense' : tagged.length + ' expenses') + ' moved in' : ''}`);
    if (!rateFor(c[2])) fetchRates().then(render);
  }
  function endTrip() {
    const t = activeTrip(); if (!t) return;
    const end = t.end && t.end < todayYmd() ? t.end : todayYmd();
    settings.trips = (settings.trips || []).concat([{ id: t.id, name: t.name, country: t.country, countryId: t.countryId || null, currency: t.currency, start: t.start, end, who: tripWho(t), withFamily: tripWho(t) === 'family', group: (t.group || []).slice(), place: t.place || null, nameAt: t.nameAt || 0 }]).slice(-50);
    settings.trip = null; homeTzHere(); settings.ctxAt = 0;
    { const d = new Date(); d.setDate(d.getDate() + 3); settings.welcome = { trip: t.id, until: ymd(d) }; }
    persist();
    closeLayer(); render(); sync(false);
    window.scrollTo(0, 0); // the welcome-back card is at the top of Home
  }
  /* ================= noticing a trip from what you log (1.17.1) ================= */
  // "flights to Singapore", "grab Singapore $5", "300 baht": no trip on, so ask once (per country, every two weeks at most)
  function tripMatch(a) {
    return (settings.trips || []).find(t => t.countryId === a.id && ((t.planned && t.start >= a.date) || (a.date >= t.start && (!t.end || a.date <= t.end)))) || null;
  }
  function askTrip(a, ids) {
    if (activeTrip() || !a || !a.id) return;
    const until = (settings.notTrip || {})[a.id]; if (until && todayYmd() <= until) return;
    const c = countryById(a.id); if (!c) return;
    const where = a.place || c[1];
    tripAsk = { a, ids };
    const m = tripMatch(a);
    if (m) {
      showSheet(`<div class="grab"></div><h1 style="font-size:18px">Part of your ${esc(m.place || m.country)} trip?</h1>
        <div class="small muted" style="margin-top:-6px;line-height:1.5">${esc(tripName(m))} · ${esc(tripRange(m))}</div>
        <button class="btn" data-act="tripaskadd" data-id="${esc(m.id)}">Add it to the trip</button>
        <button class="btn ghost" data-act="tripaskno">No, keep it separate</button>`);
      return;
    }
    if (a.booking) {
      showSheet(`<div class="grab"></div><h1 style="font-size:18px">Planning a trip to ${esc(where)}?</h1>
        <div class="small muted" style="margin-top:-6px;line-height:1.5">Put this in a ${esc(where)} trip so it counts in the trip's total. If it's later, travel mode turns on when the trip starts.</div>
        <button class="btn" data-act="tripaskplan" data-w="later">Yes, plan the trip</button>
        <button class="btn ghost" data-act="tripaskplan" data-w="now">I'm there now</button>
        <button class="btn ghost" data-act="tripaskno">Not a trip</button>`);
      return;
    }
    showSheet(`<div class="grab"></div><h1 style="font-size:18px">Are you in ${esc(where)}?</h1>
      <div class="small muted" style="margin-top:-6px;line-height:1.5">Start travel mode: amounts you say without a currency will be in ${esc(c[2])}, and this moves into the trip.</div>
      <button class="btn" data-act="tripaskplan" data-w="now">Yes, start travel mode</button>
      <button class="btn ghost" data-act="tripaskno">Not a trip</button>`);
  }
  let tripAsk = null;
  // put the entries that started it into the trip (Travel bucket). 1.18: the money stays as saved; the card asked which money it was
  function tagIntoTrip(t, ids, a, now) {
    const tv = bucketById('travel'); const MAP = window.XT.TMAP_TRIP; const changed = [];
    for (const id of ids || []) {
      const e = entries.find(x => x.id === id); if (!e || (e.type !== 'expense' && e.type !== 'refund')) continue;
      const before = JSON.parse(JSON.stringify(e));
      e.trip = t.id;
      if (tv && (e.bucket === 'misc' || (e.bucket === 'personal' && (!e.sub || MAP[e.sub])))) { const want = e.bucket === 'misc' || !e.sub ? 'Misc' : MAP[e.sub]; e.bucket = 'travel'; e.sub = tv.subs.includes(want) ? want : (tv.subs.find(x => x.toLowerCase() === 'misc') || null); }
      upsert(e); changed.push(before);
    }
    return changed;
  }
  function planTripFrom(a, ids, when) {
    const c = countryById(a.id); if (!c) return;
    tripForm = { country: c[0], len: '7', end: '', who: 'solo', group: [], place: a.place || '', when, startOn: '', tagIds: ids.slice(), away: a };
    closePicker(); closeLayer(); openTrip();
  }
  // a planned trip whose first day has come
  function plannedDue() {
    if (activeTrip()) return null; const d = todayYmd();
    return (settings.trips || []).find(t => t.planned && t.start <= d && (!t.end || t.end >= d) && !(t.askAfter && d < t.askAfter)) || null;
  }
  function goPlanned(id) {
    const i = (settings.trips || []).findIndex(t => t.id === id); if (i < 0 || activeTrip()) return;
    const t = settings.trips[i]; settings.trips.splice(i, 1);
    if (!settings.homeTz) settings.homeTz = tz();
    settings.trip = Object.assign({}, t, { planned: false, askAfter: null, sawAway: tz() !== settings.homeTz });
    if (settings.trip.start > todayYmd()) settings.trip.start = todayYmd(); // 1.22: leaving early starts the trip today (its last day stays)
    settings.ctxAt = 0; persist(); render(); sync(false);
    if (!rateFor(t.currency)) fetchRates().then(render);
  }
  // the phone's time zone tells you've landed somewhere (and which country, for the common ones)
  const TZ_COUNTRY = { 'Asia/Singapore': 'sg', 'Asia/Bangkok': 'th', 'Asia/Dubai': 'ae', 'Asia/Kuala_Lumpur': 'my', 'Asia/Jakarta': 'id', 'Asia/Makassar': 'id', 'Asia/Ho_Chi_Minh': 'vn', 'Asia/Saigon': 'vn', 'Asia/Tokyo': 'jp', 'Asia/Seoul': 'kr', 'Asia/Hong_Kong': 'hk', 'Asia/Macau': 'mo', 'Asia/Taipei': 'tw', 'Asia/Shanghai': 'cn', 'Asia/Colombo': 'lk', 'Asia/Kathmandu': 'np', 'Asia/Katmandu': 'np', 'Asia/Thimphu': 'bt', 'Indian/Maldives': 'mv', 'Indian/Mauritius': 'mu', 'Asia/Manila': 'ph', 'Asia/Phnom_Penh': 'kh', 'Asia/Qatar': 'qa', 'Asia/Muscat': 'om', 'Asia/Riyadh': 'sa', 'Europe/London': 'gb', 'Europe/Paris': 'fr', 'Europe/Rome': 'it', 'Europe/Madrid': 'es', 'Europe/Amsterdam': 'nl', 'Europe/Berlin': 'de', 'Europe/Zurich': 'ch', 'Europe/Vienna': 'at', 'Europe/Prague': 'cz', 'Europe/Istanbul': 'tr', 'Europe/Athens': 'gr', 'Europe/Lisbon': 'pt', 'Europe/Dublin': 'ie', 'Australia/Sydney': 'au', 'Australia/Melbourne': 'au', 'Australia/Perth': 'au', 'Australia/Brisbane': 'au', 'Pacific/Auckland': 'nz', 'America/Toronto': 'ca', 'America/Vancouver': 'ca', 'Asia/Kolkata': 'in', 'Asia/Calcutta': 'in' };
  const TZ_SAME = { 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Katmandu': 'Asia/Kathmandu' };
  const sameTz = (a, b) => (TZ_SAME[a] || a) === (TZ_SAME[b] || b);
  function awayTz() {
    if (activeTrip() || plannedDue()) return null;
    const now = tz(); if (!now || !settings.homeTz || sameTz(now, settings.homeTz) || settings.tzAsked === now) return null;
    const id = TZ_COUNTRY[now]; const c = id ? countryById(id) : null;
    if (c && c[0] === (settings.homeCountry || 'in')) return null;
    return { zone: now, c };
  }
  function awayCards() {
    const PLANE = '<span style="font-size:17px;color:#9CC3E8">✈</span>';
    const p = plannedDue();
    if (p) return nyCard({ key: 'tripgo:' + p.id, cls: 'blue', ic: PLANE, title: `Your ${esc(p.place || p.country)} trip starts ${p.start === todayYmd() ? 'today' : 'on ' + esc(dayLabel(p.start))}`, sub: `Turn on travel mode? Amounts you say will be in ${esc(p.currency)}.`, go: 'Start travel mode', act: 'tripgo', data: { id: p.id } });
    const z = awayTz();
    if (z) return nyCard({ key: 'tz:' + z.zone, cls: 'blue', ic: PLANE, title: `Travelling${z.c ? ' in ' + esc(z.c[1]) : ''}?`, sub: `Your phone is on ${esc(z.c ? z.c[1] : z.zone.split('/').pop().replace(/_/g, ' '))} time.`, go: 'Start a trip', act: 'tzstart' });
    return '';
  }

  // notice when the phone's time zone changes (you landed somewhere) and when it comes back
  // back from a trip: this is home time, unless the phone is clearly still abroad
  function homeTzHere() { const now = tz(); if (!now) return; const id = TZ_COUNTRY[now]; if (!settings.homeTz || (id && id === (settings.homeCountry || 'in'))) settings.homeTz = now; settings.tzAsked = now; } // 1.22: a zone Sterling doesn't know never replaces the home time
  function checkTz() {
    const t = activeTrip(); const now = tz();
    if (!t) { if (now && !settings.homeTz) { settings.homeTz = now; persist(); } return; }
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
    const legend = rows.map(([id, v]) => `<button data-act="sbucket" data-b="${esc(id)}" style="${ui.statsBucket === id ? 'color:var(--bright);font-weight:600' : ''}"><span class="dot" style="background:${bucketInfo(id).color}"></span><span class="grow">${esc(bucketInfo(id).label)}</span><span class="muted">${Math.round(v.total / sum * 100)}%</span><span class="muted" style="display:inline-flex">${ICON.chev}</span></button>`).join('');

    let drill = '';
    if (false && ui.statsBucket && byB[ui.statsBucket]) {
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

    const sTab = statsTab();
    const head = `<div class="between"><h1>Stats</h1><div class="row" style="gap:8px">${sTab === 'spend' ? `<div class="seg" style="width:150px"><button class="${!yearMode ? 'on' : ''}" data-act="speriod" data-p="month">Month</button><button class="${yearMode ? 'on' : ''}" data-act="speriod" data-p="year">Year</button></div>` : ''}${gearBtn()}</div></div>
      <div class="seg stabs" id="statsTabs" role="tablist">${[['spend', 'Spending'], ['budget', 'Budgets'], ['bills', 'Bills']].map(([k, l]) => `<button role="tab" aria-selected="${sTab === k}" class="${sTab === k ? 'on' : ''}" data-act="statstab" data-t="${k}">${l}${k === 'bills' && billsDueNow().length ? `<span class="tabdot" aria-label="${billsDueNow().length} due"></span>` : ''}</button>`).join('')}</div>`;
    if (sTab === 'budget') return `<div class="col" style="gap:14px">${head}${viewBudgets()}</div>`;
    if (sTab === 'bills') return `<div class="col" style="gap:14px">${head}${viewBills()}</div>`;
    return `<div class="col" style="gap:14px">
      ${head}
      ${monthPill(yearMode ? 'year' : 'month', yearMode ? 'statsy' : 'stats', String(label), canNext)}
      <div class="card" style="display:flex;gap:16px;align-items:center">
        <div class="donut" style="background:${donutBg}" role="img" aria-label="Spending by bucket"><div><div class="small muted" style="font-size:11px">Spent</div><div class="num" style="font-size:17px;font-weight:500">${esc(curSym(HOME()).trim())}${kfmt(t.spend)}</div></div></div>
        <div class="legend">${legend || '<div class="small muted">No spending yet</div>'}</div>
      </div>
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
      ${!yearMode && m < todayYmd().slice(0, 7) && entries.some(inPeriod) ? `<button class="btn ghost" data-act="recap" data-m="${m}">See the ${esc(MONTHS[Number(m.slice(5)) - 1])} recap</button>` : ''}
      ${tripCards()}
      ${incomeRows.length ? `<div class="card"><div style="font-weight:600;font-size:13px;margin-bottom:10px">Income by source</div><div class="col" style="gap:8px">${incomeRows.map(([s, v]) => `<div class="between small"><span>${esc(s)}</span><span class="num">${money(v)} <span class="muted">· ${Math.round(v / t.income * 100)}%</span></span></div>`).join('')}</div></div>` : ''}
    </div>`;
  }

  /* ================= Splitwise import (1.17) ================= */
  // Reads a Splitwise group export (Export as spreadsheet). Each row has the cost and, per person, how much they
  // came out ahead (+) or behind (−) on it. Your share is what you were behind by, plus what you paid.
  // Nothing is saved until the check screen; if Sterling's sums don't match Splitwise's total, it won't import.
  const SW_KIND = { plane: 'Flights', hotel: 'Stay', 'bus/train': 'Cabs & trains', taxi: 'Cabs & trains', car: 'Cabs & trains', 'gas/fuel': 'Cabs & trains', parking: 'Cabs & trains', bicycle: 'Cabs & trains', transportation: 'Cabs & trains',
    'dining out': 'Food', groceries: 'Food', liquor: 'Food', 'food and drink': 'Food', clothing: 'Shopping', electronics: 'Shopping', gifts: 'Shopping', games: 'Activities & experiences', movies: 'Activities & experiences', music: 'Activities & experiences', sports: 'Activities & experiences', entertainment: 'Activities & experiences' };
  function parseCsv(text) {
    const rows = []; let row = [], cur = '', q = false;
    text = String(text || '').replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.map(r => r.map(x => x.trim()));
  }
  const swNum = v => { const n = parseFloat(String(v || '').replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : 0; };
  const P = v => Math.round(v * 100); // paise, so sums are exact
  function swDate(v) {
    v = String(v || '').trim(); let m;
    if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    return null;
  }
  function readSplitwise(text) {
    const rows = parseCsv(text).filter(r => r.some(x => x !== ''));
    if (!rows.length) return { error: 'The file is empty.' };
    const head = rows[0].map(x => x.toLowerCase());
    const col = n => head.indexOf(n);
    const iD = col('date'), iDesc = col('description'), iCat = col('category'), iCost = col('cost'), iCur = col('currency');
    if (iD < 0 || iDesc < 0 || iCost < 0 || iCur < 0) return { error: 'This doesn\'t look like a Splitwise export. It should start with the columns Date, Description, Category, Cost, Currency, then one column per person.' };
    const first = Math.max(iD, iDesc, iCat, iCost, iCur) + 1;
    const members = rows[0].slice(first).filter(Boolean);
    if (members.length < 2) return { error: 'The file needs at least two people in the group.' };
    const out = []; let total = null; const totals = {}; const bad = []; let quiet = 0;
    for (let r = 1; r < rows.length; r++) {
      const x = rows[r]; const desc = x[iDesc] || '';
      const nets = members.map((_, j) => P(swNum(x[first + j])));
      if (/^total balance$/i.test(desc)) { total = nets; const c = String(x[iCur] || '').trim().toUpperCase(); totals[/^[A-Z]{3}$/.test(c) ? c : '?'] = nets; continue; } // 1.19: one total per money
      const date = swDate(x[iD]);
      if (!date) { if (desc || x[iCost]) bad.push(`Row ${r + 1}: no date`); continue; }
      const cost = P(swNum(x[iCost]));
      const sum = nets.reduce((a, b) => a + b, 0);
      if (Math.abs(sum) > members.length) { bad.push(`Row ${r + 1} (${desc}): the amounts don't add up`); continue; }
      const cur = /^[A-Z]{3}$/.test((x[iCur] || '').toUpperCase()) ? x[iCur].toUpperCase() : HOME();
      if (!nets.some(n => n)) { quiet++; continue; } // nobody owes anybody for this one
      out.push({ r: r + 1, date, desc: desc.slice(0, 80) || 'Splitwise', cat: (iCat >= 0 ? x[iCat] : '') || '', cost, cur, nets, payment: /^payment$/i.test((iCat >= 0 ? x[iCat] : '') || '') });
    }
    if (quiet) bad.push(`${quiet} row${quiet === 1 ? '' : 's'} where nobody owed anybody`);
    return { members, rows: out, total, totals, bad };
  }
  // what one row means for you: your share, and who owes whom (largest-remainder split when several people paid)
  function swRow(row, me, names) {
    const v = row.nets[me]; const others = row.nets.map((n, j) => [j, n]).filter(([j]) => j !== me);
    const loans = [];
    if (row.payment) {
      if (v > 0) { const to = others.find(([, n]) => n < 0); if (to) loans.push(['repaid_by_me', names[to[0]], v]); }
      else if (v < 0) { const from = others.find(([, n]) => n > 0); if (from) loans.push(['repaid_to_me', names[from[0]], -v]); }
      return { share: 0, loans, paidBy: null, ok: true };
    }
    const payers = row.nets.map((n, j) => [j, n]).filter(([, n]) => n > 0);
    let share, paidBy = null, ok = true;
    if (v <= 0) { share = -v; if (payers.length === 1) { paidBy = names[payers[0][0]]; if (v < 0) loans.push(['borrowed', paidBy, -v]); } else spread(-v, payers, 'borrowed'); }
    else {
      if (payers.length === 1) share = row.cost - v; else { share = null; ok = false; } // you and others both paid: can't tell your share from the file
      spread(v, others.filter(([, n]) => n < 0).map(([j, n]) => [j, -n]), 'lent');
    }
    function spread(amt, among, type) {
      const tot = among.reduce((a, [, n]) => a + n, 0); if (!tot) return;
      let parts = among.map(([j, n]) => [j, Math.floor(amt * n / tot), (amt * n) % tot]); let left = amt - parts.reduce((a, p) => a + p[1], 0);
      parts.sort((a, b) => b[2] - a[2]).forEach(p => { if (left > 0) { p[1]++; left--; } });
      parts.filter(p => p[1] > 0).forEach(([j, n]) => loans.push([type, names[j], n]));
    }
    return { share, loans, paidBy, ok };
  }
  let swx = null;
  function swKey(row) { return 'sw:' + [row.date, row.desc, row.cost, row.cur].join('|').toLowerCase().slice(0, 120); }
  function openSplitwise(step) {
    if (!swx) return;
    const t = tripById(swx.trip); if (!t) { swx = null; return; }
    layer = { kind: 'swx' };
    swx.step = step || swx.step || 1;
    const head = `<div class="between"><button class="iconbtn" data-act="${swx.step > 1 ? 'swback' : 'swclose'}" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Import from Splitwise</h1><span class="small muted" style="width:44px;text-align:right">${swx.step}/4</span></div>`;
    let body = '';
    if (swx.step === 1) {
      body = `<div class="small muted" style="line-height:1.5">For <b style="color:var(--text)">${esc(tripName(t))}</b>. Your share of each expense is added to Travel, and who owes whom shows on the trip and in People.</div>
        <div class="list">${[['Open the group in Splitwise', 'The one for this trip.'], ['Tap the gear (group settings)', 'On the website it’s on the right of the group page.'], ['Choose “Export as spreadsheet”', 'It saves a .csv file. Save it to your phone.'], ['Come back and choose that file', 'Nothing is saved until you’ve checked it.']].map(([a, b], i) => `<div class="field" style="align-items:flex-start;gap:12px"><span class="num" style="width:22px;color:#9CC3E8">${i + 1}</span><span style="flex:1"><span style="display:block">${a}</span><span class="small muted">${b}</span></span></div>`).join('')}</div>
        ${swx.error ? `<div class="card small" style="border-color:var(--bad);color:var(--bad);line-height:1.5">${esc(swx.error)}</div>` : ''}
        <label class="btn" style="display:flex;align-items:center;justify-content:center;cursor:pointer">Choose the file<input type="file" id="swFile" accept=".csv,text/csv,text/comma-separated-values,application/vnd.ms-excel" style="display:none"></label>`;
    } else if (swx.step === 2) {
      body = `<div style="color:var(--bright)">Which one is you?</div><div class="small muted" style="margin-top:-8px">The people in this Splitwise group:</div>
        <div class="list">${swx.data.members.map((m, j) => `<button class="item" data-act="swme" data-j="${j}" style="padding:14px 16px"><span class="grow">${esc(m)}</span>${swx.me === j ? '<span style="color:var(--good)">✓</span>' : `<span class="muted">${ICON.chev}</span>`}</button>`).join('')}</div>`;
    } else if (swx.step === 3) {
      const pool = knownPeople();
      body = `<div style="color:var(--bright)">Who's who?</div><div class="small muted" style="margin-top:-8px;line-height:1.5">So Splitwise's “Rahul M.” and your Rahul are the same person. Pick “new” for someone you haven't logged with.</div>
        <div class="list">${swx.data.members.map((m, j) => j === swx.me ? '' : `<div class="field"><label style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(m)}</label><select data-swmap="${j}" class="setin" style="max-width:55%;min-height:38px;padding:4px 8px;font-size:14px">${pool.map(p => `<option value="${esc(p)}" ${swx.map[j] === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}<option value="" ${!pool.includes(swx.map[j]) ? 'selected' : ''}>New: ${esc(m)}</option></select></div>`).join('')}</div>
        <button class="btn" data-act="swcheck">Next: check it</button>`;
    } else if (swx.step === 4) body = swCheckHtml();
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">${head}${body}</div>`;
  }
  function swPlan() {
    const d = swx.data; const t = tripById(swx.trip); const me = swx.me;
    const names = d.members.map((m, j) => j === me ? 'me' : (swx.map[j] || m.replace(/\s+[A-Z]\.?$/, '') === m ? (swx.map[j] || m) : (swx.map[j] || m)));
    const keys = new Set(entries.map(e => e.raw).filter(r => r && r.startsWith('sw:')));
    const plan = { add: [], skip: 0, unclear: [], dupes: [], expenses: 0, payments: 0, shareP: 0, netP: 0, missingRate: null };
    for (const row of d.rows) {
      const k = swKey(row); if (keys.has(k)) { plan.skip++; continue; }
      if (row.nets[me] === 0) continue; // not your expense
      const rr = swRow(row, me, names);
      plan.netP += row.nets[me];
      if (!rr.ok) plan.unclear.push(row); // 1.19: its share is unclear, but who owes whom still comes in
      const rate = row.cur === HOME() ? 1 : rateFor(row.cur);
      if (!rate) { plan.missingRate = row.cur; }
      const kind = SW_KIND[String(row.cat).toLowerCase()] || (() => { const g = parseText(row.desc + ' 100', Object.assign({ today: new Date(), people: [], incomeSources: [], learn: {} }, parseCtx(), { onTrip: true })); return g.bucket === 'travel' && g.sub ? g.sub : 'Misc'; })();
      // already logged in Sterling? same day (±1), same amount (the bill or your share): link to it instead of adding again
      let dupe = null, whole = false;
      const lo = ymd(new Date(fromYmd(row.date).getTime() - DAY)), hi = ymd(new Date(fromYmd(row.date).getTime() + DAY));
      const amtHome = v => round2(v / 100 * (rate || 1));
      const free = e => e.date >= lo && e.date <= hi && !plan.dupes.some(x => x.e.id === e.id);
      if (!row.payment && rr.share > 0) {
        dupe = entries.find(e => e.type === 'expense' && !e.group && free(e) && (Math.abs(e.amount - amtHome(row.cost)) < 1 || Math.abs(e.amount - amtHome(rr.share)) < 1));
      }
      // 1.22: a split she already made in Sterling ("dinner 9000 split 3 ways"), or a payment she already settled up: it's all there, loans too
      if (!dupe && !row.payment) {
        dupe = entries.find(e => e.type === 'expense' && e.group && free(e) && (e.currency === row.cur && typeof e.splitOrig === 'number' ? Math.abs(e.splitOrig - row.cost / 100) < 1 : Math.abs((e.splitTotal || 0) - amtHome(row.cost)) < 1));
        whole = !!dupe;
      }
      if (row.payment && rr.loans.length) {
        const [type, who, amt] = rr.loans[0];
        dupe = entries.find(e => e.type === type && e.person && personKey(e.person) === personKey(who) && free(e) && Math.abs(e.amount - amtHome(amt)) < 1) || null;
        whole = !!dupe;
      }
      const item = { row, rr, kind, key: k, rate: rate || 1, dupe, link: !!dupe, whole };
      if (dupe) plan.dupes.push({ e: dupe, item });
      if (row.payment) plan.payments++; else if (rr.ok) plan.expenses++;
      plan.shareP += rr.share || 0;
      plan.add.push(item);
    }
    // 1.19: balances are checked money by money; a group in two currencies isn't added up as one
    const curs = [...new Set(d.rows.map(r => r.cur))], netBy = {};
    for (const r of d.rows) if (r.nets[me]) netBy[r.cur] = (netBy[r.cur] || 0) + r.nets[me];
    const tk = Object.keys(d.totals || {});
    plan.multi = curs.length > 1;
    plan.match = !d.total ? null
      : tk.length && !tk.includes('?') ? curs.concat(tk).every(c => (netBy[c] || 0) === ((d.totals[c] || [])[me] || 0))
      : curs.length <= 1 ? (netBy[curs[0]] || 0) === d.total[me] : null;
    if (plan.multi) plan.shareP = plan.add.reduce((a, it) => a + (it.rr.share || 0) * (it.rate || 1), 0);
    plan.names = names;
    return plan;
  }
  function swCheckHtml() {
    const p = swx.plan = swPlan(); const t = tripById(swx.trip); const d = swx.data;
    const fmt = (v, cur) => cur === HOME() ? money2(v / 100) : fmtCur(cur, v / 100);
    // balances after import, per person, for this trip
    const after = {}; for (const [k, b] of Object.entries(tripBalances(swx.trip))) after[k] = { name: b.name, net: P(b.net) };
    for (const it of p.add) if (!(it.whole && it.link)) for (const [type, who, amt] of it.rr.loans) { const k = personKey(who); after[k] = after[k] || { name: who, net: 0 }; const inHome = P(amt / 100 * it.rate); after[k].net += type === 'lent' || type === 'repaid_by_me' ? inHome : -inHome; }
    const bal = Object.values(after).filter(x => Math.abs(x.net) > 0);
    const byKind = {}; for (const it of p.add) if (!it.row.payment && it.rr.share > 0) byKind[it.kind] = (byKind[it.kind] || 0) + 1;
    const blocked = p.match === false || p.missingRate || (!p.add.length);
    return `<div class="card"><div class="small muted">From ${esc(d.members[swx.me])}'s side of the group</div>
        <div class="between" style="margin-top:8px"><span>${p.expenses} expense${p.expenses === 1 ? '' : 's'}${p.payments ? ` · ${p.payments} payment${p.payments === 1 ? '' : 's'}` : ''}</span><span class="small muted">${p.skip ? p.skip + ' already imported' : ''}</span></div>
        <div class="between" style="margin-top:6px"><span>Your share, added to Travel</span><span class="num" style="color:var(--bright)">${fmt(p.shareP, p.multi ? HOME() : d.rows[0] ? d.rows[0].cur : HOME())}</span></div></div>
      ${d.total && p.match !== null && (!p.multi || p.match === false) ? `<div class="card" style="border-color:${p.match ? '#24503A' : 'var(--bad)'}"><div class="between"><span>${p.match ? '✓ Matches Splitwise' : '✕ Doesn\'t match Splitwise'}</span><span class="num">${d.total[swx.me] >= 0 ? 'you get back ' : 'you owe '}${fmt(Math.abs(d.total[swx.me]), d.rows[0] ? d.rows[0].cur : HOME())}</span></div><div class="small muted" style="margin-top:6px;line-height:1.5">${p.match ? 'Sterling worked out the same overall balance for you as Splitwise did.' : 'Sterling\'s sums come out different from Splitwise\'s total, so nothing will be imported. Some rows may not have been read correctly.'}</div></div>`
        : `<div class="card small" style="color:var(--warn);line-height:1.5">This file has no “Total balance” row, so Sterling can't double-check it against Splitwise. Look over the numbers before importing.</div>`}
      ${p.missingRate ? `<div class="card small" style="color:var(--bad);line-height:1.5">Some amounts are in ${esc(p.missingRate)}. Add the ${esc(p.missingRate)} rate in Settings → Money & travel first.</div>` : ''}
      ${bal.length ? `<div class="cap">Settle up, after importing</div><div class="list">${bal.map(x => `<div class="field"><span>${x.net > 0 ? esc(x.name) + ' owes you' : 'You owe ' + esc(x.name)}</span><span class="num" style="color:${x.net > 0 ? 'var(--warn)' : 'var(--text)'}">${money2(Math.abs(x.net) / 100)}</span></div>`).join('')}</div>` : ''}
      ${p.dupes.length ? `<div class="cap">Already in Sterling</div><div class="small muted" style="margin-top:-8px;line-height:1.5">These look like things you logged yourself. Sterling will update them with the split instead of adding them twice.</div>
        <div class="list">${p.dupes.map(({ e, item }, i) => `<label class="field" style="gap:10px"><input type="checkbox" data-swdupe="${i}" ${item.link ? 'checked' : ''} style="width:20px;height:20px"><span style="flex:1;min-width:0"><span style="display:block">${esc(e.title || 'Expense')} · ${esc(dayLabel(e.date))}</span><span class="small muted">Splitwise: ${esc(item.row.desc)} · ${fmt(item.row.cost, item.row.cur)}</span></span></label>`).join('')}</div>` : ''}
      ${Object.keys(byKind).length ? `<div class="cap">In Travel as</div><div class="list">${Object.entries(byKind).map(([k, n]) => `<div class="field"><span>${esc(k)}</span><span class="muted small">${n}</span></div>`).join('')}</div>` : ''}
      ${p.unclear.length ? `<div class="card small" style="color:var(--warn);line-height:1.5">${p.unclear.length} expense${p.unclear.length === 1 ? '' : 's'} had more than one payer, including you, so your share can't be read from the file: ${esc(p.unclear.map(r => r.desc).join(', '))}. Who owes whom is still counted; add your share for ${p.unclear.length === 1 ? 'it' : 'them'} by hand.</div>` : ''}
      ${d.bad.length ? `<div class="card small muted" style="line-height:1.5">Skipped: ${esc(d.bad.join('; '))}.</div>` : ''}
      <button class="btn" data-act="swdo" ${blocked ? 'disabled style="opacity:.4"' : ''}>${p.add.length ? `Import ${p.add.length} into ${esc(tripName(t))}` : 'Nothing new to import'}</button>
      <button class="btn ghost" data-act="swclose">Cancel</button>`;
  }
  function swImport() {
    const p = swx.plan; if (!p || p.match === false || p.missingRate || !p.add.length) return;
    const t = tripById(swx.trip); const made = [], changed = [];
    const now = Date.now(); let i = 0;
    for (const it of p.add) {
      const { row, rr } = it; const r = it.rate; const foreign = row.cur !== HOME();
      const conv = v => round2(v / 100 * r); const orig = v => foreign ? v / 100 : null;
      const group = uid();
      let ex = null;
      if (it.whole && it.link) { // 1.22: already split or settled in Sterling: mark it as imported, add nothing
        const e = it.dupe; changed.push(JSON.parse(JSON.stringify(e)));
        Object.assign(e, { trip: e.trip || swx.trip, raw: it.key }); enqueue({ op: 'upsert', id: e.id, entry: e }); continue;
      }
      if (!row.payment && rr.share > 0) {
        if (it.dupe && it.link) {
          const e = it.dupe; changed.push(JSON.parse(JSON.stringify(e)));
          Object.assign(e, { amount: conv(rr.share), origAmount: orig(rr.share), currency: row.cur, rate: foreign ? r : null, splitTotal: conv(row.cost), group, paidBy: rr.paidBy, trip: swx.trip, bucket: 'travel' in (bucketById('travel') ? { travel: 1 } : {}) ? 'travel' : e.bucket, sub: bucketById('travel') ? it.kind : e.sub, raw: it.key });
          enqueue({ op: 'upsert', id: e.id, entry: e }); ex = e;
        } else {
          ex = { id: uid(), date: row.date, type: 'expense', amount: conv(rr.share), currency: row.cur, origAmount: orig(rr.share), rate: foreign ? r : null, trip: swx.trip, bucket: bucketById('travel') ? 'travel' : 'misc', sub: bucketById('travel') ? it.kind : null, person: null, title: row.desc, note: 'From Splitwise', raw: it.key, createdAt: now + i++, group, splitTotal: conv(row.cost), paidBy: rr.paidBy };
          made.push(ex);
        }
      }
      for (const [type, who, amt] of rr.loans) made.push({ id: uid(), date: row.date, type, amount: conv(amt), currency: row.cur, origAmount: orig(amt), rate: foreign ? r : null, trip: swx.trip, bucket: 'loans', sub: null, person: who, title: row.payment ? 'Splitwise payment' : 'Split: ' + row.desc, note: '', raw: ex ? '' : it.key, createdAt: now + i++, group: row.payment ? null : group, splitTotal: null });
    }
    for (const e of made) upsert(e);
    setUndo(() => { for (const e of made) removeEntry(e.id); for (const o of changed) upsert(o); });
    swx = null; persist(); closeLayer(); render(); openTripView(t.id); sync(false);
    { const ds = made.concat(changed).map(e => e.date).sort(); if (ds.length) undoSpot = { date: ds[ds.length - 1] }; }
    toast(`Imported from Splitwise · ${p.add.length} item${p.add.length === 1 ? '' : 's'}`, true);
  }

  /* ================= a bucket's own screen (1.17) ================= */
  // tap a bucket in Stats: its total, sub-bucket bars, and every expense in it for the month (or year)
  /* ---------- 1.17.4: month pill and month picker ---------- */
  const TAB_NAME = { home: 'Home', activity: 'Activity', stats: 'Stats', people: 'People' };
  const crumb = name => name ? `<div class="crumb">from ${esc(name)}</div>` : '';
  function monthPill(act, ctx, label, canNext) {
    return `<div class="mpill"><button class="ar" data-act="${act}" data-n="-1" aria-label="Previous">${ICON.left}</button>
      <button class="mid" data-act="mpick" data-k="${ctx}" aria-label="${esc(label)}: pick a ${/y$/.test(ctx) ? 'year' : 'month'}">${esc(label)}</button>
      <button class="ar" data-act="${act}" data-n="1" aria-label="Next" ${canNext ? '' : 'disabled'}>${ICON.right}</button></div>`;
  }
  let mpick = null; // { k, y }
  function pickTotals(k) {
    const bid = /^bview/.test(k) && layer && layer.kind === 'bview' ? layer.id : null; const by = {};
    for (const e of entries) { if (bid && e.bucket !== bid) continue; const sp = effect(e).spend; if (sp) by[e.date.slice(0, 7)] = (by[e.date.slice(0, 7)] || 0) + sp; }
    return by;
  }
  function firstYear() { let y = new Date().getFullYear(); for (const e of entries) { const ey = Number(e.date.slice(0, 4)); if (ey && ey < y) y = ey; } return y; }
  function openMonthPicker(k, y) {
    const now = todayYmd().slice(0, 7), nowY = Number(now.slice(0, 4)), y0 = firstYear(), by = pickTotals(k);
    if (/y$/.test(k)) { // Year view: pick a year
      const cur = ui.statsYear; const years = []; for (let yy = nowY; yy >= y0; yy--) years.push(yy);
      const tot = yy => Object.entries(by).filter(([m]) => m.slice(0, 4) === String(yy)).reduce((a, [, v]) => a + v, 0);
      mpick = { k, y: cur };
      showSheet(`<div class="grab"></div><h1 style="font-size:18px">Pick a year</h1><div class="mgrid" style="grid-template-columns:repeat(3,1fr)">${years.map(yy => { const v = tot(yy); return `<button data-act="mgo" data-y="${yy}" class="${v ? '' : 'empty'}${yy === cur ? ' on' : ''}">${yy}<small>${v ? money(v) : '—'}</small></button>`; }).join('')}</div>
        <button class="btn" data-act="mgo" data-y="${nowY}" style="margin-top:14px">This year · ${nowY}</button>`);
      return;
    }
    const sel = ui.month; y = y || Number(sel.slice(0, 4)); mpick = { k, y };
    showSheet(`<div class="grab"></div><div class="myear"><button data-act="mpy" data-n="-1" aria-label="Previous year" ${y > y0 ? '' : 'disabled'}>${ICON.left}</button><b>${y}</b><button data-act="mpy" data-n="1" aria-label="Next year" ${y < nowY ? '' : 'disabled'}>${ICON.right}</button></div>
      <div class="mgrid">${MONTHS.map((mn, i) => { const ym = `${y}-${String(i + 1).padStart(2, '0')}`; if (ym > now) return `<button class="off" disabled>${mn.slice(0, 3)}<small>—</small></button>`; const v = by[ym] || 0;
        return `<button data-act="mgo" data-m="${ym}" class="${v ? '' : 'empty'}${ym === sel ? ' on' : ''}${ym === now ? ' now' : ''}" aria-label="${mn} ${y}">${mn.slice(0, 3)}<small>${v ? money(v) : '—'}</small></button>`; }).join('')}</div>
      <button class="btn" data-act="mgo" data-m="${now}" style="margin-top:14px">This month · ${esc(monthLabel(now))}</button>`);
  }
  function monthGo(el) {
    const k = mpick ? mpick.k : ''; mpick = null; closePicker();
    if (el.dataset.y) ui.statsYear = Number(el.dataset.y); else ui.month = el.dataset.m;
    if (k === 'act') { ui.actDay = null; render(); window.scrollTo(0, 0); }
    else if (/^bview/.test(k)) { ui.bvSub = null; if (layer && layer.kind === 'bview') openBucketView(layer.id); render(); }
    else render();
  }
  function openBucketView(id) {
    const bi = bucketInfo(id);
    const yearMode = ui.statsPeriod === 'year'; const m = ui.month; const y = String(ui.statsYear);
    const inPeriod = yearMode ? (e => e.date.slice(0, 4) === y) : (e => e.date.slice(0, 7) === m);
    const label = yearMode ? y : monthLabel(m);
    const canNext = yearMode ? ui.statsYear < new Date().getFullYear() : m < todayYmd().slice(0, 7);
    if (!layer || layer.kind !== 'bview' || layer.id !== id) { ui.bvSub = ui.bvSub || null; }
    layer = { kind: 'bview', id };
    const all = entries.filter(e => e.bucket === id && inPeriod(e) && effect(e).spend);
    const total = all.reduce((x, e) => x + effect(e).spend, 0);
    const isTravel = id === 'travel' || id === 'famtravel';
    const tab = isTravel ? (ui.bvTab || 'trips') : 'subs';
    const kindOf = e => id === 'famtravel' ? (FT_SUB[e.sub] || e.sub || 'Misc') : (e.sub || 'General');
    const whoOf = e => { const t = e.trip && tripById(e.trip); return t ? WHO[tripWho(t)] : 'Not on a trip'; };
    const tripOf = e => { const t = e.trip && tripById(e.trip); return t ? tripName(t) : 'Not on a trip'; };
    const keyFn = tab === 'trips' ? tripOf : tab === 'who' ? whoOf : kindOf;
    const groups = {}; for (const e of all) { const k = keyFn(e); groups[k] = (groups[k] || 0) + effect(e).spend; }
    const rows = Object.entries(groups).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]); const max = rows.length ? rows[0][1] : 1;
    const tripIdByName = {}; if (tab === 'trips') for (const e of all) if (e.trip && tripById(e.trip)) tripIdByName[tripName(tripById(e.trip))] = e.trip;
    const list = sortDesc(all.filter(e => !ui.bvSub || keyFn(e) === ui.bvSub));
    const days = {}; for (const e of list) (days[e.date] = days[e.date] || []).push(e);
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      ${crumb(TAB_NAME[ui.view])}<div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px" class="row">${bicon(id, bi.color, 20)}<span style="margin-left:8px">${esc(bi.label)}</span></h1><span style="width:44px"></span></div>
      ${monthPill('bvnav', yearMode ? 'bviewy' : 'bview', String(label), canNext)}
      <div class="card"><div class="small muted">${isTravel ? 'Your share only' : 'Spent'}</div><div class="num" style="font-size:32px;margin-top:4px;color:var(--bright)">${money(total)}</div><div class="small muted" style="margin-top:4px">${all.length} expense${all.length === 1 ? '' : 's'}</div></div>
      ${isTravel ? `<div class="seg"><button class="${tab === 'trips' ? 'on' : ''}" data-act="bvtab" data-t="trips">Trips</button><button class="${tab === 'subs' ? 'on' : ''}" data-act="bvtab" data-t="subs">Spent on</button><button class="${tab === 'who' ? 'on' : ''}" data-act="bvtab" data-t="who">Who with</button></div>` : ''}
      ${rows.length ? `<div class="card"><div class="between" style="margin-bottom:8px"><span style="font-weight:600">${tab === 'trips' ? 'Trips' : tab === 'who' ? 'Who you went with' : 'Spent on'}</span>${ui.bvSub ? '<button class="minilink" data-act="bvsub" data-k="">Show all</button>' : `<span class="small muted">tap to ${tab === 'trips' ? 'open' : 'filter'}</span>`}</div>
        ${rows.map(([k, v]) => { const tid = tab === 'trips' && tripIdByName[k]; return `<button class="legrow" ${tid ? `data-act="tripopen" data-id="${esc(tid)}"` : `data-act="bvsub" data-k="${esc(k)}"`} style="display:block;width:100%;padding:6px 0;${ui.bvSub && ui.bvSub !== k ? 'opacity:.45' : ''}"><span class="between small"><span>${tab === 'trips' && tid ? '✈ ' : ''}${esc(k)}${tid ? ` <span class="whochip ${tripWho(tripById(tid))}" style="margin-left:4px">${WHO[tripWho(tripById(tid))]}</span>` : ''}</span><span class="row" style="gap:6px"><span class="num">${money(v)}</span>${tid ? `<span class="muted">${ICON.chev}</span>` : ''}</span></span><span class="bar" style="display:block;margin-top:6px;height:5px"><i style="width:${Math.max(2, v / max * 100)}%;background:${bi.color}"></i></span></button>`; }).join('')}</div>` : ''}
      ${list.length ? Object.keys(days).map(d => `<div class="between cap" style="margin-top:4px"><span>${esc(dayLabel(d))}</span><span class="num" style="letter-spacing:0">${dayTot(days[d].reduce((x, e) => x + effect(e).spend, 0))}</span></div><div class="list">${days[d].map(entryRow).join('')}</div>`).join('')
        : `<div class="card small muted">Nothing in ${esc(bi.label)} for ${esc(label)}.</div>`}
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
    // 1.22: a lakh or crore amount steps down from 26px so it stays inside its half-width card
    const bigFit = t => Math.max(13, Math.min(26, Math.floor(((innerWidth - 46) / 2 - 34) / (t.length * 0.62))));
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
      <div class="between"><h1>People</h1>${gearBtn()}</div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
        <div class="card"><div class="small muted">Owed to you</div><div class="num" style="font-size:${bigFit(money(owed))}px;color:var(--warn);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${money(owed)}</div><div class="small muted" style="margin-top:2px">${plural(open.filter(p => p.net > 0).length, 'person', 'people')}</div></div>
        <div class="card"><div class="small muted">You owe</div><div class="num" style="font-size:${bigFit(money(owe))}px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${money(owe)}</div><div class="small muted" style="margin-top:2px">${owe ? plural(open.filter(p => p.net < 0).length, 'person', 'people') : 'All clear'}</div></div>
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
    // grouped by trip: each line is the expense behind it, so you can see exactly what makes up the total
    const byTrip = new Map(); const loose = [];
    for (const e of sortDesc(p.items.slice())) { if (e.trip && tripById(e.trip)) { if (!byTrip.has(e.trip)) byTrip.set(e.trip, []); byTrip.get(e.trip).push(e); } else loose.push(e); }
    const line = e => {
      const ex = e.group ? entries.find(x => x.group === e.group && x.type === 'expense') : null;
      const v = effect(e).owed;
      const title = e.type === 'repaid_to_me' ? 'Paid you back' : e.type === 'repaid_by_me' ? 'You paid them back' : ex ? (ex.title || bucketInfo(ex.bucket).label) : (e.title || TYPES[e.type].label);
      const sub = ex ? `${dayLabel(ex.date)} · ${ex.paidBy ? esc(ex.paidBy) + ' paid' : 'you paid'} ${money2(ex.splitTotal || ex.amount)}${ex.splitN ? ' · ' + ex.splitN + ' ways' : ''}` : `${dayLabel(e.date)} · ${TYPES[e.type].label}`;
      const what = e.type === 'lent' ? 'their share' : e.type === 'borrowed' ? 'your share' : 'settled';
      return `<button class="item" data-act="edit" data-id="${esc(ex ? ex.id : e.id)}"><div class="grow"><div class="t">${esc(title)}</div><div class="s">${sub}</div></div><div class="num" style="text-align:right;color:${v > 0 ? 'var(--warn)' : 'var(--text)'};font-size:15px;white-space:nowrap">${v > 0 ? '+' : '−'}${money2(Math.abs(v))}<div class="s">${what}</div></div></button>`;
    };
    const sections = [...byTrip.entries()].map(([tid, list]) => {
      const t = tripById(tid); const bal = (tripBalances(tid)[k] || { net: 0 }).net;
      return `<div class="between cap" style="margin-top:4px"><span>✈ ${esc(tripName(t))}</span><span style="letter-spacing:0;text-transform:none">${Math.abs(bal) <= 0.005 ? 'settled' : bal > 0 ? 'owes you ' + money2(bal) : 'you owe ' + money2(-bal)}</span></div>
        <div class="list">${list.map(line).join('')}${Math.abs(bal) > 0.005 ? `<div class="field" style="justify-content:flex-end"><button class="chip" data-act="settle" data-t="${esc(tid)}" data-p="${esc(p.name)}" style="border-color:#2C3E52;color:#9CC3E8">Settle ${esc(t.place || t.country || 'trip')}</button></div>` : ''}</div>`;
    }).join('');
    $('#layer').innerHTML = `<div class="overlay">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">${esc(p.name)}</h1><span style="width:44px"></span></div>
      <div style="text-align:center;padding:10px 0"><div class="small muted">${Math.abs(p.net) <= 0.5 ? 'Settled' : theyOwe ? 'Owes you' : 'You owe'}</div><div class="num" style="font-size:44px;color:${theyOwe ? 'var(--warn)' : 'var(--bright)'}">${money2(Math.abs(p.net))}</div>${byTrip.size ? `<div class="small muted">from ${byTrip.size} trip${byTrip.size > 1 ? 's' : ''}${loose.length ? ' and other loans' : ''}</div>` : ''}</div>
      ${Math.abs(p.net) > 0.5 ? `<button class="btn" data-act="repay" data-k="${esc(k)}">${theyOwe ? 'Record money you got back' : 'Record money you paid back'}</button>` : ''}
      ${sections}
      ${loose.length ? `<div class="cap">${byTrip.size ? 'Not on a trip' : 'History'}</div><div class="list">${loose.map(entryRow).join('')}</div>` : ''}
      ${byTrip.size ? `<div class="small muted" style="line-height:1.5">+ is ${esc(p.name)}'s share of something you paid. − is your share of something they paid. Tap one to see or change it.</div>` : ''}
    </div>`;
  }
  function openSettle(tid, name) {
    const t = tripById(tid); const k = personKey(name); const p = tripBalances(tid)[k]; if (!t || !p || Math.abs(p.net) <= 0.005) return;
    const owes = p.net > 0; const amt = Math.abs(p.net);
    showSheet(`<div class="grab"></div><h1 style="font-size:18px">Settle up with ${esc(p.name)}</h1>
      <div class="small muted" style="margin-top:-6px">${esc(tripName(t))} · ${owes ? esc(p.name) + ' owes you ' + money2(amt) : 'you owe ' + esc(p.name) + ' ' + money2(amt)}</div>
      <button class="btn" data-act="settledo" data-t="${esc(tid)}" data-p="${esc(p.name)}" data-v="all">${owes ? esc(p.name) + ' paid me ' + money2(amt) : 'I paid ' + esc(p.name) + ' ' + money2(amt)}</button>
      <div class="row" style="gap:8px"><input id="settleAmt" class="setin" inputmode="decimal" placeholder="${owes ? 'Paid part? Amount' : 'Paid part? Amount'}" style="flex:1;min-width:0"><button class="btn ghost" data-act="settledo" data-t="${esc(tid)}" data-p="${esc(p.name)}" data-v="part" style="width:auto;min-height:44px;padding:0 16px">Save</button></div>
      <button class="btn ghost" data-act="closepicker">Cancel</button>
      <div class="small muted" style="line-height:1.5">This only records the payment in Sterling. It doesn't move any money.</div>`);
  }
  function doSettle(tid, name, part) {
    const k = personKey(name); const p = tripBalances(tid)[k]; const t = tripById(tid); if (!p || !t) return;
    const owes = p.net > 0; const max = Math.abs(p.net);
    let amt = max;
    if (part) {
      const v = numIn((($('#settleAmt') || {}).value));
      if (!(v > 0)) { fieldError('#settleAmt', 'Type how much was paid'); return; }
      if (round2(v) > round2(max) + 0.004) { fieldError('#settleAmt', `That's more than ${owes ? p.name + ' owes you' : 'you owe ' + p.name} on this trip (${money2(max)})`); return; }
      amt = round2(v);
    }
    const e = { id: uid(), date: todayYmd(), type: owes ? 'repaid_to_me' : 'repaid_by_me', amount: amt, currency: HOME(), origAmount: null, rate: null, trip: tid, bucket: 'loans', sub: null, person: p.name, title: `Settled up · ${tripName(t)}`, note: '', createdAt: Date.now(), group: null, splitTotal: null };
    upsert(e); setUndo(() => removeEntry(e.id));
    persist(); closePicker(); render(); refreshLayer(); sync(false);
    undoSpot = { near: '#settleCard' };
    toast(owes ? `${p.name} paid you ${money2(amt)}` : `You paid ${p.name} ${money2(amt)}`, true);
  }


  /* ================= log something: Scan · Speak · Type ================= */
  // Speak uses the iPhone keyboard's own mic (🎤 on the keyboard). The web speech engine in home-screen apps
  // proved unreliable, so Sterling doesn't use it.
  let quickDraft = null; let quickMany = null; let scanBusy = false;
  function logTabs(mode) {
    const tab = (m, label, icon) => `<button class="${mode === m ? 'on' : ''}${m === 'speak' ? ' mid' : ''}" data-act="logmode" data-m="${m}" aria-pressed="${mode === m}">${icon}${label}</button>`;
    return `<div class="logtabs" role="group" aria-label="How to log">${tab('scan', 'Scan', ICON.cam)}${tab('speak', 'Speak', ICON.micS)}${tab('type', 'Type', ICON.kb)}</div>`;
  }
  function openCapture(prefill, opts) {
    opts = opts || {};
    const mode = opts.mode || 'speak';
    if (mode === 'type') { openManual(true); return; }
    layer = { kind: 'capture', mode, saved: opts.saved || '' }; quickDraft = null; quickMany = null;
    siriCur = mode === 'speak' && opts.siri ? opts.siri : null;
    if (!(mode === 'scan' && opts.keep && scanJobs.length)) dropScans();
    if (mode === 'speak') { settings.kbHints = (settings.kbHints || 0) + 1; persist(); warmAI(); }
    // 1.22: no Saved strip and no Undo after saving from Speak or Scan (the owner's call: you've just checked the card); the Save button says ✓ Saved instead (savedThen)
    const savedCard = false ? `<div class="card row" id="savedCard" role="status" style="position:relative;overflow:hidden;gap:12px;border-color:#23402F;background:#122019;padding:10px 10px 10px 16px"><span style="color:var(--good)">${ICON.check}</span><div class="grow small" style="flex:1">${esc(opts.saved)}</div>${opts.undo && undoFn ? '<button class="btn" data-act="undo" style="width:auto;min-height:36px;padding:0 14px;font-size:13px">Undo</button><span class="cd"></span>' : ''}</div>` : '';
    const body = mode === 'scan' ? scanBody(opts.problem) : `
      <textarea class="say" id="say" placeholder="“Swiggy 450”&#10;“Lent Rahul 2,000”&#10;“Northwind paid 1,200 dollars”" autocapitalize="sentences">${esc(prefill || '')}</textarea>
      <div id="quickPreview"></div>
      <div style="flex:1"></div>
      <div class="small muted" id="capHint" style="text-align:center;line-height:1.5"></div>
      <button class="micbig" id="micBtn" data-act="kbfocus" aria-label="Open the keyboard to dictate">${ICON.mic}</button>`;
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Close">${ICON.x}</button><span class="cap" id="capState">Log something</span><span style="width:44px"></span></div>
      ${logTabs(mode)}
      ${savedCard}
      ${siriCur ? siriCard() : ''}
      ${body}
    </div>`;
    if (mode === 'scan' && opts.keep && scanJobs.length) { scanList(); return; }
    if (mode !== 'speak') return;
    setCapUI();
    if (opts.keep && opts.keep.length > 1) { quickMany = opts.keep; renderQuick(quickDraft = opts.keep[0]); }
    else if (prefill) showQuickPreview();
    else { const b = $('#say'); if (b) b.focus(); } // same tap that opened this: iPhone allows the keyboard to come up
  }
  function setCapUI() {
    const s = $('#capState'); const h = $('#capHint');
    if (s) { if (quickDraft) s.textContent = 'Check and save'; else if (s.textContent !== 'Saved') s.textContent = 'Log something'; }
    if (h) h.innerHTML = quickDraft ? '' : (settings.kbHints || 0) <= 6 ? 'Tap <b>🎤 on your keyboard</b> (bottom right) and speak.<br>The preview fills in as you talk.' : '';
  }
  function openManual(fromLog) {
    closeLayer();
    draft = { type: 'expense', amount: null, currency: parseCtx().currency, rate: rateFor(parseCtx().currency) || null, date: todayYmd(), bucket: 'misc', sub: null, person: null, note: '', raw: '', split: null, warnBucket: false, manual: true, fromLog: !!fromLog, tripTag: !!activeTrip() };
    parsedCat = null; editingId = null; openReview(); wantRate(draft);
    const a = $('#f_amt'); if (a) a.focus();
  }

  /* ---------- Scan a bill: the photo goes to Gemini through your own sheet script and isn't kept ---------- */
  function geminiOn() { return !!(gemKey() || (settings.aiOn && settings.sheetUrl)); }
  function scanBody(problem) {
    if (!geminiOn()) return `
      <div class="card" style="text-align:center;padding:22px 18px">
        <div style="font-size:26px;color:var(--plat)">✦</div>
        <div style="font-weight:600;color:var(--bright);margin-top:6px;font-size:16px">Connect Gemini to scan bills</div>
        <div class="small muted" style="margin-top:6px;line-height:1.55">Reading a photo needs Gemini. It takes about 4 minutes, and your key stays on this phone.</div>
      </div>
      <button class="btn" data-act="setsec" data-s="gemini">Show me how</button>`;
    if (settings.aiScan === false) return `
      <div class="card" style="text-align:center;padding:22px 18px"><div style="font-weight:600;color:var(--bright)">Reading receipts is switched off</div>
      <div class="small muted" style="margin-top:6px;line-height:1.55">Turn it back on in Settings → Gemini.</div></div>
      <button class="btn ghost" data-act="setsec" data-s="gemini">Open Gemini settings</button>`;
    return `<div id="scanArea" class="col" style="gap:12px">
      ${problem ? `<div class="card small" style="border-color:#4A3E26;background:#1C1912;color:#E9DDBF;line-height:1.5">${esc(problem)}${problem === scanProblem('old') ? SCRIPT_HOW : ''}</div>` : ''}
      <div class="card"><div style="font-weight:600;color:var(--bright)">Snap a bill, receipt or screenshot</div><div class="small muted" style="margin-top:4px;line-height:1.5">Gemini reads the amount, shop and date, and picks the bucket. You check it, then save. You can choose up to 10 photos at once.</div></div>
      <label class="btn" style="display:flex;align-items:center;justify-content:center;gap:8px">${ICON.cam}Take photo<input type="file" id="scanCam" accept="image/*" capture="environment" style="display:none"></label>
      <label class="btn ghost" style="display:flex;align-items:center;justify-content:center">Choose from Photos<input type="file" id="scanPick" accept="image/*" multiple style="display:none"></label>
      <div class="small muted" style="text-align:center;line-height:1.5">The photo goes to Gemini through your own sheet script and isn’t saved anywhere.</div>
    </div>
    <div id="quickPreview"></div>`;
  }
  // Phone photos are large: shrink to ~1600 px as JPEG so the upload to your sheet script stays small.
  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file); const im = new Image();
      im.onload = () => {
        try {
          const max = 1600; const k = Math.min(1, max / Math.max(im.naturalWidth || 1, im.naturalHeight || 1));
          const w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          const g = c.getContext('2d'); g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
          const data = c.toDataURL('image/jpeg', 0.7).split(',')[1];
          URL.revokeObjectURL(url); resolve({ mime: 'image/jpeg', data });
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
      im.src = url;
    });
  }
  // 1.18: several bill photos. Each is read on its own (2 at a time through the sheet script, 3 with the phone key) and
  // the rows fill in as they finish. Repeats and non-bills are flagged, never dropped silently, with strict rules:
  // the same photo (the identical picture) is a repeat; the same shop, amount and day "looks like a repeat"; anything else isn't.
  // Photos are never kept: only a short fingerprint of each saved photo stays on this phone, to spot the same photo again.
  const SCAN_MAX = 10, SCANNED = 'xt_scanned';
  let scanJobs = [], scanSeq = 0, scanRunning = 0, scanStop = null;
  async function photoHash(file) {
    try { const h = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(h).slice(0, 12), x => x.toString(16).padStart(2, '0')).join(''); }
    catch (_) { return 'f' + file.size + '-' + (file.lastModified || 0) + '-' + String(file.name || '').slice(-40); }
  }
  function scannedList() { try { const v = JSON.parse(localStorage.getItem(SCANNED) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } }
  function rememberScan(hash, id) { if (!hash || !id) return; try { localStorage.setItem(SCANNED, JSON.stringify(scannedList().filter(x => x[0] !== hash).concat([[hash, id]]).slice(-300))); } catch (_) {} }
  function savedFromPhoto(hash) { const x = hash && scannedList().find(y => y[0] === hash); return (x && entries.find(e => e.id === x[1])) || null; }
  // the same shop: a shared word that names the place ("DMart", "Toit"), not one that describes it ("dinner", "groceries", "store")
  const SHOP_GENERIC = new Set('the and with from for pvt ltd private limited india store stores shop shopping restaurant cafe bill invoice receipt tax retail company inc llp food foods services service enterprises traders mart super market supermarket dinner lunch breakfast brunch snacks snack groceries grocery coffee tea order orders tip tips cab taxi ride fuel petrol diesel medicine medicines pharmacy delivery payment paid upi purchase items item total new centre center hotel kitchen bar house express online plus refund fee fees charges charge recharge subscription monthly'.split(' '));
  const shopWords = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !/^\d+$/.test(w) && !SHOP_GENERIC.has(w));
  const sameShop = (a, b) => { const A = shopWords(a); if (!A.length) return false; const B = shopWords(b); return A.some(w => B.includes(w)); };
  // the same money, in the bill's own currency (a split counts by the whole bill)
  const sameMoney = (e, d) => {
    const ec = e.currency || HOME(); // a bill that doesn't show its currency (on a trip) could be in either money
    if (d.amount == null || !(whereWait(d) ? [d.where.trip, HOME()] : [d.currency]).includes(ec)) return false;
    const v = ec !== HOME() ? [e.origAmount, e.splitOrig] : [e.amount, e.splitTotal, e.splitOrig];
    return v.some(x => typeof x === 'number' && Math.abs(x - d.amount) < 0.005);
  };
  // "looks like a repeat": an entry you already have with the same shop, the same amount and the same day
  function repeatOf(d, shop) {
    if (!d || d.amount == null || !d.date) return null;
    const names = [shop, d.title].filter(Boolean);
    return entries.find(e => e.date === d.date && e.type === d.type && (e.type === 'expense' || e.type === 'refund') && sameMoney(e, d) && names.some(n => sameShop(n, e.title))) || null;
  }
  const sameBill = (x, y) => !!(x.d && y.d && x.d.date === y.d.date && x.d.currency === y.d.currency && x.d.amount != null && y.d.amount != null && Math.abs(x.d.amount - y.d.amount) < 0.005 && sameShop(x.shop || x.d.title, y.shop || y.d.title));
  const entryMoney = e => e.currency && e.currency !== HOME() && e.origAmount != null ? fmtCur(e.currency, e.origAmount) : money2(typeof e.splitTotal === 'number' ? e.splitTotal : e.amount);
  function dropScans() { scanJobs.forEach(j => { if (j.url) try { URL.revokeObjectURL(j.url); } catch (_) {} }); scanJobs = []; scanStop = null; scanSeq = 0; }
  function scanThumb(f) { try { return URL.createObjectURL(f); } catch (_) { return ''; } }
  function scanProblem(e) {
    return e === 'image' ? 'Couldn’t open that photo. Try another one.'
      : e === 'blocked' ? 'Your Gemini key is locked to a different website. In Google Cloud, add sj88-tech.github.io/* to its website list.'
      : e === 'key' ? 'Google didn’t accept your Gemini key. Check it in Settings → Gemini.'
      : e === 'limit' ? 'Google says your Gemini key is out of quota. Check billing in AI Studio.'
      : e === 'busy' ? 'Gemini is busy right now. Wait a moment and try again.'
      : e === 'gone' ? 'Gemini isn’t available for this key or in your country. Check it in Settings → Gemini.'
      : e === 'notbill' ? 'That doesn’t look like a bill or receipt. Try again with the total in the photo.'
      : e === 'old' ? 'Your sheet script needs the latest version before it can read bills.'
      : e === 'offline' ? 'You’re offline. Scanning needs the internet.'
      : 'Couldn’t read that one. Try again with the whole bill in the photo, or use Type.';
  }
  async function addScans(files) {
    files = Array.from(files || []); if (!files.length || scanBusy) return;
    const room = SCAN_MAX - scanJobs.length;
    if (room <= 0) { snack('Up to 10 photos at a time. Save these first.', 'warn'); return; }
    if (files.length > room) { snack(`Took the first ${room}: up to 10 photos at a time`, 'warn'); files = files.slice(0, room); }
    const fresh = []; let twice = 0;
    for (const f of files) {
      const hash = await photoHash(f);
      if (scanJobs.concat(fresh).some(j => j.hash === hash)) { twice++; continue; } // the same file picked twice: skipped straight away
      fresh.push({ n: 0, file: f, hash, state: 'wait', url: '' });
    }
    if (twice) snack(twice === 1 ? 'That photo is already here' : `${twice} of those photos are already here`);
    if (!fresh.length || !layer || layer.kind !== 'capture' || layer.mode !== 'scan') return;
    const single = !scanJobs.length && fresh.length === 1;
    for (const j of fresh) {
      j.n = ++scanSeq; if (!single) j.url = scanThumb(j.file);
      const old = savedFromPhoto(j.hash); if (old) { j.state = 'same'; j.d = draftFromEntry(old, j); } // the same photo you saved before: no need to read it again
    }
    if (single) { const j = fresh[0]; scanJobs = [j]; return j.state === 'same' ? showScanJob(j) : readOne(j); }
    scanJobs.forEach(j => { // a single card already on screen becomes photo 1; an unanswered repeat question becomes a left-out row
      if (!j.url) j.url = scanThumb(j.file);
      if (j.d && j.d.repeat) { j.d.repeat = null; if (j.state === 'same') { j.d.off = true; j.d.offWhy = 'Already saved from this photo'; } else scanFlag(j); }
    });
    scanJobs = scanJobs.concat(fresh);
    scanList(); pumpScans();
  }
  function draftFromEntry(e, j) {
    const foreign = !!(e.currency && e.currency !== HOME() && e.origAmount != null);
    return { type: e.type === 'refund' ? 'refund' : 'expense', amount: foreign ? e.origAmount : (typeof e.splitTotal === 'number' ? e.splitTotal : e.amount), currency: foreign ? e.currency : HOME(), rate: foreign ? (e.rate || rateFor(e.currency) || null) : 1,
      date: e.date, bucket: e.bucket, sub: e.sub || null, person: null, note: e.note || '', raw: '', split: null, warnBucket: false, title: e.title || 'Bill', titleEdited: true,
      fromQuick: true, fromScan: true, tripTouched: true, tripTag: !!e.trip, tripId: e.trip || null, suggested: { bucket: e.bucket, sub: e.sub || null },
      scanHash: j.hash, scanN: j.n, off: true, offWhy: 'Already saved from this photo', repeatOf: e.id };
  }
  // read one photo; the answer lands on the job (done, notbill or fail)
  async function readScan(j) {
    j.state = 'read'; j.err = null;
    let img = null, r = null;
    try { img = await shrinkImage(j.file); } catch (_) {}
    if (!img) { j.state = 'fail'; j.err = 'image'; return; }
    for (let k = 0; k < 2; k++) {
      try { r = await aiRequest({ scan: img, ctx: aiContext() }, 45000); } catch (_) { r = null; }
      if (!(r && r.error === 'limit' && scanJobs.length > 1 && k === 0)) break;
      await new Promise(res => setTimeout(res, 4000)); // Google asked us to slow down: wait a moment and try once more
    }
    if (r && r.ok && r.entry) { j.state = 'done'; j.shop = String(r.entry.shop || '').slice(0, 60); j.d = scanDraft(r.entry); j.d.scanHash = j.hash; j.d.scanN = j.n; return; }
    j.state = r && r.error === 'notbill' ? 'notbill' : 'fail';
    j.err = r ? (r.ok && r.entry === undefined ? 'old' : r.minute ? 'busy' : r.error || 'failed') : (navigator.onLine === false ? 'offline' : 'failed');
  }
  // one photo: as before, a single card
  async function readOne(j) {
    scanBusy = true;
    const area = $('#scanArea');
    if (area) area.innerHTML = `<div class="card" style="text-align:center;padding:30px 18px"><div class="spin" aria-hidden="true"></div><div style="font-weight:600;color:var(--bright);margin-top:14px">Reading your receipt…</div><div class="small muted" style="margin-top:4px">Finding the total, the shop and a bucket</div></div>`;
    await readScan(j);
    scanBusy = false;
    if (!layer || layer.kind !== 'capture' || layer.mode !== 'scan' || !scanJobs.includes(j)) return;
    if (j.state === 'done') return showScanJob(j);
    if (j.err === 'nokey') { if (!gemKey()) { settings.aiOn = false; persist(); } return openCapture('', { mode: 'scan' }); }
    if (j.err === 'old' && !settings.scriptSeen) { settings.scriptSeen = 1; persist(); }
    openCapture('', { mode: 'scan', problem: scanProblem(j.state === 'notbill' ? 'notbill' : j.err) });
  }
  // 1.22: Gemini sometimes gives the money code in lower case ("usd"); read it as USD, never as home money
  const aiCur = a => { if (a && typeof a.currency === 'string') a.currency = /^\s*[a-z]{3}\s*$/i.test(a.currency) ? a.currency.trim().toUpperCase() : null; return a; };
  function scanDraft(a) {
    aiCur(a);
    const cur = a.currency && /^[A-Z]{3}$/.test(a.currency) ? a.currency : parseCtx().currency;
    const d = { type: 'expense', amount: null, currency: cur, rate: cur === HOME() ? 1 : (rateFor(cur) || null), date: todayYmd(), bucket: 'misc', sub: null, person: null, note: '', raw: '', split: null, warnBucket: false,
      fromQuick: true, fromScan: true, tripTouched: true, tripTag: !!activeTrip() && cur !== HOME() };
    aiMerge(d, a);
    if (d.type !== 'expense' && d.type !== 'refund') { d.type = 'expense'; if (!bucketById(d.bucket)) d.bucket = 'misc'; }
    const items = Array.isArray(a.items) ? a.items.map(x => String(x).trim()).filter(Boolean).slice(0, 30) : [];
    if (!d.note && items.length) d.note = items.join(', ').slice(0, 300);
    if (!d.title) d.title = String(a.shop || 'Bill').slice(0, 48);
    d.titleEdited = true; d.warnAmount = d.amount == null; d.scanItems = items.length;
    d.suggested = { bucket: d.bucket, sub: d.sub || null };
    whereFrom(d, a);
    wantRate(d);
    return d;
  }
  // 1.18: on a trip abroad, a bill that doesn't show its currency asks "Where is this bill from?": the trip (its money,
  // tagged to the trip) or home (your money, not tagged). Nothing is picked for you and Save waits for the answer, so a
  // guess can't slip through. A bill dated before the trip started is from home, with no question. An older sheet script
  // doesn't say whether the currency shows, so its bills are asked about too.
  function whereFrom(d, a) {
    const t = activeTrip(), home = HOME();
    if (!t || !t.currency || t.currency === home || a.currencyShown === true || (d.type !== 'expense' && d.type !== 'refund')) return;
    if (t.start && d.date < t.start) { if (a.currencyShown === false) { d.currency = home; d.rate = 1; d.tripTag = false; } return; }
    if (d.amount > 0) d.where = { trip: t.currency, place: t.place || t.country || '', pick: null };
  }
  function whereWait(d) { return !!(d && d.where && !d.where.pick); }
  const plainAmt = v => Number(v).toLocaleString((CUR[HOME()] || [0, 'en-US'])[1], { maximumFractionDigits: 2 });
  function setWhere(d, pick) {
    if (!d || !d.where || (pick !== 'trip' && pick !== 'home')) return;
    const c = pick === 'trip' ? d.where.trip : HOME();
    d.where.pick = pick; d.currency = c; d.rate = c === HOME() ? 1 : rateFor(c) || null; d.rateLook = null; d.tripTag = pick === 'trip';
    wantRate(d);
  }
  // the yellow box, with what each answer saves; one for each bill that needs it
  function whereAsk(list) {
    const rs = list.filter(d => d && d.where && !d.off && !d.ph && d.amount > 0); if (!rs.length) return '';
    const home = HOME(), many = list.length > 1;
    return rs.map(d => {
      const w = d.where, r = rateFor(w.trip), n = d.scanN || 0;
      const opt = (k, b, sub) => `<button class="askopt${w.pick === k ? ' on' : ''}" data-act="wherepick" data-w="${k}" data-n="${n}" aria-pressed="${w.pick === k}" style="flex:1;min-width:0"><b>${esc(b)}</b><span>${esc(sub)}</span></button>`;
      return `<div class="askbox" role="group" id="where${n}" aria-label="Where is this bill from?"><div class="q">Where is this bill from?</div>
        <div class="small" style="color:#E9DDBF;line-height:1.5">${many ? `<b>${esc(String(d.title || 'Bill').split(' · ')[0])}</b>: the bill` : 'The bill'} doesn’t show a currency.</div>
        <div class="row" style="gap:8px">${opt('trip', w.place ? w.place + ' trip' : 'The trip', fmtCur(w.trip, d.amount) + (r > 0 ? ' ≈ ' + fmtCur(home, d.amount * r) : ''))}${opt('home', 'Home', money2(d.amount))}</div></div>`;
    }).join('');
  }
  const scanMore = () => scanJobs.length < SCAN_MAX ? `<label class="mone" style="justify-content:center;width:100%">${ICON.cam}<span style="margin-left:6px">Add another photo</span><input type="file" id="scanMore" accept="image/*" multiple style="display:none"></label>` : '';
  function showScanJob(j) {
    const d = j.d; quickDraft = d; quickMany = null; parsedCat = null;
    if (j.state === 'same') { d.off = false; d.offWhy = null; const e = entries.find(x => x.id === d.repeatOf); d.repeat = e ? { same: true, e } : null; }
    else { const e = repeatOf(d, j.shop); d.repeat = e ? { e } : null; }
    const area = $('#scanArea');
    if (area) area.innerHTML = `<div class="small muted" style="text-align:center">${j.state === 'same' ? 'You saved this photo before' : `Read from your photo${d.scanItems ? ` · ${d.scanItems} item${d.scanItems === 1 ? '' : 's'}` : ''}`}</div>${scanMore()}`;
    renderQuick(d);
  }
  function pumpScans() {
    const max = gemKey() ? 3 : 2;
    while (scanRunning < max && !scanStop) {
      const j = scanJobs.find(x => x.state === 'wait'); if (!j) break;
      scanRunning++; j.state = 'read';
      readScan(j).then(() => {
        scanRunning--;
        if (!scanJobs.includes(j)) { pumpScans(); return; }
        if (j.state === 'done') scanFlag(j);
        // a problem with the key or the script stops the rest, said once at the top
        if (['nokey', 'key', 'blocked', 'old'].includes(j.err)) {
          scanStop = j.err; if (j.err === 'nokey' && !gemKey()) { settings.aiOn = false; persist(); }
          if (j.err === 'old' && !settings.scriptSeen) { settings.scriptSeen = 1; persist(); }
          scanJobs.forEach(x => { if (x.state === 'wait') { x.state = 'fail'; x.err = j.err; } });
        }
        scanList(); pumpScans();
      });
    }
  }
  // flags, strict: the same bill twice in this batch (the later photo is left out), or one you already logged
  function scanFlag(j) {
    const d = j.d; if (!d) return;
    for (const x of scanJobs) {
      if (x === j || x.state !== 'done' || !sameBill(x, j)) continue;
      const later = x.n > j.n ? x : j, first = later === x ? j : x;
      if (!later.d.offWhy) { later.d.off = true; later.d.offWhy = `Same bill as photo ${first.n}`; }
    }
    if (d.offWhy) return;
    const e = repeatOf(d, j.shop);
    if (e) { const w = sinceLabel(e.date); d.off = true; d.offWhy = `Looks like a repeat: you logged it ${/^(today|yesterday)$/.test(w) ? w : 'on ' + w}`; d.repeatOf = e.id; }
  }
  function scanList() {
    if (!layer || layer.kind !== 'capture' || layer.mode !== 'scan') return;
    const list = scanJobs.map(j => j.d || j.ph || (j.ph = { ph: true, scanN: j.n, off: true, type: 'expense', amount: null, currency: HOME(), title: '', date: todayYmd() }));
    list.forEach((d, i) => { d.scanN = scanJobs[i].n; if (!d.ph) d.part = { i, n: list.length, text: '' }; });
    quickMany = list; quickDraft = list.find(d => !d.ph) || list[0];
    const busy = scanJobs.filter(j => j.state === 'wait' || j.state === 'read').length;
    const area = $('#scanArea');
    if (area) area.innerHTML = `<div class="small muted" style="text-align:center">${busy ? `<span class="spin" aria-hidden="true"></span>Reading ${busy} of ${plural(scanJobs.length, 'photo', 'photos')}…` : `Read from ${plural(scanJobs.length, 'photo', 'photos')}`}</div>
      ${scanStop ? `<div class="card small" style="border-color:#4A3E26;background:#1C1912;color:#E9DDBF;line-height:1.5">${esc(scanProblem(scanStop))}${scanStop === 'old' ? SCRIPT_HOW : ''}</div>` : ''}${busy ? '' : scanMore()}`;
    renderQuick(quickDraft);
  }
  function stopListening() { /* the built-in mic is gone; kept so older calls stay harmless */ }
  // 1.22: a Siri note is read on the day it was said ("yesterday" from then too), not the day it's opened
  function sayDay() { const n = siriCur && layer && layer.kind === 'capture' ? siriNotes().find(x => x.id === siriCur) : null; return n && n.at > 0 && n.at < Date.now() ? new Date(n.at) : new Date(); }
  const draftCtx = () => Object.assign({ today: sayDay(), people: people(), incomeSources: settings.incomeSources, learn }, parseCtx());
  function buildDraft(text) {
    window.XT.setRegions(activeRegions());
    const d = parseText(text, draftCtx());
    parsedCat = { bucket: d.bucket, sub: d.sub, type: d.type };
    return askMoney([finishDraft(d, text)])[0];
  }
  // the app's part of reading an entry: the trip rule, split names, the rate, what needs a look
  const FLOW_SUB = { bill: 'Card bill', emi: 'EMI', cash: 'Cash', wallet: 'Wallet' };
  const flowKey = f => f.kind === 'emi' || f.kind === 'cash' ? f.kind : f.kind + ':' + (f.key || '');
  // what you just tapped, kept for half an hour so re-typing the note or going back doesn't undo it
  const flowPickMem = {};
  const flowPicked = k => { const m = flowPickMem[k]; return m && Date.now() - m.at < 30 * 60000 ? m.v : null; };
  // your tap, kept by the entry's title and amount, and by its title alone (for when you fix the amount)
  const flowMemKey = (d, f, any) => flowKey(f) + '|' + (f.title || '') + '|' + (any ? '*' : (Number(d.amount) || 0));
  const flowRemember = d => { if (d && d.flowAsk) { const m = { v: d.flowAsk.pick, at: Date.now() }; flowPickMem[flowMemKey(d, d.flowAsk)] = m; flowPickMem[flowMemKey(d, d.flowAsk, true)] = m; } };
  function flowStart(d) {
    const f = d.flow, ans = settings.flowAns || {}, k = flowKey(f);
    const mem = flowPicked(flowMemKey(d, f)) || flowPicked(flowMemKey(d, f, true));
    if (mem) { const r = flowStart0(d, f, ans, k); r.pick = mem; r.touched = true; return r; }
    return flowStart0(d, f, ans, k);
  }
  function flowStart0(d, f, ans, k) {
    if (f.kind === 'bill') {
      const card = f.key && f.key !== 'card' ? String(f.key).replace(/\s+/g, '').toLowerCase() : '';
      const lastBill = entries.filter(e => ((e.type === 'transfer' && e.sub === 'Card bill') || e.flowKind === 'bill') && (!card || String(e.title || '').replace(/\s+/g, '').toLowerCase().includes(card))).map(e => e.date).sort().pop() || null;
      const from = lastBill || ymd(new Date(Date.now() - 30 * DAY));
      const logged = round2(entries.filter(e => e.type === 'expense' && (!e.flowKind || e.flowKind === 'kept') && e.date > from && e.date <= todayYmd()).reduce((a, e) => a + e.amount, 0));
      const amt = d.currency === HOME() ? d.amount : inHome(d);
      const nudged = amt > 0 && logged < amt / 4;
      return Object.assign({}, f, { pick: nudged ? 'no' : ans[k] === 'no' ? 'no' : 'yes', logged, since: lastBill ? 'since your last card bill' : 'in the last 30 days', nudged });
    }
    if (f.kind === 'emi') return Object.assign({}, f, { pick: ans[k] || 'no' });
    return Object.assign({}, f, { pick: ans[k] || 'yes' });
  }
  // Yes: it's money you log again as you spend it, so it isn't spending. No: it's spending, in its own bucket.
  // an EMI or a top-up you count as spending, with no clear bucket, still says "Not sure about the bucket" (bills and cash live in Misc)
  const flowWarn = d => !!(d.flowAsk && d.type === 'expense' && (d.flowAsk.kind === 'emi' || d.flowAsk.kind === 'wallet') && d.bucket === 'misc' && d.confident === false);
  function setFlow(d, v) {
    const f = d.flowAsk; if (!f) return; f.pick = v === 'yes' ? 'yes' : 'no';
    if (f.pick === 'yes') { d.type = 'transfer'; d.bucket = 'transfers'; d.sub = FLOW_SUB[f.kind] || 'Card bill'; }
    else { d.type = 'expense'; d.bucket = f.bucket && bucketById(f.bucket) ? f.bucket : 'misc'; d.sub = f.bucket && bucketById(f.bucket) ? f.sub || null : null; }
    d.choices = null; d.missing = null; d.warnBucket = flowWarn(d); d.split = null; d.splitN = null;
    if (!d.tripTouched) d.tripTag = d.type === 'expense' ? !!d.flowTrip : false; // trip spending only when it's spending
  }
  function finishDraft(d, text) {
    // 1.19: on a trip, card bills, EMIs, wallet top-ups, savings and moves between your accounts are home money unless you name
    // another; cash from an ATM is the trip's. Whether it's trip spending is worked out as if it were spending, for when you answer No.
    let tripDone = false;
    if (d.flow || d.flowSet) {
      const ty = d.type; d.type = 'expense'; applyTripRule(d, text); d.type = ty; tripDone = true;
      const kind = d.flow ? d.flow.kind : d.flowSet;
      if (activeTrip() && kind !== 'cash' && !window.XT.detectCurrency(String(text || '').toLowerCase(), parseCtx().dollar)) { d.currency = HOME(); d.rate = 1; d.tripTag = false; }
      d.flowTrip = !!d.tripTag;
    }
    if (d.flow && !d.flowAsk && (d.type === 'expense' || d.type === 'transfer')) { d.flowAsk = flowStart(d); setFlow(d, d.flowAsk.pick); } // 1.19
    if (d.flowSet && !d.flowFixed) d.flowFixed = { type: d.type, bucket: d.bucket, sub: d.sub || null };
    d.suggested = { bucket: d.bucket, sub: d.sub || null };
    if (!tripDone) applyTripRule(d, text); else if (d.type !== 'expense') d.tripTag = false;
    fillSplit(d);
    Object.assign(d, { rate: rateFor(d.currency) || null, warnBucket: !d.confident && (d.bucket === 'misc' || d.bucket === 'income'), warnPerson: LOAN_TYPES.includes(d.type) && !d.person, warnAmount: d.amount == null, fromQuick: true });
    if (d.flowAsk || d.flowSet) d.warnBucket = flowWarn(d); // 1.19: the note's answer decides the bucket
    if (d.math) d.mathOf = d.amount;
    const bw = (d.type === 'expense' || d.type === 'investment') && !d.flowAsk && !d.flowSet && !d.fromScan ? billWords(text) : null; // 1.21
    if (bw) { d.billAsk = Object.assign(bw, { on: true }); const tt = stripBillWords(d.title); if (tt) d.title = tt; }
    // 1.22 (the owner's call): said as a bill, "on the 25th" is only the due day; this payment is dated today,
    // unless another day was said too ("Netflix 649 every month on the 25th, paid yesterday")
    if (bw && bw.day) {
      const rest = String(text || '').replace(/\b(?:on|by)\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?\b/gi, ' ').replace(/\b\d{1,2}(?:st|nd|rd|th)\b/gi, ' ');
      let other = null; try { other = parseText(rest, draftCtx()).date; } catch (_) {}
      d.date = other || ymd(sayDay());
    }
    whoDetect(d, text);
    wantRate(d);
    return d;
  }
  // 1.18: "INR 300 and INR 200 at Costa" is two entries (up to 12); anything else is one, read exactly as before
  function buildDrafts(text) {
    const X = window.XT; if (!X.parseMany) return [buildDraft(text)];
    X.setRegions(activeRegions());
    const list = X.parseMany(text, draftCtx()) || [];
    // "spent 300 on lunch, 1700 left": one entry is left once the balance is set aside; it reads from its own words
    if (list.length === 1 && list[0].part) { const d = list[0]; parsedCat = { bucket: d.bucket, sub: d.sub, type: d.type }; return askMoney([finishDraft(d, text)]); }
    if (list.length < 2) return [buildDraft(text)];
    parsedCat = null;
    // a total or a balance said with them starts out left out ("coffee 300 and cake 200, total 500"): Put back if it was spending
    const ds = list.slice(0, 12).map(d => { if (d.part) d.part.at = d.part.i; d.parsedCat = { bucket: d.bucket, sub: d.sub, type: d.type }; if (d.part && d.part.skip) d.off = true; return finishDraft(d, (d.part && d.part.text) || text); }); // 1.19: each entry's trip rule reads its own words
    // the same bucket and sub-bucket said together is one entry ("milk 60, bread 45, eggs 90"); "Make it 3 entries" brings the pieces back
    let g = X.groupMany ? X.groupMany(ds, text) : ds;
    const on = g.filter(d => !d.off); if (on.length === 1 && on[0].pieces && g.length > 1) g = on; // "..., total 195": the parts already add up to it
    // a joined entry is a new draft: it looks up its own rate (the lookup started for a piece would never reach it)
    g.forEach((d, i) => { if (d.pieces) { d.mathOf = d.amount; if (!(d.rate > 0)) { d.rateLook = null; wantRate(d); } } if (d.part) d.part = Object.assign({}, d.part, { i, n: g.length }); });
    if (g.length === 1) parsedCat = g[0].parsedCat || null;
    return askMoney(g); // one question for the whole note
  }
  // is this draft on the check card right now (alone, or as one row of a list)?
  const onCard = d => !!(layer && layer.kind === 'capture' && (quickDraft === d || (quickMany && quickMany.includes(d))));
  // 1.18: an amount in another currency with no rate yet: look it up, then show it. Never count it 1:1.
  function wantRate(d) {
    if (!d || !d.currency || d.currency === HOME() || d.rate > 0) return;
    const c = d.currency; d.rateLook = 'busy';
    fetchRates([c]).then(() => {
      if (d.currency !== c) return;
      d.rateLook = rateFor(c) ? null : 'failed';
      if (!(d.rate > 0) && rateFor(c)) d.rate = rateFor(c);
      if (onCard(d)) renderQuick(quickDraft);
      else if (draft === d && layer && layer.kind === 'review') { const f = $('#f_rate'); if (f && !f.value && d.rate) { f.value = d.rate; clearFieldErrors(); updateDerived(); } }
    });
  }
  // While travelling: trip things are tagged to the trip and use the local currency;
  // home things (bills, home-country apps, family money) stay in your home currency, untagged.
  function applyTripRule(d, text) {
    const t = activeTrip(); d.tripTag = false;
    if (!t || (d.type !== 'expense' && d.type !== 'refund')) return;
    const named = window.XT.detectCurrency(String(text || '').toLowerCase(), parseCtx().dollar);
    if (named) { d.tripTag = named !== HOME(); return; }
    if (window.XT.isHomey(String(text || '').toLowerCase(), d.bucket, settings.homePack || 'in', tripPack(t))) { d.tripTag = false; d.currency = HOME(); d.rate = 1; return; }
    d.tripTag = true;
  }
  function tripChip(d) {
    const t = activeTrip(); if (!t || (d.type !== 'expense' && d.type !== 'refund') || whereWait(d)) return ''; // "Where is this bill from?" answers it
    return `<button data-act="triptoggle" class="pill" style="margin-top:10px;min-height:34px;padding:0 12px;font-size:12px;${d.tripTag ? 'border-color:#2C3E52;color:#9CC3E8;background:#111A24' : 'color:var(--muted)'}">${d.tripTag ? '✈ Part of ' + esc(t.country) + ' trip · tap to remove' : 'Not part of the trip · tap to add'}</button>`;
  }
  // 1.18: a place abroad and no money said ("400 for MRT Singapore trip"): the card asks "Rupees or Singapore dollars?"
  // (your home money, set up by you, or that country's). On a trip it asks between the trip's money and the country you
  // named ("Baht or Singapore dollars?"); each country named in a note gets its own question. What's picked is what's
  // saved: starting a trip afterwards never changes it.
  const CUR_NAME = { INR: 'rupees', SGD: 'Singapore dollars', USD: 'US dollars', AUD: 'Australian dollars', CAD: 'Canadian dollars', NZD: 'New Zealand dollars', HKD: 'Hong Kong dollars', TWD: 'Taiwan dollars', JPY: 'yen', THB: 'baht', AED: 'dirhams', MYR: 'ringgit', IDR: 'rupiah', VND: 'dong', KRW: 'won', EUR: 'euros', GBP: 'pounds', CHF: 'Swiss francs', CNY: 'yuan', PHP: 'pesos', LKR: 'Sri Lankan rupees', NPR: 'Nepali rupees', PKR: 'Pakistani rupees', BDT: 'taka', MVR: 'rufiyaa', QAR: 'riyals', SAR: 'riyals', OMR: 'rials', KWD: 'dinars', BHD: 'dinars', TRY: 'lira', ZAR: 'rand', MOP: 'patacas', KHR: 'riel', LAK: 'kip', MMK: 'kyat', BTN: 'ngultrum' };
  const curName = (c, other) => { if (c === 'INR' && /rupees$/.test(CUR_NAME[other] || '')) return 'Indian rupees'; if (CUR_NAME[c]) return CUR_NAME[c]; try { return new Intl.DisplayNames(['en'], { type: 'currency' }).of(c) || c; } catch (_) { return c; } };
  // money nobody says with cents: "2.50" for a ride abroad is that country's money
  const WHOLE_CUR = new Set(['INR', 'JPY', 'KRW', 'IDR', 'VND', 'LKR', 'NPR', 'PKR', 'BDT', 'HUF', 'CLP', 'COP', 'ISK', 'KHR', 'LAK', 'MMK']);
  let curPickMem = null; // what you picked for that money (for half an hour, so the next note starts the same way)
  const pickedMoney = local => curPickMem && curPickMem.local === local && Date.now() - curPickMem.at < 30 * 60000 ? curPickMem.sel : null;
  function askMoney(list) {
    const t = activeTrip(), from = t && t.currency ? t.currency : HOME(); // the money a note is read in when it doesn't say
    const byC = {};
    for (const d of list) {
      if (!d || (d.type !== 'expense' && d.type !== 'refund' && !d.flowAsk) || d.fromScan || !d.away || !d.away.id || d.away.curSaid || d.currency !== from || !(d.amount > 0)) continue;
      // the same money needs no question: your home off a trip, the trip's own country (or another country with its money) on one
      const c = countryById(d.away.id); if (!c || !c[2] || c[2] === from) continue;
      (byC[c[2]] = byC[c[2]] || []).push(d);
    }
    for (const local of Object.keys(byC)) {
      const rs = byC[local], r = rateFor(local), rf = rateFor(from), u = rateFor('USD');
      // does an amount make sense as something someone paid? (10 US cents to 20,000 US dollars)
      const fits = v => !(u > 0) || (v / u >= 0.1 && v / u <= 20000);
      const fromOk = !(rf > 0) || rs.every(d => fits(d.amount * rf)), localOk = !(r > 0) || rs.every(d => fits(d.amount * r));
      rs.forEach(d => { d.away.curSaid = true; }); // settled here, on the card you can see
      if (!localOk && fromOk) continue; // "flights to Singapore 45000": only one reading makes sense, so no question
      const zc = countryById(TZ_COUNTRY[tz()] || ''), there = !!zc && zc[2] === local; // the phone is on that country's time
      const cents = WHOLE_CUR.has(from) && !WHOLE_CUR.has(local) && rs.some(d => Math.abs(d.amount % 1) > 0.001);
      // where it starts: what the amount says (cents, or only that country's reading believable), then your last pick, then the phone's time
      const mem = pickedMoney(local);
      const sel = cents || (!fromOk && localOk) ? local : mem === local || mem === from ? mem : there ? local : from;
      const ask = { local, from };
      rs.forEach(d => { d.curAsk = ask; setMoney(d, sel); });
      if (!(r > 0)) fetchRates([local]).then(ok => { if (ok && rs.some(onCard)) renderQuick(quickDraft); });
    }
    return list;
  }
  // switch a draft (and the pieces it was joined from) between the money it was read in and that country's money
  function setMoney(d, c) {
    const local = d && d.curAsk && d.curAsk.local, from = d && d.curAsk && d.curAsk.from || HOME(); if (!local || (c !== local && c !== from)) return;
    for (const x of [d].concat(d.pieces || [])) { x.currency = c; x.rate = c === HOME() ? 1 : rateFor(c) || null; x.rateLook = null; x.curAsk = d.curAsk; }
    if (c !== HOME()) wantRate(d);
  }
  // the yellow box: "Rupees or Singapore dollars?", each with what it comes to in your home money (or, for your home
  // money, in the other one). One box for each country the note names.
  function moneyAsk(list) {
    const rs = list.filter(d => d && d.curAsk && !d.off && !d.ph && d.amount > 0); if (!rs.length) return '';
    const home = HOME();
    return [...new Set(rs.map(d => d.curAsk.local))].map(local => {
      const set = rs.filter(d => d.curAsk.local === local), from = set[0].curAsk.from || home;
      const sel = set.every(d => d.currency === local) ? local : set.every(d => d.currency === from) ? from : null;
      if (!sel) return ''; // changed by hand in the editor: that's the answer
      const sum = round2(set.reduce((a, d) => a + d.amount, 0));
      const sub = c => {
        const other = c === from ? local : from, rc = rateFor(c), ro = rateFor(other);
        if (c !== home) return rc > 0 ? '≈ ' + fmtCur(home, sum * rc) : curName(c, other);
        return ro > 0 ? '≈ ' + fmtCur(other, sum / ro) : curName(c, other);
      };
      const opt = c => `<button class="askopt${c === sel ? ' on' : ''}" data-act="curpick" data-c="${esc(c)}" data-l="${esc(local)}" aria-pressed="${c === sel}" style="flex:1;min-width:0"><b>${c === home ? money2(sum) : esc(fmtCur(c, sum))}</b><span>${esc(sub(c))}</span></button>`;
      let q = curName(from, local) + ' or ' + curName(local, from) + '?';
      // several entries, and this money is only some of them: say which ("Japan trip: rupees or yen?")
      const rows = list.filter(d => d && !d.off), names = set.map(d => String(d.title || '').split(' · ')[0]).filter(Boolean);
      if (rows.length > set.length && names.length === set.length && set.length <= 2) q = names.join(' and ') + ': ' + q;
      return `<div class="askbox" role="group" aria-label="Which money?"><div class="q">${esc(q.charAt(0).toUpperCase() + q.slice(1))}</div><div class="row" style="gap:8px">${opt(from)}${opt(local)}</div></div>`;
    }).join('');
  }
  // 1.17.4: Sterling noticed a place abroad: say so on the card, before Save
  function awayLine(d) {
    if (activeTrip() || !d.away || !d.away.id || (d.type !== 'expense' && d.type !== 'refund')) return '';
    const c = countryById(d.away.id); if (!c) return '';
    const where = d.away.place || c[1];
    const quiet = (settings.notTrip || {})[d.away.id] && todayYmd() <= settings.notTrip[d.away.id];
    const m = tripMatch(Object.assign({ date: d.date }, d.away));
    const [msg, btn, w] = m ? [`Part of your ${m.place || m.country} trip?`, 'Add it', 'add:' + m.id]
      : d.away.booking ? [`Planning a trip to ${where}?`, 'Plan the trip', 'later'] : [`Looks like ${where}`, 'Start a trip', 'now'];
    return `<div class="awayline${quiet ? ' quiet' : ''}"><span>✈ ${esc(msg)}</span><button data-act="awaygo" data-w="${esc(w)}">${esc(btn)}</button></div>`;
  }
  // after Save: do what the card's trip button asked, or ask the usual question
  function afterAway(a, ids, go) {
    if (!go) { askTrip(a, ids); return; }
    if (go.startsWith('add:')) { const t = tripById(go.slice(4)); if (!t) return; const ch = tagIntoTrip(t, ids, a, false); persist(); render(); sync(false); if (ch.length) { setUndo(() => { for (const o of ch) upsert(o); }); toast(`Added to ${tripName(t)}`, true); } return; }
    planTripFrom(a, ids, go);
  }
  function showQuickPreview() {
    const b = $('#say'); const text = b ? b.value.trim() : '';
    const qp = $('#quickPreview'); if (!qp) return;
    if (!text) { quickDraft = null; quickMany = null; qp.innerHTML = ''; setCapUI(); return; }
    const list = buildDrafts(text); quickMany = list.length > 1 ? list : null;
    renderQuick(quickDraft = list[0]);
    if (quickMany) { clearTimeout(aiTimer); if (aiReady()) { const L = quickMany; aiTimer = setTimeout(() => aiListCheck(L, text), 900); } }
    else if (aiReady()) { quickDraft.aiPending = true; renderQuick(quickDraft); clearTimeout(aiTimer); const d = quickDraft; aiTimer = setTimeout(() => aiCheck(d), 900); }
  }
  /* ---------- Gemini: checks each entry through your own Google Sheet script ---------- */
  let aiTimer = null; let aiSeq = 0;
  /* 1.19.1: open the line to Gemini as soon as Speak opens and keep it open while you talk, so its answer comes back
     sooner once you stop. Nothing about your note goes with it: with your key on the phone it asks Google which model is
     there; with the key in your sheet it wakes the sheet's script with the hello it already answers. */
  let warmAt = 0;
  function warmAI() {
    if (!aiReady() || Date.now() - warmAt < 20000) return; warmAt = Date.now();
    try {
      const key = gemKey();
      if (key) {
        const m = gemPref() || window.XT.AI.MODELS[0];
        fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m, { headers: { 'x-goog-api-key': key }, referrerPolicy: 'strict-origin', credentials: 'omit', cache: 'no-store' }).catch(() => {});
      } else if (settings.sheetUrl) fetch(settings.sheetUrl, { cache: 'no-store' }).catch(() => {});
    } catch (_) {}
  }
  function aiReady() { return !!(geminiOn() && settings.aiSort !== false && navigator.onLine !== false); }
  /* ---------- Gemini on the phone (1.15): your key is kept only on this phone and talks to Google directly ---------- */
  const GK = 'xt_gemkey', GM = 'xt_gemmodel';
  const gemKey = () => { try { return localStorage.getItem(GK) || ''; } catch (_) { return ''; } };
  // 1.22: only a fast Flash-Lite model is remembered; the slow last one (30–40 s) answers a hiccup once and isn't kept first
  const gemFast = m => window.XT.AI.MODELS.slice(0, -1).includes(m);
  const gemPref = () => { let m = ''; try { m = localStorage.getItem(GM) || ''; } catch (_) {} return gemFast(m) ? m : ''; };
  async function geminiFetch(key, system, user, schema, ms) {
    const A = window.XT.AI, pref = gemPref();
    const models = pref ? [pref].concat(A.MODELS.filter(m => m !== pref)) : A.MODELS;
    let busy = false, gone = 0; // 1.22: say what went wrong (Google busy, model not here) instead of a plain "failed"
    for (const m of models) {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const to = ctl ? setTimeout(() => ctl.abort(), ms || 15000) : null;
      let res;
      try {
        res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          // only Sterling's address goes with it (never a page or entry), so a key locked to Sterling works
          referrerPolicy: 'strict-origin', credentials: 'omit', cache: 'no-store',
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: Array.isArray(user) ? user : [{ text: user }] }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: schema } }),
          signal: ctl ? ctl.signal : undefined });
      } catch (_) { if (to) clearTimeout(to); return { ok: false, error: 'offline' }; }
      if (to) clearTimeout(to);
      if (res.status === 200) {
        let part = null; try { const j = await res.json(); part = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0]; } catch (_) {}
        if (gemFast(m)) try { localStorage.setItem(GM, m); } catch (_) {}
        try { return { ok: true, model: m, data: part ? JSON.parse(part.text) : null }; } catch (_) { return { ok: false, error: 'failed' }; }
      }
      const txt = await res.text().catch(() => '');
      if (/REFERRER_BLOCKED|referer/i.test(txt)) return { ok: false, error: 'blocked' };
      if (res.status === 400 && /FAILED_PRECONDITION|location is not supported/i.test(txt)) return { ok: false, error: 'gone' };
      if ((res.status === 400 && /API key|API_KEY/i.test(txt)) || res.status === 401 || res.status === 403) return { ok: false, error: 'key' };
      if (res.status === 429) return /PerMinute|per minute/i.test(txt) ? { ok: false, error: 'limit', minute: true } : { ok: false, error: 'limit' };
      // 404 (model not available here) or 5xx: try the next model
      if (res.status >= 500) busy = true; else if (res.status === 404) gone++;
    }
    return { ok: false, error: busy ? 'busy' : gone === models.length ? 'gone' : 'failed' };
  }
  // Same answers as the sheet script's aiHandle, so the rest of the app doesn't care which one answered.
  async function phoneAI(body, ms) {
    const key = gemKey(); if (!key) return { ok: false, error: 'nokey' };
    const A = window.XT.AI; let r;
    if (body.ping) r = await geminiFetch(key, 'Reply with JSON {"ok": true}.', 'ping', { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } } }, ms);
    else if (body.scan) {
      const img = body.scan || {}; const mime = String(img.mime || '');
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mime) || typeof img.data !== 'string' || !img.data || img.data.length > 8000000) return { ok: false, error: 'badimage' };
      r = await geminiFetch(key, A.scanSystem(body.ctx || {}), [{ inlineData: { mimeType: mime, data: img.data } }, { text: 'Read this bill and return the entry.' }], A.SCAN_SCHEMA, ms);
      // 1.22: no answer at all (blocked, empty) isn't 'not a bill'
      if (r.ok) return !r.data ? { ok: false, error: 'failed' } : r.data.isBill === false ? { ok: false, error: 'notbill' } : { ok: true, entry: r.data, model: r.model };
    } else if (body.recap) {
      r = await geminiFetch(key, A.RECAP_SYSTEM, JSON.stringify(body.recap).slice(0, 3000), A.RECAP_SCHEMA, ms);
      if (r.ok) return r.data ? { ok: true, insight: String(r.data.insight || '').slice(0, 220) } : { ok: false, error: 'failed' };
    } else if (body.suggestWords) {
      const sp = A.suggestPrompt(body.suggestWords); r = await geminiFetch(key, sp.system, sp.user, sp.schema, ms);
      if (r.ok && r.data) { const subWords = {}; (r.data.subs || []).forEach(x => { if (x && x.name) subWords[x.name] = (x.words || []).slice(0, 15); }); return { ok: true, words: (r.data.words || []).slice(0, 30), subWords }; }
    } else if (body.ai !== undefined) {
      r = await geminiFetch(key, A.system(body.ctx || {}), String(body.ai).slice(0, 1500), A.SCHEMA, ms);
      if (r.ok) return { ok: true, entry: r.data, model: r.model };
    } else if (body.aiList !== undefined && A.listSystem) {
      r = await geminiFetch(key, A.listSystem(body.ctx || {}), String(body.aiList).slice(0, 1500), A.LIST_SCHEMA, ms);
      if (r.ok) return { ok: true, entries: (r.data && r.data.entries) || [], model: r.model };
    } else return { ok: false, error: 'failed' };
    if (r.error === 'offline') throw new Error('offline');
    return r.ok ? { ok: true, model: r.model } : r.minute ? { ok: false, error: r.error, minute: true } : { ok: false, error: r.error };
  }
  // A key on the phone wins; otherwise a key kept in your sheet's script (how 1.14 and earlier worked).
  const aiRequest = (body, ms) => (gemKey() ? phoneAI(body, ms) : sheetCall(body, ms)).then(j => { gemTrouble(j); return j; });
  /* 1.22: Google refusing the key (or its quota) twice in a row is said in Settings › Gemini; the card itself stays quiet.
     Kept on this phone only, and cleared as soon as Gemini answers again. */
  const GT = 'xt_gemtrouble';
  function gemTrouble(j) {
    try {
      if (j && j.ok) { localStorage.removeItem(GT); return; }
      if (j && /^(key|limit|blocked)$/.test(j.error) && !j.minute) { const o = JSON.parse(localStorage.getItem(GT) || 'null'); localStorage.setItem(GT, JSON.stringify({ e: j.error, n: o && o.e === j.error ? o.n + 1 : 1, at: Date.now() })); }
    } catch (_) {}
  }
  const gemTroubleNow = () => { try { const o = JSON.parse(localStorage.getItem(GT) || 'null'); return o && o.n >= 2 ? o.e : null; } catch (_) { return null; } };
  async function sheetCall(body, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = ctl ? setTimeout(() => ctl.abort(), ms || 10000) : null;
    try {
      const res = await fetch(settings.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
      const j = await res.json();
      // A sheet script from before 1.14 takes a request it doesn't know (a scan) for a sync, and keeps that request's
      // short settings in place of yours. It answers like a sync ("applied"); 1.18 scripts never do. Put yours back.
      if (j && j.ok && j.applied !== undefined && !Array.isArray(body.ops)) putSettingsBack();
      return j;
    } finally { if (to) clearTimeout(to); }
  }
  // after any sync already running (it may have sent your settings before the script replaced them)
  let putBackT = null;
  function putSettingsBack() {
    clearTimeout(putBackT);
    putBackT = setTimeout(function go() {
      if (syncing) { putBackT = setTimeout(go, 1000); return; }
      settings.ctxAt = 0; persist(); sync(false);
    }, 300);
  }
  function aiContext() {
    const t = activeTrip();
    return { today: ymd(sayDay()), home: HOME(), homeCountry: settings.homeCountry || 'in', local: parseCtx().currency, trip: t ? { country: t.country, currency: t.currency, withFamily: !!t.withFamily } : null, incomeSources: settings.incomeSources,
      buckets: BUCKETS.map(b => ({ id: b.id, label: b.label, subs: b.subs, words: b.words || '', subWords: b.subWords || {} })), corrections: (settings.corrections || []).slice(-25) };
  }
  async function aiCheck(d) {
    const me = ++aiSeq; const text = d.raw;
    let j = null;
    try { j = await aiRequest({ ai: text, ctx: aiContext() }, 9000); } catch (_) { j = null; }
    if (me !== aiSeq) return;
    d.aiPending = false;
    if (layer && layer.kind === 'review' && draft === d) return; // 1.19: you're editing it yourself: a late answer doesn't overwrite what you type
    if (j && j.ok && j.entry) {
      const e = aiCur(j.entry), A = window.XT.AI;
      if (typeof e.amount === 'number' && e.amount > 0 && d.amount != null && Math.abs(e.amount - d.amount) > 0.005 && (!e.currency || e.currency === d.currency) && A.amountsOk && A.amountsOk(text, [e.amount], draftCtx())) d.ask = { amount: e.amount, title: String(e.title || '').trim().slice(0, 48) };
      // while the money is still in question, the card keeps the title that matches its amount ("Taxi + tip"); Gemini's comes with its amount
      const t0 = d.title, a0 = d.aiTitle; aiMerge(d, e); if (d.ask) { d.title = t0; d.aiTitle = a0; }
    }
    else if (j && j.error === 'nokey' && !gemKey()) { settings.aiOn = false; persist(); }
    if (layer && layer.kind === 'capture' && quickDraft === d) renderQuick(d);
    else if (layer && layer.kind === 'review' && draft === d && !editingId) openReview();
  }
  // 1.18: a note with several entries. When Gemini counts the same money, its titles and buckets slip in quietly, row by row;
  // when it counts the money differently, a plain "What did you mean?" asks at the top. Gemini isn't named there.
  async function aiListCheck(list, text) {
    if (!gemKey() && (settings.scriptV || 0) < 118) return; // a 1.17 sheet script doesn't know this request (and would file it as a sync)
    const me = ++aiSeq; let j = null;
    try { j = await aiRequest({ aiList: text, ctx: aiContext() }, 12000); } catch (_) { j = null; }
    if (me !== aiSeq || quickMany !== list || !(layer && layer.kind === 'capture')) return;
    if (!j || !j.ok || !Array.isArray(j.entries)) { if (j && j.error === 'nokey' && !gemKey()) { settings.aiOn = false; persist(); } return; }
    const X = window.XT, es = j.entries.filter(e => e && typeof e.amount === 'number' && e.amount > 0).slice(0, 12).map(aiCur);
    if (!es.length || !X.AI.amountsOk(text, es.map(e => e.amount), draftCtx())) return; // an amount that isn't in your words: ignore Gemini
    const used = new Set();
    const gd = es.map((e, i) => {
      const d = buildDraft(text); d.amount = e.amount; d.math = null; d.mathOf = null; d.warnAmount = false; d.pieces = null; d.ask = null;
      // 1.19: the place and money come from the rules' entry with this amount ("Japan trip 200" is in Japan, the EMI isn't), not from the whole note
      const twin = list.find(x => !x.ph && !used.has(x) && Math.abs((x.amount || 0) - e.amount) < 0.005); if (twin) used.add(twin);
      const tk = twin && (twin.flowAsk ? twin.flowAsk.kind : twin.flowSet || null), gf = X.flowOf([e.title, e.note].filter(Boolean).join(' '));
      const sameKind = !!twin && (!tk || (gf && gf.kind === tk) || e.type === 'transfer' || (tk === 'savings' && e.type === 'investment'));
      const clearFlow = () => { d.flow = null; d.flowAsk = null; d.flowSet = false; d.flowFixed = null; d.flowTrip = false; if (d.type === 'transfer' || (d.type === 'investment' && d.sub === 'Savings')) { d.type = 'expense'; d.bucket = 'misc'; d.sub = null; } };
      d.flowTwin = twin || null;
      if (twin) {
        for (const k of ['away', 'curAsk', 'currency', 'rate', 'where', 'tripTag', 'tripTouched']) d[k] = twin[k] && typeof twin[k] === 'object' ? Object.assign({}, twin[k]) : twin[k];
        if (sameKind && tk) for (const k of ['flow', 'flowAsk', 'flowSet', 'flowFixed', 'flowTrip', 'type', 'bucket', 'sub']) d[k] = twin[k] && typeof twin[k] === 'object' ? Object.assign({}, twin[k]) : twin[k];
        else clearFlow();
      }
      else { d.away = null; d.curAsk = null; clearFlow(); if (!activeTrip()) { d.currency = HOME(); d.rate = 1; } }
      // each entry is sorted by its own words first ("Cab to office"), not by the whole note; Gemini's bucket then applies as usual
      const own = X.classifyExpense(String(e.title || '').toLowerCase()); if (own && own[0] && (d.type === 'expense' || d.type === 'refund')) { d.bucket = own[0]; d.sub = own[1] || null; }
      if (e.currency && /^[A-Z]{3}$/.test(e.currency) && e.currency !== d.currency) { d.currency = e.currency; d.rate = d.currency === HOME() ? 1 : rateFor(d.currency) || null; }
      d.title = ''; d.titleEdited = false; aiMerge(d, e); d.ai = false; d.raw = text; d.part = { i, n: es.length, text: String(e.title || ''), fromAI: true };
      // 1.22: "every month" belongs to the row it was said with (its rules twin), not to every row of the note
      d.billAsk = twin && twin.billAsk ? Object.assign({}, twin.billAsk) : null;
      if (d.billAsk) { const tt = stripBillWords(d.title); if (tt) d.title = tt; }
      d.parsedCat = { bucket: d.bucket, sub: d.sub, type: d.type }; // 1.19: learn only from what you change, not from Gemini's title
      return d;
    });
    const theirs = X.groupMany(gd, text); theirs.forEach((d, i) => { if (d.pieces) d.mathOf = d.amount; d.part = Object.assign({}, d.part || {}, { i, n: theirs.length }); });
    const mine = list.filter(d => !d.off || !(d.part && d.part.skip)); // 1.19: a row you took out still counts here
    const key = ds => ds.map(d => d.currency + ':' + Math.round(d.amount * 100)).sort().join(',');
    if (key(mine) === key(theirs)) {
      const left = gd.slice();
      for (const d of mine) {
        if (d.pieces || d.inMany || d.titleEdited) continue;
        const k = left.findIndex(x => x.currency === d.currency && Math.abs(x.amount - d.amount) < 0.005); if (k < 0) continue;
        const e = es[gd.indexOf(left[k])]; left.splice(k, 1);
        if (e && e.type === d.type) { aiMerge(d, e); d.ai = false; }
      }
    } else list.ask = { theirs };
    renderQuick(quickDraft);
  }
  // the "What did you mean?" box: the reading on the card, and the other one
  function askBox(list) {
    const a = list && list.ask; if (!a) return '';
    const on = ds => ds.filter(d => !d.off);
    const amt = d => d.currency !== HOME() ? fmtCur(d.currency, d.amount) : money(d.amount);
    const head = ds => { const v = on(ds).map(inHome); return plural(on(ds).length, 'entry', 'entries') + (v.length && v.every(x => x != null) ? ' · ' + money2(v.reduce((x, y) => x + y, 0)) : ''); };
    const line = ds => on(ds).slice(0, 3).map(d => esc(String(d.title || '').split(' · ')[0] || 'Entry') + ' ' + amt(d)).join(' · ') + (on(ds).length > 3 ? ' · …' : '');
    return `<div class="askbox" role="group" aria-label="What did you mean?"><div class="q">What did you mean?</div>
      <button class="askopt on" data-act="askkeep" aria-pressed="true"><b>${head(list)}</b><span>${line(list)}</span></button>
      <button class="askopt" data-act="asktheirs" aria-pressed="false"><b>${head(a.theirs)}</b><span>${line(a.theirs)}</span></button></div>`;
  }
  function askAnswer(theirs) {
    if (quickMany && quickMany.ask) {
      const t = quickMany.ask.theirs; quickMany.ask = null;
      if (theirs) { t.forEach(d => { if (!(d.rate > 0)) { d.rateLook = null; wantRate(d); } if (d.flowAsk && d.flowTwin && d.flowTwin.flowAsk) { setFlow(d, d.flowTwin.flowAsk.pick); d.flowAsk.touched = !!d.flowTwin.flowAsk.touched; } }); if (t.length > 1) { quickMany = t; quickDraft = t[0]; } else { quickMany = null; quickDraft = t[0]; } }
      renderQuick(quickDraft); return;
    }
    const d = quickDraft; if (!d || !d.ask) return;
    if (theirs) { d.amount = d.ask.amount; d.math = null; d.mathOf = null; d.warnAmount = false; if (d.ask.title && !d.titleEdited) { d.title = d.ask.title; d.aiTitle = d.type; } }
    d.ask = null; renderQuick(d);
  }
  function aiMerge(d, a) {
    const keepFlow = d.flowAsk ? { t: d.title } : null; // 1.19: your answer in the yellow note decides; Gemini can't undo it
    if (a.type && TYPES[a.type] && !(a.type === 'transfer' && !d.flowAsk && !d.flowSet) && !(a.type === 'investment' && a.sub === 'Savings' && d.flowSet !== 'savings' && d.type !== 'investment') && !d.flowAsk && !(d.flowSet && a.type !== d.type)) d.type = a.type;
    // 1.22: only an amount that's in your words (a bill photo has no words to check)
    if (d.amount == null && typeof a.amount === 'number' && a.amount > 0 && (d.fromScan || window.XT.AI.amountsOk(d.raw, [a.amount], draftCtx()))) { d.amount = a.amount; d.warnAmount = false; }
    // 1.22: another day only when you named one (a bill photo shows its own date); "groceries 1200" stays today
    const daySaid = d.fromScan || d.date !== todayYmd() || /\b(yesterday|ago|back|before|earlier|last|previous|kal|parso|parson|parsoo|(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|\d{1,2}(?:st|nd|rd|th)|\d{1,2}[\/.-]\d{1,2}|date|week|month|year)\b/i.test(String(d.raw || ''));
    if (a.date && /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.date <= todayYmd() && daySaid) d.date = a.date;
    if (d.type === 'expense' || d.type === 'refund') {
      const b = bucketById(a.bucket);
      // on a family trip, keep the family-travel routing even if Gemini says Personal
      const keepFam = ((parseCtx().familyTrip && d.bucket === 'famtravel') || (parseCtx().onTrip && d.bucket === 'travel')) && b && b.id === 'personal';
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
    if (!d.titleEdited && a.title) { d.title = String(a.title).trim().slice(0, 48); d.aiTitle = d.type; }
    // 1.22: a joined entry's note lists its pieces ("Swiggy 450, Zomato 320"); Gemini's "no detail" doesn't wipe it
    if (a.note !== undefined && !d.pieces) d.note = a.note ? String(a.note).trim().slice(0, 300) : '';
    // 1.22: only a split you said ("split", "half", "owes", "each"…); Gemini can't add one to "dinner with Rahul 1200"
    const splitSaid = !!(d.split || d.splitN) || /\b(split\w*|half|halves|share[ds]?|sharing|owes?|owed|each|dutch|divided?|50[- ]?50|fifty[- ]fifty|aadha|baant\w*)\b/i.test(String(d.raw || ''));
    if (d.type === 'expense' && splitSaid && a.splitPerson && typeof a.splitShare === 'number' && a.splitShare > 0 && (!d.amount || a.splitShare < d.amount)) d.split = { person: String(a.splitPerson).replace(/^./, c => c.toUpperCase()), share: a.splitShare };
    if (activeTrip() && typeof a.tripRelated === 'boolean' && !d.flowAsk && !d.flowSet && !d.tripTouched && !d.curAsk && !(d.where && d.where.pick) && (d.type === 'expense' || d.type === 'refund') && !window.XT.detectCurrency(String(d.raw || '').toLowerCase(), parseCtx().dollar)) {
      d.tripTag = a.tripRelated;
      if (!a.tripRelated && d.currency !== HOME()) { d.currency = HOME(); d.rate = 1; }
      if (a.tripRelated && d.currency === HOME()) { d.currency = activeTrip().currency; d.rate = rateFor(d.currency) || null; wantRate(d); }
    }
    // where it was spent: Gemini can spot a trip the rules missed, and the right local dollar
    if (!activeTrip() && (d.type === 'expense' || d.type === 'refund')) aiAway(d, a);
    if (keepFlow && (d.flowAsk.kind === 'emi' || d.flowAsk.kind === 'wallet') && (!d.flowAsk.bucket || d.flowAsk.bucket === 'misc') && bucketById(d.bucket) && !/^(misc|transfers|investments|income|loans)$/.test(d.bucket)) { d.flowAsk.bucket = d.bucket; d.flowAsk.sub = d.sub; d.confident = true; } // Gemini's bucket for when it's spending
    if (keepFlow) { setFlow(d, d.flowAsk.pick); if (!d.titleEdited) d.title = d.flowAsk.title || keepFlow.t || d.title; }
    else if (d.flowSet && d.flowFixed) { d.type = d.flowFixed.type; d.bucket = d.flowFixed.bucket; d.sub = d.flowFixed.sub; }
    d.ai = true; d.suggested = { bucket: d.bucket, sub: d.sub || null };
  }
  function aiAway(d, a) {
    const raw = String(d.raw || '').toLowerCase();
    const id = a.country && /^[a-z]{2}$/i.test(a.country) ? a.country.toLowerCase() : null;
    const c = id ? countryById(id) : null;
    const said = window.XT.namedCurrency(raw);
    const generic = !said && /\$|\bdollars?\b|\bbucks\b/.test(raw);
    // "$5" with a place: take Gemini's local dollar; a currency you named yourself always stands
    if (a.currency && /^[A-Z]{3}$/.test(a.currency) && a.currency !== d.currency && generic && c && c[2] === a.currency) { d.currency = a.currency; d.rate = rateFor(d.currency) || null; wantRate(d); }
    if (!c || d.away) return;
    const home = (settings.homeCountry || 'in').toLowerCase();
    const booking = d.bucket === 'travel' && ['Flights', 'Stay', 'Visa & fees'].includes(d.sub);
    if (c[0] === home && !booking && !activeTrip() && !/\b(trip|holiday|vacation|getaway)\b/.test(raw)) return;
    d.away = { id: c[0], country: c[1], cur: c[2], place: null, how: 'gemini', booking, home: c[0] === home, curSaid: !!said || generic };
    askMoney([d]);
  }
  /* ---------- group splits (1.17) ---------- */
  // on a trip with a group, "split 4 ways" knows who's in it; "split" alone means everyone on the trip
  function fillSplit(d) {
    const sp = d.splitN; if (!sp) return;
    const t = activeTrip(); const grp = d.tripTag !== false && t ? (t.group || []) : [];
    if (sp.payer && sp.payer !== 'me') { const g = grp.find(x => personKey(x) === personKey(sp.payer)) || knownPeople().find(x => personKey(x) === personKey(sp.payer)); if (g) sp.payer = g; }
    sp.names = sp.names.map(x => grp.find(g => personKey(g) === personKey(x)) || knownPeople().find(g => personKey(g) === personKey(x)) || x);
    if (sp.n == null && grp.length && !sp.names.length) sp.n = grp.length + 1;
    if (sp.payer === 'me' && sp.n && sp.names.length < sp.n - 1) {
      const rest = grp.filter(g => !sp.names.some(x => personKey(x) === personKey(g)));
      if (rest.length === sp.n - 1 - sp.names.length) sp.names = sp.names.concat(rest);
    }
  }
  function splitState(d) {
    const sp = d.splitN; if (!sp) return null;
    if (!sp.n || sp.n < 2) return { ok: false, need: 'How many people, you included?' };
    if (!(d.amount > 0)) return { ok: false, need: 'Add the total first' };
    const { base, payerPart } = window.XT.splitShares(d.amount, sp.n, d.currency);
    const cur = v => d.currency !== HOME() ? fmtCur(d.currency, v) : money2(v);
    if (sp.payer !== 'me') {
      if (!sp.payer) return { ok: false, need: 'Who paid?' };
      return { ok: true, share: base, lines: [`You owe ${esc(sp.payer)} ${cur(base)}`], cur };
    }
    const want = sp.n - 1;
    if (sp.names.length !== want) return { ok: false, share: payerPart, need: sp.names.length < want ? `Pick ${want - sp.names.length} more ${want - sp.names.length === 1 ? 'person' : 'people'} who owe you` : `That's ${sp.names.length} people: make it ${sp.names.length + 1} ways`, cur };
    return { ok: true, share: payerPart, lines: sp.names.map(p => `${esc(p)} owes you ${cur(base)}`), cur };
  }
  function splitEditor(d) {
    const sp = d.splitN; if (!sp) return '';
    const st = splitState(d); const t = activeTrip();
    const pool = [...new Set([...(d.tripTag !== false && t ? t.group || [] : []), ...knownPeople()].map(x => x))].filter((x, i, a) => a.findIndex(y => personKey(y) === personKey(x)) === i);
    const chosen = x => sp.names.some(y => personKey(y) === personKey(x));
    const payerOpts = ['me'].concat(pool.slice(0, 6)); if (sp.payer !== 'me' && !payerOpts.some(x => personKey(x) === personKey(sp.payer))) payerOpts.push(sp.payer);
    const owePool = pool.filter(x => sp.payer === 'me' || personKey(x) !== personKey(sp.payer));
    return `<div class="card" style="padding:14px;margin-top:12px;border-color:#2C3E52" id="splitBox">
      <div class="between"><span style="font-weight:600;color:var(--bright)">Split equally</span><button class="minilink" data-act="spremove">Remove split</button></div>
      <div class="between" style="margin-top:10px"><span class="small">People, you included</span><span class="stepper"><button data-act="spn" data-d="-1" aria-label="Fewer people">−</button><span class="n num">${sp.n || '?'}</span><button data-act="spn" data-d="1" aria-label="More people">+</button></span></div>
      <div class="small muted" style="margin-top:10px">Who paid?</div>
      <div class="chips" style="margin-top:6px">${payerOpts.map(p => `<button class="chip ${personKey(sp.payer) === personKey(p) ? 'on' : ''}" data-act="sppayer" data-v="${esc(p)}">${p === 'me' ? 'You' : esc(p)}</button>`).join('')}</div>
      ${sp.payer === 'me' ? `<div class="small muted" style="margin-top:10px">Who owes you?${sp.n ? ` Pick ${sp.n - 1}.` : ''}</div>
        <div class="chips" style="margin-top:6px">${sp.names.filter(x => !owePool.some(y => personKey(y) === personKey(x))).concat(owePool).map(p => `<button class="chip ${chosen(p) ? 'on' : ''}" data-act="spname" data-v="${esc(p)}">${chosen(p) ? '✓ ' : '+ '}${esc(p)}</button>`).join('')}</div>` : ''}
      <div class="row" style="gap:8px;margin-top:8px"><input id="spName" class="setin" placeholder="${sp.payer === 'me' ? 'Add a name' : 'Someone else paid? Name'}" autocapitalize="words" autocomplete="off" style="flex:1;min-width:0"><button class="btn ghost" data-act="spadd" style="width:auto;min-height:44px;padding:0 14px">Add</button></div>
      ${st && st.share != null ? `<div class="between" style="margin-top:12px"><span class="small">Your share <span class="muted">(counts as spending)</span></span><span class="num" style="color:var(--bright)">${st.cur(st.share)}</span></div>` : ''}
      ${st && st.ok ? st.lines.map(l => `<div class="small" style="color:var(--warn);margin-top:4px">${l}</div>`).join('') : `<div class="small" style="color:var(--warn);margin-top:6px">${st ? st.need : ''}</div>`}
    </div>`;
  }
  function splitDraft() { return layer && layer.kind === 'review' ? draft : quickDraft; }
  function splitRedraw() {
    if (layer && layer.kind === 'review') { openReview(); const b = $('#splitBox'); if (b) b.scrollIntoView({ block: 'nearest' }); }
    else if (quickDraft) renderQuick(quickDraft);
  }
  // 1.19: the yellow note for a card bill, an EMI, cash or a wallet: on the card, or under its own row in a list
  /* ---------- 1.22 (the owner's calls): two questions on the check card ---------- */
  // "Settled with Rahul 500": the way People shows (he owes you: he paid you; you owe him: you paid him), and the card says which way.
  // "Rahul paid 500 for lunch" (no split said): Not my spending · I owe Rahul · I'll pay my half.
  // A pick re-reads the note as if you'd said it that way, so it saves exactly like those words would.
  function whoDetect(d, text) {
    if (d.whoAsk || d.type !== 'expense' || d.split || d.splitN || d.amount == null) return;
    const t = String(text || '');
    // "settled with X" / "settled up with X", or "settled X" when X is someone you know
    const sm = t.match(/\bsettled?\s+(?:up\s+)?with\s+([A-Za-z][A-Za-z.'-]{1,30})\b/i) || (m => m && people().some(p => personKey(p) === personKey(m[1])) ? m : null)(t.match(/\bsettled?\s+(?:up\s+)?([A-Za-z][A-Za-z.'-]{1,30})\b/i));
    if (sm && !/^(?:up|with|the|a|my|it|bill|card|account|loan|him|her|them)$/i.test(sm[1])) {
      const known = people().find(p => personKey(p) === personKey(sm[1]));
      const name = known || sm[1].charAt(0).toUpperCase() + sm[1].slice(1);
      const p = loanBook()[personKey(name)], net = p ? p.net : 0;
      d.whoAsk = { kind: 'settle', person: name, base: t, net, pick: net > 0.5 ? 'in' : 'out' };
      whoApply(d, d.whoAsk.pick, true); return;
    }
    // someone else paid, and nothing says how to share it
    let payer = null;
    try { const sp = parseText(t + ' split 2 ways', draftCtx()); payer = sp && sp.splitN && sp.splitN.payer && !/^(?:you|i|me|we)$/i.test(sp.splitN.payer) ? sp.splitN.payer : null; } catch (_) {}
    if (payer && new RegExp('\\b' + payer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+paid\\b', 'i').test(t)) d.whoAsk = { kind: 'paidfor', person: payer, base: t, pick: null };
  }
  function whoApply(d, pick, first) {
    const w = d.whoAsk; if (!w) return d;
    const amt = d.currency && d.currency !== HOME() ? `${d.amount} ${d.currency}` : String(d.amount);
    let n = null;
    if (w.kind === 'settle') n = parseText(pick === 'in' ? `${w.person} paid me back ${amt}` : `paid ${w.person} back ${amt}`, draftCtx());
    else if (pick === 'owe') n = parseText(`borrowed ${amt} from ${w.person}`, draftCtx());
    else if (pick === 'half') n = parseText(w.base + ' split 2 ways', draftCtx());
    else if (pick === 'none') n = Object.assign(parseText(w.base, draftCtx()), { type: 'transfer', bucket: 'transfers', sub: null });
    if (!n) return d;
    const keep = { date: d.date, currency: d.currency, rate: d.rate, trip: d.trip, tripTag: d.tripTag, tripTouched: d.tripTouched, away: d.away, fromQuick: d.fromQuick, raw: d.raw, note: d.note };
    for (const k of ['type', 'bucket', 'sub', 'person', 'split', 'splitN', 'paidBy']) d[k] = n[k] == null ? null : n[k];
    if (w.kind === 'paidfor') { const what = String(parseText(w.base, draftCtx()).title || ''); d.title = pick === 'none' ? (what ? `${what} · ${w.person} paid` : `${w.person} paid`) : pick === 'owe' ? `Borrowed from ${w.person}` : (what || n.title); if (pick === 'owe' && what && !keep.note) keep.note = what; }
    else d.title = n.title;
    Object.assign(d, keep); d.amount = d.amount == null ? n.amount : d.amount;
    if (pick === 'half') { const sp = parseText(w.base + ' split 2 ways', draftCtx()); d.splitN = sp.splitN; d.split = null; }
    w.pick = pick; if (!first) w.touched = true;
    d.warnPerson = false; d.warnBucket = false;
    return d;
  }
  function whoBox(d, i) {
    const w = d && d.whoAsk; if (!w || d.off || d.ph) return '';
    const a = d.currency !== HOME() ? fmtCur(d.currency, d.amount) : money2(d.amount), P = esc(w.person);
    const opt = (v, b, sub) => `<button class="askopt${w.pick === v ? ' on' : ''}" data-act="whopick" data-i="${i}" data-v="${v}" aria-pressed="${w.pick === v}"><b>${b}</b><span>${sub}</span></button>`;
    if (w.kind === 'settle') {
      const why = w.net > 0.5 ? `People shows ${P} owes you ${money2(w.net)}.` : w.net < -0.5 ? `People shows you owe ${P} ${money2(-w.net)}.` : `People shows nothing open with ${P}.`;
      return `<div class="askbox whobox" id="whoBox" role="group" aria-label="Which way?"><div class="q">Settled with ${P}: which way?</div><div class="small" style="color:#C9BFA6;line-height:1.5;margin:-2px 0 4px">${why}</div>${opt('in', `${P} paid you ${a}`, 'Got back · not spending')}${opt('out', `You paid ${P} ${a}`, 'Paid back · not spending')}</div>`;
    }
    return `<div class="askbox whobox" id="whoBox" role="group" aria-label="Did ${P} pay for you?"><div class="q">Did ${P} pay for you?</div>${opt('none', 'Not my spending', `${P} treated you · not in your spending`)}${opt('owe', `I owe ${P}`, `${a}, to pay back`)}${opt('half', 'I’ll pay my half', `${money2(d.amount / 2)} spending, and you owe ${P} that`)}</div>`;
  }
  function flowBox(d, i, name) {
    const f = d && d.flowAsk; if (!f || d.off || d.ph) return '';
    const a = d.amount == null ? '' : d.currency !== HOME() ? fmtCur(d.currency, d.amount) : money2(d.amount);
    const it = String(f.item || ''), itl = it.length > 1 && it[1] === it[1].toLowerCase() ? it[0].toLowerCase() + it.slice(1) : it;
    const Q = { bill: 'Did you already log what you bought with this card?', emi: it ? `Did you log the ${esc(itl)}’s full price when you bought it?` : 'Did you log the full price when you bought it?', cash: 'Will you log what you buy with this cash?', wallet: `Will you log what you buy with ${esc(it || 'this wallet')}?` }[f.kind];
    const Y = { bill: 'Leave the bill out of my spending', emi: 'Leave this EMI out of my spending', cash: 'Only what I buy with it goes in my spending', wallet: 'Only what I buy with it goes in my spending' }[f.kind];
    const N = (f.kind === 'cash' || f.kind === 'wallet') ? `Add ${a} to my spending now` : `Add ${a} to my spending`;
    const why = f.kind === 'bill' ? `<div class="small" style="color:#E9DDBF;line-height:1.5;margin:-2px 0 4px">You’ve logged ${f.nudged && f.pick === 'no' && !f.touched ? 'only ' : ''}${money2(f.logged || 0)} ${f.since}.</div>` : '';
    const opt = (v, b, sub) => `<button class="askopt${f.pick === v ? ' on' : ''}" data-act="flowpick" data-i="${i}" data-v="${v}" aria-pressed="${f.pick === v}"><b>${b}</b><span>${sub}</span></button>`;
    return `<div class="askbox flowbox" role="group" aria-label="${Q}">${name ? `<div class="small" style="color:#C9BFA6;margin-bottom:2px">${esc(name)}</div>` : ''}<div class="q">${Q}</div>${why}${opt('yes', 'Yes', Y)}${opt('no', 'No', N)}</div>`;
  }
  function renderQuick(d) {
    const qp = $('#quickPreview'); if (!qp) return;
    if (quickMany) { renderMany(quickMany); return; }
    const st = statusOf(d); const bi = bucketInfo(d.bucket);
    const wait = whereWait(d); // a bill that doesn't show its currency: no money sign until you say where it's from
    const amt = d.amount == null ? '<span style="color:var(--warn)">No amount heard</span>' : wait ? plainAmt(d.amount) : (d.currency !== HOME() ? `${fmtCur(d.currency, d.amount)}${d.rate > 0 ? ` <span class="muted small">≈ ${fmtCur(HOME(), d.amount * d.rate)}</span>` : ''}` : money(d.amount));
    // 1.18: no rate yet: say so under the amount (never a made-up 1:1 figure)
    const rateLine = !wait && d.amount != null && d.currency !== HOME() && !(d.rate > 0) ? `<div class="mathline" style="color:var(--warn)">${d.rateLook === 'busy' ? `Getting today’s ${esc(d.currency)} rate…` : `Needs the ${esc(d.currency)} rate. Fix & save asks for it.`}</div>` : '';
    let what;
    if (LOAN_TYPES.includes(d.type)) what = `${TYPES[d.type].label} · ${d.person ? esc(d.person) : '<span style="color:var(--warn)">who?</span>'}`;
    else if (d.type === 'income') what = `Income · ${esc(d.sub || 'Other')}`;
    else what = `${esc(bi.label)}${d.sub ? ' · ' + esc(d.sub) : ''}`;
    const spAmt = v => d.currency !== HOME() ? fmtCur(d.currency, v) : money2(v); // 1.22: in the money said, with paise
    const splitLine = d.split ? `<div class="small" style="color:var(--warn);margin-top:6px">${esc(d.split.person)} owes you ${spAmt(d.split.share || 0)} · you pay ${spAmt(round2((d.amount || 0) - (d.split.share || 0)))}</div>` : '';
    const needsEdit = d.amount == null || (LOAN_TYPES.includes(d.type) && !d.person) || (d.splitN && !(splitState(d) || {}).ok) || (!wait && d.currency !== HOME() && !(d.rate > 0) && d.rateLook !== 'busy');
    const askAmt = v => d.currency !== HOME() ? fmtCur(d.currency, v) : money2(v), myTitle = String(d.title || '').split(' · ')[0];
    const ask1 = d.ask ? `<div class="askbox" role="group" aria-label="What did you mean?"><div class="q">What did you mean?</div><div class="row" style="gap:8px"><button class="askopt on" data-act="askkeep" aria-pressed="true" style="flex:1;min-width:0"><b>${askAmt(d.amount)}</b><span>${esc(d.math && d.mathOf === d.amount && (!myTitle || myTitle.toLowerCase() === String(d.ask.title || '').toLowerCase()) ? d.math : myTitle || d.math || '')}</span></button><button class="askopt" data-act="asktheirs" aria-pressed="false" style="flex:1;min-width:0"><b>${askAmt(d.ask.amount)}</b><span>${esc(d.ask.title || 'Just ' + askAmt(d.ask.amount))}</span></button></div></div>` : '';
    const rp = d.repeat, rpWhen = rp ? sinceLabel(rp.e.date) : '';
    const rep1 = rp ? `<div class="askbox" role="group" aria-label="${rp.same ? 'Saved before' : 'Looks like a repeat'}"><div class="q">${rp.same ? 'You saved this photo before' : 'Looks like a repeat'}</div><div class="small" style="color:#E9DDBF;line-height:1.5">${rp.same ? `It’s saved as ${entryMoney(rp.e)} · ${esc(rp.e.title || 'Bill')}, ${/^(today|yesterday)$/.test(rpWhen) ? rpWhen : 'on ' + esc(rpWhen)}.` : `You logged ${entryMoney(rp.e)} · ${esc(rp.e.title || 'Bill')} ${/^(today|yesterday)$/.test(rpWhen) ? rpWhen : 'on ' + esc(rpWhen)}.`}</div><div class="row" style="gap:8px"><button class="askopt on" data-act="scanskip" style="flex:1;text-align:center"><b>Don’t save it</b></button><button class="askopt" data-act="scannew" style="flex:1;text-align:center"><b>${rp.same ? 'Save it again' : 'It’s a new one'}</b></button></div></div>` : '';
    qp.innerHTML = `<div class="card" style="padding:16px">${rep1}${whereAsk([d])}${ask1}${moneyAsk([d])}${flowBox(d, -1)}${whoBox(d, -1)}${billAskBox(d, -1)}
      <button data-act="quickedit" style="all:unset;display:block;width:100%;cursor:pointer" aria-label="Edit details">
        <div class="between"><div class="num" style="font-size:30px;font-weight:500;color:var(--bright)">${amt}</div><span class="typeword" style="color:${st[1]}"><i style="background:${st[1]}"></i>${st[0]}</span></div>
        ${mathLine(d)}${rateLine}
        ${d.title ? `<div style="margin-top:8px;font-size:15px;color:var(--bright)">${esc(d.title)}</div>` : ''}
        ${d.fromScan && d.note ? `<div class="small muted" style="margin-top:4px;line-height:1.45">${esc(d.note)}</div>` : ''}
        <div class="row" style="gap:8px;margin-top:${d.title ? 4 : 10}px;font-size:14px"><span class="dot" style="background:${bi.color}"></span><span>${what}</span><span class="muted" style="margin-left:auto">${esc(niceDay(d.date))}</span></div>
        ${splitLine}
        ${d.splitN ? (() => { const st = splitState(d); return st && st.ok ? `<div class="small" style="color:var(--warn);margin-top:6px">Your share ${st.cur(st.share)} · ${st.lines.join(' · ')}</div>` : ''; })() : ''}
        ${d.aiPending ? '<div class="small muted" style="margin-top:6px">✨ Checking with Gemini…</div>' : d.ai ? `<div class="small muted" style="margin-top:6px">✨ ${d.fromScan ? 'Read' : 'Sorted'} by Gemini</div>` : ''}
        ${d.warnBucket && !d.choices && !d.missing ? '<div class="small" style="color:var(--warn);margin-top:6px">Not sure about the bucket. Tap to pick one.</div>' : ''}
      </button>
      ${tripChip(d)}${awayLine(d)}
      ${d.pieces ? `<button class="mone" data-act="groupsplit" style="justify-content:center;width:100%;margin-top:6px">Make it ${d.pieces.length} entries</button>` : ''}
      ${d.splitN && !(splitState(d) || {}).ok ? splitEditor(d) : ''}
      ${d.choices ? `<div class="small" style="color:var(--warn);margin-top:12px">Which one is it?</div><div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">${d.choices.map((c, i) => { const cb = bucketInfo(c.bucket); return `<button class="btn ghost" data-act="pickchoice" data-i="${i}" style="flex:1;min-height:40px;font-size:13px;padding:8px 10px"><span class="dot" style="background:${cb.color}"></span> ${esc(cb.label)}${c.sub ? ' · ' + esc(c.sub) : ''}</button>`; }).join('')}</div>` : ''}
      ${d.missing ? (() => { const lbl = (d.missing === 'travel' ? window.XT.TRAVEL_BUCKET : window.XT.DEFAULT_BUCKETS.find(b => b.id === d.missing)).label; const med = /Medical$/.test(lbl); return `<div class="small" style="color:${med ? 'var(--muted)' : 'var(--warn)'};margin-top:12px;line-height:1.5">${med ? `Want <b style="color:var(--text)">${esc(lbl.replace(/'s Medical$/, ''))}’s</b> medical costs in their own bucket?` : `This looks like <b>${esc(lbl)}</b>, but that isn't one of your buckets.`}</div><button class="btn ghost" data-act="addmissing" style="margin-top:8px;min-height:40px;font-size:13px">Add ${esc(lbl)}</button>`; })() : ''}
      ${d.offerMed && d.bucket === 'family' && !d.missing ? `<div class="small muted" style="margin-top:12px;line-height:1.5">Want <b style="color:var(--text)">${esc(d.offerMed)}’s</b> medical costs in their own bucket?</div><button class="btn ghost" data-act="addmed" data-n="${esc(d.offerMed)}" style="margin-top:8px;min-height:40px;font-size:13px">Add ${esc(d.offerMed)}’s Medical</button>` : ''}
      ${d.offerPerson && d.bucket !== 'family' && !d.missing && !d.choices && d.type === 'expense' ? `<div class="small muted" style="margin-top:12px;line-height:1.5">Is <b style="color:var(--text)">${esc(d.offerPerson)}</b> someone you send money to?</div><button class="btn ghost" data-act="addperson" data-n="${esc(d.offerPerson)}" style="margin-top:8px;min-height:40px;font-size:13px">Add ${esc(d.offerPerson)} to Family</button>` : ''}
      <div class="row" style="margin-top:14px;gap:8px">
        <button class="btn ghost" data-act="quickedit" style="flex:1">Edit</button>
        <button class="btn" data-act="quicksave" style="flex:2;min-height:46px;font-size:15px${wait ? ';opacity:.5' : ''}">${needsEdit ? 'Fix & save' : 'Save'}</button>
      </div></div>`;
    setCapUI();
  }
  // 1.18: how a sum was worked out ("300 + 200"), shown under the amount until you change the amount
  const mathLine = d => d && d.math && d.amount === d.mathOf ? `<div class="mathline num">${esc(d.math)}</div>` : '';
  // what one row of a list still needs, in a few words ('' when it's ready)
  function manyNeed(d) {
    if (d.amount == null) return 'No amount';
    if (whereWait(d)) return 'Trip or home?';
    if (LOAN_TYPES.includes(d.type) && !d.person) return 'Who was it with?';
    if (d.splitN && !(splitState(d) || {}).ok) return 'Finish the split';
    if (d.split && (!d.split.share || d.split.share >= d.amount)) return 'Check the split';
    if (d.currency !== HOME() && !(d.rate > 0)) return d.rateLook === 'busy' ? '' : `Needs the ${d.currency} rate`;
    return '';
  }
  const inHome = d => d.amount == null || whereWait(d) ? null : d.currency === HOME() ? d.amount : d.rate > 0 ? d.amount * d.rate : null;
  // 1.18: several amounts said with "and": one list card, a row each. Tap a row to check it; x leaves it out.
  function renderMany(list) {
    const qp = $('#quickPreview'); if (!qp) return;
    const on = list.filter(d => !d.off);
    const tots = on.map(inHome); const known = on.length && tots.every(v => v != null);
    const needs = on.filter(d => manyNeed(d)).length;
    const sj = d => d.scanN ? scanJobs.find(j => j.n === d.scanN) : null;
    const thumb = j => j && j.url ? `<img class="sthumb" src="${j.url}" alt="">` : '';
    const rows = list.map((d, i) => {
      if (d.ph) {
        const j = sj(d) || {};
        const st = j.state === 'notbill' ? 'Not a bill, so it won’t be saved' : j.state === 'fail' ? (j.err === 'offline' ? 'You’re offline' : j.err === 'limit' ? 'Google asked us to slow down' : j.err === 'image' ? 'Couldn’t open this photo' : 'Couldn’t read it') : 'Reading…';
        const act = j.state === 'fail' ? `<button class="btn ghost" data-act="scanretry" data-n="${j.n}">Retry</button>` : j.state === 'notbill' ? `<button class="btn ghost" data-act="scanrm" data-n="${j.n}">Remove</button>` : '<span class="spin" aria-hidden="true" style="margin-right:10px"></span>';
        return `<div class="mrow off scanrow">${thumb(j)}<span class="grow"><span class="t">Photo ${j.n}</span><span class="s"${j.state === 'notbill' || j.state === 'fail' ? ' style="color:var(--warn)"' : ''}>${st}</span></span>${act}</div>`;
      }
      const amt = d.amount == null ? '<span style="color:var(--warn)">—</span>' : whereWait(d) ? plainAmt(d.amount) : d.currency !== HOME() ? `${fmtCur(d.currency, d.amount)}${d.rate > 0 ? `<span class="muted"> ≈ ${money(d.amount * d.rate)}</span>` : ''}` : money(d.amount);
      if (d.off) return `<div class="mrow off">${thumb(sj(d))}<span class="grow small muted">Left out · ${esc(d.part && d.part.skip === 'total' ? 'Total' : d.part && d.part.skip === 'balance' ? 'Balance' : d.title || 'Entry ' + (i + 1))} · ${amt}${d.offWhy ? `<span class="s" style="color:var(--warn)">${esc(d.offWhy)}</span>` : ''}</span><button class="btn ghost" data-act="manyput" data-i="${i}">Put back</button></div>`;
      const bi = bucketInfo(d.bucket); const need = manyNeed(d);
      const what = LOAN_TYPES.includes(d.type) ? `${TYPES[d.type].label}${d.person ? ' · ' + esc(d.person) : ''}` : d.type === 'income' ? `Income · ${esc(d.sub || 'Other')}` : d.type === 'transfer' || (d.type === 'investment' && d.sub === 'Savings') ? esc(statusOf(d)[0]) : `${d.type === 'refund' ? 'Refund · ' : ''}${esc(bi.label)}${d.sub ? ' · ' + esc(d.sub) : ''}`;
      return `<div class="mrow${need ? ' need' : ''}">${thumb(sj(d))}<button class="mmain" data-act="manyedit" data-i="${i}" aria-label="Check entry ${i + 1}">
          <span class="grow"><span class="t">${esc(d.title || 'Entry ' + (i + 1))}</span><span class="s"><span class="dot" style="background:${LOAN_TYPES.includes(d.type) ? 'var(--warn)' : bi.color}"></span> ${what}${d.date !== todayYmd() ? ' · ' + esc(niceDay(d.date)) : ''}${d.tripTag && activeTrip() && !whereWait(d) ? ' · ✈' : ''}</span>${need ? `<span class="s" style="color:var(--warn)">${esc(need)}</span>` : ''}${d.split ? `<span class="s" style="color:var(--warn)">Split · ${esc(d.split.person)} owes you ${money2(d.split.share || 0)}</span>` : d.splitN ? `<span class="s" style="color:var(--warn)">Split ${d.splitN.n} ways</span>` : ''}${mathLine(d)}</span>
          <span class="num amt">${amt}</span></button><button class="iconbtn mx" data-act="manyedit" data-i="${i}" aria-label="Edit entry ${i + 1}">${ICON.pen}</button><button class="iconbtn mx" data-act="manyoff" data-i="${i}" aria-label="Leave entry ${i + 1} out">${ICON.x}</button></div>${d.flowAsk ? `<div class="mflow">${flowBox(d, i, d.title || 'Entry ' + (i + 1))}</div>` : ''}${d.billAsk && billAskBox(d, i) ? `<div class="mflow">${billAskBox(d, i, d.title || 'Entry ' + (i + 1))}</div>` : ''}`;
    }).join('');
    const lead = on.find(d => d.away) || {};
    qp.innerHTML = `<div class="card manycard">${askBox(list)}${whereAsk(list)}${moneyAsk(list)}
      <div class="between"><div class="num" style="font-size:22px;font-weight:500;color:var(--bright)">${plural(on.length, 'entry', 'entries')}${known ? ' · ' + money2(tots.reduce((a, v) => a + v, 0)) : ''}</div></div>
      <div class="list mlist">${rows}</div>
      ${awayLine(lead)}
      ${list.some(d => d.fromScan || d.ph || d.split || d.splitN) ? '' : '<button class="mone" data-act="manyone">Make it one entry</button>'}
      <button class="btn" data-act="quicksave" style="min-height:46px;font-size:15px"${on.length ? '' : ' disabled'}>${needs ? `Fix ${needs === 1 ? 'it' : needs} & save` : `Save ${on.length === 1 ? 'it' : 'all ' + on.length}`}</button>
    </div>`;
    setCapUI();
  }
  // a row's details page: Done goes back to the list, nothing is saved yet
  function editMany(i) {
    const d = quickMany && quickMany[i]; if (!d) return;
    d.inMany = true; draft = d; editingId = null; openReview();
  }
  function manyBack() {
    if (layer && layer.kind === 'review') readFields();
    const list = quickMany; const text = (draft && draft.raw) || ''; const sc = !!(draft && draft.fromScan); draft = null; editingId = null;
    closeLayer(); openCapture(sc ? '' : text, { mode: sc ? 'scan' : 'speak', keep: list });
  }
  // "Make it one entry": one entry for the whole sum, the pieces kept in the note
  function joinMany() {
    const list = (quickMany || []).filter(d => !d.off); if (!list.length) return;
    const b = $('#say'); const text = b ? b.value.trim() : list[0].raw || '';
    const one = buildDraft(text);
    // 1.19: only rows of the same kind (two card bills) keep the note; otherwise the joined entry is spending
    const kinds = new Set(list.map(d => d.flowAsk ? 'f:' + d.flowAsk.kind : d.flowSet ? 's:' + d.flowSet : '-'));
    const k0 = [...kinds][0];
    if (kinds.size === 1 && k0.startsWith('s:') && one.flowSet !== list[0].flowSet) { one.type = list[0].type; one.bucket = list[0].bucket; one.sub = list[0].sub; one.flowSet = list[0].flowSet; one.flowFixed = list[0].flowFixed ? Object.assign({}, list[0].flowFixed) : null; one.flow = null; one.flowAsk = null; one.warnBucket = false; }
    if (kinds.size === 1 && k0.startsWith('f:') && !(one.flowAsk && 'f:' + one.flowAsk.kind === k0)) { one.flow = list[0].flow; one.flowAsk = Object.assign({}, list[0].flowAsk); one.flowSet = false; }
    if (kinds.size > 1 || kinds.has('-') || !(one.flowAsk || one.flowSet)) {
      one.flow = null; one.flowAsk = null; one.flowSet = false; one.flowFixed = null;
      if (one.type === 'transfer' || (one.type === 'investment' && one.sub === 'Savings')) { one.type = 'expense'; const c = window.XT.classifyExpense(text.toLowerCase()); one.bucket = c[0]; one.sub = c[1] || null; one.warnBucket = one.bucket === 'misc'; }
    } else if (one.flowAsk) { const picks = new Set(list.map(d => d.flowAsk && d.flowAsk.pick)); setFlow(one, picks.size === 1 && list[0].flowAsk ? list[0].flowAsk.pick : 'no'); one.flowAsk.touched = picks.size === 1 && list.every(d => d.flowAsk && d.flowAsk.touched); }
    const same = list.every(d => d.currency === list[0].currency);
    if (same) { one.currency = list[0].currency; one.rate = list[0].rate || rateFor(one.currency) || null; one.amount = round2(list.reduce((a, d) => a + (d.amount || 0), 0)); one.math = list.map(d => String(d.amount || 0)).join(' + '); one.mathOf = one.amount; }
    else { const v = list.map(inHome); if (v.some(x => x == null)) { snack('Add the rates first, then join them', 'warn'); return; } one.currency = HOME(); one.rate = 1; one.amount = round2(v.reduce((a, x) => a + x, 0)); one.math = null; one.curAsk = null; }
    const parts = list.map(d => d.title).filter(Boolean); if (new Set(parts).size > 1 && !one.note) one.note = parts.join(', ').slice(0, 300);
    one.warnAmount = false; one.joined = true; quickMany = null; quickDraft = one; wantRate(one);
    renderQuick(one);
  }
  // 1.18: "Make it N entries": a joined entry goes back to the pieces it was made from
  function splitGroup() {
    const inReview = !!(layer && layer.kind === 'review');
    if (inReview) readFields();
    const d = inReview ? draft : quickDraft; if (!d || !d.pieces) return;
    const ps = d.pieces.map(x => { x.off = false; x.inMany = false; return x; });
    ps.forEach(x => { if (x.currency !== HOME() && !(x.rate > 0)) { x.rate = rateFor(x.currency) || null; if (!x.rate) { x.rateLook = null; wantRate(x); } } });
    const list = quickMany && quickMany.includes(d) ? quickMany.slice(0, quickMany.indexOf(d)).concat(ps, quickMany.slice(quickMany.indexOf(d) + 1)) : ps;
    list.forEach((x, i) => { x.part = Object.assign({}, x.part || {}, { i, n: list.length }); });
    clearTimeout(aiTimer); aiSeq++;
    if (inReview) { const text = d.raw || ''; draft = null; editingId = null; closeLayer(); openCapture(text, { mode: 'speak', keep: list }); return; }
    quickMany = list; renderQuick(quickDraft = list[0]);
  }
  // Save all: check every row first (the first one that needs something opens), then save them together, one Undo
  function saveMany() {
    const list = (quickMany || []).filter(d => !d.off); if (!list.length) return;
    if (scanJobs.some(j => j.state === 'wait' || j.state === 'read')) { snack('Wait for the photos to finish reading', 'warn'); return; } // 1.19: saving now would drop them
    const w = list.find(whereWait); if (w) { fieldError('#where' + (w.scanN || 0), 'Pick where this bill is from first'); return; }
    for (const d of list) {
      if (d.currency !== HOME() && !(d.rate > 0)) d.rate = rateFor(d.currency) || null;
      const bad = draftProblem(d);
      if (bad) { editMany(quickMany.indexOf(d)); fieldError(bad[0], bad[1]); return; }
    }
    clearTimeout(aiTimer); aiSeq++; // 1.22: saved: a Gemini check still waiting to go isn't sent (it's her paid key)
    const made = []; const firsts = []; madeBills = [];
    for (const d of list) { const r = draftEntries(d, null); made.push(...r.out); firsts.push(r.e); }
    const newBills = madeBills.slice();
    list.forEach((d, i) => { if (d.scanHash && firsts[i]) rememberScan(d.scanHash, firsts[i].id); });
    const fromScan = list.some(d => d.fromScan);
    for (const x of made) upsert(x);
    const total = firsts.reduce((a, e) => a + e.amount, 0);
    const go = (quickDraft && quickDraft.awayGo) || null; const lead = list.find(d => d.away);
    const sid = siriCur; if (sid) siriDone(sid); const nx = sid ? siriShown()[0] : null;
    persist(); render(); sync(false);
    draft = null; editingId = null; parsedCat = null; quickMany = null;
    savedThen(`✓ Saved ${list.length === 1 ? '' : 'all ' + list.length + ' '}· ${money2(total)}${newBills.length ? ' · bill added' : ''}`, () => openCapture(nx ? nx.text : '', { mode: fromScan ? 'scan' : 'speak', siri: nx && nx.id }), () => {
    // 1.19: only the entries said abroad go into the trip ("phone EMI 1200, Japan trip 200": the EMI stays home)
    if (lead) { const mine = list.map((d, i) => d.away && d.away.id === lead.away.id && firsts[i] && (firsts[i].type === 'expense' || firsts[i].type === 'refund') ? firsts[i] : null).filter(Boolean); if (mine.length) afterAway(Object.assign({ date: mine[0].date }, lead.away), mine.map(e => e.id), go); }
    });
  }
  function quickSave() {
    if (quickMany) { saveMany(); return; }
    const d = quickDraft; if (!d) return;
    if (d.whoAsk && !d.whoAsk.pick) { fieldError('#whoBox', `Pick one first: did ${d.whoAsk.person} pay for you?`); return; }
    if (whereWait(d)) { fieldError('#where' + (d.scanN || 0), 'Pick where this bill is from first'); return; }
    if (d.splitN && !(splitState(d) || {}).ok && d.amount != null) { fieldError('#splitBox', (splitState(d) || {}).need || 'Finish the split'); return; }
    if (d.amount != null && d.currency !== HOME() && !(d.rate > 0)) { d.rate = rateFor(d.currency) || null; if (!d.rate) { draft = d; editingId = null; openReview(); fieldError('#f_rate', `Add the ${d.currency} rate`); return; } }
    if (d.amount == null || (LOAN_TYPES.includes(d.type) && !d.person) || (d.split && (!d.split.share || d.split.share >= d.amount))) { draft = d; editingId = null; openReview(); return; }
    draft = d; editingId = null; saveDraft();
  }
  function toReview() {
    const b = $('#say'); const text = b ? b.value.trim() : '';
    stopListening();
    if (!text) { fieldError('#say', 'Say or type something first'); return; }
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
    repaid_by_me: ['Repayment · net zero', 'var(--good)', '#23402F'],
    transfer: ['Not spending', '#C9CDD2', 'var(--line)']
  };
  // 1.19: "Card bill · not spending", "Savings · not spending"
  const statusOf = d => d.type === 'transfer' && d.whoAsk && d.whoAsk.pick === 'none' ? [`Paid by ${d.whoAsk.person} · not spending`, '#C9CDD2', 'var(--line)'] : d.type === 'transfer' ? [(d.sub === 'Between accounts' ? 'Transfer' : d.sub || 'Transfer') + ' · not spending', '#C9CDD2', 'var(--line)']
    : d.type === 'investment' && d.sub === 'Savings' ? ['Savings · not spending', '#C9CDD2', 'var(--line)'] : STATUS[d.type];
  function openReview() {
    layer = { kind: 'review' }; deleteArmed = false;
    const d = draft;
    // a row of a list: describe() reads its own words. A joined entry's title, or one Gemini wrote, stays unless the kind changed
    const keepTitle = (d.pieces && d.titleFor === d.type) || (d.aiTitle && d.aiTitle === d.type);
    if (d.raw && !d.titleEdited && !keepTitle) d.title = window.XT.describe(d.raw, d).title; const st = statusOf(d);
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
    } else if (d.type === 'transfer') {
      fields += `<div class="field"><label>Kind</label><select id="f_sub">${window.XT.TRANSFER_SUBS.map(s => `<option ${d.sub === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>`;
    } else {
      fields += `<div class="field ${d.warnPerson ? 'warn' : ''}"><label>Person</label><input id="f_person" list="plist" placeholder="Who?" value="${esc(d.person || '')}" autocapitalize="words"><datalist id="plist">${pl.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>`;
    }
    fields += `<div class="field"><label for="f_date">Date</label><span class="datewrap"><span id="f_dateLbl">${esc(niceDay(d.date))}</span><span class="muted">${ICON.cal}</span><input id="f_date" type="date" value="${esc(d.date)}" max="${todayYmd()}" aria-label="Date"></span></div>`;
    fields += `<div class="field"><label>Title</label><input id="f_title" maxlength="80" placeholder="${esc(d.sub || bucketInfo(d.bucket).label || 'Title')}" value="${esc(d.title || '')}"></div>`;
    fields += `<div class="field stack"><label>Note</label><textarea id="f_note" rows="2" maxlength="400" placeholder="Optional details">${esc(d.note || '')}</textarea></div>`;
    if (d.billAsk && !editingId && (d.type === 'expense' || d.type === 'investment')) fields += `<div class="field"><label>Add to my bills<span class="small muted" style="display:block;margin-top:2px">${d.billAsk.every === 1 ? 'Every month' : d.billAsk.every === 3 ? 'Every 3 months' : 'Every year'}</span></label><button class="switch" id="f_billask" role="switch" aria-checked="${!!d.billAsk.on}" data-act="billask" data-i="-2" data-v="${d.billAsk.on ? '0' : '1'}"><span></span></button></div>`;
    let split = '';
    if (d.type === 'expense' && (!editingId || d.splitN)) {
      split = d.splitN ? splitEditor(d) : d.split
        ? `<div class="list"><div class="field"><label>Split with</label><input id="f_sp" list="plist2" value="${esc(d.split.person || '')}" placeholder="Name" autocapitalize="words"><datalist id="plist2">${pl.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>
           <div class="field"><label>Their share</label><input id="f_sa" inputmode="decimal" value="${d.split.share == null ? '' : esc(d.split.share)}"></div>
           <div class="field"><span class="small muted" id="splitInfo"></span><button class="link" data-act="nosplit">Remove split</button></div></div>`
        : `<div class="row" style="gap:8px"><button class="btn ghost" data-act="addsplitn" style="flex:1">Split equally</button><button class="btn ghost" data-act="addsplit" style="flex:1">Split with one person</button></div>`;
    }
    const usd = d.currency !== HOME() && !whereWait(d);
    const head = d.manual && d.fromLog && !editingId
      ? `<div class="between"><button class="iconbtn" data-act="close" aria-label="Close">${ICON.x}</button><span class="cap">Log something</span><span style="width:44px"></span></div>${logTabs('type')}`
      : `<div class="between"><button class="iconbtn" data-act="${d.inMany ? 'manyback' : editingId || d.manual ? 'close' : 'recapture'}" aria-label="Back">${ICON.back}</button><h1 style="font-size:16px">${editingId ? 'Edit entry' : d.inMany && quickMany ? (on => `${d.fromScan ? 'Bill' : 'Entry'} ${on.indexOf(d) + 1} of ${on.length}`)(quickMany.filter(x => !x.off)) : d.manual ? 'Add entry' : d.fromScan ? 'Check the bill' : 'Review'}</h1><span style="width:44px"></span></div>`;
    $('#layer').innerHTML = `<div class="overlay">
      ${head}
      ${d.raw && !editingId ? `<div class="small muted" style="text-align:center;font-style:italic">You said: “${esc(d.raw)}”</div>` : ''}
      ${editingId ? '' : whereAsk([d])}
      <div style="text-align:center">
        <div class="big-amt ${d.warnAmount ? 'warnamt' : ''}"><button class="cur" data-act="cur" style="background:none;border:0;min-height:44px" aria-label="Switch currency">${esc(whereWait(d) ? '?' : curSym(d.currency).trim())}</button><input id="f_amt" inputmode="decimal" placeholder="0" value="${d.amount == null ? '' : esc(d.amount)}"></div>
        ${mathLine(d)}
        ${usd ? `<div class="small muted" style="margin-top:4px">${esc(d.currency)} ≈ <span id="inrEq" class="num"></span> at ${esc(curSym(HOME()).trim())}<input id="f_rate" inputmode="decimal" value="${esc(d.rate || '')}" placeholder="rate" style="width:72px;background:var(--surface);border:1px solid var(--line);border-radius:8px;color:var(--text);text-align:center;padding:4px"> per 1 ${esc(d.currency)}</div>` : ''}
        <div style="margin-top:10px"><span class="typeword" style="color:${st[1]}"><i style="background:${st[1]}"></i>${st[0]}</span></div>
      </div>
      <div class="types">${typeChips}</div>
      <div class="list">${fields}</div>
      ${split}
      ${tripChip(d) ? `<div>${tripChip(d)}</div>` : ''}
      ${d.warnBucket || d.warnPerson || d.warnAmount ? '<div class="small" style="color:var(--warn)">Highlighted fields need a check.</div>' : '<div class="small muted">Tap any row to fix it. Sterling learns from your fixes.</div>'}
      <div style="flex:1"></div>
      ${d.inMany ? '<button class="btn" data-act="manyback">Done</button>' : `<button class="btn" data-act="save">${editingId ? 'Save changes' : 'Save entry'}</button>`}
      ${d.pieces && !editingId ? `<button class="btn ghost" data-act="groupsplit">Make it ${d.pieces.length} entries</button>` : ''}
      ${editingId ? '<button class="btn danger" data-act="delete" id="delBtn">Delete entry</button>' : d.manual || d.inMany ? '' : d.fromScan ? '<button class="btn ghost" data-act="again">Scan again</button>' : '<button class="btn ghost" data-act="again">Record again</button>'}
    </div>`;
    updateDerived();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitAmt($('#f_amt'))); // measure again once the font is in
  }
  function readFields() {
    const v = id => { const el = document.getElementById(id); return el ? el.value : null; };
    const amt = v('f_amt'); if (amt !== null) { const n = numIn(amt); draft.amount = isFinite(n) ? n : null; }
    const r = v('f_rate'); if (r !== null) { const n = numIn(r); if (isFinite(n) && n > 0) draft.rate = n; }
    const p = v('f_person'); if (p !== null) draft.person = p.trim() || null;
    const dt = v('f_date'); if (dt) draft.date = dt;
    const n = v('f_note'); if (n !== null) draft.note = n.trim().slice(0, 400); // 1.22: the lengths the sheet keeps (cleanEntry)
    const ti = v('f_title'); if (ti !== null && ti.trim().slice(0, 80) !== (draft.title || '')) { draft.title = ti.trim().slice(0, 80); draft.titleEdited = true; }
    const s = v('f_sub'); if (s !== null) draft.sub = s;
    if (draft.split) { const sp = v('f_sp'); const sa = v('f_sa'); if (sp !== null) draft.split.person = sp.trim(); if (sa !== null) { const k = numIn(sa); draft.split.share = isFinite(k) ? k : null; } }
  }
  // 1.17.5: size the big amount to its real text width (digits are wider than "ch" on iPhone), with room for the cursor
  function fitAmt(ai) {
    if (!ai) return; const cs = getComputedStyle(ai);
    const cx = fitAmt.cx || (fitAmt.cx = document.createElement('canvas').getContext('2d'));
    cx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const t = ai.value || ai.placeholder || '0';
    const room = Math.max(120, (ai.closest('.big-amt') || document.body).clientWidth - 56); // leave space for the currency button
    let size = 48, w = 0;
    for (; size >= 28; size -= 2) { cx.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`; w = cx.measureText(t).width - size / 32 * t.length + 28; if (w <= room) break; }
    ai.style.fontSize = size + 'px'; ai.style.width = Math.ceil(Math.min(w, room)) + 'px';
  }
  function updateDerived() {
    if (!draft) return;
    readFields();
    fitAmt($('#f_amt'));
    const eq = $('#inrEq'); if (eq) eq.textContent = draft.rate > 0 ? money((draft.amount || 0) * draft.rate) : '—';
    const si = $('#splitInfo');
    if (si && draft.split) {
      const tot = draft.amount || 0, sh = draft.split.share || 0;
      si.textContent = sh > 0 && sh < tot ? `You pay ${fmtCur(draft.currency, round2(tot - sh))}, ${draft.split.person || 'they'} owe${draft.split.person ? 's' : ''} the rest` : 'Share must be less than the total';
    }
  }
  function changeType(t) {
    readFields();
    const prev = draft.type; draft.type = t;
    if (draft.flowAsk && prev !== t) { // 1.19
      if (t === 'expense') { setFlow(draft, 'no'); draft.flowAsk.touched = true; flowRemember(draft); if (prev !== t) openReview(); return; }
      if (t === 'transfer') { draft.flowAsk.touched = true; draft.flowAsk.pick = 'yes'; flowRemember(draft); } else draft.flowAsk = null;
    }
    if (LOAN_TYPES.includes(t)) { draft.bucket = 'loans'; draft.sub = null; draft.warnPerson = !draft.person; }
    else if (t === 'income') { draft.bucket = 'income'; if (!settings.incomeSources.includes(draft.sub)) draft.sub = settings.incomeSources[0] || 'Other'; }
    else if (t === 'investment') { draft.bucket = 'investments'; if (!INVEST_SUBS.includes(draft.sub)) draft.sub = INVEST_SUBS[0]; }
    else if (t === 'transfer') { draft.bucket = 'transfers'; if (!window.XT.TRANSFER_SUBS.includes(draft.sub)) draft.sub = (draft.flowAsk && FLOW_SUB[draft.flowAsk.kind]) || 'Between accounts'; if (draft.flowAsk) draft.flowAsk.pick = 'yes'; }
    else if (!bucketById(draft.bucket)) {
      // back to expense/refund: re-classify from words
      const said = (draft.part && draft.part.text) || draft.raw || ''; // a row of a list: only its own words
      const re = parseText(said, { today: new Date(), people: people(), incomeSources: [], learn });
      const c = re.type === 'expense' || re.type === 'refund' ? [re.bucket, re.sub] : window.XT.classifyExpense(said.toLowerCase());
      draft.bucket = c[0]; draft.sub = c[1]; draft.warnBucket = draft.bucket === 'misc';
    }
    if (t !== 'expense') { draft.split = null; draft.splitN = null; }
    if (prev !== t) openReview();
  }
  // 1.18: what still needs filling in before a draft can be saved, as [field, message], or null
  function draftProblem(d) {
    if (!d.amount || d.amount <= 0) return ['#f_amt', 'Add an amount'];
    if (whereWait(d)) return ['#where' + (d.scanN || 0), 'Pick where this bill is from first'];
    if (LOAN_TYPES.includes(d.type) && !d.person) return ['#f_person', 'Add who it was with'];
    if ((d.type === 'expense' || d.type === 'refund') && !bucketById(d.bucket)) return ['#layer [data-act=picker]', 'Pick a bucket'];
    if (d.currency && d.currency !== HOME() && !(d.rate > 0)) return ['#f_rate', `Add the ${d.currency} rate`];
    if (d.splitN && d.type === 'expense') { const st = splitState(d); if (!st || !st.ok) return ['#splitBox', (st && st.need) || 'Finish the split']; }
    if (d.split) {
      if (!d.split.person) return ['#f_sp', 'Add who you split with'];
      if (!d.split.share || d.split.share <= 0 || d.split.share >= d.amount) return ['#f_sa', 'Their share must be less than the total'];
    }
    return null;
  }
  // 1.18: the entries a checked draft becomes (no screen work), and what Sterling learns from it
  function draftEntries(d, editId) {
    const foreign = d.currency && d.currency !== HOME();
    const rate = foreign ? d.rate : 1;
    if (foreign) { settings.rates = Object.assign({}, settings.rates); if (!settings.rates[d.currency]) settings.rates[d.currency] = d.rate; }
    const inr = round2(d.amount * rate);
    const old = editId ? entries.find(e => e.id === editId) : null;
    const e = {
      id: editId || uid(), date: d.date || todayYmd(), type: d.type, amount: inr, currency: d.currency, origAmount: foreign ? d.amount : null, rate: foreign ? rate : null,
      trip: (d.type === 'expense' || d.type === 'refund') ? (d.tripTag ? (old && old.trip) || d.tripId || tripFor(d.date || todayYmd()) : (d.tripTag === undefined && old ? old.trip || null : null)) : null,
      bucket: d.bucket, sub: d.sub || null, person: LOAN_TYPES.includes(d.type) ? d.person : null, title: d.title || window.XT.describe('', d).title, note: d.note || '', createdAt: old ? old.createdAt : Date.now(), group: old ? old.group || null : null, splitTotal: null
    };
    if (old && old.splitTotal && !old.splitN && old.type === 'expense' && e.type === 'expense' && Math.abs(old.amount - inr) < 0.01) e.splitTotal = old.splitTotal;
    // 1.19: the yellow note's answer: remembered for next time, and the bill marked so it isn't counted as "logged since"
    if (d.flowAsk && (e.type === 'transfer' || e.type === 'expense')) { if (!editId && (d.flowAsk.touched || !d.flowAsk.nudged)) settings.flowAns = Object.assign({}, settings.flowAns, { [flowKey(d.flowAsk)]: d.flowAsk.pick }); for (const k of Object.keys(flowPickMem)) if (k.startsWith(flowKey(d.flowAsk) + '|')) delete flowPickMem[k]; e.flowKind = d.flowAsk.kind; }
    else if (d.flowSet && ((d.flowSet === 'savings' && e.type === 'investment') || (d.flowSet === 'account' && e.type === 'transfer'))) e.flowKind = d.flowSet;
    else if (old && old.flowKind && (e.type === 'transfer' || e.type === 'expense' || (e.type === 'investment' && old.flowKind === 'savings'))) e.flowKind = old.flowKind;
    else if ((d.flowSet || d.flow) && e.type === 'expense' && !e.flowKind) e.flowKind = 'kept';
    if (old && old.billId) e.billId = old.billId; // 1.21: still this month's payment of that bill
    if (!editId && d.billAsk) billFromDraft(d, e);
    let out = [e];
    // editing a group split: its old who-owes-whom entries are replaced by the new ones (repayments stay)
    const oldLinked = old && old.splitN && old.group ? entries.filter(x => x.group === old.group && x.id !== old.id && (x.type === 'lent' || x.type === 'borrowed')) : [];
    if (d.splitN && d.type === 'expense') { const sp = window.XT.splitEntries(d, e, rate, HOME(), uid, Date.now()); if (sp) { out = sp; e.splitOrig = d.amount; } }
    if (d.split && !d.splitN && d.type === 'expense') {
      const shareInr = round2(d.split.share * rate);
      const group = uid();
      e.amount = round2(inr - shareInr); e.splitTotal = inr; e.group = group;
      if (foreign) { e.origAmount = round2(d.amount - d.split.share); e.splitOrig = d.amount; } // 1.22: what you paid is your share, as for group splits (the bill stays in splitOrig)
      out.push({ id: uid(), date: e.date, type: 'lent', amount: shareInr, currency: d.currency, origAmount: foreign ? d.split.share : null, rate: foreign ? rate : null, bucket: 'loans', sub: null, person: d.split.person, title: `Split: ${e.title}`, note: '', createdAt: Date.now() + 1, group, splitTotal: null, trip: e.trip || null });
    }
    // learn from corrections; each piece of a list learns only from its own words
    const said = d.part && d.part.fromAI ? null : d.part && d.part.text ? d.part.text : d.raw; const pc = d.parsedCat || parsedCat; // 1.19: Gemini's words aren't yours to learn from
    if ((e.type === 'expense' || e.type === 'refund') && said && d.suggested && (d.suggested.bucket !== e.bucket || (d.suggested.sub || null) !== (e.sub || null))) {
      settings.corrections = (settings.corrections || []).filter(x => x.t !== said.slice(0, 80)).concat([{ t: said.slice(0, 80), b: e.bucket, s: e.sub || null }]).slice(-40);
    }
    if ((e.type === 'expense' || e.type === 'refund') && pc && said && (pc.bucket !== e.bucket || pc.sub !== e.sub)) learnFrom(said, e.bucket, e.sub, learn); settings.ctxAt = 0;
    return { out, e, oldLinked };
  }
  function saveDraft() {
    readFields();
    const d = draft; const isNew = !editingId;
    if (d.inMany) { manyBack(); return; } // a row of a list is saved with the list
    const bad = draftProblem(d); if (bad) { fieldError(bad[0], bad[1]); return; }
    clearTimeout(aiTimer); aiSeq++; // 1.22: saved: a Gemini check still waiting to go isn't sent
    madeBills = [];
    const { out, e, oldLinked } = draftEntries(d, editingId); const newBills = madeBills.slice();
    if (isNew && d.scanHash) rememberScan(d.scanHash, e.id);
    const before = out.map(x => { const o = entries.find(y => y.id === x.id); return o ? JSON.parse(JSON.stringify(o)) : null; });
    const gone = oldLinked.map(x => JSON.parse(JSON.stringify(x)));
    for (const x of gone) removeEntry(x.id);
    for (const x of out) upsert(x);
    const wasQuick = d.fromQuick && !editingId; const wasQuickPre = wasQuick;
    if (!wasQuick) setUndo(() => { out.forEach((x, i) => { if (before[i]) upsert(before[i]); else removeEntry(x.id); }); gone.forEach(upsert); dropBills(newBills); });
    const sid = wasQuick ? siriCur : null; if (sid) siriDone(sid); const nx = sid ? siriShown()[0] : null;
    const owesLine = out.length < 2 ? '' : out[1].type === 'borrowed' ? ` · you owe ${out[1].person} ${money2(out[1].amount)}` : out.length === 2 ? ` · ${out[1].person} owes you ${money2(out[1].amount)}` : ` · ${out.length - 1} people owe you ${money2(out[1].amount)} each`;
    const away = isNew && d.away && (e.type === 'expense' || e.type === 'refund') ? Object.assign({ date: e.date }, d.away) : null;
    if (wasQuick) {
      persist(); render(); sync(false);
      const mode = d.fromScan ? 'scan' : 'speak'; draft = null; editingId = null; parsedCat = null;
      savedThen('✓ Saved · ' + money2(out[0].amount) + (newBills.length ? ' · bill added' : ''), () => openCapture(nx ? nx.text : '', { mode, siri: nx && nx.id }), () => { if (away) afterAway(away, [e.id], d.awayGo); });
      return;
    }
    persist(); closeLayer(); render(); if (!wasQuickPre) backToList(); sync(false);
    if (!wasQuickPre && (layer ? ['tripview', 'bview', 'person'].includes(layer.kind) : ui.view === 'activity')) undoSpot = { date: e.date };
    toast(editingId ? 'Updated' : (out.length > 1 ? 'Saved' + owesLine : 'Saved') + (newBills.length ? ' · added to your bills' : ''), true);
    draft = null; editingId = null; parsedCat = null;
    if (away) afterAway(away, [e.id], d.awayGo);
  }
  function upsert(e) {
    const i = entries.findIndex(x => x.id === e.id);
    if (i >= 0) entries[i] = e; else entries.push(e);
    enqueue({ op: 'upsert', id: e.id, entry: e });
  }
  let undoFn = null; let undoTimer = null;
  // 1.17: after a delete, Undo sits right where the entry was, for 3 seconds
  let undoSpot = null, strip = null, stripTimer = null;
  const STRIP_MS = 3000;
  function placeStrip() {
    document.querySelectorAll('.undoC').forEach(x => x.remove());
    if (!strip) return false;
    const left = strip.until - Date.now(); if (left <= 0) { strip = null; return false; }
    const root = (layer && $('#layer .overlay')) || $('#app');
    const row = document.createElement('div'); row.className = 'undoC'; row.setAttribute('role', 'status');
    row.innerHTML = `<span class="msg"></span><button data-act="undo">Undo</button><span class="cd" style="animation-delay:-${STRIP_MS - left}ms"></span>`;
    row.querySelector('.msg').textContent = strip.msg;
    if (strip.near) {
      const el = root.querySelector(strip.near); if (!el) return false;
      if (el.classList.contains('list')) el.prepend(row); else el.insertAdjacentElement('afterend', row);
      return true;
    }
    let list = null;
    root.querySelectorAll('.cap').forEach(h => { if (!list && h.textContent.trim().startsWith(dayLabel(strip.date)) && h.nextElementSibling && h.nextElementSibling.classList.contains('list')) list = h.nextElementSibling; });
    if (!list) list = root.querySelector('.list');
    if (!list) return false;
    list.prepend(row); return true;
  }
  function showStrip(msg) {
    strip = { msg, date: undoSpot.date, near: undoSpot.near || null, until: Date.now() + STRIP_MS }; undoSpot = null;
    clearTimeout(stripTimer); stripTimer = setTimeout(() => { strip = null; document.querySelectorAll('.undoC').forEach(x => x.remove()); }, STRIP_MS);
    let ok = placeStrip();
    if (ok) { // 1.22: a spot scrolled out of sight doesn't count; the message goes to the bottom strip instead (L216)
      const r = $('.undoC') && $('.undoC').getBoundingClientRect();
      if (!r || r.bottom <= 0 || r.top >= innerHeight - (layer ? 16 : 84)) { document.querySelectorAll('.undoC').forEach(x => x.remove()); ok = false; }
    }
    if (!ok) strip = null; return ok;
  }
  // screens that list entries and should redraw after a change
  // 1.22: each screen remembers how far down it was, so a redraw (or coming back from an entry) keeps your place
  document.addEventListener('scroll', ev => { const t = ev.target; if (layer && t && t.classList && t.classList.contains('overlay') && t.parentElement && t.parentElement.id === 'layer') layer.scroll = t.scrollTop; }, true);
  function refreshLayer() {
    if (!layer) return;
    const top = layer.scroll || 0;
    if (layer.kind === 'tripview') openTripView(layer.id);
    else if (layer.kind === 'bview') openBucketView(layer.id);
    else if (layer.kind === 'person') openPerson(layer.k);
    else if (layer.kind === 'settings') openSettings(layer.sec);
    else if (layer.kind === 'script') openScriptHelp();
    else if (layer.kind === 'bin') openBin();
    const ov = top && layer && $('#layer .overlay'); if (ov) { ov.scrollTop = top; layer.scroll = ov.scrollTop; }
    if (strip) placeStrip();
  }
  let reviewFrom = null, savedTimer = null;
  // 1.22: after saving from Speak or Scan, the Save button says "✓ Saved · ₹450" for a moment, then Speak/Scan opens fresh for the next one.
  // No strip and no Undo (the owner's call: you've just checked the card; a mistake can be deleted, and Recently deleted keeps it 7 days).
  const SAVED_MS = 800;
  function savedThen(msg, reopen, after) {
    const lay = layer, b = $('#layer [data-act=quicksave]') || $('#layer [data-act=save]');
    if (b) { b.textContent = msg; b.classList.add('saved'); b.setAttribute('aria-live', 'polite'); }
    document.querySelectorAll('#layer [data-act=quicksave], #layer [data-act=save]').forEach(x => { x.disabled = true; });
    // the box empties at once, so the next note starts fresh even in that moment; if you've started it (typed, or picked
    // another photo), Speak isn't reset under you
    const sb = $('#say'); if (sb) { sb.value = ''; sb.focus(); } // focus stays in the box, inside your tap, so the keyboard stays up
    const said = sb ? '' : undefined, qd = quickDraft, qm = quickMany;
    // plain Speak clears where it is (no new screen, so the keyboard isn't lost); Scan, or the next Siri note, opens fresh
    const inPlace = !!sb && lay && lay.kind === 'capture' && lay.mode === 'speak' && !siriCur;
    clearTimeout(savedTimer);
    // a question that follows the save ("Are you in Singapore?") comes up at once, and stays up while Speak clears behind it
    if (after) after();
    savedTimer = setTimeout(() => {
      if (!(layer && layer === lay && ($('#say') || {}).value === said && quickDraft === qd && quickMany === qm)) return;
      if (inPlace) { showQuickPreview(); return; } // the box is empty: the card goes and Speak is ready
      const ps = $('#pickerSheet'), po = pickOpen; if (ps) ps.remove();
      closeLayer(); reopen();
      if (ps) { document.body.appendChild(ps); pickOpen = po; }
    }, b ? SAVED_MS : 0);
  }
  function backToList() { const r = reviewFrom; reviewFrom = null; if (!r) return false; layer = r; refreshLayer(); return true; }
  function setUndo(fn) { undoFn = fn; clearTimeout(undoTimer); undoTimer = setTimeout(() => { undoFn = null; }, 30000); }
  function runUndo() {
    const f = undoFn; undoFn = null; if (!f) return;
    f(); persist(); render(); refreshLayer(); sync(false);
    if (layer && layer.kind === 'capture') { const c = $('#savedCard'); if (c) c.remove(); const st = $('#capState'); if (st) st.textContent = 'Log something'; }
    toast('Undone');
  }
  function removeEntry(id) {
    entries = entries.filter(e => e.id !== id);
    enqueue({ op: 'delete', id });
  }
  /* ---------- 1.22: Recently deleted ---------- */
  // What you delete waits here 7 days, then it's gone for good. Nothing here counts anywhere. It travels with your sheet's
  // shared settings (ctx), so your other phone has the same list; an entry your other phone deleted lands here too.
  // An item is the entries deleted together (a split and its loans): the first is the one you deleted.
  const BIN_MS = 7 * 864e5;
  function binList() {
    const now = Date.now(), live = new Set(entries.map(e => e.id)), gone = settings.binGone || {};
    return (settings.bin || []).filter(b => b && Array.isArray(b.e) && b.e.length && b.e[0] && now - (b.at || 0) < BIN_MS && !live.has(b.e[0].id) && !gone[b.e[0].id]);
  }
  // drops what has expired, was restored (it's back in your entries) or was deleted for good; true if anything changed
  function binTidy() {
    const keep = binList(), now = Date.now(), g = settings.binGone || {}, g2 = {};
    for (const k in g) if (now - g[k] < BIN_MS) g2[k] = g[k];
    const ch = keep.length !== (settings.bin || []).length || Object.keys(g2).length !== Object.keys(g).length;
    if (ch) { settings.bin = keep; settings.binGone = g2; }
    return ch;
  }
  function binPut(list, at) {
    list = list.filter(Boolean); if (!list.length) return;
    const ids = new Set(list.map(e => e.id)), g = settings.binGone;
    if (g) for (const id of ids) delete g[id];
    settings.bin = (settings.bin || []).filter(b => !(b.e || []).some(e => ids.has(e.id))).concat([{ at: at || Date.now(), e: list.map(e => cleanEntry(e)) }]).slice(-300);
    settings.ctxAt = 0;
  }
  function binFind(id) { return binList().find(b => b.e[0].id === id) || null; }
  // what your sheet keeps: the newest 60, without what you said word for word (the sheet's settings have a size limit)
  function binShare() { return binList().slice(-60).map(b => ({ at: b.at, e: b.e.map(e => Object.assign(cleanEntry(e), { raw: '' })) })); }
  function binMerge(rb, rg) {
    let ch = false;
    if (rg && typeof rg === 'object' && !Array.isArray(rg)) {
      const g = settings.binGone = Object.assign({}, settings.binGone);
      for (const k of Object.keys(rg).slice(0, 500)) { const t = Number(rg[k]); if (k && t > 0 && !g[k]) { g[k] = t; ch = true; } }
    }
    if (Array.isArray(rb)) {
      const ok = e => e && e.id && TYPES[e.type] && typeof e.amount === 'number' && isFinite(e.amount) && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '');
      for (const r of rb.slice(-100)) {
        if (!r || !Array.isArray(r.e)) continue;
        const list = r.e.filter(ok).map(e => cleanEntry(e)); if (!list.length) continue;
        const at = Number(r.at) > 0 ? Number(r.at) : Date.now();
        const bin = settings.bin = settings.bin || [];
        const i = bin.findIndex(b => (b.e || []).some(x => list.some(y => y.id === x.id)));
        if (i < 0) { bin.push({ at, e: list }); ch = true; }
        else if (at < bin[i].at) { bin[i] = { at, e: list.length >= bin[i].e.length ? list : bin[i].e }; ch = true; }
      }
    }
    return binTidy() || ch;
  }
  const binTitle = e => rowBits(e).title;
  function binLeft(b) {
    const d = Math.ceil((b.at + BIN_MS - Date.now()) / 864e5);
    return d <= 1 ? 'Gone for good tomorrow' : `Gone in ${d} days`;
  }
  function openBin() {
    layer = { kind: 'bin', scroll: layer && layer.kind === 'bin' ? layer.scroll : 0 };
    const list = binList().slice().sort((a, b) => b.at - a.at);
    const rows = list.map(b => {
      const e = b.e[0], r = rowBits(e);
      return `<button class="item binrow" data-act="binitem" data-id="${esc(e.id)}"><div class="badge" style="background:${alpha(r.b.color, .14)}">${bicon(e.bucket, r.b.color, 18)}</div><div class="grow"><div class="t">${esc(r.title)}</div><div class="s">${esc(dayLabel(e.date))}${b.e.length > 1 ? ' · with its split' : ''} · ${binLeft(b)}</div></div><div class="num" style="color:${r.col};font-size:15px;white-space:nowrap">${r.sign}${money(e.amount)}</div></button>`;
    }).join('');
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Recently deleted</h1><span style="width:44px"></span></div>
      <div class="small muted" style="line-height:1.5">Deleted entries stay here for 7 days, then they’re gone for good. They don’t count in your totals while they’re here.</div>
      ${list.length ? `<div class="list" id="binList">${rows}</div><button class="btn ghost" data-act="binall" style="color:var(--bad);border-color:#4A2A26">Delete all now</button>` : '<div class="card small muted" id="binEmpty" style="text-align:center;line-height:1.5;padding:22px 16px">Nothing here. When you delete an entry, it waits here for 7 days in case you want it back.</div>'}
    </div>`;
  }
  function binSheet(id) {
    const b = binFind(id); if (!b) { closePicker(); openBin(); return; }
    const e = b.e[0], r = rowBits(e);
    showSheet(`<div class="grab"></div>
      <h1 style="font-size:18px;text-align:center">${esc(r.title)} · ${money(e.amount)}</h1>
      <div class="small muted" style="text-align:center;line-height:1.5">${esc(r.sub)}<br>${esc(dayLabel(e.date))}${b.e.length > 1 ? ' · comes back with its split' : ''} · ${binLeft(b).toLowerCase()}</div>
      <button class="btn" data-act="binrestore" data-id="${esc(id)}">Restore</button>
      <button class="btn ghost" data-act="binrestore" data-id="${esc(id)}" data-edit="1">Restore and edit</button>
      <button class="btn ghost" data-act="binpurge" data-id="${esc(id)}" style="color:var(--bad);border-color:#4A2A26">Delete now</button>`);
  }
  function binRestore(id, edit) {
    const b = binFind(id); if (!b) { closePicker(); return; }
    for (const x of b.e) {
      const e = JSON.parse(JSON.stringify(x));
      if (e.trip && !tripById(e.trip)) e.trip = null; // its trip was deleted since
      upsert(e);
      // a bill's entry brought back: that month isn't skipped any more
      if (e.billId && settings.billSkips && (settings.billSkips[e.billId] || []).includes(e.date.slice(0, 7))) { settings.billSkips = Object.assign({}, settings.billSkips); settings.billSkips[e.billId] = settings.billSkips[e.billId].filter(m => m !== e.date.slice(0, 7)); touchSetup(); }
    }
    rehome(); settings.bin = (settings.bin || []).filter(x => x !== b); settings.ctxAt = 0;
    persist(); closePicker(); render(); sync(false);
    const t = binTitle(b.e[0]);
    if (edit) { closeLayer(); reviewFrom = { kind: 'bin' }; editEntry(id); snack(`Restored ${t}`, 'ok'); return; }
    openBin(); snack(`Restored ${t}. It’s back in Activity.`, 'ok');
  }
  function binPurgeAsk(id) {
    const b = binFind(id); if (!b) { closePicker(); return; }
    showSheet(`<div class="grab"></div><h1 style="font-size:18px;text-align:center">Delete ${esc(binTitle(b.e[0]))} for good?</h1>
      <div class="small muted" style="text-align:center;line-height:1.5">You can’t get it back after this${settings.sheetUrl ? ', on this phone or your other one' : ''}.</div>
      <button class="btn" data-act="binpurgeok" data-id="${esc(id)}" style="background:var(--bad);border-color:var(--bad);color:#1A0B09">Delete for good</button>
      <button class="btn ghost" data-act="binitem" data-id="${esc(id)}">Keep it</button>`);
  }
  function binPurge(ids) {
    const now = Date.now(), g = settings.binGone = Object.assign({}, settings.binGone), set = new Set(ids);
    const gone = binList().filter(b => set.has(b.e[0].id));
    for (const b of gone) for (const x of b.e) g[x.id] = now;
    settings.bin = (settings.bin || []).filter(b => !gone.includes(b)); settings.ctxAt = 0;
    persist(); closePicker(); openBin(); render(); sync(false);
    return gone;
  }

  // 1.17.3: deletes in quick succession share one strip, and Undo brings all of them back
  let delRun = null;
  function deleteWithUndo(id) {
    const old = entries.find(e => e.id === id); if (!old) return;
    const copy = JSON.parse(JSON.stringify(old));
    const linked = old.splitN && old.group ? entries.filter(x => x.group === old.group && x.id !== id && (x.type === 'lent' || x.type === 'borrowed')).map(x => JSON.parse(JSON.stringify(x))) : [];
    undoSpot = { date: old.date, title: old.title || bucketInfo(old.bucket).label };
    const marks = billDelMarks([id]);
    removeEntry(id); for (const x of linked) removeEntry(x.id);
    binPut([copy].concat(linked)); // 1.22: kept 7 days in Recently deleted
    const skips = billMarkSkips(marks, true);
    const restore = () => { upsert(copy); linked.forEach(upsert); billMarkSkips(skips, false); };
    const joined = delRun && undoFn === delRun.fn && strip && Date.now() < delRun.until;
    const fns = joined ? delRun.fns.concat(restore) : [restore], n = joined ? delRun.n + 1 : 1;
    const fn = () => fns.forEach(f => f());
    setUndo(fn); delRun = { fn, fns, n, until: Date.now() + STRIP_MS };
    persist(); render(); refreshLayer(); sync(false);
    if (n > 1) { toast(`${n} deleted · in Recently deleted for 7 days`, true); return; }
    toast(linked.length ? `${undoSpot.title} deleted, with its split · in Recently deleted for 7 days` : old.group && !old.splitN ? 'Deleted · the linked split loan is still there' : `${undoSpot.title} deleted · in Recently deleted for 7 days`, true);
  }
  // 1.17.3: press and hold an entry (or tap Select) to pick several, then move or delete them together
  let selIds = null;
  function selRefresh() { render(); refreshLayer(); selBar(); }
  function startSelect(id) { selIds = new Set(id ? [id] : []); closeSwipes(); document.body.classList.add('selecting'); selRefresh(); }
  function endSelect() { if (!selIds) return; selIds = null; document.body.classList.remove('selecting'); const b = $('#selbar'); if (b) b.remove(); render(); refreshLayer(); }
  function selBar() {
    if (!selIds) return;
    let b = $('#selbar'); if (!b) { b = document.createElement('div'); b.id = 'selbar'; document.body.appendChild(b); }
    const n = selIds.size;
    b.innerHTML = `<div class="selhead"><button data-act="selx">Cancel</button><b>${n} selected</b><button data-act="selall">All</button></div>
      <div class="selacts"><button data-act="selmove"${n ? '' : ' disabled'}>Move to bucket</button><button class="del" data-act="seldel"${n ? '' : ' disabled'}>Delete${n ? ' ' + n : ''}</button></div>`;
  }
  function selVisible() { const root = (layer && $('#layer .overlay')) || $('#app'); return [...root.querySelectorAll('.swipe[data-sw]')].map(w => w.dataset.sw); }
  function deleteMany(ids) {
    const gone = [];
    for (const id of ids) {
      const old = entries.find(e => e.id === id); if (!old) continue;
      const linked = old.splitN && old.group ? entries.filter(x => x.group === old.group && x.id !== id && (x.type === 'lent' || x.type === 'borrowed')) : [];
      for (const x of [old].concat(linked)) if (!gone.some(g => g.id === x.id)) gone.push(JSON.parse(JSON.stringify(x)));
    }
    if (!gone.length) { endSelect(); return; }
    const marks = billDelMarks(gone.map(g => g.id));
    for (const g of gone) removeEntry(g.id);
    { const put = new Set(); for (const g of gone) { if (put.has(g.id)) continue; const grp = g.splitN && g.group ? gone.filter(x => x.id === g.id || (x.group === g.group && !put.has(x.id) && (x.type === 'lent' || x.type === 'borrowed'))) : [g]; grp.forEach(x => put.add(x.id)); binPut(grp); } }
    const skips = billMarkSkips(marks, true);
    setUndo(() => { gone.forEach(upsert); billMarkSkips(skips, false); }); delRun = null;
    const n = ids.filter(id => gone.some(g => g.id === id)).length;
    undoSpot = { date: sortDesc(gone.slice())[0].date };
    selIds = null; document.body.classList.remove('selecting'); { const b = $('#selbar'); if (b) b.remove(); }
    persist(); render(); refreshLayer(); sync(false);
    toast(`${n} entr${n === 1 ? 'y' : 'ies'} deleted · in Recently deleted for 7 days`, true);
  }
  function moveMany(ids, to) {
    const nb = bucketById(to); if (!nb) return;
    const subName = x => typeof x === 'string' ? x : (x && x.name) || '';
    const before = []; let skipped = 0;
    for (const id of ids) {
      const e = entries.find(x => x.id === id); if (!e) continue;
      if (e.type !== 'expense' && e.type !== 'refund') { skipped++; continue; }
      if (e.bucket === to) continue;
      before.push(JSON.parse(JSON.stringify(e)));
      const keep = e.sub && (nb.subs || []).map(subName).find(n => n.toLowerCase() === String(e.sub).toLowerCase());
      upsert(Object.assign({}, e, { bucket: to, sub: keep || null }));
    }
    closePicker();
    selIds = null; document.body.classList.remove('selecting'); { const b = $('#selbar'); if (b) b.remove(); }
    if (!before.length) { render(); refreshLayer(); snack(skipped ? 'Loans and income don’t go in buckets, so nothing moved' : `Already in ${nb.label}`, 'warn'); return; }
    setUndo(() => before.forEach(upsert)); delRun = null;
    undoSpot = { date: sortDesc(before.slice())[0].date };
    persist(); render(); refreshLayer(); sync(false);
    toast(`${before.length} moved to ${nb.label}${skipped ? ` · ${skipped} loan${skipped === 1 ? '' : 's'} left as ${skipped === 1 ? 'it was' : 'they were'}` : ''}`, true);
  }
  function editEntry(id) {
    const e = entries.find(x => x.id === id); if (!e) return;
    draft = { type: e.type, amount: e.currency && e.currency !== HOME() && e.origAmount ? e.origAmount : e.amount, currency: e.currency || HOME(), rate: e.rate || rateFor(e.currency) || null, date: e.date, bucket: e.bucket, sub: e.sub, person: e.person, title: e.title || e.note || cleanTitle(e.raw), note: e.title ? e.note : '', raw: '', titleEdited: true, split: null, tripTag: e.trip ? true : (activeTrip() ? false : undefined), tripId: e.trip || null };
    parsedCat = { bucket: e.bucket, sub: e.sub, type: e.type };
    if (e.splitTotal && !e.splitN && e.currency && e.currency !== HOME() && e.rate > 0) draft.amount = round2(e.amount / e.rate); // 1.19: your share, as for home money (origAmount is the whole bill)
    if (e.splitN && e.group) {
      draft.amount = typeof e.splitOrig === 'number' ? e.splitOrig : (e.rate ? round2(e.splitTotal / e.rate) : e.splitTotal);
      const linked = entries.filter(x => x.group === e.group && x.id !== e.id);
      draft.splitN = { n: e.splitN, payer: e.paidBy || 'me', names: e.paidBy ? [] : linked.filter(x => x.type === 'lent').map(x => x.person) };
      draft.tripTag = !!e.trip; draft.tripId = e.trip || null;
    }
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
  const GEM_KEY_URL = 'https://aistudio.google.com/apikey';
  const stepHtml = (n, title, body) => `<div class="step"><span class="n">${n}</span><div style="flex:1;min-width:0"><div class="t">${title}</div><div class="d">${body}</div></div></div>`;
  // for people who reinstalled and don't have their link any more
  const FIND_LINK = `<details class="card" style="padding:12px 14px"><summary style="cursor:pointer;font-size:14px">Can’t find your sheet link?</summary>
    <div class="small muted" style="line-height:1.6;margin-top:10px">Your entries are safe in your Google Sheet. The link lives inside it. Easiest on a laptop:<br>
    1. Open <a href="https://docs.google.com/spreadsheets/" target="_blank" rel="noopener" style="color:var(--text)">Google Sheets</a> and open your Sterling sheet<br>
    2. <b style="color:var(--text)">Extensions → Apps Script</b><br>
    3. <b style="color:var(--text)">Deploy → Manage deployments</b><br>
    4. Under <b style="color:var(--text)">Web app</b>, copy the <b style="color:var(--text)">URL</b> (it ends in /exec) and paste it here<br>
    Use the existing link. Don’t make a new deployment unless the old one is gone.<br>
    If you saved a backup file to iCloud Drive, restoring that also reconnects your sheet.</div></details>`;
  function sheetSteps(inputId, act) {
    return `<div class="card col" style="gap:18px">
      ${stepHtml(1, 'Make your copy', `<a class="btn" href="${TEMPLATE_COPY_URL}" target="_blank" rel="noopener" style="display:flex;align-items:center;justify-content:center;text-decoration:none;min-height:42px;font-size:14px;margin:8px 0">Make my copy</a>Google asks to <b>Make a copy</b>. Tap it. Your own empty Sterling sheet opens, and nobody else can see it. <button class="link" data-act="copytpl" style="min-height:32px;padding:0;text-decoration:underline">Copy the link to open on a laptop</button>`)}
      ${stepHtml(2, 'Open the Sterling menu', 'At the top of the new sheet, open <b>Sterling → Connect to the app</b>. It can take a few seconds to appear.')}
      ${stepHtml(3, 'Allow access', 'Pick your account → <b>Advanced</b> → <b>Go to … (unsafe)</b> → <b>Allow</b>. The warning is normal: the script is your own copy.')}
      ${stepHtml(4, 'Copy your link', 'A box shows the last steps: <b>Extensions → Apps Script → Deploy → New deployment → Web app → Anyone → Deploy</b>. Copy the <b>Web app URL</b>.')}
      ${stepHtml(5, 'Paste it here', `<input class="setin" id="${inputId}" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off" style="margin-top:8px"><button class="btn" data-act="${act}" style="min-height:44px;font-size:14px;margin-top:8px">Connect</button>`)}
    </div>`;
  }
  function settingsRow(id, icon, name, hint, warn) {
    return `<button class="item" data-act="setsec" data-s="${id}" style="padding:14px 16px"><span style="width:28px;text-align:center;font-size:17px;color:#C9CDD2">${icon}</span><span class="grow"><span class="t" style="display:block;font-size:15px">${name}</span><span class="s" style="display:block;${warn ? 'color:var(--warn)' : ''}">${hint}</span></span><span class="muted">${ICON.chev}</span></button>`;
  }
  function openSettings(sec) {
    if (sec === undefined) sec = layer && layer.kind === 'settings' ? (layer.sec || '') : '';
    layer = { kind: 'settings', sec };
    const head = t => `<div class="between"><button class="iconbtn" data-act="${sec ? 'setsec' : 'close'}" data-s="" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">${t}</h1><span style="width:44px"></span></div>`;
    const bud = settings.budgets || {};
    const nLim = BUCKETS.filter(b => Number(bud[b.id]) > 0).length;
    const syncLine = settings.sheetUrl ? (queue.length ? `⚠ ${queue.length} change${queue.length > 1 ? 's haven’t' : ' hasn’t'} reached your sheet yet` : 'All synced') + (settings.lastSync ? ` · last sync ${new Date(settings.lastSync).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : '') : 'Not connected';
    const backupLine = settings.lastBackup ? 'Last saved ' + new Date(settings.lastBackup).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No backup file saved yet';
    let body = '';
    if (!sec) {
      const c = countryById(settings.homeCountry);
      const t = activeTrip();
      body = `${head('Settings')}
      <button class="card row" data-act="setsec" data-s="advanced" style="gap:14px;text-align:left;width:100%;padding:14px 16px"><span style="width:44px;height:44px;border-radius:22px;background:var(--plat);color:#0B0C0E;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:17px;flex-shrink:0">${esc((settings.name || 'S').charAt(0).toUpperCase())}</span>
        <span style="flex:1;min-width:0"><span style="display:block;font-weight:600;color:var(--bright)">${settings.name ? esc(settings.name) : 'Add your name'}</span><span class="small muted">${c ? esc(c[1]) + ' · ' : ''}${esc(HOME())} · Sterling ${VERSION}</span></span></button>
      <div class="list">
        ${settingsRow('buckets', '▦', 'Buckets, income & budgets', `${BUCKETS.length} bucket${BUCKETS.length === 1 ? '' : 's'} · ${settings.incomeSources.length} income source${settings.incomeSources.length === 1 ? '' : 's'}${nLim ? ` · ${nLim} budget${nLim === 1 ? '' : 's'}` : ''}`)}
        ${settingsRow('money', '₹', 'Money & travel', `${esc(HOME())} · ${t ? 'travelling in ' + esc(t.country) : 'travel mode off'}`)}
        ${settingsRow('sheet', '⇅', 'Backup' + (backupHiddenDot() ? '<span class="dot" aria-label="needs you"></span>' : ''), backupSummary(), !!(backupDue() && backupDue().late) || !!sheetStuck())}
        ${settingsRow('gemini', '✦', 'Gemini', geminiOn() ? 'Sorting, receipts, monthly recap' : 'Not connected · tap to set up', !geminiOn())}
        ${settingsRow('siri', '◉', 'Siri', !settings.sheetUrl ? 'Needs the Google Sheet copy' : siriScriptOld() ? 'Update your sheet script first' : siriNotes().length ? plural(siriNotes().length, 'note', 'notes') + ' waiting' : 'Say “Hey Siri, Sterling”', !!(settings.sheetUrl && siriScriptOld()))}
        ${settingsRow('advanced', '⋯', 'Advanced', 'Your name, quick open, learned words')}
      </div>
      <div class="small muted" style="text-align:center;padding:6px 0">Sterling ${VERSION} · ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} on this phone</div>`;
    } else if (sec === 'siri') {
      const waiting = siriNotes().length, copied = ui.siriCopied; ui.siriCopied = null;
      const step = (n, t, d) => `<div class="row" style="gap:12px;align-items:flex-start"><span style="width:24px;height:24px;border-radius:12px;background:#2A2D33;color:var(--bright);font-size:13px;font-weight:600;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px">${n}</span><div style="flex:1;min-width:0"><div style="font-weight:600;color:var(--bright);font-size:15px">${t}</div>${d ? `<div class="small muted" style="margin-top:3px;line-height:1.5">${d}</div>` : ''}</div></div>`;
      body = `${head('Siri')}
      <div class="card row" style="gap:12px;align-items:flex-start">${SIRI_DOT}<div class="small" style="line-height:1.55;flex:1">Say <b style="color:var(--bright)">“Hey Siri, Sterling”</b> and what you spent, even with your phone locked. Siri hands your words to Sterling, and next time you open it they’re on Speak, sorted, ready to check and save. <span class="muted">Nothing is saved until you tap Save. Free.</span></div></div>
      ${waiting ? `<button class="btn ghost" data-act="sirichk">Check ${plural(waiting, 'note', 'notes')} from Siri</button>` : ''}
      ${!settings.sheetUrl ? `<div class="card" id="siriNeed"><div style="font-weight:600;color:var(--bright)">Siri needs your Google Sheet copy</div><div class="small muted" style="margin-top:4px;line-height:1.5">Siri leaves your words on your own Google Sheet, and Sterling picks them up from there.</div><button class="btn ghost" data-act="setsec" data-s="sheet" data-open="sheet" style="margin-top:12px">Set up the Google Sheet copy</button></div>`
      : siriScriptOld() ? `<div class="card" id="siriNeed" style="border-color:#2C3E52;background:#111A24"><div style="font-weight:600;color:#CFE3F7">First, update your sheet script</div><div class="small muted" style="margin-top:4px;line-height:1.5">So your sheet can hold what you tell Siri until Sterling picks it up. About 3 minutes, on a laptop. Then come back here.</div><button class="btn ghost" data-act="scripthelp" data-from="settings" style="margin-top:12px">Show me how</button></div>`
      : `<div class="cap">Set it up once · about 3 minutes</div>
      <div class="card col" id="siriSteps" style="gap:16px">
        ${step(1, 'Copy the shortcut description', 'It has everything the Shortcuts app needs, including your sheet’s private link. Paste it only into Shortcuts.')}
        <div id="siriPrompt" class="small" style="white-space:pre-wrap;line-height:1.5;background:#0E0F12;border:1px solid var(--line);border-radius:12px;padding:12px 14px;max-height:220px;overflow:auto;user-select:text;-webkit-user-select:text;color:var(--text)">${esc(siriPrompt(shortLink(settings.sheetUrl)))}</div>
        <button class="btn${copied === 'prompt' ? ' ghost' : ''}" data-act="siricopy" id="siriCopy">${copied === 'prompt' ? '✓ Copied' : 'Copy description'}</button>
        ${step(2, 'Paste it into Shortcuts', 'Open the <b>Shortcuts</b> app, tap <b>+</b>, and paste it where it asks you to describe your shortcut. Make sure it’s named <b>Sterling</b>.')}
        ${step(3, 'Check the four actions', 'Dictate Text, Get Contents of URL, Get Dictionary Value, Show Result. Tap Done.')}
        ${step(4, 'Try it', 'Say “Hey Siri, Sterling”, then “coffee 120”. The first time, tap <b>Always Allow</b> when it asks to connect to script.google.com. Siri says “Sent to Sterling.” Open Sterling: it’s waiting for you.')}
      </div>
      <details class="card" id="siriHand"><summary style="cursor:pointer;font-size:15px">Build it by hand instead</summary>
        <div class="small" style="margin-top:10px;line-height:1.65">In Shortcuts, tap <b>+</b>, name it <b>Sterling</b>, and add these, finding each by typing its name in the search box:<br>
        <b>1. Dictate Text</b> · Stop Listening: After Pause<br>
        <b>2. Get Contents of URL</b> · paste your Siri link · Method: POST · Request Body: JSON · add a Text field: key <b>wait</b>, value <b>Dictated Text</b><br>
        <b>3. Get Dictionary Value</b> · Value for key <b>said</b> in Contents of URL<br>
        <b>4. Show Result</b> · Dictionary Value</div>
        <button class="btn ghost" data-act="sirilink" style="margin-top:12px">${copied === 'link' ? '✓ Link copied' : 'Copy my Siri link'}</button>
        <div class="small muted" style="margin-top:8px;line-height:1.5">It’s your sheet’s private link. Keep it to yourself.</div></details>
      <div class="small muted" style="line-height:1.5">Siri hears with the same Apple engine as your keyboard. It needs internet when you speak; if it can’t reach your sheet, the shortcut says so and nothing is half-saved.</div>`}`;
    } else if (sec === 'buckets') {
      const src0 = settings.incomeSources[0];
      body = `${head('Buckets, income & budgets')}
      <div class="cap">Spending buckets</div>
      <div class="list">${BUCKETS.map(x => { const lim = Number(bud[x.id]) || 0; return `<div class="item" style="padding:8px 10px 8px 14px">
        <button data-act="editbucket" data-b="${esc(x.id)}" style="all:unset;display:flex;align-items:center;gap:12px;flex:1;min-width:0;cursor:pointer;min-height:44px"><div class="badge" style="background:${alpha(x.color, .14)}">${bicon(x.id, x.color, 18)}</div><div class="grow"><div class="t">${esc(x.label)}</div><div class="s">${x.subs.length ? esc(x.subs.join(' · ')) : 'No sub-buckets'}</div></div></button>
        <button class="chip" data-act="limit" data-b="${esc(x.id)}" style="border:1px solid #33373D;background:#1A1C20;color:${lim ? 'var(--text)' : 'var(--muted)'};flex-shrink:0" aria-label="Monthly budget for ${esc(x.label)}">${lim ? money(lim) : '+ Budget'}</button></div>`; }).join('')}</div>
      <div class="small muted" style="margin-top:-8px;line-height:1.5">Tap a bucket to rename it, change its colour or teach it words. Tap the amount on the right to give it a monthly budget.</div>
      <div class="row"><button class="btn ghost" data-act="editbucket" data-b="new" style="flex:1">+ Add a bucket</button><button class="btn ghost" data-act="addbackdefaults" style="flex:1">Add back defaults</button></div>
      ${travelPlan() ? `<div class="card col" style="gap:8px;border-color:#2C3E52"><div style="font-weight:600;color:var(--bright)">✈ One Travel bucket</div><div class="small muted" style="line-height:1.5">New phones start with one Travel bucket for every trip. Here's what would change:</div><div class="list">${planLines(travelPlan())}</div><button class="btn" data-act="travelmove">Switch to one Travel bucket</button></div>`
        : (() => { let u = null; try { u = JSON.parse(localStorage.getItem('xt_undo117')); } catch (_) {} return u && Date.now() - u.at < 60 * DAY ? `<button class="link small" data-act="travelundo" style="align-self:flex-start">Go back to the buckets I had before Travel</button>` : ''; })()}
      <div class="cap" style="margin-top:6px">Income sources</div>
      <div class="list">${settings.incomeSources.map(x => `<div class="item" style="padding:6px 6px 6px 16px"><span class="dot" style="background:var(--good)"></span><span class="grow" style="font-size:14px">${esc(x)}</span><button class="iconbtn" data-act="rmsrc" data-s="${esc(x)}" aria-label="Remove ${esc(x)}" style="border:0;background:none">${ICON.x}</button></div>`).join('')}
        <div class="item" style="padding:8px 8px 8px 12px;gap:8px"><input class="setin" id="newSrc2" placeholder="New client or source" autocapitalize="words" style="flex:1"><button class="btn" style="width:auto;padding:0 18px;min-height:44px" data-act="addsrc2">Add</button></div></div>
      <div class="small muted" style="margin-top:-8px;line-height:1.5">${src0 ? `Say “${esc(src0)} paid 1,200 dollars” or “got 40k from ${esc(src0)}” and it lands under that source.` : 'Add where your money comes from: your salary, clients or side income.'}</div>`;
    } else if (sec === 'money') {
      const t = activeTrip();
      const past = (settings.trips || []).slice(-5).reverse();
      body = `${head('Money & travel')}
      <div class="cap">Home currency</div>
      <div class="list">
        <div class="field"><label>Home</label><select id="homeCountry">${COUNTRIES.map(c => `<option value="${c[0]}" ${settings.homeCountry === c[0] ? 'selected' : ''}>${esc(c[1])} · ${c[2]}</option>`).join('')}</select></div>
        ${[...new Set(['USD', t && t.currency, ...Object.keys(settings.myRates || {})].filter(c => c && c !== HOME()))].map(c => `<div class="field"><label>${esc(curSym(HOME()).trim())} per 1 ${c}</label><input data-rate="${c}" inputmode="decimal" value="${esc(rateFor(c) || '')}" placeholder="rate"></div>`).join('')}
      </div>
      ${[...new Set(['USD', t && t.currency, ...Object.keys(settings.myRates || {})].filter(c => c && c !== HOME()))].map(myRateLine).join('')}
      <div class="small muted" style="margin-top:-8px;line-height:1.5">${settings.rateDate ? 'Rates from ' + esc(settings.rateDate === todayYmd() ? 'today' : niceDay(settings.rateDate).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /, '')) + '. ' : ''}Totals are kept in ${esc(HOME())}. Other currencies convert at daily rates; type a rate to use your own (it stays until you clear the box).</div>
      <div class="cap" style="margin-top:6px">Travel</div>
      ${t ? `<button class="card row" data-act="trip" style="text-align:left;width:100%;border-color:#2C3E52;background:#111A24;gap:12px"><span style="font-size:20px">✈</span><span style="flex:1"><span style="display:block;font-weight:600;color:#CFE3F7">${esc(t.country)} · day ${tripDays(t).day}</span><span class="small muted">${money(tripSpend(t.id))} so far · logging in ${esc(t.currency)}</span></span><span class="muted">${ICON.chev}</span></button>`
        : `<button class="btn ghost" data-act="trip">✈ Start a trip</button><div class="small muted" style="margin-top:-8px;line-height:1.5">While travelling, amounts use the local currency and trip spending is tagged to the trip.</div>`}
      ${past.length ? `<div class="cap" style="margin-top:4px">Past trips</div><div class="list">${past.map(x => `<button class="triprow" data-act="tripopen" data-id="${esc(x.id)}"><span>✈</span><span class="grow" style="flex:1;min-width:0"><span style="display:block;font-size:14px">${esc(x.name || x.country)}</span><span class="small muted">${esc(tripRange(x))} · ${tripCount(x.id)} expense${tripCount(x.id) === 1 ? '' : 's'}</span></span><span class="num small">${money(tripSpend(x.id))}</span><span class="muted">${ICON.chev}</span></button>`).join('')}</div>` : ''}`;
    } else if (sec === 'sheet') {
      // 1.22: with a Google Sheet, it is your main copy and comes first; the iCloud file is an optional extra (Off or Monthly).
      // Without one: the file first, then the offer of a live copy in Google Sheets.
      const d = backupDue(); const n = (settings.unbacked || []).length; const mode = backupRemind(); const st = sheetStuck(); const on = !!settings.sheetUrl;
      const radio = (k, t, h) => `<button class="radio ${mode === k ? 'on' : ''}" data-act="remind" data-m="${k}" role="radio" aria-checked="${mode === k}"><span class="o"></span><span class="grow"><span style="display:block;font-size:15px">${t}</span><span class="small muted">${h}</span></span></button>`;
      const lastFile = settings.lastBackup ? whenLabel(settings.lastBackup) : 'Not yet';
      // a critical card taken off Home still shows here
      const nudge = !on && nyHidden(backupKey()) && d ? `<div class="nyc ${d.late ? 'amber' : 'blue'}" id="backupNudge" style="padding-right:16px"><div class="top"><span class="ic">${DOC_ICON}</span><span class="grow"><b>${d.never ? 'Not backed up yet' : d.late ? d.days + ' days not backed up' : 'Back up today'}</b><span class="s">Off Home for now. It comes back there in a few days if it’s still not done.</span></span></div></div>` : '';
      const fileCard = on ? `<div class="card" id="fileCard">
        <div style="font-size:15px;color:var(--bright);font-weight:600">Extra copy on iCloud Drive <span class="pill2">optional</span></div>
        <div class="small muted" style="margin-top:6px;line-height:1.5">A file you keep yourself, in case you ever lose access to your Google account. Once a month is plenty.</div>
        <button class="btn ghost" data-act="backup" style="margin-top:12px">${DOC_ICON} Save a file now</button>
        <div class="small muted" style="margin-top:8px">Last file: ${esc(lastFile)}</div>
<div class="small muted" style="margin-top:10px;line-height:1.5">Saves one file, <b style="color:var(--text)">Sterling backup.json</b>. Tap <b style="color:var(--text)">Save to Files</b> and pick <b style="color:var(--text)">iCloud Drive › Sterling</b> the first time. Your iPhone remembers it, so after that it’s <b style="color:var(--text)">Save → Replace</b>.</div>
      </div>` : `<div class="card" id="fileCard">
        <div class="between"><span class="small muted">Last backup</span><span class="small" style="color:${d && d.late ? 'var(--warn)' : 'var(--muted)'}">${esc(lastFile)}</span></div>
        <div style="font-size:14px;margin-top:8px;line-height:1.5">${!entries.length ? 'Nothing to back up yet.' : !n ? 'Everything is backed up.' : `<b style="color:var(--bright)">${n} ${n === 1 ? 'entry' : 'entries'}</b> ${settings.lastBackup ? 'changed since then' : 'live only on this phone'}.`}</div>
        <button class="btn" data-act="backup" style="margin-top:14px">${DOC_ICON} Back up now</button>
<div class="small muted" style="margin-top:10px;line-height:1.5">Saves one file, <b style="color:var(--text)">Sterling backup.json</b>. Tap <b style="color:var(--text)">Save to Files</b> and pick <b style="color:var(--text)">iCloud Drive › Sterling</b> the first time. Your iPhone remembers it, so after that it’s <b style="color:var(--text)">Save → Replace</b>.</div>
      </div>`;
      const remind = on
        ? `<div><div class="cap" style="margin-bottom:8px">Remind me to save a file</div><div class="list" role="radiogroup">${radio('off', 'Off', 'Recommended: your Google Sheet keeps a live copy')}${radio('monthly', 'Monthly', 'Early in the month, if anything changed')}</div></div>`
        : `<div><div class="cap" style="margin-bottom:8px">Remind me</div><div class="list" role="radiogroup">${radio('daily', 'Daily, when something’s new', 'Recommended. Only on days you logged something.')}${radio('weekly', 'Weekly', 'If anything changed in the last week')}${radio('off', 'Off', 'You back up when you want')}</div></div>`;
      const sheetBox = `      <details class="card" id="sheetBox" ${settings.sheetUrl || ui.sheetOpen ? 'open' : ''}><summary style="cursor:pointer;font-size:15px">${settings.sheetUrl ? `<span class="between" style="display:inline-flex;width:calc(100% - 20px);vertical-align:middle"><span style="color:var(--bright);font-weight:600">Google Sheet</span><span class="pill2${st ? ' warn' : ''}">Your main copy</span></span>` : '<span style="color:var(--bright);font-weight:600">Get a live copy in Google Sheets</span>'}</summary>
        ${settings.sheetUrl ? `
          ${st ? `<div style="color:var(--warn);font-weight:600;margin-top:12px" id="sheetState">${esc(sheetStuckLine(st).replace('Your Google Sheet hasn’t updated', 'Not updated'))}</div><div class="small muted" style="margin-top:4px;line-height:1.5">${plural(st.n, 'change', 'changes')} waiting. Usually it’s just the connection; Sync now tries again.${nyHidden('sheet') ? ' Off Home for now; it comes back if this doesn’t clear.' : ''}</div>`
          : `<div style="color:var(--good);font-weight:600;margin-top:12px" id="sheetState">✓ Connected to your Google Sheet · up to date</div><div class="small muted" style="margin-top:4px">${esc(syncLine)}</div>`}
        ${scriptOld() ? `<div id="setScript" style="margin-top:12px;padding:12px 14px;border-radius:14px;border:1px solid #2C3E52;background:#111A24"><div style="color:#CFE3F7;font-weight:600;font-size:14px">Sheet script update</div>
          <div class="small muted" style="margin-top:3px;line-height:1.5">${scriptGains()} About 3 minutes, on a laptop.</div><div class="small muted" style="margin-top:4px;line-height:1.5">${SCRIPT_SKIP_TXT()}</div>
          <button class="btn ghost" data-act="scripthelp" data-from="settings" style="margin-top:10px;min-height:40px;font-size:14px">Show me how</button></div>`
        : (settings.scriptV || 0) >= scriptWant() ? `<div class="small" id="setScriptOk" style="margin-top:6px;color:var(--good)">✓ Sheet script up to date</div>` : ''}
          <div class="row" style="margin-top:12px;gap:8px"><button class="btn ghost" data-act="sync" data-def="Sync now" style="flex:1"${syncUi === 'busy' ? ' disabled' : ''}>${syncLabel('Sync now')}</button><button class="btn ghost" data-act="resync" style="flex:1">Send everything again</button></div>
          <div class="col" style="gap:10px;margin-top:14px"><div class="small muted">Change the sheet link</div><input class="setin" id="sheetUrl" value="${esc(settings.sheetUrl)}" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off"><button class="btn ghost" style="min-height:44px;font-size:14px" data-act="saveurl">Save & test</button></div>`
        : `<div class="small muted" style="margin:10px 0 14px;line-height:1.55">Every entry saved there automatically, so no reminders to back up, plus a dashboard on your laptop. About <b style="color:var(--text)">3 minutes</b>, easiest on a laptop.</div>
          ${sheetSteps('guideUrl', 'guide_connect')}`}
        ${settings.sheetUrl ? `<div class="small muted" style="margin-top:12px;line-height:1.5">If you ever delete Sterling from your home screen or move to a new phone, nothing in your sheet is lost. Add Sterling again and tap <b style="color:var(--text)">Restore from your Google Sheet</b> on the first screen.</div>${FIND_LINK.replace('Can’t find your sheet link?', 'Where’s my sheet link?')}` : ''}
        <div class="warnbox" style="margin-top:12px">Keep your sheet link private: anyone who has it can read and add to your entries. Backup files contain it too, so don’t share them.</div>
      </details>`;
      body = `${head('Backup')}
      ${nudge}${on ? sheetBox + fileCard + remind : fileCard + remind + sheetBox}
      <div class="list">
        <label class="item" style="cursor:pointer"><span class="grow"><span style="display:block;font-size:15px">Restore from a backup file</span><span class="small muted">Adds anything missing, never duplicates</span></span><span class="muted">${ICON.chev}</span><input type="file" id="restore" accept=".json,application/json" style="display:none"></label>
        <button class="item" data-act="csv"><span class="grow"><span style="display:block;font-size:15px">Download as a spreadsheet (CSV)</span><span class="small muted">Opens in Excel or Numbers</span></span><span class="muted">${ICON.chev}</span></button>
      </div>`;
    } else if (sec === 'gemini') {
      const sw = (k, name, hint) => { const on = settings[k] !== false; return `<div class="item" style="padding:12px 16px"><span class="grow"><span class="t" style="display:block;font-size:15px;white-space:normal">${name}</span><span class="s" style="display:block;white-space:normal">${hint}</span></span><button class="switch" role="switch" aria-checked="${on}" aria-label="${name}" data-act="aitog" data-k="${k}"><span></span></button></div>`; };
      const GCLOUD_URL = 'https://console.cloud.google.com/apis/credentials';
      const lockStep = n => stepHtml(n, 'Lock the key to Sterling <span class="small" style="color:var(--good);font-weight:500">· recommended</span>', `So the key only works inside Sterling, even if someone copied it. Easiest on a laptop, about a minute:<br>• Open <a href="${GCLOUD_URL}" target="_blank" rel="noopener" style="color:var(--text)">Google Cloud › Credentials</a> and tap your key<br>• <b>Website restrictions</b> → add <code>sj88-tech.github.io/*</code><br>• <b>API restrictions</b> → <b>Generative Language API</b> → <b>Save</b>`);
      const phone = !!gemKey();
      body = `${head('Gemini')}
      ${geminiOn() ? `
        ${gemTroubleNow() ? `<div class="card" id="gemTrouble" style="border-color:var(--warn)"><div style="color:var(--warn);font-weight:600">${gemTroubleNow() === 'limit' ? 'Your Gemini key is out of quota' : gemTroubleNow() === 'blocked' ? 'Your Gemini key is locked to a different website' : 'Google stopped accepting your Gemini key'}</div><div class="small muted" style="margin-top:4px;line-height:1.5">${gemTroubleNow() === 'limit' ? 'Check billing for your key in AI Studio.' : gemTroubleNow() === 'blocked' ? 'In Google Cloud, add sj88-tech.github.io/* to its website list.' : 'It may have been deleted or changed in AI Studio. Copy your key again, then tap Disconnect Gemini below and connect it again.'} Sterling’s own rules keep sorting meanwhile.</div></div>` : `<div class="card"><div style="color:var(--good);font-weight:600">✓ Gemini is connected</div><div class="small muted" style="margin-top:4px;line-height:1.5">${phone ? `Your key is kept on this phone only and goes only to Google.${settings.gemLocked ? ' It’s locked to Sterling.' : ' <span style="color:var(--warn)">Not locked to Sterling yet</span>: see below.'}` : 'Your key is kept in your Google Sheet’s script.'} Sterling’s own rules answer first and learn from Gemini.</div></div>`}
        <div class="list">${sw('aiSort', 'Sort my entries', 'Checks bucket, title and note after you speak')}${sw('aiScan', 'Read receipts', 'Turns a bill photo into an entry')}${sw('aiRecap', 'Monthly recap', 'Adds a one-line summary to your recap on the 1st')}</div>
        ${!phone ? `<div class="card col" id="gemMove" style="gap:14px"><div><div style="font-weight:600;color:var(--bright)">Make Gemini even faster</div><div class="small muted" style="margin-top:4px;line-height:1.5">Keep your key on this phone and Gemini answers up to 3 seconds sooner. No need to disconnect anything first.</div></div>
          ${stepHtml(1, 'Copy your key', `<a class="btn ghost" href="${GEM_KEY_URL}" target="_blank" rel="noopener" style="display:flex;align-items:center;justify-content:center;text-decoration:none;min-height:42px;font-size:14px;margin:8px 0">Open AI Studio</a>Copy the key you use now, or create a new one.`)}
          ${stepHtml(2, 'Paste it here', `<input class="setin" id="gemKey" type="password" placeholder="Paste your Gemini API key" autocapitalize="off" autocorrect="off" autocomplete="off" style="margin-top:8px"><button class="btn" data-act="gemon" style="min-height:44px;font-size:14px;margin-top:8px">Move my key to this phone</button><div style="margin-top:6px">Sterling checks it with Google right away. The key stays on this phone and goes only to Google.</div>`)}</div>` : ''}
        ${phone && !settings.gemLocked ? `<div class="card col" style="gap:12px">${lockStep(5)}<button class="btn ghost" data-act="gemlocked" style="min-height:42px;font-size:14px">I’ve done this</button></div>` : ''}
        <button class="btn ghost" data-act="gemoff">Disconnect Gemini</button>`
      : `<div class="muted" style="font-size:14px;line-height:1.55">Gemini makes sorting smarter and lets you <b style="color:var(--text)">scan bills</b>. Optional, no Google Sheet needed, about <b style="color:var(--text)">4 minutes</b>.</div>
        <div class="card col" style="gap:18px">
          ${stepHtml(1, 'Open Google AI Studio', `<a class="btn" href="${GEM_KEY_URL}" target="_blank" rel="noopener" style="display:flex;align-items:center;justify-content:center;text-decoration:none;min-height:42px;font-size:14px;margin:8px 0">Open AI Studio</a>Sign in with your Google account.`)}
          ${stepHtml(2, 'Create a key', 'Tap <b>Create API key</b>, then <b>Copy</b>. It’s a long code that starts with “AQ.” (older keys start with “AIza”).')}
          ${stepHtml(3, 'Keep it private: turn on billing', 'On Google’s free plan, what you send to Gemini can be used to improve Google’s products. In AI Studio, <b>set up billing</b> for your key so your entries and bill photos stay private. Personal use usually costs well under a dollar a month.')}
          ${stepHtml(4, 'Paste it here', `<input class="setin" id="gemKey" type="password" placeholder="Paste your Gemini API key" autocapitalize="off" autocorrect="off" autocomplete="off" style="margin-top:8px"><button class="btn" data-act="gemon" style="min-height:44px;font-size:14px;margin-top:8px">Connect Gemini</button><div style="margin-top:6px">Sterling checks it with Google right away. The key stays on this phone and goes only to Google.</div>`)}
          ${lockStep(5)}
        </div>`}`;
    } else if (sec === 'advanced') {
      const learnCount = Object.keys(learn).length;
      body = `${head('Advanced')}
      <div class="list">
        <div class="field"><label>Your name</label><input id="s_name" value="${esc(settings.name || '')}" placeholder="First name" autocapitalize="words"></div>
        <div class="field"><label style="color:var(--text);cursor:pointer;flex:1;align-self:stretch;display:flex;align-items:center" data-act="qlaunch">Open straight to Speak</label><button class="switch" role="switch" aria-checked="${!!settings.quickLaunch}" aria-label="Open straight to Speak" data-act="qlaunch"><span></span></button></div>
      </div>
      <div class="small muted" style="margin-top:-8px;line-height:1.5">When on, Sterling opens on the Speak screen instead of Home.</div>
      <div class="card between"><span class="small">Learned ${learnCount} word${learnCount === 1 ? '' : 's'} from your fixes</span>${learnCount ? '<button class="link" data-act="resetlearn">Clear</button>' : ''}</div>
      <button class="btn danger" data-act="erase">Erase everything on this phone</button>
      <div class="small muted" style="text-align:center;padding:6px 0">Sterling ${VERSION} · ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} on this phone</div>`;
    }
    $('#layer').innerHTML = `<div class="overlay" style="gap:16px">${body}</div>`;
  }

  /* ================= buckets: edit ================= */
  const PALETTE = ['#E8B4A0', '#8FB3D9', '#D9C79A', '#E6E8EB', '#8FD8B4', '#7CC9C9', '#C3A6E0', '#A7B0BA', '#F2A7B5', '#B5C99A', '#F2C46D', '#7D828A'];
  let bEdit = null;
  function touchSetup() { settings.setupAt = Date.now(); settings.ctxAt = 0; }
  function saveBuckets() { settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); touchSetup(); persist(); }
  function openBucketEditor(id, armed) {
    if (id === 'keep' && bEdit) { /* re-render the bucket being edited */ }
    else if (id === 'new') {
      bEdit = { id: 'c_' + uid(), label: '', color: PALETTE[(BUCKETS.length + 3) % PALETTE.length], subs: [], words: '', isNew: true, icon: null };
    } else if (!bEdit || bEdit.id !== id) {
      const b = bucketById(id); if (!b) return;
      bEdit = { id: b.id, label: b.label, color: b.color, subs: b.subs.map(s => ({ old: s, name: s, words: (b.subWords || {})[s] || '' })), words: b.words || '', isNew: false, icon: b.icon || null };
    }
    layer = { kind: 'bucket' }; deleteArmed = !!armed;
    const e = bEdit; const used = entries.filter(x => x.bucket === e.id).length;
    $('#layer').innerHTML = `<div class="overlay" style="gap:16px">
      <div class="between"><button class="iconbtn" data-act="setsec" data-s="buckets" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">${e.isNew ? 'New bucket' : 'Edit bucket'}</h1><span style="width:44px"></span></div>
      <div class="row" style="justify-content:center;padding:6px 0"><div class="btile" style="width:120px;border:1.5px solid ${e.color};background:${alpha(e.color, .14)};color:${e.color}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${e.color}" stroke-width="1.7" aria-hidden="true">${e.icon && ICONS[e.icon] ? ICONS[e.icon] : (e.isNew ? BICON.tag : (BICON[e.id] || BICON.tag))}</svg><span style="color:var(--text)" id="bPrevName">${esc(e.label || 'Name')}</span></div></div>
      <div class="cap">Name</div>
      <input class="setin" id="b_name" value="${esc(e.label)}" placeholder="e.g. Pets, Wedding, Car" ${e.id === 'misc' ? 'disabled' : ''} autocapitalize="words">
      <div class="cap">Colour</div>
      <div class="chips">${PALETTE.map(c => `<button data-act="bcolor" data-c="${c}" aria-label="Colour ${c}" style="width:40px;height:40px;border-radius:20px;background:${c};border:${c === e.color ? '3px solid #FFFFFF' : '0'}"></button>`).join('')}</div>
      <div class="cap">Icon</div>
      <div class="icongrid">${Object.keys(ICONS).map(k => `<button data-act="bicon" data-i="${k}" class="${(e.icon || (e.isNew ? 'tag' : '')) === k ? 'on' : ''}" aria-label="Icon ${k}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${(e.icon || (e.isNew ? 'tag' : '')) === k ? e.color : '#B9BEC5'}" stroke-width="1.7" aria-hidden="true">${ICONS[k]}</svg></button>`).join('')}</div>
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
    if (!e.label) { fieldError('#b_name', 'Give the bucket a name'); return; }
    if (BUCKETS.some(b => b.id !== e.id && b.label.toLowerCase() === e.label.toLowerCase())) { fieldError('#b_name', 'You already have a bucket with that name'); return; }
    const names = e.subs.map(s => s.name).filter(Boolean);
    if (new Set(names.map(n => n.toLowerCase())).size !== names.length) { const seen = new Set(); const dup = [...document.querySelectorAll('[data-subi]')].find(i => { const k = i.value.trim().toLowerCase(); if (!k) return false; if (seen.has(k)) return true; seen.add(k); return false; }); fieldError(dup || null, 'Two sub-buckets have the same name'); return; }
    const old = bucketById(e.id);
    const labelChanged = old && old.label !== e.label;
    let touched = 0;
    // 1.19: all renames at once, so a swap (Grocery <-> Shopping) or a chain (A -> B, B -> C) moves each entry once
    const ren = {}; for (const s of e.subs) if (s.old && s.name && s.name !== s.old) ren[s.old] = s.name;
    for (const x of entries) if (x.bucket === e.id && ren[x.sub] !== undefined) { x.sub = ren[x.sub]; enqueue({ op: 'upsert', id: x.id, entry: x }); touched++; }
    for (const k in learn) if (learn[k].bucket === e.id && ren[learn[k].sub] !== undefined) learn[k].sub = ren[learn[k].sub];
    if (labelChanged) for (const x of entries) if (x.bucket === e.id) enqueue({ op: 'upsert', id: x.id, entry: x });
    // remember renames so the parser's built-in words (e.g. "coffee" -> Food) follow the new name
    const aliases = Object.assign({}, old && old.aliases);
    for (const k in aliases) if (ren[aliases[k]] !== undefined) aliases[k] = ren[aliases[k]];
    for (const o in ren) aliases[o] = ren[o];
    for (const k of Object.keys(aliases)) if (aliases[k] === k || (e.subs.some(s => s.name === k) && !ren[k])) delete aliases[k]; // a name in use is itself, not an alias
    const subWords = {}; for (const s of e.subs) if (s.name && s.words) subWords[s.name] = s.words;
    const nb = { id: e.id, label: e.label, color: e.color, subs: names, aliases, words: e.words || '', subWords };
    if (e.icon && ICONS[e.icon]) nb.icon = e.icon; else if (old) delete old.icon;
    if (old) Object.assign(old, nb);
    else { const mi = BUCKETS.findIndex(b => b.id === 'misc'); BUCKETS.splice(mi < 0 ? BUCKETS.length : mi, 0, nb); }
    saveBuckets(); bEdit = null; openSettings('buckets'); render(); sync(false);
    toast(old ? (touched ? `Saved · ${touched} past entr${touched === 1 ? 'y' : 'ies'} updated` : 'Saved') : 'Bucket created');
  }
  function cleanWords(v) { return String(v || '').split(/[,\n]/).map(x => x.trim()).filter(Boolean).filter((x, i, a) => a.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i).slice(0, 80).join(', '); }
  const DEFAULT_IDS = new Set(window.XT.DEFAULT_BUCKETS.map(b => b.id));
  // Deleting a bucket (1.17). Empty: one tap. With entries: Sterling re-sorts each one into your other buckets,
  // as if you'd just said it, and shows where everything would go before anything moves.
  let bDel = null;
  function sortWithout(id) {
    const keep = JSON.parse(JSON.stringify(BUCKETS));
    window.XT.setBuckets(keep.filter(b => b.id !== id));
    const red = Object.assign({}, settings.redirects); delete red[id]; window.XT.setRedirects(red);
    try {
      const b = bucketById(id) || keep.find(x => x.id === id);
      const lbl = keep.find(x => x.id === id).label;
      const ctx = Object.assign({ today: new Date(), people: people(), incomeSources: settings.incomeSources, learn: {} }, parseCtx(), { onTrip: false, familyTrip: false });
      const g = parseText(lbl + ' 100', ctx);
      const guess = g.bucket && g.bucket !== id && bucketById(g.bucket) && !['income', 'loans', 'investments'].includes(g.bucket) ? g.bucket : 'misc';
      const moves = new Map();
      for (const e of entries) if (e.bucket === id) {
        const text = [e.raw, e.title, e.note].filter(Boolean).join(' ') || lbl;
        const d = parseText(text.replace(/\d[\d,.]*/g, ' ') + ' 100', ctx);
        let to = d.bucket && bucketById(d.bucket) && !['income', 'loans', 'investments'].includes(d.bucket) ? d.bucket : guess;
        const sure = d.confident && to !== 'misc';
        let sub = to === d.bucket ? d.sub || null : null;
        if (!sure && to !== guess) { to = guess; sub = null; }
        moves.set(e.id, { bucket: to, sub, sure });
      }
      return { guess, moves };
    } finally { window.XT.setBuckets(keep); window.XT.setRedirects(settings.redirects || {}); }
  }
  function openBucketDelete() {
    const e = bEdit; if (!e || e.id === 'misc') return;
    const used = entries.filter(x => x.bucket === e.id);
    const { guess, moves } = sortWithout(e.id);
    bDel = { id: e.id, label: e.label, guess, moves };
    const gi = bucketInfo(guess);
    if (!used.length) {
      showSheet(`<div class="grab"></div><h1 style="font-size:18px">Delete ${esc(e.label)}?</h1>
        <div class="small muted" style="line-height:1.5;margin-top:-6px">It has no entries. From now on, things Sterling would have put here go to <b style="color:var(--text)">${esc(gi.label)}</b>.</div>
        <button class="btn danger" data-act="bdelok">Delete ${esc(e.label)}</button>
        <details class="small muted"><summary style="cursor:pointer;min-height:36px;display:flex;align-items:center">Send them somewhere else</summary><div class="chips" style="margin-top:8px">${BUCKETS.filter(b => b.id !== e.id).map(b => `<button class="chip" data-act="bdelok" data-to="${b.id}"><span class="dot" style="background:${b.color}"></span> ${esc(b.label)}</button>`).join('')}</div></details>
        <button class="btn ghost" data-act="bdelback">Cancel</button>`);
      return;
    }
    layer = { kind: 'bdel' };
    const groups = new Map();
    for (const x of sortDesc(used.slice())) { const m = moves.get(x.id); const k = m.bucket + '|' + (m.sub || ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
    const opts = (m) => BUCKETS.filter(b => b.id !== e.id).map(b => [`<option value="${esc(b.id)}|" ${m.bucket === b.id && !m.sub ? 'selected' : ''}>${esc(b.label)}</option>`].concat(b.subs.map(sb => `<option value="${esc(b.id)}|${esc(sb)}" ${m.bucket === b.id && m.sub === sb ? 'selected' : ''}>${esc(b.label)} · ${esc(sb)}</option>`)).join('')).join('');
    const unsure = [...moves.values()].filter(m => !m.sure).length;
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="bdelback" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Delete ${esc(e.label)}</h1><span style="width:44px"></span></div>
      <div class="small muted" style="line-height:1.5">Sterling sorted its ${used.length} entr${used.length === 1 ? 'y' : 'ies'} into your other buckets, as if you'd just said ${used.length === 1 ? 'it' : 'them'}.${unsure ? ` ${unsure} ${unsure === 1 ? 'wasn\'t' : 'weren\'t'} clear, so ${unsure === 1 ? 'it goes' : 'they go'} to ${esc(gi.label)}.` : ''} Change any of them, then tap Move.</div>
      ${[...groups.entries()].map(([k, list]) => { const [bid, sb] = k.split('|'); const bi = bucketInfo(bid); return `<div class="between cap" style="margin-top:4px"><span class="row" style="gap:6px"><span class="dot" style="background:${bi.color}"></span>${esc(bi.label)}${sb ? ' · ' + esc(sb) : ''}</span><span>${list.length}</span></div>
        <div class="list">${list.map(x => { const m = moves.get(x.id); return `<div class="field" style="flex-direction:column;align-items:stretch;gap:6px"><div class="between" style="gap:8px"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(x.title || x.sub || e.label)}</span><span class="num">${money(x.amount)}</span></div>
          <div class="row" style="gap:8px"><span class="small muted" style="flex-shrink:0">${esc(dayLabel(x.date))}${m.sure ? '' : ' · not sure'}</span><select data-bdm="${esc(x.id)}" class="setin" style="flex:1;min-width:0;min-height:38px;padding:4px 8px;font-size:13px">${opts(m)}</select></div></div>`; }).join('')}</div>`; }).join('')}
      <button class="btn danger" data-act="bdelmove">Move ${used.length} and delete ${esc(e.label)}</button>
      <div class="small muted">Or move all ${used.length} to one bucket:</div>
      <div class="chips">${BUCKETS.filter(b => b.id !== e.id).map(b => `<button class="chip" data-act="bdelto" data-to="${b.id}"><span class="dot" style="background:${b.color}"></span> ${esc(b.label)}</button>`).join('')}</div>
      <button class="btn ghost" data-act="bdelback">Cancel</button>
    </div>`;
  }
  function deleteBucket(to, moves) {
    const e = bEdit || (bDel && bucketById(bDel.id) && { id: bDel.id }); if (!e || e.id === 'misc') return;
    to = bucketById(to) && to !== e.id ? to : 'misc';
    const snap = { buckets: JSON.parse(JSON.stringify(BUCKETS)), redirects: Object.assign({}, settings.redirects), budgets: Object.assign({}, settings.budgets), learn: JSON.parse(JSON.stringify(learn)), entries: [], bills: [] };
    let moved = 0;
    // 1.22: its bills go where its things go
    for (const b of billsAll()) if (b.bucket === e.id) { snap.bills.push({ id: b.id, bucket: b.bucket, sub: b.sub || null }); b.bucket = to; b.sub = null; }
    for (const x of entries) if (x.bucket === e.id) {
      snap.entries.push(JSON.parse(JSON.stringify(x)));
      const m = moves && moves.get(x.id);
      x.bucket = m && bucketById(m.bucket) ? m.bucket : to; x.sub = m && bucketById(m.bucket) ? m.sub || null : null;
      enqueue({ op: 'upsert', id: x.id, entry: x }); moved++;
    }
    settings.redirects = Object.assign({}, settings.redirects); settings.redirects[e.id] = to;
    for (const k in settings.redirects) if (settings.redirects[k] === e.id) settings.redirects[k] = to;
    window.XT.setRedirects(settings.redirects);
    for (const k in learn) if (learn[k].bucket === e.id) delete learn[k];
    const label = bucketInfo(e.id).label;
    const i = BUCKETS.findIndex(b => b.id === e.id); if (i >= 0) BUCKETS.splice(i, 1);
    if (settings.budgets) delete settings.budgets[e.id];
    saveBuckets(); bEdit = null; bDel = null; closePicker(); openSettings('buckets'); render(); sync(false);
    setUndo(() => {
      window.XT.setBuckets(snap.buckets); settings.redirects = snap.redirects; window.XT.setRedirects(snap.redirects); settings.budgets = snap.budgets; learn = snap.learn;
      for (const o of snap.entries) { const x = entries.find(y => y.id === o.id); if (x) { x.bucket = o.bucket; x.sub = o.sub; enqueue({ op: 'upsert', id: x.id, entry: x }); } }
      for (const o of snap.bills) { const b = billsAll().find(y => y.id === o.id); if (b) { b.bucket = o.bucket; b.sub = o.sub; } }
      saveBuckets(); if (layer && layer.kind === 'settings') openSettings('buckets');
    });
    undoSpot = { near: '.list:has([data-act=editbucket])' };
    toast(moved ? `${label} deleted · ${moved} entr${moved === 1 ? 'y' : 'ies'} moved` : `${label} deleted · its things go to ${bucketInfo(to).label}`, true);
  }


  /* ================= 1.17: one Travel bucket ================= */
  // What moving to the Travel bucket would change on this phone. Nothing is changed until you say yes.
  const FT_SUB = { Cab: 'Cabs & trains', Train: 'Cabs & trains', Flight: 'Flights', Accommodation: 'Stay', Food: 'Food', Visa: 'Visa & fees', Misc: 'Misc' };
  const TRIP_SUB = { Travel: 'Cabs & trains', Food: 'Food', Entertainment: 'Activities & experiences', Shopping: 'Shopping', Misc: 'Misc' };
  function travelSubFor(text) {
    const det = window.XT.detect(String(text || '').toLowerCase());
    if (det.has('flight')) return 'Flights';
    if (det.has('stay')) return 'Stay';
    if (det.has('visa')) return 'Visa & fees';
    if (det.has('train') && !/\b(local train|metro|mrt)\b/i.test(text)) return 'Cabs & trains';
    if (det.has('trip')) return 'Misc';
    return null;
  }
  // 1.19: a Fam Travel sub-bucket moves to its Travel twin; one of your own ("Souvenirs") keeps its name and its entries
  function ftSub(sub) {
    const ft = bucketById('famtravel'); const a = ft && ft.aliases && ft.aliases[sub]; const s = a || sub;
    return FT_SUB[s] || (s && (window.XT.TRAVEL_SUBS.includes(s) || (ft && ft.subs.includes(s))) ? s : 'Misc');
  }
  function travelPlan() {
    if (bucketById('travel')) return null;
    const ft = bucketById('famtravel'); const per = bucketById('personal');
    const perTravel = per && per.subs.includes('Travel');
    if (!ft && !perTravel) return null;
    const moves = []; // [entry id, new bucket, new sub, why]
    for (const e of entries) {
      if (e.type !== 'expense' && e.type !== 'refund') continue;
      if (e.bucket === 'famtravel') moves.push([e.id, 'travel', ftSub(e.sub), 'fam']);
      else if (e.bucket === 'personal' && e.trip && (e.sub == null || TRIP_SUB[e.sub])) moves.push([e.id, 'travel', e.sub == null ? 'Misc' : TRIP_SUB[e.sub], 'trip']);
      else if (e.bucket === 'personal' && e.sub === 'Travel') {
        const ts = travelSubFor([e.title, e.raw, e.note].join(' '));
        moves.push(ts ? [e.id, 'travel', ts, 'long'] : [e.id, 'personal', 'Commute', 'commute']);
      }
    }
    const n = k => moves.filter(m => m[3] === k).length;
    return { moves, fam: n('fam'), trip: n('trip'), long: n('long'), commute: n('commute'), ft: !!ft, ftLabel: ft ? ft.label : '', perTravel };
  }
  function applyTravelPlan(plan) {
    const snap = { at: Date.now(), buckets: JSON.parse(JSON.stringify(BUCKETS)), budgets: Object.assign({}, settings.budgets), redirects: Object.assign({}, settings.redirects), learn: JSON.parse(JSON.stringify(learn)), corrections: (settings.corrections || []).slice(), entries: [] };
    const tv = JSON.parse(JSON.stringify(window.XT.TRAVEL_BUCKET));
    const ft = bucketById('famtravel');
    if (ft) {
      if (ft.words) tv.words = ft.words;
      if (ft.subWords) { tv.subWords = Object.assign({}, tv.subWords); for (const k in ft.subWords) { const t = ftSub(k); tv.subWords[t] = [tv.subWords[t], ft.subWords[k]].filter(Boolean).join('|'); } }
      for (const x of ft.subs) if (!FT_SUB[x] && !tv.subs.includes(x)) tv.subs.splice(tv.subs.length - 1, 0, x);
      tv.color = ft.color || tv.color;
    }
    const per = bucketById('personal');
    if (per && per.subs.includes('Travel')) {
      per.subs = per.subs.map(x => x === 'Travel' ? 'Commute' : x);
      per.aliases = Object.assign({}, per.aliases); for (const k in per.aliases) if (per.aliases[k] === 'Travel') per.aliases[k] = 'Commute'; per.aliases.Travel = 'Commute';
      if (per.subWords && per.subWords.Travel) { per.subWords.Commute = per.subWords.Travel; delete per.subWords.Travel; }
    }
    const fi = BUCKETS.findIndex(b => b.id === 'famtravel');
    if (fi >= 0) BUCKETS.splice(fi, 1, tv);
    else { const pi = BUCKETS.findIndex(b => b.id === 'personal'); BUCKETS.splice(pi < 0 ? 0 : pi + 1, 0, tv); }
    // entries
    const byId = new Map(entries.map(e => [e.id, e]));
    for (const [id, b, sub] of plan.moves) {
      const e = byId.get(id); if (!e) continue;
      snap.entries.push({ old: JSON.parse(JSON.stringify(e)), to: [b, sub] });
      e.bucket = b; e.sub = sub; enqueue({ op: 'upsert', id: e.id, entry: e });
    }
    // budgets, redirects, learned words and corrections follow
    settings.budgets = Object.assign({}, settings.budgets);
    if (settings.budgets.famtravel) { settings.budgets.travel = (settings.budgets.travel || 0) + settings.budgets.famtravel; delete settings.budgets.famtravel; }
    settings.redirects = Object.assign({}, settings.redirects);
    for (const k in settings.redirects) if (settings.redirects[k] === 'famtravel') settings.redirects[k] = 'travel';
    if (ft) settings.redirects.famtravel = 'travel';
    window.XT.setRedirects(settings.redirects);
    const remap = (b, sub) => b === 'famtravel' ? ['travel', ftSub(sub)] : b === 'personal' && sub === 'Travel' ? ['personal', 'Commute'] : [b, sub];
    for (const k in learn) { const [b, sub] = remap(learn[k].bucket, learn[k].sub); learn[k].bucket = b; learn[k].sub = sub; }
    settings.corrections = (settings.corrections || []).map(c => { const [b, sub] = remap(c.b, c.s); return Object.assign({}, c, { b, s: sub }); });
    try { localStorage.setItem('xt_undo117', JSON.stringify(snap)); } catch (_) {}
    settings.travel117 = 'moved';
    saveBuckets(); render(); sync(false);
  }
  function undoTravelPlan() {
    let snap = null; try { snap = JSON.parse(localStorage.getItem('xt_undo117')); } catch (_) {}
    if (!snap || !Array.isArray(snap.buckets)) return false;
    // 1.19: only Travel, Fam Travel and Personal go back to how they were; buckets, budgets and words you've added since stay
    const MOVED = ['famtravel', 'travel', 'personal'], was = id => snap.buckets.find(x => x.id === id);
    const out = [];
    for (const sb of snap.buckets) { if (MOVED.includes(sb.id)) out.push(sb); else { const c = bucketById(sb.id); if (c) out.push(c); } }
    for (const c of BUCKETS) if (!was(c.id) && c.id !== 'travel') out.push(c);
    const hadFt = !!was('famtravel'), perTravel = !!(was('personal') && was('personal').subs.includes('Travel'));
    const back = (b, sub) => b === 'travel' ? (hadFt ? ['famtravel', was('famtravel').subs.includes(sub) ? sub : 'Misc'] : ['personal', perTravel ? 'Travel' : null])
      : b === 'personal' && sub === 'Commute' && perTravel && !was('personal').subs.includes('Commute') ? ['personal', 'Travel'] : [b, sub];
    window.XT.setBuckets(out);
    settings.budgets = Object.assign({}, settings.budgets); delete settings.budgets.travel;
    for (const k of MOVED) { if (snap.budgets && snap.budgets[k] != null) settings.budgets[k] = snap.budgets[k]; }
    settings.redirects = Object.assign({}, settings.redirects);
    for (const k in settings.redirects) if (settings.redirects[k] === 'travel') { if (snap.redirects && snap.redirects[k]) settings.redirects[k] = snap.redirects[k]; else delete settings.redirects[k]; }
    if (!(snap.redirects && snap.redirects.famtravel)) delete settings.redirects.famtravel;
    window.XT.setRedirects(settings.redirects);
    for (const k in learn) { const o = snap.learn && snap.learn[k]; if (learn[k].bucket === 'travel' || (learn[k].bucket === 'personal' && learn[k].sub === 'Commute')) { const [b2, s2] = o ? [o.bucket, o.sub] : back(learn[k].bucket, learn[k].sub); learn[k].bucket = b2; learn[k].sub = s2; } }
    settings.corrections = (settings.corrections || []).map(c => { const [b2, s2] = back(c.b, c.s); return Object.assign({}, c, { b: b2, s: s2 }); });
    // put back what was moved, unless you've changed that entry since
    for (const m of snap.entries || []) { const e = entries.find(x => x.id === m.old.id); if (e && e.bucket === m.to[0] && (e.sub || null) === (m.to[1] || null)) { e.bucket = m.old.bucket; e.sub = m.old.sub; enqueue({ op: 'upsert', id: e.id, entry: e }); } }
    // anything logged into Travel or Commute since goes to the nearest old bucket
    for (const e of entries) {
      if (e.bucket === 'travel') { const ft = hadFt && e.trip && (tripById(e.trip) || {}).who === 'family'; e.bucket = ft ? 'famtravel' : 'personal'; e.sub = ft ? (was('famtravel').subs.includes(e.sub) ? e.sub : 'Misc') : (perTravel ? 'Travel' : null); enqueue({ op: 'upsert', id: e.id, entry: e }); }
      else if (e.bucket === 'personal' && e.sub === 'Commute' && perTravel && !was('personal').subs.includes('Commute')) { e.sub = 'Travel'; enqueue({ op: 'upsert', id: e.id, entry: e }); }
    }
    try { localStorage.removeItem('xt_undo117'); } catch (_) {}
    settings.travel117 = 'kept';
    saveBuckets(); render(); sync(false);
    return true;
  }
  function planLines(p) {
    const L = [];
    if (p.ft) L.push([`${esc(p.ftLabel)} becomes Travel`, p.fam ? `${p.fam} entr${p.fam === 1 ? 'y moves' : 'ies move'} with it` : 'nothing to move']);
    if (p.trip) L.push(['Trip spending from Personal', `${p.trip} entr${p.trip === 1 ? 'y moves' : 'ies move'} to Travel`]);
    if (p.long) L.push(['Flights, stays and visas from Personal', `${p.long} entr${p.long === 1 ? 'y moves' : 'ies move'} to Travel`]);
    if (p.perTravel) L.push(['Personal · Travel is renamed Commute', p.commute ? `${p.commute} cab and metro entr${p.commute === 1 ? 'y stays' : 'ies stay'} in Personal` : 'for cabs and the metro at home']);
    return L.map(([a, b]) => `<div class="field" style="flex-direction:column;align-items:flex-start;gap:2px"><span>${a}</span><span class="small muted">${b}</span></div>`).join('');
  }
  // 1.18: kept short, with a thank-you at the top. A phone that skipped 1.17 also gets 1.17's bucket question below it.
  // 1.19 first; what 1.18 brought shows too if you skipped it
  // 1.19.1 shows 1.19's lines again with its own, and thanks Aryan again
  // 1.20 first; 1.19.1's and 1.19's lines still show if you skipped them
  // 1.22 first; 1.21's lines still show (under "Also new") if you haven't seen them
  const WHATS_NEW_122 = [
    ['↺', 'Recently deleted', 'Deleted something by mistake? It waits 7 days in the bin next to Search. One tap brings it back.'],
    ['✓', 'Save and keep talking', 'Speak saves the moment you tap. Your next note is ready straight away.'],
    ['✕', 'A Home that listens', 'Swipe a card away, or tap “Remind me later”. Anything important comes back.'],
    ['⇄', 'Smarter with friends', '“Rahul paid for lunch” asks: a treat, a loan, or half each? “Settled with Rahul” goes the right way.'],
    ['¤', 'Your rate stays yours', 'Type your own exchange rate and Sterling keeps it, until you tap “Use today’s rate”.'],
    ['✓', 'Over 100 fixes', 'We went through every corner of Sterling and fixed over 100 small things.']
  ];
  const WHATS_NEW_121 = [
    ['⌂', 'A tidier Home', 'Earned, owed and your net balance at a glance. Anything that needs you sits right below.'],
    ['◔', 'Budgets that look ahead', 'See where the month is heading, not just where it’s been.'],
    ['↻', 'Bills, remembered', 'Say “Netflix 649 every month” once. Sterling reminds you, and one tap logs it.'],
    ['⇩', 'Any dates, as a PDF', 'Pick any dates in Activity, then export a tidy PDF summary or a spreadsheet.'],
    ['‹', 'Swipe back', 'Swipe in from the left edge to go back. Settings is on every tab now.']
  ];
  const WHATS_NEW_120 = [
    ['◉', 'Say it to Siri, save it in Sterling', '“Hey Siri, Sterling, Swiggy 450.” It’s waiting for you, already sorted, next time you open Sterling. Set it up in Settings → Siri.'],
    ['✈', 'Japan, Thailand, Dubai and 12 more', 'Sterling now knows the local rides, food and shops in 15 more countries, so your trip spending sorts itself.']
  ];
  const WHATS_NEW_1191 = [
    ['»', 'Faster sorting', 'Gemini gets ready the moment you tap Speak, so your entries sort sooner.'],
    ['✓', 'Google’s new keys work', 'Got a Gemini key that starts with “AQ.”? Paste it right into Sterling.']
  ];
  const WHATS_NEW_119 = [
    ['⇄', 'Card bills, EMIs and cash, handled', 'Sterling checks before counting them, so nothing gets counted twice.'],
    ['◎', 'Every entry keeps its own details', 'Say a few things at once, and each keeps its own place and money.'],
    ['✓', 'Smoother all round', 'Lots of small fixes across Sterling.']
  ];
  // a key kept in the sheet's script goes the long way round: on the phone, Gemini answers sooner
  const gemInSheet = () => !gemKey() && !!settings.aiOn && !!settings.sheetUrl;
  const WHATS_NEW = [
    ['+', 'Say a few things at once', '“Coffee 200 and cab 300” makes two entries.'],
    ['▦', 'Scan up to 10 bills in one go', ''],
    ['¤', 'The right money, abroad too', 'Sterling asks which money you meant.']
  ];
  function openWhatsNew() {
    const p = settings.seen117 ? null : travelPlan();
    layer = { kind: 'whatsnew', plan: !!p };
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><span style="width:44px"></span><h1 style="font-size:17px">What's new</h1>${p ? '<span style="width:44px"></span>' : `<button class="iconbtn" data-act="wnok" aria-label="Close">${ICON.x}</button>`}</div>
      ${settings.seen118 && settings.seen1191 && settings.seen121 && settings.seen122 ? '' : `<div class="card" id="wnThanks" style="padding:14px 16px;background:#111A24;border-color:#2C3E52;color:#CFE3F7;font-size:14px;line-height:1.5">Thank you, <b style="color:#fff">Aryan</b>, for trying Sterling early and helping make it better.</div>`}
      ${(() => { const row = ([i, t, d]) => `<div class="field" style="align-items:${d ? 'flex-start' : 'center'};gap:12px"><span style="width:26px;text-align:center;font-size:17px;color:#9CC3E8">${i}</span><span style="flex:1"><span style="display:block;color:var(--bright)">${t}</span>${d ? `<span class="small muted" style="display:block;margin-top:2px;line-height:1.45">${d}</span>` : ''}</span></div>`;
        const now = settings.seen122 ? [] : WHATS_NEW_122, missed = (settings.seen121 ? [] : WHATS_NEW_121).concat(settings.seen120 ? [] : WHATS_NEW_120).concat(settings.seen1191 ? (settings.seen119 ? [] : WHATS_NEW_119) : WHATS_NEW_1191.concat(WHATS_NEW_119)).concat(settings.seen118 ? [] : WHATS_NEW);
        return (now.length ? `<div class="list">${now.map(row).join('')}</div>` : '') + (missed.length ? `${now.length ? '<div class="cap" id="wnMissed" style="margin-bottom:-6px">Also new since you last opened Sterling</div>' : ''}<div class="list">${missed.map(row).join('')}</div>` : ''); })()}
      ${gemInSheet() ? `<div class="card" id="wnGem" style="padding:14px 16px"><div style="font-weight:600;color:var(--bright)">Make Gemini even faster</div>
        <div class="small muted" style="margin-top:4px;line-height:1.5">Your Gemini key lives in your Google Sheet. Move it to this phone and Gemini answers up to 3 seconds sooner. It takes a minute:</div>
        <div class="small" style="margin-top:8px;line-height:1.6">1. Open AI Studio and copy your key (or create a new one).<br>2. Paste it in Settings → Gemini.<br>No need to disconnect anything first.</div>
        <button class="btn ghost" data-act="wngem" style="margin-top:12px;min-height:42px;font-size:14px">Move my key</button></div>` : ''}
      ${scriptOld() ? `<div class="card" id="wnScript" style="padding:14px 16px"><div style="font-weight:600;color:var(--bright)">Optional: update your sheet script</div>
        <div class="small muted" style="margin-top:4px;line-height:1.5">${scriptGains()} About 3 minutes, on a laptop.</div>
        <div class="small muted" style="margin-top:4px;line-height:1.5">${SCRIPT_SKIP_TXT()}</div>
        <div class="row" style="gap:8px;margin-top:12px"><button class="btn ghost" data-act="scripthelp" data-from="whatsnew" style="flex:1;min-height:42px;font-size:14px">Show me how</button><button class="btn ghost" data-act="wnskip" style="flex:1;min-height:42px;font-size:14px">Skip</button></div></div>` : ''}
      ${p ? `<div class="cap">Your buckets</div>
        <div class="small muted" style="line-height:1.5;margin-top:-6px">New phones now start with one Travel bucket. Here is what would change on yours:</div>
        <div class="list">${planLines(p)}</div>
        <div class="small muted" style="line-height:1.5">Totals and budgets stay the same${p.ft && (settings.budgets || {}).famtravel ? `, and your ${esc(p.ftLabel)} budget moves to Travel` : ''}. You can undo this in Settings → Buckets.</div>
        <button class="btn" data-act="wnmove">Update my buckets</button>
        <button class="btn ghost" data-act="wnkeep">Keep them as they are</button>`
      : `<button class="btn" data-act="wnok">Got it</button>`}
    </div>`;
  }
  /* ================= 1.18: updating your sheet script ================= */
  // Each sheet has its own copy of the script, and only its owner can update it, in Google's editor on a laptop.
  // While yours is older than the app, Sterling offers the latest script from this site, the steps, and a link
  // for the laptop (update/, a public page with a Copy button). It never sees or shares your sheet link there.
  // 1.19.1: the 1.19 script helps Siri. 1.19.2: the 1.20 one shows the laptop dashboard in your own money and time zone,
  // so it's only asked for where that differs from the rupees and India time a sheet starts with. Either way the app works the same.
  const notIndia = () => HOME() !== 'INR' || !!(settings.homeTz && !/^Asia\/(Kolkata|Calcutta)$/.test(settings.homeTz));
  const scriptWant = () => 120; // 1.20: what Siri needs, wherever you live
  const siriScriptOld = () => !!(settings.sheetUrl && (settings.scriptV || 0) < 120);
  const SCRIPT_SRC = new URL('google-sheet/Code.gs', location.href).href;
  const SCRIPT_PAGE = new URL('update/', location.href).href;
  const SCRIPT_HOW = `<button class="btn ghost" data-act="scripthelp" data-from="scan" style="margin-top:10px;min-height:40px;font-size:14px">Show me how</button>`;
  const scriptOld = () => !!(settings.sheetUrl && settings.scriptSeen && (settings.scriptV || 0) < scriptWant());
  // why you might update, in plain words (the 1.19 script is all about Siri; a pre-1.18 one also misses the Buckets tab)
  const dashGain = () => notIndia() && (settings.scriptV || 0) < 120;
  const scriptGains = () => ((settings.scriptV || 0) < 120 ? 'It lets <b style="color:var(--text)">Siri</b> hand what you say to Sterling: tell Siri, then check and save it here.' : '')
    + (dashGain() ? ' Your' + ' laptop dashboard will show amounts in <b style="color:var(--text)">' + esc(HOME()) + '</b> and use your own time zone, instead of rupees and India time.' : '')
    + ((settings.scriptV || 0) < 118 ? ' It also adds a <b style="color:var(--text)">Buckets tab</b> to your sheet' + (!gemKey() && settings.aiOn ? ', and helps Gemini with notes that list several things and with bills from abroad' : '') + '.' : '');
  const SCRIPT_SKIP_TXT = () => dashGain() ? 'Don’t plan to use Siri or the laptop dashboard? Skip it. Everything else works the same either way.' : 'Don’t plan to use Siri with Sterling? Skip it. Everything else works the same either way.';
  const onIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const onAndroid = () => /Android/i.test(navigator.userAgent);
  let scriptText = null, scriptGet = null, scriptCopied = false, scriptFailed = false;
  function fetchScript() {
    if (scriptText) return Promise.resolve(scriptText);
    // offline, the app's worker answers with the app's own page: only the real script is ever copied
    if (!scriptGet) scriptFailed = false, scriptGet = fetch(SCRIPT_SRC, { cache: 'no-cache' }).then(r => r.ok ? r.text() : Promise.reject(new Error('http')))
      .then(t => { const m = /var SCRIPT_V = (\d+)/.exec(t); if (!m || Number(m[1]) < scriptWant() || !/function doPost/.test(t)) throw new Error('not the script'); scriptText = t; scriptFailed = false; return t; })
      .catch(e => { scriptGet = null; scriptFailed = true; throw e; });
    return scriptGet;
  }
  function openScriptHelp(from) {
    const ios = onIOS(), android = !ios && onAndroid();
    if (from !== undefined) {
      scriptCopied = false; layer = { kind: 'script', from: from === 'settings' ? { kind: 'settings', sec: 'sheet' } : null };
      // fetched once as the screen opens (again only on Try again), so the copy can happen inside the tap
      if (!scriptText && !scriptGet && !android) fetchScript().then(() => openScriptHelp(), () => openScriptHelp());
    } else if (!layer || layer.kind !== 'script') return;
    if (settings.sheetUrl && (settings.scriptV || 0) >= scriptWant()) {
      $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
        <div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Update your sheet script</h1><span style="width:44px"></span></div>
        <div class="card" id="scriptDone" style="text-align:center;padding:26px 18px"><div style="font-size:30px;color:var(--good)">✓</div>
          <div style="font-weight:600;color:var(--bright);margin-top:6px;font-size:16px">Your sheet script is up to date</div>
          <div class="small muted" style="margin-top:6px;line-height:1.55">Siri, the Buckets tab and the laptop dashboard are all up to date. Nothing else to do.</div></div>
        <button class="btn" data-act="close">Done</button></div>`;
      return;
    }
    const copyBtn = scriptText ? `<button class="btn${scriptCopied ? ' ghost' : ''}" id="scriptCopy" data-act="scriptcopy" style="margin-top:10px;min-height:44px;font-size:15px">${scriptCopied ? '✓ Copied' : 'Copy the script'}</button>`
      : scriptFailed ? `<button class="btn ghost" id="scriptCopy" data-act="scriptretry" style="margin-top:10px;min-height:44px;font-size:15px">Couldn’t get the script · Try again</button>`
      : `<button class="btn" id="scriptCopy" disabled style="margin-top:10px;min-height:44px;font-size:15px;opacity:.55">Getting the script…</button>`;
    const sendBtn = `<button class="btn${android ? '' : ' ghost'}" id="scriptSend" data-act="scriptsend" style="margin-top:${android ? 10 : 8}px;min-height:44px;font-size:15px">Send to my laptop</button>`;
    const step1 = android ? `${sendBtn}<div class="small muted" style="margin-top:8px;line-height:1.5">Send yourself a link. On your laptop it opens a page with a Copy button.</div>`
      : ios ? `${copyBtn}${sendBtn}<div class="small muted" style="margin-top:8px;line-height:1.5">A Mac with the same Apple ID can paste what you copy here. For any other laptop, send the link and copy it there.</div>`
      : `${copyBtn}<div class="small muted" style="margin-top:8px;line-height:1.5">On another computer? Open <b>${esc(SCRIPT_PAGE.replace(/^https?:\/\//, ''))}</b> there.</div>`;
    const there = ios || android ? 'On the laptop, open' : 'Open';
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="close" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Update your sheet script</h1><span style="width:44px"></span></div>
      <div class="small muted" style="line-height:1.55">Your sheet keeps working as it is. ${scriptGains()} About 3 minutes, on a laptop.</div>
      <div class="card col" style="gap:18px">
        ${stepHtml(1, 'Get the new script', step1)}
        ${stepHtml(2, 'Open your sheet’s script', `${there} your Sterling sheet, then <b>Extensions → Apps Script</b>.`)}
        ${stepHtml(3, 'Paste it in', 'Click into the code, select everything (Ctrl+A, or ⌘A on a Mac), paste, then <b>Save</b>.')}
        ${stepHtml(4, 'Make it live', '<b>Deploy → Manage deployments</b> → ✎ → Version: <b>New version</b> → <b>Deploy</b>.<div class="small" style="color:var(--warn);margin-top:6px;line-height:1.45">Not “New deployment”: that would change your sheet link.</div>')}
      </div>
      <div class="small muted" style="text-align:center;line-height:1.5">When you open Sterling again, it checks by itself.</div>
    </div>`;
  }
  function maybeWhatsNew() {
    if ((settings.seen117 && settings.seen118 && settings.seen119 && settings.seen1191 && settings.seen120 && settings.seen121 && settings.seen122) || !settings.setupDone || layer) return;
    openWhatsNew();
  }

  /* ================= first-run setup ================= */
  let setup = null;
  function openSetup() {
    if (!setup) setup = { step: 0, name: '', family: [], sources: ['Salary'], plan: 'starter', safety: 'remind', country: guessCountry() };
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
      <div class="col" style="gap:4px;align-items:center;margin-top:4px"><div class="small muted">Already use Sterling?</div>
        <label class="link" style="cursor:pointer">Restore from a backup file<input type="file" id="restore" accept=".json,application/json" style="display:none"></label>
        <button class="link" data-act="su_restore">Restore from your Google Sheet</button></div>`;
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
      const off = s.skip || [];
      const mine = x => `<b style="color:var(--bright)">${esc(x)}</b>`;
      const subLine = b => b.id === 'family' ? s.family.map(mine).concat(['Health insurance', 'Others']).join(', ') : b.subs.slice(0, 5).join(', ') + (b.subs.length > 5 ? '…' : '');
      const rows = starter.map(b => {
        const on = !off.includes(b.id); const fixed = b.id === 'misc';
        return `<button class="item" ${fixed ? 'disabled' : `data-act="su_skip" data-b="${esc(b.id)}"`} role="checkbox" aria-checked="${on}" aria-label="${esc(b.label)}" style="align-items:flex-start;padding:12px 14px;opacity:${on ? 1 : .5}">
          <span class="tick" style="margin-top:2px;background:${on ? 'var(--plat)' : 'none'};border-color:${on ? 'var(--plat)' : '#4A4E55'}">${on ? ICON.check : ''}</span>
          <span class="grow" style="white-space:normal"><span class="row" style="gap:8px;font-size:15px;font-weight:600;color:var(--bright)"><span class="dot" style="background:${b.color}"></span>${esc(b.label)}${fixed ? '<span class="small muted" style="font-weight:400">· always on</span>' : ''}</span>
          <span class="small muted" style="display:block;margin-top:3px;line-height:1.45">${fixed ? 'Anything that fits nowhere else' : subLine(b)}</span></span></button>`;
      }).join('');
      const income = `<div class="item" style="align-items:flex-start;padding:12px 14px"><span class="tick" style="margin-top:2px;background:var(--plat);border-color:var(--plat)">${ICON.check}</span><span class="grow" style="white-space:normal"><span class="row" style="gap:8px;font-size:15px;font-weight:600;color:var(--bright)"><span class="dot" style="background:var(--good)"></span>Income<span class="small muted" style="font-weight:400">· always on</span></span><span class="small muted" style="display:block;margin-top:3px;line-height:1.45">${s.sources.length ? s.sources.map(mine).join(', ') : 'None yet. Add them any time in Settings'}</span></span></div>`;
      body = `
      <h1>Pick your buckets</h1>
      <p class="muted" style="margin:0;line-height:1.5">${s.family.length ? 'Built from your answers: <b style="color:var(--bright)">your people</b> and income are in bold. ' : ''}Untick anything you don’t need. You can change all of it later in Settings.</p>
      <div class="seg"><button class="${s.plan === 'starter' ? 'on' : ''}" data-act="su_plan" data-p="starter">Starter set</button><button class="${s.plan === 'blank' ? 'on' : ''}" data-act="su_plan" data-p="blank">Start blank</button></div>
      ${s.plan === 'starter' ? `<div class="list">${rows}${income}</div>` : '<div class="card small muted" style="line-height:1.55">Just Income and a Misc bucket. Build your own in Settings. Sterling learns your words as you fix entries.</div>'}`;
    }
    if (s.step === 4) {
      const card = (k, title, sub, tag) => `<button data-act="su_safety" data-p="${k}" class="card" style="text-align:left;width:100%;border:${s.safety === k ? '1.5px solid var(--plat)' : '1px solid var(--line)'}"><div class="between"><span style="font-weight:600;font-size:15px;color:var(--bright)">${title}${tag ? ` <span class="pill" style="font-size:11px;padding:2px 8px;margin-left:6px;color:var(--good);border-color:#23402F">${tag}</span>` : ''}</span>${s.safety === k ? `<span style="color:var(--plat)">${ICON.check}</span>` : ''}</div><div class="small muted" style="margin-top:6px;line-height:1.5">${sub}</div></button>`;
      body = `
      <h1>Keep your data safe</h1>
      <p class="muted" style="margin:0;line-height:1.5">Sterling keeps your entries on this phone. Pick how you’d like them backed up. You can change this later in Settings.</p>
      ${card('remind', 'Back up to iCloud Drive', 'On days you log something, a card on Home asks you to back up. One tap saves a file to iCloud Drive. No Google account needed.', 'Recommended')}
      ${card('sheet', 'Also keep a Google Sheet copy', 'An automatic live copy plus a dashboard on your laptop. About 3 minutes, easiest on a laptop.')}
      ${card('skip', 'Decide later', 'Sterling still reminds you on days you log something. Change it any time in Settings › Backup.')}`;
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
    if (/^Europe\//.test(z)) { // 1.22: the country for the city when Sterling knows it, else a euro country (there's no 'Europe' entry any more)
      const eu = { Paris: 'fr', Berlin: 'de', Busingen: 'de', Rome: 'it', Madrid: 'es', Amsterdam: 'nl', Brussels: 'be', Vienna: 'at', Dublin: 'ie', Lisbon: 'pt', Athens: 'gr', Helsinki: 'fi', Luxembourg: 'lu', Bratislava: 'sk', Ljubljana: 'si', Tallinn: 'ee', Riga: 'lv', Vilnius: 'lt', Malta: 'mt', Monaco: 'mc', Zagreb: 'hr', Podgorica: 'me', Andorra: 'ad', San_Marino: 'sm', Vatican: 'va', Warsaw: 'pl', Prague: 'cz', Budapest: 'hu', Stockholm: 'se', Oslo: 'no', Copenhagen: 'dk', Bucharest: 'ro', Sofia: 'bg', Belgrade: 'rs', Kyiv: 'ua', Kiev: 'ua', Istanbul: 'tr', Moscow: 'ru', Minsk: 'by', Chisinau: 'md', Tirane: 'al', Sarajevo: 'ba', Skopje: 'mk', Vaduz: 'li' };
      const id = eu[z.slice(7)]; return id && countryById(id) ? id : 'de';
    }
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
    { const c = countryById(s.country) || COUNTRIES[0]; settings.homeCountry = c[0]; settings.home = c[2]; settings.homePack = c[3] || 'in'; settings.homeTz = tz(); homeRates(); fetchRates(); }
    settings.incomeSources = s.sources.slice();
    const list = s.plan === 'starter' ? window.XT.STARTER_BUCKETS(s.family).filter(b => b.id === 'misc' || !(s.skip || []).includes(b.id)) : [{ id: 'misc', label: 'Misc', color: '#7D828A', subs: [] }];
    window.XT.setBuckets(list);
    settings.backupMode = s.safety; settings.setupDone = true; settings.seen117 = true; settings.seen118 = true; settings.seen119 = true; settings.seen1191 = true; settings.seen120 = true; settings.seen121 = true; settings.seen122 = true; settings.seen119past = true; saveBuckets();
    setup = null; closeLayer(); render();
    if (s.safety === 'sheet') { openSheetGuide('setup'); return; }
    toast('You’re set. Tap the mic to log your first one.');
  }
  // 1.22: a phone set up by restoring is up to date too: no old What's new, and the Travel answer comes along
  function seenAll(travel) {
    settings.seen117 = true; settings.seen118 = true; settings.seen119 = true; settings.seen1191 = true; settings.seen120 = true; settings.seen121 = true; settings.seen122 = true; settings.seen119past = true;
    if (travel === 'kept' || travel === 'moved') settings.travel117 = travel;
  }

  /* ================= sheet guide + backup reminders ================= */
  const TEMPLATE_COPY_URL = 'https://docs.google.com/spreadsheets/d/1naXWpT-tIA_qCiO2g1zFe3HMkM6GFQsmF6EgsISD6ck/copy';
  function openSheetGuide(from) {
    layer = { kind: 'sheetguide', from: from || 'settings' };
    $('#layer').innerHTML = `<div class="overlay" style="gap:14px">
      <div class="between"><button class="iconbtn" data-act="guide_done" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Make your Sheet</h1><span style="width:44px"></span></div>
      <p class="muted" style="margin:0;line-height:1.5">Your own private Google Sheet keeps a live backup of everything and gives you a dashboard on any device. It takes about 3 minutes and is <b>easiest on a laptop</b>.</p>
      ${sheetSteps('guideUrl', 'guide_connect')}
      <button class="btn ghost" data-act="guide_done">I’ll do this later</button>
    </div>`;
  }
  async function connectSheet(url, btn, input, hold) {
    url = (url || '').trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { fieldError(input || null, 'That doesn’t look like the Web app link. It starts with script.google.com'); return false; }
    busy(btn, 'Testing…');
    const ok = await testUrl(url);
    if (!ok) { busyDone(btn, null, 'Couldn’t reach your sheet. Check the link, and that access is “Anyone”.'); return false; }
    if (hold) busy(btn, hold); else busyDone(btn); // 1.22: a restore keeps the button busy until the entries are in
    if (settings.sheetUrl !== url) try { localStorage.removeItem('xt_seen'); } catch (_) {}
    settings.sheetUrl = url; settings.ctxAt = 0; settings.setupAt = 0;
    for (const e of entries) enqueue({ op: 'upsert', id: e.id, entry: e, fill: true }, true);
    persist(); await sync(false); if (!hold) snack('Connected to your sheet');
    return true;
  }
  const DAY = 864e5;
  const whenLabel = t => { const d = ymd(new Date(t)); const time = new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); return d === todayYmd() ? 'Today, ' + time : dayLabel(d) + (d.slice(0, 4) === todayYmd().slice(0, 4) ? '' : ' ' + d.slice(0, 4)); };
  function backupSummary() {
    const d = backupDue();
    const last = settings.lastBackup ? (ymd(new Date(settings.lastBackup)) === todayYmd() ? 'Backed up today' : 'Last backup ' + dayLabel(ymd(new Date(settings.lastBackup))).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /, '')) : 'Not backed up yet';
    if (settings.sheetUrl) { const st = sheetStuck(); return st ? `<span style="color:var(--warn)">Google Sheet · ${esc(sheetStuckLine(st).replace('Your Google Sheet hasn’t updated', 'not updated'))}</span>` : 'Google Sheet · up to date'; } // 1.22: the sheet is your main copy
    return d && d.late ? `<span style="color:var(--warn)">${esc(last)}</span>` : esc(last);
  }
  // 1.22: with your Google Sheet connected, the file is an extra copy: Off or Monthly (an earlier Daily/Weekly turns itself off)
  const backupRemind = () => settings.sheetUrl ? (settings.backupRemind === 'monthly' ? 'monthly' : 'off') : (settings.backupRemind === 'monthly' ? 'weekly' : settings.backupRemind || 'daily');
  // null = nothing to ask; otherwise how many entries aren't in a backup file yet and since when
  function backupDue() {
    const mode = backupRemind(); const n = (settings.unbacked || []).length;
    if (mode === 'off' || !n || !entries.length) return null;
    const now = Date.now(); const last = settings.lastBackup || 0;
    // calendar days, so the 13th to the 22nd reads as 9 days
    const days = Math.round((fromYmd(todayYmd()) - fromYmd(ymd(new Date(last || settings.unbackedSince || now)))) / DAY);
    if (mode === 'daily' && last && days === 0) return null;
    if (mode === 'weekly' && days < 7) return null;
    if (mode === 'monthly') { if (last && ymd(new Date(last)).slice(0, 7) === todayYmd().slice(0, 7)) return null; return { n, days, late: false, never: !last, file: true }; }
    return { n, days, late: days >= 7, never: !last };
  }
  const DOC_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/></svg>';
  function backupCard() {
    const d = backupDue(); if (!d) return '';
    const n = `${d.n} ${d.n === 1 ? 'entry' : 'entries'}`;
    // the monthly extra file, if you asked for it with a Google Sheet: an everyday card
    if (d.file) return nyCard({ key: 'file:' + todayYmd().slice(0, 7), cls: 'grey', extra: 'bk due', ic: DOC_ICON, title: 'Save this month’s extra copy', sub: `${n} changed · saves to iCloud Drive`, go: 'Save a file', act: 'backup' });
    if (d.late) return nyCard({ key: backupKey(), cls: 'amber', extra: 'bk late', ic: `<span style="color:var(--warn)">${DOC_ICON}</span>`, title: d.never ? 'Not backed up yet' : `${d.days} days not backed up`, sub: `${n} live only on this phone`, go: 'Back up', act: 'backup' });
    return nyCard({ key: backupKey(), cls: 'blue', extra: 'bk due', ic: `<span style="color:#9CC3E8">${DOC_ICON}</span>`, title: 'Back up today', sub: `${d.n} new ${d.n === 1 ? 'entry' : 'entries'} · saves to iCloud Drive`, go: 'Back up', act: 'backup' });
  }

  /* ================= sync ================= */
  /* ================= 1.22: Needs you ================= */
  // Every card: ✕ (or a swipe left) takes it off Home in one tap, with Undo; "Remind me later" brings it back tomorrow, in 3 or in 7 days.
  // Critical ones (no backup / Google Sheet stuck / Siri notes) come back after 14 days if still not done, and stay where they
  // belong meanwhile (Settings → Backup, with a dot; Speak). Everyday ones stay off Home for the rest of this month.
  // settings.nyHide = { card key: until (ms) }
  // 1.22.1: a card's key names the very thing it's about (this backup, this stuck spell, this typed rate), so removing
  // one card never hides the next one; "a|b" is a card about several things, hidden only while all of them are
  const NY_CRIT = ['sheet:', 'backup:'];
  const nyCrit = k => String(k).split('|').every(x => NY_CRIT.some(p => x.startsWith(p)));
  function nyHidden(k) { const h = settings.nyHide || {}, now = Date.now(); return String(k).split('|').every(x => h[x] > now); }
  // keys from 1.22 that hid every card of a kind ("siri", "sheet", "backup") go too
  function nyTidy() { const h = settings.nyHide || {}, now = Date.now(); let ch = false; for (const k of Object.keys(h)) if (!(h[k] > now) || ['siri', 'sheet', 'backup', 'file', 'past'].includes(k)) { delete h[k]; ch = true; } return ch; }
  const backupKey = () => 'backup:' + (settings.lastBackup || settings.unbackedSince || 0);
  const sheetKey = st => 'sheet:' + (st && st.oldest || 0);
  const nyDayAhead = n => { const d = fromYmd(todayYmd()); d.setDate(d.getDate() + n); return +d; };
  const nyMonthEnd = () => +fromYmd(shiftMonth(todayYmd().slice(0, 7), 1) + '-01');
  function nyWhere(k) {
    if (k.startsWith('bill:')) return 'It’s still on your bills.';
    if (k.startsWith('siri:')) return 'It’s still in Settings → Siri.';
    if (k.startsWith('sheet:') || k.startsWith('backup:') || k.startsWith('file:')) return 'It’s still in Settings → Backup.';
    if (k.startsWith('recap:')) return 'It’s still in Stats.';
    if (k.startsWith('rate:')) return 'It’s still in Settings → Money & travel.';
    return '';
  }
  function nyHide(k, until, msg) {
    const h = settings.nyHide = Object.assign({}, settings.nyHide), ks = String(k).split('|'), prev = ks.map(x => h[x]);
    ks.forEach(x => { h[x] = until; }); persist();
    const el = document.querySelector(`.nyc[data-card="${CSS.escape(k)}"]`);
    const done = () => { render(); setUndo(() => { const g = settings.nyHide = Object.assign({}, settings.nyHide); ks.forEach((x, i) => { if (prev[i]) g[x] = prev[i]; else delete g[x]; }); }); undoSpot = null; snack(msg, 'undo'); };
    if (el) { el.classList.add('gone'); setTimeout(done, 220); } else done();
  }
  function nyDismiss(k) {
    if (String(k).startsWith('siri:')) { siriDelete(String(k).slice(5)); return; } // 1.22.1: ✕ on a Siri note deletes that note
    const w = nyWhere(k);
    if (nyCrit(k)) nyHide(k, Date.now() + 14 * 864e5, `Removed from Home. Back in 14 days if it’s still not done.${w ? ' ' + w : ''}`);
    else nyHide(k, nyMonthEnd(), `Removed from Home for this month.${w ? ' ' + w : ''}`);
  }
  function nyLater(k) {
    const w = nyWhere(k);
    showSheet(`<div class="grab"></div><h1 style="font-size:18px;text-align:center">Remind me later</h1>${w ? `<div class="small muted" style="text-align:center">${w}</div>` : ''}
      <div class="list">${[[1, 'Tomorrow', 'tomorrow'], [3, 'In 3 days', 'in 3 days'], [7, 'In 7 days', 'in 7 days']].map(([n, t, say]) => `<button class="item" data-act="nylaterok" data-k="${esc(k)}" data-n="${n}" data-say="${say}" style="padding:14px 16px"><span class="grow" style="font-size:15px">${t}</span></button>`).join('')}</div>
      <button class="btn ghost" data-act="closepicker">Cancel</button>`);
  }
  // o: { key, cls: blue|amber|grey, ic, title, sub, go, act, data: {…}, id, extra }
  function nyCard(o) {
    if (nyHidden(o.key)) return '';
    const data = Object.entries(o.data || {}).map(([k, v]) => ` data-${k}="${esc(String(v))}"`).join('');
    return `<div class="nyc ${o.cls}${o.extra ? ' ' + o.extra : ''}" data-card="${esc(o.key)}"${o.id ? ` id="${o.id}"` : ''}><div class="top"><span class="ic" aria-hidden="true">${o.ic}</span><span class="grow"><b>${o.title}</b>${o.sub ? `<span class="s">${o.sub}</span>` : ''}</span><button class="x" data-act="nyx" data-k="${esc(o.key)}" aria-label="Remove from Home">✕</button></div>
      <div class="acts"><button class="go" data-act="${o.act}"${data}>${o.go}</button><button class="later" data-act="nylater" data-k="${esc(o.key)}">Remind me later</button></div></div>`;
  }
  // swipe a card left: the same as ✕
  { let drag = null;
    document.addEventListener('pointerdown', e => { const c = e.target.closest && e.target.closest('.nyc'); if (!c || e.target.closest('button') || !c.dataset.card) return; drag = { c, x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId }; });
    document.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; } if (dx < -10) { drag.on = true; drag.c.classList.add('drag'); } else return; }
      drag.dx = Math.min(0, dx); drag.c.style.transform = `translateX(${drag.dx}px)`; drag.c.style.opacity = String(Math.max(.2, 1 + drag.dx / 300));
    });
    const up = () => { if (!drag) return; const { c, dx, on } = drag; drag = null; if (!on) return; c.classList.remove('drag'); c.style.transform = ''; c.style.opacity = ''; if (dx < -90) nyDismiss(c.dataset.card); };
    document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  }
  const SYNC_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4M6 21v-4h4"/></svg>';
  // the Google Sheet is stuck: changes have waited 3 hours or more
  function sheetStuck() {
    if (!settings.sheetUrl) return null;
    const w = queue.filter(o => !o.fill); if (!w.length) return null;
    const oldest = Math.min(...w.map(o => o.at || Date.now()));
    if (Date.now() - oldest < 3 * 3600e3) return null;
    return { n: w.length, since: settings.lastSync || 0, oldest };
  }
  function sheetStuckLine(st) {
    if (!st.since) return 'Your Google Sheet hasn’t updated yet';
    const d = ymd(new Date(st.since)), t = todayYmd();
    const when = d === t ? 'this morning' : daysBetween(d, t) === 1 ? 'yesterday' : daysBetween(d, t) < 7 ? dayLabel(d).split(',')[0] : dayLabel(d).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /, '');
    return `Your Google Sheet hasn’t updated since ${when}`;
  }
  function sheetCard() {
    const st = sheetStuck(); if (!st) return '';
    return nyCard({ key: sheetKey(st), cls: 'amber', ic: SYNC_ICON, title: sheetStuckLine(st), sub: `${plural(st.n, 'change', 'changes')} waiting to go to the sheet`, go: syncLabel('Sync now'), act: 'sync', data: { def: 'Sync now' }, id: 'sheetStuck' });
  }
  // something critical is off Home for now: Settings → Backup gets an amber dot
  // 1.22 (the owner's call): a rate you typed a week ago: an everyday card, one tap back to today's rate
  function rateCard() {
    const c = oldRates()[0]; if (!c) return '';
    const live = (settings.ratesLive || {})[c];
    return nyCard({ key: 'rate:' + c + ':' + (myRate(c).at || 0), cls: 'grey', ic: '<span style="font-size:16px;color:#C9CDD2">⇄</span>', title: `Your ${esc(c)} rate is a week old`, sub: `Use today’s rate? You typed ${esc(curSym(HOME()))}${myRate(c).rate}${live > 0 ? ` · today’s is ${esc(curSym(HOME()))}${live}` : ''}`, go: 'Use today’s rate', act: 'ratetoday', data: { c }, id: 'rateCard' });
  }
  const backupHiddenDot = () => (nyHidden(backupKey()) && !!backupDue()) || (!!sheetStuck() && nyHidden(sheetKey(sheetStuck())));

  function enqueue(op, resend) {
    const was = queue.find(o => o.id === op.id);
    queue = queue.filter(o => o.id !== op.id);
    if (!op.at) op.at = was && was.at ? was.at : Date.now(); // 1.22: how long it has been waiting
    queue.push(op);
    if (!resend) markChanged(op.id);
  }
  // entries changed since the last backup file (for the daily backup card)
  function markChanged(id) {
    const u = settings.unbacked || (settings.unbacked = []);
    if (!u.includes(id)) u.push(id); if (u.length > 5000) u.splice(0, u.length - 5000);
    if (!settings.unbackedSince) settings.unbackedSince = Date.now();
  }
  const toRow = window.XT.toRow;
  // 1.22: text that starts like a formula (= + - @) stays text in the sheet's Log tab, as the Buckets tab already does (Sheets doesn't show the ')
  const sheetRow = e => toRow(e).map((x, i) => i > 0 && typeof x === 'string' && /^[=+\-@]/.test(x) ? "'" + x : x);
  let syncing = false;
  let restoring = false, lastPull = null; // 1.22: a restore from the sheet waits for a pull that really answered
  async function post(body) {
    const res = await fetch(settings.sheetUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    const j = await res.json(); if (!j.ok) throw new Error(j.error || 'Sheet said no'); return j;
  }
  function shareCtx() {
    // what the Siri shortcut needs to understand you the same way the app does
    let lr = Object.entries(learn).sort((a, b) => b[1].at - a[1].at).slice(0, 150);
    return { setupAt: settings.setupAt || 0, buckets: BUCKETS, budgets: settings.budgets || {}, monthBudget: settings.monthBudget || null, bills: billsAll(), billSkips: settings.billSkips || {}, name: settings.name || '', learn: Object.fromEntries(lr), people: people().slice(0, 100), incomeSources: settings.incomeSources, usdRate: settings.usdRate || 85, home: HOME(), homeCountry: settings.homeCountry, homePack: settings.homePack, rates: sheetRates(), redirects: settings.redirects || {}, trips: (settings.trips || []).slice(-30), tripsGone: (settings.tripsGone || []).slice(-100), trip: settings.trip || null, tz: tz(), flowAns: settings.flowAns || {}, homeTz: settings.homeTz || '', travel117: settings.travel117 || null , bin: binShare(), binGone: settings.binGone || {} }; // 1.19.2: the sheet keeps your home's clock, even on a trip
  }
  // 1.18: tabs your sheet keeps from the app (Buckets for now). Your sheet script writes only tabs it made itself.
  function sheetViews() {
    const learned = Object.entries(learn);
    const rows = [['Bucket', 'Colour', 'Sub-buckets', 'Monthly budget', 'Your words', 'Learned from your fixes']];
    for (const b of BUCKETS) {
      const mine = [b.words, ...(b.subs || []).map(x => b.subWords && b.subWords[x] ? `${x}: ${b.subWords[x]}` : '')].filter(Boolean).join(' · ');
      const fixes = learned.filter(([, v]) => v && v.bucket === b.id).sort((x, y) => (y[1].at || 0) - (x[1].at || 0)).slice(0, 60).map(([w, v]) => v.sub ? `${w} (${v.sub})` : w).join(', ');
      const bud = (settings.budgets || {})[b.id];
      rows.push([b.label, b.color || '', (b.subs || []).join(', '), bud > 0 ? money(bud) : '', mine, fixes]);
    }
    const mb = settings.monthBudget && settings.monthBudget.amount > 0 ? ` Your monthly budget: ${money(settings.monthBudget.amount)}.` : '';
    // 1.22: Recently deleted, as a tab of its own (your entries tab only has what's live)
    const bl = binList().slice().sort((a, b) => b.at - a.at).slice(0, 200);
    const fmt = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const drows = [['Deleted on', 'Date', 'What', 'Amount', 'Bucket', 'Gone for good on']].concat(bl.map(b => { const e = b.e[0]; return [fmt(b.at), e.date, binTitle(e) + (b.e.length > 1 ? ' (with its split)' : ''), e.amount, bucketInfo(e.bucket).label + (e.sub ? ' · ' + e.sub : ''), fmt(b.at + BIN_MS)]; }));
    return { Buckets: { rows, swatch: 1, widths: [150, 64, 260, 120, 320, 320], note: `From Sterling.${mb} Change your buckets in the app: this tab is rewritten when they change.` },
      'Recently deleted': { rows: drows, widths: [100, 100, 240, 100, 200, 130], note: bl.length ? 'From Sterling. Restore or delete these in the app: Activity → the bin next to Search. Each is gone for good after 7 days.' : 'Nothing deleted in the last 7 days.' } };
  }
  // 1.18: the few rates a Siri entry on your sheet may need (home currency per 1 unit), so it isn't counted 1:1 either
  function sheetRates() {
    const want = [...new Set(['USD', activeTrip() && activeTrip().currency, ...entries.slice(-300).map(e => e.currency)].filter(c => c && c !== HOME()))].slice(0, 12);
    const o = {}; for (const c of want) { const r = rateFor(c); if (r) o[c] = r; } return o;
  }
  // On a fresh install connected to an existing sheet, bring back your buckets, budgets, sources and learned words too.
  // another phone changed buckets, income sources or budgets more recently: take its version
  function adoptSetup(j) {
    const c = j.ctx || {};
    if (Array.isArray(j.buckets) && j.buckets.length) { window.XT.setBuckets(j.buckets); settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); }
    if (Array.isArray(c.incomeSources)) settings.incomeSources = c.incomeSources.slice();
    if (c.budgets && typeof c.budgets === 'object') settings.budgets = Object.assign({}, c.budgets);
    settings.monthBudget = c.monthBudget && Number(c.monthBudget.amount) > 0 ? { amount: Number(c.monthBudget.amount), family: !!c.monthBudget.family, invest: !!c.monthBudget.invest } : (settings.monthBudget ? Object.assign({}, settings.monthBudget, { amount: 0 }) : null);
    if (c.redirects && typeof c.redirects === 'object') { settings.redirects = c.redirects; window.XT.setRedirects(c.redirects); }
    takeBills(c);
    settings.setupAt = Number(c.setupAt) || 0;
    mergeTrips(c.trips, c.tripsGone);
    persist();
  }
  // 1.21: bills (and skipped months) come with the rest of your setup, kept to plain values
  function cleanBills(list) {
    if (!Array.isArray(list)) return null;
    return list.filter(b => b && b.id && b.name && Number(b.amount) > 0).slice(0, 80).map(b => ({ id: String(b.id).replace(/[^A-Za-z0-9_]/g, '').slice(0, 24), name: String(b.name).slice(0, 60), amount: Math.round(Number(b.amount) * 100) / 100,
      type: b.type === 'investment' ? 'investment' : 'expense', bucket: String(b.bucket || 'misc').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'misc', sub: b.sub ? String(b.sub).slice(0, 40) : null,
      day: Math.min(31, Math.max(1, Math.round(Number(b.day)) || 1)), every: [1, 3, 12].includes(Number(b.every)) ? Number(b.every) : 1, start: /^\d{4}-\d{2}$/.test(b.start || '') ? b.start : todayYmd().slice(0, 7), auto: !!b.auto, about: !!b.about, at: Number(b.at) || 0 })).filter(b => b.id);
  }
  function takeBills(c) {
    const bl = cleanBills(c.bills); if (bl) settings.bills = bl;
    if (c.billSkips && typeof c.billSkips === 'object') { const o = {}; for (const [k, v] of Object.entries(c.billSkips)) if (Array.isArray(v)) o[String(k).slice(0, 24)] = v.filter(x => /^\d{4}-\d{2}$/.test(x)).slice(-24); settings.billSkips = o; }
  }
  // trips ended on the other phone (with who went and the group) show up here too
  function mergeTrips(list, goneList) {
    let ch = 0;
    // 1.22: trips deleted on the other phone go here too (and are never sent back), and a newer name wins
    if (Array.isArray(goneList)) {
      const mine = new Set(settings.tripsGone || []), add = [...new Set(goneList.map(x => String(x || '').slice(0, 40)).filter(x => x && !mine.has(x)))];
      if (add.length) { const g = new Set(add); settings.tripsGone = [...mine, ...add].slice(-100); settings.trips = (settings.trips || []).filter(t => !g.has(t.id)); ch++; }
    }
    if (!Array.isArray(list)) return ch;
    for (const r of list) {
      const t = r && (settings.trips || []).find(x => x && x.id === r.id);
      if (t && r.name && Number(r.nameAt) > (t.nameAt || 0)) { t.name = String(r.name).slice(0, 60); t.nameAt = Number(r.nameAt); ch++; }
    }
    const have = new Set((settings.trips || []).map(t => t.id)); if (settings.trip) have.add(settings.trip.id);
    const gone = new Set(settings.tripsGone || []);
    const add = list.filter(t => t && t.id && t.start && !have.has(t.id) && !gone.has(t.id)).map(t => ({ id: String(t.id).slice(0, 40), name: String(t.name || t.country || 'Trip').slice(0, 60), country: String(t.country || '').slice(0, 60), place: t.place ? String(t.place).slice(0, 60) : null, currency: /^[A-Z]{3}$/.test(t.currency || '') ? t.currency : HOME(), start: t.start, end: t.end || t.start, who: ['solo', 'friends', 'family'].includes(t.who) ? t.who : (t.withFamily ? 'family' : 'solo'), group: Array.isArray(t.group) ? t.group.map(x => String(x).slice(0, 60)).slice(0, 30) : [], countryId: /^[a-z]{2}$/.test(t.countryId || '') ? t.countryId : null, pack: PACKS[t.pack] ? t.pack : null, planned: !!t.planned, nameAt: Number(t.nameAt) || 0 }));
    if (add.length) settings.trips = (settings.trips || []).concat(add).sort((a, b) => a.start.localeCompare(b.start)).slice(-50);
    return ch + add.length;
  }
  // 1.22: a trip from a backup file or the sheet, kept to plain values (null if it isn't a trip); active = the current trip
  const YMD = /^\d{4}-\d{2}-\d{2}$/;
  function cleanTrip(t, active) {
    if (!t || typeof t !== 'object' || !t.id || !YMD.test(t.start || '')) return null;
    const who = ['solo', 'friends', 'family'].includes(t.who) ? t.who : (t.withFamily ? 'family' : 'solo');
    const o = { id: String(t.id).slice(0, 40), name: String(t.name || t.country || 'Trip').slice(0, 60), country: String(t.country || '').slice(0, 60), place: t.place ? String(t.place).slice(0, 60) : null, currency: /^[A-Z]{3}$/.test(t.currency || '') ? t.currency : HOME(),
      start: t.start, end: YMD.test(t.end || '') ? t.end : (active || t.planned ? null : t.start), who, withFamily: who === 'family', group: Array.isArray(t.group) ? t.group.map(x => String(x).slice(0, 60)).slice(0, 30) : [],
      countryId: /^[a-z]{2}$/.test(t.countryId || '') ? t.countryId : null, pack: PACKS[t.pack] ? t.pack : null, planned: !active && !!t.planned, askAfter: YMD.test(t.askAfter || '') ? t.askAfter : null, nameAt: Number(t.nameAt) || 0 };
    if (active) { o.sawAway = !!t.sawAway; o.rateManual = !!t.rateManual; }
    return o;
  }
  const cleanTrips = list => list.map(t => cleanTrip(t, false)).filter(Boolean).sort((a, b) => a.start.localeCompare(b.start)).slice(-50);
  function adoptRemote(j) {
    const c = j.ctx || {};
    if (!settings.setupDone) seenAll(c.travel117); // 1.22: a restored phone is up to date, like a finished setup
    if (Array.isArray(j.buckets) && j.buckets.length) { window.XT.setBuckets(j.buckets); settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); }
    if (Array.isArray(c.incomeSources) && c.incomeSources.length) settings.incomeSources = c.incomeSources.slice();
    if (c.budgets && typeof c.budgets === 'object') settings.budgets = Object.assign({}, c.budgets);
    if (c.monthBudget && Number(c.monthBudget.amount) > 0) settings.monthBudget = { amount: Number(c.monthBudget.amount), family: !!c.monthBudget.family, invest: !!c.monthBudget.invest };
    if (c.name) settings.name = c.name;
    if (Number(c.setupAt)) settings.setupAt = Number(c.setupAt);
    if (c.usdRate) settings.usdRate = c.usdRate;
    if (c.home && /^[A-Z]{3}$/.test(c.home)) { settings.home = c.home; settings.homeCountry = c.homeCountry || settings.homeCountry; settings.homePack = c.homePack || settings.homePack; homeRates(); }
    if (c.redirects && typeof c.redirects === 'object') { settings.redirects = c.redirects; window.XT.setRedirects(c.redirects); }
    if (Array.isArray(c.tripsGone)) settings.tripsGone = c.tripsGone.map(x => String(x || '').slice(0, 40)).filter(Boolean).slice(-100);
    if (Array.isArray(c.trips)) settings.trips = cleanTrips(c.trips).filter(t => !(settings.tripsGone || []).includes(t.id));
    { const t = cleanTrip(c.trip, true); if (t) settings.trip = t; }
    takeBills(c);
    if (c.learn && typeof c.learn === 'object') learn = Object.assign(window.XT.cleanLearn(c.learn), learn);
    settings.restoredFromSheet = true; settings.setupDone = true; persist(); refreshRate().then(offerRateFix);
  }
  // entries can come back from the sheet: keep their fields to plain, expected values
  function cleanEntry(e) {
    const t = (v, n) => v == null ? null : String(v).slice(0, n);
    return { id: String(e.id).slice(0, 60), date: e.date, type: e.type, amount: e.amount, currency: /^[A-Z]{3}$/.test(e.currency || '') ? e.currency : HOME(), origAmount: typeof e.origAmount === 'number' ? e.origAmount : null, rate: typeof e.rate === 'number' ? e.rate : null,
      trip: t(e.trip, 40), bucket: String(e.bucket || 'misc').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'misc', sub: t(e.sub, 40), person: t(e.person, 60), title: t(e.title, 80) || '', note: t(e.note, 400) || '', raw: t(e.raw, 300) || '',
      createdAt: typeof e.createdAt === 'number' ? e.createdAt : Date.now(), group: t(e.group, 60), splitTotal: typeof e.splitTotal === 'number' ? e.splitTotal : null,
      splitN: Number.isInteger(e.splitN) && e.splitN >= 2 && e.splitN <= 30 ? e.splitN : null, paidBy: t(e.paidBy, 60), splitOrig: typeof e.splitOrig === 'number' ? e.splitOrig : null,
      flowKind: /^(bill|emi|cash|wallet|savings|account|kept)$/.test(e.flowKind || '') ? e.flowKind : null, ...(e.billId ? { billId: String(e.billId).replace(/[^A-Za-z0-9_]/g, '').slice(0, 24) } : {}) };
  }
  // compare two copies of an entry, ignoring when they were first saved
  const entryKey = e => { const c = cleanEntry(e); delete c.createdAt; return JSON.stringify(c); };
  async function pull() {
    const r = await fetch(settings.sheetUrl + (settings.sheetUrl.includes('?') ? '&' : '?') + 'pull=1');
    const j = await r.json(); if (!j.ok || !Array.isArray(j.entries)) return 0;
    lastPull = { at: Date.now(), has: j.entries.length > 0 || !!j.ctx || (Array.isArray(j.buckets) && j.buckets.length > 0) };
    // 1.18: what your sheet script can do (0: 1.17 or older). Just updated: send your settings and tabs on this sync.
    const v = Number(j.v) || 0, was = settings.scriptV || 0;
    if (v !== was || !settings.scriptSeen) { if (v >= 118 && v > was) settings.ctxAt = 0; settings.scriptV = v; settings.scriptSeen = 1; persist(); }
    if (typeof j.ai === 'boolean' && settings.aiOn !== j.ai && !gemKey()) { settings.aiOn = j.ai; persist(); }
    try { siriTake(j.waiting); } catch (_) {}
    let changed = 0;
    if (!entries.length && j.ctx && !settings.restoredFromSheet) adoptRemote(j);
    else if (j.ctx && Number(j.ctx.setupAt) > (settings.setupAt || 0)) { adoptSetup(j); changed++; }
    else if (j.ctx) { if (mergeTrips(j.ctx.trips, j.ctx.tripsGone)) changed++; }
    if (j.ctx && binMerge(j.ctx.bin, j.ctx.binGone)) changed++; // 1.22: Recently deleted, as your other phone has it
    const valid = e => e && e.id && TYPES[e.type] && typeof e.amount === 'number' && isFinite(e.amount) && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '');
    const remote = new Map(); for (const e of j.entries) if (valid(e)) remote.set(String(e.id), e);
    // anything waiting to be sent from this phone is newer than the sheet's copy
    // 1.22: except fill-in sends (connect, restore, Send everything again): the sheet's copy wins, and a delete seen there stays a delete
    const pending = new Set(queue.filter(o => !o.fill).map(o => o.id));
    queue = queue.filter(o => !(o.fill && remote.has(o.id)));
    let n = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]; const rem = remote.get(e.id);
      if (rem && settings.flowGuard && settings.flowGuard[e.id] && rem.flowKind && rem.flowKind === e.flowKind) { // the sheet has ours now: the count stays, so an old phone can't make it go round for ever
        const w = settings.flowGuard[e.id]; if (!w.ok) w.ok = Date.now(); else if (Date.now() - w.ok > 7 * 864e5) delete settings.flowGuard[e.id];
      }
      if (rem && !pending.has(e.id) && entryKey(rem) !== entryKey(e)) {
        // 1.19: a phone still on 1.18 drops "not spending" entries it can't read and sends back its old spending copy; keep ours
        if (e.flowKind && e.flowKind !== 'kept' && (e.type === 'transfer' || e.type === 'investment') && rem.type === 'expense' && !rem.flowKind && Math.abs(rem.amount - e.amount) < 0.005 && rem.date === e.date) {
          // sent back a few times, ten minutes apart; then it says why
          const g = settings.flowGuard = settings.flowGuard || {}, w = g[e.id] || { n: 0, at: 0 };
          if (w.n < 5 && Date.now() - w.at > 10 * 60000) { g[e.id] = { n: w.n + 1, at: Date.now() }; enqueue({ op: 'upsert', id: e.id, entry: e }, true); }
          else if (w.n >= 5) { if (Date.now() - w.at > 864e5) { g[e.id] = { n: w.n + 1, at: Date.now() }; enqueue({ op: 'upsert', id: e.id, entry: e }, true); } setIssue('info', 'Another phone on your sheet still has the old Sterling, so some card bills and cash went back into spending there. Open Sterling on that phone to update it.'); }
          continue;
        }
        entries[i] = cleanEntry(rem); n++;
      }
    }
    const have = new Set(entries.map(e => e.id));
    for (const [id, e] of remote) if (!have.has(id) && !pending.has(id)) { entries.push(cleanEntry(e)); n++; }
    // not on the sheet and not waiting here: if the sheet had it last time, another phone deleted it;
    // if the sheet never had it, it never got there, so send it
    let seen = null; try { const a = JSON.parse(localStorage.getItem('xt_seen') || 'null'); if (Array.isArray(a)) seen = new Set(a); } catch (_) { seen = null; }
    const absent = entries.filter(e => !remote.has(e.id) && !pending.has(e.id));
    const missing = seen ? absent.filter(e => seen.has(e.id)) : [];
    for (const e of absent) if (!seen || !seen.has(e.id)) enqueue({ op: 'upsert', id: e.id, entry: e }, true);
    try { localStorage.setItem('xt_seen', JSON.stringify([...remote.keys()])); } catch (_) {}
    if (missing.length) {
      if (!remote.size || (missing.length > 5 && missing.length > entries.length * 0.2)) {
        // too many at once to be a normal delete (a cleared sheet?): keep them and send them back
        for (const e of missing) enqueue({ op: 'upsert', id: e.id, entry: e }, true);
        setIssue('info', `${missing.length} entr${missing.length === 1 ? 'y was' : 'ies were'} missing from your sheet, so Sterling sent ${missing.length === 1 ? 'it' : 'them'} back`);
      } else {
        const gone = new Set(missing.map(e => e.id)); entries = entries.filter(e => !gone.has(e.id)); queue = queue.filter(o => !gone.has(o.id)); n += missing.length;
        for (const e of missing) if (!binFind(e.id) && !(settings.binGone || {})[e.id]) binPut([e]); // 1.22: deleted on your other phone: here too, for 7 days
      }
    }
    n += rehome();
    if (n || changed) persist();
    return n + changed;
  }
  // 1.22: an entry still in a bucket that was deleted (logged offline, or sent by a phone that hadn't heard) follows that bucket's redirect, as the moved entries did
  function rehome() {
    const rd = settings.redirects || {}; let n = 0;
    for (const e of entries) {
      if (!rd[e.bucket] || bucketById(e.bucket) || SPECIAL[e.bucket]) continue;
      let to = rd[e.bucket]; for (let i = 0; i < 5 && to && !bucketById(to) && rd[to]; i++) to = rd[to];
      e.bucket = bucketById(to) ? to : 'misc'; e.sub = null; enqueue({ op: 'upsert', id: e.id, entry: e }); n++;
    }
    return n;
  }
  // 1.22: xt_seen = what the sheet holds as far as this phone knows: last pull's ids, plus what it sent since, minus what it deleted
  function seenSent(batch) {
    try {
      const a = JSON.parse(localStorage.getItem('xt_seen') || 'null'); if (!Array.isArray(a)) return;
      const s = new Set(a); for (const o of batch) { if (o.op === 'delete') s.delete(o.id); else s.add(o.id); }
      localStorage.setItem('xt_seen', JSON.stringify([...s]));
    } catch (_) {}
  }
  let syncAgain = false, syncWait = [];
  // 1.22.1: what a Sync now tap shows until it's done: 'busy', then 'ok' or 'fail' for 3 s. Every Sync now button reads it,
  // so a redraw (or the sync already running) can't put it back to "Sync now" while it works
  let syncUi = null, syncUiT = 0;
  const syncLabel = def => syncUi === 'busy' ? '<span class="spin" aria-hidden="true"></span>Syncing…' : syncUi === 'ok' ? '✓ Synced' : syncUi === 'fail' ? 'Try again' : def;
  function syncShow(st) {
    syncUi = st; clearTimeout(syncUiT);
    if (st === 'ok' || st === 'fail') syncUiT = setTimeout(() => { syncUi = null; syncShowNow(); }, 3000);
    syncShowNow();
  }
  function syncShowNow() {
    if (!layer) { render(); return; }
    document.querySelectorAll('[data-act=sync]').forEach(b => { if (b.dataset.def == null) b.dataset.def = b.innerHTML; b.innerHTML = syncLabel(b.dataset.def); b.disabled = syncUi === 'busy'; b.setAttribute('aria-busy', String(syncUi === 'busy')); });
  }
  async function sync(manual) {
    if (!settings.sheetUrl) { if (manual) snack('Add your Google Sheet link in Settings first', 'warn'); return false; }
    if (syncing) { if (manual) { syncAgain = true; return new Promise(r => syncWait.push(r)); } return false; } // 1.21.1: a tap while a sync runs isn't lost: it runs right after, and says so
    if (!navigator.onLine) { if (queue.length) setIssue('offline', `You’re offline · ${queue.length} change${queue.length === 1 ? '' : 's'} will sync when you’re back online`); if (manual) snack('You’re offline. It will sync when you’re back online.', 'warn'); return false; }
    syncing = true; let pulled = 0, ok = false;
    try {
      pulled = await pull(); // read first: take newer changes from your other phone before sending this phone's
      while (queue.length) {
        const batch = queue.slice(0, 150);
        // 1.19: what was sent is fixed now: an entry changed in place while this is sending (Undo, a rename) is sent again, not dropped
        const snap = new Map(batch.map(o => [o, JSON.stringify(o.entry || null)]));
        await post({ ops: batch.map(o => o.op === 'upsert' ? { op: 'upsert', id: o.id, row: sheetRow(o.entry) } : { op: 'delete', id: o.id }), ctx: (entries.length || settings.restoredFromSheet) ? shareCtx() : undefined });
        // only drop ops that weren't replaced or changed while we were sending
        queue = queue.filter(o => !(snap.has(o) && snap.get(o) === JSON.stringify(o.entry || null)));
        seenSent(batch); // 1.22: the sheet has what was just sent, so a later delete from the other phone is a delete, not a "never got there"
        persist();
      }
      if ((!settings.ctxAt || Date.now() - settings.ctxAt > 6 * 3600e3) && !(restoring && !settings.restoredFromSheet)) { settings.ctxAt = -1; await post({ ops: [], ctx: shareCtx(), views: (settings.scriptV || 0) >= 118 ? sheetViews() : undefined }); if (settings.ctxAt === -1) settings.ctxAt = Date.now(); } // 1.19: a change made while sending is still sent
      settings.lastSync = Date.now(); persist(); clearIssue('offline'); clearIssue('sync'); ok = true;
      // on Home, the line under Recent already says "✓ Synced to your sheet"; the strip adds only what came in
      if (manual) { if (pulled || layer || syncUi !== 'busy') toast(pulled ? `Synced · ${pulled} change${pulled === 1 ? '' : 's'} brought in from your sheet` : 'Synced to Google Sheet'); }
      else if (pulled) toast(`${pulled} change${pulled === 1 ? '' : 's'} brought in from your sheet`);
    } catch (e) {
      if (manual) { setIssue('sync', 'Sync with your Google Sheet failed: ' + (e.message || 'check the link'), 'sync', 'Try again'); snack('Sync failed: ' + (e.message || 'check the link'), 'warn'); }
    } finally {
      syncing = false;
      if (syncAgain) { syncAgain = false; setTimeout(() => sync(true).then(r => { const w = syncWait.splice(0); w.forEach(f => f(r)); }), 0); }
      else { const w = syncWait.splice(0); w.forEach(f => f(ok)); }
      // don't redraw Settings under your fingers while you're typing a link or key
      if (layer && layer.kind === 'settings') { const f = document.activeElement; if (!f || !/^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) openSettings(); }
      else if (layer && layer.kind === 'script') openScriptHelp();
      else if (!layer) render();
      siriLand();
    }
    return ok;
  }
  async function testUrl(url) {
    try {
      const r = await fetch(url, { method: 'GET' }); const j = await r.json();
      return j && j.ok;
    } catch (_) { return false; }
  }

  /* ================= rates ================= */
  // Rates: how much of your home currency 1 unit of each currency is worth. One free lookup a day.
  // one look-up at a time; after a failed one, wait 30 s before trying again (typing calls this on every change)
  let ratesBusy = null, ratesFailAt = 0;
  function fetchRates(need) {
    if (ratesBusy) return ratesBusy.home === HOME() ? ratesBusy : ratesBusy.then(() => fetchRates(need)); // the home currency just changed
    if (navigator.onLine === false || Date.now() - ratesFailAt < 30000) return Promise.resolve(false);
    const p = lookRates(need).then(ok => { if (ok === false) ratesFailAt = Date.now(); return !!ok; }, () => { ratesFailAt = Date.now(); return false; }).finally(() => { if (ratesBusy === p) ratesBusy = null; });
    p.home = HOME(); ratesBusy = p;
    return p;
  }
  async function lookRates(need) {
    const home = HOME(); let got = false;
    const out = settings.ratesFor === home ? Object.assign({}, settings.rates) : {};
    // 1.18: a second free source when the first is down (it has fewer currencies)
    const SRC = ['https://open.er-api.com/v6/latest/' + home, 'https://api.frankfurter.app/latest?from=' + home];
    for (const u of SRC) {
      try {
        const r = await fetch(u); const j = await r.json();
        if (HOME() !== home) return null; // the home currency changed while this was on its way
        if (!j || !j.rates || j.result === 'error') continue;
        for (const c of Object.keys(j.rates)) if (/^[A-Z]{3}$/.test(c) && j.rates[c] > 0 && c !== home) { const v = 1 / j.rates[c]; out[c] = v >= 1 ? round2(v) : Math.round(v * 1e6) / 1e6; }
        got = true;
        if (!need || need.every(c => out[c])) break;
      } catch (_) {}
    }
    if (!got) return false;
    settings.ratesLive = Object.assign({}, out); // today's looked-up rates, before your own go on top
    // keep a rate you typed yourself for the currency of your current trip
    const t = activeTrip(); if (t && t.rateManual && settings.ratesFor === home && settings.rates[t.currency]) out[t.currency] = settings.rates[t.currency];
    // 1.22: and any rate you typed in Settings
    if (settings.ratesFor === home) for (const c of Object.keys(settings.myRates || {})) { const m = settings.myRates[c]; if (m && m.rate > 0) out[c] = m.rate; }
    settings.rates = out; settings.ratesFor = home; settings.rateDate = todayYmd(); if (home === 'INR' && out.USD) settings.usdRate = out.USD; persist(); return true;
  }
  async function refreshRate() {
    if ((settings.rateDate === todayYmd() && settings.ratesFor === HOME()) || navigator.onLine === false) return;
    await fetchRates();
  }
  // 1.18: entries saved at a wrong rate before this fix: 1 INR counted as 1 SGD, or a rate kept from another home currency.
  // Offer once on Home to redo them at today's rate (with Undo); "x" leaves those ones alone for good.
  let rateFixNo = false;
  function badRateEntries() {
    const skip = new Set(settings.rateFixSkip || []);
    return entries.filter(e => {
      if (!e || skip.has(e.id) || !e.currency || e.currency === HOME() || typeof e.origAmount !== 'number' || !(e.rate > 0)) return false;
      const now = rateFor(e.currency); if (!now) return false;
      return (e.rate === 1 && Math.abs(Math.log(now)) > Math.log(1.25)) || Math.abs(Math.log(e.rate / now)) > Math.log(3);
    });
  }
  function offerRateFix() {
    if (rateFixNo || (issue && issue.kind !== 'rates')) return;
    const bad = badRateEntries(); if (!bad.length) { clearIssue('rates'); return; }
    const curs = [...new Set(bad.map(e => e.currency))]; const one = bad.find(e => e.rate === 1);
    setIssue('rates', `${bad.length} ${curs.join(' & ')} ${bad.length === 1 ? 'entry was' : 'entries were'} saved at the wrong rate${one ? ` (1 ${one.currency} as 1 ${HOME()})` : ''}. Fix at today’s rate?`, 'ratefix', 'Fix');
  }
  function fixRates() {
    const bad = badRateEntries(); if (!bad.length) { clearIssue('rates'); return; }
    const before = bad.map(e => JSON.parse(JSON.stringify(e)));
    for (const e of bad) {
      const now = rateFor(e.currency); const k = now / e.rate;
      e.amount = round2(e.amount * k); if (typeof e.splitTotal === 'number') e.splitTotal = round2(e.splitTotal * k); e.rate = now;
      upsert(e);
    }
    clearIssue('rates'); persist(); render(); refreshLayer(); sync(false);
    setUndo(() => { for (const b of before) upsert(b); });
    toast(`Fixed ${plural(bad.length, 'entry', 'entries')} at today’s rate`, true);
  }

  /* ================= backup ================= */
  async function shareOrDownload(name, text, type) {
    const blob = text instanceof Blob ? text : new Blob([text], { type });
    try {
      const file = new File([blob], name, { type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; }
    } catch (e) { if (e && e.name === 'AbortError') return false; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return true;
  }
  // 1.22: the same rules as Activity's export: text that starts like a formula gets a ' in front
  const csvCell = v => { let s = String(v == null ? '' : v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  /* ================= misc ui ================= */
  let toastTimer = null;
  /* ================= messages: five looks (1.17.2) =================
     1 done + Undo: the strip where it happened (else above the tabs) · 2 done: a quiet strip above the tabs, 2 s
     3 something missing: on the field (fieldError) · 4 working: on the button (busy / busyDone) · 5 big moments and problems: a Home card */
  function toast(msg, withUndo) {
    if (withUndo && undoFn && undoSpot) { hideSnack(); if (showStrip(msg)) return; }
    undoSpot = null;
    snack(msg, withUndo && undoFn ? 'undo' : 'ok');
  }
  // kind: ok (tick, 2 s) · undo (Undo + 3 s bar) · warn (amber dot, 3.5 s)
  function snack(msg, kind) {
    kind = kind || 'ok';
    let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.className = 'snack' + (layer ? ' over' : '') + (kind === 'warn' ? ' warn' : '');
    t.innerHTML = kind === 'undo' ? `<span class="msg"></span><button data-act="undo">Undo</button><span class="cd"></span>` : `<span class="ic">${kind === 'warn' ? '●' : '✓'}</span><span class="msg"></span>`;
    t.querySelector('.msg').textContent = msg; t.style.display = '';
    clearTimeout(toastTimer); toastTimer = setTimeout(hideSnack, kind === 'undo' ? STRIP_MS : kind === 'warn' ? 3500 : 2000);
  }
  function hideSnack() { const t = $('#toast'); if (t) t.style.display = 'none'; }
  // 3: what's missing, said on the field itself
  function clearFieldErrors() { document.querySelectorAll('.errline').forEach(x => x.remove()); document.querySelectorAll('.fieldbad').forEach(x => x.classList.remove('fieldbad')); }
  function fieldError(target, msg) {
    clearFieldErrors();
    const el = typeof target === 'string' ? $(target) : target;
    if (!el) { snack(msg, 'warn'); return; }
    const box = el.closest('.field') || el.closest('.big-amt') || el;
    box.classList.add('fieldbad');
    const line = document.createElement('div'); line.className = 'errline'; line.setAttribute('role', 'alert'); line.textContent = msg;
    (box.parentElement && box.parentElement.classList.contains('list') ? box : box).insertAdjacentElement('afterend', line);
    try { box.scrollIntoView({ block: 'center' }); } catch (_) {}
    const inp = box.matches('input,textarea,select') ? box : box.querySelector('input,textarea,select');
    if (inp && !inp.disabled) try { inp.focus({ preventScroll: true }); } catch (_) {}
    const clear = () => { box.classList.remove('fieldbad'); line.remove(); };
    box.addEventListener('input', clear, { once: true }); box.addEventListener('change', clear, { once: true });
  }
  // 4: working… on the button you tapped, then the answer
  function busy(btn, text) {
    if (!btn) return; btn.parentElement && btn.parentElement.querySelectorAll('.btnerr').forEach(x => x.remove());
    if (btn.dataset.label == null) btn.dataset.label = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = `<span class="spin"></span>${esc(text)}`;
  }
  function busyDone(btn, okText, errMsg) {
    if (!btn || !btn.isConnected) { if (okText) snack(okText); else if (errMsg) snack(errMsg, 'warn'); return; }
    btn.disabled = false; const label = btn.dataset.label; delete btn.dataset.label;
    if (okText) { btn.innerHTML = '✓ ' + esc(okText); setTimeout(() => { if (btn.isConnected && label != null) btn.innerHTML = label; }, 1800); return; }
    btn.innerHTML = label != null ? label : 'Try again';
    if (errMsg) { const l = document.createElement('div'); l.className = 'errline btnerr'; l.setAttribute('role', 'alert'); l.textContent = errMsg; btn.insertAdjacentElement('afterend', l); }
  }
  // 5: a card on Home for things that matter until you act on them
  let issue = null;
  function setIssue(kind, msg, act, label) { issue = { kind, msg, act: act || null, label: label || null, hidden: false }; if (!layer) render(); }
  function clearIssue(kind) { if (issue && (!kind || issue.kind === kind)) { issue = null; if (!layer) render(); } }
  // 1.19: entries logged before the notes existed that look like card bills, EMIs, cash, wallets, savings or moves between your accounts. Shown once.
  function pastFlows() {
    if (settings.seen119past || !entries.length) return [];
    if (!settings.at119) settings.at119 = Date.now(); // entries made from here on are answered while saving
    if (pastFlows.ver === dataVer && pastFlows.v) return pastFlows.v;
    const X = window.XT, out = [], fl = new Map(), byMonth = {};
    for (const e of entries) if (e.type === 'expense') { const said = e.raw && /\d/.test(e.raw) ? e.raw : [e.title, e.amount].filter(Boolean).join(' '); let f = e.flowKind === 'kept' ? null : e.flowKind ? { kind: e.flowKind } : X.flowGuard(X.flowOf(said, people()), { type: 'expense', bucket: e.bucket, confident: true }, said); fl.set(e.id, f); if (!f) { const mo = e.date.slice(0, 7); byMonth[mo] = (byMonth[mo] || 0) + e.amount; } }
    for (const e of entries) {
      if (e.type !== 'expense' || e.flowKind || e.group || (e.createdAt || 0) >= settings.at119) continue;
      const f = fl.get(e.id); if (!f || f.kind === 'other') continue;
      let tick = false, why = '';
      if (f.kind === 'bill') { const mo = e.date.slice(0, 7); const logged = round2(byMonth[mo] || 0); tick = logged >= e.amount / 4; why = tick ? `You logged ${money(logged)} that month, so it’s ticked` : `You logged only ${money(logged)} that month, so it isn’t ticked`; }
      else if (f.kind === 'emi') why = 'Tick it if you logged its full price when you bought it';
      else if (f.kind === 'cash' || f.kind === 'wallet') why = 'Tick it if you log what you buy with it';
      else if (f.kind === 'savings') { tick = true; why = 'Moved to Investments as “Savings”'; }
      else if (f.kind === 'account') { tick = true; why = 'Money moved between your own accounts'; }
      const to = f.kind === 'savings' ? 'Savings · not spending' : f.kind === 'account' ? 'Transfer · not spending' : (FLOW_SUB[f.kind] || 'Card bill') + ' · not spending';
      out.push({ e, f, tick, why, to });
    }
    pastFlows.ver = dataVer; pastFlows.v = out.sort((a, b) => b.e.date.localeCompare(a.e.date)).slice(0, 30);
    return pastFlows.v;
  }
  const pastKinds = list => { const k = [...new Set(list.map(x => ({ bill: 'Card bills', emi: 'EMIs', cash: 'cash', wallet: 'wallets', savings: 'savings', account: 'transfers' })[x.f.kind]))]; return k.length > 1 ? k.slice(0, -1).join(', ') + ' and ' + k[k.length - 1] : k[0]; };
  function openPast() {
    const list = pastFlows(); if (!list.length) return;
    const sel = Object.fromEntries(list.map(x => [x.e.id, x.tick]));
    const n = list.filter(x => sel[x.e.id]).length;
    showSheet(`<div class="grab"></div><h1 style="font-size:18px">Take these out of your spending?</h1>
      <div class="small muted" style="margin-top:-6px;line-height:1.5">Ticked ones stop adding to your spending. You can change any of them later.</div>
      <div class="list">${list.map(x => `<label class="field" style="gap:10px;align-items:flex-start"><input type="checkbox" data-pastck="${esc(x.e.id)}" ${sel[x.e.id] ? 'checked' : ''} style="width:20px;height:20px;margin-top:2px;flex-shrink:0"><span style="flex:1;min-width:0"><span style="display:block">${esc(x.e.title || 'Entry')} · ${esc(dayLabel(x.e.date))} · ${money(x.e.amount)}</span><span class="small muted" style="display:block;line-height:1.45">${esc(x.why)}<br>Becomes: ${esc(x.to)}</span></span></label>`).join('')}</div>
      <button class="btn" data-act="pastmove" id="pastmove" ${n ? '' : 'disabled style="opacity:.4"'}>${n ? `Take ${n} out of spending` : 'Nothing ticked'}</button>
      <button class="btn ghost" data-act="pastleave">Leave them all</button>`);
    const sh = $('#pickerSheet'); if (sh) sh.addEventListener('change', () => { const k = sh.querySelectorAll('[data-pastck]:checked').length, b = $('#pastmove'); if (b) { b.disabled = !k; b.style.opacity = k ? '' : '.4'; b.textContent = k ? `Take ${k} out of spending` : 'Nothing ticked'; } });
  }
  function movePast() {
    const list = pastFlows(), sel = {}, was = [];
    document.querySelectorAll('[data-pastck]').forEach(c => { sel[c.dataset.pastck] = c.checked; });
    for (const x of list) if (sel[x.e.id]) {
      const e = entries.find(y => y.id === x.e.id); if (!e || e.type !== 'expense') continue; was.push(JSON.parse(JSON.stringify(e)));
      if (x.f.kind === 'savings') { e.type = 'investment'; e.bucket = 'investments'; e.sub = 'Savings'; e.flowKind = 'savings'; }
      else if (x.f.kind === 'account') { e.type = 'transfer'; e.bucket = 'transfers'; e.sub = 'Between accounts'; e.flowKind = 'account'; }
      else { e.type = 'transfer'; e.bucket = 'transfers'; e.sub = FLOW_SUB[x.f.kind]; e.flowKind = x.f.kind; }
      e.split = undefined; enqueue({ op: 'upsert', id: e.id, entry: e });
    }
    settings.seen119past = true; pastFlows.v = null; persist(); closePicker(); render(); sync(false);
    if (was.length) { setUndo(() => { for (const o of was) upsert(Object.assign(o, { flowKind: 'kept' })); settings.seen119past = true; }); toast('Taken out of your spending', true); }
  }
  function homeCards() {
    let out = '';
    const w = settings.welcome; const wt = w && tripById(w.trip);
    if (wt && todayYmd() <= w.until) {
      const owed = Object.values(tripBalances(wt.id)).filter(p => Math.abs(p.net) > 0.005).length;
      out += nyCard({ key: 'welcome:' + wt.id, cls: 'blue', ic: '<span style="font-size:17px;color:#9CC3E8">✈</span>', title: `Welcome back from ${esc(wt.place || wt.country)}`, sub: `${money(tripSpend(wt.id))} spent${owed ? ` · ${owed} ${owed === 1 ? 'person' : 'people'} to settle up with` : ''}`, go: owed ? 'Settle up' : 'See the trip', act: 'tripopen', data: { id: wt.id } });
    }
    const past = pastFlows(); if (past.length) out += nyCard({ key: past.map(x => 'past:' + x.e.id).join('|'), cls: 'blue', ic: '<span style="font-size:18px;color:#9CC3E8">⇄</span>', title: `${plural(past.length, 'past entry', 'past entries')} may not be spending`, sub: `${esc(pastKinds(past))} · ${money(past.reduce((a, x) => a + x.e.amount, 0))}`, go: 'Review', act: 'pastopen' });
    if (issue && !issue.hidden) out += `<div class="card row" style="gap:10px;align-items:center;padding:12px 8px 12px 16px"><span style="color:var(--warn)">●</span><span class="small" style="flex:1;color:var(--text);line-height:1.45">${esc(issue.msg)}</span>${issue.act ? `<button class="btn ghost" data-act="${esc(issue.act)}" style="width:auto;min-height:36px;padding:0 12px;font-size:13px">${esc(issue.label)}</button>` : ''}<button class="iconbtn" data-act="issuex" aria-label="Dismiss" style="width:36px;height:36px;min-height:36px">${ICON.x}</button></div>`;
    return out;
  }
  function closeLayer() { stopListening(); closePicker(); $('#layer').innerHTML = ''; layer = null; const t = $('#toast'); if (t) t.classList.remove('over'); } // 1.22: a message still up moves back above the tab bar

  /* ================= 1.20: notes from Siri ================= */
  // "Hey Siri, Sterling" leaves what you said on your sheet, unsaved. A sync brings it here, where it opens on Speak,
  // sorted like anything you say, for you to check and save. When it can't open there (you're already doing something,
  // it arrived late, or anything goes wrong), Home shows it waiting instead. It's kept on this phone until you save or delete it.
  const SIRI = 'xt_siriwait', SIRI_SEEN = 'xt_siriseen';
  let siriCur = null, openedAt = Date.now(), touchedAt = 0;
  const readList = k => { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
  const siriNotes = () => readList(SIRI).filter(n => n && n.id && typeof n.text === 'string' && n.text.trim());
  function siriKeep(list) { try { localStorage.setItem(SIRI, JSON.stringify(list.slice(-30))); return true; } catch (_) { return false; } }
  // from a sync: keep the new ones here first, then let the sheet clear every note this phone now has
  function siriTake(remote) {
    if (!Array.isArray(remote) || !remote.length) return 0;
    const have = siriNotes(), seen = new Set(readList(SIRI_SEEN).concat(have.map(n => n.id)));
    const fresh = remote.filter(n => n && n.id && typeof n.text === 'string' && n.text.trim() && !seen.has(String(n.id)))
      .map(n => ({ id: String(n.id).slice(0, 40), text: String(n.text).trim().slice(0, 500), at: Number(n.at) || Date.now() }));
    if (fresh.length && !siriKeep(have.concat(fresh))) return 0; // couldn't keep them: the sheet holds on to them
    const kept = new Set(siriNotes().map(n => n.id).concat(readList(SIRI_SEEN)));
    try { localStorage.setItem(SIRI_SEEN, JSON.stringify(readList(SIRI_SEEN).concat(fresh.map(n => n.id)).slice(-200))); } catch (_) {}
    const done = remote.map(n => String(n && n.id)).filter(id => kept.has(id));
    if (done.length) post({ waitDone: done }).catch(() => {}); // if this fails, the next sync sees them again and skips them
    return fresh.length;
  }
  function siriDone(id) { siriKeep(siriNotes().filter(n => n.id !== id)); }
  const siriAgo = at => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 1 ? 'just now' : m < 60 ? plural(m, 'minute', 'minutes') + ' ago' : m < 1440 ? plural(Math.round(m / 60), 'hour', 'hours') + ' ago' : plural(Math.round(m / 1440), 'day', 'days') + ' ago'; };
  const SIRI_DOT = '<span aria-hidden="true" style="width:34px;height:34px;border-radius:17px;flex-shrink:0;background:linear-gradient(135deg,#7B61FF,#E25FA8 55%,#FFB36B)"></span>';
  // straight onto Speak only if you haven't started anything yet, and it came in within moments of opening
  function siriCanJump() {
    if (document.visibilityState !== 'visible' || !settings.setupDone || touchedAt > openedAt || Date.now() - openedAt > 20000) return false;
    if (!layer) return true;
    const say = $('#say');
    return layer.kind === 'capture' && layer.mode === 'speak' && !layer.saved && !quickDraft && !quickMany && !(say && say.value.trim());
  }
  function siriLand() {
    const list = siriNotes(); if (!list.length || (siriCur && layer && layer.kind === 'capture')) return;
    const sh = siriShown(); if (sh.length && siriCanJump() && openSiriNote(sh[0].id, true)) return;
    if (!layer) render(); // Home: "1 note from Siri is waiting"
  }
  // false if it couldn't open: you're back on Home, where it's still waiting
  function openSiriNote(id, quiet) {
    const n = siriNotes().find(x => x.id === id); if (!n) return false;
    try { closeLayer(); openCapture(n.text, { mode: 'speak', siri: n.id }); return true; }
    catch (e) { siriCur = null; try { closeLayer(); } catch (_) { layer = null; } render(); if (!quiet) toast('Couldn’t open that note. It’s still waiting on Home.'); return false; }
  }
  function siriCard() {
    const list = siriNotes(); const i = list.findIndex(n => n.id === siriCur); if (i < 0) return '';
    return `<div class="card row" id="siriCard" style="gap:12px;border-color:#2C3E52;background:#111A24;padding:12px 14px">${SIRI_DOT}
      <div style="flex:1;min-width:0"><div style="font-weight:600;color:var(--bright)">From Siri${list.length > 1 ? ` · ${i + 1} of ${list.length}` : ''}</div>
      <div class="small muted" style="line-height:1.45">Said ${siriAgo(list[i].at)}. Check it, then save.</div></div>
      <div class="col" style="gap:2px;align-items:flex-end;flex-shrink:0">${list.length > 1 ? `<button class="link" data-act="sirinext" style="min-height:36px">Next ›</button>` : ''}
        <button class="link small" data-act="siridel" style="min-height:32px;color:var(--muted);text-decoration:underline;text-underline-offset:2px">Delete</button></div></div>`;
  }
  // 1.22.1: one card per note. ✕ (or a swipe) deletes that note, with Undo; Remind me later hides only that note;
  // a new note always shows. Notes are never on the sheet's Log until you save them.
  function siriHomeCard() {
    const list = siriNotes(); if (!list.length) return '';
    return list.map((n, i) => nyCard({ key: 'siri:' + n.id, cls: 'blue', ic: SIRI_DOT, title: 'From Siri, ' + esc(siriAgo(n.at || Date.now())), sub: `“${esc(n.text)}”`, go: 'Review', act: 'sirichk', data: { id: n.id }, id: i ? '' : 'siriWaiting', extra: 'siri' })).join('');
  }
  const siriShown = () => siriNotes().filter(n => !nyHidden('siri:' + n.id)); // not put off with Remind me later
  function siriDelete(id) {
    const list = siriNotes(), i = list.findIndex(n => n.id === id); if (i < 0) return;
    const n = list[i], h = settings.nyHide || {}, hid = h['siri:' + id];
    const el = document.querySelector(`.nyc[data-card="${CSS.escape('siri:' + id)}"]`);
    siriDone(id); if (hid) { delete h['siri:' + id]; persist(); }
    const done = () => {
      if (!layer || layer.kind === 'settings') { if (layer) openSettings(layer.sec); render(); }
      setUndo(() => { const l = siriNotes(); if (!l.some(x => x.id === id)) { l.splice(Math.min(i, l.length), 0, n); siriKeep(l); } if (hid) { settings.nyHide = Object.assign({}, settings.nyHide, { ['siri:' + id]: hid }); persist(); } if (layer && layer.kind === 'settings') openSettings(layer.sec); });
      undoSpot = null; snack(`Deleted “${n.text.length > 28 ? n.text.slice(0, 27) + '…' : n.text}” from Siri`, 'undo');
    };
    if (el) { el.classList.add('gone'); setTimeout(done, 220); } else done();
  }
  // what to paste into the Shortcuts app: it builds the shortcut from this
  function siriPrompt(link) {
    return `Make a shortcut called "Sterling" for logging what I spend with Siri. When I say "Hey Siri, Sterling", it listens to me, sends exactly what I said to my Sterling sheet, and then says "Sent to Sterling." It must not save anything itself, must not open any app, and must not read my words back to me.

Use exactly these 4 actions, in this order:

1. Dictate Text
- Stop Listening: After Pause
- Language: Default

2. Get Contents of URL
- URL: ${link}
- Method: POST
- Request Body: JSON
- Add one Text field. Key: wait. Value: Dictated Text (from step 1).
- No headers.

3. Get Dictionary Value
- Get: Value
- Key: said
- Dictionary: Contents of URL (from step 2)

4. Show Result
- Show: Dictionary Value (from step 3)

Don't add any other actions, questions, fields or headers.`;
  }
  const shortLink = u => String(u || '').replace(/^https?:\/\//, '').replace(/^(script\.google\.com\/macros\/s\/.{6}).*(\/exec.*)$/, '$1…$2');
  const markTouch = () => { touchedAt = Date.now(); };
  document.addEventListener('pointerdown', markTouch, true);
  document.addEventListener('keydown', markTouch, true);

  /* ================= events ================= */
  // 1.22: the second tap of a quick double tap on a sheet's or screen's button does nothing once that sheet or screen has closed
  // (same spot, within half a second), so it can't open Speak, switch tab or open Settings from what was underneath
  let ghostTap = null, ptrType = '';
  document.addEventListener('pointerdown', ev => { ptrType = ev.pointerType || ''; }, true);
  document.addEventListener('toggle', ev => { if (ev.target && ev.target.id === 'sheetBox') ui.sheetOpen = ev.target.open; }, true); // 1.22: the sheet box stays as she left it when Backup redraws
  document.addEventListener('click', ev => {
    const t = ev.target, p = ghostTap, touch = ptrType === 'touch' && ev.detail !== 0 && !!t.closest;
    if (touch && p && Date.now() - p.at < 500 && Math.abs(ev.clientX - p.x) < 40 && Math.abs(ev.clientY - p.y) < 40 && !t.closest('#pickerSheet')
      && ((p.sheet && !$('#pickerSheet')) || (p.layer && !layer && !t.closest('#layer')))) { ghostTap = null; ev.stopImmediatePropagation(); ev.preventDefault(); return; }
    ghostTap = touch ? { at: Date.now(), x: ev.clientX, y: ev.clientY, sheet: !!t.closest('#pickerSheet'), layer: !!t.closest('#layer') } : null;
    const rec = ghostTap; if (rec) setTimeout(() => { rec.at = Date.now(); }, 0); // counted from when the tap's work is done (a slow save)
  }, true);
  document.addEventListener('click', async ev => {
    const el = ev.target.closest('[data-act]'); if (!el) {
      if (ev.target.id === 'pickerSheet') closePicker();
      return;
    }
    const a = el.dataset.act;
    // 1.22: a quick second tap on Log it / Not this month / ✕ lands on the next bill's button, which moved up under the finger; it's ignored
    if (['billlog', 'billskip', 'billnospot', 'billopen', 'nyx'].includes(a)) { if (billTapHold) return; if (a !== 'billopen') { billTapHold = -1; setTimeout(() => { billTapHold = setTimeout(() => { billTapHold = 0; }, 400); }, 0); } } // 1.23.2: the 0.4 s count from when the tap's work is done (a slow phone)
    switch (a) {
      case 'wnmove': { const p = travelPlan(); settings.seen117 = true; settings.seen118 = true; settings.seen119 = true; settings.seen1191 = true; settings.seen120 = true; settings.seen121 = true; settings.seen122 = true; if (p) applyTravelPlan(p); else persist(); closeLayer(); render(); toast(p ? `Buckets updated · ${plural(p.moves.filter(m => m[1] === 'travel').length, 'entry', 'entries')} now in Travel` : 'Done'); break; }
      case 'wnkeep': settings.seen117 = true; settings.seen118 = true; settings.seen119 = true; settings.seen1191 = true; settings.seen120 = true; settings.seen121 = true; settings.seen122 = true; settings.travel117 = 'kept'; persist(); closeLayer(); render(); toast('Kept your buckets. You can switch in Settings → Buckets.'); break;
      case 'wnok': settings.seen117 = true; settings.seen118 = true; settings.seen119 = true; settings.seen1191 = true; settings.seen120 = true; settings.seen121 = true; settings.seen122 = true; persist(); closeLayer(); render(); break;
      case 'wnskip': { const c = $('#wnScript'); if (c) c.remove(); break; } // still offered in Settings → Backup, any time
      case 'wngem': settings.seen117 = true; settings.seen118 = true; settings.seen119 = true; settings.seen1191 = true; settings.seen120 = true; settings.seen121 = true; settings.seen122 = true; persist(); closeLayer(); render(); openSettings('gemini'); break;
      case 'travelmove': { const p = travelPlan(); if (!p) break; applyTravelPlan(p); openSettings('buckets'); toast('Buckets updated'); break; }
      case 'travelundo': showSheet(`<div class="grab"></div><h1 style="font-size:18px">Go back to your old buckets?</h1><div class="small muted" style="line-height:1.5">Entries moved to Travel go back where they were, unless you've changed them since. Anything logged in Travel since moves to ${bucketById('personal') ? 'Personal' : 'your nearest bucket'}.</div><button class="btn" data-act="travelundo2">Go back</button><button class="btn ghost" data-act="closepicker">Cancel</button>`); break;
      case 'travelundo2': closePicker(); if (undoTravelPlan()) { openSettings('buckets'); toast('Your old buckets are back'); } break;
      case 'tab': closeLayer(); ui.view = el.dataset.v; ui.actDay = null; render(); window.scrollTo(0, 0); break;
      case 'capture': closeLayer(); openCapture('', { mode: el.dataset.m || 'speak' }); break;
      case 'logmode': { const m = el.dataset.m; if (layer && layer.kind === 'capture' && layer.mode === m) break; if (m === 'type') openManual(true); else { closePicker(); openCapture('', { mode: m }); } break; }
      case 'limit': openLimit(el.dataset.b); break;
      case 'limits': openAllLimits(); break;
      case 'monthbud': openMonthBudget(); break;
      case 'mbtog': if (mbDraft) { mbDraft[el.dataset.k] = !mbDraft[el.dataset.k]; openMonthBudget(true); } break;
      case 'mbfill': { const i = $('#mb_amt'); if (i) i.value = Number(el.dataset.v).toLocaleString((CUR[HOME()] || [0, 'en-US'])[1]); break; }
      case 'mbsave': { const n = numIn((($('#mb_amt') || {}).value)); setMonthBudget(isFinite(n) && n > 0 ? Math.round(n) : 0); break; }
      case 'mbrm': setMonthBudget(0); break;
      case 'recap': closeLayer(); openRecap(el.dataset.m); window.scrollTo(0, 0); break;
      case 'limfill': { const i = $('#lim_amt'); if (i) i.value = Number(el.dataset.v).toLocaleString((CUR[HOME()] || [0, 'en-US'])[1]); break; }
      case 'limsave': { const n = numIn((($('#lim_amt') || {}).value)); setLimit(el.dataset.b, isFinite(n) && n > 0 ? Math.round(n) : 0); break; }
      case 'limrm': setLimit(el.dataset.b, 0); break;
      case 'setsec': { closePicker(); if (el.dataset.open === 'sheet') ui.sheetOpen = true; openSettings(el.dataset.s || ''); window.scrollTo(0, 0);
        const box = el.dataset.open === 'sheet' && $('#sheetBox'); if (box) try { box.scrollIntoView({ block: 'start' }); } catch (_) {} break; } // 1.22: Siri's button lands on the sheet steps
      case 'quicksave': quickSave(); break;
      case 'sirichk': { const n = (el.dataset.id && siriNotes().find(x => x.id === el.dataset.id)) || siriShown()[0] || siriNotes()[0]; if (n) openSiriNote(n.id); break; }
      case 'nyx': nyDismiss(el.dataset.k); break;
      case 'ratetoday': await rateToday(el.dataset.c); break;
      case 'nylater': nyLater(el.dataset.k); break;
      case 'nylaterok': closePicker(); nyHide(el.dataset.k, nyDayAhead(Number(el.dataset.n) || 1), `Back on Home ${el.dataset.say}.`); break;
      case 'sirinext': { const l = siriNotes(); const i = l.findIndex(n => n.id === siriCur); const n = l[(i + 1) % l.length]; if (n) openSiriNote(n.id); break; }
      case 'siridel': { // 1.22.1: with Undo, like every delete
        const id = siriCur, l0 = siriNotes(), i0 = l0.findIndex(x => x.id === id), gone = i0 < 0 ? null : l0[i0];
        if (id) siriDone(id); if (settings.nyHide && settings.nyHide['siri:' + id]) { delete settings.nyHide['siri:' + id]; persist(); }
        const n = siriShown()[0]; if (!n || !openSiriNote(n.id)) { closeLayer(); if (n) render(); else openCapture(''); }
        if (gone) { setUndo(() => { const l = siriNotes(); if (!l.some(x => x.id === gone.id)) { l.splice(Math.min(i0, l.length), 0, gone); siriKeep(l); } if (!layer) render(); }); undoSpot = null; snack('Siri note deleted', 'undo'); } else toast('Siri note deleted');
        break; }
      case 'siricopy': try { await navigator.clipboard.writeText(siriPrompt(settings.sheetUrl)); ui.siriCopied = 'prompt'; openSettings('siri'); } catch (_) { toast('Couldn’t copy. Press and hold the text to copy it.'); } break;
      case 'sirilink': try { await navigator.clipboard.writeText(settings.sheetUrl); ui.siriCopied = 'link'; openSettings('siri'); } catch (_) { toast('Couldn’t copy the link'); } break;
      case 'manyedit': editMany(Number(el.dataset.i)); break;
      case 'manyback': manyBack(); break;
      case 'manyoff': case 'manyput': { const d = quickMany && quickMany[Number(el.dataset.i)]; if (d) { d.off = el.dataset.act === 'manyoff'; renderQuick(quickDraft); } break; }
      case 'manyone': joinMany(); break;
      case 'groupsplit': splitGroup(); break;
      case 'wherepick': {
        if (layer && layer.kind === 'review' && draft && draft.where) { readFields(); setWhere(draft, el.dataset.w); openReview(); break; }
        const n = Number(el.dataset.n) || 0, d = (quickMany || (quickDraft ? [quickDraft] : [])).find(x => x && x.where && (x.scanN || 0) === n);
        if (d) { setWhere(d, el.dataset.w); renderQuick(quickDraft); }
        break;
      }
      case 'pastopen': openPast(); break;
      case 'pastmove': movePast(); break;
      case 'pastleave': settings.seen119past = true; pastFlows.v = null; persist(); closePicker(); render(); toast('Left as they were'); break;
      case 'leftadd': { const e = entries.find(x => x.id === el.dataset.id); if (e && e.type === 'transfer' && layer && layer.kind === 'recap') { layer.added[e.id] = e.sub; e.type = 'expense'; e.bucket = 'misc'; e.sub = null; if (settings.recapInsight) delete settings.recapInsight[layer.m]; enqueue({ op: 'upsert', id: e.id, entry: e }); persist(); sync(false); openRecap(layer.m); } break; }
      case 'leftundo': { const e = entries.find(x => x.id === el.dataset.id); if (e && layer && layer.kind === 'recap' && layer.added[e.id]) { e.type = 'transfer'; e.bucket = 'transfers'; e.sub = layer.added[e.id]; delete layer.added[e.id]; if (settings.recapInsight) delete settings.recapInsight[layer.m]; enqueue({ op: 'upsert', id: e.id, entry: e }); persist(); sync(false); openRecap(layer.m); } break; }
      case 'whopick': { const d = quickDraft; if (d && d.whoAsk) { whoApply(d, el.dataset.v); renderQuick(quickDraft); } break; }
      case 'flowpick': { const i = Number(el.dataset.i); const d = i >= 0 ? quickMany && quickMany[i] : quickDraft; if (d && d.flowAsk) { setFlow(d, el.dataset.v); d.flowAsk.touched = true; flowRemember(d); d.titleEdited = d.titleEdited || false; renderQuick(quickDraft); } break; }
      case 'curpick': { const c = el.dataset.c, l = el.dataset.l; const rs = (quickMany || (quickDraft ? [quickDraft] : [])).filter(d => d.curAsk && (!l || d.curAsk.local === l)); rs.forEach(d => setMoney(d, c)); if (rs[0]) curPickMem = { local: rs[0].curAsk.local, sel: c, at: Date.now() }; if (quickDraft) renderQuick(quickDraft); break; }
      case 'askkeep': askAnswer(false); break;
      case 'scanretry': { const j = scanJobs.find(x => x.n === Number(el.dataset.n)); if (j) { const was = scanStop; scanJobs.forEach(x => { if (x === j || (was && x.state === 'fail' && x.err === was)) { x.state = 'wait'; x.err = null; } }); scanStop = null; scanList(); pumpScans(); } break; }
      case 'scanrm': { const n = Number(el.dataset.n); scanJobs = scanJobs.filter(x => { if (x.n !== n) return true; if (x.url) try { URL.revokeObjectURL(x.url); } catch (_) {} return false; }); if (scanJobs.length) scanList(); else openCapture('', { mode: 'scan' }); break; }
      case 'scanskip': openCapture('', { mode: 'scan' }); snack('Not saved'); break;
      case 'scannew': if (quickDraft) { quickDraft.repeat = null; renderQuick(quickDraft); } break;
      case 'asktheirs': askAnswer(true); break;
      case 'quickedit': if (!quickDraft) { const b = $('#say'); if (!b || !b.value.trim()) break; quickDraft = buildDraft(b.value.trim()); } draft = quickDraft; editingId = null; openReview(); break;
      case 'toreview': toReview(); break;
      case 'qlaunch': settings.quickLaunch = !settings.quickLaunch; persist(); openSettings(); break;
      case 'aitog': { const k = el.dataset.k; if (['aiSort', 'aiScan', 'aiRecap'].includes(k)) { settings[k] = settings[k] === false; persist(); openSettings(); } break; }
      case 'erase': {
        const waiting = settings.sheetUrl && queue.length ? ` ${queue.length} change${queue.length > 1 ? 's haven’t' : ' hasn’t'} reached your sheet yet and will be lost.` : '';
        const keep = settings.sheetUrl ? ' Your Google Sheet keeps its copy, and you can restore from it.' : ' You have no Google Sheet, so only a backup file can bring them back.';
        if (!confirm(`Erase all ${plural(entries.length, 'entry', 'entries')} and your settings from this phone?${keep}${waiting}`)) break;
        if (!confirm('Are you sure? This can’t be undone on this phone.')) break;
        // 1.22: every xt_ key (Siri notes and anything newer too), not a list that has to be kept up to date
        try { const ks = Object.values(K).concat([GK, GM]); for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('xt_')) ks.push(k); } ks.forEach(k => localStorage.removeItem(k)); } catch (_) {}
        location.reload(); break;
      }
      case 'recapture': { const sc = draft && draft.fromScan; const raw = draft && draft.raw; closeLayer(); openCapture(sc ? '' : raw || '', { mode: sc ? 'scan' : 'speak' }); break; }
      case 'trip': closeLayer(); openTrip(); break;
      case 'tripopen': openTripSheet(el.dataset.id); break;
      case 'tripdel': openTripDelete(el.dataset.id); break;
      case 'tripdelall': openTripDeleteAll(el.dataset.id); break;
      case 'tripdokeep': deleteTrip(el.dataset.id, false); break;
      case 'tripdoall': deleteTrip(el.dataset.id, true); break;
      case 'tripsee': closePicker(); closeLayer(); ui.view = 'activity'; ui.actTrip = el.dataset.id; ui.actQ = ''; ui.actDay = null; ui.actFilter = 'all'; render(); window.scrollTo(0, 0); break;
      case 'tripclear': ui.actTrip = null; render(); break;
      case 'triprename': {
        const t = tripById(el.dataset.id); if (!t) break;
        showSheet(`<div class="grab"></div><h1 style="font-size:17px">Rename trip</h1><input class="setin" id="tripName" value="${esc(t.name || t.country)}" maxlength="60" autocapitalize="words"><button class="btn" data-act="tripnamesave" data-id="${esc(t.id)}">Save</button><button class="btn ghost" data-act="tripopen" data-id="${esc(t.id)}">Cancel</button>`);
        const i = $('#tripName'); if (i) i.focus(); break;
      }
      case 'tripnamesave': {
        const t = tripById(el.dataset.id); const v = String((($('#tripName') || {}).value) || '').trim().slice(0, 60);
        if (t && v) { t.name = v; t.nameAt = Date.now(); settings.ctxAt = 0; persist(); render(); if (layer && layer.kind === 'settings') openSettings('money'); }
        openTripSheet(el.dataset.id); break;
      }
      case 'tripc': tripForm.country = el.dataset.c; tripForm.q = ''; openTrip(); break;
      case 'tripl': { const p = $('#tripEndPick'); if (p) tripForm.end = p.value; tripForm.len = el.dataset.l; openTrip(); break; }
      case 'tripw': { const pl = $('#tripPlace'); if (pl) tripForm.place = pl.value; tripForm.who = el.dataset.w === '1' ? 'family' : el.dataset.w === 'f' ? 'friends' : 'solo'; tripForm.withFamily = tripForm.who === 'family'; openTrip(); break; }
      case 'tripkind': ui.tripKind = el.dataset.k || null; if (layer && layer.kind === 'tripview') openTripView(layer.id); break;
      case 'tripsetwho': { const t = activeTrip(); if (!t) break; t.who = el.dataset.w; t.withFamily = t.who === 'family'; t.group = t.group || []; settings.ctxAt = 0; persist(); openTripView(t.id); render(); if (t.who === 'friends' && !t.group.length) openGroupSheet(t.id); break; }
      case 'tripgroup': openGroupSheet(el.dataset.id); break;
      case 'gpdone': { const id = gp && gp.sheetTrip; const i = $('#gpName'); if (i && i.value.trim() && gp) { const r = gpAdd(i.value); if (r === 'dupe') { openGroupSheet(id); break; } }
        gp = null; settings.ctxAt = 0; persist(); closePicker(); if (layer && layer.kind === 'tripview') openTripView(layer.id); render(); sync(false); break; }
      case 'gpadd': { if (!gp) break; const pl = $('#tripPlace'); if (pl && tripForm) tripForm.place = pl.value; const r = gpAdd(($('#gpName') || {}).value); persist(); gpRefresh(); if (r === 'added' || r === 'in') { const i = $('#gpName'); if (i) i.focus(); } break; }
      case 'gpsame': if (gp && gp.dupe) { gp.list.push(gp.dupe.name); gp.dupe = null; persist(); gpRefresh(); } break;
      case 'gpother': if (gp && gp.dupe) { gp.dupe.other = true; gpRefresh(); const i = $('#gpName2'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } break;
      case 'gpadd2': { if (!gp || !gp.dupe) break; const i = $('#gpName2'); const v = String((i || {}).value || '').trim().replace(/\s+/g, ' ').slice(0, 60);
        if (!v || knownPeople().concat(gp.list).some(p => personKey(p) === personKey(v))) { fieldError(i || '#gpName', v ? `You already have someone called ${v}` : 'Type a name'); break; }
        gp.list.push(v.charAt(0).toUpperCase() + v.slice(1)); gp.dupe = null; persist(); gpRefresh(); break; }
      case 'gptoggle': { if (!gp) break; const pl = $('#tripPlace'); if (pl && tripForm) tripForm.place = pl.value; const v = el.dataset.v; const i = gp.list.findIndex(x => personKey(x) === personKey(v)); if (i >= 0) gp.list.splice(i, 1); else gp.list.push(v); persist(); gpRefresh(); break; }
      case 'gpmore': if (gp) { gp.more = true; gpRefresh(); } break;
      case 'tripstart': startTrip(); break;
      case 'tripend': endTrip(); break;
      case 'tripsnooze': { const t = activeTrip(); if (t) { if (t.end && t.end < todayYmd()) t.end = todayYmd(); const d = new Date(); d.setDate(d.getDate() + 1); t.askAfter = ymd(d); t.sawAway = t.sawAway && tz() !== settings.homeTz; persist(); render(); } break; }
      case 'tripfam': { const t = activeTrip(); if (t) { t.withFamily = !t.withFamily; persist(); openTrip(); } break; }
      case 'kbfocus': { const b = $('#say'); if (b) { b.focus(); const n = b.value.length; b.setSelectionRange(n, n); } break; }
      case 'pickchoice': {
        const d = quickDraft || draft; if (!d || !d.choices) break;
        const c = d.choices[Number(el.dataset.i)]; d.bucket = c.bucket; d.sub = c.sub; d.choices = null; d.warnBucket = false; d.confident = true;
        if (d.raw) { learnFrom(d.raw, c.bucket, c.sub, learn); settings.ctxAt = 0; persist(); }
        if (d.raw && !d.titleEdited && !((d.pieces && d.titleFor === d.type) || (d.aiTitle && d.aiTitle === d.type))) { const ds = window.XT.describe(d.raw, d); d.title = ds.title; }
        if (quickDraft === d) renderQuick(d); else openReview();
        break;
      }
      case 'addmed': case 'addperson': {
        const n = String(el.dataset.n || '').trim(); if (!n) break;
        const mi = () => { const i = BUCKETS.findIndex(b => b.id === 'misc'); return i < 0 ? BUCKETS.length : i; };
        if (a === 'addmed') {
          const label = n + "'s Medical";
          if (!BUCKETS.some(b => b.label.toLowerCase() === label.toLowerCase())) BUCKETS.splice(mi(), 0, { id: 'c_' + uid(), label, color: '#F2A7B5', subs: [] });
        } else {
          let fam = bucketById('family');
          if (!fam) { fam = { id: 'family', label: 'Family', color: '#E6E8EB', subs: ['Health Insurance', 'Others'] }; BUCKETS.splice(mi(), 0, fam); }
          if (!fam.subs.some(x => x.toLowerCase() === n.toLowerCase())) { const hi = fam.subs.findIndex(x => /^(health insurance|others)$/i.test(x)); fam.subs.splice(hi < 0 ? fam.subs.length : hi, 0, n); }
        }
        saveBuckets(); sync(false);
        const d = quickDraft || draft;
        if (d && quickDraft === d) showQuickPreview(); else if (d) { const re = buildDraft(d.raw || ''); d.bucket = re.bucket; d.sub = re.sub; d.title = re.title; d.offerMed = null; d.offerPerson = null; openReview(); }
        toast(a === 'addmed' ? `Added ${n}’s Medical` : `Added ${n} to Family`);
        break;
      }
      case 'addmissing': {
        const d = quickDraft || draft; if (!d || !d.missing) break;
        const def = d.missing === 'travel' ? window.XT.TRAVEL_BUCKET : window.XT.DEFAULT_BUCKETS.find(b => b.id === d.missing); // 1.22: Travel can be offered too (B111)
        if (def && settings.redirects) { delete settings.redirects[def.id]; window.XT.setRedirects(settings.redirects); }
        if (def && !bucketById(def.id)) { const pi = BUCKETS.findIndex(b => b.id === 'personal'), mi = BUCKETS.findIndex(b => b.id === 'misc'); BUCKETS.splice(def.id === 'travel' && pi >= 0 ? pi + 1 : mi < 0 ? BUCKETS.length : mi, 0, JSON.parse(JSON.stringify(def))); saveBuckets(); }
        if (quickDraft === d) showQuickPreview(); else { const re = buildDraft(d.raw || ''); d.bucket = re.bucket; d.sub = re.sub; d.missing = null; openReview(); }
        toast('Added ' + (def ? def.label : 'bucket'));
        break;
      }
      case 'manual': openManual(false); break;
      case 'again': { const sc = draft && draft.fromScan; closeLayer(); openCapture('', { mode: sc ? 'scan' : 'speak' }); break; }
      case 'close': { const wasReview = layer && layer.kind === 'review'; const from = layer && layer.from; if (layer && layer.kind === 'capture') dropScans(); closeLayer(); render(); if (wasReview) backToList(); else if (from) { layer = from; refreshLayer(); } else reviewFrom = null; break; }
      case 'settings': closePicker(); openSettings(''); break;
      case 'month': {
        const n = Number(el.dataset.n); const next = shiftMonth(ui.month, n);
        if (next > todayYmd().slice(0, 7)) break;
        ui.month = next; ui.actDay = null; render(); break;
      }
      case 'year': { const n = ui.statsYear + Number(el.dataset.n); if (n > new Date().getFullYear()) break; ui.statsYear = n; render(); break; }
      case 'actmode': ui.actMode = el.dataset.m; render(); break;
      case 'filter': ui.actFilter = el.dataset.f; render(); break;
      case 'day': ui.actDay = el.dataset.d && el.dataset.d !== ui.actDay ? el.dataset.d : null; render(); break;
      case 'billask': { const i = Number(el.dataset.i); const d = i === -2 ? draft : i >= 0 ? quickMany && quickMany[i] : quickDraft; if (!d || !d.billAsk) break; d.billAsk.on = el.dataset.v === '1';
        if (i === -2) { el.setAttribute('aria-checked', String(d.billAsk.on)); el.dataset.v = d.billAsk.on ? '0' : '1'; } else renderQuick(quickDraft); break; }
      case 'actrange': openRange(); break;
      case 'actrangex': ui.actRange = null; ui.actDay = null; render(); break;
      case 'rangepick': { document.querySelectorAll('[data-act=rangepick]').forEach(x => { const on = x === el; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); const c = $('#rangeCustom'); if (c) c.style.display = el.dataset.v === 'custom' ? '' : 'none'; break; }
      case 'rangeok': {
        const on = document.querySelector('[data-act=rangepick].on'), v = on ? on.dataset.v : 'month';
        if (v === 'custom') { const f = ($('#rg_from') || {}).value, t = ($('#rg_to') || {}).value; if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '') || !/^\d{4}-\d{2}-\d{2}$/.test(t || '')) { fieldError('#rg_from', 'Pick both dates'); break; } ui.actRange = { from: f, to: t }; }
        else ui.actRange = v === 'month' ? null : v;
        ui.actDay = null; closePicker(); render(); window.scrollTo(0, 0); break;
      }
      case 'export': openExport(); break;
      case 'expcsv': closePicker(); exportCsv(); break;
      case 'exppdf': { closePicker(); snack('Making your PDF…'); try { const ok = await exportPdf(); if (ok) hideSnack(); } catch (_) { snack('Couldn’t make the PDF. Try a shorter range.', 'warn'); } break; }
      case 'statstab': ui.statsTab = el.dataset.t; try { localStorage.setItem('xt_statstab', ui.statsTab); } catch (_) {} render(); window.scrollTo(0, 0); break;
      case 'gobudgets': case 'gobills': ui.statsTab = a === 'gobills' ? 'bills' : 'budget'; try { localStorage.setItem('xt_statstab', ui.statsTab); } catch (_) {} closePicker(); ui.view = 'stats'; render(); window.scrollTo(0, 0); break;
      case 'billseg': ui.billSeg = el.dataset.s; render(); break;
      case 'billadd': openBill(null); break;
      case 'billopen': openBill(el.dataset.id); break;
      case 'billspot': { const sp = spottedBills()[Number(el.dataset.i)]; if (sp) openBill(null, { name: sp.name, amount: sp.amount, bucket: sp.bucket, sub: sp.sub, day: Math.min(31, sp.day) }); break; }
      case 'billnospot': { const sp = spottedBills()[Number(el.dataset.i)]; if (sp) { settings.billNo = (settings.billNo || []).concat([sp.key]).slice(-60); persist(); render(); } break; }
      case 'billmode': { if (!billDraft) break; billDraft.auto = el.dataset.a === '1'; document.querySelectorAll('[data-act=billmode]').forEach(x => { const on = x === el; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); break; }
      case 'billabout': { const on = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', String(on)); if (billDraft) billDraft.about = on; break; }
      case 'billsave': saveBillDraft(); break;
      case 'billlog': {
        const b = billsAll().find(x => x.id === el.dataset.id); if (!b) break; const bm = /^\d{4}-\d{2}$/.test(el.dataset.m || '') ? el.dataset.m : billMonth(b);
        // 1.22: "Log it now" in the bill's sheet logs the amount typed there (the bill itself keeps its amount)
        const f = el.closest('#pickerSheet') && $('#bl_amt'), ta = f && f.value !== f.defaultValue ? amtIn(f.value) : 0;
        const had = billEntry(b, bm); const e = logBill(b, false, bm, ta > 0 ? Math.round(ta * 100) / 100 : 0); closePicker(); billDraft = null;
        if (!had) setUndo(() => removeEntry(e.id));
        render(); toast(`Logged ${b.name}, ${money(e.amount)}`, !had); break;
      }
      case 'billskip': {
        const b = billsAll().find(x => x.id === el.dataset.id); if (!b) break; const m = /^\d{4}-\d{2}$/.test(el.dataset.m || '') ? el.dataset.m : billMonth(b);
        const sk = settings.billSkips = Object.assign({}, settings.billSkips); sk[b.id] = [...new Set((sk[b.id] || []).concat([m]))].slice(-24);
        saveBills(billsAll()); closePicker(); render();
        setUndo(() => { settings.billSkips[b.id] = (settings.billSkips[b.id] || []).filter(x => x !== m); touchSetup(); });
        toast(`Skipped ${b.name} for ${MONTHS[Number(m.slice(5)) - 1]}`, true); break;
      }
      case 'billdel': {
        const list = billsAll(), b = list.find(x => x.id === el.dataset.id); if (!b) break;
        saveBills(list.filter(x => x.id !== b.id)); closePicker(); billDraft = null; render();
        setUndo(() => { settings.bills = billsAll().filter(x => x.id !== b.id).concat([b]); touchSetup(); });
        toast(`Deleted ${b.name}. What you logged stays.`, true); break;
      }
      case 'speriod': ui.statsPeriod = el.dataset.p; if (el.dataset.p === 'year') ui.statsYear = Number(ui.month.slice(0, 4)); render(); break;
      case 'sbucket': ui.bvSub = null; ui.bvTab = null; openBucketView(el.dataset.b); break;
      case 'bopen': ui.statsPeriod = 'month'; ui.month = todayYmd().slice(0, 7); ui.bvSub = null; ui.bvTab = null; openBucketView(el.dataset.b); window.scrollTo(0, 0); break;
      case 'selon': startSelect(null); break;
      case 'actmore': ui.actLimit = (ui.actLimit || 200) + 400; render(); break;
      case 'selx': endSelect(); break;
      case 'selall': { const all = selVisible(); const every = all.length && all.every(id => selIds && selIds.has(id)); selIds = new Set(every ? [] : all); selRefresh(); break; }
      case 'seldel': if (selIds && selIds.size) deleteMany([...selIds]); break;
      // 1.22: Recently deleted
      case 'binopen': closePicker(); endSelect(); openBin(); break;
      case 'binitem': binSheet(el.dataset.id); break;
      case 'binrestore': binRestore(el.dataset.id, !!el.dataset.edit); break;
      case 'binpurge': binPurgeAsk(el.dataset.id); break;
      case 'binpurgeok': { const g = binPurge([el.dataset.id]); if (g.length) snack(`Deleted ${binTitle(g[0].e[0])} for good`, 'ok'); break; }
      case 'binall': { const n = binList().length; if (!n) break; showSheet(`<div class="grab"></div><h1 style="font-size:18px;text-align:center">Delete all ${n} for good?</h1><div class="small muted" style="text-align:center;line-height:1.5">You can’t get ${n === 1 ? 'it' : 'them'} back after this${settings.sheetUrl ? ', on this phone or your other one' : ''}.</div><button class="btn" data-act="binallok" style="background:var(--bad);border-color:var(--bad);color:#1A0B09">Delete all for good</button><button class="btn ghost" data-act="closepicker">Keep ${n === 1 ? 'it' : 'them'}</button>`); break; }
      case 'binallok': { binPurge(binList().map(b => b.e[0].id)); snack('Recently deleted is empty', 'ok'); break; }
      case 'selmove': if (selIds && selIds.size) showSheet(`<div class="grab"></div><h1 style="font-size:18px">Move ${selIds.size} to</h1><div class="list" style="margin-top:12px;max-height:60vh;overflow-y:auto">${BUCKETS.map(b => `<button class="item" data-act="selmoveto" data-b="${esc(b.id)}"><div class="badge" style="background:${alpha(b.color, .14)}">${bicon(b.id, b.color, 18)}</div><span class="grow">${esc(b.label)}</span>${ICON.chev}</button>`).join('')}</div>`); break;
      case 'selmoveto': if (selIds) moveMany([...selIds], el.dataset.b); break;
      case 'bvsub': ui.bvSub = ui.bvSub === el.dataset.k ? null : (el.dataset.k || null); openBucketView(layer.id); break;
      case 'bvtab': ui.bvTab = el.dataset.t; ui.bvSub = null; openBucketView(layer.id); break;
      case 'mpick': openMonthPicker(el.dataset.k); break;
      case 'mpy': if (mpick) openMonthPicker(mpick.k, mpick.y + Number(el.dataset.n)); break;
      case 'mgo': monthGo(el); break;
      case 'awaygo': if (quickDraft) { quickDraft.awayGo = el.dataset.w; quickSave(); } break;
      case 'bvnav': { if (ui.statsPeriod === 'year') { const y = ui.statsYear + Number(el.dataset.n); if (y <= new Date().getFullYear()) ui.statsYear = y; } else { const m = shiftMonth(ui.month, Number(el.dataset.n)); if (m <= todayYmd().slice(0, 7)) ui.month = m; } ui.bvSub = null; openBucketView(layer.id); render(); break; }
      case 'person': openPerson(el.dataset.k); break;
      case 'repay': {
        const p = loanBook()[el.dataset.k]; if (!p) break;
        const theyOwe = p.net > 0;
        draft = { type: theyOwe ? 'repaid_to_me' : 'repaid_by_me', amount: Math.abs(p.net), currency: HOME(), rate: 1, date: todayYmd(), bucket: 'loans', sub: null, person: p.name, note: '', raw: '', split: null };
        parsedCat = null; editingId = null; openReview(); break;
      }
      case 'edit': reviewFrom = layer && ['tripview', 'bview', 'person'].includes(layer.kind) ? Object.assign({}, layer) : null; editEntry(el.dataset.id); break;
      case 'dtype': changeType(el.dataset.t); break;
      case 'cur': {
        readFields();
        const recent = entries.slice(-200).map(e => e.currency).filter(c => c && c !== HOME());
        const opts = [...new Set([HOME(), activeTrip() && activeTrip().currency, 'USD', ...recent].filter(Boolean))].slice(0, 6);
        draft.currency = whereWait(draft) ? opts[0] : opts[(opts.indexOf(draft.currency) + 1) % opts.length]; draft.rate = rateFor(draft.currency) || null;
        if (draft.where) { const w = draft.where; w.pick = draft.currency === HOME() ? 'home' : draft.currency === w.trip ? 'trip' : 'other'; if (w.pick !== 'other') draft.tripTag = w.pick === 'trip'; } // picking the money here answers it too
        openReview(); wantRate(draft); break;
      }
      case 'addsplit': readFields(); draft.split = { person: '', share: draft.amount ? round2(draft.amount / 2) : null }; openReview(); break;
      case 'nosplit': readFields(); draft.split = null; openReview(); break;
      case 'addsplitn': { readFields(); draft.split = null; const t = activeTrip(); const g = draft.tripTag !== false && t ? (t.group || []) : []; draft.splitN = { n: g.length ? g.length + 1 : 2, payer: 'me', names: g.slice() }; openReview(); const b = $('#splitBox'); if (b) b.scrollIntoView({ block: 'nearest' }); break; }
      case 'spremove': { const d = splitDraft(); if (!d) break; if (layer && layer.kind === 'review') readFields(); d.splitN = null; splitRedraw(); break; }
      case 'spn': { const d = splitDraft(); if (!d || !d.splitN) break; if (layer && layer.kind === 'review') readFields(); const sp = d.splitN; const n = Math.max(2, Math.min(30, (sp.n || (sp.names.length + 1 || 2) - 0) + (sp.n ? Number(el.dataset.d) : 0)));
        sp.n = n; if (sp.payer === 'me' && sp.names.length > n - 1) sp.names = sp.names.slice(0, n - 1); splitRedraw(); break; }
      case 'sppayer': { const d = splitDraft(); if (!d || !d.splitN) break; if (layer && layer.kind === 'review') readFields(); const sp = d.splitN; sp.payer = el.dataset.v; if (sp.payer !== 'me') sp.names = sp.names.filter(x => personKey(x) !== personKey(sp.payer)); splitRedraw(); break; }
      case 'spname': { const d = splitDraft(); if (!d || !d.splitN) break; if (layer && layer.kind === 'review') readFields(); const sp = d.splitN; const v = el.dataset.v; const i = sp.names.findIndex(x => personKey(x) === personKey(v));
        if (i >= 0) sp.names.splice(i, 1); else { sp.names.push(v); if (sp.n && sp.names.length > sp.n - 1) sp.n = sp.names.length + 1; if (!sp.n) sp.n = sp.names.length + 1; } splitRedraw(); break; }
      case 'spadd': { const d = splitDraft(); if (!d || !d.splitN) break; if (layer && layer.kind === 'review') readFields(); const sp = d.splitN; const raw = String(($('#spName') || {}).value || '').trim().replace(/\s+/g, ' ').slice(0, 60); if (!raw) { fieldError('#spName', 'Type a name'); break; }
        const name = knownPeople().find(x => personKey(x) === personKey(raw)) || raw.charAt(0).toUpperCase() + raw.slice(1);
        if (sp.payer === 'me') { if (!sp.names.some(x => personKey(x) === personKey(name))) { sp.names.push(name); if (!sp.n || sp.names.length > sp.n - 1) sp.n = sp.names.length + 1; } }
        else { sp.payer = name; if (!sp.n) sp.n = 2; }
        splitRedraw(); break; }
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
        if (!settings.incomeSources.some(s => s.toLowerCase() === v.toLowerCase())) { settings.incomeSources.push(v); touchSetup(); }
        persist();
        if (a === 'addsrc') { draft.sub = v; draft.warnBucket = false; closePicker(); openReview(); } else openSettings();
        sync(false);
        break;
      }
      case 'rmsrc': settings.incomeSources = settings.incomeSources.filter(s => s !== el.dataset.s); touchSetup(); persist(); openSettings(); sync(false); break;
      case 'save': saveDraft(); break;
      case 'delete': { const id = editingId; closeLayer(); backToList(); deleteWithUndo(id); draft = null; editingId = null; break; }
      case 'triptoggle': {
        const d = layer && layer.kind === 'capture' ? quickDraft : draft; if (!d) break;
        if (layer.kind === 'review') readFields();
        d.tripTag = !d.tripTag; d.tripTouched = true;
        if (layer.kind === 'capture') renderQuick(d); else openReview();
        break;
      }
      case 'undo': strip = null; clearTimeout(stripTimer); document.querySelectorAll('.undoC').forEach(x => x.remove()); runUndo(); { const t = $('#toast'); if (t) t.style.display = 'none'; } break;
      case 'swdel': deleteWithUndo(el.dataset.id); break;
      case 'settle': openSettle(el.dataset.t, el.dataset.p); break;
      case 'swopen': swx = { trip: el.dataset.id, step: 1, map: {} }; openSplitwise(1); break;
      case 'swclose': { const tid = swx && swx.trip; swx = null; closeLayer(); if (tid) openTripView(tid); break; }
      case 'swback': if (swx) { swx.error = null; openSplitwise(swx.step === 4 ? 3 : swx.step - 1); } break;
      case 'swme': { swx.me = Number(el.dataset.j); const pool = knownPeople(); const grp = (tripById(swx.trip) || {}).group || [];
        swx.data.members.forEach((m, j) => { if (j === swx.me) return; const first = m.split(/\s+/)[0].toLowerCase(); const hit = grp.find(p => personKey(p) === personKey(m)) || pool.find(p => personKey(p) === personKey(m)) || grp.find(p => p.split(/\s+/)[0].toLowerCase() === first) || pool.find(p => p.split(/\s+/)[0].toLowerCase() === first); swx.map[j] = hit || ''; });
        openSplitwise(3); break; }
      case 'swcheck': openSplitwise(4); break;
      case 'swdo': swImport(); break;
      case 'welcomex': settings.welcome = null; persist(); render(); break;
      case 'issuex': if (issue) { issue.hidden = true; if (issue.kind === 'rates') { rateFixNo = true; settings.rateFixSkip = [...new Set((settings.rateFixSkip || []).concat(badRateEntries().map(e => e.id)))].slice(-500); persist(); } } render(); break;
      case 'ratefix': fixRates(); break;
      case 'tripwhen': if (tripForm) { const sp = $('#tripStartPick'); if (sp) tripForm.startOn = sp.value; const pl = $('#tripPlace'); if (pl) tripForm.place = pl.value; tripForm.when = el.dataset.w; tripForm.needStart = false; openTrip(); } break;
      case 'tripaskno': { const a = tripAsk && tripAsk.a; if (a) { settings.notTrip = Object.assign({}, settings.notTrip); const d = new Date(); d.setDate(d.getDate() + 14); settings.notTrip[a.id] = ymd(d); persist(); } tripAsk = null; closePicker(); break; }
      case 'tripaskplan': if (tripAsk) { const { a, ids } = tripAsk; tripAsk = null; planTripFrom(a, ids, el.dataset.w); } break;
      case 'tripaskadd': if (tripAsk) { const t = tripById(el.dataset.id); const { a, ids } = tripAsk; tripAsk = null; closePicker(); if (t) { const ch = tagIntoTrip(t, ids, a, false); persist(); render(); sync(false); if (ch.length) { setUndo(() => { for (const o of ch) upsert(o); }); toast(`Added to ${tripName(t)}`, true); } } } break;
      case 'tripgo': goPlanned(el.dataset.id); if (layer && layer.kind === 'tripview') openTripView(el.dataset.id); toast('Travel mode on'); break;
      case 'tripgolater': { const t = (settings.trips || []).find(x => x.id === el.dataset.id); if (t) { const d = new Date(); d.setDate(d.getDate() + 1); t.askAfter = ymd(d); persist(); render(); } break; }
      case 'tzno': settings.tzAsked = tz(); persist(); render(); break;
      case 'tzstart': { const z = awayTz(); settings.tzAsked = tz(); persist(); tripForm = null; if (z && z.c) tripForm = { country: z.c[0], len: '7', end: '', who: 'solo', group: [], place: '', when: 'now' }; openTrip(); break; }
      case 'settledo': doSettle(el.dataset.t, el.dataset.p, el.dataset.v === 'part'); break;
      case 'swbucket': { const id = el.dataset.id; closeSwipes(); editEntry(id); const e = entries.find(x => x.id === id); if (e && (e.type === 'expense' || e.type === 'refund')) { pickOpen = null; openPicker(); } break; }
      case 'sync': { if (syncUi === 'busy') break; syncShow('busy'); const ok = await sync(true); syncShow(ok ? 'ok' : 'fail'); break; } // 1.22.1: "Syncing…" until it's really done, then "✓ Synced"
      case 'gemon': {
        const k = (($('#gemKey') || {}).value || '').trim();
        if (!k) { fieldError('#gemKey', 'Paste your key first'); break; }
        // Google's keys start with "AIza" (older) or "AQ." (from mid-2026); Google itself checks the rest
        if (!/^(?:AIza[\w-]{20,}|AQ\.[\w.-]{20,})$/.test(k)) { fieldError('#gemKey', 'That doesn’t look like a Gemini key. It starts with “AQ.” or “AIza”.'); break; }
        busy(el, 'Checking your key with Google…');
        let j = null; try { localStorage.setItem(GK, k); j = await phoneAI({ ping: true }, 20000); } catch (_) { j = null; }
        const inp = $('#gemKey'); if (inp) inp.value = '';
        if (j && j.ok) { gemTrouble(j); settings.aiOn = true; settings.gemLocked = false; persist(); busyDone(el); openSettings('gemini'); snack('Gemini connected'); break; }
        try { localStorage.removeItem(GK); } catch (_) {}
        busyDone(el, null, j && j.error === 'key' ? 'Google didn’t accept that key. Check it and try again.'
          : j && j.error === 'blocked' ? 'That key is locked to a different website. Add sj88-tech.github.io/* to it in Google Cloud.'
          : j && (j.error === 'busy' || j.minute) ? 'Gemini is busy right now. Wait a moment and try again.'
          : j && j.error === 'limit' ? 'Google says the key is out of quota. Check billing in AI Studio.'
          : j && j.error === 'gone' ? 'Gemini isn’t available for this key or in your country. Check the key in AI Studio.'
          : 'Couldn’t reach Gemini just now. Check your connection and try again.');
        break;
      }
      case 'gemlocked': settings.gemLocked = true; persist(); openSettings('gemini'); break;
      case 'gemoff': {
        if (!confirm('Disconnect Gemini? Sterling will sort with its own rules, and scanning bills turns off. You can connect again any time.')) break;
        try { localStorage.removeItem(GK); localStorage.removeItem(GM); localStorage.removeItem(GT); } catch (_) {}
        if (settings.sheetUrl && settings.aiOn) { try { await sheetCall({ setGeminiKey: '' }, 15000); } catch (_) {} }
        settings.aiOn = false; persist(); toast('Gemini disconnected'); openSettings('gemini'); break;
      }
      case 'saveurl': {
        const v = ($('#sheetUrl').value || '').trim();
        if (v && !/^https:\/\/script\.google(usercontent)?\.com\//.test(v)) { fieldError('#sheetUrl', 'That doesn’t look like an Apps Script web app link'); break; }
        if (!v) { if (settings.sheetUrl) try { localStorage.removeItem('xt_seen'); } catch (_) {} settings.sheetUrl = ''; persist(); openSettings(); break; }
        busy(el, 'Testing…');
        const ok = await testUrl(v); // 1.22: test first, so a link that doesn't work never replaces the one that does
        if (!ok) { busyDone(el, null, 'Couldn’t reach the sheet. Check the link and that access is “Anyone”.'); break; }
        if (settings.sheetUrl !== v) try { localStorage.removeItem('xt_seen'); } catch (_) {}
        settings.sheetUrl = v; persist();
        busyDone(el); await sync(false);
        openSettings(); snack('Connected to your sheet'); break;
      }
      case 'resync': busy(el, 'Sending…'); for (const e of entries) enqueue({ op: 'upsert', id: e.id, entry: e, fill: true }, true); persist(); await sync(true); busyDone(el); break;
      case 'backup': if (await shareOrDownload('Sterling backup.json', JSON.stringify({ app: 'sterling', version: VERSION, exportedAt: new Date().toISOString(), entries, settings: Object.assign({}, settings, { sheetUrl: settings.sheetUrl, unbacked: undefined, unbackedSince: undefined }), learn }, null, 1), 'application/json')) { settings.lastBackup = Date.now(); settings.backupSnooze = 0; settings.unbacked = []; settings.unbackedSince = 0; persist(); if (layer && layer.kind === 'settings') openSettings(); else if (!layer) render(); toast('Backed up'); } break;
      case 'remind': settings.backupRemind = ['daily', 'weekly', 'off', 'monthly'].includes(el.dataset.m) ? el.dataset.m : 'daily'; persist(); openSettings(); render(); break;
      case 'snooze': settings.backupSnooze = Date.now() + 2 * DAY; persist(); render(); break;
      case 'sheetguide': openSettings('sheet'); break;
      case 'guide_done': closeLayer(); render(); toast('You’re set. Tap the mic to log your first one.'); break;
      case 'guide_connect': { const ok = await connectSheet(($('#guideUrl') || {}).value, el, '#guideUrl'); if (ok) { if (layer && layer.from === 'setup') { closeLayer(); render(); } else openSettings(); } break; }
      case 'scripthelp': {
        const from = el.dataset.from || '';
        if (layer && layer.kind === 'whatsnew') { settings.seen118 = true; settings.seen119 = true; settings.seen1191 = true; settings.seen120 = true; settings.seen121 = true; settings.seen122 = true; if (!layer.plan) settings.seen117 = true; persist(); }
        if (layer && layer.kind === 'capture') { dropScans(); closeLayer(); }
        closePicker(); openScriptHelp(from); window.scrollTo(0, 0); break;
      }
      case 'scriptretry': fetchScript().then(() => openScriptHelp(), () => { openScriptHelp(); snack('Couldn’t get the script. Check your internet.', 'warn'); }); openScriptHelp(); break;
      case 'scriptcopy': {
        if (!scriptText) break;
        // straight away, inside the tap: Safari copies only then
        let copying; try { copying = navigator.clipboard.writeText(scriptText); } catch (e) { copying = Promise.reject(e); }
        try { await copying; scriptCopied = true; openScriptHelp(); toast(onIOS() ? 'Copied. Paste it on your Mac.' : 'Copied. Now paste it in Apps Script.'); }
        catch (_) { snack(onIOS() ? 'Couldn’t copy here. Use Send to my laptop instead.' : 'Couldn’t copy. Try again.', 'warn'); }
        break;
      }
      case 'scriptsend': {
        const share = { title: 'Update your Sterling sheet script', text: 'Open this on your laptop to update the script in your Sterling sheet.', url: SCRIPT_PAGE };
        if (navigator.share) { try { await navigator.share(share); break; } catch (e) { if (e && e.name === 'AbortError') break; } }
        try { await navigator.clipboard.writeText(SCRIPT_PAGE); toast('Link copied. Send it to yourself.'); } catch (_) { toast(SCRIPT_PAGE); }
        break;
      }
      case 'copytpl': try { await navigator.clipboard.writeText(TEMPLATE_COPY_URL); toast('Link copied. Open it on your laptop.'); } catch (_) { toast(TEMPLATE_COPY_URL); } break;
      case 'su_restore': {
        layer = { kind: 'restore' };
        $('#layer').innerHTML = `<div class="overlay" style="gap:16px">
          <div class="between"><button class="iconbtn" data-act="su_back0" aria-label="Back">${ICON.back}</button><h1 style="font-size:17px">Restore from your Sheet</h1><span style="width:44px"></span></div>
          <p class="muted" style="margin:0;line-height:1.5">Paste the Web app link of your Sterling sheet (it starts with script.google.com). Sterling brings back your entries, buckets, budgets and income sources.</p>
          <input class="setin" id="restoreUrl" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" autocorrect="off">
          <button class="btn" data-act="do_restore">Restore</button>
          ${FIND_LINK}</div>`;
        break;
      }
      case 'su_back0': openSetup(); break;
      case 'do_restore': {
        if (restoring) break; // the button says Restoring… until it's done
        restoring = true; const t0 = Date.now(), was = settings.sheetUrl;
        try {
          const ok = await connectSheet(($('#restoreUrl') || {}).value, el, '#restoreUrl', 'Restoring…');
          if (!ok) break;
          // 1.22: restored only once the sheet's entries really came; a failed answer is tried twice more
          for (let i = 0; i < 2 && !(lastPull && lastPull.at >= t0); i++) { await new Promise(r => setTimeout(r, 2000)); await sync(false); }
          if (!(lastPull && lastPull.at >= t0)) {
            settings.sheetUrl = was || ''; persist();
            busyDone(el, null, 'Couldn’t get your entries from the sheet yet. Check your internet and tap Restore again.'); break;
          }
          if (!lastPull.has) { // a new, empty sheet: nothing to bring back, so setup carries on as for a new phone
            settings.sheetUrl = was || ''; persist();
            busyDone(el, null, 'This sheet is empty, so there’s nothing to restore. Go back to set up Sterling, then connect this sheet in Settings › Backup.'); break;
          }
          busyDone(el); setup = null; settings.setupDone = true; persist(); closeLayer(); render(); toast(`Restored ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} from your sheet`);
        } finally { restoring = false; }
        break;
      }
      case 'su_safety': setup.safety = el.dataset.p; openSetup(); break;
      case 'csv': {
        const head = window.XT.SHEET_HEAD;
        const lines = [head].concat(sortDesc(entries.slice()).map(toRow)).map(r => r.map(csvCell).join(','));
        shareOrDownload(`sterling-${todayYmd()}.csv`, '\ufeff' + lines.join('\r\n'), 'text/csv'); break;
      }
      case 'addbackdefaults': {
        // brings back Sterling's original buckets and sub-buckets you're missing; keeps your names, colours and extras
        let added = 0;
        // the Travel bucket stands in for Fam Travel, unless you chose to keep the old set
        const oldSet = bucketById('famtravel') || settings.travel117 === 'kept';
        window.XT.DEFAULT_BUCKETS.map(d => d.id === 'famtravel' && !oldSet ? window.XT.TRAVEL_BUCKET : d).forEach((d, i) => {
          const have = bucketById(d.id);
          if (!have) {
            const nb = JSON.parse(JSON.stringify(d));
            // 1.22 (the owner's call): Family comes back with just Health Insurance and Others: no "Mom Allowance" for a mom you never named
            // (the old set, kept since 1.17, still gets its old Family)
            if (d.id === 'family' && !oldSet) nb.subs = nb.subs.filter(x => ['Health Insurance', 'Others'].includes(x));
            const mi = BUCKETS.findIndex(b => b.id === 'misc'); BUCKETS.splice(mi < 0 ? BUCKETS.length : mi, 0, nb); if (settings.redirects) delete settings.redirects[d.id]; added++; return;
          }
          // 1.22: a Family bucket with one sub per person (the starter set) doesn't get the old 'Mom/Dad/Brother Allowance' subs too
          // 1.22: and one brought back with just Health Insurance and Others doesn't get them on the next tap either (the old set still does)
          const perPerson = d.id === 'family' && !have.subs.some(s => / Allowance$/.test(s)) && (!oldSet || have.subs.some(s => !['Health Insurance', 'Others'].includes(s)));
          for (const s of d.subs) if (!(perPerson && / Allowance$/.test(s)) && !have.subs.includes(s) && !(have.aliases && Object.keys(have.aliases).includes(s))) { have.subs.push(s); added++; }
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
      case 'bdelete': readBucketForm(); openBucketDelete(); break;
      case 'bicon': readBucketForm(); bEdit.icon = el.dataset.i; openBucketEditor(bEdit.id); break;
      case 'bdelok': deleteBucket(el.dataset.to || bDel.guess); break;
      case 'bdelmove': deleteBucket(bDel.guess, bDel.moves); break;
      case 'bdelback': bDel = null; closePicker(); openBucketEditor('keep'); break;
      case 'bdelcancel': openBucketEditor('keep', false); break;
      case 'bdelto': deleteBucket(el.dataset.to); break;
      case 'bsuggest': {
        readBucketForm();
        if (!bEdit.label) { fieldError('#b_name', 'Give the bucket a name first'); break; }
        busy(el, 'Asking Gemini…');
        let j = null; try { j = await aiRequest({ suggestWords: { label: bEdit.label, subs: bEdit.subs.map(x => x.name).filter(Boolean), others: BUCKETS.filter(b => b.id !== bEdit.id).map(b => b.label) } }, 15000); } catch (_) {}
        if (j && j.ok && j.words) {
          bEdit.words = cleanWords([bEdit.words, (j.words || []).join(', ')].join(', '));
          for (const s of bEdit.subs) { const add = j.subWords && j.subWords[s.name]; if (add && add.length) s.words = cleanWords([s.words, add.join(', ')].join(', ')); }
          busyDone(el); openBucketEditor('keep', false); snack('Added suggestions. Edit them as you like.');
        } else busyDone(el, null, 'Gemini couldn’t suggest anything right now');
        break;
      }
      case 'su_next': readSetup(); if (setup.step === 4) finishSetup(); else { setup.step++; openSetup(); } break;
      case 'su_back': readSetup(); setup.step = Math.max(0, setup.step - 1); openSetup(); break;
      case 'su_addfam': readSetup(); openSetup(); { const f = $('#su_fam'); if (f) f.focus(); } break;
      case 'su_addsrc': readSetup(); openSetup(); { const f = $('#su_src'); if (f) f.focus(); } break;
      case 'su_rmfam': setup.family.splice(Number(el.dataset.i), 1); openSetup(); break;
      case 'su_rmsrc': setup.sources.splice(Number(el.dataset.i), 1); openSetup(); break;
      case 'su_plan': setup.plan = el.dataset.p; openSetup(); break;
      case 'su_skip': { const k = el.dataset.b; setup.skip = setup.skip || []; setup.skip = setup.skip.includes(k) ? setup.skip.filter(x => x !== k) : setup.skip.concat([k]); openSetup(); break; }
      case 'resetlearn': {
        const n = Object.keys(learn).length;
        showSheet(`<div class="grab"></div><div style="font-weight:600;color:var(--bright);font-size:16px">Forget ${n} learned word${n === 1 ? '' : 's'}?</div>
          <div class="small muted" style="line-height:1.5">Sterling goes back to its own rules for ${n === 1 ? 'that word' : 'those words'}. Your entries don’t change.</div>
          <div class="row"><button class="btn ghost" data-act="closepicker" style="flex:1;min-height:46px">Keep them</button><button class="btn danger" data-act="resetlearn2" style="flex:1;min-height:46px">Forget</button></div>`);
        break;
      }
      case 'resetlearn2': {
        const prev = learn; learn = {}; settings.ctxAt = 0; persist(); closePicker(); openSettings('advanced');
        setUndo(() => { learn = prev; settings.ctxAt = 0; if (layer && layer.kind === 'settings') openSettings('advanced'); });
        toast('Learned words forgotten', true); break;
      }
    }
  });
  // 1.17.5: tapping a number box puts the cursor at the end, so backspace works at once
  document.addEventListener('focusin', ev => {
    const t = ev.target; if (!(t instanceof HTMLInputElement) || t.inputMode !== 'decimal') return;
    setTimeout(() => { try { if (document.activeElement === t && t.selectionStart === t.selectionEnd) { const n = t.value.length; t.setSelectionRange(n, n); } } catch (e) { /* some inputs have no selection */ } }, 0);
  });
  let previewTimer = null; let searchTimer = null;
  document.addEventListener('input', ev => {
    const t = ev.target;
    if (layer && layer.kind === 'review' && /^f_/.test(t.id)) updateDerived();
    if (t.id === 'say') { clearTimeout(previewTimer); previewTimer = setTimeout(showQuickPreview, 700); warmAI(); }
    if (t.id === 's_name') { settings.name = t.value.trim(); persist(); }
    if (t.id === 'b_name') { const p = $('#bPrevName'); if (p) p.textContent = t.value.trim() || 'Name'; }
    if (t.id === 'actSearch') { ui.actQ = t.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => { const pos = t.selectionStart; render(); const n = $('#actSearch'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} } }, 250); return; }
    if (t.id === 'gpName' && gp) { gp.typed = t.value; return; }
    if (t.id === 'tripPlace' && tripForm) { tripForm.place = t.value; return; }
    if (t.id === 'tripSearch' && tripForm) { tripForm.q = t.value; const l = $('#tripList'); if (l) l.innerHTML = tripListHtml(tripForm); return; }
    if (t.dataset && t.dataset.rate) { const c = t.dataset.rate, n = numIn(t.value); if (isFinite(n) && n > 0) { settings.rates = Object.assign({}, settings.rates, { [c]: n }); if (c === 'USD' && HOME() === 'INR') settings.usdRate = n; const tr = activeTrip(); if (tr && tr.currency === c) tr.rateManual = true; settings.myRates = Object.assign({}, settings.myRates, { [c]: { rate: n, at: Date.now() } }); settings.ratesFor = settings.ratesFor || HOME(); settings.ctxAt = 0; persist(); }
      else if (!String(t.value).trim() && myRate(c)) { const live = (settings.ratesLive || {})[c]; settings.myRates = Object.assign({}, settings.myRates); delete settings.myRates[c]; if (live > 0) { settings.rates = Object.assign({}, settings.rates, { [c]: live }); if (c === 'USD' && HOME() === 'INR') settings.usdRate = live; } const tr = activeTrip(); if (tr && tr.currency === c) delete tr.rateManual; settings.ctxAt = 0; persist(); } } // 1.22: an empty box: back to today's rate
  });
  document.addEventListener('change', async ev => {
    if (ev.target.id === 'bl_type') { const r = $('#bl_bucketRow'); if (r) r.style.display = ev.target.value === 'investment' ? 'none' : ''; }
    if (ev.target.id === 'f_date') { const l = $('#f_dateLbl'); if (l) l.textContent = niceDay(ev.target.value); }
    const t = ev.target;
    if (t.id === 'swFile' && t.files && t.files[0] && swx) {
      const f = t.files[0];
      if (f.size > 2e6) { swx.error = 'That file is too big for a Splitwise export.'; openSplitwise(1); return; }
      const res = readSplitwise(await f.text());
      if (res.error) { swx.error = res.error; openSplitwise(1); return; }
      if (!res.rows.length) { swx.error = 'There are no expenses in this file.'; openSplitwise(1); return; }
      swx.data = res; swx.error = null; swx.me = null; openSplitwise(2); return;
    }
    if (t.dataset && t.dataset.swmap && swx) { swx.map[Number(t.dataset.swmap)] = t.value; return; }
    if (t.dataset && t.dataset.swdupe && swx && swx.plan) { const x = swx.plan.dupes[Number(t.dataset.swdupe)]; if (x) x.item.link = t.checked; return; }
    if (t.dataset && t.dataset.bdm && bDel) { const [bid, sb] = t.value.split('|'); const m = bDel.moves.get(t.dataset.bdm); if (m) { m.bucket = bid; m.sub = sb || null; m.sure = true; } return; }
    if (t.id === 'tripEnd') { const tr = activeTrip(); if (tr) { tr.end = t.value || null; tr.askAfter = null; persist(); openTripView(tr.id); } return; }

    if (t.id === 'homeCountry') {
      const c = countryById(t.value); if (!c) return;
      if (c[2] !== HOME() && entries.length && !confirm(`Your ${plural(entries.length, 'entry', 'entries')} are stored in ${HOME()}. Switch your home currency to ${c[2]}? Old amounts stay as they are; new ones are kept in ${c[2]}.`)) { t.value = settings.homeCountry; return; }
      settings.homeCountry = c[0]; settings.home = c[2]; settings.homePack = c[3] || settings.homePack || 'in'; homeRates(); settings.ctxAt = 0; persist();
      fetchRates().then(() => { if (layer && layer.kind === 'settings') openSettings(); render(); }); openSettings(); render(); return;
    }
    if (t.id === 'restore' && t.files && t.files[0]) {
      try {
        const j = JSON.parse(await t.files[0].text());
        if (!j || !Array.isArray(j.entries)) throw new Error('bad');
        const ids = new Set(entries.map(e => e.id)); let added = 0; const wasEmpty = !entries.length;
        for (const e0 of j.entries) if (e0 && e0.id && /^\d{4}-\d{2}-\d{2}$/.test(e0.date || '') && TYPES[e0.type] && typeof e0.amount === 'number' && isFinite(e0.amount) && !ids.has(e0.id)) { const e = cleanEntry(e0); entries.push(e); enqueue({ op: 'upsert', id: e.id, entry: e, fill: true }, true); added++; }
        if (j.learn && typeof j.learn === 'object') learn = Object.assign(window.XT.cleanLearn(j.learn), learn);
        if (j.settings && wasEmpty) {
          // a fresh install restoring a backup: bring back buckets, home currency, trips and preferences too
          const o = j.settings;
          if (Array.isArray(o.buckets) && o.buckets.length) { window.XT.setBuckets(o.buckets); settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); }
          if (o.home && /^[A-Z]{3}$/.test(o.home)) { settings.home = o.home; settings.homeCountry = o.homeCountry || settings.homeCountry; settings.homePack = o.homePack || settings.homePack; homeRates(); }
          if (o.redirects && typeof o.redirects === 'object') { settings.redirects = o.redirects; window.XT.setRedirects(o.redirects); }
          if (Array.isArray(o.trips)) settings.trips = cleanTrips(o.trips);
          // 1.22: the trip you were on when you backed up: current again if it hasn't ended, else with your past trips
          { const t = cleanTrip(o.trip, true);
            if (t && !activeTrip() && !(settings.tripsGone || []).includes(t.id) && !(settings.trips || []).some(x => x && x.id === t.id)) {
              if (!t.end || t.end >= todayYmd()) settings.trip = t;
              else { delete t.sawAway; delete t.rateManual; settings.trips = (settings.trips || []).concat([t]).sort((a, b) => String(a && a.start).localeCompare(String(b && b.start))).slice(-50); }
            } }
          if (Array.isArray(o.corrections)) settings.corrections = o.corrections.slice(-40);
          if (o.name && !settings.name) settings.name = String(o.name).slice(0, 40);
          if (o.rates && typeof o.rates === 'object' && !o.rates[HOME()] && (o.ratesFor || o.home || 'INR') === HOME()) settings.rates = Object.assign({}, o.rates, settings.rates);
        }
        if (j.settings) {
          settings.budgets = Object.assign({}, j.settings.budgets || {}, settings.budgets);
          const jm = j.settings.monthBudget; if (jm && Number(jm.amount) > 0 && !(MB().amount > 0)) settings.monthBudget = { amount: Number(jm.amount), family: !!jm.family, invest: !!jm.invest };
          for (const s of j.settings.incomeSources || []) if (!settings.incomeSources.includes(s)) settings.incomeSources.push(s);
          { const have = new Set(billsAll().map(b => b.id)); const add = (cleanBills(j.settings.bills) || []).filter(b => !have.has(b.id)); if (add.length) { settings.bills = billsAll().concat(add); touchSetup(); } }
          // 1.22: and the months you skipped (so a skipped bill isn't logged), and the spotted bills you said no to
          { const js = j.settings.billSkips; if (js && typeof js === 'object') { const o = Object.assign({}, settings.billSkips); for (const [k, v] of Object.entries(js)) if (Array.isArray(v)) { const id = String(k).slice(0, 24); o[id] = [...new Set((o[id] || []).concat(v.filter(x => /^\d{4}-\d{2}$/.test(x))))].sort().slice(-24); } settings.billSkips = o; touchSetup(); } }
          if (Array.isArray(j.settings.billNo)) settings.billNo = [...new Set((settings.billNo || []).concat(j.settings.billNo.filter(x => typeof x === 'string').map(x => x.slice(0, 60))))].slice(-60);
          if (!settings.sheetUrl && /^https:\/\/script\.google(usercontent)?\.com\//.test(j.settings.sheetUrl || '')) settings.sheetUrl = j.settings.sheetUrl;
        }
        if (layer && layer.kind === 'setup') {
          seenAll(j.settings && j.settings.travel117);
          if (!settings.buckets) { window.XT.setBuckets(window.XT.DEFAULT_BUCKETS); settings.buckets = JSON.parse(JSON.stringify(BUCKETS)); }
          settings.setupDone = true; setup = null; settings.lastBackup = Date.now(); persist(); closeLayer(); render();
          toast(`Welcome back · restored ${added} entr${added === 1 ? 'y' : 'ies'}`); sync(false);
        } else { persist(); toast(`Restored ${added} entr${added === 1 ? 'y' : 'ies'}`); openSettings(); sync(false); }
      } catch (_) { snack('That file isn’t a Sterling backup', 'warn'); }
    }
    if (t.id === 'f_sub' && draft) draft.sub = t.value;
    if ((t.id === 'scanCam' || t.id === 'scanPick' || t.id === 'scanMore') && t.files && t.files[0]) { const fs = Array.from(t.files); t.value = ''; addScans(fs); }
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && ['su_fam', 'su_src', 'newSub', 'su_name', 'newSrc2'].includes(ev.target.id)) { ev.preventDefault(); const map = { su_fam: 'su_addfam', su_src: 'su_addsrc', newSub: 'addsub', su_name: 'su_next', newSrc2: 'addsrc2' }; const b = document.querySelector(`[data-act="${map[ev.target.id]}"]`); if (b) b.click(); return; }
    if (ev.key === 'Enter' && ev.target.id === 'mb_amt') { ev.preventDefault(); const b = document.querySelector('[data-act="mbsave"]'); if (b) b.click(); return; }
    if (ev.key === 'Enter' && ev.target.id === 'lim_amt') { ev.preventDefault(); const b = document.querySelector('[data-act="limsave"]'); if (b) b.click(); return; }
    if (ev.key === 'Enter' && ev.target.id === 'say' && !ev.shiftKey) { ev.preventDefault(); showQuickPreview(); }
    if (ev.key === 'Enter' && ev.target.id === 'spName') { ev.preventDefault(); const b = document.querySelector('[data-act=spadd]'); if (b) b.click(); }
    if (ev.key === 'Enter' && (ev.target.id === 'gpName' || ev.target.id === 'gpName2')) { ev.preventDefault(); const b = document.querySelector(ev.target.id === 'gpName' ? '[data-act=gpadd]' : '[data-act=gpadd2]'); if (b) b.click(); }
  });
  window.addEventListener('online', () => sync(false));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    openedAt = Date.now(); touchedAt = 0; followMonth();
    checkTz(); refreshRate().then(offerRateFix); Promise.resolve(sync(false)).catch(() => {}).then(() => { try { if (autoBills() && !layer) render(); } catch (_) {} });
    const away = hiddenAt && Date.now() - hiddenAt > 60000;
    const busyEditing = layer && (layer.kind === 'review' || layer.kind === 'settings' || ['bucket', 'bdel', 'swx', 'trip', 'restore', 'setup', 'script', 'sheetguide'].includes(layer.kind) || (layer.kind === 'capture' && !!(quickDraft || quickMany || scanJobs.length || (($('#say') || {}).value || '').trim()))); // 1.19
    if (away && settings.quickLaunch && !busyEditing) { closeLayer(); render(); openCapture(''); }
    else if (!layer) render();
  });

  // keep retrying until the sheet confirms every change
  setInterval(() => { if (queue.length && settings.sheetUrl && !syncing && navigator.onLine) sync(false); }, 30000);
  // when you switch away or close the app, fire off whatever is still waiting (the sheet ignores repeats)
  function flushOnLeave() {
    if (!settings.sheetUrl || !queue.some(o => !o.fill)) return;
    try {
      fetch(settings.sheetUrl, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ops: queue.filter(o => !o.fill).slice(0, 40).map(o => o.op === 'upsert' ? { op: 'upsert', id: o.id, row: sheetRow(o.entry) } : { op: 'delete', id: o.id }) }) }).catch(() => {});
    } catch (_) {}
  }
  window.addEventListener('pagehide', flushOnLeave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushOnLeave(); });

  /* ================= boot ================= */
  if (binTidy() | nyTidy()) persist(); // 1.22: what has been in Recently deleted 7 days is gone for good; cards hidden till now come back
  render();
  const params = new URLSearchParams(location.search);
  if (!settings.setupDone) openSetup();
  else if (params.get('say')) { const say = params.get('say'); history.replaceState(null, '', location.pathname); const ds = buildDrafts(say); if (ds.length > 1 || ds[0].pieces || ds[0].curAsk) openCapture(say); else startReview(say); }
  else if (params.get('add') || settings.quickLaunch) { openCapture(''); if (params.get('add')) history.replaceState(null, '', location.pathname); }
  /* swipe a row left to reveal Bucket / Delete */
  function closeSwipes(except) { document.querySelectorAll('.swipe.open').forEach(w => { if (w !== except) w.classList.remove('open'); }); }
  let sw = null;
  /* 1.21: swipe in from the left edge to go back, like the back arrow (screens with one; never Speak or the review) */
  let edge = null;
  const edgeBack = () => { const ov = $('#layer .overlay'); if (!ov || !layer || layer.kind === 'capture' || layer.kind === 'review' || $('#pickerSheet') || selIds) return null; const b = ov.querySelector('.iconbtn[aria-label="Back"]'); return b ? { ov, b } : null; };
  document.addEventListener('touchstart', ev => {
    edge = null; if (ev.touches.length !== 1) return;
    const t = ev.touches[0]; if (t.clientX > 22) return;
    const eb = edgeBack(); if (!eb) return;
    edge = { ov: eb.ov, b: eb.b, x: t.clientX, y: t.clientY, t: Date.now(), dx: 0, on: null };
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', ev => {
    if (!edge) return; const t = ev.touches[0]; const dx = t.clientX - edge.x, dy = t.clientY - edge.y;
    if (edge.on === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) { edge.on = dx > Math.abs(dy); if (!edge.on) { edge = null; return; } edge.ov.classList.add('swiping'); }
    if (!edge.on) return;
    edge.dx = Math.max(0, dx); edge.ov.style.transform = `translateX(${edge.dx}px)`;
    if (ev.cancelable) ev.preventDefault();
  }, { passive: false, capture: true });
  const edgeEnd = cancel => {
    if (!edge) return; const e = edge; edge = null; if (!e.on) return;
    const W = e.ov.offsetWidth || innerWidth, v = e.dx / Math.max(1, Date.now() - e.t);
    e.ov.classList.remove('swiping'); e.ov.classList.add('swipeanim');
    if (!cancel && (e.dx > W * 0.33 || (v > 0.5 && e.dx > 40))) {
      e.ov.style.transform = `translateX(${W}px)`;
      setTimeout(() => { e.b.click(); if (e.ov.isConnected) { e.ov.classList.remove('swipeanim'); e.ov.style.transform = ''; } }, 200);
    } else { e.ov.style.transform = ''; setTimeout(() => e.ov.classList.remove('swipeanim'), 280); }
  };
  document.addEventListener('touchend', () => edgeEnd(false), { capture: true });
  document.addEventListener('touchcancel', () => edgeEnd(true), { capture: true });
  document.addEventListener('touchstart', ev => {
    if (edge) return; // an edge swipe isn't a row swipe
    const w = ev.target.closest && ev.target.closest('.swipe');
    if (!w || ev.target.closest('.swacts')) { if (!w) closeSwipes(); return; }
    const t = ev.touches[0]; sw = { w, x: t.clientX, y: t.clientY, dx: 0, locked: null, base: w.classList.contains('open') ? -168 : 0 };
    const s0 = sw; sw.hold = setTimeout(() => { if (sw !== s0 || s0.locked) return; s0.locked = 'hold'; if (navigator.vibrate) try { navigator.vibrate(12); } catch (_) {}
      if (selIds) { selIds.add(w.dataset.sw); selRefresh(); } else startSelect(w.dataset.sw); }, 450);
  }, { passive: true });
  document.addEventListener('touchmove', ev => {
    if (!sw) return; const t = ev.touches[0]; const dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (sw.locked === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) { sw.locked = Math.abs(dx) > Math.abs(dy) && !selIds ? 'x' : 'y'; clearTimeout(sw.hold); }
    if (sw.locked !== 'x') return;
    // past halfway, letting go deletes it (entries only: these rows are always single entries)
    const W = sw.w.offsetWidth; sw.dx = dx; const x = Math.max(-W, Math.min(0, sw.base + dx)); const full = -x > W * 0.55;
    const item = sw.w.querySelector('.item'); item.style.transition = 'none'; item.style.transform = `translateX(${x}px)`;
    const acts = sw.w.querySelector('.swacts'); acts.style.width = Math.max(168, -x) + 'px';
    if (full !== sw.w.classList.contains('full')) { sw.w.classList.toggle('full', full); const d = acts.querySelector('.del'); if (d) d.textContent = full ? 'Release to delete' : 'Delete'; }
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!sw) return; clearTimeout(sw.hold); if (sw.locked === 'hold') heldAt = Date.now(); // the tap that ends a hold doesn't also tick or open
    const item = sw.w.querySelector('.item'); const acts = sw.w.querySelector('.swacts');
    if (sw.locked === 'x' && sw.w.classList.contains('full')) {
      const w = sw.w; sw = null; w.dataset.justSwiped = '1';
      item.style.transition = 'transform .16s ease-in'; item.style.transform = 'translateX(-100%)'; acts.style.width = '100%';
      setTimeout(() => deleteWithUndo(w.dataset.sw), 170); return;
    }
    item.style.transition = ''; item.style.transform = ''; acts.style.width = ''; sw.w.classList.remove('full'); { const d = acts.querySelector('.del'); if (d) d.textContent = 'Delete'; }
    if (sw.locked === 'x') { const open = sw.base + sw.dx < -70; closeSwipes(sw.w); sw.w.classList.toggle('open', open); sw.w.dataset.justSwiped = '1'; setTimeout(() => { if (sw0) delete sw0.dataset.justSwiped; }, 350); var sw0 = sw.w; }
    sw = null;
  });
  document.addEventListener('touchcancel', () => { if (sw) { clearTimeout(sw.hold); const item = sw.w.querySelector('.item'); item.style.transition = ''; item.style.transform = ''; sw.w.querySelector('.swacts').style.width = ''; sw.w.classList.remove('full'); sw = null; } }, { passive: true });
  // while picking several: a tap ticks or unticks; leaving the screen stops picking
  let heldAt = 0;
  document.addEventListener('click', ev => {
    if (Date.now() - heldAt < 350) { heldAt = 0; ev.stopPropagation(); ev.preventDefault(); return; }
    if (!selIds) return;
    const w = ev.target.closest && ev.target.closest('.swipe');
    if (w && !ev.target.closest('.swacts')) { ev.stopPropagation(); ev.preventDefault(); const id = w.dataset.sw; selIds.has(id) ? selIds.delete(id) : selIds.add(id); selRefresh(); return; }
    const el = ev.target.closest && ev.target.closest('[data-act]');
    if (el && ['tab', 'close', 'capture', 'settings', 'trip', 'tripopen', 'person', 'month', 'actmode'].includes(el.dataset.act)) endSelect();
  }, true);
  // a tap on an open row closes it instead of opening the entry
  document.addEventListener('click', ev => {
    const w = ev.target.closest && ev.target.closest('.swipe');
    if (w && !ev.target.closest('.swacts') && (w.dataset.justSwiped || w.classList.contains('open'))) { /* a quick tap on Delete or Bucket right after the swipe still counts */ ev.stopPropagation(); ev.preventDefault(); w.classList.remove('open'); delete w.dataset.justSwiped; }
  }, true);

  try { localStorage.removeItem('xt_miclog'); sessionStorage.removeItem('xt_resume'); } catch (_) {} // left over from the old built-in mic
  checkTz(); refreshRate().then(offerRateFix);
  // after the first sync, so a phone whose other phone already moved to Travel just sees what's new
  // 1.21: What's new waits at most 1.5 s for a slow sheet; if something is open then, it shows when you're next on Home
  let wnTried = false; const tryWN = () => { if (wnTried) return; wnTried = true; wnArmed = true; if (ui.view === 'home' && !$('#pickerSheet') && !selIds) maybeWhatsNew(); }; // 1.22: same checks as the wait for Home (L335)
  setTimeout(tryWN, 1900);
  Promise.resolve(sync(false)).catch(() => {}).then(() => setTimeout(() => { try { autoBills(); } catch (_) {} tryWN(); siriLand(); }, 400));
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { r.update().catch(() => {}); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); }); }).catch(() => {});
  if ('serviceWorker' in navigator) { let reloaded = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded || (layer && ['capture', 'review', 'setup'].includes(layer.kind))) return; /* 1.22: not while you type in Log › Type, an entry or first-run setup */ reloaded = true; location.reload(); }); }
  window.__ledger = { get entries() { return entries; }, get queue() { return queue; }, settings };
})();
