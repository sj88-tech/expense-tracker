import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 baseline (part 3, browser): ledger lines no test checked yet. The parser lines (L042, L057) are in b122_3.js.
# L109 editing a two-person split in a foreign currency shows your share · L156 trips from another phone merge in, deleted ones stay gone
# L196 "Sterling spotted these repeating" · L337 the service worker keeps its copy when the server answers 404/500
# L173 bucket words are cleaned on save, and the two hints · L250 the "Tap 🎤 on your keyboard" hint, first 6 opens only
import subprocess, time, json, datetime, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8812', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8812/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
T = datetime.date.today(); M = T.strftime('%Y-%m')
def month_back(n):
  y, m = T.year, T.month - n
  while m <= 0: m += 12; y -= 1
  return f'{y}-{m:02d}'

# a second server for the service worker check: it can be told to fail a file (404/500), as a half-done deploy would
FAIL = {}; FAILED = []
class Flaky(SimpleHTTPRequestHandler):
  def do_GET(self):
    p = self.path.split('?')[0].lstrip('/')
    if p in FAIL: FAILED.append(p); self.send_response(FAIL[p]); self.send_header('Content-Type', 'text/plain'); self.end_headers(); self.wfile.write(b'deploy in progress'); return
    return super().do_GET()
  def log_message(self, *a): pass
srv2 = ThreadingHTTPServer(('localhost', 8817), functools.partial(Flaky, directory=APP)); threading.Thread(target=srv2.serve_forever, daemon=True).start()

