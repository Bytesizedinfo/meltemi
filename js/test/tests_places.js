// Story places tests (js/sim/world/places.js, baked in data/dressing.js; js/game/systems/interiors.js's core): every
// place missions 1 to 6 use stands on walkable ground near the bible's coordinate, outside the buildings, its cast's
// stand reachable from a street; the exteriors at their registered sizes, no alcohol or tobacco on any board; the rooms
// inside their buildings at their floors and clear heights; going into a room and out again puts the lead back where
// they were, the building's collider switched off only meanwhile; a save made inside a room loads back inside it.
import { pv } from '../sim/params.js';
import { buildIsland } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { footprintIndex } from '../sim/world/flora.js';
import { surfaceAt } from '../sim/world/dressing.js';
import { placeIndex, shoalDepth } from '../sim/world/places.js';
import { Boat, boatSpec } from '../sim/boat.js';
import { DRESSING as D } from '../../data/dressing.js';
import { FEATURES } from '../../data/dialogue/state.js';
import { SCENES } from '../../data/dialogue/index.js';
import { MISSIONS } from '../sim/missions/defs.js';
import { createTerrain } from '../phys/terrain.js';
import { createBuildingColliders, GROUP_BUILDING } from '../phys/buildings.js';
import { createDressingColliders } from '../phys/dressing.js';
import { createWalker } from '../game/foot.js';
import { createInteriorsCore } from '../game/systems/interiors.js';
import { rapier } from './util.js';

let ISL = null, BLD = null;
const island = () => ISL || (ISL = buildIsland(ISLAND));
const town = () => BLD || (BLD = unpackTown(TOWN));
// the places missions 1 to 4 send the leads to: beats' places and their scenes' features
function missionPlaces() {
  const out = new Set(), beats = (list) => { for (const b of list) { if (b.tracks) { for (const t of Object.values(b.tracks)) beats(t); continue; } for (const f of [b.at, b.go]) if (f) out.add(f); if (b.scene && SCENES[b.scene] && SCENES[b.scene].where && SCENES[b.scene].where.feature) out.add(SCENES[b.scene].where.feature); } };
  for (const M of MISSIONS.slice(0, 4)) beats(M.beats);
  return [...out];
}
// can a walker get from (x, z) to a street, or out of a 90 m box round it (into the island's open ground)? a 0.25 m grid: walkable is land or a deck, not a building (with a
// walker's clearance) and not inside the dressing's obstacles (the places' walls and boxes, the quay edges, boats)
function reachable(isl, inB, x, z, R = 45) {
  const G = 0.25, N = Math.round(2 * R / G), x0 = x - R, z0 = z - R, seen = new Uint8Array(N * N), q = new Int32Array(N * N);
  const obs = D.obstacles.filter((o) => Math.abs(o.x - x) < R + 10 && Math.abs(o.z - z) < R + 10 && o.hx);
  const blocked = (px, pz) => { if (inB(px, pz, 0.25)) return true; if (isl.natural(px, pz) < 0.2 && surfaceAt(D, px, pz) === null) return true;
    for (const o of obs) { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = px - o.x, dz = pz - o.z; if (Math.abs(dx * c - dz * s) < o.hx + 0.2 && Math.abs(dx * s + dz * c) < o.hz + 0.2) return true; } return false; };
  const i0 = Math.floor(N / 2) * N + Math.floor(N / 2); let h = 0, t = 0; q[t++] = i0; seen[i0] = 1;
  while (h < t) { const k = q[h++], i = k % N, j = Math.floor(k / N), px = x0 + i * G, pz = z0 + j * G, r = isl.road(px, pz);
    if (r && r.excess < -0.5) return { ok: true, steps: h };
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= N || nj >= N) return { ok: true, steps: h, out: true }; const nk = nj * N + ni; if (seen[nk]) continue; seen[nk] = 1; if (!blocked(x0 + ni * G, z0 + nj * G)) q[t++] = nk; } }
  return { ok: false, steps: h };
}

