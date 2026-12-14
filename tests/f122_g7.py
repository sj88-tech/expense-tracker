import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 fixes, group 7: screens and touch (scroll position, double taps, messages, sheets), trips, first-run setup, speed.
# Each check names the bug it covers (B0xx in the 1.22 sweep). Run: python -X utf8 tests/f122_g7.py
# Set ONLY=B092,B058 to run just some sections.
import subprocess, time, json, datetime, tempfile
from playwright.sync_api import sync_playwright

PORT = 10690
fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else str(extra)[:900]))
  if not ok: fails.append(name)
ONLY = [x for x in os.environ.get('ONLY', '').split(',') if x]
run = lambda k: not ONLY or k in ONLY

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = f'http://localhost:{PORT}/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
T = datetime.date.today(); M = T.strftime('%Y-%m'); DAY = T.day
D = lambda k: (T - datetime.timedelta(days=k)).isoformat()   # k days ago
PER_INR = {'INR': 1, 'JPY': 0.56, 'USD': 85.0, 'SGD': 63.0, 'EUR': 90.0, 'GBP': 105.0}
RATES = {k: v for k, v in PER_INR.items() if k != 'INR'}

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
    b = p.chromium.launch(); errs = []
    def phone(extra=None, ents=None, pull=None, sheet=True, tz='Asia/Kolkata', seed=True, w=390, h=844):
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
      c = b.new_context(viewport={'width': w, 'height': h}, timezone_id=tz, accept_downloads=True, has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      if not seed: return c, pg, S
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW), 'people': ['Rahul', 'Priya', 'Kabir']}
      if sheet: ST['sheetUrl'] = SHEET
      ST.update(extra or {})
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ents or []])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg, S
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(JSON.stringify(__ledger.entries))')
    def say(pg, text, wait=900, save=True):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      if save: pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    lastE = lambda pg: sorted(entv(pg), key=lambda e: e['createdAt'])[-1]

    # ---------- B092: Splitwise import doesn't add again a split or a settle-up already logged in Sterling ----------
    if run('B092'):
      CSV = f'''Date,Description,Category,Cost,Currency,Asha R.,Rahul M.,Priya K.
{D(3)},Ramen Ichiran,Dining out,3600.00,JPY,2400.00,-1200.00,-1200.00
{D(3)},Izakaya dinner,Dining out,9000.00,JPY,6000.00,-3000.00,-3000.00
{D(2)},Hotel Shinjuku,Hotel,60000.00,JPY,-20000.00,40000.00,-20000.00
{D(2)},Taxi to Shibuya,Taxi,4500.00,JPY,-1500.00,-1500.00,3000.00
{D(1)},Rahul M. paid Asha R.,Payment,2000.00,JPY,-2000.00,2000.00,0.00

{D(0)},Total balance, , ,JPY,-15100.00,36300.00,-21200.00
'''
      trip = {'id': 't_jp1', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'pack': 'jp', 'start': D(4), 'end': D(-2), 'who': 'friends', 'withFamily': False, 'group': ['Rahul', 'Priya'], 'place': 'Tokyo', 'name': 'Tokyo trip', 'sawAway': True}
      def E(i, d, typ, amt, orig, b_, sub, title, **k):
        x = {'id': i, 'date': d, 'type': typ, 'amount': amt, 'currency': 'JPY', 'origAmount': orig, 'rate': 0.56, 'trip': 't_jp1', 'bucket': b_, 'sub': sub, 'title': title, 'note': '', 'raw': '', 'createdAt': 1, 'person': None, 'group': None, 'splitTotal': None}
        x.update(k); return x
      ents = [E('r1', D(3), 'expense', 2016, 3600, 'travel', 'Food', 'Ramen'),
              E('d1', D(3), 'expense', 1680, 3000, 'travel', 'Food', 'Dinner', group='g1', splitTotal=5040, splitN=3, splitOrig=9000),
              E('d2', D(3), 'lent', 1680, 3000, 'loans', None, 'Split: Dinner', person='Rahul', group='g1'),
              E('d3', D(3), 'lent', 1680, 3000, 'loans', None, 'Split: Dinner', person='Priya', group='g1'),
              dict(E('s1', D(1), 'repaid_to_me', 1120, None, 'loans', None, 'Settled up · Tokyo trip', person='Rahul'), currency='INR', rate=None)]
      c, pg, S = phone(ents=ents, tz='Asia/Tokyo', extra={'trip': trip, 'rates': RATES, 'ratesFor': 'INR', 'rateDate': T.isoformat()})
      pg.click('#app [data-act=trip]'); pg.wait_for_timeout(300)
      f = os.path.join(tempfile.mkdtemp(), 'tokyo.csv'); open(f, 'w', encoding='utf-8').write(CSV)
      pg.click('#layer [data-act=swopen]'); pg.wait_for_timeout(200)
      pg.set_input_files('#swFile', f); pg.wait_for_timeout(300)
      pg.click('[data-act=swme][data-j="0"]'); pg.wait_for_timeout(200)
      pg.click('[data-act=swcheck]'); pg.wait_for_timeout(300)
      chk = pg.inner_text('#layer')
      check('B092 the check screen offers the split dinner and the settle-up as already in Sterling', 'already in sterling' in chk.lower() and 'Izakaya dinner' in chk and 'Rahul M. paid Asha R.' in chk, chk)
      check('B092 …and the "after importing" balances count the split once (you owe Rahul ₹9,968, Priya owes you ₹1,512)', '9,968' in chk and '1,512' in chk, chk)
      pg.click('[data-act=swdo]'); pg.wait_for_timeout(400)
      es = entv(pg); tripE = [e for e in es if e.get('trip') == 't_jp1']
      spend = round(sum(e['amount'] for e in tripE if e['type'] == 'expense'), 2)
      check('B092 trip spend after import is her real share (¥25,700 = ₹14,392)', abs(spend - 14392) < 2, spend)
      dinners = [e for e in tripE if e['type'] == 'expense' and e['date'] == D(3) and ('inner' in e['title'] or 'zakaya' in e['title'])]
      check('B092 the dinner she split in Sterling is not added a second time', len(dinners) == 1, [(e['title'], e['amount']) for e in dinners])
      owe = {}
      for e in es:
        if e.get('trip') == 't_jp1' and e.get('person'):
          s_ = {'lent': 1, 'repaid_by_me': 1, 'borrowed': -1, 'repaid_to_me': -1}[e['type']]
          owe[e['person']] = round(owe.get(e['person'], 0) + s_ * e['amount'], 2)
      check("B092 after import her net on the trip is Splitwise's total (you owe ₹8,456)", abs(sum(owe.values()) - (-15100 * 0.56)) < 2, owe)
      reps = [e for e in es if e['type'] == 'repaid_to_me' and e.get('person') == 'Rahul']
      check("B092 Rahul's one ¥2,000 payment is recorded once", len(reps) == 1, [(e['title'], e['amount']) for e in reps])
      # the same file again: nothing new
      pg.click('#layer [data-act=swopen]'); pg.set_input_files('#swFile', f); pg.wait_for_timeout(200); pg.click('[data-act=swme][data-j="0"]'); pg.click('[data-act=swcheck]'); pg.wait_for_timeout(250)
      txt = pg.inner_text('#layer')
      check('B092 importing the same file again adds nothing', 'Nothing new to import' in txt, txt[:500])
      pg.click('[data-act=swclose]'); pg.wait_for_timeout(150)
      c.close()

    # ---------- B058 / B059: bucket, trip and person screens keep your place; Undo is never off screen; picking keeps your place ----------
    def ent(i, d, amt, b_, title, typ='expense', **k):
      x = {'id': i, 'date': d, 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b_, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x
    OV = "document.querySelector('#layer .overlay')"
    TOUCH = """([x,y,dx,hold])=>new Promise(res=>{const el=document.elementFromPoint(x,y);const T=X=>new Touch({identifier:1,target:el,clientX:X,clientY:y});
      const ev=(t,X)=>el.dispatchEvent(new TouchEvent(t,{bubbles:true,cancelable:true,touches:t==='touchend'?[]:[T(X)],changedTouches:[T(X)]}));
      ev('touchstart',x); if(hold){ setTimeout(()=>{ev('touchend',x);res(1)},hold); return; }
      let i=0; const step=()=>{ i++; ev('touchmove',x-dx*i/10); if(i<10) setTimeout(step,12); else { ev('touchend',x-dx); res(1); } }; setTimeout(step,12); })"""
    MIDROW = """(()=>{const r=[...document.querySelectorAll('#layer [data-act=edit]')].find(e=>{const b=e.getBoundingClientRect();return b.top>250&&b.bottom<650});return r&&r.dataset.id})()"""
    if run('B058') or run('B059'):
      ents = [ent('p%d' % i, D(i % 28), 100 + i, 'personal', 'Lunch %d' % i, sub='Food', createdAt=1000 + i) for i in range(45)]
      c, pg, S = phone(ents=ents)
      pg.click('nav.tabs [data-v=stats]'); pg.wait_for_timeout(250)
      pg.locator('#app [data-b=personal]').first.click(); pg.wait_for_timeout(400)
      if run('B058'):
        pg.evaluate(f'{OV}.scrollTop = 2000'); pg.wait_for_timeout(200)
        s0 = pg.evaluate(f'{OV}.scrollTop'); row = pg.evaluate(MIDROW)
        pg.click(f'#layer [data-act=edit][data-id="{row}"]'); pg.wait_for_timeout(300)
        pg.click('#layer [data-act=close]'); pg.wait_for_timeout(300)
        check('B058 back from an entry, the bucket screen is where you left it', abs(pg.evaluate(f'{OV}.scrollTop') - s0) < 5, (s0, pg.evaluate(f'{OV}.scrollTop')))
        pg.click(f'#layer [data-act=edit][data-id="{row}"]'); pg.wait_for_timeout(300)
        pg.fill('#f_title', 'Lunch edited'); pg.click('#layer [data-act=save]'); pg.wait_for_timeout(400)
        check('B058 after saving an entry, the bucket screen is where you left it', abs(pg.evaluate(f'{OV}.scrollTop') - s0) < 5, (s0, pg.evaluate(f'{OV}.scrollTop')))
        vis = pg.evaluate("""[...document.querySelectorAll('.undoC, #toast')].filter(x=>getComputedStyle(x).display!=='none').map(x=>{const r=x.getBoundingClientRect();return [x.innerText.replace(/\\n/g,' '), r.top>=0 && r.bottom<=innerHeight]})""")
        check('B058 …and "Updated · Undo" shows where you can see it', any('Undo' in v[0] and v[1] for v in vis), vis)
        pg.wait_for_timeout(3300)
        pg.evaluate(f'{OV}.scrollTop = 2000'); pg.wait_for_timeout(200)
        s0 = pg.evaluate(f'{OV}.scrollTop'); row = pg.evaluate(MIDROW); n0 = len(entv(pg))
        pg.evaluate("(id)=>document.querySelector('#layer [data-act=swdel][data-id=\"'+id+'\"]').click()", row); pg.wait_for_timeout(400)
        check('B058 a delete deep in the list keeps your place', len(entv(pg)) == n0 - 1 and pg.evaluate(f'{OV}.scrollTop') > s0 - 80, (s0, pg.evaluate(f'{OV}.scrollTop')))
        vis = pg.evaluate("""[...document.querySelectorAll('.undoC, #toast')].filter(x=>getComputedStyle(x).display!=='none').map(x=>{const r=x.getBoundingClientRect();return [x.innerText.replace(/\\n/g,' '), r.top>=0 && r.bottom<=innerHeight]})""")
        check('B058 …and its Undo is on screen', any('Undo' in v[0] and v[1] for v in vis), vis)
        btn = pg.locator('.undoC [data-act=undo]:visible, #toast:visible [data-act=undo]').first
        btn.click(); pg.wait_for_timeout(300)
        check('B058 …and Undo brings it back', len(entv(pg)) == n0)
        pg.wait_for_timeout(3300)
      if run('B059'):
        pg.evaluate(f'{OV}.scrollTop = 1500'); pg.wait_for_timeout(200)
        s0 = pg.evaluate(f'{OV}.scrollTop'); row = pg.evaluate(MIDROW)
        bx = pg.locator(f'#layer [data-act=edit][data-id="{row}"]').bounding_box()
        pg.evaluate(TOUCH, [bx['x'] + 60, bx['y'] + bx['height'] / 2, 0, 600]); pg.wait_for_timeout(400)
        check('B059 press and hold starts picking and keeps your place', pg.evaluate("document.body.classList.contains('selecting')") and abs(pg.evaluate(f'{OV}.scrollTop') - s0) < 5, (s0, pg.evaluate(f'{OV}.scrollTop')))
        pg.evaluate(f'{OV}.scrollTop = 1200'); pg.wait_for_timeout(200); s0 = pg.evaluate(f'{OV}.scrollTop')
        row2 = pg.evaluate(MIDROW); pg.click(f'#layer [data-act=edit][data-id="{row2}"]'); pg.wait_for_timeout(300)
        check('B059 ticking another row keeps your place', pg.evaluate("document.querySelector('#selbar b').innerText") == '2 selected' and abs(pg.evaluate(f'{OV}.scrollTop') - s0) < 5, (s0, pg.evaluate(f'{OV}.scrollTop')))
        pg.evaluate(f'{OV}.scrollTop = 1e6'); pg.wait_for_timeout(200)
        last = pg.evaluate("(()=>{const r=[...document.querySelectorAll('#layer [data-act=edit]')].pop().getBoundingClientRect();const bar=document.querySelector('#selbar .selacts').getBoundingClientRect();return [r.bottom,bar.top]})()")
        check('B059 the last row can be scrolled clear of the Move/Delete bar', last[0] <= last[1], last)
        pg.click('#selbar [data-act=selx]'); pg.wait_for_timeout(200)
      c.close()

    # ---------- B094: starting a planned trip early starts it today, and what she logs goes into it ----------
    if run('B094'):
      tp = {'id': 't_kyo', 'name': 'Kyoto · trip', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'pack': 'jp', 'place': 'Kyoto', 'start': D(-5), 'end': D(-11), 'who': 'solo', 'group': [], 'planned': True}
      fl = ent('fl1', D(2), 30000, 'travel', 'Flights to Kyoto', trip='t_kyo')
      c, pg, S = phone(ents=[fl], extra={'trips': [tp], 'rates': RATES, 'ratesFor': 'INR', 'rateDate': T.isoformat()})
      pg.click('nav.tabs [data-v=stats]'); pg.wait_for_timeout(250)
      pg.click('#app [data-act=tripopen][data-id="t_kyo"]'); pg.wait_for_timeout(300)
      pg.click('#layer [data-act=tripgo]'); pg.wait_for_timeout(300)
      t = setv(pg).get('trip') or {}
      check('B094 "Start travel mode now" on a trip 5 days out starts it today, keeping its last day', t.get('start') == D(0) and t.get('end') == D(-11), t)
      pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200); pg.click('nav.tabs [data-v=home]'); pg.wait_for_timeout(250)
      home = pg.inner_text('#app')
      check('B094 the trip bar reads day 1 of 12', 'day 1 of 12' in home and 'day -' not in home, home[:400])
      say(pg, 'ramen 1200')
      e = lastE(pg)
      check('B094 the ramen is saved in the trip, in yen', e.get('trip') == 't_kyo' and e.get('currency') == 'JPY', e)
      check('B094 the flight booked before is still in the trip', [x for x in entv(pg) if x['id'] == 'fl1'][0].get('trip') == 't_kyo')
      c.close()

    # ---------- B095: ending or deleting a trip in a time zone Sterling doesn't know keeps the home time ----------
    if run('B095'):
      us = {'id': 't_us', 'name': 'New York · trip', 'country': 'United States', 'countryId': 'us', 'currency': 'USD', 'place': 'New York', 'start': D(5), 'end': D(-1), 'who': 'solo', 'group': [], 'sawAway': True}
      for how in ('end', 'delete'):
        c, pg, S = phone(ents=[ent('u1', D(1), 4250, 'travel', 'Bagels', trip='t_us', currency='USD', origAmount=50, rate=85)], tz='America/New_York',
                         extra={'trip': us, 'rates': RATES, 'ratesFor': 'INR', 'rateDate': T.isoformat()})
        if how == 'end':
          pg.click('#app [data-act=tripend]'); pg.wait_for_timeout(300)
        else:
          pg.click('#app [data-act=trip]'); pg.wait_for_timeout(300)
          pg.click('#layer [data-act=tripdel]'); pg.wait_for_timeout(200); pg.click('[data-act=tripdokeep]'); pg.wait_for_timeout(300)
        s = setv(pg)
        check(f'B095 {how} a trip while still on New York time: home time stays India', not s.get('trip') and s.get('homeTz') == 'Asia/Kolkata', (s.get('trip'), s.get('homeTz')))
        if how == 'delete':
          pg.locator('[data-act=undo]:visible').first.click(); pg.wait_for_timeout(300)
          s = setv(pg)
          check('B095 Undo of the delete brings the trip back with the home time as it was', (s.get('trip') or {}).get('id') == 't_us' and s.get('homeTz') == 'Asia/Kolkata' and s.get('tzAsked') != 'America/New_York', (s.get('homeTz'), s.get('tzAsked')))
        c.close()

    # ---------- B097: a trip's screen has "See its expenses" again (Activity with the trip chip, exportable) ----------
    if run('B097'):
      lt = {'id': 't_lad', 'name': 'Ladakh · Aug', 'country': 'India', 'countryId': 'in', 'currency': 'INR', 'place': 'Ladakh', 'start': D(40), 'end': D(34), 'who': 'friends', 'group': ['Rahul'], 'planned': False}
      ents = [ent('l1', D(39), 1200, 'travel', 'Cab', trip='t_lad'), ent('l2', D(38), 6000, 'travel', 'Hotel', trip='t_lad'), ent('l3', D(37), 300, 'travel', 'Momos', trip='t_lad'),
              ent('h1', D(1), 500, 'personal', 'Lunch')]
      c, pg, S = phone(ents=ents, extra={'trips': [lt]})
      pg.click('nav.tabs [data-v=stats]'); pg.wait_for_timeout(250)
      pg.click('#app [data-act=tripopen][data-id="t_lad"]'); pg.wait_for_timeout(300)
      has = pg.locator('#layer [data-act=tripsee]').count() == 1
      check('B097 the trip screen has "See its expenses"', has)
      if has: pg.click('#layer [data-act=tripsee]'); pg.wait_for_timeout(300)
      txt = pg.inner_text('#app')
      check('B097 …which opens Activity with only the trip, under a "✈ Ladakh" chip', pg.evaluate('!document.querySelector("#layer .overlay")') and '✈ Ladakh' in txt and 'Cab' in txt and 'Hotel' in txt and 'Momos' in txt and 'Lunch' not in txt, txt[:600])
      if has: pg.locator('#app [data-act=export]').first.click(); pg.wait_for_timeout(300)
      sh = pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() else ''
      check('B097 …and Export offers exactly those 3 entries', '3 entries' in sh, sh[:300])
      c.close()

    # ---------- B102 / T05: setup on a European time zone picks that country (or a euro one), never Afghanistan ----------
    if run('B102'):
      for zone, want in (('Europe/Paris', 'fr'), ('Europe/Berlin', 'de'), ('Europe/Brussels', 'be'), ('Europe/Warsaw', 'pl'), ('Europe/Kaliningrad', 'de')):
        c, pg, S = phone(seed=False, tz=zone)
        ok = wait_for(pg, "!!document.querySelector('#su_country')", 3000)
        v = pg.input_value('#su_country') if ok else None
        check(f'B102 setup on {zone} picks {want}', v == want, v)
        if zone == 'Europe/Paris':
          pg.fill('#su_name', 'Asha')
          for _ in range(5): pg.click('#layer [data-act=su_next]'); pg.wait_for_timeout(150)
          st = setv(pg)
          check('B102 …and finishing setup makes the euro home money', st.get('setupDone') and st.get('home') == 'EUR' and st.get('homeCountry') == 'fr' and st.get('homeTz') == 'Europe/Paris', {k: st.get(k) for k in ['setupDone', 'home', 'homeCountry', 'homeTz']})
        c.close()

    # ---------- B106: "Add back defaults" on a starter phone doesn't add Mom/Dad/Brother Allowance next to the people from setup ----------
    if run('B106'):
      c, pg, S = phone()
      nb = pg.evaluate("XT.STARTER_BUCKETS(['Mom','Kabir'])")
      c.close()
      c, pg, S = phone(extra={'buckets': nb, 'people': ['Mom', 'Kabir']})
      pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(250)
      pg.click('[data-act=addbackdefaults]'); pg.wait_for_timeout(300)
      st = setv(pg); fam = [x for x in st['buckets'] if x['id'] == 'family'][0]
      toast = pg.inner_text('#toast') if pg.locator('#toast').count() else ''
      check('B106 Family keeps just the people from setup (no Allowance subs)', fam['subs'] == ['Mom', 'Kabir', 'Health Insurance', 'Others'], fam['subs'])
      check("B106 …Mom's and Dad's Medical still come back (L176): \"Added back 2\"", 'mommed' in [x['id'] for x in st['buckets']] and 'Added back 2 buckets' in toast, toast)
      pg.reload(); pg.wait_for_timeout(700)
      for text, sub in (('sent mom 5000', 'Mom'), ('gave bro 1500', 'Kabir')):
        say(pg, text); e = lastE(pg)
        check(f'B106 "{text}" still goes to Family · {sub}', e['bucket'] == 'family' and e['sub'] == sub, (e['bucket'], e['sub'], e['title']))
      c.close()

    # ---------- B063: a message shown inside a screen moves back above the tab bar when the screen closes ----------
    if run('B063'):
      c, pg, S = phone()
      pg.tap('#app [data-act=settings]'); pg.wait_for_timeout(250); pg.tap('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(300)
      pg.locator('#layer [data-act=sync]').first.tap(); pg.wait_for_timeout(400)
      pg.tap('#layer [data-act=setsec][data-s=""]'); pg.wait_for_timeout(100); pg.tap('#layer [data-act=close]'); pg.wait_for_timeout(150)
      vis = pg.evaluate("(()=>{const t=document.querySelector('#toast');return !!t && t.style.display!=='none'})()")
      bb = pg.locator('nav.tabs [data-v=activity]').bounding_box(); x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
      hit = pg.evaluate("([x,y])=>{const e=document.elementFromPoint(x,y);return !!(e&&e.closest('nav.tabs'))}", [x, y])
      r = pg.evaluate("(()=>{const a=document.querySelector('#toast').getBoundingClientRect(),b=document.querySelector('nav.tabs').getBoundingClientRect();return [a.bottom,b.top]})()")
      check('B063 after closing Settings the message is still up, but above the tab bar', vis and r[0] <= r[1] + 1 and hit, (vis, r, hit))
      pg.touchscreen.tap(x, y); pg.wait_for_timeout(300)
      check('B063 …and a tap on Activity opens Activity', pg.evaluate("document.querySelector('nav.tabs [data-v=activity]').classList.contains('on')") or 'Activity' in pg.inner_text('#app')[:40], pg.inner_text('#app')[:60])
      c.close()

    # ---------- B062 + B089: the second tap of a quick double tap on a sheet's button doesn't open Speak, switch tab or open Settings ----------
    if run('B062'):
      REC = "window.__acts=[];document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');__acts.push(el?el.dataset.act:'(none)')},true)"
      def dtap(pg, sel, gap):
        bb = pg.locator(sel).first.bounding_box(); x, y = bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2
        pg.touchscreen.tap(x, y); pg.wait_for_timeout(gap); pg.touchscreen.tap(x, y); pg.wait_for_timeout(600)
      MB = T.strftime('%Y-%m')
      cases = [
        ('Stats → + Set budget → Set budget', 'stats', lambda pg: (pg.tap('[data-act=statstab][data-t=budget]'), pg.wait_for_timeout(250), pg.tap('#app [data-act=limit][data-b=household]'), pg.wait_for_timeout(250), pg.fill('#lim_amt', '9000')), '[data-act=limsave]', lambda st: (st.get('limits') or {}).get('household') == 9000 or 'household' in json.dumps(st.get('limits') or st.get('budgets') or {})),
        ('Stats → Bills → Add bill', 'stats', lambda pg: (pg.tap('[data-act=statstab][data-t=bills]'), pg.wait_for_timeout(250), pg.tap('[data-act=billadd]'), pg.wait_for_timeout(250), pg.fill('#bl_name', 'Spotify'), pg.fill('#bl_amt', '119')), '[data-act=billsave]', lambda st: [x['name'] for x in st.get('bills', [])].count('Spotify') == 1),
        ('Stats → Bills → Rent → Log it now', 'stats', lambda pg: (pg.tap('[data-act=statstab][data-t=bills]'), pg.wait_for_timeout(250), pg.tap('[data-act=billopen][data-id=b1]'), pg.wait_for_timeout(250)), '#pickerSheet [data-act=billlog]', None),
        ('Activity → range → Show', 'activity', lambda pg: (pg.tap('#app [data-act=actrange]'), pg.wait_for_timeout(250), pg.tap('[data-act=rangepick][data-v="3m"]')), '[data-act=rangeok]', None),
        ("What's new ✕", None, None, '#layer [data-act=wnok][aria-label=Close]', None),
      ]
      for gap in (90, 300):
        for tag, view, prep, sel, okf in cases:
          ex = {'bills': [{'id': 'b1', 'name': 'Rent', 'amount': 18000, 'bucket': 'household', 'day': 20, 'from': MB}]}
          if view is None: ex['seen121'] = False
          c, pg, S = phone(extra=ex)
          if view: pg.tap(f'nav.tabs [data-v={view}]'); pg.wait_for_timeout(300); prep(pg)
          else: pg.wait_for_timeout(2600)
          v0 = pg.evaluate("document.querySelector('nav.tabs .on') && document.querySelector('nav.tabs .on').dataset.v")
          pg.evaluate(REC); dtap(pg, sel, gap)
          acts = pg.evaluate('__acts'); lay = pg.evaluate("!!document.querySelector('#layer .overlay')"); v1 = pg.evaluate("document.querySelector('nav.tabs .on') && document.querySelector('nav.tabs .on').dataset.v")
          ok = not lay and v1 == v0 and not any(a in ('capture', 'tab', 'settings') for a in acts[1:]) and (okf is None or okf(setv(pg)))
          check(f'B062/B089 double tap ({gap} ms) on {tag}: does its job once, nothing opens or switches', ok, (acts, lay, v0, v1))
          c.close()

    # ---------- B109: Siri's "Set up the Google Sheet copy" opens the sheet steps, and they stay open on a redraw ----------
    if run('B109'):
      c, pg, S = phone(sheet=False)
      pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('#layer [data-act=setsec][data-s=siri]'); pg.wait_for_timeout(250)
      pg.click('#siriNeed [data-act=setsec]'); pg.wait_for_timeout(400)
      op = pg.evaluate("(()=>{const d=document.querySelector('#sheetBox');if(!d)return null;const r=d.getBoundingClientRect();return [d.open, r.top < innerHeight && r.bottom > 0]})()")
      check('B109 the Siri button opens the Google Sheet copy box, on screen', op == [True, True], op)
      pg.click('#layer [data-act=remind][data-m=weekly]'); pg.wait_for_timeout(300)
      check('B109 …and it stays open after choosing a reminder', pg.evaluate("document.querySelector('#sheetBox').open"))
      pg.click('#sheetBox summary'); pg.wait_for_timeout(150); pg.click('#layer [data-act=remind][data-m=daily]'); pg.wait_for_timeout(300)
      check('B109 …and closed when she folds it shut', not pg.evaluate("document.querySelector('#sheetBox').open"))
      c.close()

    # ---------- B111: with Travel unticked in setup, a flight offers "Add Travel", which puts Travel back after Personal ----------
    if run('B111'):
      c, pg, S = phone()
      nb = [x for x in pg.evaluate("XT.STARTER_BUCKETS(['Rahul'])") if x['id'] != 'travel']
      c.close()
      c, pg, S = phone(extra={'buckets': nb})
      say(pg, 'flight to goa 6000', save=False)
      btn = pg.locator('[data-act=addmissing]')
      check('B111 "flight to goa 6000" with no Travel bucket offers "Add Travel"', btn.count() == 1 and 'Add Travel' in btn.inner_text(), pg.inner_text('#layer')[:400])
      btn.click(); pg.wait_for_timeout(400)
      ids = [x['id'] for x in setv(pg)['buckets']]
      check('B111 …tapping it adds Travel right after Personal', ids[:2] == ['personal', 'travel'], ids)
      pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300); e = lastE(pg)
      check('B111 …and the flight is saved in Travel · Flights', (e['bucket'], e['sub']) == ('travel', 'Flights'), (e['bucket'], e['sub']))
      c.close()

    # ---------- B120: Activity draws the first screenfuls of a big list, and more on "Show more"; counts and Export keep everything ----------
    if run('B120'):
      YEAR = [{'id': f'y{i}', 'date': D(i // 8), 'type': 'expense', 'amount': 100 + i % 50, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': f'Snack {i}', 'note': '', 'raw': '', 'createdAt': i} for i in range(2400)]
      c, pg, S = phone(ents=YEAR)
      pg.click('nav.tabs [data-v=activity]'); pg.wait_for_timeout(300)
      t0 = time.time(); pg.fill('#actSearch', 's'); pg.wait_for_timeout(250); wait_for(pg, "document.querySelectorAll('#app .swipe[data-sw]').length > 0"); dt = time.time() - t0
      rows = pg.evaluate("document.querySelectorAll('#app .swipe[data-sw]').length")
      txt = pg.inner_text('#app')
      check('B120 the first letter of a search draws a first part of the 2,400 matches, not all of them', 0 < rows <= 400, (rows, round(dt, 2)))
      check('B120 …the summary still counts all 2,400', '2400 entries · all time' in txt.replace(',', ''), txt[:300])
      more = pg.locator('#app [data-act=actmore]')
      check('B120 …with a "Show more" button at the end', more.count() == 1, txt[-300:])
      if more.count():
        more.click(); pg.wait_for_timeout(300)
        r2 = pg.evaluate("document.querySelectorAll('#app .swipe[data-sw]').length")
        check('B120 …which draws more', r2 > rows, (rows, r2))
      pg.click('#app [data-act=export]'); pg.wait_for_timeout(250)
      check('B120 Export still offers all 2,400', '2400 entries' in pg.inner_text('#pickerSheet').replace(',', ''), pg.inner_text('#pickerSheet')[:200])
      pg.click('#pickerSheet', position={'x': 20, 'y': 20}); pg.wait_for_timeout(200)
      pg.fill('#actSearch', 'snack 7'); pg.wait_for_timeout(600)
      r3 = pg.evaluate("document.querySelectorAll('#app .swipe[data-sw]').length")
      check('B120 a narrower search shows all its matches with no Show more', r3 == len([i for i in range(2400) if 'snack 7' in f'snack {i}']) and pg.locator('#app [data-act=actmore]').count() == 0, r3)
      pg.fill('#actSearch', ''); pg.wait_for_timeout(600)
      r4 = pg.evaluate("document.querySelectorAll('#app .swipe[data-sw]').length")
      check('B120 this month (no search) is drawn in full', r4 == len([e for e in YEAR if e['date'][:7] == M]) or pg.locator('#app [data-act=actmore]').count() == 1, r4)
      c.close()

    # ---------- B121: a long PDF reuses one page canvas instead of keeping every page in memory ----------
    if run('B121'):
      import re as _re
      LOTS = [{'id': f'p{i}', 'date': D(i // 6), 'type': 'expense', 'amount': 100 + i % 50, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': f'Snack {i}', 'note': '', 'raw': '', 'createdAt': i} for i in range(1200)]
      c, pg, S = phone(ents=LOTS)
      pg.evaluate("(()=>{window.__cv=0;const ce=document.createElement.bind(document);document.createElement=(t,...a)=>{if(String(t).toLowerCase()==='canvas')window.__cv++;return ce(t,...a)}})()")
      pg.click('nav.tabs [data-v=activity]'); pg.wait_for_timeout(300); pg.fill('#actSearch', 'snack'); pg.wait_for_timeout(600)
      pg.click('#app [data-act=export]'); pg.wait_for_timeout(200)
      with pg.expect_download(timeout=60000) as dl: pg.click('[data-act=exppdf]')
      pdf = open(dl.value.path(), 'rb').read(); n = len(_re.findall(rb'/Type /Page ', pdf)); cv = pg.evaluate('window.__cv')
      xref = int(pdf[pdf.rindex(b'startxref') + 10:].split()[0])
      check('B121 a 1,200-entry PDF has many pages and a good index', n >= 20 and pdf[:8] == b'%PDF-1.4' and pdf[xref:xref + 4] == b'xref' and f'/Count {n} '.encode() in pdf, (n, pdf[:8]))
      check('B121 …made with one page canvas, not one per page', cv <= 2, (cv, n))
      c.close()

    # ---------- B090: What's new never opens behind an open sheet or over Activity/Stats when the sheet is slow ----------
    if run('B090'):
      held = []
      def slow(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'):
          if 'pull=1' in u: held.append(r); return
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      ctx = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata'); ctx.route('**/*', slow)
      pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(200)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': False, 'seen119past': True, 'buckets': nb, 'trips': [], 'sheetUrl': SHEET, 'scriptV': 120, 'scriptSeen': 1, 'lastBackup': int(NOW)}
      ENTS = [{'id': f'w{i}', 'date': D(i), 'type': 'expense', 'amount': 100, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': 'Tea', 'note': '', 'raw': '', 'createdAt': i} for i in range(3)]
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ENTS])
      pg.reload(); pg.wait_for_timeout(150)
      pg.click('nav.tabs [data-v=activity]'); pg.wait_for_timeout(150); pg.click('#app [data-act=export]'); pg.wait_for_timeout(2600)
      check("B090 What's new doesn't open under the open Export sheet", pg.locator('#layer .overlay').count() == 0 and pg.locator('#pickerSheet').count() == 1, pg.inner_text('#layer')[:100])
      pg.click('#pickerSheet', position={'x': 20, 'y': 20}); pg.wait_for_timeout(900)
      check("B090 …nor over Activity once the sheet closes", pg.locator('#layer .overlay').count() == 0 and pg.evaluate("document.querySelector('nav.tabs .on').dataset.v") == 'activity')
      pg.click('nav.tabs [data-v=home]')
      check("B090 …it shows back on Home (L335)", wait_for(pg, "document.querySelector('#layer').innerText.includes('Bills, remembered')", 2500))
      for r in held:
        try: r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}))
        except Exception: pass
      ctx.close()

    # ---------- B100: "Delete this trip…" counts loans apart from expenses ----------
    if run('B100'):
      jt = {'id': 't_jp', 'name': 'Japan · Oct', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'place': None, 'start': D(40), 'end': D(34), 'who': 'friends', 'group': ['Rahul', 'Priya'], 'planned': False}
      ents = [ent('j1', D(39), 672, 'travel', 'Ramen', trip='t_jp'), ent('j2', D(38), 1680, 'travel', 'Dinner', trip='t_jp', group='g1'), ent('j3', D(37), 1120, 'travel', 'Taxi', trip='t_jp', group='g2'),
              ent('j4', D(38), 1680, 'loans', 'Split: Rahul', typ='lent', person='Rahul', trip='t_jp', group='g1'), ent('j5', D(38), 1680, 'loans', 'Split: Priya', typ='lent', person='Priya', trip='t_jp', group='g1'),
              ent('j6', D(37), 1120, 'loans', 'Split: Rahul', typ='borrowed', person='Rahul', trip='t_jp', group='g2'), ent('h1', D(1), 500, 'personal', 'Lunch')]
      c, pg, S = phone(ents=ents, extra={'trips': [jt]})
      pg.click('nav.tabs [data-v=stats]'); pg.wait_for_timeout(250)
      pg.click('#app [data-act=tripopen][data-id="t_jp"]'); pg.wait_for_timeout(300)
      pg.click('#layer [data-act=tripdel]'); pg.wait_for_timeout(200)
      sh = pg.inner_text('#pickerSheet')
      check('B100 the delete sheet says "3 expenses and 3 loans", not "6 expenses"', '3 expenses and 3 loans' in sh and '6 expenses' not in sh, sh)
      pg.click('[data-act=tripdelall]'); pg.wait_for_timeout(200)
      sh = pg.inner_text('#pickerSheet')
      check('B100 …the red confirm names entries, listing the expenses first', 'Delete 6 entries for good?' in sh and 'Split' not in sh.split('and 3 more')[0], sh)
      pg.click('[data-act=tripdoall]'); pg.wait_for_timeout(250)
      left = [e['id'] for e in entv(pg)]
      check('B100 …and still deletes all 6', left == ['h1'], left)
      c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
