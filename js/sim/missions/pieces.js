// Set pieces of missions 1 to 12 (docs/story-bible.md section 4): the pure rules that the game's runner
// (js/game/systems/setpieces.js) drives with the real world and the Node bot (js/test/tests_pieces.js) with scripted
// players. No DOM, no three.js; nothing is allocated per step once a piece is made.
//   PIECES                       stub name -> kind: the stubs that have a set piece (the other missions' stubs are still skipped)
//   sight: boxesOf(kit) (a room's furniture with colliders as sight blockers, room-local), inCone(w, x, z),
//     clearLine(ax, az, ay, bx, bz, by, boxes), sees(watcher, lead, boxes), fillStep(meter, seen, d, dt)
//       a watcher { x, z, yaw, on } sees a lead { x, z, moving } inside the view cone and range with a clear line
//       from his eyes to her body (shelves and desks block it; a lead keeping still keeps low); being seen fills
//       over sp_fill seconds at close range, slower with distance (the police's identification curve), and drains
//   createArchive(room)          m01 archive_unseen: Bebè comes up the stairs, walks the door-side aisle, looks up the two
//                                side aisles and leaves. step(dt, lead) -> 'ok' (he has gone) | 'seen' | null
//   createLunch(room)            m02 lunch_break: hold E at the registry cabinet while the usher looks in twice.
//                                step(dt, lead, holdE) -> 'ok' | 'caught' | null
//   createCarry(route)           m01 carry: three stretches at procession pace while W is held, a rest at the foot of the
//                                Salita, fades between them (cut / takeCut()). step(dt, holdW) -> 'ok' | null
//   createChase(path)            m01 lane_chase: Lena runs the cliff stair a little under the run speed.
//                                step(dt, nico { x, y, z }, seen) -> 'caught' | 'stopped' | null; losing sight of her
//                                for chase_unseen restarts it (cut / takeCut())
//   createTail()                 m02 tail_ciro: the distance band. step(dt, gap, arrived) -> 'ok' | 'lost' | null
//   createColdStore(room)        m03 cold_store: Cella 3 on a clock; three spots worked with E; the ledger plays the scene,
//                                whose choices cost minutes (cost(flags)); out by the ice hatch, or the crewman at the hatch
//   createEscape(kind, end)      m03 escape: to the end before the chaser closes or the ride crashes; boatStations(D),
//                                scooterRoute(from), boatHit(event, speed)
//   createTailFoot(route)        m04 tail_tonino: Tonino on foot, looking back at corners (cone and line: spotted); over
//                                tt_lost for tt_lost_t back to the last corner; toninoRoute(wall)
//   createRecord(plan, talkS)    m04 record: E held within earshot, out of Tonino's glances, the whole talk: 'full', else
//                                'half'; meetingPlan(wall), meetingTalk()
//   createLaneFight()            m05 lane_fight: Nico against Bebè. step(dt, bebeDown, nicoDown) -> 'won' | 'lost' | null
//                                (nobody down within fight_time: lost)
//   createSearch(plan)           m05 search: E held at the marked bin drops the aprons (drop: once, the runner tells the
//                                police); at Teresa's door with no unit in sight: escaped. step(dt, L { x, z }, holdE,
//                                inSight, arrested) -> 'escaped' | 'arrested' | null; searchPlan(lets, home)
//   createDelivery(due?, late?)  m06 delivery_drive: step(dt, clockMin, arrived) -> 'ok' (by dlv_late) | 'late' | null;
//                                deliveryRoute(from, park): the cold stores to the villa's stop by Via Roma and Via Chiaia
//   createGrove(plan)            m06 grove: Lena in the villa's lemon grove at night; Valli and Aldo on the terrace look up
//                                at registered moments (cued); E held, standing, within reach and in clear line of the
//                                table while the envelope crosses it photographs it. step(dt, L { x, y, z, moving },
//                                holdE) -> 'ok' | 'seen' | null; the handover missed: cut (takeCut(): from the top again);
//                                grovePlan(D, villa), groveBoxes(D, villa) (the trees and walls, tops above sea level)
//   createToCave(goal)           m07 to_cave: step(dt, boat, hit) -> 'ok' (at the mouth) | 'capsized' | null; caveRoute(D)
//   createBoatChase()            m07 boat_chase: step(dt, lead, meltemi, stopped, hit) -> 'caught' | 'lost' | 'crashed' | null;
//                                chaseRoute(D), chaseStart(D), meltemiPace(topV), meltemiDies(D, x, z), topSpeed(spec)
//   createFerryRace()            m08 ferry_race: the delivery's rule against the ramp's lift: step(dt, clockMin, arrived,
//                                delayed) -> 'made' | 'missed' | null; ferryLift(delayed), ferryRoute(from, D),
//                                ferryPlan(D), ferryAt(P, t, out) (the ferry at the ramp and leaving)
//   createPortCheck(ramp)        m08 port_check: step(dt, lead, held, released) -> 'ok' | null
//   sagraOn(mission), sagraEvening(mission, clockMin), sagraCrowdK()   m09: the Sagra dressing's day, the crowd's festival evening
//   createBreakwaterFight()      m09 breakwater_fight: the lane fight's rule; lost: phase 'soak' (the climb out of the
//                                harbour, bw_soak) before 'lost'. paradeRow(stage, n): the finalists' spots on the stage
//   createStormRoads(goal)       m11 storm_roads: step(dt, at, mean, gust) -> 'ok' | null (no fail); gustAt(t, mean, gust),
//                                walkDrift(U) (a walker's drift downwind), carSideForce(Ucross) (N across a car)
//   createFire(room)             m11 fire: Cella 3 on fire_clock, out by the door or the hatch. step(dt, exit) -> 'ok' |
//                                'slow' | null; firePlan(room) (the heater, Tonino's crate, Bebe)
//   createGale(plan)             m11 gale: step(dt, at, bow, hit) -> 'ok' | 'capsized' | null; galePlan(D) (the way from the
//                                old jetty, the harbour mouth, the Meltemi's drift toward the rocks)
//   createProcession(route)      m12 procession: the carry's stretches with Lena behind the litter and the chair; out of her
//                                place by proc_leave it waits. step(dt, lena) -> 'ok' | null; procLayout()
//   carryRoute(), chasePath(steps), tailRoute(stop)   routes from the island's roads and the dressing's cliff stair
//   makePath(pts), pathAt(path, s, out)               a polyline by distance along it (out: x, y, z, yaw)
//   lunchOpen(clockMin), lunchHours(), missionHour(M), waitHour(beat), sceneWait(beat, clockMin), tailHour(y, m, d)
//   createRunner(makers)         one piece at a time: start(name, ref, arg), step(dt, ...), stop(), save(), load(d), resume
// Room-local frames are js/sim/world/places.js's: x across, z toward the front wall, yaw a turn from +z.
import { register, S, C, K, pv } from '../params.js';
import { distShare } from '../police/knowledge.js';
import { sunTimes, dayOfYear, utcOffset } from '../sun.js';
import { ISLAND } from '../../../data/island.js';
import { SCENES } from '../../../data/dialogue/index.js';
import { FEATURES } from '../../../data/dialogue/state.js';
import '../world/dressing.js';   // ferry_size, dr_fauno (the car ferry of m08)
import { Boat } from '../boat.js';   // (and yamaha_f40, morace_park)
import '../weather.js';            // wx_bft, metoffice_beaufort (the storm's wind, m11)

register({
  wiki_fov: { t: 'Wikipedia, Field of view: the human visual field is a little over 210 degrees across, of which binocular vision covers 114 degrees', u: 'https://en.wikipedia.org/wiki/Field_of_view' },
  wiki_height: { t: 'Wikipedia, Human height: average adult statures by country, roughly 1.6-1.8 m for European adults', u: 'https://en.wikipedia.org/wiki/Human_height' },
  brocardi_633: { t: 'Brocardi, art. 633 c.p. (invasione di terreni o edifici): one to three years and a fine of EUR 103-1,032, prosecuted on the complaint of the injured party', u: 'https://www.brocardi.it/codice-penale/libro-secondo/titolo-xiii/capo-i/art633.html' },
  iraq_walk: { t: 'Assessment of pedestrian walking speed through the religious occasions in Iraq (DOAJ record): men walked about 0.97 m/s at Al-Kadhimiya and 1.63-1.68 m/s at Karbala and Najaf (seen as a search summary)', u: 'https://libmast.utm.my/Record/doaj.art-3f318d6b453a47a288ef0cc6967e9e4f' },
  inquirer_traslacion: { t: 'Philippine Daily Inquirer (2016): the Black Nazarene carriage, pushed and pulled by devotees, advanced about 322 m an hour (seen as a search summary)', u: 'https://newsinfo.inquirer.net/?p=754117' },
  meltemi_bible: { t: 'Meltemi story bible, section 4 (the design of the missions): m01 Lena unseen in the archive, caught within 90 s, out of sight for 20 s restarts; m02 the lunch break 13:00-15:00, the collision at 19:30', u: 'https://github.com/Bytesizedinfo/meltemi/blob/main/docs/story-bible.md' },
}, {
  // sight (the stealth rule of both rooms)
  sp_cone: C(114, 'deg', 'wiki_fov', 'ESTIMATE: a watcher notices a person inside the binocular field (114 of the 200-220 deg whole field, witness_fov); the far periphery sees movement, not who', [90, 200]),
  sp_eye_h: C(1.6, 'm', 'wiki_height', 'ESTIMATE: eye height of a standing adult, a little over a tenth of a metre under the top of the head', [1.45, 1.75]),
  sp_body_h: C(1.25, 'm', 'wiki_height', 'ESTIMATE: the height on a lead moving past cover that a watcher must see to notice her (shoulders and chest)', [1.0, 1.5]),
  sp_low_h: C(0.65, 'm', 'wiki_height', 'ESTIMATE: the same for a lead keeping still and low behind furniture (crouched, about chest height)', [0.5, 0.9]),
  sp_fill: C(1.5, 's', 'nyman2019', 'ESTIMATE (design): seconds of a clear view within 5 m before the watcher knows who it is; a farther view fills slower by the identification-distance curve (id_dist_curve)', [0.6, 3]),
  sp_drain: C(0.35, '1/s', 'nyman2019', 'ESTIMATE (design): share of a half-made recognition lost per second out of view', [0.1, 1.0]),
  archive_wait: C(8, 's', 'meltemi_bible', 'ESTIMATE (design): from the start to Bebè at the archive door: time to find cover behind the shelves', [4, 15]),
  archive_look: C(3, 's', 'meltemi_bible', 'ESTIMATE (design): Bebè\'s look up each side aisle (two thirds of it from the door as he comes in)', [1.5, 5]),
  // the lunch break in the town hall's back room
  lunch_hours: S([13, 15], 'h', 'italia_hours', 'offices and shops that close for lunch: roughly 13:00-15:00'),
  lunch_first: C(6, 's', 'meltemi_bible', 'ESTIMATE (design): the usher\'s first look in, after Lena is in the back room; the second comes lunch_gap later', [4, 12]),
  lunch_gap: C(9, 's', 'meltemi_bible', 'ESTIMATE (design): from the first look in to the second', [6, 15]),
  lunch_look: C(4, 's', 'meltemi_bible', 'ESTIMATE (design): how long he looks in each time', [2, 6]),
  lunch_cue: C(2.5, 's', 'meltemi_bible', 'ESTIMATE (design): his footsteps in the corridor are heard this long before the door opens', [1, 4]),
  registry_hold: C(8, 's', 'meltemi_bible', 'ESTIMATE (design): seconds of E at the registry cabinet to find and photograph the entry', [4, 15]),
  cabinet_reach: C(0.8, 'm', 'hall1966', 'ESTIMATE: Lena works the cabinet from within this of the spot in front of it (arm\'s length, personal distance)', [0.5, 1.2]),
  lunch_fine: S([103, 1032], 'EUR', 'brocardi_633', 'art. 633 c.p.: the fine with the sentence for entering a building unlawfully (the game records the minimum, owed; no charge is brought)'),
  // the carry
  carry_pace: C(0.7, 'm/s', 'iraq_walk', 'ESTIMATE: a float on four shoulders in step, slower than men walking at a crowded religious occasion (0.97 m/s) and far faster than a carriage held by a crowd (0.09 m/s, inquirer_traslacion)', [0.3, 0.97]),
  carry_stretch: C(40, 'm', 'meltemi_bible', 'ESTIMATE (design): each of the three walked stretches (the lift off the abbey square, the last of the Salita to the rest, the way into the harbour piazza); the rest of the 1.4 km passes in fades', [20, 80]),
  carry_rest: C(15, 's', 'meltemi_bible', 'ESTIMATE (design): the rest at the foot of the Salita (546, -312)', [8, 30]),
  float_len: C(2.4, 'm', 'pl_misteri', 'ESTIMATE: length of the Garden float\'s base; it goes through the workshop\'s 2.8 m double door (pl_float_door)', [1.8, 2.8]),
  float_w: C(1.5, 'm', 'pl_misteri', 'ESTIMATE: width of the base, carried on two poles', [1.2, 2.0]),
  shoulder_h: C(1.45, 'm', 'wiki_height', 'ESTIMATE: shoulder height of the carriers, where the poles rest', [1.3, 1.55]),
  carry_watch_r: C(25, 'm', 'philpot2020', 'ESTIMATE: islanders within this of the float stop and watch it pass (the crowd\'s onlooker reaction)', [10, 40]),
  carry_watch_t: C(6, 's', 'philpot2020', 'ESTIMATE: the float draws a new ring of onlookers this often as it moves', [3, 15]),
  carry_watch_sev: C(0.2, '', 'philpot2020', 'ESTIMATE: how strongly it draws them, under the 0.6 at which onlookers flee (js/sim/peds/peds.js)', [0.05, 0.55]),
  // the chase
  chase_time: C(90, 's', 'meltemi_bible', 'ESTIMATE (design, from the story bible): m01, Nico catches Lena within 90 s', [60, 120]),
  chase_unseen: C(20, 's', 'meltemi_bible', 'ESTIMATE (design, from the story bible): m01, losing sight of her for 20 s restarts the chase', [10, 30]),
  chase_margin: C(0.3, 'm/s', 'plos_flight', 'ESTIMATE: Lena runs this much under the leads\' run speed (run_speed), so a clean line catches her', [0.1, 0.6]),
  chase_lead: C(12, 'm', 'meltemi_bible', 'ESTIMATE (design): her start ahead of Nico at the foot of the cliff stair', [6, 20]),
  chase_reach: C(1.0, 'm', 'hall1966', 'ESTIMATE: arm\'s reach, centre to centre; the far phase of personal distance (0.75-1.2 m) is arm\'s length', [0.75, 1.3]),
  // the tail
  tail_near: C(12, 'm', 'nyman2019', 'ESTIMATE: closer than this behind his scooter Ciro knows his follower in the mirror (faces are told apart reliably at a few metres to 15 m)', [8, 20]),
  tail_far: C(60, 'm', 'nyman2019', 'ESTIMATE: farther than this the follower no longer knows which rider is Ciro (identification questionable beyond 40 m; witness_r)', [40, 110]),
  tail_grace: C(5, 's', 'meltemi_bible', 'ESTIMATE (design): seconds too close or too far before Ciro is lost', [3, 10]),
  tail_dusk: C(30, 'min', 'noaa_solar', 'ESTIMATE: Ciro leaves the quay this long before sunset on the mission\'s day (the bible\'s "at dusk")', [0, 60]),
});

