// Pilots: AI riders on two-wheelers and helmsmen on boats, for the missions' scooter tail (m02) and boat chases (m03,
// m07, m11). Pure module; deterministic; nothing is allocated per control() call once a plan is set.
//   const p = createPilot(kind 'scooter' | 'boat', plan, opts)
//   plan: { route: [[x, z], ...], loop?, speed? }      follow a route (scooters: the road's curve speeds, js/sim/driver.js)
//         { chase: target, gap? }                      aim at where the target will be (scooters: along its trail)
//         { flee: from }                               away from a threat (scooters: along the road graph; boats: open water)
//   target / from: anything with x, z and (optional) vx, vz, read every call
//   opts: { roads (isl.roads, scooters' flee), depth(x, z) (boats: metres of water), draft, limit(x, z) -> knots or 0 }
//   p.control(me, out) -> out   me: { x, z, yaw, v (m/s ahead), spec, aground? (boats) }; out: scooter { throttle, brake, steer },
//                                boat { throttle, steer }
//   p.done(), p.dev (metres off the route), p.gap (metres to the target)
// Scooter steering: pure pursuit gives the path curvature; the lean that holds it is atan(v^2 kappa / g), and the
// scooter's steer input is a share of its lean cap (js/sim/vehicle/twowheel.js). Boats steer by heading error, slow
// for the turn, and look ahead for shallows (a depth check at their speed's reach and to either side).
import { Driver, cornerSpeed } from './driver.js';

const G = 9.80665, wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// a route of points -> a driving path (2 m samples, smoothed, radius and curve speed at each), as js/sim/driver.js's lanePath
export function routePath(pts, limit = 50 / 3.6, closed = false) {
  const res = [], N = pts.length;
  for (let i = 0; i < (closed ? N : N - 1); i++) { const a = pts[i], b = pts[(i + 1) % N], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2)); for (let k = 0; k < n; k++) res.push({ x: a[0] + (b[0] - a[0]) * k / n, z: a[1] + (b[1] - a[1]) * k / n, limit }); }
  if (!closed) res.push({ x: pts[N - 1][0], z: pts[N - 1][1], limit });
  const M = res.length, at = (i) => (closed ? res[((i % M) + M) % M] : res[Math.max(0, Math.min(M - 1, i))]);
  for (let pass = 0; pass < 2; pass++) { const nx = res.map((p, i) => (i === 0 || i === M - 1) && !closed ? p.x : (at(i - 1).x + 2 * p.x + at(i + 1).x) / 4), nz = res.map((p, i) => (i === 0 || i === M - 1) && !closed ? p.z : (at(i - 1).z + 2 * p.z + at(i + 1).z) / 4); res.forEach((p, i) => { p.x = nx[i]; p.z = nz[i]; }); }
  let s = 0; res.forEach((p, i) => { if (i) s += Math.hypot(p.x - res[i - 1].x, p.z - res[i - 1].z); p.s = s; });
  res.forEach((p, i) => {
    const a = at(i - 3), c = at(i + 3), ab = Math.hypot(p.x - a.x, p.z - a.z), bc = Math.hypot(c.x - p.x, c.z - p.z), ca = Math.hypot(a.x - c.x, a.z - c.z);
    const area2 = Math.abs((p.x - a.x) * (c.z - a.z) - (c.x - a.x) * (p.z - a.z));
    p.R = area2 < 1e-6 ? 1e6 : (ab * bc * ca) / (2 * area2); p.vmax = Math.min(p.limit, cornerSpeed(Math.max(p.R, 4)));
  });
  return { pts: res, length: closed ? s + Math.hypot(res[0].x - res[M - 1].x, res[0].z - res[M - 1].z) : s, closed };
}

