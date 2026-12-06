// Looks: the leads dye their hair at a hairdresser and buy and wear sunglasses (opticians), a baseball cap, a straw sun
// hat and a bandana (clothes shops and haberdashers): one on the face and one on the head, each fitted to the lead's
// head and passed by the fit check (tools/fitcheck.py, data/looks.js; js/sim/economy/looks.js). The counters
// (systems/shops.js) list the colours with their price ("Wash it out" back to the lead's own) and the accessories with
// theirs, or "owned" / "wearing" (E puts it on). Buying pays through ctx.economy.pay; a colour moves the clock on by its
// salon time behind the shop's fade. C on foot cycles what the played lead wears on the head and face among what they
// own and nothing (the change shows after looks_wear_s). The dye recolours the hair in the lead's own material
// (js/render/characters.js setHair: no draw call); a hat presses the hair under it; everything worn is one mesh under
// the head bone (js/render/accessories.js: one draw call and its shadow, none when nothing is worn). What covers the
// face makes a witness's description of it weaker: the police adapter reads ctx.looks.cover(lead) (js/sim/police/
// knowledge.js applies it to the face term). Dyed hair changes nothing for the police (the research gives no figure).
// ?nolooks leaves it out; ?look=lena:blonde+cap+shades,nico:grey+hat sets them up at the start for review (and puts
// the items in their kit): colours black, dark_brown, chestnut, auburn, blonde, grey; cap, hat, bandana, shades (round),
// square (the square sunglasses), or any accessory id.
// Publishes: ctx.looks { hair(lead) -> dye id | null, worn(lead) -> { head, face }, owned(lead) -> [ids],
//   dye(lead, id | null) (no charge: for review and the story), wear(lead, id | null, slot) -> bool (owned items only),
//   cover(lead) -> 0..1, cycle(lead) }   (lead: 'lena' | 'nico', an index of ctx.leads or a lead)
// Reads: ctx.leads, ctx.active, ctx.lead(), ctx.shops (sell, panel), ctx.economy (money, pay), ctx.dialogue, ctx.simTime.
// Saves: looks { lena: { dye, head, face, own }, nico }.
import { lookMaterial, setHair } from '../../render/characters.js';
import { createWorn } from '../../render/accessories.js';
import { LEADS, LEAD_AV, DYE_IDS, ACC_IDS, dye, acc, dyePrice, accPrice, soldAt, coverOf, createKit, buyAcc, dyeHair, wear, cycle, saveKit, loadKit, onSale } from '../../sim/economy/looks.js';
import { KEEP } from '../../../data/looks.js';
import { pv } from '../../sim/params.js';

const eur = (v) => 'EUR ' + v.toFixed(2);
const ALIAS = { hat: 'sunhat', shades: 'shades_round', square: 'shades_square', glasses: 'shades_round' };

