// Town layout: where the buildings stand. Pure module (runs under Node and in the render worker).
//   const town = buildTown(isl)          (about 2 s; the game loads the copy baked by tools/bake_town.mjs)
//   town.buildings: [{ id, x, z, yaw, w, d, y0, floor0, floors, gh, fh, height, color, shutter, shops, kind, hc, open, chunk }]
//     x, z centre; yaw turns the local frame (local +z is the facade's outward normal, toward the street);
//     w frontage along the street, d depth; y0 foot of the walls (sunk below the lowest corner); floor0 the ground
//     floor, level with the street at the front; height of the parapet top; hc the ground at the corners
//     (-w-d, +w-d, +w+d, -w+d in local u, v); open a bit per side that no neighbour hides (1 front, 2 right,
//     4 back, 8 left).
// Rules (research report, "Streets are 3-9 m wide and squares fit in 25 x 50 m"): Procida's median footprint is
// 5.0 x 8.1 m, its densest hectare holds 44 buildings at 74 % coverage, and facing buildings on car streets stand a
// median 6.5 m apart. Lots line both sides of every road; dense zones add back rows and infill. Nothing may overlap
// another building, a carriageway, a junction or the sea, or stand on a slope steeper than about 1 in 2.
import { makeRng } from '../rng.js';

export const CHUNK = 128;
const PASTEL = 9, SHUTTER = 7;

