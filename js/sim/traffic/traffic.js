// The island's traffic: cars, small 4x4s, vans, three-wheelers and scooters driving the lane graph (lanes.js) as
// one-dimensional agents with the Intelligent Driver Model (idm.js), junction priority with a conflict-zone hold
// and gap acceptance, kerb and double parking, and a ring of live traffic around the player. Pure and deterministic
// for a seed (no DOM, three.js or Rapier). Traffic is regenerated, never saved: parked cars come from a seeded layout
// (the same cars stand in the same places every time) and moving traffic is respawned around the player.
//   const T = createTraffic(G, isl, { seed, max })
//   T.step(dt, env)   env: { x, z (the player), date: [y, m, d], minute (0..1440), visible(x, y, z) -> bool (spawning and
//                     despawning only out of sight), obst: { n, x, z, vx, vz, hx, hz, len, wid, car } (the player's
//                     cars and people near the road: leaders for the traffic), ring (m, optional), fill (bool: spawn
//                     anywhere in the ring, used at start), speedK, volumeK (rain: desired speeds and the
//                     volume times these, js/game/systems/weather.js; default 1) }
//   T.agents          the pool: { active, id, kind, len, wid, h, x, y, z, yaw, pitch, hx, hz, v, brake, back, lat,
//                     paint, helmet, rider, seg, s, ... }; poses are for the end of the step (px, pz, pyaw: the step before)
//   T.parked          [{ x, y, z, yaw, pitch, kind, len, wid, paint, double, on (present now) }]
//   T.near(x, z, r, out)  fills out with { x, z, y, yaw, hx, hz, speed, len, wid, kind, parked } (pooled), returns the count
//   T.stats()         { moving, parked, spawned, despawned, stuck, collisions? }
// Volume (relative to the evening peak) follows the ARPAC pollutant curve: trafficVolume(date, minute); density at the
// peak is an estimate (trf_density_peak). Every number is in the registry below.
import { register, S, C, pv } from '../params.js';
import { idmAccel, criticalGap, BRAKE_MAX } from './idm.js';
import { makeRng, hash2 } from '../rng.js';
import { supermini, jimny } from '../vehicle/specs.js';
import { interp } from '../vmath.js';