export const PIECES = { archive_unseen: 'stealth', lunch_break: 'lunch', carry: 'carry', lane_chase: 'chase', tail_ciro: 'tail' };
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
// how Bebè sweeps his look at a stop (presentation: half-width in radians and the sweep's rate)
const SWEEP = 0.5, SWEEP_RATE = 1.3, BOX_PAD = 0.04;

// ---- sight ----
// (a few centimetres wider than the pieces: what sticks out of a shelf, and no seeing through the gap between two)
export function boxesOf(kit) {
  return kit.filter((k) => k.col).map((k) => ({ k: k.k, x: k.x, z: k.z, c: Math.cos(k.yaw || 0), s: Math.sin(k.yaw || 0), hw: k.w / 2 + BOX_PAD, hd: k.d / 2 + BOX_PAD, h: (k.y || 0) + k.h }));
}
export function inCone(w, x, z) {
  const dx = x - w.x, dz = z - w.z, d = Math.hypot(dx, dz);
  if (d > pv('witness_r')) return false;
  if (d < 0.35) return true;
  return Math.abs(wrap(Math.atan2(dx, dz) - w.yaw)) <= pv('sp_cone') * Math.PI / 360;
}
// the segment a-b (heights ay at a, by at b) against each box: blocked where the line is below the box's top inside its footprint
export function clearLine(ax, az, ay, bx, bz, by, boxes) {
  for (let i = 0; i < boxes.length; i++) {
    const B = boxes[i];
    const u0 = (ax - B.x) * B.c - (az - B.z) * B.s, v0 = (ax - B.x) * B.s + (az - B.z) * B.c;
    const u1 = (bx - B.x) * B.c - (bz - B.z) * B.s, v1 = (bx - B.x) * B.s + (bz - B.z) * B.c;
    let t0 = 0, t1 = 1;
    const du = u1 - u0, dv = v1 - v0;
    if (Math.abs(du) < 1e-9) { if (Math.abs(u0) > B.hw) continue; } else { let a = (-B.hw - u0) / du, b = (B.hw - u0) / du; if (a > b) { const t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (Math.abs(dv) < 1e-9) { if (Math.abs(v0) > B.hd) continue; } else { let a = (-B.hd - v0) / dv, b = (B.hd - v0) / dv; if (a > b) { const t = a; a = b; b = t; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) continue; }
    if (Math.min(ay + (by - ay) * t0, ay + (by - ay) * t1) < B.h) return false;
  }
  return true;
}
// (outdoors on a slope the watcher and the lead carry the ground under them, y, and the boxes their tops above sea level)
export function sees(w, L, boxes) {
  if (!w.on || !inCone(w, L.x, L.z)) return false;
  return clearLine(w.x, w.z, (w.y || 0) + pv('sp_eye_h'), L.x, L.z, (L.y || 0) + (L.moving ? pv('sp_body_h') : pv('sp_low_h')), boxes);
}
export function fillStep(m, seen, d, dt) {
  return seen ? Math.min(1, m + dt * Math.max(0.1, distShare(d)) / pv('sp_fill')) : Math.max(0, m - dt * pv('sp_drain'));
}

// ---- a watcher walking a round of points { x, z, wait?, look? } (look: the yaw he looks in while he waits) ----
function makePatrol(pts, speed) { return { pts, i: 0, wait: 0, sweep: 0, x: pts[0].x, z: pts[0].z, yaw: pts[0].look || 0, speed, done: false, moving: false }; }
function patrolStep(P, dt) {
  P.moving = false; if (P.done) return;
  const p = P.pts[P.i];
  if (P.wait > 0) {
    P.wait -= dt; P.sweep += dt; P.yaw = p.look + Math.sin(P.sweep * SWEEP_RATE) * SWEEP;
    if (P.wait <= 0 && ++P.i >= P.pts.length) P.done = true;
    return;
  }
  const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz), step = P.speed * dt;
  if (d <= step) { P.x = p.x; P.z = p.z; if (p.wait) { P.wait = p.wait; P.sweep = 0; } else if (++P.i >= P.pts.length) P.done = true; return; }
  P.x += (dx / d) * step; P.z += (dz / d) * step; P.moving = true;
  P.yaw = wrap(P.yaw + wrap(Math.atan2(dx, dz) - P.yaw) * Math.min(1, dt * 8));
}

// ---- m01 archive_unseen ----
// the round from the room's kit: in at the door, a look into the room, along the aisle between the back shelves and the
// free-standing low row, a look up the far side aisle, back, a look up the near one, out
export function archivePlan(R) {
  const hw = R.w / 2, door = R.doors[0], inw = door.z < 0 ? 1 : -1, fwd = inw > 0 ? 0 : Math.PI, look = pv('archive_look');
  let x0 = Infinity, x1 = -Infinity, rz = 0, rd = 0.5;
  for (const k of R.kit) if (k.k === 'shelf' && k.col && k.h < 2) { x0 = Math.min(x0, k.x - k.w / 2); x1 = Math.max(x1, k.x + k.w / 2); rz = k.z; rd = k.d; }
  if (!Number.isFinite(x0)) { x0 = -0.8; x1 = 0.8; }
  const zA = (door.z + inw * 0.6 + rz - inw * rd / 2) / 2, xE = (x1 + hw - 0.45) / 2, xW = (x0 - hw + 0.45) / 2;
  const far = Math.abs(xE - door.x) > Math.abs(xW - door.x) ? xE : xW, near = far === xE ? xW : xE;
  const pts = [
    { x: door.x, z: door.z + inw * 0.45, wait: look * 0.67, look: fwd },
    { x: door.x, z: zA }, { x: far, z: zA, wait: look, look: fwd }, { x: near, z: zA, wait: look, look: fwd },
    { x: door.x, z: zA }, { x: door.x, z: door.z + inw * 0.15 },
  ];
  return { door: { x: door.x, z: door.z + inw * 0.7, yaw: fwd }, pts, boxes: boxesOf(R.kit), row: { x0, x1, z: rz, d: rd }, inw };
}
export function createArchive(R) {
  const plan = archivePlan(R), P = makePatrol(plan.pts, pv('walk_speed_m'));
  const st = {
    plan, phase: 'wait', t: 0, meter: 0, seen: false, checkpoint: plan.door,
    watcher: { x: P.x, z: P.z, yaw: P.yaw, on: false, moving: false },
    step(dt, L) {
      st.t += dt;
      if (st.phase === 'wait') { if (st.t < pv('archive_wait')) return null; st.phase = 'round'; }
      patrolStep(P, dt);
      const w = st.watcher; w.x = P.x; w.z = P.z; w.yaw = P.yaw; w.moving = P.moving; w.on = !P.done;
      if (P.done) { st.phase = 'gone'; return 'ok'; }
      st.seen = sees(w, L, plan.boxes); st.meter = fillStep(st.meter, st.seen, Math.hypot(L.x - w.x, L.z - w.z), dt);
      return st.meter >= 1 ? 'seen' : null;
    },
    // where he will be `ahead` seconds from now (the bot's foresight; allocates, not for the game's step)
    ahead(sec, dt = 0.1) { const Q = { ...P }; let t = st.t; const out = []; for (let k = 0; k < sec / dt; k++) { t += dt; if (t >= pv('archive_wait')) patrolStep(Q, dt); out.push({ x: Q.x, z: Q.z, yaw: Q.yaw, on: t >= pv('archive_wait') && !Q.done }); } return out; },
  };
  return st;
}

// ---- m02 lunch_break ----
export const lunchHours = () => pv('lunch_hours');
export const lunchOpen = (clockMin) => clockMin >= pv('lunch_hours')[0] * 60 && clockMin < pv('lunch_hours')[1] * 60;
export function lunchPlan(R) {
  const door = R.doors[0], inw = door.z < 0 ? 1 : -1, fwd = inw > 0 ? 0 : Math.PI;
  const cab = R.kit.find((k) => k.k === 'cabinet' && k.var === 'registry') || R.kit.find((k) => k.k === 'cabinet');
  const fx = Math.sin(cab.yaw), fz = Math.cos(cab.yaw), off = cab.d / 2 + 0.45;
  return { door: { x: door.x, z: door.z + inw * 0.7, yaw: fwd }, usher: { x: door.x, z: door.z + inw * 0.45, yaw: fwd }, outside: { x: door.x, z: door.z - inw * 0.5, yaw: fwd },
    stand: { x: cab.x + fx * off, z: cab.z + fz * off, yaw: cab.yaw + Math.PI }, boxes: boxesOf(R.kit), inw };
}
export function createLunch(R) {
  const plan = lunchPlan(R);
  const st = {
    plan, t: 0, held: 0, meter: 0, seen: false, cue: false, at: false, checkpoint: plan.door, stand: plan.stand,
    usher: { x: plan.usher.x, z: plan.usher.z, yaw: plan.usher.yaw, on: false },
    step(dt, L, holdE) {
      st.t += dt;
      const t = st.t, t1 = pv('lunch_first'), t2 = t1 + pv('lunch_gap'), dur = pv('lunch_look'), cue = pv('lunch_cue'), u = st.usher;
      u.on = (t >= t1 && t < t1 + dur) || (t >= t2 && t < t2 + dur);
      st.cue = !u.on && ((t >= t1 - cue && t < t1) || (t >= t2 - cue && t < t2));
      st.at = Math.hypot(L.x - plan.stand.x, L.z - plan.stand.z) < pv('cabinet_reach');
      if (holdE && st.at) st.held += dt;
      st.seen = sees(u, L, plan.boxes); st.meter = fillStep(st.meter, st.seen, Math.hypot(L.x - u.x, L.z - u.z), dt);
      if (st.meter >= 1) return 'caught';
      return st.held >= pv('registry_hold') ? 'ok' : null;
    },
  };
  return st;
}

// ---- paths: a polyline by distance along it ----
export function makePath(pts) {
  const n = pts.length, x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n);
  for (let i = 0; i < n; i++) { const p = pts[i]; x[i] = p[0]; if (p.length > 2) { y[i] = p[1]; z[i] = p[2]; } else z[i] = p[1]; if (i) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); }
  return { n, x, y, z, s, L: s[n - 1], k: 0 };
}
export function pathAt(P, s, out) {
  s = Math.max(0, Math.min(P.L, s));
  let k = Math.min(P.k, P.n - 2);
  while (k > 0 && P.s[k] > s) k--;
  while (k < P.n - 2 && P.s[k + 1] < s) k++;
  P.k = k;
  const L = P.s[k + 1] - P.s[k] || 1e-9, f = (s - P.s[k]) / L;
  out.x = P.x[k] + (P.x[k + 1] - P.x[k]) * f; out.y = P.y[k] + (P.y[k + 1] - P.y[k]) * f; out.z = P.z[k] + (P.z[k + 1] - P.z[k]) * f;
  out.yaw = Math.atan2(P.x[k + 1] - P.x[k], P.z[k + 1] - P.z[k]);
  return out;
}
const road = (id) => ISLAND.roads.find((r) => r.id === id).pts;
function nearestOn(pts, x, z) {   // { k (segment), t, x, z } of the point of a polyline nearest (x, z)
  let best = null;
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, az] = pts[k], [bx, bz] = pts[k + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) best = { k, t, x: px, z: pz, d };
  }
  return best;
}

