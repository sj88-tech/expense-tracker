import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 fixes, group 3: money maths and money on screen (typed amounts, budgets line, loans and settling, splits, cents, short numbers).
# Run: python -X utf8 tests/f122_g3.py [webkit]   (or through tests/runport.py)
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

PORT = 10290
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:%d/' % PORT
NOWS = '2026-12-14T10:00:00'
NOW = int(datetime.datetime.fromisoformat(NOWS).timestamp() * 1000)
M = '2026-12'
D = lambda d: f'{M}-{d:02d}'
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}

def ent(i, d, amt, b, title, typ='expense', cur=None, **k):
  x = {'id': 'e%s' % i, 'date': d if isinstance(d, str) else D(d), 'type': typ, 'amount': amt, 'currency': cur or 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1000 + (i if isinstance(i, int) else 0)}
  x.update(k); return x
def bill(i, name, amt, b, day, **k):
  x = {'id': i, 'name': name, 'amount': amt, 'type': 'expense', 'bucket': b, 'day': day, 'every': 1, 'start': M, 'auto': False, 'about': False, 'at': 1}; x.update(k); return x

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(extra=None, ents=None, home='INR', country='in', pack='in', tz='Asia/Kolkata', people=None, w=390):
      def router(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'): return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True}))
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': w, 'height': 844}, timezone_id=tz, accept_downloads=True, has_touch=True); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
      pg.clock.install(time=NOWS)
      pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('p => XT.STARTER_BUCKETS(p)', people or [])
      ST = {'setupDone': True, 'name': 'Asha', 'home': home, 'homeCountry': country, 'homePack': pack, 'homeTz': tz, 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': NOW, 'lastSync': NOW, 'lastBackup': NOW, 'ratesFor': home, 'rateDate': NOWS[:10], 'rates': {}, 'incomeSources': ['Salary', 'Northwind'], 'recapSeen': M}
      ST.update(extra or {})
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ents or []])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg
    setv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_settings)')
    entv = lambda pg: pg.evaluate('JSON.parse(localStorage.xt_entries)')
    def closeL(pg):
      for _ in range(3):
        if pg.locator('#layer [data-act=close]').count(): pg.locator('#layer [data-act=close]').first.click(); pg.wait_for_timeout(200)
    def tab(pg, v): closeL(pg); pg.click(f'nav.tabs [data-v={v}]'); pg.wait_for_timeout(250)
    def say(pg, text, save=True):
      if not pg.locator('#say').count():
        closeL(pg)
        if not pg.locator('#topCard').count(): tab(pg, 'home')
        pg.click('#topCard [data-act=capture][data-m=speak]'); pg.wait_for_timeout(300)
      pg.fill('#say', text); pg.keyboard.press('Enter'); pg.wait_for_timeout(900)
      card = pg.inner_text('#layer') if pg.locator('#layer').count() else ''
      if save:
        btn = pg.locator('#layer [data-act=quicksave], #layer [data-act=manysave]')
        if btn.count(): btn.first.click(); pg.wait_for_timeout(400)
      return card
    def typeit(pg, amt, title='Croissant'):
      closeL(pg)
      if not pg.locator('#topCard').count(): tab(pg, 'home')
      pg.click('#topCard [data-act=capture][data-m=type]'); pg.wait_for_timeout(300)
      pg.fill('#f_amt', amt); pg.fill('#f_title', title)
      pg.click('#layer [data-act=picker]'); pg.wait_for_timeout(200)
      pg.locator('#pickerSheet [data-act=pick], #pickerSheet .btile').first.click(); pg.wait_for_timeout(200)
      if pg.locator('#pickerSheet [data-act=picksub], #pickerSheet .chip').count(): pg.locator('#pickerSheet [data-act=picksub], #pickerSheet .chip').first.click(); pg.wait_for_timeout(200)
      pg.click('#layer [data-act=save]'); pg.wait_for_timeout(300)

    # B010: a comma decimal typed in the amount box is a decimal, not 100 times the money; T08: two numbers are no amount
    c, pg = phone(home='EUR', country='fr', pack='fr', tz='Europe/Paris')
    for typed, want in [('4,50', 4.5), ('12,99', 12.99), ('1.234,50', 1234.5), ('1,234.50', 1234.5), ('7', 7)]:
      pg.evaluate("localStorage.xt_entries='[]'"); pg.reload(); pg.wait_for_timeout(500)
      typeit(pg, typed)
      got = [e['amount'] for e in entv(pg)]
      check(f'B010 EUR home, typed "{typed}" saves {want}', got == [want], got)
    c.close()
    c, pg = phone()
    for typed, want in [('1,23,456', 123456), ('1,234.50', 1234.5), ('₹1,200', 1200), ('450', 450)]:
      pg.evaluate("localStorage.xt_entries='[]'"); pg.reload(); pg.wait_for_timeout(500)
      typeit(pg, typed)
      got = [e['amount'] for e in entv(pg)]
      check(f'B010 INR home, typed "{typed}" still saves {want}', got == [want], got)
    for typed in ['300 and 200', '300 200']:
      pg.evaluate("localStorage.xt_entries='[]'"); pg.reload(); pg.wait_for_timeout(500)
      typeit(pg, typed)
      got = [e['amount'] for e in entv(pg)]
      err = pg.inner_text('#layer') if pg.locator('#layer').count() else ''
      check(f'T08 typed "{typed}": nothing saved, the amount box says "Add an amount"', got == [] and 'Add an amount' in err, [got, err[:200]])
    closeL(pg)
    c.close()
    c, pg = phone(home='EUR', country='fr', pack='fr', tz='Europe/Paris', extra={'bills': [bill('bsp', 'Spotify', 12.99, 'personal', 20)]})
    tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=bills]'); pg.wait_for_timeout(300)
    pg.locator('.billrow[data-act=billopen]').first.click(); pg.wait_for_timeout(300)
    pg.fill('#bl_amt', '9,99'); pg.click('[data-act=billsave]'); pg.wait_for_timeout(300)
    check('B010 a bill amount typed "9,99" is 9.99', [x['amount'] for x in setv(pg)['bills']] == [9.99], setv(pg)['bills'])
    c.close()

    # B011: a big purchase and its refund don't change the daily pace (the refund is a one-off too)
    daily = [ent('d%d' % d, d, 1500, 'personal', 'Groceries') for d in range(1, 15)]
    MB4 = {'monthBudget': {'amount': 40000, 'family': False, 'invest': False}}
    for lbl, extra_e in [('no one-offs', []), ('TV 15,000 and its refund', [ent('tv', 2, 15000, 'personal', 'TV'), ent('tvr', 9, 15000, 'personal', 'TV returned', typ='refund')]),
                         ('phone 9,000 and its refund', [ent('ph', 3, 9000, 'personal', 'Phone'), ent('phr', 10, 9000, 'personal', 'Phone returned', typ='refund')])]:
      c, pg = phone(extra=MB4, ents=daily + extra_e)
      tag = pg.inner_text('#homeTag') if pg.locator('#homeTag').count() else ''
      check(f'B011 {lbl}: Home says Heading over', tag == 'Heading over', tag)
      c.close()

    # B012 / B087: just over the monthly budget is red "... over", never amber "−₹40 left"
    for lim, spent, over in [(10000, 10040, '₹40'), (50000, 50200, '₹200')]:
      c, pg = phone(extra={'monthBudget': {'amount': lim, 'family': False, 'invest': False}}, ents=[ent('o1', 3, spent, 'personal', 'Laptop')])
      line = pg.inner_text('#homeBudget')
      col = pg.evaluate("getComputedStyle(document.querySelector('#homeBudget .bar i')).backgroundColor")
      check(f'B012/B087 spent {spent} of {lim}: "{over} over your" in red', f'{over} over your' in line and 'left of' not in line and col == pg.evaluate("(()=>{const d=document.createElement('i');d.style.background='var(--bad)';document.body.appendChild(d);const c=getComputedStyle(d).backgroundColor;d.remove();return c})()"), [line, col])
      c.close()

    # B013: everyone paid back within 0.5: no "Owed to you" tile on Home, the same as People
    sp = [ent('s1', 2, 333.34, 'personal', 'Dinner', splitN=3, splitTotal=1000, group='g1'), ent('s2', 2, 333.33, 'loans', 'Split: Dinner', typ='lent', person='Rahul', group='g1'), ent('s3', 2, 333.33, 'loans', 'Split: Dinner', typ='lent', person='Priya', group='g1'),
          ent('s4', 5, 333, 'loans', 'Rahul paid back', typ='repaid_to_me', person='Rahul'), ent('s5', 5, 333, 'loans', 'Priya paid back', typ='repaid_to_me', person='Priya'), ent('s6', 1, 50000, 'income', 'Salary', typ='income')]
    c, pg = phone(ents=sp)
    check('B013 settled within 0.5: no Owed to you tile on Home', pg.locator('.owedpill').count() == 0, pg.inner_text('#topCard') if pg.locator('#topCard').count() else '')
    c.close()

    # B014: a loan in dollars paid back in the same dollars is settled, whatever the rate did in between
    fx = [ent('l1', 1, 8400, 'loans', 'Lent to Rahul', typ='lent', person='Rahul', cur='USD', origAmount=100, rate=84),
          ent('r1', 14, 8550, 'loans', 'Rahul paid back', typ='repaid_to_me', person='Rahul', cur='USD', origAmount=100, rate=85.5),
          ent('l2', 2, 8400, 'loans', 'Lent to Priya', typ='lent', person='Priya', cur='USD', origAmount=100, rate=84),
          ent('r2', 14, 4275, 'loans', 'Priya paid back', typ='repaid_to_me', person='Priya', cur='USD', origAmount=50, rate=85.5),
          ent('l3', 3, 5000, 'loans', 'Lent to Kabir', typ='lent', person='Kabir', cur='USD', origAmount=60, rate=83.33),
          ent('r3', 14, 8550, 'loans', 'Kabir paid back', typ='repaid_to_me', person='Kabir', cur='USD', origAmount=100, rate=85.5)]
    c, pg = phone(ents=fx)
    tab(pg, 'people')
    txt = pg.inner_text('body')
    flat = ' | '.join(x.strip() for x in txt.split('\n') if x.strip())
    check('B014 Rahul paid back the same $100: settled (Owed to you ₹4,200 from Priya only, You owe ₹3,420 to Kabir only)', 'Owed to you | ₹4,200 | 1 person' in flat and 'You owe | ₹3,420 | 1 person' in flat, flat[:400])
    check('B014 Rahul is under Settled', 'SETTLED' in flat.upper() and 'Rahul' in flat[flat.upper().index('SETTLED'):], flat[:600])
    c.close()

    # B015: a friend pays you back by voice on a trip: the trip no longer says they owe you or offers Settle
    trip = {'id': 'tjp', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'start': '2026-12-08', 'end': '2026-12-15', 'who': 'friends', 'group': ['Rahul', 'Priya'], 'name': 'Japan · Dec 2026', 'pack': 'jp', 'place': 'Japan'}
    E = [ent('x', 10, 560, 'travel', 'Ramen', cur='JPY', origAmount=1000, rate=0.56, splitTotal=1680, splitN=3, group='g', trip='tjp', sub='Food'),
         ent('l1', 10, 560, 'loans', 'Split: Ramen', typ='lent', person='Rahul', cur='JPY', origAmount=1000, rate=0.56, group='g', trip='tjp'),
         ent('l2', 10, 560, 'loans', 'Split: Ramen', typ='lent', person='Priya', cur='JPY', origAmount=1000, rate=0.56, group='g', trip='tjp'),
         ent('r1', 13, 560, 'loans', 'Rahul paid back', typ='repaid_to_me', person='Rahul', cur='JPY', origAmount=1000, rate=0.56)]
    c, pg = phone(ents=E, extra={'trip': trip, 'trips': [], 'rates': {'JPY': 0.56}})
    tab(pg, 'people'); pg.click('[data-act=person][data-k=rahul]'); pg.wait_for_timeout(300)
    rp = ' | '.join(x.strip() for x in pg.inner_text('#layer').split('\n') if x.strip())
    check('B015 Rahul paid back by voice: his page says the Japan trip is settled, no Settle Japan chip', 'owes you' not in rp and 'Settle Japan' not in rp, rp[:400])
    closeL(pg); tab(pg, 'home'); pg.click('#app [data-act=trip]'); pg.wait_for_timeout(300)
    t = pg.inner_text('#layer'); i = t.find('Settle up'); st = ' | '.join(x.strip() for x in t[i:i + 300].split('\n') if x.strip())
    check('B015 the trip\'s Settle up lists only Priya', 'Rahul owes you' not in st and 'Priya owes you' in st, st)
    c.close()

    # B017 / B081: opening a bill and saving it keeps its cents (S$12.99 stays 12.99, ₹649.50 stays 649.5)
    for home, country, tz, amt in [('SGD', 'sg', 'Asia/Singapore', 12.99), ('INR', 'in', 'Asia/Kolkata', 649.5), ('USD', 'us', 'America/New_York', 11.99), ('IDR', 'id', 'Asia/Jakarta', 1250000)]:
      c, pg = phone(home=home, country=country, pack=country, tz=tz, extra={'bills': [bill('bsp', 'Spotify', amt, 'personal', 20)]})
      tab(pg, 'stats'); pg.click('[data-act=statstab][data-t=bills]'); pg.wait_for_timeout(300)
      pg.locator('.billrow[data-act=billopen]').first.click(); pg.wait_for_timeout(300)
      shown = pg.input_value('#bl_amt')
      pg.select_option('#bl_day', '21') if pg.locator('select#bl_day').count() else None
      pg.click('[data-act=billsave]'); pg.wait_for_timeout(300)
      got = [x['amount'] for x in setv(pg)['bills']]
      check(f'B017/B081 {home} bill {amt}: the box shows it with its cents and saving keeps {amt}', got == [amt], [shown, got])
      c.close()

    # B016 / B098 / B110: a home money with cents shows its cents (S$4.50, not S$5); rupees stay whole
    flatT = lambda t: ' | '.join(x.strip() for x in t.split('\n') if x.strip())
    sg = [ent('k1', 12, 4.5, 'food', 'Kopi'), ent('k2', 12, 4.5, 'food', 'Kopi'), ent('sp', 10, 12.99, 'personal', 'Spotify')]
    c, pg = phone(home='SGD', country='sg', pack='sg', tz='Asia/Singapore', ents=sg)
    top = flatT(pg.inner_text('#topCard'))
    check('B016/B098 SGD home: Home says Spent this month S$21.99', 'S$21.99' in top, top[:200])
    tab(pg, 'activity'); act = flatT(pg.inner_text('#app'))
    check('B016/B098 SGD home: Activity rows say −S$4.50 and −S$12.99 under a day total of −S$9', act.count('−S$4.50') == 2 and '−S$12.99' in act and '−S$9' in act and '−S$5 ' not in act + ' ', act[:500])
    card = say(pg, 'kopi 1.80', save=False)
    check('B098 SGD home: the Save card for "kopi 1.80" shows S$1.80', 'S$1.80' in card, flatT(card)[:200])
    c.close()
    c, pg = phone(home='USD', country='us', pack='us', tz='America/New_York')
    card = say(pg, 'coffee 3.20', save=False)
    check('B110 USD home: the Save card for "coffee 3.20" shows $3.20', '$3.20' in card, flatT(card)[:200])
    c.close()
    c, pg = phone(ents=[ent('i1', 12, 333.33, 'food', 'Dinner'), ent('i2', 12, 0.1, 'food', 'Candy')])
    top = flatT(pg.inner_text('#topCard'))
    check('B016 INR home stays in whole rupees: Spent this month ₹333', '₹333 ' in top + ' ' and '₹333.43' not in top, top[:200])
    c.close()

    # B022: yen has no cents: a yen split is whole yen and nobody owes ¥3,333.33
    c, pg = phone(home='JPY', country='jp', pack='jp', tz='Asia/Tokyo', people=['Rahul', 'Priya'])
    card = say(pg, 'dinner 10000 split with Rahul and Priya')
    es = entv(pg)
    check('B022 JPY home: every part of a yen split is whole yen, and they add to ¥10,000', es and all(abs(e['amount'] - round(e['amount'])) < 1e-9 for e in es) and abs(sum(e['amount'] for e in es) - 10000) < 1e-9, [(e['type'], e['amount']) for e in es])
    check('B022 JPY home: the card shows no fractional yen', '.33' not in card and '.34' not in card and '.66' not in card, flatT(card)[:300])
    tab(pg, 'people'); ppl = flatT(pg.inner_text('#app'))
    check('B022 JPY home: People shows whole yen', '.33' not in ppl and '.34' not in ppl, ppl[:300])
    c.close()

    # B061 / B113: short numbers use lakh (L) only for rupee homes; yen, rupiah and dollar homes get k / M
    for home, country, tz, ents_, want, bad in [('JPY', 'jp', 'Asia/Tokyo', [ent('j1', 3, 1200, 'food', 'Ramen'), ent('j2', 4, 35000, 'personal', 'Shinkansen'), ent('j3', 5, 180000, 'household', 'Rent')], '216k', 'L'),
                                                ('IDR', 'id', 'Asia/Jakarta', [ent('d1', 3, 45000000, 'household', 'Rent'), ent('d2', 4, 1500000, 'food', 'Dinner')], '47M', 'L'),
                                                ('USD', 'us', 'America/New_York', [ent('u1', 3, 150000, 'personal', 'Car')], '150k', 'L'),
                                                ('INR', 'in', 'Asia/Kolkata', [ent('r1', 3, 180000, 'household', 'Rent')], '1.8L', None)]:
      c, pg = phone(home=home, country=country, pack=country, tz=tz, ents=ents_)
      tab(pg, 'stats'); dn = flatT(pg.inner_text('.donut')) if pg.locator('.donut').count() else ''
      check(f'B061/B113 {home} home: Stats donut says {want}' + (f' and no {bad}' if bad else ''), want in dn and (not bad or bad not in dn), dn)
      c.close()

    # B101: a home money Sterling has no table entry for (rand) is grouped in thousands, not lakh
    c, pg = phone(home='ZAR', country='za', pack=None, tz='Africa/Johannesburg', ents=[ent('z1', 3, 1250000, 'household', 'Car')])
    top = flatT(pg.inner_text('#topCard'))
    check('B101 ZAR home: Spent this month R1,250,000, not R12,50,000', '1,250,000' in top and '12,50,000' not in top, top[:200])
    c.close()

    # B018: "split with Priya" on a bill with paise halves it exactly (85.60 → 42.80 each), and the card says so
    c, pg = phone()
    card = say(pg, 'dinner 85.60 split with Priya')
    es = sorted((e['type'], e['amount']) for e in entv(pg))
    check('B018 "dinner 85.60 split with Priya": your 42.80 and Priya 42.80', es == [('expense', 42.8), ('lent', 42.8)], es)
    check('B018 the card says Priya owes you ₹42.80 · you pay ₹42.80', 'Priya owes you ₹42.80 · you pay ₹42.80' in card, ' | '.join(x for x in card.split('\n') if x.strip())[:300])
    c.close()

    # B021: a one-person split abroad keeps your share (not the whole bill) as the amount paid, like group splits
    sgt = {'id': 'tsg', 'country': 'Singapore', 'countryId': 'sg', 'currency': 'SGD', 'start': '2026-12-12', 'end': '2026-12-18', 'who': 'friends', 'group': ['Priya'], 'name': 'Singapore · Dec 2026', 'pack': 'sg', 'place': 'Singapore'}
    c, pg = phone(extra={'trip': sgt, 'rates': {'SGD': 65.2}, 'ratesFor': 'INR'})
    card = say(pg, 'chilli crab 100 split with Priya')
    es = {e['type']: e for e in entv(pg)}
    ex = es.get('expense', {}); ln = es.get('lent', {})
    check('B021 chilli crab S$100 split with Priya: your entry is ₹3,260 for S$50, Priya\'s S$50', ex.get('amount') == 3260 and ex.get('origAmount') == 50 and ln.get('origAmount') == 50 and ln.get('amount') == 3260, [ex.get('amount'), ex.get('origAmount'), ln.get('amount'), ln.get('origAmount')])
    check('B021 the card shows Priya\'s share in Singapore dollars', 'Priya owes you S$50' in card, ' | '.join(x for x in card.split('\n') if x.strip())[:300])
    c.close()

    # B064: big amounts on People's "Owed to you" / "You owe" cards fit their card (they shrink), at 375 and 320 wide
    fits = "Array.from(document.querySelectorAll('#app .card .num')).slice(0, 2).map(n => [n.innerText, n.scrollWidth <= n.clientWidth + 1, Math.round(n.getBoundingClientRect().right) <= Math.round(n.parentElement.getBoundingClientRect().right)])"
    for w, owed, owe in [(375, 1250000, 350000), (320, 350000, 1250000), (375, 100000000, 100000000), (320, 100000000, 12345678.9)]:
      c, pg = phone(w=w, ents=[ent('kb', 3, owed, 'loans', 'Lent to Kabir', typ='lent', person='Kabir'), ent('rh', 4, owe, 'loans', 'Borrowed from Rahul', typ='borrowed', person='Rahul')])
      pg.set_viewport_size({'width': w, 'height': 667}); tab(pg, 'people')
      got = pg.evaluate(fits)
      check(f'B064 People at {w} wide: {got[0][0] if got else ""} and {got[1][0] if len(got) > 1 else ""} fit their cards', len(got) == 2 and all(x[1] and x[2] for x in got), got)
      c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
