import subprocess,time,json
from playwright.sync_api import sync_playwright
exec(open('mic2.py').read().split("try:")[0])
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True,device_scale_factor=2)
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
    c.add_init_script(MOCK);pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    # simulate her starter buckets (no Mom's Medical)
    pg.evaluate("""()=>{const s=JSON.parse(localStorage.getItem('xt_settings')||'{}');s.buckets=XT.STARTER_BUCKETS(['Mom','Dad','Krishna']);s.setupDone=true;localStorage.setItem('xt_settings',JSON.stringify(s));}""")
    pg.reload();pg.wait_for_timeout(300)
    pg.click('text=Log something'); pg.wait_for_timeout(50)
    pg.evaluate("__sr.say('Give ₹500 to mom for her test reports from Apex diagnostics')"); pg.click('#doneBtn'); pg.wait_for_timeout(200)
    print('preview:', pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.screenshot(path='v1_missing.png')
    pg.click('[data-act=addmissing]'); pg.wait_for_timeout(200)
    print('after add:', pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.screenshot(path='v2_added.png')
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(200)
    # an ambiguous one
    pg.click('#micBtn'); pg.wait_for_timeout(50); pg.evaluate("__sr.say('movie night at home snacks 400')"); pg.click('#doneBtn'); pg.wait_for_timeout(200)
    print('amb:', pg.inner_text('#quickPreview').replace('\n',' / '))
    if pg.is_visible('[data-act=pickchoice]'):
      pg.screenshot(path='v3_choice.png'); pg.click('[data-act=pickchoice] >> nth=1'); pg.wait_for_timeout(150); print('picked:', pg.inner_text('#quickPreview').replace('\n',' / '))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(200)
    # deaf -> keyboard offer
    pg.click('#micBtn'); pg.wait_for_timeout(4800)
    print('offer visible:', pg.is_visible('[data-act=kbmic]')); pg.screenshot(path='v4_deaf.png')
    pg.click('[data-act=kbmic]'); pg.wait_for_timeout(150)
    print('focused:', pg.evaluate('document.activeElement.id'), '|', pg.inner_text('#capHint'))
    pg.click('.overlay [data-act=close]'); pg.wait_for_timeout(100)
    pg.click('[aria-label=Settings]') if pg.is_visible('[aria-label=Settings]') else pg.evaluate("document.querySelector('[data-act=settings]').click()")
    pg.wait_for_timeout(150); pg.click('[data-act=miclog]'); pg.wait_for_timeout(150)
    print('report:', pg.inner_text('.overlay .card')[:300]); pg.screenshot(path='v5_report.png')
    print('errors',errs)
finally: srv.kill()
