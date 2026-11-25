// Every number the simulation uses, with where it came from.
// kind: 'sourced'    - taken from (or computed directly from) the cited source
//       'calibrated' - chosen by us inside a declared range, or tuned so a sourced behaviour comes out
//       'constant'   - physical constant or standard property
// Pure module: no DOM, no three.js, no Rapier (runs under Node for tests).
// Rule: a sourced or calibrated number must be read through pv() and covered by at least one test
// (tests list the ids they assert in `covers`). The registry tests enforce this.

export const SRC = {
  nist_g: { t: 'NIST - standard acceleration of gravity', u: 'https://physics.nist.gov/cgi-bin/cuu/Value?gn' },
  icao_air: { t: 'ICAO standard atmosphere - sea-level air density 1.225 kg/m3', u: 'https://www.engineeringtoolbox.com/standard-atmosphere-d_604.html' },
};

const mk = (kind) => (v, unit, src, note = '', range = null) => ({ v, unit, kind, src, note, range });
export const S = mk('sourced');
export const C = mk('calibrated');
export const K = mk('constant');

export const P = {
  g: K(9.80665, 'm/s2', 'nist_g', 'standard gravity'),
  rho_air: K(1.225, 'kg/m3', 'icao_air', 'sea-level air density at 15 C'),
};

export function pv(id) {
  const p = P[id];
  if (!p) throw new Error('unknown param ' + id);
  return p.v;
}

// Add a group of parameters and sources from another sim module (keeps each domain's numbers next to its model).
export function register(sources, params) {
  for (const [k, v] of Object.entries(sources)) { if (SRC[k]) throw new Error('duplicate source ' + k); SRC[k] = v; }
  for (const [k, v] of Object.entries(params)) { if (P[k]) throw new Error('duplicate param ' + k); P[k] = v; }
}
