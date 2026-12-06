// Set dressing: where the harbour works, the stepped passages and the street furniture go. Pure module (Node, browser):
// everything is placed deterministically from the island, its roads and the baked town, with the sourced numbers below.
//   const D = buildDressing(isl, buildings)       (about 1 s; the game loads the copy baked by tools/bake_dressing.mjs)
// Marina Grande (the harbour zone round the north bay, along via_marina):
//   D.prom    { rows: [[x, y, z, ...COLS points from the kerb to the quay edge]], cols }  the promenade deck: a grid
//             that follows the graded ground (a 10 cm kerb at the road, falling to the quay crest at the edge)
//   D.decks   [{ kind: 'mole' | 'jetty' | 'leemole', x, z, ux, uz, L, W, y, y0 }]  platforms from the quay edge along
//             (ux, uz): L long, W wide, deck at y (rising from y0 at the root over the first 15 m)
//   D.bw      { len, pts: [[x, z], [x, z]], sx, sz, capW, wallW, capY, wallY, slope, blocks: [[x, y, z, size, yaw, tilt]...] }
//             the outer rubble-mound breakwater from the ferry mole's head: concrete cap (walkway) with the crown wall
//             on the open-sea side (sx, sz) and a sloping armour of concrete cubes below it
//   D.lights  [{ x, y, z, color: 'G' | 'R', period, flash, base }]  harbour lights (IALA Region A), focal height y
//   D.lamps   [{ x, y, z, h, lux, cls, kind: 'deck' | 'promenade', deck?, pool }]  pole-top lanterns on the jetty, the
//             moles and down the promenade's walk (y the ground, h the mounting height, cls the EN 13201 class; pool:
//             true where this module already draws the lamp's pool of light)
//   D.bays    [{ x, z, y, yaw, kind: 'car' | 'scooter', w, l }]  painted parking bays on the promenade's road side;
//             yaw as for cars: a vehicle parked nose-in faces (cos yaw, -sin yaw); w x l the bay
//   D.stops   [{ x, z, y, yaw, kind: 'bus' | 'taxi', w, l }]  the yellow-marked minibus and taxi stop near the ferry mole
//   D.ferry   { x, z, y, yaw, w, l, side }  the ramp area on the ferry mole where a ferry's stern ramp lands
//   D.walls   [[[x, z, yTop, yBase]...]]  masonry parapets along main roads where the ground falls away to the sea
//   D.bankFrom  index in D.walls of the first wall at the foot of a road cutting (the runs before it are the sea-side
//             parapets): a main road cut into a slope has a masonry wall at the back of its shoulder on the uphill side
//   D.boats   [{ x, z, yaw, L, B, kind: 'gozzo' | 'cabin' | 'open', hull, accent, ph, lines: [[x, y, z, x, y, z]] }]
//             yaw as for cars: bow along (cos yaw, -sin yaw); lines run from the stern to a bollard or ring ashore
//   D.hire    { hut: { x, y, z, yaw }, rack: [{ x, y, z, yaw }], berths: [{ x, z, yaw, step: { x, y, z } }] }  Nico's hire
//             hut at the old jetty's root, the rack of four hire scooters beside it (yaw as for cars) and the three
//             jetty berths of the hire gozzi (step: where one steps aboard from the jetty)
// Lanes and squares:
//   D.steps   [{ a: {x, y, z}, b: {x, y, z}, W, riser, tread, treads: [[s0, s1, y, ybottom]...] }]  stepped passages
//             from a lower street edge a to a higher one b (s in metres from a)
//   D.laundry [{ a: [x, y, z], b: [x, y, z], cloths: [[t, w, h, colour]...] }]  lines across narrow lanes
// Everywhere:
//   D.items   [{ t, x, y, z, yaw, h? }]  t: bollard | bollard30 | bench | table | chair | umbrella | lantern | pot |
//             potbig | tree | kiosk | booth | shelter | sign; y the foot of the item; yaw turns about y (a bench seat faces (sin yaw, cos yaw)). Cafe
//             sets stand on the promenade across the road from harbour bars, and in front of town shops that open onto
//             paved ground off the carriageway (the squares)
//   D.plants  [{ t: 'boug' | 'pot' | 'tree', x, y, z, yaw, w, h, d }]  foliage masses (bougainvillea on walls, plants
//             in pots, quay-tree crowns)
//   D.seats   [{ x, y, z, yaw, kind: 'cafe' | 'bench' }]   where a person sits, facing (sin yaw, cos yaw)
//   D.paths   [{ kind: 'steps' | 'promenade' | 'mole' | 'jetty' | 'breakwater', width, pts: [{ x, y, z }] }]
//   D.obstacles [{ x, z, r } | { x, z, hx, hz, yaw }]  circles, and boxes (half sizes along the box's own x and z,
//             turned by yaw like a building) that walkers keep out of; boxes also line the quay edges (the water)
// The story's places (js/sim/world/places.js, placed last): D.places, D.rooms, their items ('p...' kinds: pdoor, psign,
//   pportal, pbalc, pflag, pchurch, pbar, pstore, pwall, pgate, plemon; col: collider boxes [hx, hy, hz, ox, oy, oz] in the
//   item's frame), the church's steps (D.steps), the parapet and garden walls (pwall items) and Cella 3's slip (a deck,
//   kind 'slip', falling from y0 at its root to y at its end)
//   Missions 9 and 10 add D.floors [{ x, z, yaw, hx, hz, y, ev? }] (raised floors stood and walked on: the Sagra stage and
//   its treads, Tano's terrace, the bar's back step, the breakwater's quay steps, the launch's cockpit) and D.evboats
//   (boats as D.boats, shown on one mission's day only: Valli's launch); an item, floor, boat or obstacle with ev: 'm09'
//   exists on mission 9's day only, one with off: 'm09' (a quay tree under the stage) every day but that one
import { register, S, C, pv } from '../params.js';
import { makeRng } from '../rng.js';
import { footprintIndex } from './flora.js';
import { placeLamps } from './lamps.js';
import { nearJunction } from './junctions.js';
import { placeStory } from './places.js';

register({
  dr_dm236: { t: 'DM 14 giugno 1989 n. 236 (Italian accessibility rules), art. 8.1.10 stairs: tread at least 30 cm, 2 risers + 1 tread = 62-64 cm, common stairs at least 1.20 m wide; art. 8.1.11 ramps at most 8 %; art. 8.2.1 paths separated by a kerb of 10 cm', u: 'https://www.unipr.it/sites/default/files/2026-01/DM%2014%20giugno%201989%20n.%20236%20Barriere%20architettoniche.pdf' },
  dr_quay_vibo: { t: 'Vibo Marina port works report: harbour quay at +1.60 m (other small-craft quays: Portopalo and Cecina +1.30 m, Scalo Galera, Salina +1.20 m above mean sea)', u: 'https://va.mite.gov.it/File/Documento/538011' },
  dr_quay_cecina: { t: 'Cecina marina project: berthing quay top at +1.30 m above mean sea level', u: 'https://va.mite.gov.it/File/Documento/339155' },
  dr_belli: { t: 'Fonderie Belli 2025 catalogue p. 87, T-series ductile-iron mooring bollards: 20 t is 300 mm tall with a 344 mm head on a 330 mm base; 30 t is 384 mm, head 394 mm, base 400 mm', u: 'https://www.fonderiebelli.it/files/catalogofonderie-belli-sp-2025-_341.pdf' },
  dr_rapallo: { t: 'Rapallo marina project report: 10 t and 20 t bollards at a minimum spacing of 6.50 m', u: 'https://va.mite.gov.it/File/Documento/641167' },
  dr_incl_mob: { t: 'UK Department for Transport, Inclusive Mobility (2022): seat height 470-480 mm (s. 11.5); seats at intervals of no more than 50 m (s. 4.5)', u: 'https://assets.publishing.service.gov.uk/media/61d32bb7d3bf7f1f72b5ffd2/inclusive-mobility-a-guide-to-best-practice-on-access-to-pedestrian-and-transport-infrastructure.pdf' },
  dr_fermob_table: { t: 'Fermob Bistro table: H 74 cm, top 60 cm across', u: 'https://www.architonic.com/en/product/fermob-bistro-table-o-60-cm/20064870' },
  dr_fermob_chair: { t: 'Fermob Bistro metal chair: H 82 x 42 x 39 cm (seat height 45 cm per a retailer listing)', u: 'https://www.architonic.com/en/p/fermob-bistro-or-metal-chair-20064707' },
  dr_parasol: { t: 'Tectona Sunbird round parasol: 3 m across, 2.60 m high, 60 mm pole', u: 'https://tectona.net/en_ww/round-parasol-3m-sunbird.html' },
  dr_napoli_dehors: { t: 'Comune di Napoli, canone regulations (C.C. 16/2022) art. 7 c. 3: outdoor tables must leave a passage at least 1 m wide', u: 'https://trasparenza.comune.napoli.it/flex/files/1/5/f/D.072346b2c2c21923fd7b/8___Regolamento_Canone_come_modificato_Delibera_di_C.C._n._16_del_30_05_2022.pdf' },
  dr_gozzo: { t: 'Italian Wikipedia, Gozzo (barca): from 3-4 metres to about ten; open boat with a full keel, oars, an inboard diesel or an outboard', u: 'https://it.wikipedia.org/wiki/Gozzo_(barca)' },
  dr_aprea750: { t: 'Fratelli Aprea Sorrento 7.50 gozzo: length 7.5 m, beam 2.9 m, draft 0.7 m', u: 'https://itboat.com/en/model/16060-fratelli-aprea-sorrento-7-50-jGPaT/for-sale' },
  dr_saver585: { t: 'Saver 585 Open, fibreglass open motorboat: 5.85 m x 2.06 m', u: 'https://www.boat24.com/en/powerboats/saver/saver-585-open/detail/640709/' },
  dr_mooring: { t: 'Wikipedia, Mooring: Mediterranean mooring, stern to the quay on two lines, anchor or fixed mooring ahead', u: 'https://en.wikipedia.org/wiki/Mooring' },
  dr_palinuro: { t: 'Palinuro harbour breakwater extension (Ufficio OO.MM. Napoli): crown wall top +5.00 m, base +0.50 m, slab behind it +2.50 m above mean sea', u: 'https://va.mite.gov.it/File/Documento/360470' },
  dr_portopalo: { t: 'Portopalo harbour breakwater: crown wall 1.50 m wide, concrete cap 5 m wide, sea-side armour slope 3:2 of Antifer blocks of about 12 t (nominal size 1.50 m)', u: 'https://va.mite.gov.it/File/Documento/228970' },
  dr_osm_harbours: { t: 'OpenStreetMap via Overpass (research notes, 25 Nov 2026): Procida breakwaters 265, 203, 82, 80, 72 m; piers up to 134 m, median 44 m; mole widths 7-31 m', u: 'https://www.openstreetmap.org/#map=14/40.7550/14.0150' },
  dr_lateral: { t: 'Wikipedia, Lateral mark (IALA Region A): port marks red, starboard marks green; in a harbour the direction of buoyage is into the harbour from the sea', u: 'https://en.wikipedia.org/wiki/Lateral_mark' },
  dr_lightchar: { t: 'Wikipedia, Light characteristic: Fl, a flash shorter than the dark, under 50 a minute', u: 'https://en.wikipedia.org/wiki/Light_characteristic' },
  dr_gulf_lights: { t: 'Lighthouse Directory, Italy (Gulf of Naples): Nisida EF-2416 green flash every 3 s, 14 m; Pozzuoli Molo Caligoliano green light 11 m on a 7 m round tower painted green', u: 'https://ibiblio.org/lighthouse/itassw.htm' },
  dr_procida_lights: { t: 'Marina Militare, Elenco Fari update 18/22: Procida Marina Grande, Molo di Levante head, E.F. 2364, Fl R 3s, 10 m, 8 M (search summary; page not opened)', u: 'https://www.marina.difesa.it/noi-siamo-la-marina/pilastro-logistico/scientifici/idrografico/Documents/idrografico/documenti/aggiornamenti/2022/Fari_18_22.pdf' },
  dr_fauno: { t: 'Ro-ro ferry Fauno (Procida route): length 69.59 m, breadth 14.03 m', u: 'https://scheepvaartwest.be/CMS/index.php/car-carriers-ro-ro/187-fauno-imo-7717315' },
  dr_deroma: { t: 'Deroma Vaso Siena terracotta pots: 30 size 29.0 cm across x 24.1 cm, 38 size 37.5 x 31.5 cm', u: 'https://www.thegardenstore.sg/terracotta-pots/Vaso-Siena-Terracotta-Deroma' },
  dr_boug: { t: 'Wikipedia, Bougainvillea: thorny scrambler 1-12 m', u: 'https://en.wikipedia.org/wiki/Bougainvillea' },
  dr_ilex: { t: 'Wikipedia, Quercus ilex (holm oak), the evergreen street tree of Italian towns: grown trees 20-27 m', u: 'https://en.wikipedia.org/wiki/Quercus_ilex' },
  dr_osm_lanes: { t: 'OpenStreetMap geometry of Procida and Ponza (research notes): facing buildings 2.5-5 m apart on stepped lanes, a tenth under 2 m', u: 'https://www.openstreetmap.org/#map=14/40.7550/14.0150' },
  dr_art149: { t: 'Regolamento del Codice della Strada (DPR 495/1992) art. 149: bay lines 12 cm wide, white for free bays, blue for paid, yellow for reserved; lines compulsory for bays at 45 and 90 degrees', u: 'https://leggeinchiaro.it/articolo-149-regolamento-codice-strada/' },
  dr_car_bay: { t: 'Comune di Cagliari parking regulation: car bays at least 2.50 x 5.00 m (search summary; the national regulation figures give 5.00 m depth for bays at 90 degrees)', u: 'https://www.comune.cagliari.it/portale/protected/171465/0/def/ref/DOC49214/' },
  dr_moto_bay: { t: 'BusinessOnline, Dimensioni parcheggio moto e scooter: minimum motorcycle and scooter bay 1.40 x 2.50 m', u: 'https://www.businessonline.it/articoli/dimensioni-parcheggio-moto-e-scooter-misure-minime-e-normativa.html' },
  dr_naples_laundry: { t: 'TU Delft thesis on Naples street life: laundry strung across the vicoli (no heights given)', u: 'https://repository.tudelft.nl/file/File_681d3705-a7ae-4b78-8b3b-9b2ed4e11971?preview=1' },
}, {
  stair_blondel: S([0.62, 0.64], 'm', 'dr_dm236', '2 risers + 1 tread'),
  stair_tread_min: S(0.30, 'm', 'dr_dm236', 'least tread of a public stair'),
  stair_width_min: S(1.20, 'm', 'dr_dm236', 'least width of a common stair'),
  ramp_max: S(0.08, '', 'dr_dm236', 'ramps at most 8 %: steeper passages get steps'),
  kerb_h: S(0.10, 'm', 'dr_dm236', 'raised kerb between the promenade and the road'),
  quay_crest: C(1.6, 'm', 'dr_quay_vibo', 'quay edge above mean sea: the top of the sourced +1.20 to +1.60 m (dr_quay_cecina +1.30), so the promenade falls gently from the 2.0 m harbour road', [1.2, 1.6]),
  bollard20: S([0.30, 0.344, 0.33], 'm', 'dr_belli', '20 t bollard: height, head width, base plate'),
  bollard30: S([0.384, 0.394, 0.40], 'm', 'dr_belli', '30 t bollard (ferry mole): height, head width, base plate'),
  bollard_spacing: S(6.5, 'm', 'dr_rapallo', 'minimum spacing of 10-20 t bollards along a marina quay'),
  bench_seat_h: S(0.475, 'm', 'dr_incl_mob', 'middle of 470-480 mm'),
  bench_interval: S(50, 'm', 'dr_incl_mob', 'seats at intervals of no more than 50 m'),
  bench_len: C(1.8, 'm', 'dr_incl_mob', 'ESTIMATE: bench length, not given by the guide', [1.5, 2.0]),
  bench_depth: C(0.45, 'm', 'dr_incl_mob', 'ESTIMATE: seat depth, not given by the guide', [0.40, 0.50]),
  table_size: S([0.74, 0.60], 'm', 'dr_fermob_table', 'bistro table height and top'),
  chair_size: S([0.82, 0.42, 0.39, 0.45], 'm', 'dr_fermob_chair', 'height, width, depth, seat height'),
  parasol_size: S([3.0, 2.6], 'm', 'dr_parasol', 'canopy across, height'),
  cafe_passage: S(1.0, 'm', 'dr_napoli_dehors', 'least free passage beside outdoor tables'),
  gozzo_len: S([3.5, 10], 'm', 'dr_gozzo', 'gozzi run from 3-4 m to about ten'),
  gozzo_beam: S([7.5, 2.9], 'm', 'dr_aprea750', 'a Sorrento gozzo: length and beam (ratio 0.387)'),
  open_boat: S([5.85, 2.06], 'm', 'dr_saver585', 'fibreglass open motorboat: length and beam'),
  med_moor_gap: C(1.2, 'm', 'dr_mooring', 'ESTIMATE: stern of a boat moored stern-to off the quay edge (gangplank reach)', [0.8, 2.0]),
  bw_crown: S([5.0, 2.5], 'm', 'dr_palinuro', 'crown wall top and the walkway slab behind it, above mean sea'),
  bw_widths: S([1.5, 5.0], 'm', 'dr_portopalo', 'crown wall width and concrete cap width'),
  bw_slope: S(1.5, '', 'dr_portopalo', 'sea-side armour slope 3:2 (horizontal over vertical)'),
  bw_block: S(1.5, 'm', 'dr_portopalo', 'Antifer armour blocks of about 12 t, nominal size'),
  harbour_lens: S([265, 72, 134, 7, 31], 'm', 'dr_osm_harbours', 'Procida: longest and shortest mapped breakwater, longest pier, mole widths 7-31 m'),
  harbour_mouth: C(55, 'm', 'dr_fauno', 'ESTIMATE: entrance between the breakwater head and the lee mole, about four ferry beams', [40, 80]),
  light_char: S([3, 11, 3, 10], 's, m', 'dr_gulf_lights', 'green Fl G 3s (Nisida) with the light at 11 m (Pozzuoli); red Fl R 3s at 10 m (Procida Molo di Levante, dr_procida_lights)'),
  light_tower: S([7, 11], 'm', 'dr_gulf_lights', 'Pozzuoli green light: 7 m tower, light at 11 m'),
  light_flash: C(0.5, 's', 'dr_lightchar', 'ESTIMATE: length of each flash; Fl only says the flash is shorter than the dark', [0.2, 1.4]),
  ferry_size: S([69.59, 14.03], 'm', 'dr_fauno', 'ro-ro ferry length and breadth: sets the ramp area on the mole'),
  pot_sizes: S([0.29, 0.241, 0.375, 0.315], 'm', 'dr_deroma', 'small and large terracotta pots: across, high'),
  boug_h: S([1, 12], 'm', 'dr_boug', 'bougainvillea scrambles 1-12 m'),
  quay_tree_h: C(6, 'm', 'dr_ilex', 'ESTIMATE: holm oaks on a quay are pruned far below the 20-27 m of a grown tree', [4, 9]),
  laundry_gap: C(5.5, 'm', 'dr_osm_lanes', 'ESTIMATE: lines only across lanes narrower than about 5 m (stepped lanes measure 2.5-5 m between facing walls)', [4.0, 6.0]),
  parapet_h: C(0.8, 'm', 'dr_dm236', 'ESTIMATE: height above the road of the masonry parapet on cliff roads; DM 236 asks 1.00 m only of stair and terrace parapets', [0.6, 1.0]),
  parapet_w: C(0.45, 'm', 'dr_dm236', 'ESTIMATE: thickness of that parapet', [0.3, 0.6]),
  bankwall_h: C(1.1, 'm', 'dr_dm236', 'ESTIMATE (design): height above the road of the masonry wall at the foot of a road cutting, a little over the cliff parapet (parapet_h); DM 236 asks 1.00 m of stair and terrace parapets', [0.8, 1.5]),
  bankwall_cut: C(1.2, 'm', 'dr_dm236', 'ESTIMATE (design): a cutting gets its wall where the bank 8 m back from the carriageway stands this much above the road; the wall then runs on until the bank falls under 0.6 of it', [0.8, 2.0]),
  bankwall_off: C(0.75, 'm', 'dr_dm236', 'ESTIMATE (design): the wall\'s face stands this far behind the carriageway\'s edge: behind the lamp posts (0.6 m), on the flat shoulder (1 m)', [0.7, 0.9]),
  car_bay: S([2.5, 5.0], 'm', 'dr_car_bay', 'car bay at 90 degrees: width, length'),
  moto_bay: S([1.4, 2.5], 'm', 'dr_moto_bay', 'motorcycle and scooter bay: width, length'),
  bay_line: S(0.12, 'm', 'dr_art149', 'width of the painted bay lines'),
  kiosk_side: C(2.6, 'm', 'dr_napoli_dehors', 'ESTIMATE: side of a square news kiosk on the quay (the canone rules govern kiosks on public ground but give no size)', [2.0, 3.5]),
  booth_len: C(3.0, 'm', 'dr_fauno', 'ESTIMATE: length of a ferry ticket booth at the mole', [2.0, 4.0]),
  shelter_len: C(6.0, 'm', 'dr_fauno', 'ESTIMATE: length of the passenger shelter by the ferry ramp', [4.0, 9.0]),
  stop_len: C(12, 'm', 'dr_art149', 'ESTIMATE: length of the yellow-marked minibus and taxi stop on the quay', [10, 18]),
  laundry_min_h: C(4.2, 'm', 'dr_naples_laundry', 'ESTIMATE: lines hang from the first upper floor up, clear of vans; no measured height found', [3.5, 6.0]),
});

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const DCHUNK = 128;
const HULLS = ['#f3f0e8', '#f3f0e8', '#f3f0e8', '#2b6c8f', '#b5362c', '#f0d9a0', '#2f6b4f', '#27607a'], ACCENTS = ['#b5362c', '#27607a', '#f3f0e8', '#e9c46a', '#1f3a5c', '#2f6b4f'];
const CLOTH = ['#f2efe8', '#f2efe8', '#f2efe8', '#c9d8e6', '#b5362c', '#e9c46a', '#3d6b7a', '#e8c7c0', '#5f7f66', '#2f4a6b'];
const r2 = (v) => Math.round(v * 100) / 100;

