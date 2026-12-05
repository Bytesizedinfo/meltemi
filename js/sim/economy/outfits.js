// The leads' outfits: the clipping check's thresholds, what is on sale, its price and which clothes shop stocks what.
// Pure module (runs under Node). The check itself runs in the browser (tools/clipcheck.py): every same-sex adult
// avatar's clothes grafted onto Lena (f07) and Nico (m08), posed through walk, run, idle and talk (Nico: listen) at ten
// samples each, measured and baked into data/outfits.js with pass or fail by clipPass() against the thresholds below.
//   LEAD_AVATAR { lena: 'f07', nico: 'm08' }; CLIP_IDS: the threshold ids the bake records
//   clipPass(m) -> bool: m { seam, crack, poke, limb, hand, neck } (cm, cm, cm, cm, delta E, delta E or null when fabric covers the collar)
//   OUTFITS [{ id (the donor avatar), lead, name, kind, rows, colour, pass, m }] every candidate; ON_SALE: those that passed
//   outfit(id) -> the entry | null; outfitPrice(id) -> euros: the sum of its data/prices.js rows, to the cent
//   ownColour(lead) -> the colour of the lead's own clothes (as baked)
//   stockTable(shops) -> Map shop id -> [outfit ids]: each clothes shop's seeded part of the range (clothes_stock_share
//     of it), at least clothes_stock_min for each lead, and every outfit somewhere
//   createWardrobe() -> W { lena: { wear, own: [] }, nico }; buyOutfit(W, lead, id, { money(), pay(eur, what), where })
//     -> { ok, total, minutes, wear }: wearing it already (nothing), owned (changes: clothes_min_change), else paid in
//     full (refused when short) and kept (clothes_min_buy); saveWardrobe(W) / loadWardrobe(d) -> W (what is no longer
//     on sale or not the lead's dropped)
import { register, C, pv } from '../params.js';
import { price } from './prices.js';
import '../daily.js';   // registers eurostat_tus
import { OUTFIT_TABLE, CLIP } from '../../../data/outfits.js';

register({
  rocketbox: { t: 'Microsoft Rocketbox avatar library (MIT): the avatars, their 3ds Max Biped rig and texture sets the game\'s characters come from', u: 'https://github.com/microsoft/Microsoft-Rocketbox' },
  wiki_colourdiff: { t: 'Wikipedia, Color difference: CIE76 delta E*ab, a difference of about 2.3 is just noticeable', u: 'https://en.wikipedia.org/wiki/Color_difference' },
}, {
  clip_seam: C(2.6, 'cm', 'rocketbox', 'ESTIMATE (design, set by eye on the close-ups): the widest opening allowed at the collar seam between the lead\'s head part (it runs down to the Spine2 ring at the collarbones) and the grafted clothes, either way, worst pose, where no fabric of the clothes hides it; openings of 2.2-2.5 cm at the side of the neck in the run clip stay hidden under shirt collars, 3.6 cm and more show', [0.5, 3]),
  clip_crack: C(0.18, 'cm', 'rocketbox', 'ESTIMATE (design, set by eye): the widest opening allowed where skin meets skin at the seam (a neckline of the clothes against the lead\'s own chest): 3 mm shows as a dark crack across the chest in the close-ups, under 2 mm did not', [0.05, 0.5]),
  clip_poke: C(1.5, 'cm', 'rocketbox', 'ESTIMATE (design, set by eye): how far the lead\'s own neck and chest skin may stand outside the grafted clothes below their collar line, worst pose (1.2-1.3 cm under a collar or lapel did not show)', [0.2, 2]),
  clip_limb: C(2.5, 'cm', 'rocketbox', 'ESTIMATE (design, set by eye): how much deeper the grafted forearms and hands may pass into the torso than the lead own body does in the same pose, worst sample (the chef apron at 2.1 cm showed nothing in its worst idle pose; the field vest at 4.5 cm is left out)', [1, 4]),
  clip_skin_de: C(12, 'dE76', 'wiki_colourdiff', 'ESTIMATE: the largest skin tone difference allowed between the grafted hands (and any skin at the collar) and the lead\'s own, CIE76 on the atlas texels; about five just-noticeable differences, small beside the light and shade of the game', [6, 20]),
  clip_skin_class: C(15, 'dE76', 'wiki_colourdiff', 'ESTIMATE: a texel of the clothes cell within this of the avatar\'s own hands counts as skin (bare arms, a neckline), not fabric', [8, 25]),
  clothes_min_buy: C(20, 'min', 'eurostat_tus', 'ESTIMATE: choosing, trying on and paying for an outfit at a small clothes shop (not measured)', [10, 45]),
  clothes_min_change: C(5, 'min', 'eurostat_tus', 'ESTIMATE: changing into an outfit already owned, in the shop\'s fitting room (not measured)', [2, 15]),
  clothes_stock_share: C(0.4, '', 'rocketbox', 'ESTIMATE (design): the share of the leads\' range each clothes shop carries, so shops differ', [0.25, 0.75]),
  clothes_stock_min: C(2, 'count', 'rocketbox', 'ESTIMATE (design): every clothes shop has at least this many outfits for each lead', [1, 4]),
});

