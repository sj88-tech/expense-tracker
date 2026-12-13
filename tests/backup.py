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
    b=p.chromium.launch()
    def ctx():
      c=b.new_context(viewport={'width':390,'height':844}); c.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://localhost') else r.abort()); return c
    A=ctx().new_page(); errs=[]; A.on('pageerror',lambda e:errs.append(str(e)))
    A.goto('http://localhost:8765/'); A.wait_for_timeout(300)
    A.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;s.buckets=XT.DEFAULT_BUCKETS.concat([{id:'c_pets',label:'Pets',color:'#E8B4A0',subs:['Vet'],words:'dog'}]);s.trips=[{id:'t_1',name:'Singapore · Nov 2026',country:'Singapore',currency:'SGD',start:'2026-11-01',end:'2026-11-07'}];localStorage.setItem('xt_settings',JSON.stringify(s));localStorage.setItem('xt_learn',JSON.stringify({supertails:{bucket:'c_pets',sub:'Vet',at:1}}));localStorage.setItem('xt_entries',JSON.stringify([{id:'e1',date:'2026-11-02',type:'expense',amount:1132,currency:'SGD',origAmount:18,rate:62.9,bucket:'famtravel',sub:'Cab',trip:'t_1',title:'Grab',note:'',createdAt:1},{id:'e2',date:'2026-12-01',type:'expense',amount:900,currency:'INR',bucket:'c_pets',sub:'Vet',title:'Vet <img src=x onerror=alert(1)>',note:'',createdAt:2}]))}")
    A.reload(); A.wait_for_timeout(300)
    data=A.evaluate("JSON.stringify({app:'sterling',entries:__ledger.entries,settings:JSON.parse(localStorage.xt_settings),learn:JSON.parse(localStorage.xt_learn)})")
    open(os.path.join(TMP,'bk.json'),'w').write(data)
    B=ctx().new_page(); B.on('pageerror',lambda e:errs.append(str(e)))
    B.goto('http://localhost:8765/'); B.wait_for_timeout(300)
    B.evaluate("()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s))}"); B.reload(); B.wait_for_timeout(300)
    B.evaluate("document.querySelector('[data-act=settings]').click()"); B.wait_for_timeout(200)
    B.click('[data-act=setsec][data-s=sheet]'); B.wait_for_timeout(100)
    B.set_input_files('#restore',os.path.join(TMP,'bk.json')); B.wait_for_timeout(500)
    st=B.evaluate("JSON.parse(localStorage.xt_settings)")
    print('entries:', B.evaluate("__ledger.entries.length"), '| buckets has Pets:', any(x['label']=='Pets' for x in st.get('buckets',[])), '| trips:', [t['name'] for t in st.get('trips',[])], '| learn:', B.evaluate("Object.keys(JSON.parse(localStorage.xt_learn))"))
    B.evaluate("document.querySelector('#layer').innerHTML=''"); B.wait_for_timeout(200)
    B.click('[data-act=tab][data-v=activity]'); B.wait_for_timeout(200)
    print('xss rendered as text:', 'onerror' in B.inner_text('body'), '| img tags:', B.evaluate("document.querySelectorAll('#app img').length"))
    print('errors',errs)
finally: srv.kill()
