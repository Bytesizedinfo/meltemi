// The two-wheeler: a 125 cc step-through scooter ridden by a lead or an AI rider. Pure module (no three.js, no Rapier).
// A planar model with the lean as a state (GTA V's bike handling block is the parameter shape: a bank angle the input
// asks for and a lean that returns to it with a lag, gtamods_handling):
//   - drive: a CVT holding the engine near its power peak, wheel force eta P / max(v, v_launch), traction-limited;
//     drag area and rolling resistance; the grade along the heading
//   - brakes: front and rear linked (a keyboard rider squeezes both); the deceleration a competent rider reaches with
//     ABS, cut to what the tyres have left beside the cornering force (ABS: no lock, no fall from braking)
//   - steering: the input asks for a lean (a share of the cap); the lean follows with a first-order lag and the path
//     curvature follows the lean, tan(lean) = v^2 / (g R) (Carter et al.); at walking pace the bars steer directly
//     (bicycle geometry, curvature tan(delta) / wheelbase)
//   - grip: surface peak mu (as the car's tyres read it) times the weather's gripFactor; the lean the rider may ask for
//     is capped by clearance (30-40 deg dry, about 25 wet), not grip; when the lean the turn needs is more than the grip
//     can hold, the scooter low-sides: it falls on the side it leaned to and slides to a stop on its bodywork
// Frames as the cars: body x forward, z right; forward in the world is (cos yaw, -sin yaw), right is (sin yaw, cos yaw);
// a turn to the right makes yaw decrease. Deterministic; nothing is allocated in step().
//   const s = scooterSpec(); const tw = new TwoWheel(s, x, z, yaw)
//   tw.input = { throttle 0..1, brake 0..1, steer -1..1 }
//   tw.step(dt, env)   env: { mu, crr, grade (rise per metre ahead), wet (bool) } (defaults: dry asphalt, level)
//   tw.v (m/s forward), tw.lean (rad, + to the right), tw.kappa (1/m, + right), tw.fallen, tw.event (see below)
//   tw.upright()  stand it back up (a rider picks it up); tw.hit(speedLost) after a collision the physics reported
//   tw.event: 0 none, 1 low-side this step, 2 thrown by an impact this step
import { register, S, C, pv } from '../params.js';
import { SURFACES } from './specs.js';
import '../traffic/traffic.js';   // registers scooter_dims, scooter_seat_h, scooter_tyre_r, occupant_mass (the fleet's scooter)

