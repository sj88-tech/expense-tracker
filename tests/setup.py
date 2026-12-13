import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2)
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
    c.add_init_script("delete window.webkitSpeechRecognition; delete window.SpeechRecognition;")
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    pg.screenshot(path='s0.png')
    pg.fill('#su_name','Asha'); pg.click('[data-act=su_next]')
    pg.fill('#su_fam','Mom, Riya'); pg.press('#su_fam','Enter'); pg.wait_for_timeout(50); pg.screenshot(path='s1.png'); pg.click('[data-act=su_next]')
    pg.fill('#su_src','Acme'); pg.click('[data-act=su_addsrc]'); pg.click('[data-act=su_next]')
    pg.screenshot(path='s3.png'); pg.click('[data-act=su_next]'); pg.click('[data-act=su_safety][data-p=skip]'); pg.click('[data-act=su_next]'); pg.wait_for_timeout(100)
    print('greeting:', pg.inner_text('h1'))
    def log(t):
        pg.click('[data-act=capture][data-m=speak]'); pg.fill('#say',t); pg.wait_for_timeout(800); pg.wait_for_timeout(50)
        print('  ',t.ljust(22),'->',pg.inner_text('#quickPreview').split('\n')[2] if pg.is_visible('#quickPreview .card') else '?')
        pg.click('[data-act=quicksave]'); pg.wait_for_timeout(50); pg.click('.overlay [data-act=close]')
    log('sent riya 2000'); log('Swiggy 450'); log('got paid by Acme 40000'); log('Mom medicines 1200')
    # rename Personal->Me and Food->Eating out
    pg.click('[data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.click('[data-act=editbucket][data-b=personal]')
    pg.fill('#b_name','Me'); pg.fill('[data-subi="0"]','Eating out'); pg.click('[data-act=bsave]'); pg.wait_for_timeout(50)
    # new bucket Pets with Vet
    pg.click('[data-act=editbucket][data-b=new]'); pg.fill('#b_name','Pets'); pg.fill('#newSub','Vet'); pg.click('[data-act=addsub]'); pg.click('[data-act=bcolor][data-c="#F2A7B5"]')
    pg.screenshot(path='s4_edit.png'); pg.click('[data-act=bsave]'); pg.wait_for_timeout(50)
    pg.screenshot(path='s5_settings.png', full_page=True)
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('[data-act=close]')
    log('vet 900'); log('coffee 150')
    E=lambda: pg.evaluate("__ledger.entries.map(e=>e.bucket+'/'+e.sub+':'+e.amount).join(', ')")
    print('entries:', E())
    pid=pg.evaluate("__ledger.settings.buckets.find(b=>b.label==='Pets').id")
    pg.click('[data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]'); pg.click(f'[data-act=editbucket][data-b="{pid}"]'); pg.click('[data-act=bdelete]'); pg.click('[data-act=bdelto][data-to=misc]'); pg.wait_for_timeout(50)
    print('after delete:', E())
    pg.reload(); pg.wait_for_timeout(200); print('after reload greeting:', pg.inner_text('h1'), '| setup shown again:', pg.is_visible('[data-act=su_next]'), '| buckets:', pg.evaluate("__ledger.settings.buckets.map(b=>b.label).join(', ')"))
    print('errors',errs); b.close()
finally: srv.terminate()
