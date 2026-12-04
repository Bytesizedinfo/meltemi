// Tyre forces. Pure functions.
// Lateral: Magic Formula with load-dependent coefficients (Stanford ME 106/227), slip angle in degrees, Fz in kN.
// Longitudinal: constant-coefficient Magic Formula (Edy's Projects), dry 10/1.9/1/0.97, slip as a fraction,
// with the same relative load sensitivity as the lateral curve. Combined slip by friction-ellipse scaling.
// Surface grip scales the peak relative to dry tarmac; the weather's wet grip (GRIP) scales the surface's.
import { pv } from '../params.js';

const DEG = 180 / Math.PI;

// The weather's wet grip: per ground surface, the share of the dry peak the tyres have now (js/sim/weather.js
// gripTable; js/game/systems/weather.js keeps it up to date). Every car's tyres read it (vehicle.js); 1 = dry.
export const GRIP = { asphalt: 1, asphalt_wet: 1, cobble: 1, earth: 1, grass: 1, sand: 1 };
export const surfaceGrip = (surface) => { const g = GRIP[surface]; return g === undefined ? 1 : g; };
const MU_REF = 0.891;                 // lateral peak of the Stanford tyre at its 4 kN reference load (dry tarmac)

// Lateral force (N) for slip angle alpha (radians) at load Fz (N). Positive alpha gives positive force.
export function lateral(alpha, Fz, muScale = 1) {
  if (Fz <= 0) return 0;
  const fz = Math.min(Fz, 9000) / 1000;                     // kN, clamped to the fitted range
  const Cc = 1.30, D = (-30.0 * fz * fz + 1011 * fz) * muScale, BCD = 1078 * Math.sin(1.82 * Math.atan(0.3 * fz)), E = -0.354 * fz + 0.707;
  const B = BCD / (Cc * D / muScale), a = alpha * DEG, Ba = B * a;
  return D * Math.sin(Cc * Math.atan(Ba - E * (Ba - Math.atan(Ba))));
}

// Longitudinal force (N) for slip ratio kappa at load Fz (N).
export function longitudinal(kappa, Fz, muScale = 1) {
  if (Fz <= 0) return 0;
  const fz = Math.min(Fz, 9000) / 1000;
  const D = (1.0 - 0.030 * (fz - 4)) * muScale;              // relative load sensitivity, -0.030 per kN (research report)
  const B = 10, Cc = 1.9, E = 0.97, Bk = B * kappa;
  return Fz * D * Math.sin(Cc * Math.atan(Bk - E * (Bk - Math.atan(Bk))));
}

// Peak lateral friction coefficient at load Fz (for tests and driver aids).
export function lateralPeakMu(Fz, muScale = 1) { const fz = Fz / 1000; return ((-30.0 * fz * fz + 1011 * fz) * muScale) / Fz; }

// Combined forces: scale both components down onto the friction ellipse defined by each pure peak.
// Grip comes from the surface table: the longitudinal peak equals the surface's friction coefficient at the 4 kN
// reference load (Edy's dry set is normalised to 1); the Stanford lateral curve is for dry tarmac and scales by the
// surface's ratio to dry tarmac. gx, gy: the vehicle's own tyres against that reference (longitudinal, lateral),
// fitted to each car's measured stopping distance and cornering.
export function combined(kappa, alpha, Fz, surfaceMu, gx = 1, gy = 1) {
  const sx = surfaceMu * gx, sy = surfaceMu / pv('mu_asphalt_dry') * gy;
  let fx = longitudinal(kappa, Fz, sx), fy = lateral(alpha, Fz, sy);
  const fxMax = Fz * (1.0 - 0.030 * (Fz / 1000 - 4)) * sx, fyMax = lateralPeakMu(Fz, sy) * Fz;
  const e = (fx / fxMax) ** 2 + (fy / fyMax) ** 2;
  if (e > 1) { const k = 1 / Math.sqrt(e); fx *= k; fy *= k; }
  return { fx, fy };
}

// First-order slip relaxation (Bernard & Clover, SAE 950311), integrated implicitly so it is stable at any step:
//   d(kappa)/dt = ((omega R - vx) - |vx| kappa) / L       d(tan alpha)/dt = (-vy - |vx| tan alpha) / L
// At speed this settles to the usual slip definitions; near standstill it becomes a spring on the contact-patch
// displacement, which is what holds a braked car on a slope (no creep). The low-speed oscillation of that spring
// is damped separately (lowSpeedDamping). Deviation: the research suggested also capping the time constant at
// 0.15 s; doing so makes grip leak away at standstill, so it is not applied.
export function relax(state, omegaR, vx, vy, dt) {
  const L = pv('tyre_relax_len'), k = dt * Math.abs(vx) / L;
  state.kappa = Math.max(-1.5, Math.min(1.5, (state.kappa + dt * (omegaR - vx) / L) / (1 + k)));
  state.tanAlpha = Math.max(-1.5, Math.min(1.5, (state.tanAlpha + dt * (-vy) / L) / (1 + k)));
  return state;
}

// Critical damping of the standstill tyre spring, faded out by the given speed. Returns the damping coefficient
// (N s/m) for one tyre carrying Fz; the caller multiplies by the contact-patch velocity.
export function lowSpeedDamping(Fz, surfaceMu, speed, fadeSpeed = 2) {
  const w = Math.max(0, 1 - speed / fadeSpeed); if (w === 0 || Fz <= 0) return 0;
  const stiff = 19 * Fz * (surfaceMu / pv('mu_asphalt_dry')) / pv('tyre_relax_len');   // slip stiffness B C D Fz over L
  return w * 2 * Math.sqrt(stiff * Fz / 9.80665);
}
