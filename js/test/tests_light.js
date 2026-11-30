// Light tests: street lamps against EN 13201 and Campania's rules, shopfront light and hours, the low sun's colour, and
// the lamp map's tiles against a direct sum over every source (js/sim/world/lighting.js, js/render/lampmap_worker.js).
import { pv } from '../sim/params.js';
import { lanternShape, SHAPE_MAX, FLUX_K, sourceE, reach2, streetField, lampIntensity, fieldWidth, openingIntensity, openingGlow, kindOf, openShare, airMass, sunColour } from '../sim/world/lighting.js';
import { islandSun } from '../sim/sun.js';
import { buildIsland } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { placeLamps } from '../sim/world/lamps.js';
import { footprintIndex } from '../sim/world/flora.js';
import { shopLights } from '../render/facades.js';
import { within } from './util.js';

const RAD = Math.PI / 180;
// the three street classes the island uses: harbour front poles (P1), main-street poles (P2), lane brackets (P4)
const CLASSES = () => [
  { name: 'P1 harbour pole', k: 0, h: pv('pole_h'), W: fieldWidth(7, false), off: 0 },
  { name: 'P2 street pole', k: 1, h: pv('pole_h'), W: fieldWidth(6, false), off: 0 },
  { name: 'P4 lane bracket', k: 3, h: pv('bracket_h'), W: fieldWidth(4.4, true), off: 0.6 },
  { name: 'P3 jetty deck', k: 2, h: pv('pole_h'), W: pv('deck_field_w'), off: 0 },
  { name: 'P2 promenade', k: 1, h: pv('pole_h'), W: pv('prom_field_w'), off: 0 },
];

let shared = null;
const world = () => { if (!shared) { const isl = buildIsland(ISLAND), B = unpackTown(TOWN); shared = { isl, B, lamps: placeLamps(isl, footprintIndex(B)) }; } return shared; };

