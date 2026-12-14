import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 baseline (part 4, in the browser): ledger lines that no test checked yet, on 1.21 as it is. The parser half is b122_4.js.
#   L114  counted card bill → spending in Misc; salary to your own account stays income (through Speak and Save)
#   L341  entries from the sheet or a backup: only valid ones come in, rebuilt by cleanEntry (lengths, currency, bucket id, flowKind, billId)
#   L095  saved entries have no raw dictation; "You said" only on Review of a new entry, never when editing
#   L336  service worker: updateViaCache 'none', update() at start and when visible; one reload on a new controller, none while Speak/Log is open
#   L174  ✨ Suggest: only with Gemini on, needs a name, appends deduped words, says so when Gemini can't
#   L241  touch-action: manipulation (no double-tap zoom); full-screen overlay children never shrink
# Chromium: python -X utf8 tests/b122_4.py · WebKit: python -X utf8 tests/on_webkit.py tests/b122_4.py
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8813', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8813/'
HTTPS = 'https://sterling.test/'  # served from the repo by the page route, so the app sees https (the worker is registered only there)
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
T = datetime.date.today(); M = T.strftime('%Y-%m'); DAY = T.day
D = lambda d: f'{M}-{d:02d}'
GKEY = 'AIzaTESTKEY0000000000000000000000000000'

def ent(i, d, amt, b, title, typ='expense', **k):
  x = {'id': 'e%d' % i, 'date': D(d), 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'createdAt': 1}; x.update(k); return x

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

# L341: what the sheet (or a backup file) hands back. 1e999 is Infinity once read, which JSON can't say directly.
LONG_ID = 'g2' + 'x' * 70
REMOTE = [
  {'id': 'g1', 'date': D(1), 'type': 'expense', 'amount': 1500, 'currency': 'xx1', 'bucket': 'per$onal!', 'sub': 'Food', 'title': 'T' * 200, 'note': 'n' * 500,
   'person': 'P' * 100, 'flowKind': 'bill', 'billId': 'b-net_1!', 'createdAt': 5},
  {'id': LONG_ID, 'date': D(1), 'type': 'expense', 'amount': 840, 'currency': 'USD', 'origAmount': 10, 'rate': 84, 'bucket': 'personal', 'sub': 'S' * 60, 'title': 'Course', 'flowKind': 'evil', 'createdAt': 6},
  {'id': 'g3', 'date': D(1), 'type': 'income', 'amount': 900, 'currency': 'usd', 'bucket': '', 'title': 'Northwind', 'createdAt': 7},
  {'id': 'x1', 'date': D(1), 'type': 'gift', 'amount': 100, 'currency': 'INR', 'bucket': 'personal', 'title': 'Bad type'},
  {'id': 'x2', 'date': D(1), 'type': 'expense', 'amount': '500', 'currency': 'INR', 'bucket': 'personal', 'title': 'Text amount'},
  {'id': 'x3', 'date': D(1), 'type': 'expense', 'amount': '__INF__', 'currency': 'INR', 'bucket': 'personal', 'title': 'Endless amount'},
  {'id': 'x4', 'date': '01/12/2026', 'type': 'expense', 'amount': 100, 'currency': 'INR', 'bucket': 'personal', 'title': 'Bad date'},
  {'id': 'x5', 'date': f'{M}-1', 'type': 'expense', 'amount': 100, 'currency': 'INR', 'bucket': 'personal', 'title': 'Short date'},
  {'date': D(1), 'type': 'expense', 'amount': 100, 'currency': 'INR', 'bucket': 'personal', 'title': 'No id'},
]
def remote_json(extra):
  return json.dumps(dict(extra, entries=REMOTE)).replace('"__INF__"', '1e999')

