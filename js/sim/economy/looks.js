// The leads' looks: hair dye bought at a hairdresser and accessories (sunglasses, a cap, a sun hat, a bandana) bought at
// opticians, clothes shops and haberdashers, worn one on the face and one on the head. Pure module (runs under Node).
// The fit check runs in the browser (tools/fitcheck.py): each accessory on Lena (f07) and Nico (m08), posed through
// walk, run, idle and talk (Nico: listen), measured and baked into data/looks.js with pass or fail by fitPass().
//   DYE_IDS, ACC_IDS; dye(id) -> { id, name, hex, row } | null; acc(id) -> { id, name, slot, row } | null
//   dyePrice(id) / accPrice(id) -> euros (a data/prices.js row); dyeMinutes(id) -> minutes at the salon (null: washed out)
//   FIT_IDS; fitPass(m) -> bool: m { poke, gap } (cm); onSale(id) -> the bake has it passing on both leads
//   soldAt(shop) -> { dyes: bool, acc: [ids] }: what the shop's counter offers (by its type or trade)
//   coverOf(head, face) -> 0..1: the share of a witness's identification of the face lost to what is worn (sunglasses
//     cover the eyes; a hat, cap or bandana hides the hair and shades the brow); 0 when nothing is worn
//   createKit() -> K { lena: { dye, head, face, own: [] }, nico }
//   buyAcc(K, lead, id, { money(), pay(eur, what), where }) -> { ok, total, minutes, worn }: worn already (nothing),
//     owned (put on, no charge), else paid in full (refused when short), kept and put on (looks_min_buy)
//   dyeHair(K, lead, id | null, o) -> { ok, total, minutes }: a dye colour, or null to wash it out back to the lead's own
//     (charged as a colour); the same colour again costs nothing
//   wear(K, lead, id | null, slot) -> bool: put on an owned accessory (or take off the slot's); cycleList(K, lead) ->
//     [[head, face]...] every pair of owned items and nothing; cycle(K, lead) -> the pair after the one worn (put on)
//   saveKit(K) / loadKit(d) -> K (what is no longer on sale dropped)
import { register, C, pv } from '../params.js';
import { price } from './prices.js';
import '../daily.js';      // registers eurostat_tus
import './outfits.js';     // registers rocketbox
import { DYES, ACCESSORIES, SOLD_AT, HEADS, GEO_V, FIT } from '../../../data/looks.js';

register({
  nyman2023: { t: 'Phys.org (October 2023) on Nyman et al. (2023), Psychology, Crime & Law: over 1,300 participants aged 5-90 identified targets seen at 5, 12.5 and 20 m in daylight or deep twilight, unmasked, in sunglasses, a hood or both; accuracy fell with distance and with masking, sunglasses doing the most damage (about 32 % correct at 5 m and 20 % at 20 m with sunglasses in daylight, figures seen only in a search summary)', u: 'https://phys.org/news/2023-10-distance-facial-masking-critically-affect.html' },
  mansour2020: { t: 'Mansour et al. (2020), Law and Human Behavior (retracted and republished corrected): identification accuracy generally decreased with the degree of disguise (a stocking mask; sunglasses with a toque)', u: 'https://pubmed.ncbi.nlm.nih.gov/33444064/' },
}, {
  face_cover_shades: C(0.5, '', 'nyman2023', 'ESTIMATE: the share of a witness\'s identification of the face (above chance) lost to sunglasses. The study ranks sunglasses as the most damaging cover but the fetched page gives no unmasked baseline; its search-summary 32 % correct at 5 m against the 64 % this model gives an unmasked face at 5 m in daylight (chance 12.5 %) would be about 60 % lost', [0.3, 0.75]),
  face_cover_head: C(0.15, '', 'mansour2020', 'ESTIMATE: the share lost to a cap, sun hat or bandana (it hides the hair and shades the brow, like the hood and the toque of the studies, a smaller effect than sunglasses); with sunglasses as well the two combine (1 - (1 - a)(1 - b))', [0.05, 0.3]),
  looks_min_colour: C(90, 'min', 'eurostat_tus', 'ESTIMATE: a colour at the salon: applying, about half an hour developing, rinsing and drying (not measured)', [60, 150]),
  looks_min_bleach: C(150, 'min', 'eurostat_tus', 'ESTIMATE: lightening dark hair before the colour (blonde, grey): longer than a colour (not measured)', [120, 240]),
  looks_min_wash: C(45, 'min', 'eurostat_tus', 'ESTIMATE: taking a colour back out to the lead\'s own shade (not measured)', [20, 90]),
  looks_min_buy: C(5, 'min', 'eurostat_tus', 'ESTIMATE: trying on and paying for a hat or a pair of sunglasses at the counter (not measured)', [2, 15]),
  looks_wear_s: C(1.5, 's', 'eurostat_tus', 'ESTIMATE: putting on or taking off a hat or a pair of sunglasses on foot (C); the change shows after this (not measured)', [0.5, 4]),
  looks_fit_poke: C(0.3, 'cm', 'rocketbox', 'ESTIMATE (design, set by eye on the fit sheets): how far the lead\'s skin or hair (after a hat presses the hair under it) may stand outside an accessory\'s shell, worst pose: through a hat\'s crown or band, in front of a lens, outside a glasses arm', [0.1, 1]),
  looks_fit_gap: C(1.5, 'cm', 'rocketbox', 'ESTIMATE (design, set by eye): the widest gap allowed between an accessory and the head, worst pose: a hat\'s band off the forehead and temples, a frame\'s bridge off the nose, an arm off the side of the head', [0.5, 3]),
});

