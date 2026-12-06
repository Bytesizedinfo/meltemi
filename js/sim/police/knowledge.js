// What the police know, and how they come to know it. Pure module (Node and browser), deterministic for a seed.
// Crimes are events; whether the police hear of one at all follows the ISTAT reporting rate for the offence; the report
// carries a description that is only as good as the reporter's view: identification falls with distance and in the
// dark (Nyman et al. 2019, field line-ups at 5-110 m, and in 300, 10 and 0.7 lux), colours are usually right, the make
// often wrong and a whole plate rare (one witness in five). Witnesses who do not talk gossip; a rumour loses detail
// with each retelling. The police keep one suspect profile: evidence per field (who, sex, clothes, vehicle kind,
// colour, plate) weighted by how good each view was, and an attention that halves over game hours with nothing new.
//   idAccuracy(d, lux)          probability of a correct line-up identification after a view at d metres in lux
//   idQuality(d, lux)           0..1: that accuracy above chance, relative to the best (5 m in daylight)
//   colourSeen(lux)             0..1: how far colours are made out at this light (mesopic vision)
//   reportRate(kind, severity)  share of such crimes the police hear of (ISTAT victim survey)
//   describe(rng, truth, view)  a description of truth { who, sex, outfit, vkind, vcolour, plate, cover } from a view
//                               { d, lux, role: 'witness' | 'victim' | 'owner' | 'officer' }
//   matchScore(profile, look, d, lux)   0..1: how well a person seen at d metres fits the profile
//   createKnowledge()           { profile, merge(desc, weight), strength, decay(gameHours), clear(), save(), load() }
//   createOcclusion(buildings)  { clear(ax, az, bx, bz) }: no building footprint between two points (2D)
// Every number is in the registry below.
import { register, S, C, pv } from '../params.js';

