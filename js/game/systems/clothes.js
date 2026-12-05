// Clothes: the leads buy and wear other clothes. Every outfit on sale passed the clipping check (tools/clipcheck.py,
// baked into data/outfits.js; js/sim/economy/outfits.js). Each of the town's clothes shops carries a seeded part of the
// range for each lead (stockTable); its counter (systems/shops.js) lists the played lead's outfits in that shop with the
// price, or "owned" (E changes into it), and "Your own clothes". Buying pays through ctx.economy.pay, wears the outfit
// and keeps it in the lead's wardrobe; the minutes (clothes_min_buy, or clothes_min_change for one already owned) pass
// on the clock behind the shop's fade, which also hides the load of the clothes (js/render/characters.js setBody). What
// a lead wears is what a witness describes: ctx.police.setOutfit(name, colour) on every change, and the police adapter
// reads ctx.clothes.colour(lead) (their own clothes have a colour too). ?noclothes leaves it out; ?wear=lena:f02,nico:m03
// dresses them at start for review (and puts those in their wardrobes); ?clothesdemo=walk (with &foot)
// films the played lead walking toward the camera (put 6 m on from where Lena stood at the 50th frame; &hold keeps
// W held and puts them back every 8 s, for profiling).
// Publishes: ctx.clothes { wearing(lead) -> outfit id | null, owned(lead) -> [ids], wear(lead, id | null) -> Promise<bool>,
//   stock(shop) -> [outfit ids], colour(lead) -> the police's colour of what they wear, price(id), lastMs (the last
//   change's load) }
//   (lead: 'lena' | 'nico', an index of ctx.leads or a lead)
// Reads: ctx.leads, ctx.active, ctx.shops (list, sell), ctx.economy (money, pay), ctx.police (setOutfit), ctx.expose.
// Saves: clothes { lena: { wear, own }, nico: { wear, own } }.
import { setBody } from '../../render/characters.js';
import { ON_SALE, outfit, outfitPrice, ownColour, stockTable, createWardrobe, buyOutfit, saveWardrobe, loadWardrobe } from '../../sim/economy/outfits.js';
import { pv } from '../../sim/params.js';

const LEADS = ['lena', 'nico'];
const eur = (v) => 'EUR ' + v.toFixed(2);