export const LEADS = ['lena', 'nico'];
export const LEAD_AV = { lena: 'f07', nico: 'm08' };
export const DYE_IDS = Object.keys(DYES), ACC_IDS = Object.keys(ACCESSORIES);
export const FIT_IDS = ['looks_fit_poke', 'looks_fit_gap'];
export const dye = (id) => (DYES[id] ? { id, name: DYES[id][0], hex: DYES[id][1], row: DYES[id][2] } : null);
export const acc = (id) => (ACCESSORIES[id] ? { id, name: ACCESSORIES[id][0], slot: ACCESSORIES[id][1], row: ACCESSORIES[id][2] } : null);
export const dyePrice = (id) => price(id ? DYES[id][2] : 'hair_colour');
export const accPrice = (id) => price(ACCESSORIES[id][2]);
export const dyeMinutes = (id) => pv(!id ? 'looks_min_wash' : DYES[id][2] === 'hair_bleach' ? 'looks_min_bleach' : 'looks_min_colour');

export const fitPass = (m) => !!m && m.poke <= pv('looks_fit_poke') && m.gap <= pv('looks_fit_gap');
// the fit parameters the bake was measured with (a stale bake fails clothes' sister test looks_bake_current)
export const fitKey = () => JSON.stringify({ GEO_V, HEADS });
export function onSale(id) {
  if (!FIT || !ACCESSORIES[id]) return false;
  return Object.values(LEAD_AV).every((av) => { const L = FIT.leads[av], m = L && L.list.find((e) => e.id === id); return !!(m && m.pass); });
}
export const ON_SALE = () => ACC_IDS.filter(onSale);

export function soldAt(shop) {
  const t = shop ? shop.trade || shop.type : null;
  return { dyes: SOLD_AT.dye.includes(t), acc: ACC_IDS.filter((id) => SOLD_AT[ACCESSORIES[id][1]].includes(t) && onSale(id)) };
}

export function coverOf(head, face) {
  const a = face && ACCESSORIES[face] ? pv('face_cover_shades') : 0, b = head && ACCESSORIES[head] ? pv('face_cover_head') : 0;
  return 1 - (1 - a) * (1 - b);
}

// ---- the kit ----
export const createKit = () => Object.fromEntries(LEADS.map((k) => [k, { dye: null, head: null, face: null, own: [] }]));
const slotOf = (id) => (ACCESSORIES[id] ? ACCESSORIES[id][1] : null);
export function buyAcc(K, lead, id, o) {
  const w = K[lead]; if (!w || !onSale(id)) return { ok: false, total: 0, minutes: 0, worn: false };
  const s = slotOf(id);
  if (w[s] === id) return { ok: true, total: 0, minutes: 0, worn: true };
  if (w.own.includes(id)) { w[s] = id; return { ok: true, total: 0, minutes: 0, worn: true }; }
  const total = accPrice(id);
  if (o.money() < total - 1e-9) return { ok: false, total, minutes: 0, worn: false };
  o.pay(total, `${ACCESSORIES[id][0]}${o.where ? ', ' + o.where : ''}`);
  w.own.push(id); w[s] = id;
  return { ok: true, total, minutes: pv('looks_min_buy'), worn: true };
}
export function dyeHair(K, lead, id, o) {
  const w = K[lead]; if (!w || (id && !DYES[id])) return { ok: false, total: 0, minutes: 0 };
  id = id || null;
  if (w.dye === id) return { ok: true, total: 0, minutes: 0 };
  const total = dyePrice(id);
  if (o.money() < total - 1e-9) return { ok: false, total, minutes: 0 };
  o.pay(total, `${id ? 'Hair colour: ' + DYES[id][0].toLowerCase() : 'Colour washed out'}${o.where ? ', ' + o.where : ''}`);
  w.dye = id;
  return { ok: true, total, minutes: dyeMinutes(id) };
}
export function wear(K, lead, id, slot) {
  const w = K[lead]; if (!w) return false;
  if (!id) { if (slot !== 'head' && slot !== 'face') return false; w[slot] = null; return true; }
  if (!w.own.includes(id) || !onSale(id)) return false;
  w[slotOf(id)] = id; return true;
}
export function cycleList(K, lead) {
  const w = K[lead]; if (!w) return [];
  const H = [...w.own.filter((id) => slotOf(id) === 'head'), null], F = [...w.own.filter((id) => slotOf(id) === 'face'), null], out = [];
  for (const h of H) for (const f of F) out.push([h, f]);
  return out;
}
export function cycle(K, lead) {
  const w = K[lead], L = cycleList(K, lead); if (!w || L.length < 2) return w ? [w.head, w.face] : [null, null];
  const i = L.findIndex(([h, f]) => h === w.head && f === w.face), n = L[(i + 1) % L.length];
  w.head = n[0]; w.face = n[1]; return n.slice();
}
export const saveKit = (K) => Object.fromEntries(LEADS.map((k) => [k, { dye: K[k].dye, head: K[k].head, face: K[k].face, own: K[k].own.slice() }]));
export function loadKit(d) {
  const K = createKit(); if (!d) return K;
  for (const k of LEADS) {
    const s = d[k]; if (!s) continue;
    K[k].own = [...new Set((s.own || []).filter(onSale))];
    K[k].dye = s.dye && DYES[s.dye] ? s.dye : null;
    for (const slot of ['head', 'face']) K[k][slot] = s[slot] && K[k].own.includes(s[slot]) && slotOf(s[slot]) === slot ? s[slot] : null;
  }
  return K;
}
