// Shopfronts: within SF_R of the camera every shop arch of the facades (facades.js layoutBuilding, a 'shop' opening)
// carries a front laid over it, a few centimetres proud of the facade's glass and built from the same layout, so it
// sits exactly in the opening: a timber or metal frame with a glazed door on one side and a display of the shop's goods
// on the other (flat shapes from one canvas atlas, by trade), a fanlight in the arch's head, its name on a board (on
// the awning's valance where it has one, else on the wall over the arch, or across the arch's springing where a balcony
// slab or the cornice leaves the wall no room) and a roller shutter that is down while the shop is shut
// (js/sim/economy/shops.js shopOpen, the chip's and the counter's truth). After dark an open shop's glass glows as the
// facade's lit arch does (the same colour, gain and pattern); a shut one shows its shutter in the lamp light.
// The fronts are one instanced mesh of 10 triangles a shop (one draw call, one program): a template of five quads
// (front, fanlight, shutter, board face, board underside) placed per instance from its opening; the fragment shader
// draws frame, door, display, slats and lettering. Instances are the shops near the camera, each culled by the view's
// frustum and faded with its chunk's detailed facades (the town's screen-door dither) and over the last metres of SF_R.
// The names are split as they are built (the trade's prefix and the name: 117 words for 611 shops) into one atlas
// drawn with canvas at start (one channel); a word's width comes from the display font's advance table (ADV, Barlow
// Condensed 600, read from assets/fonts) so the layout is the same under Node.
// Pure part (Node: tests):
//   const atlas = nameAtlas(shops)                -> { W, H, rows, cells: Map(word -> { x, y, w, row }), words }
//   frontsOf(b, byId, atlas, out)                 -> pushes one record per shop opening of building b whose shop is in
//     byId (Map id -> shop): { id, i, shop, ci, cj, O, T, N, w, op, mode (0 wall, 1 valance, 2 arch), board, em, text,
//     cx, cy, cz, data (Float32Array 32: the instance's static attributes) }
//   createShutters(nShops)                        -> { S (0 up .. 1 down, by shop.i), update(recs, n, cal, clock, dt) }
//   tradeOf(s), nameParts(s), textEm(str), TILE_OF, GOODS, texBytes(atlas)
// Browser part:
//   drawNames(canvas, atlas) -> { maxErr, misfits }   drawGoods(canvas)
//   const m = createShopfrontMesh(THREE, { cap, kelvin, applyLampLight, atlas })   m.mesh, m.write(k, rec),
//     m.dyn(k, fade, shut), m.count(n), m.textures(namesCanvas, goodsCanvas), m.night(v)
import { register, C, pv } from '../sim/params.js';
import { makeRng } from '../sim/rng.js';
import { shopOpen } from '../sim/economy/shops.js';
import '../sim/world/lighting.js';   // shop_lux, interior_rho, night_k, shop_glow_max (the facade's glow)
import { layoutBuilding, LITW, AWN, CANVAS, OPEN } from './facades.js';
import { TYPES, OTHER, AGENCY } from '../../data/shops.js';

register({}, {
  sf_board_h: C(0.45, 'm', 'dr_napoli_dehors', 'ESTIMATE: height of a shop\'s name board on the wall over its arch (no cited rule gives a size; the canone rules govern signs on public ground)', [0.3, 0.6]),
  sf_board_side: C(0.15, 'm', 'dr_napoli_dehors', 'ESTIMATE: how far the board runs past the arch\'s stone surround on each side (kept inside the bay)', [0, 0.4]),
  sf_valance_h: C(0.25, 'm', 'dr_napoli_dehors', 'ESTIMATE: depth of an awning\'s valance, which carries the name where the shop has an awning', [0.15, 0.35]),
  sf_lunette_h: C(0.36, 'm', 'dr_napoli_dehors', 'ESTIMATE: height of a board across the arch at its springing, where a balcony slab or the cornice leaves the wall over the arch no room', [0.25, 0.45]),
  sf_letter_k: C(0.62, '', 'dr_napoli_dehors', 'ESTIMATE: lettering size (the font\'s em) as a share of the board\'s height, smaller where the name is long', [0.45, 0.75]),
  sf_door_w: C(0.9, 'm', 'dr_napoli_dehors', 'ESTIMATE: the shopfront\'s glazed door leaf', [0.8, 1.0]),
  sf_kick_h: C(0.45, 'm', 'dr_napoli_dehors', 'ESTIMATE: the stall riser under the display window', [0.3, 0.6]),
  sf_slat: C(0.08, 'm', 'dr_napoli_dehors', 'ESTIMATE: pitch of a roller shutter\'s slats', [0.05, 0.12]),
  sf_rise_s: C(1.0, 's', 'dr_napoli_dehors', 'ESTIMATE (design): a shutter rolls up or down over this when its shop opens or closes (a real one takes tens of seconds)', [0.5, 2]),
});

export const SF_R = 60, SF_FADE = 6;   // drawn within SF_R m of the camera, dithered out over the last SF_FADE m
export const NAME_W = 1024, NAME_FPX = 30, NAME_ROW = 40, NAME_PAD = 6, NAME_BASE = 30;   // atlas px: width, font, row, padding, baseline
export const GOODS_PX = 112, GOODS_COLS = 4;   // goods atlas: 4 x 4 tiles of 112 px
export const NAME_FONT = '600 30px "Barlow Condensed"';

// advance widths (1/1000 em) of Barlow Condensed 600 (assets/fonts/BarlowCondensed-600.woff2, hmtx through cmap)
const ADV_CH = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~àèéìòùÀÈÉ';
const ADV_W = [200, 269, 306, 606, 434, 772, 581, 152, 279, 279, 361, 439, 199, 325, 211, 386, 450, 274, 425, 426, 459, 428, 429, 392, 434, 423, 252, 218, 439, 439, 439, 413, 759, 456, 462, 457, 472, 435, 415, 462, 477, 224, 443, 477, 415, 538, 507, 467, 457, 455, 461, 434, 452, 478, 471, 665, 460, 456, 406, 330, 386, 330, 413, 405, 206, 434, 437, 422, 437, 426, 291, 431, 439, 215, 211, 433, 199, 665, 439, 432, 441, 441, 313, 398, 282, 438, 415, 592, 417, 403, 368, 319, 171, 319, 480, 433, 426, 426, 182, 432, 439, 456, 435, 435];
const ADV = new Map([...ADV_CH].map((c, i) => [c, ADV_W[i]]));
export const textEm = (str) => { let s = 0; for (const c of str) s += ADV.get(c) ?? 500; return s / 1000; };

