"""Scripted play check with real keyboard input in headless Edge: accelerate, steer, brake, reset.
Serve the repo first:  python -I tools/serve.py 8951 .
Then the rides: a hire scooter ridden 100 m along Via Marina and the San Gennaro taken out past the old jetty and back.
Then a conversation: Lena talks to her mother (T), skips lines (Enter), picks a choice (1) and reaches the end.
Then a door: Lena walks into the float workshop's street door (W), is in the archive upstairs, turns and walks back out (W).
Then a set piece: ?mission=m01 up to the archive (the beats before it skipped), Lena walks (W) round the low shelves and
hides behind them until Bebè has walked his round and gone.
Then m03's cold store: ?mission=m03 up to it, Lena in Cella 3 works the three marked spots with E (the ledger plays its
scene: Enter and 1), and walks (W) out through the ice hatch before the clock runs out.
Usage: python -I tools/play.py [out.png] [--norides] [--nostory] [--norooms] [--nopieces] [--nocold]"""
import sys, math, time
from playwright.sync_api import sync_playwright

out = next((a for a in sys.argv[1:] if not a.startswith('--')), None)
state = """() => { const g = window.__game, p = g.body.rb.translation(), r = g.isl.road(p.x, p.z);
  return { kmh: +g.car.kmh().toFixed(1), x: +p.x.toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), gear: g.car.gear,
           onRoad: !!(r && r.excess < 0.5), ground: +g.isl.height(p.x, p.z).toFixed(2), steer: +g.car.steerAngle.toFixed(3) }; }"""
RS = """() => { const g = window.__game, L = g.leads[g.active], R = L.ride, f = L.walker.feet();
  return { riding: R ? R.id : null, kind: R ? R.kind : null, x: R ? R.pos.x : f.x, z: R ? R.pos.z : f.z, yaw: R ? R.sim.yaw : 0,
    v: R ? (R.kind === 'scooter' ? R.sim.v : R.sim.u) : 0, fallen: R && R.kind === 'scooter' ? R.sim.fallen : false }; }"""
def wrap(a):
    while a > math.pi: a -= 2 * math.pi
    while a < -math.pi: a += 2 * math.pi
    return a
def steer_to(pg, s, tx, tz, held):   # A or D held toward a point (the keys a player would press)
    err = wrap(s["yaw"] - math.atan2(-(tz - s["z"]), tx - s["x"])); key = "KeyD" if err > 0.08 else "KeyA" if err < -0.08 else None
    if key != held:
        if held: pg.keyboard.up(held)
        if key: pg.keyboard.down(key)
    return key
