// Facade tests: the detailed facade is the reference and stays as it was (hashes of chunkFacades for six chunks spread
// over the island, recorded before the layout rule was taken out of it, and of the shop light list), and the far box
// draws the same openings: for every building and wall, the openings decoded from the box's vertex attributes
// (facades.js encodeWall / decodeWall, as town.js's shader reads them) equal the layout rule's list.
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { chunkFacades, shopLights, layoutBuilding, encodeWall, decodeWall, ENC_BAYS, ENC_FLOORS, ENC_CELLS } from '../render/facades.js';

let B = null;
const town = () => B || (B = unpackTown(TOWN));
const fnv = (h, x) => { h ^= x & 0xffff; h = Math.imul(h, 16777619) >>> 0; h ^= (x >>> 16) & 0xffff; return Math.imul(h, 16777619) >>> 0; };
// positions, normals, uvs, colours and ranks to 0.1 mm (so that a last-bit difference in a maths library does not
// count), indices exactly
function hashParts(parts) {
  let h = 2166136261;
  for (const name of ['wall', 'trim', 'shut', 'glass', 'rail']) {
    const a = parts[name]; if (!a) { h = fnv(h, 7); continue; }
    for (const f of ['P', 'N', 'U', 'K', 'R']) { const arr = a[f]; if (!arr) { h = fnv(h, 9); continue; } h = fnv(h, arr.length); for (let i = 0; i < arr.length; i++) h = fnv(h, Math.round(arr[i] * 1e4)); }
    h = fnv(h, a.I.length); for (let i = 0; i < a.I.length; i++) h = fnv(h, a.I[i]);
  }
  return h.toString(16);
}
// recorded at fc90302 (before P7-G2): the densest chunk, the harbour view's, the old town's lane, the far west, the
// south (Chiaia) and the north-west of the harbour
const HASHES = { '0,-6': '4f732e00', '1,-7': '12d5d629', '6,-4': '60819e3e', '-12,-1': 'd5f46290', '0,5': '6a4d2b82', '-1,-7': 'b9e35c9f' };
const LIGHTS_HASH = '8914d2ce';
const metaOf = (b, wl) => ({ L: wl.L, bays: wl.bays, bw: wl.bw, fy0: b.floor0, floors: b.floors, gh: b.gh, fh: b.fh, gA: wl.gA, gB: wl.gB, shed: !!wl.o.shed && !wl.o.plain });

