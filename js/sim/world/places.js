// The story's places (docs/story-bible.md 1.1 and section 4, missions 1 to 6; m05/m06: the four lets with key safes and
// the agency's plates and the search's bin, Nonna Assunta's door and window, Valli's walled villa garden with its terrace
// and lemon grove, the quay fishmonger's stall; m07: the sea cave under Punta Est with the Meltemi's mooring round its
// rock, and the Corricella shoal's rocks awash, D.shoals, and shoalDepth(D, x, z) for the boats' seabed): where each named place stands in the
// world, snapped to a real building's door or to open ground near the bible's coordinate (data/dialogue/state.js
// FEATURES), what the set dressing draws there, and the three rooms behind their doors. Pure module (Node, browser).
// buildDressing (js/sim/world/dressing.js) calls it last, so the result is baked in data/dressing.js:
//   const { places, rooms } = placeStory(isl, buildings, D, surfaceAt)
//       adds the exteriors to D (items, plants, seats, obstacles, a stepped flight, a slip) after clearing what the
//       dressing had put on their ground, and returns:
//   places[id] = { id, kind, label, zone, built, x, y, z, yaw, stand: { x, y, z, yaw }, b?, entries?: [entry] }
//       every FEATURES id. x, y, z: the place on walkable ground (in front of the door, the gate, the square);
//       yaw: the way out of the door (sin yaw, cos yaw); stand: where the cast stand (y given: a balcony stands above
//       the lane); kind: door | workshop | balcony | church | parapet | bar | garden | store | hut | ground (not built:
//       the stand is the nearest free ground, as the cast placed it before); b: the building used
//   entry = { x, y, z, yaw, w, room, out: { x, y, z, yaw } }  a door into a room: its middle on the facade, the
//       outward yaw, its width; out: where a lead leaving the room through it stands
//   rooms[id] = { id, place, label, x, y, z, yaw, w, d, h, b, doors: [{ x, z, w, entry }], win: [...], kit: [...] }
//       a box w (local x) by d (local z) by h, floor at y, centre x, z, turned by yaw like an item (local +z goes to
//       (sin yaw, cos yaw)); doors on its walls (local x, z on the wall line; entry: the place entry they lead to);
//       win: openings [{ wall: 'n'|'s'|'e'|'w', at, w, y0, y1 }]; kit: furniture [{ k, x, y, z, yaw, w, h, d, col? }]
//   const P = placeIndex(places, rooms)   -> { get(id), list, rooms, room(id), floorAt(x, z), roomAt(x, y, z),
//       toLocal(room, x, z, out), toWorld(room, lx, lz, out), nearest(x, z, r) }  (no allocation in the queries)
// Rooms stand inside their buildings at their real floors (the archive on the palazzo's first floor, its window onto
// the lane through the facade), so the town around them stays as it is; js/game/systems/interiors.js switches the
// building's collider off while a lead is inside.
import { register, S, C, pv } from '../params.js';
import { footprintIndex } from './flora.js';
import { FEATURES } from '../../../data/dialogue/state.js';

register({
  pl_dm236: { t: 'DM 14 giugno 1989 n. 236 (Italian accessibility rules), read in the PDF: art. 8.1.1 the access door of every building and dwelling at least 80 cm clear, other doors at least 75 cm, single leaves preferably no wider than 120 cm; art. 8.1.8 balcony and terrace parapets at least 100 cm high', u: 'https://www.unipr.it/sites/default/files/2026-01/DM%2014%20giugno%201989%20n.%20236%20Barriere%20architettoniche.pdf' },
  pl_dm1975: { t: 'D.M. 5 luglio 1975 (Italian housing hygiene rules) art. 1: habitable rooms at least 2.70 m clear height, corridors, bathrooms and storerooms 2.40 m', u: 'https://www.bosettiegatti.eu/info/norme/statali/1975_dm_05_07.htm' },
  pl_lemon: { t: 'Limone di Sorrento PGI rules (copy): about 850 trees per hectare under pergolas on chestnut poles at least 3 m high (search summary in the research report)', u: 'https://www.italiaatavola.net/images/contenutiarticoli/disciplinare-limone-sorrento.pdf' },
  pl_procida_land: { t: 'Comune di Procida, Relazione paesaggistica, Marina Corricella: the island covered by citrus groves and vineyards, intensively cultivated (no wall heights given)', u: 'https://va.mite.gov.it/File/Documento/458159' },
  pl_misteri: { t: 'ICCD heritage record of the Procida Good Friday Misteri: hand-built floats of wood, fabric and papier-mache carried by young men (no float sizes given)', u: 'https://sigecweb.beniculturali.it/sigec/item/print/ICCD15407588' },
  pl_slipway: { t: 'Wikipedia, Slipway: a ramp on the shore by which boats are moved to and from the water (no gradient given)', u: 'https://en.wikipedia.org/wiki/Slipway' },
}, {
  pl_door_w: S([0.80, 0.75, 1.20], 'm', 'pl_dm236', 'clear width of a building\'s access door and of other doors (minima); the widest single leaf'),
  pl_parapet: S(1.00, 'm', 'pl_dm236', 'art. 8.1.8: balcony and terrace parapets at least 100 cm (the Corricella parapet, Marta\'s rail)'),
  pl_room_h: S([2.70, 2.40], 'm', 'pl_dm1975', 'clear height of habitable rooms (the archive, the back room) and of storerooms'),
  pl_lemon_grid: S(3.4, 'm', 'pl_lemon', 'derived: 850 trees a hectare on a square grid'),
  pl_lemon_h: C(2.6, 'm', 'pl_lemon', 'ESTIMATE: a garden lemon kept under the 3 m pergola height', [2.0, 3.0]),
  pl_garden_wall: C(2.2, 'm', 'pl_procida_land', 'ESTIMATE: the wall round a walled town garden (no measured height found)', [1.8, 3.0]),
  pl_float_door: C(2.8, 'm', 'pl_misteri', 'ESTIMATE: clear width of the float workshop\'s double door, wider than a carried float', [2.4, 3.5]),
  pl_cell_w: C(5.0, 'm', 'pl_dm1975', 'ESTIMATE: frontage of one cell of the quay cold store', [4.0, 6.0]),
  pl_cell_d: C(6.0, 'm', 'pl_dm1975', 'ESTIMATE: depth of one cell of the quay cold store', [5.0, 8.0]),
  pl_slip_grade: C(0.14, '', 'pl_slipway', 'ESTIMATE: slope of the small-craft slip at Cella 3, about 1 in 7', [0.08, 0.2]),
  pl_bar_w: C(4.6, 'm', 'dr_napoli_dehors', 'ESTIMATE: frontage of a pavilion bar on the promenade (the canone rules govern kiosks on public ground but give no size)', [3.5, 6.0]),
  // missions 5 and 6
  pl_lets: C(4, '', 'meltemi_bible', 'ESTIMATE (design, from the story bible): the four lets in the lanes west of the abbey', [4, 4]),
  pl_let_gap: C(5, 'm', 'meltemi_bible', 'ESTIMATE (design): the lets are on different houses at least this far apart (four doors to photograph, not one)', [3, 10]),
  pl_stall_w: C(3.0, 'm', 'dr_napoli_dehors', 'ESTIMATE: frontage of a fish stall on the quay (the canone rules govern stalls on public ground but give no size)', [2.0, 4.5]),
  pl_stall_d: C(1.4, 'm', 'dr_napoli_dehors', 'ESTIMATE: depth of the stall counter of ice', [1.0, 2.0]),
  pl_villa_w: C(12, 'm', 'pl_procida_land', 'ESTIMATE (design): the walled garden of the villa across the slope (three lemons on the PGI grid and the walls; the open ground there allows no more)', [10, 20]),
  pl_villa_l: C(22, 'm', 'pl_procida_land', 'ESTIMATE (design): the garden up the slope: the terrace, four rows of lemons and the way out at the top', [18, 34]),
  pl_terrace_d: C(6, 'm', 'pl_procida_land', 'ESTIMATE (design): depth of the terrace inside the gate, its parapet at the foot of the grove', [4, 9]),
  // missions 7 and 8
  pl_cave_near: C(50, 'm', 'meltemi_bible', 'ESTIMATE (design, from the story bible\'s point): the cave is in the steepest shore within this of the point', [40, 58]),
  pl_cave_w: C(18, 'm', 'meltemi_bible', 'ESTIMATE (design): the rock the cave is in, along the shore', [12, 26]),
  pl_cave_d: C(12, 'm', 'meltemi_bible', 'ESTIMATE (design): the rock, from its sea face back into the slope', [8, 18]),
  pl_cave_h: C(10, 'm', 'meltemi_bible', 'ESTIMATE (design): the rock\'s height at its sea face (the slope behind it climbs about 15 m in 30 m)', [7, 14]),
  pl_arch_w: C(6, 'm', 'meltemi_bible', 'ESTIMATE (design): the cave\'s arch, its width at the water (a 6-7 m boat lies in its mouth)', [4.5, 8]),
  pl_arch_h: C(4.5, 'm', 'meltemi_bible', 'ESTIMATE (design): the arch\'s height over the water', [3, 6]),
  pl_arch_in: C(7, 'm', 'meltemi_bible', 'ESTIMATE (design): how far the drawn dark of the cave goes in', [4, 12]),
  pl_shoal_r: C(12, 'm', 'meltemi_bible', 'ESTIMATE (design): radius of the Corricella shoal (rocks awash off the landing)', [8, 20]),
  pl_shoal_off: C(30, 'm', 'meltemi_bible', 'ESTIMATE (design): the shoal\'s middle this far off the landing', [20, 50]),
  pl_shoal_top: C(0.3, 'm', 'ya_gozzo', 'ESTIMATE: water over the shoal\'s top: less than the gozzo\'s draft (0.6-0.9 m) and the RHIB\'s, so a boat grounds on it', [0.1, 0.4]),
  // missions 9 and 10
  pl_stage_w: C(8, 'm', 'meltemi_bible', 'ESTIMATE (design): the Sagra stage along the promenade: ten finalists in a row about 0.75 m apart', [6, 12]),
  pl_stage_d: C(4.5, 'm', 'meltemi_bible', 'ESTIMATE (design): the stage across the promenade', [3, 6]),
  pl_stage_h: C(0.8, 'm', 'pl_dm236', 'ESTIMATE: a low event stage, five DM 236 risers of 16 cm up from the promenade', [0.48, 1.2]),
  pl_backdrop_h: C(3.0, 'm', 'meltemi_bible', 'ESTIMATE (design): the painted backdrop above the stage floor', [2.2, 4]),
  pl_backstage: C(2.2, 'm', 'meltemi_bible', 'ESTIMATE (design): the dressing space between the backdrop and the screen behind it', [1.5, 3]),
  pl_chair_rows: C(4, '', 'meltemi_bible', 'ESTIMATE (design): rows of plain chairs in front of the stage (most of the square stands)', [2, 6]),
  pl_chairs_row: C(10, '', 'meltemi_bible', 'ESTIMATE (design): chairs in a row, five either side of the aisle', [6, 14]),
  pl_row_gap: C(0.9, 'm', 'dr_napoli_dehors', 'ESTIMATE: from one row of chairs to the next (a chair and a passage between rows)', [0.8, 1.1]),
  pl_bulb_gap: C(0.5, 'm', 'meltemi_bible', 'ESTIMATE (design): bulbs on a festoon string', [0.3, 1.0]),
  pl_launch_l: C(10, 'm', 'meltemi_bible', 'ESTIMATE (design): Valli\'s motor launch, longer than the harbour\'s gozzi (a 9-12 m cabin launch)', [8, 13]),
  pl_launch_b: C(3.2, 'm', 'meltemi_bible', 'ESTIMATE (design): the launch\'s beam', [2.8, 4]),
  pl_barrier: C(2.0, 'm', 'meltemi_bible', 'ESTIMATE (design): one section of the temporary steel barriers on the breakwater', [1.5, 2.5]),
  pl_terr_w: C(5, 'm', 'dr_napoli_dehors', 'ESTIMATE: Tano\'s raised terrace along the promenade (a dehors beside the pavilion; the canone rules give no size)', [4, 7]),
  pl_terr_d: C(4, 'm', 'dr_napoli_dehors', 'ESTIMATE: the terrace across the promenade', [3, 5]),
});

const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
// short names for the HUD (the street chip shows them near the place)
export const PLACE_LABELS = {
  ferry_mole: 'Ferry mole', ferry_ramp: 'Ferry ramp', ticket_booths: 'Ticket booths', breakwater: 'Breakwater', old_jetty: 'Molo Vecchio', lee_mole: 'Lee mole',
  cold_stores: 'Cold stores', piazza_marina: 'Piazza Marina', tano_bar: 'Bar Tano', marisa_bar: 'Pasticceria Marisa', nico_hut: "Nico's hire hut",
  workshop: 'Float workshop', abbey: 'San Michele', corricella_wall: 'Corricella parapet', corricella_landing: 'Corricella landing', teresa_house: "Teresa's house",
  marta_balcony: "Signora Marta's balcony", lets: 'The lets', town_hall: 'Municipio', station: 'Carabinieri', aldo_house: "Aldo's lemon garden",
  assunta_house: "Nonna Assunta's", chiaia_beach: 'Chiaia beach', valli_villa: 'Villa on Poggio Chiaia', punta_est_cave: 'Punta Est cave', capo_faro: 'Capo Faro',
  fishmonger: 'Pescheria', sagra_stage: 'Sagra stage', sagra_backstage: 'Backstage', sagra_front: 'Sagra stage', valli_launch: "Valli's launch", bw_steps: 'Breakwater steps',
  marisa_back: "Marisa's back step", tano_terrace: "Tano's terrace", teresa_kitchen: "Teresa's kitchen",
};
export const ROOM_LABELS = { archive: 'The archive', townhall_back: 'Town hall back room', cella3: 'Cella 3', teresa_kitchen: "Teresa's kitchen" };