// ---- trades: the goods tile, the board's colours ----
const TRADES = { ...TYPES, ...OTHER, agency: AGENCY };
export const tradeOf = (s) => s.trade || s.type;
// 16 tiles for the 19 trades: haberdasher shows with clothes, the newsagent and the tobacconist share a rack, the
// stationer and the estate agent a window of cards
export const GOODS = ['bar', 'restaurant', 'bakery', 'supermarket', 'grocer', 'clothes', 'hairdresser', 'pharmacy', 'hardware', 'news', 'ceramics', 'jeweller', 'optician', 'perfumery', 'florist', 'cards'];
export const TILE_OF = { bar: 0, restaurant: 1, bakery: 2, supermarket: 3, convenience: 4, clothes: 5, haberdasher: 5, hairdresser: 6, pharmacy: 7, hardware: 8, tobacco: 9, news: 9, ceramics: 10, jeweller: 11, optician: 12, perfumery: 13, florist: 14, stationer: 15, agency: 15 };
// board groups: 0 food and drink (green, gold letters), 1 health and care (cream, green letters), 2 other goods (navy, cream)
const GROUP_OF = { bar: 0, restaurant: 0, bakery: 0, supermarket: 0, convenience: 0, pharmacy: 1, hairdresser: 1, perfumery: 1, optician: 1 };
export const groupOf = (s) => GROUP_OF[tradeOf(s)] ?? 2;
// the name as built (js/sim/economy/shops.js: the trade's prefix, a space, the name)
export function nameParts(s) {
  const T = TRADES[tradeOf(s)], pre = T ? T.prefix.slice().sort((a, b) => b.length - a.length).find((p) => s.name.startsWith(p + ' ')) : null;
  return pre ? [pre, s.name.slice(pre.length + 1)] : ['', s.name];
}

// ---- the names' atlas: every word once, in rows ----
export function nameAtlas(shops) {
  const words = [...new Set(shops.flatMap((s) => nameParts(s)).filter(Boolean))].sort();
  const cells = new Map(); let x = 0, row = 0;
  for (const wd of words) {
    const w = Math.ceil(textEm(wd) * NAME_FPX) + 2 * NAME_PAD;
    if (x + w > NAME_W) { row++; x = 0; }
    cells.set(wd, { x, y: row * NAME_ROW, w, row }); x += w;
  }
  return { W: NAME_W, H: (row + 1) * NAME_ROW, rows: row + 1, cells, words };
}
// GPU bytes of the two textures with their mipmaps (names one channel, goods RGBA)
export const texBytes = (atlas) => Math.round(atlas.W * atlas.H * 4 / 3) + Math.round((GOODS_PX * GOODS_COLS) ** 2 * 4 * 4 / 3);

// ---- one shop's front from its opening ----
const hashId = (id) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return (h >>> 0) || 1; };
const LIT_MEAN = LITW.reduce((a, c) => a + (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), 0) / LITW.length;
// how bright a lit interior is through its opening, per kind (as town.js's uShopGain)
export const glowGain = (kind) => pv('interior_rho') * pv('shop_lux')[kind - 2] / Math.PI * pv('night_k') / LIT_MEAN;
// the lowest thing over the arch in its bay (y, world): the first floor's window sill or balcony slab, or the cornice
export function roomAbove(b, wl, op) {
  const fy1 = b.floor0 + b.gh;
  if (b.floors < 2) return fy1 + 0.04;   // the cornice's foot (facades.js: a 0.2 m box centred 0.14 m over the top)
  const up = wl.open.find((o) => o.bay === op.bay && o.storey === 1);
  if (!up) return fy1 + OPEN.win.y - 0.17;
  return up.kind === 'balcony' ? up.fy - 0.08 : up.y0 - 0.17;   // the slab's underside; a window's sill box
}
export const ARCH_STONE = (w) => 2.05 + (w + 0.3) / 2;   // the stone surround's crown over the floor (facades.js arch)

function front(b, wl, op, s, atlas, tx, tz, nx, nz) {
  const [ax, az] = wl.A, w = op.w, hw = w / 2, ox = ax + tx * op.tc, oz = az + tz * op.tc, y0 = op.y0;
  const rnd = makeRng(hashId(s.id)).next, ds = rnd() < 0.5 ? -1 : 1, shut = Math.floor(rnd() * 3), frame = Math.floor(rnd() * 3);
  const tr = tradeOf(s), tile = TILE_OF[tr] ?? 15;
  let mode, bt0, bt1, by0, by1, bn, col;
  const room = roomAbove(b, wl, op);
  if (op.awn >= 0) {   // the awning's valance: under its front edge (facades.js awning: 0.6 m down, 1.35 m out)
    mode = 1; by1 = op.ay - 0.6 - y0; by0 = by1 - pv('sf_valance_h'); bt0 = -op.aw / 2; bt1 = op.aw / 2; bn = 1.358; col = 3 + op.awn;
  } else {
    const crown = ARCH_STONE(w), free = room - y0 - 0.06 - (crown + 0.06);
    col = groupOf(s);
    if (free >= 0.3) { mode = 0; const half = Math.min((w + 0.3) / 2 + pv('sf_board_side'), wl.bw / 2 - 0.1); bt0 = -half; bt1 = half; by0 = crown + 0.06; by1 = by0 + Math.min(pv('sf_board_h'), free); bn = 0.06; }
    else { mode = 2; const hl = pv('sf_lunette_h'), half = Math.sqrt(hw * hw - (hl + 0.02) ** 2) - 0.03; bt0 = -half; bt1 = half; by0 = 1.97; by1 = 1.97 + hl; bn = 0.085; }
  }
  // the name on one line, as large as the board's height allows, smaller where it is long
  const [p, q] = nameParts(s), ep = p ? textEm(p) : 0, eq = textEm(q), sp = p ? textEm(' ') : 0, tot = ep + sp + eq;
  const bh = by1 - by0, margin = Math.min(0.12, 0.3 * bh), em = Math.min(pv('sf_letter_k') * bh, ((bt1 - bt0) - 2 * margin) / tot);
  const x0 = (bt0 + bt1) / 2 - tot * em / 2, padEm = NAME_PAD / NAME_FPX * em, qh = em * NAME_ROW / NAME_FPX, yc = (by0 + by1) / 2;
  const cp = p ? atlas.cells.get(p) : null, cq = atlas.cells.get(q);
  const quad = (c, xa, e) => (c ? [xa - padEm, xa + e * em + padEm, c.x / atlas.W, (c.x + 2 * NAME_PAD + e * NAME_FPX) / atlas.W] : [0, 0, 0, 0]);
  const P = quad(cp, x0, ep), Q = quad(cq, x0 + (ep + sp) * em, eq), rows = (cp ? cp.row : 0) + 64 * (cq ? cq.row : 0);
  const g = glowGain(s.kind), L = LITW[op.lit];
  const data = Float32Array.of(ox, y0, oz, ds, tx, tz, w, mode, bt0, bt1, by0, by1, bn, col, tile, shut + 4 * frame,
    ...P, ...Q, yc - qh / 2, yc + qh / 2, rows, 0, L[0] * g, L[1] * g, L[2] * g, s.frac * 7.31);
  return { id: s.id, i: s.i, shop: s, ci: b.chunk[0], cj: b.chunk[1], O: [ox, y0, oz], T: [tx, tz], N: [nx, nz], w, op, bay: wl.bw, room, mode, board: [bt0, bt1, by0, by1], em,
    text: { x0, x1: x0 + tot * em, y0: yc - qh / 2, y1: yc + qh / 2, words: [p, q] }, ds, tile, shut, frame,
    cx: ox + nx * 0.7, cy: y0 + 1.9, cz: oz + nz * 0.7, data };
}

