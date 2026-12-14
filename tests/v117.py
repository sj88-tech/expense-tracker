import os, sys
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding='utf-8')
# 1.17: one Travel bucket (and moving older phones over), trips with who went, splits, settling up, Stats bucket screens,
# bucket icons, undo where you deleted, smoother bucket delete, Splitwise import.
import subprocess, time, json
from playwright.sync_api import sync_playwright

import _pre119  # 1.19: What's new and the past-entries card already seen

fails = []
def check(name, ok, extra=''):
  print(('ok  ' if ok else 'FAIL'), name, ('' if ok else extra))
  if not ok: fails.append(name)

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '-d', APP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
BASE = 'http://localhost:8766/'
URL = 'https://script.google.com/macros/s/TEST117/exec'
sheet = {'rows': {}, 'ctx': None, 'buckets': None}
def sheet_route(route):
  req = route.request; H = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
  if req.method == 'POST':
    body = json.loads(req.post_data)
    for o in body.get('ops', []):
      if o['op'] == 'upsert': sheet['rows'][o['id']] = json.loads(o['row'][-1])
      elif o['op'] == 'delete': sheet['rows'].pop(o['id'], None)
    if body.get('ctx'):
      c = dict(body['ctx'])
      if c.get('buckets'): sheet['buckets'] = c.pop('buckets')
      sheet['ctx'] = c
    return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'applied': len(body.get('ops', []))}))
  if 'pull=1' in req.url:
    return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'entries': list(sheet['rows'].values()), 'buckets': sheet['buckets'], 'ctx': sheet['ctx'], 'ai': False}))
  return route.fulfill(status=200, headers=H, body=json.dumps({'ok': True, 'app': 'sterling'}))
def router(r):
  u = r.request.url
  if u.startswith('https://script.google.com/'): return sheet_route(r)
  return r.continue_() if u.startswith('http://localhost') else r.abort()

def E(i, date, t, a, b, s, title, **k):
  d = {'id': i, 'date': date, 'type': t, 'amount': a, 'currency': 'INR', 'bucket': b, 'sub': s, 'title': title, 'createdAt': 1700000000000}; d.update(k); return d
