// Story places tests (js/sim/world/places.js, baked in data/dressing.js; js/game/systems/interiors.js's core): every
// place missions 1 to 4 use stands on walkable ground near the bible's coordinate, outside the buildings, its cast's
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
import { placeIndex } from '../sim/world/places.js';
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
      const parapetOk = parapet.length >= 4 && parapet.every((w) => Math.abs(w.h - pv('pl_parapet')) < 1e-6) && it('pbalc').every((b) => b.rail === pv('pl_parapet'));
      const gardenOk = garden.length >= 4 && garden.every((w) => Math.abs(w.h - pv('pl_garden_wall')) < 1e-6 || Math.abs(w.h - pv('pl_garden_wall') * 0.82) < 0.01);
      const lem = it('plemon'), nn = lem.map((a) => Math.min(...lem.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
      const lemonOk = lem.length >= 3 && nn.every((d) => Math.abs(d - pv('pl_lemon_grid')) < 0.15) && lem.every((l) => Math.abs(l.h - pv('pl_lemon_h')) <= pv('pl_lemon_h') * 0.11);
      const bars = it('pbar'), barsOk = bars.length === 2 && bars.every((b) => b.w === pv('pl_bar_w'));
      const st = it('pstore')[0], storeOk = !!st && Math.abs(st.L - (4 * pv('pl_cell_w') + 0.4)) < 0.02 && Math.abs(st.d - (pv('pl_cell_d') + 0.4)) < 0.02 && st.n === 4;
      const slip = D.decks.find((d) => d.kind === 'slip'), grade = slip ? (slip.y0 - slip.y) / slip.L : 0, slipOk = !!slip && Math.abs(grade - pv('pl_slip_grade')) < 0.005 && slip.y < -0.5 && Math.abs(slip.y0 - pv('quay_crest') - 0.03) < 0.01;
      const words = [...it('psign').map((s) => s.text), ...bars.map((b) => b.name)], dry = words.every((w) => !/BIRR|VIN[IO]|ALCOL|LIQUOR|TABACC|BEER|WINE|SPIRIT|CIGAR/i.test(w));
      out.lemons = nn.map((d) => +d.toFixed(2)); out.slip = slip ? { grade: +grade.toFixed(3), y0: slip.y0, y: slip.y, L: slip.L } : null; out.boards = words;
      return { pass: doorsOk && parapetOk && gardenOk && lemonOk && barsOk && storeOk && slipOk && dry, info: { doorsOk, parapetOk, gardenOk, lemonOk, barsOk, storeOk, slipOk, dry, ...out } };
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
      return { pass: !bad.length && ids === 'archive,cella3,townhall_back' && P.floorAt(P.rooms[0].x, P.rooms[0].z) === P.rooms[0].y && P.floorAt(0, 0) === null, info: { rooms: P.rooms.map((r) => [r.id, r.w, r.d, r.h, r.kit.length]), problems: bad.slice(0, 5) } };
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
      // saved inside the archive (where the lead stood in it, and the door they came by), loaded into a fresh world
      // after the leads were put back where they were: inside the same room at the same spot, the building's collider
      // off; going out then puts them at the door they came in by
      const R = await rapier(), isl = island(), P = placeIndex(D.places, D.rooms), Rm = P.room('archive'), pl = P.get('workshop'), e = pl.entries[0];
      const make = () => { const world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60; const terrain = createTerrain(R, world, isl, 1), walls = createBuildingColliders(R, world, town(), 1); terrain.update(e.x, e.z, 99); walls.update(e.x, e.z); const W = createWalker(R, world, { x: e.out.x, y: e.out.y + 0.05, z: e.out.z }); return { world, W, core: createInteriorsCore(R, world, P, [W]) }; };
      const A = make(); A.core.enter(0, 'archive', 0, { x: e.out.x, y: e.out.y, z: e.out.z, yaw: e.out.yaw });
      for (let i = 0; i < 40; i++) { A.W.step(1 / 60, { fx: -Math.sin(Rm.yaw), fz: -Math.cos(Rm.yaw), run: false }); A.world.step(); }
      const spot = A.W.feet(), saved = JSON.parse(JSON.stringify({ interiors: A.core.save(), lead: { x: spot.x, y: spot.y, z: spot.z } })); A.world.free();
      const B = make(); B.W.place(saved.lead.x, saved.lead.y, saved.lead.z, 0); B.core.load(saved.interiors);
      for (let i = 0; i < 60; i++) { B.W.step(1 / 60, { fx: 0, fz: 0, run: false }); B.world.step(); }
      const f = B.W.feet(), inRoom = B.core.roomOf(0) === 'archive' && B.core.inside(Rm, f.x, f.y, f.z), same = Math.hypot(f.x - spot.x, f.z - spot.z);
      B.core.leave(0); const out = B.W.feet(), atDoor = Math.hypot(out.x - e.out.x, out.z - e.out.z); B.world.free();
      return { pass: inRoom && same < 0.1 && Math.abs(f.y - Rm.y) < 0.06 && atDoor < 0.05 && saved.interiors.rooms[0] === 'archive', info: { saved: saved.interiors, inRoom, movedM: +same.toFixed(3), floorDy: +(f.y - Rm.y).toFixed(3), outAtDoorM: +atDoor.toFixed(3) } };
    },
  },
];