// ---- m01 carry: the abbey square down the Salita to its foot (the rest), down Via Marina Est to the quay, along Via
// Marina to the harbour piazza ----
export function carryRoute() {
  const sal = road('salita_terra').slice().reverse(), vme = road('via_marina_est'), vm = road('via_marina'), J = vme[vme.length - 1];
  const j = nearestOn(sal, J[0], J[1]), pts = sal.slice(0, j.k + 1).concat([J]);
  const restI = pts.length - 1;
  for (let i = vme.length - 2; i >= 0; i--) pts.push(vme[i]);   // its harbour end is Via Marina's last point
  const iRoma = vm.findIndex((p) => p[0] === road('via_roma')[0][0] && p[1] === road('via_roma')[0][1]);
  for (let i = vm.length - 2; i >= iRoma; i--) pts.push(vm[i]);
  pts.push([FEATURES.piazza_marina.x, FEATURES.piazza_marina.z]);
  const path = makePath(pts);
  return { path, rest: path.s[restI] };
}
export function createCarry(route) {
  const P = route.path, Ls = pv('carry_stretch'), J = route.rest, E = P.L;
  const stretches = [[0, Math.min(Ls, J)], [Math.max(0, J - Ls), J], [Math.max(J, E - Ls), E]];
  const st = {
    path: P, stretches, s: 0, i: 0, phase: 'walk', rest: 0, cut: false, moving: false, checkpoint: { s: 0 },
    left: () => stretches[st.i][1] - st.s,
    step(dt, holdW) {
      st.moving = false;
      if (st.cut) return null;   // the game fades, then takeCut()
      if (st.phase === 'rest') { st.rest -= dt; if (st.rest <= 0) st.cut = true; return null; }
      const end = stretches[st.i][1];
      if (holdW) { st.s = Math.min(end, st.s + pv('carry_pace') * dt); st.moving = true; }
      if (st.s >= end - 1e-6) {
        if (st.i === 2) return 'ok';
        if (st.i === 1) { st.phase = 'rest'; st.rest = pv('carry_rest'); return null; }
        st.cut = true;
      }
      return null;
    },
    takeCut() { if (!st.cut) return; st.cut = false; st.i++; st.phase = 'walk'; st.s = stretches[st.i][0]; },
  };
  return st;
}

// ---- m01 lane_chase: the cliff stair from the Corricella landing up to the parapet (the dressing's stepped route 1) ----
export function chasePath(steps) {
  const pts = []; let last = null;
  for (const sg of steps) {
    if (sg.route !== 1) continue;
    if (!last || Math.hypot(sg.a.x - last.x, sg.a.z - last.z) > 1.5) pts.push([sg.a.x, sg.a.y, sg.a.z]);
    pts.push([sg.b.x, sg.b.y, sg.b.z]); last = sg.b;
  }
  return makePath(pts);
}
export function createChase(path) {
  const v = pv('run_speed') - pv('chase_margin'), head = pv('chase_lead'), start = pathAt(path, 0, { x: 0, y: 0, z: 0, yaw: 0 });
  const st = {
    path, v, t: 0, s: head, unseen: 0, cut: false, restarts: 0, d: Infinity, checkpoint: start,
    lena: { x: 0, y: 0, z: 0, yaw: 0, speed: v },
    step(dt, nico, seen) {
      if (st.cut) return null;
      st.t += dt; st.s = Math.min(path.L, st.s + v * dt); pathAt(path, st.s, st.lena);
      const L = st.lena; st.d = Math.hypot(nico.x - L.x, nico.z - L.z);
      if (st.d < pv('chase_reach') && Math.abs((nico.y || L.y) - L.y) < 1.5) return st.t <= pv('chase_time') ? 'caught' : 'stopped';
      if (st.s >= path.L || st.t > pv('chase_time')) return 'stopped';
      st.unseen = seen ? 0 : st.unseen + dt;
      if (st.unseen >= pv('chase_unseen')) { st.cut = true; st.restarts++; }
      return null;
    },
    takeCut() { st.cut = false; st.t = 0; st.s = head; st.unseen = 0; path.k = 0; pathAt(path, head, st.lena); },
  };
  pathAt(path, head, st.lena);
  return st;
}

// ---- m02 tail_ciro: from the quay by the cold stores west along Via Marina, up Via Roma to the clerk's house ----
export function tailRoute(stop) {
  const vm = road('via_marina'), vr = road('via_roma'), cs = FEATURES.cold_stores, a = nearestOn(vm, cs.x, cs.z), pts = [[a.x, a.z]];
  const iRoma = vm.findIndex((p) => p[0] === vr[0][0] && p[1] === vr[0][1]);
  for (let i = a.k; i >= iRoma; i--) pts.push(vm[i]);
  const b = nearestOn(vr, stop.x, stop.z);
  for (let i = 1; i <= b.k; i++) pts.push(vr[i]);
  pts.push([b.x, b.z]);
  return pts;
}
export function createTail() {
  const st = {
    t: 0, near: 0, far: 0, gap: 0,
    step(dt, gap, arrived) {
      st.t += dt; st.gap = gap;
      const G = pv('tail_grace');
      st.near = gap < pv('tail_near') ? st.near + dt : 0; st.far = gap > pv('tail_far') ? st.far + dt : 0;
      if (st.near > G || st.far > G) return 'lost';
      if (arrived) return gap <= pv('tail_far') ? 'ok' : 'lost';
      return null;
    },
  };
  return st;
}
// the clock hour Ciro leaves the quay on a date: tail_dusk before sunset
export function tailHour(y, m, d) { return (sunTimes(dayOfYear(y, m, d), pv('island_lat'), pv('island_lon'), utcOffset(y, m, d)).set - pv('tail_dusk')) / 60; }

// ================= missions 3 and 4 =================
register({
  wiki_sound: { t: 'Wikipedia, Sound pressure: normal conversation is about 40-60 dB SPL at 1 m; a point source loses 6 dB per doubling of the distance', u: 'https://en.wikipedia.org/wiki/Sound_pressure' },
}, {
  // m03 cold_store
  cold_clock: C(11, 'min', 'meltemi_bible', 'ESTIMATE (design, from the story bible): the alarm naps while the compressor runs, "Ten minutes. Maybe twelve."', [10, 12]),
  cold_rate: C(5, 's/s', 'meltemi_bible', 'ESTIMATE (design): game seconds per real second inside Cella 3 (the world\'s 30 is too fast to play a search, real time too slow): the clock lasts a little over two minutes', [2, 10]),
  cold_hold: C(2.5, 's', 'meltemi_bible', 'ESTIMATE (design): seconds of E at a marked spot (photograph the tubs, open the ledger, slip the paper band off its stack)', [1, 5]),
  cold_take: C(1.5, 'min', 'meltemi_bible', 'ESTIMATE (design, the bible: taking the ledger brings the crew sooner): minutes off the clock', [0.5, 3]),
  cold_tip: C(3, 'min', 'meltemi_bible', 'ESTIMATE (design, the bible: tipping the tubs costs time): four tubs of seawater and mussels down the ice hatch', [1.5, 5]),
  cold_fight_t: C(40, 's', 'meltemi_bible', 'ESTIMATE (design): the crewman at the hatch holds Lena this long before the rest of the crew comes round (the fight is lost)', [20, 60]),
  // m03 escape
  esc_wait: C(8, 's', 'meltemi_bible', 'ESTIMATE (design): from the escape start to the chaser casting off or pulling out', [4, 15]),
  esc_catch_r: C(4, 'm', 'meltemi_bible', 'ESTIMATE (design): the chaser alongside (a boat\'s length, a van\'s bumper)', [2, 8]),
  esc_catch_t: C(3, 's', 'meltemi_bible', 'ESTIMATE (design): that long alongside and they are caught', [1.5, 6]),
  esc_hit_v: C(2.5, 'm/s', 'meltemi_bible', 'ESTIMATE: a grounding or a bump on a solid faster than this holes or swamps the gozzo (the escape\'s capsize)', [1.5, 4]),
  esc_end_r: C(25, 'm', 'meltemi_bible', 'ESTIMATE (design): the escape is over within this of its end (the RHIB off the breakwater head; the top of the Salita)', [10, 40]),
  esc_gap: C(8, 'm', 'meltemi_bible', 'ESTIMATE (design): Lena\'s scooter keeps this far behind Nico\'s', [4, 15]),
  esc_van_v: C(14, 'm/s', 'meltemi_bible', 'ESTIMATE (design): Bebè\'s top speed in the van on the harbour road and the Salita (50 km/h, the town limit, pushed)', [10, 18]),
  // m04 tail_tonino
  tt_pace: C(1.0, 'm/s', 'iraq_walk', 'ESTIMATE: Tonino through the feast crowd, near the 0.97 m/s measured at a crowded religious occasion', [0.8, 1.3]),
  tt_near: C(15, 'm', 'meltemi_bible', 'ESTIMATE (design, from the story bible): keep 15-40 m behind him (the near edge)', [10, 20]),
  tt_far: C(40, 'm', 'meltemi_bible', 'ESTIMATE (design, from the story bible): keep 15-40 m behind him (the far edge)', [30, 50]),
  tt_lost: C(60, 'm', 'meltemi_bible', 'ESTIMATE (design, from the story bible): over 60 m for 15 s and he is lost', [45, 80]),
  tt_lost_t: C(15, 's', 'meltemi_bible', 'ESTIMATE (design, from the story bible): over 60 m for 15 s and he is lost', [10, 25]),
  tt_look: C(3, 's', 'meltemi_bible', 'ESTIMATE (design): how long he stands at a corner looking back', [1.5, 5]),
  tt_cue: C(3, 's', 'meltemi_bible', 'ESTIMATE (design): he slows this long before he turns round (the warning: at the first corner the nearest cover is 6-7 m off the way), and Tonino\'s glances at the parapet are cued as long', [1.5, 5]),
  tt_start: C(25, 'm', 'meltemi_bible', 'ESTIMATE (design): Nico starts this far behind him', [15, 40]),
  feast_crowd_k: C(2.5, '', 'philpot2020', 'ESTIMATE (design): the feast multiplies the people out in the lanes by this while the tail runs (through the crowd\'s festival hook)', [1.5, 4]),
  // m04 record
  rec_ear: C(10, 'm', 'wiki_sound', 'ESTIMATE: a phone held up picks the talk out within this (speech of 50-60 dB at 1 m is 30-40 dB at 10 m, about the quiet behind the abbey)', [5, 15]),
  rec_line_s: C(3.5, 's', 'meltemi_bible', 'ESTIMATE (design): seconds per spoken line of the meeting (its length is its lines)', [2.5, 5]),
  rec_wait: C(20, 's', 'meltemi_bible', 'ESTIMATE (design): from the start to the talk beginning (time to get within earshot)', [10, 40]),
  rec_late: C(3, 's', 'meltemi_bible', 'ESTIMATE (design): recording that starts later than this into the talk misses its start (half)', [1, 6]),
  rec_glance_t: C(9, 's', 'meltemi_bible', 'ESTIMATE (design): Tonino glances back over a shoulder this often while they talk', [5, 15]),
  rec_glance_d: C(2, 's', 'meltemi_bible', 'ESTIMATE (design): each glance lasts this long', [1, 4]),
  // m04 the statue on the abbey steps (dress)
  statue_h: C(1.6, 'm', 'meltemi_bible', 'ESTIMATE (design): the Archangel on his litter, about life size (the litter and its bearers\' shoulders are the float\'s, float_len, float_w, shoulder_h)', [1.2, 2.2]),
});
Object.assign(PIECES, { cold_store: 'timed', escape: 'escape', tail_tonino: 'tailfoot', record: 'record' });

