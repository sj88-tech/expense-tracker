import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
# Limits set from Home, the monthly recap, and the Settings guides.
import subprocess, time, json
from playwright.sync_api import sync_playwright
import _pre117

fails = []
def check(name, ok):
  print(('ok  ' if ok else 'FAIL'), name)
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
URL = 'https://script.google.com/macros/s/TEST/exec'
H = {'Access-Control-Allow-Origin': '*'}; recaps = []; aiOnSheet = {'v': True}
def sheet(route):
  req = route.request
  if req.method == 'POST':
    b = json.loads(req.post_data)
    if 'recap' in b:
      recaps.append(b['recap'])
      return route.fulfill(status=200, body=json.dumps({'ok': True, 'insight': 'You spent less than October, mostly on household.'}), headers=H)
    return route.fulfill(status=200, body=json.dumps({'ok': True, 'applied': len(b.get('ops', []))}), headers=H)
  return route.fulfill(status=200, body=json.dumps({'ok': True, 'entries': [], 'ai': aiOnSheet['v']}), headers=H)

E = lambda i, d, t, a, b, **k: dict(id=i, date=d, type=t, amount=a, currency='INR', bucket=b, sub=k.get('sub'), title=k.get('title', ''), person=k.get('person'), note='', createdAt=1)
ENTRIES = [
  E('o1', '2026-10-10', 'expense', 20000, 'household', sub='Grocery'),
  E('n1', '2026-11-02', 'expense', 9000, 'household', sub='Grocery', title='DMart'),
  E('n2', '2026-11-05', 'expense', 3000, 'personal', sub='Food', title='Dinner'),
  E('n3', '2026-11-08', 'income', 50000, 'income', title='Salary'),
  E('n4', '2026-10-20', 'lent', 2000, 'loans', person='Rahul'),
  E('d1', '2026-12-02', 'expense', 700, 'personal', sub='Food', title='Lunch'),
]
SETUP = "([e,s])=>{localStorage.setItem('xt_entries',JSON.stringify(e));localStorage.setItem('xt_settings',JSON.stringify(s))}"