def ride_checks(b):
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&at=226,-764,107", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2000)
    out = {}
    # a hire scooter from the rack by Nico's hut: E, ride east along Via Marina for 100 m, stop, E
    pg.evaluate("() => { const g = window.__game, L = g.leads[0], R = g.rides[0]; L.walker.place(R.pos.x + Math.cos(R.sim.yaw) * 1.2, R.pos.y, R.pos.z - Math.sin(R.sim.yaw) * 1.2, 0); }")
    pg.wait_for_timeout(800); pg.keyboard.press("KeyE"); pg.wait_for_timeout(1200); s0 = pg.evaluate(RS); print("on scooter   ", s0)
    road = pg.evaluate("() => window.__game.isl.roads.find((q) => q.id === 'via_marina').pts.filter((p) => p.x > 232 && p.x < 380).map((p) => [p.x, p.z])")
    road.sort(key=lambda q: q[0]); goals = [(227.2, -763.8)] + [tuple(q) for i, q in enumerate(road) if i % 3 == 0]
    gi, held, t0, far = 0, None, time.time(), 0; pg.keyboard.down("KeyW")
    while time.time() - t0 < 45 and s0["riding"] is not None:
        s = pg.evaluate(RS); far = max(far, math.hypot(s["x"] - s0["x"], s["z"] - s0["z"]))
        if s["riding"] is None or s["fallen"] or far > 102: break
        if s["v"] > 8.5: pg.keyboard.up("KeyW")   # about 30 km/h along the harbour front
        elif s["v"] < 7.5: pg.keyboard.down("KeyW")
        g = goals[gi]
        if (math.hypot(g[0] - s["x"], g[1] - s["z"]) < 6 or (g[0] - s["x"]) * math.cos(s["yaw"]) - (g[1] - s["z"]) * math.sin(s["yaw"]) < 0) and gi < len(goals) - 1: gi += 1
        held = steer_to(pg, s, *goals[gi], held); pg.wait_for_timeout(120)
    if held: pg.keyboard.up(held)
    pg.keyboard.up("KeyW"); pg.keyboard.down("KeyS"); pg.wait_for_timeout(2500); pg.keyboard.up("KeyS"); pg.wait_for_timeout(300)
    s1 = pg.evaluate(RS); pg.keyboard.press("KeyE"); pg.wait_for_timeout(1000); s2 = pg.evaluate(RS); print("rode, got off", round(far, 1), "m", s2, "last hit", pg.evaluate("() => window.__game.rides[0].lastHit || null"))
    out["scooter"] = s0["kind"] == "scooter" and far >= 100 and not s1["fallen"] and s1["riding"] is not None and s2["riding"] is None
    # the San Gennaro at the old jetty: E from the jetty, out past the jetty's head, round to port, back alongside, E
    if s2["riding"] is not None: pg.evaluate("() => window.__game.dismountRide()")
    pg.evaluate("() => { const g = window.__game, L = g.leads[0], R = g.rides.find((r) => r.name === 'San Gennaro'), s = R.sim; L.walker.place(s.x + Math.sin(s.yaw) * (R.spec.B / 2 + 1.1), 1.6, s.z + Math.cos(s.yaw) * (R.spec.B / 2 + 1.1), 0); }")
    pg.wait_for_timeout(1500); pg.keyboard.press("KeyE"); pg.wait_for_timeout(1200); s0 = pg.evaluate(RS); print("aboard       ", s0)
    goals = [(s0["x"] + 0.3, -850), (205, -852), (205, -885), (s0["x"], -888), None]   # out past the head, a loop to port, then down the berth's line
    gi, held, t0, minz = 0, None, time.time(), 0; pg.keyboard.down("KeyW")
    while time.time() - t0 < 150 and s0["kind"] == "boat":
        s = pg.evaluate(RS); minz = min(minz, s["z"]); g = goals[gi] or (s0["x"], s["z"] + 16)
        if goals[gi] is None:
            if s["z"] > s0["z"] - 18: break   # astern from here stops her by her berth
        elif math.hypot(g[0] - s["x"], g[1] - s["z"]) < 9: gi += 1
        held = steer_to(pg, s, *g, held); pg.wait_for_timeout(150)
    if held: pg.keyboard.up(held)
    pg.keyboard.up("KeyW"); pg.keyboard.down("KeyS"); t1 = time.time()
    while time.time() - t1 < 10 and pg.evaluate(RS)["v"] > 0.3: pg.wait_for_timeout(150)
    pg.keyboard.up("KeyS"); pg.wait_for_timeout(300)
    s1 = pg.evaluate(RS); pg.keyboard.press("KeyE"); pg.wait_for_timeout(1000); s2 = pg.evaluate(RS); print("back, ashore ", round(minz, 1), s1, s2)
    out["boat"] = s0["kind"] == "boat" and minz < -825 and math.hypot(s1["x"] - s0["x"], s1["z"] - s0["z"]) < 12 and s2["riding"] is None
    if errs: print("ride page errors:", errs[:3])
    out["errors"] = errs
    pg.close(); return out
def story_check(b):   # systems/dialogue.js: Lena walks up to her mother, T, the lines (Enter skips), a choice with 1, the end
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&time=10:00&at=806,-476,90", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    ST = "() => window.__game.dialogueState"
    pg.evaluate("() => { const g = window.__game, t = g.cast.get('teresa'), L = g.leads[0]; L.walker.place(t.x + 1.6, g.cast.surface(t.x + 1.6, t.z), t.z, -Math.PI / 2); }")
    pg.wait_for_timeout(2000); pg.keyboard.press("KeyT"); t0 = time.time(); st = None
    while time.time() - t0 < 60:
        st = pg.evaluate(ST)
        if st and st["phase"] == "choose": break
        if st and st["phase"] == "say": pg.keyboard.press("Enter")
        pg.wait_for_timeout(500)
    print("choice       ", st); chose = bool(st and st["phase"] == "choose"); pg.keyboard.press("Digit1"); t0 = time.time()
    while time.time() - t0 < 60 and pg.evaluate(ST): pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    res = pg.evaluate("() => { const g = window.__game, log = g.story.log.filter((e) => e.scene === 'm01_teresa'); return { choice: log.find((e) => e.kind === 'choice') || null, end: !!log.find((e) => e.kind === 'end'), skips: log.filter((e) => e.kind === 'skip').length, next: g.story.mission().beats.map((b) => b.objective) }; }")
    print("conversation", res, errs[:3])
    ok = chose and bool(res["choice"]) and res["choice"]["pos"] == 0 and res["end"] and res["skips"] > 0
    pg.close(); return { "ok": ok, "errors": errs }
