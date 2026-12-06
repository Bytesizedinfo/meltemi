// Sound: the island heard from the camera (js/game/audio.js builds the graph, js/game/sound/graph.js; the rules are
// js/sim/audio/mix.js). Each frame: the listener (camera position, its right-hand side for the pan, its velocity for
// the Doppler shift); the vehicles near (the traffic, police cars, ridden scooters and boats) within the range at which
// a car passing at 50 km/h falls under the floor, the six loudest at the listener (not the nearest) on the vehicle
// voices (the query five to ten times a second, the voiced ones moved on between); police cars with their lights on (car.beacon) on the two siren voices; the driven car; the played lead's
// footsteps at the cadence of their speed. Ten times a second: sea (the wave height, the distance to the shore), wind,
// rain, cicadas (season, hours, the air temperature, rain; fewer in the town), the crowd's murmur (the people near),
// indoors (the outside low-passed and quieter), and where the bells and the horn are. On the hour the churches ring
// (mix.js bellPlan); the ferry's horn sounds once as she pulls off the ramp. Before the first key press or click
// nothing is built and nothing runs; built but not yet playing (a ?sounddemo before any gesture) the rules run and
// nothing is scheduled. M mutes: muted, or with the page hidden, the audio context is suspended and costs nothing.
// A voice that falls silent leaves the graph after three seconds and rejoins when it sounds (graph.js gate): only what
// is heard is rendered. The context runs at 32 kHz (graph.js RATE).
// ?nosound leaves the system out; ?sounddemo=siren|bell|cicadas|storm|harbour builds the graph at once and sets a
// scene up round the camera for review (a police car passing with its siren, a bell ringing 120 m off, a July
// afternoon among the pines, a storm, the harbour with the ferry's horn every 40 s).
// Measurement switches (js/game/audio.js): ?soundhold (the graph built, the audio thread still), ?soundrate=48000,
// ?soundlat=playback|interactive.
// Publishes: ctx.sound { volume(v) / volume(), mute(on) / muted(), range(k) / range() } (systems/settings.js: the
//   volume on the master gain, M's mute, the factor mix.js gainOf scales level differences by). While ctx.paused (the
//   settings panel) the context is suspended as when the page is hidden, except on the panel's Sound page
//   (ctx.settings.hear()), where a change of volume or range has to be heard.
// Reads: ctx.camera, ctx.clock, ctx.calendar (shell), ctx.isl (coastDist, coreW, surface), ctx.traffic.near
//   (systems/traffic.js), ctx.police.cars (beacon, cur.p, cur.q, sim.vf; systems/police.js), ctx.rides (systems/rides.js),
//   ctx.lead(), ctx.rideOf (leads, rides), ctx.weather (rate, rain, overcast, wind, sea; systems/weather.js),
//   ctx.crowd.near (systems/crowd.js), ctx.interior() (systems/interiors.js), ctx.places (churches; systems/dressing.js),
//   ctx.dressing.ferry, the ferry of mission 8 (ctx.setpieces.ferry(); systems/setpieces.js); all optional.
// Stats: soundMs and soundMsMed (p95 and median of this system's frame over the last 120 frames), soundVoices (voices
// playing), soundJoined (voices joined to the graph: the rest are silent and cost nothing), soundState (the audio
// context's state). Probes: window.__game.sound (the voices' gains and emitters).
import { createAudio } from '../audio.js';
import { N_VEH, N_SIREN, N_BELL } from '../sound/graph.js';
import { pv } from '../../sim/params.js';
import { setRange, dbAt, rangeOf, gainOf, vehicleDb, firing, doppler, bellPlan, airTemp, cicadas, seaDb, rainDb, windDb, talkDb, murmurDb, cadence, ferryLeaves, loudest } from '../../sim/audio/mix.js';

const MAXE = 64, MAXS = 8, KINDS = ['car', 'scooter', 'boat'], TOWER = 15;   // TOWER: a bell hangs about 15 m up

