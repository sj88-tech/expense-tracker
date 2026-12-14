import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.17.5: amount box fits and backspace works, no month caret, refund days, plurals, narrow-phone fixes
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8776', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8776/'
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
    c, pg, errs = phone(360)
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    ents = [E('a1', D(0), 'expense', 500, 'travel', 'Misc', 'Japan trip expense'),
            E('a2', D(-1), 'refund', 799, 'personal', 'Shopping', 'Myntra refund'),
            E('a3', D(-2), 'lent', 2000, 'loans', None, 'Lent to Rahul', person='Rahul'),
            E('a4', D(-3), 'borrowed', 1500, 'loans', None, 'Borrowed from Priya', person='Priya')]
    seed(pg, ents, ST(buckets=nb, seen117=True, seen118=True))
    pg.click('#tabs [data-act=tab][data-v=activity]'); pg.wait_for_timeout(200)
    caps = pg.inner_text('#app')
    check('a day with only a refund shows +₹799, not "−-₹799"', '+₹799' in caps and '−-' not in caps and '--₹' not in caps, caps[:600])
    check('no ⌄ next to the month', '⌄' not in pg.inner_text('#app .mpill'))
    pg.locator('#app .swipe .item').first.click(); pg.wait_for_timeout(400)
    fit = lambda: J(pg, "(()=>{const a=document.querySelector('#f_amt');return [a.value,a.scrollWidth,a.clientWidth,a.getBoundingClientRect().right,innerWidth]})()")
    r = fit(); check('Edit entry: 500 shows in full', r[0] == '500' and r[1] <= r[2], r)
    pg.locator('#f_amt').click(position={'x': 3, 'y': 20}); pg.wait_for_timeout(150)
    check('tapping the amount puts the cursor at the end', J(pg, "document.querySelector('#f_amt').selectionStart") == 3)
    pg.keyboard.press('Backspace'); pg.wait_for_timeout(100)
    check('…so backspace deletes the last digit', pg.input_value('#f_amt') == '50')
    pg.keyboard.type('000.75'); pg.wait_for_timeout(100)
    r = fit(); check('typing more grows the box (50000.75 fits)', r[0] == '50000.75' and r[1] <= r[2], r)
    pg.fill('#f_amt', '12345678.90'); pg.dispatch_event('#f_amt', 'input'); pg.wait_for_timeout(100)
    r = fit(); check('a very long amount shrinks to fit, inside the screen', r[1] <= r[2] and r[3] <= r[4], r)
    check('the ₹ button is at least 36px wide', J(pg, "document.querySelector('.big-amt .cur').getBoundingClientRect().width") >= 36)
    check('the hint says "Sterling learns from your fixes"', 'Sterling learns from your fixes' in pg.inner_text('#layer'))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    pg.click('#tabs [data-act=tab][data-v=people]'); pg.wait_for_timeout(200)
    t = pg.inner_text('#app')
    check('People: "1 person", not "1 people"', '1 person' in t and '1 people' not in t, t[:300])
    pg.click('#tabs [data-act=tab][data-v=stats]'); pg.wait_for_timeout(200); pg.click('#app [data-act=speriod][data-p=year]'); pg.wait_for_timeout(200)
    for w in (360, 320):
      pg.set_viewport_size({'width': w, 'height': 780}); pg.wait_for_timeout(200)
      check(f'Stats Year at {w}px: no sideways scroll', J(pg, "document.documentElement.scrollWidth") <= w, J(pg, "document.documentElement.scrollWidth"))
    check('Stats legend rows are at least 36px tall', J(pg, "Math.min(...[...document.querySelectorAll('.legend button')].map(b=>b.getBoundingClientRect().height))") >= 36)
    pg.set_viewport_size({'width': 360, 'height': 780})
    pg.click('#tabs [data-act=tab][data-v=home]'); pg.wait_for_timeout(200)
    check('"Owed to you" pill is at least 32px tall', J(pg, "document.querySelector('.owedpill').getBoundingClientRect().height") >= 32)
    pg.click('[data-act=settings]'); pg.wait_for_timeout(200); pg.click('[data-act=setsec][data-s=advanced]'); pg.wait_for_timeout(200)
    before = J(pg, "!!__ledger.settings.quickLaunch")
    pg.click('label[data-act=qlaunch]'); pg.wait_for_timeout(200)
    check('tapping the words "Open straight to Speak" flips the switch', J(pg, "!!__ledger.settings.quickLaunch") != before)
    check('Settings says "4 entries on this phone"', '4 entries on this phone' in pg.inner_text('#layer'))
    check('no page errors', not errs, errs); c.close()
    b.close()
finally:
  srv.terminate()
print('\nALL OK' if not fails else f'\n{len(fails)} FAILED: {fails}')
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
