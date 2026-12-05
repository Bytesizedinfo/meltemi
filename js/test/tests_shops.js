// Shop tests (js/sim/economy/shops.js, the week's hours in js/sim/world/lighting.js): the type mix of the island's
// shopfronts against OSM's 43 shops, names (none repeated within 150 m, none of the avoided words), the hours of each
// type on a weekday, a Saturday, a Sunday, a summer evening and off-season days, nextChange against shopOpen, lit means
// open for every opening over 24 hours, the purchase (refused when short, a meal for two charged twice with the leisure
// counted once), the price rows of every item and the nearest-opening grid.
import { pv } from '../sim/params.js';
import { openShare } from '../sim/world/lighting.js';
import { buildShops, shopOpen, nextChange, shopGrid, ITEM, goodsTable, consume } from '../sim/economy/shops.js';
import { price, PRICE_IDS } from '../sim/economy/prices.js';
import { createWallet, money, pay, earn, ledger } from '../sim/economy/wallet.js';
import { createState } from '../sim/social/state.js';
import { addDays } from '../sim/calendar.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { shopLights } from '../render/facades.js';
import { ITEMS, GOODS, AVOID } from '../../data/shops.js';
import { within } from './util.js';

let SHOPS = null;
const shopsOf = () => SHOPS || (SHOPS = buildShops(shopLights(unpackTown(TOWN))));
const D = (y, m, d) => ({ y, m, d });
const WED = D(2026, 7, 15), SAT = D(2026, 7, 18), SUN = D(2026, 7, 19), JAN_EVEN = D(2026, 1, 14), JAN_ODD = D(2026, 1, 13);
const at = (h, mm = 0) => h * 60 + mm;
const MIN_IDS = ITEMS.map((r) => 'shop_min_' + r[0]);

