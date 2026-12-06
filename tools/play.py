"""Scripted play check with real keyboard input in headless Edge: accelerate, steer, brake, reset.
Serve the repo first:  python -I tools/serve.py 8951 .
Then the rides: a hire scooter ridden 100 m along Via Marina and the San Gennaro taken out past the old jetty and back.
Then a conversation: Lena talks to her mother (T), skips lines (Enter), picks a choice (1) and reaches the end.
Then a door: Lena walks into the float workshop's street door (W), is in the archive upstairs, turns and walks back out (W).
Then a set piece: ?mission=m01 up to the archive (the beats before it skipped), Lena walks (W) round the low shelves and
hides behind them until Bebè has walked his round and gone.
Then m03's cold store: ?mission=m03 up to it, Lena in Cella 3 works the three marked spots with E (the ledger plays its
scene: Enter and 1), and walks (W) out through the ice hatch before the clock runs out.
Then m06's delivery: ?mission=m06 up to it, Z for the hour the box is ready, Tab to Nico at the cold stores, and his 4x4
driven with W, A, D and S along Via Marina, Via Roma and Via Chiaia to the villa's stop in time (the piece's ok).
Then m08's ferry race: ?mission=m08 past the call, Tab to Nico at Chiaia, and the 4x4 driven the same way up Via Chiaia,
down Via Roma and along Via Marina to the ferry mole before the ramp lifts at 14:10 (the piece's made). Both drives run
with ?notraffic&nocrowd: the key-driving bot is not a careful driver and hit pedestrians (then the police arrest it).
Then m10: ?mission=m10 played to its last scene: for each scene the played lead (Tab) is put a few metres from its
cast (or at the door of the room they wait in, walked through with W), walks up with W, T, Enter and 1 for the choices,
and Z when the objective waits for an hour (Teresa's at 17:00, the tellings at 21:00, the bar at 06:00 next morning).
Then m12: ?mission=m12 past the scene at the abbey square, Lena walks (W, the view turned to her place) behind the
Archangel's litter and Assunta's chair through the procession's three stretches (the fades and the rest between) to the
harbour piazza.
Then a taxi shift: ?fare&notraffic&nopolice, Lena gets out (E), starts a shift from the phone (P, D D to Jobs, E), gets
back in (E) and drives her car with W, A, D and S to the islander waiting at the kerb, stops (they get in) and on to
the marked stop along Via Marina, stops (the fare is paid into her wallet).
Usage: python -I tools/play.py [out.png] [--norides] [--nostory] [--norooms] [--nopieces] [--nocold] [--nodrive] [--noferry] [--nom10] [--noproc] [--notaxi] [--noshops] [--noclothes]"""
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
def m10_check(b):   # mission 10 to its last scene with real keys: walk up to each scene's cast (W; a room by its door), T, Enter, a choice (1), Z for an hour
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&mission=m10", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    NEXT = "() => { const g = window.__game, S = g.story, p = S.pending()[0]; return !p || S.flag('m10_done') ? { done: !!S.flag('m10_done') } : { scene: p.beat.scene || p.beat.stub, held: g.setpieces.holds(p.beat) }; }"
    TGT = """(sc) => { const g = window.__game, L = ['lena', 'nico'], s = g.sceneCast(sc), who = s.cast.find((c) => !L.includes(c) && g.cast.get(c) && Number.isFinite(g.cast.get(c).x)), c = who ? g.cast.get(who) : null, t = { x: 0, z: 0 };
      const R = c ? g.places.rooms.find((r) => { g.places.toLocal(r, c.x, c.z, t); return Math.abs(t.x) < r.w / 2 && Math.abs(t.z) < r.d / 2; }) : null; const at = c || s.at; return { pov: L.indexOf(s.pov), who: who || null, x: at ? at.x : null, z: at ? at.z : null, room: R ? R.id : null }; }"""
    played, zs = [], 0
    for _ in range(16):
        n = pg.evaluate(NEXT)
        if n.get("done") or not n.get("scene"): break
        if n["held"]: pg.keyboard.press("KeyZ"); zs += 1; pg.wait_for_timeout(2500); continue   # the "wait until" objective: Z
        tgt = pg.evaluate(TGT, n["scene"])
        while pg.evaluate("() => window.__game.active") != tgt["pov"]: pg.keyboard.press("Tab"); pg.wait_for_timeout(1200)
        if not tgt["who"] and tgt["x"] is None: pg.wait_for_timeout(1500); tgt = pg.evaluate(TGT, n["scene"])   # (a scene of the two leads alone: it starts as the lead reaches its place)
        if tgt["room"]:   # to the room's door outside, W through it, then turn to them inside
            pg.evaluate("(id) => { const g = window.__game, R = g.places.room(id), e = g.places.get(R.place).entries[0]; g.goto(e.out.x, e.out.z, e.out.yaw + Math.PI); }", tgt["room"])
            pg.wait_for_timeout(1500); pg.keyboard.down("KeyW"); t1 = time.time()
            while time.time() - t1 < 6 and not pg.evaluate("() => window.__game.interiors.roomOf(window.__game.active)"): pg.wait_for_timeout(100)
            pg.keyboard.up("KeyW"); pg.wait_for_timeout(1200)
            pg.evaluate("(w) => { const g = window.__game, R = g.places.room(w.room), f = g.leads[g.active].walker.feet(), o = g.places.toLocal(R, f.x, f.z, { x: 0, z: 0 }), c = g.places.toLocal(R, w.x, w.z, { x: 0, z: 0 }); g.interiors.put(o.x, o.z, Math.atan2(c.x - o.x, c.z - o.z), g.active); }", tgt)
        else:   # a few metres off, facing them (on Tano's raised terrace: from its stand, up there with him)
            pg.evaluate("([w, pl]) => { const g = window.__game, P = pl && g.places.get(pl), x = P ? P.stand.x : w.x + 4.0, z = P ? P.stand.z : w.z + 2.0; g.goto(x, z, Math.atan2(w.x - x, w.z - z)); }", [tgt, {"m10_offer_nico": "tano_terrace"}.get(n["scene"])]); pg.wait_for_timeout(1500)
        pg.keyboard.down("KeyW"); t1 = time.time()
        while time.time() - t1 < 6 and not pg.evaluate("() => window.__game.dialogueState") and pg.evaluate("(w) => { const g = window.__game, f = g.leads[g.active].walker.feet(); return Math.hypot(f.x - w.x, f.z - w.z); }", tgt) > 1.8: pg.wait_for_timeout(60)
        pg.keyboard.up("KeyW"); pg.wait_for_timeout(400)
        if tgt["who"]: pg.keyboard.press("KeyT")
        t0 = time.time(); started = False
        while time.time() - t0 < 90:
            st = pg.evaluate("() => window.__game.dialogueState")
            if st: started = True
            if started and not st: break
            if not started and time.time() - t0 > 8: break
            if st and st["phase"] == "choose": pg.keyboard.press("Digit1")
            elif st and st["phase"] == "say": pg.keyboard.press("Enter")
            pg.wait_for_timeout(350)
        played.append([n["scene"], tgt["who"], tgt["room"], started]); print("  scene", played[-1], flush=True); pg.wait_for_timeout(800)
    res = pg.evaluate("() => { const g = window.__game, S = g.story; return { done: !!S.flag('m10_done'), ends: S.log.filter((e) => e.kind === 'end').map((e) => e.scene), clock: Math.round(g.clock) }; }")
    print("m10          ", played, "Z", zs, res, errs[:3])
    ok = res["done"] and zs >= 2 and all(p[3] for p in played) and "m10_marisa" in res["ends"]
    pg.close(); return { "ok": ok, "errors": errs }