try:
  with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, device_scale_factor=2)
    c.route('**/*', lambda r: sheet(r) if r.request.url.startswith(URL) else (r.continue_() if r.request.url.startswith('http://localhost') else r.abort()))
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time('2026-12-03T10:00:00')
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(200)
    pg.evaluate(SETUP, [ENTRIES, {'setupDone': True, 'name': 'Asha', 'budgets': {'household': 8000}, 'sheetUrl': URL, 'aiOn': True, 'lastBackup': '2026-12-01'}])
    pg.reload(); pg.wait_for_timeout(500)

    # ---- limits from Home ----
    home = pg.inner_text('#app')
    check('This month rows on Home', pg.locator('#app .brow[data-act=bopen]').count() >= 3)  # 1.17.3: rows open the bucket; chips set budgets
    check('Invested is not on Home', 'Invested' not in home)
    pg.click('#app [data-act=limit][data-b=personal]'); pg.wait_for_timeout(100)
    sheet_txt = pg.inner_text('#pickerSheet')
    check('limit sheet opens with suggestions', pg.is_visible('#lim_amt') and pg.locator('#pickerSheet [data-act=limfill]').count() >= 2)
    pg.fill('#lim_amt', '5000'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
    check('Enter saves the limit', pg.evaluate('__ledger.settings.budgets.personal') == 5000)
    check('Home shows what is left', '4,300 left' in pg.inner_text('#app'))
    pg.click('[data-act=undo] >> visible=true')  # 1.17.2: Undo sits on the budget row; pg.wait_for_timeout(100)
    check('Undo removes the new limit', not pg.evaluate('__ledger.settings.budgets.personal'))
    pg.click('#app [data-act=limit][data-b=personal]'); pg.click('#pickerSheet [data-act=limfill] >> nth=0'); pg.click('[data-act=limsave]'); pg.wait_for_timeout(100)
    check('suggestion chip fills and saves', (pg.evaluate('__ledger.settings.budgets.personal') or 0) > 0)
    pg.click('#app [data-act=limits]'); pg.click('#pickerSheet [data-act=limit][data-b=personal]'); pg.click('[data-act=limrm]'); pg.wait_for_timeout(100)  # 1.17.3: change a set budget from Budgets ›
    check('Remove clears the limit', not pg.evaluate('__ledger.settings.budgets.personal'))
    pg.click('#app [data-act=limits]'); pg.wait_for_timeout(100)
    check('All limits lists every bucket', pg.locator('#pickerSheet [data-act=limit]').count() >= 8)
    pg.keyboard.press('Escape'); pg.evaluate("window.__ledger && document.querySelector('#pickerSheet') && document.querySelector('#pickerSheet').remove()")
    pg.reload(); pg.wait_for_timeout(400)

    # ---- recap card on Home (first week of December -> November recap) ----
    card = pg.locator('#recapCard')  # 1.22: a Needs-you card, with See it, ✕ and Remind me later
    check('recap card shown', card.count() == 1 and 'November recap is ready' in card.inner_text() and card.locator('[data-act=recap]').count() == 1)
    print('card:', card.inner_text().replace('\n', ' / '))
    check('card counts things worth a look', '2 things worth a look' in card.inner_text())
    card.locator('[data-act=recap]').click(); pg.wait_for_timeout(600)
    r = pg.inner_text('.overlay')
    print('recap:', r.replace('\n', ' / ')[:500])
    check('spent this month', '₹12,000' in r)
    check('compared with October', '40% less than October' in r)
    check('earned and kept', '₹50,000' in r and '₹38,000' in r)
    check('household over its budget', 'Household went over its ₹8,000 budget by ₹1,000' in r)
    check('Rahul owes since October', 'Rahul has owed you ₹2,000' in r)
    check('Gemini line shown', 'mostly on household' in r)
    check('only totals sent to Gemini', recaps and set(recaps[0].keys()) <= {'month', 'currencySymbol', 'spent', 'previousMonthSpent', 'earned', 'topBuckets', 'overLimit'} and 'DMart' not in json.dumps(recaps[0]) and 'Rahul' not in json.dumps(recaps[0]))
    check('no email option', 'mail' not in r.lower())
    pg.click('.overlay [data-act=close] >> nth=-1'); pg.wait_for_timeout(200)
    check('card gone after viewing', pg.locator('#app [data-act=recap]').count() == 0)
    pg.reload(); pg.wait_for_timeout(300)
    check('stays gone after reload', pg.locator('#app [data-act=recap]').count() == 0)
    n = len(recaps)
    pg.click('[data-act=tab][data-v=stats]'); pg.click('[data-act=month][data-n="-1"]'); pg.wait_for_timeout(100)
    check('Stats links to past recap', pg.is_visible('[data-act=recap][data-m="2026-11"]'))
    pg.click('[data-act=recap][data-m="2026-11"]'); pg.wait_for_timeout(300)
    check('insight cached (no second Gemini call)', len(recaps) == n and 'mostly on household' in pg.inner_text('.overlay'))
    pg.click('.overlay [data-act=close] >> nth=-1'); pg.wait_for_timeout(100)

    # recap off when it's past the first week
    pg.clock.set_fixed_time('2026-12-12T10:00:00')
    pg.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings);delete s.recapSeen;localStorage.xt_settings=JSON.stringify(s)}"); pg.reload(); pg.wait_for_timeout(300)
    check('no recap card after day 7', pg.locator('#app [data-act=recap]').count() == 0)

    # ---- Settings sections and guides ----
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(100)
    rows = pg.eval_on_selector_all('.overlay [data-act=setsec][data-s]', 'bs=>bs.map(b=>b.dataset.s)')
    check('Settings main list', all(s in rows for s in ('buckets', 'money', 'sheet', 'gemini', 'advanced')))
    pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(100)
    check('Gemini connected card + switches', pg.locator('.overlay [data-act=aitog]').count() == 3)
    pg.click('.overlay [data-act=aitog][data-k=aiScan]'); pg.wait_for_timeout(100)
    check('switch turns Read receipts off', pg.evaluate('__ledger.settings.aiScan') is False and pg.is_visible('.overlay [data-act=setsec][data-s=""]') is not None)
    check('stays in the Gemini section', pg.locator('.overlay [data-act=aitog]').count() == 3)
    pg.click('.overlay [data-act=aitog][data-k=aiScan]'); pg.wait_for_timeout(100)
    check('switch turns it back on', pg.evaluate('__ledger.settings.aiScan') is True)
    aiOnSheet['v'] = False  # the sheet reports no Gemini key from here on
    pg.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings);s.aiOn=false;delete s.sheetUrl;localStorage.xt_settings=JSON.stringify(s)}"); pg.reload(); pg.wait_for_timeout(300)
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(100)
    check('Backup screen: sheet is an optional extra, closed', 'Back up now' in pg.inner_text('.overlay') and not pg.is_visible('#guideUrl'))
    pg.click('#sheetBox summary'); pg.wait_for_timeout(100)
    check('Sheet guide has 5 steps', pg.locator('.overlay .step').count() == 5)
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(100)
    check('Gemini works without a sheet', pg.is_visible('#gemKey') and 'no Google Sheet needed' in pg.inner_text('.overlay'))
    pg.evaluate("u=>{const s=JSON.parse(localStorage.xt_settings);s.sheetUrl=u;localStorage.xt_settings=JSON.stringify(s)}", URL); pg.reload(); pg.wait_for_timeout(300)
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(100)
    g = pg.inner_text('.overlay')
    check('Gemini guide has 5 steps + key box', pg.locator('.overlay .step').count() == 5 and pg.is_visible('#gemKey'))
    check('step 5 locks the key to Sterling', 'sj88-tech.github.io/*' in g)
    check('guide links to AI Studio', pg.locator('.overlay a[href="https://aistudio.google.com/apikey"]').count() >= 1)
    check('guide explains billing for privacy', 'billing' in g.lower())
    # erase: cancel keeps everything
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('.overlay [data-act=setsec][data-s=advanced]'); pg.wait_for_timeout(100)
    msgs = []
    pg.once('dialog', lambda d: (msgs.append(d.message), d.dismiss()))
    pg.click('.overlay [data-act=erase]'); pg.wait_for_timeout(200)
    check('erase asks first and mentions the sheet copy', msgs and 'Google Sheet keeps its copy' in msgs[0])
    check('cancel keeps entries', pg.evaluate('__ledger.entries.length') == len(ENTRIES))
    check('no page errors', not errs); print('errors', errs)
    b.close()
finally:
  srv.kill()
print('FAILED: ' + ', '.join(fails) if fails else 'all limits/recap/settings checks passed')
sys.exit(1 if fails else 0)