register({
  istat_2025: { t: 'ISTAT (2025), Reati contro la persona e la proprieta: vittime ed eventi, 2022-23 survey: vehicle theft reported about 98 %, assault 40.6 % (48.2 % with injury), completed bag-snatch 68.2 %', u: 'https://www.istat.it/wp-content/uploads/2025/06/Report_REATI-CONTRO-LA-PERSONA-E-LA-PROPRIETA_VITTIME-ED-EVENTI.pdf' },
  nyman2019: { t: 'Nyman, Lampinen, Antfolk, Korkman & Santtila (2019), The distance threshold of reliable eyewitness identification, Law and Human Behavior 43(6): 527-541; field study, 5-110 m, ages 6-77: diagnosticity at 40 m half that at 5 m, tapering to 1 (chance) at 100 m (Abo Akademi press release)', u: 'https://www.abo.fi/en/news/eye-witnesses-reliability-is-limited-to-100-meters/' },
  nyman2019b: { t: 'Nyman et al. (2019), A stab in the dark: the distance threshold of target identification in low light, Cogent Psychology 6: 1632047; N = 178, 300, 10 and 0.7 lux, 6-20 m, eight-person target-present line-ups (chance .125): correct at 20 m .53, .41 and .11', u: 'https://doi.org/10.1080/23311908.2019.1632047' },
  ojp_plates: { t: 'OJP NCJRS abstract, Memory for license plates as a function of exposure time: only one witness in five recalled a full plate (slide study; seen as a search summary)', u: 'https://ojp.gov/ncjrs/virtual-library/abstracts/memory-license-plates-function-exposure-time' },
  pt_carcolour: { t: 'Psychology Today, The Forensic View (2021), Finding the bad guy\'s car: witnesses err far more on vehicle model than on colour (seen as a search summary)', u: 'https://www.psychologytoday.com/intl/blog/the-forensic-view/202101/finding-the-bad-guys-car' },
  herc_disguise: { t: 'Open University HERC: filmed traffic stop in which the driver\'s identity and clothing changed part-way: 50.8 % of police officers noticed no change, 3.3 % detected the clothing change', u: 'https://university.open.ac.uk/research-centres/herc/node/210' },
  bjs_third: { t: 'Bureau of Justice Statistics, Third-party involvement in violent crime 1993-99: police notified in 44 % of incidents with a third party present against 41 % without', u: 'https://bjs.ojp.gov/content/pub/ascii/tpivc99.txt' },
  wiki_rumor: { t: 'Wikipedia, Rumor: rumours lose about 70 % of their detail within five or six retellings', u: 'https://en.wikipedia.org/wiki/Rumor' },
  wiki_omerta: { t: 'Wikipedia, Omerta: the southern Italian code of silence toward the authorities, enforced by ostracism (a reason to gossip rather than call)', u: 'https://en.wikipedia.org/wiki/Omert%C3%A0' },
  unione_112: { t: 'L\'Unione Sarda (11 February 2024): Italy\'s 112 centres answered over 21 million calls in 2023 in just over 7 s each and screened out nearly 45 % as non-emergencies', u: 'https://www.unionesarda.it/news/italia/e-la-giornata-europea-del-numero-unico-di-emergenza-112-lrda38du' },
  varese_112: { t: 'VareseNews (2017): first-level 112 processing averaged 43 s in Lombardy in 2016 (seen as a search summary)', u: 'https://www.varesenews.it/2017/02/quello-che-succede-quando-chiamate-il-numero-di-emergenza-112/593694/?output=pdf' },
  wiki_lux: { t: 'Wikipedia, Lux: full moon on a clear night 0.05-0.3 lux; overcast day 1,000 lux; full daylight 10,000-25,000 lux', u: 'https://en.wikipedia.org/wiki/Lux' },
  wiki_mesopic: { t: 'Wikipedia, Mesopic vision: between photopic and scotopic light colour discrimination degrades as the rods take over', u: 'https://en.wikipedia.org/wiki/Mesopic_vision' },
  wiki_vfield: { t: 'Wikipedia, Visual field: the binocular horizontal field of view is about 200-220 degrees', u: 'https://en.wikipedia.org/wiki/Visual_field' },
}, {
  // the police hear of it (victim survey: reported to any police force)
  rep_vehicle_theft: S(0.98, '', 'istat_2025', 'vehicle theft reported'),
  rep_assault: S(0.406, '', 'istat_2025', 'assault reported'),
  rep_assault_injury: S(0.482, '', 'istat_2025', 'assault with injury reported'),
  rep_bag_snatch: S(0.682, '', 'istat_2025', 'completed bag-snatch reported'),
  rep_hit_person: C(0.9, '', 'istat_2025', 'ESTIMATE: a person hit by a car (someone calls 112 for the ambulance); not in the survey', [0.6, 1.0]),
  rep_dangerous: C(0.1, '', 'bjs_third', 'ESTIMATE: dangerous driving seen by bystanders and phoned in (bystanders rarely dial)', [0.02, 0.3]),
  // identification: distance (normal light) and light (at 20 m)
  id_dist_curve: S([[5, 1], [40, 0.5], [100, 0]], '[m, share]', 'nyman2019', 'identification above chance relative to 5 m: half at 40 m, none at 100 m (diagnosticity 50 % lower at 40 m, 1 at 100 m)'),
  id_acc_20m: S([[0.7, 0.11], [10, 0.41], [300, 0.53]], '[lux, proportion]', 'nyman2019b', 'correct target-present identifications after a view at 20 m'),
  id_chance: S(0.125, '', 'nyman2019b', 'chance in an eight-person line-up'),
  // descriptions
  plate_recall: S(0.2, '', 'ojp_plates', 'share of witnesses who recall a whole plate'),
  colour_right: C(0.85, '', 'pt_carcolour', 'ESTIMATE: share of witnesses who give the right colour of a car or of clothes in good light (colour is the reliable part)', [0.7, 0.95]),
  model_right: C(0.55, '', 'pt_carcolour', 'ESTIMATE: share who give the right kind of vehicle (errors on the model are far more common than on colour)', [0.35, 0.75]),
  colour_lux: C(3, 'lux', 'wiki_mesopic', 'ESTIMATE: below this illuminance colours fade toward grey (mesopic vision); colour reports fall in proportion', [1, 10]),
  disguise_noticed: S(0.033, '', 'herc_disguise', 'share of officers who notice that the clothes changed'),
  // night and day light for a point without lamps
  moon_lux: C(0.2, 'lux', 'wiki_lux', 'ESTIMATE: clear night with moonlight', [0.05, 0.3]),
  day_lux: S(10000, 'lux', 'wiki_lux', 'full daylight, lower end'),
  // who calls, who gossips, how a rumour fades
  witness_talks: C(0.35, '', 'wiki_omerta', 'ESTIMATE: share of witnesses who call or give a statement; the rest keep it among themselves (omerta; BJS: a third party barely raises the share reported, 44 % against 41 %)', [0.1, 0.6]),
  gossip_share: C(0.8, '', 'wiki_omerta', 'ESTIMATE: share of the witnesses who do not talk to the police who talk about it to others', [0.5, 1.0]),
  gossip_rate: C(0.08, '1/s', 'wiki_rumor', 'ESTIMATE: chance per second that a person carrying a rumour passes it to someone within 3 m', [0.02, 0.2]),
  gossip_tell: C(0.3, '', 'wiki_omerta', 'ESTIMATE: chance that someone carrying a rumour tells an officer on foot who asks', [0.1, 0.6]),
  rumour_keep: S(0.3, '', 'wiki_rumor', 'detail left after about five or six retellings'),
  rumour_hops: S(5.5, 'retellings', 'wiki_rumor', 'five or six retellings'),
  witness_fov: S(200, 'deg', 'wiki_vfield', 'horizontal field of view (a quiet crime is seen only by those facing it)'),
  witness_r: C(60, 'm', 'nyman2019', 'ESTIMATE: farthest witness taken into account (beyond 40 m identification is questionable; colours still carry)', [40, 110]),
  // time
  call_delay: C(45, 's', 'unione_112', 'ESTIMATE: median hesitation before a witness or victim dials (lognormal, spread as call_spread)', [15, 180]),
  call_spread: C(0.8, '', 'unione_112', 'ESTIMATE: lognormal sigma of that hesitation', [0.4, 1.2]),
  call_answer: S(7, 's', 'unione_112', '112 answers a call in just over 7 s'),
  call_process: S(43, 's', 'varese_112', 'first-level 112 processing (Lombardy 2016)'),
  call_relay: C(40, 's', 'unione_112', 'ESTIMATE: control room to the patrol (report 1: one to two minutes in all before a patrol is told)', [10, 70]),
  discover_min: C(30, 'min', 'istat_2025', 'ESTIMATE: game minutes before the owner of a parked car finds it gone (lognormal median)', [5, 240]),
  attention_half: C(6, 'h', 'istat_2025', 'ESTIMATE: game hours for the police\'s interest in a description to halve with nothing new', [2, 24]),
});