def room_check(b):   # systems/interiors.js: walk into the workshop's door into the archive, then back out through the door inside
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&time=10:00&at=712,-500,200", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    RM = "() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(); return { room: g.interiors ? g.interiors.roomOf(0) : 'none', x: +f.x.toFixed(2), y: +f.y.toFixed(2), z: +f.z.toFixed(2) }; }"
    # Lena 2.5 m out from the street door, facing it; Tab twice puts the view behind her
    start = pg.evaluate("() => { const g = window.__game, e = g.places.get('workshop').entries[0], L = g.leads[0], nx = Math.sin(e.yaw), nz = Math.cos(e.yaw), x = e.x + nx * 2.5, z = e.z + nz * 2.5; L.walker.place(x, e.y + 0.05, z, e.yaw + Math.PI); L.prev = L.walker.feet(); L.cur = { ...L.prev }; return { x, z }; }")
    pg.wait_for_timeout(600); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(600)
    pg.keyboard.down("KeyW"); t0 = time.time(); st = pg.evaluate(RM); entered = None
    while time.time() - t0 < 12:
        st = pg.evaluate(RM)
        if st["room"] == "archive": entered = st; break
        pg.wait_for_timeout(150)
    pg.keyboard.up("KeyW"); pg.wait_for_timeout(1500); inside = pg.evaluate(RM); print("in the room  ", inside)
    # turned to face the door she came in by (a player turns the view with the mouse), Tab twice for the view behind her, W
    pg.evaluate("() => { const g = window.__game, R = g.places.room('archive'), d = R.doors[0], p = g.places.toWorld(R, d.x, d.z, { x: 0, z: 0 }), f = g.leads[0].walker.feet(); g.leads[0].walker.state.yaw = Math.atan2(p.x - f.x, p.z - f.z); }")
    pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(500)
    pg.keyboard.down("KeyW"); t0 = time.time(); out = None
    while time.time() - t0 < 12 and entered:
        st = pg.evaluate(RM)
        if st["room"] is None: out = st; break
        pg.wait_for_timeout(150)
    pg.keyboard.up("KeyW"); pg.wait_for_timeout(1200); after = pg.evaluate(RM); print("back out     ", after)
    e = pg.evaluate("() => { const e = window.__game.places.get('workshop').entries[0]; return { x: e.x, z: e.z }; }")
    near = math.hypot(after["x"] - e["x"], after["z"] - e["z"]) < 2.0 if out else False
    ok = bool(entered) and inside["room"] == "archive" and inside["y"] > entered["y"] - 0.2 and bool(out) and near
    pg.close(); return { "ok": ok, "errors": errs }
