import os, sys, tempfile, struct, zlib, base64
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 baseline (batch 1): ledger lines no test checked yet, locked in on 1.21 as it is.
#   L001 money rules: loans never count as spending or income, a refund lowers spending, an investment is only Invested; the pills
#   L199 saying a bill with "Yes, add it to my bills", then Undo removes the entry and the bill
#   L260 Scan: Save all waits while a photo is still being read
#   L171 bucket names unique, sub names unique (any case), Misc can't be renamed or deleted
#   L062 two kinds in different groups: "Which one is it?", a tap sets the bucket and learns, learned words stop the question
#   L248 the built-in Web Speech mic is gone; leftover xt_miclog / xt_resume are deleted at start
# L103 (split note) and L297 (the sheet's Sterling menu) are pure Node checks: tests/b122_1.js.
# Run: python -X utf8 tests/b122_1.py   ·   WebKit: python -X utf8 tests/on_webkit.py tests/b122_1.py
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8810', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8810/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
T = datetime.date.today(); M = T.strftime('%Y-%m'); DAY = T.day
D = lambda d: f'{M}-{min(d, DAY):02d}'

def ent(i, d, amt, b, title, typ='expense', **k):
  x = {'id': 'e%d' % i, 'date': D(d), 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x

# scan photos: each has its own width, which the fake Gemini reads from the JPEG the app sends
def png(path, w, h=90):
  raw = b''.join(b'\x00' + b'\xff\xff\xff' * w for _ in range(h))
  chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
  open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
  return path
def jpeg_width(b):
  i = 2
  while i + 9 < len(b):
    if b[i] != 0xFF: i += 1; continue
    m = b[i + 1]
    if m in (0xC0, 0xC1, 0xC2): return struct.unpack('>H', b[i + 7:i + 9])[0]
    i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
  return None
PH = {w: png(os.path.join(TMP, f'sterling-b122-{w}.png'), w) for w in (71, 72)}
def sbill(amount, shop, title):
  return {'type': 'expense', 'amount': amount, 'currency': 'INR', 'date': T.isoformat(), 'bucket': 'household', 'sub': 'Grocery', 'title': title, 'note': None, 'shop': shop, 'items': ['Milk'], 'isBill': True, 'confident': True}
GEM = {71: sbill(1240, 'Northwind Mart', 'Northwind groceries'), 72: sbill(860, 'Brightleaf Foods', 'Brightleaf groceries')}
HOLD = {'w': None, 'held': []}
gcalls = []

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

def gem_answer(r, w):
  return r.fulfill(status=200, headers=H, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(GEM[w])}]}}]}))

