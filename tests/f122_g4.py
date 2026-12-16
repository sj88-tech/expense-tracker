import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 fixes, group 4: bills, Budgets' pace, and dates and months (bill state, "Log it for me", logging, skipping,
# Home's bills, the month changing while Sterling is open). Each check names the bug it covers (B0xx in the sweep).
# The clock is fixed per phone (Asia/Kolkata), so the month-end cases run on any day.
# Run: python -X utf8 tests/f122_g4.py   (or through runport.py / on_webkit.py). ONLY=B001,B002 runs just those.
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)
ONLY = [x for x in os.environ.get('ONLY', '').split(',') if x]
def want(k): return not ONLY or k in ONLY

PORT = 10390
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = f'http://localhost:{PORT}/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
def ist(y, m, d, hh=10, mm=0): return datetime.datetime(y, m, d, hh, mm, tzinfo=IST)
def ms(dt): return int(dt.timestamp() * 1000)

def ent(i, date, amt, b, title, typ='expense', **k):
  x = {'id': 'e%s' % i, 'date': date, 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x
def bill(i, name, amt, b, day, start, **k):
  x = {'id': i, 'name': name, 'amount': amt, 'type': 'expense', 'bucket': b, 'day': day, 'every': 1, 'start': start, 'auto': False, 'about': False, 'at': 1}; x.update(k); return x

def wait_for(pg, js, ms_=6000):
  t = time.time()
  while time.time() - t < ms_ / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

errs = []
class Phone:
  def __init__(self, browser, when, extra=None, ents=None, pull=None, sheet=True, siri=None, home=None):
    self.S = {'posts': [], 'pull': pull, 'siri': list(siri or [])}
    S = self.S
    def router(r):
      u = r.request.url
      if u.startswith('https://script.google.com/'):
        if r.request.method == 'GET':
          if 'pull=1' in u:
            body = {'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': S['siri']}
            if S['pull']: body.update(S['pull'])
            return r.fulfill(status=200, headers=H, body=json.dumps(body))
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
        p = json.loads(r.request.post_data or '{}'); S['posts'].append(p)
        if 'waitDone' in p: S['siri'] = [w for w in S['siri'] if w['id'] not in p['waitDone']]
        return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': 1, 'ctxSaved': True}))
      if u.startswith('http://localhost'): return r.continue_()
      return r.abort()
    self.c = browser.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', accept_downloads=True, has_touch=True)
    self.c.route('**/*', router)
    self.c.add_init_script('delete window.webkitSpeechRecognition')
    self.c.add_init_script("""(()=>{let v='visible';Object.defineProperty(document,'visibilityState',{get:()=>v,configurable:true});Object.defineProperty(document,'hidden',{get:()=>v!=='visible',configurable:true});window.__vis=x=>{v=x;document.dispatchEvent(new Event('visibilitychange'))};})()""")
    self.c.clock.set_fixed_time(when)
    pg = self.pg = self.c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(300)
    nb = pg.evaluate('XT.STARTER_BUCKETS([])')
    now = ms(when)
    ST = {'setupDone': True, 'setupChecked': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
          'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': now, 'lastSync': now, 'lastBackup': now, 'tzAsked': 'Asia/Kolkata'}
    if sheet: ST['sheetUrl'] = SHEET
    ST.update(extra or {})
    pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ents or []])
    pg.reload(); pg.wait_for_timeout(1300)
  def setv(self): return self.pg.evaluate('JSON.parse(localStorage.xt_settings)')
  def entv(self): return self.pg.evaluate('JSON.parse(localStorage.xt_entries)')
  def tab(self, v): self.pg.click(f'nav.tabs [data-v={v}]'); self.pg.wait_for_timeout(300)
  def stats(self, t):
    self.tab('stats'); self.pg.click(f'[data-act=statstab][data-t={t}]'); self.pg.wait_for_timeout(300)
  def away_and_back(self, when):
    self.pg.evaluate("__vis('hidden')"); self.pg.clock.set_fixed_time(when); self.pg.wait_for_timeout(200)
    self.pg.evaluate("__vis('visible')"); self.pg.wait_for_timeout(1300)
  def text(self, sel='#app'): return self.pg.inner_text(sel) if self.pg.locator(sel).count() else ''
  def closeL(self):
    if self.pg.locator('#layer [data-act=close]').count(): self.pg.click('#layer [data-act=close]'); self.pg.wait_for_timeout(200)
  def close(self): self.c.close()
def tap(ph, sel, wait=400):
  if ph.pg.locator(sel).count(): ph.pg.locator(sel).first.click(); ph.pg.wait_for_timeout(wait); return True
  print('     (nothing to tap: %s)' % sel); return False
def say(ph, text):
  pg = ph.pg
  if not pg.locator('#say').count(): pg.locator('#app [data-act=capture][data-m=speak]').first.click(); pg.wait_for_timeout(300)
  prev = ph.text('#quickPreview')
  pg.fill('#say', text); pg.dispatch_event('#say', 'input')
  wait_for(pg, "(t => t && t !== %s)((document.querySelector('#quickPreview') || {}).innerText || '')" % json.dumps(prev), 5000); pg.wait_for_timeout(300)
  return ph.text('#quickPreview')