// the road graph for fleeing: road points about 10 m apart, joined along each road and where roads meet
export function roadGraph(roads) {
  const X = [], Z = [], adj = [];
  const add = (x, z) => { X.push(x); Z.push(z); adj.push([]); return X.length - 1; };
  const link = (a, b) => { if (a !== b && !adj[a].includes(b)) { adj[a].push(b); adj[b].push(a); } };
  const grid = new Map(), key = (x, z) => Math.floor(x / 12) + ',' + Math.floor(z / 12);
  for (const r of roads) {
    let prev = -1, acc = 0;
    for (let i = 0; i < r.pts.length; i++) {
      const p = r.pts[i]; if (i) acc += Math.hypot(p.x - r.pts[i - 1].x, p.z - r.pts[i - 1].z);
      if (i && i < r.pts.length - 1 && acc < 10) continue; acc = 0;
      const n = add(p.x, p.z); if (prev >= 0) link(prev, n); prev = n;
      const k = key(p.x, p.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(n);
    }
  }
  // junctions: nodes of different roads within 7 m
  for (let n = 0; n < X.length; n++) { const i = Math.floor(X[n] / 12), j = Math.floor(Z[n] / 12);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const m of grid.get((i + di) + ',' + (j + dj)) || []) if (m > n && Math.hypot(X[m] - X[n], Z[m] - Z[n]) < 7) link(n, m); }
  const nearest = (x, z) => { let b = 0, bd = Infinity; for (let n = 0; n < X.length; n++) { const d = (X[n] - x) ** 2 + (Z[n] - z) ** 2; if (d < bd) { bd = d; b = n; } } return b; };
  return { X, Z, adj, nearest };
}

