// What grows where (research report, "Vegetation climbs from samphire to maquis to pine"): per 128 m chunk, a
// deterministic list of plants. Pure module (runs under Node and in the flora worker).
//   const plants = chunkFlora(isl, blocked, ci, cj)  ->  [{ k, x, y, z, h, r, t }]
//     k species index (SPECIES), y ground height, h total height, r crown radius, t tint 0..1
//   blocked(x, z, margin): true inside (or within margin of) a building footprint
// Land: maquis and tree spurge hold cliffs and steep ground; gentle land is a mosaic of citrus gardens, vineyards,
// olive groves and open scrub (Procida is "covered by ... citrus groves, vineyards"); pines grow in patches on the
// higher ground; oleanders line the edges of the towns. Nothing stands on a carriageway, a junction, a building or
// the beach.
import { register, S, C, pv } from '../params.js';
import { makeRng, fbm } from '../rng.js';

register({
  wiki_maquis: { t: 'Wikipedia: Maquis shrubland (dense evergreen shrubs up to 4-5 m)', u: 'https://en.wikipedia.org/wiki/Maquis_shrubland' },
  wiki_pinea: { t: 'Wikipedia: Pinus pinea (12-20 m, flat crown over 8 m wide)', u: 'https://en.wikipedia.org/wiki/Pinus_pinea' },
  wiki_halepensis: { t: 'Wikipedia: Pinus halepensis (15-25 m)', u: 'https://en.wikipedia.org/wiki/Pinus_halepensis' },
  wiki_olive: { t: 'Wikipedia: Olive (up to about 10 m); UC extension via the research report: 30-185 trees per hectare in traditional groves', u: 'https://en.wikipedia.org/wiki/Olive' },
  sorrento_pgi: { t: 'Limone di Sorrento PGI rules (search summary in the research report): up to 850 trees per hectare under pergolas on 3 m poles', u: 'https://www.italiaatavola.net/images/contenutiarticoli/disciplinare-limone-sorrento.pdf' },
  siracusa_pgi: { t: 'Limone di Siracusa PGI rules (search summary in the research report): 400 trees per hectare', u: 'https://www.italiaatavola.net/images/contenutiarticoli/disciplinare_Limone_di_Siracusa_.pdf' },
  campi_flegrei_doc: { t: 'Campi Flegrei DOC rules (search summary in the research report): at least 2,000 vines per hectare on low wire trellises', u: 'https://spaghettitaliani.com/DisciplinariVini/60.pdf' },
  it_spurge: { t: 'Italian Wikipedia: Euphorbia dendroides (domes up to about 2 m; red in June, leafless through the summer)', u: 'https://it.wikipedia.org/wiki/Euphorbia_dendroides' },
  wiki_nerium: { t: 'Wikipedia: Nerium (oleander 2-6 m, flowering April to October)', u: 'https://en.wikipedia.org/wiki/Nerium' },
}, {
  maquis_h: S([0.8, 4.5], 'm', 'wiki_maquis', 'shrub heights; tops out at 4-5 m'),
  pinea_h: S([12, 20], 'm', 'wiki_pinea', 'umbrella pine height'),
  pinea_crown: S(8, 'm', 'wiki_pinea', 'flat crown wider than this'),
  halepensis_h: S([15, 25], 'm', 'wiki_halepensis', 'Aleppo pine height'),
  olive_h: S([4, 10], 'm', 'wiki_olive', 'grown olive trees, up to about 10 m'),
  olive_per_ha: S([30, 185], 'trees/ha', 'wiki_olive', 'traditional dry-farmed groves'),
  lemon_per_ha: S([400, 850], 'trees/ha', 'siracusa_pgi', 'Siracusa rules 400; Sorrento pergolas up to 850 (sorrento_pgi)'),
  vine_per_ha: S(2000, 'vines/ha', 'campi_flegrei_doc', 'minimum for new vineyards: a vine every 2 m in rows 2.5 m apart'),
  spurge_h: S([0.6, 2.0], 'm', 'it_spurge', 'domes up to about 2 m on coastal rock'),
  oleander_h: S([2, 6], 'm', 'wiki_nerium', ''),
  grove_lemon_spacing: C(4.6, 'm', 'siracusa_pgi', 'square grid; 4.6 m gives 470 trees per hectare, inside the 400 to 850 band (garden groves, not netted pergolas)', [3.4, 5.0]),
  grove_olive_spacing: C(9, 'm', 'wiki_olive', 'square grid; 9 m gives 123 trees per hectare, inside the 30 to 185 band', [7.4, 18]),
});

