"""Convert FBX characters and animations to GLB using three.js's FBX reader in headless Edge (no native converter).
Serve the repo first:  python -I tools/serve.py 8951 .
Usage:
  python -I tools/fbx2glb.py inspect <fbx path under repo>
  python -I tools/fbx2glb.py avatar  <fbx path under repo> <out.glb>
  python -I tools/fbx2glb.py anims   <out.glb> name=path.fbx [name=path.fbx ...]   (first file supplies the skeleton)
Paths are relative to the repo root (for example .dev/rb/F07/Female_Adult_07.fbx)."""
import sys, base64, json, urllib.parse
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8951/tools/fbx2glb.html'
mode = sys.argv[1]
if mode == 'inspect':
    query = {'mode': 'inspect', 'in': '/' + sys.argv[2].replace('\\', '/')}
elif mode == 'avatar':
    query = {'mode': 'avatar', 'in': '/' + sys.argv[2].replace('\\', '/')}
    if '--atlas' in sys.argv: query['atlas'] = '1'
elif mode == 'anims':
    pairs = [a.split('=', 1) for a in sys.argv[3:]]
    query = {'mode': 'anims', 'in': ','.join('/' + p.replace('\\', '/') for _, p in pairs), 'names': ','.join(n for n, _ in pairs)}
else:
    raise SystemExit(__doc__)

with sync_playwright() as p:
    b = p.chromium.launch(channel='msedge', headless=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'])
    pg = b.new_page()
    logs = []
    pg.on('console', lambda m: logs.append(m.type + ': ' + m.text[:300]) if (m.type == 'error' and '404' not in m.text) or m.text.startswith('compact') else None)
    pg.on('pageerror', lambda e: logs.append('pageerror: ' + str(e)[:400]))
    pg.goto(BASE + '?' + urllib.parse.urlencode(query), wait_until='load')
    pg.wait_for_function("() => /DONE|ERROR/.test(document.getElementById('diag').textContent)", timeout=600000)
    diag = pg.evaluate("() => document.getElementById('diag').textContent")
    res = pg.evaluate('() => window.__result')
    b.close()

if not res:
    print(diag.encode('ascii', 'replace').decode()); [print(l.encode('ascii', 'replace').decode()) for l in logs[:8]]; raise SystemExit(1)
if mode == 'inspect':
    d = json.loads(res)
    print('size', d['size'], 'min', d['min'], '| bones', len(d['bones']), '| clips', d['clips'])
    for o in d['objects']:
        if 'verts' in o:
            mats = o.pop('mats'); print(' ', json.dumps(o))
            for i, m in enumerate(mats): print('     mat', i, json.dumps(m))
        elif o.get('type') not in ('Bone',): print(' ', json.dumps(o)[:420])
    print('bones:', ' '.join(d['bones'])[:1800])
elif mode == 'avatar':
    raw = base64.b64decode(res); open(sys.argv[3], 'wb').write(raw); print('wrote', sys.argv[3], len(raw), 'bytes')
else:
    d = json.loads(res); raw = base64.b64decode(d['glb']); open(sys.argv[2], 'wb').write(raw)
    print('wrote', sys.argv[2], len(raw), 'bytes'); print(json.dumps(d['meta'], indent=1))
for l in logs[:6]: print('  ', l.encode('ascii', 'replace').decode())
