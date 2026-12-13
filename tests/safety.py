import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess,time,json
from playwright.sync_api import sync_playwright
import _pre117
srv=subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
def handle(r):
    u=r.request.url
    if 'script.google.com' in u: return r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Content-Type':'application/json'},body='{"ok":true,"entries":[]}')
    return r.continue_() if u.startswith('http://localhost') else r.abort()
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2);c.route('**/*',handle)
    c.add_init_script("delete window.webkitSpeechRecognition; delete window.SpeechRecognition; navigator.canShare=()=>true; navigator.share=async()=>{};")
    pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    for i in range(4): pg.click('[data-act=su_next]'); pg.wait_for_timeout(50)
    pg.screenshot(path='k1_safety.png'); print('step5 title:', pg.inner_text('h1'))
    print('default backup choice is iCloud:', pg.is_visible('[data-act=su_safety][data-p=remind] >> text=Recommended'))
    pg.click('[data-act=su_safety][data-p=sheet]'); pg.click('[data-act=su_next]'); pg.wait_for_timeout(100)
    print('guide open:', pg.is_visible('text=Make your Sheet'), '| copy link:', pg.get_attribute('a.btn','href'))
    pg.screenshot(path='k2_guide.png', full_page=True)
    pg.fill('#guideUrl','https://script.google.com/macros/s/TEST/exec'); pg.click('[data-act=guide_connect]'); pg.wait_for_timeout(500)
    print('connected:', pg.evaluate("__ledger.settings.sheetUrl"), '| home visible:', pg.is_visible('text=Spent this month'))
    # reminder path: new context, choose remind, add entry dated 10 days ago
    c2=b.new_context(viewport={'width':390,'height':844});c2.route('**/*',handle)
    c2.add_init_script("delete window.webkitSpeechRecognition; navigator.canShare=()=>true; navigator.share=async()=>{};")
    q=c2.new_page(); q.on('pageerror',lambda e:errs.append(str(e)))
    q.goto('http://localhost:8765/');q.wait_for_timeout(300)
    for i in range(4): q.click('[data-act=su_next]'); q.wait_for_timeout(30)
    q.click('[data-act=su_safety][data-p=remind]'); q.click('[data-act=su_next]'); q.wait_for_timeout(100)
    # an entry saved 10 days ago and never backed up
    q.evaluate("""const s=JSON.parse(localStorage.xt_entries||'[]');s.push({id:'x1',date:'2026-12-01',type:'expense',amount:100,bucket:'personal',sub:'Food',createdAt:Date.now()-10*864e5});localStorage.xt_entries=JSON.stringify(s);const st=JSON.parse(localStorage.xt_settings);st.unbacked=['x1'];st.unbackedSince=Date.now()-10*864e5;localStorage.xt_settings=JSON.stringify(st)""")
    q.reload(); q.wait_for_timeout(200)
    print('reminder card:', q.is_visible('.bk.late'), '|', q.inner_text('.bk').replace(chr(10),' / ') if q.is_visible('.bk') else '')
    q.screenshot(path='k3_card.png')
    q.click('.bk [data-act=backup]') if q.is_visible('.bk [data-act=backup]') else q.click('.bk'); q.wait_for_timeout(200)
    print('after backup card gone:', not q.is_visible('.bk'), '| lastBackup set:', bool(q.evaluate("__ledger.settings.lastBackup")))
    print('errors',errs);b.close()
finally: srv.terminate()
