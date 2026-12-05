// Light after dark and in the low sun. Pure module (Node and browser).
// Street lamps: a lantern's luminous intensity by the angle from straight down (stronger toward the sides, as street
// optics spread their light along the street; nothing above the horizontal, Campania's rule), and the nadir intensity
// that gives an EN 13201 class its average on a straight street at the Lombardy spacing. Shopfronts: an open shop,
// restaurant or bar is a lit interior seen through its opening (EN 12464-1 interior levels), lit by the hours of its
// kind. The sun: the NOAA elevation's air mass through a Rayleigh and aerosol atmosphere (Naples AERONET climatology)
// gives the colour of the direct light at golden hour.
// Sources are { x, y, z, I, kind, frac, nx, nz }: kind 0 pole lantern, 1 wall-bracket lantern, 2 shop, 3 restaurant,
// 4 bar; I the nadir intensity (lanterns) or the intensity normal to the opening (cd); (nx, nz) an opening's outward
// facing; frac in [0, 1) orders openings of a kind for closing (an opening is lit while frac < openShare); h a lantern's
// height above the ground it lights. A lantern's light also comes back up from the paving it lights (its downward flux
// times the paving's reflectance, as a Lambert emitter at the ground under it, spread over a disc of its height): the
// only light the upper floors get, since the lanterns send none above the horizontal.
//   lanternShape(c)                          intensity relative to the nadir value, c = cos(angle from straight down)
//   SHAPE_MAX, FLUX_K                        its largest value; downward flux (lm) per cd of nadir intensity
//   sourceE(s, px, py, pz, nx, ny, nz, win)  illuminance (lux) on a surface at p facing n (the shader's lamp term)
//   reach2(s)                                squared distance beyond which a source adds less than lamp_e_cut
//   streetField(I, h, spacing, width, off)   { avg, min, below }: horizontal lux on the field between two lamps
//   lampIntensity(lux, h, spacing, width, off)  nadir intensity (cd) giving a class's maintained average
//   openingIntensity(kind, area)             cd normal to a lit opening of `area` m2
//   openingGlow(Y)                           the luminance (scene units) an opening is drawn with after the eye's local adaptation
//   kindOf(u)                                { kind, frac } from a uniform number, in OSM's mix of shops, restaurants, bars
//   openShare(kind, minutes, cal?)           share of that kind lit at a local time; with a calendar ({ y, m, d }) the
//                                            week's hours by class (below), else every day as a summer weekday
//   hoursClass(kind, frac), hoursOffset(kind, cls, frac)  an opening's class (2: 0 supermarket, 1 small shop; 3: 1 the
//                                            restaurants that alternate off-season) and its minutes early (-) or late (+)
//   dayCode(y, m, d), dayWindows(kind, cls, code, out) -> n  the day's kind and the hours a class keeps [a, b, ...]
//   airMass(elevation), sunColour(elevation) Kasten-Young air mass; linear RGB of the direct sun relative to its colour
//                                            at sun_ref_el (the approved midday look), largest channel 1
import { register, S, C, pv } from '../params.js';
import './lamps.js';               // registers the EN 13201, Campania and Lombardy sources and the lamp classes
import '../peds/schedule.js';      // registers italia_hours (opening hours in Italy)
import '../sun.js';                 // registers noaa_solar
import { addDays, dayOfWeek, dayOfYear } from '../calendar.js';