// ---- m03 cold_store: Cella 3 on the clock ----
// the marked spots from the room's kit (room-local): the middle tub on its pallet, the ledger shelf, the crate stack where
// the paper band lies; in at the front door, out by the ice hatch. A spot is worked from beside it, facing it.
const COLD_TASKS = ['tubs', 'ledger', 'band'];
export function coldPlan(R) {
  const front = R.doors.find((d) => !d.hatch) || R.doors[0], hatch = R.doors.find((d) => d.hatch) || front, inw = front.z < 0 ? 1 : -1, fwd = inw > 0 ? 0 : Math.PI;
  const beside = (k) => { const onX = Math.abs(k.x) >= Math.abs(k.z), s = onX ? -Math.sign(k.x) : -Math.sign(k.z), o = (onX ? k.w : k.d) / 2 + 0.45;
    const x = k.x + (onX ? s * o : 0), z = k.z + (onX ? 0 : s * o); return { x, z, yaw: Math.atan2(k.x - x, k.z - z) }; };
  const tubs = R.kit.filter((k) => k.k === 'tub' && (k.y || 0) > 0).sort((a, b) => a.z - b.z);
  const shelf = R.kit.find((k) => k.k === 'shelf' && k.var === 'ledgers') || R.kit.find((k) => k.k === 'shelf');
  const crate = R.kit.filter((k) => k.k === 'crate' && k.col).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  const so = shelf.d / 2 + 0.45;
  return {
    door: { x: front.x, z: front.z + inw * 0.7, yaw: fwd }, nico: { x: front.x + 0.75, z: front.z + inw * 0.45, yaw: fwd },
    hatch: { x: hatch.x, z: hatch.z - inw * 0.6, yaw: fwd + Math.PI }, boxes: boxesOf(R.kit),
    spots: { tubs: beside(tubs[tubs.length >> 1]), ledger: { x: shelf.x + Math.sin(shelf.yaw) * so, z: shelf.z + Math.cos(shelf.yaw) * so, yaw: shelf.yaw + Math.PI }, band: beside(crate) },
  };
}
// step(dt real s, L { x, z } room-local, holdE, exit 'hatch' | 'door' | null, fight 'won' | 'lost' | null) -> 'ok' | 'caught' | null
// The clock (left, game seconds) runs at cold_rate; at the ledger the runner plays the scene (scene: true; paused while it
// plays) and its choices cost minutes (cost(flags)). Clock out: the crewman at the hatch (phase 'fight').
export function createColdStore(R) {
  const plan = coldPlan(R);
  const st = {
    plan, checkpoint: plan.door, phase: 'search', left: pv('cold_clock') * 60, held: { tubs: 0, ledger: 0, band: 0 }, done: { tubs: false, ledger: false, band: false },
    n: 0, at: null, scene: false, paused: false, costed: false, cost0: 0, fightT: 0,
    step(dt, L, holdE, exit, fight) {
      if (st.phase === 'fight') { st.fightT += dt; if (fight === 'won') return 'ok'; return fight === 'lost' || st.fightT >= pv('cold_fight_t') ? 'caught' : null; }
      if (exit === 'hatch') return 'ok';
      if (st.paused) return null;
      st.left -= dt * pv('cold_rate'); st.at = null;
      if (!exit) for (let i = 0; i < COLD_TASKS.length; i++) { const k = COLD_TASKS[i], p = plan.spots[k]; if (!st.done[k] && Math.hypot(L.x - p.x, L.z - p.z) < pv('cabinet_reach')) { st.at = k; break; } }
      if (st.at && holdE) { st.held[st.at] += dt; if (st.held[st.at] >= pv('cold_hold')) { st.done[st.at] = true; st.n++; if (st.at === 'ledger') st.scene = true; st.at = null; } }
      if (st.left <= 0) { st.left = 0; st.phase = 'fight'; st.fightT = 0; }
      return null;
    },
    // the ledger scene's choices (its flags) cost minutes off the clock, once; returns the minutes
    cost(flags) { if (st.costed) return 0; st.costed = true; const m = (flags.ledger_taken ? pv('cold_take') : 0) + (flags.dumped_mussels ? pv('cold_tip') : 0); st.left = Math.max(0, st.left - m * 60); st.cost0 = m; return m; },
  };
  return st;
}

// ---- m03 escape: the San Gennaro across the basin and out past the breakwater head, or two scooters along Via Marina
// east, Via Marina Est and up the Salita; chased by 'o Russo's boat or Bebè's van ----
// step(dt, lead { x, z }, chaser { x, z } | null (not out yet), hit (the lead's ride crashed: a fall, a grounding or a
// bump at speed)) -> 'ok' | 'crashed' | null; why: 'crash' | 'caught'
export function createEscape(kind, end) {
  const st = {
    kind, end, t: 0, close: 0, gap: Infinity, d: Infinity, go: false, why: null,
    step(dt, lead, chaser, hit) {
      st.t += dt; st.go = st.t >= pv('esc_wait');
      if (hit) { st.why = 'crash'; return 'crashed'; }
      st.d = Math.hypot(lead.x - end.x, lead.z - end.z);
      if (st.d < pv('esc_end_r')) return 'ok';
      st.gap = chaser ? Math.hypot(lead.x - chaser.x, lead.z - chaser.z) : Infinity;
      st.close = st.gap < pv('esc_catch_r') ? st.close + dt : 0;
      if (st.close >= pv('esc_catch_t')) { st.why = 'caught'; return 'crashed'; }
      return null;
    },
  };
  return st;
}
export const boatHit = (event, speed) => event > 0 && speed > pv('esc_hit_v');
// the boat escape's places from the harbour works: the start off the foot of Cella 3's slip (bow to the harbour mouth),
// the RHIB's station off the breakwater head (seaward of it), the mouth between the breakwater head and the lee mole's
export function boatStations(D) {
  const slip = D.decks.find((d) => d.kind === 'slip'), lee = D.decks.find((d) => d.kind === 'leemole'), bw = D.bw, head = bw.pts[bw.pts.length - 1];
  const lx = lee.x + lee.ux * lee.L, lz = lee.z + lee.uz * lee.L, mouth = { x: (head[0] + lx) / 2, z: (head[1] + lz) / 2 };
  const sx = slip.x + slip.ux * (slip.L + 6), sz = slip.z + slip.uz * (slip.L + 6), yaw = Math.atan2(-(mouth.z - sz), mouth.x - sx);   // (a boat heads along (cos, -sin))
  const rhib = { x: head[0] + bw.sx * 16, z: head[1] + bw.sz * 16 };
  return { start: { x: sx, z: sz, yaw }, mouth, rhib: { ...rhib, yaw: Math.atan2(-(mouth.z - rhib.z), mouth.x - rhib.x) }, head: { x: head[0], z: head[1] } };
}
// the scooters' way: from the point of Via Marina nearest `from` east to its end, Via Marina Est up to the Salita, the
// Salita up to the abbey square
export function scooterRoute(from) {
  const vm = road('via_marina'), vme = road('via_marina_est'), sal = road('salita_terra'), a = nearestOn(vm, from.x, from.z), pts = [[a.x, a.z]];
  for (let i = a.k + 1; i < vm.length; i++) pts.push(vm[i]);
  for (let i = 1; i < vme.length; i++) pts.push(vme[i]);
  const J = vme[vme.length - 1], j = nearestOn(sal, J[0], J[1]);
  for (let i = j.k + 1; i < sal.length; i++) pts.push(sal[i]);
  return pts;
}

// Bebè's van along the scooters' way: pure pursuit on a driving path (js/sim/pilot.js routePath: points with vmax),
// braking for the bends ahead as js/sim/driver.js does, without its allocation. control(car { x, z, hx, hz, v, wheelbase,
// maxSteer }, out) -> out { throttle, brake, steer, handbrake }; i: the path point reached
export function createChaseDriver(path) {
  const P = path.pts, M = P.length, clamp = (v) => Math.max(0, Math.min(1, v));
  const D = {
    i: 0,
    control(car, out) {
      let best = D.i, bd = Infinity;
      for (let k = 0; k < 30 && D.i + k < M; k++) { const p = P[D.i + k], d = Math.hypot(p.x - car.x, p.z - car.z); if (d < bd) { bd = d; best = D.i + k; } }
      D.i = best;
      const ld = Math.max(4, Math.min(16, 3 + car.v * 0.8)), t = P[Math.min(M - 1, D.i + Math.round(ld / 2))], tx = t.x - car.x, tz = t.z - car.z;
      const alpha = Math.atan2(car.hx * tz - car.hz * tx, car.hx * tx + car.hz * tz), delta = Math.atan(2 * car.wheelbase * Math.sin(alpha) / Math.max(Math.hypot(tx, tz), 1));
      let vT = P[D.i].vmax; const dec = pv('drv_decel');
      for (let k = 1; k <= 25 && D.i + k < M; k++) { const v = P[D.i + k].vmax; vT = Math.min(vT, Math.sqrt(v * v + 4 * dec * k)); }
      if (D.i >= M - 3) vT = 0;
      const err = vT - car.v; out.throttle = clamp(err * 0.6); out.brake = clamp(-err * 0.5); out.steer = Math.max(-1, Math.min(1, delta / car.maxSteer)); out.handbrake = 0;
      return out;
    },
  };
  return D;
}