export const TESTS_PLACES = [
  {
    name: 'places_missions_1_4', tag: 'F', covers: [],
    run() {
      // each place on walkable ground (land or a deck) within 40 m of the bible's coordinate, outside every building
      // footprint, at the height of what is under it; its cast's stand outside the buildings and reachable from a street
      // (Marta's is on her balcony: the lane under it is reachable and she stands within talking reach above it)
      const isl = island(), inB = footprintIndex(town()), ids = missionPlaces(), bad = [], rows = [];
      for (const id of ids) {
        const p = D.places[id], f = FEATURES[id]; if (!p) { bad.push([id, 'missing']); continue; }
        const g = surfaceAt(D, p.x, p.z) ?? isl.height(p.x, p.z), dist = Math.hypot(p.x - f.x, p.z - f.z), walk = isl.height(p.x, p.z) > 0.25 || surfaceAt(D, p.x, p.z) !== null;
        if (!walk || dist > 40 || inB(p.x, p.z, 0) || Math.abs(p.y - g) > 0.12) bad.push([id, 'position', { dist: +dist.toFixed(1), walk, inBuilding: inB(p.x, p.z, 0), dy: +(p.y - g).toFixed(2) }]);
        const s = p.stand, balcony = p.kind === 'balcony', from = balcony ? p : s, r = reachable(isl, inB, from.x, from.z);
        if (inB(s.x, s.z, 0) || !r.ok || (balcony && (Math.hypot(s.x - p.x, s.z - p.z) > 4 || s.y - p.y < 2.5))) bad.push([id, 'stand', { inBuilding: inB(s.x, s.z, 0), reached: r.ok }]);
        rows.push([id, p.kind, +dist.toFixed(1), r.ok]);
      }
      const built = ['teresa_house', 'workshop', 'marta_balcony', 'abbey', 'corricella_wall', 'marisa_bar', 'tano_bar', 'town_hall', 'aldo_house', 'cold_stores'].every((id) => D.places[id] && D.places[id].built);
      const all = Object.keys(FEATURES).every((id) => D.places[id] && Number.isFinite(D.places[id].stand.y));
      return { pass: !bad.length && built && all && ids.length >= 12, info: { places: rows, problems: bad.slice(0, 5) } };
    },
  },
  {
    name: 'places_missions_5_6', tag: 'F', covers: ['pl_lets', 'pl_let_gap', 'pl_stall_w', 'pl_stall_d', 'pl_villa_w', 'pl_villa_l', 'pl_terrace_d'],
    run() {
      // the lets, Nonna Assunta's house, the villa and the quay fishmonger (its reference: the cold stores): on walkable
      // ground within 40 m of the bible's coordinate, outside every footprint, at the height of what is under it, the stand
      // outside the buildings and reachable from a street. The four lets on four houses at least pl_let_gap apart, each
      // door with its key safe and card plate, the bin on clear ground by one of them; Assunta's door and the window over
      // it facing the beach's side; the villa's garden walled at the garden height round the registered size, its gate at
      // the foot and a way out at the top, the terrace's parapet pl_terrace_d up, the table on the terrace, the lemons above
      // the parapet on the PGI grid, the car's stop on Via Chiaia; the stall at its registered size by the cold stores
      const isl = island(), inB = footprintIndex(town()), bad = [], rows = [], it = (t) => D.items.filter((i) => i.t === t);
      const REF = { lets: FEATURES.lets, assunta_house: FEATURES.assunta_house, valli_villa: FEATURES.valli_villa, fishmonger: FEATURES.cold_stores };
      for (const [id, f] of Object.entries(REF)) {
        const p = D.places[id]; if (!p || !p.built) { bad.push([id, 'missing']); continue; }
        const g = surfaceAt(D, p.x, p.z) ?? isl.height(p.x, p.z), dist = Math.hypot(p.x - f.x, p.z - f.z), walk = isl.height(p.x, p.z) > 0.25 || surfaceAt(D, p.x, p.z) !== null;
        if (!walk || dist > 40 || inB(p.x, p.z, 0) || Math.abs(p.y - g) > 0.12) bad.push([id, 'position', { dist: +dist.toFixed(1), walk, dy: +(p.y - g).toFixed(2) }]);
        const s = p.stand, r = reachable(isl, inB, s.x, s.z); if (inB(s.x, s.z, 0) || !r.ok) bad.push([id, 'stand', { reached: r.ok }]);
        rows.push([id, p.kind, [p.x, p.z], +dist.toFixed(1), r.ok]);
      }
      const L = D.places.lets, lets = (L && L.lets) || [], safes = it('pkeysafe'), doorsAt = it('pdoor');
      const pairs = []; for (let i = 0; i < lets.length; i++) for (let j = i + 1; j < lets.length; j++) pairs.push(Math.hypot(lets[i].x - lets[j].x, lets[i].z - lets[j].z));
      const letsOk = lets.length === pv('pl_lets') && pairs.every((d) => d >= pv('pl_let_gap')) && safes.length === lets.length && safes.every((k) => k.text === 'CASA VESSARA' && k.y1 - k.f0 > 1 && k.y1 - k.f0 < 1.6)
        && lets.every((l) => doorsAt.some((d) => Math.hypot(d.x - l.x, d.z - l.z) < 1.2) && safes.some((k) => Math.hypot(k.x - l.x, k.z - l.z) < 1.5));
      const bin = L && L.bin, binOk = !!bin && !inB(bin.x, bin.z, 0.2) && !inB(bin.use.x, bin.use.z, 0.2) && it('pbin').length === 1;
      const A = D.places.assunta_house, bx = FEATURES.chiaia_beach.x - FEATURES.assunta_house.x, bz = FEATURES.chiaia_beach.z - FEATURES.assunta_house.z;
      const assuntaOk = !!A && !!A.window && A.window.y > A.y + 2.5 && (Math.sin(A.yaw) * bx + Math.cos(A.yaw) * bz) / Math.hypot(bx, bz) > 0.5 && it('pbalc').length === 2;
      const V = D.places.valli_villa, vOk = !!V && !!V.garden;
      let villaOk = false, villa = null;
      if (vOk) {
        const G = V.garden, ux = V.up.x, uz = V.up.z, loc = (x, z) => ({ u: (x - G.x) * ux + (z - G.z) * uz, v: (x - G.x) * uz - (z - G.z) * ux });
        const walls = it('pwall').filter((w) => (w.kind === 'garden' || w.kind === 'terrace') && Math.hypot(w.x - G.x, w.z - G.z) < G.l + 5), lw = walls.map((w) => ({ w, ...loc(w.x, w.z) }));
        const outer = lw.filter((q) => q.w.kind === 'garden'), terr = lw.filter((q) => q.w.kind === 'terrace');
        const wallH = outer.every((q) => Math.abs(q.w.h - pv('pl_garden_wall')) < 1e-6 || Math.abs(q.w.h - pv('pl_garden_wall') * 0.82) < 0.01);
        const extent = outer.length ? { u: [Math.min(...outer.map((q) => q.u)), Math.max(...outer.map((q) => q.u))], v: [Math.min(...outer.map((q) => q.v)), Math.max(...outer.map((q) => q.v))] } : null;
        const sizeOk = !!extent && Math.abs(extent.u[1] - extent.u[0] - pv('pl_villa_l')) < 1.3 && Math.abs(extent.v[1] - extent.v[0] - pv('pl_villa_w')) < 1.3;
        const topGap = !outer.some((q) => q.u > pv('pl_villa_l') - 0.5 && Math.abs(q.v) < 0.6), gateGap = !outer.some((q) => q.u < 0.5 && Math.abs(q.v) < 0.9);
        const terrOk = terr.length >= 2 && terr.every((q) => Math.abs(q.u - pv('pl_terrace_d')) < 0.05) && !terr.some((q) => Math.abs(q.v) < 0.6);
        const tb = loc(V.table.x, V.table.z), tableOk = tb.u > 0.5 && tb.u < pv('pl_terrace_d') - 0.5;
        const trees = V.trees.map(([x, z]) => loc(x, z)), lemOk = trees.length >= 6 && trees.every((t) => t.u > pv('pl_terrace_d') + 1 && t.u < pv('pl_villa_l') - 1 && Math.abs(t.v) < pv('pl_villa_w') / 2 - 1);
        const rise = isl.height(V.top.x, V.top.z) - isl.height(V.gate.x, V.gate.z), park = V.park, onRoad = !!park && !!isl.road(park.x, park.z) && isl.road(park.x, park.z).excess < 0;
        const gateIt = it('pgate').some((g) => Math.hypot(g.x - V.gate.x, g.z - V.gate.z) < 0.2);
        villaOk = wallH && sizeOk && topGap && gateGap && terrOk && tableOk && lemOk && rise > 2 && onRoad && gateIt;
        villa = { wallH, sizeOk, extent, topGap, gateGap, terrOk, tableOk, lemOk, trees: trees.length, rise: +rise.toFixed(2), onRoad, gateIt, parkToGate: park ? +Math.hypot(park.x - V.gate.x, park.z - V.gate.z).toFixed(1) : null };
      }
      const st = it('pstall'), stallOk = st.length === 1 && st[0].w === pv('pl_stall_w') && st[0].d === pv('pl_stall_d') && Math.hypot(st[0].x - D.places.cold_stores.x, st[0].z - D.places.cold_stores.z) < 25;
      return { pass: !bad.length && letsOk && binOk && assuntaOk && villaOk && stallOk, info: { places: rows, problems: bad.slice(0, 5), letsOk, gaps: pairs.map((d) => +d.toFixed(1)), binOk, assuntaOk, villa, stallOk } };
    },
  },
  {
    name: 'places_missions_7_8', tag: 'F', covers: ['pl_cave_near', 'pl_cave_w', 'pl_cave_d', 'pl_cave_h', 'pl_arch_w', 'pl_arch_h', 'pl_arch_in', 'pl_shoal_r', 'pl_shoal_off', 'pl_shoal_top'],
    run() {
      // the cave: its mouth at sea (water over 2 m deep) within 60 m of the bible's point, the rock with its arch at the
      // waterline facing the sea, its stand ashore, the Meltemi's mooring at sea far out of sight of the harbour; the shoal
      // at sea within 60 m of the landing, shallower than a gozzo's draft at its top, and a gozzo motoring at it grounds
      const isl = island(), C = D.places.punta_est_cave, f = FEATURES.punta_est_cave, cave = D.items.find((i) => i.t === 'pcave'), sh = D.shoals[0], L = FEATURES.corricella_landing;
      const seabed = (x, z) => Math.min(-isl.height(x, z), shoalDepth(D, x, z)), face = Math.abs(isl.height(cave.x, cave.z)), outward = Math.sin(cave.yaw) * C.out.x + Math.cos(cave.yaw) * C.out.z;
      const harbour = Math.hypot(C.mooring.x - D.places.lee_mole.x, C.mooring.z - D.places.lee_mole.z);
      const sp = boatSpec('gozzo'), dx = sh.x - L.x, dz = sh.z - L.z, dl = Math.hypot(dx, dz), sx = sh.x + dx / dl * 70, sz = sh.z + dz / dl * 70, b = new Boat(sp, sx, sz, Math.atan2(dz, -dx));
      b.input = { throttle: 0.6, steer: 0 }; const env = { depth: seabed, solid: () => false, sea: { hs: 0, dir: 0, period: 4 }, t: 0 }; let grounded = null;
      for (let t = 0; t < 60 && !grounded; t += 1 / 30) { b.step(1 / 30, env); if (b.event === 1 || b.aground) grounded = { t: +t.toFixed(1), x: +b.x.toFixed(1), z: +b.z.toFixed(1), d: +Math.hypot(b.x - sh.x, b.z - sh.z).toFixed(1) }; }
      const rocks = D.items.filter((i) => i.t === 'prock'), awash = rocks.filter((r) => Math.hypot(r.x - sh.x, r.z - sh.z) < sh.r).length;
      const res = { cave: { x: C.x, z: C.z, fromBible: +Math.hypot(C.x - f.x, C.z - f.z).toFixed(1), depth: +seabed(C.x, C.z).toFixed(2), faceH: +face.toFixed(2), standH: C.stand.y, outward: +outward.toFixed(2), mooring: C.mooring, mooringDepth: +seabed(C.mooring.x, C.mooring.z).toFixed(2), harbourM: Math.round(harbour) },
        shoal: { x: sh.x, z: sh.z, fromLanding: +Math.hypot(sh.x - L.x, sh.z - L.z).toFixed(1), islandDepth: +(-isl.height(sh.x, sh.z)).toFixed(2), top: seabed(sh.x, sh.z), rocks: awash, grounded } };
      const pass = res.cave.fromBible <= 60 && res.cave.depth > 2 && face < 2 && outward > 0.99 && cave.w === pv('pl_cave_w') && cave.d === pv('pl_cave_d') && cave.h === pv('pl_cave_h') && cave.aw === pv('pl_arch_w') && cave.ah === pv('pl_arch_h') && cave.ain === pv('pl_arch_in')
        && C.stand.y > 0.3 && res.cave.mooringDepth > 2.5 && harbour > 1200 && C.built && res.shoal.fromLanding <= 60 && Math.abs(res.shoal.fromLanding - pv('pl_shoal_off')) < 1 && res.shoal.islandDepth > 1
        && res.shoal.top === pv('pl_shoal_top') && pv('pl_shoal_top') < sp.draft && sh.r === pv('pl_shoal_r') && awash >= 5 && grounded && grounded.d < sh.r && Math.hypot(sx - sh.x, sz - sh.z) > 60;
      return { pass, info: res };
    },
  },
  {
    name: 'places_exteriors', tag: 'S', covers: ['pl_door_w', 'pl_parapet', 'pl_float_door', 'pl_lemon_grid', 'pl_lemon_h', 'pl_garden_wall', 'pl_bar_w', 'pl_cell_w', 'pl_cell_d', 'pl_slip_grade'],
    run() {
      // doors at least DM 236's 80 cm, single leaves under its 120 cm (the float's double door at its registered width); the
      // parapet and Marta's rail at the 100 cm of art. 8.1.8; the garden walled at the registered height, its lemons on
      // the PGI grid; the bars at their frontage; the cold store four cells long, its slip at the registered slope from
      // the quay's crest into the water; and nothing on any board that sells alcohol or tobacco
      const it = (t) => D.items.filter((i) => i.t === t), [dMin, , leaf] = pv('pl_door_w'), out = {};
      out.doors = it('pdoor').map((d) => d.w); out.portal = it('pportal').map((d) => d.w);
      const doorsOk = out.doors.length >= 3 && out.doors.every((w) => w >= dMin && w / (w > leaf ? 2 : 1) <= leaf) && out.portal.length === 1 && out.portal[0] === pv('pl_float_door') && out.portal[0] > 2 * dMin;
      const walls = it('pwall'), parapet = walls.filter((w) => w.kind === 'parapet'), garden = walls.filter((w) => w.kind === 'garden');
      const parapetOk = parapet.length >= 4 && [...parapet, ...walls.filter((w) => w.kind === 'terrace')].every((w) => Math.abs(w.h - pv('pl_parapet')) < 1e-6) && it('pbalc').every((b) => b.rail === pv('pl_parapet'));
      const gardenOk = garden.length >= 4 && garden.every((w) => Math.abs(w.h - pv('pl_garden_wall')) < 1e-6 || Math.abs(w.h - pv('pl_garden_wall') * 0.82) < 0.01);
      const lem = it('plemon'), nn = lem.map((a) => Math.min(...lem.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
      const lemonOk = lem.length >= 3 && nn.every((d) => Math.abs(d - pv('pl_lemon_grid')) < 0.15) && lem.every((l) => Math.abs(l.h - pv('pl_lemon_h')) <= pv('pl_lemon_h') * 0.11);
      const bars = it('pbar'), barsOk = bars.length === 2 && bars.every((b) => b.w === pv('pl_bar_w'));
      const st = it('pstore')[0], storeOk = !!st && Math.abs(st.L - (4 * pv('pl_cell_w') + 0.4)) < 0.02 && Math.abs(st.d - (pv('pl_cell_d') + 0.4)) < 0.02 && st.n === 4;
      const slip = D.decks.find((d) => d.kind === 'slip'), grade = slip ? (slip.y0 - slip.y) / slip.L : 0, slipOk = !!slip && Math.abs(grade - pv('pl_slip_grade')) < 0.005 && slip.y < -0.5 && Math.abs(slip.y0 - pv('quay_crest') - 0.03) < 0.01;
      const words = [...it('psign').map((s) => s.text), ...bars.map((b) => b.name), ...it('pstall').map((b) => b.name), ...it('pkeysafe').map((k) => k.text + ' ' + k.sub)], dry = words.every((w) => !/BIRR|VIN[IO]|ALCOL|LIQUOR|TABACC|BEER|WINE|SPIRIT|CIGAR/i.test(w));
      out.lemons = nn.map((d) => +d.toFixed(2)); out.slip = slip ? { grade: +grade.toFixed(3), y0: slip.y0, y: slip.y, L: slip.L } : null; out.boards = words;
      return { pass: doorsOk && parapetOk && gardenOk && lemonOk && barsOk && storeOk && slipOk && dry, info: { doorsOk, parapetOk, gardenOk, lemonOk, barsOk, storeOk, slipOk, dry, ...out } };
    },
  },
  {
    name: 'places_missions_9_10', tag: 'F', covers: ['pl_stage_w', 'pl_stage_d', 'pl_stage_h', 'pl_backdrop_h', 'pl_backstage', 'pl_chair_rows', 'pl_chairs_row', 'pl_row_gap', 'pl_bulb_gap', 'pl_launch_l', 'pl_launch_b', 'pl_barrier', 'pl_terr_w', 'pl_terr_d'],
    run() {
      // the Sagra stage and its chairs in the harbour piazza on the promenade's open deck (every corner on the deck, off
      // the carriageway and the parking bays, outside the buildings), all of it of mission 9's day (ev), its floor
      // pl_stage_h up, stood on only that day; Valli's launch afloat alongside the breakwater's inner face (deep water
      // under her, no boat within reach) and of that day too; Tano's terrace three risers up; the back step at Marisa's bar
      const isl = island(), inB = footprintIndex(town()), bad = [], f = FEATURES.piazza_marina, S = D.places.sagra_stage, g = S.stage;
      const W = (lx, lz) => ({ x: g.x + lx * Math.cos(g.yaw) + lz * Math.sin(g.yaw), z: g.z - lx * Math.sin(g.yaw) + lz * Math.cos(g.yaw) });
      const Lc = (pv('pl_chair_rows') - 1) * pv('pl_row_gap'), pts = [];
      for (const lx of [-g.w / 2, 0, g.w / 2]) for (const lz of [-g.d / 2 - pv('pl_backstage'), -g.d / 2, g.d / 2, g.d / 2 + 1.4 + Lc]) pts.push(W(lx, lz));
      for (const p of pts) { const r = isl.road(p.x, p.z); if (surfaceAt(D, p.x, p.z) === null || inB(p.x, p.z, 0) || (r && r.excess < 0.5) || D.bays.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 2.6)) bad.push(['stage', +p.x.toFixed(1), +p.z.toFixed(1)]); }
      const dist = Math.hypot(g.x - f.x, g.z - f.z), deck = surfaceAt(D, g.x, g.z), onDay = surfaceAt(D, g.x, g.z, { m09: true });
      const sagra = D.items.filter((i) => ['pstage', 'pchairs', 'pfestoon', 'pbarrier'].includes(i.t)), allEv = sagra.every((i) => i.ev === 'm09') && D.floors.filter((q) => q.ev).length >= 6;
      const stageH = +(onDay - deck).toFixed(2), festoons = sagra.filter((i) => i.t === 'pfestoon').length;
      // the launch
      const Lb = D.evboats.find((b) => b.ev === 'm09'), B = D.bw, [p0, p1] = B.pts, L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / L, uz = (p1[1] - p0[1]) / L;
      const c = (Lb.x - p0[0]) * B.sx + (Lb.z - p0[1]) * B.sz, gapToFace = -B.capW / 2 - (c + Lb.B / 2);
      let shallow = 0; for (const s of [-Lb.L / 2, 0, Lb.L / 2]) for (const w of [-Lb.B / 2, Lb.B / 2]) if (isl.height(Lb.x + ux * s + B.sx * w, Lb.z + uz * s + B.sz * w) > -1.5) shallow++;
      const clear = !D.boats.some((b) => Math.hypot(b.x - Lb.x, b.z - Lb.z) < Lb.L / 2 + b.L / 2 + 1);
      const launchOk = Lb.L === pv('pl_launch_l') && Lb.B === pv('pl_launch_b') && Lb.lit && !shallow && clear && gapToFace > 0.3 && gapToFace < 1.2 && D.places.valli_launch.stand.y < 0.5;
      // the terrace and the back step
      const T = D.places.tano_terrace, tg = surfaceAt(D, D.places.tano_terrace.x, D.places.tano_terrace.z), terrH = +(T.stand.y - tg).toFixed(2), Bk = D.places.marisa_back;
      const terrOk = Math.abs(terrH - 0.48) < 0.03 && surfaceAt(D, T.stand.x, T.stand.z) === T.stand.y && Math.hypot(T.x - D.places.tano_bar.x, T.z - D.places.tano_bar.z) < 12;
      const backOk = !!Bk && Math.hypot(Bk.stand.x - D.places.marisa_bar.x, Bk.stand.z - D.places.marisa_bar.z) < 8 && surfaceAt(D, Bk.stand.x, Bk.stand.z) === Bk.stand.y;
      const pass = !bad.length && dist < 40 && Math.abs(stageH - pv('pl_stage_h')) < 0.12 && allEv && festoons >= 3 && launchOk && terrOk && backOk && D.items.some((i) => i.off === 'm09');
      return { pass, info: { stage: { fromPiazzaM: +dist.toFixed(1), stageH, festoons, allEv, problems: bad.slice(0, 4) }, launch: { gapToFace: +gapToFace.toFixed(2), shallow, clear, launchOk }, terrH, terrOk, backOk } };
    },
  },
  {
    name: 'places_breakwater_walkable', tag: 'F', covers: [],
    async run() {
      // a walker along the breakwater cap from its root to its head stays on the cap the whole way (never below it); at
      // the fight's spot pushed hard toward the harbour on mission 9's day the barriers hold him on the cap, and toward
      // the sea the crown wall does; the quay steps along the wall take him from the water up and across onto the cap
      const R = await rapier(), isl = island(), B = D.bw, [p0, p1] = B.pts, L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), ux = (p1[0] - p0[0]) / L, uz = (p1[1] - p0[1]) / L;
      const at = (a, c) => ({ x: p0[0] + ux * a + B.sx * c, z: p0[1] + uz * a + B.sz * c }), world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60;
      const terrain = createTerrain(R, world, isl, 1), dc = createDressingColliders(R, world, D, 1), out = {};
      const s0 = at(3, 0); terrain.update(s0.x, s0.z, 99); for (let k = 0; k < 9; k++) dc.update(s0.x, s0.z);
      const W = createWalker(R, world, { x: s0.x, y: B.capY + 0.1, z: s0.z }); let minY = Infinity, a = 0;
      for (let i = 0; i < 60 * 150 && a < L - 4; i++) { const f = W.feet(); dc.update(f.x, f.z); terrain.update(f.x, f.z, 1); W.step(1 / 60, { fx: ux, fz: uz, run: true }); world.step(); const g = W.feet(); a = (g.x - p0[0]) * ux + (g.z - p0[1]) * uz; if (i > 30) minY = Math.min(minY, g.y); }
      out.walked = +a.toFixed(1); out.minY = +minY.toFixed(2);
      // the fight's spot: the launch's stern less 5 m
      const Lb = D.evboats[0], aL = (Lb.x - p0[0]) * ux + (Lb.z - p0[1]) * uz - Lb.L / 2 - 5, sp = at(aL, 0);
      dc.event('m09', true); for (let k = 0; k < 9; k++) dc.update(sp.x, sp.z);
      const push = (sx, sz) => { W.place(sp.x, B.capY + 0.05, sp.z, 0); let lo = Infinity; for (let i = 0; i < 180; i++) { W.step(1 / 60, { fx: sx, fz: sz, run: true }); world.step(); lo = Math.min(lo, W.feet().y); } const f = W.feet(); return { c: +((f.x - p0[0]) * B.sx + (f.z - p0[1]) * B.sz).toFixed(2), lowest: +lo.toFixed(2) }; };
      out.harbourward = push(-B.sx, -B.sz); out.seaward = push(B.sx, B.sz);
      // up the quay steps from the bottom tread
      const st = D.places.bw_steps; W.place(st.bottom.x, st.bottom.y + 0.1, st.bottom.z, 0); dc.update(st.bottom.x, st.bottom.z); let top = -Infinity;
      for (let i = 0; i < 60 * 8; i++) { const sd = i > 60 * 5; W.step(1 / 60, { fx: sd ? B.sx : ux, fz: sd ? B.sz : uz, run: false }); world.step(); top = Math.max(top, W.feet().y); }   // up the flight, then across onto the cap
      out.stepsTop = +top.toFixed(2); world.free();
      const pass = out.walked >= L - 6 && out.minY > B.capY - 0.1 && out.harbourward.lowest > B.capY - 0.1 && out.harbourward.c > -B.capW / 2 && out.seaward.lowest > B.capY - 0.1 && out.seaward.c < B.capW / 2 + 0.1 && out.stepsTop > B.capY - 0.1;
      return { pass, info: out };
    },
  },
  {
    name: 'places_rooms', tag: 'S', covers: ['pl_room_h'],
    run() {
      // each room inside its building's walls (a 0.3 m wall all round) at its real floor (the archive on the first,
      // under the next one), the office rooms at D.M. 1975's 2.70 m clear and the cold cell above the storeroom's 2.40;
      // every door inside wide enough (DM 236's 75 cm for inner doors) and tied to an entry of its place; the kit inside
      const P = placeIndex(D.places, D.rooms), B = town(), bad = [], [hHab, hStore] = pv('pl_room_h'), [, dOther] = pv('pl_door_w');
      for (const R of P.rooms) {
        const b = R.b !== null && R.b !== undefined ? B.find((q) => q.id === R.b) : null, pl = D.places[R.place];
        if (b) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = P.toWorld(R, lx * R.w / 2, lz * R.d / 2, { x: 0, z: 0 }), dx = p.x - b.x, dz = p.z - b.z; if (Math.abs(dx * c - dz * s) > b.w / 2 - 0.3 + 1e-6 || Math.abs(dx * s + dz * c) > b.d / 2 - 0.3 + 1e-6) bad.push([R.id, 'outside its building']); }
          const fl = R.id === 'archive' ? b.floor0 + b.gh : b.floor0; if (Math.abs(R.y - fl) > 0.02 || (R.id === 'archive' && R.y + R.h > b.floor0 + b.gh + b.fh - 0.25)) bad.push([R.id, 'floor', R.y, fl]); }
        else if (R.id !== 'cella3') bad.push([R.id, 'no building']);
        if (R.h < (R.id === 'cella3' ? hStore : hHab) - 1e-6) bad.push([R.id, 'height', R.h]);
        for (const d of R.doors) if (d.w < dOther || !pl.entries || !pl.entries[d.entry] || pl.entries[d.entry].room !== R.id) bad.push([R.id, 'door', d]);
        for (const k of R.kit) if (Math.abs(k.x) > R.w / 2 || Math.abs(k.z) > R.d / 2 || k.y > R.h || (k.y < 0.01 && k.h > R.h)) bad.push([R.id, 'kit outside', k.k]);
      }
      const ids = P.rooms.map((r) => r.id).sort().join(',');
      return { pass: !bad.length && ids === 'archive,cella3,teresa_kitchen,townhall_back' && P.floorAt(P.rooms[0].x, P.rooms[0].z) === P.rooms[0].y && P.floorAt(0, 0) === null, info: { rooms: P.rooms.map((r) => [r.id, r.w, r.d, r.h, r.kit.length]), problems: bad.slice(0, 5) } };
    },
  },
  {
    name: 'places_room_round_trip', tag: 'F', covers: [],
    async run() {
      // a lead at each room's place door goes in: inside the room, on its floor, held by its walls (walking into the
      // window wall for 2 s) although the room stands inside the building's (or the shed's) collider, which is off only
      // while someone is in; going out puts the lead back where they stood, and the collider is on again
      const R = await rapier(), isl = island(), world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60;
      const P = placeIndex(D.places, D.rooms), terrain = createTerrain(R, world, isl, 1), walls = createBuildingColliders(R, world, town(), 1), dc = createDressingColliders(R, world, D, 1);
      const W = createWalker(R, world, { x: 0, y: 50, z: 0 }), core = createInteriorsCore(R, world, P, [W]), out = {};
      const still = { fx: 0, fz: 0, run: false }, steps = (n, input) => { for (let i = 0; i < n; i++) { W.step(1 / 60, input); world.step(); } };
      const blockersOn = (Rm) => { let n = 0; world.forEachCollider((c) => { if (core.own.has(c.handle) || !c.isEnabled() || !(((c.collisionGroups() >>> 16) & 0xffff) & GROUP_BUILDING) || c.shapeType() !== R.ShapeType.Cuboid) return; const t = c.translation(); if (Math.abs(t.x - Rm.x) < 12 && Math.abs(t.z - Rm.z) < 12 && P.inRoom(Rm, t.x, t.z, 6)) { const he = c.halfExtents(), r = c.rotation(), yaw = 2 * Math.atan2(r.y, r.w), dx = Rm.x - t.x, dz = Rm.z - t.z; if (Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < he.x && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < he.z && Math.abs(Rm.y + 1 - t.y) < he.y) n++; } }); return n; };
      let pass = true;
      for (const Rm of P.rooms) {
        const pl = P.get(Rm.place), e = pl.entries[0], o = { x: e.out.x, z: e.out.z };
        terrain.update(o.x, o.z, 99); walls.update(o.x, o.z); for (let k = 0; k < 9; k++) dc.update(o.x, o.z);
        W.place(o.x, e.out.y + 0.05, o.z, e.out.yaw + Math.PI); steps(30, still); const before = W.feet(), onBefore = blockersOn(Rm);
        core.enter(0, Rm.id, 0, { x: before.x, y: before.y, z: before.z, yaw: e.out.yaw }); steps(60, still); const f1 = W.feet(), offInside = blockersOn(Rm);
        // walk at the room's front wall for two seconds
        const fx = Math.sin(Rm.yaw), fz = Math.cos(Rm.yaw); steps(120, { fx, fz, run: false }); const f2 = W.feet();
        const inside1 = core.inside(Rm, f1.x, f1.y, f1.z), inside2 = core.inside(Rm, f2.x, f2.y, f2.z, -0.05);
        core.leave(0); steps(5, still); const back = W.feet(), onAfter = blockersOn(Rm);
        const r = { blockersBefore: onBefore, blockersInside: offInside, blockersAfter: onAfter, floorDy: +(f1.y - Rm.y).toFixed(3), inside: inside1, heldByWalls: inside2, backM: +Math.hypot(back.x - before.x, back.z - before.z).toFixed(3), backDy: +(back.y - before.y).toFixed(3), room: core.roomOf(0) };
        out[Rm.id] = r;
        if (!(onBefore >= 1 && offInside === 0 && onAfter === onBefore && Math.abs(r.floorDy) < 0.06 && inside1 && inside2 && r.backM < 0.05 && Math.abs(r.backDy) < 0.1 && r.room === null)) pass = false;
      }
      world.free();
      return { pass, info: out };
    },
  },
  {
    name: 'places_room_save_load', tag: 'F', covers: [],
    async run() {
      // saved inside the archive and inside Teresa's kitchen (where the lead stood in it, and the door they came by),
      // loaded into a fresh world after the leads were put back where they were: inside the same room at the same spot,
      // the building's collider off; going out then puts them at the door they came in by
      const R = await rapier(), isl = island(), P = placeIndex(D.places, D.rooms), res = {}; let pass = true;
      for (const id of ['archive', 'teresa_kitchen']) {
      const Rm = P.room(id), pl = P.get(Rm.place), e = pl.entries[0];
      const make = () => { const world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60; const terrain = createTerrain(R, world, isl, 1), walls = createBuildingColliders(R, world, town(), 1); terrain.update(e.x, e.z, 99); walls.update(e.x, e.z); const W = createWalker(R, world, { x: e.out.x, y: e.out.y + 0.05, z: e.out.z }); return { world, W, core: createInteriorsCore(R, world, P, [W]) }; };
      const A = make(); A.core.enter(0, id, 0, { x: e.out.x, y: e.out.y, z: e.out.z, yaw: e.out.yaw });
      for (let i = 0; i < 40; i++) { A.W.step(1 / 60, { fx: -Math.sin(Rm.yaw), fz: -Math.cos(Rm.yaw), run: false }); A.world.step(); }
      const spot = A.W.feet(), saved = JSON.parse(JSON.stringify({ interiors: A.core.save(), lead: { x: spot.x, y: spot.y, z: spot.z } })); A.world.free();
      const B = make(); B.W.place(saved.lead.x, saved.lead.y, saved.lead.z, 0); B.core.load(saved.interiors);
      for (let i = 0; i < 60; i++) { B.W.step(1 / 60, { fx: 0, fz: 0, run: false }); B.world.step(); }
      const f = B.W.feet(), inRoom = B.core.roomOf(0) === id && B.core.inside(Rm, f.x, f.y, f.z), same = Math.hypot(f.x - spot.x, f.z - spot.z);
      B.core.leave(0); const out = B.W.feet(), atDoor = Math.hypot(out.x - e.out.x, out.z - e.out.z); B.world.free();
      if (!(inRoom && same < 0.1 && Math.abs(f.y - Rm.y) < 0.06 && atDoor < 0.05 && saved.interiors.rooms[0] === id)) pass = false;
      res[id] = { saved: saved.interiors, inRoom, movedM: +same.toFixed(3), floorDy: +(f.y - Rm.y).toFixed(3), outAtDoorM: +atDoor.toFixed(3) };
      }
      return { pass, info: res };
    },
  },
];
