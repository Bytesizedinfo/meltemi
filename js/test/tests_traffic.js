// Traffic tests: the Intelligent Driver Model against its analytic steady state, queue discharge against the HCM
// saturation headway, give way to the right and gap acceptance at constructed junctions, the island's one-way share
// and reachability, free-flow speeds on narrow streets, the ARPAC day curve, parking, the live ring around the player,
// and a seeded hour of traffic over the whole island at the evening peak with no collisions and nobody stuck.
import { pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { idmAccel, idmEquilibriumGap, criticalGap } from '../sim/traffic/idm.js';
import { buildLanes } from '../sim/traffic/lanes.js';
import { createTraffic, trafficVolume, desiredSpeed, kindMix, kindDims, drawDriver, KIND, inZtl, trafficMass } from '../sim/traffic/traffic.js';
import { within, near, rapier } from './util.js';

let WORLD = null;   // the island, its town and lane graph, built once for all the tests here
const world = () => WORLD || (WORLD = (() => { const isl = buildIsland(ISLAND), buildings = unpackTown(TOWN); return { isl, buildings, G: buildLanes(isl, { buildings }) }; })());

// a flat test island: straight roads [{ id, from: [x, z], to: [x, z], width, limit, lane }] and junctions
function flatIsland(roads, junctions) {
  const R = roads.map((r) => {
    const [x0, z0] = r.from, [x1, z1] = r.to, L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 4), pts = [];
    for (let k = 0; k <= n; k++) pts.push({ x: x0 + (x1 - x0) * k / n, z: z0 + (z1 - z0) * k / n, y: 1, s: L * k / n });
    return { id: r.id, name: r.id, width: r.width, surface: 'asphalt', limit: r.limit, lane: !!r.lane, pts, length: L };
  });
  return { roads: R, junctions, spec: { seed: 5, zones: [] }, height: () => 1, road: () => null };
}
const ENV = (extra = {}) => ({ x: 0, z: 0, date: [2026, 6, 17], minute: 19 * 60, visible: () => true, obst: null, ring: 1, ...extra });
const headingOf = (sg, end) => { const i = end ? sg.n - 1 : 0, j = end ? sg.n - 3 : 2, dx = end ? sg.x[i] - sg.x[j] : sg.x[j] - sg.x[i], dz = end ? sg.z[i] - sg.z[j] : sg.z[j] - sg.z[i], l = Math.hypot(dx, dz); return [dx / l, dz / l]; };
// the link into node N travelling along (hx, hz), and its straight-on turn
const approach = (N, hx, hz) => { const L = N.ins.find((l) => { const [x, z] = headingOf(l, true); return x * hx + z * hz > 0.95; }); return { L, T: L.turns.find((t) => t.move === 'straight') }; };

// oriented-box overlap (vehicles shrunk by 0.1 m along and 0.075 m across: touching is not a crash)
const box = (x, z, hx, hz, L, W) => { const o = []; for (const [u, v] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) o.push([x + hx * u * L / 2 - hz * v * W / 2, z + hz * u * L / 2 + hx * v * W / 2]); return o; };
function overlap(A, B) {
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const p = P[i], q = P[(i + 1) % 4], ax = q[1] - p[1], az = p[0] - q[0]; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const c of A) { const d = c[0] * ax + c[1] * az; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const c of B) { const d = c[0] * ax + c[1] * az; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 <= b0 || b1 <= a0) return false;
  }
  return true;
}

