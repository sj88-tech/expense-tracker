import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
# 1.18: scanning on a trip abroad. A bill that doesn't show its currency asks "Where is this bill from?" (the trip, in the
# trip's money and tagged to it, or home, in your money and not tagged). Nothing is picked for you, and Save waits for the
# answer. A bill that shows its currency, or is dated before the trip started, isn't asked about. An older sheet script
# doesn't say whether the currency shows, so its bills are asked about too.
# Gemini is faked; each test photo has its own width, which the fake reads from the JPEG the app sends.
import subprocess, time, json, zlib, struct, base64, datetime
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

def png(path, w, h=90):
  raw = b''.join(b'\x00' + b'\xff\xff\xff' * w for _ in range(h))
  chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
  open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
  return path
P = {w: png(os.path.join(TMP, f'sterling-trip-bill-{w}.png'), w) for w in range(71, 86)}

def jpeg_width(b):
  i = 2
  while i + 9 < len(b):
    if b[i] != 0xFF: i += 1; continue
    m = b[i + 1]
    if m in (0xC0, 0xC1, 0xC2): return struct.unpack('>H', b[i + 7:i + 9])[0]
    i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
  return None

D = datetime.date.today()
T = D.isoformat(); START = (D - datetime.timedelta(days=3)).isoformat(); BEFORE = (D - datetime.timedelta(days=10)).isoformat()
def bill(amount, shop, title, cur='JPY', shown=False, date=T, bucket='household', sub='Grocery'):
  b = {'type': 'expense', 'amount': amount, 'currency': cur, 'date': date, 'bucket': bucket, 'sub': sub, 'title': title, 'note': None, 'shop': shop, 'items': ['Milk'], 'isBill': True, 'confident': True}
  if shown is not None: b['currencyShown'] = shown
  return b
ANS = {
  71: bill(2400, 'DMart', 'DMart groceries'),                         # an Indian bill with no ₹ sign: Gemini guessed yen
  72: bill(1500, 'Lawson', 'Lawson snacks', bucket='personal', sub='Food'),
  73: bill(980, 'FamilyMart', 'FamilyMart lunch', shown=True, bucket='personal', sub='Food'),
  74: bill(650, 'Swiggy', 'Swiggy order', date=BEFORE, bucket='personal', sub='Food'),
  75: bill(3200, 'Uniqlo', 'Uniqlo shirts', shown=None, bucket='personal', sub='Shopping'),   # an older sheet script: no answer
  76: bill(800, 'Ichiran', 'Ichiran ramen', bucket='personal', sub='Food'),
  77: bill(1200, 'Don Quijote', 'Don Quijote snacks', shown=True, bucket='personal', sub='Food'),
  78: bill(3000, 'Apollo Pharmacy', 'Medicines', bucket='personal', sub='Shopping'),
  79: bill(450, 'Chai Point', 'Chai Point', bucket='personal', sub='Food'),
  80: bill(2400, 'DMart', 'DMart groceries', cur='INR'),
}
calls = []
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8786', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8786/'
def router(r):
  u = r.request.url
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); parts = body['contents'][0]['parts']
    img = next((p['inlineData'] for p in parts if 'inlineData' in p), None)
    w = jpeg_width(base64.b64decode(img['data'])) if img else None
    calls.append(w); ans = ANS.get(w)
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()

SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);localStorage.xt_gemkey='AIzaTEST-not-real-0000000000000000000'}"
TRIP = {'id': 't_jp1', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'pack': None, 'start': START, 'end': None, 'who': 'solo', 'withFamily': False, 'group': [], 'place': None, 'name': 'Japan · Dec 2026', 'sawAway': True}
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Tokyo'); c.route('**/*', router)
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    def seed(trip):
      st = {'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'buckets': nb,
            'rates': {'JPY': 0.56, 'USD': 85, 'SGD': 65, 'THB': 2.5}, 'trip': trip, 'trips': []}
      pg.evaluate(SEED, [[], st]); pg.reload(); pg.wait_for_timeout(900)
    card = lambda: pg.inner_text('#quickPreview')
    J = lambda: pg.evaluate('__ledger.entries')
    def wait_read(ms=8000):
      pg.wait_for_selector('#quickPreview [data-act=quicksave], #quickPreview .mrow', timeout=ms)
      pg.wait_for_function("()=>!document.querySelector('#scanArea') || !document.querySelector('#scanArea').innerText.includes('Reading')", timeout=ms); pg.wait_for_timeout(250)
    def scan(*ws):
      if not pg.is_visible('#scanPick'):
        if pg.is_visible('.logtabs [data-m=scan]'): pg.click('.logtabs [data-m=scan]')
        else: pg.click('#app [data-act=capture][data-m=scan]')
        pg.wait_for_timeout(250)
      pg.set_input_files('#scanPick', [P[w] for w in ws]); wait_read(); return card()
    pressed = lambda n, w: pg.get_attribute(f'#where{n} [data-w={w}]', 'aria-pressed') == 'true'
    def close():
      pg.evaluate("()=>{ const x = document.querySelector('#layer [data-act=close]'); if (x) x.click(); }"); pg.wait_for_timeout(250)

    seed(TRIP)
    # 1. one bill, no currency shown: asked, nothing picked, Save waits
    t = scan(71); n = pg.evaluate("document.querySelector('[id^=where]').id")[5:]
    check('a bill with no currency on a Japan trip asks "Where is this bill from?"', 'Where is this bill from?' in t and 'The bill doesn’t show a currency.' in t, t)
    check('…its answers say what each saves: "Japan trip ¥2,400 ≈ ₹1,344" and "Home ₹2,400"', 'Japan trip' in t and '¥2,400 ≈ ₹1,344' in t and 'Home' in t and '₹2,400' in t, t)
    check('…nothing is picked for you', not pressed(n, 'trip') and not pressed(n, 'home'))
    amt = pg.inner_text('#quickPreview .num').strip()
    check('…the amount has no money sign until you answer (2,400), and no trip button yet', amt == '2,400' and 'Part of Japan trip' not in t, amt)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(250)
    check('Save waits: "Pick where this bill is from first", nothing saved', 'Pick where this bill is from first' in card() and len(J()) == 0, card())
    pg.click(f'#where{n} [data-w=home]'); pg.wait_for_timeout(250); t = card()
    check('Home: ₹2,400 on the card, Home pressed, the error gone', pressed(n, 'home') and '₹2,400' in pg.inner_text('#quickPreview .num') and 'Pick where' not in t, t)
    check('…and the trip button says it’s not part of the trip', 'Not part of the trip' in t, t)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(400); e = J()[-1]
    check('…saved as ₹2,400 in rupees, not on the trip', e['currency'] == 'INR' and e['amount'] == 2400 and not e.get('origAmount') and not e.get('trip'), e)

    # 2. the trip
    t = scan(72); n = pg.evaluate("document.querySelector('[id^=where]').id")[5:]
    pg.click(f'#where{n} [data-w=trip]'); pg.wait_for_timeout(250); t = card()
    check('Japan trip: ¥1,500 ≈ ₹840 on the card, tagged to the trip', pressed(n, 'trip') and '¥1,500' in t and '≈ ₹840' in t and 'Part of Japan trip' in t, t)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(400); e = J()[-1]
    check('…saved as ¥1,500 (₹840) on the Japan trip', e['currency'] == 'JPY' and e['origAmount'] == 1500 and e['amount'] == 840 and e.get('trip') == 't_jp1', e)

    # 3. the currency shows: no question, as before
    t = scan(73)
    check('a bill that shows ¥: no question, ¥980 on the trip as before', 'Where is this bill from?' not in t and '¥980' in t and 'Part of Japan trip' in t, t)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(400); e = J()[-1]
    check('…saved as ¥980 on the trip', e['currency'] == 'JPY' and e['origAmount'] == 980 and e.get('trip') == 't_jp1', e)

    # 4. dated before the trip: from home, no question
    t = scan(74)
    check('a bill dated before the trip started: no question, ₹650 in rupees', 'Where is this bill from?' not in t and '₹650' in pg.inner_text('#quickPreview .num'), t)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(400); e = J()[-1]
    check('…saved as ₹650, not on the trip', e['currency'] == 'INR' and e['amount'] == 650 and not e.get('trip'), e)

    # 5. an older sheet script doesn't say: asked
    t = scan(75)
    check('a reply without currencyShown (older sheet script): asked too', 'Where is this bill from?' in t, t)
    close()

    # 6. several photos: a box for each bill that needs it, Save waits, each answer is its own
    t = scan(76, 77, 78)
    check('3 photos, 2 without a currency: two boxes, each naming its bill', t.count('Where is this bill from?') == 2 and 'Ichiran ramen: the bill doesn’t show a currency.' in t and 'Medicines: the bill doesn’t show a currency.' in t, t)
    rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('…those rows say "Trip or home?" and show no money sign; the ¥ bill is ready', 'Trip or home?' in rows[0] and '800' in rows[0] and '¥' not in rows[0] and '¥1,200' in rows[1] and 'Trip or home?' not in rows[1] and 'Trip or home?' in rows[2], rows)
    head = pg.inner_text('#quickPreview .manycard > .between').strip()
    check('…the total waits for the answers ("3 entries", no sum), and Save says what to do', head == '3 entries' and 'Fix 2 & save' in t, [head, t])
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(250)
    check('Save: "Pick where this bill is from first" on the first box, nothing saved', pg.locator('#where1 + .errline').count() == 1 and len(J()) == 4, card())
    pg.click('#where1 [data-w=trip]'); pg.wait_for_timeout(200)
    check('answering one leaves the other open', pressed(1, 'trip') and not pressed(3, 'trip') and not pressed(3, 'home'))
    pg.click('#where3 [data-w=home]'); pg.wait_for_timeout(200); t = card()
    check('both answered: 3 entries · ₹4,120 and Save all 3', '3 entries · ₹4,120' in t and 'Save all 3' in t, t)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(500); es = J()[-3:]
    check('…saved: ramen ¥800 on the trip, snacks ¥1,200 on the trip, medicines ₹3,000 at home', [(x['title'], x['currency'], x.get('origAmount') or x['amount'], bool(x.get('trip'))) for x in es] == [('Ichiran ramen', 'JPY', 800, True), ('Don Quijote snacks', 'JPY', 1200, True), ('Medicines', 'INR', 3000, False)], es)

    # 7. the edit page: the same box, no money sign, and Save waits there too
    t = scan(79); n = pg.evaluate("document.querySelector('[id^=where]').id")[5:]
    pg.click('#quickPreview button[data-act=quickedit]'); pg.wait_for_timeout(300)
    lay = pg.inner_text('#layer')
    check('Edit: the box is at the top of the page, the money button shows "?", and no trip button yet', 'Where is this bill from?' in lay and pg.inner_text('#layer [data-act=cur]').strip() == '?' and 'Japan trip ·' not in lay and 'Not part of the trip' not in lay, lay[:300])
    pg.click('#layer [data-act=save]') if pg.locator('#layer [data-act=save]').count() else pg.click('#layer .btn:has-text("Save")'); pg.wait_for_timeout(250)
    check('…Save there waits too', 'Pick where this bill is from first' in pg.inner_text('#layer') and len(J()) == 7, pg.inner_text('#layer')[:300])
    pg.click(f'#layer #where{n} [data-w=home]'); pg.wait_for_timeout(250)
    check('…Home there: the money button shows ₹', pg.inner_text('#layer [data-act=cur]').strip() == '₹' and pressed(n, 'home'))
    pg.click('#layer [data-act=save]') if pg.locator('#layer [data-act=save]').count() else pg.click('#layer .btn:has-text("Save")'); pg.wait_for_timeout(400); e = J()[-1]
    check('…saved as ₹450 at home', e['currency'] == 'INR' and e['amount'] == 450 and not e.get('trip') and e['title'] == 'Chai Point', e)

    # 8. no trip, or a trip at home: never asked
    seed(None); t = scan(80)
    check('no trip on: no question', 'Where is this bill from?' not in t and '₹2,400' in t, t)
    close()
    seed(dict(TRIP, id='t_goa', country='India', countryId='in', currency='INR', name='Goa · Dec 2026')); t = scan(71)
    check('a trip at home (Goa): no question', 'Where is this bill from?' not in t, t)
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