def of(ph, bid): return sorted([(e['id'], e['date'], e['amount']) for e in ph.entv() if e.get('billId') == bid], key=lambda x: x[1])

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch()

    # B001: last month's bills don't vanish on the 1st
    if want('B001'):
      bills = [bill('brent', 'Rent', 18000, 'household', 28, '2026-10'),
               bill('bnet', 'Broadband', 999, 'household', 31, '2026-10', auto=True),
               bill('bsip', 'SIP', 5000, 'investments', 30, '2026-10', auto=True, type='investment')]
      ents = [ent('r10', '2026-10-28', 18000, 'household', 'Rent', billId='brent'),
              ent('n10', '2026-10-31', 999, 'household', 'Broadband', billId='bnet'),
              ent('s10', '2026-10-30', 5000, 'investments', 'SIP', typ='investment', billId='bsip')]
      ph = Phone(b, ist(2026, 11, 27, 21, 0), extra={'bills': bills}, ents=ents)
      check('B001 27 Nov: nothing due yet', ph.pg.locator('#billsDue .item').count() == 0)
      ph.away_and_back(ist(2026, 12, 1, 9, 0))
      nov = sorted((e['title'], e['date']) for e in ph.entv() if e['date'].startswith('2026-11'))
      check('B001 1 Dec: November\'s "Log it for me" bills are logged, dated their due days', nov == [('Broadband', '2026-11-30'), ('SIP', '2026-11-30')], nov)
      ids = sorted(e['id'] for e in ph.entv() if e['date'].startswith('2026-11'))
      check('B001 …with November\'s ids', ids == ['bill_bnet_2026-11', 'bill_bsip_2026-11'], ids)
      home = ph.pg.locator('#billsDue').inner_text() if ph.pg.locator('#billsDue').count() else ''
      check('B001 Home still shows November\'s rent as late', 'Rent' in home and 'Was due Sat, 28 Nov' in home, home)
      # 1.22 (the owner's call): Home's bill card has no skip; it's on the bill's own screen, where it still names November
      ph.stats('bills')
      tap(ph, '#app [data-act=billopen][data-id=brent]')
      sk = ph.text('#pickerSheet') if ph.pg.locator('#pickerSheet').count() else ''
      check('B001 …the bill\'s screen has a skip button that names November', 'Skip November' in sk, sk[:400])
      ph.pg.keyboard.press('Escape'); ph.pg.evaluate("document.querySelector('#pickerSheet') && document.querySelector('#pickerSheet').remove()"); ph.pg.wait_for_timeout(200)
      t = ph.text()
      check('B001 Stats → Bills lists November\'s rent as late', 'Was due Sat, 28 Nov' in t, t[:600])
      ph.tab('home')
      tap(ph, '#billsDue [data-act=billlog][data-id=brent]', 500)
      check('B001 Log it makes November\'s rent, dated 28 Nov', of(ph, 'brent')[-1] == ('bill_brent_2026-11', '2026-11-28', 18000), of(ph, 'brent'))
      check('B001 …and it leaves Home', ph.pg.locator('#billsDue [data-id=brent]').count() == 0)
      ph.close()
      # fresh launch on 1 Dec; then skip November's rent
      ph = Phone(b, ist(2026, 12, 1, 9, 0), extra={'bills': bills}, ents=ents)
      nov = sorted(e['title'] for e in ph.entv() if e['date'].startswith('2026-11'))
      check('B001 fresh launch on 1 Dec logs November\'s auto bills too', nov == ['Broadband', 'SIP'], nov)
      ph.stats('bills'); tap(ph, '#app [data-act=billopen][data-id=brent]'); tap(ph, '#pickerSheet [data-act=billskip][data-id=brent]')
      check('B001 Skip November skips November, not December', ph.setv().get('billSkips', {}).get('brent') == ['2026-11'], ph.setv().get('billSkips'))
      check('B001 …the toast says November', 'Skipped Rent for November' in ph.text('#toast'), ph.text('#toast'))
      ph.close()
      # a bill added after last month's due day is not chased back; nor one that started this month
      late = [bill('bgym', 'Gym', 2500, 'personal', 5, '2026-11', auto=True, at=ms(ist(2026, 11, 20))), bill('bnew', 'Maid', 4000, 'household', 3, '2026-12')]
      ph = Phone(b, ist(2026, 12, 1, 9, 0), extra={'bills': late}, ents=[])
      check('B001 a bill added after November\'s due day isn\'t logged for November', of(ph, 'bgym') == [], of(ph, 'bgym'))
      check('B001 …and nothing is late on Home', ph.pg.locator('#billsDue .item').count() == 0)
      ph.close()

    # B002: a logged bill entry moved into last month is never overwritten or moved back
    if want('B002'):
      def redate(ph, eid, ymd):
        pg = ph.pg; ph.tab('activity')
        pg.locator(f'#app [data-act=edit][data-id="{eid}"]').first.dispatch_event('click'); pg.wait_for_timeout(300)
        pg.fill('#f_date', ymd); pg.dispatch_event('#f_date', 'change'); pg.wait_for_timeout(100)
        pg.click('[data-act=save]'); pg.wait_for_timeout(600); ph.closeL()
      # December's "Log it now" was moved to 28 Nov (it was November's rent); on 28 Dec she logs December's
      bills = [bill('brent', 'Rent', 18000, 'household', 28, '2026-10')]
      ents = [ent('r10', '2026-10-28', 18000, 'household', 'Rent', billId='brent'), ent('x', '2026-11-28', 18000, 'household', 'Rent', billId='brent', id='bill_brent_2026-12')]
      ents[1]['id'] = 'bill_brent_2026-12'
      ph = Phone(b, ist(2026, 12, 28, 10, 0), extra={'bills': bills}, ents=ents)
      home = ph.text('#billsDue')
      check('B002 28 Dec: December\'s rent is due (the moved entry counts for November)', 'Rent' in home and 'Due today' in home, home)
      tap(ph, '#billsDue [data-act=billlog][data-id=brent]', 500)
      r = of(ph, 'brent')
      check('B002 Log it keeps November\'s rent and adds December\'s as a second entry', [x[1] for x in r] == ['2026-10-28', '2026-11-28', '2026-12-28'] and len(set(x[0] for x in r)) == 3, r)
      check('B002 …November still has its ₹18,000', any(x[1] == '2026-11-28' and x[2] == 18000 for x in r), r)
      tap(ph, '#billsDue [data-act=billlog][data-id=brent]', 300)
      check('B002 logging again makes nothing more', len(of(ph, 'brent')) == 3, of(ph, 'brent'))
      ph.close()
      # rent due on the 1st, logged for her on 1 Dec; she paid it early, on 29 Nov, and moves the date
      for auto in (True, False):
        bills = [bill('brent', 'Rent', 18000, 'household', 1, '2026-10', auto=auto)]
        ents = [ent('r11', '2026-11-01', 18000, 'household', 'Rent', billId='brent')]
        ph = Phone(b, ist(2026, 12, 1, 9, 0), extra={'bills': bills}, ents=ents)
        if not auto: tap(ph, '#billsDue [data-act=billlog][data-id=brent]', 500)
        redate(ph, 'bill_brent_2026-12', '2026-11-29')
        ph.tab('home')
        k = 'auto' if auto else 'ask me'
        check(f'B002 ({k}) after moving December\'s rent to 29 Nov, Home doesn\'t ask for Rent again', ph.pg.locator('#billsDue [data-id=brent]').count() == 0, ph.text('#billsDue'))
        ph.away_and_back(ist(2026, 12, 1, 19, 0))
        check(f'B002 ({k}) back at 19:00 the date she set stays', of(ph, 'brent') == [('er11', '2026-11-01', 18000), ('bill_brent_2026-12', '2026-11-29', 18000)], of(ph, 'brent'))
        check(f'B002 ({k}) …and Rent isn\'t due', ph.pg.locator('#billsDue [data-id=brent]').count() == 0)
        ph.close()

    # B068: deleting what "Log it for me" logged keeps it deleted (the month counts as skipped, and that syncs)
    if want('B068'):
      def delete(ph, eid):
        pg = ph.pg; ph.tab('activity')
        pg.locator(f'#app [data-act=edit][data-id="{eid}"]').first.dispatch_event('click'); pg.wait_for_timeout(300)
        pg.click('[data-act=delete]'); pg.wait_for_timeout(500)
      bills = [bill('bnet', 'Netflix', 649, 'personal', 1, '2026-10', auto=True)]
      ents = [ent('n11', '2026-11-01', 649, 'personal', 'Netflix', billId='bnet')]
      ph = Phone(b, ist(2026, 12, 5, 9, 0), extra={'bills': bills}, ents=ents)
      check('B068 5 Dec: December\'s Netflix is logged for her', [x[0] for x in of(ph, 'bnet')] == ['en11', 'bill_bnet_2026-12'], of(ph, 'bnet'))
      delete(ph, 'bill_bnet_2026-12')
      check('B068 deleting it marks December as skipped', ph.setv().get('billSkips', {}).get('bnet') == ['2026-12'], ph.setv().get('billSkips'))
      tap(ph, '#toast [data-act=undo]', 400)
      check('B068 Undo brings it back and clears the skip', [x[0] for x in of(ph, 'bnet')] == ['en11', 'bill_bnet_2026-12'] and not ph.setv().get('billSkips', {}).get('bnet'), (of(ph, 'bnet'), ph.setv().get('billSkips')))
      delete(ph, 'bill_bnet_2026-12'); ph.pg.wait_for_timeout(3200)
      ph.S['posts'].clear()
      ph.away_and_back(ist(2026, 12, 5, 19, 0))
      check('B068 back at 19:00 it isn\'t logged again', [x[0] for x in of(ph, 'bnet')] == ['en11'], of(ph, 'bnet'))
      ph.pg.reload(); ph.pg.wait_for_timeout(1500)
      check('B068 …nor after a fresh launch', [x[0] for x in of(ph, 'bnet')] == ['en11'], of(ph, 'bnet'))
      ctx = [p_.get('ctx') for p_ in ph.S['posts'] if p_.get('ctx')]
      check('B068 the skip goes to the sheet, so the other phone doesn\'t log it either', any((c.get('billSkips') or {}).get('bnet') == ['2026-12'] for c in ctx), ctx[-1:] and ctx[-1].get('billSkips'))
      ph.close()
      # the other phone takes the delete and the skip together, and logs nothing
      pull = {'entries': [], 'ctx': {'setupAt': ms(ist(2026, 12, 5, 19, 0)), 'bills': bills, 'billSkips': {'bnet': ['2026-12']}}}
      ph = Phone(b, ist(2026, 12, 5, 20, 0), extra={'bills': bills, 'setupAt': 1}, ents=ents, pull=pull)
      check('B068 the other phone doesn\'t log December\'s Netflix', [x[0] for x in of(ph, 'bnet')] == ['en11'], of(ph, 'bnet'))
      ph.close()
      # an "Ask me" bill: deleting what she logged makes it due again, as before
      bills = [bill('brent', 'Rent', 18000, 'household', 1, '2026-12')]
      ph = Phone(b, ist(2026, 12, 5, 9, 0), extra={'bills': bills}, ents=[])
      tap(ph, '#billsDue [data-act=billlog][data-id=brent]', 500)
      delete(ph, 'bill_brent_2026-12'); ph.tab('home')
      check('B068 (ask me) deleting it makes Rent due again, no skip', ph.pg.locator('#billsDue [data-act=billlog][data-id=brent]').count() == 1 and not ph.setv().get('billSkips'), (of(ph, 'brent'), ph.text('#needsYou'), ph.setv().get('billSkips')))
      ph.close()

    # B076: Indonesian and Vietnamese homes ("150.000" is Rp150,000): the bill and budget sheets read back their own amounts
    if want('B076'):
      for cur, cc, amt in [('IDR', 'id', 150000), ('VND', 'vn', 250000), ('INR', 'in', 1499), ('CHF', 'ch', 1499)]:
        ents = [ent('h11', '2026-11-05', amt * 16, 'household', 'Listrik', currency=cur), ent('h12', '2026-12-05', amt * 12, 'household', 'Listrik', currency=cur)]
        ph = Phone(b, ist(2026, 12, 14, 10, 0), ents=ents, extra={'home': cur, 'homeCountry': cc, 'homePack': cc, 'bills': [bill('bx', 'Internet', amt, 'household', 20, '2026-12')], 'monthBudget': {'amount': amt * 20, 'family': False, 'invest': False}})
        pg = ph.pg; ph.stats('bills')
        pg.click('[data-act=billopen][data-id=bx]'); pg.wait_for_timeout(250)
        shown = pg.input_value('#bl_amt'); pg.click('[data-act=billsave]'); pg.wait_for_timeout(300)
        check(f'B076 {cur}: the bill sheet ("{shown}") saves {amt} unchanged', [x['amount'] for x in ph.setv()['bills']] == [amt], ph.setv()['bills'])
        pg.click('[data-act=statstab][data-t=budget]'); pg.wait_for_timeout(200)
        pg.click('#budMonth [data-act=monthbud]'); pg.wait_for_timeout(250)
        shown = pg.input_value('#mb_amt'); pg.click('[data-act=mbsave]'); pg.wait_for_timeout(300)
        check(f'B076 {cur}: the monthly budget ("{shown}") stays {amt * 20}', (ph.setv().get('monthBudget') or {}).get('amount') == amt * 20, ph.setv().get('monthBudget'))
        pg.click('#app [data-act=limit][data-b=household]'); pg.wait_for_timeout(250)
        chip = pg.locator('[data-act=limfill]').first; ct = chip.inner_text(); chip.click(); pg.wait_for_timeout(100)
        v = pg.input_value('#lim_amt'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(300)
        check(f'B076 {cur}: the "{ct}" chip ("{v}") sets Household to {amt * 16}', (ph.setv().get('budgets') or {}).get('household') == amt * 16, ph.setv().get('budgets'))
        ph.tab('home'); pg.locator('[data-act=limits]').first.click(); pg.wait_for_timeout(250)
        pg.click('#pickerSheet [data-act=limit][data-b=household]'); pg.wait_for_timeout(250)
        v = pg.input_value('#lim_amt'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(300)
        check(f'B076 {cur}: reopening it ("{v}") and Update keeps {amt * 16}', (ph.setv().get('budgets') or {}).get('household') == amt * 16, ph.setv().get('budgets'))
        ph.close()

    # B077: an "amount changes" bill: the amount typed in its sheet is what "Log it now" logs
    if want('B077'):
      bills = [bill('bele', 'Electricity', 1800, 'household', 10, '2026-12', about=True), bill('bgas', 'Gas', 649.5, 'household', 12, '2026-12', about=True)]
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': bills})
      pg = ph.pg
      tap(ph, '#billsDue [data-act=billopen][data-id=bele]', 300)
      pg.fill('#bl_amt', '2,345'); pg.click('#pickerSheet [data-act=billlog]'); pg.wait_for_timeout(400)
      check('B077 typing ₹2,345 and Log it now logs ₹2,345', [x[2] for x in of(ph, 'bele')] == [2345], of(ph, 'bele'))
      check('B077 …the toast says ₹2,345', 'Logged Electricity, ₹2,345' in ph.text('#toast'), ph.text('#toast'))
      check('B077 …and the bill keeps ₹1,800', [x['amount'] for x in ph.setv()['bills'] if x['id'] == 'bele'] == [1800], ph.setv()['bills'])
      tap(ph, '#billsDue [data-act=billopen][data-id=bgas]', 300)
      pg.click('#pickerSheet [data-act=billlog]'); pg.wait_for_timeout(400)
      check('B077 not touching the amount logs the bill\'s own ₹649.50', [x[2] for x in of(ph, 'bgas')] == [649.5], of(ph, 'bgas'))
      ph.close()

    # B060 / B078: a double or triple tap on Log it / Not this month / ✕ acts on one bill only
    if want('B060'):
      def multi(ph, sel, n, gap):
        box = ph.pg.locator(sel).first.bounding_box(); x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        for i in range(n):
          ph.pg.mouse.click(x, y)
          if i < n - 1: ph.pg.wait_for_timeout(gap)
        ph.pg.wait_for_timeout(500)
      bills = [bill('brent', 'Rent', 18000, 'household', 1, '2026-12'), bill('bnet', 'Netflix', 649, 'personal', 14, '2026-12'),
               bill('bgym', 'Gym', 2500, 'personal', 10, '2026-12'), bill('bwifi', 'Wifi', 999, 'household', 12, '2026-12')]
      logged = lambda ph: sorted(e['billId'] for e in ph.entv() if e.get('billId'))
      for n, gap in [(2, 120), (2, 300), (3, 80)]:
        ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': bills})
        multi(ph, '#billsDue [data-act=billlog]', n, gap)
        check(f'B060 Home: {n} taps {gap} ms apart on Log it log one bill', len(logged(ph)) == 1, logged(ph))
        ph.pg.wait_for_timeout(300)
        # 1.22: Home's bill cards have ✕ (no "Not this month"); a quick second tap doesn't remove the card that moved up
        multi(ph, '#billsDue [data-act=nyx]', n, gap)
        hid = [k for k in (ph.setv().get('nyHide') or {}) if k.startswith('bill:')]
        check(f'B060 Home: {n} taps {gap} ms apart on ✕ remove one bill card', len(hid) == 1 and not ph.setv().get('billSkips'), hid)
        ph.close()
      # 1.23.2: on a slow phone the 0.4 s hold counts from when the first tap's work is done, so a 0.3 s second tap is still ignored
      SLOW = "()=>{const f=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){const t=performance.now();while(performance.now()-t<250);return f.call(this,k,v)}}"
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': bills}); ph.pg.evaluate(SLOW)
      multi(ph, '#billsDue [data-act=billlog]', 2, 300)
      check('B060 a slow phone (each save takes 0.25 s): 2 taps 300 ms apart on Log it log one bill', len(logged(ph)) == 1, logged(ph))
      ph.pg.wait_for_timeout(300)
      multi(ph, '#billsDue [data-act=nyx]', 2, 300)
      hid = [k for k in (ph.setv().get('nyHide') or {}) if k.startswith('bill:')]
      check('B060 a slow phone: 2 taps 300 ms apart on ✕ remove one bill card', len(hid) == 1, hid)
      ph.close()
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': bills})
      ph.stats('bills')
      multi(ph, '#billList [data-act=billlog]', 2, 150)
      check('B060 Stats → Bills: a double tap on Log it logs one bill, and no sheet opens', len(logged(ph)) == 1 and ph.pg.locator('#pickerSheet').count() == 0, logged(ph))
      ph.pg.wait_for_timeout(300)
      tap(ph, '#billList [data-act=billlog]', 500)
      check('B078 a single tap later still logs the next one', len(logged(ph)) == 2, logged(ph))
      ph.close()
      ents = [ent(f'{k}{mo}', f'2026-{mo:02d}-0{d}', amt, 'household', t) for mo in (9, 10, 11) for k, t, amt, d in (('m', 'Maid', 4000, 3), ('h', 'Hotstar', 299, 6))]
      ph = Phone(b, ist(2026, 12, 14, 10, 0), ents=ents)
      ph.stats('bills')
      multi(ph, '#billSpots [data-act=billnospot]', 2, 120)
      check('B078 a double tap on a spotted bill\'s ✕ dismisses only that one', len(ph.setv().get('billNo') or []) == 1 and ph.pg.locator('#billSpots [data-act=billnospot]').count() == 1, ph.setv().get('billNo'))
      ph.close()

    # B082: deleting a bucket moves its bills with its entries
    if want('B082'):
      bills = [bill('bkid', 'School fees', 8000, 'business', 20, '2026-12', sub='Fees'), bill('bnet', 'Netflix', 649, 'personal', 20, '2026-12')]
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': bills}, sheet=False)  # (with a sheet, the end of the sync redraws Settings and the Undo strip goes: a separate bug)
      pg = ph.pg
      if not any(x['id'] == 'business' for x in ph.setv()['buckets']): check('B082 (the starter buckets have Work, id business)', False, [x['id'] for x in ph.setv()['buckets']])
      pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(300)
      pg.click('[data-act=editbucket][data-b=business]'); pg.wait_for_timeout(300)
      pg.click('[data-act=bdelete]'); pg.wait_for_timeout(300)
      pg.click('#pickerSheet summary'); pg.wait_for_timeout(150)  # Work has no entries: "Send them somewhere else"
      pg.click('#pickerSheet [data-act=bdelok][data-to=personal]'); pg.wait_for_timeout(400)
      bl = {x['id']: (x['bucket'], x.get('sub')) for x in ph.setv()['bills']}
      check('B082 School fees moves to Personal with Work\'s things', bl == {'bkid': ('personal', None), 'bnet': ('personal', None)}, bl)
      tap(ph, '[data-act=undo]', 400)
      bl = {x['id']: (x['bucket'], x.get('sub')) for x in ph.setv()['bills']}
      check('B082 Undo puts it back in Work', bl['bkid'] == ('business', 'Fees'), bl)
      ph.close()
      # a bill left in a bucket deleted before 1.22 logs into where that bucket's things went
      ph = Phone(b, ist(2026, 12, 20, 10, 0), extra={'bills': [bill('bkid', 'School fees', 8000, 'gone', 20, '2026-12')], 'redirects': {'gone': 'household'}})
      tap(ph, '#billsDue [data-act=billlog][data-id=bkid]', 500)
      check('B082 an old bill in a deleted bucket logs into Household', [e['bucket'] for e in ph.entv() if e.get('billId') == 'bkid'] == ['household'], ph.entv())
      ph.close()

    # B070: restoring a backup file brings back skipped bill months (and spotted bills you said no to)
    if want('B070'):
      bk = {'app': 'sterling', 'entries': [ent('t1', '2026-11-20', 100, 'personal', 'Tea')], 'learn': {},
            'settings': {'bills': [bill('bgym', 'Gym', 2500, 'personal', 1, '2026-10', auto=True), bill('bnet', 'Netflix', 649, 'personal', 5, '2026-10')],
                         'billSkips': {'bgym': ['2026-12'], 'bnet': ['2026-11', '2026-12'], 'junk': 'x'}, 'billNo': ['maid']}}
      f = os.path.join(os.environ.get('TEMP', '.'), 'sterling_f122g4_backup.json'); open(f, 'w', encoding='utf-8').write(json.dumps(bk))
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'billSkips': {'bgym': ['2026-11']}, 'billNo': ['hotstar']}, sheet=False)
      pg = ph.pg
      pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(200)
      pg.set_input_files('#restore', f); pg.wait_for_timeout(700)
      sk = ph.setv().get('billSkips') or {}
      check('B070 the skipped months come back with the bills (and the phone keeps its own)', sk.get('bgym') == ['2026-11', '2026-12'] and sk.get('bnet') == ['2026-11', '2026-12'] and 'junk' not in sk, sk)
      check('B070 …and the spotted bills you said no to', sorted(ph.setv().get('billNo') or []) == ['hotstar', 'maid'], ph.setv().get('billNo'))
      ph.pg.reload(); ph.pg.wait_for_timeout(1500)
      check('B070 opening the app again doesn\'t log the skipped Gym', of(ph, 'bgym') == [], of(ph, 'bgym'))
      ph.closeL(); ph.tab('home')
      check('B070 …and Netflix isn\'t due on Home', ph.pg.locator('#billsDue [data-id=bnet]').count() == 0, ph.text('#billsDue'))
      ph.close()

    # B004: a Siri note is dated the day it was said, and "yesterday" counts from that day
    if want('B004'):
      siri = [{'id': 'w1', 'text': 'dinner at Brightleaf 1800', 'at': ms(ist(2026, 11, 30, 23, 50))}, {'id': 'w2', 'text': 'cab 300 yesterday', 'at': ms(ist(2026, 11, 30, 23, 55))}]
      ph = Phone(b, ist(2026, 12, 1, 8, 0), siri=siri)
      pg = ph.pg
      wait_for(pg, "!!document.querySelector('#siriCard') && !!document.querySelector('[data-act=quicksave]')")
      card = ph.text('#quickPreview')
      check('B004 the check card shows the day it was said (Yesterday), not Today', 'Today' not in card and 'Yesterday' in card, card)
      pg.click('[data-act=quicksave]'); pg.wait_for_timeout(500)
      wait_for(pg, "!!document.querySelector('#siriCard') && !!document.querySelector('[data-act=quicksave]')")
      pg.click('[data-act=quicksave]'); pg.wait_for_timeout(500)
      got = sorted((e['title'], e['date']) for e in ph.entv())
      check('B004 the dinner is dated 30 Nov and the cab 29 Nov', got == [('Cab', '2026-11-29'), ('Dinner · at Brightleaf', '2026-11-30')], got)
      ph.close()
      # typed or said on the phone today: still today
      ph = Phone(b, ist(2026, 12, 1, 8, 0))
      ph.pg.locator('#app [data-act=capture][data-m=speak]').first.click()
      ph.pg.wait_for_timeout(300); ph.pg.fill('#say', 'chai 40'); ph.pg.dispatch_event('#say', 'input'); ph.pg.wait_for_timeout(500)
      ph.pg.click('[data-act=quicksave]'); ph.pg.wait_for_timeout(400)
      check('B004 a note said now is still dated today', [e['date'] for e in ph.entv()] == ['2026-12-01'], ph.entv())
      ph.close()

    # B084: a spotted bill goes away once a bill with that name exists, even with a digit or a dot in it
    if want('B084'):
      ents = [ent(f'{k}{mo}', f'2026-{mo:02d}-0{d}', amt, 'personal', t) for mo in (9, 10, 11) for k, t, amt, d in (('c', 'Cult.fit', 1499, 3), ('j', 'Jio 5G', 299, 8), ('s', 'Spotify', 119, 5))]
      ph = Phone(b, ist(2026, 12, 14, 10, 0), ents=ents, extra={'bills': [bill('b1', 'Cult.fit', 1499, 'personal', 3, '2026-12'), bill('b2', 'Jio 5G', 299, 'personal', 8, '2026-12')]})
      ph.stats('bills')
      sp = ph.text('#billSpots')
      check('B084 Cult.fit and Jio 5G aren\'t offered again once they\'re bills', 'Cult' not in sp and 'Jio' not in sp and 'Spotify' in sp, sp)
      ph.close()

    # B085: Stats → Bills' Log it on an "amount changes" bill opens the sheet to check the amount, as Home does
    if want('B085'):
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': [bill('bele', 'Electricity', 1800, 'household', 10, '2026-12', about=True)]})
      ph.stats('bills')
      tap(ph, '#billList .duebtn', 400)
      check('B085 it opens the bill\'s sheet and logs nothing yet', ph.pg.locator('#pickerSheet #bl_amt').count() == 1 and of(ph, 'bele') == [], of(ph, 'bele'))
      ph.close()

    # B086: a month skipped by mistake can still be logged from the bill's sheet
    if want('B086'):
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': [bill('bnet', 'Netflix', 649, 'personal', 5, '2026-12')], 'billSkips': {'bnet': ['2026-12']}})
      ph.stats('bills'); tap(ph, '[data-act=billseg][data-s=paid]', 300)
      tap(ph, '#billList [data-act=billopen][data-id=bnet]', 300)
      check('B086 the sheet of a skipped bill offers Log it now', ph.pg.locator('#pickerSheet [data-act=billlog]').count() == 1, ph.text('#pickerSheet'))
      tap(ph, '#pickerSheet [data-act=billlog]', 400)
      check('B086 …which logs it and clears the skip', [x[0] for x in of(ph, 'bnet')] == ['bill_bnet_2026-12'] and not (ph.setv().get('billSkips') or {}).get('bnet'), (of(ph, 'bnet'), ph.setv().get('billSkips')))
      ph.close()

    # B088: "a month ago", "a month back", "twice a month" aren't bills
    if want('B088'):
      ph = Phone(b, ist(2026, 12, 14, 10, 0))
      for t in ['shoes 3000 a month ago', 'paid 2000 for the dentist a month back', 'haircut 300 twice a month', 'gym 1500 for a month']:
        card = say(ph, t)
        check(f'B088 "{t}" asks nothing about bills', 'Add it to your bills' not in card, card)
      card = say(ph, 'Netflix 649 a month')
      check('B088 "Netflix 649 a month" still asks', 'Add it to your bills' in card, card)
      ph.close()

    # B080: two bills said together stay two bills
    if want('B080'):
      ph = Phone(b, ist(2026, 12, 14, 10, 0))
      say(ph, 'Netflix 649 every month and Spotify 119 every month')
      ph.pg.click('[data-act=quicksave]'); ph.pg.wait_for_timeout(500)
      bl = sorted((x['name'], x['amount']) for x in ph.setv().get('bills') or [])
      check('B080 two bills, Netflix ₹649 and Spotify ₹119', bl == [('Netflix', 649), ('Spotify', 119)], bl)
      es = sorted((e['title'], e['amount'], bool(e.get('billId'))) for e in ph.entv())
      check('B080 …and two entries, each linked', es == [('Netflix', 649, True), ('Spotify', 119, True)], es)
      ph.close()
      # ordinary things said together are still joined
      ph = Phone(b, ist(2026, 12, 14, 10, 0))
      say(ph, 'milk 60, bread 45, eggs 90'); ph.pg.click('[data-act=quicksave]'); ph.pg.wait_for_timeout(500)
      check('B080 milk, bread and eggs are still one entry', [e['amount'] for e in ph.entv()] == [195], ph.entv())
      ph.close()

    # B083: saying a bill that's already logged this month says so, instead of offering to mark it
    if want('B083'):
      bills = [bill('bnet', 'Netflix', 649, 'personal', 5, '2026-12')]
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': bills}, ents=[ent('x', '2026-12-05', 649, 'personal', 'Netflix', billId='bnet')])
      card = say(ph, 'Netflix 649 every month')
      check('B083 the card says Netflix is already logged for December', 'already logged' in card and 'December' in card and 'this month’s' not in card, card)
      ph.close()
      ph = Phone(b, ist(2026, 12, 14, 10, 0), extra={'bills': bills})
      card = say(ph, 'Netflix 649 every month')
      check('B083 not logged yet: it still asks "This month\'s Netflix?"', 'This month’s Netflix?' in card, card)
      ph.close()

    # B005: Activity and Stats move to the new month (and Stats to the new year) when it changes while Sterling is open
    if want('B005'):
      ents = [ent('a', '2026-11-29', 650, 'personal', 'Dinner'), ent('b', '2026-11-30', 1000, 'household', 'Groceries')]
      ph = Phone(b, ist(2026, 11, 30, 22, 30), ents=ents)
      ph.tab('activity')
      check('B005 30 Nov: Activity shows November', 'November 2026' in ph.text(), ph.text()[:200])
      ph.away_and_back(ist(2026, 12, 1, 8, 30))
      ph.tab('home'); say(ph, 'chai 40'); ph.pg.click('[data-act=quicksave]'); ph.pg.wait_for_timeout(400); ph.closeL()
      ph.tab('activity'); t = ph.text()
      check('B005 1 Dec: Activity moves to December and shows the chai', 'December 2026' in t and 'Chai' in t and 'November 2026' not in t, t[:300])
      ph.stats('spend'); t = ph.text()
      check('B005 …and Stats too', 'December' in t[:300] and 'November' not in t[:300], t[:300])
      ph.close()
      # she had gone back to October herself: that stays
      ph = Phone(b, ist(2026, 11, 30, 22, 30), ents=ents + [ent('c', '2026-10-10', 300, 'personal', 'Cab')])
      ph.tab('activity'); tap(ph, '#app [data-act=month][data-n="-1"]', 300)
      ph.away_and_back(ist(2026, 12, 1, 8, 30)); ph.tab('activity')
      check('B005 a month she picked herself stays', 'October 2026' in ph.text(), ph.text()[:200])
      ph.close()
      # the new year: Stats' year moves on
      ph = Phone(b, ist(2026, 12, 31, 22, 0), ents=ents)
      ph.stats('spend'); tap(ph, '[data-act=speriod][data-p=year]', 300)
      ph.away_and_back(ist(2027, 1, 1, 9, 0)); ph.stats('spend')
      check('B005 1 Jan: Stats\' year is 2027', '2027' in ph.text()[:400], ph.text()[:300])
      ph.close()

    # B007: on the last day of the month it says "Last day", not "0 days left"
    if want('B007'):
      for when in (ist(2026, 12, 31, 10, 0), ist(2027, 2, 28, 10, 0)):
        ph = Phone(b, when, extra={'monthBudget': {'amount': 60000, 'family': False, 'invest': False}}, ents=[ent('a', when.strftime('%Y-%m-02'), 23000, 'household', 'Rent')])
        h = ph.text()
        check(f'B007 {when:%d %b}: Home says Last day, not 0 days left', '0 days left' not in h and 'Last day' in h, h[:400])
        ph.stats('budget'); t = ph.text()
        check(f'B007 {when:%d %b}: Budgets says Last day too', '0 days left' not in t and 'Last day' in t, t[:600])
        ph.close()
      ph = Phone(b, ist(2026, 12, 30, 10, 0), extra={'monthBudget': {'amount': 60000, 'family': False, 'invest': False}})
      check('B007 30 Dec still says 1 day left', '1 day left' in ph.text(), ph.text()[:400])
      ph.close()

    # B091: last day: "under" counts the bills due today that aren't logged yet
    if want('B091'):
      bills = [bill('bmaid', 'Maid', 4000, 'household', 31, '2027-01'), bill('bsoc', 'Society', 6000, 'household', 28, '2027-01')]
      ph = Phone(b, ist(2027, 2, 28, 10, 0), extra={'bills': bills, 'monthBudget': {'amount': 40000, 'family': False, 'invest': False}})
      ph.stats('budget'); t = ph.text('.paceline')
      check('B091 the Made it line counts the ₹10,000 of bills due today', '₹30,000 under' in t and '₹10,000 of bills due today' in t, t)
      ph.close()
      ph = Phone(b, ist(2027, 2, 28, 10, 0), extra={'monthBudget': {'amount': 40000, 'family': False, 'invest': False}})
      ph.stats('budget'); t = ph.text('.paceline')
      check('B091 with no bills due it reads as before', 'Last day of the month and you’re ₹40,000 under. Nice.' in t, t)
      ph.close()

    # T02: saving says when the note also added a bill (L199); 1.22: it's on the Save button ("✓ Saved · … · bill added"), no strip
    if want('T02'):
      ph = Phone(b, ist(2026, 12, 14, 10, 0))
      bt = lambda: ph.pg.inner_text('#layer [data-act=quicksave]') if ph.pg.locator('#layer [data-act=quicksave]').count() else ''
      say(ph, 'Netflix 649 every month'); ph.pg.click('[data-act=quicksave]'); ph.pg.wait_for_timeout(150)
      t = bt(); check('T02 one note: "· bill added"', 'bill added' in t, t); ph.pg.wait_for_timeout(1000)
      say(ph, 'Hotstar 299 every month and Spotify 119 every month'); ph.pg.click('[data-act=quicksave]'); ph.pg.wait_for_timeout(150)
      t = bt(); check('T02 a list: "· bill added"', 'bill added' in t, t); ph.pg.wait_for_timeout(1000)
      say(ph, 'chai 40'); ph.pg.click('[data-act=quicksave]'); ph.pg.wait_for_timeout(150)
      t = bt(); check('T02 an ordinary note doesn\'t say it', '✓ Saved' in t and 'bill' not in t, t)
      ph.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
