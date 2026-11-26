// Street lighting (research addendum, "Night street lighting"): where the lamps stand and how bright their pools
// are. Pure module (Node and browser).
//   const lamps = placeLamps(isl, blocked)  ->  [{ x, y, z, h, lux, wall, yaw, fx, fz }]
//     y ground height, h mounting height, lux the class's average maintained illuminance, wall a bracket on a facade,
//     yaw the way the fitting faces, (fx, fz) the middle of its pool of light on the street
//   lampLevel(minutes)  the share of full output at that local time (Campania's late-night dimming)
// Pole-top lanterns on the harbour front (class P1) and the main streets (P2), wall-bracket lanterns in the lanes (P4,
// "historic lanes usually end up in the 3-10 lux band"), spaced at the Lombardy minimum of 3.7 x mounting height;
// unlit outside the settlements. Procida's own waterfront uses pole-top LED lanterns and its new quay wall brackets.
import { register, S, C, pv } from '../params.js';

register({
  en13201: { t: 'EN 13201-2:2015 performance classes, as reproduced by Performance in Lighting: pedestrian classes P1 15 lux to P6 2 lux average maintained illuminance', u: 'https://www.performanceinlighting.com/be/en/en-13201-2-2015' },
  campania_lr12: { t: 'Campania regional law 12/2002 on light pollution: no upward light; flux cut by at least 30 % after 23:00, after 24:00 in summer time; no "forest" of poles in historic centres', u: 'https://www.campocatinobservatory.org/public/inquinamento/lcampania.pdf' },
  lombardy_light: { t: 'Lombardy implementing regulation, July 2024: LED colour temperature at most 3000 K; spacing at least 3.7 x mounting height', u: 'https://anci.lombardia.it/documenti/20355-REGOLAMENTO%20L.R.31_2015%20lug%202024.pdf' },
  procida_corricella: { t: 'Comune di Procida, landscape report for the Marina Corricella works: pole-top LED lanterns (84 W) on the waterfront, wall-bracket luminaires on the new quay', u: 'https://va.mite.gov.it/File/Documento/458159' },
}, {
  lux_p: S([15, 10, 7.5, 5, 3, 2], 'lux', 'en13201', 'average maintained illuminance, classes P1 to P6'),
  lamp_cct: S(3000, 'K', 'lombardy_light', 'LED colour temperature cap; the Italian norm (Venice converted 7,000 lanterns to 3000 K in 2013)'),
  lamp_spacing_ratio: S(3.7, '', 'lombardy_light', 'spacing at least 3.7 x mounting height'),
  lamp_dim: S(0.3, '', 'campania_lr12', 'flux cut late at night'),
  lamp_dim_after: S(24, 'h', 'campania_lr12', 'local time the cut starts in summer time'),
  pole_h: C(5, 'm', 'procida_corricella', 'ESTIMATE: pole-top lanterns on the waterfront and main streets', [4, 6]),
  bracket_h: C(4, 'm', 'procida_corricella', 'ESTIMATE: wall brackets above the ground floor in the lanes', [3.5, 4.5]),
});

export function placeLamps(isl, blocked) {
  const lamps = [], zones = isl.spec.zones || [], P = pv('lux_p');
  const zoneW = (x, z) => { let w = 0; for (const Z of zones) { const d = Math.hypot(x - Z.x, z - Z.z); w = Math.max(w, d < Z.r * 0.75 ? 1 : d < Z.r ? 1 - (d - Z.r * 0.75) / (Z.r * 0.25) : 0); } return w; };
  const onDisc = (x, z) => isl.junctions.some((J) => Math.hypot(x - J.x, z - J.z) < J.r + 0.5);
  // where streets meet, a lamp already standing nearby serves both (Campania's rule against a 'forest' of fittings)
  const crowded = (x, z, h) => lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 0.5 * pv('lamp_spacing_ratio') * Math.max(h, l.h));
  for (const r of isl.roads) {
    const lane = !!r.lane, h = lane ? pv('bracket_h') : pv('pole_h'), step = h * pv('lamp_spacing_ratio') * 1.05;
    const harbour = r.id === 'via_marina';
    let side = 1, s = step / 2;
    while (s < r.length) {
      const k = r.pts.findIndex((p) => p.s >= s); if (k < 1) break;
      const p = r.pts[k], q = r.pts[k - 1], L = Math.hypot(p.x - q.x, p.z - q.z) || 1, tx = (p.x - q.x) / L, tz = (p.z - q.z) / L, nx = -tz, nz = tx;   // (nx, nz): right of the direction of travel
      s += step;
      if (zoneW(p.x, p.z) < 0.3) continue;
      if (lane) {
        // a bracket on the nearest facade within 5 m, alternating sides; lanes with no wall there stay dark at that spot
        side = -side; let wall = null;
        for (let d = r.width / 2 + 0.3; d < r.width / 2 + 5; d += 0.25) { const x = p.x + nx * side * d, z = p.z + nz * side * d; if (blocked(x, z, 0)) { wall = { x: x - nx * side * 0.35, z: z - nz * side * 0.35 }; break; } }
        if (!wall || onDisc(wall.x, wall.z) || crowded(wall.x, wall.z, h)) continue;
        const fx = wall.x - nx * side * 1.6, fz = wall.z - nz * side * 1.6;
        lamps.push({ x: wall.x, y: isl.height(wall.x, wall.z), z: wall.z, h, lux: P[3], wall: true, yaw: Math.atan2(-nx * side, -nz * side), fx, fz });
      } else {
        // poles on one side: the sea side on the harbour front (the promenade), the right-hand side elsewhere
        const off = r.width / 2 + 0.6, sd = harbour ? -1 : 1, x = p.x + nx * sd * off, z = p.z + nz * sd * off;
        if (onDisc(x, z) || blocked(x, z, 0.3) || isl.natural(x, z) < 0.5 || crowded(x, z, h)) continue;
        lamps.push({ x, y: isl.height(x, z), z, h, lux: harbour ? P[0] : P[1], wall: false, yaw: Math.atan2(-nx * sd, -nz * sd), fx: x - nx * sd * 2.2, fz: z - nz * sd * 2.2 });
      }
    }
  }
  return lamps;
}

// share of full output: dimmed by the regional cut from the start hour until 06:00
export function lampLevel(minutes) {
  const h = (((minutes / 60) % 24) + 24) % 24, start = pv('lamp_dim_after') % 24;
  return h >= start && h < 6 ? 1 - pv('lamp_dim') : 1;
}
