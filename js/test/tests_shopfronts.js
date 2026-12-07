// Shopfront tests (js/render/shopfronts.js): one front per shop of buildShops, sitting in its layout opening (the
// facade's arch, facades.js shopLights) within 5 cm, its board clear of the arch's stone, the floor above and its bay;
// every name's words in the atlas at the chosen size and every name on its board at a legible size; the textures
// within 2 MB; each trade's goods tile; the shutters following shopOpen at 48 times of a weekday, a Saturday and a
// Sunday (and rolling over sf_rise_s); the facade's lit arch (its rank in float32, as the GPU decodes it, against
// openShare) against shopOpen shop by shop; the door, display and slats fitting the opening.
import { pv } from '../sim/params.js';
import { openShare } from '../sim/world/lighting.js';
import { buildShops, shopOpen } from '../sim/economy/shops.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { shopLights } from '../render/facades.js';
import { TYPES, OTHER } from '../../data/shops.js';
import { nameAtlas, frontsOf, createShutters, nameParts, textEm, texBytes, tradeOf, TILE_OF, GOODS, roomAbove, ARCH_STONE, NAME_FPX, NAME_PAD, NAME_ROW } from '../render/shopfronts.js';

let ENV = null;
function env() {
  if (ENV) return ENV;
  const B = unpackTown(TOWN), shops = buildShops(shopLights(B)), byId = new Map(shops.map((s) => [s.id, s])), atlas = nameAtlas(shops), recs = [];
  const t0 = Date.now(); for (const b of B) frontsOf(b, byId, atlas, recs);
  ENV = { B, shops, byId, atlas, recs, ms: Date.now() - t0 };
  return ENV;
}
const D = (y, m, d) => ({ y, m, d });
const DAYS = [D(2026, 7, 15), D(2026, 7, 18), D(2026, 7, 19)];   // a Wednesday, a Saturday, a Sunday