export const SPECIES = ['pinea', 'halepensis', 'olive', 'lemon', 'maquis', 'spurge', 'oleander', 'vine'];
const K = Object.fromEntries(SPECIES.map((s, i) => [s, i]));
export const CHUNK = 128;

export function chunkFlora(isl, blocked, ci, cj) {
  const out = [], rng = makeRng((ci * 73856093) ^ (cj * 19349663) ^ 0x5eed), x0 = ci * CHUNK, z0 = cj * CHUNK;
  const [mqLo, mqHi] = pv('maquis_h'), [pnLo, pnHi] = pv('pinea_h'), [haLo, haHi] = pv('halepensis_h'), [olLo, olHi] = pv('olive_h'), [spLo, spHi] = pv('spurge_h'), [oeLo, oeHi] = pv('oleander_h');
  const slopeAt = (x, z) => Math.hypot(isl.height(x + 1.5, z) - isl.height(x - 1.5, z), isl.height(x, z + 1.5) - isl.height(x, z - 1.5)) / 3;
  // free ground: off the carriageways (with a shoulder), junctions, buildings, the sea and the beach
  const free = (x, z, margin) => {
    const n = isl.natural(x, z); if (n < 1.6) return false;
    const r = isl.road(x, z); if (r && r.excess < margin + 1.0) return false;
    if (isl.groundSurface(x, z) === 'sand') return false;
    return !blocked(x, z, margin);
  };
  const add = (k, x, z, h, r) => out.push({ k, x: +x.toFixed(2), y: +isl.height(x, z).toFixed(2), z: +z.toFixed(2), h: +h.toFixed(2), r: +r.toFixed(2), t: +rng.next().toFixed(2) });
  // land-use fields: smooth noise sampled at 60-150 m scales (citrus, vines, olives, pines, scrub)
  const use = (x, z) => {
    const cw = isl.coreW(x, z), s = slopeAt(x, z), n = isl.natural(x, z), cd = isl.coastDist(x, z);
    if (cw > 0.5) return 'town';
    if (s > 0.55 || (cd < 45 && n > 6 && s > 0.3)) return cd < 70 && n < 45 ? 'cliff' : 'steep';
    const a = fbm(x / 140 + 11.3, z / 140 - 4.1, 3), b = fbm(x / 90 - 7.7, z / 90 + 2.9, 3), p = fbm(x / 150 + 31, z / 150 + 17, 3);
    if (p > 0.6 && n > 30) return 'pines';
    if (s < 0.22 && a > 0.58) return 'citrus';
    if (s < 0.18 && b > 0.62) return 'vines';
    if (s < 0.3 && a < 0.36) return 'olives';
    return 'scrub';
  };
  // 1. groves on grids, so they read as planted: lemons and olives at their spacing, vines in rows
  const ls = pv('grove_lemon_spacing'), os = pv('grove_olive_spacing');
  for (let gx = x0 + ls / 2; gx < x0 + CHUNK; gx += ls) for (let gz = z0 + ls / 2; gz < z0 + CHUNK; gz += ls) {
    const u = use(gx, gz);
    if (u === 'citrus' && free(gx, gz, 1.2)) { const h = 3.2 + rng.next() * 1.2; add(K.lemon, gx + rng.range(-0.3, 0.3), gz + rng.range(-0.3, 0.3), h, 1.5 + rng.next() * 0.5); }
  }
  for (let gx = x0 + os / 2; gx < x0 + CHUNK; gx += os) for (let gz = z0 + os / 2; gz < z0 + CHUNK; gz += os) {
    if (use(gx, gz) === 'olives' && free(gx, gz, 2)) { const h = olLo + rng.next() * (olHi - olLo) * 0.6; add(K.olive, gx + rng.range(-0.8, 0.8), gz + rng.range(-0.8, 0.8), h, h * 0.35); }
  }
  // vine rows 2.5 m apart, 10 m segments (each one instance), running east-west
  for (let gz = z0 + 1.25; gz < z0 + CHUNK; gz += 2.5) for (let gx = x0 + 5; gx < x0 + CHUNK; gx += 10) {
    if (use(gx, gz) === 'vines' && free(gx, gz, 1) && free(gx - 4.5, gz, 1) && free(gx + 4.5, gz, 1)) add(K.vine, gx, gz, 1.3, 5);
  }
  // 2. scattered plants by land use (rejection sampling on a jittered 6 m grid)
  for (let gx = x0 + 3; gx < x0 + CHUNK; gx += 6) for (let gz = z0 + 3; gz < z0 + CHUNK; gz += 6) {
    const x = gx + rng.range(-2.6, 2.6), z = gz + rng.range(-2.6, 2.6), u = use(x, z), roll = rng.next();
    if (u === 'cliff') {
      if (roll < 0.22 && free(x, z, 0.5)) add(K.spurge, x, z, spLo + rng.next() * (spHi - spLo), 0.7 + rng.next() * 0.6);
      else if (roll < 0.5 && free(x, z, 0.5)) { const h = mqLo + rng.next() * (mqHi - mqLo) * 0.6; add(K.maquis, x, z, h, h * 0.6); }
    } else if (u === 'steep' || u === 'scrub') {
      if (roll < (u === 'steep' ? 0.55 : 0.32) && free(x, z, 0.8)) { const h = mqLo + Math.pow(rng.next(), 1.6) * (mqHi - mqLo); add(K.maquis, x, z, h, h * (0.5 + rng.next() * 0.3)); }
      else if (u === 'scrub' && roll > 0.985 && free(x, z, 3)) { const h = pnLo + rng.next() * (pnHi - pnLo); add(K.pinea, x, z, h, Math.max(pv('pinea_crown') / 2, h * 0.3)); }
    } else if (u === 'pines') {
      if (roll < 0.09 && free(x, z, 3)) { const h = haLo + rng.next() * (haHi - haLo); add(K.halepensis, x, z, h, 3 + rng.next() * 2); }
      else if (roll < 0.14 && free(x, z, 3)) { const h = pnLo + rng.next() * (pnHi - pnLo); add(K.pinea, x, z, h, Math.max(pv('pinea_crown') / 2, h * 0.3)); }
      else if (roll < 0.45 && free(x, z, 0.8)) { const h = mqLo + rng.next() * 2; add(K.maquis, x, z, h, h * 0.6); }
    } else if (u === 'town') {
      // oleanders on the edges of the cores, where the paving gives way
      if (roll < 0.05 && isl.coreW(x, z) < 0.9 && free(x, z, 1.2)) { const h = oeLo + rng.next() * (oeHi - oeLo) * 0.6; add(K.oleander, x, z, h, h * 0.45); }
    }
  }
  return out;
}

