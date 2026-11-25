"""Capture the mockup views in headless Edge on the real GPU. Usage: python -I shots.py <outdir> [views...] [--size=WxH]"""
import sys, os
from playwright.sync_api import sync_playwright
args = [a for a in sys.argv[1:] if not a.startswith('--')]
out = args[0]; views = args[1:] or ['harbour', 'drive', 'lane', 'night']
size = next((a.split('=')[1] for a in sys.argv if a.startswith('--size=')), '1600x900'); w, h = map(int, size.split('x'))
tag = next((a.split('=')[1] for a in sys.argv if a.startswith('--tag=')), '')
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"])
    for v in views:
        pg = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        logs = []
        pg.on("console", lambda m: logs.append(m.type + ": " + m.text[:300]) if m.type == "error" or "INVALID" in m.text else None)
        pg.on("pageerror", lambda e: logs.append("pageerror: " + str(e)[:400]))
        pg.goto("http://127.0.0.1:8947/index.html?view=" + v, wait_until="load")
        try:
            pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=90000)
        except Exception as e:
            logs.append("timeout")
        pg.wait_for_timeout(9000)
        pg.screenshot(path=os.path.join(out, v + tag + ".png"), timeout=180000)
        print(v, "|", pg.evaluate("() => document.getElementById('diag').textContent").encode('ascii', 'replace').decode())
        for l in logs[:4]: print("   ", l.encode('ascii', 'replace').decode())
        pg.close()
    b.close()