export const TESTS_FACADES = [
  {
    name: 'facade_detail_unchanged', tag: 'F',
    run() {
      const by = new Map(); for (const b of town()) { const k = b.chunk[0] + ',' + b.chunk[1]; if (!by.has(k)) by.set(k, []); by.get(k).push(b); }
      const got = {}; for (const k of Object.keys(HASHES)) got[k] = hashParts(chunkFacades(by.get(k) || []));
      let h = 2166136261; for (const l of shopLights(town())) for (const k of ['x', 'y', 'z', 'nx', 'nz', 'area', 'kind', 'frac']) h = fnv(h, Math.round(l[k] * 1e4));
      const bad = Object.keys(HASHES).filter((k) => got[k] !== HASHES[k]), lights = h.toString(16);
      return { pass: bad.length === 0 && lights === LIGHTS_HASH, info: { changed: bad.map((k) => k + ': ' + got[k] + ' (was ' + HASHES[k] + ')'), lights } };
    },
  },
  {
    name: 'facade_box_draws_layout', tag: 'F',
    run() {
      const bad = []; let walls = 0, openings = 0, rankErr = 0, thErr = 0; const kinds = {};
      for (const b of town()) layoutBuilding(b).walls.forEach((wl, wi) => {
        walls++;
        const dec = decodeWall(encodeWall(wl), metaOf(b, wl)), ref = wl.open.filter((o) => !(wl.o.plain || wl.skip));
        if (dec.length !== ref.length) { bad.push(`b${b.id} w${wi}: ${dec.length} decoded, ${ref.length} laid out`); return; }
        ref.forEach((r, i) => {
          const d = dec[i]; openings++; kinds[r.kind] = (kinds[r.kind] || 0) + 1;
          const rect = Math.max(Math.abs(d.t0 - r.t0), Math.abs(d.t1 - r.t1), Math.abs(d.y0 - r.y0), Math.abs(d.y1 - r.y1));
          const looks = ['shut', 'lit', 'col', 'sk', 'awn', 'glass'].filter((k) => r[k] !== undefined && r[k] !== null && d[k] !== r[k] && !(k === 'shut' && r.kind === 'balcony' && !r.glass) && !(k === 'lit' && r.kind === 'balcony' && !r.glass));
          if (r.rank !== undefined && r.rank >= 0 && (r.kind !== 'balcony' || r.glass)) rankErr = Math.max(rankErr, Math.abs(d.rank - r.rank));
          if (r.frac !== undefined) rankErr = Math.max(rankErr, Math.abs(d.frac - r.frac));
          if (r.th) for (let s = 0; s < 2; s++) thErr = Math.max(thErr, Math.abs(d.th[s] - r.th[s]));
          if (d.kind !== r.kind || d.bay !== r.bay || d.storey !== r.storey || rect > 0.05 || looks.length) bad.push(`b${b.id} w${wi} #${i}: ${r.kind} ${r.bay}/${r.storey} -> ${d.kind} ${d.bay}/${d.storey}, rect off ${rect.toFixed(3)} m${looks.length ? ', looks ' + looks.join(' ') : ''}`);
        });
      });
      // ranks and shop fracs in 1024ths (a window lights within 1/2048 of the facade's own threshold), ajar leaves in quarters of 0.4 rad
      return { pass: bad.length === 0 && openings > 10000 && rankErr <= 1 / 2048 + 1e-6 && thErr <= 0.051, info: { walls, openings, kinds, rankErr: +rankErr.toFixed(5), ajarErr: +thErr.toFixed(3), bad: bad.slice(0, 6), nBad: bad.length } };
    },
  },
  {
    name: 'facade_box_encoding_fits', tag: 'F',
    run() {
      let widest = null, tallest = null, maxBays = 0, maxFloors = 0, maxShed = 0, badCell = 0;
      for (const b of town()) {
        if (!widest || Math.max(b.w, b.d) > Math.max(widest.w, widest.d)) widest = b;
        if (!tallest || b.height - b.y0 > tallest.height - tallest.y0) tallest = b;
        maxFloors = Math.max(maxFloors, b.floors);
        for (const wl of layoutBuilding(b).walls) {
          if (wl.skip || wl.o.plain) continue;
          if (wl.o.shed) maxShed = Math.max(maxShed, wl.shedT); else maxBays = Math.max(maxBays, wl.bays);
          const cells = encodeWall(wl); if (cells.length !== ENC_CELLS) badCell++;
          for (const c of cells) if (!(Number.isInteger(c) && c >= 0 && c < 2 ** 24 && Math.fround(c) === c && Math.trunc(Math.fround(c + 0.25)) === c)) badCell++;   // exact in a float32 attribute, and read back by rounding
        }
      }
      const fit = (b) => layoutBuilding(b).walls.every((wl) => wl.skip || wl.o.plain || wl.o.shed || wl.bays <= ENC_BAYS) && b.floors <= ENC_FLOORS;
      return { pass: maxBays <= ENC_BAYS && maxFloors <= ENC_FLOORS && maxShed < 20.47 && badCell === 0 && fit(widest) && fit(tallest),
        info: { maxBays, maxFloors, cells: [ENC_BAYS, ENC_FLOORS], shedDoorMax: +maxShed.toFixed(2), widest: { id: widest.id, w: widest.w, d: widest.d }, tallest: { id: tallest.id, floors: tallest.floors, h: +(tallest.height - tallest.y0).toFixed(2) }, badCell } };
    },
  },
];
