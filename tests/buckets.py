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
    pg.evaluate("document.querySelector('[data-act=settings]').click()"); pg.wait_for_timeout(150)
    pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(100)
    pg.click('[data-act=editbucket][data-b=new]'); pg.wait_for_timeout(150)
    pg.fill('#b_name','Pets'); pg.fill('#b_words','dog, Supertails, grooming')
    pg.fill('#newSub','Vet'); pg.click('[data-act=addsub]'); pg.wait_for_timeout(100)
    pg.fill('[data-subw="0"]','vet, vaccination')
    pg.screenshot(path='b1_editor.png',full_page=True)
    pg.click('[data-act=bsave]'); pg.wait_for_timeout(150)
    pid=pg.evaluate("JSON.parse(localStorage.xt_settings).buckets.find(b=>b.label==='Pets').id")
    print('saved bucket:', pg.evaluate("JSON.stringify(JSON.parse(localStorage.xt_settings).buckets.find(b=>b.label==='Pets'))"))
    pg.evaluate("document.querySelector('#layer').innerHTML=''"); pg.wait_for_timeout(100)
    pg.click('[data-act=capture][data-m=speak]'); pg.keyboard.type('vet 1200'); pg.wait_for_timeout(900)
    print('preview:', pg.inner_text('#quickPreview').replace('\n',' / ')); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(200)
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)
    pg.evaluate("document.querySelector('[data-act=settings]').click()"); pg.wait_for_timeout(150)
    pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(100)
    pg.click(f'[data-act=editbucket][data-b="{pid}"]'); pg.wait_for_timeout(150)
    pg.click('[data-act=bdelete]'); pg.wait_for_timeout(150); pg.screenshot(path='b2_delete.png',full_page=True)
    pg.click('[data-act=bdelto][data-to=personal]'); pg.wait_for_timeout(150)
    print('entry now:', pg.evaluate("__ledger.entries.map(e=>e.bucket+':'+(e.sub||'')).join(',')"), '| redirects:', pg.evaluate("JSON.stringify(JSON.parse(localStorage.xt_settings).redirects)"))
    print('errors',errs)
finally: srv.kill()
