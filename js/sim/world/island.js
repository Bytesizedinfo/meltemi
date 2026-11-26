// Island terrain, roads and ground surfaces from the spec in data/island.js. Pure module (runs under Node).
//   const isl = buildIsland(ISLAND)
//   isl.height(x, z)  ground height in metres (roads graded in)
//   isl.surface(x, z) 'asphalt' | 'cobble' | 'earth' | 'sand' | 'rock'
//   isl.road(x, z)    nearest road within reach: { road, dist, y, t, tangent } or null
//   isl.roads         [{ id, name, width, surface, limit, pts: [{x, z, y, s}], length }]
import { fbm } from '../rng.js';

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
  const roads = spec.roads.map((r) => {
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
  });
  // Junctions: wherever a road ends on another road. Each is a level, paved disc, so turning paths stay on the
  // surface. Roads are finished in spec order: the first road through a junction sets its height, and every road's
  // points within the junction's plateau are pinned to it; grades are then limited around the pins.
  const junctions = [], PLATEAU = 14;
  roads.forEach((r) => { for (const e of [r.pts[0], r.pts[r.pts.length - 1]]) {
    const others = roads.filter((o) => o !== r && projectOnRoad(o, e.x, e.z).d < 6); if (!others.length) continue;
    if (junctions.some((j) => Math.hypot(j.x - e.x, j.z - e.z) < 8)) continue;
    junctions.push({ x: e.x, z: e.z, y: null, r: Math.max(r.width, ...others.map((o) => o.width)) / 2 + 6, surface: 'asphalt' });
  } });
  roads.forEach((r) => {
    const P = r.pts;
    for (const J of junctions) {
      const near = P.filter((p) => Math.hypot(p.x - J.x, p.z - J.z) < PLATEAU); if (!near.length) continue;
      if (J.y === null) J.y = near.reduce((a, p) => (Math.hypot(p.x - J.x, p.z - J.z) < Math.hypot(a.x - J.x, a.z - J.z) ? p : a)).y;
      for (const p of near) { p.y = J.y; p.pinned = true; }
    }
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < P.length; i++) if (!P[i].pinned) { const m = spec.maxGrade * (P[i].s - P[i - 1].s); P[i].y = Math.min(Math.max(P[i].y, P[i - 1].y - m), P[i - 1].y + m); }
      for (let i = P.length - 2; i >= 0; i--) if (!P[i].pinned) { const m = spec.maxGrade * (P[i + 1].s - P[i].s); P[i].y = Math.min(Math.max(P[i].y, P[i + 1].y - m), P[i + 1].y + m); }
    }
  });

  // ---- spatial index of road segments ----
  const CELL = 32, grid = new Map(), key = (i, j) => i * 100003 + j;
  roads.forEach((r, ri) => r.pts.forEach((p, k) => {
    if (k === r.pts.length - 1) return; const q = r.pts[k + 1], reach = r.width / 2 + 14;
    const i0 = Math.floor((Math.min(p.x, q.x) - reach) / CELL), i1 = Math.floor((Math.max(p.x, q.x) + reach) / CELL), j0 = Math.floor((Math.min(p.z, q.z) - reach) / CELL), j1 = Math.floor((Math.max(p.z, q.z) + reach) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(ri, k); }
  }));
  const road = (x, z) => {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!list) return null;
    let best = null;
    for (let n = 0; n < list.length; n += 2) {
      const r = roads[list[n]], p = r.pts[list[n + 1]], q = r.pts[list[n + 1] + 1];
      const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L2));
      const px = p.x + dx * t, pz = p.z + dz * t, d = Math.hypot(x - px, z - pz);
      const excess = d - r.width / 2;           // compare by distance beyond the carriageway edge
      if (!best || excess < best.excess) { const L = Math.sqrt(L2); best = { road: r, dist: d, excess, y: p.y + (q.y - p.y) * t, s: p.s + (q.s - p.s) * t, tangent: { x: dx / L, z: dz / L } }; }
    }
    return best;
  };

  // ---- final ground: natural terrain graded into roads (flat carriageway, 1 m shoulder, 12 m embankment) ----
  const junctionAt = (x, z) => { for (const J of junctions) { const d = Math.hypot(x - J.x, z - J.z); if (d < J.r + 12) return { J, d }; } return null; };
  const height = (x, z) => {
    const n = natural(x, z), r = road(x, z), j = junctionAt(x, z);
    let w = 0, y = n;
    if (r) { w = 1 - sstep(1, 13, r.excess); y = r.y; }
    if (j) { const wj = 1 - sstep(j.J.r, j.J.r + 12, j.d); if (wj > w) { w = wj; y = j.J.y; } }
    return n + (y - n) * w;
  };
  const paved = (x, z) => { const j = junctionAt(x, z); return j && j.d < j.J.r ? j.J.surface : null; };
  const surface = (x, z) => {
    const r = road(x, z); if (r && r.excess < 0.2) return r.road.surface;
    const pj = paved(x, z); if (pj) return pj;
    const h = height(x, z), th = Math.atan2(z, x), gentle = tab(GT, th);
    if (h < 2.5 && tab(BT, th) > 0.5 && coastDist(x, z) < 60) return 'sand';
    const sl = Math.hypot(height(x + 1, z) - height(x - 1, z), height(x, z + 1) - height(x, z - 1)) / 2;
    return sl > 0.8 ? 'rock' : 'earth';
  };
  // cheap surface lookup for wheels: road surface on a carriageway, sand on low gentle shores, otherwise earth
  const groundSurface = (x, z) => {
    const r = road(x, z); if (r && r.excess < 0.2) return r.road.surface;
    const pj = paved(x, z); if (pj) return pj;
    if (tab(BT, Math.atan2(z, x)) > 0.5 && coastDist(x, z) < 60 && natural(x, z) < 2.5) return 'sand';
    return 'earth';
  };
  const spawnRoad = roads.find(r => r.id === spec.spawn.road), si = Math.floor(spawnRoad.pts.length * spec.spawn.at);
  const sp = spawnRoad.pts[si], sq = spawnRoad.pts[si + 1];
  return { spec, roads, junctions, natural, height, surface, groundSurface, road, coastDist, spawn: { x: sp.x, z: sp.z, y: sp.y, yaw: Math.atan2(-(sq.z - sp.z), sq.x - sp.x) } };
}