try:
  with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def router(r):
      u = r.request.url
      if u.startswith('https://script.google.com/'):
        if r.request.method == 'GET':
          if 'pull=1' in u: return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}))
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
        return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': 1, 'ctxSaved': True}))
      if u.startswith('https://generativelanguage.googleapis.com/'):
        if r.request.method == 'GET': return r.fulfill(status=200, headers=H, body='{}')  # Speak's warm-up: which model is there
        body = json.loads(r.request.post_data or '{}'); parts = body.get('contents', [{}])[0].get('parts', [])
        img = next((x['inlineData'] for x in parts if 'inlineData' in x), None)
        w = jpeg_width(base64.b64decode(img['data'])) if img else None
        gcalls.append(w)
        if w not in GEM: return r.fulfill(status=500, headers=H, body='{}')
        if HOLD['w'] == w: HOLD['held'].append(r); return  # this photo is still being read
        return gem_answer(r, w)
      return r.continue_() if u.startswith('http://localhost') else r.abort()

    def phone(extra=None, ents=None, init=None, gem=False, storage=None):
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True); c.route('**/*', router)
      c.add_init_script(init if init is not None else 'delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW), 'sheetUrl': SHEET}
      ST.update(extra or {})
      pg.evaluate("([s,e,g,x])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);if(g)localStorage.xt_gemkey='AIzaTEST-not-real-0000000000000000000';if(x){for(const k in x.local)localStorage.setItem(k,x.local[k]);for(const k in x.session)sessionStorage.setItem(k,x.session[k]);}}", [ST, ents or [], gem, storage])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries)')
    tab = lambda pg, v: (pg.click(f'nav.tabs [data-v={v}]'), pg.wait_for_timeout(250))
    def speak(pg, text, ms=1300):
      if not pg.locator('#say').count(): pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(250)
      pg.fill('#say', text); pg.wait_for_timeout(ms)
      return pg.inner_text('#quickPreview') if pg.locator('#quickPreview').count() else ''
    def closeL(pg):
      if pg.locator('#layer [data-act=close]').count(): pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)

    # ---------- L001: loans, refunds and investments in the money figures ----------
    money = [ent(1, 1, 1000, 'personal', 'Lunch', sub='Food'),
             ent(2, 1, 50000, 'income', 'Salary', typ='income', sub='Salary'),
             ent(3, 1, 2000, 'loans', 'Lent to Kabir', typ='lent', person='Kabir'),
             ent(4, 2, 500, 'loans', 'Kabir paid back', typ='repaid_to_me', person='Kabir'),
             ent(5, 2, 3000, 'loans', 'Borrowed from Priya', typ='borrowed', person='Priya'),
             ent(6, 3, 1000, 'loans', 'Paid back Priya', typ='repaid_by_me', person='Priya'),
             ent(7, 3, 300, 'personal', 'Northwind refund', typ='refund', sub='Shopping'),
             ent(8, 3, 5000, 'investments', 'SIP', typ='investment', sub='SIPs/Stocks')]
    c, pg = phone(ents=money)
    top = pg.inner_text('#topCard')
    spent = pg.evaluate("document.querySelector('#topCard .num').innerText.trim()")
    check('L001 Home "Spent this month" = expense − refund (loans and the investment left out): ₹700', spent == '₹700', (spent, top[:300]))
    tiles = pg.evaluate("[...document.querySelectorAll('#topCard .htile')].map(x=>x.innerText.replace(/\\s+/g,' ').trim())")
    check('L001 Earned tile is the salary only (no borrowed or got-back money): ₹50,000', any(t.startswith('Earned') and '₹50,000' in t for t in tiles), tiles)
    check('L001 Home "Owed to you" = lent − got back: ₹1,500', any(t.startswith('Owed to you') and '₹1,500' in t for t in tiles), tiles)
    check('L001 Net balance = earned − spent: ₹49,300', any(t.startswith('Net balance') and '₹49,300' in t for t in tiles), tiles)
    tab(pg, 'people')
    cards = pg.evaluate("[...document.querySelectorAll('#app .card')].slice(0,2).map(x=>x.innerText.replace(/\\s+/g,' ').trim())")
    check('L001 People: Owed to you ₹1,500 (Kabir), You owe ₹2,000 (borrowed − paid back, Priya)', len(cards) == 2 and cards[0].startswith('Owed to you ₹1,500') and cards[1].startswith('You owe ₹2,000'), cards)
    tab(pg, 'stats')
    if pg.locator('[data-act=statstab][data-t=spend]').count(): pg.click('[data-act=statstab][data-t=spend]'); pg.wait_for_timeout(200)
    st = pg.evaluate("(()=>{const o={};document.querySelectorAll('#app .card').forEach(c=>{const l=c.querySelector('.small.muted');const n=c.querySelector('.num');if(l&&n&&c.children.length===2)o[l.innerText.trim()]=n.innerText.trim()});return o})()")
    check('L001 Stats: Invested ₹5,000 and Earned − spent ₹49,300 (investment and loans not spending)', st.get('Invested') == '₹5,000' and st.get('Earned − spent') == '₹49,300', st)
    donut = pg.evaluate("document.querySelector('#app .donut .num') && document.querySelector('#app .donut .num').innerText.trim()")
    check('L001 Stats donut: Spent ₹700', donut in ('₹700', '₹0.7k', '₹0.70k'), donut)
    tab(pg, 'home')
    # the pill on the check card for each kind
    pills = {}
    for say, typ in [('lent Rahul 500', 'lent'), ('borrowed 2000 from Priya', 'borrowed'), ('got back 500 from Rahul', 'repaid_to_me'), ('paid back Priya 1000', 'repaid_by_me'),
                     ('refund 300 from Amazon', 'refund'), ('SIP 5000', 'investment'), ('swiggy 450', 'expense')]:
      speak(pg, say)
      pills[typ] = pg.evaluate("document.querySelector('#quickPreview .typeword') && document.querySelector('#quickPreview .typeword').innerText.trim()")
    want = {'lent': 'Loan · not spending', 'borrowed': 'Loan · not income', 'repaid_to_me': 'Repayment · net zero', 'repaid_by_me': 'Repayment · net zero',
            'refund': 'Reduces spending', 'investment': 'Investment · not spending', 'expense': 'Counts as spending'}
    check('L001 check-card pills: Loan · not spending / Loan · not income / Repayment · net zero / Reduces spending / Investment · not spending', pills == want, pills)
    # the same pill in the full editor (an entry opened from Activity)
    closeL(pg); tab(pg, 'activity')
    pg.click('#app [data-act=edit][data-id=e5]'); pg.wait_for_timeout(300)
    rp = pg.evaluate("document.querySelector('#layer .typeword') && document.querySelector('#layer .typeword').innerText.trim()")
    check('L001 the editor says "Loan · not income" for a borrowed entry', rp == 'Loan · not income', rp)
    c.close()

    # ---------- L199: Yes, add it to my bills; Undo takes back the entry and the bill ----------
    c, pg = phone()
    q = speak(pg, 'Netflix 649 every month')
    yes = pg.locator('#quickPreview [data-act=billask][data-v="1"]')
    check('L199 Speak "Netflix 649 every month": "Yes, add it to my bills" is picked', 'Yes, add it to my bills' in q and yes.count() == 1 and 'on' in (yes.get_attribute('class') or ''), q[:300])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    s = setv(pg); e = entv(pg)
    bl = s.get('bills') or []
    check('L199 saving adds the bill (not "Log it for me", amount fixed, day = today, from this month) and links the entry',
          len(bl) == 1 and bl[0]['name'] == 'Netflix' and bl[0]['amount'] == 649 and bl[0]['auto'] is False and bl[0]['about'] is False and bl[0]['day'] == DAY and bl[0]['start'] == M and bl[0]['every'] == 1
          and len(e) == 1 and e[0].get('billId') == bl[0]['id'], (bl, e))
    card = pg.inner_text('#savedCard') if pg.locator('#savedCard').count() else ''
    check('L199 the saved line offers Undo', 'Saved' in card and pg.locator('#savedCard [data-act=undo]').count() == 1, card)
    pg.click('#savedCard [data-act=undo]'); pg.wait_for_timeout(400)
    check('L199 Undo removes both the entry and the bill it added (dropBills)', entv(pg) == [] and (setv(pg).get('bills') or []) == [], (entv(pg), setv(pg).get('bills')))
    # Undo of a note said for a bill you already have keeps that bill
    closeL(pg)
    speak(pg, 'Netflix 649 every month'); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    bid = (setv(pg).get('bills') or [{}])[0].get('id'); closeL(pg)
    pg.evaluate("localStorage.xt_entries='[]'"); pg.reload(); pg.wait_for_timeout(600)
    speak(pg, 'Netflix 649 every month'); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    linked = entv(pg)
    pg.click('#savedCard [data-act=undo]'); pg.wait_for_timeout(400)
    check('L199 Undo of "this month\'s Netflix" removes the entry but keeps the bill it didn\'t add', len(linked) == 1 and linked[0].get('billId') == bid and entv(pg) == [] and [x['id'] for x in setv(pg).get('bills') or []] == [bid], (linked, setv(pg).get('bills')))
    c.close()

    # ---------- L260: Save all waits while a photo is still being read ----------
    c, pg = phone(gem=True)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(250)
    HOLD['w'] = 72; HOLD['held'] = []
    pg.set_input_files('#scanPick', [PH[71], PH[72]])
    ok = wait_for(pg, "document.querySelectorAll('#quickPreview .mrow').length === 2 && document.querySelector('#quickPreview .mrow').innerText.includes('Northwind')", 10000)
    reading = wait_for(pg, "document.querySelector('#scanArea') && document.querySelector('#scanArea').innerText.includes('Reading')", 3000) or 'Reading' in pg.inner_text('#quickPreview')
    check('L260 two photos: the first is read, the second is still being read', ok and reading and len(HOLD['held']) == 1, (pg.inner_text('#quickPreview')[:300], len(HOLD['held'])))
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(300)
    snack = pg.inner_text('#toast') if pg.locator('#toast').count() and pg.locator('#toast').is_visible() else ''
    check('L260 Save all now: "Wait for the photos to finish reading", nothing saved', 'Wait for the photos to finish reading' in snack and entv(pg) == [] and pg.locator('#quickPreview .mrow').count() == 2, (snack, entv(pg)))
    HOLD['w'] = None
    for r in HOLD['held']: gem_answer(r, 72)
    HOLD['held'] = []
    done = wait_for(pg, "!document.querySelector('#scanArea') || !document.querySelector('#scanArea').innerText.includes('Reading')", 8000) and wait_for(pg, "document.querySelector('#quickPreview') && document.querySelector('#quickPreview').innerText.includes('Brightleaf')", 5000)
    pg.wait_for_timeout(300)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(500)
    e = entv(pg)
    check('L260 once it has read both, Save all saves both', done and sorted(x['amount'] for x in e) == [860, 1240], (done, [(x['title'], x['amount']) for x in e]))
    c.close()

    # ---------- L171: bucket and sub names unique, Misc fixed ----------
    c, pg = phone()
    before = setv(pg)['buckets']
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(200)
    pg.click('[data-act=editbucket][data-b=household]'); pg.wait_for_timeout(200)
    pg.fill('#b_name', 'personal'); pg.click('[data-act=bsave]'); pg.wait_for_timeout(200)
    err = pg.inner_text('.errline') if pg.locator('.errline').count() else ''
    check('L171 renaming Household to "personal": "You already have a bucket with that name", nothing saved', err == 'You already have a bucket with that name' and setv(pg)['buckets'] == before and pg.locator('#b_name').count() == 1, err)
    pg.fill('#b_name', 'Household')
    pg.fill('#newSub', 'Gym'); pg.click('[data-act=addsub]'); pg.wait_for_timeout(150)
    pg.fill('#newSub', 'gym'); pg.click('[data-act=addsub]'); pg.wait_for_timeout(150)
    subs = pg.eval_on_selector_all('[data-subi]', 'xs=>xs.map(x=>x.value)')
    check('L171 adding "Gym" then "gym": one Gym sub-bucket', [x.lower() for x in subs].count('gym') == 1 and 'Gym' in subs, subs)
    i = subs.index('Grocery')
    pg.fill(f'[data-subi="{i}"]', 'GYM'); pg.click('[data-act=bsave]'); pg.wait_for_timeout(200)
    err = pg.inner_text('.errline') if pg.locator('.errline').count() else ''
    check('L171 two sub-buckets "GYM" and "Gym": "Two sub-buckets have the same name", nothing saved', err == 'Two sub-buckets have the same name' and setv(pg)['buckets'] == before, err)
    pg.fill(f'[data-subi="{i}"]', 'Grocery'); pg.click('[data-act=bsave]'); pg.wait_for_timeout(250)
    hh = next(x for x in setv(pg)['buckets'] if x['id'] == 'household')
    check('L171 …with the names told apart, it saves (Gym added, Grocery kept)', 'Gym' in hh['subs'] and 'Grocery' in hh['subs'] and hh['label'] == 'Household', hh['subs'])
    if pg.locator('[data-act=editbucket][data-b=misc]').count() == 0:
      pg.click('#app [data-act=settings]') if not pg.locator('#layer .overlay').count() else None
      pg.click('[data-act=setsec][data-s=buckets]') if pg.locator('[data-act=setsec][data-s=buckets]').count() else None; pg.wait_for_timeout(200)
    pg.click('[data-act=editbucket][data-b=misc]'); pg.wait_for_timeout(200)
    check('L171 Misc: its name field is disabled and there is no Delete', pg.locator('#b_name').is_disabled() and pg.locator('[data-act=bdelete]').count() == 0)
    c.close()

    # ---------- L062: "Which one is it?" ----------
    c, pg = phone()
    # (a note of only words the rules already know, like "dinner and wifi 1200", has nothing to learn: see the report)
    q = speak(pg, 'dinner and wifi at Brightleaf 1200')
    ch = pg.eval_on_selector_all('#quickPreview [data-act=pickchoice]', 'xs=>xs.map(x=>x.innerText.trim())')
    check('L062 "dinner and wifi at Brightleaf 1200": "Which one is it?" with two buckets', 'Which one is it?' in q and ch == ['Household · Internet', 'Personal · Food'], (ch, q[:300]))
    pg.click('#quickPreview [data-act=pickchoice][data-i="1"]'); pg.wait_for_timeout(300)
    q = pg.inner_text('#quickPreview')
    lr = pg.evaluate("JSON.parse(localStorage.xt_learn||'{}')")
    check('L062 a tap sets Personal · Food, the question goes, and it learns', 'Which one is it?' not in q and 'Personal · Food' in q and (lr.get('brightleaf') or {}).get('bucket') == 'personal' and lr['brightleaf'].get('sub') == 'Food', (q[:300], lr))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = entv(pg)
    check('L062 …and saves there', len(e) == 1 and e[0]['bucket'] == 'personal' and e[0]['sub'] == 'Food', e)
    closeL(pg)
    q = speak(pg, 'dinner and wifi at Brightleaf 1200')
    # the learned bucket wins; its sub is worked out by the rules (L076), so "wifi" makes it Personal · Internet
    check('L062 said again: no question, straight to the learned bucket, Personal', 'Which one is it?' not in q and pg.locator('#quickPreview [data-act=pickchoice]').count() == 0 and '\nPersonal · ' in q and 'Household' not in q, q[:300])
    c.close()

    # ---------- L248: the built-in mic is gone ----------
    src = open(os.path.join(APP, 'app.js'), encoding='utf-8').read()
    check('L248 app.js never uses SpeechRecognition (nor useBuiltinMic)', 'SpeechRecognition' not in src and 'useBuiltinMic' not in src)
    spy = "window.__srMade=0;window.webkitSpeechRecognition=window.SpeechRecognition=function(){window.__srMade++;this.start=function(){};this.stop=function(){};this.abort=function(){}};"
    c, pg = phone(init=spy, storage={'local': {'xt_miclog': '[{"t":1,"m":"old"}]'}, 'session': {'xt_resume': '1'}})
    left = pg.evaluate("[localStorage.getItem('xt_miclog'), sessionStorage.getItem('xt_resume')]")
    check('L248 leftover xt_miclog and xt_resume are deleted at start', left == [None, None], left)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(600)
    if pg.locator('#layer [data-act=mic]').count(): pg.click('#layer [data-act=mic]'); pg.wait_for_timeout(300)
    check('L248 opening Speak never starts the browser\'s speech recogniser, even where it exists', pg.evaluate('window.__srMade') == 0 and pg.locator('#say').count() == 1)
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
