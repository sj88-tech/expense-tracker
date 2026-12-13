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
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True,device_scale_factor=2)
    c.route('**/*',lambda r: r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m:print('console',m.text))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s));localStorage.setItem('xt_entries',JSON.stringify([{id:'e1',date:'2026-12-12',type:'expense',amount:450,currency:'INR',bucket:'personal',sub:'Food',title:'Swiggy',note:'',createdAt:1},{id:'e2',date:'2026-12-12',type:'expense',amount:1450,currency:'INR',bucket:'personal',sub:'Shopping',title:'Nykaa',note:'',createdAt:2}]))}");pg.reload();pg.wait_for_timeout(400)
    pg.click('[data-act=tab][data-v=activity]'); pg.wait_for_timeout(200)
    bb=pg.locator('.swipe .item').first.bounding_box(); x=bb['x']+bb['width']-40; y=bb['y']+bb['height']/2
    r=pg.evaluate("""([x,y])=>{const el=document.elementFromPoint(x,y);const mk=(t,X)=>{const tt=new Touch({identifier:1,target:el,clientX:X,clientY:y});return new TouchEvent(t,{bubbles:true,cancelable:true,touches:t==='touchend'?[]:[tt],changedTouches:[tt]})};el.dispatchEvent(mk('touchstart',x));el.dispatchEvent(mk('touchmove',x-60));el.dispatchEvent(mk('touchmove',x-150));el.dispatchEvent(mk('touchend',x-150));return [el.className, el.tagName, document.querySelectorAll('.swipe.open').length]}""",[x,y])
    print(r)
    print('errors',errs)
finally: srv.kill()