register({
  en12464_tables: { t: 'EN 12464-1:2011 lighting of indoor work places, table as reproduced (Scribd copy): sales areas 300 lx, self-service restaurants 200 lx maintained illuminance; dining rooms are given no value', u: 'https://www.scribd.com/document/629666985/uniformity' },
  overpass_shops: { t: 'OpenStreetMap via Overpass (research report 2): Procida has 43 shops, 30 restaurants, 8 cafes and 7 bars tagged (incomplete)', u: 'https://overpass-api.de/api/interpreter' },
  kasten_young1989: { t: 'Kasten & Young (1989), Revised optical air mass tables and approximation formula, Applied Optics 28(22): 4735-4738: m = 1 / (sin h + 0.50572 (h + 6.07995)^-1.6364)', u: 'https://doi.org/10.1364/AO.28.004735' },
  hansen_travis1974: { t: 'Hansen & Travis (1974), Light scattering in planetary atmospheres, Space Science Reviews 16: 527-610: Rayleigh optical depth of the Earth\'s atmosphere 0.008569 L^-4 (1 + 0.0113 L^-2 + 0.00013 L^-4), L in micrometres', u: 'https://doi.org/10.1007/BF00168069' },
  damiano2022: { t: 'Damiano, Sannino, Amoruso & Boselli (2022), Aerosol characterization with long-term AERONET sun-photometer measurements in the Naples Mediterranean area, Atmosphere 13(12): 2078: modal AOD at 440 nm 0.16, Angstrom exponent 1.26, AOD higher in spring and summer (Saharan dust, fires)', u: 'https://www.mdpi.com/2073-4433/13/12/2078' },
  promoqui_crai: { t: 'Promoqui listing (research report 2): a supermarket on Procida open 08:00-20:30 Monday to Saturday with no break', u: 'https://www.promoqui.it/procida/negozi/crai' },
  napolike_winter: { t: 'Napolike, Procida in autumn and winter (research report 2): off-season hours shrink and some restaurants close or open on alternate days', u: 'https://www.napolike.it/procida-autunno-inverno' },
  cie1931_rgb: { t: 'CIE 1931 RGB colour-matching primaries at 700, 546.1 and 435.8 nm', u: 'https://en.wikipedia.org/wiki/CIE_1931_color_space' },
}, {
  // ---- lanterns ----
  lantern_side: C(1.5, '', 'en13201', 'ESTIMATE: how much stronger a lantern shines toward the sides than straight down, as 1 + k (1 - cos) (street optics peak near 60-70 deg to even out the pools between lamps)', [0.8, 3]),
  lantern_cut: C(72, 'deg', 'campania_lr12', 'ESTIMATE: angle from straight down where the output starts to fall; it fades to nothing at 92 deg, which leaves about 3 % of the peak at 90 deg, near Campania\'s cap for ornamental lanterns (10 cd/klm at 90 deg, none above)', [65, 80]),
  lamp_mf: C(0.85, '', 'en13201', 'ESTIMATE: maintenance factor: the classes are maintained values, so a clean LED lantern gives the class average divided by this', [0.7, 1]),
  lux_min_p: S([3, 2, 1.5, 1, 0.6, 0.4], 'lux', 'en13201', 'minimum maintained illuminance, classes P1 to P6'),
  footway_w: C(1.5, 'm', 'en13201', 'ESTIMATE: footway width counted into a main street\'s lit field on each side (lanes have none)', [0.8, 2.5]),
  prom_field_w: C(10, 'm', 'en13201', 'ESTIMATE: lit field across the harbour promenade for the lanterns the set dressing stands on it', [6, 14]),
  deck_field_w: C(6, 'm', 'en13201', 'ESTIMATE: lit field across a jetty or mole deck', [4, 10]),
  ground_rho: C(0.2, '', 'en13201', 'ESTIMATE: reflectance of the paving and asphalt round a lamp (light stone paving about 0.3, asphalt about 0.1): the light it sends back up onto the facades', [0.08, 0.35]),
  lamp_e_cut: C(0.5, 'lux', 'en13201', 'ESTIMATE: a source adds nothing below this illuminance (a quarter of the P1-P2 minimum; it bounds how far the lamp map looks)', [0.2, 1]),
  night_k: C(0.16, '', 'en13201', 'ESTIMATE: scene light units per lux after dark (the eye adapted to lit streets): set so a P1 promenade reads as warm and bright as the approved look target while the dark sky and sea stay dark', [0.05, 0.3]),
  // ---- shopfronts ----
  shop_lux: S([300, 200, 200], 'lux', 'en12464_tables', 'interior illuminance: shop sales areas; self-service restaurants (no value for dining rooms), used for restaurants and bars'),
  interior_rho: C(0.5, '', 'en12464_tables', 'ESTIMATE: mean reflectance of a lit interior seen through its opening (walls, goods, floor)', [0.3, 0.7]),
  shop_glow_max: C(0.8, '', 'en12464_tables', 'ESTIMATE: tone mapping of a lit opening seen from the dark street: its luminance (scene units) rolls off toward this, as the eye adapts locally to a small bright area, so an interior reads warm and legible instead of clipped white (the light it spills is not reduced)', [0.5, 4]),
  shop_kinds: S([43, 30, 15], 'count', 'overpass_shops', 'shops; restaurants; cafes and bars (8 + 7) tagged on Procida: the mix of ground-floor openings'),
  shop_close_summer: C(22.5, 'h', 'italia_hours', 'ESTIMATE: in high season shops in tourist places keep longer evening hours than the 20:00 of the Procida listing (shop_hours); no summer listing was found', [20, 24]),
  restaurant_hours: S([[12.5, 14.5], [19.5, 23]], 'h', 'italia_hours', 'restaurants serve lunch about 12:30-14:30 and dinner about 19:30-23:00'),
  bar_open: S(7, 'h', 'italia_hours', 'bars serve breakfast from 07:00'),
  bar_close: C(25, 'h', 'campania_lr12', 'ESTIMATE: summer bars close after midnight (25 = 01:00); Campania keeps signs on past 24:00 for businesses open later', [24, 26]),
  close_spread: C(0.75, 'h', 'italia_hours', 'ESTIMATE: openings of one kind open and close over this long around the nominal hour (last guests, staggered owners)', [0.25, 1.5]),
  // the week's hours by class (openShare with a calendar; js/sim/economy/shops.js)
  shop_types: S([7, 5, 5, 4, 22], 'count', 'overpass_shops', 'supermarkets, convenience shops, clothes shops, bakeries and other shops among the 43 tagged'),
  super_hours: S([8, 20.5], 'h', 'promoqui_crai', 'a supermarket: 08:00-20:30 Monday to Saturday, no lunch break'),
  shop_sat_hours: S([[9, 13]], 'h', 'trova_aperto', 'small shops on Saturday: the morning only (the listing gives Saturday 09:00-13:00)'),
  season_from: C(6, 'month', 'italia_hours', 'ESTIMATE: the high season of longer shop evenings (shop_close_summer) starts in June (the crowd\'s summer, June to September)', [5, 7]),
  season_to: C(9, 'month', 'italia_hours', 'ESTIMATE: and ends with September', [8, 10]),
  offseason_from: C(10, 'month', 'napolike_winter', 'ESTIMATE: the off-season of the restaurants that alternate days is autumn and winter, from October', [10, 11]),
  offseason_to: C(3, 'month', 'napolike_winter', 'ESTIMATE: to March', [2, 4]),
  rest_alt_share: C(0.3, '', 'napolike_winter', 'ESTIMATE: share of restaurants that open only on alternate days off-season ("some"; they keep the even days of the year shut)', [0.1, 0.5]),
  hours_step: C(5, 'min', 'italia_hours', 'ESTIMATE: an opening\'s own times within close_spread fall on whole steps of this (owners keep round times)', [1, 15]),
  // ---- the low sun ----
  rayleigh_tau: S([0.008569, 0.0113, 0.00013], '', 'hansen_travis1974', 'Rayleigh optical depth fit, wavelength in micrometres'),
  air_mass_ky: S([0.50572, 6.07995, 1.6364], '', 'kasten_young1989', 'air mass approximation coefficients'),
  aod440: C(0.2, '', 'damiano2022', 'ESTIMATE for a July evening: aerosol optical depth at 440 nm (modal 0.16 at Naples, higher in summer)', [0.12, 0.35]),
  angstrom: S(1.26, '', 'damiano2022', 'Angstrom exponent (modal value at Naples)'),
  rgb_lambda: S([0.7, 0.5461, 0.4358], 'um', 'cie1931_rgb', 'wavelengths standing for the red, green and blue channels'),
  sun_ref_el: C(55, 'deg', 'noaa_solar', 'ESTIMATE: sun elevation of the approved midday look, whose sun colour the transmittance is taken relative to (July noon at the island is 72 deg)', [40, 72]),
});

