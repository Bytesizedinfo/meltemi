// Pursuit and search. Pure module. Italian doctrine (reconstructed from police sources): keep a safe distance, never
// ram or overtake, keep the car in sight, stay on the radio with the control room, converge from several points, and
// break off when the danger is clear; any contact with the fleeing car is prohibited. So at most two units chase, they
// follow at a gap, and the control room calls it off when the chase gets dangerous (speed over the limit, people about,
// narrow lanes). When contact is lost the search starts from the last known position, its radius growing with the time
// since (as far as the suspect could have gone), until the search is given up.
//   pursuitRisk({ speedKmh, limitKmh, people, laneWidth })   risk 0.. (call-off above risk_threshold, held risk_hold s)
//   searchRadius(t, onFoot)       metres after t seconds of search
//   pickPursuers(units, x, z, n, out)   the n nearest available units (out filled), returns the count
//   routeLanes(G, ax, az, bx, bz, path, exact, opt)   shortest drive over the traffic's lane graph (js/sim/traffic/lanes.js), as a
//                                 Driver path (js/sim/driver.js: { pts: [{ x, z, s, R, vmax, limit }], length, closed })
//                                 written into `path` (pooled points, no allocation once warm); false when either end is
//                                 off the lanes (more than 14 m from the start, 24 m from the goal); exact false: the
//                                 path ends on the lane nearest the goal instead of driving off it to the goal
//   laneNear(G, x, z, r, out)     the lane at a point or the nearest within r: { seg, s, d }
import { register, C, pv } from '../params.js';
import { cornerSpeed } from '../driver.js';

register({
  ilpost_pursuit: { t: 'Il Post (10 January 2025), Inseguimento, come si fa: keep a safe distance, never ram or overtake, keep the car in sight, report to the control room, converge from several points, break off when the danger is clear ("not rare"); the Milan reference case of 24 November 2024 involved three Carabinieri cars', u: 'https://www.ilpost.it/2025/01/10/inseguimento-come-si-fa-regole-ramy-elgaml-carabinieri/' },
  panorama_pursuit: { t: 'Panorama (2025), Polizia e inseguimenti in Europa: in Italy any contact with the fleeing vehicle is prohibited', u: 'https://www.panorama.it/attualita/polizia-inseguimenti-europa' },
  quotidiano_circ: { t: 'Quotidiano.net: a Lombardy traffic-police circular told officers to avoid dangerous pursuits of vehicles that ignore a stop', u: 'https://www.quotidiano.net/cronaca/auto-in-fuga-evitate-inseguimenti-polemica-sulla-circolare-della-polstrada-b1ba590b' },
  gallant_search: { t: 'Gallant (2019), Combat design of Uncharted 4: search spreading from the last known position, anchored to designer-marked points', u: 'https://gangles.ca/2019/04/15/combat-design-uncharted-4/' },
}, {
  pursuit_units: C(2, 'cars', 'ilpost_pursuit', 'ESTIMATE: units chasing at once on a small island (the doctrine is to converge with others; the Milan case had three cars)', [1, 3]),
  follow_gap: C(20, 'm', 'panorama_pursuit', 'ESTIMATE: the gap a pursuing car keeps (no contact, no overtaking)', [10, 40]),
  risk_speed_w: C(1.0, '', 'quotidiano_circ', 'ESTIMATE: risk per limit of speed over the limit (at twice the limit: 1)', [0.5, 2]),
  risk_people_ref: C(12, 'people', 'ilpost_pursuit', 'ESTIMATE: people within 30 m of the chase that add one unit of risk', [6, 25]),
  risk_lane_w: C(0.35, '', 'ilpost_pursuit', 'ESTIMATE: risk added in a lane narrower than risk_narrow', [0.1, 0.8]),
  risk_narrow: C(4.5, 'm', 'ilpost_pursuit', 'ESTIMATE: a lane this narrow or less (the island\'s lanes are 3.8 to 4.4 m)', [4.0, 5.5]),
  risk_threshold: C(1.0, '', 'quotidiano_circ', 'ESTIMATE: risk above which the control room calls the chase off', [0.6, 1.6]),
  risk_hold: C(4, 's', 'quotidiano_circ', 'ESTIMATE: seconds the risk must stay above the threshold before the call-off', [2, 10]),
  callout_cool: C(60, 's', 'ilpost_pursuit', 'ESTIMATE: after a call-off, no new chase of the same suspect for this long (the units hang back and search)', [20, 180]),
  lose_t: C(8, 's', 'gallant_search', 'ESTIMATE: seconds out of every officer\'s sight before the chase becomes a search', [4, 20]),
  search_r0: C(60, 'm', 'gallant_search', 'ESTIMATE: search radius round the last known position at the start', [30, 120]),
  search_grow_foot: C(1.5, 'm/s', 'gallant_search', 'ESTIMATE: how fast the search area grows for a suspect on foot (walking away and hiding, below the 3.1 m/s jog)', [1.0, 3.1]),
  search_grow_car: C(5, 'm/s', 'gallant_search', 'ESTIMATE: how fast it grows for a suspect in a car (lanes, junctions, a far smaller share than the car\'s speed)', [3, 12]),
  search_r_max: C(450, 'm', 'gallant_search', 'ESTIMATE: largest search area the island\'s few units can cover', [250, 900]),
  search_time: C(240, 's', 'gallant_search', 'ESTIMATE: seconds of search with nothing seen before it is given up', [120, 900]),
});

