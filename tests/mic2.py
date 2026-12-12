import subprocess,time
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8765','-d','/home/claude/app'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1)
MOCK=r"""(()=>{ window.__instances=0; window.__starts=0;
class FakeSR{ constructor(){window.__instances++; this.running=false; window.__sr=this}
 start(){ if(this.running) throw new Error('InvalidStateError'); this.running=true; window.__starts++; setTimeout(()=>this.onstart&&this.onstart(),5); }
 say(t){ const res=[[{transcript:t}]]; res[0].isFinal=true; this.onresult&&this.onresult({results:res}); }
 pause(){ this.running=false; this.onend&&this.onend(); }
 stop(){ setTimeout(()=>{ this.running=false; this.onend&&this.onend(); },30); }
 abort(){ this.running=false; } }
Object.defineProperty(window,'webkitSpeechRecognition',{value:FakeSR,configurable:true,writable:true}); Object.defineProperty(window,'SpeechRecognition',{value:FakeSR,configurable:true,writable:true});
{const s0=JSON.parse(localStorage.getItem('xt_settings')||'{}'); if(s0.builtinMic===undefined){s0.builtinMic=true; localStorage.setItem('xt_settings',JSON.stringify(s0));}} })();"""
try:
  with sync_playwright() as p:
    b=p.chromium.launch();c=b.new_context(viewport={'width':390,'height':844},has_touch=True)
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://localhost') else r.abort())
    c.add_init_script(MOCK);pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8765/');pg.wait_for_timeout(300)
    # session 1 with an iPhone-style pause in the middle
    pg.click('text=Log something'); pg.wait_for_timeout(50)
    pg.evaluate("__sr.say('Dinner 3000')"); pg.evaluate("__sr.pause()"); pg.wait_for_timeout(250)
    pg.evaluate("__sr.say('split with Priya')"); pg.click('#doneBtn'); pg.wait_for_timeout(150)
    print('1st:', pg.input_value('#say'), '|', pg.inner_text('#quickPreview').split('\n')[0])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150)
    # session 2 right away, app never closed (her bug)
    pg.click('#micBtn'); pg.wait_for_timeout(50)
    pg.evaluate("__sr.say('Uber 230')"); pg.click('#doneBtn'); pg.wait_for_timeout(150)
    print('2nd:', pg.input_value('#say'), '| preview:', pg.is_visible('[data-act=quicksave]'))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150); pg.click('.overlay [data-act=close]')
    # session 3 from Home again
    pg.click('text=Log something'); pg.wait_for_timeout(50); pg.evaluate("__sr.say('Netflix 649')"); pg.click('#doneBtn'); pg.wait_for_timeout(150)
    print('3rd:', pg.input_value('#say'), '| listeners created:', pg.evaluate('__instances'), '| starts:', pg.evaluate('__starts'))
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(150)
    # deaf mic: no words for 5s
    pg.click('#micBtn'); pg.wait_for_timeout(5400)
    print('deaf hint:', pg.inner_text('#capState'), '|', 'keyboard' in pg.inner_text('#capHint'))
    pg.click('#doneBtn'); pg.wait_for_timeout(100); pg.click('.overlay [data-act=close]')
    print('entries:', pg.evaluate("__ledger.entries.map(e=>e.type+':'+e.amount+':'+(e.sub||'')).join(', ')"))
    # manual add
    pg.click('text=Or add an entry manually'); pg.wait_for_timeout(100)
    print('manual form:', pg.inner_text('.overlay h1'), '| amount focused:', pg.evaluate("document.activeElement.id"))
    pg.fill('#f_amt','1200'); pg.click('[data-act=picker]'); pg.click('[data-act=pickb][data-b=household]'); pg.click('[data-act=picks][data-b=household][data-s=Electricity]')
    pg.fill('#f_note','Electricity bill'); pg.click('[data-act=save]'); pg.wait_for_timeout(150)
    print('manual saved:', pg.evaluate("JSON.stringify(__ledger.entries.slice(-1).map(e=>[e.type,e.amount,e.bucket,e.sub,e.note]))"), '| back home:', pg.is_visible('text=Spent this month'))
    print('touch-action:', pg.evaluate("getComputedStyle(document.body).touchAction"))
    print('errors',errs); b.close()
finally: srv.terminate()
