// The islanders in the streets around the player: who is out (schedule.js), where they go, how they walk alone and in
// groups (steer.js), how they cross in front of cars (cross.js), how they get out of the way of cars, look at
// incidents, gather, flee, and sit at café tables and benches. Pure module, deterministic for a seed; nothing in
// step() allocates.
//   const peds = createPeds({ isl, buildings, cast, seed, cap, paths })
//     cast: [{ sex: 'f' | 'm', age }] the avatars the renderer can draw (person.av indexes it)
//     paths: optional walkways from the set dressing ([{ kind, width, pts: [{ x, y, z }] }]): pedestrian-only ways joined
//       to the streets at their ends and, for a promenade, every ~16 m along it; preferred by walkers (walkway_cost),
//       who are spawned and sent there instead of the carriageway beside it, walked at their own heights
//     surfaceAt(x, z): optional height of the set dressing's decks and steps (null elsewhere), sampled once at start
//       around the walkways so people crossing the paving to a promenade stand on it
//   peds.step(dt, env)   env: { clock, summer, player: { x, z, vx, vz }, leads: [{ x, z, vx, vz }] (people on foot the
//                        crowd avoids), nLeads, vehicles: [{ x, z, dx, dz, speed, length, width, isCar }], nVehicles,
//                        visible(x, y, z) -> bool (is the point in the camera's view), outK (the share of the
//                        people out who stay out: rain, js/game/systems/weather.js; default 1) }
//   peds.people          the pool (CAP_MAX records; .active marks the live ones): x, y, z (feet), px, py, pz (the
//                        previous step's, for interpolation), yaw, pyaw (facing: +z when 0), speed, anim (ANIM), av,
//                        seatX, seatZ, seatYaw (for the sitting animations), gy (ground offset the game may add)
//   peds.alarm(x, z, radius, severity, kind)   severity 0..1; kind 'crash' | 'fight' | 'danger' (anything else is
//                        treated as 'danger' at severity >= 0.6): onlookers look and gather; people flee from danger
//   peds.near(x, z, r, out) -> n  fills out[0..n-1] with { x, z, vx, vz, r, inRoad, uid, fx, fz } (persistent objects, no
//                        allocation): uid is the person's own id, never reused (a witness keeps it until they leave), and
//                        (fx, fz) the way they face (what they could have seen)
//   peds.byUid(uid)      that person's record as near() gives it, or null once they have gone (or while held)
//   peds.hold(uid) -> { av, x, y, z, yaw } | null   the game takes a person over (a fight, a fall): they are not
//                        stepped, pushed, alarmed, drawn or listed by near() until peds.release(uid, x, z, yaw) puts
//                        them back there (or ends them if their group left meanwhile)
//   peds.pause(uid, secs, fx, fz) -> bool   that person stands where they are for secs, facing (fx, fz) (someone who
//                        hailed a taxi and waits for it; called again while the wait lasts); a danger still makes
//                        them flee; false once they have gone, are held or are reacting to something
//   peds.hits[0..peds.nHits-1]   people a vehicle touched this step: { uid, x, z (the push, unit), speed (m/s) }
//   peds.setSeats([{ x, y, z, yaw, kind: 'cafe' | 'bench' }]) (facing (sin yaw, cos yaw)),
//   peds.setObstacles([{ x, z, r } | { x, z, hx, hz, yaw }]) (boxes turned by yaw like a building, half sizes)
//   peds.count(), peds.stats(), peds.target (people wanted around the player now), peds.insideBuilding(x, z)
import { register, S, C, pv } from '../params.js';
import { makeRng } from '../rng.js';
import { makeSteer, rectDist } from './steer.js';
import { createCrossing, gapOf } from './cross.js';
import { peopleOut, groupSizePick, baseSpeed, groupSpeed, gradeFactor, strollWeight, shopsOpen, seatDemand } from './schedule.js';

register({
  philpot2020: { t: 'Philpot, Liebst, Levine, Bernasco & Lindegaard (2020), Would I be helped? Cross-national CCTV footage shows that intervention is the norm in public conflicts, American Psychologist 75: 219 clips, mean 16 bystanders, mean duration 3.3 min', u: 'https://gwern.net/doc/crime/2020-philpot.pdf' },
  osm_ped_ways: { t: 'Overpass API query of Procida (research report 2): no sidewalk tags at all; 12 pedestrian ways (0.84 km), 5.56 km with steps and footpaths: a walker has a network a car cannot use', u: 'https://overpass-api.de/api/interpreter' },
  acu_gdc: { t: 'Cournoyer (Ubisoft), Massive Crowd on Assassin\'s Creed Unity: AI Recycling, GDC 2015: 40 full AIs and 120 high-resolution models behind about 10,000 crowd members', u: 'https://www.gdcvault.com/play/1022141/Massive-Crowd-on-Assassin-s' },
}, {
  bystanders: S(16, 'people', 'philpot2020', 'mean bystanders present around a public conflict (city-centre CCTV, three countries)'),
  conflict_min: S(3.3, 'min', 'philpot2020', 'mean duration of a conflict'),
  flight_speed: S([2.21, 0.66], 'm/s', 'plos_flight', 'speed of people fleeing: lognormal, mean and SD'),
  flight_speed_range: S([0.66, 6.96], 'm/s', 'plos_flight', 'slowest (crowded exit) and fastest (sparse corridor) flight speeds'),
  flight_delay: S([[4, 21.7], [5, 13.8], [6, 5.0], [7, 4.6], [8, 1.8], [9, 0]], '[intensity, s]', 'plos_flight', 'mean delay before moving, by seismic intensity (I-IV pooled as IV); the game maps an alarm\'s felt severity 0..1 onto IV..IX'),
  flight_delay_mean: S(5.44, 's', 'plos_flight', 'mean delay before moving over all intensities'),
  flight_delay_mode: S(1.78, 's', 'plos_flight', 'most common delay (with the mean, this sets the lognormal spread)'),
  crowd_full: S(40, 'agents', 'acu_gdc', 'full AIs budgeted near the player in a shipped open-world game'),
  crowd_cap: C(64, 'people', 'acu_gdc', 'ESTIMATE: people simulated around the player at most (those within 45 m or the nearest crowd_full think at 30 Hz, the rest at 20 Hz, all move at 60 Hz); a performance budget for Iris Xe', [40, 120]),
  crowd_radius: C(130, 'm', 'acu_gdc', 'ESTIMATE: radius around the player in which people are simulated and drawn; it shrinks when the expected count exceeds the cap', [80, 200]),
  yield_ttc: C(4, 's', 'yannis2013', 'ESTIMATE: people in the carriageway move to its edge when a vehicle will reach them within this time (the Athens mean accepted gap is 3.29 s)', [2.5, 6]),
  watch_dist: C(6, 'm', 'philpot2020', 'ESTIMATE: onlookers stand about this far from a conflict they watch', [3, 10]),
  visit_harbour: C(3, '', 'nova_2022', 'ESTIMATE: how much a harbour-front street draws visitors relative to a town street', [1.5, 5]),
  visit_old: C(2.5, '', 'nova_2022', 'ESTIMATE: draw of the old town for visitors relative to a town street', [1, 4]),
  visit_village: C(1.5, '', 'nova_2022', 'ESTIMATE: draw of the beach village for visitors relative to a town street', [0.5, 3]),
  visit_rural: C(0.1, '', 'nova_2022', 'ESTIMATE: draw of a country road for visitors relative to a town street', [0, 0.3]),
  cafe_seat_share: C(0.6, '', 'eurostat_tus', 'ESTIMATE: share of café seats taken when leisure and eating out peak (scaled by the hour\'s leisure and eating shares)', [0.3, 0.9]),
  walkway_cost: C(0.4, '', 'osm_ped_ways', 'ESTIMATE: how a metre of walkway (promenade, mole, steps, the paving between street and promenade) counts against a metre of carriageway when people choose their way; below 1 so walkers take a pedestrian surface that runs beside the street rather than the carriageway (not measured)', [0.2, 0.7]),
  sit_minutes: C(2, 'min', 'eurostat_tus', 'ESTIMATE: real minutes a person stays seated (the game clock runs 30 times faster, so about an hour of island time)', [1, 5]),
});

// Flight (PLoS ONE 2018, people fleeing indoors during earthquakes): speed is lognormal with the measured mean and SD,
// kept inside the measured range; the delay before moving is lognormal with the measured mean/mode ratio, its mean
// read off the measured table by intensity, onto which an alarm's felt severity 0..1 maps linearly as IV..IX.
export function drawFlightSpeed(rng) {
  const [m, sd] = pv('flight_speed'), [lo, hi] = pv('flight_speed_range'), sig = Math.sqrt(Math.log(1 + (sd / m) ** 2)), mu = Math.log(m) - sig * sig / 2;
  return Math.max(lo, Math.min(hi, Math.exp(mu + sig * rng.normal())));
}
export function meanDelay(severity) {
  const T = pv('flight_delay'), I = 4 + 5 * Math.max(0, Math.min(1, severity));
  for (let k = 1; k < T.length; k++) if (I <= T[k][0]) { const [i0, d0] = T[k - 1], [i1, d1] = T[k]; return d0 + (d1 - d0) * (I - i0) / (i1 - i0); }
  return T[T.length - 1][1];
}
export function drawReactionDelay(severity, rng) {
  const mean = meanDelay(severity); if (mean <= 0.05) return 0.2 + rng.next() * 0.3;   // violent: a stunned moment only
  const sig = Math.sqrt(Math.log(pv('flight_delay_mean') / pv('flight_delay_mode')) / 1.5);   // mean/mode = exp(1.5 sigma^2)
  return Math.exp(Math.log(mean) - sig * sig / 2 + sig * rng.normal());
}

export const ANIM = { idle: 0, walk: 1, run: 2, talk: 3, look: 4, phone: 5, sit: 6, sit_talk: 7, sit_phone: 8, sit_down: 9, stand_up: 10, stagger: 11 };
export const ANIM_NAMES = Object.keys(ANIM);
export const CAP_MAX = 128;
const MAXS = 32, GMAX = 5;
const M_OUT = 0, M_ROAD = 1, M_KERB = 2, M_CROSS = 3, M_IN = 4, M_PAUSE = 5, M_SIT = 6, M_GONE = 7;
const R_NONE = 0, R_LOOK = 1, R_WATCH = 2, R_WAIT = 3, R_FLEE = 4, R_STAGGER = 5;
const SIT_DOWN = 3.5, STAND_UP = 3.0, LOOKAHEAD = 1.6;
const PURPOSES = ['work', 'errand', 'leisure', 'tourist'];