export function pursuitRisk({ speedKmh = 0, limitKmh = 50, people = 0, laneWidth = 6 }) {
  const over = Math.max(0, speedKmh - limitKmh) / Math.max(10, limitKmh);
  return pv('risk_speed_w') * over + people / pv('risk_people_ref') + (laneWidth > 0 && laneWidth <= pv('risk_narrow') ? pv('risk_lane_w') : 0);
}
export const searchRadius = (t, onFoot) => Math.min(pv('search_r_max'), pv('search_r0') + (onFoot ? pv('search_grow_foot') : pv('search_grow_car')) * Math.max(0, t));

// units: [{ x, z, available }]: the n nearest available, nearest first
export function pickPursuers(units, x, z, n, out) {
  out.length = 0;
  for (let k = 0; k < n; k++) {
    let best = null, bd = Infinity;
    for (const u of units) { if (!u.available || out.includes(u)) continue; const d = Math.hypot(u.x - x, u.z - z); if (d < bd) { bd = d; best = u; } }
    if (!best) break; out.push(best);
  }
  return out.length;
}

// ---- routing on the lane graph ----
const CACHE = new WeakMap();
function bufs(G) {
  let b = CACHE.get(G); if (b) return b;
  const n = G.segs.length; b = { dist: new Float64Array(n), prev: new Int32Array(n), done: new Uint8Array(n), heap: new Int32Array(n * 4 + 16), hk: new Float64Array(n * 4 + 16), chain: new Int32Array(n) };
  CACHE.set(G, b); return b;
}
const PT_MAX = 2000;   // 4 km of path at most; a longer route is cut there and re-planned on the way
export function makePath() { const pts = []; for (let i = 0; i < PT_MAX; i++) pts.push({ x: 0, z: 0, s: 0, R: 1e6, vmax: 10, limit: 13.9 }); return { pool: pts, pts: [], length: 0, closed: false }; }
function radius3(ax, az, bx, bz, cx, cz) { const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz), a2 = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)); return a2 < 1e-6 ? 1e6 : (ab * bc * ca) / (2 * a2); }

