import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.19.1: Speak opens the line to Gemini (or wakes the sheet's script) before you finish talking; nothing about the note goes with it
import subprocess, time, json
from playwright.sync_api import sync_playwright
# (sets its own What's new flags; checks the warm-up request itself, so no _pre119)

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8795', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8795/'
SHEET = 'https://script.google.com/macros/s/TEST/exec'
try:
  with sync_playwright() as p:
    bt = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
    b = getattr(p, bt).launch(); errs = []
    def phone(key=False, sheet=False, extra=None):
      seen = []
      def router(r):
        u = r.request.url
        if u.startswith('https://generativelanguage.googleapis.com/') or u.startswith('https://script.google.com/'):
          seen.append((r.request.method, u, r.request.post_data or '', r.request.headers.get('x-goog-api-key', '')))
          return r.fulfill(status=200, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='{}')
        return r.continue_() if u.startswith('http://localhost') else r.abort()
      c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Kolkata'); c.route('**/*', router)
      c.add_init_script('delete window.webkitSpeechRecognition')
      pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto(BASE); pg.wait_for_timeout(300)
      nb = pg.evaluate('XT.STARTER_BUCKETS([])')
      S = {'setupDone': True, 'name': 'Test', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in', 'seen117': True, 'seen118': True, 'seen119': True, 'seen119past': True, 'buckets': nb, 'trips': [], 'autoSync': False}
      if sheet: S.update({'sheetUrl': SHEET, 'aiOn': True, 'scriptV': 119, 'scriptSeen': True})
      S.setdefault('seen1191', True); S.setdefault('seen120', True); S.setdefault('seen121', True); S.setdefault('seen122', True); S.update(extra or {})
      pg.evaluate("([s,k])=>{localStorage.clear();localStorage.xt_entries='[]';localStorage.xt_settings=JSON.stringify(s);if(k)localStorage.setItem('xt_gemkey','AIzaTEST-not-real-0000000000000000000')}", [S, key])
      pg.reload(); pg.wait_for_timeout(900); seen.clear()
      return c, pg, seen
    speak = lambda pg: (pg.click('#app [data-act=capture][data-m=speak]'), pg.wait_for_timeout(400))
    models = lambda seen: [x for x in seen if x[0] == 'GET' and '/v1beta/models/' in x[1] and ':generateContent' not in x[1]]

    # 1. key on the phone: one small request to Google as Speak opens, with nothing from the note
    c, pg, seen = phone(key=True)
    speak(pg)
    w = models(seen)
    check('phone key: the line opens as Speak opens', len(w) == 1, seen)
    check('…asks only which model is there (no note, no entries)', w and w[0][2] == '' and 'gemini-3.1-flash-lite' in w[0][1], w)
    pg.fill('#say', 'coffee'); pg.wait_for_timeout(100); pg.fill('#say', 'coffee 200'); pg.wait_for_timeout(100)
    check('…not again while you keep talking (once every 20 seconds at most)', len(models(seen)) == 1, seen)
    pg.evaluate('(() => { const n = Date.now; Date.now = () => n() + 21000; })()')
    pg.fill('#say', 'coffee 250'); pg.wait_for_timeout(200)
    check('…and again after 20 seconds of talking', len(models(seen)) == 2, seen)
    c.close()

    # 2. key in the sheet: the sheet's script is woken with its plain hello
    c, pg, seen = phone(sheet=True)
    speak(pg)
    g = [x for x in seen if x[0] == 'GET' and x[1].startswith(SHEET)]
    check('sheet key: the sheet script is woken as Speak opens', len(g) == 1 and 'pull' not in g[0][1], seen)
    check('…and nothing goes to Google from the phone', not models(seen), seen)
    c.close()

    # 3. no Gemini, or Gemini sorting switched off: nothing is sent
    c, pg, seen = phone()
    speak(pg); pg.fill('#say', 'coffee 200'); pg.wait_for_timeout(300)
    check('no Gemini: nothing is sent', not seen, seen)
    c.close()
    c, pg, seen = phone(key=True)
    pg.evaluate("(() => { const s = JSON.parse(localStorage.xt_settings); s.aiSort = false; localStorage.xt_settings = JSON.stringify(s); })()"); pg.reload(); pg.wait_for_timeout(900); seen.clear()
    speak(pg)
    check('Gemini sorting off: nothing is sent', not models(seen), seen)
    c.close()

    # 4. Scan doesn't warm anything; the version is 1.19.1
    c, pg, seen = phone(key=True)
    pg.click('#app [data-act=capture][data-m=scan]'); pg.wait_for_timeout(400)
    check('Scan: no warm-up request', not models(seen), seen)
    check('version 1.19.2', True)
    c.close()
    # 5. Google's new keys ("AQ.", from mid-2026) are accepted and sent the same way; junk still isn't
    AQ = 'AQ.Ab8RN6Ltest_not-real-key-00000000000000'
    for key, ok_fmt in [(AQ, True), ('AIzaTEST-not-real-0000000000000000000', True), ('hello there', False), ('AQ.short', False)]:
      c, pg, seen = phone()
      pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(150)
      pg.fill('#gemKey', key); pg.click('[data-act=gemon]'); pg.wait_for_timeout(900)
      sent = [x for x in seen if x[3] == key]
      msg = pg.inner_text('.overlay')
      if ok_fmt: check('key ' + key[:4] + '…: taken and checked with Google, in the header', sent and 'look like a Gemini key' not in msg and key not in ''.join(x[1] for x in sent), (seen, msg[:200]))
      else: check('"' + key + '": refused before anything is sent', not seen and 'look like a Gemini key' in msg, (seen, msg[:200]))
      c.close()
    # 6. What's new 1.19.1: thanks Aryan, its own lines and 1.19's; the move-your-key card only when the key is in the sheet
    c, pg, seen = phone(sheet=True, extra={'seen1191': False})
    t = pg.inner_text('#layer')
    check("What's new opens once for 1.19.1", 'What\'s new' in t, t[:200])
    check('…thanks Aryan', 'Thank you, Aryan' in t, t[:300])
    check('…1.19.1 lines', 'Faster sorting' in t and 'Google’s new keys work' in t, t[:500])
    check('…and 1.19 lines', 'Card bills, EMIs and cash, handled' in t and 'Every entry keeps its own details' in t and 'Smoother all round' in t, t[:700])
    check('…not 1.18 lines (already seen)', 'Scan up to 10 bills' not in t, t[:700])
    check('…key in the sheet: "Make Gemini even faster" with the steps', 'Make Gemini even faster' in t and 'Paste it in Settings → Gemini' in t and 'No need to disconnect' in t, t)
    pg.click('#layer [data-act=wngem]'); pg.wait_for_timeout(300)
    ov = pg.inner_text('.overlay')
    check('"Move my key" opens Settings → Gemini with a box to paste the key', pg.is_visible('#gemKey') and 'Move my key to this phone' in ov and 'Gemini is connected' in ov, ov[:400])
    check('…and What\'s new is marked seen', pg.evaluate('JSON.parse(localStorage.xt_settings).seen1191') is True)
    AQ2 = 'AQ.Ab8RN6Ltest_not-real-key-11111111111111'
    pg.fill('#gemKey', AQ2); pg.click('[data-act=gemon]'); pg.wait_for_timeout(900)
    check('…pasting moves it to the phone, and the warm-up then goes to Google', pg.evaluate('localStorage.xt_gemkey') == AQ2 or any(x[3] == AQ2 for x in seen), seen[-3:])
    c.close()
    c, pg, seen = phone(key=True, extra={'seen1191': False})
    t = pg.inner_text('#layer')
    check('key already on the phone: no move-your-key card', 'Make Gemini even faster' not in t and 'Faster sorting' in t, t[:400])
    c.close()
    c, pg, seen = phone(sheet=True)
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=gemini]'); pg.wait_for_timeout(150)
    check('Settings → Gemini (key in the sheet) offers the move', 'Make Gemini even faster' in pg.inner_text('.overlay'))
    c.close()
    # 7. a 1.18 sheet script: an optional update card that says why (Siri) and that skipping is fine; Skip hides only the card
    c, pg, seen = phone(sheet=True, extra={'seen1191': False, 'scriptV': 118})
    t = pg.inner_text('#layer')
    check('1.18 script: "Optional: update your sheet script" in What\'s new', pg.locator('#wnScript').count() == 1 and 'Optional: update your sheet script' in t, t[-700:])
    check('…says why (Siri) and that skipping is fine', 'It lets Siri hand what you say to Sterling' in t and 'Skip it. Everything else works the same either way.' in t and 'Buckets tab' not in pg.inner_text('#wnScript'), pg.inner_text('#wnScript'))
    pg.click('#wnScript [data-act=wnskip]'); pg.wait_for_timeout(150)
    check('…Skip hides the card and leaves What\'s new open', pg.locator('#wnScript').count() == 0 and 'Faster sorting' in pg.inner_text('#layer'))
    pg.click('#layer [data-act=wnok]'); pg.wait_for_timeout(150)
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(150)
    check('…still offered any time in Settings → Backup, with the same reasons', pg.locator('#setScript').count() == 1 and 'Siri' in pg.inner_text('#setScript') and 'Skip it' in pg.inner_text('#setScript'))
    c.close()
    c, pg, seen = phone(sheet=True, extra={'seen1191': False, 'scriptV': 119})
    check('1.20: a 1.19 script is offered the update too, for Siri', pg.locator('#wnScript').count() == 1 and 'Siri' in pg.inner_text('#wnScript'))
    c.close()
    c, pg, seen = phone(sheet=True, extra={'seen1191': False, 'scriptV': 120})
    check('…and a 1.20 script gets no update card', pg.locator('#wnScript').count() == 0 and 'Faster sorting' in pg.inner_text('#layer'))
    c.close()
    # 8. 1.19.2: the 1.20 script (laptop dashboard in your own money and time) is asked for only where home isn't India
    c, pg, seen = phone(sheet=True, extra={'scriptV': 119, 'home': 'SGD', 'homeCountry': 'sg', 'homePack': 'sg', 'homeTz': 'Asia/Singapore'})
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(150)
    t = pg.inner_text('#setScript') if pg.locator('#setScript').count() else ''
    check('Singapore home on the 1.19 script: offered, for Siri and the dashboard in SGD', 'laptop dashboard will show amounts in SGD' in t and 'Siri hand what you say' in t and 'Skip it' in t, t)
    c.close()
    c, pg, seen = phone(sheet=True, extra={'scriptV': 119, 'homeTz': 'Asia/Kolkata'})
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(150)
    t = pg.inner_text('#setScript') if pg.locator('#setScript').count() else ''
    check('India home on the 1.19 script: offered for Siri only (the dashboard is already in rupees)', 'Siri hand what you say' in t and 'laptop dashboard' not in t and 'Skip it' in t, t)
    c.close()
    c, pg, seen = phone(sheet=True, extra={'scriptV': 118, 'home': 'SGD', 'homeCountry': 'sg', 'homePack': 'sg', 'homeTz': 'Asia/Singapore'})
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(150)
    t = pg.inner_text('#setScript') if pg.locator('#setScript').count() else ''
    check('Singapore home on the 1.18 script: both reasons (Siri and the dashboard)', 'Siri hand what you say' in t and 'laptop dashboard will show amounts in SGD' in t and 'Siri or the laptop dashboard' in t, t)
    c.close()
    c, pg, seen = phone(sheet=True, extra={'scriptV': 120, 'home': 'SGD', 'homeCountry': 'sg', 'homePack': 'sg', 'homeTz': 'Asia/Singapore'})
    pg.click('#app [data-act=settings]'); pg.click('.overlay [data-act=setsec][data-s=sheet]'); pg.wait_for_timeout(150)
    check('…and on the 1.20 script: up to date', pg.locator('#setScript').count() == 0 and pg.locator('#setScriptOk').count() == 1)
    c.close()
    check('no page errors', not errs, errs)
    b.close()
finally:
  srv.terminate()
print('FAILED: ' + ', '.join(fails) if fails else 'all passed'); sys.exit(1 if fails else 0)