// A test that keeps plants off driven paths that are not roads of the island (the traffic's connectors, short links
// from dead-end lanes: [{ pts: [[x, z]...], width }]): (x, z, margin) -> true within half the width plus `clear` plus
// margin of any path's centre line. On a 16 m hash grid of the paths' segments.
export function pathBlocker(paths, clear = 1.0) {
  const G = 16, grid = new Map(), key = (i, j) => i * 92821 + j, segs = [];
  for (const c of paths || []) for (let k = 0; k < c.pts.length - 1; k++) {
    const [ax, az] = c.pts[k], [bx, bz] = c.pts[k + 1], hw = (c.width || 4) / 2 + clear, sg = [ax, az, bx, bz, hw]; segs.push(sg);
    for (let i = Math.floor((Math.min(ax, bx) - hw - 4) / G); i <= Math.floor((Math.max(ax, bx) + hw + 4) / G); i++) for (let j = Math.floor((Math.min(az, bz) - hw - 4) / G); j <= Math.floor((Math.max(az, bz) + hw + 4) / G); j++) { const kk = key(i, j); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(sg); }
  }
  return (x, z, margin = 0) => {
    const L = grid.get(key(Math.floor(x / G), Math.floor(z / G))); if (!L) return false;
    for (const [ax, az, bx, bz, hw] of L) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < hw + margin) return true; }
    return false;
  };
}

// A point-in-footprint test over the baked town (buildings as oriented rectangles), on a 16 m hash grid.
export function footprintIndex(buildings) {
  const G = 16, grid = new Map(), key = (i, j) => i * 92821 + j;
  for (const b of buildings) {
    const R = Math.hypot(b.w, b.d) / 2 + 2;
    for (let i = Math.floor((b.x - R) / G); i <= Math.floor((b.x + R) / G); i++) for (let j = Math.floor((b.z - R) / G); j <= Math.floor((b.z + R) / G); j++) { const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b); }
  }
  return (x, z, margin = 0) => {
    const L = grid.get(key(Math.floor(x / G), Math.floor(z / G))); if (!L) return false;
    for (const b of L) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(u) <= b.w / 2 + margin && Math.abs(v) <= b.d / 2 + margin) return true; }
    return false;
  };
}
