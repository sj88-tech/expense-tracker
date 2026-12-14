import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.22 fixes, group g2 (what a note means), seen on the Speak card in the app. The full rule checks are in f122_g2.js.
# Run through runport: python -X utf8 tests/runport.py f122_g2.py <port> [webkit]
import subprocess, time, json, datetime
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8791', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8791/'
NOW = time.time() * 1000

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata', has_touch=True)
    c.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
    c.add_init_script('delete window.webkitSpeechRecognition')
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
    nb = pg.evaluate("XT.STARTER_BUCKETS(['Mom', 'Dad', 'Kabir'])")
    ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
          'buckets': nb, 'trips': [], 'lastBackup': int(NOW)}
    ENTS = [{'id': 'p1', 'date': datetime.date.today().isoformat(), 'type': 'lent', 'amount': 100, 'currency': 'INR', 'bucket': 'loans', 'sub': None, 'person': 'Rahul', 'title': 'Lent to Rahul', 'note': '', 'raw': '', 'createdAt': 1}]
    pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ENTS])
    pg.reload(); pg.wait_for_timeout(800)

    def typein(text, wait=900):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(wait)
      return pg.inner_text('#quickPreview')

    card = typein('bought milk 60')
    check('B039 "bought milk 60": no "Which one is it?"', 'Which one is it?' not in card and 'Milk' in card, card)
    card = typein('shirt and groceries 600')
    check('B039 unchanged: "shirt and groceries 600" still asks', 'Which one is it?' in card, card)
    card = typein('petrol 5 litres at 105')
    check('B040 "petrol 5 litres at 105" shows ₹525 with 5 × 105', '₹525' in card and '5 × 105' in card, card)
    card = typein('dinner 2400, tip was 200')
    check('B042 "dinner 2400, tip was 200" is one ₹2,600 Dinner + tip', '₹2,600' in card and 'Dinner + tip' in card, card)
    card = typein('returned the shirt 1299')
    check('B041 "returned the shirt 1299" is a Shirt refund', 'Shirt refund' in card, card)
    card = typein('lent bro 1000')
    check('B043 "lent bro 1000" is Lent to Kabir', 'Lent to Kabir' in card and 'Bro' not in card, card)
    card = typein('दूध 60 और ब्रेड 40')
    check('B044 "दूध 60 और ब्रेड 40" is Milk & bread, 60 + 40 (two groceries joined, L035)', 'Milk & bread' in card and '60 + 40' in card and '₹100' in card, card)
    card = typein('dawai 450 mummy ke liye')
    check('B045 "dawai 450 mummy ke liye" is titled Medicines · for Mom', 'Medicines · for Mom' in card, card)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(400)
    es = pg.evaluate('JSON.parse(localStorage.xt_entries)')
    check('B045 saved with that title', any(e.get('title') == 'Medicines · for Mom' and e.get('amount') == 450 for e in es), [e.get('title') for e in es])
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()

print('all passed' if not fails else '%d failed' % len(fails))
sys.exit(1 if fails else 0)
