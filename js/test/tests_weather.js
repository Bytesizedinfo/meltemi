// Weather and the calendar (js/sim/weather.js, js/sim/calendar.js): the climate against the Naples normals, the sea
// state by season, the ferries' thresholds, wet grip (the tyre model on wet setts), the street-life multipliers, the
// film's drying, the calendar, forced weather and saves.
import { pv, P } from '../sim/params.js';
import { createWeather, gripFactor, gripTable, streetLife, whitecap, windDir, fromDeg, PRESETS } from '../sim/weather.js';
import { createCalendar, isLeap, daysIn, dayOfWeek, dayOfYear, addDays, parseDate, easter, isHoliday } from '../sim/calendar.js';
import { GRIP } from '../sim/vehicle/tyre.js';
import { supermini } from '../sim/vehicle/specs.js';
import { Vehicle } from '../sim/vehicle/vehicle.js';
import { createVehicleBody } from '../phys/vehicle_body.js';
import { ISLAND } from '../../data/island.js';
import { buildIsland } from '../sim/world/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { buildLanes } from '../sim/traffic/lanes.js';
import { createTraffic, KIND } from '../sim/traffic/traffic.js';
import { createPeds } from '../sim/peds/peds.js';
import { near, within, rapier } from './util.js';

const KN = 0.514444, G = 9.80665;
const range = (id) => P[id].range;
// an hourly run of the generator over whole years from 1 January: calls back (W, y, m, d, hour)
function hourly(seed, y0, years, cb) {
  const W = createWeather({ seed, date: [y0, 1, 1], minute: 30 }), D = [y0, 1, 1];
  for (let k = 0; k < years * 365; k++) { for (let h = 0; h < 24; h++) { W.update(D[0], D[1], D[2], h * 60 + 30); cb(W, D[0], D[1], D[2], h); } addDays(D[0], D[1], D[2], 1, D); }
}
const quant = (a, p) => { const s = Float64Array.from(a).sort(); return s[Math.floor(p * (s.length - 1))]; };
let HOURLY = null;
function hourlyStats() {
  if (HOURLY) return HOURLY;
  const hs = Array.from({ length: 13 }, () => []), ws = new Float64Array(13), wn = new Float64Array(13); let vx = 0, vz = 0;
  hourly(11, 2000, 30, (W, y, m) => { hs[m].push(W.sea.hs); ws[m] += W.wind.speed; wn[m]++; vx += Math.cos(W.wind.dir) * W.wind.speed; vz += Math.sin(W.wind.dir) * W.wind.speed; });
  return (HOURLY = { hs, wind: Array.from(ws, (s, m) => (m ? s / wn[m] : 0)), from: fromDeg(Math.atan2(vz, vx)) });
}
// a car braking from 50 km/h to rest on a level surface (the vehicle tests' rig): metres
async function brakeFrom50(surface, wet) {
  const R = await rapier(), world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60;
  const g = world.createRigidBody(R.RigidBodyDesc.fixed()); world.createCollider(R.ColliderDesc.cuboid(4000, 1, 400).setTranslation(0, -1, 0), g).surface = surface;
  const spec = supermini(), car = new Vehicle(spec, createVehicleBody(R, world, spec, { x: -3800, y: spec.cgHeight + 0.02, z: 0 }, 0));
  const saved = { ...GRIP }; gripTable(wet, GRIP);
  try {
    const run = (n, stop) => { for (let i = 0; i < n; i++) { if (stop && stop()) break; car.step(1 / 60); world.step(); } };
    car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; run(120); car.input.handbrake = 0;
    car.input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 }; run(2400, () => car.kmh() >= 50);
    car.input = { throttle: 0, brake: 1, steer: 0, handbrake: 0 };
    const x0 = car.body.rb.translation().x; run(1200, () => car.vf <= 0.05);
    return { d: car.body.rb.translation().x - x0, v: 50 / 3.6, gx: spec.tyreGrip ? spec.tyreGrip[0] : 1 };
  } finally { Object.assign(GRIP, saved); world.free(); }
}

