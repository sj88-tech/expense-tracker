import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
# 1.15: Gemini on the phone (no sheet), daily backup, setup built from your answers, add-a-person / medical offers, restore on a new phone.
import subprocess, time, json
from playwright.sync_api import sync_playwright
import _pre117

fails = []
def check(name, ok):
  print(('ok  ' if ok else 'FAIL'), name)
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
GOOD = 'AIzaGOODkey_1234567890abcdefghij'
gem = {'calls': [], 'mode': 'ok'}
sheet_posts = []
def gemini(route):
  req = route.request
  H = {'Access-Control-Allow-Origin': 'http://localhost:8765', 'Content-Type': 'application/json'}
  if req.method == 'OPTIONS': return route.fulfill(status=200, headers={**H, 'Access-Control-Allow-Headers': 'content-type,x-goog-api-key', 'Access-Control-Allow-Methods': 'POST'})
  body = json.loads(req.post_data); hdr = req.headers
  gem['calls'].append({'key': hdr.get('x-goog-api-key'), 'referer': hdr.get('referer'), 'url': req.url, 'body': body})
  if hdr.get('x-goog-api-key') != GOOD: return route.fulfill(status=400, headers=H, body=json.dumps({'error': {'message': 'API key not valid. Please pass a valid API key.'}}))
  if gem['mode'] == 'blocked': return route.fulfill(status=403, headers=H, body=json.dumps({'error': {'message': 'Requests from referer <empty> are blocked.', 'details': [{'reason': 'API_KEY_HTTP_REFERRER_BLOCKED'}]}}))
  parts = body['contents'][0]['parts']; text = parts[-1].get('text', '')
  if text == 'ping': out = {'ok': True}
  elif any('inlineData' in p for p in parts): out = {'type': 'expense', 'amount': 640, 'bucket': 'household', 'sub': 'Grocery', 'title': 'DMart groceries', 'shop': 'DMart', 'items': ['Milk', 'Bread'], 'isBill': True, 'confident': True}
  else: out = {'type': 'expense', 'amount': 500, 'bucket': 'personal', 'sub': 'Health', 'title': 'Physio session', 'note': None, 'confident': True}
  return route.fulfill(status=200, headers=H, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(out)}]}}]}))
def sheet(route):
  if route.request.method == 'POST': sheet_posts.append(route.request.post_data)
  return route.fulfill(status=200, headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'ok': True, 'applied': 1, 'entries': [], 'ai': False}))
def router(r):
  u = r.request.url
  if u.startswith('https://generativelanguage.googleapis.com/'): return gemini(r)
  if u.startswith('https://script.google.com/'): return sheet(r)
  return r.continue_() if u.startswith('http://localhost') else r.abort()

def setup_flow(pg, people=('Mom', 'Rohan'), untick=(), safety=None):
  pg.fill('#su_name', 'Asha'); pg.click('[data-act=su_next]')
  for n in people: pg.fill('#su_fam', n); pg.click('[data-act=su_addfam]')
  pg.click('[data-act=su_next]'); pg.click('[data-act=su_next]')
  for b in untick: pg.click(f'[data-act=su_skip][data-b={b}]')
  shot = pg.inner_text('.overlay')
  pg.click('[data-act=su_next]')
  if safety: pg.click(f'[data-act=su_safety][data-p={safety}]')
  pg.click('[data-act=su_next]'); pg.wait_for_timeout(200)
  return shot

