// The traffic's lane graph, built from the island's roads and junctions. Pure module (runs under Node).
//   const G = buildLanes(isl, { buildings })   buildings: the town's footprints (connectors keep clear of them)
//   G.segs    every drivable path, links and turns alike: { id, kind: 'link' | 'turn', n, x, z, y, s, vmax (Float32Array,
//             points about 2 m apart; vmax is the cornering speed there, m/s), length, ... }
//     links:  a directed lane along a road between two nodes, right-hand traffic: { road, from, to, oneWay, twin (the
//             opposite lane or null), cls: 'lane' | 'zone30' | 'urban50', limit (km/h), width, offset, main, turns }
//     turns:  a path across a node's conflict zone from one link to the next: { in, out, node, move: 'straight' |
//             'left' | 'right' | 'U', conflicts: [turns whose paths cross or merge], yieldTo: [the subset this one
//             gives way to], back (Int8Array or null: -1 where a three-point turn reverses) }
//   G.nodes   junctions, dead ends and connector joins: { x, z, r (conflict-zone radius), kind, ins, outs, turns }
//   G.laneAt(x, z)  the nearest lane: { seg, s, lat (m right of its centre line), hx, hz, oneWay } (one reused object) or null
//   G.connectors  [{ lane, from: [x, z], to: [x, z], pts (the driven curve from 8 m before the lane's old end to the
//             street), width, surface }]: where a lane's dead end was carried through to a street (cars
//             drive these few metres over open or paved ground; scenery should leave them clear)
//   G.stats   { carKm, oneWayKm, oneWayShare, connectors, connectorM, mainOneWayKm, nodes, links, turns }
// Rules:
// - Main roads are two-way. Lanes (`lane: true`, 3.8 to 4.4 m) are made one-way, in a seeded order, until the one-way
//   share of car road length reaches the measured 30.9 %, keeping every node reachable from every other (a one-way
//   street must have a way out). The generator grows lanes as cul-de-sacs, so a lane can be one-way only once it is on
//   a loop: where a dead end comes within 30 m of another street over open, paved or gentle ground (clear of every
//   building by 1 m, under 16 % grade, crossing no other carriageway), a short connector carries it through. If the
//   loops still hold too little lane length, the narrowest main roads inside the settlements take the rest of the
//   share (on the real island the one-way streets are the named centre streets).
// - Priority at a node: main roads over lanes; a road that passes through over one that ends there (a give-way
//   sign); otherwise give way to the right (Codice della Strada, art. 145); a left turn gives way to oncoming traffic.
import { register, S, pv } from '../params.js';
import { cornerSpeed } from '../driver.js';
import { makeRng } from '../rng.js';

register({
  overpass_oneway: { t: 'OpenStreetMap via Overpass (research report 2): Procida, 10.5 of 34.0 km of residential, unclassified and tertiary road one-way (30.9 %)', u: 'https://overpass-api.de/api/interpreter' },
}, {
  oneway_share: S(0.309, '', 'overpass_oneway', 'share of car road length that is one-way'),
});

const STEP = 2;           // link point spacing (m)
const CONN_MAX = 30;      // longest connector (m)
const CLEAR = 1.0;        // a connector's centre line keeps this far from every building (m)
const JOIN_R = 2.5;       // conflict zone of a connector join beyond the road's half width (m)

function polyAt(P, s, out) {   // point on a road polyline {x, z, s} at arc length s
  let lo = 0, hi = P.length - 1;
  if (s <= P[0].s) { out.x = P[0].x; out.z = P[0].z; out.k = 0; return out; }
  if (s >= P[hi].s) { out.x = P[hi].x; out.z = P[hi].z; out.k = hi - 1; return out; }
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].s <= s) lo = m; else hi = m; }
  const a = P[lo], b = P[hi], t = (s - a.s) / ((b.s - a.s) || 1);
  out.x = a.x + (b.x - a.x) * t; out.z = a.z + (b.z - a.z) * t; out.k = lo; return out;
}
const projectS = (P, x, z) => {   // arc length of the closest point of polyline P to (x, z), and the distance
  let best = Infinity, bs = 0;
  for (let k = 0; k < P.length - 1; k++) {
    const p = P[k], q = P[k + 1], dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L2)), d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t);
    if (d < best) { best = d; bs = p.s + (q.s - p.s) * t; }
  }
  return { s: bs, d: best };
};

