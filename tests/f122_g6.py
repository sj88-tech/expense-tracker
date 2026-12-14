import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 fixes, group g6: Gemini and scanning. Gemini is faked here (the phone key talks to a pretend Google); nothing real is
# contacted. Run through runport.py with a port from 10500..10599, or straight: python -X utf8 tests/f122_g6.py
import subprocess, time, json, datetime, zlib, struct
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

PORT = 10590
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:%d/' % PORT
KEY = 'AIzaTESTfake-key-000000000000000000000'
NOW = time.time() * 1000
T = datetime.date.today()
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}

def gem_ok(obj): return {'status': 200, 'body': json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(obj)}]}}]})}
def entry(title='Coffee', amount=200, **k):
  d = {'type': 'expense', 'amount': amount, 'currency': 'INR', 'date': None, 'bucket': 'personal', 'sub': None, 'person': None, 'title': title, 'note': None,
       'splitPerson': None, 'splitShare': None, 'tripRelated': None, 'country': None, 'confident': True}
  d.update(k); return d

class Fake:
  # fn(model, said, body) -> {'status', 'body'} or 'hold'
  def __init__(self): self.fn = None; self.seen = []; self.warm = []; self.held = []
  def router(self, r):
    u = r.request.url
    if u.startswith('https://generativelanguage.googleapis.com/'):
      if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=H, body='')
      if r.request.method == 'GET': self.warm.append(u); return r.fulfill(status=200, headers=H, body='{}')
      body = json.loads(r.request.post_data or '{}'); model = u.split('/models/')[1].split(':')[0]
      said = ''
      for p in body['contents'][0]['parts']:
        if 'text' in p: said = p['text']
      self.seen.append({'model': model, 'said': said, 't': time.time()})
      ans = self.fn(model, said, body) if self.fn else {'status': 500, 'body': '{}'}
      if ans == 'hold': self.held.append(r); return
      return r.fulfill(status=ans.get('status', 200), headers=H, body=ans.get('body', '{}'))
    if 'open.er-api.com' in u:
      return r.fulfill(status=200, headers=H, body=json.dumps({'result': 'success', 'rates': {'INR': 1, 'USD': 0.012, 'JPY': 1.79, 'EUR': 0.011}}))
    return r.continue_() if u.startswith('http://localhost') else r.abort()
  def release(self):
    for r in self.held:
      try: r.abort()
      except Exception: pass
    self.held = []

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

