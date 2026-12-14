import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 fixes, group 1 (the app half of f122_g1.js): amounts, currencies, numbers and date words as the app reads them.
# Run: python -X utf8 tests/f122_g1.py [webkit]   (or through runport.py)
import subprocess, time, json
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8781', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8781/'
NOW = time.time() * 1000
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
# home money per 1 unit, as if INR were home
PER_INR = {'INR': 1, 'USD': 85.0, 'SGD': 63.0, 'TWD': 2.65, 'BND': 63.0, 'FJD': 37.0, 'EUR': 90.0, 'GBP': 105.0, 'AUD': 55.0, 'CHF': 95.0, 'THB': 2.4, 'IDR': 0.0053}
def rates_body(home):
  h = PER_INR.get(home, 1)
  return json.dumps({'result': 'success', 'base_code': home, 'rates': {c: h / v for c, v in PER_INR.items()}})

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(home='INR', country='in', tz='Asia/Kolkata', extra=None):
      def router(r):
        u = r.request.url
        if 'open.er-api.com/v6/latest/' in u: return r.fulfill(status=200, headers=H, body=rates_body(u.rsplit('/', 1)[1][:3]))
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id=tz, has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': home, 'homeCountry': country, 'homePack': country, 'homeTz': tz, 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'lastBackup': int(NOW), 'people': ['Rahul', 'Priya', 'Kabir']}
      ST.update(extra or {})
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, []])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg
    ents = lambda pg: pg.evaluate('JSON.parse(JSON.stringify(__ledger.entries))')
    def close_all(pg):
      for _ in range(3):
        if pg.locator('#layer [data-act=close]').count(): pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
        elif pg.locator('#layer [data-act=capclose]').count(): pg.click('#layer [data-act=capclose]'); pg.wait_for_timeout(200)
    def say(pg, text, save=True):
      if not pg.is_visible('#say'):
        close_all(pg); pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(250)
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(1100)
      card = pg.inner_text('#quickPreview') if pg.locator('#quickPreview').count() else ''
      if save: pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
      return card
    def last(pg):
      E = ents(pg); return sorted(E, key=lambda e: e.get('createdAt') or 0)[-1] if E else {}
    def start_trip(pg, q, cid):
      close_all(pg)
      pg.click('#app [data-act=trip]'); pg.wait_for_timeout(250)
      pg.fill('#tripSearch', q); pg.wait_for_timeout(250)
      pg.click(f'#tripList [data-act=tripc][data-c={cid}]'); pg.wait_for_timeout(200)
      pg.click('[data-act=tripl][data-l="7"]'); pg.wait_for_timeout(120)
      pg.click('[data-act=tripstart]'); pg.wait_for_timeout(400)
      return pg.evaluate('JSON.parse(localStorage.xt_settings).trip')

    # B023: "bucks" at an India home is home money (L127), while "$" and "dollars" stay US dollars
    c, pg = phone()
    say(pg, 'haircut 300 bucks'); e = last(pg)
    check('B023 "haircut 300 bucks" at an India home: ₹300', e.get('currency') == 'INR' and e.get('amount') == 300, e)
    say(pg, 'a thousand bucks for shoes'); e = last(pg)
    check('B023 "a thousand bucks for shoes": ₹1,000', e.get('currency') == 'INR' and e.get('amount') == 1000, e)
    say(pg, 'dinner $45'); e = last(pg)
    check('B023 "dinner $45" at home is still US dollars', e.get('currency') == 'USD' and e.get('origAmount') == 45, e)
    say(pg, 'taxi 30 dollars'); e = last(pg)
    check('B023 "taxi 30 dollars" at home is still US dollars', e.get('currency') == 'USD' and e.get('origAmount') == 30, e)
    c.close()

    # B093: on a trip to Taiwan, Brunei or Fiji, a bare "$", "dollars" or "bucks" is the local dollar (L127, L128)
    for q, cid, cur, sym in [('taiwan', 'tw', 'TWD', 'NT$'), ('brunei', 'bn', 'BND', 'B$'), ('fiji', 'fj', 'FJD', 'FJ$')]:
      c, pg = phone()
      t = start_trip(pg, q, cid)
      check(f'B093 {q} trip started in {cur}', bool(t) and t.get('currency') == cur, t)
      card = say(pg, 'dinner $45'); e = last(pg)
      check(f'B093 {q}: "dinner $45" is {cur} 45, shown as {sym}45', e.get('currency') == cur and e.get('origAmount') == 45 and (sym + '45') in card, (e, card[:80]))
      say(pg, 'taxi 300 dollars'); e = last(pg)
      check(f'B093 {q}: "taxi 300 dollars" is {cur} 300', e.get('currency') == cur and e.get('origAmount') == 300, e)
      say(pg, 'museum 20 bucks'); e = last(pg)
      check(f'B093 {q}: "museum 20 bucks" is {cur} 20', e.get('currency') == cur and e.get('origAmount') == 20, e)
      c.close()
    c, pg = phone()
    start_trip(pg, 'thailand', 'th')
    say(pg, 'dinner $45'); e = last(pg)
    check('B093 a Thailand trip: "dinner $45" is still US dollars', e.get('currency') == 'USD' and e.get('origAmount') == 45, e)
    c.close()

    # B031: "3 euros 50" is saved as 3.50 euros (not 50)
    c, pg = phone()
    say(pg, 'coffee 3 euros 50'); e = last(pg)
    check('B031 "coffee 3 euros 50" is saved as EUR 3.50', e.get('currency') == 'EUR' and e.get('origAmount') == 3.5, e)
    c.close()

    # B103: amounts written the rupiah or euro way at those homes
    c, pg = phone('IDR', 'id', 'Asia/Jakarta')
    say(pg, 'coffee 35.000'); e = last(pg)
    check('B103 Indonesia home: "coffee 35.000" is saved as Rp35,000', e.get('currency') == 'IDR' and e.get('amount') == 35000, e)
    say(pg, 'rent 4.500.000'); e = last(pg)
    check('B103 Indonesia home: "rent 4.500.000" is saved as Rp4,500,000', e.get('amount') == 4500000, e)
    c.close()
    c, pg = phone('EUR', 'de', 'Europe/Berlin')
    say(pg, 'coffee 3,50'); e = last(pg)
    check('B103 euro home: "coffee 3,50" is saved as 3.50', e.get('currency') == 'EUR' and e.get('amount') == 3.5, e)
    say(pg, 'groceries 1.234,56'); e = last(pg)
    check('B103 euro home: "groceries 1.234,56" is saved as 1,234.56', e.get('amount') == 1234.56, e)
    c.close()

    # B003: words that only start like a month name don't move the entry to another day
    c, pg = phone()
    today = pg.evaluate("(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})()")
    for t in ['bought 2 novels 700', 'Marriott 20 dollars', '3 decaf lattes 450']:
      say(pg, t); e = last(pg)
      check(f'B003 "{t}" is saved today', e.get('date') == today, (today, e))
    c.close()

    # B032: "pounds", "francs" and "aussie dollars" after an amount are that money
    c, pg = phone()
    for t, cur, a in [('coffee 4 pounds', 'GBP', 4), ('taxi 15 francs', 'CHF', 15), ('dinner 45 aussie dollars', 'AUD', 45)]:
      card = say(pg, t); e = last(pg)
      if pg.locator('[data-act=tripaskno]').count(): pg.click('[data-act=tripaskno]'); pg.wait_for_timeout(200)  # "Are you in UK?": not a trip
      check(f'B032 "{t}" is saved as {cur} {a}', e.get('currency') == cur and e.get('origAmount') == a, (e, card[:120]))
    c.close()

    # T01: a date said first, or without "on", leaves no month word in the title (L042)
    c, pg = phone()
    import datetime
    td = datetime.date.today(); d5 = datetime.date(td.year if datetime.date(td.year, 3, 5) <= td else td.year - 1, 3, 5).isoformat()
    for t in ['on 5 March lunch 400', 'lunch 400 March 5']:
      card = say(pg, t); e = last(pg)
      check(f'T01 "{t}" is saved as "Lunch" on {d5}', e.get('title') == 'Lunch' and e.get('date') == d5 and 'March lunch' not in card and 'Lunch March' not in card, (e, card[:120]))
    c.close()

    # B008: "SIP 5000 on the 20th har mahine" makes a bill and an entry called "SIP" (L197), not "SIP mahine"
    c, pg = phone()
    for t, name, day in [('SIP 5000 on the 20th har mahine', 'SIP', 20), ('gym 2500 on the 5th har saal', 'Gym', 5)]:
      card = say(pg, t); e = last(pg)
      bills = pg.evaluate('JSON.parse(localStorage.xt_settings).bills||[]')
      check(f'B008 "{t}": entry and bill are "{name}"', e.get('title') == name and any(x.get('name') == name and x.get('day') == day for x in bills), (e.get('title'), bills, card[:120]))
      close_all(pg)
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('all passed' if not fails else f'{len(fails)} failed')
sys.exit(1 if fails else 0)
