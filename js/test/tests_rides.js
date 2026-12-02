// Rides: the scooter (js/sim/vehicle/twowheel.js), the boats and the sea (js/sim/boat.js), the pilots (js/sim/pilot.js)
// and the rides' bodies and saves (js/phys/ride_body.js), against the sourced figures and the registered estimates.
import { pv, P } from '../sim/params.js';
import { TwoWheel, scooterSpec, surfaceEnv } from '../sim/vehicle/twowheel.js';
import { Boat, boatSpec, hullSpeed, seaSample, seaZones } from '../sim/boat.js';
import { createPilot } from '../sim/pilot.js';
import { createRideBody, createRideSolids, packRide, unpackRide, SEA, LAND } from '../phys/ride_body.js';
import { buildIsland } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { DRESSING } from '../../data/dressing.js';
import { near, within, rapier } from './util.js';

const DT = 1 / 60, KN = 0.514444, G = 9.80665, DEG = 180 / Math.PI;
let ISL = null; const island = () => ISL || (ISL = buildIsland(ISLAND));
const range = (id) => P[id].range;
const calm = { sea: { hs: 0, dir: 0, period: 4 }, t: 0 };
function runBoat(id, thr, T, steer = 0, env = calm, spec = null) {
  const b = new Boat(spec || boatSpec(id)); b.input = { throttle: thr, steer }; let t = 0, tPlane = null;
  while (t < T) { b.step(DT, env); t += DT; if (tPlane === null && b.planing > 0.5) tPlane = t; }
  return { b, tPlane };
}
// a scooter held on a circle of radius R by a lean controller (the steer that asks for the lean the circle needs)
function circleRide(env, R, vStart, accel, until) {
  const tw = new TwoWheel(scooterSpec()); tw.v = vStart; let t = 0, leanAtFall = null, vAtFall = null, maxLean = 0;
  while (t < until && !tw.fallen) {
    const need = Math.atan(tw.v * tw.v / (G * R)), cap = tw.leanCap(tw.v, env.wet);
    tw.input = { throttle: 0, brake: 0, steer: Math.min(1, Math.tan(need) / Math.tan(cap)) };
    const v0 = tw.v; tw.step(DT, env); if (!tw.fallen) tw.v = v0 + accel * DT;   // speed set by the test
    maxLean = Math.max(maxLean, Math.abs(tw.lean)); t += DT;
    if (tw.fallen && leanAtFall === null) { leanAtFall = maxLean * DEG; vAtFall = v0; }
  }
  return { tw, leanAtFall, vAtFall, maxLean: maxLean * DEG };
}