SEED = "([e,s])=>{localStorage.clear();localStorage.xt_entries=JSON.stringify(e);localStorage.xt_settings=JSON.stringify(s)}"
OLD = None  # filled from the page: the pre-1.17 default buckets
J = lambda pg, js: pg.evaluate(js)

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    def phone(w=390):
      c = b.new_context(viewport={'width': w, 'height': 844}); c.route('**/*', router)
      c.add_init_script("delete window.webkitSpeechRecognition")
      pg = c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); return c, pg, errs
    def seed(pg, ents, st):
      pg.goto(BASE); pg.wait_for_timeout(300); pg.evaluate(SEED, [ents, st]); pg.reload(); pg.wait_for_timeout(900)
    ST = lambda **k: dict({'setupDone': True, 'name': 'Asha', 'home': 'INR', 'homeCountry': 'in', 'homePack': 'in'}, **k)

    # ================= moving an older phone to one Travel bucket =================
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300)
    OLD = pg.evaluate("JSON.parse(JSON.stringify(XT.DEFAULT_BUCKETS))")
    olds = [dict(x, label='Family Travel') if x['id'] == 'famtravel' else x for x in OLD if x['id'] not in ('mommed', 'dadmed')]
    ents = [E('f1', '2026-10-12', 'expense', 6000, 'famtravel', 'Flight', 'Flights to Kochi'),
            E('f2', '2026-10-13', 'expense', 9000, 'famtravel', 'Accommodation', 'Kerala homestay'),
            E('f3', '2026-10-14', 'expense', 700, 'famtravel', 'Cab', 'Cab to Munnar'),
            E('p1', '2026-12-01', 'expense', 1700, 'personal', 'Travel', 'Narita Express', trip='t_jp'),
            E('p2', '2026-12-02', 'expense', 2200, 'personal', 'Food', 'Ramen', trip='t_jp'),
            E('p3', '2026-11-20', 'expense', 6500, 'personal', 'Travel', 'Flight to Goa'),
            E('p4', '2026-11-21', 'expense', 250, 'personal', 'Travel', 'Uber to office'),
            E('p5', '2026-11-22', 'expense', 450, 'personal', 'Food', 'Swiggy'),
            E('h1', '2026-11-23', 'expense', 2400, 'household', 'Grocery', 'DMart')]
    seed(pg, ents, ST(buckets=olds, budgets={'famtravel': 10000, 'personal': 20000}, trips=[{'id': 't_jp', 'name': 'Japan · Dec 2026', 'country': 'Japan', 'currency': 'JPY', 'start': '2026-12-01', 'end': '2026-12-06'}],
                       redirects={'mommed': 'family'}, corrections=[{'t': 'ola to airport', 'b': 'famtravel', 's': 'Cab'}]))
    pg.evaluate("localStorage.xt_learn=JSON.stringify({munnar:{bucket:'famtravel',sub:'Cab',at:1},andheri:{bucket:'personal',sub:'Travel',at:2}})"); pg.reload(); pg.wait_for_timeout(1000)
    txt = pg.inner_text('#layer')
    check("What's new opens by itself on an older phone", "What's new" in txt and 'Update my buckets' in txt, txt[:200])
    check('it says what would change', 'Family Travel becomes Travel' in txt and '3 entries move with it' in txt and 'Trip spending from Personal' in txt and '2 entries move to Travel' in txt and 'Flights, stays and visas from Personal' in txt and 'Personal · Travel is renamed Commute' in txt, txt)
    before_total = J(pg, "__ledger.entries.reduce((s,e)=>s+(e.type==='expense'?e.amount:0),0)")
    pg.click('[data-act=wnmove]'); pg.wait_for_timeout(300)
    got = {e['id']: (e['bucket'], e['sub']) for e in J(pg, "__ledger.entries")}
    check('Fam Travel entries move with sub-buckets renamed', got['f1'] == ('travel', 'Flights') and got['f2'] == ('travel', 'Stay') and got['f3'] == ('travel', 'Cabs & trains'), got)
    check('trip spending in Personal moves to Travel', got['p1'] == ('travel', 'Cabs & trains') and got['p2'] == ('travel', 'Food'), got)
    check('a flight in Personal · Travel moves, a cab to office becomes Commute', got['p3'] == ('travel', 'Flights') and got['p4'] == ('personal', 'Commute'), got)
    check('everything else untouched', got['p5'] == ('personal', 'Food') and got['h1'] == ('household', 'Grocery'), got)
    check('total spend unchanged', abs(J(pg, "__ledger.entries.reduce((s,e)=>s+(e.type==='expense'?e.amount:0),0)") - before_total) < 0.01)
    bk = J(pg, "JSON.parse(localStorage.xt_settings)")
    ids = [x['id'] for x in bk['buckets']]
    check('buckets: Travel replaces Family Travel in the same place', 'famtravel' not in ids and ids.index('travel') == 1, ids)
    per = [x for x in bk['buckets'] if x['id'] == 'personal'][0]
    check('Personal has Commute instead of Travel', 'Commute' in per['subs'] and 'Travel' not in per['subs'] and per['aliases'].get('Travel') == 'Commute', per)
    check('budget moved to Travel', bk['budgets'].get('travel') == 10000 and 'famtravel' not in bk['budgets'] and bk['budgets']['personal'] == 20000, bk['budgets'])
    check('redirects: Fam Travel now points to Travel', bk['redirects'].get('famtravel') == 'travel' and bk['redirects'].get('mommed') == 'family', bk['redirects'])
    lr = J(pg, "JSON.parse(localStorage.xt_learn)")
    check('learned words follow', lr['munnar'] == {'bucket': 'travel', 'sub': 'Cabs & trains', 'at': 1} and lr['andheri']['sub'] == 'Commute', lr)
    check('corrections follow', bk['corrections'][0]['b'] == 'travel' and bk['corrections'][0]['s'] == 'Cabs & trains', bk['corrections'])
    check('seen, and not shown again', bk.get('seen117') is True and bk.get('travel117') == 'moved')
    pg.reload(); pg.wait_for_timeout(900); check("What's new doesn't come back", pg.inner_text('#layer').strip() == '')
    # new words now land in Travel / Commute
    def say(pg, text):
      return J(pg, f"XT.parseText({json.dumps(text)}, {{people:[],incomeSources:['Salary'],learn:{{}}}})")
    d = say(pg, 'hotel in goa 4000'); check('after moving: a hotel goes to Travel · Stay', (d['bucket'], d['sub']) == ('travel', 'Stay'), d)
    d = say(pg, 'uber 200'); check('after moving: an uber goes to Personal · Commute', (d['bucket'], d['sub']) == ('personal', 'Commute'), d)
    # Settings offers going back; going back restores everything
    pg.evaluate("document.querySelector('#app [data-act=settings]').click()"); pg.wait_for_timeout(150)
    pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(150)
    check('Settings → Buckets offers going back', pg.locator('[data-act=travelundo]').count() == 1)
    # something logged in Travel after the move, and one moved entry edited by hand: both handled
    J(pg, "(()=>{const e=__ledger.entries.find(x=>x.id==='f2'); e.sub='Misc'; __ledger.entries.push({id:'n1',date:'2026-12-10',type:'expense',amount:500,currency:'INR',bucket:'travel',sub:'Food',title:'Cafe',createdAt:Date.now()}); localStorage.xt_entries=JSON.stringify(__ledger.entries)})()")
    pg.click('[data-act=travelundo]'); pg.wait_for_timeout(150); pg.click('[data-act=travelundo2]'); pg.wait_for_timeout(300)
    got = {e['id']: (e['bucket'], e['sub']) for e in J(pg, "__ledger.entries")}
    bk = J(pg, "JSON.parse(localStorage.xt_settings)")
    check('going back: moved entries return', got['f1'] == ('famtravel', 'Flight') and got['p1'] == ('personal', 'Travel') and got['p4'] == ('personal', 'Travel') and got['p3'] == ('personal', 'Travel'), got)
    check('going back: an entry you changed is not overwritten, and new Travel entries land in an old bucket', got['f2'][0] != 'famtravel' or got['f2'][1] == 'Misc', got)
    check('going back: nothing left in a bucket that no longer exists', all(v[0] in [x['id'] for x in bk['buckets']] for v in got.values()), got)
    check('going back: buckets and budgets restored', 'famtravel' in [x['id'] for x in bk['buckets']] and 'travel' not in [x['id'] for x in bk['buckets']] and bk['budgets'].get('famtravel') == 10000, bk['budgets'])
    check('going back: Settings now offers switching again', pg.locator('[data-act=travelmove]').count() == 1)
    check('no page errors (moving)', not errs, errs); c.close()

    # ================= "Keep them as they are" =================
    c, pg, errs = phone()
    seed(pg, ents, ST(buckets=olds))
    pg.click('[data-act=wnkeep]'); pg.wait_for_timeout(200)
    bk = J(pg, "JSON.parse(localStorage.xt_settings)")
    check('keep: nothing moves', [e['bucket'] for e in J(pg, "__ledger.entries")] == [e['bucket'] for e in ents] and 'famtravel' in [x['id'] for x in bk['buckets']])
    d = J(pg, "XT.parseText('flight to goa 6500',{people:[],incomeSources:['Salary'],learn:{}})")
    check('keep: words sort exactly as before', (d['bucket'], d['sub']) == ('personal', 'Travel'), d)
    pg.reload(); pg.wait_for_timeout(900); check("keep: What's new doesn't come back", pg.inner_text('#layer').strip() == '')
    check('no page errors (keep)', not errs, errs); c.close()

    # ================= a phone already on Travel just sees what's new =================
    c, pg, errs = phone()
    nb = pg.evaluate("XT.STARTER_BUCKETS([])") if False else None
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS(['Mom'])")
    seed(pg, [E('x1', '2026-12-01', 'expense', 100, 'personal', 'Food', 'Tea')], ST(buckets=nb))
    txt = pg.inner_text('#layer')
    check("already on Travel: What's new without the bucket question", "What's new" in txt and 'Got it' in txt and 'Update my buckets' not in txt, txt[:300])
    pg.click('[data-act=wnok]'); pg.wait_for_timeout(150); check('Got it closes it', pg.inner_text('#layer').strip() == '')
    check('no page errors (already)', not errs, errs); c.close()

    # ================= a brand-new phone: setup gives the new set, no What's new =================
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(700)
    check('new phone: setup, not What\'s new', "What's new" not in pg.inner_text('body'))
    starter = pg.evaluate("XT.STARTER_BUCKETS([])")
    check('starter set: Travel, no Fam Travel, Personal has Commute', [x['id'] for x in starter][:2] == ['personal', 'travel'] and 'famtravel' not in [x['id'] for x in starter] and 'Commute' in starter[0]['subs'], [x['id'] for x in starter])
    starter2 = pg.evaluate("XT.STARTER_BUCKETS(['Mom'])")
    check('starter set with family: Family bucket, still one Travel', 'family' in [x['id'] for x in starter2] and [x['id'] for x in starter2].count('travel') == 1 and 'famtravel' not in [x['id'] for x in starter2])
    check('no page errors (new phone)', not errs, errs); c.close()

    # ================= trips: who's going, the group, splits, settling up =================
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    seed(pg, [E('k1', '2026-10-02', 'expense', 500, 'personal', 'Food', 'Tea'),
              E('m1', '2026-09-10', 'lent', 640, 'loans', None, 'Split: Cafe', person='Rahul', trip='t_old'),
              E('m2', '2026-09-10', 'lent', 300, 'loans', None, 'Lent', person='Meera')],
         ST(buckets=nb, seen117=True, seen118=True, trips=[{'id': 't_old', 'name': 'Manali · Sep 2026', 'country': 'India', 'place': 'Manali', 'currency': 'INR', 'start': '2026-09-08', 'end': '2026-09-12', 'who': 'friends', 'group': ['Rahul', 'Priya']}]))
    pg.click('#app [data-act=trip]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check('start form: your own country is offered (trips at home)', pg.locator('[data-act=tripc][data-c=in]').count() == 1, txt[:300])
    pg.click('[data-act=tripc][data-c=in]'); pg.fill('#tripPlace', 'goa'); pg.click('[data-act=tripw][data-w=f]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#layer')
    check('Friends shows who\'s in the group, add-a-name first', "Who's in the group?" in txt and pg.locator('#gpName').count() == 1, txt[-500:])
    check('place typed before picking Friends is kept', pg.input_value('#tripPlace') == 'goa')
    check('suggestions from your people, most trips together first', txt.index('Rahul') < txt.index('Meera') and '1 trip' in txt, txt[-400:])
    pg.click('[data-act=gptoggle][data-v=Rahul]'); pg.wait_for_timeout(80)
    pg.fill('#gpName', 'priya'); pg.click('[data-act=gpadd]'); pg.wait_for_timeout(80)
    txt = pg.inner_text('#layer')
    check('same name: asks if it is the same person, with trips together', 'You already have Priya: 1 trip together (Manali). Same person?' in txt, txt[-600:])
    pg.click('[data-act=gpsame]'); pg.wait_for_timeout(80)
    pg.fill('#gpName', 'Rahul'); pg.click('[data-act=gpadd]'); pg.wait_for_timeout(80)
    check('a name already in the group is not added twice', J(pg, "1") == 1 and pg.inner_text('#layer').count('Rahul ✕') == 1)
    pg.fill('#gpName', 'meera'); pg.click('[data-act=gpadd]'); pg.click('[data-act=gpother]'); pg.wait_for_timeout(80)
    pg.fill('#gpName2', 'Meera'); pg.click('[data-act=gpadd2]'); pg.wait_for_timeout(80)
    check('someone else: a name that is taken is refused', 'Meera ✕' not in pg.inner_text('#layer'))
    pg.fill('#gpName2', 'Meera K.'); pg.click('[data-act=gpadd2]'); pg.wait_for_timeout(80)
    pg.fill('#gpName', 'anu'); pg.keyboard.press('Enter'); pg.wait_for_timeout(80)
    txt = pg.inner_text('#layer')
    check('new names and Meera K. are in the group', all(x in txt for x in ['Rahul ✕', 'Priya ✕', 'Meera K. ✕', 'Anu ✕']), txt[-500:])
    pg.click('[data-act=gptoggle][data-v="Meera K."]'); pg.wait_for_timeout(80)
    pg.click('[data-act=tripstart]'); pg.wait_for_timeout(300)
    t = J(pg, "JSON.parse(localStorage.xt_settings).trip")
    check('trip saved with place, who and group', t['place'] == 'Goa' and t['who'] == 'friends' and t['group'] == ['Rahul', 'Priya', 'Anu'] and t['currency'] == 'INR' and t['name'].startswith('Goa ·'), t)
    check('home shows the trip by place', 'Goa · day 1' in pg.inner_text('#app'))
    def say(text, save=True):
      if not pg.is_visible('#say'): pg.click('#app [data-act=capture][data-m=speak]')
      pg.fill('#say', ''); pg.fill('#say', text); pg.wait_for_timeout(900)
      if save: pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    def tripents(): return [e for e in J(pg, "__ledger.entries") if e.get('trip') == t['id']]
    say('dinner 4000 split 4 ways')
    es = tripents(); ex = [e for e in es if e['type'] == 'expense']; ln = [e for e in es if e['type'] == 'lent']
    check('split 4 ways with a group of 3: your share is the expense', len(ex) == 1 and ex[0]['amount'] == 1000 and ex[0]['splitTotal'] == 4000 and ex[0]['splitN'] == 4 and ex[0]['bucket'] == 'travel' and ex[0]['sub'] == 'Food', ex)
    check('…and each of the 3 owes you 1,000, on this trip', sorted(e['person'] for e in ln) == ['Anu', 'Priya', 'Rahul'] and all(e['amount'] == 1000 and e['group'] == ex[0]['group'] for e in ln), ln)
    say('Rahul paid 1000 for the cab, split 3 ways')
    es = tripents(); cab = [e for e in es if e['type'] == 'expense' and e.get('paidBy') == 'Rahul']; bw = [e for e in es if e['type'] == 'borrowed']
    check('someone else paid: only your share counts (333.33)', len(cab) == 1 and cab[0]['amount'] == 333.33 and cab[0]['sub'] == 'Cabs & trains', cab)
    check('…and you owe Rahul 333.33', len(bw) == 1 and bw[0]['person'] == 'Rahul' and bw[0]['amount'] == 333.33, bw)
    say('lunch 900 split', save=False)
    txt = pg.inner_text('#layer')
    check('"split" alone on a group trip means everyone: 4 ways', 'Your share ₹225' in txt and 'Rahul owes you ₹225' in txt, txt[:400])
    pg.click('[data-act=quickedit]') if False else None
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    say('taxi 1000 split 3 ways', save=False)
    txt = pg.inner_text('#layer')
    check('split 3 ways with a group of 3: asks which 2', 'Pick 2 more people who owe you' in txt, txt[:600])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(200)
    check('…and won\'t save until you pick', len([e for e in tripents() if e.get('title', '').lower().startswith('taxi')]) == 0)
    pg.click('#quickPreview [data-act=spname][data-v=Priya]'); pg.click('#quickPreview [data-act=spname][data-v=Anu]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#layer')
    check('picked 2: shows who owes what, with paise', 'Priya owes you ₹333.33' in txt and 'Anu owes you ₹333.33' in txt and 'Your share ₹333.34' in txt, txt[:500])
    pg.click('[data-act=quicksave]'); pg.wait_for_timeout(300)
    taxi = [e for e in tripents() if e.get('splitN') == 3 and e['type'] == 'expense' and not e.get('paidBy')]
    tl = [e for e in tripents() if taxi and e.get('group') == taxi[0]['group'] and e['type'] == 'lent']
    check('everything adds up to the bill exactly', len(taxi) == 1 and round(taxi[0]['amount'] + sum(x['amount'] for x in tl), 2) == 1000 and taxi[0]['amount'] == 333.34, [taxi, tl])
    # trip screen
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(100)
    pg.click('#app [data-act=trip]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    spend = round(1000 + 333.33 + 225 + 333.34, 2)
    check('trip screen: your share total', '₹1,892' in txt, txt[:300])
    check('trip screen: Spent on, by Travel sub-bucket', 'Spent on' in txt and 'Food' in txt and 'Cabs & trains' in txt)
    check('trip screen: Settle up shows each person', 'Settle up' in txt and 'Rahul owes you' in txt and '₹891.67' in txt, txt)
    # Rahul: 1000 + 225 - 333.33 = 891.67 ; Priya: 1000+225+333.33 = 1558.33 ; Anu same
    check('trip screen: Priya and Anu owe 1,558.33', txt.count('₹1,558.33') == 2, txt)
    pg.click('#layer [data-act=tripkind][data-k=Food]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#layer')
    check('tap a kind: only those expenses', 'Dinner' in txt and 'Taxi' not in txt and 'Show all' in txt, txt[-600:])
    pg.click('#layer [data-act=tripkind][data-k=""]'); pg.wait_for_timeout(100)
    pg.click('#layer [data-act=settle][data-p=Priya]'); pg.wait_for_timeout(150)
    txt = pg.inner_text('#pickerSheet')
    check('Settle asks first, and says it moves no money', 'Settle up with Priya' in txt and 'Priya paid me ₹1,558.33' in txt and "doesn't move any money" in txt, txt)
    pg.fill('#settleAmt', '2000'); pg.click('[data-act=settledo][data-v=part]'); pg.wait_for_timeout(150)
    check('paying more than owed is refused', pg.locator('#pickerSheet').count() == 1 and 'more than' in pg.inner_text('#pickerSheet .errline'))  # 1.17.2: said on the field
    pg.fill('#settleAmt', '558.33'); pg.click('[data-act=settledo][data-v=part]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check('part paid: Priya now owes 1,000, and the payment shows', 'Priya owes you' in txt and '₹1,000' in txt and '✓ Priya paid you ₹558.33' in txt, txt)
    pg.click('#layer [data-act=settle][data-p=Priya]'); pg.click('[data-act=settledo][data-v=all]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check('settled in full: Priya is off the list', 'Priya owes you' not in txt and '✓ Priya paid you ₹1,000' in txt, txt)
    pg.click('[data-act=undo]'); pg.wait_for_timeout(200)
    check('Undo brings Priya\'s 1,000 back', 'Priya owes you' in pg.inner_text('#layer'))
    # person screen: every expense behind the total, by trip
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(100)
    pg.click('#tabs [data-act=tab][data-v=people]'); pg.wait_for_timeout(150)
    pg.click('#app [data-act=person][data-k=rahul]'); pg.wait_for_timeout(150)
    txt = pg.inner_text('#layer')
    check('person: grouped by trip, with the expense behind each amount', '✈ GOA' in txt.upper() and 'Dinner' in txt and '+₹1,000' in txt and '−₹333.33' in txt and 'Rahul paid ₹1,000' in txt and '4 ways' in txt, txt)
    check('person: other trips too (Manali), and Settle per trip', 'MANALI' in txt.upper() and pg.locator('#layer [data-act=settle]').count() == 2, txt)
    check('person: overall = 891.67 + 640', '₹1,531.67' in txt, txt[:200])
    # edit the dinner from the person screen: 4 ways -> 5000 total; the owed amounts follow
    pg.click('#layer .item:has-text("Dinner")'); pg.wait_for_timeout(200)
    check('editing a split shows the full bill and the split', pg.input_value('#f_amt') == '4000' and 'Split equally' in pg.inner_text('#layer'))
    pg.fill('#f_amt', '5000'); pg.click('[data-act=save]'); pg.wait_for_timeout(300)
    check('after saving you are back on the person screen', 'Rahul' in pg.inner_text('#layer h1'))
    din = [e for e in tripents() if e.get('title') == 'Dinner']
    dl = [e for e in tripents() if din and e.get('group') == din[0]['group'] and e['type'] == 'lent']
    check('edited split: share 1,250 and each owes 1,250 (old ones replaced)', len(din) == 1 and din[0]['amount'] == 1250 and len(dl) == 3 and all(x['amount'] == 1250 for x in dl), [din, dl])
    # delete the cab Rahul paid: your share and what you owe go together, with Undo in place
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(100)
    cabid = cab[0]['id']
    pg.click('#tabs [data-act=tab][data-v=activity]'); pg.wait_for_timeout(150)
    pg.evaluate(f"document.querySelector('[data-act=swdel][data-id=\"{cabid}\"]').click()"); pg.wait_for_timeout(150)
    check('delete a split: its "you owe" goes too', not [e for e in tripents() if e.get('group') == cab[0]['group']])
    us = pg.locator('#app .undoC')
    check('Undo strip sits in the list, not a toast', us.count() == 1 and 'deleted' in us.inner_text() and not pg.is_visible('#toast'))
    pg.click('#app .undoC [data-act=undo]'); pg.wait_for_timeout(150)
    check('Undo puts both back', len([e for e in tripents() if e.get('group') == cab[0]['group']]) == 2)
    pg.evaluate(f"document.querySelector('[data-act=swdel][data-id=\"{cabid}\"]').click()"); pg.wait_for_timeout(3300)
    check('the strip goes away after 3 seconds', pg.locator('.undoC').count() == 0)
    # end the trip: group and who are kept
    pg.click('#tabs [data-act=tab][data-v=home]'); pg.wait_for_timeout(100); pg.click('#app [data-act=tripend]')
    pg.wait_for_timeout(200)
    tr = J(pg, "JSON.parse(localStorage.xt_settings).trips")
    g = [x for x in tr if x['id'] == t['id']]
    check('ended trip keeps place, who and group', g and g[0]['who'] == 'friends' and g[0]['group'] == ['Rahul', 'Priya', 'Anu'] and g[0]['place'] == 'Goa', g)
    check('no page errors (trips)', not errs, errs); c.close()

    # ================= Splitwise import =================
    import tempfile
    CSV = '''Date,Description,Category,Cost,Currency,Asha R.,Rahul M.,Priya K.

2026-09-08,Cafe 1947 lunch,Dining out,1920.00,INR,1280.00,-640.00,-640.00
2026-09-08,Hotel Snow Valley,Hotel,9000.00,INR,-3000.00,6000.00,-3000.00
2026-09-09,Taxi to Solang,Taxi,1500.00,INR,1000.00,-500.00,-500.00
2026-09-10,Paragliding,Sports,6000.00,INR,-2000.00,-2000.00,4000.00
2026-09-10,"Dinner, Johnson's",Dining out,2400.00,INR,1600.00,-800.00,-800.00
2026-09-11,Rahul M. paid Asha R.,Payment,500.00,INR,-500.00,500.00,0.00
2026-09-11,Snacks,General,300.00,INR,0.00,150.00,-150.00

2026-09-12,Total balance, , ,INR,-1620.00,2710.00,-1090.00
'''
    tmp = tempfile.mkdtemp(); good = os.path.join(tmp, 'manali.csv'); open(good, 'w', encoding='utf-8').write(CSV)
    badtot = os.path.join(tmp, 'bad.csv'); open(badtot, 'w', encoding='utf-8').write(CSV.replace('-1620.00,2710.00', '-1600.00,2690.00'))
    junk = os.path.join(tmp, 'junk.csv'); open(junk, 'w', encoding='utf-8').write('Name,Amount\nRahul,200\n')
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    seed(pg, [E('c1', '2026-09-08', 'expense', 640, 'personal', 'Food', 'Cafe 1947 lunch', trip='t_man'), E('o1', '2026-09-09', 'expense', 900, 'personal', 'Shopping', 'Shawl')],
         ST(buckets=nb, seen117=True, seen118=True, trips=[{'id': 't_man', 'name': 'Manali · Sep 2026', 'country': 'India', 'place': 'Manali', 'currency': 'INR', 'start': '2026-09-07', 'end': '2026-09-12', 'who': 'friends', 'group': ['Rahul', 'Priya']}]))
    pg.click('#tabs [data-act=tab][data-v=stats]'); pg.wait_for_timeout(150)
    pg.click('#app [data-act=tripopen][data-id=t_man]'); pg.wait_for_timeout(150)
    pg.click('#layer [data-act=swopen]'); pg.wait_for_timeout(150)
    check('Splitwise step 1: how to export', 'Export as spreadsheet' in pg.inner_text('#layer') and '1/4' in pg.inner_text('#layer'))
    pg.set_input_files('#swFile', junk); pg.wait_for_timeout(200)
    check('a file that isn\'t a Splitwise export is refused, with what it should look like', "doesn't look like a Splitwise export" in pg.inner_text('#layer'))
    pg.set_input_files('#swFile', good); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check('step 2: which one is you, from the file', 'Which one is you?' in txt and 'Rahul M.' in txt and 'Priya K.' in txt, txt)
    pg.click('[data-act=swme][data-j="0"]'); pg.wait_for_timeout(150)
    check('step 3: Rahul M. and Priya K. matched to your Rahul and Priya', pg.input_value('[data-swmap="1"]') == 'Rahul' and pg.input_value('[data-swmap="2"]') == 'Priya')
    pg.click('[data-act=swcheck]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check('check: 5 expenses, 1 payment, your share 6,940', '5 expenses · 1 payment' in txt and '₹6,940' in txt, txt[:500])
    check('check: matches Splitwise (you owe 1,620)', '✓ Matches Splitwise' in txt and 'you owe ₹1,620' in txt, txt)
    check('check: after importing, you owe Rahul 1,560 and Priya 60', 'You owe Rahul' in txt and '₹1,560' in txt and 'You owe Priya' in txt and '₹60' in txt, txt)
    check('check: the lunch you logged yourself is found and linked', 'already in sterling' in txt.lower() and 'Cafe 1947 lunch' in txt, txt)
    check('check: kinds from Splitwise categories', all(k in txt for k in ['Food', 'Stay', 'Cabs & trains', 'Activities & experiences']), txt)
    check('check: a comma inside a quoted description is read right', 'skipped' not in txt.lower() or '1 row where nobody' in txt, txt[-400:])
    pg.click('[data-act=swdo]'); pg.wait_for_timeout(300)
    es = J(pg, "__ledger.entries")
    man = [e for e in es if e.get('trip') == 't_man']
    exp = sorted([(e['title'], e['amount'], e['sub']) for e in man if e['type'] == 'expense'])
    check('imported: your shares as Travel expenses', exp == sorted([('Cafe 1947 lunch', 640, 'Food'), ('Hotel Snow Valley', 3000, 'Stay'), ('Taxi to Solang', 500, 'Cabs & trains'), ('Paragliding', 2000, 'Activities & experiences'), ("Dinner, Johnson's", 800, 'Food')]), exp)
    check('imported: the lunch was linked, not added twice', len([e for e in es if e['title'] == 'Cafe 1947 lunch']) == 1 and [e for e in es if e['id'] == 'c1'][0]['splitTotal'] == 1920)
    check('imported: the hotel shows Rahul paid', [e for e in man if e['title'] == 'Hotel Snow Valley'][0].get('paidBy') == 'Rahul')
    txt = pg.inner_text('#layer')
    check('trip screen after import: you owe Rahul 1,560 and Priya 60', 'You owe Rahul' in txt and '₹1,560' in txt and 'You owe Priya' in txt and '₹60' in txt, txt[:900])
    check('Rahul\'s payment shows as settled', '✓ Rahul paid you ₹500' in txt, txt)
    tot = round(sum(e['amount'] for e in es if e['type'] == 'expense'), 2)
    check('total spend = your shares + the shawl', tot == 6940 + 900, tot)
    # importing the same file again adds nothing
    pg.click('#layer [data-act=swopen]'); pg.set_input_files('#swFile', good); pg.wait_for_timeout(200); pg.click('[data-act=swme][data-j="0"]'); pg.click('[data-act=swcheck]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check('the same file again: nothing new, 6 already imported', '6 already imported' in txt and 'Nothing new to import' in txt, txt[:400])
    pg.click('[data-act=swclose]'); pg.wait_for_timeout(150)
    # Undo the import puts the lunch back as it was
    pg.click('[data-act=undo]') if pg.locator('[data-act=undo]').count() else None
    # a file whose total doesn't add up is refused
    c.close(); c, pg, errs2 = phone()
    seed(pg, [], ST(buckets=nb, seen117=True, seen118=True, trips=[{'id': 't_man', 'name': 'Manali · Sep 2026', 'country': 'India', 'place': 'Manali', 'currency': 'INR', 'start': '2026-09-07', 'end': '2026-09-12', 'who': 'friends', 'group': ['Rahul', 'Priya']}]))
    pg.evaluate("window.__open=1"); pg.click('#tabs [data-act=tab][data-v=stats]'); pg.wait_for_timeout(100)
    pg.evaluate("document.querySelector('[data-act=sbucket][data-b=travel]') ? 0 : 0")
    pg.evaluate("(()=>{const b=document.createElement('button');b.dataset.act='swopen';b.dataset.id='t_man';document.body.appendChild(b);b.click()})()"); pg.wait_for_timeout(150)
    pg.set_input_files('#swFile', badtot); pg.wait_for_timeout(200); pg.click('[data-act=swme][data-j="0"]'); pg.click('[data-act=swcheck]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check("a file whose sums don't match Splitwise's total won't import", "Doesn't match Splitwise" in txt and pg.is_disabled('[data-act=swdo]'), txt[:500])
    pg.click('[data-act=swdo]', force=True); pg.wait_for_timeout(150)
    check('…and nothing was saved', J(pg, "__ledger.entries.length") == 0)
    check('no page errors (Splitwise)', not errs and not errs2, errs + errs2); c.close()

    # ================= Stats: a bucket's own screen; Travel opens on Trips =================
    c, pg, errs = phone()
    pg.goto(BASE); pg.wait_for_timeout(300); nb = pg.evaluate("XT.STARTER_BUCKETS([])")
    import datetime
    m = datetime.date.today().strftime('%Y-%m')
    TR = [{'id': 't_a', 'name': 'Goa', 'place': 'Goa', 'country': 'India', 'currency': 'INR', 'start': m + '-01', 'end': m + '-03', 'who': 'friends', 'group': ['Rahul']},
          {'id': 't_b', 'name': 'Kerala', 'place': 'Kerala', 'country': 'India', 'currency': 'INR', 'start': m + '-04', 'end': m + '-05', 'who': 'family', 'group': []}]
    seed(pg, [E('a1', m + '-01', 'expense', 6000, 'travel', 'Flights', 'Flight to Goa', trip='t_a'), E('a2', m + '-02', 'expense', 900, 'travel', 'Food', 'Fish thali', trip='t_a'),
              E('b1', m + '-04', 'expense', 5000, 'travel', 'Stay', 'Houseboat', trip='t_b'), E('x1', m + '-05', 'expense', 1200, 'travel', 'Flights', 'Visa run'),
              E('p1', m + '-01', 'expense', 450, 'personal', 'Food', 'Swiggy'), E('p2', m + '-01', 'expense', 300, 'personal', 'Commute', 'Uber')], ST(buckets=nb, seen117=True, seen118=True, trips=TR))
    pg.click('#tabs [data-act=tab][data-v=stats]'); pg.wait_for_timeout(150)
    txt = pg.inner_text('#app')
    check('Stats still has spent vs earned, earned − spent, invested', all(x in txt for x in ['Spent vs earned', 'Earned − spent', 'Invested']), txt[:300])
    pg.click('#app [data-act=sbucket][data-b=personal]'); pg.wait_for_timeout(150)
    txt = pg.inner_text('#layer')
    check('tap Personal: its own screen with total, bars and the expenses', '₹750' in txt and 'Food' in txt and 'Commute' in txt and 'Swiggy' in txt and 'Uber' in txt, txt)
    pg.click('#layer [data-act=bvsub][data-k=Food]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#layer'); check('tap a bar: only that sub-bucket', 'Swiggy' in txt and 'Uber' not in txt)
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(100)
    pg.click('#app [data-act=sbucket][data-b=travel]'); pg.wait_for_timeout(150)
    txt = pg.inner_text('#layer')
    check('Travel opens on Trips, then Spent on, then Who with', pg.inner_text('#layer .seg') .split('\n') == ['Trips', 'Spent on', 'Who with'] and 'on' in pg.get_attribute('#layer .seg button:first-child', 'class'), pg.inner_text('#layer .seg'))
    check('Trips view: each trip with who went, plus not on a trip', 'Goa' in txt and 'Kerala' in txt and 'Not on a trip' in txt and '₹6,900' in txt and 'Friends' in txt and 'Family' in txt, txt)
    pg.click('#layer [data-act=bvtab][data-t=who]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#layer'); check('Who with: Friends 6,900 · Family 5,000', 'Friends' in txt and '₹6,900' in txt and 'Family' in txt and '₹5,000' in txt, txt)
    pg.click('#layer [data-act=bvtab][data-t=subs]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#layer'); check('Spent on: Flights 7,200', 'Flights' in txt and '₹7,200' in txt, txt)
    pg.click('#layer [data-act=bvtab][data-t=trips]'); pg.click('#layer [data-act=tripopen][data-id=t_a]'); pg.wait_for_timeout(150)
    check('tap a trip: its screen', '✈ Goa' in pg.inner_text('#layer') and 'Fish thali' in pg.inner_text('#layer'))
    pg.click('#layer [data-act=close]'); pg.wait_for_timeout(100)
    check('back from the trip: Travel again', 'Who with' in pg.inner_text('#layer'))
    pg.click('#layer .item:has-text("Houseboat")'); pg.wait_for_timeout(150); pg.fill('#f_amt', '5500'); pg.click('[data-act=save]'); pg.wait_for_timeout(200)
    check('edit from Travel and come back to it, updated', 'Who with' in pg.inner_text('#layer') and '₹5,500' in pg.inner_text('#layer'))
    check('no page errors (stats)', not errs, errs); c.close()

    # ================= icons and deleting buckets =================
    c, pg, errs = phone()
    seed(pg, [E('g1', '2026-11-02', 'expense', 1500, 'gifts', 'Friends', 'Birthday gift for Anu', raw='birthday gift for anu 1500'),
              E('g2', '2026-11-03', 'expense', 2200, 'gifts', 'Others', 'Swiggy dinner treat', raw='swiggy dinner 2200'),
              E('g3', '2026-11-04', 'expense', 700, 'gifts', 'Others', 'Qwzx', raw='qwzx 700')], ST(buckets=nb, seen117=True, seen118=True))
    pg.evaluate("document.querySelector('#app [data-act=settings]').click()"); pg.wait_for_timeout(150); pg.click('[data-act=setsec][data-s=buckets]'); pg.wait_for_timeout(100)
    pg.click('[data-act=editbucket][data-b=new]'); pg.wait_for_timeout(100)
    check('24 icons to pick from', pg.locator('[data-act=bicon]').count() == 24)
    pg.fill('#b_name', 'Pets'); pg.click('[data-act=bicon][data-i=paw]'); pg.wait_for_timeout(80)
    check('the name typed is kept when picking an icon, preview changes', pg.input_value('#b_name') == 'Pets' and 'circle cx="7" cy="10"' in pg.inner_html('.btile'))
    pg.click('[data-act=bsave]'); pg.wait_for_timeout(150)
    bk = J(pg, "JSON.parse(localStorage.xt_settings).buckets"); pets = [x for x in bk if x['label'] == 'Pets'][0]
    check('icon saved with the bucket and shown in the list', pets.get('icon') == 'paw' and 'cx="7" cy="10"' in pg.inner_html('#layer'))
    # empty bucket: one tap, Undo
    pg.click(f'[data-act=editbucket][data-b="{pets["id"]}"]'); pg.click('[data-act=bdelete]'); pg.wait_for_timeout(100)
    txt = pg.inner_text('#pickerSheet'); check('empty bucket: no question about entries, one Delete', 'It has no entries' in txt and pg.locator('#pickerSheet [data-act=bdelok]').count() >= 1, txt)
    pg.click('#pickerSheet .btn.danger'); pg.wait_for_timeout(150)
    check('deleted, with Undo', 'Pets' not in [x['label'] for x in J(pg, "JSON.parse(localStorage.xt_settings).buckets")] and pg.locator('#layer .undoC [data-act=undo]').count() == 1)  # 1.17.2: in the bucket list
    pg.click('#layer .undoC [data-act=undo]'); pg.wait_for_timeout(150)
    check('Undo brings the bucket back', 'Pets' in [x['label'] for x in J(pg, "JSON.parse(localStorage.xt_settings).buckets")])
    # bucket with entries: re-sorted, shown before moving
    pg.click('[data-act=editbucket][data-b=gifts]'); pg.click('[data-act=bdelete]'); pg.wait_for_timeout(200)
    txt = pg.inner_text('#layer')
    check('with entries: Sterling sorts each one and shows where it goes', 'sorted its 3 entries' in txt and 'Move 3 and delete Gifts' in txt, txt[:600])
    mv = {k: pg.input_value(f'[data-bdm={k}]') for k in ['g1', 'g2', 'g3']}
    check('swiggy dinner → Personal · Food; the unclear one is marked not sure', mv['g2'] == 'personal|Food' and 'not sure' in txt, [mv, txt])
    pg.select_option('[data-bdm=g3]', 'household|Misc'); pg.wait_for_timeout(50)
    pg.click('[data-act=bdelmove]'); pg.wait_for_timeout(200)
    got = {e['id']: (e['bucket'], e['sub']) for e in J(pg, "__ledger.entries")}
    check('moved as shown, with your change', got['g2'] == ('personal', 'Food') and got['g3'] == ('household', 'Misc') and got['g1'][0] != 'gifts', got)
    pg.click('[data-act=undo] >> visible=true'); pg.wait_for_timeout(150)
    got = {e['id']: (e['bucket'], e['sub']) for e in J(pg, "__ledger.entries")}
    check('Undo puts the bucket and its entries back', got == {'g1': ('gifts', 'Friends'), 'g2': ('gifts', 'Others'), 'g3': ('gifts', 'Others')} and 'gifts' in [x['id'] for x in J(pg, "JSON.parse(localStorage.xt_settings).buckets")], got)
    check('no page errors (buckets)', not errs, errs); c.close()

    b.close()
finally:
  srv.terminate()
print(f'\n{len(fails)} failed' if fails else '\nall passed')
import sys as _sys; _sys.exit(1 if fails else 0)  # 1.22: a failed check fails the run (the runner reads the exit code)
