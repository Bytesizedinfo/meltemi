// The two jobs, as pure state machines: the game's system (js/game/systems/economy.js) drives them with the real world
// (the crowd's people, the lead's car or scooter, the police) and the Node bot (workShift, js/test/tests_economy.js)
// with points on the traffic's street graph. Pure module; nothing is allocated per step while nothing happens.
//   const J = createJob('taxi' | 'deliver', lead, seed)   plain JSON (saved as it is; restoreJob(o) reads it back)
//   stepJob(J, dt, s, hooks) -> null | 'fare' | 'gone' | 'board' | 'paid' | 'lost' | 'box' | 'drop' | 'late'
//     s: { x, z, v (m/s), ok (the right vehicle: the lead's own car for the taxi, a scooter or on foot for deliveries),
//          stop (a red heat diamond: the fare ends unpaid), crash, gmin (game minutes this step), date [y, m, d],
//          minute (the street clock), holiday }
//     hooks: fare(J) (put a waiting fare at J.ax, J.az, J.who: false if none), where(J) (move J.ax, J.az to them: false
//            once they have gone), dest(J) (J.bx, J.bz), board(J), alight(J, paid), door(J) (a door for the box:
//            J.bx, J.bz), depot(J) (the nearest depot: J.ax, J.az)
//   Taxi: wait (the next fare comes at a rate that follows the traffic curve) -> pickup (stop beside them) -> ride (the
//     meter: distance above the tariff's crossover speed, waiting minutes below; paid on arrival, lost on a crash, a red
//     heat diamond or the lead leaving the car) -> wait. Deliveries: depot (stop there: a box and a door) -> carry
//     (the time allowed follows from the distance; at the door: pay per drop, a tip when early; too late: unpaid) -> depot.
//   jobRand(J) -> 0..1 (seeded by the job, saved with it); isCrash(v0, v1, dt); deliveryTime(m) -> s; frontDoors(buildings, laneAt) -> Float32Array [x, z, ...] in front of street doors;
//   pickDoor(doors, x, z, rMin, rMax, u) -> index or -1
//   workShift(kind, G, opts) -> { earned, n, hours, perHour, ratio } the bot: a shift on the street graph G
import { register, C, pv } from '../params.js';
import { makeRng } from '../rng.js';
import { trafficVolume } from '../traffic/traffic.js';
import { routeLanes, routeAnyWay, makePath } from '../police/pursuit.js';
import { taxiFare, taxiCrossover, price } from './prices.js';

