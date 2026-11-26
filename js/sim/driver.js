// Path-following driver: the scripted test bot now, the basis of traffic drivers later. Pure module.
// Steering is pure pursuit on a lane path. Speed is the lower of the road's limit and the FHWA cornering law
// (preferred lateral acceleration K sqrt(1/R), capped at 0.4 g), reached with comfortable braking.
import { register, S, C, pv } from './params.js';

register({
  fhwa_driver: { t: 'FHWA-HRT-08-019 driver model: preferred lateral acceleration K sqrt(1/R) m/s2, K = 36.0 average car driver, cap 0.4 g', u: 'https://www.fhwa.dot.gov/publications/research/safety/08019/sect4.cfm' },
  av_decel: { t: 'User evaluation of comfortable deceleration profiles (test track): 1.5 to 2.5 m/s2 preferred for routine braking', u: 'https://eprints.whiterose.ac.uk/id/eprint/216873/3/User%20evaluation%20of%20comfortable%20deceleration%20profiles%20for%20highly%20automated%20driving%20Findings%20from%20a%20test%20track%20study.pdf' },
  trid_turns: { t: 'TRID 776086: 85th-percentile speed mid-way through right turns on 19 urban approaches, 20.9 to 33.8 km/h', u: 'https://trid.trb.org/View/776086' },
}, {
  drv_k_curve: S(36.0, 'm^1.5/s2', 'fhwa_driver', 'average car driver'),
  drv_alat_cap: S(0.4, 'g', 'fhwa_driver', 'cap on preferred lateral acceleration (an engineering assumption in the source)'),
  drv_decel: S(2.0, 'm/s2', 'av_decel', 'middle of the 1.5 to 2.5 m/s2 preferred range'),
  drv_lookahead_t: C(0.55, 's', 'fhwa_driver', 'pure-pursuit look-ahead time; steering-control constant, not from the source', [0.3, 1.0]),
  junction_turn_radius: C(7, 'm', 'trid_turns', 'radius of the path through a junction turn; gives 19 km/h by the cornering law, just under the measured 20.9 to 33.8 km/h', [6, 12]),
});

// Speed (m/s) a driver chooses on a bend of radius R (m).
export function cornerSpeed(R) {
  const a = Math.min(pv('drv_k_curve') * Math.sqrt(1 / R), pv('drv_alat_cap') * pv('g'));
  return Math.sqrt(a * R);
}

// Build a drivable lane path from road pieces: [{ road, from: [x, z], to: [x, z] }, ...]. Each piece runs along the
// road between the points nearest `from` and `to`, offset to the right-hand lane; consecutive pieces are joined by
// a circular arc (the junction turn). Returns points 2 m apart with arc length s, radius of curvature R and the
// speed a driver would choose there (m/s). `closed` joins the end to the start.
export function lanePath(isl, pieces, closed = false) {
  const runs = pieces.map((pc) => {
    const r = isl.roads.find((q) => q.id === pc.road), near = (pt) => { let b = 0, bd = Infinity; r.pts.forEach((p, i) => { const d = Math.hypot(p.x - pt[0], p.z - pt[1]); if (d < bd) { bd = d; b = i; } }); return b; };
    const i0 = near(pc.from), i1 = near(pc.to), step = i1 >= i0 ? 1 : -1, off = r.width / 4, out = [];
    for (let i = i0; i !== i1 + step; i += step) {
      const a = r.pts[Math.max(0, Math.min(r.pts.length - 1, i - step))], b = r.pts[Math.max(0, Math.min(r.pts.length - 1, i + step))];
      const tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1;
      out.push({ x: r.pts[i].x - (tz / L) * off, z: r.pts[i].z + (tx / L) * off, limit: r.limit / 3.6 });
    }
    return out;
  });
  // junction arcs between consecutive runs
  const Rj = pv('junction_turn_radius'), n = runs.length;
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const cur = runs[k], nxt = runs[(k + 1) % n]; if (cur.length < 6 || nxt.length < 6) continue;
    const A = cur[cur.length - 1], A0 = cur[cur.length - 4], B = nxt[0], B1 = nxt[3];
    let d1 = { x: A.x - A0.x, z: A.z - A0.z }, d2 = { x: B1.x - B.x, z: B1.z - B.z }; const l1 = Math.hypot(d1.x, d1.z), l2 = Math.hypot(d2.x, d2.z);
    d1 = { x: d1.x / l1, z: d1.z / l1 }; d2 = { x: d2.x / l2, z: d2.z / l2 };
    const det = -d1.x * d2.z + d2.x * d1.z, dotp = d1.x * d2.x + d1.z * d2.z; if (Math.abs(det) < 0.1) continue;       // nearly straight on
    const t = ((B.x - A.x) * -d2.z + d2.x * (B.z - A.z)) / det, X = { x: A.x + d1.x * t, z: A.z + d1.z * t };
    const phi = Math.acos(Math.max(-1, Math.min(1, dotp))), T = Rj * Math.tan(phi / 2), sg = Math.sign(d1.x * d2.z - d1.z * d2.x);
    const P1 = { x: X.x - d1.x * T, z: X.z - d1.z * T }, P2 = { x: X.x + d2.x * T, z: X.z + d2.z * T }, Cc = { x: P1.x - d1.z * sg * Rj, z: P1.z + d1.x * sg * Rj };
    const lim = Math.min(A.limit, B.limit);
    while (cur.length > 2 && (cur[cur.length - 1].x - P1.x) * d1.x + (cur[cur.length - 1].z - P1.z) * d1.z > -0.5) cur.pop();
    while (nxt.length > 2 && (nxt[0].x - P2.x) * d2.x + (nxt[0].z - P2.z) * d2.z < 0.5) nxt.shift();
    const a1 = Math.atan2(P1.z - Cc.z, P1.x - Cc.x), m = Math.max(3, Math.ceil(phi * Rj / 1.5));
    for (let q = 0; q <= m; q++) { const a = a1 + sg * phi * q / m; cur.push({ x: Cc.x + Math.cos(a) * Rj, z: Cc.z + Math.sin(a) * Rj, limit: lim }); }
  }
  const raw = runs.flat();
  // resample at 2 m and soften the joins
  const res = [], N = raw.length;
  for (let i = 0; i < (closed ? N : N - 1); i++) { const a = raw[i], b = raw[(i + 1) % N], L = Math.hypot(b.x - a.x, b.z - a.z), nn = Math.max(1, Math.round(L / 2)); for (let k = 0; k < nn; k++) res.push({ x: a.x + (b.x - a.x) * k / nn, z: a.z + (b.z - a.z) * k / nn, limit: Math.min(a.limit, b.limit) }); }
  if (!closed) res.push({ ...raw[N - 1] });
  const M = res.length, at = (i) => (closed ? res[((i % M) + M) % M] : res[Math.max(0, Math.min(M - 1, i))]);
  for (let pass = 0; pass < 2; pass++) { const nx = res.map((p, i) => (at(i - 1).x + 2 * p.x + at(i + 1).x) / 4), nz = res.map((p, i) => (at(i - 1).z + 2 * p.z + at(i + 1).z) / 4); res.forEach((p, i) => { p.x = nx[i]; p.z = nz[i]; }); }
  let s = 0;
  res.forEach((p, i) => { if (i) s += Math.hypot(p.x - res[i - 1].x, p.z - res[i - 1].z); p.s = s; });
  const length = closed ? s + Math.hypot(res[0].x - res[M - 1].x, res[0].z - res[M - 1].z) : s;
  res.forEach((p, i) => {   // radius from the circle through three points about 6 m apart
    const a = at(i - 3), c = at(i + 3), ab = Math.hypot(p.x - a.x, p.z - a.z), bc = Math.hypot(c.x - p.x, c.z - p.z), ca = Math.hypot(a.x - c.x, a.z - c.z);
    const area2 = Math.abs((p.x - a.x) * (c.z - a.z) - (c.x - a.x) * (p.z - a.z));
    p.R = area2 < 1e-6 ? 1e6 : (ab * bc * ca) / (2 * area2);
    p.vmax = Math.min(p.limit, cornerSpeed(Math.max(p.R, 4)));
  });
  return { pts: res, length, closed };
}

