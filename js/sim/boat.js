// Boats: the gozzo (the island's wooden work boat, 110 hp, and the 12 hp hire gozzo San Gennaro), the coast guard RHIB
// and the poachers' fast boat; the sea they float on and the speed zones off the island. Pure module (no three.js, no
// Rapier); deterministic; nothing is allocated in step().
// The hull model is planar (surge, sway, yaw) with the seakeeping kept for looks and spray:
//   - resistance R = W r(Fn), Fn = u / sqrt(g LWL): a displacement curve that rises steeply at hull speed
//     (2.43 sqrt(LWL) knots, Fn 0.40) and keeps rising past it (the gozzo's semi-displacement run to 14 kn), and for
//     planing hulls a transition over the hump onto the plane (the resistance-to-weight ratio levels off)
//   - prop thrust eta P / max(u, v_bollard) (astern weaker); rudder or outboard steering whose authority grows with
//     the water past it (speed, and the prop wash over the rudder at low speed): a first-order (Nomoto) yaw response
//     to a steady turn of turnL boat lengths at full helm
//   - sway: the hull skids out of a turn and the drift dies away
//   - heave, pitch and roll from 3 swells summed from the sea state { hs, dir, period } (the water shader's look: long
//     crests with shorter ones across them) sampled at bow, stern and both sides, low-passed by the hull, plus running
//     trim, squat and heel in turns
//   - grounding: where the seabed (depth(x, z), metres below the surface) is shallower than the draft under the bow
//     (ahead) or the stern (astern), the boat stops with a scrape; solids (quays, moles, breakwater, moored boats)
//     push it out and take the speed into them (a bump)
//   const sp = boatSpec('gozzo' | 'sangennaro' | 'rhib' | 'fast' | 'meltemi'); const b = new Boat(sp, x, z, yaw)
//   ('meltemi': the Meltemi's own planing hull, m07; 'fast': the generic poachers' boat of the earlier missions)
//   b.input = { throttle -1..1, steer -1..1 }; b.step(dt, env)  env: { depth(x, z), solid(x, z, r, out) -> bool,
//     sea { hs, dir, period }, t (seconds, the sea's clock) }
//   b.u (m/s ahead), b.knots, b.heave, b.pitch (+ bow up), b.roll (+ to starboard), b.planing 0..1, b.spray 0..1,
//   b.event (0, 1 grounded this step, 2 bump), b.eventSpeed, b.aground
//   seaSample(sea, x, z, t) -> elevation (m); seaZones(isl) -> { at(x, z) -> { zone, kn } }
//   SEA_SWELLS (the three swells: wavelength factor, direction offset, amplitude weight, phase) and SEA_NORM, HARBOUR_SHELTER
//   and seaShelter(x, z) (the share of the open sea's Hs inside the harbour): the water shader (js/render/env.js) draws the
//   same sea from these, so a boat sits on the waves the player sees
// Frames as the cars: forward is (cos yaw, -sin yaw), starboard (right) is (sin yaw, cos yaw); helm to starboard
// (steer > 0) makes yaw decrease.
import { register, S, C, K, pv } from './params.js';