// radius of the circle through three points; cornering speed from the FHWA law (js/sim/driver.js)
const radius3 = (ax, az, bx, bz, cx, cz) => {
  const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
  const area2 = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az));
  return area2 < 1e-6 ? 1e6 : (ab * bc * ca) / (2 * area2);
};
function finishSeg(seg, pts, isl, back = null) {
  const n = pts.length, x = new Float32Array(n), z = new Float32Array(n), y = new Float32Array(n), s = new Float32Array(n), vmax = new Float32Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) { x[i] = pts[i][0]; z[i] = pts[i][1]; if (i) acc += Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); s[i] = acc; y[i] = isl.height(x[i], z[i]); }
  const w = Math.max(1, Math.round(3 / STEP));
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w), c = Math.min(n - 1, i + w);
    const R = a === i || c === i ? 1e6 : radius3(x[a], z[a], x[i], z[i], x[c], z[c]);
    // a three-point turn creeps, and stops where it changes direction
    vmax[i] = back ? (back[Math.max(0, i - 1)] !== back[i] || back[Math.min(n - 1, i + 1)] !== back[i] ? 0.4 : 1.6) : cornerSpeed(Math.max(R, 3));
  }
  Object.assign(seg, { n, x, z, y, s, vmax, length: acc, back });
  return seg;
}
// resample a polyline [[x, z], ...] at about STEP metres
function resample(pts, step = STEP) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(L / step));
    for (let k = 1; k <= m; k++) out.push([ax + (bx - ax) * k / m, az + (bz - az) * k / m]);
  }
  return out;
}