const lerpTable = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let k = 1; k < T.length; k++) if (x <= T[k][0]) { const [x0, y0] = T[k - 1], [x1, y1] = T[k]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); } return T[T.length - 1][1]; };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// The distance curve g(d): identification above chance relative to 5 m (1 at 5 m, half at 40, none at 100).
export const distShare = (d) => lerpTable(pv('id_dist_curve'), d);
// Light shortens the distance at which a face can be told: an effective distance d * k(lux). k = 1 in daylight; k at
// 10 and 0.7 lux is solved so that the model gives the measured accuracy at 20 m; between, linear in log lux.
let KL = null;
function lightK() {
  if (KL) return KL;
  const T = pv('id_acc_20m'), c = pv('id_chance'), hi = T[T.length - 1], g20 = distShare(20);
  const P = c + (hi[1] - c) / g20;   // accuracy at 5 m in good light (the daylight point at 20 m fixes it)
  const inv = (share) => { const D = pv('id_dist_curve'); if (share <= 0) return D[D.length - 1][0]; for (let k = 1; k < D.length; k++) if (share >= D[k][1]) { const [x0, y0] = D[k - 1], [x1, y1] = D[k]; return x0 + (x1 - x0) * (y0 - share) / (y0 - y1); } return D[D.length - 1][0]; };
  const pts = T.map(([lux, acc]) => [Math.log10(lux), inv((acc - c) / (P - c)) / 20]);
  KL = { P, pts, c };
  return KL;
}
export function lightFactor(lux) {
  const { pts } = lightK(), L = Math.log10(Math.max(lux, 1e-4));
  if (L >= pts[pts.length - 1][0]) return 1;
  if (L <= pts[0][0]) { const [x0, y0] = pts[0], [x1, y1] = pts[1]; return y0 + (y1 - y0) * (L - x0) / (x1 - x0); }   // below 0.7 lux: on along the same slope
  for (let k = 1; k < pts.length; k++) if (L <= pts[k][0]) { const [x0, y0] = pts[k - 1], [x1, y1] = pts[k]; return y0 + (y1 - y0) * (L - x0) / (x1 - x0); }
  return 1;
}
// ground light without lamps: full daylight by day, moonlight at night, log-linear between (darkness 0..1)
export const ambientLux = (dark) => Math.pow(10, Math.log10(pv('day_lux')) + (Math.log10(pv('moon_lux')) - Math.log10(pv('day_lux'))) * clamp01(dark));
export const idQuality = (d, lux) => clamp01(distShare(Math.max(d, 0) * lightFactor(lux)));
export function idAccuracy(d, lux) { const { P, c } = lightK(); return c + (P - c) * idQuality(d, lux); }
export const colourSeen = (lux) => clamp01(lux / pv('colour_lux'));
export const carSeen = (d) => clamp01(1 - d / pv('car_seen_r'));

