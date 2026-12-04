// Set pieces of missions 1 and 2 (docs/story-bible.md section 4): the pure rules that the game's runner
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
//   carryRoute(), chasePath(steps), tailRoute(stop)   routes from the island's roads and the dressing's cliff stair
//   makePath(pts), pathAt(path, s, out)               a polyline by distance along it (out: x, y, z, yaw)
//   lunchOpen(clockMin), lunchHours(), missionHour(M), waitHour(beat), tailHour(y, m, d)
//   createRunner(makers)         one piece at a time: start(name, ref, arg), step(dt, ...), stop(), save(), load(d), resume
// Room-local frames are js/sim/world/places.js's: x across, z toward the front wall, yaw a turn from +z.
import { register, S, C, pv } from '../params.js';
import { distShare } from '../police/knowledge.js';
import { sunTimes, dayOfYear, utcOffset } from '../sun.js';
import { ISLAND } from '../../../data/island.js';
import { SCENES } from '../../../data/dialogue/index.js';
import { FEATURES } from '../../../data/dialogue/state.js';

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
export function sees(w, L, boxes) {
  if (!w.on || !inCone(w, L.x, L.z)) return false;
  return clearLine(w.x, w.z, pv('sp_eye_h'), L.x, L.z, L.moving ? pv('sp_body_h') : pv('sp_low_h'), boxes);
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

// ---- the mission clock ----
// a mission's first hour: the earliest start of its scenes on its own date
export function missionHour(M) {
  let h = Infinity;
  const visit = (b) => {
    if (b.tracks) { for (const l of Object.values(b.tracks)) l.forEach(visit); return; }
    const s = b.scene && SCENES[b.scene]; if (!s || !s.when || !s.when.hours || (s.when.date && s.when.date !== M.date) || b.date) return;
    h = Math.min(h, s.when.hours[0]);
  };
  M.beats.forEach(visit);
  return Number.isFinite(h) ? h : null;
}
// scenes that wait for their hour (m02: the collision fires at 19:30 when both halves are done)
export const WAIT_SCENES = new Set(['m02_collide']);
export function waitHour(beat) {
  if (!beat || !beat.scene || !WAIT_SCENES.has(beat.scene)) return null;
  const s = SCENES[beat.scene]; return s && s.when && s.when.hours ? s.when.hours[0] : null;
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