def speak(pg, t, wait=900):
  pg.click('#app [data-act=capture][data-m=speak]'); pg.fill('#say', t); pg.wait_for_timeout(wait)

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def ctx():
      c = b.new_context(viewport={'width': 390, 'height': 844}); c.route('**/*', router)
      c.add_init_script("window.__shared=[];navigator.canShare=()=>true;navigator.share=async(d)=>{window.__shared.push({name:d.files[0].name,text:await d.files[0].text()})};")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs

    # ---------- setup built from your answers ----------
    c, pg, errs = ctx()
    pg.clock.set_fixed_time('2026-12-13T19:00:00')
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(1200)
    step3 = setup_flow(pg, untick=('business',))
    check('Pick your buckets shows your people', 'Mom, Rohan, Health insurance, Others' in step3)
    check('and your income', 'Salary' in step3)
    bk = pg.evaluate("JSON.parse(localStorage.xt_settings).buckets")
    fam = next((x for x in bk if x['id'] == 'family'), None)
    check('family sub-buckets are the names', fam and fam['subs'][:2] == ['Mom', 'Rohan'])
    check('unticked Work is left out', not any(x['id'] == 'business' for x in bk))
    check('Misc is always kept', any(x['id'] == 'misc' for x in bk))

    # ---------- offers in the preview ----------
    speak(pg, 'sent Meera 3000')
    check('offer to add a new person', pg.is_visible('[data-act=addperson][data-n=Meera]'))
    pg.click('[data-act=addperson]'); pg.wait_for_timeout(300)
    check('after adding, it goes to Family · Meera', 'Family · Meera' in pg.inner_text('#quickPreview'))
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)
    speak(pg, 'Rohan medicines 600')
    check('offer a medical bucket for Rohan', pg.is_visible('[data-act=addmed][data-n=Rohan]'))
    pg.click('[data-act=addmed]'); pg.wait_for_timeout(300)
    check("after adding, it goes to Rohan's Medical", "Rohan's Medical" in pg.inner_text('#quickPreview'))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)

    # ---------- daily backup ----------
    card = pg.locator('#app .bk')
    check('Back up today card after logging', card.count() == 1 and 'Back up today' in card.inner_text() and '1 new entry' in card.inner_text())
    card.locator('.go').click(); pg.wait_for_timeout(300)  # 1.22: a Needs-you card: its button backs up
    shared = pg.evaluate('window.__shared')
    check('one file called Sterling backup.json', shared and shared[-1]['name'] == 'Sterling backup.json')
    bkp = json.loads(shared[-1]['text']) if shared else {}
    check('backup holds the entry', len(bkp.get('entries', [])) == 1)
    check('card gone after backing up', pg.locator('#app .bk').count() == 0)
    speak(pg, 'Swiggy 450'); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)
    check('not asked twice on the same day', pg.locator('#app .bk').count() == 0)
    pg.clock.set_fixed_time('2026-12-14T09:00:00'); pg.reload(); pg.wait_for_timeout(400)
    check('asked again the next day', pg.locator('#app .bk.due').count() == 1)
    pg.clock.set_fixed_time('2026-12-22T09:00:00'); pg.reload(); pg.wait_for_timeout(400)
    check('turns amber after 7+ days', pg.locator('#app .bk.late').count() == 1 and '9 days not backed up' in pg.inner_text('#app .bk'))
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(100)
    check('Backup screen shows what isn’t backed up', '1 entry changed since then' in pg.inner_text('.overlay'))
    pg.click('[data-act=remind][data-m=off]'); pg.wait_for_timeout(100)
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)
    check('Off: no card', pg.locator('#app .bk').count() == 0)
    check('no errors (setup/backup)', not errs); print('errors', errs)
    c.close()

    # ---------- Gemini straight from the phone ----------
    c, pg, errs = ctx()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(1000)
    setup_flow(pg, people=('Mom',))
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(100)
    pg.fill('#gemKey', 'AIzaWRONGkey_1234567890abcdefghij'); pg.click('[data-act=gemon]'); pg.wait_for_timeout(500)
    check('a wrong key is refused and not kept', 'didn’t accept' in pg.inner_text('.btnerr') and not pg.evaluate("localStorage.xt_gemkey"))  # 1.17.2: the reason sits under the button
    pg.fill('#gemKey', GOOD); pg.click('[data-act=gemon]'); pg.wait_for_timeout(500)
    ov = pg.inner_text('.overlay')
    check('connects with no sheet', 'Gemini is connected' in ov and 'kept on this phone only' in ov)
    check('asks to lock the key', pg.is_visible('[data-act=gemlocked]'))
    call = gem['calls'][-1]
    check('only Sterling’s address goes to Google', call['referer'] == 'http://localhost:8765/')
    check('key sent in the header, not the URL', call['key'] == GOOD and GOOD not in call['url'])
    pg.click('[data-act=gemlocked]'); pg.wait_for_timeout(100)
    check('lock step done', not pg.is_visible('[data-act=gemlocked]') and 'locked to Sterling' in pg.inner_text('.overlay'))
    check('key is not in settings', GOOD not in pg.evaluate("localStorage.xt_settings"))
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)
    speak(pg, 'physio 500', 2600)
    prev = pg.inner_text('#quickPreview')
    check('sorted by Gemini from the phone', 'Physio session' in prev and 'Sorted by Gemini' in prev)
    check('the prompt has your buckets', 'family = "Family"' in gem['calls'][-1]['body']['systemInstruction']['parts'][0]['text'])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150)
    pg.click('.logtabs [data-m=scan]'); pg.wait_for_timeout(100)
    png = os.path.join(TMP, 'sterling-bill.png')
    if not os.path.exists(png):
      import zlib, struct
      raw = b''.join(b'\x00' + b'\xff\xff\xff' * 40 for _ in range(60)); ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
      open(png, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', 40, 60, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b''))
    pg.set_input_files('#scanPick', png); pg.wait_for_selector('[data-act=quicksave]', timeout=6000)
    check('scan works from the phone', 'DMart groceries' in pg.inner_text('#quickPreview') and any('inlineData' in x for x in gem['calls'][-1]['body']['contents'][0]['parts']))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)
    pg.click('#app .bk .go'); pg.wait_for_timeout(300)  # 1.22: the card's button backs up
    check('key is not in the backup file', GOOD not in pg.evaluate('window.__shared[window.__shared.length-1].text'))
    gem['mode'] = 'blocked'
    speak(pg, 'physio 500', 2600)
    check('a blocked key falls back to Sterling’s rules quietly', 'Sorted by Gemini' not in pg.inner_text('#quickPreview') and pg.is_visible('[data-act=quicksave]'))
    pg.click('.overlay [data-act=close]'); gem['mode'] = 'ok'
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(100)
    pg.once('dialog', lambda d: d.accept()); pg.click('[data-act=gemoff]'); pg.wait_for_timeout(300)
    check('disconnect removes the key from the phone', not pg.evaluate("localStorage.xt_gemkey") and pg.is_visible('#gemKey'))
    check('no errors (Gemini)', not errs); print('errors', errs)
    c.close()

    # ---------- a sheet user from 1.14 (Gemini key in the sheet) keeps working, no backup nagging ----------
    c, pg, errs = ctx()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{localStorage.clear();localStorage.xt_settings=JSON.stringify({setupDone:true,setupChecked:true,name:'Asha',sheetUrl:'https://script.google.com/macros/s/TEST/exec',aiOn:true,buckets:XT.DEFAULT_BUCKETS});localStorage.xt_entries=JSON.stringify([{id:'a1',date:'2026-12-01',type:'expense',amount:100,currency:'INR',bucket:'personal',sub:'Food',createdAt:Date.now()-20*864e5}])}")
    pg.reload(); pg.wait_for_timeout(500)
    check('sheet user: no backup card by default', pg.locator('#app .bk').count() == 0)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(100)
    check('sheet user: Backup row says Google Sheet · up to date (or that it\'s stuck)', 'Google Sheet · up to date' in pg.inner_text('.overlay') or 'Google Sheet hasn' in pg.inner_text('.overlay'))
    pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(100)
    check('sheet user: sheet box open and connected', pg.is_visible('text=Connected to your Google Sheet'))
    check('no errors (sheet user)', not errs); print('errors', errs)
    c.close()

    # ---------- monthly budget, separate from bucket budgets ----------
    c, pg, errs = ctx()
    pg.clock.set_fixed_time('2026-12-13T09:00:00')
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300)
    E = [{'id': 'm%d' % i, 'date': '2026-12-%02d' % (i + 1), 'type': t, 'amount': a, 'currency': 'INR', 'bucket': bk, 'sub': sb, 'createdAt': 1} for i, (t, a, bk, sb) in enumerate([('expense', 700, 'personal', 'Food'), ('expense', 5900, 'household', 'Grocery'), ('expense', 5000, 'family', 'Mom'), ('investment', 3000, 'invest', 'SIP')])]
    E.append({'id': 'old', 'date': '2026-11-10', 'type': 'expense', 'amount': 9000, 'currency': 'INR', 'bucket': 'household', 'sub': 'Grocery', 'createdAt': 1})
    pg.evaluate("e=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify({setupDone:true,setupChecked:true,name:'Aryan',budgets:{personal:1000},buckets:XT.DEFAULT_BUCKETS,unbacked:[]})}", E)
    pg.reload(); pg.wait_for_timeout(400)
    card = lambda: pg.inner_text('#app .card >> nth=0')
    check('bucket budgets are not shown as an overall budget', 'in limits' not in card() and '1,000' not in card() and pg.is_visible('#app [data-act=monthbud]'))
    check('Home says Budgets, not Limits', pg.is_visible('#app [data-act=limits] >> text=Budgets'))
    pg.click('#app [data-act=monthbud]'); pg.wait_for_timeout(150)
    sh = pg.inner_text('#pickerSheet')
    check('family and investments off by default', 'you’ve used ₹6,600 of it' in sh)
    check('shows this month’s family and investment amounts', '₹5,000 this month' in sh and '₹3,000 this month' in sh)
    pg.fill('#mb_amt', '20000'); pg.click('[data-act=mbtog][data-k=family]'); pg.wait_for_timeout(100)
    check('switch keeps the typed amount and updates the total', pg.input_value('#mb_amt') == '20000' and 'you’ve used ₹11,600 of it' in pg.inner_text('#pickerSheet'))
    pg.click('[data-act=mbsave]'); pg.wait_for_timeout(200)
    mb = pg.evaluate('__ledger.settings.monthBudget')
    check('saved with family counted', mb == {'amount': 20000, 'family': True, 'invest': False})
    check('Home shows the monthly budget (1.23.1: one short line; family in its own colour on the bar)', '₹8,400 left of your ₹20,000 budget' in card() and 'spent +' not in card() and pg.locator('#homeBudget .bar .fambar').count() == 1)
    pg.click('#app [data-act=limits]'); pg.click('#pickerSheet [data-act=monthbud]'); pg.fill('#mb_amt', '12000'); pg.click('[data-act=mbsave]'); pg.wait_for_timeout(200)
    check('amber near the budget', '₹400 left of your ₹12,000 budget' in card() and 'warn' in pg.locator('#homeBudget .bar i').first.get_attribute('style'))
    pg.click('#app [data-act=limits]'); pg.click('#pickerSheet [data-act=monthbud]'); pg.click('[data-act=mbtog][data-k=invest]'); pg.click('[data-act=mbsave]'); pg.wait_for_timeout(200)
    check('red when over', '₹2,600 over your ₹12,000 budget' in card() and 'bad' in pg.locator('#homeBudget .bar i').first.get_attribute('style'))
    pg.click('#app [data-act=limits]'); pg.wait_for_timeout(100)
    check('Budgets sheet: monthly at the top, then buckets', 'Monthly budget' in pg.inner_text('#pickerSheet') and 'Day-to-day, family and investments' in pg.inner_text('#pickerSheet'))
    pg.click('#pickerSheet [data-act=limit][data-b=household]'); pg.fill('#lim_amt', '15000'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(100)
    pg.click('#app [data-act=limits]'); pg.wait_for_timeout(100)
    check('gentle note when bucket budgets add up to more', 'add up to ₹16,000, more than your ₹12,000 monthly budget' in pg.inner_text('#pickerSheet'))
    pg.click('[data-act=closepicker]')
    pg.click('#app [data-act=limits]'); pg.click('#pickerSheet [data-act=monthbud]'); pg.click('[data-act=mbrm]'); pg.wait_for_timeout(200)
    check('remove: back to “Set a monthly budget”', pg.is_visible('#app [data-act=monthbud] >> text=Set a monthly budget') and not (pg.evaluate('__ledger.settings.monthBudget') or {}).get('amount'))
    pg.click('#toast [data-act=undo]') if pg.is_visible('#toast [data-act=undo]') else None; pg.wait_for_timeout(200)
    check('Undo brings it back', (pg.evaluate('__ledger.settings.monthBudget') or {}).get('amount') == 12000)
    pg.clock.set_fixed_time('2027-01-02T09:00:00'); pg.reload(); pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings);delete s.recapSeen;localStorage.xt_settings=JSON.stringify(s)}"); pg.reload(); pg.wait_for_timeout(300)
    if pg.is_visible('#app [data-act=recap]'): pg.click('#app [data-act=recap]'); pg.wait_for_timeout(200)
    check('recap mentions going over the monthly budget', 'over your ₹12,000 monthly budget' in pg.inner_text('body'))
    check('no errors (budget)', not errs); print('errors', errs)
    c.close()

    # ---------- new phone: restore from the backup file on the first screen ----------
    c, pg, errs = ctx()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(1000)
    path = os.path.join(TMP, 'Sterling backup.json')
    open(path, 'w', encoding='utf-8').write(json.dumps(bkp))
    pg.set_input_files('#restore', path); pg.wait_for_timeout(600)
    check('restored on the welcome screen and setup finished', not pg.is_visible('[data-act=su_next]') and pg.evaluate('__ledger.entries.length') == len(bkp.get('entries', [])))
    check('buckets came back too', any(x['label'] == "Rohan's Medical" for x in pg.evaluate("JSON.parse(localStorage.xt_settings).buckets")))
    check('no backup card right after restoring', pg.locator('#app .bk').count() == 0)
    check('no errors (restore)', not errs); print('errors', errs)
    c.close()
    b.close()
finally:
  srv.kill()
print('FAILED: ' + ', '.join(fails) if fails else 'all 1.15 checks passed')
sys.exit(1 if fails else 0)