export function create(ctx) {
  const q = ctx.q;
  if (q.has('nosound')) return {};
  const audio = createAudio(); ctx.onKey('KeyM', () => audio.toggleMute());
  let rangeK = null, paused = false;
  ctx.sound = { volume: (v) => (v === undefined ? audio.volume : audio.setVolume(v)), mute: (on) => audio.setMute(on), muted: () => audio.muted,
    range: (k) => { if (k !== undefined) { rangeK = typeof k === 'number' && k > 0 ? k : null; setRange(rangeK); } return rangeK ?? pv('snd_range'); } };
  const demo = q.get('sounddemo'); if (demo) audio.start();
  const D0 = pv('snd_passby_d'), FLOOR = pv('snd_floor'), SIREN = pv('snd_siren'), STEP = pv('snd_step'), R_VEH = rangeOf(pv('snd_car'), D0), CROWD_R = pv('snd_crowd_r');
  // emitters: position, velocity, level at the listener, kind, firing Hz, speed, id
  const EX = new Float64Array(MAXE), EZ = new Float64Array(MAXE), EVX = new Float64Array(MAXE), EVZ = new Float64Array(MAXE), EDB = new Float64Array(MAXE), EL = new Float64Array(MAXE), ESP = new Float64Array(MAXE), EK = new Int8Array(MAXE), EID = new Int32Array(MAXE);
  const SX = new Float64Array(MAXS), SZ = new Float64Array(MAXS), SVX = new Float64Array(MAXS), SVZ = new Float64Array(MAXS), SDB = new Float64Array(MAXS), SID = new Int32Array(MAXS);
  const pick = new Int32Array(N_VEH), slot = new Int32Array(N_VEH), keep = new Uint8Array(N_VEH), vid = new Int32Array(N_VEH).fill(-1);
  const sPick = new Int32Array(N_SIREN), sSlot = new Int32Array(N_SIREN), sKeep = new Uint8Array(N_SIREN), SIDV = new Int32Array(N_SIREN).fill(-1);
  const tout = [], cout = [], strokes = new Float64Array(16), cost = new Float32Array(120);
  const churches = ctx.places && ctx.places.list ? ctx.places.list.filter((p) => p.kind === 'church' && p.built).slice(0, N_BELL) : [];
  let cx = 0, cy = 0, cz = 0, rx = 1, rz = 0, lx = NaN, lz = 0, lvx = 0, lvz = 0, ambT = 1, lastMin = -1, phase = 0.5, prevRamp = 1, hornX = 0, hornZ = 0, hornOn = false, voices = 0, ci = 0;
  // ?sounddemo: an anchor 12 m ahead of the camera and the camera's right-hand side, taken on the first frame
  let fN = 0, m = 0, sm = 0, demoT = 0, ax = NaN, az = 0, arx = 1, arz = 0, demoNext = 2;

  const hyp = (a, b) => Math.sqrt(a * a + b * b), hyp3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
  const panOf = (x, z, d) => d > 0.01 ? 0.85 * Math.max(-1, Math.min(1, ((x - cx) * rx + (z - cz) * rz) / d)) : 0;
  // Doppler in cents: source velocity toward the listener against the listener's toward the source
  const cents = (x, z, vx, vz, d) => { if (d < 0.5) return 0; const ux = (cx - x) / d, uz = (cz - z) / d; return 1200 * Math.log2(doppler(vx * ux + vz * uz, -(lvx * ux + lvz * uz))); };

  function gather(L) {
    let n = 0, ns = 0;
    const T = ctx.traffic;
    if (T) {
      const k = T.near(cx, cz, R_VEH, tout);
      for (let i = 0; i < k && n < MAXE; i++) {
        const o = tout[i]; if (o.parked) continue;
        const kind = o.kind === 'scooter' ? 1 : 0, d = hyp(o.x - cx, o.z - cz), lv = vehicleDb(KINDS[kind], o.speed), db = dbAt(lv, D0, d); if (db < FLOOR) continue;
        EL[n] = lv; EX[n] = o.x; EZ[n] = o.z; EVX[n] = o.hx * o.speed; EVZ[n] = o.hz * o.speed; EDB[n] = db; ESP[n] = Math.abs(o.speed); EK[n] = kind; EID[n] = o.id; n++;
      }
    }
    const PC = ctx.police && ctx.police.cars;
    if (PC) for (let i = 0; i < PC.length; i++) {
      const c = PC[i]; if (!c || !c.cur || !c.sim || c === (L && L.car)) continue;
      const p = c.cur.p, qq = c.cur.q, v = c.sim.vf || 0, d = hyp(p.x - cx, p.z - cz);
      let fx = 1 - 2 * (qq.y * qq.y + qq.z * qq.z), fz = 2 * (qq.x * qq.z - qq.w * qq.y); const fl = hyp(fx, fz) || 1; fx /= fl; fz /= fl;
      const lv = vehicleDb('car', v), db = dbAt(lv, D0, d);
      if (db >= FLOOR && n < MAXE) { EL[n] = lv; EX[n] = p.x; EZ[n] = p.z; EVX[n] = fx * v; EVZ[n] = fz * v; EDB[n] = db; ESP[n] = Math.abs(v); EK[n] = 0; EID[n] = 1000 + i; n++; }
      if (c.beacon && ns < MAXS) { const sd = dbAt(SIREN, 1, d); if (sd >= FLOOR) { SX[ns] = p.x; SZ[ns] = p.z; SVX[ns] = fx * v; SVZ[ns] = fz * v; SDB[ns] = sd; SID[ns] = 1000 + i; ns++; } }
    }
    const RS = ctx.rides;
    if (RS) for (let i = 0; i < RS.length && n < MAXE; i++) {
      const R = RS[i]; if (!R.rider || !R.sim) continue;
      const kind = R.kind === 'boat' ? 2 : 1, v = (kind === 2 ? R.sim.u : R.sim.v) || 0, p = R.ip || R.pos, d = hyp(p.x - cx, p.z - cz), lv = vehicleDb(KINDS[kind], v), db = dbAt(lv, D0, d); if (db < FLOOR) continue;
      const yaw = p.yaw || 0; EL[n] = lv; EX[n] = p.x; EZ[n] = p.z; EVX[n] = Math.cos(yaw) * v; EVZ[n] = -Math.sin(yaw) * v; EDB[n] = db; ESP[n] = Math.abs(v); EK[n] = kind; EID[n] = 2000 + i; n++;
    }
    if (demo === 'siren' && ns < MAXS) {   // a police car passing 12 m ahead along the camera's right, at 20 m/s, every 16 s
      const s = ((demoT % 16) - 8) * 20, x = ax + arx * s, z = az + arz * s, d = hyp(x - cx, z - cz);
      SX[ns] = x; SZ[ns] = z; SVX[ns] = arx * 20; SVZ[ns] = arz * 20; SDB[ns] = dbAt(pv('snd_siren'), 1, d); SID[ns] = 999; ns++;
      if (n < MAXE) { EL[n] = vehicleDb('car', 20); EX[n] = x; EZ[n] = z; EVX[n] = arx * 20; EVZ[n] = arz * 20; EDB[n] = dbAt(EL[n], D0, d); ESP[n] = 20; EK[n] = 0; EID[n] = 999; n++; }
    }
    return n * 16 + ns;
  }

  // voices keep their emitter while it stays among the loudest; the rest take the free voices
  function assign(ids, idx, m, nv, sl, kp, vids) {
    for (let v = 0; v < nv; v++) kp[v] = 0;
    for (let j = 0; j < m; j++) { const id = ids[idx[j]]; sl[j] = -1; for (let v = 0; v < nv; v++) if (vids[v] === id) { sl[j] = v; kp[v] = 1; break; } }
    for (let j = 0; j < m; j++) if (sl[j] < 0) for (let v = 0; v < nv; v++) if (!kp[v]) { kp[v] = 1; sl[j] = v; vids[v] = ids[idx[j]]; break; }
  }

  function ambience(G, t) {
    const W = ctx.weather, isl = ctx.isl;
    let rate = W ? W.rate || 0 : 0, U = W && W.wind ? W.wind.speed : 2, gust = W && W.wind ? W.wind.gust : U, hs = W && W.sea ? W.sea.hs : 0.3, per = W && W.sea ? W.sea.period || 6 : 6, rainK = W ? W.rain || 0 : 0;
    let month = ctx.calendar ? ctx.calendar.m : 7, hour = ctx.clock / 60, temp = airTemp(month, hour, W, ctx.calendar ? ctx.calendar.d : 15);
    if (demo === 'storm') { rate = 25; U = 18; gust = 27; hs = 3.5; per = 9; rainK = 1; }
    if (demo === 'cicadas') { month = 7; hour = 14; temp = 31; rate = 0; rainK = 0; }
    if (demo === 'harbour') hs = Math.max(hs, 0.6);
    G.setIndoor(t, !!(ctx.interior && ctx.interior()));
    const cd = isl && isl.coastDist ? isl.coastDist(cx, cz) : 50;
    G.sea.set(t, gainOf(seaDb(hs, Math.max(0, cd))), per, hs);
    G.wind.set(t, gainOf(windDb(U)), U, gust);
    G.rain.set(t, gainOf(rainDb(rate)));
    // cicadas in the green: fewer where the town is built up, none over the open sea far from the shore
    const green = demo === 'cicadas' ? 1 : cd > 0 ? 1 - (isl && isl.coreW ? isl.coreW(cx, cz) : 0) : 1;
    const cdb = pv('snd_cicada') + 20 * Math.log10(Math.max(0.05, green)) - (cd < 0 ? pv('snd_line_drop') * Math.log2(Math.max(1, -cd)) : 0);
    G.cicadas.set(t, cicadas(month, hour, temp, rainK) ? gainOf(cdb) : 0, 0);
    // the murmur: the energy of the people near, panned toward where most of it comes from
    let E = 0, P = 0, k = 0;
    if (ctx.crowd && ctx.crowd.near) { k = ctx.crowd.near(cx, cz, CROWD_R, cout); for (let i = 0; i < k; i++) { const o = cout[i], d = hyp(o.x - cx, o.z - cz), e = 10 ** (talkDb(d) / 10); E += e; P += e * panOf(o.x, o.z, d); } }
    G.murmur.set(t, gainOf(murmurDb(E)), E > 0 ? P / E : 0, k);
    // the bells and the horn where they are
    for (let b = 0; b < churches.length || (demo === 'bell' && b < 1); b++) {
      const x = demo === 'bell' ? ax - arz * 120 : churches[b].x, z = demo === 'bell' ? az + arx * 120 : churches[b].z, d = hyp3(x - cx, z - cz, TOWER);
      G.bell[b].sp.place(t, gainOf(dbAt(pv('snd_bell'), 1, d)), panOf(x, z, d), 0.2);
    }
    if (hornOn) { const d = hyp(hornX - cx, hornZ - cz); G.horn.sp.place(t, gainOf(dbAt(pv('snd_horn'), 1, d)), panOf(hornX, hornZ, d), 0.2); }
    G.gate(t);   // voices that have fallen silent leave the graph (js/game/sound/graph.js)
  }

  function blast(G, t, x, z) { hornOn = true; hornX = x; hornZ = z; ambience(G, t); for (let i = 0; i < pv('snd_horn_leave'); i++) G.horn.blast(t + 0.05, pv('snd_horn_s')); }

  function frame(dt) {
    const G = audio.G; if (!G) return;
    G.setDry(!audio.running);   // built but not playing yet (no gesture): the rules run, nothing is scheduled
    const t = audio.t, e = ctx.camera.matrixWorld.elements;
    cx = e[12]; cy = e[13]; cz = e[14]; const rl = hyp(e[0], e[2]) || 1; rx = e[0] / rl; rz = e[2] / rl;
    if (dt > 0 && lx === lx) { const a = Math.min(1, dt * 6), vx = Math.max(-60, Math.min(60, (cx - lx) / dt)), vz = Math.max(-60, Math.min(60, (cz - lz) / dt)); lvx += (vx - lvx) * a; lvz += (vz - lvz) * a; }
    lx = cx; lz = cz;
    if (demo && ax !== ax) { ax = cx - rz * 12; az = cz + rx * 12; arx = rx; arz = rz; }
    demoT += dt;
    const L = ctx.lead ? ctx.lead() : null;
    // ---- vehicles and sirens ----
    // (the query every sixth frame; between, the voiced emitters move on at their velocity)
    const fresh = fN++ % 6 === 0;
    if (fresh) {
      const g = gather(L), n = g >> 4, ns = g & 15;
      m = loudest(EDB, n, N_VEH, pick); assign(EID, pick, m, N_VEH, slot, keep, vid);
      for (let v = 0; v < N_VEH; v++) if (!keep[v] && vid[v] !== -1) { vid[v] = -1; G.veh[v].sp.place(t, 0, G.veh[v].sp.lp, 0.15); }
      sm = loudest(SDB, ns, N_SIREN, sPick); assign(SID, sPick, sm, N_SIREN, sSlot, sKeep, SIDV);
      for (let v = 0; v < N_SIREN; v++) if (!sKeep[v] && G.siren[v].on) { G.siren[v].stop(t); SIDV[v] = -1; }
    }
    voices = 0;
    for (let j = 0; j < m; j++) {
      const i = pick[j], V = G.veh[slot[j]], kind = KINDS[EK[i]];
      if (!fresh) { EX[i] += EVX[i] * dt; EZ[i] += EVZ[i] * dt; }
      const d = hyp(EX[i] - cx, EZ[i] - cz);
      V.set(t, kind, gainOf(dbAt(EL[i], D0, d)), panOf(EX[i], EZ[i], d), firing(kind, ESP[i]), ESP[i], cents(EX[i], EZ[i], EVX[i], EVZ[i], d)); voices++;
    }
    for (let j = 0; j < sm; j++) {
      const i = sPick[j], S = G.siren[sSlot[j]];
      if (!fresh) { SX[i] += SVX[i] * dt; SZ[i] += SVZ[i] * dt; }
      const d = hyp(SX[i] - cx, SZ[i] - cz);
      if (!S.on) S.start(t); S.feed(t); S.sp.place(t, gainOf(dbAt(SIREN, 1, d)), panOf(SX[i], SZ[i], d)); S.shift(t, cents(SX[i], SZ[i], SVX[i], SVZ[i], d)); voices++;
    }
    // ---- the driven car ----
    const C = L && L.car;
    if (C && C.sim) { const p = C.cur ? C.cur.p : null, d = p ? hyp3(p.x - cx, p.y - cy, p.z - cz) : 6; G.driven.update(t, C.sim, gainOf(dbAt(vehicleDb('car', C.sim.vf || 0), D0, d))); voices++; }
    else G.driven.update(t, null, 0);
    // ---- footsteps: the played lead on foot ----
    const onFoot = L && !C && L.walker && !(ctx.rideOf && ctx.rideOf(L));
    const cad = onFoot ? cadence(L.walker.state.speed) : 0;
    if (cad > 0) {
      phase += cad / 60 * dt;
      if (phase >= 1) {
        phase -= 1; const f = L.cur || L.walker.feet(), d = hyp3(f.x - cx, f.y - cy, f.z - cz), s = ctx.isl && ctx.isl.surface ? ctx.isl.surface(f.x, f.z) : '';
        G.steps.sp.place(t, gainOf(dbAt(STEP, 1, d)), panOf(f.x, f.z, d), 0.005); G.steps.step(t + 0.01, s === 'sand' || s === 'earth');
      }
    } else phase = 0.5;
    // ---- bells on the hour (a clock jump, a wait or a sleep, rings nothing) ----
    const minute = Math.floor(ctx.clock);
    if (minute !== lastMin) {
      const jump = lastMin < 0 ? 99 : (minute - lastMin + 1440) % 1440; lastMin = minute;
      const k = jump <= 2 ? bellPlan(minute, strokes) : 0;
      if (k) { ambience(G, t); for (let b = 0; b < churches.length; b++) for (let s = 0; s < k; s++) G.bell[b].strike(t + 0.1 + b * 1.3 + strokes[s], 1); }
    }
    // ---- the ferry's horn as she pulls off the ramp (mission 8's day) ----
    const fs = ctx.setpieces && ctx.setpieces.ferry ? ctx.setpieces.ferry() : null;
    const ramp = fs ? fs.ramp : 1; if (fs && ferryLeaves(prevRamp, ramp)) blast(G, t, fs.x, fs.z); prevRamp = ramp;
    // ---- demos ----
    if (demo && demoT >= demoNext) {
      if (demo === 'bell') { const k = bellPlan(15 * 60, strokes); ambience(G, t); for (let s = 0; s < k; s++) G.bell[0].strike(t + 0.1 + strokes[s], 1); demoNext = demoT + 20; }
      else if (demo === 'harbour') { const F = ctx.dressing && ctx.dressing.ferry; blast(G, t, F ? F.x : ax + arx * 200, F ? F.z : az + arz * 200); demoNext = demoT + 40; }
      else demoNext = Infinity;
    }
    ambT += dt; if (ambT >= 0.1 && fN % 6 === 3) { ambT = 0; ambience(G, t); }
  }
  // (probes) what the voices are set to: gains after the distance, the voices' emitters
  ctx.expose({ get sound() { const G = audio.G, g = (V) => +V.sp.lg.toFixed(4); return G ? { state: audio.state, indoor: G.indoor, sea: g(G.sea), wind: g(G.wind), rain: g(G.rain), cicadas: g(G.cicadas),
    murmur: g(G.murmur), steps: g(G.steps), bells: G.bell.map(g), horn: g(G.horn), veh: G.veh.map((V, i) => [vid[i], V.kind, g(V)]), sirens: G.siren.map((S, i) => [SIDV[i], S.on, g(S)]) } : { state: audio.state }; } });
  return {
    frame(dt) { const rest = !!ctx.paused && !(ctx.settings && ctx.settings.hear()); if (rest !== paused) { paused = rest; audio.pause(paused); } const t0 = performance.now(); frame(dt); cost[ci++ % cost.length] = performance.now() - t0; },
    stats() { const s = Array.from(cost).sort((a, b) => a - b); return { soundMs: +s[Math.floor(0.95 * (s.length - 1))].toFixed(3), soundMsMed: +s[s.length >> 1].toFixed(3), soundVoices: voices, soundJoined: audio.G ? audio.G.voicesOn() : 0, soundState: audio.state }; },
  };
}
