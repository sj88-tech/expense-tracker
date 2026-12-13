import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
def er(route): return route.fulfill(status=200,body=json.dumps({'result':'success','rates':{'INR':1,'USD':0.0118,'GEL':0.032,'ISK':1.63,'KES':1.52}}),headers={'Access-Control-Allow-Origin':'*'})
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2)
    c.route('**/*',lambda r: er(r) if 'open.er-api.com' in r.request.url else (r.continue_() if r.request.url.startswith('http://localhost') else r.abort()))
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s))}");pg.reload();pg.wait_for_timeout(500)
    pg.click('[data-act=trip]'); pg.wait_for_timeout(150)
    pg.fill('#tripSearch','geo'); pg.wait_for_timeout(150)
    print('search geo:', pg.inner_text('#tripList').replace('\n',' / ')); pg.screenshot(path='tr1.png',full_page=True)
    pg.click('[data-act=tripc][data-c=ge]'); pg.wait_for_timeout(200)
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    pg.click('[data-act=capture][data-m=speak]'); pg.keyboard.type('dinner 45'); pg.wait_for_timeout(900)
    print('preview:', pg.inner_text('#quickPreview').replace('\n',' / '))
    print('errors',errs)
finally: srv.kill()