export function buildLanes(isl, opts = {}) {
  const roads = isl.roads.filter((r) => !r.steps && !r.foot && !r.pedestrian), byId = new Map(roads.map((r) => [r.id, r]));
  const rng = makeRng((opts.seed ?? isl.spec.seed) * 13 + 5);

  // ---- building footprints in a grid (connector clearance) ----
  const BG = 16, bgrid = new Map(), bk = (i, j) => i * 73856093 ^ j * 19349663;
  for (const b of opts.buildings || []) {
    const R = Math.hypot(b.w, b.d) / 2 + 3;
    for (let i = Math.floor((b.x - R) / BG); i <= Math.floor((b.x + R) / BG); i++) for (let j = Math.floor((b.z - R) / BG); j <= Math.floor((b.z + R) / BG); j++) { const k = bk(i, j); if (!bgrid.has(k)) bgrid.set(k, []); bgrid.get(k).push(b); }
  }
  const inBuilding = (x, z, pad = CLEAR) => {
    const L = bgrid.get(bk(Math.floor(x / BG), Math.floor(z / BG))); if (!L) return false;
    for (const b of L) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(u) < b.w / 2 + pad && Math.abs(v) < b.d / 2 + pad) return true; }
    return false;
  };

  // ---- nodes ----
  const nodes = [];
  const addNode = (x, z, r, kind) => { const N = { id: nodes.length, x, z, r, kind, ins: [], outs: [], turns: [], cuts: [] }; nodes.push(N); return N; };
  const cuts = new Map(roads.map((r) => [r.id, []]));   // road id -> [{ s, node }]
  const jNode = new Map();
  for (const J of isl.junctions) {
    const N = addNode(J.x, J.z, J.r, 'junction'); jNode.set(J, N); N.main = J.members.every((id) => byId.has(id) && !byId.get(id).lane);
    for (const id of J.members) { const r = byId.get(id); if (!r) continue; const p = projectS(r.pts, J.x, J.z); if (p.d < J.r + 4) cuts.get(id).push({ s: p.s, node: N }); }
  }
  // the node on road r nearest arc length s, if within d
  const nodeOn = (r, s, d) => { let best = null; for (const c of cuts.get(r.id)) if (Math.abs(c.s - s) < d && (!best || Math.abs(c.s - s) < Math.abs(best.s - s))) best = c; return best; };

  // ---- connectors: a lane's dead end carried through to a nearby street ----
  const lanePts = new Map();   // lane id -> its points [[x, z]] (extended by a connector)
  let nConn = 0, connM = 0; const connectors = [];
  const tmp = { x: 0, z: 0, k: 0 };
  for (const r of roads) {
    const P = r.pts.map((p) => [p.x, p.z]); lanePts.set(r.id, P);
    if (!r.lane) continue;
    const e = r.pts[r.pts.length - 1], a = r.pts[Math.max(0, r.pts.length - 4)], hx = e.x - a.x, hz = e.z - a.z, hl = Math.hypot(hx, hz) || 1;
    if (nodeOn(r, r.length, 1)) continue;
    // the driven curve to (X, Z): the lane's last 8 m give way to a curve tangent to the lane that arrives along the
    // connector
    let k0 = P.length - 1; while (k0 > 1 && Math.hypot(P[k0][0] - e.x, P[k0][1] - e.z) < 3) k0--;
    const [sx, sz] = P[k0], ul = Math.hypot(sx - P[k0 - 1][0], sz - P[k0 - 1][1]) || 1, ux = (sx - P[k0 - 1][0]) / ul, uz = (sz - P[k0 - 1][1]) / ul;
    const curve = (X, Z) => {
      const d = Math.hypot(X - e.x, Z - e.z), cx = (X - e.x) / d, cz = (Z - e.z) / d, D = Math.hypot(X - sx, Z - sz), mm = D * 0.6, steps = Math.max(2, Math.round(D / 2.5)), out = [];
      for (let i = 1; i <= steps; i++) { const t = i / steps, h00 = 2 * t ** 3 - 3 * t * t + 1, h10 = t ** 3 - 2 * t * t + t, h01 = -2 * t ** 3 + 3 * t * t, h11 = t ** 3 - t * t; out.push([h00 * sx + h10 * mm * ux + h01 * X + h11 * mm * cx, h00 * sz + h10 * mm * uz + h01 * Z + h11 * mm * cz]); }
      return out;
    };
    // the paved strip (the lane's width) must keep clear of every building and cross no other carriageway
    const clearPath = (C, o) => {
      let px = sx, pz = sz;
      for (const [qx, qz] of C) { const L = Math.hypot(qx - px, qz - pz), m = Math.max(1, Math.ceil(L / 0.5));
        for (let j = 1; j <= m; j++) { const x = px + (qx - px) * j / m, z = pz + (qz - pz) * j / m;
          if (Math.hypot(x - e.x, z - e.z) > 1 && inBuilding(x, z, Math.max(CLEAR, r.width / 2 - 0.9))) return false;   // a vehicle on the centre line clears the walls by about 0.4 m
          const q = isl.road(x, z); if (q && q.excess < 0.5 && q.road !== o && q.road !== r) return false; }
        px = qx; pz = qz; }
      return true;
    };
    let best = null;
    for (const o of roads) {
      if (o === r) continue;
      for (let k = 0; k < o.pts.length; k++) {
        const p = o.pts[k], d = Math.hypot(p.x - e.x, p.z - e.z);
        if (d > CONN_MAX || d < 4 || (best && d >= best.d)) continue;
        if (((p.x - e.x) * hx + (p.z - e.z) * hz) / (d * hl) < Math.cos((55 * Math.PI) / 180)) continue;   // roughly ahead
        if (Math.abs(isl.height(e.x, e.z) - p.y) / d > 0.16) continue;
        const c0 = nodeOn(o, p.s, 12), X = c0 ? c0.node.x : p.x, Z = c0 ? c0.node.z : p.z, C = curve(X, Z);
        if (clearPath(C, o)) best = { o, k, d, p, c0, C };
      }
    }
    if (!best) continue;
    const { o, p } = best;
    let c = best.c0;
    if (!c) { c = { s: p.s, node: addNode(p.x, p.z, o.width / 2 + JOIN_R, 'join') }; cuts.get(o.id).push(c); }
    const N = c.node, d = Math.hypot(N.x - e.x, N.z - e.z);
    P.length = k0 + 1; for (const q of best.C) P.push(q);
    nConn++; connM += d; connectors.push({ lane: r.id, from: [e.x, e.z], to: [N.x, N.z], pts: P.slice(k0).map(([x, z]) => [x, z]), width: r.width, surface: r.surface });
  }
  // every road's polyline with arc length (lanes include their connector), start and end nodes
  const poly = new Map();
  for (const r of roads) {
    const P = lanePts.get(r.id), Q = []; let s = 0;
    P.forEach(([x, z], i) => { if (i) s += Math.hypot(x - P[i - 1][0], z - P[i - 1][1]); Q.push({ x, z, s }); });
    poly.set(r.id, Q);
    const L = s, C = cuts.get(r.id);
    if (!C.some((c) => c.s < 6)) C.push({ s: 0, node: addNode(Q[0].x, Q[0].z, 0, 'end') });
    if (!C.some((c) => c.s > L - 6)) {
      // a connector ends on a node already listed by its target road; otherwise the road dead-ends
      const last = Q[Q.length - 1], N = nodes.find((n) => n.kind !== 'end' && Math.hypot(n.x - last.x, n.z - last.z) < 0.5);
      C.push({ s: L, node: N || addNode(last.x, last.z, 0, 'end') });
    }
    C.sort((a, b) => a.s - b.s);
    for (let i = C.length - 1; i > 0; i--) if (C[i].node === C[i - 1].node || C[i].s - C[i - 1].s < 1) C.splice(i, 1);
  }

  // ---- pieces: a road between two consecutive nodes (one or two links once oriented) ----
  const pieces = [];
  for (const r of roads) {
    const C = cuts.get(r.id), Q = poly.get(r.id);
    for (let i = 0; i < C.length - 1; i++) {
      const a = C[i], b = C[i + 1], span = b.s - a.s;
      let ra = a.node.r, rb = b.node.r; const room = Math.max(1, span - 3);
      if (ra + rb > room) { const k = room / (ra + rb); ra *= k; rb *= k; }
      pieces.push({ road: r, a: a.node, b: b.node, s0: a.s + ra, s1: b.s - rb, span, dir: 0, Q, through: [a.s > 1 && a.s < Q[Q.length - 1].s - 1, b.s > 1 && b.s < Q[Q.length - 1].s - 1] });
    }
  }
  const total = pieces.reduce((q, p) => q + p.span, 0);

  // ---- one-way: lanes first, then the narrowest settlement main roads, while every node stays reachable ----
  const strong = () => {
    const out = nodes.map(() => []), inn = nodes.map(() => []);
    for (const p of pieces) { if (p.dir >= 0) { out[p.a.id].push(p.b.id); inn[p.b.id].push(p.a.id); } if (p.dir <= 0) { out[p.b.id].push(p.a.id); inn[p.a.id].push(p.b.id); } }
    const used = new Set(pieces.flatMap((p) => [p.a.id, p.b.id])), start = pieces[0].a.id;
    for (const adj of [out, inn]) { const seen = new Set([start]), st = [start]; while (st.length) { const u = st.pop(); for (const v of adj[u]) if (!seen.has(v)) { seen.add(v); st.push(v); } } if (seen.size !== used.size) return false; }
    return true;
  };
  const target = pv('oneway_share') * total;
  let oneWay = 0, mainOneWay = 0;
  const tryOrient = (group, prefer = 0) => {
    const r = rng.next();
    for (const d of prefer ? [prefer, -prefer] : r < 0.5 ? [1, -1] : [-1, 1]) {
      for (const p of group) p.dir = d;
      if (strong()) return true;
    }
    for (const p of group) p.dir = 0;
    return false;
  };
  const byRoad = (pred) => { const m = new Map(); for (const p of pieces) if (pred(p)) { if (!m.has(p.road.id)) m.set(p.road.id, []); m.get(p.road.id).push(p); } return [...m.values()]; };
  const laneGroups = byRoad((p) => p.road.lane);
  for (let i = laneGroups.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [laneGroups[i], laneGroups[j]] = [laneGroups[j], laneGroups[i]]; }
  for (const g of laneGroups) {
    const len = g.reduce((q, p) => q + p.span, 0);
    if (oneWay >= target) break;
    if (oneWay + len - target > target - oneWay) continue;   // would overshoot more than it closes
    if (tryOrient(g)) oneWay += len;
    else for (const p of g) if (oneWay + p.span - target <= target - oneWay && tryOrient([p])) oneWay += p.span;
  }
  if (oneWay < target - 0.005 * total) {
    // whole runs of a main road between main junctions, all one way (a street that changes direction at every side
    // lane would be no street at all), the narrowest first, inside the settlements
    const zones = isl.spec.zones || [], mid = { x: 0, z: 0, k: 0 }, inZone = (p) => { polyAt(p.Q, (p.s0 + p.s1) / 2, mid); return zones.some((Z) => Math.hypot(mid.x - Z.x, mid.z - Z.z) < Z.r * 0.8); };
    // a road on the scripted test loop (data/island.js testLoop) goes one way only the way the loop drives it
    const loopDir = (g) => { const leg = (isl.spec.testLoop || []).find((l) => l.road === g[0].road.id); if (!leg) return 0; const Q = g[0].Q, a = projectS(Q, leg.from[0], leg.from[1]).s, b = projectS(Q, leg.to[0], leg.to[1]).s; return b > a ? 1 : -1; };
    const runs = [];
    for (const g of byRoad((p) => !p.road.lane)) { let run = null; for (const p of g) { if (!run || p.a.main) { run = []; runs.push(run); } run.push(p); } }
    const cand = runs.filter((g) => inZone(g[Math.floor(g.length / 2)])).sort((a, b) => a[0].road.width - b[0].road.width || b.length - a.length);
    for (const g of cand) {
      const len = g.reduce((q, p) => q + p.span, 0), ld = loopDir(g);
      if (oneWay >= target) break;
      if (oneWay + len - target > Math.max(target - oneWay, 0.015 * total)) continue;   // overshoot at most 1.5 points
      if (ld ? (() => { for (const p of g) p.dir = ld; if (strong()) return true; for (const p of g) p.dir = 0; return false; })() : tryOrient(g)) { oneWay += len; mainOneWay += len; }
    }
  }

  // ---- links ----
  const segs = [];
  const P = { x: 0, z: 0, k: 0 };
  const mkLink = (pc, dir) => {
    const r = pc.road, Q = pc.Q, off = pc.dir !== 0 ? 0 : r.width / 4, pts = [];
    const L = pc.s1 - pc.s0, m = Math.max(2, Math.round(L / STEP));
    for (let k = 0; k <= m; k++) {
      const s = dir > 0 ? pc.s0 + (L * k) / m : pc.s1 - (L * k) / m;
      polyAt(Q, s, P); const a = Q[P.k], b = Q[P.k + 1] || Q[P.k], tl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const tx = ((b.x - a.x) / tl) * dir, tz = ((b.z - a.z) / tl) * dir;
      pts.push([P.x - tz * off, P.z + tx * off]);
    }
    const from = dir > 0 ? pc.a : pc.b, to = dir > 0 ? pc.b : pc.a;
    const cls = r.lane ? 'lane' : r.limit <= 30 ? 'zone30' : 'urban50';
    const seg = finishSeg({ id: segs.length, kind: 'link', road: r, from, to, oneWay: pc.dir !== 0, twin: null, cls, limit: r.limit, width: r.width, offset: off, main: !r.lane, turns: [], piece: pc,
      rank: [0, 0] }, pts, isl);
    // priority rank where the link meets its end node: main roads 2 over lanes 0, +1 if the road passes through
    const thr = dir > 0 ? pc.through[1] : pc.through[0];
    seg.rank = (r.lane ? 0 : 2) + (thr ? 1 : 0);
    segs.push(seg); from.outs.push(seg); to.ins.push(seg);
    return seg;
  };
  for (const pc of pieces) {
    if (pc.s1 - pc.s0 < 0.5) continue;
    const f = pc.dir >= 0 ? mkLink(pc, 1) : null, b = pc.dir <= 0 ? mkLink(pc, -1) : null;
    if (f && b) { f.twin = b; b.twin = f; }
  }
  const links = segs.length;

  // ---- turns across each node ----
  const dirAt = (seg, end) => { const n = seg.n, i = end ? n - 1 : 0, j = end ? Math.max(0, n - 3) : Math.min(n - 1, 2); const dx = end ? seg.x[i] - seg.x[j] : seg.x[j] - seg.x[i], dz = end ? seg.z[i] - seg.z[j] : seg.z[j] - seg.z[i], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
  for (const N of nodes) {
    for (const a of N.ins) {
      const dead = N.outs.length === 1 && N.outs[0] === a.twin;
      for (const b of N.outs) {
        if (b === a.twin && !dead) continue;
        const [ax, az] = dirAt(a, true), [bx, bz] = dirAt(b, false);
        const Ax = a.x[a.n - 1], Az = a.z[a.n - 1], Bx = b.x[0], Bz = b.z[0];
        const ang = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
        let pts, back = null, move;
        if (b === a.twin) { ({ pts, back } = threePoint(Ax, Az, ax, az, Bx, Bz, a.width)); move = 'U'; }
        else {
          const d = Math.hypot(Bx - Ax, Bz - Az), m = d * (0.55 + 0.35 * Math.min(1, Math.abs(ang) / (Math.PI / 2)));
          const k = Math.max(3, Math.ceil(d / 1.2)); pts = [];
          for (let i = 0; i <= k; i++) { const t = i / k, h00 = 2 * t ** 3 - 3 * t * t + 1, h10 = t ** 3 - 2 * t * t + t, h01 = -2 * t ** 3 + 3 * t * t, h11 = t ** 3 - t * t; pts.push([h00 * Ax + h10 * m * ax + h01 * Bx + h11 * m * bx, h00 * Az + h10 * m * az + h01 * Bz + h11 * m * bz]); }
          move = Math.abs(ang) < (35 * Math.PI) / 180 ? 'straight' : ang > 0 ? 'right' : 'left';
        }
        const t = finishSeg({ id: segs.length, kind: 'turn', in: a, out: b, node: N, move, conflicts: [], yieldTo: [], ang }, pts, isl, back);
        segs.push(t); a.turns.push(t); N.turns.push(t);
      }
    }
    // conflicts: paths from different links that merge or pass within 2.2 m of each other (two cars side by side)
    const T = N.turns;
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
      const t1 = T[i], t2 = T[j]; if (t1.in === t2.in) continue;
      let hit = t1.out === t2.out;
      for (let p = 0; p < t1.n && !hit; p++) for (let q = 0; q < t2.n; q++) { const dx = t1.x[p] - t2.x[q], dz = t1.z[p] - t2.z[q]; if (dx * dx + dz * dz < 2.2 * 2.2) { hit = true; break; } }
      if (!hit) continue;
      t1.conflicts.push(t2); t2.conflicts.push(t1);
      if (yields(t1, t2, dirAt)) t1.yieldTo.push(t2);
      if (yields(t2, t1, dirAt)) t2.yieldTo.push(t1);
    }
  }

  // ---- lookup: which lane at (x, z) ----
  const LG = 16, lgrid = new Map(), lk = (i, j) => i * 92821 + j;
  for (const sg of segs) {
    if (sg.kind !== 'link') continue;
    for (let i = 0; i < sg.n - 1; i++) {
      const pad = sg.width / 2 + 1, x0 = Math.min(sg.x[i], sg.x[i + 1]) - pad, x1 = Math.max(sg.x[i], sg.x[i + 1]) + pad, z0 = Math.min(sg.z[i], sg.z[i + 1]) - pad, z1 = Math.max(sg.z[i], sg.z[i + 1]) + pad;
      for (let a = Math.floor(x0 / LG); a <= Math.floor(x1 / LG); a++) for (let b = Math.floor(z0 / LG); b <= Math.floor(z1 / LG); b++) { const k = lk(a, b); if (!lgrid.has(k)) lgrid.set(k, []); lgrid.get(k).push(sg.id, i); }
    }
  }
  const LA = { seg: null, s: 0, lat: 0, hx: 0, hz: 0, oneWay: false, road: null };
  const laneAt = (x, z) => {
    const L = lgrid.get(lk(Math.floor(x / LG), Math.floor(z / LG))); if (!L) return null;
    let best = Infinity, bs = null, bi = 0, bt = 0;
    for (let n = 0; n < L.length; n += 2) {
      const sg = segs[L[n]], i = L[n + 1], dx = sg.x[i + 1] - sg.x[i], dz = sg.z[i + 1] - sg.z[i], L2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - sg.x[i]) * dx + (z - sg.z[i]) * dz) / L2)), ex = x - sg.x[i] - dx * t, ez = z - sg.z[i] - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; bs = sg; bi = i; bt = t; }
    }
    if (!bs || Math.sqrt(best) > bs.width / 2 + 0.5 + bs.offset) return null;
    const dx = bs.x[bi + 1] - bs.x[bi], dz = bs.z[bi + 1] - bs.z[bi], l = Math.hypot(dx, dz) || 1;
    LA.seg = bs; LA.road = bs.road; LA.s = bs.s[bi] + (bs.s[bi + 1] - bs.s[bi]) * bt; LA.hx = dx / l; LA.hz = dz / l; LA.oneWay = bs.oneWay;
    LA.lat = (x - bs.x[bi] - dx * bt) * -LA.hz + (z - bs.z[bi] - dz * bt) * LA.hx;
    return LA;
  };

  const oneWayKm = pieces.filter((p) => p.dir !== 0).reduce((q, p) => q + p.span, 0) / 1000;
  return {
    segs, nodes, links, laneAt, connectors,
    stats: { carKm: total / 1000, oneWayKm, oneWayShare: oneWayKm * 1000 / total, connectors: nConn, connectorM: Math.round(connM), mainOneWayKm: mainOneWay / 1000, nodes: nodes.length, links, turns: segs.length - links },
    strong: () => strong(),
  };
}

