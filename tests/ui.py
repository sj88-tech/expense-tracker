import os, sys, tempfile
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # the repo folder
TMP = tempfile.gettempdir()
sys.stdout.reconfigure(encoding='utf-8')
import subprocess, time, json, sys
from playwright.sync_api import sync_playwright
import _pre117
srv = subprocess.Popen([sys.executable,'-m','http.server','8765','-d',APP],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
errs=[]
shots=TMP+'/'
try:
  with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,has_touch=True)
    ctx.route('**/*', lambda r: r.abort() if not r.request.url.startswith('http://localhost') else r.continue_())
    ctx.add_init_script("if(localStorage.getItem('xt_settings')===null)localStorage.setItem('xt_settings',JSON.stringify({setupDone:true,setupChecked:true,usdRate:84.5,rates:{USD:84.5}}));");
    ctx.add_init_script("delete window.webkitSpeechRecognition; delete window.SpeechRecognition;")
    pg=ctx.new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'net::' not in m.text else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
    pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(400)
    pg.screenshot(path=shots+'01_home_empty.png')
    def log(text, fix=None):
        pg.click('[data-act=capture]'); pg.fill('#say', text); pg.wait_for_timeout(800); pg.wait_for_timeout(100)
        pg.click('[data-act=quicksave]'); pg.wait_for_timeout(100); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(50)
    log('Swiggy 450')
    log('Gave Rahul two thousand, he will return it next week')
    pg.click('[data-act=capture]'); pg.fill('#say','Dinner 3000 split with Priya'); pg.wait_for_timeout(800); pg.click('[data-act=quickedit]'); pg.wait_for_timeout(100)
    pg.screenshot(path=shots+'02_review_split.png'); pg.click('[data-act=save]'); pg.wait_for_timeout(100); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(50)
    log('Northwind paid 1,200 dollars')
    log('Electricity bill 2,100')
    log('Mom medicines 1,200')
    log('Got 1,500 back from Rahul')
    log('SIP 10,000')
    log('Uber with mom 300')
    # low-confidence one: fix bucket via picker
    pg.click('[data-act=capture]'); pg.fill('#say','Chaayos 220'); pg.wait_for_timeout(800); pg.click('[data-act=quickedit]'); pg.wait_for_timeout(100)
    pg.screenshot(path=shots+'03_review_unsure.png')
    pg.click('[data-act=picker]'); pg.wait_for_timeout(100)
    pg.click('[data-act=pickb][data-b=personal]'); pg.wait_for_timeout(100)
    pg.screenshot(path=shots+'04_picker.png')
    pg.click('[data-act=picks][data-b=personal][data-s=Food]'); pg.click('[data-act=save]'); pg.wait_for_timeout(100); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(50)
    # learned?
    pg.click('[data-act=capture]'); pg.fill('#say','chaayos 180'); pg.wait_for_timeout(800); pg.click('[data-act=quickedit]'); pg.wait_for_timeout(100)
    learned = pg.inner_text('.list .field')
    pg.click('[data-act=save]'); pg.wait_for_timeout(100); pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(50)
    # budgets
    pg.click('[data-act=tab][data-v=home]')
    for bk, v in (('personal', '1000'), ('household', '2300'), ('family', '20000')):
      pg.click('[data-act=limits]'); pg.click(f'#pickerSheet [data-act=limit][data-b={bk}]'); pg.fill('#lim_amt', v); pg.click('[data-act=limsave]'); pg.wait_for_timeout(50)
    print('limits:', pg.evaluate("JSON.stringify(__ledger.settings.budgets)"))
    pg.click('[data-act=settings]'); pg.click('[data-act=setsec][data-s=buckets]')
    pg.screenshot(path=shots+'05_settings.png', full_page=True)
    pg.click('.overlay [data-act=setsec][data-s=""]'); pg.click('[data-act=close]'); pg.wait_for_timeout(100)
    pg.screenshot(path=shots+'06_home.png', full_page=True)
    pg.click('[data-act=tab][data-v=activity]'); pg.screenshot(path=shots+'07_activity.png', full_page=True)
    pg.click('[data-act=actmode][data-m=calendar]'); pg.screenshot(path=shots+'08_calendar.png', full_page=True)
    pg.click('[data-act=tab][data-v=stats]'); pg.click('[data-act=sbucket][data-b=personal]'); pg.screenshot(path=shots+'09_stats.png', full_page=True); pg.click('#layer [data-act=close]')  # 1.17: a bucket opens its own screen
    pg.click('[data-act=tab][data-v=people]'); pg.screenshot(path=shots+'10_people.png', full_page=True)
    pg.click('[data-act=person]'); pg.wait_for_timeout(100); pg.screenshot(path=shots+'11_person.png')
    data = pg.evaluate("JSON.stringify(window.__ledger.entries)")
    q = pg.evaluate("window.__ledger.queue.length")
    # edit + delete the swiggy entry
    pg.click('[data-act=close]'); pg.click('[data-act=tab][data-v=activity]'); pg.click('[data-act=actmode][data-m=list]')
    pg.click('text=Swiggy'); pg.wait_for_timeout(100); pg.screenshot(path=shots+'12_edit.png')
    pg.click('#delBtn'); pg.wait_for_timeout(100)
    n_after = pg.evaluate("window.__ledger.entries.length")
    # reload persistence
    pg.reload(); pg.wait_for_timeout(300)
    n_reload = pg.evaluate("window.__ledger.entries.length")
    print('LEARNED ROW:', learned.replace('\n',' '))
    print('QUEUE', q, 'AFTER DELETE', n_after, 'RELOAD', n_reload)
    for e in json.loads(data): print(e['type'],e['amount'],e.get('currency'),e['bucket'],e.get('sub'),e.get('person'),e.get('splitTotal'))
    b.close()
finally:
  srv.terminate()
print('ERRORS', errs)
