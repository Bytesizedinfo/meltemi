"""The clothes clipping check: runs tools/clipcheck.html in headless Edge, bakes the result into data/outfits.js (below
its marker line) and takes the two contact sheets (every candidate on Lena and on Nico, pass or fail marked).
Usage: python -I tools/clipcheck.py [--nosheets] [--dry]
  --dry prints the result without writing data/outfits.js. Serve the repo first: python -I tools/serve.py 8951 .
Sheets: .dev/clothes-sheet-<lead>.png and docs/check-screens/clothes-sheet-<lead>-p6.webp (WebP, quality 82)."""
import sys, json, os, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = 'http://127.0.0.1:8951/tools/clipcheck.html'
MARK = '// ---- baked by tools/clipcheck.py: do not edit below this line ----'
ARGS = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"]

def bake(res):
    path = os.path.join(ROOT, 'data', 'outfits.js')
    src = open(path, encoding='utf-8', newline='').read()
    nl = '\r\n' if '\r\n' in src else '\n'
    head = src[:src.index(MARK) + len(MARK)]
    res = {k: v for k, v in res.items() if k != 'ms'}
    for L in res['leads'].values():
        for m in L['list']: m.pop('ring', None)
    lines = ['export const CLIP = {', '  v: %d, limits: %s,' % (res['v'], json.dumps(res['limits'])), '  leads: {']
    for lead, L in res['leads'].items():
        lines.append('    %s: {' % lead)
        lines.append('      own: %s, clips: %s,' % (json.dumps(L['own']), json.dumps(L['clips'])))
        lines.append('      list: [')
        for m in L['list']: lines.append('        %s,' % json.dumps(m))
        lines.append('      ],')
        lines.append('    },')
    lines += ['  },', '};', '']
    open(path, 'w', encoding='utf-8', newline='').write(head + nl + nl.join(lines))
    print('baked', path)

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=ARGS)
    pg = b.new_page(viewport={"width": 800, "height": 600}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    t0 = time.time(); pg.goto(BASE + '?measure', wait_until='load')
    pg.wait_for_function("() => window.__clip", timeout=900000)
    res = pg.evaluate("() => window.__clip"); pg.close()
    if 'error' in res: print(res['error']); sys.exit(1)
    print('measured in %.1f s' % (time.time() - t0))
    for lead, L in res['leads'].items():
        print(lead, 'own', L['own'])
        for m in L['list']: print('  %-6s %s crack %4.2f seam %5.2f poke %5.2f limb %5.2f hand %5.1f neck %5s %-9s %s ring %s' % (m['id'], 'PASS' if m['pass'] else 'fail', m['crack'], m['seam'], m['poke'], m['limb'], m['hand'], m['neck'], m['colour'], m['votes'], m.get('ring')))
    if '--dry' not in sys.argv: bake(res)
    if '--nosheets' not in sys.argv and '--dry' not in sys.argv:
        from PIL import Image
        for lead, name in (('f07', 'lena'), ('m08', 'nico')):
            pg = b.new_page(viewport={"width": 1600, "height": 900}, device_scale_factor=1)
            pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
            pg.goto(BASE + '?sheet=' + lead, wait_until='load')
            pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=300000)
            pg.wait_for_timeout(1500)
            png = os.path.join(ROOT, '.dev', 'clothes-sheet-%s.png' % name); pg.screenshot(path=png)
            print(pg.evaluate("() => document.getElementById('diag').textContent")[:300])
            webp = os.path.join(ROOT, 'docs', 'check-screens', 'clothes-sheet-%s-p6.webp' % name)
            Image.open(png).convert('RGB').save(webp, 'WEBP', quality=82); print(webp)
            pg.close()
    b.close()
if errs: print('page errors:', errs[:3]); sys.exit(1)
