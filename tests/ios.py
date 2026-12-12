import subprocess,time
from playwright.sync_api import sync_playwright
exec(open('mic2.py').read().split("try:")[0])
DEAF = MOCK.replace("say(t){","say(t){ if(window.__instances>1){ return; } ")  # iPhone bug: only the first listener per page gives words
UA='Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1'
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True,user_agent=UA)
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
    c.add_init_script(DEAF);pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    for i,phrase in enumerate(['Swiggy 450','Uber 230','Netflix 649']):
      if i==0: pg.click('text=Log something')
      pg.wait_for_timeout(700)  # allow any fresh-page reload
      (pg.click('#micBtn') if i>0 else None); pg.wait_for_timeout(60); pg.evaluate(f"__sr.say('{phrase}')"); pg.click('#doneBtn'); pg.wait_for_timeout(250)
      print(i+1, 'box:', pg.input_value('#say'), '| preview:', pg.is_visible('[data-act=quicksave]'))
      pg.wait_for_timeout(700)
      print('   after fresh page box:', pg.input_value('#say'), '| preview:', pg.is_visible('[data-act=quicksave]'))
      pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    pg.wait_for_timeout(700)
    print('state:', pg.inner_text('#capState'), '| entries:', pg.evaluate("__ledger.entries.map(e=>e.amount).join(',')"))
    print('log:', pg.evaluate("JSON.parse(localStorage.xt_miclog).slice(-8).join(' | ')"))
    print('errors',errs)
finally: srv.kill()
