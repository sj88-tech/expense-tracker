# Tests written before 1.19 expect the app to open the way 1.18 did. 1.19 shows its "What's new" once and, once, a Home card
# about past entries that may not be spending; this marks both as seen on every page load unless the test set them itself.
from playwright.sync_api._generated import Browser, BrowserContext
FIX = "try{const s=JSON.parse(localStorage.getItem('xt_settings')||'null');if(s&&(s.seen119===undefined||s.seen119past===undefined)){if(s.seen119===undefined)s.seen119=true;if(s.seen119past===undefined)s.seen119past=true;localStorage.setItem('xt_settings',JSON.stringify(s))}}catch(e){}"
_orig = Browser.new_context
_add = BrowserContext.add_init_script
def _new_context(self, *a, **k):
  c = _orig(self, *a, **k); _add(c, FIX); return c
def _add_init_script(self, *a, **k):
  r = _add(self, *a, **k); _add(self, FIX); return r
Browser.new_context = _new_context
BrowserContext.add_init_script = _add_init_script
