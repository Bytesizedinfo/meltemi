// World tests: the generated island against Procida's measured statistics (research report, "Procida and Ponza
// define two buildable island recipes"), and the road network's grades and junctions.
import { register, S, C, pv } from '../sim/params.js';
import { buildIsland, projectOnRoad } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { within, rapier } from './util.js';
import { createTerrain } from '../phys/terrain.js';
import { createVehicleBody } from '../phys/vehicle_body.js';
import { supermini } from '../sim/vehicle/specs.js';
import { Vehicle } from '../sim/vehicle/vehicle.js';
import { Driver, lanePath, cornerSpeed } from '../sim/driver.js';
import { dayOfYear, utcOffset, sunTimes, noonElevation, islandSun } from '../sim/sun.js';
import { buildTown, packTown } from '../sim/world/town.js';
import { TOWN as BAKED } from '../../data/town.js';
import { asleepShare, litWindowShare } from '../sim/daily.js';
import { createBuildingColliders } from '../phys/buildings.js';
import { createWalker } from '../game/foot.js';
import { chunkFlora, footprintIndex, SPECIES } from '../sim/world/flora.js';
import { unpackTown } from '../sim/world/town.js';
import { placeLamps, lampLevel } from '../sim/world/lamps.js';
import { save as saveGame, load as loadGame, SAVE_VERSION } from '../game/save.js';

register({
  wiki_procida: { t: 'Wikipedia (it): Isola di Procida (area 4.26 km2, highest point 91 m)', u: 'https://it.wikipedia.org/wiki/Isola_di_Procida' },
  srtm_procida: { t: 'Research report: Procida terrain statistics derived from SRTM 30 m on a 100 m grid (opentopodata)', u: 'https://www.opentopodata.org/datasets/srtm/' },
  dm6792: { t: 'Italian road design standard DM 6792/2001 (tables could not be read; grade limit is an estimate)', u: 'https://www.mit.gov.it/normativa/decreto-ministeriale-numero-6792-del-05112001' },
}, {
  procida_area: S(4.26, 'km2', 'wiki_procida', ''),
  procida_top: S(91, 'm', 'wiki_procida', 'highest point'),
  procida_bands: S([19, 22, 49, 10], '% of land', 'srtm_procida', 'elevation bands 0-10, 10-25, 25-50, 50-100 m'),
  procida_slope: S([5.6, 15.7], 'deg', 'srtm_procida', 'median and 90th-percentile slope, 200 m baseline'),
  procida_coast20: S(23, '% of coastal cells', 'srtm_procida', 'coastal cells at least 20 m high'),
  road_max_grade: C(0.12, '', 'dm6792', 'ESTIMATE: design limit for island roads; the standard\'s tables were not read', [0.08, 0.16]),
});

register({
  osm_procida_town: { t: 'Research report: Procida building and street measures derived from OpenStreetMap via Overpass (about 1 m error)', u: 'https://www.openstreetmap.org/' },
}, {
  procida_footprint: S([5.0, 8.1], 'm', 'osm_procida_town', 'median building footprint, short side x long side'),
  procida_dense_ha: S([44, 74], 'buildings, % coverage', 'osm_procida_town', 'densest one-hectare cell'),
  procida_street_gap: S([3.2, 6.5, 9.1], 'm', 'osm_procida_town', 'gap between facing buildings on car streets: 10th percentile, median, 75th percentile'),
});

let ISL = null, TOWN = null;
const island = () => ISL || (ISL = buildIsland(ISLAND));
const town = () => TOWN || (TOWN = buildTown(island()));

function landStats(isl, step) {
  const out = [];
  for (let x = -2000; x <= 2000; x += step) for (let z = -1400; z <= 1400; z += step) out.push({ x, z, h: isl.natural(x, z) });
  return out;
}

const TEST_LOOP = ISLAND.testLoop;