register({
  wiki_primavera: { t: 'Wikipedia, Vespa Primavera: the 125 has 8 hp (about 6 kW) at 7,700 rpm, 10.7 Nm at 6,000 rpm, about 100 km/h, front disc and rear drum brakes, seat height 780 mm', u: 'https://en.wikipedia.org/wiki/Vespa_Primavera' },
  motorradonline_prim: { t: 'Motorradonline, Vespa Primavera 125 (2018) im Test: 126-132 kg as tested (magazines; Wikipedia states 106 kg)', u: 'https://www.motorradonline.de/roller/vespa-primavera-125-2018-im-test-updates-fuer-den-stadtflitzer/' },
  un_r78: { t: 'UN Regulation No. 78 (braking of L-category vehicles): minimum mean fully developed deceleration 4.4 m/s2 for mopeds, 5.1 m/s2 for motorcycles on combined or split brakes, 6.17 m/s2 with ABS', u: 'https://www.mlit.go.jp/jidosha/un/UN_R078.pdf' },
  carter_lean: { t: 'Carter, Rose and Pentecost, Validation of Equations for Motorcycle and Rider Lean on a Curve: lean = arctan(v2 / g r); real riders lean a little more; most machines scrape at 25-50 degrees, so clearance rather than grip usually limits cornering', u: 'https://www.jsheld.com/uploads/Validation-of-Equations-for-Motorcycle-and-Rider-Lean-on-a-Curve.pdf' },
  gtamods_handling: { t: 'GTAMods wiki, Handling.meta: the bike handling block (fBikeMaxBankAngle, fBikeLeanBalance and the lean return rates), the proven parameter shape for game motorcycles', u: 'https://gtamods.com/wiki/Handling.meta' },
}, {
  tw_power: S(6.0, 'kW', 'wiki_primavera', '125 cc: 8 hp, about 6 kW at 7,700 rpm'),
  tw_vmax: S(100, 'km/h', 'wiki_primavera', 'top speed of the 125, about 100 km/h'),
  tw_mass: C(129, 'kg', 'motorradonline_prim', 'ESTIMATE inside the magazines\' 126-132 kg (the research takes 125-132 kg, not the 106 kg of Wikipedia)', [125, 132]),
  tw_eta: C(0.8, '', 'wiki_primavera', 'ESTIMATE: CVT, belt and final drive efficiency (engine power to the rear wheel)', [0.7, 0.9]),
  tw_cda: C(0.30, 'm2', 'wiki_primavera', 'ESTIMATE: drag area of the scooter with an upright rider, set so the wheel power gives the stated top speed', [0.25, 0.6]),
  tw_launch_v: C(11.5, 'm/s', 'wiki_primavera', 'ESTIMATE: below this the CVT holds the wheel force at eta P / v_launch (the engine reaches its 7,700 rpm power peak only near 40-50 km/h); set so 0-50 km/h takes 7-9 s', [8, 15]),
  tw_t50: C(8.0, 's', 'wiki_primavera', 'ESTIMATE: 0-50 km/h of a 125 cc scooter (no measured figure was found)', [7, 9]),
  tw_brake_min: S(5.1, 'm/s2', 'un_r78', 'least mean deceleration of a motorcycle on combined brakes'),
  tw_brake_abs: S(6.17, 'm/s2', 'un_r78', 'least mean deceleration with ABS'),
  tw_brake_rider: C(8.5, 'm/s2', 'un_r78', 'ESTIMATE: a competent rider on a 125 with ABS, both brakes (no scooter braking test was found)', [8, 9]),
  tw_lean_dry: C(35, 'deg', 'carter_lean', 'ESTIMATE: lean cap on a dry road (clearance, not grip; scraping at 25-50 degrees)', [30, 40]),
  tw_lean_wet: C(25, 'deg', 'carter_lean', 'ESTIMATE: lean a rider allows in the wet', [22, 28]),
  tw_lean_tau: C(0.32, 's', 'gtamods_handling', 'ESTIMATE: time constant of the lean following the asked bank angle (the lean return rate)', [0.2, 0.6]),
  tw_steer_lock: C(38, 'deg', 'gtamods_handling', 'ESTIMATE: handlebar lock of a step-through scooter (sets the walking-pace turning circle)', [30, 45]),
  tw_rear_share: C(0.58, '', 'wiki_primavera', 'ESTIMATE: share of scooter and rider weight on the driven rear wheel (traction limit)', [0.5, 0.65]),
  tw_slide_mu: C(0.5, '', 'carter_lean', 'ESTIMATE: a scooter sliding on its side (bodywork and footboard on asphalt); not measured in the source', [0.35, 0.7]),
  tw_knock_v: C(2.5, 'm/s', 'carter_lean', 'ESTIMATE: speed of a car striking a scooter on its stand that knocks it over (about 9 km/h)', [1.5, 5]),
  tw_crash_dv: C(4.5, 'm/s', 'carter_lean', 'ESTIMATE: speed lost in one collision that throws the rider off (about 16 km/h)', [3, 7]),
});

const RHO = 1.225, WALK = 1.0, LEAN_V = 2.2;   // below WALK m/s the bars steer directly; LEAN_V: full lean steering
const DEFAULT_ENV = { mu: 0.85, crr: 0.012, grade: 0, wet: false };

