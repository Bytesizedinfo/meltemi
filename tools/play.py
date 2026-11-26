"""Scripted play check with real keyboard input in headless Edge: accelerate, steer, brake, reset.
Serve the repo first:  python -I tools/serve.py 8951 .
Usage: python -I tools/play.py [out.png]"""
import sys
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else None
state = """() => { const g = window.__game, p = g.body.rb.translation(), r = g.isl.road(p.x, p.z);
  return { kmh: +g.car.kmh().toFixed(1), x: +p.x.toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), gear: g.car.gear,
           onRoad: !!(r && r.excess < 0.5), ground: +g.isl.height(p.x, p.z).toFixed(2), steer: +g.car.steerAngle.toFixed(3) }; }"""
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", headless=True, args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"])
    pg = b.new_page(viewport={"width": 1280, "height": 720})
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=120000)
    pg.wait_for_timeout(1500)
    s0 = pg.evaluate(state); print("start        ", s0)
    pg.keyboard.down("KeyW"); pg.wait_for_timeout(5000); s1 = pg.evaluate(state); print("5 s throttle ", s1)
    pg.keyboard.down("KeyD"); pg.wait_for_timeout(700); s2 = pg.evaluate(state); pg.keyboard.up("KeyD"); print("steer right  ", s2)
    pg.keyboard.up("KeyW"); pg.keyboard.down("KeyS"); pg.wait_for_timeout(2500); s3 = pg.evaluate(state); pg.keyboard.up("KeyS"); print("2.5 s brake  ", s3)
    if out: pg.screenshot(path=out)
    pg.keyboard.press("KeyR"); pg.wait_for_timeout(1200); s4 = pg.evaluate(state); print("after reset  ", s4)
    b.close()
checks = {
    "starts at rest on the road": abs(s0["kmh"]) < 1 and s0["onRoad"],
    "accelerates under W": s1["kmh"] > 30,
    "moved along the road": abs(s1["x"] - s0["x"]) + abs(s1["z"] - s0["z"]) > 20,
    "steers right under D": s2["steer"] > 0.02,
    "slows under S": s3["kmh"] < s2["kmh"] - 15,
    "stays on the ground": abs(s3["y"] - s3["ground"]) < 1.2,
    "R puts it back on the road at rest": s4["onRoad"] and abs(s4["kmh"]) < 3,
}
for k, v in checks.items(): print(("PASS " if v else "FAIL ") + k)
if errs: print("page errors:", errs[:3])
sys.exit(0 if all(checks.values()) and not errs else 1)