// the lane at (x, z), or the nearest one within r metres (rings of sample points): { seg, s } copied out
export function laneNear(G, x, z, r = 14, out = { seg: null, s: 0, d: 0 }) {
  let l = G.laneAt(x, z); if (l) { out.seg = l.seg; out.s = l.s; out.d = 0; return out; }
  for (let rr = 2; rr <= r; rr += 2) for (let k = 0, n = Math.ceil(rr * 1.6); k < n; k++) {
    const a = (k / n) * Math.PI * 2; l = G.laneAt(x + Math.cos(a) * rr, z + Math.sin(a) * rr);
    if (l && l.seg.kind === 'link') { out.seg = l.seg; out.s = l.s; out.d = rr; return out; }
  }
  return null;
}
const LA = { seg: null, s: 0, d: 0 }, LB = { seg: null, s: 0, d: 0 };
export function routeLanes(G, ax, az, bx, bz, path, exact = true, opt = null) {
  // opt: { ahx, ahz, bhx, bhz (headings at the two ends: the lane driven that way is chosen, right-hand traffic),
  //        maxS (give up beyond this many seconds of driving), uturn (seconds a turn in the road costs: the opposite
  //        lane of the same road is a start too) }
  const ah = opt && (opt.ahx || opt.ahz), bh = opt && (opt.bhx || opt.bhz);
  const la = laneNear(G, ah ? ax - opt.ahz * 1.6 : ax, ah ? az + opt.ahx * 1.6 : az, 14, LA); if (!la) return false;
  const s0 = la.s, sgA = la.seg;
  const lb = laneNear(G, bh ? bx - opt.bhz * 1.6 : bx, bh ? bz + opt.bhx * 1.6 : bz, 24, LB); if (!lb) return false;
  const maxS = opt && opt.maxS ? opt.maxS : Infinity;
  const s1 = lb.s, sgB = lb.seg;
  const B = bufs(G), { dist, prev, done, heap, hk } = B, segs = G.segs;
  dist.fill(Infinity); prev.fill(-1); done.fill(0);
  let hn = 0;
  const push = (i, k) => { if (hn >= heap.length) return; let c = hn++; heap[c] = i; hk[c] = k; while (c > 0) { const p = (c - 1) >> 1; if (hk[p] <= hk[c]) break; const ti = heap[p], tk = hk[p]; heap[p] = heap[c]; hk[p] = hk[c]; heap[c] = ti; hk[c] = tk; c = p; } };
  const pop = () => { const top = heap[0]; hn--; if (hn > 0) { heap[0] = heap[hn]; hk[0] = hk[hn]; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < hn && hk[l] < hk[m]) m = l; if (r < hn && hk[r] < hk[m]) m = r; if (m === c) break; const ti = heap[m], tk = hk[m]; heap[m] = heap[c]; hk[m] = hk[c]; heap[c] = ti; hk[c] = tk; c = m; } } return top; };
  const speedOf = (sg) => (sg.kind === 'link' ? Math.max(4, sg.limit / 3.6) : 6);
  let found = sgA === sgB && s1 >= s0;
  const tw = opt && opt.uturn && sgA.twin ? sgA.twin : null, sT = tw ? Math.max(0, tw.length - s0) : 0;
  if (!found) {
    dist[sgA.id] = 0; push(sgA.id, 0);
    if (tw) { dist[tw.id] = opt.uturn; push(tw.id, opt.uturn); }
    while (hn > 0) {
      const i = pop(); if (done[i]) continue; done[i] = 1;
      if (dist[i] > maxS) return false;   // far longer than worth driving: the caller does something else
      if (i === sgB.id && i !== sgA.id) { found = true; break; }
      const sg = segs[i], base = dist[i] + (i === sgA.id ? (sg.length - s0) : tw && i === tw.id ? (sg.length - sT) : sg.length) / speedOf(sg);
      const nn = sg.kind === 'link' ? sg.turns.length : 1;
      for (let k = 0; k < nn; k++) { const t = sg.kind === 'link' ? sg.turns[k] : sg.out; if (!t || done[t.id] || (t.back && t.kind === 'turn')) continue; if (base < dist[t.id]) { dist[t.id] = base; prev[t.id] = i; push(t.id, base); } }
    }
    if (!found) return false;
  }
  // the chain of segments, start to goal
  const chain = B.chain; let nc = 0;
  if (sgA === sgB && s1 >= s0) chain[nc++] = sgA.id;
  else { for (let i = sgB.id; i >= 0; i = prev[i]) { chain[nc++] = i; if (i === sgA.id || (tw && i === tw.id && prev[i] < 0)) break; } for (let a = 0, b = nc - 1; a < b; a++, b--) { const t = chain[a]; chain[a] = chain[b]; chain[b] = t; } }
  // sample points about 2 m apart along the chain
  const P = path.pool; let n = 0, acc = 0, lx = ax, lz = az;
  const add = (x, z, lim) => { if (n >= PT_MAX) return; const d = Math.hypot(x - lx, z - lz); if (n > 0 && d < 1.5) return; acc += n > 0 ? d : 0; const p = P[n++]; p.x = x; p.z = z; p.s = acc; p.limit = lim; lx = x; lz = z; };
  for (let c = 0; c < nc && n < PT_MAX; c++) {
    const sg = segs[chain[c]], lim = sg.kind === 'link' ? sg.limit / 3.6 : 8;
    const from = c === 0 ? (tw && sg === tw ? sT : s0) : 0, to = c === nc - 1 ? s1 : sg.length;
    for (let i = 0; i < sg.n; i++) if (sg.s[i] >= from - 0.01 && sg.s[i] <= to + 0.01) add(sg.x[i], sg.z[i], lim);
  }
  if (exact || lb.d < 3) add(bx, bz, n ? P[n - 1].limit : 8);   // else the drive ends on the lane nearest the goal
  if (n < 2) { P[0].x = ax; P[0].z = az; P[0].s = 0; P[1].x = bx; P[1].z = bz; P[1].s = Math.hypot(bx - ax, bz - az); n = 2; }
  // radius of curvature (three points about 6 m apart) and the speed a driver takes there
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 3)], b = P[i], c = P[Math.min(n - 1, i + 3)];
    b.R = radius3(a.x, a.z, b.x, b.z, c.x, c.z); b.vmax = Math.min(b.limit, cornerSpeed(Math.max(b.R, 4)));
  }
  path.pts.length = 0; for (let i = 0; i < n; i++) path.pts.push(P[i]);
  path.length = P[n - 1].s;
  return true;
}

