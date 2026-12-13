import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
SHEET={}; state={'down':False}; PROPS={}
URL='https://script.google.com/macros/s/TEST/exec'
def handle(r):
    u=r.request.url
    if 'script.google.com' in u:
        if state['down']: return r.abort()
        if r.request.method=='POST':
            b=json.loads(r.request.post_data)
            if b.get('ctx'): c2=dict(b['ctx']); PROPS['buckets']=c2.pop('buckets',None); PROPS['ctx']=c2
            for o in b.get('ops',[]):
                if o['op']=='upsert': SHEET[o['id']]=json.loads(o['row'][17])
                else: SHEET.pop(o['id'],None)
            body={'ok':True}
        else: body={'ok':True,'entries':list(SHEET.values()),'buckets':PROPS.get('buckets'),'ctx':PROPS.get('ctx')} if 'pull' in u else {'ok':True}
        return r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Content-Type':'application/json'},body=json.dumps(body))
    return r.continue_() if u.startswith('http://localhost') else r.abort()
seed="if(localStorage.getItem('xt_settings')===null)localStorage.setItem('xt_settings',JSON.stringify({sheetUrl:'%s'}));"%URL
try:
  with sync_playwright() as p:
    b=p.chromium.launch()
    def ctx():
        c=b.new_context(viewport={'width':390,'height':844}); c.route('**/*',handle)
        c.add_init_script("delete window.webkitSpeechRecognition;"+seed); return c
    errs=[]
    A=ctx().new_page(); A.on('pageerror',lambda e:errs.append(str(e)))
    A.goto('http://localhost:8765/'); A.wait_for_timeout(300)
    for t in ['Swiggy 450','Uber 230','Blinkit 860']:
        A.click('[data-act=capture][data-m=speak]'); A.fill('#say',t); A.wait_for_timeout(800); A.click('[data-act=quicksave]'); A.wait_for_timeout(150); A.click('.overlay [data-act=close]')
    A.wait_for_timeout(300); print('sheet after logging:', len(SHEET))
    state['down']=True
    A.click('[data-act=tab][data-v=activity]'); A.click('text=Uber'); A.click('#delBtn'); A.wait_for_timeout(300)
    print('sheet while offline (delete not arrived):', len(SHEET), '| queue:', A.evaluate('__ledger.queue.length'))
    A.click('[data-act=tab][data-v=home]'); print('warning shown:', A.is_visible("text=reached your sheet yet"))
    state['down']=False
    A.evaluate("window.dispatchEvent(new Event('online'))"); A.wait_for_timeout(500)
    print('after reconnect sheet:', len(SHEET), '| queue:', A.evaluate('__ledger.queue.length'))
    # fresh install, same sheet
    B=ctx().new_page(); B.on('pageerror',lambda e:errs.append(str(e)))
    B.goto('http://localhost:8765/'); B.wait_for_timeout(800)
    print('fresh install restored:', B.evaluate("__ledger.entries.map(e=>e.raw).sort().join(', ')"))
    # A renames a bucket + sets a budget, syncs
    A.click('[data-act=limit][data-b=personal]'); A.fill('#lim_amt','9000'); A.click('[data-act=limsave]'); A.click('[data-act=settings]'); A.click('[data-act=setsec][data-s=buckets]'); A.click('[data-act=editbucket][data-b=personal]'); A.fill('#b_name','Me'); A.click('[data-act=bsave]'); A.wait_for_timeout(500)
    A.evaluate("window.dispatchEvent(new Event('online'))"); A.wait_for_timeout(500)
    print('PROPS buckets:', [x['label'] for x in (PROPS.get('buckets') or [])][:2], '| A buckets:', A.evaluate("JSON.parse(localStorage.xt_settings).buckets.map(b=>b.label).slice(0,2).join(',')"), '| A queue', A.evaluate('__ledger.queue.length'))
    # brand-new install with nothing: restore via setup link
    c=b.new_context(viewport={'width':390,'height':844}); c.route('**/*',handle); c.add_init_script("delete window.webkitSpeechRecognition;")
    C=c.new_page(); C.on('pageerror',lambda e:errs.append(str(e)))
    C.goto('http://localhost:8765/'); C.wait_for_timeout(300)
    C.click('[data-act=su_restore]'); C.fill('#restoreUrl','https://script.google.com/macros/s/TEST/exec'); C.click('[data-act=do_restore]'); C.wait_for_timeout(800)
    print('restore via setup:', C.evaluate("__ledger.entries.length"), 'entries | buckets:', C.evaluate("JSON.parse(localStorage.xt_settings).buckets.map(b=>b.label).slice(0,3).join(',')"), '| budget:', C.evaluate("__ledger.settings.budgets.personal"), '| on home:', C.is_visible('text=Spent this month'))
    print('errors',errs); b.close()
finally: srv.terminate()
