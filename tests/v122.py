import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22's new features: Recently deleted (the bin next to Search in Activity), the Needs-you cards (✕, swipe, Remind me later),
# the Backup screen, and the owner's six decisions on the sweep's open questions.
import subprocess, time, json, datetime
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
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen119past': True,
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

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('\nall passed' if not fails else f'\nFAILED: {len(fails)}: ' + '; '.join(fails))
sys.exit(1 if fails else 0)