// Drive the bot round the loop on streamed terrain and collect what happened.
async function driveLoop() {
  const R = await rapier(), isl = island(), world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60;
  const terrain = createTerrain(R, world, isl, 1), path = lanePath(isl, TEST_LOOP, true), p0 = path.pts[0], p1 = path.pts[3];
  terrain.update(p0.x, p0.z, 99);
  const spec = supermini(), yaw = Math.atan2(-(p1.z - p0.z), p1.x - p0.x);
  const body = createVehicleBody(R, world, spec, { x: p0.x, y: isl.height(p0.x, p0.z) + spec.cgHeight + 0.05, z: p0.z }, yaw, (x, z) => isl.groundSurface(x, z));
  const car = new Vehicle(spec, body), drv = new Driver(path);
  const out = { maxDev: 0, maxOver: 0, maxLatG: 0, minUp: 1, t: 0, dist: 0, maxBuilt: 0, offRoad: 0, steps: 0, length: path.length, maxKmh: 0, fell: false };
  car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; for (let i = 0; i < 90; i++) { car.step(1 / 60); world.step(); }
  let prev = body.rb.translation(), latEma = 0;
  for (let i = 0; i < 60 * 600 && drv.laps < 1; i++) {
    const p = body.rb.translation(), q = body.rb.rotation(), v = body.rb.linvel();
    const hx = 1 - 2 * (q.y * q.y + q.z * q.z), hz = 2 * (q.x * q.z - q.w * q.y), hl = Math.hypot(hx, hz) || 1, sp = Math.hypot(v.x, v.z);
    car.input = drv.control({ x: p.x, z: p.z, hx: hx / hl, hz: hz / hl, v: sp, wheelbase: spec.wheelbase, maxSteer: car.maxSteer(Math.abs(car.vf)) });
    out.maxBuilt = Math.max(out.maxBuilt, terrain.update(p.x, p.z, 1));
    car.step(1 / 60); world.step();
    const upY = 1 - 2 * (q.x * q.x + q.z * q.z), w = body.rb.angvel(), at = path.pts[drv.i];
    out.maxDev = Math.max(out.maxDev, drv.dev); out.maxOver = Math.max(out.maxOver, sp - at.limit); latEma += (Math.abs(w.y) * sp / pv('g') - latEma) * 0.1; out.maxLatG = Math.max(out.maxLatG, latEma);   // 0.17 s average: ignores single-frame bumps
    out.minUp = Math.min(out.minUp, upY); out.maxKmh = Math.max(out.maxKmh, sp * 3.6);
    if (isl.groundSurface(p.x, p.z) === 'earth') out.offRoad++;
    out.dist += Math.hypot(p.x - prev.x, p.z - prev.z); prev = { x: p.x, y: p.y, z: p.z }; out.t += 1 / 60; out.steps++;
    if (p.y < isl.height(p.x, p.z) - 3) { out.fell = true; break; }
  }
  out.laps = drv.laps; world.free();
  return out;
}
let LOOP = null;
const loopRun = () => LOOP || (LOOP = driveLoop());

