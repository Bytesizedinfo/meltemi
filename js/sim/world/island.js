// Island terrain, roads and ground surfaces from the spec in data/island.js. Pure module (runs under Node).
//   const isl = buildIsland(ISLAND)
//   isl.height(x, z)  ground height in metres (roads graded in)
//   isl.surface(x, z) 'asphalt' | 'cobble' | 'earth' | 'sand' | 'rock'
//   isl.road(x, z)    nearest road within reach: { road, dist, y, t, tangent } or null
//   isl.roads         [{ id, name, width, surface, limit, pts: [{x, z, y, s}], length }]
import { fbm, makeRng } from '../rng.js';
import { buildOutlines, inJunction } from './junctions.js';

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// closest point of a road's centreline to (x, z): distance and the road's height there
export function projectOnRoad(r, x, z) {
  let best = { d: Infinity, y: 0 };
  for (let k = 0; k < r.pts.length - 1; k++) {
    const p = r.pts[k], q = r.pts[k + 1], dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L2)), d = Math.hypot(x - p.x - dx * t, z - p.z - dz * t);
    if (d < best.d) best = { d, y: p.y + (q.y - p.y) * t };
  }
  return best;
}
const wrapAng = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function buildIsland(spec) {
  const C = spec.coast, seedOff = (spec.seed % 97) * 3.1;

  // ---- coastline (polar) ----
  const baysAt = (th) => {
    // shores are mostly either cliff or gentle, so the noise is pushed through a narrow step (bimodal)
    const n = fbm(Math.cos(th) * 2.3 - seedOff, Math.sin(th) * 2.3 + seedOff, 3);
    let depth = 0, gentle = sstep((C.cliffShare ?? 0.3) * 0.28 + 0.36, (C.cliffShare ?? 0.3) * 0.28 + 0.42, n);
    for (const b of C.bays) { const d = wrapAng(th - b.theta) / b.width, w = Math.exp(-d * d * 2.2); depth += b.depth * w; gentle = b.gentle * w + gentle * (1 - w); }
    return { depth, gentle };
  };
  const radius = (th) => {
    const c = Math.cos(th), s = Math.sin(th), e = C.a * C.b / Math.sqrt((C.b * c) ** 2 + (C.a * s) ** 2);
    const wob = 1 + C.wobble * (fbm(Math.cos(th) * 1.7 + seedOff, Math.sin(th) * 1.7 + seedOff, 3) - 0.5) * 2;
    return e * wob - baysAt(th).depth;
  };
  // tabulate r(theta) for speed
  const NT = 2048, RT = new Float32Array(NT + 1), GT = new Float32Array(NT + 1), BT = new Float32Array(NT + 1);
  // BT: how much of a beach bay this stretch of coast is (sand only there; other gentle shores are earth and rock)
  const beachAt = (th) => { let w = 0; for (const b of C.bays) if (b.beach) { const d = wrapAng(th - b.theta) / b.width; w = Math.max(w, Math.exp(-d * d * 2.2)); } return w; };
  for (let i = 0; i <= NT; i++) { const th = -Math.PI + (2 * Math.PI * i) / NT; RT[i] = radius(th); GT[i] = baysAt(th).gentle; BT[i] = beachAt(th); }
  const tab = (T, th) => { const f = ((th + Math.PI) / (2 * Math.PI)) * NT, i = Math.max(0, Math.min(NT - 1, Math.floor(f))), u = f - i; return T[i] * (1 - u) + T[i + 1] * u; };
  // signed distance to the coast, positive inland (polar approximation, corrected for the coast's slope)
  const coastDist = (x, z) => {
    const rho = Math.hypot(x, z), th = Math.atan2(z, x), r = tab(RT, th);
    const dr = (tab(RT, th + 0.002) - tab(RT, th - 0.002)) / 0.004;
    return (r - rho) / Math.sqrt(1 + (dr / Math.max(r, 1)) ** 2);
  };

  // ---- natural ground (before roads) ----
  const natural = (x, z) => {
    const d = coastDist(x, z), th = Math.atan2(z, x), gentle = tab(GT, th);
    let H = spec.plateau;
    for (const h of spec.hills) { const q = ((x - h.x) ** 2 + (z - h.z) ** 2) / (h.r * h.r); H += h.h * (h.mesa ? Math.exp(-q * q * 1.2) : Math.exp(-q * 1.6)); }
    for (const n of spec.noise) H += n.amp * (fbm(x / n.scale + seedOff, z / n.scale - seedOff, 4) - 0.5) * 2;
    if (d <= 0) return Math.max(-30, -1.5 + d * (0.05 + 0.15 * (1 - gentle)));   // sea floor: shelving, steeper off cliffs
    const span = C.cliff + (C.gentleSpan - C.cliff) * gentle;
    const rise = sstep(0, span, d) * (1 - gentle) + Math.min(1, d / span) ** 1.4 * gentle;
    return 0.6 + (H - 0.6) * rise;
  };

  // ---- roads: resample, take natural heights, smooth, limit grade ----
  const prepRoad = (r) => {
    const pts = [];
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 4));
      for (let k = 0; k < n; k++) pts.push({ x: x0 + (x1 - x0) * k / n, z: z0 + (z1 - z0) * k / n });
    }
    const last = r.pts[r.pts.length - 1]; pts.push({ x: last[0], z: last[1] });
    // Chaikin-style smoothing of the plan line (two passes) so bends are drivable curves
    for (let pass = 0; pass < 10; pass++) for (let i = 1; i < pts.length - 1; i++) { pts[i].x = (pts[i - 1].x + 2 * pts[i].x + pts[i + 1].x) / 4; pts[i].z = (pts[i - 1].z + 2 * pts[i].z + pts[i + 1].z) / 4; }
    let s = 0; pts.forEach((p, i) => { if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); p.s = s; p.y = Math.max(r.minY ?? 0.8, natural(p.x, p.z)); });
    // smooth heights over about 48 m
    const ys = pts.map(p => p.y), W = 6;
    pts.forEach((p, i) => { let a = 0, n = 0; for (let k = -W; k <= W; k++) { const j = i + k; if (j >= 0 && j < pts.length) { a += ys[j]; n++; } } p.y = Math.max(r.minY ?? 0.8, a / n); });
    return { ...r, pts, length: s };
  };
  const mainRoads = spec.roads.map(prepRoad);
  const limitGrade = (P) => {
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < P.length; i++) if (!P[i].pinned) { const m = spec.maxGrade * (P[i].s - P[i - 1].s); P[i].y = Math.min(Math.max(P[i].y, P[i - 1].y - m), P[i - 1].y + m); }
      for (let i = P.length - 2; i >= 0; i--) if (!P[i].pinned) { const m = spec.maxGrade * (P[i + 1].s - P[i].s); P[i].y = Math.min(Math.max(P[i].y, P[i + 1].y - m), P[i + 1].y + m); }
    }
  };
  // Junctions between main roads, wherever one ends on another: level paved discs, so turning paths stay on the
  // surface. Main roads are finished in spec order: the first road through a junction sets its height, each member
  // road's points within the plateau are pinned to it, and grades are then limited around the pins.
  const junctions = [], PLATEAU = 14;
  mainRoads.forEach((r) => { for (const e of [r.pts[0], r.pts[r.pts.length - 1]]) {
    const others = mainRoads.filter((o) => o !== r && projectOnRoad(o, e.x, e.z).d < 6); if (!others.length) continue;
    const ids = [r.id, ...others.map((o) => o.id)], ex = junctions.find((j) => Math.hypot(j.x - e.x, j.z - e.z) < 8);
    if (ex) { for (const id of ids) if (!ex.members.includes(id)) ex.members.push(id); continue; }
    junctions.push({ x: e.x, z: e.z, y: null, gx: 0, gz: 0, r: Math.max(r.width, ...others.map((o) => o.width)) / 2 + 6, surface: 'asphalt', members: ids });
  } });
  mainRoads.forEach((r) => {
    const P = r.pts;
    for (const J of junctions) {
      if (!J.members.includes(r.id)) continue;
      const near = P.filter((p) => Math.hypot(p.x - J.x, p.z - J.z) < PLATEAU); if (!near.length) continue;
      if (J.y === null) J.y = near.reduce((a, p) => (Math.hypot(p.x - J.x, p.z - J.z) < Math.hypot(a.x - J.x, a.z - J.z) ? p : a)).y;
      for (const p of near) { p.y = J.y; p.pinned = true; }
    }
    limitGrade(P);
  });

  // ---- secondary streets: lanes branch off the main roads inside the settlement zones (fishbone), then off those
  // lanes (a second generation), curving gently and stopping short of the shore, of slopes over 16 % and of other
  // streets (14 m apart, so a row of houses fits between). Procida has 42 km of drivable road (research report).
  const laneRng = makeRng(spec.seed * 7 + 3), zones = spec.zones || [];
  let ZW = 0;   // weight of the zone zoneAt last returned
  const zoneAt = (x, z) => { let w = 0, best = null; for (let i = 0; i < zones.length; i++) { const Z = zones[i], dx = x - Z.x, dz = z - Z.z, d = Math.sqrt(dx * dx + dz * dz), v = d < Z.r * 0.75 ? 1 : d < Z.r ? 1 - (d - Z.r * 0.75) / (Z.r * 0.25) : 0; if (v > w) { w = v; best = Z; } } ZW = w; return best; };
  const OCC = 16, occ = new Map(), ok = (i, j) => i * 92821 + j;
  const occAdd = (x, z, id) => { const k = ok(Math.floor(x / OCC), Math.floor(z / OCC)); if (!occ.has(k)) occ.set(k, []); occ.get(k).push(x, z, id); };
  const occNear = (x, z, d, skip) => { const i0 = Math.floor((x - d) / OCC), i1 = Math.floor((x + d) / OCC), j0 = Math.floor((z - d) / OCC), j1 = Math.floor((z + d) / OCC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const L = occ.get(ok(i, j)); if (!L) continue; for (let n = 0; n < L.length; n += 3) if (L[n + 2] !== skip && Math.hypot(L[n] - x, L[n + 1] - z) < d) return true; } return false; };
  for (const r of mainRoads) for (const p of r.pts) occAdd(p.x, p.z, r.id);
  const PRE = ['Via', 'Vico', 'Traversa', 'Salita', 'Vicolo', 'Via'], NAMES = ['San Leonardo', 'dei Pescatori', 'Santa Margherita', 'delle Reti', 'San Rocco', 'del Carmine', 'Libertà', 'del Porto', 'Sant’Antonio', 'delle Vigne', 'dei Limoni', 'San Michele', 'Madonna della Grazia', 'del Pozzo', 'dei Gozzi', 'Scotti', 'Marina Piccola', 'del Monte', 'delle Ginestre', 'Solchiaro', 'San Giacomo', 'dei Fichi', 'della Chiesa', 'del Belvedere'];
  const lanes = [];
  const grow = (parents, minW, spacing, maxSteps) => {
    const born = [];
    for (const r of parents) {
      const starts = [];   // where lanes left this parent: a lane on the far side within 12 m starts at the same point (a crossroads)
      for (const side of [-1, 1]) {
        let s = 18 + laneRng.next() * 20;
        while (s < r.length - 18) {
          if (side > 0) { const near = starts.find((t) => Math.abs(t - s) < 12); if (near !== undefined) s = near; }
          const k = r.pts.findIndex(p => p.s >= s); if (k < 1) break;
          const p = r.pts[k], q = r.pts[k - 1], L = Math.hypot(p.x - q.x, p.z - q.z) || 1, Z = zoneAt(p.x, p.z), w = ZW;
          if (w < minW || junctions.some((J) => Math.hypot(J.x - p.x, J.z - p.z) < J.r + 10)) { s += 18; continue; }
          // the road's normal, (-tz, tx) times the side; the step direction is (sin ang, cos ang)
          let ang = Math.atan2(-(p.z - q.z) / L * side, (p.x - q.x) / L * side) + laneRng.range(-0.18, 0.18);
          let x = p.x, z = p.z, hPrev = natural(x, z); const pts = [[x, z]], id = `lane_${lanes.length + born.length}`;
          for (let step = 0; step < maxSteps; step++) {
            ang += laneRng.range(-0.07, 0.07);
            const nx = x + Math.sin(ang) * 6, nz = z + Math.cos(ang) * 6, h = natural(nx, nz);
            if (h < 2.2 || (zoneAt(nx, nz), ZW) < 0.12 || Math.abs(h - hPrev) > 6 * 0.16) break;
            if (occNear(nx, nz, 14, step < 4 ? r.id : null) || occNear(nx, nz, 14, null) && step >= 4) break;
            x = nx; z = nz; hPrev = h; pts.push([x, z]);
          }
          if (pts.length >= 7) {
            const old = Z && Z.kind === 'old', cob = old || laneRng.next() < 0.45;
            const lane = { id, name: `${laneRng.pick(PRE)} ${laneRng.pick(NAMES)}`, width: old ? 3.8 : 4.4, surface: cob ? 'cobble' : 'asphalt', limit: 30, pts, lane: true, parent: r.id };
            born.push(lane); starts.push(s); for (const [lx, lz] of pts) occAdd(lx, lz, id);
          }
          s += spacing[0] + laneRng.next() * (spacing[1] - spacing[0]);
        }
      }
    }
    return born;
  };
  // A lane leaves its finished parent at a junction that follows the parent's slope (a tilted disc, as on any
  // hillside street): the disc's height and gradient come from the parent's graded profile, the lane's points on
  // the disc are pinned to it, and the lane's own grade is limited from there. The disc covers both carriageways
  // plus 1.5 m corner fillets, as at a town-street corner.
  const attach = (lane, parent) => {
    const P = parent.pts, e = lane.pts[0];
    let k = 0, bd = Infinity; P.forEach((p, i) => { const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < bd) { bd = d; k = i; } });
    const a = P[Math.max(0, k - 2)], b = P[Math.min(P.length - 1, k + 2)], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, slope = (b.y - a.y) / Math.max(b.s - a.s, 1e-6);
    let J = junctions.find((j) => Math.hypot(j.x - e.x, j.z - e.z) < 1);
    if (!J) { J = { x: P[k].x, z: P[k].z, y: P[k].y, gx: slope * (b.x - a.x) / L, gz: slope * (b.z - a.z) / L, r: (parent.width + lane.width) / 2 + 1.5, surface: parent.surface, members: [parent.id] }; junctions.push(J); }
    J.members.push(lane.id);
    for (const p of lane.pts) if (Math.hypot(p.x - J.x, p.z - J.z) < J.r + 2) { p.y = J.y + J.gx * (p.x - J.x) + J.gz * (p.z - J.z); p.pinned = true; }
    limitGrade(lane.pts);
  };
  const byId = new Map(mainRoads.map((r) => [r.id, r]));
  const gen1 = grow(mainRoads, 0.4, [42, 70], 28).map(prepRoad); for (const l of gen1) { attach(l, byId.get(l.parent)); byId.set(l.id, l); } lanes.push(...gen1);
  const gen2 = grow(gen1, 0.55, [38, 60], 16).map(prepRoad); for (const l of gen2) { attach(l, byId.get(l.parent)); byId.set(l.id, l); } lanes.push(...gen2);
  const roads = [...mainRoads, ...lanes];
  // height of a junction's disc at (x, z): level for main junctions, tilted with the parent road for lane junctions
  const discY = (J, x, z) => J.y + J.gx * (x - J.x) + J.gz * (z - J.z);

  // ---- spatial index of road segments ----
  const CELL = 32, grid = new Map(), key = (i, j) => i * 100003 + j;
  roads.forEach((r, ri) => r.pts.forEach((p, k) => {
    if (k === r.pts.length - 1) return; const q = r.pts[k + 1], reach = r.width / 2 + 14;
    const i0 = Math.floor((Math.min(p.x, q.x) - reach) / CELL), i1 = Math.floor((Math.max(p.x, q.x) + reach) / CELL), j0 = Math.floor((Math.min(p.z, q.z) - reach) / CELL), j1 = Math.floor((Math.max(p.z, q.z) + reach) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(ri, k); }
  }));
  // the nearest carriageway (by distance beyond its edge) is written into RQ: no allocation on the hot paths
  const RQ = { r: null, k: 0, t: 0, d: 0, excess: Infinity };
  const roadQuery = (x, z) => {
    RQ.r = null; RQ.excess = Infinity;
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!list) return false;
    for (let n = 0; n < list.length; n += 2) {
      const r = roads[list[n]], k = list[n + 1], p = r.pts[k], q = r.pts[k + 1];
      const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L2));
      const ex = x - p.x - dx * t, ez = z - p.z - dz * t, d = Math.sqrt(ex * ex + ez * ez), excess = d - r.width / 2;
      if (excess < RQ.excess) { RQ.r = r; RQ.k = k; RQ.t = t; RQ.d = d; RQ.excess = excess; }
    }
    return RQ.r !== null;
  };
  const roadY = () => { const p = RQ.r.pts[RQ.k], q = RQ.r.pts[RQ.k + 1]; return p.y + (q.y - p.y) * RQ.t; };
  const road = (x, z) => {
    if (!roadQuery(x, z)) return null;
    const r = RQ.r, p = r.pts[RQ.k], q = r.pts[RQ.k + 1], t = RQ.t, dx = q.x - p.x, dz = q.z - p.z, L = Math.sqrt(dx * dx + dz * dz) || 1;
    return { road: r, dist: RQ.d, excess: RQ.excess, y: p.y + (q.y - p.y) * t, s: p.s + (q.s - p.s) * t, tangent: { x: dx / L, z: dz / L } };
  };

  // ---- final ground: natural terrain graded into roads (flat carriageway, 1 m shoulder, 12 m embankment) ----
  const JC = 64, jgrid = new Map();
  for (const J of junctions) { const R = J.r + 12; for (let i = Math.floor((J.x - R) / JC); i <= Math.floor((J.x + R) / JC); i++) for (let j = Math.floor((J.z - R) / JC); j <= Math.floor((J.z + R) / JC); j++) { const kk = key(i, j); if (!jgrid.has(kk)) jgrid.set(kk, []); jgrid.get(kk).push(J); } }
  let JD = 0;   // distance to the junction junctionAt last returned
  const junctionAt = (x, z) => {
    const list = jgrid.get(key(Math.floor(x / JC), Math.floor(z / JC))); if (!list) return null;
    let best = null, bd = 0;
    for (let i = 0; i < list.length; i++) { const J = list[i], dx = x - J.x, dz = z - J.z, d = Math.sqrt(dx * dx + dz * dz); if (d < J.r + 12 && (!best || d - J.r < bd - best.r)) { best = J; bd = d; } }
    JD = bd; return best;
  };
  const height = (x, z) => {
    const n = natural(x, z); let w = 0, y = n;
    if (roadQuery(x, z)) { w = 1 - sstep(1, 13, RQ.excess); y = roadY(); }
    const J = junctionAt(x, z);
    if (J) { const wj = 1 - sstep(J.r, J.r + 12, JD); if (wj > w) { w = wj; y = discY(J, x, z); } }
    return n + (y - n) * w;
  };
  // paved where streets meet: inside the junction's outline (js/sim/world/junctions.js: the arms' carriageways with
  // rounded inner corners), tested only inside its disc; where two discs overlap, the other junction's outline too
  const paved = (x, z) => {
    const J = junctionAt(x, z); if (!J || JD >= J.r) return null; if (inJunction(null, J, x, z)) return J.surface;
    const list = jgrid.get(key(Math.floor(x / JC), Math.floor(z / JC)));
    for (let i = 0; i < list.length; i++) { const K = list[i], dx = x - K.x, dz = z - K.z; if (K !== J && dx * dx + dz * dz < K.r * K.r && inJunction(null, K, x, z)) return K.surface; }
    return null;
  };
  // inside a dense settlement core the open ground is paved with volcanic stone slabs (lanes, yards, small squares)
  const coreW = (x, z) => { const Z = zoneAt(x, z), w = ZW; return Z && Z.infill && natural(x, z) > 1.2 ? Math.min(1, Math.max(0, (w - 0.5) / 0.1)) : 0; };
  const core = (x, z) => coreW(x, z) > 0.5;
  const surface = (x, z) => {
    if (roadQuery(x, z) && RQ.excess < 0.2) return RQ.r.surface;
    const pj = paved(x, z); if (pj) return pj;
    if (core(x, z)) return 'cobble';
    const h = height(x, z), th = Math.atan2(z, x), gentle = tab(GT, th);
    if (h < 2.5 && tab(BT, th) > 0.5 && coastDist(x, z) < 60) return 'sand';
    const sl = Math.hypot(height(x + 1, z) - height(x - 1, z), height(x, z + 1) - height(x, z - 1)) / 2;
    return sl > 0.8 ? 'rock' : 'earth';
  };
  // cheap surface lookup for wheels: road surface on a carriageway, sand on low gentle shores, otherwise earth
  const groundSurface = (x, z) => {
    if (roadQuery(x, z) && RQ.excess < 0.2) return RQ.r.surface;
    const pj = paved(x, z); if (pj) return pj;
    if (core(x, z)) return 'cobble';
    if (tab(BT, Math.atan2(z, x)) > 0.5 && coastDist(x, z) < 60 && natural(x, z) < 2.5) return 'sand';
    return 'earth';
  };
  const spawnRoad = roads.find(r => r.id === spec.spawn.road), si = Math.floor(spawnRoad.pts.length * spec.spawn.at);
  const sp = spawnRoad.pts[si], sq = spawnRoad.pts[si + 1];
  buildOutlines({ roads, junctions });   // each junction's paved outline, kept on it (J.outline)
  return { spec, roads, junctions, discY, core, coreW, natural, height, paved, surface, groundSurface, road, coastDist, spawn: { x: sp.x, z: sp.z, y: sp.y, yaw: Math.atan2(-(sq.z - sp.z), sq.x - sp.x) } };
}