def piece_check(b):   # systems/setpieces.js: m01's archive_unseen with real keys, from the archive door to behind the low row
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&mission=m01", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    # Teresa's scene and the walk up are the checks above: skipped here; Lena at the workshop door, where the piece starts
    pg.evaluate("() => { const g = window.__game, S = g.story; for (let k = 0; k < 6; k++) { const p = S.pending()[0]; if (!p || p.beat.stub) break; S.complete(p.ref, 'ok'); } const st = g.places.get('workshop').stand, L = g.leads[0]; L.walker.place(st.x, st.y, st.z, 0); L.prev = L.walker.feet(); L.cur = { ...L.prev }; }")
    LOC = """() => { const g = window.__game, R = g.places.room('archive'), f = g.leads[0].walker.feet(), o = g.places.toLocal(R, f.x, f.z, { x: 0, z: 0 }), P = g.piece, S = g.story.pending()[0];
      return { room: g.interiors.roomOf(0), x: o.x, z: o.z, piece: P ? P.name : null, phase: P ? P.phase : null, t: P ? P.t : 0, meter: P ? P.meter : 0, next: S ? (S.beat.scene || S.beat.stub) : null }; }"""
    t0 = time.time(); s = pg.evaluate(LOC)
    while time.time() - t0 < 15 and not (s["piece"] == "archive_unseen" and s["room"] == "archive"): pg.wait_for_timeout(200); s = pg.evaluate(LOC)
    pg.wait_for_timeout(700); start = pg.evaluate(LOC); print("at the door  ", {k: start[k] for k in ("room", "piece", "phase")}, round(start["x"], 2), round(start["z"], 2))
    plan = pg.evaluate("() => { const P = window.__game.piece; return P ? { row: P.plan.row, inw: P.plan.inw } : null; }")
    def walk_to(tx, tz):   # face the point (a player turns the view with the mouse: the view goes behind her), then W until there
        pg.evaluate("([tx, tz]) => { const g = window.__game, R = g.places.room('archive'), f = g.leads[0].walker.feet(), o = g.places.toLocal(R, f.x, f.z, { x: 0, z: 0 }); g.interiors.put(o.x, o.z, Math.atan2(tx - o.x, tz - o.z), 0); }", [tx, tz])
        pg.wait_for_timeout(150); pg.keyboard.down("KeyW"); t1 = time.time(); q = pg.evaluate(LOC)
        while time.time() - t1 < 6 and math.hypot(q["x"] - tx, q["z"] - tz) > 0.3: pg.wait_for_timeout(50); q = pg.evaluate(LOC)
        pg.keyboard.up("KeyW"); return q
    hid = None
    if plan:
        r, inw = plan["row"], plan["inw"]
        walk_to(r["x0"] - 0.45, r["z"] + inw * 0.65)                                   # round the row's end
        hid = walk_to((r["x0"] + r["x1"]) / 2 - 0.3, r["z"] + inw * (r["d"] / 2 + 0.35))   # behind it, and still
    print("behind shelf ", {k: (round(v, 2) if isinstance(v, float) else v) for k, v in (hid or {}).items()})
    t0 = time.time(); worst = 0; restarted = False; s = pg.evaluate(LOC)
    while time.time() - t0 < 45 and s["piece"] == "archive_unseen":
        worst = max(worst, s["meter"]); pg.wait_for_timeout(250); s2 = pg.evaluate(LOC)
        if s2["piece"] == "archive_unseen" and s2["t"] < s["t"]: restarted = True
        s = s2
    t1 = time.time()
    while time.time() - t1 < 3 and s["piece"] is None and s["next"] == "archive_unseen": pg.wait_for_timeout(200); s = pg.evaluate(LOC)   # the story takes the outcome
    print("Bebe has gone", {"next": s["next"], "piece": s["piece"], "worstSeen": round(worst, 2), "restarted": restarted, "secs": round(time.time() - t0, 1)})
    ok = bool(hid) and hid["phase"] == "wait" and s["piece"] is None and s["next"] == "m01_archive" and not restarted
    pg.close(); return { "ok": ok, "errors": errs }