// ---- m04 tail_tonino: Tonino on foot from the abbey square down the top of the Salita and through the lanes to the
// parapet; he turns and looks back at the corners marked look ----
// The lane between the Salita and the parapet: its corners were found by a grid search over the town's footprints
// (tests_pieces checks every leg is clear of them). wall: the parapet place's stand.
const LANE = [[854, -496], [865, -489], [882, -497], [895, -510]];
export function toninoRoute(wall) {
  const sal = road('salita_terra'), n = sal.length, pts = [sal[n - 1], sal[n - 2], sal[n - 3], ...LANE, [wall.x, wall.z]];
  const path = makePath(pts), at = (p) => path.s[pts.indexOf(p)];
  return { path, looks: [at(sal[n - 3]), at(LANE[1]), at(LANE[3])] };
}
// step(dt, nico { x, z }, clear(ax, az, bx, bz) (a line of sight past the buildings)) -> 'ok' | 'spotted' | null; over
// tt_lost for tt_lost_t: cut (the game fades), takeCut() puts him back at the last corner he turned at, Nico tt_start behind
export function createTailFoot(route) {
  const P = route.path, looks = route.looks, NP = { ...P, k: 0 };
  const st = {
    path: P, s: pv('tt_start'), t: 0, phase: 'walk', look: 0, li: 0, cue: false, far: 0, gap: 0, seen: false, cut: false, restarts: 0, corner: 0,
    tonino: { x: 0, y: 0, z: 0, yaw: 0, on: true, moving: true }, checkpoint: { x: 0, y: 0, z: 0, yaw: 0 },
    step(dt, nico, clear) {
      if (st.cut) return null;
      st.t += dt; const T = st.tonino;
      if (st.phase === 'look') { st.look -= dt; if (st.look <= 0) { st.phase = 'walk'; st.li++; } }
      else {
        const next = st.li < looks.length ? looks[st.li] : Infinity;
        st.s = Math.min(P.L, next, st.s + pv('tt_pace') * dt);
        if (st.s >= next) { st.phase = 'look'; st.look = pv('tt_look'); st.corner = next; }
      }
      pathAt(P, st.s, T); T.moving = st.phase === 'walk' && st.s < P.L;
      if (st.phase === 'look') T.yaw = wrap(T.yaw + Math.PI);
      st.cue = st.phase === 'walk' && st.li < looks.length && looks[st.li] - st.s < pv('tt_pace') * pv('tt_cue');
      st.gap = Math.hypot(nico.x - T.x, nico.z - T.z);
      st.seen = st.phase === 'look' && inCone(T, nico.x, nico.z) && clear(T.x, T.z, nico.x, nico.z);
      if (st.seen) return 'spotted';
      st.far = st.gap > pv('tt_lost') ? st.far + dt : 0;
      if (st.far >= pv('tt_lost_t')) { st.cut = true; st.restarts++; return null; }
      return st.s >= P.L ? 'ok' : null;
    },
    takeCut() { st.cut = false; st.far = 0; st.phase = 'walk'; st.s = Math.max(st.corner, pv('tt_start')); P.k = 0; NP.k = 0; pathAt(P, st.s, st.tonino); st.nicoAt(st.checkpoint); },
    // where Nico starts: tt_start behind Tonino along the way
    nicoAt(out) { pathAt(NP, Math.max(0, st.s - pv('tt_start')), out); return out; },
  };
  pathAt(P, st.s, st.tonino); st.nicoAt(st.checkpoint);
  return st;
}

// ---- m04 record: Lena's phone held up behind the parapet while Valli, Tonino and 'o Russo talk ----
// the talk lasts its lines (the meeting scene's lines before Lena's) at rec_line_s each
export function meetingTalk() {
  const s = SCENES.m04_meeting; let n = 0;
  for (const k of Object.keys(s.nodes)) { const nd = s.nodes[k]; if (nd.line && nd.who && nd.who !== 'lena') n++; }
  return n * pv('rec_line_s');
}
// wall: the parapet place { x, z, yaw } (they look out over the Corricella); Tonino in the middle
export function meetingPlan(wall) {
  const fx = Math.sin(wall.yaw), fz = Math.cos(wall.yaw), rx = fz, rz = -fx;
  const speakers = ['valli', 'tonino', 'russo'].map((id, i) => ({ id, x: wall.x + rx * (i - 1) * 1.1, z: wall.z + rz * (i - 1) * 1.1, yaw: wall.yaw - (i - 1) * 0.35 }));
  return { speakers, tonino: speakers[1], centre: { x: wall.x, z: wall.z }, back: { x: -fx, z: -fz }, side: { x: rx, z: rz } };
}
// step(dt, L { x, z }, holdE, clear) -> 'full' | 'half' when the talk ends. The talk begins rec_wait in; Tonino glances
// back over alternate shoulders every rec_glance_t (cued tt_cue before; side: +1 his right, -1 his left); seen at a
// glance, E let go, or out of earshot once recording: broken off (half); started over rec_late into the talk: late (half)
export function createRecord(plan, talkS) {
  const tn = plan.tonino, GL = 0.9;
  const st = {
    plan, talkS, t: 0, phase: 'wait', started: -1, broken: false, ear: false, seen: false, glance: false, cue: false, side: 1, rec: false,
    watcher: { x: tn.x, z: tn.z, yaw: tn.yaw, on: false },
    step(dt, L, holdE, clear) {
      st.t += dt; const T = st.t - pv('rec_wait'), g = pv('rec_glance_t'), k = Math.floor(Math.max(0, T) / g), ph = Math.max(0, T) - k * g;
      st.phase = T < 0 ? 'wait' : T < talkS ? 'talk' : 'done';
      st.ear = Math.hypot(L.x - plan.centre.x, L.z - plan.centre.z) <= pv('rec_ear');
      st.glance = st.phase === 'talk' && k >= 1 && ph < pv('rec_glance_d');
      st.cue = st.phase === 'talk' && !st.glance && ph > g - pv('tt_cue') && T + (g - ph) < talkS;
      st.side = (st.glance ? k : k + 1) % 2 ? 1 : -1;
      const w = st.watcher; w.on = st.glance; w.yaw = wrap(tn.yaw + Math.PI - st.side * GL);
      st.seen = w.on && inCone(w, L.x, L.z) && clear(w.x, w.z, L.x, L.z);
      if (st.phase === 'talk') {
        st.rec = holdE && st.ear && !st.seen;
        if (st.rec && st.started < 0) st.started = T;
        if (st.started >= 0 && !st.rec) st.broken = true;
      } else st.rec = false;
      if (st.phase === 'done') return st.started >= 0 && st.started <= pv('rec_late') && !st.broken ? 'full' : 'half';
      return null;
    },
  };
  return st;
}

// ================= missions 5 and 6 =================
register({}, {
  // m05 lane_fight
  fight_time: C(60, 's', 'meltemi_bible', 'ESTIMATE (design): the lane fight is lost if neither man is down by then (the bystanders and the call close it)', [30, 90]),
  // m05 search
  drop_hold: C(3, 's', 'meltemi_bible', 'ESTIMATE (design): seconds of E at the bin to pull off the aprons and headscarves and push them in', [1.5, 6]),
  search_sev: C(0.5, '', 'meltemi_bible', 'ESTIMATE (design): the severity of the lane fight the witness reports when the piece starts the search (a blow that knocks someone down: the injury side of the police model, js/sim/police)', [0.4, 0.7]),
  home_reach: C(2.5, 'm', 'hall1966', 'ESTIMATE: at Teresa\'s door (in off the lane) within this of the spot in front of it (a step and a reach)', [1.5, 5]),
  // m06 delivery_drive
  dlv_ready: C(20.5, 'h', 'meltemi_bible', 'ESTIMATE (design): the cool box is ready at the cold stores half an hour before it is due at the villa', [19.5, 20.75]),
  dlv_due: C(21, 'h', 'meltemi_bible', 'ESTIMATE (design, from the story bible): the box at Valli\'s villa at nine', [21, 21]),
  dlv_late: C(21.5, 'h', 'meltemi_bible', 'ESTIMATE (design, from the story bible): after 21:30 the dinner is served without him (late, soft)', [21.5, 21.5]),
  dlv_rate: C(6, 's/s', 'meltemi_bible', 'ESTIMATE (design): game seconds per real second while the delivery runs (the world\'s 30 would make a five-minute drive two and a half hours of evening; real time would give the deadline no bite): 21:00 is about five real minutes after the box is ready', [3, 10]),
  // m06 grove
  grove_hand: C(32, 's', 'meltemi_bible', 'ESTIMATE (design): from the start to the envelope crossing the table (time to come down the grove within reach)', [20, 60]),
  grove_hand_d: C(8, 's', 'meltemi_bible', 'ESTIMATE (design): how long the envelope is in view over the table', [5, 15]),
  grove_look1: C(12, 's', 'meltemi_bible', 'ESTIMATE (design): Valli looks up into the trees (from the start)', [6, 20]),
  grove_look2: C(27, 's', 'meltemi_bible', 'ESTIMATE (design): Aldo looks up, nervous, just before the handover', [18, 40]),
  grove_look3: C(44, 's', 'meltemi_bible', 'ESTIMATE (design): Valli looks up again after it', [36, 70]),
  grove_look_d: C(3, 's', 'meltemi_bible', 'ESTIMATE (design): how long a look up the slope lasts', [1.5, 5]),
  grove_cue: C(2.5, 's', 'meltemi_bible', 'ESTIMATE (design): a chair scrapes this long before someone looks up (the cue in the objective)', [1, 4]),
  grove_photo_r: C(22, 'm', 'meltemi_bible', 'ESTIMATE (design): farthest the phone makes out the envelope and the hands at night by the table\'s lantern', [12, 35]),
  grove_tree_r: C(0.25, 'm', 'pl_lemon', 'ESTIMATE: half-width of a lemon tree trunk with its low branches, what hides a person close behind it from the terrace (a garden lemon kept under 3 m)', [0.1, 0.6]),
});
Object.assign(PIECES, { lane_fight: 'fight', search: 'search', delivery_drive: 'drive', grove: 'grove' });

// ---- m05 lane_fight: Nico and Bebè in the lane (the fight itself is js/sim/fight.js, played by the game's fight system) ----
export function createLaneFight() {
  const st = {
    t: 0, checkpoint: null,
    step(dt, bebeDown, nicoDown) { st.t += dt; if (bebeDown) return 'won'; if (nicoDown || st.t >= pv('fight_time')) return 'lost'; return null; },
  };
  return st;
}

// ---- m05 search: the police search the fight's call starts; the aprons into a bin, then Teresa's door unseen ----
// lets: the lets' place (its stand, the lane where the fight was, is the checkpoint; its bin); home: Teresa's place
export function searchPlan(lets, home) {
  return { start: lets.stand, crime: { x: lets.stand.x, z: lets.stand.z }, bin: lets.bin ? lets.bin.use : null, home: { x: home.x, z: home.z } };
}
export function createSearch(plan) {
  const st = {
    plan, t: 0, held: 0, dropped: false, drop: false, atBin: false, home: Infinity, checkpoint: plan.start,
    step(dt, L, holdE, inSight, arrested) {
      st.t += dt;
      if (arrested) return 'arrested';
      const b = plan.bin; st.atBin = !st.dropped && !!b && Math.hypot(L.x - b.x, L.z - b.z) < pv('cabinet_reach');
      if (st.atBin && holdE) { st.held += dt; if (st.held >= pv('drop_hold')) { st.dropped = true; st.drop = true; st.atBin = false; } }
      st.home = Math.hypot(L.x - plan.home.x, L.z - plan.home.z);
      return st.home < pv('home_reach') && !inSight ? 'escaped' : null;
    },
  };
  return st;
}

// ---- m06 delivery_drive: the cool box from the cold stores to the villa on Poggio Chiaia by 21:00 ----
export function createDelivery(due = pv('dlv_due') * 60, late = pv('dlv_late') * 60) {   // (game minutes; m08's ferry race moves them)
  const st = {
    t: 0, due, late, checkpoint: null,
    step(dt, clockMin, arrived) { st.t += dt; if (!arrived) return null; return clockMin <= st.late ? 'ok' : 'late'; },
  };
  return st;
}
// the way: from the point of Via Marina nearest `from` west to Via Roma, up Via Roma to Centro, down Via Chiaia to the
// point nearest the villa's stop
export function deliveryRoute(from, park) {
  const vm = road('via_marina'), vr = road('via_roma'), vc = road('via_chiaia'), a = nearestOn(vm, from.x, from.z), pts = [[a.x, a.z]];
  const iRoma = vm.findIndex((p) => p[0] === vr[0][0] && p[1] === vr[0][1]);
  for (let i = a.k; i >= iRoma; i--) pts.push(vm[i]);
  for (let i = 1; i < vr.length; i++) pts.push(vr[i]);
  const b = nearestOn(vc, park.x, park.z);
  for (let i = 1; i <= b.k; i++) pts.push(vc[i]);
  pts.push([b.x, b.z]);
  return pts;
}