// does turn t1 give way to turn t2 (they conflict)?
function yields(t1, t2, dirAt) {
  const r1 = t1.in.rank, r2 = t2.in.rank;
  if (r1 !== r2) return r2 > r1;
  const [ax, az] = dirAt(t1.in, true), [bx, bz] = dirAt(t2.in, true);
  if (ax * bx + az * bz < -0.7) return t1.move === 'left' && t2.move !== 'left';                  // oncoming: left turns wait
  const ex = t2.in.x[t2.in.n - 1] - t1.in.x[t1.in.n - 1], ez = t2.in.z[t2.in.n - 1] - t1.in.z[t1.in.n - 1];
  return ax * ez - az * ex > 0;                                                                     // from the right
}

// a three-point turn at a dead end of a road w metres wide, from the right-hand lane at A (heading ax, az) to B on the
// other side: forward on left lock, back on right lock, forward again (the middle leg reverses; the nose keeps
// swinging left). The three angles and the radius are searched so the turn ends in the other lane and stays on the
// carriageway as far as it can. Local frame: x ahead, z to the right.
const TP = new Map();
function threePointLocal(w) {
  const key = Math.round(w * 10); if (TP.has(key)) return TP.get(key);
  const o = w / 4, lim = w / 2 - 0.9;
  let best = null;
  for (const R of [3.2, 3.6, 4.0, 4.6]) for (let a1 = 40; a1 <= 110; a1 += 5) for (let a2 = 30; a2 <= 130; a2 += 5) {
    const a3 = 180 - a1 - a2; if (a3 < 10) continue;
    let x = 0, z = o, h = 0, zmax = 0, cost = 0; const pts = [[0, o]], back = [1];
    for (const [d, deg] of [[1, a1], [-1, a2], [1, a3]]) {
      const ang = (deg * Math.PI) / 180, n = Math.max(3, Math.ceil((R * ang) / 0.8)), dh = -ang / n, st = (R * ang) / n;
      for (let i = 1; i <= n; i++) { h += dh; x += Math.cos(h - dh / 2) * st * d; z += Math.sin(h - dh / 2) * st * d; pts.push([x, z]); back.push(d); zmax = Math.max(zmax, Math.abs(z)); if (x < -0.5) cost += 0.2; }
    }
    cost += Math.abs(z + o) * 2 + 3 * Math.max(0, zmax - lim) + 0.02 * R;
    if (!best || cost < best.cost) best = { cost, pts, back };
  }
  TP.set(key, best); return best;
}
function threePoint(Ax, Az, ax, az, Bx, Bz, w) {
  const L = threePointLocal(w), pts = [], back = [];
  for (let i = 0; i < L.pts.length; i++) { const [u, v] = L.pts[i]; pts.push([Ax + ax * u - az * v, Az + az * u + ax * v]); back.push(L.back[i]); }
  // ease the end onto B
  const [x, z] = pts[pts.length - 1], ex = Bx - x, ez = Bz - z, m = Math.max(2, Math.ceil(Math.hypot(ex, ez) / 0.8));
  for (let i = 1; i <= m; i++) { pts.push([x + (ex * i) / m, z + (ez * i) / m]); back.push(1); }
  return { pts, back: Int8Array.from(back) };
}