register({
  ya_gozzo: { t: 'Yachting Address listing, Nautica Ercolano Gozzo Sorrento 6.50: 6.50 x 3.10 m, 110 hp Yanmar diesel, cruising 10 knots, top 14 knots (a seller listing)', u: 'https://en.yachtingaddress.com/bat-14265-nautica-ercolano-gozzo-sorrento-6-50.html' },
  boat24_elbano: { t: 'Boat24 listing, Gozzo Elbano 650: 12 hp diesel, 8 knots (a seller listing)', u: 'https://www.boat24.com/en/powerboats/gozzo-elbano-650/detail/730951/' },
  yamaha_f40: { t: 'Yamaha Outboards performance bulletin, F40LA on a 16 ft (4.88 m) skiff, 693 kg as tested: top speed 25.5 knots, time to plane 5.06 s, 0-20 mph 7.5 s', u: 'https://stagingsite.yamahaoutboards.com/getmedia/c3c4a52f-ee62-4038-9c1c-c6190a3ddd3d/pb_tid_1672skiff_f40la_2012-01-09_skf_1' },
  wiki_hull_speed: { t: 'Wikipedia, Hull speed: about 1.34 x sqrt(LWL in feet) knots, 2.43 x sqrt(LWL in metres)', u: 'https://en.wikipedia.org/wiki/Hull_speed' },
  cagliari_98: { t: 'Ordinance 98/2025 on bathing safety (Maracalagonis, Cagliari coast): 3 knots in the waters reserved for bathing and when crossing them', u: 'https://www.comune.maracalagonis.ca.it/uploads/allegati/ORDINANZA_SICUREZZA_BALNEARE(R)_0000098_05-05-2025.pdf' },
  morace_park: { t: 'Morace legal memo on personal watercraft: in the marine park round Procida, 5 knots within 300 m of the coast and 10 knots beyond', u: 'https://morace.com/images/legal-memo-moto-acqua.pdf' },
  ittc_sw: { t: 'ITTC Recommended Procedures 7.5-02-01-03, Fresh Water and Seawater Properties: seawater density about 1025 kg/m3 at 15-20 C', u: 'https://www.ittc.info/media/4048/75-02-01-03.pdf' },
  wiki_rib: { t: 'Wikipedia, Rigid-hulled inflatable boat: 4-9 m long with 5-300 hp; a 6 m RIB with 110 hp and six aboard is very likely to make about 30 knots in Beaufort 2', u: 'https://en.wikipedia.org/wiki/Rigid-hulled_inflatable_boat' },
  dnv_wave: { t: 'Wikipedia, Significant wave height: Hs is four times the standard deviation of the surface elevation; deep-water dispersion omega2 = g k', u: 'https://en.wikipedia.org/wiki/Significant_wave_height' },
}, {
  rho_sea: K(1025, 'kg/m3', 'ittc_sw', 'seawater density'),
  hull_speed_k: S(2.43, 'kn/sqrt(m)', 'wiki_hull_speed', 'hull speed = 2.43 sqrt(LWL in metres) knots'),
  gozzo_dims: S([6.5, 3.1], 'm', 'ya_gozzo', 'gozzo Sorrento 6.50: length and beam'),
  gozzo_hp: S(110, 'hp', 'ya_gozzo', 'inboard diesel'),
  gozzo_cruise_kn: S(10, 'kn', 'ya_gozzo', 'cruising speed'),
  gozzo_top_kn: S(14, 'kn', 'ya_gozzo', 'top speed'),
  hire_hp: S(12, 'hp', 'boat24_elbano', 'the smaller gozzo\'s diesel'),
  hire_top_kn: S(8, 'kn', 'boat24_elbano', 'its speed'),
  gozzo_mass: C(2.0, 't', 'ya_gozzo', 'ESTIMATE: a 6.5 m wooden gozzo with its 110 hp diesel, fuel and two aboard (no displacement in the listing)', [1.5, 2.5]),
  hire_mass: C(1.6, 't', 'boat24_elbano', 'ESTIMATE: the hire gozzo, a lighter engine and boat', [1.5, 2.5]),
  gozzo_lwl: C(5.6, 'm', 'ya_gozzo', 'ESTIMATE: waterline length of the 6.5 m gozzo (its raked stem and overhanging stern; the research takes 5.6 m)', [5.2, 6.0]),
  gozzo_draft: C(0.75, 'm', 'ya_gozzo', 'ESTIMATE: draft of a full-keel gozzo of this size (the 7.5 m Sorrento draws 0.7 m)', [0.6, 0.9]),
  skiff_dims: S([4.88, 693], 'm, kg', 'yamaha_f40', 'the reference skiff: length and mass as tested'),
  skiff_hp: S(40, 'hp', 'yamaha_f40', 'outboard power'),
  skiff_top_kn: S(25.5, 'kn', 'yamaha_f40', 'top speed'),
  skiff_plane_s: S(5.06, 's', 'yamaha_f40', 'time to plane'),
  rhib_mass: C(750, 'kg', 'yamaha_f40', 'ESTIMATE: the coast guard RHIB loaded (the reference skiff\'s hull and engine; tubes, console and two crew)', [600, 900]),
  rhib_draft: C(0.4, 'm', 'yamaha_f40', 'ESTIMATE: draft of the RHIB with its outboard down', [0.3, 0.5]),
  fast_hp: C(115, 'hp', 'yamaha_f40', 'ESTIMATE: the poachers\' fast boat, a 6 m open boat with a big outboard (labelled estimate above the RHIB)', [90, 150]),
  fast_dims: C(6.0, 'm', 'yamaha_f40', 'ESTIMATE: its length', [5.5, 6.5]),
  fast_mass: C(1050, 'kg', 'yamaha_f40', 'ESTIMATE: its loaded mass (hull, engine, fuel, two divers and their gear)', [850, 1300]),
  // the Meltemi (m07): the old blue boat of the smuggling years, re-engined and repainted (docs/story-bible.md 2.3)
  rib_ref: S([6, 110, 30], 'm, hp, kn', 'wiki_rib', 'a 6 m RIB with 110 hp and six aboard makes about 30 knots'),
  rib_ref_mass: C(1400, 'kg', 'wiki_rib', 'ESTIMATE: that RIB with six aboard (hull, engine, fuel and about 450 kg of people)', [1200, 1700]),
  meltemi_len: C(7.0, 'm', 'wiki_rib', "ESTIMATE: the Meltemi's length, a 7 m open launch (RIBs and open boats of 4-9 m)", [6.5, 8.0]),
  meltemi_beam: C(2.5, 'm', 'wiki_rib', 'ESTIMATE: her beam', [2.2, 2.8]),
  meltemi_hp: C(175, 'hp', 'wiki_rib', 'ESTIMATE: re-engined with one big outboard (boats of this size carry up to 300 hp)', [150, 250]),
  meltemi_mass: C(1500, 'kg', 'wiki_rib', "ESTIMATE: loaded: hull, engine and fuel, 'o Russo, two divers, their gear and 60 kg of catch", [1200, 1800]),
  meltemi_draft: C(0.5, 'm', 'yamaha_f40', 'ESTIMATE: her draft with the outboard down', [0.4, 0.6]),
  boat_eta: C(0.55, '', 'yamaha_f40', 'ESTIMATE: propulsive efficiency (shaft power to thrust times speed) of a small prop', [0.45, 0.65]),
  boat_bollard_v: C(3.0, 'm/s', 'boat24_elbano', 'ESTIMATE: the prop of a displacement boat: thrust is held at eta P / v below this speed (bollard pull)', [2, 5]),
  plane_bollard_v: C(9.0, 'm/s', 'yamaha_f40', 'ESTIMATE: the high-pitch outboard prop of a planing boat: thrust is held at eta P / v below this speed; sets the time to plane', [6, 10]),
  boat_astern: C(0.45, '', 'yamaha_f40', 'ESTIMATE: thrust astern as a share of thrust ahead', [0.3, 0.6]),
  disp_cw: C(0.031, '', 'wiki_hull_speed', 'ESTIMATE: residuary resistance-to-weight ratio of a round-bilge displacement hull at hull speed (scale of the wave wall); fitted with disp_n to the gozzo listings (12 hp at 8 kn, 110 hp at 14 kn)', [0.02, 0.05]),
  disp_n: C(2.65, '', 'wiki_hull_speed', 'ESTIMATE: how steeply the displacement resistance keeps rising past hull speed (R/W grows as Fn^n)', [2.0, 3.2]),
  disp_w: C(0.05, '', 'wiki_hull_speed', 'ESTIMATE: width (in Froude number) of the steep rise at hull speed', [0.03, 0.08]),
  plane_fn: C(1.0, '', 'yamaha_f40', 'ESTIMATE: length Froude number of the middle of the planing transition (over the hump)', [0.8, 1.3]),
  plane_hump: C(0.2, '', 'yamaha_f40', 'ESTIMATE: resistance-to-weight ratio at the hump of a planing hull', [0.12, 0.22]),
  plane_r: C(0.065, '', 'yamaha_f40', 'ESTIMATE: resistance-to-weight ratio of a planing hull at the start of the plane; fitted to the skiff\'s 25.5 kn on 40 hp', [0.05, 0.12]),
  plane_cf: C(0.016, '', 'yamaha_f40', 'ESTIMATE: growth of the planing resistance with Fn^2 (friction and spray)', [0.01, 0.04]),
  boat_turn_l: C(2.5, 'L', 'ya_gozzo', 'ESTIMATE: steady turning radius at full helm, in boat lengths, for a rudder or outboard (turning data was not found)', [1.5, 4]),
  boat_turn_t: C(1.2, 's', 'ya_gozzo', 'ESTIMATE: time constant of the yaw response to the helm (Nomoto first order) for a 5-7 m boat', [0.6, 2.5]),
  boat_spool: C(1.2, 's', 'ya_gozzo', 'ESTIMATE: idle to full throttle (the engine and the hand on the lever)', [0.5, 3]),
  boat_shift_s: C(1.5, 's', 'ya_gozzo', 'ESTIMATE: pause in neutral when the gear goes from ahead to astern or back', [0.5, 2.5]),
  boat_stop_l: C(2.5, 'L', 'ya_gozzo', 'ESTIMATE: crash stop from cruise with full astern, in boat lengths (stopping data was not found; the high drag past hull speed stops a small boat in a few lengths)', [1.5, 5]),
  boat_wash: C(1.6, 'm/s', 'ya_gozzo', 'ESTIMATE: prop wash past the rudder at full throttle from rest (steerage way at low speed)', [1, 2.5]),
  boat_drift: C(0.12, 's', 'ya_gozzo', 'ESTIMATE: sway (skid) per unit of turn rate times speed (the hull slides out of a turn)', [0.05, 0.25]),
  bathing_strip_m: C(200, 'm', 'cagliari_98', 'ESTIMATE: width of the bathing strip off a beach (the usual width in Italian bathing ordinances; the width was not read in the source)', [100, 300]),
  bathing_kn: S(3, 'kn', 'cagliari_98', 'speed limit in and across the bathing strip'),
  coast_band_m: S(300, 'm', 'morace_park', 'the coastal band of the marine park'),
  coast_kn: S(5, 'kn', 'morace_park', 'speed limit within 300 m of the coast'),
  park_kn: S(10, 'kn', 'morace_park', 'speed limit beyond 300 m inside the marine park'),
  sea_hs_default: C(0.3, 'm', 'dnv_wave', 'ESTIMATE: significant wave height before the weather package sets it (summer: a few tens of cm)', [0.2, 0.5]),
});

