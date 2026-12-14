import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.19: one note, several entries, one of them abroad. "Paid EMI. for phone, 1200. Japan trip, 200" asked "Rupees or yen?"
# for ₹1,400 (both entries) and Save all put the EMI into the Japan trip. Now the question is the Japan entry's alone
# and names it, only that entry goes into the trip, and Gemini's reading can't bring Japan back onto the EMI.
import subprocess, time, json, re, datetime
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8793', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8793/'
norm = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^\w\s]', ' ', re.sub(r'(?<=\d),(?=\d)', '', s.lower()))).strip()
E = lambda **k: dict({'type': 'expense', 'currency': 'INR', 'bucket': 'misc', 'sub': None, 'person': None, 'note': None, 'date': None, 'splitPerson': None, 'splitShare': None, 'tripRelated': None, 'country': None, 'confident': True}, **k)
GEM = {}  # normalised note -> Gemini's answer ('L:' for the list reading)
def router(r):
  u = r.request.url
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); said = body['contents'][0]['parts'][0]['text']
    lst = 'entries' in json.dumps(body['generationConfig'].get('responseSchema', {}))[:200]
    ans = GEM.get(('L:' if lst else '') + norm(said))
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()

NOTE = 'Paid EMI. for phone, 1200. Japan trip, 200'
today = datetime.date.today()
JP = {'id': 't_jp', 'name': 'Japan · Dec', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'start': (today - datetime.timedelta(days=3)).isoformat(), 'end': (today + datetime.timedelta(days=4)).isoformat()}
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def phone(trips=None, gem=False):
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata'); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      S = {'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': True, 'seen119': True, 'buckets': nb, 'trips': trips or [], 'rates': {'JPY': 0.56}, 'ratesFor': 'INR', 'rateDate': today.isoformat()}
      pg.evaluate("([s,g])=>{localStorage.clear();localStorage.xt_entries='[]';localStorage.xt_settings=JSON.stringify(s);if(g)localStorage.setItem('xt_gemkey','AIzaTEST-not-real-0000000000000000000')}", [S, gem])
      pg.reload(); pg.wait_for_timeout(900)
      pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
      return c, pg
    def say(pg, t, wait=1300):
      pg.fill('#say', ''); pg.fill('#say', t); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')
    asks = lambda pg: ' | '.join(pg.eval_on_selector_all('#quickPreview .askbox:not(.flowbox)', 'bs => bs.map(b => b.innerText.replace(/\\s+/g, " "))'))

    # 1. the money question is the Japan entry's, and names it
    c, pg = phone()
    txt = say(pg, NOTE)
    check('the question names the entry: "Japan trip: rupees or yen?"', 'Japan trip: Rupees or yen?' in txt or 'Japan trip: rupees or yen?' in txt, txt)
    q = asks(pg)
    check('…for ₹200 / ¥200, not the whole note', '₹200' in q and '¥200' in q and '1,400' not in q and '1,200' not in q, q)
    check('two entries on the card', '2 entries' in txt, txt)
    txt = say(pg, 'In Bangkok: coffee 300 and cake 200')
    check('a place said up front still asks once for both', ('฿500' in txt or 'THB 500' in txt or '500' in txt) and txt.count('?') >= 1 and 'Coffee:' not in txt, txt)
    c.close()

    # 2. Save all puts only the Japan entry into the trip
    c, pg = phone(trips=[JP])
    say(pg, NOTE)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(700)
    shown = pg.inner_text('body')
    check('after saving: "Part of your Japan trip?"', 'Part of your Japan trip?' in shown, shown[-400:])
    if pg.is_visible('[data-act=tripaskadd]'): pg.click('[data-act=tripaskadd]'); pg.wait_for_timeout(500)
    es = pg.evaluate('__ledger.entries.map(e => ({ t: e.title, a: e.amount, c: e.currency, trip: e.trip || null, b: e.bucket }))')
    emi = [e for e in es if 'EMI' in (e['t'] or '')]; jp = [e for e in es if 'Japan' in (e['t'] or '')]
    check('the EMI is not in the trip', emi and emi[0]['trip'] is None and emi[0]['b'] != 'travel', es)
    check('the Japan entry is', jp and jp[0]['trip'] == 't_jp', es)
    c.close()

    # 3. Gemini reads the same money: the EMI stays at home, no question for it
    GEM['L:' + norm(NOTE)] = {'entries': [E(title='Phone EMI', amount=1200), E(title='Japan trip', amount=200, bucket='personal', sub='Travel', country='JP')]}
    c, pg = phone(gem=True)
    txt = say(pg, NOTE, 2600)
    check('with Gemini: no "What did you mean?"', 'What did you mean?' not in txt, txt)
    q = asks(pg)
    check('with Gemini: still only the Japan entry is asked about', 'Japan trip:' in q and '1,200' not in q and '1,400' not in q, q)
    c.close()

    # 4. Gemini counts the money differently: its reading doesn't put Japan on the EMI either
    GEM['L:' + norm(NOTE)] = {'entries': [E(title='Phone EMI', amount=1200), E(title='Japan trip', amount=200, currency='JPY', bucket='personal', sub='Travel', country='JP')]}
    c, pg = phone(gem=True)
    txt = say(pg, NOTE, 2600)
    check('Gemini counted it differently: "What did you mean?"', 'What did you mean?' in txt, txt)
    check('…its reading shows the EMI in rupees', '₹1,200' in asks(pg) and '¥1,200' not in asks(pg), asks(pg))
    if pg.is_visible('#quickPreview [data-act=asktheirs]'): pg.click('#quickPreview [data-act=asktheirs]'); pg.wait_for_timeout(500)
    q = asks(pg)
    check('after choosing it: no money question for the EMI or the whole note', '1,400' not in q and '1,200' not in q, q)
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print(f'{len(fails)} failures' if fails else 'all 1.19 checks passed')
sys.exit(1 if fails else 0)
