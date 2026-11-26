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
    abs: true, absSlip: pv('abs_slip'),
  };
}
