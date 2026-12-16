import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.23: investments and the monthly budget (the owner's plan, mockups/v1.23-investments.html).
#  N  Net balance always takes off investments, whatever the budget's Investments switch says.
#  T  an Invested tile on Home, only in a month with investments; tiles sit two by two past two.
#  W  no "counted", and short (1.23.1): Home "₹27,000 left of your ₹70,000 budget", what used it shown in colour on the bar
#     (spending, family, investments) and the gauge; Stats "Used ₹43,000 · Bills to come · Budget" in three even columns;
#     the budget sheet says "What uses up your budget" and "you've used ₹X of it".
import subprocess, time, json
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8799', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8799/'
M = '2026-12'
def ent(i, amt, b, title, typ='expense', **k):
  x = {'id': 'e%d' % i, 'date': f'{M}-02', 'type': typ, 'amount': amt, 'currency': 'INR', 'bucket': b, 'sub': None, 'title': title, 'note': '', 'raw': '', 'createdAt': 1}; x.update(k); return x
# her December: ₹6,000 spent, ₹37,000 invested, ₹1,66,590 earned
HERS = [ent(1, 4000, 'personal', 'Shopping'), ent(2, 2000, 'household', 'Groceries'), ent(3, 37000, 'investments', 'SIP', typ='investment'),
        ent(4, 166590, 'income', 'Salary', typ='income')]

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(ents, mb, family_bucket=False):
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata')
      c.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
      pg.clock.set_fixed_time('2026-12-16T16:00:00+05:30')
      pg.goto(BASE); pg.wait_for_timeout(300)
      bk = pg.evaluate('XT.DEFAULT_BUCKETS' if family_bucket else 'XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': bk, 'trips': [], 'lastBackup': 1797400000000, 'backupRemind': 'off', 'monthBudget': mb}
      pg.evaluate("([s,e])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}", [ST, ents])
      pg.reload(); pg.wait_for_timeout(700)
      return c, pg
    tiles = lambda pg: pg.evaluate("[...document.querySelectorAll('#topCard .htile')].map(x=>x.innerText.replace(/\\s+/g,' ').trim())")
    cols = lambda pg: pg.evaluate("(document.querySelector('#topCard .htiles')||{style:{}}).style.gridTemplateColumns")
    line = lambda pg: pg.inner_text('#homeBudget').replace('\n', ' ') if pg.locator('#homeBudget').count() else ''
    net = lambda pg: pg.inner_text('#netTile').replace('\n', ' ') if pg.locator('#netTile').count() else ''
    def stats(pg):
      pg.click('#homeBudget'); pg.wait_for_timeout(300)
      return pg.inner_text('#app .gends').replace('\n', ' ') if pg.locator('#app .gends').count() else ''

    # ---------- investments use up the budget (her setting) ----------
    c, pg = phone(HERS, {'amount': 70000, 'family': False, 'invest': True})
    check('V 1.23 has no What\'s new: a 1.22.1 phone opens straight on Home', pg.locator('#layer .overlay').count() == 0 and pg.locator('#topCard').count() == 1)
    check('V the version is 1.23.2', pg.evaluate("fetch('app.js').then(r=>r.text()).then(t=>(t.match(/const VERSION = '([^']+)'/)||[])[1])") == '1.23.2')
    t = tiles(pg)
    check('T Home: Earned · Net balance · Invested, two by two', [x.split(' ')[0] for x in t] == ['Earned', 'Net', 'Invested'] and cols(pg).startswith('repeat(2'), (t, cols(pg)))
    ctr = pg.evaluate("(()=>{const g=document.querySelector('#topCard .htiles').getBoundingClientRect(),ts=[...document.querySelectorAll('#topCard .htile')].map(x=>x.getBoundingClientRect());const l=ts[2];return [Math.abs((l.left+l.right)/2-(g.left+g.right)/2), Math.abs(l.width-ts[0].width)]})()")
    check('T …three tiles: the third sits centred under the two, the same width', ctr[0] < 2 and ctr[1] < 2, ctr)
    check('T …Invested ₹37,000, "SIPs, stocks, savings"', any(x.startswith('Invested ₹37,000') and 'SIPs, stocks, savings' in x for x in t), t)
    check('N Net balance ₹1,23,590, "earned − spent − invested"', '₹1,23,590' in net(pg) and 'earned − spent − invested' in net(pg), net(pg))
    check('W Home: one short line, "₹27,000 left of your ₹70,000 budget"', line(pg).startswith('₹27,000 left of your ₹70,000 budget') and 'spent' not in line(pg) and 'invested' not in line(pg), line(pg))
    check('W …no "counted" anywhere on Home', 'counted' not in pg.inner_text('#app'), line(pg))
    check('W …the bar shows investments in blue after the spending', pg.locator('#homeBudget .invbar').count() == 1 and pg.locator('#homeBudget .bar i').count() == 2)
    rad = pg.evaluate("[...document.querySelectorAll('#homeBudget .bar i')].map(i=>getComputedStyle(i).borderTopRightRadius+'/'+getComputedStyle(i).borderTopLeftRadius)")
    check('W …a clean bar: square where the parts meet, round only at the end of the filled part', rad == ['0px/0px', '3px/0px'], rad)
    g = stats(pg)
    check('W Stats: "Used ₹43,000", no breakdown in words', g.startswith('Used ₹43,000') and 'spent +' not in g, g)
    cl = pg.evaluate("[...document.querySelectorAll('#app .gends > span')].map(x=>Math.round(x.getBoundingClientRect().width))")
    check('W …the columns are even', len(cl) >= 2 and max(cl) - min(cl) <= 2, cl)
    check('W …investments in blue on the gauge, and "Invested" in its key', pg.locator('#app .gwrap .invarc').count() == 1 and 'Invested' in pg.inner_text('#app .gwrap ~ .row'), pg.inner_text('#app .gwrap ~ .row') if pg.locator('#app .gwrap ~ .row').count() else '')
    pg.click('nav.tabs [data-v=home]'); pg.wait_for_timeout(250)
    pg.click('#app [data-act=monthbud]') if pg.locator('#app [data-act=monthbud]').count() else pg.evaluate("XT._openMonthBudget && XT._openMonthBudget()")
    pg.wait_for_timeout(250)
    if not pg.locator('#pickerSheet #mb_amt').count():
      pg.click('#homeBudget'); pg.wait_for_timeout(250); pg.click('#app [data-act=monthbud]'); pg.wait_for_timeout(250)
    sh = pg.inner_text('#pickerSheet') if pg.locator('#pickerSheet').count() else ''
    check('W budget sheet: "What uses up your budget"', 'what uses up your budget' in sh.lower(), sh[:400])
    check('W …"So far this month you’ve used ₹43,000 of it"', 'So far this month you’ve used ₹43,000 of it' in sh, sh)
    check('W …under Investments: "Your Net balance takes them off either way."', 'Your Net balance takes them off either way.' in sh, sh)
    check('W …help: on if part of your monthly plan, off if set aside first', 'part of your monthly plan' in sh and 'budget what’s left' in sh, sh)
    pg.click('#pickerSheet [data-act=mbtog][data-k=invest]'); pg.wait_for_timeout(200)
    check('W …switch Investments off: "you’ve used ₹6,000 of it"', 'you’ve used ₹6,000 of it' in pg.inner_text('#pickerSheet'), pg.inner_text('#pickerSheet'))
    pg.click('#pickerSheet [data-act=mbsave]'); pg.wait_for_timeout(500)
    if pg.locator('#pickerSheet [data-act=closepicker]').count() and pg.is_visible('#pickerSheet [data-act=closepicker]'): pg.click('#pickerSheet [data-act=closepicker]'); pg.wait_for_timeout(200)
    pg.click('nav.tabs [data-v=home]'); pg.wait_for_timeout(300)
    check('W …saved: Home says "₹64,000 left of your ₹70,000 budget", no blue on the bar', line(pg).startswith('₹64,000 left of your ₹70,000 budget') and pg.locator('#homeBudget .invbar').count() == 0, line(pg))
    check('N …Net balance still takes off investments: ₹1,23,590', '₹1,23,590' in net(pg) and 'earned − spent − invested' in net(pg), net(pg))
    check('T …the Invested tile stays (it is about the month, not the budget)', any(x.startswith('Invested ₹37,000') for x in tiles(pg)), tiles(pg))
    g = stats(pg)
    check('W Stats with investments left out: "Spent ₹6,000", no blue', g.startswith('Spent ₹6,000') and pg.locator('#app .gwrap .invarc').count() == 0, g)
    check('no page errors', not errs, errs); errs.clear()
    c.close()

    # ---------- no investments this month: no Invested tile, two tiles in one row ----------
    c, pg = phone([x for x in HERS if x['type'] != 'investment'], {'amount': 70000, 'family': False, 'invest': True})
    t = tiles(pg)
    check('T no investments: no Invested tile; Earned · Net balance in one row', [x.split(' ')[0] for x in t] == ['Earned', 'Net'] and cols(pg).startswith('repeat(2'), (t, cols(pg)))
    check('N …Net balance says "earned − spent"', 'earned − spent' in net(pg) and 'invested' not in net(pg), net(pg))
    check('W …Home: "₹64,000 left of your ₹70,000 budget"', line(pg).startswith('₹64,000 left of your ₹70,000 budget'), line(pg))
    c.close()
    # investments but no income: Earned "—" and Invested, no Net balance
    c, pg = phone([x for x in HERS if x['type'] != 'income'], {'amount': 70000, 'family': False, 'invest': False})
    t = tiles(pg)
    check('T no income yet, but investments: Earned "—" and Invested', [x.split(' ')[0] for x in t] == ['Earned', 'Invested'] and '—' in t[0] and pg.locator('#noIncome').count() == 0, t)
    c.close()

    # ---------- family money ----------
    FAM = HERS + [ent(5, 10000, 'family', 'Sent to Mom', sub='Mom')]
    c, pg = phone(FAM, {'amount': 70000, 'family': True, 'invest': True}, family_bucket=True)
    check('W family and investments in the budget: "₹17,000 left of your ₹70,000 budget", three colours on the bar', line(pg).startswith('₹17,000 left of your ₹70,000 budget') and pg.locator('#homeBudget .bar i').count() == 3 and pg.locator('#homeBudget .fambar').count() == 1, line(pg))
    pg.click('#homeBudget'); pg.wait_for_timeout(300)
    key = pg.inner_text('#app .gwrap ~ .row') if pg.locator('#app .gwrap ~ .row').count() else ''
    check('W …Stats: family and investments in their own colours on the gauge, named in its key', pg.locator('#app .gwrap .famarc').count() == 1 and pg.locator('#app .gwrap .invarc').count() == 1 and 'Family' in key and 'Invested' in key, key)
    bg = lambda sel: pg.evaluate(f"(document.querySelector('{sel}')||{{style:{{}}}}).style.background")
    pg.reload(); pg.wait_for_timeout(700)
    check('W a white or grey Family bucket: lilac on the bar, so it does not blend into spending', bg('#homeBudget .fambar') == 'rgb(183, 163, 224)', bg('#homeBudget .fambar'))
    check('W investments (a fixed grey): blue on the bar', bg('#homeBudget .invbar') == 'rgb(127, 168, 207)', bg('#homeBudget .invbar'))
    pg.evaluate("()=>{const S=JSON.parse(localStorage.xt_settings);S.buckets.find(b=>b.id==='family').color='#8FD8B4';localStorage.xt_settings=JSON.stringify(S)}")
    pg.reload(); pg.wait_for_timeout(700)
    check('W the Family bucket set to green: the bar follows it', bg('#homeBudget .fambar') == 'rgb(143, 216, 180)', bg('#homeBudget .fambar'))
    pg.click('#homeBudget'); pg.wait_for_timeout(300)
    check('W …and so does the gauge', pg.locator('#app .gwrap .famarc').get_attribute('stroke') == '#8FD8B4')
    c.close()
    c, pg = phone(FAM, {'amount': 70000, 'family': False, 'invest': False}, family_bucket=True)
    check('W family left out: "₹64,000 left of your ₹70,000 budget", no family colour', line(pg).startswith('₹64,000 left of your ₹70,000 budget') and pg.locator('#homeBudget .fambar').count() == 0, line(pg))
    check('N …Net balance: 1,66,590 − 16,000 − 37,000 = ₹1,13,590', '₹1,13,590' in net(pg), net(pg))
    c.close()

    # ---------- over budget, with investments ----------
    c, pg = phone(HERS + [ent(6, 30000, 'personal', 'Laptop')], {'amount': 70000, 'family': False, 'invest': True})
    check('W over: "₹3,000 over your ₹70,000 budget" in red', line(pg).startswith('₹3,000 over your ₹70,000 budget') and 'var(--bad)' in (pg.inner_html('#homeBudget')), line(pg))
    pg.click('#homeBudget'); pg.wait_for_timeout(300)
    check('W …over budget, investments keep their blue on the gauge', pg.locator('#app .gwrap .invarc').count() == 1)
    check('no page errors', not errs, errs)
    c.close()
    b.close()
finally:
  srv.terminate()

print('\n' + ('ALL OK' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
