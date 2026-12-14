import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
def er(route):
  return route.fulfill(status=200,body=json.dumps({'result':'success','rates':{'INR':1,'USD':0.0118,'SGD':0.0159,'THB':0.41,'EUR':0.0109}}),headers={'Access-Control-Allow-Origin':'*'})
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True,device_scale_factor=2,timezone_id='Asia/Kolkata')
    c.route('**/*',lambda r: er(r) if 'open.er-api.com' in r.request.url else (r.continue_() if r.request.url.startswith('http://localhost') else r.abort()))
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s))}");pg.reload();pg.wait_for_timeout(600)
    print('rates:', pg.evaluate("JSON.stringify(JSON.parse(localStorage.xt_settings).rates)")[:120])
    pg.click('[data-act=trip]'); pg.wait_for_timeout(200)
    pg.click('[data-act=tripc][data-c=sg]'); pg.click('[data-act=tripl][data-l="7"]'); pg.click('[data-act=tripw][data-w="1"]'); pg.wait_for_timeout(100)
    pg.screenshot(path='t1_trip.png',full_page=True)
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    pg.screenshot(path='t2_home.png')
    pg.click('[data-act=capture][data-m=speak]'); pg.keyboard.type('Grab to the hotel 18'); pg.wait_for_timeout(900)
    print('preview:', pg.inner_text('#quickPreview').replace('\n',' / ')); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    pg.keyboard.type('Swiggy ₹450'); pg.wait_for_timeout(900)
    print('preview2:', pg.inner_text('#quickPreview').replace('\n',' / ')); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    pg.keyboard.type('Northwind paid 1200 dollars'); pg.wait_for_timeout(900)
    print('preview3:', pg.inner_text('#quickPreview').replace('\n',' / ')); pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(200)
    for e in pg.evaluate("__ledger.entries"): print(' entry', e['type'], e['amount'], e['currency'], e.get('origAmount'), e.get('rate'), e['bucket'], e.get('sub'), 'trip' if e.get('trip') else '')
    print('bar:', pg.inner_text('[data-act=trip]').replace('\n',' / '))
    # simulate landing back home after being away
    pg.evaluate("()=>{const s=JSON.parse(localStorage.xt_settings);s.trip.sawAway=true;s.trip.start='2026-12-01';localStorage.setItem('xt_settings',JSON.stringify(s))}"); pg.reload(); pg.wait_for_timeout(400)
    print('back prompt:', pg.is_visible('[data-act=tripend]'))
    pg.screenshot(path='t3_back.png')
    pg.click('[data-act=tripend] >> nth=0'); pg.wait_for_timeout(300)
    print('trip off:', pg.evaluate("JSON.parse(localStorage.xt_settings).trip"), '| trips:', pg.evaluate("JSON.parse(localStorage.xt_settings).trips.map(t=>t.name)"))
    pg.click('[data-act=tab][data-v=stats]')
    pg.wait_for_timeout(200); print('stats trips:', 'Trips' in pg.inner_text('body'))
    print('errors',errs)
finally: srv.kill()
