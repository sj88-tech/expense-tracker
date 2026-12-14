import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 baseline (part 5, browser): ledger lines no test checked yet, locked in on the 1.21 code.
#   L123  a 1.18 phone's plain-spending copy of a card bill: this phone keeps its own, re-sends it, then says why
#   L008  a person's page: "Record money you got back / paid back" opens the review filled in
#   L096  a title you type is never overwritten by re-parses, choice taps or Gemini
#   L325  setup's "Where do you live?" is guessed from the time zone
#         (Europe/* → "Europe (euro)" is left out: on 1.21 that guess picks Afghanistan · AFN, a bug reported in the sweep)
#   L098  what an entry row shows as its main line
#   L339  (with b122_5.js) the page's CSP really stops a call to a host it doesn't list
# The Node half (L066, L281, L339 static) is tests/b122_5.js.
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8814', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8814/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
GEMKEY = 'AIzaTEST-not-real-0000000000000000000'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
TODAY = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5, minutes=30))).date()  # the phone is in Asia/Kolkata
TD = TODAY.isoformat()
YD = (TODAY - datetime.timedelta(days=1)).isoformat()

def ent(i, amt, b, typ='expense', date=None, **k):
  x = {'id': i, 'date': date or TD, 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': '', 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

def wait_py(pg, fn, ms=5000):
  t = time.time()
  while time.time() - t < ms / 1000:
    if fn(): return True
    pg.wait_for_timeout(100)
  return False

def gem_body(out):
  return json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(out)}]}}]})

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(extra=None, ents=None, pull=None, sheet=True, gem=False, seed=True, tz='Asia/Kolkata'):
      S = {'posts': [], 'pull': pull, 'gem': [], 'held': [], 'hold': False, 'answer': None}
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
        if u.startswith('https://generativelanguage.googleapis.com/'):
          if ':generateContent' not in u: return r.fulfill(status=200, headers=H, body='{}')  # the warm-up
          S['gem'].append(r.request.post_data or '')
          if S['hold']: S['held'].append(r); return
          return r.fulfill(status=200, headers=H, body=gem_body(S['answer'] or {}))
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id=tz, accept_downloads=True, has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      if not seed:
        pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(600)
        return c, pg, S
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW), 'usdRate': 85, 'rateDate': TD}
      if sheet: ST['sheetUrl'] = SHEET
      ST.update(extra or {})
      pg.evaluate("([s,e,k])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);if(k)localStorage.setItem('xt_gemkey',k)}", [ST, ents or [], GEMKEY if gem else None])
      pg.reload(); pg.wait_for_timeout(900)
      return c, pg, S
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries)')
    tab = lambda pg, v: (pg.click(f'nav.tabs [data-v={v}]'), pg.wait_for_timeout(250))
    def upserts(S, i):
      out = []
      for body in S['posts']:
        for op in body.get('ops') or []:
          if op.get('op') == 'upsert' and op.get('id') == i: out.append(op)
      return out
    OLD_MSG = 'Another phone on your sheet still has the old Sterling'

    # ---------- L123: a 1.18 phone sends back a plain-spending copy of a card bill ----------
    mine = ent('cb1', 25000, 'transfers', 'transfer', date=YD, sub='Card bill', title='HDFC card bill', flowKind='bill', raw='paid hdfc card bill 25000')
    theirs = dict(mine, type='expense', bucket='misc', sub=None); theirs.pop('flowKind')
    c, pg, S = phone(ents=[mine], pull={'entries': [theirs]}, extra={})
    wait_for(pg, f"(JSON.parse(localStorage.xt_settings).flowGuard||{{}}).cb1", 4000); pg.wait_for_timeout(300)
    e = next((x for x in entv(pg) if x['id'] == 'cb1'), {})
    check('L123 this phone keeps its own card-bill copy (transfer, flowKind bill)', e.get('type') == 'transfer' and e.get('flowKind') == 'bill' and e.get('bucket') == 'transfers' and e.get('sub') == 'Card bill', e)
    ups = upserts(S, 'cb1')
    row = ups[-1]['row'] if ups else []
    data = json.loads(row[17]) if len(row) == 18 else {}
    check('L123 …and sends it back to the sheet', len(ups) == 1 and row[3] != 'Expense' and row[12] == 0 and data.get('type') == 'transfer' and data.get('flowKind') == 'bill', [len(ups), row[:6], row[12:16]])
    g = (setv(pg).get('flowGuard') or {}).get('cb1') or {}
    check('L123 …counting the re-send (1 of 5)', g.get('n') == 1 and g.get('at', 0) > NOW - 60000, g)
    check('L123 …with no notice yet on Home', OLD_MSG not in pg.inner_text('#app'))
    c.close()
    # within ten minutes of the last re-send: kept, but not sent again yet
    c, pg, S = phone(ents=[mine], pull={'entries': [theirs]}, extra={'flowGuard': {'cb1': {'n': 2, 'at': int(NOW - 60000)}}})
    wait_for(pg, 'JSON.parse(localStorage.xt_settings).lastSync > %d' % int(NOW + 1), 4000); pg.wait_for_timeout(300)
    e = next((x for x in entv(pg) if x['id'] == 'cb1'), {})
    g = (setv(pg).get('flowGuard') or {}).get('cb1') or {}
    check('L123 a minute after a re-send: still kept, not sent again yet', e.get('type') == 'transfer' and e.get('flowKind') == 'bill' and not upserts(S, 'cb1') and g.get('n') == 2, [e.get('type'), len(upserts(S, 'cb1')), g])
    c.close()
    # after five re-sends: once a day, and the notice says why
    c, pg, S = phone(ents=[mine], pull={'entries': [theirs]}, extra={'flowGuard': {'cb1': {'n': 5, 'at': int(NOW - 2 * 864e5)}}})
    shown = wait_for(pg, f"document.querySelector('#app').innerText.includes({json.dumps(OLD_MSG)})", 4000)
    e = next((x for x in entv(pg) if x['id'] == 'cb1'), {})
    g = (setv(pg).get('flowGuard') or {}).get('cb1') or {}
    check('L123 after five re-sends: the "Another phone… old Sterling" notice on Home', shown, pg.inner_text('#app')[:300])
    check('L123 …still kept here and sent again once a day (6th)', e.get('type') == 'transfer' and e.get('flowKind') == 'bill' and len(upserts(S, 'cb1')) == 1 and g.get('n') == 6, [e.get('type'), len(upserts(S, 'cb1')), g])
    c.close()
    # a different amount is a real change from the other phone: it's taken
    other = dict(theirs, amount=24000)
    c, pg, S = phone(ents=[mine], pull={'entries': [other]}, extra={})
    wait_for(pg, "JSON.parse(localStorage.xt_entries)[0].type === 'expense'", 4000)
    e = next((x for x in entv(pg) if x['id'] == 'cb1'), {})
    check('L123 control: a copy with a different amount is a real edit and is taken', e.get('type') == 'expense' and e.get('amount') == 24000 and not upserts(S, 'cb1'), [e.get('type'), e.get('amount')])
    c.close()

    # ---------- L008: a person's page, "Record money you got back / paid back" ----------
    LO = [ent('l1', 700, 'loans', 'lent', date=YD, person='Rahul', title='Movie tickets'), ent('l2', 500, 'loans', 'lent', date=YD, person='Rahul'),
          ent('l3', 900, 'loans', 'borrowed', date=YD, person='Priya')]
    c, pg, S = phone(ents=LO, sheet=False)
    page_today = pg.evaluate("(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})()")
    tab(pg, 'people'); pg.click('#app [data-act=person]:has-text("Rahul")'); pg.wait_for_timeout(250)
    btn = pg.locator('#layer [data-act=repay]')
    check('L008 Rahul owes you: the page offers "Record money you got back"', btn.count() == 1 and btn.inner_text().strip() == 'Record money you got back', btn.all_inner_texts())
    btn.click(); pg.wait_for_timeout(250)
    on = pg.eval_on_selector_all('#layer .types button.on', 'bs=>bs.map(b=>b.dataset.t)')
    check('L008 …the review opens with the full balance (1,200)', pg.input_value('#f_amt') == '1200', pg.input_value('#f_amt'))
    check('L008 …as "repaid to me", for Rahul, dated today', on == ['repaid_to_me'] and pg.input_value('#f_person') == 'Rahul' and pg.input_value('#f_date') == page_today == TD, [on, pg.input_value('#f_person'), pg.input_value('#f_date'), page_today])
    pg.click('#layer [data-act=save]'); pg.wait_for_timeout(300)
    r = [x for x in entv(pg) if x['type'] == 'repaid_to_me']
    check('L008 …saving it settles Rahul', len(r) == 1 and r[0]['amount'] == 1200 and r[0]['person'] == 'Rahul' and r[0]['date'] == TD, r)
    pg.evaluate("document.querySelector('#layer [data-act=close]') && document.querySelector('#layer [data-act=close]').click()"); pg.wait_for_timeout(200)
    tab(pg, 'home'); tab(pg, 'people'); pg.click('#app [data-act=person]:has-text("Rahul")'); pg.wait_for_timeout(250)
    check('L008 …and a settled person has no repay button', pg.locator('#layer [data-act=repay]').count() == 0 and 'Settled' in pg.inner_text('#layer'))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    pg.click('#app [data-act=person]:has-text("Priya")'); pg.wait_for_timeout(250)
    btn = pg.locator('#layer [data-act=repay]')
    check('L008 you owe Priya: "Record money you paid back"', btn.count() == 1 and btn.inner_text().strip() == 'Record money you paid back', btn.all_inner_texts())
    btn.click(); pg.wait_for_timeout(250)
    on = pg.eval_on_selector_all('#layer .types button.on', 'bs=>bs.map(b=>b.dataset.t)')
    check('L008 …the review: 900, "repaid by me", Priya, today', pg.input_value('#f_amt') == '900' and on == ['repaid_by_me'] and pg.input_value('#f_person') == 'Priya' and pg.input_value('#f_date') == TD, [pg.input_value('#f_amt'), on, pg.input_value('#f_person'), pg.input_value('#f_date')])
    c.close()

    # ---------- L096: a title you type stays ----------
    GA = {'type': 'expense', 'amount': 450, 'bucket': 'personal', 'sub': 'Food', 'title': 'Food delivery order', 'note': '', 'confident': True}
    c, pg, S = phone(sheet=False, gem=True)
    S['answer'] = GA
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(300); pg.fill('#say', 'swiggy 450')
    got = wait_for(pg, "document.querySelector('#quickPreview') && document.querySelector('#quickPreview').innerText.includes('Food delivery order')", 5000)
    check('L096 control: with no title typed, Gemini\'s title lands on the card', got, pg.inner_text('#quickPreview') if pg.locator('#quickPreview').count() else '')
    c.close()
    c, pg, S = phone(sheet=False, gem=True)
    S['answer'] = GA; S['hold'] = True
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(300); pg.fill('#say', 'swiggy 450')
    wait_py(pg, lambda: S['held'], 5000); pg.wait_for_timeout(200); asked = len(S['held'])
    check('L096 Gemini is asked about the note (answer held back for now)', asked == 1, [len(S['gem']), len(S['held'])])
    pg.click('#quickPreview .btn[data-act=quickedit]'); pg.wait_for_timeout(250)
    pg.fill('#f_title', 'Team lunch')
    pg.click('#layer [data-act=dtype][data-t=refund]'); pg.wait_for_timeout(150)
    pg.click('#layer [data-act=dtype][data-t=expense]'); pg.wait_for_timeout(150)
    check('L096 changing the type and back keeps the typed title', pg.input_value('#f_title') == 'Team lunch', pg.input_value('#f_title'))
    pg.click('#layer [data-act=picker]'); pg.wait_for_timeout(200)
    pg.click('#pickerSheet [data-act=pickb][data-b=household]'); pg.wait_for_timeout(150)
    pg.locator('#pickerSheet [data-act=picks][data-b=household]').first.click(); pg.wait_for_timeout(200)
    check('L096 picking another bucket keeps the typed title', pg.input_value('#f_title') == 'Team lunch' and 'Household' in pg.inner_text('#layer [data-act=picker]'), [pg.input_value('#f_title'), pg.inner_text('#layer [data-act=picker]')])
    for h in S['held']: h.fulfill(status=200, headers=H, body=gem_body(GA))
    S['held'] = []; pg.wait_for_timeout(700)
    check('L096 Gemini\'s late answer doesn\'t change the typed title or bucket', pg.input_value('#f_title') == 'Team lunch' and 'Household' in pg.inner_text('#layer [data-act=picker]'), [pg.input_value('#f_title'), pg.inner_text('#layer [data-act=picker]')])
    pg.click('#layer [data-act=save]'); pg.wait_for_timeout(400)
    es = entv(pg)
    check('L096 …and it is saved as "Team lunch" in Household', len(es) == 1 and es[0]['title'] == 'Team lunch' and es[0]['bucket'] == 'household', es)
    c.close()
    # a note with two things: a title typed on one row survives Gemini's answer for the whole list
    c, pg, S = phone(sheet=False, gem=True)
    S['hold'] = True
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(300); pg.fill('#say', 'coffee 200 and cab 300')
    wait_for(pg, "document.querySelectorAll('#quickPreview [data-act=manyedit]').length >= 2", 3000); wait_py(pg, lambda: S['held'], 5000); pg.wait_for_timeout(200)
    check('L096 (list) Gemini is asked about the list (answer held back)', len(S['held']) == 1, [len(S['gem']), len(S['held'])])
    pg.locator('#quickPreview .mmain[data-act=manyedit][data-i="0"]').click(); pg.wait_for_timeout(250)
    pg.fill('#f_title', 'Morning espresso')
    pg.click('#layer [data-act=manyback]'); pg.wait_for_timeout(300)
    LA = {'entries': [{'type': 'expense', 'amount': 200, 'bucket': 'personal', 'sub': 'Food', 'title': 'Cafe visit', 'confident': True},
                      {'type': 'expense', 'amount': 300, 'bucket': 'personal', 'sub': 'Commute', 'title': 'Taxi ride', 'confident': True}]}
    for h in S['held']: h.fulfill(status=200, headers=H, body=gem_body(LA))
    S['held'] = []; S['hold'] = False; S['answer'] = LA
    wait_for(pg, "document.querySelector('#quickPreview').innerText.includes('Taxi ride')", 3000)
    qtxt = pg.inner_text('#quickPreview')
    check('L096 (list) Gemini\'s title lands on the row you didn\'t touch', 'Taxi ride' in qtxt, qtxt)
    check('L096 (list) …but the row you titled keeps your title', 'Morning espresso' in qtxt and 'Cafe visit' not in qtxt, qtxt)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(500)
    titles = sorted(x['title'] for x in entv(pg))
    check('L096 (list) …and both are saved that way', titles == ['Morning espresso', 'Taxi ride'], titles)
    c.close()

    # ---------- L325: setup guesses where you live from the time zone ----------
    def setup_guess(tz):
      c, pg, S = phone(seed=False, tz=tz)
      ok = wait_for(pg, "!!document.querySelector('#su_country')", 3000)
      v = pg.input_value('#su_country') if ok else None
      return c, pg, v
    c, pg, v = setup_guess('Asia/Singapore')
    check('L325 Asia/Singapore → Singapore is picked', v == 'sg', v)
    pg.fill('#su_name', 'Asha')
    for _ in range(5): pg.click('#layer [data-act=su_next]'); pg.wait_for_timeout(150)
    st = setv(pg)
    check('L325 …and finishing setup makes SGD home money, the Singapore pack and home time zone', st.get('setupDone') and st.get('home') == 'SGD' and st.get('homeCountry') == 'sg' and st.get('homePack') == 'sg' and st.get('homeTz') == 'Asia/Singapore', {k: st.get(k) for k in ['setupDone', 'home', 'homeCountry', 'homePack', 'homeTz']})
    c.close()
    c, pg, v = setup_guess('Pacific/Fiji')
    check('L325 a time zone it doesn\'t know (Pacific/Fiji) → India', v == 'in', v)
    c.close()
    c, pg, v = setup_guess('Europe/London')
    check('L325 Europe/London → United Kingdom (not the euro)', v == 'gb', v)
    c.close()
    c, pg, v = setup_guess('Asia/Kolkata')
    check('L325 Asia/Kolkata → India', v == 'in', v)
    c.close()

    # ---------- L098: what an entry row shows as its main line ----------
    RW = [ent('r1', 450, 'personal', sub='Food', title='Swiggy dinner', note='with Priya', raw='swiggy dinner 450', createdAt=6),
          ent('r2', 1200, 'household', sub='Shopping', note='Bought a floor lamp', raw='lamp 1200', createdAt=5),
          ent('r3', 230, 'personal', sub='Commute', raw='uber to office 230', createdAt=4),
          ent('r4', 800, 'loans', 'lent', person='Kabir', createdAt=3),
          ent('r5', 640, 'household', sub='Grocery', createdAt=2),
          ent('r6', 99, 'gifts', createdAt=1)]
    c, pg, S = phone(ents=RW, sheet=False)
    main = lambda pg, i: pg.evaluate(f"(()=>{{const r=document.querySelector('#app [data-act=edit][data-id={i}] .t');return r?r.innerText.trim():null}})()")
    check('L098 a title wins over the note and what you said', main(pg, 'r1') == 'Swiggy dinner', main(pg, 'r1'))
    check('L098 no title: the note', main(pg, 'r2') == 'Bought a floor lamp', main(pg, 'r2'))
    check('L098 no title or note (an old entry): what you said, without the amount', main(pg, 'r3') == 'Uber to office', main(pg, 'r3'))
    check('L098 a loan with nothing else: the person', main(pg, 'r4') == 'Kabir', main(pg, 'r4'))
    check('L098 nothing but a sub-bucket: the sub-bucket', main(pg, 'r5') == 'Grocery', main(pg, 'r5'))
    tab(pg, 'activity')
    check('L098 nothing but a bucket: the bucket\'s name (on Activity)', main(pg, 'r6') == 'Gifts', main(pg, 'r6'))
    c.close()

    # ---------- L339: the CSP is in force in the page ----------
    c, pg, S = phone(sheet=False)
    v = pg.evaluate("""async () => { const seen = []; document.addEventListener('securitypolicyviolation', e => seen.push((e.effectiveDirective || e.violatedDirective) + ' ' + e.blockedURI));
      let threw = false; try { await fetch('https://api.example.com/x'); } catch (_) { threw = true; }
      await new Promise(r => setTimeout(r, 300)); return { threw, seen }; }""")
    check('L339 a call to a host the CSP doesn\'t list is refused by the page', v['threw'] and any(s.startswith('connect-src') and 'example.com' in s for s in v['seen']), v)
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