export function buildDressing(isl, buildings) {
  const spec = isl.spec, rng = makeRng(spec.seed * 53 + 11), blocked = footprintIndex(buildings);
  const D = { prom: null, walls: [], decks: [], bw: null, lights: [], lamps: [], bays: [], stops: [], ferry: null, boats: [], steps: [], laundry: [], items: [], plants: [], seats: [], paths: [], obstacles: [] };
  const crest = pv('quay_crest'), kerbTop = 0.036 + pv('kerb_h'), [capTop] = [pv('bw_crown')[1]];
  const zones = spec.zones || [];
  const zoneOf = (x, z) => { let best = null, bw = 0; for (const Z of zones) { const d = Math.hypot(x - Z.x, z - Z.z), w = d < Z.r * 0.75 ? 1 : d < Z.r ? 1 - (d - Z.r * 0.75) / (Z.r * 0.25) : 0; if (w > bw) { bw = w; best = Z; } } return bw > 0.35 ? best : null; };
  // buildings by 16 m cell, to find which one stands at a point
  const BG = 16, bgrid = new Map(), bkey = (i, j) => i * 92821 + j;
  for (const b of buildings) { const R = Math.hypot(b.w, b.d) / 2 + 1; for (let i = Math.floor((b.x - R) / BG); i <= Math.floor((b.x + R) / BG); i++) for (let j = Math.floor((b.z - R) / BG); j <= Math.floor((b.z + R) / BG); j++) { const k = bkey(i, j); if (!bgrid.has(k)) bgrid.set(k, []); bgrid.get(k).push(b); } }
  const buildingAt = (x, z, m = 0) => { for (const b of bgrid.get(bkey(Math.floor(x / BG), Math.floor(z / BG))) || []) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * s) <= b.w / 2 + m && Math.abs(dx * s + dz * c) <= b.d / 2 + m) return b; } return null; };
  const carriage = (x, z) => { const r = isl.road(x, z); return r ? r.excess : Infinity; };   // distance beyond the nearest carriageway's edge
  // on a junction's paved outline (js/sim/world/junctions.js: the streets' own shape with rounded inner corners, not the
  // whole disc) or within m of it
  const onDisc = (x, z, m = 0) => isl.junctions.some((J) => Math.abs(J.x - x) < J.r + m && Math.abs(J.z - z) < J.r + m && Math.hypot(J.x - x, J.z - z) < J.r + m && nearJunction(J, x, z, m));
  // the whole disc: parking bays and the stops keep off the junction and its approaches, as before the outlines (no
  // stopping on or close to an intersection)
  const onWholeDisc = (x, z, m = 0) => isl.junctions.some((J) => Math.hypot(J.x - x, J.z - z) < J.r + m);
  const occ = [];   // circles already taken by furniture: [x, z, r]
  const free = (x, z, r) => !occ.some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2] + r);
  const take = (x, z, r, obstacle = true) => { occ.push([x, z, r]); if (obstacle) D.obstacles.push({ x: r2(x), z: r2(z), r: r2(r) }); };
  const item = (t, x, y, z, yaw = 0, extra = {}) => { const o = { t, x: r2(x), y: r2(y), z: r2(z), yaw: Math.round(yaw * 1000) / 1000, ...extra }; D.items.push(o); return o; };

  // ======================= Marina Grande =======================
  const vm = isl.roads.find((r) => r.id === 'via_marina'), hw = vm.width / 2, VP = vm.pts;
  const at = (s) => { let k = 1; while (k < VP.length - 1 && VP[k].s < s) k++; const a = VP[k - 1], b = VP[k], t = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s || 1)));
    const p0 = VP[Math.max(0, k - 2)], p1 = VP[Math.min(VP.length - 1, k + 1)], L = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1, tx = (p1.x - p0.x) / L, tz = (p1.z - p0.z) / L;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, tx, tz, nx: tz, nz: -tx }; };   // n: left of travel, the sea side
  let s0 = VP.find((p) => p.x > 0 && p.y <= 2.05).s + 2, s1 = vm.length - 1.5;
  // the quay edge: a smooth line a little seaward of the natural shore, so the deck covers the beach
  const rows = [];
  for (let s = s0; s <= s1 + 1e-6; s += 2) { const p = at(s); let dc = hw; while (dc < 140 && isl.natural(p.x + p.nx * dc, p.z + p.nz * dc) > 0) dc += 0.5; rows.push({ s, p, dc }); }
  const n = rows.length, win = (i, w, f) => { let v = f === 'max' ? -Infinity : 0, c = 0; for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) { const x = f === 'max' ? rows[k].dc : rows[k].D1; if (f === 'max') v = Math.max(v, x); else { v += x; c++; } } return f === 'max' ? v : v / c; };
  rows.forEach((r, i) => { r.D1 = Math.max(win(i, 6, 'max') + 2.0, hw + 9); });
  rows.forEach((r, i) => { r.D = Math.max(win(i, 8, 'avg'), r.dc + 1.2); r.ex = r.p.x + r.p.nx * r.D; r.ez = r.p.z + r.p.nz * r.D; });
  for (let pass = 0; pass < 4; pass++) for (let i = 1; i < n - 1; i++) { const a = rows[i - 1], b = rows[i + 1], r = rows[i]; r.ex = (a.ex + 2 * r.ex + b.ex) / 4; r.ez = (a.ez + 2 * r.ez + b.ez) / 4; }
  for (const r of rows) { let k = 0; while (k < 40 && isl.natural(r.ex, r.ez) > -0.2) { r.ex += r.p.nx * 0.5; r.ez += r.p.nz * 0.5; k++; } }   // never short of the shore
  // promenade deck: COLS points per row from the road edge (kerb) to the quay edge
  const COLS = 18, colE = (E) => { const f = [0, 0.3, 0.7, 1.2, 1.9, 2.7]; const out = f.map((e) => Math.min(e, E * 0.4)); for (let j = 1; j <= COLS - f.length; j++) out.push(2.7 + (E - 2.7) * j / (COLS - f.length)); return out; };
  const lift = (e) => e < 0.3 ? kerbTop : Math.max(0.03, kerbTop - (e - 0.3) * (kerbTop - 0.03) / 2.2);
  const deckY = (x, z, e) => Math.max(isl.height(x, z), crest) + lift(e);
  D.prom = { cols: COLS, rows: rows.map((r) => {
    const kx = r.p.x + r.p.nx * hw, kz = r.p.z + r.p.nz * hw, E = Math.hypot(r.ex - kx, r.ez - kz), ux = (r.ex - kx) / E, uz = (r.ez - kz) / E, out = [];
    r.k = { x: kx, z: kz, ux, uz, E };
    for (const e of colE(E)) { const x = kx + ux * e, z = kz + uz * e; out.push(r2(x), Math.round(deckY(x, z, e) * 1000) / 1000, r2(z)); }
    return out; }) };
  // where a point on the promenade is: its row, the distance e from the kerb and the deck height there
  const promAt = (x, z) => { let best = null, bd = Infinity; for (const r of rows) { const d = (x - r.p.x) ** 2 + (z - r.p.z) ** 2; if (d < bd) { bd = d; best = r; } }
    const e = (x - best.k.x) * best.k.ux + (z - best.k.z) * best.k.uz; return { r: best, e, y: deckY(x, z, Math.max(0, e)), inside: e > 0 && e < best.k.E }; };
  const promPoint = (i, e) => { const r = rows[Math.max(0, Math.min(n - 1, i))]; return { x: r.k.x + r.k.ux * e, z: r.k.z + r.k.uz * e, r }; };
  D.paths.push({ kind: 'promenade', width: 3, pts: rows.filter((_, i) => i % 3 === 0 || i === n - 1).map((r) => { const e = Math.max(4, r.k.E - 3), x = r.k.x + r.k.ux * e, z = r.k.z + r.k.uz * e; return { x: r2(x), y: r2(deckY(x, z, e)), z: r2(z) }; }) });
  // the water's edge is a wall walkers keep away from: thin boxes just past the quay edge
  const edgeBoxesLater = [];
  const edgeBoxes = (pts) => { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue; D.obstacles.push({ x: r2((a[0] + b[0]) / 2), z: r2((a[1] + b[1]) / 2), hx: r2(L / 2 + 0.3), hz: 0.3, yaw: Math.round(Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 1000) / 1000, edge: true }); } };

  // ---- parapets: a masonry wall along the sea side of the main roads where the cliff falls away below them ----
  { const ph = pv('parapet_h'), pw = pv('parapet_w');
    for (const r of isl.roads) { if (r.lane) continue; let run = [];
      const flush = () => { if (run.length >= 5) { D.walls.push(run.map((p) => p.map(r2))); edgeBoxesLater.push(run.map((p) => [p[0], p[1]])); } run = []; };
      for (let k = 1; k < r.pts.length - 1; k++) { const p = r.pts[k], a = r.pts[k - 1], b = r.pts[k + 1], tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz), nx = -tz / L, nz = tx / L;
        let side = 0; for (const sd of [-1, 1]) { const ex = p.x + nx * sd * (r.width / 2 + 7), ez = p.z + nz * sd * (r.width / 2 + 7); if (isl.coastDist(ex, ez) < 70 && isl.height(ex, ez) < p.y - 2.2) side = sd; }
        const off = r.width / 2 + 0.25 + pw / 2, x = p.x + nx * side * off, z = p.z + nz * side * off;
        if (!side || (r.id === 'via_marina' && p.s > s0 - 12) || onDisc(x, z, 1) || carriage(x, z) < pw / 2 + 0.05) { flush(); continue; }
        if (run.length && Math.hypot(run[run.length - 1][0] - x, run[run.length - 1][1] - z) > 6) flush();
        run.push([x, z, p.y + ph, Math.min(isl.height(x + nx * side * pw, z + nz * side * pw), p.y) - 0.4]); }
      flush(); } }
  // ---- the structures, fitted to the quay line: a ferry mole in the west of the bay, the outer breakwater from its head
  // across the bay's mouth, a lee mole from the east arm (the harbour mouth between their heads), an old jetty ----
  const rowAtX = (x) => rows.reduce((a, r) => (Math.abs(r.p.x - x) < Math.abs(a.p.x - x) ? r : a));
  const rot = (x, z, a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
  const [bwMax, bwMin, pierMax, wMin, wMax] = pv('harbour_lens'), [ferryL, ferryB] = pv('ferry_size');
  const deck = (kind, r, ang, L, W, y) => { const [ux, uz] = rot(r.p.nx, r.p.nz, ang), d = { kind, x: r2(r.ex - ux * 1.5), z: r2(r.ez - uz * 1.5), ux: Math.round(ux * 1e4) / 1e4, uz: Math.round(uz * 1e4) / 1e4, L: L + 1.5, W, y, y0: kind === 'mole' ? crest + 0.05 : y }; D.decks.push(d); return d; };
  const moleRow = rowAtX(72), mole = deck('mole', moleRow, 0.22, Math.round(pierMax * 0.82), Math.round((wMin + wMax) * 0.7), capTop);
  const jettyRow = rowAtX(232), jetty = deck('jetty', jettyRow, -0.12, 36, 3.6, crest);
  const leeRow = rows[n - 4], leeAng = Math.atan2(leeRow.p.nz + leeRow.p.tz, leeRow.p.nx + leeRow.p.tx) - Math.atan2(leeRow.p.nz, leeRow.p.nx), lee = deck('leemole', leeRow, leeAng, 70, 8, crest);
  const deckPt = (d, along, across) => ({ x: d.x + d.ux * along - d.uz * across, z: d.z + d.uz * along + d.ux * across });   // across: to the right of (ux, uz)
  // the outer breakwater: from the ferry mole's head at right angles toward the east arm, armour on the open-sea side
  { const [wallW, capW] = pv('bw_widths'), [wallY] = pv('bw_crown'), slope = pv('bw_slope'), blk = pv('bw_block');
    const head = deckPt(mole, mole.L - capW / 2, 0), lh0 = deckPt(lee, lee.L, 0), gx = lh0.x - head.x, gz = lh0.z - head.z, gl = Math.hypot(gx, gz), ux = gx / gl, uz = gz / gl;
    const bwL = Math.min(bwMax, Math.max(bwMin, gl - pv('harbour_mouth')));
    // the open sea lies on the far side from the basin (the side the quay faces away from)
    const sgn = (-uz * (head.x - moleRow.ex) + ux * (head.z - moleRow.ez)) > 0 ? 1 : -1, sx = -uz * sgn, sz = ux * sgn;
    const blocks = [], brng = makeRng(spec.seed * 7 + 404);
    for (let s = -mole.W / 2 + 1; s <= bwL + 6; s += blk * 0.85) for (let row = 0; row < 7; row++) {
      // down the armour slope from the crown wall's sea face; around the head the blocks wrap the roundhead
      const off = capW / 2 + wallW + 0.4 + row * blk * 0.9, y = wallY - 0.6 - (off - capW / 2 - wallW) / slope + brng.range(-0.25, 0.15);
      if (y < -1.2) break;
      const ss = Math.min(s, bwL), x = head.x + ux * ss + sx * off + brng.range(-0.3, 0.3), z = head.z + uz * ss + sz * off + brng.range(-0.3, 0.3);
      blocks.push([r2(x), r2(y), r2(z), r2(blk * brng.range(0.85, 1.1)), Math.round(brng.range(0, 6.28) * 100) / 100, Math.round(brng.range(-0.35, 0.35) * 100) / 100]);
    }
    for (let k = 0; k < 26; k++) {   // roundhead
      const a = -Math.PI / 2 + (k / 25) * Math.PI, rr = capW / 2 + 1.2 + brng.range(0, 3), ex = head.x + ux * bwL, ez = head.z + uz * bwL, dx = ux * Math.cos(a) * rr + sx * Math.sin(a) * rr, dz = uz * Math.cos(a) * rr + sz * Math.sin(a) * rr;
      for (let ring = 0; ring < 3; ring++) { const f = 1 + ring * 0.55, y = wallY - 1.2 - ring * blk * 1.1 + brng.range(-0.2, 0.2); if (y < -1.2) break; blocks.push([r2(ex + dx * f), r2(y), r2(ez + dz * f), r2(blk * brng.range(0.85, 1.1)), Math.round(brng.range(0, 6.28) * 100) / 100, Math.round(brng.range(-0.35, 0.35) * 100) / 100]); }
    }
    D.bw = { len: r2(bwL), pts: [[r2(head.x - ux * mole.W / 2), r2(head.z - uz * mole.W / 2)], [r2(head.x + ux * bwL), r2(head.z + uz * bwL)]], sx: Math.round(sx * 1e4) / 1e4, sz: Math.round(sz * 1e4) / 1e4, capW, wallW, capY: capTop, wallY, slope, blocks };
    // IALA Region A, entering from the sea: the breakwater head is on the starboard hand (green), the lee mole on the port hand (red)
    const [gP, gH, rP, rH] = pv('light_char'), eh = { x: head.x + ux * (bwL - 2), z: head.z + uz * (bwL - 2) }, lh = deckPt(lee, lee.L - 2.5, 0);
    D.lights.push({ x: r2(eh.x), y: gH, z: r2(eh.z), color: 'G', period: gP, flash: pv('light_flash'), base: capTop });
    D.lights.push({ x: r2(lh.x), y: rH, z: r2(lh.z), color: 'R', period: rP, flash: pv('light_flash'), base: crest });
    D.paths.push({ kind: 'breakwater', width: capW - 1, pts: [0, bwL - 4].map((s) => ({ x: r2(head.x + ux * s), y: capTop, z: r2(head.z + uz * s) })) });
    // walkers keep off the armour: a wall along the crown wall's line, and the basin-side drop
    for (const off of [capW / 2 + wallW / 2, -capW / 2 - 0.3]) edgeBoxes([[head.x + sx * off, head.z + sz * off], [head.x + ux * bwL + sx * off, head.z + uz * bwL + sz * off]]);
  }
  // the ferry's ramp area: on the mole's basin-side face, as long as the ferry is broad, with room to queue behind it
  { const across = (mole.W / 2 - 9) * (D.bw.pts[1][0] > mole.x ? 1 : -1) * (mole.ux * 0 + 1), mid = deckPt(mole, mole.L * 0.55, 0);
    const side = Math.sign((D.bw.pts[1][0] - mole.x) * -mole.uz + (D.bw.pts[1][1] - mole.z) * mole.ux) || 1, c = deckPt(mole, mole.L * 0.55, side * (mole.W / 2 - 9));
    D.ferry = { x: r2(c.x), z: r2(c.z), yaw: Math.round(Math.atan2(mole.ux, mole.uz) * 1000) / 1000, w: r2(ferryB + 2), l: 18, side, y: capTop }; void across; void mid; }
  for (const d of D.decks) {
    D.paths.push({ kind: d.kind === 'jetty' ? 'jetty' : 'mole', width: Math.min(d.W - 1, 6), pts: [1.5, d.L - 1].map((a) => { const p = deckPt(d, a, 0); return { x: r2(p.x), y: a < 15 && d.kind === 'mole' ? r2(d.y0) : d.y, z: r2(p.z) }; }) });
    for (const sd of [-1, 1]) edgeBoxes([[deckPt(d, 1.5, sd * (d.W / 2 + 0.3)).x, deckPt(d, 1.5, sd * (d.W / 2 + 0.3)).z], [deckPt(d, d.L, sd * (d.W / 2 + 0.3)).x, deckPt(d, d.L, sd * (d.W / 2 + 0.3)).z]]);
    edgeBoxes([[deckPt(d, d.L + 0.3, -d.W / 2).x, deckPt(d, d.L + 0.3, -d.W / 2).z], [deckPt(d, d.L + 0.3, d.W / 2).x, deckPt(d, d.L + 0.3, d.W / 2).z]]);
  }
  const inDeck = (x, z, m = 0) => D.decks.some((d) => { const dx = x - d.x, dz = z - d.z, a = dx * d.ux + dz * d.uz, c = -dx * d.uz + dz * d.ux; return a > -m && a < d.L + m && Math.abs(c) < d.W / 2 + m; })
    || (D.bw && (() => { const [p, q] = D.bw.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, dx = x - p[0], dz = z - p[1], a = dx * ux + dz * uz, c = dx * D.bw.sx + dz * D.bw.sz; return a > -m && a < L + 6 + m && c > -D.bw.capW / 2 - m && c < D.bw.capW / 2 + D.bw.wallW + 12 + m; })());
  for (const run of edgeBoxesLater) edgeBoxes(run);
  // quay edge, minus the stretches where the moles stand
  edgeBoxes(rows.map((r) => [r.ex + r.p.nx * 0.3, r.ez + r.p.nz * 0.3]).filter(([x, z]) => !inDeck(x, z, 0.5)));

  // ---- bollards along the quay edge and the decks (20 t; 30 t on the ferry mole) ----
  const bSp = pv('bollard_spacing'), bollards = [];
  const addBollard = (x, z, y, big = false) => { const t = big ? 'bollard30' : 'bollard'; item(t, x, y, z, 0); bollards.push({ x, z, y }); take(x, z, (big ? pv('bollard30')[2] : pv('bollard20')[2]) * 0.72); };
  { let acc = bSp / 2; for (let i = 1; i < n; i++) { const a = rows[i - 1], b = rows[i], L = Math.hypot(b.ex - a.ex, b.ez - a.ez); acc += L; if (acc < bSp) continue; acc = 0;
      const x = b.ex - b.k.ux * 0.45, z = b.ez - b.k.uz * 0.45; if (inDeck(x, z, 2)) continue; addBollard(x, z, deckY(x, z, b.k.E)); } }
  for (const d of D.decks) for (let a = 8; a < d.L - 1; a += d.kind === 'mole' ? 13 : bSp) for (const sd of [-1, 1]) { const p = deckPt(d, a, sd * (d.W / 2 - 0.45)), y = d.kind === 'mole' ? (a < 15 ? d.y0 + (d.y - d.y0) * a / 15 : d.y) : d.y; addBollard(p.x, p.z, y, d.kind === 'mole'); }
  // pole-top lanterns down the middle of the jetty and the moles (the lamp module's mounting height, spacing and
  // brightness class for a quay promenade): they light their decks at night with pools like the street lamps'
  D.lamps = [];
  for (const d of D.decks) { const h = pv('pole_h'), step = h * pv('lamp_spacing_ratio') * 1.05;
    for (let a = d.kind === 'jetty' ? 9 : 14; a < d.L - 3; a += step) { const p = deckPt(d, a, d.kind === 'mole' ? -d.W / 2 + 2.5 : 0), y = d.kind === 'mole' && a < 15 ? d.y0 + (d.y - d.y0) * a / 15 : d.y;
      D.lamps.push({ x: r2(p.x), y: r2(y), z: r2(p.z), h, lux: pv('lux_p')[d.kind === 'jetty' ? 2 : 1], cls: d.kind === 'jetty' ? 'P3' : 'P2', kind: 'deck', deck: D.decks.indexOf(d), pool: true }); take(p.x, p.z, 0.25); D.obstacles.push({ x: r2(p.x), z: r2(p.z), r: 0.2 }); } }
  // the breakwater's inner face, where the larger boats lie
  const bwInner = []; { const [p, q] = D.bw.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L;
    for (let a = D.decks[0].W + 6; a < L - 12; a += bSp * 2) { const x = p[0] + ux * a - D.bw.sx * (D.bw.capW / 2 - 0.45), z = p[1] + uz * a - D.bw.sz * (D.bw.capW / 2 - 0.45); addBollard(x, z, D.bw.capY); bwInner.push({ x, z, ux, uz }); } }

  // ---- Nico's hire hut at the root of the old jetty (the story bible's place, about 232, -772): a timber hut (drawn
  // as a kiosk) and beside it, along the walk, a rack where the four hire scooters stand nose to the road (the
  // rideable ones: js/game/systems/rides.js); the furniture placed below keeps clear of both. D.hire also lists the
  // jetty berths freed for the three hire gozzi (filled where the jetty's boats are moored, below) ----
  { const ks = pv('kiosk_side'), hx = 232, hz = -772.4, hp = promAt(hx, hz), k = hp.r.k, yaw = Math.atan2(k.ux, k.uz), ax = k.uz, az = -k.ux;   // along the walk, westward
    item('kiosk', hx, hp.y, hz, yaw, { hut: true }); take(hx, hz, ks * 0.75); D.obstacles.push({ x: hx, z: hz, hx: r2(ks / 2), hz: r2(ks / 2), yaw: Math.round(yaw * 1000) / 1000 });
    D.hire = { hut: { x: hx, y: r2(hp.y), z: hz, yaw: Math.round(yaw * 1000) / 1000 }, rack: [], berths: [] };
    for (let i = 0; i < 4; i++) { const o = ks / 2 + 1.0 + i * 1.05, x = hx + ax * o, z = hz + az * o, pa = promAt(x, z);
      D.hire.rack.push({ x: r2(x), y: r2(pa.y), z: r2(z), yaw: Math.round(Math.atan2(k.uz, -k.ux) * 1000) / 1000 }); take(x, z, 0.75, false); } }
  // ---- quay trees between the harbour-front lamps, benches facing the sea every bench_interval, cafes opposite bars ----
  const treeH = pv('quay_tree_h');
  const tree = (p, e) => { const y = deckY(p.x, p.z, e), h = treeH * rng.range(0.85, 1.12), cr = h * 0.36;
    item('tree', p.x, y, p.z, rng.range(0, 6.28), { h: r2(h) }); take(p.x, p.z, 0.35); D.obstacles.push({ x: r2(p.x), z: r2(p.z), r: 0.35 });
    for (let k = 0; k < 5; k++) { const ang = k * 1.26 + rng.range(0, 0.8), dd = k ? cr * rng.range(0.3, 0.55) : 0; D.plants.push({ t: 'tree', x: r2(p.x + Math.cos(ang) * dd), y: r2(y + h - cr * 0.55 + rng.range(-0.2, 0.35)), z: r2(p.z + Math.sin(ang) * dd), yaw: r2(rng.range(0, 6.28)), w: r2(cr * rng.range(0.6, 0.78)), h: r2(cr * rng.range(0.5, 0.62)), d: r2(cr * rng.range(0.6, 0.78)) }); } };
  // ---- the promenade is zoned across its width (e: metres out from the kerb; E: the width at that row) ----
  //   road side   parking bays at 90 degrees, cars and scooters in groups with a tree pit between groups, and the
  //               minibus and taxi stop near the ferry mole; where the quay is narrow, a row of trees by the kerb
  //   the walk    pole-top lamps (class P2, the lamp module's height and spacing), cafe sets opposite the bars, kiosks
  //   water side  quay trees with benches facing the sea between them, then the bollards on the edge
  const [cbW, cbL] = pv('car_bay'), [mbW, mbL] = pv('moto_bay'), bayE0 = 1.6, bayE1 = bayE0 + cbL, wide = (r) => r.k.E >= bayE1 + 12;
  const walkE = (r) => (wide(r) ? bayE1 + 1.4 : r.k.E >= bayE0 + mbL + 12 ? bayE0 + mbL + 1.2 : Math.min(3.6, r.k.E / 2));   // just past the bays
  const lampH = pv('pole_h'), lampStep = lampH * pv('lamp_spacing_ratio') * 1.05, bl = pv('bench_len'), bd = pv('bench_depth');
  const bench = (p, e, r) => { const yaw = Math.atan2(r.k.ux, r.k.uz), y = deckY(p.x, p.z, e); item('bench', p.x, y, p.z, yaw); take(p.x, p.z, bl / 2, false);
    D.obstacles.push({ x: r2(p.x), z: r2(p.z), hx: r2(bl / 2), hz: r2(bd / 2 + 0.1), yaw: Math.round(yaw * 1000) / 1000 });
    for (const o of [-0.55, 0, 0.55]) D.seats.push({ x: r2(p.x + Math.cos(yaw) * o), y: r2(y + pv('bench_seat_h')), z: r2(p.z - Math.sin(yaw) * o), yaw: Math.round(yaw * 1000) / 1000, kind: 'bench' }); };
  // cafes: harbour-zone buildings with shops facing via_marina put tables on the promenade across the road, on the walk
  const [tH, tD] = pv('table_size'), [, chW, chD, chSeat] = pv('chair_size'), pass = pv('cafe_passage');
  const cafeSet = (x, y, z, yaw, chairs, parasol, yAt = (cx, cz) => promAt(cx, cz).y) => {
    item('table', x, y, z, yaw); item('lantern', x, y + tH, z, 0); take(x, z, tD / 2 + 0.75);
    for (let k = 0; k < chairs; k++) { const a = yaw + k * (2 * Math.PI / chairs), cx = x + Math.sin(a) * 0.62, cz = z + Math.cos(a) * 0.62, face = a + Math.PI, cy = yAt(cx, cz); item('chair', cx, cy, cz, face); D.seats.push({ x: r2(cx), y: r2(cy + chSeat), z: r2(cz), yaw: Math.round(face * 1000) / 1000, kind: 'cafe' }); }
    if (parasol) item('umbrella', x, y, z, yaw);
  };
  const shopFront = (b) => { const s = Math.sin(b.yaw), c = Math.cos(b.yaw); return { x: b.x + s * (b.d / 2 + 0.2), z: b.z + c * (b.d / 2 + 0.2), nx: s, nz: c }; };
  const bars = buildings.filter((b) => b.shops && b.kind === 'harbour').map((b) => ({ b, f: shopFront(b) })).filter(({ f }) => { const r = isl.road(f.x + f.nx, f.z + f.nz); return r && r.road.id === 'via_marina' && r.excess < 1.5; });
  const cafeRows = new Set();
  for (const { b, f } of bars) {
    if (rng.next() > 0.92) continue;
    const pa = promAt(f.x + f.nx * (vm.width + 3), f.z + f.nz * (vm.width + 3)), i0 = rows.indexOf(pa.r); if (!pa.r || pa.r.s < s0 + 4 || pa.r.s > s1 - 4) continue;
    const sets = Math.max(3, Math.min(6, Math.floor(b.w / 2.2))), parasol = rng.next() < 0.85;
    for (let k = 0; k < sets; k++) {
      const i = i0 + Math.round((k - (sets - 1) / 2) * 1.3); if (i < 1 || i >= n - 1) continue;
      const e = walkE(rows[i]) + 1.4 + (k % 2) * 0.3, p = promPoint(i, e);
      if (!free(p.x, p.z, 1.0) || inDeck(p.x, p.z, 3) || p.r.k.E < e + 3.5) continue;
      const yaw = Math.atan2(p.r.k.ux, p.r.k.uz) + (k % 2 ? 0.4 : -0.3);
      cafeSet(p.x, deckY(p.x, p.z, e), p.z, yaw, k % 3 === 2 ? 2 : 4, parasol); cafeRows.add(i);
    }
  }
  // the minibus and taxi stop: on the road side by the ferry mole's root, a yellow lay-by and two taxi bays
  const moleI = rows.indexOf(moleRow), stopL = pv('stop_len');
  // walk along the kerb, laying out what stands on the road side; `at(i, along)` is a point on the kerb line
  const kerbS = [0]; for (let i = 1; i < n; i++) kerbS.push(kerbS[i - 1] + Math.hypot(rows[i].k.x - rows[i - 1].k.x, rows[i].k.z - rows[i - 1].k.z));
  const kerbAt = (s) => { let i = 1; while (i < n - 1 && kerbS[i] < s) i++; const a = rows[i - 1], b = rows[i], t = Math.min(1, Math.max(0, (s - kerbS[i - 1]) / (kerbS[i] - kerbS[i - 1] || 1)));
    const tx = b.k.x - a.k.x, tz = b.k.z - a.k.z, tl = Math.hypot(tx, tz) || 1; return { x: a.k.x + tx * t, z: a.k.z + tz * t, ux: a.k.ux + (b.k.ux - a.k.ux) * t, uz: a.k.uz + (b.k.uz - a.k.uz) * t, tx: tx / tl, tz: tz / tl, r: t < 0.5 ? a : b, i: t < 0.5 ? i - 1 : i }; };
  const bayOK = (k, w, e0, e1) => { for (const [a2, e] of [[-w / 2, e0], [w / 2, e0], [-w / 2, e1], [w / 2, e1], [0, (e0 + e1) / 2]]) { const x = k.x + k.tx * a2 + k.ux * e, z = k.z + k.tz * a2 + k.uz * e; if (inDeck(x, z, 2) || onWholeDisc(x, z, 1) || !free(x, z, 0.3)) return false; } return k.r.k.E >= e1 + 12; };
  const bay = (k, kind, w, l, e0, list) => { const e = e0 + l / 2, x = k.x + k.ux * e, z = k.z + k.uz * e, y = deckY(x, z, e), yaw = Math.atan2(-k.uz, k.ux);
    list.push({ x: r2(x), z: r2(z), y: r2(y), yaw: Math.round(yaw * 1000) / 1000, kind, w, l }); take(x, z, Math.min(w, l) / 2, false); };
  { let sm = kerbS[Math.max(0, moleI)] + 16; while (sm < kerbS[Math.max(0, moleI)] + 160 && !(bayOK(kerbAt(sm), stopL, bayE0, bayE0 + 3) && bayOK(kerbAt(sm + stopL / 2 + 6), 5, bayE0, bayE1))) sm += 4;   // the first room east of the mole's root
    const k = kerbAt(sm); if (bayOK(k, stopL, bayE0, bayE0 + 3) && bayOK(kerbAt(sm + stopL / 2 + 6), 5, bayE0, bayE1)) {
      // the stop runs along the kerb: a 3 m lay-by `stopL` long; the taxi bays (car size) right after it
      const e = bayE0 + 1.5, x = k.x + k.ux * e, z = k.z + k.uz * e; D.stops.push({ x: r2(x), z: r2(z), y: r2(deckY(x, z, e)), yaw: Math.round(Math.atan2(-k.tz, k.tx) * 1000) / 1000, kind: 'bus', w: 3, l: stopL });
      item('sign', x + k.ux * 1.9, deckY(x + k.ux * 1.9, z + k.uz * 1.9, e + 1.9), z + k.uz * 1.9, Math.atan2(-k.ux, -k.uz)); take(x, z, 1.5, false);
      for (const off of [stopL / 2 + 4.5, stopL / 2 + 7.0]) { const kk = kerbAt(sm + off); bay(kk, 'taxi', cbW, cbL, bayE0, D.stops); }
    } }
  // bays in groups along the kerb, a tree pit between groups; a row of kerb trees where the quay is too narrow
  { let s = 6, group = 0, kind = 'car', left = 0;
    while (s < kerbS[n - 1] - 6) {
      const k = kerbAt(s);
      if (left <= 0) {   // start a new group (or leave a gap with a tree pit)
        if (group > 0 && bayOK(k, 2.5, bayE0, bayE1)) { const e = bayE0 + cbL / 2, p = { x: k.x + k.ux * e, z: k.z + k.uz * e }; tree(p, e); s += 2.6; group = 0; continue; }
        kind = rng.next() < 0.75 ? 'car' : 'scooter'; left = kind === 'car' ? rng.int(4, 7) : rng.int(6, 10); group++;
      }
      const w = kind === 'car' ? cbW : mbW, l = kind === 'car' ? cbL : mbL, kc = kerbAt(s + w / 2);
      if (bayOK(kc, w, bayE0, bayE0 + l) && !cafeRows.has(kc.i)) { bay(kc, kind, w, l, bayE0, D.bays); left--; s += w; }
      else { left = 0; group = 0; s += 2; }
    } }
  // kerb trees where there are no bays: between the harbour-front street lamps
  const lamps = placeLamps(isl, blocked).filter((l) => !l.wall && Math.hypot(l.x - vm.pts[0].x, l.z - vm.pts[0].z) < vm.length + 50);
  for (const l of lamps) take(l.x, l.z, 0.25, false);
  const harbourLamps = lamps.filter((l) => { const pa = promAt(l.x, l.z); return pa.inside && pa.e < 1.5 && pa.r.s > s0 + 1 && pa.r.s < s1 - 1; }).sort((a, b) => promAt(a.x, a.z).r.s - promAt(b.x, b.z).r.s);
  for (let i = 0; i < harbourLamps.length - 1; i++) {
    const a = harbourLamps[i], b = harbourLamps[i + 1], pa = promAt((a.x + b.x) / 2, (a.z + b.z) / 2), p = promPoint(rows.indexOf(pa.r), 2.2);
    if (Math.hypot(a.x - b.x, a.z - b.z) > 30 || inDeck(p.x, p.z, 3) || wide(pa.r) || !free(p.x, p.z, 0.8)) continue;
    tree(p, 2.2);
  }
  // the walk: pole-top lamps at the lamp module's mounting height and spacing, class P2 (a quay promenade)
  { let next = lampStep / 2, prev = null;
    for (let i = 1; i < n - 1; i++) { const r = rows[i]; if (r.s < s0 + next) continue; const e = walkE(r), p = promPoint(i, e);
      if (inDeck(p.x, p.z, 3) || !free(p.x, p.z, 0.6) || (prev && Math.hypot(p.x - prev.x, p.z - prev.z) < lampStep)) continue; prev = p;
      D.lamps.push({ x: r2(p.x), y: r2(deckY(p.x, p.z, e)), z: r2(p.z), h: lampH, lux: pv('lux_p')[1], cls: 'P2', kind: 'promenade', pool: false }); take(p.x, p.z, 0.4); D.obstacles.push({ x: r2(p.x), z: r2(p.z), r: 0.2 });
      next = r.s - s0 + lampStep; } }
  // kiosks on the widest stretches of the walk
  { const order = rows.map((r, i) => i).filter((i) => wide(rows[i]) && i > 4 && i < n - 4).sort((a, b) => rows[b].k.E - rows[a].k.E), kiosks = []; const ks = pv('kiosk_side');
    for (const i of order) { if (kiosks.length >= 2) break; if (kiosks.some((j) => Math.abs(rows[j].s - rows[i].s) < 90)) continue; const e = walkE(rows[i]) + 4.5, p = promPoint(i, e);
      if (inDeck(p.x, p.z, 6) || !free(p.x, p.z, ks * 0.75)) continue; const yaw = Math.atan2(-rows[i].k.ux, -rows[i].k.uz);
      item('kiosk', p.x, deckY(p.x, p.z, e), p.z, yaw); take(p.x, p.z, ks * 0.75); D.obstacles.push({ x: r2(p.x), z: r2(p.z), hx: r2(ks / 2), hz: r2(ks / 2), yaw: Math.round(yaw * 1000) / 1000 }); kiosks.push(i); } }
  // ferry ticket booths and a passenger shelter on the mole, by its root, on the side away from the ramp area
  { const bl2 = pv('booth_len'), sl = pv('shelter_len'), side = -D.ferry.side, yawM = Math.atan2(mole.ux, mole.uz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    const spot = (a, c) => { const p = deckPt(mole, a, c), y = a < 15 ? mole.y0 + (mole.y - mole.y0) * a / 15 : mole.y; return { ...p, y }; };
    for (const [a, t, len] of [[19, 'booth', bl2], [23.5, 'booth', bl2], [31, 'shelter', sl]]) { const p = spot(a, side * (mole.W / 2 - 3.2));
      item(t, p.x, p.y, p.z, yawM); take(p.x, p.z, len / 2); D.obstacles.push({ x: r2(p.x), z: r2(p.z), hx: r2(len / 2), hz: 1.1, yaw: Math.round((yawM - Math.PI / 2) * 1000) / 1000 });
      if (t === 'shelter') for (const o of [-1.6, -0.55, 0.55, 1.6]) { const fx = Math.sin(yawM), fz = Math.cos(yawM), rx = Math.cos(yawM), rz = -Math.sin(yawM); D.seats.push({ x: r2(p.x + rx * o - fx * 0.55), y: r2(p.y + pv('bench_seat_h')), z: r2(p.z + rz * o - fz * 0.55), yaw: Math.round(yawM * 1000) / 1000, kind: 'bench' }); } } }
  // the water side: where the quay is wide, quay trees with benches facing the sea between them
  { let acc = 0, k = 0; for (let i = 1; i < n - 1; i++) { const r = rows[i], E = r.k.E; acc += 2; if (acc < lampStep / 4) continue; acc = 0; k++;
      if (E < 17) continue; const e = E - 6.5, p = promPoint(i, e); if (inDeck(p.x, p.z, 4) || !free(p.x, p.z, 1.0)) continue;
      if (k % 2) tree(p, e); else bench(p, e, r); } }
  // and on the narrow stretches, benches on the walk facing the sea, at most bench_interval apart
  { let last = -Infinity;
    for (let i = 2; i < n - 2; i++) { const r = rows[i]; if (wide(r) || r.s - last < pv('bench_interval') * 0.55) continue; const e = Math.min(4.2, r.k.E - 3), p = promPoint(i, e);
      if (!free(p.x, p.z, 1.1) || inDeck(p.x, p.z, 3)) continue; let near = false; for (const c of cafeRows) if (Math.abs(c - i) < 5) near = true; if (near) continue;
      bench(p, e, r); last = r.s; }
  }
  // cafes in the squares: town and harbour shops whose fronts open onto paved ground off the carriageways put out a few
  // tables, each set (with its chairs) a free passage away from the carriageway, on ground near level
  const setR = 0.62 + chD / 2 + 0.1;
  for (const b of buildings) {
    if (!b.shops || (b.kind !== 'town' && b.kind !== 'harbour') || rng.next() > 0.35) continue;
    const f = shopFront(b), tx = Math.cos(b.yaw), tz = -Math.sin(b.yaw); let placed = 0;
    for (const along of [0, 2.3, -2.3]) for (const d of [setR + 0.6, setR + 1.4]) {
      if (placed >= 2) break;
      const x = f.x + f.nx * d + tx * along, z = f.z + f.nz * d + tz * along, h = isl.height(x, z);
      if (carriage(x, z) < setR + pass || onWholeDisc(x, z, setR + pass) || blocked(x, z, setR) || promAt(x, z).inside || !free(x, z, setR)) continue;
      let flat = true; for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(isl.height(x + ox, z + oz) - h) > 0.12) flat = false; if (!flat) continue;
      cafeSet(x, h, z, Math.atan2(f.nx, f.nz) + rng.range(-0.4, 0.4), rng.next() < 0.3 ? 2 : 4, rng.next() < 0.7, (cx, cz) => isl.height(cx, cz)); placed++; break;
    }
  }

  // ---- boats: Mediterranean moored stern-to along the quay in groups, alongside the jetty, larger ones on the
  // breakwater's inner face, a few on moorings in the basin ----
  const [gLo, gHi] = pv('gozzo_len'), [gL, gB] = pv('gozzo_beam'), [oL, oB] = pv('open_boat'), gap = pv('med_moor_gap');
  const boatOf = (kind) => { const L = kind === 'cabin' ? rng.range(7.2, Math.min(9.2, gHi)) : kind === 'open' ? oL * rng.range(0.82, 1.05) : rng.range(Math.max(4.6, gLo), gL);
    return { kind, L: r2(L), B: r2(kind === 'open' ? L * oB / oL : L * gB / gL), hull: rng.pick(kind === 'open' ? ['#f3f0e8', '#f3f0e8', '#e6e2d8', '#27607a'] : HULLS), accent: rng.pick(ACCENTS), ph: r2(rng.range(0, 6.28)) }; };
  const kindRoll = () => { const u = rng.next(); return u < 0.55 ? 'gozzo' : u < 0.8 ? 'open' : 'cabin'; };
  const nearestBollard = (x, z, maxD) => { let best = null, bd = maxD; for (const b of bollards) { const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } } return best; };
  const moor = (bt, x, z, yaw, sternTo, shore) => {
    const fx = Math.cos(yaw), fz = -Math.sin(yaw), rx = -fz, rz = fx; Object.assign(bt, { x: r2(x), z: r2(z), yaw: Math.round(yaw * 1000) / 1000, lines: [] });
    const fb = bt.kind === 'open' ? 0.62 : 0.78;   // gunwale height above the water at the stern
    const cleats = sternTo ? [[-bt.L / 2 + 0.25, -bt.B * 0.32], [-bt.L / 2 + 0.25, bt.B * 0.32]] : [[-bt.L / 2 + 0.6, 0], [bt.L / 2 - 0.6, 0]];
    for (const [a, c] of cleats) {
      const cx = x + fx * a + rx * c, cz = z + fz * a + rz * c, tgt = shore(cx, cz);
      if (tgt) bt.lines.push([r2(cx), r2(fb), r2(cz), r2(tgt.x), r2(tgt.y + 0.22), r2(tgt.z)]);
    }
    D.boats.push(bt); D.obstacles.push({ x: r2(x), z: r2(z), hx: r2(bt.L / 2), hz: r2(bt.B / 2), yaw: Math.round(yaw * 1000) / 1000, boat: true });
  };
  const shoreAt = (cx, cz) => { const b = nearestBollard(cx, cz, 5.5); if (b) return b; const pa = promAt(cx, cz), r = pa.r; return { x: r.ex - r.k.ux * 0.3, z: r.ez - r.k.uz * 0.3, y: crest }; };
  { // along the promenade quay
    let i = 3; const ends = 4;
    while (i < n - ends) {
      const group = rng.int(3, 8);
      for (let g = 0; g < group && i < n - ends; g++) {
        const r = rows[i], bt = boatOf(kindRoll()), ox = r.ex, oz = r.ez, nx = r.k.ux, nz = r.k.uz;
        const cx = ox + nx * (gap + bt.L / 2), cz = oz + nz * (gap + bt.L / 2);
        if (inDeck(cx, cz, bt.B + 1.5) || inDeck(ox, oz, 3)) { i += 2; continue; }
        moor(bt, cx, cz, Math.atan2(-nz, nx) + rng.range(-0.05, 0.05), true, shoreAt);
        // the next berth: this boat's beam and a fender's gap along the edge (rows are 2 m apart along the road)
        let along = 0, j = i; while (j < n - 1 && along < bt.B / 2 + 0.55 + 1.2) { along += Math.hypot(rows[j + 1].ex - rows[j].ex, rows[j + 1].ez - rows[j].ez); j++; } i = Math.max(i + 1, j);
      }
      i += rng.int(2, 7);
    }
    // alongside the jetty, both sides
    // (the west side is the hire's: its first three berths are the hire gozzi's, D.hire.berths, the boats drawn by the
    // rides; the water beyond them is left clear, so the outermost gozzo can leave and come back past the jetty's head)
    for (const sd of [-1, 1]) for (let a = 7; a < jetty.L - 4; a += 0) { const bt = boatOf(rng.next() < 0.7 ? 'gozzo' : 'open'), p = deckPt(jetty, a + bt.L / 2, sd * (jetty.W / 2 + bt.B / 2 + 0.35)), yaw = Math.atan2(-jetty.uz, jetty.ux) + rng.range(-0.03, 0.03);
      if (sd < 0 && D.hire && D.hire.berths.length < 3) { const q = deckPt(jetty, a + 3.25, sd * (jetty.W / 2 + 3.1 / 2 + 0.35)), st = deckPt(jetty, a + 3.25, sd * (jetty.W / 2 - 0.5)); D.hire.berths.push({ x: r2(q.x), z: r2(q.z), yaw: Math.round(Math.atan2(-jetty.uz, jetty.ux) * 1000) / 1000, step: { x: r2(st.x), y: jetty.y, z: r2(st.z) } }); }
      else if (!(sd < 0 && D.hire)) moor(bt, p.x, p.z, yaw, false, (cx, cz) => nearestBollard(cx, cz, 7));
      a += bt.L + rng.range(0.8, 3.5); }
    // stern-to along the breakwater's inner face (bigger boats)
    for (const q of bwInner) { if (rng.next() < 0.35) continue; const bt = boatOf(rng.next() < 0.6 ? 'cabin' : 'gozzo'), cx = q.x - D.bw.sx * (0.45 + gap + bt.L / 2), cz = q.z - D.bw.sz * (0.45 + gap + bt.L / 2); moor(bt, cx, cz, Math.atan2(D.bw.sz, -D.bw.sx), true, (x, z) => nearestBollard(x, z, 7)); }
    // a few on moorings in the middle of the basin
    const [bp, bq] = D.bw.pts;
    for (let k = 0; k < 6; k++) { const t = rng.range(0.25, 0.8), x = bp[0] + (bq[0] - bp[0]) * t - D.bw.sx * rng.range(28, 55), z = bp[1] + (bq[1] - bp[1]) * t - D.bw.sz * rng.range(28, 55); if (isl.natural(x, z) > -1.5 || inDeck(x, z, 8) || D.boats.some((o) => Math.hypot(o.x - x, o.z - z) < 12)) continue; moor(boatOf(kindRoll()), x, z, rng.range(-0.4, 0.4) + Math.atan2(-D.bw.sz, D.bw.sx) + Math.PI * 0.5, false, () => null); }
  }

  // ======================= stepped passages =======================
  // Straight passages between two street edges where the ground climbs faster than a ramp may (DM 236: 8 %) and the
  // corridor is clear of buildings, carriageways and junctions. Risers from the 2a + p rule; treads at least the
  // flight's tread, longer where the ground is level (landings); every tread stays above the ground under it.
  { const [bLo, bHi] = pv('stair_blondel'), blond = (bLo + bHi) / 2, pMin = pv('stair_tread_min'), wMin = pv('stair_width_min'), gMin = pv('ramp_max');
    const ends = [];
    for (const r of isl.roads) { for (let k = 1; k < r.pts.length - 1; k++) { const p = r.pts[k]; if (!zoneOf(p.x, p.z)) continue; if (k % 1) continue;
      const a = r.pts[k - 1], b = r.pts[k + 1], tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz), nx = -tz / L, nz = tx / L;
      for (const sd of [-1, 1]) { const x = p.x + nx * sd * (r.width / 2 + 0.15), z = p.z + nz * sd * (r.width / 2 + 0.15); if (onDisc(x, z, 0.5)) continue; ends.push({ r, s: p.s, x, z, y: p.y, nx: nx * sd, nz: nz * sd }); } } }
    const G = 24, eg = new Map(); for (const e of ends) { const k = Math.floor(e.x / G) * 1000 + Math.floor(e.z / G); if (!eg.has(k)) eg.set(k, []); eg.get(k).push(e); }
    const profile = (a, b, W) => { const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, vx = -uz, vz = ux, prof = [];
      // quick rejection on the middle and quarter points first
      for (const f of [0.5, 0.25, 0.75]) { const x = a.x + dx * f, z = a.z + dz * f; if (blocked(x, z, W / 2) || carriage(x, z) < W / 2 + 0.3) return null; }
      for (let s = 0; s <= L + 1e-6; s += 0.25) { let hmax = -1e9, hmin = 1e9;
        for (let w = -W / 2 - 0.25; w <= W / 2 + 0.26; w += (W + 0.5) / 4) { const x = a.x + ux * s + vx * w, z = a.z + uz * s + vz * w;
          if (blocked(x, z, 0.05) || isl.natural(x, z) < 1.5) return null;
          if (s > 0.8 && s < L - 0.8 && (carriage(x, z) < 0.4 || onDisc(x, z, 0.3))) return null;
          const h = isl.height(x, z); hmax = Math.max(hmax, h); hmin = Math.min(hmin, h); }
        prof.push([hmax, hmin]); }
      return prof; };
    const found = [];
    for (const a of ends) { const gi = Math.floor(a.x / G), gj = Math.floor(a.z / G);
      for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) for (const b of eg.get((gi + di) * 1000 + gj + dj) || []) {
        if (b.y <= a.y + 0.6 || (b.r === a.r && Math.abs(b.s - a.s) < 60)) continue;
        const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 6 || L > 90) continue;
        const g = (b.y - a.y) / L; if (g < gMin || g > 0.55) continue;
        if ((dx * a.nx + dz * a.nz) / L < 0.7 || (-dx * b.nx - dz * b.nz) / L < 0.7) continue;
        found.push({ a, b, L, g });
      } }
    found.sort((p, q) => (q.b.y - q.a.y) - (p.b.y - p.a.y));
    const picked = [];
    for (const f of found) {
      const mx = (f.a.x + f.b.x) / 2, mz = (f.a.z + f.b.z) / 2; if (picked.some((p) => Math.hypot(p.mx - mx, p.mz - mz) < 22)) continue;
      let prof = profile(f.a, f.b, wMin), W = wMin; if (!prof) continue; for (const w of [2.8, 2.2, 1.6]) { const p2 = profile(f.a, f.b, w); if (p2) { prof = p2; W = w; break; } }
      // the street edges slope along the streets: the first tread is level with the corridor's higher corner, and so is the last
      const ya = prof[0][0], yb = Math.max(isl.height(f.b.x, f.b.z), prof[prof.length - 1][0]), rise = yb - ya, top = Math.max(...prof.map((p) => p[0]));
      if (top > yb + 0.35 || rise < 0.6 || rise / f.L <= gMin) continue;
      // the riser: the lowest (from 10 cm) whose flight, at the 2a + p tread, keeps every tread above the ground
      const hAt = (s) => prof[Math.min(prof.length - 1, Math.max(0, Math.round(s / 0.25)))][0];
      const stair = (a0) => {
        const N = Math.ceil(rise / a0 - 1e-9), riser = rise / N, tread = blond - 2 * riser; if (tread < pMin - 1e-9 || N < 3 || N * tread > f.L) return null;
        const sUp = [0];
        for (let k = 1; k <= N; k++) {
          const y = ya + (k - 1) * riser; let s = sUp[k - 1] + tread;
          // stay on this level while the ground stays under it and the rest of the flight still fits
          while (s + 0.25 <= f.L - (N - k + 1) * tread && hAt(s + 0.25) < y + 0.02) s += 0.25;
          sUp.push(Math.min(s, f.L - (N - k + 1) * tread));
        }
        const treads = []; let worst = 0;
        for (let k = 0; k <= N; k++) { const sA = sUp[k], sB = k < N ? sUp[k + 1] : f.L, y = ya + k * riser; let lo = 1e9;
          if (sB - sA < tread - 1e-6) return null;
          for (let s = sA; s <= sB + 1e-6; s += 0.25) { worst = Math.max(worst, hAt(s) - y); lo = Math.min(lo, prof[Math.min(prof.length - 1, Math.round(s / 0.25))][1]); }
          treads.push([r2(sA), r2(sB), Math.round(y * 1000) / 1000, r2(Math.min(lo, y) - 0.35)]); }
        return worst <= 0.05 ? { riser, tread, treads } : null;
      };
      let st = null; for (let a0 = 0.1; a0 <= (blond - pMin) / 2 + 1e-9 && !st; a0 += 0.005) st = stair(a0);
      if (!st) continue;
      { let clear = true; for (let s = 0; s <= f.L && clear; s += 1) if (!free(f.a.x + (f.b.x - f.a.x) * s / f.L, f.a.z + (f.b.z - f.a.z) * s / f.L, W / 2)) clear = false; if (!clear) continue; }   // keep clear of the cafes
      const { riser, tread, treads } = st;
      picked.push({ mx, mz });
      const ux = (f.b.x - f.a.x) / f.L, uz = (f.b.z - f.a.z) / f.L;
      D.steps.push({ a: { x: r2(f.a.x), y: r2(ya), z: r2(f.a.z) }, b: { x: r2(f.b.x), y: r2(yb), z: r2(f.b.z) }, W, riser: Math.round(riser * 1000) / 1000, tread: Math.round(tread * 1000) / 1000, treads });
      D.paths.push({ kind: 'steps', width: W, pts: treads.map(([sA, sB, y]) => ({ x: r2(f.a.x + ux * (sA + sB) / 2), y, z: r2(f.a.z + uz * (sA + sB) / 2) })) });
      // where houses flank the passage: laundry across at an upper floor, bougainvillea on the sunny walls
      const vx = -uz, vz = ux, yAt = (s) => { for (const t of treads) if (s <= t[1] + 1e-6) return t[2]; return treads[treads.length - 1][2]; };
      for (let s = 2; s < f.L - 1.5; s += 3.2) {
        const cx = f.a.x + ux * s, cz = f.a.z + uz * s, y = yAt(s);
        const wall = (sg) => { for (let d = W / 2; d < W / 2 + 3; d += 0.1) { const x = cx + vx * sg * d, z = cz + vz * sg * d, b = buildingAt(x, z); if (b) return { b, x, z, d }; } return null; };
        const L1 = wall(-1), R1 = wall(1);
        if (L1 && R1 && L1.b !== R1.b && L1.b.floors >= 2 && R1.b.floors >= 2 && Math.hypot(L1.x - R1.x, L1.z - R1.z) < pv('laundry_gap') - 0.015 && rng.next() < 0.8) {   // room for the 1 cm rounding of the baked ends
          const k = rng.next() < 0.7 ? 1 : rng.int(1, Math.min(L1.b.floors, R1.b.floors) - 1), yl = Math.max(Math.max(L1.b.floor0, R1.b.floor0) + L1.b.gh + (k - 1) * L1.b.fh + 1.9, y + pv('laundry_min_h'));
          if (yl < Math.min(L1.b.height, R1.b.height) - 0.7) laundryLine(L1.x, L1.z, R1.x, R1.z, yl);
        }
        for (const [w, sg] of [[L1, -1], [R1, 1]]) if (w && rng.next() < 0.4) boug(w.x - vx * sg * 0.18, w.z - vz * sg * 0.18, y, -vx * sg, -vz * sg, w.b.height - y - 0.5);
      }
      // pots on the steps, against the sides
      for (const [sA, sB, y] of treads) { if (sB - sA < 0.34 || rng.next() > 0.45) continue; const sd = rng.next() < 0.5 ? -1 : 1, s = (sA + sB) / 2, big = sB - sA > 0.7 && rng.next() < 0.3, rp = (big ? pv('pot_sizes')[2] : pv('pot_sizes')[0]) / 2;
        const x = f.a.x + ux * s - uz * sd * (W / 2 - rp - 0.05), z = f.a.z + uz * s + ux * sd * (W / 2 - rp - 0.05); if (carriage(x, z) < rp + 0.05 || onDisc(x, z, rp)) continue; pot(x, y, z, big); }
    }
  }

  // ---- routed stairs: the long stepped ways an island town has, down the Terra Alta cliff to the Corricella shore and
  // up from the Marina toward Terra Alta. A* on a 2 m grid keeps every move under the steepest flight the 2a + p rule
  // allows and off buildings, carriageways, junctions and the sea; the line is pulled straight where the ground lets it;
  // one flight of treads then runs along it (on a built-up side where it crosses a slope) with a landing at every turn,
  // split into straight D.steps pieces that overlap at the landings. Each piece carries `route` (its stair's number). ----
  let routeId = 0;
  function routedStair(id, box, startPts, goalTest, goalPts, yLowMin, crossRoads = false) {
    routeId = id;
    const [bLo, bHi] = pv('stair_blondel'), blond = (bLo + bHi) / 2, pMin = pv('stair_tread_min'), W = pv('stair_width_min'), G = 2, gMax = 0.45;
    const [x0, z0, x1, z1] = box, NX = Math.floor((x1 - x0) / G) + 1, NZ = Math.floor((z1 - z0) / G) + 1, N = NX * NZ;
    const X = (i) => x0 + (i % NX) * G, Z = (i) => z0 + Math.floor(i / NX) * G;
    const onStairs = (x, z, m) => D.steps.some((st) => { const dx = st.b.x - st.a.x, dz = st.b.z - st.a.z, L = Math.hypot(dx, dz), t = Math.max(0, Math.min(L, ((x - st.a.x) * dx + (z - st.a.z) * dz) / L)); return Math.hypot(x - st.a.x - dx * t / L, z - st.a.z - dz * t / L) < st.W / 2 + m; });
    const H = new Float32Array(N), OK = new Uint8Array(N), ROAD = new Uint8Array(N), START = new Uint8Array(N);
    for (let i = 0; i < N; i++) { const x = X(i), z = Z(i); H[i] = isl.height(x, z); const free0 = isl.natural(x, z) > 0.4 && !blocked(x, z, W / 2 + 0.5) && !inDeck(x, z, 1) && !promAt(x, z).inside && !onStairs(x, z, 1), road = carriage(x, z) <= W / 2 + 0.8 || onDisc(x, z, 1);
      OK[i] = free0 && (!road || crossRoads) ? 1 : 0; ROAD[i] = road ? 1 : 0; }   // with crossRoads the line may cross streets at grade (each flight ends at the kerb)
    for (const q of startPts) { const i = Math.round((q.x - x0) / G) + Math.round((q.z - z0) / G) * NX; if (i >= 0 && i < N && !blocked(q.x, q.z, W / 2 + 0.3)) { START[i] = 1; OK[i] = 1; } }
    // 32 headings (every step of up to 3 cells whose components share no factor): steep slopes need a heading close to the contour
    const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a)), MOVES = []; for (let di = -3; di <= 3; di++) for (let dj = -3; dj <= 3; dj++) if ((di || dj) && gcd(Math.abs(di), Math.abs(dj)) === 1) MOVES.push([di, dj, Math.hypot(di, dj) * G]);
    const hz = (i) => { let b = Infinity; for (const g of goalPts) b = Math.min(b, Math.hypot(X(i) - g.x, Z(i) - g.z)); return b * 0.95; };
    const gs = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), heap = [];
    const push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const pk = (k - 1) >> 1; if (heap[pk][0] <= heap[k][0]) break; [heap[pk], heap[k]] = [heap[k], heap[pk]]; k = pk; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    for (let i = 0; i < N; i++) if (START[i]) { gs[i] = 0; push(i, hz(i)); }
    let goal = -1, pops = 0;
    const done = new Uint8Array(N);
    while (heap.length && pops < 1500000) { const [, i] = pop(); if (done[i]) continue; done[i] = 1; pops++; if (goalTest(X(i), Z(i), H[i])) { goal = i; break; }
      const ci = i % NX, cj = Math.floor(i / NX);
      for (const [di, dj, len] of MOVES) { const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue; const k = ni + nj * NX; if (!OK[k]) continue;
        let midOK = true; for (const f of [0.34, 0.67]) { const mi = Math.round(ci + di * f) + Math.round(cj + dj * f) * NX; if (!OK[mi]) midOK = false; } if (!midOK) continue;
        const dh = Math.abs(H[k] - H[i]); if (dh / len > gMax) continue;
        const g = gs[i] + len + dh * 0.6 + (ROAD[k] ? 8 : 0); if (g < gs[k]) { gs[k] = g; from[k] = i; push(k, g + hz(k)); } } }
    const dbg = (m) => { if (globalThis.DRDBG) console.log('route', id, m); };
    dbg({ starts: startPts.length, startNodes: START.reduce((a, v) => a + v, 0), okNodes: OK.reduce((a, v) => a + v, 0), pops, goal });
    if (goal < 0) return null;
    let path = []; for (let i = goal; i >= 0; i = from[i]) path.push({ x: X(i), z: Z(i), road: ROAD[i] });
    path.reverse();
    // the flights: the stretches between streets (all of it when the line never crosses one)
    const runs = []; let cur = []; for (const q of path) { if (q.road) { if (cur.length) runs.push(cur); cur = []; } else cur.push(q); } if (cur.length) runs.push(cur);
    const built = runs.filter((r) => r.length >= 5).map((r, k) => stairOn(r, k === 0 ? yLowMin : 0)).filter(Boolean);
    for (const b of built) if (!b.paths) b.paths = [b.path];
    dbg({ runs: runs.map((r) => r.length), built: built.length });
    if (!built.length) return null;
    return { pieces: built.flatMap((b) => b.pieces), paths: built.flatMap((b) => b.paths), ends: built[0].ends, rise: built.reduce((a, b) => a + b.rise, 0), length: built.reduce((a, b) => a + b.length, 0) };
  }
  function stairOn(path, yLowMin, depth = 0) {
    const [bLo, bHi] = pv('stair_blondel'), blond = (bLo + bHi) / 2, pMin = pv('stair_tread_min'), W = pv('stair_width_min'), id = routeId;
    const dbg = (m) => { if (globalThis.DRDBG) console.log('flight', id, m); };
    const onStairs = (x, z, m) => D.steps.some((st) => { const dx = st.b.x - st.a.x, dz = st.b.z - st.a.z, L = Math.hypot(dx, dz), t = Math.max(0, Math.min(L, ((x - st.a.x) * dx + (z - st.a.z) * dz) / L)); return Math.hypot(x - st.a.x - dx * t / L, z - st.a.z - dz * t / L) < st.W / 2 + m; });
    // pull the line straight where a straight piece keeps clear and under the grade
    const clearSeg = (a, b, ends) => { const L = Math.hypot(b.x - a.x, b.z - a.z); let hPrev = null;
      for (let t = 0; t <= L; t += 0.5) { const x = a.x + (b.x - a.x) * t / L, z = a.z + (b.z - a.z) * t / L, nearEnd = ends && (t < 2.5 || t > L - 2.5);
        if (blocked(x, z, W / 2 + 0.3) || isl.natural(x, z) < 0.3 || onDisc(x, z, 0.5) || inDeck(x, z, 0.5) || onStairs(x, z, 0.5)) return false;
        if (!nearEnd && carriage(x, z) < W / 2 + 0.5) return false;
        if (t % 2 < 0.25) { const h = isl.height(x, z); if (hPrev !== null && Math.abs(h - hPrev) / 2 > 0.5) return false; hPrev = h; } }
      return true; };
    const pts = [path[0]]; let i = 0;
    while (i < path.length - 1) { let j = path.length - 1; while (j > i + 1 && !clearSeg(path[i], path[j], i === 0 || j === path.length - 1)) j--; pts.push(path[j]); i = j; }
    // low end first
    if (isl.height(pts[0].x, pts[0].z) > isl.height(pts[pts.length - 1].x, pts[pts.length - 1].z)) pts.reverse();
    const S = [0]; for (let k = 1; k < pts.length; k++) S.push(S[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z));
    const Ltot = S[S.length - 1]; dbg({ pathNodes: path.length, pts: pts.length, Ltot }); if (Ltot < 8) return null;
    const segAt = (s) => { let k = 1; while (k < pts.length - 1 && S[k] < s) k++; return k; };
    const posAt0 = (s) => { const k = segAt(s), a = pts[k - 1], b = pts[k], L = S[k] - S[k - 1]; return { x: a.x + (b.x - a.x) * (s - S[k - 1]) / L, z: a.z + (b.z - a.z) * (s - S[k - 1]) / L }; };
    const prof = []; for (let s = 0; s <= Ltot + 1e-6; s += 0.25) { const k = segAt(s), a = pts[k - 1], b = pts[k], L = S[k] - S[k - 1], ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, x = a.x + ux * (s - S[k - 1]), z = a.z + uz * (s - S[k - 1]); let hmax = -1e9, hmin = 1e9;
      for (let w = -W / 2; w <= W / 2 + 1e-6; w += W / 4) { const h = isl.height(x - uz * w, z + ux * w); hmax = Math.max(hmax, h); hmin = Math.min(hmin, h); } prof.push([hmax, hmin]); }
    // a landing where the line turns by more than 30 degrees (gentler bends stay in the flight)
    const landings = []; for (let k = 1; k < pts.length - 1; k++) { const a = pts[k - 1], b = pts[k], c = pts[k + 1], t1 = Math.atan2(b.z - a.z, b.x - a.x), t2 = Math.atan2(c.z - b.z, c.x - b.x); let d = Math.abs(t2 - t1); if (d > Math.PI) d = 2 * Math.PI - d; if (d > 1.05) landings.push([S[k] - W / 2, S[k] + W / 2]); }
    // a line that tops a rise and drops to its far end becomes two flights that meet at the top
    { let km = 0; for (let k = 1; k < prof.length; k++) if (prof[k][0] > prof[km][0]) km = k;
      if (depth < 2 && prof[km][0] > prof[prof.length - 1][0] + 0.3 && km * 0.25 > 6 && Ltot - km * 0.25 > 6) { const q = posAt0(km * 0.25); let ni = 0, nd = Infinity; path.forEach((n, j) => { const d = Math.hypot(n.x - q.x, n.z - q.z); if (d < nd) { nd = d; ni = j; } });
        const A = stairOn(path.slice(0, ni + 1), yLowMin, depth + 1), B = stairOn(path.slice(ni).reverse(), 0, depth + 1), parts = [A, B].filter(Boolean); if (!parts.length) return null;
        return { pieces: parts.flatMap((p2) => p2.pieces), path: parts[0].path, paths: parts.map((p2) => p2.path), ends: parts[0].ends, rise: parts.reduce((a2, p2) => a2 + p2.rise, 0), length: parts.reduce((a2, p2) => a2 + p2.length, 0) }; } }
    const ya = Math.max(prof[0][0], yLowMin), yb = prof[prof.length - 1][0], rise = yb - ya; dbg({ ya, yb, rise, maxProf: Math.max(...prof.map((q) => q[0])) }); if (rise < 1.2 || rise / Ltot <= pv('ramp_max')) return null;
    // the level the stair must keep at each point: the ground under it, or higher where steeper ground ahead (or a
    // landing, which cannot climb) would otherwise catch it up; climbing at most the steepest flight's slope
    const cap = (blond - pMin) / 2 / pMin * 0.85, env = new Float64Array(prof.length); env[prof.length - 1] = prof[prof.length - 1][0];
    for (let k = prof.length - 2; k >= 0; k--) { const sk = k * 0.25, inL = landings.some(([l0, l1]) => sk >= l0 && sk < l1); env[k] = Math.max(prof[k][0], env[k + 1] - (inL ? 0 : cap) * 0.25); }
    if (env[0] > ya + 0.05) { dbg({ envStart: env[0], ya }); return null; }
    const hAt = (s) => env[Math.min(prof.length - 1, Math.max(0, Math.round(s / 0.25)))];
    const stair = (a0) => {
      const Nr = Math.ceil(rise / a0 - 1e-9), riser = rise / Nr, tread = blond - 2 * riser; if (tread < pMin - 1e-9) return null;
      const sUp = [0];
      for (let k = 1; k <= Nr; k++) {
        const y = ya + (k - 1) * riser; let s = sUp[k - 1] + tread;
        while (s + 0.25 <= Ltot - (Nr - k + 1) * tread && hAt(s + 0.25) < y + 0.02) s += 0.25;
        s = Math.min(s, Ltot - (Nr - k + 1) * tread);
        for (const [l0, l1] of landings) if (s > l0 && s < l1) s = l0 >= sUp[k - 1] + tread ? l0 : l1;   // no step inside a landing
        if (s < sUp[k - 1] + tread - 1e-6 || s > Ltot - tread) return null;
        sUp.push(s);
      }
      const tr = []; let worst = 0;
      for (let k = 0; k <= Nr; k++) { const sA = sUp[k], sB = k < Nr ? sUp[k + 1] : Ltot, y = ya + k * riser; let lo = 1e9;
        if (sB - sA < tread - 1e-6) return null;
        for (let s = sA; s <= sB + 1e-6; s += 0.25) { worst = Math.max(worst, hAt(s) - y); lo = Math.min(lo, prof[Math.min(prof.length - 1, Math.round(s / 0.25))][1]); }
        tr.push([sA, sB, y, Math.min(lo, y) - 0.35]); }
      return worst <= 0.05 ? { riser, tread, tr } : null;
    };
    let st = null; for (let a0 = 0.1; a0 <= (blond - pMin) / 2 + 1e-9 && !st; a0 += 0.005) st = stair(a0);
    if (!st) return null;
    // split into straight pieces, each run on by half the width into the landings either side
    const pieces = [];
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], L = S[k] - S[k - 1], ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, e0 = k > 1 ? W / 2 : 0, e1 = k < pts.length - 1 ? W / 2 : 0, s0 = S[k - 1] - e0, s1 = S[k] + e1;
      const treads = st.tr.filter(([sA, sB]) => sB > s0 && sA < s1).map(([sA, sB, y, yb2]) => [r2(Math.max(sA, s0) - s0), r2(Math.min(sB, s1) - s0), Math.round(y * 1000) / 1000, r2(yb2)]);
      const ax = a.x - ux * e0, az = a.z - uz * e0, bx = b.x + ux * e1, bz = b.z + uz * e1; if (!treads.length) continue;
      pieces.push({ a: { x: r2(ax), y: treads[0][2], z: r2(az) }, b: { x: r2(bx), y: treads[treads.length - 1][2], z: r2(bz) }, W, riser: Math.round(st.riser * 1000) / 1000, tread: Math.round(st.tread * 1000) / 1000, treads, route: id });
    }
    const posAt = (s) => { const k = segAt(s), a = pts[k - 1], b = pts[k], L = S[k] - S[k - 1]; return { x: a.x + (b.x - a.x) * (s - S[k - 1]) / L, z: a.z + (b.z - a.z) * (s - S[k - 1]) / L }; };
    return { pieces, path: { kind: 'steps', width: W, route: id, pts: st.tr.map(([sA, sB, y]) => { const q = posAt((sA + sB) / 2); return { x: r2(q.x), y: Math.round(y * 1000) / 1000, z: r2(q.z) }; }) }, ends: [pts[0], pts[pts.length - 1]], rise, length: Ltot, st };
  }
  { // Terra Alta down the cliff to the Corricella shore: from the old town's lanes nearest the eastern cliff to the waterline,
    // where a small stone landing meets the stair
    const ta = isl.roads.filter((r) => r.pts.some((q) => q.y > 70 && q.x > 880 && Math.hypot(q.x - 760, q.z + 560) < 260));
    const starts = []; for (const r of ta) for (const q of r.pts) if (q.y > 70 && q.x > 880) for (const sd of [-1, 1]) starts.push({ x: q.x + sd * (r.width / 2 + 1.2), z: q.z }, { x: q.x, z: q.z + sd * (r.width / 2 + 1.2) });
    const goalPts = []; for (let th = -0.62; th <= -0.34; th += 0.02) { let rr = 600; while (rr < 2000 && isl.natural(Math.cos(th) * rr, Math.sin(th) * rr) > 0) rr += 1; goalPts.push({ x: Math.cos(th) * (rr - 4), z: Math.sin(th) * (rr - 4) }); }
    const R1 = routedStair(1, [860, -680, 1080, -400], starts, (x, z, h) => isl.natural(x, z) < 2.4 && isl.coastDist(x, z) < 7, goalPts, crest);
    if (R1) {
      const low = R1.ends[0], cx = isl.coastDist(low.x + 1, low.z) - isl.coastDist(low.x - 1, low.z), cz = isl.coastDist(low.x, low.z + 1) - isl.coastDist(low.x, low.z - 1), cl = Math.hypot(cx, cz) || 1, ux = -cx / cl, uz = -cz / cl;   // seaward
      D.decks.push({ kind: 'landing', x: r2(low.x - ux * 1.5), z: r2(low.z - uz * 1.5), ux: Math.round(ux * 1e4) / 1e4, uz: Math.round(uz * 1e4) / 1e4, L: 7.5, W: 4, y: crest, y0: crest });
      D.steps.push(...R1.pieces); D.paths.push(...R1.paths);
    }
    // from the Marina up toward Terra Alta: from the streets of the harbour's eastern slope to the old town's northern lanes
    const mar = isl.roads.filter((r) => r.pts.some((q) => q.y < 30 && q.x > 330 && q.x < 520 && q.z < -600)), ter = isl.roads.filter((r) => r.pts.some((q) => q.y > 70 && Math.hypot(q.x - 760, q.z + 560) < 260));
    const st2 = []; for (const r of mar) for (const q of r.pts) if (q.y < 30 && q.x > 330 && q.z < -600) for (const sd of [-1, 1]) st2.push({ x: q.x + sd * (r.width / 2 + 1.2), z: q.z }, { x: q.x, z: q.z + sd * (r.width / 2 + 1.2) });
    const gp2 = []; for (const r of ter) for (const q of r.pts) if (q.y > 70) gp2.push({ x: q.x, z: q.z });
    const near = (x, z) => ter.some((r) => { const rd = isl.road(x, z); return rd && rd.road === r && rd.excess < 4 && rd.y > 70; });
    const R2 = routedStair(2, [320, -860, 900, -420], st2, (x, z) => near(x, z), gp2.filter((q, k) => k % 6 === 0), 0, true);
    if (R2) { D.steps.push(...R2.pieces); D.paths.push(...R2.paths); }
    D.routes = [R1, R2].map((R) => (R ? { rise: r2(R.rise), length: r2(R.length), flights: R.paths.length, pieces: R.pieces.length } : null));
  }
  function laundryLine(ax, az, bx, bz, y) {
    const L = Math.hypot(bx - ax, bz - az), cl = []; let u = 0.25;
    while (u < L - 0.5) { const w = rng.range(0.35, 0.75); if (u + w > L - 0.2) break; if (rng.next() < 0.85) cl.push([r2(u), r2(w), r2(rng.range(0.45, 0.95)), rng.pick(CLOTH)]); u += w + rng.range(0.05, 0.3); }
    D.laundry.push({ a: [r2(ax), r2(y), r2(az)], b: [r2(bx), r2(y + rng.range(-0.25, 0.25)), r2(bz)], cloths: cl });
  }
  // bougainvillea against a wall facing (nx, nz), from a foot at height y, if that wall faces the sun (south-east round to west)
  function boug(x, z, y, nx, nz, hMax) {
    const az = (Math.atan2(nx, -nz) * 180 / Math.PI + 360) % 360; if (!(az > 120 && az < 275)) return;
    const [bh0, bh1] = pv('boug_h'), h = Math.min(rng.range(2.6, 6.2), hMax, bh1), yaw = Math.atan2(nx, nz); if (h < bh0 + 1) return;
    // a trunk at the foot, then masses spreading up and sideways over the wall
    D.plants.push({ t: 'boug', x: r2(x), y: r2(y + h * 0.3), z: r2(z), yaw: r2(yaw), w: 0.35, h: r2(h * 0.32), d: 0.22 });
    if (buildingAt(x, z)) return;
    for (let k = 0; k < 5; k++) { const sx = rng.range(-1.6, 1.6), yy = y + h * rng.range(0.45, 0.98), px = x + Math.cos(yaw) * sx, pz = z - Math.sin(yaw) * sx; if (buildingAt(px, pz, 0.05)) continue;
      D.plants.push({ t: 'boug', x: r2(px), y: r2(yy), z: r2(pz), yaw: r2(yaw), w: r2(rng.range(0.5, 1.1)), h: r2(rng.range(0.4, 0.8)), d: r2(rng.range(0.25, 0.4)) }); }
  }
  function pot(x, y, z, big) { const [d0, h0, d1, h1] = pv('pot_sizes'), d = big ? d1 : d0, h = big ? h1 : h0; item(big ? 'potbig' : 'pot', x, y, z, rng.range(0, 6.28)); take(x, z, d / 2);
    const g = d * rng.range(1.0, 1.5); D.plants.push({ t: 'pot', x: r2(x), y: r2(y + h + g * 0.32), z: r2(z), yaw: r2(rng.range(0, 6.28)), w: r2(g * 0.55), h: r2(g * 0.5), d: r2(g * 0.55) }); }

  // ======================= lanes: laundry, pots at doors, bougainvillea =======================
  const gapMax = pv('laundry_gap'), lineMin = pv('laundry_min_h');
  const sides = (b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return [[0, 1, b.w, b.d, 1], [1, 0, b.d, b.w, 2], [0, -1, b.w, b.d, 4], [-1, 0, b.d, b.w, 8]].map(([u, v, len, dep, bit]) => ({ nx: u * c + v * s, nz: -u * s + v * c, tx: c * v - s * u * 0 + (u ? -s * u * 0 : 0), len, dep, bit, u, v })); };
  const facadePt = (b, sd, t) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), U = sd.u * sd.dep / 2 + (sd.v ? t : 0), V = sd.v * sd.dep / 2 + (sd.u ? t : 0); return { x: b.x + U * c + V * s, z: b.z - U * s + V * c }; };
  const lineKeys = new Set();
  for (const b of buildings) {
    const Z = zoneOf(b.x, b.z); if (!Z || b.kind === 'shed' || b.floors < 2) continue;
    for (const sd of sides(b)) {
      if (!(b.open & sd.bit)) continue;
      // laundry: across to a facing building less than laundry_gap away, at an upper floor of both
      if (rng.next() < 0.17) {
        const t = rng.range(-sd.len / 2 + 0.8, sd.len / 2 - 0.8), p = facadePt(b, sd, t); let d = 0.3, o = null;
        while (d < gapMax - 0.015) { o = buildingAt(p.x + sd.nx * d, p.z + sd.nz * d); if (o) break; d += 0.1; }
        if (o && o !== b && o.kind !== 'shed' && o.floors >= 2 && d > 1.2) {
          const key = Math.min(b.id, o.id) + ':' + Math.max(b.id, o.id); if (!lineKeys.has(key)) {
            const k = rng.int(1, Math.min(b.floors, o.floors) - 1), floorY = Math.max(b.floor0, o.floor0) + b.gh + (k - 1) * b.fh + 1.9, ground = Math.max(isl.height(p.x, p.z), isl.height(p.x + sd.nx * d, p.z + sd.nz * d));
            const y = Math.max(floorY, ground + lineMin);
            if (y < Math.min(b.height, o.height) - 0.7) {
              lineKeys.add(key); laundryLine(p.x, p.z, p.x + sd.nx * d, p.z + sd.nz * d, y);
            } } } }
      // pots by the door (front facades), where the strip in front of the wall leaves the carriageway clear
      if (sd.bit === 1 && rng.next() < 0.12) {
        const big = rng.next() < 0.35, dd = big ? pv('pot_sizes')[2] : pv('pot_sizes')[0], t = rng.range(-sd.len / 2 + 1, sd.len / 2 - 1);
        for (const off of [-0.75, 0.75]) { const p = facadePt(b, sd, t + off), x = p.x + sd.nx * (dd / 2 + 0.03), z = p.z + sd.nz * (dd / 2 + 0.03);
          if (carriage(x + sd.nx * dd / 2, z + sd.nz * dd / 2) < 0.03 || onDisc(x, z, 0.3) || !free(x, z, dd / 2) || blocked(x, z, 0) || promAt(x, z).inside) continue; pot(x, isl.height(x, z), z, big); }
      }
      // bougainvillea on walls facing the sun (south-east round to west)
      if (rng.next() < 0.09 && sd.len > 3) {
        const t = rng.range(-sd.len / 2 + 1.2, sd.len / 2 - 1.2), p = facadePt(b, sd, t), x = p.x + sd.nx * 0.18, z = p.z + sd.nz * 0.18;
        if (carriage(x, z) < 0 || onDisc(x, z, 0) || blocked(x + sd.nx * 0.2, z + sd.nz * 0.2, 0)) continue;
        boug(x, z, isl.height(x, z), sd.nx, sd.nz, b.height - isl.height(x, z) - 0.5);
      }
    }
  }
  // ======================= the story's places (js/sim/world/places.js): last, over what stood on their ground =======================
  const story = placeStory(isl, buildings, D, surfaceAt); D.places = story.places; D.rooms = story.rooms;
  // ======================= walls at the foot of cuttings: after everything else, where nothing stands =======================
  // A main road cut into a slope gets a masonry wall at the back of its shoulder on the uphill side (the lamp posts
  // stand in front of it), where the bank 8 m back stands well above the road. The ground is not regraded: the bank
  // behind stays (the baked town's heights depend on it). The wall keeps off buildings, junction discs, other
  // carriageways, the promenade and all that the dressing and the story have placed; short runs are dropped.
  D.bankFrom = D.walls.length;
  { const bh = pv('bankwall_h'), pw = pv('parapet_w'), cut = pv('bankwall_cut'), e0 = pv('bankwall_off');
    const TG = 8, taken = new Map(), tkey = (i, j) => i * 92821 + j, add = (x, z, r) => { for (let i = Math.floor((x - r) / TG); i <= Math.floor((x + r) / TG); i++) for (let j = Math.floor((z - r) / TG); j <= Math.floor((z + r) / TG); j++) { const k = tkey(i, j); if (!taken.has(k)) taken.set(k, []); taken.get(k).push([x, z, r]); } };
    const along = (ax, az, bx, bz, r, step = 1) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step)); for (let q = 0; q <= n; q++) add(ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n, r); };
    for (const it of D.items) add(it.x, it.z, 1.5);
    for (const p of D.plants) add(p.x, p.z, 1);
    for (const s of D.seats) add(s.x, s.z, 1);
    for (const s of D.stops) add(s.x, s.z, (s.l || 6) / 2 + 2);
    for (const l of D.lamps) add(l.x, l.z, 0.8);
    for (const o of D.obstacles) add(o.x, o.z, (o.r ?? Math.hypot(o.hx, o.hz)) + 0.6);
    for (const pa of D.paths) for (let i = 0; i < pa.pts.length - 1; i++) along(pa.pts[i].x, pa.pts[i].z, pa.pts[i + 1].x, pa.pts[i + 1].z, (pa.width || 2) / 2 + 1.2);
    for (const st of D.steps) along(st.a.x, st.a.z, st.b.x, st.b.z, st.W / 2 + 1.5);
    for (const run of D.walls) for (let i = 0; i < run.length - 1; i++) along(run[i][0], run[i][1], run[i + 1][0], run[i + 1][1], 2);
    for (const pl of Object.values(D.places || {})) { add(pl.x, pl.z, 8); if (pl.stand) add(pl.stand.x, pl.stand.z, 5); for (const en of pl.entries || []) { add(en.x, en.z, 5); if (en.out) add(en.out.x, en.out.z, 4); } }
    const hit = (x, z) => (taken.get(tkey(Math.floor(x / TG), Math.floor(z / TG))) || []).some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2] + pw / 2);
    for (const r of isl.roads) { if (r.lane) continue;
      for (const sd of [-1, 1]) { let run = [], on = false;
        const flush = () => { if (run.length >= 5) { D.walls.push(run.map((p) => p.map(r2))); edgeBoxes(run.map((p) => [p[0], p[1]])); } run = []; on = false; };
        for (let k = 1; k < r.pts.length - 1; k++) { const p = r.pts[k], a = r.pts[k - 1], b = r.pts[k + 1], tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1, nx = (-tz / L) * sd, nz = (tx / L) * sd;
          const off = r.width / 2 + e0 + pw / 2, x = p.x + nx * off, z = p.z + nz * off, rise = isl.height(p.x + nx * (r.width / 2 + 8), p.z + nz * (r.width / 2 + 8)) - p.y;
          if (rise < (on ? cut * 0.6 : cut) || isl.height(x, z) < 1 || blocked(x, z, 2) || blocked(x + nx * 2.5, z + nz * 2.5, 2) || onWholeDisc(x, z, 2) || carriage(x, z) < e0 + pw / 2 - 0.1 || promAt(x, z).inside || hit(x, z)) { flush(); continue; }
          const l = run[run.length - 1]; if (l) { const d = Math.hypot(l[0] - x, l[1] - z), fwd = ((x - l[0]) * tx + (z - l[1]) * tz) / L; if (d > 6 || fwd < 0.5) { if (d > 6) flush(); else continue; } }
          on = true; run.push([x, z, p.y + bh, Math.min(isl.height(x, z), p.y) - 0.4]); }
        flush(); } }
  }
  return D;
}