export const TESTS_WORLD = [
  {
    name: 'island_area_and_top', tag: 'S', covers: ['procida_area', 'procida_top'],
    run() {
      const isl = island(), step = 10; let land = 0, top = -1e9;
      for (let x = -2000; x <= 2000; x += step) for (let z = -1400; z <= 1400; z += step) { const h = isl.natural(x, z); if (h > 0) land++; if (h > top) top = h; }
      const area = land * step * step / 1e6;
      return { pass: within(area, pv('procida_area') * 0.85, pv('procida_area') * 1.15) && within(top, pv('procida_top') - 10, pv('procida_top') + 10), info: { areaKm2: +area.toFixed(2), topM: +top.toFixed(1) } };
    },
  },
  {
    name: 'island_elevation_bands', tag: 'S', covers: ['procida_bands'],
    run() {
      const pts = landStats(island(), 25).filter(p => p.h > 0), edges = [0, 10, 25, 50, 100], share = [0, 0, 0, 0];
      for (const p of pts) for (let i = 0; i < 4; i++) if (p.h >= edges[i] && p.h < edges[i + 1]) share[i]++;
      const pct = share.map(n => +(100 * n / pts.length).toFixed(1)), ref = pv('procida_bands');
      return { pass: pct.every((v, i) => Math.abs(v - ref[i]) <= 9), info: { percent: pct, procida: ref, tolerance: '9 points' } };
    },
  },
  {
    name: 'island_slopes', tag: 'S', covers: ['procida_slope'],
    run() {
      // like the SRTM source, the sea reads as 0 m (SRTM has no bathymetry)
      const isl = island(), sl = [], h = (x, z) => Math.max(0, isl.natural(x, z));
      for (let x = -2000; x <= 2000; x += 100) for (let z = -1400; z <= 1400; z += 100) {
        if (isl.natural(x, z) <= 0) continue;
        const gx = (h(x + 100, z) - h(x - 100, z)) / 200, gz = (h(x, z + 100) - h(x, z - 100)) / 200;
        sl.push(Math.atan(Math.hypot(gx, gz)) * 180 / Math.PI);
      }
      sl.sort((a, b) => a - b); const med = sl[Math.floor(sl.length / 2)], p90 = sl[Math.floor(sl.length * 0.9)], [rm, r90] = pv('procida_slope');
      return { pass: within(med, rm * 0.6, rm * 1.5) && within(p90, r90 * 0.7, r90 * 1.3), info: { medianDeg: +med.toFixed(1), p90Deg: +p90.toFixed(1), procida: [rm, r90] } };
    },
  },
  {
    name: 'island_coastal_heights', tag: 'S', covers: ['procida_coast20'],
    run() {
      const isl = island(), step = 100, land = (x, z) => isl.natural(x, z) > 0; let coastal = 0, high = 0;
      for (let x = -2000; x <= 2000; x += step) for (let z = -1400; z <= 1400; z += step) {
        if (!land(x, z)) continue;
        if (!land(x + step, z) || !land(x - step, z) || !land(x, z + step) || !land(x, z - step)) { coastal++; if (isl.natural(x, z) >= 20) high++; }
      }
      const pct = 100 * high / coastal;
      return { pass: within(pct, pv('procida_coast20') - 10, pv('procida_coast20') + 10), info: { percentAtLeast20m: +pct.toFixed(1), procida: pv('procida_coast20'), coastalCells: coastal } };
    },
  },
  {
    name: 'roads_grade_and_junctions', tag: 'F', covers: ['road_max_grade'],
    run() {
      const isl = island(), maxG = pv('road_max_grade'); let worst = 0, worstRoad = '', steps = [];
      for (const r of isl.roads) for (let i = 1; i < r.pts.length; i++) { const p = r.pts[i - 1], q = r.pts[i], g = Math.abs(q.y - p.y) / Math.max(q.s - p.s, 1e-6); if (g > worst) { worst = g; worstRoad = r.id; } }
      // junction continuity: each road end that lies on another road must match its height
      for (const r of isl.roads) for (const e of [r.pts[0], r.pts[r.pts.length - 1]]) for (const o of isl.roads) {
        if (o === r) continue; const h = projectOnRoad(o, e.x, e.z); if (h.d < 6 && Math.abs(h.y - e.y) > 0.1) steps.push([r.id, o.id, +(h.y - e.y).toFixed(2)]);
      }
      // the whole network is connected
      const ids = isl.roads.map(r => r.id), adj = new Map(ids.map(i => [i, new Set()]));
      for (const a of isl.roads) for (const b of isl.roads) if (a !== b && a.pts.some(p => b.pts.some(q => Math.hypot(p.x - q.x, p.z - q.z) < 6))) adj.get(a.id).add(b.id);
      const seen = new Set([ids[0]]), stack = [ids[0]]; while (stack.length) for (const n of adj.get(stack.pop())) if (!seen.has(n)) { seen.add(n); stack.push(n); }
      return { pass: worst <= maxG + 0.005 && steps.length === 0 && seen.size === ids.length, info: { worstGrade: +worst.toFixed(3), worstRoad, junctionSteps: steps.slice(0, 4), connected: `${seen.size}/${ids.length}`, totalKm: +(isl.roads.reduce((a, r) => a + r.length, 0) / 1000).toFixed(2) } };
    },
  },
  {
    name: 'town_footprints', tag: 'S', covers: ['procida_footprint'],
    run() {
      const B = town().buildings, sh = B.map(b => Math.min(b.w, b.d)).sort((a, b) => a - b), lg = B.map(b => Math.max(b.w, b.d)).sort((a, b) => a - b);
      const ms = sh[sh.length >> 1], ml = lg[lg.length >> 1], [rs, rl] = pv('procida_footprint');
      return { pass: B.length > 400 && Math.abs(ms - rs) / rs < 0.25 && Math.abs(ml - rl) / rl < 0.25, info: { buildings: B.length, medianShort: +ms.toFixed(2), medianLong: +ml.toFixed(2), procida: [rs, rl] } };
    },
  },
  {
    name: 'town_densest_hectare', tag: 'S', covers: ['procida_dense_ha'],
    run() {
      // slide a 100 m square in 20 m steps; count buildings by centre and estimate coverage by sampling footprints
      const T = town(), B = T.buildings; let best = { n: 0 };
      for (let x = -1500; x < 1500; x += 20) for (let z = -1000; z < 1000; z += 20) {
        const inside = B.filter(b => b.x >= x && b.x < x + 100 && b.z >= z && b.z < z + 100); if (inside.length > best.n) best = { n: inside.length, x, z, inside };
      }
      let cov = 0, N = 0; const near = B.filter(b => Math.abs(b.x - (best.x + 50)) < 70 && Math.abs(b.z - (best.z + 50)) < 70);
      const inRect = (b, px, pz) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = px - b.x, dz = pz - b.z, u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) <= b.w / 2 && Math.abs(v) <= b.d / 2; };
      for (let x = best.x; x < best.x + 100; x += 2) for (let z = best.z; z < best.z + 100; z += 2) { N++; if (near.some(b => inRect(b, x + 1, z + 1))) cov++; }
      const pct = 100 * cov / N, [rn, rc] = pv('procida_dense_ha');
      return { pass: best.n >= rn * 0.6 && best.n <= rn * 1.35 && pct >= rc * 0.6 && pct <= rc * 1.15, info: { buildings: best.n, coveragePct: +pct.toFixed(1), procida: [rn, rc], at: [best.x, best.z] } };
    },
  },
  {
    name: 'town_no_overlaps', tag: 'F', covers: [],
    run() {
      // no two footprints overlap; no footprint touches a carriageway, a junction or the sea
      const isl = island(), T = town(), B = T.buildings; let pairs = 0, onRoad = 0, wet = 0;
      for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < 20 && T.overlap(a, b, 0)) pairs++; }
      for (const b of B) { for (const [x, z] of T.corners(b, 0)) { const r = isl.road(x, z); if (r && r.excess < 0) onRoad++; if (isl.natural(x, z) <= 0) wet++; } }
      return { pass: pairs === 0 && onRoad === 0 && wet === 0, info: { overlappingPairs: pairs, cornersOnRoads: onRoad, cornersInSea: wet } };
    },
  },
  {
    name: 'town_street_gap', tag: 'S', covers: ['procida_street_gap'],
    run() {
      // in the dense zones, walk the car streets; where buildings face each other within 15 m, measure the gap
      const isl = island(), T = town(), B = T.buildings, gaps = [];
      const firstHit = (x, z, nx, nz) => { for (let t = 0; t < 15; t += 0.25) { const px = x + nx * t, pz = z + nz * t; for (const b of B) { if (Math.abs(b.x - px) > 10 || Math.abs(b.z - pz) > 10) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = px - b.x, dz = pz - b.z; if (Math.abs(dx * c - dz * s) <= b.w / 2 && Math.abs(dx * s + dz * c) <= b.d / 2) return t; } } return null; };
      for (const r of isl.roads) for (let i = 2; i < r.pts.length - 2; i += 1) {
        const p = r.pts[i], q = r.pts[i + 1], L = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L;
        if (!ISLAND.zones.some(Z => Math.hypot(p.x - Z.x, p.z - Z.z) < Z.r * 0.7 && Z.density > 0.8)) continue;
        const a = firstHit(p.x, p.z, nx, nz), b = firstHit(p.x, p.z, -nx, -nz); if (a !== null && b !== null) gaps.push(a + b);
      }
      gaps.sort((x, y) => x - y); const g = (f) => gaps[Math.floor(f * (gaps.length - 1))], [r10, rm, r75] = pv('procida_street_gap');
      return { pass: gaps.length > 30 && g(0.5) >= rm * 0.75 && g(0.5) <= rm * 1.35, info: { samples: gaps.length, p10: +g(0.1).toFixed(1), median: +g(0.5).toFixed(1), p75: +g(0.75).toFixed(1), procida: [r10, rm, r75] } };
    },
  },
  {
    name: 'sun_naples_solstices', tag: 'S', covers: ['naples_jun_sun', 'naples_dec_sun'],
    run() {
      // NOAA equations at Naples (40.85 N, 14.27 E) against timeanddate's published times for both 2026 solstices
      const lat = 40.85, lon = 14.27, out = [];
      let ok = true;
      for (const [m, d, id] of [[6, 21, 'naples_jun_sun'], [12, 21, 'naples_dec_sun']]) {
        const doy = dayOfYear(2026, m, d), tz = utcOffset(2026, m, d), { rise, set } = sunTimes(doy, lat, lon, tz), noon = noonElevation(doy, lat, lon, tz), [r0, s0, n0] = pv(id);
        out.push({ date: `2026-${m}-${d}`, tz, rise: +rise.toFixed(1), riseRef: r0, set: +set.toFixed(1), setRef: s0, noonDeg: +noon.toFixed(2), noonRef: n0 });
        if (Math.abs(rise - r0) > 2 || Math.abs(set - s0) > 2 || Math.abs(noon - n0) > 0.3) ok = false;
      }
      return { pass: ok, info: { minutesAndDegrees: out, tolerance: '2 min, 0.3 deg' } };
    },
  },
  {
    name: 'sun_direction_frame', tag: 'V', covers: ['island_lat', 'island_lon'],
    run() {
      // morning sun is in the east (+x), noon sun in the south (+z), evening sun in the west (-x)
      const m = islandSun(2026, 6, 21, 8 * 60), n = islandSun(2026, 6, 21, 13 * 60 + 20), e = islandSun(2026, 6, 21, 19 * 60);
      const ok = m.dir.x > 0.5 && n.dir.z > 0 && Math.abs(n.dir.x) < 0.15 && e.dir.x < -0.5 && n.elevation > 70;
      return { pass: ok, info: { morning: [m.dir.x, m.dir.z].map(v => +v.toFixed(2)), noon: [n.dir.x, n.dir.z, +n.elevation.toFixed(1)].map(v => +(+v).toFixed(2)), evening: [e.dir.x, e.dir.z].map(v => +v.toFixed(2)) } };
    },
  },
  {
    name: 'roads_on_land_and_quay_level', tag: 'F', covers: [],
    run() {
      // no road point is out at sea, and the harbour front round the bay is a level quay
      const isl = island(), wet = [];
      for (const r of isl.roads) { const n = r.pts.filter(p => isl.natural(p.x, p.z) <= 0.2).length; if (n) wet.push([r.id, n]); }
      const quay = isl.roads.find(r => r.id === 'via_marina').pts.filter(p => p.x > 40), ys = quay.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys);
      return { pass: wet.length === 0 && hi - lo < 0.3 && lo >= 1.5 && hi <= 3, info: { roadsWithPointsInSea: wet, quayPoints: quay.length, quayHeight: [+lo.toFixed(2), +hi.toFixed(2)] } };
    },
  },
  {
    name: 'driver_corner_speeds', tag: 'S', covers: ['drv_k_curve', 'drv_alat_cap'],
    run() {
      // research report, derived from the FHWA law: 23 km/h on a 10 m radius, 32 on 20, 50 on 50, 68 on 100, 81 on 200
      const ref = [[10, 23], [20, 32], [50, 50], [100, 68], [200, 81]], got = ref.map(([R]) => +(cornerSpeed(R) * 3.6).toFixed(1));
      return { pass: ref.every(([, v], i) => Math.abs(got[i] - v) <= 1), info: { radiusM: ref.map(r => r[0]), kmh: got, expected: ref.map(r => r[1]) } };
    },
  },
  {
    name: 'drive_loop_completes', tag: 'F', covers: ['drv_lookahead_t', 'junction_turn_radius'],
    async run() {
      // the bot laps the 3.1 km test loop on streamed terrain: upright, never off the carriageway, and within 2 m of
      // its lane line (it cuts junction corners by up to that much, as drivers do)
      const o = await loopRun();
      return { pass: o.laps === 1 && !o.fell && o.maxDev < 2.0 && o.minUp > 0.9 && o.offRoad === 0 && o.maxBuilt <= 1,
        info: { laps: o.laps, minutes: +(o.t / 60).toFixed(2), km: +(o.dist / 1000).toFixed(2), loopKm: +(o.length / 1000).toFixed(2), maxLaneErrorM: +o.maxDev.toFixed(2), minUpright: +o.minUp.toFixed(3), stepsOffRoad: o.offRoad, fell: o.fell } };
    },
  },
  {
    name: 'drive_loop_behaviour', tag: 'S', covers: ['drv_decel'],
    async run() {
      // the same lap: never more than 3 km/h over the limit, cornering within the 0.4 g preference (small overshoot allowed)
      const o = await loopRun(), avg = o.dist / o.t * 3.6;
      return { pass: o.maxOver * 3.6 < 3 && o.maxLatG < pv('drv_alat_cap') * 1.2 && within(avg, 25, 50), info: { maxOverLimitKmh: +(o.maxOver * 3.6).toFixed(1), maxLateralG: +o.maxLatG.toFixed(2), averageKmh: +avg.toFixed(1), topKmh: +o.maxKmh.toFixed(1) } };
    },
  },
  {
    name: 'roads_graded_into_terrain', tag: 'F', covers: [],
    run() {
      // on every carriageway the ground equals the road profile, and the car's surface lookup reads the road surface
      const isl = island(); let worst = 0, wrongSurface = 0, n = 0;
      for (const r of isl.roads) for (let i = 0; i < r.pts.length; i += 5) { const p = r.pts[i], g = isl.height(p.x, p.z); worst = Math.max(worst, Math.abs(g - p.y));
        if (isl.junctions.some(J => Math.hypot(J.x - p.x, J.z - p.z) < J.r + 8)) continue;   // at junctions the wider road's surface rightly wins
        if (isl.surface(p.x, p.z) !== r.surface) wrongSurface++; n++; }
      return { pass: worst < 0.05 && wrongSurface <= n * 0.03, info: { worstGap: +worst.toFixed(3), wrongSurface, samples: n } };
    },
  },
  {
    name: 'town_bake_current', tag: 'F', covers: [],
    run() {
      // the copy the game loads (data/town.js) must match what the generator makes now: run tools/bake_town.mjs
      const fresh = packTown(town()).rows, baked = BAKED.rows; let diff = 0;
      for (let i = 0; i < Math.max(fresh.length, baked.length); i++) if (JSON.stringify(fresh[i]) !== JSON.stringify(baked[i])) diff++;
      return { pass: diff === 0, info: { fresh: fresh.length, baked: baked.length, differingRows: diff, fix: diff ? 'node tools/bake_town.mjs' : undefined } };
    },
  },
  {
    name: 'daily_sleep_and_lights', tag: 'S', covers: ['it_asleep_by_hour', 'night_sleep_hold', 'lit_per_awake'],
    run() {
      // the survey's hourly shares come back exactly at the sampled hours; between 00:00 and the hold hour the night
      // share holds; lit windows follow the share awake
      const T = pv('it_asleep_by_hour'), exact = T.every(([h, v]) => Math.abs(asleepShare(h * 60) * 100 - v) < 1e-6);
      const hold = Math.abs(asleepShare(pv('night_sleep_hold') * 60 - 30) * 100 - T[0][1]) < 1e-6;
      const lit = [21, 23.5, 2].map((h) => +litWindowShare(h * 60).toFixed(3)), order = lit[0] > lit[1] && lit[1] > lit[2];
      const match = Math.abs(litWindowShare(20 * 60) - pv('lit_per_awake') * (1 - 0.051)) < 1e-9;
      return { pass: exact && hold && order && match, info: { exactAtSurveyHours: exact, nightHold: hold, litShareAt21_2330_02: lit } };
    },
  },
  {
    name: 'buildings_stop_cars', tag: 'F', covers: [],
    async run() {
      // drive straight at a building on flat ground: the chassis must stop at the wall, the wheels must not climb it
      // (their rays look for the ground only) and the car must stay on its wheels
      const R = await rapier(), world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60;
      const ground = world.createRigidBody(R.RigidBodyDesc.fixed()); world.createCollider(R.ColliderDesc.cuboid(150, 0.5, 150).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
      const b = { x: 0, z: 0, yaw: 0.35, w: 10, d: 8, y0: -0.35, height: 9.5, chunk: [0, 0] }, walls = createBuildingColliders(R, world, [b], 1); walls.update(0, 0);
      const spec = supermini(), body = createVehicleBody(R, world, spec, { x: -45, y: spec.cgHeight + 0.05, z: 0.5 }, 0, () => 'asphalt'), car = new Vehicle(spec, body);
      car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; for (let i = 0; i < 60; i++) { car.step(1 / 60); world.step(); }
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw); let inside = false, maxY = 0, minUp = 1, impactKmh = 0, prevV = 0;
      car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
      for (let i = 0; i < 60 * 10; i++) {
        car.step(1 / 60); world.step();
        const p = body.rb.translation(), q = body.rb.rotation(), v = body.rb.linvel(), dx = p.x - b.x, dz = p.z - b.z, u = dx * c - dz * s, w = dx * s + dz * c;
        if (Math.abs(u) < b.w / 2 - 0.2 && Math.abs(w) < b.d / 2 - 0.2) inside = true;
        maxY = Math.max(maxY, p.y); minUp = Math.min(minUp, 1 - 2 * (q.x * q.x + q.z * q.z));
        const sp = Math.hypot(v.x, v.z); if (prevV - sp > 3) impactKmh = Math.max(impactKmh, prevV * 3.6); prevV = sp;
      }
      const end = body.rb.translation(); world.free();
      return { pass: !inside && impactKmh > 20 && maxY < spec.cgHeight + 1.0 && minUp > 0.5, info: { impactKmh: +impactKmh.toFixed(1), stoppedAtX: +end.x.toFixed(2), wentInside: inside, maxCgHeight: +maxY.toFixed(2), minUpright: +minUp.toFixed(2) } };
    },
  },
  {
    name: 'foot_walk_run_kerb_wall', tag: 'S', covers: ['walk_speed_m', 'walk_speed_f', 'run_speed'],
    async run() {
      // on flat ground: a woman walks east over a 15 cm kerb into a building; a man runs alongside. Speeds are measured
      // over the 3 s after they reach pace; the walker must step onto the kerb and stop at the wall
      const R = await rapier(), world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60;
      const ground = world.createRigidBody(R.RigidBodyDesc.fixed());
      world.createCollider(R.ColliderDesc.cuboid(200, 0.5, 200).setTranslation(0, -0.5, 0), ground);
      world.createCollider(R.ColliderDesc.cuboid(4, 0.075, 3).setTranslation(12, 0.075, 0), ground);   // kerb, x 8..16
      const walls = createBuildingColliders(R, world, [{ x: 34, z: 0, yaw: 0, w: 12, d: 10, y0: -0.35, height: 9, chunk: [0, 0] }], 1); walls.update(0, 0);   // face at x = 28
      const f = createWalker(R, world, { x: 0, y: 0, z: 0, sex: 'f' }), m = createWalker(R, world, { x: 0, y: 0, z: 30, sex: 'm' });
      const fin = { fx: 1, fz: 0, run: false }, min = { fx: 1, fz: 0, run: true };
      let fx2 = 0, fx5 = 0, mx2 = 0, mx5 = 0, onKerb = null;
      for (let i = 1; i <= 60 * 30; i++) {
        f.step(1 / 60, fin); m.step(1 / 60, min); world.step();
        const t = i / 60, pf = f.feet(), pm = m.feet();
        if (i === 120) { fx2 = pf.x; mx2 = pm.x; } if (i === 300) { fx5 = pf.x; mx5 = pm.x; }
        if (onKerb === null && pf.x > 11 && pf.x < 13) onKerb = pf.y;
      }
      const vf = (fx5 - fx2) / 3, vm = (mx5 - mx2) / 3, end = f.feet(); world.free();
      const pass = Math.abs(vf - pv('walk_speed_f')) < 0.03 * pv('walk_speed_f') && Math.abs(vm - pv('run_speed')) < 0.03 * pv('run_speed') && onKerb !== null && Math.abs(onKerb - 0.15) < 0.05 && end.x < 28 - 0.2 && end.x > 26.8;
      return { pass, info: { walkMs: +vf.toFixed(3), walkRef: pv('walk_speed_f'), runMs: +vm.toFixed(3), runRef: pv('run_speed'), feetOnKerbM: onKerb === null ? null : +onKerb.toFixed(3), stoppedAtX: +end.x.toFixed(2), wallFaceX: 28, maleWalkRef: pv('walk_speed_m') } };
    },
  },
  {
    name: 'flora_placement', tag: 'S', covers: ['maquis_h', 'pinea_h', 'pinea_crown', 'halepensis_h', 'olive_h', 'olive_per_ha', 'lemon_per_ha', 'vine_per_ha', 'spurge_h', 'oleander_h', 'grove_lemon_spacing', 'grove_olive_spacing'],
    run() {
      // a band of chunks across the island: every plant inside its species' sourced height range, none on a
      // carriageway, in a building or in the sea; groves planted at densities inside the sourced ranges
      const isl = island(), blocked = footprintIndex(unpackTown(BAKED)), H = { maquis: 'maquis_h', pinea: 'pinea_h', halepensis: 'halepensis_h', olive: 'olive_h', spurge: 'spurge_h', oleander: 'oleander_h' };
      const count = {}, bad = { height: 0, road: 0, building: 0, sea: 0 }; let n = 0;
      for (let i = -12; i <= 11; i += 2) for (let j = -8; j <= 7; j += 3) for (const p of chunkFlora(isl, blocked, i, j)) {
        const sp = SPECIES[p.k]; count[sp] = (count[sp] || 0) + 1; n++;
        if (H[sp]) { const [lo, hi] = pv(H[sp]); if (p.h < lo - 1e-6 || p.h > hi + 1e-6) bad.height++; }
        if (sp === 'pinea' && 2 * p.r < pv('pinea_crown') - 1e-6) bad.height++;
        const r = isl.road(p.x, p.z); if (r && r.excess < 0.3) bad.road++;
        if (blocked(p.x, p.z, 0)) bad.building++;
        if (isl.natural(p.x, p.z) < 1.5) bad.sea++;
      }
      const lemonHa = 10000 / pv('grove_lemon_spacing') ** 2, oliveHa = 10000 / pv('grove_olive_spacing') ** 2, vineHa = 10000 / (2.5 * 2);
      const [l0, l1] = pv('lemon_per_ha'), [o0, o1] = pv('olive_per_ha');
      const pass = n > 2000 && Object.values(bad).every((v) => v === 0) && lemonHa >= l0 && lemonHa <= l1 && oliveHa >= o0 && oliveHa <= o1 && vineHa >= pv('vine_per_ha') && Object.keys(count).length >= 6;
      return { pass, info: { plants: n, bySpecies: count, problems: bad, lemonsPerHa: Math.round(lemonHa), olivesPerHa: Math.round(oliveHa), vinesPerHa: vineHa } };
    },
  },
  {
    name: 'lamps_layout', tag: 'S', covers: ['lux_p', 'lamp_cct', 'lamp_spacing_ratio', 'lamp_dim', 'lamp_dim_after', 'pole_h', 'bracket_h'],
    run() {
      // lamps stand only in the settlements, never on a junction, at least 3.7 x their height apart along a street;
      // brightness classes P1 (harbour front), P2 (main streets), P4 (lanes); output cut by 30 % from midnight;
      // 3000 K is warm (red over green over blue)
      const isl = island(), L = placeLamps(isl, footprintIndex(unpackTown(BAKED))), P = pv('lux_p');
      let tooClose = 0, onDisc = 0, outside = 0;
      const zones = ISLAND.zones, inZone = (l) => zones.some((Z) => Math.hypot(l.x - Z.x, l.z - Z.z) < Z.r);
      for (let i = 0; i < L.length; i++) {
        const l = L[i]; if (!inZone(l)) outside++; if (isl.junctions.some((J) => Math.hypot(l.x - J.x, l.z - J.z) < J.r)) onDisc++;
        for (let j = i + 1; j < L.length; j++) { const m = L[j]; if (m.wall === l.wall && m.h === l.h && Math.hypot(l.x - m.x, l.z - m.z) < pv('lamp_spacing_ratio') * l.h * 0.5) tooClose++; }
      }
      const classes = [...new Set(L.map((l) => l.lux))].sort((a, b) => b - a);
      const k = (T) => { const t = T / 100; return [255, 99.47 * Math.log(t) - 161.12, 138.52 * Math.log(t - 10) - 305.04]; }, [r, g, b] = k(pv('lamp_cct'));
      const pass = L.length > 200 && tooClose === 0 && onDisc === 0 && outside === 0 && classes.join() === [P[0], P[1], P[3]].join() && lampLevel(60) === 1 - pv('lamp_dim') && lampLevel(22 * 60) === 1 && L.every((l) => l.h === (l.wall ? pv('bracket_h') : pv('pole_h'))) && r > g && g > b;
      return { pass, info: { lamps: L.length, poles: L.filter((l) => !l.wall).length, wallBrackets: L.filter((l) => l.wall).length, luxClasses: classes, tooClose, onDisc, outsideSettlements: outside, levelAt0100: lampLevel(60), levelAt2200: lampLevel(1320) } };
    },
  },
  {
    name: 'save_round_trip', tag: 'F', covers: [],
    run() {
      // with a stand-in for the browser's storage: a save comes back as written; saves from a newer version and
      // broken data are refused rather than half-loaded
      const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage'), store = new Map();
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
      try {
        const st = { clock: 1234.5, active: 1, leads: [{ car: 0, x: 1, y: 2, z: 3, yaw: 0.5 }, { car: null, x: 4, y: 5, z: 6, yaw: -1 }], cars: [{ x: 7, y: 8, z: 9, q: [0, 0.38, 0, 0.92] }] };
        const ok = saveGame(st), back = loadGame();
        const same = back && back.v === SAVE_VERSION && back.clock === st.clock && back.active === 1 && JSON.stringify(back.leads) === JSON.stringify(st.leads) && JSON.stringify(back.cars) === JSON.stringify(st.cars);
        store.set('meltemi.save', JSON.stringify({ ...st, v: SAVE_VERSION + 1 })); const newer = loadGame();
        store.set('meltemi.save', '{broken'); const broken = loadGame();
        return { pass: ok && !!same && newer === null && broken === null, info: { saved: ok, roundTrip: !!same, newerRefused: newer === null, brokenRefused: broken === null, version: SAVE_VERSION } };
      } finally { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage; }
    },
  },
];
