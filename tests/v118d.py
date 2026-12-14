import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.18: a note that names another country, with no trip on and no money said ("400 for MRT Singapore trip"):
# the card asks "Rupees or Singapore dollars?" (the home money you set up, or that country's money).
# What's picked is what's saved, and starting a trip afterwards never changes it.
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8785', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8785/'
GEM = {}; gemSeen = []
def router(r):
  u = r.request.url
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); said = body['contents'][0]['parts'][0]['text']
    gemSeen.append(body); ans = GEM.get(said.strip().lower())
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()

SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"
J = lambda pg, js: pg.evaluate(js)
TODAY = datetime.date.today().isoformat()
RATES_IN = {'SGD': 65, 'USD': 85, 'THB': 2.5, 'JPY': 0.56}

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(tzid='Asia/Kolkata', w=390):
      c = b.new_context(viewport={'width': w, 'height': 844}, timezone_id=tzid); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs
    nb = None
    def seed(pg, st, ents=None):
      global nb
      pg.goto(BASE); pg.wait_for_timeout(300)
      if nb is None: nb = pg.evaluate("XT.STARTER_BUCKETS([])")
      pg.evaluate(SEED, [ents or [], dict({'setupDone': True, 'name': 'Test', 'seen117': True, 'seen118': True, 'buckets': nb}, **st)]); pg.reload(); pg.wait_for_timeout(900)
    IN = lambda **k: dict({'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'rates': RATES_IN}, **k)
    def typein(pg, text, wait=700):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')
    card = lambda pg: pg.inner_text('#quickPreview')
    on = lambda pg, c: pg.get_attribute(f'#quickPreview [data-act=curpick][data-c={c}]', 'aria-pressed') == 'true'
    def last(pg): return sorted(J(pg, "__ledger.entries"), key=lambda e: e['createdAt'])[-1]
    def sheet_text(pg): return pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() and pg.is_visible('#pickerSheet') else ''
    def notrip(pg):
      if pg.locator('[data-act=tripaskno]').count() and pg.is_visible('[data-act=tripaskno]'): pg.click('[data-act=tripaskno]'); pg.wait_for_timeout(200)

    # ================= 1. her example, phone at home =================
    c, pg, errs = phone()
    seed(pg, IN())
    cd = typein(pg, '400 for MRT Singapore trip')
    check('the card asks "Rupees or Singapore dollars?"', 'Rupees or Singapore dollars?' in cd, cd)
    check('…rupees picked to start, each with what it comes to: ₹400 ≈ S$6.15, S$400 ≈ ₹26,000', on(pg, 'INR') and not on(pg, 'SGD') and '≈ S$6.15' in cd and '≈ ₹26,000' in cd, cd)
    check('…the title reads "MRT · Singapore trip", and the trip line is still there', 'MRT · Singapore trip' in cd and 'Looks like Singapore' in cd, cd)
    pg.click('#quickPreview [data-act=curpick][data-c=SGD]'); pg.wait_for_timeout(200); cd = card(pg)
    check('tap S$400: the amount on the card is S$400 ≈ ₹26,000', on(pg, 'SGD') and 'S$400 ≈ ₹26,000' in cd, cd)
    cd = typein(pg, '400 for MRT Singapore trip today')
    check('typing more keeps the pick', on(pg, 'SGD') and 'S$400 ≈ ₹26,000' in cd, cd)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = last(pg)
    check('saved as 400 Singapore dollars (₹26,000)', e['currency'] == 'SGD' and e['origAmount'] == 400 and e['amount'] == 26000, e)
    sh = sheet_text(pg)
    check('then "Are you in Singapore?", which no longer says it will change the money', 'Are you in Singapore?' in sh and 'goes in as' not in sh, sh)
    notrip(pg)
    cd = typein(pg, '400 for MRT Singapore trip')
    check('the next Singapore note starts with what you picked last', on(pg, 'SGD'), cd)
    pg.click('#quickPreview [data-act=curpick][data-c=INR]'); pg.wait_for_timeout(150)
    check('…and rupees is one tap back', on(pg, 'INR') and '₹400' in card(pg) and 'S$400 ≈' not in card(pg), card(pg))
    pg.click('#quickPreview [data-act=awaygo]'); pg.wait_for_timeout(400)
    eid = last(pg)['id']
    check('Start a trip: saves it and opens travel mode', 'Start travel mode' in pg.inner_text('#layer'), pg.inner_text('#layer')[:300])
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(400)
    t = J(pg, "__ledger.settings.trip"); e = [x for x in J(pg, "__ledger.entries") if x['id'] == eid][0]
    check('…the trip starts and the entry stays ₹400 as picked (it used to turn into S$400 ≈ ₹26,000)', t and e['trip'] == t['id'] and e['currency'] == 'INR' and e['amount'] == 400 and not e.get('origAmount'), [t, e])
    cd = typein(pg, 'MRT 2.50 in Singapore')
    check('on a Singapore trip, a Singapore note: no question (the trip\'s own money)', 'Rupees or' not in cd and pg.locator('#quickPreview [data-act=curpick]').count() == 0, cd)
    cd = typein(pg, 'taxi in Bangkok 300')
    check('…a Bangkok note on that trip asks "Singapore dollars or baht?", the trip\'s money to start', 'Singapore dollars or baht?' in cd and on(pg, 'SGD') and 'S$300' in cd and '≈ ₹750' in cd, cd)
    pg.click('#quickPreview [data-act=curpick][data-c=THB]'); pg.wait_for_timeout(200); cd = card(pg)
    check('…tap baht: ฿300 ≈ ₹750 on the card', on(pg, 'THB') and '฿300 ≈ ₹750' in cd, cd)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(500)
    e = last(pg)
    check('…saved as 300 baht (₹750), on the Singapore trip', e['currency'] == 'THB' and e['origAmount'] == 300 and e['amount'] == 750 and e.get('trip') == t['id'], e)
    cd = typein(pg, 'chai in delhi 20')
    check('…a note naming home on that trip asks "Singapore dollars or rupees?"; the phone is on India time, so rupees to start', 'Singapore dollars or rupees?' in cd and on(pg, 'INR') and '≈ ₹1,300' in cd and '≈ S$0.31' in cd, cd)
    cd = typein(pg, 'tuk tuk bangkok 1.50')
    check('…"tuk tuk bangkok 1.50" on that trip: ฿1.50 is too little to be a fare, so no question (S$1.50)', pg.locator('#quickPreview [data-act=curpick]').count() == 0 and 'S$1.50' in cd, cd)
    check('no page errors (1)', not errs, errs); c.close()

    # ================= 2. good first guesses, lists, joined entries =================
    c, pg, errs = phone()
    seed(pg, IN())
    cd = typein(pg, 'MRT 2.50 in Singapore')
    check('"MRT 2.50 in Singapore": cents, so Singapore dollars to start', 'Rupees or Singapore dollars?' in cd and on(pg, 'SGD') and 'S$2.50' in cd, cd)
    cd = typein(pg, 'bus singapore 2')
    check('"bus singapore 2": ₹2 is too little to be a fare, so S$2 to start', on(pg, 'SGD'), cd)
    pg.click('#quickPreview [data-act=curpick][data-c=INR]'); pg.wait_for_timeout(150)
    cd = typein(pg, 'bus singapore 3')
    check('…rupees picked a moment ago, yet "bus singapore 3" still starts on S$3 (the amount comes before the last pick)', on(pg, 'SGD'), cd)
    cd = typein(pg, 'lunch 14.50 in singapore')
    check('…and so do cents: S$14.50 to start', on(pg, 'SGD') and 'S$14.50' in cd, cd)
    cd = typein(pg, 'taxi singapore 400')
    check('…an amount that fits both starts on the last pick, rupees', on(pg, 'INR') and 'Rupees or Singapore dollars?' in cd, cd)
    cd = typein(pg, 'flights to singapore 45000')
    check('"flights to singapore 45000": only rupees make sense, so no question', 'Rupees or' not in cd and 'Planning a trip to Singapore?' in cd and '₹45,000' in cd, cd)
    cd = typein(pg, 'coffee 5 dollars in Singapore')
    check('"coffee 5 dollars in Singapore": the money was said, no question', 'Rupees or' not in cd and 'S$5' in cd, cd)
    cd = typein(pg, 'in Bangkok: taxi 300 and dinner 800')
    check('a list in Bangkok: one question for the whole note, "Rupees or baht?"', cd.count('Rupees or baht?') == 1 and '2 entries' in cd and on(pg, 'INR'), cd)
    pg.click('#quickPreview [data-act=curpick][data-c=THB]'); pg.wait_for_timeout(200); cd = card(pg)
    check('…pick baht: both rows in baht, total 2 entries · ₹2,750', '2 entries · ₹2,750' in cd and '฿300' in cd and '฿800' in cd, cd)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    ents = sorted(J(pg, "__ledger.entries"), key=lambda e: e['origAmount'] or 0)
    check('…saved both as baht', [(x['currency'], x['origAmount'], x['amount']) for x in ents] == [('THB', 300, 750), ('THB', 800, 2000)], ents)
    notrip(pg)
    cd = typein(pg, 'in Bangkok: coffee 300 and cake 200')
    check('one entry joined from two: asks once, starting with baht (picked a moment ago)', 'Rupees or baht?' in cd and on(pg, 'THB') and '฿500' in cd and 'Make it 2 entries' in cd, cd)
    pg.click('#quickPreview [data-act=groupsplit]'); pg.wait_for_timeout(300); cd = card(pg)
    check('…Make it 2 entries: the rows keep baht, and the question stays', '฿300' in cd and '฿200' in cd and 'Rupees or baht?' in cd and on(pg, 'THB'), cd)
    pg.click('#quickPreview [data-act=curpick][data-c=INR]'); pg.wait_for_timeout(200); cd = card(pg)
    rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('…and rupees switches both rows', len(rows) == 2 and '₹300' in rows[0] and '₹200' in rows[1] and not any('฿' in r for r in rows), rows)
    pg.click('#quickPreview [data-act=curpick][data-c=THB]'); pg.wait_for_timeout(200)
    pg.click('#quickPreview [data-act=manyone]'); pg.wait_for_timeout(300); cd = card(pg)
    check('Make it one entry from two baht rows: ฿500, and the question stays', '฿500' in cd and 'Rupees or baht?' in cd and on(pg, 'THB'), cd)
    cd = typein(pg, 'taxi in Bangkok 300 and MRT in Singapore 2.50')
    rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('two countries in one note: two rows, the Singapore one in S$ (cents)', len(rows) == 2 and 'S$2.50' in rows[1], [cd, rows])
    # 1.22: with several entries each question names its entry ("Taxi: rupees or baht?"); tap Rupees in the baht box
    other, mine = 1, 0
    before = rows[other]
    pg.click('#quickPreview [data-act=curpick][data-l=THB][data-c=INR]'); pg.wait_for_timeout(200)
    rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('…"Rupees" in the box only switches the rows of that country', rows[other] == before and rows[mine].split('\n')[-1].strip().startswith('₹'), [before, rows])
    cd = card(pg)
    check('…and each country gets its own question: "Taxi: rupees or baht?" and "MRT: rupees or Singapore dollars?"', cd.count('Taxi: rupees or baht?') == 1 and cd.count('MRT: rupees or Singapore dollars?') == 1 and pg.locator('#quickPreview .askbox').count() == 2, cd)
    pg.click('#quickPreview [data-act=curpick][data-l=THB][data-c=THB]'); pg.wait_for_timeout(200)
    rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('…baht in the first box: the taxi is ฿300, the MRT stays S$2.50', len(rows) == 2 and '฿300' in rows[0] and 'S$2.50' in rows[1], rows)
    pg.click('#quickPreview [data-act=curpick][data-l=SGD][data-c=INR]'); pg.wait_for_timeout(200)
    rows = pg.locator('#quickPreview .mrow').all_inner_texts()
    check('…rupees in the second box: the MRT is in rupees (₹3 on the row), the taxi stays ฿300', len(rows) == 2 and '฿300' in rows[0] and rows[1].split('\n')[-1].strip().startswith('₹') and 'S$' not in rows[1], rows)
    pg.click('#quickPreview [data-act=manyone]'); pg.wait_for_timeout(300); cd = card(pg)
    check('…Make it one entry from rows in different money: a rupee total, no money question', 'Rupees or' not in cd and pg.locator('#quickPreview [data-act=curpick]').count() == 0 and '₹' in cd, cd)
    cd = typein(pg, 'sashimi japan trip 400')
    check('"sashimi japan trip 400": "Rupees or yen?", titled "Sashimi · Japan trip"', 'Rupees or yen?' in cd and on(pg, 'INR') and 'Sashimi · Japan trip' in cd, cd)
    pg.goto(BASE + '?say=' + '400 for MRT Singapore trip'.replace(' ', '%20')); pg.wait_for_timeout(1200)
    check('a ?say= link with that note opens the card with the question (not the editor)', pg.locator('#quickPreview [data-act=curpick]').count() == 2 and 'Rupees or Singapore dollars?' in card(pg), pg.inner_text('#layer')[:300])
    check('no page errors (2)', not errs, errs); c.close()

    # ================= 3. the phone is on that country's time =================
    c, pg, errs = phone('Asia/Singapore')
    seed(pg, IN())
    cd = typein(pg, 'chicken rice singapore 6')
    check('phone on Singapore time: Singapore dollars to start', 'Rupees or Singapore dollars?' in cd and on(pg, 'SGD') and 'S$6' in cd, cd)
    check('no page errors (3)', not errs, errs); c.close()

    # ================= 4. a Singapore-dollar home (the home money set up, not rupees) =================
    c, pg, errs = phone('Asia/Singapore')
    seed(pg, {'home': 'SGD', 'homeCountry': 'sg', 'homePack': 'sg', 'homeTz': 'Asia/Singapore', 'rates': {'INR': 0.0154, 'USD': 1.31}})
    cd = typein(pg, 'dosa in Chennai 120')
    check('SGD home, "dosa in Chennai 120": "Singapore dollars or rupees?", S$120 to start', 'Singapore dollars or rupees?' in cd and on(pg, 'SGD'), cd)
    pg.click('#quickPreview [data-act=curpick][data-c=INR]'); pg.wait_for_timeout(200); cd = card(pg)
    check('…pick rupees: ₹120 ≈ S$1.85', on(pg, 'INR') and '₹120 ≈ S$1.85' in cd, cd)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = last(pg)
    check('…saved as 120 rupees, S$1.85 at home', e['currency'] == 'INR' and e['origAmount'] == 120 and e['amount'] == 1.85, e)
    check('no page errors (4)', not errs, errs); c.close()

    # ================= 5. Gemini spots a place the rules don't know =================
    c, pg, errs = phone()
    seed(pg, IN())
    pg.evaluate("localStorage.setItem('xt_gemkey','AIzaTEST-not-real-0000000000000000000')"); pg.reload(); pg.wait_for_timeout(800)
    GEM['lunch at lau pa sat 15'] = {'type': 'expense', 'amount': 15, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': 'Lunch at Lau Pa Sat', 'confident': True, 'country': 'sg'}
    cd = typein(pg, 'lunch at lau pa sat 15', 150)
    check('before Gemini answers: no question (the rules don\'t know Lau Pa Sat)', 'Rupees or' not in cd, cd)
    pg.wait_for_timeout(2300); cd = card(pg)
    check('…after: "Rupees or Singapore dollars?" on the card', 'Rupees or Singapore dollars?' in cd and on(pg, 'INR'), cd)
    check('no page errors (5)', not errs, errs); c.close()
    b.close()
finally:
  srv.terminate()
print('\nall passed' if not fails else f'\n{len(fails)} FAILED: {fails}')
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