export function createPilot(kind, plan, opts = {}) {
  const boat = kind === 'boat';
  let path = null, driver = null, mode = plan.route ? 'route' : plan.chase ? 'chase' : 'flee';
  const P = { dev: 0, gap: 0, mode, plan, side: 1, avoidN: 0, avoidOff: 0, avoidSlow: 1 };
  // ---- route ----
  if (plan.route) { path = routePath(plan.route, plan.speed || (boat ? 8 : 50 / 3.6), !!plan.loop); driver = new Driver(path); }
  // ---- chase: the target's trail (scooters keep to where it rode), its predicted position (boats) ----
  const TRAIL = 400, tx = new Float32Array(TRAIL), tz = new Float32Array(TRAIL); let tn = 0, th = 0, ti = 0;
  const trailAt = (k) => { const i = (th - tn + k + TRAIL * 2) % TRAIL; return i; };
  // ---- flee on the road graph: the next few nodes, chosen to open the distance from the threat ----
  const G2 = !boat && plan.flee && opts.roads ? roadGraph(opts.roads) : null; let fleeNodes = [], fleeAt = -1;
  const fleeTo = { x: 0, z: 0 };
  const car = { x: 0, z: 0, hx: 1, hz: 0, v: 0, wheelbase: 1.25, maxSteer: Math.PI / 2 };

  // scooter: steer toward (ax, az) at speed v with curvature from pure pursuit
  function leanSteer(me, ax, az, out) {
    const hx = Math.cos(me.yaw), hz = -Math.sin(me.yaw), dx = ax - me.x, dz = az - me.z, d = Math.hypot(dx, dz) || 1;
    const alpha = Math.atan2(hx * dz - hz * dx, hx * dx + hz * dz);   // + when the point is to the right
    const kappa = 2 * Math.sin(alpha) / Math.max(d, 2), v = Math.max(me.v, 1);
    const sp = me.spec, cap = Math.min(sp.leanDry, Math.atan(v * v * Math.tan(sp.lock) / (G * sp.wheelbase)));
    const lean = Math.atan(v * v * kappa / G);
    out.steer = Math.max(-1, Math.min(1, me.v < 2.2 ? kappa * sp.wheelbase / Math.tan(sp.lock) : Math.tan(lean) / Math.tan(Math.max(cap, 0.02))));
    return alpha;
  }
  function speedTo(me, vT, out) { const err = vT - me.v; out.throttle = Math.max(0, Math.min(1, err * 0.6)); out.brake = Math.max(0, Math.min(1, -err * 0.5)); }
  // boat: helm toward a bearing, keeping off the shallows
  function helm(me, ax, az, vT, out) {
    const sp = me.spec; let want = Math.atan2(-(az - me.z), ax - me.x);
    if (opts.depth) {
      // look ahead as far as the boat runs in 4 s (and its turning circle): the way to the goal over shallows turns
      // to the nearest clear heading, on the side chosen last time while it stays clear. The search runs every eighth
      // call (about 7 times a second); in between the boat keeps the offset it found.
      if (P.avoidN-- <= 0) {
        P.avoidN = 7; P.avoidOff = 0; P.avoidSlow = 1;
        const reach = Math.max(30, sp.L * 3, Math.abs(me.v) * 4), draft = (opts.draft || sp.draft || 0.7) + 0.6;
        const clear = (a, r) => { for (let k = 1; k <= 4; k++) { const d = r * k / 4; if (opts.depth(me.x + Math.cos(a) * d, me.z - Math.sin(a) * d) < draft) return false; } return true; };
        if (!clear(want, reach)) {
          let found = false;
          for (let k = 1; k <= 10 && !found; k++) for (let j = 0; j < 2; j++) { const sg = j ? -P.side : P.side, a = want + sg * k * 0.3; if (clear(a, reach)) { P.avoidOff = sg * k * 0.3; if (j) P.side = sg; found = true; break; } }
          P.avoidSlow = !found ? -1 : Math.abs(P.avoidOff) > 1.6 ? 0.6 : 1;
        }
      }
      want += P.avoidOff; if (P.avoidSlow < 0) vT = Math.min(vT, 1.5); else vT *= P.avoidSlow;
    }
    // aground: back off astern first (helm amidships), then try again
    if (me.aground) { out.throttle = -0.8; out.steer = 0; return 0; }
    const err = wrap(me.yaw - want);   // + when the goal is to starboard (yaw must decrease)
    out.steer = Math.max(-1, Math.min(1, err * 1.8));
    const slow = Math.abs(err) > 1.2 ? 0.45 : Math.abs(err) > 0.6 ? 0.75 : 1;
    let lim = vT * slow; if (opts.limit && plan.obeyLimits) { const kn = opts.limit(me.x, me.z); if (kn > 0) lim = Math.min(lim, kn * 0.5144); }
    const e = lim - me.v; out.throttle = Math.max(-1, Math.min(1, e * 0.5 + (lim > 0.5 ? 0.25 : 0)));
    return err;
  }

  P.control = (me, out) => {
    if (mode === 'route') {
      if (boat) {
        const pts = path.pts; let b = driver.i, bd = Infinity; for (let k = 0; k < 30; k++) { const q = pts[Math.min(pts.length - 1, driver.i + k)], d = Math.hypot(q.x - me.x, q.z - me.z); if (d < bd) { bd = d; b = Math.min(pts.length - 1, driver.i + k); } }
        driver.i = b; P.dev = bd; const ahead = pts[Math.min(pts.length - 1, b + Math.max(3, Math.round(me.spec.L * 1.5 / 2)))];
        helm(me, ahead.x, ahead.z, plan.speed || 4, out); if (driver.done()) { out.throttle = Math.min(out.throttle, 0); out.steer = 0; }
        return out;
      }
      car.x = me.x; car.z = me.z; car.hx = Math.cos(me.yaw); car.hz = -Math.sin(me.yaw); car.v = me.v; car.wheelbase = me.spec.wheelbase;
      const c = driver.control(car); P.dev = driver.dev;
      // the driver's steering angle (delta over a quarter turn of lock) -> path curvature -> the lean that holds it
      const kappa = Math.tan(c.steer * Math.PI / 2 * 0.999) / me.spec.wheelbase, v = Math.max(me.v, 1), sp = me.spec;
      const cap = Math.min(sp.leanDry, Math.atan(v * v * Math.tan(sp.lock) / (G * sp.wheelbase)));
      out.steer = Math.max(-1, Math.min(1, me.v < 2.2 ? kappa * sp.wheelbase / Math.tan(sp.lock) : (v * v * kappa / G) / Math.tan(Math.max(cap, 0.02))));
      out.throttle = c.throttle; out.brake = c.brake;
      return out;
    }
    if (mode === 'chase') {
      const T = plan.chase, tvx = T.vx || 0, tvz = T.vz || 0, dx = T.x - me.x, dz = T.z - me.z, d = Math.hypot(dx, dz), tv = Math.hypot(tvx, tvz);
      P.gap = d;
      // aim at where the target will be when we get there (closing speed over the gap, at most 3 s ahead)
      const close = Math.max(3, me.v - (tvx * dx + tvz * dz) / (d || 1)), tp = Math.min(3, d / close), ax = T.x + tvx * tp, az = T.z + tvz * tp;
      const hold = plan.gap || 0, vT = hold ? Math.max(0, tv + (d - hold) * 0.4) : Math.max(tv + 6, 12);
      if (boat) { helm(me, ax, az, vT, out); return out; }
      // scooters keep to the target's trail (it rode on the road), steering for the trail point a look-ahead away
      if (!tn || Math.hypot(T.x - tx[(th - 1 + TRAIL) % TRAIL], T.z - tz[(th - 1 + TRAIL) % TRAIL]) > 2) { tx[th] = T.x; tz[th] = T.z; th = (th + 1) % TRAIL; tn = Math.min(TRAIL, tn + 1); ti = Math.max(0, ti - (tn === TRAIL ? 1 : 0)); }
      let bi = ti, bd = Infinity; for (let k = ti; k < Math.min(tn, ti + 40); k++) { const i = trailAt(k), e = (tx[i] - me.x) ** 2 + (tz[i] - me.z) ** 2; if (e < bd) { bd = e; bi = k; } } ti = bi;
      const look = Math.max(3, Math.round((2.5 + 0.55 * me.v * 2) / 2)), k2 = Math.min(tn - 1, ti + look), i2 = trailAt(k2);
      const near = d < 12 ? [ax, az] : [tx[i2], tz[i2]];
      leanSteer(me, near[0], near[1], out); speedTo(me, Math.min(vT, 26), out);
      return out;
    }
    // flee
    const F = plan.flee, dx = me.x - F.x, dz = me.z - F.z, d = Math.hypot(dx, dz) || 1; P.gap = d;
    if (boat) { fleeTo.x = me.x + dx / d * 80; fleeTo.z = me.z + dz / d * 80; helm(me, fleeTo.x, fleeTo.z, plan.speed || 30, out); return out; }
    if (G2) {
      if (fleeAt < 0) { fleeAt = G2.nearest(me.x, me.z); fleeNodes = [fleeAt]; }
      // reached the next node: choose the following one, looking two links ahead for the most distance from the threat
      const nx = G2.X[fleeNodes[0]], nz = G2.Z[fleeNodes[0]];
      if (Math.hypot(nx - me.x, nz - me.z) < 6) {
        const cur = fleeNodes[0], prev = fleeAt; let best = -1, bs = -Infinity;
        for (const a of G2.adj[cur]) { if (a === prev && G2.adj[cur].length > 1) continue; let s = Math.hypot(G2.X[a] - F.x, G2.Z[a] - F.z);
          for (const b of G2.adj[a]) if (b !== cur) s = Math.max(s, Math.hypot(G2.X[b] - F.x, G2.Z[b] - F.z) - 2);
          if (s > bs) { bs = s; best = a; } }
        fleeAt = cur; fleeNodes[0] = best >= 0 ? best : cur;
      }
      leanSteer(me, G2.X[fleeNodes[0]], G2.Z[fleeNodes[0]], out); speedTo(me, plan.speed || 22, out);
      return out;
    }
    leanSteer(me, me.x + dx / d * 30, me.z + dz / d * 30, out); speedTo(me, plan.speed || 22, out); return out;
  };
  P.done = () => (mode === 'route' ? driver.done() : false);
  return P;
}
