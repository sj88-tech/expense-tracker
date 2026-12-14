import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.18 decisions: the same bucket and sub-bucket said together is one entry ("Make it N entries" brings the pieces back),
# "plus" between two different things is two entries, list rows have ✎ and ×, and a plain "What did you mean?"
# asks when Gemini counts the money differently (Gemini is faked here; it is never named in that box).
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8783', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8783/'
GEM = {}; gemSeen = []
def router(r):
  u = r.request.url
  if u.startswith('https://generativelanguage.googleapis.com/'):
    body = json.loads(r.request.post_data); said = body['contents'][0]['parts'][0]['text']
    gemSeen.append(body); ans = GEM.get(said.strip().lower())
    if ans is None: return r.fulfill(status=500, body='{}')
    return r.fulfill(status=200, headers={'Content-Type': 'application/json'}, body=json.dumps({'candidates': [{'content': {'parts': [{'text': json.dumps(ans)}]}}]}))
  return r.continue_() if u.startswith('http://localhost') else r.abort()

SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"
J = lambda pg, js: pg.evaluate(js)

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(w=390):
      c = b.new_context(viewport={'width': w, 'height': 844}); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs
    IN = lambda **k: dict({'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': True}, **k)
    def typein(pg, text, wait=700):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')
    def last(pg): return sorted(J(pg, "__ledger.entries"), key=lambda e: e['createdAt'])[-1]
    card = lambda pg: pg.inner_text('#quickPreview')

    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    pg.evaluate(SEED, [[], IN(buckets=nb)]); pg.reload(); pg.wait_for_timeout(900)

    # 1. a spoken shopping list is one entry, and "Make it 3 entries" brings the pieces back
    t = typein(pg, 'milk 60, bread 45, eggs 90')
    check('shopping list: one entry, ₹195, "Milk, bread & eggs", the sum shown', '₹195' in t and 'Milk, bread & eggs' in t and '60 + 45 + 90' in t and 'entries ·' not in t, t)
    check('shopping list: "Make it 3 entries" on the card', 'Make it 3 entries' in t, t)
    pg.click('#quickPreview [data-act=groupsplit]'); pg.wait_for_timeout(300); t = card(pg)
    check('Make it 3 entries: the list of 3, ₹195', '3 entries · ₹195' in t and 'Milk' in t and 'Bread' in t and 'Eggs' in t, t)
    check('each row has ✎ and ×', pg.locator('#quickPreview [aria-label^="Edit entry"]').count() == 3 and pg.locator('#quickPreview [data-act=manyoff]').count() == 3)
    n0 = len(J(pg, "__ledger.entries"))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    check('Save all 3 saves three entries', len(J(pg, "__ledger.entries")) == n0 + 3)

    # 2. the same kind of thing said with "+" is saved as one entry, with what it was made of in the note
    t = typein(pg, 'Swiggy 450 + Zomato 320')
    check('"Swiggy 450 + Zomato 320": one entry "Swiggy + Zomato", ₹770', '₹770' in t and 'Swiggy + Zomato' in t and 'entries ·' not in t, t)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400); e = last(pg)
    check('saved as one: ₹770, "Swiggy + Zomato", note "Swiggy 450, Zomato 320"', e['amount'] == 770 and e['title'] == 'Swiggy + Zomato' and e.get('note') == 'Swiggy 450, Zomato 320', e)

    # 3. "plus" between two different things: two entries
    t = typein(pg, 'coffee 200 plus cab 300')
    check('"coffee 200 plus cab 300": two entries', '2 entries · ₹500' in t and 'Coffee' in t and 'Cab' in t, t)
    # ✎ opens that row; its bucket is picked bucket first, then sub-bucket
    pg.click('#quickPreview [aria-label="Edit entry 2"]'); pg.wait_for_timeout(400)
    rv = pg.inner_text('body')
    check('✎ opens "Entry 2 of 2" for the cab', 'Entry 2 of 2' in rv and '300' in rv, rv[:300])
    pg.click('[data-act=picker]'); pg.wait_for_timeout(300)
    check('the bucket picker shows buckets as tiles (then the sub-buckets of the one you tap)', pg.locator('#pickerSheet [data-act=pickb]').count() >= 4)
    pg.click('#pickerSheet [data-act=closepicker]'); pg.wait_for_timeout(200)
    pg.click('[data-act=manyback]'); pg.wait_for_timeout(400); t = card(pg)
    check('Done goes back to the list', '2 entries · ₹500' in t, t)

    # 4. a joined row inside a list: ✎ shows "Make it 2 entries"
    t = typein(pg, 'milk 60 and cab 200 and bread 45')
    check('"milk 60 and cab 200 and bread 45": "Milk & bread" ₹105 and "Cab" ₹200', '2 entries · ₹305' in t and 'Milk & bread' in t and '₹105' in t and '60 + 45' in t, t)
    pg.click('#quickPreview [aria-label="Edit entry 1"]'); pg.wait_for_timeout(400)
    check('the joined row keeps its title in the editor', pg.input_value('#f_title') == 'Milk & bread', pg.input_value('#f_title'))
    pg.click('[data-act=groupsplit]'); pg.wait_for_timeout(400); t = card(pg)
    check('Make it 2 entries from the editor: back to a list of 3', '3 entries · ₹305' in t, t)

    # 4b. a link or shortcut with several entries (?say=) opens the Speak card with the list, not one entry
    pg.goto(BASE + '?say=' + 'coffee 200 plus cab 300'.replace(' ', '%20')); pg.wait_for_timeout(900); t = card(pg)
    check('?say= with two entries: the list card, both kept', '2 entries · ₹500' in t and 'Coffee' in t and 'Cab' in t, t)
    pg.goto(BASE + '?say=' + 'milk 60, bread 45, curd 40, apples 180, bananas 50'.replace(' ', '%20').replace(',', '%2C')); pg.wait_for_timeout(900); t = card(pg)
    check('?say= with a shopping list: one Grocery entry, fruit included', '₹375' in t and 'Household · Grocery' in t and 'Make it 5 entries' in t, t)

    # 5. Gemini on (a key on the phone)
    pg.evaluate("localStorage.setItem('xt_gemkey','AIzaTEST-not-real-0000000000000000000')"); pg.reload(); pg.wait_for_timeout(800)
    # 5a. Gemini counts the money differently: ask, plainly
    GEM['coffee 200 plus cab 300'] = {'entries': [{'type': 'expense', 'amount': 500, 'currency': 'INR', 'bucket': 'personal', 'sub': None, 'title': 'Coffee and cab', 'confident': True}]}
    t = typein(pg, 'coffee 200 plus cab 300', 2200)
    check('list: Gemini was asked with the list instructions', any('separate payments' in g['systemInstruction']['parts'][0]['text'] for g in gemSeen))
    check('list, different money: "What did you mean?" at the top, both readings', 'What did you mean?' in t and '2 entries · ₹500' in t and '1 entry · ₹500' in t, t)
    ask = pg.inner_text('#quickPreview .askbox') if pg.locator('#quickPreview .askbox').count() else ''
    check('the question never names Gemini', ask and 'Gemini' not in ask and '✨' not in ask, ask)
    pg.click('#quickPreview [data-act=asktheirs]'); pg.wait_for_timeout(300); t = card(pg)
    check('picking the other reading: one entry of ₹500', '₹500' in t and 'entries ·' not in t and 'What did you mean?' not in t, t)
    # 5b. Gemini agrees on the money: its titles slip in quietly
    GEM['lunch 450 and cab 200'] = {'entries': [
      {'type': 'expense', 'amount': 450, 'currency': 'INR', 'bucket': 'personal', 'sub': None, 'title': 'Lunch with team', 'confident': True},
      {'type': 'expense', 'amount': 200, 'currency': 'INR', 'bucket': 'personal', 'sub': None, 'title': 'Cab to office', 'confident': True}]}
    t = typein(pg, 'lunch 450 and cab 200', 2200)
    check('list, same money: Gemini\'s titles, no question', 'Lunch with team' in t and 'Cab to office' in t and 'What did you mean?' not in t, t)
    # 5c. an amount that isn't in the words is ignored
    GEM['tea 50 and samosa 30'] = {'entries': [{'type': 'expense', 'amount': 80, 'currency': 'INR', 'bucket': 'personal', 'sub': None, 'title': 'Tea', 'confident': True}, {'type': 'expense', 'amount': 999, 'currency': 'INR', 'bucket': 'personal', 'sub': None, 'title': 'Samosa', 'confident': True}]}
    t = typein(pg, 'tea 50 and samosa 30', 2200)
    check('list: Gemini making up ₹999 is ignored', 'What did you mean?' not in t and '999' not in t and '₹80' in t, t)
    # 5d. one entry: Gemini's amount differs (and is in the words): ask
    GEM['taxi 300 and 50 tip'] = {'type': 'expense', 'amount': 300, 'currency': 'INR', 'bucket': 'personal', 'sub': None, 'title': 'Taxi', 'confident': True}
    t = typein(pg, 'taxi 300 and 50 tip', 2200)
    check('one entry, different money: "What did you mean?" ₹350 or ₹300', 'What did you mean?' in t and '₹350' in t and '₹300' in t, t)
    ask = pg.inner_text('#quickPreview .askbox')
    check('each choice says what it is: "₹350 Taxi + tip" or "₹300 Taxi"', '₹350\nTaxi + tip' in ask and '₹300\nTaxi' in ask, ask)
    check('until you choose, the card keeps the title that matches ₹350', 'Taxi + tip' in t.split('What did you mean?')[-1].split('₹300\nTaxi')[-1], t)
    pg.click('#quickPreview [data-act=asktheirs]'); pg.wait_for_timeout(300); t = card(pg)
    check('picking ₹300: ₹300, "Taxi"', t.strip().startswith('₹300') and '\nTaxi\n' in t and 'What did you mean?' not in t, t)
    # 5e. one entry: Gemini's amount isn't in the words: no question
    GEM['taxi 400'] = {'type': 'expense', 'amount': 999, 'currency': 'INR', 'bucket': 'personal', 'sub': None, 'title': 'Taxi', 'confident': True}
    t = typein(pg, 'taxi 400', 2200)
    check('one entry: a made-up amount is ignored', 'What did you mean?' not in t and '₹400' in t, t)
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('all passed' if not fails else f'{len(fails)} failed: {fails}')
sys.exit(1 if fails else 0)
