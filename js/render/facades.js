// Detailed building geometry for the chunks near the camera, as plain typed arrays per material (no three.js), so
// it can be built in a worker. The facade grammar is the approved look mockup's (mockup/index.html): stucco walls
// with a weathered foot, a stone cornice, framed windows with louvred shutters (open, closed or ajar), shop arches
// with striped awnings, balconies with iron rails, doors in stone surrounds, roof terraces with stair heads, water
// tanks and aerials. The generated town adds: footprints at any angle, ground sloping under a building (doors only
// where the street meets the floor, arched boat stores under tall plinths, no windows below ground), party walls
// left plain (town.open), outbuildings, and a rank per window that decides when it lights up at night. A shop opening's
// rank is negative and holds its kind (shop, restaurant or bar, js/sim/world/lighting.js) and its place in the closing
// order: rank = -1 - (kind - 2) - 0.98 frac (town.js lights it while its kind is open).
// One layout rule decides every opening (layoutBuilding): the detailed facade builds its geometry from that list, and
// the far box (town.js) draws the same list from its vertex attributes (encodeWall; decodeWall reads them back).
//   const parts = chunkFacades(buildings)  ->  { wall, trim, shut, glass, rail }, each { P, N, U, K, I } (+ R for glass)
//   const lights = shopLights(buildings)   ->  [{ x, y, z, nx, nz, area, kind, frac }] every shop opening as a light
//                                             source (0.5 m inside the opening, facing out), without building geometry
//   const L = layoutBuilding(b)            ->  { col, shc, C4, walls: [4 x wall], roof } (below)
//   encodeWall(wall, b) -> Float32Array(ENC_CELLS); decodeWall(cells, meta) -> openings as the box's shader reads them
import { makeRng } from '../sim/rng.js';
import { kindOf } from '../sim/world/lighting.js';

const lin = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
// the Procida house: "yellow, pink, light blue, green, white" lime washes (research report)
export const PAL = [0xe9c46a, 0xe7a77c, 0xd99a8e, 0xefe4cc, 0xa9c7d6, 0xe0b35c, 0xf1d7ae, 0xc7d6b4, 0xe4937a, 0xf3ead8, 0xd6b48a].map(lin);
export const SHUTC = [0x2f5d50, 0x3d6b7a, 0x6b4a32, 0x7d8f6b, 0x27445f, 0x8a3b2e, 0xcfc7b4].map(lin);
export const DOORC = [0x5a3d28, 0x27445f, 0x2f5d50, 0x6e2a22, 0x3a3a38].map(lin);
export const FRAMEC = lin(0xe9e3d6), STONEC = lin(0xb3a892);
export const IRON = lin(0x20272b), DARK = [0.012, 0.01, 0.009], ROOFC = lin(0xa89684), AWN = [0xb5362c, 0x27607a, 0x2f6b4f, 0xd9a441].map(lin), CANVAS = lin(0xefe9da), TANK = lin(0xcfd3d6), GARAGE = lin(0x8d9296);
// colours of lit windows (linear, above 1 so they bloom through tone mapping): warm tungsten and LED, a few cool screens
export const LITW = [[2.6, 1.9, 1.0], [2.4, 1.7, 0.9], [3.0, 2.3, 1.3], [1.5, 1.9, 2.6], [2.2, 1.5, 0.7]];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