export function createPeds({ isl, buildings, cast, seed = 1, cap = null, paths = null, surfaceAt = null }) {
  const rng = makeRng(seed * 7919 + 17), rngW = makeRng(seed * 31 + 5), sf = makeSteer(), RAD = sf.radius;   // rngW: places on the promenade
  const CAP = Math.min(CAP_MAX, cap || pv('crowd_cap')), FULL = pv('crowd_full');
  // the streets, then the set dressing's walkways (promenade, moles, jetty, steps) as pedestrian-only ways
  const roads = isl.roads.slice(), NRI = roads.length, rid = new Map(roads.map((r, i) => [r.id, i]));
  for (const w of paths || []) {
    if (!w || !w.pts || w.pts.length < 2) continue;
    const pts = [];
    for (let i = 0; i + 1 < w.pts.length; i++) { const a = w.pts[i], b = w.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4)); for (let k = 0; k < n; k++) { const t = k / n; pts.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * t }); } }
    const e = w.pts[w.pts.length - 1]; pts.push({ x: e.x, z: e.z, y: e.y || 0 });
    let len = 0; pts.forEach((q, i) => { if (i) len += Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z); q.s = len; });
    if (len > 3) roads.push({ id: 'walk:' + roads.length, name: w.kind, width: Math.max(1.2, w.width || 2), pts, length: len, ped: true });
  }
  const NR = roads.length;
  const RS = roads.map((r) => Float64Array.from(r.pts, (p) => p.s));
  const RO = { x: 0, z: 0, tx: 1, tz: 0, k: 0 };   // roadAt output
  function roadAt(ri, s, off, o) {
    const P = roads[ri].pts, A = RS[ri], n = P.length;
    if (s < 0) s = 0; else if (s > A[n - 1]) s = A[n - 1];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= s) lo = m; else hi = m; }
    const p = P[lo], q = P[hi], L = Math.max(1e-6, A[hi] - A[lo]), t = (s - A[lo]) / L, tx = (q.x - p.x) / L, tz = (q.z - p.z) / L;
    o.tx = tx; o.tz = tz; o.k = lo; o.x = p.x + (q.x - p.x) * t - tz * off; o.z = p.z + (q.z - p.z) * t + tx * off;
    return o;
  }
  const roadLen = (ri) => RS[ri][RS[ri].length - 1];

  // ---- buildings on an 8 m grid: walls to keep off, and the footprint test ----
  const BG = 8, bgrid = new Map(), bkey = (i, j) => i * 100003 + j;
  const BX = new Float64Array(buildings.length), BZ = new Float64Array(buildings.length), BC = new Float64Array(buildings.length), BSn = new Float64Array(buildings.length), BW = new Float64Array(buildings.length), BD = new Float64Array(buildings.length);
  buildings.forEach((b, i) => {
    BX[i] = b.x; BZ[i] = b.z; BC[i] = Math.cos(b.yaw); BSn[i] = Math.sin(b.yaw); BW[i] = b.w / 2; BD[i] = b.d / 2;
    const R = Math.hypot(b.w, b.d) / 2 + 2;
    for (let a = Math.floor((b.x - R) / BG); a <= Math.floor((b.x + R) / BG); a++) for (let c = Math.floor((b.z - R) / BG); c <= Math.floor((b.z + R) / BG); c++) { const k = bkey(a, c); if (!bgrid.has(k)) bgrid.set(k, []); bgrid.get(k).push(i); }
  });
  const RD = { d: 0, nx: 0, nz: 0 };
  function insideBuilding(x, z, margin = 0) {
    const L = bgrid.get(bkey(Math.floor(x / BG), Math.floor(z / BG))); if (!L) return false;
    for (let n = 0; n < L.length; n++) { const i = L[n]; if (rectDist(x, z, BX[i], BZ[i], BC[i], BSn[i], BW[i], BD[i], RD) < margin) return true; }
    return false;
  }

  // ---- the walking network: roads split at junctions into edges between nodes ----
  const attach = roads.map(() => []);
  isl.junctions.forEach((J, ji) => {
    for (const id of new Set(J.members)) {
      const ri = rid.get(id); if (ri === undefined) continue;
      const P = roads[ri].pts; let bk = -1, bd = Infinity;
      for (let k = 0; k < P.length; k++) { const d = Math.hypot(P[k].x - J.x, P[k].z - J.z); if (d < bd) { bd = d; bk = k; } }
      if (bd < J.r + 6) attach[ri].push({ k: bk, node: ji });
    }
  });
  const nodeX = isl.junctions.map((J) => J.x), nodeZ = isl.junctions.map((J) => J.z);
  // where a person steps between a street and a walkway: both ends of every walkway, and every ~16 m along a
  // promenade, to the nearest street point within 35 m with no building in between (an explicit link, walked straight)
  const RPG = new Map();
  for (let ri = 0; ri < NRI; ri++) roads[ri].pts.forEach((q, k) => { const key = bkey(Math.floor(q.x / 16), Math.floor(q.z / 16)); if (!RPG.has(key)) RPG.set(key, []); RPG.get(key).push(ri, k); });
  const nearestStreetPt = (x, z, maxD) => {
    let best = null, bd = maxD;
    for (let a = Math.floor((x - maxD) / 16); a <= Math.floor((x + maxD) / 16); a++) for (let c = Math.floor((z - maxD) / 16); c <= Math.floor((z + maxD) / 16); c++) {
      const L = RPG.get(bkey(a, c)); if (!L) continue;
      for (let n = 0; n < L.length; n += 2) { const q = roads[L[n]].pts[L[n + 1]], d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = { ri: L[n], k: L[n + 1], d }; } }
    }
    return best;
  };
  const clearLine = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0)); for (let i = 1; i < n; i++) { const t = i / n; if (insideBuilding(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0.2)) return false; } return true; };
  const links = [];
  for (let ri = NRI; ri < NR; ri++) {
    const P = roads[ri].pts, prom = roads[ri].name === 'promenade'; let lastS = -Infinity;
    for (let k = 0; k < P.length; k++) {
      const end = k === 0 || k === P.length - 1; if (!end && (!prom || P[k].s - lastS < 16)) continue;
      const q = nearestStreetPt(P[k].x, P[k].z, 35); if (!q) continue;
      const r = roads[q.ri].pts[q.k]; if (!clearLine(P[k].x, P[k].z, r.x, r.z)) continue;
      const nr = nodeX.length; nodeX.push(r.x); nodeZ.push(r.z); const nw = nodeX.length; nodeX.push(P[k].x); nodeZ.push(P[k].z);
      attach[q.ri].push({ k: q.k, node: nr }); attach[ri].push({ k, node: nw }); links.push([nr, nw, q.d]); lastS = P[k].s;
    }
  }
  roads.forEach((r, ri) => {
    const A = attach[ri], last = r.pts.length - 1;
    if (!A.some((a) => a.k <= 1)) { A.push({ k: 0, node: nodeX.length }); nodeX.push(r.pts[0].x); nodeZ.push(r.pts[0].z); }
    if (!A.some((a) => a.k >= last - 1)) { A.push({ k: last, node: nodeX.length }); nodeX.push(r.pts[last].x); nodeZ.push(r.pts[last].z); }
    A.sort((a, b) => a.k - b.k);
  });
  const NN = nodeX.length, edges = [], adj = Array.from({ length: NN }, () => []);
  roads.forEach((r, ri) => {
    const A = attach[ri];
    for (let i = 0; i + 1 < A.length; i++) {
      if (A[i].node === A[i + 1].node) continue;
      const e = { ri, s0: RS[ri][A[i].k], s1: RS[ri][A[i + 1].k], n0: A[i].node, n1: A[i + 1].node };
      e.len = e.s1 - e.s0; e.cost = e.len * (roads[ri].ped ? pv('walkway_cost') : 1); const id = edges.length; edges.push(e); adj[e.n0].push(id); adj[e.n1].push(id);
    }
  });
  // a promenade is the edge of a paved quay: the room from its line across the paving to the street's kerb, and
  // which side of the line that is, so walkers can spread over the whole paving
  for (let ri = NRI; ri < NR; ri++) {
    const r = roads[ri]; if (r.name !== 'promenade') continue;
    r.room = new Float32Array(r.pts.length); r.roomSide = new Int8Array(r.pts.length).fill(1);
    r.pts.forEach((q, k) => {
      const n0 = r.pts[Math.max(0, k - 1)], n1 = r.pts[Math.min(r.pts.length - 1, k + 1)], L = Math.hypot(n1.x - n0.x, n1.z - n0.z) || 1, nx = -(n1.z - n0.z) / L, nz = (n1.x - n0.x) / L;
      const st = nearestStreetPt(q.x, q.z, 45); if (!st) return; const sp = roads[st.ri].pts[st.k];
      r.roomSide[k] = (sp.x - q.x) * nx + (sp.z - q.z) * nz >= 0 ? 1 : -1; r.room[k] = Math.max(0, st.d - roads[st.ri].width / 2 - 1.8);
    });
  }
  // the links: no road of their own (ri -1), walked straight across the paving at the walkway's weight
  for (const [a, b, d] of links) { const id = edges.length; edges.push({ ri: -1, s0: 0, s1: 0, n0: a, n1: b, len: d, cost: d * pv('walkway_cost') }); adj[a].push(id); adj[b].push(id); }
  const edgesOf = roads.map(() => []); edges.forEach((e, id) => { if (e.ri >= 0) edgesOf[e.ri].push(id); });
  const edgeAt = (ri, s) => { const L = edgesOf[ri]; for (let n = 0; n < L.length; n++) { const e = edges[L[n]]; if (s >= e.s0 - 1e-6 && s <= e.s1 + 1e-6) return L[n]; } return L.length ? L[0] : -1; };
  // Dijkstra over the nodes (O(n^2): a few hundred nodes, a route or two a second); preallocated
  const dist = new Float64Array(NN), prevE = new Int32Array(NN), done = new Uint8Array(NN), pathE = new Int32Array(MAXS);

  // ---- doors: the street door of every house and shop (front facade, local +z), on the road it faces ----
  const doors = [];
  buildings.forEach((b, bi) => {
    if (b.kind === 'shed') return;
    const sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), dx = b.x + sn * (b.d / 2 + 0.45), dz = b.z + cs * (b.d / 2 + 0.45);
    const rq = isl.road(dx, dz); if (!rq || rq.excess > 4) return;
    const ri = rid.get(rq.road.id); roadAt(ri, rq.s, 0, RO);
    const side = (dx - RO.x) * -RO.tz + (dz - RO.z) * RO.tx >= 0 ? 1 : -1;
    // the way from the door to the carriageway must be clear of other buildings
    const w2 = roads[ri].width / 2 - 0.5; roadAt(ri, rq.s, side * w2, RO);
    let clear = true; for (let t = 0.25; t < 1; t += 0.25) if (insideBuilding(dx + (RO.x - dx) * t, dz + (RO.z - dz) * t, 0.05)) clear = false;
    if (clear) doors.push({ b: bi, x: dx, z: dz, ri, s: rq.s, side, shop: !!b.shops, yaw: b.yaw });
  });
  const DG = 32, dgrid = new Map();
  doors.forEach((d, i) => { const k = bkey(Math.floor(d.x / DG), Math.floor(d.z / DG)); if (!dgrid.has(k)) dgrid.set(k, []); dgrid.get(k).push(i); });

  // ---- street points every ~4 m: where people are, weighted by the doors around them and what draws visitors ----
  const spec = isl.spec, zones = spec.zones || [];
  const zoneKind = (x, z) => { let best = null, bw = 0; for (const Z of zones) { const d = Math.hypot(x - Z.x, z - Z.z), w = d < Z.r * 0.7 ? 1 : d < Z.r ? 1 - (d - Z.r * 0.7) / (Z.r * 0.3) : 0; if (w * Z.density > bw) { bw = w * Z.density; best = Z; } } return best && bw > 0.3 ? best.kind : 'rural'; };
  const visPull = { harbour: pv('visit_harbour'), old: pv('visit_old'), village: pv('visit_village'), town: 1, rural: pv('visit_rural') };
  const spX = [], spZ = [], spR = [], spS = [], spK = [], spH = [], spSh = [], spV = [], spShore = [];
  roads.forEach((r, ri) => r.pts.forEach((p, k) => {
    if (k % 1) return;
    let homes = 0, shops = 0;
    for (let a = Math.floor((p.x - 30) / DG); a <= Math.floor((p.x + 30) / DG); a++) for (let c = Math.floor((p.z - 30) / DG); c <= Math.floor((p.z + 30) / DG); c++) {
      const L = dgrid.get(bkey(a, c)); if (L) for (const di of L) { const d = doors[di]; if (Math.hypot(d.x - p.x, d.z - p.z) < 30) { if (d.shop) shops++; else homes++; } }
    }
    const kind = zoneKind(p.x, p.z), shore = kind === 'harbour' && isl.coastDist(p.x, p.z) < 50 ? 1 : 0;
    spX.push(p.x); spZ.push(p.z); spR.push(ri); spS.push(RS[ri][k]); spK.push(k); spH.push(homes); spSh.push(shops); spV.push(visPull[kind] ?? 1); spShore.push(shore);
  }));
  const NSP = spX.length, PG = 32, pgrid = new Map();
  for (let i = 0; i < NSP; i++) { const k = bkey(Math.floor(spX[i] / PG), Math.floor(spZ[i] / PG)); if (!pgrid.has(k)) pgrid.set(k, []); pgrid.get(k).push(i); }
  const spTwin = new Int32Array(NSP).fill(-1);
  for (let i = 0; i < NSP; i++) {
    if (spR[i] >= NRI) continue; let bd = 35;
    for (let a = Math.floor((spX[i] - 35) / PG); a <= Math.floor((spX[i] + 35) / PG); a++) for (let c = Math.floor((spZ[i] - 35) / PG); c <= Math.floor((spZ[i] + 35) / PG); c++) {
      const L = pgrid.get(bkey(a, c)); if (!L) continue;
      for (const j of L) { if (spR[j] < NRI || roads[spR[j]].name !== 'promenade') continue; const d = Math.hypot(spX[j] - spX[i], spZ[j] - spZ[i]); if (d < bd && clearLine(spX[i], spZ[i], spX[j], spZ[j])) { bd = d; spTwin[i] = j; } }
    }
  }
  // the nearest street (no allocation): road, arc length, distance from its centre line, nearest street point
  const NRQ = { ri: -1, s: 0, d: Infinity, sp: -1 };
  function nearRoad(x, z) {
    NRQ.ri = -1; NRQ.d = Infinity; NRQ.sp = -1; let bd = Infinity;
    const ci = Math.floor(x / PG), cj = Math.floor(z / PG);
    for (let a = ci - 1; a <= ci + 1; a++) for (let c = cj - 1; c <= cj + 1; c++) { const L = pgrid.get(bkey(a, c)); if (!L) continue; for (let n = 0; n < L.length; n++) { const i = L[n], dx = spX[i] - x, dz = spZ[i] - z, d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; NRQ.sp = i; } } }
    if (NRQ.sp < 0) return null;
    const ri = spR[NRQ.sp], P = roads[ri].pts, A = RS[ri], k0 = Math.max(0, spK[NRQ.sp] - 1), k1 = Math.min(P.length - 2, spK[NRQ.sp]);
    for (let k = k0; k <= k1; k++) { const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), ex = x - a.x - dx * t, ez = z - a.z - dz * t, d = Math.sqrt(ex * ex + ez * ez); if (d < NRQ.d) { NRQ.d = d; NRQ.s = A[k] + (A[k + 1] - A[k]) * t; } }
    NRQ.ri = ri; return NRQ;
  }
  const sideAt = (ri, s, x, z) => { roadAt(ri, s, 0, RO); return (x - RO.x) * -RO.tz + (z - RO.z) * RO.tx >= 0 ? 1 : -1; };
  let sumH = 0, sumSh = 0, sumHS = 0, sumShS = 0, sumV = 0, sumVS = 0;
  for (let i = 0; i < NSP; i++) { sumH += spH[i]; sumSh += spSh[i]; sumHS += spH[i] * spShore[i]; sumShS += spSh[i] * spShore[i]; sumV += spV[i]; sumVS += spV[i] * spShore[i]; }
  // the density field for the current hour: rho_i = A * resident weight + B * visitor weight (people per street point)
  const OUT = { residents: 0, visitors: 0, total: 0, mix: { work: 0, errand: 0, leisure: 0, tourist: 0 } };
  const D = { A: 0, B: 0, shopK: 0, stroll: 1, mix: { work: 0, errand: 0, leisure: 0, tourist: 0 }, resMix: [0.25, 0.25, 0.5] };
  function setHour(clock, summer) {
    const out = peopleOut(clock, summer, OUT), open = shopsOpen(clock) ? 2 : 0, st = strollWeight(clock, summer);
    const sumRes = (sumH + open * sumSh) + (st - 1) * (sumHS + open * sumShS), sumVis = sumV + (st - 1) * sumVS;
    D.A = sumRes > 0 ? out.residents / sumRes : 0; D.B = sumVis > 0 ? out.visitors / sumVis : 0; D.shopK = open; D.stroll = st;
    const r = out.mix.work + out.mix.errand + out.mix.leisure || 1; D.resMix[0] = out.mix.work / r; D.resMix[1] = out.mix.errand / r; D.resMix[2] = out.mix.leisure / r;
    D.mix.work = out.mix.work; D.mix.errand = out.mix.errand; D.mix.leisure = out.mix.leisure; D.mix.tourist = out.mix.tourist;
  }
  const resW = (i) => (spH[i] + D.shopK * spSh[i]) * (1 + (D.stroll - 1) * spShore[i]);
  const visW = (i) => spV[i] * (1 + (D.stroll - 1) * spShore[i]);
  const rho = (i) => D.A * resW(i) + D.B * visW(i);

  // ---- seats and obstacles from the set dressing (optional) ----
  let seats = [], seatOcc = new Int16Array(0), obst = [], ogrid = new Map();
  function setSeats(list) { seats = (list || []).filter((s) => s && isFinite(s.x) && isFinite(s.z)); seatOcc = new Int16Array(seats.length).fill(-1); }
  function setObstacles(list) {
    obst = []; ogrid = new Map();
    for (const o of list || []) {
      if (!o || !isFinite(o.x) || !isFinite(o.z)) continue;
      const yaw = o.yaw || 0, hw = o.hx ?? o.hw ?? (o.w ?? o.sx ?? 0) / 2, hd = o.hz ?? o.hd ?? (o.d ?? o.sz ?? o.l ?? 0) / 2, r = o.r ?? o.radius ?? 0;
      const ob = r > 0 && !(hw > 0) ? { x: o.x, z: o.z, r, box: false } : { x: o.x, z: o.z, c: Math.cos(yaw), s: Math.sin(yaw), hw: hw || r, hd: hd || r, box: true };
      const id = obst.length; obst.push(ob); const R = (ob.box ? Math.hypot(ob.hw, ob.hd) : ob.r) + 1.5;
      for (let a = Math.floor((o.x - R) / BG); a <= Math.floor((o.x + R) / BG); a++) for (let c = Math.floor((o.z - R) / BG); c <= Math.floor((o.z + R) / BG); c++) { const k = bkey(a, c); if (!ogrid.has(k)) ogrid.set(k, []); ogrid.get(k).push(id); }
    }
  }

  // ---- the pools ----
  const people = [], groups = [];
  for (let i = 0; i < CAP_MAX; i++) people.push({ i, active: false, g: -1, slot: 0, av: 0, older: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vz: 0, yaw: 0, pyaw: 0, speed: 0, vdes: 1.2, tx: 0, tz: 0, anim: ANIM.idle,
    react: R_NONE, rt: 0, inc: -1, fleeV: 0, fdx: 0, fdz: 0, wx: 0, wz: 0, seat: -1, seatX: 0, seatZ: 0, seatYaw: 0, ax: 0, az: 0, lat: 0, ri: -1, inRoad: false, gy: 0, near: true, acc: 0, born: 0, hx: Infinity, hz: 0, hy: 0, gx: 0, gz: 0, onWalk: false, dodge: false,
    uid: 0, held: false, orphan: false, pub: { x: 0, z: 0, vx: 0, vz: 0, r: RAD, inRoad: false, id: i, uid: 0, fx: 0, fz: 1 } });
  for (let i = 0; i < CAP_MAX; i++) groups.push({ i, active: false, n: 0, m: new Int32Array(GMAX), purpose: 0, v: 1.2, spanR: new Int32Array(MAXS), spanA: new Float64Array(MAXS), spanB: new Float64Array(MAXS), spanSide: new Int8Array(MAXS), ns: 0, si: 0,
    s: 0, side: 1, crossSide: 1, edgeIn: 0.5, mode: M_ROAD, t: 0, door: -1, doorTo: -1, seatTo: -1, cross: createCrossing(), yielding: false, yieldT: 0, legs: 0, far: false, hurry: 1, lodNear: true, acc: 0, walked: 0, pOff: 0 });
  let uidN = 0, nPeople = 0, nGroups = 0, target = 0, rEff = pv('crowd_radius'), hourT = -1e9, popT = 0, simT = 0, first = true, steps = 0;
  const st = { goneIndoors: 0, goneAway: 0, goneOver: 0, goneLost: 0, goneNoRoute: 0, spawned: 0, despawned: 0, crossings: 0, contacts: 0, carHits: 0, yields: 0, alarms: 0 };

  // ---- routes ----
  function pushSpan(g, ri, a, b) { if (Math.abs(b - a) < 0.5 && g.ns > 0) return; if (g.ns > 0 && g.spanR[g.ns - 1] === ri) { g.spanB[g.ns - 1] = b; return; } if (g.ns >= MAXS) return; g.spanR[g.ns] = ri; g.spanA[g.ns] = a; g.spanB[g.ns] = b; g.ns++; }
  function plan(g, ri0, s0, ri1, s1) {
    g.ns = 0; g.si = 0;
    if (ri0 === ri1) { pushSpan(g, ri0, s0, s1); return true; }
    const e0 = edgeAt(ri0, s0), e1 = edgeAt(ri1, s1); if (e0 < 0 || e1 < 0) return false;
    dist.fill(Infinity); done.fill(0); prevE.fill(-1);
    const E0 = edges[e0]; dist[E0.n0] = Math.abs(s0 - E0.s0); dist[E0.n1] = Math.abs(E0.s1 - s0);
    const E1 = edges[e1];
    for (;;) {
      let u = -1, bd = Infinity; for (let n = 0; n < NN; n++) if (!done[n] && dist[n] < bd) { bd = dist[n]; u = n; }
      if (u < 0 || bd > 900) break;
      done[u] = 1; if (done[E1.n0] && done[E1.n1]) break;
      const L = adj[u]; for (let k = 0; k < L.length; k++) { const e = edges[L[k]], v = e.n0 === u ? e.n1 : e.n0, nd = bd + e.cost; if (nd < dist[v]) { dist[v] = nd; prevE[v] = L[k]; } }
    }
    const c0 = dist[E1.n0] + Math.abs(s1 - E1.s0), c1 = dist[E1.n1] + Math.abs(E1.s1 - s1);
    if (!isFinite(Math.min(c0, c1))) return false;
    let node = c0 <= c1 ? E1.n0 : E1.n1, np = 0;
    while (prevE[node] >= 0 && np < MAXS) { const e = edges[prevE[node]]; pathE[np++] = prevE[node]; node = e.n0 === node ? e.n1 : e.n0; }
    // node is now the end of the start edge the walk leaves by
    pushSpan(g, ri0, s0, node === E0.n0 ? E0.s0 : E0.s1);
    let at = node;
    for (let k = np - 1; k >= 0; k--) { const e = edges[pathE[k]]; if (e.ri < 0) { at = e.n0 === at ? e.n1 : e.n0; continue; } if (e.n0 === at) { pushSpan(g, e.ri, e.s0, e.s1); at = e.n1; } else { pushSpan(g, e.ri, e.s1, e.s0); at = e.n0; } }
    pushSpan(g, ri1, at === E1.n0 ? E1.s0 : E1.s1, s1);
    return g.ns > 0;
  }

  // ---- destinations ----
  const nearestPoint = (x, z, minD, maxD, wantShore) => {
    // a random street point between minD and maxD from (x, z) (rejection sampling over the point grid)
    for (let tries = 0; tries < 24; tries++) {
      const a = rng.next() * 6.2832, d = minD + (maxD - minD) * Math.sqrt(rng.next()), qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d;
      const L = pgrid.get(bkey(Math.floor(qx / PG), Math.floor(qz / PG))); if (!L) continue;
      const i = L[Math.floor(rng.next() * L.length)]; if (wantShore && !spShore[i]) continue;
      const dd = Math.hypot(spX[i] - x, spZ[i] - z); if (dd < minD * 0.7 || dd > maxD * 1.2) continue;
      return spTwin[i] >= 0 ? spTwin[i] : i;   // on the promenade, not the carriageway beside it
    }
    return -1;
  };
  const nearestDoor = (x, z, minD, maxD, shop) => {
    for (let tries = 0; tries < 24; tries++) {
      const a = rng.next() * 6.2832, d = minD + (maxD - minD) * Math.sqrt(rng.next()), qx = x + Math.cos(a) * d, qz = z + Math.sin(a) * d;
      const L = dgrid.get(bkey(Math.floor(qx / DG), Math.floor(qz / DG))); if (!L) continue;
      const i = L[Math.floor(rng.next() * L.length)]; if (shop && !doors[i].shop) continue;
      return i;
    }
    return -1;
  };
  // where a group walks next, from road ri at s: a door (home, shop), the shore for the stroll, a seat, or a street point
  function pickDest(g, ri, s, x, z) {
    g.doorTo = -1; g.seatTo = -1;
    const pur = PURPOSES[g.purpose], u = rng.next();
    let di = -1, pi = -1;
    if (pur === 'leisure' || pur === 'tourist') {
      if (seats.length && g.n <= 2 && u < 0.25) { const k = freeSeat(x, z, 120, g.n); if (k >= 0) { const sq = seats[k], q = nearRoad(sq.x, sq.z); if (q && q.d < 15) { g.seatTo = k; if (plan(g, ri, s, q.ri, q.s)) return true; g.seatTo = -1; } } }
      if (D.stroll > 1.2 && u < 0.85) pi = nearestPoint(x, z, 60, 240, true);
      if (pi < 0 && pur === 'tourist' && u < 0.6) pi = nearestPoint(x, z, 80, 300, false);
      if (pi < 0 && D.shopK > 0 && u < 0.8) di = nearestDoor(x, z, 30, 220, true);
    } else if (pur === 'errand') { di = nearestDoor(x, z, 30, 250, D.shopK > 0 && u < 0.7); }
    else { di = nearestDoor(x, z, 100, 350, false); }
    if (di < 0 && pi < 0) { if (u < 0.5) di = nearestDoor(x, z, 40, 250, false); if (di < 0) pi = nearestPoint(x, z, 50, 250, false); }
    if (di >= 0) { const d = doors[di]; g.doorTo = di; if (plan(g, ri, s, d.ri, d.s)) return true; g.doorTo = -1; }
    if (pi >= 0 && plan(g, ri, s, spR[pi], spS[pi])) return true;
    // nowhere reachable (a walkway out on a mole or the breakwater): walk along this way and back
    const L = roadLen(ri); if (L < 6) return false;
    g.legs = Math.max(g.legs, 1); return plan(g, ri, s, ri, s > L / 2 ? rng.next() * s * 0.5 : s + (L - s) * (0.5 + rng.next() * 0.5));
  }
  function freeSeat(x, z, maxD, n) {
    let best = -1, bd = maxD;
    for (let k = 0; k < seats.length; k++) {
      if (seatOcc[k] !== -1) continue; const d = Math.hypot(seats[k].x - x, seats[k].z - z); if (d >= bd) continue;
      if (n === 2 && partnerSeat(k) < 0) continue; bd = d; best = k;
    }
    return best;
  }
  function partnerSeat(k) { const a = seats[k]; let best = -1, bd = 1.8; for (let j = 0; j < seats.length; j++) { if (j === k || seatOcc[j] !== -1) continue; const d = Math.hypot(seats[j].x - a.x, seats[j].z - a.z); if (d < bd) { bd = d; best = j; } } return best; }

  // ---- spawning ----
  const AVF = [], AVM = [];
  cast.forEach((c, i) => { (c.sex === 'f' ? AVF : AVM).push(i); });
  const pickAv = (sex, ageWant) => {
    const L = (sex === 'f' ? AVF : AVM).length ? (sex === 'f' ? AVF : AVM) : (sex === 'f' ? AVM : AVF); let n = 0, pick = -1;   // a cast left without one sex (failed loads) uses the other
    for (const i of L) { const a = cast[i].age, ok = ageWant === 'child' ? a === 'child' : ageWant === 'older' ? a === 'older' : ageWant === 'any' ? a !== 'child' : a !== 'child' && a !== 'older'; if (ok && rng.next() * ++n < 1) pick = i; }
    if (pick < 0) for (const i of L) if (cast[i].age !== 'child' && rng.next() * ++n < 1) pick = i;
    return pick < 0 ? L[0] : pick;
  };
  function freePerson() { for (let i = 0; i < CAP_MAX; i++) if (!people[i].active) return people[i]; return null; }
  function freeGroup() { for (let i = 0; i < CAP_MAX; i++) if (!groups[i].active) return groups[i]; return null; }
  function spawnGroup(ri, s, side, doorI, init) {
    const g = freeGroup(); if (!g) return null;
    // purpose from the local mix: visitors' share at this street point, residents by the hour's mix
    roadAt(ri, s, 0, RO); const pi = nearRoad(RO.x, RO.z) ? NRQ.sp : -1, rv = pi >= 0 ? D.B * visW(pi) : D.B, rr = pi >= 0 ? D.A * resW(pi) : D.A;
    let pur; if (rng.next() * (rv + rr) < rv) pur = 3; else { const u = rng.next(); pur = u < D.resMix[0] ? 0 : u < D.resMix[0] + D.resMix[1] ? 1 : 2; }
    if (pi >= 0 && spShore[pi] && D.stroll > 1.2 && pur < 3 && rng.next() < 0.6) pur = 2;   // the evening stroll on the shore
    if (pi >= 0 && spShore[pi] && pur >= 2 && doorI < 0 && rng.next() < 0.8) { roadAt(ri, s, 3, RO); const ca = isl.coastDist(RO.x, RO.z); roadAt(ri, s, -3, RO); side = ca < isl.coastDist(RO.x, RO.z) ? 1 : -1; }   // strollers keep to the sea
    let n = groupSizePick(PURPOSES[pur], rng.next()); n = Math.min(n, GMAX, CAP - nPeople); if (n < 1) return null;
    g.active = true; g.n = 0; g.purpose = pur; g.side = side; g.edgeIn = 0.3 + rng.next() * 0.6; g.mode = M_ROAD; g.t = 0; g.door = doorI; g.doorTo = -1; g.seatTo = -1; g.yielding = false; g.yieldT = 0; g.legs = pur === 2 ? 1 + Math.floor(rng.next() * 2) : 0; g.hurry = 1; g.cross.reset(); g.far = false; g.acc = 0; g.walked = 0; g.pOff = Math.pow(rngW.next(), 1.3);
    // who: children only with adults; older people seldom commute; pairs of visitors are often couples
    const family = n >= 3 && (pur === 3 || pur === 2) && rng.next() < 0.45, speeds = SPD;
    for (let j = 0; j < n; j++) {
      const p = freePerson(); if (!p) break;
      let sex = rng.next() < 0.5 ? 'f' : 'm', age = 'adult';
      if (family && j >= 2) age = 'child';
      else if (pur !== 0 && rng.next() < (pur === 2 ? 0.3 : 0.18)) age = 'older';
      if (j === 1 && n === 2 && (pur === 3 || pur === 2) && rng.next() < 0.6) sex = cast[people[g.m[0]].av].sex === 'f' ? 'm' : 'f';
      if (j > 0 && age !== 'child' && cast[people[g.m[0]].av].age === 'older' && rng.next() < 0.7) age = 'older';
      p.active = true; p.g = g.i; p.slot = j; p.av = pickAv(sex, age === 'adult' ? (pur === 0 ? 'adult' : 'any') : age); const a = cast[p.av].age; p.older = a === 'older';
      p.vdes = baseSpeed(PURPOSES[pur], a === 'child' ? 'child' : a === 'older' ? 'older' : 'adult', rng.normal()); speeds[j] = p.vdes;
      p.react = R_NONE; p.rt = 0; p.inc = -1; p.seat = -1; p.anim = ANIM.walk; p.speed = 0; p.vx = p.vz = 0; p.gy = 0; p.born = simT; p.acc = 0; p.uid = p.pub.uid = ++uidN;
      g.m[g.n++] = p.i; nPeople++;
    }
    if (!g.n) { g.active = false; return null; }
    g.v = groupSpeed(speeds, g.n);
    // place them: at a door (stepping out) or at the edge of the street, in formation
    const W = roads[ri].width / 2;
    if (doorI >= 0) { const d = doors[doorI]; g.mode = M_OUT; for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; place(p, d.x + (j % 2 ? 0.5 : -0.5) * Math.min(j, 1) * 0.6, d.z + Math.floor(j / 2) * 0.35, d.yaw); } }
    else for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; roadAt(ri, s - j * 0.4, side * (W - g.edgeIn - (j % 3) * pv('group_spacing')), RO); place(p, RO.x, RO.z, Math.atan2(RO.tx, RO.tz)); }
    nGroups++; st.spawned += g.n;
    const L = people[g.m[0]];
    if (!pickDest(g, ri, s, L.x, L.z)) { st.goneNoRoute++; despawnGroup(g); return null; }
    g.si = 0; g.s = g.spanA[0];
    return g;
  }
  const SPD = new Float64Array(GMAX);
  function place(p, x, z, yaw) { p.x = p.px = x; p.z = p.pz = z; p.hx = Infinity; groundY(p); p.py = p.y; p.yaw = p.pyaw = yaw; p.tx = x; p.tz = z; }
  function despawnGroup(g) {
    // someone the game holds stays until released (then goes)
    for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; if (p.held) { p.orphan = true; continue; } if (p.seat >= 0 && seatOcc[p.seat] === p.i) seatOcc[p.seat] = -1; p.active = false; p.seat = -1; nPeople--; st.despawned++; }
    g.active = false; g.n = 0; nGroups--;
  }

  // ---- population control: once a second, how many people should be around the player, and spawn/despawn ----
  const BINS = 24, binRho = new Float64Array(BINS), cand = new Int32Array(4096), candW = new Float64Array(4096);
  function census(px, pz) {
    const R = pv('crowd_radius'), K = envRef && envRef.outK !== undefined ? envRef.outK : 1; binRho.fill(0);   // K: rain keeps people in (js/game/systems/weather.js)
    for (let a = Math.floor((px - R) / PG); a <= Math.floor((px + R) / PG); a++) for (let c = Math.floor((pz - R) / PG); c <= Math.floor((pz + R) / PG); c++) {
      const L = pgrid.get(bkey(a, c)); if (!L) continue;
      for (let n = 0; n < L.length; n++) { const i = L[n], d = Math.hypot(spX[i] - px, spZ[i] - pz); if (d < R) binRho[Math.min(BINS - 1, Math.floor(d / R * BINS))] += rho(i); }
    }
    let tot = 0; for (let b = 0; b < BINS; b++) tot += binRho[b];
    if (tot <= CAP) { rEff = R; target = tot * K; return; }
    // more people expected than the cap: draw fewer of them, but never in a disc smaller than a street view (90 m)
    let acc = 0; for (let b = 0; b < BINS; b++) { if (acc + binRho[b] > CAP) { rEff = Math.max(90, R * (b + (CAP - acc) / binRho[b]) / BINS); break; } acc += binRho[b]; }
    target = CAP * K;
  }
  function spawnSome(env, init, maxGroups) {
    const px = env.player.x, pz = env.player.z, rMin = init ? 0 : Math.min(45, rEff * 0.5);
    let nc = 0, tw = 0;
    for (let a = Math.floor((px - rEff) / PG); a <= Math.floor((px + rEff) / PG); a++) for (let c = Math.floor((pz - rEff) / PG); c <= Math.floor((pz + rEff) / PG); c++) {
      const L = pgrid.get(bkey(a, c)); if (!L) continue;
      for (let n = 0; n < L.length && nc < cand.length; n++) { const i = L[n], d = Math.hypot(spX[i] - px, spZ[i] - pz); if (d < rEff && d >= rMin) { tw += rho(i); cand[nc] = i; candW[nc++] = tw; } }
    }
    if (!nc || tw <= 0) return;
    let made = 0;
    for (let tries = 0; tries < maxGroups * 4 && made < maxGroups && nPeople < Math.min(CAP, Math.round(target)); tries++) {
      const u = rng.next() * tw; let lo = 0, hi = nc - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (candW[m] < u) lo = m + 1; else hi = m; }
      const i = spTwin[cand[lo]] >= 0 ? spTwin[cand[lo]] : cand[lo], ri = spR[i], s = spS[i], side = rng.next() < 0.5 ? -1 : 1;
      // out of sight, unless stepping out of a door (a door 25 m or more away may be in view)
      let door = -1; if (!init && rng.next() < 0.5) { const di = nearestDoor(spX[i], spZ[i], 0, 20, false); if (di >= 0 && Math.hypot(doors[di].x - px, doors[di].z - pz) > 25) door = di; }
      if (!init && door < 0 && env.visible(spX[i], isl.height(spX[i], spZ[i]) + 1, spZ[i])) continue;
      const d0 = door >= 0 ? doors[door] : null;
      if (spawnGroup(d0 ? d0.ri : ri, d0 ? d0.s : s, d0 ? d0.side : side, door, init)) made++;
    }
  }

  // ---- per-step scratch ----
  const WALLS = new Int32Array(8), F = { fx: 0, fz: 0 }, HN = 1024, head = new Int32Array(HN), nextP = new Int32Array(CAP_MAX), hcell = (x, z) => ((Math.floor(x / 4) * 73856093) ^ (Math.floor(z / 4) * 19349663)) & (HN - 1);
  const incidents = []; for (let k = 0; k < 6; k++) incidents.push({ on: false, x: 0, z: 0, r: 0, sev: 0, kind: 0, t: 0, until: 0, watchers: 0 });

  // group target for member j: on the road ahead, in formation (abreast up to three, then behind), or single file at
  // the edge when a vehicle is coming
  function memberTarget(g, j, ri, s, dir, sideOff, p) {
    const sp = pv('group_spacing'), W = roads[ri].width / 2;
    let along = 0, lat;
    if (g.yielding || g.n === 1) { lat = sideOff; along = -j * 0.9; if (g.yielding) lat = Math.sign(sideOff || 1) * (W + 0.15); }
    else { const row = Math.floor(j / 3), col = j % 3, k = Math.min(g.n - row * 3, 3); lat = sideOff - Math.sign(sideOff || 1) * (col - (k - 1) / 2) * sp; along = -row * 0.9; }
    roadAt(ri, s + dir * (LOOKAHEAD + along), lat, RO); p.tx = RO.x; p.tz = RO.z; p.lat = lat; p.ri = ri;
  }
  // on a promenade: a place across the paving, from just inside the quay-side line (pOff 0) to near the kerb (pOff 1)
  const walkLat = (g, ri, s) => { const r = roads[ri]; roadAt(ri, s, 0, RO); const k = RO.k; return r.roomSide[k] * (-0.9 + g.pOff * (r.room[k] + 0.9)); };
  const sideOffset = (g, ri) => { if (roads[ri].room) return walkLat(g, ri, g.s); const W = roads[ri].width / 2, k = Math.min(g.n, 3); return g.side * Math.max(0, W - g.edgeIn - (g.yielding ? 0 : (k - 1) * pv('group_spacing') / 2)); };

  // the projected progress of the group's members along road ri (mean s)
  function memberS(g, ri) {
    let acc = 0; const P = roads[ri].pts, A = RS[ri];
    for (let j = 0; j < g.n; j++) {
      const p = people[g.m[j]]; let bk = 0, bd = Infinity;
      // search near the current progress only
      const k0 = Math.max(0, roadAt(ri, g.s, 0, RO).k - 6), k1 = Math.min(P.length - 2, RO.k + 6);
      let sBest = g.s;
      for (let k = k0; k <= k1; k++) { const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L2)), ex = p.x - a.x - dx * t, ez = p.z - a.z - dz * t, d = ex * ex + ez * ez; if (d < bd) { bd = d; bk = k; sBest = A[k] + (A[k + 1] - A[k]) * t; } }
      acc += sBest;
    }
    return acc / g.n;
  }

  // nearest vehicle threat to a point: time to arrival and lateral clearance
  const TH = { ttc: Infinity, lat: 0, v: -1, gap: Infinity, car: 1, parked: false };
  // (env.nMoving: the vehicles before it may move, those from it on are parked; without it all may move)
  function vehicleThreat(env, x, z, dir) {
    TH.ttc = Infinity; TH.v = -1; TH.gap = Infinity; TH.car = 1; TH.parked = false;
    const nm = env.nMoving === undefined ? env.nVehicles : Math.min(env.nMoving, env.nVehicles);
    for (let k = nm; k < env.nVehicles; k++) { const v = env.vehicles[k], rx = x - v.x, rz = z - v.z; if (Math.abs(rx) < 12 && Math.abs(rz) < 12 && rx * rx + rz * rz < 144) { TH.parked = true; break; } }
    for (let k = 0; k < nm; k++) {
      const v = env.vehicles[k], rx = x - v.x, rz = z - v.z;
      if (Math.abs(rx) > 60 || Math.abs(rz) > 60) continue;
      if (v.speed < 0.3) { if (rx * rx + rz * rz < 144) TH.parked = true; continue; }
      const along = rx * v.dx + rz * v.dz, lat = Math.abs(rx * -v.dz + rz * v.dx);
      if (along > -v.length / 2 && lat < v.width / 2 + 1.4) { const t = Math.max(0, along - v.length / 2) / v.speed; if (t < TH.ttc) { TH.ttc = t; TH.v = k; TH.lat = lat; } }
      const gp = gapOf(x, z, v); if (gp < TH.gap) { TH.gap = gp; TH.car = v.isCar === false ? 0 : 1; }
    }
    return TH;
  }

  function stepGroup(g, dt, env) {
    const L = people[g.m[0]];
    if (g.mode === M_SIT) return sitStep(g, dt);
    if (g.mode === M_PAUSE && g.spanR[g.si] >= 0) { const t0 = vehicleThreat(env, L.x, L.z, 1); if (t0.ttc < pv('yield_ttc') && Math.abs(L.lat) < roads[g.spanR[g.si]].width / 2 + 0.2) { g.mode = M_ROAD; g.t = 10; for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; p.anim = ANIM.walk; p.fdx = p.fdz = 0; } } }
    if (g.mode === M_PAUSE) {
      g.t -= dt; for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; p.tx = p.ax; p.tz = p.az; }
      if (g.t <= 0) { g.mode = M_ROAD; for (let j = 0; j < g.n; j++) people[g.m[j]].anim = ANIM.walk; }
      return;
    }
    if (g.mode === M_OUT) {
      const ri = g.spanR[0], so = sideOffset(g, ri);
      for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; roadAt(ri, g.spanA[0] + (j - (g.n - 1) / 2) * 0.7, so, RO); p.tx = RO.x; p.tz = RO.z; p.ri = ri; p.lat = so; }
      roadAt(ri, g.spanA[0], so, RO); if (Math.hypot(L.x - RO.x, L.z - RO.z) < 1.2) { g.mode = M_ROAD; g.s = g.spanA[0]; }
      return;
    }
    if (g.mode === M_IN) {
      const tgtX = g.doorTo >= 0 ? doors[g.doorTo].x : g.seatTo >= 0 ? seats[g.seatTo].x : L.x, tgtZ = g.doorTo >= 0 ? doors[g.doorTo].z : g.seatTo >= 0 ? seats[g.seatTo].z : L.z;
      if (g.seatTo >= 0) { if (startSit(g)) return; }
      for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; p.tx = tgtX; p.tz = tgtZ; }
      if (Math.hypot(L.x - tgtX, L.z - tgtZ) < 0.8) { st.goneIndoors++; despawnGroup(g); }   // in through the door
      return;
    }
    // on a road span
    const si = g.si, ri = g.spanR[si], a = g.spanA[si], b = g.spanB[si], dir = b >= a ? 1 : -1, W = roads[ri].width / 2;
    // vehicles: get to the edge (single file) when one will reach any of the group within yield_ttc
    let ttc = Infinity; for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; if (p.react === R_NONE) ttc = Math.min(ttc, vehicleThreat(env, p.x, p.z, dir).ttc); }
    const th = vehicleThreat(env, L.x, L.z, dir); th.ttc = Math.min(th.ttc, ttc);
    const inLane = Math.abs(L.lat) < W + 0.2;
    if (th.ttc < pv('yield_ttc') && inLane) { if (!g.yielding) st.yields++; g.yielding = true; g.yieldT = 1.5; } else if ((g.yieldT -= dt) <= 0) g.yielding = false;
    if (g.mode === M_KERB) {
      const so = g.side * (W - 0.35);
      for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; roadAt(ri, g.s - dir * j * 0.6, so, RO); p.tx = RO.x; p.tz = RO.z; p.lat = so; p.ri = ri; p.anim = ANIM.idle; }
      roadAt(ri, g.s, 0, RO);
      const t2 = vehicleThreat(env, RO.x, RO.z, dir);
      if (g.cross.decide(dt, t2.gap, t2.car, t2.parked, rng.next)) { g.mode = M_CROSS; st.crossings++; g.cross.reset(); for (let j = 0; j < g.n; j++) people[g.m[j]].anim = ANIM.walk; }
      return;
    }
    if (g.mode === M_CROSS) {
      const so = g.crossSide * Math.max(0, W - g.edgeIn);
      let doneN = 0;
      for (let j = 0; j < g.n; j++) { const p = people[g.m[j]], lat = so - g.crossSide * j * 0.15; roadAt(ri, g.s + dir * (0.6 + j * 0.3), lat, RO); p.tx = RO.x; p.tz = RO.z; p.lat = lat; p.ri = ri; if (Math.hypot(p.x - RO.x, p.z - RO.z) < 0.9) doneN++; }
      // a vehicle now close: hurry if past the middle, otherwise the group steps back (handled by yielding next step)
      g.hurry = th.ttc < 2.5 ? 1.35 : 1;
      if (doneN === g.n) { g.side = g.crossSide; g.mode = M_ROAD; g.hurry = 1; }
      return;
    }
    // walking along: advance the group's progress, never far ahead of its members
    const vg = g.v * (g.yielding && th.ttc < 1.5 ? 0.4 : 1);
    g.s += dir * vg * dt;
    const ms = memberS(g, ri); if (dir * (g.s - ms) > 1.0) g.s = ms + dir * 1.0;
    if (dir * (g.s - b) >= 0) {
      // end of this span
      if (si + 1 < g.ns) {
        const rn = g.spanR[si + 1];
        if (roads[rn].ped && !roads[ri].ped && roads[ri].width > 4) {
          roadAt(rn, g.spanA[si + 1], 0, RO); const wx = RO.x, wz = RO.z, ws = sideAt(ri, b, wx, wz);
          if (ws !== g.side) { g.crossSide = ws; g.mode = M_KERB; g.cross.reset(); return; }
        }
        g.si++; const r2 = g.spanR[g.si]; g.s = g.spanA[g.si];
        // which side of the new street the group is on now, and whether it wants the other side
        roadAt(r2, g.s, 0, RO); const nat = (L.x - RO.x) * -RO.tz + (L.z - RO.z) * RO.tx >= 0 ? 1 : -1;
        g.side = nat;
        let want = nat;
        if (g.si === g.ns - 1 && g.doorTo >= 0) want = doors[g.doorTo].side; else if (rng.next() < 0.15) want = -nat;
        if (want !== nat && roadLen(r2) > 12 && !roads[r2].ped) { g.crossSide = want; g.mode = M_KERB; g.s = g.spanA[g.si] + (g.spanB[g.si] >= g.spanA[g.si] ? 1 : -1) * Math.min(6, Math.abs(g.spanB[g.si] - g.spanA[g.si]) * 0.3); g.cross.reset(); }
        return;
      }
      // arrived at the end of the route
      if (g.doorTo >= 0 || g.seatTo >= 0) {
        const want = g.doorTo >= 0 ? doors[g.doorTo].side : g.side;
        if (want !== g.side && g.doorTo >= 0) { g.crossSide = want; g.mode = M_KERB; g.cross.reset(); return; }
        g.mode = M_IN; return;
      }
      // a point on the street: stroll back, pause, or go on somewhere else
      if (g.legs > 0) { g.legs--; const s0 = g.s; g.ns = 1; g.si = 0; g.spanR[0] = ri; g.spanA[0] = s0; g.spanB[0] = Math.max(0, Math.min(roadLen(ri), s0 - dir * (60 + rng.next() * 140))); return; }
      if (!pickDest(g, ri, g.s, L.x, L.z)) { g.far = true; return; }
      g.s = g.spanA[0];
      if (rng.next() < 0.3) startPause(g);
      return;
    }
    // now and then a group crosses to the other side mid-block (more often when strolling than when going somewhere)
    g.walked += vg * dt;
    if (g.walked > 40) { g.walked = 0; if (!g.yielding && !roads[ri].ped && Math.abs(b - g.s) > 15 && rng.next() < (g.purpose >= 2 ? 0.2 : 0.1)) { g.crossSide = -g.side; g.mode = M_KERB; g.cross.reset(); return; } }
    // occasional stops: a chat in a group, a look at a shop window or a phone call alone
    if (g.t > 0) g.t -= dt; else { g.t = 8 + rng.next() * 20; if (rng.next() < (g.purpose >= 2 ? 0.12 : 0.04) && !g.yielding) { startPause(g); return; } }
    const so = sideOffset(g, ri);
    for (let j = 0; j < g.n; j++) memberTarget(g, j, ri, g.s, dir, so, people[g.m[j]]);
  }
  function startPause(g) {
    g.mode = M_PAUSE; g.t = 4 + rng.next() * (g.n > 1 ? 16 : 10);
    for (let j = 0; j < g.n; j++) {
      const p = people[g.m[j]]; p.ax = p.x; p.az = p.z;
      p.anim = g.n > 1 ? (j === 0 || rng.next() < 0.3 ? ANIM.talk : ANIM.idle) : (rng.next() < 0.35 ? ANIM.phone : rng.next() < 0.6 ? ANIM.look : ANIM.idle);
      if (g.n > 1) { let mx = 0, mz = 0; for (let k = 0; k < g.n; k++) { mx += people[g.m[k]].x; mz += people[g.m[k]].z; } mx /= g.n; mz /= g.n; p.fdx = mx - p.x; p.fdz = mz - p.z; }
      else { p.fdx = 0; p.fdz = 0; }
    }
  }

  // ---- seats ----
  function startSit(g) {
    const k0 = g.seatTo; if (k0 < 0 || seatOcc[k0] !== -1) { g.seatTo = -1; return false; }
    const k1 = g.n === 2 ? partnerSeat(k0) : -1; if (g.n === 2 && k1 < 0) { g.seatTo = -1; return false; }
    const L = people[g.m[0]], s0 = seats[k0];
    if (Math.hypot(L.x - s0.x, L.z - s0.z) > 2.5) { for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; p.tx = s0.x + Math.sin(s0.yaw) * 0.6; p.tz = s0.z + Math.cos(s0.yaw) * 0.6; } return true; }
    g.mode = M_SIT; g.t = 60 * pv('sit_minutes') * (0.5 + rng.next());
    for (let j = 0; j < g.n; j++) {
      const p = people[g.m[j]], k = j === 0 ? k0 : k1, sq = seats[k]; seatOcc[k] = p.i; p.seat = k;
      p.seatX = sq.x; p.seatZ = sq.z; p.seatYaw = sq.yaw || 0; p.ax = sq.x + Math.sin(p.seatYaw) * 0.45; p.az = sq.z + Math.cos(p.seatYaw) * 0.45;
      p.anim = ANIM.sit_down; p.rt = SIT_DOWN; p.react = R_NONE;
    }
    return true;
  }
  function sitStep(g, dt) {
    g.t -= dt; let up = 0;
    for (let j = 0; j < g.n; j++) {
      const p = people[g.m[j]];
      if (p.anim === ANIM.sit_down) { p.rt -= dt; const f = 1 - Math.max(0, p.rt) / SIT_DOWN; p.tx = p.ax + (p.seatX - p.ax) * f; p.tz = p.az + (p.seatZ - p.az) * f; if (p.rt <= 0) p.anim = ANIM.sit; }
      else if (p.anim === ANIM.stand_up) { p.rt -= dt; const f = 1 - Math.max(0, p.rt) / STAND_UP; p.tx = p.seatX + (p.ax - p.seatX) * f; p.tz = p.seatZ + (p.az - p.seatZ) * f; if (p.rt <= 0) up++; }
      else {
        p.tx = p.seatX; p.tz = p.seatZ;
        if (g.t <= 0) { p.anim = ANIM.stand_up; p.rt = STAND_UP; }
        else if (rng.next() < dt / 12) p.anim = g.n > 1 ? (p.anim === ANIM.sit_talk ? ANIM.sit : ANIM.sit_talk) : (p.anim === ANIM.sit_phone ? ANIM.sit : rng.next() < 0.3 ? ANIM.sit_phone : ANIM.sit);
      }
    }
    if (up === g.n) {
      for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; if (p.seat >= 0 && seatOcc[p.seat] === p.i) seatOcc[p.seat] = -1; p.seat = -1; p.anim = ANIM.walk; }
      g.seatTo = -1; const L = people[g.m[0]], q = nearRoad(L.x, L.z);
      if (!q) { despawnGroup(g); return; }
      const ri = q.ri, s = q.s; g.mode = M_ROAD; g.side = sideAt(ri, s, L.x, L.z);
      if (!pickDest(g, ri, s, L.x, L.z)) { despawnGroup(g); return; }
      g.s = g.spanA[0];
    }
  }
  // seat people at the start (a share of seats taken by the hour), so cafés are not empty when the game begins
  function seatSome(env, init) {
    if (!seats.length) return;
    const px = env.player.x, pz = env.player.z, want = pv('cafe_seat_share') * seatDemand(env.clock, env.summer !== false);
    let near = 0, occ = 0;
    for (let k = 0; k < seats.length; k++) { if (Math.hypot(seats[k].x - px, seats[k].z - pz) > rEff) continue; near++; if (seatOcc[k] !== -1) occ++; }
    for (let tries = 0; tries < (init ? 60 : 4) && occ < want * near && occ < CAP * 0.3 && nPeople < CAP - 2; tries++) {
      const k = Math.floor(rng.next() * seats.length), sq = seats[k];
      if (seatOcc[k] !== -1 || Math.hypot(sq.x - px, sq.z - pz) > rEff) continue;
      if (!init && env.visible(sq.x, isl.height(sq.x, sq.z) + 1, sq.z)) continue;
      const q = nearRoad(sq.x, sq.z); if (!q || q.d > 15) continue;
      const g = spawnGroup(q.ri, q.s, sideAt(q.ri, q.s, sq.x, sq.z), -1, true); if (!g) break;
      if (g.n > 2) { despawnGroup(g); continue; }
      g.seatTo = k; g.doorTo = -1;
      for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; place(p, sq.x + Math.sin(sq.yaw || 0) * 0.6 + j * 0.3, sq.z + Math.cos(sq.yaw || 0) * 0.6, sq.yaw || 0); }
      if (startSit(g) && g.mode === M_SIT) { for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; p.anim = ANIM.sit; p.rt = 0; p.x = p.px = p.tx = p.seatX; p.z = p.pz = p.tz = p.seatZ; p.yaw = p.pyaw = p.seatYaw; } g.t *= rng.next(); occ += g.n; }
      else despawnGroup(g);
    }
  }

  // ---- incidents ----
  const delayFor = (sev) => drawReactionDelay(sev, rng), flightSpeed = () => drawFlightSpeed(rng);
  function alarm(x, z, radius, severity, kind = 'danger') {
    let id = 0; for (let k = 0; k < incidents.length; k++) if (!incidents[k].on) { id = k; break; }
    const inc = incidents[id];
    const k = kind === 'crash' ? 1 : kind === 'fight' ? 2 : 0, danger = k === 0 || severity >= 0.6;
    inc.on = true; inc.x = x; inc.z = z; inc.r = radius; inc.sev = severity; inc.kind = k; inc.t = simT; inc.until = simT + 60 * pv('conflict_min') * (k === 1 ? 0.6 : 1); inc.watchers = 0;
    st.alarms++;
    const want = pv('bystanders');
    // nearest first: the closest notice first and the onlookers are the ones nearby
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < CAP_MAX; i++) {
      const p = people[i]; if (!p.active || p.held || p.react === R_FLEE || p.react === R_WAIT || p.react === R_STAGGER) continue;
      const d = Math.hypot(p.x - x, p.z - z); if (d > radius || (pass === 0) !== (d < radius * 0.5)) continue;
      const felt = severity * (1 - 0.6 * d / radius);
      if (p.seat >= 0) { if (danger) standUp(p); else continue; }
      if (danger) { p.react = R_WAIT; p.rt = delayFor(felt); p.fleeV = flightSpeed() * (0.75 + 0.25 * felt); p.inc = id; p.anim = ANIM.look; }
      else if (inc.watchers < want) { inc.watchers++; p.react = R_WATCH; p.inc = id; const a = Math.atan2(p.z - z, p.x - x) + (rng.next() - 0.5) * 0.6, wd = pv('watch_dist') * (0.7 + rng.next() * 0.6); p.wx = x + Math.cos(a) * wd; p.wz = z + Math.sin(a) * wd; p.rt = inc.until - simT; }
      else { p.react = R_LOOK; p.inc = id; p.rt = 2 + rng.next() * 3; p.anim = ANIM.look; }
    }
  }
  function standUp(p) { if (p.seat >= 0 && seatOcc[p.seat] === p.i) seatOcc[p.seat] = -1; p.seat = -1; p.anim = ANIM.idle; const g = groups[p.g]; if (g && g.mode === M_SIT) { g.mode = M_ROAD; g.far = true; } }

  // ---- one person: desired velocity, social forces, walls, vehicles; then integrate and keep out of walls ----
  function stepPerson(p, dt, env, tdt) {
    const g = groups[p.g];
    let tx = p.tx, tz = p.tz, vdes = g.v * g.hurry, run = false;
    switch (p.react) {
      case R_LOOK: p.rt -= tdt; vdes = 0; tx = p.x; tz = p.z; if (p.rt <= 0) { p.react = R_NONE; p.anim = ANIM.walk; } break;
      case R_WATCH: { const inc = incidents[p.inc]; p.rt -= tdt; tx = p.wx; tz = p.wz; vdes = 1.0; if (Math.hypot(p.x - tx, p.z - tz) < 0.6) { vdes = 0; tx = p.x; tz = p.z; p.anim = p.rt % 9 < 3 ? ANIM.look : ANIM.idle; } else p.anim = ANIM.walk; p.fdx = inc.x - p.x; p.fdz = inc.z - p.z; if (p.rt <= 0 || !inc.on) { p.react = R_NONE; p.anim = ANIM.walk; g.far = true; } break; }
      case R_WAIT: { const inc = incidents[p.inc]; p.rt -= tdt; vdes = 0; tx = p.x; tz = p.z; p.fdx = inc.x - p.x; p.fdz = inc.z - p.z; if (p.rt <= 0) { p.react = R_FLEE; const dx = p.x - inc.x, dz = p.z - inc.z, l = Math.hypot(dx, dz) || 1; p.fdx = dx / l; p.fdz = dz / l; p.rt = 6 + rng.next() * 6; p.anim = ANIM.run; } break; }
      case R_FLEE: {
        const inc = incidents[p.inc]; p.rt -= tdt; run = true; vdes = p.fleeV;
        // away from the danger, along the street where there is one
        let ex = p.x - inc.x, ez = p.z - inc.z; const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l;
        const q = nearRoad(p.x, p.z); if (q && q.d < roads[q.ri].width / 2 + 3) { roadAt(q.ri, q.s, 0, RO); const d = RO.tx * ex + RO.tz * ez >= 0 ? 1 : -1; ex = ex * 0.3 + RO.tx * d * 0.7; ez = ez * 0.3 + RO.tz * d * 0.7; }
        tx = p.x + ex * 4; tz = p.z + ez * 4; p.anim = ANIM.run;
        if (p.rt <= 0 && l > inc.r + 10) { p.react = R_NONE; p.anim = ANIM.walk; g.far = true; }
        else if (p.rt <= -20) { p.react = R_NONE; p.anim = ANIM.walk; g.far = true; }
        break;
      }
      case R_STAGGER: p.rt -= tdt; vdes = 0.3; tx = p.x + p.fdx; tz = p.z + p.fdz; p.anim = ANIM.stagger; if (p.rt <= 0) { p.react = R_NONE; p.anim = ANIM.walk; } break;
      default: break;
    }
    const sitting = p.anim === ANIM.sit || p.anim === ANIM.sit_talk || p.anim === ANIM.sit_phone || p.anim === ANIM.sit_down || p.anim === ANIM.stand_up;
    // whatever they are doing: someone standing in a moving vehicle's path, about to be reached, steps out of it to
    // the side they are already on
    // and nobody near a coming vehicle's path walks toward it (a guard band either side) until it has passed
    let dodge = false, guard = false, gnx = 0, gnz = 0;
    if (!sitting) for (let k = 0, nm = env.nMoving === undefined ? env.nVehicles : Math.min(env.nMoving, env.nVehicles); k < nm; k++) {
      const v = env.vehicles[k]; if (v.speed < 0.8) continue; const rx = p.x - v.x, rz = p.z - v.z; if (Math.abs(rx) > 30 || Math.abs(rz) > 30) continue;
      const along = rx * v.dx + rz * v.dz, lat = rx * -v.dz + rz * v.dx;
      if (along < -v.length / 2 || along > v.speed * 3 + v.length / 2) continue;
      const sd = lat >= 0 ? 1 : -1, al = Math.abs(lat);
      if (al < v.width / 2 + 0.8 && along < v.speed * 2.5 + v.length / 2) { tx = p.x - v.dz * sd * 1.6 + v.dx * 0.2; tz = p.z + v.dx * sd * 1.6 + v.dz * 0.2; vdes = Math.max(vdes, 1.4); dodge = true; break; }
      if (al < v.width / 2 + 2.2) { guard = true; gnx = -v.dz * sd; gnz = v.dx * sd; }
    }
    p.dodge = dodge;
    if (sitting) { p.x = tx; p.z = tz; p.vx = p.vz = 0; p.speed = 0; const tyaw = p.seatYaw; p.yaw = tyaw; groundY(p); publish(p); return; }
    const paused = g.mode === M_PAUSE && p.react === R_NONE && !dodge, still = !dodge && (paused || g.mode === M_KERB && Math.hypot(p.x - tx, p.z - tz) < 0.4);
    // desired velocity: toward the target, slower when nearly there (members keep their place in the group)
    let dx = tx - p.x, dz = tz - p.z; const dl = Math.hypot(dx, dz);
    let ex = 0, ez = 0, v0 = 0;
    if (dl > 0.12 && !(paused && dl < 0.5)) {
      ex = dx / dl; ez = dz / dl;
      const k = dodge ? 1 : p.react === R_NONE && (g.mode === M_ROAD || g.mode === M_CROSS) ? Math.max(0.55, Math.min(1.3, dl / LOOKAHEAD)) : Math.min(1, dl / 0.6 + 0.3);
      v0 = Math.max(run ? vdes : 0, vdes * k);
      // uphill is slower (Fujiyama & Tyler stair trend, extrapolated to ramps)
      if (!run && v0 > 0) v0 *= gradeFactor(p.gx * ex + p.gz * ez, p.older);
    }
    if (guard && !dodge && v0 > 0) { const t = ex * gnx + ez * gnz; if (t < 0) { ex -= t * gnx; ez -= t * gnz; const l = Math.hypot(ex, ez); if (l < 0.35) v0 = 0; else { ex /= l; ez /= l; v0 *= l; } } }
    if (still) v0 = 0;
    const fex = v0 > 0 ? ex : (p.speed > 0.1 ? p.vx / p.speed : Math.sin(p.yaw)), fez = v0 > 0 ? ez : (p.speed > 0.1 ? p.vz / p.speed : Math.cos(p.yaw));
    F.fx = (v0 * ex - p.vx) / sf.tau; F.fz = (v0 * ez - p.vz) / sf.tau;
    // other people (spatial hash of 4 m cells)
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      let j = head[hcell(p.x + a * 4, p.z + c * 4)];
      while (j >= 0) { const q = people[j]; if (q !== p && q.active && Math.abs(q.x - p.x) < 6 && Math.abs(q.z - p.z) < 6) { if (q.g === p.g && p.react === R_NONE) { /* group mates: only the contact rule */ } else sf.ped(p.x, p.z, fex, fez, q.x, q.z, q.vx, q.vz, F); } j = nextP[j]; }
    }
    for (let k = 0; k < env.nLeads; k++) { const q = env.leads[k]; sf.ped(p.x, p.z, fex, fez, q.x, q.z, q.vx, q.vz, F); }
    // walls of the buildings and obstacles from the dressing
    const BL = bgrid.get(bkey(Math.floor(p.x / BG), Math.floor(p.z / BG)));
    const wk = g.yielding || dodge ? 0.3 : 1;   // letting a car by, people flatten themselves against the wall
    let nw = 0;   // walls close enough to need the hard rule after the move
    if (BL) for (let n = 0; n < BL.length; n++) { const i = BL[n]; const d = rectDist(p.x, p.z, BX[i], BZ[i], BC[i], BSn[i], BW[i], BD[i], RD); if (d < 2) { sf.wall(d, RD.nx, RD.nz, F, wk); if (d < 1 && nw < 8) WALLS[nw++] = i; } }
    const OL = obst.length ? ogrid.get(bkey(Math.floor(p.x / BG), Math.floor(p.z / BG))) : null;
    if (OL) for (let n = 0; n < OL.length; n++) { const o = obst[OL[n]]; if (o.box) rectDist(p.x, p.z, o.x, o.z, o.c, o.s, o.hw, o.hd, RD); else { const ddx = p.x - o.x, ddz = p.z - o.z, l = Math.hypot(ddx, ddz) || 1; RD.d = l - o.r; RD.nx = ddx / l; RD.nz = ddz / l; } if (RD.d < 2) sf.wall(RD.d, RD.nx, RD.nz, F, wk); }
    // vehicles: the body of a car pushes like a wall
    for (let k = 0; k < env.nVehicles; k++) {
      const v = env.vehicles[k]; if (Math.abs(v.x - p.x) > 8 || Math.abs(v.z - p.z) > 8) continue;
      rectDist(p.x, p.z, v.x, v.z, v.dx, -v.dz, v.length / 2, v.width / 2, RD); if (RD.d < 2) sf.wall(RD.d, RD.nx, RD.nz, F);
    }
    // integrate (speed capped at vmax times the desired speed)
    p.vx += F.fx * tdt; p.vz += F.fz * tdt;
    const vcap = sf.vmax * Math.max(v0, 0.4), sp = Math.hypot(p.vx, p.vz); if (sp > vcap) { p.vx *= vcap / sp; p.vz *= vcap / sp; }
    if (v0 === 0 && sp < 0.25) { p.vx *= 0.8; p.vz *= 0.8; }
    p.x += p.vx * dt; p.z += p.vz * dt;
    // hard rules: never inside a wall, an obstacle or a vehicle
    for (let n = 0; n < nw; n++) { const i = WALLS[n]; const d = rectDist(p.x, p.z, BX[i], BZ[i], BC[i], BSn[i], BW[i], BD[i], RD); if (d < RAD) { p.x += RD.nx * (RAD - d); p.z += RD.nz * (RAD - d); const vn = p.vx * RD.nx + p.vz * RD.nz; if (vn < 0) { p.vx -= vn * RD.nx; p.vz -= vn * RD.nz; } } }
    if (OL) for (let n = 0; n < OL.length; n++) { const o = obst[OL[n]]; if (o.box) rectDist(p.x, p.z, o.x, o.z, o.c, o.s, o.hw, o.hd, RD); else { const ddx = p.x - o.x, ddz = p.z - o.z, l = Math.hypot(ddx, ddz) || 1; RD.d = l - o.r; RD.nx = ddx / l; RD.nz = ddz / l; } if (RD.d < RAD) { p.x += RD.nx * (RAD - RD.d); p.z += RD.nz * (RAD - RD.d); } }
    for (let k = 0; k < env.nVehicles; k++) {
      const v = env.vehicles[k]; if (Math.abs(v.x - p.x) > 6 || Math.abs(v.z - p.z) > 6) continue;
      const d = rectDist(p.x, p.z, v.x, v.z, v.dx, -v.dz, v.length / 2, v.width / 2, RD);
      if (d < RAD) {
        // touched by a vehicle: pushed clear to the side and staggering; people around look (falls come with P4)
        const lat = RD.nx * -v.dz + RD.nz * v.dx >= 0 ? 1 : -1, push = RAD - d + 0.05;
        if (v.speed > 0.8) { p.x += -v.dz * lat * push + RD.nx * 0.02; p.z += v.dx * lat * push + RD.nz * 0.02; p.vx = -v.dz * lat * 1.2 + v.dx * v.speed * 0.3; p.vz = v.dx * lat * 1.2 + v.dz * v.speed * 0.3; if (p.react !== R_STAGGER) { st.carHits++; if (nHits < HMAX) { const h = hits[nHits++]; h.uid = p.uid; h.x = -v.dz * lat; h.z = v.dx * lat; h.speed = v.speed; } p.react = R_STAGGER; p.rt = 1.2; p.fdx = -v.dz * lat; p.fdz = v.dx * lat; if (v.speed > 3) alarm(p.x, p.z, 25, Math.min(0.5, v.speed / 20), 'crash'); } }
        else { p.x += RD.nx * push; p.z += RD.nz * push; }
      }
    }
    p.speed = Math.hypot(p.vx, p.vz);
    // facing: the walking direction, or toward what they look at or talk to when standing
    let fx = p.vx, fz = p.vz;
    if (p.speed < 0.3) { if (p.fdx || p.fdz) { fx = p.fdx; fz = p.fdz; } else { fx = Math.sin(p.yaw); fz = Math.cos(p.yaw); } }
    const want = Math.atan2(fx, fz); let dy = want - p.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    p.yaw += Math.max(-6 * dt, Math.min(6 * dt, dy));
    if (p.react === R_NONE && g.mode !== M_PAUSE && g.mode !== M_KERB) p.anim = p.speed > 0.25 ? (p.speed > 2.4 ? ANIM.run : ANIM.walk) : ANIM.idle;
    else if (p.react === R_FLEE) p.anim = p.speed > 1.6 ? ANIM.run : ANIM.walk;
    if (p.react === R_NONE && g.mode !== M_PAUSE) { p.fdx = 0; p.fdz = 0; }
    groundY(p); publish(p);
  }
  // the ground under a person: a local plane, sampled again every half metre (the island's height is a few
  // microseconds a call, too dear twice a person a step)
  const WY = { y: 0, gx: 0, gz: 0, d: 0 };
  // a 2 m grid of the dressing's surface heights in a band around the walkways other than steps (NaN: no deck there)
  const SG = 2; let sgX0 = 0, sgZ0 = 0, sgW = 0, sgH = 0, sgY = null;
  if (surfaceAt && NR > NRI) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; const near = new Set();
    for (let ri = NRI; ri < NR; ri++) { if (roads[ri].name === 'steps') continue; for (const q of roads[ri].pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) near.add(bkey(Math.floor(q.x / 12) + a, Math.floor(q.z / 12) + c)); } }
    if (x0 < x1) {
      sgX0 = Math.floor((x0 - 36) / SG) * SG; sgZ0 = Math.floor((z0 - 36) / SG) * SG; sgW = Math.ceil((x1 + 36 - sgX0) / SG) + 1; sgH = Math.ceil((z1 + 36 - sgZ0) / SG) + 1; sgY = new Float32Array(sgW * sgH).fill(NaN);
      for (let j = 0; j < sgH; j++) for (let i = 0; i < sgW; i++) { const x = sgX0 + i * SG, z = sgZ0 + j * SG; if (!near.has(bkey(Math.floor(x / 12), Math.floor(z / 12)))) continue; const y = surfaceAt(x, z); if (y !== null && y !== undefined && isFinite(y)) sgY[j * sgW + i] = y; }
    }
  }
  const deckY = (x, z) => {
    if (!sgY) return NaN;
    const fx = (x - sgX0) / SG, fz = (z - sgZ0) / SG, i = Math.floor(fx), j = Math.floor(fz); if (i < 0 || j < 0 || i >= sgW - 1 || j >= sgH - 1) return NaN;
    const u = fx - i, v = fz - j, a = sgY[j * sgW + i], b = sgY[j * sgW + i + 1], c = sgY[(j + 1) * sgW + i], d = sgY[(j + 1) * sgW + i + 1];
    if (a === a && b === b && c === c && d === d) return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    // at a deck's edge: the mean of the corners on it (NaN if none is)
    let sum = 0, n = 0; if (a === a) { sum += a; n++; } if (b === b) { sum += b; n++; } if (c === c) { sum += c; n++; } if (d === d) { sum += d; n++; }
    return n ? sum / n : NaN;
  };
  function walkY(ri, x, z) {
    const P = roads[ri].pts; let bd = Infinity;
    for (let k = 0; k + 1 < P.length; k++) { const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), ex = x - a.x - dx * t, ez = z - a.z - dz * t, d = ex * ex + ez * ez;
      if (d < bd) { bd = d; WY.y = a.y + (b.y - a.y) * t; const L = Math.sqrt(L2), sl = (b.y - a.y) / L; WY.gx = sl * dx / L; WY.gz = sl * dz / L; } }
    WY.d = Math.sqrt(bd); return WY;
  }
  function groundY(p) {
    const dx = p.x - p.hx, dz = p.z - p.hz;
    if (!(dx * dx + dz * dz < 0.25)) {
      p.hx = p.x; p.hz = p.z;
      // on a walkway's line: its own height (steps keep their treads); on the dressing's decks and paving: those;
      // elsewhere the ground
      p.onWalk = false; let y0 = NaN;
      if (p.ri >= NRI) { walkY(p.ri, p.x, p.z); if (WY.d < roads[p.ri].width / 2 + 0.6) { p.onWalk = true; y0 = WY.y; p.gx = WY.gx; p.gz = WY.gz; } }
      // a walkway laid over a deck (the ferry mole's ramp) whose line runs under the deck's surface: the deck wins
      if (p.onWalk && roads[p.ri].name !== 'steps') { const yd = deckY(p.x, p.z); if (yd > y0 + 0.05) { y0 = yd; const ya = deckY(p.x + 0.5, p.z), yb = deckY(p.x, p.z + 0.5); p.gx = ya === ya ? (ya - yd) * 2 : 0; p.gz = yb === yb ? (yb - yd) * 2 : 0; } }
      if (!p.onWalk) { const yd = deckY(p.x, p.z); if (yd === yd) { y0 = yd; const ya = deckY(p.x + 0.5, p.z), yb = deckY(p.x, p.z + 0.5); p.gx = ya === ya ? (ya - yd) * 2 : 0; p.gz = yb === yb ? (yb - yd) * 2 : 0; } }
      if (y0 !== y0) { y0 = isl.height(p.x, p.z); p.gx = (isl.height(p.x + 0.5, p.z) - y0) * 2; p.gz = (isl.height(p.x, p.z + 0.5) - y0) * 2; }
      p.hy = y0;
    }
    p.y = p.hy + p.gx * (p.x - p.hx) + p.gz * (p.z - p.hz) + p.gy;
  }
  function publish(p) {
    const ri = p.ri >= 0 ? p.ri : -1, W = ri >= 0 ? roads[ri].width / 2 : 0;
    p.inRoad = ri >= 0 && ri < NRI && (Math.abs(p.lat) < W - 0.6 || groups[p.g].mode === M_CROSS) && p.anim !== ANIM.sit;
    const o = p.pub; o.x = p.x; o.z = p.z; o.vx = p.vx; o.vz = p.vz; o.inRoad = p.inRoad; o.fx = Math.sin(p.yaw); o.fz = Math.cos(p.yaw);
  }

  // pairwise contacts: separate anyone overlapping (and count real contacts between people not in the same group)
  function resolveContacts() {
    for (let i = 0; i < CAP_MAX; i++) {
      const p = people[i]; if (!p.active || p.held) continue;
      for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
        let j = head[hcell(p.x + a * 4, p.z + c * 4)];
        while (j >= 0) {
          if (j > i) { const q = people[j]; if (q.active && !q.held) { const dx = q.x - p.x, dz = q.z - p.z, d2 = dx * dx + dz * dz, m = 2 * RAD; if (d2 < m * m && d2 > 1e-8) { const d = Math.sqrt(d2), o = (m - d) / 2; if (m - d > 0.06) st.contacts++; const sp = p.anim === ANIM.sit || p.anim === ANIM.sit_talk || p.anim === ANIM.sit_phone, sq = q.anim === ANIM.sit || q.anim === ANIM.sit_talk || q.anim === ANIM.sit_phone; const kp = sp ? 0 : sq ? 2 : 1, kq = sq ? 0 : sp ? 2 : 1; p.x -= dx / d * o * kp; p.z -= dz / d * o * kp; q.x += dx / d * o * kq; q.z += dz / d * o * kq; } } }
          j = nextP[j];
        }
      }
      for (let k = 0; k < envRef.nLeads; k++) { const q = envRef.leads[k], dx = p.x - q.x, dz = p.z - q.z, d2 = dx * dx + dz * dz, m = RAD + 0.28; if (d2 < m * m && d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (m - d); p.z += dz / d * (m - d); } }
    }
  }
  let envRef = null;
  // people a vehicle touched this step (the game makes them fall: ctx.fight.fall), and people the game holds
  const HMAX = 8, hits = Array.from({ length: HMAX }, () => ({ uid: 0, x: 0, z: 0, speed: 0 })); let nHits = 0;
  const HELD = { av: 0, x: 0, y: 0, z: 0, yaw: 0 };
  function hold(uid) {
    for (let i = 0; i < CAP_MAX; i++) {
      const p = people[i]; if (!p.active || p.uid !== uid || p.held) continue;
      if (p.seat >= 0) standUp(p);
      p.held = true; p.orphan = false; p.vx = p.vz = 0; p.speed = 0; p.react = R_NONE;
      HELD.av = p.av; HELD.x = p.x; HELD.y = p.y; HELD.z = p.z; HELD.yaw = p.yaw; return HELD;
    }
    return null;
  }
  function pause(uid, secs, fx = 0, fz = 0) {
    for (let i = 0; i < CAP_MAX; i++) {
      const p = people[i]; if (!p.active || p.held || p.uid !== uid) continue;
      if (p.react !== R_NONE && p.react !== R_LOOK) return false;
      if (p.seat >= 0) return true;   // seated: they stay where they are anyway
      p.react = R_LOOK; p.rt = secs; p.anim = ANIM.look; if (fx || fz) { p.fdx = fx; p.fdz = fz; } return true;
    }
    return false;
  }
  function release(uid, x, z, yaw) {
    for (let i = 0; i < CAP_MAX; i++) {
      const p = people[i]; if (!p.active || p.uid !== uid || !p.held) continue;
      p.held = false;
      if (p.orphan) { p.orphan = false; p.active = false; nPeople--; st.despawned++; return; }   // their group left meanwhile
      place(p, x, z, yaw); p.vx = p.vz = 0; p.react = R_NONE; p.anim = ANIM.walk; groups[p.g].far = true; publish(p); return;
    }
  }

  function step(dt, env) {
    envRef = env; simT += dt; steps++; nHits = 0;
    if (simT - hourT > 2 || first) { hourT = simT; setHour(env.clock, env.summer !== false); }
    for (let i = 0; i < CAP_MAX; i++) { const p = people[i]; if (!p.active) continue; p.px = p.x; p.pz = p.z; p.py = p.y; p.pyaw = p.yaw; }
    // census and spawning once a second (and filling the streets at the start)
    popT -= dt;
    if (first || popT <= 0) {
      popT = 1; census(env.player.x, env.player.z);
      if (first) { seatSome(env, true); spawnSome(env, true, 200); first = false; for (let i = 0; i < CAP_MAX; i++) { const p = people[i]; p.px = p.x; p.pz = p.z; p.py = p.y; p.pyaw = p.yaw; } }
      // after a teleport or a load the streets fill faster (still out of sight, or at doors)
      else { if (nPeople < target - 1) spawnSome(env, false, nPeople < target * 0.6 ? 8 : 2); seatSome(env, false); }
      // leave: groups out of range and out of sight, or lost
      for (let i = 0; i < CAP_MAX; i++) {
        const g = groups[i]; if (!g.active) continue; const L = people[g.m[0]], d = Math.hypot(L.x - env.player.x, L.z - env.player.z);
        const over = nPeople > target + 4 && d > rEff * 0.75;
        if ((d > rEff + 20 || over || g.far) && !env.visible(L.x, L.y + 1, L.z) && g.mode !== M_SIT) { if (d > rEff + 20) st.goneAway++; else if (over) st.goneOver++; else st.goneLost++; despawnGroup(g); continue; }
        if (g.far) { const q = nearRoad(L.x, L.z); if (q) { const ri = q.ri, s = q.s; g.mode = M_ROAD; g.yielding = false; g.side = sideAt(ri, s, L.x, L.z); if (pickDest(g, ri, s, L.x, L.z)) { g.s = g.spanA[0]; g.far = false; } } }
      }
      for (const inc of incidents) if (inc.on && simT > inc.until) inc.on = false;
    }
    // level of detail: the nearest FULL people every step, the rest every third step with three steps' time
    const px = env.player.x, pz = env.player.z;
    head.fill(-1);
    for (let i = 0; i < CAP_MAX; i++) { const p = people[i]; if (!p.active || p.held) continue; const h = hcell(p.x, p.z); nextP[i] = head[h]; head[h] = i; }
    let nearN = 0;
    for (let i = 0; i < CAP_MAX; i++) { const g = groups[i]; if (!g.active) continue; const L = people[g.m[0]], d = Math.hypot(L.x - px, L.z - pz); g.lodNear = d < 45 || nearN < FULL; if (g.lodNear) nearN += g.n; }
    for (let i = 0; i < CAP_MAX; i++) {
      const g = groups[i]; if (!g.active) continue;
      g.acc += dt;
      // groups near the player think every other step, far groups every third, and coast on their velocity between
      if ((steps + i) % (g.lodNear ? 2 : 3)) { for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; if (p.held) continue; p.x += p.vx * dt; p.z += p.vz * dt; groundY(p); publish(p); } continue; }
      const gdt = Math.min(0.1, g.acc); g.acc = 0;
      stepGroup(g, gdt, env); if (!g.active) continue;
      for (let j = 0; j < g.n; j++) { const p = people[g.m[j]]; if (!p.held) stepPerson(p, dt, env, gdt); }
    }
    resolveContacts();
  }

  function near(x, z, r, out) {
    out.length = 0; const r2 = r * r;
    for (let i = 0; i < CAP_MAX; i++) { const p = people[i]; if (!p.active || p.held) continue; const dx = p.x - x, dz = p.z - z; if (dx * dx + dz * dz <= r2) out.push(p.pub); }
    return out.length;
  }

  return {
    people, groups, step, alarm, near, setSeats, setObstacles, insideBuilding, nearRoad, hold, release, pause, hits,
    get nHits() { return nHits; },
    byUid(uid) { for (let i = 0; i < CAP_MAX; i++) { const p = people[i]; if (p.active && !p.held && p.uid === uid) return p.pub; } return null; },
    count: () => nPeople,
    get target() { return target; }, get radius() { return rEff; },
    stats() {
      let walking = 0, standing = 0, sitting = 0, crossing = 0, fleeing = 0, watching = 0;
      for (const p of people) { if (!p.active) continue; const g = groups[p.g]; if (p.react === R_FLEE || p.react === R_WAIT) fleeing++; else if (p.react === R_WATCH) watching++; else if (g.mode === M_SIT) sitting++; else if (g.mode === M_CROSS || g.mode === M_KERB) crossing++; else if (p.speed > 0.3) walking++; else standing++; }
      return { people: nPeople, groups: nGroups, target: +target.toFixed(1), radius: Math.round(rEff), walking, standing, sitting, crossing, fleeing, watching, ...st };
    },
    debug: { doors, edges, links: links.length, twins: spTwin.reduce((n, t) => n + (t >= 0 ? 1 : 0), 0), deckCells: sgY ? sgY.reduce((n, y) => n + (y === y ? 1 : 0), 0) : 0, nodes: NN, streetPoints: NSP, density: D, census: (x, z) => { census(x, z); return { target, rEff }; }, rho, spX, spZ },
  };
}
