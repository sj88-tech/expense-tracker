import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.18: other currencies are never counted 1:1; rates follow the home currency; wrong-rate entries can be fixed
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8778', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8778/'
H = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
# what the two free rate sources answer: units of each currency per 1 unit of the base
FX = {'SGD': {'SGD': 1, 'INR': 66.0, 'USD': 0.74, 'EUR': 0.69}, 'INR': {'INR': 1, 'USD': 0.0117, 'SGD': 0.01515, 'EUR': 0.0105}}
NET = {'er': True, 'fr': True, 'calls': []}
def router(r):
  u = r.request.url
  if u.startswith('https://open.er-api.com/'):
    NET['calls'].append(u)
    if not NET['er']: return r.fulfill(status=500, headers=H, body='{"result":"error"}')
    base = u.rsplit('/', 1)[-1]
    return r.fulfill(status=200, headers=H, body=json.dumps({'result': 'success', 'base_code': base, 'rates': FX.get(base, {})}))
  if u.startswith('https://api.frankfurter.app/'):
    NET['calls'].append(u)
    if not NET['fr']: return r.fulfill(status=500, headers=H, body='{}')
    base = u.split('from=')[-1]
    return r.fulfill(status=200, headers=H, body=json.dumps({'base': base, 'rates': {k: v for k, v in FX.get(base, {}).items() if k != base}}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()

def E(i, date, t, a, b, s, title, **k):
  d = {'id': i, 'date': date, 'type': t, 'amount': a, 'currency': 'INR', 'bucket': b, 'sub': s, 'title': title, 'createdAt': 1700000000000}; d.update(k); return d
SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"
J = lambda pg, js: pg.evaluate(js)

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(w=390):
      c = b.new_context(viewport={'width': w, 'height': 844}); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs
    def seed(pg, ents, st):
      pg.goto(BASE); pg.wait_for_timeout(300); pg.evaluate(SEED, [ents, st]); pg.reload(); pg.wait_for_timeout(900)
    SG = lambda **k: dict({'setupDone': True, 'name': 'Arjun', 'home': 'SGD', 'homeCountry': 'sg', 'homePack': 'sg'}, **k)
    IN = lambda **k: dict({'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in'}, **k)
    import datetime
    TODAY = datetime.date.today(); T = TODAY.isoformat()
    D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()
    def typein(pg, text, wait=700):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')
    def last(pg): return sorted(J(pg, "__ledger.entries"), key=lambda e: e['createdAt'])[-1]
    S = lambda pg: J(pg, "__ledger.settings")
    near = lambda a, b_, tol=0.02: a is not None and abs(a - b_) <= tol

    # 1. Singapore home with rates left from the first open (looked up for INR): the user's report
    c, pg, errs = phone(); nb = None
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    seed(pg, [], SG(buckets=nb, seen117=True, seen118=True, rates={'SGD': 64.5, 'USD': 85.2, 'EUR': 92.1}, rateDate=T))
    s = S(pg)
    check('rates from another home currency are dropped and looked up again', s.get('ratesFor') == 'SGD' and 'SGD' not in s['rates'] and near(s['rates'].get('INR'), 1 / 66, 1e-5) and near(s['rates'].get('USD'), 1.35), s.get('rates'))
    card = typein(pg, 'Spent INR 1000 at Costa Coffee')
    check('the card shows ₹1,000 ≈ S$15, not S$1,000', '₹1,000' in card and '≈ S$15' in card and 'S$1,000' not in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    e = last(pg)
    check('saved as S$15.15, keeping ₹1,000 and the rate', e['currency'] == 'INR' and e['origAmount'] == 1000 and near(e['amount'], 15.15) and near(e['rate'], 0.015152, 1e-6), e)
    card = typein(pg, '$12 sandwich')
    check('"$12" at home in Singapore is S$12 (no rate needed)', 'S$12' in card and '≈' not in card, card)
    card = typein(pg, '20 euros souvenir')
    check('€20 shows ≈ S$29', '€20' in card and '≈ S$29' in card, card)
    check('no page errors (1)', not errs, errs); c.close()

    # 2. Both rate sources down: the card says so and Save asks for the rate; nothing is counted 1:1
    NET['er'] = NET['fr'] = False
    c, pg, errs = phone()
    seed(pg, [], SG(buckets=nb, seen117=True, seen118=True))
    card = typein(pg, 'spent INR 500 at Costa', 1800)
    check('no rate: the card says "Needs the INR rate", no made-up S$ figure', 'Needs the INR rate' in card and '≈' not in card, card)
    check('…and the button says Fix & save', 'Fix & save' in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('Save opens the details with the rate field flagged', pg.is_visible('#f_rate') and 'Add the INR rate' in pg.inner_text('#layer'), pg.inner_text('#layer')[:300])
    check('nothing was saved yet', not J(pg, "__ledger.entries.length"))
    pg.fill('#f_rate', '0.0152'); pg.dispatch_event('#f_rate', 'input'); pg.wait_for_timeout(100)
    check('the S$ figure appears once the rate is typed', 'S$7.60' in pg.inner_text('#layer'), pg.inner_text('#layer')[:200])
    pg.click('#layer [data-act=save]'); pg.wait_for_timeout(300)
    e = last(pg)
    check('saved at the typed rate: ₹500 = S$7.60', e['origAmount'] == 500 and near(e['amount'], 7.6) and e['rate'] == 0.0152, e)
    check('the typed rate is kept for next time', S(pg)['rates'].get('INR') == 0.0152)
    check('no page errors (2)', not errs, errs); c.close()

    # 3. second source when the first is down
    NET['er'] = False; NET['fr'] = True
    c, pg, errs = phone()
    seed(pg, [], SG(buckets=nb, seen117=True, seen118=True))
    s = S(pg)
    check('rates come from the second source when the first is down', s.get('ratesFor') == 'SGD' and near(s['rates'].get('INR'), 1 / 66, 1e-5), s.get('rates'))
    check('no page errors (3)', not errs, errs); c.close()
    NET['er'] = True

    # 4. entries already saved at a wrong rate: a Home card offers to fix them, with Undo; x leaves them for good
    c, pg, errs = phone()
    ents = [E('b1', D(-1), 'expense', 1000, 'personal', 'Food', 'Costa Coffee', origAmount=1000, rate=1),
            E('b2', D(-2), 'expense', 15.15, 'personal', 'Food', 'Chai', origAmount=1000, rate=0.015152),
            dict(E('b3', D(-3), 'expense', 852, 'personal', 'Shopping', 'Book', origAmount=10, rate=85.2), currency='USD'),
            dict(E('b4', D(-4), 'expense', 40, 'personal', 'Food', 'Lunch'), currency='SGD')]
    seed(pg, ents, SG(buckets=nb, seen117=True, seen118=True))
    home = pg.inner_text('#app')
    check('Home card: 2 entries saved at the wrong rate (1 INR as 1 SGD)', '2 INR & USD entries were saved at the wrong rate (1 INR as 1 SGD)' in home, home[:500])
    pg.click('#app [data-act=ratefix]'); pg.wait_for_timeout(300)
    by = {e['id']: e for e in J(pg, "__ledger.entries")}
    check('fixed: ₹1,000 is now S$15.15', near(by['b1']['amount'], 15.15) and near(by['b1']['rate'], 0.015152, 1e-6), by['b1'])
    check('fixed: $10 is now S$13.50', near(by['b3']['amount'], 13.5) and by['b3']['rate'] == 1.35, by['b3'])
    check('the right ones are untouched', by['b2']['amount'] == 15.15 and by['b4']['amount'] == 40)
    check('the card is gone after fixing', 'wrong rate' not in pg.inner_text('#app'))
    check('the fixes are queued to sync', len([q for q in J(pg, "__ledger.queue") if q.get('id') in ('b1', 'b3')]) >= 2)
    pg.click('[data-act=undo]'); pg.wait_for_timeout(300)
    by = {e['id']: e for e in J(pg, "__ledger.entries")}
    check('Undo puts them back', by['b1']['amount'] == 1000 and by['b3']['amount'] == 852, [by['b1']['amount'], by['b3']['amount']])
    pg.reload(); pg.wait_for_timeout(900)
    check('the card comes back on the next open', 'wrong rate' in pg.inner_text('#app'))
    pg.click('#app [data-act=issuex]'); pg.wait_for_timeout(200)
    pg.reload(); pg.wait_for_timeout(900)
    check('after x it doesn’t come back for those entries', 'wrong rate' not in pg.inner_text('#app'))
    check('no page errors (4)', not errs, errs); c.close()

    # 5. India home (Asha): her rates stay; offline keeps the old USD rate
    NET['er'] = NET['fr'] = False
    c, pg, errs = phone()
    seed(pg, [], IN(buckets=nb, seen117=True, seen118=True, rates={'USD': 85.5, 'SGD': 64.1}, usdRate=85.5, rateDate=D(-1)))
    s = S(pg)
    check('India home, offline: her rates are kept', s['rates'].get('USD') == 85.5 and s['rates'].get('SGD') == 64.1 and s.get('ratesFor') == 'INR', s.get('rates'))
    card = typein(pg, '$10 coffee')
    check('$10 ≈ ₹855', '≈ ₹855' in card, card)
    check('no page errors (5)', not errs, errs); c.close()
    NET['er'] = NET['fr'] = True
    c, pg, errs = phone()
    seed(pg, [], IN(buckets=nb, seen117=True, seen118=True, rates={'USD': 85.5}, usdRate=85.5, rateDate=D(-1)))
    s = S(pg)
    check('India home, online: today’s rates come in', near(s['rates'].get('USD'), 85.47) and s.get('rateDate') == T and s.get('ratesFor') == 'INR', s.get('rates'))

    # 6. Settings: switching home to Singapore looks rates up again for SGD
    pg.click('[data-act=settings]'); pg.wait_for_timeout(200)
    sec = pg.locator('[data-act=setsec]').all()
    for x in sec:
      if 'Money' in x.inner_text(): x.click(); break
    pg.wait_for_timeout(200)
    pg.select_option('#homeCountry', 'sg'); pg.wait_for_timeout(600)
    s = S(pg)
    check('home switched to SGD: rates are for SGD now', s.get('home') == 'SGD' and s.get('ratesFor') == 'SGD' and 'SGD' not in s['rates'] and near(s['rates'].get('INR'), 1 / 66, 1e-5), [s.get('home'), s.get('ratesFor'), s.get('rates')])
    check('no page errors (6)', not errs, errs); c.close()

    # 7. switching the currency on the details page never keeps the old currency's rate
    c, pg, errs = phone()
    seed(pg, [], SG(buckets=nb, seen117=True, seen118=True))
    pg.click('#app [data-act=capture][data-m=type]') if pg.locator('#app [data-act=capture][data-m=type]').count() else None
    pg.wait_for_timeout(300)
    if not pg.is_visible('#f_amt'): J(pg, "document.querySelector('[data-act=manual]') && document.querySelector('[data-act=manual]').click()"); pg.wait_for_timeout(300)
    if pg.is_visible('#f_amt'):
      pg.fill('#f_amt', '10'); pg.click('#layer [data-act=cur]'); pg.wait_for_timeout(300)
      cur = pg.inner_text('.big-amt .cur'); rate = pg.input_value('#f_rate') if pg.is_visible('#f_rate') else ''
      check('S$ → US$ on Add entry uses the USD rate (1.35), not 1', rate == '1.35', [cur, rate])
    else:
      check('Add entry opened', False, pg.inner_text('#app')[:300])
    check('no page errors (7)', not errs, errs); c.close()

    # 8. maths and "and" on the check card (India home)
    c, pg, errs = phone(360)
    seed(pg, [], IN(buckets=nb, seen117=True, seen118=True))
    card = typein(pg, 'Spent INR 300 + INR 200 at Costa Coffee')
    check('"300 + 200" is one entry of ₹500 with the working shown', '₹500' in card and '300 + 200' in card and 'Costa' in card and 'entries' not in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    e = last(pg); check('saved ₹500 once', e['amount'] == 500 and J(pg, "__ledger.entries.length") == 1, e)
    card = typein(pg, 'spent INR 300 and INR 200 at Costa Coffee')
    check('"300 and 200" at one place is one entry of ₹500, with "Make it 2 entries" (1.18 decisions 2 and 3)', '₹500' in card and '300 + 200' in card and 'Make it 2 entries' in card and 'entries ·' not in card, card)
    pg.click('#quickPreview [data-act=groupsplit]'); pg.wait_for_timeout(300); card = pg.inner_text('#quickPreview')
    check('Make it 2 entries: a list card, 2 entries · ₹500', '2 entries · ₹500' in card and card.count('Costa') >= 2 and '₹300' in card and '₹200' in card, card)
    check('the list card has Save all 2 and Make it one entry', 'Save all 2' in card and 'Make it one entry' in card, card)
    check('the list card fits a 360px phone', J(pg, "document.documentElement.scrollWidth") <= 360)
    pg.click('#quickPreview [aria-label="Check entry 2"]'); pg.wait_for_timeout(300) # the row itself (1.18 rows also have ✎)
    lay = pg.inner_text('#layer')
    check('tapping a row opens "Entry 2 of 2" with Done (nothing saved yet)', 'Entry 2 of 2' in lay and 'Done' in lay and J(pg, "__ledger.entries.length") == 1, lay[:200])
    pg.fill('#f_amt', '250'); pg.dispatch_event('#f_amt', 'input'); pg.click('#layer [data-act=manyback]'); pg.wait_for_timeout(300)
    card = pg.inner_text('#quickPreview')
    check('Done goes back to the list with the change: ₹550', '2 entries · ₹550' in card and '₹250' in card and pg.input_value('#say').startswith('spent INR 300'), card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150)
    ents = sorted(J(pg, "__ledger.entries"), key=lambda e: e['createdAt'])
    check('Save all saves both: ₹300 and ₹250', [x['amount'] for x in ents[-2:]] == [300, 250] and all('Costa' in x['title'] for x in ents[-2:]), [(x['amount'], x['title']) for x in ents])
    bt = pg.inner_text('#layer [data-act=quicksave]') if pg.locator('#layer [data-act=quicksave]').count() else ''
    check('1.22: the Save button says "✓ Saved all 2 · ₹550" (no banner, no Undo)', '✓ Saved all 2 · ₹550' in bt and pg.locator('#layer [data-act=undo]').count() == 0, bt)
    pg.wait_for_timeout(1000)
    pg.evaluate("()=>{const e=__ledger.entries; const keep=e.slice().sort((a,b)=>a.createdAt-b.createdAt).slice(0,-2); localStorage.xt_entries=JSON.stringify(keep)}"); pg.reload(); pg.wait_for_timeout(600)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    check('(the two taken off again for the next checks)', J(pg, "__ledger.entries.length") == 1)
    card = typein(pg, 'spent INR 300 and INR 200 at Costa Coffee')
    pg.click('#quickPreview [data-act=groupsplit]'); pg.wait_for_timeout(300)
    pg.locator('#quickPreview [data-act=manyoff]').nth(1).click(); pg.wait_for_timeout(200)
    card = pg.inner_text('#quickPreview')
    check('x leaves a row out, with Put back', '1 entry · ₹300' in card and 'Left out' in card and 'Put back' in card and 'Save it' in card, card)
    pg.click('#quickPreview [data-act=manyput]'); pg.wait_for_timeout(200)
    check('Put back brings it back', '2 entries · ₹500' in pg.inner_text('#quickPreview'))
    pg.click('#quickPreview [data-act=manyone]'); pg.wait_for_timeout(200)
    card = pg.inner_text('#quickPreview')
    check('Make it one entry: ₹500 with "300 + 200"', '₹500' in card and '300 + 200' in card and 'entries' not in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    e = last(pg); check('…saved as one ₹500 entry', e['amount'] == 500 and J(pg, "__ledger.entries.length") == 2, e)
    for w in (320,):
      pg.set_viewport_size({'width': w, 'height': 780}); typein(pg, 'swiggy 450 and zomato 320 and uber 180')
      check(f'a 3-row list fits at {w}px', J(pg, "document.documentElement.scrollWidth") <= w, J(pg, "document.documentElement.scrollWidth"))
    check('no page errors (8)', not errs, errs); c.close()

    # 9. Singapore home: rupees and "and", with and without rates
    c, pg, errs = phone()
    seed(pg, [], SG(buckets=nb, seen117=True, seen118=True))
    card = typein(pg, 'spent INR 300 and INR 200 at Costa Coffee')
    check('SGD home: one entry of ₹500 in rupees, never S$500', '₹500' in card and 'S$' in card and 'S$500' not in card and 'Make it 2 entries' in card, card)
    pg.click('#quickPreview [data-act=groupsplit]'); pg.wait_for_timeout(300); card = pg.inner_text('#quickPreview')
    check('SGD home: rows show ₹300 ≈ S$4.55 and ₹200 ≈ S$3.03, total S$7.58 (1.22: home cents, so the rows add up)', '₹300 ≈ S$4.55' in card and '₹200 ≈ S$3.03' in card and '2 entries · S$7.58' in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    ents = sorted(J(pg, "__ledger.entries"), key=lambda e: e['createdAt'])
    check('saved in SGD with the rupee amounts kept', [(x['origAmount'], round(x['amount'], 2)) for x in ents] == [(300, 4.55), (200, 3.03)], [(x['origAmount'], x['amount']) for x in ents])
    check('no page errors (9)', not errs, errs); c.close()
    NET['er'] = NET['fr'] = False
    c, pg, errs = phone()
    seed(pg, [], SG(buckets=nb, seen117=True, seen118=True))
    card = typein(pg, 'spent INR 300 and INR 200 at Costa Coffee', 1800)
    check('no rate: the joined entry says "Needs the INR rate" and Fix & save', card.count('Needs the INR rate') == 1 and 'Fix & save' in card, card)
    pg.click('#quickPreview [data-act=groupsplit]'); pg.wait_for_timeout(300); card = pg.inner_text('#quickPreview')
    check('no rate: both rows say "Needs the INR rate" and the button says Fix 2 & save', card.count('Needs the INR rate') == 2 and 'Fix 2 & save' in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    check('…which opens Entry 1 of 2 at the rate field', 'Entry 1 of 2' in pg.inner_text('#layer') and 'Add the INR rate' in pg.inner_text('#layer'))
    check('nothing saved at 1:1', not J(pg, "__ledger.entries.length"))
    check('no page errors (10)', not errs, errs); c.close()
    NET['er'] = NET['fr'] = True

    # 11. a total or a balance said with the amounts is left out, never counted twice
    c, pg, errs = phone()
    seed(pg, [], IN(buckets=nb, seen117=True, seen118=True))
    card = typein(pg, 'coffee 300 and cab 200, total 500', 1200)
    check('a total said at the end is left out: 2 entries · ₹500, Save all 2', '2 entries · ₹500' in card and 'Left out · Total · ₹500' in card and 'Save all 2' in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    check('…and only the two are saved', sorted(e['amount'] for e in J(pg, "__ledger.entries")) == [200, 300], J(pg, "__ledger.entries.map(e=>e.amount)"))
    card = typein(pg, 'coffee 300 and cake 200, total 500', 1200)
    check('one kind of thing with its total: one entry of ₹500, the total not counted again', '₹500' in card and 'Coffee & cake' in card and '1,000' not in card and 'Left out' not in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    check('…saved once as ₹500', sorted(e['amount'] for e in J(pg, "__ledger.entries")) == [200, 300, 500], J(pg, "__ledger.entries.map(e=>e.amount)"))
    card = typein(pg, 'spent 300 on lunch, 1700 left', 1500)
    check('"1700 left" is not spending: one card, ₹300 Lunch', '₹300' in card and 'Lunch' in card and '1,700' not in card and 'entries' not in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    check('…saved as ₹300 Lunch', (last(pg)['amount'], last(pg)['title']) == (300, 'Lunch'), last(pg))
    check('no page errors (11)', not errs, errs); c.close()
    b.close()
finally:
  srv.terminate()
print('\nALL OK' if not fails else f'\n{len(fails)} FAILED: {fails}')
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
