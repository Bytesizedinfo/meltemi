// The town's shops. Pure module (runs under Node). Every ground-floor opening of the facades (js/render/facades.js
// shopLights: kind 2 shop, 3 restaurant, 4 bar, its frac in the closing order) becomes a shop with a stable id (from its
// place), a type, a name and the hours it keeps. Kind 2 by frac: the lowest shop_types[0] / 43 are supermarkets, as
// js/sim/world/lighting.js opens them through the day; the rest draw a type from the opening's own seed in the
// research's proportions (convenience 5, clothes 5, bakery 4, other 22 of those 36), an `other` shop a trade (data/shops.js
// OTHER, at least shop_min_trades hairdressers and pharmacies; the one nearest the harbour zone's centre, not one of
// those, is the estate agent, trade 'agency', data/shops.js AGENCY); kinds 3 and 4 are restaurants and bars. Names from
// data/shops.js, none twice within shop_name_gap. Hours: lighting.js's week by class with the opening's own offset, so
// a shop is open exactly while the facade lights its opening (frac < openShare(kind, minute, date)).
//   const shops = buildShops(openings)   [{ id, i, kind, type, trade, label, name, x, y, z, nx, nz, frac, cls, off }]
//   shopOpen(shop, date, minute) -> bool  date { y, m, d } (ctx.calendar), minute: minutes since that date's midnight
//   nextChange(shop, date, minute) -> { at, open } | null: the next opening or closing, at in minutes from the date's
//     midnight (past 1440 on a later day), open the state after it; null when nothing changes within a week
//   const G = shopGrid(shops); G.near(x, z) -> the shop within shop_reach whose street side (x, z) is on, or null
//     (a 4 m grid built once; no allocation per call)
//   ITEM[id] { id, name, price (a data/prices.js row), minutes (registry id), two }; goodsTable() -> { type: [ITEM] }
//     An item added by another system (ctx.shops.sell) may also carry stocked(shop, lead) -> bool (only some shops of
//     the type have it, for that lead), label(lead) -> the counter's price column ('owned'), and buy(lead, shop) ->
//     { ok, total, minutes, line? } in place of consume() (js/game/systems/clothes.js)
//   consume(item, { n, money(), pay(eur, what), S, together, where }) -> { ok, total, minutes }: n servings paid one
//     by one (a meal for two is two), all or nothing; with `together` the minutes count once as the leads' leisure in
//     the story state S (js/sim/social/relations.js leisure, the story's own rule)
import { register, C, pv } from '../params.js';
import { makeRng } from '../rng.js';
import { addDays } from '../calendar.js';
import { hoursClass, hoursOffset, dayCode, dayWindows } from '../world/lighting.js';
import { price } from './prices.js';
import { leisure } from '../social/relations.js';   // also registers hall1966
import '../daily.js';                               // registers eurostat_tus
import { TYPES, OTHER, AGENCY, NAMES, PLACES, AVOID, ITEMS, GOODS, FOR_TWO } from '../../../data/shops.js';
import { ISLAND } from '../../../data/island.js';
const TRADES = { ...OTHER, agency: AGENCY };

register({}, {
  ...Object.fromEntries(ITEMS.map(([id, , min, kind, src, note, range]) => ['shop_min_' + id, C(min, 'min', src, note, range)])),
  shop_min_trades: C(1, 'count', 'overpass_shops', 'ESTIMATE: at least this many hairdressers and pharmacies among the untyped shops: both exist on the island, though OSM maps no hairdresser (and its 4 pharmacies as amenities, not shops)', [1, 4]),
  shop_name_gap: C(150, 'm', 'overpass_shops', 'ESTIMATE (design): no shop name repeats within this distance', [100, 300]),
  shop_reach: C(2.5, 'm', 'hall1966', 'ESTIMATE: on foot within this of an opening (its light point, 0.5 m inside) a lead is at its door: Hall\'s personal distance plus the doorway', [1.5, 4]),
});

