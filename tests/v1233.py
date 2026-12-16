import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.23.3: the Owed to you tile on Home lines up on the left like Earned, Net balance and Invested (it was centred).
import subprocess, time, json
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8798', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8798/'
M = '2026-12'
def ent(i, amt, b, title, typ='expense', **k):
  x = {'id': 'e%d' % i, 'date': f'{M}-02', 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x
# her December: ₹6,000 spent, ₹37,000 invested, ₹1,66,590 earned
HERS = [ent(5, 6500, 'loans', 'Lent to Rahul', typ='lent', person='Rahul'), ent(1, 4000, 'personal', 'Shopping'), ent(2, 2000, 'household', 'Groceries'), ent(3, 37000, 'investments', 'SIP', typ='investment'),
        ent(4, 166590, 'income', 'Salary', typ='income')]

try:
  with sync_playwright() as p:
    for bt in (sys.argv[1:] or ['chromium']):
      b = getattr(p, bt).launch(); errs = []
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata')
      c.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
      pg.clock.set_fixed_time('2026-12-16T16:00:00+05:30')
      pg.goto(BASE); pg.wait_for_timeout(300)
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': pg.evaluate('XT.DEFAULT_BUCKETS'), 'trips': [], 'lastBackup': 1797400000000, 'backupRemind': 'off', 'monthBudget': {'amount': 95000, 'family': False, 'invest': True}}
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, HERS])
      pg.reload(); pg.wait_for_timeout(700)
      t = pg.evaluate("[...document.querySelectorAll('#topCard .htile')].map(x=>x.innerText.replace(/\\s+/g,' ').trim())")
      check(bt + ' four tiles: Earned · Owed to you · Net balance · Invested', [x.split(' ')[0] for x in t] == ['Earned', 'Owed', 'Net', 'Invested'], t)
      # where the label and the amount start, measured from each tile's left edge
      off = pg.evaluate("""[...document.querySelectorAll('#topCard .htile')].map(x=>{const L=x.getBoundingClientRect().left,r=e=>{const g=document.createRange();g.selectNodeContents(e);return Math.round(g.getBoundingClientRect().left-L)};return [r(x.querySelector('.l').firstChild),r(x.querySelector('.v'))]})""")
      check(bt + ' Owed to you: its label and amount start where the other tiles\' do', len(set(map(tuple, off))) == 1, off)
      tops = pg.evaluate("[...document.querySelectorAll('#topCard .htile')].slice(0,2).map(x=>Math.round(x.querySelector('.v').getBoundingClientRect().top))")
      check(bt + ' …and its amount sits level with Earned\'s', abs(tops[0] - tops[1]) <= 1, tops)
      ch = pg.evaluate("(()=>{const t=document.querySelector('#topCard .owedpill'),s=t.querySelector('svg');return Math.round(t.getBoundingClientRect().right-s.getBoundingClientRect().right)})()")
      check(bt + ' …the arrow sits at the right edge', ch <= 14, ch)
      pg.click('#topCard .owedpill'); pg.wait_for_timeout(300)
      check(bt + ' …a tap still opens People', pg.evaluate("document.querySelector('nav.tabs [data-v=people]').classList.contains('on') || /People/.test(document.querySelector('#app h1, #app h2')?.innerText||'')"))
      check(bt + ' no page errors', not errs, errs)
      c.close(); b.close()
finally:
  srv.terminate()

print('\n' + ('ALL OK' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
