import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22.1: the owner's three fixes.
#  S  ✕ on a Siri card is about that one note: it deletes it (Undo), it never goes to the sheet, and every new note still shows.
#  A  the same check on every Needs-you card: removing one card never hides the next problem of its kind.
#  P  "Coffee at CCD, 500 for netflix": two things, one amount. Both stay; the coffee says "No amount".
#  Y  Sync now says "Syncing…" at once, then "✓ Synced" (or that it couldn't), on Home and in Settings → Backup.
import subprocess, time, json, datetime, re
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8799', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8799/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
T = datetime.date.today(); M = T.strftime('%Y-%m')
D = lambda d: f'{M}-{d:02d}'

def ent(i, d, amt, b, title, typ='expense', **k):
  x = {'id': 'e%d' % i, 'date': D(d), 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x
ENTS = [ent(1, 1, 18000, 'household', 'Rent'), ent(2, 1, 850, 'personal', 'Swiggy'), ent(3, 1, 300, 'personal', 'Cab')]

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(50)
  return False

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(extra=None, ents=None, waiting=None, sheet=True, queue=None):
      # S['hold']: posts wait in S['held'] until the test lets them go; S['fail']: posts fail
      S = {'posts': [], 'waiting': waiting or [], 'fail': False, 'hold': False, 'held': []}
      def answer(r):
        if S['fail']: return r.fulfill(status=500, headers=H, body='{"ok":false}')
        body = json.loads(r.request.post_data or '{}'); S['posts'].append(body)
        if body.get('waitDone'): S['waiting'] = [n for n in S['waiting'] if n['id'] not in body['waitDone']]
        return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': 1, 'ctxSaved': True, 'waiting': S['waiting']}))
      S['answer'] = answer
      def router(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'):
          if r.request.method == 'GET':
            if 'pull=1' in u:
              if S['fail']: return r.fulfill(status=500, headers=H, body='{"ok":false}')
              return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': S['waiting']}))
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
          if S['hold']: S['held'].append(r); return
          return answer(r)
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'lastBackup': int(NOW)}
      if sheet: ST['sheetUrl'] = SHEET
      ST.update(extra or {})
      pg.evaluate("([s,e,q])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);if(q)localStorage.xt_queue=JSON.stringify(q)}", [ST, ents or ENTS, queue])
      pg.reload(); pg.wait_for_timeout(900)
      return c, pg, S
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries)')
    notes = lambda pg: [n['id'] for n in pg.evaluate("JSON.parse(localStorage.xt_siriwait||'[]')")]
    cards = lambda pg: pg.evaluate("[...document.querySelectorAll('#needsYou .nyc')].map(c=>c.dataset.card)")
    snk = lambda pg: pg.inner_text('#toast') if pg.locator('#toast').count() else ''
    def closeL(pg):
      if pg.locator('#layer [data-act=close]').count(): pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    def home(pg):
      closeL(pg)
      if pg.evaluate("!!(document.querySelector('#layer')||{}).children?.length"): pg.reload(); pg.wait_for_timeout(900); closeL(pg)
      pg.click('nav.tabs [data-v=home]'); pg.wait_for_timeout(250)
    sent_text = lambda S: json.dumps([x.get('ops') for x in S['posts'] if x.get('ops')])
    W = lambda i, text, ago=60000: {'id': i, 'text': text, 'at': int(NOW - ago)}

    # ---------- S: Siri notes, one card each ----------
    c, pg, S = phone(waiting=[W('w1', 'chai 40', 120000), W('w2', 'dosa 90')])
    pg.wait_for_timeout(600); home(pg)
    cs = cards(pg)
    check('S two notes: two cards on Home, one per note', cs == ['siri:w1', 'siri:w2'], cs)
    t = pg.inner_text('#needsYou')
    check('S …each shows its own words and when it came ("From Siri, 2 minutes ago")', 'chai 40' in t and 'dosa 90' in t and 'From Siri, 2 minutes ago' in t and 'From Siri, 1 minute ago' in t, t)
    check('S …the sheet was told this phone has them (they leave the sheet\'s waiting list)', any(set(x.get('waitDone') or []) >= {'w1', 'w2'} for x in S['posts']), S['posts'])
    pg.click('#needsYou [data-act=nyx][data-k="siri:w1"]'); pg.wait_for_timeout(450)
    check('S ✕ on one note: that card goes; "Deleted “chai 40” from Siri" with Undo', cards(pg) == ['siri:w2'] and 'Deleted “chai 40” from Siri' in snk(pg) and pg.locator('#toast [data-act=undo]').count() == 1, (cards(pg), snk(pg)))
    check('S …the note is gone from this phone, the other is still waiting', notes(pg) == ['w2'], notes(pg))
    check('S …nothing is hidden for 14 days (no "siri" key at all)', not any(k == 'siri' or k.startswith('siri') for k in (setv(pg).get('nyHide') or {})), setv(pg).get('nyHide'))
    pg.locator('#toast [data-act=undo]').click(); pg.wait_for_timeout(300)
    check('S Undo brings that note back, in its place', cards(pg) == ['siri:w1', 'siri:w2'] and notes(pg) == ['w1', 'w2'], (cards(pg), notes(pg)))
    pg.click('#needsYou [data-act=nyx][data-k="siri:w1"]'); pg.wait_for_timeout(3600)
    check('S the deleted note was never sent to the sheet\'s Log', 'chai' not in sent_text(S), sent_text(S))
    # a new note from Siri after ✕: it shows (the bug: it stayed hidden for 14 days)
    S['waiting'] = [W('w1', 'chai 40', 120000), W('w3', 'auto 70', 5000)]  # the sheet still lists w1 (another phone, or the ack got lost)
    pg.evaluate('XT.sync && XT.sync()') if pg.evaluate('!!(window.XT&&XT.sync)') else None
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(250); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(250)
    pg.click('#layer [data-act=sync]'); wait_for(pg, "!document.querySelector('#layer [data-act=sync][disabled]')"); pg.wait_for_timeout(300)
    home(pg)
    cs = cards(pg)
    check('S a NEW note after ✕ shows on Home as usual', 'siri:w3' in cs, cs)
    check('S …the deleted one doesn\'t come back, even though the sheet listed it again', 'siri:w1' not in cs and 'w1' not in notes(pg), (cs, notes(pg)))
    # Remind me later: only that note
    pg.click('#needsYou [data-act=nylater][data-k="siri:w2"]'); pg.wait_for_timeout(250)
    pg.click('#pickerSheet [data-act=nylaterok][data-n="1"]'); pg.wait_for_timeout(450)
    cs = cards(pg)
    check('S Remind me later on one note hides only that note', 'siri:w2' not in cs and 'siri:w3' in cs and 'Back on Home tomorrow.' in snk(pg), (cs, snk(pg)))
    pg.wait_for_timeout(3300)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(250)
    t = pg.inner_text('#layer')
    check('S Settings still counts every note waiting (2 notes waiting)', '2 notes waiting' in t, t[:600])
    closeL(pg); home(pg)
    # Review on a card opens that very note
    pg.click('#needsYou .nyc[data-card="siri:w3"] [data-act=sirichk]'); pg.wait_for_timeout(500)
    check('S Review on a card opens that note on Speak', pg.is_visible('#say') and pg.input_value('#say') == 'auto 70', pg.input_value('#say') if pg.locator('#say').count() else '')
    # Delete on Speak: Undo works too
    pg.click('[data-act=siridel]'); pg.wait_for_timeout(400)
    check('S Delete on Speak: gone, with Undo', 'w3' not in notes(pg) and pg.locator('#toast [data-act=undo]').count() == 1, (notes(pg), snk(pg)))
    pg.locator('#toast [data-act=undo]').click(); pg.wait_for_timeout(300)
    check('S …Undo keeps it', 'w3' in notes(pg), notes(pg))
    check('S no page errors', not errs, errs); errs.clear()
    c.close()

    # a phone that pressed ✕ in 1.22: the old "siri" key (and "backup", "sheet") no longer hide anything
    c, pg, S = phone(waiting=[W('w5', 'coffee 120')], extra={'nyHide': {'siri': int(NOW + 10 * 864e5), 'sheet': int(NOW + 10 * 864e5), 'backup': int(NOW + 10 * 864e5)}})
    pg.wait_for_timeout(600); home(pg)
    check('S after the update: a note hidden by 1.22\'s ✕ shows again', 'siri:w5' in cards(pg), cards(pg))
    check('S …and the old keys are gone', not set(setv(pg).get('nyHide') or {}) & {'siri', 'sheet', 'backup'}, setv(pg).get('nyHide'))
    c.close()

    # ---------- A: every Needs-you card is about the very thing ----------
    old9 = int(NOW - 9 * 864e5)
    c, pg, S = phone(sheet=False, extra={'lastBackup': old9, 'unbacked': ['e1', 'e2'], 'unbackedSince': old9})
    k = next((x for x in cards(pg) if x.startswith('backup:')), '')
    check('A backup card is about this spell since the last backup', k == f'backup:{old9}', cards(pg))
    pg.click(f'#needsYou [data-act=nyx][data-k="{k}"]'); pg.wait_for_timeout(3600)
    check('A …✕: off Home', not any(x.startswith('backup:') for x in cards(pg)), cards(pg))
    # she backs up, then 8 days of new entries: a new spell, so the card is back
    old8 = int(NOW - 8 * 864e5)
    pg.evaluate("t=>{const s=JSON.parse(localStorage.xt_settings);s.lastBackup=t;s.unbacked=['e3'];s.unbackedSince=t;localStorage.xt_settings=JSON.stringify(s)}", old8); pg.reload(); pg.wait_for_timeout(700)
    check('A a new spell without a backup shows again (✕ was for the old one)', f'backup:{old8}' in cards(pg), cards(pg))
    c.close()
    Q = [{'op': 'upsert', 'id': 'e9', 'entry': ent(9, 1, 120, 'personal', 'Coffee'), 'at': int(NOW - 5 * 3600e3)}]
    c, pg, S = phone(ents=ENTS + [ent(9, 1, 120, 'personal', 'Coffee')], queue=Q, extra={'lastSync': int(NOW - 2 * 864e5)})
    S['fail'] = True; pg.evaluate("q=>{localStorage.xt_queue=JSON.stringify(q)}", Q); pg.reload(); pg.wait_for_timeout(900)
    k = next((x for x in cards(pg) if x.startswith('sheet:')), '')
    check('A stuck sheet card is about this stuck spell', k == f'sheet:{Q[0]["at"]}', cards(pg))
    pg.click(f'#needsYou [data-act=nyx][data-k="{k}"]'); pg.wait_for_timeout(3600)
    check('A …✕: off Home', not any(x.startswith('sheet:') for x in cards(pg)), cards(pg))
    # it syncs, then gets stuck again later: a new card
    Q2 = [{'op': 'upsert', 'id': 'e10', 'entry': ent(10, 1, 90, 'personal', 'Tea'), 'at': int(NOW - 4 * 3600e3)}]
    pg.evaluate("q=>{localStorage.xt_queue=JSON.stringify(q)}", Q2); pg.reload(); pg.wait_for_timeout(900)
    check('A stuck again later: the card is back', f'sheet:{Q2[0]["at"]}' in cards(pg), cards(pg))
    c.close()

    # ---------- P: two things, one amount ----------
    c, pg, S = phone()
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(250)
    pg.fill('#say', 'Coffee at CCD, 500 for netflix'); pg.wait_for_timeout(900)
    t = pg.inner_text('#quickPreview')
    check('P "Coffee at CCD, 500 for netflix": two entries, not one ₹500 coffee', '2 entries' in t or t.count('Coffee') == 1 and 'Netflix' in t, t)
    check('P …Netflix ₹500, the coffee says "No amount"', 'Netflix' in t and '₹500' in t and 'No amount' in t, t)
    pg.click('#quickPreview [data-act=manysave]') if pg.locator('#quickPreview [data-act=manysave]').count() else pg.click('#quickPreview [data-act=quicksave]')
    pg.wait_for_timeout(600)
    check('P …Save all asks for the coffee\'s amount instead of saving ₹500 coffee', not any(e['title'].lower().startswith('coffee') for e in entv(pg)), [e['title'] for e in entv(pg)])
    c.close()

    # ---------- Y: Sync now says it's working ----------
    Q = [{'op': 'upsert', 'id': 'e9', 'entry': ent(9, 1, 120, 'personal', 'Coffee'), 'at': int(NOW - 60000)}]
    c, pg, S = phone(ents=ENTS + [ent(9, 1, 120, 'personal', 'Coffee')], queue=Q)
    S['hold'] = True
    pg.evaluate("q=>{localStorage.xt_queue=JSON.stringify(q)}", Q); pg.reload(); pg.wait_for_timeout(900)
    t = pg.inner_text('#syncLine') if pg.locator('#syncLine').count() else ''
    check('Y Home: "N changes haven’t reached your sheet yet … Sync now"', 'reached your sheet yet' in t and 'Sync now' in t, t)
    pg.click('#syncLine [data-act=sync]'); pg.wait_for_timeout(120)
    t = pg.inner_text('#syncLine') if pg.locator('#syncLine').count() else ''
    check('Y tap: at once "Syncing N changes to your sheet…" with a spinner', re.search(r'Syncing \d+ changes? to your sheet…', t) and pg.locator('#syncLine .spin').count() == 1, t)
    pg.click('#syncLine', force=True); pg.wait_for_timeout(100)
    wait_for(pg, '1', 600); [S['answer'](r) for r in S['held']]; S['held'].clear(); S['hold'] = False
    ok = wait_for(pg, "(document.querySelector('#syncLine')||{}).innerText?.includes('✓ Synced to your sheet')", 4000)
    check('Y …then "✓ Synced to your sheet"', ok, pg.inner_text('#syncLine') if pg.locator('#syncLine').count() else '')
    pg.wait_for_timeout(3300)
    check('Y …which goes after 3 seconds', pg.locator('#syncLine').count() == 0)
    # Settings → Backup's button
    pg.evaluate("q=>{localStorage.xt_queue=JSON.stringify(q)}", Q); pg.reload(); pg.wait_for_timeout(900)
    S['hold'] = True
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(250); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(250)
    btn = pg.locator('#layer [data-act=sync]')
    btn.click(); pg.wait_for_timeout(120)
    check('Y Settings → Backup: the button says "Syncing…" at once, and can\'t be tapped twice', 'Syncing…' in btn.inner_text() and btn.is_disabled(), btn.inner_text())
    wait_for(pg, '1', 600); [S['answer'](r) for r in S['held']]; S['held'].clear(); S['hold'] = False
    ok = wait_for(pg, "(document.querySelector('#layer [data-act=sync]')||{}).innerText?.includes('✓ Synced')", 4000)
    check('Y …then "✓ Synced"', ok, btn.inner_text())
    pg.wait_for_timeout(3300)
    check('Y …then back to "Sync now"', pg.locator('#layer [data-act=sync]').inner_text().strip() == 'Sync now', pg.locator('#layer [data-act=sync]').inner_text())
    closeL(pg)
    # it fails: the line says so, the button says Try again
    pg.evaluate("q=>{localStorage.xt_queue=JSON.stringify(q)}", Q); S['fail'] = True; pg.reload(); pg.wait_for_timeout(900)
    pg.click('#syncLine [data-act=sync]')
    ok = wait_for(pg, "(document.querySelector('#syncLine')||{}).innerText?.includes('Couldn’t reach your sheet')", 4000)
    t = pg.inner_text('#syncLine') if pg.locator('#syncLine').count() else ''
    check('Y fails: "Couldn’t reach your sheet. Your changes are safe on this phone." and "Try again"', ok and 'safe on this phone' in t and 'Try again' in t, t)
    check('Y no page errors', not errs, errs)
    c.close()
    b.close()
finally:
  srv.terminate()

print('\n' + ('ALL OK' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