class MB {
  constructor(s = 1, ranked = false) { this.P = []; this.N = []; this.U = []; this.K = []; this.I = []; this.R = ranked ? [] : null; this.s = s; this.rank = 0; }
  v(p, n, u, c) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.U.push(u[0], u[1]); this.K.push(c[0], c[1], c[2]); if (this.R) this.R.push(this.rank); return this.P.length / 3 - 1; }
  auv(p, n) { const s = this.s; return Math.abs(n[1]) > 0.7 ? [p[0] * s, p[2] * s] : [(p[0] * n[2] - p[2] * n[0]) * s, p[1] * s]; }
  quad(a, b, c, d, col, uv) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const n = [nx, ny, nz], cs = Array.isArray(col[0]) ? col : [col, col, col, col], pts = [a, b, c, d];
    const id = pts.map((p, i) => this.v(p, n, uv ? uv[i] : this.auv(p, n), cs[i]));
    this.I.push(id[0], id[1], id[2], id[0], id[2], id[3]);
  }
  dq(a, b, c, d, col) { this.quad(a, b, c, d, col); this.quad(d, c, b, a, col); }
  // oriented box from centre c and axes U, V, W (unit) with sizes; `faces` limits which of its six faces are made
  obox(c, U, V, W, su, sv, sw, col, faces = 63) {
    const h = [su / 2, sv / 2, sw / 2];
    const pt = (a, b, d) => [c[0] + U[0] * a * h[0] + V[0] * b * h[1] + W[0] * d * h[2], c[1] + U[1] * a * h[0] + V[1] * b * h[1] + W[1] * d * h[2], c[2] + U[2] * a * h[0] + V[2] * b * h[1] + W[2] * d * h[2]];
    if (faces & 1) this.quad(pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1), col);      // +W (front)
    if (faces & 2) this.quad(pt(1, -1, -1), pt(-1, -1, -1), pt(-1, 1, -1), pt(1, 1, -1), col);  // -W
    if (faces & 4) this.quad(pt(1, -1, 1), pt(1, -1, -1), pt(1, 1, -1), pt(1, 1, 1), col);      // +U
    if (faces & 8) this.quad(pt(-1, -1, -1), pt(-1, -1, 1), pt(-1, 1, 1), pt(-1, 1, -1), col);  // -U
    if (faces & 16) this.quad(pt(-1, 1, 1), pt(1, 1, 1), pt(1, 1, -1), pt(-1, 1, -1), col);     // +V (top)
    if (faces & 32) this.quad(pt(-1, -1, -1), pt(1, -1, -1), pt(1, -1, 1), pt(-1, -1, 1), col); // -V (bottom)
  }
  cyl(cx, y0, cz, r0, r1, h, col, seg = 10) {
    const b = this.P.length / 3;
    for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, c = Math.cos(a), s = Math.sin(a); this.v([cx + c * r0, y0, cz + s * r0], [c, 0, s], [i / seg, 0], col); this.v([cx + c * r1, y0 + h, cz + s * r1], [c, 0, s], [i / seg, 1], col); }
    for (let i = 0; i < seg; i++) { const A = b + i * 2, B = A + 2; this.I.push(A, A + 1, B + 1, A, B + 1, B); }
    const ct = this.v([cx, y0 + h, cz], [0, 1, 0], [0.5, 0.5], col), b2 = this.P.length / 3;
    for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832; this.v([cx + Math.cos(a) * r1, y0 + h, cz + Math.sin(a) * r1], [0, 1, 0], [0.5, 0.5], col); }
    for (let i = 0; i < seg; i++) this.I.push(ct, b2 + i + 1, b2 + i);
  }
  pack() {
    if (!this.I.length) return null;
    const nv = this.P.length / 3;
    return { P: new Float32Array(this.P), N: new Float32Array(this.N), U: new Float32Array(this.U), K: new Float32Array(this.K), I: nv > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I), R: this.R ? new Float32Array(this.R) : null };
  }
}

// A wall from (ax, az) to (bx, bz), foot y0 to top y1, outward normal on its right ((-tz, tx)). Colour bands darken
// the foot (splash and grime) and the top edge; they follow the ground at each end (gA, gB).
export const BAND_K = [0.62, 0.82, 1, 1, 0.88];
function wall(mb, ax, az, bx, bz, y0, y1, col, gA, gB) {
  const bands = (g) => { const y = [y0, Math.max(y0, g + 0.4), Math.max(y0, g + 1.5), y1 - 0.7, y1]; for (let i = 1; i < 5; i++) y[i] = Math.min(y1, Math.max(y[i], y[i - 1])); return y; };
  const ya = bands(gA), yb = bands(gB), ks = BAND_K;
  for (let i = 0; i < 4; i++) {
    if (ya[i + 1] - ya[i] < 0.01 && yb[i + 1] - yb[i] < 0.01) continue;
    mb.quad([ax, ya[i], az], [bx, yb[i], bz], [bx, yb[i + 1], bz], [ax, ya[i + 1], az], [mul(col, ks[i]), mul(col, ks[i]), mul(col, ks[i + 1]), mul(col, ks[i + 1])]);
  }
}

