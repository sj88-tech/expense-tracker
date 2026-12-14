import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.17.1: Sterling notices a trip from what you log (places, local dollars, words from abroad, Gemini), planned trips,
# and the phone's time zone.
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8768', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8768/'
URL = 'https://script.google.com/macros/s/TEST117/exec'
sheet = {'rows': {}, 'ctx': None, 'buckets': None}
def sheet_route(route):
  req = route.request; H = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
  if req.method == 'POST':
    body = json.loads(req.post_data)
    for o in body.get('ops', []):
      if o['op'] == 'upsert': sheet['rows'][o['id']] = json.loads(o['row'][-1])
      elif o['op'] == 'delete': sheet['rows'].pop(o['id'], None)
    if body.get('ctx'):
      c = dict(body['ctx'])
      if c.get('buckets'): sheet['buckets'] = c.pop('buckets')
      sheet['ctx'] = c
    return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': len(body.get('ops', []))}))
  if 'pull=1' in req.url:
    return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': list(sheet['rows'].values()), 'buckets': sheet['buckets'], 'ctx': sheet['ctx'], 'ai': False}))
  return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling'}))
def router(r):
  u = r.request.url
  if u.startswith('https://script.google.com/'): return sheet_route(r)
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); said = body['contents'][0]['parts'][0]['text']
    ans = GEM.get(said.strip().lower()); gemSeen.append(body)
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()
GEM = {}; gemSeen = []

def E(i, date, t, a, b, s, title, **k):
  d = {'id': i, 'date': date, 'type': t, 'amount': a, 'currency': 'INR', 'bucket': b, 'sub': s, 'title': title, 'createdAt': 1700000000000}; d.update(k); return d
SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"
OLD = None  # filled from the page: the pre-1.17 default buckets
J = lambda pg, js: pg.evaluate(js)

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(w=390, tzid=None):
      c = b.new_context(viewport={'width': w, 'height': 844}, **({'timezone_id': tzid} if tzid else {})); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs
    def seed(pg, ents, st):
      pg.goto(BASE); pg.wait_for_timeout(300); pg.evaluate(SEED, [ents, st]); pg.reload(); pg.wait_for_timeout(900)
    ST = lambda **k: dict({'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in'}, **k)

    import datetime
    TODAY = datetime.date.today()
    D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()
    def say(pg, text, wait=900):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    def sheet_text(pg): return pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() else ''
    def last(pg): return sorted(J(pg, "__ledger.entries"), key=lambda e: e['createdAt'])[-1]

    # ================= your two examples =================
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'SGD': 70, 'THB': 2.5, 'AUD': 60}))
    say(pg, 'grab singapore $5')
    e = last(pg); sh = sheet_text(pg)
    check('"grab singapore $5" is saved as 5 Singapore dollars', e['currency'] == 'SGD' and e['origAmount'] == 5 and e['amount'] == 350, e)
    check('…and Sterling asks "Are you in Singapore?"', 'Are you in Singapore?' in sh, sh)
    pg.click('[data-act=tripaskplan][data-w=now]'); pg.wait_for_timeout(200)
    lt = pg.inner_text('#layer')
    check('Yes opens travel mode with Singapore picked and says the expense goes in', 'Singapore' in pg.inner_text('#tripList') and 'will go into this trip' in lt and 'Start travel mode' in lt, lt[:600])
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    t = J(pg, "__ledger.settings.trip"); e = [x for x in J(pg, "__ledger.entries") if x['id'] == e['id']][0]
    check('trip started, and the Grab ride moved into it as Travel · Cabs & trains', t and t['countryId'] == 'sg' and e['trip'] == t['id'] and (e['bucket'], e['sub']) == ('travel', 'Cabs & trains') and e['currency'] == 'SGD' and e['amount'] == 350, [t, e])
    check('the trip total counts it (no more "Welcome back: ₹0")', 'S$5' in pg.inner_text('#app') or '₹350' in pg.inner_text('#app'), pg.inner_text('#app')[:400])
    say(pg, 'kopi 2'); check('on the trip: no question', not sheet_text(pg) and last(pg)['currency'] == 'SGD')
    check('no page errors (example 1)', not errs, errs); c.close()

    c, pg, errs = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'SGD': 70}))
    say(pg, 'flights to singapore 45000')
    sh = sheet_text(pg); e = last(pg)
    check('"flights to singapore 45000": Travel · Flights in rupees, and "Planning a trip to Singapore?"', (e['bucket'], e['sub'], e['currency'], e['amount']) == ('travel', 'Flights', 'INR', 45000) and 'Planning a trip to Singapore?' in sh, [e, sh])
    pg.click('[data-act=tripaskplan][data-w=later]'); pg.wait_for_timeout(200)
    check('Plan it: the trip form is set to Later', 'Plan this trip' in pg.inner_text('#layer') and pg.locator('#tripStartPick').count() == 1)
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(200)
    check('no first day picked: says so on the form, nothing saved', 'Pick the first day' in pg.inner_text('#layer') and not J(pg, "__ledger.settings.trips || []"))
    pg.fill('#tripStartPick', D(10)); pg.click('[data-act=tripl][data-l="7"]'); pg.wait_for_timeout(100)
    check('the date stays when you change how long', pg.input_value('#tripStartPick') == D(10))
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    trips = J(pg, "__ledger.settings.trips"); tp = trips[0] if trips else {}
    e = [x for x in J(pg, "__ledger.entries") if x['id'] == e['id']][0]
    check('planned trip saved: starts in 10 days, 7 days long; travel mode not on yet', tp.get('planned') and tp['start'] == D(10) and tp['end'] == D(16) and not J(pg, "__ledger.settings.trip"), tp)
    check('the flight is in the trip and still in rupees', e['trip'] == tp['id'] and e['currency'] == 'INR' and e['amount'] == 45000, e)
    say(pg, 'airbnb singapore 20000')
    sh = sheet_text(pg)
    check('a later booking: "Part of your Singapore trip?"', 'Part of your Singapore trip?' in sh, sh)
    pg.click('[data-act=tripaskadd]'); pg.wait_for_timeout(200)
    check('…added to it', last(pg)['trip'] == tp['id'])
    say(pg, 'dinner at home 500'); check('everyday spending at home: no question', not sheet_text(pg))
    pg.click('[data-act=close] >> visible=true'); pg.wait_for_timeout(100)
    pg.click('#tabs [data-act=tab][data-v=stats]'); pg.wait_for_timeout(150); pg.click(f'#app [data-act=tripopen][data-id="{tp["id"]}"]'); pg.wait_for_timeout(150)
    lt = pg.inner_text('#layer')
    check('the planned trip\'s screen: dates, starts in 10 days, ₹65,000, Start travel mode now', 'starts in 10 days' in lt and '₹65,000' in lt and 'Start travel mode now' in lt, lt[:500])
    check('no page errors (example 2)', not errs, errs); c.close()

    # ================= when a planned trip's day comes =================
    c, pg, errs = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'THB': 2.5}, trips=[{'id': 't_p', 'name': 'Bangkok · Dec', 'country': 'Thailand', 'countryId': 'th', 'currency': 'THB', 'place': 'Bangkok', 'start': D(0), 'end': D(4), 'who': 'solo', 'group': [], 'planned': True}]))
    txt = pg.inner_text('#app')
    check('Home: "Your Bangkok trip starts today", with Start travel mode', 'Your Bangkok trip starts today' in txt, txt[:400])
    # 1.22: a Needs-you card: Remind me later → Tomorrow
    pg.click('#needsYou [data-act=nylater][data-k="tripgo:t_p"]'); pg.wait_for_timeout(200); pg.click('#pickerSheet [data-act=nylaterok][data-n="1"]'); pg.wait_for_timeout(600)
    check('"Remind me later · Tomorrow" hides it until tomorrow', 'starts today' not in pg.inner_text('#app'))
    pg.evaluate("(()=>{const s=JSON.parse(localStorage.xt_settings);s.trips[0].askAfter=null;delete s.nyHide;localStorage.xt_settings=JSON.stringify(s)})()"); pg.reload(); pg.wait_for_timeout(800)
    pg.click('[data-act=tripgo]'); pg.wait_for_timeout(200)
    t = J(pg, "__ledger.settings.trip")
    check('Start travel mode: the planned trip is now the trip you\'re on', t and t['id'] == 't_p' and not t.get('planned') and not J(pg, "__ledger.settings.trips"), t)
    say(pg, 'tuk tuk 200'); check('…and amounts are in baht', last(pg)['currency'] == 'THB' and last(pg)['trip'] == 't_p')
    check('no page errors (planned)', not errs, errs); c.close()

    # ================= "Not a trip" =================
    c, pg, errs = phone()
    # 1.18: a phone has today's rates; without one, Save now asks for it instead of counting baht or dollars 1:1
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'SGD': 70, 'THB': 2.5, 'USD': 85}))
    # 1.18: the card asks which money first ("Rupees or Singapore dollars?"); the trip question no longer changes it
    if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
    pg.fill('#say', ''); pg.fill('#say', 'grab 12'); pg.wait_for_timeout(900); cd = pg.inner_text('#quickPreview')
    check('"grab 12": the card asks "Rupees or Singapore dollars?", rupees to start', 'Rupees or Singapore dollars?' in cd and pg.get_attribute('#quickPreview [data-act=curpick][data-c=INR]', 'aria-pressed') == 'true', cd)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('"grab 12": Sterling knows Grab is Singapore and asks, without changing the money', 'Are you in Singapore?' in sheet_text(pg) and 'goes in as' not in sheet_text(pg), sheet_text(pg))
    pg.click('[data-act=tripaskno]'); pg.wait_for_timeout(100)
    e = last(pg); check('Not a trip: the entry stays as it was', e['currency'] == 'INR' and e['amount'] == 12 and not e.get('trip'))
    say(pg, 'mrt 2'); check('…and no asking about Singapore again for two weeks', not sheet_text(pg))
    say(pg, '300 baht massage'); check('a different country still asks', 'Are you in Thailand?' in sheet_text(pg), sheet_text(pg))
    pg.click('[data-act=tripaskno]')
    for w in ['uber 250', 'lunch in mumbai 800', 'netflix $15', 'singapore noodles 300', 'swiggy 450', 'salary 5000 dollars']:
      say(pg, w); check(f'"{w}": no question', not sheet_text(pg))
    check('no page errors (not a trip)', not errs, errs); c.close()

    # ================= Gemini spots what the rules miss =================
    c, pg, errs = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'AUD': 60, 'THB': 2.5}))
    pg.evaluate("localStorage.setItem('xt_gemkey','AIzaTEST-not-real-0000000000000000000')"); pg.reload(); pg.wait_for_timeout(800)
    GEM['taxi in darwin 30 dollars'] = {'type': 'expense', 'amount': 30, 'currency': 'AUD', 'bucket': 'personal', 'sub': 'Commute', 'title': 'Taxi in Darwin', 'confident': True, 'country': 'au'}
    GEM['songthaew to old town 80'] = {'type': 'expense', 'amount': 80, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Commute', 'title': 'Songthaew', 'confident': True, 'country': 'th'}
    GEM['coffee 200'] = {'type': 'expense', 'amount': 200, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': 'Coffee', 'confident': True, 'country': None}
    say(pg, 'taxi in darwin 30 dollars', 2500)
    e = last(pg)
    check('Gemini: "taxi in Darwin 30 dollars" is Australian dollars (the rules alone said US)', e['currency'] == 'AUD' and e['amount'] == 1800, e)
    check('Gemini was told the home country and asked for the country', gemSeen and 'country' in json.dumps(gemSeen[-1]['generationConfig']['responseSchema']) and "home country (in)" in gemSeen[-1]['systemInstruction']['parts'][0]['text'])
    check('…and Sterling asks "Are you in Australia?"', 'Are you in Australia?' in sheet_text(pg), sheet_text(pg))
    pg.click('[data-act=tripaskno]')
    if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
    pg.fill('#say', ''); pg.fill('#say', 'songthaew to old town 80'); pg.wait_for_timeout(2500); cd = pg.inner_text('#quickPreview')
    check('Gemini knows a songthaew is Thailand: the card asks "Rupees or baht?"', 'Rupees or baht?' in cd, cd)
    pg.click('#quickPreview [data-act=curpick][data-c=THB]'); pg.wait_for_timeout(150); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('…baht picked and saved, then "Are you in Thailand?"', 'Are you in Thailand?' in sheet_text(pg) and last(pg)['currency'] == 'THB', sheet_text(pg))
    pg.click('[data-act=tripaskplan][data-w=now]'); pg.wait_for_timeout(200); pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    e = last(pg); check('…started: the ride is 80 baht in the trip', e['currency'] == 'THB' and e['origAmount'] == 80 and e['amount'] == 200 and e['trip'], e)
    c.close(); c, pg, errs2 = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata'))
    pg.evaluate("localStorage.setItem('xt_gemkey','AIzaTEST-not-real-0000000000000000000')"); pg.reload(); pg.wait_for_timeout(800)
    say(pg, 'coffee 200', 2500); check('Gemini says home: no question, rupees', not sheet_text(pg) and last(pg)['currency'] == 'INR')
    check('no page errors (Gemini)', not errs and not errs2, errs + errs2); c.close()

    # ================= time zone =================
    c, pg, errs = phone(tzid='Asia/Singapore')
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'SGD': 70}))
    txt = pg.inner_text('#app')
    check('phone on Singapore time, no trip: "Travelling in Singapore?"', 'Travelling in Singapore?' in txt, txt[:300])
    check('…and home time is NOT changed to Singapore (the old bug)', J(pg, "__ledger.settings.homeTz") == 'Asia/Kolkata')
    pg.click('[data-act=tzstart]'); pg.wait_for_timeout(200)
    check('Start a trip: Singapore picked', 'Singapore' in pg.inner_text('#tripList') and pg.locator('#tripList [data-c=sg]').count() == 1)
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(200)
    check('trip on; the card is gone', J(pg, "__ledger.settings.trip.countryId") == 'sg' and 'Travelling in' not in pg.inner_text('#app'))
    pg.click('#app [data-act=tripend]'); pg.wait_for_timeout(200)
    check('ending the trip while still in Singapore keeps India as home time, and doesn\'t ask again', J(pg, "__ledger.settings.homeTz") == 'Asia/Kolkata' and 'Travelling in' not in pg.inner_text('#app'))
    c.close(); c, pg, errs2 = phone(tzid='Asia/Bangkok')
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata'))
    pg.click('#needsYou [data-act=nyx][data-k^="tz:"]'); pg.wait_for_timeout(500)  # 1.22: a Needs-you card: ✕ removes it for this month
    check('✕ hides it', 'Travelling in' not in pg.inner_text('#app'))
    pg.reload(); pg.wait_for_timeout(800); check('…and it stays hidden after reopening', 'Travelling in' not in pg.inner_text('#app'))
    c.close(); c, pg, errs3 = phone(tzid='Asia/Calcutta')
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata'))
    check('Calcutta and Kolkata are the same time zone: no card', 'Travelling' not in pg.inner_text('#app'))
    check('no page errors (time zone)', not errs and not errs2 and not errs3, errs + errs2 + errs3); c.close()

    b.close()
finally:
  srv.kill()
print('\n' + ('all passed' if not fails else f'{len(fails)} FAILED: ' + '; '.join(fails)))
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
