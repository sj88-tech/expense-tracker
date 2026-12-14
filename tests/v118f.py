import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.18: the app and your sheet script. The script says its version when the app syncs; a 1.17 script is never sent the
# new list check (it would file it as a sync and overwrite your saved settings); a 1.18 one gets the Buckets tab, sent
# with your settings right after you update the script, and again whenever your buckets change.
import subprocess, time, json, tempfile, zlib, struct
from playwright.sync_api import sync_playwright
import _pre119  # 1.19: What's new and the past-entries card already seen

def png(path, w=60, h=90):
  raw = b''.join(b'\x00' + b'\xff\xff\xff' * w for _ in range(h))
  chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
  open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
BILL = os.path.join(tempfile.gettempdir(), 'sterling-bill-118f.png'); png(BILL)

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8787', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8787/'
URL = 'https://script.google.com/macros/s/TEST118/exec'
S = {'v': None, 'posts': [], 'ctx': None, 'buckets': None, 'rows': {}, 'pre114': False, 'thin': 0}
def sheet_route(route):
  req = route.request; H = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
  if req.method == 'POST':
    body = json.loads(req.post_data); S['posts'].append(body)
    known = ('scan', 'recap', 'setGeminiKey', 'suggestWords', 'ai') + (('aiList',) if S['v'] else ())
    if S['pre114']: known = ('setGeminiKey', 'suggestWords', 'ai')  # before 1.14 a script knew no scans
    if 'scan' in body and 'scan' not in known: S['thin'] += 1
    if any(k in body for k in known):
      if 'aiList' in body: return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': []}))
      return route.fulfill(status=200, headers=H, body=json.dumps({'ok': False, 'error': 'failed'}))
    if S['v'] and not isinstance(body.get('ops'), list): return route.fulfill(status=200, headers=H, body=json.dumps({'ok': False, 'error': 'unknown'}))
    # a sync (or, on a 1.17 script, anything it doesn't know): what it sends is saved as your settings
    for o in body.get('ops') or []:
      if o['op'] == 'upsert': S['rows'][o['id']] = json.loads(o['row'][-1])
    if body.get('ctx'):
      c = dict(body['ctx'])
      if c.get('buckets'): S['buckets'] = c.pop('buckets')
      S['ctx'] = c
    return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': len(body.get('ops') or [])}))
  if 'pull=1' in req.url:
    out = {'ok': True, 'entries': list(S['rows'].values()), 'buckets': S['buckets'], 'ctx': S['ctx'], 'ai': True}
    if S['v']: out['v'] = S['v']
    return route.fulfill(status=200, headers=H, body=json.dumps(out))
  return route.fulfill(status=200, headers=H, body=json.dumps(dict({'ok': True, 'app': 'sterling'}, **({'v': S['v']} if S['v'] else {}))))
def router(r):
  u = r.request.url
  if u.startswith('https://script.google.com/'): return sheet_route(r)
  return r.continue_() if u.startswith('http://localhost') else r.abort()

SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);localStorage.xt_learn=JSON.stringify({vardhman:{bucket:'personal',sub:'Food',at:5},kirtistores:{bucket:'household',sub:'Grocery',at:4}})}"
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata'); c.route('**/*', router)
    c.add_init_script("delete window.webkitSpeechRecognition")
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    for x in nb:
      if x['id'] == 'personal': x['words'] = 'chai, samosa'; x['subWords'] = {'Food': 'swiggy, zomato'}
    E = {'id': 'e1', 'date': '2026-12-10', 'type': 'expense', 'amount': 300, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': 'Lunch', 'createdAt': 1700000000000}
    ST = {'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': True, 'buckets': nb, 'sheetUrl': URL, 'aiOn': True,
          'budgets': {'personal': 10000}, 'monthBudget': {'amount': 40000, 'family': False, 'invest': False}, 'incomeSources': ['Salary'], 'setupAt': 100}
    pg.evaluate(SEED, [[E], ST]); pg.reload(); pg.wait_for_timeout(1500)
    J = lambda js: pg.evaluate(js)
    ctxPosts = lambda: [x for x in S['posts'] if isinstance(x.get('ops'), list) and x.get('ctx')]
    def resync():
      n = len(S['posts']); pg.evaluate("window.dispatchEvent(new Event('online'))")
      pg.wait_for_timeout(1200); return S['posts'][n:]

    # 1. a 1.17 script
    check('a 1.17 script (no version): the app notes 0 and syncs as before', (J("__ledger.settings.scriptV") or 0) == 0 and len(ctxPosts()) >= 1, S['posts'][:2])
    check('1.19.2: the settings sent carry your home time zone (for the laptop dashboard)', any((x.get('ctx') or {}).get('homeTz') in ('Asia/Kolkata', 'Asia/Calcutta') for x in ctxPosts()), [(x.get('ctx') or {}).get('homeTz') for x in ctxPosts()])
    check('…with no tabs sent (a 1.17 script would ignore them)', all('views' not in x for x in S['posts']), [list(x) for x in S['posts']])
    saved = json.dumps(S['ctx'], sort_keys=True)
    check('…your settings are on the sheet (people, words learned, budgets)', S['ctx'] and S['ctx'].get('learn', {}).get('vardhman') and S['ctx'].get('budgets', {}).get('personal') == 10000, S['ctx'])
    pg.click('#app [data-act=capture][data-m=speak]'); pg.fill('#say', 'coffee 200 and cab 300'); pg.wait_for_timeout(1800)
    check('a list note with the key in a 1.17 sheet: the list check isn\'t sent there', not any('aiList' in x for x in S['posts']) and '2 entries' in pg.inner_text('#quickPreview'), [list(x) for x in S['posts']])
    check('…so your saved settings stay as they were', json.dumps(S['ctx'], sort_keys=True) == saved)
    pg.evaluate("()=>{ const x = document.querySelector('#layer [data-act=close]'); if (x) x.click(); }"); pg.wait_for_timeout(300)

    # 2. the script is updated to 1.18
    S['v'] = 118
    new = resync()
    check('after the update, the next sync notes version 118', J("__ledger.settings.scriptV") == 118, J("__ledger.settings.scriptV"))
    vp = [x for x in new if x.get('views')]
    check('…and sends your settings with the Buckets tab right away', len(vp) == 1 and vp[0].get('ctx') and 'Buckets' in vp[0]['views'], [list(x) for x in new])
    v = vp[0]['views']['Buckets'] if vp else {'rows': [[]]}
    rows = v['rows']
    check('the tab: one row per bucket, with a header', rows[0] == ['Bucket', 'Colour', 'Sub-buckets', 'Monthly budget', 'Your words', 'Learned from your fixes'] and len(rows) == len(nb) + 1, rows[:2])
    pr = next((r for r in rows if r[0] == 'Personal'), None)
    check('…Personal: its colour, sub-buckets, ₹10,000 budget, your words and what it learned', pr and pr[1].startswith('#') and 'Food' in pr[2] and pr[3] == '₹10,000' and pr[4] == 'chai, samosa · Food: swiggy, zomato' and pr[5] == 'vardhman (Food)', pr)
    hr = next((r for r in rows if r[0] == 'Household'), None)
    check('…Household: no budget, and "kirtistores (Grocery)" learned', hr and hr[3] == '' and hr[5] == 'kirtistores (Grocery)', hr)
    check('…the colour column shows as swatches, and a note says where to change things', v.get('swatch') == 1 and 'Your monthly budget: ₹40,000.' in v.get('note', '') and 'Change your buckets in the app' in v.get('note', ''), v.get('note'))
    pg.click('#app [data-act=capture][data-m=speak]'); pg.fill('#say', 'coffee 200 and cab 300'); pg.wait_for_timeout(1800)
    check('a list note now gets the list check from the 1.18 sheet', any('aiList' in x for x in S['posts']))
    pg.evaluate("()=>{ const x = document.querySelector('#layer [data-act=close]'); if (x) x.click(); }"); pg.wait_for_timeout(300)

    # 3. not every sync: only when something changed (or every 6 hours, as for your settings)
    new = resync()
    check('the next sync, nothing changed: no tab sent', not any(x.get('views') for x in new), [list(x) for x in new])
    pg.evaluate("()=>{ __ledger.settings.ctxAt = 0; }")  # what changing a bucket or budget does
    new = resync()
    check('after a bucket or budget change: the tab is sent again', sum(1 for x in new if x.get('views')) == 1, [list(x) for x in new])

    # 4. What's new in 1.18: short, with the thank-you to Aryan on top; once
    st = dict(ST); st.pop('sheetUrl'); st.pop('seen118')
    pg.evaluate(SEED, [[E], st]); pg.reload(); pg.wait_for_timeout(1500)
    txt = pg.inner_text('#layer')
    check("a phone that saw 1.17's What's new gets 1.18's", "What's new" in txt and 'Thank you, Aryan, for trying Sterling early and helping make it better.' in txt, txt[:300])
    check('…three short lines and Got it, no bucket question', all(x in txt for x in ['Say a few things at once', 'Coffee 200 and cab 300', 'Scan up to 10 bills in one go', 'The right money, abroad too', 'Got it']) and 'Update my buckets' not in txt and pg.locator('#layer .list .field').count() == 3, txt)
    pg.click('#layer button.btn[data-act=wnok]'); pg.wait_for_timeout(200)
    check('Got it: seen, and not shown again', J("__ledger.settings.seen118") is True and pg.inner_text('#layer').strip() == '')
    pg.reload(); pg.wait_for_timeout(1500); check("…after a reload too", pg.inner_text('#layer').strip() == '')
    st.pop('seen117'); pg.evaluate(SEED, [[E], st]); pg.reload(); pg.wait_for_timeout(1500)
    txt = pg.inner_text('#layer')
    check('a phone that skipped 1.17 (buckets already on Travel): the same short list', 'Thank you, Aryan' in txt and 'Say a few things at once' in txt and 'Update my buckets' not in txt, txt[:300])

    # 5. a sheet script from before 1.14 takes a scan for a sync, and keeps the scan's short settings in place of
    # yours (no budgets, no words learned, buckets without colours). Sterling puts yours back straight away.
    S['v'] = None; S['pre114'] = True
    pg.evaluate(SEED, [[E], ST]); pg.reload(); pg.wait_for_timeout(1800)
    full, fullb = json.dumps(S['ctx'], sort_keys=True), json.dumps(S['buckets'], sort_keys=True)
    check('(before) the sheet has your full settings', S['ctx'].get('budgets', {}).get('personal') == 10000 and S['buckets'] and all(x.get('color') for x in S['buckets']), S['ctx'])
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(300)
    pg.set_input_files('#scanPick', BILL)
    for _ in range(20):
      pg.wait_for_timeout(200)
      if S['thin']: break
    check('an old script stores the scan as your settings (what really happens)', S['thin'] == 1)
    for _ in range(25):
      pg.wait_for_timeout(200)
      if json.dumps(S['ctx'], sort_keys=True) == full: break
    check('…the card says the script needs updating', 'Your sheet script needs the latest version before it can read bills.' in pg.inner_text('#layer'), pg.inner_text('#layer')[:300])
    check('…and within seconds your full settings are back on the sheet', json.dumps(S['ctx'], sort_keys=True) == full, S['ctx'])
    check('…buckets with their colours too', json.dumps(S['buckets'], sort_keys=True) == fullb, S['buckets'])
    pg.evaluate("()=>{ const x = document.querySelector('#layer [data-act=close]'); if (x) x.click(); }"); pg.wait_for_timeout(300)
    # a 1.18 script never mistakes a request, so a scan that fails there sends nothing extra
    S['v'] = 118; S['pre114'] = False; resync(); pg.wait_for_timeout(800)
    n = len(ctxPosts())
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(300)
    pg.set_input_files('#scanPick', BILL); pg.wait_for_timeout(2500)
    check('a 1.18 script: a failed scan sends no settings', len(ctxPosts()) == n and S['thin'] == 1, [n, len(ctxPosts())])
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