// ---- the layout rule: every random draw of the grammar, in its order, and what it decides ----
// Opening sizes (m): w wide, h high, y their sill above the storey's floor; shutter leaves are w/2 wide each.
export const OPEN = { win0: { w: 0.95, h: 1.35, y: 1.15 }, win: { w: 1.0, h: 1.5, y: 0.95 }, balc: { w: 1.05, h: 2.25, y: 0.06 }, shed: { w: 0.6, h: 0.7, y: 1.2 } };
export const AJAR = [0.9, 1.3];   // the angle of an ajar leaf off the wall's line (rad)
// A wall: { A, B, gA, gB, L, o, bays, bw, open } (o: the grammar's options, below); an opening:
//   { kind, bay, storey, tc, t0, t1, y0, y1, ... } with t along the wall from A and y the world height of its
//   rectangle (the glass of a window, the leaf of a door, the opening of a shop or store); kind:
//   'window' (shutters open or ajar), 'shuttered' (closed), 'balcony' (a French window over a slab and rail),
//   'door', 'shop' (with its awning or none), 'store' (an arched boat store under a tall plinth), 'sheddoor', 'garage'
// Windows carry rank (0..1), lit (LITW index), shut (0 open, 1 closed, 2 ajar), th ([left, right] when ajar); doors col
// (DOORC index), shops sk, frac, rank, lit, awn (AWN index or -1); stores hr; garages k (GARAGE factor); balconies
// glass (false when the window would be below the ground) and slab (the slab's width).
function wallLayout(R, A, B, gA, gB, fy0, floors, gh, fh, o) {
  const [ax, az] = A, [bx, bz] = B, L = Math.hypot(bx - ax, bz - az), wl = { A, B, gA, gB, L, o, bays: 1, bw: L, open: [] };
  if (L < 0.5) { wl.skip = true; return wl; }
  if (o.plain) return wl;
  const rnd = () => R.next(), rr = (a, b) => a + (b - a) * rnd(), pickI = (n) => Math.floor(rnd() * n);
  const ground = (t) => gA + (gB - gA) * t / L, out = wl.open;
  const win = (bay, storey, tc, yb, w, h, kind = 'window') => {
    if (yb < ground(tc) + 0.35) return null;                              // below the ground on a dug-in side
    const rank = rnd(), lit = pickI(LITW.length), r = rnd(), shut = r < 0.2 ? 1 : r < 0.74 ? 0 : 2, th = shut === 2 ? [rr(AJAR[0], AJAR[1]), rr(AJAR[0], AJAR[1])] : null;
    const op = { kind: kind === 'window' && shut === 1 ? 'shuttered' : kind, bay, storey, tc, t0: tc - w / 2, t1: tc + w / 2, y0: yb, y1: yb + h, w, h, rank, lit, shut, th };
    out.push(op); return op;
  };
  const bays = Math.max(1, Math.floor((L - 0.6) / (o.bay || 2.8))), bw = L / bays, dens = o.dens ?? 1;
  wl.bays = bays; wl.bw = bw;
  if (o.shed) {   // one door (a wide store door on bigger sheds) and perhaps a small window
    const tc = L * rr(0.3, 0.7), wide = L > 3.4 && rnd() < 0.5, dw = wide ? 2.2 : 0.9; wl.shedT = tc;
    if (fy0 - ground(tc) < 0.4) out.push(wide ? { kind: 'garage', bay: -1, storey: 0, tc, t0: tc - dw / 2, t1: tc + dw / 2, y0: fy0, y1: fy0 + 2.1, k: rr(0.8, 1.1) } : { kind: 'sheddoor', bay: -1, storey: 0, tc, t0: tc - dw / 2, t1: tc + dw / 2, y0: fy0, y1: fy0 + 2.0, col: pickI(DOORC.length) });
    if (!wide && L > 2.8 && rnd() < 0.5) { const t2 = tc < L / 2 ? tc + 1.0 : tc - 1.0; win(-1, 0, t2, fy0 + OPEN.shed.y, OPEN.shed.w, OPEN.shed.h); }
    return wl;
  }
  for (let f = 0; f < floors; f++) {
    const fy = f === 0 ? fy0 : fy0 + gh + (f - 1) * fh;
    for (let k = 0; k < bays; k++) {
      const tc = (k + 0.5) * bw, r = rnd(), rise = fy0 - ground(tc);
      if (f === 0) {
        if (rise > 2.3) {   // a tall plinth: an arched store at street level, as under Procida's houses
          if (rnd() < 0.6) { const gy = ground(tc) + 0.02, w = Math.min(2.0, bw - 0.5), hr = Math.min(1.3, rise - w / 2 - 0.3); if (hr > 0.5) out.push({ kind: 'store', bay: k, storey: 0, tc, t0: tc - w / 2, t1: tc + w / 2, y0: gy, y1: gy + hr - 0.05 + w / 2, w, hr, gy }); }
          if (rnd() < 0.3 * dens) win(k, 0, tc, fy + OPEN.win0.y, OPEN.win0.w, OPEN.win0.h);
          continue;
        }
        const canDoor = rise < 0.45;
        if (o.shops && canDoor && r < 0.62) {
          const w = Math.min(2.3, bw - 0.7), sk = kindOf(rnd()), lit = pickI(LITW.length), aw = rnd() < 0.55 ? pickI(AWN.length) : -1;
          out.push({ kind: 'shop', bay: k, storey: 0, tc, t0: tc - w / 2, t1: tc + w / 2, y0: fy, y1: fy + 1.95 + w / 2, w, sk: sk.kind, frac: sk.frac, rank: -1 - (sk.kind - 2) - 0.98 * sk.frac, lit, awn: aw, aw: Math.min(3, bw - 0.1), ay: fy + 3.25 });
        }
        else if (canDoor && r < (o.doorP ?? 0.3)) out.push({ kind: 'door', bay: k, storey: 0, tc, t0: tc - 0.52, t1: tc + 0.52, y0: fy, y1: fy + 2.35, col: pickI(DOORC.length), step: fy - ground(tc) });
        else if (r < 0.3 + 0.55 * dens) win(k, 0, tc, fy + OPEN.win0.y, OPEN.win0.w, OPEN.win0.h);
      } else if (rnd() < dens) {
        if (o.balc && r < o.balc) {
          const op = win(k, f, tc, fy + OPEN.balc.y, OPEN.balc.w, OPEN.balc.h, 'balcony'), slab = Math.min(2.0, bw - 0.5);
          if (op) { op.glass = true; op.slab = slab; op.fy = fy; }
          else out.push({ kind: 'balcony', bay: k, storey: f, tc, t0: tc - OPEN.balc.w / 2, t1: tc + OPEN.balc.w / 2, y0: fy + OPEN.balc.y, y1: fy + OPEN.balc.y + OPEN.balc.h, w: OPEN.balc.w, h: OPEN.balc.h, glass: false, slab, fy });
        }
        else win(k, f, tc, fy + OPEN.win.y, OPEN.win.w, OPEN.win.h);
      }
    }
  }
  return wl;
}