// The scooter's numbers (the fleet's scooter: js/sim/traffic/traffic.js scooter_dims, seat and tyre radius)
export function scooterSpec() {
  const d = pv('scooter_dims');
  return { kind: 'scooter', length: d[0], width: d[1], height: d[2], wheelbase: d[3], seatH: pv('scooter_seat_h'), wheelR: pv('scooter_tyre_r'),
    mass: pv('tw_mass'), rider: pv('occupant_mass'), power: pv('tw_power') * 1000, eta: pv('tw_eta'), cda: pv('tw_cda'), vLaunch: pv('tw_launch_v'),
    brake: pv('tw_brake_rider'), leanDry: pv('tw_lean_dry') * Math.PI / 180, leanWet: pv('tw_lean_wet') * Math.PI / 180, tau: pv('tw_lean_tau'),
    lock: pv('tw_steer_lock') * Math.PI / 180, rear: pv('tw_rear_share'), slideMu: pv('tw_slide_mu'), crashDv: pv('tw_crash_dv') };
}
// grip and rolling resistance of a ground surface ('asphalt', 'cobble', ...) times the weather's gripFactor
export function surfaceEnv(surface, gripFactor = 1, out = { mu: 0, crr: 0, grade: 0, wet: false }) {
  const s = SURFACES[surface] || SURFACES.asphalt;
  out.mu = s.mu() * gripFactor; out.crr = s.crr(); out.wet = gripFactor < 0.85; return out;
}

export class TwoWheel {
  constructor(spec, x = 0, z = 0, yaw = 0) {
    this.spec = spec; this.x = x; this.z = z; this.yaw = yaw;
    this.v = 0; this.lean = 0; this.kappa = 0; this.omega = 0; this.ax = 0; this.ay = 0; this.steerA = 0;
    this.fallen = false; this.fallSide = 1; this.slideX = 1; this.slideZ = 0; this.spin = 0; this.event = 0; this.backT = 0;
    this.ridden = true;   // a rider aboard (mass, feet down at a standstill); riderless it stands on its centre stand
    this.input = { throttle: 0, brake: 0, steer: 0 };
  }
  get mass() { return this.spec.mass + (this.ridden ? this.spec.rider : 0); }
  get kmh() { return this.v * 3.6; }
  // the most lean the rider asks for at speed v: the clearance cap, and at low speed the handlebar lock
  leanCap(v, wet) {
    const s = this.spec, cap = wet ? s.leanWet : s.leanDry, geo = Math.atan(v * v * Math.tan(s.lock) / (9.80665 * s.wheelbase));
    return Math.min(cap, geo);
  }
  upright() { this.fallen = false; this.lean = 0; this.v = 0; this.omega = 0; this.kappa = 0; this.spin = 0; this.event = 0; }
  // a collision the physics resolved took `dv` m/s of speed off: enough of it throws the rider
  hit(dv) { if (!this.fallen && this.ridden && dv > this.spec.crashDv) { this.fall(this.lean >= 0 ? 1 : -1); this.event = 2; return true; } return false; }
  // a car striking it at speed (vx, vz) where it stands: over above tw_knock_v, sliding off with half the car's speed
  knock(vx, vz) { const sp = Math.hypot(vx, vz); if (this.fallen || sp < pv('tw_knock_v')) return false; const side = (vx * Math.sin(this.yaw) + vz * Math.cos(this.yaw)) >= 0 ? 1 : -1; this.fall(side); this.v = sp * 0.5; this.slideX = vx / sp; this.slideZ = vz / sp; this.event = 2; return true; }
  fall(side) { this.fallen = true; this.fallSide = side; const c = Math.cos(this.yaw), s = Math.sin(this.yaw); this.slideX = c; this.slideZ = -s; this.spin = this.omega * 0.4; }

