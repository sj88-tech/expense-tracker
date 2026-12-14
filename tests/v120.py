import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.20: "Hey Siri, Sterling" leaves a note on the sheet; Sterling opens straight onto it on Speak, or shows it waiting on Home
# when it can't (busy, late, something went wrong). Settings → Siri has the shortcut description. Plus the new country packs.
import subprocess, time, json
from playwright.sync_api import sync_playwright

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8796', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8796/'
SHEET = 'https://script.google.com/macros/s/AKfycbTESTSHEET1234567890/exec'
NOW = time.time() * 1000
N = lambda i, t, mins=2: {'id': 'w' + str(i), 'text': t, 'at': NOW - mins * 60000}
H = {'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
COPY = "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__copied=t;return Promise.resolve()}}})"
# something going wrong while a note opens: reading "BOOM" fails
BOOM = "(()=>{let x;Object.defineProperty(window,'XT',{configurable:true,get(){return x},set(v){for(const k of Object.keys(v))if(/^parse/.test(k)&&typeof v[k]==='function'){const o=v[k];v[k]=function(t){if(/BOOM/.test(String(t)))throw new Error('boom');return o.apply(this,arguments)}}x=v}})})()"

def wait_for(pg, js, ms=6000):
  t = time.time()
  while time.time() - t < ms / 1000:
    try:
      if pg.evaluate(js): return True
    except Exception: pass
    pg.wait_for_timeout(100)
  return False

try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(extra=None, notes=None, local=None, init=None, pull_fail=False, done_fail=False):
      S = {'waiting': list(notes or []), 'pullFail': pull_fail, 'doneFail': done_fail, 'posts': [], 'v': (extra or {}).get('scriptV', 120)}
      def router(r):
        u = r.request.url
        if u.startswith('https://script.google.com/'):
          if r.request.method == 'GET':
            if 'pull=1' in u:
              if S['pullFail']: return r.fulfill(status=500, headers=H, body='oops')
              return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': [], 'buckets': None, 'ctx': None, 'ai': False, 'v': S['v'], 'waiting': S['waiting']}))
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling', 'v': S['v']}))
          body = json.loads(r.request.post_data or '{}'); S['posts'].append(body)
          if 'waitDone' in body:
            if S['doneFail']: return r.fulfill(status=200, headers=H, body=json.dumps({'ok': False, 'error': 'busy'}))
            S['waiting'] = [w for w in S['waiting'] if w['id'] not in body['waitDone']]
            return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'waiting': len(S['waiting'])}))
          return r.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': len(body.get('ops', [])), 'ctxSaved': True}))
        if u.startswith('https://generativelanguage.googleapis.com/'): return r.fulfill(status=200, headers=H, body='{}')
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata'); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition'); c.add_init_script(COPY)
      if init: c.add_init_script(init)
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      ST = {'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'homeTz': 'Asia/Kolkata', 'seen117': True, 'seen118': True, 'seen119': True, 'seen1191': True, 'seen120': True, 'seen121': True, 'seen122': True, 'seen119past': True,
            'buckets': nb, 'trips': [], 'sheetUrl': SHEET, 'scriptV': 120, 'scriptSeen': 1, 'ctxAt': int(NOW), 'lastSync': int(NOW), 'rates': {'JPY': 0.56, 'USD': 84}, 'ratesFor': 'INR', 'rateDate': time.strftime('%Y-%m-%d')}
      ST.update(extra or {})
      pg.evaluate("([s,l])=>{localStorage.clear();localStorage.xt_entries='[]';localStorage.xt_settings=JSON.stringify(s);if(l)localStorage.xt_siriwait=JSON.stringify(l)}", [ST, local])
      pg.reload(); pg.wait_for_timeout(300)
      return c, pg, S
    say = lambda pg: pg.input_value('#say') if pg.locator('#say').count() else None
    card = lambda pg: pg.inner_text('#siriCard') if pg.locator('#siriCard').count() else ''
    held = lambda pg: pg.evaluate("JSON.parse(localStorage.xt_siriwait||'[]').map(n=>n.text)")
    online = lambda pg: pg.evaluate("dispatchEvent(new Event('online'))")

    # 1. one note: Sterling opens straight onto Speak with it, sorted; saving clears it
    c, pg, S = phone(notes=[N(1, 'Swiggy 450 and cab 300 yesterday')])
    ok = wait_for(pg, "!!document.querySelector('#siriCard')")
    check('a Siri note: Sterling opens straight onto Speak with it', ok and say(pg) == 'Swiggy 450 and cab 300 yesterday', say(pg))
    check('…"From Siri · Said 2 minutes ago. Check it, then save." (no "1 of 1")', 'From Siri' in card(pg) and 'Said 2 minutes ago' in card(pg) and ' of ' not in card(pg), card(pg))
    qp = pg.inner_text('#quickPreview')
    check('…sorted like anything you say (two entries)', '450' in qp and '300' in qp, qp[:300])
    check('…kept on the phone, and the sheet asked to clear it', held(pg) == ['Swiggy 450 and cab 300 yesterday'] and any(x.get('waitDone') == ['w1'] for x in S['posts']) and S['waiting'] == [], S['posts'])
    check('…nothing saved yet', pg.evaluate('__ledger.entries.length') == 0)
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(1100)
    check('Save: both entries saved, the note is gone, Speak is empty again', pg.evaluate('__ledger.entries.length') == 2 and held(pg) == [] and pg.locator('#siriCard').count() == 0 and pg.locator('#savedCard').count() == 0 and say(pg) == '', [say(pg), held(pg)])
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    check('…and Home has no waiting card', pg.locator('#siriWaiting').count() == 0)
    c.close()

    # 2. three notes: 1 of 3, Next, Delete, Save opens the next one; closing leaves the rest waiting on Home
    c, pg, S = phone(notes=[N(1, 'coffee 120', 9), N(2, 'lunch 300', 5), N(3, 'auto 80', 1)])
    wait_for(pg, "!!document.querySelector('#siriCard')")
    check('three notes: the first opens, "1 of 3", with Next', say(pg) == 'coffee 120' and '1 of 3' in card(pg) and pg.locator('[data-act=sirinext]').count() == 1, card(pg))
    pg.click('[data-act=sirinext]'); pg.wait_for_timeout(200)
    check('Next: "lunch 300", 2 of 3', say(pg) == 'lunch 300' and '2 of 3' in card(pg), card(pg))
    pg.click('[data-act=sirinext]'); pg.click('[data-act=sirinext]'); pg.wait_for_timeout(200)
    check('…and it goes round to the first again', say(pg) == 'coffee 120', say(pg))
    pg.click('[data-act=siridel]'); pg.wait_for_timeout(250)
    check('Delete: that note is gone, the next one opens (1 of 2)', held(pg) == ['lunch 300', 'auto 80'] and say(pg) == 'lunch 300' and '1 of 2' in card(pg) and pg.evaluate('__ledger.entries.length') == 0, [held(pg), card(pg)])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(1100)
    check('Save: saved, and the last note opens next', pg.evaluate('__ledger.entries.length') == 1 and pg.locator('#savedCard').count() == 0 and say(pg) == 'auto 80' and 'From Siri' in card(pg), [say(pg), card(pg)])
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    t = pg.inner_text('#siriWaiting') if pg.locator('#siriWaiting').count() else ''
    check('Close without saving: Home says "1 note from Siri is waiting" with the note', '1 note from Siri is waiting' in t and 'auto 80' in t, t)
    pg.click('[data-act=sirichk]'); pg.wait_for_timeout(250)
    check('Check: back on Speak with it', say(pg) == 'auto 80' and 'From Siri' in card(pg))
    c.close()

    # 3. already typing something when a note comes in: nothing jumps; it waits on Home
    c, pg, S = phone()
    pg.wait_for_timeout(600)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200); pg.fill('#say', 'coffee 100')
    S['waiting'] = [N(4, 'dinner 900', 1)]; online(pg)
    wait_for(pg, "JSON.parse(localStorage.xt_siriwait||'[]').length===1")
    check('busy typing: the note is kept but your words stay put', held(pg) == ['dinner 900'] and say(pg) == 'coffee 100' and pg.locator('#siriCard').count() == 0, say(pg))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(200)
    check('…close, and Home shows it waiting', 'dinner 900' in (pg.inner_text('#siriWaiting') if pg.locator('#siriWaiting').count() else ''))
    c.close()

    # 4. it comes in late (long after you opened Sterling): Home, not a jump
    c, pg, S = phone()
    pg.wait_for_timeout(600)
    pg.evaluate('(() => { const n = Date.now; Date.now = () => n() + 25000; })()')
    S['waiting'] = [N(5, 'movie 500', 1)]; online(pg)
    wait_for(pg, "JSON.parse(localStorage.xt_siriwait||'[]').length===1")
    pg.wait_for_timeout(200)
    check('late: no jump; Home shows it waiting', pg.locator('#say').count() == 0 and 'movie 500' in (pg.inner_text('#siriWaiting') if pg.locator('#siriWaiting').count() else ''))
    c.close()

    # 5. something goes wrong while the note opens: Home shows it waiting, nothing breaks
    e0 = len(errs)
    c, pg, S = phone(notes=[N(6, 'BOOM 450', 1)], init=BOOM)
    ok = wait_for(pg, "!!document.querySelector('#siriWaiting')")
    check('opening fails: back on Home with the note waiting', ok and pg.locator('#say').count() == 0 and held(pg) == ['BOOM 450'], held(pg))
    pg.click('[data-act=sirichk]'); pg.wait_for_timeout(300)
    check('…Check fails too: still on Home, a short note says it is still waiting', pg.locator('#say').count() == 0 and pg.locator('#siriWaiting').count() == 1 and 'still waiting' in pg.inner_text('body'))
    check('…and no page errors', len(errs) == e0, errs[e0:])
    c.close()

    # 6. the sheet can't be reached: a note this phone already has still opens
    c, pg, S = phone(local=[N(7, 'tea 30', 3)], pull_fail=True)
    ok = wait_for(pg, "!!document.querySelector('#siriCard')")
    check('sheet unreachable: a note already on the phone still opens', ok and say(pg) == 'tea 30')
    c.close()

    # 7. clearing it on the sheet fails: no repeat on the next sync, and it's cleared later
    c, pg, S = phone(notes=[N(8, 'parking 60', 1)], done_fail=True)
    wait_for(pg, "!!document.querySelector('#siriCard')")
    check('clearing fails: the note is still on the sheet', [w['id'] for w in S['waiting']] == ['w8'])
    pg.wait_for_timeout(300); online(pg); pg.wait_for_timeout(800)
    check('…the next sync doesn\'t add it twice', held(pg) == ['parking 60'], held(pg))
    S['doneFail'] = False; online(pg)
    for _ in range(30):
      if not S['waiting']: break
      pg.wait_for_timeout(100)
    check('…and a later sync clears it on the sheet', S['waiting'] == [], S['waiting'])
    c.close()

    # 8. Siri note beats What's new: it opens first; What's new waits for next time
    c, pg, S = phone(extra={'seen120': False}, notes=[N(9, 'cab 250', 1)])
    wait_for(pg, "!!document.querySelector('#siriCard')"); pg.wait_for_timeout(700)
    check('a Siri note and a new What\'s new: the note opens, What\'s new waits', say(pg) == 'cab 250' and 'What\'s new' not in pg.inner_text('#layer'))
    c.close()
    c, pg, S = phone(extra={'seen120': False})
    wait_for(pg, "!!document.querySelector('#layer h1') && document.querySelector('#layer h1').textContent.includes('What')")
    t = pg.inner_text('#layer')
    check('What\'s new 1.20: Siri and the 15 countries', 'Say it to Siri, save it in Sterling' in t and 'Japan, Thailand, Dubai and 12 more' in t and 'Faster sorting' not in t, t[:500])
    pg.click('#layer [data-act=wnok]'); pg.wait_for_timeout(150)
    check('…Got it marks it seen', pg.evaluate('JSON.parse(localStorage.xt_settings).seen120') is True)
    c.close()
    c, pg, S = phone(extra={'seen120': False, 'scriptV': 119})
    wait_for(pg, "!!document.querySelector('#wnScript')")
    t = pg.inner_text('#wnScript') if pg.locator('#wnScript').count() else ''
    check('…on a 1.19 script: the optional update card, for Siri, with Skip', 'Optional: update your sheet script' in t and 'Siri' in t and pg.locator('#wnScript [data-act=wnskip]').count() == 1, t)
    c.close()

    # 9. Settings → Siri
    def siri_screen(pg):
      pg.wait_for_timeout(500); pg.click('#app [data-act=settings]'); pg.wait_for_timeout(150)
      pg.click('.overlay [data-act=setsec][data-s=siri]'); pg.wait_for_timeout(200)
      return pg.inner_text('#layer')
    c, pg, S = phone()
    pg.wait_for_timeout(500); pg.click('#app [data-act=settings]'); pg.wait_for_timeout(150)
    check('Settings has a Siri row: Say “Hey Siri, Sterling”', 'Say “Hey Siri, Sterling”' in pg.inner_text('#layer'))
    pg.click('.overlay [data-act=setsec][data-s=siri]'); pg.wait_for_timeout(200)
    t = pg.inner_text('#layer'); pr = pg.inner_text('#siriPrompt') if pg.locator('#siriPrompt').count() else ''
    check('Settings → Siri: the four steps', all(x in t for x in ['Copy the shortcut description', 'Paste it into Shortcuts', 'Check the four actions', 'Try it', 'Always Allow']), t[:600])
    check('…the description, with the exact actions and fields', all(x in pr for x in ['Dictate Text', 'Get Contents of URL', 'Method: POST', 'Request Body: JSON', 'Key: wait', 'Key: said', 'Show Result', 'must not save anything itself']), pr)
    check('…the private link shortened on screen', 'AKfycb…/exec' in pr and 'TESTSHEET1234567890' not in pr, pr)
    pg.click('#siriCopy'); pg.wait_for_timeout(200)
    cp = pg.evaluate('window.__copied') or ''
    check('Copy description: the full text with the full link, and the button says Copied', SHEET in cp and 'Key: wait' in cp and 'Copied' in pg.inner_text('#siriCopy'), cp[:200])
    pg.click('#siriHand summary'); pg.click('[data-act=sirilink]'); pg.wait_for_timeout(200)
    check('Build it by hand: Copy my Siri link copies just the link', pg.evaluate('window.__copied') == SHEET)
    c.close()
    c, pg, S = phone(extra={'scriptV': 119})
    t = siri_screen(pg)
    check('…on a 1.19 script: "First, update your sheet script", no steps yet', 'First, update your sheet script' in t and pg.locator('#siriSteps').count() == 0, t[:300])
    c.close()
    c, pg, S = phone(extra={'sheetUrl': ''})
    t = siri_screen(pg)
    check('…without the Google Sheet copy: says Siri needs it', 'Siri needs your Google Sheet copy' in t and pg.locator('#siriSteps').count() == 0, t[:300])
    c.close()

    # 10. country packs: a Japan trip started before 1.20 (saved with no pack) uses the Japan words
    trip = {'id': 't_jp', 'name': 'Japan · Dec 2026', 'country': 'Japan', 'countryId': 'jp', 'currency': 'JPY', 'pack': None, 'start': time.strftime('%Y-%m-%d'), 'end': None, 'who': 'solo', 'place': None}
    c, pg, S = phone(extra={'trip': trip, 'trips': [trip]})
    pg.wait_for_timeout(600)
    pg.click('#app [data-act=capture][data-m=speak]'); pg.wait_for_timeout(200)
    for note, want in [('suica top up 3000', 'Travel'), ('ichiran 1200', 'Food'), ('lawson 450', 'Grocer'), ('teamlab 3800', 'Activities')]:
      pg.fill('#say', note); pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
      q = pg.inner_text('#quickPreview')
      check(f'Japan trip from before 1.20: "{note}" → {want}, in yen', want in q and '¥' in q, q[:200])
    c.close()

    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