// the roof's draws: the terrace's tone, then (on roofs of 4.5 m and more each way) a stair head, a tank and an aerial,
// each at (u, v) in the building's frame or null
function roofLayout(R, b) {
  const rnd = () => R.next(), rr = (a, c) => a + (c - a) * rnd(), hw = b.w / 2, hd = b.d / 2;
  if (b.kind === 'shed') return { k: rr(0.8, 1.05), stair: null, tank: null, aerial: null };
  const out = { k: rr(0.85, 1.1), stair: null, tank: null, aerial: null };
  if (b.w < 4.5 || b.d < 4.5) return out;
  const spot = () => { const u = rr(-hw + 1.5, hw - 1.5), v = rr(-hd + 1.5, hd - 1.5); return [u, v]; };
  if (rnd() < 0.6) out.stair = spot();
  if (rnd() < 0.5) out.tank = spot();
  if (rnd() < 0.6) out.aerial = spot();
  return out;
}

export function layoutBuilding(b) {
  const R = makeRng(b.id * 7919 + 17), c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2, hd = b.d / 2;
  const W = (u, v) => [b.x + u * c + v * s, b.z - u * s + v * c];
  const tone = 0.92 + 0.14 * R.next(), col = mul(PAL[b.color % PAL.length], tone), shc = SHUTC[b.shutter % SHUTC.length];
  // corners (town.hc order): 0 back-left, 1 back-right, 2 front-right, 3 front-left; facades run with the outside on the right
  const C4 = [W(-hw, -hd), W(hw, -hd), W(hw, hd), W(-hw, hd)], g = b.hc;
  const shed = b.kind === 'shed', rural = b.kind === 'rural' || b.kind === 'village';
  const front = shed ? { shed: true } : { shops: b.shops, balc: rural ? 0.12 : b.kind === 'old' ? 0.2 : 0.38, dens: 1, doorP: 0.32 };
  const other = shed ? { plain: true, shed: true } : { dens: rural ? 0.7 : 0.55, doorP: 0.12, balc: rural ? 0.05 : 0.15, bay: 3.0 };
  const walls = WALLS.map(([ia, ib, bit, isFront]) => wallLayout(R, C4[ia], C4[ib], g[ia], g[ib], b.floor0, b.floors, b.gh, b.fh, (b.open & bit) ? (isFront ? front : other) : { plain: true, shed }));
  return { W, tone, col, shc, C4, walls, roof: roofLayout(R, b) };
}
// the four facades: corner from, corner to, the side's bit in b.open, front
export const WALLS = [[3, 2, 1, true], [2, 1, 2, false], [1, 0, 4, false], [0, 3, 8, false]];

