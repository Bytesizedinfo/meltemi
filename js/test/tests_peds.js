// Pedestrian tests: who is out by hour (Eurostat), walking speeds alone and in groups (Moussaid 2010, NYC 2006),
// the Athens crossing logit (Yannis et al. 2013), social-force passing and group formation (Helbing & Molnar 1995),
// walls respected over a simulated hour, flight speeds and delays (PLoS ONE 2018), onlookers (Philpot et al. 2020) and
// seats.
import { pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { buildIsland } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { outdoorShare, peopleOut, groupSizePick, groupSizeShares, baseSpeed, groupSpeed, gradeFactor, strollWeight, shopsOpen, seatDemand } from '../sim/peds/schedule.js';
import { crossProb, createCrossing, gapOf } from '../sim/peds/cross.js';
import { makeSteer, rectDist } from '../sim/peds/steer.js';
import { createPeds, drawFlightSpeed, drawReactionDelay, meanDelay, ANIM } from '../sim/peds/peds.js';
import '../game/foot.js';   // registers the NYC and PLoS ONE sources these numbers share with the leads' walkers
import { DRESSING } from '../../data/dressing.js';
import { surfaceAt as dressingSurface } from '../sim/world/dressing.js';
import { near, within } from './util.js';

let ISL = null, BLD = null;
const island = () => ISL || (ISL = buildIsland(ISLAND));
const town = () => BLD || (BLD = unpackTown(TOWN));
const CAST = [['f', 'young'], ['f', 'adult'], ['f', 'adult'], ['f', 'middle'], ['f', 'older'], ['f', 'young'], ['f', 'adult'], ['m', 'young'], ['m', 'older'], ['m', 'adult'], ['m', 'young'], ['m', 'middle'], ['m', 'older'], ['m', 'adult'], ['f', 'child'], ['m', 'child']].map(([sex, age]) => ({ sex, age }));
const HARBOUR = { x: 150, z: -800 };

// A test world around a point: the player standing there, a car driving up and down the harbour road, the camera's
// view a 70-degree cone looking west.
function makeEnv(px, pz, clock, withCar = false) {
  const isl = island(), road = isl.roads.find((r) => r.id === 'via_marina');
  const car = { x: 0, z: 0, dx: 1, dz: 0, speed: withCar ? 8 : 0, length: 3.9, width: 1.7, isCar: true };
  let cs = 900, cdir = 1;
  const env = { clock, summer: true, player: { x: px, z: pz, vx: 0, vz: 0 }, leads: [{ x: px, z: pz, vx: 0, vz: 0 }], nLeads: 1, vehicles: [car], nVehicles: withCar ? 1 : 0,
    visible: (x, y, z) => { const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz); return d < 150 && -dx / (d || 1) > Math.cos(0.6); },
    moveCar(dt) {
      if (!withCar) return; cs += cdir * car.speed * dt; if (cs > 1180 || cs < 820) cdir = -cdir;
      const P = road.pts; let k = P.findIndex((p) => p.s >= cs); if (k < 1) k = 1; const a = P[k - 1], b = P[k], L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      car.dx = (b.x - a.x) / L * cdir; car.dz = (b.z - a.z) / L * cdir; car.x = a.x + (b.x - a.x) * (cs - a.s) / L + (-car.dz) * 1.6; car.z = a.z + (b.z - a.z) * (cs - a.s) / L + car.dx * 1.6;
    } };
  return env;
}

