import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.17.2: no more pop-ups at the top. Five looks: the Undo strip where it happened, a quiet strip above the tabs,
# problems shown on the field, working… on the button, and Home cards for big moments and problems.
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8770', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8770/'
URL = 'https://script.google.com/macros/s/TEST117/exec'
sheet = {'rows': {}, 'ctx': None, 'buckets': None}
SHEET_DOWN = [False]
def sheet_route(route):
  req = route.request
  if SHEET_DOWN[0]: return route.fulfill(status=500, body='down')
  H = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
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
    TODAY = datetime.date.today().isoformat()
    def at_top(pg):
      # anything showing in the top third of the screen that floats over the page (the old pop-up)
      return pg.evaluate("[...document.querySelectorAll('body *')].filter(e=>{const s=getComputedStyle(e);if(s.position!=='fixed'||s.display==='none'||s.visibility==='hidden')return false;const r=e.getBoundingClientRect();return r.height>0&&r.top<innerHeight/3&&r.bottom<innerHeight/2&&e.id!=='layer'&&!e.closest('#layer')&&!e.classList.contains('sheet-back')}).map(e=>e.id||e.className)")
    def snack(pg): return pg.locator('#toast')
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    TR = [{'id': 't_a', 'name': 'Goa · Nov 2026', 'place': 'Goa', 'country': 'India', 'countryId': 'in', 'currency': 'INR', 'start': '2026-11-01', 'end': '2026-11-04', 'who': 'friends', 'group': ['Rahul']},
          {'id': 't_b', 'name': 'Kerala · Aug 2026', 'place': 'Kerala', 'country': 'India', 'countryId': 'in', 'currency': 'INR', 'start': '2026-08-01', 'end': '2026-08-05', 'who': 'solo', 'group': []}]
    ents = [E('a1', '2026-11-02', 'expense', 3000, 'travel', 'Food', 'Dinner', trip='t_a', group='g1', splitN=2, splitTotal=6000), E('a2', '2026-11-02', 'lent', 3000, 'loans', None, 'Split: Dinner', person='Rahul', trip='t_a', group='g1'),
            E('b1', '2026-08-02', 'expense', 9000, 'travel', 'Stay', 'Houseboat', trip='t_b'), E('h1', TODAY, 'expense', 450, 'personal', 'Food', 'Swiggy')]
    seed(pg, ents, ST(buckets=nb, seen117=True, seen118=True, trips=TR, homeTz='Asia/Kolkata'))

    # ---- 1: Undo where it happened ----
    pg.click('#app [data-act=limit][data-b=personal]'); pg.wait_for_timeout(100); pg.fill('#pickerSheet input', '5000'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(200)
    st = pg.locator('#app .undoC')
    check('1 budget set from Home: the Undo strip sits right under that budget', st.count() == 1 and 'Personal: ₹5,000 a month' in st.inner_text() and pg.evaluate("document.querySelector('#app .undoC').previousElementSibling.dataset.b") == 'personal', st.count())
    check('1 …nothing at the top of the screen', not at_top(pg), at_top(pg))
    pg.click('#app .undoC [data-act=undo]'); pg.wait_for_timeout(150)
    check('1 Undo takes the budget back off', not J(pg, "__ledger.settings.budgets.personal"))
    pg.wait_for_timeout(3200); check('1 the strip is gone after 3 seconds', pg.locator('.undoC').count() == 0)
    pg.evaluate("document.querySelector('#app [data-act=settings]').click()"); pg.wait_for_timeout(150); pg.click('[data-act=setsec][data-s=money]'); pg.wait_for_timeout(150)
    pg.click('.overlay [data-act=tripopen][data-id=t_b]'); pg.wait_for_timeout(150); pg.click('#layer [data-act=tripdel]'); pg.wait_for_timeout(100); pg.click('[data-act=tripdokeep]'); pg.wait_for_timeout(200)
    st = pg.locator('#layer .undoC')
    check('1 trip deleted: the strip is in the trip list, with Undo', st.count() == 1 and 'Trip deleted' in st.inner_text() and pg.locator('#layer .list:has(.undoC) [data-act=tripopen]').count() >= 1, pg.inner_text('#layer')[:300])
    check('1 …and no pop-up at the bottom either', not pg.is_visible('#toast'))
    pg.click('#layer .undoC [data-act=undo]'); pg.wait_for_timeout(150)
    check('1 Undo brings the trip back', len(J(pg, "__ledger.settings.trips")) == 2)
    pg.click('#layer [data-act=close]') if pg.locator('#layer [data-act=close]').count() else None; pg.wait_for_timeout(100)
    pg.evaluate("document.querySelectorAll('.overlay').forEach(()=>0)"); c.close()

    c, pg, errs2 = phone()
    seed(pg, ents, ST(buckets=nb, seen117=True, seen118=True, trips=TR, homeTz='Asia/Kolkata'))
    pg.click('#tabs [data-act=tab][data-v=stats]'); pg.wait_for_timeout(150); pg.click('#app [data-act=tripopen][data-id=t_a]'); pg.wait_for_timeout(150)
    pg.click('#layer [data-act=settle]'); pg.wait_for_timeout(100)
    pg.click('#pickerSheet [data-act=settledo][data-v=part]'); pg.wait_for_timeout(100)
    check('3 settle with no amount: said under the amount, in red', pg.locator('#pickerSheet .errline').count() == 1 and 'Type how much was paid' in pg.inner_text('#pickerSheet .errline') and 'fieldbad' in pg.get_attribute('#settleAmt', 'class'))
    pg.fill('#settleAmt', '1'); pg.wait_for_timeout(50)
    check('3 …and it clears as soon as you type', pg.locator('#pickerSheet .errline').count() == 0)
    pg.click('#pickerSheet [data-act=settledo][data-v=all]'); pg.wait_for_timeout(200)
    st = pg.locator('#layer .undoC')
    check('1 settled: the strip sits under Settle up', st.count() == 1 and 'Rahul paid you ₹3,000' in st.inner_text() and pg.evaluate("document.querySelector('#layer .undoC').previousElementSibling.id") == 'settleCard')
    check('no page errors (1, 3)', not errs and not errs2, errs + errs2); c.close()

    # ---- 2: a quiet strip above the tabs ----
    c, pg, errs = phone()
    seed(pg, ents, ST(buckets=nb, seen117=True, seen118=True, trips=TR, homeTz='Asia/Kolkata'))
    pg.evaluate("document.querySelector('#app [data-act=settings]').click()"); pg.wait_for_timeout(150); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(100)
    pg.click('[data-act=addbackdefaults]') if pg.locator('[data-act=addbackdefaults]').count() else None; pg.wait_for_timeout(200)
    t = snack(pg)
    box = t.bounding_box() if pg.is_visible('#toast') else None
    check('2 a "done" message is a strip at the bottom, with a tick', box and box['y'] > 844 / 2 and '✓' in t.inner_text(), [box, t.inner_text() if box else ''])
    check('2 …nothing at the top', not at_top(pg), at_top(pg))
    pg.wait_for_timeout(2300); check('2 gone after 2 seconds', not pg.is_visible('#toast'))
    pg.click('#layer [data-act=editbucket][data-b=new]') if pg.locator('[data-act=editbucket][data-b=new]').count() else None; pg.wait_for_timeout(100)
    pg.click('[data-act=bsave]'); pg.wait_for_timeout(100)
    check('3 bucket with no name: said under the name field', 'Give the bucket a name' in pg.inner_text('#layer .errline') and 'fieldbad' in (pg.get_attribute('#b_name', 'class') or '') and not pg.is_visible('#toast'))
    pg.click('#layer [data-act=bsuggest]') if pg.locator('[data-act=bsuggest]').count() else None
    check('no page errors (2)', not errs, errs); c.close()

    # ---- 3: review screen ----
    c, pg, errs = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata'))
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(100); pg.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='toreview';document.querySelector('#layer .overlay').appendChild(b);b.click()})()"); pg.wait_for_timeout(100)
    check('3 nothing said: under the Speak box, no pop-up', 'Say or type something first' in pg.inner_text('#layer') and not at_top(pg) and not pg.is_visible('#toast'), pg.inner_text('#layer')[:200])
    pg.fill('#say', 'lunch'); pg.wait_for_timeout(800); pg.click('[data-act=quickedit]'); pg.wait_for_timeout(150)
    pg.click('[data-act=save]'); pg.wait_for_timeout(100)
    check('3 no amount: the amount turns red with "Add an amount" under it', 'Add an amount' in pg.inner_text('#layer .errline') and pg.locator('#layer .fieldbad #f_amt, #layer #f_amt.fieldbad').count() == 1 and not at_top(pg))
    pg.fill('#f_amt', '300'); pg.wait_for_timeout(50)
    check('3 typing clears it', pg.locator('#layer .errline').count() == 0)
    pg.click('[data-act=save]'); pg.wait_for_timeout(200)
    check('3 …then it saves', len(J(pg, "__ledger.entries")) == 1)
    check('no page errors (3)', not errs, errs); c.close()

    # ---- 4: working… on the button ----
    c, pg, errs = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', sheetUrl=URL))
    pg.evaluate("document.querySelector('#app [data-act=settings]').click()"); pg.wait_for_timeout(150); pg.click('[data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(150)
    pg.fill('#sheetUrl', 'not a link'); pg.click('[data-act=saveurl]'); pg.wait_for_timeout(100)
    check('3 a wrong link: said under the link field', 'doesn’t look like' in pg.inner_text('#layer .errline'))
    SHEET_DOWN[0] = True
    pg.fill('#sheetUrl', URL)
    pg.evaluate("(()=>{window.__seen=[];const b=document.querySelector('[data-act=saveurl]');new MutationObserver(()=>window.__seen.push([b.innerHTML,b.disabled,!!document.querySelector('.snack:not([style*=none])')&&0])).observe(b,{childList:true,subtree:true,characterData:true})})()")
    pg.click('[data-act=saveurl]'); pg.wait_for_timeout(30)
    seen = J(pg, "window.__seen")
    check('4 Save & test shows Testing… with a spinner on the button', any('Testing…' in h and 'spin' in h and d for h, d, _ in seen) and not at_top(pg), seen)
    pg.wait_for_timeout(2500)
    check('4 it fails: the reason stays under the button, which works again', 'Couldn’t reach the sheet' in pg.inner_text('#layer .btnerr') and not pg.is_disabled('[data-act=saveurl]') and 'Save' in pg.inner_text('[data-act=saveurl]'))
    SHEET_DOWN[0] = False
    pg.click('[data-act=saveurl]'); pg.wait_for_timeout(2500)
    check('4 it works: "Connected to your sheet" at the bottom, and the old reason is gone', 'Connected to your sheet' in pg.inner_text('#toast') and pg.locator('#layer .btnerr').count() == 0)
    check('no page errors (4)', not errs, errs); c.close()

    # ---- 5: Home cards ----
    c, pg, errs = phone()
    seed(pg, ents, ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', trip={'id': 't_s', 'name': 'Singapore · Dec 2026', 'country': 'Singapore', 'countryId': 'sg', 'currency': 'SGD', 'pack': 'sg', 'start': TODAY, 'end': None, 'who': 'friends', 'group': ['Rahul'], 'place': None}, rates={'SGD': 70}))
    pg.evaluate("(()=>{const e=JSON.parse(localStorage.xt_entries);e.push({id:'s1',date:'"+TODAY+"',type:'expense',amount:741,currency:'SGD',origAmount:10.59,rate:70,bucket:'travel',sub:'Food',title:'Hawker',trip:'t_s',createdAt:5},{id:'s2',date:'"+TODAY+"',type:'lent',amount:300,currency:'INR',bucket:'loans',person:'Rahul',title:'Split',trip:'t_s',createdAt:6});localStorage.xt_entries=JSON.stringify(e)})()"); pg.reload(); pg.wait_for_timeout(800)
    pg.click('#app [data-act=tripend]'); pg.wait_for_timeout(300)
    txt = pg.inner_text('#app')
    check('5 ending a trip: "Welcome back from Singapore" card with the total and who to settle with', 'Welcome back from Singapore' in txt and '₹741 spent' in txt and '1 person to settle up with' in txt, txt[:400])
    check('5 …no pop-up at the top (your screenshot)', not at_top(pg) and not pg.is_visible('#toast'), at_top(pg))
    pg.reload(); pg.wait_for_timeout(800); check('5 the card is still there after reopening', 'Welcome back from Singapore' in pg.inner_text('#app'))
    pg.click('#app [data-act=tripopen][data-id=t_s]'); pg.wait_for_timeout(150)
    check('5 See the trip opens it', 'Settle up' in pg.inner_text('#layer') and 'Hawker' in pg.inner_text('#layer'))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(100); pg.click('#needsYou [data-act=nyx][data-k^="welcome:"]'); pg.wait_for_timeout(500)
    check('5 ✕ dismisses it', 'Welcome back' not in pg.inner_text('#app'))
    pg.reload(); pg.wait_for_timeout(800); check('5 …even after reopening', 'Welcome back' not in pg.inner_text('#app'))
    # offline and a failed sync
    pg.evaluate("(()=>{const s=JSON.parse(localStorage.xt_settings);s.sheetUrl='"+URL+"';localStorage.xt_settings=JSON.stringify(s)})()"); pg.reload(); pg.wait_for_timeout(1200)
    c.set_offline(True)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.fill('#say', 'chai 30'); pg.wait_for_timeout(700); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300); pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#app')
    check("5 offline: a Home card says changes will sync when you're back online", 'You’re offline · ' in txt and 'will sync when you’re back online' in txt, txt[:500])
    c.set_offline(False); pg.wait_for_timeout(1800)
    check('5 back online: it syncs and the card goes away', 'You’re offline' not in pg.inner_text('#app') and J(pg, "__ledger.queue.length") == 0)
    SHEET_DOWN[0] = True
    pg.evaluate("document.querySelector('#app [data-act=settings]').click()"); pg.wait_for_timeout(150)
    pg.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='sync';document.body.appendChild(b);b.click()})()"); pg.wait_for_timeout(1500)
    check('5 a sync that fails: amber strip now', 'Sync failed' in pg.inner_text('#toast') and 'warn' in pg.get_attribute('#toast', 'class'))
    pg.click('#layer [data-act=close]') if pg.locator('#layer [data-act=close]').count() else None; pg.wait_for_timeout(200)
    txt = pg.inner_text('#app')
    check('5 …and a Home card with Try again until it works', 'Sync with your Google Sheet failed' in txt and pg.locator('#app [data-act=sync]').count() == 1, txt[:400])
    SHEET_DOWN[0] = False
    pg.click('#app [data-act=sync]'); pg.wait_for_timeout(1500)
    check('5 Try again works: the card goes away', 'failed' not in pg.inner_text('#app'))
    check('no page errors (5)', not errs, errs); c.close()

    b.close()
finally:
  srv.kill()
print('\n' + ('all passed' if not fails else f'{len(fails)} FAILED: ' + '; '.join(fails)))
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
