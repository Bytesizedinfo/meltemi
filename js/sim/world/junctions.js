// Junction outlines: the paved shape where streets meet. Pure module (runs under Node and in the terrain worker).
//   junctionOutline(isl, J)    the paved polygon of junction J as [[x, z], ...], counter-clockwise seen from above (the
//                              same turn as the old disc's fan: x right, -z up), star-shaped from (J.x, J.z) and inside
//                              the disc of radius J.r; null where no valid polygon comes out (the caller keeps the disc)
//   junctionOutline(isl, J, info)  info = { corners: [] } collects each rounded corner's radius before and after clamping
//   junctionArms(isl, J)       the arms: [{ road, dir (+1 out along increasing s, -1 against), phi (angle of its mouth,
//                              counter-clockwise from +x seen from above), hw }] sorted by phi
//   buildOutlines(isl)         every junction's outline, built once and kept on the junction: J.outline (flat
//                              Float64Array x0, z0, x1, z1, ...), J.obox [minX, minZ, maxX, maxZ], J.kind ('bend',
//                              'T', 'cross', 'lane' or 'other'), J.fallback (true where the disc stands in);
//                              returns { kinds: { kind: count }, fallbacks: [junction index] }
//   inJunction(isl, J, x, z)   is (x, z) on J's paved polygon: a box test, then a crossing test; no allocation
//   nearJunction(J, x, z, m)   on the polygon or within m of its outline (the dressing's margin)
// The shape: each arm (a member road leaving the junction; a road that passes through gives two) brings the two edges of
// its drawn ribbon (half the road's width from its centre line, as js/render/world.js draws them) out to the disc's rim.
// Neighbouring arms' edges meet at the inner corner, rounded by a kerb radius (kerb_r_main between main roads,
// kerb_r_lane where a lane is one of the two; clamped where the arms leave too little room inside the disc). Where the
// two neighbours are the halves of one road the outline follows that road's own edge (no bulge on the far side of a T);
// on the outer side of a bend (two roads met end to end) the edges are joined by an arc of the narrower road's half
// width, a round join about the meeting point, in place of the mitre's point;
// across each arm's mouth it follows the rim. The ground, the disc's height (discY) and the plateau are unchanged.
import { register, C, pv } from '../params.js';

register({
  trid_corner_radii: { t: 'TRB, TRID record 1851798: right-turn speeds measured at 31 urban signalised approaches with corner radii of about 4.6 to 21 m', u: 'https://trid.trb.org/View/1851798' },
  nacto_slow_turns: { t: 'NACTO Urban Bikeway Design Guide, "Slow turns are safe turns": design turning speeds of 16 km/h (10 mph) or less at urban corners', u: 'https://nacto.org/publication/urban-bikeway-design-guide/designing-safe-intersections/slow-turns-are-safe-turns/' },
}, {
  kerb_r_main: C(8, 'm', 'trid_corner_radii', 'ESTIMATE (design): kerb radius at the inner corners where main roads meet, in the lower part of the 4.6 to 21 m measured at urban approaches (a small island town); a cap: most corners are clamped by the room inside the junction (about 5 m on average)', [4.6, 12]),
  kerb_r_lane: C(4.5, 'm', 'nacto_slow_turns', 'ESTIMATE (design): kerb radius where a 3.8 to 4.4 m town lane meets its street: just under the smallest measured urban corner radius (4.6 m, trid_corner_radii), a corner taken slowly; a cap: most lane corners are clamped by the room inside the junction (about 3 m on average), and none is under the 1.5 m fillet the discs were sized with', [1.5, 5]),
});

const EXT = 12;        // a road's edges are carried this far straight past its ends, to meet the street it ends on (m)
const RIM_STEP = 0.08; // largest angle between points along the rim across an arm's mouth (rad)
const ARC_STEP = 0.2;  // largest angle between points along a corner arc (rad)

const TAU = Math.PI * 2, phiOf = (J, x, z) => Math.atan2(-(z - J.z), x - J.x);
const wrap = (a) => { while (a <= -Math.PI) a += TAU; while (a > Math.PI) a -= TAU; return a; };

// the drawn ribbon's two edges, [A, B] (A at +hw on the (-tz, tx) side, as world.js side(i, hw)), each [[x, z]...] with
// one extension point before the start and one after the end; index j is road point j - 1
const EDGES = new WeakMap();
function roadEdges(r) {
  let e = EDGES.get(r); if (e) return e;
  const P = r.pts, n = P.length, hw = r.width / 2, A = [null], B = [null];
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1, nx = (-tz / L) * hw, nz = (tx / L) * hw, p = P[i];
    A.push([p.x + nx, p.z + nz]); B.push([p.x - nx, p.z - nz]); }
  for (const E of [A, B]) {
    let dx = E[1][0] - E[2][0], dz = E[1][1] - E[2][1], L = Math.hypot(dx, dz) || 1; E[0] = [E[1][0] + (dx / L) * EXT, E[1][1] + (dz / L) * EXT];
    dx = E[n][0] - E[n - 1][0]; dz = E[n][1] - E[n - 1][1]; L = Math.hypot(dx, dz) || 1; E.push([E[n][0] + (dx / L) * EXT, E[n][1] + (dz / L) * EXT]);
  }
  e = [A, B]; EDGES.set(r, e); return e;
}