const KIND2 = ['convenience', 'clothes', 'bakery', 'other'];
const hashXZ = (ix, iz) => ((Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) >>> 0) || 1;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

export function buildShops(openings) {
  const T = pv('shop_types'), shops = [];
  openings.forEach((o, i) => {
    const ix = Math.round(o.x * 10), iz = Math.round(o.z * 10), rnd = makeRng(hashXZ(ix, iz)).next;
    const cls = hoursClass(o.kind, o.frac), u = rnd(), v = rnd(), w = rnd();
    let type = o.kind === 3 ? 'restaurant' : o.kind === 4 ? 'bar' : 'supermarket', trade = null;
    if (o.kind === 2 && cls === 1) {   // the small shops: convenience, clothes, bakery, other in 5 : 5 : 4 : 22
      const tot = T[1] + T[2] + T[3] + T[4]; let a = 0; type = 'other';
      for (let k = 0; k < 4; k++) { a += T[k + 1] / tot; if (u < a) { type = KIND2[k]; break; } }
      if (type === 'other') { const ks = Object.keys(OTHER); trade = ks[Math.min(ks.length - 1, Math.floor(v * ks.length))]; }
    }
    shops.push({ id: `s${ix}_${iz}`, i, kind: o.kind, type, trade, label: '', name: '', x: o.x, y: o.y, z: o.z, nx: o.nx, nz: o.nz, frac: o.frac, cls, off: hoursOffset(o.kind, cls, o.frac), w });
  });
  // a hairdresser and a pharmacy at least: the other shops with the lowest third draw take the missing trades
  for (const need of ['hairdresser', 'pharmacy']) {
    let have = shops.filter((s) => s.trade === need).length;
    const spare = shops.filter((s) => s.type === 'other' && s.trade !== 'hairdresser' && s.trade !== 'pharmacy').sort((a, b) => a.w - b.w);
    while (have < pv('shop_min_trades') && spare.length) { spare.shift().trade = need; have++; }
  }
  // the estate agent: the untyped shop nearest the harbour zone's centre that is not a hairdresser or pharmacy
  const Z = (ISLAND.zones || []).find((z) => z.name === AGENCY.near);
  if (Z) { let best = null, bd = Infinity; for (const s of shops) { if (s.type !== 'other' || s.trade === 'hairdresser' || s.trade === 'pharmacy') continue; const d = Math.hypot(s.x - Z.x, s.z - Z.z); if (d < bd) { bd = d; best = s; } } if (best) best.trade = 'agency'; }
  for (const s of shops) { s.label = s.trade ? TRADES[s.trade].label : TYPES[s.type].label; delete s.w; }
  nameShops(shops);
  return shops;
}

// names: each shop takes the first of its trade's names (a seeded start, a stride through them) not used within
// shop_name_gap; shops are named in the openings' order
function nameShops(shops) {
  const gap = pv('shop_name_gap'), cells = new Map(), key = (cx, cz) => cx * 100003 + cz;
  const bad = (n) => { const l = n.toLowerCase(); return AVOID.some((a) => l.includes(a)); };
  for (const s of shops) {
    const T = s.trade ? TRADES[s.trade] : TYPES[s.type], list = T.names === 'places' ? PLACES : NAMES, n = T.prefix.length * list.length;
    const cx = Math.floor(s.x / gap), cz = Math.floor(s.z / gap), rnd = makeRng(hashXZ(Math.round(s.x * 10) + 7, Math.round(s.z * 10) - 3)).next;
    let stride = 1 + Math.floor(rnd() * (n - 1)); while (gcd(stride, n) !== 1) stride++;
    const j0 = Math.floor(rnd() * n);
    const usedNear = (name) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const c = cells.get(key(cx + a, cz + b)); if (c) for (const t of c) if (t.name === name && Math.hypot(t.x - s.x, t.z - s.z) < gap) return true; } return false; };
    for (let k = 0; k < n && !s.name; k++) {
      const j = (j0 + k * stride) % n, name = T.prefix[j % T.prefix.length] + ' ' + list[Math.floor(j / T.prefix.length)];
      if (!bad(name) && !usedNear(name)) s.name = name;
    }
    if (!s.name) s.name = T.prefix[0] + ' ' + s.id;   // never on today's island (tests_shops.js)
    const k = key(cx, cz); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s);
  }
}