// A chase with lights on may take a one-way street the wrong way: the shortest drive over the lanes' nodes with every
// link usable in both directions (a two-way road's own lane is kept where it has one: equal cost, found first). Points
// about 2 m apart as routeLanes gives them; false if either end is off the lanes.
const NB = new WeakMap();
export function routeAnyWay(G, ax, az, bx, bz, path) {
  const la = laneNear(G, ax, az, 14, LA); if (!la) return false;
  const lb = laneNear(G, bx, bz, 24, LB); if (!lb) return false;
  const A = la.seg, s0 = la.s, B = lb.seg, s1 = lb.s, N = G.nodes.length;
  let b = NB.get(G); if (!b) { b = { dist: new Float64Array(N + 1), prevL: new Int32Array(N + 1), prevD: new Int8Array(N + 1), done: new Uint8Array(N + 1), chainL: new Int32Array(N + 2), chainD: new Int8Array(N + 2) }; NB.set(G, b); }
  const { dist, prevL, prevD, done } = b; dist.fill(Infinity); prevL.fill(-1); done.fill(0);
  const GOAL = N;   // a virtual node: the goal point on B
  const relax = (n, d, L, dir) => { if (d < dist[n]) { dist[n] = d; prevL[n] = L; prevD[n] = dir; } };
  relax(A.to.id, A.length - s0, -2, 1); relax(A.from.id, s0, -2, -1);
  if (A === B) relax(GOAL, Math.abs(s1 - s0), -3, s1 >= s0 ? 1 : -1);
  for (;;) {
    let n = -1, bd = Infinity; for (let i = 0; i <= N; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; n = i; }
    if (n < 0) return false; if (n === GOAL) break; done[n] = 1;
    const nd = G.nodes[n];
    for (const L of nd.outs) { relax(L.to.id, bd + L.length, L.id, 1); if (L === B) relax(GOAL, bd + s1, L.id, 1); }
    for (const L of nd.ins) { relax(L.from.id, bd + L.length, L.id, -1); if (L === B) relax(GOAL, bd + (L.length - s1), L.id, -1); }
  }
  // walk back: each node remembers the link that reached it and which way it was driven (-2: from the start along A,
  // -3: the goal straight along A)
  const { chainL, chainD } = b, chainN = b.chainN || (b.chainN = new Int32Array(N + 2)); let nc = 0, node = GOAL;
  for (let guard = 0; guard < N + 2; guard++) {
    const L = prevL[node], dir = prevD[node]; chainL[nc] = L; chainD[nc] = dir; chainN[nc] = node; nc++;
    if (L < 0) break;
    const sg = G.segs[L]; node = dir > 0 ? sg.from.id : sg.to.id;
  }
  const P = path.pool; let n = 0, acc = 0, lx = ax, lz = az;
  const add = (x, z, lim) => { if (n >= P.length) return; const d = Math.hypot(x - lx, z - lz); if (n > 0 && d < 1.5) return; acc += n > 0 ? d : 0; const q = P[n++]; q.x = x; q.z = z; q.s = acc; q.limit = lim; lx = x; lz = z; };
  const run = (sg, from, to) => { const lim = sg.limit / 3.6; if (from <= to) { for (let i = 0; i < sg.n; i++) if (sg.s[i] >= from - 0.01 && sg.s[i] <= to + 0.01) add(sg.x[i], sg.z[i], lim); } else { for (let i = sg.n - 1; i >= 0; i--) if (sg.s[i] <= from + 0.01 && sg.s[i] >= to - 0.01) add(sg.x[i], sg.z[i], lim); } };
  for (let k = nc - 1; k >= 0; k--) {
    const L = chainL[k], dir = chainD[k];
    if (L === -3) run(A, s0, s1);
    else if (L === -2) run(A, s0, dir > 0 ? A.length : 0);
    else { const sg = G.segs[L]; if (chainN[k] === GOAL) run(sg, dir > 0 ? 0 : sg.length, s1); else run(sg, dir > 0 ? 0 : sg.length, dir > 0 ? sg.length : 0); }
  }
  add(bx, bz, n ? P[n - 1].limit : 8);
  if (n < 2) return false;
  for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 3)], q = P[i], c = P[Math.min(n - 1, i + 3)]; q.R = radius3(a.x, a.z, q.x, q.z, c.x, c.z); q.vmax = Math.min(q.limit, cornerSpeed(Math.max(q.R, 4))); }
  path.pts.length = 0; for (let i = 0; i < n; i++) path.pts.push(P[i]);
  path.length = P[n - 1].s;
  return true;
}
