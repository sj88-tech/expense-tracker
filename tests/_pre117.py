# Tests written before 1.17 expect the app to open straight on Home. 1.17 and 1.18 show a one-time "What's new" sheet
# to phones that were set up before it; this marks it as already seen on every page load, before the app runs
# (and again after any start-up script a test adds, since those can create the settings).
from playwright.sync_api._generated import Browser, BrowserContext
import _pre119  # noqa: 1.19 too
FIX = "try{const s=JSON.parse(localStorage.getItem('xt_settings')||'null');if(s&&!(s.seen117&&s.seen118)){s.seen117=true;s.seen118=true;localStorage.setItem('xt_settings',JSON.stringify(s))}}catch(e){}"
_orig = Browser.new_context
_add = BrowserContext.add_init_script
def _new_context(self, *a, **k):
  c = _orig(self, *a, **k); _add(c, FIX); return c
def _add_init_script(self, *a, **k):
  r = _add(self, *a, **k); _add(self, FIX); return r
Browser.new_context = _new_context
BrowserContext.add_init_script = _add_init_script