// The ground the dressing covers (promenade, moles, jetty, breakwater, stepped passages, the walls at the foot of
// cuttings) on a 2 m grid:
//   const covered = dressingCover(D); covered(x, z, margin) -> true on or within margin of it (the flora keeps off)
export function dressingCover(D) {
  const G = 2, cells = new Set(), mark = (x, z) => cells.add(Math.floor(x / G) * 100003 + Math.floor(z / G));
  const fill = (ox, oz, ux, uz, L, c0, c1) => { const vx = -uz, vz = ux; for (let a = 0; a <= L; a += 1) for (let c = c0; c <= c1; c += 1) mark(ox + ux * a + vx * c, oz + uz * a + vz * c); };
  const R = D.prom.rows, C = D.prom.cols;
  for (let i = 0; i < R.length - 1; i++) { const a = R[i], b = R[i + 1]; for (let j = 0; j < C; j++) for (let t = 0; t <= 1; t += 0.5) mark(a[j * 3] + (b[j * 3] - a[j * 3]) * t, a[j * 3 + 2] + (b[j * 3 + 2] - a[j * 3 + 2]) * t);
    for (let f = 0; f <= 1; f += 0.05) mark(a[0] + (a[C * 3 - 3] - a[0]) * f, a[2] + (a[C * 3 - 1] - a[2]) * f); }
  for (const d of D.decks) fill(d.x, d.z, d.ux, d.uz, d.L, -d.W / 2, d.W / 2);
  for (const st of D.steps) { const dx = st.b.x - st.a.x, dz = st.b.z - st.a.z, L = Math.hypot(dx, dz); fill(st.a.x, st.a.z, dx / L, dz / L, L, -st.W / 2 - 0.5, st.W / 2 + 0.5); }
  // the walls at the foot of cuttings (the sea-side parapets stand where no plant grows anyway)
  for (const run of (D.walls || []).slice(D.bankFrom ?? Infinity)) for (let i = 0; i < run.length - 1; i++) { const dx = run[i + 1][0] - run[i][0], dz = run[i + 1][1] - run[i][1], L = Math.hypot(dx, dz) || 1; fill(run[i][0], run[i][1], dx / L, dz / L, L, 0, 0); }
  return (x, z, m = 0) => { for (let i = Math.floor((x - m) / G); i <= Math.floor((x + m) / G); i++) for (let j = Math.floor((z - m) / G); j <= Math.floor((z + m) / G); j++) if (cells.has(i * 100003 + j)) return true; return false; };
}