// ---- geometry from the layout ----
// One facade: the wall from A to B plus its openings. y0 = foot of the wall; fy0 = ground-floor level; top = level of
// the top floor's ceiling; H = parapet top.
function facade(M, wl, y0, fy0, floors, gh, fh, H, col, shc) {
  if (wl.skip) return;
  const { A: [ax, az], B: [bx, bz], gA, gB, L, o } = wl;
  const tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx;
  const ground = (t) => gA + (gB - gA) * t / L, top = fy0 + gh + (floors - 1) * fh;
  wall(M.wall, ax, az, bx, bz, y0, H, col, gA, gB);
  const T = [tx, 0, tz], Nn = [nx, 0, nz], Y = [0, 1, 0];
  const P = (t, y, off = 0) => [ax + tx * t + nx * off, y, az + tz * t + nz * off];
  const rect = (mb, t0, t1, ya, yb, off, c) => mb.quad(P(t0, ya, off), P(t1, ya, off), P(t1, yb, off), P(t0, yb, off), c);
  if (!o.shed) M.trim.obox(P(L / 2, top + 0.14, 0.08), T, Y, Nn, L + 0.1, 0.2, 0.2, mul(STONEC, 1.08), 1 | 16 | 32);   // cornice
  if (o.plain) return;
  const win = (op) => {
    const { tc, w, h } = op, yb = op.y0;
    rect(M.trim, tc - w / 2 - 0.09, tc + w / 2 + 0.09, yb - 0.09, yb + h + 0.09, 0.02, FRAMEC);
    M.glass.rank = op.rank; rect(M.glass, tc - w / 2, tc + w / 2, yb, yb + h, 0.04, LITW[op.lit]);
    rect(M.trim, tc - 0.025, tc + 0.025, yb, yb + h, 0.05, FRAMEC);
    M.trim.obox(P(tc, yb - 0.13, 0.09), T, Y, Nn, w + 0.3, 0.08, 0.2, STONEC, 1 | 16 | 32);   // sill
    const pw = w / 2;
    [-1, 1].forEach((sg, i) => {
      if (op.shut === 1) M.shut.obox(P(tc + sg * pw / 2, yb + h / 2, 0.075), T, Y, Nn, pw - 0.01, h, 0.04, shc, 1);               // closed
      else if (op.shut === 0) M.shut.obox(P(tc + sg * (w / 2 + pw / 2 + 0.02), yb + h / 2, 0.07), T, Y, Nn, pw, h, 0.04, shc, 1 | 4 | 8); // open flat
      else { const th = op.th[i], D = [tx * sg * Math.cos(th) + nx * Math.sin(th), 0, tz * sg * Math.cos(th) + nz * Math.sin(th)], hp = P(tc + sg * w / 2, yb + h / 2, 0.05);
        M.shut.obox([hp[0] + D[0] * pw / 2, hp[1], hp[2] + D[2] * pw / 2], D, Y, [-D[2], 0, D[0]], pw, h, 0.04, shc, 1 | 2); }                   // ajar
    });
  };
  const balcony = (tc, fy, w) => {
    M.trim.obox(P(tc, fy - 0.02, 0.42), T, Y, Nn, w, 0.12, 0.84, mul(STONEC, 0.95), 1 | 4 | 8 | 16 | 32);
    const ya = fy + 0.04, yb = fy + 1.09, rq = (a, b, uu) => M.rail.quad(a, b, [b[0], yb, b[2]], [a[0], yb, a[2]], [1, 1, 1], [[0, 0], [uu, 0], [uu, 1], [0, 1]]);
    rq(P(tc - w / 2 + 0.03, ya, 0.8), P(tc + w / 2 - 0.03, ya, 0.8), w / 0.12); rq(P(tc - w / 2 + 0.03, ya, 0.02), P(tc - w / 2 + 0.03, ya, 0.8), 6.6); rq(P(tc + w / 2 - 0.03, ya, 0.8), P(tc + w / 2 - 0.03, ya, 0.02), 6.6);
  };
  // a round-headed opening: w wide, straight sides hr high; uv 0..1 across and up it (a shop's interior glow uses them)
  const arch = (mb, tc, yb, w, hr, off, c) => {
    const H = hr + w / 2, ctr = mb.v(P(tc, yb + hr * 0.5, off), Nn, [0.5, hr * 0.5 / H], c), ring = [mb.v(P(tc - w / 2, yb, off), Nn, [0, 0], c), mb.v(P(tc + w / 2, yb, off), Nn, [1, 0], c)];
    for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI; ring.push(mb.v(P(tc + Math.cos(a) * w / 2, yb + hr + Math.sin(a) * w / 2, off), Nn, [0.5 + Math.cos(a) / 2, (hr + Math.sin(a) * w / 2) / H], c)); }
    for (let i = 0; i < ring.length; i++) mb.I.push(ctr, ring[i], ring[(i + 1) % ring.length]);
  };
  const awning = (tc, y, w, ac) => { const n = 8; for (let i = 0; i < n; i++) { const t0 = tc - w / 2 + w * i / n, t1 = t0 + w / n; M.trim.dq(P(t0, y, 0.05), P(t1, y, 0.05), P(t1, y - 0.6, 1.35), P(t0, y - 0.6, 1.35), i % 2 ? ac : CANVAS); } };
  for (const op of wl.open) {
    const tc = op.tc;
    if (op.kind === 'window' || op.kind === 'shuttered') win(op);
    else if (op.kind === 'balcony') { if (op.glass) win(op); balcony(tc, op.fy, op.slab); }
    else if (op.kind === 'store') { arch(M.trim, tc, op.gy, op.w + 0.3, op.hr, 0.02, STONEC); arch(M.trim, tc, op.gy, op.w, op.hr - 0.05, 0.04, DARK); }
    else if (op.kind === 'shop') {
      const fy = op.y0, w = op.w; arch(M.trim, tc, fy, w + 0.3, 2.05, 0.02, STONEC); M.glass.rank = op.rank; arch(M.glass, tc, fy, w, 1.95, 0.04, LITW[op.lit]);
      if (M.lights) { const q = P(tc, fy + 1.3, -0.5); M.lights.push({ x: q[0], y: q[1], z: q[2], nx, nz, area: w * 1.95 + Math.PI * w * w / 8, kind: op.sk, frac: op.frac }); }
      if (op.awn >= 0) awning(tc, op.ay, op.aw, AWN[op.awn]);
    }
    else if (op.kind === 'door') {
      const fy = op.y0; rect(M.trim, tc - 0.68, tc + 0.68, fy, fy + 2.55, 0.02, STONEC); rect(M.trim, tc - 0.52, tc + 0.52, fy, fy + 2.35, 0.045, DOORC[op.col]);
      const step = fy - ground(tc); M.trim.obox(P(tc, fy - step / 2 + 0.03, 0.22), T, Y, Nn, 1.5, step + 0.06, 0.42, STONEC, 1 | 4 | 8 | 16);
    }
    else if (op.kind === 'sheddoor') rect(M.trim, op.t0, op.t1, fy0, fy0 + 2.0, 0.03, DOORC[op.col]);
    else if (op.kind === 'garage') rect(M.trim, op.t0, op.t1, fy0, fy0 + 2.1, 0.03, mul(GARAGE, op.k));
  }
}