// ---- m06 grove: the lemon grove above the villa's terrace at night ----
// the blockers near the villa (the baked dressing): each lemon as a box grove_tree_r across to its top, the garden's and
// the terrace's walls; tops above sea level
export function groveBoxes(D, V) {
  const out = [], r = pv('grove_tree_r') + BOX_PAD, G = V.garden, R = Math.hypot(G.w, G.l) / 2 + 6, cx = G.x + V.up.x * G.l / 2, cz = G.z + V.up.z * G.l / 2;
  for (const it of D.items) {
    if (Math.hypot(it.x - cx, it.z - cz) > R) continue;
    if (it.t === 'plemon') out.push({ k: 'tree', x: it.x, z: it.z, c: 1, s: 0, hw: r, hd: r, h: it.y + it.h });
    else if (it.t === 'pwall' && (it.kind === 'garden' || it.kind === 'terrace')) out.push({ k: 'wall', x: it.x, z: it.z, c: Math.cos(it.yaw), s: Math.sin(it.yaw), hw: it.L / 2 + BOX_PAD, hd: it.w / 2 + BOX_PAD, h: it.y + it.h });
  }
  return out;
}
// the watchers in two facing chairs at the table; they look up the garden (V.up) at grove_look1..3: Valli, Aldo, Valli
export function grovePlan(D, V) {
  const s = V.seats, a = s[1] || s[0], b = s[3] || s[2] || s[0], upYaw = Math.atan2(V.up.x, V.up.z);
  const w = (q, id) => ({ id, x: q.x, z: q.z, y: V.table.y, sit: q.yaw });
  return { top: V.top, table: V.table, upYaw, boxes: groveBoxes(D, V), watchers: [w(a, 'valli'), w(b, 'aldo')], looks: [[pv('grove_look1'), 0], [pv('grove_look2'), 1], [pv('grove_look3'), 0]] };
}
export function createGrove(plan) {
  const T = plan.table, W = plan.watchers.map((q) => ({ id: q.id, x: q.x, z: q.z, y: q.y, yaw: q.sit, sit: q.sit, on: false })), cam = { x: 0, y: 0, z: 0, moving: true };
  const st = {
    plan, t: 0, meter: 0, seen: false, photo: 0, hand: false, handCue: false, cue: -1, look: -1, inRange: false, clear: false, shooting: false, cut: false, restarts: 0, checkpoint: plan.top, watchers: W,
    step(dt, L, holdE) {
      if (st.cut) return null;
      st.t += dt; const t = st.t, d = pv('grove_look_d'), h0 = pv('grove_hand'), h1 = h0 + pv('grove_hand_d');
      st.look = -1; st.cue = -1;
      for (let i = 0; i < plan.looks.length; i++) { const [lt, who] = plan.looks[i]; if (t >= lt && t < lt + d) st.look = who; else if (t >= lt - pv('grove_cue') && t < lt) st.cue = who; }
      for (let i = 0; i < W.length; i++) { const w = W[i]; w.on = st.look === i; w.yaw = w.on ? plan.upYaw : w.sit; }
      st.hand = t >= h0 && t < h1; st.handCue = !st.hand && t >= h0 - pv('grove_cue') && t < h0;
      // the photograph: standing with the phone at eye height, within reach of the table and with a clear line to it
      const dT = Math.hypot(L.x - T.x, L.z - T.z); st.inRange = dT <= pv('grove_photo_r');
      st.clear = st.inRange && clearLine(L.x, L.z, (L.y || 0) + pv('sp_eye_h'), T.x, T.z, T.top, plan.boxes);
      st.shooting = !!holdE;
      if (st.hand && holdE && st.clear) st.photo += dt;
      if (st.photo >= pv('cold_hold')) return 'ok';
      // seen: a watcher looking up sees her (standing while she shoots)
      cam.x = L.x; cam.y = L.y || 0; cam.z = L.z; cam.moving = L.moving || st.shooting;
      let seen = false, dn = Infinity; for (let i = 0; i < W.length; i++) if (sees(W[i], cam, plan.boxes)) { seen = true; dn = Math.min(dn, Math.hypot(L.x - W[i].x, L.z - W[i].z)); }
      st.seen = seen; st.meter = fillStep(st.meter, seen, dn, dt);
      if (st.meter >= 1) return 'seen';
      if (t >= h1) { st.cut = true; st.restarts++; }   // the envelope is in Aldo's pocket: from the top again
      return null;
    },
    takeCut() { st.cut = false; st.t = 0; st.meter = 0; st.photo = 0; st.look = -1; st.cue = -1; st.hand = false; for (const w of W) { w.on = false; w.yaw = w.sit; } },
  };
  return st;
}

// ================= missions 7 and 8 =================
register({}, {
  // m07 to_cave
  cave_cruise: C(10, 'm/s', 'yamaha_f40', 'ESTIMATE: Davide\'s RHIB on the run round the coast, about 19 kn (under the 21-26 kn she makes flat out)', [8, 12]),
  cave_r: C(20, 'm', 'meltemi_bible', 'ESTIMATE (design): at the cave within this of its mouth', [10, 30]),
  cave_channel: C(300, 'm', 'meltemi_bible', 'ESTIMATE (design): the back channel, the last stretch to the mouth, where Nico takes the helm (nico_shared_channel) and the player may take it from him', [150, 500]),
  // m07 boat_chase
  bc_wait: C(5, 's', 'meltemi_bible', 'ESTIMATE (design): from the chase start to the Meltemi under way', [2, 10]),
  bc_gap: C(70, 'm', 'meltemi_bible', 'ESTIMATE (design): the pursuer starts this far out from the cave mouth, where they filmed from', [40, 120]),
  bc_lost: C(300, 'm', 'meltemi_bible', 'ESTIMATE (design, from the story bible): over 300 m behind her for 30 s and she escapes (soft)', [300, 300]),
  bc_lost_t: C(30, 's', 'meltemi_bible', 'ESTIMATE (design, from the story bible): over 300 m behind her for 30 s and she escapes', [30, 30]),
  bc_reach: C(40, 'm', 'meltemi_bible', 'ESTIMATE (design): within reach of her when she stops on the shoal (a hail, a line thrown from close in)', [20, 60]),
  bc_pace: C(0.9, '', 'meltemi_bible', 'ESTIMATE (design): her pace as a share of the pursuer\'s top speed: loaded with two divers and the bags, her engine overheating (it dies on the shoal)', [0.8, 0.97]),
  bc_dies: C(14, 'm', 'meltemi_bible', 'ESTIMATE (design): her engine dies this far off the shoal\'s edge and she runs on onto it', [5, 25]),
  // m08 ferry_race (the deadline rule of m06's delivery)
  ferry_lift: C(14 + 10 / 60, 'h', 'meltemi_bible', 'ESTIMATE (design, from the story bible): the ramp lifts at 14:10', [14.16, 14.17]),
  ferry_delay: C(5, 'min', 'meltemi_bible', 'ESTIMATE (design, from the story bible): about five minutes later when Peppe\'s ramp chain is twisted (m08_ramp_delayed)', [4, 6]),
  ferry_rate: C(10, 's/s', 'meltemi_bible', 'ESTIMATE (design): game seconds per real second while the race runs (as dlv_rate): the 45 minutes from the call to the ramp are four and a half real minutes', [5, 15]),
  ferry_ramp_s: C(45, 's', 'dr_fauno', 'ESTIMATE: the stern ramp lifting to its stowed stand (no ramp data in the source)', [20, 90]),
  ferry_out_v: C(2.5, 'm/s', 'morace_park', 'ESTIMATE: the ferry leaving the harbour at about 5 knots, the coastal band\'s limit for small craft', [1.5, 3.1]),
  ferry_acc_s: C(40, 's', 'dr_fauno', 'ESTIMATE: the time constant of a 70 m ferry getting under way', [20, 90]),
  ferry_gone: C(350, 'm', 'dr_fauno', 'ESTIMATE (design): this far out past the harbour mouth she has left the scene', [200, 600]),
  // m08 port_check
  port_through: C(6, 'm', 'meltemi_bible', 'ESTIMATE (design): through the check, within this of the ramp area\'s middle', [3, 10]),
});
Object.assign(PIECES, { to_cave: 'boat', boat_chase: 'boatchase', ferry_race: 'drive', port_check: 'portcheck' });

// ---- m07 to_cave: from the lee mole round the north-east coast to the Punta Est cave ----
// The way: open water 100-200 m off the coast (tests_pieces checks every leg for depth): from the lee mole's seaward
// face north past its head, east along the north coast, down the east coast past the Corricella, round the north-east
// shelf and south to the cave's mouth. step(dt, boat { x, z }, hit (capsized or aground)) -> 'ok' | 'capsized' | null;
// channel: in the last cave_channel metres
const CAVE_WAY = [[366, -935], [450, -990], [700, -975], [900, -900], [1080, -760], [1130, -520], [1350, -440], [1560, -330], [1610, -80], [1590, 120]];
export function caveRoute(D) {
  const lee = D.decks.find((d) => d.kind === 'leemole'), a = Math.min(lee.L - 8, 26), o = lee.W / 2 + 3, c = D.places.punta_est_cave;
  return [[lee.x + lee.ux * a - lee.uz * o, lee.z + lee.uz * a + lee.ux * o], ...CAVE_WAY, [c.x, c.z]];
}
export function createToCave(goal) {
  const st = {
    goal, t: 0, d: Infinity, channel: false, why: null,
    step(dt, at, hit) {
      st.t += dt; if (hit) { st.why = 'capsized'; return 'capsized'; }
      st.d = Math.hypot(at.x - goal.x, at.z - goal.z); st.channel = st.d < pv('cave_channel');
      return st.d < pv('cave_r') ? 'ok' : null;
    },
  };
  return st;
}

// ---- m07 boat_chase: the Meltemi from the cave round Punta Est and south-west under the cliffs to the shoal ----
// She runs her way on a route pilot at bc_pace of the pursuer's top speed; her engine dies bc_dies off the shoal.
// step(dt, lead { x, z }, meltemi { x, z }, stopped (her engine dead), hit (the pursuer capsized or aground))
//   -> 'caught' (within bc_reach once she has stopped) | 'lost' (over bc_lost for bc_lost_t) | 'crashed' | null
const CHASE_WAY = [[1575, 100], [1595, -80], [1520, -310], [1300, -440], [1100, -500]];
export function chaseRoute(D) { const c = D.places.punta_est_cave, s = D.shoals[0]; return [[c.x, c.z], ...CHASE_WAY, [s.x, s.z]]; }
export function chaseStart(D) {   // the pursuer: out to sea from the mouth, bow to it
  const c = D.places.punta_est_cave, g = pv('bc_gap'), x = c.x + c.out.x * g, z = c.z + c.out.z * g;
  return { x, z, yaw: Math.atan2(c.out.z, -c.out.x) };
}
export const meltemiPace = (topV) => topV * pv('bc_pace');
// a hull's top speed (m/s) on the hull model, flat out in calm water for a minute (the chase sets her pace from it)
const CALM = { depth: () => 50, solid: () => false, sea: { hs: 0, dir: 0, period: 4 }, t: 0 };
export function topSpeed(spec) { const b = new Boat(spec); b.input = { throttle: 1, steer: 0 }; for (let i = 0; i < 1800; i++) b.step(1 / 30, CALM); return b.u; }
export const meltemiDies = (D, x, z) => { const s = D.shoals[0]; return Math.hypot(x - s.x, z - s.z) < s.r + pv('bc_dies'); };
export function createBoatChase() {
  const st = {
    t: 0, go: false, gap: 0, far: 0, stopped: false, why: null,
    step(dt, lead, mel, stopped, hit) {
      st.t += dt; st.go = st.t >= pv('bc_wait');
      if (hit) { st.why = 'crash'; return 'crashed'; }
      st.gap = Math.hypot(lead.x - mel.x, lead.z - mel.z); st.stopped = !!stopped;
      if (st.stopped && st.gap <= pv('bc_reach')) return 'caught';
      st.far = st.gap > pv('bc_lost') ? st.far + dt : 0;
      if (st.far >= pv('bc_lost_t')) { st.why = 'lost'; return 'lost'; }
      return null;
    },
  };
  return st;
}

