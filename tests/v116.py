import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
sys.stdout.reconfigure(encoding='utf-8')
# 1.16: tappable-looking controls, trips you can open / rename / delete, type chips that wrap, friendly dates,
# "forget learned words" asks first, and two phones staying in sync through one sheet (edits, deletes, buckets, budgets).
import subprocess, time, json
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok):
  print(('ok  ' if ok else 'FAIL'), name)
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
URL = 'https://script.google.com/macros/s/TEST116/exec'

# a pretend sheet that behaves like Code.gs: rows by id, ctx stored whole, buckets stored on their own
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
  return r.continue_() if u.startswith('http://localhost') else r.abort()

def open_settings(pg):
  pg.locator('[data-act=tab][data-v=home]').last.click(); pg.wait_for_timeout(100); pg.click('#app [data-act=settings]'); pg.wait_for_timeout(100)
def E(i, date, t, a, b, s, title, **k):
  d = {'id': i, 'date': date, 'type': t, 'amount': a, 'currency': 'INR', 'bucket': b, 'sub': s, 'title': title, 'createdAt': 1700000000000}; d.update(k); return d
ENTRIES = [E('e1', '2026-12-12', 'expense', 450, 'personal', 'Food', 'Swiggy dinner'),
           E('e2', '2026-12-11', 'expense', 2400, 'household', 'Grocery', 'DMart groceries'),
           E('e3', '2026-12-08', 'lent', 2000, 'loans', None, 'Lent to Rahul', person='Rahul'),
           E('j1', '2026-12-01', 'expense', 8400, 'personal', 'Trips', 'Ramen and train', trip='t_jp'),
           E('j2', '2026-12-02', 'expense', 1600, 'personal', 'Food', 'Sushi', trip='t_jp')]
