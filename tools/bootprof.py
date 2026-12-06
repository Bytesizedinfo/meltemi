"""CPU profile of the game's start-up, from navigation to the first drawn frames (Chrome DevTools sampling profiler),
in seconds. Prints when each loading step began, the main thread's self time per file and per function, inclusive time
per file, and for each loading step where the main thread's time went. Workers and the browser's GPU process (which
compiles the shaders) are not in the profile: their time shows as idle.
Serve the repo first (python -I tools/serve.py 8951 .). Read the processor load before trusting the totals.
Usage: python -I tools/bootprof.py [port=8951] [query=debug] [--top=30] [--incl=<regex>] [--callers=<regex>]
  --incl     adds inclusive time for functions whose file and name match
  --callers  for three.js functions whose name matches (e.g. "^texSubImage2D$"), the game code that called them"""
import sys, collections, re, time
from playwright.sync_api import sync_playwright
args = [a for a in sys.argv[1:] if not a.startswith('--')]
flags = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
port = args[0] if args else '8951'; q = args[1] if len(args) > 1 else 'debug'
top = int(flags.get('top', 30))
launch = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio", "--disable-gpu-vsync", "--disable-frame-rate-limit"]
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=launch)
    pg = b.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    cdp = pg.context.new_cdp_session(pg)
    cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 1000}); cdp.send('Profiler.start')
    t0 = time.time()
    pg.goto("http://127.0.0.1:%s/index.html?%s" % (port, q), wait_until="commit")
    steps = []; last = None
    while time.time() - t0 < 170:
        try: txt = pg.evaluate("() => { const d = document.getElementById('diag'); if (!d) return ''; const L = d.textContent.split(String.fromCharCode(10)).filter((x) => x.trim()); return (L.pop() || '').slice(0, 60); }")
        except Exception: txt = last
        if txt != last: steps.append((time.time() - t0, txt)); last = txt
        if txt and re.search('RENDER ok|ERROR', txt): break
        time.sleep(0.1)
    prof = cdp.send('Profiler.stop')['profile']
    b.close()
print("steps (s since navigation):")
for t, s in steps: print("  %6.1f  %s" % (t, s))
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
tot = sum(v for k, v in by_file.items() if k != '(idle)')
print("wall %.1f s, busy %.1f s (main thread only; workers are not in this profile)" % (wall, tot / 1e6))
for f, us in by_file.most_common(top): print("  %-30s %6.2f s" % (f[:30], us / 1e6))
print("top functions (self):")
for (f, name, line), us in by_fn.most_common(top):
    if f == '(idle)': continue
    print("  %-24s %-36s :%-5d %6.2f s" % (f[:24], name[:36], line, us / 1e6))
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
print("inclusive, files:")
for f, us in incl_file.most_common(45):
    if us / 1e6 >= 0.25: print("  %-36s %6.2f s" % (f[-36:], us / 1e6))
inc = flags.get('incl')
if inc:
    print("inclusive, functions matching '%s':" % inc)
    for (f, name, line), us in incl.most_common():
        if re.search(inc, f + ' ' + name) and us / 1e6 >= 0.15: print("  %-30s %-32s :%-5d %6.2f s" % (f[-30:], name[:32], line, us / 1e6))

# ---- per loading step: where the main thread's time went ----
tcur = 0.0; t_of = []
for sid, dt in zip(prof['samples'], prof['timeDeltas']): tcur += dt / 1e6; t_of.append((tcur, sid, dt))
bounds = [t for t, _ in steps] + [1e9]; names = [s_ for _, s_ in steps]
print("per step (self time, s):")
for i in range(len(steps)):
    a, z = bounds[i], bounds[i + 1]; c = collections.Counter()
    for t, sid, dt in t_of:
        if a <= t < z:
            cf = nodes[sid]['callFrame']; url = cf.get('url', '') or '(native)'; f = url.split('/')[-1].split('?')[0] or url
            c[(f[:20], (cf.get('functionName') or '(anon)')[:30], cf.get('lineNumber', 0) + 1)] += dt
    tot_ = sum(c.values()) / 1e6
    if tot_ < 0.3: continue
    print("  [%5.1f - %5.1f] %s" % (a, min(z, wall), names[i].encode('ascii', 'replace').decode()))
    for (f, n, l), us in c.most_common(9):
        if us / 1e6 >= 0.08: print("      %-20s %-30s :%-5d %5.2f" % (f, n, l, us / 1e6))
# ---- who calls a three.js function: the nearest ancestor outside three ----
cal = flags.get('callers')
if cal:
    out = collections.defaultdict(collections.Counter)
    for nid, us in self_us.items():
        k = nid; hit = None; chain = []
        while k is not None:
            cf = nodes[k]['callFrame']; nm = cf.get('functionName') or '(anon)'; url = cf.get('url', '')
            if hit is None and re.search(cal, nm): hit = nm
            if hit is not None and url and 'three.' not in url:
                chain.append('%s %s:%d' % (url.split('/')[-1].split('?')[0], nm, cf.get('lineNumber', 0) + 1))
                if len(chain) == 2: break
            k = parent.get(k)
        if hit: out[hit][' < '.join(chain) or '(top)'] += us
    for fn, c in out.items():
        print("callers of %s:" % fn)
        for who, us in c.most_common(12):
            if us / 1e6 >= 0.05: print("   %5.2f s  %s" % (us / 1e6, who))
