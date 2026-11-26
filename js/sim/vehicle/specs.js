// Vehicle and surface data with sources. Every number is registered in the parameter registry (js/sim/params.js);
// see docs/research-report.md, section "One tyre dataset, nine reference vehicles and measured inertia cover the fleet".
import { register, S, C, K, pv } from '../params.js';

register({
  stanford_tyre: { t: 'Stanford ME 106/227 HW1: Magic Formula lateral tyre model with load-dependent D, BCD, E (C = 1.30)', u: 'https://me106.stanford.edu/hw/hw1/hw1.pdf' },
  edy_pacejka: { t: "Edy's Projects: Pacejka '94 parameters explained (constant longitudinal sets dry/wet/snow/ice)", u: 'https://www.edy.es/dev/docs/pacejka-94-parameters-explained-a-comprehensive-guide/' },
  wiki_relax: { t: 'Wikipedia: Relaxation length (measured 0.12 to 0.45 m)', u: 'https://en.wikipedia.org/wiki/Relaxation_length' },
  choi_relax: { t: 'Choi & Choi 2014, IEEE: lateral tyre force time constant up to 0.15 s', u: 'https://acl.kaist.ac.kr/wp-content/uploads/2021/10/2014IEEE_CMR.pdf' },
  hpwizard_mu: { t: 'HPWizard: tyre friction and rolling resistance (Wong 1993, Bosch 1996)', u: 'https://hpwizard.com/tire-friction-coefficient.html' },
  etb_rolling: { t: 'Engineering ToolBox: rolling resistance (large worn cobbles 0.03)', u: 'https://www.engineeringtoolbox.com/rolling-friction-resistance-d_1303.html' },
  etb_friction: { t: 'Engineering ToolBox: friction coefficients (grass, dry 0.35)', u: 'https://www.engineeringtoolbox.com/friction-coefficients-d_778.html' },
  vpp_ground: { t: 'Vehicle Physics Pro: ground materials (wet tarmac grip multiplier 0.82)', u: 'https://vehiclephysics.com/components/ground-materials/' },
  km77_panda: { t: 'km77: Fiat Panda 1.2 (2012) data: mass, wheelbase, track, power, torque, gearing, Cd, 0-100, top speed', u: 'https://www.km77.com/coches/fiat/panda/2012/estandar/lounge/panda-lounge-12-69-cv/datos' },
  psu_inertia: { t: 'Penn State ME 481 notes: NHTSA inertia class averages; inertia ratios fitted to measured vehicles (research report)', u: 'https://www.me.psu.edu/sommer/me481/notes_07_04.pdf' },
  vpp_susp: { t: 'Vehicle Physics Pro: how suspensions work (0.8 to 1.6 Hz, damping ratio 0.2 to 0.6)', u: 'https://vehiclephysics.com/advanced/how-suspensions-work/' },
  wiki_brakebal: { t: 'Wikipedia: Brake balance (about 80 % front on front-drive cars)', u: 'https://en.wikipedia.org/wiki/Brake_balance' },
  wiki_steer: { t: 'Wikipedia: Steering ratio (12:1 to 20:1 for cars)', u: 'https://en.wikipedia.org/wiki/Steering_ratio' },
  bmw_abs: { t: 'BMW Technical Training: ABS fundamentals (slip held at 20 to 25 %, 2 to 15 cycles a second)', u: 'https://archive.org/download/BMWTechnicalTrainingDocuments/ST056%20Chassis%20Dynamics%20%28Archive%201%29/02%2520ABS%2520Fundamentals%25201-20-03.pdf' },
  jolt_engine: { t: 'Jolt Physics VehicleEngine: default torque curve 80 % at idle, 100 % at 2/3 range, 80 % at redline', u: 'https://raw.githubusercontent.com/jrouwe/JoltPhysics/master/Jolt/Physics/Vehicle/VehicleEngine.h' },
  fmvss135: { t: 'FMVSS 135: light-vehicle brake systems (stop from 100 km/h within 70 m)', u: 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-V/part-571/subpart-B/section-571.135' },
  wiki_hillholder: { t: 'Wikipedia: Hill-holder (brakes hold a stopped car on a slope until the driver pulls away)', u: 'https://en.wikipedia.org/wiki/Hill-holder' },
  monster_car: { t: 'Marco Monster: Car Physics for Games (drivetrain structure, transmission efficiency about 0.7 to 0.9)', u: 'https://rsms.me/etc/car-physics/' },
  tcs_panda: { t: 'TCS Fahrzeugtest Fiat Panda 1.2 Lounge (2013): braking from 100 km/h, mean of 10 stops 38.6 m; 0-100 km/h 14.2 s', u: 'https://www.tcs.ch/mam/Digital-Media/PDF/Auto-Test/TCS-Fahrzeugtest-Fiat-Panda-1-2-Lounge.pdf' },
  suzuki_nz: { t: 'Suzuki New Zealand: Jimny 3-door specifications (wheelbase, track, power, torque, mass, tyres, turning radius, top speed)', u: 'https://www.suzuki.co.nz/Specifications/Jimny' },
  suzuki_ye: { t: 'Suzuki Yemen: Jimny 1.5 K15B specification (gear ratios, final drive, transfer case)', u: 'https://suzukiyemen.com/?p=473' },
  adac_jimny: { t: 'ADAC Autotest Suzuki Jimny NFZ 1.5 ALLGRIP PRO: weighed 1,094 kg, braking 100-0 km/h 44.0 m, 4,200 rpm at 130 km/h in 5th, handling notes', u: 'https://assets.adac.de/image/upload/Autodatenbank/Autotest/at6165-suzuki-jimny-nfz-15-comfort-allgrip-pro/suzuki-jimny-nfz-15-comfort-allgrip-pro.pdf' },
  ams_jimny: { t: 'auto motor und sport: Suzuki Jimny 1.5 Allgrip test and technical data (dimensions, 0-100 km/h 12.8 s, braking 44.7 m)', u: 'https://www.auto-motor-und-sport.de/test/suzuki-jimny-allgrip-gelaendewagen/technische-daten/' },
  km77_moose: { t: 'km77 moose test of the 2019 Jimny, reported by Driven Car Guide: failed at 71, 72 and 76 km/h, passed at 68 km/h with heavy roll and a lifted inside rear wheel', u: 'https://www.drivencarguide.co.nz/news/watch-turns-out-the-2019-suzuki-jimny-doesnt-like-the-moose-test/' },
}, {
  // tyre
  tyre_relax_len: S(0.3, 'm', 'wiki_relax', 'first-order slip filter length; measured 0.12 to 0.45 m'),
  mu_asphalt_dry: S(0.85, '', 'hpwizard_mu', 'tarmac, new tyre, dry at 50 km/h (Bosch 1996)'),
  mu_asphalt_wet: S(0.65, '', 'hpwizard_mu', 'tarmac, wet about 0.2 mm, at 50 km/h'),
  mu_earth_dry: S(0.68, '', 'hpwizard_mu', 'earth road, dry, peak (Wong 1993)'),
  mu_grass_dry: S(0.35, '', 'etb_friction', 'grass, dry'),
  mu_cobble_dry: C(0.70, '', 'hpwizard_mu', 'ESTIMATE: no source gives cobble grip; between earth and tarmac', [0.6, 0.8]),
  mu_sand: C(0.45, '', 'hpwizard_mu', 'ESTIMATE: no source gives sand grip; loose surface', [0.3, 0.6]),
  crr_asphalt: S(0.013, '', 'hpwizard_mu', 'rolling resistance, concrete or asphalt'),
  crr_cobble: S(0.03, '', 'etb_rolling', 'large worn cobbles'),
  crr_earth: S(0.05, '', 'hpwizard_mu', 'unpaved road'),
  crr_grass: S(0.10, '', 'hpwizard_mu', 'field (0.10 to 0.35)'),
  crr_sand: S(0.30, '', 'hpwizard_mu', 'sand'),
  // reference supermini (Fiat Panda 1.2, 2012)
  panda_mass: C(1030, 'kg', 'km77_panda', 'test mass: published 1,015 kg; Spanish spec sites usually quote mass in running order, which may already include a 75 kg driver, so the range spans both readings', [1015, 1090]),
  panda_wheelbase: S(2.30, 'm', 'km77_panda', ''),
  panda_track: S(1.408, 'm', 'km77_panda', 'mean of 1,409 front and 1,407 rear'),
  panda_power: S(51000, 'W', 'km77_panda', 'at 5,500 rpm'),
  panda_torque: S(102, 'N m', 'km77_panda', 'at 3,000 rpm'),
  panda_cd: S(0.32, '', 'km77_panda', ''),
  panda_area: C(2.07, 'm2', 'km77_panda', 'ESTIMATE: frontal area not published; 0.82 x height x width', [1.9, 2.2]),
  panda_tyre_r: S(0.2916, 'm', 'km77_panda', '175/65 R14 unloaded radius'),
  panda_kmh_per_krpm: S([7.6, 14.4, 21.0, 27.7, 34.6], 'km/h per 1000 rpm', 'km77_panda', 'overall gearing, gears 1 to 5'),
  panda_0_100: S(14.2, 's', 'km77_panda', 'manufacturer claim'),
  panda_vmax: S(164, 'km/h', 'km77_panda', 'manufacturer claim'),
  panda_cg_h: C(0.58, 'm', 'psu_inertia', 'ESTIMATE from roof-height ratio 0.37 to 0.41 (research report)', [0.55, 0.60]),
  panda_front: C(0.61, '', 'monster_car', 'ESTIMATE: front-drive superminis carry about 60 % on the front axle', [0.58, 0.64]),
  panda_brake_100: S(38.6, 'm', 'tcs_panda', 'measured stop from 100 km/h, mean of 10'),
  panda_grip_x: C(1.235, '', 'tcs_panda', 'longitudinal tyre grip against the dry-tarmac reference, fitted to the 38.6 m stop (a peak near 1.05; the report derives 1.07 to 1.13)', [1.0, 1.35]),
  // reference small 4x4 (Suzuki Jimny 1.5, JB74, manual, 2018-)
  jimny_mass: C(1170, 'kg', 'adac_jimny', 'test mass: ADAC weighed 1,094 kg kerb, plus a 75 kg driver', [1094, 1200]),
  jimny_wheelbase: S(2.25, 'm', 'suzuki_nz', ''),
  jimny_track: S(1.40, 'm', 'suzuki_nz', 'mean of 1,395 front and 1,405 rear'),
  jimny_power: S(75000, 'W', 'suzuki_nz', 'at 6,000 rpm'),
  jimny_torque: S(130, 'N m', 'suzuki_nz', 'at 4,000 rpm (ADAC and AMS agree)'),
  jimny_gears: S([4.425, 2.304, 1.674, 1.190, 1.000], '', 'suzuki_ye', '5-speed manual'),
  jimny_final: S(4.090, '', 'suzuki_ye', 'final drive, manual (confirmed by ADAC engine speed)'),
  jimny_reverse: S(5.151, '', 'suzuki_ye', ''),
  jimny_tyre_r: S(0.336, 'm', 'adac_jimny', '195/80 R15 loaded radius: 346.5 mm unloaded x 0.97'),
  jimny_rpm_130: S(4200, 'rpm', 'adac_jimny', 'engine speed at 130 km/h in 5th'),
  jimny_vmax: S(145, 'km/h', 'suzuki_nz', 'manufacturer, manual; drag-limited (4,680 rpm in 5th)'),
  jimny_0_100: S(12.8, 's', 'ams_jimny', 'AMS data box (unlabelled, presumably measured)'),
  jimny_brake_100: S(44.0, 'm', 'adac_jimny', 'measured stop from 100 km/h (AMS: 44.7 m)'),
  jimny_moose_pass: S(68, 'km/h', 'km77_moose', 'highest entry speed passed, with heavy roll and a lifted inside rear wheel'),
  jimny_cg_h: C(0.63, 'm', 'psu_inertia', 'ESTIMATE: NHTSA centre-of-gravity to roof ratio 0.36 to 0.37 (Samurai, Tracker) on the 1.705 m roof', [0.61, 0.66]),
  jimny_front: C(0.54, '', 'psu_inertia', 'ESTIMATE: the measured Samurai (50.5 %) and Tracker (54.3 %) bracket 52 to 56 % front', [0.52, 0.56]),
  jimny_cd: C(0.50, '', 'adac_jimny', 'ESTIMATE: drag area 1.1 to 1.25 m2 balances 145 km/h; Cd 0.46 to 0.54 (not published)', [0.46, 0.54]),
  jimny_area: C(2.4, 'm2', 'adac_jimny', 'ESTIMATE: 0.82 to 0.88 of the 1.645 x 1.705 m outline', [2.3, 2.5]),
  jimny_steer_lock: C(31, 'deg', 'suzuki_nz', 'mean road-wheel lock from the 4.9 m minimum turning radius (outer wheel about 27 deg, inner 37 deg)', [27, 37]),
  jimny_grip_x: C(1.08, '', 'adac_jimny', 'longitudinal grip of its all-terrain tyres, fitted to the 44.0 m stop (a peak near 0.92; the report derives 0.93 to 1.0)', [0.9, 1.2]),
  jimny_grip_y: C(0.88, '', 'adac_jimny', 'ESTIMATE: ADAC found the tyres give little lateral grip; the report puts them at 0.80 to 0.85 of a hatchback', [0.8, 1.0]),
  jimny_susp_f: C(1.1, 'Hz', 'ams_jimny', 'soft rigid-axle set-up (AMS), inside 0.8 to 1.6 Hz', [0.8, 1.6]),
  jimny_susp_r: C(1.2, 'Hz', 'ams_jimny', 'rear slightly stiffer, inside 0.8 to 1.6 Hz', [0.8, 1.6]),
  brake_front_rwd: S(0.65, '', 'wiki_brakebal', 'front share of brake torque, rear-drive car (60 to 70 %)'),
  yaw_inertia_k: C(0.95, '', 'psu_inertia', 'yaw inertia = m a b k, k fitted 0.9 to 1.05', [0.9, 1.05]),
  pitch_yaw_ratio: C(0.92, '', 'psu_inertia', 'pitch = 0.90 to 0.95 x yaw', [0.90, 0.95]),
  roll_k: C(0.65, '', 'psu_inertia', 'roll = m (track/2)^2 k, k 0.60 to 0.70', [0.60, 0.70]),
  susp_freq_f: C(1.3, 'Hz', 'vpp_susp', 'front ride frequency, inside 0.8 to 1.6 Hz', [0.8, 1.6]),
  susp_freq_r: C(1.4, 'Hz', 'vpp_susp', 'rear slightly stiffer (flat ride), inside 0.8 to 1.6 Hz', [0.8, 1.6]),
  susp_zeta: C(0.35, '', 'vpp_susp', 'damping ratio, inside 0.2 to 0.6', [0.2, 0.6]),
  brake_front: S(0.8, '', 'wiki_brakebal', 'front share of brake torque, front-drive car'),
  steer_lock: C(35, 'deg', 'wiki_steer', 'road-wheel lock; ratio 12:1 to 20:1 with about 1.5 turns each way', [30, 40]),
  abs_slip: S(0.2, '', 'bmw_abs', 'ABS holds longitudinal slip near 20 %'),
  drive_eff: C(0.91, '', 'monster_car', 'transmission efficiency (Monster guesses 0.7; front-drive manual boxes run higher)', [0.7, 0.92]),
  engine_inertia: C(0.1, 'kg m2', 'monster_car', 'ESTIMATE: small petrol engine, crank and flywheel', [0.08, 0.25]),
  wheel_inertia: C(0.6, 'kg m2', 'monster_car', 'ESTIMATE: 14 in steel wheel and tyre, about 15 kg', [0.5, 1.2]),
  shift_time: C(0.25, 's', 'monster_car', 'ESTIMATE: torque interruption per gear change, manual box', [0.2, 0.5]),
  fmvss135_stop: S(70, 'm', 'fmvss135', 'maximum stopping distance from 100 km/h'),
  // keyboard driver aids (game design, not physical properties)
  steer_assist_grip: C(1.5, '', 'wiki_steer', 'speed-sensitive lock allows 1.5 x the kinematic angle for the grip limit, so the tyres (with understeer) set the limit, not the assist', [1.0, 1.6]),
  hill_hold_brake: C(0.5, '', 'wiki_hillholder', 'share of full brake pressure applied by hill-hold', [0.3, 1.0]),
  hill_hold_speed: C(0.8, 'm/s', 'wiki_hillholder', 'hill-hold engages below this speed with no pedal pressed', [0.3, 1.5]),
  steer_min_deg: C(4, 'deg', 'wiki_steer', 'smallest lock at very high speed', [2, 8]),
  steer_rate: C(2.2, 'rad/s', 'wiki_steer', 'road-wheel steering rate at standstill (lock to lock in about 0.6 s)', [1.2, 3.5]),
});

// Surface grip and rolling resistance. Wet tarmac uses its own sourced value; other wet surfaces scale by the
// wet-tarmac ratio (0.82 in Vehicle Physics Pro), an estimate.
export const SURFACES = {
  asphalt: { mu: () => pv('mu_asphalt_dry'), crr: () => pv('crr_asphalt') },
  asphalt_wet: { mu: () => pv('mu_asphalt_wet'), crr: () => pv('crr_asphalt') },
  cobble: { mu: () => pv('mu_cobble_dry'), crr: () => pv('crr_cobble') },
  earth: { mu: () => pv('mu_earth_dry'), crr: () => pv('crr_earth') },
  grass: { mu: () => pv('mu_grass_dry'), crr: () => pv('crr_grass') },
  sand: { mu: () => pv('mu_sand'), crr: () => pv('crr_sand') },
};

// Build a full spec for the reference supermini. Derived numbers are computed here from sourced ones.
export function supermini() {
  const m = pv('panda_mass'), L = pv('panda_wheelbase'), T = pv('panda_track'), R = pv('panda_tyre_r'), front = pv('panda_front');
  const a = (1 - front) * L, b = front * L;            // CG to front axle, CG to rear axle
  const yaw = m * a * b * pv('yaw_inertia_k');
  const rpmPeakP = 5500, wPeakP = rpmPeakP * Math.PI / 30, tAtPeakP = pv('panda_power') / wPeakP; // 88.5 N m, 87 % of peak torque
  const tq = pv('panda_torque');
  return {
    name: 'supermini', mass: m, wheelbase: L, track: T, cgHeight: pv('panda_cg_h'), a, b,
    inertia: { roll: m * (T / 2) ** 2 * pv('roll_k'), yaw, pitch: yaw * pv('pitch_yaw_ratio') },
    body: { length: 3.65, width: 1.64, height: 1.55, groundClearance: 0.14 },
    wheelR: R, wheelI: pv('wheel_inertia'), drive: 'front',
    susp: { restLen: 0.30, travel: 0.18, freqF: pv('susp_freq_f'), freqR: pv('susp_freq_r'), zeta: pv('susp_zeta') },
    steerLock: pv('steer_lock') * Math.PI / 180,
    // engine: Jolt template shape (80 % at idle, 100 % at the torque peak, about 80 % at the redline) through the two
    // sourced points (102 N m at 3,000 rpm, 51 kW at 5,500 rpm)
    engine: { idle: 900, redline: 6300, inertia: pv('engine_inertia'), torque: [[900, 0.8 * tq], [3000, tq], [5500, tAtPeakP], [6300, 0.8 * tq * 0.95]], drag: 0.12 * tq },
    // overall ratios from km/h per 1000 rpm: ratio = omega_engine * R / v
    ratios: pv('panda_kmh_per_krpm').map((k) => (1000 * Math.PI / 30) * R / (k / 3.6)),
    reverse: (1000 * Math.PI / 30) * R / (7.0 / 3.6),
    eff: pv('drive_eff'), shiftTime: pv('shift_time'),
    brakeMax: 3600, brakeFront: pv('brake_front'), handbrakeMax: 1500,
    aero: { cd: pv('panda_cd'), area: pv('panda_area') },
    abs: true, absSlip: pv('abs_slip'), tyreGrip: [pv('panda_grip_x'), 1],
    look: { style: 'hatch', paint: '#2f8f86', plate: 'VS 417 KL' },
  };
}

// The reference small 4x4 in two-wheel drive (2H, rear axle), as it runs on tarmac.
export function jimny() {
  const m = pv('jimny_mass'), L = pv('jimny_wheelbase'), T = pv('jimny_track'), R = pv('jimny_tyre_r'), front = pv('jimny_front');
  const a = (1 - front) * L, b = front * L, yaw = m * a * b * pv('yaw_inertia_k'), tq = pv('jimny_torque');
  const tAtPeakP = pv('jimny_power') / (6000 * Math.PI / 30), fin = pv('jimny_final');   // 119 N m at 6,000 rpm
  return {
    name: 'small4x4', mass: m, wheelbase: L, track: T, cgHeight: pv('jimny_cg_h'), a, b,
    inertia: { roll: m * (T / 2) ** 2 * pv('roll_k'), yaw, pitch: yaw * pv('pitch_yaw_ratio') },
    body: { length: 3.48, width: 1.645, height: 1.705, groundClearance: 0.205 },   // AMS measured data
    wheelR: R, wheelI: pv('wheel_inertia') * 1.6, drive: 'rear',
    susp: { restLen: 0.34, travel: 0.24, freqF: pv('jimny_susp_f'), freqR: pv('jimny_susp_r'), zeta: pv('susp_zeta') },
    steerLock: pv('jimny_steer_lock') * Math.PI / 180,
    engine: { idle: 800, redline: 6400, inertia: pv('engine_inertia') * 1.3, torque: [[800, 0.8 * tq], [4000, tq], [6000, tAtPeakP], [6400, 0.85 * tAtPeakP]], drag: 0.12 * tq },
    ratios: pv('jimny_gears').map((g) => g * fin), reverse: pv('jimny_reverse') * fin,
    eff: pv('drive_eff') * 0.96, shiftTime: pv('shift_time'),
    brakeMax: 3900, brakeFront: pv('brake_front_rwd'), handbrakeMax: 1600,
    aero: { cd: pv('jimny_cd'), area: pv('jimny_area') },
    abs: true, absSlip: pv('abs_slip'), tyreGrip: [pv('jimny_grip_x'), pv('jimny_grip_y')],
    look: { style: 'boxy', paint: '#3f5a3a', plate: 'VS 208 TR' },
  };
}
