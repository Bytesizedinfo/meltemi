// Builds tiles of the lamp map (js/render/lampmap.js) off the main thread. For each 1 m cell of a 32 x 32 tile: the light
// sources that reach it, ranked by the illuminance they can give there (facing them, at a few heights), up to four,
// each with which quarters of the cell see it past the buildings (2D: a ray to the source through a 0.5 m raster of
// the footprints, eroded a little so light grazing along a facade still reaches it).
// Messages in: { init: { src: Float32Array (x, y, z, I, kind, frac, nx or a lantern's h, nz per source), foot: Float32Array (x, z, yaw,
// w, d per building), N, CS, TS } }, then { ti, tj, key }. Out: { key, data: Float32Array (TS * TS * 4) | null, ms }.
// Each entry is (source index + 1) + mask / 16, the mask's four bits saying which quarter points of the cell (-x-z, +x-z,
// -x+z, +x+z) see the source; the shader interpolates them across the cell, so shadow edges are not 1 m steps.
import { sourceE, reach2 } from '../sim/world/lighting.js';

const RES = 0.5, ERODE = 0.35, IN_RUN = 0.65, SRC_RUN = 1.1, STEP = 0.4, KEEP = 8, BUCKET = 16;
let S = [], buckets = null, occ = null, ox = 0, oz = 0, ow = 0, oh = 0, CS = 1, TS = 32;

function init({ src, foot, CS: cs, TS: ts }) {
  CS = cs; TS = ts; S = [];
  for (let i = 0; i < src.length / 8; i++) { const o = i * 8; const k = src[o + 4]; S.push({ x: src[o], y: src[o + 1], z: src[o + 2], I: src[o + 3], kind: k, frac: src[o + 5], nx: k < 2 ? 0 : src[o + 6], nz: src[o + 7], h: k < 2 ? src[o + 6] : 0, i }); }
  // sources by 16 m bucket, each listed in every bucket its reach touches
  buckets = new Map();
  for (const s of S) {
    const R = Math.sqrt(reach2(s)); s.R2 = R * R;
    for (let a = Math.floor((s.x - R) / BUCKET); a <= Math.floor((s.x + R) / BUCKET); a++) for (let b = Math.floor((s.z - R) / BUCKET); b <= Math.floor((s.z + R) / BUCKET); b++) {
      const k = a * 65536 + b; let L = buckets.get(k); if (!L) buckets.set(k, (L = [])); L.push(s);
    }
  }
  // occupancy raster of the building footprints (shrunk by ERODE), one bit per 0.5 m cell
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < foot.length; i += 5) { const r = Math.hypot(foot[i + 3], foot[i + 4]) / 2; x0 = Math.min(x0, foot[i] - r); x1 = Math.max(x1, foot[i] + r); z0 = Math.min(z0, foot[i + 1] - r); z1 = Math.max(z1, foot[i + 1] + r); }
  if (!(x1 > x0)) { occ = null; return; }
  ox = x0 - 2; oz = z0 - 2; ow = Math.ceil((x1 - x0 + 4) / RES); oh = Math.ceil((z1 - z0 + 4) / RES); occ = new Uint32Array(Math.ceil(ow * oh / 32));
  for (let i = 0; i < foot.length; i += 5) {
    const x = foot[i], z = foot[i + 1], yaw = foot[i + 2], hw = foot[i + 3] / 2 - ERODE, hd = foot[i + 4] / 2 - ERODE; if (hw <= 0 || hd <= 0) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw), r = Math.hypot(hw, hd);
    const a0 = Math.max(0, Math.floor((x - r - ox) / RES)), a1 = Math.min(ow - 1, Math.ceil((x + r - ox) / RES)), b0 = Math.max(0, Math.floor((z - r - oz) / RES)), b1 = Math.min(oh - 1, Math.ceil((z + r - oz) / RES));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const dx = ox + (a + 0.5) * RES - x, dz = oz + (b + 0.5) * RES - z, u = dx * c - dz * s, v = dx * s + dz * c;   // the building's own frame (as footprintIndex)
      if (Math.abs(u) <= hw && Math.abs(v) <= hd) { const k = b * ow + a; occ[k >> 5] |= 1 << (k & 31); }
    }
  }
}
const solid = (x, z) => { if (!occ) return false; const a = Math.floor((x - ox) / RES), b = Math.floor((z - oz) / RES); if (a < 0 || b < 0 || a >= ow || b >= oh) return false; const k = b * ow + a; return (occ[k >> 5] >>> (k & 31)) & 1; };