def proc_check(b):   # systems/setpieces.js: m12's procession with real keys: Lena keeps her place behind the litter (W, the view turned to it) to the harbour piazza
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&mission=m12", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    # the scene at the abbey square is the dialogue check's kind: skipped here; the procession then starts at the square
    pg.evaluate("() => { const S = window.__game.story, p = S.pending()[0]; if (p && p.beat.scene === 'm12_procession') S.complete(p.ref, 'ok'); }")
    LOC = """() => { const g = window.__game, P = g.piece, f = g.leads[0].walker.feet(), S = g.story.pending()[0];
      return { piece: P ? P.name : null, x: f.x, z: f.z, sx: P && P.slot ? P.slot.x : 0, sz: P && P.slot ? P.slot.z : 0, held: P ? !!P.held : false, s: P ? P.s : 0, i: P ? P.i : 0, phase: P ? P.phase : null, next: S ? (S.beat.scene || S.beat.stub) : null }; }"""
    t0 = time.time(); s = pg.evaluate(LOC)
    while time.time() - t0 < 15 and s["piece"] != "procession": pg.wait_for_timeout(200); s = pg.evaluate(LOC)
    pg.wait_for_timeout(1500); start = pg.evaluate(LOC); print("procession   ", {k: start[k] for k in ("piece", "phase", "i")}, round(start["s"], 1))
    w_down = False; holds = 0; was_held = False; stretches = set(); t1 = time.time(); last = (s["x"], s["z"], time.time()); side = "KeyD"; steps_round = 0
    while time.time() - t1 < 420 and s["piece"] == "procession":
        s = pg.evaluate(LOC); stretches.add(s["i"])
        if s["held"] and not was_held: holds += 1
        was_held = s["held"]; d = math.hypot(s["sx"] - s["x"], s["sz"] - s["z"])
        if d > 0.8: pg.evaluate("(a) => window.__game.face(a)", math.atan2(s["sx"] - s["x"], s["sz"] - s["z"]))   # the view turned to her place (the mouse)
        want = d > 0.8
        if want != w_down: (pg.keyboard.down if want else pg.keyboard.up)("KeyW"); w_down = want
        if not w_down or math.hypot(s["x"] - last[0], s["z"] - last[1]) > 0.3: last = (s["x"], s["z"], time.time())
        elif time.time() - last[2] > 1.0:   # walking into a table or a bollard: a step to the side, as a player would
            pg.keyboard.down(side); pg.wait_for_timeout(900); pg.keyboard.up(side); steps_round += 1; last = (s["x"], s["z"], time.time())
            if steps_round % 4 == 0: side = "KeyA" if side == "KeyD" else "KeyD"
        if "--verbose" in sys.argv and int(time.time() - t1) % 15 == 0: print("  ", round(time.time() - t1), {k: (round(v, 1) if isinstance(v, float) else v) for k, v in s.items()}, round(d, 1), flush=True)
        pg.wait_for_timeout(120)
    if w_down: pg.keyboard.up("KeyW")
    t2 = time.time()
    while time.time() - t2 < 4 and s["next"] == "procession": pg.wait_for_timeout(200); s = pg.evaluate(LOC)   # the story takes the outcome
    end = pg.evaluate("() => { const g = window.__game, f = g.leads[0].walker.feet(), P = g.places.get('piazza_marina'); return Math.hypot(f.x - P.x, f.z - P.z); }")
    print("at the piazza", {"next": s["next"], "piece": s["piece"], "stretches": sorted(stretches), "holds": holds, "sidesteps": steps_round, "toPiazzaM": round(end), "secs": round(time.time() - t1, 1)})
    ok = s["piece"] is None and s["next"] in ("m12_expose", "m12_takeover") and sorted(stretches) == [0, 1, 2] and end < 40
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
def drive_check(b, m="m06", piece="delivery_drive", way="deliveryWay", outcome="ok", after="m06_delivery", at="cold_stores", wait=True):
    # systems/setpieces.js: m06's delivery_drive with real keys: Z for the hour, Tab to Nico, his 4x4 driven by W, A, D and S
    # from the cold stores to the villa's stop; m08's ferry_race (Tab to Nico at Chiaia, the same driving from Chiaia to the
    # ferry mole's root before the ramp lifts)
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&nocrowd&mission=" + m, wait_until="load")   # (the road clear, as the other checks)
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    # the scenes before it are the dialogue check's kind: skipped here; Nico where the drive starts
    pg.evaluate("(at) => { const g = window.__game, S = g.story; for (let k = 0; k < 8; k++) { const p = S.pending()[0]; if (!p || p.beat.stub) break; S.complete(p.ref, 'ok'); } const st = g.places.get(at).stand, L = g.leads[1]; L.walker.place(st.x, st.y, st.z, 0); L.prev = L.walker.feet(); L.cur = { ...L.prev }; }", at)
    pg.keyboard.press("Tab"); pg.wait_for_timeout(1200)
    if wait: pg.keyboard.press("KeyZ")   # the box is ready at its hour: Z waits for it
    CS = """() => { const g = window.__game, c = g.leads[1].car, P = g.piece, S = g.story.pending()[0], last = g.story.log.filter((e) => e.kind === 'piece').slice(-1)[0];
      const t = c ? c.body.rb.translation() : null, r = c ? c.body.rb.rotation() : null;
      return { piece: P ? P.name : null, car: !!c, x: t ? t.x : 0, z: t ? t.z : 0, yaw: r ? 2 * Math.atan2(r.y, r.w) : 0, v: c ? c.sim.vf : 0, clock: g.clock, next: S ? (S.beat.scene || S.beat.stub) : null, last: last ? last.outcome : null }; }"""
    t0 = time.time(); s = pg.evaluate(CS)
    while time.time() - t0 < 30 and not (s["piece"] == piece and s["car"]): pg.wait_for_timeout(300); s = pg.evaluate(CS)
    pg.wait_for_timeout(1500); s0 = pg.evaluate(CS); print("at the wheel ", {k: (round(v, 1) if isinstance(v, float) else v) for k, v in s0.items()})
    way = pg.evaluate("() => window.__game." + way) or []
    goals = []   # the way every 6 m
    for i in range(len(way) - 1):
        (ax, az), (bx, bz) = way[i], way[i + 1]; n = max(1, int(math.hypot(bx - ax, bz - az) / 6))
        for k in range(n): goals.append((ax + (bx - ax) * k / n, az + (bz - az) * k / n))
    if way: goals.append(tuple(way[-1]))
    def bend(i):   # how much the way turns over the next 30 m
        if i + 5 >= len(goals): return 0
        a = math.atan2(goals[i + 1][1] - goals[i][1], goals[i + 1][0] - goals[i][0]); b2 = math.atan2(goals[i + 5][1] - goals[i + 4][1], goals[i + 5][0] - goals[i + 4][0]); return abs(wrap(b2 - a))
    # pure pursuit by keys: the goal a lookahead ahead along the way; A or D held for a large error, tapped for a small
    # one; stuck against a wall: back off with the wheel the other way (R, the reset, after repeated tries at one spot)
    gi, t1, stuckT, resets, s, trace, lastT, gas, backs = 0, time.time(), time.time(), [], s0, [], 0, False, []
    def key(k, on):
        if on: pg.keyboard.down(k)
        else: pg.keyboard.up(k)
    while goals and time.time() - t1 < 420:
        s = pg.evaluate(CS)
        if s["piece"] != piece: break
        d = lambda q: math.hypot(q[0] - s["x"], q[1] - s["z"])
        while gi < len(goals) - 1 and (d(goals[gi]) < 6 or (d(goals[gi]) < 20 and d(goals[gi + 1]) < d(goals[gi]))): gi += 1
        look = max(10.0, 1.4 * abs(s["v"])); ti = gi
        while ti < len(goals) - 1 and d(goals[ti]) < look: ti += 1
        want = 4.5 if bend(gi) > 0.35 else 8.0
        if s["v"] < want - 0.5 and not gas: key("KeyW", True); gas = True
        elif s["v"] > want and gas: key("KeyW", False); gas = False
        key("KeyS", s["v"] > want + 2.0)
        err = wrap(s["yaw"] - math.atan2(-(goals[ti][1] - s["z"]), goals[ti][0] - s["x"])); k = "KeyD" if err > 0 else "KeyA"; o = "KeyA" if err > 0 else "KeyD"
        key(o, False)
        if abs(err) > 0.22: key(k, True); pg.wait_for_timeout(60)
        elif abs(err) > 0.04: key(k, True); pg.wait_for_timeout(35); key(k, False); pg.wait_for_timeout(25)
        else: key(k, False); pg.wait_for_timeout(60)
        if time.time() - lastT > 3: lastT = time.time(); trace.append((round(lastT - t1), round(s["x"]), round(s["z"]), round(s["v"], 1), gi))
        if abs(s["v"]) > 0.8: stuckT = time.time()
        elif time.time() - stuckT > 2.5:
            here = sum(1 for b in backs if math.hypot(b[0] - s["x"], b[1] - s["z"]) < 6); backs.append((s["x"], s["z"]))
            for q in ("KeyW", "KeyA", "KeyD"): key(q, False)
            gas = False
            if here >= 3: pg.keyboard.press("KeyR"); resets.append((round(s["x"]), round(s["z"]), gi))
            else: key("KeyS", True); key(o, True); pg.wait_for_timeout(1300); key("KeyS", False); key(o, False)
            stuckT = time.time()
    print("trace        ", trace[::3], "backs", len(backs))
    for k in ("KeyW", "KeyS", "KeyA", "KeyD"): pg.keyboard.up(k)
    t2 = time.time(); s = pg.evaluate(CS)
    while time.time() - t2 < 5 and s["next"] == piece: pg.wait_for_timeout(200); s = pg.evaluate(CS)
    print("arrived      ", {"next": s["next"], "outcome": s["last"], "clock": round(s["clock"]), "resets": resets, "secs": round(time.time() - t1, 1), "goal": gi, "of": len(goals)})
    ok = s0["car"] and s0["piece"] == piece and s["last"] == outcome and s["next"] == after
    pg.close(); return { "ok": ok, "errors": errs }