export class Driver {
  constructor(path) { this.path = path; this.i = 0; this.laps = 0; this.dev = 0; }
  // car: { x, z, hx, hz (unit heading), v (m/s), wheelbase, maxSteer (rad at this speed) } -> { throttle, brake, steer }
  control(car) {
    const P = this.path.pts, M = P.length, closed = this.path.closed, at = (i) => (closed ? P[((i % M) + M) % M] : P[Math.max(0, Math.min(M - 1, i))]);
    // advance to the nearest path point (search a short window ahead)
    let best = this.i, bd = Infinity;
    for (let k = 0; k < 30; k++) { const p = at(this.i + k), d = Math.hypot(p.x - car.x, p.z - car.z); if (d < bd) { bd = d; best = this.i + k; } }
    if (closed && best >= M) { best -= M; this.laps++; }
    this.i = Math.min(best, closed ? best : M - 1); this.dev = bd;
    // pure pursuit; the look-ahead shortens in tight bends so the car does not cut them
    const ld = Math.max(3.5, Math.min(20, 2.5 + pv('drv_lookahead_t') * car.v * 2, at(this.i + 2).R * 0.6)), tgt = at(this.i + Math.round(ld / 2));
    const tx = tgt.x - car.x, tz = tgt.z - car.z, alpha = Math.atan2(car.hx * tz - car.hz * tx, car.hx * tx + car.hz * tz);
    const delta = Math.atan(2 * car.wheelbase * Math.sin(alpha) / Math.max(Math.hypot(tx, tz), 1));
    // speed: brake so that every point ahead is reached at or below its own speed
    const dec = pv('drv_decel'), horizon = Math.ceil((car.v * car.v / (2 * dec) + 14) / 2);
    let vT = at(this.i).vmax;
    for (let k = 1; k <= horizon; k++) { const p = at(this.i + k); if (!closed && this.i + k >= M - 1) { vT = Math.min(vT, Math.sqrt(2 * dec * Math.max(0, (M - 1 - this.i) * 2 - 3))); break; } vT = Math.min(vT, Math.sqrt(p.vmax * p.vmax + 2 * dec * Math.max(0, k * 2 - 2))); }
    const err = vT - car.v;
    return { throttle: Math.max(0, Math.min(1, err * 0.6)), brake: Math.max(0, Math.min(1, -err * 0.5)), steer: Math.max(-1, Math.min(1, delta / car.maxSteer)), handbrake: 0, allowReverse: false, target: vT };
  }
  done() { return !this.path.closed && this.i >= this.path.pts.length - 2; }
}
