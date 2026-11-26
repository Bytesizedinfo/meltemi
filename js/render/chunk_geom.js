// Terrain chunk geometry as plain typed arrays (no three.js), so it can be built in a worker or under Node.
// Returns null for a chunk wholly under the sea, else { P, N, K, I, H }:
//   P positions, N normals, K colours (linear RGB), I indices (with skirts), and
//   H the (n+1) x (n+1) heights in Rapier's heightfield layout (index = row + col * (n + 1), rows along z).
import { fbm } from '../sim/rng.js';

export const CHUNK = 128;
const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
export const COL = { earth: hex(0x9c8f5e), scrub: hex(0x566b3a), rock: hex(0xb3a58c), sand: hex(0xd9c79c), seabed: hex(0x2c4a4a), asphalt: hex(0x3a3c3f), cobble: hex(0x77706a), paint: hex(0xe6e3d8), paving: hex(0x8a8379) };
export const GROUND_UV = 1 / 6;   // ground texture repeats every 6 m

export function chunkArrays(isl, ci, cj, n) {
  const cell = CHUNK / n, x0 = ci * CHUNK, z0 = cj * CHUNK, W = n + 3, G = new Float32Array(W * W);
  let hi = -1e9;
  for (let r = 0; r < W; r++) for (let c = 0; c < W; c++) { const h = isl.height(x0 + (c - 1) * cell, z0 + (r - 1) * cell); G[r * W + c] = h; if (h > hi) hi = h; }
  if (hi < -1.5) return null;
  const S = n + 1, at = (r, c) => G[(r + 1) * W + (c + 1)], nv = S * S + 8 * S;
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), K = new Float32Array(nv * 3), U = new Float32Array(nv * 2), A = new Float32Array(nv), H = new Float32Array(S * S), I = [];
  let v = 0;
  for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
    const x = x0 + c * cell, z = z0 + r * cell, h = at(r, c), gx = (at(r, c + 1) - at(r, c - 1)) / (2 * cell), gz = (at(r + 1, c) - at(r - 1, c)) / (2 * cell), sl = Math.hypot(gx, gz), nl = Math.hypot(gx, 1, gz);
    H[r + c * S] = h;
    P[v * 3] = x; P[v * 3 + 1] = h; P[v * 3 + 2] = z; N[v * 3] = -gx / nl; N[v * 3 + 1] = 1 / nl; N[v * 3 + 2] = -gz / nl;
    const veg = fbm(x / 55 + 3, z / 55 - 7, 3), tint = 0.86 + 0.28 * fbm(x / 9, z / 9, 2);
    let col = veg > 0.52 ? COL.scrub : COL.earth; const mixTo = (t, k) => { col = [col[0] + (t[0] - col[0]) * k, col[1] + (t[1] - col[1]) * k, col[2] + (t[2] - col[2]) * k]; };
    mixTo(COL.rock, Math.min(1, Math.max(0, (sl - 0.45) / 0.4)));
    if (h < 3 && isl.groundSurface(x, z) === 'sand') mixTo(COL.sand, Math.min(1, (3 - h) / 1.5));
    if (h < 0.4) mixTo(COL.seabed, Math.min(1, (0.4 - h) / 1.6));
    const pw = isl.coreW(x, z); if (pw > 0) mixTo([0.86, 0.84, 0.8], pw);
    K[v * 3] = col[0] * tint; K[v * 3 + 1] = col[1] * tint; K[v * 3 + 2] = col[2] * tint; U[v * 2] = x * GROUND_UV; U[v * 2 + 1] = z * GROUND_UV; A[v] = pw; v++;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const a = r * S + c, b = a + 1, d = a + S, e = d + 1; I.push(a, d, b, b, d, e); }
  // skirts hide the cracks between neighbouring chunks at different detail
  const skirt = (idx) => { for (let k = 0; k < idx.length; k++) { const s = idx[k]; for (let q = 0; q < 3; q++) { P[v * 3 + q] = P[s * 3 + q]; N[v * 3 + q] = N[s * 3 + q]; K[v * 3 + q] = K[s * 3 + q]; } U[v * 2] = U[s * 2]; U[v * 2 + 1] = U[s * 2 + 1]; A[v] = A[s]; P[v * 3 + 1] -= 4;
      if (k > 0) { const a = idx[k - 1], b = s, ba = v - 1, bb = v; I.push(a, b, ba, b, bb, ba, a, ba, b, b, ba, bb); } v++; } };
  const row = (r) => Array.from({ length: S }, (_, c) => r * S + c), colm = (c) => Array.from({ length: S }, (_, r) => r * S + c);
  skirt(row(0)); skirt(row(n)); skirt(colm(0)); skirt(colm(n));
  return { P: P.subarray(0, v * 3), N: N.subarray(0, v * 3), K: K.subarray(0, v * 3), U: U.subarray(0, v * 2), A: A.subarray(0, v), I: new Uint32Array(I), H };
}
