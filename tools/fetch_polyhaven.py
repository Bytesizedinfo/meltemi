"""Download CC0 Poly Haven texture sets and convert them to WebP for the game.
Usage: python -I tools/fetch_polyhaven.py <out_dir> <res=1k> id [id ...]
Writes <out_dir>/<id>_diff.webp, _nor.webp (OpenGL normal) and _arm.webp (ambient occlusion, roughness, metalness),
and appends one line per asset to <out_dir>/SOURCES.txt. Raw downloads are cached in .dev/ph/."""
import sys, os, io, json, urllib.request
from PIL import Image

UA = {'User-Agent': 'meltemi-asset-fetch/1.0'}
out_dir, res, ids = sys.argv[1], sys.argv[2], sys.argv[3:]
cache = os.path.join('.dev', 'ph')
os.makedirs(out_dir, exist_ok=True); os.makedirs(cache, exist_ok=True)
MAPS = {'Diffuse': 'diff', 'nor_gl': 'nor', 'arm': 'arm'}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()

lines = []
for aid in ids:
    files = json.loads(get('https://api.polyhaven.com/files/' + aid))
    info = json.loads(get('https://api.polyhaven.com/info/' + aid))
    total = 0
    for key, short in MAPS.items():
        if key not in files or res not in files[key]:
            print(aid, 'missing', key); continue
        url = files[key][res]['jpg']['url'] if 'jpg' in files[key][res] else files[key][res]['png']['url']
        raw_path = os.path.join(cache, os.path.basename(url))
        if not os.path.exists(raw_path):
            open(raw_path, 'wb').write(get(url))
        im = Image.open(raw_path).convert('RGB')
        out = os.path.join(out_dir, '%s_%s.webp' % (aid, short))
        im.save(out, 'WEBP', quality=92 if short == 'nor' else 84, method=6)
        total += os.path.getsize(out)
    licence = info.get('license') or 'CC0'
    lines.append('%s | %s | %s | https://polyhaven.com/a/%s' % (aid, info.get('name', aid), licence, aid))
    print('%-28s %-34s %6.0f kB' % (aid, info.get('name', '')[:34], total / 1024))
with open(os.path.join(out_dir, 'SOURCES.txt'), 'a', encoding='utf-8', newline='\n') as f:
    for l in lines: f.write(l + '\n')
