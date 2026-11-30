"""Look parity: capture each of the approved mockup's four views and the game's matching ?view= framing on the real
GPU, and save them side by side (mockup left, game right, labelled) to docs/look/<view>-p3.webp.
Serve the repo first:  python -I tools/serve.py 8951 .   (the mockup loads three.js from jsDelivr: needs the network)
Usage: python -I tools/look.py [views...] [--size=1600x900] [--out=docs/look] [--tag=-p3] [--q=extra&query] [--base=http://127.0.0.1:8951/]
  views: harbour coast lane night (the mockup calls the coast view "drive"); --q adds switches to the game's URL"""
import sys, os, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

args = [a for a in sys.argv[1:] if not a.startswith('--')]
flags = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
views = args or ['harbour', 'coast', 'lane', 'night']
w, h = map(int, flags.get('size', '1600x900').split('x'))
out, tag, extra = flags.get('out', 'docs/look'), flags.get('tag', '-p3'), flags.get('q', '')
MOCK = {'harbour': 'harbour', 'coast': 'drive', 'lane': 'lane', 'night': 'night'}
BASE = flags.get('base', 'http://127.0.0.1:8951/')
os.makedirs(out, exist_ok=True)
launch = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"]

def shot(b, url, ready, settle, path, logs):
    pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    pg.on("pageerror", lambda e: logs.append("pageerror: " + str(e)[:300]))
    t0 = time.time(); pg.goto(url, wait_until="load")
    try: pg.wait_for_function(ready, timeout=240000)
    except Exception as e: logs.append("timeout waiting for " + url)
    pg.wait_for_timeout(settle)
    pg.screenshot(path=path, timeout=180000)
    diag = pg.evaluate("() => (document.getElementById('diag') || {}).textContent || ''")
    pg.close(); return time.time() - t0, diag.strip().splitlines()[-1:] if diag else []

HEAD = 46
def label(d, x, text):
    try: f = ImageFont.truetype("arialbd.ttf", 26)
    except Exception: f = ImageFont.load_default()
    d.text((x + 14, 9), text, fill=(255, 196, 90), font=f)

def pair(b, v, mp, gp, logs):
    tm, dm = shot(b, BASE + 'mockup/index.html?view=' + MOCK[v], "() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", 9000, mp, logs)
    tg, dg = shot(b, BASE + 'index.html?view=' + v + ('&' + extra if extra else ''), "() => window.__game && window.__game.viewReady === true", 2500, gp, logs)
    return tm, tg, dg

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=launch)
    for v in views:
        logs = []
        mp, gp = os.path.join(out, '.mock-' + v + '.png'), os.path.join(out, '.game-' + v + '.png')
        # a page that crashes (the GPU process lost under load) is retried once in a fresh browser
        try: tm, tg, dg = pair(b, v, mp, gp, logs)
        except Exception as e:
            logs.append("retried after: " + str(e).splitlines()[0][:200])
            try: b.close()
            except Exception: pass
            b = p.chromium.launch(channel="msedge", headless=True, args=launch); tm, tg, dg = pair(b, v, mp, gp, logs)
        a, g = Image.open(mp).convert('RGB'), Image.open(gp).convert('RGB')
        sbs = Image.new('RGB', (w * 2 + 8, h + HEAD), (11, 18, 22)); sbs.paste(a, (0, HEAD)); sbs.paste(g, (w + 8, HEAD)); dr = ImageDraw.Draw(sbs)
        label(dr, 0, 'MOCKUP  mockup/index.html?view=' + MOCK[v]); label(dr, w + 8, 'GAME  index.html?view=' + v + ('&' + extra if extra else ''))
        dst = os.path.join(out, v + tag + '.webp'); sbs.convert('RGB').save(dst, 'WEBP', quality=82, method=6)
        os.remove(mp); os.remove(gp)
        print("%s -> %s (mockup %.0f s, game %.0f s) | game: %s" % (v, dst, tm, tg, ' '.join(dg).encode('ascii', 'replace').decode()))
        for l in logs[:4]: print("   ", l.encode('ascii', 'replace').decode())
    b.close()
