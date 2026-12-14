import os, sys, re
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.18: updating your sheet script. While the sheet's script is older than the app, What's new (once), Settings → Backup
# and Scan's "needs the latest version" message offer the steps: Copy the script (iPhone, a laptop), Send to my laptop
# (iPhone, Android), and a public page, update/, with its own Copy button. Once the script says 118: up to date.
import subprocess, time, json, tempfile, zlib, struct
from playwright.sync_api import sync_playwright
import _pre119  # 1.19: What's new and the past-entries card already seen

def png(path, w=60, h=90):
  raw = b''.join(b'\x00' + b'\xff\xff\xff' * w for _ in range(h))
  chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
  open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
BILL = os.path.join(tempfile.gettempdir(), 'sterling-bill-118g.png'); png(BILL)
SHOTS = os.environ.get('STERLING_SHOTS')  # set it to a folder to keep screenshots

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8789', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8789/'
SCRIPT = open(os.path.join(APP, 'google-sheet', 'Code.gs'), encoding='utf-8', newline='').read()
URL = 'https://script.google.com/macros/s/TEST118G/exec'
S = {'v': None, 'posts': [], 'ctx': None, 'buckets': None, 'rows': {}, 'pre114': False, 'down': False}
def sheet_route(route):
  req = route.request; H = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
  if S['down']: return route.abort()
  if req.method == 'POST':
    body = json.loads(req.post_data); S['posts'].append(body)
    known = ('setGeminiKey', 'suggestWords', 'ai') if S['pre114'] else ('scan', 'recap', 'setGeminiKey', 'suggestWords', 'ai') + (('aiList',) if S['v'] else ())
    if any(k in body for k in known): return route.fulfill(status=200, headers=H, body=json.dumps({'ok': False, 'error': 'failed'}))
    if S['v'] and not isinstance(body.get('ops'), list): return route.fulfill(status=200, headers=H, body=json.dumps({'ok': False, 'error': 'unknown'}))
    if body.get('ctx'):
      c = dict(body['ctx'])
      if c.get('buckets'): S['buckets'] = c.pop('buckets')
      S['ctx'] = c
    return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': len(body.get('ops') or [])}))
  if 'pull=1' in req.url:
    out = {'ok': True, 'entries': [], 'buckets': S['buckets'], 'ctx': S['ctx'], 'ai': True}
    if S['v']: out['v'] = S['v']
    return route.fulfill(status=200, headers=H, body=json.dumps(out))
  return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling'}))
BAD = {'script': False}  # serve the app's own page instead of the script (what the offline worker would answer)
def router(r):
  u = r.request.url
  if u.startswith('https://script.google.com/'): return sheet_route(r)
  if BAD['script'] and u.endswith('/google-sheet/Code.gs'): return r.fulfill(status=200, headers={'Content-Type': 'text/html'}, body=open(os.path.join(APP, 'index.html'), encoding='utf-8').read())
  return r.continue_() if u.startswith('http://localhost') else r.abort()
