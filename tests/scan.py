import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
# Log screen tabs + Scan a bill, with the sheet script (and Gemini) mocked.
import subprocess, time, json, zlib, struct
from playwright.sync_api import sync_playwright
import _pre117

def png(path, w=60, h=90):
  raw = b''.join(b'\x00' + b'\xff\xff\xff' * w for _ in range(h))
  chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
  open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
BILL = os.path.join(TMP, 'sterling-bill.png'); png(BILL)

fails = []
def check(name, ok):
  print(('ok  ' if ok else 'FAIL'), name)
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
URL = 'https://script.google.com/macros/s/TEST/exec'
mode = {'scan': 'bill'}; scans = []
H = {'Access-Control-Allow-Origin': '*'}
def sheet(route):
  req = route.request
  if req.method == 'POST':
    b = json.loads(req.post_data)
    if 'scan' in b:
      scans.append(b['scan']); time.sleep(0.3)
      if mode['scan'] == 'notbill': return route.fulfill(status=200, body=json.dumps({'ok': False, 'error': 'notbill'}), headers=H)
      e = {'type': 'expense', 'amount': 1240, 'currency': 'INR', 'date': '2026-12-12', 'bucket': 'household', 'sub': 'Grocery', 'title': 'DMart groceries', 'note': None, 'shop': 'DMart', 'items': ['Milk', 'Basmati rice', 'Detergent', 'Bread', 'Vegetables'], 'isBill': True, 'confident': True}
      return route.fulfill(status=200, body=json.dumps({'ok': True, 'entry': e}), headers=H)
    return route.fulfill(status=200, body=json.dumps({'ok': True, 'applied': len(b.get('ops', []))}), headers=H)
  return route.fulfill(status=200, body=json.dumps({'ok': True, 'entries': [], 'ai': mode.get('ai', True)}), headers=H)

try:
  with sync_playwright() as p:
    b = p.chromium.launch(); c = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, device_scale_factor=2)
    c.route('**/*', lambda r: sheet(r) if r.request.url.startswith(URL) else (r.continue_() if r.request.url.startswith('http://localhost') else r.abort()))
    pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time('2026-12-12T18:00:00')
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s))}"); pg.reload(); pg.wait_for_timeout(300)

    # Home: Speak + Scan bill + "or type it"
    check('home has Speak, Scan bill, or type it', all(pg.is_visible(f'#app [data-act=capture][data-m={m}]') for m in ('speak', 'scan', 'type')))

    # Log screen: Scan · Speak · Type, Speak in the middle and picked
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(100)
    tabs = pg.eval_on_selector_all('.logtabs button', 'bs=>bs.map(b=>b.textContent.trim()+(b.classList.contains("on")?"*":""))')
    check('tabs are Scan · Speak* · Type', tabs == ['Scan', 'Speak*', 'Type'])
    check('Speak focuses the text box', pg.evaluate('document.activeElement.id') == 'say')

    # Type tab shows the form with the tabs still on top
    pg.click('.logtabs [data-m=type]'); pg.wait_for_timeout(100)
    check('Type shows the form', pg.is_visible('#f_amt') and pg.is_visible('.logtabs [data-m=type].on'))

    # Scan without Gemini: connect card that leads to Settings
    pg.click('.logtabs [data-m=scan]'); pg.wait_for_timeout(100)
    check('no sheet: connect Gemini card', 'Connect Gemini to scan bills' in pg.inner_text('.overlay'))
    pg.click('.overlay [data-act=setsec]'); pg.wait_for_timeout(100)
    check('Show me how opens the Gemini guide (no sheet needed)', pg.is_visible('#gemKey') and 'no Google Sheet needed' in pg.inner_text('.overlay'))

    # connect sheet + Gemini
    pg.evaluate("u=>{const s=JSON.parse(localStorage.getItem('xt_settings'));s.sheetUrl=u;s.aiOn=true;localStorage.setItem('xt_settings',JSON.stringify(s))}", URL); pg.reload(); pg.wait_for_timeout(500)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(100)
    check('scan buttons shown', pg.is_visible('text=Take photo') and pg.is_visible('text=Choose from Photos'))
    check('camera input asks for the back camera', pg.get_attribute('#scanCam', 'capture') == 'environment')
    pg.evaluate("()=>{window.__sawReading=false;new MutationObserver(()=>{if(document.body.innerText.includes('Reading your receipt'))window.__sawReading=true}).observe(document.body,{childList:true,subtree:true})}")
    pg.set_input_files('#scanPick', BILL)
    pg.wait_for_selector('[data-act=quicksave]', timeout=5000)
    check('reading state shown', pg.evaluate('window.__sawReading'))
    prev = pg.inner_text('#quickPreview').replace('\n', ' / ')
    print('scan preview:', prev)
    check('preview shows amount, title, bucket', '₹1,240' in prev and 'DMart groceries' in prev and 'Household · Grocery' in prev)
    check('preview says Read by Gemini', 'Read by Gemini' in prev)
    check('items shown as note', 'Milk, Basmati rice' in prev)
    check('photo sent small as JPEG', scans and scans[-1]['mime'] == 'image/jpeg' and len(scans[-1]['data']) < 2_000_000)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150)
    btxt = pg.inner_text('#layer [data-act=quicksave]') if pg.locator('#layer [data-act=quicksave]').count() else ''
    check('1.22: the Save button says ✓ Saved, no strip and no Undo', '✓ Saved' in btxt and pg.locator('#savedCard').count() == 0 and pg.locator('#layer [data-act=undo]').count() == 0)
    pg.wait_for_timeout(1000)
    e = pg.evaluate('__ledger.entries.at(-1)')
    print('saved:', e['amount'], e['bucket'], e['sub'], e['title'], '|', e['note'])
    check('entry saved right', e['amount'] == 1240 and e['bucket'] == 'household' and e['sub'] == 'Grocery' and e['title'] == 'DMart groceries' and 'Milk' in e['note'])
    check('back on Scan, ready for the next bill', pg.is_visible('.logtabs [data-m=scan].on') and pg.is_visible('text=Take photo'))
    pg.evaluate("()=>{const e=__ledger.entries.at(-1); localStorage.xt_entries='[]'}"); pg.reload(); pg.wait_for_timeout(600); pg.click('[data-act=capture][data-m=scan]'); pg.wait_for_timeout(200)

    # Edit before saving goes to "Check the bill", back returns to Scan
    pg.set_input_files('#scanPick', BILL); pg.wait_for_selector('[data-act=quicksave]', timeout=5000)
    pg.click('#quickPreview .btn.ghost[data-act=quickedit]'); pg.wait_for_timeout(100)
    check('edit screen titled Check the bill', 'Check the bill' in pg.inner_text('.overlay h1'))
    pg.click('.overlay [data-act=recapture]'); pg.wait_for_timeout(100)
    check('back returns to Scan', pg.is_visible('.logtabs [data-m=scan].on'))

    # not a bill
    mode['scan'] = 'notbill'
    pg.set_input_files('#scanPick', BILL); pg.wait_for_timeout(1200)
    check('not-a-bill message', 'doesn’t look like a bill' in pg.inner_text('.overlay'))

    # Read receipts switched off in Settings
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings'));s.aiScan=false;localStorage.setItem('xt_settings',JSON.stringify(s))}"); pg.reload(); pg.wait_for_timeout(300)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(100)
    check('switched-off message', 'switched off' in pg.inner_text('.overlay'))
    check('no page errors', not errs); print('errors', errs)
    b.close()
finally:
  srv.kill()
print('FAILED: ' + ', '.join(fails) if fails else 'all scan checks passed')
sys.exit(1 if fails else 0)
