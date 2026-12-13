import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
URL='https://script.google.com/macros/s/TEST/exec'
calls=[]
def sheet(route):
  req=route.request
  if req.method=='POST':
    b=json.loads(req.post_data); calls.append(list(b.keys()))
    if 'setGeminiKey' in b: return route.fulfill(status=200,body=json.dumps({'ok':True,'connected':bool(b['setGeminiKey']),'model':'gemini-flash-latest'}),headers={'Access-Control-Allow-Origin':'*'})
    if 'ai' in b:
      time.sleep(0.3)
      e={'type':'expense','amount':500,'bucket':'mommed','sub':None,'title':'Test reports for Mom','note':'Paid at Apex Diagnostics.','confident':True}
      if 'ramen' in b['ai']: e={'type':'expense','amount':None,'bucket':'personal','sub':'Food','title':'Ramen','note':None,'confident':True}
      return route.fulfill(status=200,body=json.dumps({'ok':True,'entry':e}),headers={'Access-Control-Allow-Origin':'*'})
    return route.fulfill(status=200,body=json.dumps({'ok':True,'applied':len(b.get('ops',[]))}),headers={'Access-Control-Allow-Origin':'*'})
  return route.fulfill(status=200,body=json.dumps({'ok':True,'entries':[],'ai':True}),headers={'Access-Control-Allow-Origin':'*'})
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True,device_scale_factor=2)
    c.route('**/*',lambda r: sheet(r) if r.request.url.startswith(URL) else (r.continue_() if r.request.url.startswith('http://localhost') else r.abort()))
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    pg.evaluate("u=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;s.sheetUrl=u;localStorage.setItem('xt_settings',JSON.stringify(s))}",URL);pg.reload();pg.wait_for_timeout(600)
    # connect key via settings
    pg.evaluate("document.querySelector('[data-act=settings]').click()"); pg.wait_for_timeout(200)
    pg.click('[data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(100)
    print('settings shows:', 'connected' in pg.inner_text('.overlay').lower() or pg.is_visible('#gemKey'))
    if pg.is_visible('#gemKey'):
      pg.fill('#gemKey','AIzaTEST'); pg.click('[data-act=gemon]'); pg.wait_for_timeout(400)
    print('after connect:', 'connected' in pg.inner_text('.overlay').lower(), '| key stored on phone:', 'AIzaTEST' in pg.evaluate('JSON.stringify(localStorage)'))
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(200)
    pg.click('[data-act=capture][data-m=speak]'); pg.wait_for_timeout(100)
    pg.keyboard.type('Give 500 to mom for her test reports from Apex diagnostics', delay=5); pg.wait_for_timeout(900)
    print('rules preview:', pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.wait_for_timeout(1600)
    print('gemini preview:', pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.screenshot(path='g1.png')
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    e=pg.evaluate("__ledger.entries[0]"); print('saved:', e['bucket'], e.get('sub'), e['title'], '|', e['note'])
    print('learned:', pg.evaluate("JSON.stringify(JSON.parse(localStorage.xt_learn||'{}'))")[:200])
    print('calls:', calls[-4:]); print('errors',errs)
finally: srv.kill()
