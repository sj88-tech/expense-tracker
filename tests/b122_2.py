import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 baseline (b122_2): ledger behaviours no test locked in yet, checked on 1.21 as it is.
#   L100 split share must be > 0 and < the total     L152 an entry keeps its trip only if tripTag
#   L046 paid back / returned / borrowed from me      L176 Add back defaults
#   L063 "Add <bucket>" in the Speak preview           L265 on a trip, Gemini's Personal doesn't beat Travel
#   L167 the trip form fetches a missing rate once     L039 Type it is always one entry
# Runs in Chromium; python -X utf8 tests/on_webkit.py tests/b122_2.py runs it in WebKit.
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8811', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8811/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
T = datetime.date.today(); TODAY = T.isoformat()
DD = lambda n: (T + datetime.timedelta(days=n)).isoformat()

def ent(i, date, amt, b, title, typ='expense', **k):
  x = {'id': 'e%d' % i, 'date': date, 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

TRIP = {'id': 't_sg1', 'country': 'Singapore', 'countryId': 'sg', 'currency': 'SGD', 'pack': None, 'start': DD(-2), 'end': DD(4), 'who': 'solo', 'withFamily': False, 'group': [], 'place': None, 'name': 'Singapore · trip', 'sawAway': False}

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(extra=None, ents=None, ai=None, rates=None, buckets=None):
      # ai: the fake sheet's answer to a Gemini request (body has "ai"); rates: the fake rate source's answer
      S = {'posts': [], 'ai': [], 'rates': []}
      def router(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'):
          if r.request.method == 'GET':
            if 'pull=1' in u:
              return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': bool(ai), 'v': 120, 'waiting': []}))
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
          body = json.loads(r.request.post_data or '{}')
          if 'ai' in body:
            S['ai'].append(body['ai'])
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entry': ai(body['ai']) if ai else None}))
          S['posts'].append(body)
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': len(body.get('ops') or []), 'ctxSaved': True}))
        if u.startswith('https://open.er-api.com/') or u.startswith('https://api.frankfurter.app/'):
          S['rates'].append(u)
          if rates is None: return r.fulfill(status=500, headers=H, body='{}')
          return r.fulfill(status=200, headers=H, body=json.dumps(rates))
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = buckets if buckets is not None else pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW), 'sheetUrl': SHEET,
            'rates': {'USD': 83.5}, 'ratesFor': 'INR', 'rateDate': TODAY}
      ST.update(extra or {})
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ents or []])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg, S
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries)')
    def closeL(pg):
      if pg.locator('#layer [data-act=close]').count(): pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    def speak(pg, text, ms=1300):
      pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
      pg.fill('#say', text); pg.wait_for_timeout(ms)
      return pg.inner_text('#quickPreview')
    errline = lambda pg: pg.inner_text('.errline') if pg.locator('.errline').count() else ''

    # ---------- L100: a split share must be more than 0 and less than the total ----------
    c, pg, S = phone()
    q = speak(pg, 'dinner 3000 split with Priya')
    pg.click('#quickPreview [data-act=quickedit] >> nth=-1'); pg.wait_for_timeout(300)
    check('L100 split: "dinner 3000 split with Priya" opens the review with a share field', pg.locator('#f_sa').count() == 1 and pg.locator('#f_sp').count() == 1, q[:200])
    pg.fill('#f_sa', '3000'); pg.dispatch_event('#f_sa', 'input'); pg.wait_for_timeout(150)
    check('L100 …a share equal to the total says "Share must be less than the total"', 'Share must be less than the total' in pg.inner_text('#splitInfo'), pg.inner_text('#splitInfo'))
    pg.click('[data-act=save]'); pg.wait_for_timeout(300)
    check('L100 …Save is refused with "Their share must be less than the total" on the share', errline(pg) == 'Their share must be less than the total' and entv(pg) == [] and pg.locator('#f_sa').count() == 1, (errline(pg), entv(pg)))
    pg.fill('#f_sa', '0'); pg.dispatch_event('#f_sa', 'input'); pg.wait_for_timeout(150)
    check('L100 …a share of 0 says the same', 'Share must be less than the total' in pg.inner_text('#splitInfo'), pg.inner_text('#splitInfo'))
    pg.click('[data-act=save]'); pg.wait_for_timeout(300)
    check('L100 …and Save is refused again, nothing saved', errline(pg) == 'Their share must be less than the total' and entv(pg) == [], (errline(pg), entv(pg)))
    pg.fill('#f_sa', '1000'); pg.dispatch_event('#f_sa', 'input'); pg.wait_for_timeout(150)
    check('L100 …a share of 1000 says what you pay', 'You pay' in pg.inner_text('#splitInfo') and '2,000' in pg.inner_text('#splitInfo'), pg.inner_text('#splitInfo'))
    pg.fill('#f_sp', ''); pg.click('[data-act=save]'); pg.wait_for_timeout(300)
    check('L100 …without a name: "Add who you split with"', errline(pg) == 'Add who you split with' and entv(pg) == [], errline(pg))
    pg.fill('#f_sp', 'Priya'); pg.click('[data-act=save]'); pg.wait_for_timeout(400)
    e = entv(pg)
    check('L100 …a good split saves your part and Priya\'s share as lent', len(e) == 2 and sorted((x['type'], x['amount']) for x in e) == [('expense', 2000), ('lent', 1000)], e)
    closeL(pg); c.close()
    # a quick save with a share as big as the total opens the review instead of saving
    c, pg, S = phone()
    q = speak(pg, 'dinner 3000 split with Priya she owes 3000')
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    check('L100 quick save with a bad split opens the review, nothing saved', entv(pg) == [] and pg.locator('#f_sa').count() == 1 and pg.locator('[data-act=save]').count() == 1, (q[:200], entv(pg)))
    closeL(pg); c.close()

    # ---------- L152: an entry keeps its trip only if tripTag ----------
    old = [ent(1, DD(-40), 900, 'travel', 'Hawker lunch', trip='t_old', currency='SGD', origAmount=14, rate=64), ent(2, DD(-1), 300, 'personal', 'Chai')]
    c, pg, S = phone(ents=old, extra={'trips': [dict(TRIP, id='t_old', start=DD(-45), end=DD(-38))], 'rates': {'USD': 83.5, 'SGD': 64}})
    pg.click('nav.tabs [data-v=activity]'); pg.wait_for_timeout(250)
    if pg.locator('#app [data-act=edit][data-id=e1]').count() == 0:
      pg.evaluate("window.__ledger && 0"); pg.click('#app [data-act=actrange]'); pg.wait_for_timeout(150); pg.click('[data-act=rangepick][data-v="3m"]'); pg.click('[data-act=rangeok]'); pg.wait_for_timeout(250)
    pg.click('#app [data-act=edit][data-id=e1]'); pg.wait_for_timeout(300)
    check('L152 no trip on: editing an old trip entry shows no trip chip', pg.locator('#layer [data-act=triptoggle]').count() == 0)
    pg.fill('#f_title', 'Hawker lunch, Maxwell'); pg.click('[data-act=save]'); pg.wait_for_timeout(400)
    e1 = [x for x in entv(pg) if x['id'] == 'e1'][0]
    check('L152 …saving it keeps its trip', e1['title'] == 'Hawker lunch, Maxwell' and e1.get('trip') == 't_old', e1)
    closeL(pg); c.close()
    c, pg, S = phone(ents=[ent(3, DD(-1), 640, 'travel', 'Taxi', trip='t_sg1', currency='SGD', origAmount=10, rate=64), ent(4, DD(-1), 300, 'personal', 'Chai')],
                     extra={'trip': TRIP, 'rates': {'USD': 83.5, 'SGD': 64}})
    pg.click('nav.tabs [data-v=activity]'); pg.wait_for_timeout(250)
    pg.click('#app [data-act=edit][data-id=e4]'); pg.wait_for_timeout(300)
    chip = pg.inner_text('#layer [data-act=triptoggle]') if pg.locator('#layer [data-act=triptoggle]').count() else ''
    check('L152 on a trip: an entry without one is "Not part of the trip"', 'Not part of the trip' in chip, chip)
    pg.fill('#f_title', 'Chai at home'); pg.click('[data-act=save]'); pg.wait_for_timeout(400)
    check('L152 …and saving it leaves it out of the trip', [x for x in entv(pg) if x['id'] == 'e4'][0].get('trip') is None, entv(pg))
    closeL(pg)
    pg.click('#app [data-act=edit][data-id=e3]'); pg.wait_for_timeout(300)
    chip = pg.inner_text('#layer [data-act=triptoggle]') if pg.locator('#layer [data-act=triptoggle]').count() else ''
    check('L152 …a trip entry shows "Part of Singapore trip"', 'Part of Singapore trip' in chip, chip)
    pg.click('#layer [data-act=triptoggle]'); pg.wait_for_timeout(200)
    pg.click('[data-act=save]'); pg.wait_for_timeout(400)
    e3 = [x for x in entv(pg) if x['id'] == 'e3'][0]
    check('L152 …untick the chip and save: trip is null', e3.get('trip') is None, e3)
    closeL(pg); c.close()

    # ---------- L046: paid back / returned / borrowed from me (what Speak shows and saves) ----------
    # (people you already have: a new name in "X borrowed … from me" isn't picked up, see the report)
    PEOPLE = [ent(10, DD(-5), 2000, 'loans', 'Lent Rahul', typ='lent', person='Rahul'), ent(11, DD(-5), 1500, 'loans', 'Borrowed Priya', typ='borrowed', person='Priya'),
              ent(12, DD(-9), 250, 'loans', 'Kabir paid back', typ='repaid_to_me', person='Kabir')]
    for say, typ, who in [('today finally paid back 500 to Priya', 'repaid_by_me', 'Priya'), ('kal gave back 300 to Priya', 'repaid_by_me', 'Priya'),
                          ('Rahul returned 700 to me', 'repaid_to_me', 'Rahul'), ('Kabir borrowed 400 from me', 'lent', 'Kabir')]:
      c, pg, S = phone(ents=PEOPLE)
      speak(pg, say); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
      new = [x for x in entv(pg) if x['id'] not in ('e10', 'e11', 'e12')]
      check(f'L046 "{say}" saves {typ} with {who}', len(new) == 1 and new[0]['type'] == typ and new[0].get('person') == who, new)
      c.close()
    c, pg, S = phone(ents=PEOPLE)
    speak(pg, 'returned 800 to Amazon'); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    new = [x for x in entv(pg) if x['id'] not in ('e10', 'e11', 'e12')]
    check('L046 "returned 800 to Amazon" is not a repayment (no person, not a loan)', len(new) == 1 and new[0]['type'] in ('expense', 'refund') and not new[0].get('person') and new[0]['bucket'] != 'loans', new)
    c.close()

    # ---------- L176: Add back defaults ----------
    c, pg, S = phone()
    nb = pg.evaluate('XT.STARTER_BUCKETS([])')
    nb = [x for x in nb if x['id'] != 'gifts']
    per = [x for x in nb if x['id'] == 'personal'][0]
    per['subs'] = ['Eating out' if s == 'Food' else s for s in per['subs']]; per['aliases'] = dict(per.get('aliases') or {}, Food='Eating out')
    c.close()
    c, pg, S = phone(buckets=nb, extra={'redirects': {'gifts': 'personal'}})
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(250)
    pg.click('[data-act=addbackdefaults]'); pg.wait_for_timeout(300)
    st = setv(pg); ids = [x['id'] for x in st['buckets']]
    toast = pg.inner_text('#toast') if pg.locator('#toast').count() else ''
    check('L176 Add back defaults: Gifts (and the other missing defaults) come back before Misc', ids == ['personal', 'travel', 'household', 'business', 'family', 'mommed', 'dadmed', 'gifts', 'misc'], ids)
    check('L176 …Travel stands in for Fam Travel (no Fam Travel added)', 'famtravel' not in ids)
    p2 = [x for x in st['buckets'] if x['id'] == 'personal'][0]
    check('L176 …a renamed sub is not added back (Eating out kept, no Food; Commute kept, no Travel)', 'Food' not in p2['subs'] and 'Eating out' in p2['subs'] and 'Travel' not in p2['subs'] and 'Commute' in p2['subs'], p2['subs'])
    check('L176 …the returning bucket\'s redirect is cleared', 'gifts' not in (st.get('redirects') or {}), st.get('redirects'))
    check('L176 …toast counts what came back: "Added back 4 buckets / sub-buckets"', 'Added back 4 buckets / sub-buckets' in toast, toast)
    pg.wait_for_timeout(300)
    pg.click('[data-act=addbackdefaults]'); pg.wait_for_timeout(300)
    toast = pg.inner_text('#toast') if pg.locator('#toast').count() else ''
    check('L176 …tap again: "You already have all the defaults", nothing changes', 'You already have all the defaults' in toast and [x['id'] for x in setv(pg)['buckets']] == ids, toast)
    c.close()
    # kept the old set (travel117 = 'kept'): Fam Travel comes back
    c, pg, S = phone()
    nb2 = [x for x in pg.evaluate('XT.STARTER_BUCKETS([])') if x['id'] != 'travel']
    c.close()
    c, pg, S = phone(buckets=nb2, extra={'travel117': 'kept'})
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(250)
    pg.click('[data-act=addbackdefaults]'); pg.wait_for_timeout(300)
    ids = [x['id'] for x in setv(pg)['buckets']]
    check('L176 kept the old buckets: Add back defaults gives Fam Travel, not Travel', 'famtravel' in ids and 'travel' not in ids and ids[-1] == 'misc', ids)
    c.close()

    # ---------- L063: "Add <bucket>" in the preview ----------
    c, pg, S = phone()
    nb3 = [x for x in pg.evaluate('XT.STARTER_BUCKETS([])') if x['id'] != 'gifts']
    c.close()
    c, pg, S = phone(buckets=nb3)
    q = speak(pg, 'gift for mom 2000')
    check('L063 no Gifts bucket: the preview offers "Add Gifts"', pg.locator('#quickPreview [data-act=addmissing]').count() == 1 and 'Add Gifts' in q, q[:300])
    pg.click('#quickPreview [data-act=addmissing]'); pg.wait_for_timeout(400)
    ids = [x['id'] for x in setv(pg)['buckets']]
    check('L063 …tapping it adds Gifts just before Misc', 'gifts' in ids and ids.index('gifts') == ids.index('misc') - 1, ids)
    q = pg.inner_text('#quickPreview')
    check('L063 …and the entry moves to Gifts · Family, the offer gone', 'Gifts · Family' in q and pg.locator('#quickPreview [data-act=addmissing]').count() == 0, q[:300])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = entv(pg)
    check('L063 …saved as Gifts · Family', len(e) == 1 and e[0]['bucket'] == 'gifts' and e[0]['sub'] == 'Family', e)
    c.close()

    # ---------- L265: on a trip Gemini's "Personal" doesn't beat the rules' Travel ----------
    gem = lambda t: {'type': 'expense', 'amount': 30, 'bucket': 'personal', 'sub': 'Food', 'title': 'Dinner', 'note': None, 'confident': True}
    c, pg, S = phone(ai=gem, extra={'trip': TRIP, 'aiOn': True, 'rates': {'USD': 83.5, 'SGD': 64}})
    speak(pg, 'dinner 30', 600)
    gem_done = lambda: wait_for(pg, "document.querySelector('#quickPreview') && document.querySelector('#quickPreview').innerText.includes('Sorted by Gemini')", 6000)
    got = gem_done(); q = pg.inner_text('#quickPreview')
    check('L265 Gemini was asked about "dinner 30" and answered', got and S['ai'] == ['dinner 30'], (S['ai'], q[:300]))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = entv(pg)
    check('L265 on a trip, Gemini saying Personal · Food still saves Travel · Food', len(e) == 1 and e[0]['bucket'] == 'travel' and e[0]['sub'] == 'Food' and e[0].get('trip') == 't_sg1', (q[:300], e))
    c.close()
    # on the same trip Gemini's other buckets still apply (only Personal is held back)
    c, pg, S = phone(ai=lambda t: {'type': 'expense', 'amount': 30, 'bucket': 'household', 'sub': 'Food', 'title': 'Dinner', 'note': None, 'confident': True}, extra={'trip': TRIP, 'aiOn': True, 'rates': {'USD': 83.5, 'SGD': 64}})
    speak(pg, 'dinner 30', 600)
    got = wait_for(pg, "document.querySelector('#quickPreview') && document.querySelector('#quickPreview').innerText.includes('Sorted by Gemini')", 6000)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = entv(pg)
    check('L265 …while Gemini saying Household · Food on the trip is used', got and len(e) == 1 and e[0]['bucket'] == 'household' and e[0]['sub'] == 'Food', e)
    c.close()

    # ---------- L167: the trip form fetches a missing rate once per currency ----------
    c, pg, S = phone(rates={'result': 'success', 'rates': {'USD': 0.012}})  # the rate source answers, but without SGD or THB
    n0 = len(S['rates'])
    pg.click('#app [data-act=trip]'); pg.wait_for_timeout(1200)
    check('L167 trip form for Singapore (no SGD rate): one rate request', len(S['rates']) - n0 == 1, S['rates'])
    for l in ['3', '14', '7']:
      pg.click(f'[data-act=tripl][data-l="{l}"]'); pg.wait_for_timeout(250)
    pg.click('[data-act=tripw][data-w=f]'); pg.wait_for_timeout(250); pg.click('[data-act=tripw][data-w="0"]'); pg.wait_for_timeout(250)
    pg.wait_for_timeout(3000)
    check('L167 …redrawing the form for 3 s asks no more (no fetch loop)', len(S['rates']) - n0 == 1, S['rates'])
    pg.click('[data-act=tripc][data-c=th]'); pg.wait_for_timeout(1000)
    check('L167 …Thailand (no THB rate) asks once more', len(S['rates']) - n0 == 2, S['rates'])
    pg.click('[data-act=tripc][data-c=sg]'); pg.wait_for_timeout(400); pg.click('[data-act=tripc][data-c=th]'); pg.wait_for_timeout(1000)
    check('L167 …back to Singapore and Thailand again: no new requests', len(S['rates']) - n0 == 2, S['rates'])
    c.close()

    # ---------- L039: Type it is always one entry ----------
    c, pg, S = phone()
    pg.click('#app [data-act=capture][data-m=type]'); pg.wait_for_timeout(300)
    check('L039 "or type it" opens the form (amount field)', pg.locator('#f_amt').count() == 1)
    pg.fill('#f_title', 'coffee 300 and cab 200'); pg.fill('#f_amt', '500'); pg.click('[data-act=save]'); pg.wait_for_timeout(400)
    e = entv(pg)
    check('L039 the form with "coffee 300 and cab 200" as the title saves one entry of ₹500', len(e) == 1 and e[0]['amount'] == 500, (errline(pg), e))
    closeL(pg)
    pg.click('#app [data-act=capture][data-m=type]'); pg.wait_for_timeout(300)
    pg.fill('#f_amt', '300 and 200'); pg.fill('#f_title', 'Snacks'); pg.click('[data-act=save]'); pg.wait_for_timeout(400)
    e = entv(pg)
    # 1.22 (T08): two numbers in the amount box are no amount, so nothing is saved and the box asks for one
    check('L039 the amount "300 and 200" in the form never makes two entries (1.22: it asks "Add an amount")', len(e) == 1 and 'Add an amount' in errline(pg), (errline(pg), e))
    closeL(pg)
    # the same words in Speak do make two
    speak(pg, 'coffee 300 and cab 200')
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = entv(pg)
    check('L039 …while Speak saves "coffee 300 and cab 200" as two entries', len(e) == 3 and sorted(x['amount'] for x in e)[:2] == [200, 300], e)
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
