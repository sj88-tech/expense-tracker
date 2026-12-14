import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.17.3: buckets on Home open their expenses; full swipe deletes; quick deletes share one Undo;
# press and hold (or Select) to pick several, then Move to bucket or Delete.
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8773', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8773/'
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
      c = b.new_context(viewport={'width': w, 'height': 844}, has_touch=True, **({'timezone_id': tzid} if tzid else {})); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs
    def seed(pg, ents, st):
      pg.goto(BASE); pg.wait_for_timeout(300); pg.evaluate(SEED, [ents, st]); pg.reload(); pg.wait_for_timeout(900)
    ST = lambda **k: dict({'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in'}, **k)

    import datetime
    import datetime
    TODAY = datetime.date.today().isoformat()
    YDAY = (datetime.date.today() - datetime.timedelta(days=1)).isoformat()
    TOUCH = """([x,y,dx,hold])=>new Promise(res=>{const el=document.elementFromPoint(x,y);const T=X=>new Touch({identifier:1,target:el,clientX:X,clientY:y});
      const ev=(t,X)=>el.dispatchEvent(new TouchEvent(t,{bubbles:true,cancelable:true,touches:t==='touchend'?[]:[T(X)],changedTouches:[T(X)]}));
      ev('touchstart',x); if(hold){ setTimeout(()=>{ev('touchend',x);res(1)},hold); return; }
      let i=0; const step=()=>{ i++; ev('touchmove',x-dx*i/10); if(i<10) setTimeout(step,12); else { ev('touchend',x-dx); res(1); } }; setTimeout(step,12); })"""
    def row_xy(pg, i, root='#app'):
      r = pg.locator(f'{root} .swipe').nth(i).bounding_box(); return r['x'] + r['width'] - 30, r['y'] + r['height'] / 2, r['width']
    def swipe(pg, i, frac, root='#app'):
      x, y, w = row_xy(pg, i, root); pg.evaluate(TOUCH, [x, y, w * frac, 0]); pg.wait_for_timeout(350)
    def hold(pg, i, root='#app'):
      x, y, w = row_xy(pg, i, root); pg.evaluate(TOUCH, [x - 120, y, 0, 600]); pg.wait_for_timeout(400)
    def n(pg): return J(pg, "__ledger.entries.length")
    ents = [E('a', TODAY, 'expense', 420, 'personal', 'Food', 'Grab', createdAt=9), E('b', TODAY, 'expense', 380, 'personal', 'Food', 'Swiggy', createdAt=8),
            E('c', TODAY, 'expense', 450, 'personal', 'Shopping', 'Nykaa', createdAt=7), E('d', YDAY, 'expense', 510, 'personal', 'Food', 'Chai', createdAt=6),
            E('e', YDAY, 'expense', 2180, 'household', 'Groceries', 'DMart', createdAt=5), E('f', YDAY, 'lent', 300, 'loans', None, 'Lent', person='Rahul', createdAt=4)]
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    seed(pg, ents, ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', budgets={'personal': 5000}))

    # ---- Home rows (A): arrow by the name, row opens the expenses, chip sets a budget ----
    check('Home rows have an arrow next to the name', pg.locator('#app .brow[data-act=bopen] .bchev').count() >= 3)
    check('"+ Set budget" chips only on buckets without a budget', pg.locator('#app .brow[data-b=personal] .addlim').count() == 0 and pg.locator('#app .brow .addlim').count() >= 1)
    pg.click('#app .brow[data-b=personal]'); pg.wait_for_timeout(200)
    t = pg.inner_text('#layer')
    check('tapping Personal opens this month’s Personal expenses (not the budget)', 'Personal' in t and 'Nykaa' in t and 'DMart' not in t and pg.locator('#pickerSheet').count() == 0, t[:200])
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(150)
    other = pg.locator('#app .brow .addlim').first; ob = other.get_attribute('data-b'); other.click(); pg.wait_for_timeout(150)
    check('the chip opens that bucket’s budget', pg.locator('#pickerSheet input').count() == 1 and pg.locator('#layer .overlay').count() == 0)
    pg.fill('#pickerSheet input', '3000'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(200)
    check('…and once set, its chip goes away', pg.locator(f'#app .brow[data-b="{ob}"] .addlim').count() == 0 and J(pg, f"__ledger.settings.budgets['{ob}']") == 3000)
    pg.wait_for_timeout(3200)

    # ---- swipes in Activity ----
    pg.click('#tabs [data-act=tab][data-v=activity]'); pg.wait_for_timeout(200)
    swipe(pg, 0, 0.3)
    check('a short swipe shows Bucket and Delete', pg.locator('#app .swipe.open').count() == 1 and n(pg) == 6)
    pg.click('#app .swipe.open [data-act=swdel]'); pg.wait_for_timeout(120)
    check('a quick tap on Delete right after the swipe works', n(pg) == 5)
    swipe(pg, 0, 0.75)
    check('a full swipe deletes without tapping Delete', n(pg) == 4, n(pg))
    s = pg.locator('#app .undoC')
    check('two quick deletes share one strip: "2 deleted"', s.count() == 1 and '2 deleted' in s.inner_text(), s.inner_text() if s.count() else '')
    pg.click('#app .undoC [data-act=undo]'); pg.wait_for_timeout(200)
    check('Undo brings both back', n(pg) == 6 and J(pg, "__ledger.entries.map(e=>e.id).sort().join('')") == 'abcdef')
    swipe(pg, 1, 0.45)
    check('a swipe short of halfway doesn’t delete', n(pg) == 6 and pg.locator('#app .swipe.open').count() == 1)
    pg.wait_for_timeout(3200)

    # ---- press and hold, pick several ----
    pg.click('#app h1'); pg.wait_for_timeout(100)
    hold(pg, 0)
    check('holding a row starts picking, with it ticked', J(pg, "document.body.classList.contains('selecting')") and pg.locator('#app .swipe.picked').count() == 1 and '1 selected' in pg.inner_text('#selbar'))
    check('…the tabs make way for Move to bucket / Delete', 'Move to bucket' in pg.inner_text('#selbar') and not pg.is_visible('#tabs'))
    pg.locator('#app .swipe .item').nth(1).click(); pg.locator('#app .swipe .item').nth(3).click(); pg.wait_for_timeout(100)
    check('tapping other rows ticks them, not opens them', pg.locator('#app .swipe.picked').count() == 3 and pg.locator('#layer .overlay').count() == 0 and 'Delete 3' in pg.inner_text('#selbar'))
    pg.locator('#app .swipe .item').nth(3).click(); pg.wait_for_timeout(80)
    check('tapping again unticks', '2 selected' in pg.inner_text('#selbar'))
    picked = J(pg, "[...document.querySelectorAll('#app .swipe.picked')].map(w=>w.dataset.sw)")
    pg.click('[data-act=selmove]'); pg.wait_for_timeout(120); pg.click('#pickerSheet [data-act=selmoveto][data-b=household]'); pg.wait_for_timeout(250)
    check('Move to bucket moves both, with one Undo strip', all(J(pg, f"__ledger.entries.find(e=>e.id==='{i}').bucket") == 'household' for i in picked) and '2 moved to Household' in pg.inner_text('#app .undoC') and not J(pg, "document.body.classList.contains('selecting')"))
    check('…the Food sub-bucket is dropped where Household has none', all(J(pg, f"__ledger.entries.find(e=>e.id==='{i}').sub") in (None, 'Food') for i in picked))
    pg.click('#app .undoC [data-act=undo]'); pg.wait_for_timeout(200)
    check('Undo puts them back in Personal', all(J(pg, f"__ledger.entries.find(e=>e.id==='{i}').bucket") == 'personal' for i in picked))
    pg.wait_for_timeout(3200)
    pg.click('[data-act=selon]'); pg.wait_for_timeout(100)
    check('Select starts picking with nothing ticked', '0 selected' in pg.inner_text('#selbar') and pg.is_disabled('[data-act=seldel]'))
    pg.click('[data-act=selall]'); pg.wait_for_timeout(100)
    check('All ticks every entry on screen', '6 selected' in pg.inner_text('#selbar'))
    pg.click('[data-act=seldel]'); pg.wait_for_timeout(250)
    check('Delete removes them all, with one Undo (above the tabs, since the list is now empty)', n(pg) == 0 and '6 entries deleted' in pg.inner_text('#toast') and pg.is_visible('#toast [data-act=undo]'))
    pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(200)
    check('…and Undo brings all six back', n(pg) == 6)
    pg.click('[data-act=selon]'); pg.locator('#app .swipe .item').nth(0).click(); pg.click('[data-act=selx]'); pg.wait_for_timeout(100)
    check('Cancel stops picking and the tabs come back', not J(pg, "document.body.classList.contains('selecting')") and pg.is_visible('#tabs') and pg.locator('#selbar').count() == 0 and pg.locator('.selck').count() == 0)
    pg.locator('#app .swipe .item').nth(0).click(); pg.wait_for_timeout(200)
    check('after that, tapping a row opens it again', pg.locator('#layer .overlay').count() == 1)
    pg.click('#layer [data-act=close]') if pg.locator('#layer [data-act=close]').count() else None; pg.wait_for_timeout(150)

    # ---- inside a bucket screen ----
    pg.click('#tabs [data-act=tab][data-v=home]'); pg.wait_for_timeout(150); pg.click('#app .brow[data-b=personal]'); pg.wait_for_timeout(200)
    swipe(pg, 0, 0.75, '#layer')
    check('full swipe works inside the bucket screen too', n(pg) == 5 and pg.locator('#layer .undoC').count() == 1)
    pg.wait_for_timeout(3200)
    hold(pg, 0, '#layer'); pg.click('#layer [data-act=close]') if False else None
    check('holding works in the bucket screen', '1 selected' in pg.inner_text('#selbar'))
    pg.click('[data-act=selx]'); pg.wait_for_timeout(100)
    check('no page errors', not errs, errs)
    c.close()
    b.close()
finally:
  srv.kill()
print('\n' + ('all passed' if not fails else f'{len(fails)} FAILED: ' + '; '.join(fails)))
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