const G = 9.80665, KN = 0.514444, HP = 745.7;
const sig = (x) => 1 / (1 + Math.exp(-x));

// ---- specs ----
export function boatSpec(id) {
  const eta = pv('boat_eta'), base = { eta, vT: pv('boat_bollard_v'), astern: pv('boat_astern'), turnL: pv('boat_turn_l'), turnT: pv('boat_turn_t'), wash: pv('boat_wash'), drift: pv('boat_drift') };
  const [gL, gB] = pv('gozzo_dims'), lwl = pv('gozzo_lwl');
  if (id === 'gozzo' || id === 'sangennaro') {
    const hire = id === 'sangennaro';
    return { ...base, id, kind: 'gozzo', name: hire ? 'San Gennaro' : 'gozzo', L: gL, B: gB, LWL: lwl, draft: pv('gozzo_draft'), mass: (hire ? pv('hire_mass') : pv('gozzo_mass')) * 1000,
      power: (hire ? pv('hire_hp') : pv('gozzo_hp')) * HP, planing: false, outboard: false, freeboard: 0.85, trimMax: 0.03, heel: -0.03, helm: 'tiller' };
  }
  const [sL, sM] = pv('skiff_dims');
  const pl = { ...base, vT: pv('plane_bollard_v') };
  if (id === 'rhib') return { ...pl, id, kind: 'rhib', name: 'coast guard RHIB', L: sL, B: 2.0, LWL: sL * 0.88, draft: pv('rhib_draft'), mass: pv('rhib_mass'), power: pv('skiff_hp') * HP, planing: true, outboard: true, freeboard: 0.6, trimMax: 0.07, heel: 0.12, helm: 'console' };
  if (id === 'skiff') return { ...pl, id, kind: 'rhib', name: 'reference skiff', L: sL, B: 1.8, LWL: sL * 0.88, draft: pv('rhib_draft'), mass: sM, power: pv('skiff_hp') * HP, planing: true, outboard: true, freeboard: 0.6, trimMax: 0.07, heel: 0.12, helm: 'console' };
  if (id === 'fast') { const L = pv('fast_dims'); return { ...pl, id, kind: 'fast', name: 'Meltemi', L, B: 2.3, LWL: L * 0.88, draft: 0.45, mass: pv('fast_mass'), power: pv('fast_hp') * HP, planing: true, outboard: true, freeboard: 0.7, trimMax: 0.07, heel: 0.12, helm: 'console' }; }
  if (id === 'meltemi') { const L = pv('meltemi_len'); return { ...pl, id, kind: 'fast', name: 'Meltemi', L, B: pv('meltemi_beam'), LWL: L * 0.88, draft: pv('meltemi_draft'), mass: pv('meltemi_mass'), power: pv('meltemi_hp') * HP, planing: true, outboard: true, freeboard: 0.75, trimMax: 0.07, heel: 0.12, helm: 'console' }; }
  throw new Error('unknown boat ' + id);
}
export const hullSpeed = (spec) => pv('hull_speed_k') * Math.sqrt(spec.LWL) * KN;   // m/s

