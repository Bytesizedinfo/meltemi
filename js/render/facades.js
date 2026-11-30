// Detailed building geometry for the chunks near the camera, as plain typed arrays per material (no three.js), so
// it can be built in a worker. The facade grammar is the approved look mockup's (mockup/index.html): stucco walls
// with a weathered foot, a stone cornice, framed windows with louvred shutters (open, closed or ajar), shop arches
// with striped awnings, balconies with iron rails, doors in stone surrounds, roof terraces with stair heads, water
// tanks and aerials. The generated town adds: footprints at any angle, ground sloping under a building (doors only
// where the street meets the floor, arched boat stores under tall plinths, no windows below ground), party walls
// left plain (town.open), outbuildings, and a rank per window that decides when it lights up at night. A shop opening's
// rank is negative and holds its kind (shop, restaurant or bar, js/sim/world/lighting.js) and its place in the closing
// order: rank = -1 - (kind - 2) - 0.98 frac (town.js lights it while its kind is open).
//   const parts = chunkFacades(buildings)  ->  { wall, trim, shut, glass, rail }, each { P, N, U, K, I } (+ R for glass)
//   const lights = shopLights(buildings)   ->  [{ x, y, z, nx, nz, area, kind, frac }] every shop opening as a light
//                                             source (0.5 m inside the opening, facing out), without building geometry
import { makeRng } from '../sim/rng.js';
import { kindOf } from '../sim/world/lighting.js';

const lin = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
// the Procida house: "yellow, pink, light blue, green, white" lime washes (research report)
export const PAL = [0xe9c46a, 0xe7a77c, 0xd99a8e, 0xefe4cc, 0xa9c7d6, 0xe0b35c, 0xf1d7ae, 0xc7d6b4, 0xe4937a, 0xf3ead8, 0xd6b48a].map(lin);
export const SHUTC = [0x2f5d50, 0x3d6b7a, 0x6b4a32, 0x7d8f6b, 0x27445f, 0x8a3b2e, 0xcfc7b4].map(lin);
export const DOORC = [0x5a3d28, 0x27445f, 0x2f5d50, 0x6e2a22, 0x3a3a38].map(lin);
export const FRAMEC = lin(0xe9e3d6), STONEC = lin(0xb3a892);
const IRON = lin(0x20272b), DARK = [0.012, 0.01, 0.009], ROOFC = lin(0xa89684), AWN = [0xb5362c, 0x27607a, 0x2f6b4f, 0xd9a441].map(lin), CANVAS = lin(0xefe9da), TANK = lin(0xcfd3d6), GARAGE = lin(0x8d9296);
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
function wall(mb, ax, az, bx, bz, y0, y1, col, gA, gB) {
  const bands = (g) => { const y = [y0, Math.max(y0, g + 0.4), Math.max(y0, g + 1.5), y1 - 0.7, y1]; for (let i = 1; i < 5; i++) y[i] = Math.min(y1, Math.max(y[i], y[i - 1])); return y; };
  const ya = bands(gA), yb = bands(gB), ks = [0.62, 0.82, 1, 1, 0.88];
  for (let i = 0; i < 4; i++) {
    if (ya[i + 1] - ya[i] < 0.01 && yb[i + 1] - yb[i] < 0.01) continue;
    mb.quad([ax, ya[i], az], [bx, yb[i], bz], [bx, yb[i + 1], bz], [ax, ya[i + 1], az], [mul(col, ks[i]), mul(col, ks[i]), mul(col, ks[i + 1]), mul(col, ks[i + 1])]);
  }
}