export const TESTS_PEDS = [
  {
    name: 'peds_out_of_doors_by_hour', tag: 'S',
    covers: ['it_leisure_by_hour', 'it_household_by_hour', 'it_commute_by_hour', 'out_leisure', 'out_household', 'out_commute', 'island_residents', 'summer_visitors', 'visitor_out', 'summer_shift', 'stroll_window', 'stroll_shore', 'shop_hours', 'it_eating_by_hour'],
    run() {
      // the annual curve (no summer shift): evening peak far above the 03:00 trough, a dip at lunch (13:00 below
      // 11:00 and 15:00), the leisure peak late in the afternoon, the stroll pulling to the shore only in its window
      const sh = (h) => outdoorShare(h * 60, false);
      const peakH = [...Array(48)].map((_, i) => i / 2).reduce((a, h) => (sh(h) > sh(a) ? h : a), 0);
      const lunchDip = sh(13) < sh(11) && sh(13) < sh(15), evening = sh(18) > 20 * sh(3);
      const summerLater = outdoorShare(22 * 60, true) > outdoorShare(22 * 60, false);
      const stroll = strollWeight(18 * 60, false) === pv('stroll_shore') && strollWeight(11 * 60, false) === 1;
      const lunchShut = !shopsOpen(13.5 * 60) && shopsOpen(10 * 60) && shopsOpen(18 * 60) && !shopsOpen(22 * 60);
      const o18 = peopleOut(18.5 * 60), o3 = peopleOut(3 * 60), seats = seatDemand(18.5 * 60, false) > seatDemand(9 * 60, false) && seatDemand(13.5 * 60, false) > seatDemand(11 * 60, false);
      const pass = lunchDip && evening && peakH >= 15 && peakH <= 18.5 && summerLater && stroll && lunchShut && o18.total > 10 * o3.total && o18.residents < pv('island_residents') * 0.5 && seats;
      return { pass, info: { share03: +(sh(3) * 100).toFixed(2), share11: +(sh(11) * 100).toFixed(1), share13: +(sh(13) * 100).toFixed(1), share15: +(sh(15) * 100).toFixed(1), share18: +(sh(18) * 100).toFixed(1), peakH, out1830: Math.round(o18.total), out0300: Math.round(o3.total), summerLater, lunchShut } };
    },
  },
  {
    name: 'peds_walking_speed_groups', tag: 'S',
    covers: ['group_speed', 'speed_purpose', 'speed_age', 'speed_desired_sd', 'group_tourist', 'group_nonwork', 'group_work', 'group_share', 'stair_speed'],
    run() {
      // a shopping-street mix (Toulouse): mostly errands, some visitors and people going to work; ages as on a street
      const rng = makeRng(11), mix = [['errand', 0.6], ['tourist', 0.2], ['work', 0.2]], sums = [0, 0, 0, 0, 0], ns = [0, 0, 0, 0, 0], sp = new Float64Array(5);
      for (let k = 0; k < 40000; k++) {
        const u = rng.next(), pur = u < 0.6 ? 'errand' : u < 0.8 ? 'tourist' : 'work', n = 1 + (k % 4);
        for (let j = 0; j < n; j++) { const a = rng.next(), age = a < 0.08 ? 'older' : a < 0.12 ? 'child' : 'adult'; sp[j] = baseSpeed(pur, age, rng.normal()); }
        sums[n] += groupSpeed(sp, n); ns[n]++;
      }
      void mix;
      const mean = [1, 2, 3, 4].map((n) => sums[n] / ns[n]), line = [1, 2, 3, 4].map((n) => pv('group_speed')[0] + pv('group_speed')[1] * n);
      const slope = (mean[3] - mean[0]) / 3, ok = mean.every((m, i) => near(m, line[i], 0.05)) && near(slope, pv('group_speed')[1], 0.012);
      // group sizes: the people in groups for a shopping-street mix of purposes fall inside the 55-70 % measured
      let inGroups = 0, people = 0; const r2 = makeRng(5);
      for (let k = 0; k < 20000; k++) { const u = r2.next(), pur = u < 0.6 ? 'errand' : u < 0.8 ? 'tourist' : 'work', n = groupSizePick(pur, r2.next()); people += n; if (n > 1) inGroups += n; }
      const groupShare = 100 * inGroups / people, [g0, g1] = pv('group_share');
      // the shares of people by group size are honoured when groups are drawn (tourists: 12.2 % alone)
      let alone = 0, ppl = 0; const r3 = makeRng(9); for (let k = 0; k < 20000; k++) { const n = groupSizePick('tourist', r3.next()); ppl += n; if (n === 1) alone++; }
      // uphill: the stair trend gives about 0.89 of level speed on a 12 % road, and older people slow more on stairs
      const g12 = gradeFactor(0.12), stair = gradeFactor(Math.tan(24.6 * Math.PI / 180)), stairOld = gradeFactor(Math.tan(24.6 * Math.PI / 180), true);
      const T = pv('stair_speed'), stairOk = near(stair, T[0][1] / (T[0][1] - (T[1][1] - T[0][1]) / (T[1][0] - T[0][0]) * T[0][0]), 1e-9) && stairOld < stair && within(g12, 0.85, 0.93);
      const pass = ok && within(groupShare, g0 - 5, g1 + 5) && near(100 * alone / ppl, groupSizeShares('tourist')[0], 1.5) && stairOk;
      return { pass, info: { mean: mean.map((m) => +m.toFixed(3)), line, slope: +slope.toFixed(4), groupShare: +groupShare.toFixed(1), touristsAlone: +(100 * alone / ppl).toFixed(1), ramp12: +g12.toFixed(3), stair: +stair.toFixed(3) } };
    },
  },
  {
    name: 'peds_athens_crossing_logit', tag: 'S',
    covers: ['athens_logit', 'athens_gap', 'athens_wait', 'athens_gap45', 'cross_new_gap'],
    run() {
      // the paper's logit at the mean accepted gap (a car, no illegal parking), with no wait and the mean wait
      const pMean0 = crossProb(pv('athens_gap')[0], 0, 1, 0), pMeanW = crossProb(pv('athens_gap')[0], pv('athens_wait'), 1, 0);
      const p45 = crossProb(4.5, pv('athens_wait'), 1, 0), p45park = crossProb(4.5, pv('athens_wait'), 1, 1), p2park = crossProb(1.9, 0, 1, 1), p6 = crossProb(6, 0, 1, 0);
      // the decision process draws once per gap offered: over many gaps of 4.5 s, the share accepted matches the logit
      const rng = makeRng(3), c = createCrossing(); let acc = 0; const N = 4000;
      for (let k = 0; k < N; k++) { c.reset(); let took = false; for (let t = 0; t < 30; t++) { if (c.decide(1 / 60, 4.5 - t / 60, 1, 0, rng.next)) { took = true; break; } } if (took) acc++; }
      // and a gap that shrinks as its car closes is one decision, not one per frame
      const c2 = createCrossing(); let draws = 0; const counting = () => { draws++; return 0.999; };
      for (let t = 0; t < 120; t++) c2.decide(1 / 60, 3 - t / 60, 1, 0, counting);
      c2.decide(1 / 60, 7, 1, 0, counting);   // that car has passed; the next one leaves a 7 s gap: a new decision
      // gapOf: a car 30 m away at 10 m/s, heading at the pedestrian's line, front bumper 2 m ahead of its centre
      const g = gapOf(0, 0, { x: -30, z: 0, dx: 1, dz: 0, speed: 10, length: 4, width: 1.7 });
      const pass = p45 * 100 > pv('athens_gap45') && within(acc / N, crossProb(4.5, 0, 1, 0) - 0.02, 1) && p45park < p45 && within(p2park, 0.03, 0.3) && p6 > 0.99 && pMean0 > pMeanW && draws === 2 && near(g, 2.8, 1e-9);
      return { pass, info: { pMeanGap: +pMean0.toFixed(3), pMeanGapMeanWait: +pMeanW.toFixed(3), p45: +p45.toFixed(4), p45illegalParking: +p45park.toFixed(4), p19illegalParking: +p2park.toFixed(3), simulatedAccept45: +(acc / N).toFixed(3), drawsForTwoGaps: draws, gap: g } };
    },
  },
  {
    name: 'peds_social_force_passing_and_doorway', tag: 'F',
    covers: ['sfm_tau', 'sfm_vmax', 'sfm_V0', 'sfm_sigma', 'sfm_dt', 'sfm_U0', 'sfm_R', 'sfm_fov', 'sfm_c', 'ped_radius', 'pass_right', 'group_spacing'],
    run() {
      // the same integration as peds.js: relax toward the desired velocity, add pushes, cap at vmax, keep out of walls
      const sf = makeSteer(), R = sf.radius, F = { fx: 0, fz: 0 }, RD = { d: 0, nx: 0, nz: 0 }, dt = 1 / 60;
      const walls = [];
      const stepAll = (P, targets) => {
        for (let i = 0; i < P.length; i++) {
          const p = P[i], t = targets(p, i), dx = t[0] - p.x, dz = t[1] - p.z, dl = Math.hypot(dx, dz) || 1, ex = dx / dl, ez = dz / dl, v0 = p.v0 * Math.min(1.3, Math.max(0.55, dl / 1.6));
          F.fx = (v0 * ex - p.vx) / sf.tau; F.fz = (v0 * ez - p.vz) / sf.tau;
          for (let j = 0; j < P.length; j++) if (j !== i && P[j].g !== p.g) sf.ped(p.x, p.z, ex, ez, P[j].x, P[j].z, P[j].vx, P[j].vz, F);
          for (const w of walls) { const d = rectDist(p.x, p.z, w.x, w.z, 1, 0, w.hw, w.hd, RD); sf.wall(d, RD.nx, RD.nz, F); }
          p.nvx = p.vx + F.fx * dt; p.nvz = p.vz + F.fz * dt; const s = Math.hypot(p.nvx, p.nvz), cap = sf.vmax * p.v0; if (s > cap) { p.nvx *= cap / s; p.nvz *= cap / s; }
        }
        for (const p of P) { p.vx = p.nvx; p.vz = p.nvz; p.x += p.vx * dt; p.z += p.vz * dt; for (const w of walls) { const d = rectDist(p.x, p.z, w.x, w.z, 1, 0, w.hw, w.hd, RD); if (d < R) { p.x += RD.nx * (R - d); p.z += RD.nz * (R - d); } } }
      };
      // 1. two people meeting head-on, exactly in line, at their own speeds
      const A = { x: 0, z: 0, vx: 1.3, vz: 0, v0: 1.3, g: 0 }, B = { x: 24, z: 0, vx: -1.2, vz: 0, v0: 1.2, g: 1 };
      let minD = Infinity;
      for (let k = 0; k < 60 * 30; k++) { stepAll([A, B], (p) => (p === A ? [p.x + 3, 0] : [p.x - 3, 0])); minD = Math.min(minD, Math.hypot(A.x - B.x, A.z - B.z)); }
      const passed = A.x > 24 && B.x < 0 && minD > 2 * R;
      // 2. a pair abreast (0.78 m apart) through a 1.1 m doorway in a wall across their way, then abreast again
      walls.push({ x: 20, z: -2.65, hw: 0.2, hd: 2.1 }, { x: 20, z: 2.65, hw: 0.2, hd: 2.1 });
      const sp = pv('group_spacing'), M = [{ x: 0, z: -sp / 2, vx: 1.2, vz: 0, v0: 1.18, g: 2 }, { x: 0, z: sp / 2, vx: 1.2, vz: 0, v0: 1.18, g: 2 }];
      let cx = 0, maxSep = 0, wallHit = false, after = [];
      for (let k = 0; k < 60 * 40; k++) {
        cx += 1.18 * dt; cx = Math.min(cx, (M[0].x + M[1].x) / 2 + 1);   // the group's progress never runs ahead of it
        stepAll(M, (p, i) => [cx + 1.6, (i - 0.5) * sp]);
        maxSep = Math.max(maxSep, Math.hypot(M[0].x - M[1].x, M[0].z - M[1].z));
        for (const p of M) if (Math.abs(p.x - 20) < 0.2 && Math.abs(p.z) > 0.55 - R + 0.02) wallHit = true;
        if (M[0].x > 34 && M[0].x < 40) after.push(Math.abs(M[0].z - M[1].z));
      }
      const reformed = after.length ? after.reduce((a, b) => a + b) / after.length : 0;
      const through = M.every((p) => p.x > 40), pass = passed && through && !wallHit && maxSep < 2.2 && near(reformed, sp, 0.15);
      return { pass, info: { headOnMinDist: +minD.toFixed(2), contactAt: 2 * R, passed, pairThroughDoor: through, maxSeparation: +maxSep.toFixed(2), spacingAfter: +reformed.toFixed(2), wallHit } };
    },
  },
  {
    name: 'peds_evening_hour_walls_and_cars', tag: 'F',
    covers: ['crowd_cap', 'crowd_radius', 'crowd_full', 'yield_ttc', 'visit_harbour', 'visit_old', 'visit_village', 'visit_rural'],
    run() {
      // an hour at the harbour at the evening peak, a car driving up and down the front, the player walking along it:
      // nobody is ever inside a building footprint, the crowd stays at its cap, people cross, and step aside for the car
      const isl = island(), peds = createPeds({ isl, buildings: town(), cast: CAST, seed: 21 }), env = makeEnv(HARBOUR.x, HARBOUR.z, 18 * 60 + 30, true), dt = 1 / 30;
      let inside = 0, minCount = Infinity, maxCount = 0, sumMs = 0, worstMs = 0; const t0 = typeof performance !== 'undefined' ? performance : Date;
      for (let k = 0; k < 3600 * 30; k++) {
        const ph = k * dt / 600; env.player.x = HARBOUR.x + 60 * Math.sin(ph); env.player.z = HARBOUR.z + 25 * Math.sin(ph); env.leads[0].x = env.player.x; env.leads[0].z = env.player.z;
        env.clock = 18 * 60 + 30 + k * dt / 60 * 30 % 60;   // the game clock runs 30 times faster: keep it inside the peak hour
        env.moveCar(dt);
        const a = t0.now(); peds.step(dt, env); const ms = t0.now() - a; sumMs += ms; if (k > 30) worstMs = Math.max(worstMs, ms);
        if (k % 150 === 0) { for (const p of peds.people) if (p.active && peds.insideBuilding(p.x, p.z, 0)) inside++; if (k > 300) { minCount = Math.min(minCount, peds.count()); maxCount = Math.max(maxCount, peds.count()); } }
      }
      const s = peds.stats();
      // density: the harbour draws more people than a country road at this hour
      const harbour = peds.debug.census(HARBOUR.x, HARBOUR.z), country = peds.debug.census(-1100, 0);
      const pass = inside === 0 && minCount >= pv('crowd_cap') * 0.75 && maxCount <= pv('crowd_cap') && s.crossings > 5 && s.yields > 5 && harbour.target > country.target && harbour.rEff <= pv('crowd_radius');
      return { pass, info: { insideSamples: inside, minCount, maxCount, crossings: s.crossings, yields: s.yields, carHits: s.carHits, contacts: s.contacts, spawned: s.spawned, harbourTarget: +harbour.target.toFixed(1), countryTarget: +country.target.toFixed(1), meanStepMs: +(sumMs / (3600 * 30)).toFixed(3), worstStepMs: +worstMs.toFixed(2) } };
    },
  },
  {
    name: 'peds_flight_speed_and_delay', tag: 'S',
    covers: ['flight_speed', 'flight_speed_range', 'flight_delay', 'flight_delay_mean', 'flight_delay_mode'],
    run() {
      const rng = makeRng(17), N = 40000; let s = 0, s2 = 0, lo = Infinity, hi = 0;
      for (let k = 0; k < N; k++) { const v = drawFlightSpeed(rng); s += v; s2 += v * v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const mean = s / N, sd = Math.sqrt(s2 / N - mean * mean), [m0, sd0] = pv('flight_speed'), [r0, r1] = pv('flight_speed_range');
      // delays: their mean follows the measured table, so it shrinks as the danger gets stronger
      const meanAt = (sev) => { let a = 0; for (let k = 0; k < 20000; k++) a += drawReactionDelay(sev, rng); return a / 20000; };
      const d0 = meanAt(0), d4 = meanAt(0.4), d8 = meanAt(0.8), d10 = meanAt(1);
      const pass = near(mean, m0, 0.03) && near(sd, sd0, 0.04) && lo >= r0 && hi <= r1 && near(d0, meanDelay(0), 0.6) && near(d0, 21.7, 0.8) && near(d4, 5.0, 0.3) && d0 > d4 && d4 > d8 && d8 > d10 && d10 < 1;
      return { pass, info: { mean: +mean.toFixed(3), sd: +sd.toFixed(3), min: +lo.toFixed(2), max: +hi.toFixed(2), delayWeak: +d0.toFixed(2), delay04: +d4.toFixed(2), delay08: +d8.toFixed(2), delayViolent: +d10.toFixed(2) } };
    },
  },
  {
    name: 'peds_onlookers_and_flight_in_town', tag: 'F',
    covers: ['bystanders', 'conflict_min', 'watch_dist'],
    run() {
      // a fight at the harbour: no more than the measured 16 onlookers gather, at about the watching distance; then a
      // danger: people flee, faster than they walk, after a delay
      const isl = island(), peds = createPeds({ isl, buildings: town(), cast: CAST, seed: 5 }), env = makeEnv(HARBOUR.x, HARBOUR.z, 18 * 60 + 30), dt = 1 / 30;
      for (let k = 0; k < 30 * 20; k++) peds.step(dt, env);
      const fx = HARBOUR.x, fz = HARBOUR.z; peds.alarm(fx, fz, 40, 0.3, 'fight');
      for (let k = 0; k < 30 * 40; k++) peds.step(dt, env);
      const watchers = peds.people.filter((p) => p.active && p.react === 2), dists = watchers.map((p) => Math.hypot(p.x - fx, p.z - fz)), meanD = dists.length ? dists.reduce((a, b) => a + b) / dists.length : 0;
      peds.alarm(fx, fz, 50, 0.9, 'danger');
      let fled = 0, maxSpeed = 0, firstMove = Infinity;
      for (let k = 0; k < 30 * 15; k++) { peds.step(dt, env); for (const p of peds.people) if (p.active && p.react === 4) { fled = Math.max(fled, 1); maxSpeed = Math.max(maxSpeed, p.speed); firstMove = Math.min(firstMove, k * dt); } }
      const s = peds.stats();
      const pass = watchers.length > 0 && watchers.length <= pv('bystanders') && within(meanD, pv('watch_dist') * 0.6, pv('watch_dist') * 1.6) && fled > 0 && maxSpeed > 1.6 && firstMove < 5 && s.fleeing + s.walking > 0;
      return { pass, info: { watchers: watchers.length, meanWatchDist: +meanD.toFixed(2), fleeingNow: s.fleeing, maxFleeSpeed: +maxSpeed.toFixed(2), firstFleeAfter: +firstMove.toFixed(2) } };
    },
  },
  {
    name: 'peds_seats_used_and_left', tag: 'F',
    covers: ['cafe_seat_share', 'sit_minutes'],
    run() {
      // benches along the seaward edge of the harbour road: some are taken at the evening peak, never by two people,
      // and people get up and leave again within a few sit_minutes
      const isl = island(), road = isl.roads.find((r) => r.id === 'via_marina'), seats = [];
      for (const p of road.pts) if (p.x > 60 && p.x < 260 && seats.length < 40) { const k = road.pts.indexOf(p), q = road.pts[k + 1] || p, L = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L, s = isl.coastDist(p.x + nx * 6, p.z + nz * 6) < isl.coastDist(p.x - nx * 6, p.z - nz * 6) ? 1 : -1; seats.push({ x: p.x + nx * s * (road.width / 2 + 1.2), y: 2, z: p.z + nz * s * (road.width / 2 + 1.2), yaw: Math.atan2(-nx * s, -nz * s), kind: 'bench' }); }
      const peds = createPeds({ isl, buildings: town(), cast: CAST, seed: 8 }); peds.setSeats(seats);
      const env = makeEnv(HARBOUR.x, HARBOUR.z, 18 * 60 + 30), dt = 1 / 30;
      let maxSit = 0, doubled = false, leftSeat = 0; const seen = new Map();
      for (let k = 0; k < 30 * 60 * 4; k++) {
        peds.step(dt, env);
        if (k % 30 === 0) {
          const taken = new Map(); let sitting = 0;
          for (const p of peds.people) if (p.active && p.seat >= 0) { sitting++; if (taken.has(p.seat)) doubled = true; taken.set(p.seat, p.i); if (!seen.has(p.i)) seen.set(p.i, p.seat); }
          for (const [i] of seen) { const p = peds.people[i]; if (!p.active || p.seat < 0) { leftSeat++; seen.delete(i); } }
          maxSit = Math.max(maxSit, sitting);
        }
      }
      const pass = maxSit > 0 && maxSit <= seats.length && !doubled && leftSeat > 0;
      return { pass, info: { seats: seats.length, maxSitting: maxSit, twoOnOneSeat: doubled, leftTheirSeat: leftSeat } };
    },
  },
  {
    name: 'peds_walkways_used', tag: 'F',
    covers: ['stroll_shore', 'group_spacing'],
    run() {
      // a raised promenade (30 cm above the road) along the seaward side of the harbour road, as the set dressing
      // publishes it: walkers join it at its ends, stroll on it at its own height, and never stand in the water
      const isl = island(), road = isl.roads.find((r) => r.id === 'via_marina'), pts = [];
      for (const p of road.pts) {
        if (p.s < 800 || p.s > 1000) continue; const k = road.pts.indexOf(p), q = road.pts[k + 1] || p, L = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / L, nz = (q.x - p.x) / L;
        const sea = isl.coastDist(p.x + nx * 6, p.z + nz * 6) < isl.coastDist(p.x - nx * 6, p.z - nz * 6) ? 1 : -1; pts.push({ x: p.x + nx * sea * 6, y: p.y + 0.3, z: p.z + nz * sea * 6 });
      }
      const peds = createPeds({ isl, buildings: town(), cast: CAST, seed: 12, paths: [{ kind: 'promenade', width: 3, pts }] }), env = makeEnv(HARBOUR.x, HARBOUR.z, 18 * 60 + 30), dt = 1 / 30;
      let onWalk = 0, badY = 0, wet = 0;
      for (let k = 0; k < 30 * 120; k++) {
        peds.step(dt, env);
        if (k % 30) continue;
        for (const p of peds.people) {
          if (!p.active) continue;
          if (p.onWalk && Math.abs(p.x - p.hx) < 0.01 && Math.abs(p.z - p.hz) < 0.01) { onWalk++; let w = pts[0], bd = Infinity; for (const q of pts) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; w = q; } } if (Math.abs(p.y - p.gy - w.y) > 0.05) badY++; }
          if (isl.coastDist(p.x, p.z) < -2) wet++;
        }
      }
      const pass = onWalk > 50 && badY === 0 && wet === 0;
      return { pass, info: { samplesOnWalkway: onWalk, wrongHeight: badY, inTheWater: wet, walkwayPoints: pts.length } };
    },
  },
  {
    name: 'peds_promenade_not_carriageway', tag: 'F',
    covers: ['walkway_cost'],
    run() {
      // the harbour at 18:30 with the set dressing's promenade (data/dressing.js): walkers beside it use it, and only a
      // few walk in the Via Marina carriageway alongside (people crossing it are not counted)
      const isl = island(), prom = DRESSING.paths.find((w) => w.kind === 'promenade'), vm = isl.roads.find((r) => r.id === 'via_marina');
      if (!prom) return { pass: false, info: { error: 'no promenade in data/dressing.js' } };
      const segD = (x, z, P) => { let bd = Infinity; for (let k = 0; k + 1 < P.length; k++) { const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)); bd = Math.min(bd, Math.hypot(x - a.x - dx * t, z - a.z - dz * t)); } return bd; };
      const peds = createPeds({ isl, buildings: town(), cast: CAST, seed: 9, paths: DRESSING.paths, surfaceAt: (x, z) => dressingSurface(DRESSING, x, z) });
      peds.setSeats(DRESSING.seats); peds.setObstacles(DRESSING.obstacles);
      const env = makeEnv(196, -775, 18 * 60 + 30), dt = 1 / 30;
      let road = 0, onProm = 0, between = 0, wrongY = 0, maxErr = 0;   // between: neither (the shoulder, a lane end)
      for (let k = 0; k < 30 * 180; k++) {
        peds.step(dt, env);
        if (k < 30 * 30 || k % 30) continue;
        for (const p of peds.people) {
          if (!p.active || p.seat >= 0) continue; const g = peds.groups[p.g]; if (g.mode === 2 || g.mode === 3) continue;   // kerb, crossing
          const dp = segD(p.x, p.z, prom.pts), dr = segD(p.x, p.z, vm.pts); if (dp > 35) continue;   // the stretch beside the promenade
          // the carriageway; the promenade's paving (the dressing's paved surface, at its height); anything else
          const surf = dressingSurface(DRESSING, p.x, p.z);
          if (dr < vm.width / 2) road++; else if (surf !== null) { onProm++; const e = Math.abs(p.y - surf); maxErr = Math.max(maxErr, e); if (e > 0.15) wrongY++; } else between++;
        }
      }
      const all = road + onProm + between, share = road / Math.max(1, all);
      const pass = all > 500 && share < 0.2 && onProm / all > 0.5 && wrongY === 0;
      return { pass, info: { carriageway: road, promenade: onProm, elsewhere: between, shareInCarriageway: +(100 * share).toFixed(1), shareOnPromenade: +(100 * onProm / Math.max(1, all)).toFixed(1), wrongHeight: wrongY, maxHeightError: +maxErr.toFixed(3), links: peds.debug.links } };
    },
  },
  {
    name: 'peds_pause_waits', tag: 'F',
    covers: [],
    run() {
      // someone asked to wait (a fare who hailed a taxi) stands where they are while the wait is renewed, and walks on
      // once it is not; someone who has gone cannot be asked
      const isl = island(), peds = createPeds({ isl, buildings: town(), cast: CAST, seed: 5 }), env = makeEnv(HARBOUR.x, HARBOUR.z, 18 * 60 + 30), dt = 1 / 30;
      for (let k = 0; k < 30 * 20; k++) peds.step(dt, env);
      const who = peds.people.find((p) => p.active && !p.held && p.react === 0 && p.seat < 0 && p.speed > 0.8);
      if (!who) return { pass: false, info: { why: 'nobody walking' } };
      const uid = who.uid, x0 = who.x, z0 = who.z; let asked = true, drift = 0;
      for (let k = 0; k < 30 * 10; k++) { asked = peds.pause(uid, 2, 1, 0) && asked; peds.step(dt, env); drift = Math.max(drift, Math.hypot(who.x - x0, who.z - z0)); }
      const reactHeld = who.react;
      for (let k = 0; k < 30 * 8; k++) peds.step(dt, env);
      const walked = Math.hypot(who.x - x0, who.z - z0), gone = peds.pause(-7, 2);
      const pass = asked && drift < 0.5 && reactHeld === 1 && who.react === 0 && walked > 2 && gone === false;
      return { pass, info: { driftWhileWaiting: +drift.toFixed(2), walkedAfter: +walked.toFixed(2), asked, reactAfter: who.react } };
    },
  },
];

void ANIM;