export const TESTS_SHOPFRONTS = [
  {
    name: 'shopfronts_one_per_shop', tag: 'F', covers: ['sf_board_h', 'sf_board_side', 'sf_valance_h', 'sf_lunette_h'],
    run() {
      // every shop of buildShops has exactly one front; its arch is the layout opening the facade draws (the shop's
      // light point is 0.5 m inside it, 1.3 m up); its board stays clear of the stone arch, of the floor above and of
      // its bay (wall board), inside the arch (a board at the springing) or under the awning's edge (valance)
      const { B, shops, recs, ms } = env(), seen = new Map(), modes = [0, 0, 0];
      let worst = 0, boardBad = 0;
      for (const r of recs) seen.set(r.id, (seen.get(r.id) || 0) + 1);
      const once = shops.every((s) => seen.get(s.id) === 1) && recs.length === shops.length;
      let roomBad = 0;
      for (const r of recs) {
        const s = r.shop, ex = s.x + r.N[0] * 0.5, ez = s.z + r.N[1] * 0.5;
        worst = Math.max(worst, Math.hypot(r.O[0] - ex, r.O[2] - ez), Math.abs(r.O[1] - (s.y - 1.3)), Math.abs(r.w - r.op.w));
        const [t0, t1, y0, y1] = r.board, hw = r.w / 2; modes[r.mode]++;
        let ok = t1 > t0 && y1 > y0;
        if (r.mode === 0) {   // over the stone arch, under the sill, slab or cornice above (r.room), inside the bay
          ok = ok && y0 >= ARCH_STONE(r.w) + 0.05 && y1 - y0 <= pv('sf_board_h') + 1e-9 && t1 <= r.bay / 2 - 0.05 && t1 >= (r.w + 0.3) / 2 && Math.abs(t0 + t1) < 1e-9;
          if (y1 > r.room - r.op.y0 - 0.05) roomBad++;
        } else if (r.mode === 2) ok = ok && Math.hypot(t1, y1 - 1.95) <= hw && Math.abs(y1 - y0 - pv('sf_lunette_h')) < 1e-9 && y0 >= 1.95;
        else ok = ok && Math.abs(y1 - (r.op.ay - 0.6 - r.op.y0)) < 1e-9 && Math.abs(y1 - y0 - pv('sf_valance_h')) < 1e-9 && Math.abs(t1 - t0 - r.op.aw) < 1e-9;
        if (!ok) boardBad++;
      }
      return { pass: once && worst <= 0.05 && boardBad === 0 && roomBad === 0 && modes[0] > 0 && modes[1] > 0 && modes[2] > 0,
        info: { shops: shops.length, fronts: recs.length, oncePerShop: once, worstArchOffsetM: +worst.toFixed(4), boards: { wall: modes[0], valance: modes[1], arch: modes[2] }, boardBad, roomBad, buildMs: ms } };
    },
  },
  {
    name: 'shopfronts_names_fit', tag: 'F', covers: ['sf_letter_k'],
    run() {
      // every word of every name has its cell in the atlas, inside it and wide enough at NAME_FPX (the font's advances);
      // cells do not overlap; each shop's name is its words; on its board the name is no larger than sf_letter_k of the
      // board's height, inside the board, and no smaller than 9 cm (legible from across a street); the two textures with
      // their mipmaps take 2 MB or less
      const { shops, atlas, recs } = env();
      let cellBad = 0, overlap = 0, missing = 0, boardBad = 0, minEm = Infinity, minName = '';
      const cells = [...atlas.cells.entries()];
      for (const [wd, c] of cells) {
        if (textEm(wd) * NAME_FPX + 2 * NAME_PAD > c.w + 1e-9 || c.x < 0 || c.x + c.w > atlas.W || c.y + NAME_ROW > atlas.H) cellBad++;
        for (const [w2, d] of cells) if (w2 !== wd && d.row === c.row && d.x < c.x + c.w && c.x < d.x + d.w) overlap++;
      }
      for (const s of shops) { const [p, q] = nameParts(s); if ((p && !atlas.cells.has(p)) || !atlas.cells.has(q) || (p ? p + ' ' + q : q) !== s.name) missing++; }
      for (const r of recs) {
        const [t0, t1, y0, y1] = r.board, T = r.text;
        if (r.em > pv('sf_letter_k') * (y1 - y0) + 1e-9 || T.x0 < t0 || T.x1 > t1 || T.y0 < y0 - 1e-9 || T.y1 > y1 + 1e-9) boardBad++;
        if (r.em < minEm) { minEm = r.em; minName = r.shop.name; }
      }
      const bytes = texBytes(atlas);
      return { pass: cellBad === 0 && overlap === 0 && missing === 0 && boardBad === 0 && minEm >= 0.09 && bytes <= 2 * 1024 * 1024,
        info: { words: atlas.words.length, atlas: [atlas.W, atlas.H], cellBad, overlap, missing, boardBad, smallestEmM: +minEm.toFixed(3), smallestOn: minName, textureBytes: bytes } };
    },
  },
  {
    name: 'shopfronts_goods_tiles', tag: 'F', covers: [],
    run() {
      // each of the 19 trades shows one of the 16 goods tiles, every tile is some trade's, every front shows its trade's
      const { recs } = env(), trades = [...Object.keys(TYPES), ...Object.keys(OTHER), 'agency'];
      const bad = trades.filter((t) => !(TILE_OF[t] >= 0 && TILE_OF[t] < GOODS.length));
      const used = new Set(trades.map((t) => TILE_OF[t])), wrong = recs.filter((r) => r.tile !== TILE_OF[tradeOf(r.shop)]).length;
      return { pass: trades.length === 19 && !bad.length && used.size === GOODS.length && wrong === 0, info: { trades: trades.length, tiles: GOODS.length, unmapped: bad, tilesUsed: used.size, wrongFronts: wrong } };
    },
  },
  {
    name: 'shopfronts_shutters_follow_shopOpen', tag: 'F', covers: ['sf_rise_s'],
    run() {
      // the shutter bank over every front, stepped at 30 frames a second: at each half hour of a weekday, a Saturday and
      // a Sunday, once the roll has had sf_rise_s, every shutter is down exactly when shopOpen says shut; a shutter whose
      // shop changed rolls (part way after a third of sf_rise_s); a front coming into the list takes its state at once
      const { shops, recs } = env(), bank = createShutters(shops.length), dt = 1 / 30, rise = pv('sf_rise_s');
      let bad = 0, checks = 0, rolled = 0, changes = 0;
      bank.update(recs, recs.length, DAYS[0], 0, dt);
      const snap = recs.every((r) => bank.S[r.i] === (shopOpen(r.shop, DAYS[0], 0) ? 0 : 1));
      for (const d of DAYS) for (let h = 0; h < 48; h++) {
        const t = h * 30, before = recs.map((r) => bank.S[r.i]);
        for (let k = 0; k * dt < rise / 3; k++) bank.update(recs, recs.length, d, t, dt);
        recs.forEach((r, j) => { const want = shopOpen(r.shop, d, t) ? 0 : 1; if (before[j] !== want) { changes++; if (bank.S[r.i] > 0 && bank.S[r.i] < 1) rolled++; } });
        for (let k = 0; k * dt < rise + 0.1; k++) bank.update(recs, recs.length, d, t, dt);
        for (const r of recs) { checks++; if (bank.S[r.i] !== (shopOpen(r.shop, d, t) ? 0 : 1)) bad++; }
      }
      return { pass: snap && bad === 0 && changes > 0 && rolled === changes, info: { checks, mismatches: bad, changes, rolledPartWay: rolled, snapOnEntry: snap, riseS: rise } };
    },
  },
  {
    name: 'shopfronts_lit_arch_agrees', tag: 'F', covers: [],
    run() {
      // the facade lights a shop's arch at night while its kind's openShare exceeds the frac the GPU decodes from the
      // glass's rank (facades.js: rank = -1 - (kind - 2) - 0.98 frac in a Float32Array; town.js: shopF = fract(-rank - 1)
      // / 0.98, lit = step(shopF, share)); count the minutes (whole and half) of a weekday, a Saturday and a Sunday where
      // that differs from shopOpen for the same shop (the shopfront follows shopOpen)
      const { shops } = env(), f = Math.fround, share = [0, 0, 0, 0, 0], F = new Float32Array(shops.length);
      shops.forEach((s, i) => { const rank = f(-1 - (s.kind - 2) - 0.98 * s.frac), S = f(-rank - 1); F[i] = f(f(S - Math.floor(S)) / 0.98); });
      let bad = 0, n = 0; const where = [];
      for (const d of DAYS) for (let t = 0; t < 1440; t += 0.5) {
        for (let k = 2; k <= 4; k++) share[k] = f(openShare(k, t, d));
        shops.forEach((s, i) => { n++; if ((share[s.kind] >= F[i]) !== shopOpen(s, d, t)) { bad++; if (where.length < 5) where.push(`${s.id} ${d.m}-${d.d} ${t}`); } });
      }
      return { pass: bad === 0, info: { checked: n, disagree: bad, first: where } };
    },
  },
  {
    name: 'shopfronts_front_parts', tag: 'V', covers: ['sf_door_w', 'sf_kick_h', 'sf_slat'],
    run() {
      // in every opening: two 7 cm jambs, the door leaf, a 7 cm mullion and a display at least 0.9 m wide; the display
      // from the stall riser to the 1.87 m transom at least 0.9 m high; a shutter down over the 1.97 m front shows 15 to
      // 40 slats
      const { recs } = env(), door = pv('sf_door_w'), kick = pv('sf_kick_h'), slats = 1.97 / pv('sf_slat');
      const narrow = Math.min(...recs.map((r) => r.w - 0.14 - door - 0.07)), high = 1.87 - kick - 0.04;
      return { pass: narrow >= 0.9 && high >= 0.9 && slats >= 15 && slats <= 40, info: { narrowestDisplayM: +narrow.toFixed(2), displayHighM: +high.toFixed(2), slats: +slats.toFixed(1) } };
    },
  },
];