JP = {'id': 't_jp', 'name': 'Japan · Dec 2026', 'country': 'Japan', 'currency': 'JPY', 'start': '2026-12-01', 'end': '2026-12-02'}
SEED = "([e,s])=>{localStorage.clear();s.buckets=s.buckets||XT.DEFAULT_BUCKETS;localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone():
      c = b.new_context(viewport={'width': 390, 'height': 844}); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs

    # ================= UI =================
    c, pg, errs = phone()
    pg.clock.set_fixed_time('2026-12-13T10:00:00')
    pg.goto('http://localhost:8765/')
    pg.evaluate(SEED, [ENTRIES, {'setupDone': True, 'setupChecked': True, 'name': 'Swatilakshmi', 'trips': [JP], 'unbacked': [], 'rateDate': '2026-12-13', 'usdRate': 92}])
    pg.evaluate("()=>{localStorage.xt_learn=JSON.stringify({zorvela:{b:'personal',s:'Food',n:3,at:1}})}")
    pg.reload(); pg.wait_for_timeout(500)
    # 1B
    check('1B dotted track + small blue link when no monthly budget', pg.locator('#app .ghostbar').count() == 1 and pg.is_visible('#app .minilink >> text=Set a monthly budget'))
    pg.click('#app .minilink'); pg.wait_for_timeout(100)
    check('1B link opens the monthly budget sheet', pg.is_visible('#mb_amt')); pg.click('[data-act=closepicker]')
    # 2, 3, 4
    check('2 Budgets and See all are blue links with arrows', pg.locator('#app .slink').count() == 2 and pg.locator('#app .slink svg').count() == 2)
    check('3 Owed to you is an outlined tag with an arrow', pg.locator('#app .owedpill svg').count() == 1)
    check('4 long name wraps instead of being cut', pg.evaluate("getComputedStyle(document.querySelector('#app h1')).whiteSpace") == 'normal' and 'Swatilakshmi' in pg.inner_text('#app h1'))
    # 5
    pg.click('#app [data-act=capture][data-m=speak]'); pg.fill('#say', 'swiggy 450'); pg.wait_for_timeout(900)
    check('5 “Counts as spending” is a plain label, not a pill', pg.locator('#quickPreview .typeword').count() == 1 and pg.locator('#quickPreview .pill:has-text("Counts as spending")').count() == 0)
    pg.click('[data-act=quickedit]'); pg.wait_for_timeout(150)
    # 6A
    check('6A all 8 type chips visible (they wrap)', pg.evaluate("getComputedStyle(document.querySelector('.overlay .types')).flexWrap") == 'wrap' and all(pg.locator(f'.overlay .types button >> text={t}').is_visible() for t in ['Borrowed', 'Paid back', 'Invested', 'Refund']))
    check('6A date reads “Today”', pg.inner_text('#f_dateLbl') == 'Today')
    pg.fill('#f_date', '2026-12-05'); pg.dispatch_event('#f_date', 'change'); pg.wait_for_timeout(50)
    check('6A picking a date updates the label', pg.inner_text('#f_dateLbl') == 'Sat, 5 Dec')
    pg.evaluate("()=>{}"); pg.reload(); pg.wait_for_timeout(300)
    # 7
    pg.click('[data-act=tab][data-v=stats] >> nth=-1'); pg.wait_for_timeout(150)
    check('7 bucket rows have arrows and the hint is gone', pg.locator('.legend button svg').count() >= 2 and 'Tap a bucket to see' not in pg.inner_text('#app'))
    pg.click('#app [data-act=tripopen][data-id=t_jp]'); pg.wait_for_timeout(100)
    check('7 a trip in Stats opens', pg.is_visible('#pickerSheet >> text=See its expenses') and '₹10,000' in pg.inner_text('#pickerSheet'))
    # 8: see its expenses
    pg.click('#pickerSheet [data-act=tripsee]'); pg.wait_for_timeout(150)
    act = pg.inner_text('#app')
    check('8 “See its expenses” filters Activity to the trip', 'Ramen and train' in act and 'Sushi' in act and 'Swiggy dinner' not in act and '2 entries · ₹10,000' in act)
    pg.click('#app [data-act=tripclear]'); pg.wait_for_timeout(100)
    check('8 ✕ clears the trip filter', 'Swiggy dinner' in pg.inner_text('#app'))
    # 8: rename, from Settings › Money & travel
    open_settings(pg); pg.click('.overlay [data-act=setsec][data-s=money]'); pg.wait_for_timeout(100)
    check('10 rates read “Rates from today”', 'Rates from today' in pg.inner_text('.overlay'))
    pg.click('.overlay [data-act=tripopen][data-id=t_jp]'); pg.click('#pickerSheet [data-act=triprename]'); pg.fill('#tripName', 'Tokyo test'); pg.click('[data-act=tripnamesave]'); pg.wait_for_timeout(100)
    check('8 rename', pg.evaluate("__ledger.settings.trips[0].name") == 'Tokyo test' and 'Tokyo test' in pg.inner_text('.overlay'))
    # 8: delete, keep expenses, then Undo
    pg.click('#pickerSheet [data-act=tripdel]'); pg.wait_for_timeout(100)
    sh = pg.inner_text('#pickerSheet')
    check('8 delete asks with two choices, keep first', 'keep its expenses' in sh and 'Delete the trip and its 2 expenses' in sh and sh.index('keep its expenses') < sh.index('and its 2 expenses'))
    pg.click('[data-act=tripdokeep]'); pg.wait_for_timeout(150)
    ents = pg.evaluate('__ledger.entries')
    check('8 keep: trip gone, expenses kept and untagged', not pg.evaluate('__ledger.settings.trips').__len__() and len(ents) == 5 and not any(e.get('trip') for e in ents))
    check('8 keep: still in Money & travel', pg.is_visible('.overlay >> text=Money & travel') or pg.is_visible('.overlay h1:has-text("Money")'))
    pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(150)
    check('8 Undo brings the trip and its tags back', len(pg.evaluate('__ledger.settings.trips')) == 1 and sum(1 for e in pg.evaluate('__ledger.entries') if e.get('trip') == 't_jp') == 2)
    # 8: delete with expenses, second confirmation, then Undo
    open_settings(pg) if not pg.is_visible('.overlay') else None
    if not pg.is_visible('.overlay [data-act=tripopen]'): pg.click('.overlay [data-act=setsec][data-s=money]')
    pg.click('.overlay [data-act=tripopen][data-id=t_jp]'); pg.click('#pickerSheet [data-act=tripdel]'); pg.click('[data-act=tripdelall]'); pg.wait_for_timeout(100)
    check('8 second, red confirmation lists what goes', 'Delete 2 expenses for good?' in pg.inner_text('#pickerSheet') and 'Ramen and train' in pg.inner_text('#pickerSheet'))
    pg.click('[data-act=tripdoall]'); pg.wait_for_timeout(150)
    check('8 delete all: trip and its 2 expenses gone', len(pg.evaluate('__ledger.entries')) == 3 and not pg.evaluate('__ledger.settings.trips'))
    pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(150)
    check('8 Undo brings them back', len(pg.evaluate('__ledger.entries')) == 5 and len(pg.evaluate('__ledger.settings.trips')) == 1)
    # 9
    pg.click('.overlay [data-act=setsec][data-s=""]') if pg.is_visible('.overlay [data-act=setsec][data-s=""]') else None
    pg.evaluate("()=>{}"); pg.reload(); pg.wait_for_timeout(300)
    pg.click('#app [data-act=limits]'); pg.click('#pickerSheet [data-act=limit][data-b=personal]'); pg.fill('#lim_amt', '15000'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(100)
    open_settings(pg)
    check('9 Settings says “1 budget”', '1 budget' in pg.inner_text('.overlay') and 'limit' not in pg.inner_text('.overlay').lower())
    pg.click('.overlay [data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(100)
    check('9 bucket list says “+ Budget”', '+ Budget' in pg.inner_text('.overlay') and '+ Limit' not in pg.inner_text('.overlay'))
    # 11
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('.overlay [data-act=setsec][data-s=advanced]'); pg.wait_for_timeout(100)
    pg.click('.overlay [data-act=resetlearn]'); pg.wait_for_timeout(100)
    check('11 Clear asks first', 'Forget 1 learned word?' in pg.inner_text('#pickerSheet') and len(pg.evaluate('JSON.parse(localStorage.xt_learn)')) == 1)
    pg.click('#pickerSheet >> text=Keep them'); pg.wait_for_timeout(50)
    check('11 Keep them keeps them', len(pg.evaluate('JSON.parse(localStorage.xt_learn)')) == 1)
    pg.click('.overlay [data-act=resetlearn]'); pg.click('[data-act=resetlearn2]'); pg.wait_for_timeout(100)
    check('11 Forget clears', len(pg.evaluate('JSON.parse(localStorage.xt_learn)')) == 0)
    pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(100)
    check('11 Undo brings them back', len(pg.evaluate('JSON.parse(localStorage.xt_learn)')) == 1)
    # current trip can be deleted too
    pg.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings);s.trip={id:'t_now',name:'Oops',country:'Japan',countryId:'jp',currency:'JPY',start:'2026-12-13',end:null};localStorage.xt_settings=JSON.stringify(s)}"); pg.reload(); pg.wait_for_timeout(300)
    pg.click('#app [data-act=trip] >> nth=0'); pg.wait_for_timeout(100)
    pg.click('.overlay [data-act=tripdel]'); pg.click('[data-act=tripdokeep]'); pg.wait_for_timeout(150)
    check('8 the current trip can be deleted (travel mode off)', not pg.evaluate('__ledger.settings.trip') and not pg.is_visible('.overlay'))
    check('no errors (UI)', not errs); print('page errors', len(errs))
    c.close()

    # ================= two phones, one sheet =================
    for e in ENTRIES[:3]: sheet['rows'][e['id']] = dict(e)
    base = {'setupDone': True, 'setupChecked': True, 'name': 'Swati', 'sheetUrl': URL, 'unbacked': [], 'ctxAt': 9e15}
    cA, A, errA = phone(); cB, B, errB = phone()
    for pgx in (A, B):
      pgx.goto('http://localhost:8765/'); pgx.evaluate(SEED, [ENTRIES[:3], dict(base)]); pgx.reload(); pgx.wait_for_timeout(600)
    def resync(pgx): pgx.reload(); pgx.wait_for_timeout(700)
    # edit on A
    A.locator('#app [data-act=edit][data-id=e1]').dispatch_event('click'); A.wait_for_timeout(150); A.fill('#f_title', 'Swiggy with Priya'); A.click('[data-act=save]'); A.wait_for_timeout(600)
    check('sync: A’s edit reaches the sheet', sheet['rows']['e1']['title'] == 'Swiggy with Priya')
    resync(B)
    check('sync: B picks up A’s edit', next(e for e in B.evaluate('__ledger.entries') if e['id'] == 'e1')['title'] == 'Swiggy with Priya')
    # delete on A
    A.locator('#app [data-act=edit][data-id=e2]').dispatch_event('click'); A.wait_for_timeout(150); A.click('[data-act=delete]'); A.wait_for_timeout(600)
    resync(B)
    check('sync: B drops what A deleted', not any(e['id'] == 'e2' for e in B.evaluate('__ledger.entries')))
    # new entry on B reaches A
    B.click('#app [data-act=capture][data-m=speak]'); B.fill('#say', 'uber 300'); B.wait_for_timeout(900); B.click('[data-act=quicksave]'); B.wait_for_timeout(600)
    resync(A)
    check('sync: A gets B’s new entry', any(e.get('amount') == 300 for e in A.evaluate('__ledger.entries')))
    # buckets, budgets and income sources from A reach B
    A.click('#app [data-act=limits]'); A.click('#pickerSheet [data-act=limit][data-b=household]'); A.fill('#lim_amt', '9000'); A.click('[data-act=limsave]'); A.wait_for_timeout(500)
    open_settings(A); A.click('.overlay [data-act=setsec][data-s=buckets]'); A.wait_for_timeout(100)
    A.click('.overlay [data-act=editbucket][data-b=household]'); A.wait_for_timeout(100); A.fill('#b_name', 'Home & groceries'); A.click('[data-act=bsave]'); A.wait_for_timeout(300)
    A.fill('#newSrc2', 'Freelance'); A.click('.overlay [data-act=addsrc2]'); A.wait_for_timeout(600)
    A.click('.overlay [data-act=setsec][data-s=""]'); A.click('.overlay [data-act=close]'); A.wait_for_timeout(200)
    check('sync: A’s setup reached the sheet', (sheet['ctx'] or {}).get('setupAt', 0) > 0 and any(x.get('label') == 'Home & groceries' for x in (sheet['buckets'] or [])))
    B.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings);s.ctxAt=Date.now();localStorage.xt_settings=JSON.stringify(s)}")
    resync(B)
    sB = B.evaluate('__ledger.settings')
    check('sync: B gets the renamed bucket', any(x['label'] == 'Home & groceries' for x in sB['buckets']))
    check('sync: B gets the budget', sB['budgets'].get('household') == 9000)
    check('sync: B gets the new income source', 'Freelance' in sB['incomeSources'])
    resync(B)
    check('sync: B doesn’t push its old setup back', any(x.get('label') == 'Home & groceries' for x in (sheet['buckets'] or [])) and (sheet['ctx'] or {}).get('budgets', {}).get('household') == 9000)
    # a change still waiting on B wins over the sheet
    B.evaluate("()=>{}"); cB.set_offline(True)
    B.locator('#app [data-act=edit][data-id=e3]').dispatch_event('click'); B.wait_for_timeout(150); B.fill('#f_title', 'Rahul, from B'); B.click('[data-act=save]'); B.wait_for_timeout(200)
    sheet['rows']['e3']['title'] = 'Rahul, from A'
    cB.set_offline(False); B.evaluate("window.dispatchEvent(new Event('online'))"); B.wait_for_timeout(800)
    check('sync: B’s unsent edit isn’t overwritten, and is sent', next(e for e in B.evaluate('__ledger.entries') if e['id'] == 'e3')['title'] == 'Rahul, from B' and sheet['rows']['e3']['title'] == 'Rahul, from B')
    # an entry that never reached the sheet is sent, not deleted
    B.evaluate("()=>{const e=JSON.parse(localStorage.xt_entries);e.push({id:'lost1',date:'2026-12-10',type:'expense',amount:99,currency:'INR',bucket:'personal',sub:'Food',title:'Never sent',createdAt:1});localStorage.xt_entries=JSON.stringify(e)}")
    resync(B); B.wait_for_timeout(300)
    check('sync: an entry the sheet never had is sent, not deleted', any(e['id'] == 'lost1' for e in B.evaluate('__ledger.entries')) and 'lost1' in sheet['rows'])
    resync(A)
    check('sync: … and reaches the other phone', any(e['id'] == 'lost1' for e in A.evaluate('__ledger.entries')))
    # a cleared sheet never wipes a phone
    n_before = len(B.evaluate('__ledger.entries'))
    sheet['rows'].clear(); resync(B)
    check('sync: a cleared sheet doesn’t delete entries on the phone', len(B.evaluate('__ledger.entries')) == n_before)
    check('sync: … and the phone sends them back', len(sheet['rows']) == n_before)
    check('no errors (sync)', not errA and not errB); print('page errors', len(errA + errB))
    b.close()
finally:
  srv.kill()
print('FAILED: ' + ', '.join(fails) if fails else 'all 1.16 checks passed')
sys.exit(1 if fails else 0)