// the point of road r nearest (x, z): segment k, arc length s, distance d
function project(r, x, z) {
  const P = r.pts; let best = { k: 0, s: 0, d: Infinity };
  for (let k = 0; k < P.length - 1; k++) { const p = P[k], q = P[k + 1], dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L2));
    const d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t); if (d < best.d) best = { k, s: p.s + (q.s - p.s) * t, d }; }
  return best;
}

const roadsById = new WeakMap();
const byId = (isl) => { let m = roadsById.get(isl.roads); if (!m) { m = new Map(isl.roads.map((r) => [r.id, r])); roadsById.set(isl.roads, m); } return m; };

// where segment a-b leaves the circle (centre J, radius R) going from a to b: the fraction along it, or -1
function exitFrac(J, R, a, b) {
  const fx = a[0] - J.x, fz = a[1] - J.z, dx = b[0] - a[0], dz = b[1] - a[1], A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), Cc = fx * fx + fz * fz - R * R, D = B * B - 4 * A * Cc;
  if (A < 1e-12 || D < 0) return -1; const u = (-B + Math.sqrt(D)) / (2 * A); return u >= 0 && u <= 1 ? u : -1;
}

// one arm's edge, oriented outward from the junction: pts, the index i0 of the point at the junction, and the rim exit
function orientedEdge(J, R, E, dir, k) {
  const pts = dir > 0 ? E : E.slice().reverse(), i0 = dir > 0 ? k + 1 : E.length - 1 - (k + 2);
  for (let i = Math.max(0, i0); i < pts.length - 1; i++) {
    if (Math.hypot(pts[i][0] - J.x, pts[i][1] - J.z) >= R) return null;   // already outside the rim at the junction
    const u = exitFrac(J, R, pts[i], pts[i + 1]); if (u < 0) continue;
    const a = pts[i], b = pts[i + 1]; return { pts, i0, ie: i, exit: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] };
  }
  return null;
}

export function junctionArms(isl, J) {
  const R = J.r, out = [], roads = byId(isl);
  for (const id of J.members) {
    const r = roads.get(id); if (!r) continue;
    const pr = project(r, J.x, J.z); if (pr.d > R) continue;
    const P = r.pts, last = P[P.length - 1];
    for (const dir of [1, -1]) {
      const end = dir > 0 ? last : P[0], extent = dir > 0 ? r.length - pr.s : pr.s;
      if (extent < 0.5 || Math.hypot(end.x - J.x, end.z - J.z) <= R) continue;   // ends here (or a stub inside the disc)
      const [A, B] = roadEdges(r), ccw = orientedEdge(J, R, dir > 0 ? B : A, dir, pr.k), cw = orientedEdge(J, R, dir > 0 ? A : B, dir, pr.k);
      if (!ccw || !cw) { out.push({ road: r, dir, phi: NaN, hw: r.width / 2, bad: true }); continue; }
      const mx = (ccw.exit[0] + cw.exit[0]) / 2, mz = (ccw.exit[1] + cw.exit[1]) / 2;
      out.push({ road: r, dir, phi: phiOf(J, mx, mz), hw: r.width / 2, ccw, cw });
    }
  }
  return out.sort((a, b) => a.phi - b.phi);
}

// walking inward from an oriented edge's exit: [[a, b, distance from the exit to a]] for up to `reach` metres
function inwardSegs(e, reach) {
  const out = []; let a = e.exit, dist = 0;
  for (let i = e.ie; i >= 0 && dist < reach; i--) { const b = e.pts[i]; out.push([a, b, dist, i]); dist += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; }
  return out;
}
function segHit(p, p2, q, q2) {
  const rx = p2[0] - p[0], rz = p2[1] - p[1], sx = q2[0] - q[0], sz = q2[1] - q[1], den = rx * sz - rz * sx; if (Math.abs(den) < 1e-12) return null;
  const qx = q[0] - p[0], qz = q[1] - p[1], t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}
const unit = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };

// the outline between arm A's counter-clockwise edge and arm B's clockwise edge, from A's exit to B's exit (both excluded)
function corner(J, R, A, B, info) {
  const SA = inwardSegs(A.ccw, 2 * R + 2);
  if (A.road === B.road) {   // the two halves of one road: follow its own edge until it leaves the disc again
    const out = []; for (const [, b] of SA) { if (Math.hypot(b[0] - J.x, b[1] - J.z) >= R) return out; out.push(b); } return null;
  }
  const SB = inwardSegs(B.cw, 2 * R + 2);
  let hit = null;
  for (const sa of SA) { for (const sb of SB) { const h = segHit(sa[0], sa[1], sb[0], sb[1]); if (h && (!hit || sa[2] + h.t * Math.hypot(sa[1][0] - sa[0][0], sa[1][1] - sa[0][1]) < hit.da)) hit = { sa, sb, h, da: sa[2] + h.t * Math.hypot(sa[1][0] - sa[0][0], sa[1][1] - sa[0][1]), db: sb[2] + h.u * Math.hypot(sb[1][0] - sb[0][0], sb[1][1] - sb[0][1]) }; } if (hit) break; }
  if (!hit) return null;
  const { sa, sb, h } = hit, Cx = sa[0][0] + (sa[1][0] - sa[0][0]) * h.t, Cz = sa[0][1] + (sa[1][1] - sa[0][1]) * h.t;
  // A's edge from its exit in to C (the points after the exit, before the hit), then B's edge from C out to its exit
  const pa = SA.slice(0, SA.indexOf(sa)).map((s) => s[1]), pb = SB.slice(0, SB.indexOf(sb)).map((s) => s[1]).reverse();
  const dA0 = unit(sa[1], sa[0]), dB0 = unit(sb[1], sb[0]);   // outward along each edge at C
  const turn = dA0[0] * dB0[1] - dA0[1] * dB0[0], ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
  let alpha = ang(dA0, dB0);
  if (alpha > (175 * Math.PI) / 180) return [...pa, [Cx, Cz], ...pb];   // a straight run: no corner to round
  // a convex corner is the outer side of a bend: rounded as a round join of the narrower road's half width (the arc's
  // centre is then about where the two roads meet, so both ribbons' ends stay covered); no registered radius in it
  const outer = turn >= 0;
  // each edge from C outward with the distance along it; the arc's tangent points sit on the edges themselves (they
  // may curve), so it is tangent to the chords from C to them
  const C0 = [Cx, Cz], way = (pts) => { const w = [[C0, 0]]; let d = 0; for (const p of pts) { const l = w[w.length - 1][0]; d += Math.hypot(p[0] - l[0], p[1] - l[1]); w.push([p, d]); } return w; };
  const wA = way([...pa].reverse().concat([A.ccw.exit])), wB = way([...pb, B.cw.exit]);
  const at = (w, d) => { for (let i = 1; i < w.length; i++) if (d <= w[i][1]) { const [a, da] = w[i - 1], [b, db] = w[i], f = (d - da) / (db - da || 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; } return w[w.length - 1][0]; };
  const want = outer ? Math.min(A.hw, B.hw) : A.road.lane || B.road.lane ? pv('kerb_r_lane') : pv('kerb_r_main'), lim = 0.95 * Math.min(hit.da, hit.db);
  let t = Math.min(want / Math.tan(alpha / 2), lim), dA = dA0, dB = dB0;
  for (let it = 0; it < 3; it++) { dA = unit(C0, at(wA, t)); dB = unit(C0, at(wB, t)); alpha = ang(dA, dB); t = Math.min(want / Math.tan(alpha / 2), lim); }
  const rad = Math.min(want, t * Math.tan(alpha / 2));
  if (info && !outer) info.corners.push({ want, rad, deg: (alpha * 180) / Math.PI, lane: !!(A.road.lane || B.road.lane) });
  if (t < 0.05) return [...pa, [Cx, Cz], ...pb];
  const TA = [Cx + dA[0] * t, Cz + dA[1] * t], TB = [Cx + dB[0] * t, Cz + dB[1] * t], bx = dA[0] + dB[0], bz = dA[1] + dB[1], bl = Math.hypot(bx, bz) || 1, oc = rad / Math.sin(alpha / 2);
  const Ox = Cx + (bx / bl) * oc, Oz = Cz + (bz / bl) * oc, a0 = Math.atan2(TA[1] - Oz, TA[0] - Ox), sweep = wrap(Math.atan2(TB[1] - Oz, TB[0] - Ox) - a0), m = Math.max(2, Math.ceil(Math.abs(sweep) / ARC_STEP));
  const arc = []; for (let q = 0; q <= m; q++) { const a = a0 + (sweep * q) / m; arc.push([Ox + Math.cos(a) * rad, Oz + Math.sin(a) * rad]); }
  // keep the edge points further from C (along the edge) than the tangent points; the exits are the mouths' own
  const keepA = wA.slice(1, -1).filter((e) => e[1] > t + 0.01).map((e) => e[0]).reverse(), keepB = wB.slice(1, -1).filter((e) => e[1] > t + 0.01).map((e) => e[0]);
  return [...keepA, ...arc, ...keepB];
}

// the rim across arm A's mouth, from its clockwise exit to its counter-clockwise exit (both included)
function mouth(J, R, A) {
  const p0 = phiOf(J, A.cw.exit[0], A.cw.exit[1]), span = wrap(phiOf(J, A.ccw.exit[0], A.ccw.exit[1]) - p0), m = Math.max(1, Math.ceil(Math.abs(span) / RIM_STEP)), out = [A.cw.exit];
  for (let q = 1; q < m; q++) { const a = p0 + (span * q) / m; out.push([J.x + Math.cos(a) * R, J.z - Math.sin(a) * R]); }
  out.push(A.ccw.exit); return out;
}

// why a polygon is not a valid outline for J (null when it is): counter-clockwise and star-shaped from the centre (each
// step turns the angle seen from the centre forward, once round in all), inside the disc
export function outlineProblem(J, poly, tol = 0.01) {
  if (!poly || poly.length < 3) return 'too few points';
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) return 'not a number';
    if (Math.hypot(p[0] - J.x, p[1] - J.z) > J.r + tol) return 'outside the disc';
    const d = wrap(phiOf(J, q[0], q[1]) - phiOf(J, p[0], p[1])); if (!(d > 1e-7)) return 'not star-shaped from the centre'; sum += d;
  }
  return Math.abs(sum - TAU) < 1e-6 ? null : 'not once round the centre';
}

