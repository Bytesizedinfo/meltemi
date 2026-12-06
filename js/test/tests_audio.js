// The island's sound (js/sim/audio/mix.js): level against distance, the traffic's sum against a busy street, the
// siren's tones and cycle, the bells' schedule and partials, the air temperature against the Naples normals, the
// cicadas' season, hours, temperature and rain, the sea, wind and rain, the crowd's murmur, footstep cadence, the
// ferry's horn on leaving, the voice pool (the loudest, not the nearest) and no NaN anywhere at distance zero.
import { pv } from '../sim/params.js';
import {
  dbAt, rangeOf, gainOf, vehicleDb, firing, doppler, sirenFreq, sirenCycle, bellPlan, bellPartials, BELL_AMP, airTemp, cicadas,
  seaDb, rainDb, windDb, talkDb, murmurDb, cadence, ferryLeaves, loudest,
} from '../sim/audio/mix.js';
import { ferryPlan, ferryAt } from '../sim/missions/pieces.js';
import { DRESSING } from '../../data/dressing.js';
import { near } from './util.js';

const r1 = (v) => Math.round(v * 10) / 10;
const fin = (v) => typeof v === 'number' && !Number.isNaN(v);

export const TESTS_AUDIO = [
  {
    name: 'audio_distance_law', tag: 'V', covers: ['snd_drop', 'snd_dmin', 'snd_floor', 'snd_ref', 'snd_range', 'snd_car', 'snd_passby_d', 'snd_passby_v'],
    run() {
      const L = vehicleDb('car', pv('snd_passby_v') / 3.6), d0 = pv('snd_passby_d');
      const at = [d0, 2 * d0, 4 * d0, 8 * d0].map((d) => dbAt(L, d0, d)), steps = at.slice(1).map((v, i) => at[i] - v);
      const R = rangeOf(L, d0), atR = dbAt(L, d0, R), z = dbAt(L, d0, 0);
      const ok = near(at[0], pv('snd_car'), 1e-9) && steps.every((s) => near(s, 6, 1e-9)) && near(atR, pv('snd_floor'), 1e-9)
        && fin(z) && z === dbAt(L, d0, pv('snd_dmin')) && gainOf(pv('snd_ref')) === 1 && gainOf(pv('snd_floor') - 0.01) === 0 && gainOf(pv('snd_ref') - 20) < gainOf(pv('snd_ref') - 10);
      return { pass: ok, info: { dBA: at.map(r1), steps: steps.map(r1), rangeM: Math.round(R), atZero: r1(z), g80: +gainOf(80).toFixed(3) } };
    },
  },
  {
    name: 'audio_street_sum', tag: 'S', covers: ['snd_street', 'snd_car', 'snd_passby_d', 'snd_passby_v', 'snd_speed_slope', 'snd_idle', 'snd_scooter', 'snd_boat'],
    run() {
      // a two-way street, one car every 5 s each way at 50 km/h, heard 7.5 m from the lanes: the time-averaged sum of
      // the passes should be the busy street's 70 dBA
      const v = pv('snd_passby_v') / 3.6, s = v * 5, d0 = pv('snd_passby_d'), L = vehicleDb('car', v); let E = 0, n = 0;
      for (let x0 = 0; x0 < s; x0 += s / 200, n++) for (let k = -60; k <= 60; k++) { const x = x0 + k * s, d = Math.hypot(x, d0); E += 2 * 10 ** (dbAt(L, d0, d) / 10); }
      const Leq = 10 * Math.log10(E / n);
      const fast = vehicleDb('car', 100 / 3.6) - vehicleDb('car', 50 / 3.6), idle = vehicleDb('car', 0), crawl = vehicleDb('car', 1);
      const ok = Math.abs(Leq - pv('snd_street')) <= 3 && near(fast, pv('snd_speed_slope') * Math.log10(2), 1e-9) && idle === pv('snd_idle') && crawl === idle
        && vehicleDb('scooter', v) === pv('snd_scooter') && vehicleDb('boat', 3) === pv('snd_boat') && vehicleDb('boat', 0) < pv('snd_boat');
      return { pass: ok, info: { Leq: r1(Leq), street: pv('snd_street'), at100kmh: r1(fast), idle, scooter: vehicleDb('scooter', v), boatMoored: vehicleDb('boat', 0) } };
    },
  },
  {
    name: 'audio_siren', tag: 'S', covers: ['snd_siren_lo', 'snd_siren_hi', 'snd_siren_tone', 'snd_siren', 'snd_street'],
    run() {
      const T = pv('snd_siren_tone'), seq = [0.1, 0.9, 1.1, 1.9, 2.1, 3.5].map((t) => sirenFreq(t * T));
      const hi = pv('snd_siren_hi'), lo = pv('snd_siren_lo'), at100 = dbAt(pv('snd_siren'), 1, 100);
      const ok = seq.join() === [hi, hi, lo, lo, hi, lo].join() && sirenCycle() === 2 * T && near(hi / lo, 660 / 392, 0.01) && at100 >= pv('snd_street') + 10 && sirenFreq(-1) === hi;
      return { pass: ok, info: { seq, cycle: sirenCycle(), at100m: r1(at100) } };
    },
  },
  {
    name: 'audio_bell_schedule', tag: 'S', covers: ['snd_bell_open', 'snd_bell_close', 'snd_angelus_group', 'snd_angelus_am', 'snd_angelus_noon', 'snd_angelus_pm', 'snd_stroke_s', 'snd_angelus_pause'],
    run() {
      const o = new Float64Array(16), st = pv('snd_stroke_s'), P = pv('snd_angelus_pause');
      const at = (h, m = 0) => bellPlan(h * 60 + m + 0.4, o);
      const noon = at(12), noonT = Array.from(o.slice(0, 9)), three = at(15), threeT = Array.from(o.slice(0, 3));
      const angelusOk = noon === 9 && near(noonT[1] - noonT[0], st, 1e-9) && near(noonT[3] - noonT[2], P, 1e-9) && near(noonT[6] - noonT[5], P, 1e-9) && near(noonT[8] - noonT[6], 2 * st, 1e-9);
      const ringing = []; for (let m = 0; m < 1440; m++) if (bellPlan(m, o) > 0) ringing.push(m);
      const hours = ringing.map((m) => m / 60), allOnHour = ringing.every((m) => m % 60 === 0);
      const ok = angelusOk && three === 3 && near(threeT[2], 2 * st, 1e-9) && at(7) === 9 && at(18) === 9 && at(13) === 1 && at(20) === 8 && at(15, 1) === 0 && at(15, 30) === 0
        && at(6) === 0 && at(21) === 0 && at(23) === 0 && at(0) === 0 && allOnHour && hours[0] === 7 && hours[hours.length - 1] === 20 && hours.length === 14;
      return { pass: ok, info: { noon, noonT, threeT, ringHours: hours, h13: at(13), h21: at(21) } };
    },
  },
  {
    name: 'audio_bell_partials', tag: 'S', covers: ['snd_bell_ratio', 'snd_bell_strike', 'snd_bell_tau', 'snd_bell_q', 'snd_bell', 'snd_floor'],
    run() {
      const F = [], tau = [], A = [], n = bellPartials(F, tau, A), f0 = pv('snd_bell_strike');
      const ratios = F.map((f) => f / f0), want = [0.5, 1, 1.183, 1.506, 2];
      const humLongest = tau.every((t, i) => i === 0 || t < tau[0]), falling = tau.every((t, i) => i === 0 || t < tau[i - 1]);
      const at300 = dbAt(pv('snd_bell'), 1, 300);
      const ok = n === 5 && ratios.every((r, i) => near(r, want[i], 1e-9)) && humLongest && falling && f0 >= 400 && f0 <= 600 && at300 > pv('snd_floor') + 15 && A.length === BELL_AMP.length;
      return { pass: ok, info: { F: F.map(r1), tau: tau.map(r1), at300m: r1(at300) } };
    },
  },
  {
    name: 'audio_air_temp', tag: 'S', covers: ['snd_tmin', 'snd_tmax', 'snd_t_hmin', 'snd_t_hmax', 'snd_t_cloud', 'snd_t_rain'],
    run() {
      const lo = pv('snd_tmin'), hi = pv('snd_tmax'), bad = []; let lowest = 0, highest = 0;
      for (let m = 1; m <= 12; m++) {
        let a = Infinity, b = -Infinity;
        for (let h = 0; h < 24; h += 0.25) { const t = airTemp(m, h, null); a = Math.min(a, t); b = Math.max(b, t); }
        if (a < lo[m - 1] - 0.05 || b > hi[m - 1] + 0.05 || Math.abs(a - lo[m - 1]) > 0.1 || Math.abs(b - hi[m - 1]) > 0.1) bad.push(m);
        if (m === 1) lowest = a; if (m === 8) highest = b;
      }
      const clear = airTemp(7, pv('snd_t_hmax'), { overcast: 0, rain: 0 }), wet = airTemp(7, pv('snd_t_hmax'), { overcast: 1, rain: 1 });
      const ok = bad.length === 0 && near(airTemp(7, pv('snd_t_hmin')), lo[6], 1e-9) && near(clear, hi[6], 1e-9) && wet < clear - pv('snd_t_rain') && fin(airTemp(12, 23.9, null, 31));
      return { pass: ok, info: { badMonths: bad, janMin: r1(lowest), augMax: r1(highest), julyAfternoonClear: r1(clear), julyAfternoonRain: r1(wet) } };
    },
  },
  {
    name: 'audio_cicadas', tag: 'S', covers: ['snd_cicada_months', 'snd_cicada_hours', 'snd_cicada_temp', 'snd_cicada_rain', 'snd_cicada', 'snd_cicada_f', 'snd_cicada_rate', 'snd_cicada_echeme', 'snd_conv', 'snd_street'],
    run() {
      const day = cicadas(7, 14, 30, 0), night = cicadas(7, 23, 30, 0), dawn = cicadas(7, 6, 30, 0), rain = cicadas(7, 14, 30, 0.5), april = cicadas(4, 14, 30, 0), october = cicadas(10, 14, 30, 0), cool = cicadas(7, 14, 20, 0);
      // with the normals' air: a clear July afternoon sings, a January one never reaches the threshold
      const july = cicadas(7, 14, airTemp(7, 14, null), 0); let jan = 0; for (let h = 0; h < 24; h++) jan = Math.max(jan, airTemp(1, h, null) >= pv('snd_cicada_temp') ? 1 : 0);
      const duty = pv('snd_cicada_echeme') * pv('snd_cicada_rate');
      const ok = day === 1 && night === 0 && dawn === 0 && rain === 0 && april === 0 && october === 0 && cool === 0 && july === 1 && jan === 0
        && duty > 0 && duty < 1 && pv('snd_cicada_f') > 4410 && pv('snd_cicada_f') < 5310 && pv('snd_cicada') > pv('snd_conv') && pv('snd_cicada') < pv('snd_street');
      return { pass: ok, info: { day, night, dawn, rain, april, october, cool, julyAfternoon: july, echemeDuty: +duty.toFixed(3) } };
    },
  },
  {
    name: 'audio_sea_wind_rain', tag: 'F', covers: ['snd_sea', 'snd_sea_hs', 'snd_sea_slope', 'snd_sea_d0', 'snd_line_drop', 'snd_wind', 'snd_wind_v', 'snd_wind_slope', 'snd_rain', 'snd_rain_rate', 'snd_rain_slope', 'snd_floor'],
    run() {
      const calm = seaDb(pv('snd_sea_hs'), 0), storm = seaDb(3, 0), inland = seaDb(pv('snd_sea_hs'), 100), stormInland = seaDb(3, 200), quay = seaDb(pv('snd_sea_hs'), pv('snd_sea_d0'));
      const doubling = seaDb(1, 40) - seaDb(1, 80);
      const w = [2, 5, 15].map(windDb), r = [1, pv('snd_rain_rate'), 20].map(rainDb);
      const ok = calm === pv('snd_sea') && quay === calm && storm > calm + 15 && inland < calm - 10 && stormInland > inland && near(doubling, pv('snd_line_drop'), 1e-9)
        && w[0] < pv('snd_floor') && w[1] === pv('snd_wind') && w[2] > w[1] + 15 && r[1] === pv('snd_rain') && r[0] < r[1] && r[2] > r[1] && rainDb(0) === -Infinity && windDb(0) === -Infinity;
      return { pass: ok, info: { calm: r1(calm), storm: r1(storm), inland100: r1(inland), stormInland200: r1(stormInland), wind: w.map(r1), rain: r.map(r1) } };
    },
  },
  {
    name: 'audio_crowd_steps', tag: 'F', covers: ['snd_conv', 'snd_conv_d', 'snd_talk_share', 'snd_restaurant', 'snd_crowd_r', 'snd_floor', 'snd_step', 'snd_cadence', 'snd_cadence_exp'],
    run() {
      const E = (n, d) => n * 10 ** (talkDb(d) / 10);
      const one = murmurDb(E(1, 1)), ten = murmurDb(E(10, 3)), piazza = murmurDb(E(60, 12)), packed = murmurDb(E(5000, 1)), none = murmurDb(0);
      const walk = cadence(pv('speed_purpose').work), stroll = cadence(1.0), jog = cadence(3.1), still = cadence(0);
      const stepAtCam = dbAt(pv('snd_step'), 1, 3.5);
      const ok = near(one, pv('snd_conv') + 10 * Math.log10(pv('snd_talk_share')), 1e-9) && ten > one - 3 && piazza > pv('snd_floor') && packed === pv('snd_restaurant') && none === -Infinity
        && talkDb(pv('snd_crowd_r')) < pv('snd_floor') && walk >= 100 && walk <= 130 && stroll < walk && jog > 150 && jog < 185 && still === 0
        && pv('snd_step') < pv('snd_conv') && stepAtCam > pv('snd_floor');
      return { pass: ok, info: { one: r1(one), tenAt3m: r1(ten), sixtyAt12m: r1(piazza), packed: r1(packed), walk: r1(walk), stroll: r1(stroll), jog: r1(jog), stepAt3_5m: r1(stepAtCam) } };
    },
  },
  {
    name: 'audio_ferry_horn', tag: 'S', covers: ['snd_horn', 'snd_horn_f', 'snd_horn_s', 'snd_horn_leave', 'snd_floor'],
    run() {
      const P = ferryPlan(DRESSING), o = {}; let prev = 0, leaveT = null, x0 = null, movedBefore = false, movedAfter = 0;
      for (let t = -2; t < 60; t += 0.05) {
        ferryAt(P, t, o); if (x0 === null) x0 = { x: o.x, z: o.z };
        const moved = Math.hypot(o.x - x0.x, o.z - x0.z);
        if (leaveT === null && ferryLeaves(prev, o.ramp)) leaveT = t; else if (leaveT === null && moved > 0.05) movedBefore = true;
        if (leaveT !== null && t > leaveT + pv('snd_horn_s')) movedAfter = Math.max(movedAfter, moved);
        prev = o.ramp;
      }
      const nm1 = dbAt(pv('snd_horn'), 1, 1852);
      const ok = leaveT !== null && Math.abs(leaveT - pv('ferry_ramp_s')) < 0.06 && !movedBefore && movedAfter > 1 && pv('snd_horn_leave') === 1
        && pv('snd_horn_f') >= 250 && pv('snd_horn_f') <= 700 && pv('snd_horn_s') >= 4 && pv('snd_horn_s') <= 6 && nm1 > pv('snd_floor') && !ferryLeaves(1, 1);
      return { pass: ok, info: { leaveT: leaveT === null ? null : r1(leaveT), rampS: pv('ferry_ramp_s'), movedAfterBlast: r1(movedAfter), at1nm: r1(nm1) } };
    },
  },
  {
    name: 'audio_spectrum_places', tag: 'F', covers: ['snd_car_rpm', 'snd_scooter_rpm', 'snd_tyre_f', 'snd_voice_m', 'snd_voice_f', 'snd_indoor_db', 'snd_indoor_lp', 'snd_c'],
    run() {
      // each voice where it belongs: engines under the tyre band, speech between, the siren over the engines, the
      // cicadas over all; Doppler up approaching, down going away; indoors the outside quieter and low-passed
      const car = firing('car', 14), scoot = firing('scooter', 14), boat = firing('boat', 3), up = doppler(20, 0), down = doppler(-20, 0), still = doppler(0, 0);
      const ok = car > 25 && car < 140 && scoot > 40 && scoot < 90 && boat > 20 && boat < 80 && car < pv('snd_tyre_f') && pv('snd_voice_m') < pv('snd_voice_f') && pv('snd_voice_f') < pv('snd_siren_lo')
        && pv('snd_siren_hi') < pv('snd_cicada_f') && near(up, 343 / 323, 1e-6) && down < 1 && still === 1 && fin(doppler(1e6, -1e6))
        && 10 ** (pv('snd_indoor_db') / 20) < 0.35 && pv('snd_indoor_lp') < pv('snd_tyre_f');
      return { pass: ok, info: { carHz: r1(car), scooterHz: r1(scoot), boatHz: r1(boat), dopplerUp: +up.toFixed(4), dopplerDown: +down.toFixed(4) } };
    },
  },
  {
    name: 'audio_pool_loudest', tag: 'F', covers: ['snd_siren', 'snd_idle', 'snd_scooter'],
    run() {
      // emitters: [kind, level at its reference, reference distance, distance from the listener]
      const em = [['idle car', vehicleDb('car', 0), 7.5, 4], ['idle scooter', vehicleDb('scooter', 0), 7.5, 3], ['siren', pv('snd_siren'), 1, 200], ['car 50', vehicleDb('car', 13.9), 7.5, 25],
        ['scooter 40', vehicleDb('scooter', 11), 7.5, 12], ['car far', vehicleDb('car', 13.9), 7.5, 150], ['parked-ish', vehicleDb('car', 0.5), 7.5, 6]];
      const lv = new Float64Array(em.length); em.forEach((e, i) => { lv[i] = dbAt(e[1], e[2], e[3]); });
      const out = new Int32Array(3), m = loudest(lv, em.length, 3, out), picked = Array.from(out.slice(0, m)).map((i) => em[i][0]);
      const sorted = Array.from(lv.keys()).sort((a, b) => lv[b] - lv[a]).slice(0, 3), nearest = Array.from(lv.keys()).sort((a, b) => em[a][3] - em[b][3]).slice(0, 3);
      const out2 = new Int32Array(10), m2 = loudest(lv, em.length, 10, out2), lv2 = Float64Array.of(-Infinity, 50, NaN), m3 = loudest(lv2, 3, 2, out2);
      const ok = m === 3 && Array.from(out.slice(0, 3)).join() === sorted.join() && picked[0] === 'siren' && sorted.join() !== nearest.join() && m2 === em.length && m3 === 1 && out2[0] === 1;
      return { pass: ok, info: { picked, levels: Array.from(lv).map(r1), nearest: nearest.map((i) => em[i][0]) } };
    },
  },
  {
    name: 'audio_no_nan', tag: 'F', covers: ['snd_dmin', 'snd_floor'],
    run() {
      const vals = [dbAt(72, 7.5, 0), dbAt(120, 1, -3), gainOf(dbAt(130, 1, 0)), gainOf(-Infinity), gainOf(NaN), vehicleDb('car', 0), vehicleDb('scooter', -5), vehicleDb('boat', 0), firing('car', 0),
        doppler(0, 0), doppler(400, 400), sirenFreq(0), seaDb(0, 0), seaDb(-1, -5), rainDb(0), windDb(0), talkDb(0), murmurDb(0), murmurDb(1e-30), cadence(0), cadence(-1), airTemp(1, 0), airTemp(13, 25, {}), airTemp(0, -1, { rain: 2, overcast: -1 })];
      const o = new Float64Array(16), plan = bellPlan(0, o) + bellPlan(-30, o) + bellPlan(2000, o);
      const bad = vals.map((v, i) => (fin(v) ? -1 : i)).filter((i) => i >= 0);
      return { pass: bad.length === 0 && fin(plan) && gainOf(NaN) === 0 && rangeOf(72, 7.5) > 0, info: { bad, gainAtZero: +gainOf(dbAt(130, 1, 0)).toFixed(2) } };
    },
  },
];