register({}, {
  job_near: C(7, 'm', 'art_parere9', 'ESTIMATE: close enough to a waiting fare, a destination, a door or the depot (beside the kerb, a car length)', [3, 12]),
  job_stopped: C(1.5, 'm/s', 'art_parere9', 'ESTIMATE: stopped enough for a fare to get in or out or a box to change hands (a walk counts)', [0.5, 3]),
  taxi_fares_peak: C(3, 'fares per game hour', 'art_parere9', 'ESTIMATE: fares that come at the traffic curve\'s peak; through the day the rate follows the curve (trafficVolume)', [1, 6]),
  taxi_hail_r: C(12, 'm', 'art_parere9', 'ESTIMATE: a waiting fare walks over to a taxi stopped this close (across a pavement and a lane)', [6, 20]),
  taxi_pick_r: C(220, 'm', 'art_parere9', 'ESTIMATE: a waiting fare is found at most this far from the taxi', [100, 400]),
  taxi_trip_min: C(400, 'm', 'art_parere9', 'ESTIMATE: the shortest ride, straight line from the pickup', [200, 800]),
  taxi_trip_max: C(2500, 'm', 'art_parere9', 'ESTIMATE: the longest ride, straight line (the island is about 4 km across)', [1500, 4000]),
  taxi_crash: C(20, 'm/s2', 'nist_g', 'ESTIMATE: a deceleration this hard is a crash, not braking (about twice the 1 g tyres give)', [12, 40]),
  taxi_crash_dv: C(5, 'm/s', 'nist_g', 'ESTIMATE: a crash loses at least this much speed at once (18 km/h): a kerb, a step or a wall touched at walking pace is not one', [3, 8]),
  deliv_r_min: C(120, 'm', 'businessonline_riders', 'ESTIMATE: the nearest door a box goes to from the depot', [60, 250]),
  deliv_r_max: C(600, 'm', 'businessonline_riders', 'ESTIMATE: the farthest door (a short-haul bar delivery)', [300, 1000]),
  deliv_speed: C(5, 'm/s', 'businessonline_riders', 'ESTIMATE: a rider\'s door-to-door average in the old town (scooter, stops, the last metres on foot); sets the time allowed', [3, 8]),
  deliv_detour: C(1.4, 'ratio', 'businessonline_riders', 'ESTIMATE: street distance over straight-line distance', [1.2, 1.7]),
  deliv_handle: C(40, 's', 'businessonline_riders', 'ESTIMATE: time allowed for the two ends (taking the box, the door)', [20, 90]),
  deliv_tip: C(1, 'EUR', 'businessonline_riders', 'ESTIMATE: a tip for an early drop', [0.5, 2]),
  deliv_early: C(0.3, 'fraction', 'businessonline_riders', 'ESTIMATE: early means at least this share of the time allowed still left', [0.15, 0.5]),
  job_hour_ratio: C(0.3, 'x wage', 'leggeinchiaro_ccnl', 'ESTIMATE: an hour of either job on the street clock earns this share of the level-5 hourly wage (eur_wage_hour); the bots must land in the range. Below one: a game hour is 2 real minutes at the default time scale while the vehicles move at real speed and the tariff and the pay per drop are the real ones, so an hour of work covers about 1 km of street', [0.1, 1]),
  bot_speed_share: C(0.7, 'fraction', 'art_parere9', 'ESTIMATE: the share of a street\'s speed (its limit and corners) the bots keep on average: starts, junctions, traffic', [0.5, 0.9]),
});

export function createJob(kind, lead, seed = 1) {
  return { kind, lead, phase: kind === 'taxi' ? 'wait' : 'depot', next: 0, seed: seed | 0, k: 0, who: -1, ax: 0, az: 0, bx: 0, bz: 0,
    km: 0, wait: 0, t: 0, tAll: 0, n: 0, earned: 0, last: 0, tip: 0, why: '' };
}
export function restoreJob(o) {
  if (!o || (o.kind !== 'taxi' && o.kind !== 'deliver')) return null;
  const J = createJob(o.kind, o.lead, o.seed);
  for (const k of Object.keys(J)) if (o[k] !== undefined && typeof o[k] === typeof J[k]) J[k] = o[k];
  return J;
}
const draw = (J) => makeRng((J.seed + Math.imul(++J.k, 0x9e3779b1)) | 0).next();   // a fresh draw per event (saved: seed, k)
export const jobRand = draw;   // 0..1, for the game's own picks (a destination, a door)
export function nextFare(J, date, minute) {
  const rate = pv('taxi_fares_peak') * Math.max(0.05, trafficVolume(date, minute));   // fares per game hour
  J.next = -(60 / rate) * Math.log(1 - draw(J) * 0.999);
}
// a crash, not braking: the speed fell faster than taxi_crash (m/s per s) between two steps, and by taxi_crash_dv at least
export const isCrash = (v0, v1, dt) => v0 - v1 > Math.max(pv('taxi_crash') * dt, pv('taxi_crash_dv'));
export const deliveryTime = (m) => pv('deliv_handle') + m * pv('deliv_detour') / pv('deliv_speed');
const at = (s, x, z, r = pv('job_near')) => (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z) < r * r;