export const TESTS_TRAFFIC = [
  {
    name: 'traffic_idm_equilibrium', tag: 'V', covers: ['idm_T', 'idm_s0', 'idm_delta', 'idm_b'],
    run() {
      // a follower behind a leader at constant speed settles at s_e(v) = (s0 + vT) / sqrt(1 - (v/v0)^delta)
      const v0 = 44.4 / 3.6, dt = 1 / 60, rows = [];
      for (const v of [4, 8, 11]) {
        let gap = 40, u = 0;
        for (let t = 0; t < 240; t += dt) { const a = idmAccel(u, v0, gap, u - v); const u1 = Math.max(0, u + a * dt); gap += (v - (u + u1) / 2) * dt; u = u1; }
        rows.push({ v, sim: +gap.toFixed(3), exact: +idmEquilibriumGap(v, v0).toFixed(3), speed: +u.toFixed(3) });
      }
      // closing on a stopped car from 13 m/s: the model brakes about as hard as b and stops short
      let x = 0, u = 13, peak = 0; const stopAt = 150;
      for (let t = 0; t < 60; t += dt) { const a = idmAccel(u, v0, stopAt - x, u); peak = Math.max(peak, -a); const u1 = Math.max(0, u + a * dt); x += (u + u1) / 2 * dt; u = u1; }
      const ok = rows.every((r) => near(r.sim, r.exact, 0.05) && near(r.speed, r.v, 0.01)) && within(peak, 0.8 * pv('idm_b'), 2 * pv('idm_b')) && x < stopAt - 1.5;
      return { pass: ok, info: { rows, peakDecel: +peak.toFixed(2), b: pv('idm_b'), stoppedGap: +(stopAt - x).toFixed(2) } };
    },
  },
  {
    name: 'traffic_queue_discharge', tag: 'S', covers: ['hcm_sat_flow', 'hcm_startup_lost', 'idm_a'],
    run() {
      // ten superminis stopped at a line on a 50 km/h street, released together: HCM time per car is the start-up lost
      // time spread over the queue plus the saturation headway 3600/1900 s; we accept 1.9 to 2.1 s per car
      const isl = flatIsland([{ id: 'q', from: [0, 0], to: [700, 0], width: 7, limit: 50 }], []), G = buildLanes(isl), T = createTraffic(G, isl, { seed: 3 });
      const L = G.segs.find((s) => s.kind === 'link' && s.x[s.n - 1] > s.x[0]), line = 400, len = T.dims[KIND.hatch][0], s0 = pv('idm_s0');
      const cars = []; for (let k = 0; k < 10; k++) cars.push(T.place(L, line - 1 - len / 2 - k * (len + s0), 0, KIND.hatch, null, 0));
      const cross = cars.map(() => null), env = ENV(); let t = 0;
      while (t < 60 && cross[9] === null) { T.step(1 / 60, env); t += 1 / 60; cars.forEach((a, i) => { if (cross[i] === null && a.s + len / 2 >= line) cross[i] = t; }); }
      const perCar = cross[9] / 10, sat = 3600 / pv('hcm_sat_flow'), hcm = (pv('hcm_startup_lost') + 10 * sat) / 10, h4 = (cross[9] - cross[3]) / 6;
      return { pass: within(perCar, 1.9, 2.1) && near(h4, sat, 0.15), info: { perCar: +perCar.toFixed(3), hcmPerCar: +hcm.toFixed(3), headwayFrom4th: +h4.toFixed(3), saturationHeadway: +sat.toFixed(3), crossings: cross.map((c) => +c.toFixed(2)) } };
    },
  },
  {
    name: 'traffic_give_way', tag: 'S', covers: ['gap_major_left', 'gap_minor_right', 'gap_minor_through', 'gap_minor_left', 'gap_it_factor'],
    run() {
      // 1. an unsigned four-way of equal streets: of two cars arriving together, the one on the other's right goes first
      const four = () => flatIsland([{ id: 'ns', from: [0, 150], to: [0, -150], width: 6, limit: 50 }, { id: 'ew', from: [150, 0], to: [-150, 0], width: 6, limit: 50 }], [{ x: 0, z: 0, r: 8, members: ['ns', 'ew'] }]);
      let isl = four(), G = buildLanes(isl), T = createTraffic(G, isl, { seed: 4 });
      const N = G.nodes.find((n) => n.kind === 'junction'), north = approach(N, 0, -1), west = approach(N, -1, 0);   // heading north; heading west comes from the east, its right
      const A = T.place(north.L, north.L.length - 30, 8, KIND.hatch, north.T), B = T.place(west.L, west.L.length - 30, 8, KIND.hatch, west.T);
      const enter = {}, env = ENV();
      for (let t = 0; t < 30; t += 1 / 60) { T.step(1 / 60, env); for (const [k, a] of [['A', A], ['B', B]]) if (enter[k] === undefined && a.seg.kind === 'turn') enter[k] = t; }
      const rightFirst = enter.B !== undefined && enter.A !== undefined && enter.B < enter.A;
      // 2. all four approaches at once (each yields to its right): the longest waiter breaks the circle
      isl = four(); G = buildLanes(isl); T = createTraffic(G, isl, { seed: 4 });
      const N2 = G.nodes.find((n) => n.kind === 'junction'), cars = [[0, -1], [-1, 0], [0, 1], [1, 0]].map(([hx, hz]) => { const p = approach(N2, hx, hz); return T.place(p.L, p.L.length - 25, 7, KIND.hatch, p.T); });
      let through = 0; const done = new Set();
      for (let t = 0; t < 60 && through < 4; t += 1 / 60) { T.step(1 / 60, env); for (const a of cars) if (!done.has(a) && a.seg.kind === 'link' && a.seg.from === N2) { done.add(a); through++; } }
      const st = T.stats();
      // 3. gap acceptance: a lane joining a through main road turns left only into a gap longer than its critical gap
      isl = flatIsland([{ id: 'main', from: [-400, 0], to: [400, 0], width: 7, limit: 50 }, { id: 'side', from: [0, 0], to: [0, 120], width: 4.4, limit: 30, lane: true }], [{ x: 0, z: 0, r: 7, members: ['main', 'side'] }]);
      G = buildLanes(isl); T = createTraffic(G, isl, { seed: 6 });
      const N3 = G.nodes.find((n) => n.kind === 'junction'), sideIn = N3.ins.find((l) => !l.main), left = sideIn.turns.find((t) => t.move === 'left');
      const east = approach(N3, 1, 0), tc = left.tc, v = desiredSpeed('urban50', KIND.hatch, 0);
      const S = T.place(sideIn, sideIn.length - 3, 0, KIND.hatch, left);
      // eastbound cars every 4 s for 40 s, then a 14 s gap, then more
      const times = []; for (let k = 0; k < 10; k++) times.push(k * 4); times.push(54, 58, 62);
      const mains = times.map((tt) => T.place(east.L, east.L.length - 5 - v * tt, v, KIND.hatch, east.T)).filter(Boolean);
      let entered = null, etaAtEntry = null;
      for (let t = 0; t < 70 && entered === null; t += 1 / 60) {
        T.step(1 / 60, env);
        if (S.commit && entered === null) { entered = t; etaAtEntry = Math.min(...mains.filter((m) => m.active && m.seg === east.L).map((m) => (east.L.length - m.s) / Math.max(m.v, 0.1)), 99); }
      }
      const gapOk = entered !== null && entered > 36 && etaAtEntry >= tc - 0.3;
      const tcs = { majorLeft: +criticalGap('majorLeft').toFixed(2), right: +criticalGap('right').toFixed(2), through: +criticalGap('through').toFixed(2), left: +criticalGap('left').toFixed(2) };
      return { pass: rightFirst && through === 4 && st.overlapIn === 0 && gapOk, info: { enterA: enter.A && +enter.A.toFixed(2), enterB: enter.B && +enter.B.toFixed(2), fourWayThrough: through, zoneOverlaps: st.overlapIn, sideEnteredAt: entered && +entered.toFixed(1), nextMainEtaAtEntry: etaAtEntry && +etaAtEntry.toFixed(2), criticalGapLeft: +tc.toFixed(2), criticalGaps: tcs } };
    },
  },
  {
    name: 'traffic_pass_stopped_car', tag: 'F', covers: ['trf_pass_speed', 'trf_pass_spare'],
    run() {
      // a car stopped in the eastbound lane of a two-way street: with light oncoming traffic (one car every 15 s) the cars
      // behind it pass it on the oncoming lane without touching anything; with dense oncoming traffic (one every 2 s)
      // they wait behind it until the stream ends
      const scene = (headway, streamFor) => {
        const isl = flatIsland([{ id: 'p', from: [0, 0], to: [1500, 0], width: 7, limit: 50 }], []), G = buildLanes(isl), T = createTraffic(G, isl, { seed: 8, doubleParking: false });
        const east = G.segs.find((s) => s.kind === 'link' && s.x[s.n - 1] > s.x[0]), west = east.twin, block = T.block(east, 700, 0, KIND.hatch);
        const mine = [600, 560, 520].map((s) => T.place(east, s, 10, KIND.hatch, null, 0)), env = ENV({ x: 700, z: 0 });
        for (let s = 3 + headway * 11; s < west.length - 20; s += headway * 11) T.place(west, s, 11, KIND.hatch, null, 0);   // the stream already flowing
        let next = 0, crashes = 0, passedDuring = 0, passedAt = [];
        for (let t = 0, step = 0; t < 150; t += 1 / 30, step++) {
          if (t < streamFor && t >= next) { T.place(west, 3, 11, KIND.hatch, null, 0); next += headway; }
          T.step(1 / 30, env);
          mine.forEach((a, i) => { if (passedAt[i] === undefined && a.active && a.seg === east && a.s - a.len / 2 > block.s + block.len / 2) { passedAt[i] = t; if (t < streamFor) passedDuring++; } });
          if (step % 6) continue;
          const A = T.agents.filter((a) => a.active), Bx = A.map((a) => box(a.x, a.z, a.hx, a.hz, a.len - 0.2, a.wid - 0.15)), blk = box(block.x, block.z, block.hx, block.hz, block.len - 0.2, block.wid - 0.15);
          for (let i = 0; i < A.length; i++) { if (overlap(Bx[i], blk)) crashes++; for (let j = i + 1; j < A.length; j++) if (Math.abs(A[i].x - A[j].x) < 6 && overlap(Bx[i], Bx[j])) crashes++; }
        }
        return { crashes, passed: passedAt.filter((x) => x !== undefined).length, passedDuring, passedAt: passedAt.map((x) => x && +x.toFixed(1)) };
      };
      const light = scene(15, 150), dense = scene(2, 70);
      return { pass: light.crashes === 0 && light.passed === 3 && dense.crashes === 0 && dense.passedDuring === 0 && dense.passed === 3, info: { light, dense } };
    },
  },
  {
    name: 'traffic_crash_momentum', tag: 'V', covers: ['ape_mass', 'scooter_mass', 'van_mass', 'occupant_mass'],
    async run() {
      // the shove after a crash (systems/traffic.js): a 1,030 kg car at 50 km/h runs into a stopped traffic vehicle that
      // turns dynamic with its real mass on tyre-like friction (0.9). Momentum is shared on contact: the struck vehicle's
      // speed just after is near the inelastic m1 v1 / (m1 + m2) (more for the light ones), and it slides to a stop
      const R = await rapier(), rows = [];
      for (const k of [KIND.hatch, KIND.van, KIND.ape, KIND.scooter]) {
        const w = new R.World({ x: 0, y: -9.81, z: 0 }); w.timestep = 1 / 60;
        const ground = w.createRigidBody(R.RigidBodyDesc.fixed()); w.createCollider(R.ColliderDesc.cuboid(200, 0.5, 20).setTranslation(0, -0.5, 0).setFriction(0.9), ground);
        const D = kindDims()[k], m2 = trafficMass(k), m1 = 1030, v1 = 50 / 3.6;
        const car = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-10, 0.75, 0).setLinvel(v1, 0, 0)); w.createCollider(R.ColliderDesc.cuboid(1.82, 0.7, 0.82).setMass(m1).setFriction(0.05), car); car.setEnabledRotations(false, true, false, true);
        const hit = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(D[0] / 2 + 0.2, D[2] / 2 + 0.05, 0)); w.createCollider(R.ColliderDesc.cuboid(D[0] / 2, D[2] / 2, D[1] / 2).setMass(m2).setFriction(0.9), hit); hit.setEnabledRotations(false, true, false, true); hit.setLinearDamping(0.2);
        let vAfter = null, t = 0, stopT = null;
        for (let i = 0; i < 600; i++) { w.step(); t += 1 / 60; const v = hit.linvel().x; if (vAfter === null && car.translation().x + 1.82 > hit.translation().x - D[0] / 2 - 0.05 && t > 0.05) vAfter = -1; if (vAfter === -1 && i % 6 === 0 && Math.abs(car.linvel().x - v) < 1.5) vAfter = v; if (vAfter > 0 && stopT === null && Math.abs(v) < 0.3) stopT = t; }
        const inel = m1 * v1 / (m1 + m2);
        rows.push({ kind: k, m2, vAfter: +(vAfter || 0).toFixed(2), inelastic: +inel.toFixed(2), stoppedAfter: stopT && +stopT.toFixed(1) });
        w.free();
      }
      const ok = rows.every((r) => within(r.vAfter, 0.6 * r.inelastic, 2.1 * r.inelastic) && r.stoppedAfter !== null) && rows[1].vAfter < rows[0].vAfter && rows[3].vAfter > rows[0].vAfter;
      return { pass: ok, info: { rows } };
    },
  },
  {
    name: 'traffic_oneway_share', tag: 'S', covers: ['oneway_share'],
    run() {
      const { G } = world(), st = G.stats;
      const exits = G.segs.filter((s) => s.kind === 'link' && !s.turns.length).length;
      return { pass: Math.abs(st.oneWayShare - pv('oneway_share')) <= 0.02 && G.strong() && exits === 0, info: { share: +st.oneWayShare.toFixed(4), measured: pv('oneway_share'), carKm: +st.carKm.toFixed(2), oneWayKm: +st.oneWayKm.toFixed(2), mainOneWayKm: +st.mainOneWayKm.toFixed(2), connectors: st.connectors, connectorM: st.connectorM, everyNodeReachable: G.strong(), linksWithoutExit: exits, nodes: st.nodes } };
    },
  },
  {
    name: 'traffic_speeds_and_mix', tag: 'S', covers: ['spd_urban_mean', 'spd_urban_p85', 'spd_zone30_median', 'spd_zone30_p85', 'spd_narrow_mean', 'spd_narrow_sd', 'spd_moto_delta', 'spd_van_delta', 'ape_vmax', 'scooter_seat_h', 'scooter_tyre_r', 'it_share_cars', 'it_share_vans', 'isl_cars_per_100', 'isl_scooters_per_100', 'trf_ape_share', 'trf_hatch_share', 'helmet_share', 'van_dims', 'ape_dims', 'scooter_dims'],
    run() {
      // 20,000 drivers drawn as the traffic draws them
      const rng = makeRng(77), mix = kindMix(), n = 20000, count = [0, 0, 0, 0, 0], sp = { lane: [], zone30: [], urban50: [] }; let helm = 0, riders = 0;
      for (let i = 0; i < n; i++) { const d = drawDriver(rng); count[d.kind]++; if (d.kind === KIND.scooter) { riders++; if (d.helmet) helm++; } if (d.kind === KIND.hatch) for (const c in sp) sp[c].push(desiredSpeed(c, d.kind, d.zs) * 3.6); }
      const stat = (a) => { const m = a.reduce((q, x) => q + x, 0) / a.length, sd = Math.sqrt(a.reduce((q, x) => q + (x - m) ** 2, 0) / a.length), s = [...a].sort((x, y) => x - y); return { mean: +m.toFixed(1), sd: +sd.toFixed(1), p50: +s[Math.floor(a.length / 2)].toFixed(1), p85: +s[Math.floor(a.length * 0.85)].toFixed(1) }; };
      const lane = stat(sp.lane), z30 = stat(sp.zone30), u50 = stat(sp.urban50);
      const shares = count.map((c) => +(c / n).toFixed(3)), mixOk = shares.every((s, i) => near(s, mix[i], 0.012));
      const scooter = desiredSpeed('lane', KIND.scooter, 0) * 3.6 - desiredSpeed('lane', KIND.hatch, 0) * 3.6, van = desiredSpeed('urban50', KIND.van, 0) * 3.6 - desiredSpeed('urban50', KIND.hatch, 0) * 3.6, ape = desiredSpeed('urban50', KIND.ape, 2) * 3.6;
      // the measured anchors: narrow streets (Athens one-way street 25.2, SD 7.8; research report 2 estimates 20-35
      // free flow, tail above the limit); zone 30 (Trento median 38, P85 46); urban 50 (Italy mean 44.4, P85 60)
      const speedOk = within(lane.mean, 20, 35) && near(lane.sd, pv('spd_narrow_sd'), 1) && lane.p85 < pv('spd_zone30_p85') && near(z30.p50, pv('spd_zone30_median'), 1) && near(z30.p85, pv('spd_zone30_p85'), 1.5) && near(u50.mean, pv('spd_urban_mean'), 1) && near(u50.p85, pv('spd_urban_p85'), 2);
      const kindOk = near(scooter, pv('spd_moto_delta'), 0.01) && near(van, pv('spd_van_delta'), 0.01) && ape <= pv('ape_vmax');
      const D = kindDims(), dimsOk = near(D[KIND.van][0], pv('van_dims')[0], 1e-9) && near(D[KIND.ape][1], pv('ape_dims')[1], 1e-9) && near(D[KIND.scooter][3], pv('scooter_dims')[3], 1e-9) && D.every((d) => d[1] < 3.8 - 1.2) && near(pv('scooter_tyre_r'), (10 * 25.4 / 2 + 0.9 * 3.5 * 25.4) / 1000, 2e-3) && within(pv('scooter_seat_h'), 0.7, 0.85);
      // the island mix: cars per resident and scooters per resident, vans in the national ratio to cars
      const cars = pv('isl_cars_per_100'), vans = cars * pv('it_share_vans') / pv('it_share_cars'), tot = cars + vans + pv('isl_scooters_per_100');
      const mixFormula = near((mix[0] + mix[1]) / (1 - pv('trf_ape_share')), cars / tot, 1e-9) && near(mix[0] / (mix[0] + mix[1]), pv('trf_hatch_share'), 1e-9);
      const helmet = helm / riders;
      return { pass: speedOk && kindOk && dimsOk && mixOk && mixFormula && near(helmet, pv('helmet_share'), 0.02), info: { narrow: lane, zone30: z30, urban50: u50, scooterPlusKmh: +scooter.toFixed(2), vanPlusKmh: +van.toFixed(2), apeFastKmh: +ape.toFixed(1), shares, mix: mix.map((m) => +m.toFixed(3)), helmet: +helmet.toFixed(3) } };
    },
  },
  {
    name: 'traffic_volume_curve', tag: 'S', covers: ['trf_peak_am', 'trf_peak_pm', 'trf_restrict_jul', 'trf_restrict_oct', 'trf_midday', 'trf_night', 'trf_saturday', 'trf_sunday', 'trf_restricted', 'trf_ztl_r'],
    run() {
      // ARPAC: weekday peaks 07:00-09:00 and from 19:00, Saturday smaller, Sunday lowest; restricted hours cut traffic
      const wd = [2026, 6, 17], sat = [2026, 6, 20], sun = [2026, 6, 21], jul = [2026, 7, 15], oct = [2026, 10, 14], V = (d, h) => trafficVolume(d, h * 60), Z = (d, h) => trafficVolume(d, h * 60, true), { isl } = world();
      const hours = Array.from({ length: 24 }, (_, h) => +V(wd, h + 0.5).toFixed(2));
      const checks = {
        amPeakAboveMidday: V(wd, 8) > V(wd, 12) * 1.2, pmPeakAboveMidday: V(wd, 19.5) > V(wd, 12) * 1.2, pmPeakAboveAfternoon: V(wd, 19.5) > V(wd, 15),
        nightLowest: V(wd, 3) < 0.2 * V(wd, 19.5), saturdayBelow: V(sat, 19.5) < V(wd, 19.5), sundayLowest: V(sun, 19.5) < V(sat, 19.5) && V(sun, 8) < V(wd, 8),
        julyRestrictedInZone: near(Z(jul, 11), V(wd, 11) * pv('trf_restricted'), 1e-9) && near(Z(jul, 23), V(wd, 23) * pv('trf_restricted'), 1e-9) && near(Z(jul, 20.5), V(wd, 20.5), 1e-9),
        julyNormalOutside: near(V(jul, 11), V(wd, 11), 1e-9) && near(V(jul, 19), V(wd, 19), 1e-9),
        octoberRestrictedInZone: near(Z(oct, 11), V(wd, 11) * pv('trf_restricted'), 1e-9),
        zoneIsCentreAndOldTown: inZtl(isl, -10, -80) && inZtl(isl, 700, -500) && !inZtl(isl, 160, -800) && !inZtl(isl, -1040, 0),
      };
      return { pass: Object.values(checks).every(Boolean), info: { checks, weekdayByHour: hours } };
    },
  },
  {
    name: 'traffic_parking', tag: 'S', covers: ['park_presence', 'park_occupancy', 'double_park_share', 'double_park_drivers'],
    run() {
      const { isl, G, buildings } = world();
      const T1 = createTraffic(G, isl, { seed: 9, buildings }), T2 = createTraffic(G, isl, { seed: 9, buildings });
      const same = T1.parked.length === T2.parked.length && T1.parked.every((c, i) => c.x === T2.parked[i].x && c.z === T2.parked[i].z && c.kind === T2.parked[i].kind);
      const kerb = T1.parked.filter((c) => !c.double), dbl = T1.parked.filter((c) => c.double);
      // nothing overlaps a building or another parked car
      let hitB = 0, hitC = 0;
      const inB = (x, z) => buildings.some((b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w / 2 && Math.abs(dx * s + dz * c) < b.d / 2; });
      for (const c of kerb) if (box(c.x, c.z, c.hx, c.hz, c.len - 0.2, c.wid - 0.15).some(([x, z]) => inB(x, z))) hitB++;
      for (let i = 0; i < T1.parked.length; i++) for (let j = i + 1; j < T1.parked.length; j++) { const a = T1.parked[i], b = T1.parked[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < 6 && overlap(box(a.x, a.z, a.hx, a.hz, a.len - 0.2, a.wid - 0.15), box(b.x, b.z, b.hx, b.hz, b.len - 0.2, b.wid - 0.15))) hitC++; }
      // double parking over a day (every 15 minutes, all out of sight): about the share asked of the candidates
      let on = 0, n = 0; const env = ENV({ visible: () => false, ring: 1 });
      for (let m = 0; m < 1440; m += 15) { env.minute = m; T1.step(1, env); for (const c of dbl) { n++; if (c.on) on++; } }
      const dShare = n ? on / n : 0;
      // the share of parked cars that are double-parked at a moment stays small, below the 28 % who admit doing it at all
      const perKerb = kerb.length ? (on / (n / Math.max(1, dbl.length))) / kerb.length : 0;
      // marked bays (the set-dressing's), filled at the same occupancy, scooters in the scooter bays, the same every time
      const bays = []; for (let i = 0; i < 300; i++) bays.push({ x: -1200 + (i % 30) * 3, z: 300 + Math.floor(i / 30) * 7, yaw: 0, kind: i % 3 ? 'car' : 'scooter' });
      const b1 = createTraffic(G, isl, { seed: 9, buildings }), b2 = createTraffic(G, isl, { seed: 10, buildings }), n1 = b1.addBays(bays), n2 = b2.addBays(bays);
      const inBays = b1.parked.filter((c) => c.bay), scooterOk = inBays.every((c) => (c.kind === KIND.scooter) === (bays.find((q) => q.x === c.x && q.z === c.z).kind === 'scooter'));
      const baysOk = n1 === n2 && near(n1 / bays.length, pv('park_occupancy'), 0.08) && scooterOk;
      return { pass: same && kerb.length > 60 && dbl.length > 0 && hitB === 0 && hitC === 0 && near(dShare, pv('double_park_share') / 0.5, 0.06) && perKerb < pv('double_park_drivers') && baysOk,
        info: { kerb: kerb.length, doubleSlots: dbl.length, deterministic: same, inBuildings: hitB, overlapping: hitC, doubleOnShare: +dShare.toFixed(3), doublePerKerbCar: +perKerb.toFixed(4), presence: pv('park_presence'), occupancy: pv('park_occupancy'), bays: { filled: n1, of: bays.length, sameEveryTime: n1 === n2, scootersInScooterBays: scooterOk } } };
    },
  },
  {
    name: 'traffic_ring', tag: 'F', covers: ['trf_ring', 'trf_stuck', 'trf_density_peak'],
    run() {
      // around the harbour at 19:00: the ring fills to the peak density, nothing new appears in view, and a car stopped
      // for good out of sight is removed after trf_stuck seconds
      const { isl, G, buildings } = world(), T = createTraffic(G, isl, { seed: 12, buildings }), R = pv('trf_ring'), px = 103, pz = -847;
      const visible = (x, y, z) => { const dx = x - px, dz = z - pz; return dx * dx + dz * dz < 150 * 150 && dx * 1 + dz * 0 > 0; };   // looking east, 150 m
      const env = ENV({ x: px, z: pz, visible, ring: R, fill: true });
      T.step(1 / 30, env); env.fill = false;
      let appearedInView = 0, outside = 0; const seen = new Set(T.agents.filter((a) => a.active).map((a) => a.id + ':' + a.age.toFixed(3)));
      for (let t = 0; t < 120; t += 1 / 30) {
        T.step(1 / 30, env);
        for (const a of T.agents) { if (!a.active) continue; if (a.age < 0.04 && visible(a.x, a.y, a.z)) appearedInView++; if (Math.hypot(a.x - px, a.z - pz) > R + 60) outside++; }
      }
      const st = T.stats(), want = pv('trf_density_peak') * trafficVolume(env.date, env.minute) * st.ringKm;
      // stuck removal: park one car in the road for good, out of sight
      const T2 = createTraffic(G, isl, { seed: 12, buildings }), L = G.segs.find((s) => s.kind === 'link' && s.main && s.length > 200), a = T2.place(L, 100, 0, KIND.hatch, null);
      const env2 = ENV({ x: a.x, z: a.z, visible: () => false, ring: 1 }); a.hit = 1e9;
      let removedAt = null; for (let t = 0; t < 200 && removedAt === null; t += 0.5) { T2.step(0.5, env2); if (!a.active) removedAt = t; }
      return { pass: within(st.moving, want * 0.8, want * 1.2 + 2) && appearedInView === 0 && outside === 0 && removedAt !== null && near(removedAt, pv('trf_stuck'), 1.5),
        info: { moving: st.moving, wantInRing: +want.toFixed(1), ringKm: st.ringKm, appearedInView, outsideRing: outside, stuckRemovedAfter: removedAt, trfStuck: pv('trf_stuck') } };
    },
  },
  {
    name: 'traffic_seeded_hour', tag: 'F', covers: ['trf_density_peak', 'idm_a'],
    run() {
      // one simulated hour over the whole island at the 19:00 peak (a June weekday): no two vehicles (moving or parked)
      // ever overlap and nobody is stuck for good (stopped over 5 minutes)
      const { isl, G, buildings } = world(), T = createTraffic(G, isl, { seed: 7, buildings }), dt = 1 / 30;
      const env = ENV({ x: 0, z: -400, ring: 5000, fill: true });
      T.step(dt, env); env.fill = false;
      let crashes = 0, parkedHits = 0, maxStop = 0, steps = 0, worst = 0; const clock = typeof performance !== 'undefined' ? performance : Date;
      for (let t = 0; t < 3600; t += dt) {
        const t0 = clock.now(); T.step(dt, env); worst = Math.max(worst, clock.now() - t0); steps++;
        env.minute = 19 * 60 + t / 60;
        if (steps % 15) continue;
        const A = T.agents.filter((a) => a.active), B = A.map((a) => box(a.x, a.z, a.hx, a.hz, a.len - 0.2, a.wid - 0.15));
        for (let i = 0; i < A.length; i++) {
          for (let j = i + 1; j < A.length; j++) { const dx = A[i].x - A[j].x, dz = A[i].z - A[j].z; if (dx * dx + dz * dz < 36 && overlap(B[i], B[j])) crashes++; }
          T.parkedNear(A[i].x, A[i].z, 6, (c) => { if (c.on && overlap(B[i], box(c.x, c.z, c.hx, c.hz, c.len - 0.2, c.wid - 0.15))) parkedHits++; });
          maxStop = Math.max(maxStop, A[i].slow);
        }
      }
      const st = T.stats();
      return { pass: crashes === 0 && parkedHits === 0 && maxStop < 300 && st.stuckRemoved === 0 && st.overlapIn === 0, info: { vehicles: st.moving, crashes, parkedHits, longestStopS: +maxStop.toFixed(1), stuckRemoved: st.stuckRemoved, emergencyStops: st.forced, worstStepMs: +worst.toFixed(2) } };
    },
  },
];