// Does (px, pz) see source s? March from the point toward the source: a short run inside a building at the point's end
// is the facade the point lies on; a run inside the source's own building at its end is a shop's opening; anything
// solid in between blocks.
function sees(px, pz, s) {
  const dx = s.x - px, dz = s.z - pz, L = Math.hypot(dx, dz); if (L < 0.01) return true;
  const ux = dx / L, uz = dz / L, endFree = s.kind >= 2 ? L - SRC_RUN : L;
  let t = 0;
  while (t < L && t <= IN_RUN && solid(px + ux * t, pz + uz * t)) t += STEP * 0.5;
  if (t > IN_RUN && t < L) return false;
  for (; t < endFree; t += STEP) if (solid(px + ux * t, pz + uz * t)) return false;
  return true;
}

const HEIGHTS = [0.3, 1.6, 3.5];
function tile(ti, tj) {
  const out = new Float32Array(TS * TS * 4), cand = []; let any = false;
  for (let b = 0; b < TS; b++) for (let a = 0; a < TS; a++) {
    const x = (ti * TS + a + 0.5) * CS, z = (tj * TS + b + 0.5) * CS, L = buckets.get(Math.floor(x / BUCKET) * 65536 + Math.floor(z / BUCKET)); if (!L) continue;
    // a cell deep inside a building (all four quarter points solid) has no surface the lamps can reach
    const q = CS / 4; if (solid(x - q, z - q) && solid(x + q, z - q) && solid(x - q, z + q) && solid(x + q, z + q) && solid(x, z)) {
      let deep = true; for (const [ex, ez] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!solid(x + ex * (CS * 0.5 + IN_RUN), z + ez * (CS * 0.5 + IN_RUN))) deep = false;
      if (deep) continue;
    }
    cand.length = 0;
    for (const s of L) {
      const dx = s.x - x, dz = s.z - z; if (dx * dx + dz * dz > s.R2) continue;
      // the most this source can give a surface in the cell that faces it, over a few heights
      let e = 0; for (const y of HEIGHTS) { const dy = s.y - y, d = Math.hypot(dx, dy, dz) || 1; e = Math.max(e, sourceE(s, x, y, z, dx / d, dy / d, dz / d)); }
      if (e > 0) cand.push([e, s]);
    }
    if (!cand.length) continue;
    cand.sort((p, r) => r[0] - p[0]); if (cand.length > KEEP) cand.length = KEEP;
    const ranked = [];
    for (const [e, s] of cand) {
      let v = 0, mask = 0; [[-q, -q], [q, -q], [-q, q], [q, q]].forEach(([ex, ez], b) => { if (sees(x + ex, z + ez, s)) { v++; mask |= 1 << b; } });
      if (v) ranked.push([e * v / 4, s.i, mask]);
    }
    ranked.sort((p, r) => r[0] - p[0]);
    const o = (b * TS + a) * 4;
    for (let k = 0; k < Math.min(4, ranked.length); k++) { out[o + k] = ranked[k][1] + 1 + ranked[k][2] / 16; any = true; }
  }
  return any ? out : null;
}

globalThis.onmessage = (e) => {   // (globalThis: the tests run this module under Node)
  const d = e.data;
  if (d.init) { init(d.init); return; }
  const t0 = performance.now(), data = tile(d.ti, d.tj);
  globalThis.postMessage({ key: d.key, data, ms: performance.now() - t0 }, data ? [data.buffer] : []);
};
