# (1.20 and 1.21: their What's new too.)
# Tests written before 1.19 expect the app to open the way 1.18 did. 1.19 shows its "What's new" once and, once, a Home card
# about past entries that may not be spending; this marks both as seen on every page load unless the test set them itself.
from playwright.sync_api._generated import Browser, BrowserContext
FIX = "try{const s=JSON.parse(localStorage.getItem('xt_settings')||'null');if(s&&(s.seen119===undefined||s.seen1191===undefined||s.seen120===undefined||s.seen121===undefined||s.seen122===undefined||s.seen119past===undefined)){if(s.seen119===undefined)s.seen119=true;if(s.seen1191===undefined)s.seen1191=true;if(s.seen120===undefined)s.seen120=true;if(s.seen121===undefined)s.seen121=true;if(s.seen122===undefined)s.seen122=true;if(s.seen119past===undefined)s.seen119past=true;localStorage.setItem('xt_settings',JSON.stringify(s))}}catch(e){}"
_orig = Browser.new_context
_add = BrowserContext.add_init_script
def _new_context(self, *a, **k):
  c = _orig(self, *a, **k); _add(c, FIX); return c
def _add_init_script(self, *a, **k):
  r = _add(self, *a, **k); _add(self, FIX); return r
Browser.new_context = _new_context
BrowserContext.add_init_script = _add_init_script

# 1.19.1: Speak asks Google which model is there as it opens (a GET with no note). Tests written before that answer every
# Google request as a note to sort, so this answers the GET itself, ahead of the test's own handler. v1191.py checks it directly.
from playwright.sync_api._generated import Page
def _warm(route):
  r = route.request
  if r.method == 'GET' and '/v1beta/models/' in r.url and ':generate' not in r.url:
    return route.fulfill(status=200, headers={'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}, body='{}')
  return route.fallback()
_croute, _proute = BrowserContext.route, Page.route
def _ctx_route(self, *a, **k):
  r = _croute(self, *a, **k); _croute(self, '**/v1beta/models/**', _warm); return r
def _page_route(self, *a, **k):
  r = _proute(self, *a, **k); _proute(self, '**/v1beta/models/**', _warm); return r
BrowserContext.route = _ctx_route
Page.route = _page_route
