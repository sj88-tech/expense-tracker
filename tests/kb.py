import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True,device_scale_factor=2)
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s))}");pg.reload();pg.wait_for_timeout(300)
    pg.click('[data-act=capture][data-m=speak]'); pg.wait_for_timeout(100)
    print('focused on open:', pg.evaluate('document.activeElement.id'), '|', pg.inner_text('#capState'), '|', pg.inner_text('#capHint'))
    pg.screenshot(path='kb1.png')
    pg.keyboard.type('Swiggy 450', delay=40); pg.wait_for_timeout(900)
    print('live preview:', pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.keyboard.type(' with Rahul split', delay=20); pg.wait_for_timeout(900)
    print('updated:', pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(200)
    print('after save focused:', pg.evaluate('document.activeElement.id'), '|', pg.inner_text('#capState'), '| box:', repr(pg.input_value('#say')))
    pg.screenshot(path='kb2.png')
    print('entries', pg.evaluate("__ledger.entries.map(e=>e.type+':'+e.amount).join(',')"))
    print('errors',errs)
finally: srv.kill()