// ---- m08 ferry_race: Nico by car from Chiaia to the ferry ramp before it lifts ----
// The ramp lifts at ferry_lift, ferry_delay later with m08_ramp_delayed (read every step). The rule is the delivery's
// (an outcome only on arrival): by the lift 'made', after it 'missed'. ferryRoute(from, D): up Via Chiaia to Centro, down
// Via Roma, west along Via Marina to the point nearest the ferry mole's root (arrived there, or on foot at the ramp)
export const ferryLift = (delayed) => pv('ferry_lift') * 60 + (delayed ? pv('ferry_delay') : 0);   // game minutes
export function createFerryRace() {
  const R = createDelivery(ferryLift(false), ferryLift(false));
  const st = {
    t: 0, lift: R.due, checkpoint: null,
    step(dt, clockMin, arrived, delayed) {
      st.lift = R.due = R.late = ferryLift(delayed);
      const o = R.step(dt, clockMin, arrived); st.t = R.t;
      return o === 'ok' ? 'made' : o === 'late' ? 'missed' : null;
    },
  };
  return st;
}
export function ferryRoute(from, D) {
  const vc = road('via_chiaia'), vr = road('via_roma'), vm = road('via_marina'), a = nearestOn(vc, from.x, from.z), pts = [[a.x, a.z]];
  for (let i = a.k; i >= 0; i--) pts.push(vc[i]);
  for (let i = vr.length - 2; i >= 0; i--) pts.push(vr[i]);
  const mole = D.decks.find((d) => d.kind === 'mole'), iRoma = vm.findIndex((p) => p[0] === vr[0][0] && p[1] === vr[0][1]), b = nearestOn(vm, mole.x, mole.z);
  for (let i = iRoma - 1; i > b.k; i--) pts.push(vm[i]);
  pts.push([b.x, b.z]);   // the car stops on Via Marina by the mole's root (the piazza's tables are between): the last 40 m on foot
  return pts;
}
// the car ferry at the ramp: stern to the mole's basin face across the ramp area, her axis square to the mole, bow into
// the basin; at the lift she raises her stern ramp (ferry_ramp_s), pulls off ahead, turns for the harbour mouth and
// goes out to sea; ferry_gone past the mouth she has left the scene. ferryPlan(D) -> { L, B, berth { x, z, yaw }, stern,
// path }; ferryAt(P, t (seconds since the lift; < 0 before it), out) -> out { x, z, yaw, ramp 0 (down) .. 1 (up), gone }
// (boat frame: forward is (cos yaw, -sin yaw))
export function ferryPlan(D) {
  const [L, B] = pv('ferry_size'), F = D.ferry, m = D.decks.find((d) => d.kind === 'mole'), nx = -m.uz * F.side, nz = m.ux * F.side;
  const a = (F.x - m.x) * m.ux + (F.z - m.z) * m.uz, sx = m.x + m.ux * a + nx * m.W / 2, sz = m.z + m.uz * a + nz * m.W / 2, cx = sx + nx * L / 2, cz = sz + nz * L / 2;
  const st = boatStations(D), bw = D.bw, mo = st.mouth, ox = bw.sx, oz = bw.sz, G = pv('ferry_gone');
  let pts = [[cx, cz], [cx + nx * 40, cz + nz * 40], [mo.x - ox * 70, mo.z - oz * 70], [mo.x, mo.z], [mo.x + ox * G, mo.z + oz * G]];
  for (let it = 0; it < 4; it++) { const q = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1]; if (i) q.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25]); if (i < pts.length - 2) q.push([ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]); } q.push(pts[pts.length - 1]); pts = q; }
  return { L, B, berth: { x: cx, z: cz, yaw: Math.atan2(-nz, nx) }, stern: { x: sx, z: sz }, path: makePath(pts), out: { x: ox, z: oz } };
}
const fTmp = { x: 0, y: 0, z: 0, yaw: 0 };
export function ferryAt(P, t, out) {
  out.ramp = t <= 0 ? 0 : Math.min(1, t / pv('ferry_ramp_s')); out.gone = false;
  const tm = t - pv('ferry_ramp_s'), T = pv('ferry_acc_s');
  let s = tm > 0 ? pv('ferry_out_v') * (tm - T * (1 - Math.exp(-tm / T))) : 0;
  if (s >= P.path.L) { s = P.path.L; out.gone = true; }
  pathAt(P.path, s, fTmp); out.x = fTmp.x; out.z = fTmp.z; out.yaw = s > 0.5 ? Math.atan2(-Math.cos(fTmp.yaw), Math.sin(fTmp.yaw)) : P.berth.yaw;
  return out;
}

// ---- m08 port_check: Lena on foot through the Carabinieri's check at the ferry mole to the ramp ----
// The police model runs the check itself (systems/police.js: whoever boards while the port is watched); the piece only
// waits: through to the ramp area (within port_through) while not held, or released after being held: 'ok'.
// step(dt, lead { x, z }, held (chased or in an arrest), released (let go since the piece began)) -> 'ok' | null
export function createPortCheck(ramp) {
  const st = {
    ramp, t: 0, d: Infinity, held: false, wasHeld: false,
    step(dt, L, held, released) {
      st.t += dt; st.held = !!held; if (held) { st.wasHeld = true; return null; }
      if (st.wasHeld && released) return 'ok';
      st.d = Math.hypot(L.x - ramp.x, L.z - ramp.z);
      return st.d < pv('port_through') ? 'ok' : null;
    },
  };
  return st;
}

// ================= missions 9 and 10 =================
register({}, {
  // m09: the Sagra night
  sagra_from: C(20, 'h', 'meltemi_bible', 'ESTIMATE (design, from the story bible): the Sagra night begins (the crowd at its festival density from here)', [19, 21]),
  sagra_to: C(1, 'h', 'meltemi_bible', 'ESTIMATE (design, from the story bible): the night ends at one in the morning', [0, 2]),
  sagra_dens: S([0.03, 0.25], 'ped/m2', 'moussaid2010', 'pedestrian density on the Toulouse shopping street on a weekday (low) and on a Saturday (moderate): the nearest sourced proxy for an ordinary evening stroll and a festival night (no count for a promenade, a passeggiata or a festival was found)'),
  sagra_crowd_k: C(4, '', 'moussaid2010', 'ESTIMATE: the people out on the Sagra night against an ordinary evening (the crowd\'s festival factor); the Saturday over weekday density (8.3) is the ceiling, and the crowd\'s own cap (crowd_cap) bounds the count whatever the factor', [2, 8.3]),
  parade_gap: C(0.75, 'm', 'meltemi_bible', 'ESTIMATE (design): the ten finalists side by side in a row across the stage', [0.6, 0.9]),
  // m09 breakwater_fight
  bw_soak: C(4, 's', 'meltemi_bible', 'ESTIMATE (design): after a lost fight Nico climbs the quay steps out of the harbour this long with no control', [2, 8]),
});
Object.assign(PIECES, { breakwater_fight: 'fight' });
// the Sagra dressing is up on mission 9's day; the crowd is at its festival density through the evening (sagra_from to
// sagra_to, past midnight)
export const sagraOn = (missionId) => missionId === 'm09';
export function sagraEvening(missionId, clockMin) { if (!sagraOn(missionId)) return false; const h = clockMin / 60; return h >= pv('sagra_from') || h < pv('sagra_to'); }
export const sagraCrowdK = () => pv('sagra_crowd_k');
// ---- m09 breakwater_fight: the lane fight's rule on the breakwater cap; lost: Nico, thrown in the harbour, climbs out
// by the quay steps (phase 'soak', bw_soak seconds, no control) before the outcome comes back ----
export function createBreakwaterFight() {
  const R = createLaneFight();
  const st = {
    t: 0, checkpoint: null, soak: -1,
    get phase() { return st.soak >= 0 ? 'soak' : 'fight'; },
    step(dt, bebeDown, nicoDown) {
      if (st.soak >= 0) { st.soak += dt; return st.soak >= pv('bw_soak') ? 'lost' : null; }
      const o = R.step(dt, bebeDown, nicoDown); st.t = R.t;
      if (o === 'lost') { st.soak = 0; return null; }
      return o;
    },
  };
  return st;
}
// ---- m09_parade: the ten finalists in a row across the front of the stage, facing the square; stage: the place's
// { x, z, yaw, w, d, y } (js/sim/world/places.js sagra_stage.stage). -> [{ x, y, z, yaw }] left to right as the square sees them
export function paradeRow(stage, n = 10) {
  const c = Math.cos(stage.yaw), s = Math.sin(stage.yaw), g = pv('parade_gap'), lz = stage.d / 2 - 1.1, out = [];
  for (let i = 0; i < n; i++) { const lx = (i - (n - 1) / 2) * g; out.push({ x: stage.x + lx * c + lz * s, y: stage.y, z: stage.z - lx * s + lz * c, yaw: stage.yaw }); }
  return out;
}