// One facade: the wall from A to B plus its openings. g = ground at A and B; fy0 = ground-floor level; top = level of
// the top floor's ceiling; H = parapet top. o: { plain, shed, shops, balc, dens, doorP, bay }.
function facade(M, R, A, B, gA, gB, y0, fy0, floors, gh, fh, H, col, shc, o) {
  const [ax, az] = A, [bx, bz] = B, L = Math.hypot(bx - ax, bz - az); if (L < 0.5) return;
  const tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx, rnd = () => R.next(), rr = (a, b) => a + (b - a) * rnd(), pick = (a) => a[Math.floor(rnd() * a.length)];
  const ground = (t) => gA + (gB - gA) * t / L, top = fy0 + gh + (floors - 1) * fh;
  wall(M.wall, ax, az, bx, bz, y0, H, col, gA, gB);
  const T = [tx, 0, tz], Nn = [nx, 0, nz], Y = [0, 1, 0];
  const P = (t, y, off = 0) => [ax + tx * t + nx * off, y, az + tz * t + nz * off];
  const rect = (mb, t0, t1, ya, yb, off, c) => mb.quad(P(t0, ya, off), P(t1, ya, off), P(t1, yb, off), P(t0, yb, off), c);
  if (!o.shed) M.trim.obox(P(L / 2, top + 0.14, 0.08), T, Y, Nn, L + 0.1, 0.2, 0.2, mul(STONEC, 1.08), 1 | 16 | 32);   // cornice
  if (o.plain) return;
  const win = (tc, yb, w, h) => {
    if (yb < ground(tc) + 0.35) return;                                   // below the ground on a dug-in side
    rect(M.trim, tc - w / 2 - 0.09, tc + w / 2 + 0.09, yb - 0.09, yb + h + 0.09, 0.02, FRAMEC);
    M.glass.rank = rnd(); rect(M.glass, tc - w / 2, tc + w / 2, yb, yb + h, 0.04, pick(LITW));
    rect(M.trim, tc - 0.025, tc + 0.025, yb, yb + h, 0.05, FRAMEC);
    M.trim.obox(P(tc, yb - 0.13, 0.09), T, Y, Nn, w + 0.3, 0.08, 0.2, STONEC, 1 | 16 | 32);   // sill
    const r = rnd(), pw = w / 2;
    for (const sg of [-1, 1]) {
      if (r < 0.2) M.shut.obox(P(tc + sg * pw / 2, yb + h / 2, 0.075), T, Y, Nn, pw - 0.01, h, 0.04, shc, 1);               // closed
      else if (r < 0.74) M.shut.obox(P(tc + sg * (w / 2 + pw / 2 + 0.02), yb + h / 2, 0.07), T, Y, Nn, pw, h, 0.04, shc, 1 | 4 | 8); // open flat
      else { const th = rr(0.9, 1.3), D = [tx * sg * Math.cos(th) + nx * Math.sin(th), 0, tz * sg * Math.cos(th) + nz * Math.sin(th)], hp = P(tc + sg * w / 2, yb + h / 2, 0.05);
        M.shut.obox([hp[0] + D[0] * pw / 2, hp[1], hp[2] + D[2] * pw / 2], D, Y, [-D[2], 0, D[0]], pw, h, 0.04, shc, 1 | 2); }                   // ajar
    }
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
  const door = (tc, fy) => {
    rect(M.trim, tc - 0.68, tc + 0.68, fy, fy + 2.55, 0.02, STONEC); rect(M.trim, tc - 0.52, tc + 0.52, fy, fy + 2.35, 0.045, pick(DOORC));
    const step = fy - ground(tc); M.trim.obox(P(tc, fy - step / 2 + 0.03, 0.22), T, Y, Nn, 1.5, step + 0.06, 0.42, STONEC, 1 | 4 | 8 | 16);
  };
  const awning = (tc, y, w) => { const n = 8, ac = pick(AWN); for (let i = 0; i < n; i++) { const t0 = tc - w / 2 + w * i / n, t1 = t0 + w / n; M.trim.dq(P(t0, y, 0.05), P(t1, y, 0.05), P(t1, y - 0.6, 1.35), P(t0, y - 0.6, 1.35), i % 2 ? ac : CANVAS); } };
  const bays = Math.max(1, Math.floor((L - 0.6) / (o.bay || 2.8))), bw = L / bays, dens = o.dens ?? 1;
  if (o.shed) {   // one door (a wide store door on bigger sheds) and perhaps a small window
    const tc = L * rr(0.3, 0.7), wide = L > 3.4 && rnd() < 0.5, dw = wide ? 2.2 : 0.9;
    if (fy0 - ground(tc) < 0.4) { rect(M.trim, tc - dw / 2, tc + dw / 2, fy0, fy0 + (wide ? 2.1 : 2.0), 0.03, wide ? mul(GARAGE, rr(0.8, 1.1)) : pick(DOORC)); }
    if (!wide && L > 2.8 && rnd() < 0.5) { const t2 = tc < L / 2 ? tc + 1.0 : tc - 1.0; win(t2, fy0 + 1.2, 0.6, 0.7); }
    return;
  }
  for (let f = 0; f < floors; f++) {
    const fy = f === 0 ? fy0 : fy0 + gh + (f - 1) * fh;
    for (let k = 0; k < bays; k++) {
      const tc = (k + 0.5) * bw, r = rnd(), rise = fy0 - ground(tc);
      if (f === 0) {
        if (rise > 2.3) {   // a tall plinth: an arched store at street level, as under Procida's houses
          if (rnd() < 0.6) { const gy = ground(tc) + 0.02, w = Math.min(2.0, bw - 0.5), hr = Math.min(1.3, rise - w / 2 - 0.3); if (hr > 0.5) { arch(M.trim, tc, gy, w + 0.3, hr, 0.02, STONEC); arch(M.trim, tc, gy, w, hr - 0.05, 0.04, DARK); } }
          if (rnd() < 0.3 * dens) win(tc, fy + 1.15, 0.95, 1.35);
          continue;
        }
        const canDoor = rise < 0.45;
        if (o.shops && canDoor && r < 0.62) {
          const w = Math.min(2.3, bw - 0.7), sk = kindOf(rnd()); arch(M.trim, tc, fy, w + 0.3, 2.05, 0.02, STONEC); M.glass.rank = -1 - (sk.kind - 2) - 0.98 * sk.frac; arch(M.glass, tc, fy, w, 1.95, 0.04, pick(LITW));
          if (M.lights) { const q = P(tc, fy + 1.3, -0.5); M.lights.push({ x: q[0], y: q[1], z: q[2], nx, nz, area: w * 1.95 + Math.PI * w * w / 8, kind: sk.kind, frac: sk.frac }); }
          if (rnd() < 0.55) awning(tc, fy + 3.25, Math.min(3, bw - 0.1));
        }
        else if (canDoor && r < (o.doorP ?? 0.3)) door(tc, fy);
        else if (r < 0.3 + 0.55 * dens) win(tc, fy + 1.15, 0.95, 1.35);
      } else if (rnd() < dens) {
        if (o.balc && r < o.balc) { win(tc, fy + 0.06, 1.05, 2.25); balcony(tc, fy, Math.min(2.0, bw - 0.5)); }
        else win(tc, fy + 0.95, 1.0, 1.5);
      }
    }
  }
}

// The flat roof: a terrace slab inside the parapet, the parapet's inner face and cap, and roof clutter.
function roof(M, R, b, W, col) {
  const rnd = () => R.next(), rr = (a, c) => a + (c - a) * rnd(), hw = b.w / 2, hd = b.d / 2, H = b.height;
  if (b.kind === 'shed') { const [p0, p1, p2, p3] = [W(-hw, hd), W(hw, hd), W(hw, -hd), W(-hw, -hd)]; M.trim.quad([p0[0], H, p0[1]], [p1[0], H, p1[1]], [p2[0], H, p2[1]], [p3[0], H, p3[1]], mul(ROOFC, rr(0.8, 1.05))); return; }
  const ry = H - 0.55, i = 0.2, c4 = [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]], in4 = [[-hw + i, hd - i], [hw - i, hd - i], [hw - i, -hd + i], [-hw + i, -hd + i]];
  const O = c4.map(([u, v]) => W(u, v)), In = in4.map(([u, v]) => W(u, v));
  M.trim.quad([In[0][0], ry, In[0][1]], [In[1][0], ry, In[1][1]], [In[2][0], ry, In[2][1]], [In[3][0], ry, In[3][1]], mul(ROOFC, rr(0.85, 1.1)));
  const pc = mul(col, 0.88), cap = mul(col, 1.02);
  for (let k = 0; k < 4; k++) {
    const a = In[k], c = In[(k + 1) % 4], oa = O[k], oc = O[(k + 1) % 4];
    M.wall.quad([c[0], ry, c[1]], [a[0], ry, a[1]], [a[0], H, a[1]], [c[0], H, c[1]], pc);          // inner face, looking inward
    M.wall.quad([oa[0], H, oa[1]], [oc[0], H, oc[1]], [c[0], H, c[1]], [a[0], H, a[1]], cap);        // cap
  }
  if (b.w < 4.5 || b.d < 4.5) return;
  const spot = () => { const u = rr(-hw + 1.5, hw - 1.5), v = rr(-hd + 1.5, hd - 1.5); return W(u, v); };
  if (rnd() < 0.6) { const [x, z] = spot(), c = Math.cos(b.yaw), s = Math.sin(b.yaw); M.wall.obox([x, ry + 1.1, z], [c, 0, -s], [0, 1, 0], [s, 0, c], 2.2, 2.2, 2.6, mul(col, 0.95), 1 | 2 | 4 | 8 | 16); }
  if (rnd() < 0.5) { const [x, z] = spot(); M.trim.cyl(x, ry, z, 0.55, 0.55, 1.1, TANK, 10); }
  if (rnd() < 0.6) { const [x, z] = spot(); M.trim.obox([x, ry + 1.3, z], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.05, 2.6, 0.05, IRON, 1 | 2 | 4 | 8); }
}