export function reportRate(kind, severity = 0.5) {
  switch (kind) {
    case 'theft_vehicle': return pv('rep_vehicle_theft');
    case 'assault': return severity >= 0.5 ? pv('rep_assault_injury') : pv('rep_assault');
    case 'bag_snatch': return pv('rep_bag_snatch');
    case 'hit_person': return pv('rep_hit_person');
    case 'dangerous_driving': return pv('rep_dangerous');
    default: return 1;   // resisting an officer, theft of a police car: the police are the victim
  }
}
// noisy crimes turn heads; a quiet one is seen only by those facing it
export const NOISY = { assault: true, hit_person: true, bag_snatch: true, resisting: true, dangerous_driving: true };

export const COLOURS = ['white', 'silver', 'grey', 'black', 'blue', 'dark blue', 'red', 'green', 'beige', 'teal', 'yellow', 'brown'];
const otherColour = (rng, c) => { let k = Math.floor(rng.next() * COLOURS.length); if (COLOURS[k] === c) k = (k + 1) % COLOURS.length; return COLOURS[k]; };

// A description. truth: { who, sex, outfit, vkind, vcolour, plate } (vehicle fields null when on foot); view: { d, lux,
// role }. Returns { who, sex, outfit, vkind, vcolour, plate, q } where q (0..1) is how good the view was; a field the
// witness could not give is null. An owner reporting a theft knows the car exactly and did not see the thief.
export function describe(rng, truth, view) {
  const out = { who: null, sex: null, outfit: null, vkind: null, vcolour: null, plate: null, q: 0 };
  if (view.role === 'owner') { out.vkind = truth.vkind; out.vcolour = truth.vcolour; out.plate = truth.plate; out.q = 1; return out; }
  const q = idQuality(view.d, view.lux), col = colourSeen(view.lux), dg = distShare(view.d);
  out.q = q;
  if (truth.who && rng.next() < (idAccuracy(view.d, view.lux) - pv('id_chance') * (1 - q)) * (1 - (truth.cover || 0))) out.who = truth.who;   // a correct pick, less the lucky guesses; less what covers the face (truth.cover)
  if (truth.sex && rng.next() < 0.5 + 0.5 * clamp01(2 * q)) out.sex = truth.sex;
  if (truth.outfit) { const p = pv('colour_right') * col * (0.5 + 0.5 * dg); if (rng.next() < p) out.outfit = truth.outfit; else if (col > 0.3 && rng.next() < 0.5) out.outfit = otherColour(rng, truth.outfit); }
  if (truth.vkind) {
    const dv = carSeen(view.d);
    if (rng.next() < pv('model_right') * (0.5 + 0.5 * dv)) out.vkind = truth.vkind;
    const pc = pv('colour_right') * col * (0.6 + 0.4 * dv); if (rng.next() < pc) out.vcolour = truth.vcolour; else if (col > 0.3 && rng.next() < 0.4) out.vcolour = otherColour(rng, truth.vcolour);
    if (truth.plate && rng.next() < pv('plate_recall') * col * dg) out.plate = truth.plate;
  }
  return out;
}

