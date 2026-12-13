import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
got=[]
def handle(r):
    u=r.request.url
    if 'script.google.com' in u:
        if r.request.method=='POST': got.append(json.loads(r.request.post_data))
        return r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Content-Type':'application/json'},body='{"ok":true}')
    if u.startswith('http://localhost'): return r.continue_()
    return r.abort()
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844});c.route('**/*',handle)
    c.add_init_script("if(localStorage.getItem('xt_settings')===null)localStorage.setItem('xt_settings',JSON.stringify({setupDone:true,setupChecked:true}));");
    c.add_init_script("delete window.webkitSpeechRecognition")
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/?say=Lent%20Rahul%202000');pg.wait_for_timeout(300)
    pg.click('[data-act=save]');pg.wait_for_timeout(200);pg.click('.overlay [data-act=close]')
    pg.click('[data-act=settings]');pg.click('[data-act=setsec][data-s=sheet]');pg.click('#sheetBox summary');pg.fill('#guideUrl','https://script.google.com/macros/s/TEST/exec');pg.click('[data-act=guide_connect]');pg.wait_for_timeout(800)
    print('posted batches',len(got),'ops',[o['op'] for g in got for o in g['ops']],'row len',len(got[0]['ops'][0]['row']) if got else None)
    print('queue',pg.evaluate('window.__ledger.queue.length'),'status',pg.inner_text('.overlay .card').replace(chr(10),' / '))
    print('errors',errs);b.close()
finally: srv.terminate()