def taxi_check(b):   # systems/economy.js: a taxi shift with real keys: E out of Lena's car, P, D D to the phone's Jobs, E starts the shift, P, E back in; ?fare brings the first fare at once, near and with a short ride; the car driven by W, A, D and S over the lanes to the fare (stopped beside them: they get in) and to the marked door (stopped: paid)
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&fresh&notraffic&nopolice&fare&time=10:30", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    JS = """() => { const g = window.__game, L = g.leads[g.active], c = L.car, J = g.econ.job(), t = c ? c.body.rb.translation() : L.cur, r = c ? c.body.rb.rotation() : null;
      return { car: !!c, x: t.x, z: t.z, yaw: r ? 2 * Math.atan2(r.y, r.w) : 0, v: c ? c.sim.vf : 0, phase: J ? J.phase : null, why: J ? J.why : '', tx: J ? (J.phase === 'ride' ? J.bx : J.ax) : 0, tz: J ? (J.phase === 'ride' ? J.bz : J.az) : 0, n: J ? J.n : 0, earned: J ? J.earned : 0, last: J ? J.last : 0, money: g.economy.money(g.active) }; }"""
    s0 = pg.evaluate(JS)
    for k, ms in (("KeyE", 1500), ("KeyP", 700), ("KeyD", 300), ("KeyD", 300), ("KeyE", 700), ("KeyP", 700), ("KeyE", 1500)): pg.keyboard.press(k); pg.wait_for_timeout(ms)
    s1 = pg.evaluate(JS); print("shift        ", {k: (round(v, 1) if isinstance(v, float) else v) for k, v in s1.items()})
    def key(k, on):
        if on: pg.keyboard.down(k)
        else: pg.keyboard.up(k)
    def leg(until):   # drive the job's way (pure pursuit by keys, as drive_check) and stop at its end
        t0 = time.time(); s = pg.evaluate(JS)
        while time.time() - t0 < 20 and s["phase"] not in until[0]: pg.wait_for_timeout(300); s = pg.evaluate(JS)
        def plan():   # the way the job's target has now, a goal every 6 m
            way = pg.evaluate("() => window.__game.econ.way()") or []; goals = []
            for i in range(len(way) - 1):
                (ax, az), (bx, bz) = way[i], way[i + 1]; n = max(1, int(math.hypot(bx - ax, bz - az) / 6))
                for k in range(n): goals.append((ax + (bx - ax) * k / n, az + (bz - az) * k / n))
            if way: goals.append(tuple(way[-1]))
            return goals
        goals = plan(); gi, t1, gas, stuckT, replan = 0, time.time(), False, time.time(), time.time()
        while goals and time.time() - t1 < 180:
            s = pg.evaluate(JS)
            if s["phase"] in until[1]: break
            if time.time() - replan > 3 and math.hypot(goals[-1][0] - s["tx"], goals[-1][1] - s["tz"]) > 8: goals = plan() or goals; gi = 0; replan = time.time()   # the fare walked on
            d = lambda q: math.hypot(q[0] - s["x"], q[1] - s["z"]); left = math.hypot(s["tx"] - s["x"], s["tz"] - s["z"])   # to the fare or the door as the job has it
            while gi < len(goals) - 1 and (d(goals[gi]) < 6 or (d(goals[gi]) < 20 and d(goals[gi + 1]) < d(goals[gi]))): gi += 1
            look = max(10.0, 1.4 * abs(s["v"])); ti = gi
            while ti < len(goals) - 1 and d(goals[ti]) < look: ti += 1
            turn = abs(wrap(s["yaw"] - math.atan2(-(goals[ti][1] - s["z"]), goals[ti][0] - s["x"])))   # a sharp turn (the U-turn that starts a ride in a narrow street) at walking pace: a wall touched at 5 m/s is a crash to the meter
            want = 0 if left < 5.5 else min(4.0, max(2.0, left * 0.35), 2.5 if turn > 0.5 else 9.0)   # 4 m/s at most: with the keys' overshoot still under the 5 m/s a crash must lose at once
            if s["v"] < want - 0.5 and not gas: key("KeyW", True); gas = True
            elif s["v"] > want and gas: key("KeyW", False); gas = False
            key("KeyS", s["v"] > want + 1.0)
            err = wrap(s["yaw"] - math.atan2(-(goals[ti][1] - s["z"]), goals[ti][0] - s["x"])); k = "KeyD" if err > 0 else "KeyA"; o = "KeyA" if err > 0 else "KeyD"
            key(o, False)
            if left < 5.5: key(k, False); pg.wait_for_timeout(60)
            elif abs(err) > 0.22: key(k, True); pg.wait_for_timeout(60)
            elif abs(err) > 0.04: key(k, True); pg.wait_for_timeout(35); key(k, False); pg.wait_for_timeout(25)
            else: key(k, False); pg.wait_for_timeout(60)
            if abs(s["v"]) > 0.8 or left < 5.5: stuckT = time.time()
            elif time.time() - stuckT > 2.5:
                for q in ("KeyW", "KeyA", "KeyD"): key(q, False)
                gas = False; key("KeyS", True); key(o, True); pg.wait_for_timeout(1300); key("KeyS", False); key(o, False); stuckT = time.time()
        for k in ("KeyW", "KeyS", "KeyA", "KeyD"): pg.keyboard.up(k)
        t2 = time.time(); s = pg.evaluate(JS)
        while time.time() - t2 < 4 and s["phase"] not in until[1]: pg.wait_for_timeout(200); s = pg.evaluate(JS)
        print("leg          ", {"phase": s["phase"], "left": round(math.hypot(s["tx"] - s["x"], s["tz"] - s["z"]), 1), "why": s["why"], "secs": round(time.time() - t1, 1), "goal": gi, "of": len(goals), "n": s["n"], "last": s["last"]})
        return s
    s2 = leg((("pickup",), ("ride",)))
    s3 = leg((("ride",), ("wait",)))
    print("paid         ", {"fares": s3["n"], "fare": s3["last"], "money": [s0["money"], s3["money"]]})
    ok = s1["car"] and s1["phase"] in ("wait", "pickup") and s2["phase"] == "ride" and s3["n"] == 1 and s3["last"] >= 9 and abs(s3["money"] - s0["money"] - s3["last"]) < 0.005
    pg.close(); return { "ok": ok, "errors": errs }
def shops_check(b):   # systems/shops.js with real keys: Lena put 3.5 m out from the nearest open bar, facing it, walks up with W (its chip shows), E opens the counter, E buys the espresso (the first row): the wallet drops by its price and the clock moves on by its minutes; A leaves; then the clock set past the bar's closing: E there refuses (no counter, the wallet unchanged)
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&notraffic&nopolice&time=10:00", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    ST = """() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), n = g.shops.near(f.x, f.z), P = g.shops.panel(), chip = [...document.querySelectorAll('#hud .ui-tl .chip')].filter((c) => !c.hidden).map((c) => c.textContent).join(' | ');
      return { x: +f.x.toFixed(2), z: +f.z.toFixed(2), near: n ? n.id : null, panel: P ? P.id : null, last: g.shops.last, money: g.economy.money(0), clock: +g.shopClock.toFixed(1), chip }; }"""
    bar = pg.evaluate("""() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), d = (s) => Math.hypot(s.x - f.x, s.z - f.z), mole = g.places.get('ferry_mole');
      const s = g.shops.list().filter((s) => s.kind === 4 && g.shops.open(s) && (!mole || Math.hypot(s.x - mole.x, s.z - mole.z) > 12)).sort((a, c) => d(a) - d(c))[0];
      const x = s.x + s.nx * 3.5, z = s.z + s.nz * 3.5; L.walker.place(x, Math.max(g.isl.height(x, z), s.y - 1.3) + 0.15, z, Math.atan2(-s.nx, -s.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      return { id: s.id, name: s.name, price: g.economy.price('espresso') }; }""")
    pg.wait_for_timeout(800); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(700)   # the view behind her
    pg.keyboard.down("KeyW"); t0 = time.time(); s1 = pg.evaluate(ST)
    while time.time() - t0 < 8 and s1["near"] != bar["id"]: pg.wait_for_timeout(100); s1 = pg.evaluate(ST)
    pg.wait_for_timeout(250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(900); s1 = pg.evaluate(ST); print("at the bar   ", bar["name"], {k: s1[k] for k in ("near", "chip", "money", "clock")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(700); s2 = pg.evaluate(ST); print("counter      ", {k: s2[k] for k in ("panel", "last")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(2500); s3 = pg.evaluate(ST); print("espresso     ", {k: s3[k] for k in ("last", "money", "clock")})
    pg.keyboard.press("KeyA"); pg.wait_for_timeout(400)
    pg.evaluate("() => { window.__game.shopClock = 3 * 60; }"); pg.wait_for_timeout(900)   # 03:00: the bar shut at about 01:00
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(900); s4 = pg.evaluate(ST); print("after closing", {k: s4[k] for k in ("near", "panel", "last", "money", "chip")})
    ok = (s1["near"] == bar["id"] and bar["name"] in s1["chip"] and s2["panel"] == bar["id"] and s3["last"] and s3["last"]["what"] == "bought" and s3["last"]["item"] == "espresso"
          and abs(s3["money"] - (s1["money"] - bar["price"])) < 0.005 and s3["clock"] >= s2["clock"] + 2.5
          and s4["panel"] is None and s4["last"]["what"] == "closed" and s4["last"]["id"] == bar["id"] and abs(s4["money"] - s3["money"]) < 0.005 and "closed" in s4["chip"])
    pg.close(); return { "ok": ok, "errors": errs }

def clothes_check(b):   # systems/clothes.js with real keys: E out of the car, W up to an open clothes shop, E the counter, E buys the first outfit (the wallet drops by its price, the look has the grafted body), the save on hide, a reload: still worn
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&notraffic&nopolice", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(1200)   # out of her car
    ST = """() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), n = g.shops.near(f.x, f.z), P = g.shops.panel(); let body = null; L.look.root.traverse((o) => { if (o.isSkinnedMesh && o.name.endsWith('_body')) body = o.name; });
      return { car: !!L.car, x: +f.x.toFixed(2), z: +f.z.toFixed(2), near: n ? n.id : null, panel: P ? P.id : null, last: g.shops.last, money: g.economy.money(0), clock: +g.shopClock.toFixed(1), wearing: g.clothes.wearing(0), body, ms: g.clothes.lastMs }; }"""
    s0 = pg.evaluate(ST); print("out of the car", {k: s0[k] for k in ("car", "money", "wearing", "body")})
    pg.evaluate("() => { window.__game.shopClock = 10 * 60 + 30; }"); pg.wait_for_timeout(400)   # mid-morning: the shops open
    shop = pg.evaluate("""() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), d = (s) => Math.hypot(s.x - f.x, s.z - f.z), mole = g.places.get('ferry_mole');
      const s = g.shops.list().filter((s) => s.type === 'clothes' && g.shops.open(s) && (!mole || Math.hypot(s.x - mole.x, s.z - mole.z) > 12) && g.clothes.stock(s).length).sort((a, c) => d(a) - d(c))[0];
      const x = s.x + s.nx * 3.5, z = s.z + s.nz * 3.5; L.walker.place(x, Math.max(g.isl.height(x, z), s.y - 1.3) + 0.15, z, Math.atan2(-s.nx, -s.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      const first = g.clothes.stock(s).find((id) => !id.startsWith('m') && !id.startsWith('bm'));
      return { id: s.id, name: s.name, first, price: g.clothes.price(first) }; }""")
    pg.wait_for_timeout(800); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(700)   # the view behind her
    pg.keyboard.down("KeyW"); t0 = time.time(); s1 = pg.evaluate(ST)
    while time.time() - t0 < 8 and s1["near"] != shop["id"]: pg.wait_for_timeout(100); s1 = pg.evaluate(ST)
    pg.wait_for_timeout(250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(900); s1 = pg.evaluate(ST); print("at the shop   ", shop, {k: s1[k] for k in ("near", "money", "clock")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(700); s2 = pg.evaluate(ST); print("counter       ", {k: s2[k] for k in ("panel", "last")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(3000); s3 = pg.evaluate(ST); print("bought        ", {k: s3[k] for k in ("last", "money", "clock", "wearing", "body", "ms")})
    pg.keyboard.press("KeyA"); pg.wait_for_timeout(400)
    pg.evaluate("() => dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)   # the save the game makes when the page is hidden
    pg.reload(wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(4000)
    s4 = pg.evaluate(ST); print("after reload  ", {k: s4[k] for k in ("money", "wearing", "body", "car")})
    ok = (not s0["car"] and s1["near"] == shop["id"] and s2["panel"] == shop["id"] and s3["last"] and s3["last"]["what"] == "bought" and s3["last"]["item"] == "cl_" + shop["first"]
          and abs(s3["money"] - (s1["money"] - shop["price"])) < 0.005 and s3["wearing"] == shop["first"] and s3["body"] == shop["first"] + "_body" and s3["clock"] >= s2["clock"] + 10
          and s4["wearing"] == shop["first"] and s4["body"] == shop["first"] + "_body" and abs(s4["money"] - s3["money"]) < 0.005)
    pg.close(); return { "ok": ok, "errors": errs }

def looks_check(b):   # systems/looks.js with real keys: E out of the car, W up to an open optician, E the counter, E buys the first sunglasses (the wallet drops by its price, the look has the accessory mesh), A leaves, C takes them off and C puts them on (each after a moment), the save on hide, a reload: still worn
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&notraffic&nopolice", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(1200)   # out of her car
    ST = """() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), n = g.shops.near(f.x, f.z), P = g.shops.panel(), m = L.look.root.getObjectByName('accessories');
      return { car: !!L.car, near: n ? n.id : null, panel: P ? P.id : null, last: g.shops.last, money: g.economy.money(0), clock: +g.shopClock.toFixed(1), face: g.looks.worn(0).face, own: g.looks.owned(0),
        mesh: !!(m && m.visible && m.geometry.attributes.position.count > 3), verts: m ? m.geometry.attributes.position.count : 0 }; }"""
    s0 = pg.evaluate(ST); print("out of the car", {k: s0[k] for k in ("car", "money", "face", "mesh")})
    pg.evaluate("() => { window.__game.shopClock = 10 * 60 + 30; }"); pg.wait_for_timeout(400)   # mid-morning: the shops open
    shop = pg.evaluate("""() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), d = (s) => Math.hypot(s.x - f.x, s.z - f.z), mole = g.places.get('ferry_mole');
      const s = g.shops.list().filter((s) => s.trade === 'optician' && g.shops.open(s) && (!mole || Math.hypot(s.x - mole.x, s.z - mole.z) > 12)).sort((a, c) => d(a) - d(c))[0];
      const x = s.x + s.nx * 3.5, z = s.z + s.nz * 3.5; L.walker.place(x, Math.max(g.isl.height(x, z), s.y - 1.3) + 0.15, z, Math.atan2(-s.nx, -s.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      return { id: s.id, name: s.name, price: g.economy.price('acc_sunglasses') }; }""")
    pg.wait_for_timeout(800); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(700)   # the view behind her
    pg.keyboard.down("KeyW"); t0 = time.time(); s1 = pg.evaluate(ST)
    while time.time() - t0 < 8 and s1["near"] != shop["id"]: pg.wait_for_timeout(100); s1 = pg.evaluate(ST)
    pg.wait_for_timeout(250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(900); s1 = pg.evaluate(ST); print("at the optician", shop, {k: s1[k] for k in ("near", "money", "clock")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(700); s2 = pg.evaluate(ST); print("counter       ", {k: s2[k] for k in ("panel", "last")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(2500); s3 = pg.evaluate(ST); print("bought        ", {k: s3[k] for k in ("last", "money", "clock", "face", "mesh", "verts")})
    pg.keyboard.press("KeyA"); pg.wait_for_timeout(600)
    pg.keyboard.press("KeyC"); pg.wait_for_timeout(2600); s4 = pg.evaluate(ST); print("C: off       ", {k: s4[k] for k in ("face", "mesh")})
    pg.keyboard.press("KeyC"); pg.wait_for_timeout(2600); s5 = pg.evaluate(ST); print("C: on        ", {k: s5[k] for k in ("face", "mesh")})
    pg.evaluate("() => dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)   # the save the game makes when the page is hidden
    pg.reload(wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(4000)
    s6 = pg.evaluate(ST); print("after reload  ", {k: s6[k] for k in ("money", "face", "own", "mesh", "car")})
    ok = (not s0["car"] and s0["face"] is None and not s0["mesh"] and s1["near"] == shop["id"] and s2["panel"] == shop["id"] and s3["last"] and s3["last"]["what"] == "bought" and s3["last"]["item"] == "lk_shades_round"
          and abs(s3["money"] - (s1["money"] - shop["price"])) < 0.005 and s3["face"] == "shades_round" and s3["mesh"]
          and s4["face"] is None and not s4["mesh"] and s5["face"] == "shades_round" and s5["mesh"]
          and s6["face"] == "shades_round" and s6["mesh"] and "shades_round" in s6["own"] and abs(s6["money"] - s5["money"]) < 0.005)
    pg.close(); return { "ok": ok, "errors": errs }

def property_check(b):   # systems/property.js with real keys: Lena (given an outfit through ?wear and changed out of it through ctx.clothes) put 4 m out from her home's door at 21:00, walks up with W (the door's chip shows), E the home's panel, E sleeps until morning (the clock reads the morning hour, the calendar is the next day), S S to the outfit, E changes into it
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&nostory&notraffic&nopolice&wear=lena:f02", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    ST = """() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), d = g.property.at(f.x, f.z), P = g.property.panel(), chip = [...document.querySelectorAll('#hud .ui-tl .chip')].filter((c) => !c.hidden).map((c) => c.textContent).join(' | ');
      return { active: g.active, y: +f.y.toFixed(2), x: +f.x.toFixed(2), z: +f.z.toFixed(2), at: d ? d.id : null, panel: P ? P.id : null, last: g.property.last, clock: +g.propClock.toFixed(1), date: g.calendar.key, wearing: g.clothes.wearing(0), owned: g.clothes.owned(0), chip }; }"""
    home = pg.evaluate("""() => { const g = window.__game, L = g.leads[0], h = g.property.homes(0).find((d) => d.kind === 'home');
      g.clothes.wear('lena', null); g.propClock = 21 * 60;   // the outfit stays in her wardrobe; the evening
      const x = h.x + h.nx * 3.5, z = h.z + h.nz * 3.5; L.walker.place(x, Math.max(g.isl.height(x, z), h.y) + 0.3, z, Math.atan2(-h.nx, -h.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      const c = g.calendar, t = new Date(Date.UTC(c.y, c.m - 1, c.d + 1));
      return { id: h.id, label: h.label, hx: h.x, hz: h.z, x0: x, z0: z, wake: g.property.wake, date: c.key, next: t.toISOString().slice(0, 10) }; }""")
    # the ground colliders there stream in around her (the world system): she is put down again until she stands at the door's height (a fixed wait was too short on a busy laptop)
    PUT = """() => { const g = window.__game, L = g.leads[0], h = g.property.homes(0).find((d) => d.kind === 'home'), x = h.x + h.nx * 3.5, z = h.z + h.nz * 3.5, y = Math.max(g.isl.height(x, z), h.y);
      const f = L.walker.feet(), stood = Math.hypot(f.x - x, f.z - z) < 0.3 && Math.abs(f.y - y) < 0.25;
      if (!stood) { L.walker.place(x, y + 0.3, z, Math.atan2(-h.nx, -h.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev }; }
      return stood; }"""
    t0 = time.time(); stood = 0
    while time.time() - t0 < 20 and stood < 2: pg.wait_for_timeout(700); stood = stood + 1 if pg.evaluate(PUT) else 0
    print("put down     ", {"stood": stood, "secs": round(time.time() - t0, 1)}, pg.evaluate("() => { const g = window.__game, L = g.leads[0], h = g.property.homes(0).find((d) => d.kind === 'home'), f = L.walker.feet(); return { feetY: +f.y.toFixed(2), doorY: +h.y.toFixed(2), groundY: +g.isl.height(f.x, f.z).toFixed(2) }; }"))
    pg.wait_for_timeout(800); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(700)   # the view behind her
    pg.keyboard.down("KeyW"); t0 = time.time(); s1 = pg.evaluate(ST)
    while time.time() - t0 < 8 and s1["near"] != bar["id"]: pg.wait_for_timeout(100); s1 = pg.evaluate(ST)
    pg.wait_for_timeout(250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(900); s1 = pg.evaluate(ST); print("at the bar   ", bar["name"], {k: s1[k] for k in ("near", "chip", "money", "clock")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(700); s2 = pg.evaluate(ST); print("counter      ", {k: s2[k] for k in ("panel", "last")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(2500); s3 = pg.evaluate(ST); print("espresso     ", {k: s3[k] for k in ("last", "money", "clock")})
    pg.keyboard.press("KeyA"); pg.wait_for_timeout(400)
    pg.evaluate("() => { window.__game.shopClock = 3 * 60; }"); pg.wait_for_timeout(900)   # 03:00: the bar shut at about 01:00
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(900); s4 = pg.evaluate(ST); print("after closing", {k: s4[k] for k in ("near", "panel", "last", "money", "chip")})
    ok = (s1["near"] == bar["id"] and bar["name"] in s1["chip"] and s2["panel"] == bar["id"] and s3["last"] and s3["last"]["what"] == "bought" and s3["last"]["item"] == "espresso"
          and abs(s3["money"] - (s1["money"] - bar["price"])) < 0.005 and s3["clock"] >= s2["clock"] + 2.5
          and s4["panel"] is None and s4["last"]["what"] == "closed" and s4["last"]["id"] == bar["id"] and abs(s4["money"] - s3["money"]) < 0.005 and "closed" in s4["chip"])
    pg.close(); return { "ok": ok, "errors": errs }

def clothes_check(b):   # systems/clothes.js with real keys: E out of the car, W up to an open clothes shop, E the counter, E buys the first outfit (the wallet drops by its price, the look has the grafted body), the save on hide, a reload: still worn
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&notraffic&nopolice", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(1200)   # out of her car
    ST = """() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), n = g.shops.near(f.x, f.z), P = g.shops.panel(); let body = null; L.look.root.traverse((o) => { if (o.isSkinnedMesh && o.name.endsWith('_body')) body = o.name; });
      return { car: !!L.car, x: +f.x.toFixed(2), z: +f.z.toFixed(2), near: n ? n.id : null, panel: P ? P.id : null, last: g.shops.last, money: g.economy.money(0), clock: +g.shopClock.toFixed(1), wearing: g.clothes.wearing(0), body, ms: g.clothes.lastMs }; }"""
    s0 = pg.evaluate(ST); print("out of the car", {k: s0[k] for k in ("car", "money", "wearing", "body")})
    pg.evaluate("() => { window.__game.shopClock = 10 * 60 + 30; }"); pg.wait_for_timeout(400)   # mid-morning: the shops open
    shop = pg.evaluate("""() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), d = (s) => Math.hypot(s.x - f.x, s.z - f.z), mole = g.places.get('ferry_mole');
      const s = g.shops.list().filter((s) => s.type === 'clothes' && g.shops.open(s) && (!mole || Math.hypot(s.x - mole.x, s.z - mole.z) > 12) && g.clothes.stock(s).length).sort((a, c) => d(a) - d(c))[0];
      const x = s.x + s.nx * 3.5, z = s.z + s.nz * 3.5; L.walker.place(x, Math.max(g.isl.height(x, z), s.y - 1.3) + 0.15, z, Math.atan2(-s.nx, -s.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      const first = g.clothes.stock(s).find((id) => !id.startsWith('m') && !id.startsWith('bm'));
      return { id: s.id, name: s.name, first, price: g.clothes.price(first) }; }""")
    pg.wait_for_timeout(800); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(700)   # the view behind her
    pg.keyboard.down("KeyW"); t0 = time.time(); s1 = pg.evaluate(ST)
    while time.time() - t0 < 8 and s1["near"] != shop["id"]: pg.wait_for_timeout(100); s1 = pg.evaluate(ST)
    pg.wait_for_timeout(250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(900); s1 = pg.evaluate(ST); print("at the shop   ", shop, {k: s1[k] for k in ("near", "money", "clock")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(700); s2 = pg.evaluate(ST); print("counter       ", {k: s2[k] for k in ("panel", "last")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(3000); s3 = pg.evaluate(ST); print("bought        ", {k: s3[k] for k in ("last", "money", "clock", "wearing", "body", "ms")})
    pg.keyboard.press("KeyA"); pg.wait_for_timeout(400)
    pg.evaluate("() => dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)   # the save the game makes when the page is hidden
    pg.reload(wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(4000)
    s4 = pg.evaluate(ST); print("after reload  ", {k: s4[k] for k in ("money", "wearing", "body", "car")})
    ok = (not s0["car"] and s1["near"] == shop["id"] and s2["panel"] == shop["id"] and s3["last"] and s3["last"]["what"] == "bought" and s3["last"]["item"] == "cl_" + shop["first"]
          and abs(s3["money"] - (s1["money"] - shop["price"])) < 0.005 and s3["wearing"] == shop["first"] and s3["body"] == shop["first"] + "_body" and s3["clock"] >= s2["clock"] + 10
          and s4["wearing"] == shop["first"] and s4["body"] == shop["first"] + "_body" and abs(s4["money"] - s3["money"]) < 0.005)
    pg.close(); return { "ok": ok, "errors": errs }

def looks_check(b):   # systems/looks.js with real keys: E out of the car, W up to an open optician, E the counter, E buys the first sunglasses (the wallet drops by its price, the look has the accessory mesh), A leaves, C takes them off and C puts them on (each after a moment), the save on hide, a reload: still worn
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&notraffic&nopolice", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(1200)   # out of her car
    ST = """() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), n = g.shops.near(f.x, f.z), P = g.shops.panel(), m = L.look.root.getObjectByName('accessories');
      return { car: !!L.car, near: n ? n.id : null, panel: P ? P.id : null, last: g.shops.last, money: g.economy.money(0), clock: +g.shopClock.toFixed(1), face: g.looks.worn(0).face, own: g.looks.owned(0),
        mesh: !!(m && m.visible && m.geometry.attributes.position.count > 3), verts: m ? m.geometry.attributes.position.count : 0 }; }"""
    s0 = pg.evaluate(ST); print("out of the car", {k: s0[k] for k in ("car", "money", "face", "mesh")})
    pg.evaluate("() => { window.__game.shopClock = 10 * 60 + 30; }"); pg.wait_for_timeout(400)   # mid-morning: the shops open
    shop = pg.evaluate("""() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), d = (s) => Math.hypot(s.x - f.x, s.z - f.z), mole = g.places.get('ferry_mole');
      const s = g.shops.list().filter((s) => s.trade === 'optician' && g.shops.open(s) && (!mole || Math.hypot(s.x - mole.x, s.z - mole.z) > 12)).sort((a, c) => d(a) - d(c))[0];
      const x = s.x + s.nx * 3.5, z = s.z + s.nz * 3.5; L.walker.place(x, Math.max(g.isl.height(x, z), s.y - 1.3) + 0.15, z, Math.atan2(-s.nx, -s.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      return { id: s.id, name: s.name, price: g.economy.price('acc_sunglasses') }; }""")
    pg.wait_for_timeout(800); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(700)   # the view behind her
    pg.keyboard.down("KeyW"); t0 = time.time(); s1 = pg.evaluate(ST)
    while time.time() - t0 < 8 and s1["near"] != shop["id"]: pg.wait_for_timeout(100); s1 = pg.evaluate(ST)
    pg.wait_for_timeout(250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(900); s1 = pg.evaluate(ST); print("at the optician", shop, {k: s1[k] for k in ("near", "money", "clock")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(700); s2 = pg.evaluate(ST); print("counter       ", {k: s2[k] for k in ("panel", "last")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(2500); s3 = pg.evaluate(ST); print("bought        ", {k: s3[k] for k in ("last", "money", "clock", "face", "mesh", "verts")})
    pg.keyboard.press("KeyA"); pg.wait_for_timeout(600)
    pg.keyboard.press("KeyC"); pg.wait_for_timeout(2600); s4 = pg.evaluate(ST); print("C: off       ", {k: s4[k] for k in ("face", "mesh")})
    pg.keyboard.press("KeyC"); pg.wait_for_timeout(2600); s5 = pg.evaluate(ST); print("C: on        ", {k: s5[k] for k in ("face", "mesh")})
    pg.evaluate("() => dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)   # the save the game makes when the page is hidden
    pg.reload(wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(4000)
    s6 = pg.evaluate(ST); print("after reload  ", {k: s6[k] for k in ("money", "face", "own", "mesh", "car")})
    ok = (not s0["car"] and s0["face"] is None and not s0["mesh"] and s1["near"] == shop["id"] and s2["panel"] == shop["id"] and s3["last"] and s3["last"]["what"] == "bought" and s3["last"]["item"] == "lk_shades_round"
          and abs(s3["money"] - (s1["money"] - shop["price"])) < 0.005 and s3["face"] == "shades_round" and s3["mesh"]
          and s4["face"] is None and not s4["mesh"] and s5["face"] == "shades_round" and s5["mesh"]
          and s6["face"] == "shades_round" and s6["mesh"] and "shades_round" in s6["own"] and abs(s6["money"] - s5["money"]) < 0.005)
    pg.close(); return { "ok": ok, "errors": errs }

def property_check(b):   # systems/property.js with real keys: Lena (given an outfit through ?wear and changed out of it through ctx.clothes) put 4 m out from her home's door at 21:00, walks up with W (the door's chip shows), E the home's panel, E sleeps until morning (the clock reads the morning hour, the calendar is the next day), S S to the outfit, E changes into it
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&nostory&notraffic&nopolice&wear=lena:f02", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    ST = """() => { const g = window.__game, L = g.leads[0], f = L.walker.feet(), d = g.property.at(f.x, f.z), P = g.property.panel(), chip = [...document.querySelectorAll('#hud .ui-tl .chip')].filter((c) => !c.hidden).map((c) => c.textContent).join(' | ');
      return { active: g.active, y: +f.y.toFixed(2), x: +f.x.toFixed(2), z: +f.z.toFixed(2), at: d ? d.id : null, panel: P ? P.id : null, last: g.property.last, clock: +g.propClock.toFixed(1), date: g.calendar.key, wearing: g.clothes.wearing(0), owned: g.clothes.owned(0), chip }; }"""
    home = pg.evaluate("""() => { const g = window.__game, L = g.leads[0], h = g.property.homes(0).find((d) => d.kind === 'home');
      g.clothes.wear('lena', null); g.propClock = 21 * 60;   // the outfit stays in her wardrobe; the evening
      const x = h.x + h.nx * 3.5, z = h.z + h.nz * 3.5; L.walker.place(x, Math.max(g.isl.height(x, z), h.y) + 0.3, z, Math.atan2(-h.nx, -h.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      const c = g.calendar, t = new Date(Date.UTC(c.y, c.m - 1, c.d + 1));
      return { id: h.id, label: h.label, hx: h.x, hz: h.z, x0: x, z0: z, wake: g.property.wake, date: c.key, next: t.toISOString().slice(0, 10) }; }""")
    pg.wait_for_timeout(1500)   # the ground colliders there stream in around her (the world system); then she is put down again on them
    pg.evaluate("""() => { const g = window.__game, L = g.leads[0], h = g.property.homes(0).find((d) => d.kind === 'home'), x = h.x + h.nx * 3.5, z = h.z + h.nz * 3.5;
      L.walker.place(x, Math.max(g.isl.height(x, z), h.y) + 0.3, z, Math.atan2(-h.nx, -h.nz)); L.prev = L.walker.feet(); L.cur = { ...L.prev }; }""")
    pg.wait_for_timeout(800); pg.keyboard.press("Tab"); pg.wait_for_timeout(300); pg.keyboard.press("Tab"); pg.wait_for_timeout(700)   # the view behind her
    pg.keyboard.down("KeyW"); t0 = time.time(); s1 = pg.evaluate(ST)
    while time.time() - t0 < 8 and s1["at"] != home["id"]: pg.wait_for_timeout(100); s1 = pg.evaluate(ST)
    pg.wait_for_timeout(250); pg.keyboard.up("KeyW"); pg.wait_for_timeout(900); s1 = pg.evaluate(ST); print("at home      ", home, {k: s1[k] for k in ("active", "y", "x", "z", "at", "chip", "clock", "date", "wearing", "owned")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(700); s2 = pg.evaluate(ST); print("panel        ", {k: s2[k] for k in ("panel", "last")})
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(4500); s3 = pg.evaluate(ST); print("slept        ", {k: s3[k] for k in ("last", "clock", "date", "panel")})
    pg.keyboard.press("KeyS"); pg.wait_for_timeout(250); pg.keyboard.press("KeyS"); pg.wait_for_timeout(250)   # past "Rest until evening" to the outfit
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(3500); s4 = pg.evaluate(ST); print("changed      ", {k: s4[k] for k in ("last", "wearing", "clock")})
    pg.keyboard.press("KeyA"); pg.wait_for_timeout(400)
    ok = (s1["at"] == home["id"] and "Home" in s1["chip"] and s1["wearing"] is None and "f02" in s1["owned"] and s2["panel"] == home["id"]
          and s3["last"] and s3["last"]["what"] == "slept" and s3["last"]["days"] == 1 and s3["last"]["clock"] == home["wake"] and 0 <= s3["clock"] - home["wake"] < 10 and s3["date"] == home["next"]
          and s4["wearing"] == "f02" and s4["last"]["what"] == "wear")
    pg.close(); return { "ok": ok, "errors": errs }
def far_check(b):   # systems/leads.js and vehicles.js: the ground's colliders follow the played lead, so whoever and whatever is left far away must stay put. Lena on foot is put down 800 m from the start; Nico (not played) and both cars stay where they stand; Tab plays Nico for four seconds and Tab again finds Lena where she was left, on the ground, able to walk
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&nostory&notraffic&nopolice", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    RD = """() => { const g = window.__game, r = (v) => +v.toFixed(2);
      return { active: g.active, leads: g.leads.map((L) => { const f = L.walker.feet(); return { x: r(f.x), y: r(f.y), z: r(f.z), ground: r(g.isl.height(f.x, f.z)) }; }),
        cars: g.cars.filter((c) => !c.police).map((c) => { const t = c.body.rb.translation(); return { x: r(t.x), y: r(t.y), z: r(t.z), hung: !!c.hung }; }) }; }"""
    s0 = pg.evaluate(RD)
    pg.evaluate("() => { const g = window.__game, L = g.leads[0], x = 600, z = -300; L.walker.place(x, g.isl.height(x, z) + 0.3, z, 0); L.prev = L.walker.feet(); L.cur = { ...L.prev }; }")
    pg.wait_for_timeout(3000); s1 = pg.evaluate(RD)
    pg.keyboard.press("Tab"); pg.wait_for_timeout(4000); s2 = pg.evaluate(RD)
    pg.keyboard.press("Tab"); pg.wait_for_timeout(1500); s3 = pg.evaluate(RD)
    pg.keyboard.down("KeyW"); pg.wait_for_timeout(2000); pg.keyboard.up("KeyW"); pg.wait_for_timeout(300); s4 = pg.evaluate(RD)
    near = lambda a, c, tol: math.hypot(a["x"] - c["x"], a["z"] - c["z"]) < tol and abs(a["y"] - c["y"]) < tol
    stood = lambda L: abs(L["y"] - L["ground"]) < 0.6
    cars_put = all(near(s0["cars"][i], s[k][i], 0.5) for s, k in ((s1, "cars"), (s2, "cars"), (s3, "cars")) for i in range(len(s0["cars"])))
    print("far apart    ", {"nico": s1["leads"][1], "lena": s2["leads"][0], "lenaBack": s3["leads"][0], "walked": round(math.hypot(s4["leads"][0]["x"] - s3["leads"][0]["x"], s4["leads"][0]["z"] - s3["leads"][0]["z"]), 1), "cars": s2["cars"], "active": [s1["active"], s2["active"], s3["active"]]})
    ok = (s1["active"] == 0 and s2["active"] == 1 and s3["active"] == 0 and near(s0["leads"][1], s1["leads"][1], 0.3) and stood(s1["leads"][1])
          and near(s1["leads"][0], s2["leads"][0], 0.3) and near(s1["leads"][0], s3["leads"][0], 0.3) and stood(s3["leads"][0])
          and math.hypot(s4["leads"][0]["x"] - s3["leads"][0]["x"], s4["leads"][0]["z"] - s3["leads"][0]["z"]) > 1.0 and stood(s4["leads"][0])
          and cars_put and all(c["hung"] for c in s1["cars"]) and not any(c["hung"] for c in s2["cars"]))
    pg.close(); return { "ok": ok, "errors": errs }
def audio_check(b):   # js/game/sound/graph.js through tools/audiocheck.html: the siren and one bell stroke rendered offline (OfflineAudioContext, the game's own graph); the siren's two strongest frequencies are the registry's two tones within 2 %, and the bell's three strongest peaks are its partials, standing in the registry's ratios within 3 %
    pg = b.new_page(viewport={"width": 1100, "height": 900}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/tools/audiocheck.html?only=siren,bell", wait_until="load")
    pg.wait_for_function("() => window.__audiocheck && window.__audiocheck.done", timeout=120000)
    r = pg.evaluate("() => { const a = window.__audiocheck; return { error: a.error || null, tones: a.tones, bellF: a.bellF, ratio: a.bellRatio, res: (a.results || []).map((x) => ({ name: x.name, peaks: x.peaks.map((p) => p.f), cyc: x.pitchPeriod })) }; }")
    pg.close()
    if r["error"]: errs.append(r["error"]); return {"ok": False, "errors": errs}
    by = {x["name"]: x for x in r["res"]}
    top = sorted(by["siren"]["peaks"][:2]) if "siren" in by else []; tones = sorted(r["tones"])
    siren = len(top) == 2 and all(abs(a / c - 1) < 0.02 for a, c in zip(top, tones))
    pk = by["bell"]["peaks"][:3] if "bell" in by else []; F, R = r["bellF"], r["ratio"]
    idx = [min(range(len(F)), key=lambda i: abs(F[i] / f - 1)) for f in pk]
    bell = len(pk) == 3 and len(set(idx)) == 3 and all(abs(F[i] / f - 1) < 0.03 for i, f in zip(idx, pk)) and all(abs((pk[j] / pk[0]) / (R[idx[j]] / R[idx[0]]) - 1) < 0.03 for j in (1, 2))
    print("audio        ", {"sirenTop2": top, "tones": tones, "sirenCycle": by.get("siren", {}).get("cyc"), "bellTop3": pk, "partials": [R[i] for i in idx], "siren": siren, "bell": bell})
    return {"ok": siren and bell, "errors": errs}
def settings_check(b):   # systems/settings.js with real keys: Esc pauses and opens the panel (the clock stands), E into Graphics, A to Performance (the sea's reflection off, the scale floor lowered), Esc Esc closes (the clock runs again), and a reload keeps Performance
    pg = b.new_page(viewport={"width": 1280, "height": 720}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
    pg.goto("http://127.0.0.1:8951/index.html?debug&foot&fresh&nostory&notraffic&nopolice", wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    ST = "() => window.__game.settings.state()"
    s0 = pg.evaluate(ST); pg.wait_for_timeout(1200); s0b = pg.evaluate(ST)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400); s1 = pg.evaluate(ST); pg.wait_for_timeout(1500); s1b = pg.evaluate(ST)
    pg.keyboard.press("KeyE"); pg.wait_for_timeout(300); pg.keyboard.press("KeyA"); pg.wait_for_timeout(800); s2 = pg.evaluate(ST)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300); pg.keyboard.press("Escape"); pg.wait_for_timeout(400); s3 = pg.evaluate(ST); pg.wait_for_timeout(1500); s3b = pg.evaluate(ST)
    pg.reload(wait_until="load")
    pg.wait_for_function("() => /RENDER ok|ERROR/.test(document.getElementById('diag').textContent)", timeout=150000); pg.wait_for_timeout(2500)
    s4 = pg.evaluate(ST)
    print("settings     ", {"before": [s0["clock"], s0b["clock"], s0["preset"], s0["reflect"], s0["lo"]], "open": [s1["open"], s1["paused"], s1["clock"], s1b["clock"]],
          "performance": [s2["page"], s2["preset"], s2["reflect"], s2["lo"], s2["hi"]], "closed": [s3["open"], s3["clock"], s3b["clock"]], "reloaded": [s4["preset"], s4["reflect"], s4["lo"], s4["hi"], s4["open"]]})
    ok = (s0b["clock"] > s0["clock"] + 0.2 and s0["preset"] == "balanced" and s0["reflect"] and abs(s0["lo"] - 0.55) < 1e-6
          and s1["open"] and s1["paused"] and abs(s1b["clock"] - s1["clock"]) < 1e-6
          and s2["page"] == 0 and s2["preset"] == "performance" and not s2["reflect"] and s2["lo"] < s0["lo"]
          and not s3["open"] and not s3["paused"] and s3b["clock"] > s3["clock"] + 0.2
          and s4["preset"] == "performance" and not s4["reflect"] and abs(s4["lo"] - s2["lo"]) < 1e-6 and not s4["open"])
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
    drive = drive_check(b) if "--nodrive" not in sys.argv else {}
    ferry = drive_check(b, "m08", "ferry_race", "ferryWay", "made", "m08_ramp", "chiaia_beach", False) if "--noferry" not in sys.argv else {}
    m10 = m10_check(b) if "--nom10" not in sys.argv else {}
    proc = proc_check(b) if "--noproc" not in sys.argv else {}
    taxi = taxi_check(b) if "--notaxi" not in sys.argv else {}
    shops = shops_check(b) if "--noshops" not in sys.argv else {}
    clothes = clothes_check(b) if "--noclothes" not in sys.argv else {}
    looks = looks_check(b) if "--nolooks" not in sys.argv else {}
    prop = property_check(b) if "--noproperty" not in sys.argv else {}
    far = far_check(b) if "--nofar" not in sys.argv else {}
    audio = audio_check(b) if "--noaudio" not in sys.argv else {}
    settings = settings_check(b) if "--nosettings" not in sys.argv else {}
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
if drive:
    checks["m06: drives the cool box in Nico's 4x4 with real keys from the cold stores to the villa in time"] = drive["ok"]
    errs += drive["errors"]
if ferry:
    checks["m08: drives Nico's 4x4 with real keys from Chiaia to the ferry mole before the ramp lifts"] = ferry["ok"]
    errs += ferry["errors"]
if m10:
    checks["m10: plays mission 10 to its last scene with real keys (walk, T, a choice, Z)"] = m10["ok"]
    errs += m10["errors"]
if proc:
    checks["m12: walks behind the litter with real keys from the abbey square to the harbour piazza"] = proc["ok"]
    errs += proc["errors"]
if taxi:
    checks["taxi: starts a shift from the phone with real keys, picks up a fare, drives it to the door and is paid"] = taxi["ok"]
    errs += taxi["errors"]
if shops:
    checks["shops: walks Lena to an open bar with real keys, buys an espresso (the wallet drops by its price) and the bar refuses after closing"] = shops["ok"]
    errs += shops["errors"]
if clothes:
    checks["clothes: walks Lena to an open clothes shop with real keys, buys the first outfit (the wallet drops by its price), wears it, and still wears it after a reload"] = clothes["ok"]
    errs += clothes["errors"]
if looks:
    checks["looks: walks Lena to an open optician with real keys, buys sunglasses (the wallet drops by its price), wears them, C takes them off and puts them on, and still wears them after a reload"] = looks["ok"]
    errs += looks["errors"]
if prop:
    checks["property: walks Lena to her home's door with real keys, sleeps until morning (the clock reads the morning hour, the calendar is the next day) and changes into an outfit she owns"] = prop["ok"]
    errs += prop["errors"]
if far:
    checks["far apart: the lead and the cars left 800 m from the played lead stay where they are (no ground is loaded there), and Tab finds the lead standing and able to walk"] = far["ok"]
    errs += far["errors"]
if audio:
    checks["audio: the siren's two strongest frequencies are the registry's two tones within 2 % and a bell stroke's strongest partials stand in its ratios within 3 % (rendered offline by the game's own sound graph)"] = audio["ok"]
    errs += audio["errors"]
if settings:
    checks["settings: Esc pauses (the clock stands), Performance chosen with real keys turns the sea's reflection off and lowers the scale floor, closing runs the clock again, and a reload keeps it"] = settings["ok"]
    errs += settings["errors"]
for k, v in checks.items(): print(("PASS " if v else "FAIL ") + k)
if errs: print("page errors:", errs[:3])
sys.exit(0 if all(checks.values()) and not errs else 1)