const RAD = Math.PI / 180, clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function lanternShape(c) {
  const c0 = Math.cos(92 * RAD), c1 = Math.cos(pv('lantern_cut') * RAD), t = clamp01((c - c0) / (c1 - c0));
  return (1 + pv('lantern_side') * (1 - c)) * t * t * (3 - 2 * t);
}
export const SHAPE_MAX = (() => { let m = 0; for (let i = 0; i <= 2000; i++) m = Math.max(m, lanternShape(-0.1 + 1.1 * i / 2000)); return m; })();
export const FLUX_K = (() => { let f = 0; const n = 4000; for (let i = 0; i < n; i++) f += lanternShape((i + 0.5) / n) / n; return 2 * Math.PI * f; })();
export const NEAR2 = 0.25;   // m2: a lantern or opening is half a metre across, so nothing is lit as if from a point closer than that

export const reach2 = (s) => (s.I * (s.kind < 2 ? SHAPE_MAX : 1)) / pv('lamp_e_cut');

// illuminance (lux) at (px, py, pz) on a surface facing (nx, ny, nz), before the time of day (lamp level, opening hours)
export function sourceE(s, px, py, pz, nx, ny, nz, win = true) {
  const dx = s.x - px, dy = s.y - py, dz = s.z - pz, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1e-6, lx = dx / d, ly = dy / d, lz = dz / d, r2 = d2 + NEAR2;
  const I = s.kind < 2 ? s.I * lanternShape(ly) : s.I * Math.max(-(lx * s.nx + lz * s.nz), 0);
  let E = I * Math.max(lx * nx + ly * ny + lz * nz, 0) / r2;
  if (s.kind < 2 && s.h > 0) {   // the lit ground's glow
    const gx = s.x - px, gy = s.y - s.h + 0.3 - py, gz = s.z - pz, g2 = gx * gx + gy * gy + gz * gz, g = Math.sqrt(g2) || 1e-6;
    E += s.I * pv('ground_rho') * FLUX_K / Math.PI * Math.max(-gy / g, 0) * Math.max((gx * nx + gy * ny + gz * nz) / g, 0) / (g2 + s.h * s.h);
  }
  if (win) { const q = r2 / reach2(s), f = clamp01(1 - q * q); E *= f * f; }
  return E;
}