export const TESTS_LIGHT = [
  {
    name: 'light_lantern_campania', tag: 'S', covers: ['lantern_side', 'lantern_cut', 'lamp_e_cut'],
    run() {
      // nothing above the horizontal; at 90 deg at most 10 cd per 1000 lm of the lantern's flux (Campania, ornamental
      // lanterns with internal optics); the peak toward the sides, between 55 and 75 deg from straight down
      let peakC = 1, peak = 0; for (let i = 0; i <= 1000; i++) { const c = i / 1000, v = lanternShape(c); if (v > peak) { peak = v; peakC = c; } }
      const at90 = lanternShape(0) / FLUX_K * 1000, above = Math.max(lanternShape(Math.cos(93 * RAD)), lanternShape(Math.cos(100 * RAD)));
      const peakDeg = Math.acos(peakC) / RAD, reachP1 = Math.sqrt(reach2({ I: 1000, kind: 0 }));
      return { pass: above === 0 && at90 <= 10 && within(peakDeg, 55, 75) && Math.abs(peak - SHAPE_MAX) < 1e-3 && within(reachP1, 30, 90), info: { cdPerKlmAt90: +at90.toFixed(1), peakDeg: +peakDeg.toFixed(1), shapeMax: +SHAPE_MAX.toFixed(3), fluxPerCd: +FLUX_K.toFixed(2), reachP1m: +reachP1.toFixed(1) } };
    },
  },
  {
    name: 'light_en13201_classes', tag: 'S', covers: ['lux_p', 'lux_min_p', 'lamp_mf', 'footway_w', 'prom_field_w', 'deck_field_w', 'lamp_spacing_ratio', 'pole_h', 'bracket_h'],
    run() {
      // on a straight street at the Lombardy spacing, the calibrated lanterns give each class its maintained average
      // (up to the maintenance margin, at most 1.5 x) and at least its minimum everywhere on the field; directly below
      // a lamp the pavement is brighter than the average (the hot spot) but within four times it
      const P = pv('lux_p'), Pm = pv('lux_min_p'), out = {}; let ok = true;
      for (const c of CLASSES()) {
        const s = c.h * pv('lamp_spacing_ratio') * 1.05, I = lampIntensity(P[c.k], c.h, s, c.W, c.off), f = streetField(I, c.h, s, c.W, c.off, true);
        const good = within(f.avg / P[c.k], 1.0, 1.5) && f.min >= Pm[c.k] && within(f.below / f.avg, 1.0, 4.0);
        ok = ok && good; out[c.name] = { I0cd: Math.round(I), avg: +f.avg.toFixed(2), min: +f.min.toFixed(2), U0: +(f.min / f.avg).toFixed(2), below: +f.below.toFixed(1), class: [P[c.k], Pm[c.k]] };
      }
      return { pass: ok, info: out };
    },
  },
  {
    name: 'light_lantern_flux', tag: 'S', covers: ['lux_p', 'lamp_mf', 'footway_w'],
    run() {
      // the P1 harbour lantern's downward flux against Procida's waterfront fitting: 84 W LED at Campania's minimum
      // 90 lm/W (7,560 lm) up to 150 lm/W (ESTIMATE: today's best LED street luminaires) -> 7,560-12,600 lm
      const h = pv('pole_h'), I = lampIntensity(pv('lux_p')[0], h, h * pv('lamp_spacing_ratio') * 1.05, fieldWidth(7, false), 0), lm = I * FLUX_K;
      return { pass: within(lm, 84 * 90, 84 * 150), info: { nadirCd: Math.round(I), flux: Math.round(lm), range: [84 * 90, 84 * 150] } };
    },
  },
  {
    name: 'light_facade_bounce', tag: 'V', covers: ['ground_rho'],
    run() {
      // a facade 8 m from a P1 pole: lit directly up to the lantern's height, above it only by the paving's glow, which
      // is the paving's reflectance times the lantern's flux spread as a Lambert emitter (a few lux, falling with height)
      const h = pv('pole_h'), I = lampIntensity(pv('lux_p')[0], h, h * pv('lamp_spacing_ratio') * 1.05, fieldWidth(7, false), 0), s = { x: 0, y: h, z: 0, h, I, kind: 0, nx: 0, nz: 0 };
      const E = (y, src = s) => sourceE(src, 8, y, 0, -1, 0, 0), flat = { ...s, h: 0 };
      const low = E(2), up = [6, 8, 10, 12].map((y) => E(y)), direct = [6, 8, 10, 12].map((y) => E(y, flat));
      const pass = low > 10 && direct.every((v) => v === 0) && up.every((v) => within(v, 0.3, 0.2 * low)) && up[0] > up[3];
      return { pass, info: { at2m: +low.toFixed(1), above: up.map((v) => +v.toFixed(2)), directAbove: direct } };
    },
  },
  {
    name: 'light_shop_mix_and_openings', tag: 'S', covers: ['shop_kinds', 'interior_rho', 'shop_lux', 'shop_glow_max'],
    run() {
      // shop openings come in OSM's mix of shops, restaurants and bars; each is a lit interior (EN 12464-1 levels times
      // an interior reflectance over pi, times its area) facing out of its building
      const K = pv('shop_kinds'), tot = K[0] + K[1] + K[2], n = 30000, c = [0, 0, 0];
      for (let i = 0; i < n; i++) c[kindOf((i + 0.5) / n).kind - 2]++;
      const mixOk = c.every((v, k) => Math.abs(v / n - K[k] / tot) < 1e-3);
      const { B } = world(), L = shopLights(B), d = [0, 0, 0]; for (const o of L) d[o.kind - 2]++;
      const fp = footprintIndex(B), facingOut = L.filter((o) => !fp(o.x + o.nx * 1.2, o.z + o.nz * 1.2, 0)).length / L.length;
      const I = openingIntensity(2, 6), exact = pv('interior_rho') * pv('shop_lux')[0] / Math.PI * 6;
      // spill 3 m out on the street from a shop opening: a few lux to a few tens (a P2-P1 street's level)
      const spill = sourceE({ x: 0, y: 1.3, z: 0, I, kind: 2, nx: 0, nz: 1 }, 0, 0, 3, 0, 1, 0);
      // drawn: a dim opening keeps its luminance, a bright one (the lit interior, rho E / pi times scene units per lux)
      // rolls off below shop_glow_max, so it reads as warm light, not clipped white
      const Ys = pv('interior_rho') * pv('shop_lux')[0] / Math.PI * pv('night_k'), glow = openingGlow(Ys), glowOk = Math.abs(openingGlow(0.01) - 0.01) < 1e-3 && glow < pv('shop_glow_max') && glow > 0.5 * pv('shop_glow_max') * Ys / (pv('shop_glow_max') + Ys);
      const pass = glowOk && mixOk && L.length > 300 && d.every((v, k) => Math.abs(v / L.length - K[k] / tot) < 0.07) && facingOut > 0.95 && Math.abs(I - exact) < 1e-9 && within(spill, 3, 40);
      return { pass, info: { openings: L.length, interiorLuminanceScene: +Ys.toFixed(2), drawnAs: +glow.toFixed(2), byKind: d, osmShares: K.map((v) => +(v / tot).toFixed(3)), facingOut: +facingOut.toFixed(3), shopCd: Math.round(I), spill3m: +spill.toFixed(1) } };
    },
  },
  {
    name: 'light_shop_hours', tag: 'S', covers: ['shop_hours', 'shop_close_summer', 'restaurant_hours', 'bar_open', 'bar_close', 'close_spread'],
    run() {
      // shops: open mornings and early evenings, shut for lunch and at night; restaurants: lunch and dinner; bars:
      // breakfast to after midnight. At 23:05 (the night view) bars >= restaurants >= shops lit; at 03:00 nothing is
      const at = (k, h) => openShare(k, h * 60);
      const shop = at(2, 10) === 1 && at(2, 14) === 0 && at(2, 18) === 1 && at(2, 3) === 0, rest = at(3, 13.5) === 1 && at(3, 17) === 0 && at(3, 21) === 1 && at(3, 3) === 0;
      const bar = at(4, 8) === 1 && at(4, 23.5) === 1 && at(4, 3) === 0, night = [2, 3, 4].map((k) => +at(k, 23 + 5 / 60).toFixed(2));
      return { pass: shop && rest && bar && night[2] >= night[1] && night[1] >= night[0] && night[1] > 0.5, info: { at2305: { shops: night[0], restaurants: night[1], bars: night[2] }, shopAt1400: at(2, 14), barAt0300: at(4, 3) } };
    },
  },
  {
    name: 'light_golden_sun', tag: 'S', covers: ['rayleigh_tau', 'air_mass_ky', 'aod440', 'angstrom', 'rgb_lambda', 'sun_ref_el'],
    run() {
      // Kasten-Young air mass: 1 at the zenith, about 38 at the horizon (their table: 38.09). The NOAA sun stands about
      // 8 deg up at 19:42 on 15 July (the harbour view); through the atmosphere its light is golden there (green well
      // under red, blue far under), deeper still lower down, and within a few percent of the midday colour at the
      // coast view's 47.6 deg
      const el = islandSun(2026, 7, 15, 19 * 60 + 42).elevation, g = sunColour(el), low = sunColour(3), mid = sunColour(47.6), ref = sunColour(pv('sun_ref_el'));
      const pass = within(airMass(90), 0.99, 1.01) && within(airMass(0), 37, 39) && within(el, 6, 9) && g[0] === 1 && within(g[1], 0.4, 0.7) && g[2] < 0.3 && low[1] < g[1] && low[2] < g[2] && mid.every((v) => v > 0.93) && ref.every((v) => Math.abs(v - 1) < 1e-9);
      return { pass, info: { elevationAt1942: +el.toFixed(2), airMass: +airMass(el).toFixed(2), sunAt1942: g.map((v) => +v.toFixed(3)), sunAt3deg: low.map((v) => +v.toFixed(3)), sunAt47: mid.map((v) => +v.toFixed(3)) } };
    },
  },
  {
    name: 'light_lampmap_tiles', tag: 'F', covers: ['night_k'],
    async run() {
      // the worker's tiles round the harbour, decoded as the shader does (up to four sources a cell, each times its
      // visible share), against the sum over every source on the island with the same visibility: where a cell sees
      // its sources, the map gives at least 90 % of the light on average and half in the worst lit cell (over 3 lux; dim
      // cells may spend their four slots on far lanterns that light walls more than the ground); cells deep inside
      // buildings (over 1.5 m in: no surface there) carry nothing; tiles are quick
      const { isl, B, lamps } = world(), src = [];
      for (const l of lamps) src.push({ x: l.x, y: l.y + l.h, z: l.z, h: l.h, I: lampIntensity(l.lux, l.h, l.h * pv('lamp_spacing_ratio') * 1.05, 9, l.wall ? 0.6 : 0), kind: l.wall ? 1 : 0, frac: 0, nx: 0, nz: 0 });
      for (const o of shopLights(B)) src.push({ x: o.x, y: o.y, z: o.z, h: 0, I: openingIntensity(o.kind, o.area), kind: o.kind, frac: o.frac, nx: o.nx, nz: o.nz });
      const flat = new Float32Array(src.length * 8); src.forEach((s, i) => flat.set([s.x, s.y, s.z, s.I, s.kind, s.frac, s.kind < 2 ? s.h : s.nx, s.nz], i * 8));
      const foot = new Float32Array(B.length * 5); B.forEach((b, i) => foot.set([b.x, b.z, b.yaw, b.w, b.d], i * 5));
      const got = []; globalThis.postMessage = (m) => got.push(m);
      await import('../render/lampmap_worker.js');
      globalThis.onmessage({ data: { init: { src: flat, foot, N: 256, CS: 1, TS: 32 } } });
      const fp = footprintIndex(B), tiles = [[7, -25], [7, -24], [6, -24], [8, -24]];   // round the night view (239, -793) and the harbour front behind it
      for (const [ti, tj] of tiles) globalThis.onmessage({ data: { ti, tj, key: ti + ',' + tj } });
      let cells = 0, inside = 0, insideLit = 0, ratioSum = 0, ratioN = 0, worst = 1, lit = 0;
      for (const m of got) {
        const [ti, tj] = m.key.split(',').map(Number);
        if (!m.data) continue;
        for (let b = 0; b < 32; b += 2) for (let a = 0; a < 32; a += 2) {
          const x = ti * 32 + a + 0.5, z = tj * 32 + b + 0.5, o = (b * 32 + a) * 4; cells++;
          if (fp(x, z, -1.5)) { inside++; if (m.data[o] > 0) insideLit++; continue; }
          // horizontal illuminance at 1 m from the map's entries, and from every source in reach (the map's own
          // visibility for those it lists; any source it left out counts as fully visible)
          let map = 0; const listed = new Map();
          for (let k = 0; k < 4; k++) { const e = m.data[o + k]; if (!(e > 0)) break; const s = src[Math.floor(e) - 1], mk = Math.round((e % 1) * 16), v = ((mk & 1) + ((mk >> 1) & 1) + ((mk >> 2) & 1) + ((mk >> 3) & 1)) / 4; listed.set(Math.floor(e) - 1, v); map += sourceE(s, x, 1, z, 0, 1, 0) * v; }
          let all = 0; src.forEach((s, i) => { const dx = s.x - x, dz = s.z - z; if (dx * dx + dz * dz < reach2(s)) all += sourceE(s, x, 1, z, 0, 1, 0) * (listed.has(i) ? listed.get(i) : (listed.size < 4 ? 0 : 1)); });
          if (all > 3) { lit++; const r = map / all; ratioSum += r; ratioN++; worst = Math.min(worst, r); }
        }
      }
      const ms = got.map((m) => m.ms), mean = ratioN ? ratioSum / ratioN : 0;
      const pass = got.length === tiles.length && lit > 50 && mean > 0.9 && worst > 0.5 && inside > 20 && insideLit / inside < 0.05 && Math.max(...ms) < 1500 && pv('night_k') > 0;
      return { pass, info: { tiles: got.length, cellsSampled: cells, litCells: lit, meanShareOfLight: +mean.toFixed(3), worstCell: +worst.toFixed(3), insideBuildings: inside, insideWithLight: insideLit, tileMs: ms.map((v) => Math.round(v)) } };
    },
  },
];