export function placeStory(isl, buildings, D, surfaceAt) {
  const inB = footprintIndex(buildings), places = {}, rooms = {};
  const surf = (x, z) => { const s = surfaceAt(D, x, z); return s !== null ? s : isl.height(x, z); };
  const carr = (x, z) => { const r = isl.road(x, z); return r ? r.excess : Infinity; };
  const onDisc = (x, z, m = 0) => isl.junctions.some((J) => Math.hypot(J.x - x, J.z - z) < J.r + m);
  const byId = new Map(buildings.map((b) => [b.id, b]));
  const roadPts = (id) => { const r = (isl.roads || []).find((q) => q.id === id); return r ? r.pts.map((p) => (Array.isArray(p) ? p : [p.x, p.z])) : null; };
  const mine = new Set(), item = (t, x, y, z, yaw, extra = {}) => { const o = { t, x: r2(x), y: r2(y), z: r2(z), yaw: r3(yaw), ...extra }; D.items.push(o); mine.add(o); return o; };
  const box = (x, z, hx, hz, yaw) => D.obstacles.push({ x: r2(x), z: r2(z), hx: r2(hx), hz: r2(hz), yaw: r3(yaw) });
  const plant = (t, x, y, z, w, h, d) => D.plants.push({ t, x: r2(x), y: r2(y), z: r2(z), yaw: r2(Math.abs(Math.sin(x * 12.9 + z * 78.2)) * 6.28), w: r2(w), h: r2(h), d: r2(d) });
  // a building's frame: W(u, v) to the world; front (v = d/2) faces (s, c)
  const frame = (b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return { c, s, W: (u, v) => ({ x: b.x + u * c + v * s, z: b.z - u * s + v * c }) }; };
  // the facade's bays as js/render/facades.js lays them (openings at the bay centres; a door where the street meets the floor)
  const bays = (b) => { const L = b.w, n = Math.max(1, Math.floor((L - 0.6) / 2.8)), bw = L / n, out = [];
    for (let k = 0; k < n; k++) { const tc = (k + 0.5) * bw, g = b.hc[3] + (b.hc[2] - b.hc[3]) * tc / L; out.push({ k, n, bw, u: -L / 2 + tc, g, rise: b.floor0 - g }); } return out; };
  // the ground in front of a facade point: clear of buildings and junctions, on land, near the door's level
  const clearIn = (x, z, nx, nz, tx, tz, g, depth, half) => { let ex0 = Infinity;
    for (let e = 0.4; e <= depth + 1e-6; e += 0.6) for (const l of [-half, 0, half]) { const px = x + nx * e + tx * l, pz = z + nz * e + tz * l;
      if (inB(px, pz, 0.15) || isl.natural(px, pz) < 0.3 || onDisc(px, pz) || Math.abs(isl.height(px, pz) - g) > 0.5 + 0.2 * e) return null; if (e < 0.5) ex0 = Math.min(ex0, carr(px, pz)); }
    return { ex0 }; };
  // a door on a building's front: { b, bay, x, z, g, yaw, nx, nz, tx, tz, ex0 } (tx, tz along the facade, +u)
  const doorOf = (b, bay) => { const F = frame(b), p = F.W(bay.u, b.d / 2); return { b, bay, x: p.x, z: p.z, g: bay.g, f0: b.floor0, yaw: b.yaw, nx: F.s, nz: F.c, tx: F.c, tz: -F.s }; };
  function doors(id, { maxD = 40, ok = () => true, depth = 2.6, half = 0.8, minEx = -Infinity, near = null }) {
    const f = near || FEATURES[id], out = [];
    for (const b of buildings) {
      if (b.kind === 'shed' || !(b.open & 1) || !ok(b)) continue;
      if (Math.hypot(b.x - f.x, b.z - f.z) > maxD + Math.hypot(b.w, b.d)) continue;
      for (const bay of bays(b)) { if (bay.rise > 0.45 || bay.rise < -0.05) continue; const d = doorOf(b, bay), dist = Math.hypot(d.x - f.x, d.z - f.z); if (dist > maxD) continue;
        const c = clearIn(d.x, d.z, d.nx, d.nz, d.tx, d.tz, bay.g, depth, half); if (!c || c.ex0 < minEx) continue; out.push({ ...d, ex0: c.ex0, dist }); }
    }
    return out.sort((a, b) => a.dist - b.dist);
  }
  const at = (d, out, along = 0) => ({ x: d.x + d.nx * out + d.tx * along, z: d.z + d.nz * out + d.tz * along });
  const spot = (p, yaw) => ({ x: r2(p.x), y: r2(surf(p.x, p.z)), z: r2(p.z), yaw: r3(yaw) });
  // an item on a facade: anchored 2 cm out at the ground there; f0 (the door's floor) and y1 / fy heights above that
  // ground (y1 given above the floor)
  const facadeItem = (t, d, along, extra) => { const p = at(d, 0.02, along), y = surf(p.x, p.z), o = { ...extra, f0: r2(d.f0 - y) };
    if (o.y1 !== undefined) o.y1 = r2(d.f0 - y + o.y1); if (o.fy !== undefined) o.fy = r2(o.fy - y); return item(t, p.x, y, p.z, d.yaw, o); };
  const put = (id, kind, pos, yaw, stand, extra = {}) => { places[id] = { id, kind, label: PLACE_LABELS[id] || id, zone: FEATURES[id].zone, built: true, ...spot(pos, yaw), yaw: r3(yaw), stand, ...extra }; return places[id]; };

  // ---- clearing what the dressing put where a place now stands (an oriented box; furniture sets go whole) ----
  const RAD = { table: 0.9, chair: 0.3, umbrella: 1.5, lantern: 0.1, bench: 0.9, pot: 0.2, potbig: 0.2, tree: 0.6, bollard: 0.2, bollard30: 0.2, kiosk: 1.5, sign: 0.3 };
  function clearBox(cx, cz, yaw, hx, hz) {
    const c = Math.cos(yaw), s = Math.sin(yaw), inside = (x, z, m) => { const dx = x - cx, dz = z - cz, u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) <= hx + m && Math.abs(v) <= hz + m; };
    const gone = D.items.filter((it) => !mine.has(it) && !it.hut && inside(it.x, it.z, RAD[it.t] ?? 0.3));
    for (const t of gone.filter((it) => it.t === 'table')) for (const it of D.items) if (['chair', 'lantern', 'umbrella'].includes(it.t) && Math.hypot(it.x - t.x, it.z - t.z) < 1.05 && !gone.includes(it) && !mine.has(it)) gone.push(it);
    const near = (x, z, list, r) => list.some((it) => Math.hypot(it.x - x, it.z - z) < r);
    const trees = gone.filter((it) => it.t === 'tree'), pots = gone.filter((it) => it.t === 'pot' || it.t === 'potbig'), benches = gone.filter((it) => it.t === 'bench'), chairs = gone.filter((it) => it.t === 'chair');
    D.items = D.items.filter((it) => !gone.includes(it));
    D.plants = D.plants.filter((p) => !(p.t === 'tree' && near(p.x, p.z, trees, 2.6)) && !(p.t === 'pot' && near(p.x, p.z, pots, 0.3)) && !inside(p.x, p.z, 0.2));
    D.seats = D.seats.filter((st) => !near(st.x, st.z, benches, 1.0) && !near(st.x, st.z, chairs, 0.05) && !inside(st.x, st.z, 0));
    const lampsGone = D.lamps.filter((l) => l.kind === 'promenade' && inside(l.x, l.z, 0.4)); D.lamps = D.lamps.filter((l) => !lampsGone.includes(l));
    D.obstacles = D.obstacles.filter((o) => o.edge || o.boat ? true : !(inside(o.x, o.z, 0) || near(o.x, o.z, gone, 0.06) || near(o.x, o.z, lampsGone, 0.06)));
    const boatsGone = D.boats.filter((bt) => inside(bt.x, bt.z, bt.L / 2 + 1)); D.boats = D.boats.filter((bt) => !boatsGone.includes(bt));
    D.obstacles = D.obstacles.filter((o) => !(o.boat && near(o.x, o.z, boatsGone, 0.06)));
    D.bays = D.bays.filter((b) => !inside(b.x, b.z, b.l / 2)); D.stops = D.stops.filter((b) => !inside(b.x, b.z, b.l / 2));
    D.laundry = D.laundry.filter((l) => !inside(l.a[0], l.a[2], 0.5) && !inside(l.b[0], l.b[2], 0.5));
  }
  // a wall of segments along points [x, z]: items 'pwall' (drawn and collided as boxes) and walkers' obstacles
  function wallRun(pts, h, w, kind) {
    for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.2) continue;
      for (let k = 0, n = Math.ceil(L / 2.2); k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, l = L / n;
        const g = surf(mx, mz), lo = Math.min(surf(x0, z0), surf(x1, z1), g), yaw = Math.atan2(-(z1 - z0), x1 - x0);   // local x along the wall
        item('pwall', mx, g, mz, yaw, { L: r2(l + 0.02), h: r2(h), w: r2(w), base: r2(lo - g - 0.4), kind, col: [[r2(l / 2), r2((h - (lo - g - 0.4)) / 2), r2(w / 2), 0, r2((h + (lo - g - 0.4)) / 2), 0]] });
        box(mx, mz, l / 2 + 0.05, w / 2 + 0.05, yaw); } }
  }

  // ================= Terra Alta =================
  // ---- Teresa's house: a door on a lane with room for her pots (no shop front), and the seamstress's sign ----
  let teresaDoor = null;
  { const d = doors('teresa_house', { maxD: 32, ok: (b) => !b.shops && b.floors >= 2, minEx: 0.45 })[0];
    if (d) { const yaw = d.yaw, b = d.b; teresaDoor = d;
      clearBox(d.x + d.nx * 1.2, d.z + d.nz * 1.2, yaw, 1.6, 1.2);
      facadeItem('pdoor', d, 0, { w: pv('pl_door_w')[0] + 0.15, h: 2.3, style: 'house', b: b.id });
      for (const [o, big] of [[-0.95, true], [0.95, true], [1.4, false]]) { const p = at(d, 0.22, o), [dd, hh] = big ? [pv('pot_sizes')[2], pv('pot_sizes')[3]] : [pv('pot_sizes')[0], pv('pot_sizes')[1]], gy = surf(p.x, p.z);
        item(big ? 'potbig' : 'pot', p.x, gy, p.z, o * 2.1); const gg = dd * 1.3; plant('pot', p.x, gy + hh + gg * 0.32, p.z, gg * 0.55, gg * 0.5, gg * 0.55); }
      facadeItem('psign', d, -0.75, { text: 'SARTORIA', hang: true, y1: 2.75, w: 0.72, bg: '#efe6cf', fg: '#7a2e3a', icon: 'scissors' });
      const st = at(d, 1.3, 0.9);
      put('teresa_house', 'door', at(d, 0.9), yaw, spot(st, yaw), { b: b.id }); } }

  // ---- the float workshop: the widest residential front within reach, the float's double door open on the lane and a
  // street door beside it to the stairs; the archive is on its first floor ----
  let shop = null;
  { const cand = doors('workshop', { maxD: 36, ok: (b) => !b.shops && b.floors >= 3 && b.w >= 9, depth: 2.4, half: 1.2 });
    const best = new Map(); for (const d of cand) { const s = d.dist - 1.5 * d.b.w; if (!best.has(d.b.id) || best.get(d.b.id).s > s) best.set(d.b.id, { s, d }); }
    let pick = null; for (const { s, d } of best.values()) { const bb = cand.filter((q) => q.b === d.b); const mid = bb.slice().sort((p, q) => Math.abs(p.bay.u) - Math.abs(q.bay.u) || p.dist - q.dist)[0], side = bb.filter((q) => Math.abs(q.bay.k - mid.bay.k) === 1).sort((p, q) => p.dist - q.dist)[0];
      if (mid && side && (!pick || s < pick.s)) pick = { s, wide: mid, door: side }; }
    if (pick) { const { wide, door } = pick, b = wide.b, yaw = b.yaw; shop = { b, wide, door };
      clearBox(wide.x + wide.nx * 1.2, wide.z + wide.nz * 1.2, yaw, b.w / 2, 1.3);
      const W = pv('pl_float_door');
      facadeItem('pportal', wide, 0, { w: W, h: 3.1, col: [[0.2, 1.7, 0.36, -(W / 2 + 0.2), 1.7, 0.36], [0.2, 1.7, 0.36, W / 2 + 0.2, 1.7, 0.36]] });
      facadeItem('pdoor', door, 0, { w: pv('pl_door_w')[0] + 0.1, h: 2.25, style: 'stair', b: b.id });
      const st = at(wide, 1.6, (door.bay.u - wide.bay.u) > 0 ? -1.8 : 1.8);
      put('workshop', 'workshop', at(door, 0.9), yaw, spot(st, yaw), { b: b.id }); } }

  // ---- Signora Marta's balcony: on the house across the lane from the workshop's door, at the first floor ----
  // (the house whose front faces the workshop's across the lane, the bay nearest the line out of the float's door)
  if (shop) { const P = shop.wide; let hit = null;
    for (const o of buildings) { if (o === shop.b || o.kind === 'shed' || !(o.open & 1) || o.floors < 2) continue; const F = frame(o); if (F.s * P.nx + F.c * P.nz > -0.8) continue;
      for (const bay of bays(o)) { const d = doorOf(o, bay), along = (d.x - P.x) * P.nx + (d.z - P.z) * P.nz, side = Math.abs((d.x - P.x) * P.tx + (d.z - P.z) * P.tz);
        if (along < 3 || along > 11 || side > 7) continue; if (!hit || side + along * 0.3 < hit.score) hit = { o, bay, score: side + along * 0.3 }; } }
    if (hit) { const o = hit.o, bay = hit.bay, d = doorOf(o, bay), yaw = o.yaw, fy = o.floor0 + o.gh;
      facadeItem('pbalc', d, 0, { fy, w: 2.1, dp: 0.95, rail: pv('pl_parapet') });
      const below = at(d, 1.7), st = at(d, 0.5);
      put('marta_balcony', 'balcony', below, yaw, { x: r2(st.x), y: r2(fy + 0.14), z: r2(st.z), yaw: r3(yaw) }, { b: o.id }); } }

  // ---- San Michele: a plain church front (a cross, no name) built against the house side near the bible's point with the
  // most open ground before it (a square: no buildings for 10 m and more, no street within 4 m), with its steps down to the
  // square (DM 236 risers and treads) ----
  { const f = FEATURES.abbey; let best = null;
    for (const b of buildings) { if (b.kind === 'shed' || Math.hypot(b.x - f.x, b.z - f.z) > 30) continue; const F = frame(b);
      for (const [bit, nu, nv, len, dep] of [[1, 0, 1, b.w, b.d], [2, 1, 0, b.d, b.w], [4, 0, -1, b.w, b.d], [8, -1, 0, b.d, b.w]]) {
        if (!(b.open & bit) || len < 6) continue; const cx = b.x + (nu * dep / 2) * F.c + (nv * dep / 2) * F.s, cz = b.z - (nu * dep / 2) * F.s + (nv * dep / 2) * F.c, nx = nu * F.c + nv * F.s, nz = -nu * F.s + nv * F.c;
        const dist = Math.hypot(f.x - cx, f.z - cz); if (dist > 20) continue;
        let depth = 0, road = false; for (let e = 0.5; e <= 20 && !road; e += 0.5) { let ok = true; for (let l = -len * 0.4; l <= len * 0.4 + 1e-6; l += len * 0.2) { const px = cx + nx * e - nz * l, pz = cz + nz * e + nx * l; if (inB(px, pz, 0.3) || isl.natural(px, pz) < 0.5) ok = false; if (e < 4 && carr(px, pz) < 0.3) road = true; } if (!ok) break; depth = e; }
        const score = depth - dist / 4; if (!road && depth >= 10 && (!best || score > best.score)) best = { b, cx, cz, nx, nz, len, dist, score, yaw: Math.atan2(nx, nz) }; } }
    if (best) { const { b, cx, cz, nx, nz, len, yaw } = best, tx = nz, tz = -nx, W = Math.min(12, Math.max(8.5, len + 1.2)), dp = 1.0;
      clearBox(cx + nx * 3, cz + nz * 3, yaw, W / 2 + 0.5, 3.2);
      // the steps: three risers of the 2a + p rule up to a landing at the portal
      const [bl0, bl1] = pv('stair_blondel'), riser = 0.16, tread = r2((bl0 + bl1) / 2 - 2 * riser), Wst = 3.2, land = 0.9, Ls = 3 * tread + land;
      const face = { x: cx + nx * (dp + 0.05), z: cz + nz * (dp + 0.05) }, a = { x: face.x + nx * Ls, z: face.z + nz * Ls };
      let ya = -Infinity, lo = Infinity; for (let s = 0; s <= Ls + 1e-6; s += 0.25) for (let l = -Wst / 2; l <= Wst / 2 + 1e-6; l += Wst / 4) { const h = isl.height(a.x - nx * s + tx * l, a.z - nz * s + tz * l); if (s <= tread) ya = Math.max(ya, h); lo = Math.min(lo, h); }
      for (let s = 0; s <= Ls; s += 0.25) for (let l = -Wst / 2; l <= Wst / 2 + 1e-6; l += Wst / 4) { const k = Math.min(3, Math.floor(s / tread)); ya = Math.max(ya, isl.height(a.x - nx * s + tx * l, a.z - nz * s + tz * l) - k * riser); }
      const treads = [0, 1, 2].map((k) => [r2(k * tread), r2((k + 1) * tread), r3(ya + k * riser), r2(lo - 0.35)]); treads.push([r2(3 * tread), r2(Ls), r3(ya + 3 * riser), r2(lo - 0.35)]);
      D.steps.push({ a: { x: r2(a.x), y: r3(ya), z: r2(a.z) }, b: { x: r2(face.x), y: r3(ya + 3 * riser), z: r2(face.z) }, W: Wst, riser, tread, treads });
      D.paths.push({ kind: 'steps', width: Wst, pts: treads.map(([s0, s1, y]) => ({ x: r2(a.x - nx * (s0 + s1) / 2), y, z: r2(a.z - nz * (s0 + s1) / 2) })) });
      const g = isl.height(cx + nx * 0.06, cz + nz * 0.06), base = Math.min(lo, ...[-W / 2, 0, W / 2].map((l) => isl.height(cx + nx * 0.5 + tx * l, cz + nz * 0.5 + tz * l)));
      const Hf = Math.max(11, b.height - g + 0.6);
      item('pchurch', cx + nx * 0.06, g, cz + nz * 0.06, yaw, { W: r2(W), H: r2(Hf), dp, base: r2(base - g - 0.4), door: r2(ya + 3 * riser - g), col: [[r2(W / 2), r2((Hf - (base - g - 0.4)) / 2), r2(dp / 2), 0, r2((Hf + (base - g - 0.4)) / 2), r2(dp / 2)]] });
      box(cx + nx * (dp / 2 + 0.05), cz + nz * (dp / 2 + 0.05), W / 2, dp / 2 + 0.05, yaw);
      const sq = { x: a.x + nx * 2.6, z: a.z + nz * 2.6 }, st = { x: sq.x + tx * 1.4, z: sq.z + tz * 1.4 };
      put('abbey', 'church', sq, yaw, spot(st, yaw + Math.PI), { b: b.id }); } }

  // ---- the parapet over Corricella: along the plateau's edge either side of the cliff stair's head ----
  { const f = FEATURES.corricella_wall, route = D.steps.filter((s) => s.route === 1);
    let head = null; for (const s of route) for (const e of [s.a, s.b]) if (!head || e.y > head.y) head = e;
    if (head && Math.hypot(head.x - f.x, head.z - f.z) < 40) {
      const ox = head.x - f.x, oz = head.z - f.z, ol = Math.hypot(ox, oz) || 1, ux = ox / ol, uz = oz / ol, px = -uz, pz = ux;   // out toward the edge, and along it
      const edge = [];
      for (let l = -16; l <= 16; l += 1) { const bx = head.x - ux * 10 + px * l, bz = head.z - uz * 10 + pz * l; let prev = isl.height(bx, bz), found = null;
        for (let t = 0.5; t < 24; t += 0.5) { const x = bx + ux * t, z = bz + uz * t, h = isl.height(x, z); if (inB(x, z, 0.4)) break; if (prev - h > 0.35) { found = { x: x - ux * 0.8, z: z - uz * 0.8, l }; break; } prev = h; }
        if (found && carr(found.x, found.z) > 0.6 && !inB(found.x, found.z, 0.5)) edge.push(found); }
      // keep the run nearest the head (consecutive offsets), with a gap where the stair goes down
      const segD = (s, x, z) => { const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - s.a.x) * dx + (z - s.a.z) * dz) / L2)); return Math.hypot(x - s.a.x - dx * t, z - s.a.z - dz * t); };
      const nearHead = (p) => route.some((s) => segD(s, p.x, p.z) < s.W / 2 + 1.0), runs = [[]];
      for (let i = 0; i < edge.length; i++) { const p = edge[i], q = edge[i - 1]; if (nearHead(p) || (q && (Math.abs(p.l - q.l) > 1.01 || Math.hypot(p.x - q.x, p.z - q.z) > 2.6))) { if (runs[runs.length - 1].length) runs.push([]); if (nearHead(p)) continue; } runs[runs.length - 1].push(p); }
      const keep = runs.filter((r) => r.length >= 3 && r.some((p) => Math.hypot(p.x - head.x, p.z - head.z) < 12));
      for (const r of keep) { for (let pass = 0; pass < 2; pass++) for (let i = 1; i < r.length - 1; i++) { r[i].x = (r[i - 1].x + 2 * r[i].x + r[i + 1].x) / 4; r[i].z = (r[i - 1].z + 2 * r[i].z + r[i + 1].z) / 4; }
        clearBox((r[0].x + r[r.length - 1].x) / 2, (r[0].z + r[r.length - 1].z) / 2, Math.atan2(px, pz), 0.8, Math.hypot(r[0].x - r[r.length - 1].x, r[0].z - r[r.length - 1].z) / 2 + 0.5);
        wallRun(r.map((p) => [p.x, p.z]), pv('pl_parapet'), 0.45, 'parapet'); }
      const longest = keep.reduce((a, r) => (r.length > a.length ? r : a), keep[0] || []);
      if (longest.length) { const m = longest[Math.floor(longest.length / 2)], pos = { x: m.x - ux * 1.6, z: m.z - uz * 1.6 }, yaw = Math.atan2(ux, uz);
        put('corricella_wall', 'parapet', pos, yaw, spot({ x: m.x - ux * 1.1, z: m.z - uz * 1.1 }, yaw)); } } }

  // ================= Marina Grande =================
  // the promenade at a point: the nearest row, the kerb point, across (u, toward the water) and along (t) it, the
  // distance e from the kerb and the width E
  const R = D.prom.rows, NC = D.prom.cols;
  const promAt = (x, z) => { let bi = 0, bd = Infinity; for (let i = 0; i < R.length; i++) { const r = R[i], mx = (r[0] + r[NC * 3 - 3]) / 2, mz = (r[2] + r[NC * 3 - 1]) / 2, dd = (x - mx) ** 2 + (z - mz) ** 2; if (dd < bd) { bd = dd; bi = i; } }
    const r = R[bi], kx = r[0], kz = r[2], E = Math.hypot(r[NC * 3 - 3] - kx, r[NC * 3 - 1] - kz), ux = (r[NC * 3 - 3] - kx) / E, uz = (r[NC * 3 - 1] - kz) / E, ra = R[Math.max(0, bi - 1)], rb = R[Math.min(R.length - 1, bi + 1)], tl = Math.hypot(rb[0] - ra[0], rb[2] - ra[2]) || 1;
    return { i: bi, kx, kz, ux, uz, tx: (rb[0] - ra[0]) / tl, tz: (rb[2] - ra[2]) / tl, E, e: (x - kx) * ux + (z - kz) * uz }; };
  const promPt = (p, e, along) => ({ x: p.kx + p.ux * e + p.tx * along, z: p.kz + p.uz * e + p.tz * along });
  const WALK = 10.0;   // metres from the kerb: past the parking bays (1.6 + 5.0) and the walk's lamps
  // ---- the two bars: a pavilion on the promenade's walk with its counter, awning, name board and tables ----
  const bar = (id, name, theme) => {
    const f = FEATURES[id], p0 = promAt(f.x, f.z), Wb = pv('pl_bar_w'), Db = 3.0;
    const e = Math.max(WALK + Db / 2 + 3.2, Math.min(p0.e, p0.E - 4.6 - Db / 2));   // tables on the walk side, a free strip on the water side
    if (p0.E < WALK + Db + 7.5) return;
    const c = promPt(p0, e, 0), yaw = Math.atan2(-p0.ux, -p0.uz);   // the counter faces the kerb (local +z toward it)
    clearBox(c.x - p0.ux * 1.4, c.z - p0.uz * 1.4, yaw, Wb / 2 + 2.4, Db / 2 + 3.4);
    const y = surf(c.x, c.z); item('pbar', c.x, y, c.z, yaw, { w: Wb, d: Db, name, theme, col: [[r2(Wb / 2), 1.3, r2(Db / 2), 0, 1.3, 0]] }); box(c.x, c.z, Wb / 2 + 0.1, Db / 2 + 0.1, yaw);
    // tables in front of the counter (between the walk and the pavilion) and one at each end
    const [, , , chSeat] = pv('chair_size'), sets = [[-1.4, 2.6], [1.4, 2.6], [-Wb / 2 - 1.3, 0.2], [Wb / 2 + 1.3, 0.2]];
    for (const [al, out] of sets) { const q = { x: c.x - p0.ux * (Db / 2 + out) + p0.tx * al, z: c.z - p0.uz * (Db / 2 + out) + p0.tz * al }, ty = surf(q.x, q.z);
      item('table', q.x, ty, q.z, yaw); item('lantern', q.x, ty + pv('table_size')[0], q.z, 0); D.obstacles.push({ x: r2(q.x), z: r2(q.z), r: 0.75 });
      for (let k = 0; k < 2; k++) { const a = yaw + Math.PI / 2 + k * Math.PI, cx = q.x + Math.sin(a) * 0.62, cz = q.z + Math.cos(a) * 0.62, face = a + Math.PI, cy = surf(cx, cz); item('chair', cx, cy, cz, face); D.seats.push({ x: r2(cx), y: r2(cy + chSeat), z: r2(cz), yaw: r3(face), kind: 'cafe' }); } }
    const pos = promPt(p0, e - Db / 2 - 1.1, -Wb / 2 + 0.9), st = promPt(p0, e - Db / 2 - 0.7, 0.4);
    put(id, 'bar', pos, yaw, spot(st, yaw));
  };
  bar('marisa_bar', 'PASTICCERIA MARISA', 'marisa');
  bar('tano_bar', 'BAR TANO', 'tano');

  // ---- the cold stores: a long shed of four cells on the quay, doors to the walk numbered CELLA 1-4, and a slip from
  // the quay edge into the water behind Cella 3 ----
  { const f = FEATURES.cold_stores, cw = pv('pl_cell_w'), cd = pv('pl_cell_d'), n = 4, L = n * cw + 0.4, Dd = cd + 0.4, strip = 2.4;
    let p0 = promAt(f.x, f.z); const i0 = p0.i;
    for (let k = 1; k < 120 && p0.E < WALK + Dd + strip + 0.5; k++) { const q = R[Math.max(0, Math.min(R.length - 1, i0 + (k % 2 ? (k + 1) / 2 : -k / 2)))]; p0 = promAt((q[0] + q[NC * 3 - 3]) / 2, (q[2] + q[NC * 3 - 1]) / 2); }
    const e = p0.E - strip - Dd / 2, c = promPt(p0, e, 0), yaw = Math.atan2(-p0.ux, -p0.uz), y = surf(c.x, c.z);   // the doors face the kerb (local +z)
    clearBox(c.x, c.z, yaw, L / 2 + 1.0, Dd / 2 + strip + 0.3);
    item('pstore', c.x, y, c.z, yaw, { L: r2(L), d: r2(Dd), h: 3.4, n, cw, slip: 2, col: [[r2(L / 2), 1.9, r2(Dd / 2), 0, 1.9, 0]] }); box(c.x, c.z, L / 2 + 0.1, Dd / 2 + 0.1, yaw);
    // local x runs along the shed (cell k at x = -L/2 + 0.2 + (k + 0.5) cw); world +x along is (cos yaw, -sin yaw)
    const ax = Math.cos(yaw), az = -Math.sin(yaw), cellX = (k) => -L / 2 + 0.2 + (k + 0.5) * cw, three = cellX(2);
    const doorP = { x: c.x + ax * three + Math.sin(yaw) * Dd / 2, z: c.z + az * three + Math.cos(yaw) * Dd / 2 }, nx = Math.sin(yaw), nz = Math.cos(yaw);
    // the slip: from the quay edge behind Cella 3 down into the water
    const back = { x: c.x + ax * three - nx * Dd / 2, z: c.z + az * three - nz * Dd / 2 }, edge = promAt(back.x, back.z), ex = edge.kx + edge.ux * edge.E, ez = edge.kz + edge.uz * edge.E;
    const sg = pv('pl_slip_grade'), crest = pv('quay_crest'), sl = (crest + 1.2) / sg, ux2 = -nx, uz2 = -nz, eo = (ex - back.x) * ux2 + (ez - back.z) * uz2, root = { x: back.x + ux2 * (eo - 0.6), z: back.z + uz2 * (eo - 0.6) };
    clearBox(root.x + ux2 * sl / 2, root.z + uz2 * sl / 2, Math.atan2(ux2, uz2), 3.6, sl / 2 + 1.5);
    D.decks.push({ kind: 'slip', x: r2(root.x), z: r2(root.z), ux: r3(ux2), uz: r3(uz2), L: r2(sl + 0.6), W: 4, y: r2(crest - (sl + 0.6) * sg + 0.03), y0: r2(crest + 0.03) });
    const ent = { x: r2(doorP.x), y: r2(y), z: r2(doorP.z), yaw: r3(yaw), w: 1.3, room: 'cella3', out: spot({ x: doorP.x + nx * 1.0, z: doorP.z + nz * 1.0 }, yaw) };
    const hatchP = { x: back.x, z: back.z }, hatch = { x: r2(hatchP.x), y: r2(y), z: r2(hatchP.z), yaw: r3(yaw + Math.PI), w: 1.0, room: 'cella3', hatch: true, out: spot({ x: hatchP.x - nx * 1.0 + ax * 1.6, z: hatchP.z - nz * 1.0 + az * 1.6 }, yaw + Math.PI) };
    const st = { x: doorP.x + nx * 1.6 + ax * 1.6, z: doorP.z + nz * 1.6 + az * 1.6 };
    put('cold_stores', 'store', { x: doorP.x + nx * 1.0, z: doorP.z + nz * 1.0 }, yaw, spot(st, yaw), { entries: [ent, hatch] });
    rooms.cella3 = { id: 'cella3', place: 'cold_stores', label: ROOM_LABELS.cella3, x: r2(c.x + ax * three), y: r2(y + 0.15), z: r2(c.z + az * three), yaw: r3(yaw), w: r2(cw - 0.3), d: r2(cd - 0.1), h: r2(pv('pl_room_h')[1] + 0.2), b: null,
      doors: [{ x: 0, z: r2((cd - 0.1) / 2), w: 1.3, entry: 0 }, { x: 0, z: r2(-(cd - 0.1) / 2), w: 1.0, entry: 1, hatch: true }], win: [], kit: kitCella(cw - 0.3, cd - 0.1, pv('pl_room_h')[1] + 0.2) };
    // ---- the quay fishmonger (m06: the market mussels): a stall on the walk beside the shed, its counter of ice under a
    // striped awning, crates stacked by it; on the first side with clear ground (no other place, the shed's doors kept free) ----
    const Ws = pv('pl_stall_w'), Ds = pv('pl_stall_d');
    for (const al of [L / 2 + 5, -(L / 2 + 5), L / 2 + 9, -(L / 2 + 9)]) {
      const q = { x: c.x + ax * al + nx * (Dd / 2 - 0.4), z: c.z + az * al + nz * (Dd / 2 - 0.4) }, pq = promAt(q.x, q.z);
      if (pq.E < WALK + 4 || inB(q.x, q.z, 1.5) || surfaceAt(D, q.x, q.z) === null) continue;
      const sy = surf(q.x, q.z); clearBox(q.x + nx * 0.8, q.z + nz * 0.8, yaw, Ws / 2 + 1.2, Ds / 2 + 1.4);
      item('pstall', q.x, sy, q.z, yaw, { w: Ws, d: Ds, name: 'PESCHERIA', col: [[r2(Ws / 2), 0.45, r2(Ds / 2), 0, 0.45, 0]] }); box(q.x, q.z, Ws / 2 + 0.1, Ds / 2 + 0.1, yaw);
      const sp = { x: q.x + nx * (Ds / 2 + 1.1), z: q.z + nz * (Ds / 2 + 1.1) }, st = { x: q.x + nx * (Ds / 2 + 0.3) + ax * 0.6, z: q.z + nz * (Ds / 2 + 0.3) + az * 0.6 };
      places.fishmonger = { id: 'fishmonger', kind: 'stall', label: PLACE_LABELS.fishmonger, zone: FEATURES.cold_stores.zone, built: true, ...spot(sp, yaw), stand: spot(st, yaw) };
      break;
    } }

  // Nico's hire hut (the dressing's own, D.hire): in front of its counter
  if (D.hire) { const h = D.hire.hut, nx = Math.sin(h.yaw), nz = Math.cos(h.yaw), k = pv('kiosk_side') / 2;
    put('nico_hut', 'hut', { x: h.x + nx * (k + 1.6), z: h.z + nz * (k + 1.6) }, h.yaw, spot({ x: h.x + nx * (k + 0.9), z: h.z + nz * (k + 0.9) }, h.yaw + Math.PI)); }

  // ================= Centro and Via Roma =================
  // ---- the town hall: the widest civic front (no shops, three floors) near the bible's point: a stone portal, the
  // Municipio board, a flag on a pole; the technical office's back room behind it ----
  { const cand = doors('town_hall', { maxD: 36, ok: (b) => !b.shops && b.floors >= 3 && b.w >= 9.5, depth: 1.6, half: 0.9 });
    const byB = new Map(); for (const d of cand) { if (!byB.has(d.b.id)) byB.set(d.b.id, []); byB.get(d.b.id).push(d); }
    let pick = null; for (const list of byB.values()) { const d = list.slice().sort((p, q) => Math.abs(p.bay.u) - Math.abs(q.bay.u) || p.dist - q.dist)[0], r = isl.road(d.x + d.nx * 2.5, d.z + d.nz * 2.5);
      if (!r || r.excess > 1.0) continue;   // on a street, not an alley
      const s = d.dist - d.b.w - (r.road.lane ? 0 : 6); if (!pick || s < pick.s) pick = { s, d }; }
    if (pick) { const d = pick.d, b = d.b, yaw = d.yaw;
      clearBox(d.x + d.nx * 0.8, d.z + d.nz * 0.8, yaw, 2.0, 0.8);
      facadeItem('pdoor', d, 0, { w: 1.5, h: 2.6, style: 'civic', b: b.id });
      facadeItem('psign', d, 0, { text: 'MUNICIPIO', hang: false, y1: 3.12, z0: 0.5, w: 1.7, bg: '#e9e1cf', fg: '#2a2f36' });
      facadeItem('pflag', d, 1.55, { y1: b.gh + 0.35 });
      const ent = { x: r2(d.x), y: r2(d.g), z: r2(d.z), yaw: r3(yaw), w: 1.5, room: 'townhall_back', out: spot(at(d, 1.0), yaw) };
      put('town_hall', 'door', at(d, 1.0), yaw, spot(at(d, 1.1, 1.5), yaw), { b: b.id, entries: [ent] });
      // the back room: at the back of the ground floor, behind the portal
      const rw = Math.min(5.6, b.w - 1.2), rd = Math.min(4.4, b.d * 0.5), F = frame(b), u0 = Math.max(-b.w / 2 + 0.35 + rw / 2, Math.min(b.w / 2 - 0.35 - rw / 2, d.bay.u)), v0 = -b.d / 2 + 0.35 + rd / 2, ctr = F.W(u0, v0), h = pv('pl_room_h')[0];
      const backWin = (b.open & 4) ? [{ wall: 's', at: r2(rw * 0.2), w: 1.1, y0: 1.0, y1: 2.35 }] : [];
      rooms.townhall_back = { id: 'townhall_back', place: 'town_hall', label: ROOM_LABELS.townhall_back, x: r2(ctr.x), y: r2(b.floor0), z: r2(ctr.z), yaw: r3(yaw), w: r2(rw), d: r2(rd), h, b: b.id,
        doors: [{ x: r2(Math.max(-rw / 2 + 0.7, Math.min(rw / 2 - 0.7, d.bay.u - u0))), z: r2(rd / 2), w: 0.9, entry: 0 }], win: backWin, kit: kitBackRoom(rw, rd, h, !!backWin.length) }; } }

  // ---- Aldo's house and walled lemon garden: a house on Via Roma with open ground at one side; the garden walled
  // round with an iron gate onto the street, lemons on the PGI grid ----
  { let d = null, best = null; const seen = new Set();
    for (const c of doors('aldo_house', { maxD: 32, ok: (b) => !b.shops && b.floors >= 2, depth: 1.2, half: 0.6 })) {
      if (seen.has(c.b.id) || best) continue; seen.add(c.b.id); const b = c.b, F = frame(b); if (carr(c.x + c.nx * 2.5, c.z + c.nz * 2.5) > 1.0) continue;   // the gate opens onto a street
      for (const sd of [-1, 1]) { let G = 0;
        for (let g = 4; g <= 12; g += 0.5) { let ok = true; const lo = [];
          for (let u = 0.3; u <= g + 1e-6 && ok; u += 0.5) for (let v = -b.d / 2; v <= b.d / 2 + 1e-6 && ok; v += 0.5) { const p = F.W(sd * (b.w / 2 + u), v); if ((inB(p.x, p.z, 0.35) && !(Math.abs(u) < 0.36)) || carr(p.x, p.z) < 0.35 || onDisc(p.x, p.z, 0.3) || isl.natural(p.x, p.z) < 0.5) ok = false; lo.push(isl.height(p.x, p.z)); }
          if (!ok || Math.max(...lo) - Math.min(...lo) > 1.6) break; G = g; }
        if (G >= 6 && (!best || G > best.G)) { best = { sd, G }; d = c; } } }
    if (d) { const b = d.b, F = frame(b);
      if (best) { const { sd, G } = best, Gw = Math.min(G, 9), hw = pv('pl_garden_wall'), u0 = sd * b.w / 2, u1 = sd * (b.w / 2 + Gw), vF = b.d / 2 - 0.1, vB = -b.d / 2 + 0.2;
        const P = (u, v) => { const p = F.W(u, v); return [p.x, p.z]; }, gu = (u0 + u1) / 2, gate = 1.4;
        clearBox(F.W(gu, 0).x, F.W(gu, 0).z, b.yaw, Gw / 2 + 0.6, b.d / 2 + 0.6);
        wallRun([P(u0 + sd * 0.25, vF), P(gu - sd * gate / 2, vF)], hw * 0.82, 0.4, 'garden');
        wallRun([P(gu + sd * gate / 2, vF), P(u1, vF), P(u1, vB), P(u0 + sd * 0.25, vB)], hw, 0.4, 'garden');
        const gp = F.W(gu, vF + 0.25), gyaw = b.yaw; item('pgate', gp.x, surf(gp.x, gp.z), gp.z, gyaw, { w: gate, h: r2(hw * 0.82 + 0.25) });
        // lemons on the grid, a table with two chairs by the house wall
        const sp = pv('pl_lemon_grid'), nu = Math.max(1, Math.floor((Gw - 1.2) / sp) + 1), nv = Math.max(1, Math.floor((b.d - 2.4) / sp) + 1);
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { if (i === 0 && j === nv - 1) continue;   // the table's corner
          const u = u0 + sd * (Gw / 2 + (i - (nu - 1) / 2) * sp), v = (j - (nv - 1) / 2) * sp - 0.3, p = F.W(u, v), y = surf(p.x, p.z), h = pv('pl_lemon_h') * (0.9 + 0.2 * Math.abs(Math.sin(i * 3.1 + j * 1.7)));
          item('plemon', p.x, y, p.z, (i * 1.3 + j * 2.1) % 6.28, { h: r2(h) }); D.obstacles.push({ x: r2(p.x), z: r2(p.z), r: 0.3 });
          for (let k = 0; k < 4; k++) { const a = k * 1.7 + i + j, dd = k ? 0.45 : 0; plant('lemon', p.x + Math.cos(a) * dd, y + h * 0.68 + (k ? -0.1 : 0.12), p.z + Math.sin(a) * dd, 0.85, 0.7, 0.85); } }
        const tp = F.W(u0 + sd * 1.3, vF - 2.2), ty = surf(tp.x, tp.z), [, , , chSeat] = pv('chair_size');
        item('table', tp.x, ty, tp.z, b.yaw); D.obstacles.push({ x: r2(tp.x), z: r2(tp.z), r: 0.7 });
        for (const k of [0, 1]) { const a = b.yaw + k * Math.PI, cx = tp.x + Math.sin(a) * 0.62, cz = tp.z + Math.cos(a) * 0.62, face = a + Math.PI, cy = surf(cx, cz); item('chair', cx, cy, cz, face); D.seats.push({ x: r2(cx), y: r2(cy + chSeat), z: r2(cz), yaw: r3(face), kind: 'cafe' }); }
        const out = F.W(gu, b.d / 2 + 0.55), inside = F.W(gu - sd * 0.6, vF - 2.6);
        put('aldo_house', 'garden', { x: out.x, z: out.z }, b.yaw, spot(inside, b.yaw + Math.PI), { b: b.id, gate: { x: r2(gp.x), z: r2(gp.z), w: gate }, garden: { u0: r2(u0), u1: r2(u1), vF: r2(vF), vB: r2(vB) } }); } } }

  // ---- the archive above the workshop: on the palazzo's first floor, against the front wall, its window onto the lane ----
  if (shop && places.workshop) { const { b, wide, door } = shop, F = frame(b), rw = Math.min(6.4, b.w - 1.0), rd = Math.min(4.6, b.d - 1.2), h = pv('pl_room_h')[0];
    const u0 = Math.max(-b.w / 2 + 0.35 + rw / 2, Math.min(b.w / 2 - 0.35 - rw / 2, (wide.bay.u + door.bay.u) / 2)), v0 = b.d / 2 - 0.35 - rd / 2, ctr = F.W(u0, v0), fy = b.floor0 + b.gh;
    const winBay = bays(b).filter((q) => Math.abs(q.u - u0) < rw / 2 - 0.8).sort((p, q) => Math.abs(p.u - wide.bay.u) - Math.abs(q.u - wide.bay.u))[0], wu = winBay ? winBay.u - u0 : 0;
    const mk = (d) => ({ x: r2(d.x), y: r2(d.g), z: r2(d.z), yaw: r3(d.yaw), w: d === wide ? pv('pl_float_door') : 1.0, room: 'archive', out: spot(at(d, 1.0), d.yaw) });
    places.workshop.entries = [mk(door), mk(wide)];
    rooms.archive = { id: 'archive', place: 'workshop', label: ROOM_LABELS.archive, x: r2(ctr.x), y: r2(fy), z: r2(ctr.z), yaw: r3(b.yaw), w: r2(rw), d: r2(rd), h, b: b.id,
      doors: [{ x: r2(Math.max(-rw / 2 + 0.7, Math.min(rw / 2 - 0.7, door.bay.u - u0))), z: r2(-rd / 2), w: 0.9, entry: 0 }], win: [{ wall: 'n', at: r2(wu), w: 1.1, y0: 0.95, y1: 2.4 }], kit: kitArchive(rw, rd, h, wu, door.bay.u - u0) }; }

  // ================= missions 5 and 6 =================
  const usedB = new Set(Object.values(places).map((p) => p.b).filter((v) => v !== undefined));
  // ---- the four lets in the lanes west of the abbey (m05): a house door each, a new key safe beside it and the agency's
  // card plate under it; on different houses, pl_let_gap apart; the lane spot under the nearest laundry line is where
  // Bebè waits (the place's stand), and a communal bin by the let nearest Teresa's house is where m05's search marks ----
  { const all = doors('lets', { maxD: 40, ok: (b) => !b.shops && b.floors >= 2 && !usedB.has(b.id), depth: 1.8, half: 0.6 }), lets = [];
    // on a lane: another house's wall across from the door within a few metres (else the town's edge, facing the fields)
    const lane = (d) => { for (let e = 2.5; e <= 8; e += 0.5) if (inB(d.x + d.nx * e, d.z + d.nz * e, 0)) return true; return false; };
    const cand = all.filter(lane).length >= pv('pl_lets') ? all.filter(lane) : all;
    for (const d of cand) { if (lets.length >= pv('pl_lets')) break; if (lets.some((q) => q.b === d.b || Math.hypot(q.x - d.x, q.z - d.z) < pv('pl_let_gap'))) continue; lets.push(d); }
    if (lets.length) {
      for (const d of lets) { usedB.add(d.b.id); clearBox(d.x + d.nx * 0.8, d.z + d.nz * 0.8, d.yaw, 1.3, 0.8);
        facadeItem('pdoor', d, 0, { w: pv('pl_door_w')[0] + 0.1, h: 2.2, style: 'house', b: d.b.id });
        facadeItem('pkeysafe', d, 0.78, { y1: 1.35, text: 'CASA VESSARA', sub: 'HOLIDAYS' }); }
      // Bebè's lane: the let whose front is nearest a laundry line (the dressing's lines), else the first
      const lineD = (d) => { const p = at(d, 1.6); let m = Infinity; for (const l of D.laundry) m = Math.min(m, Math.hypot((l.a[0] + l.b[0]) / 2 - p.x, (l.a[2] + l.b[2]) / 2 - p.z)); return m; };
      const fightAt = lets.slice().sort((p, q) => lineD(p) - lineD(q))[0], T = places.teresa_house || FEATURES.teresa_house;
      // the bin: against a house wall a little way along toward Teresa's (beside a door, on clear ground)
      const st = at(fightAt, 1.6), tl = Math.hypot(T.x - st.x, T.z - st.z) || 1, ref = { x: st.x + (T.x - st.x) / tl * 30, z: st.z + (T.z - st.z) / tl * 30 };
      let bin = null;
      for (const binD of doors('lets', { maxD: 16, near: ref, ok: (b) => !usedB.has(b.id), depth: 1.4, half: 0.6 })) {
        for (const al of [-1.4, 1.45, -1.85, 1.9]) { const p = at(binD, 0.42, al); if (inB(p.x, p.z, 0.32) || isl.natural(p.x, p.z) < 0.3 || Math.abs(isl.height(p.x, p.z) - binD.g) > 0.5) continue;
          const it = item('pbin', p.x, surf(p.x, p.z), p.z, binD.yaw, { col: [[0.36, 0.55, 0.3, 0, 0.55, 0]] }); box(p.x, p.z, 0.4, 0.34, binD.yaw);
          const u = at(binD, 1.15, al); bin = { x: it.x, y: it.y, z: it.z, yaw: it.yaw, use: spot(u, binD.yaw + Math.PI) }; break; }
        if (bin) break; }
      put('lets', 'door', at(lets[0], 0.9), lets[0].yaw, spot(st, fightAt.yaw), { b: lets[0].b.id, lets: lets.map((d) => spot(at(d, 0.9), d.yaw)), bin }); } }

  // ---- Nonna Assunta's house at Chiaia (m06): a door on the house near the bible's point whose front looks most toward
  // the beach, and the window over the door with its little balcony (the beach scene is under it) ----
  { const f = FEATURES.assunta_house, bch = FEATURES.chiaia_beach, bl = Math.hypot(bch.x - f.x, bch.z - f.z) || 1, bx = (bch.x - f.x) / bl, bz = (bch.z - f.z) / bl;
    const cand = doors('assunta_house', { maxD: 36, ok: (b) => !b.shops && b.floors >= 2 && !usedB.has(b.id), depth: 1.6, half: 0.6 }).map((d) => ({ d, s: d.dist - 14 * (d.nx * bx + d.nz * bz) })).sort((p, q) => p.s - q.s);
    if (cand.length) { const d = cand[0].d, b = d.b; usedB.add(b.id);
      clearBox(d.x + d.nx * 0.8, d.z + d.nz * 0.8, d.yaw, 1.4, 0.8);
      facadeItem('pdoor', d, 0, { w: pv('pl_door_w')[0] + 0.1, h: 2.2, style: 'house', b: b.id });
      facadeItem('pbalc', d, 0, { fy: b.floor0 + b.gh, w: 1.4, dp: 0.55, rail: pv('pl_parapet') });
      const win = at(d, 0.3);
      put('assunta_house', 'door', at(d, 0.9), d.yaw, spot(at(d, 1.3, 0.9), d.yaw), { b: b.id, window: { x: r2(win.x), y: r2(b.floor0 + b.gh + 1.2), z: r2(win.z) } }); } }

  // ---- Valli's villa on Poggio Chiaia (m06): a walled garden up the slope from a lane, its iron gate at the foot; inside,
  // the terrace with the table, a parapet at its head with a gap for the steps, and the lemon grove above on the PGI grid;
  // a way out at the top of the grove (where Lena comes in). Aldo's garden's walls, gate and lemons. The car stops on
  // Via Chiaia at the point nearest the gate (park) ----
  { const f = FEATURES.valli_villa, GW = pv('pl_villa_w'), GL = pv('pl_villa_l'), TD = pv('pl_terrace_d'), hw = pv('pl_garden_wall'), sp = pv('pl_lemon_grid');
    const g0 = isl.height(f.x, f.z), gx = isl.height(f.x + 10, f.z) - isl.height(f.x - 10, f.z), gz = isl.height(f.x, f.z + 10) - isl.height(f.x, f.z - 10), up0 = Math.atan2(gx, gz);
    let best = null;
    for (let r = 0; r <= 34; r += 2) { const nk = r ? Math.max(8, Math.round(r * 0.9)) : 1;
      for (let k = 0; k < nk; k++) { const a = (k / nk) * 2 * Math.PI, ox = f.x + Math.cos(a) * r, oz = f.z + Math.sin(a) * r;   // the middle of the bottom wall
        for (let j = -4; j <= 4; j++) { const th = up0 + j * 0.2, ux = Math.sin(th), uz = Math.cos(th), vx = uz, vz = -ux;
          const rise = isl.height(ox + ux * GL, oz + uz * GL) - isl.height(ox, oz); if (rise < 2.5 || rise > GL * 0.4) continue;
          const gate = { x: ox - ux * 1.3, z: oz - uz * 1.3 }; if (carr(gate.x, gate.z) > 6 || inB(gate.x, gate.z, 0.4)) continue;   // the gate a few steps off a street or a lane
          let ok = true;
          for (let u = -0.3; u <= GL + 0.5 && ok; u += 0.8) for (let v = -GW / 2 - 0.5; v <= GW / 2 + 0.5 + 1e-6 && ok; v += 0.8) { const px = ox + ux * u + vx * v, pz = oz + uz * u + vz * v;
            if (inB(px, pz, 0.45) || carr(px, pz) < 0.4 || onDisc(px, pz, 0.3) || isl.natural(px, pz) < 0.5) ok = false; }
          if (!ok) continue;
          const s = Math.hypot(gate.x - f.x, gate.z - f.z) + Math.abs(j) * 1.5; if (!best || s < best.s) best = { s, ox, oz, ux, uz, vx, vz, gate, th }; } } }
    if (best) { const { ox, oz, ux, uz, vx, vz, gate, th } = best, Wp = (u, v) => [ox + ux * u + vx * v, oz + uz * u + vz * v], Pt = (u, v) => ({ x: ox + ux * u + vx * v, z: oz + uz * u + vz * v }), gw = 1.6, yawOut = th + Math.PI;
      clearBox(ox + ux * GL / 2, oz + uz * GL / 2, Math.atan2(vx, vz), GW / 2 + 0.8, GL / 2 + 0.8);
      // the walls: the street wall lower (as Aldo's), the gate in its middle; the sides and the top at the garden height,
      // a gap at the top's middle (the way out above the grove)
      wallRun([Wp(0, -GW / 2), Wp(0, -gw / 2 - 0.45)], hw * 0.82, 0.4, 'garden'); wallRun([Wp(0, gw / 2 + 0.45), Wp(0, GW / 2)], hw * 0.82, 0.4, 'garden');
      wallRun([Wp(0, GW / 2), Wp(GL, GW / 2), Wp(GL, 0.7)], hw, 0.4, 'garden'); wallRun([Wp(GL, -0.7), Wp(GL, -GW / 2), Wp(0, -GW / 2)], hw, 0.4, 'garden');
      const gp = Pt(0, 0); item('pgate', gp.x, surf(gp.x, gp.z), gp.z, yawOut, { w: gw, h: r2(hw * 0.82 + 0.25) });
      // the terrace's parapet across the garden at its head, a gap in the middle for the steps up into the grove
      wallRun([Wp(TD, -GW / 2 + 0.2), Wp(TD, -0.8)], pv('pl_parapet'), 0.35, 'terrace'); wallRun([Wp(TD, 0.8), Wp(TD, GW / 2 - 0.2)], pv('pl_parapet'), 0.35, 'terrace');
      // the table on the terrace with four chairs and a lantern; two big pots by the gate
      const tp = Pt(TD * 0.5, 1.2), ty = surf(tp.x, tp.z), tyaw = Math.atan2(vx, vz), [, , , chSeat] = pv('chair_size'), seats = [];
      item('table', tp.x, ty, tp.z, tyaw); item('lantern', tp.x, ty + pv('table_size')[0], tp.z, 0); D.obstacles.push({ x: r2(tp.x), z: r2(tp.z), r: 0.75 });
      for (let k = 0; k < 4; k++) { const a = tyaw + k * Math.PI / 2, cx = tp.x + Math.sin(a) * 0.62, cz = tp.z + Math.cos(a) * 0.62, face = a + Math.PI, cy = surf(cx, cz); item('chair', cx, cy, cz, face); const s2 = { x: r2(cx), y: r2(cy + chSeat), z: r2(cz), yaw: r3(face), kind: 'cafe' }; D.seats.push(s2); seats.push(s2); }
      for (const sd of [-1, 1]) { const p = Pt(0.8, sd * (gw / 2 + 0.9)), gy = surf(p.x, p.z), [dd, hh] = [pv('pot_sizes')[2], pv('pot_sizes')[3]]; item('potbig', p.x, gy, p.z, sd * 1.3); const gg = dd * 1.3; plant('pot', p.x, gy + hh + gg * 0.32, p.z, gg * 0.55, gg * 0.5, gg * 0.55); }
      // the grove: the PGI grid across the garden from above the parapet to below the top wall (the middle kept as a path)
      const nu = Math.max(1, Math.floor((GW - 2.4) / sp) + 1), nv = Math.max(1, Math.floor((GL - TD - 4.5) / sp) + 1), trees = [];
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const v = (i - (nu - 1) / 2) * sp, u = TD + 2.0 + j * sp, p = Pt(u, v), y = surf(p.x, p.z), h = pv('pl_lemon_h') * (0.9 + 0.2 * Math.abs(Math.sin(i * 3.1 + j * 1.7)));
        item('plemon', p.x, y, p.z, (i * 1.3 + j * 2.1) % 6.28, { h: r2(h) }); D.obstacles.push({ x: r2(p.x), z: r2(p.z), r: 0.3 }); trees.push([r2(p.x), r2(p.z)]);
        for (let k = 0; k < 4; k++) { const a = k * 1.7 + i + j, dd = k ? 0.45 : 0; plant('lemon', p.x + Math.cos(a) * dd, y + h * 0.68 + (k ? -0.1 : 0.12), p.z + Math.sin(a) * dd, 0.85, 0.7, 0.85); } }
      // the car's stop: the point of Via Chiaia nearest the gate
      const vc = roadPts('via_chiaia'); let park = null;
      if (vc) for (let k = 0; k < vc.length - 1; k++) { const [ax, az] = vc[k], [bx, bz] = vc[k + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((gate.x - ax) * dx + (gate.z - az) * dz) / L2)), px = ax + dx * t, pz = az + dz * t, dd = Math.hypot(gate.x - px, gate.z - pz);
        if (!park || dd < park.d) park = { d: dd, x: px, z: pz, yaw: Math.atan2(-dz, dx) }; }
      const inside = Pt(1.6, -1.2), top = Pt(GL - 2.2, 0), tbl = { x: r2(tp.x), y: r2(ty), z: r2(tp.z), yaw: r3(tyaw), top: r2(ty + pv('table_size')[0]) };
      put('valli_villa', 'garden', gate, yawOut, spot(inside, th), { gate: { x: r2(gp.x), z: r2(gp.z), w: gw }, up: { x: r3(ux), z: r3(uz) }, table: tbl, seats, trees,
        top: spot(top, yawOut), terrace: TD, garden: { x: r2(ox), z: r2(oz), w: GW, l: GL }, park: park ? { x: r2(park.x), y: r2(surf(park.x, park.z)), z: r2(park.z), yaw: r3(park.yaw) } : null }); } }

  // ================= missions 7 and 8 =================
  // ---- the sea cave under the Punta Est cliffs (m07): in the steepest shore within pl_cave_near of the bible's point
  // (the slope 15 m in, with water at least 2 m deep 14 m out), a rock at the water with a dark arch in its sea face
  // and rocks at its foot. The place is on the water at the mouth (where the boats lie); its stand is on the shore
  // beside the rock (the crew and 'o Russo in m07_cave); mooring: the Meltemi's, round the rock out of sight of the
  // town and the coast road (missions place her elsewhere while they need her) ----
  { const f = FEATURES.punta_est_cave, H = (x, z) => isl.height(x, z); let best = null;
    for (let a = 0; a < 360; a += 3) for (let r = 0; r <= pv('pl_cave_near'); r += 2) {
      const x = f.x + Math.cos(a * Math.PI / 180) * r, z = f.z + Math.sin(a * Math.PI / 180) * r, h = H(x, z); if (!(h > 0.2 && h < 1.5)) continue;
      const gx = H(x + 2, z) - H(x - 2, z), gz = H(x, z + 2) - H(x, z - 2), gl = Math.hypot(gx, gz) || 1, ux = gx / gl, uz = gz / gl;
      if (H(x - ux * 14, z - uz * 14) > -2 || inB(x, z, 2)) continue;
      const up = H(x + ux * 15, z + uz * 15); if (!best || up > best.up) best = { x, z, ux, uz, up };
    }
    if (best) {
      let { x: fx, z: fz } = best; const { ux, uz } = best; for (let k = 0; k < 30 && H(fx, fz) > 0; k++) { fx -= ux * 0.5; fz -= uz * 0.5; }   // the face at the waterline
      const W = pv('pl_cave_w'), Dp = pv('pl_cave_d'), Hc = pv('pl_cave_h'), aw = pv('pl_arch_w'), ah = pv('pl_arch_h'), ain = pv('pl_arch_in'), yaw = Math.atan2(-ux, -uz), tx = -uz, tz = ux;   // local +z: out to sea; +x along the shore (tx, tz)
      const back = H(fx + ux * Dp, fz + uz * Dp), hb = Math.max(2, Math.min(Hc - 1, back + 1.2));
      clearBox(fx + ux * Dp / 2, fz + uz * Dp / 2, yaw, W / 2 + 1, Dp / 2 + 1);
      const gy = r2(H(fx, fz));   // (the item stands on the seabed at the face; js/render/dressing.js draws the rock from sea level)
      item('pcave', fx, gy, fz, yaw, { w: W, d: Dp, h: Hc, hb: r2(hb), aw, ah, ain, col: [[r2(W / 2 - 0.3), r2(Hc / 2 + 1), r2(Dp / 2 - 0.3), 0, r2(Hc / 2 - 1 - gy), r2(-Dp / 2)]] });
      box(fx + ux * Dp / 2, fz + uz * Dp / 2, W / 2, Dp / 2, yaw);
      // rocks at its foot, in the water either side of the arch
      for (const [al, out, s, top] of [[-(aw / 2 + 2.6), 2.2, 1.6, 0.7], [aw / 2 + 3.4, 3.0, 2.1, 0.9], [-(W / 2 - 1.2), 4.5, 1.3, 0.3], [W / 2 - 2, 1.6, 1.8, 1.4]]) {
        const x = fx + tx * al - ux * out, z = fz + tz * al - uz * out; item('prock', x, r2(Math.min(-0.5, H(x, z))), z, r3(al * 0.7), { s, top }); }
      const mx = fx - ux * (ah + 8), mz = fz - uz * (ah + 8);   // the mouth: a boat's length and more off the face
      // the stand: on the shore beside the rock, on the side with more land
      let st = null; for (const sd of [1, -1]) for (let e = W / 2 + 2.5; e <= W / 2 + 12 && !st; e += 1.5) { const x = fx + tx * sd * e + ux * 2, z = fz + tz * sd * e + uz * 2; if (H(x, z) > 0.35 && !inB(x, z, 0.6)) st = { x, z }; }
      if (!st) st = { x: fx + ux * 3 + tx * (W / 2 + 3), z: fz + uz * 3 + tz * (W / 2 + 3) };
      // her mooring: round the rock along the shore, in water 2.5 m deep or more, bow along the shore
      let moor = null; for (const sd of [-1, 1]) for (let e = W / 2 + 20; e <= W / 2 + 60 && !moor; e += 4) for (let o = 8; o <= 40 && !moor; o += 4) { const x = fx + tx * sd * e - ux * o, z = fz + tz * sd * e - uz * o; if (H(x, z) < -2.5) moor = { x: r2(x), z: r2(z), yaw: r3(Math.atan2(-tz * sd, tx * sd)) }; }
      put('punta_est_cave', 'cave', { x: mx, z: mz }, yaw, spot(st, Math.atan2(-tx, -tz)), { y: 0, face: { x: r2(fx), z: r2(fz) }, out: { x: r3(-ux), z: r3(-uz) }, mooring: moor });
    } }
  // ---- the Corricella shoal (m07): rocks awash off the landing, pl_shoal_off out from it down the slope; the boats'
  // seabed comes up to pl_shoal_top under the water there (shoalDepth) ----
  { const f = FEATURES.corricella_landing, H = (x, z) => isl.height(x, z), gx = H(f.x + 3, f.z) - H(f.x - 3, f.z), gz = H(f.x, f.z + 3) - H(f.x, f.z - 3), gl = Math.hypot(gx, gz) || 1, ox = -gx / gl, oz = -gz / gl;
    const off = pv('pl_shoal_off'), cx = f.x + ox * off, cz = f.z + oz * off, R = pv('pl_shoal_r');
    D.shoals = [{ x: r2(cx), z: r2(cz), r: R, top: pv('pl_shoal_top'), name: 'Corricella shoal' }];
    for (let k = 0; k < 7; k++) { const a = k * 2.399 + 0.6, rr = R * (k ? 0.25 + 0.5 * ((k * 5) % 7) / 7 : 0), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      item('prock', x, r2(Math.min(-0.5, H(x, z))), z, r3(a), { s: r2(1.1 + 0.9 * ((k * 3) % 5) / 5), top: r2(0.15 + 0.5 * ((k * 2) % 5) / 5) }); } }

  // ================= missions 9 and 10 =================
  D.floors = D.floors || []; D.evboats = D.evboats || [];
  // a place that is not one of FEATURES (a stage, a launch, a room, a terrace): where a beat's cast wait (defs.js `at`)
  const putX = (id, kind, zone, pos, yaw, stand, extra = {}) => { places[id] = { id, kind, label: PLACE_LABELS[id] || id, zone, built: true, ...spot(pos, yaw), yaw: r3(yaw), stand, ...extra }; return places[id]; };
  // a raised floor (a stage and its treads, a terrace, a step, quay steps, a boat's cockpit): stood on (surfaceAt),
  // walked on (js/phys/dressing.js: a box under it); ev: only on that mission's day
  const floor = (p, yaw, hx, hz, y, ev) => { const o = { x: r2(p.x), z: r2(p.z), yaw: r3(yaw), hx: r2(hx), hz: r2(hz), y: r2(y) }; if (ev) o.ev = ev; D.floors.push(o); return o; };
  const turn = (x0, z0, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => ({ x: x0 + lx * c + lz * s, z: z0 - lx * s + lz * c }); };
  const EV9 = 'm09', riser = 0.16, tread = r2((pv('stair_blondel')[0] + pv('stair_blondel')[1]) / 2 - 2 * riser);
  // ---- the Sagra night (m09): a low stage on the promenade by the harbour piazza with its back to the water (a painted
  // backdrop, the dressing space behind it closed by a screen), a flight of steps at its end, rows of plain chairs in
  // front, strings of bulbs from the walk's lamps to the backdrop. All of it carries ev 'm09' (drawn, collided and stood
  // on only on mission 9's day); a quay tree or pot it stands over carries off 'm09' (gone that day). The walkers'
  // obstacles over it stay every day (js/sim/peds keeps one list) ----
  { const f = FEATURES.piazza_marina, p0 = promAt(f.x, f.z), Sw = pv('pl_stage_w'), Sd = pv('pl_stage_d'), Sh = pv('pl_stage_h'), Bk = pv('pl_backstage'), nR = pv('pl_chair_rows'), gap = pv('pl_row_gap');
    const nStep = Math.round(Sh / riser), run = (nStep - 1) * tread, eBack = p0.E - 1.6, eDrop = eBack - Bk, eFront = eDrop - Sd, eRow0 = eFront - 1.4, eRowN = eRow0 - (nR - 1) * gap;
    const HIDE = new Set(['tree', 'pot', 'potbig']), yaw = Math.atan2(-p0.ux, -p0.uz);   // local +z toward the kerb (the audience), +x along the promenade
    const inRect = (x, z, t, m) => { const dx = x - p0.kx, dz = z - p0.kz, e = dx * p0.ux + dz * p0.uz, a = dx * p0.tx + dz * p0.tz - t; return e >= eRowN - 0.8 - m && e <= eBack + 0.3 + m && a >= -Sw / 2 - 0.8 - m && a <= Sw / 2 + run + 0.8 + m; };
    const blocked = (t) => D.items.some((it) => !HIDE.has(it.t) && inRect(it.x, it.z, t, it.t.startsWith('p') ? 3 : RAD[it.t] ?? 0.3)) || D.lamps.some((l) => inRect(l.x, l.z, t, 0.3)) || D.bays.some((b) => inRect(b.x, b.z, t, 0.5))
      || Object.values(places).some((p) => inRect(p.stand.x, p.stand.z, t, 1));
    let t = null; for (let k = 0; k <= 40 && t === null; k++) { const c = (k % 2 ? 1 : -1) * Math.ceil(k / 2); if (eRowN > WALK + 0.8 && !blocked(c)) t = c; }
    if (t !== null) {
      const C = promPt(p0, (eFront + eDrop) / 2, t), W = turn(C.x, C.z, yaw), g = surf(C.x, C.z), front = W(0, Sd / 2), yTop = Math.max(surf(front.x, front.z), g) + Sh;
      for (const it of D.items) if (HIDE.has(it.t) && inRect(it.x, it.z, t, 0.6)) { it.off = EV9; if (it.t === 'tree') for (const p of D.plants) if (p.t === 'tree' && Math.hypot(p.x - it.x, p.z - it.z) < 2.6) p.off = EV9; }
      const top = r2(yTop - g), backH = pv('pl_backdrop_h');
      item('pstage', C.x, g, C.z, yaw, { ev: EV9, w: Sw, d: Sd, top, bk: Bk, n: nStep, tread, sw: 1.2, bh: backH,
        col: [[r2(Sw / 2), r2((top + backH) / 2), 0.06, 0, r2((top + backH) / 2), r2(-Sd / 2 - 0.06)], [r2(Sw / 2 + 0.5), 1.1, 0.04, 0, 1.1, r2(-Sd / 2 - Bk)]] });
      floor(C, yaw, Sw / 2, Sd / 2, yTop, EV9);
      for (let k = 1; k < nStep; k++) { const x0 = Sw / 2 + (nStep - 1 - k) * tread; floor(W(x0 + tread / 2, Sd / 2 - 0.8), yaw, tread / 2, 0.6, yTop - Sh + k * riser, EV9); }
      box(W(run / 2, -Bk / 2).x, W(run / 2, -Bk / 2).z, (Sw + run) / 2 + 0.1, (Sd + Bk) / 2 + 0.1, yaw); D.obstacles[D.obstacles.length - 1].ev = EV9;
      // the chairs: rows across the promenade's walk side, two blocks either side of an aisle, facing the stage
      const lzC = Sd / 2 + 1.4 + (nR - 1) * gap / 2, Q = W(0, lzC);
      item('pchairs', Q.x, surf(Q.x, Q.z), Q.z, yaw, { ev: EV9, rows: nR, per: pv('pl_chairs_row'), gap });
      box(Q.x, Q.z, pv('pl_chairs_row') * 0.29 + 0.9, (nR - 1) * gap / 2 + 0.4, yaw); D.obstacles[D.obstacles.length - 1].ev = EV9;
      // bulbs: from the two walk lamps nearest the stage to the backdrop's top corners, and between the two lamps
      const lamps = D.lamps.filter((l) => l.kind === 'promenade').map((l) => ({ l, d: Math.hypot(l.x - C.x, l.z - C.z) })).filter((o) => o.d < 28).sort((a, b) => a.d - b.d).slice(0, 2).map((o) => o.l);
      const corner = (sx) => { const p = W(sx * Sw / 2, -Sd / 2 + 0.05); return [p.x, yTop + backH - 0.1, p.z]; }, head = (l) => [l.x, l.y + l.h - 0.12, l.z];
      const string = (a, b) => { const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, L = Math.hypot(b[0] - a[0], b[2] - a[2]); item('pfestoon', mx, surf(mx, mz), mz, 0, { ev: EV9, a: a.map(r2), b: b.map(r2), sag: r2(0.25 + 0.03 * L), gap: pv('pl_bulb_gap') }); };
      for (const l of lamps) for (const sx of [-1, 1]) string(head(l), corner(sx));
      if (lamps.length === 2) string(head(lamps[0]), head(lamps[1]));
      string(corner(-1), corner(1));
      const sp = W(0, Sd / 2 - 0.9), bs = W(-Sw / 2 + 1.0, -Sd / 2 - Bk / 2), fr = W(0.9, Sd / 2 + 0.7);
      putX('sagra_stage', 'stage', f.zone, sp, yaw, { x: r2(sp.x), y: r2(yTop), z: r2(sp.z), yaw: r3(yaw) }, { ev: EV9, stage: { x: r2(C.x), z: r2(C.z), yaw: r3(yaw), w: Sw, d: Sd, y: r2(yTop) } });
      putX('sagra_backstage', 'stage', f.zone, bs, yaw + Math.PI / 2, spot(bs, yaw + Math.PI / 2), { ev: EV9 });
      putX('sagra_front', 'stage', f.zone, fr, yaw + Math.PI, spot(fr, yaw + Math.PI), { ev: EV9 }); } }
  // ---- Valli's launch (m09): a white motor launch with a lit cabin alongside the breakwater's inner face, moored
  // fore and aft to the cap, where the water is deep and no boat lies (D.evboats: drawn and collided with the boats on
  // mission 9's day only); its cockpit is a floor the signing's cast stand on. Temporary barriers along the cap's inner
  // edge keep the breakwater "private" (and the fight on it); quay steps down the inner face a few metres short of the
  // fight (always there: a thrown man climbs out by them) ----
  { const B = D.bw, [p, q] = B.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, f = FEATURES.breakwater;
    const Ll = pv('pl_launch_l'), Bl = pv('pl_launch_b'), hc = B.capW / 2, c = -hc - 0.7 - Bl / 2, at2 = (a, cc) => ({ x: p[0] + ux * a + B.sx * cc, z: p[1] + uz * a + B.sz * cc });
    const a0 = (f.x - p[0]) * ux + (f.z - p[1]) * uz; let best = null;
    for (let k = 0; k <= 40 && !best; k++) { const a = a0 + 6 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2; if (a < 30 || a > L - Ll - 6) continue; const P = at2(a, c);
      const deep = [-Ll / 2, 0, Ll / 2].every((s) => [-Bl / 2, Bl / 2].every((w) => isl.height(P.x + ux * s + B.sx * w, P.z + uz * s + B.sz * w) < -1.5));
      if (deep && !D.boats.some((b) => Math.hypot(b.x - P.x, b.z - P.z) < Ll / 2 + b.L / 2 + 1.5)) best = { a, P }; }
    if (best) { const { a, P } = best, yaw = Math.atan2(-uz, ux), fa = Math.atan2(ux, uz), fs = Math.atan2(B.sx, B.sz);   // bow toward the head (an item frame with +x along the cap, +z into the harbour); a person facing the head, the sea
      const bollard = (s) => { const w = at2(a + s, -hc + 0.25); return [r2(w.x), r2(B.capY + 0.05), r2(w.z)]; }, cleat = (s) => { const w = at2(a + s, c + Bl / 2 - 0.2); return [r2(w.x), 0.85, r2(w.z)]; };
      D.evboats.push({ ev: EV9, kind: 'cabin', L: Ll, B: Bl, hull: '#f4f2ec', accent: '#1d3557', ph: 1.7, x: r2(P.x), z: r2(P.z), yaw: r3(yaw), lit: true, lines: [[...cleat(-Ll * 0.4), ...bollard(-Ll * 0.45)], [...cleat(Ll * 0.3), ...bollard(Ll * 0.38)]] });
      const ck = at2(a - Ll * 0.25, c); floor(ck, yaw, Ll * 0.17, Bl * 0.3, 0.12, EV9);
      const st = at2(a - Ll * 0.25, c - 0.2), bw = at2(a - Ll * 0.25, -hc + 0.6);
      putX('valli_launch', 'boat', f.zone, bw, fs + Math.PI, { x: r2(st.x), y: 0.12, z: r2(st.z), yaw: r3(fs) }, { ev: EV9, boat: { x: r2(P.x), z: r2(P.z), yaw: r3(yaw), L: Ll, B: Bl } });
      // barriers along the inner edge from the steps' gap to the launch's bow (sections of pl_barrier, a gap for the steps)
      const aS = a - Ll / 2 - 12, sW = 1.0, nS = Math.round(B.capY / 0.2), sTr = 0.3;
      for (let s = aS - 14; s < a + Ll / 2; s += pv('pl_barrier')) { if (s > aS - sTr * nS - 1.2 && s < aS + 0.8) continue; const w = at2(s + pv('pl_barrier') / 2, -hc + 0.3); item('pbarrier', w.x, B.capY, w.z, yaw, { ev: EV9, L: pv('pl_barrier'), col: [[r2(pv('pl_barrier') / 2), 0.55, 0.05, 0, 0.55, 0]] }); }
      // the quay steps: a flight along the wall, its head at the cap (aS), down toward the root into the water
      const head = at2(aS - sTr / 2, -hc - sW / 2); item('pseastep', head.x, B.capY, head.z, yaw, { n: nS, tread: sTr, riser: r2(B.capY / nS), w: sW });   // (at the top tread)
      for (let k = 1; k <= nS; k++) floor(at2(aS - (k - 0.5) * sTr, -hc - sW / 2), yaw, sTr / 2, sW / 2, B.capY - (k - 1) * B.capY / nS);   // (the top one a landing level with the cap)
      const top = at2(aS + 0.8, -hc + 1.0), bot = at2(aS - (nS - 0.5) * sTr, -hc - sW / 2);
      putX('bw_steps', 'steps', f.zone, top, fa, { x: r2(top.x), y: B.capY, z: r2(top.z), yaw: r3(fa) }, { bottom: { x: r2(bot.x), y: r2(B.capY / nS), z: r2(bot.z) }, cap: { a: r2(aS), ux: r3(ux), uz: r3(uz), sx: B.sx, sz: B.sz, hc } }); } }
  // ---- the back step of Marisa's bar (m09_marisa_kiss): a door in the pavilion's back wall, a step, crates ----
  { const it = D.items.find((i) => i.t === 'pbar' && i.theme === 'marisa');
    if (it) { const W = turn(it.x, it.z, it.yaw), u = it.w / 2 - 0.9, p = W(u, -it.d / 2 - 0.01), g = surf(p.x, p.z), yaw = it.yaw + Math.PI;
      item('pbackstep', p.x, g, p.z, yaw, { col: [[0.32, 0.42, 0.25, -0.95, 0.42, 0.3]] }); box(W(u + 0.95, -it.d / 2 - 0.3).x, W(u + 0.95, -it.d / 2 - 0.3).z, 0.35, 0.3, yaw);
      floor(W(u, -it.d / 2 - 0.22), yaw, 0.55, 0.19, g + 0.16);
      const st = W(u, -it.d / 2 - 0.2), pos = W(u, -it.d / 2 - 1.6);
      putX('marisa_back', 'door', FEATURES.marisa_bar.zone, pos, yaw, { x: r2(st.x), y: r2(g + 0.16), z: r2(st.z), yaw: r3(yaw) }); } }
  // ---- Tano's terrace (m10): a raised deck at the bar's far end from the piazza (its end table set moved off), three
  // DM 236 risers up from the walk side, a rail round it, an awning on posts, two tables ----
  { const it = D.items.find((i) => i.t === 'pbar' && i.theme === 'tano');
    if (it) { const Tw = pv('pl_terr_w'), Td = pv('pl_terr_d'), Th = 3 * riser, sd = -1, cx = sd * (it.w / 2 + 0.25 + Tw / 2), Wb = turn(it.x, it.z, it.yaw), C = Wb(cx, -0.4), g = surf(C.x, C.z), yTop = g + Th, yaw = it.yaw, W = turn(C.x, C.z, yaw);
      const drop = Wb(sd * (it.w / 2 + 1.3), it.d / 2 + 0.2);   // (the end set of table, lantern and chairs the bar laid there)
      D.items = D.items.filter((o) => !(['table', 'chair', 'lantern'].includes(o.t) && Math.hypot(o.x - drop.x, o.z - drop.z) < 1.3));
      D.obstacles = D.obstacles.filter((o) => !(o.r && Math.hypot(o.x - drop.x, o.z - drop.z) < 0.5)); D.seats = D.seats.filter((s) => Math.hypot(s.x - drop.x, s.z - drop.z) > 1.3);
      clearBox(C.x, C.z, yaw, Tw / 2 + 0.2, Td / 2 + 1.0);
      const o = W(0, -Td / 2 - 0.06), go = surf(o.x, o.z), oz = r2(Td / 2 + 0.06), T = r2(yTop - go);   // (the item stands just behind its back rail, off its own floor)
      item('pterrace', o.x, go, o.z, yaw, { w: Tw, d: Td, top: T, oz, tread, sd, col: [[r2(Tw / 2), 0.55, 0.03, 0, r2(T + 0.55), r2(oz - Td / 2)], [0.03, 0.55, r2(Td / 2), r2(sd * Tw / 2), r2(T + 0.55), oz], [r2(Tw / 2 - 0.75), 0.55, 0.03, r2(-sd * 0.75), r2(T + 0.55), r2(oz + Td / 2)]] });
      floor(C, yaw, Tw / 2, Td / 2, yTop); for (let k = 1; k < 3; k++) floor(W(sd * (Tw / 2 - 0.75), Td / 2 + (3 - k - 0.5) * tread), yaw, 0.7, tread / 2, g + k * riser);
      box(C.x, C.z, Tw / 2 + 0.1, Td / 2 + 0.1, yaw);
      const [tabH] = pv('table_size');
      for (const [lx, lz] of [[-sd * 0.9, -0.5], [sd * 1.1, -0.3]]) { const q = W(lx, lz); item('table', q.x, yTop, q.z, yaw); item('lantern', q.x, yTop + tabH, q.z, 0);
        for (const k of [0, 1]) { const a = yaw + Math.PI / 2 + k * Math.PI, ch = { x: q.x + Math.sin(a) * 0.62, z: q.z + Math.cos(a) * 0.62 }; item('chair', ch.x, yTop, ch.z, a + Math.PI); } }
      const st = W(0, 0.55);
      putX('tano_terrace', 'terrace', FEATURES.tano_bar.zone, W(sd * (Tw / 2 - 0.75), Td / 2 + 1.4), yaw, { x: r2(st.x), y: r2(yTop), z: r2(st.z), yaw: r3(yaw + Math.PI) }); } }
  // ---- Teresa's kitchen (m10_offer_lena): the front room behind her door, at the street's floor; the table, the stove
  // against the back wall, her sewing machine at the window, a dresser; walking into her door goes in ----
  if (teresaDoor && places.teresa_house) { const d = teresaDoor, b = d.b, F = frame(b), rw = Math.min(4.4, b.w - 1.0), rd = Math.min(3.8, b.d - 1.2), h = pv('pl_room_h')[0];
    const u0 = Math.max(-b.w / 2 + 0.35 + rw / 2, Math.min(b.w / 2 - 0.35 - rw / 2, d.bay.u)), v0 = b.d / 2 - 0.35 - rd / 2, ctr = F.W(u0, v0), doorU = Math.max(-rw / 2 + 0.7, Math.min(rw / 2 - 0.7, d.bay.u - u0));
    const wb = bays(b).filter((q) => Math.abs(q.u - d.bay.u) > 1.2 && Math.abs(q.u - u0) < rw / 2 - 0.6).sort((p2, q2) => Math.abs(p2.u - u0) - Math.abs(q2.u - u0))[0], winU = wb ? r2(wb.u - u0) : r2(doorU > 0 ? -rw / 4 : rw / 4);
    const ent = { x: r2(d.x), y: r2(d.g), z: r2(d.z), yaw: r3(d.yaw), w: r2(pv('pl_door_w')[0] + 0.15), room: 'teresa_kitchen', out: spot(at(d, 1.0), d.yaw) };
    places.teresa_house.entries = [ent];
    rooms.teresa_kitchen = { id: 'teresa_kitchen', place: 'teresa_house', label: ROOM_LABELS.teresa_kitchen, x: r2(ctr.x), y: r2(b.floor0), z: r2(ctr.z), yaw: r3(b.yaw), w: r2(rw), d: r2(rd), h, b: b.id,
      doors: [{ x: r2(doorU), z: r2(rd / 2), w: 0.9, entry: 0 }], win: [{ wall: 'n', at: winU, w: 1.0, y0: 1.0, y1: 2.2 }], kit: kitKitchen(rw, rd, h, winU, doorU) };
    const R0 = rooms.teresa_kitchen, Wk = turn(R0.x, R0.z, R0.yaw), sp = Wk(-0.6 * (doorU > 0 ? -1 : 1) * Math.sign(winU - doorU || 1), 0.85);
    places.teresa_kitchen = { id: 'teresa_kitchen', kind: 'room', label: ROOM_LABELS.teresa_kitchen, zone: places.teresa_house.zone, built: true, x: r2(ctr.x), y: r2(b.floor0), z: r2(ctr.z), yaw: r3(b.yaw + Math.PI), stand: { x: r2(sp.x), y: r2(b.floor0), z: r2(sp.z), yaw: r3(b.yaw + Math.PI) }, room: 'teresa_kitchen' }; }

  // ================= every other feature: the nearest free ground (land or a deck, outside the buildings) =================
  for (const [id, f] of Object.entries(FEATURES)) {
    if (places[id]) continue;
    const free = (x, z) => (isl.height(x, z) > 0.25 || surfaceAt(D, x, z) !== null) && !inB(x, z, 0.6);
    let p = { x: f.x, z: f.z };
    if (!free(p.x, p.z)) { let found = null; for (let r = 1.5; r <= 40 && !found; r += 1.5) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r; if (free(x, z)) { found = { x, z }; break; } } if (found) p = found; }
    const s = spot(p, 0); places[id] = { id, kind: 'ground', label: PLACE_LABELS[id] || id, zone: f.zone, built: false, x: s.x, y: s.y, z: s.z, yaw: 0, stand: s };
  }
  return { places, rooms };
}