// The dressing with everything that stands within `clear` metres of a car's driven path taken out: the traffic
// package's connectors (short links from dead-end lanes, [{ pts: [[x, z]...], width }]) are laid after the bake, so the
// game filters at start. Returns a shallow copy and the list of what it removed.
export function clearOfPaths(D, paths, clear = 1.0) {
  if (!paths || !paths.length) return { D, removed: [] };
  const near = (x, z, r) => paths.some((c) => { const hw = (c.width || 4) / 2 + clear + r; for (let k = 0; k < c.pts.length - 1; k++) { const [ax, az] = c.pts[k], [bx, bz] = c.pts[k + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < hw) return true; } return false; });
  const R = { table: 0.95, chair: 0.25, umbrella: 1.5, bench: 0.9, pot: 0.15, potbig: 0.19, tree: 0.35, kiosk: 1.3, booth: 1.5, shelter: 3, sign: 0.1 };
  const removed = D.items.filter((it) => near(it.x, it.z, R[it.t] ?? 0.2)), gone = (x, z) => removed.some((it) => Math.hypot(it.x - x, it.z - z) < 0.05);
  return { removed: removed.map((it) => [it.t, it.x, it.z]), D: { ...D,
    items: D.items.filter((it) => !removed.includes(it)),
    plants: D.plants.filter((p) => !(p.t === 'pot' && gone(p.x, p.z)) && !near(p.x, p.z, 0)),
    obstacles: D.obstacles.filter((o) => !(o.r && gone(o.x, o.z))),
    seats: D.seats.filter((st) => !near(st.x, st.z, 0.25)),
    laundry: D.laundry.filter((l) => !near(l.a[0], l.a[2], 0) && !near(l.b[0], l.b[2], 0)) } };
}

