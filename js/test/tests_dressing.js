// Set-dressing tests: the harbour works, boats, stepped passages, laundry and furniture placed by
// js/sim/world/dressing.js against the registered dimensions and the island they stand on, the shape of what
// systems/dressing.js publishes, the colliders walkers stand and climb on, and the baked copy.
import { pv } from '../sim/params.js';
import { buildIsland } from '../sim/world/island.js';
import { ISLAND } from '../../data/island.js';
import { TOWN } from '../../data/town.js';
import { unpackTown } from '../sim/world/town.js';
import { footprintIndex, chunkFlora, pathBlocker, SPECIES } from '../sim/world/flora.js';
import { buildDressing, surfaceAt, dressingCover, clearOfPaths } from '../sim/world/dressing.js';
import { DRESSING as BAKED } from '../../data/dressing.js';
import { createTerrain } from '../phys/terrain.js';
import { createDressingColliders } from '../phys/dressing.js';
import { createWalker } from '../game/foot.js';
import { GROUND_ONLY } from '../phys/buildings.js';
import { rapier } from './util.js';

let ISL = null, BLD = null, DR = null;
const island = () => ISL || (ISL = buildIsland(ISLAND));
const town = () => BLD || (BLD = unpackTown(TOWN));
const dressing = () => DR || (DR = buildDressing(island(), town()));
const fin = (...v) => v.every((x) => typeof x === 'number' && Number.isFinite(x));