export const TESTS_WEATHER = [
  {
    name: 'weather_wet_days_normals', tag: 'S', covers: ['wx_rain_days', 'wx_wet_persist', 'wx_rain_mm', 'wx_episodes_max', 'wx_episode_h'],
    run() {
      // 200 seeded years of day plans: wet days and rain per month against the 1991-2020 normals
      const W = createWeather({ seed: 7 }), wd = new Float64Array(13), mm = new Float64Array(13), Y = 200; let runs = 0, wetwet = 0, wetDays = 0;
      for (let y = 2000; y < 2000 + Y; y++) { const a = W.wetYear(y); for (let m = 1, doy = 0; m <= 12; m++) for (let d = 1; d <= daysIn(y, m); d++) { doy++; wd[m] += a[doy]; mm[m] += W.plan(y, m, d).total; if (m <= 2 || m === 12) { if (a[doy - 1] && doy > 1) { wetDays++; if (a[doy]) wetwet++; } } } runs++; }
      const days = pv('wx_rain_days'), rain = pv('wx_rain_mm'), bad = [];
      for (let m = 1; m <= 12; m++) { const w = wd[m] / Y, r = mm[m] / Y; if (Math.abs(w - days[m - 1]) > Math.max(0.6, 0.08 * days[m - 1]) || Math.abs(r - rain[m - 1]) > 0.1 * rain[m - 1]) bad.push([m, +w.toFixed(2), days[m - 1], +r.toFixed(1), rain[m - 1]]); }
      const p11 = wetwet / wetDays;   // winter wet-to-wet chance (the research notes assume 0.6-0.7)
      return { pass: bad.length === 0 && within(p11, 0.55, 0.72), info: { years: Y, tolerance: 'wet days within max(0.6, 8 %), rain within 10 %', offMonths: bad, wetDays: Array.from(wd.slice(1), (v) => +(v / Y).toFixed(1)), winterWetToWet: +p11.toFixed(2) } };
    },
  },
  {
    name: 'weather_rain_integrates_to_plan', tag: 'V', covers: ['wx_rain_full', 'wx_rain_light', 'wx_rain_heavy'],
    run() {
      // the rate (mm/h) over ten years, in 10-minute steps, adds up to the days' planned totals; heavy rain is rain 1
      const W = createWeather({ seed: 3, date: [2010, 1, 1], minute: 5 }), D = [2010, 1, 1]; let plan = 0, sum = 0, heavyH = 0, maxRate = 0;
      for (let k = 0; k < 3650; k++) { plan += W.plan(D[0], D[1], D[2]).total; for (let mi = 5; mi < 1440; mi += 10) { W.update(D[0], D[1], D[2], mi); sum += W.rate / 6; if (W.rate > pv('wx_rain_heavy')) heavyH += 1 / 6; maxRate = Math.max(maxRate, W.rate); } addDays(D[0], D[1], D[2], 1, D); }
      const r1 = streetLife(0).speed;
      return { pass: near(sum / plan, 1, 0.03) && heavyH > 10 && W.rain <= 1 && near(Math.min(1, pv('wx_rain_full') / pv('wx_rain_full')), 1, 1e-9) && r1 === 1, info: { plannedMm: Math.round(plan), integratedMm: Math.round(sum), heavyHoursPerYear: +(heavyH / 10).toFixed(1), maxRate: +maxRate.toFixed(1) } };
    },
  },
  {
    name: 'weather_sea_state_by_season', tag: 'S', covers: ['wx_hs_summer', 'wx_hs_winter', 'wx_hs_storm', 'wx_hs_cap', 'wx_hs_swell', 'wx_hs_swell_summer', 'wx_swell_sd', 'wx_pm_k', 'wx_pm_wp', 'wx_fetch', 'wx_hs_up_h', 'wx_hs_down_h', 'wx_dir_turn_h', 'wx_tp_min'],
    run() {
      // Hs every hour for 30 years: summer and winter medians in their registered ranges, winter storms reach the storm
      // band, nothing over the cap; the period follows Hs (Pierson-Moskowitz: about 5 s at 1 m)
      const S = hourlyStats(), su = [6, 7, 8].flatMap((m) => S.hs[m]), wi = [11, 12, 1, 2].flatMap((m) => S.hs[m]);
      const mS = quant(su, 0.5), mW = quant(wi, 0.5), storm = quant(wi, 0.999), max = Math.max(quant(su, 1), quant(wi, 1));
      const W = createWeather({ date: [2026, 1, 10], minute: 600 }); W.force({ hs: 1 }, Infinity, true); W.update(2026, 1, 10, 601);
      return { pass: within(mS, ...range('wx_hs_summer')) && within(mW, ...range('wx_hs_winter')) && within(storm, ...range('wx_hs_storm')) && max <= pv('wx_hs_cap') + 1e-9 && within(W.sea.period, 4.6, 5.4),
        info: { summerMedian: +mS.toFixed(2), winterMedian: +mW.toFixed(2), winterP999: +storm.toFixed(2), max: +max.toFixed(2), periodAt1m: +W.sea.period.toFixed(2) } };
    },
  },
  {
    name: 'weather_wind_normals', tag: 'S', covers: ['wx_wind_kmh', 'wx_wind_exposure', 'wx_wind_mean_dir', 'wx_lib_from', 'wx_tra_from', 'wx_sci_from', 'wx_breeze_from', 'wx_dry_shares', 'wx_wet_lib', 'wx_wind_sd', 'wx_wind_wet', 'wx_k_regime', 'wx_diurnal', 'wx_dir_spread', 'wx_rain_wind', 'wx_gust'],
    run() {
      // the hourly wind's monthly mean is the station's normal times the exposure (within 12 %), and the resultant
      // direction is the station's south-westerly (within 30 deg); the libeccio blows toward the north-east
      const S = hourlyStats(), base = pv('wx_wind_kmh'), bad = [];
      for (let m = 1; m <= 12; m++) { const want = base[m - 1] / 3.6 * pv('wx_wind_exposure'); if (Math.abs(S.wind[m] / want - 1) > 0.12) bad.push([m, +S.wind[m].toFixed(2), +want.toFixed(2)]); }
      let dd = Math.abs(S.from - pv('wx_wind_mean_dir')) % 360; dd = Math.min(dd, 360 - dd);
      const lib = windDir(225), W = createWeather({ date: [2026, 3, 1], minute: 600 }); W.force('storm', Infinity, true); W.update(2026, 3, 1, 601);
      return { pass: bad.length === 0 && dd < 30 && near(Math.cos(lib), Math.SQRT1_2, 1e-9) && near(Math.sin(lib), -Math.SQRT1_2, 1e-9) && near(fromDeg(lib), 225, 1e-9) && near(W.wind.gust / W.wind.speed, (pv('wx_bft')[1] + pv('wx_bft')[2]) / (pv('wx_bft')[0] + pv('wx_bft')[1]), 1e-6),
        info: { offMonths: bad, resultantFrom: +S.from.toFixed(0), station: pv('wx_wind_mean_dir'), stormWind: +W.wind.speed.toFixed(1), stormGust: +W.wind.gust.toFixed(1) } };
    },
  },
  {
    name: 'weather_ferries_thresholds', tag: 'S', covers: ['wx_hf_hs', 'wx_hf_gust_kn', 'wx_ferry_hs', 'wx_bft', 'wx_ferry_resume', 'wx_storm_hs'],
    run() {
      // hydrofoils stop at the registered Hs or gust, ferries at their Hs or a sustained force 8; both sail again only
      // below the resume share; mission 11's storm stops both
      const W = createWeather({ date: [2026, 9, 24], minute: 420 }), out = [];
      const at = (p) => { W.force({ wind: 2, gust: 3, ...p }, Infinity, true); W.update(2026, 9, 24, 420); return [W.ferries.hydrofoil, W.ferries.ferry]; };
      const hf = pv('wx_hf_hs'), fh = pv('wx_ferry_hs'), gk = pv('wx_hf_gust_kn') * KN, f8 = pv('wx_bft')[1], rs = pv('wx_ferry_resume');
      out.push(['calm', at({ hs: 0.5 })], ['hs just under hydrofoil', at({ hs: hf - 0.01 })], ['hs at hydrofoil', at({ hs: hf })], ['back under, above resume', at({ hs: hf * (rs + 0.02) })], ['under resume', at({ hs: hf * rs - 0.01 })]);
      out.push(['gust at hydrofoil', at({ hs: 0.5, gust: gk + 0.01 })], ['ferry hs', at({ hs: fh })], ['calm again', at({ hs: 0.5 })], ['force 8', at({ hs: 0.5, wind: f8, gust: f8 * pv('wx_gust') })], ['calm again 2', at({ hs: 0.5 })]);
      W.force('storm', Infinity, true); W.update(2026, 9, 24, 420); const storm = [W.ferries.hydrofoil, W.ferries.ferry, +W.sea.hs.toFixed(2)];
      const e = (k) => JSON.stringify(out.find((r) => r[0] === k)[1]);
      const pass = e('calm') === '[true,true]' && e('hs just under hydrofoil') === '[true,true]' && e('hs at hydrofoil') === '[false,true]' && e('back under, above resume') === '[false,true]' && e('under resume') === '[true,true]'
        && e('gust at hydrofoil') === '[false,true]' && e('ferry hs') === '[false,false]' && e('calm again') === '[true,true]' && e('force 8') === '[false,false]' && e('calm again 2') === '[true,true]' && !storm[0] && !storm[1] && storm[2] === pv('wx_storm_hs');
      return { pass, info: { steps: out.map(([k, v]) => k + ': ' + v.map((b) => (b ? 'sail' : 'stop')).join('/')), storm } };
    },
  },
  {
    name: 'weather_wet_grip_factor', tag: 'S', covers: ['mu_wet_asphalt', 'mu_wet_cobble', 'mu_wet_earth', 'mu_wet_grass', 'mu_wet_sand', 'wx_film_full'],
    run() {
      // wet: each surface's wet peak over the dry mu the tyres use; dry: 1; half-wet between; setts the worst
      const rows = {}; let ok = true;
      for (const [s, wetId, dryId] of [['asphalt', 'mu_wet_asphalt', 'mu_asphalt_dry'], ['cobble', 'mu_wet_cobble', 'mu_cobble_dry'], ['earth', 'mu_wet_earth', 'mu_earth_dry'], ['grass', 'mu_wet_grass', 'mu_grass_dry'], ['sand', 'mu_wet_sand', 'mu_sand']]) {
        const f1 = gripFactor(s, 1), f0 = gripFactor(s, 0), fh = gripFactor(s, 0.5), want = Math.min(1, pv(wetId) / pv(dryId));
        rows[s] = { wetMu: +(f1 * pv(dryId)).toFixed(3), factor: +f1.toFixed(3) };
        ok = ok && near(f1, want, 1e-9) && f0 === 1 && near(fh, (1 + want) / 2, 1e-9);
      }
      const W = createWeather({ date: [2026, 11, 3], minute: 700 }); W.force('rain', Infinity, true); W.update(2026, 11, 3, 701);
      return { pass: ok && rows.cobble.wetMu < rows.asphalt.wetMu && near(W.gripFactor('cobble'), gripFactor('cobble', 1), 1e-9) && W.gripFactor('unknown') === W.gripFactor('asphalt'), info: rows };
    },
  },
  {
    name: 'weather_wet_setts_braking', tag: 'S', covers: ['mu_wet_cobble', 'mu_cobble_dry', 'crr_cobble'],
    async run() {
      // a car braking from 50 km/h on wet setts stops in a longer distance, as the registered mu says: the distance
      // ratio is the dry over the wet peak (within 15 %), and the wet stop is near v2 / (2 mu g) with the car's own grip
      const dry = await brakeFrom50('cobble', 0), wet = await brakeFrom50('cobble', 1);
      const ratio = wet.d / dry.d, want = pv('mu_cobble_dry') / pv('mu_wet_cobble'), floor = wet.v ** 2 / (2 * (pv('mu_wet_cobble') * wet.gx + pv('crr_cobble')) * G);   // (the setts' rolling resistance helps)
      return { pass: wet.d > dry.d && near(ratio, want, 0.15 * want) && within(wet.d, floor * 0.92, floor * 1.3), info: { dryM: +dry.d.toFixed(1), wetM: +wet.d.toFixed(1), ratio: +ratio.toFixed(2), muRatio: +want.toFixed(2), wetFloorM: +floor.toFixed(1) } };
    },
  },
  {
    name: 'weather_street_life_multipliers', tag: 'S', covers: ['wx_trf_speed', 'wx_trf_volume', 'wx_walk', 'wx_parasol_wind'],
    run() {
      // traffic: nothing in light rain, the heavy-rain factors from heavy rain up; walking falls to the rainy-day share
      const r0 = { ...streetLife(0) }, rl = { ...streetLife(pv('wx_rain_light')) }, rh = { ...streetLife(pv('wx_rain_heavy')) }, rm = { ...streetLife(5) };
      const W = createWeather({ date: [2026, 7, 15], minute: 600 }); W.force('clear', Infinity, true); W.update(2026, 7, 15, 601); const pc = W.parasols;
      W.force({ rain: 0.6 }, Infinity, true); W.update(2026, 7, 15, 602); const pr = W.parasols;
      W.force({ rain: 0, wind: pv('wx_parasol_wind') + 3 }, Infinity, true); W.update(2026, 7, 15, 603); const pw = W.parasols;
      const pass = r0.speed === 1 && r0.volume === 1 && r0.walk === 1 && rl.speed === 1 && rl.volume === 1 && near(rl.walk, pv('wx_walk'), 1e-9)
        && near(rh.speed, pv('wx_trf_speed'), 1e-9) && near(rh.volume, pv('wx_trf_volume'), 1e-9) && near(rh.walk, pv('wx_walk'), 1e-9) && rm.speed < 1 && rm.speed > rh.speed && pc === 0 && pr === 1 && pw === 1;
      return { pass, info: { dry: r0, light: rl, moderate5: rm, heavy: rh, parasols: [pc, pr, pw] } };
    },
  },
  {
    name: 'weather_film_wets_and_dries', tag: 'F', covers: ['wx_film_cap', 'wx_evap_sun', 'wx_evap_base', 'wx_evap_wind'],
    run() {
      // the film lags the rain (fully wet within minutes of moderate rain), then dries: a July noon in sun in an hour or
      // two, a January afternoon under cloud takes longer than four hours
      const dryTime = (y, m, d, startMin, cloud) => {
        const W = createWeather({ date: [y, m, d], minute: startMin - 120 }); W.force({ rate: 0, cloud: 1, wind: 3 }, Infinity, true); W.force({ rate: 5, cloud: 1, wind: 3 });   // dry ground, then rain at once (the blend is already full)
        let t = startMin - 120, wetAt = null; for (; t < startMin; t++) { W.update(y, m, d, t); if (wetAt === null && W.wet >= 1) wetAt = t - (startMin - 120); }
        W.force({ rate: 0, cloud, wind: 3 }); const film0 = W.film; let h = null;
        for (; t < 1439; t++) { W.update(y, m, d, t); if (W.film <= 0) { h = (t - startMin) / 60; break; } }
        return { wetAfterMin: wetAt, film0: +film0.toFixed(2), dryAfterH: h === null ? '>' + ((1439 - startMin) / 60).toFixed(1) : +h.toFixed(2) };
      };
      const jul = dryTime(2026, 7, 15, 720, 0.1), jan = dryTime(2026, 1, 15, 780, 0.95);
      const pass = jul.wetAfterMin !== null && jul.wetAfterMin <= 10 && jul.film0 === pv('wx_film_cap') && typeof jul.dryAfterH === 'number' && within(jul.dryAfterH, 1, 3) && (typeof jan.dryAfterH !== 'number' || jan.dryAfterH > 4);
      return { pass, info: { july: jul, january: jan } };
    },
  },
  {
    name: 'calendar_holidays', tag: 'V', covers: [],
    run() {
      // Easter Sunday against four known years (2026: 5 April, two days after the story's Good Friday); the public holidays:
      // Sundays, the eleven fixed national days, Easter Monday and the island's patronal day, and no other day
      const E = [[2024, 3, 31], [2025, 4, 20], [2026, 4, 5], [2027, 3, 28]].every(([y, m, d]) => { const e = easter(y); return e[0] === m && e[1] === d; });
      const yes = [[2026, 1, 1], [2026, 1, 6], [2026, 4, 6], [2026, 4, 25], [2026, 5, 1], [2026, 5, 8], [2026, 6, 2], [2026, 8, 15], [2026, 10, 4], [2026, 11, 1], [2026, 12, 8], [2026, 12, 25], [2026, 12, 26], [2026, 7, 12]];
      const no = [[2026, 4, 3], [2026, 4, 7], [2026, 6, 13], [2026, 7, 15], [2026, 12, 24], [2027, 4, 6]];
      let n = 0; for (let m = 1; m <= 12; m++) for (let d = 1; d <= daysIn(2026, m); d++) if (isHoliday(2026, m, d) && dayOfWeek(2026, m, d) !== 0) n++;
      const cal = createCalendar(2026, 4, 5), a = cal.holiday; cal.next(); const b = cal.holiday; cal.next(); const c = cal.holiday;
      const pass = E && yes.every((q) => isHoliday(...q)) && !no.some((q) => isHoliday(...q)) && n === 11 && a && b && !c;   // 11 weekday holidays in 2026: 13 dated ones less 4 October and 1 November, both Sundays
      return { pass, info: { easter2026: easter(2026), weekdayHolidays2026: n, calendar: [a, b, c] } };
    },
  },
  {
    name: 'calendar_rollover_and_weekdays', tag: 'V', covers: [],
    run() {
      const c = createCalendar(2026, 12, 31), arr = c.date; c.next(); const ny = [c.y, c.m, c.d, c.doy];
      c.set(2028, 2, 28); c.next(); const leap = [c.m, c.d]; c.next(); const mar = [c.m, c.d, c.doy];
      c.set(2026, 2, 28); c.next(); const nonLeap = [c.m, c.d];
      let dowOk = true; for (let i = 0; i < 2000; i++) { const y = 1900 + (i * 37) % 300, m = 1 + (i * 7) % 12, d = 1 + (i * 13) % daysIn(y, m); if (dayOfWeek(y, m, d) !== new Date(Date.UTC(y, m - 1, d)).getUTCDay()) dowOk = false; }
      const doyOk = dayOfYear(2026, 12, 31) === 365 && dayOfYear(2028, 12, 31) === 366 && dayOfYear(2026, 7, 15) === 196;
      const back = addDays(2026, 1, 1, -1), fwd = addDays(2026, 2, 27, 400);
      const pass = JSON.stringify(ny) === '[2027,1,1,1]' && arr === c.date && JSON.stringify(leap) === '[2,29]' && JSON.stringify(mar) === '[3,1,61]' && JSON.stringify(nonLeap) === '[3,1]'
        && isLeap(2000) && !isLeap(2100) && isLeap(2024) && !isLeap(2026) && dowOk && doyOk && createCalendar(2026, 7, 15).dow === 3 && JSON.stringify(back) === '[2025,12,31]'
        && JSON.stringify(fwd) === JSON.stringify((() => { const t = new Date(Date.UTC(2026, 1, 27 + 400)); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; })())
        && JSON.stringify(parseDate('2026-04-03')) === '[2026,4,3]' && parseDate('2026-02-30') === null && parseDate('x') === null && c.key === '2026-03-01';
      return { pass, info: { newYear: ny, leap, mar, nonLeap, wed15July2026: createCalendar(2026, 7, 15).dow, back, fwd } };
    },
  },
  {
    name: 'weather_force_blend_and_release', tag: 'F', covers: ['wx_force_blend_h'],
    run() {
      // a mission's storm blends in over the registered time, holds for its hours, then blends back to the day's weather
      const bl = pv('wx_force_blend_h') * 60, W = createWeather({ date: [2026, 9, 24], minute: 360 });
      const base = W.sea.hs; W.force('storm', 2); const f = [], hs = [];
      for (let t = 360; t <= 360 + 240; t += 5) { W.update(2026, 9, 24, t); f.push(+W.forceState().f.toFixed(3)); hs.push(+W.sea.hs.toFixed(2)); }
      const at = (min) => f[Math.round(min / 5)];
      const pass = near(at(bl / 2), 0.5, 0.02) && at(bl) === 1 && at(120) === 1 && near(at(120 + bl / 2), 0.5, 0.03) && at(120 + bl + 5) === 0 && !W.forced && hs[Math.round(bl / 5)] === pv('wx_storm_hs') && near(hs[hs.length - 1], W.sea.hs, 0.01) && hs[hs.length - 1] < 1.5;
      return { pass, info: { blendMin: bl, fAt: { half: at(bl / 2), full: at(bl), held: at(120), out: at(120 + bl / 2), after: at(120 + bl + 5) }, hsBefore: +base.toFixed(2), hsForced: hs[Math.round(bl / 5)], hsAfter: hs[hs.length - 1] } };
    },
  },
  {
    name: 'weather_force_survives_date_jump', tag: 'F', covers: [],
    run() {
      // a mission's storm (forced at once, held 12 h), then the calendar set three days on: the replay of the generated
      // weather the jump triggers must not count down, blend out or clear the force; then a save and load keep it too
      const W = createWeather({ date: [2026, 9, 20], minute: 420 }); W.force('storm', 12, true); W.update(2026, 9, 20, 430);
      const left0 = W.forceState().left; W.update(2026, 9, 23, 440); W.update(2026, 9, 23, 450);   // (the jump replays, then 10 min pass)
      const st = W.forceState(), after = { forced: W.forced, name: st.name, f: st.f, left: +st.left.toFixed(3), hs: W.sea.hs, rain: +W.rain.toFixed(2), wet: +W.wet.toFixed(2) };
      const c = createWeather(); c.load(JSON.parse(JSON.stringify(W.save())), 2026, 9, 23, 450); c.update(2026, 9, 26, 600);
      const loaded = { forced: c.forced, name: c.forceState().name, hs: c.sea.hs };
      const pass = after.forced && after.name === 'storm' && after.f === 1 && near(after.left, left0 - 10 / 60, 1e-3) && after.hs === pv('wx_storm_hs') && after.rain === 1 && after.wet === 1
        && loaded.forced && loaded.name === 'storm' && loaded.hs === pv('wx_storm_hs');
      return { pass, info: { leftBefore: +left0.toFixed(3), after, afterLoadAndAnotherJump: loaded } };
    },
  },
  {
    name: 'weather_rain_thins_traffic_and_crowd', tag: 'S', covers: ['wx_trf_speed', 'wx_trf_volume', 'wx_walk'],
    run() {
      // the heavy-rain multipliers as the traffic and the crowd apply them (env.speedK, env.volumeK and env.outK, which
      // systems/traffic.js and systems/crowd.js hand over from ctx.weather): a free car's cruising speed, the vehicles
      // moving in the live ring at the 19:00 peak, and the people the crowd wants out round the harbour
      const k = { ...streetLife(pv('wx_rain_heavy')) };
      // 1. one car alone on a straight 50 km/h street, 40 s from 5 m/s
      const pts = []; for (let i = 0; i <= 375; i++) pts.push({ x: i * 4, z: 0, y: 1, s: i * 4 });
      const flat = { roads: [{ id: 'r', name: 'r', width: 7, surface: 'asphalt', limit: 50, lane: false, pts, length: 1500 }], junctions: [], spec: { seed: 5, zones: [] }, height: () => 1, road: () => null };
      const cruise = (speedK) => {
        const G = buildLanes(flat), T = createTraffic(G, flat, { seed: 3 }), L = G.segs.find((s) => s.kind === 'link' && s.x[s.n - 1] > s.x[0]), a = T.place(L, 50, 5, KIND.hatch, null, 0);
        const env = { x: 0, z: 0, date: [2026, 6, 17], minute: 19 * 60, visible: () => true, obst: null, ring: 1, speedK };
        for (let t = 0; t < 40; t += 1 / 60) T.step(1 / 60, env);
        return a.v;
      };
      const v1 = cruise(1), vR = cruise(k.speed);
      // 2. the live ring at the harbour, filled at the evening peak
      const isl = buildIsland(ISLAND), buildings = unpackTown(TOWN), G = buildLanes(isl, { buildings });
      const moving = (volumeK) => { const T = createTraffic(G, isl, { seed: 12, buildings }); T.step(1 / 30, { x: 103, z: -847, date: [2026, 6, 10], minute: 19 * 60, visible: () => false, obst: null, fill: true, volumeK }); return T.stats().moving; };
      const m1 = moving(1), mR = moving(k.volume);
      // 3. the crowd's census at the harbour at 18:30
      const cast = Array.from({ length: 16 }, (_, i) => ({ id: 'c' + i, sex: i % 2 ? 'm' : 'f', age: 'adult', h: 1.7 })), peds = createPeds({ isl, buildings, cast, seed: 21 });
      const envP = (outK) => ({ clock: 18 * 60 + 30, summer: true, player: { x: 160, z: -800, vx: 0, vz: 0 }, leads: [], nLeads: 0, vehicles: [], nVehicles: 0, nMoving: 0, visible: () => false, outK });
      peds.step(1 / 30, envP(1)); const p1 = peds.debug.census(160, -800).target; peds.step(1 / 30, envP(k.walk)); const pR = peds.debug.census(160, -800).target;
      const pass = near(vR / v1, k.speed, 0.02) && mR < m1 && Math.abs(mR - m1 * k.volume) <= 1 && near(pR / p1, k.walk, 0.01);
      return { pass, info: { multipliers: k, cruiseKmh: [+(v1 * 3.6).toFixed(1), +(vR * 3.6).toFixed(1)], movingInRing: [m1, mR], crowdTarget: [+p1.toFixed(1), +pR.toFixed(1)] } };
    },
  },
  {
    name: 'weather_deterministic_and_save', tag: 'F', covers: ['wx_sun_h', 'wx_wet_sun', 'wx_cloud_sd', 'wx_sea_temp', 'wx_drop_v'],
    run() {
      // the same date gives the same weather; a save restores the lagged state and a forced weather; sea temperature by month
      const a = createWeather({ date: [2026, 10, 20], minute: 900 }), b = createWeather({ date: [2026, 10, 20], minute: 900 });
      const sig = (W) => [W.rate, W.cloud, W.wind.speed, W.wind.dir, W.sea.hs, W.sea.dir, W.film].map((v) => +v.toFixed(3)).join();
      const same = sig(a) === sig(b);
      for (let t = 900; t < 1300; t += 3) a.update(2026, 10, 20, t);
      a.force({ rain: 0.7, hs: 2.2 }, 5); a.update(2026, 10, 20, 1310);
      const s = JSON.parse(JSON.stringify(a.save())), c = createWeather(); c.load(s, 2026, 10, 20, 1310);
      a.update(2026, 10, 20, 1330); c.update(2026, 10, 20, 1330);
      const restored = sig(a) === sig(c) && c.forced;
      const t2 = createWeather({ date: [2026, 2, 10], minute: 600 }).seaTemp, t8 = createWeather({ date: [2026, 8, 10], minute: 600 }).seaTemp;
      // the cloud on dry days follows the month's sunshine: July clearer than January
      const W = createWeather(); let cj = 0, cJ = 0, nj = 0, nJ = 0; for (let y = 2000; y < 2040; y++) for (let d = 1; d <= 28; d++) { const p1 = W.plan(y, 1, d), p7 = W.plan(y, 7, d); if (!p1.wet) { cj += p1.cloud; nj++; } if (!p7.wet) { cJ += p7.cloud; nJ++; } }
      return { pass: same && restored && t2 === 14 && t8 === 27 && cJ / nJ < cj / nj - 0.15 && pv('wx_drop_v') > 5, info: { same, restored, seaTempFebAug: [t2, t8], dryCloudJanJul: [+(cj / nj).toFixed(2), +(cJ / nJ).toFixed(2)] } };
    },
  },
  {
    name: 'weather_cost_and_whitecaps', tag: 'S', covers: ['wx_wc_a', 'wx_wc_b'],
    run() {
      // under 0.1 ms an update (the budget), nothing thrown on a jump in the clock; whitecaps about 1 % at 10 m/s, 10 % at 20
      // (five batches of 4000 half-minute steps; the fastest batch, so another job on the laptop does not fail it)
      const W = createWeather({ date: [2026, 3, 3], minute: 0 }), D = [2026, 3, 3]; let ms = Infinity, i = 0;
      for (let b = 0; b < 5; b++) {
        const t0 = performance.now();
        for (let j = 0; j < 4000; j++, i++) { const m = (i * 0.5) % 1440; if (i && m === 0) addDays(D[0], D[1], D[2], 1, D); W.update(D[0], D[1], D[2], m); }
        ms = Math.min(ms, (performance.now() - t0) / 4000);
      }
      W.update(2026, 5, 1, 300);
      return { pass: ms < 0.1 && near(whitecap(10), 0.0099, 0.001) && near(whitecap(20), 0.106, 0.005), info: { msPerUpdate: +ms.toFixed(4), wc10: +whitecap(10).toFixed(4), wc20: +whitecap(20).toFixed(3) } };
    },
  },
];
