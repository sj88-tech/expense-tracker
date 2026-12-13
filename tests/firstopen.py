import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
sys.stdout.reconfigure(encoding='utf-8')
# A brand-new phone must see setup, even after the reload when the offline helper installs (bug fixed in 1.14.1).
import subprocess, time, json
from playwright.sync_api import sync_playwright
import _pre117

fails = []
def check(name, ok):
  print(('ok  ' if ok else 'FAIL'), name)
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
SETUP = '[data-act=su_next]'
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def fresh():
      c = b.new_context(viewport={'width': 390, 'height': 844})
      c.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs

    # 1. first open, then the reload: setup both times, no personal defaults
    c, pg, errs = fresh()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(1500)
    check('first open shows setup', pg.is_visible(SETUP))
    pg.reload(); pg.wait_for_timeout(800)
    check('still shows setup after the reload', pg.is_visible(SETUP))
    pg.reload(); pg.wait_for_timeout(800)
    check('and after another reload', pg.is_visible(SETUP))
    st = pg.evaluate("JSON.parse(localStorage.xt_settings||'{}')")
    check('no owner income sources by default', 'Taco' not in json.dumps(st) and 'Qualtivate' not in json.dumps(st))
    check('no errors', not errs); c.close()

    # 2. a phone that 1.12–1.14 already sent past setup, with nothing logged: setup comes back
    c, pg, errs = fresh()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{localStorage.clear();localStorage.xt_settings=JSON.stringify({setupDone:true,v11:true,incomeSources:['Taco','Qualtivate'],buckets:XT.DEFAULT_BUCKETS,homeTz:'Asia/Kolkata'});localStorage.xt_entries='[]'}")
    pg.reload(); pg.wait_for_timeout(800)
    check('wrongly skipped phone gets setup', pg.is_visible(SETUP))
    st = pg.evaluate("JSON.parse(localStorage.xt_settings)")
    check('its owner defaults are cleared', 'Taco' not in json.dumps(st))
    c.close()

    # 3. that repair runs once: someone who later finishes setup without a name isn't sent back
    c, pg, errs = fresh()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{localStorage.clear();localStorage.xt_settings=JSON.stringify({setupDone:true,setupChecked:true,v11:true,buckets:XT.DEFAULT_BUCKETS})}")
    pg.reload(); pg.wait_for_timeout(600)
    check('after the one-time check, setup stays done', not pg.is_visible(SETUP))
    c.close()

    # 4. real old installs keep going straight to Home
    c, pg, errs = fresh()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{localStorage.clear();localStorage.xt_settings=JSON.stringify({v11:true,sheetUrl:'https://script.google.com/macros/s/TEST/exec'});localStorage.xt_entries=JSON.stringify([{id:'a',date:'2026-12-01',type:'expense',amount:100,currency:'INR',bucket:'personal',sub:'Food',createdAt:1}])}")
    pg.reload(); pg.wait_for_timeout(600)
    check('old install with entries skips setup', not pg.is_visible(SETUP))
    c.close()
    c, pg, errs = fresh()
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(300)
    pg.evaluate("()=>{localStorage.clear();localStorage.xt_settings=JSON.stringify({setupDone:true,v11:true,name:'Asha',buckets:XT.DEFAULT_BUCKETS});localStorage.xt_entries='[]'}")
    pg.reload(); pg.wait_for_timeout(600)
    check('finished setup with no entries yet stays done', not pg.is_visible(SETUP))
    c.close()
    b.close()
finally:
  srv.kill()
print('FAILED: ' + ', '.join(fails) if fails else 'all first-open checks passed')
sys.exit(1 if fails else 0)
