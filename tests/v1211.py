import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.21.1: the four bugs she found on her iPhone: the Saved strip on Speak lingered and its Undo stopped working, buttons gave
# no sign they were tapped (Sync now, Send everything again), long-press blacked out a button, and a second amount was lost.
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8798', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8798/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
T = datetime.date.today(); M = T.strftime('%Y-%m'); DAY = T.day
D = lambda d: f'{M}-{d:02d}'
NEXT_M = (T.replace(day=1) + datetime.timedelta(days=32)).strftime('%Y-%m')

def ent(i, d, amt, b, title, typ='expense', **k):
  x = {'id': 'e%d' % i, 'date': D(d), 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x
def bill(i, name, amt, b, day, **k):
  x = {'id': i, 'name': name, 'amount': amt, 'type': 'expense', 'bucket': b, 'day': day, 'every': 1, 'start': M, 'auto': False, 'about': False, 'at': 1}; x.update(k); return x

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(extra=None, ents=None, pull=None, sheet=True):
      S = {'posts': [], 'pull': pull}
      def router(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'):
          if r.request.method == 'GET':
            if 'pull=1' in u:
              body = {'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}
              if S['pull']: body.update(S['pull'])
              return r.fulfill(status=200, headers=H, body=json.dumps(body))
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
          S['posts'].append(json.loads(r.request.post_data or '{}'))
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': 1, 'ctxSaved': True}))
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', accept_downloads=True, has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW)}
      if sheet: ST['sheetUrl'] = SHEET
      ST.update(extra or {})
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ents or []])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg, S
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries)')
    def closeL(pg):
      if pg.locator('#layer [data-act=close]').count(): pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    tab = lambda pg, v: (pg.click(f'nav.tabs [data-v={v}]'), pg.wait_for_timeout(250))

    BILLS = [bill('brent', 'Rent', 18000, 'household', 1), bill('bnet', 'Netflix', 649, 'personal', DAY), bill('bins', 'Car insurance', 14000, 'personal', 3, every=12, start=NEXT_M)]
    ENTS = [ent(1, 1, 18000, 'household', 'Rent', billId='brent'), ent(2, 1, 850, 'personal', 'Swiggy'), ent(3, 1, 2400, 'household', 'Groceries')]

    # R1, as changed in 1.22 (the owner's call): saving from Speak shows "✓ Saved" on the button for a moment, then Speak clears.
    # No Saved strip and no Undo: she's just checked the card.
    c, pg, S = phone(ents=[])
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    pg.fill('#say', 'Netflix 649 every month'); pg.wait_for_timeout(1300)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150)
    btxt = pg.inner_text('#layer [data-act=quicksave]') if pg.locator('#layer [data-act=quicksave]').count() else ''
    check('R1 the Save button says ✓ Saved, with the amount and the new bill', '✓ Saved' in btxt and '649' in btxt and 'bill added' in btxt, btxt)
    check('R1 the entry and its bill are saved at once', len(entv(pg)) == 1 and len(setv(pg).get('bills') or []) == 1, (entv(pg), setv(pg).get('bills')))
    check('R1 no Saved strip and no Undo', pg.locator('#savedCard').count() == 0 and pg.locator('#layer [data-act=undo]').count() == 0)
    pg.wait_for_timeout(1100)
    check('R1 …then Speak is empty and ready for the next one', pg.input_value('#say') == '' and pg.inner_text('#capState').strip().lower() == 'log something' and pg.locator('#layer [data-act=undo]').count() == 0, pg.inner_text('#capState'))
    pg.fill('#say', 'coffee 120'); pg.wait_for_timeout(1300); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(1100)
    check('R1 the next one saves the same way', len(entv(pg)) == 2 and pg.input_value('#say') == '' and pg.locator('#savedCard').count() == 0, len(entv(pg)))
    pg.fill('#say', 'juice 90'); pg.wait_for_timeout(1300); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(100)
    pg.fill('#say', 'bread 45'); pg.wait_for_timeout(1200)
    check('R1 starting the next note during the ✓ Saved moment doesn\'t wipe it', pg.input_value('#say') == 'bread 45' and len(entv(pg)) == 3, (pg.input_value('#say'), len(entv(pg))))
    pg.fill('#say', ''); pg.wait_for_timeout(300)
    pg.fill('#say', 'tea 30'); pg.wait_for_timeout(1300); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(100)
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(1000)
    check('R1 closing Speak straight after saving keeps the entry and doesn\'t reopen Speak', len(entv(pg)) == 4 and pg.locator('#layer .overlay').count() == 0)
    c.close()

    # R2: tapping Sync now / Send everything again says it's working at once, and a tap during a sync isn't lost
    c, pg, S = phone(ents=ENTS)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(250)
    if pg.locator('[data-act=sheetopen], [data-act=setsec][data-s=sheet]').count(): pg.click('[data-act=sheetopen], [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(250)
    has = pg.locator('#layer [data-act=sync]').count() > 0
    check('R2 Settings shows Sync now', has)
    if has:
      pg.evaluate("""() => { const f = window.fetch; window.__slow = true; window.fetch = (...a) => new Promise(r => setTimeout(() => r(f(...a)), 800)); }""")
      pg.click('#layer [data-act=sync]'); pg.wait_for_timeout(120)
      lbl = pg.evaluate("[...document.querySelectorAll('#layer [data-act=sync]')].map(b=>b.innerText+'|'+b.disabled).join(',')")
      check('R2 Sync now changes to "Syncing…" straight away', 'Syncing' in lbl and 'true' in lbl, lbl)
      wait_for(pg, "!!document.querySelector('#toast') && document.querySelector('#toast').style.display !== 'none' && /Synced/.test(document.querySelector('#toast').innerText)", 6000)
      check('R2 …then says it synced', 'Synced' in (pg.inner_text('#toast') if pg.locator('#toast').count() else ''))
      wait_for(pg, "!!document.querySelector('#layer [data-act=resync]')", 3000)
      pg.click('#layer [data-act=resync]'); pg.wait_for_timeout(120)
      lbl = pg.evaluate("[...document.querySelectorAll('#layer [data-act=resync]')].map(b=>b.innerText).join(',')")
      check('R2 Send everything again says "Sending…" straight away', 'Sending' in lbl, lbl)
      pg.wait_for_timeout(2500)
      # a tap while an automatic sync is running still syncs and answers
      pg.evaluate("() => { window.__syncCalls = 0 }")
      n0 = len(S['posts'])
      pg.evaluate("() => { document.dispatchEvent(new Event('visibilitychange')); }")
      pg.wait_for_timeout(50)
      if pg.locator('#layer [data-act=sync]').count(): pg.click('#layer [data-act=sync]')
      ok = wait_for(pg, "!!document.querySelector('#toast') && document.querySelector('#toast').style.display !== 'none' && /Synced/.test(document.querySelector('#toast').innerText)", 7000)
      check('R2 a tap during a running sync still answers "Synced"', ok)
    c.close()

    # R2/R3: every button shows it was touched; long-press can't select or black out buttons and button-links
    c, pg, S = phone(ents=ENTS)
    rules = pg.evaluate("""() => { const out = []; for (const sh of document.styleSheets) { let rs; try { rs = sh.cssRules } catch (_) { continue } for (const r of rs) if (r.selectorText) out.push(r.selectorText + '{' + r.style.cssText + '}'); } return out.join(' ~ '); }""")
    check('R2 a pressed look for buttons (the grey iPhone flash is off app-wide)', 'button:not(:disabled):active' in rules and 'opacity: 0.6' in rules)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(250)
    if pg.locator('[data-act=setsec][data-s=gemini], [data-act=gemopen]').count(): pg.click('[data-act=setsec][data-s=gemini], [data-act=gemopen]'); pg.wait_for_timeout(250)
    link = pg.locator('#layer a.btn').first
    if link.count():
      cs = link.evaluate("a => { const s = getComputedStyle(a); return [s.webkitTouchCallout || s.getPropertyValue('-webkit-touch-callout'), s.userSelect || s.webkitUserSelect] }")
      check('R3 a button that is a link (Open Google AI Studio) can\'t be long-pressed into a blackout', cs[1] == 'none' and (cs[0] in ('none', '', None)), cs)
    else: check('R3 found the Open Google AI Studio button', False)
    cs = pg.evaluate("() => { const b = document.querySelector('#layer button'); const s = getComputedStyle(b); return s.userSelect || s.webkitUserSelect }")
    check('R3 buttons can\'t be text-selected by a long press', cs == 'none', cs)
    c.close()

    # R4: a second amount is never dropped
    c, pg, S = phone(ents=[], extra={'incomeSources': ['Northwind', 'Salary']})
    rd = lambda t: pg.evaluate("t => XT.parseMany(t, Object.assign({}, window.__ledger ? {} : {}, {today: new Date(), people: ['Rahul'], incomeSources: ['Northwind', 'Salary'], learn: {}})).filter(d => !(d.part && d.part.skip)).map(d => d.type + ' ' + d.amount)", t)
    for t, want in [('Northwind paid $200 aid $1200', ['income 200', 'income 1200']), ('Northwind paid $200 and $1200', ['income 200', 'income 1200']),
                    ('coffee 200 aid cab 300', ['expense 200', 'expense 300']), ('lunch 200 add dinner 300', ['expense 200', 'expense 300']),
                    ('lent Rahul 500 and 300', ['lent 500', 'lent 300']), ('first aid kit 300', ['expense 300']), ('band aid 50 and lunch 200', ['expense 50', 'expense 200']), ('Swiggy 450 add 50 tip', ['expense 500'])]:
      got = rd(t); check(f'R4 "{t}" -> {", ".join(want)}', got == want, got)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    pg.fill('#say', 'Northwind paid $200 aid $1200'); pg.wait_for_timeout(1500)
    q = pg.inner_text('#quickPreview')
    check('R4 on Speak the card shows both amounts', '200' in q and '1,200' in q, q[:400])
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