# the phone's clipboard and share sheet, recorded; a copy must happen inside the tap itself (Safari copies only then)
FAKES = """
window.__copied = []; window.__shared = []; window.__inTap = false;
document.addEventListener('click', () => { window.__inTap = true; setTimeout(() => { window.__inTap = false; }, 0); }, true);
const fake = { writeText: t => { window.__copied.push({ t: String(t), inTap: window.__inTap }); return Promise.resolve(); }, readText: () => Promise.resolve('') };
try { Object.defineProperty(navigator, 'clipboard', { value: fake, configurable: true }); } catch (e) {}
try { Object.defineProperty(navigator, 'share', { value: d => { window.__shared.push(d); return Promise.resolve(); }, configurable: true }); } catch (e) {}
delete window.webkitSpeechRecognition;
"""
IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"
E = {'id': 'e1', 'date': '2026-12-10', 'type': 'expense', 'amount': 300, 'currency': 'INR', 'bucket': 'personal', 'sub': 'Food', 'title': 'Lunch', 'createdAt': 1700000000000}
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); engine = b.browser_type.name; errs = []
    def phone(ua, w=390, h=844):
      c = b.new_context(viewport={'width': w, 'height': h}, timezone_id='Asia/Kolkata', user_agent=ua); c.route('**/*', router); c.add_init_script(FAKES)
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      return c, pg
    def shot(pg, name):
      if SHOTS: pg.screenshot(path=os.path.join(SHOTS, f'v118g_{engine}_{name}.png'))
    def wait_for(pg, js, ms=6000):
      for _ in range(ms // 100):
        if pg.evaluate(js): return True
        pg.wait_for_timeout(100)
      return False
    ST = {'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': False, 'sheetUrl': URL, 'aiOn': True,
          'incomeSources': ['Salary'], 'setupAt': 100}

    # 1. iPhone, a sheet with an older script (it sends no version), Gemini key in the sheet
    c, pg = phone(IPHONE); J = lambda js: pg.evaluate(js)
    pg.evaluate(SEED, [[E], ST]); pg.reload()
    wait_for(pg, "!!document.querySelector('#layer h1') && document.querySelector('#layer h1').textContent.includes('What')")
    txt = pg.inner_text('#layer')
    check("What's new, after the first sync: the update card for an older script", pg.locator('#wnScript').count() == 1 and 'Optional: update your sheet script' in txt, txt[:400])
    check('…says what it adds: the Buckets tab and, with the key in the sheet, help for Gemini', 'It helps Siri log things the way Sterling does' in txt and 'It also adds a Buckets tab to your sheet, and helps Gemini with notes that list several things and with bills from abroad.' in txt and 'Skip it. Everything else works the same' in txt, pg.inner_text('#wnScript'))
    check('…the app noted it heard from the script (version 0)', J("__ledger.settings.scriptSeen") == 1 and (J("__ledger.settings.scriptV") or 0) == 0)
    shot(pg, 'whatsnew')
    pg.click('#wnScript [data-act=scripthelp]'); pg.wait_for_timeout(300)
    check('Show me how: the steps open, and What\'s new counts as seen', 'Update your sheet script' in pg.inner_text('#layer') and J("__ledger.settings.seen118") is True and J("__ledger.settings.seen117") is True)
    check('…on an iPhone: Copy the script and Send to my laptop', pg.locator('#scriptCopy').count() == 1 and pg.locator('#scriptSend').count() == 1 and 'A Mac with the same Apple ID can paste what you copy here.' in pg.inner_text('#layer'))
    check('…the four steps, with the warning about New deployment', all(x in pg.inner_text('#layer') for x in ['Get the new script', 'Extensions → Apps Script', 'select everything', 'Deploy → Manage deployments', 'New version', 'Not “New deployment”: that would change your sheet link.']))
    ready = wait_for(pg, "document.querySelector('#scriptCopy') && document.querySelector('#scriptCopy').textContent === 'Copy the script'")
    check('…the script is fetched from the site when the steps open', ready, pg.inner_text('#scriptCopy') if pg.locator('#scriptCopy').count() else 'no button')
    shot(pg, 'steps_iphone')
    pg.click('#scriptCopy'); pg.wait_for_timeout(300)
    cp = J("window.__copied")
    check('Copy: the whole script, exactly as on the site, in one tap', len(cp) == 1 and cp[0]['t'] == SCRIPT and len(SCRIPT) > 50000, [len(x['t']) for x in cp])
    check('…copied inside the tap itself (Safari needs that)', len(cp) == 1 and cp[0]['inTap'] is True, cp[:1] and cp[0]['inTap'])
    check('…the button says Copied', pg.inner_text('#scriptCopy') == '✓ Copied')
    pg.click('#scriptSend'); pg.wait_for_timeout(300)
    sh = J("window.__shared")
    check('Send to my laptop: the phone\'s share sheet with the update page\'s link', len(sh) == 1 and sh[0]['url'] == BASE + 'update/' and 'laptop' in sh[0]['text'], sh)
    check('…nothing private in it (no sheet link)', 'script.google.com' not in json.dumps(sh))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(300)
    check('Back: home', J("document.querySelector('#layer').innerHTML.trim()") == '')
    pg.reload(); pg.wait_for_timeout(1800)
    check("What's new isn't shown again", 'What' not in pg.inner_text('#layer'))

    # 2. Settings → Backup keeps the card until it's done; back returns to Backup
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(300)
    check('Settings → Backup: the update card under the sheet', pg.locator('#setScript').count() == 1 and 'Sheet script update' in pg.inner_text('#setScript'))
    shot(pg, 'settings_old')
    pg.click('#setScript [data-act=scripthelp]'); pg.wait_for_timeout(300)
    check('…Show me how opens the steps', pg.locator('#scriptSend').count() == 1)
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(300)
    check('…and back returns to Backup', pg.locator('#setScript').count() == 1 and pg.locator('#sheetBox').count() == 1)

    # 3. the script is updated: the steps screen, if open, says so after the next sync; Settings shows a tick
    pg.click('#setScript [data-act=scripthelp]'); pg.wait_for_timeout(300)
    S['v'] = 119; n = len(S['posts'])
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    done = wait_for(pg, "!!document.querySelector('#scriptDone')")
    check('after the update, the open screen says: up to date', done and 'Your sheet script is up to date' in pg.inner_text('#layer'), pg.inner_text('#layer')[:300])
    check('…and the Buckets tab went to the sheet in that same sync', any(x.get('views') and 'Buckets' in x['views'] for x in S['posts'][n:]), [list(x) for x in S['posts'][n:]])
    shot(pg, 'done')
    pg.click('#layer button.btn[data-act=close]'); pg.wait_for_timeout(300)
    check('Done: back to Backup, which shows the tick and no card', pg.locator('#setScriptOk').count() == 1 and pg.locator('#setScript').count() == 0 and '✓ Sheet script up to date' in pg.inner_text('#layer'))
    shot(pg, 'settings_ok')
    c.close()

    # 4. the latest script from the start, or no sheet: no card
    S['v'] = 119; S['ctx'] = None; S['buckets'] = None
    c, pg = phone(IPHONE)
    pg.evaluate(SEED, [[E], ST]); pg.reload(); wait_for(pg, "document.querySelector('#layer').textContent.includes('Got it')")
    check("the latest script: What's new has no update card", 'Got it' in pg.inner_text('#layer') and pg.locator('#wnScript').count() == 0)
    st = dict(ST); st.pop('sheetUrl')
    pg.evaluate(SEED, [[E], st]); pg.reload(); wait_for(pg, "document.querySelector('#layer').textContent.includes('Got it')")
    check("no Google Sheet: What's new has no update card", 'Got it' in pg.inner_text('#layer') and pg.locator('#wnScript').count() == 0)
    # the sheet can't be reached at the first open: nothing known about the script yet, so no card (Settings shows it once known)
    S['v'] = None; S['down'] = True
    pg.evaluate(SEED, [[E], ST]); pg.reload(); wait_for(pg, "document.querySelector('#layer').textContent.includes('Got it')")
    check("sheet unreachable at first open: What's new without the card, nothing assumed", 'Got it' in pg.inner_text('#layer') and pg.locator('#wnScript').count() == 0 and not pg.evaluate("__ledger.settings.scriptSeen"))
    S['down'] = False; c.close()

    # 5. Android: only Send (a copy on the phone can't reach a laptop)
    c, pg = phone(ANDROID)
    pg.evaluate(SEED, [[E], dict(ST, seen118=True)]); pg.reload(); pg.wait_for_timeout(1800)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(300)
    pg.click('#setScript [data-act=scripthelp]'); pg.wait_for_timeout(500)
    check('Android: Send to my laptop only, no Copy', pg.locator('#scriptSend').count() == 1 and pg.locator('#scriptCopy').count() == 0 and 'On your laptop it opens a page with a Copy button.' in pg.inner_text('#layer'))
    shot(pg, 'steps_android')
    pg.click('#scriptSend'); pg.wait_for_timeout(300)
    check('…which shares the update page', pg.evaluate("window.__shared.length === 1 && window.__shared[0].url") == BASE + 'update/')
    c.close()

    # 6. on a laptop: Copy only, and where the page is
    c, pg = phone(LAPTOP, 1200, 900)
    pg.evaluate(SEED, [[E], dict(ST, seen118=True)]); pg.reload(); pg.wait_for_timeout(1800)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(300)
    pg.click('#setScript [data-act=scripthelp]'); wait_for(pg, "document.querySelector('#scriptCopy') && document.querySelector('#scriptCopy').textContent === 'Copy the script'")
    check('a laptop: Copy the script, no Send, and the page address', pg.locator('#scriptCopy').count() == 1 and pg.locator('#scriptSend').count() == 0 and 'localhost:8789/update/' in pg.inner_text('#layer'))
    check('…steps say "Open your Sterling sheet" (no "on the laptop")', 'Open your Sterling sheet' in pg.inner_text('#layer') and 'On the laptop' not in pg.inner_text('#layer'))
    pg.click('#scriptCopy'); pg.wait_for_timeout(300)
    check('…Copy works there too', pg.evaluate("window.__copied.length === 1 && window.__copied[0].t.length") == len(SCRIPT))
    # the site answering with something that isn't the script (offline, the app's worker answers with the app's page)
    BAD['script'] = True
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    pg.reload(); pg.wait_for_timeout(1500)
    pg.click('#app [data-act=settings]'); pg.wait_for_timeout(200); pg.click('#layer [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(300)
    pg.click('#setScript [data-act=scripthelp]'); wait_for(pg, "document.querySelector('#scriptCopy') && document.querySelector('#scriptCopy').textContent.includes('Couldn')")
    check('not the script (the app\'s page instead): never copied, says it couldn\'t get it', 'Couldn’t get the script' in pg.inner_text('#scriptCopy') and pg.evaluate("window.__copied.length") == 0, pg.inner_text('#scriptCopy'))
    BAD['script'] = False
    pg.click('#scriptCopy'); wait_for(pg, "document.querySelector('#scriptCopy') && document.querySelector('#scriptCopy').textContent === 'Copy the script'")
    check('…Try again gets it', pg.inner_text('#scriptCopy') == 'Copy the script')
    c.close()

    # 7. Scan with a script from before 1.14: the message now has a way forward
    S['v'] = None; S['pre114'] = True
    c, pg = phone(IPHONE)
    pg.evaluate(SEED, [[E], dict(ST, seen118=True)]); pg.reload(); pg.wait_for_timeout(1800)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(300)
    pg.set_input_files('#scanPick', BILL)
    wait_for(pg, "document.querySelector('#layer').textContent.includes('needs the latest version')")
    check('Scan, very old script: the message has Show me how', 'Your sheet script needs the latest version before it can read bills.' in pg.inner_text('#layer') and pg.locator('#layer [data-act=scripthelp][data-from=scan]').count() == 1, pg.inner_text('#layer')[:300])
    shot(pg, 'scan_old')
    pg.click('#layer [data-act=scripthelp][data-from=scan]'); pg.wait_for_timeout(400)
    check('…it opens the steps', 'Update your sheet script' in pg.inner_text('#layer') and pg.locator('#scriptCopy').count() == 1)
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(300)
    check('…back goes home', pg.evaluate("document.querySelector('#layer').innerHTML.trim() === ''"))
    check('…and Settings → Backup now offers the update too', (pg.click('#app [data-act=settings]'), pg.wait_for_timeout(200), pg.click('#layer [data-act=setsec][data-s=sheet]'), pg.wait_for_timeout(300), pg.locator('#setScript').count() == 1)[-1])
    S['pre114'] = False; c.close()

    # 8. the laptop page: update/
    c = b.new_context(viewport={'width': 1200, 'height': 900}, user_agent=LAPTOP); c.route('**/*', router); c.add_init_script(FAKES)
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE + 'update/'); ok = wait_for(pg, "document.querySelector('#copy').textContent === 'Copy the script'")
    about = pg.inner_text('#about')
    lines = len((SCRIPT[:-1] if SCRIPT.endswith('\n') else SCRIPT).split('\n'))
    SV = int(re.search(r'var SCRIPT_V = (\d+)', open(os.path.join(APP, 'google-sheet', 'Code.gs'), encoding='utf-8').read()).group(1))
    check('the update page: Copy the script, with the version and length', ok and about == f'Sterling 1.{SV - 100} · {lines:,} lines', about)
    check('…the three laptop steps and what happens after', all(x in pg.inner_text('main') for x in ['Extensions → Apps Script', 'paste (Ctrl+V or ⌘V)', 'New version', 'Not “New deployment”', 'Settings → Backup', '✓ Sheet script up to date']))
    shot(pg, 'page')
    pg.click('#copy'); pg.wait_for_timeout(300)
    cp = pg.evaluate("window.__copied")
    check('…one click copies the whole script, inside the click', len(cp) == 1 and cp[0]['t'] == SCRIPT and cp[0]['inTap'] is True, [len(x['t']) for x in cp])
    check('…and says what to do next', pg.inner_text('#copy') == '✓ Copied: now paste it in Apps Script')
    # a browser that won't copy: the script is shown, selected, with Ctrl+C
    pg.evaluate("()=>{ navigator.clipboard.writeText = () => Promise.reject(new Error('no')); }")
    pg.reload(); wait_for(pg, "document.querySelector('#copy').textContent === 'Copy the script'")
    pg.evaluate("()=>{ navigator.clipboard.writeText = () => Promise.reject(new Error('no')); }")
    pg.click('#copy'); pg.wait_for_timeout(300)
    check('…if the browser won\'t copy: the script is shown and selected, with Ctrl+C', pg.is_visible('#manual') and pg.evaluate("document.querySelector('#manual').value") == SCRIPT.replace('\r\n', '\n') and 'Ctrl+C' in pg.inner_text('#about'))
    c.close()
    if engine == 'chromium':
      # the real clipboard, once
      c = b.new_context(viewport={'width': 1200, 'height': 900}); c.route('**/*', router)
      c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE.rstrip('/'))
      pg = c.new_page(); pg.goto(BASE + 'update/'); wait_for(pg, "document.querySelector('#copy').textContent === 'Copy the script'")
      pg.click('#copy'); pg.wait_for_timeout(400)
      got = pg.evaluate("navigator.clipboard.readText()")  # Windows' clipboard gives each line its own ending; Apps Script doesn't mind
      check('…with a real clipboard (Chromium), the copy is the script', got.replace('\r\n', '\n') == SCRIPT.replace('\r\n', '\n') and len(got) > 50000, len(got))
      c.close()
    BAD['script'] = True
    c = b.new_context(viewport={'width': 1200, 'height': 900}); c.route('**/*', router)
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE + 'update/')
    wait_for(pg, "document.querySelector('#copy').textContent === 'Try again'")
    check('…if it can\'t get the script: Try again, and why', pg.inner_text('#copy') == 'Try again' and 'Couldn’t get the script' in pg.inner_text('#about'))
    BAD['script'] = False; c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