// the fronts of building b's shop openings (as facades.js shopLights lists them: the shop's id is its light point's)
export function frontsOf(b, byId, atlas, out) {
  if (!b.shops) return out;
  for (const wl of layoutBuilding(b).walls) {
    if (wl.skip) continue;
    const [ax, az] = wl.A, [bx, bz] = wl.B, L = wl.L, tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx;
    for (const op of wl.open) {
      if (op.kind !== 'shop') continue;
      const t = op.tc, off = -0.5, s = byId.get(`s${Math.round((ax + tx * t + nx * off) * 10)}_${Math.round((az + tz * t + nz * off) * 10)}`);
      if (s) out.push(front(b, wl, op, s, atlas, tx, tz, nx, nz));
    }
  }
  return out;
}

// ---- the shutters: one state per shop (0 up, 1 down), following shopOpen ----
// A shop's target is read again when the clock's minute turns (shopOpen changes only on whole minutes) or when it
// comes back into the list; a shop that stayed in the list rolls toward its target over sf_rise_s, one that was out of
// it is set at once.
export function createShutters(nShops) {
  const S = new Float32Array(nShops).fill(-1), seen = new Int32Array(nShops).fill(-9), T = new Uint8Array(nShops);
  let lastKey = -1, frame = 0;
  return {
    S,
    update(recs, n, cal, clock, dt) {
      frame++;
      const key = Math.floor(clock) + 1440 * (cal.y * 512 + cal.m * 32 + cal.d), turn = key !== lastKey, k = dt / pv('sf_rise_s');
      lastKey = key;
      for (let j = 0; j < n; j++) {
        const s = recs[j].shop, i = s.i, back = seen[i] !== frame - 1;
        if (turn || back) T[i] = shopOpen(s, cal, clock) ? 0 : 1;
        const tg = T[i]; let st = S[i];
        if (back || st < 0) st = tg; else if (st < tg) st = Math.min(tg, st + k); else if (st > tg) st = Math.max(tg, st - k);
        S[i] = st; seen[i] = frame;
      }
    },
  };
}

// ---- colours (linear) ----
const lin = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
const BOARD = [0x21402e, 0xebe4d2, 0x22344a].map(lin), LETTER = [0xe3bf62, 0x1d5c46, 0xf2ebda].map(lin);
const FRAME = [0x2e4a3a, 0x6b4a2f, 0x3c3f42].map(lin), SHUT = [0x8c9294, 0x6c8670, 0x7b4d3c].map(lin);
const DARK_LETTER = lin(0x2a2420);
const v3 = (c) => `vec3(${c.map((x) => x.toFixed(5)).join(', ')})`;

// ---- the mesh ----
const DITHER = 'float townDither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n';   // as town.js
const VERT_HEAD = `attribute vec4 iO; attribute vec4 iT; attribute vec4 iB; attribute vec4 iC; attribute vec4 iP; attribute vec4 iN; attribute vec4 iY; attribute vec4 iL; attribute vec4 iS;
varying vec2 vLoc; flat varying vec4 vF0; flat varying vec4 vF1; flat varying vec4 vF2; flat varying vec4 vF3; flat varying vec2 vFd;
`;
// the template's corner (position.xy) and part (position.z) placed in the opening's frame: t along the wall, y up from
// the floor, n out of the wall
const VERT_PLACE = `
  float sfPart = position.z; vec2 sfC = position.xy;
  vec3 sfT = vec3(iT.x, 0.0, iT.y), sfN = vec3(-iT.y, 0.0, iT.x);
  float sfW = iT.z, sfH = 0.5 * iT.z, sfX = 0.0, sfY = 0.0, sfZ = 0.0;
  vec3 objectNormal = sfN;
  vF0 = vec4(0.0); vF1 = vec4(0.0); vF2 = vec4(0.0); vF3 = vec4(0.0); vFd = vec2(iS.x, sfPart);
  float sfFr = floor(iC.w * 0.25);
  if (sfPart < 0.5) {          // the glazed front (door on +x after the mirror), up to the transom
    sfX = mix(-sfH, sfH, sfC.x); sfY = 1.97 * sfC.y; sfZ = 0.06;
    vLoc = vec2(sfX * iO.w, sfY); vF0 = vec4(sfW, iC.z, sfFr, iL.w); vF1 = vec4(iL.xyz, iS.z);
  } else if (sfPart < 1.5) {   // the fanlight in the arch's head
    sfX = mix(-sfH, sfH, sfC.x); sfY = 1.95 + sfH * sfC.y; sfZ = 0.055;
    vLoc = vec2(sfX, sfY - 1.95); vF0 = vec4(sfW, 0.0, sfFr, iL.w); vF1 = vec4(iL.xyz, iS.z);
  } else if (sfPart < 2.5) {   // the roller shutter, down by iS.y
    sfX = mix(-sfH - 0.03, sfH + 0.03, sfC.x); sfY = mix(1.97 * (1.0 - iS.y), 1.97, sfC.y); sfZ = 0.10;
    vLoc = vec2(sfX, sfY); vF0 = vec4(sfW, iS.y, iC.w - 4.0 * sfFr, iL.w);
  } else if (sfPart < 3.5) {   // the board's face
    sfX = mix(iB.x, iB.y, sfC.x); sfY = mix(iB.z, iB.w, sfC.y); sfZ = iC.x;
    vLoc = vec2(sfX, sfY); vF0 = iB; vF1 = iP; vF2 = iN; vF3 = vec4(iY.xyz, iC.y);
  } else {                     // its underside; a valance's back
    if (iT.w > 0.5 && iT.w < 1.5) { sfX = mix(iB.y, iB.x, sfC.x); sfY = mix(iB.z, iB.w, sfC.y); sfZ = iC.x - 0.012; objectNormal = -sfN; }
    else { sfX = mix(iB.x, iB.y, sfC.x); sfY = iB.z; sfZ = mix(iC.x - 0.05, iC.x, sfC.y); objectNormal = vec3(0.0, -1.0, 0.0); }
    vLoc = vec2(sfX, sfY); vF3 = vec4(0.0, 0.0, 0.0, iC.y);
  }
  vec3 sfPos = iO.xyz + sfT * sfX + sfN * sfZ + vec3(0.0, sfY, 0.0);
`;