// ---- hours ----
const SW = new Float64Array(4), PD = [0, 0, 0];
function openOn(s, code, t) {
  const n = dayWindows(s.kind, s.cls, code, SW);
  for (let w = 0; w < n; w++) if (t >= SW[2 * w] * 60 + s.off && t < SW[2 * w + 1] * 60 - s.off) return true;
  return false;
}
export function shopOpen(s, date, minute) {
  const m = ((minute % 1440) + 1440) % 1440;
  if (openOn(s, dayCode(date.y, date.m, date.d), m)) return true;
  addDays(date.y, date.m, date.d, -1, PD); return openOn(s, dayCode(PD[0], PD[1], PD[2]), m + 1440);   // last night's hours
}
const IV = new Float64Array(40);
export function nextChange(s, date, minute) {
  const m = ((minute % 1440) + 1440) % 1440; let n = 0;
  for (let k = -1; k <= 7; k++) {
    addDays(date.y, date.m, date.d, k, PD); const c = dayWindows(s.kind, s.cls, dayCode(PD[0], PD[1], PD[2]), SW);
    for (let w = 0; w < c; w++) { IV[n++] = SW[2 * w] * 60 + s.off + k * 1440; IV[n++] = SW[2 * w + 1] * 60 - s.off + k * 1440; }
  }
  let best = Infinity;
  for (let i = 0; i < n; i += 2) {
    if (IV[i] <= m && m < IV[i + 1]) return { at: IV[i + 1], open: false };
    if (IV[i] > m && IV[i] < best) best = IV[i];
  }
  return best < Infinity ? { at: best, open: true } : null;
}

// ---- the nearest opening ----
export function shopGrid(shops) {
  const CELL = 4, cells = new Map(), key = (cx, cz) => (cx + 8192) * 16384 + (cz + 8192);
  for (const s of shops) { const k = key(Math.floor(s.x / CELL), Math.floor(s.z / CELL)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s); }
  return {
    near(x, z) {
      const r = pv('shop_reach'), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), span = Math.ceil(r / CELL);
      let best = null, bd = r * r;
      for (let a = -span; a <= span; a++) for (let b = -span; b <= span; b++) {
        const c = cells.get(key(cx + a, cz + b)); if (!c) continue;
        for (let i = 0; i < c.length; i++) {
          const s = c[i], dx = x - s.x, dz = z - s.z, d2 = dx * dx + dz * dz;
          if (d2 < bd && dx * s.nx + dz * s.nz > 0) { bd = d2; best = s; }
        }
      }
      return best;
    },
  };
}

// ---- the counter ----
export const ITEM = Object.fromEntries(ITEMS.map(([id, name]) => [id, { id, name, price: id, minutes: 'shop_min_' + id, two: FOR_TWO.includes(id) }]));
export const goodsTable = () => Object.fromEntries(Object.entries(GOODS).map(([t, ids]) => [t, ids.map((id) => ITEM[id])]));
export function consume(item, o) {
  const n = o.n || 1, each = price(item.price), total = Math.round(each * n * 100) / 100;
  if (o.money() < total - 1e-9) return { ok: false, total, minutes: 0 };
  for (let i = 0; i < n; i++) o.pay(each, `${item.name}${n > 1 ? ' for two' : ''}, ${o.where || ''}`);
  const minutes = pv(item.minutes);
  if (o.together && o.S) leisure(o.S, 'lena', 'nico', minutes / 60);
  return { ok: true, total, minutes };
}
