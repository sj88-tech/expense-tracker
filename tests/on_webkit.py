# Runs one browser test in WebKit, the engine inside Safari, instead of Chromium. From the tests folder:
#   python on_webkit.py v118e.py
# Needs Playwright's WebKit once: python -m playwright install webkit
# Close to Safari, not the same: this is Playwright's WebKit build for Windows, not an iPhone. It catches
# engine differences (dates, number formats, layout, scripts); not iOS-only things like Add to Home Screen.
# Two things the tests do that only work in Chromium are evened out here, without touching the app:
# - WebKit sends a photo's in-memory blob: link through the tests' network filter (which blocks all but
#   localhost); Chromium never does. Those links go straight through.
# - The tests fake swipes with new Touch(...) / new TouchEvent(...). Safari has no such constructors, so the
#   tests get plain stand-ins carrying the same finger positions (the app only reads those).
import os, sys, runpy, inspect
from playwright.sync_api._generated import Playwright, Browser, BrowserContext, Page
Playwright.chromium = property(lambda self: self.webkit)  # every test calls p.chromium.launch()

def _wrap_route(orig):
  def route(self, url, handler, *a, **k):
    n = len(inspect.signature(handler).parameters)
    def h(r):
      if r.request.url.startswith(('blob:', 'data:')): return r.continue_()
      return handler(r) if n < 2 else handler(r, r.request)
    return orig(self, url, h, *a, **k)
  return route
BrowserContext.route = _wrap_route(BrowserContext.route)
Page.route = _wrap_route(Page.route)

TOUCH = """(() => { try { new Touch({ identifier: 0, target: document.documentElement }); } catch (e) {
  window.Touch = function Touch(o) { return Object.assign({ pageX: o.clientX, pageY: o.clientY, screenX: o.clientX, screenY: o.clientY, radiusX: 1, radiusY: 1, force: 1 }, o); };
  window.TouchEvent = function TouchEvent(type, init) { init = init || {}; const ev = new Event(type, init);
    for (const k of ['touches', 'targetTouches', 'changedTouches']) Object.defineProperty(ev, k, { value: init[k] || [] });
    return ev; };
} })();"""
_new_context = Browser.new_context
def new_context(self, *a, **k):
  c = _new_context(self, *a, **k); c.add_init_script(TOUCH); return c
Browser.new_context = new_context

path = os.path.abspath(sys.argv[1])
sys.path.insert(0, os.path.dirname(path))
sys.argv = [path] + sys.argv[2:]
runpy.run_path(path, run_name='__main__')