export const TESTS_DRESSING = [
  {
    name: 'dressing_placement', tag: 'F', covers: ['quay_crest', 'kerb_h', 'cafe_passage', 'med_moor_gap'],
    run() {
      // every item stands on what is under it (deck, tread or ground) within a few cm; none inside a building; no
      // furniture, pot, tree or bollard on a carriageway or junction disc; cafe tables leave the passage free toward
      // the water; boats float clear of the decks; the promenade's kerb and quay edge stand at the registered heights
      const isl = island(), D = dressing(), inB = footprintIndex(town()), bad = { floating: [], buried: [], inBuilding: [], onCarriageway: [], boatAshore: [], cafePassage: 0 };
      const onDisc = (x, z) => isl.junctions.some((J) => Math.hypot(J.x - x, J.z - z) < J.r);
      const R = { table: 0.75, chair: 0.25, umbrella: 0.1, bench: 0.3, pot: 0.15, potbig: 0.19, tree: 0.2, bollard: 0.17, bollard30: 0.2 };
      for (const it of D.items) {
        if (it.t === 'lantern') continue;   // on a table top
        const s = surfaceAt(D, it.x, it.z), g = s !== null ? s : isl.height(it.x, it.z), dy = it.y - g;
        if (dy > 0.06) bad.floating.push([it.t, it.x, it.z, +dy.toFixed(2)]); if (dy < -0.06) bad.buried.push([it.t, it.x, it.z, +dy.toFixed(2)]);
        if (inB(it.x, it.z, 0)) bad.inBuilding.push([it.t, it.x, it.z]);
        const r = isl.road(it.x, it.z); if ((r && r.excess < R[it.t]) || onDisc(it.x, it.z)) bad.onCarriageway.push([it.t, it.x, it.z, r ? +r.excess.toFixed(2) : null]);
      }
      for (const p of D.plants) if (inB(p.x, p.z, -0.05) && p.t !== 'tree') bad.inBuilding.push(['plant', p.x, p.z]);
      for (const b of D.boats) { const fx = Math.cos(b.yaw), fz = -Math.sin(b.yaw); for (const a of [-b.L / 2, 0, b.L / 2]) { const x = b.x + fx * a, z = b.z + fz * a; if (isl.natural(x, z) > 0 || surfaceAt(D, x, z) !== null) bad.boatAshore.push([b.x, b.z]); } }
      // tables: the far side of the set (table, chairs) leaves at least cafe_passage, plus the bollard strip, to the quay edge
      const rows = D.prom.rows, C = D.prom.cols;
      for (const t of D.items.filter((i) => i.t === 'table')) { let best = null, bd = Infinity; for (const r of rows) { const d = Math.hypot(r[0] - t.x, r[2] - t.z); if (d < bd) { bd = d; best = r; } }
        if (best) { const E = Math.hypot(best[C * 3 - 3] - best[0], best[C * 3 - 1] - best[2]), e = ((t.x - best[0]) * (best[C * 3 - 3] - best[0]) + (t.z - best[2]) * (best[C * 3 - 1] - best[2])) / E; if (E - (e + 0.9) < pv('cafe_passage') + 0.5) bad.cafePassage++; } }
      // the kerb top above the road ribbon and the quay edge at the crest (the deck's last column)
      const vm = isl.roads.find((r) => r.id === 'via_marina'); let kerbErr = 0, crestErr = 0;
      for (const r of rows) { const rd = isl.road(r[0], r[2]); kerbErr = Math.max(kerbErr, Math.abs(r[1] - (rd.y + 0.036 + pv('kerb_h')))); crestErr = Math.max(crestErr, Math.abs(r[C * 3 - 2] - (pv('quay_crest') + 0.03))); }
      // moored stern-to: the stern stands med_moor_gap off the edge (boats along the promenade)
      const sternGaps = []; for (const b of D.boats) { const sx = b.x - Math.cos(b.yaw) * b.L / 2, sz = b.z + Math.sin(b.yaw) * b.L / 2; let bd = Infinity; for (const r of rows) bd = Math.min(bd, Math.hypot(r[C * 3 - 3] - sx, r[C * 3 - 1] - sz)); if (bd < 3) sternGaps.push(bd); }
      const gapOk = sternGaps.length > 20 && sternGaps.every((g) => g > pv('med_moor_gap') - 0.6 && g < pv('med_moor_gap') + 1.2);
      const pass = !bad.floating.length && !bad.buried.length && !bad.inBuilding.length && !bad.onCarriageway.length && !bad.boatAshore.length && !bad.cafePassage && kerbErr < 0.01 && crestErr < 0.01 && gapOk && vm.width > 0;
      return { pass, info: { items: D.items.length, plants: D.plants.length, boats: D.boats.length, ...Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, Array.isArray(v) ? v.slice(0, 4).concat(v.length > 4 ? [`... ${v.length}`] : []) : v])), kerbErr: +kerbErr.toFixed(3), crestErr: +crestErr.toFixed(3), sternGaps: sternGaps.length } };
    },
  },
  {
    name: 'dressing_dimensions', tag: 'S', covers: ['stair_blondel', 'stair_tread_min', 'stair_width_min', 'ramp_max', 'bollard_spacing', 'bollard20', 'bollard30', 'bench_seat_h', 'bench_interval', 'bench_len', 'bench_depth', 'table_size', 'chair_size', 'parasol_size', 'pot_sizes', 'gozzo_len', 'gozzo_beam', 'open_boat', 'quay_tree_h', 'boug_h', 'parapet_h', 'parapet_w'],
    run() {
      // stairs to DM 236 (2a + p within 62-64 cm, treads at least 30 cm, at least 1.20 m wide, only where a ramp would
      // pass 8 %); quay bollards at least the Rapallo spacing apart; seats at the registered heights and no stretch of
      // promenade more than half the 50 m interval from a seat; boats inside the gozzo and open-boat proportions;
      // trees and bougainvillea inside their height ranges
      const D = dressing(), out = { stairs: [], bollards: 0, seats: 0, seatGap: 0, boats: [], plants: 0 };
      const [b0, b1] = pv('stair_blondel');
      // pieces of the routed stairs are cut at their landings: their first and last treads may be part treads, and the
      // grade is the whole route's
      for (const st of D.steps) { const L = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z), sum = 2 * st.riser + st.tread, minT = st.route ? st.tread : Math.min(...st.treads.map((t) => t[1] - t[0]));   // the routed builder already refuses any short tread
        const steps = st.treads.slice(1).every((t, k) => Math.abs(t[2] - st.treads[k][2] - st.riser) < 0.002);
        if (sum < b0 - 1e-6 || sum > b1 + 1e-6 || st.tread < pv('stair_tread_min') - 1e-6 || minT < st.tread - 0.02 || st.W < pv('stair_width_min') - 1e-6 || (!st.route && (st.b.y - st.a.y) / L <= pv('ramp_max')) || !steps) out.stairs.push({ a: st.a, sum, minT, W: st.W }); }
      const routesOk = D.routes.length === 2 && D.routes.every((r) => r && r.rise > 60 && r.rise / r.length > pv('ramp_max'));
      // quay bollards (20 t, along the promenade edge) in order along it
      const q = D.items.filter((i) => i.t === 'bollard'), rows = D.prom.rows, C = D.prom.cols, idx = (b) => { let k = 0, bd = Infinity; rows.forEach((r, i) => { const d = Math.hypot(r[C * 3 - 3] - b.x, r[C * 3 - 1] - b.z); if (d < bd) { bd = d; k = i; } }); return bd < 1.5 ? k : -1; };
      const along = q.map((b) => [idx(b), b]).filter(([k]) => k >= 0).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < along.length; i++) { const a = along[i - 1][1], b = along[i][1], d = Math.hypot(a.x - b.x, a.z - b.z); if (d < pv('bollard_spacing') * 0.95 && along[i][0] - along[i - 1][0] < 8) out.bollards++; }
      // seats: bench seat height, cafe chair seat height above their furniture's foot
      for (const s of D.seats) { const f = D.items.find((i) => (i.t === (s.kind === 'bench' ? 'bench' : 'chair') && Math.hypot(i.x - s.x, i.z - s.z) < (s.kind === 'bench' ? 0.6 : 0.05)) || (s.kind === 'bench' && i.t === 'shelter' && Math.hypot(i.x - s.x, i.z - s.z) < pv('shelter_len') / 2 + 0.6)); const h = s.kind === 'bench' ? pv('bench_seat_h') : pv('chair_size')[3]; if (!f || Math.abs(s.y - f.y - h) > 0.011) out.seats++; }
      for (const r of rows) { const mx = (r[0] + r[C * 3 - 3]) / 2, mz = (r[2] + r[C * 3 - 1]) / 2; if (!D.seats.some((s) => Math.hypot(s.x - mx, s.z - mz) < pv('bench_interval') / 2 + 15)) out.seatGap++; }
      const [gLo, gHi] = pv('gozzo_len'), [gl, gb] = pv('gozzo_beam'), [ol, ob] = pv('open_boat');
      for (const b of D.boats) { const ratio = b.B / b.L, want = b.kind === 'open' ? ob / ol : gb / gl; if (b.L < gLo || b.L > gHi || Math.abs(ratio - want) > 0.01) out.boats.push([b.kind, b.L, b.B]); }
      const [tLo, tHi] = [4, 9], [bLo, bHi] = pv('boug_h');
      for (const t of D.items.filter((i) => i.t === 'tree')) if (t.h < tLo * 0.99 || t.h > tHi * 1.01 || Math.abs(t.h - pv('quay_tree_h')) > pv('quay_tree_h') * 0.15) out.plants++;
      const boug = D.plants.filter((p) => p.t === 'boug'); for (const p of boug) if (p.h > bHi) out.plants++;
      const furniture = pv('table_size')[0] > pv('chair_size')[3] && pv('parasol_size')[1] > 2.1 && pv('bench_len') > 1.4 && pv('bench_depth') > 0.3 && pv('bollard30')[0] > pv('bollard20')[0] && pv('pot_sizes')[2] > pv('pot_sizes')[0];
      // parapets on the cliff road: their top the registered height above the road beside them
      const isl = island(); let parapetErr = 0, parapetPts = 0; for (const run of D.walls.slice(0, D.bankFrom ?? D.walls.length)) for (const [x, z, yt] of run) { const r = isl.road(x, z); parapetPts++; parapetErr = Math.max(parapetErr, Math.abs(yt - r.y - pv('parapet_h'))); }
      out.parapet = { points: parapetPts, maxErrM: +parapetErr.toFixed(3) };
      const pass = routesOk && parapetPts > 50 && parapetErr < 0.06 && pv('parapet_w') < 0.7 && D.steps.length >= 8 && !out.stairs.length && !out.bollards && !out.seats && !out.seatGap && !out.boats.length && !out.plants && furniture && boug.length > 100;
      return { pass, info: { passages: D.steps.filter((s) => !s.route).length, routes: D.routes, risers: D.steps.filter((s) => !s.route).map((s) => s.riser), badStairs: out.stairs.slice(0, 3), bollardPairsTooClose: out.bollards, quayBollards: along.length, seatsOffTheirFurniture: out.seats, promenadeRowsFarFromSeats: out.seatGap, seats: D.seats.length, badBoats: out.boats.slice(0, 3), badPlants: out.plants, parapet: out.parapet } };
    },
  },
  {
    name: 'dressing_harbour_works', tag: 'S', covers: ['bw_crown', 'bw_widths', 'bw_slope', 'bw_block', 'harbour_lens', 'harbour_mouth', 'light_char', 'light_tower', 'light_flash', 'ferry_size'],
    run() {
      // the breakwater's crown wall and cap at the Palinuro and Portopalo heights and widths, armour down a 3:2 slope of
      // 1.5 m blocks, its length inside Procida's mapped breakwaters and the moles inside its pier lengths and widths;
      // IALA Region A: entering through the mouth, the green light is on the starboard hand and the red on the port
      // hand, flashing every 3 s with a flash shorter than the dark; the ferry's ramp area as broad as the ferry
      const D = dressing(), B = D.bw, [wallY, capY] = pv('bw_crown'), [wallW, capW] = pv('bw_widths'), [bwMax, bwMin, pierMax, wMin, wMax] = pv('harbour_lens');
      const L = Math.hypot(B.pts[1][0] - B.pts[0][0], B.pts[1][1] - B.pts[0][1]);
      // armour: the blocks' heights fall with distance from the crown wall at about the registered slope
      const ux = (B.pts[1][0] - B.pts[0][0]) / L, uz = (B.pts[1][1] - B.pts[0][1]) / L; let fitN = 0, fitErr = 0;
      for (const [x, y, z, s] of B.blocks) { const a = (x - B.pts[0][0]) * ux + (z - B.pts[0][1]) * uz, c = (x - B.pts[0][0]) * B.sx + (z - B.pts[0][1]) * B.sz; if (a < 0 || a > L - 3 || c < capW / 2 + wallW) continue; fitN++; fitErr += Math.abs(y - (wallY - 0.6 - (c - capW / 2 - wallW - 0.4) / pv('bw_slope'))); if (s < pv('bw_block') * 0.8 || s > pv('bw_block') * 1.15) fitErr += 99; }
      const moles = D.decks.filter((d) => d.kind === 'mole' || d.kind === 'leemole'), molesOk = moles.every((d) => d.L - 1.5 <= pierMax && d.W >= wMin && d.W <= wMax);
      const G = D.lights.find((l) => l.color === 'G'), Rl = D.lights.find((l) => l.color === 'R'), mx = (G.x + Rl.x) / 2, mz = (G.z + Rl.z) / 2;
      const cx = D.prom.rows.reduce((a, r) => a + r[D.prom.cols * 3 - 3], 0) / D.prom.rows.length, cz = D.prom.rows.reduce((a, r) => a + r[D.prom.cols * 3 - 1], 0) / D.prom.rows.length;
      const ex = cx - mx, ez = cz - mz, el = Math.hypot(ex, ez), rx = -ez / el, rz = ex / el;   // entering: from the mouth toward the basin; right of travel
      const greenStarboard = (G.x - mx) * rx + (G.z - mz) * rz > 0, redPort = (Rl.x - mx) * rx + (Rl.z - mz) * rz < 0, mouth = Math.hypot(G.x - Rl.x, G.z - Rl.z);
      const [gP, gH, rP, rH] = pv('light_char'), [towerH] = pv('light_tower');
      const lightsOk = G.period === gP && Rl.period === rP && G.y === gH && Rl.y === rH && G.flash === pv('light_flash') && pv('light_flash') < gP / 2 && Math.abs(G.y - 0.55 - G.base - towerH) < 1.0;
      const [, fB] = pv('ferry_size'), ferryOk = D.ferry && D.ferry.w >= fB && D.ferry.y === capY;
      const pass = B.wallY === wallY && B.capY === capY && B.wallW === wallW && B.capW === capW && L >= bwMin && L <= bwMax && fitN > 200 && fitErr / fitN < 0.35 && molesOk && greenStarboard && redPort && Math.abs(mouth - pv('harbour_mouth')) < 12 && lightsOk && ferryOk;
      return { pass, info: { breakwaterM: +L.toFixed(1), crown: [B.wallY, B.capY], armourBlocks: fitN, armourSlopeErrM: +(fitErr / Math.max(1, fitN)).toFixed(2), moles: moles.map((d) => [d.kind, +(d.L - 1.5).toFixed(1), d.W]), greenStarboard, redPort, mouthM: +mouth.toFixed(1), lights: D.lights.map((l) => `${l.color} Fl ${l.period}s ${l.y} m`), ferry: D.ferry } };
    },
  },
  {
    name: 'dressing_promenade_zones', tag: 'S', covers: ['car_bay', 'moto_bay', 'bay_line', 'kiosk_side', 'booth_len', 'shelter_len', 'stop_len'],
    run() {
      // bays of the registered sizes (car 2.50 x 5.00, scooter 1.40 x 2.50) on the promenade's road side, off the
      // carriageway, not overlapping each other; the stop's lay-by and taxi bays; kiosks, ticket booths and the shelter;
      // the promenade's lamps at the lamp module's height, no closer than its spacing rule, class P2
      const isl = island(), D = dressing(), [cw, cl] = pv('car_bay'), [mw, ml] = pv('moto_bay'), bad = { size: 0, road: 0, overlap: 0, off: 0 };
      for (const b of D.bays) { const [w, l] = b.kind === 'car' ? [cw, cl] : [mw, ml]; if (b.w !== w || b.l !== l) bad.size++;
        const fx = Math.cos(b.yaw), fz = -Math.sin(b.yaw); for (const a of [-l / 2, l / 2]) { const r = isl.road(b.x + fx * a, b.z + fz * a); if (r && r.excess < 0.2) bad.road++; if (surfaceAt(D, b.x + fx * a, b.z + fz * a) === null) bad.off++; } }
      for (let i = 0; i < D.bays.length; i++) for (let j = i + 1; j < D.bays.length; j++) { const a = D.bays[i], b = D.bays[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < Math.min(a.w, b.w) / 2 - 0.05) bad.overlap++; }
      const lamps = D.lamps.filter((l) => l.kind === 'promenade'); let close = 0; for (let i = 0; i < lamps.length; i++) for (let j = i + 1; j < lamps.length; j++) if (Math.hypot(lamps[i].x - lamps[j].x, lamps[i].z - lamps[j].z) < pv('lamp_spacing_ratio') * lamps[i].h * 0.95) close++;
      const kinds = (t) => D.items.filter((i) => i.t === t).length, stops = D.stops.map((s) => s.kind);
      const pass = D.bays.length > 60 && D.bays.some((b) => b.kind === 'scooter') && Object.values(bad).every((v) => v === 0) && pv('bay_line') > 0.1 && pv('bay_line') < 0.15
        && stops.includes('bus') && stops.filter((k) => k === 'taxi').length >= 2 && D.stops.find((s) => s.kind === 'bus').l === pv('stop_len')
        && kinds('kiosk') >= 1 && kinds('booth') === 2 && kinds('shelter') === 1 && pv('kiosk_side') < pv('shelter_len') && pv('booth_len') < pv('shelter_len')
        && lamps.length > 10 && close === 0 && lamps.every((l) => l.h === pv('pole_h') && l.cls === 'P2' && l.lux === pv('lux_p')[1]);
      return { pass, info: { bays: D.bays.length, scooters: D.bays.filter((b) => b.kind === 'scooter').length, problems: bad, stops, kiosks: kinds('kiosk'), booths: kinds('booth'), shelter: kinds('shelter'), promenadeLamps: lamps.length, lampsTooClose: close } };
    },
  },
  {
    name: 'dressing_laundry', tag: 'F', covers: ['laundry_gap', 'laundry_min_h'],
    run() {
      // lines only across gaps narrower than laundry_gap, strung between two buildings at an upper floor of both
      // (above the ground floor, below the parapets) and at least laundry_min_h above the ground under them
      const isl = island(), B = town(), D = dressing(), at = (x, z) => B.find((b) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) <= b.w / 2 + 0.15 && Math.abs(dx * s + dz * c) <= b.d / 2 + 0.15; });
      const bad = { wide: 0, low: 0, notUpper: 0, noWalls: 0 };
      for (const l of D.laundry.slice(0, 400)) {
        const [ax, ay, az] = l.a, [bx, by, bz] = l.b, gap = Math.hypot(bx - ax, bz - az); if (gap > pv('laundry_gap') + 1e-6) bad.wide++;
        const g = Math.max(isl.height((ax + bx) / 2, (az + bz) / 2), surfaceAt(D, (ax + bx) / 2, (az + bz) / 2) ?? -99); if (Math.min(ay, by) - 0.3 < g + pv('laundry_min_h') - 0.3) bad.low++;
        const A = at(ax, az), Bb = at(bx, bz); if (!A || !Bb || A === Bb) { bad.noWalls++; continue; }
        for (const [w, y] of [[A, ay], [Bb, by]]) if (y < w.floor0 + w.gh - 0.3 || y > w.height) bad.notUpper++;
      }
      const pass = D.laundry.length > 50 && Object.values(bad).every((v) => v === 0);
      return { pass, info: { lines: D.laundry.length, cloths: D.laundry.reduce((a, l) => a + l.cloths.length, 0), ...bad, gapMax: pv('laundry_gap') } };
    },
  },
  {
    name: 'dressing_published_shape', tag: 'F', covers: [],
    run() {
      // what systems/dressing.js publishes on ctx.dressing: seats, paths and obstacles in their documented shapes; the
      // stepped passages' paths climb tread by tread; the plants keep off the decks and stairs (dressingCover)
      const D = BAKED, bad = [];
      for (const s of D.seats) if (!fin(s.x, s.y, s.z, s.yaw) || !['cafe', 'bench'].includes(s.kind)) bad.push(['seat', s]);
      for (const p of D.paths) if (!['steps', 'promenade', 'mole', 'jetty', 'breakwater'].includes(p.kind) || !(p.width > 0) || p.pts.length < 2 || !p.pts.every((q) => fin(q.x, q.y, q.z))) bad.push(['path', p.kind]);
      for (const o of D.obstacles) if (!(fin(o.x, o.z) && ((fin(o.r) && o.r > 0) || (fin(o.hx, o.hz, o.yaw) && o.hx > 0 && o.hz > 0)))) bad.push(['obstacle', o]);
      const steps = D.paths.filter((p) => p.kind === 'steps'), climbs = steps.every((p) => p.pts.every((q, i) => i === 0 || q.y >= p.pts[i - 1].y - 1e-6)), flights = D.steps.filter((s) => !s.route).length + D.routes.reduce((a, r) => a + (r ? r.flights : 0), 0);
      const cover = dressingCover(D), st = D.steps[0], mid = { x: (st.a.x + st.b.x) / 2, z: (st.a.z + st.b.z) / 2 }, r0 = D.prom.rows[50];
      const kinds = new Set(D.paths.map((p) => p.kind)), seatKinds = new Set(D.seats.map((s) => s.kind));
      const pass = !bad.length && climbs && steps.length === flights && kinds.size === 5 && seatKinds.size === 2 && D.obstacles.some((o) => o.edge) && D.obstacles.some((o) => o.boat) && cover(mid.x, mid.z) && cover(r0[9], r0[11]) && !cover(0, 0) && fin(D.ferry.x, D.ferry.z, D.ferry.y, D.ferry.yaw, D.ferry.w, D.ferry.l);
      return { pass, info: { seats: D.seats.length, paths: D.paths.length, pathKinds: [...kinds], obstacles: D.obstacles.length, problems: bad.slice(0, 4), stepsClimb: climbs } };
    },
  },
  {
    name: 'dressing_colliders', tag: 'F', covers: [],
    async run() {
      // a walker set down on the promenade stands on the deck; one walking up a stepped passage climbs it tread by
      // tread to the top street; a wheel ray (ground only) finds the deck; a walker walking into a bench stops at it
      const R = await rapier(), isl = island(), D = BAKED, world = new R.World({ x: 0, y: -pv('g'), z: 0 }); world.timestep = 1 / 60;
      const st = D.steps.filter((s) => !s.route).reduce((a, s) => (s.b.y - s.a.y > a.b.y - a.a.y ? s : a)), r = D.prom.rows[120], C = D.prom.cols, j = 9, px = r[j * 3], py = r[j * 3 + 1], pz = r[j * 3 + 2];
      const terrain = createTerrain(R, world, isl, 1), dc = createDressingColliders(R, world, D, 1);
      const out = {};
      // on the promenade
      terrain.update(px, pz, 99); for (let k = 0; k < 9; k++) dc.update(px, pz);
      const w1 = createWalker(R, world, { x: px, y: py + 0.3, z: pz }); for (let i = 0; i < 90; i++) { w1.step(1 / 60, { fx: 0, fz: 0, run: false }); world.step(); }
      out.deckY = +py.toFixed(3); out.feetY = +w1.feet().y.toFixed(3);
      const hit = world.castRay(new R.Ray({ x: px + 1, y: 10, z: pz + 1 }, { x: 0, y: -1, z: 0 }), 20, true, undefined, GROUND_ONLY); out.rayY = hit ? +(10 - hit.timeOfImpact).toFixed(3) : null;
      // up the stepped passage
      terrain.update(st.a.x, st.a.z, 99); dc.update(st.a.x, st.a.z);
      const L = Math.hypot(st.b.x - st.a.x, st.b.z - st.a.z), ux = (st.b.x - st.a.x) / L, uz = (st.b.z - st.a.z) / L, sx = st.a.x - ux * 1.5, sz = st.a.z - uz * 1.5;
      const w2 = createWalker(R, world, { x: sx, y: isl.height(sx, sz) + 0.05, z: sz }); let top = -Infinity, dist = 0;
      for (let i = 0; i < 60 * ((L + 4) / 1.2); i++) { const f0 = w2.feet(); dc.update(f0.x, f0.z); terrain.update(f0.x, f0.z, 1); w2.step(1 / 60, { fx: ux, fz: uz, run: false }); world.step(); const f = w2.feet(); top = Math.max(top, f.y); dist = (f.x - st.a.x) * ux + (f.z - st.a.z) * uz; if (dist > L + 0.5) break; }
      out.passage = { rise: +(st.b.y - st.a.y).toFixed(2), riser: st.riser, walked: +dist.toFixed(1), of: +L.toFixed(1), topFeetY: +top.toFixed(2), topTreadY: st.treads[st.treads.length - 1][2] };
      // into a bench
      const bench = D.items.find((i) => i.t === 'bench'); terrain.update(bench.x, bench.z, 99); dc.update(bench.x, bench.z);
      const fx = Math.sin(bench.yaw), fz = Math.cos(bench.yaw), bx = bench.x + fx * 3, bz = bench.z + fz * 3, w3 = createWalker(R, world, { x: bx, y: bench.y + 0.3, z: bz });
      for (let i = 0; i < 60 * 5; i++) { dc.update(bench.x, bench.z); w3.step(1 / 60, { fx: -fx, fz: -fz, run: false }); world.step(); }
      const f3 = w3.feet(), past = (f3.x - bench.x) * fx + (f3.z - bench.z) * fz; out.benchStopM = +past.toFixed(2);
      world.free();
      const pass = Math.abs(out.feetY - py) < 0.06 && out.rayY !== null && Math.abs(out.rayY - py) < 0.06 && dist > L - 0.3 && Math.abs(top - st.treads[st.treads.length - 1][2]) < 0.12 && past > 0.25;
      return { pass, info: out };
    },
  },
  {
    name: 'dressing_clear_of_connectors', tag: 'F', covers: [],
    async run() {
      // the traffic's connectors (short links from dead-end lanes, js/sim/traffic/lanes.js) are laid after the dressing
      // is baked: what the game keeps once systems/dressing.js has filtered (clearOfPaths) stands at least 1 m off every
      // connector's driven path (steps and bays never needed filtering), and so do the plants the flora worker plants
      let lanes; try { lanes = await import('../sim/traffic/lanes.js'); } catch (e) { return { pass: true, info: { skipped: 'no traffic lanes module' } }; }
      const G = lanes.buildLanes(island(), { buildings: town() }), C = G.connectors || [], { D, removed } = clearOfPaths(BAKED, C, 1.0);
      const dist = (c, x, z) => { let d = Infinity; for (let k = 0; k < c.pts.length - 1; k++) { const [ax, az] = c.pts[k], [bx, bz] = c.pts[k + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return d; };
      let left = 0, steps = 0, bays = 0;
      for (const c of C) { const hw = (c.width || 4) / 2 + 1.0;
        for (const it of D.items) if (dist(c, it.x, it.z) < hw) left++;
        for (const st of D.steps) for (let f = 0; f <= 1; f += 0.05) if (dist(c, st.a.x + (st.b.x - st.a.x) * f, st.a.z + (st.b.z - st.a.z) * f) < hw + st.W / 2) { steps++; break; }
        for (const b of D.bays) if (dist(c, b.x, b.z) < hw + b.l / 2) bays++; }
      // the plants, planted as js/render/flora_worker.js plants them (buildings, the dressing and the connectors kept clear)
      const inB = footprintIndex(town()), onD = dressingCover(BAKED), onP = pathBlocker(C, 1.0), blocked = (x, z, m = 0) => inB(x, z, m) || onD(x, z, m) || onP(x, z, m);
      const chunks = new Set(); for (const c of C) for (const [x, z] of c.pts) chunks.add(Math.floor(x / 128) + ',' + Math.floor(z / 128));
      let plants = 0, plantsOn = 0; const hits = [];
      for (const k of chunks) { const [ci, cj] = k.split(',').map(Number); for (const p of chunkFlora(island(), blocked, ci, cj)) { plants++; for (const c of C) if (dist(c, p.x, p.z) < (c.width || 4) / 2 + 1.0) { plantsOn++; if (hits.length < 4) hits.push([SPECIES[p.k], p.x, p.z, c.lane]); } } }
      return { pass: left === 0 && steps === 0 && bays === 0 && plantsOn === 0 && plants > 100, info: { connectors: C.length, removedAtStart: removed, left, stepsOnConnectors: steps, baysOnConnectors: bays, plantsChecked: plants, plantsOnConnectors: plantsOn, hits } };
    },
  },
  {
    name: 'bank_walls', tag: 'F', covers: ['bankwall_h', 'bankwall_cut', 'bankwall_off'],
    async run() {
      // the walls at the foot of road cuttings (the runs of D.walls from D.bankFrom): on a main road's shoulder at the
      // registered set-back, their top the registered height above the road, the bank behind them standing above the
      // road, and clear of buildings, junction discs, the baked furniture, plants, seats, stops, steps and paths, the
      // story's places and the traffic's connectors
      const isl = island(), D = BAKED, runs = D.walls.slice(D.bankFrom), inB = footprintIndex(town()), pw = pv('parapet_w'), bad = [], note = (why, x, z) => { if (bad.length < 8) bad.push([why, +x.toFixed(1), +z.toFixed(1)]); else bad.n = (bad.n || 8) + 1; };
      let C = []; try { const lanes = await import('../sim/traffic/lanes.js'); C = lanes.buildLanes(isl, { buildings: town() }).connectors || []; } catch (e) { /* no traffic module: nothing to keep clear of */ }
      const segD = (a, b, x, z) => { const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
      const segs = []; for (const run of runs) for (let i = 0; i < run.length - 1; i++) segs.push([run[i], run[i + 1]]);
      const near = (x, z, r) => segs.some(([a, b]) => Math.abs(a[0] - x) < 8 + r && Math.abs(a[1] - z) < 8 + r && segD(a, b, x, z) < r + pw / 2);
      const line = (ax, az, bx, bz, r, why) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.5)); for (let q = 0; q <= n; q++) { const x = ax + ((bx - ax) * q) / n, z = az + ((bz - az) * q) / n; if (near(x, z, r)) { note(why, x, z); return; } } };
      let pts = 0, len = 0, hErr = 0, offErr = 0, lowBank = 0, lanes = 0;
      for (const run of runs) for (let i = 0; i < run.length; i++) { const [x, z, yt] = run[i], q = isl.road(x, z); pts++;
        if (i) len += Math.hypot(x - run[i - 1][0], z - run[i - 1][1]);
        if (q.road.lane) lanes++;
        hErr = Math.max(hErr, Math.abs(yt - q.y - pv('bankwall_h'))); offErr = Math.max(offErr, Math.abs(q.excess - pv('bankwall_off') - pw / 2));
        let rise = -Infinity; for (const sd of [-1, 1]) { const cx = x - q.tangent.z * sd * 7, cz = z + q.tangent.x * sd * 7, c = isl.road(cx, cz); if (!c || c.excess > q.excess + 3) rise = Math.max(rise, isl.height(cx, cz) - q.y); }
        if (rise < 0.6 * pv('bankwall_cut') - 0.2) lowBank++;
        if (inB(x, z, 1.5)) note('building', x, z);
        if (isl.junctions.some((J) => Math.hypot(J.x - x, J.z - z) < J.r + 1.5)) note('junction', x, z); }
      for (const it of D.items) if (near(it.x, it.z, 0.4)) note('item ' + it.t, it.x, it.z);
      for (const p of D.plants) if (near(p.x, p.z, 0.3)) note('plant', p.x, p.z);
      for (const s of D.seats) if (near(s.x, s.z, 0.5)) note('seat', s.x, s.z);
      for (const s of D.stops) if (near(s.x, s.z, 2)) note('stop', s.x, s.z);
      for (const st of D.steps) line(st.a.x, st.a.z, st.b.x, st.b.z, st.W / 2 + 0.5, 'steps');
      for (const pa of D.paths) for (let i = 0; i < pa.pts.length - 1; i++) line(pa.pts[i].x, pa.pts[i].z, pa.pts[i + 1].x, pa.pts[i + 1].z, (pa.width || 2) / 2 + 0.3, 'path ' + pa.kind);
      for (const pl of Object.values(D.places || {})) { if (near(pl.x, pl.z, 4)) note('place ' + pl.id, pl.x, pl.z); for (const en of pl.entries || []) if (near(en.x, en.z, 3)) note('entry ' + pl.id, en.x, en.z); }
      for (const c of C) for (let k = 0; k < c.pts.length - 1; k++) line(c.pts[k][0], c.pts[k][1], c.pts[k + 1][0], c.pts[k + 1][1], (c.width || 4) / 2 + 1, 'connector');
      const pass = runs.length >= 12 && len > 700 && lanes === 0 && hErr < 0.06 && offErr < 0.1 && lowBank === 0 && bad.length === 0;
      return { pass, info: { runs: runs.length, points: pts, metres: Math.round(len), onLanes: lanes, topErrM: +hErr.toFixed(3), setBackErrM: +offErr.toFixed(3), lowBank, connectors: C.length, bad, more: bad.n } };
    },
  },
  {
    name: 'dressing_bake_current', tag: 'F', covers: [],
    run() {
      // the copy the game loads (data/dressing.js) must match what the generator makes now (determinism across runs):
      // run tools/bake_dressing.mjs
      const fresh = dressing(), diff = Object.keys(fresh).filter((k) => JSON.stringify(fresh[k]) !== JSON.stringify(BAKED[k]));
      return { pass: diff.length === 0, info: { differingParts: diff, fix: diff.length ? 'node tools/bake_dressing.mjs' : undefined } };
    },
  },
];