// resistance-to-weight ratio at Froude number Fn
export function resistanceRatio(spec, Fn) {
  const Fh = pv('hull_speed_k') * KN / Math.sqrt(G), disp = pv('disp_cw') * sig((Fn - Fh) / pv('disp_w')) * Math.pow(Math.max(Fn, 0) / Fh, pv('disp_n'));
  if (!spec.planing) return disp;
  const p = sig((Fn - pv('plane_fn')) / 0.12), plane = pv('plane_r') + pv('plane_cf') * Fn * Fn;
  return (1 - p) * Math.min(disp, pv('plane_hump')) + p * plane;
}
export function thrust(spec, u, throttle) {
  const T = spec.eta * spec.power / Math.max(Math.abs(u), spec.vT);
  return throttle >= 0 ? throttle * T : throttle * T * spec.astern;
}

// ---- the sea: three swells summed (the main one from the sea state's period and direction; two shorter ones across
// it), amplitudes scaled so their Hs is the sea state's ----
const SW = [[1, 0, 1], [0.62, 0.55, 0.62], [0.38, -0.85, 0.42]];   // wavelength factor, direction offset, amplitude weight
const SWN = Math.sqrt(SW.reduce((a, s) => a + s[2] * s[2] / 2, 0));
export const SEA_SWELLS = SW.map((s, i) => [s[0], s[1], s[2], i * 1.7]), SEA_NORM = SWN;
// the harbour's shelter (the moles and the breakwater): the swells inside are this share of the open sea's, rising to
// the whole sea from r0 to r1 metres from the basin's middle (the rides' boats and the water shader read the same)
export const HARBOUR_SHELTER = { x: 205, z: -855, r0: 120, r1: 220, k: 0.35 };
export function seaShelter(x, z) { const H = HARBOUR_SHELTER, d = Math.hypot(x - H.x, z - H.z); return d < H.r0 ? H.k : d > H.r1 ? 1 : H.k + (1 - H.k) * (d - H.r0) / (H.r1 - H.r0); }
export function seaSample(sea, x, z, t) {
  const hs = sea.hs, L0 = G * sea.period * sea.period / (2 * Math.PI); let e = 0;
  for (let i = 0; i < 3; i++) {
    const s = SW[i], L = L0 * s[0], k = 2 * Math.PI / L, w = Math.sqrt(G * k), d = sea.dir + s[1], a = s[2] * hs / (4 * SWN);
    e += a * Math.cos(k * (x * Math.cos(d) + z * Math.sin(d)) - w * t + i * 1.7);
  }
  return e;
}