// Horizontal illuminance on the field of a straight street between two lamps of a row (spacing apart, mounting height
// h, `off` metres in from the field's near edge, field `width` across), with the neighbours on both sides: the EN 13201
// calculation field. Grid of half-metre cells.
export function streetField(I, h, spacing, width, off = 0, win = false) {
  const row = []; for (let k = -3; k <= 4; k++) row.push({ x: k * spacing, y: h, z: off, I, kind: 0, frac: 0, nx: 0, nz: 0 });
  let sum = 0, n = 0, min = Infinity;
  for (let x = 0.25; x < spacing; x += 0.5) for (let z = 0.25; z < width; z += 0.5) {
    let E = 0; for (const s of row) E += sourceE(s, x, 0, z, 0, 1, 0, win);
    sum += E; n++; if (E < min) min = E;
  }
  let below = 0; for (const s of row) below += sourceE(s, 0, 0, off, 0, 1, 0, win);
  return { avg: sum / n, min, below };
}
export const lampIntensity = (lux, h, spacing, width, off = 0) => lux / pv('lamp_mf') / streetField(1, h, spacing, width, off).avg;
export const fieldWidth = (roadWidth, lane) => roadWidth + (lane ? 0 : 2 * pv('footway_w'));

// a lit opening seen from outside: luminance rho E / pi times its area, a cosine (Lambert) emitter
// what the eye makes of a lit opening's luminance Y (scene units): rolled off toward shop_glow_max (as the shader)
export const openingGlow = (Y) => Y / (1 + Y / pv('shop_glow_max'));
export const openingIntensity = (kind, area) => (pv('interior_rho') * pv('shop_lux')[kind - 2] / Math.PI) * area;

