"""A/B on a noisy laptop: rotate through several builds or switches, several times each, and compare medians (single
runs differ by about 30% here when the laptop is in use, so one soak against another proves little).
Usage: python -I tools/rotate.py <reps> <seconds> name=port:query [name=port:query ...]
  e.g. python -I tools/rotate.py 4 30 "on=8951:view=harbour&debug&scale=0.75&cap=30" "off=8951:view=harbour&debug&scale=0.75&cap=30&nopolice"
A second checkout served on another port (git worktree add, python -I tools/serve.py 8953 .) compares two commits.
The order of the arms changes every round. Prints main-thread, GPU and simulation p50 / p95, frames over 50 ms and
draw calls per run, then the medians."""
import sys, statistics
from playwright.sync_api import sync_playwright
reps, secs = int(sys.argv[1]), float(sys.argv[2])
arms = []
for a in sys.argv[3:]:
    name, rest = a.split('=', 1); port, q = rest.split(':', 1); arms.append((name, port, q))
launch = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--disable-gpu-vsync", "--disable-frame-rate-limit"]
res = {n: [] for n, _, _ in arms}
with sync_playwright() as p:
    for r in range(reps):
        k = r % len(arms); order = arms[k:] + arms[:k]   # a different arm goes first each round (the first run after a pause reads differently)
        if (r // len(arms)) % 2: order = order[::-1]   # reversed every other cycle (with two arms, r % 2 undid the rotation: the same arm always ran first)
        for name, port, q in order:
            b = p.chromium.launch(channel="msedge", headless=True, args=launch)
            pg = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            pg.goto("http://127.0.0.1:%s/index.html?%s" % (port, q), wait_until="load")
            pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=180000)
            pg.wait_for_timeout(12000)
            pg.evaluate("() => window.__perf.reset()")
            pg.wait_for_timeout(int(secs * 1000))
            s = pg.evaluate("() => window.__perf.summary()")
            b.close()
            row = (s['cpu']['p50'], s['cpu']['p95'], s['gpu']['p50'], s['gpu']['p95'], s['sim']['p50'], s['sim']['p95'], s.get('cpuOver50', 0), s['draws'])
            res[name].append(row)
            print("%d %-14s cpu %5.1f / %5.1f | gpu %5.1f / %5.1f | sim %4.1f / %5.1f | over50 %3d | draws %d" % ((r, name) + row), flush=True)
print("MEDIANS (cpu p50 / p95 | gpu p50 / p95 | sim p50 / p95 | over50)")
for name, rows in res.items():
    m = [statistics.median(c) for c in zip(*rows)]
    print("%-14s cpu %5.1f / %5.1f | gpu %5.1f / %5.1f | sim %4.1f / %5.1f | over50 %5.1f" % (name, m[0], m[1], m[2], m[3], m[4], m[5], m[6]))
