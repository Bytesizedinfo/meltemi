// Car following and gap acceptance for the traffic. Pure module.
// Car following is the Intelligent Driver Model (Treiber, Hennecke and Helbing 2000) with the city-traffic parameters
// of Treiber and Kesting's Traffic Flow Dynamics (Table 11.2 as corrected in the authors' errata); the maximum
// acceleration is tuned inside the realistic range so that a standing queue discharges at the HCM saturation headway.
// Gap acceptance at junctions uses the HCM base critical headways, shortened for Italian drivers (an estimate).
//   idmAccel(v, v0, gap, dv)     acceleration (m/s2): v own speed, v0 desired speed, gap to the leader's rear (m,
//                                Infinity on a free road), dv = v - v_leader
//   idmGap(v, dv)                the desired gap s*(v, dv) (m)
//   idmEquilibriumGap(v, v0)     the steady-state gap at speed v behind a leader at the same speed (m)
//   criticalGap(move)            seconds a yielding driver needs: move 'right' | 'through' | 'left' | 'majorLeft'
//   BRAKE_MAX                    the hardest braking the traffic uses (m/s2): a measured emergency stop
import { register, S, C, pv } from '../params.js';
import '../vehicle/specs.js';   // registers panda_brake_100

register({
  thh2000: { t: 'Treiber, Hennecke and Helbing (2000), Congested traffic states in empirical observations and microscopic simulations, Phys. Rev. E 62, 1805: the Intelligent Driver Model', u: 'https://arxiv.org/abs/cond-mat/0002177' },
  tk_tfd: { t: 'Treiber and Kesting, Traffic Flow Dynamics (2013), Table 11.2 as corrected in the authors\' errata: IDM city traffic, cars: v0 54 km/h, T 1.0 s, s0 2 m, delta 4, a 1.5 m/s2, b 2.0 m/s2', u: 'https://www.traffic-flow-dynamics.org/res/ErrataTrafficFlowDynamics_FirstEdition.pdf' },
  tsim_idm: { t: 'traffic-simulation.de, IDM parameters: realistic time gaps 0.8 to 2 s, accelerations 0.8 to 2.5 m/s2, decelerations about 2 m/s2', u: 'https://traffic-simulation.de/info/info_IDM.html' },
  fhwa_stm: { t: 'FHWA Traffic Signal Timing Manual (FHWA-HOP-08-024), ch. 3: ideal saturation flow 1,900 passenger cars per hour per lane (HCM 2000); start-up lost time about 2 s', u: 'https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter3.htm' },
  hcm_twsc: { t: 'HCM 2010 two-way stop control base critical headways (fewer than 4 major lanes): major left 4.1 s, minor right 6.2 s, minor through 6.5 s, minor left 7.1 s (as reproduced in the PTV Visum manual)', u: 'https://cgi.ptvgroup.com/vision-help/VISUM_2024_ENG/Content/1_Benutzermodell%20IV/1_5_Vorfahrtsgeregelte%20Knoten.htm' },
  tuscany_gaps: { t: 'Gazzarri, Martello, Pratelli and Souleyrette (2012): critical headways at seven Tuscan roundabouts significantly below international reference values (numbers not retrieved)', u: 'https://uknowledge.uky.edu/ce_facpub/3' },
}, {
  idm_T: S(1.0, 's', 'tk_tfd', 'desired time gap, city traffic'),
  idm_s0: S(2.0, 'm', 'tk_tfd', 'gap kept at a standstill'),
  idm_delta: S(4, '', 'tk_tfd', 'acceleration exponent'),
  idm_b: S(2.0, 'm/s2', 'tk_tfd', 'comfortable deceleration, city traffic'),
  idm_a: C(2.0, 'm/s2', 'tsim_idm', 'maximum acceleration, tuned so ten cars leave a stop line at the HCM saturation headway (the city value is 1.5; realistic 0.8 to 2.5)', [0.8, 2.5]),
  hcm_sat_flow: S(1900, 'veh/h/lane', 'fhwa_stm', 'ideal saturation flow (HCM 2000)'),
  hcm_startup_lost: S(2.0, 's', 'fhwa_stm', 'start-up lost time of a queue'),
  gap_major_left: S(4.1, 's', 'hcm_twsc', 'left turn from the major road across oncoming traffic'),
  gap_minor_right: S(6.2, 's', 'hcm_twsc', 'right turn from the minor road'),
  gap_minor_through: S(6.5, 's', 'hcm_twsc', 'straight across from the minor road'),
  gap_minor_left: S(7.1, 's', 'hcm_twsc', 'left turn from the minor road'),
  gap_it_factor: C(0.8, '', 'tuscany_gaps', 'ESTIMATE: Italian drivers accept shorter critical headways than the US reference values; the size of the cut is not measured', [0.6, 1.0]),
});

// emergency braking: the supermini's measured stop from 100 km/h (js/sim/vehicle/specs.js)
export const BRAKE_MAX = (100 / 3.6) ** 2 / (2 * pv('panda_brake_100'));

let A = 0, B = 0, T = 0, S0 = 0, D = 4, SQ = 0;
const load = () => { A = pv('idm_a'); B = pv('idm_b'); T = pv('idm_T'); S0 = pv('idm_s0'); D = pv('idm_delta'); SQ = 2 * Math.sqrt(A * B); };
load();

export function idmGap(v, dv) { return S0 + Math.max(0, v * T + (v * dv) / SQ); }

export function idmAccel(v, v0, gap, dv) {
  const r = v / Math.max(v0, 0.1);
  let acc = A * (1 - (D === 4 ? r * r * r * r : Math.pow(r, D)));
  if (gap < 1e6) { const s = idmGap(v, dv) / Math.max(gap, 0.05); acc -= A * s * s; }
  return acc < -BRAKE_MAX ? -BRAKE_MAX : acc;
}

// steady state (dv = 0, dv/dt = 0): s_e = s*(v, 0) / sqrt(1 - (v/v0)^delta)
export function idmEquilibriumGap(v, v0) { return (S0 + v * T) / Math.sqrt(1 - Math.pow(v / v0, D)); }

export function criticalGap(move) {
  const g = move === 'majorLeft' ? pv('gap_major_left') : move === 'right' ? pv('gap_minor_right') : move === 'left' ? pv('gap_minor_left') : pv('gap_minor_through');
  return g * pv('gap_it_factor');
}
export const idmParams = () => ({ a: A, b: B, T, s0: S0, delta: D });
