# Run a browser test on other ports, so several can run at once without clashing.
#   python -X utf8 tests/runport.py <test.py> <base port> [webkit]
# Every 87xx/88xx port the test uses is moved to base, base+1, ... in a temporary copy next to it, then the copy is removed.
import os, re, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
src, base = os.path.join(here, os.path.basename(sys.argv[1])), int(sys.argv[2])
webkit = len(sys.argv) > 3 and sys.argv[3] == 'webkit'
s = open(src, encoding='utf-8').read()
ports = sorted(set(re.findall(r'(?<!\d)(8[78]\d\d)(?!\d)', s)))
for k, p in enumerate(ports): s = re.sub(r'(?<!\d)' + p + r'(?!\d)', str(base + k), s)
tmp = os.path.join(here, '_p%d_%s' % (base, os.path.basename(src)))
open(tmp, 'w', encoding='utf-8', newline='\n').write(s)
try:
  cmd = [sys.executable, '-X', 'utf8'] + ([os.path.join(here, 'on_webkit.py')] if webkit else []) + [tmp]
  sys.exit(subprocess.call(cmd))
finally:
  try: os.remove(tmp)
  except OSError: pass