export const TESTS_RIDES = [
  // ---------------- scooter ----------------
  {
    name: 'ride_scooter_accel', tag: 'S', covers: ['tw_power', 'tw_vmax', 'tw_mass', 'tw_eta', 'tw_cda', 'tw_launch_v', 'tw_t50', 'tw_rear_share'],
    run() {
      const tw = new TwoWheel(scooterSpec()), env = surfaceEnv('asphalt'); tw.input = { throttle: 1, brake: 0, steer: 0 };
      let t = 0, t50 = null; while (t < 90) { tw.step(DT, env); t += DT; if (t50 === null && tw.v >= 50 / 3.6) t50 = t; }
      const vmax = tw.v * 3.6, [lo, hi] = range('tw_t50');
      // on a 12 % climb it still pulls (traction and power), slower
      const hill = new TwoWheel(scooterSpec()); hill.input = { throttle: 1, brake: 0, steer: 0 }; let th = 0; while (th < 60) { hill.step(DT, { ...env, grade: 0.12 }); th += DT; }
      return { pass: within(t50, lo, hi) && near(vmax, pv('tw_vmax'), 8) && hill.v * 3.6 > 35 && hill.v < tw.v, info: { t50: +t50.toFixed(2), band: [lo, hi], vmaxKmh: +vmax.toFixed(1), stated: pv('tw_vmax'), climb12pctKmh: +(hill.v * 3.6).toFixed(1), massKg: pv('tw_mass') } };
    },
  },
  {
    name: 'ride_scooter_brake', tag: 'S', covers: ['tw_brake_min', 'tw_brake_abs', 'tw_brake_rider'],
    run() {
      const out = {};
      for (const [name, surf, gf] of [['dry', 'asphalt', 1], ['wet', 'asphalt', 0.76]]) {
        const tw = new TwoWheel(scooterSpec()), env = surfaceEnv(surf, gf); tw.v = 50 / 3.6; tw.input = { throttle: 0, brake: 1, steer: 0 };
        let d = 0, t = 0; while (tw.v > 0 && t < 10) { const x0 = tw.x; tw.step(DT, env); d += tw.x - x0; t += DT; }
        out[name] = { dist: +d.toFixed(2), meanDecel: +(((50 / 3.6) ** 2) / (2 * d)).toFixed(2), fallen: tw.fallen };
      }
      const [lo, hi] = range('tw_brake_rider');
      return { pass: out.dry.meanDecel >= pv('tw_brake_abs') && out.dry.meanDecel >= pv('tw_brake_min') && within(out.dry.meanDecel, lo - 0.3, hi + 0.3) && out.wet.meanDecel < out.dry.meanDecel && !out.dry.fallen && !out.wet.fallen,
        info: { ...out, r78Min: pv('tw_brake_min'), r78Abs: pv('tw_brake_abs'), estimate: [lo, hi] } };
    },
  },
  {
    name: 'ride_scooter_lean', tag: 'V', covers: ['tw_lean_dry', 'tw_lean_wet', 'tw_lean_tau', 'tw_steer_lock'],
    run() {
      // steady turns: the lean equals atan(v^2 / g R), R measured from the path itself (circle through three points)
      const rows = [];
      for (const [kmh, steer] of [[20, 0.5], [35, 0.6], [50, 0.8], [50, 1]]) {
        const tw = new TwoWheel(scooterSpec()), env = surfaceEnv('asphalt'); tw.v = kmh / 3.6;
        for (let i = 0; i < 240; i++) { tw.input = { throttle: 0.3, brake: 0, steer }; const v0 = tw.v; tw.step(DT, env); tw.v = v0; }
        const p = []; for (let i = 0; i < 90; i++) { tw.input = { throttle: 0, brake: 0, steer }; const v0 = tw.v; tw.step(DT, env); tw.v = v0; if (i % 30 === 0) p.push([tw.x, tw.z]); }
        const [a, b, c] = p, ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]);
        const R = ab * bc * ca / Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2, theory = Math.atan(tw.v * tw.v / (G * R)) * DEG;
        rows.push({ kmh, steer, R: +R.toFixed(1), lean: +(tw.lean * DEG).toFixed(2), theory: +theory.toFixed(2) });
      }
      // the cap: full steer at speed leans to the dry cap, and to the wet cap in the wet
      const capAt = (wet) => { const tw = new TwoWheel(scooterSpec()), env = { ...surfaceEnv('asphalt'), wet }; tw.v = 15; for (let i = 0; i < 180; i++) { tw.input = { throttle: 0, brake: 0, steer: 1 }; const v0 = tw.v; tw.step(DT, env); tw.v = v0; } return tw.lean * DEG; };
      // the lag: 63 % of a step in asked lean after tau
      const tw = new TwoWheel(scooterSpec()); tw.v = 12; let t = 0; const want = Math.atan(0.5 * Math.tan(pv('tw_lean_dry') * Math.PI / 180)); while (Math.abs(tw.lean) < 0.632 * want && t < 3) { tw.input = { throttle: 0, brake: 0, steer: 0.5 }; const v0 = tw.v; tw.step(DT); tw.v = v0; t += DT; }
      // walking pace: the bars steer, the turning circle from the lock
      const slow = new TwoWheel(scooterSpec()); slow.v = 0.8; slow.backT = 0; for (let i = 0; i < 30; i++) { slow.input = { throttle: 0.05, brake: 0, steer: 1 }; slow.step(DT); slow.v = 0.8; }
      const rLock = 1 / slow.kappa, rTheory = scooterSpec().wheelbase / Math.tan(pv('tw_steer_lock') * Math.PI / 180);
      const ok = rows.every((r) => near(r.lean, r.theory, 0.6) && r.lean < pv('tw_lean_dry') + 0.01);
      const dry = capAt(false), wet = capAt(true);
      return { pass: ok && near(dry, pv('tw_lean_dry'), 0.3) && near(wet, pv('tw_lean_wet'), 0.3) && near(t, pv('tw_lean_tau'), 0.05) && near(rLock, rTheory, 0.05),
        info: { rows, capDry: +dry.toFixed(1), capWet: +wet.toFixed(1), tau63: +t.toFixed(3), lockRadius: +rLock.toFixed(2), lockTheory: +rTheory.toFixed(2) } };
    },
  },
  {
    name: 'ride_scooter_lowside', tag: 'V', covers: ['tw_slide_mu', 'tw_crash_dv', 'tw_knock_v', 'mu_earth_dry', 'mu_asphalt_dry'],
    run() {
      // a 25 m circle ridden faster and faster: on dry earth (mu 0.68) it low-sides when the lean the circle needs passes
      // atan(mu); in the wet (gripFactor 0.6) earlier; on dry asphalt (mu 0.85) the clearance cap comes first: no fall
      const earth = circleRide(surfaceEnv('earth'), 25, 8, 0.4, 40), wet = circleRide({ ...surfaceEnv('earth', 0.6), wet: false }, 25, 6, 0.4, 40), tar = circleRide(surfaceEnv('asphalt'), 25, 8, 0.4, 25);
      const lim = (mu) => Math.atan(mu) * DEG;
      // the slide: on its side from 40 km/h it stops in v^2 / (2 mu_slide g)
      const s = new TwoWheel(scooterSpec()); s.v = 40 / 3.6; s.fall(1); let d = 0; for (let i = 0; i < 600 && s.v > 0; i++) { const x0 = s.x; s.step(DT); d += s.x - x0; }
      const dTheory = (40 / 3.6) ** 2 / (2 * pv('tw_slide_mu') * G);
      // an impact: losing more than the threshold throws the rider, less does not
      const h1 = new TwoWheel(scooterSpec()), h2 = new TwoWheel(scooterSpec()); h1.v = h2.v = 10; const thrown = h1.hit(pv('tw_crash_dv') + 0.5), kept = h2.hit(pv('tw_crash_dv') - 1);
      const k1 = new TwoWheel(scooterSpec()), k2 = new TwoWheel(scooterSpec()), knocked = k1.knock(pv('tw_knock_v') + 1, 0) && k1.fallen && k1.v > 0, stood = !k2.knock(pv('tw_knock_v') - 1, 0) && !k2.fallen;
      return { pass: earth.tw.fallen && near(earth.leanAtFall, lim(pv('mu_earth_dry')), 1.5) && wet.tw.fallen && wet.leanAtFall < earth.leanAtFall - 8 && wet.vAtFall < earth.vAtFall && near(wet.leanAtFall, lim(pv('mu_earth_dry') * 0.6), 1.5)
          && !tar.tw.fallen && tar.maxLean <= pv('tw_lean_dry') + 0.1 && Math.abs(s.lean) > 1.3 && near(d, dTheory, 0.6) && thrown && !kept && knocked && stood,
        info: { earth: { lean: +earth.leanAtFall?.toFixed(1), kmh: +(earth.vAtFall * 3.6).toFixed(1), grip: +lim(pv('mu_earth_dry')).toFixed(1) }, wet06: { lean: +wet.leanAtFall?.toFixed(1), kmh: +(wet.vAtFall * 3.6).toFixed(1) }, asphalt: { fallen: tar.tw.fallen, maxLean: +tar.maxLean.toFixed(1), cap: pv('tw_lean_dry') }, slide: { d: +d.toFixed(2), theory: +dTheory.toFixed(2), onSide: +(s.lean * DEG).toFixed(0) }, thrown, kept, knocked, stood } };
    },
  },
  // ---------------- boats ----------------
  {
    name: 'ride_boat_gozzo_speeds', tag: 'S', covers: ['gozzo_dims', 'gozzo_hp', 'gozzo_top_kn', 'gozzo_cruise_kn', 'hire_hp', 'hire_top_kn', 'gozzo_mass', 'hire_mass', 'gozzo_lwl', 'boat_eta', 'boat_bollard_v', 'disp_cw', 'disp_n', 'disp_w'],
    run() {
      const hire = runBoat('sangennaro', 1, 120).b.knots, big = runBoat('gozzo', 1, 120).b.knots;
      // the cruise: a part throttle holds 10 kn
      let lo = 0, hi = 1; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (runBoat('gozzo', m, 90).b.knots < pv('gozzo_cruise_kn')) lo = m; else hi = m; }
      return { pass: near(hire, pv('hire_top_kn'), 0.6) && near(big, pv('gozzo_top_kn'), 0.8) && within(hi, 0.15, 0.7), info: { hireKn: +hire.toFixed(2), listed: pv('hire_top_kn'), gozzoKn: +big.toFixed(2), listedTop: pv('gozzo_top_kn'), cruiseThrottle: +hi.toFixed(2), massT: [pv('hire_mass'), pv('gozzo_mass')] } };
    },
  },
  {
    name: 'ride_boat_hull_speed', tag: 'S', covers: ['hull_speed_k'],
    run() {
      // a displacement hull is held near hull speed: a quarter of the hire gozzo's power still makes about hull speed,
      // and four times the hire gozzo's power on the same hull adds only about a third
      const sp = boatSpec('sangennaro'), vh = hullSpeed(sp) / KN, quarter = runBoat('sangennaro', 0.25, 150).b.knots, full = runBoat('sangennaro', 1, 150).b.knots;
      const four = runBoat(null, 1, 150, 0, calm, { ...sp, power: sp.power * 4 }).b.knots;
      return { pass: near(vh, 2.43 * Math.sqrt(sp.LWL), 1e-6) && within(quarter / vh, 0.9, 1.15) && four / full < 1.5 && full / quarter > 1.15,
        info: { hullKn: +vh.toFixed(2), quarterPowerKn: +quarter.toFixed(2), fullKn: +full.toFixed(2), fourTimesKn: +four.toFixed(2) } };
    },
  },
  {
    name: 'ride_boat_rhib_planes', tag: 'S', covers: ['skiff_dims', 'skiff_hp', 'skiff_top_kn', 'skiff_plane_s', 'rhib_mass', 'plane_fn', 'plane_hump', 'plane_r', 'plane_cf', 'plane_bollard_v', 'fast_hp', 'fast_dims', 'fast_mass'],
    run() {
      const skiff = runBoat('skiff', 1, 60), rhib = runBoat('rhib', 1, 60), fast = runBoat('fast', 1, 60);
      return { pass: near(skiff.tPlane, pv('skiff_plane_s'), 1.0) && near(skiff.b.knots, pv('skiff_top_kn'), 1.5) && rhib.tPlane > skiff.tPlane && within(rhib.b.knots, 21, 26) && within(fast.b.knots, 30, 40) && fast.tPlane < rhib.tPlane,
        info: { skiff: { plane: +skiff.tPlane.toFixed(2), kn: +skiff.b.knots.toFixed(1), measured: [pv('skiff_plane_s'), pv('skiff_top_kn')] }, rhib: { plane: +rhib.tPlane.toFixed(2), kn: +rhib.b.knots.toFixed(1), kg: pv('rhib_mass') }, fast: { plane: +fast.tPlane.toFixed(2), kn: +fast.b.knots.toFixed(1) } } };
    },
  },
  {
    name: 'ride_boat_turn_stop', tag: 'F', covers: ['boat_turn_l', 'boat_turn_t', 'boat_stop_l', 'boat_astern', 'boat_wash', 'boat_drift', 'boat_spool', 'boat_shift_s'],
    run() {
      const res = {};
      for (const id of ['gozzo', 'rhib']) {
        const sp = boatSpec(id), b = new Boat(sp); b.input = { throttle: id === 'gozzo' ? 0.35 : 0.5, steer: 0 }; for (let i = 0; i < 1800; i++) b.step(DT, calm);
        b.input.steer = 1; for (let i = 0; i < 900; i++) b.step(DT, calm);
        let mnx = Infinity, mxx = -Infinity, mnz = Infinity, mxz = -Infinity; for (let i = 0; i < 1800; i++) { b.step(DT, calm); mnx = Math.min(mnx, b.x); mxx = Math.max(mxx, b.x); mnz = Math.min(mnz, b.z); mxz = Math.max(mxz, b.z); }
        const R = ((mxx - mnx) + (mxz - mnz)) / 4 / sp.L;
        // crash stop from cruise: full astern
        const c = new Boat(sp); c.input = { throttle: id === 'gozzo' ? 0.35 : 0.5, steer: 0 }; for (let i = 0; i < 1800; i++) c.step(DT, calm);
        const v0 = c.knots, x0 = c.x; c.input.throttle = -1; let t = 0; while (c.u > 0.05 && t < 60) { c.step(DT, calm); t += DT; }
        // steerage way: from rest, full throttle and full helm turn the bow within a few seconds (prop wash on the rudder)
        const w = new Boat(sp); w.input = { throttle: 1, steer: 1 }; for (let i = 0; i < 180; i++) w.step(DT, calm);
        res[id] = { turnRadiusL: +R.toFixed(2), stopL: +((c.x - x0) / sp.L).toFixed(2), fromKn: +v0.toFixed(1), stopS: +t.toFixed(1), turnedIn3s: +(-w.yaw * DEG).toFixed(0) };
      }
      const [tl, th] = range('boat_turn_l'), [sl, sh] = range('boat_stop_l');
      const ok = Object.values(res).every((r) => within(r.turnRadiusL, tl, th) && within(r.stopL, sl, sh) && r.turnedIn3s > 10);
      return { pass: ok, info: { ...res, turnRange: [tl, th], stopRange: [sl, sh] } };
    },
  },
  {
    name: 'ride_boat_grounding', tag: 'F', covers: ['gozzo_draft', 'rhib_draft'],
    run() {
      // a shoal rising toward +x: 3 m of water at x = 0, the seabed 0.1 m shallower per metre
      const depth = (x) => 3 - 0.1 * x, env = { ...calm, depth: (x, z) => depth(x) };
      const out = {};
      for (const id of ['gozzo', 'rhib']) {
        const sp = boatSpec(id), b = new Boat(sp, -40, 0, 0); b.input = { throttle: 0.6, steer: 0 }; let ev = 0, t = 0;
        while (t < 40) { b.step(DT, env); t += DT; if (b.event === 1) ev++; }
        const bow = b.x + sp.L * 0.42, stoppedAt = depth(bow);
        b.input.throttle = -0.8; for (let i = 0; i < 300; i++) b.step(DT, env);
        out[id] = { draft: sp.draft, bowDepth: +stoppedAt.toFixed(2), scrapes: ev, aground: b.aground, backedOff: b.u < -0.3 };
      }
      const ok = Object.values(out).every((r) => r.bowDepth <= r.draft + 0.05 && r.bowDepth > r.draft - 0.3 && r.scrapes === 1 && r.backedOff);
      // the harbour works are solid: a boat driven at the old jetty stops against it (a bump) instead of passing through
      const S = createRideSolids(DRESSING), jetty = DRESSING.decks.find((d) => d.kind === 'jetty'), mid = { x: jetty.x + jetty.ux * jetty.L / 2, z: jetty.z + jetty.uz * jetty.L / 2 };
      const ax = -jetty.uz, az = jetty.ux, start = { x: mid.x + ax * 25, z: mid.z + az * 25 }, yaw = Math.atan2(az, -ax);
      const b = new Boat(boatSpec('gozzo'), start.x, start.z, yaw); b.input = { throttle: 0.4, steer: 0 }; let bumps = 0;
      const env2 = { ...calm, solid: (x, z, r, o) => S.solid(x, z, r, o, SEA) };
      for (let i = 0; i < 1200; i++) { b.step(DT, env2); if (b.event === 2) bumps++; }
      const across = (b.x - mid.x) * ax + (b.z - mid.z) * az;
      return { pass: ok && bumps >= 1 && across > jetty.W / 2, info: { ...out, jetty: { bumps, acrossFromAxis: +across.toFixed(2), halfWidth: jetty.W / 2 }, solids: S.count } };
    },
  },
  {
    name: 'ride_sea_state', tag: 'V', covers: ['sea_hs_default'],
    run() {
      // four times the standard deviation of the summed swells is the sea state's Hs; a gozzo rides them (heave, pitch, roll)
      const sea = { hs: pv('sea_hs_default'), dir: 0.4, period: 4 }; let s = 0, s2 = 0, n = 0;
      for (let k = 0; k < 4000; k++) { const e = seaSample(sea, (k * 7.31) % 300, (k * 3.17) % 300, k * 0.37); s += e; s2 += e * e; n++; }
      const sd = Math.sqrt(s2 / n - (s / n) ** 2), b = new Boat(boatSpec('gozzo')); let mp = 0, mr = 0, mh = 0;
      for (let i = 0; i < 1200; i++) { b.step(DT, { sea, t: i * DT }); mp = Math.max(mp, Math.abs(b.pitch)); mr = Math.max(mr, Math.abs(b.roll)); mh = Math.max(mh, Math.abs(b.heave)); }
      return { pass: near(4 * sd, sea.hs, 0.04) && mp > 0.002 && mr > 0.002 && mh > 0.02 && mh < sea.hs, info: { hs: sea.hs, fourSd: +(4 * sd).toFixed(3), maxPitchDeg: +(mp * DEG).toFixed(2), maxRollDeg: +(mr * DEG).toFixed(2), maxHeave: +mh.toFixed(3) } };
    },
  },
  // ---------------- pilots ----------------
  {
    name: 'ride_pilot_route', tag: 'F', covers: [],
    run() {
      // a winding 1 km road: a scooter's pilot keeps within a lane width of it and gets to the end
      const route = []; for (let x = 0; x <= 860; x += 10) route.push([x, 38 * Math.sin(x / 70) + 20 * Math.sin(x / 23)]);
      const tw = new TwoWheel(scooterSpec(), route[0][0], route[0][1], Math.atan2(-(route[1][1] - route[0][1]), route[1][0] - route[0][0]));
      const p = createPilot('scooter', { route, speed: 50 / 3.6 }), inp = { throttle: 0, brake: 0, steer: 0 }, env = surfaceEnv('asphalt');
      let worst = 0, t = 0, len = 0, vmax = 0; for (let i = 1; i < route.length; i++) len += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
      while (!p.done() && t < 300 && !tw.fallen) { p.control(tw, inp); tw.input = inp; tw.step(DT, env); t += DT; if (t > 2) worst = Math.max(worst, p.dev); vmax = Math.max(vmax, tw.v); }
      // a boat's helmsman on a route round three marks
      const marks = [[0, 0], [150, 0], [150, -150], [0, -150], [0, 0]], bp = createPilot('boat', { route: marks, speed: 4 }), b = new Boat(boatSpec('gozzo'), 0, 0, 0), bi = { throttle: 0, steer: 0 };
      let bWorst = 0, bt = 0; while (!bp.done() && bt < 400) { bp.control({ x: b.x, z: b.z, yaw: b.yaw, v: b.u, spec: b.spec }, bi); b.input = bi; b.step(DT, calm); bt += DT; if (bt > 5) bWorst = Math.max(bWorst, bp.dev); }
      return { pass: p.done() && !tw.fallen && worst < 3.0 && len > 1000 && bp.done() && bWorst < 15, info: { routeM: Math.round(len), worstDevM: +worst.toFixed(2), seconds: +t.toFixed(1), maxKmh: +(vmax * 3.6).toFixed(1), boat: { done: bp.done(), worstDevM: +bWorst.toFixed(1), seconds: +bt.toFixed(0) } } };
    },
  },
  {
    name: 'ride_pilot_chase_flee', tag: 'F', covers: [],
    run() {
      const env = surfaceEnv('asphalt');
      // scooters on a long winding road: a target at 30 km/h, a chaser starting 80 m behind
      const road = []; for (let x = 0; x <= 2000; x += 10) road.push([x, 30 * Math.sin(x / 90)]);
      const T = new TwoWheel(scooterSpec(), 80, road[8][1], 0), Cs = new TwoWheel(scooterSpec(), 0, road[0][1], 0);
      const tp = createPilot('scooter', { route: road.slice(8), speed: 30 / 3.6 }), tgt = { x: 0, z: 0, vx: 0, vz: 0 }, cp = createPilot('scooter', { chase: tgt });
      const i1 = { throttle: 0, brake: 0, steer: 0 }, i2 = { throttle: 0, brake: 0, steer: 0 };
      let t = 0, gap0 = Math.hypot(T.x - Cs.x, T.z - Cs.z), minGap = Infinity;
      while (t < 60) { tp.control(T, i1); T.input = i1; T.step(DT, env); tgt.x = T.x; tgt.z = T.z; tgt.vx = Math.cos(T.yaw) * T.v; tgt.vz = -Math.sin(T.yaw) * T.v; cp.control(Cs, i2); Cs.input = i2; Cs.step(DT, env); t += DT; if (t > 20) minGap = Math.min(minGap, Math.hypot(T.x - Cs.x, T.z - Cs.z)); }
      // flee on a road grid (streets every 60 m) from a pursuer at walking pace
      const roads = []; for (let k = -4; k <= 4; k++) { const a = [], b = []; for (let s = -240; s <= 240; s += 5) { a.push({ x: s, z: k * 60 }); b.push({ x: k * 60, z: s }); } roads.push({ pts: a }, { pts: b }); }
      const F = new TwoWheel(scooterSpec(), 0, 0, 0), threat = { x: -15, z: 0 }, fp = createPilot('scooter', { flee: threat }, { roads }), i3 = { throttle: 0, brake: 0, steer: 0 };
      const fGap0 = Math.hypot(F.x - threat.x, F.z - threat.z); let tf = 0, offRoad = 0;
      while (tf < 20) { fp.control(F, i3); F.input = i3; F.step(DT, env); const dx = F.x - threat.x, dz = F.z - threat.z, d = Math.hypot(dx, dz) || 1; threat.x += dx / d * 1.5 * DT; threat.z += dz / d * 1.5 * DT; tf += DT;
        const onX = Math.abs(F.z - Math.round(F.z / 60) * 60), onZ = Math.abs(F.x - Math.round(F.x / 60) * 60); if (Math.min(onX, onZ) > 4) offRoad++; }
      const fGap = Math.hypot(F.x - threat.x, F.z - threat.z);
      // boats: the RHIB closes on a gozzo; a fast boat opens the gap from a gozzo and keeps off a shoal
      const gz = new Boat(boatSpec('gozzo'), 0, 0, 0), rh = new Boat(boatSpec('rhib'), -150, 30, 0), bt = { x: 0, z: 0, vx: 0, vz: 0 }, rp = createPilot('boat', { chase: bt }), bi = { throttle: 0, steer: 0 };
      let bmin = Infinity; for (let i = 0; i < 60 * 60; i++) { gz.input = { throttle: 0.35, steer: 0.1 }; gz.step(DT, calm); bt.x = gz.x; bt.z = gz.z; bt.vx = Math.cos(gz.yaw) * gz.u; bt.vz = -Math.sin(gz.yaw) * gz.u; rp.control({ x: rh.x, z: rh.z, yaw: rh.yaw, v: rh.u, spec: rh.spec }, bi); rh.input = bi; rh.step(DT, calm); bmin = Math.min(bmin, Math.hypot(gz.x - rh.x, gz.z - rh.z)); }
      const depth = (x, z) => (z < -60 ? 0.2 : 20), fb = new Boat(boatSpec('fast'), 0, 0, Math.PI / 2), from = { x: 0, z: 30 }, fbp = createPilot('boat', { flee: from }, { depth, draft: 0.45 }), fi = { throttle: 0, steer: 0 };
      let fb0 = 30, grounded = false; for (let i = 0; i < 60 * 30; i++) { fbp.control({ x: fb.x, z: fb.z, yaw: fb.yaw, v: fb.u, spec: fb.spec }, fi); fb.input = fi; fb.step(DT, { ...calm, depth }); if (fb.aground) grounded = true; const dx = fb.x - from.x, dz = fb.z - from.z, d = Math.hypot(dx, dz) || 1; from.x += dx / d * 4 * DT; from.z += dz / d * 4 * DT; }
      const fbGap = Math.hypot(fb.x - from.x, fb.z - from.z);
      return { pass: minGap < 15 && gap0 > 70 && fGap > fGap0 + 60 && offRoad < 120 && !F.fallen && bmin < 12 && fbGap > fb0 + 100 && !grounded,
        info: { scooterChase: { gap0: +gap0.toFixed(0), minGapAfter20s: +minGap.toFixed(1) }, scooterFlee: { gap0: +fGap0.toFixed(0), gap: +fGap.toFixed(0), stepsOffRoad: offRoad }, boatChase: { minGap: +bmin.toFixed(1) }, boatFlee: { gap: +fbGap.toFixed(0), grounded } } };
    },
  },
  // ---------------- other ----------------
  {
    name: 'ride_sea_zones', tag: 'S', covers: ['bathing_strip_m', 'bathing_kn', 'coast_band_m', 'coast_kn', 'park_kn'],
    run() {
      const Z = seaZones(island()), pts = { harbourBasin: [232, -800], offHarbour: [220, -1100], openSea: [220, -1300], offBeach: [99, 874], land: [160, -800] }, out = {};
      for (const [k, [x, z]] of Object.entries(pts)) { const r = Z.at(x, z); out[k] = [r.zone, r.kn]; }
      return { pass: out.harbourBasin[1] === pv('coast_kn') && out.offHarbour[1] === pv('coast_kn') && out.openSea[1] === pv('park_kn') && out.offBeach[1] === pv('bathing_kn') && out.land[1] === 0, info: out };
    },
  },
  {
    name: 'ride_save_roundtrip', tag: 'F', covers: [],
    async run() {
      const R = await rapier(), world = new R.World({ x: 0, y: -G, z: 0 });
      const mk = (kind, spec, sim) => ({ kind, spec, sim, body: createRideBody(R, world, kind, spec, sim.x, 0, sim.z, sim.yaw), colour: 0x8fb9c9 });
      const a = mk('scooter', scooterSpec(), new TwoWheel(scooterSpec(), 12.5, -3.25, 0.7)); a.sim.v = 8; a.sim.fall(-1); a.taken = { x: 12, z: -3 };
      const b = mk('boat', boatSpec('sangennaro'), new Boat(boatSpec('sangennaro'), 240.1, -790.6, -1.2)); b.sim.moored = true; b.name = 'San Gennaro';
      const data = JSON.parse(JSON.stringify({ rides: [packRide(a), packRide(b)] }));
      const a2 = unpackRide(mk('scooter', scooterSpec(), new TwoWheel(scooterSpec())), data.rides[0]), b2 = unpackRide(mk('boat', boatSpec('sangennaro'), new Boat(boatSpec('sangennaro'))), data.rides[1]);
      const same = (p, q) => near(p.sim.x, q.sim.x, 0.01) && near(p.sim.z, q.sim.z, 0.01) && near(p.sim.yaw, q.sim.yaw, 0.002);
      const ok = same(a, a2) && same(b, b2) && a2.sim.fallen && a2.sim.fallSide === -1 && b2.sim.moored && a2.taken && a2.taken.x === 12 && data.rides[1].spec === 'sangennaro';
      world.free();
      return { pass: ok, info: { saved: data.rides } };
    },
  },
];