function fragHead(warm, glowMax) {
  const awnLetter = (i) => (i === 3 ? DARK_LETTER : CANVAS);
  return `uniform sampler2D uNames; uniform sampler2D uGoods; uniform float uNight; uniform float uRowV;
varying vec2 vLoc; flat varying vec4 vF0; flat varying vec4 vF1; flat varying vec4 vF2; flat varying vec4 vF3; flat varying vec2 vFd;
${DITHER}float shopPat(vec2 q, float h) {
  float g = 0.4 + 0.9 * smoothstep(0.0, 0.85, q.y), e = smoothstep(0.0, 0.18, q.x) * smoothstep(1.0, 0.82, q.x);
  float d = 0.85 + 0.15 * sin(q.x * 9.0 + h * 6.3) * sin(q.y * 5.0 + h * 2.1);
  return 1.25 * g * (0.3 + 0.7 * e) * d; }
vec3 shopGlow(vec3 E) { float Y = dot(E, vec3(0.2126, 0.7152, 0.0722)); return vec3(${warm}) * (Y / (1.0 + Y / ${glowMax.toFixed(4)})); }
vec3 sf3(float i, vec3 a, vec3 b, vec3 c) { return i < 0.5 ? a : (i < 1.5 ? b : c); }
vec3 sfFrame(float i) { return sf3(i, ${v3(FRAME[0])}, ${v3(FRAME[1])}, ${v3(FRAME[2])}); }
vec3 sfShut(float i) { return sf3(i, ${v3(SHUT[0])}, ${v3(SHUT[1])}, ${v3(SHUT[2])}); }
vec3 sfBoard(float i) { return i < 2.5 ? sf3(i, ${v3(BOARD[0])}, ${v3(BOARD[1])}, ${v3(BOARD[2])}) : (i < 5.5 ? sf3(i - 3.0, ${v3(AWN[0])}, ${v3(AWN[1])}, ${v3(AWN[2])}) : ${v3(AWN[3])}); }
vec3 sfLetter(float i) { return i < 2.5 ? sf3(i, ${v3(LETTER[0])}, ${v3(LETTER[1])}, ${v3(LETTER[2])}) : (i < 5.5 ? sf3(i - 3.0, ${v3(awnLetter(0))}, ${v3(awnLetter(1))}, ${v3(awnLetter(2))}) : ${v3(awnLetter(3))}); }
float sfHash(float x) { return fract(sin(x * 127.1 + 0.37) * 43758.5453); }
// coverage of [a, b] at v, filtered over f
float sfBox(float v, float a, float b, float f) { return clamp((v - a) / f + 0.5, 0.0, 1.0) * clamp((b - v) / f + 0.5, 0.0, 1.0); }
// coverage of one word (r: t from, t to, u from, u to) on the board at p; sampled everywhere, masked (mip selection
// needs the sample outside the branch)
float sfWord(vec2 p, vec4 r, float ty0, float ty1, float vTop) {
  float u = (p.x - r.x) / max(r.y - r.x, 1e-4), v = (ty1 - p.y) / max(ty1 - ty0, 1e-4);
  float c = texture(uNames, vec2(mix(r.z, r.w, clamp(u, 0.0, 1.0)), vTop - clamp(v, 0.0, 1.0) * uRowV)).r;
  return c * step(0.0, u) * step(u, 1.0) * step(0.0, v) * step(v, 1.0);
}
`;
}
// the parts' surfaces; every edge filtered over the pixel's footprint (fw), so bars a few centimetres wide fade to
// their mean far off or edge-on instead of breaking into dashes
const FRAG_BODY = (door, kick, slat) => `
  vec3 sfAlb = vec3(0.5), sfEmit = vec3(0.0); float sfRough = 0.5, sfMetal = 0.0, sfP = vFd.y;
  vec2 fw = max(fwidth(vLoc), vec2(1e-4)); float fwm = max(fw.x, fw.y);
  if (sfP < 0.5) {   // frame, door, display
    float hw = 0.5 * vF0.x, x = vLoc.x, y = vLoc.y, J = 0.07, xd1 = hw - J, xd0 = xd1 - ${door}, xm = xd0 - 0.07, yT = 1.87, K = ${kick};
    float gx = clamp((x + hw - J) / max(xm + hw - J, 0.1), 0.0, 1.0), gy = clamp((y - K - 0.04) / (yT - K - 0.04), 0.0, 1.0);
    float tcx = mod(vF0.y, 4.0), tcy = floor(vF0.y * 0.25);
    vec4 gd = texture(uGoods, vec2((tcx + 0.02 + 0.96 * gx) * 0.25, 1.0 - (tcy + 0.02 + 0.96 * (1.0 - gy)) * 0.25));
    vec3 fr = sfFrame(vF0.z); float fm = vF0.z > 1.5 ? 0.5 : 0.0, xs = -hw + J;
    float dL = sfBox(x, xd0, xd1, fw.x) * sfBox(y, -1.0, yT, fw.y);                            // the door leaf
    float dG = sfBox(x, xd0 + 0.06, xd1 - 0.06, fw.x) * sfBox(y, 0.16, yT - 0.06, fw.y);       // its glass
    float sR = sfBox(x, xs, xm, fw.x) * sfBox(y, -1.0, K, fw.y);                               // the stall riser
    float sP = sfBox(x, xs + 0.06, xm - 0.06, fw.x) * sfBox(y, 0.06, K - 0.06, fw.y);          // its sunk panel
    float sS = sfBox(x, xs, xm, fw.x) * sfBox(y, K, K + 0.04, fw.y);                           // the sill
    float sG = sfBox(x, xs, xm, fw.x) * sfBox(y, K + 0.04, yT, fw.y);                          // the display's glass
    float hd = sfBox(x, xd0 + 0.075, xd0 + 0.1, fw.x) * sfBox(y, 0.85, 1.3, fw.y);             // the door's handle
    sfAlb = mix(mix(mix(mix(fr, fr * 0.88, dL), fr * 0.95, sR), fr * 0.75, sP), fr * 1.2, sS); sfMetal = fm;
    float glass = max(dG, sG);
    vec3 dispIn = mix(vec3(0.03, 0.026, 0.022), gd.rgb * 0.6, gd.a), doorIn = vec3(0.05, 0.044, 0.038) * (0.6 + 0.6 * smoothstep(0.2, 1.8, y));
    sfAlb = mix(sfAlb, (dG * doorIn + sG * dispIn) / max(glass, 1e-4), glass); sfRough = mix(0.5, 0.06, glass); sfMetal = mix(fm, 0.0, glass);
    sfAlb = mix(sfAlb, vec3(0.5, 0.49, 0.47), hd); sfMetal = mix(sfMetal, 0.9, hd); sfRough = mix(sfRough, 0.3, hd);
    sfEmit = shopGlow(vF1.rgb * (uNight * vF1.w)) * shopPat(vec2(x / vF0.x + 0.5, y / (1.95 + hw)), vF0.w) * (dG + sG * mix(vec3(1.0), 0.15 + 0.85 * gd.rgb, gd.a)) * (1.0 - hd);
  } else if (sfP < 1.5) {   // fanlight: an iron half ring, an inner ring and four bays of glass
    float hw = 0.5 * vF0.x, r = length(vLoc);
    if (r > hw) discard;
    float a = atan(vLoc.y, vLoc.x), seg = abs(fract(a * 1.27324 + 0.5) - 0.5) * 0.785398 * r;
    float bar = max(max(sfBox(r, hw - 0.07, 9.0, fwm), sfBox(r, 0.4 * hw - 0.018, 0.4 * hw + 0.018, fwm)), max(sfBox(seg, -1.0, 0.016, fwm) * sfBox(r, 0.4 * hw, 9.0, fwm), sfBox(vLoc.y, -1.0, 0.03, fwm)));
    sfAlb = mix(vec3(0.022, 0.02, 0.018), sfFrame(vF0.z), bar); sfRough = mix(0.06, 0.5, bar); sfMetal = vF0.z > 1.5 ? 0.5 * bar : 0.0;
    sfEmit = (1.0 - bar) * shopGlow(vF1.rgb * (uNight * vF1.w)) * shopPat(vec2(vLoc.x / vF0.x + 0.5, (1.95 + vLoc.y) / (1.95 + hw)), vF0.w);
  } else if (sfP < 2.5) {   // roller shutter: slats rolling with its foot, the foot bar, side guides, weathering
    float hw = 0.5 * vF0.x, yy = vLoc.y - 1.97 * (1.0 - vF0.y), f = fract(yy / ${slat});
    float prof = mix(0.74 + 0.26 * smoothstep(0.0, 0.3, f) - 0.3 * smoothstep(0.85, 1.0, f), 0.93, clamp(fw.y / ${slat} * 2.5 - 0.5, 0.0, 1.0));
    vec3 c = sfShut(vF0.z);
    sfAlb = mix(c * prof, c * 0.55, sfBox(yy, -1.0, 0.05, fw.y));
    sfAlb = mix(sfAlb, vec3(0.3, 0.3, 0.29), sfBox(abs(vLoc.x), hw - 0.01, 9.0, fw.x));
    float h1 = sfHash(floor(vLoc.x * 7.0) + vF0.w * 17.0), h2 = sfHash(floor(vLoc.x * 23.0) + floor(vLoc.y * 3.0) * 7.0 + vF0.w);
    sfAlb *= (1.0 - 0.3 * smoothstep(0.9, 0.0, vLoc.y)) * (0.88 + 0.14 * h1) * (0.96 + 0.06 * h2);
    sfRough = 0.6; sfMetal = 0.25;
  } else if (sfP < 3.5) {   // the board: its colour, a fine border (not on a valance), the two words
    float ci = vF3.w, rq = floor(vF3.z / 64.0), rp = vF3.z - 64.0 * rq;
    float cov = max(sfWord(vLoc, vF1, vF3.x, vF3.y, 1.0 - rp * uRowV), sfWord(vLoc, vF2, vF3.x, vF3.y, 1.0 - rq * uRowV));
    float e = min(min(vLoc.x - vF0.x, vF0.y - vLoc.x), min(vLoc.y - vF0.z, vF0.w - vLoc.y));
    float border = ci < 2.5 ? sfBox(e, 0.025, 0.04, fwm) : 0.0;
    sfAlb = mix(sfBoard(ci), sfLetter(ci), max(cov, border)); sfRough = 0.45;
  } else { sfAlb = sfBoard(vF3.w) * 0.7; sfRough = 0.6; }
  diffuseColor.rgb = sfAlb;
`;