export class Boat {
  constructor(spec, x = 0, z = 0, yaw = 0) {
    this.spec = spec; this.x = x; this.z = z; this.yaw = yaw;
    this.u = 0; this.sv = 0; this.r = 0; this.helm = 0;
    this.heave = 0; this.pitch = 0; this.roll = 0; this.planing = 0; this.spray = 0; this.wake = 0;
    this.event = 0; this.eventSpeed = 0; this.aground = false; this.groundAhead = true; this.gx = 0; this.gz = 0; this.moored = false; this.thr = 0; this.shift = 0;
    this.input = { throttle: 0, steer: 0 };
    this._hit = { d: 0, nx: 0, nz: 0 };
  }
  get knots() { return this.u / KN; }
  get speed() { return Math.hypot(this.u, this.sv); }

  step(dt, env) {
    const s = this.spec, inp = this.input, W = s.mass * G, ma = s.mass * 1.08;   // 8 % added mass in surge
    this.event = 0;
    // the throttle follows the lever at the engine's pace, through neutral (a pause) when the gear changes direction
    const want = this.moored ? 0 : Math.max(-1, Math.min(1, inp.throttle || 0)), st = this.moored ? 0 : Math.max(-1, Math.min(1, inp.steer || 0)), rate = dt / pv('boat_spool');
    if (this.shift > 0) { this.shift -= dt; this.thr = 0; }
    else if (want * this.thr < 0) { this.thr += Math.max(-rate * 2, Math.min(rate * 2, -this.thr)); if (Math.abs(this.thr) < 1e-6) { this.thr = 0; this.shift = pv('boat_shift_s'); } }
    else this.thr += Math.max(-rate * 2, Math.min(rate, want - this.thr));
    const thr = this.thr;
    const c = Math.cos(this.yaw), sn = Math.sin(this.yaw), fx = c, fz = -sn, rx = sn, rz = c;
    // ---- surge ----
    const u = this.u, Fn = Math.abs(u) / Math.sqrt(G * s.LWL);
    const R = W * resistanceRatio(s, Fn) * Math.sign(u) + 30 * u;   // (a little linear damping settles it at rest)
    let T = thrust(s, u, thr);
    if (this.aground && ((T > 0 && this.groundAhead) || (T < 0 && !this.groundAhead))) T = 0;
    this.u = u + (T - R) / ma * dt;
    // ---- yaw: a first-order response to the helm; authority from the water past the rudder or the turned thrust ----
    this.helm += (st - this.helm) * Math.min(1, dt * 4);
    const ueff = Math.max(Math.abs(this.u), Math.abs(thr) * s.wash) * (this.u < -0.2 ? -0.6 : 1);
    const rSS = this.helm * ueff / (s.turnL * s.L);
    this.r += (rSS - this.r) * (1 - Math.exp(-dt / s.turnT));
    // ---- sway: the hull skids out of the turn and the drift dies away ----
    this.sv += (-s.drift * this.r * this.u * (s.planing ? 0.6 : 1) - this.sv) * Math.min(1, dt * 1.5);
    // ---- move ----
    this.yaw -= this.r * dt; if (this.yaw > Math.PI) this.yaw -= 2 * Math.PI; else if (this.yaw < -Math.PI) this.yaw += 2 * Math.PI;
    let vx = fx * this.u + rx * this.sv, vz = fz * this.u + rz * this.sv;
    let nx = this.x + vx * dt, nz = this.z + vz * dt;
    // ---- the seabed: ahead (bow) or astern (stern) shallower than the draft stops the boat ----
    if (env.depth) {
      const h = s.L * 0.42, dir = this.u >= 0 ? 1 : -1, px = nx + fx * h * dir, pz = nz + fz * h * dir;
      const shallow = env.depth(px, pz) < s.draft;
      if (shallow && Math.abs(this.u) > 0.02) {
        if (!this.aground || this.groundAhead !== (dir > 0)) { this.event = 1; this.eventSpeed = Math.abs(this.u); this.gx = px; this.gz = pz; }
        this.aground = true; this.groundAhead = dir > 0; this.u = 0; this.sv *= 0.3; this.r *= 0.3; nx = this.x; nz = this.z;
      } else if (this.aground) {
        // off again once the end that touched has backed (or swung) 1.5 m away from where it touched
        const ex = nx + fx * h * (this.groundAhead ? 1 : -1), ez = nz + fz * h * (this.groundAhead ? 1 : -1);
        if (Math.hypot(ex - this.gx, ez - this.gz) > 1.5) this.aground = false;
      }
    }
    // ---- solids: the quays, moles, breakwater and moored boats push the hull out (bow, middle, stern) ----
    if (env.solid) {
      const hb = s.B * 0.45, H = this._hit;
      for (let k = -1; k <= 1; k++) {
        const ox = fx * k * (s.L * 0.5 - hb), oz = fz * k * (s.L * 0.5 - hb);
        if (!env.solid(nx + ox, nz + oz, hb, H)) continue;
        nx += H.nx * H.d; nz += H.nz * H.d;
        const vn = vx * H.nx + vz * H.nz;
        if (vn < 0) { vx -= vn * H.nx * 1.2; vz -= vn * H.nz * 1.2; if (-vn > 0.4 && this.event === 0) { this.event = 2; this.eventSpeed = -vn; } }
        this.u = vx * fx + vz * fz; this.sv = vx * rx + vz * rz; this.r *= 0.7;
      }
    }
    this.x = nx; this.z = nz;
    // ---- seakeeping: heave, pitch and roll from the swells at bow, stern and sides, low-passed by the hull; running
    // trim (a planing hull lifts its bow over the hump, a displacement hull squats near hull speed); heel in a turn ----
    const sea = env.sea, t = env.t || 0, Fh = Fn / (pv('hull_speed_k') * KN / Math.sqrt(G));
    this.planing = s.planing ? sig((Fn - pv('plane_fn')) / 0.12) : 0;
    let eB = 0, eS = 0, eP = 0, eR = 0;
    if (sea && sea.hs > 0) { const l = s.L * 0.4, b = s.B * 0.45;
      eB = seaSample(sea, this.x + fx * l, this.z + fz * l, t); eS = seaSample(sea, this.x - fx * l, this.z - fz * l, t);
      eP = seaSample(sea, this.x - rx * b, this.z - rz * b, t); eR = seaSample(sea, this.x + rx * b, this.z + rz * b, t); }
    const kh = 1 - Math.exp(-dt / 0.35), kp = 1 - Math.exp(-dt / (s.planing ? 0.25 : 0.45)), kr = 1 - Math.exp(-dt / 0.6);
    const hump = s.planing ? Math.exp(-((Fn - pv('plane_fn') * 0.8) ** 2) / 0.08) : Math.min(1, Fh * Fh) * 0.5;
    const trim = s.trimMax * (s.planing ? hump + 0.45 * this.planing : hump);
    const pitch0 = this.pitch, heave0 = this.heave;
    this.heave += ((eB + eS + eP + eR) / 4 + (s.planing ? 0.08 * this.planing : -0.04 * Math.min(1, Fh)) - this.heave) * kh;
    this.pitch += (Math.atan2(eB - eS, s.L * 0.8) * (1 - 0.5 * this.planing) + trim - this.pitch) * kp;
    this.roll += (Math.atan2(eP - eR, s.B * 0.9) * 0.8 + s.heel * this.r * Math.abs(this.u) / 4 - this.roll) * kr;
    // spray at the bow: planing speed, and the bow slamming down into a crest
    const slam = Math.max(0, -(this.pitch - pitch0) / dt - (this.heave - heave0) / dt * 2);
    this.spray = Math.min(1, (s.planing ? 0.6 * this.planing : 0.25 * Math.max(0, Fh - 0.8)) * Math.min(1, Math.abs(this.u) / 6) + slam * 0.8 * Math.min(1, Math.abs(this.u) / 3));
    this.wake = Math.min(1, Math.abs(this.u) / 4);
  }
}