// metres of water over a shoal at (x, z) (Infinity off every shoal): its top within 0.6 of its radius, the slope down to
// 4 m more at its edge; the boats' seabed is the shallower of this and the island's (js/sim/boat.js depth)
export function shoalDepth(D, x, z) {
  let d = Infinity; const S = D.shoals || [];
  for (let i = 0; i < S.length; i++) { const s = S[i], e = Math.hypot(x - s.x, z - s.z) / s.r; if (e < 1) d = Math.min(d, s.top + 4 * Math.max(0, (e - 0.6) / 0.4)); }
  return d;
}

// ---- the rooms' furniture (room-local: x across, z toward the room's front wall, y up from the floor) ----
// pieces: shelf (with files or ledgers), desk, chair, lamp (pendant; desk lamp), cabinet, crate, tub, pallet, clock,
// coat, tube (a ceiling tube light), board. col: a collider box
function kitArchive(w, d, h, winU, doorU) {
  const k = [], hw = w / 2, hd = d / 2;
  // shelves of files along the side walls and the back wall (clear of the door), a free-standing double row to hide behind
  for (const sx of [-1, 1]) for (let z = -hd + 0.75; z < hd - 0.6; z += 1.05) k.push({ k: 'shelf', x: sx * (hw - 0.22), y: 0, z, yaw: sx > 0 ? -Math.PI / 2 : Math.PI / 2, w: 1.0, h: 2.2, d: 0.38, var: 'files', col: true });
  for (let x = -hw + 0.9; x < hw - 0.6; x += 1.05) if (Math.abs(x - doorU) > 1.0) k.push({ k: 'shelf', x, y: 0, z: -hd + 0.22, yaw: 0, w: 1.0, h: 2.2, d: 0.38, var: 'files', col: true });
  for (const x of [-0.55, 0.55]) k.push({ k: 'shelf', x: x + (doorU > 0 ? -0.4 : 0.4), y: 0, z: -0.15, yaw: 0, w: 1.05, h: 1.55, d: 0.5, var: 'files2', col: true });   // low enough to see over
  // the desk under the window, its lamp and chair; boxes on the floor; the pendant
  const dx = Math.max(-hw + 1.3, Math.min(hw - 1.3, winU)), cx = dx + (dx > 0 ? -1.45 : 1.45);
  k.push({ k: 'desk', x: dx, y: 0, z: hd - 0.55, yaw: Math.PI, w: 1.4, h: 0.76, d: 0.7, col: true });
  k.push({ k: 'lamp', x: dx + 0.5, y: 0.76, z: hd - 0.4, yaw: 0, w: 0.2, h: 0.45, d: 0.2, var: 'desk' });
  k.push({ k: 'chair', x: dx - 0.1, y: 0, z: hd - 1.2, yaw: 0.25, w: 0.45, h: 0.9, d: 0.45 });
  k.push({ k: 'crate', x: cx, y: 0, z: hd - 0.45, yaw: 0.2, w: 0.55, h: 0.35, d: 0.4, var: 'box', col: true }, { k: 'crate', x: cx + 0.04, y: 0.35, z: hd - 0.47, yaw: -0.1, w: 0.5, h: 0.3, d: 0.38, var: 'box' });
  k.push({ k: 'lamp', x: 0, y: h - 0.6, z: 0.6, yaw: 0, w: 0.4, h: 0.6, d: 0.4, var: 'pendant' });
  return k.map(round);
}
// Teresa's kitchen: the table in the middle with three chairs, the stove and a dresser against the back wall, her sewing
// machine on its table against the side wall by the window, the pendant over the table
function kitKitchen(w, d, h, winU, doorU) {
  const k = [], hw = w / 2, hd = d / 2, sg = winU >= doorU ? 1 : -1, side = doorU > 0 ? -1 : 1;
  k.push({ k: 'table', x: -side * 0.2, y: 0, z: -0.25, yaw: 0, w: 1.2, h: 0.76, d: 0.8, col: true });
  for (const [x, z, yaw] of [[-side * 0.2 - 0.85, -0.25, Math.PI / 2], [-side * 0.2 + 0.85, -0.25, -Math.PI / 2], [-side * 0.2, -0.95, 0]]) k.push({ k: 'chair', x, y: 0, z, yaw, w: 0.44, h: 0.9, d: 0.44 });
  k.push({ k: 'stove', x: side * (hw - 0.75), y: 0, z: -hd + 0.33, yaw: 0, w: 0.75, h: 0.88, d: 0.62, col: true });
  k.push({ k: 'cabinet', x: -side * (hw - 0.7), y: 0, z: -hd + 0.27, yaw: 0, w: 1.1, h: 1.9, d: 0.45, var: 'dresser', col: true });
  k.push({ k: 'sewing', x: sg * (hw - 0.27), y: 0, z: hd - 0.95, yaw: -sg * Math.PI / 2, w: 0.9, h: 0.74, d: 0.5, col: true });   // against the side wall by the window
  k.push({ k: 'chair', x: sg * (hw - 0.85), y: 0, z: hd - 0.95, yaw: sg * Math.PI / 2, w: 0.44, h: 0.9, d: 0.44 });
  k.push({ k: 'lamp', x: -side * 0.2, y: h - 0.7, z: -0.25, yaw: 0, w: 0.4, h: 0.7, d: 0.4, var: 'pendant' });
  return k.map(round);
}
function kitBackRoom(w, d, h, win) {
  const k = [], hw = w / 2, hd = d / 2;
  k.push({ k: 'desk', x: -hw + 1.3, y: 0, z: -0.2, yaw: Math.PI / 2, w: 1.5, h: 0.76, d: 0.75, col: true });
  k.push({ k: 'chair', x: -hw + 0.55, y: 0, z: -0.1, yaw: Math.PI / 2, w: 0.5, h: 0.95, d: 0.5, var: 'office' });
  k.push({ k: 'lamp', x: -hw + 1.05, y: 0.76, z: -0.7, yaw: 0, w: 0.2, h: 0.45, d: 0.2, var: 'desk' });
  k.push({ k: 'cabinet', x: hw - 0.35, y: 0, z: -hd + 0.75, yaw: -Math.PI / 2, w: 1.0, h: 1.95, d: 0.55, var: 'registry', col: true });
  for (let z = -hd + 1.8; z < hd - 0.9; z += 1.05) k.push({ k: 'shelf', x: hw - 0.22, y: 0, z, yaw: -Math.PI / 2, w: 1.0, h: 2.0, d: 0.36, var: 'binders', col: true });
  k.push({ k: 'cabinet', x: -hw + 0.3, y: 0, z: hd - 0.75, yaw: Math.PI / 2, w: 0.5, h: 1.3, d: 0.6, var: 'files', col: true });
  k.push({ k: 'clock', x: -hw + 0.02, y: 2.05, z: 0.9, yaw: Math.PI / 2, w: 0.32, h: 0.32, d: 0.05 });
  k.push({ k: 'coat', x: hw - 0.35, y: 0, z: hd - 0.4, yaw: 0, w: 0.4, h: 1.8, d: 0.4 });
  k.push({ k: 'tube', x: 0, y: h - 0.04, z: 0, yaw: 0, w: 1.25, h: 0.06, d: 0.3 });
  k.push({ k: 'door', x: hw * 0.55 * (win ? -1 : 1), y: 0, z: -hd, yaw: 0, w: 0.85, h: 2.1, d: 0.05, var: 'back' });
  return k.map(round);
}
function kitCella(w, d, h) {
  const k = [], hw = w / 2, hd = d / 2;
  // chilled tubs on pallets along one side, crates stacked on the other, the ledger shelf by the door
  for (let i = 0; i < 3; i++) { const z = -hd + 1.0 + i * 1.35; k.push({ k: 'pallet', x: -hw + 0.75, y: 0, z, yaw: 0, w: 1.2, h: 0.14, d: 1.0 }, { k: 'tub', x: -hw + 0.75, y: 0.14, z, yaw: 0, w: 1.1, h: 0.62, d: 0.85, col: true }); }
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) k.push({ k: 'crate', x: hw - 0.45, y: j * 0.25, z: -hd + 0.7 + i * 0.75, yaw: (j % 2) * 0.05, w: 0.6, h: 0.25, d: 0.4, var: 'fish', col: j === 0 });
  k.push({ k: 'shelf', x: hw - 0.25, y: 0, z: hd - 1.3, yaw: -Math.PI / 2, w: 1.1, h: 1.8, d: 0.4, var: 'ledgers', col: true });
  k.push({ k: 'tub', x: 0.2, y: 0, z: -0.4, yaw: 0.3, w: 1.0, h: 0.62, d: 0.8, col: true });
  for (const z of [-hd * 0.5, hd * 0.4]) k.push({ k: 'tube', x: 0, y: h - 0.05, z, yaw: Math.PI / 2, w: 1.25, h: 0.06, d: 0.16, var: 'cold' });
  k.push({ k: 'board', x: -hw + 0.02, y: 1.3, z: hd - 0.9, yaw: Math.PI / 2, w: 0.6, h: 0.8, d: 0.03, var: 'thermo' });
  return k.map(round);
}
const round = (p) => { const o = {}; for (const [k, v] of Object.entries(p)) o[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v; return o; };

// ---- runtime queries ----
export function placeIndex(places, rooms) {
  const list = Object.values(places || {}), rl = Object.values(rooms || {});
  for (const R of rl) { R.c = Math.cos(R.yaw); R.s = Math.sin(R.yaw); }
  const toLocal = (R, x, z, out) => { const dx = x - R.x, dz = z - R.z; out.x = dx * R.c - dz * R.s; out.z = dx * R.s + dz * R.c; return out; };
  const toWorld = (R, lx, lz, out) => { out.x = R.x + lx * R.c + lz * R.s; out.z = R.z - lx * R.s + lz * R.c; return out; };
  const tmp = { x: 0, z: 0 };
  const inRoom = (R, x, z, m = 0) => { toLocal(R, x, z, tmp); return Math.abs(tmp.x) <= R.w / 2 + m && Math.abs(tmp.z) <= R.d / 2 + m; };
  return {
    list, rooms: rl,
    get: (id) => (places && places[id]) || null,
    room: (id) => (rooms && rooms[id]) || null,
    toLocal, toWorld, inRoom,
    // the floor of a room covering (x, z) (rooms stand inside buildings, where nothing else stands), else null
    floorAt(x, z) { for (let i = 0; i < rl.length; i++) if (inRoom(rl[i], x, z, 0.05)) return rl[i].y; return null; },
    roomAt(x, y, z) { for (let i = 0; i < rl.length; i++) { const R = rl[i]; if (y > R.y - 0.6 && y < R.y + R.h && inRoom(R, x, z, 0.3)) return R; } return null; },
    // the built place nearest (x, z) within r metres (its position or its stand), else null
    nearest(x, z, r) { let best = null, bd = r * r; for (let i = 0; i < list.length; i++) { const p = list[i]; if (!p.built) continue; const d = Math.min((p.x - x) ** 2 + (p.z - z) ** 2, (p.stand.x - x) ** 2 + (p.stand.z - z) ** 2); if (d < bd) { bd = d; best = p; } } return best; },
  };
}
