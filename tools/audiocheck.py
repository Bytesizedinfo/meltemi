"""Offline check of the island's sound (tools/audiocheck.html: each voice rendered through an OfflineAudioContext by the
game's own graph, js/game/sound/graph.js) for a reviewer who cannot listen. Prints per voice: the level mix.js gives it
in its scene (dBA at a stated distance) and the gain that makes, the A-weighted fast maximum and the RMS it rendered at
(dBFS), the three strongest frequencies, the envelope's modulation period and the pitch cycle; checks the siren's two
strongest frequencies against the registry's tones (2 %) and the bell's strongest partials against its ratios (3 %);
saves the spectrograms of the siren, a bell stroke, cicadas, sea with wind, a scooter passing and rain as
docs/check-screens/audio-<name>-p7.webp (the others in .dev/).
Serve the repo first (python -I tools/serve.py 8951 .).
Usage: python -I tools/audiocheck.py [--calib] [--only=siren,bell] [--port=8951]"""
import sys, json, base64, os
from playwright.sync_api import sync_playwright

flags = dict((a[2:].split('=', 1) + [''])[:2] for a in sys.argv[1:] if a.startswith('--'))
port = flags.get('port', '8951'); q = []
if 'calib' in flags: q.append('calib')
if flags.get('only'): q.append('only=' + flags['only'])
REVIEW = {'siren', 'bell', 'cicadas', 'seawind', 'scooter', 'rain'}
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def checks(r):
    """siren: its two strongest frequencies are the two tones within 2 %; bell: its three strongest peaks are partials
    (within 3 % of the registry's) and stand in the registry's ratios to each other within 3 %"""
    out = {}
    by = {x["name"]: x for x in r["results"]}
    if "siren" in by:
        top = sorted(p["f"] for p in by["siren"]["peaks"][:2]); tones = sorted(r["tones"])
        out["siren"] = len(top) == 2 and all(abs(a / b - 1) < 0.02 for a, b in zip(top, tones))
    if "bell" in by:
        F, R = r["bellF"], r["bellRatio"]; pk = [p["f"] for p in by["bell"]["peaks"][:3]]
        idx = [min(range(len(F)), key=lambda i: abs(F[i] / f - 1)) for f in pk]
        near = all(abs(F[i] / f - 1) < 0.03 for i, f in zip(idx, pk)) and len(set(idx)) == len(idx) == 3
        ratios = all(abs((pk[j] / pk[0]) / (R[idx[j]] / R[idx[0]]) - 1) < 0.03 for j in range(1, len(pk)))
        out["bell"] = near and ratios
    return out

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=["--mute-audio"])
    pg = b.new_page(viewport={"width": 1100, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:%s/tools/audiocheck.html?%s" % (port, "&".join(q)), wait_until="load")
    pg.wait_for_function("() => window.__audiocheck && window.__audiocheck.done", timeout=240000)
    r = pg.evaluate("() => window.__audiocheck"); b.close()
if r.get("error") or errs: print("ERROR", r.get("error"), errs); sys.exit(1)
print("live AudioContext without a gesture:", r["liveState"], "| NORM", json.dumps(r["norm"]))
print("%-8s %6s %7s %8s %7s  %-20s %11s %6s  %s" % ("voice", "dBA", "gain", "fastmax", "rms", "peaks Hz", "env/slow s", "cyc s", "scene"))
for x in r["results"]:
    pk = " ".join("%.0f" % y["f"] for y in x["peaks"])
    print("%-8s %6.1f %7.4f %8.1f %7.1f  %-20s %11s %6s  %s" % (x["name"], x["dBA"], x["gain"], x["laf"], x["rms"], pk, "%s/%s" % (x["envPeriod"], x["slowPeriod"]), x["pitchPeriod"], x["what"]))
    if r.get("calib"): print("          trim for -12 dBFS(A): x%.3f" % (10 ** ((-12 - x["laf"]) / 20)))
    if x.get("img"):
        path = os.path.join(root, "docs", "check-screens", "audio-%s-p7.webp" % x["name"]) if x["name"] in REVIEW else os.path.join(root, ".dev", "audio-%s-p7.webp" % x["name"])
        with open(path, "wb") as f: f.write(base64.b64decode(x["img"].split(",", 1)[1]))
if not r.get("calib"):
    c = checks(r)
    for k, v in c.items(): print(("PASS " if v else "FAIL ") + {"siren": "siren: two strongest frequencies are the registry's tones within 2 %", "bell": "bell: strongest partials in the registry's ratios within 3 %"}[k])
    sys.exit(0 if all(c.values()) else 1)