export function kindOf(u) {
  const K = pv('shop_kinds'), tot = K[0] + K[1] + K[2]; let a = 0;
  for (let k = 0; k < 3; k++) { const s = K[k] / tot; if (u < a + s || k === 2) return { kind: 2 + k, frac: Math.min(0.999, Math.max(0, (u - a) / s)) }; a += s; }
}
const hoursOf = (kind) => kind === 2 ? [[pv('shop_hours')[0][0], pv('shop_hours')[0][1]], [pv('shop_hours')[1][0], pv('shop_close_summer')]] : kind === 3 ? pv('restaurant_hours') : [[pv('bar_open'), pv('bar_close')]];
export function openShare(kind, minutes, cal) {
  if (cal) return shareOn(kind, minutes, cal);
  const L = pv('close_spread'), h0 = (((minutes / 60) % 24) + 24) % 24; let s = 0;
  for (const [a, b] of hoursOf(kind)) for (const h of [h0, h0 + 24]) s += clamp01((h - (a - L / 2)) / L) * (1 - clamp01((h - b) / L));
  return Math.min(1, s);
}

// ---- the week's hours by class ----
// Kind 2: the lowest shop_types[0] / 43 of the frac order are supermarkets (super_hours, no break), the rest small
// shops (shop_hours with the lunch closure; Saturday the morning only); no shop opens on Sunday; in the high season the
// evenings close later (small shops at shop_close_summer, supermarkets as much later). Kind 3: restaurant_hours every
// day, but off-season the top rest_alt_share of the frac order stay shut on even days of the year. Kind 4: bar hours.
// Restaurants and bars count their closing from half a spread after the hour (the last guests leave over it).
// An opening opens and closes hoursOffset minutes from the nominal hour: its frac's place in its class (kind 2) or kind
// (3, 4) spread over close_spread, in hours_step steps, the lower frac earlier to open and later to close. A class's
// spread stays inside the gap to the hours of the class below it, so at any minute the openings open are exactly those
// with frac below openShare (tests_shops.js shops_lit_is_open checks it shop by shop over 24 hours).
const BANDS = { 2: [[0, 0, 0], [0, 1, 0]], 3: [[0, 0, 0.5], [0, 1, 0.5]], 4: [[0, 1, 0.5]] };   // [f0, f1, centre of the spread]
function bands(kind) {
  const B = BANDS[kind] || BANDS[4];
  if (kind === 2) { const T = pv('shop_types'), p = T[0] / (T[0] + T[1] + T[2] + T[3] + T[4]); B[0][1] = p; B[0][2] = p / 2; B[1][0] = p; B[1][2] = (1 + p) / 2; }
  else if (kind === 3) { const q = 1 - pv('rest_alt_share'); B[0][1] = q; B[1][0] = q; }
  return B;
}
export function hoursClass(kind, frac) { const B = bands(kind); return B.length > 1 && frac >= B[1][0] ? 1 : 0; }
export function hoursOffset(kind, cls, frac) { const Q = pv('hours_step'); return Q * Math.round((frac - bands(kind)[cls][2]) * pv('close_spread') * 60 / Q); }
const inMonths = (m, a, b) => (a <= b ? m >= a && m <= b : m >= a || m <= b);
// bits: 1 Sunday, 2 Saturday, 4 high season, 8 off-season, 16 an off-season day the alternating restaurants keep shut
export function dayCode(y, m, d) {
  const dow = dayOfWeek(y, m, d), off = inMonths(m, pv('offseason_from'), pv('offseason_to'));
  return (dow === 0 ? 1 : 0) | (dow === 6 ? 2 : 0) | (inMonths(m, pv('season_from'), pv('season_to')) ? 4 : 0) | (off ? 8 : 0) | (off && dayOfYear(y, m, d) % 2 === 0 ? 16 : 0);
}
export function dayWindows(kind, cls, code, out) {
  if (kind === 2) {
    if (code & 1) return 0;
    const H = pv('shop_hours'), late = code & 4 ? pv('shop_close_summer') - H[1][1] : 0;
    if (cls === 0) { const S = pv('super_hours'); out[0] = S[0]; out[1] = S[1] + late; return 1; }
    if (code & 2) { const W = pv('shop_sat_hours'); out[0] = W[0][0]; out[1] = W[0][1]; return 1; }
    out[0] = H[0][0]; out[1] = H[0][1]; out[2] = H[1][0]; out[3] = H[1][1] + late; return 2;
  }
  // restaurants and bars close over the spread after their hour (the last guests), as the curve without a calendar
  const Q = pv('hours_step'), lag = Q * Math.round(pv('close_spread') * 30 / Q) / 60;
  if (kind === 3) { if (cls === 1 && (code & 16)) return 0; const R = pv('restaurant_hours'); out[0] = R[0][0]; out[1] = R[0][1] + lag; out[2] = R[1][0]; out[3] = R[1][1] + lag; return 2; }
  out[0] = pv('bar_open'); out[1] = pv('bar_close') + lag; return 1;
}
const DW = new Float64Array(4), YD = [0, 0, 0];
function shareOn(kind, minutes, cal) {
  const B = bands(kind), Q = pv('hours_step'), Lm = pv('close_spread') * 60, m = ((minutes % 1440) + 1440) % 1440;
  addDays(cal.y, cal.m, cal.d, -1, YD);
  const c0 = dayCode(cal.y, cal.m, cal.d), c1 = dayCode(YD[0], YD[1], YD[2]);
  let s = 0;
  for (let i = 0; i < B.length; i++) for (let back = 0; back < 2; back++) {   // today's hours, and yesterday's past midnight
    const n = dayWindows(kind, i, back ? c1 : c0, DW), t = m + back * 1440;
    for (let w = 0; w < n; w++) {
      const A = DW[2 * w] * 60, E = DW[2 * w + 1] * 60; if (t < A - Lm || t > E + Lm) continue;
      // open while A + off <= t < E - off, off = Q round((frac - c) Lm / Q): true exactly for frac below v
      const k = Math.min(Math.floor((t - A) / Q), Math.ceil((E - t) / Q) - 1), v = B[i][2] + (k + 0.5) * Q / Lm;
      if (v > B[i][0]) s = Math.max(s, Math.min(v, B[i][1]));
    }
  }
  return s;
}

export function airMass(elevation) { const [a, b, c] = pv('air_mass_ky'), h = Math.max(elevation, 0); return 1 / (Math.sin(h * RAD) + a * Math.pow(h + b, -c)); }
const tau = (L) => { const [a, b, c] = pv('rayleigh_tau'); return a * Math.pow(L, -4) * (1 + b * Math.pow(L, -2) + c * Math.pow(L, -4)) + pv('aod440') * Math.pow(L / 0.44, -pv('angstrom')); };
export function sunColour(elevation) {
  const dm = airMass(elevation) - airMass(pv('sun_ref_el')), t = pv('rgb_lambda').map((L) => Math.exp(-tau(L) * dm)), m = Math.max(...t);
  return t.map((v) => v / m);
}