// The flat roof: a terrace slab inside the parapet, the parapet's inner face and cap, and roof clutter.
function roof(M, rl, b, W, col) {
  const hw = b.w / 2, hd = b.d / 2, H = b.height;
  if (b.kind === 'shed') { const [p0, p1, p2, p3] = [W(-hw, hd), W(hw, hd), W(hw, -hd), W(-hw, -hd)]; M.trim.quad([p0[0], H, p0[1]], [p1[0], H, p1[1]], [p2[0], H, p2[1]], [p3[0], H, p3[1]], mul(ROOFC, rl.k)); return; }
  const ry = H - 0.55, i = 0.2, c4 = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]], in4 = [[-hw + i, hd - i], [hw - i, hd - i], [hw - i, -hd + i], [-hw + i, -hd + i]];
  const O = c4.map(([u, v]) => W(u, v)), In = in4.map(([u, v]) => W(u, v));
  M.trim.quad([In[0][0], ry, In[0][1]], [In[1][0], ry, In[1][1]], [In[2][0], ry, In[2][1]], [In[3][0], ry, In[3][1]], mul(ROOFC, rl.k));
  const pc = mul(col, 0.88), cap = mul(col, 1.02);
  for (let k = 0; k < 4; k++) {
    const a = In[k], c = In[(k + 1) % 4], oa = O[k], oc = O[(k + 1) % 4];
    M.wall.quad([c[0], ry, c[1]], [a[0], ry, a[1]], [a[0], H, a[1]], [c[0], H, c[1]], pc);          // inner face, looking inward
    M.wall.quad([oa[0], H, oa[1]], [oc[0], H, oc[1]], [c[0], H, c[1]], [a[0], H, a[1]], cap);        // cap
  }
  if (rl.stair) { const [x, z] = W(...rl.stair), c = Math.cos(b.yaw), s = Math.sin(b.yaw); M.wall.obox([x, ry + 1.1, z], [c, 0, -s], [0, 1, 0], [s, 0, c], 2.2, 2.2, 2.6, mul(col, 0.95), 1 | 2 | 4 | 8 | 16); }
  if (rl.tank) { const [x, z] = W(...rl.tank); M.trim.cyl(x, ry, z, 0.55, 0.55, 1.1, TANK, 10); }
  if (rl.aerial) { const [x, z] = W(...rl.aerial); M.trim.obox([x, ry + 1.3, z], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.05, 2.6, 0.05, IRON, 1 | 2 | 4 | 8); }
}