export function buildTown(isl) {
  const spec = isl.spec, rng = makeRng(spec.seed * 31 + 7), buildings = [];
  const zoneAt = (x, z) => {
    let best = null;
    for (const Z of spec.zones) { const d = Math.hypot(x - Z.x, z - Z.z), w = d < Z.r * 0.7 ? 1 : d < Z.r ? 1 - (d - Z.r * 0.7) / (Z.r * 0.3) : 0; if (w > 0 && (!best || w * Z.density > best.w * best.Z.density)) best = { Z, w }; }
    return best;
  };
  // spatial grid of footprints (as oriented rectangles) for overlap tests
  const GRID = 16, grid = new Map(), gk = (i, j) => i * 73856093 ^ j * 19349663;
  const corners = (b, pad = 0) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2 + pad, hd = b.d / 2 + pad;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [b.x + u * c + v * s, b.z - u * s + v * c]); };
  const axes = (b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [[c, -s], [s, c]]; };
  const overlap = (a, b, pad) => {   // separating axis test on two oriented rectangles
    const A = corners(a, pad), B = corners(b, 0);
    for (const [ax, az] of [...axes(a), ...axes(b)]) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, z] of A) { const p = x * ax + z * az; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
      for (const [x, z] of B) { const p = x * ax + z * az; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
      if (a1 <= b0 || b1 <= a0) return false;
    }
    return true;
  };
  const cellsOf = (b) => { const C = corners(b, 1), xs = C.map(c => c[0]), zs = C.map(c => c[1]), out = [];
    for (let i = Math.floor(Math.min(...xs) / GRID); i <= Math.floor(Math.max(...xs) / GRID); i++) for (let j = Math.floor(Math.min(...zs) / GRID); j <= Math.floor(Math.max(...zs) / GRID); j++) out.push(gk(i, j)); return out; };
  const clearOfRoads = (b) => {
    // every corner, edge midpoint and the centre must lie off every carriageway and junction (with a 0.25 m margin)
    const C = corners(b, 0), pts = [...C, [b.x, b.z]]; for (let k = 0; k < 4; k++) pts.push([(C[k][0] + C[(k + 1) % 4][0]) / 2, (C[k][1] + C[(k + 1) % 4][1]) / 2]);
    for (const [x, z] of pts) { const r = isl.road(x, z); if (r && r.excess < 0.25) return false; for (const J of isl.junctions) if (Math.hypot(x - J.x, z - J.z) < J.r + 0.5) return false; }
    // and the facade line must not cut across a road behind it (sample along the long axis too)
    return true;
  };
  const tryPlace = (b, gap) => {
    const C = corners(b, 0), hs = C.map(([x, z]) => isl.height(x, z)), lo = Math.min(...hs), hi = Math.max(...hs);
    if (C.some(([x, z]) => isl.natural(x, z) < 1.2) || isl.natural(b.x, b.z) < 1.2) return false;   // keep off the shore and the sea
    if (hi - lo > Math.max(b.w, b.d) * 0.5) return false;                                          // too steep
    if (!clearOfRoads(b)) return false;
    const cells = cellsOf(b), seen = new Set();
    for (const k of cells) for (const o of grid.get(k) || []) { if (seen.has(o)) continue; seen.add(o); if (overlap(b, o, gap)) return false; }
    b.y0 = lo - 0.35; b.slope = hi - lo; b.hc = hs; b.id = buildings.length;
    for (const k of cells) { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); }
    buildings.push(b); return true;
  };
  const dress = (b, Z, shed = false) => {
    const fl = shed ? [1, 1] : Z ? Z.floors : spec.rural.floors;
    b.floors = fl[0] + Math.floor(rng.next() * (fl[1] - fl[0] + 1));
    // the ground floor is level with the street at the front; uphill it is dug into the slope, downhill it stands on a plinth
    b.floor0 = Math.max(b.hc[2], b.hc[3]) + 0.12;
    b.gh = shed ? 2.7 : 3.4; b.fh = 3.0; b.height = b.floor0 + b.gh + (b.floors - 1) * b.fh + (shed ? 0.2 : 0.6);
    b.color = Math.floor(rng.next() * PASTEL); b.shutter = Math.floor(rng.next() * SHUTTER);
    b.shops = !shed && !!(Z && Z.shops && rng.next() < 0.55); b.kind = shed ? 'shed' : Z ? Z.kind : 'rural';
    b.chunk = [Math.floor(b.x / CHUNK), Math.floor(b.z / CHUNK)];
    return b;
  };
  // Footprints (m), frontage x depth. Procida's median building is 5.0 x 8.1 m (35 m2), yet its densest hectare holds
  // 44 buildings at 74 % cover, about 170 m2 each: the cores are big joined blocks, and the median is pulled down by
  // the small houses, annexes, boat stores and sheds that the map counts as buildings everywhere else.
  const SIZE = {
    core: () => [6.5 + rng.next() * 8, 10 + rng.next() * 6.5],
    house: () => [4 + rng.next() * 2.6, 6 + rng.next() * 3.2],
    shed: () => [2.4 + rng.next() * 1.8, 3 + rng.next() * 2.6],
  };
  const coreW = 0.5;   // zone weight above which a dense zone builds joined blocks
  const houses = [];

  // ---- 1. frontage lots along both sides of every road ----
  const fronts = [];
  for (const r of isl.roads) for (const side of [-1, 1]) {
    let s = 3 + rng.next() * 4;
    while (s < r.length - 3) {
      const k0 = r.pts.findIndex(p => p.s >= s); if (k0 < 1) break;
      const zone = zoneAt(r.pts[k0].x, r.pts[k0].z), Z = zone ? zone.Z : null, dense = !!(Z && Z.infill && zone.w > coreW);
      const [w, d] = dense ? SIZE.core() : SIZE.house();
      const k = r.pts.findIndex(p => p.s >= s + w / 2); if (k < 1) break;
      const p = r.pts[k], q = r.pts[k - 1], tx = p.x - q.x, tz = p.z - q.z, L = Math.hypot(tx, tz) || 1, nx = -tz / L * side, nz = tx / L * side;
      const density = zone ? Z.density * zone.w + spec.rural.density * (1 - zone.w) : spec.rural.density;
      const setback = Z ? Z.setback : spec.rural.setback, off = r.width / 2 + setback + d / 2;
      // local +z faces the street, i.e. points from the building back toward the road: (-nx, -nz)
      const yaw = Math.atan2(-nx, -nz);
      if (rng.next() < density) {
        // in a row, a lot that does not fit (a bend, a slope, a corner) is retried narrower and shallower
        for (let t = 0; t < (dense ? 3 : 1); t++) {
          const f = 1 - t * 0.18, df = 1 - t * 0.12, o2 = r.width / 2 + setback + d * df / 2;
          const b = { x: p.x + nx * o2, z: p.z + nz * o2, yaw, w: w * f, d: d * df, frontage: r.id };
          if (tryPlace(b, dense ? 0.05 : 3)) { dress(b, Z); (dense ? fronts : houses).push([b, Z]); break; }
        }
      }
      s += w + (dense ? rng.next() * 0.3 : zone && zone.w > 0.3 ? 1 + rng.next() * 6 : 2 + rng.next() * 18);
    }
  }
  // ---- 2. dense cores: back rows behind the frontage across 1.4-2.8 m alleys, joined into blocks ----
  for (const [f, Z] of fronts) {
    let prev = f;
    for (let row = 0; row < 3; row++) {
      if (row > 0 && rng.next() < 0.25) break;
      const [w2, d2] = SIZE.core(), alley = 1.4 + rng.next() * 1.4, sy = Math.sin(prev.yaw), cy = Math.cos(prev.yaw);
      let b = null;
      for (let t = 0; t < 2 && !b; t++) {
        const dd = d2 * (1 - t * 0.3), bk = prev.d / 2 + alley + dd / 2, c = { x: prev.x - sy * bk, z: prev.z - cy * bk, yaw: rng.next() < 0.5 ? prev.yaw : prev.yaw + Math.PI, w: Math.min(w2, prev.w * 1.2), d: dd };
        if (tryPlace(c, 0.05)) b = c;
      }
      if (!b) break;
      dress(b, Z); prev = { ...b, yaw: f.yaw };
    }
  }
  // ---- 3. infill: blocks squared to the nearest street in the gaps left inside the cores ----
  for (const Z of spec.zones) {
    if (!Z.infill) continue;
    const tries = Math.round(Math.PI * Z.r * Z.r / 60);
    for (let n = 0; n < tries; n++) {
      const a = rng.next() * Math.PI * 2, rr = Z.r * 0.85 * Math.sqrt(rng.next()), x = Z.x + Math.cos(a) * rr, z = Z.z + Math.sin(a) * rr;
      const zone = zoneAt(x, z); if (!zone || zone.Z !== Z || zone.w <= coreW) continue;
      const rd = isl.road(x, z); if (!rd || rd.excess > 45) continue;
      const yaw = Math.atan2(rd.tangent.x, rd.tangent.z) + (rng.next() < 0.5 ? 0 : Math.PI / 2) + (rng.next() < 0.5 ? 0 : Math.PI);
      for (let t = 0; t < 3; t++) {   // a large block first, then smaller ones if it does not fit
        const [w, d] = SIZE.core(), f = 1 - t * 0.25, b = { x, z, yaw, w: w * f, d: d * f };
        if (tryPlace(b, 0.6 + rng.next() * 1.2)) { dress(b, Z); break; }
      }
    }
  }
  // ---- 4. scattered country houses away from the roads ----
  for (let n = 0; n < 6000; n++) {
    const x = -1500 + rng.next() * 3000, z = -950 + rng.next() * 1900; if (isl.natural(x, z) < 4 || zoneAt(x, z)) continue;
    const rd = isl.road(x, z); if (rd && rd.excess < 40 && rng.next() < 0.6) continue;
    if (rng.next() > 0.12) continue;
    const [w, d] = SIZE.house(), b = { x, z, yaw: rng.next() * Math.PI * 2, w, d };
    if (tryPlace(b, 8)) { dress(b, null); houses.push([b, null]); }
  }
  // ---- 5. outbuildings: a store, garage or shed beside or behind about half the houses outside the cores ----
  for (const [h, Z] of houses) for (let k = 0; k < 2; k++) {
    const zw = zoneAt(h.x, h.z)?.w || 0;   // plots are roomier in the country than in the villages
    if (rng.next() > (k ? 0.3 : 0.85) * (1 - zw * 0.7)) break;
    const [w, d] = SIZE.shed(), c = Math.cos(h.yaw), sn = Math.sin(h.yaw);
    for (let t = 0; t < 3; t++) {   // behind the house, or to one side
      const [u, v] = rng.next() < 0.5 ? [(rng.next() - 0.5) * h.w, -(h.d / 2 + 1.2 + rng.next() * 2 + d / 2)] : [(rng.next() < 0.5 ? -1 : 1) * (h.w / 2 + 1 + rng.next() * 1.5 + w / 2), (rng.next() - 0.5) * (h.d - d)];
      const b = { x: h.x + u * c + v * sn, z: h.z - u * sn + v * c, yaw: h.yaw, w, d };
      if (tryPlace(b, 0.8)) { dress(b, Z, true); break; }
    }
  }
  // ---- 6. which sides are open: a side is a party wall when another building stands within a metre of it ----
  for (const b of buildings) {
    b.open = 0; const c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
    [[0, 1, b.w, b.d], [1, 0, b.d, b.w], [0, -1, b.w, b.d], [-1, 0, b.d, b.w]].forEach(([u, v, len, depth], k) => {
      const off = depth / 2 + 0.55, px = b.x + (u * c + v * sn) * off, pz = b.z + (-u * sn + v * c) * off;
      const probe = { x: px, z: pz, yaw: b.yaw, w: u ? 0.9 : len * 0.8, d: u ? len * 0.8 : 0.9 };
      let hidden = false;
      for (const kk of cellsOf(probe)) { for (const o of grid.get(kk) || []) if (o !== b && overlap(probe, o, 0)) { hidden = true; break; } if (hidden) break; }
      if (!hidden) b.open |= 1 << k;
    });
  }
  return { buildings, corners, overlap };
}