  step(dt, env = DEFAULT_ENV) {
    const s = this.spec, g = 9.80665, m = this.mass, inp = this.input, mu = Math.max(0.05, env.mu);
    this.event = 0;
    if (this.fallen) {
      // on its side: the bodywork slides to a stop along the line it was going; the lean goes over to the ground
      const sp = Math.max(0, this.v - s.slideMu * g * dt);
      this.v = sp; this.x += this.slideX * sp * dt; this.z += this.slideZ * sp * dt;
      this.spin *= Math.exp(-dt * 2); this.yaw -= this.spin * dt;
      const want = this.fallSide * (Math.PI / 2 - 0.12); this.lean += (want - this.lean) * Math.min(1, dt * 7);
      this.kappa = 0; this.omega = 0; this.ax = -s.slideMu * g; this.ay = 0;
      return;
    }
    const v = this.v, va = Math.abs(v);
    // ---- steering: the input asks for a lean; the lean follows with a lag; the turn follows the lean ----
    const cap = this.leanCap(Math.max(va, 0.01), !!env.wet), steer = Math.max(-1, Math.min(1, inp.steer || 0));
    const target = this.ridden ? Math.atan(steer * Math.tan(cap)) : 0;
    this.lean += (target - this.lean) * (1 - Math.exp(-dt / s.tau));
    const kLean = va > 0.3 ? g * Math.tan(this.lean) / (va * va) : 0, kBars = steer * Math.tan(s.lock) / s.wheelbase;
    const w = Math.min(1, Math.max(0, (va - WALK) / (LEAN_V - WALK)));
    this.kappa = kBars * (1 - w) + kLean * w;
    this.steerA = Math.atan(this.kappa * s.wheelbase);
    // cornering force: past what the tyres hold, a low-side (the scooter falls toward the inside of the turn)
    this.ay = v * v * this.kappa;
    if (va > 3 && Math.abs(this.ay) > mu * g) { this.fall(this.lean >= 0 ? 1 : -1); this.event = 1; return; }
    // ---- drive, resistance, grade ----
    const thr = Math.max(0, Math.min(1, inp.throttle || 0)), brk = Math.max(0, Math.min(1, inp.brake || 0));
    let F = 0;
    if (thr > 0 && v > -0.2) F = Math.min(thr * s.eta * s.power / Math.max(va, s.vLaunch), mu * s.rear * m * g);
    const res = 0.5 * RHO * s.cda * v * va + (va > 0.05 ? Math.sign(v) * (env.crr || 0.012) * m * g : 0) + m * g * (env.grade || 0);
    let a = (F - res) / m;
    // ---- brakes: what the tyres have beside the cornering force (ABS holds it there) ----
    const avail = Math.sqrt(Math.max(0, mu * mu * g * g - this.ay * this.ay)), dec = brk * Math.min(s.brake, avail);
    let nv = v + a * dt;
    // S held at a standstill for a moment: the rider paddles it backwards with the feet
    this.backT = brk > 0.5 && thr < 0.02 && v < 0.3 && this.ridden ? this.backT + dt : 0;
    if (this.backT > 0.4) nv = Math.max(-0.8, Math.min(0, v) - 1.5 * dt);
    else {
      if (dec > 0) nv = nv > 0 ? Math.max(0, nv - dec * dt) : Math.min(0, nv + dec * dt);
      if (thr < 0.02 && Math.abs(nv) < 0.25) nv = 0;   // standing: the rider's feet (or the stand) hold it
      else if (thr < 0.02 && nv < 0) nv = Math.min(0, nv + 3 * dt);   // rolling back after paddling: the feet stop it
    }
    this.ax = (nv - v) / dt; this.v = nv;
    // ---- move ----
    this.omega = nv * this.kappa;
    this.yaw -= this.omega * dt;
    if (this.yaw > Math.PI) this.yaw -= 2 * Math.PI; else if (this.yaw < -Math.PI) this.yaw += 2 * Math.PI;
    this.x += Math.cos(this.yaw) * nv * dt; this.z -= Math.sin(this.yaw) * nv * dt;
  }
}
