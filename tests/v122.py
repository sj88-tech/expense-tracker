import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22's new features: Recently deleted (the bin next to Search in Activity), the Needs-you cards (✕, swipe, Remind me later),
# the Backup screen, and the owner's six decisions on the sweep's open questions.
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
    def phone(extra=None, ents=None, pull=None, sheet=True, fail=False):
      S = {'posts': [], 'pull': pull, 'fail': fail}
      def router(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'):
          if r.request.method == 'GET':
            if 'pull=1' in u:
              body = {'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': 120, 'waiting': []}
              if S['pull']: body.update(S['pull'])
              return r.fulfill(status=200, headers=H, body=json.dumps(body))
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': 120}))
          if S.get('fail'): return r.fulfill(status=500, headers=H, body='{"ok":false}')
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

    swdel = lambda pg, i: pg.evaluate("id=>{const b=document.querySelector('[data-act=swdel][data-id=\"'+id+'\"]');if(!b)throw new Error('no row '+id);b.click()}", i)
    binv = lambda pg: [b['e'][0]['id'] for b in (setv(pg).get('bin') or [])]
    badge = lambda pg: pg.inner_text('#binN').strip() if pg.locator('#binN').count() else ''
    ids = lambda pg: sorted(e['id'] for e in entv(pg))
    ENTS = [ent(1, 1, 18000, 'household', 'Rent'), ent(2, 1, 850, 'personal', 'Swiggy'), ent(3, 1, 2400, 'household', 'Groceries'), ent(4, 1, 300, 'personal', 'Cab')]
    sure = lambda pg: pg.wait_for_timeout(3300)

    # ---------- D: Recently deleted ----------
    c, pg, S = phone(ents=ENTS)
    tab(pg, 'activity')
    check('D the bin sits next to Search, with no count when empty', pg.locator('.srch #actSearch').count() == 1 and pg.locator('.srch [data-act=binopen]').count() == 1 and badge(pg) == '')
    swdel(pg, 'e2'); pg.wait_for_timeout(250)
    t = pg.inner_text('#app .undoC') if pg.locator('#app .undoC').count() else (pg.inner_text('#toast') if pg.locator('#toast').count() else '')
    check('D delete keeps its Undo, and says it\'s in Recently deleted for 7 days', 'Recently deleted for 7 days' in t and pg.locator('[data-act=undo]').count() >= 1, t)
    check('D the bin shows 1', badge(pg) == '1' and binv(pg) == ['e2'] and 'e2' not in ids(pg), badge(pg))
    pg.locator('[data-act=undo]').first.click(); pg.wait_for_timeout(300)
    check('D Undo brings it back and it leaves the bin', 'e2' in ids(pg) and badge(pg) == '', badge(pg))
    swdel(pg, 'e2'); sure(pg); swdel(pg, 'e4'); sure(pg)
    check('D two deleted: the bin shows 2', badge(pg) == '2' and sorted(binv(pg)) == ['e2', 'e4'], (badge(pg), binv(pg)))
    pg.click('[data-act=binopen]'); pg.wait_for_timeout(250)
    rows = pg.locator('#binList [data-act=binitem]')
    tt = pg.inner_text('#layer .overlay')
    check('D Recently deleted lists both, newest first, with "Gone in 7 days"', rows.count() == 2 and rows.nth(0).get_attribute('data-id') == 'e4' and 'Gone in 7 days' in tt and 'Recently deleted' in tt and '7 days' in tt, tt[:300])
    check('D …and they don\'t count in your totals', all(i not in ids(pg) for i in ('e2', 'e4')))
    rows.nth(0).click(); pg.wait_for_timeout(250)
    sh = pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() else ''
    check('D tapping one: Restore · Restore and edit · Delete now', 'Restore' in sh and 'Restore and edit' in sh and 'Delete now' in sh and 'Cab' in sh, sh)
    pg.click('#pickerSheet [data-act=binrestore]:not([data-edit])'); pg.wait_for_timeout(300)
    check('D Restore: back in Activity, out of the bin, the list shows 1', 'e4' in ids(pg) and binv(pg) == ['e2'] and pg.locator('#binList [data-act=binitem]').count() == 1)
    t = pg.inner_text('#toast') if pg.locator('#toast').count() else ''
    check('D …says so', 'Restored Cab' in t, t)
    pg.wait_for_timeout(1500)
    check('D …and the restored entry goes to the sheet again', any(o.get('op') == 'upsert' and o.get('id') == 'e4' for x in S['posts'] for o in x.get('ops') or []))
    pg.click('#binList [data-act=binitem]'); pg.wait_for_timeout(200)
    pg.click('#pickerSheet [data-act=binrestore][data-edit]'); pg.wait_for_timeout(400)
    check('D Restore and edit: the entry opens to edit', 'e2' in ids(pg) and pg.locator('#layer [data-act=save]').count() == 1 and 'Edit entry' in pg.inner_text('#layer') and 'Swiggy' in pg.evaluate("[...document.querySelectorAll('#layer input')].map(i=>i.value).join('|')"), pg.inner_text('#layer')[:100])
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(300)
    check('D …closing it goes back to Recently deleted, now empty', pg.locator('#binEmpty').count() == 1, pg.inner_text('#layer')[:200] if pg.locator('#layer .overlay').count() else 'no layer')
    closeL(pg)
    # Delete now, and Delete all now
    swdel(pg, 'e2'); sure(pg); swdel(pg, 'e3'); sure(pg); swdel(pg, 'e4'); sure(pg)
    pg.click('[data-act=binopen]'); pg.wait_for_timeout(200)
    pg.click('#binList [data-act=binitem][data-id=e3]'); pg.wait_for_timeout(200); pg.click('#pickerSheet [data-act=binpurge]'); pg.wait_for_timeout(200)
    sh = pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() else ''
    check('D Delete now asks first: "Delete Groceries for good?"', 'Delete Groceries for good?' in sh and 'can’t get it back' in sh, sh)
    pg.click('#pickerSheet [data-act=binpurgeok]'); pg.wait_for_timeout(300)
    s = setv(pg)
    check('D …gone for good, remembered so the other phone drops it too', sorted(binv(pg)) == ['e2', 'e4'] and 'e3' in (s.get('binGone') or {}) and 'e3' not in ids(pg))
    pg.wait_for_timeout(1500)
    ctxs = [x['ctx'] for x in S['posts'] if x.get('ctx')]
    last = ctxs[-1] if ctxs else {}
    check('D the sheet gets the bin and what was deleted for good', 'e3' in (last.get('binGone') or {}) and sorted(b['e'][0]['id'] for b in last.get('bin') or []) == ['e2', 'e4'], (last.get('binGone'), [b['e'][0]['id'] for b in last.get('bin') or []]))
    vw = [x['views'] for x in S['posts'] if x.get('views')]
    rd = (vw[-1] if vw else {}).get('Recently deleted') or {}
    check('D …and a "Recently deleted" tab on the sheet lists them', len(rd.get('rows') or []) == 3 and rd['rows'][0][0] == 'Deleted on' and {r[2] for r in rd['rows'][1:]} == {'Swiggy', 'Cab'}, rd.get('rows'))
    pg.click('[data-act=binall]'); pg.wait_for_timeout(200)
    check('D Delete all now asks first', 'Delete all 2 for good?' in (pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() else ''))
    pg.click('#pickerSheet [data-act=binallok]'); pg.wait_for_timeout(300)
    check('D …and empties it', binv(pg) == [] and pg.locator('#binEmpty').count() == 1)
    closeL(pg); c.close()

    # ---------- D: 7 days, the other phone, splits, trips ----------
    old = int(NOW - 8 * 864e5); recent = int(NOW - 2 * 864e5)
    BIN = [{'at': old, 'e': [ent(7, 1, 99, 'personal', 'Old one')]}, {'at': recent, 'e': [ent(8, 1, 120, 'personal', 'Coffee')]}]
    c, pg, S = phone(ents=ENTS, extra={'bin': BIN})
    tab(pg, 'activity')
    check('D after 7 days it\'s gone for good; 2 days old: "Gone in 5 days"', binv(pg) == ['e8'] and badge(pg) == '1')
    pg.click('[data-act=binopen]'); pg.wait_for_timeout(200)
    check('D …"Gone in 5 days"', 'Gone in 5 days' in pg.inner_text('#binList'), pg.inner_text('#binList'))
    closeL(pg); c.close()

    # the other phone deleted e2 (gone from the sheet, which had it) and has e9 in its bin; e3 was deleted for good there
    pullX = {'entries': [ent(1, 1, 18000, 'household', 'Rent'), ent(3, 1, 2400, 'household', 'Groceries'), ent(4, 1, 300, 'personal', 'Cab')],
             'ctx': {'setupAt': 0, 'bin': [{'at': recent, 'e': [ent(9, 1, 450, 'personal', 'Lunch')]}], 'binGone': {'e10': int(NOW)}}}
    c, pg, S = phone(ents=ENTS, pull=pullX, extra={'bin': [{'at': recent, 'e': [ent(10, 1, 70, 'personal', 'Chai')]}]})
    pg.evaluate("localStorage.xt_seen=JSON.stringify(['e1','e2','e3','e4'])")
    pg.reload(); pg.wait_for_timeout(2500)
    tab(pg, 'activity')
    bb = sorted(binv(pg))
    check('D the other phone\'s deletes land here: what it deleted, and its bin', 'e2' not in ids(pg) and 'e2' in bb and 'e9' in bb, bb)
    check('D …and what it deleted for good leaves this bin', 'e10' not in bb, bb)
    c.close()

    # a split: its loans come back with it; a trip deleted with its entries: they come back without the trip
    SPL = [ent(1, 1, 18000, 'household', 'Rent'),
           ent(21, 1, 400, 'personal', 'Dinner', group='g1', splitN=3, splitTotal=1200),
           ent(22, 1, 400, 'personal', '', typ='lent', person='Rahul', group='g1'), ent(23, 1, 400, 'personal', '', typ='lent', person='Priya', group='g1')]
    c, pg, S = phone(ents=SPL)
    tab(pg, 'activity'); swdel(pg, 'e21'); sure(pg)
    check('D a split goes to the bin as one, with its loans', binv(pg) == ['e21'] and len(setv(pg)['bin'][0]['e']) == 3 and ids(pg) == ['e1'], setv(pg).get('bin'))
    pg.click('[data-act=binopen]'); pg.wait_for_timeout(200)
    check('D …"with its split"', 'with its split' in pg.inner_text('#binList'))
    pg.click('#binList [data-act=binitem]'); pg.wait_for_timeout(200); pg.click('#pickerSheet [data-act=binrestore]:not([data-edit])'); pg.wait_for_timeout(300)
    check('D Restore brings back the split and both loans', ids(pg) == ['e1', 'e21', 'e22', 'e23'])
    closeL(pg); c.close()

    # ---------- N: Needs you ----------
    # 1.22.1: keys name the very thing (backup:<since>, sheet:<oldest>, file:<month>, rate:USD:<typed at>); these checks read the kind
    kind = lambda k: k.split(':')[0] if k.split(':')[0] in ('backup', 'sheet', 'file', 'siri') else ':'.join(k.split(':')[:2]) if k.startswith('rate:') else k
    cards = lambda pg: [kind(k) for k in pg.evaluate("[...document.querySelectorAll('#needsYou .nyc')].map(c=>c.dataset.card)")]
    snk = lambda pg: pg.inner_text('#toast') if pg.locator('#toast').count() else ''
    hide = lambda pg: {kind(k): v for k, v in (setv(pg).get('nyHide') or {}).items()}
    BILL = [bill('bnet', 'Netflix', 649, 'personal', DAY)]
    old9 = int(NOW - 9 * 864e5)
    c, pg, S = phone(ents=ENTS, sheet=False, extra={'bills': BILL, 'lastBackup': old9, 'unbacked': ['e1', 'e2'], 'unbackedSince': old9})
    cs = cards(pg)
    check('N no sheet: the backup card and the bill card, backup first', cs[:2] == ['backup', f'bill:bnet:{M}'], cs)
    t = pg.inner_text('#needsYou')
    check('N each card: ✕, the main button, and "Remind me later"', pg.locator('#needsYou .nyc .x').count() == 2 and pg.locator('#needsYou .nyc .later').count() == 2 and t.count('Remind me later') == 2 and 'Back up' in t and 'Log it' in t, t)
    check('N the Home bill card has no "Not this month" any more', pg.locator('#needsYou [data-act=billskip]').count() == 0 and 'Not this month' not in t)
    pg.click('#needsYou [data-act=nyx][data-k^="backup:"]'); pg.wait_for_timeout(450)
    check('N ✕ on the backup card: off Home, "Back in 14 days if it’s still not done"', 'backup' not in cards(pg) and 'Back in 14 days if it’s still not done' in snk(pg) and 'Settings → Backup' in snk(pg), snk(pg))
    h = hide(pg).get('backup', 0)
    check('N …for 14 days', abs(h - (NOW + 14 * 864e5)) < 3600e3, h)
    pg.locator('[data-act=undo]').first.click(); pg.wait_for_timeout(300)
    check('N Undo puts it back', 'backup' in cards(pg) and 'backup' not in hide(pg))
    pg.click('#needsYou [data-act=nyx][data-k^="backup:"]'); pg.wait_for_timeout(3500)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(300)
    row = pg.locator('#layer [data-act=setsec][data-s=sheet]')
    check('N while it is off Home, Settings → Backup has a dot', row.count() == 1 and row.locator('.dot').count() == 1)
    row.click(); pg.wait_for_timeout(300)
    check('N …and the Backup screen still says so', pg.locator('#backupNudge').count() == 1 and '9 days not backed up' in pg.inner_text('#backupNudge'), pg.inner_text('#layer')[:300])
    pg.reload(); pg.wait_for_timeout(700)
    # the bill: ✕ is for this month only and doesn't skip it
    k = f'bill:bnet:{M}'
    pg.click(f'#needsYou [data-act=nyx][data-k="{k}"]'); pg.wait_for_timeout(450)
    check('N ✕ on a bill: "Removed from Home for this month. It’s still on your bills."', 'Removed from Home for this month. It’s still on your bills.' in snk(pg), snk(pg))
    check('N …the bill isn\'t skipped, and is back next month', not (setv(pg).get('billSkips') or {}).get('bnet') and hide(pg).get(k, 0) > NOW + 3600e3 and pg.locator('#needsYou').count() == 0)
    pg.locator('[data-act=undo]').first.click(); pg.wait_for_timeout(300)
    # Remind me later
    pg.click(f'#needsYou [data-act=nylater][data-k="{k}"]'); pg.wait_for_timeout(250)
    sh = pg.inner_text('#pickerSheet')
    check('N Remind me later: Tomorrow · In 3 days · In 7 days', all(x in sh for x in ('Tomorrow', 'In 3 days', 'In 7 days')) and 'week' not in sh, sh)
    pg.click('#pickerSheet [data-act=nylaterok][data-n="3"]'); pg.wait_for_timeout(450)
    until = hide(pg).get(k, 0); want = datetime.datetime.combine(T + datetime.timedelta(days=3), datetime.time()).timestamp() * 1000
    check('N …"Back on Home in 3 days." and it is off Home till then', 'Back on Home in 3 days.' in snk(pg) and abs(until - want) < 2 * 3600e3 and k not in cards(pg), (snk(pg), until, want))
    pg.wait_for_timeout(3300)
    # when the time is up, it's back
    pg.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings); for (const k in s.nyHide) s.nyHide[k]=Date.now()-1000; localStorage.xt_settings=JSON.stringify(s)}"); pg.reload(); pg.wait_for_timeout(700)
    check('N when the time is up, both cards are back', cards(pg)[:2] == ['backup', k], cards(pg))
    # swipe left: the same as ✕
    box = pg.locator(f'#needsYou .nyc[data-card="{k}"] .grow').bounding_box()
    pg.mouse.move(box['x'] + 150, box['y'] + 10); pg.mouse.down(); pg.mouse.move(box['x'] + 100, box['y'] + 12, steps=4); pg.mouse.move(box['x'] - 60, box['y'] + 12, steps=6); pg.mouse.up(); pg.wait_for_timeout(500)
    check('N swiping a card left takes it off Home, with Undo', k not in cards(pg) and k in hide(pg) and 'Removed from Home for this month' in snk(pg), (cards(pg), snk(pg)))
    c.close()

    # with the Google Sheet: no iCloud card, even after an earlier Daily; the Backup screen puts the sheet first
    old40 = int(NOW - 40 * 864e5)
    c, pg, S = phone(ents=ENTS, extra={'backupRemind': 'daily', 'lastBackup': old40, 'unbacked': ['e1', 'e2'], 'unbackedSince': old40})
    check('N sheet connected: Home never asks for an iCloud backup (an earlier Daily turns itself off)', 'backup' not in cards(pg) and pg.locator('#app .bk').count() == 0, cards(pg))
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(300); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(300)
    t = pg.inner_text('#layer .overlay')
    check('N Backup: Google Sheet first, "Your main copy", up to date', t.index('Google Sheet') < t.index('Extra copy on iCloud Drive') and 'Your main copy' in t and 'up to date' in t, t[:500])
    check('N …the file is an optional extra, reminder Off (picked) or Monthly', 'optional' in t.lower() and 'remind me to save a file' in t.lower() and pg.locator('#layer [data-act=remind][data-m=off].on').count() == 1 and pg.locator('#layer [data-act=remind][data-m=monthly]').count() == 1 and pg.locator('#layer [data-act=remind][data-m=daily]').count() == 0)
    pg.click('#layer [data-act=remind][data-m=monthly]'); pg.wait_for_timeout(200)
    pg.reload(); pg.wait_for_timeout(700)
    cs = cards(pg)
    check('N Monthly with a sheet: an everyday "Save this month’s extra copy" card (no file yet this month)', 'file' in cs and 'extra copy' in pg.inner_text('#needsYou'), cs)
    c.close()
    c, pg, S = phone(ents=ENTS, sheet=False)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(300); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(300)
    t = pg.inner_text('#layer .overlay')
    check('N no sheet: the file first, then "Get a live copy in Google Sheets"', t.index('Back up now') < t.index('Get a live copy in Google Sheets') and pg.locator('#layer [data-act=remind][data-m=daily]').count() == 1, t[:400])
    c.close()

    # the Google Sheet is stuck: changes waiting 3 hours or more
    Q = [{'op': 'upsert', 'id': 'e9', 'entry': ent(9, 1, 120, 'personal', 'Coffee'), 'at': int(NOW - 5 * 3600e3)}]
    c, pg, S = phone(ents=ENTS + [ent(9, 1, 120, 'personal', 'Coffee')], fail=True, extra={'lastSync': int(NOW - 2 * 864e5)})
    pg.evaluate("q=>{localStorage.xt_queue=JSON.stringify(q)}", Q); pg.reload(); pg.wait_for_timeout(1200)
    t = pg.inner_text('#sheetStuck') if pg.locator('#sheetStuck').count() else ''
    check('N stuck sheet: "Your Google Sheet hasn’t updated since …" · N changes waiting · Sync now', 'Your Google Sheet hasn’t updated since' in t and re.search(r'\d+ changes? waiting', t) and 'Sync now' in t, t)
    pg.click('#needsYou [data-act=nyx][data-k^="sheet:"]'); pg.wait_for_timeout(450)
    check('N …a critical card: back in 14 days', 'Back in 14 days' in snk(pg) and 'sheet' not in cards(pg))
    c.close()

    # Siri notes: a critical card, "Review"
    c, pg, S = phone(ents=ENTS, pull={'waiting': [{'id': 'w1', 'text': 'chai 40', 'at': int(NOW - 60000)}]})
    pg.wait_for_timeout(1500); closeL(pg); tab(pg, 'home')
    t = pg.inner_text('#siriWaiting') if pg.locator('#siriWaiting').count() else ''
    check('N Siri card (1.22.1: one per note): "From Siri, N minutes ago" with Review, ✕ and Remind me later', 'From Siri, ' in t and 'minute' in t and 'chai 40' in t and 'Review' in t and pg.locator('#siriWaiting .x').count() == 1, t)
    c.close()
    # ---------- X: the owner's six decisions ----------
    def typein(pg, text, wait=800):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')
    newest = lambda pg, n: [(e['type'], e['amount'], e.get('title'), e.get('person'), e.get('date')) for e in sorted(entv(pg), key=lambda e: e.get('createdAt') or 0)[-n:]]
    def save(pg):
      pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(1300)
    LENT = ent(20, 1, 800, 'loans', 'Lent to Rahul', typ='lent', person='Rahul')
    PRI = [ent(21, 1, 200, 'loans', 'Lent to Priya', typ='lent', person='Priya'), ent(22, 1, 200, 'loans', 'Priya paid back', typ='repaid_to_me', person='Priya')]
    c, pg, S = phone(ents=ENTS + [LENT] + PRI)
    # 1b
    cd = typein(pg, 'settled with rahul 500')
    check('X 1b "Settled with Rahul 500" when he owes you: read as Rahul paid you, and the card says which way', 'Settled with Rahul: which way?' in cd and 'People shows Rahul owes you ₹800' in cd and pg.get_attribute('#quickPreview [data-act=whopick][data-v=in]', 'aria-pressed') == 'true', cd)
    save(pg)
    check('X 1b …saved as Got back from Rahul, not spending', newest(pg, 1)[0][:2] == ('repaid_to_me', 500) and newest(pg, 1)[0][3] == 'Rahul', newest(pg, 1))
    cd = typein(pg, 'settled with priya 300')
    check('X 1b nothing open with Priya: read as you paid her, and you can flip it', 'People shows nothing open with Priya' in cd and pg.get_attribute('#quickPreview [data-act=whopick][data-v=out]', 'aria-pressed') == 'true', cd)
    pg.click('#quickPreview [data-act=whopick][data-v=in]'); pg.wait_for_timeout(250); save(pg)
    check('X 1b …flipped: Priya paid you', newest(pg, 1)[0][:2] == ('repaid_to_me', 300) and newest(pg, 1)[0][3] == 'Priya', newest(pg, 1))
    cd = typein(pg, 'settled the electricity bill 900')
    check('X 1b "settled the electricity bill" is not about a person: no question', 'which way?' not in cd, cd)
    # 3a
    cd = typein(pg, 'rahul paid 500 for lunch')
    check('X 3a "Rahul paid 500 for lunch" asks: Not my spending · I owe Rahul · I\'ll pay my half', 'Did Rahul pay for you?' in cd and 'Not my spending' in cd and 'I owe Rahul' in cd and 'I’ll pay my half' in cd, cd)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(300)
    check('X 3a …Save waits for an answer', 'Pick one first' in pg.inner_text('#layer') and pg.is_visible('#say'), pg.inner_text('#quickPreview')[:200])
    pg.click('#quickPreview [data-act=whopick][data-v=half]'); pg.wait_for_timeout(250); save(pg)
    check('X 3a I\'ll pay my half: ₹250 spending, and you owe Rahul ₹250', sorted(x[:2] for x in newest(pg, 2)) == [('borrowed', 250), ('expense', 250)], newest(pg, 2))
    typein(pg, 'rahul paid 500 for lunch'); pg.click('#quickPreview [data-act=whopick][data-v=owe]'); pg.wait_for_timeout(250); save(pg)
    check('X 3a I owe Rahul: borrowed ₹500, no spending', newest(pg, 1)[0][:2] == ('borrowed', 500) and newest(pg, 1)[0][3] == 'Rahul', newest(pg, 1))
    typein(pg, 'priya paid 600 for dinner'); pg.click('#quickPreview [data-act=whopick][data-v=none]'); pg.wait_for_timeout(250)
    cd = pg.inner_text('#quickPreview'); save(pg)
    check('X 3a Not my spending: kept, but out of your spending', newest(pg, 1)[0][:2] == ('transfer', 600) and 'Paid by Priya · not spending' in cd, [newest(pg, 1), cd])
    cd = typein(pg, 'lunch 500 split with rahul')
    check('X 3a a split you said asks nothing', 'Did Rahul pay for you?' not in cd, cd)
    # 2a
    n0 = len(entv(pg))
    cd = typein(pg, 'dinner 1200 split with rahul, cab 300, snacks 150')
    check('X 2a a split said with other things: 3 rows, the dinner shows the split', '3 entries' in cd and 'Split · Rahul owes you ₹600' in cd and 'Cab' in cd and 'Snacks' in cd and 'Make it one entry' not in cd, cd)
    pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(1300)
    got = sorted((e['type'], e['amount'], e.get('title')) for e in entv(pg)[n0:])
    check('X 2a …saves every item: dinner (your ₹600 + Rahul owes ₹600), cab 300, snacks 150', got == sorted([('expense', 600, 'Dinner'), ('lent', 600, 'Split: Dinner'), ('expense', 300, 'Cab'), ('expense', 150, 'Snacks')]), got)
    cd = typein(pg, 'dinner 1200 split with rahul, my share 600')
    check('X 2a "…, my share 600" is still one split entry', 'entries' not in cd.split('\n')[0], cd)
    # 4b
    cd = typein(pg, 'gym 1500 every month on the 28th' if DAY < 28 else 'gym 1500 every month on the 2nd')
    save(pg)
    e = sorted(entv(pg), key=lambda e: e.get('createdAt') or 0)[-1]
    check('X 4b a new bill "on the Nth": today\'s payment is dated today; the Nth is the due day', e['date'] == T.isoformat() and any(bl.get('name') == 'Gym' and bl.get('day') in (28, 2) for bl in setv(pg).get('bills') or []), [e['date'], setv(pg).get('bills')])
    typein(pg, 'water 300 every month on the 3rd, paid yesterday'); save(pg)
    e = sorted(entv(pg), key=lambda e: e.get('createdAt') or 0)[-1]
    check('X 4b …another day said too ("paid yesterday"): that day', e['date'] == (T - datetime.timedelta(days=1)).isoformat(), e['date'])
    c.close()

    # 5a: a typed rate is kept; a week old: an everyday card and a Settings line, one tap back to today's rate
    LIVE = {'result': 'success', 'rates': {'USD': 1 / 90.0, 'THB': 1 / 2.5, 'SGD': 1 / 65.0}}
    c, pg, S = phone(ents=ENTS, extra={'rates': {'USD': 80}, 'usdRate': 80, 'ratesFor': 'INR', 'rateDate': '2000-01-01', 'myRates': {'USD': {'rate': 80, 'at': int(NOW - 2 * 864e5)}}})
    c.route('https://open.er-api.com/**', lambda r: r.fulfill(status=200, headers=H, body=json.dumps(LIVE)))
    pg.reload(); pg.wait_for_timeout(1500)
    st = setv(pg)
    check('X 5a the daily lookup ran, but your typed USD rate stays (₹80)', st.get('rateDate') == T.isoformat() and st['rates']['USD'] == 80 and abs(st['ratesLive']['USD'] - 90) < 0.01 and st['rates'].get('THB') == 2.5, [st.get('rateDate'), st['rates'].get('USD'), st.get('ratesLive', {}).get('USD')])
    check('X 5a …two days old: no card yet', 'rate:USD' not in cards(pg))
    pg.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings);s.myRates.USD.at=Date.now()-8*864e5;localStorage.xt_settings=JSON.stringify(s)}"); pg.reload(); pg.wait_for_timeout(1200)
    t = pg.inner_text('#rateCard') if pg.locator('#rateCard').count() else ''
    check('X 5a a week old: everyday card "Your USD rate is a week old" · Use today\'s rate · ✕ · Remind me later', 'Your USD rate is a week old' in t and 'Use today’s rate' in t and 'Remind me later' in t and '₹90' in t, t)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(300)
    pg.locator('#layer').get_by_text('Money & travel').first.click(); pg.wait_for_timeout(300)
    t = pg.inner_text('#layer [data-rateline=USD]') if pg.locator('#layer [data-rateline=USD]').count() else ''
    check('X 5a …and a line in Settings → Money & travel', 'Your USD rate is a week old' in t and 'Use today’s rate?' in t, t)
    pg.click('#layer [data-act=ratetoday][data-c=USD]'); pg.wait_for_timeout(500)
    st = setv(pg)
    check('X 5a one tap: today\'s rate, the line goes', abs(st['rates']['USD'] - 90) < 0.01 and not (st.get('myRates') or {}).get('USD') and abs(pg.input_value('#layer input[data-rate=USD]') and float(pg.input_value('#layer input[data-rate=USD]')) - 90) < 0.01 and pg.locator('#layer [data-rateline=USD]').count() == 0, st['rates']['USD'])
    pg.locator('[data-act=undo]').first.click(); pg.wait_for_timeout(300)
    st = setv(pg)
    check('X 5a …Undo puts your rate back', st['rates']['USD'] == 80 and (st.get('myRates') or {}).get('USD', {}).get('rate') == 80, st['rates']['USD'])
    pg.fill('#layer input[data-rate=USD]', ''); pg.locator('#layer input[data-rate=USD]').dispatch_event('change'); pg.wait_for_timeout(300)
    st = setv(pg)
    check('X 5a clearing the box goes back to today\'s rate', abs(st['rates']['USD'] - 90) < 0.01 and not (st.get('myRates') or {}).get('USD'), st['rates']['USD'])
    pg.fill('#layer input[data-rate=THB]' if pg.locator('#layer input[data-rate=THB]').count() else '#layer input[data-rate=USD]', '88'); pg.locator('#layer input[data-rate=USD]').dispatch_event('change'); pg.wait_for_timeout(300)
    check('X 5a typing a rate keeps it, with the day', (setv(pg).get('myRates') or {}).get('USD', {}).get('rate') == 88)
    c.close()

    # 6b: Add back defaults, for someone who named no family
    c, pg, S = phone(ents=ENTS)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(300)
    pg.evaluate("()=>document.querySelector('[data-act=addbackdefaults]') ? 1 : (window.openSettings && openSettings('buckets'), 1)"); pg.wait_for_timeout(300)
    if not pg.locator('#layer [data-act=addbackdefaults]').count():
      pg.locator('#layer').get_by_text('Buckets').first.click(); pg.wait_for_timeout(300)
    pg.click('#layer [data-act=addbackdefaults]'); pg.wait_for_timeout(300)
    fam = next((x for x in setv(pg)['buckets'] if x['id'] == 'family'), None)
    check('X 6b no family named: Family comes back with just Health Insurance and Others', fam and fam['subs'] == ['Health Insurance', 'Others'], fam)
    c.close()
    # ---------- W: What's new 1.22 (1.21's still shows for a phone that hasn't seen it) ----------
    c, pg, S = phone(ents=ENTS, extra={'seen122': False, 'seen121': False})
    ok = wait_for(pg, "!!document.querySelector('#layer .overlay') && /What's new/.test(document.querySelector('#layer').innerText)", 5000)
    t = pg.inner_text('#layer') if ok else ''
    tl = t.lower(); at = lambda w: tl.find(w.lower())
    check('W …Aryan\'s thanks on top', ok and -1 < at('Thank you, Aryan') < at('Recently deleted'), t[:300])
    check('W What\'s new opens with 1.22 first: Recently deleted, then 1.21 under "Also new"', ok and -1 < at('Recently deleted') < at('Also new since you last opened Sterling') < at('A tidier Home') and 'Over 100 fixes' in t, t[:600])
    pg.click('#layer [data-act=wnok]'); pg.wait_for_timeout(300)
    st = setv(pg)
    check('W …Got it marks 1.22 and 1.21 as seen', st.get('seen122') is True and st.get('seen121') is True)
    pg.reload(); pg.wait_for_timeout(2500)
    check('W …and it stays away', not (pg.locator('#layer .overlay').count() and 'What\'s new' in pg.inner_text('#layer')))
    c.close()
    c, pg, S = phone(ents=ENTS, extra={'seen122': False})
    ok = wait_for(pg, "!!document.querySelector('#layer .overlay') && /What's new/.test(document.querySelector('#layer').innerText)", 5000)
    t = pg.inner_text('#layer') if ok else ''
    check('W seen 1.21 already: only 1.22\'s lines, still with Aryan\'s thanks on top', ok and 'Thank you, Aryan' in t and t.index('Thank you, Aryan') < t.index('Recently deleted') and 'Recently deleted' in t and 'A tidier Home' not in t and 'also new' not in t.lower(), t[:300])
    c.close()
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('\nall passed' if not fails else f'\nFAILED: {len(fails)}: ' + '; '.join(fails))
sys.exit(1 if fails else 0)