register({
  arpac_procida: { t: 'ARPAC (2023), air quality campaign at Procida, Largo Caduti: weekday peaks 07:00-09:00 and from 19:00, Saturday peaks smaller, Sunday lowest; 2022 anti-traffic hours 10:30-12:30, 17:30-20:00, 21:00-00:30 (July), 10:00-12:00 and a Friday-Sunday ZTL from 21:00 (October); NO2 and benzene fell by over half on restricted days', u: 'https://www.snpambiente.it/wp-content/uploads/2023/05/2022_2023_Relazione_QA_Procida_per-sito-ARPACfinale-2.pdf' },
  eurostat_fleet: { t: 'Eurostat tran_r_vehst (research report): Italy fleet shares 76.6 % cars, 14.3 % motorcycles, 8.9 % vans and lorries', u: 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/tran_r_vehst?format=JSON&lang=EN&geo=EL&geo=IT&sinceTimePeriod=2021' },
  isole_sost: { t: 'Legambiente and CNR-IIA, Isole Sostenibili 2024: Procida, Ponza and Ventotene have 46-51 registered cars per 100 residents', u: 'https://iia.cnr.it/wp-content/uploads/2024/06/Isole_Sostenibili_2024.pdf' },
  hdmotori: { t: 'HDmotori (2022): Procida, about 7,500 cars and more than 3,000 scooters for 10,000 people; mostly small city cars (unsourced magazine claim; research report 2 plans on about 300 scooters per 1,000 residents)', u: 'https://www.hdmotori.it/auto/recensioni/n554523/biro-share-come-funziona-quanto-costa-app-prova/' },
  trendline: { t: 'Trendline final report (EU, about 2025): Italy, urban roads, cars: mean 44.4 km/h, 85th percentile 60.0 km/h (read from figure labels)', u: 'https://ppdb.mk.gov.lv/wp-content/uploads/2025/12/trendline-final-report.pdf' },
  trento30: { t: 'Comune di Trento, Gardolo zone 30: median 38 km/h, 85th percentile 46 km/h, 82.9 % above the limit', u: 'https://www.comune.trento.it/ocmultibinary/download/38266/1500822/6/443f357fec6741c6fae3aae7d4f92e5b.pdf/file/Allegato-A.pdf' },
  trf_yannis: { t: 'Yannis, Papadimitriou and Theofilatos (2013): Athens one-way central street, approach speed mean 25.2 km/h, SD 7.8 (n = 243); illegal parking present in 82 % of observations', u: 'https://www.nrso.ntua.gr/geyannis/wp-content/uploads/geyannis-pj78m.pdf' },
  ntua_gp1: { t: 'NTUA Road Safety Observatory sheet gp1: Greek urban roads signed 50 km/h, 2025 mean speeds: cars 41.2, motorcycles 44.5, vans and light trucks 39.2 km/h', u: 'https://www.nrso.ntua.gr/wp-content/uploads/gp1.pdf' },
  wiki_doblo: { t: 'Wikipedia, Fiat Doblo (type 263, short): 4,390 x 1,832 x 1,845 mm, wheelbase 2,755 mm', u: 'https://en.wikipedia.org/wiki/Fiat_Dobl%C3%B2' },
  wiki_ape: { t: 'Wikipedia, Piaggio Ape (Ape 500, closest published): 2,490 x 1,260 x 1,550 mm, wheelbase 1,590 mm', u: 'https://en.wikipedia.org/wiki/Piaggio_Ape' },
  moltobene_ape: { t: 'Molto Bene, Ape 50 technical data: factory top speed 37 km/h', u: 'https://www.molto-bene.com/en/ape-50-technische-gegevens' },
  ps1000_px: { t: '1000PS, Vespa PX 125 Touring (the classic step-through): 1,780 x 750 x 1,110 mm, wheelbase 1,250 mm, seat height 810 mm, 10 in wheels front and rear, kerb mass 120 kg', u: 'https://www.1000ps.com/en-gb/model/8351/vespa-px-125-touring' },
  asaps_ulisse: { t: 'ASAPS / Ulisse roadside observations: helmet use 76.6 % in the South and islands (99.9 % North)', u: 'https://asaps.it/downloads/files/DOSI_Il_Sistema_Ulisse.pdf' },
  protothema_dp: { t: 'Proto Thema (2021), Eurobarometer survey: 28 % of Greek motorists admit to double parking', u: 'https://en.protothema.gr/2021/05/12/73-greeks-do-not-comply-with-highway-code-laws-eurobarometer-survey-shows/' },
  tmpe_despawn: { t: 'TM:PE wiki (Cities: Skylines): stuck vehicles are despawned; research report 2 places the spawn ring a few hundred metres out (estimate)', u: 'https://github.com/CitiesSkylinesMods/TMPE/wiki/Toggle-Despawn' },
}, {
  // time of day and week (relative to the evening peak)
  trf_peak_am: S([7, 9], 'h', 'arpac_procida', 'weekday morning peak'),
  trf_peak_pm: S(19, 'h', 'arpac_procida', 'weekday evening peak from 19:00'),
  trf_restrict_jul: S([[10.5, 12.5], [17.5, 20], [21, 24.5]], 'h', 'arpac_procida', 'July anti-traffic hours (2022 ordinance, reused)'),
  trf_restrict_oct: S([[10, 12]], 'h', 'arpac_procida', 'October anti-traffic hours; plus a Friday to Sunday ZTL from 21:00'),
  trf_midday: C(0.7, '', 'arpac_procida', 'ESTIMATE: level between the peaks (the curve dips; the depth is not measured)', [0.5, 0.85]),
  trf_night: C(0.08, '', 'arpac_procida', 'ESTIMATE: level from 01:00 to 05:00', [0.03, 0.2]),
  trf_saturday: C(0.85, '', 'arpac_procida', 'ESTIMATE: Saturday peaks smaller than weekdays', [0.7, 0.95]),
  trf_sunday: C(0.65, '', 'arpac_procida', 'ESTIMATE: Sunday lowest (fewer motorcycles and quadricycles)', [0.45, 0.85]),
  trf_restricted: C(0.4, '', 'arpac_procida', 'ESTIMATE: moving vehicles in restricted hours, inferred from the over-50 % fall in NO2 (research report 2: 0.3 to 0.5)', [0.3, 0.5]),
  trf_ztl_r: C(0.8, '', 'arpac_procida', 'ESTIMATE: the restricted hours hold in a limited-traffic zone: within this share of the radius of the Centro and Terra Alta settlement zones (data/island.js). ARPAC measured on the central street; the zone\'s perimeter is not published. The harbour front and the island roads keep the normal curve', [0.5, 1.0]),
  trf_density_peak: C(5.0, 'veh/km', 'isole_sost', 'ESTIMATE: vehicles moving per km of lane at the evening peak. Not measured. From 46-51 cars and about 30 scooters per 100 residents (about 8,400 vehicles), 82 % circulating (ISTAT), 2-5 % of them in motion at a peak-hour moment (short island trips: 2-3 trips of about 6 min a day, about 12 % in the peak hour; the upper half, as rush hours are described as a serious problem), over Procida\'s 34 km of car road (57 km of lane)', [2, 7]),
  // the mix
  it_share_cars: S(0.766, '', 'eurostat_fleet', 'Italy, cars in the vehicle fleet'),
  it_share_vans: S(0.089, '', 'eurostat_fleet', 'Italy, vans and lorries'),
  isl_cars_per_100: C(48.5, 'per 100 residents', 'isole_sost', 'middle of the 46-51 measured on Procida, Ponza and Ventotene', [46, 51]),
  isl_scooters_per_100: C(30, 'per 100 residents', 'hdmotori', 'ESTIMATE: about 300 scooters per 1,000 residents (planning value; the magazine claim is unsourced)', [25, 35]),
  trf_ape_share: C(0.03, '', 'wiki_ape', 'ESTIMATE: share of three-wheelers in traffic (no Ape share was found for any island road)', [0.01, 0.06]),
  trf_hatch_share: C(0.8, '', 'hdmotori', 'ESTIMATE: cars are mostly small city cars; the rest small 4x4s', [0.6, 0.95]),
  // free-flow speeds
  spd_urban_mean: S(44.4, 'km/h', 'trendline', 'Italy, urban, cars: mean on 50 km/h streets'),
  spd_urban_p85: S(60.0, 'km/h', 'trendline', 'Italy, urban, cars: 85th percentile'),
  spd_zone30_median: S(38, 'km/h', 'trento30', 'zone 30: median'),
  spd_zone30_p85: S(46, 'km/h', 'trento30', 'zone 30: 85th percentile'),
  spd_narrow_mean: S(25.2, 'km/h', 'trf_yannis', 'narrow one-way street: mean'),
  spd_narrow_sd: S(7.8, 'km/h', 'trf_yannis', 'narrow one-way street: standard deviation'),
  spd_moto_delta: S(3.3, 'km/h', 'ntua_gp1', 'motorcycles faster than cars (44.5 against 41.2 km/h)'),
  spd_van_delta: S(-2.0, 'km/h', 'ntua_gp1', 'vans slower than cars (39.2 against 41.2 km/h)'),
  ape_vmax: S(37, 'km/h', 'moltobene_ape', 'three-wheeler factory top speed (Ape 50)'),
  // the other vehicles' sizes (cars: js/sim/vehicle/specs.js)
  van_dims: S([4.39, 1.832, 1.845, 2.755], 'm', 'wiki_doblo', 'small van: length, width, height, wheelbase'),
  ape_dims: S([2.49, 1.26, 1.55, 1.59], 'm', 'wiki_ape', 'three-wheeler: length, width, height, wheelbase'),
  scooter_dims: S([1.78, 0.75, 1.11, 1.25], 'm', 'ps1000_px', 'scooter: length, width, height, wheelbase'),
  scooter_seat_h: S(0.81, 'm', 'ps1000_px', 'scooter seat height'),
  scooter_tyre_r: C(0.207, 'm', 'ps1000_px', 'ESTIMATE: wheel radius, the cited 10 in rims with the classic 3.50-10 tyre, its section height taken as 90 % of the 3.50 in width (a bias tyre; no measured diameter was found)', [0.195, 0.215]),
  ape_mass: S(260, 'kg', 'moltobene_ape', 'three-wheeler (van body) empty mass'),
  scooter_mass: S(120, 'kg', 'ps1000_px', 'scooter kerb mass'),
  van_mass: C(1500, 'kg', 'wiki_doblo', 'ESTIMATE: a small van with its driver (the Doblo page gives no mass in the cited data)', [1350, 1750]),
  occupant_mass: C(75, 'kg', 'moltobene_ape', 'ESTIMATE: driver or rider added to the three-wheeler and scooter masses (the car test masses include theirs)', [60, 90]),
  helmet_share: S(0.766, '', 'asaps_ulisse', 'riders wearing a helmet, South and islands'),
  // parking
  park_presence: S(0.82, '', 'trf_yannis', 'share of street observations with illegal parking present (each 40 m stretch of a settlement street)'),
  park_occupancy: C(0.6, '', 'isole_sost', 'ESTIMATE: share of kerb spaces taken where a stretch has parking (46-51 cars per 100 residents, parking described as impossible)', [0.4, 0.9]),
  double_park_drivers: S(0.28, '', 'protothema_dp', 'motorists who admit double parking at all (an upper bound for the share at a moment)'),
  trf_pass_speed: C(4.5, 'm/s', 'protothema_dp', 'ESTIMATE: speed past a car stopped in the lane, on the oncoming lane', [3, 7]),
  trf_pass_spare: C(1.0, 's', 'protothema_dp', 'ESTIMATE: time to spare a driver wants before oncoming traffic reaches the one-lane stretch (gap acceptance for passing)', [0.5, 2.5]),
  double_park_share: C(0.06, '', 'protothema_dp', 'ESTIMATE: share of kerb-parked cars on wide two-way streets with a car double-parked alongside at a given moment', [0.02, 0.15]),
  // tiers
  trf_ring: C(320, 'm', 'tmpe_despawn', 'ESTIMATE: live traffic ring around the player; spawning and despawning out of sight beyond 220 m', [200, 500]),
  trf_stuck: C(60, 's', 'tmpe_despawn', 'ESTIMATE: a vehicle stopped this long out of sight is removed', [30, 180]),
});

export const KIND = { hatch: 0, suv: 1, van: 2, ape: 3, scooter: 4 };
export const KIND_NAMES = ['hatch', 'suv', 'van', 'ape', 'scooter'];
// [length, width, height, wheelbase] by kind
export function kindDims() {
  const h = supermini(), j = jimny(), v = pv('van_dims'), a = pv('ape_dims'), s = pv('scooter_dims');
  return [[h.body.length, h.body.width, h.body.height, h.wheelbase], [j.body.length, j.body.width, j.body.height, j.wheelbase], [...v], [...a], [...s]];
}
// mass of a moving vehicle of a kind with its driver (kg): the cars' test masses (js/sim/vehicle/specs.js), the others
export function trafficMass(k) {
  return [supermini().mass, jimny().mass, pv('van_mass'), pv('ape_mass') + pv('occupant_mass'), pv('scooter_mass') + pv('occupant_mass')][k];
}
// shares of moving traffic by kind
export function kindMix() {
  const cars = pv('isl_cars_per_100'), vans = cars * pv('it_share_vans') / pv('it_share_cars'), sc = pv('isl_scooters_per_100'), tot = cars + vans + sc, ape = pv('trf_ape_share'), k = 1 - ape;
  const hs = pv('trf_hatch_share');
  return [cars / tot * hs * k, cars / tot * (1 - hs) * k, vans / tot * k, ape, sc / tot * k];
}

const weekday = (date) => new Date(Date.UTC(date[0], date[1] - 1, date[2])).getUTCDay();   // 0 Sunday
// the limited-traffic zone: the centre and the old town
export const ZTL_ZONES = ['Centro', 'Terra Alta'];
export function inZtl(isl, x, z) { for (const Z of isl.spec.zones || []) if (ZTL_ZONES.includes(Z.name) && Math.hypot(x - Z.x, z - Z.z) < Z.r * pv('trf_ztl_r')) return true; return false; }
// is the zone's restriction in force at this date and minute?
export function restricted(date, minute) {
  const h = (((minute / 60) % 24) + 24) % 24, wd = weekday(date);
  const win = date[1] === 7 ? pv('trf_restrict_jul') : date[1] === 10 ? pv('trf_restrict_oct') : null;
  if (win) for (const [w0, w1] of win) if ((h >= w0 && h < w1) || (h + 24 >= w0 && h + 24 < w1)) return true;
  return date[1] === 10 && h >= 21 && (wd === 5 || wd === 6 || wd === 0);
}
// traffic relative to the evening peak (0..1) at a date and minute of the day; inside the limited-traffic zone
// (ztl true) the restricted hours cut it
export function trafficVolume(date, minute, ztl = false) {
  const h = (((minute / 60) % 24) + 24) % 24, [a0, a1] = pv('trf_peak_am'), p = pv('trf_peak_pm'), mid = pv('trf_midday'), night = pv('trf_night');
  const shape = [[0, night * 2], [1, night], [5, night], [a0 - 1, 0.45], [a0, 1], [a1, 1], [a1 + 1, mid], [p - 2, mid], [p - 1, 0.85], [p, 1], [p + 2, 1], [p + 3, 0.6], [23.5, 0.25], [24, night * 2]];
  let v = interp(shape, h);
  const wd = weekday(date);
  if (wd === 0) v *= pv('trf_sunday'); else if (wd === 6) v *= pv('trf_saturday');
  if (ztl && restricted(date, minute)) v *= pv('trf_restricted');
  return v;
}

// desired speed (m/s) on a link of class cls for a driver of kind k with personal z-score zs
const SD85 = 1.0364;   // the 85th percentile of a normal distribution in standard deviations
export function desiredSpeed(cls, k, zs) {
  let mean, sd;
  if (cls === 'lane') { mean = pv('spd_narrow_mean'); sd = pv('spd_narrow_sd'); }
  else if (cls === 'zone30') { mean = pv('spd_zone30_median'); sd = (pv('spd_zone30_p85') - mean) / SD85; }
  else { mean = pv('spd_urban_mean'); sd = (pv('spd_urban_p85') - mean) / SD85; }
  let kmh = mean + zs * sd + (k === KIND.scooter ? pv('spd_moto_delta') : k === KIND.van ? pv('spd_van_delta') : 0);
  if (k === KIND.ape) kmh = Math.min(kmh, pv('ape_vmax') * 0.95);
  return Math.max(8, kmh) / 3.6;
}

const PAINTS = [0xe9e7e1, 0xd8d8d4, 0xb9bec2, 0x8d9398, 0x3a3f45, 0x17191b, 0x2d5f8a, 0x8c2f2a, 0x7a2230, 0x5b6b48, 0xc9b28a, 0x2f8f86, 0xd9a441, 0xf2f2ef, 0x9fb7c4, 0x6e4b3a];
// a driver drawn from the mix: kind, personal desired-speed z-score (clipped at 2 SD), paint, helmet, rider (into out)
let CUM = null;
export function drawDriver(rng, out = {}) {
  if (!CUM) { CUM = []; kindMix().reduce((q, v, i) => (CUM[i] = q + v), 0); }
  const u = rng.next(); let k = 0; while (k < CUM.length - 1 && u > CUM[k]) k++;
  out.kind = k; out.zs = Math.max(-2, Math.min(2, rng.normal())); out.paint = PAINTS[Math.floor(rng.next() * PAINTS.length)];
  out.helmet = rng.next() < pv('helmet_share'); out.rider = Math.floor(rng.next() * 4);
  return out;
}
const LOOK = 90;          // car-following look-ahead (m)
const LAT_RATE = 1.2;     // lateral speed when moving over (m/s)
const PASS_CLEAR = 0.5;   // side clearance kept past a parked car where there is room (m)
const SQUEEZE = 0.1;      // the least side clearance, at a crawl (m)
const ZONE = 16;          // a bottleneck's zone either side, where a passer moves out and back (m)

export function createTraffic(G, isl, opts = {}) {
  const seed = opts.seed ?? isl.spec.seed, MAX = opts.max ?? 96, dims = kindDims(), mix = kindMix();
  const cum = []; mix.reduce((q, v, i) => (cum[i] = q + v), 0);
  const segs = G.segs;
  for (const sg of segs) { sg.occ = []; sg.hold = 0; sg.obs = null; }
  for (const sg of segs) if (sg.kind === 'turn') sg.tc = criticalGap(sg.in.rank >= 2 && sg.move === 'left' ? 'majorLeft' : sg.move === 'straight' || sg.move === 'U' ? 'through' : sg.move);
  // a dead link leads only into cul-de-sacs (every way on ends in a turn-round); traffic avoids them
  for (const sg of segs) if (sg.kind === 'link') sg.dead = sg.to.kind === 'end';
  for (let it = 0, ch = true; ch && it < 50; it++) { ch = false; for (const sg of segs) if (sg.kind === 'link' && !sg.dead) { const outs = sg.turns.filter((t) => t.move !== 'U'); if (outs.length && outs.every((t) => t.out.dead)) { sg.dead = true; ch = true; } } }

  // ---- spawn chunks: 25 m pieces of every link ----
  const chunks = [];
  for (const sg of segs) if (sg.kind === 'link') { const m = sg.n >> 1; sg.ztl = inZtl(isl, sg.x[m], sg.z[m]); }
  for (const sg of segs) if (sg.kind === 'link' && !(sg.dead && !sg.main)) for (let s = 0; s < sg.length - 6; s += 25) { const i = Math.min(sg.n - 1, Math.round(((s + 12) / sg.length) * (sg.n - 1))); chunks.push({ seg: sg, s0: s + 3, s1: Math.min(sg.length - 15, s + 25), x: sg.x[i], z: sg.z[i], ztl: inZtl(isl, sg.x[i], sg.z[i]) }); }
  let restrictedNow = false;

  // ---- parked cars (seeded per street stretch: they stand in the same places every time) ----
  // At the kerb, half on the pavement where the buildings leave room (the moving lane stays clear), else inside a
  // one-way lane's carriageway (traffic squeezes by). Two-way streets narrower than 6.5 m get none: a van could not get
  // by without crossing the centre line. Double parking only beside a kerb car on a wide two-way street whose far kerb
  // is clear; it comes and goes.
  const parked = [], zones = isl.spec.zones || [], WMAX = Math.max(...dims.map((d) => d[1]));
  const inTown = (x, z) => zones.some((Z) => Math.hypot(x - Z.x, z - Z.z) < Z.r * 0.85);
  const prng = makeRng(seed * 7 + 11), STRETCH = 40;
  const P = { x: 0, z: 0, y: 0, hx: 1, hz: 0, pitch: 0, i: 0 };
  const BG = 16, bgrid = new Map(), bk = (i, j) => i * 73856093 ^ j * 19349663;
  for (const b of opts.buildings || []) {
    const R = Math.hypot(b.w, b.d) / 2 + 1;
    for (let i = Math.floor((b.x - R) / BG); i <= Math.floor((b.x + R) / BG); i++) for (let j = Math.floor((b.z - R) / BG); j <= Math.floor((b.z + R) / BG); j++) { const k = bk(i, j); if (!bgrid.has(k)) bgrid.set(k, []); bgrid.get(k).push(b); }
  }
  const inBuilding = (x, z) => { const L = bgrid.get(bk(Math.floor(x / BG), Math.floor(z / BG))); if (!L) return false;
    for (const b of L) { const c = Math.cos(b.yaw), sn = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, u = dx * c - dz * sn, v = dx * sn + dz * c; if (Math.abs(u) < b.w / 2 + 0.15 && Math.abs(v) < b.d / 2 + 0.15) return true; } return false; };
  // the connectors (lanes.js) stay clear of parked cars: a passage, not a street to park in
  const connPts = []; for (const c of G.connectors || []) for (const q of c.pts) connPts.push(q);
  const onConnector = (x, z) => { for (const [qx, qz] of connPts) if ((qx - x) ** 2 + (qz - z) ** 2 < 4.5 * 4.5) return true; return false; };
  const fits = (x, z, hx, hz, L, W) => { for (let u = -L / 2; u <= L / 2 + 0.01; u += L / 4) for (const v of [-W / 2, 0, W / 2]) if (inBuilding(x + hx * u - hz * v, z + hz * u + hx * v)) return false; return true; };
  for (const sg of segs) {
    if (sg.kind !== 'link') continue;
    const twoWide = !sg.oneWay && sg.width >= 6.5;
    if (!twoWide && !sg.oneWay) continue;
    // stretches are counted along the road, so both lanes of a two-way street agree on which side has the parking
    const pc = sg.piece, fwd = sg.from === pc.a, rh = hash2(sg.road.id.length * 977 + Math.round(pc.Q[0].x * 10), Math.round(pc.Q[0].z * 10)) * 1e6;
    const narrow = sg.width < 4.2;   // a van parked in a 3.8 m lane would leave no room for another van
    // no parking within 8 m of a junction (the Codice keeps 5 m clear) nor on a bend
    let s = 8;
    while (s < sg.length - 8) {
      const rs = fwd ? pc.s0 + s : pc.s1 - s, k40 = Math.floor(rs / STRETCH);
      const here = hash2(rh, k40) < pv('park_presence') && (!twoWide || (hash2(rh + 1, k40) < 0.5) === fwd);
      const k = prng.next() < (narrow ? 1 : 0.85) ? (prng.next() < pv('trf_hatch_share') ? KIND.hatch : KIND.suv) : KIND.van, D = dims[k];
      const occupied = prng.next() < pv('park_occupancy'), paint = PAINTS[Math.floor(prng.next() * PAINTS.length)], dpr = prng.next(), dpk = prng.next(), dpp = prng.next(), dph = prng.next();
      const rs1 = fwd ? pc.s0 + s + D[0] : pc.s1 - s - D[0], whole = Math.floor(rs1 / STRETCH) === k40;   // inside one stretch
      let straight = true; for (let i = 0; i < sg.n; i++) if (sg.s[i] > s - 3 && sg.s[i] < s + D[0] + 3 && sg.vmax[i] < 9) straight = false;
      if (here && occupied && whole && straight && s + D[0] < sg.length - 8) {
        // half on the pavement if there is room, else (one-way only) at the kerb inside the carriageway
        let latC = null;
        for (const over of twoWide ? [0.55] : [0.55, 0.3, -0.12]) {
          const l = sg.width / 2 - D[1] / 2 + over - sg.offset; poseAt(sg, s + D[0] / 2, P, l);
          if (fits(P.x, P.z, P.hx, P.hz, D[0], D[1])) { latC = l; break; }
        }
        if (latC !== null && inTown(P.x, P.z) && !onConnector(P.x, P.z)) {
          const car = { x: P.x, y: P.y, z: P.z, yaw: Math.atan2(-P.hz, P.hx), pitch: P.pitch, hx: P.hx, hz: P.hz, kind: k, len: D[0], wid: D[1], paint, double: false, on: true, seg: sg, s: s + D[0] / 2, slot: parked.length, ob: null };
          parked.push(car); car.ob = addObs(sg, s, s + D[0], latC - D[1] / 2, null, latC + D[1] / 2);
          const farKerb = (kk) => hash2(rh, kk) < pv('park_presence') && (hash2(rh + 1, kk) < 0.5) !== fwd;
          if (twoWide && dpr < 0.5 && !farKerb(k40 - 1) && !farKerb(k40) && !farKerb(k40 + 1)) {
            const k2 = dpk < 0.7 ? KIND.hatch : KIND.van, D2 = dims[k2], lat2 = latC - D[1] / 2 - 0.25 - D2[1] / 2;
            poseAt(sg, s + D[0] / 2, P, lat2);
            const dp = { x: P.x, y: P.y, z: P.z, yaw: Math.atan2(-P.hz, P.hx), pitch: P.pitch, hx: P.hx, hz: P.hz, kind: k2, len: D2[0], wid: D2[1], paint: PAINTS[Math.floor(dpp * PAINTS.length)], double: true, on: false, seg: sg, s: s + D[0] / 2, slot: parked.length, hk: Math.floor(dph * 1e6), ob: null };
            parked.push(dp); dp.ob = addObs(sg, s + D[0] / 2 - D2[0] / 2, s + D[0] / 2 + D2[0] / 2, lat2 - D2[1] / 2, dp, lat2 + D2[1] / 2);
          }
        }
      }
      s += D[0] + 1.1;
    }
  }
  function addObs(sg, s0, s1, inner, car, outer = 99) {
    if (!sg.obs) sg.obs = [];
    // lock: 1 a passer is using the oncoming lane, -1 oncoming traffic is inside; bn: some vehicle must use the
    // oncoming lane to get past (a double-parked car, or a kerb car too wide for the widest vehicle to squeeze by)
    const o = { s0, s1, inner, outer, car, bn: false, g: null };   // inner, outer: its left and right edges, m right of the lane's centre
    if (!sg.oneWay) o.bn = !!car || inner - SQUEEZE - WMAX / 2 < -(sg.offset - WMAX / 2 - 0.05);   // the widest must cross the centre line
    sg.obs.push(o); sg.obs.sort((a, b) => a.s0 - b.s0); return o;
  }
  // a twin link's arc length at this link's arc length s (the twin runs the other way over the same piece)
  const twinS = (sg, s) => sg.twin.length - s * (sg.twin.length / sg.length);
  // Bottlenecks: on a two-way street, obstacles that some vehicle can pass only over the centre line are grouped per
  // road piece (both lanes together, in road coordinates) where their zones touch. A group is a one-lane stretch: one
  // direction at a time holds it, and the side with the obstacle gives way to the side without (Codice).
  const rsOf = (sg, s) => (sg.from === sg.piece.a ? sg.piece.s0 + s : sg.piece.s1 - s);
  for (const sg of segs) {
    if (!sg.obs || sg.oneWay) continue;
    const pc = sg.piece, fwd = sg.from === pc.a;
    for (const o of sg.obs) { if (!o.bn) continue; const r0 = Math.min(rsOf(sg, o.s0), rsOf(sg, o.s1)), r1 = Math.max(rsOf(sg, o.s0), rsOf(sg, o.s1)); (pc.bno || (pc.bno = [])).push({ o, r0, r1, dir: fwd ? 1 : -1 }); }
  }
  for (const sg of segs) {
    const pc = sg.piece; if (!pc || !pc.bno || pc.grps) continue;
    pc.bno.sort((a, b) => a.r0 - b.r0); pc.grps = []; let g = null;
    for (const e of pc.bno) { if (g && e.r0 - g.r1 < 2 * ZONE + 40) { g.r1 = Math.max(g.r1, e.r1); g.m.push(e.o); g.side |= e.dir > 0 ? 1 : 2; } else { g = { r0: e.r0, r1: e.r1, lock: 0, n: 0, on: [0, 0, 0], m: [e.o], side: e.dir > 0 ? 1 : 2, w: [0, 0, 0], wt: [0, 0, 0] }; pc.grps.push(g); } e.o.g = g; }
  }
  const grpOn = (g) => { for (const o of g.m) if (!o.car || o.car.on) return true; return false; };

  // ---- blocks: a car stopped in the road (the player's after a few seconds, a traffic car left off its line by a
  // crash, a test's) is an obstacle like a double-parked car: on a two-way street it is passed on the oncoming lane
  // when the gap allows, otherwise waited for; on a one-way lane it is squeezed past where there is room ----
  const blocks = [], obstructions = [], lastRecover = { lat: 0, cosh: 0, seg: -1 };
  function addBlock(sg, s, lat, len, wid, rec) {
    const pc = sg.piece, add = (L, s0, s1, inner) => { const o = { s0, s1, inner, outer: inner + wid, car: rec, bn: !L.oneWay, g: null }; (L.obs || (L.obs = [])).push(o); L.obs.sort((p, q) => p.s0 - q.s0); return o; };
    const o = add(sg, s - len / 2, s + len / 2, lat - wid / 2), h = { rec, sg, o, o2: null, g: null, dead: false };
    if (!sg.oneWay && sg.twin) {
      // the same car seen from the other lane, if it reaches into it
      const tw = sg.twin, latB = -lat - 2 * sg.offset, sb = twinS(sg, s);
      if (latB + wid / 2 > -tw.offset) h.o2 = add(tw, sb - len / 2, sb + len / 2, latB - wid / 2);
      const r0 = Math.min(rsOf(sg, s - len / 2), rsOf(sg, s + len / 2)), r1 = Math.max(rsOf(sg, s - len / 2), rsOf(sg, s + len / 2)), fwd = sg.from === pc.a;
      const g = { r0, r1, lock: 0, n: 0, on: [0, 0, 0], m: h.o2 ? [o, h.o2] : [o], side: h.o2 ? 3 : fwd ? 1 : 2, w: [0, 0, 0], wt: [0, 0, 0], dyn: true };
      (pc.grps || (pc.grps = [])).push(g); pc.grps.sort((p, q) => p.r0 - q.r0); o.g = g; if (h.o2) h.o2.g = g; h.g = g;
    }
    blocks.push(h); return h;
  }
  function removeBlock(h) { if (h && !h.dead) { h.rec.on = false; h.dead = true; } }
  function sweepBlocks() {   // drop removed blocks once nobody holds their stretch
    for (let i = blocks.length - 1; i >= 0; i--) {
      const h = blocks[i]; if (!h.dead || (h.g && (h.g.n || h.g.on[1] || h.g.on[2]))) continue;
      for (const [L, o] of [[h.sg, h.o], [h.sg.twin, h.o2]]) if (o) { const k = L.obs.indexOf(o); if (k >= 0) L.obs.splice(k, 1); }
      if (h.g) { const G = h.sg.piece.grps, k = G.indexOf(h.g); if (k >= 0) G.splice(k, 1); }
      blocks.splice(i, 1);
    }
  }
  // the player's cars: stopped in a lane for 3 s, they become blocks; moving again, they stop being one
  const extBlocks = new Map(), extBlocked = new Uint8Array(256);   // extBlocked[k]: obstacle k is a block (the lane logic passes it)
  function externalBlocks(env, dt) {
    const ob = env.obst; if (!ob) return;
    for (let k = 0; k < ob.n; k++) {
      extBlocked[k] = 0;
      if (!ob.car[k] || !ob.id || ob.id[k] < 0) continue;
      const id = ob.id[k]; let e = extBlocks.get(id); if (!e) { e = { still: 0, h: null, rec: { on: true, x: 0, z: 0 } }; extBlocks.set(id, e); }
      const sp = Math.hypot(ob.vx[k], ob.vz[k]);
      e.still = sp < 0.3 ? e.still + dt : 0;
      if (e.h && (sp > 0.5 || Math.hypot(ob.x[k] - e.rec.x, ob.z[k] - e.rec.z) > 1)) { removeBlock(e.h); e.h = null; }
      if (!e.h && e.still > 3) {
        const l = G.laneAt(ob.x[k], ob.z[k]); if (!l || l.seg.kind !== 'link') continue;
        const sg = l.seg, c = Math.abs(ob.hx[k] * l.hx + ob.hz[k] * l.hz), sn = Math.sqrt(Math.max(0, 1 - c * c));
        if (Math.abs(l.lat) > sg.width / 2 + 0.5) continue;
        e.rec = { on: true, x: ob.x[k], z: ob.z[k] };
        e.h = addBlock(sg, l.s, l.lat, ob.len[k] * c + ob.wid[k] * sn, ob.len[k] * sn + ob.wid[k] * c, e.rec);
      }
      if (e.h) extBlocked[k] = 1;
    }
  }
  const pgrid = new Map(), PG = 32, pk = (i, j) => i * 92821 + j;
  for (const c of parked) { const k = pk(Math.floor(c.x / PG), Math.floor(c.z / PG)); if (!pgrid.has(k)) pgrid.set(k, []); pgrid.get(k).push(c); }

  // ---- agents ----
  const agents = [];
  for (let i = 0; i < MAX; i++) agents.push({ id: i, active: false, kind: 0, len: 4, wid: 1.7, h: 1.5, wb: 2.3, seg: null, s: 0, v: 0, acc: 0, v0: 10, zs: 0, turn: null, commit: false, held: null, heldS: 0, wait: 0, slow: 0, stopT: 0, lat: 0, latT: 0, bnG: null, bnP: false, bnD: 1, bwait: 0, hit: 0, latV: 0, why: '', ext: false,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, hx: 1, hz: 0, px: 0, py: 0, pz: 0, pyaw: 0, ppitch: 0, back: false, brake: false, paint: 0, helmet: true, rider: 0, r: 0, pi: 0, age: 0, spin: 0 });
  let nActive = 0, spawned = 0, despawned = 0, stuckRemoved = 0, forced = 0, overlapIn = 0, spawnT = 0, dpT = 0, simT = 0;
  const rnd = (a) => { a.r = (a.r + 0x6D2B79F5) | 0; let t = Math.imul(a.r ^ (a.r >>> 15), 1 | a.r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const srng = makeRng(seed * 3 + 1), DRV = { kind: 0, zs: 0, paint: 0, helmet: true, rider: 0 };

  function insertOcc(sg, a) { const L = sg.occ; let i = L.length; while (i > 0 && L[i - 1].s < a.s) i--; L.splice(i, 0, a); }
  function removeOcc(sg, a) { const L = sg.occ, i = L.indexOf(a); if (i >= 0) L.splice(i, 1); }
  function chooseTurn(a, sg) {
    const T = sg.turns; if (T.length === 1) return T[0];
    let tot = 0;
    for (const t of T) tot += turnWeight(t);
    let u = rnd(a) * tot;
    for (const t of T) { u -= turnWeight(t); if (u <= 0) return t; }
    return T[T.length - 1];
  }
  // in restricted hours, fewer turn into the limited-traffic zone from outside it
  const turnWeight = (t) => (t.out.main ? 1 : 0.35) * (t.out.dead ? (t.out.main ? 0.15 : 0) : 1) * (t.move === 'straight' ? 1.6 : 1) * (t.move === 'U' ? 0.01 : 1) * (restrictedNow && t.out.ztl && !t.in.ztl ? pv('trf_restricted') : 1) + 1e-6;
  function enterLink(a, sg) {
    a.seg = sg; insertOcc(sg, a); a.turn = chooseTurn(a, sg); a.commit = false; a.v0 = desiredSpeed(sg.cls, a.kind, a.zs); a.pi = 0;
  }
  function spawn(sg, s, v, kind = -1) {
    let a = null; for (const b of agents) if (!b.active) { a = b; break; } if (!a) return null;
    drawDriver(srng, DRV); const k = kind >= 0 ? kind : DRV.kind, D = dims[k];
    a.active = true; a.kind = k; a.len = D[0]; a.wid = D[1]; a.h = D[2]; a.wb = D[3]; a.s = s; a.acc = 0; a.zs = DRV.zs;
    a.commit = false; a.held = null; a.wait = 0; a.slow = 0; a.stopT = 0; a.lat = 0; a.latT = 0; a.bnG = null; a.bnP = false; a.bwait = 0; a.hit = 0; a.ext = false;
    a.paint = DRV.paint; a.helmet = DRV.helmet; a.rider = DRV.rider;
    a.r = (seed * 7919 + spawned * 104729) | 0; a.age = 0; a.spin = 0;
    enterLink(a, sg); a.v = Math.min(v, a.v0);
    pose(a); a.px = a.x; a.py = a.y; a.pz = a.z; a.pyaw = a.yaw; a.ppitch = a.pitch;
    nActive++; spawned++; return a;
  }
  function despawn(a) {
    removeOcc(a.seg, a);
    if (a.held) { a.held.hold--; a.held = null; }
    if (a.commit && a.turn) { a.turn.hold--; }
    if (a.bnG) release(a);
    a.active = false; a.commit = false; nActive--; despawned++;
  }
  // clearance on a link around arc length s: is there room for a new vehicle?
  const free = (sg, s, room) => { for (const b of sg.occ) if (Math.abs(b.s - s) < room) return false; return true; };

  // ---- poses ----
  function poseAt(sg, s, out, lat) {
    const n = sg.n, S = sg.s; let i = out.i < n - 1 && S[out.i] <= s ? out.i : 0;
    while (i < n - 2 && S[i + 1] < s) i++;
    const t = Math.max(0, Math.min(1, (s - S[i]) / ((S[i + 1] - S[i]) || 1)));
    let hx = sg.x[i + 1] - sg.x[i], hz = sg.z[i + 1] - sg.z[i]; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    out.i = i; out.hx = hx; out.hz = hz;
    out.x = sg.x[i] + (sg.x[i + 1] - sg.x[i]) * t - hz * lat; out.z = sg.z[i] + (sg.z[i + 1] - sg.z[i]) * t + hx * lat;
    out.y = sg.y[i] + (sg.y[i + 1] - sg.y[i]) * t; out.pitch = Math.atan2(sg.y[i + 1] - sg.y[i], l);
    out.back = sg.back ? sg.back[i + 1] < 0 : false;
    return out;
  }
  const PP = { x: 0, z: 0, y: 0, hx: 1, hz: 0, pitch: 0, i: 0, back: false };
  function pose(a) {
    PP.i = a.pi; poseAt(a.seg, a.s, PP, a.lat); a.pi = PP.i;
    a.x = PP.x; a.y = PP.y; a.z = PP.z; a.back = PP.back;
    let hx = PP.hx, hz = PP.hz;
    // moving over to pass: turn the nose by the lateral speed
    const lv = Math.max(-0.15, Math.min(0.15, a.latV / Math.max(a.v, 0.5)));
    if (Math.abs(lv) > 1e-3) { const nx = hx - hz * lv, nz = hz + hx * lv, l = Math.hypot(nx, nz); hx = nx / l; hz = nz / l; }
    if (a.back) { hx = -hx; hz = -hz; }
    a.hx = hx; a.hz = hz; a.yaw = Math.atan2(-hz, hx); a.pitch = a.back ? -PP.pitch : PP.pitch;
  }

  // ---- junctions ----
  // will a vehicle with priority over turn T reach the node within T's critical gap?
  function priorityComing(a, T) {
    for (const C of T.yieldTo) {
      const L = C.in.occ;
      for (let k = 0; k < L.length; k++) {
        const b = L[k]; if (b.turn !== C || b.commit) continue;
        const d = C.in.length - b.s;
        if (b.v < 0.5 && d < 6) {   // waiting at its line: it goes first, unless both have waited long (deadlock: the longer wait goes)
          if (a.wait > 3 && b.wait > 3 && (a.wait > b.wait + 0.01 || (Math.abs(a.wait - b.wait) <= 0.01 && a.id < b.id))) continue;
          return true;
        }
        if (d / Math.max(b.v, 1) < T.tc) return true;
        break;   // the vehicles behind it are further away
      }
    }
    return false;
  }
  function canEnter(a, T) {
    if (T.move === 'U' && T.hold > 0) return false;   // one at a time: the turn folds back on itself
    for (const C of T.conflicts) {
      if (C.hold > 0) return false;
      // somebody about to run in who could no longer stop, priority or not
      const L = C.in.occ; for (let k = 0; k < L.length; k++) { const b = L[k]; if (b.turn !== C || b.commit) continue; const d = C.in.length - b.s - b.len / 2; if (b.v > 2 && d < (b.v * b.v) / 8 + 1) return false; break; }
    }
    if (priorityComing(a, T)) return false;
    // room on the way out (do not block the junction)
    const out = T.out, last = out.occ.length ? out.occ[out.occ.length - 1] : null;
    if (last && last.s - last.len / 2 < a.len + 2.5 && last.v < 3) return false;
    if (T.occ.length) { const b = T.occ[T.occ.length - 1]; if (b.v < 1 && b.s < a.len + 2) return false; }
    for (const t of T.in.turns) if (t !== T && t.occ.length) { const b = t.occ[t.occ.length - 1]; if (b.s - b.len / 2 < a.len / 2 + 2) return false; }   // the shared start of the turns is still taken
    return true;
  }

  // ---- the leader ahead of agent a: sets L_gap, L_v ----
  let L_gap = Infinity, L_v = 0;
  function leader(a) {
    L_gap = Infinity; L_v = 0;
    const sg = a.seg, L = sg.occ, i = L.indexOf(a);
    if (i > 0) { const b = L[i - 1]; L_gap = b.s - a.s - (b.len + a.len) / 2; L_v = b.back ? -b.v : b.v; return; }
    let dist = sg.length - a.s, nx = sg.kind === 'link' ? a.turn : sg.out, depth = 0;
    // turns that leave the same link start on the same spot: a vehicle just into another of them is still ahead
    if (sg.kind === 'link') for (const t of sg.turns) if (t !== nx && t.occ.length) { const b = t.occ[t.occ.length - 1]; if (b.s - b.len / 2 < 6) { const g = dist + b.s - (b.len + a.len) / 2; if (g < L_gap) { L_gap = g; L_v = b.back ? 0 : b.v; } } }
    if (sg.kind === 'turn') for (const t of sg.in.turns) if (t !== sg && t.occ.length) { const b = t.occ[t.occ.length - 1]; if (b.s > a.s && b.s - b.len / 2 < 6) { const g = b.s - a.s - (b.len + a.len) / 2; if (g < L_gap) { L_gap = g; L_v = b.back ? 0 : b.v; } } }
    while (nx && dist < LOOK && depth < 3) {
      if (nx.occ.length) { const b = nx.occ[nx.occ.length - 1], g = dist + b.s - (b.len + a.len) / 2; if (g < L_gap) { L_gap = g; L_v = b.back ? 0 : b.v; } return; }
      dist += nx.length; nx = nx.kind === 'turn' ? nx.out : null; depth++;
    }
  }
  // speed allowed by the bends ahead (comfortable braking into each)
  function bendSpeed(a) {
    const b = 1.6, sg0 = a.seg; let v = Infinity, sg = sg0, i = a.pi, base = -a.s, depth = 0;
    const reach = (a.v * a.v) / (2 * b) + 12;
    while (sg && depth < 3) {
      for (let k = sg === sg0 ? i : 0; k < sg.n; k++) {
        const d = base + sg.s[k]; if (d > reach) return v;
        if (d >= -1) { const vm = sg.vmax[k]; const w = Math.sqrt(vm * vm + 2 * b * Math.max(0, d)); if (w < v) v = w; }
      }
      base += sg.length; sg = sg.kind === 'link' ? a.turn : sg.out; depth++;
    }
    return v;
  }

  // ---- parked cars and double parking on the agent's link ----
  // Sets a.latT and returns a speed cap; a blocking obstacle becomes a stopped leader (L_gap).
  function stopAt(a, gp, why) { if (gp < L_gap) { L_gap = Math.max(0.05, gp); L_v = 0; a.why = why; } }
  // Inside a bottleneck group's zone a passer (a vehicle that must use the oncoming lane to get by an obstacle on its
  // side) needs nobody of the other direction in the zone; anyone else needs only that no passer of the other
  // direction is out on its lane. Passers that have waited get their turn: the other side holds back after 5 s.
  // Returns true when this vehicle may use the oncoming lane.
  // how a vehicle gets by an obstacle in its lane: 0 it is clear, -1 squeezing left inside the lane, +1 moving right
  // (an obstacle on the left of the lane, as a car stopped across the centre line), 2 only over the centre line
  const insideL = (sg, a) => (sg.oneWay ? -(sg.width / 2 - a.wid / 2 - 0.08) : -(sg.offset - a.wid / 2 - 0.05));
  const insideR = (sg, a) => (sg.oneWay ? sg.width / 2 - a.wid / 2 - 0.08 : sg.width / 2 - sg.offset - a.wid / 2 - 0.1);
  function wayPast(a, sg, o) {
    const needL = o.inner - SQUEEZE - a.wid / 2, needR = o.outer + SQUEEZE + a.wid / 2;
    if (needL >= 0 || needR <= 0) return 0;
    const okL = needL >= insideL(sg, a), okR = needR <= insideR(sg, a);
    if (okL && (!okR || -needL <= needR)) return -1;
    if (okR) return 1;
    return 2;
  }
  function passerFor(a, sg, g) {
    for (const o of sg.obs || []) if (o.g === g && (!o.car || o.car.on) && wayPast(a, sg, o) === 2) return true;
    return false;
  }
  function bottleneck(a, sg) {
    const pc = sg.piece, dir = sg.from === pc.a ? 1 : -1, di = dir > 0 ? 1 : 2, oi = 3 - di, rs = rsOf(sg, a.s);
    const G = pc.grps, n = G.length;
    for (let k = 0; k < n; k++) {   // in the order this lane meets them
      const g = G[dir > 0 ? k : n - 1 - k], entry = dir > 0 ? g.r0 - ZONE : g.r1 + ZONE, exit = dir > 0 ? g.r1 + ZONE : g.r0 - ZONE;
      const dEntry = (entry - rs) * dir, dExit = (exit - rs) * dir;
      if (dExit + a.len / 2 < 0) { if (a.bnG === g) release(a); continue; }   // behind us
      if (a.bnG === g) return a.bnP;                     // inside
      if (!grpOn(g)) continue;
      if (dEntry - a.len / 2 > Math.max(30, (a.v * a.v) / 3 + 10)) return false;   // not near yet
      const passer = passerFor(a, sg, g), theirWait = simT - g.wt[oi] < 0.2 ? g.w[oi] : 0;
      let ok = g.lock !== -dir;
      if (ok && passer) {
        ok = g.on[oi] === 0 && !(theirWait > 0 && theirWait > a.bwait);
        // gap acceptance: nobody of the other direction due at the stretch before we are through it (about 4.5 m/s
        // past the obstacle, a second to spare)
        const tw = sg.twin, tPass = (g.r1 - g.r0 + 2 * ZONE + a.len) / pv('trf_pass_speed') + pv('trf_pass_spare');
        if (ok && tw) for (const b of tw.occ) { if (b.v < 0.5) continue; const bd = (rsOf(tw, b.s) - exit) * dir - b.len / 2; if (bd < -b.len) continue; if (bd / b.v < tPass) { ok = false; break; } }
      } else if (ok && theirWait > 5 && !a.bnG && (g.side & di)) ok = dEntry - a.len / 2 < -0.5;   // with obstacles on both sides, let a waiting passer go (the side without one keeps its priority)
      // room beyond the far end (a queue must not stand inside the one-lane stretch)
      if (ok) { const L = sg.occ, i = L.indexOf(a); if (i > 0) { const b = L[i - 1]; if (b.v < 1 && b.s - b.len / 2 - (a.s + dExit) < a.len + 2) ok = false; } }
      // take it within 3.5 m of the entry (a car waiting there stands its IDM gap of 2 m short of the line)
      if (ok && dEntry - a.len / 2 < 3.5) { a.bnG = g; a.bnP = passer; a.bnD = di; g.on[di]++; if (passer) { g.lock = dir; g.n++; } a.bwait = 0; return passer; }
      if (!ok) { stopAt(a, dEntry - a.len / 2 - 1, 'bn-wait'); if (a.v < 0.3) { a.bwait += 1 / 60; if (passer) { g.w[di] = Math.max(simT - g.wt[di] < 0.2 ? g.w[di] : 0, a.bwait); g.wt[di] = simT; } } }
      return false;
    }
    return false;
  }
  function release(a) { const g = a.bnG, di = a.bnD; g.on[di] = Math.max(0, g.on[di] - 1); if (a.bnP) { g.n--; if (g.n <= 0) { g.n = 0; g.lock = 0; } } a.bnG = null; a.bnP = false; }
  function obstacles(a) {
    const sg = a.seg; let cap = Infinity; a.latT = 0;
    if (sg.kind !== 'link') return cap;
    // over the centre line only as a passer holding a bottleneck (bottleneck())
    const passer = sg.twin && sg.piece.grps ? bottleneck(a, sg) : false;
    if (!sg.obs) return cap;
    const front = a.s + a.len / 2, tail = a.s - a.len / 2, ahead = Math.max(8, a.v * 2.2), lo = tail - 2, hi = front + ahead + ZONE;
    const inside = insideL(sg, a), latMin = passer ? -2 * sg.offset : inside, latMaxR = insideR(sg, a);
    for (const o of sg.obs) {
      if (o.s1 < lo || o.s0 > hi || (o.car && !o.car.on)) continue;
      const way = wayPast(a, sg, o), need = o.inner - SQUEEZE - a.wid / 2;   // need: the least offset left that clears it
      if (way === 0) continue;
      if (o.s0 > front + ahead + (o.g ? ZONE : 0)) continue;
      if (way === 1) {   // room on the right: move right and pass
        const want = Math.min(latMaxR, o.outer + PASS_CLEAR + a.wid / 2);
        if (want > a.latT) a.latT = want;
        const clear = (a.lat - a.wid / 2) - o.outer;
        if (clear < SQUEEZE - 0.02 && o.s0 - front < (SQUEEZE - clear) / 0.3 + 2) stopAt(a, o.s0 - front - 0.5, 'shift');
        cap = Math.min(cap, 1.5 + 25 * Math.max(0, clear - SQUEEZE));
      } else if (need >= latMin) {   // move over and squeeze past, with more room where there is some
        const want = Math.max(latMin, o.inner - PASS_CLEAR - a.wid / 2);
        if (want < a.latT) a.latT = want;
        const clear = o.inner - (a.lat + a.wid / 2);
        // not over far enough yet: stop short of it while moving over (about 0.3 m sideways per metre)
        if (clear < SQUEEZE - 0.02 && o.s0 - front < (SQUEEZE - clear) / 0.3 + 2) stopAt(a, o.s0 - front - 0.5, 'shift');
        cap = Math.min(cap, (passer ? 3 : 1.5) + 25 * Math.max(0, clear - SQUEEZE));   // a crawl with 0.1 m to spare, town speed with 0.5 m
      } else stopAt(a, o.s0 - front - 1, o.g ? 'bn-wait' : 'blocked');   // no way past (yet): wait
    }
    return cap;
  }

  // ---- external obstacles (the player's cars, people in the road) as leaders ----
  function external(a, ob) {
    if (!ob || !ob.n) return;
    const sg = a.seg;
    for (let k = 0; k < ob.n; k++) {
      if (extBlocked[k] && a.seg.kind === 'link') continue;   // a stopped car made a block: passed or waited for by the lane logic
      const dx = ob.x[k] - a.x, dz = ob.z[k] - a.z, f = dx * a.hx + dz * a.hz;
      if (f < -1 || f > 45 || dx * dx + dz * dz > 2500) continue;
      // along the path: nearest path point ahead within 45 m on this segment and the next
      let best = Infinity, along = 0, sgn = sg, base = -a.s, depth = 0, side = 0, self = true;
      while (sgn && depth < 2) {
        for (let i = sgn === sg ? a.pi : 0; i < sgn.n; i++) {
          const d = base + sgn.s[i]; if (d > 48) break;
          const ex = ob.x[k] - sgn.x[i], ez = ob.z[k] - sgn.z[i], q = ex * ex + ez * ez;
          if (q < best) { best = q; along = d; self = sgn === sg; const j = Math.min(sgn.n - 1, i + 1), i0 = j - 1, tx = sgn.x[j] - sgn.x[i0], tz = sgn.z[j] - sgn.z[i0], tl = Math.hypot(tx, tz) || 1; side = (ex * -tz + ez * tx) / tl; }
        }
        base += sgn.length; sgn = sgn.kind === 'link' ? a.turn : sgn.out; depth++;
      }
      // sideways from where the vehicle is (it may have moved over to pass)
      const lateral = Math.abs(side - (self ? a.lat : 0));
      const ohx = ob.hx[k], ohz = ob.hz[k], cosr = Math.abs(ohx * a.hx + ohz * a.hz), sinr = Math.sqrt(Math.max(0, 1 - cosr * cosr));
      const halfAlong = (ob.len[k] / 2) * cosr + (ob.wid[k] / 2) * sinr, halfSide = (ob.len[k] / 2) * sinr + (ob.wid[k] / 2) * cosr;
      if (lateral > a.wid / 2 + halfSide + 0.35) continue;
      const g = along - a.len / 2 - halfAlong - (ob.car[k] ? 0 : 1.0);
      if (g < L_gap) { L_gap = Math.max(0.05, g); L_v = ob.vx[k] * a.hx + ob.vz[k] * a.hz; a.why = ob.car[k] ? 'ext-car' : 'ext-person'; }
      // a bump from the player's car: stop and stay stopped a moment
      if (ob.car[k] && g < 0.3 && lateral < a.wid / 2 + halfSide) a.hit = 2.5;
    }
  }

  // ---- spawning ----
  const R_SPAWN = 220;
  let ringKm = 0;
  function populate(env, fill) {
    const R = env.ring || pv('trf_ring'), R2 = R * R, px = env.x, pz = env.z;
    // lane length in the ring and the population there
    let len = 0, lenZ = 0; for (const c of chunks) { const dx = c.x - px, dz = c.z - pz; if (dx * dx + dz * dz < R2) { len += c.s1 - c.s0; if (c.ztl) lenZ += c.s1 - c.s0; } }
    ringKm = len / 1000; restrictedNow = restricted(env.date, env.minute);
    let inRing = 0; for (const a of agents) if (a.active) { const dx = a.x - px, dz = a.z - pz, d2 = dx * dx + dz * dz;
      if (d2 > (R + 40) * (R + 40) && !env.visible(a.x, a.y, a.z)) { despawn(a); continue; }
      if (d2 < R2) inRing++; }
    const want = Math.min(MAX - 4, Math.round(pv('trf_density_peak') * (env.volumeK ?? 1) * (trafficVolume(env.date, env.minute) * (len - lenZ) + trafficVolume(env.date, env.minute, true) * lenZ) / 1000));
    const zAccept = restrictedNow ? pv('trf_restricted') : 1;   // spawns inside the zone thinned in its restricted hours
    if (inRing > want * 1.15 + 1) {   // thin out, out of sight
      for (const a of agents) { if (!a.active || inRing <= want) continue; const dx = a.x - px, dz = a.z - pz; if (dx * dx + dz * dz > R_SPAWN * R_SPAWN && !env.visible(a.x, a.y, a.z)) { despawn(a); inRing--; } }
    }
    let tries = fill ? 400 : 12;
    while (inRing < want && tries-- > 0) {
      const c = chunks[Math.floor(srng.next() * chunks.length)], dx = c.x - px, dz = c.z - pz, d2 = dx * dx + dz * dz;
      if (d2 > R2 || (!fill && d2 < R_SPAWN * R_SPAWN)) continue;
      const s = c.s0 + srng.next() * Math.max(0, c.s1 - c.s0 - 1);
      if (!free(c.seg, s, 14)) continue;
      if (c.ztl && zAccept < 1 && srng.next() > zAccept) continue;
      poseAt(c.seg, s, P, 0);
      if (!fill && env.visible(P.x, P.y, P.z)) continue;
      if (env.obst) { let near = false; for (let k = 0; k < env.obst.n; k++) if (Math.hypot(env.obst.x[k] - P.x, env.obst.z[k] - P.z) < (env.obst.car[k] ? 40 : 12)) near = true; if (near) continue; }
      let blocked = false; if (c.seg.obs) for (const o of c.seg.obs) if (o.s0 - 6 < s && o.s1 + 6 > s && (!o.car || o.car.on) && o.inner < 50) blocked = true;
      if (blocked) continue;
      if (spawn(c.seg, s, 0.6 * Math.min(desiredSpeed(c.seg.cls, 0, 0), c.seg.vmax[Math.min(c.seg.n - 1, P.i)]))) inRing++;
    }
  }

  // ---- double parking comes and goes (only out of sight) ----
  function doubleParking(env) {
    const slot = Math.floor(env.minute / 15), share = pv('double_park_share') / 0.5;   // half the kerb cars have a double-park slot
    for (const c of parked) {
      if (!c.double) continue;
      const want = hash2(c.slot * 31 + slot, c.hk) < share;
      if (want === c.on || c.gone) continue;
      if (env.visible(c.x, c.y, c.z)) continue;
      if (want) { // only if nobody is beside it now
        let busy = false; for (const b of c.seg.occ) if (Math.abs(b.s - c.s) < c.len + b.len) busy = true;
        if (busy || (c.ob.g && c.ob.g.n)) continue;
      } else if (c.ob.g && c.ob.g.n) continue;
      c.on = want;
    }
  }

  // ---- the step ----
  function step(dt, env) {
    simT += dt;
    if (env.fill || (spawnT -= dt) <= 0) { spawnT = 0.5; populate(env, !!env.fill); }
    if ((dpT -= dt) <= 0) {
      dpT = 1; if (opts.doubleParking !== false) doubleParking(env); sweepBlocks();
      for (let i = obstructions.length - 1; i >= 0; i--) { const c = obstructions[i]; c.t = env.visible(c.x, c.y, c.z) ? 0 : c.t + 1; if (c.t > 30) { c.on = false; removeBlock(c.block); obstructions.splice(i, 1); } }
    }
    externalBlocks(env, dt);
    const nearR2 = 90 * 90;
    // decide
    for (const a of agents) {
      if (!a.active) continue;
      a.px = a.x; a.py = a.y; a.pz = a.z; a.pyaw = a.yaw; a.ppitch = a.pitch;
      if (a.ext) { a.why = 'shoved'; continue; }
      leader(a); a.why = L_gap < 1e6 ? 'leader' : '';
      let v0 = a.v0 * (env.speedK ?? 1);   // rain (js/game/systems/weather.js): slower
      const sg = a.seg;
      // junction
      if (sg.kind === 'link') {
        const d = sg.length - a.s - a.len / 2, T = a.turn;
        if (!a.commit) {
          const look = Math.max(20, (a.v * a.v) / (2 * 2) + 10);
          if (d < look) {
            if (canEnter(a, T)) {
              if (d < (a.v * a.v) / (2 * 2) + 6 || a.v < 1) { a.commit = true; T.hold++; a.stopT = 0; }
            } else { const g = d - (T.move === 'U' ? 3 : 0.5); if (g < L_gap) { L_gap = Math.max(0.05, g); L_v = 0; a.why = 'line'; } }
          }
          if (a.v < 0.3 && d < 8) a.wait += dt; else if (a.v > 1) a.wait = 0;
        } else if (a.v < 0.2 && d > 1) {   // committed but held up before the line: give the junction back after a while
          a.stopT += dt; if (a.stopT > 3) { a.commit = false; T.hold--; a.stopT = 0; }
        }
      }
      const cap = obstacles(a);
      const dx = a.x - env.x, dz = a.z - env.z;
      if (dx * dx + dz * dz < nearR2) external(a, env.obst);
      const vb = bendSpeed(a);
      v0 = Math.min(v0, cap, Math.max(vb, 0.5));
      let acc = idmAccel(a.v, Math.max(v0, 0.5), L_gap, a.v - L_v);
      if (a.v > vb) acc = Math.min(acc, -Math.min(BRAKE_MAX, 0.8 + 2.5 * (a.v - vb)));
      if (L_gap < 0.3 && a.v < 1) acc = Math.min(acc, -a.v / dt);
      if (a.hit > 0) { a.hit -= dt; acc = -BRAKE_MAX; a.why = 'hit'; }
      a.acc = acc;
    }
    // move
    for (const a of agents) {
      if (!a.active || a.ext) continue;
      let v1 = a.v + a.acc * dt, ds;
      if (v1 < 0) { ds = a.acc < 0 ? -(a.v * a.v) / (2 * a.acc) : 0; v1 = 0; } else ds = (a.v + v1) / 2 * dt;
      a.brake = a.acc < -0.6 || (v1 < 0.3 && a.seg.kind === 'link');
      a.v = v1; a.s += ds; a.spin += ds;
      // lateral
      // a vehicle moves over as it rolls forward (about 0.3 m per metre), creeping when nearly stopped
      const dl = a.latT - a.lat, m = Math.min(LAT_RATE, 0.4 + 0.3 * a.v) * dt, dlat = dl > m ? m : dl < -m ? -m : dl;
      a.lat += dlat; a.latV = dlat / dt;
      // over the end of a segment
      let guard = 0;
      while (a.s > a.seg.length && guard++ < 4) {
        const sg = a.seg, rest = a.s - sg.length;
        removeOcc(sg, a);
        if (sg.kind === 'link') {
          const T = a.turn;
          if (!a.commit) {   // carried over the line: go if the way is clear, else an emergency stop on the line
            if (!canEnter(a, T)) { removeOcc(sg, a); a.s = sg.length - 0.01; insertOcc(sg, a); a.v = 0; forced++; break; }
            T.hold++; a.commit = true;
          }
          for (const C of T.conflicts) if (C.occ.length) { overlapIn++; break; }
          a.seg = T; a.s = rest; a.pi = 0; insertOcc(T, a);
          if (a.bnG) release(a);
          a.latT = 0;
        } else {
          if (a.held) a.held.hold--;
          a.held = sg; a.heldS = a.len / 2 + 0.5; a.commit = false;   // the tail still occupies the zone
          a.s = rest; enterLink(a, sg.out);
        }
      }
      if (a.held && a.seg.kind === 'link' && a.s > a.heldS) { a.held.hold--; a.held = null; }
      pose(a);
      a.age += dt;
      if (a.v < 0.3) a.slow += dt; else a.slow = 0;
    }
    // remove the long-stuck, out of sight (sooner when it is the player's car in the way: these drivers do not overtake)
    for (const a of agents) if (a.active && (a.slow > pv('trf_stuck') || (a.slow > 8 && a.why === 'ext-car')) && !env.visible(a.x, a.y, a.z)) { despawn(a); stuckRemoved++; }
  }

  // ---- queries ----
  const recs = []; for (let i = 0; i < 256; i++) recs.push({ x: 0, y: 0, z: 0, yaw: 0, hx: 1, hz: 0, speed: 0, len: 4, wid: 1.7, kind: 'hatch', parked: false, id: 0 });
  function near(x, z, r, out) {
    out.length = 0; const r2 = r * r; let n = 0;
    for (const a of agents) {
      if (!a.active || n >= recs.length) continue;
      const dx = a.x - x, dz = a.z - z; if (dx * dx + dz * dz > r2) continue;
      const q = recs[n++]; q.x = a.x; q.y = a.y; q.z = a.z; q.yaw = a.yaw; q.hx = a.hx; q.hz = a.hz; q.speed = a.back ? -a.v : a.v; q.len = a.len; q.wid = a.wid; q.kind = KIND_NAMES[a.kind]; q.parked = false; q.id = a.id; out.push(q);
    }
    const i0 = Math.floor((x - r) / PG), i1 = Math.floor((x + r) / PG), j0 = Math.floor((z - r) / PG), j1 = Math.floor((z + r) / PG);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const L = pgrid.get(pk(i, j)); if (!L) continue;
      for (const c of L) {
        if (!c.on || n >= recs.length) continue;
        const dx = c.x - x, dz = c.z - z; if (dx * dx + dz * dz > r2) continue;
        const q = recs[n++]; q.x = c.x; q.y = c.y; q.z = c.z; q.yaw = c.yaw; q.hx = c.hx; q.hz = c.hz; q.speed = 0; q.len = c.len; q.wid = c.wid; q.kind = KIND_NAMES[c.kind]; q.parked = true; q.id = -1 - c.slot; out.push(q);
      }
    }
    return n;
  }
  const parkedNear = (x, z, r, cb) => {
    const i0 = Math.floor((x - r) / PG), i1 = Math.floor((x + r) / PG), j0 = Math.floor((z - r) / PG), j1 = Math.floor((z + r) / PG), r2 = r * r;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const L = pgrid.get(pk(i, j)); if (L) for (const c of L) { const dx = c.x - x, dz = c.z - z; if (dx * dx + dz * dz <= r2) cb(c); } }
  };
  // move parked cars out of a place (the leads' cars at the start)
  function clearParking(x, z, r) { parkedNear(x, z, r, (c) => { c.on = false; c.gone = true; c.ob.inner = 99; c.ob.bn = false; }); }

  return {
    agents, parked, chunks, step, near, parkedNear, clearParking, dims, mix,
    // tests: a vehicle of a kind at s on a link with speed v (desired-speed z-score zs), taking turn next
    // a crash: the physics moves the vehicle for a while (hold, setPose), then it either rejoins its lane (recover: true
    // if close enough and roughly aligned) or is left as an obstruction other traffic passes (obstruct)
    lastRecover,
    hold(a) { a.ext = true; a.v = 0; a.acc = 0; a.brake = true; },
    // a parked vehicle taken away (a rideable scooter stands in for it: js/game/systems/rides.js) and put back
    take(slot) { const c = parked[slot]; if (!c || !c.on) return null; c.on = false; c.taken = true; if (c.block) { removeBlock(c.block); c.block = null; } return c; },
    restore(slot) { const c = parked[slot]; if (!c || !c.taken) return false; c.on = true; c.taken = false; return true; },
    setPose(a, x, y, z, yaw) { a.x = x; a.y = y; a.z = z; a.yaw = yaw; a.hx = Math.cos(yaw); a.hz = -Math.sin(yaw); a.pitch = 0; },
    recover(a) {
      // where it is on its lane, projected exactly (not the nearest sample), so the box does not jump when the lane
      // takes it back
      const sg = a.seg; let bd = Infinity, s = 0, lat = 0, cosh = 0;
      for (let i = 0; i < sg.n - 1; i++) {
        const tx = sg.x[i + 1] - sg.x[i], tz = sg.z[i + 1] - sg.z[i], tl = Math.hypot(tx, tz) || 1, ex = a.x - sg.x[i], ez = a.z - sg.z[i];
        const u = Math.max(0, Math.min(tl, (ex * tx + ez * tz) / tl)), qx = ex - (tx / tl) * u, qz = ez - (tz / tl) * u, d = qx * qx + qz * qz;
        if (d < bd) { bd = d; s = sg.s[i] + (sg.s[i + 1] - sg.s[i]) * (u / tl); lat = (ex * -tz + ez * tx) / tl; cosh = (a.hx * tx + a.hz * tz) / tl; }
      }
      lastRecover.lat = lat; lastRecover.cosh = cosh; lastRecover.seg = sg.id;
      if (Math.abs(lat) > 1.3 || (a.kind < 3 && cosh < 0.94)) return false;
      removeOcc(sg, a); a.s = s; insertOcc(sg, a); a.lat = lat; a.latT = 0; a.v = 0; a.pi = 0; a.ext = false; a.hit = 2; a.slow = 0;
      return true;
    },
    obstruct(a) {
      const rec = { x: a.x, y: a.y, z: a.z, yaw: a.yaw, pitch: 0, hx: a.hx, hz: a.hz, kind: a.kind, len: a.len, wid: a.wid, paint: a.paint, double: false, on: true, gone: false, seg: null, s: 0, slot: parked.length, ob: null, block: null, t: 0 };
      parked.push(rec); const k = pk(Math.floor(rec.x / PG), Math.floor(rec.z / PG)); if (!pgrid.has(k)) pgrid.set(k, []); pgrid.get(k).push(rec);
      const l = G.laneAt(a.x, a.z);
      if (l && l.seg.kind === 'link' && Math.abs(l.lat) < l.seg.width / 2 + 0.6) { const c = Math.abs(a.hx * l.hx + a.hz * l.hz), sn = Math.sqrt(Math.max(0, 1 - c * c)); rec.block = addBlock(l.seg, l.s, l.lat, a.len * c + a.wid * sn, a.len * sn + a.wid * c, rec); }
      obstructions.push(rec); despawn(a); return rec;
    },
    // marked bays (the set-dressing's: [{ x, z, yaw, kind: 'car' | 'scooter' }], yaw in the cars' convention, forward
    // (cos yaw, -sin yaw)): filled at the kerb-parking occupancy, the same every time (a hash of the bay's place); a bay
    // that reaches into a lane becomes a block the traffic passes
    addBays(bays) {
      let n = 0;
      for (const b of bays) {
        const h = hash2(Math.round(b.x * 10), Math.round(b.z * 10)); if (h >= pv('park_occupancy')) continue;
        const h2 = hash2(Math.round(b.z * 10) + 7, Math.round(b.x * 10) - 3), k = b.kind === 'scooter' ? KIND.scooter : h2 < 0.85 * pv('trf_hatch_share') ? KIND.hatch : h2 < 0.85 ? KIND.suv : KIND.van, D = dims[k];
        const yaw = b.yaw || 0, hx = Math.cos(yaw), hz = -Math.sin(yaw);
        const rec = { x: b.x, y: isl.height(b.x, b.z), z: b.z, yaw, pitch: 0, hx, hz, kind: k, len: D[0], wid: D[1], paint: PAINTS[Math.floor(hash2(Math.round(b.x), Math.round(b.z) + 11) * PAINTS.length)], double: false, on: true, gone: false, seg: null, s: 0, slot: parked.length, ob: null, bay: true };
        parked.push(rec); const key = pk(Math.floor(rec.x / PG), Math.floor(rec.z / PG)); if (!pgrid.has(key)) pgrid.set(key, []); pgrid.get(key).push(rec); n++;
        const l = G.laneAt(b.x, b.z);
        if (l && l.seg.kind === 'link') { const c = Math.abs(hx * l.hx + hz * l.hz), sn = Math.sqrt(Math.max(0, 1 - c * c)), half = (D[0] * sn + D[1] * c) / 2; if (l.lat - half < l.seg.width / 2 - l.seg.offset) rec.block = addBlock(l.seg, l.s, l.lat, D[0] * c + D[1] * sn, D[1] * c + D[0] * sn, rec); }
      }
      return n;
    },
    // a stopped car at s on a link, lat metres right of its centre line (a test's double-parked car); returns a handle
    block(sg, s, lat = 0, kind = KIND.hatch) { const D = dims[kind]; poseAt(sg, s, P, lat); const rec = { x: P.x, y: P.y, z: P.z, yaw: Math.atan2(-P.hz, P.hx), pitch: 0, hx: P.hx, hz: P.hz, kind, len: D[0], wid: D[1], paint: 0xb9bec2, double: true, on: true, gone: false, seg: sg, s, slot: parked.length, ob: null };
      parked.push(rec); const k = pk(Math.floor(rec.x / PG), Math.floor(rec.z / PG)); if (!pgrid.has(k)) pgrid.set(k, []); pgrid.get(k).push(rec); rec.ob = addBlock(sg, s, lat, D[0], D[1], rec).o; return rec; },
    place(sg, s, v, kind, turn, zs = 0) { const a = spawn(sg, s, v, kind); if (!a) return null; a.zs = zs; a.v0 = desiredSpeed(sg.cls, a.kind, zs); a.v = Math.min(v, a.v0); if (turn) a.turn = turn; return a; },
    get count() { return nActive; },
    stats: () => ({ forced, overlapIn, moving: nActive, parked: parked.filter((c) => c.on).length, spawned, despawned, stuckRemoved, ringKm: +ringKm.toFixed(2) }),
  };
}
