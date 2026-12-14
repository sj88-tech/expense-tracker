import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.19: the yellow notes for card bills, EMIs, cash and wallets: on the card and under their own row in a list,
# what each answer saves, the answer remembered, Gemini can't undo it, the recap's "Left out" list and the one-time look at past entries.
import subprocess, time, json, re, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8794', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8794/'
norm = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^\w\s]', ' ', re.sub(r'(?<=\d),(?=\d)', '', s.lower()))).strip()
E = lambda **k: dict({'type': 'expense', 'currency': 'INR', 'bucket': 'misc', 'sub': None, 'person': None, 'note': None, 'date': None, 'splitPerson': None, 'splitShare': None, 'tripRelated': None, 'country': None, 'confident': True}, **k)
GEM = {}
def router(r):
  u = r.request.url
  if u.startswith('https://generativelanguage.googleapis.com/') and r.request.method == 'GET': return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body='{}')  # 1.19.1: Speak warms the line
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); said = body['contents'][0]['parts'][0]['text']
    lst = 'entries' in json.dumps(body['generationConfig'].get('responseSchema', {}))[:200]
    ans = GEM.get(('L:' if lst else '') + norm(said))
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()

today = datetime.date.today(); D = lambda n: (today - datetime.timedelta(days=n)).isoformat()
def ent(i, title, amt, days, **k): return dict({'id': 'e' + str(i), 'date': D(days), 'type': 'expense', 'amount': amt, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': title, 'note': '', 'createdAt': 1}, **k)
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); errs = []
    def phone(entries=None, gem=False, extra=None):
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata'); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      S = dict({'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True, 'buckets': nb, 'trips': []}, **(extra or {}))
      pg.evaluate("([s,e,g])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s);if(g)localStorage.setItem('xt_gemkey','AIzaTEST-not-real-0000000000000000000')}", [S, entries or [], gem])
      pg.reload(); pg.wait_for_timeout(900)
      return c, pg
    def speak(pg): pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    def say(pg, t, wait=1300):
      pg.fill('#say', ''); pg.fill('#say', t); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')
    boxes = lambda pg: pg.eval_on_selector_all('#quickPreview .flowbox', 'bs => bs.map(b => b.innerText.replace(/\\s+/g, " "))')
    on = lambda pg: pg.eval_on_selector_all('#quickPreview .flowbox .askopt.on', 'bs => bs.map(b => b.dataset.v)')
    saved = lambda pg: pg.evaluate('__ledger.entries.map(e => ({ t: e.title, a: e.amount, type: e.type, b: e.bucket, s: e.sub, k: e.flowKind || null }))')
    def save(pg): pg.click('#quickPreview [data-act=quicksave]'); pg.wait_for_timeout(700)

    # 1. a card bill: the note, why it's answered, and what each answer saves
    c, pg = phone(entries=[ent(1, 'Groceries', 3000, 5), ent(2, 'Dinner', 2500, 8)])
    speak(pg); txt = say(pg, 'Pay credit card bill. 1200')
    bx = boxes(pg)
    check('card bill: the yellow note shows', len(bx) == 1 and 'Did you already log what you bought with this card?' in bx[0], txt)
    check('…with what was logged in the last 30 days', bx and '₹5,500' in bx[0] and 'in the last 30 days' in bx[0], bx)
    check('…answered Yes (you logged plenty)', on(pg) == ['yes'], on(pg))
    check('the card says "Card bill · not spending"', 'Card bill · not spending' in txt, txt)
    check('no "not sure about the bucket" hint', 'Not sure about the bucket' not in txt, txt)
    pg.click('#quickPreview .flowbox [data-v=no]'); pg.wait_for_timeout(200); txt = pg.inner_text('#quickPreview')
    check('No: it counts as spending', 'Counts as spending' in txt and on(pg) == ['no'], txt)
    pg.click('#quickPreview .flowbox [data-v=yes]'); pg.wait_for_timeout(200)
    save(pg); es = saved(pg); bill = [e for e in es if e['a'] == 1200]
    check('saved as not spending, Card bill', bill and bill[0]['type'] == 'transfer' and bill[0]['b'] == 'transfers' and bill[0]['s'] == 'Card bill', es)
    pg.evaluate("document.querySelector('#layer [data-act=close]') && document.querySelector('#layer [data-act=close]').click()"); pg.wait_for_timeout(300)
    home = pg.inner_text('#app')
    check('Home row: "Not in spending"', 'Not in spending' in home, home[:600])
    st = pg.evaluate('JSON.parse(localStorage.xt_settings).flowAns || {}')
    check('the answer is remembered for the card', any(k.startswith('bill') and v == 'yes' for k, v in st.items()), st)
    c.close()

    # 2. a card bill when you logged little: answered No, with "only"
    c, pg = phone(entries=[ent(1, 'Tea', 100, 3)], extra={'flowAns': {'bill:': 'yes'}})
    speak(pg); say(pg, 'HDFC credit card bill 18000')
    bx = boxes(pg)
    check('logged little: answered No, says "only ₹100"', on(pg) == ['no'] and bx and 'only ₹100' in bx[0], bx)
    c.close()

    # 3. an EMI: No the first time; Yes is remembered
    c, pg = phone()
    speak(pg); txt = say(pg, 'Paid EMI. for phone, 1200.')
    bx = boxes(pg)
    check('EMI: "Did you log the phone’s full price…"', bx and 'phone’s full price' in bx[0], bx)
    check('…answered No the first time', on(pg) == ['no'], on(pg))
    pg.click('#quickPreview .flowbox [data-v=yes]'); pg.wait_for_timeout(200)
    check('Yes: "EMI · not spending"', 'EMI · not spending' in pg.inner_text('#quickPreview'))
    save(pg)
    if not pg.is_visible('#say'): speak(pg)
    say(pg, 'Paid EMI for laptop 3000')
    check('next EMI: starts on Yes', on(pg) == ['yes'], on(pg))
    c.close()

    # 4. several entries: the note sits under its own row and names it; only that row
    c, pg = phone()
    speak(pg); txt = say(pg, 'Paid EMI. for phone, 1200. Japan trip, 200')
    bx = boxes(pg)
    check('list: one note, for the EMI only', len(bx) == 1 and 'Phone EMI' in bx[0] and 'Japan' not in bx[0], bx)
    pos = pg.evaluate("""() => { const rows = [...document.querySelectorAll('#quickPreview .mlist > *')]; return rows.map(r => r.classList.contains('mflow') ? 'NOTE' : (r.querySelector('.t') || r).innerText.trim().split('\\n')[0]); }""")
    check('…right under the EMI row', pos[:3] == ['Phone EMI', 'NOTE', 'Japan trip'] or (len(pos) > 1 and pos[0].startswith('Phone EMI') and pos[1] == 'NOTE'), pos)
    pg.click('#quickPreview .flowbox [data-v=yes]'); pg.wait_for_timeout(200); txt = pg.inner_text('#quickPreview')
    check('Yes in the list: the row says "EMI · not spending"', 'EMI · not spending' in txt, txt)
    c.close()
    c, pg = phone()
    speak(pg); say(pg, 'HDFC credit card bill 18000 and coffee 200 and took 2000 from ATM')
    bx = boxes(pg)
    check('a bill and cash in one note: two notes, each named', len(bx) == 2 and any('card' in x for x in bx) and any('cash' in x for x in bx), bx)
    c.close()

    # 5. cash and wallets
    c, pg = phone()
    speak(pg); say(pg, 'Took out 2000 from ATM')
    bx = boxes(pg)
    check('cash: "Will you log what you buy with this cash?", Yes', bx and 'this cash' in bx[0] and on(pg) == ['yes'], bx)
    say(pg, 'Added 500 to Paytm wallet')
    bx = boxes(pg)
    check('wallet: names it', bx and 'Paytm' in bx[0], bx)
    c.close()

    # 6. no note: loans, fees, someone else's bill; savings and own-account moves aren't spending
    c, pg = phone()
    speak(pg)
    for t in ['Home loan EMI 25000', 'Credit card late fee 500', "Paid mom's card bill 5000", 'Lunch on my HDFC card 400']:
      say(pg, t); check('no note: ' + t, not boxes(pg), boxes(pg))
    txt = say(pg, 'FD 50000')
    check('FD: "Savings · not spending", no note', 'Savings · not spending' in txt and not boxes(pg), txt)
    txt = say(pg, 'Moved 10000 to my SBI account')
    check('own account: "Transfer · not spending"', 'Transfer · not spending' in txt and not boxes(pg), txt)
    c.close()

    # 7. Gemini can't undo the answer
    GEM[norm('Pay credit card bill. 1200')] = E(title='Credit card payment', amount=1200, bucket='personal', sub='Shopping')
    c, pg = phone(gem=True, entries=[ent(1, 'Groceries', 3000, 5)])
    speak(pg); txt = say(pg, 'Pay credit card bill. 1200', 2600)
    check('with Gemini: the note stays and the bill stays out', boxes(pg) and 'Card bill · not spending' in txt, txt)
    save(pg); es = saved(pg)
    check('…saved as not spending', any(e['a'] == 1200 and e['type'] == 'transfer' for e in es), es)
    c.close()

    # 8. the recap lists it, and Add it puts it back in spending
    m = (today.replace(day=1) - datetime.timedelta(days=1))
    prev = m.replace(day=10).isoformat()
    tr = dict(ent(9, 'HDFC card bill', 12000, 0), date=prev, type='transfer', bucket='transfers', sub='Card bill', flowKind='bill')
    c, pg = phone(entries=[tr, dict(ent(10, 'Lunch', 500, 0), date=prev), dict(ent(11, 'FD', 5000, 0), date=prev, type='investment', bucket='investments', sub='Savings')])
    pg.evaluate(f"document.dispatchEvent(new Event('x'))")
    pg.evaluate(f"(()=>{{const b=document.createElement('button');b.dataset.act='recap';b.dataset.m='{prev[:7]}';document.body.appendChild(b);b.click();b.remove();}})()"); pg.wait_for_timeout(400)
    t = pg.inner_text('#layer')
    check('recap: "Left out of your spending" with the bill and why', 'Left out of your spending' in t and 'HDFC card bill' in t and 'already logged' in t, t[:900])
    check('recap: "Savings and SIPs" ₹5,000', 'Savings and SIPs' in t and '5,000' in t, t)
    check('recap: spent ₹500 before', '₹500' in t.split('Earned')[0], t[:200])
    pg.click('#layer [data-act=leftadd]'); pg.wait_for_timeout(300); t = pg.inner_text('#layer')
    check('Add it: spent ₹12,500, Undo shown', '12,500' in t.split('Earned')[0] and 'Undo' in t, t[:400])
    pg.click('#layer [data-act=leftundo]'); pg.wait_for_timeout(300); t = pg.inner_text('#layer')
    check('Undo: back to ₹500', '₹500' in t.split('Earned')[0], t[:200])
    c.close()

    # 9. past entries: shown once, ticked by the same rules, moved together, Undo
    past = [ent(1, 'Credit card bill', 3000, 3), ent(2, 'Swiggy', 9000, 4), ent(3, 'ATM', 2000, 6, bucket='misc', sub=None), ent(4, 'FD', 5000, 7), ent(5, 'Coffee', 200, 2)]
    c, pg = phone(entries=past, extra={'seen119past': False})
    home = pg.inner_text('#app')
    check('Home: "3 past entries may not be spending"', '3 past entries may not be spending' in home, home[:500])
    pg.click('[data-act=pastopen]'); pg.wait_for_timeout(300)
    t = pg.inner_text('#pickerSheet')
    ticks = pg.evaluate("Object.fromEntries([...document.querySelectorAll('[data-pastck]')].map(c => [c.dataset.pastck, c.checked]))")
    check('the sheet: bill and FD ticked, cash not', ticks == {'e1': True, 'e3': False, 'e4': True}, ticks)
    check('…button says "Take 2 out of spending"', 'Take 2 out of spending' in t, t)
    pg.click('[data-pastck=e3]'); pg.wait_for_timeout(100)
    check('ticking cash: "Take 3"', 'Take 3 out of spending' in pg.inner_text('#pickerSheet'))
    pg.click('[data-act=pastmove]'); pg.wait_for_timeout(400)
    es = {e['t']: e for e in saved(pg)}
    check('moved: bill → Card bill, ATM → Cash, FD → Savings, coffee untouched', es['Credit card bill']['type'] == 'transfer' and es['ATM']['s'] == 'Cash' and es['FD']['type'] == 'investment' and es['FD']['s'] == 'Savings' and es['Coffee']['type'] == 'expense', es)
    check('the card is gone', 'may not be spending' not in pg.inner_text('#app'))
    pg.click('[data-act=undo]'); pg.wait_for_timeout(400)
    es = {e['t']: e for e in saved(pg)}
    check('Undo puts them back', all(e['type'] == 'expense' for e in es.values()) and 'may not be spending' not in pg.inner_text('#app'), es)
    c.close()

    # 11. your tap survives re-typing; a nudged answer isn't remembered as yours
    c, pg = phone(entries=[ent(1, 'Groceries', 9000, 5)])
    speak(pg); say(pg, 'HDFC card bill 20000')
    check('starts on Yes', on(pg) == ['yes'], on(pg))
    pg.click('#quickPreview .flowbox [data-v=no]'); pg.wait_for_timeout(150)
    say(pg, 'HDFC card bill 21000')
    check('after fixing the amount: still No', on(pg) == ['no'], on(pg))
    c.close()
    c, pg = phone(entries=[ent(1, 'Tea', 100, 3)])
    speak(pg); say(pg, 'ICICI card bill 20000')
    check('nudged to No', on(pg) == ['no'], on(pg))
    save(pg)
    st = pg.evaluate('JSON.parse(localStorage.xt_settings).flowAns || {}')
    check('…and not remembered as your answer', 'bill:icici' not in st, st)
    c.close()

    # 12. "Make it one entry": the coffee stays spending
    c, pg = phone()
    speak(pg); say(pg, 'coffee 200 and moved 5000 to my SBI account')
    pg.click('#quickPreview [data-act=manyone]'); pg.wait_for_timeout(300); txt = pg.inner_text('#quickPreview')
    check('joined: counts as spending, no note', 'Counts as spending' in txt and 'not spending' not in txt and not boxes(pg), txt)
    c.close()

    # 13. a card bill switched to Expense in the edit form: the answer follows
    c, pg = phone(entries=[ent(1, 'Groceries', 9000, 5)])
    speak(pg); say(pg, 'HDFC card bill 20000')
    pg.click('#quickPreview button.btn[data-act=quickedit]')
    pg.wait_for_timeout(300)
    if pg.query_selector('#layer [data-act=dtype][data-t=expense]'):
      pg.click('#layer [data-act=dtype][data-t=expense]'); pg.wait_for_timeout(200)
      pg.click('#layer [data-act=save]')
      pg.wait_for_timeout(500)
      es = saved(pg); st = pg.evaluate('JSON.parse(localStorage.xt_settings).flowAns || {}')
      check('edit → Expense: saved as spending, answer No', any(e['a'] == 20000 and e['type'] == 'expense' for e in es) and st.get('bill:hdfc') == 'no', (es, st))
    else: check('edit form opened', False, pg.inner_text('#layer')[:300])
    c.close()

    # 14. on a trip: a card bill is home money and not trip spending; ATM cash is the trip's
    JP = {'id': 't_jp', 'name': 'Japan · Dec', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'start': D(3), 'end': (today + datetime.timedelta(days=4)).isoformat()}
    JP.update({'pack': 'jp', 'who': 'solo'})
    c, pg = phone(extra={'trip': JP, 'trips': [], 'rates': {'JPY': 0.56}, 'ratesFor': 'INR', 'rateDate': today.isoformat(), 'homeTz': 'Asia/Kolkata'})
    speak(pg); txt = say(pg, 'HDFC card bill 20000')
    check('trip: the bill is in rupees', '₹20,000' in txt and '¥' not in txt.split('Did you')[0] , txt[:300])
    save(pg); es = pg.evaluate('__ledger.entries.map(e => ({ a: e.amount, c: e.currency, trip: e.trip || null }))')
    check('…and not in the trip', es and es[-1]['trip'] is None and es[-1]['c'] == 'INR', es)
    if not pg.is_visible('#say'): speak(pg)
    say(pg, 'took out 10000 from ATM')
    pg.click('#quickPreview .flowbox [data-v=no]'); pg.wait_for_timeout(200); save(pg)
    es = pg.evaluate('__ledger.entries.map(e => ({ t: e.title, c: e.currency, o: e.origAmount, trip: e.trip || null, type: e.type }))')
    cash = [e for e in es if 'Cash' in (e['t'] or '')]
    check('trip: ATM cash answered No is yen and trip spending', cash and cash[0]['c'] == 'JPY' and cash[0]['trip'] == 't_jp' and cash[0]['type'] == 'expense', es)
    c.close()

    # 15. round 2: ATM cash abroad still asks which money; two EMIs keep their own answers; joining different answers is spending
    c, pg = phone()
    speak(pg); txt = say(pg, 'took 5000 from ATM in Bangkok')
    check('ATM in Bangkok: "Rupees or baht?"', 'baht' in txt.lower(), txt[:300])
    say(pg, 'phone EMI 2000 and laptop EMI 3000')
    pg.click('#quickPreview .mflow:nth-of-type(1) .flowbox [data-v=no]') if False else None
    bs = pg.query_selector_all('#quickPreview .flowbox')
    bs[0].query_selector('[data-v=no]').click(); pg.wait_for_timeout(150)
    pg.query_selector_all('#quickPreview .flowbox')[1].query_selector('[data-v=yes]').click(); pg.wait_for_timeout(150)
    say(pg, 'phone EMI 2000 and laptop EMI 3000 yesterday')
    check('two EMIs keep their own answers after re-typing', on(pg) == ['no', 'yes'], on(pg))
    pg.click('#quickPreview [data-act=manyone]'); pg.wait_for_timeout(300); txt = pg.inner_text('#quickPreview')
    check('joined with different answers: counts as spending', 'Counts as spending' in txt and on(pg) == ['no'], (txt[:300], on(pg)))
    c.close()

    # 16. round 4: an EMI counted as spending with no clear bucket still asks for one
    c, pg = phone()
    speak(pg); txt = say(pg, 'EMI 1200 for gadget')
    check('EMI with no clear bucket: "Not sure about the bucket"', 'Not sure about the bucket' in txt, txt[:300])
    c.close()

    # 17. round 6: two savings rows made one stay savings
    c, pg = phone()
    speak(pg); say(pg, 'FD 10000 and RD 5000')
    pg.click('#quickPreview [data-act=manyone]'); pg.wait_for_timeout(300); txt = pg.inner_text('#quickPreview')
    check('FD and RD made one: still savings, not spending', 'not spending' in txt.lower() and 'Counts as spending' not in txt, txt[:300])
    c.close()

    # 18. round 7: your answer stays when rows are added; a second card's bill counts from its own last bill; a kept FD isn't offered again
    c, pg = phone(entries=[ent(1, 'Groceries', 30000, 5)])
    speak(pg); say(pg, 'dinner 500 and HDFC card bill 20000')
    pg.query_selector_all('#quickPreview .flowbox')[0].query_selector('[data-v=no]').click(); pg.wait_for_timeout(150)
    say(pg, 'lunch 200, dinner 500 and HDFC card bill 20000')
    check('answer kept when a row is added before the bill', on(pg) == ['no'], on(pg))
    c.close()
    c, pg = phone(entries=[ent(1, 'Groceries', 23000, 5)])
    speak(pg); say(pg, 'HDFC card bill 20000'); save(pg)
    txt = say(pg, 'ICICI card bill 10000')
    check('a second card the same day: still Yes, counted from 30 days', on(pg) == ['yes'] and 'only ₹0' not in txt, (on(pg), txt[:300]))
    c.close()
    c, pg = phone(entries=[ent(1, 'Coffee', 200, 3)], extra={'seen119past': False})
    speak(pg); say(pg, 'put 10000 in FD')
    pg.click('#quickPreview button.btn[data-act=quickedit]'); pg.wait_for_timeout(300)
    if pg.query_selector('#layer [data-act=dtype][data-t=expense]'):
      pg.click('#layer [data-act=dtype][data-t=expense]'); pg.wait_for_timeout(200); pg.click('#layer [data-act=save]'); pg.wait_for_timeout(500)
      pg.evaluate("document.querySelector('[data-act=close]') && document.querySelector('[data-act=close]').click()"); pg.wait_for_timeout(300)
      home = pg.inner_text('#app')
      check('FD kept as spending: not offered again as a past entry', 'may not be spending' not in home, home[:400])
    else: check('edit form opened (FD)', False, pg.inner_text('#layer')[:300])
    c.close()

    # 10. What's new shows the 1.19 lines
    c, pg = phone(extra={'seen119': False, 'seen1191': False})
    t = pg.inner_text('#layer')
    check("What's new: card bills line", 'Card bills, EMIs and cash' in t and 'Scan up to 10 bills' not in t, t[:400])
    pg.click('#layer [data-act=wnok]'); pg.wait_for_timeout(200)
    check('…and it is marked seen', pg.evaluate('JSON.parse(localStorage.xt_settings).seen119') is True)
    c.close()
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed')
sys.exit(1 if fails else 0)
