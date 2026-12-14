import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.17.4: month pill with a month picker, "from …" above titles, trip line on the check card before Save
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8774', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8774/'
URL = 'https://script.google.com/macros/s/TEST117/exec'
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
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); said = body['contents'][0]['parts'][0]['text']
    ans = GEM.get(said.strip().lower()); gemSeen.append(body)
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()
GEM = {}; gemSeen = []

def E(i, date, t, a, b, s, title, **k):
  d = {'id': i, 'date': date, 'type': t, 'amount': a, 'currency': 'INR', 'bucket': b, 'sub': s, 'title': title, 'createdAt': 1700000000000}; d.update(k); return d
SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"
OLD = None  # filled from the page: the pre-1.17 default buckets
J = lambda pg, js: pg.evaluate(js)

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(w=390, tzid=None):
      c = b.new_context(viewport={'width': w, 'height': 844}, **({'timezone_id': tzid} if tzid else {})); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs
    def seed(pg, ents, st):
      pg.goto(BASE); pg.wait_for_timeout(300); pg.evaluate(SEED, [ents, st]); pg.reload(); pg.wait_for_timeout(900)
    ST = lambda **k: dict({'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in'}, **k)

    import datetime
    TODAY = datetime.date.today()
    D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()
    def say(pg, text, wait=900):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    def sheet_text(pg): return pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() else ''
    def last(pg): return sorted(J(pg, "__ledger.entries"), key=lambda e: e['createdAt'])[-1]
    def card(pg): return pg.inner_text('#quickPreview')
    def typ(pg, text, wait=900):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
    def ym(n):
      y, m = TODAY.year, TODAY.month - 1 + n
      y += m // 12; m %= 12; return f'{y}-{m+1:02d}'
    MON = ['January','February','March','April','May','June','July','August','September','October','November','December']
    lab = lambda k: f'{MON[int(k[5:])-1]} {k[:4]}'
    def mid(pg, scope='#app'): return pg.inner_text(f'{scope} .mpill .mid').replace('⌄', '').strip()

    # ================= month pill and month picker =================
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    ents = [E('a1', TODAY.isoformat(), 'expense', 400, 'personal', 'Food', 'Lunch'),
            E('a2', ym(-8) + '-10', 'expense', 2500, 'travel', 'Flights', 'Old flight'),
            E('a3', ym(-8) + '-11', 'expense', 700, 'personal', 'Food', 'Old dinner'),
            E('a4', ym(-14) + '-05', 'expense', 900, 'household', 'Bills', 'Last year bill')]
    seed(pg, ents, ST(buckets=nb, seen117=True, seen118=True))
    pg.click('#tabs [data-act=tab][data-v=activity]'); pg.wait_for_timeout(200)
    check('Activity: one month pill, no round month buttons', pg.locator('#app .mpill').count() == 1 and pg.locator('#app .iconbtn[data-act=month]').count() == 0)
    check('…shows this month, › off', mid(pg) == lab(ym(0)) and pg.locator('#app .mpill .ar[data-n="1"]').is_disabled(), mid(pg))
    pg.click('#app .mpill .ar[data-n="-1"]'); pg.wait_for_timeout(150)
    check('‹ steps back one month', mid(pg) == lab(ym(-1)), mid(pg))
    pg.click('#app .mpill .mid'); pg.wait_for_timeout(200)
    sh = sheet_text(pg)
    check('tap the month: a grid of 12 months for that year', pg.locator('#pickerSheet .mgrid button').count() == 12 and ym(-1)[:4] in sh, sh[:200])
    check('…future months can\'t be tapped, this month is marked', pg.locator('#pickerSheet .mgrid button.off').count() == 12 - TODAY.month if ym(-1)[:4] == str(TODAY.year) else True)
    # go to 8 months ago through the year arrows when needed
    tgt = ym(-8)
    while sheet_text(pg).split('\n')[0].strip() != tgt[:4] and tgt[:4] not in pg.inner_text('#pickerSheet .myear b'):
      pg.click('#pickerSheet [data-act=mpy][data-n="-1"]'); pg.wait_for_timeout(120)
    cell = pg.locator(f'#pickerSheet [data-act=mgo][data-m="{tgt}"]')
    check('the month 8 back shows its total (₹3,200)', '₹3,200' in cell.inner_text(), cell.inner_text())
    cell.click(); pg.wait_for_timeout(250)
    check('…tapping it jumps there and closes the grid', mid(pg) == lab(tgt) and not sheet_text(pg) and 'Old flight' in pg.inner_text('#app'), mid(pg))
    pg.click('#app .mpill .mid'); pg.wait_for_timeout(150); pg.click('#pickerSheet .btn[data-act=mgo]'); pg.wait_for_timeout(200)
    check('"This month" comes straight back', mid(pg) == lab(ym(0)) and 'Lunch' in pg.inner_text('#app'), mid(pg))
    pg.click('#app .mpill .mid'); pg.wait_for_timeout(150)
    while not pg.locator('#pickerSheet [data-act=mpy][data-n="-1"]').is_disabled():
      pg.click('#pickerSheet [data-act=mpy][data-n="-1"]'); pg.wait_for_timeout(100)
    check('…the grid stops at the first year you have entries in', pg.inner_text('#pickerSheet .myear b') == ym(-14)[:4], pg.inner_text('#pickerSheet .myear b'))
    pg.mouse.click(195, 40); pg.wait_for_timeout(250)
    check('tap outside closes the grid', not sheet_text(pg))

    # Stats
    pg.click('#tabs [data-act=tab][data-v=stats]'); pg.wait_for_timeout(200)
    check('Stats: the month pill', pg.locator('#app .mpill').count() == 1 and mid(pg) == lab(ym(0)), mid(pg))
    pg.click('#app .mpill .mid'); pg.wait_for_timeout(150)
    while ym(-8)[:4] not in pg.inner_text('#pickerSheet .myear b'): pg.click('#pickerSheet [data-act=mpy][data-n="-1"]'); pg.wait_for_timeout(100)
    pg.click(f'#pickerSheet [data-act=mgo][data-m="{ym(-8)}"]'); pg.wait_for_timeout(200)
    check('Stats jumps to that month', mid(pg) == lab(ym(-8)) and '₹3,200' in pg.inner_text('#app'), mid(pg))
    pg.click('#app [data-act=speriod][data-p=year]'); pg.wait_for_timeout(200)
    pg.click('#app .mpill .mid'); pg.wait_for_timeout(150)
    check('Year view: tap the year to pick a year', 'Pick a year' in sheet_text(pg) and pg.locator('#pickerSheet [data-act=mgo][data-y]').count() >= 2, sheet_text(pg)[:200])
    pg.click(f'#pickerSheet .mgrid [data-act=mgo][data-y="{ym(-14)[:4]}"]'); pg.wait_for_timeout(200)
    check('…and jumps to it', mid(pg) == ym(-14)[:4], mid(pg))
    pg.click('#app [data-act=speriod][data-p=month]'); pg.wait_for_timeout(150)

    # Bucket screen: ‹ back stays, month is a pill, "from Stats"
    pg.click('#app .mpill .mid'); pg.wait_for_timeout(150); pg.click('#pickerSheet .btn[data-act=mgo]'); pg.wait_for_timeout(200)
    pg.click('#tabs [data-act=tab][data-v=home]'); pg.wait_for_timeout(200)
    pg.click('#app .brow[data-b=travel]'); pg.wait_for_timeout(250)
    lt = pg.inner_text('#layer')
    check('bucket screen: ‹ back top-left, month pill below, "from Home"', pg.locator('#layer .iconbtn[data-act=close]').count() == 1 and pg.locator('#layer .mpill').count() == 1 and pg.locator('#layer .iconbtn[data-act=bvnav]').count() == 0 and 'FROM HOME' in lt.upper(), lt[:200])
    pg.click('#layer .mpill .mid'); pg.wait_for_timeout(150)
    while ym(-8)[:4] not in pg.inner_text('#pickerSheet .myear b'): pg.click('#pickerSheet [data-act=mpy][data-n="-1"]'); pg.wait_for_timeout(100)
    cell = pg.locator(f'#pickerSheet [data-act=mgo][data-m="{ym(-8)}"]')
    check('bucket grid totals count only that bucket (₹2,500)', '₹2,500' in cell.inner_text(), cell.inner_text())
    cell.click(); pg.wait_for_timeout(250)
    check('…jumps the bucket screen there', mid(pg, '#layer') == lab(ym(-8)) and 'Old flight' in pg.inner_text('#layer') and 'Old dinner' not in pg.inner_text('#layer'), mid(pg, '#layer'))
    pg.click('#layer .mpill .ar[data-n="1"]'); pg.wait_for_timeout(200)
    check('› in the pill still steps one month', mid(pg, '#layer') == lab(ym(-7)))
    pg.click('#layer .iconbtn[data-act=close]'); pg.wait_for_timeout(200)
    check('‹ back closes the bucket screen', not pg.locator('#layer .overlay').count() or not pg.is_visible('#layer .overlay'))
    check('no page errors (months)', not errs, errs); c.close()

    # ================= trip line on the check card =================
    c, pg, errs = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'SGD': 70}))
    typ(pg, 'grab singapore $5')
    cd = card(pg)
    check('before Save, the card says "✈ Looks like Singapore" with Start a trip', 'Looks like Singapore' in cd and pg.locator('#quickPreview [data-act=awaygo][data-w=now]').count() == 1, cd)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('Save without tapping it: the usual "Are you in Singapore?" after', 'Are you in Singapore?' in sheet_text(pg), sheet_text(pg))
    pg.click('[data-act=tripaskno]'); pg.wait_for_timeout(200)
    check('…Not a trip: Singapore quiet for 14 days', J(pg, "__ledger.settings.notTrip && __ledger.settings.notTrip.sg") == D(14))
    typ(pg, 'kopi singapore $3')
    cd = card(pg)
    check('after Not a trip, the card still shows the line, quieter', 'Looks like Singapore' in cd and pg.locator('#quickPreview .awayline.quiet').count() == 1, cd)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('…and no question after Save', not sheet_text(pg))
    typ(pg, 'hawker singapore $8')
    pg.click('#quickPreview [data-act=awaygo]'); pg.wait_for_timeout(350)
    e = last(pg); lt = pg.inner_text('#layer')
    check('tap Start a trip: it saves, then opens travel mode for Singapore', e['title'] and 'hawker' in e['title'].lower() and 'Singapore' in pg.inner_text('#tripList') and 'Start travel mode' in lt, [e, lt[:300]])
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    t = J(pg, "__ledger.settings.trip"); e = [x for x in J(pg, "__ledger.entries") if x['id'] == e['id']][0]
    check('…trip started with the expense in it', t and t['countryId'] == 'sg' and e['trip'] == t['id'], [t, e])
    typ(pg, 'chicken rice singapore $6')
    check('on a trip: no line on the card', 'Looks like' not in card(pg) and pg.locator('#quickPreview .awayline').count() == 0, card(pg))
    check('no page errors (card 1)', not errs, errs); c.close()

    c, pg, errs = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, homeTz='Asia/Kolkata', rates={'SGD': 70}))
    typ(pg, 'flights to singapore 45000')
    cd = card(pg)
    check('a booking: "Planning a trip to Singapore?" with Plan the trip', 'Planning a trip to Singapore?' in cd and pg.locator('#quickPreview [data-act=awaygo][data-w=later]').count() == 1, cd)
    pg.click('#quickPreview [data-act=awaygo]'); pg.wait_for_timeout(350)
    check('…tap it: saved, and the trip form opens set to Later', 'Plan this trip' in pg.inner_text('#layer') and last(pg)['sub'] == 'Flights')
    pg.fill('#tripStartPick', D(10)); pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    tp = (J(pg, "__ledger.settings.trips") or [{}])[0]
    check('…planned trip saved with the flight', tp.get('planned') and last(pg)['trip'] == tp['id'])
    pg.click('[data-act=close] >> visible=true') if pg.locator('[data-act=close] >> visible=true').count() else None
    typ(pg, 'airbnb singapore 20000')
    cd = card(pg)
    check('a later booking: "Part of your Singapore trip?" with Add it', 'Part of your Singapore trip?' in cd and pg.locator(f'#quickPreview [data-act=awaygo][data-w="add:{tp["id"]}"]').count() == 1, cd)
    pg.click('#quickPreview [data-act=awaygo]'); pg.wait_for_timeout(350)
    check('…tap it: saved straight into that trip, no sheet', last(pg)['trip'] == tp['id'] and not sheet_text(pg))
    typ(pg, 'dinner at home 500')
    check('everyday spending at home: no line', pg.locator('#quickPreview .awayline').count() == 0)
    pg.mouse.click(10, 10)
    check('no page errors (card 2)', not errs, errs); c.close()
    b.close()
finally:
  srv.terminate()
print('\nALL OK' if not fails else f'\n{len(fails)} FAILED: {fails}')
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
