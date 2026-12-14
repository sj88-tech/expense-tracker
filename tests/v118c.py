import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
# 1.18: several bill photos in Scan. Each photo is read on its own and shown as a row; repeats and non-bills are flagged,
# never dropped silently: the same photo is a repeat, the same shop + amount + day "looks like a repeat", anything else isn't.
# Gemini is faked; each test photo has its own width, which the fake reads from the JPEG the app sends.
import subprocess, time, json, zlib, struct, base64, datetime
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

def png(path, w, h=90, rgb=b'\xff\xff\xff'):
  raw = b''.join(b'\x00' + rgb * w for _ in range(h))
  chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
  open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
  return path
P = {w: png(os.path.join(TMP, f'sterling-bill-{w}.png'), w) for w in list(range(61, 70)) + list(range(90, 95))}

def jpeg_width(b):
  i = 2
  while i + 9 < len(b):
    if b[i] != 0xFF: i += 1; continue
    m = b[i + 1]
    if m in (0xC0, 0xC1, 0xC2): return struct.unpack('>H', b[i + 7:i + 9])[0]
    i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
  return None

T = datetime.date.today().isoformat()
def bill(amount, shop, title, bucket='household', sub='Grocery', date=T, items=None):
  return {'type': 'expense', 'amount': amount, 'currency': 'INR', 'date': date, 'bucket': bucket, 'sub': sub, 'title': title, 'note': None, 'shop': shop, 'items': items or ['Milk', 'Bread'], 'isBill': True, 'confident': True}
ANS = {
  61: bill(1240, 'DMart', 'DMart groceries'),
  62: {'isBill': False, 'type': 'expense', 'bucket': 'misc', 'title': '', 'confident': False},
  63: None,                                                     # fails until it's retried
  64: bill(350, 'Starbucks Coffee', 'Starbucks', 'personal', 'Food', items=['Latte']),
  65: bill(1240, 'DMart', 'Groceries at DMart'),                # the same bill as photo 61, photographed again
  66: bill(450, 'Swiggy', 'Swiggy order', 'personal', 'Food', items=['Biryani']),
  67: bill(899, 'Decathlon', 'Running shoes', 'personal', 'Shopping', items=['Shoes']),
  68: bill(2100, 'Toit', 'Dinner at Toit', 'personal', 'Food', items=['Pizza']),
  69: bill(1240, 'DMart', 'DMart groceries'),
  # five bills with no history, for the key-problem step
  90: bill(1500, 'Lenskart', 'Glasses', 'personal', 'Shopping'), 91: bill(2999, 'Croma', 'Headphones', 'personal', 'Shopping'),
  92: bill(799, 'Nykaa', 'Face wash', 'personal', 'Shopping'), 93: bill(420, 'PharmEasy', 'Medicines', 'personal', 'Shopping'),
  94: bill(1990, 'Uniqlo', 'T-shirts', 'personal', 'Shopping'),
}
KEY = {'bad': False}
calls = []
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8784', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8784/'
def router(r):
  u = r.request.url
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); parts = body['contents'][0]['parts']
    img = next((p['inlineData'] for p in parts if 'inlineData' in p), None)
    w = jpeg_width(base64.b64decode(img['data'])) if img else None
    calls.append(w); ans = ANS.get(w)
    if KEY['bad']: return r.fulfill(status=400, body='{"error":{"message":"API key not valid. Please pass a valid API key."}}')
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()

SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);localStorage.xt_gemkey='AIzaTEST-not-real-0000000000000000000'}"
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    c = b.new_context(viewport={'width': 390, 'height': 844}); c.route('**/*', router)
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    old = {'id': 'old1', 'date': T, 'type': 'expense', 'amount': 350, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': 'Coffee · at Starbucks', 'createdAt': 1700000000000}
    pg.evaluate(SEED, [[old], {'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': True, 'buckets': nb}]); pg.reload(); pg.wait_for_timeout(900)
    card = lambda: pg.inner_text('#quickPreview')
    def wait_read(ms=8000):
      # the photos are fingerprinted first, then read: wait for the card, then for the reading to finish
      pg.wait_for_selector('#quickPreview [data-act=quicksave], #quickPreview .mrow', timeout=ms)
      pg.wait_for_function("()=>!document.querySelector('#scanArea') || !document.querySelector('#scanArea').innerText.includes('Reading')", timeout=ms); pg.wait_for_timeout(200)

    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(200)
    check('Choose from Photos takes several', pg.get_attribute('#scanPick', 'multiple') is not None and 'up to 10 photos' in pg.inner_text('#scanArea'))

    # 1. five photos, plus photo 61 picked twice
    pg.set_input_files('#scanPick', [P[61], P[62], P[63], P[64], P[65], P[61]])
    wait_read(); t = card()
    check('the photo picked twice is skipped straight away (5 rows, read once each)', pg.locator('#quickPreview .mrow').count() == 5 and calls.count(61) == 1, (calls, t))
    rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('photo 1: DMart ₹1,240, a normal row with ✎ and ×', 'DMart groceries' in rows[0] and '₹1,240' in rows[0] and 'Left out' not in rows[0] and pg.locator('#quickPreview [aria-label="Edit entry 1"]').count() == 1, rows)
    check('photo 2: not a bill, with Remove', 'Photo 2' in rows[1] and 'Not a bill' in rows[1] and 'Remove' in rows[1], rows)
    check('photo 3: couldn’t read it, with Retry', 'Photo 3' in rows[2] and 'Couldn’t read it' in rows[2] and 'Retry' in rows[2], rows)
    check('photo 4: looks like a repeat of the Starbucks coffee you logged today: left out, says why', 'Left out' in rows[3] and '₹350' in rows[3] and 'Looks like a repeat: you logged it today' in rows[3] and 'Put back' in rows[3], rows)
    check('photo 5: the same bill as photo 1: left out, says why', 'Left out' in rows[4] and 'Same bill as photo 1' in rows[4], rows)
    check('only photo 1 counts: "1 entry · ₹1,240", and no "Make it one entry"', t.startswith('1 entry · ₹1,240') and 'Make it one entry' not in t, t)
    check('each row shows a small picture of its photo', pg.locator('#quickPreview .mrow img.sthumb').count() == 5)

    # 2. Retry, Remove, Put back
    ANS[63] = ANS[66]
    pg.click('#quickPreview [data-act=scanretry]'); wait_read(); rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('Retry reads photo 3 again: Swiggy ₹450', 'Swiggy order' in rows[2] and '₹450' in rows[2] and 'Left out' not in rows[2], rows)
    pg.click('#quickPreview [data-act=scanrm]'); pg.wait_for_timeout(200); rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('Remove takes the not-a-bill row away (4 rows, the numbers stay)', len(rows) == 4 and not any('Not a bill' in r for r in rows) and 'Same bill as photo 1' in rows[3], rows)
    pg.click('#quickPreview .mrow:nth-child(3) [data-act=manyput]'); pg.wait_for_timeout(200); t = card()
    check('Put back brings the Starbucks bill in: 3 entries · ₹2,040', t.startswith('3 entries · ₹2,040'), t)

    # 3. ✎ opens a row; back returns to the photos, not to Speak
    pg.click('#quickPreview [aria-label="Edit entry 1"]'); pg.wait_for_timeout(300)
    check('✎ opens photo 1 for checking', pg.input_value('#f_title') == 'DMart groceries')
    pg.click('.overlay [data-act=manyback]'); pg.wait_for_timeout(300); t = card()
    check('back returns to the photos, rows and pictures kept', pg.is_visible('.logtabs [data-m=scan].on') and t.startswith('3 entries · ₹2,040') and pg.locator('#quickPreview .mrow img.sthumb').count() == 4, t)

    # 4. Save all
    n0 = len(pg.evaluate('__ledger.entries'))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(1100)
    es = pg.evaluate('__ledger.entries')
    check('Save all 3 saves three entries and goes back to Scan (1.22: no Saved strip)', len(es) == n0 + 3 and pg.locator('#savedCard').count() == 0 and pg.is_visible('.logtabs [data-m=scan].on'), len(es))
    check('the photos aren’t kept: only short fingerprints, on this phone', all(len(x[0]) <= 64 for x in pg.evaluate("JSON.parse(localStorage.xt_scanned)")) and 'data:' not in pg.evaluate("localStorage.xt_scanned"))

    # 5. the same photo again, alone: no reading, and a plain question
    n61 = calls.count(61)
    pg.set_input_files('#scanPick', P[61]); pg.wait_for_timeout(500); t = card()
    check('the same photo again: "You saved this photo before", without asking Gemini', 'You saved this photo before' in t and 'DMart groceries' in t and calls.count(61) == n61, t)
    pg.click('#quickPreview [data-act=scanskip]'); pg.wait_for_timeout(300)
    check('“Don’t save it” saves nothing', len(pg.evaluate('__ledger.entries')) == n0 + 3 and pg.is_visible('text=Take photo'))

    # 6. one new bill that matches something logged today: asked, and "It's a new one" lets you save it
    ANS[67] = bill(450, 'Swiggy', 'Swiggy dinner', 'personal', 'Food')
    pg.set_input_files('#scanPick', P[67]); wait_read(); t = card()
    check('one photo, same shop, amount and day as an entry: "Looks like a repeat"', 'Looks like a repeat' in t and 'You logged ₹450 · Swiggy order today' in t, t)
    pg.click('#quickPreview [data-act=scannew]'); pg.wait_for_timeout(200); t = card()
    check('“It’s a new one” clears the question; Save is still there', 'Looks like a repeat' not in t and pg.is_visible('#quickPreview [data-act=quicksave]'), t)

    # 7. "Add another photo" after one: the card becomes a list of two
    check('one photo read: "Add another photo" offered', pg.is_visible('#scanArea label:has(#scanMore)'))
    pg.set_input_files('#scanMore', P[68]); wait_read(); t = card()
    check('Add another photo: a list of 2, the first card kept', t.startswith('2 entries · ₹2,550') and 'Swiggy dinner' in t and 'Dinner at Toit' in t, t)

    # 8. the same photo in a list: left out, says why, and Put back works
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(200)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(200)
    pg.set_input_files('#scanPick', [P[61], P[68]]); wait_read(); rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('in a list, a photo you saved before is left out: "Already saved from this photo"', 'Left out' in rows[0] and 'Already saved from this photo' in rows[0] and calls.count(61) == n61, rows)
    check('different bills are never called repeats', 'Left out' not in rows[1], rows)

    # 8b. one photo with an open repeat question, then "Add another photo": it comes in left out, saying why
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(200)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(200)
    pg.set_input_files('#scanPick', P[69]); wait_read(); t = card()
    check('a new photo of a bill you logged today: "Looks like a repeat"', 'Looks like a repeat' in t and 'DMart groceries' in t, t)
    pg.set_input_files('#scanMore', P[68]); wait_read(); rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('then Add another photo: the unanswered repeat comes in left out, saying why', 'Left out' in rows[0] and 'Looks like a repeat' in rows[0] and 'Left out' not in rows[1], rows)

    # 8c. Google stops accepting the key in the middle: every photo shows Retry (none stuck on Reading), and Retry tries them all again
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(200)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(200)
    KEY['bad'] = True
    pg.set_input_files('#scanPick', [P[90], P[91], P[92], P[93], P[94]]); wait_read(); rows = pg.locator('#quickPreview .mrow').all_inner_texts(); area = pg.inner_text('#scanArea')
    check('a key problem: said once at the top, and all 5 rows offer Retry', 'didn’t accept your Gemini key' in area and sum('Retry' in r for r in rows) == 5 and not any('Reading' in r for r in rows), (area, rows))
    check('a new batch starts again at photo 1', rows[0].startswith('Photo 1') and rows[4].startswith('Photo 5'), rows)
    KEY['bad'] = False
    pg.click('#quickPreview .mrow:nth-child(1) [data-act=scanretry]'); wait_read(); rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('Retry after a key problem reads every photo again: 5 bills', not any('Retry' in r for r in rows) and 'didn’t accept' not in pg.inner_text('#scanArea') and card().startswith('5 entries · ₹7,708'), rows)
    pg.click('#quickPreview [aria-label="Edit entry 1"]'); pg.wait_for_timeout(300)
    check('✎ on a photo row: the editor says "Bill 1 of …"', pg.inner_text('.overlay h1').startswith('Bill 1 of'), pg.inner_text('.overlay h1'))
    pg.click('.overlay [data-act=manyback]'); pg.wait_for_timeout(300)

    # 9. more than 10 photos: the first 10 are taken
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(200)
    many = [png(os.path.join(TMP, f'sterling-many-{k}.png'), 70 + k) for k in range(12)]
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(200)
    pg.set_input_files('#scanPick', many); pg.wait_for_selector('#toast .msg', timeout=5000); said = pg.inner_text('#toast .msg'); wait_read(12000)
    check('12 photos picked: 10 rows, and it says so', pg.locator('#quickPreview .mrow').count() == 10 and 'first 10' in said, (pg.locator('#quickPreview .mrow').count(), said))
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('all passed' if not fails else f'{len(fails)} failed: {fails}')
sys.exit(1 if fails else 0)
