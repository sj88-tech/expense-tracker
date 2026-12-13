import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
def er(route): return route.fulfill(status=200,body=json.dumps({'result':'success','rates':{'INR':1,'USD':0.0118,'SGD':0.0159}}),headers={'Access-Control-Allow-Origin':'*'})
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True,device_scale_factor=2)
    c.route('**/*',lambda r: er(r) if 'open.er-api.com' in r.request.url else (r.continue_() if r.request.url.startswith('http://localhost') else r.abort()))
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s))}");pg.reload();pg.wait_for_timeout(500)
    pg.click('[data-act=trip]'); pg.fill('#tripSearch','singa'); pg.wait_for_timeout(100); pg.click('[data-act=tripc][data-c=sg]'); pg.click('[data-act=tripw][data-w="1"]'); pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    pg.click('[data-act=capture][data-m=speak]')
    for t in ['Nykaa 1450','Grab to the hotel 18','Swiggy 450']:
      pg.fill('#say',''); pg.keyboard.type(t); pg.wait_for_timeout(900)
      print(t.ljust(22),'|',pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.click('[data-act=triptoggle]'); pg.wait_for_timeout(100); print('toggled:', pg.inner_text('[data-act=triptoggle]'))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    print('saved card undo:', pg.is_visible('#savedCard [data-act=undo]'))
    pg.click('#savedCard [data-act=undo]'); pg.wait_for_timeout(200); print('after undo entries:', pg.evaluate('__ledger.entries.length'))
    pg.fill('#say',''); pg.keyboard.type('Grab 18'); pg.wait_for_timeout(900); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    pg.fill('#say',''); pg.keyboard.type('Nykaa 1450'); pg.wait_for_timeout(900); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(200)
    for e in pg.evaluate('__ledger.entries'): print(' entry', e['title'], e['amount'], e['currency'], e['bucket'], 'TRIP' if e.get('trip') else '-')
    pg.screenshot(path='t4_home.png')
    # swipe delete on Activity + search
    pg.click('[data-act=tab][data-v=activity]'); pg.wait_for_timeout(200)
    row=pg.locator('.swipe .item').first; bb=row.bounding_box()
    pg.evaluate("""([x,y])=>{const el=document.elementFromPoint(x,y);const mk=(t,X)=>new TouchEvent(t,{bubbles:true,touches:t==='touchend'?[]:[new Touch({identifier:1,target:el,clientX:X,clientY:y})],changedTouches:[new Touch({identifier:1,target:el,clientX:X,clientY:y})]});el.dispatchEvent(mk('touchstart',x));el.dispatchEvent(mk('touchmove',x-60));el.dispatchEvent(mk('touchmove',x-150));el.dispatchEvent(mk('touchend',x-150));}""",[bb['x']+bb['width']-40,bb['y']+bb['height']/2])
    pg.wait_for_timeout(300); print('swipe open:', pg.evaluate("document.querySelectorAll('.swipe.open').length")); pg.screenshot(path='t5_swipe.png')
    pg.click('.swipe.open [data-act=swdel]'); pg.wait_for_timeout(200); print('after swipe delete:', pg.evaluate('__ledger.entries.length'), '| toast:', pg.inner_text('#toast'))
    pg.click('[data-act=undo] >> visible=true'); pg.wait_for_timeout(200); print('after undo:', pg.evaluate('__ledger.entries.length'))
    pg.fill('#actSearch','nyk'); pg.wait_for_timeout(500); print('search:', pg.inner_text('#app').split('\n')[3:8])
    pg.click('[data-act=tab][data-v=home]'); pg.wait_for_timeout(200)
    pg.click('[data-act=tripend]'); pg.wait_for_timeout(200); print('trip ended:', pg.evaluate("JSON.parse(localStorage.xt_settings).trip"))
    print('errors',errs)
finally: srv.kill()
