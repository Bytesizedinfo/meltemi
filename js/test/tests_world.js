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

let ISL = null;
const island = () => ISL || (ISL = buildIsland(ISLAND));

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
      for (const r of isl.roads) for (let i = 0; i < r.pts.length; i += 5) { const p = r.pts[i], g = isl.height(p.x, p.z); worst = Math.max(worst, Math.abs(g - p.y)); if (isl.surface(p.x, p.z) !== r.surface) wrongSurface++; n++; }
      return { pass: worst < 0.05 && wrongSurface <= n * 0.03, info: { worstGap: +worst.toFixed(3), wrongSurface, samples: n } };
    },
  },
];