def ent(i, date, amt, b, title, typ='expense', **k):
  x = {'id': 'e%s' % i, 'date': date, 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x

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
      S = {'posts': [], 'pull': pull, 'pulls': 0}
      def router(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'):
          if r.request.method == 'GET':
            if 'pull=1' in u:
              S['pulls'] += 1
              body = {'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}
              if S['pull']: body.update(S['pull'])
              return r.fulfill(status=200, headers=H, body=json.dumps(body))
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
          S['posts'].append(json.loads(r.request.post_data or '{}'))
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': 1, 'ctxSaved': True}))
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW), 'setupAt': int(NOW)}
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
    TODAY = T.isoformat()

    # L109: a two-person split of a 100 SGD dinner (you paid, Rahul owes half), at 62 a dollar
    split = [ent('s1', TODAY, 3100, 'personal', 'Dinner', currency='SGD', origAmount=100, rate=62, splitTotal=6200, group='g1', sub='Food'),
             ent('s2', TODAY, 3100, 'loans', 'Split: Dinner', typ='lent', currency='SGD', origAmount=50, rate=62, person='Rahul', group='g1'),
             ent('h1', TODAY, 1200, 'personal', 'Lunch', splitTotal=2400, group='g2', sub='Food'), ent('h2', TODAY, 1200, 'loans', 'Split: Lunch', typ='lent', person='Priya', group='g2')]
    c, pg, S = phone(ents=split, extra={'rates': {'SGD': 62}})
    tab(pg, 'activity')
    pg.click('#app [data-act=edit][data-id=es1]'); pg.wait_for_timeout(300)
    amt = pg.input_value('#f_amt') if pg.locator('#f_amt').count() else None
    check('L109 editing a SGD split shows your share (50), not the whole bill (100)', amt is not None and float(amt) == 50, amt)
    cur = pg.inner_text('#layer .big-amt .cur') if pg.locator('#layer .big-amt .cur').count() else ''
    check('L109 …in SGD', cur.strip() in ('S$', 'SGD', 'SG$'), cur)
    closeL(pg)
    pg.click('#app [data-act=edit][data-id=eh1]'); pg.wait_for_timeout(300)
    amt = pg.input_value('#f_amt') if pg.locator('#f_amt').count() else None
    check('L109 …and a home-money split shows your share too (1,200, not 2,400)', amt is not None and float(amt.replace(',', '')) == 1200, amt)
    c.close()

    # L156: a trip ended on the other phone comes in with who went and the group; a trip deleted here never comes back
    trip = {'id': 'tsg1', 'name': 'Singapore', 'country': 'Singapore', 'place': 'Singapore', 'currency': 'SGD', 'start': month_back(2) + '-03', 'end': month_back(2) + '-08', 'who': 'friends', 'group': ['Rahul', 'Priya'], 'countryId': 'sg'}
    other = {'setupAt': int(NOW) - 60000, 'trips': [trip]}
    c, pg, S = phone(ents=[ent(1, TODAY, 100, 'personal', 'Tea')], pull={'ctx': other})
    ok = wait_for(pg, "(JSON.parse(localStorage.xt_settings).trips||[]).some(t=>t.id==='tsg1')")
    tr = [t for t in setv(pg).get('trips') or [] if t['id'] == 'tsg1']
    check('L156 a trip ended on the other phone merges in on sync', ok and len(tr) == 1, setv(pg).get('trips'))
    check('L156 …keeping who went, the group and the place', bool(tr) and tr[0]['who'] == 'friends' and tr[0]['group'] == ['Rahul', 'Priya'] and tr[0]['place'] == 'Singapore', tr)
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=money]'); pg.wait_for_timeout(250)
    check('L156 …and shows under Past trips', 'past trips' in pg.inner_text('#layer').lower() and pg.locator('#layer [data-act=tripopen][data-id=tsg1]').count() == 1)
    pg.click('#layer [data-act=tripopen][data-id=tsg1]'); pg.wait_for_timeout(250)
    pg.click('[data-act=tripdel][data-id=tsg1]'); pg.wait_for_timeout(250)
    pg.click('[data-act=tripdokeep][data-id=tsg1]'); pg.wait_for_timeout(400)
    st = setv(pg)
    check('L156 deleting it here remembers it in tripsGone', not any(t['id'] == 'tsg1' for t in st.get('trips') or []) and 'tsg1' in (st.get('tripsGone') or []), (st.get('trips'), st.get('tripsGone')))
    n = S['pulls']
    # Sync now (Settings → Google Sheet) pulls again; the sheet still has the trip
    pg.click('#layer [data-act=setsec][data-s=""]'); pg.wait_for_timeout(200)
    pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(200)
    pg.click('#layer [data-act=sync]')
    for _ in range(60):
      if S['pulls'] > n: break
      pg.wait_for_timeout(100)
    pg.wait_for_timeout(600)
    check('L156 …and a sync that still has it does not bring it back', S['pulls'] > n and not any(t['id'] == 'tsg1' for t in setv(pg).get('trips') or []), (S['pulls'], n, setv(pg).get('trips')))
    pg.reload(); pg.wait_for_timeout(900)
    check('L156 …not after a reload either', not any(t['id'] == 'tsg1' for t in setv(pg).get('trips') or []) and 'tsg1' in (setv(pg).get('tripsGone') or []))
    c.close()
    # undoing a trip delete takes it out of tripsGone again
    c, pg, S = phone(ents=[ent(1, TODAY, 100, 'personal', 'Tea')], extra={'trips': [trip], 'tripsGone': ['told']})
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=money]'); pg.wait_for_timeout(250)
    pg.click('#layer [data-act=tripopen][data-id=tsg1]'); pg.wait_for_timeout(250)
    pg.click('[data-act=tripdel][data-id=tsg1]'); pg.wait_for_timeout(250); pg.click('[data-act=tripdokeep][data-id=tsg1]'); pg.wait_for_timeout(300)
    gone1 = setv(pg).get('tripsGone')
    if pg.locator('#toast [data-act=undo]').count() and pg.locator('#toast [data-act=undo]').is_visible():
      pg.click('#toast [data-act=undo]'); pg.wait_for_timeout(300)
      st = setv(pg)
      check('L156 Undo brings the trip back and forgets it in tripsGone', gone1 == ['told', 'tsg1'] and any(t['id'] == 'tsg1' for t in st.get('trips') or []) and st.get('tripsGone') == ['told'], (gone1, st.get('tripsGone')))
    else:
      check('L156 Undo is offered after deleting a trip', False, pg.inner_text('#toast') if pg.locator('#toast').count() else 'no toast')
    c.close()

    # L196: "Sterling spotted these repeating"
    ms = [month_back(3), month_back(2), month_back(1)]
    rep = [ent('g%d' % i, f'{m}-03', 2000, 'personal', 'Gym', sub='Fitness') for i, m in enumerate(ms)]
    rep += [ent('w%d' % i, f'{m}-05', a, 'personal', 'Swiggy') for i, (m, a) in enumerate(zip(ms, [400, 900, 450]))]  # amounts too far apart
    rep += [ent('c%d' % i, f'{m}-{d:02d}', 800, 'personal', 'Cinema') for i, (m, d) in enumerate(zip(ms, [2, 12, 20]))]  # days too far apart
    rep += [ent('t%d' % i, f'{m}-10', 300, 'personal', 'Tea') for i, m in enumerate(ms[1:])]  # only two months
    rep += [ent('j%d' % i, f'{m}-07', 999, 'household', 'Jio') for i, m in enumerate(ms)]  # already a bill
    bills = [{'id': 'bjio', 'name': 'Jio', 'amount': 999, 'type': 'expense', 'bucket': 'household', 'day': 7, 'every': 1, 'start': M, 'auto': False, 'about': False, 'at': 1}]
    c, pg, S = phone(ents=rep, extra={'bills': bills})
    tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=bills]'); pg.wait_for_timeout(250)
    spot = pg.inner_text('#billSpots') if pg.locator('#billSpots').count() else ''
    check('L196 Gym, 2,000 on the 3rd for 3 months, is spotted', 'Sterling spotted these repeating' in spot and 'Gym' in spot and '2,000' in spot and '3 months' in spot and 'Around the 3rd' in spot, spot)
    check('L196 …but not amounts >10% apart, days >5 apart, only 2 months, or an existing bill', all(x not in spot for x in ['Swiggy', 'Cinema', 'Tea', 'Jio']), spot)
    pg.click('#billSpots [data-act=billspot][data-i="0"]'); pg.wait_for_timeout(250)
    pre = (pg.input_value('#bl_name') if pg.locator('#bl_name').count() else None, pg.input_value('#bl_amt') if pg.locator('#bl_amt').count() else None)
    check('L196 "+ Add" opens a bill with the name and amount filled in', pre[0] == 'Gym' and pre[1] and float(pre[1].replace(',', '')) == 2000, pre)
    closeL(pg)
    pg.reload(); pg.wait_for_timeout(700)
    tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=bills]'); pg.wait_for_timeout(250)
    pg.click('#billSpots [data-act=billnospot][data-i="0"]'); pg.wait_for_timeout(250)
    check('L196 "✕" dismisses it (billNo)', 'gym' in (setv(pg).get('billNo') or []) and pg.locator('#billSpots').count() == 0, setv(pg).get('billNo'))
    pg.reload(); pg.wait_for_timeout(700); tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=bills]'); pg.wait_for_timeout(250)
    check('L196 …for good (still gone after a reload)', pg.locator('#billSpots').count() == 0)
    c.close()

    # L173: bucket words are cleaned on save; the hint for a default and a custom bucket
    c, pg, S = phone(ents=[], sheet=False)
    pg.evaluate("s=>{const x=JSON.parse(localStorage.xt_settings);x.buckets=x.buckets.concat([{id:'c_pets',label:'Pets',color:'#8FD8B4',subs:['Vet'],words:'',subWords:{}}]);localStorage.xt_settings=JSON.stringify(x)}", None)
    pg.reload(); pg.wait_for_timeout(600)
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(200)
    pg.click('[data-act=editbucket][data-b=personal]'); pg.wait_for_timeout(200)
    check('L173 hint on a default bucket', 'Sterling already knows the usual words for this bucket. Add your own shops or habits here.' in pg.inner_text('#layer'))
    pg.fill('#b_words', 'Foo, foo ,bar\nbaz,, ,BAR')
    pg.click('[data-act=bsave]'); pg.wait_for_timeout(250)
    w = [x for x in setv(pg)['buckets'] if x['id'] == 'personal'][0].get('words')
    check('L173 words are split, trimmed and deduped (any case) on save', w == 'Foo, bar, baz', w)
    pg.click('[data-act=editbucket][data-b=c_pets]'); pg.wait_for_timeout(200)
    t = pg.inner_text('#layer')
    check('L173 hint on a custom bucket', 'When you say any of these, the entry goes here.' in t and 'already knows the usual words' not in t)
    pg.fill('#b_words', ', '.join('w%d' % i for i in range(95)))
    if pg.locator('[data-subw="0"]').count(): pg.fill('[data-subw="0"]', 'vet ,Vet,\nvaccination')
    pg.click('[data-act=bsave]'); pg.wait_for_timeout(250)
    pb = [x for x in setv(pg)['buckets'] if x['id'] == 'c_pets'][0]
    ws = (pb.get('words') or '').split(', ')
    check('L173 …and kept to 80 words', len(ws) == 80 and ws[0] == 'w0' and ws[-1] == 'w79', len(ws))
    check('L173 sub-bucket words are cleaned the same way', (pb.get('subWords') or {}).get('Vet') == 'vet, vaccination', pb.get('subWords'))
    c.close()

    # L250: the "Tap 🎤 on your keyboard" hint, for the first 6 opens of Speak only, and never under a preview
    c, pg, S = phone(ents=[], sheet=False)
    HINT = 'on your keyboard'
    seen = []
    for i in range(7):
      pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
      h = pg.inner_text('#capHint') if pg.locator('#capHint').count() else ''
      seen.append(HINT in h and pg.locator('#capHint').is_visible())
      if i == 0:
        pg.fill('#say', 'chai 40'); pg.wait_for_timeout(1300)
        check('L250 the hint goes while a preview shows', pg.inner_text('#quickPreview').strip() != '' and HINT not in pg.inner_text('#capHint'), pg.inner_text('#capHint'))
      closeL(pg)
    check('L250 the hint shows on the first 6 opens of Speak, not the 7th', seen == [True] * 6 + [False], seen)
    check('L250 …counted in kbHints', setv(pg).get('kbHints') == 7, setv(pg).get('kbHints'))
    c.close()

    # L337: the service worker keeps only good answers; a 404/500 during a deploy falls back to its copy
    c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True)
    c.route(lambda u: not u.startswith('http://localhost'), lambda r: r.abort())
    pg = c.new_page(); serr = []; pg.on('pageerror', lambda e: serr.append(str(e)))
    B2 = 'http://localhost:8817/'
    pg.goto(B2); pg.wait_for_timeout(300)
    if not pg.evaluate("'serviceWorker' in navigator"):
      print('skip', 'L337 service worker (this browser has no service workers here)')
    else:
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True, 'buckets': nb, 'trips': [], 'lastBackup': int(NOW)}
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, [ent(1, TODAY, 450, 'personal', 'Swiggy')]])
      # the app registers its worker only on https; here the test registers the same sw.js
      reg = pg.evaluate("navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).then(()=>true,e=>String(e))")
      ok = reg is True and wait_for(pg, "!!navigator.serviceWorker.controller", 8000)
      if not ok:
        pg.reload(); ok = wait_for(pg, "!!navigator.serviceWorker.controller", 8000)
      check('L337 the service worker installs and takes over', ok, reg)
      pg.wait_for_timeout(1000); pg.wait_for_load_state('load'); wait_for(pg, "!!(window.XT && window.__ledger)", 4000)  # the app reloads itself once a worker takes over
      FILES = ['app.js', 'styles.css', 'parser.js']
      SIZES = [os.path.getsize(os.path.join(APP, f)) for f in FILES]
      csize = lambda: pg.evaluate("fs=>caches.keys().then(k=>caches.open(k.find(n=>n.startsWith('sterling-v')))).then(c=>Promise.all(fs.map(u=>c.match(u).then(r=>r?r.arrayBuffer().then(x=>x.byteLength):0))))", FILES)
      check('L337 …and keeps app.js, styles.css and parser.js', csize() == SIZES, (csize(), SIZES))
      FAIL['app.js'] = 500; FAIL['styles.css'] = 404; FAIL['parser.js'] = 500
      pg.reload(); pg.wait_for_timeout(1200)
      runs = pg.evaluate("!!(window.XT && window.__ledger) && document.querySelector('#app') && document.querySelector('#app').innerText.length > 20")
      check('L337 (the server really did answer 500/404 for them)', {'app.js', 'styles.css', 'parser.js'} <= set(FAILED), FAILED)
      check('L337 app.js and parser.js answering 500, styles.css 404: the app still runs from the cache', bool(runs) and 'Swiggy' in pg.inner_text('#app'), pg.inner_text('body')[:200])
      css = pg.evaluate("getComputedStyle(document.querySelector('nav.tabs')).position")
      check('L337 …with its styles', css == 'fixed', css)
      kept = csize()
      check('L337 …and the cached copies were not replaced by the error pages', kept == SIZES, (kept, SIZES))
      check('L337 …with no page errors', not serr, serr)
      FAIL.clear()
      pg.evaluate("navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.map(r=>r.unregister())))")
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
  try: srv2.shutdown()
  except Exception: pass
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