function building(M, b) {
  const Lb = layoutBuilding(b);
  Lb.walls.forEach((wl) => facade(M, wl, b.y0, b.floor0, b.floors, b.gh, b.fh, b.height, Lb.col, Lb.shc));
  roof(M, Lb.roof, b, Lb.W, Lb.col);
}

// the street door the facade really has: the door on the building's front wall nearest the wall's middle, as [x, z] on
// the wall, or null (two front walls in three have none: a door stands in a ground-floor bay about one time in three)
export function streetDoor(b) {
  const wl = layoutBuilding(b).walls[0]; let best = null, bd = Infinity;
  for (const op of wl.open || []) if (op.kind === 'door') { const d = Math.abs(op.tc - wl.L / 2); if (d < bd) { bd = d; best = op; } }
  if (!best) return null;
  const t = best.tc / wl.L; return [wl.A[0] + (wl.B[0] - wl.A[0]) * t, wl.A[1] + (wl.B[1] - wl.A[1]) * t];
}

// every shop opening of the layout as a light source (as the facade builder lists them)
export function shopLights(buildings) {
  const lights = [];
  for (const b of buildings) for (const wl of layoutBuilding(b).walls) {
    if (wl.skip) continue;
    const [ax, az] = wl.A, [bx, bz] = wl.B, L = wl.L, tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx;
    for (const op of wl.open) if (op.kind === 'shop') { const w = op.w, t = op.tc, off = -0.5; lights.push({ x: ax + tx * t + nx * off, y: op.y0 + 1.3, z: az + tz * t + nz * off, nx, nz, area: w * 1.95 + Math.PI * w * w / 8, kind: op.sk, frac: op.frac }); }
  }
  return lights;
}

export function chunkFacades(buildings) {
  const M = { wall: new MB(0.4), trim: new MB(1), shut: new MB(2), glass: new MB(1, true), rail: new MB(1) };
  for (const b of buildings) building(M, b);
  const out = {}; for (const k in M) out[k] = M[k].pack(); return out;
}