export function create(ctx) {
  const { q } = ctx;
  if (q.has('noclothes') || !ctx.leads) return {};
  const key = (l) => (typeof l === 'number' ? LEADS[l] : typeof l === 'string' ? l.toLowerCase() : l && l.name ? l.name.toLowerCase() : LEADS[ctx.active]);
  let W = createWardrobe();
  const T = stockTable(ctx.shops ? ctx.shops.list() : []);
  const valid = (k, id) => { const o = outfit(id); return !!(o && o.pass && o.lead === k); };
  const colour = (l) => { const k = key(l), w = W[k] && W[k].wear; return w ? outfit(w).colour : ownColour(k); };
  const tell = (k) => { if (ctx.police && ctx.police.setOutfit) ctx.police.setOutfit(k === 'lena' ? 'Lena' : 'Nico', colour(k)); };

  async function wear(l, id) {
    const k = key(l); if (!W[k] || (id && !valid(k, id))) return false;
    W[k].wear = id || null; tell(k);
    const L = ctx.leads[LEADS.indexOf(k)], t0 = performance.now();
    if (L && L.look) await setBody(L.look, id || null);
    api.lastMs = Math.round(performance.now() - t0);
    return true;
  }

  // ---- the counter's rows (systems/shops.js item shape: stocked, label, buy) ----
  const item = (o) => ({
    id: 'cl_' + o.id, name: o.name, price: null, two: false,
    stocked: (shop, lead) => key(lead) === o.lead && (T.get(shop.id) || []).includes(o.id),
    label: (lead) => { const k = key(lead); return W[k].wear === o.id ? 'wearing' : W[k].own.includes(o.id) ? 'owned' : eur(outfitPrice(o.id)); },
    buy(lead, shop) {
      const k = key(lead), was = W[k].wear, had = W[k].own.includes(o.id);
      const r = buyOutfit(W, k, o.id, { money: () => ctx.economy.money(k), pay: (v, what) => ctx.economy.pay(k, v, what), where: shop ? shop.name : '' });
      if (!r.ok) return r;
      if (was === o.id) return { ...r, line: `You have ${o.name.toLowerCase()} on.` };
      wear(k, o.id);
      return { ...r, line: had ? `Changed into: ${o.name.toLowerCase()}.` : `${o.name}: ${eur(r.total)} paid. You wear them out of the shop.` };
    },
  });
  const own = {
    id: 'cl_own', name: 'Your own clothes', price: null, two: false,
    label: (lead) => (W[key(lead)].wear ? 'change' : 'wearing'),
    buy(lead) {
      const k = key(lead);
      if (!W[k].wear) return { ok: true, total: 0, minutes: 0, line: 'You have your own clothes on.' };
      wear(k, null); return { ok: true, total: 0, minutes: pv('clothes_min_change'), line: 'Back in your own clothes.' };
    },
  };
  if (ctx.shops && ctx.shops.sell) ctx.shops.sell('clothes', [...ON_SALE.map(item), own]);

  const api = {
    wearing: (l) => W[key(l)].wear, owned: (l) => W[key(l)].own.slice(), wear, colour, lastMs: 0, price: (id) => outfitPrice(id),
    stock: (shop) => (T.get(shop && shop.id) || []).slice(),
  };
  ctx.clothes = api;
  if (ctx.expose) ctx.expose({ clothes: api });

  // ?wear=lena:f02,nico:m03: dressed at start (and kept in the wardrobe), whatever a save says
  const forced = new Set();
  for (const part of (q.get('wear') || '').split(',')) {
    const [who, id] = part.split(':'); const k = key(who || '');
    if (W[k] && valid(k, id)) { forced.add(k); if (!W[k].own.includes(id)) W[k].own.push(id); wear(k, id); }
  }
  for (const k of LEADS) if (!forced.has(k)) tell(k);

  // ?clothesdemo=walk (with &foot): review shots of a lead walking toward the camera; the played lead
  // (Tab) is put 6 m on from where Lena stood at the 50th frame, and a conversation shot (ctx.cam.shot) tracks 3.6 m ahead of them
  const demo = q.get('clothesdemo') === 'walk' ? { at: null, who: -1, hold: q.has('hold'), t: 0, shot: { p: { x: 0, y: 0, z: 0 }, t: { x: 0, y: 0, z: 0 }, f: 3.6, cut: true } } : null;
  function demoFrame() {
    const L = ctx.lead(); if (!L || L.car || L.ride || ctx.frames < 50 || !ctx.cam) return;
    if (!demo.at) {   // 6 m on from where Lena stood, clear of her car
      const f = L.walker.feet(), y = L.walker.state.yaw, turn = q.has('turn'), d = turn ? 11 : 6, x = f.x + Math.sin(y) * d, z = f.z + Math.cos(y) * d;
      demo.at = { x, y: ctx.isl ? ctx.isl.height(x, z) : f.y, z, yaw: turn ? y + Math.PI : y };   // &turn: walking back out to the lamps
    }
    if (demo.hold) {   // &hold (profiling): W held, and back to the start every 8 s
      ctx.keys.add('KeyW'); demo.t += 1; if (demo.t > 480) { demo.t = 0; demo.who = -1; }
    }
    if (demo.who !== ctx.active) {
      demo.who = ctx.active; const a = demo.at; L.walker.place(a.x, a.y + 0.1, a.z, a.yaw); L.prev = L.walker.feet(); L.cur = { ...L.prev };
      ctx.cam.yaw = a.yaw; demo.shot.cut = true;
    }
    const f = L.cur, y = demo.at.yaw, S = demo.shot;
    S.p.x = f.x + Math.sin(y) * 3.8 - Math.cos(y) * 0.8; S.p.z = f.z + Math.cos(y) * 3.8 + Math.sin(y) * 0.8;
    S.p.y = Math.max(f.y, ctx.isl ? ctx.isl.height(S.p.x, S.p.z) : f.y) + 1.35;   // above the street where the camera stands (lanes climb)
    S.t.x = f.x; S.t.y = f.y + 1.05; S.t.z = f.z; ctx.cam.shot = S; ctx.cam.yaw = y;
  }

  return {
    frame: demo ? demoFrame : undefined,
    save: () => ({ clothes: saveWardrobe(W) }),
    load(data) {
      const d = data && data.clothes; if (!d) return;
      const S = loadWardrobe(d);
      for (const k of LEADS) if (d[k] && !forced.has(k)) { W[k] = S[k]; wear(k, S[k].wear); }
    },
    stats: () => ({ clothesWorn: LEADS.filter((k) => W[k].wear).length, clothesMs: api.lastMs }),
  };
}