def png_file(path, seed=0):
  def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
  raw = b'\x00' + bytes([seed % 256, (seed * 7) % 256, (seed * 13) % 256])
  open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
  return path

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(fake, key=True, extra=None, ls=None):
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True); c.route('**/*', fake.router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      S = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
           'buckets': nb, 'trips': [], 'lastBackup': int(NOW), 'usdRate': 85, 'rates': {'USD': 85, 'JPY': 0.56, 'EUR': 90}, 'ratesAt': int(NOW), 'gemLocked': True}
      S.update(extra or {})
      st = {'xt_settings': json.dumps(S), 'xt_entries': '[]'}
      if key: st['xt_gemkey'] = KEY
      st.update(ls or {})
      pg.evaluate("(o)=>{localStorage.clear();for(const k in o)localStorage.setItem(k,o[k])}", st); pg.reload(); pg.wait_for_timeout(700)
      return c, pg, errs
    def speak(pg, text, wait=2200):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(300)
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')
    ents = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries||"[]")')
    def last(pg):
      e = ents(pg); return sorted(e, key=lambda x: x['createdAt'])[-1] if e else None
    def press(pg, act, **data):
      pg.evaluate("""([act,data])=>{const b=document.createElement('button');b.setAttribute('data-act',act);for(const k in data)b.setAttribute('data-'+k,data[k]);(document.querySelector('#layer')||document.body).appendChild(b);b.click();b.remove()}""", [act, data])
    def close_all(pg):
      for _ in range(3):
        pg.evaluate("document.querySelectorAll('#pickerSheet [data-act=closepicker]').forEach(b=>b.click())")
        press(pg, 'close'); pg.wait_for_timeout(200)

    F = Fake(); A = {}
    F.fn = lambda m, said, body: A.get(said.strip().lower(), {'status': 500, 'body': '{}'})
    c, pg, errs = phone(F)

    # B050: an amount said in words that the rules dropped: the card asks "What did you mean?"
    A['dosa forty rupees and coffee thirty rupees'] = gem_ok(entry('Dosa and coffee', 70))
    t = speak(pg, 'dosa forty rupees and coffee thirty rupees')
    check('B050 "dosa forty rupees and coffee thirty rupees": the card asks (₹40 or ₹70)', 'What did you mean?' in t and '₹70' in t, t)
    close_all(pg)

    # B046: no number said: Gemini's made-up amount isn't used, and Save asks for the amount
    A['coffee with priya'] = gem_ok(entry('Coffee with Priya', 150))
    t = speak(pg, 'Coffee with Priya')
    check('B046 "Coffee with Priya": Gemini\'s made-up ₹150 is not on the card', '150' not in t and 'No amount heard' in t, t)
    n0 = len(ents(pg)); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(500)
    check('B046 …Save saves nothing yet (the review asks for the amount)', len(ents(pg)) == n0 and pg.locator('#f_amt').count() == 1, ents(pg)[n0:])
    close_all(pg)
    # …an amount said in words that the rules didn't read is still filled in
    A['auto fare seventy'] = gem_ok(entry('Auto fare', 70))
    t = speak(pg, 'auto fare seventy')
    check('B046 an amount said in words still shows ("auto fare seventy" → ₹70)', '₹70' in t, t)
    close_all(pg)

    # B047: picking Gemini's reading in "What did you mean?": only the row said "every month" offers to be a bill
    A['netflix 649 every month and cab 300 and lunch 450'] = gem_ok({'entries': [entry('Netflix', 649, bucket='personal'), entry('Cab and lunch', 750, bucket='personal')]})
    t = speak(pg, 'netflix 649 every month and cab 300 and lunch 450', 2600)
    check('B047 the yellow box asks "What did you mean?"', 'What did you mean?' in t, t)
    if pg.locator('#quickPreview [data-act=asktheirs]').count(): pg.click('#quickPreview [data-act=asktheirs]'); pg.wait_for_timeout(400)
    asks = pg.evaluate("Array.from(document.querySelectorAll('#quickPreview .mflow')).map(x=>x.innerText)")
    check('B047 …after picking Gemini\'s reading only Netflix asks "Add it to your bills?"', len([a for a in asks if 'bills' in a]) == 1, asks)
    n0 = len(ents(pg)); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(500)
    bl = pg.evaluate('JSON.parse(localStorage.xt_settings).bills||[]')
    check('B047 …Save all adds one bill (Netflix), not "Cab and lunch"', len(ents(pg)) == n0 + 2 and [x['name'] for x in bl] == ['Netflix'], (ents(pg)[n0:], bl))
    close_all(pg)

    # B049: Gemini can't add a split nobody said
    A['dinner with rahul 1200'] = gem_ok(entry('Dinner with Rahul', 1200, splitPerson='Rahul', splitShare=600))
    t = speak(pg, 'dinner with Rahul 1200')
    check('B049 "dinner with Rahul 1200": no "Rahul owes you" on the card', 'owes you' not in t and '₹1,200' in t, t)
    n0 = len(ents(pg)); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(500)
    new = sorted(ents(pg), key=lambda x: x['createdAt'])[n0:]
    check('B049 …Save stores one ₹1,200 expense and no loan', len(new) == 1 and new[0]['amount'] == 1200 and new[0]['type'] == 'expense', new)
    close_all(pg)
    # …a split you did say still takes Gemini's reading
    A['dinner 1200 rahul owes half'] = gem_ok(entry('Dinner', 1200, splitPerson='Rahul', splitShare=600))
    t = speak(pg, 'dinner 1200 rahul owes half')
    check('B049 a split you said still shows ("Rahul owes you ₹600")', 'Rahul owes you ₹600' in t, t)
    close_all(pg)

    # B052: no date said, so Gemini's other day (last year) isn't taken; a date you did say shows its year
    LY = T.replace(year=T.year - 1).isoformat() if not (T.month == 2 and T.day == 29) else T.replace(year=T.year - 1, day=28).isoformat()
    A['groceries 1200'] = gem_ok(entry('Groceries', 1200, date=LY, bucket='household', sub='Grocery'))
    t = speak(pg, 'groceries 1200')
    check('B052 "groceries 1200": the card stays on Today, not Gemini\'s day last year', 'Today' in t and 'Sorted by Gemini' in t, t)
    n0 = len(ents(pg)); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(500)
    new = sorted(ents(pg), key=lambda x: x['createdAt'])[n0:]
    check('B052 …and it is saved on today', len(new) == 1 and new[0]['date'] == T.isoformat(), new)
    close_all(pg)
    said = 'groceries 1200 on %d %s last year' % (T.day, T.strftime('%B').lower())
    A[said] = gem_ok(entry('Groceries', 1200, date=LY, bucket='household', sub='Grocery'))
    t = speak(pg, said)
    check('B052 a day last year that you said: the card shows the year (%s)' % LY[:4], LY[:4] in t, t)
    close_all(pg)

    # B053: a joined entry keeps its breakdown note when Gemini answers note null
    A['swiggy 450 + zomato 320'] = gem_ok(entry('Swiggy and Zomato', 770, sub='Food'))
    t = speak(pg, 'Swiggy 450 + Zomato 320')
    n0 = len(ents(pg)); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(500)
    new = sorted(ents(pg), key=lambda x: x['createdAt'])[n0:]
    check('B053 "Swiggy 450 + Zomato 320": the saved note still lists the pieces', len(new) == 1 and new[0]['amount'] == 770 and 'Swiggy 450' in new[0]['note'] and 'Zomato 320' in new[0]['note'], (t, new))
    close_all(pg)

    # B057: saved before Gemini was asked: the saved note is not sent to Gemini afterwards
    def quick_said(pg, text, many=False):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(300)
      F.seen.clear(); pg.fill('#say', text); pg.wait_for_timeout(250); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(2000)
      return [x['said'] for x in F.seen]
    A['coffee 140'] = gem_ok(entry('Coffee', 140))
    n0 = len(ents(pg)); sent = quick_said(pg, 'coffee 140')
    check('B057 "coffee 140" saved within 250 ms: saved, and no Gemini call afterwards', len(ents(pg)) == n0 + 1 and not sent, sent)
    close_all(pg)
    n0 = len(ents(pg)); sent = quick_said(pg, 'cab 300 and lunch 450')
    check('B057 a list saved before Gemini is asked: both saved, no Gemini call afterwards', len(ents(pg)) == n0 + 2 and not sent, (sent, ents(pg)[n0:]))
    close_all(pg)

    print('page errors:', errs)
    check('no page errors', not errs, errs)
    c.close()

    # B048: after one Flash-Lite hiccup the slow Flash model isn't remembered for good
    F2 = Fake(); M = {'mode': 'hiccup'}
    def models_fn(m, said, body):
      if M['mode'] == 'hiccup': return {'status': 503, 'body': '{"error":{"message":"The model is overloaded."}}'} if 'lite' in m else gem_ok(entry('Lunch', 300))
      if 'lite' in m: return gem_ok(entry(said.strip().capitalize().split(' ')[0], int(said.split(' ')[-1])))
      return 'hold' # Flash takes 30–40 s
    F2.fn = models_fn
    c, pg, errs = phone(F2)
    t = speak(pg, 'lunch 300', 2500)
    check('B048 the hiccup: Flash answers this once', 'Sorted by Gemini' in t, t)
    check('B048 …but Flash is not remembered', pg.evaluate("localStorage.getItem('xt_gemmodel')") != 'gemini-3.6-flash', pg.evaluate("localStorage.getItem('xt_gemmodel')"))
    close_all(pg); M['mode'] = 'fine'; F2.seen.clear()
    t = speak(pg, 'cab 250', 2500)
    check('B048 Flash-Lite is fine again: the next note is sorted by Gemini, asked of Flash-Lite first', 'Sorted by Gemini' in t and F2.seen and 'lite' in F2.seen[0]['model'], (t, F2.seen))
    close_all(pg)
    # a phone already stuck on Flash before 1.22
    pg.evaluate("localStorage.setItem('xt_gemmodel','gemini-3.6-flash')"); F2.seen.clear()
    t = speak(pg, 'tea 30', 2500)
    check('B048 a phone already stuck on Flash asks Flash-Lite first and gets sorted', 'Sorted by Gemini' in t and F2.seen and 'lite' in F2.seen[0]['model'], (t, F2.seen))
    close_all(pg); F2.release()
    check('no page errors', not errs, errs)
    c.close()

    # B054: a key Google stopped accepting (or out of quota) is said in Settings › Gemini, the card stays quiet
    F3 = Fake(); K = {'ans': {'status': 400, 'body': '{"error":{"code":400,"message":"API key expired. Please renew the API key.","status":"INVALID_ARGUMENT"}}'}}
    F3.fn = lambda m, said, body: K['ans']
    c, pg, errs = phone(F3)
    def gem_settings(pg):
      pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(200)
      t = pg.evaluate("Array.from(document.querySelectorAll('.overlay')).map(x=>x.innerText).join('\\n')"); press(pg, 'close'); pg.wait_for_timeout(200); press(pg, 'close'); pg.wait_for_timeout(200); return t
    for s in ('coffee 140', 'lunch 300', 'cab 250'):
      t = speak(pg, s, 2000); close_all(pg)
    check('B054 the card stays quiet (no error on the preview)', 'Google' not in t, t)
    ov = gem_settings(pg)
    check('B054 an expired key: Settings › Gemini says Google stopped accepting it', 'stopped accepting your Gemini key' in ov and '✓ Gemini is connected' not in ov, ov[:500])
    K['ans'] = {'status': 429, 'body': '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}'}
    for s in ('tea 30', 'milk 60'):
      speak(pg, s, 2000); close_all(pg)
    ov = gem_settings(pg)
    check('B054 out of quota: Settings › Gemini says the key ran out of quota', 'out of quota' in ov and '✓ Gemini is connected' not in ov, ov[:500])
    K['ans'] = gem_ok(entry('Bread', 45))
    speak(pg, 'bread 45', 2000); close_all(pg)
    ov = gem_settings(pg)
    check('B054 once Google answers again: back to "✓ Gemini is connected"', '✓ Gemini is connected' in ov and 'out of quota' not in ov, ov[:500])
    check('no page errors', not errs, errs)
    c.close()

    # B055: scan and connect errors say what really went wrong
    import tempfile
    BILL = png_file(os.path.join(tempfile.gettempdir(), 'f122_g6_bill_%d.png' % os.getpid()), 3)
    F4 = Fake(); K4 = {'fn': None}
    F4.fn = lambda m, said, body: K4['fn'](m)
    c, pg, errs = phone(F4)
    def scan_text(pg, fn):
      K4['fn'] = fn
      pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(250)
      pg.set_input_files('#scanPick', BILL); pg.wait_for_timeout(2500)
      t = pg.evaluate("(document.querySelector('#layer')||document.body).innerText"); close_all(pg); return t
    t = scan_text(pg, lambda m: {'status': 503, 'body': '{"error":{"code":503,"message":"The model is overloaded. Please try again later.","status":"UNAVAILABLE"}}'})
    check('B055 (a) every model overloaded: "busy, try again in a minute", not the photo', 'busy' in t and 'whole bill in the photo' not in t, t)
    t = scan_text(pg, lambda m: {'status': 200, 'body': '{"promptFeedback":{"blockReason":"OTHER"}}'})
    check('B055 (b) a blocked/empty answer is not called "not a bill"', 'doesn’t look like a bill' not in t and 'Couldn’t read' in t, t)
    t = scan_text(pg, lambda m: {'status': 429, 'body': '{"error":{"code":429,"message":"Quota exceeded for metric: generate_content_requests, limit: 15","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.QuotaFailure","violations":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel"}]}]}}'})
    check('B055 (c) a per-minute 429: "wait a moment", not "out of quota … billing"', 'out of quota' not in t and 'moment' in t, t)
    t = scan_text(pg, lambda m: {'status': 429, 'body': '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","status":"RESOURCE_EXHAUSTED"}}'})
    check('B055 (c) …a real out-of-quota 429 still says out of quota', 'out of quota' in t, t)
    # B056: a bill whose currency comes back in lower case ("usd") is still in dollars, not rupees
    sb = {'type': 'expense', 'amount': 12, 'currency': 'usd', 'date': T.isoformat(), 'bucket': 'personal', 'sub': 'Food', 'title': 'Diner lunch', 'note': None, 'shop': 'Diner', 'items': ['Burger'], 'isBill': True, 'confident': True, 'country': 'us', 'currencyShown': True}
    K4['fn'] = lambda m: gem_ok(sb)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(250)
    pg.set_input_files('#scanPick', BILL); pg.wait_for_timeout(2500)
    t = pg.inner_text('#quickPreview') if pg.locator('#quickPreview').count() else ''
    check('B056 a "usd" bill shows US$12, not ₹12', '₹12' not in t.replace('₹1,', '') and ('$12' in t or 'USD' in t), t)
    n0 = len(ents(pg))
    if pg.locator('[data-act=quicksave]').count(): pg.click('[data-act=quicksave]'); pg.wait_for_timeout(600)
    new = sorted(ents(pg), key=lambda x: x['createdAt'])[n0:]
    check('B056 …and it is saved as USD 12', len(new) == 1 and new[0]['currency'] == 'USD' and new[0].get('origAmount') == 12, new)
    close_all(pg)
    # (d) connecting a key: every model 404, or Google says the country isn't supported
    pg.evaluate("localStorage.removeItem('xt_gemkey')"); pg.reload(); pg.wait_for_timeout(600)
    def connect(fn):
      K4['fn'] = fn
      pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(200)
      pg.fill('#gemKey', KEY); pg.click('[data-act=gemon]'); pg.wait_for_timeout(1200)
      t = pg.evaluate("Array.from(document.querySelectorAll('.overlay')).map(x=>x.innerText).join('\\n')"); press(pg, 'close'); pg.wait_for_timeout(200); press(pg, 'close'); pg.wait_for_timeout(200); return t
    t = connect(lambda m: {'status': 404, 'body': '{"error":{"code":404,"message":"models/%s is not found for API version v1beta","status":"NOT_FOUND"}}' % m})
    check('B055 (d) connect, every model 404: "isn’t available for this key or country", not "check your connection"', 'available' in t and 'Check your connection' not in t, t)
    t = connect(lambda m: {'status': 400, 'body': '{"error":{"code":400,"message":"User location is not supported for the API use.","status":"FAILED_PRECONDITION"}}'})
    check('B055 (d) connect, location not supported: "isn’t available … country"', 'country' in t and 'Check your connection' not in t, t)
    check('B055 …and the key is not kept', not pg.evaluate("localStorage.getItem('xt_gemkey')"))
    try: os.remove(BILL)
    except OSError: pass
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('\n' + ('%d FAILED' % len(fails) if fails else 'all passed'))
sys.exit(1 if fails else 0)
