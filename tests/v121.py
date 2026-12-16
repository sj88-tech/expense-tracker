import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.21: Stats → Spending | Budgets | Bills, "at this rate", bills (added, said with Speak, logged, skipped, synced, backed up),
# Activity over a range of dates with Export, swipe back from the left edge, the settings gear on every tab, the floating bar.
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8797', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8797/'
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

    # 1. the bar floats, the gear is on every tab, Stats opens on Spending exactly as before
    c, pg, S = phone(ents=ENTS, extra={'bills': BILLS})
    nav = pg.evaluate("(()=>{const s=getComputedStyle(document.querySelector('nav.tabs'));return [s.borderTopLeftRadius,s.left,s.position]})()")
    check('the bottom bar floats (rounded, inset from the edges)', nav[0] == '30px' and nav[1] == '12px' and nav[2] == 'fixed', nav)
    gears = []
    for v in ['home', 'activity', 'stats', 'people']:
      tab(pg, v); gears.append(pg.locator('#app [data-act=settings]').count())
    check('Settings gear on Home, Activity, Stats and People', gears == [1, 1, 1, 1], gears)
    tab(pg, 'people'); pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200)
    check('…and it opens Settings', pg.evaluate("!!document.querySelector('#layer .overlay')") and 'Buckets, income' in pg.inner_text('#layer'))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(150)
    tab(pg, 'stats')
    check('Stats has Spending | Budgets | Bills, Spending first', pg.eval_on_selector_all('#statsTabs button', 'bs=>bs.map(b=>b.innerText.trim())') == ['Spending', 'Budgets', 'Bills'] and 'on' in pg.get_attribute('[data-act=statstab][data-t=spend]', 'class'))
    check('…Spending keeps Month/Year, the month and the donut', pg.locator('#app [data-act=speriod]').count() == 2 and pg.locator('#app .donut').count() == 1 and pg.locator('#app .mpill').count() == 1)
    check('a bill due today puts a dot on Bills', pg.locator('[data-t=bills] .tabdot').count() == 1)

    # 2. Budgets: no monthly budget yet
    pg.click('[data-act=statstab][data-t=budget]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#app')
    check('Budgets without a monthly budget: asks you to set one', 'Set a monthly budget' in txt and pg.locator('#app .gwrap').count() == 0, txt[:300])
    check('…and lists buckets with "+ Set budget"', pg.locator('#app [data-act=limit]').count() >= 3)
    pg.click('#app [data-act=limit][data-b=personal]'); pg.wait_for_timeout(150); pg.fill('#lim_amt', '10000'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(200)
    check('setting a bucket budget from Budgets works (same sheet as before)', setv(pg)['budgets'].get('personal') == 10000)
    pg.reload(); pg.wait_for_timeout(600); tab(pg, 'stats')
    check('Stats remembers the last tab (Budgets) after a reload', 'on' in (pg.get_attribute('[data-act=statstab][data-t=budget]', 'class') or ''))
    c.close()

    # 3. Budgets with a monthly budget: the half circle, bills to come, "at this rate"
    many = ENTS + [ent(10 + i, min(DAY, 1 + i), 900, 'personal', 'Cafe %d' % i) for i in range(6)]
    c, pg, S = phone(ents=many, extra={'monthBudget': {'amount': 40000, 'family': False, 'invest': False}, 'budgets': {'personal': 10000}, 'bills': BILLS})
    tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=budget]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#app')
    spent = 18000 + 850 + 2400 + 6 * 900
    check('the half circle shows what is left', pg.locator('#app .gwrap svg').count() == 1 and 'Left to spend' in txt.replace('LEFT TO SPEND', 'Left to spend') and f'{40000 - spent:,}' in txt, txt[:400])
    check('…and Netflix (due today) as a bill still to come', 'Bills to come' in txt and '₹649' in txt, txt[:400])
    pace = pg.evaluate("document.querySelector('#budMonth .paceline') && document.querySelector('#budMonth .paceline').innerText")
    check('an "at this rate" line under it', bool(pace) and (('rate' in pace) or ('On track' in pace) or ('only the' in pace) or ('Last day' in pace)), pace)
    check('a bucket card for Personal with its budget', 'Personal' in txt and '₹10,000' in txt)
    check('a chart of where the month is heading', pg.locator('#app svg[aria-label^="Spending this month"]').count() == 1)
    # Home: the hint line only when heading over
    tab(pg, 'home')
    check('Home keeps the monthly bar as before', 'left of your' in pg.inner_text('#app') or 'over your' in pg.inner_text('#app'))
    c.close()
    # heading over: big early spending on day >= 5
    if DAY >= 5:
      heavy = [ent(30 + i, 1 + i, 3000, 'personal', 'Shop %d' % i) for i in range(min(DAY, 5))]
      c, pg, S = phone(ents=heavy, extra={'monthBudget': {'amount': 20000, 'family': False, 'invest': False}})
      h = pg.inner_text('#app')
      tag = pg.evaluate("document.querySelector('#homeTag') && document.querySelector('#homeTag').innerText")
      check('Home: "Heading over" sits next to "Spent this month", no per-day number', tag in ('Heading over', 'Over budget') and 'a day' not in h and pg.locator('#topCard .between #homeTag').count() == 1, (tag, h[:600]))
      if pg.locator('#app [data-act=gobudgets]').count():
        pg.click('#app [data-act=gobudgets]'); pg.wait_for_timeout(200)
        check('…tapping it opens Budgets', 'on' in (pg.get_attribute('[data-act=statstab][data-t=budget]', 'class') or ''))
      c.close()

    # 3b. Home, tidied: top card tiles, clear budget words, Needs you, grey bars
    hents = [ent(40, 1, 1000, 'personal', 'Lunch'), ent(41, 1, 3000, 'travel', 'Cab'), ent(42, 1, 1000, 'gifts', 'Gift'), ent(43, 1, 50000, 'salary', 'Salary', typ='income'),
             ent(44, 1, 5000, 'investments', 'SIP', typ='investment'), ent(45, 1, 1200, 'people', 'Lent Kabir', typ='lent', person='Kabir')]
    c, pg, S = phone(ents=hents, extra={'monthBudget': {'amount': 55000, 'family': False, 'invest': False}, 'budgets': {'personal': 10000}})
    tiles = pg.evaluate("[...document.querySelectorAll('#topCard .htile .l')].map(x=>x.innerText.trim())")
    net = pg.inner_text('#netTile') if pg.locator('#netTile').count() else ''
    check('top card: Earned · Owed to you · Net balance · Invested tiles (1.23), two by two', tiles == ['Earned', 'Owed to you', 'Net balance', 'Invested'] and 'repeat(2' in (pg.evaluate("document.querySelector('#topCard .htiles').style.gridTemplateColumns") or ''), tiles)
    check('…Net balance takes off investments even when the budget leaves them out (1.23), and says so', '₹40,000' in net and 'earned − spent − invested' in net, net)
    bl = pg.inner_text('#homeBudget') if pg.locator('#homeBudget').count() else ''
    check('budget line says what the numbers are', 'left of your ₹55,000 budget' in bl and ('days left' in bl.replace('day left', 'days left') or 'Last day' in bl), bl)
    check('the old Earned line and per-day hint are gone', pg.locator('#topCard .minilink').count() == 0 and 'a day' not in pg.inner_text('#topCard'))
    pg.click('#homeBudget'); pg.wait_for_timeout(250)
    check('tapping the budget bar opens Stats › Budgets', 'on' in (pg.get_attribute('[data-act=statstab][data-t=budget]', 'class') or '') and pg.locator('#app .gwrap').count() == 1)
    tab(pg, 'home')
    row = lambda bid: pg.inner_text(f'#app .brow[data-b={bid}]') if pg.locator(f'#app .brow[data-b={bid}]').count() else ''
    tr = row('travel')
    check('no-budget bucket: amount up top, "% of your spending" and "+ Set budget" underneath', '₹3,000' in tr.split('\n')[0] + tr and '60% of your spending' in tr and pg.locator('#app .brow[data-b=travel] .between.small .addlim').count() == 1, tr)
    gb = pg.evaluate("getComputedStyle(document.querySelector('#app .brow[data-b=travel] .bar i')).width === getComputedStyle(document.querySelector('#app .brow[data-b=travel] .bar')).width")
    check('…with a full grey bar', gb and '3A3D42' in (pg.get_attribute('#app .brow[data-b=travel] .bar i', 'style') or '').upper())
    check('budget buckets keep their coloured bar and "left"', 'left' in row('personal') and '₹10,000' in row('personal'))
    check('nothing needs you: no "Needs you" heading', pg.locator('#needsYou').count() == 0)
    c.close()
    # investments counted, nobody owes, no salary
    c, pg, S = phone(ents=hents[:5], extra={'monthBudget': {'amount': 55000, 'family': False, 'invest': True}})
    tiles = pg.evaluate("[...document.querySelectorAll('#topCard .htile .l')].map(x=>x.innerText.trim())")
    net = pg.inner_text('#netTile') if pg.locator('#netTile').count() else ''
    cols = pg.evaluate("document.querySelector('#topCard .htiles') && document.querySelector('#topCard .htiles').style.gridTemplateColumns")
    check('nobody owes you: that tile goes; Earned · Net balance · Invested, two by two', tiles == ['Earned', 'Net balance', 'Invested'] and 'repeat(2' in (cols or ''), (tiles, cols))
    check('investments counted: Net balance takes them off and says so', '₹40,000' in net and 'earned − spent − invested' in net, net)
    bl = pg.inner_text('#homeBudget')
    check('…and the budget line is one short line; investments show in blue on the bar (1.23.1)', bl.startswith('₹45,000 left of your ₹55,000 budget') and 'counted' not in bl and 'invested' not in bl and pg.locator('#homeBudget .invbar').count() == 1, bl)
    c.close()
    c, pg, S = phone(ents=hents[:3], extra={'monthBudget': {'amount': 55000, 'family': False, 'invest': False}})
    check('no income and nobody owes: one quiet line instead of tiles', pg.locator('#noIncome').count() == 1 and pg.locator('#topCard .htile').count() == 0 and pg.locator('#netTile').count() == 0)
    c.close()
    c, pg, S = phone(ents=[hents[0], hents[5]])
    t2 = pg.evaluate("[...document.querySelectorAll('#topCard .htile')].map(x=>x.innerText)")
    check('no income but someone owes: Earned "—" and Owed to you, no Net balance', len(t2) == 2 and '—' in t2[0] and 'nothing logged yet' in t2[0] and '₹1,200' in t2[1], t2)
    check('no monthly budget: no status tag, "Set a monthly budget" still there', pg.locator('#homeTag').count() == 0 and 'Set a monthly budget' in pg.inner_text('#topCard'))
    c.close()

    # 4. Bills on Home: Log it, Undo, Not this month
    c, pg, S = phone(ents=ENTS, extra={'bills': BILLS})
    check('Home shows the due bill with Netflix under "Needs you", right below the top card', pg.locator('#needsYou #billsDue').count() == 1 and 'Netflix' in pg.inner_text('#billsDue')
          and pg.evaluate("document.querySelector('#topCard').nextElementSibling === document.querySelector('#needsYou')"))
    n0 = len(S['posts'])
    pg.click('#billsDue [data-act=billlog][data-id=bnet]'); pg.wait_for_timeout(400)
    e = [x for x in entv(pg) if x.get('billId') == 'bnet']
    check('Log it adds an ordinary entry for this month, linked to the bill', len(e) == 1 and e[0]['id'] == f'bill_bnet_{M}' and e[0]['amount'] == 649 and e[0]['bucket'] == 'personal' and e[0]['date'] == D(DAY), e)
    check('…the card goes away', pg.locator('#billsDue').count() == 0)
    sent = lambda: any(any(o.get('id') == f'bill_bnet_{M}' for o in (x.get('ops') or [])) for x in S['posts'])
    for _ in range(30):
      if sent(): break
      pg.wait_for_timeout(100)
    check('…and it is sent to the sheet', sent())
    pg.click('#toast [data-act=undo]') if pg.locator('#toast [data-act=undo]').is_visible() else None; pg.wait_for_timeout(300)
    check('Undo takes it back and the bill is due again', not [x for x in entv(pg) if x.get('billId') == 'bnet'] and pg.locator('#billsDue').count() == 1)
    # 1.22 (the owner's call): the Home card has no "Not this month"; skipping is on the bill's own screen
    check('Home\'s bill card has no skip button', pg.locator('#billsDue [data-act=billskip]').count() == 0 and pg.locator('#billsDue [data-act=nyx]').count() >= 1)
    tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=bills]'); pg.wait_for_timeout(200)
    pg.click('#app [data-act=billopen][data-id=bnet]'); pg.wait_for_timeout(300)
    pg.click('#pickerSheet [data-act=billskip]'); pg.wait_for_timeout(300)
    check('Skip this month on the bill\'s screen skips it (kept, synced with the setup)', M in setv(pg).get('billSkips', {}).get('bnet', []))
    pg.evaluate("document.querySelector('#pickerSheet') && document.querySelector('#pickerSheet').remove()"); pg.wait_for_timeout(200)
    tab(pg, 'home'); check('…and it leaves Home', pg.locator('#billsDue').count() == 0)
    tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=bills]'); pg.wait_for_timeout(200)
    check('after skipping, no dot on Bills', pg.locator('[data-t=bills] .tabdot').count() == 0)
    pg.click('[data-act=billseg][data-s=paid]'); pg.wait_for_timeout(150)
    lg = pg.inner_text('#app')
    check('Logged shows Rent (logged) and Netflix (skipped)', 'Rent' in lg and 'Logged' in lg and 'Netflix' in lg and 'Skipped' in lg, lg[:500])
    pg.click('[data-act=billseg][data-s=up]'); pg.wait_for_timeout(150)
    check('Car insurance (yearly, from next month on) shows under Later', 'later' in pg.inner_text('#app').lower() and 'Car insurance' in pg.inner_text('#app'))

    # 5. add, edit and delete a bill
    pg.click('[data-act=billadd]'); pg.wait_for_timeout(200)
    pg.click('[data-act=billsave]'); pg.wait_for_timeout(100)
    check('a bill needs a name', pg.locator('.errline').count() == 1 and 'name' in pg.inner_text('.errline'))
    pg.fill('#bl_name', 'Broadband'); pg.fill('#bl_amt', '1,499'); pg.select_option('#bl_bucket', 'household'); pg.select_option('#bl_day', str(min(28, DAY + 2) if DAY < 27 else 1))
    pg.click('#bl_about'); pg.click('[data-act=billsave]'); pg.wait_for_timeout(300)
    bb = [x for x in setv(pg)['bills'] if x['name'] == 'Broadband']
    check('+ Add a bill saves it (amount, bucket, day, "amount changes")', len(bb) == 1 and bb[0]['amount'] == 1499 and bb[0]['bucket'] == 'household' and bb[0]['about'] is True and not bb[0]['auto'], bb)
    sentb = lambda: any((x.get('ctx') or {}).get('bills') and any(y['name'] == 'Broadband' for y in x['ctx']['bills']) for x in S['posts'])
    for _ in range(30):
      if sentb(): break
      pg.wait_for_timeout(100)
    check('…and sends your bills to the sheet with your setup', sentb(), [list((x.get('ctx') or {}).keys()) for x in S['posts']][-3:])
    pg.click(f"[data-act=billopen][data-id={bb[0]['id']}]"); pg.wait_for_timeout(200)
    pg.fill('#bl_amt', '1599'); pg.click('[data-act=billsave]'); pg.wait_for_timeout(200)
    check('editing a bill changes it, nothing else', [x['amount'] for x in setv(pg)['bills'] if x['name'] == 'Broadband'] == [1599] and len(setv(pg)['bills']) == 4)
    pg.click(f"[data-act=billopen][data-id={bb[0]['id']}]"); pg.wait_for_timeout(200); pg.click('[data-act=billdel]'); pg.wait_for_timeout(250)
    check('Delete removes the bill', not [x for x in setv(pg)['bills'] if x['name'] == 'Broadband'])
    pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(250)
    check('…and Undo brings it back', [x['amount'] for x in setv(pg)['bills'] if x['name'] == 'Broadband'] == [1599])
    c.close()

    # 6. "Log it for me" logs on the day, once, and tells you
    c, pg, S = phone(ents=[], extra={'bills': [bill('bsip', 'SIP', 5000, 'investments', DAY, type='investment', auto=True)]})
    wait_for(pg, "JSON.parse(localStorage.xt_entries).length > 0", 4000)
    e = entv(pg)
    check('a "Log it for me" bill is logged at launch on its day', len(e) == 1 and e[0]['type'] == 'investment' and e[0]['billId'] == 'bsip', e)
    pg.reload(); pg.wait_for_timeout(1200)
    check('…only once', len(entv(pg)) == 1)
    c.close()

    # 7. say it with Speak
    c, pg, S = phone(ents=[], extra={})
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    pg.fill('#say', 'Netflix 649 every month'); pg.wait_for_timeout(1300)
    q = pg.inner_text('#quickPreview')
    check('Speak: "Netflix 649 every month" offers to add it to your bills', 'Add it to your bills?' in q and 'every month on the' in q, q[:300])
    check('…and the title is just "Netflix"', '\nNetflix\n' in q or 'Netflix every' not in q, q[:300])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    st = setv(pg); e = entv(pg)
    check('…saving adds the entry and the bill, linked', len(st.get('bills') or []) == 1 and st['bills'][0]['name'] == 'Netflix' and st['bills'][0]['day'] == DAY and e[0]['billId'] == st['bills'][0]['id'], (st.get('bills'), e))
    closeL(pg)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    pg.fill('#say', 'rent 18000 on the 1st of every month'); pg.wait_for_timeout(1300)
    pg.click('[data-act=billask][data-v="0"]'); pg.wait_for_timeout(150)
    check('"Just log this one" is there and can be picked', 'on' in pg.get_attribute('[data-act=billask][data-v="0"]', 'class'))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    check('…then only the entry is saved, no bill', len(setv(pg)['bills']) == 1 and any(x['title'] == 'Rent' and not x.get('billId') for x in entv(pg)))
    closeL(pg)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    pg.fill('#say', 'gym 2500 har mahine'); pg.wait_for_timeout(1300); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('Hinglish "har mahine" works too', any(x['name'] == 'Gym' for x in setv(pg)['bills']))
    if pg.locator('#toast [data-act=undo]').is_visible():
      pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(300)
      check('Undo removes both the entry and the bill it added', not any(x['name'] == 'Gym' for x in setv(pg)['bills']) and not any(x['title'] == 'Gym' for x in entv(pg)))
    closeL(pg)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    pg.fill('#say', 'swiggy 450'); pg.wait_for_timeout(1300)
    check('an ordinary note asks nothing about bills', 'bills' not in pg.inner_text('#quickPreview'))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(150)
    # saying an existing bill again marks this month's payment
    st = setv(pg); st['bills'][0]['start'] = M; pg.evaluate("s=>{localStorage.xt_settings=JSON.stringify(s)}", st)
    pg.evaluate("localStorage.xt_entries='[]'"); pg.reload(); pg.wait_for_timeout(600)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    pg.fill('#say', 'Netflix 649 every month'); pg.wait_for_timeout(1300)
    check('saying a bill you already have asks "This month\'s Netflix?"', 'This month’s Netflix?' in pg.inner_text('#quickPreview'))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('…and links the entry, no second bill', len([x for x in setv(pg)['bills'] if x['name'] == 'Netflix']) == 1 and entv(pg)[0].get('billId') == st['bills'][0]['id'])
    c.close()

    # 8. another phone's bills come with the setup; backups keep them
    other = {'setupAt': int(NOW) + 5000, 'bills': [bill('bwifi', 'Wifi', 999, 'household', 10)], 'billSkips': {'bwifi': [M]}, 'budgets': {}, 'monthBudget': None}
    c, pg, S = phone(ents=[ent(1, 1, 100, 'personal', 'Tea')], extra={'setupAt': int(NOW)}, pull={'ctx': other})
    ok = wait_for(pg, "(JSON.parse(localStorage.xt_settings).bills||[]).some(b=>b.name==='Wifi')")
    check('bills added on another phone arrive with the setup (and its skips)', ok and setv(pg).get('billSkips', {}).get('bwifi') == [M])
    with pg.expect_download() as dl:
      pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(200); pg.click('[data-act=backup]')
    bk = json.loads(open(dl.value.path(), encoding='utf-8').read())
    check('the backup file has your bills', any(x['name'] == 'Wifi' for x in bk['settings'].get('bills', [])))
    c.close()
    c, pg, S = phone(ents=[ent(9, 1, 100, 'personal', 'Tea')], extra={}, sheet=False)
    f = os.path.join(os.environ.get('TEMP', '.'), 'sterling_v121_backup.json'); open(f, 'w', encoding='utf-8').write(json.dumps(bk))
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(200)
    pg.set_input_files('#restore', f); pg.wait_for_timeout(700)
    check('restoring a backup brings back bills you didn\'t have', any(x['name'] == 'Wifi' for x in setv(pg).get('bills') or []), setv(pg).get('bills'))
    c.close()

    # 9. Activity: dates and Export
    old = {'id': 'old1', 'date': (T.replace(day=1) - datetime.timedelta(days=20)).isoformat(), 'type': 'expense', 'amount': 500, 'currency': 'INR', 'bucket': 'personal', 'title': '=HYPERLINK("x")', 'note': 'a, "b"', 'createdAt': 1}
    older = {'id': 'old2', 'date': (T.replace(day=1) - datetime.timedelta(days=200)).isoformat(), 'type': 'income', 'amount': 9000, 'currency': 'INR', 'bucket': 'income', 'sub': 'Salary', 'title': 'Salary', 'createdAt': 1}
    c, pg, S = phone(ents=ENTS + [old, older])
    tab(pg, 'activity')
    check('Activity still opens on this month', pg.locator('#app .mpill').count() == 1 and '3 entries' in pg.inner_text('#actSum'), pg.inner_text('#actSum') if pg.locator('#actSum').count() else '')
    pg.click('#app [data-act=actrange]'); pg.wait_for_timeout(150); pg.click('[data-act=rangepick][data-v="3m"]'); pg.click('[data-act=rangeok]'); pg.wait_for_timeout(250)
    check('Last 3 months: the older entry shows, the 7-month-old one doesn\'t', '4 entries' in pg.inner_text('#actSum') and 'Last 3 months' in pg.inner_text('#app'), pg.inner_text('#actSum'))
    pg.click('[data-act=export]'); pg.wait_for_timeout(150)
    with pg.expect_download() as dl: pg.click('[data-act=expcsv]')
    csv = open(dl.value.path(), encoding='utf-8-sig', newline='').read(); lines = csv.strip().split('\r\n')
    check('Export makes a spreadsheet of exactly what is shown', dl.value.suggested_filename == 'Sterling Last 3 months.csv' and len(lines) == 5 and lines[0].startswith('Date,Type,Bucket'), lines[:2])
    check('…text that looks like a formula is made safe, commas and quotes kept', '\'=HYPERLINK' in csv and '"a, ""b"""' in csv, csv[:300])
    check('…spending is minus, in home money', ',-18000,INR' in csv)
    pg.click('#app [data-act=actrange]'); pg.wait_for_timeout(150); pg.click('[data-act=rangepick][data-v=custom]')
    pg.fill('#rg_from', older['date']); pg.fill('#rg_to', older['date']); pg.click('[data-act=rangeok]'); pg.wait_for_timeout(250)
    check('Pick dates: one day long ago', '1 entry' in pg.inner_text('#actSum') and 'Salary' in pg.inner_text('#app'))
    pg.click('#app [data-act=actrangex]'); pg.wait_for_timeout(200)
    check('✕ goes back to one month', pg.locator('#app .mpill').count() == 1 and '3 entries' in pg.inner_text('#actSum'))
    pg.click('#app [data-act=filter][data-f=spend]'); pg.wait_for_timeout(150)
    pg.click('[data-act=export]'); pg.wait_for_timeout(150)
    with pg.expect_download() as dl: pg.click('[data-act=expcsv]')
    check('Export follows the type chips too', len(open(dl.value.path(), encoding='utf-8-sig', newline='').read().strip().split('\r\n')) == 4)
    # the PDF summary
    pg.click('[data-act=export]'); pg.wait_for_timeout(150)
    check('Export offers a PDF summary and a spreadsheet', pg.locator('#pickerSheet [data-act=exppdf]').count() == 1 and pg.locator('#pickerSheet [data-act=expcsv]').count() == 1)
    with pg.expect_download(timeout=30000) as dl: pg.click('[data-act=exppdf]')
    pdf = open(dl.value.path(), 'rb').read()
    import re as _re
    check('PDF summary: a real PDF named after what is shown', dl.value.suggested_filename == f"Sterling {pg.evaluate('document.querySelector(\'#app .mpill .mid\').innerText')}.pdf" and pdf[:8] == b'%PDF-1.4' and pdf.rstrip().endswith(b'%%EOF'), dl.value.suggested_filename)
    xref = int(pdf[pdf.rindex(b'startxref') + 10:].split()[0])
    check('…its page index points at the right place', pdf[xref:xref + 4] == b'xref' and len(_re.findall(rb'/Type /Page ', pdf)) >= 1)
    c.close()
    # many entries make several pages
    lots = [ent(200 + i, 1 + i % max(1, DAY), 100 + i, 'personal', 'Thing %d' % i) for i in range(120)]
    c, pg, S = phone(ents=lots); tab(pg, 'activity')
    pg.click('[data-act=export]'); pg.wait_for_timeout(150)
    with pg.expect_download(timeout=30000) as dl: pg.click('[data-act=exppdf]')
    pdf = open(dl.value.path(), 'rb').read()
    check('…120 entries make several pages', len(_re.findall(rb'/Type /Page ', pdf)) >= 3, len(_re.findall(rb'/Type /Page ', pdf)))
    c.close()

    # What's new doesn't wait for a slow sheet (at most about 1.5 s), and shows later on Home if something was open
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata')
    held = []
    def router2(r):
      u = r.request.url
      if u.startswith('https://script.google.com/'):
        if 'pull=1' in u: held.append(r); return  # the sheet is slow: no answer yet
        return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}))
      return r.continue_() if u.startswith('http://localhost') else r.abort()
    ctx.route('**/*', router2); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(200)
    nb = pg.evaluate('XT.STARTER_BUCKETS([])')
    ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen119past': True, 'buckets': nb, 'trips': [], 'sheetUrl': SHEET, 'scriptV': 120, 'scriptSeen': 1, 'lastBackup': int(NOW)}
    pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ENTS])
    pg.reload(); t0 = time.time()
    shown = wait_for(pg, "!!(document.querySelector('#layer .overlay') && document.querySelector('#layer').innerText.includes('Bills, remembered'))", 3500)
    check('What\'s new 1.21 shows within about 2 s while the sheet still hasn\'t answered', shown and time.time() - t0 < 3.3 and len(held) >= 1, (round(time.time() - t0, 1), len(held)))
    pg.click('[data-act=wnok]'); pg.wait_for_timeout(200)
    check('…and once seen, it stays away', setv(pg).get('seen121') is True)
    # something open at launch: it waits, then shows back on Home
    st = setv(pg); st['seen121'] = False; pg.evaluate("s=>{localStorage.xt_settings=JSON.stringify(s)}", st)
    pg.reload(); pg.wait_for_timeout(150); pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(2600)
    check('…not on top of Speak', pg.locator('#say').count() == 1 and 'Bills, remembered' not in pg.inner_text('#layer'))
    pg.click('#layer [data-act=close]')
    check('…but back on Home it shows', wait_for(pg, "document.querySelector('#layer').innerText.includes('Bills, remembered')", 2500))
    for r in held:
      try: r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}))
      except Exception: pass
    ctx.close()

    # What's new for 1.21: Aryan's thanks on top; a phone that missed 1.20 (and so 1.21 and 1.22) also gets Siri and the optional sheet update (with Skip)
    wnTxt = lambda pg: pg.inner_text('#layer') if pg.locator('#layer .overlay').count() else ''
    c, pg, S = phone(extra={'seen121': False}); ok = wait_for(pg, "!!document.querySelector('#layer .overlay')", 4000); t = wnTxt(pg)
    check('What\'s new 1.21: thanks Aryan on top, then the 5 new lines', ok and t.index('Thank you, Aryan') < t.index('A tidier Home') and all(x in t for x in ['Budgets that look ahead', 'Bills, remembered', 'Any dates, as a PDF', 'Swipe back']), t[:400])
    check('…up to date: no "Also new" part and no sheet card', pg.locator('#wnMissed').count() == 0 and 'Say it to Siri' not in t and pg.locator('#wnScript').count() == 0)
    c.close()
    c, pg, S = phone(extra={'seen122': False, 'seen121': False, 'seen120': False, 'scriptV': 119}, pull={'v': 119}); ok = wait_for(pg, "!!document.querySelector('#layer .overlay')", 4000); t = wnTxt(pg)
    check('missed 1.20: Siri under "Also new since you last opened Sterling", after the 1.21 lines', ok and pg.locator('#wnMissed').count() == 1 and t.index('Swipe back') < t.index('Say it to Siri') and 'Japan, Thailand' in t, t[:700])
    check('…with the optional sheet update card: Show me how and Skip', pg.locator('#wnScript [data-act=scripthelp]').count() == 1 and pg.locator('#wnScript [data-act=wnskip]').count() == 1 and 'Siri' in pg.inner_text('#wnScript'))
    pg.click('#wnScript [data-act=wnskip]'); pg.wait_for_timeout(150)
    check('…Skip just hides the card', pg.locator('#wnScript').count() == 0 and pg.locator('#layer .overlay').count() == 1)
    pg.click('#layer [data-act=wnok]'); pg.wait_for_timeout(200)
    st = setv(pg)
    check('…Got it marks 1.20 and 1.21 as seen', st.get('seen121') is True and st.get('seen120') is True)
    c.close()

    # 10. swipe back from the left edge
    c, pg, S = phone(ents=ENTS)
    has_touch = pg.evaluate("typeof Touch === 'function'")
    def swipe(pg, x0, x1, steps=8):
      return pg.evaluate("""([x0,x1,n])=>{const el=document.elementFromPoint(x0+1,400)||document.body;const mk=x=>new Touch({identifier:1,target:el,clientX:x,clientY:400});
        el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,cancelable:true,touches:[mk(x0)],changedTouches:[mk(x0)]}));
        for(let i=1;i<=n;i++){const x=x0+(x1-x0)*i/n;el.dispatchEvent(new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches:[mk(x)],changedTouches:[mk(x)]}));}
        el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,cancelable:true,touches:[],changedTouches:[mk(x1)]}));return true}""", [x0, x1, steps])
    if has_touch:
      pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(200)
      swipe(pg, 4, 34); pg.wait_for_timeout(450)
      check('a short swipe from the edge springs back', 'Buckets' in pg.inner_text('#layer h1'), pg.inner_text('#layer h1'))
      swipe(pg, 4, 260); pg.wait_for_timeout(450)
      check('a long swipe goes back one step (Buckets → Settings)', pg.inner_text('#layer h1').strip() == 'Settings', pg.inner_text('#layer h1'))
      swipe(pg, 4, 260); pg.wait_for_timeout(450)
      check('…and again closes Settings', pg.locator('#layer .overlay').count() == 0)
      pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200); pg.fill('#say', 'chai 40'); pg.wait_for_timeout(600)
      swipe(pg, 4, 300); pg.wait_for_timeout(450)
      check('swiping never closes Speak (your words stay)', pg.locator('#say').count() == 1 and pg.input_value('#say') == 'chai 40')
      pg.click('#layer [data-act=close]'); pg.wait_for_timeout(150)
      swipe(pg, 100, 300); pg.wait_for_timeout(300)
      check('a swipe that doesn\'t start at the edge does nothing on Home', pg.locator('#layer .overlay').count() == 0 and pg.locator('#app').count() == 1)
    else:
      print('skip', 'swipe back (this browser has no Touch events here)')
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
