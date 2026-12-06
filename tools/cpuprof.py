"""CPU profile of the game page by source file and by function (Chrome DevTools sampling profiler), in ms per frame.
Usage: python -I tools/cpuprof.py <port> "<query>" [seconds=20] [--top=25] [--filter=police] [--incl=<regex>]
  e.g. python -I tools/cpuprof.py 8951 "view=harbour&debug&scale=0.75&cap=30" 20 --incl="systems/|police"
Prints self time per file and the top functions; --filter lists the functions of files whose name contains the text;
--incl adds inclusive time (everything called from a function) per file and for functions matching the regex: this is
what tells a system's own cost from work it causes elsewhere."""
import sys, collections, re
from playwright.sync_api import sync_playwright
args = [a for a in sys.argv[1:] if not a.startswith('--')]
flags = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
port, q = args[0], args[1]
secs = float(args[2]) if len(args) > 2 else 20
top = int(flags.get('top', 25)); filt = flags.get('filter')
launch = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--disable-gpu-vsync", "--disable-frame-rate-limit"]
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=launch)
    pg = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    pg.goto("http://127.0.0.1:%s/index.html?%s" % (port, q), wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=180000)
    pg.wait_for_timeout(10000)
    cdp = pg.context.new_cdp_session(pg)
    cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 400}); cdp.send('Profiler.start')
    pg.evaluate("() => window.__perf.reset()")
    f0 = pg.evaluate("() => window.__perf.summary().total")   # every frame drawn so far (the summary's own 'frames' stops at its 900-frame window)
    pg.wait_for_timeout(int(secs * 1000))
    prof = cdp.send('Profiler.stop')['profile']
    s = pg.evaluate("() => window.__perf.summary()")
    b.close()
nodes = {n['id']: n for n in prof['nodes']}
self_us = collections.Counter()
for sid, dt in zip(prof['samples'], prof['timeDeltas']): self_us[sid] += dt
wall = (prof['endTime'] - prof['startTime']) / 1e6
by_file = collections.Counter(); by_fn = collections.Counter()
for nid, us in self_us.items():
    cf = nodes[nid]['callFrame']; url = cf.get('url', '') or '(native)'; f = url.split('/')[-1].split('?')[0] or url
    name = cf.get('functionName') or '(anon)'
    if name in ('(idle)', '(program)', '(garbage collector)'): f = name
    by_file[f] += us; by_fn[(f, name, cf.get('lineNumber', 0) + 1)] += us
frames = s['total'] - f0 if f0 is not None and s.get('total') is not None else s['frames']
if f0 is None: print("NOTE: this build has no frame total; per-frame figures are over the 900-frame window and too high for a longer run")
print("wall %.1f s, %d frames; per FRAME ms below (self time)" % (wall, frames))
tot = sum(v for k, v in by_file.items() if k != '(idle)')
print("total busy: %.2f ms per frame" % (tot / 1000 / frames))
for f, us in by_file.most_common(top): print("  %-28s %7.2f" % (f[:28], us / 1000 / frames))
print("top functions:")
for (f, name, line), us in by_fn.most_common(top):
    if f == '(idle)': continue
    print("  %-22s %-34s :%-5d %6.2f" % (f[:22], name[:34], line, us / 1000 / frames))
if filt:
    print("functions in files matching '%s':" % filt)
    for (f, name, line), us in by_fn.most_common():
        if filt in f and us / 1000 / frames >= 0.01: print("  %-22s %-34s :%-5d %6.2f" % (f[:22], name[:34], line, us / 1000 / frames))

# inclusive time: samples whose stack passes through a function (file, name)
parent = {}
for n in prof['nodes']:
    for c in n.get('children', []): parent[c] = n['id']
def key(nid):
    cf = nodes[nid]['callFrame']; url = cf.get('url', '') or '(native)'
    return (url.split('/')[-2] + '/' + url.split('/')[-1].split('?')[0]) if '/' in url else url, cf.get('functionName') or '(anon)', cf.get('lineNumber', 0) + 1
incl = collections.Counter(); incl_file = collections.Counter()
for nid, us in self_us.items():
    seen = set(); seenf = set(); k = nid
    while k is not None:
        kk = key(k)
        if kk not in seen: seen.add(kk); incl[kk] += us
        if kk[0] not in seenf: seenf.add(kk[0]); incl_file[kk[0]] += us
        k = parent.get(k)
inc = flags.get('incl')
if inc:
    print("inclusive ms per frame, files:")
    for f, us in incl_file.most_common(40):
        if us / 1000 / frames >= 0.15: print("  %-34s %7.2f" % (f[-34:], us / 1000 / frames))
    print("inclusive ms per frame, functions matching '%s':" % inc)
    for (f, name, line), us in incl.most_common():
        if re.search(inc, f + ' ' + name) and us / 1000 / frames >= 0.05: print("  %-30s %-30s :%-5d %6.2f" % (f[-30:], name[:30], line, us / 1000 / frames))
print("cpu p50 %s p95 %s | gpu p50 %s | sim p50 %s | draws %s" % (s['cpu']['p50'], s['cpu']['p95'], s['gpu']['p50'], s['sim']['p50'], s['draws']))