// ---- speed zones off the island: 3 kn in the bathing strip off the beaches, 5 kn within 300 m of the coast, 10 kn
// beyond (the marine park). Coarse 20 m cells, computed on first use. ----
export function seaZones(isl) {
  const CELL = 20, cache = new Map(), out = { zone: 'land', kn: 0 }, strip = pv('bathing_strip_m'), band = pv('coast_band_m');
  // is the nearest shore a beach? walk toward the island's middle to the waterline and ask the ground there
  const beachAt = (x, z) => {
    const L = Math.hypot(x, z) || 1, ux = -x / L, uz = -z / L;
    for (let d = 0; d < strip + 40; d += 4) { const px = x + ux * d, pz = z + uz * d; if (isl.height(px, pz) > 0.2) return isl.groundSurface(px + ux * 6, pz + uz * 6) === 'sand' || isl.groundSurface(px, pz) === 'sand'; }
    return false;
  };
  const cell = (i, j) => {
    const k = i * 100003 + j; let v = cache.get(k); if (v !== undefined) return v;
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, cd = isl.coastDist(x, z);
    v = cd > 0 && isl.height(x, z) > 0 ? 0 : -cd < strip && beachAt(x, z) ? 1 : -cd < band ? 2 : 3;
    cache.set(k, v); return v;
  };
  const Z = [['land', 0], ['bathing', pv('bathing_kn')], ['coast', pv('coast_kn')], ['park', pv('park_kn')]];
  return { at(x, z) { const v = cell(Math.floor(x / CELL), Math.floor(z / CELL)); out.zone = Z[v][0]; out.kn = Z[v][1]; return out; } };
}
