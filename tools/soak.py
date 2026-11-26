"""Soak test: run a view on the real GPU for several minutes with the frame-rate cap off and print frame-time
percentiles once a minute (from the page's window.__perf ring buffer of the last 900 frames).
Serve the repo first:  python -I tools/serve.py 8951 .
Usage: python -I tools/soak.py "<query>" [seconds=300] [width=1920] [height=1080] [--page=check.html] [--out=result.json]
The game page (index.html) takes &cap=30: frames are then paced at 30 a second, and the measures that hold on this
laptop are gpu (timer queries, the GPU's own time per frame), cpu (main-thread time per frame) and frames over 50 ms
(hitches). With the frame-rate limit off, "frame" intervals include the browser's pacing of a GPU-bound page.
  e.g. python -I tools/soak.py "view=stress&scale=0.75" 300 1920 1080"""
import sys, time, json
from playwright.sync_api import sync_playwright

args = [a for a in sys.argv[1:] if not a.startswith('--')]
flags = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
q = args[0]
secs = float(args[1]) if len(args) > 1 else 300
w = int(args[2]) if len(args) > 2 else 1920
h = int(args[3]) if len(args) > 3 else 1080
page = flags.get('page', 'check.html')
launch = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio",
          "--disable-gpu-vsync", "--disable-frame-rate-limit"]
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=launch)
    pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/%s?%s" % (page, q), wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=180000)
    t0 = time.time(); results = []
    pg.evaluate("() => window.__perf.reset()")
    while time.time() - t0 < secs:
        pg.wait_for_timeout(int(min(60, secs - (time.time() - t0)) * 1000))
        s = pg.evaluate("() => window.__perf.summary()")
        s['t'] = round(time.time() - t0)
        results.append(s)
        print("t=%4ds | frame p50 %s p95 %s p99 %s ms | gpu p50 %s p95 %s | cpu p50 %s p95 %s, frames over 50 ms %s | sim p50 %s p95 %s | draws %s | %sk tris | buffer %s" % (
            s['t'], s['interval']['p50'], s['interval']['p95'], s['interval']['p99'], s['gpu']['p50'], s['gpu']['p95'],
            s['cpu']['p50'], s['cpu']['p95'], s.get('cpuOver50', '-'), s['sim']['p50'], s['sim']['p95'], s['draws'], round(s['tris'] / 1000), s['buffer']), flush=True)
        if 'refl' in s: print("        cpu by pass p50: reflection %s, pre-pass %s, main %s ms" % (s['refl']['p50'], s['pre']['p50'], s['main']['p50']), flush=True)
    b.close()
if errs: print('page errors:', errs[:3])
if 'out' in flags: json.dump({'query': q, 'size': [w, h], 'runs': results}, open(flags['out'], 'w'), indent=1)