def cold_check(b):   # systems/setpieces.js: m03's cold_store with real keys: the spots (E held), the ledger's scene (Enter, 1), out by the ice hatch
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&mission=m03", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    # the quay scene is the dialogue check's kind: skipped here; Lena at the cold stores' door, where the piece starts
    pg.evaluate("() => { const g = window.__game, S = g.story; for (let k = 0; k < 6; k++) { const p = S.pending()[0]; if (!p || p.beat.stub) break; S.complete(p.ref, 'ok'); } const st = g.places.get('cold_stores').stand, L = g.leads[0]; L.walker.place(st.x, st.y, st.z, 0); L.prev = L.walker.feet(); L.cur = { ...L.prev }; }")
    LOC = """() => { const g = window.__game, R = g.places.room('cella3'), f = g.leads[0].walker.feet(), o = g.places.toLocal(R, f.x, f.z, { x: 0, z: 0 }), P = g.piece, S = g.story.pending()[0];
      return { room: g.interiors.roomOf(0), x: o.x, z: o.z, piece: P ? P.name : null, phase: P ? P.phase : null, left: P ? P.left : 0, n: P ? P.n : 0, paused: P ? P.paused : false,
        next: S ? (S.beat.scene || S.beat.stub) : null, inside: g.story.log.filter((e) => e.scene === 'm03_inside' && e.kind === 'end').length }; }"""
    t0 = time.time(); s = pg.evaluate(LOC)
    while time.time() - t0 < 20 and not (s["piece"] == "cold_store" and s["room"] == "cella3"): pg.wait_for_timeout(200); s = pg.evaluate(LOC)
    pg.wait_for_timeout(500); start = pg.evaluate(LOC); print("in Cella 3   ", {k: start[k] for k in ("room", "piece", "phase", "left")})
    spots = pg.evaluate("() => { const P = window.__game.piece; return P ? { ...P.plan.spots, hatch: P.plan.hatch } : null; }")
    def walk_to(tx, tz, until=None):   # face the point (the view goes behind her), then W until there
        pg.evaluate("([tx, tz]) => { const g = window.__game, R = g.places.room('cella3'), f = g.leads[0].walker.feet(), o = g.places.toLocal(R, f.x, f.z, { x: 0, z: 0 }); g.interiors.put(o.x, o.z, Math.atan2(tx - o.x, tz - o.z), 0); }", [tx, tz])
        pg.wait_for_timeout(150); pg.keyboard.down("KeyW"); t1 = time.time(); q = pg.evaluate(LOC)
        while time.time() - t1 < 8 and (until(q) if until else math.hypot(q["x"] - tx, q["z"] - tz) > 0.3): pg.wait_for_timeout(50); q = pg.evaluate(LOC)
        pg.keyboard.up("KeyW"); return q
    worked = []
    if spots:
        for k in ("tubs", "band", "ledger"):
            if k == "band": walk_to(-0.45, -1.45)   # round the middle tub, on the hatch side
            walk_to(spots[k]["x"], spots[k]["z"]); pg.keyboard.down("KeyE"); pg.wait_for_timeout(3300); pg.keyboard.up("KeyE"); q = pg.evaluate(LOC); worked.append(q["n"])
        t1 = time.time(); q = pg.evaluate(LOC); saw = q["paused"]
        while time.time() - t1 < 90 and (q["paused"] or time.time() - t1 < 1.5):   # the ledger's scene: lines skipped with Enter, the choice with 1
            pg.keyboard.press("Enter"); pg.wait_for_timeout(250); pg.keyboard.press("Digit1"); pg.wait_for_timeout(250); q = pg.evaluate(LOC); saw = saw or q["paused"]
        print("spots worked ", worked, "scene", saw, "inside", q["inside"], "left", round(q["left"]))
        walk_to(spots["hatch"]["x"], spots["hatch"]["z"])
        q = walk_to(spots["hatch"]["x"], -4, until=lambda q: q["room"] == "cella3")   # into the hatch: the doors fade her out onto the slip
    t1 = time.time(); s = pg.evaluate(LOC)
    while time.time() - t1 < 10 and s["piece"] == "cold_store": pg.wait_for_timeout(200); s = pg.evaluate(LOC)
    pg.wait_for_timeout(1500); s = pg.evaluate(LOC)
    print("out the hatch", {k: s[k] for k in ("room", "piece", "next", "inside")}, "secs", round(time.time() - t0, 1))
    ok = worked == [1, 2, 3] and s["room"] is None and s["piece"] is None and s["inside"] == 1 and s["next"] == "m03_caught"
    pg.close(); return { "ok": ok, "errors": errs }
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
    # ---- rides (systems/rides.js): Lena on foot at the harbour (no traffic, so the road is clear), steered by keys ----
    pg.close()   # one game page at a time (two would halve the frame rate the keys are timed against)
    rides = ride_checks(b) if "--norides" not in sys.argv else {}
    story = story_check(b) if "--nostory" not in sys.argv else {}
    rooms = room_check(b) if "--norooms" not in sys.argv else {}
    pieces = piece_check(b) if "--nopieces" not in sys.argv else {}
    cold = cold_check(b) if "--nocold" not in sys.argv else {}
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
if rides:
    checks["mounts a scooter, rides 100 m and gets off"] = rides["scooter"]
    checks["boards the gozzo, motors out past the old jetty and comes back"] = rides["boat"]
    errs += rides["errors"]
if story:
    checks["talks to a cast member, picks a choice and reaches the end"] = story["ok"]
    errs += story["errors"]
if rooms:
    checks["walks into the workshop's door, up into the archive, and back out"] = rooms["ok"]
    errs += rooms["errors"]
if pieces:
    checks["m01: hides behind the archive shelves with real keys until Bebe has gone"] = pieces["ok"]
    errs += pieces["errors"]
if cold:
    checks["m03: works the cold store's spots with real keys and leaves by the ice hatch"] = cold["ok"]
    errs += cold["errors"]
for k, v in checks.items(): print(("PASS " if v else "FAIL ") + k)
if errs: print("page errors:", errs[:3])
sys.exit(0 if all(checks.values()) and not errs else 1)