export function stepJob(J, dt, s, h) {
  const still = s.v < pv('job_stopped');
  if (J.kind === 'taxi') {
    if (J.phase === 'wait') {
      J.next -= s.gmin; if (J.next > 0) return null;
      if (!h.fare(J)) { J.next = 0.5; return null; }
      J.phase = 'pickup'; J.t = 0; return 'fare';
    }
    if (J.phase === 'pickup') {
      J.t += dt;
      if (h.where && !h.where(J)) { J.phase = 'wait'; J.why = 'gone'; nextFare(J, s.date, s.minute); return 'gone'; }
      if (!s.ok || !still || !at(s, J.ax, J.az, pv('taxi_hail_r'))) return null;   // they walk over to a taxi stopped near
      if (!h.dest(J)) { J.phase = 'wait'; J.why = 'nowhere'; nextFare(J, s.date, s.minute); return 'gone'; }
      if (h.board) h.board(J);
      J.phase = 'ride'; J.km = 0; J.wait = 0; J.t = 0; return 'board';
    }
    if (s.crash || s.stop || !s.ok) {
      J.why = s.crash ? 'crash' : s.stop ? 'police' : 'left'; if (h.alight) h.alight(J, false);
      J.phase = 'wait'; nextFare(J, s.date, s.minute); return 'lost';
    }
    J.t += dt;
    if (s.v > taxiCrossover()) J.km += s.v * dt / 1000; else J.wait += dt / 60;   // the meter's two tariffs
    if (!still || !at(s, J.bx, J.bz)) return null;
    J.last = taxiFare(J.km, J.wait, { holiday: s.holiday }); J.earned = Math.round((J.earned + J.last) * 100) / 100; J.n++;
    if (h.alight) h.alight(J, true);
    J.phase = 'wait'; nextFare(J, s.date, s.minute); return 'paid';
  }
  if (J.phase === 'depot') {
    if (!s.ok || !still || !at(s, J.ax, J.az) || !h.door(J)) return null;
    J.tAll = J.t = deliveryTime(Math.hypot(J.bx - J.ax, J.bz - J.az)); J.phase = 'carry'; return 'box';
  }
  J.t -= dt;
  if (J.t <= 0) { J.phase = 'depot'; J.why = 'late'; h.depot(J); return 'late'; }
  if (!s.ok || !still || !at(s, J.bx, J.bz)) return null;
  J.tip = J.t >= pv('deliv_early') * J.tAll ? pv('deliv_tip') : 0; J.last = price('delivery') + J.tip;
  J.earned = Math.round((J.earned + J.last) * 100) / 100; J.n++;
  J.phase = 'depot'; h.depot(J); return 'drop';
}

// a point a metre in front of each building's front door (local +z is the facade's outward normal) that the street
// reaches: laneAt(x, z) -> { lat } | null (the traffic's lane graph) within maxLat metres; all fronts without laneAt
export function frontDoors(buildings, laneAt = null, maxLat = 12) {
  const out = [];
  for (const b of buildings) {
    if (b.open !== undefined && !(b.open & 1)) continue;
    const x = b.x + Math.sin(b.yaw) * (b.d / 2 + 1), z = b.z + Math.cos(b.yaw) * (b.d / 2 + 1);
    if (laneAt) { const l = laneAt(x, z); if (!l || Math.abs(l.lat) > maxLat) continue; }
    out.push(x, z);
  }
  return Float32Array.from(out);
}
export function pickDoor(D, x, z, rMin, rMax, u) {
  let n = 0; const a = rMin * rMin, b = rMax * rMax;
  for (let i = 0; i < D.length; i += 2) { const d = (D[i] - x) * (D[i] - x) + (D[i + 1] - z) * (D[i + 1] - z); if (d >= a && d <= b) n++; }
  if (!n) return -1;
  let k = Math.min(n - 1, Math.floor(u * n));
  for (let i = 0; i < D.length; i += 2) { const d = (D[i] - x) * (D[i] - x) + (D[i + 1] - z) * (D[i + 1] - z); if (d >= a && d <= b && k-- === 0) return i / 2; }
  return -1;
}

