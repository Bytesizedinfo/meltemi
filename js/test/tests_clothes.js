// Clothes tests (js/sim/economy/outfits.js, data/outfits.js baked by tools/clipcheck.py): the bake is current (its
// thresholds are the registry's and every pass or fail follows from them), only outfits that passed are on sale and each
// has a name, a kind and a police colour, prices are the sum of their rows, every clothes shop has stock for both leads
// and the whole range is on sale somewhere, buying refuses when short and keeps the wardrobe through a save, and a
// profile built from descriptions of one outfit scores lower against the lead in another colour.
import { pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { CLIP, OUTFIT_TABLE } from '../../data/outfits.js';
import { OUTFITS, ON_SALE, outfitPrice, ownColour, stockTable, clipPass, CLIP_IDS, LEAD_AVATAR, createWardrobe, buyOutfit, saveWardrobe, loadWardrobe } from '../sim/economy/outfits.js';
import { price, PRICE_IDS } from '../sim/economy/prices.js';
import { createWallet, money, pay, earn } from '../sim/economy/wallet.js';
import { buildShops } from '../sim/economy/shops.js';
import { COLOURS, describe, createKnowledge, matchScore } from '../sim/police/knowledge.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { shopLights } from '../render/facades.js';

let SHOPS = null;
const shopsOf = () => SHOPS || (SHOPS = buildShops(shopLights(unpackTown(TOWN))));
const KINDS = ['casual', 'smart', 'work', 'sport'];
// brand and retailer words of the price research (and a few more): never in the game's own names
const BRANDS = ['levi', 'nike', 'adidas', 'zara', 'h&m', 'ovs', 'benetton', 'decathlon', 'zalando', 'garnier', 'oreal', 'new era', 'solognac', 'barts', 'polaroid', 'gucci', 'prada', 'armani'];
const CL_ROWS = PRICE_IDS.filter((id) => id.startsWith('cl_')).map((id) => 'eur_' + id);

export const TESTS_CLOTHES = [
  {
    name: 'clothes_bake_current', tag: 'F', covers: CLIP_IDS,
    run() {
      // data/outfits.js was baked with today's thresholds, and every pass or fail in it follows from them; each lead's
      // candidates were posed through walk, run, idle and talk (or listen); the authored table names exactly those
      // that passed. Fix: python -I tools/clipcheck.py
      const limits = CLIP ? CLIP_IDS.filter((k) => CLIP.limits[k] !== pv(k)) : ['no bake'];
      const flips = []; let n = 0;
      for (const L of Object.values((CLIP && CLIP.leads) || {})) for (const m of L.list) { n++; if (clipPass(m) !== m.pass) flips.push(m.id); }
      const clipsOk = CLIP && Object.values(CLIP.leads).every((L) => ['walk', 'run', 'idle'].every((c) => L.clips.includes(c)) && (L.clips.includes('talk') || L.clips.includes('listen')));
      const passed = OUTFITS.filter((o) => o.pass).map((o) => o.id).sort(), named = Object.keys(OUTFIT_TABLE).sort();
      const pass = !!CLIP && !limits.length && !flips.length && clipsOk && n > 0 && JSON.stringify(passed) === JSON.stringify(named) && Object.keys(CLIP.leads).sort().join() === Object.values(LEAD_AVATAR).sort().join();
      return { pass, info: { candidates: n, passed: passed.length, changedLimits: limits, passFlips: flips, unnamed: passed.filter((id) => !named.includes(id)), namedButFailed: named.filter((id) => !passed.includes(id)), fix: pass ? undefined : 'python -I tools/clipcheck.py' } };
    },
  },
  {
    name: 'clothes_on_sale_passed', tag: 'F', covers: [],
    run() {
      // every outfit on sale passed the clipping check and every failed one is not on sale; each on sale has an original
      // name (no brand), a kind and a colour the police use; both leads have some; their own clothes have a colour
      const bad = ON_SALE.filter((o) => !o.pass || !KINDS.includes(o.kind) || !COLOURS.includes(o.colour) || !o.name || o.name === o.id || BRANDS.some((b) => o.name.toLowerCase().includes(b)));
      const failedOnSale = OUTFITS.filter((o) => !o.pass && ON_SALE.includes(o));
      const per = Object.fromEntries(Object.keys(LEAD_AVATAR).map((k) => [k, ON_SALE.filter((o) => o.lead === k).length]));
      const pass = !bad.length && !failedOnSale.length && Object.values(per).every((v) => v >= 3) && COLOURS.includes(ownColour('lena')) && COLOURS.includes(ownColour('nico'));
      return { pass, info: { onSale: per, failed: OUTFITS.filter((o) => !o.pass).map((o) => o.id), bad: bad.map((o) => o.id), own: { lena: ownColour('lena'), nico: ownColour('nico') }, sample: ON_SALE.slice(0, 3).map((o) => `${o.name} (${o.kind}, ${o.colour})`) } };
    },
  },
  {
    name: 'clothes_prices', tag: 'F', covers: CL_ROWS,
    run() {
      // an outfit's price is the sum of its rows (each a data/prices.js row), to the cent; every clothes row is used
      const wrong = ON_SALE.filter((o) => !o.rows.length || o.rows.some((r) => !PRICE_IDS.includes(r)) || Math.abs(outfitPrice(o.id) - o.rows.reduce((s, r) => s + price(r), 0)) > 0.005);
      const used = new Set(ON_SALE.flatMap((o) => o.rows)), unused = CL_ROWS.filter((id) => !used.has(id.slice(4)));
      const ps = ON_SALE.map((o) => outfitPrice(o.id));
      return { pass: !wrong.length && !unused.length, info: { wrong: wrong.map((o) => o.id), unused, cheapest: Math.min(...ps), dearest: Math.max(...ps), table: Object.fromEntries(ON_SALE.map((o) => [o.id, outfitPrice(o.id)])) } };
    },
  },
  {
    name: 'clothes_stock', tag: 'F', covers: ['clothes_stock_share', 'clothes_stock_min'],
    run() {
      // each clothes shop has at least clothes_stock_min outfits for each lead, the whole range is on sale somewhere,
      // shops differ, and about clothes_stock_share of the range is in each; the same island stocks the same shops
      const S = shopsOf(), cl = S.filter((s) => s.type === 'clothes'), T = stockTable(S), min = pv('clothes_stock_min');
      const short = cl.filter((s) => Object.keys(LEAD_AVATAR).some((k) => T.get(s.id).filter((id) => ON_SALE.find((o) => o.id === id).lead === k).length < min)).map((s) => s.id);
      const nowhere = ON_SALE.filter((o) => !cl.some((s) => T.get(s.id).includes(o.id))).map((o) => o.id);
      const kinds = new Set(cl.map((s) => T.get(s.id).join())), share = cl.reduce((a, s) => a + T.get(s.id).length, 0) / (cl.length * ON_SALE.length);
      const again = stockTable(S), same = cl.every((s) => again.get(s.id).join() === T.get(s.id).join());
      const pass = cl.length > 0 && !short.length && !nowhere.length && kinds.size > cl.length / 2 && Math.abs(share - pv('clothes_stock_share')) < 0.15 && same;
      return { pass, info: { clothesShops: cl.length, distinctStocks: kinds.size, meanShare: +share.toFixed(2), short, nowhere, example: cl.slice(0, 2).map((s) => `${s.name}: ${T.get(s.id).join(' ')}`) } };
    },
  },
  {
    name: 'clothes_buy_and_wardrobe', tag: 'F', covers: ['clothes_min_buy', 'clothes_min_change'],
    run() {
      // a purchase is paid in full or refused (the wallet untouched when short); a bought outfit is worn and kept; one
      // owned changes back in clothes_min_change; the wardrobe survives a save and load (as JSON); another lead's outfit
      // or one not on sale is refused
      const lena = ON_SALE.find((o) => o.lead === 'lena'), nico = ON_SALE.find((o) => o.lead === 'nico'), p = outfitPrice(lena.id);
      const Wl = createWallet({ lena: p - 0.01, nico: 1000 }), W = createWardrobe(), o = (k) => ({ money: () => money(Wl, k), pay: (v, what) => pay(Wl, k, v, what), where: 'Moda la Vela' });
      const short = buyOutfit(W, 'lena', lena.id, o('lena')), afterShort = money(Wl, 'lena');
      earn(Wl, 'lena', 0.01, 'a cent more');
      const m0 = money(Wl, 'lena'), ok = buyOutfit(W, 'lena', lena.id, o('lena')), m1 = money(Wl, 'lena');
      const wrongLead = buyOutfit(W, 'lena', nico.id, o('lena')), notOnSale = buyOutfit(W, 'nico', OUTFITS.find((x) => !x.pass && x.lead === 'nico').id, o('nico'));
      W.lena.wear = null; const change = buyOutfit(W, 'lena', lena.id, o('lena'));
      const back = loadWardrobe(JSON.parse(JSON.stringify(saveWardrobe(W)))), junk = loadWardrobe({ lena: { wear: 'zz9', own: ['zz9', nico.id] } });
      const pass = !short.ok && Math.abs(short.total - p) < 1e-9 && Math.abs(afterShort - (p - 0.01)) < 1e-9 && ok.ok && Math.abs(m0 - m1 - p) < 0.005 && ok.minutes === pv('clothes_min_buy')
        && W.lena.own.includes(lena.id) && !wrongLead.ok && !notOnSale.ok && change.ok && change.total === 0 && change.minutes === pv('clothes_min_change')
        && back.lena.wear === lena.id && back.lena.own.join() === W.lena.own.join() && junk.lena.wear === null && !junk.lena.own.length;
      return { pass, info: { outfit: lena.name, price: p, short: short.ok, paid: +(m0 - m1).toFixed(2), minutes: [ok.minutes, change.minutes], saved: saveWardrobe(W).lena, loaded: back.lena } };
    },
  },
  {
    name: 'clothes_police_description', tag: 'S', covers: [],
    run() {
      // what a lead wears is what a witness describes: a profile built from witnesses who saw Lena in her own clothes
      // scores lower against her in an outfit of another colour (the brain's own matching, no new rule), in daylight at 15 m
      const other = ON_SALE.find((o) => o.lead === 'lena' && o.colour !== ownColour('lena'));
      const rng = makeRng(7), K = createKnowledge(), truth = { who: null, sex: 'f', outfit: ownColour('lena'), vkind: null, vcolour: null, plate: null };
      for (let i = 0; i < 6; i++) K.merge(describe(rng, truth, { d: 12, lux: 10000, role: 'witness' }), 1);
      const look = (outfit) => ({ who: 'Lena', sex: 'f', outfit, vkind: null, vcolour: null, plate: null });
      const same = matchScore(K.profile, look(ownColour('lena')), 15, 10000), changed = matchScore(K.profile, look(other.colour), 15, 10000);
      return { pass: K.profile.outfit === ownColour('lena') && changed < same - 0.05, info: { profileOutfit: K.profile.outfit, confidence: +K.profile.outfitC.toFixed(2), own: ownColour('lena'), other: `${other.name} (${other.colour})`, scoreOwn: +same.toFixed(3), scoreOther: +changed.toFixed(3), threshold: pv('match_threshold') } };
    },
  },
];