// Compact form for the baked copy (data/town.js): one array per building, numbers rounded to centimetres.
export const KINDS = ['harbour', 'town', 'old', 'village', 'rural', 'shed'];
const FIELDS = ['x', 'z', 'yaw', 'w', 'd', 'y0', 'floor0', 'floors', 'gh', 'fh', 'height', 'color', 'shutter', 'shops', 'kind', 'open', 'h0', 'h1', 'h2', 'h3'];
const r2 = (v) => Math.round(v * 100) / 100;
export function packTown(town) {
  return { v: 1, fields: FIELDS, rows: town.buildings.map((b) => [r2(b.x), r2(b.z), Math.round(b.yaw * 1e4) / 1e4, r2(b.w), r2(b.d), r2(b.y0), r2(b.floor0), b.floors, b.gh, b.fh, r2(b.height), b.color, b.shutter, b.shops ? 1 : 0, KINDS.indexOf(b.kind), b.open, ...b.hc.map(r2)]) };
}
export function unpackTown(T) {
  return T.rows.map((r, id) => ({ id, x: r[0], z: r[1], yaw: r[2], w: r[3], d: r[4], y0: r[5], floor0: r[6], floors: r[7], gh: r[8], fh: r[9], height: r[10], color: r[11], shutter: r[12], shops: !!r[13], kind: KINDS[r[14]], open: r[15], hc: [r[16], r[17], r[18], r[19]], chunk: [Math.floor(r[0] / CHUNK), Math.floor(r[1] / CHUNK)] }));
}