try:
  with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def phone(extra=None, ents=None, pull=None, sheet=True, base=BASE, gem=None, init=None):
      S = {'posts': [], 'pull': pull, 'raw': None, 'gem': gem, 'gemreq': []}
      def router(r):
        u = r.request.url
        if u.startswith(HTTPS):
          path = u[len(HTTPS):].split('?')[0].split('#')[0] or 'index.html'
          f = os.path.join(APP, *path.split('/'))
          return r.fulfill(path=f) if os.path.isfile(f) else r.fulfill(status=404, body='')
        if u.startswith('https://script.google.com/'):
          if r.request.method == 'GET':
            if 'pull=1' in u:
              body = {'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}
              if S['pull']: body.update(S['pull'])
              return r.fulfill(status=200, headers=H, body=S['raw'](body) if S['raw'] else json.dumps(body))
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
          S['posts'].append(json.loads(r.request.post_data or '{}'))
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': 1, 'ctxSaved': True}))
        if u.startswith('https://generativelanguage.googleapis.com/'):
          if r.request.method == 'POST' and ':generateContent' in u:
            S['gemreq'].append(r.request.post_data or '')
            g = S['gem']
            if g is None: return r.fulfill(status=500, headers=H, body='{"error":{"code":500,"message":"Internal"}}')
            return r.fulfill(status=200, headers=H, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(g)}]}}]}))
          return r.fulfill(status=200, headers=H, body='{"name":"models/x"}')
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      if init: c.add_init_script(init)
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(base); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW)}
      if sheet: ST['sheetUrl'] = SHEET
      ST.update(extra or {})
      pg.evaluate("([s,e,k])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);if(k)localStorage.xt_gemkey=k}", [ST, ents or [], GKEY if gem not in (None, False) else ''])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg, S
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries)')
    def closeL(pg):
      if pg.locator('#layer [data-act=close]').count(): pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    tab = lambda pg, v: (pg.click(f'nav.tabs [data-v={v}]'), pg.wait_for_timeout(250))
    def speak(pg, text):
      pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
      pg.fill('#say', text); pg.wait_for_timeout(1300)

    # ---- L114: through Speak and Save ----
    c, pg, S = phone(ents=[ent(1, 1, 300, 'personal', 'Tea')])
    speak(pg, 'card bill 15000')
    has_q = pg.locator('#quickPreview [data-act=flowpick][data-v=no]').count() == 1
    check('L114 Speak "card bill 15000" asks whether it is already logged spending', has_q, pg.inner_text('#quickPreview')[:300])
    if has_q:
      pg.click('#quickPreview [data-act=flowpick][data-v=no]'); pg.wait_for_timeout(200)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = [x for x in entv(pg) if x['amount'] == 15000]
    check('L114 …answered No (count it), it is saved as spending in Misc', len(e) == 1 and e[0]['type'] == 'expense' and e[0]['bucket'] == 'misc' and not e[0].get('sub'), e)
    closeL(pg)
    speak(pg, 'salary 50000 to my SBI account')
    q = pg.inner_text('#quickPreview')
    check('L114 Speak "salary 50000 to my SBI account" asks nothing about moving money', pg.locator('#quickPreview [data-act=flowpick]').count() == 0, q[:300])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    e = [x for x in entv(pg) if x['amount'] == 50000]
    check('L114 …and is saved as income', len(e) == 1 and e[0]['type'] == 'income', e)
    closeL(pg)
    c.close()

    # ---- L341: entries from the sheet ----
    def cleaned(es, name):
      by = {x['id']: x for x in es}
      g1 = by.get('g1') or {}; g2 = by.get(LONG_ID[:60]) or {}; g3 = by.get('g3') or {}
      check(f'L341 {name}: only the three valid entries come in (bad type, text or endless amount, bad date, no id are dropped)',
            sorted(k for k in by if k != 'e1') == sorted(['g1', LONG_ID[:60], 'g3']), sorted(by))
      check(f'L341 {name}: title ≤80, note ≤400, person ≤60', len(g1.get('title', '')) == 80 and len(g1.get('note', '')) == 400 and len(g1.get('person') or '') == 60,
            [len(g1.get('title', '')), len(g1.get('note', '')), len(g1.get('person') or '')])
      check(f'L341 {name}: id ≤60, sub ≤40, bucket id cleaned, empty bucket → misc', LONG_ID not in by and len(g2.get('sub') or '') == 40 and g1.get('bucket') == 'peronal' and g3.get('bucket') == 'misc',
            [len(g2.get('sub') or ''), g1.get('bucket'), g3.get('bucket')])
      check(f'L341 {name}: currency must be a 3-letter code, else home ("xx1", "usd" → INR; USD kept with its rate)',
            g1.get('currency') == 'INR' and g3.get('currency') == 'INR' and g2.get('currency') == 'USD' and g2.get('origAmount') == 10 and g2.get('rate') == 84, [g1.get('currency'), g3.get('currency'), g2.get('currency')])
      check(f'L341 {name}: flowKind and billId kept (cleaned); an unknown flowKind is dropped',
            g1.get('flowKind') == 'bill' and g1.get('billId') == 'bnet_1' and g2.get('flowKind') is None and 'billId' not in g2, [g1.get('flowKind'), g1.get('billId'), g2.get('flowKind')])
    c, pg, S = phone(ents=[ent(1, 1, 300, 'personal', 'Tea')])
    S['raw'] = lambda body: remote_json(body)
    pg.reload()
    ok = wait_for(pg, "JSON.parse(localStorage.xt_entries).some(e=>e.id==='g1')", 8000)
    check('L341 the sheet\'s entries arrive on the next open', ok)
    cleaned(entv(pg), 'from the sheet')
    c.close()
    c, pg, S = phone(ents=[ent(1, 1, 300, 'personal', 'Tea')], sheet=False)
    f = os.path.join(os.environ.get('TEMP', '.'), 'sterling_b122_4_backup.json')
    open(f, 'w', encoding='utf-8').write(remote_json({'app': 'sterling', 'learn': {}}))
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(200)
    pg.set_input_files('#restore', f); pg.wait_for_timeout(700)
    cleaned(entv(pg), 'from a backup')
    c.close()

    # ---- L095: no raw dictation on saved entries; "You said" only on Review of a new entry ----
    old = ent(7, 1, 120, 'personal', 'Auto', raw='auto to the station 120')
    c, pg, S = phone(ents=[old])
    long = 'had lunch with the team at the office canteen today and it was 450 rupees'
    speak(pg, long)
    pg.click('#quickPreview [data-act=quickedit]'); pg.wait_for_timeout(300)
    rv = pg.inner_text('#layer')
    check('L095 Review of a new dictated entry shows "You said: …" with your words', 'You said:' in rv and long in rv, rv[-400:])
    pg.click('#layer [data-act=save]'); pg.wait_for_timeout(400)
    new = [x for x in entv(pg) if x['amount'] == 450]
    check('L095 …the saved entry keeps no raw dictation field', len(new) == 1 and 'raw' not in new[0], new)
    pg.wait_for_timeout(1000)  # 1.22: "✓ Saved" shows on the button for a moment, then it's back to Speak
    closeL(pg); closeL(pg)
    tab(pg, 'activity')
    if new:
      pg.click(f"#app [data-act=edit][data-id=\"{new[0]['id']}\"]"); pg.wait_for_timeout(300)
      rv = pg.inner_text('#layer')
      check('L095 …editing it shows no "You said"', pg.locator('#layer .overlay').count() == 1 and 'You said' not in rv, rv[-300:])
      closeL(pg)
    pg.click('#app [data-act=edit][data-id=e7]'); pg.wait_for_timeout(300)
    rv = pg.inner_text('#layer')
    check('L095 …nor does editing an older entry that still carries raw words', pg.locator('#layer .overlay').count() == 1 and 'You said' not in rv and 'auto to the station' not in rv, rv[-300:])
    closeL(pg)
    c.close()

    # ---- L336: the service worker and the one reload ----
    SWFAKE = """(() => { sessionStorage.__loads = String((+sessionStorage.__loads || 0) + 1);
      if (!navigator.serviceWorker) return; window.__reg = []; window.__upd = 0;
      const fake = { update() { window.__upd++; return Promise.resolve(); } };
      navigator.serviceWorker.register = function (u, o) { window.__reg.push([String(u), o ? o.updateViaCache : null]); return Promise.resolve(fake); };
    })();"""
    c, pg, S = phone(ents=[ent(1, 1, 300, 'personal', 'Tea')], base=HTTPS, init=SWFAKE)
    st = pg.evaluate("({p: location.protocol, sw: 'serviceWorker' in navigator, reg: window.__reg || null, upd: window.__upd || 0})")
    if not st['sw']:
      print('skip', 'L336 service worker checks (no navigator.serviceWorker in this browser here)', st)
    else:
      check('L336 on https the worker is registered once, with updateViaCache "none"', st['p'] == 'https:' and st['reg'] == [['sw.js', 'none']], st)
      check('L336 …and update() runs at start', st['upd'] >= 1, st)
      u0 = pg.evaluate('window.__upd')
      pg.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(100)
      u1 = pg.evaluate('window.__upd')
      pg.evaluate("Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'visible'});document.dispatchEvent(new Event('visibilitychange'))"); pg.wait_for_timeout(100)
      u2 = pg.evaluate('window.__upd')
      check('L336 …and again whenever the app becomes visible (not when hidden)', u1 == u0 and u2 == u0 + 1, [u0, u1, u2])
      loads = lambda: int(pg.evaluate('sessionStorage.__loads'))
      fire = "navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))"
      # (Log › Type is left out: it reloads and loses what you typed. Reported as a finding in the 1.22 sweep.)
      for m in ['speak', 'scan']:
        n0 = loads()
        pg.click(f'#app [data-act=capture][data-m={m}]'); pg.wait_for_timeout(250)
        box = '#say' if pg.locator('#say').count() else None
        if box: pg.fill(box, 'chai 40')
        pg.evaluate(fire); pg.wait_for_timeout(900)
        kept = pg.locator('#layer .overlay').count() == 1 and (not box or pg.input_value(box) == 'chai 40')
        check(f'L336 a new worker while Log › {m.capitalize()} is open: no reload' + (', your words stay' if box else ''), loads() == n0 and kept, [n0, loads(), kept])
        closeL(pg); pg.wait_for_timeout(150)
        if loads() != n0: break
      n0 = loads()
      pg.evaluate(fire + ';' + fire); pg.wait_for_timeout(300)
      pg.wait_for_load_state('load'); pg.wait_for_timeout(700)
      n1 = loads()
      check('L336 on Home a new worker reloads the app exactly once', n1 == n0 + 1, [n0, n1])
    c.close()

    # ---- L174: ✨ Suggest ----
    c, pg, S = phone(extra={'aiOn': False}, gem=False)
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(200)
    pg.click('[data-act=editbucket][data-b=new]'); pg.wait_for_timeout(200)
    check('L174 no ✨ Suggest when Gemini is off', pg.locator('#layer [data-act=bsuggest]').count() == 0 and pg.locator('#b_name').count() == 1)
    c.close()
    GEM = {'words': ['Vet', 'kibble', 'dog food', 'groomer', 'kibble'], 'subs': [{'name': 'Grooming', 'words': ['nail trim', 'Bath', 'haircut']}]}
    c, pg, S = phone(extra={'aiOn': True}, gem=GEM)
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(200)
    pg.click('[data-act=editbucket][data-b=new]'); pg.wait_for_timeout(200)
    check('L174 ✨ Suggest shows when Gemini is on', pg.locator('#layer [data-act=bsuggest]').count() == 1)
    pg.click('#layer [data-act=bsuggest]'); pg.wait_for_timeout(300)
    check('L174 …it needs a name first (and asks Gemini nothing)', 'Give the bucket a name first' in pg.inner_text('#layer') and not S['gemreq'], pg.inner_text('#layer')[:200])
    pg.fill('#b_name', 'Pets'); pg.fill('#b_words', 'vet, dog food')
    pg.fill('#newSub', 'Grooming'); pg.click('#layer [data-act=addsub]'); pg.wait_for_timeout(200)
    pg.fill('[data-subw="0"]', 'bath')
    pg.click('#layer [data-act=bsuggest]')
    wait_for(pg, "document.querySelector('#b_words') && document.querySelector('#b_words').value.includes('kibble')", 5000)
    w = pg.input_value('#b_words'); sw = pg.input_value('[data-subw="0"]') if pg.locator('[data-subw="0"]').count() else ''
    check('L174 …words are added after yours, without repeats', w == 'vet, dog food, kibble, groomer', w)
    check('L174 …a sub-bucket\'s words too', sw == 'bath, nail trim, haircut', sw)
    rq = S['gemreq'][-1] if S['gemreq'] else ''
    check('L174 …Gemini is told the bucket and to avoid your other buckets\' topics', 'Pets' in rq and 'Household' in rq and 'Grooming' in rq, rq[:200])
    check('L174 …the name and words are not saved until you save the bucket', not any(x.get('label') == 'Pets' for x in setv(pg)['buckets']))
    S['gem'] = None
    pg.click('#layer [data-act=bsuggest]')
    ok = wait_for(pg, "document.querySelector('#layer').innerText.includes('Gemini couldn’t suggest anything right now')", 6000)
    check('L174 …when Gemini fails: "Gemini couldn’t suggest anything right now", words left as they were', ok and pg.input_value('#b_words') == 'vet, dog food, kibble, groomer', pg.inner_text('#layer')[:300])
    c.close()

    # ---- L241: no double-tap zoom; overlay children never shrink ----
    c, pg, S = phone(ents=[ent(1, 1, 300, 'personal', 'Tea')])
    ta = pg.evaluate("['html','body','nav.tabs button','#app button'].map(s=>{const e=document.querySelector(s);return e?getComputedStyle(e).touchAction:null})")
    check('L241 touch-action is "manipulation" on html, body and buttons (double-tap zoom off)', ta == ['manipulation'] * 4, ta)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    ta2 = pg.evaluate("['#say','#layer button'].map(s=>{const e=document.querySelector(s);return e?getComputedStyle(e).touchAction:null})")
    check('L241 …and on the Speak box and its buttons', ta2 == ['manipulation'] * 2, ta2)
    closeL(pg)
    pg.click('#app [data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(200)
    pg.click('[data-act=editbucket][data-b=new]'); pg.wait_for_timeout(250)
    ov = pg.evaluate("""(()=>{const o=document.querySelector('#layer .overlay');const k=[...o.children];
      return {n:k.length, shrink:[...new Set(k.filter(x=>!x.style.flex).map(x=>getComputedStyle(x).flexShrink))], spacers:k.filter(x=>x.style.flex).map(x=>x.style.flex+':'+x.childElementCount), squeezed:k.filter(x=>x.scrollHeight>x.clientHeight+1&&getComputedStyle(x).overflowY==='visible').length,
              scrolls:o.scrollHeight>o.clientHeight}})()""")
    check('L241 every child of a full-screen overlay has flex-shrink 0 (only the empty flex:1 spacer may give way)', ov['n'] > 10 and ov['shrink'] == ['0'] and all(x.endswith(':0') for x in ov['spacers']), ov)
    check('L241 …so a long screen (New bucket) scrolls instead of squeezing its rows', ov['scrolls'] and ov['squeezed'] == 0, ov)
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