export function createShopfrontMesh(THREE, { cap, kelvin, applyLampLight, atlas }) {
  const g = new THREE.InstancedBufferGeometry(), pos = [], idx = [];
  for (let part = 0; part < 5; part++) { const b = part * 4; pos.push(0, 0, part, 1, 0, part, 1, 1, part, 0, 1, part); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const SB = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 32), 32, 1); SB.setUsage(THREE.DynamicDrawUsage);
  ['iO', 'iT', 'iB', 'iC', 'iP', 'iN', 'iY', 'iL'].forEach((n, k) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(SB, 4, 4 * k)));
  const DB = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); DB.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iS', DB);
  g.instanceCount = 0;
  const blank = (fmt) => { const t = new THREE.DataTexture(new Uint8Array(fmt === THREE.RedFormat ? 1 : 4), 1, 1, fmt); t.needsUpdate = true; return t; };
  const U = { uNames: { value: blank(THREE.RedFormat) }, uGoods: { value: blank(THREE.RGBAFormat) }, uNight: { value: 0 }, uRowV: { value: NAME_ROW / atlas.H } };
  const wc = new THREE.Color().setRGB(...kelvin(pv('lamp_cct')), THREE.SRGBColorSpace), wy = 0.2126 * wc.r + 0.7152 * wc.g + 0.0722 * wc.b;
  const warm = [wc.r / wy, wc.g / wy, wc.b / wy].map((v) => v.toFixed(4)).join(', ');
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = VERT_HEAD + sh.vertexShader
      .replace('#include <beginnormal_vertex>', VERT_PLACE)
      .replace('#include <begin_vertex>', 'vec3 transformed = sfPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  if (iS.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
    sh.fragmentShader = fragHead(warm, pv('shop_glow_max')) + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (townDither(gl_FragCoord.xy) >= vFd.x) discard;')
      .replace('#include <color_fragment>', FRAG_BODY(pv('sf_door_w').toFixed(3), pv('sf_kick_h').toFixed(3), pv('sf_slat').toFixed(3)))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = sfRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = sfMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += sfEmit;');
  };
  mat.customProgramCacheKey = () => 'shopfronts-1';
  applyLampLight(mat);
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;   // instances are culled one by one (their fade), the mesh holds only the shops near the camera
  mesh.receiveShadow = true; mesh.castShadow = false; mesh.layers.set(2); mesh.matrixAutoUpdate = false; mesh.name = 'shopfronts';
  const S = SB.array, D = DB.array;
  return {
    mesh, uniforms: U,
    write(k, rec) { S.set(rec.data, k * 32); },
    dyn(k, fade, shut) { const o = k * 4; D[o] = fade; D[o + 1] = shut; D[o + 2] = 1 - shut; D[o + 3] = 0; },
    count(n, statics) {
      g.instanceCount = n;
      if (n) DB.needsUpdate = true;                 // whole buffers (4 KB, and 32 KB on a refill): an update range would allocate
      if (statics && n) SB.needsUpdate = true;
    },
    night(v) { U.uNight.value = v; },
    textures(names, goods) {
      const tn = new THREE.CanvasTexture(names); tn.format = THREE.RedFormat; tn.colorSpace = THREE.NoColorSpace; tn.anisotropy = 8; tn.minFilter = THREE.LinearMipmapLinearFilter;
      const tg = new THREE.CanvasTexture(goods); tg.colorSpace = THREE.SRGBColorSpace; tg.anisotropy = 4; tg.minFilter = THREE.LinearMipmapLinearFilter;
      U.uNames.value = tn; U.uGoods.value = tg;
    },
  };
}