// info (optional) collects each rounded corner: { want (the registered radius), rad (after clamping), deg, lane }
export function junctionOutline(isl, J, info = null) {
  const R = J.r, arms = junctionArms(isl, J);
  if (arms.length < 2 || arms.some((a) => a.bad)) return null;
  const poly = [];
  for (let i = 0; i < arms.length; i++) {
    const A = arms[i], B = arms[(i + 1) % arms.length], c = corner(J, R, A, B, info); if (!c) return null;
    poly.push(...mouth(J, R, A), ...c);
  }
  const out = []; for (const p of poly) { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.01) out.push(p); }
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 0.01) out.pop();
  return outlineProblem(J, out) ? null : out;
}

export function discOutline(J, seg = 28) {
  const out = []; for (let q = 0; q < seg; q++) { const a = (q / seg) * TAU; out.push([J.x + Math.cos(a) * J.r, J.z - Math.sin(a) * J.r]); } return out;
}

export function junctionKind(isl, J, arms = junctionArms(isl, J)) {
  const roads = byId(isl);
  if (J.members.some((id) => roads.get(id) && roads.get(id).lane)) return 'lane';
  return arms.length === 2 ? 'bend' : arms.length === 3 ? 'T' : arms.length === 4 ? 'cross' : 'other';
}

export function buildOutlines(isl) {
  const kinds = {}, fallbacks = [];
  isl.junctions.forEach((J, i) => {
    const arms = junctionArms(isl, J), kind = junctionKind(isl, J, arms); let poly = junctionOutline(isl, J);
    J.kind = kind; J.fallback = !poly; kinds[kind] = (kinds[kind] || 0) + 1;
    if (!poly) { fallbacks.push(i); poly = discOutline(J); }
    const F = new Float64Array(poly.length * 2); let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    poly.forEach((p, k) => { F[k * 2] = p[0]; F[k * 2 + 1] = p[1]; x0 = Math.min(x0, p[0]); z0 = Math.min(z0, p[1]); x1 = Math.max(x1, p[0]); z1 = Math.max(z1, p[1]); });
    J.outline = F; J.obox = [x0, z0, x1, z1];
  });
  return { kinds, fallbacks };
}

// point in J's outline: box first, then the crossing test (the disc where no outline was built)
export function inJunction(isl, J, x, z) {
  const F = J.outline;
  if (!F) return Math.hypot(x - J.x, z - J.z) < J.r;
  const b = J.obox; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) return false;
  let inside = false; const n = F.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = F[i], zi = F[i + 1], xj = F[j], zj = F[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// on J's outline or within m of it
export function nearJunction(J, x, z, m = 0) {
  const F = J.outline;
  if (!F) return Math.hypot(x - J.x, z - J.z) < J.r + m;
  const b = J.obox; if (x < b[0] - m || x > b[2] + m || z < b[1] - m || z > b[3] + m) return false;
  if (inJunction(null, J, x, z)) return true;
  if (m <= 0) return false;
  const n = F.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const ax = F[j], az = F[j + 1], dx = F[i] - ax, dz = F[i + 1] - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < m) return true;
  }
  return false;
}
