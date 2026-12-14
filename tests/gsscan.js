// Sheet script: reading a bill photo and writing the recap line, with Google services and Gemini mocked.
// Run from the tests folder: node gsscan.js
const fs = require('fs'); let props = {}; const sent = []; let reply = null; let fail = 0;
const check = (name, ok) => { if (!ok) { fail++; console.log('FAIL', name); } else console.log('ok  ', name); };
global.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
global.ContentService = { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } };
global.PropertiesService = { getScriptProperties: () => ({ getProperty: k => props[k], setProperty: (k, v) => props[k] = v, deleteProperty: k => delete props[k] }) };
global.UrlFetchApp = { fetch: (url, o) => {
  sent.push({ url, body: JSON.parse(o.payload) });
  if (url.includes('gemini-flash-latest')) return { getResponseCode: () => 404, getContentText: () => 'not found' };
  return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] }) };
} };
eval(fs.readFileSync('../google-sheet/Code.gs', 'utf8') + ';globalThis.doPost=doPost;');
const P = b => JSON.parse(doPost({ postData: { contents: JSON.stringify(b) } }));
const ctx = { today: '2026-12-12', home: 'INR', incomeSources: ['Northwind'], buckets: [{ id: 'household', label: 'Household', subs: ['Grocery'] }, { id: 'misc', label: 'Misc', subs: [] }] };
const img = { mime: 'image/jpeg', data: Buffer.from('fake jpeg').toString('base64') };

check('no key -> nokey', P({ scan: img, ctx }).error === 'nokey');
props.GEMINI_KEY = 'GOOD';

reply = { type: 'expense', amount: 1240, currency: 'INR', date: '2026-12-12', bucket: 'household', sub: 'Grocery', title: 'DMart groceries', note: null, shop: 'DMart', items: ['Milk', 'Basmati rice', 'Bread'], isBill: true, confident: true };
const r = P({ scan: img, ctx });
check('bill read', r.ok && r.entry.amount === 1240 && r.entry.bucket === 'household' && r.entry.items.length === 3);
const req = sent.at(-1).body;
const parts = req.contents[0].parts;
check('photo sent as inlineData', parts[0].inlineData && parts[0].inlineData.mimeType === 'image/jpeg' && parts[0].inlineData.data === img.data);
check('asks for the total paid', /final total actually paid/.test(req.systemInstruction.parts[0].text));
check('buckets in the prompt', req.systemInstruction.parts[0].text.includes('household = "Household"'));
check('schema has items and shop', !!req.generationConfig.responseSchema.properties.items && !!req.generationConfig.responseSchema.properties.shop);
check('spoken-entry schema unchanged', !('items' in AI_SCHEMA.properties));

reply = { type: 'expense', amount: null, bucket: 'misc', title: 'Cat', confident: false, isBill: false };
check('not a bill -> notbill', P({ scan: img, ctx }).error === 'notbill');
check('wrong file type refused', P({ scan: { mime: 'application/pdf', data: 'x' }, ctx }).error === 'badimage');
check('missing data refused', P({ scan: { mime: 'image/png' }, ctx }).error === 'badimage');

reply = { insight: 'You spent 12% less than October, mostly thanks to fewer cab rides.' };
const rc = P({ recap: { month: 'November 2026', currencySymbol: '₹', spent: 52400, previousMonthSpent: 59500, earned: 142000, topBuckets: [{ bucket: 'Household', spent: 14900 }] } });
check('recap insight', rc.ok && /12% less/.test(rc.insight));
check('recap sends only the totals given', JSON.stringify(sent.at(-1).body.contents).includes('52400'));

// spoken entries still work the old way
reply = { type: 'expense', amount: 500, bucket: 'misc', title: 'Snacks', confident: true };
const sp = P({ ai: 'snacks 500', ctx });
check('spoken entry still works', sp.ok && sp.entry.amount === 500 && sent.at(-1).body.contents[0].parts[0].text === 'snacks 500');

console.log(fail ? `${fail} failure(s)` : 'all scan/recap script checks passed');
process.exitCode = fail ? 1 : 0;