// ---- canvas: the names (white on black: the red channel is the coverage) ----
export function drawNames(canvas, atlas) {
  canvas.width = atlas.W; canvas.height = atlas.H;
  const c = canvas.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, atlas.W, atlas.H);
  c.font = NAME_FONT; if ('fontKerning' in c) c.fontKerning = 'none'; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff';
  let maxErr = 0, misfits = 0;
  for (const [wd, cell] of atlas.cells) {
    const mw = c.measureText(wd).width, tw = textEm(wd) * NAME_FPX;
    maxErr = Math.max(maxErr, Math.abs(mw - tw)); if (mw > cell.w - NAME_PAD - 1) misfits++;
    c.fillText(wd, cell.x + NAME_PAD, cell.y + NAME_BASE);
  }
  return { maxErr: +maxErr.toFixed(2), misfits };
}

// ---- canvas: the goods, one 112 px tile a trade group (row by row as GOODS) ----
export function drawGoods(canvas) {
  const N = GOODS_PX, W = N * GOODS_COLS; canvas.width = W; canvas.height = W;
  const c = canvas.getContext('2d'), R = makeRng(4242).next;
  c.clearRect(0, 0, W, W);
  const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const ell = (x, y, rx, ry, col, rot = 0) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 6.2832); c.fill(); };
  const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); };
  const line = (x0, y0, x1, y1, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
  const pick = (a) => a[Math.floor(R() * a.length)];
  const back = (col, a = 0.35) => { c.globalAlpha = a; rect(0, 0, N, N, col); c.globalAlpha = 1; };
  const shelves = (ys, col, th = 3) => ys.forEach((y) => rect(2, y, N - 4, th, col));
  const tiles = [
    () => {   // bar: bottles on two shelves, the counter with cups and the machine
      back('#3a281b'); shelves([30, 56], '#5b3b25');
      for (const y of [30, 56]) for (let x = 6; x < N - 8; x += 9) { const col = pick(['#2f6b3a', '#8a5a1c', '#c9d6d0', '#6b1f2a', '#d9b44a', '#3f7f8c']); rect(x, y - 15, 6, 15, col); rect(x + 2, y - 20, 2, 5, col); }
      rect(0, 78, N, 34, '#4a2e1c'); rect(0, 76, N, 4, '#8b5a36');
      rect(70, 54, 34, 22, '#b8bcc0'); rect(74, 70, 4, 6, '#222'); rect(86, 70, 4, 6, '#222');
      for (let x = 8; x < 64; x += 13) { ell(x + 4, 75, 6, 2, '#f2efe8'); rect(x, 68, 8, 7, '#f2efe8'); }
    },
    () => {   // restaurant: a menu board, laid tables with check cloths and wine
      back('#d9c7a8', 0.3);
      rect(6, 20, 26, 34, '#1f3328'); for (let y = 26; y < 50; y += 5) rect(10, y, 18, 1.5, '#e8e4da'); line(12, 54, 8, 92, '#5a3b22', 3); line(26, 54, 30, 92, '#5a3b22', 3);
      for (const [x, w] of [[38, 34], [76, 32]]) {
        rect(x, 62, w, 22, '#f4f1ea'); for (let i = 0; i < w; i += 6) for (let j = 0; j < 22; j += 6) if (((i + j) / 6) % 2 === 0) rect(x + i, 62 + j, 3, 3, '#b8322a');
        ell(x + 9, 61, 6, 2, '#ffffff'); ell(x + w - 9, 61, 6, 2, '#ffffff'); rect(x + w / 2 - 2, 44, 5, 17, '#1f3d24'); rect(x + w / 2 - 1, 38, 3, 6, '#1f3d24');
        rect(x - 3, 50, 3, 40, '#5a3b22'); rect(x + w, 50, 3, 40, '#5a3b22');
      }
      line(70, 0, 70, 14, '#222', 1); ell(70, 18, 9, 5, '#e9b04a');
    },
    () => {   // bakery: loaves and rounds on three shelves, baguettes in a basket
      back('#6b4a2c'); shelves([28, 52, 76], '#8a6038', 4);
      for (const y of [28, 52]) for (let x = 12; x < N - 6; x += 17) { ell(x, y - 6, 8, 6, pick(['#c98d3e', '#b97a30', '#d9a45a'])); line(x - 4, y - 9, x - 1, y - 4, '#8a5a22', 1.2); line(x + 1, y - 9, x + 4, y - 4, '#8a5a22', 1.2); }
      for (let x = 10; x < N - 6; x += 12) ell(x, 71, 5, 4, pick(['#e0b06a', '#c98d3e', '#f0d7a0']));
      rect(14, 92, 84, 18, '#9a6b3a'); for (let k = 0; k < 6; k++) ell(26 + k * 12, 88, 3.5, 16, '#d8a050', 0.3);
    },
    () => {   // supermarket: white shelving full of packets, red price strips
      back('#e8e8e4', 0.45); shelves([26, 50, 74, 98], '#cfcfca', 3);
      for (const y of [26, 50, 74, 98]) { for (let x = 4; x < N - 6; x += 7) { const h = 10 + Math.floor(R() * 8); rect(x, y - h, 6, h, pick(['#d23b2c', '#f0c419', '#2f7fd0', '#3aa35a', '#f08a1c', '#ffffff', '#8a3fb0'])); } rect(2, y + 3, N - 4, 2, '#c62828'); }
    },
    () => {   // grocer: cured meats hanging, cheese wheels on the counter, a crate of lemons
      back('#4d3a28'); line(4, 6, N - 4, 6, '#3a2a1c', 3);
      for (let x = 10; x < N - 8; x += 14) { line(x, 6, x, 12, '#ddd', 1); ell(x, 12 + 14, 4.5, 14, pick(['#7a2e22', '#8e3a28', '#6a2a1e'])); }
      rect(0, 70, N, 42, '#e7e1d2'); for (const x of [16, 40, 64]) { ell(x, 66, 11, 5, '#e7c36a'); rect(x - 11, 58, 22, 8, '#e7c36a'); ell(x, 58, 11, 5, '#f0d48a'); }
      rect(80, 52, 26, 16, '#8a6038'); for (let k = 0; k < 6; k++) ell(84 + (k % 3) * 9, 52 - (k > 2 ? 4 : 0), 4.5, 4, k % 2 ? '#f2d21a' : '#f39a1e');
      for (let x = 10; x < 70; x += 14) { rect(x, 80, 9, 14, '#c84b2a'); rect(x, 78, 9, 3, '#d6d6d6'); }
    },
    () => {   // clothes: a rail of shirts and dresses, a mannequin, folded stacks
      back('#e9e3da', 0.4); line(4, 14, 78, 14, '#333', 2);
      for (let x = 10; x < 74; x += 13) { const col = pick(['#c0392b', '#2c5aa0', '#f2f2f2', '#2e7d4f', '#e2b13c', '#8e44ad', '#1d1d1d']); line(x, 14, x, 19, '#666', 1);
        if (R() < 0.5) poly([x - 7, 22, x + 7, 22, x + 9, 30, x + 6, 30, x + 6, 56, x - 6, 56, x - 6, 30, x - 9, 30], col); else poly([x - 4, 20, x + 4, 20, x + 9, 62, x - 9, 62], col); }
      ell(94, 18, 6, 7, '#d8d4cc'); poly([86, 26, 102, 26, 108, 78, 80, 78], '#c2185b'); rect(92, 78, 4, 22, '#999');
      for (let x = 8; x < 76; x += 22) for (let k = 0; k < 4; k++) rect(x, 96 - k * 6, 18, 5, pick(['#2c5aa0', '#e2b13c', '#f2f2f2', '#555']));
    },
    () => {   // hairdresser: mirrors and a chair, the striped pole, scissors on the glass
      back('#dfe6e6', 0.4);
      for (const x of [10, 60]) { rect(x - 3, 12, 40, 50, '#2b2b2b'); rect(x, 15, 34, 44, '#a9bfc8'); rect(x + 6, 72, 22, 12, '#1d1d1d'); rect(x + 4, 60, 26, 14, '#262626'); rect(x + 15, 84, 4, 18, '#888'); }
      for (let y = 0; y < 30; y += 6) rect(52, 70 + y, 6, 3, y % 12 ? '#c62828' : '#ffffff');
      c.strokeStyle = '#ffffff'; c.lineWidth = 2.5; c.beginPath(); c.arc(40, 100, 5, 0, 6.28); c.arc(52, 100, 5, 0, 6.28); c.stroke(); line(44, 96, 60, 84, '#fff', 2.5); line(48, 96, 32, 84, '#fff', 2.5);
    },
    () => {   // pharmacy: a big green cross over white shelves of boxes, the counter
      back('#f4f6f4', 0.5); shelves([62, 84], '#d0d4d0', 3);
      for (const y of [62, 84]) for (let x = 4; x < N - 6; x += 8) rect(x, y - 12, 7, 12, pick(['#ffffff', '#cfe3f3', '#9fd1b0', '#2c6fb3', '#f1f1e8']));
      rect(0, 92, N, 20, '#f2f2f2'); rect(0, 92, N, 3, '#1ea34f');
      rect(44, 6, 24, 48, '#1ea34f'); rect(32, 18, 48, 24, '#1ea34f'); rect(48, 10, 16, 40, '#5fd08a'); rect(36, 22, 40, 16, '#5fd08a');
    },
    () => {   // hardware: tools on a pegboard, paint tins, a bucket and rope
      back('#c8a878', 0.55); for (let x = 6; x < N; x += 9) for (let y = 6; y < 60; y += 9) rect(x, y, 1.5, 1.5, '#7a6040');
      rect(10, 10, 4, 34, '#8a5a2c'); rect(4, 8, 16, 8, '#777'); line(30, 10, 42, 44, '#888', 5); ell(30, 10, 6, 6, '#888');
      poly([52, 14, 86, 14, 86, 30, 56, 30], '#aab0b5'); rect(86, 12, 12, 20, '#c0392b'); line(100, 10, 104, 48, '#444', 3); line(106, 10, 102, 48, '#444', 3);
      for (let x = 6; x < 70; x += 16) { const col = pick(['#c0392b', '#2c5aa0', '#f0c419', '#ffffff', '#2e7d4f']); rect(x, 78, 14, 20, '#9aa0a4'); rect(x, 72, 14, 6, col); ell(x + 7, 72, 7, 2, col); }
      rect(76, 74, 20, 26, '#4a6fa5'); for (let k = 0; k < 4; k++) { c.strokeStyle = '#9a7a4a'; c.lineWidth = 2.5; c.beginPath(); c.arc(96, 104 - k, 10 - k * 2, 0, 6.28); c.stroke(); }
    },
    () => {   // newsagent and tobacconist: a rack of magazines, folded papers, small packets
      back('#d8d2c4', 0.35); shelves([36, 70], '#6a5a48', 3);
      for (const y of [36, 70]) for (let x = 4; x < N - 14; x += 15) { const col = pick(['#c62828', '#1565c0', '#f9a825', '#2e7d32', '#6a1b9a', '#ef6c00', '#00838f']); rect(x, y - 28, 13, 28, col); rect(x + 2, y - 24, 9, 3, '#ffffff'); rect(x + 2, y - 10, 7, 2, '#ffffff'); }
      for (let x = 6; x < 60; x += 18) { rect(x, 82, 16, 22, '#e9e6dd'); for (let y = 86; y < 102; y += 4) rect(x + 2, y, 12, 1.5, '#333'); rect(x + 2, 83, 12, 3, '#111'); }
      for (let x = 66; x < N - 6; x += 9) for (let k = 0; k < 3; k++) rect(x, 100 - k * 9, 8, 8, pick(['#ffffff', '#c62828', '#1565c0', '#e0c050']));
    },
    () => {   // ceramics: painted plates on stands, jugs and vases
      back('#efe6d4', 0.35); shelves([50, 92], '#a07850', 3);
      for (const [x, y] of [[18, 30], [56, 30], [94, 30], [37, 72], [75, 72]]) { ell(x, y, 16, 16, '#fbf8f0'); c.strokeStyle = '#1e5aa8'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 13, 0, 6.28); c.stroke(); ell(x, y, 5, 3.5, '#f2c418'); ell(x + 5, y - 3, 3, 1.5, '#3a8a3a', 0.7); }
      for (const x of [10, 100]) { poly([x - 6, 92, x + 6, 92, x + 8, 76, x + 4, 66, x - 4, 66, x - 8, 76], x < 50 ? '#1e5aa8' : '#e07a2a'); }
    },
    () => {   // jeweller: dark velvet, stands with gold chains, rings and sparkle
      back('#14203a', 0.95);
      for (const x of [20, 56, 92]) { poly([x - 12, 70, x + 12, 70, x + 6, 30, x - 6, 30], '#2a3550'); ell(x, 28, 7, 6, '#2a3550'); c.strokeStyle = '#e3c15a'; c.lineWidth = 2; c.beginPath(); c.arc(x, 34, 9, 0.2, 2.94); c.stroke(); ell(x, 44, 2.5, 3.5, '#e8f0ff'); }
      rect(4, 84, N - 8, 20, '#2a3550'); for (let x = 12; x < N - 8; x += 13) { c.strokeStyle = R() < 0.5 ? '#e3c15a' : '#d7dbe0'; c.lineWidth = 2; c.beginPath(); c.arc(x, 92, 4, 0, 6.28); c.stroke(); }
      for (let k = 0; k < 14; k++) rect(R() * N, R() * N, 1.5, 1.5, '#ffffff');
    },
    () => {   // optician: rows of frames, an eye chart
      back('#e9ece9', 0.5); shelves([30, 58, 86], '#bfc4c4', 3);
      for (const y of [30, 58, 86]) for (let x = 12; x < 74; x += 20) { const col = pick(['#111', '#6b3e1e', '#b71c1c', '#1a3e7a']); c.strokeStyle = col; c.lineWidth = 2.5; c.beginPath(); c.arc(x - 4, y - 8, 5, 0, 6.28); c.moveTo(x + 9, y - 8); c.arc(x + 4, y - 8, 5, 0, 6.28); c.stroke(); }
      rect(80, 8, 28, 90, '#ffffff'); for (let k = 0; k < 7; k++) { const w = 20 - k * 2.6; rect(94 - w / 2, 14 + k * 12, w, 6 - k * 0.6, '#111'); }
    },
    () => {   // perfumery: glass shelves of small bottles in pale colours
      back('#f3e9ee', 0.45); shelves([36, 66, 96], '#d8e8ec', 2);
      for (const y of [36, 66, 96]) for (let x = 6; x < N - 8; x += 12) { const col = pick(['#f8bbd0', '#ce93d8', '#80deea', '#ffe082', '#f48fb1', '#b2dfdb']), h = 10 + Math.floor(R() * 8); rect(x, y - h, 9, h, col); rect(x + 3, y - h - 4, 3, 4, '#d4af37'); }
    },
    () => {   // florist: buckets of flowers, potted green
      back('#dfe8d8', 0.3);
      for (const x of [14, 42, 70, 98]) { poly([x - 11, 84, x + 11, 84, x + 8, 110, x - 8, 110], '#9aa3a8'); const col = pick(['#e53935', '#fdd835', '#f06292', '#ffffff', '#8e24aa', '#fb8c00']);
        for (let k = 0; k < 7; k++) { const fx = x - 9 + R() * 18, fy = 52 + R() * 26; line(x, 84, fx, fy, '#3e8e41', 1.5); ell(fx, fy, 4.5, 4.5, col); } }
      for (const x of [20, 56, 92]) { rect(x - 7, 30, 14, 12, '#b5651d'); ell(x, 22, 13, 11, '#2e7d32'); ell(x + 4, 18, 7, 6, '#43a047'); }
    },
    () => {   // stationer and estate agent: cards in a grid (a picture and lines), notebooks below
      back('#e8e6e0', 0.35);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { const x = 5 + k * 26, y = 5 + r * 28; rect(x, y, 23, 25, '#ffffff'); rect(x + 2, y + 2, 19, 11, pick(['#7fb3d5', '#a5d6a7', '#ffcc80', '#ef9a9a'])); poly([x + 5, y + 10, x + 11, y + 5, x + 17, y + 10], '#8d6e63'); rect(x + 6, y + 10, 10, 3, '#d7ccc8'); rect(x + 2, y + 16, 15, 1.5, '#555'); rect(x + 2, y + 20, 11, 1.5, '#999'); }
      for (let x = 6; x < N - 8; x += 11) rect(x, 92, 9, 18, pick(['#c62828', '#1565c0', '#f9a825', '#2e7d32', '#6a1b9a']));
    },
  ];
  tiles.forEach((draw, i) => {
    c.save(); c.translate((i % GOODS_COLS) * N, Math.floor(i / GOODS_COLS) * N); c.beginPath(); c.rect(0, 0, N, N); c.clip();
    draw(); c.restore();
  });
}
