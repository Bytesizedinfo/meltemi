// Police tests: staffing by shift, reporting rates by offence against ISTAT, description accuracy against the
// distance and light curves (Nyman et al. 2019), at most two pursuing units and the call-off, the search area's growth,
// gossip and its fading detail, custody hours against the statute, routing over the island's lanes, and three Node bot
// scenarios on a mock world: an assault ending in an arrest, a car theft escaped by changing car, a thief caught at the
// port checkpoint. The scenarios run the same model the game runs (js/sim/police/brain.js) with a scripted player.
import { P as PARAMS, pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { idAccuracy, idQuality, distShare, colourSeen, ambientLux, describe, reportRate, matchScore, createKnowledge, createOcclusion } from '../sim/police/knowledge.js';
import { roster, UNIT_DEFS, onRoster } from '../sim/police/force.js';
import { pursuitRisk, searchRadius, routeLanes, routeAnyWay, makePath, pickPursuers } from '../sim/police/pursuit.js';
import { chargesFor, custody, CHARGES, struggle } from '../sim/police/justice.js';
import { createPolice } from '../sim/police/brain.js';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { buildLanes } from '../sim/traffic/lanes.js';
import { within, near } from './util.js';

// run with a parameter set to another value inside its range, then put it back
function withParams(over, fn) { const old = {}; for (const k in over) { old[k] = PARAMS[k].v; PARAMS[k].v = over[k]; } try { return fn(); } finally { for (const k in old) PARAMS[k].v = old[k]; } }

// ---- a mock world: open ground, optional walls, a crowd of bystanders, a scripted player ----
function mockWorld({ x = 400, z = 0, clock = 600, lux = 10000, people = 12, walls = [], laneWidth = 6, peopleNear = 2 } = {}) {
  const W = { pl: { x, z, who: 'Lena', sex: 'f', outfit: 'white', vkind: null, vcolour: null, plate: null, inCar: false, speed: 0, hidden: false }, people: [], lux, clock, grap: null, cust: [], laneWidth, peopleNear, grapOutcome: 'cuffed', resist: false, pulled: 0 };
  for (let i = 0; i < people; i++) { const a = i * 2.4, r = 5 + i; W.people.push({ key: i + 1, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, fx: -Math.cos(a), fz: -Math.sin(a) }); }
  const occ = createOcclusion(walls);
  W.adapter = {
    player(o) { const p = W.pl; o.x = p.x; o.z = p.z; o.who = p.who; o.sex = p.sex; o.outfit = p.outfit; o.vkind = p.vkind; o.vcolour = p.vcolour; o.plate = p.plate; o.inCar = p.inCar; o.speed = p.speed; o.hidden = p.hidden; return o; },
    los: (a, b, c, d) => occ.clear(a, b, c, d), lux: () => W.lux,
    observers(px, pz, r, cb) { for (const q of W.people) if (Math.hypot(q.x - px, q.z - pz) <= r) cb(q.key, q.x, q.z, q.fx, q.fz); },
    personAt(k, o) { const q = W.people.find((p) => p.key === k); if (!q) return false; o.x = q.x; o.z = q.z; return true; },
    peopleNear: () => W.peopleNear, roadAt: () => ({ limit: 50, width: W.laneWidth }), zoneName: () => 'the harbour',
    grapple(u, done) { W.grap = { done, t: 3 }; },
    pullOut() { W.pulled++; W.pl.inCar = false; W.pl.speed = 0; W.pl.vkind = W.pl.vcolour = W.pl.plate = null; },
    custody(res, ch) { W.cust.push({ res, ch }); W.clock = res.releaseClock % 1440; },
  };
  // advance the world and the police by dt (s); the game clock runs timeScale 30
  W.run = (P, seconds, dt = 0.1, each = null) => {
    for (let t = 0; t < seconds; t += dt) {
      W.clock = (W.clock + dt * 30 / 60) % 1440;
      if (W.grap) { W.grap.t -= dt; if (W.grap.t <= 0) { const g = W.grap; W.grap = null; g.done(W.grapOutcome, W.resist); } }
      if (each && each(t) === false) return t;
      P.step(dt, W.clock);
    }
    return seconds;
  };
  return W;
}
const ANCH = [[0, 0], [300, 0], [0, 300], [600, 0]], FERRY = { x: 600, z: 0, w: 16, l: 18 };
const newPolice = (W, seed = 1, extra = {}) => createPolice({ seed, adapter: W.adapter, station: [0, 0], anchors: ANCH, ferry: FERRY, ...extra });
// move the player toward (tx, tz) at v m/s for dt
const walk = (pl, tx, tz, v, dt) => { const dx = tx - pl.x, dz = tz - pl.z, d = Math.hypot(dx, dz); if (d < 1e-3) { pl.speed = 0; return true; } const s = Math.min(d, v * dt); pl.x += dx / d * s; pl.z += dz / d * s; pl.speed = v; return d <= v * dt; };

let SHARED = null;
const island = () => SHARED || (SHARED = (() => { const isl = buildIsland(ISLAND), buildings = unpackTown(TOWN); return { isl, buildings, G: buildLanes(isl, { buildings }) }; })());

export const TESTS_POLICE = [
  {
    // every hour of the day, across the staffing range: one car and two officers at night with nobody at the desk,
    // a desk and at least one car by day, municipal police only in their hours, never more than the staff
    name: 'police_staffing', tag: 'F', covers: ['cc_staff', 'cc_shifts', 'cc_night', 'pm_staff', 'pm_start', 'pm_end', 'cg_boats'],
    run() {
      const bad = []; let combos = 0;
      for (const staff of [8, 10, 12]) for (const shifts of [3, 4]) for (const pm of [6, 8, 10]) withParams({ cc_staff: staff, cc_shifts: shifts, pm_staff: pm }, () => {
        combos++; let perDay = 0;
        for (let h = 0; h < 24; h++) {
          const R = roster(h * 60 + 30);
          if (R.night && (R.cc !== pv('cc_night') || R.ccCars !== 1 || R.desk !== 0)) bad.push(['night', staff, shifts, h, R]);
          if (!R.night && ((R.desk !== 1 && R.cc >= 3) || R.ccCars < 1 || 2 * R.ccCars + R.desk > R.cc)) bad.push(['day', staff, shifts, h, R]);
          if ((h >= pv('pm_start') && h < pv('pm_end')) !== R.pm > 0) bad.push(['pm hours', h, R.pm]);
          if (R.pm > pm || 2 * (R.pmCars + R.pmFoot) > R.pm) bad.push(['pm', h, R]);
          if (!within(R.boats, 1, 2)) bad.push(['boats', R.boats]);
          if (h % (24 / shifts) === 0) perDay += R.cc;
        }
        if (perDay > staff) bad.push(['over staff', staff, shifts, perDay]);
      });
      const R10 = roster(10 * 60), R3 = roster(3 * 60);
      return { pass: bad.length === 0, info: { combos, bad: bad.slice(0, 4), day10h: R10, night3h: R3, units: UNIT_DEFS.filter((d) => onRoster(d, R10)).map((d) => d.name) } };
    },
  },
  {
    // over many seeded crimes, the share the police hear of matches ISTAT by offence; the delays add up as registered
    name: 'police_report_rates', tag: 'S', covers: ['rep_vehicle_theft', 'rep_assault', 'rep_assault_injury', 'rep_bag_snatch', 'rep_hit_person', 'rep_dangerous', 'call_delay', 'call_spread', 'call_answer', 'call_process', 'call_relay', 'discover_min'],
    run() {
      const W = mockWorld({ people: 0, x: 5000 }), N = 5000, out = {}, bad = [];
      const kinds = [['theft_vehicle', 0.5, 'rep_vehicle_theft'], ['assault', 0.3, 'rep_assault'], ['assault', 0.7, 'rep_assault_injury'], ['bag_snatch', 0.5, 'rep_bag_snatch'], ['hit_person', 0.6, 'rep_hit_person'], ['dangerous_driving', 0.3, 'rep_dangerous']];
      const delays = { call: [], parked: [] };
      for (const [kind, sev, id] of kinds) {
        const P = newPolice(W, 77 + kind.length);
        let n = 0; for (let i = 0; i < N; i++) { const c = P.crime({ kind, severity: sev }); if (c.reported) { n++; (kind === 'theft_vehicle' ? delays.parked : delays.call).push(c.reportAt - c.t); } }
        const rate = n / N, want = pv(id), sd = Math.sqrt(want * (1 - want) / N);
        out[id] = { rate: +rate.toFixed(3), want }; if (Math.abs(rate - want) > 4 * sd + 0.003) bad.push(id);
      }
      const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
      const fixed = pv('call_answer') + pv('call_process') + pv('call_relay'), callMed = med(delays.call) - fixed, parkMin = (med(delays.parked) - fixed) * 30 / 60;
      return { pass: !bad.length && near(callMed, pv('call_delay'), 0.12 * pv('call_delay')) && near(parkMin, pv('discover_min'), 0.12 * pv('discover_min')) && within(pv('call_answer') + pv('call_process') + pv('call_relay') + pv('call_delay'), 60, 180), info: { rates: out, bad, callDelayMedianS: +callMed.toFixed(1), parkedDiscoveryMedianGameMin: +parkMin.toFixed(1), relayChainS: fixed } };
    },
  },
  {
    // the identification model reproduces the field data (20 m in 300, 10 and 0.7 lux; half the above-chance accuracy
    // at 40 m, chance at 100 m), and descriptions drawn from it get worse with distance and dark: colours fade below
    // colour_lux, a whole plate one time in five at best, the make right about model_right of the time
    name: 'police_description_accuracy', tag: 'S', covers: ['id_dist_curve', 'id_acc_20m', 'id_chance', 'colour_right', 'model_right', 'colour_lux', 'plate_recall', 'moon_lux', 'day_lux', 'witness_r'],
    run() {
      const T = pv('id_acc_20m'), fits = T.map(([lux, acc]) => ({ lux, acc, model: +idAccuracy(20, lux).toFixed(3) }));
      const fitOk = fits.every((f) => Math.abs(f.model - Math.max(f.acc, pv('id_chance'))) < 0.015);
      const half = idQuality(40, 300) / idQuality(5, 300), at100 = idAccuracy(100, 300);
      const monotone = [5, 10, 20, 40, 60, 100].every((d, i, a) => !i || idQuality(d, 300) <= idQuality(a[i - 1], 300)) && [300, 30, 10, 3, 0.7, 0.2].every((l, i, a) => !i || idQuality(15, l) <= idQuality(15, a[i - 1]));
      const truth = { who: 'Lena', sex: 'f', outfit: 'red', vkind: 'hatch', vcolour: 'teal', plate: 'VS 417 KL' };
      const rate = (d, lux, f) => { const rng = makeRng(9); let n = 0; const N = 6000; for (let i = 0; i < N; i++) if (describe(rng, truth, { d, lux, role: 'witness' })[f] === truth[f]) n++; return n / N; };
      const r = { who5day: rate(5, 300, 'who'), who30day: rate(30, 300, 'who'), who15dark: rate(15, 0.7, 'who'), outfit5day: rate(5, 3000, 'outfit'), outfitMoon: rate(5, ambientLux(1), 'outfit'), plate5day: rate(5, 3000, 'plate'), plate40: rate(40, 3000, 'plate'), model5day: rate(5, 3000, 'vkind'), vcolour5day: rate(5, 3000, 'vcolour') };
      const ok = fitOk && near(half, 0.5, 0.01) && near(at100, pv('id_chance'), 0.001) && monotone
        && r.who5day > r.who30day && r.who30day > r.who15dark && near(r.outfit5day, pv('colour_right'), 0.03) && r.outfitMoon < 0.1
        && near(r.plate5day, pv('plate_recall'), 0.025) && r.plate40 < r.plate5day && near(r.model5day, pv('model_right'), 0.03) && near(r.vcolour5day, pv('colour_right'), 0.03)
        && near(ambientLux(0), pv('day_lux'), 1) && near(ambientLux(1), pv('moon_lux'), 1e-6) && colourSeen(pv('colour_lux')) === 1 && distShare(pv('witness_r')) > 0;
      return { pass: ok, info: { fits, halfAt40: +half.toFixed(3), at100: +at100.toFixed(3), rates: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(3)])) } };
    },
  },
  {
    // a profile built from good descriptions matches the person and not someone else; changed clothes or a changed
    // car drop the match below the threshold (disguise works), and a change in plain sight of the police is noticed
    // about disguise_noticed of the time
    name: 'police_match_and_disguise', tag: 'S', covers: ['match_threshold', 'plate_read', 'disguise_noticed', 'attention_half'],
    run() {
      const K = createKnowledge(), rng = makeRng(4), truth = { who: 'Lena', sex: 'f', outfit: 'red', vkind: 'hatch', vcolour: 'teal', plate: 'VS 417 KL' };
      for (let i = 0; i < 4; i++) K.merge(describe(rng, truth, { d: 8, lux: 300, role: 'witness' }), 0.8);
      K.merge(describe(rng, truth, { d: 0, lux: 300, role: 'owner' }), 1);
      const lena = { who: 'Lena', sex: 'f', outfit: 'red', vkind: 'hatch', vcolour: 'teal', plate: 'VS 417 KL' };
      const s = { same: matchScore(K.profile, lena, 12, 300), plateFar: matchScore(K.profile, lena, 60, 300), clothes: matchScore(K.profile, { ...lena, outfit: 'black', vkind: null, vcolour: null, plate: null }, 12, 300), otherCar: matchScore(K.profile, { ...lena, outfit: 'black', vkind: 'suv', vcolour: 'grey', plate: 'VS 208 TR' }, 12, 300), nico: matchScore(K.profile, { who: 'Nico', sex: 'm', outfit: 'blue', vkind: null, vcolour: null, plate: null }, 12, 300) };
      const th = pv('match_threshold');
      // the clothes change in sight of a chasing officer: noticed how often?
      let noticed = 0; const N = 3000;
      for (let i = 0; i < N; i++) {
        const W = mockWorld({ people: 0 }), P = newPolice(W, 1000 + i); W.run(P, 0.2);
        P.crime({ kind: 'assault', severity: 0.6 }); W.run(P, 0.5); W.pl.outfit = 'black'; W.run(P, 0.7);
        if (P.events.some((e) => e.type === 'noticed_change')) noticed++;
        if (i > 400 && i % 100 === 0 && Math.abs(noticed / i - pv('disguise_noticed')) < 0.01) { noticed = noticed / i * N; break; }
      }
      // attention halves every attention_half game hours
      const K2 = createKnowledge(); K2.merge(describe(rng, truth, { d: 5, lux: 300, role: 'witness' }), 1); const s0 = K2.strength; K2.decay(pv('attention_half'));
      const ok = s.same >= th && s.plateFar < s.same && s.clothes < th && s.otherCar < th && s.nico < th && near(noticed / N, pv('disguise_noticed'), 0.012) && near(K2.strength / s0, 0.5, 1e-6);
      return { pass: ok, info: { scores: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, +v.toFixed(2)])), threshold: th, noticedShare: +(noticed / N).toFixed(3), halfAfter: +(K2.strength / s0).toFixed(3) } };
    },
  },
  {
    // a suspect in a car seen by every unit: never more than pursuit_units chase, they keep the gap; then a fast run
    // past people in a narrow lane: the control room calls it off after risk_hold, and no chase restarts for callout_cool
    name: 'police_pursuit_limits', tag: 'F', covers: ['pursuit_units', 'follow_gap', 'risk_speed_w', 'risk_people_ref', 'risk_lane_w', 'risk_narrow', 'risk_threshold', 'risk_hold', 'callout_cool', 'car_seen_r', 'respond_speed', 'patrol_speed', 'sight_fov'],
    run() {
      return withParams({ cc_staff: 12, cc_shifts: 3 }, () => {
        const W = mockWorld({ people: 0, x: 250, z: 10, clock: 11 * 60 }), P = newPolice(W, 3);
        W.run(P, 0.2);
        Object.assign(W.pl, { inCar: true, vkind: 'hatch', vcolour: 'red', plate: 'XX 111 YY', speed: 8 });
        P.crime({ kind: 'theft_police_car', severity: 0.8, vehicle: { kind: 'hatch', colour: 'red', plate: 'XX 111 YY' } });
        let maxChasing = 0, minGap = Infinity, chased = false, chaseT = null;
        W.run(P, 60, 0.1, () => {
          walk(W.pl, -1500, 10, 8, 0.1);
          const n = P.units.filter((u) => u.mode === 'pursue' || u.mode === 'arrest').length; maxChasing = Math.max(maxChasing, n); if (n && chaseT === null) chaseT = P.now; if (n) chased = true;
          // once the car has gone past them and they have fallen in behind it (westbound: behind is east): the gap they keep
          if (chaseT !== null && P.now - chaseT > 25) for (const u of P.units) if (u.mode === 'pursue' && u.mounted && u.x > W.pl.x) minGap = Math.min(minGap, Math.hypot(u.x - W.pl.x, u.z - W.pl.z));
        });
        const onDuty = P.units.filter((u) => u.onDuty).length;
        // now dangerous: 120 km/h in a 50 lane 4 m wide with 20 people about
        W.laneWidth = 4; W.peopleNear = 20;
        let calledAt = null; const t0 = P.now;
        W.run(P, 20, 0.1, () => { walk(W.pl, -5000, 10, 33, 0.1); if (calledAt === null && P.events.some((e) => e.type === 'call_off')) calledAt = P.now - t0; });
        const restarts = P.events.filter((e) => e.type === 'chase' && e.t > t0 + (calledAt || 0) + 0.2 && e.t < t0 + (calledAt || 0) + pv('callout_cool')).length;
        const risk = pursuitRisk({ speedKmh: 120, limitKmh: 50, people: 20, laneWidth: 4 }), calm = pursuitRisk({ speedKmh: 45, limitKmh: 50, people: 2, laneWidth: 6 });
        const picked = []; pickPursuers([{ x: 0, z: 0, available: true }, { x: 50, z: 0, available: true }, { x: 10, z: 0, available: false }, { x: 30, z: 0, available: true }], 0, 0, pv('pursuit_units'), picked);
        const ok = chased && onDuty >= 3 && maxChasing <= pv('pursuit_units') && maxChasing >= 1 && minGap >= pv('follow_gap') * 0.95 && calledAt !== null && calledAt >= pv('risk_hold') - 0.6 && calledAt < pv('risk_hold') + 3 && restarts === 0 && risk > pv('risk_threshold') && calm < pv('risk_threshold') && picked.length === pv('pursuit_units') && picked[0].x === 0 && picked[1].x === 30;
        return { pass: ok, info: { onDuty, maxChasing, minGap: +minGap.toFixed(1), calledAfterS: calledAt && +calledAt.toFixed(1), restartsInCooldown: restarts, risk: +risk.toFixed(2), calm: +calm.toFixed(2) } };
      });
    },
  },
  {
    // the search starts at the last known position when contact is lost for lose_t, its radius grows at the
    // registered rate (on foot slower than in a car) up to the cap, and it is given up after search_time
    name: 'police_search_growth', tag: 'F', covers: ['lose_t', 'search_r0', 'search_grow_foot', 'search_grow_car', 'search_r_max', 'search_time', 'sight_range', 'sight_hz'],
    run() {
      const lin = [0, 30, 60, 120].map((t) => +searchRadius(t, true).toFixed(1)), car = [0, 30, 60].map((t) => +searchRadius(t, false).toFixed(1));
      const linOk = lin.every((r, i) => near(r, Math.min(pv('search_r_max'), pv('search_r0') + pv('search_grow_foot') * [0, 30, 60, 120][i]), 1e-6)) && searchRadius(1e5, false) === pv('search_r_max') && car[2] > lin[2];
      const W = mockWorld({ people: 0, x: 380, z: 0 }), P = newPolice(W, 5); W.run(P, 0.2);
      P.crime({ kind: 'assault', severity: 0.6 }); W.run(P, 1);
      // vanish: hidden indoors
      W.pl.hidden = true; const tHide = P.now; let lostAt = null, area0 = null, areaLater = null, endAt = null;
      W.run(P, pv('search_time') + 40, 0.1, () => {
        const s = P.status();
        if (lostAt === null && s.searching) { lostAt = P.now - tHide; area0 = { ...s.area }; }
        if (lostAt !== null && P.now - tHide - lostAt > 59.95 && P.now - tHide - lostAt < 60.05) areaLater = { ...s.area };
        if (lostAt !== null && endAt === null && !s.searching) endAt = P.now - tHide;
      });
      const ok = linOk && lostAt !== null && within(lostAt, pv('lose_t') - 0.5, pv('lose_t') + 1) && area0 && near(area0.r, pv('search_r0'), 0.5) && near(area0.x, 380, 1) && areaLater && near(areaLater.r, pv('search_r0') + 60 * pv('search_grow_foot'), 1) && endAt !== null && near(endAt - lostAt, pv('search_time'), 2);
      return { pass: ok, info: { footR: lin, carR: car, lostAfterS: lostAt && +lostAt.toFixed(1), area0, rAfter60: areaLater && +areaLater.r.toFixed(1), searchLastedS: endAt && +(endAt - lostAt).toFixed(1) } };
    },
  },
  {
    // nobody calls about an assault: the witnesses who would not talk gossip, the talk passes on with fading detail,
    // and an officer on foot who passes a carrier may be told (the crime then becomes known)
    name: 'police_gossip', tag: 'S', covers: ['witness_talks', 'gossip_share', 'gossip_rate', 'gossip_tell', 'rumour_keep', 'rumour_hops', 'witness_fov'],
    run() {
      // the witness split over many crimes: talk vs gossip
      const W0 = mockWorld({ people: 20, x: 5000 }); let talk = 0, wit = 0, carried = 0;
      for (let i = 0; i < 400; i++) { const P = newPolice(W0, 500 + i); const c = P.crime({ kind: 'assault', severity: 0.4 }); wit += c.witnesses; talk += c.descs.length - 1; carried += P.carriers.filter((g) => g.on).length; }
      const talkShare = talk / wit, gossipShare = carried / (wit - talk);
      // quiet crime: only those facing it see it
      const W1 = mockWorld({ people: 20, x: 5000 }); W1.people.forEach((q, i) => { if (i % 2) { q.fx = -q.fx; q.fz = -q.fz; } });
      const P1 = newPolice(W1, 9); const quiet = P1.crime({ kind: 'theft_vehicle', severity: 0.5, vehicle: { kind: 'hatch', colour: 'red', plate: 'AA' } }).witnesses, loud = P1.crime({ kind: 'assault', severity: 0.5 }).witnesses;
      // an unreported assault, a crowd that mingles, a foot patrol walking through it
      let told = null, seed = 1, P2, W2;
      for (; seed < 200 && !told; seed++) {
        W2 = mockWorld({ people: 16, x: 300, z: 200, clock: 10 * 60 }); P2 = newPolice(W2, seed); W2.run(P2, 0.2);
        const pf = P2.units.find((u) => u.name === 'pmf'); pf.x = pf.carX = 2000; pf.z = 2000;
        const c = P2.crime({ kind: 'assault', severity: 0.3 }); if (c.reported || c.seen) continue;
        W2.pl.x = 3000; W2.pl.hidden = true;
        W2.run(P2, 240, 0.25, (t) => { for (const q of W2.people) { q.x += Math.sin(t * 0.3 + q.key) * 0.25; q.z += Math.cos(t * 0.2 + q.key) * 0.25; } if (t > 120) { pf.mode = 'search'; pf.goalX = 300; pf.goalZ = 200; pf.x += (300 - pf.x) * 0.02; pf.z += (200 - pf.z) * 0.02; } });
        told = P2.events.find((e) => e.type === 'told') || null;
      }
      const hops = P2.carriers.reduce((m, g) => Math.max(m, g.hops || 0), 0), keep5 = Math.pow(pv('rumour_keep'), 5.5 / pv('rumour_hops'));
      const ok = near(talkShare, pv('witness_talks'), 0.04) && near(gossipShare, pv('gossip_share'), 0.05) && quiet < loud && told && hops >= 1 && near(keep5, pv('rumour_keep'), 1e-9) && P2.knowledge.has() && P2.crimes.some((c) => c.known);
      return { pass: !!ok, info: { talkShare: +talkShare.toFixed(3), gossipShare: +gossipShare.toFixed(3), quietWitnesses: quiet, loudWitnesses: loud, seed: seed - 1, told, maxHops: hops } };
    },
  },
  {
    // custody: a direct trial at the first hearing hour at least hold_min after the arrest, never beyond the 48 hours
    // of art. 558 (nor the 24 + 48 + 48 outer limit); a report while free costs paperwork hours; fines inside the
    // statutory ranges; resisting adds a separate charge; and in a scenario the clock really moves by the custody
    name: 'police_custody_hours', tag: 'S', covers: ['prosecutor_h', 'validation_req_h', 'validation_hearing_h', 'direct_trial_h', 'hold_min', 'hearing_hour', 'paperwork_h', 'brawl_fine_max', 'theft_fine', 'resist_months', 'stop_ignored_fine', 'red_light_fine', 'red_light_points', 'no_insurance_fine', 'game_fine_priority'],
    run() {
      const bad = [];
      for (let m = 0; m < 2 * 1440; m += 17) {
        const ch = chargesFor([{ kind: 'theft_vehicle', severity: 0.5, vehicle: 'A' }, { kind: 'resisting', severity: 0.5 }]), r = custody(ch, m);
        const relH = ((r.releaseClock / 60) % 24 + 24) % 24;
        if (r.route !== 'direttissimo' || r.hours > pv('direct_trial_h') + 1e-9 || r.hours < pv('hold_min') - 1e-9 || Math.abs(relH - pv('hearing_hour')) > 1e-6 || r.hours > pv('prosecutor_h') + pv('validation_req_h') + pv('validation_hearing_h')) bad.push([m, r.hours]);
      }
      const brawl = custody(chargesFor([{ kind: 'assault', severity: 0.3 }]), 600), theft = chargesFor([{ kind: 'theft_vehicle', severity: 1 }])[0], lo = chargesFor([{ kind: 'theft_vehicle', severity: 0 }])[0];
      const res = chargesFor([{ kind: 'resisting', severity: 0.5 }])[0], stop = chargesFor([{ kind: 'ignored_stop', severity: 0.5 }])[0], red = chargesFor([{ kind: 'red_light', severity: 0 }])[0], ins = chargesFor([{ kind: 'no_insurance', severity: 0.5 }])[0], dd = chargesFor([{ kind: 'dangerous_driving', severity: 0.5 }])[0];
      const fines = brawl.route === 'denuncia' && near(brawl.hours, pv('paperwork_h'), 1e-9) && brawl.fine <= pv('brawl_fine_max') && near(theft.fine, pv('theft_fine')[1], 5) && near(lo.fine, pv('theft_fine')[0], 5)
        && res.arrest && res.fine === 0 && pv('resist_months')[0] === 6 && within(stop.fine, ...pv('stop_ignored_fine')) && near(red.fine, pv('red_light_fine')[0], 5) && red.points === pv('red_light_points') && near(ins.fine, pv('no_insurance_fine'), 5) && dd.fine === Math.round(pv('game_fine_priority') / 10) * 10 && !!CHARGES.assault_injury.arrest;
      // scenario: arrested at 21:30, the clock jumps to the hearing next morning
      const W = mockWorld({ people: 0, x: 30, clock: 21 * 60 + 30 }), P = newPolice(W, 11); W.run(P, 0.2);
      P.crime({ kind: 'assault', severity: 0.6 }); W.pl.speed = 0;
      W.run(P, 120, 0.1, () => W.cust.length === 0);
      const c = W.cust[0], skipOk = c && c.res.route === 'direttissimo' && near(W.clock, pv('hearing_hour') * 60, 0.6) && P.day === 1 && P.record.arrests === 1 && P.record.identified.has('Lena') && P.status().known === 0;
      return { pass: bad.length === 0 && fines && !!skipOk, info: { badHours: bad.slice(0, 3), brawl, theftFine: [lo.fine, theft.fine], scenario: c && { hours: +c.res.hours.toFixed(2), fine: c.res.fine, charges: c.ch.map((x) => x.law), clockAfter: Math.round(W.clock), day: P.day } } };
    },
  },
  {
    // routes over the island's own lane graph: from the start to the station and to the ferry ramp, continuous,
    // ending at the goal, following the lanes' speeds
    name: 'police_lane_route', tag: 'F', covers: ['station_xz', 'officer_walk'],
    run() {
      const { isl, G } = island(), path = makePath(), S0 = isl.spawn, st = pv('station_xz');
      const t0 = Date.now(); const ok1 = routeLanes(G, S0.x, S0.z, st[0], st[1], path); const ms = Date.now() - t0;
      let maxStep = 0; for (let i = 1; i < path.pts.length; i++) maxStep = Math.max(maxStep, Math.hypot(path.pts[i].x - path.pts[i - 1].x, path.pts[i].z - path.pts[i - 1].z));
      const end = path.pts[path.pts.length - 1], len1 = path.length, n1 = path.pts.length;
      const ok2 = routeLanes(G, st[0], st[1], 93.4, -853.6, path), end2 = path.pts[path.pts.length - 1];   // the harbour front where the ferry mole begins
      // with lights on, the wrong way down a one-way street: never longer than the lawful route, and continuous
      const one = G.segs.find((sg) => sg.kind === 'link' && sg.oneWay && sg.length > 60), ax = one.x[one.n - 3], az = one.z[one.n - 3], bx = one.x[2], bz = one.z[2];
      const lawful = routeLanes(G, ax, az, bx, bz, path) ? path.length : Infinity, okA = routeAnyWay(G, ax, az, bx, bz, path), anyLen = path.length;
      let maxA = 0; for (let i = 1; i < path.pts.length; i++) maxA = Math.max(maxA, Math.hypot(path.pts[i].x - path.pts[i - 1].x, path.pts[i].z - path.pts[i - 1].z));
      const okAny = okA && anyLen <= lawful + 1 && anyLen < one.length + 10 && maxA < 6;
      const zone = ISLAND.zones.find((z) => z.name === 'Centro'), inCentro = Math.hypot(st[0] - zone.x, st[1] - zone.z) < zone.r, road = isl.road(st[0], st[1]);
      const ok = ok1 && ok2 && maxStep < 6 && Math.hypot(end.x - st[0], end.z - st[1]) < 1 && len1 > Math.hypot(S0.x - st[0], S0.z - st[1]) && Math.hypot(end2.x - 93.4, end2.z + 853.6) < 1 && inCentro && road && road.dist < 8 && within(pv('officer_walk'), 1.0, 1.5) && okAny;
      return { pass: !!ok, info: { lengthM: Math.round(len1), points: n1, maxStepM: +maxStep.toFixed(2), routeMs: ms, wrongWay: { lawfulM: Math.round(lawful), anyWayM: Math.round(anyLen), maxStep: +maxA.toFixed(2) }, stationRoad: road && road.road.id, stationFromRoadM: road && +road.dist.toFixed(1) } };
    },
  },
  {
    // line of sight past footprints: blocked through a building, clear beside it and along its wall
    name: 'police_occlusion', tag: 'V', covers: [],
    run() {
      const occ = createOcclusion([{ x: 0, z: 0, yaw: 0.5, w: 10, d: 6 }, { x: 40, z: 40, yaw: 0, w: 4, d: 4 }]);
      const r = { through: occ.clear(-20, 0, 20, 0), beside: occ.clear(-20, 12, 20, 12), along: occ.clear(-20, -20, -10, -20), diag: occ.clear(30, 30, 50, 50), miss: occ.clear(30, 50, 50, 50) };
      return { pass: !r.through && r.beside && r.along && !r.diag && r.miss, info: r };
    },
  },
  {
    // Node bot: Lena hits someone on the harbour front in daylight, witnesses about; the report goes in, a patrol is
    // sent, the officers find her (she walks away slowly), tackle and cuff her; a direct trial the next morning
    name: 'police_bot_assault_arrest', tag: 'F', covers: ['officer_run', 'arrest_reach', 'sight_range'],
    run() {
      let seed = 1, W, P, c;
      for (; seed < 100; seed++) { W = mockWorld({ x: 900, z: 0, clock: 10 * 60, people: 14 }); P = newPolice(W, seed); W.run(P, 0.2); for (const u of P.units) { u.x = u.carX = -400; u.z = u.carZ = 0; } c = P.crime({ kind: 'assault', severity: 0.6 }); if (c.reported && !c.seen) break; }
      let dispatched = null, tackled = null;
      W.run(P, 600, 0.1, (t) => { if (t < 60) walk(W.pl, 900, 300, 0.6, 0.1); else W.pl.speed = 0; if (!dispatched) dispatched = P.events.find((e) => e.type === 'dispatch'); if (!tackled) tackled = P.events.find((e) => e.type === 'tackle'); return W.cust.length === 0; });
      const ev = P.events.map((e) => e.type), cust = W.cust[0];
      const ok = !!(c.reported && dispatched && tackled && cust && cust.res.route === 'direttissimo' && cust.ch.some((x) => x.kind === 'assault_injury') && P.record.arrests === 1);
      return { pass: ok, info: { seed: seed, reportInS: c.reportAt && +(c.reportAt - c.t).toFixed(1), witnesses: c.witnesses, events: ev.slice(0, 12), custody: cust && { hours: +cust.res.hours.toFixed(1), fine: cust.res.fine } } };
    },
  },
  {
    // Node bot: Lena takes a parked car at night; the owner reports it with the plate; a patrol spots the car and
    // follows; she outruns it, leaves the car out of sight and takes another of a different colour; she drives past a
    // patrol unrecognised, the search is given up and the police forget her
    name: 'police_bot_theft_escape', tag: 'F', covers: [],
    run() {
      const W = mockWorld({ x: 700, z: 0, clock: 23 * 60, people: 0, lux: 5 }), P = newPolice(W, 21); W.run(P, 0.2);
      Object.assign(W.pl, { inCar: true, vkind: 'hatch', vcolour: 'red', plate: 'VS 501 PR', speed: 0 });
      const c = P.crime({ kind: 'theft_vehicle', severity: 0.5, vehicle: { kind: 'hatch', colour: 'red', plate: 'VS 501 PR' } });
      // wait (parked) for the report, then cruise toward the patrol at the station until spotted
      let spotted = null; W.run(P, 900, 0.1, () => { if (P.knowledge.has()) walk(W.pl, 0, 0, 6, 0.1); spotted = P.events.find((e) => e.type === 'spotted'); return !spotted; });
      // flee: 20 m/s away, 1.5 km; then swap the car and come back past the patrol
      W.run(P, 90, 0.1, () => { walk(W.pl, 2000, 900, 20, 0.1); });
      Object.assign(W.pl, { vkind: 'suv', vcolour: 'grey', plate: 'VS 208 TR', outfit: 'black' });
      const cc1 = P.units.find((u) => u.onDuty && u.kind === 'car');
      let passed = Infinity; const respotted = () => P.events.filter((e) => e.type === 'spotted').length;
      const before = respotted();
      W.run(P, 200, 0.1, () => { walk(W.pl, cc1.x + 15, cc1.z, 10, 0.1); passed = Math.min(passed, Math.hypot(W.pl.x - cc1.x, W.pl.z - cc1.z)); });
      const after = respotted();
      // then wait for the search to be given up and the attention to fade (game hours)
      W.run(P, 60 * 60, 1, () => { W.pl.speed = 0; return P.knowledge.has(); });
      const ok = !!(c.reported && spotted && passed < 40 && after === before && !P.knowledge.has() && P.status().known === 0 && P.record.arrests === 0 && W.cust.length === 0);
      return { pass: ok, info: { reportInS: +(c.reportAt - c.t).toFixed(0), spotted: spotted && spotted.score, passedPatrolM: +passed.toFixed(1), respottedAfterSwap: after - before, known: P.status().known, events: P.events.map((e) => e.type).slice(0, 14) } };
    },
  },
  {
    // Node bot: a carjacking at night (the driver reports at once); the only car on duty answers the call, so the
    // control room asks the mainland: Carabinieri land at the ferry after reinforce_sea and check whoever boards; Lena
    // drives the car onto the ramp later and is taken out of it and cuffed
    name: 'police_bot_port_checkpoint', tag: 'F', covers: ['port_sev', 'port_hours', 'reinforce_sea'],
    run() {
      const W = mockWorld({ x: 300, z: 300, clock: 2 * 60, people: 0, lux: 8 }), P = newPolice(W, 31); W.run(P, 0.2);
      Object.assign(W.pl, { inCar: true, vkind: 'hatch', vcolour: 'white', plate: 'VS 777 AB', speed: 0 });
      const c = P.crime({ kind: 'theft_vehicle', severity: 0.7, owner: true, vehicle: { kind: 'hatch', colour: 'white', plate: 'VS 777 AB' } });
      // hide far from everyone (out of sight) for a while
      W.pl.hidden = true; W.pl.x = 1500; W.pl.z = 1500;
      let landed = null; W.run(P, 3 * 60 * 60 / 30 * 1.5, 0.25, () => { landed = P.events.find((e) => e.type === 'landed'); return !landed; });
      const landedAt = landed ? landed.clock : null, ordered = P.events.find((e) => e.type === 'reinforcement');
      // to the ferry
      W.pl.hidden = false; W.pl.x = FERRY.x + 120; W.pl.z = FERRY.z;
      let hit = null; W.run(P, 200, 0.1, () => { if (!hit) { walk(W.pl, FERRY.x, FERRY.z, 5, 0.1); if (Math.hypot(W.pl.x - FERRY.x, W.pl.z - FERRY.z) < 3) W.pl.speed = 0; } hit = hit || P.events.find((e) => e.type === 'checkpoint_hit'); if (hit && W.pl.inCar) W.pl.speed = 0; return W.cust.length === 0; });
      const cust = W.cust[0], waitMin = ordered && landed ? landed.clock - ordered.clock : null;
      const ok = !!(c.reported && ordered && landed && near(waitMin, pv('reinforce_sea'), 1.5) && hit && W.pulled >= 1 && cust && cust.ch.some((x) => x.kind === 'theft_vehicle') && P.port.on === false && pv('port_hours') > 0 && c.sev >= pv('port_sev') - 0.5);
      return { pass: ok, info: { reinforcementWaitMin: waitMin, landedClock: landedAt, hit: hit && hit.score, pulledOut: W.pulled, custody: cust && { route: cust.res.route, hours: +cust.res.hours.toFixed(1), fine: cust.res.fine, charges: cust.ch.map((x) => x.label) } } };
    },
  },
  {
    // the rare helicopter: launched for the most serious reports (here forced), over the search after heli_eta game
    // minutes, gone after heli_stay
    name: 'police_helicopter', tag: 'F', covers: ['heli_eta', 'heli_launch', 'heli_stay'],
    run() {
      return withParams({ heli_launch: 1 }, () => {
        const W = mockWorld({ x: 5000, people: 4, clock: 12 * 60 }), P = newPolice(W, 41); W.run(P, 0.2);
        P.crime({ kind: 'hit_person', severity: 1 }); W.pl.hidden = true;
        const H = P.units.find((u) => u.name === 'heli'); let on = null, off = null;
        W.run(P, 900, 0.25, () => { if (on === null && H.onDuty) on = W.clock; if (on !== null && off === null && !H.onDuty) off = W.clock; return off === null; });
        const launch = P.events.find((e) => e.type === 'heli');
        const ok = !!(launch && on !== null && off !== null && near(on - launch.clock, pv('heli_eta'), 1.5) && near(off - on, pv('heli_stay'), 1.5));
        return { pass: ok, info: { launchClock: launch && launch.clock, overAfterMin: on !== null && launch ? +(on - launch.clock).toFixed(1) : null, stayedMin: off !== null ? +(off - on).toFixed(1) : null } };
      });
    },
  },
  {
    // the timed struggle (no fights package): staying still ends in cuffs; shoving free works pol_break_free of the
    // time against one officer, half that against two, and is resisting by force either way
    name: 'police_struggle', tag: 'F', covers: ['pol_struggle_s', 'pol_break_free'],
    run() {
      const rng = makeRng(7), N = 20000; let one = 0, two = 0, still = 0, res = 0;
      for (let i = 0; i < N; i++) { if (struggle(rng, true, 1).outcome === 'escaped') one++; const b = struggle(rng, true, 2); if (b.outcome === 'escaped') two++; if (b.resisted) res++; if (struggle(rng, false, 1).outcome === 'escaped') still++; }
      const ok = near(one / N, pv('pol_break_free'), 0.012) && near(two / N, pv('pol_break_free') / 2, 0.01) && still === 0 && res === N && within(pv('pol_struggle_s'), 2, 6);
      return { pass: ok, info: { escapeOne: +(one / N).toFixed(3), escapeTwo: +(two / N).toFixed(3) } };
    },
  },
  {
    // two leads, two records (attention_half: each fades with game time); Lena's assault goes on her record; while she is chased or searched for the switch is
    // blocked; once the search is given up the player may switch to Nico, whose record is empty, and back to Lena,
    // whose record is as it was; both survive a save and load
    name: 'police_lead_switch', tag: 'F', covers: ['attention_half'],
    run() {
      const W = mockWorld({ x: 380, people: 6 }), P = newPolice(W, 61); W.run(P, 0.2);
      P.crime({ kind: 'assault', severity: 0.6 }); W.run(P, 1);
      const blockedChase = P.blocksSwitch() && P.chase.on;
      W.pl.hidden = true; W.run(P, pv('lose_t') + 2);
      const blockedSearch = P.blocksSwitch() && P.search.on && !P.chase.on;
      W.run(P, pv('search_time') + 5);
      const freeAfter = !P.blocksSwitch(), prof = (k) => JSON.stringify(['who', 'whoC', 'sex', 'outfit', 'outfitC'].map((f) => (typeof k.profile[f] === 'number' ? +k.profile[f].toFixed(6) : k.profile[f]))), lenaBefore = prof(P.knowledgeOf('Lena')), s0 = P.knowledgeOf('Lena').strength;
      // switch to Nico (somewhere else, seen by nobody)
      Object.assign(W.pl, { who: 'Nico', sex: 'm', outfit: 'blue', x: 2000, z: 2000, hidden: false }); W.run(P, 2);
      const nicoClean = !P.knowledge.has() && P.status().known === 0 && P.played === 'Nico' && P.knowledgeOf('Lena').has();
      // her description is untouched; only the attention fades with the game time that passes (one game minute here)
      const lenaKept = prof(P.knowledgeOf('Lena')) === lenaBefore && near(P.knowledgeOf('Lena').strength / s0, Math.pow(0.5, 1 / 60 / pv('attention_half')), 1e-3);
      // back to Lena: her record, as it was
      Object.assign(W.pl, { who: 'Lena', sex: 'f', outfit: 'white' }); W.run(P, 0.2);
      const lenaBack = P.knowledge === P.knowledgeOf('Lena') && P.knowledge.has() && P.status().known >= 1;
      const Q = newPolice(W, 62); Q.load(JSON.parse(JSON.stringify(P.save())));
      const saved = Q.knowledgeOf('Lena').has() && !Q.knowledgeOf('Nico').has() && JSON.stringify(Q.knowledgeOf('Lena').save()) === JSON.stringify(P.knowledgeOf('Lena').save());
      const ok = blockedChase && blockedSearch && freeAfter && nicoClean && lenaKept && lenaBack && saved;
      return { pass: ok, info: { blockedChase, blockedSearch, freeAfter, nicoClean, lenaKept, lenaBack, saved } };
    },
  },
  {
    // save and load: what the police know, the record and a port operation survive a round trip
    name: 'police_save_load', tag: 'F', covers: [],
    run() {
      const W = mockWorld({ x: 380, people: 6 }), P = newPolice(W, 51); W.run(P, 0.2);
      P.crime({ kind: 'theft_vehicle', severity: 0.7, owner: true, vehicle: { kind: 'hatch', colour: 'red', plate: 'VS 1' } }); W.pl.hidden = true; W.run(P, 200);
      P.record.add({ route: 'denuncia', hours: 3, fine: 800, points: 0 }, chargesFor([{ kind: 'assault', severity: 0.4 }]), 'Nico');
      const s1 = JSON.parse(JSON.stringify(P.save())), Q = newPolice(W, 52); Q.load(s1); const s2 = JSON.parse(JSON.stringify(Q.save()));
      const same = JSON.stringify(s1) === JSON.stringify(s2), prof = ['who', 'outfit', 'vcolour', 'plate'].every((f) => P.knowledge.profile[f] === Q.knowledge.profile[f]);
      const empty = newPolice(W, 53); empty.load({}); empty.load(undefined);
      return { pass: same && prof && Q.record.finesOwed === 800 && Q.record.identified.has('Nico') && Q.port.on === P.port.on && !empty.knowledge.has(), info: { bytes: JSON.stringify(s1).length, plate: Q.knowledge.profile.plate, port: Q.port.on, finesOwed: Q.record.finesOwed } };
    },
  },
];