function building(M, b) {
  const R = makeRng(b.id * 7919 + 17), c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2, hd = b.d / 2;
  const W = (u, v) => [b.x + u * c + v * s, b.z - u * s + v * c];
  const col = mul(PAL[b.color % PAL.length], 0.92 + 0.14 * R.next()), shc = SHUTC[b.shutter % SHUTC.length];
  // corners (town.hc order): 0 back-left, 1 back-right, 2 front-right, 3 front-left; facades run with the outside on the right
  const C4 = [W(-hw, -hd), W(hw, -hd), W(hw, hd), W(-hw, hd)], g = b.hc;
  const shed = b.kind === 'shed', rural = b.kind === 'rural' || b.kind === 'village';
  const front = shed ? { shed: true } : { shops: b.shops, balc: rural ? 0.12 : b.kind === 'old' ? 0.2 : 0.38, dens: 1, doorP: 0.32 };
  const other = shed ? { plain: true, shed: true } : { dens: rural ? 0.7 : 0.55, doorP: 0.12, balc: rural ? 0.05 : 0.15, bay: 3.0 };
  [[3, 2, 1, front], [2, 1, 2, other], [1, 0, 4, other], [0, 3, 8, other]].forEach(([ia, ib, bit, o]) => {
    facade(M, R, C4[ia], C4[ib], g[ia], g[ib], b.y0, b.floor0, b.floors, b.gh, b.fh, b.height, col, shc, (b.open & bit) ? o : { plain: true, shed });
  });
  roof(M, R, b, W, col);
}

// a builder that only keeps its random draws in step (shopLights runs the facade grammar without geometry)
const nullMB = () => ({ rank: 0, R: null, I: { push() {} }, v: () => 0, quad() {}, dq() {}, obox() {}, cyl() {} });
export function shopLights(buildings) {
  const M = { wall: nullMB(), trim: nullMB(), shut: nullMB(), glass: nullMB(), rail: nullMB(), lights: [] };
  for (const b of buildings) building(M, b);
  return M.lights;
}

export function chunkFacades(buildings) {
  const M = { wall: new MB(0.4), trim: new MB(1), shut: new MB(2), glass: new MB(1, true), rail: new MB(1) };
  for (const b of buildings) building(M, b);
  const out = {}; for (const k in M) out[k] = M[k].pack(); return out;
}