export const LEAD_AVATAR = { lena: 'f07', nico: 'm08' };
export const CLIP_IDS = ['clip_seam', 'clip_crack', 'clip_poke', 'clip_limb', 'clip_skin_de', 'clip_skin_class'];
const LEAD_OF = { f07: 'lena', m08: 'nico' };

export function clipPass(m) {
  return !!m && m.seam <= pv('clip_seam') && m.crack <= pv('clip_crack') && m.poke <= pv('clip_poke') && m.limb <= pv('clip_limb') && m.hand <= pv('clip_skin_de') && (m.neck === null || m.neck <= pv('clip_skin_de'));
}

export const OUTFITS = [];
for (const [av, L] of Object.entries((CLIP && CLIP.leads) || {})) for (const c of L.list) {
  const t = OUTFIT_TABLE[c.id] || null;
  OUTFITS.push({ id: c.id, lead: LEAD_OF[av], name: t ? t[0] : c.id, kind: t ? t[1] : null, rows: t ? t[2] : [], colour: c.colour, pass: c.pass, m: c });
}
export const ON_SALE = OUTFITS.filter((o) => o.pass);
const BY_ID = new Map(OUTFITS.map((o) => [o.id, o]));
export const outfit = (id) => BY_ID.get(id) || null;
export function outfitPrice(id) {
  const o = BY_ID.get(id); if (!o) return 0;
  return Math.round(o.rows.reduce((s, r) => s + price(r), 0) * 100) / 100;
}
export const ownColour = (lead) => { const L = CLIP && CLIP.leads[LEAD_AVATAR[lead]]; return L ? L.own.colour : null; };

// a stable draw in 0..1 for a shop and an outfit (no Math.random: the same island stocks the same shops)
function draw(shopId, outfitId) {
  let h = 2166136261; const s = shopId + '|' + outfitId;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export function stockTable(shops) {
  const share = pv('clothes_stock_share'), min = pv('clothes_stock_min'), T = new Map();
  const cl = shops.filter((s) => s.type === 'clothes');
  for (const s of cl) T.set(s.id, ON_SALE.filter((o) => draw(s.id, o.id) < share).map((o) => o.id));
  for (const s of cl) for (const lead of Object.keys(LEAD_AVATAR)) {   // at least min for each lead: the next lowest draws
    const l = T.get(s.id), mine = ON_SALE.filter((o) => o.lead === lead);
    const extra = mine.filter((o) => !l.includes(o.id)).sort((a, b) => draw(s.id, a.id) - draw(s.id, b.id));
    while (l.filter((id) => outfit(id).lead === lead).length < Math.min(min, mine.length) && extra.length) l.push(extra.shift().id);
  }
  for (const o of ON_SALE) {   // the whole range on sale somewhere: an outfit no shop drew goes to the shop that drew it lowest
    if (cl.some((s) => T.get(s.id).includes(o.id)) || !cl.length) continue;
    const best = cl.slice().sort((a, b) => draw(a.id, o.id) - draw(b.id, o.id))[0]; T.get(best.id).push(o.id);
  }
  for (const s of cl) T.get(s.id).sort((a, b) => ON_SALE.indexOf(outfit(a)) - ON_SALE.indexOf(outfit(b)));
  return T;
}

// ---- the wardrobe ----
const LEADS = Object.keys(LEAD_AVATAR);
export const createWardrobe = () => Object.fromEntries(LEADS.map((k) => [k, { wear: null, own: [] }]));
const onSaleFor = (lead, id) => { const o = BY_ID.get(id); return !!(o && o.pass && o.lead === lead); };
export function buyOutfit(W, lead, id, o) {
  const w = W[lead]; if (!w || !onSaleFor(lead, id)) return { ok: false, total: 0, minutes: 0, wear: w ? w.wear : null };
  if (w.wear === id) return { ok: true, total: 0, minutes: 0, wear: id };
  if (w.own.includes(id)) { w.wear = id; return { ok: true, total: 0, minutes: pv('clothes_min_change'), wear: id }; }
  const total = outfitPrice(id);
  if (o.money() < total - 1e-9) return { ok: false, total, minutes: 0, wear: w.wear };
  o.pay(total, `${BY_ID.get(id).name}${o.where ? ', ' + o.where : ''}`);
  w.own.push(id); w.wear = id;
  return { ok: true, total, minutes: pv('clothes_min_buy'), wear: id };
}
export const saveWardrobe = (W) => Object.fromEntries(LEADS.map((k) => [k, { wear: W[k].wear, own: W[k].own.slice() }]));
export function loadWardrobe(d) {
  const W = createWardrobe(); if (!d) return W;
  for (const k of LEADS) {
    if (!d[k]) continue;
    W[k].own = [...new Set((d[k].own || []).filter((id) => onSaleFor(k, id)))];
    W[k].wear = d[k].wear && onSaleFor(k, d[k].wear) ? d[k].wear : null;
    if (W[k].wear && !W[k].own.includes(W[k].wear)) W[k].own.push(W[k].wear);
  }
  return W;
}