// The chunk (DCHUNK metres) a point falls in, as a key for streaming.
export const dchunk = (x, z) => Math.floor(x / DCHUNK) + ',' + Math.floor(z / DCHUNK);
// height of the dressing's walkable surface at (x, z) if a deck covers it (promenade, moles, steps), else null; for
// placing people and checking items. Slow (scans): for tests and set-up, not per frame.
// on: the events whose floors count (js/game/systems/dressing.js passes the day's: { m09: true } on mission 9's); a floor
// with no ev counts always. The raised floors (a stage, a terrace, quay steps, D.floors from js/sim/world/places.js) first
export function surfaceAt(D, x, z, on = null) {
  if (D.floors) for (const f of D.floors) { if (f.ev && !(on && on[f.ev])) continue; const dx = x - f.x, dz = z - f.z, c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    if (Math.abs(dx * c - dz * s) <= f.hx && Math.abs(dx * s + dz * c) <= f.hz) return f.y; }
  for (const st of D.steps) { const dx = st.b.x - st.a.x, dz = st.b.z - st.a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, px = x - st.a.x, pz = z - st.a.z, s = px * ux + pz * uz, c = -px * uz + pz * ux;
    if (s >= 0 && s <= L && Math.abs(c) <= st.W / 2) for (const t of st.treads) if (s >= t[0] - 1e-6 && s <= t[1] + 1e-6) return t[2]; }
  for (const d of D.decks) { const dx = x - d.x, dz = z - d.z, a = dx * d.ux + dz * d.uz, c = -dx * d.uz + dz * d.ux; if (a >= 0 && a <= d.L && Math.abs(c) <= d.W / 2) return d.kind === 'mole' && a < 15 ? d.y0 + (d.y - d.y0) * a / 15 : d.kind === 'slip' ? d.y0 + (d.y - d.y0) * a / d.L : d.y; }
  if (D.bw) { const [p, q] = D.bw.pts, L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, a = (x - p[0]) * ux + (z - p[1]) * uz, c = (x - p[0]) * D.bw.sx + (z - p[1]) * D.bw.sz;
    if (a >= 0 && a <= L && c >= -D.bw.capW / 2 && c <= D.bw.capW / 2) return D.bw.capY; }
  const R = D.prom.rows, C3 = D.prom.cols * 3; let best = -1, bd = Infinity;
  for (let i = 0; i < R.length; i++) { const r = R[i], mx = (r[0] + r[C3 - 3]) / 2, mz = (r[2] + r[C3 - 1]) / 2, d = (x - mx) ** 2 + (z - mz) ** 2; if (d < bd) { bd = d; best = i; } }
  if (best >= 0 && bd < 40 * 40) { const r = R[best], kx = r[0], kz = r[2], ex = r[C3 - 3], ez = r[C3 - 1], E = Math.hypot(ex - kx, ez - kz), e = ((x - kx) * (ex - kx) + (z - kz) * (ez - kz)) / E;
    const i2 = Math.min(R.length - 1, best + 1), i1 = Math.max(0, best - 1), tx = R[i2][0] - R[i1][0], tz = R[i2][2] - R[i1][2], tl = Math.hypot(tx, tz) || 1, along = ((x - kx) * tx + (z - kz) * tz) / tl;
    if (e >= 0 && e <= E && Math.abs(along) < 2.2) { for (let j = 1; j < D.prom.cols; j++) { const qx = r[j * 3], qz = r[j * 3 + 2], ej = (qx - kx) * (ex - kx) / E + (qz - kz) * (ez - kz) / E; if (ej >= e) { const px = r[j * 3 - 3], pz = r[j * 3 - 1], ep = (px - kx) * (ex - kx) / E + (pz - kz) * (ez - kz) / E, t = (e - ep) / Math.max(1e-6, ej - ep); return r[j * 3 - 2] + (r[j * 3 + 1] - r[j * 3 - 2]) * t; } } } }
  return null;
}