// The suspect profile: evidence per field, value -> weight. The weight of a description is its view quality (an owner
// or an officer's own view counts fully). Confidence in a field is the best value's share of all its evidence, damped
// while there is little evidence.
const FIELDS = ['who', 'sex', 'outfit', 'vkind', 'vcolour', 'plate'];
export function createKnowledge() {
  const ev = Object.fromEntries(FIELDS.map((f) => [f, new Map()]));
  const profile = { who: null, whoC: 0, sex: null, sexC: 0, outfit: null, outfitC: 0, vkind: null, vkindC: 0, vcolour: null, vcolourC: 0, plate: null, plateC: 0 };
  let strength = 0;
  function settle() {
    for (const f of FIELDS) {
      const m = ev[f]; let best = null, bw = 0, sum = 0;
      for (const [v, w] of m) { sum += w; if (w > bw) { bw = w; best = v; } }
      profile[f] = best; profile[f + 'C'] = best === null ? 0 : (bw / (sum + 0.25)) * Math.min(1, sum);
    }
  }
  return {
    profile,
    get strength() { return strength; },
    // add a description; weight 0..1 (how much to trust it, besides its own view quality); raises attention
    merge(desc, weight = 1) {
      const q = desc.q * weight, w1 = Math.max(0.15, q) * weight;
      for (const f of FIELDS) { const v = desc[f]; if (v === null || v === undefined) continue; const w = f === 'who' ? q : f === 'plate' ? weight : w1; if (w <= 0) continue; ev[f].set(v, (ev[f].get(v) || 0) + w); }
      settle(); strength = Math.min(1, strength + 0.5 * weight + 0.5);
    },
    refresh(s = 1) { strength = Math.max(strength, s); },
    // attention halves every attention_half game hours; at nothing the profile is forgotten
    decay(gameHours) { if (strength <= 0) return; strength *= Math.pow(0.5, gameHours / pv('attention_half')); if (strength < 0.05) this.clear(); },
    clear() { for (const f of FIELDS) ev[f].clear(); settle(); strength = 0; },
    // a field's evidence drops (a disguise noticed by nobody: the old clothes stop counting once the police are told)
    has: () => strength > 0,
    save: () => ({ s: +strength.toFixed(4), ev: Object.fromEntries(FIELDS.map((f) => [f, [...ev[f]].map(([v, w]) => [v, +w.toFixed(4)])])) }),
    load(d) { this.clear(); if (!d || !d.ev) return; for (const f of FIELDS) for (const [v, w] of d.ev[f] || []) ev[f].set(v, w); strength = +d.s || 0; settle(); },
  };
}

// How well a person seen at d metres in lux fits the profile, 0..1. look: { who, sex, outfit, vkind, vcolour, plate }
// (vehicle fields null on foot). `known` (optional): the set of leads the police have on record by name, whose faces
// an officer can match like a photo. The weights are design weights: who and plate count most, clothes and the car's
// colour next, sex and the make least; a field that does not fit counts against at half its weight.
const MS = { s: 0, w: 0 };
function field(val, conf, seen, weight, have) { if (!val || conf <= 0) return; MS.w += weight * conf; if (have === val) MS.s += weight * conf * seen; else MS.s -= 0.5 * weight * conf * seen; }
export function matchScore(P, look, d, lux, known = null) {
  const q = idQuality(d, lux), col = colourSeen(lux), dg = distShare(d);
  MS.s = 0; MS.w = 0;
  // a verbal description of a face and build is weaker than a line-up; a face on record is as good as a photo
  // look.cover (0..1, js/sim/economy/looks.js coverOf): the share of the face hidden by sunglasses or a hat
  const faceSeen = (known && look.who && known.has(look.who) ? Math.max(q, 0.5 * dg) : 0.7 * q) * (1 - (look.cover || 0)), dv = carSeen(d);
  field(P.who, P.whoC, faceSeen, 2, look.who);
  field(P.sex, P.sexC, Math.min(1, 2 * q + 0.2 * dg), 0.5, look.sex);
  field(P.outfit, P.outfitC, col * dg, 1.5, look.outfit);
  if (look.vkind || look.vcolour || look.plate) {
    field(P.vkind, P.vkindC, dv, 0.7, look.vkind);
    field(P.vcolour, P.vcolourC, col * dv, 1.5, look.vcolour);
    const plateSeen = d < pv('plate_read') ? col : 0;
    if (P.plate && plateSeen > 0) { MS.w += 3 * P.plateC; if (look.plate === P.plate) MS.s += 3 * P.plateC * plateSeen * 3; else MS.s -= 1.5 * P.plateC * plateSeen; }
  }
  if (MS.w <= 0) return 0;
  return clamp01(MS.s / MS.w);
}
register({
  wiki_acuity: { t: 'Wikipedia, Visual acuity: a 6/6 eye reads a letter subtending 5 arcmin', u: 'https://en.wikipedia.org/wiki/Visual_acuity' },
}, {
  car_seen_r: C(150, 'm', 'pt_carcolour', 'ESTIMATE: farthest the colour and kind of a car are told apart in good light (its kind and colour fade linearly to here)', [80, 250]),
  plate_read: C(30, 'm', 'wiki_acuity', 'ESTIMATE: farthest an officer reads a plate in good light (plate characters a few centimetres tall at 5 arcmin)', [15, 50]),
  match_threshold: C(0.45, '', 'herc_disguise', 'ESTIMATE: match score at which an officer takes a person for the suspect', [0.3, 0.7]),
});