// ---- the bot: a shift worked on the street graph, driving each leg over the lanes at a share of their speed ----
//   opts: { x, z (where the shift starts), hours, start (minute of the day), date, seed, doors, depots [[x, z], ...],
//           timeScale (game seconds per real second: the game's default, js/game/shell.js), dt }
export function workShift(kind, G, o) {
  const share = pv('bot_speed_share'), ts = o.timeScale || 30, dt = o.dt || 0.5, hours = o.hours || 1, path = makePath();
  const J = createJob(kind, 'lena', o.seed || 7), rng = makeRng((o.seed || 7) * 7 + 1), D = o.doors;
  const s = { x: o.x, z: o.z, v: 0, ok: true, stop: false, crash: false, gmin: dt * ts / 60, date: o.date, minute: o.start || 600, holiday: false };
  const near = (x, z, rMin, rMax) => { const i = pickDoor(D, x, z, rMin, rMax, rng.next()); return i < 0 ? null : i; };
  const hooks = {
    fare(J) { const i = near(s.x, s.z, 20, pv('taxi_pick_r')); if (i === null) return false; J.ax = D[2 * i]; J.az = D[2 * i + 1]; return true; },
    dest(J) { const i = near(J.ax, J.az, pv('taxi_trip_min'), pv('taxi_trip_max')); if (i === null) return false; J.bx = D[2 * i]; J.bz = D[2 * i + 1]; return true; },
    door(J) { const i = near(J.ax, J.az, pv('deliv_r_min'), pv('deliv_r_max')); if (i === null) return false; J.bx = D[2 * i]; J.bz = D[2 * i + 1]; return true; },
    depot(J) { let best = 1e18; for (const [x, z] of o.depots) { const d = Math.hypot(x - s.x, z - s.z); if (d < best) { best = d; J.ax = x; J.az = z; } } },
  };
  if (kind !== 'taxi') hooks.depot(J);
  const end = s.minute + hours * 60, events = {};
  let tx = NaN, tz = NaN, along = 0, idx = 0, legs = 0, metres = 0;
  while (s.minute < end) {
    const goA = kind === 'taxi' ? J.phase === 'pickup' : J.phase === 'depot', goB = kind === 'taxi' ? J.phase === 'ride' : J.phase === 'carry';
    const gx = goA ? J.ax : goB ? J.bx : NaN, gz = goA ? J.az : goB ? J.bz : NaN;
    if ((goA || goB) && (gx !== tx || gz !== tz)) {
      tx = gx; tz = gz; along = 0; idx = 0; legs++;
      if (!routeLanes(G, s.x, s.z, gx, gz, path, true) && !routeAnyWay(G, s.x, s.z, gx, gz, path)) { const P = path.pool; P[0].x = s.x; P[0].z = s.z; P[0].s = 0; P[0].vmax = 8; P[1].x = gx; P[1].z = gz; P[1].s = Math.hypot(gx - s.x, gz - s.z); P[1].vmax = 8; path.pts.length = 0; path.pts.push(P[0], P[1]); path.length = P[1].s; }
    }
    s.v = 0;
    if ((goA || goB) && along < path.length) {
      const P = path.pts; while (idx < P.length - 2 && P[idx + 1].s <= along) idx++;
      s.v = Math.max(1, share * P[idx].vmax); along = Math.min(path.length, along + s.v * dt); metres += s.v * dt;
      while (idx < P.length - 2 && P[idx + 1].s <= along) idx++;
      const a = P[idx], b = P[idx + 1], f = b.s > a.s ? Math.min(1, (along - a.s) / (b.s - a.s)) : 1;
      s.x = a.x + (b.x - a.x) * f; s.z = a.z + (b.z - a.z) * f;
    }
    const e = stepJob(J, dt, s, hooks); if (e) events[e] = (events[e] || 0) + 1;
    if (!goA && !goB) { tx = tz = NaN; }
    s.minute += s.gmin;
  }
  const perHour = J.earned / hours;
  return { earned: J.earned, n: J.n, hours, perHour: Math.round(perHour * 100) / 100, ratio: perHour / price('wage_hour'), events, legs, km: Math.round(metres) / 1000 };
}