// ---- the far box's picture of the same layout ----
// Every wall of the box carries ENC_CELLS floats, one per bay and storey (cell = storey * ENC_BAYS + bay), each an
// integer below 2^24 (exact in a float):
//   bits 0-2 kind (0 none, 1 window, 2 balcony, 3 door, 4 shop; on a shed's wall 5 shed door, 6 garage)
//   bit 3 an arched store under this bay (ground storey of a tall plinth)
//   bits 4-5 shutters (0 open, 1 closed, 2 ajar); bits 6-8 colour (LITW index, DOORC index for doors)
//   bits 9-16 and 22-23 rank of a window or frac of a shop, in 1024ths (its 8 high bits, then its 2 low bits)
//   bits 17-18 a shop's kind - 2, or an ajar window's left leaf angle (AJAR in quarters); bits 19-20 the awning's
//   colour (AWN), or the right leaf's angle; bit 21 an awning (shop), or no window over the balcony's slab
// A shed's front: cell 0 its door (kind 5 or 6, the door's centre in cm in bits 9-19, DOORC index or the garage's
// tone in eighths of 0.8..1.1 in bits 6-8; the centre is stored even without a door), cell 1 its window (at the door's
// centre plus or minus 1 m, towards the middle).
export const ENC_BAYS = 5, ENC_FLOORS = 4, ENC_CELLS = ENC_BAYS * ENC_FLOORS;
const KIND = { window: 1, shuttered: 1, balcony: 2, door: 3, shop: 4, sheddoor: 5, garage: 6 };
const q10 = (x) => { const q = Math.min(1023, Math.max(0, Math.floor(x * 1024))); return ((q >> 2) << 9) | ((q & 3) << 22); }, qa = (th) => Math.min(3, Math.max(0, Math.floor((th - AJAR[0]) / (AJAR[1] - AJAR[0]) * 4)));
function winBits(op) { return (op.shut << 4) | (op.lit << 6) | q10(op.rank) | (op.shut === 2 ? (qa(op.th[0]) << 17) | (qa(op.th[1]) << 19) : 0); }
export function encodeWall(wl) {
  const cells = new Float32Array(ENC_CELLS);
  if (wl.skip || wl.o.plain) return cells;
  if (wl.o.shed) {
    let c0 = Math.round(wl.shedT * 100) << 9;
    for (const op of wl.open) {
      if (op.kind === 'sheddoor') c0 |= 5 | (op.col << 6);
      else if (op.kind === 'garage') c0 |= 6 | (Math.min(7, Math.max(0, Math.floor((op.k - 0.8) / 0.3 * 8))) << 6);
      else cells[1] = 1 | winBits(op);
    }
    cells[0] = c0; return cells;
  }
  const at = new Int32Array(ENC_CELLS);
  for (const op of wl.open) {
    const i = op.storey * ENC_BAYS + op.bay;
    if (op.kind === 'store') { at[i] |= 8; continue; }
    let c = KIND[op.kind];
    if (op.kind === 'window' || op.kind === 'shuttered') c |= winBits(op);
    else if (op.kind === 'balcony') c |= op.glass ? winBits(op) : 1 << 21;
    else if (op.kind === 'door') c |= op.col << 6;
    else if (op.kind === 'shop') c |= (op.lit << 6) | q10(op.frac) | ((op.sk - 2) << 17) | (op.awn >= 0 ? (op.awn << 19) | (1 << 21) : 0);
    at[i] |= c;
  }
  cells.set(at); return cells;
}
// The openings the box's shader draws from a wall's cells (the same rule in JS, for the tests). meta: { L, bays, bw, fy0,
// floors, gh, fh, gA, gB, shed }; heights are world heights.
export function decodeWall(cells, m) {
  const out = [], ground = (t) => m.gA + (m.gB - m.gA) * t / m.L, deq = (c) => (((c >> 9 & 255) << 2 | (c >> 22 & 3)) + 0.5) / 1024, dth = (q) => AJAR[0] + (AJAR[1] - AJAR[0]) * (q + 0.5) / 4;
  const winOf = (c, bay, storey, tc, yb, d, kind) => { const shut = c >> 4 & 3; return { kind: kind === 'window' && shut === 1 ? 'shuttered' : kind, bay, storey, tc, t0: tc - d.w / 2, t1: tc + d.w / 2, y0: yb, y1: yb + d.h, shut, lit: c >> 6 & 7, rank: deq(c), th: shut === 2 ? [dth(c >> 17 & 3), dth(c >> 19 & 3)] : null }; };
  if (m.shed) {
    const c0 = cells[0] | 0, c1 = cells[1] | 0, tc = (c0 >> 9 & 2047) / 100, k = c0 & 7;
    if (k === 5) out.push({ kind: 'sheddoor', bay: -1, storey: 0, tc, t0: tc - 0.45, t1: tc + 0.45, y0: m.fy0, y1: m.fy0 + 2.0, col: c0 >> 6 & 7 });
    if (k === 6) out.push({ kind: 'garage', bay: -1, storey: 0, tc, t0: tc - 1.1, t1: tc + 1.1, y0: m.fy0, y1: m.fy0 + 2.1, k: 0.8 + 0.3 * ((c0 >> 6 & 7) + 0.5) / 8 });
    if ((c1 & 7) === 1) { const t2 = tc < m.L / 2 ? tc + 1.0 : tc - 1.0; out.push(winOf(c1, -1, 0, t2, m.fy0 + OPEN.shed.y, OPEN.shed, 'window')); }
    return out;
  }
  for (let f = 0; f < m.floors; f++) {
    const fy = f === 0 ? m.fy0 : m.fy0 + m.gh + (f - 1) * m.fh;
    for (let k = 0; k < m.bays; k++) {
      const c = cells[f * ENC_BAYS + k] | 0, kind = c & 7, tc = (k + 0.5) * m.bw;
      if (c & 8) { const w = Math.min(2.0, m.bw - 0.5), gy = ground(tc) + 0.02, hr = Math.min(1.3, m.fy0 - ground(tc) - w / 2 - 0.3); out.push({ kind: 'store', bay: k, storey: 0, tc, t0: tc - w / 2, t1: tc + w / 2, y0: gy, y1: gy + hr - 0.05 + w / 2 }); }
      if (kind === 1) out.push(winOf(c, k, f, tc, fy + (f === 0 ? OPEN.win0 : OPEN.win).y, f === 0 ? OPEN.win0 : OPEN.win, 'window'));
      else if (kind === 2) { const o = winOf(c, k, f, tc, fy + OPEN.balc.y, OPEN.balc, 'balcony'); o.glass = !(c >> 21 & 1); o.slab = Math.min(2.0, m.bw - 0.5); out.push(o); }
      else if (kind === 3) out.push({ kind: 'door', bay: k, storey: 0, tc, t0: tc - 0.52, t1: tc + 0.52, y0: fy, y1: fy + 2.35, col: c >> 6 & 7 });
      else if (kind === 4) { const w = Math.min(2.3, m.bw - 0.7); out.push({ kind: 'shop', bay: k, storey: 0, tc, t0: tc - w / 2, t1: tc + w / 2, y0: fy, y1: fy + 1.95 + w / 2, w, lit: c >> 6 & 7, frac: deq(c), sk: 2 + (c >> 17 & 3), awn: c >> 21 & 1 ? c >> 19 & 3 : -1 }); }
    }
  }
  return out;
}