// ---- line of sight past the building footprints (2D, eye height ignored: the town's buildings are all taller) ----
export function createOcclusion(buildings, cell = 16) {
  const grid = new Map(), key = (i, j) => i * 92821 + j, B = buildings || [];
  const bx = new Float64Array(B.length), bz = new Float64Array(B.length), bc = new Float64Array(B.length), bs = new Float64Array(B.length), bw = new Float64Array(B.length), bd = new Float64Array(B.length), stamp = new Uint32Array(B.length);
  B.forEach((b, i) => {
    bx[i] = b.x; bz[i] = b.z; bc[i] = Math.cos(b.yaw || 0); bs[i] = Math.sin(b.yaw || 0); bw[i] = b.w / 2; bd[i] = b.d / 2;
    const R = Math.hypot(b.w, b.d) / 2;
    for (let a = Math.floor((b.x - R) / cell); a <= Math.floor((b.x + R) / cell); a++) for (let c = Math.floor((b.z - R) / cell); c <= Math.floor((b.z + R) / cell); c++) { const k = key(a, c); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  });
  let mark = 0, tests = 0;
  // does segment a-b cross footprint i (shrunk a little, so a person by a wall still sees along it)?
  function hits(i, ax, az, bx2, bz2) {
    const c = bc[i], s = bs[i], ux0 = (ax - bx[i]) * c - (az - bz[i]) * s, vz0 = (ax - bx[i]) * s + (az - bz[i]) * c, ux1 = (bx2 - bx[i]) * c - (bz2 - bz[i]) * s, vz1 = (bx2 - bx[i]) * s + (bz2 - bz[i]) * c;
    const hw = bw[i] - 0.3, hd = bd[i] - 0.3; if (hw <= 0 || hd <= 0) return false;
    const du = ux1 - ux0, dv = vz1 - vz0; T0 = 0; T1 = 1;
    return clip(-du, ux0 + hw) && clip(du, hw - ux0) && clip(-dv, vz0 + hd) && clip(dv, hd - vz0) && T0 <= T1;
  }
  let T0 = 0, T1 = 1;   // Liang-Barsky clipping of the segment's parameter range against one slab side
  function clip(p, q) {
    if (p === 0) return q >= 0;
    const r = q / p; if (p < 0) { if (r > T1) return false; if (r > T0) T0 = r; } else { if (r < T0) return false; if (r < T1) T1 = r; }
    return true;
  }
  return {
    clear(ax, az, bx2, bz2) {
      mark = (mark + 1) >>> 0; if (mark === 0) { stamp.fill(0); mark = 1; }
      const L = Math.hypot(bx2 - ax, bz2 - az), n = Math.max(1, Math.ceil(L / (cell * 0.5)));
      let li = 1e9, lj = 1e9;
      for (let k = 0; k <= n; k++) {
        const x = ax + (bx2 - ax) * k / n, z = az + (bz2 - az) * k / n, i = Math.floor(x / cell), j = Math.floor(z / cell);
        if (i === li && j === lj) continue; li = i; lj = j;
        for (let a = i - 1; a <= i + 1; a++) for (let c = j - 1; c <= j + 1; c++) {
          const Lc = grid.get(key(a, c)); if (!Lc) continue;
          for (let m = 0; m < Lc.length; m++) { const b = Lc[m]; if (stamp[b] === mark) continue; stamp[b] = mark; tests++; if (hits(b, ax, az, bx2, bz2)) return false; }
        }
      }
      return true;
    },
    get tests() { return tests; },
  };
}