export function create(ctx) {
  const { q } = ctx;
  if (q.has('nolooks') || !ctx.leads) return {};
  const key = (l) => (typeof l === 'number' ? LEADS[l] : typeof l === 'string' ? l.toLowerCase() : l && l.name ? l.name.toLowerCase() : LEADS[ctx.active]);
  let K = createKit();
  // the leads' own material (dye and press) and their accessory mesh, made now so the shaders build at start
  const worn = LEADS.map((k, i) => { lookMaterial(ctx.leads[i].look); return createWorn(ctx.leads[i].look, LEAD_AV[k]); });
  let shown = false;
  const show = (k) => { if (shown) worn[LEADS.indexOf(k)].set(K[k].head, K[k].face); };
  const tint = (k) => setHair(ctx.leads[LEADS.indexOf(k)].look, K[k].dye ? dye(K[k].dye).hex : null, KEEP[LEAD_AV[k]]);

  // ---- the counters' rows (systems/shops.js item shape: stocked, label, buy) ----
  const money = (k) => ({ money: () => ctx.economy.money(k), pay: (v, what) => ctx.economy.pay(k, v, what) });
  const isTrade = (shop, t) => !!shop && (shop.trade || shop.type) === t;
  const dyeRow = (id) => ({
    id: 'lk_dye_' + (id || 'own'), name: id ? 'Colour: ' + dye(id).name.toLowerCase() : 'Wash it out (your own colour)', price: null, two: false,
    stocked: (shop) => isTrade(shop, 'hairdresser'),
    label: (lead) => { const k = key(lead); return K[k].dye === id ? (id ? 'your colour' : 'yours') : eur(dyePrice(id)); },
    buy(lead, shop) {
      const k = key(lead), had = K[k].dye === id, r = dyeHair(K, k, id, { ...money(k), where: shop ? shop.name : '' });
      if (!r.ok) return r;
      if (had) return { ...r, line: id ? 'That is your colour already.' : 'Your hair is your own colour.' };
      tint(k);
      return { ...r, line: id ? `${dye(id).name}: ${eur(r.total)} paid.` : `Washed out to your own colour: ${eur(r.total)} paid.` };
    },
  });
  const accRow = (id) => ({
    id: 'lk_' + id, name: acc(id).name, price: null, two: false,
    stocked: (shop) => soldAt(shop).acc.includes(id),
    label: (lead) => { const k = key(lead), a = acc(id); return K[k][a.slot] === id ? 'wearing' : K[k].own.includes(id) ? 'owned' : eur(accPrice(id)); },
    buy(lead, shop) {
      const k = key(lead), a = acc(id), was = K[k][a.slot] === id, had = K[k].own.includes(id);
      const r = buyAcc(K, k, id, { ...money(k), where: shop ? shop.name : '' });
      if (!r.ok) return r;
      show(k);
      return { ...r, line: was ? `You have the ${a.name.toLowerCase()} on.` : had ? `${a.name}: on.` : `${a.name}: ${eur(r.total)} paid. You wear it out of the shop.` };
    },
  });
  if (ctx.shops && ctx.shops.sell) {
    const heads = ACC_IDS.filter((id) => acc(id).slot === 'head').map(accRow), faces = ACC_IDS.filter((id) => acc(id).slot === 'face').map(accRow);
    ctx.shops.sell('other', [...DYE_IDS.map(dyeRow), dyeRow(null), ...faces, ...heads]);
    ctx.shops.sell('clothes', heads);
  }

  // ---- C on foot: the next of what they own on the head and face (and nothing), after a moment ----
  let pend = null;
  ctx.onKey('KeyC', () => {
    const L = ctx.lead(), k = key(ctx.active);
    if (!L || L.car || L.ride || pend || (ctx.shops && ctx.shops.panel && ctx.shops.panel()) || (ctx.dialogue && ctx.dialogue.active && ctx.dialogue.active())) return;
    if (K[k].own.length) pend = { k, at: ctx.simTime + pv('looks_wear_s') };
  });

  const api = {
    hair: (l) => K[key(l)].dye, worn: (l) => ({ head: K[key(l)].head, face: K[key(l)].face }), owned: (l) => K[key(l)].own.slice(),
    dye(l, id) { const k = key(l); if (id && !dye(id)) return false; K[k].dye = id || null; tint(k); return true; },
    wear(l, id, slot) { const k = key(l), ok = wear(K, k, id, slot || (id && acc(id) ? acc(id).slot : null)); if (ok) show(k); return ok; },
    cover: (l) => { const w = K[key(l)]; return w ? coverOf(w.head, w.face) : 0; },
    cycle(l) { const k = key(l), r = cycle(K, k); show(k); return r; },
    get pending() { return pend ? pend.k : null; },
  };
  ctx.looks = api;
  if (ctx.expose) ctx.expose({ looks: api });

  // ?look=lena:blonde+cap+shades,nico:grey+hat: set up at start (and kept in the kit), whatever a save says
  const forced = new Set();
  for (const part of (q.get('look') || '').split(',')) {
    const [who, list] = part.split(':'); const k = key(who || ''); if (!K[k] || !list) continue;
    forced.add(k);
    for (const t of list.split(/[+ ]/)) {
      if (DYE_IDS.includes(t)) { K[k].dye = t; continue; }
      const id = ALIAS[t] || t; if (!onSale(id)) continue;
      if (!K[k].own.includes(id)) K[k].own.push(id); K[k][acc(id).slot] = id;
    }
    tint(k);
  }

  return {
    // the meshes keep their stand-in for the first frames (the shaders build with it), then show what is worn;
    // a C pressed shows its change once the moment has passed
    frame() {
      if (!shown) { if (ctx.frames < 3) return; shown = true; for (const k of LEADS) show(k); return; }
      if (pend && ctx.simTime >= pend.at) { const k = pend.k; pend = null; cycle(K, k); show(k); }
    },
    save: () => ({ looks: saveKit(K) }),
    load(data) {
      const d = data && data.looks; if (!d) return;
      const S = loadKit(d);
      for (const k of LEADS) if (d[k] && !forced.has(k)) { K[k] = S[k]; tint(k); show(k); }
    },
    stats: () => ({ looksWorn: LEADS.reduce((n, k) => n + (K[k].head ? 1 : 0) + (K[k].face ? 1 : 0), 0), looksDyed: LEADS.filter((k) => K[k].dye).length }),
  };
}