// ---- m11 and m12: the storm roads, the fire in Cella 3, the gale off Punta Est, the September procession ----
register({
  wiki_air: { t: 'Wikipedia, Density of air: 1.225 kg/m3 for dry air at sea level and 15 C (the International Standard Atmosphere)', u: 'https://en.wikipedia.org/wiki/Density_of_air' },
  wiki_gust: { t: 'Wikipedia, Wind gust: a brief increase in the speed of the wind, usually lasting less than 20 seconds', u: 'https://en.wikipedia.org/wiki/Wind_gust' },
  wiki_cd: { t: 'Wikipedia, Drag coefficient: typical coefficients of bluff bodies (a person upright about 1.0-1.3, a flat plate across the flow about 1.2)', u: 'https://en.wikipedia.org/wiki/Drag_coefficient' },
}, {
  air_rho: K(1.225, 'kg/m3', 'wiki_air', 'dry air at sea level and 15 C'),
  gust_len: C(4, 's', 'wiki_gust', 'ESTIMATE: how long one gust on the open quay lasts (its rise and fall), well under the source\'s 20 s', [2, 10]),
  gust_gap: C(11, 's', 'wiki_gust', 'ESTIMATE: from one gust to the next (each one shifted by up to two thirds of the lull so they do not beat)', [5, 30]),
  gust_walk_u0: C(13.9, 'm/s', 'metoffice_beaufort', 'ESTIMATE: the wind at which a walker starts to be pushed off her line: force 7, whose signs on land are "inconvenience felt when walking against the wind"', [10, 15]),
  gust_walk_v: C(0.45, 'm/s', 'metoffice_beaufort', 'ESTIMATE: a walker\'s sideways drift at the top of force 8 (20.8 m/s, "generally impedes progress"); above gust_walk_u0 it grows with the dynamic pressure', [0.2, 1.0]),
  gust_car_cda: C(5, 'm2', 'wiki_cd', 'ESTIMATE: the side drag area of a small car: a bluff side (a coefficient about 1) of 4-6 m2', [3, 7]),
  gust_lee: C(30, 'm', 'meltemi_bible', 'ESTIMATE (design): a building within this upwind keeps the gusts off a walker or a car (the lee); the open quay has none', [15, 60]),
  storm_crowd_k: C(0.3, '', 'metoffice_beaufort', 'ESTIMATE: the share of islanders still out on the day of the gale, on top of the share the rain keeps in (wx_walk): force 8 "generally impedes progress", the ferries are off and the shops half shut', [0.1, 0.6]),
  spray_r: C(70, 'm', 'meltemi_bible', 'ESTIMATE (design): spray is drawn over the quay edges within this of the camera', [40, 120]),
  fire_clock: C(30, 's', 'meltemi_bible', 'ESTIMATE (design, the story bible: the threat is fire): from the can catching to the heat and smoke filling Cella 3, a small insulated store', [15, 60]),
  fire_dim: C(0.35, '', 'meltemi_bible', 'ESTIMATE (design): the share of the room\'s light left when the smoke is thickest (it hides the tubes under the ceiling)', [0.2, 0.6]),
  proc_gap: C(2.0, 'm', 'hall1966', 'ESTIMATE: Lena walks this far behind Assunta\'s chair (social distance, people walking together)', [1.2, 3.6]),
  proc_leave: C(6, 'm', 'meltemi_bible', 'ESTIMATE (design): farther than this from her place behind the chair (run ahead, off the route or fallen back) the procession waits for her', [3, 12]),
  chair_gap: C(1.0, 'm', 'meltemi_bible', 'ESTIMATE (design): Assunta\'s chair, carried on two poles, follows the litter\'s back bearers at this gap', [0.6, 2]),
  gale_off: C(260, 'm', 'meltemi_bible', 'ESTIMATE (design): the Meltemi is this far off the rocks of Punta Est when Nico sets out', [150, 400]),
  gale_drift: C(0.4, 'm/s', 'meltemi_bible', 'ESTIMATE: her drift toward the rocks in the gale, her engine barely holding her (about 0.8 kn, under 3 % of the wind)', [0.2, 0.8]),
  gale_hold: C(70, 'm', 'meltemi_bible', 'ESTIMATE (design): she holds this far off the rocks (her anchor bites)', [40, 120]),
  gale_reach: C(18, 'm', 'meltemi_bible', 'ESTIMATE (design): at her bow: the hold-off a helmsman keeps from a boat in a big sea (a chase pilot\'s gap), within a hail and outside a collision', [10, 30]),
});
const frac01 = (k) => { const s = Math.sin(k * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
// the wind on the open quay t seconds into the piece: the weather's mean with a gust of gust_len about every gust_gap,
// rising and falling as a sine squared to the weather's gust speed (m/s)
export function gustAt(t, mean, gust) {
  const g = pv('gust_gap'), L = pv('gust_len'), k = Math.floor(t / g), t0 = k * g + frac01(k) * Math.max(0, g - L) * 0.67, u = (t - t0) / L;
  return mean + Math.max(0, gust - mean) * (u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 2 : 0);
}
// a walker's drift downwind in a wind U (m/s): nothing to gust_walk_u0, gust_walk_v at the top of force 8, in between
// with the dynamic pressure (U squared)
export function walkDrift(U) { const u0 = pv('gust_walk_u0'), top = pv('wx_bft')[2]; return pv('gust_walk_v') * Math.max(0, U * U - u0 * u0) / (top * top - u0 * u0); }
// the wind's push across a car (N) from the wind's component across it (m/s): 1/2 rho CdA U^2
export const carSideForce = (Ucross) => 0.5 * pv('air_rho') * pv('gust_car_cda') * Ucross * Math.abs(Ucross);

// ---- m11 storm_roads: Lena from the ticket booths to the cold stores in the gale, on foot or by car; no fail.
// step(dt, at { x, z }, mean, gust) -> 'ok' (at the cold stores) | null; U the wind of this moment, gusting while above
// the middle of mean and gust ----
export function createStormRoads(goal) {
  const st = {
    goal, checkpoint: null, t: 0, d: Infinity, U: 0, gusting: false,
    step(dt, at, mean, gust) {
      st.t += dt; st.U = gustAt(st.t, mean, gust); st.gusting = st.U > (mean + gust) / 2;
      st.d = Math.hypot(at.x - goal.x, at.z - goal.z);
      return st.d < pv('story_arrive') ? 'ok' : null;
    },
  };
  return st;
}

// ---- m11 fire: Cella 3 burning from the heater by the front door after m11_coldstore; out by the door or the ice hatch
// within fire_clock; too slow: 'slow' (a retry: the checkpoint is the door inside). Room-local frames (places.js) ----
export function firePlan(R) {
  const p = coldPlan(R), front = R.doors.find((d) => !d.hatch) || R.doors[0], inw = front.z < 0 ? 1 : -1;
  const shelf = R.kit.find((k) => k.k === 'shelf') || { x: 1 }, side = shelf.x > 0 ? -1 : 1;
  const crate = R.kit.filter((k) => k.k === 'crate' && k.col).sort((a, b) => Math.abs(a.z - p.hatch.z) - Math.abs(b.z - p.hatch.z)).pop() || { x: -side * 1.9, z: 0, w: 0.6 };
  return {
    door: p.door, hatch: p.hatch, heater: { x: side * (R.w / 2 - 0.45), z: front.z + inw * 0.75 },
    tonino: { x: crate.x - Math.sign(crate.x || 1) * (crate.w / 2 + 0.35), z: crate.z, yaw: inw > 0 ? Math.PI : 0 },     // on a crate by the stacks, facing the door
    bebe: { x: side * (R.w / 2 - 1.1), z: front.z + inw * 1.25, yaw: Math.atan2(side, 0) },                              // by the heater, the can
  };
}
// step(dt real s, exit 'door' | 'hatch' | null) -> 'ok' | 'slow' | null; k 0..1: how far the fire has grown
export function createFire(R) {
  const plan = firePlan(R);
  const st = {
    plan, checkpoint: plan.door, t: 0, left: pv('fire_clock'), k: 0, exit: null,
    step(dt, exit) {
      if (exit) { st.exit = exit; return 'ok'; }
      st.t += dt; st.left = Math.max(0, pv('fire_clock') - st.t); st.k = Math.min(1, st.t / pv('fire_clock'));
      return st.left <= 0 ? 'slow' : null;
    },
    dim: () => 1 - (1 - pv('fire_dim')) * st.k,   // the room's light under the smoke
  };
  return st;
}

// ---- m12 procession: Lena behind the Archangel's litter and Assunta's chair from the abbey square down to the harbour
// piazza at procession pace (the carry's route, stretches, rest and fades); farther than proc_leave from her place the
// procession waits for her. step(dt, lena { x, z }) -> 'ok' | null; slot: her place; held: waiting for her ----
// the procession's order along the way behind the litter's middle (m): the chair's front bearer, the chair, its back
// bearer, Lena
export function procLayout() {
  const f = pv('float_len') / 2 + 0.45 + pv('chair_gap');
  return { chairF: f, chair: f + 0.8, chairB: f + 1.6, lena: f + 1.6 + pv('proc_gap') };
}
export function createProcession(route) {
  const C = createCarry(route), at = { x: 0, y: 0, z: 0, yaw: 0 }, back = procLayout().lena;
  const st = {
    path: route.path, carry: C, at, slot: { x: 0, z: 0, yaw: 0 }, held: false, off: 0, cut: false, phase: 'walk', moving: false, checkpoint: { s: 0 },
    get s() { return C.s; }, get i() { return C.i; }, get rest() { return C.rest; }, left: () => C.left(),
    place() {   // her place: back along the way from the litter's middle (before the way's start, straight back from it)
      const sl = st.slot, b = C.s - back;
      if (b >= 0) { pathAt(route.path, b, at); sl.x = at.x; sl.z = at.z; sl.yaw = at.yaw; }
      else { pathAt(route.path, 0, at); sl.x = at.x + Math.sin(at.yaw) * b; sl.z = at.z + Math.cos(at.yaw) * b; sl.yaw = at.yaw; }
      pathAt(route.path, C.s, at); return sl;
    },
    step(dt, L) {
      st.place(); st.off = Math.hypot(L.x - st.slot.x, L.z - st.slot.z);
      st.held = C.phase === 'walk' && !C.cut && st.off > pv('proc_leave');
      const o = C.step(dt, !st.held); st.cut = C.cut; st.phase = C.phase; st.moving = C.moving;
      return o;
    },
    takeCut() { C.takeCut(); st.cut = C.cut; st.phase = C.phase; st.place(); },
  };
  st.place();
  return st;
}

// ---- m11 gale: Nico's boat from the old jetty out through the harbour mouth and round the north-east coast to the
// Meltemi drifting toward the rocks off Punta Est (on a pilot at gale_drift, holding gale_hold off them). At her bow
// (gale_reach): 'ok'; capsized or aground: 'capsized', and the retry starts at the harbour mouth ----
export function galePlan(D) {
  const S = boatStations(D), j = D.decks.find((d) => d.kind === 'jetty'), c = D.places.punta_est_cave, f = c.face, o = c.out;
  const ex = j.x + j.ux * j.L, ez = j.z + j.uz * j.L, nx = -j.uz, nz = j.ux, s = j.W / 2 + 3;
  const start = { x: ex + nx * s - j.ux * 6, z: ez + nz * s - j.uz * 6 }, out = { x: ex + nx * s + j.ux * 18, z: ez + nz * s + j.uz * 18 };
  const mel = { x: f.x + o.x * pv('gale_off'), z: f.z + o.z * pv('gale_off') }, hold = { x: f.x + o.x * pv('gale_hold'), z: f.z + o.z * pv('gale_hold') };
  const sea = CAVE_WAY.slice(1, CAVE_WAY.length - 1);   // (round the north-east coast; the cave's own last leg is not the way)
  const way = [[start.x, start.z], [out.x, out.z], [S.mouth.x, S.mouth.z], ...sea, [mel.x, mel.z]];
  const yaw = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]);   // (a boat heads along (cos, -sin))
  return { way, start: { ...start, yaw: yaw(way[0], way[1]) }, mouth: { x: S.mouth.x, z: S.mouth.z, yaw: yaw(way[2], way[3]) }, mel, hold, melYaw: yaw([mel.x, mel.z], [hold.x, hold.z]) };
}
// step(dt, at { x, z } (Nico's boat), bow { x, z } (the Meltemi's), hit) -> 'ok' | 'capsized' | null
export function createGale(plan) {
  const st = {
    plan, checkpoint: plan.mouth, t: 0, d: Infinity, why: null,
    step(dt, at, bow, hit) {
      st.t += dt; if (hit) { st.why = 'capsized'; return 'capsized'; }
      st.d = Math.hypot(at.x - bow.x, at.z - bow.z);
      return st.d < pv('gale_reach') ? 'ok' : null;
    },
  };
  return st;
}
Object.assign(PIECES, { storm_roads: 'storm', fire: 'fire', gale: 'gale', procession: 'procession' });

// ---- the mission clock ----
// a mission's first hour: the earliest start of its scenes on its own date (an hour earlier than its first scene's is
// the next morning's: m09 runs from 20:00 past midnight, m10 ends at 06:00 the next day)
export function missionHour(M) {
  let h = Infinity, first = null;
  const visit = (b) => {
    if (b.tracks) { for (const l of Object.values(b.tracks)) l.forEach(visit); return; }
    const s = b.scene && SCENES[b.scene]; if (!s || !s.when || !s.when.hours || (s.when.date && s.when.date !== M.date) || b.date) return;
    const h0 = s.when.hours[0]; if (first === null) first = h0;
    if (h0 >= first) h = Math.min(h, h0);
  };
  M.beats.forEach(visit);
  return Number.isFinite(h) ? h : null;
}
// scenes that wait for their hour (m02: the collision fires at 19:30 when both halves are done; m09: the parade at 21:30,
// the back step after the crown; m10: the offer at Teresa's at five, the tellings at nine, the bar at six next morning;
// m11: Valli in the shelter at two, the jetty at dawn; m12: Tano's at half past twelve, the jetty at seven, the mole at
// eight, the bar at six next morning, the epilogue on Christmas Eve after its date's jump)
export const WAIT_SCENES = new Set(['m02_collide', 'm09_parade', 'm09_marisa_kiss', 'm10_offer_lena', 'm10_tell_nico', 'm10_tell_lena', 'm10_marisa',
  'm11_valli', 'm11_decide', 'm12_expose', 'm12_takeover', 'm12_jetty', 'm12_davide', 'm12_marisa', 'm12_epilogue']);
export function waitHour(beat) {
  if (!beat || !beat.scene || !WAIT_SCENES.has(beat.scene)) return null;
  const s = SCENES[beat.scene]; return s && s.when && s.when.hours ? s.when.hours[0] : null;
}
// what a waiting scene waits for at clockMin (game minutes): { at (minutes), next (the next day) } or null (it plays now).
// Before its hour: that hour today. Well past an early hour (before 08:00; six hours or more after it, so the evening
// before): that hour tomorrow. Inside its hours, or past a later hour: now
export function sceneWait(beat, clockMin) {
  const h = waitHour(beat); if (h === null) return null;
  const hr = SCENES[beat.scene].when.hours, h0 = hr[0] * 60, h1 = hr[1] * 60;
  if (clockMin >= h0 - 1 && clockMin <= h1) return null;
  if (clockMin < h0) return { at: h0, next: false };
  if (h0 < 8 * 60 && clockMin - h1 >= 6 * 60) return { at: h0, next: true };
  return null;
}

// ---- one piece at a time ----
export function createRunner(makers) {
  let cur = null, resume = false;
  const R = {
    get piece() { return cur; }, get resume() { return resume; },
    start(name, ref, arg) { cur = makers[name](arg); cur.name = name; cur.ref = ref; cur.resumed = resume; resume = false; return cur; },
    step(dt, a, b, c) { if (!cur) return null; const o = cur.step(dt, a, b, c); if (o) cur = null; return o; },
    stop() { cur = null; },
    save: () => (cur ? { name: cur.name, ref: cur.ref } : null),
    load(d) { cur = null; resume = !!(d && d.name); },
  };
  return R;
}