export const TESTS_SHOPS = [
  {
    name: 'shops_type_mix', tag: 'S', covers: ['shop_types', 'shop_min_trades'],
    run() {
      // every opening is a shop; kind 2 in OSM's 7 : 5 : 5 : 4 : 22 of 43 (within three binomial sigmas), at least one
      // hairdresser and one pharmacy among the untyped; kinds 3 and 4 are restaurants and bars
      const S = shopsOf(), L = shopLights(unpackTown(TOWN)), K2 = S.filter((s) => s.kind === 2), T = pv('shop_types'), tot = T.reduce((a, b) => a + b, 0);
      const names = ['supermarket', 'convenience', 'clothes', 'bakery', 'other'], n = K2.length, c = names.map((t) => K2.filter((s) => s.type === t).length);
      const sig = c.map((v, k) => { const p = T[k] / tot; return +((v - n * p) / Math.sqrt(n * p * (1 - p))).toFixed(2); });
      const trades = {}; for (const s of K2) if (s.trade) trades[s.trade] = (trades[s.trade] || 0) + 1;
      const kindsOk = S.every((s) => (s.kind === 3 ? s.type === 'restaurant' : s.kind === 4 ? s.type === 'bar' : names.includes(s.type)) && s.label);
      const pass = S.length === L.length && kindsOk && sig.every((z) => Math.abs(z) < 3) && trades.hairdresser >= pv('shop_min_trades') && trades.pharmacy >= pv('shop_min_trades') && new Set(S.map((s) => s.id)).size === S.length;
      return { pass, info: { shops: S.length, kind2: n, counts: Object.fromEntries(names.map((t, k) => [t, c[k]])), sigmas: sig, restaurants: S.filter((s) => s.kind === 3).length, bars: S.filter((s) => s.kind === 4).length, trades } };
    },
  },
  {
    name: 'shops_names', tag: 'F', covers: ['shop_name_gap'],
    run() {
      // every shop named, no name twice within shop_name_gap, none with an avoided word; the same island gives the same
      // ids, types and names
      const S = shopsOf(), gap = pv('shop_name_gap'); let dup = null;
      for (let i = 0; i < S.length && !dup; i++) for (let j = i + 1; j < S.length; j++) if (S[i].name === S[j].name && Math.hypot(S[i].x - S[j].x, S[i].z - S[j].z) < gap) { dup = [S[i].name, S[i].id, S[j].id]; break; }
      const avoided = S.filter((s) => AVOID.some((a) => s.name.toLowerCase().includes(a))).map((s) => s.name), unnamed = S.filter((s) => !s.name || s.name.includes(s.id)).length;
      const again = buildShops(shopLights(unpackTown(TOWN))), same = again.every((s, i) => s.id === S[i].id && s.name === S[i].name && s.type === S[i].type && s.trade === S[i].trade);
      return { pass: !dup && !avoided.length && !unnamed && same, info: { distinctNames: new Set(S.map((s) => s.name)).size, duplicateNear: dup, avoided, unnamed, stable: same, sample: S.slice(0, 5).map((s) => `${s.name} (${s.label})`) } };
    },
  },
  {
    name: 'shops_hours_by_type', tag: 'S', covers: ['shop_hours', 'super_hours', 'shop_sat_hours', 'shop_close_summer', 'season_from', 'season_to', 'offseason_from', 'offseason_to', 'rest_alt_share', 'restaurant_hours', 'bar_open', 'bar_close'],
    run() {
      // times at least 25 minutes from any nominal hour (each shop's own is within 20 of it): small shops 09-13 and 17-20
      // (summer to 22:30), Saturday the morning only; supermarkets 08:00-20:30 (summer 23:00); no shop on Sunday;
      // restaurants lunch and dinner every day, the alternating ones shut on an even off-season day; bars 07-01
      const S = shopsOf(), bad = [];
      const want = (s, date, minute, open, why) => { if (shopOpen(s, date, minute) !== open) bad.push(`${s.type}/${s.cls} ${why}`); };
      const types = {}; for (const s of S) { const k = s.type + s.cls; if (!types[k]) types[k] = s; }
      for (const s of S) {
        if (s.kind === 2 && s.cls === 1) {
          for (const [d, m, o, w] of [[JAN_EVEN, at(10, 30), 1, 'jan 10:30'], [JAN_EVEN, at(18, 30), 1, 'jan 18:30'], [JAN_EVEN, at(8), 0, 'jan 08:00'], [JAN_EVEN, at(14, 30), 0, 'lunch'], [JAN_EVEN, at(21), 0, 'jan 21:00'],
            [WED, at(21, 30), 1, 'summer 21:30'], [WED, at(23, 15), 0, 'summer 23:15'], [SAT, at(10, 30), 1, 'sat 10:30'], [SAT, at(18, 30), 0, 'sat 18:30'], [SUN, at(10, 30), 0, 'sun 10:30'], [SUN, at(18, 30), 0, 'sun 18:30']]) want(s, d, m, !!o, w);
        } else if (s.kind === 2) {
          for (const [d, m, o, w] of [[JAN_EVEN, at(8, 30), 1, 'jan 08:30'], [JAN_EVEN, at(14, 30), 1, 'jan 14:30'], [JAN_EVEN, at(20), 1, 'jan 20:00'], [JAN_EVEN, at(7, 30), 0, 'jan 07:30'], [JAN_EVEN, at(21), 0, 'jan 21:00'],
            [WED, at(22, 30), 1, 'summer 22:30'], [WED, at(23, 30), 0, 'summer 23:30'], [SAT, at(14, 30), 1, 'sat 14:30'], [SUN, at(10, 30), 0, 'sun 10:30']]) want(s, d, m, !!o, w);
        } else if (s.kind === 3) {
          for (const d of [WED, SAT, SUN, JAN_ODD]) { want(s, d, at(13, 30), true, 'lunch'); want(s, d, at(21), true, 'dinner'); want(s, d, at(17), false, '17:00'); want(s, d, at(11, 30), false, '11:30'); want(s, d, at(3), false, '03:00'); }
          want(s, JAN_EVEN, at(13, 30), s.cls === 0, 'off-season even day');
        } else {
          for (const d of [WED, SUN, JAN_EVEN]) { want(s, d, at(8), true, '08:00'); want(s, d, at(23, 30), true, '23:30'); want(s, d, at(0, 30), true, '00:30'); want(s, d, at(3), false, '03:00'); want(s, d, at(6), false, '06:00'); }
        }
      }
      const R = S.filter((s) => s.kind === 3), alt = R.filter((s) => s.cls === 1).length / R.length;
      const typesHad = Object.keys(types).sort();
      return { pass: !bad.length && within(alt, pv('rest_alt_share') - 0.08, pv('rest_alt_share') + 0.08), info: { failures: bad.slice(0, 8), nFailures: bad.length, alternatingShare: +alt.toFixed(3), classes: typesHad } };
    },
  },
  {
    name: 'shops_next_change', tag: 'F', covers: [],
    run() {
      // from any minute, nextChange names the first minute the state differs (sampled on the 5-minute grid the hours keep)
      const S = shopsOf().filter((s, i) => i % 20 === 0), out = [0, 0, 0], bad = [];
      const openAbs = (s, d, t) => { const k = Math.floor(t / 1440); addDays(d.y, d.m, d.d, k, out); return shopOpen(s, { y: out[0], m: out[1], d: out[2] }, t - k * 1440); };
      let checks = 0;
      for (const s of S) for (const d of [WED, SAT, JAN_EVEN]) for (let m = 0; m < 1440; m += 53) {
        const now = shopOpen(s, d, m), n = nextChange(s, d, m); checks++;
        if (!n) { bad.push(`${s.id} none`); continue; }
        if (n.open === now || openAbs(s, d, n.at) !== n.open || openAbs(s, d, n.at - 0.5) !== now) { bad.push(`${s.id} ${m} -> ${n.at}`); continue; }
        for (let t = Math.ceil((m + 0.01) / 5) * 5; t < n.at; t += 5) if (openAbs(s, d, t) !== now) { bad.push(`${s.id} ${m} early change at ${t}`); break; }
      }
      return { pass: !bad.length && checks > 1000, info: { shops: S.length, checks, failures: bad.slice(0, 6) } };
    },
  },
  {
    name: 'shops_lit_is_open', tag: 'F', covers: ['close_spread', 'hours_step'],
    run() {
      // the one truth: for every opening on the island and every minute of the day, the facade lights it (frac below its
      // kind's openShare for the date) exactly when the shop is open: a summer weekday, Saturday, Sunday, an off-season
      // even and odd day, the Monday after Sunday's night and a November Saturday
      const S = shopsOf(), dates = [WED, SAT, SUN, JAN_EVEN, JAN_ODD, D(2026, 7, 20), D(2026, 11, 7)], sh = [0, 0, 0, 0, 0];
      let bad = 0, n = 0, margin = 1, sun2100 = null;
      for (const d of dates) for (let t = 0; t < 1440; t++) {
        for (let k = 2; k <= 4; k++) sh[k] = openShare(k, t, d);
        for (const s of S) { const lit = s.frac < sh[s.kind]; if (lit !== shopOpen(s, d, t)) bad++; n++; margin = Math.min(margin, Math.abs(s.frac - sh[s.kind])); }
        if (d === SUN && t === 21 * 60) sun2100 = [2, 3, 4].map((k) => +sh[k].toFixed(2));
      }
      // bars keep one window every day, so at noon the week's share and the legacy (no calendar) curve agree
      const legacy = Math.abs(openShare(4, at(12), WED) - openShare(4, at(12))) < 1e-9;
      return { pass: bad === 0 && legacy && margin > 1e-6, info: { checked: n, mismatches: bad, smallestFracMargin: +margin.toExponential(2), sundayAt2100: { shops: sun2100[0], restaurants: sun2100[1], bars: sun2100[2] } } };
    },
  },
  {
    name: 'shops_purchase', tag: 'F', covers: [...MIN_IDS, 'r3_together', 'r3_factor'],
    run() {
      // refused when short (nothing charged), charged and on the ledger when not; a meal for two is two meals paid by the
      // buyer, all or nothing, and its minutes count once as the leads' leisure (relations.js leisure, the story's rule)
      const W = createWallet({ lena: 1.0, nico: 0 }), acct = (w, l) => ({ money: () => money(w, l), pay: (v, what) => pay(w, l, v, what), where: 'Bar la Vela' });
      const r0 = consume(ITEM.espresso, acct(W, 'lena')), short = !r0.ok && money(W, 'lena') === 1.0 && ledger(W, 'lena').length === 0;
      earn(W, 'lena', 9, 'test'); const r1 = consume(ITEM.espresso, acct(W, 'lena')), last = ledger(W, 'lena').slice(-1)[0];
      const charged = r1.ok && Math.abs(money(W, 'lena') - (10 - price('espresso'))) < 1e-9 && last.c === -Math.round(price('espresso') * 100) && r1.minutes === pv('shop_min_espresso');
      const S = createState(), W2 = createWallet({ lena: 100, nico: 50 }), L0 = ledger(W2, 'lena').length;
      const r2 = consume(ITEM.meal, { ...acct(W2, 'lena'), n: 2, S, together: true });
      const h = (S.leisure['lena>nico'] || { h: 0 }).h, hn = (S.leisure['nico>lena'] || { h: 0 }).h;
      const two = r2.ok && Math.abs(money(W2, 'lena') - (100 - 2 * price('meal'))) < 1e-9 && money(W2, 'nico') === 50 && ledger(W2, 'lena').length === L0 + 2
        && Math.abs(h - pv('shop_min_meal') / 60 * pv('r3_factor')) < 1e-9 && Math.abs(hn - h) < 1e-9;
      const W3 = createWallet({ lena: price('meal') * 1.5 }), r3 = consume(ITEM.meal, { ...acct(W3, 'lena'), n: 2 }), allOrNothing = !r3.ok && money(W3, 'lena') === price('meal') * 1.5;
      const S2 = createState(); consume(ITEM.espresso, { ...acct(createWallet({ lena: 5 }), 'lena'), S: S2, together: false }); const alone = !S2.leisure['lena>nico'];
      return { pass: short && charged && two && allOrNothing && alone, info: { refusedWhenShort: short, charged, mealForTwo: { paid: r2.total, leisureHours: +h.toFixed(3), entries: ledger(W2, 'lena').length - L0 }, allOrNothing, aloneNoLeisure: alone } };
    },
  },
  {
    name: 'shops_prices', tag: 'S', covers: ['eur_bread', 'eur_water', 'eur_sandwich', 'eur_espresso', 'eur_cappuccino', 'eur_pastry', 'eur_meal'],
    run() {
      // every item a type sells is a row of the price table and has its minutes registered; the new rows are estimates
      // inside their ranges and in the order a counter would charge them (water < bread < sandwich < meal)
      const G = goodsTable(), ids = [...new Set(Object.values(GOODS).flat())];
      const missing = ids.filter((id) => !PRICE_IDS.includes(id) || !ITEM[id] || !(pv(ITEM[id].minutes) > 0));
      const typed = Object.values(G).every((l) => l.every((it) => it && it.price && PRICE_IDS.includes(it.price)));
      const order = price('water') < price('bread') && price('bread') < price('sandwich') && price('sandwich') < price('meal') && price('espresso') < price('cappuccino');
      return { pass: !missing.length && typed && order, info: { items: ids, missing, prices: Object.fromEntries(ids.map((id) => [id, price(id)])), minutes: Object.fromEntries(ids.map((id) => [id, pv('shop_min_' + id)])) } };
    },
  },
  {
    name: 'shops_near_grid', tag: 'F', covers: ['shop_reach'],
    run() {
      // the grid's nearest opening equals a search over all of them, for points round the openings and between
      const S = shopsOf(), G = shopGrid(S), r = pv('shop_reach'); let bad = 0, hits = 0, seed = 12345;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      for (let i = 0; i < 4000; i++) {
        const s = S[i % S.length], x = s.x + (rnd() - 0.5) * 8, z = s.z + (rnd() - 0.5) * 8;
        let best = null, bd = r * r; for (const o of S) { const dx = x - o.x, dz = z - o.z, d2 = dx * dx + dz * dz; if (d2 < bd && dx * o.nx + dz * o.nz > 0) { bd = d2; best = o; } }
        const g = G.near(x, z); if (g !== best) bad++; if (g) hits++;
      }
      // the street side only: a point 1.5 m out in front of an opening finds it, 1.5 m behind (inside) does not
      const s = S[7], front = G.near(s.x + s.nx * 1.5, s.z + s.nz * 1.5) === s, behind = G.near(s.x - s.nx * 1.5, s.z - s.nz * 1.5) !== s;
      return { pass: bad === 0 && hits > 500 && front && behind, info: { samples: 4000, hits, mismatches: bad, front, behind } };
    },
  },
];
