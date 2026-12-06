"""The accessories' fit check: runs tools/fitcheck.html in headless Edge, bakes the result into data/looks.js (below its
marker line) and takes the contact sheets: each accessory on Lena and on Nico (front and side, pass or fail marked) and
the six dye colours on each.
Usage: python -I tools/fitcheck.py [--nosheets] [--dry]
  --dry prints the result without writing data/looks.js. Serve the repo first: python -I tools/serve.py 8951 .
Sheets: .dev/looks-<what>-<lead>.png and docs/check-screens/looks-<what>-<lead>-p6.webp (WebP, quality 82)."""
import sys, json, os, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = 'http://127.0.0.1:8951/tools/fitcheck.html'
MARK = '// ---- baked by tools/fitcheck.py: do not edit below this line ----'
ARGS = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"]

def bake(res):
    path = os.path.join(ROOT, 'data', 'looks.js')
    src = open(path, encoding='utf-8', newline='').read()
    nl = '\r\n' if '\r\n' in src else '\n'
    head = src[:src.index(MARK) + len(MARK)]
    lines = ['export const FIT = {', '  v: %d, key: %s, limits: %s,' % (res['v'], json.dumps(res['key']), json.dumps(res['limits'])), '  leads: {']
    for lead, L in res['leads'].items():
        lines.append('    %s: {' % lead)
        lines.append('      clips: %s,' % json.dumps(L['clips']))
        lines.append('      list: [')
        for m in L['list']: lines.append('        %s,' % json.dumps(m))
        lines += ['      ],', '    },']
    lines += ['  },', '};', '']
    open(path, 'w', encoding='utf-8', newline='').write(head + nl + nl.join(lines))
    print('baked', path)

errs = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=ARGS)
    if '--sheetsonly' not in sys.argv:
        pg = b.new_page(viewport={"width": 800, "height": 600})
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        t0 = time.time(); pg.goto(BASE + '?measure', wait_until='load')
        pg.wait_for_function("() => window.__fit", timeout=900000)
        res = pg.evaluate("() => window.__fit"); pg.close()
        if 'error' in res: print(res['error']); sys.exit(1)
        print('measured in %.1f s' % (time.time() - t0))
        for lead, L in res['leads'].items():
            for m in L['list']: print('  %s %-14s %s poke %5.2f (skin %5.2f hair %5.2f) gap %5.2f %s' % (lead, m['id'], 'PASS' if m['pass'] else 'fail', m['poke'], m['pokeSkin'], m['pokeHair'], m['gap'], m.get('worst', '')))
        if '--dry' not in sys.argv: bake(res)
    if '--nosheets' not in sys.argv and '--dry' not in sys.argv:
        from PIL import Image
        for what in (('dyes',) if '--dyesonly' in sys.argv else ('sheet', 'dyes')):
            for lead, name in (('f07', 'lena'), ('m08', 'nico')):
                pg = b.new_page(viewport={"width": 1600, "height": 900}, device_scale_factor=1)
                pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
                pg.goto(BASE + '?%s=%s' % (what, lead), wait_until='load')
                pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=300000)
                pg.wait_for_timeout(1000)
                tag = 'fit' if what == 'sheet' else 'dyes'
                png = os.path.join(ROOT, '.dev', 'looks-%s-%s.png' % (tag, name)); pg.screenshot(path=png)
                print(pg.evaluate("() => document.getElementById('diag').textContent")[:300])
                webp = os.path.join(ROOT, 'docs', 'check-screens', 'looks-%s-%s-p6.webp' % (tag, name))
                Image.open(png).convert('RGB').save(webp, 'WEBP', quality=82); print(webp)
                pg.close()
    b.close()
if errs: print('page errors:', errs[:3]); sys.exit(1)
